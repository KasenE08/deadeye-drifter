// Economy tuning (gold is the only currency): the gold mine's idle income + its upgrades,
// the casino's table limits, Legend abilities and heat. Gold's big sink is the Blacksmith (loot.js).
// The old Sheriff's Office stat upgrades are gone: raw stats come from gear.
// Pure data + tiny formulas; the save-side logic lives in meta/economy.js.

/* ---------------- the mine's upgrades (gold) ---------------- */
// cost(level) = base * growth^level.
export const UPGRADES = [
  // the gold mine's own upgrades (bought at the mine)
  { id: 'foreman', name: 'MINE FOREMAN', icon: 'pick', base: 150, growth: 1.3, max: 25, per: 0.2, text: (v) => `+${pc(v)} mine income`, mine: true },
  { id: 'carts', name: 'ORE CARTS', icon: 'vault', base: 200, growth: 1.45, max: 12, per: 1, text: (v) => `+${v}h mine storage`, mine: true },
];
export const UPGRADE_BY_ID = Object.fromEntries(UPGRADES.map((u) => [u.id, u]));
export const upgradeCost = (u, lvl) => Math.round(u.base * Math.pow(u.growth, lvl));

/* ---------------- Legend (prestige) ---------------- */
/** Ride into Legend opens after beating Hollow Jack (stop 36): 10 stars, plus 4 for each heat step of the trip. */
export { LEGEND_STARS } from './map.js';
export const HEAT_STARS = 4;
export const HEAT_MAX = 5;
/** Heat (picked when a trip starts, locked for the trip): enemies get tougher, the ride pays more stars. */
export const heatMods = (h) => ({ hp: 1 + 0.15 * h, dmg: 1 + 0.1 * h, speed: 1 + 0.04 * h });
// Abilities: bought once with stars (kept forever); bring 1 into a run on the button next to dash.
export const ABILITIES = [
  { id: 'bullettime', name: 'BULLET TIME', cost: 5, cd: 25, dur: 3, text: 'Everything else slows to 30% for 3s; you move and shoot at full speed' },
  { id: 'smoke', name: 'SMOKE BOMB', cost: 5, cd: 18, dur: 2, text: "Vanish for 2s: you can't be hit and enemies lose track of you" },
  { id: 'lasso', name: 'LASSO PULL', cost: 8, cd: 16, dur: 1.5, text: 'A big lasso drags every enemy in front of you into one spot and stuns them 1.5s' },
  { id: 'gatling', name: 'GATLING BURST', cost: 8, cd: 22, dur: 3, text: 'Pull out a gatling: 3s of 5x fire rate with no reloading' },
  { id: 'keg', name: 'POWDER KEG', cost: 10, cd: 20, dur: 0, text: 'Roll a barrel that blows up where it stops, in a huge blast' },
  { id: 'stampede', name: 'STAMPEDE', cost: 12, cd: 30, dur: 0, text: 'A herd of horses charges across the screen, trampling everything in its path' },
  { id: 'showdown', name: 'SHOWDOWN', cost: 15, cd: 25, dur: 0, text: 'Mark the 3 toughest enemies; your next 3 shots fly to them as 5x crits' },
  { id: 'spirit', name: 'SPIRIT HORSE', cost: 20, cd: 40, dur: 5, text: "Ride a ghost horse for 5s: fast, can't be hurt, tramples what you touch" },
];
export const ABILITY_BY_ID = Object.fromEntries(ABILITIES.map((a) => [a.id, a]));
// The old Legend shop items are gone; their stars come back (cost was level + 1 per step).
export const OLD_LEGEND = { legdmg: 20, leggold: 20, leghp: 20, legluck: 10, legxp: 10, headstart: 3, motherlode: 10 };
export const oldLegendRefund = (levels) => Object.entries(levels || {}).reduce((t, [k, v]) => { const n = Math.max(0, Math.min(OLD_LEGEND[k] || 0, Math.floor(+v || 0))); return t + n * (n + 1) / 2; }, 0);


/* ---------------- gold mine (idle income) ---------------- */
// Gold per hour grows with your furthest stop; storage caps how long it fills while away.
export const MINE = { baseRate: 60, perStop: 0.35, capHours: 4, popupMinMs: 5 * 60 * 1000 };

/* ---------------- casino (blackjack) ---------------- */
// Bet gold; a win pays 2x the bet back, a blackjack 2.5x, a push returns it. The table limit grows with your furthest stop.
export const CASINO = { minBet: 10, maxBet: (stop) => 100 + 150 * (Math.max(1, stop) - 1), win: 2, blackjack: 2.5 };

function pc(v) { return Math.round(v * 100) + '%'; }
function r1(v) { return Math.round(v * 10) / 10; }
