// Economy tuning (gold is the only currency): permanent upgrades (Sheriff's office),
// the gold mine's idle income + its upgrades, the casino's table limits and the Legend shop.
// Pure data + tiny formulas; the save-side logic lives in meta/economy.js.

/* ---------------- permanent upgrades (gold) ---------------- */
// cost(level) = base * growth^level. `stat` lines feed computeStats via loot.STATS.
export const UPGRADES = [
  { id: 'grit', name: 'GRIT', icon: 'thickhide', base: 60, growth: 1.22, max: 40, per: 6, stat: 'hp', text: (v) => `+${v} Max HP` },
  { id: 'steady', name: 'STEADY HAND', icon: 'hollow', base: 80, growth: 1.24, max: 40, per: 0.05, stat: 'dmg', text: (v) => `+${pc(v)} damage` },
  { id: 'quickdraw', name: 'QUICKDRAW', icon: 'quickdraw', base: 90, growth: 1.25, max: 30, per: 0.03, stat: 'rate', text: (v) => `+${pc(v)} fire rate` },
  { id: 'loader', name: 'SPEED LOADER', icon: 'fasthands', base: 70, growth: 1.24, max: 20, per: 0.05, stat: 'reload', text: (v) => `+${pc(v)} reload speed` },
  { id: 'eagle', name: 'EAGLE EYE', icon: 'deadeye', base: 100, growth: 1.26, max: 25, per: 0.01, stat: 'crit', text: (v) => `+${pc(v)} crit chance` },
  { id: 'fasthorse', name: 'FAST HORSE', icon: 'spurs', base: 70, growth: 1.25, max: 15, per: 0.02, stat: 'speed', text: (v) => `+${pc(v)} move speed` },
  { id: 'horseshoe', name: 'HORSESHOE', icon: 'horseshoe', base: 120, growth: 1.28, max: 20, per: 0.25, stat: 'luck', text: (v) => `+${r1(v)} luck` },
  { id: 'prospector', name: 'PROSPECTOR', icon: 'bountyhunter', base: 100, growth: 1.25, max: 30, per: 0.06, stat: 'gold', text: (v) => `+${pc(v)} gold` },
  { id: 'lassoreach', name: 'LASSO REACH', icon: 'lasso', base: 50, growth: 1.22, max: 15, per: 0.08, stat: 'pickup', text: (v) => `+${pc(v)} pickup radius` },
  { id: 'saddlebag', name: 'SADDLEBAG', icon: 'bag', base: 250, growth: 1.6, max: 6, per: 5, text: (v) => `+${v} bag slots`, keepOnLegend: true },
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
