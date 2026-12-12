// The map: Town + 6 areas x (2 bounties + a boss) = 18 stops. Level climbs ~2 a stop (1, 4, 6 ... 36).
// A bounty is one 90-second fight in 5 waves: each wave has a kill counter; clear wave 5 to win
// early, or just be alive when the clock runs out. Bounty 1 of an area: Normal + Quick; bounty 2:
// all three. Elites show up at random in any wave (more often further out).
// A boss stop is the boss alone (you start with 3 free perks; area stragglers wander in for XP).
// Gear drops at the stop's level and leans toward the area's look.
import { AREAS, BOSSES2, stopInfo, tiersAt, levelScale } from './foes.js';

export const STOP_COUNT = 18;
export const FIGHT_TIME = 90;
export const LEGEND_STARS = 10; // per Ride into Legend (after Hollow Jack)
export const BOSS_PERKS = 3;    // free perks at the start of a boss stop

/** The 5 waves of bounty k (1 or 2): kills to clear, how many on screen, spawn gap, speed. */
export function wavesFor(k) {
  const kills = k <= 1 ? [8, 10, 12, 14, 16] : [10, 12, 14, 16, 18];
  return kills.map((n, w) => ({ kills: n, alive: 5 + 2 * w, interval: Math.round((0.95 - 0.1 * w) * 100) / 100, speed: 1 + 0.05 * w }));
}

/** Stages for stop n: one fight, or the boss. */
export function stagesFor(n) {
  const info = stopInfo(n), a = info.areaIndex;
  if (info.boss) return [{ kind: 'boss', label: 'BOSS', perks: BOSS_PERKS, adds: { alive: 3, interval: 3.2, tiers: ['normal', 'quick'] } }];
  return [{
    kind: 'fight', label: `BOUNTY ${info.k}`, time: FIGHT_TIME, waves: wavesFor(info.k), tiers: tiersAt(info.k),
    eliteChance: 0.02 + 0.008 * a, // per spawn, any wave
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
  desert: { gun: ['revolver'], hat: ['sombrero', 'stetson'], duster: ['poncho'], boots: ['riding'], charm: ['horseshoe'] },
  canyon: { gun: ['rifle'], hat: ['cavalry'], duster: ['duster'], boots: ['spurred'], charm: ['arrowhead'] },
  creek: { gun: ['scattergun'], hat: ['tophat'], duster: ['vest'], boots: ['moccasins'], charm: ['rabbit'] },
  mine: { gun: ['gatling', 'rifle'], hat: ['bowler'], duster: ['vest'], boots: ['riding'], charm: ['badge'] },
  bayou: { gun: ['scattergun'], hat: ['sombrero'], duster: ['poncho'], boots: ['moccasins'], charm: ['rabbit'] },
  badlands: { gun: ['twin'], hat: ['stetson', 'tophat'], duster: ['duster'], boots: ['spurred'], charm: ['arrowhead'] },
};

export { AREAS, stopInfo };
