// App boot + screen manager: title menu <-> run. Save load/migration/autosave,
// update system, integer-scaled game canvas, frame loop (30/60 cap), input.
import { APP_VERSION } from './version.js';
import { initUpdates, checkForUpdate, updateState, flushDeferred } from './update.js';
import * as Save from './meta/save.js';
import { toast } from './ui/dom.js';
import { ART } from './data/art.js';
import { Vista, SETTINGS } from './gallery/scenes.js';
import { buildSprite, ctx2d } from './engine/pixel.js';
import { PHONE } from './data/sprites.js';
import { unlockAudio, setVolumes, sfx } from './engine/audio.js';
import { Input } from './engine/input.js';
import { Run } from './run/run.js';
import { initScreens, openSettings, openSaveData, openHowTo, openCredits, openWhatsNew, openPause, openResults } from './ui/screens.js';

const BASE_H = 180;
const state = {
  save: null, inRun: false, run: null, paused: false, scale: 1, w: 426, h: 197, safe: { l: 0, r: 0, t: 0, b: 0 },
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
function boot() {
  state.save = Save.load();
  const prev = state.save.lastSeenVersion;
  if (prev && prev !== APP_VERSION) {
    Save.pushBackup(state.save, 'pre-update ' + prev);
    setTimeout(() => toast(`Updated to v${APP_VERSION}`), 600);
  }
  state.save.lastSeenVersion = APP_VERSION;
  persist();

  initScreens({ get save() { return state.save; }, persist, applySettings, setSave });
  $('ver').textContent = 'v' + APP_VERSION;
  $('btn-check').addEventListener('click', () => { sfx('click'); checkForUpdate({ manual: true }); });
  $('btn-play').addEventListener('click', () => { sfx('click'); startRun(); });
  $('btn-settings').addEventListener('click', () => { sfx('click'); openSettings(); });
  $('btn-save').addEventListener('click', () => { sfx('click'); openSaveData(); });
  $('btn-howto').addEventListener('click', () => { sfx('click'); openHowTo(); });
  $('btn-news').addEventListener('click', () => { sfx('click'); openWhatsNew(); });
  $('btn-credits').addEventListener('click', () => { sfx('click'); openCredits(); });

  // iOS: no pinch / double-tap zoom; unlock audio on the first gesture
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());
  const unlock = () => { unlockAudio(); applySettings(); };
  window.addEventListener('pointerdown', unlock, { capture: true });
  window.addEventListener('keydown', unlock, { capture: true });

  initUpdates({ isBlocked: () => state.inRun, beforeReload: persist });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { persist(); if (canPause()) pause(); }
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
    get run() { return state.run; },
    get state() { return { inRun: state.inRun, paused: state.paused, scale: state.scale, w: state.w, h: state.h, safe: state.safe, fps: state.fps }; },
    debug: () => state.run && state.run.debug(),
    startRun, pause, resume,
    cheat(o) { const r = state.run; if (!r) return; if (o.time != null) r.timeLeft = o.time; if (o.hp != null) r.p.hp = o.hp; if (o.god != null) r.p.inv = o.god ? 1e9 : 0; if (o.kill) { r.p.inv = 0; r.p.hp = 0; r.die(); } },
  };

  // A brand-new save drops straight into the first run.
  if (!state.save.tutorial.firstRunDone) startRun();
}

function refreshTitle() {
  const s = state.save;
  $('btn-play').textContent = s.records.totalRuns > 0 ? 'RIDE OUT' : 'PLAY';
  $('title-stats').innerHTML = s.records.totalRuns > 0
    ? `GOLD $${s.currency.gold} · RUNS ${s.records.totalRuns}<br>BEST ${s.records.mostKills} KILLS · ${s.records.totalKills} TOTAL`
    : '';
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
  if (state.inRun && vh > vw && matchMedia('(pointer: coarse)').matches && canPause()) pause();
}
function layoutRun() {
  const r = state.run, s = state.save.settings;
  r.resize(state.w, state.h, state.safe);
  const L = r.layout, sc = state.scale;
  input.setLayout({ ...L, w: state.w, h: state.h, mode: s.joyMode, toGame: (x, y) => [x / sc, y / sc] });
}

/* ---------------- run lifecycle ---------------- */
function startRun() {
  document.getElementById('results')?.remove();
  for (const id of ['settings', 'savedata', 'howto', 'credits', 'whats-new']) document.getElementById(id)?.remove();
  state.inRun = true; state.paused = false;
  document.body.classList.add('in-run');
  const firstRun = !state.save.tutorial.firstRunDone;
  state.run = new Run({ settings: state.save.settings, firstRun, onEnd });
  state.run.input = input;
  layoutRun();
  input.release(); input.clearEdges(); input.enabled = true;
  state.last = 0;
}

function onEnd(sum) {
  input.enabled = false; input.release();
  const s = state.save, rec = s.records;
  const newBestKills = sum.kills > rec.mostKills && rec.totalRuns > 0;
  rec.totalRuns++;
  rec.totalKills += sum.kills;
  rec.mostKills = Math.max(rec.mostKills, sum.kills);
  rec.bestStage = Math.max(rec.bestStage, sum.stage);
  rec.totalGold += sum.goldBanked;
  s.currency.gold += sum.goldBanked;
  s.tutorial.firstRunDone = true;
  persist();
  state.lastResults = sum;
  openResults(sum, { gold: s.currency.gold, newBestKills }, {
    onAgain: () => { if (!flushAfterRun()) startRun(); },
    onMenu: () => { toTitle(); flushAfterRun(); },
  });
}

/** Leaving the results screen: apply an update that was held back during the run. */
function flushAfterRun() {
  state.inRun = false;
  return flushDeferred();
}

function toTitle() {
  state.run = null; state.inRun = false; state.paused = false;
  input.enabled = false; input.release();
  document.body.classList.remove('in-run');
  document.getElementById('pause')?.remove();
  refreshTitle();
}

function canPause() { return !!(state.run && !state.run.ended && !state.paused && state.inRun); }
function pause() {
  if (!canPause()) return;
  state.paused = true;
  input.enabled = false; input.release();
  sfx('click');
  openPause({ onResume: resume, onQuit: () => { state.paused = false; state.run.quit(); } });
}
function resume() {
  if (!state.paused) return;
  document.getElementById('pause')?.remove();
  state.paused = false;
  input.release(); input.clearEdges(); input.enabled = true;
  state.last = 0;
}

/* ---------------- frame loop ---------------- */
function frame(now) {
  requestAnimationFrame(frame);
  const run = state.run;
  if (!run) { state.last = 0; return; }
  const cap = state.save.settings.fpsCap === 30 ? 30 : 60;
  if (!state.last) state.last = now - 1000 / 60;
  const elapsed = now - state.last;
  if (cap === 30 && elapsed < 1000 / 30 - 4) return;
  state.last = now;
  const dt = Math.min(0.05, elapsed / 1000);
  state.frames++; state.fpsT += elapsed;
  if (state.fpsT >= 500) { state.fps = Math.round(state.frames * 1000 / state.fpsT); state.frames = 0; state.fpsT = 0; }

  if (state.paused) {
    // Esc / P resumes when no sub-screen is open on top of the pause menu
    if (input.takePause() && !document.querySelector('.screen, .modal-back')) resume();
  } else if (input.takePause()) pause();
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
