// The hub (after PLAY) is the world map: Town at the bottom, 36 stops above it.
// Tap a stop and the rider gallops there, then its card opens (RIDE OUT /
// RIDE AGAIN). Town is the walk-in Saloon: trunk = Gear, bar = Saloon till,
// cards = Crates, trader = Shop, wanted board = Upgrades. QUESTS and PASS sit
// on the map. Each spot opens a panel on top. Also the Unique Codex screen.
import { showTip } from './tips.js';
import { showLoading } from './loading.js';
import { el, toast } from './dom.js';
import { screen, confirmBox } from './screens.js';
import { sfx } from '../engine/audio.js';
import { stopInfo, BOSSES2, FOES } from '../data/foes.js';
import { FOE_ART, BOSS_ART } from '../data/foeart.js';
import { STOP_COUNT, stopReward, stopNuggets, LEGEND_STARS } from '../data/map.js';
import { computeStats } from '../data/perks.js';
import { SLOTS, SLOT_NAMES, UNIQUES } from '../data/loot.js';
import { RARITY } from '../data/rarity.js';
import * as Gear from '../meta/gear.js';
import { tile, emptyTile, detail, cowboyCanvas, iconCanvas, silhouetteCanvas, RCOL } from './gearui.js';
import { scrapValue } from '../data/loot.js';
import * as Eco from '../meta/economy.js';
import { rankXpNeeded } from '../data/economy.js';
import { upgradesTab, cratesTab, walletBar, tickHubTimers, fmtGold } from './ecoui.js';
import { icon, nuggetIcon, starIcon } from './icons.js';
import * as LO from '../meta/liveops.js';
import { dayNum } from '../data/liveops.js';
import { trailLive, passTab, shopTab, streakChip, openStreakInfo, updateBadge, fmtLong } from './liveui.js';
import { fmtTime } from './ecoui.js';
import { MapScene } from './mapscene.js';
import { TownScene } from './townscene.js';
import { buildSprite } from '../engine/pixel.js';
import { ART } from '../data/art.js';
import { ctx2d } from '../engine/pixel.js';

let app = null;
let mode = 'map';        // map | town
let panel = null;        // open panel id (gear, upgrades, crates, shop, pass, quests, till) or null
let card = null;         // stop whose card is open
let mapScene = null, townScene = null;
let sel = null;          // {from:'bag', id} | {from:'eq', slot}
let sortBy = 'rarity';   // rarity | slot
let timerIv = 0;
let lastDay = null;      // day the hub last rolled over (midnight check)

export function initHub(a) { app = a; app.legendFlow = legendFlow; }

export const PANELS = { gear: 'GEAR', upgrades: 'UPGRADES', crates: 'CRATES', shop: 'SHOP', pass: 'TRAIL PASS', quests: 'QUESTS', till: 'SALOON TILL' };
const STATION_PANEL = { bag: 'gear', bar: 'till', table: 'crates', trader: 'shop', board: 'upgrades' };

/**
 * Open the hub. which: 'map' (default), 'town', or a panel id (opens over the map).
 * o.at = stop the rider stands on; o.unlocked = a newly unlocked stop (the rider rides there).
 */
export function openHub(which = 'map', o = {}) {
  if (which === 'trail') which = 'map';
  document.getElementById('hub')?.remove();
  document.getElementById('hub-panel')?.remove();
  const node = el('div', { class: 'screen hub hub-scene', id: 'hub' });
  document.body.appendChild(node);
  const s = app.save;
  LO.rollover(s); lastDay = dayNum(Date.now());
  panel = null; card = null;
  if (o.at != null) s.progress.at = o.at;
  if (s.run && which !== 'town') s.progress.at = s.run.B;
  if (which === 'town') enterTown(); else enterMap();
  if (PANELS[which]) openPanel(which);
  else if (which === 'map' && !o.unlocked) showStop(s.progress.at >= 1 ? s.progress.at : s.progress.won ? STOP_COUNT : s.progress.bounty);
  if (o.unlocked) { toast(`STOP ${o.unlocked} UNLOCKED`); setTimeout(() => { if (mode === 'map' && mapScene && !panel) tapStop(o.unlocked); }, 500); }
  clearInterval(timerIv);
  timerIv = setInterval(() => { if (!document.getElementById('hub')) { clearInterval(timerIv); return; } if (tickHubTimers(app) || tickLive()) renderHub(); }, 1000);
  return node;
}
export function closeHub() {
  clearInterval(timerIv);
  document.getElementById('hub')?.remove(); document.getElementById('hub-panel')?.remove();
  panel = null; card = null;
  if (mapScene) mapScene.detach();
  mapScene = null; townScene = null;
  app.setScene(null);
}
export function refreshHub() { if (document.getElementById('hub')) renderHub(); }
/** Tests / debug. */
export const hubState = () => ({ mode, panel, card, riding: !!(mapScene && mapScene.riding), at: mapScene ? mapScene.at : null, map: mapScene, town: townScene });

function enterMap() {
  mode = 'map'; townScene = null;
  const s = app.save;
  mapScene = new MapScene({ getSave: () => app.save, at: s.progress.at ?? Math.max(0, s.progress.bounty - 1), onTap: tapStop, onArrive: arrive, toGame: app.toGame });
  app.setScene(mapScene);
  app.music('title');
  renderHub();
  showTip('hub-map');
}
function enterTown() {
  if (mapScene) mapScene.detach();
  mode = 'town'; mapScene = null; card = null;
  app.save.progress.at = 0;
  townScene = new TownScene({ getSave: () => app.save, settings: app.save.settings, open: station, dot: townDot });
  app.setScene(townScene);
  app.music('saloon');
  renderHub();
  showTip('hub-town');
}

/** Red dots: something to claim / look at. */
function dots() {
  const s = app.save, C = LO.claimables(s);
  return { gear: Gear.newCount(s), shop: C.shop, pass: C.pass, quests: C.trail, till: Eco.saloonFullIn(s) <= 0 ? 1 : 0 };
}
function townDot(id) { const d = dots(); return id === 'bag' ? d.gear : id === 'trader' ? d.shop : id === 'bar' ? d.till : 0; }

/* ---------------- map ---------------- */
function tapStop(i) {
  const s = app.save, sc = mapScene; if (!sc || panel) return;
  const top = s.progress.won ? STOP_COUNT : s.progress.bounty;
  if (i > top) { sfx('deny'); toast(`BEAT STOP ${top} FIRST`); return; }
  sfx('click');
  card = null; sc.st.sel = i; renderHub();
  sc.rideTo(i);
}
/** Stand on stop i and show its card now (no ride). */
export function showStop(i) {
  if (!document.getElementById('hub')) return;
  if (mode !== 'map' || !mapScene) { closePanelQuiet(); enterMap(); }
  mapScene.jump(i); arrive(i);
}
function closePanelQuiet() { panel = null; document.getElementById('hub-panel')?.remove(); }
function arrive(i) {
  app.save.progress.at = i; app.persist();
  if (i === 0) { enterTown(); return; }
  card = i; if (mapScene) mapScene.st.sel = i;
  renderHub();
}

function portrait(i) {
  const info = stopInfo(i), cv = document.createElement('canvas');
  const P = info.boss ? BOSS_ART[info.area.boss][0] : FOE_ART[info.area.normal];
  const spr = buildSprite((P.sets.idle || P.sets.walk)[0], ART, { key: 'card-' + (info.boss ? info.area.boss : info.area.normal), mats: P.mats });
  cv.width = spr.w; cv.height = spr.h; ctx2d(cv).drawImage(spr.c, 0, 0);
  const k = spr.w > 30 || spr.h > 30 ? 1 : 2;
  cv.style.width = spr.w * k + 'px'; cv.style.height = spr.h * k + 'px';
  cv.className = 'px-canvas';
  return cv;
}

function stopCard(i) {
  const s = app.save, info = stopInfo(i), run = s.run;
  const beaten = i < s.progress.bounty || (i === STOP_COUNT && s.progress.won);
  const boss = info.boss ? BOSSES2[info.area.boss] : null;
  const side = mapScene && mapScene.screenX(i) < (mapScene.w / 2) ? 'r' : 'l';
  const reward = stopReward(i), nug = stopNuggets(i);
  const what = info.boss ? el('div', { class: 'tc-wanted' }, [el('span', {}, 'WANTED'), el('b', {}, boss.name)])
    : el('div', { class: 'tc-wanted' }, [el('b', {}, info.k === 5 ? '3 FIGHTS + ELITES' : '3 FIGHTS + SALOON')]);
  const foes = [info.area.normal, info.k >= 2 || info.boss ? info.area.quick : null, info.k >= 3 || info.boss ? info.area.slow : null].filter(Boolean).map((id) => FOES[id].name);
  let btns;
  if (run && run.B === i) {
    btns = [el('button', { class: 'px-btn primary big play', id: 'btn-ride', onClick: () => { sfx('click'); app.rideOut({ resume: true, loading: true }); } }, 'CONTINUE'),
      el('button', { class: 'px-btn small-btn danger', id: 'btn-abandon', onClick: () => app.abandonSaved().then(() => renderHub()) }, 'ABANDON')];
  } else if (run) {
    btns = [el('button', { class: 'px-btn primary', id: 'btn-ride', onClick: () => { sfx('click'); app.rideOut({ resume: true, loading: true }); } }, `CONTINUE STOP ${run.B}`),
      el('button', { class: 'px-btn small-btn danger', id: 'btn-abandon', onClick: () => app.abandonSaved().then(() => renderHub()) }, 'ABANDON')];
  } else {
    btns = [el('button', { class: 'px-btn primary big play', id: 'btn-ride', onClick: () => { sfx('click'); app.rideOut({ bounty: i, loading: true }); } }, beaten ? 'RIDE AGAIN' : 'RIDE OUT')];
  }
  const legend = i === STOP_COUNT && s.progress.won && !run
    ? el('button', { class: 'px-btn danger', id: 'btn-legend-map', onClick: () => legendFlow() }, [`RIDE INTO LEGEND · ${LEGEND_STARS} `, starIcon(1)]) : null;
  return el('div', { class: 'px-panel wm-card ' + side, id: 'wm-card' }, [
    el('button', { class: 'wm-x', id: 'wm-card-x', onClick: () => { sfx('back'); card = null; if (mapScene) mapScene.st.sel = null; renderHub(); } }, 'X'),
    el('div', { class: 'wm-area' }, info.area.name),
    el('div', { class: 'wm-row' }, [el('div', { class: 'wm-boss' }, [portrait(i)]), el('div', { class: 'wm-info' }, [
      el('div', { class: 'tc-biome' }, info.boss ? (i === STOP_COUNT ? 'FINAL SHOWDOWN' : 'AREA BOSS') : `STOP ${i} · BOUNTY ${info.k} OF 5`),
      what,
      el('div', { class: 'wm-lv' }, [`ENEMY LV ${i} · GEAR LV ${i}`, el('br'), foes.join(' · ')]),
      el('div', { class: 'tc-reward', id: 'wm-reward' }, beaten ? 'BEATEN · REPLAY FOR LOOT' : [`REWARD $${fmtGold(reward)}`, nug ? [' + ' + nug + ' ', nuggetIcon(1)] : null].flat()),
    ])]),
    run ? el('div', { class: 'run-info', id: 'run-info' }, `RUN SAVED: STOP ${run.B} · STAGE ${run.index + 1} · $${run.build.gold}`) : null,
    el('div', { class: 'tc-btns' }, [...btns, legend]),
  ]);
}

async function legendFlow() {
  const s = app.save, pv = Eco.legendPreview(s);
  const ok = await confirmBox({ id: 'legend-confirm', title: 'RIDE INTO LEGEND?', text: `You get ${pv.stars} Legend Stars. The map, ${pv.items} items, $${fmtGold(pv.gold)}, ${pv.nuggets} nuggets and ${pv.upgrades} upgrade levels reset.`, ok: 'RIDE', danger: true });
  if (!ok) return;
  const ok2 = await confirmBox({ id: 'legend-confirm2', title: 'SURE, PARTNER?', text: 'No take-backs. Back to stop 1 with a Common Revolver.', ok: 'INTO LEGEND', danger: true });
  if (!ok2) return;
  const r = Eco.rideIntoLegend(s);
  if (!r.ok) { sfx('deny'); return; }
  s.progress.at = 0;
  app.persist();
  showLoading({ kind: 'menu' }, () => { sfx('jackpot'); openHub('map'); toast(`+${r.stars} LEGEND STARS`); });
}

/* ---------------- town ---------------- */
function station(id) {
  if (id === 'door') { sfx('click'); enterMap(); return; }
  const p = STATION_PANEL[id]; if (p) openPanel(p);
}

/* ---------------- panels ---------------- */
export function openPanel(id) {
  if (!PANELS[id]) return;
  panel = id; sel = null;
  if (townScene) { townScene.overlay = true; }
  app.inputOff();
  renderPanel();
  showTip('hub-' + id);
}
function closePanel() {
  sfx('back');
  panel = null; sel = null;
  document.getElementById('hub-panel')?.remove();
  if (townScene) { townScene.overlay = null; townScene.dress(); app.inputOn(); }
  if (mapScene) mapScene.sync();
  renderHub();
}
function panelBody(id) {
  if (id === 'gear') return gearTab();
  if (id === 'upgrades') return upgradesTab(app, renderHub);
  if (id === 'crates') return cratesTab(app, renderHub);
  if (id === 'shop') return shopTab(app, renderHub);
  if (id === 'pass') return passTab(app, renderHub);
  if (id === 'quests') return el('div', { class: 'quests-tab' }, [trailLive(app, renderHub, { openCodex })]);
  if (id === 'till') return tillTab();
  return null;
}
function renderPanel() {
  if (!panel) return;
  let node = document.getElementById('hub-panel');
  const scroll = node ? (node.querySelector('#hub-content') || {}).scrollTop || 0 : 0;
  if (!node) { node = el('div', { class: 'screen hub-panel', id: 'hub-panel' }); document.body.appendChild(node); }
  node.replaceChildren(el('div', { class: 'hp-shell' }, [
    el('div', { class: 'hp-head' }, [
      el('div', { class: 'px-title hp-title', id: 'panel-title' }, PANELS[panel]),
      walletBar(app),
      el('button', { class: 'px-btn', id: 'panel-close', onClick: closePanel }, 'BACK'),
    ]),
    el('div', { class: 'px-panel hub-content', id: 'hub-content' }, panelBody(panel)),
  ]));
  const c = node.querySelector('#hub-content'); if (c) c.scrollTop = scroll;
}

function tillTab() {
  const s = app.save, sal = Eco.saloonAccrued(s), cap = Eco.saloonCap(s);
  return el('div', { class: 'till-tab' }, [
    el('div', { class: 'saloon-till big-till' }, [icon('mug', 4), el('div', { class: 'st-col' }, [
      el('div', {}, ['SALOON TILL ', el('b', { id: 'saloon-amt' }, '$' + fmtGold(sal)), ` / $${fmtGold(cap)}`]),
      el('small', {}, `$${fmtGold(Eco.saloonRate(s))}/HR · HOLDS ${Eco.saloonCapHours(s)}H`),
      el('small', { class: 'muted' }, 'The Saloon pours drinks while you ride. Beat more stops for a bigger take; Bartender and Vault upgrades help too.'),
    ]), el('button', { class: 'px-btn' + (sal >= 1 ? ' primary' : ''), id: 'saloon-collect', onClick: () => {
      const g = Eco.collectSaloon(s); if (!g) { sfx('deny'); return; }
      sfx('jackpot'); toast('+$' + fmtGold(g)); app.persist(); renderHub();
    } }, 'COLLECT')]),
  ]);
}

/** Every second: midnight rollover, offer/gift timers, countdown labels. Returns true to re-render. */
function tickLive() {
  const s = app.save, now = Date.now(), today = dayNum(now);
  if (today !== lastDay) { lastDay = today; LO.rollover(s, now); app.persist(); return true; }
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
  const s = app.save, d = dots();
  updateBadge(s);
  if (mapScene) { mapScene.sync(); mapScene.st.townDot = !!(d.gear || d.shop || d.till); }
  const top = el('div', { class: 'hub-top' }, [
    el('div', { class: 'hub-rank', id: 'hub-rank' }, [icon('badge', 2), el('div', {}, [
      el('div', { class: 'hr-t' }, `SHERIFF RANK ${s.profile.rank}`),
      el('div', { class: 'xp-bar hr-bar' }, [el('i', { style: { width: Math.min(100, s.profile.rankXp / rankXpNeeded(s.profile.rank) * 100) + '%' } })]),
    ])]),
    walletBar(app),
    streakChip(app, () => { sfx('click'); openStreakInfo(app); }),
    el('button', { class: 'px-btn small-btn', id: 'hub-menu', onClick: () => { sfx('back'); closeHub(); app.toTitle(); } }, 'MENU'),
  ]);
  const dot = (n, id) => (n ? el('i', { class: 'tab-dot', id }, String(n)) : null);
  const bar = mode === 'map'
    ? el('div', { class: 'wm-bar' }, [
      el('button', { class: 'px-btn', id: 'wm-town', onClick: () => { if (panel) return; tapStop(0); } }, ['TOWN', dot(d.gear + d.shop + d.till, 'dot-town')]),
      el('button', { class: 'px-btn', id: 'wm-quests', onClick: () => { sfx('click'); openPanel('quests'); } }, ['QUESTS', dot(d.quests, 'dot-quests')]),
      el('button', { class: 'px-btn', id: 'wm-pass', onClick: () => { sfx('click'); openPanel('pass'); } }, ['PASS', dot(d.pass, 'dot-pass')]),
    ])
    : el('div', { class: 'wm-bar' }, [
      el('button', { class: 'px-btn', id: 'town-map', onClick: () => { sfx('click'); enterMap(); } }, 'MAP'),
    ]);
  const where = mode === 'map'
    ? el('div', { class: 'wm-where', id: 'wm-where' }, s.progress.won ? 'HOLLOW JACK IS DOWN · RIDE INTO LEGEND AT STOP 36' : `NEXT: STOP ${s.progress.bounty} · ${stopInfo(s.progress.bounty).area.name}`)
    : el('div', { class: 'wm-where', id: 'wm-where' }, 'DUSTY GULCH · WALK UP TO A SPOT');
  node.className = 'screen hub hub-scene hub-' + mode;
  node.replaceChildren(...[top, where, bar, mode === 'map' && card ? stopCard(card) : null].filter(Boolean));
  if (panel) renderPanel();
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

