// Level-up perks. Every card rolls a rarity (luck shifts the odds upward);
// the rarity multiplies the perk's value. Perks stack up to `max` times.
// computeStats() also folds in the equipped gear (loot.js).
import { PLAYER, DASH } from './enemies.js';

export { RARITY, RARITY_MULT, rarityWeights, rollRarity } from './rarity.js';
import { RARITY_MULT, rollRarity } from './rarity.js';
import { GUNS, applyGear, STATS } from './loot.js';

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
  { id: 'lasso', name: 'LASSO', max: 4, v: (m) => Math.round(1 + m), text: (v) => `Every 5s, rope the ${v} toughest enemies nearby: yank and stun them`, apply: (s, v) => { s.lasso = s.lasso ? { count: s.lasso.count + v, every: s.lasso.every * 0.85, dur: s.lasso.dur + 0.2 } : { count: v, every: 5, dur: 1.4 }; } },
  { id: 'whiskey', name: 'WHISKEY', max: 99, instant: true, v: (m) => Math.round(8 * (m - 1)), text: (v) => v > 0 ? `Full heal and +${v} max HP` : 'Full heal', apply: (s, v) => { s.maxHp += v; } },
  { id: 'bountyhunter', name: 'BOUNTY HUNTER', max: 5, v: (m) => 0.2 * m, text: (v) => `+${pct(v)} gold from everything`, apply: (s, v) => { s.goldMult += v; } },
  { id: 'fasthands', name: 'FAST HANDS', max: 4, v: (m) => 0.18 * m, text: (v) => `Reload ${pct(v)} faster`, apply: (s, v) => { s.reloadMult *= 1 / (1 + v); } },
];
export const PERK_BY_ID = Object.fromEntries(PERKS.map((p) => [p.id, p]));

/** Base stat block before gear and perks. The gun type sets the firing pattern. */
export function baseStats(gunBase = 'revolver') {
  const T = GUNS[gunBase] || GUNS.revolver;
  return {
    gun: gunBase in GUNS ? gunBase : 'revolver',
    damage: T.dmg, dmgMult: 1, fireRate: 1, cylinder: T.cyl, reloadMult: 1, interval0: T.interval, reload0: T.reload,
    crit: T.crit, critMult: T.critMult, range: T.range, bulletSpeed: T.speed, pellets: T.pellets || 1, spread: T.spread || 0, jitter: T.jitter || 0,
    split: 0, splitDmg: 0, pierce: T.pierce || 0,
    maxHp: PLAYER.hp, armor: 0, speed: PLAYER.speed, pickup: PLAYER.pickup, luck: 0, goldMult: 1, xpMult: 1, leech: 0, dodge: 0,
    dashCd: DASH.cooldown, dynamite: null, lasso: null, fx: {},
  };
}

/** Stats from equipped gear {gun, hat, duster, boots, charm} and owned perks [{id, rarity}]. */
export function computeStats(perks, gear = null, meta = null) {
  const s = baseStats(gear && gear.gun ? gear.gun.base : 'revolver');
  applyGear(s, gear);
  if (meta) for (const l of meta) if (STATS[l.k]) STATS[l.k].apply(s, l.v); // permanent upgrades + Legend
  for (const o of perks) { const P = PERK_BY_ID[o.id]; if (P) P.apply(s, P.v(RARITY_MULT[o.rarity])); }
  s.armor = Math.min(0.5, s.armor);
  s.dodge = Math.min(0.5, s.dodge);
  s.interval = s.interval0 / s.fireRate;
  s.reload = s.reload0 * s.reloadMult;
  s.crit = Math.min(0.75, s.crit);
  s.dashCd = Math.max(0.45, s.dashCd);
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
  const before = computeStats(b.perks, b.gear, b.meta).maxHp;
  b.perks.push({ id: choice.id, rarity: choice.rarity });
  const S = computeStats(b.perks, b.gear, b.meta);
  if (S.maxHp > before) b.hp += S.maxHp - before;
  if (choice.id === 'whiskey') b.hp = S.maxHp;
  b.hp = Math.min(b.hp, S.maxHp);
  return S;
}
