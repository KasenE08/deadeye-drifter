// Save system: versioned schema + migrations, autosave, rolling backups (last 3).
// Everything lives in localStorage. Never throws on bad data: falls back to
// backups, then to a fresh save.

import { defaultGearState, sanitizeGear } from './gear.js';
import { defaultEconomy, sanitizeEconomy } from './economy.js';
import { oldLegendRefund } from '../data/economy.js';
import { defaultLive, sanitizeLive } from './liveops.js';

export const SCHEMA_VERSION = 11;
export const SAVE_KEY = 'deadeye.save';
export const BACKUP_KEY = 'deadeye.backups';
export const MAX_BACKUPS = 3;
export const BACKUP_MIN_GAP_MS = 10 * 60 * 1000;

export function defaultSettings() {
  return {
    sfx: 0.8, music: 0.6,
    shake: 'on',          // on | reduced | off
    damageNumbers: true,
    showFps: false,
    joySize: 1,           // 0.75 .. 1.25
    joyMode: 'fixed',     // fixed | floating
    leftHanded: false,
    fpsCap: 60,
    badge: false,         // red count on the app icon (asks for notification permission)
  };
}

export function defaultSave(now = Date.now()) {
  return {
    schema: SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    lastSeenVersion: null,
    settings: defaultSettings(),
    currency: { gold: 0 },
    records: { bestBounty: 0, mostKills: 0, fastestBoss: 0, longestStreak: 0, totalRuns: 0, totalKills: 0, totalGold: 0, bountiesWon: 0, bestRarity: 0 }, // kept for stats + tips (not shown)
    progress: { bounty: 1, won: false }, // furthest unlocked map stop (1-18); won = Hollow Jack beaten (Ride into Legend opens)
    tutorial: { firstRunDone: false, tips: {} }, // tips: onboarding pop-ups already seen
    run: null, // in-progress run snapshot: resume restarts the stage it was on
    areaBuilds: {}, // areaIndex -> the build carried to that area's next stop (perks, level, XP)
    bossGear: {},   // boss id -> dropped this trip (each boss drops its item once a trip)
    gear: defaultGearState(), // equipped set + saddlebag (inventory)
    codex: { found: {} },     // Unique id -> first found (ms)
    ...defaultEconomy(now),   // upgrades, legend, gold mine, casino
    ...defaultLive(),         // daily rewards (login), streak, daily quests
  };
}

/** Each entry upgrades a save from schema N-1 to N. Add one per schema bump. */
const MIGRATIONS = {
  // 1: from pre-schema (0) data
  1: (d) => ({ ...defaultSave(d.createdAt || Date.now()), ...d, schema: 1 }),
  // 2: adds profile / currency / records / tutorial / run (filled from defaults by fillDefaults).
  //    v1 had no gameplay, so the first run still plays.
  2: (d) => ({ ...d }),
  // 3: the joystick is now a big fixed stick by default (player's request).
  3: (d) => ({ ...d, settings: { ...(d.settings || {}), joyMode: 'fixed' } }),
  // 4: Bounties. Bounty Level starts at 1; the old (unused) run slot is cleared.
  4: (d) => ({ ...d, progress: { bounty: 1, ...(d.progress || {}) }, run: null }),
  // 5: Loot. Everyone starts with the Common Revolver equipped and an empty saddlebag.
  //    A saved run (snapshot v1) still resumes: it picks up the equipped gear.
  5: (d) => ({ ...d, gear: defaultGearState(), codex: { found: {} } }),
  // 6: Economy. Full horses, the Saloon starts earning now, no upgrades yet; gold and nuggets kept.
  6: (d) => ({ ...d, ...defaultEconomy(Date.now()) }),
  // 7: LiveOps. Fresh calendar/streak/quests/pass; best rarity found so far comes from the gear you own.
  7: (d) => {
    const g = d.gear || {}, all = [...Object.values(g.equipped || {}), ...(g.bag || [])].filter((x) => x && typeof x === 'object');
    const bestRarity = all.reduce((m, it) => Math.max(m, Number(it.rarity) || 0), 0);
    return { ...d, ...defaultLive(), records: { ...(d.records || {}), bestRarity } };
  },
  // 8: The map. 36 stops from the start (Bounty Levels, horses and Most Wanted are gone); a saved run is dropped.
  8: (d) => {
    const { horses, ...rest } = d;
    return { ...rest, progress: { bounty: 1, won: false }, run: null, records: { ...(d.records || {}), bestBounty: 0 } };
  },
  // 9: v1.2: 18 stops, gold only, the town street. A fresh start: only settings (and the
  //    version popup's memory) carry over; nuggets, crates, pass, rank and trophies are gone.
  9: (d) => ({ ...defaultSave(d.createdAt || Date.now()), settings: { ...defaultSettings(), ...(d.settings || {}) }, lastSeenVersion: d.lastSeenVersion ?? null, tutorial: { firstRunDone: false, tips: {} } }),
  // 10 (v1.4): gear update. The Sheriff's Office stat upgrades are gone (no refund; the mine's stay,
  //    sanitizeEconomy drops the rest), every bag holds 60, a 6th slot (belt) and boss gear arrive.
  10: (d) => ({ ...d, bossGear: {}, gear: d.gear && typeof d.gear === 'object' ? { ...d.gear, cap: 60 } : d.gear }),
  // 11 (v1.5): Legend update. The old Legend shop items are gone and every star spent on them comes back;
  //    stars now buy abilities. The trip you're on counts as heat 0.
  11: (d) => {
    const L = isObj(d.legend) ? d.legend : {};
    const { levels, ...rest } = L;
    return { ...d, legend: { ...rest, stars: (Number(rest.stars) || 0) + oldLegendRefund(levels), refunded: oldLegendRefund(levels), owned: {}, pick: null, heat: 0, heatPending: false } };
  },
};

function isObj(o) { return o && typeof o === 'object' && !Array.isArray(o); }

/** Fill any missing keys from `def` (deep for plain objects). Keeps extra keys. */
export function fillDefaults(data, def) {
  const out = { ...data };
  for (const [k, v] of Object.entries(def)) {
    if (!(k in out) || out[k] === undefined) out[k] = v;
    else if (isObj(v) && isObj(out[k])) out[k] = fillDefaults(out[k], v);
  }
  return out;
}

/** Bring any save object up to the current schema. Throws on non-objects. */
export function migrate(data) {
  if (!isObj(data)) throw new Error('save is not an object');
  let d = { ...data };
  let v = Number.isInteger(d.schema) ? d.schema : 0;
  if (v > SCHEMA_VERSION) throw new Error(`save is from a newer version (schema ${v})`);
  while (v < SCHEMA_VERSION) {
    v += 1;
    d = MIGRATIONS[v](d);
    d.schema = v;
  }
  const hadTips = isObj(d.tutorial) && isObj(d.tutorial.tips);
  const out = fillDefaults(d, defaultSave(d.createdAt || Date.now()));
  // a save from before onboarding tips with runs already played: skip them (Settings can bring them back)
  if (!hadTips) out.tutorial = { ...out.tutorial, tips: (Number(out.records && out.records.totalRuns) || 0) > 0 ? { veteran: 1 } : {} };
  out.gear = sanitizeGear(out.gear);
  if (!out.codex || typeof out.codex.found !== 'object' || !out.codex.found) out.codex = { found: {} };
  sanitizeEconomy(out);
  sanitizeLive(out);
  out.progress.bounty = Math.max(1, Math.min(18, Math.floor(Number(out.progress.bounty)) || 1));
  return out;
}

function readJSON(key) {
  try { const s = localStorage.getItem(key); return s ? JSON.parse(s) : null; } catch { return null; }
}

export function getBackups() {
  const b = readJSON(BACKUP_KEY);
  return Array.isArray(b) ? b.filter((x) => x && isObj(x.data)) : [];
}

/** Push a snapshot onto the rolling backup list (newest first, max 3). */
export function pushBackup(data, reason = 'auto', now = Date.now()) {
  const list = getBackups();
  list.unshift({ at: now, reason, data });
  localStorage.setItem(BACKUP_KEY, JSON.stringify(list.slice(0, MAX_BACKUPS)));
}

export function load() {
  const raw = readJSON(SAVE_KEY);
  if (raw) {
    try { return migrate(raw); } catch (e) { console.warn('save corrupt, trying backups', e); }
  }
  for (const b of getBackups()) {
    try { return migrate(b.data); } catch { /* next */ }
  }
  return defaultSave();
}

let lastBackupAt = 0;
export function save(data, now = Date.now()) {
  data.updatedAt = now;
  const json = JSON.stringify(data);
  localStorage.setItem(SAVE_KEY, json);
  if (!lastBackupAt) {
    const b = getBackups()[0];
    lastBackupAt = b ? b.at : 0;
  }
  if (now - lastBackupAt >= BACKUP_MIN_GAP_MS) {
    pushBackup(JSON.parse(json), 'auto', now);
    lastBackupAt = now;
  }
}

/** For tests. */
export function _resetBackupClock() { lastBackupAt = 0; }
