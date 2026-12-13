// Loot: 6 gear slots, base types, 6 rarities, random affixes, 10 named Uniques,
// 6 boss items (one per boss) and Blacksmith upgrades (+1..+10, +10% stats each).
// Items are plain JSON (they live in the save). Numbers that come from the
// rarity / item level / + level are derived on read, so balance can change later
// without touching saves; rolled affix values are stored (boss items derive theirs).
import { RARITY, rollRarity } from './rarity.js';
import { AREA_LOOT } from './map.js';

export const SLOTS = ['gun', 'hat', 'duster', 'boots', 'charm', 'belt'];
export const SLOT_NAMES = { gun: 'GUN', hat: 'HAT', duster: 'DUSTER', boots: 'BOOTS', charm: 'CHARM', belt: 'BELT' };
/** Implicit power by rarity, and how many random affixes each rarity rolls. */
export const POWER = [1, 1.2, 1.45, 1.8, 2.25, 2.8];
export const AFFIX_COUNT = [0, 1, 1, 2, 3, 4];
export const INVENTORY_CAP = 60; // the old 30 + the Saddlebag's 30, for everyone

/* ---------------- base types ---------------- */
/** Gun types set the firing pattern. dmg = per bullet (per pellet for the scattergun). */
export const GUNS = {
  revolver: { name: 'REVOLVER', dmg: 10, interval: 0.30, cyl: 6, reload: 1.0, range: 165, speed: 330, crit: 0.12, critMult: 2.2, w: 3,
    blurb: 'Six shots, quick reload' },
  scattergun: { name: 'SCATTERGUN', dmg: 6.5, pellets: 5, spread: 0.38, interval: 0.62, cyl: 2, reload: 1.15, range: 140, speed: 300, crit: 0.08, critMult: 2.0, w: 3,
    blurb: 'Spread of 5 pellets, short range' },
  rifle: { name: 'RIFLE', dmg: 21, interval: 0.68, cyl: 5, reload: 1.35, range: 235, speed: 480, crit: 0.2, critMult: 2.4, pierce: 2, w: 3,
    blurb: 'Slow, long range, pierces 2' },
  twin: { name: 'TWIN PISTOLS', dmg: 6, interval: 0.16, cyl: 12, reload: 1.25, range: 150, speed: 340, crit: 0.1, critMult: 2.0, w: 3,
    blurb: 'Fires from both hands, fast' },
  gatling: { name: 'GATLING', dmg: 3.6, interval: 0.085, cyl: 60, reload: 2.2, range: 170, speed: 360, crit: 0.08, critMult: 2.0, jitter: 0.09, minRarity: 3, w: 2,
    blurb: 'Bullet hose (Epic+ only)' },
};
export const HATS = {
  stetson: { name: 'STETSON', w: 3 }, bowler: { name: 'BOWLER', w: 2 }, sombrero: { name: 'SOMBRERO', w: 2 },
  tophat: { name: 'TOP HAT', w: 1 }, cavalry: { name: 'CAVALRY HAT', w: 2 },
};
export const DUSTERS = { duster: { name: 'DUSTER', w: 3 }, poncho: { name: 'PONCHO', w: 2 }, vest: { name: 'VEST', w: 2 } };
export const BOOTS = { riding: { name: 'RIDING BOOTS', w: 3 }, spurred: { name: 'SPURRED BOOTS', w: 2 }, moccasins: { name: 'MOCCASINS', w: 2 } };
export const CHARMS = {
  horseshoe: { name: 'HORSESHOE', w: 3 }, badge: { name: 'TIN STAR', w: 2 }, rabbit: { name: "RABBIT'S FOOT", w: 2 }, arrowhead: { name: 'ARROWHEAD', w: 2 },
  cards: { name: 'PLAYING CARDS', w: 0 }, feather: { name: 'FEATHER', w: 0 }, shell: { name: 'SHELL', w: 0 }, // unique / boss-only looks
};
export const BELTS = { gunbelt: { name: 'GUN BELT', w: 3 }, bandolier: { name: 'BANDOLIER', w: 2 }, sash: { name: 'SASH', w: 2 }, lantern: { name: 'LANTERN BELT', w: 0 } };
export const BASES = { gun: GUNS, hat: HATS, duster: DUSTERS, boots: BOOTS, charm: CHARMS, belt: BELTS };

/* ---------------- stats ---------------- */
const pct = (v) => Math.round(v * 100) + '%';
/** Every stat an item can carry: label for the UI + how it changes the stat block. */
export const STATS = {
  gundmg: { label: 'Damage', fmt: (v) => String(Math.round(v * 10) / 10), apply: (s, v) => { s.damage = v; } },
  dmg: { label: 'Damage', fmt: (v) => '+' + pct(v), apply: (s, v) => { s.dmgMult += v; } },
  rate: { label: 'Fire rate', fmt: (v) => '+' + pct(v), apply: (s, v) => { s.fireRate += v; } },
  reload: { label: 'Reload speed', fmt: (v) => '+' + pct(v), apply: (s, v) => { s.reloadMult *= 1 / (1 + v); } },
  crit: { label: 'Crit chance', fmt: (v) => '+' + pct(v), apply: (s, v) => { s.crit += v; } },
  critdmg: { label: 'Crit damage', fmt: (v) => '+' + pct(v), apply: (s, v) => { s.critMult += v; } },
  hp: { label: 'Max HP', fmt: (v) => '+' + Math.round(v), apply: (s, v) => { s.maxHp += Math.round(v); } },
  armor: { label: 'Damage taken', fmt: (v) => '-' + pct(v), apply: (s, v) => { s.armor += v; } },
  speed: { label: 'Move speed', fmt: (v) => '+' + pct(v), apply: (s, v) => { s.speed *= 1 + v; } },
  dashcd: { label: 'Dash cooldown', fmt: (v) => '-' + pct(v), apply: (s, v) => { s.dashCd *= 1 - v; } },
  luck: { label: 'Luck', fmt: (v) => '+' + Math.round(v * 10) / 10, apply: (s, v) => { s.luck += v; } },
  gold: { label: 'Gold', fmt: (v) => '+' + pct(v), apply: (s, v) => { s.goldMult += v; } },
  pickup: { label: 'Pickup radius', fmt: (v) => '+' + pct(v), apply: (s, v) => { s.pickup *= 1 + v; } },
  xp: { label: 'XP gain', fmt: (v) => '+' + pct(v), apply: (s, v) => { s.xpMult += v; } },
  leech: { label: 'Heal on kill', fmt: (v) => pct(v) + ' chance', apply: (s, v) => { s.leech += v; } },
  pierce: { label: 'Pierce', fmt: (v) => '+' + Math.round(v), apply: (s, v) => { s.pierce += Math.round(v); } },
};

/** Random affix pool. Values roll in [lo, hi], then scale with rarity (and item level for flat ones). */
export const AFFIXES = [
  { k: 'dmg', lo: 0.04, hi: 0.08, w: 4, adj: 'BRUTAL' },
  { k: 'rate', lo: 0.04, hi: 0.08, w: 4, adj: 'QUICK' },
  { k: 'reload', lo: 0.06, hi: 0.12, w: 3, adj: 'SLICK' },
  { k: 'crit', lo: 0.02, hi: 0.04, w: 3, adj: 'KEEN' },
  { k: 'critdmg', lo: 0.1, hi: 0.2, w: 3, adj: 'DEADLY' },
  { k: 'hp', lo: 6, hi: 12, w: 4, adj: 'STURDY', flat: true },
  { k: 'speed', lo: 0.03, hi: 0.06, w: 3, adj: 'SWIFT' },
  { k: 'luck', lo: 0.3, hi: 0.6, w: 2, adj: 'LUCKY' },
  { k: 'gold', lo: 0.05, hi: 0.1, w: 3, adj: 'GILDED' },
  { k: 'pickup', lo: 0.1, hi: 0.2, w: 2, adj: 'GREEDY' },
  { k: 'xp', lo: 0.05, hi: 0.1, w: 2, adj: 'WISE' },
  { k: 'leech', lo: 0.04, hi: 0.08, w: 2, adj: 'THIRSTY' },
  { k: 'pierce', lo: 1, hi: 1, w: 1, adj: 'PIERCING', flat: true, slots: ['gun'], noScale: true },
];
export const AFFIX_BY_K = Object.fromEntries(AFFIXES.map((a) => [a.k, a]));

/* ---------------- uniques ---------------- */
/** 10 named Uniques: fixed slot/base/rarity, a special effect (fx), and fixed bonus affixes. */
export const UNIQUES = [
  { id: 'peacemaker', name: 'THE PEACEMAKER', slot: 'gun', base: 'revolver', rarity: 4, fx: 'ricochet', text: 'Bullets ricochet to a second enemy', affixes: [['dmg', 0.12], ['rate', 0.08]] },
  { id: 'widowmaker', name: 'WIDOWMAKER', slot: 'gun', base: 'rifle', rarity: 5, fx: 'boomcrit', text: 'Crits explode', affixes: [['crit', 0.08], ['critdmg', 0.35]] },
  { id: 'gavel', name: "JUDGE'S GAVEL", slot: 'gun', base: 'revolver', rarity: 4, fx: 'gavel', text: 'Every 6th shot hits for 5x', affixes: [['dmg', 0.1], ['reload', 0.15]] },
  { id: 'organ', name: "DEVIL'S ORGAN", slot: 'gun', base: 'gatling', rarity: 5, fx: 'infpierce', text: 'Bullets pierce everything', affixes: [['rate', 0.1], ['dmg', 0.1]] },
  { id: 'stetson', name: 'STETSON OF STARS', slot: 'hat', base: 'stetson', rarity: 4, fx: 'stars', text: 'Stars fall on your enemies', affixes: [['luck', 0.8], ['crit', 0.04]] },
  { id: 'ghost', name: 'GHOST DUSTER', slot: 'duster', base: 'duster', rarity: 4, fx: 'dodge', text: '20% chance to dodge any hit', affixes: [['speed', 0.06], ['hp', 14]] },
  { id: 'rattler', name: 'RATTLER BOOTS', slot: 'boots', base: 'riding', rarity: 4, fx: 'venom', text: 'Leave a venom trail that poisons', affixes: [['speed', 0.06], ['dmg', 0.06]] },
  { id: 'goldspurs', name: 'GOLDEN SPURS', slot: 'boots', base: 'spurred', rarity: 5, fx: 'goldspurs', text: '+75% gold, coins fly to you', affixes: [['gold', 0.75]] },
  { id: 'deadmans', name: "DEAD MAN'S HAND", slot: 'charm', base: 'cards', rarity: 5, fx: 'deadmans', text: 'Cheat death once per run', affixes: [['hp', 20], ['luck', 0.6]] },
  { id: 'thunderbird', name: 'THUNDERBIRD FEATHER', slot: 'charm', base: 'feather', rarity: 4, fx: 'chain', text: 'Crits chain lightning to 3 enemies', affixes: [['crit', 0.05], ['critdmg', 0.25]] },
];
export const UNIQUE_BY_ID = Object.fromEntries(UNIQUES.map((u) => [u.id, u]));

/* ---------------- boss gear ---------------- */
/** One item per boss, each a different slot. Legendary-level stats + a power. It drops on the first
 *  win over that boss each trip, grows with the furthest stop you've cleared, and can't be scrapped. */
export const BOSS_GEAR = [
  { id: 'bart', name: "BART'S BLACK HAT", slot: 'hat', base: 'stetson', fx: 'blackhat', text: 'The first shot after every reload is a sure crit', affixes: [['crit', 0.06], ['critdmg', 0.3], ['dmg', 0.08]] },
  { id: 'kate', name: "KATE'S HAND CANNON", slot: 'gun', base: 'revolver', fx: 'cannon', text: 'Every 5th shot is a cannonball that explodes', affixes: [['dmg', 0.12], ['critdmg', 0.25], ['reload', 0.1]] },
  { id: 'undertaker', name: "UNDERTAKER'S SHROUD", slot: 'duster', base: 'duster', fx: 'shroud', text: 'Drop under 25% HP and you turn to smoke: untouchable for 2.5s, once a stop', affixes: [['hp', 18], ['leech', 0.06], ['speed', 0.05]] },
  { id: 'ironhorse', name: 'IRON HORSE BOOTS', slot: 'boots', base: 'riding', fx: 'ironhorse', text: 'Dashing rams enemies for 150% gun damage and knocks them flying', affixes: [['speed', 0.08], ['hp', 12], ['dmg', 0.06]] },
  { id: 'mossback', name: 'MOSSBACK SHELL', slot: 'charm', base: 'shell', fx: 'shell', text: 'Stand still for a moment and your shell hardens: take 40% less damage', affixes: [['hp', 20], ['luck', 0.6], ['crit', 0.03]] },
  { id: 'jack', name: "JACK'S LANTERN", slot: 'belt', base: 'lantern', fx: 'lantern', text: 'Every 3s the lantern throws ghost fire at an enemy: 200% gun damage and sets it ablaze', affixes: [['dmg', 0.1], ['rate', 0.08], ['xp', 0.1]] },
];
export const BOSS_GEAR_BY_ID = Object.fromEntries(BOSS_GEAR.map((b) => [b.id, b]));
export const BOSS_RARITY = 4;        // stats like a Legendary
export const BOSS_COLOR = '#3fd8c4'; // its own look

/* ---------------- Blacksmith ---------------- */
export const MAX_PLUS = 10;
/** Each + raises every stat on the piece by 10% (a +10 piece has double its stats). */
export const plusMult = (it) => 1 + 0.1 * Math.max(0, Math.min(MAX_PLUS, (it && it.plus) | 0));
/** Gold for the next step (+n -> +n+1): 30 x step^2 on stop-1 gear, about 4x that on end-game gear. */
export function upgradeCost(it) {
  const n = (it.plus | 0) + 1, L = Math.max(1, Math.min(36, it.ilvl || 1));
  return n > MAX_PLUS ? 0 : Math.round(30 * n * n * (1 + 3 * (L - 1) / 35));
}
/** Share of Legendary / Mythic drops that come out as a Unique. */
export const UNIQUE_CHANCE = 0.35;
export const DODGE_CHANCE = 0.2;

/* ---------------- generation ---------------- */
const lvlMult = (L) => 1 + 0.1 * (Math.max(1, L) - 1);       // flat stats (gun damage, HP)
const pctMult = (L) => Math.min(2, 1 + 0.02 * (Math.max(1, L) - 1)); // percent stats, gently

function pickWeighted(r, entries) {
  let tot = 0; for (const [, w] of entries) tot += w;
  let x = r() * tot;
  for (const [k, w] of entries) { x -= w; if (x < 0) return k; }
  return entries[entries.length - 1][0];
}

let idCounter = 0;
/** Unique-enough id for an item (time + counter + random). */
export function newItemId(r = Math.random) {
  idCounter = (idCounter + 1) % 1e6;
  return Date.now().toString(36) + idCounter.toString(36) + Math.floor(r() * 1e6).toString(36);
}

function rollAffixes(r, slot, rarity, ilvl, n, taken = []) {
  const out = [];
  const used = new Set(taken);
  for (let i = 0; i < n; i++) {
    const pool = AFFIXES.filter((a) => !used.has(a.k) && (!a.slots || a.slots.includes(slot)));
    if (!pool.length) break;
    const a = AFFIX_BY_K[pickWeighted(r, pool.map((x) => [x.k, x.w]))];
    used.add(a.k);
    let v = a.lo + r() * (a.hi - a.lo);
    if (!a.noScale) v *= (1 + 0.3 * rarity) * (a.flat ? lvlMult(ilvl) : pctMult(ilvl));
    v = a.flat ? Math.round(v) : Math.round(v * 1000) / 1000;
    out.push({ k: a.k, v });
  }
  return out;
}

/**
 * Roll an item.
 * @param {()=>number} r random 0..1
 * @param {{ilvl?:number, luck?:number, floor?:number, rarity?:number, slot?:string, base?:string, unique?:string|false, theme?:string}} o
 * theme: an area id; that area's bases are 3x as likely.
 */
export function makeItem(r, o = {}) {
  const ilvl = Math.max(1, o.ilvl || 1);
  if (o.unique) return makeUnique(r, o.unique, ilvl);
  const rarity = o.rarity ?? rollRarity(r, o.luck || 0, o.floor || 0);
  if (rarity >= 4 && o.unique !== false && r() < UNIQUE_CHANCE) {
    const pool = UNIQUES.filter((u) => u.rarity === rarity && (!o.slot || u.slot === o.slot));
    if (pool.length) return makeUnique(r, pool[Math.floor(r() * pool.length)].id, ilvl);
  }
  const slot = o.slot || pickWeighted(r, [['gun', 3], ['hat', 2], ['duster', 2], ['boots', 2], ['charm', 2], ['belt', 2]]);
  const types = BASES[slot];
  const fav = (o.theme && AREA_LOOT[o.theme] && AREA_LOOT[o.theme][slot]) || [];
  const base = o.base || pickWeighted(r, Object.entries(types).filter(([, t]) => t.w > 0 && (t.minRarity || 0) <= rarity).map(([k, t]) => [k, t.w * (fav.includes(k) ? 3 : 1)]));
  return { id: newItemId(r), slot, base, rarity, ilvl, affixes: rollAffixes(r, slot, rarity, ilvl, AFFIX_COUNT[rarity]), uniq: null, isNew: true };
}

export function makeUnique(r, uid, ilvl = 1) {
  const U = UNIQUE_BY_ID[uid];
  const affixes = U.affixes.map(([k, v]) => ({ k, v: AFFIX_BY_K[k] && AFFIX_BY_K[k].flat ? Math.round(v * lvlMult(ilvl)) : Math.round(v * pctMult(ilvl) * 1000) / 1000 }));
  return { id: newItemId(r), slot: U.slot, base: U.base, rarity: U.rarity, ilvl, affixes, uniq: uid, isNew: true };
}

/** The Common Revolver every save starts with (exactly the Phase 2-3 gun). */
export function starterGun() {
  return { id: 'starter', slot: 'gun', base: 'revolver', rarity: 0, ilvl: 1, affixes: [], uniq: null, isNew: false };
}
export function emptyGear() { return { gun: starterGun(), hat: null, duster: null, boots: null, charm: null, belt: null }; }

/** A boss item at item level ilvl (it grows: main.js raises ilvl as you clear stops). */
export function makeBossItem(bossId, ilvl = 1, r = Math.random) {
  const B = BOSS_GEAR_BY_ID[bossId];
  return { id: newItemId(r), slot: B.slot, base: B.base, rarity: BOSS_RARITY, ilvl: Math.max(1, ilvl), affixes: [], uniq: null, boss: bossId, plus: 0, spent: 0, isNew: true };
}
/** A boss item's own stat lines at its current item level. */
function bossAffixes(it) {
  const B = BOSS_GEAR_BY_ID[it.boss], L = it.ilvl || 1;
  return B.affixes.map(([k, v]) => ({ k, v: AFFIX_BY_K[k] && AFFIX_BY_K[k].flat ? Math.round(v * lvlMult(L)) : Math.round(v * pctMult(L) * 1000) / 1000 }));
}

/* ---------------- reading items ---------------- */
/** Built-in stats from slot + base + rarity + item level. */
export function implicitOf(it) {
  const P = POWER[it.rarity] || 1, L = it.ilvl || 1, pm = pctMult(L);
  const r3 = (v) => Math.round(v * 1000) / 1000;
  switch (it.slot) {
    case 'gun': return [{ k: 'gundmg', v: Math.round(GUNS[it.base].dmg * lvlMult(L) * P * 10) / 10 }];
    case 'hat': return [{ k: 'crit', v: r3(0.03 * P * pm) }];
    case 'duster': return [{ k: 'hp', v: Math.round(10 * P * lvlMult(L)) }, { k: 'armor', v: r3(0.015 * P) }];
    case 'boots': return [{ k: 'speed', v: r3(0.04 * P * pm) }, { k: 'dashcd', v: r3(Math.min(0.3, 0.04 * P)) }];
    case 'charm': return [{ k: 'luck', v: Math.round(0.5 * P * pm * 10) / 10 }, { k: 'gold', v: r3(0.05 * P * pm) }];
    case 'belt': return [{ k: 'reload', v: r3(0.05 * P * pm) }, { k: 'hp', v: Math.round(5 * P * lvlMult(L)) }];
    default: return [];
  }
}

/** A stat line raised by the item's + level (pierce stays whole). */
function plussed(line, m) {
  if (m === 1 || line.k === 'pierce') return line;
  const v = line.v * m;
  return { ...line, v: line.k === 'hp' ? Math.round(v) : line.k === 'gundmg' || line.k === 'luck' ? Math.round(v * 10) / 10 : Math.round(v * 1000) / 1000 };
}
/** All stat lines (implicit first, then affixes), with the Blacksmith's + applied. */
export function statLines(it, plus = null) {
  if (!it) return [];
  const m = plus === null ? plusMult(it) : plusMult({ plus });
  const aff = it.boss && BOSS_GEAR_BY_ID[it.boss] ? bossAffixes(it) : it.affixes;
  return [...implicitOf(it).map((s) => ({ ...s, implicit: true })), ...aff.map((s) => ({ ...s, implicit: false }))].map((s) => plussed(s, m));
}
export const statText = (s) => `${STATS[s.k].fmt(s.v)} ${STATS[s.k].label}`;

export function baseName(it) { return (BASES[it.slot][it.base] || { name: it.base.toUpperCase() }).name; }
/** Display name: Boss / Unique name, or "<ADJ> <BASE>" (adjective from the first affix), then the + level. */
export function itemName(it) {
  const plus = it.plus ? ' +' + it.plus : '';
  if (it.boss && BOSS_GEAR_BY_ID[it.boss]) return BOSS_GEAR_BY_ID[it.boss].name + plus;
  if (it.uniq) return UNIQUE_BY_ID[it.uniq].name + plus;
  const a = it.affixes[0] && AFFIX_BY_K[it.affixes[0].k];
  return (a ? a.adj + ' ' : '') + baseName(it) + plus;
}
export const rarityName = (it) => (it.boss ? 'BOSS' : (it.uniq ? 'UNIQUE ' : '') + RARITY[it.rarity]);
/** Boss / Unique power text, or null. */
export function powerText(it) {
  if (it.boss && BOSS_GEAR_BY_ID[it.boss]) return BOSS_GEAR_BY_ID[it.boss].text;
  if (it.uniq) return UNIQUE_BY_ID[it.uniq].text;
  return null;
}

/** Gold for scrapping: the piece's value plus half the gold put into it at the Blacksmith. Boss gear can't be scrapped. */
export function scrapValue(it) {
  if (it.boss) return 0;
  const base = [4, 9, 20, 45, 100, 220][it.rarity] || 4;
  return Math.round(base * (1 + 0.15 * ((it.ilvl || 1) - 1)) * (it.uniq ? 2 : 1)) + Math.floor((it.spent || 0) / 2);
}

/** Apply equipped gear to a stat block (see perks.computeStats). */
export function applyGear(s, gear) {
  if (!gear) return s;
  for (const slot of SLOTS) {
    const it = gear[slot];
    if (!it) continue;
    for (const line of statLines(it)) STATS[line.k].apply(s, line.v);
    if (it.uniq) s.fx[UNIQUE_BY_ID[it.uniq].fx] = true;
    if (it.boss && BOSS_GEAR_BY_ID[it.boss]) s.fx[BOSS_GEAR_BY_ID[it.boss].fx] = true;
  }
  if (s.fx.dodge) s.dodge += DODGE_CHANCE;
  if (s.fx.infpierce) s.pierce = 99;
  return s;
}

/** Rough damage per second for a gun item alone (for the compare panel). */
export function gunDps(it) {
  const T = GUNS[it.base], lines = statLines(it), dmg = lines[0].v;
  let dm = 1, rate = 1, reload = 1, crit = T.crit, cm = T.critMult;
  for (const a of lines.slice(1)) {
    if (a.k === 'dmg') dm += a.v; else if (a.k === 'rate') rate += a.v; else if (a.k === 'reload') reload /= 1 + a.v;
    else if (a.k === 'crit') crit += a.v; else if (a.k === 'critdmg') cm += a.v;
  }
  const per = dmg * dm * (T.pellets || 1) * (1 + Math.min(0.75, crit) * (cm - 1));
  const cycle = T.cyl * T.interval / rate + T.reload * reload;
  return Math.round(per * T.cyl / cycle);
}

/** Stat-by-stat comparison of `it` against `cur` (what's equipped in that slot). */
export function compare(it, cur) {
  const a = new Map(), b = new Map();
  for (const s of statLines(it)) a.set(s.k, (a.get(s.k) || 0) + s.v);
  for (const s of statLines(cur)) b.set(s.k, (b.get(s.k) || 0) + s.v);
  const keys = [...new Set([...a.keys(), ...b.keys()])];
  const out = keys.map((k) => {
    const va = a.get(k) || 0, vb = b.get(k) || 0;
    return { k, label: STATS[k].label, a: va, b: vb, diff: Math.round((va - vb) * 1000) / 1000, text: va ? STATS[k].fmt(va) : '—' };
  });
  if (it.slot === 'gun') {
    const da = gunDps(it), db = cur ? gunDps(cur) : 0;
    out.unshift({ k: 'dps', label: 'DPS', a: da, b: db, diff: da - db, text: String(da) });
  }
  return out;
}

/** Drop-quality rules (shared by the stage and the tests). */
export const DROPS = {
  normal: 0.003,          // chance per normal kill
  normalFirstRuns: 0.02,  // the first 3 runs are generous
  firstRuns: 3,
  elite: 1,               // announced elites always drop
  eliteRandom: 0.2,       // random gold-outlined elites sometimes
  bossFloor: 1,           // boss drops are Uncommon+
  goldenFloor: 1,         // Golden Bandit drops an Uncommon+ item
  eliteFloor: 0,          // elite drops can be any rarity
  luck: 0.5,              // in-run luck counts half for gear rarity (full for perks + gold)
};
