// The map: Town + 6 areas x (2 bounties + a boss) = 18 stops. Level climbs ~2 a stop (1, 4, 6 ... 36).
// A bounty is one fight in 5 waves, no clock: each wave puts all its enemies on the board, and the
// next one waits until they're all down. Level-ups wait for the break after the wave (15s a pick; perks
// only come from levels, no wave gets one). Clear wave 5 to win. Bounty 1 of an area: Normal + Quick;
// bounty 2: all three. Elites show up at random in any wave (more often further out).
// A boss stop is the boss alone (your area build carries in; area stragglers wander in for XP).
// Gear drops at the stop's level and leans toward the area's look.
import { AREAS, BOSSES2, stopInfo, tiersAt, levelScale } from './foes.js';

export const STOP_COUNT = 18;
export const BREAK_PICK = 15;  // seconds to choose a perk between waves (then one is picked for you)
export const LEGEND_STARS = 10; // per Ride into Legend (after Hollow Jack)

/** Extra enemies in every wave, per area: the later areas' enemies are easier to dodge, so there are more of them. */
export const AREA_EXTRA = [0, 0, 0, 3, 5, 4];
/** The 5 waves of bounty k (1 or 2) in area a: how many enemies (all on the board at once) and how fast they move. */
export function wavesFor(k, a = 0) {
  const kills = k <= 1 ? [5, 6, 8, 10, 12] : [6, 8, 10, 12, 14], x = AREA_EXTRA[a] || 0;
  return kills.map((n, w) => ({ kills: n + x, speed: 1 + 0.05 * w }));
}

/** Stages for stop n: one fight, or the boss. */
export function stagesFor(n) {
  const info = stopInfo(n), a = info.areaIndex;
  if (info.boss) return [{ kind: 'boss', label: 'BOSS', adds: { alive: 2, interval: 4.5, tiers: ['normal', 'quick'], dmg: 0.6 } }];
  const waves = wavesFor(info.k, a), base = wavesFor(info.k, 0), sum = (w) => w.reduce((t, x) => t + x.kills, 0);
  return [{
    kind: 'fight', label: `BOUNTY ${info.k}`, waves, tiers: tiersAt(info.k),
    xpMult: sum(base) / sum(waves), // the same XP per bounty in every area, however big its waves
    eliteChance: 0.02 + 0.008 * a, // per enemy, any wave (counts toward the wave)
    eliteWave: 1 + ((n * 7) % 3),   // plus one announced elite in wave 2, 3 or 4
  }];
}
export const stageIcon = (d) => (d.kind === 'boss' ? 'boss' : 'fight');

/** Card / banner text for a stop. */
export function stopLabel(n) {
  const info = stopInfo(n);
  return info.boss ? BOSSES2[info.area.boss].name : `BOUNTY ${info.k} OF 2`;
}

/** Gold for beating a stop the first time (on top of what you pick up). */
export const stopReward = (n) => { const i = stopInfo(n); return Math.round((100 + 40 * i.lvl) * (i.boss ? 2.5 : 1)); };
export const goldScale = (n) => levelScale(stopInfo(n).lvl).gold;

/** Gear bases each area favours (x3 weight): the loot looks like where it came from. */
export const AREA_LOOT = {
  desert: { gun: ['revolver'], hat: ['sombrero', 'stetson'], duster: ['poncho'], boots: ['riding'], charm: ['horseshoe'], belt: ['gunbelt'] },
  canyon: { gun: ['rifle'], hat: ['cavalry'], duster: ['duster'], boots: ['spurred'], charm: ['arrowhead'], belt: ['bandolier'] },
  creek: { gun: ['scattergun'], hat: ['tophat'], duster: ['vest'], boots: ['moccasins'], charm: ['rabbit'], belt: ['sash'] },
  mine: { gun: ['gatling', 'rifle'], hat: ['bowler'], duster: ['vest'], boots: ['riding'], charm: ['badge'], belt: ['gunbelt'] },
  bayou: { gun: ['scattergun'], hat: ['sombrero'], duster: ['poncho'], boots: ['moccasins'], charm: ['rabbit'], belt: ['sash'] },
  badlands: { gun: ['twin'], hat: ['stetson', 'tophat'], duster: ['duster'], boots: ['spurred'], charm: ['arrowhead'], belt: ['bandolier'] },
};

export { AREAS, stopInfo };
