// LiveOps tables: login calendar, streak, quests, weekly events, Trail Pass,
// shop, achievements. Pure data + tiny helpers. Days roll over at local midnight.

/* ---------------- calendar days (local midnight, DST-safe) ---------------- */
/** Whole local days since 1970-01-01 (that day was a Thursday). */
export function dayNum(ts) { const d = new Date(ts); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); }
/** Local-midnight timestamp at the start of `day`. */
export function dayStart(day) { const d = new Date(day * 864e5); return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()).getTime(); }
/** Weeks start on Monday. */
export const weekNum = (day) => Math.floor((day + 3) / 7);
export const weekStartDay = (w) => w * 7 - 3;

/* ---------------- login calendar ---------------- */
// 7 days, escalating. Missing a day starts over at day 1. Gold scales with Bounty Level.
export const LOGIN = [
  { gold: 150 },
  { nuggets: 5 },
  { gold: 300 },
  { item: 2 },               // Rare item
  { nuggets: 10 },
  { gold: 600, freeze: 1 },
  { item: 3, nuggets: 25 },  // Epic item + nuggets
];

/* ---------------- daily streak ---------------- */
export const FREEZE = { max: 2, cost: 40 };
export const STREAK_MILESTONES = [
  { n: 3, nuggets: 10 },
  { n: 7, nuggets: 25, freeze: 1 },
  { n: 14, nuggets: 40 },
  { n: 30, nuggets: 80, item: 3 },
  { n: 60, nuggets: 120 },
  { n: 100, nuggets: 200, item: 4 },
  { n: 150, nuggets: 150 },
  { n: 200, nuggets: 200 },
  { n: 365, nuggets: 365, item: 5 },
];

/* ---------------- quests ---------------- */
const KILL_NAMES = { coyote: 'coyotes', snake: 'rattlers', bandit: 'bandits', vulture: 'vultures', dan: 'Dynamite Dans' };
// t: the run stat it counts; mode 'sum' adds every run, 'max' is the best single run.
export const DAILY_POOL = [
  { id: 'kills', t: 'kills', n: [80, 120, 160], text: (n) => `Gun down ${n} outlaws` },
  { id: 'coyote', t: 'k_coyote', n: [30, 50], text: (n) => `Shoot ${n} ${KILL_NAMES.coyote}` },
  { id: 'snake', t: 'k_snake', n: [10, 15], text: (n) => `Shoot ${n} ${KILL_NAMES.snake}` },
  { id: 'bandit', t: 'k_bandit', n: [20, 30], text: (n) => `Shoot ${n} ${KILL_NAMES.bandit}` },
  { id: 'vulture', t: 'k_vulture', n: [10, 15], text: (n) => `Shoot ${n} ${KILL_NAMES.vulture}` },
  { id: 'dan', t: 'k_dan', n: [5, 8], text: (n) => `Blast ${n} ${KILL_NAMES.dan}` },
  { id: 'stage', t: 'stage', mode: 'max', n: [3, 4, 5], text: (n) => n >= 5 ? 'Reach a boss' : n === 3 ? 'Reach the Saloon' : `Reach stage ${n}` },
  { id: 'rare', t: 'rares', n: [1, 2], text: (n) => `Find ${n} Rare+ item${n > 1 ? 's' : ''}` },
  { id: 'boss', t: 'wins', n: [1], text: () => 'Beat a boss' },
  { id: 'gold', t: 'gold', n: [400, 700], gold: true, text: (n) => `Pick up $${n} in a day` },
  { id: 'dash', t: 'dashes', n: [40, 70], text: (n) => `Dash ${n} times` },
  { id: 'level', t: 'levelUps', n: [10, 16], text: (n) => `Level up ${n} times` },
  { id: 'elite', t: 'elites', n: [3, 5], text: (n) => `Take down ${n} elites` },
];
export const WEEKLY_POOL = [
  { id: 'w_wins', t: 'wins', n: [5], text: (n) => `Win ${n} bounties` },
  { id: 'w_kills', t: 'kills', n: [1500], text: (n) => `Gun down ${n} outlaws` },
  { id: 'w_epic', t: 'epics', n: [3], text: (n) => `Find ${n} Epic+ items` },
  { id: 'w_daily', t: 'dailies', n: [12], text: (n) => `Finish ${n} daily quests` },
  { id: 'w_elite', t: 'elites', n: [30], text: (n) => `Take down ${n} elites` },
];
export const QUEST_REWARD = { gold: 120, nuggets: 3, pxp: 60 };
export const QUEST_BONUS = { nuggets: 10, item: 2, pxp: 100 };   // all 3 dailies done
export const WEEKLY_REWARD = { nuggets: 40, item: 3, pxp: 300 };

/* ---------------- weekly events ---------------- */
export const EVENTS = [
  { id: 'goldrush', name: 'GOLD RUSH', text: '2× gold from every outlaw', mods: { gold: 2 } },
  { id: 'uprising', name: 'OUTLAW UPRISING', text: 'More elites, better loot', mods: { elite: 1.8, eliteAdd: 0.03, loot: 1.6 } },
  { id: 'snakes', name: 'SNAKE SEASON', text: 'Rattlers everywhere · 2× Pass XP', mods: { snake: 3.5, passXp: 2 } },
  { id: 'lucky', name: 'LUCKY WEEK', text: '+1.5 luck on every run', mods: { luck: 1.5 } },
];
export const eventFor = (day) => EVENTS[((weekNum(day) % EVENTS.length) + EVENTS.length) % EVENTS.length];
export const EVENT_TRACK = [
  { pts: 100, nuggets: 10 },
  { pts: 300, gold: 500 },
  { pts: 600, item: 2 },
  { pts: 1000, nuggets: 25 },
  { pts: 1600, item: 3, nuggets: 15 },
];
/** Event points for one run. */
export const runEventPts = (rs) => Math.round(rs.kills + rs.stagesCleared * 10 + (rs.wins ? 50 : 0));

/* ---------------- Trail Pass ---------------- */
export const PASS = { tiers: 30, xpPer: 500, days: 28, premium: 300, skip: 25 };
const PASS_EPOCH = 20430;  // Monday 2025-12-08 (local): season 1 starts here
export const seasonOf = (day) => Math.floor((day - PASS_EPOCH) / PASS.days) + 1;
export const seasonStartDay = (season) => PASS_EPOCH + (season - 1) * PASS.days;
export const SEASON_NAMES = ['DUST & GUNSMOKE', 'THE LONG DRIVE', 'RATTLER RIDGE', 'GOLD FEVER', 'IRON TRAIL', 'GHOST RIDERS'];
export const seasonName = (season) => SEASON_NAMES[((season - 1) % SEASON_NAMES.length + SEASON_NAMES.length) % SEASON_NAMES.length];
/** Reward at tier t (1..30) on each track. */
export function passReward(t, premium) {
  if (!premium) {
    if (t === 30) return { item: 3, nuggets: 15 };
    if (t % 10 === 0) return { item: 3 };
    if (t % 5 === 0) return { item: 2 };
    return t % 2 ? { gold: 150 + t * 15 } : { nuggets: 3 };
  }
  if (t === 30) return { item: 4, nuggets: 50 };
  if (t % 10 === 0) return { item: 4, nuggets: 10 };
  if (t % 5 === 0) return { item: 3, nuggets: 10 };
  if (t % 3 === 0) return { nuggets: 12, freeze: t === 9 || t === 21 ? 1 : 0 };
  return { nuggets: 10, gold: 200 + t * 20 };
}
/** Pass XP for one run. */
export const runPassXp = (rs) => Math.round(30 + rs.kills / 3 + rs.stagesCleared * 10 + (rs.wins ? 40 : 0));

/* ---------------- shop ---------------- */
export const SHOP = {
  giftMs: 4 * 3600e3,
  gift: { gold: 200, nuggets: 2 },
  offerMs: 6 * 3600e3,
  missedStep: 0.1, missedMax: 3,  // seen-but-skipped offers stack an extra 10% off (max 30%)
  exchange: { nuggets: 10, gold: 400 },
};
export const OFFERS = [
  { id: 'goldsack', name: 'SACK OF GOLD', reward: { gold: 2500 }, was: 60, off: 0.35 },
  { id: 'epic', name: 'EPIC GEAR', reward: { item: 3 }, was: 90, off: 0.3 },
  { id: 'legendary', name: 'LEGENDARY GEAR', reward: { item: 4 }, was: 260, off: 0.3 },
  { id: 'freezes', name: 'STREAK INSURANCE', reward: { freeze: 2 }, was: 80, off: 0.4 },
  { id: 'outfit', name: "DRIFTER'S BUNDLE", reward: { item: 3, gold: 1200 }, was: 130, off: 0.35 },
  { id: 'rares', name: 'RARE HAUL', reward: { item: 2, items: 3 }, was: 70, off: 0.35 },
];

/* ---------------- achievements ---------------- */
// p(s) -> [current, target]
export const ACHIEVEMENTS = [
  { id: 'first', name: 'FIRST BOUNTY', text: 'Win a bounty', nuggets: 10, p: (s) => [s.records.bountiesWon, 1] },
  { id: 'b5', name: 'MAKING A NAME', text: 'Beat Bounty 5', nuggets: 15, p: (s) => [s.records.bestBounty, 5] },
  { id: 'b10', name: 'MOST WANTED', text: 'Beat Bounty 10', nuggets: 30, p: (s) => [s.records.bestBounty, 10] },
  { id: 'b20', name: 'LIVING LEGEND', text: 'Beat Bounty 20', nuggets: 60, p: (s) => [s.records.bestBounty, 20] },
  { id: 'k1k', name: 'TRIGGER HAPPY', text: 'Gun down 1,000 outlaws', nuggets: 15, p: (s) => [s.records.totalKills, 1000] },
  { id: 'k10k', name: 'ONE-MAN ARMY', text: 'Gun down 10,000 outlaws', nuggets: 50, p: (s) => [s.records.totalKills, 10000] },
  { id: 'uniq', name: 'ONE OF A KIND', text: 'Find a Unique', nuggets: 20, p: (s) => [Object.keys(s.codex.found).length, 1] },
  { id: 'codex', name: 'THE COLLECTOR', text: 'Find all 10 Uniques', nuggets: 100, p: (s) => [Object.keys(s.codex.found).length, 10] },
  { id: 'mythic', name: 'MYTHIC FIND', text: 'Find a Mythic item', nuggets: 40, p: (s) => [s.records.bestRarity >= 5 ? 1 : 0, 1] },
  { id: 'st7', name: 'CREATURE OF HABIT', text: 'Reach a 7-day streak', nuggets: 25, p: (s) => [s.records.longestStreak, 7] },
  { id: 'st30', name: 'IRON WILL', text: 'Reach a 30-day streak', nuggets: 75, p: (s) => [s.records.longestStreak, 30] },
  { id: 'rank10', name: 'TIN STAR', text: 'Reach Sheriff Rank 10', nuggets: 30, p: (s) => [s.profile.rank, 10] },
  { id: 'legend', name: 'INTO LEGEND', text: 'Ride Into Legend', nuggets: 50, p: (s) => [s.legend.rides, 1] },
  { id: 'crates', name: 'CRATE DIGGER', text: 'Open 50 crates', nuggets: 25, p: (s) => [s.crates.opened, 50] },
  { id: 'fastboss', name: 'QUICK ON THE DRAW', text: 'Beat a boss in under 20s', nuggets: 30, p: (s) => [s.records.fastestBoss > 0 && s.records.fastestBoss <= 20 ? 1 : 0, 1] },
  { id: 'rich', name: 'CATTLE BARON', text: 'Bank $100,000 in total', nuggets: 40, p: (s) => [s.records.totalGold, 100000] },
];
export const ACH_BY_ID = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]));
