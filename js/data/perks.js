// Run perks. 24 cards, none of them plain stats: each one changes how you fight.
// A perk takes one of 6 slots at Lv 1; picking it again levels it up, to Lv 5.
// About 1 card in 10 is GOLD: 2 levels at once. Every perk has one partner: hold
// both (any level) and their evolution shows up as a 4th card in the next wave
// break. Taking it merges the two into one slot, at their two levels added (max 5).
// A build lasts a whole area (bounty 1, bounty 2, the boss).
// computeStats() also folds in the equipped gear (loot.js).
import { PLAYER, DASH } from './enemies.js';
import { GUNS, applyGear, STATS } from './loot.js';

export const MAX_SLOTS = 6;
export const MAX_LV = 5;
export const GOLD_CHANCE = 0.1;

const pct = (v) => Math.round(v * 100) + '%';
const sec = (v) => (Math.round(v * 10) / 10) + 's';
/** Value at level lv (1..5) from a 5-entry table. */
export const at = (arr, lv) => arr[Math.max(1, Math.min(MAX_LV, lv | 0)) - 1];

/*
 * V: per-level tables (Lv 1..5). Damage numbers are multiples of your gun's damage (G),
 * so perks grow with your gear. apply(s, lv) marks s.pk[id] = lv (the engine reads it)
 * and sets the few stat blocks the gun code uses (split, pierce, ricochet, dynamite, lasso).
 * text(lv): the card line at that level. kind: k = kept, r = reworked, n = new.
 */
const V = {
  split: { n: [1, 1, 2, 2, 3], dmg: [0.6, 0.75, 0.7, 0.85, 0.8] },
  pierce: { n: [1, 2, 3, 4, 5] },
  dynamite: { every: [5, 4.4, 3.7, 3.1, 2.5], dmg: [3, 3.5, 4, 4.5, 5], r: [28, 30, 32, 34, 36] },
  lasso: { n: [1, 1, 2, 2, 3], dur: [1, 1.25, 1.5, 1.75, 2] },
  fan: { n: [2, 3, 4, 5, 6] },
  headhunter: { every: [7, 6, 5, 4, 3] },
  explosive: { dmg: [0.6, 0.8, 1, 1.2, 1.5], r: [18, 20, 22, 24, 26] },
  lastbullet: { mult: [2, 2.5, 3, 3.5, 4] },
  reloadring: { n: [6, 8, 10, 13, 16] },
  spiked: { dmg: [0.8, 1.2, 1.6, 2, 2.5] },
  afterimage: { dmg: [1, 1.25, 1.5, 1.75, 2], back: [0.25, 0.375, 0.5, 0.625, 0.75] },
  flask: { heal: [0.4, 0.55, 0.7, 0.85, 1] },
  vulture: { n: [1, 1, 1, 2, 2], every: [1.6, 1.4, 1.2, 1.1, 1], dmg: [1, 1.2, 1.4, 1.4, 1.6] },
  burning: { dps: [0.4, 0.55, 0.7, 0.85, 1] },
  knives: { n: [2, 3, 4, 5, 6] },
  tinstar: { every: [14, 12, 10, 8, 6] },
  snakeoil: { chance: [0.04, 0.0675, 0.095, 0.1225, 0.15] },
  wanted: { every: [12, 10.5, 9, 7.5, 6], coins: [3, 4, 5, 6, 8] },
  ricochet: { n: [1, 2, 3, 4, 5] },
  storm: { n: [2, 3, 4, 5, 6] },
  posse: { n: [1, 1, 2, 2, 3], every: [1.2, 1.05, 1, 0.9, 0.8] },
  trailblazer: { dur: [2, 2.75, 3.5, 4.25, 5] },
  sentry: { every: [12, 10.5, 9, 7.5, 6] },
  gatlingnest: { every: [12, 11, 10, 9, 8.5], life: 6, fast: 2 }, // 2 turrets a drop; `fast`: seconds of 3x fire after a reload
  tumbleweeds: { every: [5, 4.25, 3.5, 2.75, 2] },
};
export const PERK_VALUES = V;
export const KNIFE_DMG = 0.7, STORM_DMG = 0.8, POSSE_DMG = 0.6, FIRE_DPS = 0.8, SENTRY_DMG = 0.4, WEED_DMG = 1.2, RING_DMG = 0.6, BURN_TIME = 3;

const mk = (id, name, kind, text, apply) => ({ id, name, kind, text, apply: (s, lv) => { s.pk[id] = lv; if (apply) apply(s, lv); } });
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export const PERKS = [
  mk('split', 'SPLIT SHOT', 'k', (l) => `Fire ${plural(at(V.split.n, l), 'extra bullet', 'extra bullets')} in a spread (${pct(at(V.split.dmg, l))} damage)`,
    (s, l) => { s.split += at(V.split.n, l); s.splitDmg = Math.max(s.splitDmg, at(V.split.dmg, l)); }),
  mk('pierce', 'PIERCING ROUNDS', 'k', (l) => `Bullets go through ${plural(at(V.pierce.n, l), 'enemy', 'enemies')}`, (s, l) => { s.pierce += at(V.pierce.n, l); }),
  mk('dynamite', 'DYNAMITE BELT', 'k', (l) => `Throw dynamite at the crowd every ${sec(at(V.dynamite.every, l))} (${pct(at(V.dynamite.dmg, l))} gun damage)`,
    (s, l) => { s.dynamite = { dmgX: at(V.dynamite.dmg, l), every: at(V.dynamite.every, l), r: at(V.dynamite.r, l) }; }),
  mk('lasso', 'LASSO', 'k', (l) => `Every 5s, rope the ${plural(at(V.lasso.n, l), 'toughest enemy', 'toughest enemies')} nearby: yank and stun ${sec(at(V.lasso.dur, l))}`,
    (s, l) => { s.lasso = { count: at(V.lasso.n, l), every: 5, dur: at(V.lasso.dur, l) }; }),
  mk('fan', 'FAN THE HAMMER', 'r', (l) => `After a reload, your next ${at(V.fan.n, l)} shots fire 3x as fast`),
  mk('headhunter', 'HEADHUNTER', 'r', (l) => `Every ${ord(at(V.headhunter.every, l))} shot is a sure crit that pierces`),
  mk('explosive', 'EXPLOSIVE ROUNDS', 'r', (l) => `Kills explode, hurting enemies around them (${pct(at(V.explosive.dmg, l))} gun damage)`),
  mk('lastbullet', 'LAST BULLET', 'r', (l) => `The last bullet in the cylinder hits ${at(V.lastbullet.mult, l)}x as hard and explodes`),
  mk('reloadring', 'RELOAD RING', 'r', (l) => `Reloading fires a ring of ${at(V.reloadring.n, l)} bullets around you`),
  mk('spiked', 'SPIKED VEST', 'r', (l) => `Enemies that touch you get hurt (${pct(at(V.spiked.dmg, l))} gun damage) and knocked back`),
  mk('afterimage', 'AFTERIMAGE', 'r', (l) => `Dashing through enemies hurts them; a hit gives back ${pct(at(V.afterimage.back, l))} of the dash cooldown`),
  mk('flask', 'WHISKEY FLASK', 'r', (l) => `Once a wave, drop under 30% HP and you drink: heal ${pct(at(V.flask.heal, l))}`),
  mk('vulture', 'VULTURE FRIEND', 'r', (l) => `${at(V.vulture.n, l) > 1 ? '2 vultures circle' : 'A vulture circles'} you, grabbing XP and coins and pecking enemies every ${sec(at(V.vulture.every, l))} (${pct(at(V.vulture.dmg, l))} gun damage)`),
  mk('burning', 'BURNING ROUNDS', 'n', (l) => `Hits set enemies on fire for 3s (${pct(at(V.burning.dps, l))} gun damage a second)`),
  mk('knives', 'BOWIE KNIVES', 'n', (l) => `${at(V.knives.n, l)} knives circle you, cutting what they touch`),
  mk('tinstar', 'TIN STAR', 'n', (l) => `A shield blocks one hit, back in ${sec(at(V.tinstar.every, l))}`),
  mk('snakeoil', 'SNAKE OIL', 'n', (l) => `Kills have a ${pct(at(V.snakeoil.chance, l))} chance to heal you`),
  mk('wanted', 'WANTED POSTER', 'n', (l) => `Every ${sec(at(V.wanted.every, l))} an enemy is marked WANTED: kill it for gold and a heal`),
  mk('ricochet', 'RICOCHET', 'n', (l) => `Bullets bounce to ${plural(at(V.ricochet.n, l), 'more enemy', 'more enemies')}`, (s, l) => { s.ric += at(V.ricochet.n, l); }),
  mk('storm', 'STORM ROUNDS', 'n', (l) => `Every 6th bullet calls lightning that chains to ${at(V.storm.n, l)} enemies`),
  mk('posse', 'POSSE', 'n', (l) => `${plural(at(V.posse.n, l), 'deputy rides', 'deputies ride')} with you, shooting the nearest enemy every ${sec(at(V.posse.every, l))}`),
  mk('trailblazer', 'TRAIL BLAZER', 'n', (l) => `Dashing leaves a line of fire that burns for ${sec(at(V.trailblazer.dur, l))}`),
  mk('sentry', 'SENTRY GUN', 'n', (l) => `Every ${sec(at(V.sentry.every, l))}, drop a gatling turret that fires for 6s`),
  mk('tumbleweeds', 'TUMBLEWEEDS', 'n', (l) => `Every ${sec(at(V.tumbleweeds.every, l))} a tumbleweed rolls out, bowling enemies over`),
];
function ord(n) { return n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'); }

/** Evolutions: [perk a, perk b] merge into one. They keep both perks' effects (at the evolution's level) plus a twist. */
const evo = (id, name, a, b, text) => ({ id, name, evo: true, from: [a, b], text, apply: (s, lv) => { PERK_BY_ID[a].apply(s, lv); PERK_BY_ID[b].apply(s, lv); s.pk[id] = lv; } });
export const EVOS = [
  evo('cluster', 'CLUSTER BOMBS', 'dynamite', 'explosive', () => 'Every stick bursts into 4 smaller blasts, and blast kills explode again'),
  evo('bulletstorm', 'BULLET STORM', 'ricochet', 'pierce', () => 'Bullets pierce and bounce, and also bounce off the screen edges for 2s'),
  evo('whirlwind', 'WHIRLWIND', 'knives', 'afterimage', () => 'Twice the knives on a wider spin; dashing flings them out and they fly back'),
  evo('wildfire', 'WILDFIRE', 'burning', 'trailblazer', () => 'Burning enemies spread the fire when they die; your dash trail burns twice as long'),
  evo('gatlingnest', 'GATLING NEST', 'sentry', 'fan', (l) => `Every ${sec(at(V.gatlingnest.every, l))}, drop 2 gatling turrets that fire for 6s; after you reload they fire 3x as fast`),
  evo('badge', "SHERIFF'S BADGE", 'tinstar', 'spiked', () => 'Your shield comes back twice as fast and blasts enemies away when it breaks'),
  evo('thunderhead', 'THUNDERHEAD', 'storm', 'headhunter', () => 'Every sure crit calls lightning too'),
  evo('deadoralive', 'DEAD OR ALIVE', 'wanted', 'vulture', () => 'Two WANTED marks at once; the vulture hunts them and drags their gold to you'),
  evo('buckshot', 'BUCKSHOT', 'split', 'lastbullet', () => 'Your last bullet is a wide shotgun blast that knocks everything back'),
  evo('roundup', 'ROUND-UP', 'lasso', 'posse', () => 'Deputies throw lassos too, and roped enemies get dragged together into one pile'),
  evo('medicine', 'MEDICINE SHOW', 'flask', 'snakeoil', () => 'Every heal sends out a shockwave that hurts nearby enemies; the flask works twice a wave'),
  evo('dustdevil', 'DUST DEVIL', 'reloadring', 'tumbleweeds', () => 'Reloading spins up a dust devil that wanders the field, sucking enemies in and shredding them'),
];
export const PERK_BY_ID = Object.fromEntries([...PERKS, ...EVOS].map((p) => [p.id, p]));
/** perk id -> its evolution */
export const EVO_OF = {};
for (const E of EVOS) for (const id of E.from) EVO_OF[id] = E;
export const partnerOf = (id) => { const E = EVO_OF[id]; return E ? E.from.find((x) => x !== id) : null; };

/** Base stat block before gear and perks. The gun type sets the firing pattern. */
export function baseStats(gunBase = 'revolver') {
  const T = GUNS[gunBase] || GUNS.revolver;
  return {
    gun: gunBase in GUNS ? gunBase : 'revolver',
    damage: T.dmg, dmgMult: 1, fireRate: 1, cylinder: T.cyl, reloadMult: 1, interval0: T.interval, reload0: T.reload,
    crit: T.crit, critMult: T.critMult, range: T.range, bulletSpeed: T.speed, pellets: T.pellets || 1, spread: T.spread || 0, jitter: T.jitter || 0,
    split: 0, splitDmg: 0, pierce: T.pierce || 0, ric: 0,
    maxHp: PLAYER.hp, armor: 0, speed: PLAYER.speed, pickup: PLAYER.pickup, luck: 0, goldMult: 1, xpMult: 1, leech: 0, dodge: 0,
    dashCd: DASH.cooldown, dynamite: null, lasso: null, fx: {}, pk: {},
  };
}

/** Old saves held [{id, rarity}] stacks; a build is now [{id, lv}] slots. Unknown perks are dropped. */
export function normPerks(perks) {
  if (!Array.isArray(perks)) return [];
  const out = [];
  for (const o of perks) {
    if (!o || !PERK_BY_ID[o.id]) continue;
    const have = out.find((x) => x.id === o.id);
    const lv = o.lv ? o.lv | 0 : 1;
    if (have) have.lv = Math.min(MAX_LV, have.lv + lv);
    else if (out.length < MAX_SLOTS) out.push({ id: o.id, lv: Math.max(1, Math.min(MAX_LV, lv)) });
  }
  return out;
}

/** Stats from equipped gear {gun, hat, duster, boots, charm} and the perk slots [{id, lv}]. */
export function computeStats(perks, gear = null, meta = null) {
  const s = baseStats(gear && gear.gun ? gear.gun.base : 'revolver');
  applyGear(s, gear);
  if (meta) for (const l of meta) if (STATS[l.k]) STATS[l.k].apply(s, l.v); // permanent upgrades + Legend
  for (const o of perks || []) { const P = PERK_BY_ID[o.id]; if (P) P.apply(s, o.lv || 1); }
  s.armor = Math.min(0.5, s.armor);
  s.dodge = Math.min(0.5, s.dodge);
  s.interval = s.interval0 / s.fireRate;
  s.reload = s.reload0 * s.reloadMult;
  s.crit = Math.min(0.75, s.crit);
  s.dashCd = Math.max(0.45, s.dashCd);
  return s;
}

export const slotOf = (perks, id) => perks.find((p) => p.id === id) || null;
export const levelOf = (perks, id) => { const o = slotOf(perks, id); return o ? o.lv : 0; };
/** A perk that's gone into an evolution you hold can't be offered again. */
function merged(perks, id) { const E = EVO_OF[id]; return !!(E && slotOf(perks, E.id)); }

/** Perks a card may offer: not maxed, not merged away; with all 6 slots full, only perks you hold. */
export function offerable(perks) {
  const full = perks.length >= MAX_SLOTS;
  const held = perks.filter((o) => o.lv < MAX_LV).map((o) => o.id);
  if (full) return held;
  return [...held, ...PERKS.filter((P) => !slotOf(perks, P.id) && !merged(perks, P.id)).map((P) => P.id)];
}

/** Roll n distinct cards: [{id, gold}]. GOLD = 2 levels at once. Empty when every slot is full and maxed. */
export function rollChoices(r, perks, luck = 0, n = 3) {
  const pool = offerable(perks), out = [];
  const goldP = GOLD_CHANCE * (1 + 0.05 * luck);
  while (out.length < n && pool.length) {
    const id = pool.splice(Math.floor(r() * pool.length), 1)[0];
    out.push({ id, gold: r() < goldP });
  }
  return out;
}

/** Evolutions you could take now (both perks held, as perks). */
export function evolutionsReady(perks) {
  return EVOS.filter((E) => E.from.every((id) => slotOf(perks, id)));
}
/** The evolution card for a wave break (one at a time), or null. */
export function evolutionCard(r, perks) {
  const ready = evolutionsReady(perks);
  if (!ready.length) return null;
  const E = ready[Math.floor(r() * ready.length)];
  return { id: E.id, evo: true, lv: evoLevel(perks, E) };
}
export const evoLevel = (perks, E) => Math.min(MAX_LV, E.from.reduce((t, id) => t + levelOf(perks, id), 0));

/** The level a card would bring its perk to. */
export function cardLevel(perks, choice) {
  if (choice.evo) return choice.lv || evoLevel(perks, PERK_BY_ID[choice.id]);
  return Math.min(MAX_LV, levelOf(perks, choice.id) + (choice.gold ? 2 : 1));
}
export function perkText(choice, perks = []) { const P = PERK_BY_ID[choice.id]; return P.text(cardLevel(perks, choice)); }

/** Take a card: a new perk, a level-up, or an evolution (merges its two perks into one slot). Returns new stats. */
export function applyPerk(b, choice) {
  const P = PERK_BY_ID[choice.id]; if (!P) return computeStats(b.perks, b.gear, b.meta);
  const before = computeStats(b.perks, b.gear, b.meta).maxHp;
  if (P.evo && !slotOf(b.perks, P.id)) { // merge the two partners into one slot
    const lv = evoLevel(b.perks, P), i = b.perks.findIndex((o) => P.from.includes(o.id));
    b.perks = b.perks.filter((o) => !P.from.includes(o.id));
    b.perks.splice(Math.max(0, Math.min(i, b.perks.length)), 0, { id: P.id, lv: Math.max(1, lv) });
  } else {
    const have = slotOf(b.perks, P.id);
    if (have) have.lv = Math.min(MAX_LV, have.lv + (choice.gold ? 2 : 1));
    else if (b.perks.length < MAX_SLOTS) b.perks.push({ id: P.id, lv: choice.gold ? 2 : 1 });
  }
  const S = computeStats(b.perks, b.gear, b.meta);
  if (S.maxHp > before) b.hp += S.maxHp - before;
  b.hp = Math.min(b.hp, S.maxHp);
  return S;
}
