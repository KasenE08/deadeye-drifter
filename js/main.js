// App boot + screen manager: title menu <-> run. Save load/migration/autosave,
// update system, integer-scaled game canvas, frame loop (30/60 cap), input.
import { APP_VERSION } from './version.js';
import { initUpdates, checkForUpdate, updateState, flushDeferred } from './update.js';
import * as Save from './meta/save.js';
import { toast } from './ui/dom.js';
import { ART } from './data/art.js';
import { Vista, SETTINGS } from './gallery/scenes.js';
import { initLoading, showLoading, loadingState } from './ui/loading.js';
import { initTips, showTip } from './ui/tips.js';
import { stopInfo, stopLevel } from './data/foes.js';
import { STOP_COUNT } from './data/map.js';
import { buildSprite, ctx2d } from './engine/pixel.js';
import { PHONE } from './data/sprites.js';
import { unlockAudio, setVolumes, sfx } from './engine/audio.js';
import { Input } from './engine/input.js';
import { Bounty } from './run/bounty.js';
import { playMusic, duckMusic, kickMusic, currentSong } from './engine/music.js';
import { initScreens, openSettings, openSaveData, openHowTo, openCredits, openWhatsNew, openPause, openResults, confirmBox } from './ui/screens.js';
import { initHub, openHub, closeHub, refreshHub, openCodex, openPanel, hubState, showStop } from './ui/hub.js';
import * as Gear from './meta/gear.js';
import { makeItem, DROPS } from './data/loot.js';
import { SNAPSHOT_VERSION } from './run/bounty.js';
import * as Eco from './meta/economy.js';
import { MINE } from './data/economy.js';
import { openAway } from './ui/ecoui.js';
import * as LO from './meta/liveops.js';
import { streakCelebrate, updateBadge } from './ui/liveui.js';

const BASE_H = 180;
const state = {
  save: null, inRun: false, run: null, scene: null, paused: false, scale: 1, w: 426, h: 197, safe: { l: 0, r: 0, t: 0, b: 0 },
  fps: 0, last: 0, frames: 0, fpsT: 0, lastResults: null,
};
const $ = (id) => document.getElementById(id);
let input, gameCv, gameCx;

function persist() { Save.save(state.save); }

function applySettings() {
  const s = state.save.settings;
  setVolumes({ sfx: s.sfx, music: s.music });
  if (state.run) { state.run.settings = s; layoutRun(); }
}

function setSave(data) {
  state.save = data;
  applySettings();
  refreshTitle();
}

/* ---------------- boot ---------------- */
let bootAwayFrom = 0;
function boot() {
  state.save = Save.load();
  bootAwayFrom = state.save.updatedAt;
  const prev = state.save.lastSeenVersion;
  if (prev && prev !== APP_VERSION) {
    Save.pushBackup(state.save, 'pre-update ' + prev);
  }
  const updatedFrom = prev && prev !== APP_VERSION ? prev : null;
  state.save.lastSeenVersion = APP_VERSION;
  persist();
  initLoading({ getSave: () => state.save });
  initTips({ getSave: () => state.save, persist });

  initScreens({ get save() { return state.save; }, persist, applySettings, setSave });
  initHub({ get save() { return state.save; }, persist, startRun, rideOut, abandonSaved, toTitle, setScene,
    toGame: (x, y) => [x / state.scale, y / state.scale], music: (n) => playMusic(n),
    inputOff: () => { input.enabled = false; input.release(); }, inputOn: () => { input.release(); input.clearEdges(); input.enabled = !!(state.scene && state.scene.wantsInput); } });
  $('ver').textContent = 'v' + APP_VERSION;
  $('btn-check').addEventListener('click', () => { sfx('click'); checkForUpdate({ manual: true }); });
  $('btn-play').addEventListener('click', () => { sfx('click'); showLoading({ kind: 'menu' }, () => openHub('map')); });
  $('btn-codex').addEventListener('click', () => { sfx('click'); openCodex(); });
  $('btn-settings').addEventListener('click', () => { sfx('click'); openSettings(); });
  $('btn-save').addEventListener('click', () => { sfx('click'); openSaveData(); });
  $('btn-howto').addEventListener('click', () => { sfx('click'); openHowTo(); });
  $('btn-news').addEventListener('click', () => { sfx('click'); openWhatsNew(); });
  $('btn-credits').addEventListener('click', () => { sfx('click'); openCredits(); });

  // iOS: no pinch / double-tap zoom; unlock audio on the first gesture
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());
  const unlock = () => { unlockAudio(); applySettings(); kickMusic(); };
  window.addEventListener('pointerdown', unlock, { capture: true });
  window.addEventListener('keydown', unlock, { capture: true });

  initUpdates({ isBlocked: () => state.inRun, beforeReload: persist });
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); persist(); if (canPause()) pause(); }
    else if (hiddenAt) { maybeAwayPopup(Date.now() - hiddenAt); hiddenAt = 0; if (!state.inRun) { liveRollover(300); persist(); } refreshHub(); }
    state.last = 0;
  });
  window.addEventListener('pagehide', persist);
  setInterval(persist, 20000); // frequent autosave (also rolls the 10-minute backups)

  gameCv = $('game'); gameCx = ctx2d(gameCv);
  input = new Input(gameCv);
  window.addEventListener('resize', onResize);
  onResize();

  startBackdrop();
  drawRotate();
  refreshTitle();
  requestAnimationFrame(frame);

  window.__dd = {
    get save() { return state.save; }, Save,
    update: updateState,
    check: (o) => checkForUpdate(o),
    setInRun(v) { state.inRun = v; if (!v) flushDeferred(); },
    get run() { return state.run && state.run.stage; },
    get bounty() { return state.run; },
    get state() { return { inRun: state.inRun, paused: state.paused, scale: state.scale, w: state.w, h: state.h, safe: state.safe, fps: state.fps }; },
    get song() { return currentSong(); },
    get last() { return state.lastResults; },
    debug: () => state.run && state.run.debug(),
    startRun, pause, resume,
    cheat(o) {
      const B = state.run; if (!B) return;
      if (o.skip) B.skipTrail = true;
      if (o.stage != null) { closeOverlaysForCheat(B); B.index = Math.max(0, Math.min(B.stages.length - 1, o.stage)); B.enterTrail(); B.skipTrail = true; }
      const r = B.stage; if (!r) return;
      if (o.time != null) r.timeLeft = o.time;
      if (o.hp != null) r.b.hp = o.hp;
      if (o.god != null) { r.cheatGod = !!o.god; r.p.inv = o.god ? 1e9 : 0; }
      if (o.gold != null) r.b.gold = o.gold;
      if (o.xp) r.addXp(o.xp);
      if (o.boss != null && r.boss) r.boss.hp = Math.max(1, Math.round(r.boss.maxHp * o.boss));
      if (o.spawn) { if (r.area && r.area[o.spawn]) o.spawn = r.area[o.spawn]; if (o.spawn === 'golden') r.spawn('golden', Math.random() * 6.28); else { const [x, y] = r.offscreen(Math.random() * 6.28); r.spawnFoe(o.spawn, x, y, { elite: !!o.elite, lvl: r.lvl }); } }
      if (o.kill) { r.cheatGod = false; r.p.inv = 0; r.b.hp = 0; r.die(); }
      if (o.drop) r.dropItem(r.p.x + 20, r.p.y, o.drop); // {floor}
      if (o.dropItem) { const it = o.dropItem; const a = r.r() * 6.28; r.drops.push({ kind: 'item', it, spr: r.itemSprite(it), x: r.p.x + 24, y: r.p.y, vx: Math.cos(a) * 30, vy: 0, t: 0, h: 8 }); }
    },
    /** Put items straight in the saddlebag: give({rarity, slot, unique, base, ilvl}, n). */
    give(o = {}, n = 1) {
      const s = state.save, out = [];
      for (let i = 0; i < n; i++) { const it = makeItem(Math.random, o); s.gear.bag.push(it); out.push(it); if (it.uniq) s.codex.found[it.uniq] = s.codex.found[it.uniq] || Date.now(); }
      persist(); refreshHub(); return out;
    },
    makeItem: (o) => makeItem(Math.random, o),
    /** Town: walk into a building (mine / casino / gearshop / sheriff) or, inside one, up to a spot; it opens on the next frame. */
    townGo(id) { const sc = state.scene; if (sc && sc.walkTo) { sc.walkTo(id); return true; } return false; },
    loading: loadingState, showLoading,
    Gear, Eco, LO, liveRollover, openHub, openCodex, openPanel, showStop, rideOut, awayPopup: (ms) => maybeAwayPopup(ms),
    get hub() { return hubState(); }, get scene() { return state.scene; },
  };


  // No loading screen on launch: a brand-new save drops straight into the first run.
  liveRollover(500); persist();
  if (updatedFrom) setTimeout(() => toast(`Updated to v${APP_VERSION}`), 300);
  if (!state.save.tutorial.firstRunDone) rideOut({ resume: !!state.save.run });
  else maybeAwayPopup(Date.now() - (bootAwayFrom || Date.now()));
}

/** Day rollover: streak freezes used / streak lost / season ended get a toast. */
function liveRollover(delay = 0) {
  const notes = LO.rollover(state.save);
  const msgs = notes.map((n) => n.type === 'freeze' ? `Streak Freeze used: your ${n.n}-day streak is safe` : n.type === 'streakLost' ? `Your ${n.n}-day streak burned out. Start a new one today!` : null).filter(Boolean);
  msgs.forEach((m, i) => setTimeout(() => toast(m, 3200), delay + i * 3400));
  updateBadge(state.save);
  return notes;
}

/** "While you were away" — gold mine earnings after being gone a while (not mid-run). */
function maybeAwayPopup(awayMs) {
  if (state.inRun || awayMs < MINE.popupMinMs || document.getElementById('away')) return;
  const s = state.save, amt = Math.floor(Eco.mineAccrued(s));
  if (amt < 1) return;
  openAway({ amount: amt, awayMs, full: Eco.mineFullIn(s) <= 0, onCollect: () => { const g = Eco.collectMine(s); persist(); refreshHub(); return g; } });
}

/** Ride to a map stop (any unlocked one; beaten stops replay at their level), or resume the saved run. */
function rideOut({ resume = false, bounty = null, loading = false } = {}) {
  const s = state.save;
  const go = (o) => {
    if (!loading) return startRun(o);
    const B = o.resume ? s.run.B : clampStop(bounty);
    showLoading({ kind: 'ride', biome: stopInfo(B).area.ground, bounty: B }, () => startRun(o));
  };
  if (resume && s.run) return go({ resume: true });
  return go({ bounty });
}
/** A stop the player may ride to: 1 .. furthest unlocked. */
function clampStop(n) { const top = state.save.progress.bounty; return Math.max(1, Math.min(top, n || top)); }
function closeOverlaysForCheat(B) { document.getElementById('perk-pick')?.remove(); B.overlay = null; B.freePicks = 0; }

function refreshTitle() {
  const s = state.save;
  $('btn-play').textContent = s.run ? 'CONTINUE' : 'PLAY';
  const r = s.records;
  $('title-stats').innerHTML = r.totalRuns > 0
    ? `STOP ${s.progress.bounty}/${STOP_COUNT} · GOLD $${s.currency.gold} · RUNS ${r.totalRuns}<br>BOUNTIES ${r.bountiesWon} · BEST ${r.mostKills} KILLS · ${r.totalKills} TOTAL`
    : '';
}

/** Give up a saved (closed mid-run) bounty from the hub: banks half its gold, keeps the loot. */
async function abandonSaved() {
  sfx('click');
  const run = state.save.run; if (!run) return;
  const keep = Math.floor(run.build.gold * 0.5);
  const n = (run.build.loot || []).length;
  const ok = await confirmBox({ id: 'abandon', title: 'ABANDON RUN?', text: `Stop ${run.B}. You keep half your gold ($${keep})${n ? ` and the ${n} item${n === 1 ? '' : 's'} you found` : ''}.`, ok: 'ABANDON', danger: true });
  if (!ok || !state.save.run) return;
  const s = state.save;
  s.currency.gold += keep; s.records.totalGold += keep; s.records.totalRuns++; s.records.totalKills += run.build.kills;
  Gear.bankRun(s, run.build.gear, run.build.loot || []);
  s.run = null;
  persist(); refreshTitle();
}

/* ---------------- canvas + safe areas ---------------- */
function readSafe() {
  const cs = getComputedStyle($('safe-probe'));
  return { t: parseFloat(cs.paddingTop) || 0, r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0, l: parseFloat(cs.paddingLeft) || 0 };
}
function onResize() {
  const vw = window.innerWidth, vh = window.innerHeight;
  const scale = Math.max(1, Math.floor(vh / BASE_H));
  state.scale = scale;
  state.w = Math.ceil(vw / scale); state.h = Math.ceil(vh / scale);
  gameCv.width = state.w; gameCv.height = state.h;
  gameCv.style.width = state.w * scale + 'px'; gameCv.style.height = state.h * scale + 'px';
  ctx2d(gameCv);
  const sp = readSafe();
  state.safe = { l: Math.ceil(sp.l / scale), r: Math.ceil(sp.r / scale), t: Math.ceil(sp.t / scale), b: Math.ceil(sp.b / scale) };
  if (state.run) layoutRun();
  else if (state.scene) layoutScene();
  if (state.inRun && vh > vw && matchMedia('(pointer: coarse)').matches && canPause()) pause();
}
function layoutRun() {
  const r = state.run, s = state.save.settings;
  r.resize(state.w, state.h, state.safe);
  const L = r.layout, sc = state.scale;
  input.setLayout({ ...L, w: state.w, h: state.h, mode: s.joyMode, toGame: (x, y) => [x / sc, y / sc] });
}

/** A non-run scene on the game canvas (world map / Town), or null for none. */
function setScene(sc) {
  if (state.scene && state.scene !== sc && state.scene.detach) state.scene.detach();
  state.scene = sc;
  document.body.classList.toggle('in-scene', !!sc);
  if (!sc) { if (!state.run) { input.enabled = false; input.release(); } return; }
  if (sc.attach) sc.attach(gameCv);
  sc.input = input;
  layoutScene();
  input.release(); input.clearEdges(); input.enabled = !!sc.wantsInput;
  state.last = 0;
}
function layoutScene() {
  const sc = state.scene; if (!sc) return;
  sc.resize(state.w, state.h, state.safe);
  if (sc.layout) input.setLayout({ ...sc.layout, w: state.w, h: state.h, mode: state.save.settings.joyMode, toGame: (x, y) => [x / state.scale, y / state.scale] });
}

/* ---------------- run lifecycle ---------------- */
function startRun({ resume = false, bounty = null } = {}) {
  document.getElementById('results')?.remove();
  closeHub();
  for (const id of ['settings', 'savedata', 'howto', 'credits', 'whats-new', 'hub', 'codex', 'calendar', 'streak-info']) document.getElementById(id)?.remove();
  state.inRun = true; state.paused = false;
  document.body.classList.add('in-run');
  const s = state.save;
  const firstRun = !s.tutorial.firstRunDone;
  const snapshot = resume && s.run && s.run.v >= 1 && s.run.v <= SNAPSHOT_VERSION ? s.run : null;
  const B = clampStop(bounty);
  state.run = new Bounty({
    settings: s.settings, firstRun, bounty: B, replay: B < s.progress.bounty || (B === STOP_COUNT && s.progress.won), snapshot,
    gear: s.gear.equipped, lootBoost: s.records.totalRuns < DROPS.firstRuns,
    meta: Eco.metaStats(s), carry: areaCarry(s, B),
    hooks: {
      onEnd,
      saveSnapshot: (snap) => { state.save.run = snap; persist(); },
      music: (name) => playMusic(name),
      loading: (o, work) => showLoading(o, work),
      tip: (id, done) => showTip(id, done),
    },
  });
  state.run.input = input;
  layoutRun();
  input.release(); input.clearEdges(); input.enabled = true;
  state.last = 0;
}

/** The area's build going into stop B: none at an area's first bounty (a fresh start). */
function areaCarry(s, B) {
  const info = stopInfo(B);
  if (info.k > 1) return (s.areaBuilds || {})[info.areaIndex] || null;
  const hs = Eco.headStart(s); // Legend Head Start: level-up picks at an area's first bounty
  return hs ? { perks: [], level: 1, owed: hs } : null;
}

function onEnd(sum) {
  input.enabled = false; input.release();
  const s = state.save, rec = s.records;
  const newBestKills = sum.kills > rec.mostKills && rec.totalRuns > 0;
  const fastestBoss = sum.outcome === 'win' && rec.fastestBoss > 0 && sum.bossTime < rec.fastestBoss;
  rec.totalRuns++;
  rec.totalKills += sum.kills;
  rec.mostKills = Math.max(rec.mostKills, sum.kills);
  rec.totalGold += sum.goldBanked;
  if (sum.outcome === 'win') {
    rec.bountiesWon++;
    rec.bestBounty = Math.max(rec.bestBounty, sum.bounty);
    if (!rec.fastestBoss || sum.bossTime < rec.fastestBoss) rec.fastestBoss = Math.round(sum.bossTime * 10) / 10;
    s.progress.bounty = Math.max(s.progress.bounty, Math.min(STOP_COUNT, sum.bounty + 1));
    if (sum.bounty >= STOP_COUNT) s.progress.won = true; // Hollow Jack is down: Ride into Legend opens
  }
  sum.unlocked = sum.outcome === 'win' && !sum.replay && sum.bounty < STOP_COUNT ? sum.bounty + 1 : null;
  s.currency.gold += sum.goldBanked;
  const bil = Gear.bossIlvl(s, stopLevel);
  if (sum.outcome === 'win' && sum.isBossStop) { // the boss's own item, on the first win over him this trip
    const it = Gear.bossDrop(s, sum.bossId, bil);
    if (it) { sum.loot = [...(sum.loot || []), it]; sum.bossItem = it; }
  }
  if (sum.outcome === 'win') { // area build: carried to the next stop, wiped once the boss is down
    const a = stopInfo(sum.bounty).areaIndex;
    s.areaBuilds = s.areaBuilds || {};
    if (sum.isBossStop) delete s.areaBuilds[a]; else s.areaBuilds[a] = sum.carry;
  }
  const bank = Gear.bankRun(s, sum.gear, sum.loot);
  Gear.growBossGear(s, bil); // boss gear keeps up with the furthest stop you've cleared
  const live = sum.outcome === 'quit' && sum.kills === 0 ? null : LO.onRunEnd(s, sum);
  s.tutorial.firstRunDone = true;
  s.run = null;
  persist();
  state.lastResults = { ...sum, bank, live };
  updateBadge(s);
  playMusic(sum.outcome === 'win' ? 'saloon' : 'title');
  if (live) setTimeout(() => streakCelebrate(s, live.streak.milestones), 1400);
  openResults(sum, { gold: s.currency.gold, newBestKills, fastestBoss, bank, live, save: s }, {
    onAgain: () => {
      if (flushAfterRun()) return;
      if (sum.outcome === 'win') { showLoading({ kind: 'menu' }, () => { toTitle(); openHub('map', { at: sum.bounty, unlocked: sum.unlocked }); }); return; }
      toTitle(); openHub('map', { at: sum.bounty }); rideOut({ bounty: sum.bounty });
    },
    onMenu: () => showLoading({ kind: 'menu' }, () => { toTitle(); if (!flushAfterRun()) openHub(sum.outcome === 'win' ? 'town' : 'map', { at: sum.bounty, unlocked: sum.outcome === 'win' ? 0 : sum.unlocked }); }),
  });
}

/** Leaving the results screen: apply an update that was held back during the run. */
function flushAfterRun() {
  state.inRun = false;
  return flushDeferred();
}

function toTitle() {
  closeHub();
  state.run = null; state.inRun = false; state.paused = false;
  input.enabled = false; input.release();
  document.body.classList.remove('in-run');
  document.getElementById('pause')?.remove();
  playMusic('title');
  refreshTitle();
}

function canPause() { return !!(state.run && !state.run.ended && !state.paused && state.inRun && state.run.canPause); }
function pause() {
  if (!canPause()) return;
  state.paused = true;
  input.enabled = false; input.release();
  sfx('click');
  duckMusic(true);
  openPause({ onResume: resume, onQuit: () => { state.paused = false; duckMusic(false); state.run.quit(); } });
}
function resume() {
  if (!state.paused) return;
  document.getElementById('pause')?.remove();
  state.paused = false;
  duckMusic(false);
  input.release(); input.clearEdges(); input.enabled = !(state.run && state.run.overlay);
  state.last = 0;
}

/* ---------------- frame loop ---------------- */
function frame(now) {
  requestAnimationFrame(frame);
  const run = state.run;
  if (!run && !state.scene) { state.last = 0; return; }
  const cap = state.save.settings.fpsCap === 30 ? 30 : 60;
  if (!state.last) state.last = now - 1000 / 60;
  const elapsed = now - state.last;
  if (cap === 30 && elapsed < 1000 / 30 - 4) return;
  state.last = now;
  const dt = Math.min(0.05, elapsed / 1000);
  state.frames++; state.fpsT += elapsed;
  if (state.fpsT >= 500) { state.fps = Math.round(state.frames * 1000 / state.fpsT); state.frames = 0; state.fpsT = 0; }

  if (!run) { input.takePause(); state.scene.update(dt); state.scene.draw(gameCx); return; }
  if (state.paused) {
    // Esc / P resumes when no sub-screen is open on top of the pause menu
    if (input.takePause() && !document.querySelector('.screen, .modal-back')) resume();
  } else if (input.takePause() && canPause()) pause();
  else run.update(dt);
  run.draw(gameCx, state.save.settings.showFps ? state.fps : 0);
}

/* ---------------- title backdrop ---------------- */
function startBackdrop() {
  const cv = $('bg');
  const cx = ctx2d(cv);
  let vista = null, idx = 0, built = '';
  const resize = () => {
    const scale = Math.max(1, Math.floor(window.innerHeight / BASE_H));
    const w = Math.ceil(window.innerWidth / scale), h = Math.ceil(window.innerHeight / scale);
    const key = w + 'x' + h + SETTINGS[idx];
    if (key === built) return;
    built = key;
    cv.width = w; cv.height = h; ctx2d(cv);
    vista = new Vista(ART, SETTINGS[idx], w, h);
  };
  window.addEventListener('resize', resize);
  resize();
  setInterval(() => { if (state.inRun) return; idx = (idx + 1) % SETTINGS.length; built = ''; resize(); }, 12000);
  const t0 = performance.now();
  const loop = (now) => {
    if (!document.hidden && vista && !state.inRun) vista.draw(cx, Math.max(0, (now - t0) / 1000));
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

function drawRotate() {
  const cv = $('rotate-cv');
  const cx = ctx2d(cv);
  const p = buildSprite(PHONE.portrait, ART, { key: 'phone-p' });
  const l = buildSprite(PHONE.landscape, ART, { key: 'phone-l' });
  let f = 0;
  setInterval(() => {
    cx.clearRect(0, 0, cv.width, cv.height);
    const s = f % 2 ? l : p;
    cx.drawImage(s.c, (cv.width - s.w) >> 1, ((cv.height - s.h) >> 1));
    cx.fillStyle = '#f2b636';
    const arc = [[38, 6], [40, 7], [41, 9], [42, 11], [42, 13], [41, 15]];
    for (const [x, y] of arc) cx.fillRect(x, y, 2, 2);
    cx.fillRect(38, 15, 6, 2); cx.fillRect(40, 13, 2, 2);
    f++;
  }, 800);
}

boot();
