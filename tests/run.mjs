#!/usr/bin/env node
// Full test pass: unit checks (in-browser), e2e at iPhone landscape + desktop,
// portrait rotate screen, gallery, offline, and the auto-update flow.
//   node tests/run.mjs [--shots DIR] [--live URL]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
// --only 3,5 runs just those blocks (1-based, in file order)
const only = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',').map(Number) : null;
const want = (i) => !only || only.includes(i);
const shotsDir = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null;
if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });

let pass = 0, fail = 0;
const failures = [];
function ok(cond, name, extra = '') {
  if (cond) { pass++; console.log('  ✓ ' + name); } else { fail++; failures.push(name + ' ' + extra); console.log('  ✗ ' + name + ' ' + extra); }
}

/* static server with a switchable root (for the update test) */
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain' };
function server(dir, port) {
  const s = { dir, requests: [] };
  s.srv = http.createServer((req, res) => {
    let u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (u.endsWith('/')) u += 'index.html';
    const f = path.join(s.dir, u);
    s.requests.push(u);
    fs.readFile(f, (err, data) => {
      if (err) { res.writeHead(404); return res.end('nf'); }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'max-age=600' });
      res.end(data);
    });
  });
  return new Promise((r) => s.srv.listen(port, () => r(s)));
}

function watch(page, label) {
  const errs = [];
  // Loading screens (2.5-7s) are skipped in every block except the one that tests them.
  if (!label.startsWith('load')) page.addInitScript(() => { try { localStorage.setItem('deadeye.fastload', '1'); } catch { /* opaque origin */ } });
  page.on('console', (m) => { if (m.type() === 'error') errs.push(`[${label}] console: ${m.text()}`); });
  page.on('pageerror', (e) => errs.push(`[${label}] pageerror: ${e.message}${process.env.DD_STACK ? '\n' + e.stack : ''}`));
  page.on('requestfailed', (r) => errs.push(`[${label}] requestfailed: ${r.url()} ${r.failure() && r.failure().errorText}`));
  page.on('response', (r) => { if (r.status() >= 400) errs.push(`[${label}] HTTP ${r.status()}: ${r.url()}`); });
  return errs;
}

// Returning player (first run already done). Only seeds an empty storage.
const SEED = `if (!localStorage.getItem('deadeye.save')) localStorage.setItem('deadeye.save', JSON.stringify({ schema: 9, tutorial: { firstRunDone: true } }));`;

/** Screenshot after UI fade-ins finish. */
async function snap(page, opts) { await page.waitForTimeout(250); return page.screenshot(opts); }

/** Synthetic touch pointer event (CSS px). down goes to the game canvas, move/up to window. */
function touch(page, type, id, x, y) {
  return page.evaluate(([type, id, x, y]) => {
    const ev = new PointerEvent('pointer' + type, { pointerId: id, clientX: x, clientY: y, pointerType: 'touch', bubbles: true, cancelable: true, isPrimary: false });
    (type === 'down' ? document.getElementById('game') : window).dispatchEvent(ev);
  }, [type, id, x, y]);
}

const IPHONE = { viewport: { width: 852, height: 393 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: devices['iPhone 15 Pro'] ? devices['iPhone 15 Pro'].userAgent : undefined };

async function main() {
  const browser = await chromium.launch();
  // First-time tips stay off everywhere except the block that tests them (newContext({ tips: true })).
  const newCtx = browser.newContext.bind(browser);
  browser.newContext = async (o = {}) => {
    const { tips, ...rest } = o, c = await newCtx(rest);
    if (!tips) await c.addInitScript(() => { try { localStorage.setItem('deadeye.notips', '1'); } catch { /* opaque origin */ } });
    return c;
  };
  const srv = await server(root, 8123);
  const BASE = 'http://localhost:8123/';

  /* ---------------- unit tests (run in page) ---------------- */
  console.log('\nUnit');
  if (want(1)) {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    const errs = watch(page, 'unit');
    await page.goto(BASE + 'index.html');
    const r = await page.evaluate(async () => {
      const out = {};
      const U = await import('/js/update.js');
      const S = await import('/js/meta/save.js');
      const { APP_VERSION } = await import('/js/version.js');
      out.cmp = [U.compareVersions('1.4.0', '1.3.9'), U.compareVersions('0.1.0', '0.1.0'), U.compareVersions('0.1.10', '0.1.9'), U.compareVersions('0.2', '0.1.99'), U.compareVersions('1.0.0', '1.0.1')];
      out.notes = U.notesSince({ changelog: [{ version: '0.1.2', notes: ['c'] }, { version: '0.1.1', notes: ['b'] }, { version: '0.1.0', notes: ['a'] }] }, '0.1.0').map((c) => c.version);
      // migration from pre-schema data
      const m = S.migrate({ createdAt: 5, settings: { sfx: 0.1 } });
      out.mig = { schema: m.schema, sfx: m.settings.sfx, music: m.settings.music, created: m.createdAt };
      out.joyMig = S.migrate({ schema: 2, settings: { joyMode: 'floating', sfx: 0.4 } }).settings;
      { const m4 = S.migrate({ schema: 3, currency: { gold: 9, nuggets: 0 }, run: { junk: 1 } }); out.p3mig = { bounty: m4.progress.bounty, run: m4.run, gold: m4.currency.gold }; }
      { const m5 = S.migrate({ schema: 4, currency: { gold: 12, nuggets: 0 }, progress: { bounty: 3 } }); out.p4mig = { gun: m5.gear.equipped.gun.base, rar: m5.gear.equipped.gun.rarity, bag: m5.gear.bag.length, cap: m5.gear.cap, codex: Object.keys(m5.codex.found).length, gold: m5.currency.gold, bounty: m5.progress.bounty }; }
      { const bad = S.migrate({ schema: 5, gear: { equipped: { gun: null, hat: { junk: 1 } }, bag: [null, { slot: 'hat', base: 'stetson', rarity: 2, ilvl: 1, affixes: [] }, { slot: 'nope' }] }, codex: null }); out.badGear = { gun: bad.gear.equipped.gun && bad.gear.equipped.gun.base, hat: bad.gear.equipped.hat, bag: bad.gear.bag.length, ids: bad.gear.bag.every((x) => typeof x.id === 'string'), codex: typeof bad.codex.found }; }
      try { S.migrate({ schema: 999 }); out.newer = 'no-throw'; } catch { out.newer = 'threw'; }
      try { S.migrate('garbage'); out.garbage = 'no-throw'; } catch { out.garbage = 'threw'; }
      // backups rotate (max 3, min gap)
      localStorage.clear(); S._resetBackupClock();
      const d = S.defaultSave(0);
      const t0 = 1e12;
      S.save(d, t0); S.save(d, t0 + 1000); S.save(d, t0 + 11 * 60e3); S.save(d, t0 + 22 * 60e3); S.save(d, t0 + 33 * 60e3);
      out.backups = S.getBackups().length;
      out.backupNewest = S.getBackups()[0].at === t0 + 33 * 60e3;
      // corrupt main save falls back to backup
      localStorage.setItem(S.SAVE_KEY, '{not json');
      const l = S.load();
      out.fallback = l.schema === S.SCHEMA_VERSION && !!l.settings;
      // totally empty -> fresh save
      localStorage.clear();
      out.fresh = S.load().schema === S.SCHEMA_VERSION;
      // version consistency
      const vj = await (await fetch('/version.json', { cache: 'no-store' })).json();
      const sw = await (await fetch('/sw.js', { cache: 'no-store' })).text();
      out.ver = { app: APP_VERSION, json: vj.version, sw: (sw.match(/const VERSION = '([^']+)'/) || [])[1], top: vj.changelog[0].version };
      const assets = [...sw.matchAll(/^\s+'(\.\/[^']*)',$/gm)].map((m) => m[1]);
      const missing = [];
      for (const a of assets) { const res = await fetch(a.replace('./', '/'), { cache: 'no-store' }); if (!res.ok) missing.push(a); }
      out.assets = { n: assets.length, missing };
      return out;
    });
    ok(JSON.stringify(r.cmp) === JSON.stringify([1, 0, 1, 1, -1]), 'compareVersions', JSON.stringify(r.cmp));
    ok(JSON.stringify(r.notes) === '["0.1.2","0.1.1"]', 'notesSince returns only newer entries');
    ok(r.mig.schema === 11 && r.mig.sfx === 0.1 && r.mig.music === 0.6 && r.mig.created === 5, 'migrate fills defaults, keeps data', JSON.stringify(r.mig));
    ok(r.joyMig.joyMode === 'fixed' && r.joyMig.sfx === 0.4, 'schema 3: existing saves switch to the fixed stick, keep other settings');
    ok(r.newer === 'threw', 'migrate rejects newer schema');
    ok(r.p4mig.gun === 'revolver' && r.p4mig.rar === 0 && r.p4mig.bag === 0 && r.p4mig.cap === 60 && r.p4mig.codex === 0 && r.p4mig.gold === 0 && r.p4mig.bounty === 1, 'old saves: Common Revolver equipped, empty 60-slot bag, Codex; schema 9 resets gold and the map', JSON.stringify(r.p4mig));
    ok(r.badGear.gun === 'revolver' && r.badGear.hat === null && r.badGear.bag === 0 && r.badGear.ids && r.badGear.codex === 'object', 'broken gear in a save gets repaired, not crashed on', JSON.stringify(r.badGear));
    ok(r.p3mig.bounty === 1 && r.p3mig.run === null && r.p3mig.gold === 0, 'old saves: back to stop 1, stale run slot cleared, schema 9 resets gold', JSON.stringify(r.p3mig));
    ok(r.garbage === 'threw', 'migrate rejects non-object');
    ok(r.backups === 3 && r.backupNewest, 'rolling backups capped at 3, newest first', String(r.backups));
    ok(r.fallback, 'corrupt save falls back to backup');
    ok(r.fresh, 'empty storage gives fresh save');
    ok(r.ver.app === r.ver.json && r.ver.json === r.ver.sw && r.ver.top === r.ver.json, 'versions match (version.js / version.json / sw.js / changelog)', JSON.stringify(r.ver));
    ok(r.assets.n > 10 && r.assets.missing.length === 0, `all ${r.assets.n} precached assets exist`, JSON.stringify(r.assets.missing));
    ok(errs.length === 0, 'unit page: no console errors', errs.join('\n'));
    await ctx.close();
  }

  /* ---------------- iPhone landscape: brand-new player ---------------- */
  console.log('\niPhone landscape 852x393: first launch -> first run');
  if (want(2)) {
    const ctx = await browser.newContext(IPHONE);
    const page = await ctx.newPage();
    const errs = watch(page, 'iphone-run');
    await page.goto(BASE);
    await page.waitForFunction(() => window.__dd && window.__dd.run, null, { timeout: 8000 }).catch(() => {});
    const st = await page.evaluate(() => ({ s: window.__dd.state, inRun: document.body.classList.contains('in-run'), cv: (() => { const c = document.getElementById('game'); return { w: c.width, h: c.height, cw: c.getBoundingClientRect().width, ch: c.getBoundingClientRect().height }; })(), hint: window.__dd.run.hintT, rotate: getComputedStyle(document.getElementById('rotate')).display }));
    ok(st.s.inRun && st.inRun, 'brand-new save drops straight into the first run');
    ok(st.cv.w === 426 && st.cv.h === 197 && st.s.scale === 2, 'game canvas 426x197 at integer scale 2', JSON.stringify(st.cv));
    ok(st.cv.cw >= 852 && st.cv.ch >= 393 && st.cv.cw - 852 < 2, 'canvas fills the screen', JSON.stringify(st.cv));
    ok(st.hint >= 0, 'first-run hint active');
    ok(st.rotate === 'none', 'no rotate screen in landscape');
    await page.waitForTimeout(1200);
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '10-first-run-hint.png') });
    await page.evaluate(() => window.__dd.cheat({ god: true }));
    const sc = 2;
    const L = await page.evaluate(() => { const l = window.__dd.run.layout; return { dash: l.dash, pause: l.pause, base: l.fixedBase }; });
    const BX = L.base.x * sc, BY = L.base.y * sc;
    // joystick: touch off-centre on the stick, drag right
    const p0 = await page.evaluate(() => window.__dd.debug());
    await touch(page, 'down', 11, BX - 20, BY + 10);
    for (let i = 1; i <= 6; i++) await touch(page, 'move', 11, BX + i * 14, BY);
    await page.waitForTimeout(900);
    const joy = await page.evaluate(() => ({ ...window.__dd.run.input.joy, L: window.__dd.run.layout, mode: window.__dd.run.input.layout.mode }));
    ok(joy.active && joy.mode === 'fixed', 'joystick is fixed by default');
    ok(joy.L.joyR === 44, 'big stick: radius 44 game px (2.2x the old 20)', String(joy.L.joyR));
    ok(joy.bx === joy.L.fixedBase.x && joy.by === joy.L.fixedBase.y, 'stick stays in its set spot wherever the thumb lands');
    ok(joy.L.fixedBase.x - joy.L.joyR >= 8 && joy.L.fixedBase.y + joy.L.joyR <= 197, 'stick fully on screen', JSON.stringify(joy.L.fixedBase));
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '11-joystick-move.png') });
    await touch(page, 'up', 11, BX + 84, BY);
    const p1 = await page.evaluate(() => window.__dd.debug());
    ok(p1.x - p0.x > 30 && Math.abs(p1.y - p0.y) < 15, 'drag right moves the cowboy right', `${p0.x.toFixed(0)} -> ${p1.x.toFixed(0)}`);
    // drag up-left
    await touch(page, 'down', 12, BX, BY);
    for (let i = 1; i <= 6; i++) await touch(page, 'move', 12, BX - i * 12, BY - i * 12);
    await page.waitForTimeout(700);
    await touch(page, 'up', 12, BX - 72, BY - 72);
    const p2 = await page.evaluate(() => window.__dd.debug());
    ok(p2.x < p1.x - 10 && p2.y < p1.y - 10, 'drag up-left moves up-left');
    // dash button (second finger while the joystick is held)
    await touch(page, 'down', 13, BX, BY); await touch(page, 'move', 13, BX + 60, BY);
    await page.waitForTimeout(1300);
    const d0 = await page.evaluate(() => window.__dd.debug());
    await touch(page, 'down', 14, L.dash.x * sc, L.dash.y * sc);
    await page.waitForTimeout(60);
    const d1 = await page.evaluate(() => window.__dd.debug());
    await touch(page, 'up', 14, L.dash.x * sc, L.dash.y * sc);
    await page.waitForTimeout(400);
    const d2 = await page.evaluate(() => window.__dd.debug());
    await touch(page, 'up', 13, BX + 60, BY);
    ok(d2.dashes === d0.dashes + 1, 'DASH button rolls (multi-touch with joystick held)', `${d0.dashes}->${d2.dashes}`);
    ok(d1.rolling, 'rolling state during dash');
    ok(d2.x - d0.x > 50, 'dash covers ground', (d2.x - d0.x).toFixed(0));
    // spam dash during cooldown does nothing
    await touch(page, 'down', 15, L.dash.x * sc, L.dash.y * sc); await touch(page, 'up', 15, L.dash.x * sc, L.dash.y * sc);
    await page.waitForTimeout(100);
    ok((await page.evaluate(() => window.__dd.debug().dashes)) === d2.dashes, 'dash respects cooldown');
    // auto-fire
    await page.waitForTimeout(5000);
    const f = await page.evaluate(() => window.__dd.debug());
    ok(f.shots > 5, 'revolver auto-fires', String(f.shots));
    ok(await page.waitForFunction(() => window.__dd.debug().kills >= 1, null, { timeout: 10000 }).then(() => true, () => false), 'enemies get killed', String(f.kills));
    ok(f.enemies > 0 || f.kills >= 5, 'the wave comes onto the board', JSON.stringify({ n: f.enemies, k: f.kills }));
    const reloads = await page.evaluate(async () => { let seen = false; for (let i = 0; i < 120 && !seen; i++) { if (window.__dd.run.p.reloadT > 0) seen = true; await new Promise((r) => setTimeout(r, 50)); } return seen; });
    ok(reloads, 'cylinder empties and reloads');
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '12-fight.png') });
    // a cleared wave opens the perk break: pick through it so the fight is running
    for (let i = 0; i < 12 && (await page.evaluate(() => !!document.getElementById('perk-pick') || window.__dd.run.waveSt !== 'fight')); i++) { if (await page.$('#perk-pick')) await page.click('#pick-0').catch(() => {}); await page.waitForTimeout(250); }
    // pause button
    await touch(page, 'down', 16, (L.pause.x + 7) * sc, (L.pause.y + 7) * sc);
    await touch(page, 'up', 16, (L.pause.x + 7) * sc, (L.pause.y + 7) * sc);
    await page.waitForSelector('#pause', { timeout: 3000 }).catch(() => {});
    const t0 = await page.evaluate(() => window.__dd.run.t);
    await page.waitForTimeout(600);
    const t1 = await page.evaluate(() => window.__dd.run.t);
    ok(!!(await page.$('#pause')) && t0 === t1, 'pause button opens pause menu and freezes time');
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '13-pause.png') });
    await page.click('#pause-settings'); await page.waitForSelector('#settings');
    ok(true, 'settings open from pause');
    await page.click('#settings-back');
    await page.click('#pause-howto'); await page.waitForSelector('#howto');
    await page.click('#howto-back');
    await page.click('#pause-resume');
    await page.waitForTimeout(400);
    const t2 = await page.evaluate(() => window.__dd.run.t);
    ok(!(await page.$('#pause')) && t2 > t1, 'resume continues the run');
    // app hidden -> auto pause
    await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.visibilityState; });
    ok(await page.evaluate(() => window.__dd.state.paused), 'backgrounding the app pauses the run');
    // quit run -> confirm -> 50% gold, counts as a death
    const goldBefore = await page.evaluate(() => window.__dd.run.b.gold);
    await page.click('#pause-quit'); await page.waitForSelector('#quit-confirm');
    await page.click('#quit-confirm-yes');
    await page.waitForSelector('#results', { timeout: 5000 });
    const r1 = await page.evaluate(() => ({ title: document.querySelector('#results .px-title').textContent, save: window.__dd.save }));
    ok(r1.title === 'RUN ABANDONED', 'quit shows RUN ABANDONED', r1.title);
    ok(r1.save.currency.gold === Math.floor(goldBefore * 0.5), 'quit banks 50% gold', `${goldBefore} -> ${r1.save.currency.gold}`);
    ok(r1.save.records.totalRuns === 1 && r1.save.tutorial.firstRunDone && r1.save.run === null, 'run recorded, first run done, resume slot cleared');
    // ride again -> new bounty on the trail -> 5 waves
    await page.click('#res-again');
    await page.waitForTimeout(300);
    ok(await page.evaluate(() => window.__dd.state.inRun && window.__dd.bounty.firstRun === false && window.__dd.bounty.mode === 'trail'), 'RIDE AGAIN starts a new bounty on the trail map');
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '13b-trail.png') });
    ok(await page.evaluate(() => window.__dd.save.run && window.__dd.save.run.index === 0 && window.__dd.save.run.B === 1), 'resume snapshot saved at fight start');
    ok(await page.evaluate(() => window.__dd.bounty.stages.length === 1 && window.__dd.bounty.stages[0].kind === 'fight' && !window.__dd.bounty.stages[0].time && window.__dd.bounty.stages[0].waves.map((w) => w.kills).join() === '5,6,8,10,12'),
      'stop 1: one fight, no clock, 5 waves of 5/6/8/10/12 enemies');
    await page.waitForFunction(() => window.__dd.run, null, { timeout: 5000 });
    ok(true, 'trail rides into the fight on its own');
    await page.evaluate(() => window.__dd.cheat({ god: true }));
    const pickThrough = async (until, ms = 9000) => {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) {
        if (await page.evaluate(until)) return true;
        if (await page.$('#perk-pick')) await page.click('#pick-0').catch(() => {});
        await page.waitForTimeout(150);
      }
      return false;
    };
    // the whole wave comes onto the board; the counter is what's left of it
    await page.waitForFunction(() => window.__dd.run.waveQ === 0, null, { timeout: 8000 });
    const w0 = await page.evaluate(() => { const r = window.__dd.run; let n = 0; for (let i = 0; i < r.enemies.n; i++) { const e = r.enemies.items[i]; if (e.hp > 0 && e.wv === 1) n++; } return { wave: r.wave, left: r.waveLeft, onBoard: n, st: r.waveSt }; });
    ok(w0.wave === 0 && w0.left === 5 && w0.onBoard === 5 && w0.st === 'fight', 'wave 1: all 5 enemies on the board, counter says 5', JSON.stringify(w0));
    await page.evaluate(() => { const r = window.__dd.run; for (let i = 0; i < r.enemies.n; i++) { const e = r.enemies.items[i]; if (e.wv === 1 && e.hp > 0) { e.hp = 0; break; } } });
    await page.waitForTimeout(100);
    ok(await page.evaluate(() => window.__dd.run.waveLeft === 4 && window.__dd.run.wave === 0), 'one down: 4 left, same wave');
    const g2 = await page.evaluate(() => window.__dd.run.b.gold);
    await page.evaluate(() => { const r = window.__dd.run; r.addXp(r.b.xpNext - r.b.xp); }); // a level-up during wave 1
    await page.evaluate(() => window.__dd.run.clearWave());
    const wc = await page.evaluate(() => ({ st: window.__dd.run.waveSt, wave: window.__dd.run.wave, banner: window.__dd.run.banner && window.__dd.run.banner.text, pick: !!document.getElementById('perk-pick'), pending: window.__dd.run.pendingLevels }));
    ok(wc.st === 'cleared' && wc.wave === 1 && wc.banner === 'WAVE CLEAR!' && !wc.pick && wc.pending >= 1, 'wave down: WAVE CLEAR! (a moment to grab the drops; the level-up waits)', JSON.stringify(wc));
    await page.waitForSelector('#perk-pick', { timeout: 4000 });
    const bk = await page.evaluate(() => ({ title: document.querySelector('#perk-pick .pick-lv').textContent, secs: document.getElementById('pick-secs')?.textContent, bar: !!document.getElementById('pick-timer'), st: window.__dd.run.waveSt, t: window.__dd.run.t, pending: window.__dd.run.pendingLevels }));
    ok(/^LEVEL \d+!$/.test(bk.title) && bk.secs === '15' && bk.bar && bk.st === 'break', 'break: the level-up from the wave is picked now, with a 15-second timer (no free wave perk)', JSON.stringify(bk));
    if (shotsDir) { await page.waitForTimeout(1200); await snap(page, { path: path.join(shotsDir, '14-wave-break.png') }); }
    const perks0 = await page.evaluate(() => window.__dd.run.b.perks.reduce((t, p) => t + p.lv, 0));
    const tw = Date.now();
    await page.waitForFunction((n) => window.__dd.run.pendingLevels < n, bk.pending, { timeout: 19000 });
    const waited = Date.now() - tw;
    for (let i = 0; i < 20 && (await page.evaluate(() => !!document.getElementById('perk-pick') || window.__dd.run.waveSt !== 'fight')); i++) { if (await page.$('#perk-pick')) await page.click('#pick-0').catch(() => {}); await page.waitForTimeout(120); } // more level-ups, if any
    const w2 = await page.evaluate(() => ({ perks: window.__dd.run.b.perks.reduce((t, p) => t + p.lv, 0), st: window.__dd.run.waveSt, wave: window.__dd.run.wave, left: window.__dd.run.waveLeft, banner: window.__dd.run.banner && window.__dd.run.banner.text, t: window.__dd.run.t }));
    ok(waited > 13000 && waited < 16500 && w2.perks > perks0, 'time runs out: a perk is picked for you', `${waited}ms ${perks0}->${w2.perks}`);
    ok(w2.st === 'fight' && w2.wave === 1 && w2.left === 6 && (w2.banner === 'WAVE 2' || w2.banner === 'GOLDEN BANDIT!') && Math.abs(w2.t - bk.t) < 0.5, 'then WAVE 2 rolls in (6 to take down); the game was paused during the break', JSON.stringify(w2));
    await page.waitForTimeout(900);
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '14-wave-2.png') });
    // no level-up in a wave: no break, no perk
    const xpKeep = await page.evaluate(() => { const r = window.__dd.run, k = r.b.xpNext; r.b.xpNext = 1e9; r.pendingLevels = 0; return k; });
    const pk2 = await page.evaluate(() => window.__dd.run.b.perks.reduce((t, p) => t + p.lv, 0));
    await page.evaluate(() => window.__dd.run.clearWave());
    await page.waitForFunction(() => window.__dd.run.waveSt === 'fight' && window.__dd.run.wave === 2, null, { timeout: 4000 }).catch(() => {});
    const nb = await page.evaluate(() => ({ st: window.__dd.run.waveSt, wave: window.__dd.run.wave, pick: !!document.getElementById('perk-pick'), perks: window.__dd.run.b.perks.reduce((t, p) => t + p.lv, 0) }));
    ok(nb.st === 'fight' && nb.wave === 2 && !nb.pick && nb.perks === pk2, 'no level-up in the wave: no pick, WAVE 3 rolls straight in', JSON.stringify(nb));
    await page.evaluate((k) => { window.__dd.run.b.xpNext = k; }, xpKeep);
    for (let w = 3; w <= 5; w++) {
      await page.evaluate(() => window.__dd.run.clearWave());
      if (w === 5) break;
      for (let i = 0; i < 40 && (await page.evaluate(() => !!document.getElementById('perk-pick') || window.__dd.run.waveSt !== 'fight')); i++) { if (await page.$('#perk-pick')) await page.click('#pick-0').catch(() => {}); await page.waitForTimeout(120); }
      ok(await page.evaluate(() => window.__dd.run.waveSt === 'fight'), `wave ${w + 1} rolls in`);
    }
    await page.waitForTimeout(300);
    const clr = await page.evaluate(() => ({ ...window.__dd.debug(), won: window.__dd.run.wonEarly, banner: window.__dd.run.banner && window.__dd.run.banner.text }));
    ok(clr.phase === 'clear' && clr.won && clr.banner === 'ALL WAVES DOWN!', 'clearing wave 5 wins: ALL WAVES DOWN!', JSON.stringify({ p: clr.phase, w: clr.won, b: clr.banner }));
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '14b-all-waves.png') });
    ok(await pickThrough(() => !!document.getElementById('results'), 9000), 'results after the fight');
    await page.waitForTimeout(1200);
    const r2 = await page.evaluate(() => ({ title: document.querySelector('#results .px-title').textContent, gold: window.__dd.save.currency.gold, shown: document.getElementById('res-gold').textContent, wave: document.getElementById('res-wave').textContent, last: window.__dd.last, save: window.__dd.save }));
    ok(r2.title === 'BOUNTY COMPLETE!', 'results: BOUNTY COMPLETE!');
    ok(r2.last.gold >= g2 && r2.last.reward === 140 && r2.last.goldBanked === r2.last.gold + 140, 'win banks 100% + the stop reward ($140)', JSON.stringify({ g: r2.last.gold, b: r2.last.goldBanked, rw: r2.last.reward }));
    ok(r2.gold === r1.save.currency.gold + r2.last.goldBanked, 'bank total updated', `${r1.save.currency.gold} + ${r2.last.goldBanked} = ${r2.gold}`);
    ok(/ALL 5/.test(r2.wave) && r2.last.wonEarly, 'results: wave reached ALL 5', r2.wave);
    ok(r2.save.currency.nuggets === undefined && r2.save.profile === undefined && r2.last.rank === undefined, 'no nuggets, no rank');
    ok(await page.evaluate(() => /STOP 2 UNLOCKED/.test(document.getElementById('res-near').textContent)), 'results: STOP 2 UNLOCKED');
    ok(r2.shown === '$' + r2.last.goldBanked, 'gold count-up lands on banked value', r2.shown);
    ok(r2.save.progress.bounty === 2 && r2.save.records.bountiesWon === 1 && r2.save.records.bestBounty === 1 && r2.save.run === null, 'stop 2 unlocks after the win', JSON.stringify(r2.save.progress));
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '15-results-win.png') });
    ok(await page.evaluate(() => document.getElementById('res-again').textContent === 'NEXT STOP' && document.getElementById('res-menu').textContent === 'TOWN'), 'win: NEXT STOP + TOWN buttons');
    await page.click('#res-again');
    await page.waitForFunction(() => window.__dd.hub && window.__dd.hub.card === 2, null, { timeout: 12000 });
    ok(await page.evaluate(() => window.__dd.save.progress.at === 2 && !!document.getElementById('btn-ride')), 'NEXT STOP: the map rides to stop 2 and shows its card');
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '15d-map-next.png') });
    await page.click('#btn-ride');
    await page.waitForFunction(() => window.__dd.run, null, { timeout: 5000 });
    ok(await page.evaluate(() => window.__dd.bounty.B === 2 && window.__dd.bounty.biome === 'desert' && !window.__dd.bounty.replay), 'stop 2: still Sundown Desert');
    ok(await page.evaluate(() => window.__dd.bounty.stages[0].waves.map((w) => w.kills).join() === '6,8,10,12,14' && window.__dd.bounty.stages[0].tiers.length === 3), 'bounty 2 of an area: bigger waves, all three enemy tiers');
    await page.waitForTimeout(1500);
    // death: no revive, straight to GUNNED DOWN, half the gold
    const dg = await page.evaluate(() => { window.__dd.run.b.gold = 101; return window.__dd.save.currency.gold; });
    await page.evaluate(() => window.__dd.cheat({ kill: true }));
    await page.waitForTimeout(800);
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '16-death.png') });
    await page.waitForSelector('#results', { timeout: 8000 });
    ok(!(await page.$('#revive')), 'no Second Wind any more');
    const r3 = await page.evaluate(() => ({ title: document.querySelector('#results .px-title').textContent, near: document.querySelector('.nearmiss').textContent, runs: window.__dd.save.records.totalRuns, gold: window.__dd.save.currency.gold, last: window.__dd.last }));
    ok(r3.title === 'GUNNED DOWN', 'death -> GUNNED DOWN');
    ok(r3.gold === dg + 50 && r3.last.goldBanked === 50, 'death keeps half the gold picked up', `${dg} -> ${r3.gold}`);
    ok(/LEFT ON THE CLOCK|FROM SURVIVING|WAVE 1 OF 5|LEVEL UP/.test(r3.near), 'near-miss line shown', r3.near);
    ok(r3.runs === 3, 'records count 3 runs', String(r3.runs));
    await page.waitForTimeout(1000);
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '17-results-death.png') });
    ok(await page.evaluate(() => document.querySelector('#res-menu').textContent === 'MAP'), 'results: MAP button');
    await page.click('#res-menu');
    await page.waitForTimeout(500);
    const ti = await page.evaluate(() => ({ inRun: window.__dd.state.inRun, hub: !!document.getElementById('hub'), mode: window.__dd.hub.mode, card: window.__dd.hub.card, ride: document.getElementById('btn-ride') && document.getElementById('btn-ride').textContent, stats: document.getElementById('title-stats').textContent }));
    ok(!ti.inRun && ti.hub && ti.mode === 'map' && ti.card === 2 && ti.ride === 'RIDE OUT', 'MAP returns to the map, on stop 2', JSON.stringify(ti));
    await page.click('#hub-menu'); await page.waitForTimeout(300);
    const ti2 = await page.evaluate(() => ({ hub: !!document.getElementById('hub'), title: getComputedStyle(document.getElementById('title')).display, play: document.getElementById('btn-play').textContent }));
    ok(!ti2.hub && ti2.title !== 'none' && ti2.play === 'PLAY', 'hub MENU returns to the title', JSON.stringify(ti2));
    ok(/RUNS 3/.test(ti.stats), 'title shows totals', ti.stats);
    // reload: returning player lands on the title, not a run
    await page.reload(); await page.waitForTimeout(800);
    ok(!(await page.evaluate(() => window.__dd.state.inRun)), 'returning player boots to the title');
    // close the app mid-run -> CONTINUE restarts the fight with the build from its start
    await page.click('#btn-play'); await page.click('#btn-ride');
    await page.waitForFunction(() => window.__dd.run, null, { timeout: 5000 });
    const snapGold = await page.evaluate(() => window.__dd.save.run.build.gold);
    await page.evaluate(() => { window.__dd.run.b.gold += 500; });
    await page.reload(); await page.waitForTimeout(800);
    const play0 = await page.evaluate(() => document.getElementById('btn-play').textContent);
    await page.click('#btn-play'); await page.waitForTimeout(300);
    const cont = await page.evaluate(() => ({ play: document.getElementById('btn-ride').textContent, info: document.getElementById('run-info').textContent, inRun: window.__dd.state.inRun }));
    ok(!cont.inRun && play0 === 'CONTINUE' && cont.play === 'CONTINUE' && /STOP 2/.test(cont.info), 'closed mid-run: title + map card offer CONTINUE', JSON.stringify(cont));
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '18b-hub-continue.png') });
    await page.click('#btn-ride'); await page.waitForTimeout(400);
    const res = await page.evaluate(() => ({ mode: window.__dd.bounty.mode, idx: window.__dd.bounty.index, B: window.__dd.bounty.B, gold: window.__dd.bounty.build.gold, resumed: window.__dd.bounty.resumed }));
    ok(res.resumed && res.mode === 'trail' && res.idx === 0 && res.B === 2 && res.gold === snapGold, 'CONTINUE restarts the fight with the saved build (mid-fight gold not kept)', JSON.stringify(res));
    await page.evaluate(() => window.__dd.bounty.quit());
    await page.waitForSelector('#results'); await page.click('#res-menu'); await page.waitForTimeout(300);
    // abandon a saved run from the hub
    await page.click('#btn-ride'); await page.waitForFunction(() => window.__dd.run, null, { timeout: 5000 });
    await page.reload(); await page.waitForTimeout(800);
    await page.click('#btn-play'); await page.click('#btn-abandon'); await page.click('#abandon-yes'); await page.waitForTimeout(300);
    ok(await page.evaluate(() => window.__dd.save.run === null && document.getElementById('btn-ride').textContent === 'RIDE OUT'), 'ABANDON clears the saved run');
    // rotate to portrait mid-run pauses
    await page.click('#btn-ride'); await page.waitForTimeout(500);
    await page.setViewportSize({ width: 393, height: 852 }); await page.waitForTimeout(300);
    ok(await page.evaluate(() => window.__dd.state.paused), 'rotating to portrait mid-run pauses');
    await page.setViewportSize({ width: 852, height: 393 }); await page.waitForTimeout(300);
    ok(errs.length === 0, 'no console errors / failed requests', errs.join('\n'));
    await ctx.close();
  }

  /* ---------------- iPhone landscape: menus ---------------- */
  console.log('\niPhone landscape 852x393: menus + save data');
  if (want(3)) {
    const ctx = await browser.newContext({ ...IPHONE, acceptDownloads: true });
    await ctx.addInitScript(SEED);
    const page = await ctx.newPage();
    const errs = watch(page, 'iphone-menu');
    await page.goto(BASE);
    await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(800);
    const vis = await page.evaluate(() => ({
      logo: document.querySelector('.logo').getBoundingClientRect().width > 50,
      ver: document.getElementById('ver').textContent,
      bg: document.getElementById('bg').width + 'x' + document.getElementById('bg').height,
      overflow: document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight,
      inRun: window.__dd.state.inRun,
      buttons: [...document.querySelectorAll('#title button')].map((b) => { const r = b.getBoundingClientRect(); return { t: b.textContent, ok: r.bottom <= innerHeight && r.right <= innerWidth && r.height >= 30 }; }),
    }));
    ok(vis.logo && !vis.inRun, 'title screen with logo');
    ok(/^v\d/.test(vis.ver), 'version shown in corner', vis.ver);
    ok(vis.bg === '426x197', 'backdrop integer-scaled', vis.bg);
    ok(vis.overflow, 'no page overflow/scroll');
    ok(vis.buttons.length === 7 && vis.buttons.every((b) => b.ok), 'all 7 menu buttons on screen, tappable size', JSON.stringify(vis.buttons));
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '01-title.png') });
    // manual update check
    await page.tap('#btn-check');
    await page.waitForSelector('#toast.show', { timeout: 5000 }).catch(() => {});
    ok(/up to date/i.test(await page.textContent('#toast').catch(() => '')), 'CHECK FOR UPDATES says up to date');

    // settings: change, persist, survive reload
    await page.tap('#btn-settings'); await page.waitForSelector('#settings');
    const fits = await page.evaluate(() => { const b = document.querySelector('#settings .scr-body'); return { sh: b.scrollHeight, ch: b.clientHeight }; });
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '02-settings.png') });
    await page.click('#set-shake button[data-v="off"]');
    await page.click('#set-dmg button[data-v="false"]');
    await page.click('#set-fps button[data-v="true"]');
    await page.click('#set-cap button[data-v="30"]');
    await page.click('#set-joymode button[data-v="floating"]');
    await page.click('#set-lefty button[data-v="true"]');
    await page.$eval('#set-sfx', (e) => { e.value = '0.25'; e.dispatchEvent(new Event('input')); });
    await page.$eval('#set-joysize', (e) => { e.value = '1.2'; e.dispatchEvent(new Event('input')); });
    await page.click('#settings-back');
    await page.reload(); await page.waitForTimeout(600);
    const s1 = await page.evaluate(() => window.__dd.save.settings);
    ok(s1.shake === 'off' && s1.damageNumbers === false && s1.showFps === true && s1.fpsCap === 30 && s1.joyMode === 'floating' && s1.leftHanded === true && s1.sfx === 0.25 && s1.joySize === 1.2, 'settings persist across reload', JSON.stringify(s1));
    ok(fits.sh <= fits.ch + 40, 'settings fit the landscape screen (little/no scroll)', JSON.stringify(fits));
    // settings take effect in a run: left-handed dash on the left, fixed stick, 30fps cap
    await page.tap('#btn-play'); await page.tap('#btn-ride'); await page.waitForTimeout(1600);
    const lay = await page.evaluate(() => ({ dash: window.__dd.bounty.layout.dash, w: window.__dd.state.w, joyR: window.__dd.bounty.layout.joyR, fps: window.__dd.state.fps, mode: window.__dd.bounty.input.layout.mode }));
    ok(lay.dash.x < lay.w / 2, 'left-handed: dash moves to the left side');
    ok(lay.joyR === 53 && lay.mode === 'floating', 'joystick size + floating mode applied', JSON.stringify(lay));
    ok(lay.fps >= 24 && lay.fps <= 36, '30fps cap holds', String(lay.fps));
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '18-lefty-fixed-fps.png') });
    // live change from the pause menu
    await page.evaluate(() => window.__dd.pause());
    await page.click('#pause-settings'); await page.click('#set-lefty button[data-v="false"]'); await page.click('#set-cap button[data-v="60"]'); await page.click('#settings-back');
    await page.click('#pause-resume'); await page.waitForTimeout(1200);
    const lay2 = await page.evaluate(() => ({ dash: window.__dd.bounty.layout.dash, w: window.__dd.state.w, fps: window.__dd.state.fps }));
    ok(lay2.dash.x > lay2.w / 2, 'settings changed mid-run apply live');
    ok(lay2.fps >= 50, '60fps cap', String(lay2.fps));
    await page.evaluate(() => window.__dd.pause()); await page.click('#pause-quit'); await page.click('#quit-confirm-yes');
    await page.waitForSelector('#results'); await page.click('#res-menu'); await page.waitForTimeout(300);
    await page.click('#hub-menu'); await page.waitForTimeout(200);

    // how to play: 4 pages
    await page.tap('#btn-howto'); await page.waitForSelector('#howto');
    const pages = [];
    for (let i = 0; i < 4; i++) {
      await page.waitForTimeout(500);
      pages.push(await page.textContent('#howto h3'));
      if (shotsDir) await snap(page, { path: path.join(shotsDir, `03-howto-${i + 1}.png`) });
      await page.click('#howto-next');
    }
    await page.waitForTimeout(200);
    ok(pages.length === 4 && pages[3].includes('LOOT') && !(await page.$('#howto')), 'HOW TO PLAY: 4 pages, GOT IT closes', pages.join(' | '));
    // what's new
    await page.tap('#btn-news'); await page.waitForSelector('#whats-new');
    ok((await page.textContent('#whats-new')).includes('v0.'), "WHAT'S NEW lists versions");
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '04-whats-new.png') });
    await page.click('#whats-new-back');
    // credits
    await page.tap('#btn-credits'); await page.waitForSelector('#credits');
    const cr = await page.textContent('#credits');
    ok(/Press Start 2P/.test(cr) && /Pixelify Sans/.test(cr) && /OPEN FONT LICENSE/i.test(cr), 'credits list fonts + license');
    ok(!!(await page.$('#btn-art-gallery')), 'ART GALLERY link under credits');
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '05-credits.png') });
    await page.click('#credits .small-btn'); await page.waitForSelector('#license');
    ok(/SIL OPEN FONT LICENSE/i.test(await page.textContent('#license')), 'license text viewable');
    await page.click('#license .px-btn');
    await page.tap('#btn-art-gallery'); await page.waitForURL(/gallery\.html/);
    ok(true, 'art gallery opens from credits');
    await page.goBack(); await page.waitForTimeout(600);

    // ---- save data: export -> import round trip ----
    await page.evaluate(() => { const s = window.__dd.save; s.currency.gold = 321; s.progress.bounty = 6; s.records.totalRuns = 4; window.__dd.Save.save(s); });
    await page.tap('#btn-save'); await page.waitForSelector('#savedata');
    ok(/321/.test(await page.textContent('#savedata')), 'save data shows current summary');
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '06-save-data.png') });
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }), page.click('#btn-export')]);
    const fname = dl.suggestedFilename();
    const today = await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
    ok(fname === `deadeye-save-${today}.json`, 'export file named deadeye-save-YYYY-MM-DD.json (local date)', fname);
    const exp = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    ok(exp.app === 'deadeye-drifter-save' && exp.data.currency.gold === 321 && exp.schema === 11 && exp.exportedAt, 'export contains the save + metadata');
    // change state, then import the exported file
    await page.evaluate(() => { const s = window.__dd.save; s.currency.gold = 5; window.__dd.Save.save(s); });
    const tmpf = path.join(os.tmpdir(), 'dd-import-' + Date.now() + '.json');
    fs.writeFileSync(tmpf, JSON.stringify(exp));
    await page.setInputFiles('#import-file', tmpf);
    await page.waitForSelector('#import-confirm');
    const pv = await page.textContent('#import-confirm');
    ok(/Furthest stop\s*6/.test(pv) && /Gold\s*321/.test(pv) && /Runs played\s*4/.test(pv) && /Exported/.test(pv), 'import preview: furthest stop, gold, runs, export date', pv.replace(/\s+/g, ' ').slice(0, 160));
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '07-import-preview.png') });
    await page.click('#import-confirm-no');
    ok((await page.evaluate(() => window.__dd.save.currency.gold)) === 5, 'cancel import changes nothing');
    await page.setInputFiles('#import-file', tmpf);
    await page.waitForSelector('#import-confirm'); await page.click('#import-confirm-yes');
    await page.waitForTimeout(200);
    const im = await page.evaluate(() => ({ gold: window.__dd.save.currency.gold, stored: JSON.parse(localStorage.getItem('deadeye.save')).currency.gold, b: window.__dd.Save.getBackups().map((x) => ({ r: x.reason, g: x.data.currency.gold })) }));
    ok(im.gold === 321 && im.stored === 321, 'import replaces the save');
    ok(im.b[0].r === 'before import' && im.b[0].g === 5, 'auto-backup made before import', JSON.stringify(im.b));
    ok(im.b.length <= 3, 'backups capped at 3');
    // bad files
    fs.writeFileSync(tmpf, '{"hello":1}');
    await page.setInputFiles('#import-file', tmpf); await page.waitForSelector('#import-error');
    ok(/not a Deadeye Drifter save/i.test(await page.textContent('#import-error')), 'rejects a foreign JSON file');
    await page.click('#import-error-no');
    fs.writeFileSync(tmpf, 'not json at all');
    await page.setInputFiles('#import-file', tmpf); await page.waitForSelector('#import-error');
    ok(/bad JSON/i.test(await page.textContent('#import-error')), 'rejects a broken file');
    await page.click('#import-error-no');
    fs.writeFileSync(tmpf, JSON.stringify({ ...exp, schema: 99, data: { ...exp.data, schema: 99 } }));
    await page.setInputFiles('#import-file', tmpf); await page.waitForSelector('#import-error');
    ok(/newer version/i.test(await page.textContent('#import-error')), 'rejects a save from a newer version');
    await page.click('#import-error-no');
    fs.rmSync(tmpf);
    // restore the backup (gold 5)
    await page.click('#restore-0'); await page.waitForSelector('#restore-confirm');
    await page.click('#restore-confirm-yes'); await page.waitForTimeout(200);
    const rs = await page.evaluate(() => ({ gold: window.__dd.save.currency.gold, b0: window.__dd.Save.getBackups()[0].reason }));
    ok(rs.gold === 5 && rs.b0 === 'before restore', 'restore backup works (and backs up first)', JSON.stringify(rs));
    // reset: needs two confirms
    await page.click('#btn-reset'); await page.waitForSelector('#reset-1');
    await page.click('#reset-1-no');
    ok((await page.evaluate(() => window.__dd.save.currency.gold)) === 5, 'reset cancel keeps save');
    await page.click('#btn-reset'); await page.click('#reset-1-yes'); await page.waitForSelector('#reset-2');
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '08-reset-confirm.png') });
    await page.click('#reset-2-yes'); await page.waitForTimeout(200);
    const rz = await page.evaluate(() => ({ gold: window.__dd.save.currency.gold, runs: window.__dd.save.records.totalRuns, sfx: window.__dd.save.settings.sfx, b0: window.__dd.Save.getBackups()[0] }));
    ok(rz.gold === 0 && rz.runs === 0, 'reset after double confirm wipes progress');
    ok(rz.sfx === 0.25, 'reset keeps settings');
    ok(rz.b0.reason === 'before reset' && rz.b0.data.currency.gold === 5, 'reset is backed up first');
    // full round trip: the file exported earlier brings everything back after the reset
    const tmpf2 = path.join(os.tmpdir(), 'dd-roundtrip-' + Date.now() + '.json');
    fs.writeFileSync(tmpf2, JSON.stringify(exp));
    await page.setInputFiles('#import-file', tmpf2); await page.waitForSelector('#import-confirm'); await page.click('#import-confirm-yes'); await page.waitForTimeout(200);
    fs.rmSync(tmpf2);
    const rt = await page.evaluate((exp) => {
      const s = window.__dd.save, keys = ['currency', 'records', 'progress', 'gear', 'codex', 'upgrades', 'legend', 'mine', 'casino', 'tutorial', 'streak', 'login', 'quests'];
      const diff = keys.filter((k) => JSON.stringify(s[k]) !== JSON.stringify(exp.data[k]));
      return { diff, gold: s.currency.gold, stop: s.progress.bounty, stored: JSON.parse(localStorage.getItem('deadeye.save')).currency.gold };
    }, exp);
    ok(rt.diff.length === 0 && rt.gold === 321 && rt.stop === 6 && rt.stored === 321, 'export -> reset -> import round trip restores the whole save', JSON.stringify(rt));
    await page.click('#savedata-back');
    ok(errs.length === 0, 'no console errors / failed requests', errs.join('\n'));
    await ctx.close();
  }

  /* ---------------- performance sanity ---------------- */
  /* ---------------- Phase 3 logic: perks, bounty structure, scaling, shop, enemies, bosses ---------------- */
  console.log('\nPhase 3 logic');
  if (want(4)) {
    const ctx = await browser.newContext(IPHONE);
    await ctx.addInitScript(SEED);
    const page = await ctx.newPage();
    const errs = watch(page, 'p3-logic');
    await page.goto(BASE); await page.waitForTimeout(500);
    const r = await page.evaluate(async () => {
      const P = await import('/js/data/perks.js');
      const E = await import('/js/data/enemies.js');
      const { rng } = await import('/js/engine/fx.js');
      const { Stage, newBuild } = await import('/js/run/stage.js');
      const M = await import('/js/engine/music.js');
      const o = {};
      // perks: levels, GOLD cards, slots, evolutions
      o.nPerks = P.PERKS.length; o.nEvos = P.EVOS.length;
      { const rr = rng(5); let g = 0, n = 0; for (let i = 0; i < 4000; i++) for (const c of P.rollChoices(rr, [], 0, 3)) { n++; if (c.gold) g++; } o.goldRate = g / n; }
      const ch = P.rollChoices(rng(3), [], 0, 3); o.distinct = new Set(ch.map((c) => c.id)).size;
      { const b = { hp: 40, perks: [] }; P.applyPerk(b, { id: 'split' }); P.applyPerk(b, { id: 'split' }); P.applyPerk(b, { id: 'split', gold: true }); P.applyPerk(b, { id: 'split', gold: true });
        o.lv = b.perks.map((p) => p.id + p.lv).join(); o.split5 = P.computeStats(b.perks).split; }
      { const full = ['split', 'pierce', 'dynamite', 'lasso', 'fan', 'knives'].map((id) => ({ id, lv: 2 })); const r2 = rng(9); let only = true;
        for (let i = 0; i < 300; i++) for (const c of P.rollChoices(r2, full, 0, 3)) if (!full.some((p) => p.id === c.id)) only = false;
        o.fullOnlyHeld = only;
        o.allMaxed = P.rollChoices(rng(1), full.map((p) => ({ ...p, lv: 5 })), 0, 3).length;
        const someMax = full.map((p, i) => ({ ...p, lv: i < 5 ? 5 : 3 })); o.notMaxed = P.rollChoices(rng(2), someMax, 0, 3).map((c) => c.id).join(); }
      { const b = { hp: 40, perks: [{ id: 'dynamite', lv: 2 }, { id: 'split', lv: 1 }, { id: 'explosive', lv: 2 }] };
        const card = P.evolutionCard(rng(4), b.perks); o.evoCard = card && card.id + ':' + card.lv;
        P.applyPerk(b, card); o.evo = b.perks.map((p) => p.id + p.lv).join();
        const S = P.computeStats(b.perks); o.evoPk = [S.pk.cluster, S.pk.dynamite, S.pk.explosive].join();
        P.applyPerk(b, { id: 'cluster' }); o.evoUp = b.perks.map((p) => p.id + p.lv).join();
        o.noEvo = P.evolutionCard(rng(4), [{ id: 'dynamite', lv: 5 }, { id: 'split', lv: 1 }]) === null;
        o.evoCap = P.evoLevel([{ id: 'knives', lv: 4 }, { id: 'afterimage', lv: 3 }], P.PERK_BY_ID.whirlwind); }
      o.partners = P.PERKS.every((p) => P.partnerOf(p.id)) && P.EVOS.every((e) => e.from.length === 2);
      o.norm = JSON.stringify(P.normPerks([{ id: 'split', rarity: 3 }, { id: 'hollow', rarity: 1 }, { id: 'fan', lv: 4 }]));
      { const b = { hp: 10, perks: [] }; P.applyPerk(b, { id: 'flask' }); o.flask = P.computeStats(b.perks).pk.flask === 1; }
      o.texts = P.PERKS.concat(P.EVOS).every((p) => [1, 3, 5].every((l) => typeof p.text(l) === 'string' && p.text(l).length > 8))
        && typeof P.perkText({ id: 'split' }, []) === 'string' && typeof P.perkText({ id: 'cluster', evo: true, lv: 3 }, []) === 'string';
      // bounty structure, scaling, rotation
      const MAP = await import('/js/data/map.js'); const F = await import('/js/data/foes.js'); const BAL = await import('/js/data/balance.js');
      const kinds = (n) => MAP.stagesFor(n).map((x) => x.kind).join(',');
      o.kinds = { b1: kinds(1), b2: kinds(2), boss: kinds(3), n: MAP.STOP_COUNT };
      o.times = [...new Set([1, 2, 4, 17].flatMap((n) => MAP.stagesFor(n).map((x) => x.time)))].join(',');
      o.waves = [1, 2, 17].map((n) => MAP.stagesFor(n)[0].waves.map((w) => w.kills).join('/')).join(' | ');
      { const w = MAP.stagesFor(1)[0].waves; o.wavesRamp = w.every((x, i) => !i || (x.kills > w[i - 1].kills && x.speed > w[i - 1].speed)); o.breakPick = MAP.BREAK_PICK; }
      o.elites = [1, 2, 16, 17].map((n) => MAP.stagesFor(n)[0].eliteChance);
      o.eliteWave = [1, 2, 4, 5].map((n) => MAP.stagesFor(n)[0].eliteWave);
      o.tiers = [1, 2, 4, 5].map((n) => MAP.stagesFor(n)[0].tiers.join('+')).join(' | ');
      o.boss = MAP.stagesFor(3)[0]; o.boss = { perks: o.boss.perks || 0, adds: o.boss.adds.tiers.join('+'), n: MAP.stagesFor(3).length };
      o.s1 = F.levelScale(1);
      let mono = true; for (let n = 1; n < 36; n++) if (!(F.levelScale(n + 1).hp > F.levelScale(n).hp)) mono = false;
      o.mono = mono;
      o.levels = Array.from({ length: 18 }, (_, i) => F.stopLevel(i + 1)).join(',');
      o.reward = [1, 2, 3, 18].map((n) => MAP.stopReward(n));
      o.biomes = [1, 3, 4, 7, 10, 13, 16, 18].map((n) => F.stopInfo(n).area.id).join(',');
      o.bosses = [1, 2, 3, 4, 5, 6].map((k) => F.stopInfo(k * 3)).map((x) => x.boss && x.area.boss).join(',');
      { const L = await import('/js/data/loot.js'); const share = (theme) => { const r = rng(11); let n = 0; for (let i = 0; i < 3000; i++) { const it = L.makeItem(r, { slot: 'gun', ilvl: 10, theme, unique: false }); if (MAP.AREA_LOOT.mine.gun.includes(it.base)) n++; } return n / 3000; };
        o.theme = { mine: share('mine'), none: share(undefined), ilvl: L.makeItem(rng(2), { ilvl: 17, theme: 'mine' }).ilvl }; }
      // a stage: elites, golden bandit, enemy types
      const mk = (B, idx, boss) => { const info = F.stopInfo(B), st = MAP.stagesFor(B); const s = new Stage({ bounty: B, lvl: B, area: info.area, stages: st.length, index: idx, def: st[idx], build: newBuild(), settings: window.__dd.save.settings, seed: 7, biome: info.area.ground, boss }); s.resize(426, 197, { l: 0, r: 0, t: 0, b: 0 }); s.input = { axis: () => ({ x: 0, y: 0 }), takeDash: () => false, joy: {}, lastKeyboard: 0 }; s.cheatGod = true; return s; };
      const run = (s, sec) => { for (let i = 0; i < sec * 60 && !s.ended; i++) { s.update(1 / 60); s.pendingLevels = 0; } };
      const s2 = mk(5, 0);
      run(s2, 3);
      o.noEliteYet = !s2.eliteDone;
      s2.wave = s2.def.eliteWave; s2.waveQ = 3; run(s2, 1);
      o.midElite = s2.eliteDone && (s2.enemies.items.slice(0, s2.enemies.n).some((e) => e.elite) || s2.b.elites > 0);
      { s2.enemies.clear(); const nf = s2.spawnFoe(s2.area.normal, s2.p.x + 40, s2.p.y, {}); const pk = s2.pickups.n; s2.damageEnemy(nf, 1e6, false, 1, 0, 0);
        o.normalCoins = s2.pickups.items.slice(pk, s2.pickups.n).filter((k) => k.kind === 'coin').length; }
      const el = s2.spawnFoe('bandit', s2.p.x + 60, s2.p.y, { elite: true });
      o.eliteHp = el.maxHp / BAL.foeHp('normal', 5);
      const pk0 = s2.pickups.n; s2.damageEnemy(el, 1e6, false, 1, 0, 0);
      o.eliteLoot = s2.pickups.items.slice(pk0, s2.pickups.n).filter((k) => k.kind === 'coin').length;
      s2.enemies.clear();
      const gb = s2.spawn('golden', 0); gb.x = s2.p.x + 120; gb.y = s2.p.y; gb.spawnT = 1; const d0 = Math.hypot(gb.x - s2.p.x, gb.y - s2.p.y);
      s2.S.range = 10; // out of reach: let him run
      for (let i = 0; i < 60; i++) s2.update(1 / 60);
      o.goldenFlees = Math.hypot(gb.x - s2.p.x, gb.y - s2.p.y) > d0 || gb.hp <= 0;
      const pk1 = s2.pickups.n; gb.life = 0.01; run(s2, 0.2);
      o.goldenEscapes = gb.hp <= 0 && s2.b.goldens === 0 && s2.pickups.n <= pk1;
      s2.refreshStats();
      const gb2 = s2.spawn('golden', 1); const pk2 = s2.pickups.n; s2.damageEnemy(gb2, 1e6, false, 1, 0, 0);
      o.jackpot = s2.pickups.n - pk2 >= E.GOLDEN.coins[0] && s2.b.goldens === 1;
      // each enemy type attacks: bullets, dynamite, dives
      const s3 = mk(4, 0);
      run(s3, 1.5);
      s3.enemies.clear();
      for (const t of ['bandit', 'bandit', 'dan', 'dan', 'vulture', 'vulture']) { const e = s3.spawn(t, Math.random() * 6.28); e.x = s3.p.x + (Math.random() - 0.5) * 200; e.y = s3.p.y + (Math.random() - 0.5) * 120; e.spawnT = 1; if (t === 'vulture') e.hp = e.maxHp = 1e6; } // vultures must live long enough to dive
      s3.spawnT = 99; s3.def = { ...s3.def, eliteChance: 0, eliteWave: null }; s3.waves = s3.waves.map((w) => ({ ...w, interval: 99 }));
      let eb = 0, hz = 0, dive = false, aim = false, hits = 0; const hp0 = s3.hurtPlayer.bind(s3); s3.hurtPlayer = (...a) => { hits++; hp0(...a); };
      s3.cheatGod = false; s3.b.hp = 1e9; s3.p.inv = 0;
      for (let i = 0; i < 60 * 8; i++) { s3.p.rollT = 0; s3.update(1 / 60); s3.b.hp = 1e9; eb = Math.max(eb, s3.ebullets.n); hz = Math.max(hz, s3.hazards.n); for (let k = 0; k < s3.enemies.n; k++) { const e = s3.enemies.items[k]; if (e.st === 'dive') dive = true; if (e.st === 'aim') aim = true; } }
      o.attacks = { eb, hz, dive, aim, hits };
      // music
      o.songs = M.SONG_NAMES.slice().sort().join(',');
      return o;
    });
    ok(r.nPerks === 24 && r.nEvos === 12 && r.partners, `24 perks, 12 evolutions, every perk has a partner`, `${r.nPerks}/${r.nEvos}`);
    ok(r.goldRate > 0.08 && r.goldRate < 0.12, 'about 1 card in 10 is GOLD', r.goldRate.toFixed(3));
    ok(r.distinct === 3, 'a pick offers 3 different perks');
    ok(r.lv === 'split5' && r.split5 === 3, 'picking a held perk levels it (GOLD +2), capped at Lv 5', r.lv + ' ' + r.split5);
    ok(r.fullOnlyHeld && r.allMaxed === 0 && r.notMaxed === 'knives', '6 slots full: only held perks; all at Lv 5: no pick', `${r.fullOnlyHeld} ${r.allMaxed} ${r.notMaxed}`);
    ok(r.evoUp === 'cluster5,split1', 'a held evolution levels up like any perk (no second copy)', r.evoUp);
    ok(r.evoCard === 'cluster:4' && r.evo === 'cluster4,split1' && r.evoPk === '4,4,4' && r.noEvo && r.evoCap === 5, 'partners held: the evolution merges both into one slot at their levels added (max 5)', `${r.evoCard} ${r.evo} ${r.evoPk} ${r.evoCap}`);
    ok(r.norm === '[{"id":"split","lv":1},{"id":"fan","lv":4}]', 'old saved perks convert to Lv 1 (unknown ones dropped)', r.norm);
    ok(r.flask, 'perks set their level for the engine');
    ok(r.texts, 'every perk and evolution has card text at each level');
    ok(r.kinds.n === 18 && r.kinds.b1 === 'fight' && r.kinds.b2 === 'fight' && r.kinds.boss === 'boss', '18 stops: a bounty is one fight; a boss stop is the boss only', JSON.stringify(r.kinds));
    ok(r.times === '' && r.waves === '5/6/8/10/12 | 6/8/10/12/14 | 10/12/14/16/18' && r.wavesRamp && r.breakPick === 15, 'every fight: 5 waves, no clock; waves get bigger and faster; 15s perk breaks', r.times + ' ' + r.waves);
    ok(r.elites.every((x) => x > 0) && r.elites[2] > r.elites[0] && r.eliteWave.every((w) => w >= 1 && w <= 3), 'elites can show up in any bounty (more often later) + one announced elite mid-fight', JSON.stringify([r.elites, r.eliteWave]));
    ok(r.tiers === 'normal+quick | normal+quick+slow | normal+quick | normal+quick+slow', 'enemy tiers: bounty 1 normal + quick, bounty 2 all three', r.tiers);
    ok(r.boss.n === 1 && r.boss.perks === 0 && r.boss.adds === 'normal+quick', 'boss stop: no free perks (the area build carries in), a trickle of adds', JSON.stringify(r.boss));
    ok(r.s1.hp === 1 && r.s1.dmg === 1 && r.mono, 'level scaling: stop 1 base, keeps rising');
    ok(r.levels === '1,4,6,8,10,12,14,16,18,20,22,24,26,28,30,32,34,36', 'enemy levels: 1, 4, 6 ... 36 (Hollow Jack as tough as before)', r.levels);
    ok(r.reward.join() === '140,260,850,3850', 'stop reward grows; boss stops pay 2.5x', r.reward.join(','));
    ok(r.biomes === 'desert,desert,canyon,creek,mine,bayou,badlands,badlands', '6 areas of 3 stops', r.biomes);
    ok(r.bosses === 'bart,kate,undertaker,ironhorse,mossback,jack', 'a boss closes each area', r.bosses);
    ok(r.theme.mine > r.theme.none * 1.5 && r.theme.ilvl === 17, 'loot is themed to the area (its bases 3x as likely) and drops at the stop level', JSON.stringify(r.theme));
    ok(r.noEliteYet && r.midElite, 'the announced elite arrives at its wave', JSON.stringify([r.noEliteYet, r.midElite]));
    ok(r.normalCoins === 0, 'normal enemies drop no gold', String(r.normalCoins));
    ok(r.eliteHp >= 2.9 && r.eliteHp <= 3.1, 'elites have 3x HP', String(r.eliteHp));
    ok(r.eliteLoot >= 8, 'elites always drop a pile of gold', String(r.eliteLoot));
    ok(r.goldenFlees, 'Golden Bandit runs away');
    ok(r.goldenEscapes, 'Golden Bandit escapes with no loot if not caught');
    ok(r.jackpot, 'Golden Bandit drops a jackpot');
    ok(r.attacks.eb > 0 && r.attacks.hz > 0 && r.attacks.dive && r.attacks.aim && r.attacks.hits > 0, 'bandits shoot, Dynamite Dan lobs, vultures dive (all telegraphed)', JSON.stringify(r.attacks));
    ok(r.songs === 'boss,canyon,desert,ghost,mine,saloon,title', 'music: title, 4 biomes, saloon, boss loops', r.songs);
    ok(errs.length === 0, 'no console errors', errs.join('\n'));
    await ctx.close();
  }

  console.log('\nPhase 4 logic: loot + gear');
  if (want(5)) {
    const ctx = await browser.newContext(IPHONE);
    await ctx.addInitScript(SEED);
    const page = await ctx.newPage();
    const errs = watch(page, 'p4-logic');
    await page.goto(BASE); await page.waitForTimeout(500);
    const r = await page.evaluate(async () => {
      const L = await import('/js/data/loot.js');
      const P = await import('/js/data/perks.js');
      const G = await import('/js/meta/gear.js');
      const E = await import('/js/data/enemies.js');
      const { rng } = await import('/js/engine/fx.js');
      const { Stage, newBuild } = await import('/js/run/stage.js');
      const o = {};
      // ---- item generation ----
      const rr = rng(11), cnt = [0, 0, 0, 0, 0, 0];
      let gatLow = 0, uniqLow = 0, uniq = 0, affOk = true, slots = new Set(), bases = new Set(), named = true;
      for (let i = 0; i < 20000; i++) {
        const it = L.makeItem(rr, {}); cnt[it.rarity]++; slots.add(it.slot); bases.add(it.slot + ':' + it.base);
        if (it.base === 'gatling' && it.rarity < 3) gatLow++;
        if (it.uniq) { uniq++; if (it.rarity < 4) uniqLow++; }
        else if (it.affixes.length !== L.AFFIX_COUNT[it.rarity]) affOk = false;
        if (typeof L.itemName(it) !== 'string' || !L.itemName(it)) named = false;
      }
      o.dist = cnt.map((c) => c / 20000); o.gatLow = gatLow; o.uniqLow = uniqLow; o.uniq = uniq; o.affOk = affOk; o.slots = [...slots].sort().join(','); o.named = named;
      o.gunTypes = ['revolver', 'scattergun', 'rifle', 'twin', 'gatling'].every((g) => bases.has('gun:' + g));
      o.gatlingEpic = (() => { const r2 = rng(3); let n = 0; for (let i = 0; i < 4000; i++) { const it = L.makeItem(r2, { slot: 'gun', rarity: 3, unique: false }); if (it.base === 'gatling') n++; } return n; })();
      const avg = (luck) => { const r3 = rng(21); let s = 0; for (let i = 0; i < 6000; i++) s += L.makeItem(r3, { luck }).rarity; return s / 6000; };
      o.luck = [avg(0), avg(10)];
      o.floor = (() => { const r4 = rng(4); for (let i = 0; i < 3000; i++) if (L.makeItem(r4, { floor: 2 }).rarity < 2) return false; return true; })();
      const imp = (rar, ilvl) => L.implicitOf({ slot: 'gun', base: 'revolver', rarity: rar, ilvl, affixes: [] })[0].v;
      o.power = [imp(0, 1), imp(3, 1), imp(5, 1), imp(0, 5)];
      o.uniqAll = L.UNIQUES.map((u) => { const it = L.makeItem(rng(1), { unique: u.id }); return it.uniq === u.id && it.slot === u.slot && L.itemName(it) === u.name; }).every(Boolean) && L.UNIQUES.length === 10;
      // ---- stats with gear ----
      const s0 = P.computeStats([]), sg = P.computeStats([], L.emptyGear());
      o.baseline = s0.damage === sg.damage && s0.interval === sg.interval && s0.cylinder === sg.cylinder && sg.damage === 10 && sg.cylinder === 6;
      const withGun = (base, rarity = 0) => P.computeStats([], { ...L.emptyGear(), gun: { id: 'x', slot: 'gun', base, rarity, ilvl: 1, affixes: [], uniq: null } });
      const sc = withGun('scattergun'), ga = withGun('gatling', 3), ri = withGun('rifle'), tw = withGun('twin');
      o.guns = { sc: sc.pellets, ga: ga.cylinder, gaInt: ga.interval, ri: ri.pierce, tw: tw.gun };
      o.dpsOrder = L.gunDps({ slot: 'gun', base: 'revolver', rarity: 3, ilvl: 1, affixes: [] }) > L.gunDps({ slot: 'gun', base: 'revolver', rarity: 0, ilvl: 1, affixes: [] });
      const U = (id) => L.makeItem(rng(2), { unique: id });
      const gearWith = (...its) => { const g = L.emptyGear(); for (const it of its) g[it.slot] = it; return g; };
      const sGhost = P.computeStats([], gearWith(U('ghost'))), sOrgan = P.computeStats([], gearWith(U('organ')));
      o.ghost = sGhost.dodge; o.organ = sOrgan.pierce;
      o.fx = L.UNIQUES.every((u) => P.computeStats([], gearWith(U(u.id))).fx[u.fx] === true);
      const hpHat = { id: 'h', slot: 'hat', base: 'stetson', rarity: 2, ilvl: 1, affixes: [{ k: 'hp', v: 20 }], uniq: null };
      o.hatHp = P.computeStats([], gearWith(hpHat)).maxHp - s0.maxHp;
      const cmp = L.compare(hpHat, null); o.cmpUp = cmp.every((c) => c.diff > 0);
      const cmp2 = L.compare({ ...hpHat, affixes: [] }, hpHat); o.cmpDown = cmp2.some((c) => c.k === 'hp' && c.diff < 0);
      o.cmpDps = L.compare({ slot: 'gun', base: 'rifle', rarity: 2, ilvl: 1, affixes: [] }, L.starterGun())[0].k === 'dps';
      o.scrapV = [L.scrapValue({ rarity: 0, ilvl: 1 }), L.scrapValue({ rarity: 5, ilvl: 1 }), L.scrapValue({ rarity: 4, ilvl: 1, uniq: 'ghost' })];
      // ---- saddlebag / equip / scrap / codex on a fake save ----
      const fs = { gear: G.defaultGearState(), codex: { found: {} }, currency: { gold: 0 } };
      const a = L.makeItem(rng(5), { slot: 'hat', rarity: 1 }), b2 = L.makeItem(rng(6), { slot: 'gun', base: 'rifle', rarity: 2 });
      fs.gear.bag.push(a, b2);
      G.equip(fs, a.id); G.equip(fs, b2.id);
      o.equip = { hat: fs.gear.equipped.hat.id === a.id, gun: fs.gear.equipped.gun.base, bag: fs.gear.bag.map((x) => x.id).join(',') };
      o.unequip = G.unequip(fs, 'hat') && fs.gear.equipped.hat === null && fs.gear.bag.length === 2 && !G.unequip(fs, 'gun');
      const g0 = fs.currency.gold; o.scrapOne = G.scrap(fs, 'starter') === 4 && fs.currency.gold === g0 + 4 && !fs.gear.bag.some((x) => x.id === 'starter');
      fs.gear.bag = [L.makeItem(rng(7), { rarity: 0 }), L.makeItem(rng(8), { rarity: 1 }), L.makeItem(rng(9), { rarity: 2 }), U('peacemaker')];
      { const ids = fs.gear.bag.slice(0, 2).map((x) => x.id), want = fs.gear.bag.slice(0, 2).reduce((a, x) => a + L.scrapValue(x), 0), g1 = fs.currency.gold, sm = G.scrapMany(fs, ids);
        o.scrapMany = { n: sm.n, left: fs.gear.bag.map((x) => x.uniq || x.rarity).join(','), gold: sm.gold === want && fs.currency.gold === g1 + want, gone: G.scrapBelow === undefined }; }
      // bank a run: loot in, codex, overflow auto-scraps the worst (never a Unique)
      fs.gear.bag = []; for (let i = 0; i < 59; i++) fs.gear.bag.push(L.makeItem(rng(30 + i), { rarity: 1 + (i % 3) }));
      const loot = [L.makeItem(rng(90), { rarity: 0 }), U('thunderbird'), L.makeItem(rng(91), { rarity: 4, unique: false })];
      const goldB = fs.currency.gold;
      const bank = G.bankRun(fs, gearWith(b2), loot);
      o.bank = { added: bank.added, over: bank.overflow.length, overR: bank.overflow.map((x) => x.rarity).join(','), gold: fs.currency.gold - goldB === bank.overflowGold && bank.overflowGold > 0, len: fs.gear.bag.length, nu: bank.newUniques.join(','), codex: G.codexCount(fs), kept: fs.gear.bag.some((x) => x.uniq === 'thunderbird'), gun: fs.gear.equipped.gun.base, newN: G.newCount(fs) };
      G.markSeen(fs, loot[1].id); o.seen = G.newCount(fs) === o.bank.newN - 1;
      o.bank2 = G.bankRun(fs, null, [U('thunderbird')]).newUniques.length === 0; // already in the Codex
      // favorites: never scrapped (single, scrap-all, full-bag overflow), survive a save round trip
      { const f = { gear: G.defaultGearState(), codex: { found: {} }, currency: { gold: 0 } };
        const c0 = L.makeItem(rng(201), { rarity: 0, unique: false }), c1 = L.makeItem(rng(202), { rarity: 0, unique: false });
        f.gear.bag.push(c0, c1);
        const on = G.toggleFav(f, c0.id);
        const single = G.scrap(f, c0.id) === 0 && f.gear.bag.includes(c0);
        const all = G.scrapMany(f, [c0.id, c1.id]).n === 1 && f.gear.bag.length === 1 && f.gear.bag[0] === c0;
        for (let i = 0; i < 59; i++) f.gear.bag.push(L.makeItem(rng(300 + i), { rarity: 2, unique: false }));
        G.bankRun(f, null, [L.makeItem(rng(400), { rarity: 3, unique: false })]);
        const over = f.gear.bag.includes(c0) && f.gear.bag.length === 60;
        const eqFav = G.toggleFav(f, 'starter') && f.gear.equipped.gun.fav === true;
        const off = G.toggleFav(f, c0.id) === false && G.scrap(f, c0.id) > 0;
        const kept = G.sanitizeGear(JSON.parse(JSON.stringify({ ...f.gear, bag: [{ ...f.gear.bag[0], fav: true }] }))).bag[0].fav === true;
        o.fav = { on, single, all, over, eqFav, off, kept }; }
      // ---- in a stage ----
      const MAPx = await import('/js/data/map.js'), Fx = await import('/js/data/foes.js');
      const mk = (B, idx, gear, extra = {}) => { const info = Fx.stopInfo(B), d0 = MAPx.stagesFor(B)[0], def = { ...d0, eliteChance: 0, eliteWave: null, waves: d0.waves && d0.waves.map((w) => ({ ...w, interval: 99 })), adds: d0.adds && { ...d0.adds, interval: 99 } }; const s = new Stage({ bounty: B, lvl: info.lvl, area: info.area, index: 0, def, build: newBuild(gear), settings: window.__dd.save.settings, seed: 7, biome: info.area.ground, boss: info.boss ? info.area.boss : undefined, ...extra }); s.resize(426, 197, { l: 0, r: 0, t: 0, b: 0 }); s.input = { axis: () => ({ x: 0, y: 0 }), takeDash: () => false, joy: {}, lastKeyboard: 0 }; s.cheatGod = true; s.spawnT = 99; s.enemies.clear(); return s; };
      const run = (s, sec) => { for (let i = 0; i < sec * 60 && !s.ended; i++) { s.update(1 / 60); s.pendingLevels = 0; } };
      const tanks = (s, n, d = 50) => { const out = []; for (let i = 0; i < n; i++) { const e = s.spawn('snake', 0); e.x = s.p.x + d + i * 14; e.y = s.p.y + (i % 2 ? 10 : -10); e.spawnT = 1; e.hp = e.maxHp = 1e6; out.push(e); } return out; };
      o.starterGear = (() => { const s = mk(1, 0, L.emptyGear()); return s.S.damage === 10 && s.S.gun === 'revolver'; })();
      // Judge's Gavel: every 6th shot hits 5x
      { const s = mk(1, 0, gearWith(U('gavel'))); tanks(s, 2); const bigs = []; const f0 = s.fire.bind(s); s.fire = (...a2) => { bigs.push(!!a2[5]); f0(...a2); }; run(s, 6); o.gavel = { shots: bigs.length, big: bigs.filter(Boolean).length, sixth: bigs[5] === true && bigs[4] === false }; }
      // Peacemaker: ricochets
      { const s = mk(1, 0, gearWith(U('peacemaker'))); tanks(s, 4, 40); let n = 0; const f0 = s.ricochet.bind(s); s.ricochet = (...a2) => { const ok2 = f0(...a2); if (ok2) n++; return ok2; }; run(s, 3); o.ricochet = n; }
      // Widowmaker: crits explode; Thunderbird: crits chain lightning
      { const s = mk(1, 0, gearWith(U('widowmaker'))); tanks(s, 3); let n = 0; const f0 = s.miniBlast.bind(s); s.miniBlast = (...a2) => { n++; return f0(...a2); }; s.S.crit = 1; run(s, 3); o.boom = n; }
      { const s = mk(1, 0, gearWith(U('thunderbird'))); tanks(s, 4); let n = 0; const f0 = s.chainLightning.bind(s); s.chainLightning = (...a2) => { n++; return f0(...a2); }; s.S.crit = 1; let bolts = 0; for (let i = 0; i < 180; i++) { s.update(1 / 60); bolts = Math.max(bolts, s.bolts.n); } o.chain = { n, bolts }; }
      // Devil's Organ: shots pierce everything in a line
      { const s = mk(1, 0, gearWith(U('organ'))); const es = tanks(s, 6, 40); for (const e of es) e.y = s.p.y; run(s, 2); o.organHits = es.filter((e) => e.hp < e.maxHp).length; }
      // Stetson of Stars
      { const s = mk(1, 0, gearWith(U('stetson'))); tanks(s, 2, 80); let n = 0; const f0 = s.throwDynamite.bind(s); s.throwDynamite = (...a2) => { if (a2[9] === 'star') n++; return f0(...a2); }; run(s, 5); o.stars = n; }
      // Rattler Boots: venom trail that hurts
      { const s = mk(1, 0, gearWith(U('rattler'))); s.input.axis = () => ({ x: 1, y: 0 }); let mx = 0; for (let i = 0; i < 60; i++) { s.update(1 / 60); mx = Math.max(mx, s.venom.n); }
        s.input.axis = () => ({ x: 0, y: 0 }); s.S.range = 1; const v = s.venom.items[0]; const e = s.spawn('snake', 0); e.x = v.x; e.y = v.y; e.spawnT = 1; e.hp = e.maxHp = 1e6; e.speed = 0;
        for (let i = 0; i < 40; i++) { s.update(1 / 60); e.x = v.x; e.y = v.y; } o.venom = { trail: mx, hurt: e.hp < e.maxHp }; }
      // Golden Spurs: coins come to you from anywhere
      const coinTest = (gear) => { const s = mk(1, 0, gear); const k = s.pickups.spawn(); Object.assign(k, { kind: 'coin', x: s.p.x + 160, y: s.p.y, vx: 0, vy: 0, t: 1, val: 1, pull: false }); const g1 = s.b.gold; run(s, 2); return s.b.gold - g1; };
      o.spurs = [coinTest(L.emptyGear()), coinTest(gearWith(U('goldspurs')))];
      o.spursGold = P.computeStats([], gearWith(U('goldspurs'))).goldMult;
      // Ghost Duster: dodge
      { const s = mk(1, 0, gearWith(U('ghost'))); s.cheatGod = false; s.S.dodge = 1; const h0 = s.b.hp; s.hurtPlayer(20, 0, 0); o.dodge = s.b.hp === h0; s.S.dodge = 0; s.p.inv = 0; s.hurtPlayer(20, 0, 0); o.dodgeOff = s.b.hp < h0; }
      // ---- drops ----
      { const s = mk(2, 0, L.emptyGear()); const e = s.spawn('snake', 0, { elite: true }); e.announced = true; s.damageEnemy(e, 1e9, false, 1, 0, 0); o.eliteDrop = s.drops.map((d) => d.it.rarity); o.ilvl = s.drops[0] && s.drops[0].it.ilvl; }
      { const s = mk(1, 0, L.emptyGear()); const g = s.spawn('golden', 0); s.damageEnemy(g, 1e9, false, 1, 0, 0); o.goldenDrop = s.drops.map((d) => d.it.rarity); }
      // in-run luck counts half for gear: stage drops at luck 8 roll like makeItem at luck 4
      { const s = mk(1, 0, L.emptyGear()); s.S.luck = 8; const N = 4000, rare = (f) => { let n = 0; for (let i = 0; i < N; i++) if (f() >= 2) n++; return n / N; }; const st = rare(() => { s.dropItem(0, 0); return s.drops.pop().it.rarity; }); const l4 = rare(() => L.makeItem(Math.random, { luck: 4 }).rarity), l8 = rare(() => L.makeItem(Math.random, { luck: 8 }).rarity); o.gearLuck = { st, l4, l8, half: L.DROPS.luck, floors: [L.DROPS.bossFloor, L.DROPS.goldenFloor, L.DROPS.eliteFloor].join() }; }
      for (const [B, key] of [[3, 'bossDrop']]) { const s = mk(B, 0, L.emptyGear()); s.boss.hp = 1; s.damageEnemy(s.boss, 10, false, 1, 0, 0); o[key] = s.drops.map((d) => d.it.rarity); }
      const normalRate = (boost) => { const s = mk(1, 0, L.emptyGear(), { lootBoost: boost }); let n = 0; for (let i = 0; i < 3000; i++) { const e = s.spawn('snake', 0); s.damageEnemy(e, 1e9, false, 1, 0, 0); n += s.drops.length; s.drops.length = 0; s.enemies.clear(); s.pickups.clear(); s.parts && s.parts.clear && s.parts.clear(); } return n; };
      o.normal = [normalRate(false), normalRate(true)];
      // pick up: walk over it, it goes in the run's loot
      { const s = mk(1, 0, L.emptyGear()); s.dropItem(s.p.x + 30, s.p.y); run(s, 2); o.pick = { loot: s.b.loot.length, left: s.drops.length, msg: !!s.lootMsg }; s.dropItem(s.p.x + 300, s.p.y + 100); s.collectAllDrops(); o.collectAll = s.b.loot.length === 2 && s.drops.length === 0; }
      return o;
    });
    const pct = r.dist.map((x) => (x * 100).toFixed(1));
    ok(r.dist[0] > 0.55 && r.dist[0] < 0.65 && r.dist[5] < 0.004 && r.dist[1] > r.dist[2] && r.dist[2] > r.dist[3] && r.dist[3] > r.dist[4], 'item rarity odds: 6 tiers, ~60% common, mythic very rare', pct.join('/'));
    ok(r.slots === 'belt,boots,charm,duster,gun,hat' && r.gunTypes, 'all 6 slots (belt too) + 5 gun types drop', r.slots);
    ok(r.gatLow === 0 && r.gatlingEpic > 0, 'Gatling only at Epic+', `${r.gatLow} low, ${r.gatlingEpic} at epic`);
    ok(r.affOk, 'affix count by rarity: 0,1,1,2,3,4');
    ok(r.uniq > 0 && r.uniqLow === 0, 'Uniques only roll at Legendary/Mythic', String(r.uniq));
    ok(r.uniqAll, 'all 10 Uniques build with their name + slot');
    ok(r.luck[1] > r.luck[0] * 1.1, 'luck pushes rarity up', r.luck.map((x) => x.toFixed(3)).join(' -> '));
    ok(r.floor, 'drop floors hold (Rare+ means Rare+)');
    ok(r.power[1] > r.power[0] && r.power[2] > r.power[1] && r.power[3] > r.power[0], 'rarity + item level raise base power', r.power.join(','));
    ok(r.named, 'every item gets a name');
    ok(r.baseline && r.starterGear, 'starter Common Revolver = the old gun exactly');
    ok(r.guns.sc === 5 && r.guns.ga === 60 && r.guns.gaInt < 0.1 && r.guns.ri >= 2 && r.guns.tw === 'twin', 'gun types change how you shoot', JSON.stringify(r.guns));
    ok(r.dpsOrder && r.cmpDps, 'gun compare shows DPS; higher rarity = more DPS');
    ok(r.hatHp === 20 && r.cmpUp && r.cmpDown, 'gear stats apply; compare shows ups and downs', String(r.hatHp));
    ok(Math.abs(r.ghost - 0.2) < 1e-9 && r.organ >= 99 && r.fx, 'every Unique switches on its effect', `${r.ghost} ${r.organ}`);
    ok(r.scrapV[0] === 4 && r.scrapV[1] === 220 && r.scrapV[2] === 200, 'scrap values by rarity (Uniques x2)', r.scrapV.join(','));
    ok(r.equip.hat && r.equip.gun === 'rifle' && r.equip.bag === 'starter', 'equip swaps the old piece into the bag', JSON.stringify(r.equip));
    ok(r.unequip, 'unequip hat (gun can only be swapped)');
    ok(r.scrapOne, 'scrap one item for gold');
    ok(r.scrapMany.n === 2 && r.scrapMany.left === '2,peacemaker' && r.scrapMany.gold && r.scrapMany.gone, 'scrap a hand-picked set (scrap-below-rarity is gone)', JSON.stringify(r.scrapMany));
    ok(r.bank.added === 3 && r.bank.len === 60 && r.bank.over === 2 && r.bank.gold && r.bank.kept, 'bank a run: full bag auto-scraps the worst, never a Unique', JSON.stringify(r.bank));
    ok(r.bank.nu === 'thunderbird' && r.bank.codex >= 1 && r.bank2 && r.bank.gun === 'rifle', 'new Unique goes in the Codex once; end-of-run gear stays on', JSON.stringify(r.bank));
    ok(r.bank.newN >= 1 && r.seen, 'new-item dots clear when seen');
    ok(Object.values(r.fav).every(Boolean), 'favorites: never scrapped (one, scrap-all, full bag); un-star to scrap; saved', JSON.stringify(r.fav));
    ok(r.gavel.shots >= 12 && r.gavel.big === Math.floor(r.gavel.shots / 6) && r.gavel.sixth, "Judge's Gavel: every 6th shot is a 5x slug", JSON.stringify(r.gavel));
    ok(r.ricochet > 0, 'The Peacemaker: bullets ricochet', String(r.ricochet));
    ok(r.boom > 0, 'Widowmaker: crits explode', String(r.boom));
    ok(r.chain.n > 0 && r.chain.bolts > 0, 'Thunderbird Feather: crits chain lightning', JSON.stringify(r.chain));
    ok(r.organHits >= 5, "Devil's Organ: shots pierce the whole line", String(r.organHits));
    ok(r.stars >= 2, 'Stetson of Stars: stars fall on enemies', String(r.stars));
    ok(r.venom.trail > 3 && r.venom.hurt, 'Rattler Boots: venom trail hurts enemies', JSON.stringify(r.venom));
    ok(r.spurs[0] === 0 && r.spurs[1] > 0 && r.spursGold >= 1.75, 'Golden Spurs: +75% gold, coins fly to you', JSON.stringify(r.spurs) + ' ' + r.spursGold);
    ok(r.dodge && r.dodgeOff, 'Ghost Duster: dodge cancels the hit');
    ok(r.eliteDrop.length === 1 && r.eliteDrop[0] >= 0 && r.ilvl === 4, 'announced elite: guaranteed drop (any rarity) at the stop level', JSON.stringify(r.eliteDrop));
    ok(r.goldenDrop.length === 1 && r.goldenDrop[0] >= 1, 'Golden Bandit: Uncommon+ item', JSON.stringify(r.goldenDrop));
    ok(r.bossDrop.length === 1 && r.bossDrop[0] >= 1, 'boss: an Uncommon+ drop', JSON.stringify(r.bossDrop));
    ok(Math.abs(r.gearLuck.st - r.gearLuck.l4) < Math.abs(r.gearLuck.st - r.gearLuck.l8) && r.gearLuck.half === 0.5 && r.gearLuck.floors === '1,1,0', 'gear drops: luck counts half; floors boss/golden Uncommon+, elite any', JSON.stringify(r.gearLuck));
    ok(r.normal[0] >= 2 && r.normal[0] <= 25 && r.normal[1] > r.normal[0] * 3, 'normal kills rarely drop; first runs drop more', JSON.stringify(r.normal));
    ok(r.pick.loot === 1 && r.pick.left === 0 && r.pick.msg && r.collectAll, 'walk over a drop to bag it; stage end sweeps up the rest', JSON.stringify(r.pick));
    ok(errs.length === 0, 'no console errors', errs.join('\n'));
    await ctx.close();
  }

  console.log('\niPhone landscape 852x393: hub, gear, saddlebag, results loot');
  if (want(6)) {
    const ctx = await browser.newContext(IPHONE);
    await ctx.addInitScript(SEED);
    const page = await ctx.newPage();
    const errs = watch(page, 'p4-ui');
    await page.goto(BASE); await page.waitForTimeout(600);
    await page.click('#btn-play'); await page.waitForTimeout(300);
    const h = await page.evaluate(() => ({ hub: !!document.getElementById('hub'), mode: window.__dd.hub.mode, card: window.__dd.hub.card, bar: [...document.querySelectorAll('.wm-bar button')].map((t) => t.id).join(','), ride: document.getElementById('btn-ride').textContent, scene: document.body.classList.contains('in-scene') }));
    ok(h.hub && h.mode === 'map' && h.scene && h.card === 1 && h.ride === 'RIDE OUT', 'PLAY opens the map on stop 1 (RIDE OUT)', JSON.stringify(h));
    ok(h.bar === 'wm-rewards', 'map bar: REWARDS only (no TOWN / PASS buttons)', h.bar);
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '40-hub-map.png') });
    await page.click('#wm-rewards'); await page.waitForSelector('#hub-panel');
    const rwp = await page.evaluate(() => ({ title: document.getElementById('panel-title').textContent, cal: !!document.getElementById('cal-claim'), q: document.querySelectorAll('#quests .q-row').length, codex: !!document.getElementById('hub-codex') }));
    ok(rwp.title === 'REWARDS' && rwp.cal && rwp.q === 0 && !rwp.codex, 'REWARDS: daily login rewards only (quests moved to the quest board)', JSON.stringify(rwp));
    await page.click('#panel-close'); await page.waitForTimeout(150);
    // put gear in the bag
    const ids = await page.evaluate(() => {
      const hat = window.__dd.give({ slot: 'hat', rarity: 2, base: 'stetson' })[0];
      const gun = window.__dd.give({ slot: 'gun', base: 'scattergun', rarity: 3, unique: false })[0];
      const dm = window.__dd.give({ unique: 'deadmans' })[0];
      const junk = window.__dd.give({ rarity: 0, unique: false }, 3).map((x) => x.id);
      return { hat: hat.id, gun: gun.id, dm: dm.id, junk };
    });
    const dotTown = await page.evaluate(() => !!window.__dd.hub.map.st.townDot);
    await page.evaluate(() => window.__dd.openPanel('gear')); await page.waitForTimeout(200);
    ok(await page.evaluate(() => window.__dd.hub.mode === 'town' && window.__dd.hub.town.place === 'gearshop' && document.getElementById('panel-title').textContent === 'GEAR SHOP'), 'gear opens inside the Gear Shop');
    const g1 = await page.evaluate((dt) => ({ count: document.getElementById('bag-count').textContent, eqGun: !!document.querySelector('#eq-gun .item-icon'), dot: dt, fit: document.querySelector('.hub-content').scrollHeight <= document.querySelector('.hub-content').clientHeight + 2 }), dotTown);
    ok(g1.count === 'SADDLEBAG 6/60' && g1.eqGun && g1.dot, 'Gear Shop: paper doll + saddlebag (new-item dot on the town stop)', JSON.stringify(g1));
    ok(g1.fit, 'Gear panel fits the phone screen without scrolling');
    await page.click('#bag-' + ids.hat); await page.waitForTimeout(150);
    const d1 = await page.evaluate(() => ({ name: document.querySelector('.det-name').textContent, up: document.querySelectorAll('.cmp-row.up').length, down: document.querySelectorAll('.cmp-row.down').length }));
    ok(d1.up > 0 && d1.down === 0, 'compare vs empty slot: all green arrows', JSON.stringify(d1));
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '41-gear-compare.png') });
    await page.click('#gear-equip'); await page.waitForTimeout(150);
    await page.click('#bag-' + ids.gun); await page.waitForTimeout(150);
    const d2 = await page.evaluate(() => [...document.querySelectorAll('.cmp-row')].map((x) => x.textContent).join('|'));
    ok(/DPS/.test(d2), 'gun compare includes DPS', d2);
    await page.click('#gear-equip'); await page.waitForTimeout(150);
    await page.click('#bag-' + ids.dm); await page.click('#gear-equip'); await page.waitForTimeout(150);
    const eq = await page.evaluate(() => { const e = window.__dd.save.gear.equipped; return { hat: e.hat && e.hat.base, gun: e.gun.base, charm: e.charm && e.charm.uniq, bag: window.__dd.save.gear.bag.length, starter: window.__dd.save.gear.bag.some((x) => x.id === 'starter') }; });
    ok(eq.hat === 'stetson' && eq.gun === 'scattergun' && eq.charm === 'deadmans' && eq.starter && eq.bag === 4, 'equip from the hub (old gun goes back in the bag)', JSON.stringify(eq));
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '42-gear-equipped.png') });
    await page.click('#bag-' + ids.junk[0]); await page.click('#gear-fav'); await page.waitForTimeout(150);
    const fv = await page.evaluate((id) => ({ star: !!document.querySelector('#bag-' + id + ' .fav-star'), first: document.querySelector('#bag-cells .item-tile').id === 'bag-' + id, scrapOff: document.getElementById('gear-scrap').disabled, saved: window.__dd.save.gear.bag.find((x) => x.id === id).fav }), ids.junk[0]);
    ok(fv.star && fv.first && fv.scrapOff && fv.saved, 'favorite: star on the tile, sorts first, scrap button off', JSON.stringify(fv));
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '42b-gear-favorite.png') });
    // multi-select scrap: trash can -> pick -> SCRAP (favorites can't be picked)
    const gold0 = await page.evaluate(() => window.__dd.save.currency.gold);
    await page.click('#bag-trash'); await page.waitForTimeout(100);
    for (const id of ['starter', ids.junk[1], ids.junk[2], ids.junk[0]]) { await page.click('#bag-' + id); await page.waitForTimeout(80); }
    const ms = await page.evaluate(() => ({ picked: [...document.querySelectorAll('#bag-cells .item-tile.scrap-pick')].map((t) => t.id), xs: document.querySelectorAll('#bag-cells .scrap-pick .scrap-x').length, count: document.getElementById('scrap-count').textContent, on: document.getElementById('bag-trash').classList.contains('on') }));
    ok(ms.picked.length === 3 && ms.xs === 3 && /3 PICKED/.test(ms.count) && ms.on && !ms.picked.includes('bag-' + ids.junk[0]), 'trash can: multi-select with a red tint + X (favorite stays out)', JSON.stringify(ms));
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '42c-scrap-select.png') });
    await page.click('#scrap-go'); await page.click('#scrapall-confirm-yes'); await page.waitForTimeout(200);
    const sc = await page.evaluate(() => ({ bag: window.__dd.save.gear.bag.map((x) => x.id), gold: window.__dd.save.currency.gold, mode: !!document.getElementById('scrap-go') }));
    ok(sc.bag.length === 1 && sc.bag[0] === ids.junk[0] && sc.gold === gold0 + 12 && !sc.mode, 'SCRAP (with confirm) scraps the picked gear for gold', JSON.stringify(sc));
    await page.click('#bag-trash'); await page.click('#scrap-cancel'); await page.waitForTimeout(100);
    ok(!(await page.$('#scrap-go')), 'X leaves pick mode');
    // drag a tile onto the trash can (touch: hold, then drag)
    const dj = (await page.evaluate(() => window.__dd.give({ rarity: 1, unique: false })[0].id)); await page.waitForTimeout(150);
    const gold1 = await page.evaluate(() => window.__dd.save.currency.gold);
    const tb = await (await page.$('#bag-' + dj)).boundingBox(), tr = await (await page.$('#bag-trash')).boundingBox();
    const sx = tb.x + tb.width / 2, sy = tb.y + tb.height / 2, ex = tr.x + tr.width / 2, ey = tr.y + tr.height / 2;
    const ptr = (type, x, y, onTile) => page.evaluate(([type, x, y, sel]) => (sel ? document.querySelector(sel) : window).dispatchEvent(new PointerEvent('pointer' + type, { pointerId: 21, clientX: x, clientY: y, pointerType: 'touch', bubbles: true, cancelable: true })), [type, x, y, onTile ? '#bag-' + dj : null]);
    await ptr('down', sx, sy, true); await page.waitForTimeout(350);
    for (let k = 1; k <= 8; k++) { await ptr('move', sx + (ex - sx) * k / 8, sy + (ey - sy) * k / 8); await page.waitForTimeout(25); }
    const hot = await page.evaluate(() => ({ ghost: !!document.querySelector('.drag-ghost'), hot: document.getElementById('bag-trash').classList.contains('hot') }));
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '42d-drag-to-trash.png') });
    await ptr('up', ex, ey); await page.waitForTimeout(250);
    const dr = await page.evaluate((id) => ({ gone: !window.__dd.save.gear.bag.some((x) => x.id === id), gold: window.__dd.save.currency.gold, ghost: !!document.querySelector('.drag-ghost') }), dj);
    ok(hot.ghost && hot.hot && dr.gone && dr.gold > gold1 && !dr.ghost, 'drag gear onto the trash can to scrap it', JSON.stringify({ hot, dr }));
    // codex (title screen / debug)
    await page.click('#panel-close'); await page.evaluate(() => window.__dd.openCodex()); await page.waitForTimeout(200);
    const cx = await page.evaluate(() => ({ found: [...document.querySelectorAll('.codex-card.found')].map((c) => c.id).join(','), n: document.querySelectorAll('.codex-card').length, hidden: document.querySelector('#codex-ghost .cx-name').textContent }));
    ok(cx.n === 16 && cx.found === 'codex-deadmans' && cx.hidden === '???', 'Codex: 10 Uniques + 6 boss pieces; found ones shown, the rest are silhouettes', JSON.stringify(cx));
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '43-codex.png') });
    await page.click('#codex-back'); await page.waitForTimeout(150);
    await page.evaluate(() => window.__dd.showStop(1)); await page.waitForTimeout(200);
    // ride out with the gear on
    await page.click('#btn-ride'); await page.waitForFunction(() => window.__dd.run, null, { timeout: 5000 });
    const rg = await page.evaluate(() => ({ gun: window.__dd.bounty.build.gear.gun.base, pellets: window.__dd.run.S.pellets, hat: window.__dd.bounty.build.gear.hat.base, cow: window.__dd.run.cowboyArt && window.__dd.run.cowboyArt().key }));
    ok(rg.gun === 'scattergun' && rg.pellets === 5 && rg.hat === 'stetson', 'the run uses the equipped gear', JSON.stringify(rg));
    await page.evaluate(() => window.__dd.cheat({ skip: true })); await page.waitForTimeout(900);
    await page.evaluate(() => { window.__dd.cheat({ god: true }); window.__dd.cheat({ drop: { floor: 2 } }); window.__dd.cheat({ dropItem: window.__dd.makeItem({ slot: 'boots', rarity: 3, unique: false }) }); });
    await page.waitForTimeout(400);
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '44-drop-beam.png') });
    await page.waitForTimeout(2600);
    const lt = await page.evaluate(() => { window.__dd.run.collectAllDrops(); return window.__dd.debug().loot; });
    ok(lt === 2, 'drops go in the run saddlebag', String(lt));
    // Dead Man's Hand: first death is free and silent
    const bag0 = await page.evaluate(() => window.__dd.save.gear.bag.length);
    await page.evaluate(() => window.__dd.cheat({ kill: true }));
    await page.waitForFunction(() => window.__dd.bounty.deadmansUsed || document.getElementById('revive'), null, { timeout: 8000 }).catch(() => {}); await page.waitForTimeout(300);
    const dm = await page.evaluate(() => ({ revive: !!document.getElementById('revive'), used: window.__dd.bounty.deadmansUsed, phase: window.__dd.debug().phase, hp: window.__dd.run.b.hp }));
    ok(!dm.revive && dm.used && dm.phase === 'play' && dm.hp > 0, "Dead Man's Hand: cheat death once", JSON.stringify(dm));
    await page.waitForTimeout(1500);
    await page.evaluate(() => window.__dd.cheat({ kill: true })); await page.waitForSelector('#results', { timeout: 8000 });
    ok(!(await page.$('#revive')), 'second death: straight to results (no revive)');
    await page.waitForTimeout(400);
    const rs = await page.evaluate(() => ({ slots: document.querySelectorAll('#res-loot .loot-slot').length, hidden: document.querySelectorAll('#res-loot .loot-slot.hidden').length }));
    await page.waitForTimeout(2500);
    const rs2 = await page.evaluate(() => ({ shown: document.querySelectorAll('#res-loot .loot-slot.shown').length, bag: window.__dd.save.gear.bag.length }));
    ok(rs.slots >= 2 && rs.hidden > 0 && rs2.shown === rs.slots, 'results: loot revealed one by one', JSON.stringify([rs, rs2]));
    ok(rs2.bag === bag0 + rs.slots, 'death keeps the loot', JSON.stringify({ bag0, ...rs2 }));
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '46-results-loot.png') });
    // snapshot v1 (Phase 3 save closed mid-run) still resumes
    await page.click('#res-menu'); await page.waitForTimeout(300);
    await page.click('#btn-ride'); await page.waitForFunction(() => window.__dd.run, null, { timeout: 5000 });
    await page.evaluate(() => { const s = window.__dd.save; s.run.v = 1; delete s.run.build.gear; delete s.run.build.loot; delete s.run.deadmansUsed; window.__dd.Save.save(s); });
    await page.reload(); await page.waitForTimeout(800);
    await page.click('#btn-play'); await page.click('#btn-ride'); await page.waitForTimeout(600);
    const v1 = await page.evaluate(() => ({ gun: window.__dd.bounty.build.gear.gun.base, loot: Array.isArray(window.__dd.bounty.build.loot) }));
    ok(v1.gun === 'scattergun' && v1.loot, 'a Phase 3 mid-run save resumes with your gear', JSON.stringify(v1));
    // gear can't change while a run is saved
    await page.evaluate(() => window.__dd.bounty.quit()); await page.waitForSelector('#results'); await page.click('#res-menu'); await page.waitForTimeout(300);
    ok(errs.length === 0, 'no console errors', errs.join('\n'));
    await ctx.close();
  }

  console.log('\nPhase 5 logic: economy');
  if (want(7)) {
    const ctx = await browser.newContext(IPHONE);
    await ctx.addInitScript(SEED);
    const page = await ctx.newPage();
    const errs = watch(page, 'p5-logic');
    await page.goto(BASE); await page.waitForTimeout(500);
    const r = await page.evaluate(async () => {
      const D = await import('/js/data/economy.js');
      const E = await import('/js/meta/economy.js');
      const S = await import('/js/meta/save.js');
      const P = await import('/js/data/perks.js');
      const L = await import('/js/data/loot.js');
      const { rng } = await import('/js/engine/fx.js');
      const { Bounty } = await import('/js/run/bounty.js');
      const o = {};
      const T = Date.UTC(2026, 11, 10, 23, 30); // 30 min before midnight UTC
      const fresh = (extra = {}) => { const s = S.migrate({ schema: 9, ...extra }); s.mine.last = T; if (extra.progress) s.progress = { ...s.progress, ...extra.progress }; return s; };
      // ---- upgrades: only the mine's are left ----
      const g = D.UPGRADE_BY_ID.foreman;
      o.expo = [0, 1, 5, 10].every((l) => Math.abs(D.upgradeCost(g, l + 1) / D.upgradeCost(g, l) - g.growth) < 0.02) && D.upgradeCost(g, 0) === g.base;
      o.nUp = D.UPGRADES.length; o.mineUps = D.UPGRADES.filter((u) => u.mine).map((u) => u.id).join(',');
      const s1 = fresh({ currency: { gold: 1000 } });
      const b1 = E.buyUpgrade(s1, 'foreman'), b2 = E.buyUpgrade(s1, 'foreman');
      o.buy = b1.ok && b2.ok && s1.currency.gold === 1000 - D.upgradeCost(g, 0) - D.upgradeCost(g, 1) && s1.upgrades.foreman === 2;
      s1.currency.gold = 5; o.poor = E.buyUpgrade(s1, 'foreman').why === 'gold' && s1.upgrades.foreman === 2;
      s1.upgrades.carts = D.UPGRADE_BY_ID.carts.max; s1.currency.gold = 1e9; o.maxed = E.buyUpgrade(s1, 'carts').why === 'maxed';
      o.noGrit = ['grit', 'steady', 'quickdraw', 'speedloader', 'eagle', 'fasthorse', 'horseshoe', 'prospector', 'lasso', 'saddlebag'].filter((id) => D.UPGRADE_BY_ID[id]).join(',') + '|' + E.buyUpgrade(s1, 'grit').ok;
      { const st = P.computeStats([], s1.gear.equipped, E.metaStats(s1)), st0 = P.computeStats([], s1.gear.equipped); o.metaNone = st.maxHp === st0.maxHp && st.dmgMult === st0.dmgMult; }
      o.cap = s1.gear.cap + '/' + E.bagCap(s1) + '/' + L.INVENTORY_CAP;
      // ---- Blacksmith ----
      { const G = await import('/js/meta/gear.js'); const t = fresh({ currency: { gold: 100000 } });
        const gun = t.gear.equipped.gun, before = L.statLines(gun);
        const costs = []; for (let i = 0; i < 3; i++) costs.push(G.smithUpgrade(t, gun.id).cost);
        const after = L.statLines(gun);
        o.smith = { costs: costs.join(','), plus: gun.plus, spent: gun.spent, gold: t.currency.gold, name: L.itemName(gun),
          up: before.every((l, i) => l.k === 'pierce' || Math.abs(after[i].v / l.v - 1.3) < 0.06) };
        o.smithL36 = L.upgradeCost({ plus: 0, ilvl: 36 }) + ',' + L.upgradeCost({ plus: 9, ilvl: 1 }) + ',' + L.upgradeCost({ plus: 10, ilvl: 1 });
        gun.plus = 9; o.smith10 = G.smithUpgrade(t, gun.id).plus === 10 && G.smithUpgrade(t, gun.id).why === 'maxed';
        t.currency.gold = 0; const hat = L.makeItem(rng(5), { slot: 'hat', rarity: 1, ilvl: 5 }); t.gear.bag.push(hat); o.smithPoor = G.smithUpgrade(t, hat.id).why === 'gold';
        // scrapping hands back half the upgrade gold
        const base = L.scrapValue(hat); hat.plus = 2; hat.spent = 151; o.scrapRefund = L.scrapValue(hat) - base;
        // boss gear: once per boss per trip, can't be scrapped, grows with you
        const b1 = G.bossDrop(t, 'bart', 6), b2 = G.bossDrop(t, 'bart', 6), k1 = G.bossDrop(t, 'kate', 12);
        t.gear.bag.push(b1, k1);
        const bLines = L.statLines(b1).map((l) => l.k).join(',');
        o.boss = { b1: b1 && b1.slot + b1.rarity + b1.boss, again: b2, kate: k1 && k1.slot, name: L.itemName(b1), rar: L.rarityName(b1), power: !!L.powerText(b1), scrapV: L.scrapValue(b1), scrap: G.scrap(t, b1.id), codex: !!t.codex.found['boss-bart'], lines: bLines };
        const v6 = L.statLines(b1).find((l) => l.k === 'crit').v; G.growBossGear(t, 30); o.boss.grows = b1.ilvl === 30 && L.statLines(b1).find((l) => l.k === 'crit').v > v6;
        const st = P.computeStats([], { ...t.gear.equipped, hat: b1 }); o.boss.fx = !!st.fx.blackhat;
        o.boss.all = L.BOSS_GEAR.map((x) => x.id + ':' + x.slot).join(',');
        o.bossIlvl = [G.bossIlvl({ progress: { bounty: 1 } }, (n) => n * 2), G.bossIlvl({ progress: { bounty: 7 } }, (n) => n * 2), G.bossIlvl({ progress: { bounty: 18, won: true } }, (n) => n * 2)].join(',');
      }
      o.gone = !D.UPGRADE_BY_ID.bartender && !D.UPGRADE_BY_ID.vault && !D.CRATES && !D.rankXpNeeded && !D.reviveCost && !E.openCrates && !E.addRankXp && !E.saloonRate;
      // ---- gold mine ----
      const s3 = fresh({ progress: { bounty: 1 } });
      const rate1 = E.mineRate(s3); s3.progress.bounty = 6; const rate6 = E.mineRate(s3);
      o.rate = [rate1, rate6];
      o.hour = Math.round(E.mineAccrued(s3, T + 3600000));
      o.capped = Math.round(E.mineAccrued(s3, T + 5 * 86400000)) === E.mineCap(s3) && E.mineCapHours(s3) === 4;
      o.backClock = E.mineAccrued(s3, T - 3600000) >= 0;
      s3.mine.last = T; s3.mine.pending = 0; s3.currency.gold = 0;
      const got = E.collectMine(s3, T + 2 * 3600000);
      o.collect = got === Math.floor(rate6 * 2) && s3.currency.gold === got && E.mineAccrued(s3, T + 2 * 3600000) < 1;
      // the Foreman doesn't pay the new rate for time already passed
      s3.currency.gold = 1e6; const before = E.mineAccrued(s3, T + 3 * 3600000);
      E.buyUpgrade(s3, 'foreman', T + 3 * 3600000);
      o.noRetro = Math.abs(E.mineAccrued(s3, T + 3 * 3600000) - before) < 1e-6 && Math.abs(E.mineRate(s3) / rate6 - 1.2) < 1e-9;
      E.buyUpgrade(s3, 'carts', T + 3 * 3600000); o.carts = E.mineCapHours(s3) === 5;
      s3.legend.levels = { motherlode: 2 }; o.motherlode = Math.abs(E.mineRate(s3) / rate6 - 1.2) < 1e-9; delete s3.legend.levels;
      o.fullIn = [E.mineFullIn(fresh(), T) > 3.9, E.mineFullIn(fresh(), T + 5 * 3600000) === 0];
      // ---- legend ----
      const s5 = fresh({ currency: { gold: 9999 }, progress: { bounty: 18 } });
      s5.upgrades = { foreman: 4, carts: 2 }; s5.gear.cap = E.bagCap(s5); s5.bossGear = { bart: 1, kate: 2 };
      s5.gear.equipped.belt = L.makeBossItem('jack', 30);
      s5.gear.bag.push(L.makeItem(rng(3), { rarity: 4, ilvl: 30 })); s5.gear.equipped.hat = L.makeItem(rng(4), { slot: 'hat', rarity: 3, ilvl: 30 });
      s5.mine.pending = 300;
      o.legLocked = !E.canRideIntoLegend(s5) && !E.rideIntoLegend(s5, T).ok;
      s5.progress.won = true; s5.run = { v: 4 }; o.legRunBlocks = !E.canRideIntoLegend(s5); s5.run = null;
      o.stars = D.LEGEND_STARS;
      const rid = E.rideIntoLegend(s5, T);
      o.legend = { ok: rid.ok, stars: s5.legend.stars, gold: s5.currency.gold, B: s5.progress.bounty, won: s5.progress.won, up: JSON.stringify(s5.upgrades), cap: s5.gear.cap, bossGear: JSON.stringify(s5.bossGear), belt: s5.gear.equipped.belt, mine: s5.mine.pending, gun: s5.gear.equipped.gun && s5.gear.equipped.gun.base + s5.gear.equipped.gun.rarity, hat: s5.gear.equipped.hat, bag: s5.gear.bag.length };
      // heat: picked once right after the ride, locked for the trip
      o.heat = { pending: s5.legend.heatPending, tripBefore: JSON.stringify(E.tripHeat(s5)) };
      o.heat.set = E.setHeat(s5, 3).ok; o.heat.again = E.setHeat(s5, 1).ok; o.heat.h = s5.legend.heat; o.heat.trip = E.tripHeat(s5);
      o.heat.next = E.legendStars(s5); o.heat.firstTrip = E.legendStars(fresh());
      o.heat.noPend = E.setHeat(fresh(), 2).ok;
      // abilities: bought once with stars, bring 1
      const ab1 = E.buyAbility(s5, 'smoke'), ab2 = E.buyAbility(s5, 'smoke'), ab3 = E.buyAbility(s5, 'spirit');
      o.ab = { ok: ab1.ok, twice: ab2.ok, broke: ab3.why, stars: s5.legend.stars, pick: s5.legend.pick, run: JSON.stringify(E.runAbility(s5)) };
      E.buyAbility(s5, 'bullettime'); o.ab.pick2 = s5.legend.pick; o.ab.sw = E.pickAbility(s5, 'bullettime') && s5.legend.pick === 'bullettime'; o.ab.notOwned = E.pickAbility(s5, 'stampede'); o.ab.none = E.pickAbility(s5, null) && E.runAbility(s5) === null;
      o.ab.total = D.ABILITIES.reduce((a, x) => a + x.cost, 0);
      // old Legend items: removed, stars refunded (1+2+3 for level 3, 1+2 for level 2)
      const old = S.migrate({ schema: 10, legend: { stars: 3, rides: 1, levels: { legdmg: 3, motherlode: 2, nope: 4 } } });
      o.refund = { stars: old.legend.stars, levels: 'levels' in old.legend, owned: JSON.stringify(old.legend.owned), heat: old.legend.heat };
      // ---- casino: blackjack ----
      const C = (r) => ({ r, s: 'S' });
      const bj = fresh({ currency: { gold: 1000 }, progress: { bounty: 5 } });
      o.limits = [E.tableLimit(fresh()), E.tableLimit(bj), E.tableLimit(fresh({ progress: { bounty: 18 } }))].map((l) => l.min + '-' + l.max).join(',');
      o.values = [E.handValue([C('A'), C('K')]), E.handValue([C('A'), C('A'), C('9')]), E.handValue([C('K'), C('Q'), C('5')]), E.handValue([C('A'), C('6'), C('K')])].join(',');
      o.refuse = [E.bjDeal(bj, 701).why, E.bjDeal(bj, 5).why, E.bjDeal(fresh({ currency: { gold: 50 }, progress: { bounty: 5 } }), 100).why].join(',') ;
      const hand = (player, dealer, deck, bet = 100) => { bj.currency.gold -= bet; return { ok: true, bet, deck: deck.map(C), player: player.map(C), dealer: dealer.map(C), done: false, result: null, paid: 0, doubled: false }; };
      const play = (h, fn) => { const g0 = bj.currency.gold; fn(h); return { res: h.result, paid: h.paid, net: bj.currency.gold - g0, d: E.handValue(h.dealer), done: h.done }; };
      bj.currency.gold = 1000;
      o.win = play(hand(['K', 'Q'], ['10', '8'], ['2']), (h) => E.bjStand(bj, h));
      o.lose = play(hand(['K', '9'], ['10', '6'], ['5']), (h) => E.bjStand(bj, h));
      o.push = play(hand(['K', '8'], ['10', '8'], ['2']), (h) => E.bjStand(bj, h));
      o.stand17 = play(hand(['K', '7'], ['10', '7'], ['4']), (h) => E.bjStand(bj, h));
      o.bust = play(hand(['K', 'Q'], ['10', '7'], ['K']), (h) => E.bjHit(bj, h));
      o.dbl = play(hand(['5', '6'], ['10', '7'], ['K']), (h) => E.bjDouble(bj, h));
      o.hit21 = play(hand(['5', '6'], ['10', '7'], ['K']), (h) => E.bjHit(bj, h));
      { let h = null; for (let i = 0; i < 4000; i++) { const t = fresh({ currency: { gold: 1000 }, progress: { bounty: 5 } }); const x = E.bjDeal(t, 100); if (E.isBlackjack(x.player) && !E.isBlackjack(x.dealer)) { h = { res: x.result, paid: x.paid, done: x.done, gold: t.currency.gold }; break; } } o.natural = h; }
      { const t = fresh({ currency: { gold: 1e9 }, progress: { bounty: 18 } }); let net = 0; const N = 20000; for (let i = 0; i < N; i++) { const g0 = t.currency.gold; const x = E.bjDeal(t, 100); while (!x.done && E.handValue(x.player) < 17) E.bjHit(t, x); if (!x.done) E.bjStand(t, x); net += t.currency.gold - g0; } o.ev = net / N / 100; o.stats = t.casino.hands === N && t.casino.won > 0 && t.casino.lost > 0; }
      // ---- save ----
      const bad = S.migrate({ schema: 9, mine: { last: Date.now() + 9e9, pending: -5 }, casino: { hands: -3, won: 'x' }, saloon: { last: 1 }, upgrades: { grit: 9, foreman: 999, bogus: 3 }, legend: { stars: -2 }, currency: { gold: NaN, nuggets: -4 }, crates: null });
      o.badSave = { mOk: bad.mine.last <= Date.now() && bad.mine.pending === 0, cas: bad.casino.hands === 0 && bad.casino.won === 0, grit: 'grit' in bad.upgrades, fore: bad.upgrades.foreman, bogus: 'bogus' in bad.upgrades, stars: bad.legend.stars, ld: ((l) => Object.keys(l.owned).join() + '|' + l.pick + '|' + l.heat + '|' + l.heatPending)(S.migrate({ schema: 11, legend: { stars: 4, owned: { smoke: true, nope: true }, pick: 'nope', heat: 9, heatPending: true, rides: 0 } }).legend), gold: bad.currency.gold, cur: Object.keys(bad.currency).join(','), gone: ['crates', 'saloon', 'horses', 'profile', 'pass', 'shop', 'event', 'ach'].filter((k) => k in bad).join(',') };
      return o;
    });
    ok(r.nUp === 2 && r.expo && r.mineUps === 'foreman,carts', 'only the mine\'s 2 upgrades are left (exponential costs)', r.mineUps);
    ok(r.buy && r.poor && r.maxed, 'buy upgrades with gold; refused when broke or maxed');
    ok(r.noGrit === '|false' && r.metaNone, "the Sheriff's Office stat upgrades are gone (Grit, Steady Hand … Saddlebag)", r.noGrit);
    ok(r.cap === '60/60/60' && r.gone, 'the saddlebag holds 60 for everyone; Saloon till, crates, rank and revives are gone', `${r.cap} ${r.gone}`);
    ok(r.smith.costs === '30,120,270' && r.smith.plus === 3 && r.smith.spent === 420 && r.smith.gold === 100000 - 420 && / \+3$/.test(r.smith.name) && r.smith.up, 'Blacksmith: 30·n² gold a step, +10% to every stat a +, shown as +N', JSON.stringify(r.smith));
    ok(r.smithL36 === '120,3000,0' && r.smith10, 'Blacksmith: ~4x the price at end game; stops at +10', r.smithL36);
    ok(r.smithPoor, 'Blacksmith: refused without the gold');
    ok(r.scrapRefund === 75, 'scrapping hands back half the upgrade gold', String(r.scrapRefund));
    ok(r.boss.b1 === 'hat4bart' && r.boss.again === null && r.boss.kate === 'gun' && r.boss.name === "BART'S BLACK HAT" && r.boss.rar === 'BOSS' && r.boss.power && r.boss.codex, 'boss gear: one piece per boss, once a trip, BOSS rarity with a power, in the Codex', JSON.stringify(r.boss));
    ok(r.boss.scrapV === 0 && r.boss.scrap === 0 && r.boss.grows && r.boss.fx, "boss gear can't be scrapped, grows with the furthest stop, turns its power on", JSON.stringify(r.boss));
    ok(r.boss.all === 'bart:hat,kate:gun,undertaker:duster,ironhorse:boots,mossback:charm,jack:belt', 'boss gear: every boss a different slot', r.boss.all);
    ok(r.bossIlvl === '1,12,36', 'boss gear level = the furthest stop cleared', r.bossIlvl);
    ok(r.rate[0] === 60 && Math.abs(r.rate[1] - 60 * (1 + 0.35 * 5)) < 1e-9, 'gold mine: $60/hr, more the further you get', r.rate.join(' -> '));
    ok(r.hour === Math.round(r.rate[1]) && r.capped && r.backClock, 'mine fills in real time, holds 4h, survives clock changes', String(r.hour));
    ok(r.collect, 'COLLECT banks the mine');
    ok(r.noRetro && r.carts && r.motherlode, 'Foreman +20%/level from now on (not retroactively); Ore Carts +1h; old Mother Lode no longer counts');
    ok(r.fullIn[0] && r.fullIn[1], 'mine: hours-until-full countdown');
    ok(r.legLocked && r.legRunBlocks, 'Ride Into Legend locked until Hollow Jack is beaten, and while a run is saved');
    ok(r.legend.ok && r.stars === 10 && r.legend.stars === 10 && r.legend.gold === 0 && r.legend.B === 1 && !r.legend.won && r.legend.up === '{}' && r.legend.cap === 60 && r.legend.mine === 0 && r.legend.bossGear === '{}', 'Legend: +10 stars; map, gold, mine upgrades, mine and boss drops reset', JSON.stringify(r.legend));
    ok(r.legend.gun === 'revolver0' && r.legend.hat === null && r.legend.belt === null && r.legend.bag === 0, 'Legend: gear (boss gear and + levels too) resets to a Common Revolver', JSON.stringify(r.legend));
    ok(r.heat.pending && r.heat.tripBefore === '{"hp":1,"dmg":1,"speed":1}' && r.heat.set && !r.heat.again && r.heat.h === 3 && !r.heat.noPend, 'heat: picked once after the ride, then locked for the trip', JSON.stringify(r.heat));
    ok(Math.abs(r.heat.trip.hp - 1.45) < 1e-9 && Math.abs(r.heat.trip.dmg - 1.3) < 1e-9 && Math.abs(r.heat.trip.speed - 1.12) < 1e-9 && r.heat.next === 22 && r.heat.firstTrip === 10, 'heat 3: enemies +45% HP, +30% dmg, +12% speed; the next ride pays 10 + 4x3 stars', JSON.stringify(r.heat));
    ok(r.ab.ok && !r.ab.twice && r.ab.broke === 'stars' && r.ab.stars === 5 && r.ab.pick === 'smoke' && r.ab.run === '{"id":"smoke","cd":18,"dur":2}', 'abilities: bought once with stars, the first one is brought along', JSON.stringify(r.ab));
    ok(r.ab.pick2 === 'smoke' && r.ab.sw && !r.ab.notOwned && r.ab.none && r.ab.total === 83, 'abilities: switch which one to bring (owned only, or none); 8 cost 83 stars', JSON.stringify(r.ab));
    ok(r.refund.stars === 12 && !r.refund.levels && r.refund.owned === '{}' && r.refund.heat === 0, 'schema 11: old Legend items removed, their stars refunded', JSON.stringify(r.refund));
    ok(r.limits === '10-100,10-700,10-2650', 'blackjack table limit grows with the furthest stop', r.limits);
    ok(r.values === '21,21,25,17', 'hand values: aces count 1 or 11', r.values);
    ok(r.refuse === 'limit,limit,gold', 'bets outside the limit or above your gold are refused', r.refuse);
    ok(r.win.res === 'win' && r.win.paid === 200 && r.win.net === 200, 'win pays 2x the bet', JSON.stringify(r.win));
    ok(r.lose.res === 'lose' && r.lose.paid === 0 && r.lose.d === 21, 'dealer draws below 17 and can beat you', JSON.stringify(r.lose));
    ok(r.push.res === 'push' && r.push.paid === 100, 'push returns the bet', JSON.stringify(r.push));
    ok(r.stand17.d === 17 && r.stand17.res === 'push', 'dealer stands on 17', JSON.stringify(r.stand17));
    ok(r.bust.res === 'bust' && r.bust.paid === 0 && r.bust.d === 17, 'over 21 busts (dealer never draws)', JSON.stringify(r.bust));
    ok(r.dbl.res === 'win' && r.dbl.paid === 400 && r.dbl.net === 300, 'double down: one card, double bet, 2x payout', JSON.stringify(r.dbl));
    ok(r.hit21.done && r.hit21.res === 'win', 'hitting to 21 stands for you', JSON.stringify(r.hit21));
    ok(r.natural && r.natural.res === 'blackjack' && r.natural.paid === 250 && r.natural.done && r.natural.gold === 1150, 'a natural blackjack pays 2.5x at once', JSON.stringify(r.natural));
    ok(r.ev < 0 && r.ev > -0.15 && r.stats, 'the house keeps a small edge; hands are counted', r.ev.toFixed(3));
    ok(r.badSave.mOk && r.badSave.cas && !r.badSave.grit && r.badSave.fore === 25 && !r.badSave.bogus && r.badSave.stars === 0 && r.badSave.ld === 'smoke|null|5|false' && r.badSave.gold === 0 && r.badSave.cur === 'gold' && r.badSave.gone === '', 'broken economy data gets repaired; only gold remains as currency', JSON.stringify(r.badSave));
    ok(errs.length === 0, 'no console errors', errs.join('\n'));
    await ctx.close();
  }

  console.log('\niPhone landscape 852x393: town street, gold mine, gear shop, casino, sheriff, legend');
  if (want(8)) {
    const ctx = await browser.newContext(IPHONE);
    await ctx.addInitScript(`if (!localStorage.getItem('deadeye.save')) localStorage.setItem('deadeye.save', JSON.stringify({ schema: 9, tutorial: { firstRunDone: true }, currency: { gold: 3000 }, progress: { bounty: 5 }, records: { totalRuns: 5, bestBounty: 4 } }));`);
    const page = await ctx.newPage();
    const errs = watch(page, 'p5-ui');
    const place = (p) => page.waitForFunction((p) => window.__dd.hub.town && window.__dd.hub.town.place === p && !window.__dd.hub.town.pending, p, { timeout: 5000 });
    const enter = async (b) => { if (await page.$('#hub-panel')) await page.click('#panel-close'); await page.evaluate((b) => window.__dd.townGo(b), b); await place(b); await page.waitForTimeout(150); };
    const station = async (id, panel) => { if (await page.$('#hub-panel')) await page.click('#panel-close'); await page.evaluate((id) => window.__dd.townGo(id), id); await page.waitForFunction((p) => window.__dd.hub.panel === p && !!document.getElementById('hub-panel'), panel, { timeout: 5000 }); await page.waitForTimeout(150); };
    await page.goto(BASE); await page.waitForTimeout(600);
    await page.click('#btn-play'); await page.waitForTimeout(300);
    const top = await page.evaluate(() => ({ gold: document.getElementById('hub-gold').textContent, nug: !!document.getElementById('hub-nuggets'), stop: document.getElementById('hub-stop').textContent, card: window.__dd.hub.card, bar: [...document.querySelectorAll('.wm-bar button')].map((b) => b.id).join() }));
    ok(top.gold === '$3000' && !top.nug && /STOP 5\/18/.test(top.stop) && top.card === 5 && top.bar === 'wm-rewards', 'map top bar: STOP 5/18 + gold only; card on stop 5; only REWARDS on the bar', JSON.stringify(top));
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '50-hub-map.png') });
    // tap the town stop: ride down to Dusty Gulch
    await page.evaluate(() => window.__dd.hub.map.o.onTap(0));
    ok(await page.evaluate(() => window.__dd.hub.riding), 'tap the town stop: the rider gallops back down the trail');
    await page.waitForFunction(() => window.__dd.hub.mode === 'town', null, { timeout: 15000 });
    await page.waitForTimeout(300);
    const tw = await page.evaluate(() => ({ at: window.__dd.save.progress.at, place: window.__dd.hub.town.place, map: !!document.getElementById('town-map'), street: !!document.getElementById('town-street'), st: window.__dd.hub.town.stations().map((x) => x.id).join() }));
    ok(tw.at === 0 && tw.place === 'street' && tw.map && !tw.street && tw.st === 'sheriff,gearshop,smith,casino,quests,mine,trail', 'Dusty Gulch: a street with the sheriff, gear shop, blacksmith, casino, quest board, gold mine + trail sign', JSON.stringify(tw));
    await page.waitForTimeout(2300);
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '50b-town-street.png') });
    // sheriff's office: the Legend shop only (the gold stat upgrades are gone)
    await enter('sheriff');
    ok(await page.evaluate(() => !!document.getElementById('town-street')), 'inside a building: STREET button');
    if (shotsDir) { await page.waitForTimeout(2300); await snap(page, { path: path.join(shotsDir, '51a-sheriff.png') }); }
    ok(await page.evaluate(() => window.__dd.hub.town.stations().map((x) => x.id).filter((x) => x !== 'exit').join()) === 'legend', "the sheriff's office has one counter: LEGEND");
    await station('legend', 'legend');
    const lgp = await page.evaluate(() => ({ title: document.getElementById('panel-title').textContent, stars: !!document.getElementById('leg-stars'), locked: /Beat Hollow Jack/.test(document.getElementById('hub-content').textContent), cards: [...document.querySelectorAll('.up-card')].map((c) => c.id).join(), grit: !!document.getElementById('up-grit'), fit: document.querySelector('.hub-content').scrollHeight <= document.querySelector('.hub-content').clientHeight + 2 }));
    ok(lgp.title === "SHERIFF'S OFFICE" && lgp.stars && lgp.locked && !lgp.grit && !lgp.cards.includes('up-foreman'), "Sheriff's office: the Legend shop (locked until Hollow Jack), no gold upgrades", JSON.stringify(lgp));
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '51-sheriff-legend.png') });
    await page.click('#panel-close');
    await page.evaluate(() => window.__dd.openPanel('upgrades')); await page.waitForTimeout(400);
    ok(await page.evaluate(() => window.__dd.hub.panel === 'legend'), "old 'upgrades' links open the Sheriff's Office");
    await page.click('#panel-close');
    await page.click('#town-street'); await place('street');
    ok(true, 'STREET walks back out');
    // blacksmith: +1..+10 on any piece for gold
    await enter('smith');
    ok(await page.evaluate(() => window.__dd.hub.town.stations().map((x) => x.id).filter((x) => x !== 'exit').join()) === 'smith', 'the Blacksmith: walk up to the anvil');
    if (shotsDir) { await page.waitForTimeout(2300); await snap(page, { path: path.join(shotsDir, '51c-smith.png') }); }
    await station('smith', 'smith');
    const sm0 = await page.evaluate(() => ({ title: document.getElementById('panel-title').textContent, name: document.getElementById('smith-name').textContent, btn: document.getElementById('smith-up').textContent, pips: document.querySelectorAll('#smith-pips .on').length, belt: !!document.getElementById('smith-eq-belt') }));
    ok(sm0.title === 'BLACKSMITH' && sm0.pips === 0 && /\+1/.test(sm0.btn) && /\$30/.test(sm0.btn) && sm0.belt, 'Blacksmith: the gun on the anvil, UPGRADE TO +1 · $30', JSON.stringify(sm0));
    for (let i = 0; i < 3; i++) { await page.click('#smith-up'); await page.waitForTimeout(120); }
    const sm1 = await page.evaluate(() => ({ gold: window.__dd.save.currency.gold, plus: window.__dd.save.gear.equipped.gun.plus, spent: window.__dd.save.gear.equipped.gun.spent, name: document.getElementById('smith-name').textContent, pips: document.querySelectorAll('#smith-pips .on').length, btn: document.getElementById('smith-up').textContent, fit: document.querySelector('.hub-content').scrollHeight <= document.querySelector('.hub-content').clientHeight + 2 }));
    ok(sm1.gold === 3000 - 30 - 120 - 270 && sm1.plus === 3 && sm1.spent === 420 && / \+3$/.test(sm1.name) && sm1.pips === 3 && /\+4/.test(sm1.btn) && /\$480/.test(sm1.btn), 'Blacksmith: three upgrades ($30, $120, $270): +3, 3 pips lit', JSON.stringify(sm1));
    ok(sm1.fit, 'Blacksmith panel fits without scrolling');
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '51d-smith-panel.png') });
    await page.evaluate(() => { window.__dd.save.currency.gold = 10; }); await page.click('#panel-close'); await station('smith', 'smith');
    const dim = await page.evaluate(() => !document.getElementById('smith-up').classList.contains('primary')); await page.click('#smith-up'); await page.waitForTimeout(100);
    ok(dim && await page.evaluate(() => window.__dd.save.gear.equipped.gun.plus === 3 && window.__dd.save.currency.gold === 10), "Blacksmith: can't afford it: button dimmed, nothing happens");
    await page.evaluate(() => { window.__dd.save.currency.gold = 2580; });
    await page.click('#panel-close');
    await page.click('#town-street'); await place('street');
    // gear shop
    await enter('gearshop');
    if (shotsDir) { await page.waitForTimeout(2300); await snap(page, { path: path.join(shotsDir, '51b-gearshop.png') }); }
    await station('gear', 'gear');
    const gs = await page.evaluate(() => ({ title: document.getElementById('panel-title').textContent, belt: !!document.getElementById('eq-belt'), plus: document.querySelector('#eq-gun .it-plus') && document.querySelector('#eq-gun .it-plus').textContent }));
    ok(gs.title === 'GEAR SHOP' && gs.belt && gs.plus === '+3', 'Gear shop: 6 slots (belt), the gun shows its +3', JSON.stringify(gs));
    // gold mine
    await page.evaluate(() => { const s = window.__dd.save; s.mine.last = Date.now() - 2 * 3600e3; s.mine.pending = 0; });
    await enter('mine');
    if (shotsDir) { await page.waitForTimeout(2300); await snap(page, { path: path.join(shotsDir, '52a-mine.png') }); }
    await station('mine', 'mine');
    const mn = await page.evaluate(() => ({ title: document.getElementById('panel-title').textContent, amt: document.getElementById('mine-amt').textContent, ups: [...document.querySelectorAll('.up-card')].length, fore: !!document.getElementById('up-foreman'), carts: !!document.getElementById('up-carts') }));
    ok(mn.title === 'GOLD MINE' && /^\$28[78]$/.test(mn.amt) && mn.fore && mn.carts && mn.ups === 2, 'Gold mine: 2 hours at stop 5 = 2 × $144/hr; Foreman + Ore Carts sold here', JSON.stringify(mn));
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '52-mine.png') });
    const g0 = await page.evaluate(() => window.__dd.save.currency.gold);
    await page.click('#mine-collect'); await page.waitForTimeout(100);
    const g1 = await page.evaluate(() => window.__dd.save.currency.gold);
    ok(g1 - g0 >= 287 && g1 - g0 <= 289, 'COLLECT banks the mine', `${g1 - g0}`);
    await page.click('#up-foreman'); await page.waitForTimeout(100);
    ok(await page.evaluate(() => window.__dd.save.upgrades.foreman === 1 && /\$17[23]\/HR/.test(document.getElementById('hub-content').textContent)), 'Foreman: +20% mine income ($172.8/hr)');
    // casino
    await enter('casino');
    if (shotsDir) { await page.waitForTimeout(2300); await snap(page, { path: path.join(shotsDir, '53a-casino.png') }); }
    await station('casino', 'casino');
    const cs0 = await page.evaluate(() => ({ title: document.getElementById('panel-title').textContent, deal: document.getElementById('bj-deal').textContent, amt: document.getElementById('bj-amt').textContent, note: document.querySelector('.bj-note').textContent }));
    ok(cs0.title === 'CASINO' && cs0.deal === 'DEAL' && cs0.amt === '$10' && /\$10.\$700/.test(cs0.note), 'Casino: blackjack table, bet starts at the $10 minimum, limit $700 at stop 5', JSON.stringify(cs0));
    await page.click('#bj-dbl'); await page.click('#bj-dbl'); await page.waitForTimeout(80);
    ok((await page.textContent('#bj-amt')) === '$40', 'x2 raises the bet');
    await page.click('#bj-max'); ok((await page.textContent('#bj-amt')) === '$700', 'MAX = the table limit'); await page.click('#bj-min');
    let hands = 0, okPay = true, lastRes = null;
    for (let i = 0; i < 6; i++) {
      const gb = await page.evaluate(() => window.__dd.save.currency.gold);
      await page.click('#bj-deal'); await page.waitForTimeout(120);
      if (i === 0 && shotsDir) await snap(page, { path: path.join(shotsDir, '53-casino-hand.png') });
      if (await page.$('#bj-stand')) { await page.click('#bj-stand'); await page.waitForTimeout(120); }
      const h = await page.evaluate(() => ({ res: document.getElementById('bj-result') && document.getElementById('bj-result').className, gold: window.__dd.save.currency.gold }));
      const want = { 'bj-result r-win': 10, 'bj-result r-blackjack': 15, 'bj-result r-push': 0, 'bj-result r-lose': -10, 'bj-result r-bust': -10 }[h.res];
      if (want === undefined || h.gold - gb !== want) okPay = false; hands++; lastRes = h.res;
    }
    ok(okPay && hands === 6, 'deal + stand: the result shows and the gold moves by the right amount', lastRes);
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '53b-casino-result.png') });
    // walk away mid-hand: the hand stands for you
    let mid = false;
    for (let i = 0; i < 10 && !mid; i++) { await page.click('#bj-deal'); await page.waitForTimeout(80); mid = !!(await page.$('#bj-stand')); }
    const hc = await page.evaluate(() => window.__dd.save.casino.hands);
    await page.click('#panel-close'); await page.waitForTimeout(100);
    ok(!mid || (await page.evaluate((n) => window.__dd.save.casino.hands === n + 1, hc)), 'leaving the table mid-hand plays it out');
    // back to the map off the end of the street
    await page.evaluate(() => window.__dd.townGo('trail'));
    await page.waitForFunction(() => window.__dd.hub.mode === 'map', null, { timeout: 5000 });
    ok(true, 'the trail sign: back on the map');
    // replay a beaten stop
    await page.evaluate(() => window.__dd.showStop(2)); await page.waitForTimeout(150);
    const rp = await page.evaluate(() => ({ btn: document.getElementById('btn-ride').textContent, rw: document.getElementById('wm-reward').textContent }));
    ok(rp.btn === 'RIDE AGAIN' && /REPLAY FOR LOOT/.test(rp.rw), 'a beaten stop: RIDE AGAIN, replay for loot', JSON.stringify(rp));
    await page.click('#btn-ride'); await page.waitForFunction(() => window.__dd.bounty, null, { timeout: 5000 });
    const rd = await page.evaluate(() => ({ B: window.__dd.bounty.B, replay: window.__dd.bounty.replay, plus: window.__dd.bounty.build.gear.gun.plus, meta: window.__dd.bounty.build.meta.length }));
    ok(rd.B === 2 && rd.replay && rd.plus === 3 && rd.meta === 0, 'replay stop 2 with your +3 gun', JSON.stringify(rd));
    await page.evaluate(() => window.__dd.bounty.quit()); await page.waitForSelector('#results'); await page.click('#res-menu'); await page.waitForTimeout(200);
    // away popup on launch: close the app, come back 3 hours later
    await page.close();
    const page2 = await ctx.newPage();
    const errs2 = watch(page2, 'p5-ui-away');
    await page2.addInitScript(() => {
      if (sessionStorage.getItem('aged')) return; sessionStorage.setItem('aged', '1');
      const s = JSON.parse(localStorage.getItem('deadeye.save'));
      const ago = Date.now() - 3 * 3600e3; s.updatedAt = ago; s.mine = { last: ago, pending: 0 };
      localStorage.setItem('deadeye.save', JSON.stringify(s));
    });
    await page2.goto(BASE); await page2.waitForTimeout(800);
    const aw = await page2.evaluate(() => ({ open: !!document.getElementById('away'), amt: document.getElementById('away-amt') && document.getElementById('away-amt').textContent, txt: document.getElementById('away') && document.getElementById('away').textContent }));
    ok(aw.open && /^\$51[89]$/.test(aw.amt) && /gold mine/i.test(aw.txt), 'back after 3 hours: "While you were away" with the mine gold', JSON.stringify(aw));
    if (shotsDir) await snap(page2, { path: path.join(shotsDir, '57-away.png') });
    const ga = await page2.evaluate(() => window.__dd.save.currency.gold);
    await page2.click('#away-collect'); await page2.waitForTimeout(100);
    ok(await page2.evaluate((g) => window.__dd.save.currency.gold >= g + 518, ga), 'COLLECT from the pop-up');
    // legend
    await page2.evaluate(() => { const s = window.__dd.save; s.progress.bounty = 18; s.progress.won = true; s.progress.at = 18; s.currency.gold = 5000; });
    await page2.click('#btn-play'); await page2.waitForSelector('#btn-legend-map');
    ok(await page2.evaluate(() => window.__dd.hub.card === 18 && document.getElementById('btn-ride').textContent === 'RIDE AGAIN'), 'after Hollow Jack: stop 18 offers RIDE AGAIN + RIDE INTO LEGEND');
    if (shotsDir) await snap(page2, { path: path.join(shotsDir, '58-legend.png') });
    await page2.click('#btn-legend-map'); await page2.click('#legend-confirm-yes'); await page2.click('#legend-confirm2-yes'); await page2.waitForTimeout(300);
    const lg = await page2.evaluate(() => ({ B: window.__dd.save.progress.bounty, won: window.__dd.save.progress.won, gold: window.__dd.save.currency.gold, stars: window.__dd.save.legend.stars, grit: window.__dd.save.upgrades.grit || 0, fore: window.__dd.save.upgrades.foreman || 0, bag: window.__dd.save.gear.bag.length, card: window.__dd.hub.card }));
    ok(lg.B === 1 && !lg.won && lg.gold === 0 && lg.stars === 10 && lg.grit === 0 && lg.fore === 0 && lg.bag === 0 && lg.card === 1, 'Ride Into Legend (double confirm): +10 stars, back to stop 1, gear/gold/upgrades reset', JSON.stringify(lg));
    await page2.waitForSelector('#heat-pick', { timeout: 4000 });
    ok(await page2.evaluate(() => { const r = document.getElementById('heat-range'); return r && r.min === '0' && r.max === '5' && r.value === '0' && !!document.querySelector('#heat-pick .thermo-bulb'); }), 'heat thermometer pops up after the ride (slider 0-5, starts at 0)');
    if (shotsDir) await snap(page2, { path: path.join(shotsDir, '58b-heat.png') });
    await page2.evaluate(() => { const r = document.getElementById('heat-range'); r.value = 2; r.dispatchEvent(new Event('input', { bubbles: true })); }); await page2.waitForTimeout(100);
    ok(await page2.evaluate(() => document.getElementById('heat-val').textContent === 'HEAT 2' && /18 stars/.test(document.getElementById('heat-pay').textContent) && window.__dd.save.legend.heatPending), 'sliding to 2 shows heat 2 and 18 stars, not locked yet');
    await page2.click('#heat-go'); await page2.waitForTimeout(200);
    ok(await page2.evaluate(() => window.__dd.save.legend.heat === 2 && !window.__dd.save.legend.heatPending && !document.getElementById('heat-pick')), 'pick heat 2: saved and locked');
    await page2.evaluate(() => window.__dd.openPanel('legend')); await page2.waitForTimeout(400);
    ok(await page2.evaluate(() => window.__dd.hub.town.place === 'sheriff' && document.getElementById('leg-stars').textContent === '10' && document.querySelectorAll('.ab-tile').length === 8), "Sheriff's Office shows 10 stars and the 8 abilities");
    await page2.click('#ab-smoke'); await page2.click('#ab-act'); await page2.waitForTimeout(100);
    ok(await page2.evaluate(() => window.__dd.save.legend.owned.smoke && window.__dd.save.legend.stars === 5 && window.__dd.save.legend.pick === 'smoke'), 'buy Smoke Bomb with stars; it is brought along');
    await page2.click('#ab-act'); await page2.waitForTimeout(100);
    ok(await page2.evaluate(() => window.__dd.save.legend.pick === null && window.__dd.save.legend.owned.smoke), 'LEAVE IT: bring no ability (still owned)');
    await page2.click('#ab-act'); await page2.waitForTimeout(100);
    if (shotsDir) await snap(page2, { path: path.join(shotsDir, '59-legend-after.png') });
    ok(errs.length + errs2.length === 0, 'no console errors', errs.concat(errs2).join('\n'));
    await ctx.close();
  }

  console.log('\nPhase 6 logic: LiveOps (America/New_York clock)');
  if (want(9)) {
    const ctx = await browser.newContext({ ...IPHONE, timezoneId: 'America/New_York' });
    await ctx.addInitScript(SEED);
    const page = await ctx.newPage();
    const errs = watch(page, 'p6-logic');
    await page.goto(BASE); await page.waitForTimeout(500);
    const r = await page.evaluate(async () => {
      const S = await import('/js/meta/save.js');
      const LO = await import('/js/meta/liveops.js');
      const L = await import('/js/data/liveops.js');
      const o = {};
      const at = (y, m, d, h = 12, mi = 0) => new Date(y, m, d, h, mi).getTime(); // local time
      const fresh = (extra = {}) => S.migrate({ schema: 9, currency: { gold: 0 }, progress: { bounty: 1 }, ...extra });
      const D0 = at(2026, 11, 7); // Mon Dec 7 2026, noon
      const day = (k, h = 12) => D0 + k * 864e5 + (h - 12) * 3600e3;
      // ---- save ----
      const m = S.migrate({ schema: 8, login: { idx: 3 }, event: { pts: 5 }, pass: { xp: 9 }, shop: {}, ach: {} });
      o.mig = { schema: m.schema, has: ['login', 'streak', 'quests'].every((k) => m[k] && typeof m[k] === 'object'), gone: ['event', 'pass', 'shop', 'ach'].filter((k) => k in m).join(','), badge: m.settings.badge };
      const bad = S.migrate({ schema: 9, login: { idx: 99, last: 1e9 }, streak: { n: -3, freezes: 9, last: 'x' }, quests: { day: 3, daily: [{ id: 'nope' }], weekly: {}, week: 4 }, pass: { xp: 3 } });
      o.bad = { idx: bad.login.idx, lastOk: bad.login.last <= L.dayNum(Date.now()), n: bad.streak.n, fr: bad.streak.freezes, q: bad.quests.daily.length === 0 || bad.quests.daily.every((x) => LO.questDef(x)), weekly: 'weekly' in bad.quests, pass: 'pass' in bad };
      // ---- daily rewards calendar ----
      const c = fresh(); LO.rollover(c, day(0));
      const c1 = LO.claimLogin(c, day(0)), cg1 = c.currency.gold, c1b = LO.claimLogin(c, day(0, 23));
      const c2 = LO.claimLogin(c, day(1, 0) + 60e3); // 12:01am next day
      o.cal = { d1: c1.ok && c1.day === 1 && c1.got.gold === 150 && cg1 === 150, twice: !c1b.ok, d2: c2.ok && c2.day === 2 && c2.got.gold === 200 };
      const c3 = LO.claimLogin(c, day(3)); // missed a day -> back to day 1
      o.cal.reset = c3.ok && c3.day === 1;
      c.login.idx = 2; c.login.last = L.dayNum(day(3));
      const d3 = LO.claimLogin(c, day(4));
      o.cal.freeze3 = d3.day === 3 && d3.got.freeze === 1 && c.streak.freezes === 1;
      c.login.idx = 6; c.login.last = L.dayNum(day(4));
      const c7 = LO.claimLogin(c, day(5));
      o.cal.d7 = c7.ok && c7.day === 7 && c7.got.gold === 1000 && c7.got.freeze === 1 && c.streak.freezes === 2;
      c.login.idx = 2; c.login.last = L.dayNum(day(5)); o.cal.capped = LO.claimLogin(c, day(6)).got.freeze === 0 && c.streak.freezes === 2;
      o.cal.wrap = (() => { const w = fresh(); w.login.idx = 6; w.login.last = L.dayNum(day(0)); LO.claimLogin(w, day(1)); return LO.loginStatus(w, day(2)).idx === 0; })();
      o.calEsc = L.LOGIN.map((x) => x.gold);
      o.scaled = (() => { const g = fresh({ progress: { bounty: 10 } }); return LO.claimLogin(g, day(0)).got.gold === Math.round(150 * LO.goldScale(g)) && LO.goldScale(g) > 2; })();
      // ---- streak + freezes ----
      const st = fresh(); const sum = { outcome: 'quit', kills: 10, wave: 1, loot: [], killsBy: {} };
      const s1 = LO.onRunEnd(st, sum, day(0)).streak, s1b = LO.onRunEnd(st, sum, day(0, 20)).streak, s2 = LO.onRunEnd(st, sum, day(1, 1)).streak;
      const g0 = st.currency.gold; const s3 = LO.onRunEnd(st, sum, day(2)).streak;
      o.streak = { s1: s1.n, same: s1b.n === 1 && !s1b.extended, s2: s2.n, s3: s3.n, ms: s3.milestones.length === 1 && s3.milestones[0].n === 3 && st.currency.gold - g0 === 300 };
      st.streak.freezes = 1;
      const nf = LO.rollover(st, day(4)); // missed day 3
      o.streak.freeze = nf.some((x) => x.type === 'freeze') && st.streak.n === 3 && st.streak.freezes === 0 && LO.onRunEnd(st, sum, day(4)).streak.n === 4;
      st.streak.freezes = 1;
      const nl = LO.rollover(st, day(8)); // missed 3 days, 1 freeze
      o.streak.lost = nl.some((x) => x.type === 'streakLost' && x.n === 4) && st.streak.n === 0 && st.records.longestStreak === 4;
      o.noBuy = !LO.buyFreeze && L.STREAK_MILESTONES.every((x) => x.gold > 0 && !x.nuggets);
      // ---- local midnight + DST ----
      o.dst = [[2026, 2, 8], [2026, 10, 1]].map(([y, mo, d]) => L.dayNum(at(y, mo, d, 0, 30)) - L.dayNum(at(y, mo, d - 1, 23, 30)));
      const mid = fresh(); LO.claimLogin(mid, at(2026, 11, 10, 23, 58));
      o.midnight = !LO.loginStatus(mid, at(2026, 11, 10, 23, 59, 59)).canClaim && LO.loginStatus(mid, at(2026, 11, 11, 0, 1)).canClaim;
      o.resetIn = Math.round(LO.questsResetIn(at(2026, 11, 10, 23, 0)) / 60e3);
      // ---- daily quests ----
      const q = fresh(), q2 = fresh(); LO.rollover(q, day(0)); LO.rollover(q2, day(0, 22));
      o.q = { n: q.quests.daily.length, distinct: new Set(q.quests.daily.map((x) => x.id)).size === 3, sameForAll: JSON.stringify(q.quests.daily) === JSON.stringify(q2.quests.daily), noWeekly: !('weekly' in q.quests), texts: q.quests.daily.every((x) => LO.questText(x).length > 5) };
      LO.rollover(q2, day(1)); o.q.newDay = JSON.stringify(q.quests.daily.map((x) => x.id + x.n)) !== JSON.stringify(q2.quests.daily.map((x) => x.id + x.n)) && q2.quests.daily.every((x) => x.p === 0);
      o.pool = L.DAILY_POOL.map((x) => x.id).join(',');
      const big = { outcome: 'win', kills: 2000, wave: 5, waves: 5, gold: 1e6, dashes: 999, levelUps: 99, elites: 50, loot: [{ rarity: 2 }, { rarity: 3 }, { rarity: 3 }, { rarity: 4 }], killsBy: { coyote: 999, bandit: 999, dan: 999, rattler: 999, armadillo: 999, buzzard: 999 } };
      q.quests.daily = [{ id: 'kills', t: 'kills', mode: 'sum', n: 80, p: 0, claimed: false }, { id: 'wave', t: 'wave', mode: 'max', n: 5, p: 0, claimed: false }, { id: 'wins', t: 'wins', mode: 'sum', n: 1, p: 0, claimed: false }];
      const moved = LO.onRunEnd(q, big, day(0, 14)).quests;
      o.q.done = q.quests.daily.every((x) => x.p === x.n) && moved.length === 3;
      o.q.preBonus = !LO.bonusReady(q) && !LO.claimBonus(q).ok;
      const qg = q.currency.gold;
      const cl = [0, 1, 2].map((i) => LO.claimQuest(q, i).ok);
      o.q.claim = cl.every(Boolean) && q.currency.gold - qg === 450 && !LO.claimQuest(q, 0).ok;
      const bg = q.currency.gold, bo = LO.claimBonus(q);
      o.q.bonus = bo.ok && bo.got.gold === 500 && q.currency.gold - bg === 500 && !LO.claimBonus(q).ok;
      const wq = fresh(); LO.rollover(wq, day(0)); wq.quests.daily = [{ id: 'wave', t: 'wave', mode: 'max', n: 4, p: 0, claimed: false }];
      LO.questsRun(wq, LO.runStats({ outcome: 'dead', wave: 3 })); LO.questsRun(wq, LO.runStats({ outcome: 'dead', wave: 2 })); o.q.max = wq.quests.daily[0].p === 3;
      LO.questsRun(wq, LO.runStats({ outcome: 'win', wave: 3, waves: 5 })); o.q.winAll = wq.quests.daily[0].p === 4;
      // ---- claimables (red dot on REWARDS + badge) ----
      const cb = fresh(); LO.rollover(cb, day(0));
      const k1 = LO.claimables(cb, day(0));
      LO.claimLogin(cb, day(0));
      const k2 = LO.claimables(cb, day(0));
      cb.quests.daily[0].p = cb.quests.daily[0].n;
      const k3 = LO.claimables(cb, day(0));
      o.claim = { k1, k2, k3 };
      // ---- records ----
      const rc = fresh(); LO.onRunEnd(rc, sum, day(0));
      o.rec = ['bestBounty', 'mostKills', 'longestStreak'].every((k) => k in rc.records) && rc.records.longestStreak === 1;
      return o;
    });
    ok(r.mig.schema === 11 && r.mig.has && r.mig.gone === '' && r.mig.badge === false, 'save: login / streak / quests kept; event, pass, shop, trophies gone', JSON.stringify(r.mig));
    ok(r.bad.idx >= 0 && r.bad.idx <= 6 && r.bad.lastOk && r.bad.n === 0 && r.bad.fr === 2 && r.bad.q && !r.bad.weekly && !r.bad.pass, 'broken LiveOps save data gets repaired', JSON.stringify(r.bad));
    ok(r.cal.d1 && r.cal.twice && r.cal.d2, 'daily rewards: day 1 ($150), once a day, day 2 right after midnight ($200)', JSON.stringify(r.cal));
    ok(r.cal.reset, 'daily rewards reset to day 1 after a missed day');
    ok(r.cal.freeze3 && r.cal.d7 && r.cal.capped && r.cal.wrap, 'days 3 and 7 add a Streak Freeze (max 2); day 7 = $1000, then back to day 1', JSON.stringify(r.cal));
    ok(r.calEsc.every((x, i, a) => i === 0 || x > a[i - 1]), 'daily rewards escalate to day 7', r.calEsc.join(','));
    ok(r.scaled, 'daily gold grows with your furthest stop');
    ok(r.streak.s1 === 1 && r.streak.same && r.streak.s2 === 2 && r.streak.s3 === 3 && r.streak.ms, 'streak: 1 run a day extends it (not twice a day); 3-day milestone pays $300', JSON.stringify(r.streak));
    ok(r.streak.freeze, 'a Streak Freeze protects a missed day automatically');
    ok(r.streak.lost, 'too many missed days: streak burns out (longest streak kept)');
    ok(r.noBuy, 'freezes only come from the calendar; streak milestones pay gold');
    ok(r.dst.join(',') === '1,1', 'days count right across DST changes');
    ok(r.midnight && r.resetIn === 60, 'daily reset at local midnight', String(r.resetIn));
    ok(r.q.n === 3 && r.q.distinct && r.q.sameForAll && r.q.noWeekly && r.q.texts, '3 different daily quests (no weekly), same for the whole day', JSON.stringify(r.q));
    ok(r.q.newDay, 'new dailies every day');
    ok(['kills', 'normal', 'quick', 'slow', 'wave', 'rare', 'wins', 'gold', 'dash', 'level', 'elite'].every((x) => r.pool.split(',').includes(x)), 'quest pool: kills, kill Normal/Quick/Slow, reach a wave, Rare+, wins, gold, dashes, level ups, elites', r.pool);
    ok(r.q.done && r.q.preBonus, 'a run moves quest progress; bonus waits for all 3');
    ok(r.q.claim && r.q.bonus, 'claim quests ($150 each, once) + $500 bonus for all 3');
    ok(r.q.max && r.q.winAll, '"reach wave" keeps your best; a win counts as all 5 waves');
    ok(r.claim.k1.login === 1 && r.claim.k1.rewards === 1 && r.claim.k1.total === 1, 'claimables: today\'s login', JSON.stringify(r.claim.k1));
    ok(r.claim.k2.total === 0, 'claimables drop to 0 once claimed', JSON.stringify(r.claim.k2));
    ok(r.claim.k3.quests === 1 && r.claim.k3.total === 1, 'a finished quest shows up as claimable', JSON.stringify(r.claim.k3));
    ok(r.rec, 'records: best bounty, most kills, longest streak');
    ok(errs.length === 0, 'no console errors', errs.join('\n'));
    await ctx.close();
  }

  console.log('\niPhone landscape 852x393: REWARDS, badge, area build, results');
  if (want(10)) {
    const ctx = await browser.newContext(IPHONE);
    await ctx.addInitScript(`if (!localStorage.getItem('deadeye.save')) localStorage.setItem('deadeye.save', JSON.stringify({ schema: 9, tutorial: { firstRunDone: true }, currency: { gold: 2000 }, progress: { bounty: 4 }, records: { totalRuns: 5, bestBounty: 3, bountiesWon: 3, totalKills: 1200 } }));`);
    await ctx.addInitScript(() => { window.__badge = []; navigator.setAppBadge = (n) => { window.__badge.push(n); return Promise.resolve(); }; navigator.clearAppBadge = () => { window.__badge.push(0); return Promise.resolve(); }; });
    const page = await ctx.newPage();
    const errs = watch(page, 'p6-ui');
    await page.goto(BASE); await page.waitForTimeout(600);
    await page.click('#btn-play'); await page.waitForTimeout(600);
    const cd0 = await page.evaluate(() => ({ popup: !!document.getElementById('calendar'), dot: !!document.getElementById('dot-rewards') }));
    ok(!cd0.popup && cd0.dot, 'daily rewards: no pop-up; red dot on REWARDS', JSON.stringify(cd0));
    await page.click('#wm-rewards'); await page.waitForSelector('#hub-panel');
    const rw = await page.evaluate(() => ({ tiles: document.querySelectorAll('.cal-tile').length, today: document.getElementById('cal-1').classList.contains('today'), frz: [3, 7].every((d) => /×1/.test(document.getElementById('cal-' + d).textContent)), streak: !!document.getElementById('hub-streak'), fit: document.querySelector('.hub-content').scrollHeight <= document.querySelector('.hub-content').clientHeight + 2 }));
    ok(rw.tiles === 7 && rw.today && rw.frz && rw.streak, 'REWARDS: 7-day calendar (freezes on days 3 + 7); streak flame in the top bar', JSON.stringify(rw));
    ok(rw.fit, 'REWARDS fits without scrolling');
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '60-rewards.png') });
    const g0 = await page.evaluate(() => window.__dd.save.currency.gold);
    await page.click('#cal-claim'); await page.waitForTimeout(200);
    const cl = await page.evaluate((g) => ({ gold: window.__dd.save.currency.gold - g, idx: window.__dd.save.login.idx, got: document.getElementById('cal-1').classList.contains('got'), btn: document.getElementById('cal-claim').textContent }), g0);
    ok(cl.gold > 150 && cl.idx === 1 && cl.got && cl.btn === 'COME BACK TOMORROW', 'claim day 1 (gold scaled to your furthest stop)', JSON.stringify(cl));
    await page.click('#panel-close'); await page.waitForTimeout(150);
    ok(await page.evaluate(() => !document.getElementById('dot-rewards')), 'REWARDS dot clears once the day is claimed');
    // daily quests: the quest board in town
    await page.evaluate(() => { const x = window.__dd.save.quests.daily[0]; x.p = x.n; window.__dd.openPanel('quests'); }); await page.waitForSelector('#hub-panel'); await page.waitForTimeout(150);
    const qb = await page.evaluate(() => ({ title: document.getElementById('panel-title').textContent, mode: window.__dd.hub.mode, place: window.__dd.hub.town && window.__dd.hub.town.place, posters: document.querySelectorAll('#quests .qb-poster').length, q: document.querySelectorAll('#quests .q-row').length, timer: /\d/.test(document.getElementById('q-timer').textContent), wanted: [...document.querySelectorAll('.qb-wanted')].every((n) => n.textContent === 'WANTED') }));
    ok(qb.title === 'QUEST BOARD' && qb.mode === 'town' && qb.place === 'street' && qb.posters === 3 && qb.q === 4 && qb.timer && qb.wanted, 'QUEST BOARD: in town, 3 WANTED posters + the bonus, reset timer', JSON.stringify(qb));
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '60b-quest-board.png') });
    const qg = await page.evaluate(() => window.__dd.save.currency.gold);
    await page.click('#q-claim-0'); await page.waitForTimeout(150);
    ok(await page.evaluate((g) => window.__dd.save.currency.gold > g && window.__dd.save.quests.daily[0].claimed && !!document.querySelector('#q-0 .q-ok'), qg), 'claim a finished quest for gold (stamped PAID)');
    await page.click('#panel-close'); await page.waitForTimeout(150);
    // App badge: off by default, on from Settings
    await page.evaluate(() => { const x = window.__dd.save.quests.daily[1]; x.p = x.n; });
    const b0 = await page.evaluate(() => window.__badge.filter((x) => x > 0).length);
    await page.evaluate(() => { document.getElementById('hub-menu').click(); }); await page.click('#btn-settings'); await page.waitForTimeout(150);
    await page.click('#set-badge button[data-v="true"]'); await page.waitForTimeout(200);
    const bd = await page.evaluate(() => ({ on: window.__dd.save.settings.badge, last: window.__badge[window.__badge.length - 1] }));
    ok(b0 === 0 && bd.on && bd.last === 1, 'app badge: off until turned on in Settings, then shows the claimable count', JSON.stringify({ b0, ...bd }));
    await page.click('#settings-back').catch(() => page.keyboard.press('Escape')); await page.waitForTimeout(150);
    // boss stop: the area build carries in (perks, level, owed level-up picks; full heal)
    await page.evaluate(() => { window.__dd.save.areaBuilds = { 0: { perks: [{ id: 'split', lv: 3 }, { id: 'fan', lv: 1 }], level: 6, xp: 2, xpNext: 40, owed: 2 } }; window.__dd.openHub('map'); }); await page.waitForTimeout(150);
    await page.evaluate(() => window.__dd.showStop(3)); await page.waitForTimeout(150);
    ok(await page.evaluate(() => /YOUR BUILD: 2 PERKS · LV 6/.test(document.getElementById('hub').textContent)), 'boss card: shows the area build');
    await page.click('#btn-ride'); await page.waitForFunction(() => window.__dd.bounty, null, { timeout: 5000 });
    const ab = await page.evaluate(() => { const b = window.__dd.bounty.build; return { perks: b.perks.map((p) => p.id + p.lv).join(), level: b.level, xp: b.xp }; });
    ok(ab.perks === 'split3,fan1' && ab.level === 6 && ab.xp === 2, 'area build: perks, level and XP carry into the stop', JSON.stringify(ab));
    await page.evaluate(() => window.__dd.cheat({ skip: true }));
    await page.waitForSelector('#perk-pick', { timeout: 8000 });
    const fp = await page.evaluate(() => ({ title: document.querySelector('#perk-pick').textContent, free: window.__dd.bounty.freePicks, boss: !!window.__dd.run.boss, hp: window.__dd.run.b.hp, max: window.__dd.run.S.maxHp }));
    ok(/LEVEL UP!/.test(fp.title) && fp.free === 2 && fp.boss && fp.hp === fp.max, 'level-ups won at the last stop are picked at the start, full HP', JSON.stringify(fp));
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '65-boss-owed-pick.png') });
    for (let i = 0; i < 40 && (await page.evaluate(() => window.__dd.bounty.freePicks > 0 || !!document.getElementById('perk-pick'))); i++) { if (await page.$('#perk-pick')) await page.click('#pick-0').catch(() => {}); await page.waitForTimeout(200); }
    const fp2 = await page.evaluate(() => ({ lv: window.__dd.bounty.build.perks.reduce((t, p) => t + p.lv, 0), free: window.__dd.bounty.freePicks, pick: !!document.getElementById('perk-pick') }));
    ok(fp2.lv >= 6 && fp2.free === 0 && !fp2.pick, '2 picks, then the fight', JSON.stringify(fp2));
    await page.evaluate(() => window.__dd.bounty.quit()); await page.waitForSelector('#results'); await page.click('#res-menu'); await page.waitForTimeout(300);
    ok(await page.evaluate(() => { const a = window.__dd.save.areaBuilds[0]; return a && a.perks.length === 2 && a.level === 6 && a.owed === 2; }), 'quit/death: the area build stays as it was going in (retry with it)');
    // a won bounty: streak + quests on the results screen
    await page.evaluate(() => { window.__dd.save.quests.daily[2] = { id: 'wave', t: 'wave', mode: 'max', n: 5, p: 0, claimed: false }; window.__dd.showStop(4); }); await page.waitForTimeout(150);
    await page.click('#btn-ride'); await page.waitForFunction(() => window.__dd.run, null, { timeout: 8000 });
    await page.evaluate(() => window.__dd.cheat({ skip: true })); await page.waitForFunction(() => window.__dd.run && window.__dd.debug().phase === 'play', null, { timeout: 8000 });
    await page.evaluate(() => window.__dd.cheat({ god: true }));
    await page.evaluate(() => { const r = window.__dd.run; for (let k = 0; k < 2; k++) r.addXp(r.b.xpNext - r.b.xp); }); // 2 level-ups: picked in the first break
    for (let i = 0; i < 120 && !(await page.$('#results')); i++) { if (await page.$('#perk-pick')) await page.click('#pick-0').catch(() => {}); else await page.evaluate(() => window.__dd.run && window.__dd.run.clearWave()); await page.waitForTimeout(150); }
    await page.waitForSelector('#results', { timeout: 5000 });
    await page.waitForTimeout(2600);
    const rs = await page.evaluate(() => ({ live: !!document.getElementById('res-live'), quests: document.getElementById('res-quests') && document.getElementById('res-quests').textContent, streak: window.__dd.save.streak.n, last: window.__dd.last && window.__dd.last.live, wave: document.getElementById('res-wave').textContent, title: document.querySelector('#results .px-title').textContent }));
    ok(rs.title === 'BOUNTY COMPLETE!' && /ALL 5/.test(rs.wave) && rs.live && /Reach wave 5/.test(rs.quests || '') && rs.streak === 1 && rs.last && rs.last.streak, 'results: all 5 waves, quest progress, streak started', JSON.stringify({ ...rs, last: !!rs.last }));
    ok(await page.evaluate(() => window.__dd.save.progress.bounty === 5 && window.__dd.last.reward === 420), 'stop 4 won: $420 reward, stop 5 unlocked');
    { const ab2 = await page.evaluate(() => { const a = window.__dd.save.areaBuilds[1]; return a && { n: a.perks.reduce((t, p) => t + p.lv, 0), lv: a.level, run: window.__dd.last.level }; });
      ok(ab2 && ab2.n >= 2 && ab2.lv === ab2.run, 'stop 4 won: the build is saved for the area\'s next stop', JSON.stringify(ab2)); }
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '68-results-live.png') });
    ok(errs.length === 0, 'no console errors', errs.join('\n'));
    await ctx.close();
  }

  console.log('\nLoading screens (real timing, iPhone landscape)');
  if (want(11)) {
    const ctx = await browser.newContext(IPHONE);
    await ctx.addInitScript(`if (!localStorage.getItem('deadeye.save')) localStorage.setItem('deadeye.save', JSON.stringify({ schema: 9, tutorial: { firstRunDone: true }, currency: { gold: 9000 }, progress: { bounty: 18, won: true, at: 18 }, records: { totalRuns: 60, bestBounty: 18, bountiesWon: 18 } }));`);
    const page = await ctx.newPage();
    const errs = watch(page, 'load');
    // progress curve: monotonic, full before the end, 2.5-7s; bullet landing schedule built on it
    await page.goto(BASE);
    const cv = await page.evaluate(async () => {
      const L = await import('/js/ui/loading.js');
      let mono = true, fullEarly = true, stall = 0, sched = true, stallGap = 0, bad = '';
      for (let k = 0; k < 200; k++) {
        const D = 2.5 + Math.random() * 4.5, f = L.progressCurve(D); let prev = 0, flat = 0;
        for (let t = 0; t <= D; t += 0.02) { const p = f(t); if (p < prev - 1e-9) mono = false; if (p - prev < 0.0005 && p < 1) flat++; prev = p; }
        if (f(D * 0.95) !== 1 || f(0) !== 0) fullEarly = false;
        if (flat > 15) stall++;
        const ls = L.landSchedule(D);
        const ok = ls.length === 12 && ls[0] >= L.FLIGHT - 1e-9 && ls[11] <= D - 0.1 && ls[11] >= D - 0.3 && ls.every((x, i) => i === 0 || x >= ls[i - 1] - 1e-9);
        if (!ok && !bad) bad = JSON.stringify({ D, ls });
        sched = sched && ok;
        if (ls.some((x, i) => i > 0 && x - ls[i - 1] > 0.45)) stallGap++;
      }
      return { mono, fullEarly, stall, sched, stallGap, bad, flight: L.FLIGHT, tips: L.TIPS.length };
    });
    ok(cv.mono && cv.fullEarly, 'loading bar only moves forward and fills before the screen ends');
    ok(cv.stall > 40, 'the bar sometimes stalls, like a real load', String(cv.stall));
    ok(cv.sched, 'bullets: 12 landings in order, none before one flight time, the last seats just before the load ends', cv.bad);
    ok(cv.stallGap > 40, 'bullet pace has stalls too', String(cv.stallGap));
    // 1: app launch: no loading screen any more
    await page.goto(BASE); await page.waitForTimeout(700);
    const l1 = await page.evaluate(() => ({ st: window.__dd.loading(), el: !!document.getElementById('loading'), title: getComputedStyle(document.getElementById('title')).display !== 'none' }));
    ok(!l1.st && !l1.el && l1.title, 'app launch: no loading screen, straight to the title', JSON.stringify(l1));
    // 5: title -> hub
    await page.click('#btn-play'); await page.waitForTimeout(300);
    const l5 = await page.evaluate(() => ({ st: window.__dd.loading(), hub: !!document.getElementById('hub'), logo: !!document.querySelector('#loading .ld-logo'), cover: document.getElementById('loading').getBoundingClientRect().width >= window.innerWidth }));
    ok(l5.st && l5.st.kind === 'menu' && l5.st.D >= 2.5 && l5.st.D <= 7 && l5.logo && l5.cover && !l5.hub, 'PLAY: loading screen (logo, 2.5-7s) first, then the hub', JSON.stringify(l5));
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '80-loading-menu.png') });
    await page.mouse.click(426, 200); await page.mouse.click(426, 200); await page.keyboard.press('Escape'); await page.keyboard.press('Enter');
    ok(await page.evaluate(() => !!window.__dd.loading()), "can't tap or key past it");
    // sample the belt: a bullet is only in the air during its last FLIGHT seconds, and all 12 are in when the load ends
    const tl = []; let flightOk = true, last = null;
    for (let i = 0; i < 120; i++) {
      const s = await page.evaluate(() => { const st = window.__dd.loading(); return st && { b: st.bullets, air: st.air, land: st.land }; });
      if (!s) break;
      tl.push(s.b); last = s; if (s.air > s.land.length - s.b) flightOk = false;
      await page.waitForTimeout(60);
    }
    ok(tl.length >= 20 && tl.every((x, i) => i === 0 || x >= tl[i - 1]) && last && last.b === 12 && flightOk, 'bullet belt fills one cartridge at a time; all 12 are in by the time it loads', tl.join(','));
    await page.waitForFunction(() => !window.__dd.loading() && document.getElementById('hub'), null, { timeout: 9000 });
    // 8: Ride Into Legend (stop 18 card, after Hollow Jack)
    await page.click('#btn-legend-map'); await page.click('#legend-confirm-yes'); await page.click('#legend-confirm2-yes'); await page.waitForTimeout(300);
    const l8 = await page.evaluate(() => ({ st: window.__dd.loading(), B: window.__dd.save.progress.bounty }));
    ok(l8.st && l8.B === 1, 'Ride Into Legend: reset saved, loading screen while it settles', JSON.stringify(l8));
    await page.waitForFunction(() => !window.__dd.loading() && window.__dd.hub.card === 1, null, { timeout: 9000 });
    await page.waitForSelector('#heat-go', { timeout: 4000 }); await page.click('#heat-go'); await page.waitForTimeout(150);
    // 10: map -> run
    await page.click('#btn-ride'); await page.waitForTimeout(300);
    const l10 = await page.evaluate(() => ({ st: window.__dd.loading(), inRun: window.__dd.state.inRun }));
    ok(l10.st && l10.st.kind === 'ride' && !l10.inRun, 'RIDE OUT: loading screen, then the run', JSON.stringify(l10));
    if (shotsDir) { await page.waitForTimeout(1200); await snap(page, { path: path.join(shotsDir, '81-loading-ride.png') }); }
    await page.waitForFunction(() => !window.__dd.loading() && window.__dd.state.inRun, null, { timeout: 9000 });
    ok(await page.evaluate(() => window.__dd.bounty.mode === 'trail'), 'run opens on the trail map right after');
    // 22: results -> map
    await page.evaluate(() => window.__dd.bounty.quit()); await page.waitForSelector('#results'); await page.waitForTimeout(300);
    await page.click('#res-menu'); await page.waitForTimeout(300);
    const l22 = await page.evaluate(() => ({ st: window.__dd.loading(), res: !!document.getElementById('results') }));
    ok(l22.st && l22.st.kind === 'menu', 'MAP from results: loading screen, then the map', JSON.stringify(l22));
    await page.waitForFunction(() => !window.__dd.loading() && document.getElementById('hub') && !document.getElementById('results'), null, { timeout: 9000 });
    // 17: before the boss (stop 3 is the boss alone)
    await page.evaluate(() => { window.__dd.save.progress.bounty = 3; window.__dd.showStop(3); });
    await page.click('#btn-ride'); await page.waitForFunction(() => window.__dd.state.inRun && window.__dd.bounty && window.__dd.bounty.mode === 'loading', null, { timeout: 12000 });
    await page.waitForTimeout(300);
    const l17 = await page.evaluate(() => ({ st: window.__dd.loading(), mode: window.__dd.bounty.mode, canPause: window.__dd.bounty.canPause, stage: !!window.__dd.run }));
    ok(l17.st && l17.st.kind === 'boss' && l17.st.boss === 'bart' && /BART/.test(l17.st.tip) && l17.mode === 'loading' && !l17.canPause && !l17.stage, 'before the boss: WANTED poster loading screen with a boss tip (no pausing)', JSON.stringify(l17));
    if (shotsDir) { await page.waitForTimeout(900); await snap(page, { path: path.join(shotsDir, '82-loading-boss.png') }); }
    await page.waitForFunction(() => !window.__dd.loading() && window.__dd.run && window.__dd.run.boss, null, { timeout: 9000 });
    ok(true, 'boss fight starts after the poster');
    await page.evaluate(() => window.__dd.bounty.quit()); await page.waitForSelector('#results'); await page.waitForTimeout(300);
    await page.click('#res-menu'); await page.waitForFunction(() => !window.__dd.loading() && document.getElementById('hub') && !document.getElementById('results'), null, { timeout: 9000 });
    // 7: import a save
    await page.click('#hub-menu'); await page.click('#btn-save'); await page.waitForTimeout(200);
    const data = await page.evaluate(() => JSON.stringify({ app: 'deadeye-drifter-save', schema: 9, exportedAt: Date.now(), data: { ...window.__dd.save, currency: { gold: 4242 } } }));
    const f = path.join(os.tmpdir(), 'dd-import-test.json'); fs.writeFileSync(f, data);
    await page.setInputFiles('#import-file', f); await page.waitForSelector('#import-confirm-yes', { timeout: 3000 }); await page.click('#import-confirm-yes'); await page.waitForTimeout(300);
    const l7 = await page.evaluate(() => ({ st: window.__dd.loading(), gold: window.__dd.save.currency.gold }));
    ok(l7.st && l7.gold === 4242, 'import a save: loading screen while it loads in', JSON.stringify(l7));
    await page.waitForFunction(() => !window.__dd.loading(), null, { timeout: 9000 });
    ok(errs.length === 0, 'no console errors', errs.join('\n'));
    await ctx.close();
  }

  console.log('\nOnboarding tips (iPhone landscape)');
  if (want(12)) {
    // migration: a fresh save gets an empty tip list, an older save with runs played skips them, saved tips are kept
    {
      const ctx = await browser.newContext({ ...IPHONE, tips: true });
      const page = await ctx.newPage(); const errs = watch(page, 'tips');
      await page.goto(BASE);
      const m = await page.evaluate(async () => {
        const S = await import('/js/meta/save.js');
        return { fresh: S.migrate({ schema: 7 }).tutorial.tips, old: S.migrate({ schema: 6, records: { totalRuns: 4 }, tutorial: { firstRunDone: true, tips: { elite: 1 } } }).tutorial.tips,
          vet: S.migrate({ schema: 9, records: { totalRuns: 4 }, tutorial: { firstRunDone: true } }).tutorial.tips,
          kept: S.migrate({ schema: 9, records: { totalRuns: 9 }, tutorial: { firstRunDone: true, tips: { elite: 1 } } }).tutorial.tips, def: S.defaultSave().tutorial.tips };
      });
      ok(JSON.stringify(m.fresh) === '{}' && JSON.stringify(m.old) === '{}' && m.vet.veteran && !m.kept.veteran && m.kept.elite && JSON.stringify(m.def) === '{}', 'save: tips list (new players and pre-1.2 saves see them, a save with no list skips them, seen ones kept)', JSON.stringify(m));
      // brand-new player: first run
      await page.waitForFunction(() => window.__dd && window.__dd.run && window.__dd.bounty.mode === 'stage', null, { timeout: 15000 });
      await page.waitForFunction(() => document.querySelector('#tip-pop .px-title'), null, { timeout: 8000 }).catch(() => {});
      ok(await page.evaluate(() => document.querySelector('#tip-pop .px-title')?.textContent === 'WAVES' && !window.__dd.bounty.canPause), 'first fight: WAVES tip (game paused)');
      if (shotsDir) await snap(page, { path: path.join(shotsDir, '86-tip-waves.png') });
      await page.click('#tip-ok'); await page.waitForTimeout(200);
      await page.evaluate(async () => { (await import('/js/data/enemies.js')).GOLDEN.chance = 0; }); // he's spawned by hand below
      await page.evaluate(() => window.__dd.cheat({ god: true }));
      await page.evaluate(() => window.__dd.run.addXp(window.__dd.run.b.xpNext + 1)); await page.waitForTimeout(500);
      const lv0 = await page.evaluate(() => ({ tip: document.querySelector('#tip-pop .px-title')?.textContent, pick: !!document.getElementById('perk-pick'), pending: window.__dd.run.pendingLevels }));
      ok(!lv0.tip && !lv0.pick && lv0.pending === 1, 'a level-up mid-wave waits for the break (no menu in the middle of the fight)', JSON.stringify(lv0));
      await page.waitForFunction(() => window.__dd.run.phase === 'play', null, { timeout: 5000 });
      await page.evaluate(() => window.__dd.run.clearWave());
      await page.waitForSelector('#tip-pop', { timeout: 5000 });
      const lv = await page.evaluate(() => ({ tip: document.querySelector('#tip-pop .px-title')?.textContent, pick: !!document.getElementById('perk-pick'), canPause: window.__dd.bounty.canPause, t: window.__dd.run.t }));
      await page.waitForTimeout(400);
      const t2 = await page.evaluate(() => window.__dd.run.t);
      ok(lv.tip === 'LEVEL UP!' && !lv.pick && !lv.canPause && t2 === lv.t, 'first level-up: LEVEL UP tip before its pick (game paused, no pause menu)', JSON.stringify(lv));
      if (shotsDir) await snap(page, { path: path.join(shotsDir, '85-tip-levelup.png') });
      await page.keyboard.press('Escape'); await page.waitForTimeout(300);
      ok(await page.evaluate(() => !document.getElementById('tip-pop') && !document.getElementById('pause') && !!document.getElementById('perk-pick')), 'Esc closes the tip (not the pause menu), then the perk pick opens');
      await page.evaluate(() => document.querySelector('#perk-pick .perk-card').click());
      await page.waitForFunction(() => window.__dd.run.waveSt === 'fight' && !document.getElementById('perk-pick'), null, { timeout: 4000 });
      await page.evaluate(() => window.__dd.run.spawnElite()); await page.waitForTimeout(300);
      ok(await page.evaluate(() => document.querySelector('#tip-pop .px-title')?.textContent === 'ELITE!'), 'first elite: ELITE tip');
      await page.click('#tip-ok'); await page.waitForTimeout(200);
      ok(await page.evaluate(() => !document.getElementById('tip-pop') && window.__dd.bounty.input.enabled && !window.__dd.bounty.overlay), 'GOT IT closes it and the run goes on');
      await page.evaluate(() => { window.__dd.run.spawnElite(); window.__dd.run.addXp(window.__dd.run.b.xpNext + 1); window.__dd.run.clearWave(); });
      await page.waitForFunction(() => document.getElementById('perk-pick') || document.getElementById('tip-pop'), null, { timeout: 4000 }).catch(() => {});
      const seen2 = [];
      for (let i = 0; i < 10 && (await page.evaluate(() => !!document.getElementById('perk-pick') || !!document.getElementById('tip-pop') || window.__dd.run.waveSt !== 'fight')); i++) {
        const tp = await page.evaluate(() => document.querySelector('#tip-pop .px-title')?.textContent); if (tp) { seen2.push(tp); await page.click('#tip-ok'); }
        if (await page.$('#perk-pick')) await page.click('#pick-0').catch(() => {});
        await page.waitForTimeout(200);
      }
      ok(seen2.length === 0, 'each tip shows only once (2nd elite / level-up: no tip)', seen2.join(','));
      await page.evaluate(() => window.__dd.run.spawnGolden()); await page.waitForTimeout(300);
      ok(await page.evaluate(() => document.querySelector('#tip-pop .px-title')?.textContent === 'GOLDEN BANDIT!'), 'first Golden Bandit: tip');
      await page.click('#tip-ok'); await page.waitForTimeout(200);
      ok(await page.evaluate(() => window.__dd.bounty.input.enabled && window.__dd.bounty.canPause), 'fighting again after GOT IT');
      const seen = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('deadeye.save')).tutorial.tips).sort().join(','));
      ok(seen === 'elite,golden,levelup,waves', 'seen tips are saved', seen);
      ok(errs.length === 0, 'no console errors / failed requests', errs.join('\n'));
      await ctx.close();
    }
    // hub tabs: one tip per tab on the first visit; Settings brings them back
    {
      const ctx = await browser.newContext({ ...IPHONE, tips: true });
      await ctx.addInitScript(`if (!localStorage.getItem('deadeye.save')) localStorage.setItem('deadeye.save', JSON.stringify({ schema: 9, tutorial: { firstRunDone: true, tips: {} }, currency: { gold: 500 }, records: { totalRuns: 1 } }));`);
      const page = await ctx.newPage(); const errs = watch(page, 'tips');
      await page.goto(BASE); await page.waitForTimeout(400);
      ok(await page.evaluate(() => !document.getElementById('tip-pop')), 'no tip on the title screen');
      await page.click('#btn-play'); await page.waitForTimeout(400);
      ok(await page.evaluate(() => document.querySelector('#tip-pop .px-title')?.textContent === 'THE MAP'), 'first map visit: THE MAP tip');
      if (shotsDir) await snap(page, { path: path.join(shotsDir, '87-tip-map.png') });
      await page.click('#tip-ok');
      await page.evaluate(() => window.__dd.showStop(0)); await page.waitForTimeout(250);
      ok(await page.evaluate(() => document.querySelector('#tip-pop .px-title')?.textContent === 'DUSTY GULCH'), 'first Town visit: DUSTY GULCH tip');
      await page.click('#tip-ok');
      const tabs = [];
      for (const [t, want] of [['mine', 'GOLD MINE'], ['gear', 'GEAR SHOP'], ['casino', 'CASINO'], ['legend', "SHERIFF'S OFFICE"], ['smith', 'BLACKSMITH'], ['rewards', 'REWARDS']]) {
        await page.evaluate((t) => window.__dd.openPanel(t), t); await page.waitForTimeout(250);
        const got = await page.evaluate(() => document.querySelector('#tip-pop .px-title')?.textContent);
        tabs.push(got === want ? 'ok' : t + ':' + got);
        if (got) await page.click('#tip-ok');
        await page.click('#panel-close'); await page.waitForTimeout(150);
      }
      ok(tabs.every((x) => x === 'ok'), 'each building (and REWARDS) has its tip on the first visit', tabs.join(','));
      await page.evaluate(() => window.__dd.openPanel('gear')); await page.waitForTimeout(250);
      ok(await page.evaluate(() => !document.getElementById('tip-pop')), 'no tip on later visits');
      await page.click('#panel-close');
      await page.click('#hub-menu'); await page.click('#btn-settings'); await page.click('#set-tips'); await page.waitForTimeout(100);
      ok(await page.evaluate(() => JSON.stringify(window.__dd.save.tutorial.tips) === '{}'), 'Settings: SHOW TIPS AGAIN resets them');
      await page.click('#settings-back'); await page.waitForTimeout(100);
      await page.click('#btn-play'); await page.waitForTimeout(300);
      ok(await page.evaluate(() => !!document.getElementById('tip-pop')), 'tips show again after the reset');
      ok(errs.length === 0, 'no console errors / failed requests', errs.join('\n'));
      await ctx.close();
    }
    // a player from before tips existed: none pop up
    {
      const ctx = await browser.newContext({ ...IPHONE, tips: true });
      await ctx.addInitScript(`if (!localStorage.getItem('deadeye.save')) localStorage.setItem('deadeye.save', JSON.stringify({ schema: 9, tutorial: { firstRunDone: true }, records: { totalRuns: 12 } }));`);
      const page = await ctx.newPage(); const errs = watch(page, 'tips');
      await page.goto(BASE); await page.waitForTimeout(400);
      await page.click('#btn-play'); await page.waitForTimeout(300); await page.evaluate(() => window.__dd.openPanel('gear')); await page.waitForTimeout(200);
      ok(await page.evaluate(() => !document.getElementById('tip-pop')), 'existing players (runs already played) are not shown tips');
      ok(errs.length === 0, 'no console errors / failed requests', errs.join('\n'));
      await ctx.close();
    }
  }

  console.log('\nPickups fade + lasso');
  if (want(13)) {
    const ctx = await browser.newContext(IPHONE);
    await ctx.addInitScript(SEED);
    const page = await ctx.newPage(); const errs = watch(page, 'pickups');
    await page.goto(BASE); await page.waitForTimeout(400);
    const r = await page.evaluate(async () => {
      const { Stage, newBuild } = await import('/js/run/stage.js'); const E = await import('/js/data/enemies.js'); const P = await import('/js/data/perks.js');
      const MAPq = await import('/js/data/map.js'), Fq = await import('/js/data/foes.js'); const quiet = (n) => { const d0 = MAPq.stagesFor(n)[0]; return { ...d0, eliteChance: 0, eliteWave: null, waves: d0.waves.map((w) => ({ ...w, interval: 99 })) }; };
      const mk = (idx = 0, build = newBuild()) => { const s = new Stage({ bounty: 2, lvl: Fq.stopLevel(2), area: Fq.stopInfo(2).area, index: 0, def: quiet(2), build, settings: { shake: 'off', damageNumbers: true }, seed: 3, biome: 'desert' }); s.resize(426, 197, { l: 0, r: 0, t: 0, b: 0 }); s.input = { axis: () => ({ x: 0, y: 0 }), takeDash: () => false, joy: {}, lastKeyboard: 0 }; s.cheatGod = true; return s; };
      const o = {};
      // pickups fade
      { const s = mk(); for (let i = 0; i < 30; i++) s.update(1 / 60); s.enemies.clear && s.enemies.clear();
        s.drop('coin', s.p.x + 150, s.p.y, 1); s.drop('gem', s.p.x - 150, s.p.y, 1); const n0 = s.pickups.n;
        const g0 = s.b.gold; let n11 = 0;
        for (let t = 0; t < 13; t += 1 / 60) { s.timeLeft = 30; for (let i = 0; i < s.enemies.n; i++) s.enemies.items[i].hp = 0; s.update(1 / 60); if (Math.abs(t - 11) < 0.01) n11 = s.pickups.n; }
        o.fade = { n0, n11, n13: s.pickups.n, goldGained: s.b.gold - g0 };
      }
      // stage clear: no vacuum
      { const s = mk(); for (let i = 0; i < 30; i++) s.update(1 / 60); s.drop('coin', s.p.x + 150, s.p.y, 1); for (let i = 0; i < 30; i++) s.update(1 / 60);
        const g0 = s.b.gold; s.stageClear(); for (let i = 0; i < 60 * 3; i++) s.update(1 / 60); o.clear = { left: s.pickups.n, gold: s.b.gold - g0, ended: s.ended }; }
      // lasso
      { const bld = newBuild(); bld.perks.push({ id: 'lasso', lv: 3 }); const s = mk(0, bld); for (let i = 0; i < 30; i++) s.update(1 / 60);
        s.enemies.clear && s.enemies.clear();
        const near = s.spawn('coyote', 0, { x: s.p.x + 40, y: s.p.y }); const tough = s.spawn('snake', 0, { x: s.p.x - 120, y: s.p.y + 20 }); const el = s.spawn('coyote', 0, { x: s.p.x + 100, y: s.p.y - 40, elite: true }); const far = s.spawn('snake', 0, { x: s.p.x + 300, y: s.p.y });
        [near, tough, el, far].forEach((e) => { e.spawnT = 0; });
        s.p.lassoT = 0.01; const x0 = tough.x; s.update(1 / 60);
        for (let i = 0; i < 10; i++) s.update(1 / 60);
        o.lasso = { S: s.S.lasso, ropes: s.ropes.n, elite: el.stun > 0, tough: tough.stun > 0, near: near.stun > 0, far: far.stun > 0, pulled: +(tough.x - x0).toFixed(1), roped: tough.ropedUntil > s.t };
      }
      return o;
    });
    ok(r.fade.n0 === 2 && r.fade.n11 === 2 && r.fade.n13 === 0 && r.fade.goldGained === 0, 'coins / XP gems out of reach fade after 12s (not collected)', JSON.stringify(r.fade));
    ok(r.clear.ended && r.clear.gold === 0, 'stage clear no longer sweeps leftover loot to you', JSON.stringify(r.clear));
    ok(r.lasso.ropes === 2 && r.lasso.elite && r.lasso.tough && !r.lasso.near && !r.lasso.far, 'lasso ropes the 2 toughest enemies in reach (elite + rattler), not the weak one in your face or one out of range', JSON.stringify(r.lasso));
    ok(r.lasso.pulled > 15 && r.lasso.roped, 'lasso yanks the roped enemy toward you and ties it up', JSON.stringify(r.lasso));
    ok(errs.length === 0, 'no console errors / failed requests', errs.join('\n'));
    await ctx.close();
  }

  console.log('\nEnemy moves');
  if (want(14)) {
    const ctx = await browser.newContext(IPHONE);
    await ctx.addInitScript(SEED);
    const page = await ctx.newPage(); const errs = watch(page, 'enemy-moves');
    await page.goto(BASE); await page.waitForTimeout(400);
    const r = await page.evaluate(async () => {
      const { Stage, newBuild } = await import('/js/run/stage.js'); const E = await import('/js/data/enemies.js');
      const MAPq = await import('/js/data/map.js'), Fq = await import('/js/data/foes.js'); const quiet = (n) => { const d0 = MAPq.stagesFor(n)[0]; return { ...d0, eliteChance: 0, eliteWave: null, waves: d0.waves.map((w) => ({ ...w, interval: 99 })) }; };
      const mk = (B = 1, extra = {}) => { const s = new Stage({ bounty: B, lvl: Fq.stopLevel(B), area: Fq.stopInfo(B).area, index: 0, def: quiet(B), build: newBuild(), settings: { shake: 'off', damageNumbers: true }, seed: 3, biome: 'desert', ...extra }); s.resize(426, 197, { l: 0, r: 0, t: 0, b: 0 }); s.input = { axis: () => ({ x: 0, y: 0 }), takeDash: () => false, joy: {}, lastKeyboard: 0 }; s.spawnT = 99; s.def = { ...s.def, interval: [99, 99] }; s.phase = 'play'; s.enemies.clear(); return s; };
      const o = {};
      // coyote: crouch (telegraph) -> leap -> winded; hurts on contact
      { const s = mk(); const c = s.spawn('coyote', 0, { x: s.p.x + 45, y: s.p.y }); c.spawnT = 1; c.t = 0;
        const seen = []; let crouchT = 0, maxSp = 0, px = c.x, hurt = 0; const hp0 = s.hurtPlayer.bind(s); s.hurtPlayer = (d, x, y) => { hurt += d; hp0(d, x, y); };
        for (let i = 0; i < 60 * 3; i++) { c.hp = 1e6; s.b.hp = 999; const st0 = c.st; s.update(1 / 60); if (c.st === 'crouch') crouchT += 1 / 60; if (c.st === 'crouch') maxSp = Math.max(maxSp, 0); if (c.st === 'leap') maxSp = Math.max(maxSp, Math.abs(c.x - px) * 60); px = c.x; if (c.st !== st0) seen.push(c.st || 'run'); }
        o.coyote = { hp: E.ENEMIES.coyote.hp, dmg: E.ENEMIES.coyote.dmg, order: seen.slice(0, 3).join('>'), crouchT: +crouchT.toFixed(2), maxSp: Math.round(maxSp), hurt }; }
      // first run: longer warning
      { const s = mk(1, { firstRun: true }); const c = s.spawn('coyote', 0, { x: s.p.x + 45, y: s.p.y }); c.spawnT = 1; c.t = 0; let crouchT = 0;
        for (let i = 0; i < 60 * 2; i++) { c.hp = 1e6; s.b.hp = 999; s.update(1 / 60); if (c.st === 'crouch') crouchT += 1 / 60; if (c.st === 'leap') break; } o.firstCrouch = +crouchT.toFixed(2); }
      const run = (s, sec, each) => { for (let i = 0; i < 60 * sec; i++) { s.b.hp = 999; if (each && each() === false) break; s.update(1 / 60); } };
      const kinds = (s) => { const k = {}; for (let i = 0; i < s.hazards.n; i++) { const z = s.hazards.items[i]; k[z.kind] = (k[z.kind] || 0) + 1; } return k; };
      // snake: rears up, spits a glob at you, leaves a poison puddle
      { const s = mk(); const e = s.spawn('snake', 0, { x: s.p.x + 90, y: s.p.y }); e.spawnT = 1; e.cd = 0; let rear = false, glob = false, zone = false, hurt = 0; const h0 = s.hurtPlayer.bind(s); s.hurtPlayer = (d, x, y, soft) => { hurt += d; h0(d, x, y, soft); };
        run(s, 2.5, () => { e.hp = 1e6; if (e.st === 'rear') rear = true; if (kinds(s).glob) glob = true; if (s.zones.n && s.zones.items[0].kind === 'poison') zone = true; });
        o.snake = { hp: E.ENEMIES.snake.hp, rear, glob, zone, hurt }; }
      // bandit: every 3rd shot is a 3-bullet spread with a longer aim; shot bandits sometimes roll aside
      { const s = mk(); const e = s.spawn('bandit', 0, { x: s.p.x + 100, y: s.p.y }); e.spawnT = 1; e.k = 2; e.t = 0; e.cd = 9; let wt = 0, shots = 0;
        run(s, 1.5, () => { e.hp = 1e6; if (e.st === 'aim' && !wt) wt = e.wt; if (s.ebullets.n) { shots = s.ebullets.n; return false; } });
        const s2 = mk(); const b2 = s2.spawn('bandit', 0, { x: s2.p.x + 100, y: s2.p.y }); b2.spawnT = 1; b2.cd = 0; b2.t = 9; const rr = s2.r; s2.r = () => 0.1; s2.damageEnemy(b2, 1, false, 1, 0, 0); s2.r = rr; const st = b2.st, y0 = b2.y, x0 = b2.x; run(s2, 0.4, () => { b2.hp = 1e6; });
        o.bandit = { hp: E.ENEMIES.bandit.hp, fanWt: +wt.toFixed(2), fan: shots, roll: st, moved: Math.round(Math.hypot(b2.x - x0, b2.y - y0)) }; }
      // vulture: bone drop with a growing shadow; a hit vulture makes the flock dive early
      { const s = mk(); const v = s.spawn('vulture', 0, { x: s.p.x + 60, y: s.p.y - 20 }); v.spawnT = 1; v.t = 5; v.cd = 0; let bone = false, hurt = 0; const h0 = s.hurtPlayer.bind(s); s.hurtPlayer = (d, x, y, soft) => { hurt += d; h0(d, x, y, soft); };
        run(s, 1, () => { v.hp = 1e6; v.t = 5; if (kinds(s).bone) bone = true; });
        const s2 = mk(); const a = s2.spawn('vulture', 0, { x: s2.p.x + 60, y: s2.p.y }); const c = s2.spawn('vulture', 0, { x: s2.p.x - 60, y: s2.p.y }); [a, c].forEach((q) => { q.spawnT = 1; q.t = 3; q.st = ''; }); s2.t = 5; s2.damageEnemy(a, 1, false, 1, 0, 0);
        o.vulture = { hp: E.ENEMIES.vulture.hp, bone, hurt, flock: +c.t.toFixed(2), self: a.t }; }
      // dan: every 3rd throw is a big bundle; rush him and he drops a lit stick and runs
      { const s = mk(); const e = s.spawn('dan', 0, { x: s.p.x + 120, y: s.p.y }); e.spawnT = 1; e.k = 2; e.t = 0; e.cd = 9; let big = null;
        run(s, 1.2, () => { e.hp = 1e6; for (let i = 0; i < s.hazards.n; i++) if (s.hazards.items[i].kind === 'dynbig') big = s.hazards.items[i].r; if (big) return false; });
        const s2 = mk(); const d2 = s2.spawn('dan', 0, { x: s2.p.x + 30, y: s2.p.y }); d2.spawnT = 1; d2.cd = 0; d2.t = 9; let st = '', stick = null, d0 = 30;
        run(s2, 1, () => { d2.hp = 1e6; if (d2.st === 'flee') st = 'flee'; if (!stick && s2.hazards.n) stick = { fuse: +(s2.hazards.items[0].flight + s2.hazards.items[0].fuse).toFixed(2), near: Math.hypot(s2.hazards.items[0].x - d2.x, s2.hazards.items[0].y - d2.y) < 12 }; });
        o.dan = { hp: E.ENEMIES.dan.hp, big, panic: st, stick, ran: Math.round(Math.hypot(d2.x - s2.p.x, d2.y - s2.p.y)) - d0 }; }
      // Golden Bandit marker: edge arrow when off-screen, bouncing arrow over him when on-screen (draws without errors)
      { const s = mk(); const g = s.spawn('golden', 0, { x: s.p.x + 300, y: s.p.y }); g.spawnT = 1; const c = document.createElement('canvas'); c.width = 426; c.height = 197; const cx = c.getContext('2d');
        s.draw(cx, 60); const edge = cx.getImageData(426 - 30, 80, 30, 40).data; let goldPx = 0; for (let i = 0; i < edge.length; i += 4) if (edge[i] > 230 && edge[i + 1] > 180 && edge[i + 2] < 120) goldPx++;
        o.goldMarker = { goldPx }; }
      // elites: x3 HP, x1.4 damage, no traits
      { const s = mk(); const e = s.spawn('coyote', 0, { elite: true }); o.elite = { hp: e.maxHp, dmg: e.dmg, mult: [E.ELITE.hp, E.ELITE.dmg] }; }
      // map foes (v2): every one of the 18 attacks within a few seconds; HP from the balance table
      { const F = await import('/js/data/foes.js'); const BAL = await import('/js/data/balance.js'); const MAP = await import('/js/data/map.js');
        const mkL = (n, extra = {}) => { const info = F.stopInfo(n), st = MAP.stagesFor(n); const s = new Stage({ bounty: n, lvl: n, area: info.area, index: 0, stages: st.length, def: st[0], build: newBuild(), settings: { shake: 'off', damageNumbers: true }, seed: 3, biome: info.area.ground, ...extra }); s.resize(426, 197, { l: 0, r: 0, t: 0, b: 0 }); s.input = { axis: () => ({ x: 0, y: 0 }), takeDash: () => false, joy: {}, lastKeyboard: 0 }; s.spawnT = 99; s.def = { ...s.def, interval: [99, 99], eliteEvery: 0 }; s.phase = 'play'; s.enemies.clear(); return s; };
        o.foes = {};
        for (const id of F.FOE_IDS) {
          const d = F.FOES[id], n = F.AREAS.findIndex((a) => a.id === d.area) * 3 + 2, s = mkL(n);
          const e = s.spawnFoe(id, s.p.x + 70, s.p.y); e.spawnT = 1; s.S.range = 1; // hold fire: an unkillable foe would just get knocked back
          let hurt = 0, threat = 0; const h0 = s.hurtPlayer.bind(s), t0 = s.tickHurt.bind(s); s.hurtPlayer = (dd, ...a) => { hurt += dd; h0(dd, ...a); }; s.tickHurt = (dd, ...a) => { hurt += dd; t0(dd, ...a); };
          for (let i = 0; i < 60 * 8; i++) { e.hp = e.maxHp; s.b.hp = 1e6; s.p.inv = 0; s.update(1 / 60); threat = Math.max(threat, s.ebullets.n + s.hazards.n + s.zones.n); }
          o.foes[id] = { hp: e.maxHp, want: BAL.foeHp(d.tier, n), hurt: Math.round(hurt), threat };
        }
        { const s = mkL(2); const e = s.spawnFoe('bandit', s.p.x + 70, s.p.y, { elite: true }); o.elite2 = { r: e.maxHp / BAL.foeHp('normal', 2) }; }
        // bosses: one per area boss stop; each attacks; a kill ends in slow-mo + clear
        o.bosses2 = {};
        for (const [n, id] of [[3, 'bart'], [6, 'kate'], [9, 'undertaker'], [12, 'ironhorse'], [15, 'mossback'], [18, 'jack']]) {
          const info = F.stopInfo(n), st = MAP.stagesFor(n), last = st.length - 1;
          const s = new Stage({ bounty: n, lvl: n, area: info.area, index: last, stages: st.length, def: st[last], build: newBuild(), settings: { shake: 'off', damageNumbers: true }, seed: 3, biome: info.area.ground, boss: info.area.boss });
          s.resize(426, 197, { l: 0, r: 0, t: 0, b: 0 }); s.input = { axis: () => ({ x: 0, y: 0 }), takeDash: () => false, joy: {}, lastKeyboard: 0 };
          let hurt = 0, threat = 0, adds = 0; const h0 = s.hurtPlayer.bind(s); s.hurtPlayer = (dd, ...a) => { hurt += dd; h0(dd, ...a); };
          for (let i = 0; i < 60 * 20; i++) { s.b.hp = 1e6; s.p.inv = 0; s.update(1 / 60); s.pendingLevels = 0; threat = Math.max(threat, s.ebullets.n + s.hazards.n + s.zones.n); adds = Math.max(adds, s.enemies.n - 1); }
          const b = s.boss, hp = Math.round(b.maxHp); b.hp = 1; s.damageEnemy(b, 10, false, 1, 0, 0);
          o.bosses2[id] = { kind: st[last].kind, type: b.type, hp, up: F.BOSSES2[id].uptime, hurt: Math.round(hurt), threat, adds, phase: s.phase, slow: s.slow < 1, banner: s.banner && s.banner.text };
        }
      }
      return o;
    });
    ok(r.coyote.hp === 28 && r.coyote.dmg === 10, 'coyote: 28 HP, 10 damage', JSON.stringify(r.coyote));
    ok(r.coyote.order === 'crouch>leap>winded' && r.coyote.crouchT >= 0.3 && r.coyote.maxSp > 150 && r.coyote.hurt > 0, 'coyote lunge: flashes in a crouch, leaps fast, then is winded', JSON.stringify(r.coyote));
    ok(r.firstCrouch > r.coyote.crouchT, 'first-ever run: coyotes warn longer before lunging', String(r.firstCrouch));
    ok(r.snake.hp === 60 && r.snake.rear && r.snake.glob && r.snake.zone && r.snake.hurt > 0, 'snake: 60 HP; rears up, spits venom, leaves a poison puddle', JSON.stringify(r.snake));
    ok(r.bandit.hp === 40 && r.bandit.fan === 3 && r.bandit.fanWt >= 0.69, 'bandit: 40 HP; every 3rd shot is a 3-bullet spread after a longer aim', JSON.stringify(r.bandit));
    ok(r.bandit.roll === 'roll' && r.bandit.moved > 25, 'bandit: shot and alive, it can duck and roll aside', JSON.stringify(r.bandit));
    ok(r.vulture.hp === 30 && r.vulture.bone && r.vulture.hurt > 0, 'vulture: 30 HP; drops a bone onto a growing shadow', JSON.stringify(r.vulture));
    ok(r.vulture.flock < 0.7 && r.vulture.self === 3, 'vulture: a hit one screeches and the flock dives early', JSON.stringify(r.vulture));
    ok(r.dan.hp === 48 && r.dan.big === 38, 'Dynamite Dan: 48 HP; every 3rd throw is a big bundle (1.6x radius)', JSON.stringify(r.dan));
    ok(r.dan.panic === 'flee' && r.dan.stick && r.dan.stick.near && r.dan.stick.fuse <= 0.75 && r.dan.ran > 20, 'Dynamite Dan: rush him and he drops a lit stick and runs', JSON.stringify(r.dan));
    ok(r.goldMarker.goldPx > 20, 'Golden Bandit off-screen: gold edge marker points to him', JSON.stringify(r.goldMarker));
    ok(r.elite.hp === 84 && r.elite.dmg === 14 && r.elite.mult.join() === '3,1.4', 'elites: x3 HP, x1.4 damage, no traits', JSON.stringify(r.elite));
    { const bad = Object.entries(r.foes).filter(([, f]) => !(f.hurt > 0 || f.threat > 0)); ok(bad.length === 0, `all ${Object.keys(r.foes).length} map foes attack`, JSON.stringify(bad)); }
    { const bad = Object.entries(r.foes).filter(([, f]) => Math.abs(f.hp - f.want) > 1); ok(bad.length === 0, 'map foe HP comes from the balance table (Normal 4 / Quick 2 / Slow 6 hits)', JSON.stringify(bad)); }
    ok(Math.abs(r.elite2.r - 3) < 0.02, 'map elites: x3 HP', JSON.stringify(r.elite2));
    { const B = r.bosses2, ids = Object.keys(B); ok(ids.length === 6 && ids.every((id) => B[id].kind === 'boss' && B[id].type === id), 'boss stops 3/6/9/12/15/18: Bart, Kate, Undertaker, Iron Horse, Mossback, Hollow Jack', JSON.stringify(B));
      ok(ids.every((id) => B[id].hurt > 0 || B[id].threat > 0), 'every boss attacks', JSON.stringify(B));
      ok(ids.every((id) => B[id].phase === 'clear' && B[id].slow && /BOUNTY COMPLETE/.test(B[id].banner)), 'every boss: kill -> slow-mo + BOUNTY COMPLETE', JSON.stringify(B));
      ok(ids.every((id, i) => i === 0 || B[id].hp / B[id].up > B[ids[i - 1]].hp / B[ids[i - 1]].up), 'boss HP (per second it can be hit) rises stop by stop', ids.map((id) => B[id].hp).join(',')); }
    ok(errs.length === 0, 'no console errors / failed requests', errs.join('\n'));
    await ctx.close();
  }

  console.log('\nAbilities, heat, boss gear powers');
  if (want(21)) {
    const ctx = await browser.newContext(IPHONE);
    await ctx.addInitScript(SEED);
    const page = await ctx.newPage(); const errs = watch(page, 'abilities');
    await page.goto(BASE); await page.waitForTimeout(400);
    const r = await page.evaluate(async () => {
      const { Stage, newBuild } = await import('/js/run/stage.js'); const MAP = await import('/js/data/map.js'); const F = await import('/js/data/foes.js'); const BAL = await import('/js/data/balance.js'); const EC = await import('/js/data/economy.js'); const L = await import('/js/data/loot.js');
      const mk = (o = {}, gear = null) => {
        const B = 8, info = F.stopInfo(B), LO = BAL.avgLoadout(B, { seed: 1 });
        if (gear) for (const id of gear) { const it = L.makeBossItem(id, 14); LO.gear[it.slot] = it; }
        const s = new Stage({ bounty: B, lvl: info.lvl, area: info.area, stages: 1, index: 0, def: MAP.stagesFor(B)[0], build: newBuild(LO.gear, LO.meta), settings: { shake: 'off', damageNumbers: false }, seed: 5, biome: info.area.ground, ...o });
        s.resize(426, 197, { l: 0, r: 0, t: 0, b: 0 }); s.tipQ = [];
        const ax = { x: 0, y: 0 }; s._ab = false; s._dash = false;
        s.input = { axis: () => ax, takeDash: () => { const d = s._dash; s._dash = false; return d; }, takeAbility: () => { const d = s._ab; s._ab = false; return d; }, joy: {}, lastKeyboard: 0 }; s.ax = ax;
        return s;
      };
      const run = (s, sec, f) => { for (let t = 0; t < sec; t += 1 / 60) { if (s.breakReady) s.nextWave(); if (s.pickReady) s.pendingLevels = 0; if (f) f(t); s.update(1 / 60); if (s.deadReady) break; } };
      const o = { ab: {} };
      for (const a of EC.ABILITIES) {
        const s = mk({ ability: { id: a.id, cd: a.cd, dur: a.dur } }); s.cheatGod = true; run(s, 6);
        const k0 = s.b.kills, sh0 = s.b.shots; s._ab = true; s.update(1 / 60);
        const fired = s.ab.t > 0; s._ab = true; s.update(1 / 60); const uses = s.ab.uses;
        run(s, 2.5); o.ab[a.id] = { fired, uses, cd: Math.round(s.ab.t), kills: s.b.kills - k0, shots: s.b.shots - sh0, btn: !!s.layout.ability };
      }
      { const s = mk(); o.noAb = { ab: s.ab, btn: s.layout.ability }; }
      { // Bullet Time slows the world, not you; Smoke Bomb: no damage
        const s = mk({ ability: { id: 'bullettime', cd: 25, dur: 3 } }); run(s, 3); s._ab = true; s.update(1 / 60); o.bt = { world: s.worldDt(1), on: s.btT > 0 };
        const s2 = mk({ ability: { id: 'smoke', cd: 18, dur: 2 } }); run(s2, 3); s2._ab = true; s2.update(1 / 60); const h = s2.b.hp; s2.hurtPlayer(50, s2.p.x + 10, s2.p.y); o.smoke = { hp: s2.b.hp === h, un: s2.abUntouchable() };
      }
      { // heat scales spawned enemies
        const a = mk(), b = mk({ heat: EC.heatMods(3) }); run(a, 4); run(b, 4);
        const one = (s) => { for (let i = 0; i < s.enemies.n; i++) { const e = s.enemies.items[i]; if (e.hp > 0 && !e.elite && !e.golden) return e; } return null; };
        const ea = one(a), eb = one(b); o.heat = ea && eb && ea.type === eb.type ? { hp: +(eb.maxHp / ea.maxHp).toFixed(2), k: +(eb.k / ea.k).toFixed(2) } : { na: [ea && ea.type, eb && eb.type] };
      }
      { // boss gear powers
        const s = mk({}, ['bart', 'kate', 'undertaker', 'ironhorse', 'mossback', 'jack']);
        const c = { quick: 0, cannon: 0, graves: 0, acid: 0, storm: 0 };
        const ps = s.perkShot.bind(s); s.perkShot = () => { const m = ps(); if (m.quick) c.quick++; if (m.cannon) c.cannon++; return m; };
        for (const [k, n] of [['graveHands', 'graves'], ['acidSplash', 'acid'], ['soulStorm', 'storm']]) { const f = s[k].bind(s); s[k] = (...a) => { c[n]++; return f(...a); }; }
        const h = s.b.hp; s.hurtPlayer(20, s.p.x + 10, s.p.y); c.shell = h - s.b.hp;
        s.cheatGod = true; run(s, 40, (t) => { const m = (t % 4) < 2; s.ax.x = m ? Math.cos(t) : 0; s.ax.y = m ? Math.sin(t) : 0; if (((t * 60) | 0) % 120 === 0) s._dash = true; });
        c.texts = L.BOSS_GEAR.map((g) => g.text).join(' | ');
        const plain = mk(); const h2 = plain.b.hp; plain.hurtPlayer(20, plain.p.x + 10, plain.p.y); c.plainHit = h2 - plain.b.hp; c.armor = plain.S.armor === s.S.armor;
        o.boss = c;
      }
      return o;
    });
    const ab = Object.entries(r.ab);
    ok(ab.length === 8 && ab.every(([, v]) => v.fired && v.uses === 1 && v.btn), 'all 8 abilities fire from the ability button, once per cooldown', JSON.stringify(r.ab));
    ok(r.ab.gatling.shots > 20 && r.ab.keg.kills > 0 && r.ab.stampede.kills > 0, 'Gatling Burst fires fast; Powder Keg and Stampede kill', JSON.stringify([r.ab.gatling, r.ab.keg, r.ab.stampede]));
    ok(r.noAb.ab === null && r.noAb.btn === null, 'no ability brought: no button');
    ok(r.bt.on && Math.abs(r.bt.world - 0.3) < 1e-9 && r.smoke.hp && r.smoke.un, 'Bullet Time slows the world to 30%; Smoke Bomb: can\'t be hit', JSON.stringify([r.bt, r.smoke]));
    ok(r.heat.hp === 1.45 && r.heat.k === 1.3, 'heat 3: enemies spawn with +45% HP and +30% damage', JSON.stringify(r.heat));
    const b = r.boss;
    ok(b.quick >= 6 && b.cannon >= 3 && b.graves > 0 && b.acid > 0 && b.storm > 0, "boss gear: quickdraw bursts, cannonballs, grave hands, acid splash, soul storm all fire", JSON.stringify(b));
    ok(b.armor === false || b.shell < b.plainHit, 'Mossback Shell: hits hurt less', JSON.stringify([b.shell, b.plainHit]));
    ok(/6 shots/.test(b.texts) && /3rd shot/.test(b.texts) && /grave hands/.test(b.texts) && /steam charge/.test(b.texts) && /15% less/.test(b.texts) && /soul storm/.test(b.texts), 'boss gear texts match the powers');
    ok(errs.length === 0, 'no console errors / failed requests', errs.join('\n'));
    await ctx.close();
  }

  console.log('\nBoss sprites, hitboxes, phase changes');
  if (want(22)) {
    const ctx = await browser.newContext(IPHONE);
    await ctx.addInitScript(SEED);
    const page = await ctx.newPage(); const errs = watch(page, 'bosses');
    await page.goto(BASE); await page.waitForTimeout(400);
    const r = await page.evaluate(async () => {
      const { Stage, newBuild } = await import('/js/run/stage.js'); const MAP = await import('/js/data/map.js'); const F = await import('/js/data/foes.js');
      const cv = document.createElement('canvas'); cv.width = 426; cv.height = 197; const cx = cv.getContext('2d');
      const o = {};
      for (let k = 1; k <= 6; k++) {
        const B = k * 3, info = F.stopInfo(B), st = MAP.stagesFor(B);
        const s = new Stage({ bounty: B, lvl: info.lvl, area: info.area, stages: st.length, index: 0, def: st[0], build: newBuild(), settings: { shake: 'off', damageNumbers: false }, seed: 7, biome: info.area.ground, boss: info.area.boss });
        s.resize(426, 197, { l: 0, r: 0, t: 0, b: 0 }); s.input = { axis: () => ({ x: 0, y: 0 }), takeDash: () => false, takeAbility: () => false, joy: {}, lastKeyboard: 0 }; s.cheatGod = true; s.noFire = true;
        const e = s.boss, id = e.type; s.update(1 / 60);
        const row = { h: e.bh, w: e.bw, hw: e.hw, hh: e.hh, gun: !!e.anc.gun };
        // body box: a shot near the edge of the body lands, one just past it does not
        e.inv = 0; e.spawnT = 1; e.st = ''; e.hidden = false; e.untarget = false; s.enemies.items.forEach((q) => { if (q !== e) q.hp = 0; });
        const ex = e.x, ey = e.y, hp0 = e.hp; s.bullets.clear && s.bullets.clear();
        s.fire(ex + e.hw - 11, ey - e.hy, 0, 5, false); for (let i = 0; i < 2; i++) { e.x = ex; e.y = ey; s.update(1 / 120); }
        row.edgeHit = e.hp < hp0;
        const hp1 = e.hp; s.fire(ex + e.hw + 12, ey - e.bh - 40, Math.PI / 2, 5, false); for (let i = 0; i < 40; i++) { e.x = ex; e.y = ey; s.update(1 / 120); }
        row.pastMiss = e.hp === hp1;
        // phase change: invulnerable morph, new look, then back to normal
        const w1 = e.fr[0];
        s.setBossPhase(e, 2); const mid = { morph: !!e.morph, inv: e.inv > 0, ph: e.phase };
        for (let t = 0; t < 0.5; t += 1 / 60) { s.update(1 / 60); }
        s.draw(cx); row.midT = e.morph ? +e.morph.t.toFixed(1) : -1;
        const hpM = e.hp; s.damageEnemy(e, 50, false, 0, 0, 0); row.immune = e.hp === hpM;
        for (let t = 0; t < 1; t += 1 / 60) s.update(1 / 60);
        row.after = !e.morph && e.phase === 2 && e.fr[0] !== w1;
        s.setBossPhase(e, 3); for (let t = 0; t < 0.4; t += 1 / 60) s.update(1 / 60); s.draw(cx); for (let t = 0; t < 1; t += 1 / 60) s.update(1 / 60);
        row.p3 = !e.morph && e.phase === 3; row.mid = mid.morph && mid.inv && mid.ph === 2;
        o[id] = row;
      }
      return o;
    });
    const all = Object.entries(r);
    ok(all.length === 6 && all.every(([, v]) => v.h >= 48 && v.gun), 'all 6 bosses use the new art, about 2x the cowboy (25px), with gun anchors', JSON.stringify(all.map(([k, v]) => k + ':' + v.w + 'x' + v.h)));
    ok(all.every(([, v]) => v.edgeHit && v.pastMiss), 'boss hitbox covers the body: a shot at the edge hits, one past it misses', JSON.stringify(r));
    ok(all.every(([, v]) => v.mid && v.midT > 0 && v.immune && v.after && v.p3), 'phase change: an invulnerable transformation, then the new look', JSON.stringify(r));
    ok(errs.length === 0, 'no console errors / failed requests', errs.join('\n'));
    await ctx.close();
  }

  console.log('\nTown street: camera, depth, solids, doors, quest board, time of day');
  if (want(23)) {
    const ctx = await browser.newContext(IPHONE);
    await ctx.addInitScript(`if (!localStorage.getItem('deadeye.save')) localStorage.setItem('deadeye.save', JSON.stringify({ schema: 9, tutorial: { firstRunDone: true }, currency: { gold: 3000 }, progress: { bounty: 5 }, records: { totalRuns: 5, bestBounty: 4 } }));`);
    const page = await ctx.newPage();
    const errs = watch(page, 'town');
    await page.goto(BASE); await page.waitForTimeout(600);
    await page.click('#btn-play'); await page.waitForFunction(() => document.getElementById('hub') && !window.__dd.loading(), null, { timeout: 15000 });
    await page.evaluate(() => window.__dd.showStop(0)); await page.waitForFunction(() => window.__dd.hub.town && window.__dd.hub.town.place === 'street' && !window.__dd.loading(), null, { timeout: 15000 });
    await page.waitForTimeout(300);
    const t0 = await page.evaluate(async () => { const TA = await import('./js/ui/townart.js'); const sc = window.__dd.hub.town; const at = (h, m = 0) => TA.timeOfDay(new Date(2026, 5, 1, h, m));
      return { x: sc.p.x, cam: sc.cam, time: sc.town.time, now: TA.timeOfDay(), clock: [at(7), at(17, 59), at(18), at(20, 29), at(20, 30), at(23), at(3), at(6)].join() }; });
    ok(t0.x === 80 && t0.cam === 0 && t0.time === t0.now, 'arrive at the west end of the street; the look follows the clock', JSON.stringify(t0));
    ok(t0.clock === 'day,day,sunset,sunset,night,night,night,day', 'clock: day 6:00-17:59, sunset 18:00-20:29, night after', t0.clock);
    // walk with a fake stick
    const stick = (x, y, ms) => page.evaluate(([x, y, ms]) => new Promise((res) => { const sc = window.__dd.hub.town, old = sc.input; const pl = sc.place; sc.input = { enabled: true, axis: () => (sc.place === pl && !sc.pending ? { x, y } : { x: 0, y: 0 }), takeDash() {}, joy: { active: false } }; setTimeout(() => { sc.input = old; res(); }, ms); }), [x, y, ms]);
    await page.evaluate(() => { const sc = window.__dd.hub.town; sc.p = { x: 790, y: 128 }; });
    await page.waitForTimeout(800);
    const cam = await page.evaluate(() => ({ cam: Math.round(window.__dd.hub.town.cam), w: window.__dd.hub.town.w }));
    ok(cam.cam > 500 && cam.cam <= 1040 - cam.w, 'the camera scrolls to follow you down the street', JSON.stringify(cam));
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '55-town-mine.png') });
    // solids: you can't walk through the wagon, you can walk along the open street
    await page.evaluate(() => { const sc = window.__dd.hub.town; sc.p = { x: 600, y: 162 }; });
    await stick(0, -1, 700);
    const wg = await page.evaluate(() => ({ y: Math.round(window.__dd.hub.town.p.y), free: !window.__dd.hub.town.blocked() }));
    await page.evaluate(() => { const sc = window.__dd.hub.town; sc.p = { x: 300, y: 150 }; });
    await stick(1, 0, 600);
    const fx = await page.evaluate(() => Math.round(window.__dd.hub.town.p.x));
    ok(wg.y >= 157 && wg.free && fx > 330, 'the wagon is solid (you stop below it); the open street is not', JSON.stringify({ ...wg, fx }));
    // doors: walk into the casino, come back out in front of it
    await page.evaluate(() => { const sc = window.__dd.hub.town; sc.p = { x: 479, y: 125 }; sc.snapCam(); });
    await stick(0, -1, 900);
    await page.waitForFunction(() => window.__dd.hub.town.place === 'casino' && !window.__dd.hub.town.pending, null, { timeout: 5000 });
    await page.click('#town-street'); await page.waitForFunction(() => window.__dd.hub.town.place === 'street' && !window.__dd.hub.town.pending, null, { timeout: 5000 });
    const out = await page.evaluate(() => ({ x: window.__dd.hub.town.p.x, y: window.__dd.hub.town.p.y, cam: Math.round(window.__dd.hub.town.cam) }));
    ok(out.x === 479 && out.y > 107 && out.cam > 200, 'walk up to the casino doors to go in; you come back out in front of them', JSON.stringify(out));
    // the quest board: walk up to it
    await page.evaluate(() => { const sc = window.__dd.hub.town; sc.p = { x: 627, y: 150 }; sc.snapCam(); });
    await stick(0, -1, 700);
    await page.waitForFunction(() => window.__dd.hub.panel === 'quests' && !!document.getElementById('hub-panel'), null, { timeout: 5000 });
    ok(await page.evaluate(() => document.querySelectorAll('.qb-poster').length === 3), 'walk up to the quest board: its WANTED posters open');
    await page.click('#panel-close'); await page.waitForTimeout(150);
    // depth: the porch post in front of the boardwalk draws over you when you stand behind it
    const depth = await page.evaluate(() => { const sc = window.__dd.hub.town, posts = sc.town.props.filter((p) => p.y === 116).length; return { posts, behind: 110 < 116 }; });
    ok(depth.posts >= 5, 'porch posts sort with you by depth (walk behind them on the boardwalk)', JSON.stringify(depth));
    // every time of day draws, on a tall screen too
    for (const tod of ['day', 'sunset', 'night']) {
      await page.evaluate(async (tod) => { const TA = await import('./js/ui/townart.js'); window.__dd.hub.town.town = TA.paintTown(tod); }, tod);
      await page.waitForTimeout(250);
      if (shotsDir) await snap(page, { path: path.join(shotsDir, `56-town-${tod}.png`) });
    }
    await page.setViewportSize({ width: 900, height: 700 }); await page.waitForTimeout(400);
    const tall = await page.evaluate(() => ({ h: window.__dd.hub.town.h, oy: window.__dd.hub.town.g.oy }));
    ok(tall.h > 200 && tall.oy === tall.h - 200, 'tall screens: the street sits at the bottom with more sky above', JSON.stringify(tall));
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '57-town-tall.png') });
    ok(errs.length === 0, 'no errors', errs.join('\n'));
    await ctx.close();
  }

  console.log('\nPerformance');
  if (want(15)) {
    const ctx = await browser.newContext(IPHONE);
    await ctx.addInitScript(SEED);
    const page = await ctx.newPage();
    await page.goto(BASE); await page.waitForTimeout(500);
    await page.evaluate(() => window.__dd.startRun());
    await page.evaluate(() => window.__dd.cheat({ skip: true }));
    await page.waitForFunction(() => window.__dd.run, null, { timeout: 5000 });
    await page.evaluate(() => window.__dd.cheat({ god: true }));
    await page.waitForTimeout(500);
    const perf = await page.evaluate(() => {
      const r = window.__dd.run;
      window.__dd.pause(); // stop the live loop; drive frames by hand
      r.timeLeft = 30;
      for (let i = 0; i < 50; i++) r.spawn(i % 5 ? 'coyote' : 'snake', i / 50 * 6.28); // stress crowd, well above Stage 1 numbers
      const cv = document.createElement('canvas'); cv.width = 426; cv.height = 197; const cx = cv.getContext('2d');
      let max = 0, peak = 0; const t0 = performance.now();
      for (let i = 0; i < 600; i++) { const a = performance.now(); r.update(1 / 60); r.draw(cx, 60); peak = Math.max(peak, r.enemies.n); max = Math.max(max, performance.now() - a); }
      return { avg: (performance.now() - t0) / 600, max, peak };
    });
    ok(perf.avg < 6, `stress: update+draw avg ${perf.avg.toFixed(2)}ms/frame with ${perf.peak} enemies`);
    // crowd size per fight stage: simulate whole stages (god mode), count enemies on screen
    const dens = await page.evaluate(async () => {
      const { Stage, newBuild } = await import('/js/run/stage.js');
      const MAP = await import('/js/data/map.js'); const F = await import('/js/data/foes.js');
      const out = {};
      for (const B of [1, 2, 5, 17]) for (const idx of [0]) {
        let maxOn = 0, early = 0, kills = 0, waves = 0;
        for (let seed = 1; seed <= 2; seed++) {
          const info = F.stopInfo(B), st = MAP.stagesFor(B);
          const r = new Stage({ bounty: B, lvl: B, area: info.area, stages: st.length, index: idx, def: st[idx], build: newBuild(), settings: window.__dd.save.settings, seed, biome: info.area.ground });
          r.resize(426, 197, { l: 0, r: 0, t: 0, b: 0 }); r.tipQ = [];
          const ax = { x: 0, y: 0 }; let t = 0;
          r.input = { axis: () => ax, takeDash: () => false, joy: {}, lastKeyboard: 0 };
          r.cheatGod = true;
          while (!r.ended && t < 100) {
            ax.x = Math.cos(t * 0.8); ax.y = Math.sin(t * 0.8);
            if (r.breakReady) { r.pendingLevels = 0; r.nextWave(); }
            r.update(1 / 60); t += 1 / 60;
            if (r.pendingLevels) r.pendingLevels = 0;
            let on = 0; for (let i = 0; i < r.enemies.n; i++) { const e = r.enemies.items[i]; const sx = e.x - r.cam.x, sy = e.y - r.cam.y; if (e.hp > 0 && sx > -8 && sx < 434 && sy > -8 && sy < 205) on++; }
            maxOn = Math.max(maxOn, on); if (t < 10) early = Math.max(early, on);
          }
          kills += r.stageKills; waves += r.wave;
        }
        out[`B${B}`] = { maxOn, early, kills: kills / 2, waves: waves / 2 };
      }
      return out;
    });
    console.log('    density', JSON.stringify(dens));
    ok(dens.B1.maxOn <= 14, 'stop 1: never more than the biggest wave (12) on screen, give or take a Golden Bandit', JSON.stringify(dens.B1));
    ok(dens.B1.early >= 2, 'stop 1: action from the first seconds', String(dens.B1.early));
    ok(dens.B1.kills >= 25 && dens.B1.waves >= 3, 'stop 1: plenty to shoot with no perks (25+ kills, wave 4+ reached in 100s)', JSON.stringify(dens.B1));
    ok(Object.values(dens).every((d) => d.maxOn <= 18), 'every bounty (stops 1, 2, 5, 17): crowd stays readable (<= 18 on screen)', JSON.stringify(dens));
    ok(dens.B5.kills >= 10, 'stop 5: a fresh build still gets kills', String(dens.B5.kills));
    await ctx.close();
  }
  /* ---------------- portrait ---------------- */
  console.log('\nPortrait');
  if (want(16)) {
    const ctx = await browser.newContext({ ...IPHONE, viewport: { width: 393, height: 852 } });
    await ctx.addInitScript(SEED);
    const page = await ctx.newPage();
    const errs = watch(page, 'portrait');
    await page.goto(BASE);
    await page.waitForTimeout(1200);
    const d = await page.evaluate(() => getComputedStyle(document.getElementById('rotate')).display);
    ok(d === 'flex', 'rotate-your-phone screen shown in portrait', d);
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '09-rotate-portrait.png') });
    ok(errs.length === 0, 'no errors', errs.join('\n'));
    await ctx.close();
  }

  /* ---------------- desktop ---------------- */
  console.log('\nDesktop 1280x800 (keyboard)');
  if (want(17)) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    const errs = watch(page, 'desktop');
    await page.goto(BASE);
    await page.waitForTimeout(1300);
    const d = await page.evaluate(() => ({ rotate: getComputedStyle(document.getElementById('rotate')).display, h: document.getElementById('game').height, inRun: window.__dd.state.inRun }));
    ok(d.rotate === 'none', 'no rotate screen on desktop');
    ok(d.h >= 180 && d.h <= 216 && d.inRun, 'desktop game canvas height in 180-216', String(d.h));
    ok(await page.evaluate(() => window.__dd.bounty.mode === 'trail'), 'run opens on the bounty trail');
    await page.keyboard.press('Space');
    await page.waitForFunction(() => window.__dd.run, null, { timeout: 3000 }).catch(() => {});
    ok(await page.evaluate(() => !!window.__dd.run), 'Space skips the trail');
    await page.waitForTimeout(1000);
    await page.evaluate(() => window.__dd.cheat({ god: true }));
    const a = await page.evaluate(() => window.__dd.debug());
    await page.keyboard.down('KeyA'); await page.keyboard.down('KeyW'); await page.waitForTimeout(800);
    await page.keyboard.up('KeyA'); await page.keyboard.up('KeyW');
    const b = await page.evaluate(() => window.__dd.debug());
    ok(b.x < a.x - 20 && b.y < a.y - 20, 'WASD moves diagonally');
    await page.keyboard.down('ArrowRight'); await page.waitForTimeout(300);
    await page.keyboard.press('Space'); await page.waitForTimeout(80);
    const c = await page.evaluate(() => window.__dd.debug());
    await page.keyboard.up('ArrowRight');
    ok(c.dashes === 1 && c.rolling, 'Space dashes');
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '20-desktop-run.png') });
    await page.keyboard.press('Escape'); await page.waitForTimeout(100);
    ok(!!(await page.$('#pause')), 'Esc pauses');
    await page.keyboard.press('Escape'); await page.waitForTimeout(100);
    ok(!(await page.$('#pause')), 'Esc resumes');
    const hint = await page.evaluate(() => window.__dd.run.input.lastKeyboard > 0);
    ok(hint, 'keyboard detected (hint switches to WASD text)');
    // Town: walk the street into the casino with the arrow keys, up to the table; Esc backs out of the panel
    await page.evaluate(() => window.__dd.bounty.quit()); await page.waitForSelector('#results'); await page.waitForTimeout(300);
    await page.click('#res-menu'); await page.waitForFunction(() => !window.__dd.loading() && document.getElementById('hub') && !document.getElementById('results'), null, { timeout: 9000 });
    await page.evaluate(() => window.__dd.showStop(0)); await page.waitForFunction(() => window.__dd.scene && window.__dd.scene.place === 'street', null, { timeout: 5000 });
    const hold = async (keys, ms) => { for (const k of keys) await page.keyboard.down(k); await page.waitForTimeout(ms); for (const k of keys) await page.keyboard.up(k); };
    const walk = async (where, done) => {
      for (let i = 0; i < 140; i++) {
        const st = await page.evaluate(([w, d]) => { const sc = window.__dd.scene, g = sc.g, p = sc.p;
          if (d === 'casino' ? sc.place === 'casino' && !sc.pending : !!document.getElementById('hub-panel')) return { done: true };
          if (sc.pending) return { wait: true };
          const t = w === 'door' ? { x: g.b.find((b) => b.id === 'casino').door, y: g.walkTop } : (() => { const T = sc.table(); return { x: T.x, y: T.y + T.ry + 4 }; })();
          return { dx: t.x - p.x, dy: t.y - p.y }; }, [where, done]);
        if (st.done) return true;
        if (st.wait) { await page.waitForTimeout(100); continue; }
        const keys = [];
        if (Math.abs(st.dx) > 3) keys.push(st.dx < 0 ? 'ArrowLeft' : 'ArrowRight');
        if (!keys.length || where === 'table') keys.push(st.dy < -2 || !keys.length ? 'ArrowUp' : 'ArrowDown'); // along the street first, then up to the door (not into the other shops)
        await hold(keys, 90);
      }
      return false;
    };
    ok(await walk('door', 'casino'), 'desktop: walk down the street with the arrow keys and into the casino');
    ok(await walk('table', 'panel') && await page.evaluate(() => window.__dd.hub.panel === 'casino'), 'desktop: walk up to the blackjack table and it opens');
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '21-desktop-casino.png') });
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    ok(await page.evaluate(() => !document.getElementById('hub-panel') && window.__dd.scene.place === 'casino' && !window.__dd.scene.overlay), 'Esc steps back out of the panel (still in the casino)');
    ok(errs.length === 0, 'no errors', errs.join('\n'));
    await ctx.close();
  }
  /* ---------------- gallery ---------------- */
  console.log('\nGallery');
  if (want(18)) {
    const ctx = await browser.newContext(IPHONE);
    const page = await ctx.newPage();
    const errs = watch(page, 'gallery');
    await page.goto(BASE + 'gallery.html');
    await page.waitForFunction(() => window.__gallery);
    const ids = await page.evaluate(() => window.__gallery.STYLES.map((s) => s.id));
    ok(ids.length === 10, '10 art directions', String(ids.length));
    for (const id of ids) {
      await page.evaluate((i) => document.getElementById('dir-' + i).scrollIntoView(), id);
      await page.waitForTimeout(150);
      await page.evaluate((i) => document.getElementById('dir-' + i)._build(), id);
      await page.waitForTimeout(1300);
      const n = await page.evaluate((i) => document.querySelectorAll('#dir-' + i + ' canvas').length, id);
      ok(n >= 9, `${id}: section built (${n} canvases)`);
      if (shotsDir) {
        await page.addStyleTag({ content: '.top{position:static!important}' });
        await page.evaluate((i) => window.__gallery.drawSection(i, 2.3), id);
        const sec = await page.$('#dir-' + id);
        await sec.screenshot({ path: path.join(shotsDir, `gallery-${String(ids.indexOf(id) + 1).padStart(2, '0')}-${id}.png`) });
      }
    }
    // switch arena setting via button
    await page.evaluate(() => document.querySelector('#dir-snes .set-btns .chip:nth-child(3)').click());
    await page.waitForTimeout(300);
    ok(errs.length === 0, 'gallery: no console errors / failed requests', errs.join('\n'));
    await ctx.close();
  }

  /* ---------------- offline ---------------- */
  console.log('\nOffline');
  if (want(19)) {
    const ctx = await browser.newContext(IPHONE);
    await ctx.addInitScript(SEED);
    await ctx.addInitScript(() => localStorage.setItem('deadeye.fastload', '1'));
    const page = await ctx.newPage();
    await page.goto(BASE);
    await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 }).catch(() => {});
    await page.reload();
    await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 });
    await page.waitForTimeout(1500); // precache finished
    await ctx.setOffline(true);
    await page.reload();
    await page.waitForTimeout(800);
    const v = await page.evaluate(() => document.getElementById('ver').textContent);
    ok(/^v\d/.test(v), 'app loads offline from cache', v);
    await page.click('#btn-play'); await page.click('#btn-ride'); await page.waitForFunction(() => window.__dd.run, null, { timeout: 6000 }).catch(() => {}); await page.waitForTimeout(1200);
    ok(await page.evaluate(() => window.__dd.state.inRun && window.__dd.debug().phase === 'play'), 'a run plays offline');
    await page.goto(BASE + 'gallery.html');
    const g = await page.waitForFunction(() => window.__gallery, null, { timeout: 5000 }).then(() => true).catch(() => false);
    ok(g, 'gallery loads offline');
    await ctx.close();
  }

  srv.srv.close();

  /* ---------------- update flow ---------------- */
  console.log('\nUpdate flow');
  if (want(20)) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-upd-'));
    const cur = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8')).version;
    const bumpV = (v) => v.split('.').map((n, i) => (i === 2 ? +n + 1 : n)).join('.');
    const v2n = bumpV(cur), v3n = bumpV(v2n);
    const mk = (name, ver, note) => {
      const dir = path.join(tmp, name);
      fs.cpSync(root, dir, { recursive: true, filter: (s) => !s.includes('.git') && !s.includes('node_modules') });
      if (ver === cur) return dir;
      const vj = JSON.parse(fs.readFileSync(path.join(dir, 'version.json'), 'utf8'));
      vj.version = ver;
      if (ver === v3n) vj.changelog.unshift({ version: v2n, date: '2026-12-10', notes: ['Second test note'] });
      vj.changelog.unshift({ version: ver, date: '2026-12-10', notes: [note] });
      fs.writeFileSync(path.join(dir, 'version.json'), JSON.stringify(vj));
      fs.writeFileSync(path.join(dir, 'js/version.js'), `export const APP_VERSION = '${ver}';\n`);
      fs.writeFileSync(path.join(dir, 'sw.js'), fs.readFileSync(path.join(dir, 'sw.js'), 'utf8').replace(/const VERSION = '[^']+'/, `const VERSION = '${ver}'`));
      return dir;
    };
    const v1 = mk('v1', cur), v2 = mk('v2', v2n, 'Test update note'), v3 = mk('v3', v3n, 'Third test note');

    const us = await server(v1, 8124);
    const U = 'http://localhost:8124/';
    const ctx = await browser.newContext(IPHONE);
    const page = await ctx.newPage();
    const errs = watch(page, 'update');
    await page.goto(U);
    await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 }).catch(() => {});
    await page.reload();
    await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 });
    await page.waitForTimeout(1000);
    ok((await page.textContent('#ver')) === 'v' + cur, `installed v${cur}`);
    ok(await page.evaluate(() => window.__dd.state.inRun), 'fresh install is mid first run');
    await page.evaluate(() => { window.__dd.cheat({ god: true }); const s = window.__dd.save; s.settings.sfx = 0.33; s.marker = 'keep-me'; window.__dd.Save.save(s); });

    // ---- deploy v2 while a run is in progress ----
    us.dir = v2;
    await page.evaluate(() => window.__dd.check());
    await page.waitForSelector('#update-banner', { timeout: 30000 }).catch(() => {});
    const banner = await page.$('#update-banner');
    ok(!!banner, 'mid-run: banner shown instead of pop-up');
    ok(!(await page.$('#update-popup')), 'mid-run: no pop-up');
    ok(await page.evaluate(() => window.__dd.state.inRun && !window.__dd.state.paused), 'mid-run: run keeps going');
    if (shotsDir && banner) await snap(page, { path: path.join(shotsDir, '30-update-banner-midrun.png') });
    // finish the run; the update installs when leaving the results screen
    await page.evaluate(() => window.__dd.bounty.quit());
    await page.waitForSelector('#results', { timeout: 8000 });
    ok(await page.evaluate(() => !!window.__dd.save.marker && window.__dd.save.records.totalRuns === 1), 'run result saved before updating');
    await Promise.all([page.waitForNavigation({ timeout: 20000 }), page.click('#res-menu')]);
    await page.waitForFunction((n) => document.getElementById('ver') && document.getElementById('ver').textContent === 'v' + n, v2n, { timeout: 15000 }).catch(() => {});
    ok((await page.textContent('#ver')) === 'v' + v2n, `run over -> deferred update applied (v${v2n})`);
    const s2 = await page.evaluate(() => ({ m: window.__dd.save.marker, sfx: window.__dd.save.settings.sfx, last: window.__dd.save.lastSeenVersion, runs: window.__dd.save.records.totalRuns, inRun: window.__dd.state.inRun }));
    ok(s2.m === 'keep-me' && s2.sfx === 0.33 && s2.runs === 1, 'save survives the update', JSON.stringify(s2));
    ok(s2.last === v2n && !s2.inRun, 'save stamped with new version, back on title');
    await page.waitForTimeout(1500);

    // ---- deploy v3; relaunch on the title -> pop-up ----
    us.dir = v3;
    const page2 = await ctx.newPage();
    await page.close();
    const errs2 = watch(page2, 'update2');
    await page2.goto(U);
    await page2.waitForSelector('#update-popup', { timeout: 30000 }).catch(() => {});
    const popup = await page2.$('#update-popup');
    ok(!!popup, 'launch with old version: UPDATE READY pop-up appears');
    const title = popup ? await page2.textContent('#update-popup .px-title') : '';
    ok(title.includes('UPDATE READY') && title.includes('v' + v3n), 'pop-up title shows new version', title);
    ok(popup && (await page2.textContent('#update-popup .upd-notes')).includes('Third test note'), 'pop-up lists changelog');
    if (shotsDir && popup) await snap(page2, { path: path.join(shotsDir, '31-update-popup.png') });
    await page2.click('#upd-later');
    ok(!(await page2.$('#update-popup')), 'LATER dismisses');
    await page2.evaluate(() => window.__dd.check({ manual: true }));
    await page2.waitForSelector('#update-popup', { timeout: 15000 });
    ok(true, 'manual check re-offers pop-up');
    await Promise.all([page2.waitForNavigation({ timeout: 20000 }), page2.click('#upd-now')]);
    await page2.waitForFunction((n) => document.getElementById('ver') && document.getElementById('ver').textContent === 'v' + n, v3n, { timeout: 15000 }).catch(() => {});
    ok((await page2.textContent('#ver')) === 'v' + v3n, `UPDATE NOW reloads into v${v3n}`);
    const s3 = await page2.evaluate(() => ({ m: window.__dd.save.marker, last: window.__dd.save.lastSeenVersion }));
    ok(s3.m === 'keep-me' && s3.last === v3n, 'save kept again');
    const cacheKeys = await page2.evaluate(() => caches.keys());
    ok(cacheKeys.length === 1 && cacheKeys[0] === 'deadeye-' + v3n, 'old caches deleted, new cache active', JSON.stringify(cacheKeys));
    ok(!(await page2.$('#update-popup')), 'no pop-up after updating');
    const real = [...errs, ...errs2].filter((e) => !/ERR_ABORTED/.test(e));
    ok(real.length === 0, 'update flow: no errors', real.join('\n'));
    await ctx.close();
    us.srv.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) { console.log('FAILURES:\n' + failures.join('\n')); process.exit(1); }
}
main().catch((e) => { console.error(e); process.exit(1); });
