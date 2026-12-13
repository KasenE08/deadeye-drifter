// LiveOps UI: the REWARDS panel (daily rewards calendar + daily quests), the streak
// flame, results-screen streak / quest progress and the app-icon badge. All gold.
import { el, modal, toast } from './dom.js';
import { sfx } from '../engine/audio.js';
import * as L from '../data/liveops.js';
import * as LO from '../meta/liveops.js';
import { icon } from './icons.js';
import { fmtGold } from './ecoui.js';

/** "2d 4h" / "5h 12m" / "12m 05s" */
export function fmtLong(ms) {
  const t = Math.max(0, Math.floor(ms / 1000)), d = Math.floor(t / 86400), h = Math.floor((t % 86400) / 3600), m = Math.floor((t % 3600) / 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${m}m ${String(t % 60).padStart(2, '0')}s`;
}

/* ---------------- rewards ---------------- */
/** Little chips showing a reward (gold shown at today's scale). */
export function rewardChips(s, rw, small = false) {
  const out = [];
  if (rw.gold) out.push(el('span', { class: 'rw rw-gold' }, '$' + fmtGold(Math.round(rw.gold * LO.goldScale(s)))));
  if (rw.freeze) out.push(el('span', { class: 'rw rw-frz' }, [icon('freeze', small ? 1 : 2), '×' + rw.freeze]));
  return out;
}
/** One big picture for a reward. */
export function rewardIcon(rw, scale = 3) { return icon(rw.freeze ? 'freeze' : 'coins', scale); }
/** Toast what was just granted. */
export function gotToast(got, prefix = '') {
  if (!got) return;
  const parts = [];
  if (got.gold) parts.push('+$' + fmtGold(got.gold));
  if (got.freeze) parts.push(`+${got.freeze} Streak Freeze`);
  toast((prefix ? prefix + ' ' : '') + (parts.join(' · ') || 'Claimed!'), 2600);
  sfx('coin');
}

/* ---------------- app badge ---------------- */
export function updateBadge(s) {
  try {
    if (!('setAppBadge' in navigator)) return;
    const n = s.settings.badge ? LO.claimables(s).total : 0;
    if (n) navigator.setAppBadge(n).catch(() => {}); else navigator.clearAppBadge().catch(() => {});
  } catch { /* unsupported */ }
}
export async function enableBadge(on) {
  if (!on) return false;
  try { if ('Notification' in window && Notification.permission === 'default') await Notification.requestPermission(); } catch { /* ignore */ }
  return true;
}
export const badgeSupported = () => 'setAppBadge' in navigator;

/* ---------------- top bar: streak flame ---------------- */
export function streakChip(app, onClick) {
  const s = app.save, done = LO.streakDoneToday(s);
  return el('button', { class: 'hw-streak' + (done ? ' lit' : '') + (s.streak.n ? '' : ' zero'), id: 'hub-streak', title: 'Daily streak', onClick }, [
    icon('flame', 2), el('b', {}, String(s.streak.n)), s.streak.freezes ? el('small', { class: 'frz' }, [icon('freeze', 1), String(s.streak.freezes)]) : null,
  ]);
}
export function openStreakInfo(app) {
  const s = app.save, done = LO.streakDoneToday(s), next = L.STREAK_MILESTONES.find((m) => m.n > s.streak.n);
  const m = modal({
    id: 'streak-info', title: `${s.streak.n}-DAY STREAK`,
    body: [el('div', { class: 'nh-body' }, [icon('flame', 4), el('div', {}, [
      el('p', {}, done ? 'You rode today. The flame is lit!' : 'Finish a run today to keep it burning.'),
      el('p', {}, [`Streak Freezes: ${s.streak.freezes}/${L.FREEZE.max} `, icon('freeze', 2), ' — each one saves a missed day on its own. Days 3 and 7 of the daily rewards give one.']),
      next ? el('p', { class: 'muted' }, [`Next milestone: ${next.n} days → `, ...rewardChips(s, next, true)]) : null,
      el('p', { class: 'muted' }, `Longest streak: ${s.records.longestStreak} days.`),
    ])])],
    buttons: [{ label: 'OK', id: 'streak-ok', primary: true, onClick: () => { sfx('click'); m.close(); } }],
  });
  return m;
}

/* ---------------- REWARDS panel: daily rewards + daily quests ---------------- */
export function rewardsTab(app, rerender) {
  const s = app.save, st = LO.loginStatus(s);
  const tiles = L.LOGIN.map((rw, i) => {
    const claimed = st.claimedToday ? i <= st.idx : i < st.idx;
    const today = i === st.idx;
    return el('div', { class: 'cal-tile' + (claimed ? ' got' : '') + (today && st.canClaim ? ' today' : '') + (i === 6 ? ' big' : ''), id: 'cal-' + (i + 1) }, [
      el('div', { class: 'cal-d' }, 'DAY ' + (i + 1)),
      rewardIcon(rw, 2),
      el('div', { class: 'cal-rw' }, rewardChips(s, rw, true)),
      claimed ? el('div', { class: 'cal-check' }, '✓') : null,
    ]);
  });
  const daily = el('div', { class: 'rw-daily', id: 'rw-daily' }, [
    el('div', { class: 'q-head' }, [el('b', {}, 'DAILY REWARDS'), el('small', {}, st.missed ? 'MISSED A DAY: BACK TO DAY 1' : 'MISS A DAY AND IT STARTS OVER')]),
    el('div', { class: 'cal-grid' }, tiles),
    el('button', { class: 'px-btn' + (st.canClaim ? ' primary' : ''), id: 'cal-claim', disabled: !st.canClaim || null, onClick: () => {
      const r = LO.claimLogin(s); if (!r.ok) { sfx('deny'); return; }
      gotToast(r.got, `DAY ${r.day}!`); app.persist(); rerender();
    } }, st.canClaim ? `CLAIM DAY ${st.idx + 1}` : 'COME BACK TOMORROW'),
  ]);
  return el('div', { class: 'rewards-tab' }, [daily]);
}

/* ---------------- QUEST BOARD (in town): 3 WANTED posters + the bonus ---------------- */
export function questsTab(app, rerender) {
  const s = app.save, q = s.quests;
  const poster = (x, i) => {
    const done = x.p >= x.n;
    return el('div', { class: 'q-row qb-poster' + (x.claimed ? ' claimed' : done ? ' done' : ''), id: 'q-' + i }, [
      el('div', { class: 'qb-wanted' }, 'WANTED'),
      el('div', { class: 'q-text' }, LO.questText(x)),
      el('div', { class: 'q-bar' }, [el('i', { style: { width: Math.min(100, x.p / x.n * 100) + '%' } }), el('span', {}, `${x.p}/${x.n}`)]),
      el('div', { class: 'qb-rw' }, ['REWARD ', goldShort(s, L.QUEST_REWARD)]),
      x.claimed ? el('span', { class: 'q-ok qb-paid' }, 'PAID')
        : el('button', { class: 'px-btn small-btn q-claim' + (done ? ' primary' : ''), id: 'q-claim-' + i, disabled: !done || null, onClick: () => {
          const r = LO.claimQuest(s, i); if (!r.ok) { sfx('deny'); return; }
          gotToast(r.got); app.persist(); rerender();
        } }, done ? 'CLAIM' : 'KEEP RIDING'),
    ]);
  };
  const allDone = q.daily.length === 3 && q.daily.every((x) => x.claimed);
  return el('div', { class: 'quests qb', id: 'quests' }, [
    el('div', { class: 'qb-posters' }, q.daily.map((x, i) => poster(x, i))),
    el('div', { class: 'q-row q-bonus' + (q.bonus ? ' claimed' : allDone ? ' done' : '') }, [icon('coins', 1), el('div', { class: 'q-main' }, [el('div', { class: 'q-text' }, 'Finish all 3: bonus gold')]),
      el('small', { id: 'q-timer' }, 'NEW IN ' + fmtLong(LO.questsResetIn())),
      q.bonus ? el('span', { class: 'q-ok' }, '✓') : el('button', { class: 'px-btn small-btn q-claim' + (allDone ? ' primary' : ''), id: 'q-claim-bonus', disabled: !allDone || null, onClick: () => {
        const r = LO.claimBonus(s); if (!r.ok) { sfx('deny'); return; } gotToast(r.got, 'BONUS!'); app.persist(); rerender();
      } }, allDone ? 'CLAIM' : goldShort(s, L.QUEST_BONUS))]),
  ]);
}
const goldShort = (s, rw) => el('span', { class: 'q-rw' }, '$' + fmtGold(Math.round(rw.gold * LO.goldScale(s))));

/* ---------------- results: streak + quests ---------------- */
export function resultsLive(s, live) {
  if (!live) return null;
  return el('div', { class: 'res-live', id: 'res-live' }, [
    el('div', { class: 'rl-row' }, [
      el('span', { class: 'rl-streak' + (live.streak.extended ? ' up' : '') }, [icon('flame', 1), `STREAK ${live.streak.n}` + (live.streak.extended ? ' (+1)' : '')]),
    ]),
  ]);
}
export function resultsQuests(live) {
  if (!live || !live.quests.length) return null;
  return el('div', { class: 'res-quests', id: 'res-quests' }, [el('div', { class: 'rq-h' }, 'QUESTS'),
    ...live.quests.map((q) => el('div', { class: 'rq' + (q.done ? ' done' : '') }, [el('span', {}, q.text), el('b', {}, q.done ? 'DONE!' : `${q.p}/${q.n}`)]))]);
}
/** Big flame burst when a streak milestone pays out. */
export function streakCelebrate(s, ms) {
  if (!ms || !ms.length) return;
  const m = ms[ms.length - 1];
  const node = el('div', { class: 'streak-burst', id: 'streak-burst', onClick: () => node.remove() }, [
    el('div', { class: 'sb-flame' }, [icon('flame', 8)]),
    el('div', { class: 'sb-t' }, `${m.n}-DAY STREAK!`),
    el('div', { class: 'sb-rw' }, m.got && m.got.gold ? [el('span', { class: 'rw rw-gold' }, '+$' + fmtGold(m.got.gold))] : []),
    el('small', {}, 'TAP TO CONTINUE'),
  ]);
  document.body.appendChild(node);
  sfx('jackpot');
  setTimeout(() => node.remove(), 4200);
}
