// Gameplay tuning data (Phase 2: player, revolver, coyote, rattlesnake, stage 1).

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

export const ENEMIES = {
  coyote: { hp: 16, speed: 54, dmg: 8, radius: 7, xp: 1, coin: 0.45, fps: 12, mass: 1, hitstop: 0 },
  snake: { hp: 38, speed: 19, dmg: 12, radius: 8, xp: 2, coin: 0.7, fps: 6, mass: 3, hitstop: 0.025 },
};

export const STAGE1 = {
  name: 'STAGE 1',
  label: 'FIGHT',
  time: 40,
  world: { w: 960, h: 640 },
  maxEnemies: 60,            // pool safety cap (never reached in Stage 1)
  alive: [7, 14],            // max enemies alive at once, ramps start -> end of stage
  interval: [0.85, 0.55],      // spawn interval start -> end
  snakeFrom: 8,               // seconds before snakes appear
  snakeChance: 0.25,
  packAt: 20,                 // mid-stage coyote pack
  packSize: 7,               // the pack may briefly go over the alive cap
};

/** XP needed to go from level L to L+1 (fast early levels). */
export const xpToNext = (level) => 3 + level * 2;
