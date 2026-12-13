// Gameplay tuning data: player, revolver, enemies, elites, bosses, the 5-stage
// Bounty structure, bounty scaling and biome rotation.

export const PLAYER = {
  hp: 100,
  speed: 74,          // px/s
  accel: 16,          // velocity smoothing (higher = snappier)
  radius: 6,
  pickup: 40,         // magnet radius
  iframes: 0.7,       // after taking a hit
};

export const DASH = {
  dur: 0.24,          // roll time
  dist: 55,           // ~2.5 cowboy lengths
  cooldown: 1.2,
  iframesExtra: 0.06, // invulnerable a hair longer than the roll
};

export const REVOLVER = {
  damage: 10,
  interval: 0.3,      // between shots
  cylinder: 6,
  reload: 1.0,
  range: 165,
  bulletSpeed: 330,
  crit: 0.12,
  critMult: 2.2,
  idleReload: 1.4,    // auto-reload a partial cylinder after this long with no target
};

/*
 * ai: chase (melee) | gunner (keeps distance, aimed shots) | flyer (circles, dives)
 *     lobber (keeps distance, telegraphed dynamite) | runner (flees, escapes)
 */
/** Seconds a dropped coin / XP gem stays on the ground (blinks for the last 3). Magnet perks = more loot. */
export const PICKUP_LIFE = 12;

export const ENEMIES = {
  coyote: { ai: 'chase', hp: 28, speed: 60, dmg: 10, radius: 7, xp: 1, coin: 0.45, fps: 12, mass: 1, hitstop: 0,
    lunge: { range: 52, windup: 0.35, speed: 190, dur: 0.28, recover: 0.45, every: [2.2, 3.2] } }, // crouch (flashes) -> leap -> winded
  snake: { ai: 'chase', hp: 60, speed: 22, dmg: 14, radius: 8, xp: 2, coin: 0.7, fps: 6, mass: 3, hitstop: 0.025,
    // rears up (flashes) -> spits a glob at your spot; it leaves a poison puddle hit or miss
    spit: { range: [45, 140], every: [3, 4], windup: 0.5, flight: 0.75, dmg: 8, r: 9, puddle: { r: 13, life: 2, dmg: 4 } } },
  bandit: { ai: 'gunner', hp: 40, speed: 36, dmg: 11, radius: 7, xp: 2, coin: 0.8, fps: 8, mass: 1.4, hitstop: 0.02,
    keep: [80, 115], fireEvery: 1.8, windup: 0.5, bulletSpeed: 110,
    fan: { every: 3, n: 3, nElite: 5, spread: 0.22, windup: 0.7 },       // every 3rd shot: spread (longer aim flash)
    roll: { chance: 0.3, speed: 150, dur: 0.3, cd: 1.5 } },              // shot but alive: sometimes rolls aside
  vulture: { ai: 'flyer', hp: 30, speed: 50, dmg: 12, radius: 8, xp: 2, coin: 0.6, fps: 8, mass: 1, hitstop: 0.02,
    orbit: 72, diveEvery: 2.8, windup: 0.55, diveSpeed: 210, alt: 18,
    bone: { every: [3.5, 4.5], fall: 0.7, r: 7, dmg: 8 },                // growing shadow -> bone lands
    flock: { range: 200 } },                                             // hit: nearby vultures dive early
  dan: { ai: 'lobber', hp: 48, speed: 30, dmg: 18, radius: 7, xp: 3, coin: 1, fps: 6, mass: 1.6, hitstop: 0.03,
    keep: [105, 145], throwEvery: 3.0, windup: 0.55, flight: 0.8, fuse: 0.9, blast: 24,
    big: { every: 3, r: 1.6 },                                           // every 3rd throw: big bundle
    panic: { range: 45, fuse: 0.7, cd: 4, run: 0.8 } },                  // rush him: lit stick at his feet
  golden: { ai: 'runner', hp: 70, speed: 64, dmg: 0, radius: 7, xp: 6, coin: 0, fps: 10, mass: 2, hitstop: 0.06, life: 9 },
};

export const ELITE = { hp: 3, dmg: 1.4, xp: 5, coins: [8, 12], speed: 1.05 };
export const GOLDEN = { chance: 0.1, coins: [28, 40] }; // per wave (he's extra: not part of the wave count)
/** Gold per coin before the stop's gold scale: only elites, the Golden Bandit and bosses drop gold. */
export const GOLD_COIN = { elite: 3, golden: 4, boss: 4 };

/* Bosses (Bounty 1 values; scaled by bounty). */
export const BOSSES = {
  bart: { name: 'BLACK BART', title: 'FASTEST GUN IN THE WEST', hp: 1250, speed: 42, dmg: 15, radius: 12, contact: 14,
    ring: { every: 3.0, count: 16, speed: 78, windup: 0.6 }, burst: { every: 2.2, shots: 3, gap: 0.14, speed: 120 },
    quick: { every: 6, windup: 0.7, speed: 430, mult: 1.5 },   // red line, then one fast shot along it
    posse: 4 },                                                // rage: whistles in bandits once
  undertaker: { name: 'THE UNDERTAKER', title: 'DIGS A GRAVE FOR EVERYONE', hp: 1150, speed: 30, dmg: 17, radius: 12, contact: 16,
    summon: { every: 5.0, count: 6, windup: 1.0, cap: 8 }, slam: { range: 46, windup: 0.8, radius: 38, every: 3 },
    coffin: { every: 5, flight: 0.9, r: 12, shards: 4, shardSpeed: 85 },  // far away: coffin smashes into 4 bone shards
    graveyard: { every: 7, n: 6, ring: 30, warn: 0.8, r: 9, mult: 1.2 } }, // rage: grave hands around you
  ironhorse: { name: 'THE IRON HORSE', title: 'RUNAWAY DEATH ENGINE', hp: 1150, speed: 0, dmg: 39, radius: 22, contact: 22,   // charge hit: ~50 at Bounty 3
    charge: { windup: 1.2, speed: 270, rest: 1.7 }, trail: { gap: 34, fuse: 1.5, blast: 22, dmg: 14 },
    coal: { n: 3, first: 0.25, gap: 0.35, flight: 0.8, r: 10, dmg: 13, fire: { r: 11, life: 1.5, dmg: 5 } } }, // while resting
};
export const BOSS_ORDER = ['bart', 'undertaker', 'ironhorse'];
/** Extra boss toughness on top of bountyScale: real fights, not 15-second melts. Gentle at Bounty 1-2. */
export const bossHpMult = (B) => (B <= 1 ? 2 : B === 2 ? 2.5 : 3);
/** First-ever run: the boss is a lighter intro (still tougher than before 1.0.3). */
export const BOSS_FIRST_RUN = 0.6;

/*
 * One Bounty = 5 stages. Saw-tooth difficulty; the boss is short and hard.
 * pool: [type, weight, fromBounty]
 */
export const STAGES = [
  { kind: 'fight', label: 'FIGHT', time: 40, alive: [7, 14], interval: [0.85, 0.55],
    pool: [['coyote', 6, 1], ['snake', 2, 1], ['bandit', 2, 2], ['vulture', 1, 3]], snakeFrom: 8, packAt: 20, packSize: 7 },
  { kind: 'fight', label: 'FIGHT', time: 45, alive: [8, 15], interval: [0.8, 0.5], eliteAt: 22,
    pool: [['coyote', 5, 1], ['snake', 2, 1], ['bandit', 3, 1], ['vulture', 2, 1], ['dan', 1, 2]], packAt: 34, packSize: 6 },
  { kind: 'saloon', label: 'SALOON' },
  { kind: 'fight', label: 'ELITE FIGHT', time: 50, alive: [9, 16], interval: [0.8, 0.5], eliteEvery: 11, eliteChance: 0.06,
    pool: [['coyote', 4, 1], ['snake', 2, 1], ['bandit', 3, 1], ['vulture', 2, 1], ['dan', 2, 1]] },
  { kind: 'boss', label: 'BOSS', alive: [0, 6] },
];

export const STAGE_ICONS = ['fight', 'fight', 'saloon', 'elite', 'boss'];
/** Saw-tooth inside a bounty: how much of the bounty's HP bump each stage gets (fresh build at stage 1). */
export const STAGE_RAMP = [0.55, 0.7, 0, 0.85, 1];

/** Difficulty multipliers for a bounty level (infinite scaling). */
export function bountyScale(B) {
  const n = Math.max(0, B - 1);
  const mostWanted = B % 5 === 0;
  return {
    hp: (1 + 0.25 * n + 0.035 * n * n) * (mostWanted ? 1.4 : 1),
    dmg: (1 + 0.14 * n) * (mostWanted ? 1.2 : 1),
    gold: 1 + 0.2 * n,
    extraAlive: Math.min(4, Math.floor(n / 2)),
    mostWanted,
  };
}

export const BIOMES = ['desert', 'canyon', 'ghost', 'mine'];
export const BIOME_NAMES = { desert: 'DESERT', canyon: 'RED CANYON', ghost: 'GHOST TOWN', mine: 'OLD MINE' };
export const biomeFor = (B) => BIOMES[(B - 1) % BIOMES.length];
export const bossFor = (B) => BOSS_ORDER[(B - 1) % BOSS_ORDER.length];

/** Gold for completing a bounty (on top of everything picked up). */
export const bountyReward = (B) => Math.round((40 + 30 * B) * (B % 5 === 0 ? 2 : 1));

/** XP needed to go from level L to L+1. */
export const xpToNext = (level) => 3 + level; // flat-ish: about 13 perk picks across an area (perks only come from levels)

export const WORLD = { w: 960, h: 640 };
export const BOSS_WORLD = { w: 560, h: 380 };
