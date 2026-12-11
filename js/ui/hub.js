// The hub (after PLAY): top bar (rank, gold, nuggets, horses, streak) + side tabs.
// TRAIL (ride out / continue, bounty select, Saloon till, event, quests), GEAR
// (paper doll, saddlebag), UPGRADES (+ Legend), CRATES, PASS, SHOP. Red dots on
// tabs with something to claim. Also the Unique Codex screen.
import { el } from './dom.js';
import { screen, confirmBox } from './screens.js';
import { sfx } from '../engine/audio.js';
import { BOSSES, BIOME_NAMES, biomeFor, bossFor, bountyReward, bountyScale } from '../data/enemies.js';
import { computeStats } from '../data/perks.js';
import { SLOTS, SLOT_NAMES, UNIQUES } from '../data/loot.js';
import { RARITY } from '../data/rarity.js';
import * as Gear from '../meta/gear.js';
import { tile, emptyTile, detail, cowboyCanvas, iconCanvas, silhouetteCanvas, RCOL } from './gearui.js';
import { scrapValue } from '../data/loot.js';
import * as Eco from '../meta/economy.js';
import { rankXpNeeded } from '../data/economy.js';
import { upgradesTab, cratesTab, walletBar, tickHubTimers, fmtGold } from './ecoui.js';
import { icon, horseIcon } from './icons.js';
import * as LO from '../meta/liveops.js';
import { dayNum } from '../data/liveops.js';
import { trailLive, passTab, shopTab, streakChip, openStreakInfo, openCalendar, updateBadge, fmtLong } from './liveui.js';
import { fmtTime } from './ecoui.js';

let app = null;
let tab = 'trail';
let sel = null;          // {from:'bag', id} | {from:'eq', slot}
let sortBy = 'rarity';   // rarity | slot
let pickB = null;        // bounty chosen on the Trail tab (null = newest)
let timerIv = 0;
let lastDay = null;      // day the hub last rolled over (midnight check)
let calShownDay = null;  // the calendar pops up once a day

export function initHub(a) { app = a; }

const TABS = [
  ['trail', 'TRAIL'], ['gear', 'GEAR'], ['upgrades', 'UPGRADES'], ['crates', 'CRATES'], ['pass', 'PASS'], ['shop', 'SHOP'],
];

export function openHub(which) {
  if (which) tab = which;
  document.getElementById('hub')?.remove();
  const node = el('div', { class: 'screen hub', id: 'hub' });
  document.body.appendChild(node);
  LO.rollover(app.save); lastDay = dayNum(Date.now());
  renderHub();
  clearInterval(timerIv);
  timerIv = setInterval(() => { if (!document.getElementById('hub')) { clearInterval(timerIv); return; } if (tickHubTimers(app) || tickLive()) renderHub(); }, 1000);
  maybeCalendar();
  return node;
}
export function closeHub() { clearInterval(timerIv); document.getElementById('hub')?.remove(); }
export function refreshHub() { if (document.getElementById('hub')) renderHub(); }

/** Pop the daily calendar once a day when there's a reward waiting. */
function maybeCalendar() {
  // wait a beat: the hub is also opened for a moment on the way into a new run
  setTimeout(() => { if (document.getElementById('hub') && !document.body.classList.contains('in-run')) showCalendarIfDue(); }, 120);
}
function showCalendarIfDue() {
  const s = app.save, today = dayNum(Date.now());
  if (calShownDay === today || !s.tutorial.firstRunDone || !LO.loginStatus(s).canClaim || document.querySelector('.modal-back')) return;
  calShownDay = today;
  openCalendar(app, renderHub);
}
/** Every second: midnight rollover, offer/gift timers, countdown labels. Returns true to re-render. */
function tickLive() {
  const s = app.save, now = Date.now(), today = dayNum(now);
  if (today !== lastDay) { lastDay = today; LO.rollover(s, now); app.persist(); maybeCalendar(); return true; }
  if (s.shop.slot !== LO.offerSlot(now)) { LO.ensureShop(s, now); return true; }
  const set = (id, t) => { const e = document.getElementById(id); if (e) e.textContent = t; };
  set('ev-timer', 'ENDS IN ' + fmtLong(LO.eventEndsIn(now)));
  set('q-timer', 'NEW IN ' + fmtLong(LO.questsResetIn(now)));
  set('pass-timer', 'ENDS IN ' + fmtLong(LO.seasonEndsIn(now)));
  const o = document.getElementById('offer-timer'); if (o) o.textContent = 'NEW OFFER IN ' + fmtTime((s.shop.slot + 1) * 6 * 3600e3 - now);
  const g = document.getElementById('gift-timer'); if (g) { const left = LO.giftIn(s, now); if (!left) return true; g.textContent = fmtTime(left); }
  return false;
}

function renderHub() {
  const node = document.getElementById('hub'); if (!node) return;
  const s = app.save;
  const newN = Gear.newCount(s), C = LO.claimables(s);
  updateBadge(s);
  const dots = { gear: newN, trail: C.trail, pass: C.pass, shop: C.shop };
  node.replaceChildren(el('div', { class: 'hub-shell' }, [
    el('div', { class: 'hub-top' }, [
      el('div', { class: 'hub-rank', id: 'hub-rank' }, [icon('badge', 2), el('div', {}, [
        el('div', { class: 'hr-t' }, `SHERIFF RANK ${s.profile.rank}`),
        el('div', { class: 'xp-bar hr-bar' }, [el('i', { style: { width: Math.min(100, s.profile.rankXp / rankXpNeeded(s.profile.rank) * 100) + '%' } })]),
      ])]),
      walletBar(app),
      streakChip(app, () => { sfx('click'); openStreakInfo(app); }),
      el('button', { class: 'px-btn small-btn', id: 'hub-menu', onClick: () => { sfx('back'); closeHub(); app.toTitle(); } }, 'MENU'),
    ]),
    el('div', { class: 'hub-main' }, [
      el('nav', { class: 'hub-tabs' }, TABS.map(([id, label, locked]) => el('button', {
        class: 'hub-tab' + (tab === id ? ' on' : '') + (locked ? ' locked' : ''), id: 'hub-tab-' + id,
        onClick: () => { if (locked) { sfx('deny'); return; } sfx('click'); tab = id; sel = null; renderHub(); },
      }, [el('span', {}, label), locked ? el('small', {}, 'SOON') : null, dots[id] ? el('i', { class: 'tab-dot', id: 'dot-' + id }, String(dots[id])) : null]))),
      el('div', { class: 'px-panel hub-content', id: 'hub-content' }, tab === 'gear' ? gearTab() : tab === 'upgrades' ? upgradesTab(app, renderHub) : tab === 'crates' ? cratesTab(app, renderHub) : tab === 'pass' ? passTab(app, renderHub) : tab === 'shop' ? shopTab(app, renderHub) : trailTab()),
    ]),
  ]));
}

/* ---------------- TRAIL ---------------- */
function trailTab() {
  const s = app.save, top = s.progress.bounty, run = s.run;
  if (pickB == null || pickB > top) pickB = top;
  const B = run ? run.B : pickB, sc = bountyScale(B);
  const boss = BOSSES[bossFor(B)];
  const pick = (d) => { sfx('click'); pickB = Math.max(1, Math.min(top, pickB + d)); renderHub(); };
  const sal = Eco.saloonAccrued(s), cap = Eco.saloonCap(s);
  const left = el('div', { class: 'trail-card' }, [
    el('div', { class: 'tc-brow' }, [
      !run && top > 1 ? el('button', { class: 'px-btn small-btn b-arrow', id: 'b-prev', disabled: pickB <= 1 || null, onClick: () => pick(-1) }, '<') : null,
      el('div', { class: 'tc-b' }, `BOUNTY ${B}`),
      !run && top > 1 ? el('button', { class: 'px-btn small-btn b-arrow', id: 'b-next', disabled: pickB >= top || null, onClick: () => pick(1) }, '>') : null,
      !run && pickB < top ? el('span', { class: 'tc-replay' }, 'REPLAY') : null,
    ]),
    el('div', { class: 'tc-biome' }, BIOME_NAMES[biomeFor(B)] + (sc.mostWanted ? ' · MOST WANTED' : '')),
    el('div', { class: 'tc-wanted' }, [el('span', {}, 'WANTED'), el('b', {}, boss.name)]),
    el('div', { class: 'tc-reward' }, `REWARD $${bountyReward(B)}` + (sc.mostWanted && !run ? ' · 2X LOOT FROM THE BOSS' : '')),
    run ? el('div', { class: 'run-info', id: 'run-info' }, [
      el('span', {}, `RUN SAVED: STAGE ${run.index + 1}/5 · $${run.build.gold} · ${(run.build.loot || []).length} ITEMS`),
    ]) : null,
    el('div', { class: 'tc-btns' }, [
      el('button', { class: 'px-btn primary big play', id: 'btn-ride', onClick: () => { sfx('click'); app.rideOut({ resume: !!app.save.run, bounty: pickB }); } }, run ? 'CONTINUE' : 'RIDE OUT'),
      run ? el('button', { class: 'px-btn small-btn danger', id: 'btn-abandon', onClick: () => app.abandonSaved().then(() => renderHub()) }, 'ABANDON')
        : el('span', { class: 'ride-cost' + (s.horses.n ? '' : ' empty') }, [horseIcon(2), ' -1']),
    ]),
    el('div', { class: 'saloon-till' }, [icon('mug', 2), el('div', { class: 'st-col' }, [
      el('div', {}, ['SALOON TILL ', el('b', { id: 'saloon-amt' }, '$' + fmtGold(sal)), ` / $${fmtGold(cap)}`]),
      el('small', {}, `$${fmtGold(Eco.saloonRate(s))}/HR · HOLDS ${Eco.saloonCapHours(s)}H`),
    ]), el('button', { class: 'px-btn small-btn' + (sal >= 1 ? ' primary' : ''), id: 'saloon-collect', onClick: () => {
      const g = Eco.collectSaloon(s); if (!g) { sfx('deny'); return; }
      sfx('jackpot'); app.persist(); renderHub();
    } }, 'COLLECT')]),
  ]);
  const right = trailLive(app, renderHub, { openCodex });
  return el('div', { class: 'trail-tab' }, [left, right]);
}

function dpsOf(S) {
  const per = S.damage * S.dmgMult * S.pellets * (1 + S.crit * (S.critMult - 1));
  return Math.round(per * S.cylinder / (S.cylinder * S.interval + S.reload));
}
function statKV(S) {
  return [
    el('span', {}, 'DPS'), el('b', { id: 'stat-dps' }, String(dpsOf(S))),
    el('span', {}, 'Max HP'), el('b', { id: 'stat-hp' }, String(S.maxHp)),
    el('span', {}, 'Crit'), el('b', {}, Math.round(S.crit * 100) + '%'),
    el('span', {}, 'Speed'), el('b', {}, Math.round(S.speed / 74 * 100) + '%'),
    el('span', {}, 'Luck'), el('b', {}, String(Math.round(S.luck * 10) / 10)),
    el('span', {}, 'Gold'), el('b', {}, '+' + Math.round((S.goldMult - 1) * 100) + '%'),
  ];
}

/* ---------------- GEAR ---------------- */
function sortedBag(s) {
  const order = (it) => SLOTS.indexOf(it.slot);
  return s.gear.bag.slice().sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0) || (sortBy === 'slot'
    ? order(a) - order(b) || b.rarity - a.rarity || b.ilvl - a.ilvl
    : b.rarity - a.rarity || (b.uniq ? 1 : 0) - (a.uniq ? 1 : 0) || order(a) - order(b) || b.ilvl - a.ilvl));
}

function gearTab() {
  const s = app.save, locked = !!s.run, eq = s.gear.equipped;
  const S = computeStats([], eq, Eco.metaStats(s));
  // paper doll
  const slotTile = (slot) => eq[slot]
    ? tile(eq[slot], { id: 'eq-' + slot, selected: sel && sel.from === 'eq' && sel.slot === slot, onClick: () => { sfx('click'); sel = { from: 'eq', slot }; renderHub(); } })
    : emptyTile(slot, { id: 'eq-' + slot, onClick: () => { sfx('click'); sel = { from: 'eq', slot }; renderHub(); } });
  const doll = el('div', { class: 'doll' }, [
    el('div', { class: 'doll-col' }, ['hat', 'duster', 'boots'].map((k) => el('div', { class: 'doll-slot' }, [slotTile(k)]))),
    el('div', { class: 'doll-fig' }, [cowboyCanvas(eq, 4)]),
    el('div', { class: 'doll-col' }, ['gun', 'charm'].map((k) => el('div', { class: 'doll-slot' }, [slotTile(k)]))),
  ]);
  const left = el('div', { class: 'gear-left' }, [doll, el('div', { class: 'kv small-kv' }, statKV(S))]);

  // saddlebag grid
  const bag = sortedBag(s);
  const cells = [];
  for (const it of bag) cells.push(tile(it, { id: 'bag-' + it.id, selected: sel && sel.from === 'bag' && sel.id === it.id, small: true, onClick: () => {
    sfx('click'); sel = { from: 'bag', id: it.id };
    if (it.isNew) { Gear.markSeen(s, it.id); app.persist(); }
    renderHub();
  } }));
  for (let i = bag.length; i < s.gear.cap; i++) cells.push(el('div', { class: 'item-tile blank small' }));
  const mid = el('div', { class: 'gear-mid' }, [
    el('div', { class: 'bag-head' }, [
      el('b', { id: 'bag-count' }, `SADDLEBAG ${bag.length}/${s.gear.cap}`),
      el('button', { class: 'px-btn small-btn', id: 'bag-sort', onClick: () => { sfx('click'); sortBy = sortBy === 'rarity' ? 'slot' : 'rarity'; renderHub(); } }, 'SORT: ' + sortBy.toUpperCase()),
    ]),
    el('div', { class: 'bag-cells', id: 'bag-cells' }, cells),
    el('div', { class: 'bag-foot' }, [el('span', {}, 'SCRAP ALL BELOW'), ...[1, 2, 3].map((r) => {
      const b = el('button', { class: 'px-btn small-btn rar-btn', id: 'scrap-below-' + r, disabled: locked || null, onClick: () => scrapBelow(r) }, RARITY[r]);
      b.style.setProperty('--rc', RCOL(r));
      return b;
    })]),
  ]);

  // detail
  let right;
  const cur = sel && (sel.from === 'eq' ? eq[sel.slot] : s.gear.bag.find((x) => x.id === sel.id));
  if (!cur) {
    right = el('div', { class: 'gear-right empty' }, [el('div', { class: 'muted' }, sel && sel.from === 'eq' ? `No ${SLOT_NAMES[sel.slot].toLowerCase()} equipped. Find one on the trail.` : 'Tap an item to see its stats and compare it with what you wear.'),
      locked ? el('div', { class: 'det-note' }, 'RUN IN PROGRESS: finish or abandon it to change gear.') : null]);
  } else if (sel.from === 'eq') {
    right = el('div', { class: 'gear-right' }, [detail(cur, undefined, {
      note: locked ? 'RUN IN PROGRESS: gear is locked.' : null,
      actions: [favBtn(cur)].concat(cur.slot !== 'gun' ? [el('button', { class: 'px-btn small-btn', id: 'gear-unequip', disabled: locked || s.gear.bag.length >= s.gear.cap || null, onClick: () => {
        if (Gear.unequip(s, cur.slot)) { sfx('equip'); app.persist(); sel = null; renderHub(); } else sfx('deny');
      } }, 'TAKE OFF')] : []),
    })]);
  } else {
    right = el('div', { class: 'gear-right' }, [detail(cur, eq[cur.slot] || null, {
      note: locked ? 'RUN IN PROGRESS: gear is locked.' : cur.fav ? 'FAVORITE: safe from scrapping. Un-star it to scrap.' : null,
      actions: [
        favBtn(cur),
        el('button', { class: 'px-btn primary', id: 'gear-equip', disabled: locked || null, onClick: () => { if (Gear.equip(s, cur.id)) { sfx('equip'); app.persist(); sel = { from: 'eq', slot: cur.slot }; renderHub(); } } }, 'EQUIP'),
        el('button', { class: 'px-btn small-btn danger', id: 'gear-scrap', disabled: locked || cur.fav || null, onClick: () => scrapOne(cur) }, `SCRAP $${scrapValue(cur)}`),
      ],
    })]);
  }
  return el('div', { class: 'gear-tab' }, [left, mid, right]);
}

/** Star toggle: favorites sort first and are never scrapped (one by one, scrap-all, or a full bag). */
function favBtn(it) {
  return el('button', { class: 'px-btn small-btn fav-btn' + (it.fav ? ' on' : ''), id: 'gear-fav', 'aria-pressed': it.fav ? 'true' : 'false', onClick: () => {
    const on = Gear.toggleFav(app.save, it.id); sfx(on ? 'equip' : 'click'); app.persist(); renderHub();
  } }, [el('i', { class: 'fav-star' }), it.fav ? 'FAVORITED' : 'FAVORITE']);
}

async function scrapOne(it) {
  if (it.fav) { sfx('deny'); return; }
  const s = app.save;
  if (it.rarity >= 3 || it.uniq) {
    const ok = await confirmBox({ id: 'scrap-confirm', title: 'SCRAP IT?', text: `${it.uniq ? 'A Unique! ' : ''}Scrap for $${scrapValue(it)}?`, ok: 'SCRAP', danger: true });
    if (!ok) return;
  }
  const g = Gear.scrap(s, it.id);
  if (g) { sfx('scrap'); app.persist(); sel = null; renderHub(); }
}
async function scrapBelow(r) {
  const s = app.save, pv = Gear.scrapBelowPreview(s, r);
  if (!pv.n) { sfx('deny'); return; }
  const ok = await confirmBox({ id: 'scrapall-confirm', title: 'SCRAP ALL?', text: `Scrap ${pv.n} item${pv.n === 1 ? '' : 's'} below ${RARITY[r]} for $${pv.gold}? Uniques, favorites and equipped gear are kept.`, ok: 'SCRAP', danger: true });
  if (!ok) return;
  Gear.scrapBelow(s, r);
  sfx('scrap'); app.persist(); sel = null; renderHub();
}

/* ---------------- CODEX ---------------- */
export function openCodex() {
  const s = app.save;
  const cards = UNIQUES.map((U) => {
    const found = !!s.codex.found[U.id];
    const it = { slot: U.slot, base: U.base, rarity: U.rarity, uniq: U.id, affixes: [], ilvl: 1 };
    const c = el('div', { class: 'codex-card' + (found ? ' found' : ''), id: 'codex-' + U.id }, [
      found ? iconCanvas(it, 3) : silhouetteCanvas(it, 3),
      el('div', { class: 'cx-name', style: found ? { color: RCOL(U.rarity) } : {} }, found ? U.name : '???'),
      el('div', { class: 'cx-sub' }, `${RARITY[U.rarity]} ${SLOT_NAMES[U.slot]}`),
      el('div', { class: 'cx-text' }, found ? U.text : 'Not found yet'),
    ]);
    c.style.setProperty('--rc', RCOL(U.rarity));
    return c;
  });
  return screen('codex', `CODEX · UNIQUES ${Gear.codexCount(s)}/${UNIQUES.length}`, el('div', { class: 'codex-grid' }, cards));
}

