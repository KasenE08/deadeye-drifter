// Save-side economy (gold only): permanent upgrades, Legend prestige, the gold
// mine's idle income and the casino's blackjack. Pure functions on the save object;
// every clock read is passed in as `now` (ms) so timers are testable and safe when
// the phone's clock jumps (midnight, days closed, time zone, clock set back).
import { UPGRADES, UPGRADE_BY_ID, upgradeCost, LEGEND, LEGEND_BY_ID, legendCost, LEGEND_STARS, MINE, CASINO } from '../data/economy.js';
import { INVENTORY_CAP } from '../data/loot.js';
import { defaultGearState } from './gear.js';

export function defaultEconomy(now = Date.now()) {
  return {
    upgrades: {},                                   // id -> level
    legend: { stars: 0, levels: {}, rides: 0, earned: 0 },
    mine: { last: now, pending: 0 },                // gold accrues from `last`; pending = settled, uncollected
    casino: { hands: 0, won: 0, lost: 0 },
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
  for (const k of ['horses', 'saloon', 'crates', 'profile']) delete s[k];
  s.mine.last = Math.min(now, num(s.mine.last, now));
  s.mine.pending = Math.max(0, num(s.mine.pending));
  for (const k of ['hands', 'won', 'lost']) s.casino[k] = Math.max(0, Math.floor(num(s.casino[k])));
  s.currency = { gold: s.currency && s.currency.gold };
  s.currency.gold = Math.max(0, Math.floor(num(s.currency.gold)));
  s.gear.cap = bagCap(s);
  return s;
}

/* ---------------- upgrades ---------------- */
export const upLevel = (s, id) => s.upgrades[id] || 0;
export const legLevel = (s, id) => s.legend.levels[id] || 0;
export const bagCap = () => INVENTORY_CAP;

export function upgradeInfo(s, id) {
  const u = UPGRADE_BY_ID[id], lvl = upLevel(s, id), maxed = lvl >= u.max;
  return { u, lvl, maxed, cost: maxed ? 0 : upgradeCost(u, lvl), now: u.per * lvl, next: u.per * (lvl + 1) };
}
export function buyUpgrade(s, id, now = Date.now()) {
  if (!UPGRADE_BY_ID[id]) return { ok: false, why: 'missing' };
  const i = upgradeInfo(s, id);
  if (i.maxed) return { ok: false, why: 'maxed' };
  if (s.currency.gold < i.cost) return { ok: false, why: 'gold' };
  if (UPGRADE_BY_ID[id].mine) settleMine(s, now); // new rate/cap applies from now on
  s.currency.gold -= i.cost;
  s.upgrades[id] = i.lvl + 1;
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
/** Open once Hollow Jack (stop 18) is down. */
export const canRideIntoLegend = (s) => !!s.progress.won && !s.run;
export function legendPreview(s) {
  return { stars: LEGEND_STARS, bounty: s.progress.bounty, gold: s.currency.gold,
    items: s.gear.bag.length + Object.values(s.gear.equipped).filter(Boolean).length,
    upgrades: UPGRADES.filter((u) => !u.keepOnLegend).reduce((a, u) => a + upLevel(s, u.id), 0) };
}
/** Prestige: the map, gear (boss gear too), the mine's upgrades and gold reset; +10 Legend Stars (kept forever). */
export function rideIntoLegend(s, now = Date.now()) {
  if (!canRideIntoLegend(s)) return { ok: false };
  const stars = LEGEND_STARS;
  const kept = {};
  for (const u of UPGRADES) if (u.keepOnLegend && s.upgrades[u.id]) kept[u.id] = s.upgrades[u.id];
  s.upgrades = kept;
  s.currency.gold = 0;
  s.progress = { bounty: 1, won: false };
  s.gear = defaultGearState();
  s.bossGear = {}; // boss items drop again next trip
  s.areaBuilds = {};
  s.mine = { last: now, pending: 0 };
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

/* ---------------- gold mine (idle income) ---------------- */
/** Gold per hour: grows with your furthest stop, the Foreman and Mother Lode. */
export function mineRate(s) {
  const best = Math.max(1, s.progress.won ? 18 : s.progress.bounty || 1);
  return MINE.baseRate * (1 + MINE.perStop * (best - 1)) * (1 + UPGRADE_BY_ID.foreman.per * upLevel(s, 'foreman')) * (1 + LEGEND_BY_ID.motherlode.per * legLevel(s, 'motherlode'));
}
export const mineCapHours = (s) => MINE.capHours + UPGRADE_BY_ID.carts.per * upLevel(s, 'carts');
export const mineCap = (s) => Math.floor(mineRate(s) * mineCapHours(s));
/** Gold waiting to be collected right now (never more than the storage cap). */
export function mineAccrued(s, now = Date.now()) {
  const m = s.mine;
  if (now < m.last) m.last = now; // clock set back: no earnings for the gap, no crash
  const earned = (now - m.last) / 3600000 * mineRate(s);
  return Math.min(mineCap(s), m.pending + earned);
}
/** Lock in what's accrued so far (before a rate/cap change). */
export function settleMine(s, now = Date.now()) {
  s.mine.pending = mineAccrued(s, now);
  s.mine.last = now;
}
export function collectMine(s, now = Date.now()) {
  const g = Math.floor(mineAccrued(s, now));
  if (g < 1) return 0;
  s.currency.gold += g;
  s.records.totalGold += g;
  s.mine.pending = mineAccrued(s, now) - g; // keep the fraction
  s.mine.last = now;
  return g;
}
/** Hours until the mine is full. */
export function mineFullIn(s, now = Date.now()) {
  const left = mineCap(s) - mineAccrued(s, now);
  return left <= 0 ? 0 : left / mineRate(s);
}

/* ---------------- casino: blackjack ---------------- */
// One deck, shuffled per hand. Dealer stands on all 17s. Blackjack pays 2.5x back, a win 2x,
// a push returns the bet. Double down on the first two cards. No splits, no insurance.
export const tableLimit = (s) => ({ min: CASINO.minBet, max: CASINO.maxBet(s.progress.won ? 18 : s.progress.bounty) });
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SUITS = ['S', 'H', 'D', 'C'];
export function handValue(cards) {
  let v = 0, aces = 0;
  for (const c of cards) { if (c.r === 'A') { aces++; v += 11; } else v += ['J', 'Q', 'K'].includes(c.r) ? 10 : Number(c.r); }
  while (v > 21 && aces) { v -= 10; aces--; }
  return v;
}
export const isBlackjack = (cards) => cards.length === 2 && handValue(cards) === 21;
function shuffled(r) {
  const d = [];
  for (const su of SUITS) for (const rk of RANKS) d.push({ r: rk, s: su });
  for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
  return d;
}
/** Deal a hand: the bet leaves the wallet now. Returns the hand state (or {ok:false, why}). */
export function bjDeal(s, bet, r = Math.random) {
  const L = tableLimit(s);
  bet = Math.floor(bet);
  if (!(bet >= L.min && bet <= L.max)) return { ok: false, why: 'limit' };
  if (s.currency.gold < bet) return { ok: false, why: 'gold' };
  s.currency.gold -= bet;
  const deck = shuffled(r);
  const h = { ok: true, bet, deck, player: [deck.pop(), deck.pop()], dealer: [deck.pop(), deck.pop()], done: false, result: null, paid: 0, doubled: false };
  if (isBlackjack(h.player) || isBlackjack(h.dealer)) bjSettle(s, h);
  return h;
}
export function bjHit(s, h) {
  if (h.done) return h;
  h.player.push(h.deck.pop());
  if (handValue(h.player) > 21) bjSettle(s, h);
  else if (handValue(h.player) === 21) bjStand(s, h);
  return h;
}
export const canDouble = (s, h) => !h.done && h.player.length === 2 && s.currency.gold >= h.bet;
export function bjDouble(s, h) {
  if (!canDouble(s, h)) return h;
  s.currency.gold -= h.bet; h.bet *= 2; h.doubled = true;
  h.player.push(h.deck.pop());
  if (handValue(h.player) > 21) return bjSettle(s, h);
  return bjStand(s, h);
}
export function bjStand(s, h) {
  if (h.done) return h;
  while (handValue(h.dealer) < 17) h.dealer.push(h.deck.pop());
  return bjSettle(s, h);
}
/** Decide the hand and pay out. result: blackjack | win | push | lose | bust */
function bjSettle(s, h) {
  const p = handValue(h.player), d = handValue(h.dealer), pbj = isBlackjack(h.player), dbj = isBlackjack(h.dealer);
  let res;
  if (pbj && dbj) res = 'push';
  else if (pbj) res = 'blackjack';
  else if (dbj) res = 'lose';
  else if (p > 21) res = 'bust';
  else if (d > 21 || p > d) res = 'win';
  else if (p === d) res = 'push';
  else res = 'lose';
  const back = res === 'blackjack' ? Math.floor(h.bet * CASINO.blackjack) : res === 'win' ? h.bet * CASINO.win : res === 'push' ? h.bet : 0;
  s.currency.gold += back;
  h.done = true; h.result = res; h.paid = back;
  s.casino.hands++;
  if (back > h.bet) s.casino.won += back - h.bet; else if (back < h.bet) s.casino.lost += h.bet - back;
  return h;
}
