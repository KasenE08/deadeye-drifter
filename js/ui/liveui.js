// LiveOps UI: Trail-tab quests + event banner, login calendar, event track,
// Trail Pass tab, Shop tab, Trophies (achievements + records), the streak flame,
// results-screen progress and the app-icon badge.
import { el, modal, toast } from './dom.js';
import { screen } from './screens.js';
import { sfx } from '../engine/audio.js';
import { RARITY } from '../data/rarity.js';
import { itemName } from '../data/loot.js';
import * as L from '../data/liveops.js';
import * as LO from '../meta/liveops.js';
import * as Eco from '../meta/economy.js';
import { HORSES } from '../data/economy.js';
import { icon, nuggetIcon, horseIcon } from './icons.js';
import { RCOL } from './gearui.js';
import { fmtGold, fmtTime } from './ecoui.js';

/** "2d 4h" / "5h 12m" / "12m 05s" */
export function fmtLong(ms) {
  const t = Math.max(0, Math.floor(ms / 1000)), d = Math.floor(t / 86400), h = Math.floor((t % 86400) / 3600), m = Math.floor((t % 3600) / 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${m}m ${String(t % 60).padStart(2, '0')}s`;
}
const dot = (n, id) => (n ? el('i', { class: 'tab-dot', id }, String(n)) : null);

/* ---------------- rewards ---------------- */
/** Little chips showing a reward (gold shown at today's Bounty scale). */
export function rewardChips(s, rw, small = false) {
  const out = [];
  if (rw.gold) out.push(el('span', { class: 'rw rw-gold' }, '$' + fmtGold(Math.round(rw.gold * LO.goldScale(s)))));
  if (rw.nuggets) out.push(el('span', { class: 'rw rw-nug' }, [nuggetIcon(small ? 1 : 2), String(rw.nuggets)]));
  if (rw.item != null) out.push(el('span', { class: 'rw rw-item', style: { '--rc': RCOL(rw.item) } }, (rw.items > 1 ? rw.items + '× ' : '') + RARITY[rw.item]));
  if (rw.freeze) out.push(el('span', { class: 'rw rw-frz' }, [icon('freeze', small ? 1 : 2), '×' + rw.freeze]));
  if (rw.pxp) out.push(el('span', { class: 'rw rw-xp' }, rw.pxp + ' XP'));
  return out;
}
/** One big picture for a reward (the best part of it). */
export function rewardIcon(rw, scale = 3) {
  if (rw.item != null) { const c = icon('chest', scale); c.classList.add('rw-ic'); c.style.setProperty('--rc', RCOL(rw.item)); return c; }
  if (rw.nuggets) return icon('nugget', scale + 1);
  if (rw.freeze) return icon('freeze', scale);
  return icon('coins', scale);
}
/** Toast what was just granted. */
export function gotToast(got, prefix = '') {
  if (!got) return;
  const parts = [];
  if (got.gold) parts.push('+$' + fmtGold(got.gold));
  if (got.nuggets) parts.push(`+${got.nuggets} nuggets`);
  for (const it of got.items || []) parts.push(`${RARITY[it.rarity]} ${itemName(it)}`);
  if (got.freeze) parts.push(`+${got.freeze} Streak Freeze`);
  if (got.overflowGold) parts.push(`(bag full: +$${got.overflowGold})`);
  if (got.pxp) parts.push(`+${got.pxp} Pass XP`);
  toast((prefix ? prefix + ' ' : '') + (parts.join(' · ') || 'Claimed!'), 2600);
  sfx(got.items && got.items.some((it) => it.rarity >= 3) ? 'jackpot' : 'coin');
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
      el('p', {}, [`Streak Freezes: ${s.streak.freezes}/${L.FREEZE.max} `, icon('freeze', 2), ' — each one saves a missed day automatically.']),
      next ? el('p', { class: 'muted' }, [`Next milestone: ${next.n} days → `, ...rewardChips(s, next, true)]) : null,
      el('p', { class: 'muted' }, `Longest streak: ${s.records.longestStreak} days.`),
    ])])],
    buttons: [{ label: 'OK', id: 'streak-ok', primary: true, onClick: () => { sfx('click'); m.close(); } }],
  });
  return m;
}

/* ---------------- TRAIL side: event + quests ---------------- */
export function trailLive(app, rerender, { openCodex }) {
  const s = app.save, ev = LO.currentEvent(), C = LO.claimables(s);
  const nextM = L.EVENT_TRACK.find((m) => s.event.pts < m.pts), lastPts = L.EVENT_TRACK[L.EVENT_TRACK.length - 1].pts;
  const banner = el('button', { class: 'ev-banner ev-' + ev.id, id: 'ev-banner', onClick: () => { sfx('click'); openEventTrack(app, rerender); } }, [
    el('div', { class: 'ev-top' }, [el('b', {}, ev.name), el('small', { id: 'ev-timer' }, 'ENDS IN ' + fmtLong(LO.eventEndsIn()))]),
    el('div', { class: 'ev-text' }, ev.text),
    el('div', { class: 'ev-bar' }, [el('i', { style: { width: Math.min(100, s.event.pts / lastPts * 100) + '%' } }),
      ...L.EVENT_TRACK.map((m, i) => el('span', { class: 'ev-pip' + (s.event.pts >= m.pts ? ' on' : '') + (s.event.claimed[i] ? ' got' : ''), style: { left: (m.pts / lastPts * 100) + '%' } }))]),
    el('div', { class: 'ev-pts' }, `${s.event.pts} PTS` + (nextM ? ` · NEXT ${nextM.pts}` : ' · TRACK DONE')),
    dot(C.event, 'ev-dot'),
  ]);
  const q = s.quests;
  const qrow = (x, i, weekly = false) => {
    const done = x.p >= x.n;
    return el('div', { class: 'q-row' + (x.claimed ? ' claimed' : done ? ' done' : ''), id: weekly ? 'q-weekly' : 'q-' + i }, [
      weekly ? el('span', { class: 'q-tag' }, 'WEEK') : icon('scroll', 1),
      el('div', { class: 'q-main' }, [el('div', { class: 'q-text' }, LO.questText(x)),
        el('div', { class: 'q-bar' }, [el('i', { style: { width: Math.min(100, x.p / x.n * 100) + '%' } }), el('span', {}, `${x.p}/${x.n}`)])]),
      x.claimed ? el('span', { class: 'q-ok' }, '✓')
        : el('button', { class: 'px-btn small-btn q-claim' + (done ? ' primary' : ''), id: weekly ? 'q-claim-weekly' : 'q-claim-' + i, disabled: !done || null, onClick: () => {
          const r = LO.claimQuest(s, weekly ? 'weekly' : i); if (!r.ok) { sfx('deny'); return; }
          gotToast(r.got); app.persist(); rerender();
        } }, done ? 'CLAIM' : rewardShort(weekly ? L.WEEKLY_REWARD : L.QUEST_REWARD)),
    ]);
  };
  const allDone = q.daily.length === 3 && q.daily.every((x) => x.claimed);
  const quests = el('div', { class: 'quests', id: 'quests' }, [
    el('div', { class: 'q-head' }, [el('b', {}, 'DAILY QUESTS'), el('small', { id: 'q-timer' }, 'NEW IN ' + fmtLong(LO.questsResetIn()))]),
    ...q.daily.map((x, i) => qrow(x, i)),
    el('div', { class: 'q-row q-bonus' + (q.bonus ? ' claimed' : allDone ? ' done' : '') }, [icon('chest', 1), el('div', { class: 'q-main' }, [el('div', { class: 'q-text' }, 'Finish all 3: bonus chest')]),
      q.bonus ? el('span', { class: 'q-ok' }, '✓') : el('button', { class: 'px-btn small-btn q-claim' + (allDone ? ' primary' : ''), id: 'q-claim-bonus', disabled: !allDone || null, onClick: () => {
        const r = LO.claimBonus(s); if (!r.ok) { sfx('deny'); return; } gotToast(r.got, 'BONUS CHEST!'); app.persist(); rerender();
      } }, allDone ? 'OPEN' : rewardShort(L.QUEST_BONUS))]),
    q.weekly ? qrow(q.weekly, 0, true) : null,
  ]);
  const loginC = LO.loginStatus(s).canClaim ? 1 : 0;
  const btns = el('div', { class: 'live-btns' }, [
    el('button', { class: 'px-btn small-btn', id: 'hub-calendar', onClick: () => { sfx('click'); openCalendar(app, rerender); } }, [icon('calendar', 1), ' DAILY', dot(loginC, 'dot-daily')]),
    el('button', { class: 'px-btn small-btn', id: 'hub-trophies', onClick: () => { sfx('click'); openTrophies(app, rerender); } }, [icon('trophy', 1), ' TROPHIES', dot(C.ach)]),
    el('button', { class: 'px-btn small-btn', id: 'hub-codex', onClick: () => { sfx('click'); openCodex(); } }, `CODEX ${Object.keys(s.codex.found).length}/10`),
  ]);
  return el('div', { class: 'trail-live' }, [banner, quests, btns]);
}
function rewardShort(rw) {
  if (rw.nuggets) return el('span', { class: 'q-rw' }, [nuggetIcon(1), String(rw.nuggets)]);
  return el('span', { class: 'q-rw' }, rw.gold ? '$' + rw.gold : '?');
}

/* ---------------- login calendar ---------------- */
export function openCalendar(app, rerender) {
  const s = app.save;
  document.getElementById('calendar')?.remove();
  let m;
  const render = () => {
    const st = LO.loginStatus(s);
    const tiles = L.LOGIN.map((rw, i) => {
      const claimed = st.claimedToday ? i <= st.idx : i < st.idx;
      const today = i === st.idx;
      return el('div', { class: 'cal-tile' + (claimed ? ' got' : '') + (today && st.canClaim ? ' today' : '') + (i === 6 ? ' big' : ''), id: 'cal-' + (i + 1) }, [
        el('div', { class: 'cal-d' }, 'DAY ' + (i + 1)),
        rewardIcon(rw, i === 6 ? 3 : 2),
        el('div', { class: 'cal-rw' }, rewardChips(s, rw, true)),
        claimed ? el('div', { class: 'cal-check' }, '✓') : null,
      ]);
    });
    m.el.querySelector('.px-body').replaceChildren(el('div', { class: 'cal' }, [
      el('div', { class: 'cal-grid' }, tiles),
      el('p', { class: 'muted cal-note' }, st.missed ? 'You missed a day, so the calendar started over at Day 1.' : st.canClaim ? 'Come back every day. Miss one and it starts over.' : 'Claimed! Next reward tomorrow.'),
    ]));
    const b = m.el.querySelector('#cal-claim');
    b.disabled = !st.canClaim; b.textContent = st.canClaim ? `CLAIM DAY ${st.idx + 1}` : 'COME BACK TOMORROW';
  };
  m = modal({
    id: 'calendar', title: 'DAILY REWARDS', wide: true, body: [],
    buttons: [
      { label: 'CLOSE', id: 'cal-close', onClick: () => { sfx('back'); m.close(); rerender && rerender(); } },
      { label: 'CLAIM', id: 'cal-claim', primary: true, onClick: () => {
        const r = LO.claimLogin(s); if (!r.ok) { sfx('deny'); return; }
        gotToast(r.got, `DAY ${r.day}!`); app.persist(); render(); rerender && rerender();
      } },
    ],
  });
  render();
  return m;
}

/* ---------------- event track ---------------- */
export function openEventTrack(app, rerender) {
  const s = app.save, ev = LO.currentEvent();
  let m;
  const render = () => {
    m.el.querySelector('.px-body').replaceChildren(el('div', { class: 'evt' }, [
      el('p', { class: 'evt-text' }, `${ev.text}. Earn points from every run: kills, stages cleared, and +50 for a win.`),
      el('div', { class: 'evt-row' }, L.EVENT_TRACK.map((ms, i) => {
        const reached = s.event.pts >= ms.pts, got = s.event.claimed[i];
        return el('div', { class: 'evt-m' + (reached ? ' on' : '') + (got ? ' got' : '') }, [
          el('div', { class: 'evt-p' }, ms.pts + ' PTS'),
          el('div', { class: 'cal-rw' }, rewardChips(s, ms, true)),
          got ? el('div', { class: 'cal-check' }, '✓') : el('button', { class: 'px-btn small-btn' + (reached ? ' primary' : ''), id: 'ev-claim-' + i, disabled: !reached || null, onClick: () => {
            const r = LO.claimEvent(s, i); if (!r.ok) { sfx('deny'); return; } gotToast(r.got); app.persist(); render(); rerender && rerender();
          } }, reached ? 'CLAIM' : 'LOCKED'),
        ]);
      })),
      el('p', { class: 'muted' }, `You have ${s.event.pts} points. Ends in ${fmtLong(LO.eventEndsIn())}. Next week: ${L.eventFor(L.dayNum(Date.now()) + 7).name}.`),
    ]));
  };
  m = modal({ id: 'event-track', title: ev.name, wide: true, body: [], buttons: [{ label: 'CLOSE', id: 'ev-close', onClick: () => { sfx('back'); m.close(); rerender && rerender(); } }] });
  render();
  return m;
}

/* ---------------- TRAIL PASS tab ---------------- */
let passScroll = null;
export function passTab(app, rerender) {
  const s = app.save, ps = s.pass, tier = LO.passTier(s), claim = LO.passClaimable(s);
  const inTier = tier >= L.PASS.tiers ? L.PASS.xpPer : ps.xp - tier * L.PASS.xpPer;
  const head = el('div', { class: 'pass-head' }, [
    icon('ticket', 2),
    el('div', { class: 'ph-col' }, [
      el('div', { class: 'ph-t' }, `SEASON ${ps.season} · ${L.seasonName(ps.season)}`),
      el('div', { class: 'ph-sub' }, [el('span', { id: 'pass-timer' }, `ENDS IN ${fmtLong(LO.seasonEndsIn())}`), LO.currentEvent().mods.passXp ? ' · 2× XP THIS WEEK' : null]),
    ]),
    el('div', { class: 'ph-tier' }, [el('b', { id: 'pass-tier' }, `TIER ${tier}/${L.PASS.tiers}`),
      el('div', { class: 'xp-bar' }, [el('i', { style: { width: inTier / L.PASS.xpPer * 100 + '%' } })]), el('small', {}, tier >= L.PASS.tiers ? 'MAXED' : `${inTier}/${L.PASS.xpPer} XP`)]),
    el('div', { class: 'ph-btns' }, [
      ps.premium ? el('span', { class: 'ph-own' }, 'PREMIUM ✓') : el('button', { class: 'px-btn small-btn primary', id: 'pass-premium', onClick: () => buyPrem(app, rerender) }, ['PREMIUM ' + L.PASS.premium + ' ', nuggetIcon(1)]),
      el('button', { class: 'px-btn small-btn', id: 'pass-skip', disabled: tier >= L.PASS.tiers || null, onClick: () => {
        const r = LO.skipTier(s); if (!r.ok) { sfx('deny'); toast(r.why === 'nuggets' ? `Need ${L.PASS.skip} nuggets` : 'Pass maxed'); return; }
        sfx('levelup'); app.persist(); passScroll = null; rerender();
      } }, ['SKIP TIER ' + L.PASS.skip + ' ', nuggetIcon(1)]),
      el('button', { class: 'px-btn small-btn' + (claim.length ? ' primary' : ''), id: 'pass-claimall', disabled: !claim.length || null, onClick: () => {
        const r = LO.claimAllPass(s); sfx('jackpot'); gotToast({ ...r, items: r.items }, `${r.n} REWARDS!`); app.persist(); rerender();
      } }, `CLAIM ALL${claim.length ? ' (' + claim.length + ')' : ''}`),
    ]),
  ]);
  const cell = (t, premium) => {
    const list = premium ? ps.prem : ps.free, got = list.includes(t), reached = t <= tier, locked = premium && !ps.premium;
    const can = reached && !got && !locked;
    return el('button', { class: 'pass-cell' + (premium ? ' prem' : '') + (got ? ' got' : '') + (can ? ' can' : '') + (reached ? '' : ' future') + (locked ? ' locked' : ''),
      id: `pass-${premium ? 'p' : 'f'}-${t}`, onClick: () => {
        if (!can) { sfx('deny'); if (locked) toast('Unlock Premium to claim this track'); return; }
        const r = LO.claimPass(s, t, premium); if (!r.ok) { sfx('deny'); return; } gotToast(r.got); app.persist(); rerender();
      } }, [rewardIcon(L.passReward(t, premium), 2), el('div', { class: 'cal-rw' }, rewardChips(s, L.passReward(t, premium), true)), got ? el('div', { class: 'cal-check' }, '✓') : null, locked ? el('div', { class: 'pc-lock' }, 'LOCK') : null]);
  };
  const cols = [];
  for (let t = 1; t <= L.PASS.tiers; t++) cols.push(el('div', { class: 'pass-col' + (t === tier ? ' cur' : '') + (t <= tier ? ' reached' : '') }, [el('div', { class: 'pc-n' }, String(t)), cell(t, false), cell(t, true)]));
  const track = el('div', { class: 'pass-track', id: 'pass-track' }, cols);
  const rows = el('div', { class: 'pass-wrap' }, [el('div', { class: 'pass-labels' }, [el('div', {}, ''), el('div', {}, 'FREE'), el('div', { class: 'prem' }, 'PREMIUM')]), track]);
  requestAnimationFrame(() => {
    if (passScroll != null) track.scrollLeft = passScroll;
    else { const c = track.children[Math.max(0, tier - 2)]; if (c) track.scrollLeft = c.offsetLeft - 4; }
    track.addEventListener('scroll', () => { passScroll = track.scrollLeft; }, { passive: true });
  });
  return el('div', { class: 'pass-tab' }, [head, rows,
    el('p', { class: 'muted pass-note' }, 'Earn Pass XP from runs, quests and events. Unclaimed rewards are handed out when the season ends.')]);
}
function buyPrem(app, rerender) {
  const r = LO.buyPremium(app.save);
  if (!r.ok) { sfx('deny'); toast(r.why === 'nuggets' ? `Need ${L.PASS.premium} nuggets` : 'Already unlocked'); return; }
  sfx('jackpot'); toast('Premium track unlocked!'); app.persist(); rerender();
}

/* ---------------- SHOP tab ---------------- */
export function shopTab(app, rerender) {
  const s = app.save, now = Date.now(), o = LO.offerInfo(s, now);
  LO.seeOffer(s, now); app.persist();
  const nug = s.currency.nuggets;
  const offer = el('div', { class: 'shop-card shop-offer' + (o.bought ? ' sold' : '') }, [
    el('div', { class: 'so-rib' }, 'LIMITED OFFER'),
    el('div', { class: 'so-name' }, o.name),
    rewardIcon(o.reward, 5),
    el('div', { class: 'so-rw' }, rewardChips(s, o.reward)),
    el('div', { class: 'so-price' }, [el('s', {}, String(o.was)), el('b', {}, ` ${o.price} `), nuggetIcon(2), el('span', { class: 'so-off' }, `-${o.offPct}%`)]),
    o.extra ? el('div', { class: 'so-extra', id: 'offer-extra' }, `+${Math.round(o.extra * 100)}% EXTRA: YOU PASSED ON THE LAST ONE`) : null,
    el('button', { class: 'px-btn' + (!o.bought && nug >= o.price ? ' primary' : ''), id: 'shop-offer', disabled: o.bought || null, onClick: () => {
      const r = LO.buyOffer(s); if (!r.ok) { sfx('deny'); toast(r.why === 'nuggets' ? `Need ${o.price} nuggets` : 'Already bought'); return; }
      gotToast(r.got, 'BOUGHT!'); app.persist(); rerender();
    } }, o.bought ? 'SOLD' : 'BUY'),
    el('small', { class: 'so-timer', id: 'offer-timer' }, 'NEW OFFER IN ' + fmtTime(o.endsIn)),
  ]);
  const giftIn = LO.giftIn(s, now);
  const card = (id, ic, title, sub, btn) => el('div', { class: 'shop-card', id: 'shop-' + id }, [ic, el('div', { class: 'sc-t' }, title), el('div', { class: 'sc-sub' }, sub), btn]);
  const buyBtn = (id, label, can, fn) => el('button', { class: 'px-btn small-btn' + (can ? ' primary' : ''), id, onClick: fn }, label);
  const maxH = Eco.maxHorses(s);
  const grid = el('div', { class: 'shop-grid' }, [
    card('gift', icon('gift', 3), 'FREE GIFT', giftIn ? 'Next one in ' : 'Gold + nuggets, free!',
      giftIn ? el('b', { id: 'gift-timer', class: 'sc-timer' }, fmtTime(giftIn)) : buyBtn('gift-claim', 'CLAIM', true, () => { const r = LO.claimGift(s); if (!r.ok) { sfx('deny'); return; } gotToast(r.got, 'FREE GIFT!'); app.persist(); rerender(); })),
    card('horses', icon('horse', 3), 'REFILL HORSES', `${s.horses.n}/${maxH} horses`,
      buyBtn('shop-refill', [`${HORSES.refillCost} `, nuggetIcon(1)], s.horses.n < maxH && nug >= HORSES.refillCost, () => { const r = Eco.refillHorses(s); if (!r.ok) { sfx('deny'); toast(r.why === 'full' ? 'Stable is full' : 'Not enough nuggets'); return; } sfx('revive'); app.persist(); rerender(); })),
    card('freeze', icon('freeze', 3), 'STREAK FREEZE', `Have ${s.streak.freezes}/${L.FREEZE.max}`,
      buyBtn('shop-freeze', [`${L.FREEZE.cost} `, nuggetIcon(1)], s.streak.freezes < L.FREEZE.max && nug >= L.FREEZE.cost, () => { const r = LO.buyFreeze(s); if (!r.ok) { sfx('deny'); toast(r.why === 'full' ? `You can hold ${L.FREEZE.max}` : 'Not enough nuggets'); return; } sfx('buy'); app.persist(); rerender(); })),
    card('exchange', icon('vault', 3), 'EXCHANGE', `${L.SHOP.exchange.nuggets} nuggets → $${fmtGold(LO.exchangeGold(s))}`,
      buyBtn('shop-exchange', 'TRADE', nug >= L.SHOP.exchange.nuggets, () => { const r = LO.exchange(s); if (!r.ok) { sfx('deny'); toast('Not enough nuggets'); return; } sfx('coin'); toast('+$' + fmtGold(r.gold)); app.persist(); rerender(); })),
    card('pass', icon('ticket', 3), 'PASS PREMIUM', s.pass.premium ? 'Unlocked this season' : 'Premium track rewards',
      s.pass.premium ? el('span', { class: 'ph-own' }, 'OWNED ✓') : buyBtn('shop-premium', [`${L.PASS.premium} `, nuggetIcon(1)], nug >= L.PASS.premium, () => buyPrem(app, rerender))),
  ]);
  return el('div', { class: 'shop-tab' }, [offer, grid]);
}

/* ---------------- TROPHIES: achievements + records ---------------- */
let trophyView = 'ach';
export function openTrophies(app, rerender, view) {
  if (view) trophyView = view;
  const s = app.save;
  const body = el('div', { class: 'trophies' });
  const render = () => {
    const list = LO.achList(s), done = list.filter((a) => a.claimed).length;
    const toggle = el('div', { class: 'up-toggle' }, [
      el('button', { class: 'px-btn small-btn' + (trophyView === 'ach' ? ' on' : ''), id: 'tro-ach', onClick: () => { sfx('click'); trophyView = 'ach'; render(); } }, `ACHIEVEMENTS ${done}/${list.length}`),
      el('button', { class: 'px-btn small-btn' + (trophyView === 'rec' ? ' on' : ''), id: 'tro-rec', onClick: () => { sfx('click'); trophyView = 'rec'; render(); } }, 'RECORDS'),
    ]);
    const content = trophyView === 'ach'
      ? el('div', { class: 'ach-grid' }, list.map((a) => el('div', { class: 'ach' + (a.claimed ? ' got' : a.done ? ' done' : ''), id: 'ach-row-' + a.id }, [
        el('div', { class: 'ach-ic' }, [icon('trophy', 2)]),
        el('div', { class: 'ach-main' }, [el('div', { class: 'ach-n' }, a.name), el('div', { class: 'ach-t' }, a.text),
          el('div', { class: 'q-bar' }, [el('i', { style: { width: Math.min(100, a.cur / a.n * 100) + '%' } }), el('span', {}, `${fmtGold(a.cur)}/${fmtGold(a.n)}`)])]),
        a.claimed ? el('span', { class: 'q-ok' }, '✓') : el('button', { class: 'px-btn small-btn' + (a.done ? ' primary' : ''), id: 'ach-' + a.id, disabled: !a.done || null, onClick: () => {
          const r = LO.claimAch(s, a.id); if (!r.ok) { sfx('deny'); return; } gotToast(r.got, a.name + '!'); app.persist(); render(); rerender && rerender();
        } }, [nuggetIcon(1), ' ' + a.nuggets]),
      ])))
      : recordsKV(s);
    body.replaceChildren(toggle, content);
  };
  render();
  return screen('trophies', 'TROPHIES', body, { onClose: () => rerender && rerender() });
}
function recordsKV(s) {
  const r = s.records, mm = (t) => (t ? `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}.${Math.round((t % 1) * 10)}` : '—');
  const rows = [
    ['Best bounty', r.bestBounty || '—'], ['Most kills in a run', r.mostKills], ['Fastest boss kill', mm(r.fastestBoss)], ['Longest streak', r.longestStreak + ' days'],
    ['Current streak', s.streak.n + ' days'], ['Bounties won', r.bountiesWon], ['Runs played', r.totalRuns], ['Outlaws gunned down', r.totalKills],
    ['Gold banked', '$' + fmtGold(r.totalGold)], ['Crates opened', s.crates.opened], ['Rides into Legend', s.legend.rides], ['Best find', r.totalRuns || r.bestRarity ? RARITY[r.bestRarity] : '—'],
    ['Sheriff Rank', s.profile.rank], ['Uniques found', Object.keys(s.codex.found).length + '/10'],
  ];
  return el('div', { class: 'kv rec-kv', id: 'records' }, rows.flatMap(([k, v]) => [el('span', {}, k), el('b', {}, String(v))]));
}

/* ---------------- results: streak / pass / event / quests ---------------- */
export function resultsLive(s, live) {
  if (!live) return null;
  const ps = live.pass, tierPct = (xp) => (Math.min(L.PASS.tiers * L.PASS.xpPer, xp) % L.PASS.xpPer) / L.PASS.xpPer * 100;
  const passBar = el('div', { class: 'xp-bar' }, [el('i', { style: { width: (ps.tier >= L.PASS.tiers ? 100 : tierPct(ps.xpBefore)) + '%' } })]);
  if (ps.tier < L.PASS.tiers) requestAnimationFrame(() => setTimeout(() => { const f = passBar.firstChild; if (f) f.style.width = (ps.tier > ps.tierBefore ? 100 : tierPct(ps.xp)) + '%'; if (ps.tier > ps.tierBefore) setTimeout(() => { f.style.transition = 'none'; f.style.width = '0%'; requestAnimationFrame(() => { f.style.transition = ''; f.style.width = tierPct(ps.xp) + '%'; }); }, 650); }, 250));
  return el('div', { class: 'res-live', id: 'res-live' }, [
    el('div', { class: 'rl-row' }, [icon('ticket', 1), el('span', {}, `PASS TIER ${ps.tier}` + (ps.tier > ps.tierBefore ? ' ▲' : '')), passBar, el('small', {}, `+${ps.gain} XP`)]),
    el('div', { class: 'rl-row' }, [
      el('span', { class: 'rl-streak' + (live.streak.extended ? ' up' : '') }, [icon('flame', 1), `STREAK ${live.streak.n}` + (live.streak.extended ? ' (+1)' : '')]),
      el('span', { class: 'rl-ev' }, `${LO.currentEvent().name}: +${live.event.gain} PTS`),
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
    el('div', { class: 'sb-rw' }, rewardChips(s, L.STREAK_MILESTONES.find((x) => x.n === m.n) || {})),
    el('small', {}, 'TAP TO CONTINUE'),
  ]);
  document.body.appendChild(node);
  sfx('jackpot');
  setTimeout(() => node.remove(), 4200);
}
