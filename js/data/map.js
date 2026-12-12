// The map: Town + 6 areas x (5 bounties + a boss) = 36 stops. Level = stop.
// A bounty is FIGHT, FIGHT, SALOON, FIGHT (bounty 5's last fight brings elites);
// a boss stop is FIGHT, SALOON, BOSS. Fights last 45 s. Gear drops at the stop's
// level and leans toward the area's look.
import { AREAS, BOSSES2, stopInfo, tiersAt, levelScale } from './foes.js';

export const STOP_COUNT = 36;
export const FIGHT_TIME = 45;
export const LEGEND_STARS = 10; // per Ride into Legend (after Hollow Jack)

/** Stages for stop n. */
export function stagesFor(n) {
  const info = stopInfo(n), k = info.k;
  const fight = (o = {}) => ({ kind: 'fight', label: 'FIGHT', time: FIGHT_TIME, alive: [5, 10], interval: [0.85, 0.55], tiers: tiersAt(info.boss ? 6 : k), ...o });
  if (info.boss) return [fight({ alive: [6, 12] }), { kind: 'saloon', label: 'SALOON' }, { kind: 'boss', label: 'BOSS', alive: [0, 6] }];
  const last = k === 5
    ? fight({ label: 'ELITE FIGHT', alive: [7, 13], interval: [0.8, 0.5], eliteEvery: 11, eliteChance: 0.06 })
    : fight({ alive: [6, 12], interval: [0.8, 0.5] });
  return [fight(), fight({ alive: [6, 11] }), { kind: 'saloon', label: 'SALOON' }, last];
}
export const stageIcon = (d) => (d.kind === 'boss' ? 'boss' : d.kind === 'saloon' ? 'saloon' : d.eliteEvery ? 'elite' : 'fight');

/** Card / banner text for a stop. */
export function stopLabel(n) {
  const info = stopInfo(n);
  return info.boss ? BOSSES2[info.area.boss].name : `BOUNTY ${info.k} OF 5`;
}

/** Gold for beating a stop the first time (on top of what you pick up). */
export const stopReward = (n) => Math.round((40 + 30 * n) * (stopInfo(n).boss ? 2 : 1));
/** Nuggets for beating a boss stop the first time. */
export const stopNuggets = (n) => (stopInfo(n).boss ? 5 + Math.floor(n / 3) : 0);
export const goldScale = (n) => levelScale(n).gold;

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
