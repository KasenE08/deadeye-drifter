// Economy tuning (gold is the only currency): the gold mine's idle income + its upgrades,
// the casino's table limits and the Legend shop. Gold's big sink is the Blacksmith (loot.js).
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
/** Ride into Legend opens after beating Hollow Jack (stop 36) and pays a flat 10 stars. */
export { LEGEND_STARS } from './map.js';
// Legend shop: bought with stars, kept forever. cost(level) = level + 1 stars.
export const LEGEND = [
  { id: 'legdmg', name: 'LEGENDARY AIM', icon: 'sharpshooter', max: 20, per: 0.1, stat: 'dmg', text: (v) => `+${pc(v)} damage` },
  { id: 'leggold', name: 'GOLD FEVER', icon: 'bountyhunter', max: 20, per: 0.15, stat: 'gold', text: (v) => `+${pc(v)} gold` },
  { id: 'leghp', name: 'IRON WILL', icon: 'thickhide', max: 20, per: 10, stat: 'hp', text: (v) => `+${v} Max HP` },
  { id: 'legluck', name: 'FORTUNE', icon: 'horseshoe', max: 10, per: 0.5, stat: 'luck', text: (v) => `+${r1(v)} luck` },
  { id: 'legxp', name: 'QUICK STUDY', icon: 'chamber', max: 10, per: 0.1, stat: 'xp', text: (v) => `+${pc(v)} XP` },
  { id: 'headstart', name: 'HEAD START', icon: 'star', max: 3, per: 1, text: (v) => `Start each area with ${v} free perk pick${v === 1 ? '' : 's'}` },
  { id: 'motherlode', name: 'MOTHER LODE', icon: 'pick', max: 10, per: 0.25, text: (v) => `+${pc(v)} mine income` },
];
export const LEGEND_BY_ID = Object.fromEntries(LEGEND.map((u) => [u.id, u]));
export const legendCost = (lvl) => lvl + 1;


/* ---------------- gold mine (idle income) ---------------- */
// Gold per hour grows with your furthest stop; storage caps how long it fills while away.
export const MINE = { baseRate: 60, perStop: 0.35, capHours: 4, popupMinMs: 5 * 60 * 1000 };

/* ---------------- casino (blackjack) ---------------- */
// Bet gold; a win pays 2x the bet back, a blackjack 2.5x, a push returns it. The table limit grows with your furthest stop.
export const CASINO = { minBet: 10, maxBet: (stop) => 100 + 150 * (Math.max(1, stop) - 1), win: 2, blackjack: 2.5 };

function pc(v) { return Math.round(v * 100) + '%'; }
function r1(v) { return Math.round(v * 10) / 10; }
