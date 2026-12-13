// The map's 6 areas, their 18 enemies (Normal / Quick / Slow) and 6 bosses.
// Every enemy: a normal attack (no warning flash) + one telegraphed ability.
// Every boss: a normal attack + one ability that evolves over 3 phases
// (66% / 33% HP), with a new look each phase. HP comes from balance.js (the average
// player at each stop: Normal 4 hits, Quick 2, Slow 6, bosses ~2:00); `hp` below is unused.
// levelScale(L) grows damage and gold with the stop number (1-36).

/** Quick / Slow are scaled from their area's Normal (applied in the numbers below). */
export const TIERS = {
  normal: { label: 'NORMAL', spawn: 1 },
  quick: { label: 'QUICK', spawn: 2 },
  slow: { label: 'SLOW', spawn: 0.5 },
};

// dmg: the area's enemies hit this much harder (bosses not included). Later areas' enemies are easier
// to dodge, so they make up for it per hit.
export const AREAS = [
  { id: 'desert', name: 'SUNDOWN DESERT', ground: 'desert', normal: 'bandit', quick: 'coyote', slow: 'dan', boss: 'bart' },
  { id: 'canyon', name: 'RED ROCK CANYON', ground: 'canyon', normal: 'armadillo', quick: 'rattler', slow: 'sniper', boss: 'kate' },
  { id: 'creek', name: 'HOLLOW CREEK', ground: 'ghost', normal: 'phantom', quick: 'crawler', slow: 'digger', boss: 'undertaker' },
  { id: 'mine', name: 'THE OLD MINE', ground: 'mine', dmg: 1.4, normal: 'miner', quick: 'bat', slow: 'golem', boss: 'ironhorse' },
  { id: 'bayou', name: 'BLACK WATER BAYOU', ground: 'bayou', dmg: 1.5, normal: 'moonshiner', quick: 'skeeter', slow: 'gator', boss: 'mossback' },
  { id: 'badlands', name: 'THE BADLANDS', ground: 'badlands', dmg: 1.6, normal: 'skeleton', quick: 'hellhound', slow: 'scorpion', boss: 'jack' },
];
export const AREA_BY_ID = Object.fromEntries(AREAS.map((a) => [a.id, a]));

/** Stop n (1-18) -> {area, k (1-3, 3 = boss), lvl}. Level climbs ~2 a stop: 1, 4, 6 ... 36 (Hollow Jack). */
export function stopInfo(n) {
  n = Math.max(1, Math.min(18, n | 0));
  const a = Math.min(5, Math.floor((n - 1) / 3)), k = (n - 1) % 3 + 1;
  return { area: AREAS[a], areaIndex: a, k, lvl: stopLevel(n), boss: k === 3 };
}
export const stopLevel = (n) => (n <= 1 ? 1 : 6 * Math.floor((n - 1) / 3) + 2 * ((n - 1) % 3 + 1));
/** Which tiers fight at bounty k of an area: 1 Normal + Quick, 2+ all three. */
export const tiersAt = (k) => (k <= 1 ? ['normal', 'quick'] : ['normal', 'quick', 'slow']);

/** Enemy toughness for a stop level (1-36). Gear drops at the same level (loot.js lvlMult = 1 + 0.1/level). */
export function levelScale(L) {
  const n = Math.max(0, L - 1);
  // HP outgrows gear level (gun damage +10%/level): a Common gun at the stop's level needs 5 shots
  // for a Desert Normal, ~12 for a Badlands Normal. Rarity, perks and upgrades close the gap.
  return { hp: (1 + 0.04 * n) * (1 + 0.1 * n), dmg: 1 + 0.05 * n, gold: 1 + 0.2 * n };
}

/*
 * move: chase | keep [near, far] | plant (backs off inside `near`) | fly | float
 * attack (normal): touch | shot | melee | lob
 * ability: one per enemy, see foes AI
 */
export const FOES = {
  /* ---------------- Sundown Desert ---------------- */
  bandit: { name: 'BANDIT', tier: 'normal', area: 'desert', hp: 50, speed: 36, touch: 7, radius: 7, mass: 1.4, xp: 2, coin: 0.8, fps: 8,
    move: 'keep', keep: [80, 115],
    attack: { kind: 'shot', every: 1.8, dmg: 11, speed: 110, look: 'pistol' },
    ability: { id: 'fan', name: 'FAN THE HAMMER', every: 6, windup: 0.7, n: 3, nElite: 5, spread: 0.22 } },
  coyote: { name: 'COYOTE', tier: 'quick', area: 'desert', hp: 25, speed: 60, touch: 6, radius: 7, mass: 1, xp: 1, coin: 0.45, fps: 12, group: 3,
    move: 'chase',
    attack: { kind: 'touch', every: 0.6, dmg: 6 },
    ability: { id: 'lunge', name: 'LUNGE', every: [2, 3], range: 52, windup: 0.35, speed: 190, dur: 0.28, dmg: 8 } },
  dan: { name: 'DYNAMITE DAN', tier: 'slow', area: 'desert', hp: 125, speed: 22, touch: 10, radius: 7, mass: 2.4, xp: 3, coin: 1, fps: 6,
    move: 'keep', keep: [105, 145],
    attack: { kind: 'lob', every: 3, dmg: 17, flight: 0.8, fuse: 0.9, r: 24, look: 'dyn' },
    ability: { id: 'bundle', name: 'BIG BUNDLE', every: 9, windup: 0.9, flight: 0.9, fuse: 1.1, r: 38, dmg: 26 } },

  /* ---------------- Red Rock Canyon ---------------- */
  armadillo: { name: 'ARMADILLO', tier: 'normal', area: 'canyon', hp: 55, speed: 30, touch: 10, radius: 7, mass: 1.8, xp: 2, coin: 0.8, fps: 6,
    move: 'chase',
    attack: { kind: 'shot', every: 2, dmg: 8, speed: 120, range: 100, look: 'dirt' },
    ability: { id: 'roll', name: 'CURL AND ROLL', every: [4, 5], range: 160, windup: 0.5, speed: 160, dmg: 11, bounces: 1, maxT: 3 } },
  rattler: { name: 'RATTLER', tier: 'quick', area: 'canyon', hp: 28, speed: 45, touch: 3, radius: 5, mass: 0.8, xp: 1, coin: 0.45, fps: 8, group: 3,
    move: 'chase',
    attack: { kind: 'touch', every: 0.6, dmg: 3, poison: 1 },
    ability: { id: 'spit', name: 'VENOM SPIT', every: [3, 4], range: [50, 130], windup: 0.4, flight: 0.6, dmg: 5, r: 8, puddle: { r: 12, life: 2 } } },
  sniper: { name: 'CANYON SNIPER', tier: 'slow', area: 'canyon', hp: 140, speed: 20, touch: 12, radius: 8, mass: 99, xp: 4, coin: 1.2, fps: 6,
    move: 'plant', keep: [140, 200], near: 120,
    attack: { kind: 'shot', every: 2.5, dmg: 15, speed: 200, look: 'rifle' },
    ability: { id: 'deadeye', name: 'DEADEYE SHOT', every: 7, track: 1.2, lock: 0.4, speed: 420, dmg: 26, knock: 160 } },

  /* ---------------- Hollow Creek ---------------- */
  phantom: { name: 'PHANTOM GUNSLINGER', tier: 'normal', area: 'creek', hp: 45, speed: 38, touch: 10, radius: 7, mass: 1, xp: 2, coin: 0.8, fps: 6,
    move: 'float', keep: [90, 130],
    attack: { kind: 'shot', every: 2, dmg: 9, speed: 105, home: 0.3, look: 'spectral' },
    ability: { id: 'fade', name: 'FADE OUT', every: 5, gone: 1, shimmer: 0.4, dist: [50, 70], shots: 2, gap: 0.15 } },
  crawler: { name: 'GRAVE CRAWLER', tier: 'quick', area: 'creek', hp: 22, speed: 57, touch: 6, radius: 6, mass: 0.8, xp: 1, coin: 0.45, fps: 8, group: 5, rise: 0.6,
    move: 'chase',
    attack: { kind: 'touch', every: 0.6, dmg: 6 },
    ability: { id: 'grab', name: 'GRAVE GRAB', every: 4, range: 24, windup: 0.3, dmg: 4, slow: 0.4, dur: 1.5 } },
  digger: { name: 'GRAVEDIGGER', tier: 'slow', area: 'creek', hp: 110, speed: 23, touch: 12, radius: 9, mass: 99, xp: 4, coin: 1.2, fps: 6,
    move: 'chase',
    attack: { kind: 'melee', every: 1.5, dmg: 16, range: 26 },
    ability: { id: 'opengrave', name: 'OPEN GRAVE', every: 7, warn: 0.8, r: 16, dmg: 24, pit: 3 } },

  /* ---------------- The Old Mine ---------------- */
  miner: { name: 'MOLE MINER', tier: 'normal', area: 'mine', hp: 50, speed: 34, touch: 10, radius: 7, mass: 1.4, xp: 2, coin: 0.8, fps: 8,
    move: 'chase',
    attack: { kind: 'melee', every: 1.2, dmg: 11, range: 22 },
    ability: { id: 'tunnel', name: 'TUNNEL AMBUSH', every: 5, speed: 90, maxT: 1.5, warn: 0.4, r: 16, dmg: 14, knock: 140 } },
  bat: { name: 'CAVE BATS', tier: 'quick', area: 'mine', hp: 25, speed: 51, touch: 6, radius: 6, mass: 0.6, xp: 1, coin: 0.45, fps: 10, group: 5, fly: true, alt: 14,
    move: 'fly',
    attack: { kind: 'touch', every: 0.6, dmg: 6 },
    ability: { id: 'screech', name: 'SCREECH', every: 5, windup: 0.3, r: 50, dmg: 5, blur: 0.26, dur: 1.5 } },
  golem: { name: 'ROCK GOLEM', tier: 'slow', area: 'mine', hp: 125, speed: 20, touch: 14, radius: 10, mass: 99, xp: 4, coin: 1.2, fps: 5,
    move: 'chase',
    attack: { kind: 'shot', every: 2.8, dmg: 16, speed: 110, look: 'rock' },
    ability: { id: 'quake', name: 'QUAKE STOMP', every: 7, windup: 0.6, r: 90, grow: 0.6, dmg: 22, rocks: 3, rockWarn: 0.8, rockR: 10, rockDmg: 14 } },

  /* ---------------- Black Water Bayou ---------------- */
  moonshiner: { name: 'MOONSHINER', tier: 'normal', area: 'bayou', hp: 50, speed: 32, touch: 10, radius: 7, mass: 1.4, xp: 2, coin: 0.8, fps: 7,
    move: 'keep', keep: [90, 125], stagger: true,
    attack: { kind: 'shot', every: 2, dmg: 11, speed: 115, look: 'bottle' },
    ability: { id: 'firewater', name: 'FIREWATER JUG', every: 6, windup: 0.6, flight: 0.8, dmg: 15, r: 12, fire: { r: 20, life: 3, dmg: 5 } } },
  skeeter: { name: 'SKEETERS', tier: 'quick', area: 'bayou', hp: 25, speed: 48, touch: 6, radius: 4, mass: 0.5, xp: 1, coin: 0.4, fps: 14, group: 6, fly: true, alt: 12,
    move: 'fly', jitter: true,
    attack: { kind: 'touch', every: 0.6, dmg: 6 },
    ability: { id: 'bloodsuck', name: 'BLOODSUCK', every: 5, range: 30, windup: 0.3, dur: 2, tick: 0.5, dmg: 3 } },
  gator: { name: 'GATOR', tier: 'slow', area: 'bayou', hp: 125, speed: 19, touch: 14, radius: 10, mass: 99, xp: 4, coin: 1.2, fps: 5,
    move: 'chase',
    attack: { kind: 'melee', every: 1.5, dmg: 16, range: 24 },
    ability: { id: 'deathroll', name: 'DEATH ROLL', every: 7, windup: 0.5, dist: 80, speed: 220, dmg: 26, hold: 0.8, toss: 180 } },

  /* ---------------- The Badlands ---------------- */
  skeleton: { name: 'SKELETON GUNMAN', tier: 'normal', area: 'badlands', hp: 55, speed: 34, touch: 10, radius: 7, mass: 1.4, xp: 2, coin: 0.8, fps: 7,
    move: 'keep', keep: [85, 120], jerky: true,
    attack: { kind: 'shot', every: 2, dmg: 12, speed: 120, look: 'bone' },
    ability: { id: 'crossdraw', name: "DEAD MAN'S DRAW", every: 6, windup: 0.6, aim: 0.08, side: 0.42 } },
  hellhound: { name: 'HELLHOUND', tier: 'quick', area: 'badlands', hp: 28, speed: 51, touch: 6, radius: 7, mass: 1, xp: 1, coin: 0.45, fps: 12, group: 4,
    move: 'chase',
    attack: { kind: 'touch', every: 0.6, dmg: 6 },
    ability: { id: 'firedash', name: 'FIRE DASH', every: 4, range: 80, windup: 0.3, speed: 220, dur: 0.55, dmg: 8, fire: { r: 7, life: 1.5, dmg: 4 } } },
  scorpion: { name: 'GIANT SCORPION', tier: 'slow', area: 'badlands', hp: 140, speed: 20, touch: 14, radius: 10, mass: 99, xp: 4, coin: 1.2, fps: 6,
    move: 'chase',
    attack: { kind: 'melee', every: 1.5, dmg: 18, range: 24 },
    ability: { id: 'stinger', name: 'STINGER STRIKE', every: 7, warn: 0.6, reach: 70, r: 9, dmg: 28, poison: 2 } },
};
export const FOE_IDS = Object.keys(FOES);

/** Poison (Rattlers, Scorpion): 2 dmg/s per stack for 3 s, up to 3 stacks. */
export const POISON = { dps: 2, dur: 3, max: 3 };
export const SLOW_CAP = 0.7;

/* ---------------- bosses ---------------- */
export const PHASE_AT = [0.66, 0.33];
export const PHASE_INV = 1;

export const BOSSES2 = {
  bart: { name: 'BLACK BART', title: 'FASTEST GUN IN THE WEST', area: 'desert', uptime: 1.05, dmgK: 0.32, hp: 1625, speed: [42, 50, 58], touch: 14, radius: 12,
    attack: { name: 'REVOLVER BURST', every: 2.2, dmg: 15, speed: 120, gap: 0.14, n: [3, 4, 5] },
    ability: { name: 'QUICKDRAW', names: ['QUICKDRAW', 'DOUBLE QUICKDRAW', 'HIGH NOON'], every: [6, 5, 6], windup: 0.7, speed: 430, dmg: 50, noon: { n: 5, gap: 0.25 } },
    taunts: ['', "YOU'RE GOOD. I'M BETTER.", "IT'S HIGH NOON, DRIFTER."] },
  kate: { name: 'CANNONBALL KATE', title: 'QUEEN OF THE CANYON GUNS', area: 'canyon', uptime: 0.57, dmgK: 0.8, hp: 1820, speed: [20, 26, 32], touch: 16, radius: 14,
    attack: { name: 'CANNON SHOT', every: 2.5, dmg: 15, speed: 150, r: 4 },
    ability: { name: 'MORTAR BARRAGE', names: ['MORTAR BARRAGE', 'WALKING FIRE', 'GRAPESHOT STORM'], every: 6, warn: 1, r: 18, dmg: 17, walk: { n: 5, gap: 0.2, step: 26 }, storm: { n: 8, ring: 46, shards: 4, shardDmg: 6, shardSpeed: 95 } },
    taunts: ['', 'MORE POWDER!', "I'LL BLOW THIS WHOLE CANYON!"] },
  undertaker: { name: 'THE UNDERTAKER', title: 'DIGS A GRAVE FOR EVERYONE', area: 'creek', uptime: 0.64, dmgK: 0.38, hp: 2015, speed: [30, 36, 42], touch: 17, radius: 12,
    attack: { name: 'BONE TOSS', every: 2.5, dmg: 12, speed: 100, n: 3, spread: 0.16 },
    ability: { name: 'DEATH KNELL', names: ['DEATH KNELL', 'CRACKED STONES', 'BURIED ALIVE'], every: [6, 6, 7], windup: 0.5, warn: 0.75, gap: 0.5, tolls: [3, 4], r: 12, dmg: 16, stoneHits: 4, life: 14, max: 12,
      shards: { n: 4, dmg: 9, speed: 100 }, ring: { n: 16, r: 95, close: 3.2, end: 18, dmg: 24, hits: 3 } },
    taunts: ['', 'THE GROUND IS HUNGRY.', 'WELCOME TO YOUR FUNERAL.'] },
  ironhorse: { name: 'THE IRON HORSE', title: 'RUNAWAY DEATH ENGINE', area: 'mine', uptime: 0.3, dmgK: 0.75, hp: 2210, speed: [0, 0, 0], touch: 22, radius: 22,
    attack: { name: 'HOT COAL', every: 2.2, dmg: 18, speed: 130 },
    ability: { name: 'FULL STEAM', names: ['FULL STEAM', 'BURNING RAILS', 'RUNAWAY'], every: 6, windup: 1.2, speed: 270, dmg: 40, fire: { life: 2, dmg: 5, tick: 0.5 }, runaway: { n: 3, warn: 0.6 } },
    taunts: ['', 'TOOOT!', 'NO BRAKES!'] },
  mossback: { name: 'OLD MOSSBACK', title: 'KING OF THE BLACK WATER', area: 'bayou', uptime: 0.63, dmgK: 0.35, hp: 2405, speed: [22, 27, 32], touch: 22, radius: 16,
    attack: { name: 'SWAMP SPIT', every: 2.2, dmg: 18, speed: 120, n: 2, spread: 0.14 },
    ability: { name: 'AMBUSH FROM BELOW', names: ['AMBUSH FROM BELOW', 'TIDAL SNAP', 'FEEDING FRENZY'], every: 7, follow: 1.5, warn: 0.5, r: 24, dmg: 34, wave: { r: 70, dmg: 14, grow: 0.5 }, frenzy: { n: 3, gap: 0.7 } },
    taunts: ['', 'GRRRAAAWR!', 'GRRRAAAAAAWR!!'] },
  jack: { name: 'HOLLOW JACK', title: 'THE LAST RIDE', area: 'badlands', uptime: 0.64, dmgK: 0.5, hp: 2860, speed: [34, 60, 70], touch: [24, 30, 30], radius: 13,
    attack: { name: 'SOUL SHOT', every: 2, dmg: 20, speed: 125, n: 2, spread: 0.2, home: 0.7 },
    ability: { name: 'SOUL HARVEST', names: ['SOUL HARVEST', 'GHOST RIDE', 'JUDGMENT DAY'], every: 6, windup: 0.7, n: 12, ring: 80, speed: 46, dmg: 16, spin: 1.1 },
    taunts: ['', 'RIDE WITH ME.', 'JUDGMENT DAY.'] },
};
export const BOSS_IDS = Object.keys(BOSSES2);
