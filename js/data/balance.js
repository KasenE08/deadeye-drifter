// The "average player" at each map stop (1-36) and the enemy / boss HP built from it.
// Targets (average gear + Blacksmith upgrades + boss gear + perks, revolver-equivalent hits):
//   Normal 4 hits, Quick 2 hits, Slow 6 hits; a boss fight lasts about 2:00 (1:30-2:30).
// Enemy HP is never a guess: it's the average player's damage per hit x the target hits.
import { computeStats } from './perks.js';
import { makeItem } from './loot.js';
import { rng } from '../engine/fx.js';
import { ELITE } from './enemies.js';

export const HITS = { normal: 4, quick: 2, slow: 6 };
export const BOSS_FIGHT = 120; // seconds, whole fight (phase changes and dodging included)

/*
 * Anchor rows: gear rarity per slot [gun, hat, duster, boots, charm, belt] (0 Common .. 5 Mythic),
 * Blacksmith + levels (the gun, every other piece), perks reached during the bounty.
 * The + levels spend about what the old Sheriff's Office upgrades cost at the same point.
 */
const ANCHORS = [
  { n: 1, gear: [0, 0, 0, 0, 0, 0], plus: [0, 0], perks: 2 },
  { n: 6, gear: [1, 0, 1, 0, 0, 0], plus: [2, 0], perks: 4 },
  { n: 12, gear: [1, 1, 1, 1, 1, 1], plus: [3, 1], perks: 4 },
  { n: 18, gear: [2, 1, 2, 1, 2, 2], plus: [4, 2], perks: 4 },
  { n: 24, gear: [2, 2, 2, 2, 2, 2], plus: [5, 2], perks: 5 },
  { n: 30, gear: [3, 2, 3, 2, 2, 2], plus: [6, 3], perks: 5 },
  { n: 36, gear: [3, 3, 3, 3, 2, 2], plus: [8, 3], perks: 5 },
];
const SLOTS = ['gun', 'hat', 'duster', 'boots', 'charm', 'belt'];
// boss gear: area k's boss (level 6k) drops the piece for this slot; the average player wears it once beaten
const BOSS_SLOT = { hat: ['bart', 6], gun: ['kate', 12], duster: ['undertaker', 18], boots: ['ironhorse', 24], charm: ['mossback', 30], belt: ['jack', 36] };
// A mix of run perks. They're effects, not stats, so they don't move the gun's damage per hit.
const PERK_MIX = ['explosive', 'tinstar', 'knives', 'headhunter', 'burning', 'spiked', 'fan', 'snakeoil'];

function anchorAt(n) {
  let a = ANCHORS[0], b = ANCHORS[ANCHORS.length - 1];
  for (let i = 0; i < ANCHORS.length - 1; i++) if (n >= ANCHORS[i].n && n <= ANCHORS[i + 1].n) { a = ANCHORS[i]; b = ANCHORS[i + 1]; break; }
  const k = b.n === a.n ? 0 : (n - a.n) / (b.n - a.n), lerp = (x, y) => x + (y - x) * k;
  // rarity steps up at the next anchor's area (no half-rarities)
  const gear = (k >= 0.5 ? b : a).gear;
  return { gear, plus: a.plus.map((v, i) => Math.round(lerp(v, b.plus[i]))), perks: Math.round(lerp(a.perks, b.perks)) };
}

/** The average loadout at stop n. boss: perks at the end of the bounty; else the bounty's middle. */
export function avgLoadout(n, { boss = false, gun = 'revolver', seed = 0 } = {}) {
  const A = anchorAt(n), ilvl = Math.max(1, n - 2), r = rng(9001 + n * 31 + seed * 7);
  const gear = {};
  SLOTS.forEach((slot, i) => {
    // counted as Epic, not its full Legendary: boss gear keeps you a step ahead of the curve
    const beat = n > BOSS_SLOT[slot][1] || (slot === 'gun' && gun === 'gatling');
    const it = makeItem(r, { ilvl, rarity: beat ? Math.max(3, A.gear[i]) : A.gear[i], slot, base: slot === 'gun' ? gun : undefined, unique: false });
    it.plus = A.plus[slot === 'gun' ? 0 : 1];
    gear[slot] = it;
  });
  const np = boss ? A.perks : Math.round(A.perks / 2);
  const perks = PERK_MIX.slice(0, np).map((id, i) => ({ id, lv: 1 + (i % 2) }));
  return { gear, meta: [], perks, ilvl, rarities: A.gear, plus: A.plus };
}

/** Expected damage per hit (crits averaged) and sustained DPS for a stat block. */
export function power(S) {
  const base = S.damage * S.dmgMult * (1 + S.split * S.splitDmg), hit = base * (1 + S.crit * (S.critMult - 1));
  const dps = hit * S.pellets * S.cylinder / (S.cylinder * S.interval + S.reload);
  return { base, hit, dps, crit: S.crit, critMult: S.critMult };
}

const cache = new Map();
/** Average player's revolver power at stop n (averaged over 24 gear rolls). */
export function avgPower(n, boss = false) {
  n = Math.max(1, Math.min(36, Math.round(n)));
  const key = n + (boss ? 'b' : '');
  if (cache.has(key)) return cache.get(key);
  const out = { base: 0, hit: 0, dps: 0, crit: 0, critMult: 0 };
  for (let s = 0; s < 24; s++) { const L = avgLoadout(n, { boss, seed: s }), P = power(computeStats(L.perks, L.gear, L.meta)); for (const k in out) out[k] += P[k] / 24; }
  cache.set(key, out);
  return out;
}

/** Expected hits to kill `hp` with non-crit damage d, crit chance p, crit multiplier m. */
function expectedHits(hp, d, p, m) {
  const choose = (n, k) => { let c = 1; for (let i = 1; i <= k; i++) c = c * (n - k + i) / i; return c; };
  let e = 0;
  for (let n = 0; n < 200; n++) { // P(still alive after n shots) = P(fewer crits than needed)
    const need = Math.ceil((hp / d - n) / (m - 1) - 1e-9); // crits needed among n shots
    if (need <= 0) break;
    let alive = 0; for (let k = 0; k < Math.min(need, n + 1); k++) alive += choose(n, k) * p ** k * (1 - p) ** (n - k);
    e += alive;
  }
  return e;
}
const hpCache = new Map();
/** Map-enemy HP at stop n: the HP the average player kills in exactly HITS[tier] hits on average (crits included). */
export function foeHp(tier, n, elite = false) {
  n = Math.max(1, Math.min(36, Math.round(n)));
  const key = tier + n;
  if (!hpCache.has(key)) {
    const P = avgPower(n), want = HITS[tier];
    let lo = 0.1 * P.base, hi = want * 3 * P.base;
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (expectedHits(mid, P.base, P.crit, P.critMult) < want) lo = mid; else hi = mid; }
    // hits come in whole numbers, so E jumps at the boundary: keep whichever side is closer to the target
    const eLo = expectedHits(lo, P.base, P.crit, P.critMult), eHi = expectedHits(hi * 1.001, P.base, P.crit, P.critMult);
    hpCache.set(key, Math.abs(eHi - want) < Math.abs(eLo - want) ? Math.ceil(hi * 1.001) : Math.floor(lo));
  }
  return elite ? Math.round(hpCache.get(key) * ELITE.hp) : hpCache.get(key);
}
/** Boss HP at stop n: average DPS x the time he's actually shootable (uptime is per boss). */
// The gun alone underrates you at a boss: the perk build you carry from the area's two bounties (level 7-9,
// 6 slots, often an evolution) adds this much damage on top, measured with the area sim.
export const BOSS_BUILD = 2.6;
export const bossHp = (def, n) => Math.round(avgPower(n, true).dps * BOSS_FIGHT * (def.uptime || 0.75) * BOSS_BUILD);
