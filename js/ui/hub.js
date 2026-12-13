// The hub (after PLAY) is the world map: Town at the bottom, 18 stops above it.
// Tap a stop and the rider gallops there, then its card opens (RIDE OUT /
// RIDE AGAIN). Tap the Town stop to walk Dusty Gulch's street: the gold mine,
// gear shop, blacksmith, casino and sheriff's office each open their panel; the quest board
// in the square holds the daily quests. REWARDS (daily login rewards) sits on the map. Also the Unique Codex screen.
import { showTip } from './tips.js';
import { showLoading } from './loading.js';
import { el, toast } from './dom.js';
import { screen, confirmBox } from './screens.js';
import { sfx } from '../engine/audio.js';
import { stopInfo, BOSSES2, FOES } from '../data/foes.js';
import { FOE_ART, BOSS_ART, BOSS_ANCHORS } from '../data/foeart.js';
import { STOP_COUNT, stopReward, LEGEND_STARS, wavesFor } from '../data/map.js';
import { computeStats } from '../data/perks.js';
import { SLOTS, SLOT_NAMES, UNIQUES, scrapValue, BOSS_GEAR, BOSS_RARITY, BOSS_COLOR } from '../data/loot.js';
import { RARITY } from '../data/rarity.js';
import * as Gear from '../meta/gear.js';
import { tile, emptyTile, detail, cowboyCanvas, iconCanvas, silhouetteCanvas, RCOL, ICOL } from './gearui.js';
import * as Eco from '../meta/economy.js';
import { legendTab, mineTab, walletBar, tickHubTimers, fmtGold, openHeatPicker } from './ecoui.js';
import { casinoTab, casinoLeave } from './casino.js';
import { smithTab } from './smith.js';
import { icon, starIcon } from './icons.js';
import * as LO from '../meta/liveops.js';
import { dayNum } from '../data/liveops.js';
import { rewardsTab, questsTab, streakChip, openStreakInfo, updateBadge, fmtLong } from './liveui.js';
import { MapScene } from './mapscene.js';
import { TownScene, BUILDINGS } from './town.js';
import { buildSprite, ctx2d } from '../engine/pixel.js';
import { ART } from '../data/art.js';

let app = null;
let mode = 'map';        // map | town
let panel = null;        // open panel id (gear, smith, legend, mine, casino, rewards) or null
let card = null;         // stop whose card is open
let mapScene = null, townScene = null;
let sel = null;          // {from:'bag', id} | {from:'eq', slot}
let sortBy = 'rarity';   // rarity | slot
let timerIv = 0;
let lastDay = null;      // day the hub last rolled over (midnight check)
let scrapMode = false;   // gear shop: trash-can multi-select
const scrapSel = new Set();
let dragging = false;    // a bag tile is being dragged toward the trash

export function initHub(a) { app = a; app.legendFlow = legendFlow; }

export const PANELS = { gear: 'GEAR SHOP', smith: 'BLACKSMITH', legend: "SHERIFF'S OFFICE", mine: 'GOLD MINE', casino: 'CASINO', rewards: 'REWARDS', quests: 'QUEST BOARD' };
const TOWN_PANELS = ['gear', 'smith', 'legend', 'mine', 'casino'];

/**
 * Open the hub. which: 'map' (default), 'town', or a panel id (opens over the map).
 * o.at = stop the rider stands on; o.unlocked = a newly unlocked stop (the rider rides there).
 */
export function openHub(which = 'map', o = {}) {
  if (which === 'trail') which = 'map';
  const inTown = TOWN_PANELS.includes(which); // building panels open inside their building
  document.getElementById('hub')?.remove();
  document.getElementById('hub-panel')?.remove();
  const node = el('div', { class: 'screen hub hub-scene', id: 'hub' });
  document.body.appendChild(node);
  const s = app.save;
  LO.rollover(s); lastDay = dayNum(Date.now());
  panel = null; card = null;
  if (o.at != null) s.progress.at = o.at;
  if (s.run && which !== 'town') s.progress.at = s.run.B;
  if (which === 'town' || inTown) enterTown(inTown ? BUILDING_OF[which] : null); else enterMap();
  if (PANELS[which]) openPanel(which);
  else if (which === 'map' && !o.unlocked) showStop(s.progress.at >= 1 ? s.progress.at : s.progress.won ? STOP_COUNT : s.progress.bounty);
  if (s.legend.heatPending && !document.getElementById('heat-pick')) setTimeout(() => { if (document.getElementById('hub') && app.save.legend.heatPending) openHeatPicker(app, () => renderHub()); }, 600);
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
const BUILDING_OF = { gear: 'gearshop', smith: 'smith', legend: 'sheriff', mine: 'mine', casino: 'casino' };
/** Walk the town; `inside` = start inside that building. */
function enterTown(inside = null) {
  if (mapScene) mapScene.detach();
  mode = 'town'; mapScene = null; card = null;
  app.save.progress.at = 0;
  townScene = new TownScene({ getSave: () => app.save, settings: app.save.settings, open: station, dot: townDot,
    toMap: () => { sfx('click'); enterMap(); }, onPlace: (pl) => { renderHub(); if (pl !== 'street') showTip('hub-' + pl); } });
  if (inside) townScene.go(inside);
  app.setScene(townScene);
  app.music('saloon');
  renderHub();
  showTip('hub-town');
}

/** Red dots: something to claim / look at. */
function dots() {
  const s = app.save, C = LO.claimables(s);
  return { gear: Gear.newCount(s), rewards: C.login, quests: C.quests, mine: Eco.mineFullIn(s) <= 0 ? 1 : 0 };
}
function townDot(id) { const d = dots(); return id === 'gearshop' || id === 'gear' ? d.gear : id === 'mine' ? d.mine : id === 'quests' ? d.quests : 0; }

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
  // big bosses: a 62px window around the head
  const B = 62, hd = info.boss && BOSS_ANCHORS[info.area.boss][0].head;
  const cw = Math.min(spr.w, B), ch = Math.min(spr.h, B);
  const sx = hd ? Math.max(0, Math.min(spr.w - cw, hd[0] + 1 - (cw >> 1))) : 0, sy = hd ? Math.max(0, Math.min(spr.h - ch, hd[1] + 1 - 14)) : 0;
  cv.width = cw; cv.height = ch; ctx2d(cv).drawImage(spr.c, sx, sy, cw, ch, 0, 0, cw, ch);
  const k = cw > 30 || ch > 30 ? 1 : 2;
  cv.style.width = cw * k + 'px'; cv.style.height = ch * k + 'px';
  cv.className = 'px-canvas';
  return cv;
}

function stopCard(i) {
  const s = app.save, info = stopInfo(i), run = s.run;
  const beaten = i < s.progress.bounty || (i === STOP_COUNT && s.progress.won);
  const boss = info.boss ? BOSSES2[info.area.boss] : null;
  const side = mapScene && mapScene.screenX(i) < (mapScene.w / 2) ? 'r' : 'l';
  const reward = stopReward(i);
  const kills = wavesFor(info.k, info.areaIndex).map((w) => w.kills).join('·');
  const what = info.boss ? el('div', { class: 'tc-wanted' }, [el('span', {}, 'WANTED'), el('b', {}, boss.name)])
    : el('div', { class: 'tc-wanted' }, [el('b', {}, '5 WAVES · FREE PERK EACH BREAK')]);
  const ab = info.k > 1 && (s.areaBuilds || {})[info.areaIndex];
  const build = info.k === 1 ? 'FRESH BUILD FOR THE AREA' : ab ? `YOUR BUILD: ${ab.perks.length} PERKS · LV ${ab.level}` : 'NO BUILD YET · STARTS FRESH';
  const foes = [build, ...(info.boss ? [] : [info.area.normal, info.area.quick, info.k >= 2 ? info.area.slow : null].filter(Boolean).map((id) => FOES[id].name))];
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
    ? el('button', { class: 'px-btn danger', id: 'btn-legend-map', onClick: () => legendFlow() }, [`RIDE INTO LEGEND · ${Eco.legendStars(s)} `, starIcon(1)]) : null;
  return el('div', { class: 'px-panel wm-card ' + side, id: 'wm-card' }, [
    el('button', { class: 'wm-x', id: 'wm-card-x', onClick: () => { sfx('back'); card = null; if (mapScene) mapScene.st.sel = null; renderHub(); } }, 'X'),
    el('div', { class: 'wm-area' }, info.area.name),
    el('div', { class: 'wm-row' }, [el('div', { class: 'wm-boss' }, [portrait(i)]), el('div', { class: 'wm-info' }, [
      el('div', { class: 'tc-biome' }, info.boss ? (i === STOP_COUNT ? `STOP ${i} · FINAL SHOWDOWN` : `STOP ${i} · AREA BOSS`) : `STOP ${i} · BOUNTY ${info.k} OF 2`),
      what,
      el('div', { class: 'wm-lv' }, [`ENEMY LV ${info.lvl} · GEAR LV ${info.lvl}`, el('br'), foes.join(' · '), info.boss ? null : el('br'), info.boss ? null : `ENEMIES PER WAVE ${kills}`]),
      el('div', { class: 'tc-reward', id: 'wm-reward' }, beaten ? 'BEATEN · REPLAY FOR LOOT + GOLD' : `REWARD $${fmtGold(reward)}`),
    ])]),
    run ? el('div', { class: 'run-info', id: 'run-info' }, `RUN SAVED: STOP ${run.B} · $${run.build.gold}`) : null,
    el('div', { class: 'tc-btns' }, [...btns, legend]),
  ]);
}

async function legendFlow() {
  const s = app.save, pv = Eco.legendPreview(s);
  const ok = await confirmBox({ id: 'legend-confirm', title: 'RIDE INTO LEGEND?', text: `You get ${pv.stars} Legend Stars. The map, ${pv.items} items, $${fmtGold(pv.gold)} and ${pv.upgrades} mine upgrade levels reset.`, ok: 'RIDE', danger: true });
  if (!ok) return;
  const ok2 = await confirmBox({ id: 'legend-confirm2', title: 'SURE, PARTNER?', text: 'No take-backs. Back to stop 1 with a Common Revolver. Then pick the heat for your next trip.', ok: 'INTO LEGEND', danger: true });
  if (!ok2) return;
  const r = Eco.rideIntoLegend(s);
  if (!r.ok) { sfx('deny'); return; }
  s.progress.at = 0;
  app.persist();
  showLoading({ kind: 'menu' }, () => { sfx('jackpot'); openHub('map'); toast(`+${r.stars} LEGEND STARS`); });
}

/* ---------------- town ---------------- */
function station(id) { if (PANELS[id]) openPanel(id); }

/* ---------------- panels ---------------- */
export function openPanel(id) {
  if (id === 'upgrades') id = 'legend'; // the old Sheriff's Office spot
  if (!PANELS[id]) return;
  // building panels live inside their building: walk in first when opened from elsewhere
  if (TOWN_PANELS.includes(id) && document.getElementById('hub') && (!townScene || townScene.place !== BUILDING_OF[id])) { closePanelQuiet(); enterTown(BUILDING_OF[id]); }
  if (id === 'quests' && document.getElementById('hub') && (!townScene || townScene.place !== 'street')) { closePanelQuiet(); enterTown(); townScene.p = { x: 627, y: 137 }; townScene.snapCam(); townScene.armed.quests = false; }
  panel = id; sel = null; scrapMode = false; scrapSel.clear();
  if (townScene) { townScene.overlay = true; }
  app.inputOff();
  renderPanel();
  showTip('hub-' + id);
}
function closePanel() {
  sfx('back');
  if (panel === 'casino') casinoLeave(app);
  panel = null; sel = null; scrapMode = false; scrapSel.clear();
  document.getElementById('hub-panel')?.remove();
  if (townScene) { townScene.overlay = null; townScene.dress(); app.inputOn(); }
  if (mapScene) mapScene.sync();
  renderHub();
}
// keyboard: Esc steps back out of a building panel (pop-ups on top close first)
if (typeof window !== 'undefined') window.addEventListener('keydown', (e) => {
  if (e.code !== 'Escape' || !panel || !document.getElementById('hub-panel') || document.querySelector('.modal-back')) return;
  e.preventDefault(); closePanel();
});
function panelBody(id) {
  if (id === 'gear') return gearTab();
  if (id === 'legend') return legendTab(app, renderHub);
  if (id === 'smith') return smithTab(app, renderHub);
  if (id === 'mine') return mineTab(app, renderHub);
  if (id === 'casino') return casinoTab(app, renderHub);
  if (id === 'rewards') return rewardsTab(app, renderHub);
  if (id === 'quests') return questsTab(app, renderHub);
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

/** Every second: midnight rollover, offer/gift timers, countdown labels. Returns true to re-render. */
function tickLive() {
  const s = app.save, now = Date.now(), today = dayNum(now);
  if (today !== lastDay) { lastDay = today; LO.rollover(s, now); app.persist(); return true; }
  const q = document.getElementById('q-timer'); if (q) q.textContent = 'NEW IN ' + fmtLong(LO.questsResetIn(now));
  return false;
}

function renderHub() {
  const node = document.getElementById('hub'); if (!node) return;
  const s = app.save, d = dots();
  updateBadge(s);
  if (mapScene) { mapScene.sync(); mapScene.st.townDot = !!(d.gear || d.mine || d.quests); }
  const top = el('div', { class: 'hub-top' }, [
    el('div', { class: 'hub-rank', id: 'hub-stop' }, [icon('sheriff', 2), el('div', {}, [
      el('div', { class: 'hr-t' }, (s.progress.won ? 'HOLLOW JACK IS DOWN' : `STOP ${s.progress.bounty}/${STOP_COUNT}`) + (s.legend.heat ? ` · HEAT ${s.legend.heat}` : '')),
      el('div', { class: 'xp-bar hr-bar' }, [el('i', { style: { width: Math.min(100, ((s.progress.won ? STOP_COUNT : s.progress.bounty - 1) / STOP_COUNT) * 100) + '%' } })]),
    ])]),
    walletBar(app),
    streakChip(app, () => { sfx('click'); openStreakInfo(app); }),
    el('button', { class: 'px-btn small-btn', id: 'hub-menu', onClick: () => { sfx('back'); closeHub(); app.toTitle(); } }, 'MENU'),
  ]);
  const dot = (n, id) => (n ? el('i', { class: 'tab-dot', id }, String(n)) : null);
  const inside = mode === 'town' && townScene && townScene.place !== 'street' ? townScene.place : null;
  const bar = mode === 'map'
    ? el('div', { class: 'wm-bar' }, [
      el('button', { class: 'px-btn', id: 'wm-rewards', onClick: () => { sfx('click'); openPanel('rewards'); } }, ['REWARDS', dot(d.rewards, 'dot-rewards')]),
    ])
    : el('div', { class: 'wm-bar' }, [
      inside ? el('button', { class: 'px-btn', id: 'town-street', onClick: () => { if (panel || !townScene) return; townScene.travel('street', townScene.place); } }, 'STREET') : null,
      el('button', { class: 'px-btn', id: 'town-map', onClick: () => { sfx('click'); enterMap(); } }, 'MAP'),
    ]);
  const where = mode === 'map'
    ? el('div', { class: 'wm-where', id: 'wm-where' }, s.progress.won ? `HOLLOW JACK IS DOWN · RIDE INTO LEGEND AT THE SHERIFF'S` : `NEXT: STOP ${s.progress.bounty} · ${stopInfo(s.progress.bounty).area.name} · TAP TOWN FOR DUSTY GULCH`)
    : el('div', { class: 'wm-where', id: 'wm-where' }, inside ? BUILDINGS.find((b) => b.id === inside).name : 'DUSTY GULCH · WALK UP TO A DOOR');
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
  if (locked) { scrapMode = false; scrapSel.clear(); }
  // paper doll
  const slotTile = (slot) => eq[slot]
    ? tile(eq[slot], { id: 'eq-' + slot, selected: sel && sel.from === 'eq' && sel.slot === slot, onClick: () => { if (scrapMode) return; sfx('click'); sel = { from: 'eq', slot }; renderHub(); } })
    : emptyTile(slot, { id: 'eq-' + slot, onClick: () => { if (scrapMode) return; sfx('click'); sel = { from: 'eq', slot }; renderHub(); } });
  const doll = el('div', { class: 'doll' }, [
    el('div', { class: 'doll-col' }, ['hat', 'duster', 'boots'].map((k) => el('div', { class: 'doll-slot' }, [slotTile(k)]))),
    el('div', { class: 'doll-fig' }, [cowboyCanvas(eq, 4)]),
    el('div', { class: 'doll-col' }, ['gun', 'charm', 'belt'].map((k) => el('div', { class: 'doll-slot' }, [slotTile(k)]))),
  ]);
  const left = el('div', { class: 'gear-left' }, [doll, el('div', { class: 'kv small-kv' }, statKV(S))]);

  // saddlebag grid: tap = select; hold + drag onto the trash can = scrap; trash can = multi-select
  const bag = sortedBag(s);
  const cells = [];
  for (const it of bag) {
    const picked = scrapMode && scrapSel.has(it.id);
    const t = tile(it, { id: 'bag-' + it.id, selected: !scrapMode && sel && sel.from === 'bag' && sel.id === it.id, small: true, onClick: () => {
      if (dragging) return;
      if (scrapMode) {
        if (it.fav) { sfx('deny'); toast("FAVORITES CAN'T BE SCRAPPED"); return; }
        if (it.boss) { sfx('deny'); toast("BOSS GEAR CAN'T BE SCRAPPED"); return; }
        sfx('click'); if (scrapSel.has(it.id)) scrapSel.delete(it.id); else scrapSel.add(it.id); renderHub(); return;
      }
      sfx('click'); sel = { from: 'bag', id: it.id };
      if (it.isNew) { Gear.markSeen(s, it.id); app.persist(); }
      renderHub();
    } });
    if (picked) { t.classList.add('scrap-pick'); t.appendChild(el('i', { class: 'scrap-x' }, 'X')); }
    if (!locked && !scrapMode && !it.fav && !it.boss) dragScrap(t, it);
    cells.push(t);
  }
  for (let i = bag.length; i < s.gear.cap; i++) cells.push(el('div', { class: 'item-tile blank small' }));
  const pickGold = [...scrapSel].reduce((a, id) => { const it = s.gear.bag.find((x) => x.id === id); return a + (it ? scrapValue(it) : 0); }, 0);
  const trash = el('button', { class: 'px-btn small-btn trash-btn' + (scrapMode ? ' on' : ''), id: 'bag-trash', title: 'Scrap gear', disabled: locked || null, onClick: () => {
    if (dragging) return;
    sfx('click'); scrapMode = !scrapMode; scrapSel.clear(); renderHub();
  } }, [icon('trash', 2)]);
  const head = scrapMode
    ? el('div', { class: 'bag-head scrap-head' }, [
      el('button', { class: 'px-btn small-btn', id: 'scrap-cancel', onClick: () => { sfx('back'); scrapMode = false; scrapSel.clear(); renderHub(); } }, 'X'),
      el('b', { id: 'scrap-count' }, scrapSel.size ? `${scrapSel.size} PICKED · $${fmtGold(pickGold)}` : 'TAP GEAR TO SCRAP'),
      el('button', { class: 'px-btn small-btn danger', id: 'scrap-go', disabled: scrapSel.size ? null : true, onClick: () => scrapPicked() }, 'SCRAP'),
      trash,
    ])
    : el('div', { class: 'bag-head' }, [
      el('b', { id: 'bag-count' }, `SADDLEBAG ${bag.length}/${s.gear.cap}`),
      el('button', { class: 'px-btn small-btn', id: 'bag-sort', onClick: () => { sfx('click'); sortBy = sortBy === 'rarity' ? 'slot' : 'rarity'; renderHub(); } }, 'SORT: ' + sortBy.toUpperCase()),
      trash,
    ]);
  const mid = el('div', { class: 'gear-mid' + (scrapMode ? ' scrapping' : '') }, [
    head,
    el('div', { class: 'bag-cells', id: 'bag-cells' }, cells),
    el('div', { class: 'bag-foot muted' }, locked ? 'RUN IN PROGRESS: finish or abandon it to change gear.' : scrapMode ? 'Favorites are safe. Tap X to stop.' : 'Hold an item and drag it onto the trash can to scrap it.'),
  ]);

  // detail
  let right;
  const cur = !scrapMode && sel && (sel.from === 'eq' ? eq[sel.slot] : s.gear.bag.find((x) => x.id === sel.id));
  if (!cur) {
    right = el('div', { class: 'gear-right empty' }, [el('div', { class: 'muted' }, scrapMode ? 'Pick what goes in the trash, then hit SCRAP.' : sel && sel.from === 'eq' ? `No ${SLOT_NAMES[sel.slot].toLowerCase()} equipped. Find one on the trail.` : 'Tap an item to see its stats and compare it with what you wear.'),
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
      note: locked ? 'RUN IN PROGRESS: gear is locked.' : cur.boss ? "BOSS GEAR: it grows with you and can't be scrapped." : cur.fav ? 'FAVORITE: safe from scrapping. Un-star it to scrap.' : cur.spent ? `Scrapping gives back half the $${fmtGold(cur.spent)} spent at the Blacksmith.` : null,
      actions: [
        favBtn(cur),
        el('button', { class: 'px-btn primary', id: 'gear-equip', disabled: locked || null, onClick: () => { if (Gear.equip(s, cur.id)) { sfx('equip'); app.persist(); sel = { from: 'eq', slot: cur.slot }; if (townScene) townScene.dress(); renderHub(); } } }, 'EQUIP'),
        cur.boss ? null : el('button', { class: 'px-btn small-btn danger', id: 'gear-scrap', disabled: locked || cur.fav || null, onClick: () => scrapOne(cur) }, `SCRAP $${fmtGold(scrapValue(cur))}`),
      ],
    })]);
  }
  return el('div', { class: 'gear-tab' }, [left, mid, right]);
}

/**
 * Drag a bag tile onto the trash can to scrap it. Mouse: drag right away. Touch: hold
 * ~0.2 s to pick it up (a quick swipe scrolls the bag instead).
 */
function dragScrap(node, it) {
  node.style.touchAction = 'none';
  node.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    const touch = e.pointerType !== 'mouse', x0 = e.clientX, y0 = e.clientY, born = performance.now();
    const box = document.getElementById('bag-cells'), top0 = box ? box.scrollTop : 0;
    let ghost = null, scrolling = false;
    const trash = () => document.getElementById('bag-trash');
    const over = (ev) => { const t = trash(); if (!t) return false; const r = t.getBoundingClientRect(); return ev.clientX >= r.left - 8 && ev.clientX <= r.right + 8 && ev.clientY >= r.top - 8 && ev.clientY <= r.bottom + 8; };
    const lift = (ev) => {
      ghost = el('div', { class: 'drag-ghost' }, [iconCanvas(it, 3)]);
      ghost.style.setProperty('--rc', ICOL(it));
      document.body.appendChild(ghost); node.classList.add('dragging'); dragging = true;
      const t = trash(); if (t) t.classList.add('armed');
      place(ev); sfx('click');
    };
    const place = (ev) => { ghost.style.left = ev.clientX + 'px'; ghost.style.top = ev.clientY + 'px'; const t = trash(); if (t) t.classList.toggle('hot', over(ev)); };
    const move = (ev) => {
      if (ghost) { ev.preventDefault(); place(ev); return; }
      const dx = ev.clientX - x0, dy = ev.clientY - y0, far = Math.hypot(dx, dy) > 8;
      if (scrolling) { if (box) box.scrollTop = top0 - dy; return; }
      if (!far) return;
      if (touch && performance.now() - born < 200) { scrolling = true; if (box) box.scrollTop = top0 - dy; return; }
      lift(ev);
    };
    const hold = touch ? setTimeout(() => { if (!ghost && !scrolling) lift({ clientX: x0, clientY: y0 }); }, 260) : 0;
    const up = (ev) => {
      clearTimeout(hold);
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      if (scrolling) { dragging = true; setTimeout(() => { dragging = false; }, 0); return; }
      if (!ghost) return;
      ghost.remove(); node.classList.remove('dragging');
      const t = trash(); if (t) t.classList.remove('hot', 'armed');
      const hit = ev.type === 'pointerup' && over(ev);
      setTimeout(() => { dragging = false; }, 0);
      if (hit) scrapOne(it);
    };
    window.addEventListener('pointermove', move, { passive: false }); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  });
}

async function scrapPicked() {
  const s = app.save, ids = [...scrapSel].filter((id) => { const it = s.gear.bag.find((x) => x.id === id); return it && !it.fav && !it.boss; });
  if (!ids.length) { sfx('deny'); return; }
  const items = ids.map((id) => s.gear.bag.find((x) => x.id === id)), gold = items.reduce((a, it) => a + scrapValue(it), 0);
  const big = items.filter((it) => it.rarity >= 3 || it.uniq || it.plus).length;
  const ok = await confirmBox({ id: 'scrapall-confirm', title: `SCRAP ${ids.length}?`, text: `Scrap ${ids.length} item${ids.length === 1 ? '' : 's'} for $${fmtGold(gold)}?` + (big ? ` ${big} of them ${big === 1 ? 'is' : 'are'} Epic, Unique or upgraded!` : ''), ok: 'SCRAP', danger: true });
  if (!ok) return;
  const r = Gear.scrapMany(s, ids);
  sfx('scrap'); toast(`+$${fmtGold(r.gold)}`); app.persist();
  scrapMode = false; scrapSel.clear(); sel = null; renderHub();
}

/** Star toggle: favorites sort first and are never scrapped (one by one, multi-select, or a full bag). */
function favBtn(it) {
  return el('button', { class: 'px-btn small-btn fav-btn' + (it.fav ? ' on' : ''), id: 'gear-fav', 'aria-pressed': it.fav ? 'true' : 'false', onClick: () => {
    const on = Gear.toggleFav(app.save, it.id); sfx(on ? 'equip' : 'click'); app.persist(); renderHub();
  } }, [el('i', { class: 'fav-star' }), it.fav ? 'FAVORITED' : 'FAVORITE']);
}

async function scrapOne(it) {
  if (it.fav || it.boss) { sfx('deny'); return; }
  const s = app.save;
  if (it.rarity >= 3 || it.uniq || it.plus) {
    const ok = await confirmBox({ id: 'scrap-confirm', title: 'SCRAP IT?', text: `${it.uniq ? 'A Unique! ' : it.plus ? `It's +${it.plus}! ` : ''}Scrap for $${fmtGold(scrapValue(it))}?`, ok: 'SCRAP', danger: true });
    if (!ok) return;
  }
  const g = Gear.scrap(s, it.id);
  if (g) { sfx('scrap'); toast('+$' + fmtGold(g)); app.persist(); if (sel && sel.id === it.id) sel = null; renderHub(); }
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
  const bossCards = BOSS_GEAR.map((B) => {
    const found = !!s.codex.found['boss-' + B.id];
    const it = { slot: B.slot, base: B.base, rarity: BOSS_RARITY, boss: B.id, affixes: [], ilvl: 1 };
    const c = el('div', { class: 'codex-card boss' + (found ? ' found' : ''), id: 'codex-boss-' + B.id }, [
      found ? iconCanvas(it, 3) : silhouetteCanvas(it, 3),
      el('div', { class: 'cx-name', style: found ? { color: BOSS_COLOR } : {} }, found ? B.name : '???'),
      el('div', { class: 'cx-sub' }, `BOSS ${SLOT_NAMES[B.slot]}`),
      el('div', { class: 'cx-text' }, found ? B.text : 'Beat the boss who carries it'),
    ]);
    c.style.setProperty('--rc', BOSS_COLOR);
    return c;
  });
  const nBoss = BOSS_GEAR.filter((B) => s.codex.found['boss-' + B.id]).length;
  return screen('codex', `CODEX · UNIQUES ${Gear.codexCount(s)}/${UNIQUES.length} · BOSS GEAR ${nBoss}/${BOSS_GEAR.length}`, el('div', { class: 'codex-grid' }, [...bossCards, ...cards]));
}

