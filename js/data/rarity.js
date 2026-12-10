// The 6 rarities shared by perk cards and loot. Luck shifts the odds upward.

export const RARITY = ['COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY', 'MYTHIC'];
export const RARITY_MULT = [1, 1.3, 1.6, 2.0, 2.6, 3.4];
const BASE_WEIGHTS = [60, 25, 10, 4, 0.9, 0.1];

/** Rarity weights for a luck value (0 = base). Each luck point shifts weight up the ladder. */
export function rarityWeights(luck = 0) {
  const k = 1 + 0.25 * Math.max(0, luck);
  return BASE_WEIGHTS.map((w, i) => w * Math.pow(k, i));
}

/** Roll a rarity index. `floor` = lowest allowed rarity (rolls below it are re-weighted away). */
export function rollRarity(r, luck = 0, floor = 0) {
  const w = rarityWeights(luck).map((x, i) => (i < floor ? 0 : x)), tot = w.reduce((a, b) => a + b, 0);
  let x = r() * tot;
  for (let i = 0; i < w.length; i++) { x -= w[i]; if (x < 0) return i; }
  return Math.max(floor, 0);
}
