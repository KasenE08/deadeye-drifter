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
  page.on('console', (m) => { if (m.type() === 'error') errs.push(`[${label}] console: ${m.text()}`); });
  page.on('pageerror', (e) => errs.push(`[${label}] pageerror: ${e.message}`));
  page.on('requestfailed', (r) => errs.push(`[${label}] requestfailed: ${r.url()} ${r.failure() && r.failure().errorText}`));
  page.on('response', (r) => { if (r.status() >= 400) errs.push(`[${label}] HTTP ${r.status()}: ${r.url()}`); });
  return errs;
}

// Returning player (first run already done). Only seeds an empty storage.
const SEED = `if (!localStorage.getItem('deadeye.save')) localStorage.setItem('deadeye.save', JSON.stringify({ schema: 2, tutorial: { firstRunDone: true } }));`;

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
  const srv = await server(root, 8123);
  const BASE = 'http://localhost:8123/';

  /* ---------------- unit tests (run in page) ---------------- */
  console.log('\nUnit');
  {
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
    ok(r.mig.schema === 4 && r.mig.sfx === 0.1 && r.mig.music === 0.6 && r.mig.created === 5, 'migrate fills defaults, keeps data', JSON.stringify(r.mig));
    ok(r.joyMig.joyMode === 'fixed' && r.joyMig.sfx === 0.4, 'schema 3: existing saves switch to the fixed stick, keep other settings');
    ok(r.newer === 'threw', 'migrate rejects newer schema');
    ok(r.p3mig.bounty === 1 && r.p3mig.run === null && r.p3mig.gold === 9, 'schema 4: adds Bounty Level 1, clears stale run slot, keeps gold', JSON.stringify(r.p3mig));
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
  {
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
    ok(f.kills > 2, 'enemies get killed', String(f.kills));
    ok(f.enemies > 0, 'director spawns enemies', String(f.enemies));
    const reloads = await page.evaluate(async () => { let seen = false; for (let i = 0; i < 40; i++) { if (window.__dd.run.p.reloadT > 0) seen = true; await new Promise((r) => setTimeout(r, 50)); } return seen; });
    ok(reloads, 'cylinder empties and reloads');
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '12-fight.png') });
    // pause button
    await touch(page, 'down', 16, (L.pause.x + 7) * sc, (L.pause.y + 7) * sc);
    await touch(page, 'up', 16, (L.pause.x + 7) * sc, (L.pause.y + 7) * sc);
    await page.waitForSelector('#pause', { timeout: 3000 }).catch(() => {});
    const t0 = await page.evaluate(() => window.__dd.debug().timeLeft);
    await page.waitForTimeout(600);
    const t1 = await page.evaluate(() => window.__dd.debug().timeLeft);
    ok(!!(await page.$('#pause')) && t0 === t1, 'pause button opens pause menu and freezes time');
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '13-pause.png') });
    await page.click('#pause-settings'); await page.waitForSelector('#settings');
    ok(true, 'settings open from pause');
    await page.click('#settings-back');
    await page.click('#pause-howto'); await page.waitForSelector('#howto');
    await page.click('#howto-back');
    await page.click('#pause-resume');
    await page.waitForTimeout(400);
    const t2 = await page.evaluate(() => window.__dd.debug().timeLeft);
    ok(!(await page.$('#pause')) && t2 < t1, 'resume continues the run');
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
    // ride again -> new bounty on the trail -> stage clear -> stage 2
    await page.click('#res-again');
    await page.waitForTimeout(300);
    ok(await page.evaluate(() => window.__dd.state.inRun && window.__dd.bounty.firstRun === false && window.__dd.bounty.mode === 'trail'), 'RIDE AGAIN starts a new bounty on the trail map');
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '13b-trail.png') });
    ok(await page.evaluate(() => window.__dd.save.run && window.__dd.save.run.index === 0 && window.__dd.save.run.B === 1), 'resume snapshot saved at stage start');
    await page.waitForFunction(() => window.__dd.run, null, { timeout: 5000 });
    ok(true, 'trail rides into stage 1 on its own');
    await page.evaluate(() => window.__dd.cheat({ god: true }));
    await page.waitForTimeout(4000);
    const g2 = await page.evaluate(() => window.__dd.run.b.gold);
    await page.evaluate(() => window.__dd.cheat({ time: 0.3 }));
    await page.waitForTimeout(700);
    const clr = await page.evaluate(() => window.__dd.debug());
    ok(clr.phase === 'clear' && clr.enemies === 0, 'timer hits 0 -> STAGE CLEAR, enemies cleared');
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '14-stage-clear.png') });
    const pickThrough = async (until, ms = 9000) => {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) {
        if (await page.evaluate(until)) return true;
        if (await page.$('#perk-pick')) await page.click('#pick-0').catch(() => {});
        await page.waitForTimeout(150);
      }
      return false;
    };
    ok(await pickThrough(() => window.__dd.bounty.mode === 'trail' && window.__dd.bounty.index === 1), 'clear -> trail to stage 2');
    ok(await page.evaluate((g) => window.__dd.bounty.build.gold >= g && window.__dd.save.run.index === 1, g2), 'gold + build carry to the next stage; snapshot moves on');
    // jump to the boss and win the bounty
    await page.evaluate(() => window.__dd.cheat({ stage: 4 }));
    await page.waitForFunction(() => window.__dd.run && window.__dd.run.boss, null, { timeout: 5000 });
    ok(await page.evaluate(() => window.__dd.run.boss.type === 'bart' && window.__dd.run.banner && window.__dd.run.banner.boss), 'Bounty 1 boss is Black Bart, with an intro banner');
    if (shotsDir) { await page.waitForTimeout(300); await snap(page, { path: path.join(shotsDir, '15a-boss-intro.png') }); }
    await page.waitForTimeout(3500);
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '15b-boss-fight.png') });
    await page.evaluate(() => { window.__dd.cheat({ god: true }); window.__dd.cheat({ boss: 0.004 }); });
    ok(await pickThrough(() => window.__dd.run && window.__dd.run.phase === 'clear', 6000), 'boss goes down');
    ok(await page.evaluate(() => window.__dd.run.slow < 1), 'slow-mo on the boss kill');
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '15c-boss-down.png') });
    ok(await pickThrough(() => !!document.getElementById('results'), 8000), 'results after the boss');
    await page.waitForTimeout(1200);
    const r2 = await page.evaluate(() => ({ title: document.querySelector('#results .px-title').textContent, gold: window.__dd.save.currency.gold, shown: document.getElementById('res-gold').textContent, last: window.__dd.last, save: window.__dd.save }));
    ok(r2.title === 'BOUNTY COMPLETE!', 'results: BOUNTY COMPLETE!');
    ok(r2.last.reward === 70 && r2.last.goldBanked === r2.last.gold + 70, 'win banks 100% + the bounty reward', JSON.stringify({ g: r2.last.gold, b: r2.last.goldBanked }));
    ok(r2.gold === r1.save.currency.gold + r2.last.goldBanked, 'bank total updated', `${r1.save.currency.gold} + ${r2.last.goldBanked} = ${r2.gold}`);
    ok(r2.shown === '$' + r2.last.goldBanked, 'gold count-up lands on banked value', r2.shown);
    ok(r2.save.progress.bounty === 2 && r2.save.records.bountiesWon === 1 && r2.save.records.bestBounty === 1 && r2.save.run === null, 'Bounty Level goes up after the boss win', JSON.stringify(r2.save.progress));
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '15-results-win.png') });
    // death -> Second Wind (free once) -> death again -> GUNNED DOWN
    await page.click('#res-again');
    await page.waitForFunction(() => window.__dd.run, null, { timeout: 5000 });
    ok(await page.evaluate(() => window.__dd.bounty.B === 2 && window.__dd.bounty.biome === 'canyon'), 'next bounty: Bounty 2 in the canyon');
    await page.waitForTimeout(1500);
    await page.evaluate(() => window.__dd.cheat({ kill: true }));
    await page.waitForTimeout(800);
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '16-death.png') });
    await page.waitForSelector('#revive', { timeout: 5000 });
    const rv = await page.evaluate(() => ({ txt: document.getElementById('revive').textContent, paused: window.__dd.debug().phase }));
    ok(/SECOND WIND/.test(rv.txt) && /FREE/.test(rv.txt) && /LEFT ON THE CLOCK|FROM CLEARING|LEVEL UP/.test(rv.txt), 'Second Wind prompt with near-miss info', rv.txt.slice(0, 120));
    await page.waitForTimeout(1200);
    const cnt = await page.textContent('#revive-count');
    ok(Number(cnt) <= 4 && Number(cnt) >= 2, '5-second countdown ticks', cnt);
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '16b-revive.png') });
    await page.click('#revive-yes'); await page.waitForTimeout(300);
    const rv2 = await page.evaluate(() => window.__dd.debug());
    ok(rv2.phase === 'play' && rv2.hp === Math.round(rv2.maxHp * 0.5) && rv2.revives === 1, 'revive: back up with half HP', JSON.stringify({ p: rv2.phase, hp: rv2.hp }));
    await page.waitForTimeout(500);
    await page.evaluate(() => window.__dd.cheat({ kill: true }));
    await page.waitForSelector('#results', { timeout: 8000 });
    ok(!(await page.$('#revive')), 'only one free revive per run');
    const r3 = await page.evaluate(() => ({ title: document.querySelector('#results .px-title').textContent, near: document.querySelector('.nearmiss').textContent, runs: window.__dd.save.records.totalRuns }));
    ok(r3.title === 'GUNNED DOWN', 'death -> GUNNED DOWN');
    ok(/LEFT ON THE CLOCK|FROM CLEARING|LEVEL UP/.test(r3.near), 'near-miss line shown', r3.near);
    ok(r3.runs === 3, 'records count 3 runs', String(r3.runs));
    await page.waitForTimeout(1000);
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '17-results-death.png') });
    await page.click('#res-menu');
    await page.waitForTimeout(500);
    const ti = await page.evaluate(() => ({ inRun: window.__dd.state.inRun, title: getComputedStyle(document.getElementById('title')).display, play: document.getElementById('btn-play').textContent, stats: document.getElementById('title-stats').textContent }));
    ok(!ti.inRun && ti.title !== 'none' && ti.play === 'RIDE OUT', 'MENU returns to the title', JSON.stringify(ti));
    ok(/RUNS 3/.test(ti.stats), 'title shows totals', ti.stats);
    // reload: returning player lands on the title, not a run
    await page.reload(); await page.waitForTimeout(800);
    ok(!(await page.evaluate(() => window.__dd.state.inRun)), 'returning player boots to the title');
    // close the app mid-run -> CONTINUE restarts that stage with the build from its start
    await page.click('#btn-play');
    await page.waitForFunction(() => window.__dd.run, null, { timeout: 5000 });
    await page.evaluate(() => window.__dd.cheat({ stage: 1 }));
    await page.waitForFunction(() => window.__dd.run && window.__dd.bounty.index === 1, null, { timeout: 5000 });
    const snapGold = await page.evaluate(() => window.__dd.save.run.build.gold);
    await page.evaluate(() => { window.__dd.run.b.gold += 500; });
    await page.reload(); await page.waitForTimeout(800);
    const cont = await page.evaluate(() => ({ play: document.getElementById('btn-play').textContent, info: document.getElementById('run-info').textContent, inRun: window.__dd.state.inRun }));
    ok(!cont.inRun && cont.play === 'CONTINUE' && /BOUNTY 2 · STAGE 2\/5/.test(cont.info), 'closed mid-run: title offers CONTINUE (bounty + stage)', JSON.stringify(cont));
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '18b-title-continue.png') });
    await page.click('#btn-play'); await page.waitForTimeout(400);
    const res = await page.evaluate(() => ({ mode: window.__dd.bounty.mode, idx: window.__dd.bounty.index, B: window.__dd.bounty.B, gold: window.__dd.bounty.build.gold, resumed: window.__dd.bounty.resumed }));
    ok(res.resumed && res.mode === 'trail' && res.idx === 1 && res.B === 2 && res.gold === snapGold, 'CONTINUE restarts the stage with the saved build (mid-stage gold not kept)', JSON.stringify(res));
    await page.evaluate(() => window.__dd.bounty.quit());
    await page.waitForSelector('#results'); await page.click('#res-menu'); await page.waitForTimeout(300);
    // abandon a saved run from the title
    await page.click('#btn-play'); await page.waitForFunction(() => window.__dd.run, null, { timeout: 5000 });
    await page.reload(); await page.waitForTimeout(800);
    await page.click('#btn-abandon'); await page.click('#abandon-yes'); await page.waitForTimeout(300);
    ok(await page.evaluate(() => window.__dd.save.run === null && document.getElementById('btn-play').textContent === 'RIDE OUT'), 'ABANDON clears the saved run');
    // rotate to portrait mid-run pauses
    await page.click('#btn-play'); await page.waitForTimeout(500);
    await page.setViewportSize({ width: 393, height: 852 }); await page.waitForTimeout(300);
    ok(await page.evaluate(() => window.__dd.state.paused), 'rotating to portrait mid-run pauses');
    await page.setViewportSize({ width: 852, height: 393 }); await page.waitForTimeout(300);
    ok(errs.length === 0, 'no console errors / failed requests', errs.join('\n'));
    await ctx.close();
  }

  /* ---------------- iPhone landscape: menus ---------------- */
  console.log('\niPhone landscape 852x393: menus + save data');
  {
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
    ok(vis.buttons.length === 6 && vis.buttons.every((b) => b.ok), 'all 6 menu buttons on screen, tappable size', JSON.stringify(vis.buttons));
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
    await page.tap('#btn-play'); await page.waitForTimeout(1600);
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
    await page.evaluate(() => { const s = window.__dd.save; s.currency.gold = 321; s.currency.nuggets = 7; s.profile.rank = 4; s.records.bestBounty = 6; window.__dd.Save.save(s); });
    await page.tap('#btn-save'); await page.waitForSelector('#savedata');
    ok(/321/.test(await page.textContent('#savedata')), 'save data shows current summary');
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '06-save-data.png') });
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }), page.click('#btn-export')]);
    const fname = dl.suggestedFilename();
    const today = await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
    ok(fname === `deadeye-save-${today}.json`, 'export file named deadeye-save-YYYY-MM-DD.json (local date)', fname);
    const exp = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    ok(exp.app === 'deadeye-drifter-save' && exp.data.currency.gold === 321 && exp.schema === 4 && exp.exportedAt, 'export contains the save + metadata');
    // change state, then import the exported file
    await page.evaluate(() => { const s = window.__dd.save; s.currency.gold = 5; window.__dd.Save.save(s); });
    const tmpf = path.join(os.tmpdir(), 'dd-import-' + Date.now() + '.json');
    fs.writeFileSync(tmpf, JSON.stringify(exp));
    await page.setInputFiles('#import-file', tmpf);
    await page.waitForSelector('#import-confirm');
    const pv = await page.textContent('#import-confirm');
    ok(/Sheriff Rank\s*4/.test(pv) && /Best bounty\s*6/.test(pv) && /Gold\s*321/.test(pv) && /nuggets\s*7/i.test(pv) && /Exported/.test(pv), 'import preview: rank, best bounty, gold, nuggets, export date', pv.replace(/\s+/g, ' ').slice(0, 160));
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
    await page.click('#savedata-back');
    ok(errs.length === 0, 'no console errors / failed requests', errs.join('\n'));
    await ctx.close();
  }

  /* ---------------- performance sanity ---------------- */
  /* ---------------- Phase 3 logic: perks, bounty structure, scaling, shop, enemies, bosses ---------------- */
  console.log('\nPhase 3 logic');
  {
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
      const { Shop } = await import('/js/run/bounty.js');
      const M = await import('/js/engine/music.js');
      const o = {};
      // perks + rarity
      o.nPerks = P.PERKS.length;
      const rr = rng(5), counts = [0, 0, 0, 0, 0, 0];
      for (let i = 0; i < 20000; i++) counts[P.rollRarity(rr, 0)]++;
      o.common = counts[0] / 20000; o.mythic = counts[5];
      const w0 = P.rarityWeights(0), w4 = P.rarityWeights(4);
      o.luckShifts = w4[4] / w4.reduce((a, b) => a + b) > 2 * w0[4] / w0.reduce((a, b) => a + b);
      o.mult = P.RARITY_MULT;
      o.hollow = P.computeStats([{ id: 'hollow', rarity: 0 }]).dmgMult;
      o.hollowEpic = P.computeStats([{ id: 'hollow', rarity: 3 }]).dmgMult;
      o.quick = P.computeStats([{ id: 'quickdraw', rarity: 0 }]).interval;
      o.caps = P.computeStats(Array(9).fill({ id: 'deadeye', rarity: 5 }).concat(Array(9).fill({ id: 'thickhide', rarity: 5 })));
      o.chamber = P.computeStats([{ id: 'chamber', rarity: 0 }]).cylinder;
      const ch = P.rollChoices(rng(3), [], 0, 3); o.distinct = new Set(ch.map((c) => c.id)).size;
      const maxed = Array(5).fill({ id: 'hollow', rarity: 0 });
      let offered = false; const r2 = rng(9);
      for (let i = 0; i < 300; i++) if (P.rollChoices(r2, maxed, 0, 3).some((c) => c.id === 'hollow')) offered = true;
      o.maxedOffered = offered;
      const b = { hp: 40, perks: [] };
      P.applyPerk(b, { id: 'thickhide', rarity: 0 }); o.thick = { hp: b.hp, max: P.computeStats(b.perks).maxHp };
      P.applyPerk(b, { id: 'whiskey', rarity: 0 }); o.whiskey = b.hp === P.computeStats(b.perks).maxHp;
      o.texts = P.PERKS.every((p) => typeof P.perkText({ id: p.id, rarity: 2 }) === 'string');
      // bounty structure, scaling, rotation
      o.kinds = E.STAGES.map((s) => s.kind).join(',');
      o.times = E.STAGES.filter((s) => s.time).map((s) => s.time).join(',');
      o.elite2 = !!E.STAGES[1].eliteAt && !!E.STAGES[3].eliteEvery;
      o.s1 = E.bountyScale(1); o.s5 = E.bountyScale(5); o.s6 = E.bountyScale(6);
      let mono = true; for (let B = 1; B < 30; B++) if (!(E.bountyScale(B + 1).hp > E.bountyScale(B).hp / (B % 5 === 0 ? 1.4 : 1) - 1e-9)) mono = false;
      o.mono = mono;
      o.reward = [E.bountyReward(1), E.bountyReward(4), E.bountyReward(5)];
      o.biomes = [1, 2, 3, 4, 5, 6].map(E.biomeFor).join(',');
      o.bosses = [1, 2, 3, 4].map(E.bossFor).join(',');
      // shop
      const fakeB = { build: { ...newBuild(), gold: 200, hp: 40 }, r: rng(1), scale: { gold: 1 }, left: false, leaveSaloon() { this.left = true; } };
      const shop = new Shop(fakeB);
      const g0 = fakeB.build.gold;
      o.heal = shop.buy('heal'); o.afterHeal = { hp: fakeB.build.hp, gold: fakeB.build.gold, g0, price: shop.price.heal };
      o.healAgain = shop.buy('heal').ok;
      const p0 = shop.perks[0], gp = fakeB.build.gold;
      o.perkBuy = shop.buy('perk', 0).ok && fakeB.build.perks.some((x) => x.id === p0.id) && fakeB.build.gold === gp - p0.price;
      o.perkTwice = shop.buy('perk', 0).ok;
      const rp = shop.state().rerollPrice; shop.buy('reroll'); o.rerollDoubles = shop.state().rerollPrice === rp * 2;
      fakeB.build.gold = 1; o.poor = shop.buy('full'); o.poorGold = fakeB.build.gold;
      const outcomes = new Set();
      for (let i = 0; i < 200; i++) { const fb = { build: { ...newBuild(), gold: 1e6, perks: [] }, r: rng(100 + i), scale: { gold: 1 }, leaveSaloon() {} }; const sh = new Shop(fb); const res = sh.buy('bag'); if (res.ok) outcomes.add(res.got); }
      o.bag = [...outcomes].sort().join(',');
      shop.leave(); o.left = fakeB.left;
      // a stage: elites, golden bandit, enemy types
      const mk = (B, idx, boss) => { const s = new Stage({ bounty: B, index: idx, def: E.STAGES[idx], build: newBuild(), settings: window.__dd.save.settings, seed: 7, biome: E.biomeFor(B), boss }); s.resize(426, 197, { l: 0, r: 0, t: 0, b: 0 }); s.input = { axis: () => ({ x: 0, y: 0 }), takeDash: () => false, joy: {}, lastKeyboard: 0 }; s.cheatGod = true; return s; };
      const run = (s, sec) => { for (let i = 0; i < sec * 60 && !s.ended; i++) { s.update(1 / 60); s.pendingLevels = 0; } };
      const s2 = mk(1, 1);
      run(s2, 24);
      o.midElite = s2.enemies.items.slice(0, s2.enemies.n).some((e) => e.elite) || s2.b.elites > 0;
      const el = s2.spawn('snake', 0, { elite: true });
      o.eliteHp = el.maxHp / Math.round(E.ENEMIES.snake.hp);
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
      const s3 = mk(3, 3);
      run(s3, 1.5);
      s3.enemies.clear();
      for (const t of ['bandit', 'bandit', 'dan', 'dan', 'vulture', 'vulture']) { const e = s3.spawn(t, Math.random() * 6.28); e.x = s3.p.x + (Math.random() - 0.5) * 200; e.y = s3.p.y + (Math.random() - 0.5) * 120; e.spawnT = 1; if (t === 'vulture') e.hp = e.maxHp = 1e6; } // vultures must live long enough to dive
      s3.spawnT = 99; s3.def = { ...s3.def, interval: [99, 99], eliteEvery: 0 };
      let eb = 0, hz = 0, dive = false, aim = false, hits = 0; const hp0 = s3.hurtPlayer.bind(s3); s3.hurtPlayer = (...a) => { hits++; hp0(...a); };
      s3.cheatGod = false; s3.b.hp = 1e9; s3.p.inv = 0;
      for (let i = 0; i < 60 * 8; i++) { s3.p.rollT = 0; s3.update(1 / 60); s3.b.hp = 1e9; eb = Math.max(eb, s3.ebullets.n); hz = Math.max(hz, s3.hazards.n); for (let k = 0; k < s3.enemies.n; k++) { const e = s3.enemies.items[k]; if (e.st === 'dive') dive = true; if (e.st === 'aim') aim = true; } }
      o.attacks = { eb, hz, dive, aim, hits };
      // bosses: each scripted attack happens; kills end in slow-mo + clear
      o.bossesOk = {};
      for (const [B, id] of [[1, 'bart'], [2, 'undertaker'], [3, 'ironhorse']]) {
        const s = mk(B, 4, id); s.cheatGod = false; s.b.hp = 1e9;
        const seen = new Set(); let maxEb = 0, maxHz = 0, adds = 0, away = false, targetableAway = false;
        for (let i = 0; i < 60 * 20; i++) {
          s.update(1 / 60); s.b.hp = 1e9; seen.add(s.boss.st); maxEb = Math.max(maxEb, s.ebullets.n); maxHz = Math.max(maxHz, s.hazards.n); adds = Math.max(adds, s.enemies.n - 1);
          if (s.boss.st === 'away') { away = true; if (s.nearest(9999) === s.boss) targetableAway = true; }
        }
        s.boss.hp = 1; s.damageEnemy(s.boss, 10, false, 1, 0, 0);
        o.bossesOk[id] = { states: [...seen].sort().join(','), maxEb, maxHz, adds, away, targetableAway, phase: s.phase, slow: s.slow < 1, banner: s.banner && s.banner.text, hp: Math.round(s.boss.maxHp) };
      }
      // music
      o.songs = M.SONG_NAMES.slice().sort().join(',');
      return o;
    });
    ok(r.nPerks >= 16, `${r.nPerks} perks`);
    ok(r.common > 0.55 && r.common < 0.65 && r.mythic < 20, 'rarity odds: ~60% common, mythic very rare', `${(r.common * 100).toFixed(1)}% / ${r.mythic}`);
    ok(r.luckShifts, 'luck shifts the odds toward rare cards');
    ok(Math.abs(r.hollow - 1.18) < 1e-6 && Math.abs(r.hollowEpic - 1.36) < 1e-6, 'rarity scales the perk value (+18% common, +36% epic)', `${r.hollow} ${r.hollowEpic}`);
    ok(Math.abs(r.quick - 0.3 / 1.14) < 1e-6 && r.chamber === 8, 'quickdraw/chamber change the gun', `${r.quick} ${r.chamber}`);
    ok(r.caps.crit <= 0.75 && r.caps.armor <= 0.5, 'crit and armor caps hold', `${r.caps.crit} ${r.caps.armor}`);
    ok(r.distinct === 3 && !r.maxedOffered, 'level-up offers 3 different perks, never a maxed one');
    ok(r.thick.hp === 58 && r.thick.max === 118 && r.whiskey, 'max-HP perks add HP; whiskey heals fully', JSON.stringify(r.thick));
    ok(r.texts, 'every perk has card text');
    ok(r.kinds === 'fight,fight,saloon,fight,boss' && r.times === '40,45,50' && r.elite2, 'bounty = fight 40s, fight 45s (+elite), saloon, elite fight 50s, boss', r.kinds + ' ' + r.times);
    ok(r.s1.hp === 1 && r.s1.dmg === 1 && !r.s1.mostWanted && r.s5.mostWanted && !r.s6.mostWanted && r.mono, 'bounty scaling: B1 base, keeps rising, every 5th is Most Wanted');
    ok(r.s5.hp > r.s6.hp / 1.4 * 1.2, 'Most Wanted is a spike', `${r.s5.hp.toFixed(2)} vs ${r.s6.hp.toFixed(2)}`);
    ok(r.reward[0] === 70 && r.reward[1] === 160 && r.reward[2] === 380, 'bounty reward grows, Most Wanted pays double', r.reward.join(','));
    ok(r.biomes === 'desert,canyon,ghost,mine,desert,canyon', 'biomes rotate by bounty', r.biomes);
    ok(r.bosses === 'bart,undertaker,ironhorse,bart', 'bosses rotate', r.bosses);
    ok(r.heal.ok && r.afterHeal.hp === 70 && r.afterHeal.gold === r.afterHeal.g0 - r.afterHeal.price && !r.healAgain, 'saloon: heal 30% for gold, once', JSON.stringify(r.afterHeal));
    ok(r.perkBuy && !r.perkTwice, 'saloon: buy a perk card (once)');
    ok(r.rerollDoubles, 'saloon: reroll price doubles');
    ok(!r.poor.ok && r.poorGold === 1, "saloon: can't buy what you can't afford");
    ok(r.bag === 'dud,gold,perk,whiskey', 'mystery bag: gold / perk / whiskey / dud', r.bag);
    ok(r.left, 'RIDE ON leaves the saloon');
    ok(r.midElite, 'stage 2 sends a mid-stage elite');
    ok(r.eliteHp >= 3.9 && r.eliteHp <= 4.1, 'elites have 4x HP', String(r.eliteHp));
    ok(r.eliteLoot >= 8, 'elites always drop a pile of gold', String(r.eliteLoot));
    ok(r.goldenFlees, 'Golden Bandit runs away');
    ok(r.goldenEscapes, 'Golden Bandit escapes with no loot if not caught');
    ok(r.jackpot, 'Golden Bandit drops a jackpot');
    ok(r.attacks.eb > 0 && r.attacks.hz > 0 && r.attacks.dive && r.attacks.aim && r.attacks.hits > 0, 'bandits shoot, Dynamite Dan lobs, vultures dive (all telegraphed)', JSON.stringify(r.attacks));
    const B1 = r.bossesOk.bart, B2 = r.bossesOk.undertaker, B3 = r.bossesOk.ironhorse;
    ok(/burst/.test(B1.states) && /ring/.test(B1.states) && B1.maxEb >= 14, 'Black Bart: bullet rings + aimed bursts', JSON.stringify(B1));
    ok(/cast/.test(B2.states) && B2.adds >= 2, 'The Undertaker: summons adds', JSON.stringify(B2));
    ok(/warn/.test(B3.states) && /charge/.test(B3.states) && /rest/.test(B3.states) && B3.maxHz >= 3 && !B3.targetableAway, 'Iron Horse: telegraphed charges + dynamite trail', JSON.stringify(B3));
    ok([B1, B2, B3].every((b) => b.phase === 'clear' && b.slow && /BOUNTY COMPLETE/.test(b.banner)), 'every boss: kill -> slow-mo + BOUNTY COMPLETE');
    ok(r.songs === 'boss,canyon,desert,ghost,mine,saloon,title', 'music: title, 4 biomes, saloon, boss loops', r.songs);
    ok(errs.length === 0, 'no console errors', errs.join('\n'));
    await ctx.close();
  }

  console.log('\nPerformance');
  {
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
      const E = await import('/js/data/enemies.js');
      const out = {};
      for (const B of [1, 5]) for (const idx of [0, 1, 3]) {
        let maxOn = 0, early = 0, kills = 0;
        for (let seed = 1; seed <= 2; seed++) {
          const r = new Stage({ bounty: B, index: idx, def: E.STAGES[idx], build: newBuild(), settings: window.__dd.save.settings, seed, biome: E.biomeFor(B), boss: E.bossFor(B) });
          r.resize(426, 197, { l: 0, r: 0, t: 0, b: 0 });
          const ax = { x: 0, y: 0 }; let t = 0;
          r.input = { axis: () => ax, takeDash: () => false, joy: {}, lastKeyboard: 0 };
          r.cheatGod = true;
          while (!r.ended && t < 60) {
            ax.x = Math.cos(t * 0.8); ax.y = Math.sin(t * 0.8);
            r.update(1 / 60); t += 1 / 60;
            if (r.pendingLevels) r.pendingLevels = 0;
            let on = 0; for (let i = 0; i < r.enemies.n; i++) { const e = r.enemies.items[i]; const sx = e.x - r.cam.x, sy = e.y - r.cam.y; if (e.hp > 0 && sx > -8 && sx < 434 && sy > -8 && sy < 205) on++; }
            maxOn = Math.max(maxOn, on); if (r.def.time - r.timeLeft < 10) early = Math.max(early, on);
          }
          kills += r.stageKills;
        }
        out[`B${B}S${idx + 1}`] = { maxOn, early, kills: kills / 2 };
      }
      return out;
    });
    ok(dens.B1S1.maxOn <= 16, 'Stage 1: never more than ~15 enemies on screen', JSON.stringify(dens.B1S1));
    ok(dens.B1S1.early >= 2, 'Stage 1: action from the first seconds', String(dens.B1S1.early));
    ok(dens.B1S1.kills >= 25, 'Stage 1: plenty to shoot (25+ kills)', String(dens.B1S1.kills));
    ok(Object.values(dens).every((d) => d.maxOn <= 21) && dens.B1S2.kills >= 25 && dens.B1S4.kills >= 20, 'all fight stages (Bounty 1 + 5): crowd stays readable (<= 21 on screen), plenty to shoot', JSON.stringify(dens));
    ok(dens.B5S1.kills >= 12, 'Bounty 5 stage 1 is still winnable with a fresh build', String(dens.B5S1.kills));
    await ctx.close();
  }
  /* ---------------- portrait ---------------- */
  console.log('\nPortrait');
  {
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
  {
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
    ok(errs.length === 0, 'no errors', errs.join('\n'));
    await ctx.close();
  }
  /* ---------------- gallery ---------------- */
  console.log('\nGallery');
  {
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
  {
    const ctx = await browser.newContext(IPHONE);
    await ctx.addInitScript(SEED);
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
    await page.click('#btn-play'); await page.waitForFunction(() => window.__dd.run, null, { timeout: 6000 }).catch(() => {}); await page.waitForTimeout(1200);
    ok(await page.evaluate(() => window.__dd.state.inRun && window.__dd.debug().phase === 'play'), 'a run plays offline');
    await page.goto(BASE + 'gallery.html');
    const g = await page.waitForFunction(() => window.__gallery, null, { timeout: 5000 }).then(() => true).catch(() => false);
    ok(g, 'gallery loads offline');
    await ctx.close();
  }

  srv.srv.close();

  /* ---------------- update flow ---------------- */
  console.log('\nUpdate flow');
  {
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
