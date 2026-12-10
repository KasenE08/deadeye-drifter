// App boot (Phase 1 shell): save load + migration, update system, animated
// title backdrop, rotate-your-phone screen, What's New.
import { APP_VERSION } from './version.js';
import { initUpdates, checkForUpdate, fetchVersionInfo, notesSince, updateState, flushDeferred } from './update.js';
import * as Save from './meta/save.js';
import { el, modal, toast } from './ui/dom.js';
import { styleById } from './data/styles.js';
import { Vista, SETTINGS } from './gallery/scenes.js';
import { buildSprite, ctx2d } from './engine/pixel.js';
import { PHONE } from './data/sprites.js';

const state = { save: null, inRun: false };

function boot() {
  // Save: load (runs migrations), note version change, persist.
  state.save = Save.load();
  const prev = state.save.lastSeenVersion;
  if (prev && prev !== APP_VERSION) {
    Save.pushBackup(state.save, 'pre-update ' + prev);
    setTimeout(() => toast(`Updated to v${APP_VERSION}`), 600);
  }
  state.save.lastSeenVersion = APP_VERSION;
  Save.save(state.save);

  document.getElementById('ver').textContent = 'v' + APP_VERSION;
  document.getElementById('btn-check').addEventListener('click', () => checkForUpdate({ manual: true }));
  document.getElementById('btn-news').addEventListener('click', showWhatsNew);
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());

  initUpdates({
    isBlocked: () => state.inRun,
    beforeReload: () => { Save.save(state.save); },
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') Save.save(state.save); });

  startBackdrop();
  drawRotate();

  // test / debug hooks
  window.__dd = {
    get save() { return state.save; },
    Save,
    update: updateState,
    check: (o) => checkForUpdate(o),
    setInRun(v) { state.inRun = v; if (!v) flushDeferred(); },
  };
}

async function showWhatsNew() {
  let vj;
  try { vj = await fetchVersionInfo(); } catch { vj = null; }
  const entries = vj ? vj.changelog : [{ version: APP_VERSION, notes: ['Offline: changelog unavailable'] }];
  const body = el('div', { class: 'upd-notes' }, entries.flatMap((c) => [
    el('div', { class: 'upd-ver' }, `v${c.version}${c.date ? ' · ' + c.date : ''}`),
    el('ul', {}, c.notes.map((n) => el('li', {}, n))),
  ]));
  const m = modal({ id: 'whats-new', title: "WHAT'S NEW", body: el('div', { class: 'whats-new' }, body), buttons: [{ label: 'CLOSE', primary: true, onClick: () => m.close() }] });
}

/** Integer-scaled low-res backdrop: internal height ~180-216 px, fills width. */
function startBackdrop() {
  const cv = document.getElementById('bg');
  const cx = ctx2d(cv);
  const style = styleById('snes');
  let vista = null, idx = 0, built = '';
  const resize = () => {
    const scale = Math.max(1, Math.floor(window.innerHeight / 180));
    const w = Math.ceil(window.innerWidth / scale), h = Math.ceil(window.innerHeight / scale);
    const key = w + 'x' + h + SETTINGS[idx];
    if (key === built) return;
    built = key;
    cv.width = w; cv.height = h; ctx2d(cv);
    vista = new Vista(style, SETTINGS[idx], w, h);
  };
  window.addEventListener('resize', resize);
  resize();
  setInterval(() => { idx = (idx + 1) % SETTINGS.length; built = ''; resize(); }, 12000);
  const t0 = performance.now();
  const frame = (now) => {
    if (!document.hidden && vista) vista.draw(cx, Math.max(0, (now - t0) / 1000));
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

function drawRotate() {
  const cv = document.getElementById('rotate-cv');
  const cx = ctx2d(cv);
  const st = styleById('snes');
  const p = buildSprite(PHONE.portrait, st, { key: 'phone-p' });
  const l = buildSprite(PHONE.landscape, st, { key: 'phone-l' });
  let f = 0;
  setInterval(() => {
    cx.clearRect(0, 0, cv.width, cv.height);
    const s = f % 2 ? l : p;
    cx.drawImage(s.c, (cv.width - s.w) >> 1, ((cv.height - s.h) >> 1));
    // curved arrow
    cx.fillStyle = '#f2b636';
    const arc = [[38, 6], [40, 7], [41, 9], [42, 11], [42, 13], [41, 15]];
    for (const [x, y] of arc) cx.fillRect(x, y, 2, 2);
    cx.fillRect(38, 15, 6, 2); cx.fillRect(40, 13, 2, 2);
    f++;
  }, 800);
}

boot();
