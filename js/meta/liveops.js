// LiveOps on the save: daily rewards (login calendar), daily streak + freezes,
// daily quests, claimable counts. Pure functions on the save object (main.js persists).
// Everything pays gold (the calendar also gives Streak Freezes).
// All "days" are local calendar days (midnight rollover); big gaps and clocks set
// backwards never crash or hand out duplicate rewards.
import * as L from '../data/liveops.js';
import { levelScale, FOES, stopLevel } from '../data/foes.js';

const { dayNum } = L;

/** Small seeded RNG (mulberry32) so a day's quests / a slot's offer are stable. */
export function seeded(seed) {
  let a = (seed * 2654435761) >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function defaultLive() {
  return {
    login: { idx: 0, last: null },
    streak: { n: 0, last: null, freezes: 0, ms: 0 },
    quests: { day: null, daily: [], bonus: false },
  };
}

const int = (v, lo = 0, hi = 1e15) => { v = Math.floor(Number(v)); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo; };
const dayOrNull = (v) => (Number.isFinite(Number(v)) && v !== null ? Math.floor(Number(v)) : null);

/** Repair/clamp everything (bad imports, hand edits, clocks). */
export function sanitizeLive(s, now = Date.now()) {
  const d = defaultLive(), today = dayNum(now);
  for (const k of Object.keys(d)) if (!s[k] || typeof s[k] !== 'object' || Array.isArray(s[k])) s[k] = d[k];
  const lg = s.login; lg.idx = int(lg.idx, 0, 6); lg.last = dayOrNull(lg.last); if (lg.last > today) lg.last = today;
  const st = s.streak; st.n = int(st.n); st.freezes = int(st.freezes, 0, L.FREEZE.max); st.ms = int(st.ms, 0, L.STREAK_MILESTONES.length);
  st.last = dayOrNull(st.last); if (st.last > today) st.last = today;
  const q = s.quests;
  if (!Array.isArray(q.daily) || q.daily.length > 3 || q.daily.some((x) => !x || typeof x !== 'object' || !questDef(x))) { q.daily = []; q.day = null; }
  for (const x of q.daily) { x.p = int(x.p); x.n = int(x.n, 1); x.claimed = !!x.claimed; }
  q.bonus = !!q.bonus;
  for (const k of ['event', 'pass', 'shop', 'ach']) delete s[k];
  delete q.week; delete q.weekly;
  if (s.settings && typeof s.settings.badge !== 'boolean') s.settings.badge = false;
  s.records.bestRarity = int(s.records.bestRarity, 0, 5);
  s.records.longestStreak = Math.max(int(s.records.longestStreak), st.n);
  return s;
}

/* ---------------- rewards ---------------- */
/** Daily gold grows with your furthest stop's level (x1 at stop 1, x8 at Hollow Jack). */
export const goldScale = (s) => Math.round(levelScale(stopLevel(s.progress.bounty)).gold * 10) / 10;
/** Hand out a reward {gold, freeze}. Gold scales with your furthest stop. */
export function grant(s, rw) {
  const out = { gold: 0, freeze: 0 };
  if (!rw) return out;
  if (rw.gold) { out.gold = Math.round(rw.gold * goldScale(s)); s.currency.gold += out.gold; s.records.totalGold += out.gold; }
  if (rw.freeze) { out.freeze = Math.min(rw.freeze, L.FREEZE.max - s.streak.freezes); s.streak.freezes += out.freeze; }
  return out;
}

/* ---------------- day rollover ---------------- */
/** Bring every timed system up to `now`. Returns notes for the UI (freezes used, streak lost, season ended). */
export function rollover(s, now = Date.now()) {
  const today = dayNum(now), notes = [];
  const st = settleStreak(s, today); if (st) notes.push(st);
  ensureQuests(s, today);
  return notes;
}

/* ---------------- login calendar ---------------- */
export function loginStatus(s, now = Date.now()) {
  const today = dayNum(now), lg = s.login;
  const claimedToday = lg.last === today;
  const missed = lg.last != null && today - lg.last > 1;
  const idx = claimedToday ? (lg.idx + 6) % 7 : missed ? 0 : lg.idx; // the day shown as "today"
  return { canClaim: !claimedToday, idx, missed, claimedToday };
}
export function claimLogin(s, now = Date.now()) {
  const st = loginStatus(s, now);
  if (!st.canClaim) return { ok: false };
  const got = grant(s, L.LOGIN[st.idx]);
  s.login.last = dayNum(now); s.login.idx = (st.idx + 1) % 7;
  return { ok: true, day: st.idx + 1, got };
}

/* ---------------- streak ---------------- */
/** Missed days: spend freezes, or lose the streak. */
export function settleStreak(s, today) {
  const st = s.streak;
  if (st.last == null || today - st.last <= 1) return null;
  const missed = today - st.last - 1;
  if (st.n > 0 && st.freezes >= missed) { st.freezes -= missed; st.last = today - 1; return { type: 'freeze', used: missed, n: st.n }; }
  const lost = st.n; st.n = 0; st.ms = 0; st.last = null;
  return lost > 0 ? { type: 'streakLost', n: lost } : null;
}
export const streakDoneToday = (s, now = Date.now()) => s.streak.last === dayNum(now);
/** A run finished today. Returns {n, extended, milestones: [{n, got}]}. */
export function streakRun(s, now = Date.now()) {
  const today = dayNum(now), st = s.streak;
  settleStreak(s, today);
  if (st.last === today) return { n: st.n, extended: false, milestones: [] };
  st.n = st.last === today - 1 ? st.n + 1 : 1;
  st.last = today;
  s.records.longestStreak = Math.max(s.records.longestStreak, st.n);
  const milestones = [];
  while (st.ms < L.STREAK_MILESTONES.length && st.n >= L.STREAK_MILESTONES[st.ms].n) {
    const m = L.STREAK_MILESTONES[st.ms++];
    milestones.push({ n: m.n, got: grant(s, m) });
  }
  return { n: st.n, extended: true, milestones };
}

/* ---------------- quests ---------------- */
function rollQuest(pool, r, s) {
  const q = pool[Math.floor(r() * pool.length)];
  let n = q.n[Math.floor(r() * q.n.length)];
  if (q.gold) n = Math.round(n * goldScale(s) / 50) * 50;
  return { id: q.id, t: q.t, mode: q.mode || 'sum', n, p: 0, claimed: false };
}
export function ensureQuests(s, today) {
  const q = s.quests;
  if (q.day !== today) {
    const r = seeded(today * 31 + 7), ids = new Set();
    q.daily = [];
    let guard = 0;
    while (q.daily.length < 3 && guard++ < 100) {
      const x = rollQuest(L.DAILY_POOL, r, s);
      if (ids.has(x.id)) continue;
      ids.add(x.id); q.daily.push(x);
    }
    q.day = today; q.bonus = false;
  }
}
export const questsResetIn = (now = Date.now()) => L.dayStart(dayNum(now) + 1) - now;
export const questDef = (x) => L.DAILY_POOL.find((d) => d.id === x.id);
export const questText = (x) => { const d = questDef(x); return d ? d.text(x.n) : x.id; };
const bump = (x, v) => { if (x.claimed || x.p >= x.n) return false; const before = x.p; x.p = Math.min(x.n, x.mode === 'max' ? Math.max(x.p, v) : x.p + v); return x.p !== before; };
/** Run stats the quests count, from a run summary. */
export function runStats(sum) {
  const rs = {
    kills: sum.kills || 0, wave: sum.outcome === 'win' && sum.waves ? sum.waves : sum.wave || 0, wins: sum.outcome === 'win' ? 1 : 0, gold: sum.gold || 0,
    dashes: sum.dashes || 0, levelUps: sum.levelUps || 0, elites: sum.elites || 0, stagesCleared: sum.stagesCleared || 0,
    rares: (sum.loot || []).filter((it) => it.rarity >= 2).length, epics: (sum.loot || []).filter((it) => it.rarity >= 3).length,
  };
  for (const [k, v] of Object.entries(sum.killsBy || {})) { rs['k_' + k] = v; const t = FOES[k] && FOES[k].tier; if (t) rs['k_' + t] = (rs['k_' + t] || 0) + v; }
  return rs;
}
export function questsRun(s, rs) {
  const q = s.quests, moved = [];
  for (const x of q.daily) if (x && bump(x, rs[x.t] || 0)) moved.push({ text: questText(x), p: x.p, n: x.n, done: x.p >= x.n });
  return moved;
}
export function claimQuest(s, i) {
  const q = s.quests, x = q.daily[i];
  if (!x || x.claimed || x.p < x.n) return { ok: false };
  x.claimed = true;
  return { ok: true, got: grant(s, L.QUEST_REWARD) };
}
export const bonusReady = (s) => s.quests.daily.length === 3 && s.quests.daily.every((x) => x.claimed) && !s.quests.bonus;
export function claimBonus(s) {
  if (!bonusReady(s)) return { ok: false };
  s.quests.bonus = true;
  return { ok: true, got: grant(s, L.QUEST_BONUS) };
}

/* ---------------- claimables (red dots + app badge) ---------------- */
export function claimables(s, now = Date.now()) {
  const q = s.quests;
  const login = loginStatus(s, now).canClaim ? 1 : 0;
  const quests = q.daily.filter((x) => !x.claimed && x.p >= x.n).length + (bonusReady(s) ? 1 : 0);
  const rewards = login + quests;
  return { login, quests, rewards, total: rewards };
}

/* ---------------- one finished run ---------------- */
/** Everything LiveOps does when a run ends. Returns what to show on the results screen. */
export function onRunEnd(s, sum, now = Date.now()) {
  rollover(s, now);
  const rs = runStats(sum);
  const streak = streakRun(s, now);
  const quests = questsRun(s, rs);
  return { streak, quests };
}

