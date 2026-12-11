// Economy tuning: permanent upgrades, Legend shop, horses (energy), Saloon idle
// income, Sheriff Rank, nugget sources, revive cost and Wanted Crates.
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
  { id: 'stable', name: 'STABLE', icon: 'horse', base: 400, growth: 1.8, max: 5, per: 1, text: (v) => `+${v} max horses` },
  { id: 'bartender', name: 'BARTENDER', icon: 'mug', base: 150, growth: 1.3, max: 25, per: 0.2, text: (v) => `+${pc(v)} Saloon income` },
  { id: 'vault', name: 'VAULT', icon: 'vault', base: 200, growth: 1.45, max: 12, per: 1, text: (v) => `+${v}h Saloon storage` },
];
export const UPGRADE_BY_ID = Object.fromEntries(UPGRADES.map((u) => [u.id, u]));
export const upgradeCost = (u, lvl) => Math.round(u.base * Math.pow(u.growth, lvl));

/* ---------------- Legend (prestige) ---------------- */
export const LEGEND_MIN_BOUNTY = 8;
/** Stars for riding into legend from Bounty Level B (8 -> 3, 10 -> 5, 15 -> 11, 20 -> 17). */
export const legendStars = (B) => (B < LEGEND_MIN_BOUNTY ? 0 : B - 6 + Math.floor((B - 1) / 5));
// Legend shop: bought with stars, kept forever. cost(level) = level + 1 stars.
export const LEGEND = [
  { id: 'legdmg', name: 'LEGENDARY AIM', icon: 'sharpshooter', max: 20, per: 0.1, stat: 'dmg', text: (v) => `+${pc(v)} damage` },
  { id: 'leggold', name: 'GOLD FEVER', icon: 'bountyhunter', max: 20, per: 0.15, stat: 'gold', text: (v) => `+${pc(v)} gold` },
  { id: 'leghp', name: 'IRON WILL', icon: 'thickhide', max: 20, per: 10, stat: 'hp', text: (v) => `+${v} Max HP` },
  { id: 'legluck', name: 'FORTUNE', icon: 'horseshoe', max: 10, per: 0.5, stat: 'luck', text: (v) => `+${r1(v)} luck` },
  { id: 'legxp', name: 'QUICK STUDY', icon: 'chamber', max: 10, per: 0.1, stat: 'xp', text: (v) => `+${pc(v)} XP` },
  { id: 'headstart', name: 'HEAD START', icon: 'star', max: 3, per: 1, text: (v) => `Start runs with ${v} free perk${v === 1 ? '' : 's'}` },
  { id: 'fame', name: 'SALOON FAME', icon: 'mug', max: 10, per: 0.25, text: (v) => `+${pc(v)} Saloon income` },
];
export const LEGEND_BY_ID = Object.fromEntries(LEGEND.map((u) => [u.id, u]));
export const legendCost = (lvl) => lvl + 1;

/* ---------------- horses (energy) ---------------- */
export const HORSES = { max: 5, regenMs: 20 * 60 * 1000, refillCost: 20 };

/* ---------------- Saloon idle income ---------------- */
// Gold per hour grows with your best Bounty Level; storage caps how long it fills while away.
export const SALOON = { baseRate: 40, perBounty: 0.15, capHours: 4, popupMinMs: 5 * 60 * 1000 };

/* ---------------- Sheriff Rank ---------------- */
export const rankXpNeeded = (rank) => Math.round(120 + 70 * Math.pow(rank - 1, 1.35));
/** Run XP: kills, stages cleared, bounty level, and a win bonus. */
export function runRankXp(sum) {
  const stages = sum.outcome === 'win' ? 5 : Math.max(0, sum.stage - 1);
  return Math.round(sum.kills + stages * 20 * (1 + 0.1 * (sum.bounty - 1)) + (sum.outcome === 'win' ? 60 * sum.bounty : 0));
}
/** Reward for reaching `rank` (every rank; every 5th is a big one). */
export function rankReward(rank) {
  const big = rank % 5 === 0;
  return { gold: 60 * rank, nuggets: big ? 25 : 5, big };
}

/* ---------------- nuggets + revive ---------------- */
export const NUGGETS = { bossWin: 5, bossPer3Bounties: 1, mostWantedMult: 2, golden: 3 };
export const bossNuggets = (B, mostWanted) => (NUGGETS.bossWin + Math.floor(B / 3) * NUGGETS.bossPer3Bounties) * (mostWanted ? NUGGETS.mostWantedMult : 1);
export const reviveCost = (usedThisRun) => 10 * Math.pow(2, usedThisRun);

/* ---------------- Wanted Crates (gacha) ---------------- */
// Odds are percentages per rarity [C, U, R, E, L, M]; they must add up to 100.
export const CRATES = {
  nugget: { name: 'WANTED CRATE', currency: 'nuggets', cost: 30, cost10: 270, odds: [0, 40, 38, 15, 6, 1], pity: true },
  gold: { name: 'DUSTY CRATE', currency: 'gold', cost: (B) => 150 + 50 * (B - 1), odds: [50, 33, 13, 3.5, 0.5, 0], pity: false },
};
export const PITY = { epicEvery: 10, softStart: 40, softStep: 6, hard: 60 };

/**
 * Odds for the next nugget pull given pity counters.
 * sinceEpic: pulls since the last Epic+ (the 10th is forced Epic+).
 * sinceLeg: pulls since the last Legendary+ (soft pity after 40, hard at 60).
 */
export function pityOdds(base, sinceEpic, sinceLeg) {
  const o = base.slice();
  const legShare = o[5] / (o[4] + o[5]); // keep Mythic's share of Legendary+
  let leg = o[4] + o[5];
  const n = sinceLeg + 1; // this pull's number
  if (n >= PITY.hard) leg = 100;
  else if (n > PITY.softStart) leg = Math.min(100, leg + PITY.softStep * (n - PITY.softStart));
  const forcedEpic = sinceEpic + 1 >= PITY.epicEvery;
  // distribute what's left over the lower tiers, in proportion
  const rest = 100 - leg;
  const low = forcedEpic ? [0, 0, 0, o[3]] : [o[0], o[1], o[2], o[3]];
  const lowSum = low.reduce((a, b) => a + b, 0) || 1;
  const out = low.map((x) => (x / lowSum) * rest);
  out.push(leg * (1 - legShare), leg * legShare);
  return out;
}
export function rollFromOdds(r, odds) {
  let x = r() * 100;
  for (let i = 0; i < odds.length; i++) { x -= odds[i]; if (x < 0) return i; }
  for (let i = odds.length - 1; i >= 0; i--) if (odds[i] > 0) return i;
  return 0;
}

function pc(v) { return Math.round(v * 100) + '%'; }
function r1(v) { return Math.round(v * 10) / 10; }
