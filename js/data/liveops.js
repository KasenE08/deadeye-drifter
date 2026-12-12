// LiveOps tables: daily login calendar, daily streak, daily quests. Gold is the only
// currency; the calendar also hands out Streak Freezes. Days roll over at local midnight.

/* ---------------- calendar days (local midnight, DST-safe) ---------------- */
/** Whole local days since 1970-01-01 (that day was a Thursday). */
export function dayNum(ts) { const d = new Date(ts); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); }
/** Local-midnight timestamp at the start of `day`. */
export function dayStart(day) { const d = new Date(day * 864e5); return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()).getTime(); }
/** Weeks start on Monday. */
export const weekNum = (day) => Math.floor((day + 3) / 7);
export const weekStartDay = (w) => w * 7 - 3;

/* ---------------- daily rewards (login calendar) ---------------- */
// 7 days, escalating. Missing a day starts over at day 1. Gold scales with your furthest stop.
export const LOGIN = [
  { gold: 150 },
  { gold: 200 },
  { gold: 250, freeze: 1 },
  { gold: 350 },
  { gold: 450 },
  { gold: 600 },
  { gold: 1000, freeze: 1 },
];

/* ---------------- daily streak ---------------- */
// Ride once a day to keep it. Freezes (from the calendar) save a missed day on their own.
export const FREEZE = { max: 2 };
export const STREAK_MILESTONES = [
  { n: 3, gold: 300 },
  { n: 7, gold: 700 },
  { n: 14, gold: 1200 },
  { n: 30, gold: 2500 },
  { n: 60, gold: 4000 },
  { n: 100, gold: 6000 },
  { n: 365, gold: 15000 },
];

/* ---------------- daily quests ---------------- */
// t: the run stat it counts; mode 'sum' adds every run, 'max' is the best single run.
export const DAILY_POOL = [
  { id: 'kills', t: 'kills', n: [80, 120, 160], text: (n) => `Gun down ${n} outlaws` },
  { id: 'normal', t: 'k_normal', n: [30, 45], text: (n) => `Gun down ${n} Normal enemies` },
  { id: 'quick', t: 'k_quick', n: [30, 50], text: (n) => `Shoot ${n} Quick enemies` },
  { id: 'slow', t: 'k_slow', n: [6, 10], text: (n) => `Bring down ${n} Slow brutes` },
  { id: 'wave', t: 'wave', mode: 'max', n: [4, 5], text: (n) => `Reach wave ${n} of a bounty` },
  { id: 'rare', t: 'rares', n: [1, 2], text: (n) => `Find ${n} Rare+ item${n > 1 ? 's' : ''}` },
  { id: 'wins', t: 'wins', n: [1, 2], text: (n) => n > 1 ? `Win ${n} stops` : 'Win a stop' },
  { id: 'gold', t: 'gold', n: [150, 250], gold: true, text: (n) => `Pick up $${n} in a day` },
  { id: 'dash', t: 'dashes', n: [40, 70], text: (n) => `Dash ${n} times` },
  { id: 'level', t: 'levelUps', n: [10, 16], text: (n) => `Level up ${n} times` },
  { id: 'elite', t: 'elites', n: [2, 4], text: (n) => `Take down ${n} elites` },
];
export const QUEST_REWARD = { gold: 150 };
export const QUEST_BONUS = { gold: 500 };   // all 3 dailies done
