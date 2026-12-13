// Save-side gear: the saddlebag (inventory), equipping, scrapping, the Blacksmith,
// boss gear and the Codex. Pure functions on the save object (main.js persists).
import { SLOTS, INVENTORY_CAP, emptyGear, scrapValue, UNIQUES, UNIQUE_BY_ID, BASES, STATS, newItemId, BOSS_GEAR_BY_ID, BOSS_RARITY, MAX_PLUS, upgradeCost, makeBossItem } from '../data/loot.js';

export function defaultGearState() {
  return { equipped: emptyGear(), bag: [], cap: INVENTORY_CAP };
}

const find = (s, id) => s.gear.bag.findIndex((it) => it.id === id);

/** Equip a bag item; the piece it replaces goes back in the bag. */
export function equip(s, id) {
  const i = find(s, id); if (i < 0) return false;
  const it = s.gear.bag[i], old = s.gear.equipped[it.slot];
  it.isNew = false;
  s.gear.equipped[it.slot] = it;
  s.gear.bag.splice(i, 1);
  if (old) s.gear.bag.push(old);
  return true;
}

/** Take off a hat/duster/boots/charm (the gun can only be swapped). */
export function unequip(s, slot) {
  if (slot === 'gun' || !s.gear.equipped[slot]) return false;
  if (s.gear.bag.length >= s.gear.cap) return false;
  s.gear.bag.push(s.gear.equipped[slot]);
  s.gear.equipped[slot] = null;
  return true;
}

/** Star / un-star an item (bag or equipped). Favorites can't be scrapped. Returns the new state. */
export function toggleFav(s, id) {
  const it = s.gear.bag.find((x) => x.id === id) || Object.values(s.gear.equipped).find((x) => x && x.id === id);
  if (!it) return false;
  it.fav = !it.fav;
  return it.fav;
}

/** Any item you own (equipped or in the bag) by id. */
export function itemById(s, id) {
  return s.gear.bag.find((x) => x.id === id) || Object.values(s.gear.equipped).find((x) => x && x.id === id) || null;
}

/* ---------------- Blacksmith ---------------- */
export function smithInfo(it) {
  const plus = it.plus | 0, maxed = plus >= MAX_PLUS;
  return { plus, maxed, cost: maxed ? 0 : upgradeCost(it), spent: it.spent || 0 };
}
/** Raise a piece one + (never fails). Returns {ok, cost, plus} or {ok:false, why: 'maxed'|'gold'|'missing'}. */
export function smithUpgrade(s, id) {
  const it = itemById(s, id); if (!it) return { ok: false, why: 'missing' };
  const i = smithInfo(it);
  if (i.maxed) return { ok: false, why: 'maxed' };
  if (s.currency.gold < i.cost) return { ok: false, why: 'gold' };
  s.currency.gold -= i.cost;
  it.plus = i.plus + 1; it.spent = i.spent + i.cost;
  return { ok: true, cost: i.cost, plus: it.plus };
}

/* ---------------- boss gear ---------------- */
/** Boss gear's item level: the level of the furthest stop you've cleared (at least 1). */
export function bossIlvl(s, stopLevel) {
  const cleared = s.progress.won ? 18 : Math.max(0, (s.progress.bounty || 1) - 1);
  return cleared ? stopLevel(cleared) : 1;
}
/** Boss gear grows with you: lift every boss item to the current level. */
export function growBossGear(s, ilvl) {
  for (const it of [...Object.values(s.gear.equipped), ...s.gear.bag]) if (it && it.boss) it.ilvl = Math.max(it.ilvl || 1, ilvl);
}
/** First win over `bossId` this trip: its item (or null if it already dropped this trip). */
export function bossDrop(s, bossId, ilvl) {
  if (!BOSS_GEAR_BY_ID[bossId]) return null;
  s.bossGear = s.bossGear || {};
  if (s.bossGear[bossId]) return null;
  s.bossGear[bossId] = Date.now();
  if (s.codex) s.codex.found['boss-' + bossId] = s.codex.found['boss-' + bossId] || Date.now();
  return makeBossItem(bossId, ilvl);
}

/** Scrap one bag item for gold. Returns the gold earned (0 = nothing scrapped; favorites and boss gear are refused). */
export function scrap(s, id) {
  const i = find(s, id); if (i < 0 || s.gear.bag[i].fav || s.gear.bag[i].boss) return 0;
  const g = scrapValue(s.gear.bag[i]);
  s.gear.bag.splice(i, 1);
  s.currency.gold += g;
  return g;
}

/** Scrap several bag items at once (favorites are skipped). Returns {n, gold}. */
export function scrapMany(s, ids) {
  const want = new Set(ids);
  let n = 0, gold = 0;
  s.gear.bag = s.gear.bag.filter((it) => {
    if (!want.has(it.id) || it.fav || it.boss) return true;
    n++; gold += scrapValue(it);
    return false;
  });
  s.currency.gold += gold;
  return { n, gold };
}

/**
 * End of a run: the gear the run ended with becomes equipped, found loot goes in the bag.
 * If the bag is full, the worst items (lowest rarity, then item level) are auto-scrapped.
 * Returns {added, overflow:[items], overflowGold, newUniques:[ids]}.
 */
export function bankRun(s, gear, loot, now = Date.now()) {
  if (gear) s.gear.equipped = { ...emptyGear(), ...gear };
  const out = { added: 0, overflow: [], overflowGold: 0, newUniques: [] };
  for (const it of loot || []) {
    it.isNew = true;
    if (s.records) s.records.bestRarity = Math.max(s.records.bestRarity || 0, it.rarity || 0);
    if (it.uniq && !s.codex.found[it.uniq]) { s.codex.found[it.uniq] = now; out.newUniques.push(it.uniq); }
    s.gear.bag.push(it);
    out.added++;
  }
  // also count any Unique already equipped/bagged (e.g. from an import) in the Codex
  for (const it of [...Object.values(s.gear.equipped), ...s.gear.bag]) if (it && it.uniq && !s.codex.found[it.uniq]) s.codex.found[it.uniq] = now;
  while (s.gear.bag.length > s.gear.cap) {
    let worst = -1;
    s.gear.bag.forEach((it, i) => {
      if (it.uniq || it.fav || it.boss || it.plus) return;
      const w = s.gear.bag[worst];
      if (worst < 0 || it.rarity < w.rarity || (it.rarity === w.rarity && it.ilvl < w.ilvl)) worst = i;
    });
    if (worst < 0) break; // only Uniques/favorites left: let it overflow rather than destroy one
    const [it] = s.gear.bag.splice(worst, 1);
    const g = scrapValue(it);
    s.currency.gold += g; out.overflowGold += g; out.overflow.push(it);
  }
  return out;
}

export function markSeen(s, id) { const it = s.gear.bag.find((x) => x.id === id); if (it) it.isNew = false; }
export const newCount = (s) => s.gear.bag.filter((it) => it.isNew).length;
export const codexCount = (s) => UNIQUES.filter((u) => s.codex.found[u.id]).length;

/** Repair a gear block from an old/odd save (missing slots, bad entries). */
export function sanitizeGear(g) {
  const out = defaultGearState();
  if (!g || typeof g !== 'object') return out;
  const ok = (it) => {
    if (!it || typeof it !== 'object' || !SLOTS.includes(it.slot) || !BASES[it.slot][it.base] || !Number.isInteger(it.rarity) || it.rarity < 0 || it.rarity > 5) return false;
    if (it.uniq && !UNIQUE_BY_ID[it.uniq]) return false;
    if (it.boss) { const B = BOSS_GEAR_BY_ID[it.boss]; if (!B || B.slot !== it.slot) return false; it.base = B.base; it.rarity = BOSS_RARITY; it.uniq = null; }
    it.plus = Number.isInteger(it.plus) ? Math.max(0, Math.min(MAX_PLUS, it.plus)) : 0;
    it.spent = Number.isFinite(it.spent) ? Math.max(0, Math.floor(it.spent)) : 0;
    if (!Array.isArray(it.affixes)) it.affixes = [];
    it.affixes = it.affixes.filter((a) => a && STATS[a.k] && Number.isFinite(a.v));
    if (typeof it.id !== 'string') it.id = newItemId();
    if (!Number.isInteger(it.ilvl) || it.ilvl < 1) it.ilvl = 1;
    it.fav = it.fav === true;
    return true;
  };
  for (const slot of SLOTS) { const it = g.equipped && g.equipped[slot]; if (ok(it) && it.slot === slot) out.equipped[slot] = it; }
  if (!out.equipped.gun) out.equipped.gun = emptyGear().gun;
  out.bag = Array.isArray(g.bag) ? g.bag.filter(ok) : [];
  out.cap = INVENTORY_CAP;
  return out;
}
