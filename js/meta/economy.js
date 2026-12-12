// Save-side economy: upgrades, Legend prestige, Saloon idle income,
// Sheriff Rank and Wanted Crates. Pure functions on the save object; every
// clock read is passed in as `now` (ms) so timers are testable and safe when
// the phone's clock jumps (midnight, days closed, time zone, clock set back).
import { UPGRADES, UPGRADE_BY_ID, upgradeCost, LEGEND, LEGEND_BY_ID, legendCost, LEGEND_STARS,
  SALOON, rankXpNeeded, rankReward, CRATES, pityOdds, rollFromOdds } from '../data/economy.js';
import { makeItem, INVENTORY_CAP } from '../data/loot.js';
import { defaultGearState } from './gear.js';

export function defaultEconomy(now = Date.now()) {
  return {
    upgrades: {},                                   // id -> level
    legend: { stars: 0, levels: {}, rides: 0, earned: 0 },
    saloon: { last: now, pending: 0 },              // gold accrues from `last`; pending = settled, uncollected
    crates: { sinceEpic: 0, sinceLeg: 0, pulls: 0, opened: 0 },
  };
}

const num = (v, d = 0) => (Number.isFinite(v) ? v : d);
/** Repair economy fields from an odd save (bad numbers, future timestamps). */
export function sanitizeEconomy(s, now = Date.now()) {
  const d = defaultEconomy(now);
  for (const k of Object.keys(d)) if (!s[k] || typeof s[k] !== 'object') s[k] = d[k];
  for (const [k, v] of Object.entries(s.upgrades)) { const u = UPGRADE_BY_ID[k]; if (!u) delete s.upgrades[k]; else s.upgrades[k] = Math.max(0, Math.min(u.max, Math.floor(num(v)))); }
  const L = s.legend; L.stars = Math.max(0, Math.floor(num(L.stars))); L.rides = Math.max(0, Math.floor(num(L.rides))); L.earned = Math.max(0, Math.floor(num(L.earned)));
  if (!L.levels || typeof L.levels !== 'object') L.levels = {};
  for (const [k, v] of Object.entries(L.levels)) { const u = LEGEND_BY_ID[k]; if (!u) delete L.levels[k]; else L.levels[k] = Math.max(0, Math.min(u.max, Math.floor(num(v)))); }
  delete s.horses;
  s.saloon.last = Math.min(now, num(s.saloon.last, now));
  s.saloon.pending = Math.max(0, num(s.saloon.pending));
  for (const k of ['sinceEpic', 'sinceLeg', 'pulls', 'opened']) s.crates[k] = Math.max(0, Math.floor(num(s.crates[k])));
  s.currency.nuggets = Math.max(0, Math.floor(num(s.currency.nuggets)));
  s.currency.gold = Math.max(0, Math.floor(num(s.currency.gold)));
  s.gear.cap = bagCap(s);
  return s;
}

/* ---------------- upgrades ---------------- */
export const upLevel = (s, id) => s.upgrades[id] || 0;
export const legLevel = (s, id) => s.legend.levels[id] || 0;
export const bagCap = (s) => INVENTORY_CAP + upLevel(s, 'saddlebag') * UPGRADE_BY_ID.saddlebag.per;

export function upgradeInfo(s, id) {
  const u = UPGRADE_BY_ID[id], lvl = upLevel(s, id), maxed = lvl >= u.max;
  return { u, lvl, maxed, cost: maxed ? 0 : upgradeCost(u, lvl), now: u.per * lvl, next: u.per * (lvl + 1) };
}
export function buyUpgrade(s, id, now = Date.now()) {
  const i = upgradeInfo(s, id);
  if (i.maxed) return { ok: false, why: 'maxed' };
  if (s.currency.gold < i.cost) return { ok: false, why: 'gold' };
  if (id === 'bartender' || id === 'vault') settleSaloon(s, now); // new rate/cap applies from now on
  s.currency.gold -= i.cost;
  s.upgrades[id] = i.lvl + 1;
  if (id === 'saddlebag') s.gear.cap = bagCap(s);
  return { ok: true, cost: i.cost, lvl: i.lvl + 1 };
}

/** Permanent stat lines [{k, v}] from upgrades + Legend (fed to computeStats). */
export function metaStats(s) {
  const out = [];
  for (const u of UPGRADES) if (u.stat && upLevel(s, u.id)) out.push({ k: u.stat, v: u.per * upLevel(s, u.id) });
  for (const u of LEGEND) if (u.stat && legLevel(s, u.id)) out.push({ k: u.stat, v: u.per * legLevel(s, u.id) });
  return out;
}
export const headStart = (s) => legLevel(s, 'headstart');

/* ---------------- Legend ---------------- */
/** Open once Hollow Jack (stop 36) is down. */
export const canRideIntoLegend = (s) => !!s.progress.won && !s.run;
export function legendPreview(s) {
  return { stars: LEGEND_STARS, bounty: s.progress.bounty, gold: s.currency.gold, nuggets: s.currency.nuggets,
    items: s.gear.bag.length + Object.values(s.gear.equipped).filter(Boolean).length,
    upgrades: UPGRADES.filter((u) => !u.keepOnLegend).reduce((a, u) => a + upLevel(s, u.id), 0) };
}
/** Prestige: the map, gear, upgrades, gold and nuggets reset; +10 Legend Stars (kept forever). */
export function rideIntoLegend(s, now = Date.now()) {
  if (!canRideIntoLegend(s)) return { ok: false };
  const stars = LEGEND_STARS;
  const kept = {};
  for (const u of UPGRADES) if (u.keepOnLegend && s.upgrades[u.id]) kept[u.id] = s.upgrades[u.id];
  s.upgrades = kept;
  s.currency.gold = 0;
  s.currency.nuggets = 0;
  s.progress = { bounty: 1, won: false };
  s.gear = defaultGearState();
  s.saloon = { last: now, pending: 0 };
  s.legend.stars += stars; s.legend.earned += stars; s.legend.rides++;
  s.gear.cap = bagCap(s);
  return { ok: true, stars };
}
export function legendInfo(s, id) {
  const u = LEGEND_BY_ID[id], lvl = legLevel(s, id), maxed = lvl >= u.max;
  return { u, lvl, maxed, cost: maxed ? 0 : legendCost(lvl), now: u.per * lvl, next: u.per * (lvl + 1) };
}
export function buyLegend(s, id) {
  const i = legendInfo(s, id);
  if (i.maxed) return { ok: false, why: 'maxed' };
  if (s.legend.stars < i.cost) return { ok: false, why: 'stars' };
  s.legend.stars -= i.cost;
  s.legend.levels[id] = i.lvl + 1;
  return { ok: true, cost: i.cost, lvl: i.lvl + 1 };
}

/* ---------------- Saloon idle income ---------------- */
/** Gold per hour: grows with best Bounty Level, Bartender and Saloon Fame. */
export function saloonRate(s) {
  const best = Math.max(1, s.records.bestBounty || 0);
  return SALOON.baseRate * (1 + SALOON.perBounty * (best - 1)) * (1 + UPGRADE_BY_ID.bartender.per * upLevel(s, 'bartender')) * (1 + LEGEND_BY_ID.fame.per * legLevel(s, 'fame'));
}
export const saloonCapHours = (s) => SALOON.capHours + UPGRADE_BY_ID.vault.per * upLevel(s, 'vault');
export const saloonCap = (s) => Math.floor(saloonRate(s) * saloonCapHours(s));
/** Gold waiting to be collected right now (never more than the storage cap). */
export function saloonAccrued(s, now = Date.now()) {
  const sl = s.saloon;
  if (now < sl.last) sl.last = now; // clock set back: no earnings for the gap, no crash
  const earned = (now - sl.last) / 3600000 * saloonRate(s);
  return Math.min(saloonCap(s), sl.pending + earned);
}
/** Lock in what's accrued so far (before a rate/cap change). */
export function settleSaloon(s, now = Date.now()) {
  s.saloon.pending = saloonAccrued(s, now);
  s.saloon.last = now;
}
export function collectSaloon(s, now = Date.now()) {
  const g = Math.floor(saloonAccrued(s, now));
  if (g < 1) return 0;
  s.currency.gold += g;
  s.records.totalGold += g;
  s.saloon.pending = saloonAccrued(s, now) - g; // keep the fraction
  s.saloon.last = now;
  return g;
}
/** Hours until the Saloon is full. */
export function saloonFullIn(s, now = Date.now()) {
  const left = saloonCap(s) - saloonAccrued(s, now);
  return left <= 0 ? 0 : left / saloonRate(s);
}

/* ---------------- Sheriff Rank ---------------- */
/** Add run XP; pays every rank's reward. Returns {before, after, rankUps:[{rank, gold, nuggets, big}]}. */
export function addRankXp(s, xp) {
  const p = s.profile;
  const before = { rank: p.rank, xp: p.rankXp, need: rankXpNeeded(p.rank) };
  p.rankXp += Math.max(0, Math.round(xp));
  const rankUps = [];
  while (p.rankXp >= rankXpNeeded(p.rank) && rankUps.length < 50) {
    p.rankXp -= rankXpNeeded(p.rank);
    p.rank++;
    const rw = rankReward(p.rank);
    s.currency.gold += rw.gold; s.currency.nuggets += rw.nuggets;
    rankUps.push({ rank: p.rank, ...rw });
  }
  return { before, after: { rank: p.rank, xp: p.rankXp, need: rankXpNeeded(p.rank) }, rankUps, gained: Math.round(xp) };
}

/* ---------------- Wanted Crates ---------------- */
export const crateCost = (s, kind, n = 1) => {
  const C = CRATES[kind];
  if (kind === 'gold') return C.cost(s.progress.bounty) * n;
  return n === 10 ? C.cost10 : C.cost * n;
};
export const bagFree = (s) => Math.max(0, s.gear.cap - s.gear.bag.length);
/** Current odds for the next pull of `kind` (with pity for nugget crates). */
export function crateOdds(s, kind) {
  const C = CRATES[kind];
  return C.pity ? pityOdds(C.odds, s.crates.sinceEpic, s.crates.sinceLeg) : C.odds.slice();
}
export function pityStatus(s) {
  return { epicIn: 10 - s.crates.sinceEpic, legHard: 60 - s.crates.sinceLeg, soft: s.crates.sinceLeg >= 40 };
}
/** Open n crates. Items go straight into the saddlebag. Returns {ok, items, cost} or {ok:false, why}. */
export function openCrates(s, kind, n, r = Math.random, now = Date.now()) {
  if (!CRATES[kind] || !(n === 1 || n === 10)) return { ok: false, why: 'bad' };
  const C = CRATES[kind], cost = crateCost(s, kind, n), cur = C.currency;
  if (s.currency[cur] < cost) return { ok: false, why: cur };
  if (bagFree(s) < n) return { ok: false, why: 'bag' };
  s.currency[cur] -= cost;
  const items = [];
  for (let i = 0; i < n; i++) {
    const rarity = rollFromOdds(r, crateOdds(s, kind));
    const it = makeItem(r, { rarity, ilvl: s.progress.bounty });
    if (C.pity) {
      s.crates.sinceEpic = rarity >= 3 ? 0 : s.crates.sinceEpic + 1;
      s.crates.sinceLeg = rarity >= 4 ? 0 : s.crates.sinceLeg + 1;
      s.crates.pulls++;
    }
    s.crates.opened++;
    s.records.bestRarity = Math.max(s.records.bestRarity || 0, rarity);
    it.isNew = true;
    if (it.uniq && !s.codex.found[it.uniq]) { s.codex.found[it.uniq] = now; it.firstFind = true; }
    s.gear.bag.push(it);
    items.push(it);
  }
  return { ok: true, items, cost, currency: cur };
}
