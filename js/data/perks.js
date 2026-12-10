// Level-up perks. Every card rolls a rarity (luck shifts the odds upward);
// the rarity multiplies the perk's value. Perks stack up to `max` times.
import { REVOLVER, PLAYER, DASH } from './enemies.js';

export const RARITY = ['COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY', 'MYTHIC'];
export const RARITY_MULT = [1, 1.3, 1.6, 2.0, 2.6, 3.4];
const BASE_WEIGHTS = [60, 25, 10, 4, 0.9, 0.1];

/** Rarity weights for a luck value (0 = base). Each luck point shifts weight up the ladder. */
export function rarityWeights(luck = 0) {
  const k = 1 + 0.25 * Math.max(0, luck);
  return BASE_WEIGHTS.map((w, i) => w * Math.pow(k, i));
}
export function rollRarity(r, luck = 0) {
  const w = rarityWeights(luck), tot = w.reduce((a, b) => a + b, 0);
  let x = r() * tot;
  for (let i = 0; i < w.length; i++) { x -= w[i]; if (x < 0) return i; }
  return 0;
}

const pct = (v) => Math.round(v * 100) + '%';
const r1 = (v) => Math.round(v * 10) / 10;

/*
 * v(rarity) -> value; text(value) -> card text. apply(stats, value) mutates the stat block.
 * icon: key into PERK_ICONS (sprites.js).
 */
export const PERKS = [
  { id: 'quickdraw', name: 'QUICKDRAW', max: 5, v: (m) => 0.14 * m, text: (v) => `+${pct(v)} fire rate`, apply: (s, v) => { s.fireRate += v; } },
  { id: 'hollow', name: 'HOLLOW POINTS', max: 5, v: (m) => 0.18 * m, text: (v) => `+${pct(v)} damage`, apply: (s, v) => { s.dmgMult += v; } },
  { id: 'chamber', name: 'EXTRA CHAMBER', max: 4, v: (m) => Math.round(1 + m), text: (v) => `+${v} bullets in the cylinder`, apply: (s, v) => { s.cylinder += v; } },
  { id: 'split', name: 'SPLIT SHOT', max: 3, v: (m) => Math.min(1.2, 0.42 * m), text: (v) => `+1 extra bullet (${pct(v)} damage each)`, apply: (s, v) => { s.split += 1; s.splitDmg = Math.max(s.splitDmg, v); } },
  { id: 'pierce', name: 'PIERCING ROUNDS', max: 3, v: (m) => Math.round(m * 0.9), text: (v) => `Bullets pierce ${v} more ${v === 1 ? 'enemy' : 'enemies'}`, apply: (s, v) => { s.pierce += v; } },
  { id: 'deadeye', name: 'DEADEYE', max: 5, v: (m) => 0.06 * m, text: (v) => `+${pct(v)} crit chance`, apply: (s, v) => { s.crit += v; } },
  { id: 'sharpshooter', name: 'SHARPSHOOTER', max: 5, v: (m) => 0.4 * m, text: (v) => `+${pct(v)} crit damage`, apply: (s, v) => { s.critMult += v; } },
  { id: 'thickhide', name: 'THICK HIDE', max: 5, v: (m) => Math.round(18 * m), text: (v) => `+${v} max HP, take ${Math.round(v / 4)}% less damage`, apply: (s, v) => { s.maxHp += v; s.armor += v / 400; } },
  { id: 'spurs', name: 'SPURS', max: 4, v: (m) => 0.09 * m, text: (v) => `+${pct(v)} move speed, faster dash`, apply: (s, v) => { s.speed *= 1 + v; s.dashCd *= 1 - v * 0.6; } },
  { id: 'magnet', name: 'MAGNET HAT', max: 4, v: (m) => 0.4 * m, text: (v) => `+${pct(v)} pickup radius`, apply: (s, v) => { s.pickup *= 1 + v; } },
  { id: 'horseshoe', name: 'LUCKY HORSESHOE', max: 5, v: (m) => r1(1 * m), text: (v) => `+${v} luck (better perks and more gold)`, apply: (s, v) => { s.luck += v; } },
  { id: 'dynamite', name: 'DYNAMITE BELT', max: 4, v: (m) => Math.round(26 * m), text: (v) => `Throw dynamite every few seconds (${v} damage)`, apply: (s, v) => { s.dynamite = s.dynamite ? { dmg: Math.max(s.dynamite.dmg, v) * 1.15, every: s.dynamite.every * 0.8 } : { dmg: v, every: 3.2 }; } },
  { id: 'lasso', name: 'LASSO', max: 4, v: (m) => Math.round(1 + m), text: (v) => `Every 5s, rope ${v} enemies and stun them`, apply: (s, v) => { s.lasso = s.lasso ? { count: s.lasso.count + v, every: s.lasso.every * 0.85, dur: s.lasso.dur + 0.2 } : { count: v, every: 5, dur: 1.4 }; } },
  { id: 'whiskey', name: 'WHISKEY', max: 99, instant: true, v: (m) => Math.round(8 * (m - 1)), text: (v) => v > 0 ? `Full heal and +${v} max HP` : 'Full heal', apply: (s, v) => { s.maxHp += v; } },
  { id: 'bountyhunter', name: 'BOUNTY HUNTER', max: 5, v: (m) => 0.2 * m, text: (v) => `+${pct(v)} gold from everything`, apply: (s, v) => { s.goldMult += v; } },
  { id: 'fasthands', name: 'FAST HANDS', max: 4, v: (m) => 0.18 * m, text: (v) => `Reload ${pct(v)} faster`, apply: (s, v) => { s.reloadMult *= 1 / (1 + v); } },
];
export const PERK_BY_ID = Object.fromEntries(PERKS.map((p) => [p.id, p]));

/** Base stat block before perks. */
export function baseStats() {
  return {
    damage: REVOLVER.damage, dmgMult: 1, fireRate: 1, cylinder: REVOLVER.cylinder, reloadMult: 1,
    crit: REVOLVER.crit, critMult: REVOLVER.critMult, range: REVOLVER.range, split: 0, splitDmg: 0, pierce: 0,
    maxHp: PLAYER.hp, armor: 0, speed: PLAYER.speed, pickup: PLAYER.pickup, luck: 0, goldMult: 1,
    dashCd: DASH.cooldown, dynamite: null, lasso: null,
  };
}

/** Stats from a list of owned perks [{id, rarity}]. */
export function computeStats(perks) {
  const s = baseStats();
  for (const o of perks) { const P = PERK_BY_ID[o.id]; if (P) P.apply(s, P.v(RARITY_MULT[o.rarity])); }
  s.armor = Math.min(0.5, s.armor);
  s.interval = REVOLVER.interval / s.fireRate;
  s.reload = REVOLVER.reload * s.reloadMult;
  s.crit = Math.min(0.75, s.crit);
  return s;
}

export const stacksOf = (perks, id) => perks.filter((p) => p.id === id).length;

/** Roll n distinct perk offers the player can still take. */
export function rollChoices(r, perks, luck = 0, n = 3, bonusRarity = 0) {
  const avail = PERKS.filter((P) => stacksOf(perks, P.id) < P.max);
  const out = [];
  const pool = avail.slice();
  while (out.length < n && pool.length) {
    const i = Math.floor(r() * pool.length);
    const P = pool.splice(i, 1)[0];
    const rarity = Math.min(5, rollRarity(r, luck) + bonusRarity);
    out.push({ id: P.id, rarity });
  }
  return out;
}

export function perkText(o) { const P = PERK_BY_ID[o.id]; return P.text(P.v(RARITY_MULT[o.rarity])); }

/** Add a perk to a build: keeps the HP gain from max-HP perks, Whiskey heals fully. Returns new stats. */
export function applyPerk(b, choice) {
  const before = computeStats(b.perks).maxHp;
  b.perks.push({ id: choice.id, rarity: choice.rarity });
  const S = computeStats(b.perks);
  if (S.maxHp > before) b.hp += S.maxHp - before;
  if (choice.id === 'whiskey') b.hp = S.maxHp;
  b.hp = Math.min(b.hp, S.maxHp);
  return S;
}
