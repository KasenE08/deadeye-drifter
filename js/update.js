// Auto-update system.
// - version.json is fetched network-first (never cached) on launch, on return to
//   foreground, and every few minutes.
// - registration.update() pulls the new service worker, which precaches in the
//   background and then waits.
// - A pop-up offers UPDATE NOW / LATER. Mid-run, a banner is shown instead and
//   the update applies when the run ends (flushDeferred()).
import { APP_VERSION } from './version.js';
import { el, modal, toast } from './ui/dom.js';

const CHECK_EVERY_MS = 3 * 60 * 1000;
const LATER_SNOOZE_MS = 10 * 60 * 1000;

const state = {
  reg: null,
  pending: null,        // version.json payload of the newer version
  reloading: false,
  snoozedUntil: 0,
  popupOpen: false,
  deferred: false,      // update is waiting for the run to end
  isBlocked: () => false,
  beforeReload: [],
  checking: null,
  lastCheck: 0,
};

export function compareVersions(a, b) {
  const pa = String(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

/** Changelog entries newer than `from`, newest first. */
export function notesSince(vj, from) {
  return (vj.changelog || []).filter((c) => compareVersions(c.version, from) > 0);
}

export async function fetchVersionInfo() {
  const res = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
  if (!res.ok) throw new Error('version.json ' + res.status);
  const vj = await res.json();
  if (!vj || !vj.version) throw new Error('offline');
  return vj;
}

export function initUpdates({ isBlocked, beforeReload } = {}) {
  if (isBlocked) state.isBlocked = isBlocked;
  if (beforeReload) state.beforeReload.push(beforeReload);

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
      state.reg = reg;
    }).catch((e) => console.warn('SW register failed', e));
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (state.reloading) location.reload();
    });
  }

  checkForUpdate();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      state.snoozedUntil = 0; // coming back to the app re-offers a snoozed update
      checkForUpdate();
    }
  });
  setInterval(() => checkForUpdate(), CHECK_EVERY_MS);
  window.addEventListener('online', () => checkForUpdate());
}

/** @param {{manual?: boolean}} opts */
export function checkForUpdate(opts = {}) {
  if (state.checking) return state.checking;
  state.checking = (async () => {
    try {
      state.lastCheck = Date.now();
      const vj = await fetchVersionInfo();
      if (state.reg) state.reg.update().catch(() => {});
      if (compareVersions(vj.version, APP_VERSION) > 0) {
        state.pending = vj;
        await waitForWaitingWorker(20000);
        offer(opts.manual);
        return { update: true, version: vj.version };
      }
      if (opts.manual) toast(`You're up to date (v${APP_VERSION})`);
      return { update: false, version: vj.version };
    } catch (e) {
      if (opts.manual) toast('Could not check for updates (offline?)');
      return { update: false, error: String(e) };
    } finally {
      state.checking = null;
    }
  })();
  return state.checking;
}

async function waitForWaitingWorker(timeoutMs) {
  const reg = state.reg || (('serviceWorker' in navigator) ? await navigator.serviceWorker.getRegistration() : null);
  if (!reg) return null;
  state.reg = reg;
  if (reg.waiting) return reg.waiting;
  return new Promise((resolve) => {
    const done = () => { clearTimeout(timer); resolve(reg.waiting || null); };
    const timer = setTimeout(done, timeoutMs);
    const watch = (sw) => {
      if (!sw) return;
      sw.addEventListener('statechange', () => {
        if (sw.state === 'installed' || sw.state === 'redundant' || sw.state === 'activated') done();
      });
    };
    if (reg.installing) watch(reg.installing);
    reg.addEventListener('updatefound', () => watch(reg.installing));
    reg.update().catch(() => {});
  });
}

function offer(manual) {
  if (!state.pending) return;
  if (state.isBlocked()) { showDeferredBanner(); return; }
  if (!manual && Date.now() < state.snoozedUntil) return;
  showPopup();
}

function showPopup() {
  if (state.popupOpen) return;
  const vj = state.pending;
  state.popupOpen = true;
  const notes = notesSince(vj, APP_VERSION);
  const list = el('div', { class: 'upd-notes' }, notes.flatMap((c) => [
    el('div', { class: 'upd-ver' }, `v${c.version}`),
    el('ul', {}, c.notes.map((n) => el('li', {}, n))),
  ]));
  const m = modal({
    id: 'update-popup',
    title: `UPDATE READY — v${vj.version}`,
    body: [el('p', { class: 'upd-sub' }, `You have v${APP_VERSION}. Your save is kept.`), list],
    buttons: [
      { label: 'LATER', id: 'upd-later', onClick: () => { state.snoozedUntil = Date.now() + LATER_SNOOZE_MS; close(); } },
      { label: 'UPDATE NOW', id: 'upd-now', primary: true, onClick: () => applyUpdate() },
    ],
  });
  function close() { state.popupOpen = false; m.close(); }
}

function showDeferredBanner() {
  if (state.deferred) return;
  state.deferred = true;
  const b = el('div', { id: 'update-banner', class: 'upd-banner' }, `UPDATE v${state.pending.version} READY • INSTALLS AFTER THIS RUN`);
  document.body.appendChild(b);
}

/** Called by the game when a run ends. Applies a deferred update. */
export function flushDeferred() {
  if (!state.deferred || !state.pending) return false;
  applyUpdate();
  return true;
}

export async function applyUpdate() {
  for (const fn of state.beforeReload) { try { await fn(); } catch (e) { console.warn(e); } }
  state.reloading = true;
  const reg = state.reg || (('serviceWorker' in navigator) ? await navigator.serviceWorker.getRegistration() : null);
  const waiting = reg && reg.waiting;
  if (waiting) {
    waiting.postMessage({ type: 'SKIP_WAITING' });
    setTimeout(() => location.reload(), 4000); // fallback if controllerchange never fires
  } else {
    // No waiting worker (install failed or SW unsupported): drop the old cache so
    // the reload fetches the new files from the network. localStorage is untouched.
    try {
      if (reg) await reg.unregister();
      if (window.caches) for (const k of await caches.keys()) if (k.startsWith('deadeye-')) await caches.delete(k);
    } catch (e) { console.warn(e); }
    location.reload();
  }
}

export function updateState() {
  return {
    current: APP_VERSION,
    pending: state.pending && state.pending.version,
    deferred: state.deferred,
    popupOpen: state.popupOpen,
    lastCheck: state.lastCheck,
    hasWaiting: !!(state.reg && state.reg.waiting),
  };
}
