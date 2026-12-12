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
    ok(r.mig.schema === 8 && r.mig.sfx === 0.1 && r.mig.music === 0.6 && r.mig.created === 5, 'migrate fills defaults, keeps data', JSON.stringify(r.mig));
    ok(r.joyMig.joyMode === 'fixed' && r.joyMig.sfx === 0.4, 'schema 3: existing saves switch to the fixed stick, keep other settings');
    ok(r.newer === 'threw', 'migrate rejects newer schema');
    ok(r.p4mig.gun === 'revolver' && r.p4mig.rar === 0 && r.p4mig.bag === 0 && r.p4mig.cap === 30 && r.p4mig.codex === 0 && r.p4mig.gold === 12 && r.p4mig.bounty === 1, 'schema 5: adds gear (Common Revolver equipped, empty 30-slot bag) + Codex; schema 8 restarts the map at stop 1', JSON.stringify(r.p4mig));
    ok(r.badGear.gun === 'revolver' && r.badGear.hat === null && r.badGear.bag === 1 && r.badGear.ids && r.badGear.codex === 'object', 'broken gear in a save gets repaired, not crashed on', JSON.stringify(r.badGear));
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
    // jump to the last fight and win the bounty
    ok(await page.evaluate(() => window.__dd.bounty.stages.map((x) => x.kind).join() === 'fight,fight,saloon,fight'), 'stop 1: fight, fight, saloon, fight');
    await page.evaluate(() => window.__dd.cheat({ stage: 3 }));
    await page.waitForFunction(() => window.__dd.run && window.__dd.bounty.index === 3, null, { timeout: 5000 });
    ok(await page.evaluate(() => /STAGE 4\/4/.test(window.__dd.run.o.hudLabel || `STOP ${window.__dd.run.lvl} · STAGE ${window.__dd.run.o.index + 1}/${window.__dd.run.stageCount}`)), 'HUD: STOP 1 · STAGE 4/4');
    await page.evaluate(() => { window.__dd.cheat({ god: true }); window.__dd.cheat({ time: 0.3 }); });
    ok(await pickThrough(() => !!document.getElementById('results'), 8000), 'results after the last fight');
    await page.waitForTimeout(1200);
    const r2 = await page.evaluate(() => ({ title: document.querySelector('#results .px-title').textContent, gold: window.__dd.save.currency.gold, shown: document.getElementById('res-gold').textContent, last: window.__dd.last, save: window.__dd.save }));
    ok(r2.title === 'BOUNTY COMPLETE!', 'results: BOUNTY COMPLETE!');
    ok(r2.last.reward === 70 && r2.last.goldBanked === r2.last.gold + 70, 'win banks 100% + the bounty reward', JSON.stringify({ g: r2.last.gold, b: r2.last.goldBanked }));
    const rankGold = r2.last.rank.rankUps.reduce((a, x) => a + x.gold, 0);
    ok(r2.gold === r1.save.currency.gold + r2.last.goldBanked + rankGold, 'bank total updated (+ rank-up gold)', `${r1.save.currency.gold} + ${r2.last.goldBanked} + ${rankGold} = ${r2.gold}`);
    ok(r2.last.rank.gained > 0 && r2.save.currency.nuggets === r2.last.nuggets + r2.last.rank.rankUps.reduce((a, x) => a + x.nuggets, 0), 'win: Sheriff Rank XP (+ nuggets from any rank up)', JSON.stringify({ n: r2.last.nuggets, rank: r2.save.profile, nug: r2.save.currency.nuggets }));
    ok(await page.evaluate(() => !!document.querySelector('#results .rank-row') && /STOP 2 UNLOCKED/.test(document.getElementById('res-near').textContent)), 'results: Sheriff Rank bar + STOP 2 UNLOCKED');
    ok(r2.shown === '$' + r2.last.goldBanked, 'gold count-up lands on banked value', r2.shown);
    ok(r2.save.progress.bounty === 2 && r2.save.records.bountiesWon === 1 && r2.save.records.bestBounty === 1 && r2.save.run === null, 'stop 2 unlocks after the win', JSON.stringify(r2.save.progress));
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '15-results-win.png') });
    // death -> Second Wind (10 nuggets) -> death again (20, can't afford) -> GUNNED DOWN
    ok(await page.evaluate(() => document.getElementById('res-again').textContent === 'NEXT STOP' && document.getElementById('res-menu').textContent === 'TOWN'), 'win: NEXT STOP + TOWN buttons');
    await page.click('#res-again');
    await page.waitForFunction(() => window.__dd.hub && window.__dd.hub.card === 2, null, { timeout: 12000 });
    ok(await page.evaluate(() => window.__dd.save.progress.at === 2 && !!document.getElementById('btn-ride')), 'NEXT STOP: the map rides to stop 2 and shows its card');
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '15d-map-next.png') });
    await page.click('#btn-ride');
    await page.waitForFunction(() => window.__dd.run, null, { timeout: 5000 });
    ok(await page.evaluate(() => window.__dd.bounty.B === 2 && window.__dd.bounty.biome === 'desert' && !window.__dd.bounty.replay), 'stop 2: still Sundown Desert');
    await page.waitForTimeout(1500);
    await page.evaluate(() => { window.__dd.save.currency.nuggets = 30; window.__dd.cheat({ kill: true }); });
    await page.waitForTimeout(800);
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '16-death.png') });
    await page.waitForSelector('#revive', { timeout: 5000 });
    const rv = await page.evaluate(() => ({ txt: document.getElementById('revive').textContent, paused: window.__dd.debug().phase }));
    ok(/SECOND WIND/.test(rv.txt) && /REVIVE · 10/.test(rv.txt) && /LEFT ON THE CLOCK|FROM CLEARING|LEVEL UP/.test(rv.txt), 'Second Wind prompt (10 nuggets) with near-miss info', rv.txt.slice(0, 120));
    const nug0 = await page.evaluate(() => window.__dd.save.currency.nuggets);
    await page.waitForTimeout(1200);
    const cnt = await page.textContent('#revive-count');
    ok(Number(cnt) <= 4 && Number(cnt) >= 2, '5-second countdown ticks', cnt);
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '16b-revive.png') });
    await page.click('#revive-yes'); await page.waitForTimeout(300);
    const rv2 = await page.evaluate(() => window.__dd.debug());
    ok(rv2.phase === 'play' && rv2.hp === Math.round(rv2.maxHp * 0.5) && rv2.revives === 1, 'revive: back up with half HP', JSON.stringify({ p: rv2.phase, hp: rv2.hp }));
    ok(await page.evaluate((n) => window.__dd.save.currency.nuggets === n - 10, nug0), 'revive spends 10 nuggets');
    await page.waitForTimeout(500);
    await page.evaluate(() => { window.__dd.save.currency.nuggets = 5; });
    await page.evaluate(() => window.__dd.cheat({ kill: true }));
    await page.waitForSelector('#revive', { timeout: 8000 });
    const rv3 = await page.evaluate(() => ({ txt: document.getElementById('revive-yes').textContent, dis: document.getElementById('revive-yes').disabled }));
    ok(rv3.txt.includes('REVIVE · 20') && rv3.dis, "second revive costs 20 (doubles); disabled when you can't afford it", JSON.stringify(rv3));
    await page.click('#revive-no');
    await page.waitForSelector('#results', { timeout: 8000 });
    const r3 = await page.evaluate(() => ({ title: document.querySelector('#results .px-title').textContent, near: document.querySelector('.nearmiss').textContent, runs: window.__dd.save.records.totalRuns }));
    ok(r3.title === 'GUNNED DOWN', 'death -> GUNNED DOWN');
    ok(/LEFT ON THE CLOCK|FROM CLEARING|LEVEL UP/.test(r3.near), 'near-miss line shown', r3.near);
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
    // close the app mid-run -> CONTINUE restarts that stage with the build from its start
    await page.click('#btn-play'); await page.click('#btn-ride');
    await page.waitForFunction(() => window.__dd.run, null, { timeout: 5000 });
    await page.evaluate(() => window.__dd.cheat({ stage: 1 }));
    await page.waitForFunction(() => window.__dd.run && window.__dd.bounty.index === 1, null, { timeout: 5000 });
    const snapGold = await page.evaluate(() => window.__dd.save.run.build.gold);
    await page.evaluate(() => { window.__dd.run.b.gold += 500; });
    await page.reload(); await page.waitForTimeout(800);
    const play0 = await page.evaluate(() => document.getElementById('btn-play').textContent);
    await page.click('#btn-play'); await page.waitForTimeout(300);
    const cont = await page.evaluate(() => ({ play: document.getElementById('btn-ride').textContent, info: document.getElementById('run-info').textContent, inRun: window.__dd.state.inRun }));
    ok(!cont.inRun && play0 === 'CONTINUE' && cont.play === 'CONTINUE' && /STOP 2 .*STAGE 2/.test(cont.info), 'closed mid-run: title + map card offer CONTINUE (stop + stage)', JSON.stringify(cont));
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '18b-hub-continue.png') });
    await page.click('#btn-ride'); await page.waitForTimeout(400);
    const res = await page.evaluate(() => ({ mode: window.__dd.bounty.mode, idx: window.__dd.bounty.index, B: window.__dd.bounty.B, gold: window.__dd.bounty.build.gold, resumed: window.__dd.bounty.resumed }));
    ok(res.resumed && res.mode === 'trail' && res.idx === 1 && res.B === 2 && res.gold === snapGold, 'CONTINUE restarts the stage with the saved build (mid-stage gold not kept)', JSON.stringify(res));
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
    await page.evaluate(() => { const s = window.__dd.save; s.currency.gold = 321; s.currency.nuggets = 7; s.profile.rank = 4; s.records.bestBounty = 6; window.__dd.Save.save(s); });
    await page.tap('#btn-save'); await page.waitForSelector('#savedata');
    ok(/321/.test(await page.textContent('#savedata')), 'save data shows current summary');
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '06-save-data.png') });
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }), page.click('#btn-export')]);
    const fname = dl.suggestedFilename();
    const today = await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
    ok(fname === `deadeye-save-${today}.json`, 'export file named deadeye-save-YYYY-MM-DD.json (local date)', fname);
    const exp = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    ok(exp.app === 'deadeye-drifter-save' && exp.data.currency.gold === 321 && exp.schema === 8 && exp.exportedAt, 'export contains the save + metadata');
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
    // full round trip: the file exported earlier brings everything back after the reset
    const tmpf2 = path.join(os.tmpdir(), 'dd-roundtrip-' + Date.now() + '.json');
    fs.writeFileSync(tmpf2, JSON.stringify(exp));
    await page.setInputFiles('#import-file', tmpf2); await page.waitForSelector('#import-confirm'); await page.click('#import-confirm-yes'); await page.waitForTimeout(200);
    fs.rmSync(tmpf2);
    const rt = await page.evaluate((exp) => {
      const s = window.__dd.save, keys = ['currency', 'profile', 'records', 'progress', 'gear', 'codex', 'upgrades', 'legend', 'tutorial', 'streak', 'pass', 'quests', 'achievements'];
      const diff = keys.filter((k) => JSON.stringify(s[k]) !== JSON.stringify(exp.data[k]));
      return { diff, gold: s.currency.gold, rank: s.profile.rank, best: s.records.bestBounty, stored: JSON.parse(localStorage.getItem('deadeye.save')).currency.gold };
    }, exp);
    ok(rt.diff.length === 0 && rt.gold === 321 && rt.rank === 4 && rt.best === 6 && rt.stored === 321, 'export -> reset -> import round trip restores the whole save', JSON.stringify(rt));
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
      const MAP = await import('/js/data/map.js'); const F = await import('/js/data/foes.js'); const BAL = await import('/js/data/balance.js');
      const kinds = (n) => MAP.stagesFor(n).map((x) => x.kind).join(',');
      o.kinds = { b1: kinds(1), b5: kinds(5), boss: kinds(6), n: MAP.STOP_COUNT };
      o.times = [...new Set([1, 5, 6, 36].flatMap((n) => MAP.stagesFor(n).filter((x) => x.time).map((x) => x.time)))].join(',');
      o.elite2 = !!MAP.stagesFor(5)[3].eliteEvery && ![1, 2, 3, 4].some((n) => MAP.stagesFor(n).some((x) => x.eliteEvery));
      o.tiers = [1, 2, 3, 6].map((n) => MAP.stagesFor(n)[0].tiers.join('+')).join(' | ');
      o.s1 = F.levelScale(1);
      let mono = true; for (let n = 1; n < 36; n++) if (!(F.levelScale(n + 1).hp > F.levelScale(n).hp)) mono = false;
      o.mono = mono;
      o.reward = [MAP.stopReward(1), MAP.stopReward(5), MAP.stopReward(6), MAP.stopNuggets(5), MAP.stopNuggets(6)];
      o.biomes = [1, 6, 7, 13, 19, 25, 31, 36].map((n) => F.stopInfo(n).area.id).join(',');
      o.bosses = [1, 2, 3, 4, 5, 6].map((k) => F.stopInfo(k * 6)).map((x) => x.boss && x.area.boss).join(',');
      { const L = await import('/js/data/loot.js'); const share = (theme) => { const r = rng(11); let n = 0; for (let i = 0; i < 3000; i++) { const it = L.makeItem(r, { slot: 'gun', ilvl: 10, theme, unique: false }); if (MAP.AREA_LOOT.mine.gun.includes(it.base)) n++; } return n / 3000; };
        o.theme = { mine: share('mine'), none: share(undefined), ilvl: L.makeItem(rng(2), { ilvl: 17, theme: 'mine' }).ilvl }; }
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
      const mk = (B, idx, boss) => { const info = F.stopInfo(B), st = MAP.stagesFor(B); const s = new Stage({ bounty: B, lvl: B, area: info.area, stages: st.length, index: idx, def: st[idx], build: newBuild(), settings: window.__dd.save.settings, seed: 7, biome: info.area.ground, boss }); s.resize(426, 197, { l: 0, r: 0, t: 0, b: 0 }); s.input = { axis: () => ({ x: 0, y: 0 }), takeDash: () => false, joy: {}, lastKeyboard: 0 }; s.cheatGod = true; return s; };
      const run = (s, sec) => { for (let i = 0; i < sec * 60 && !s.ended; i++) { s.update(1 / 60); s.pendingLevels = 0; } };
      const s2 = mk(5, 3);
      run(s2, 24);
      o.midElite = s2.enemies.items.slice(0, s2.enemies.n).some((e) => e.elite) || s2.b.elites > 0;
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
      const s3 = mk(3, 3);
      run(s3, 1.5);
      s3.enemies.clear();
      for (const t of ['bandit', 'bandit', 'dan', 'dan', 'vulture', 'vulture']) { const e = s3.spawn(t, Math.random() * 6.28); e.x = s3.p.x + (Math.random() - 0.5) * 200; e.y = s3.p.y + (Math.random() - 0.5) * 120; e.spawnT = 1; if (t === 'vulture') e.hp = e.maxHp = 1e6; } // vultures must live long enough to dive
      s3.spawnT = 99; s3.def = { ...s3.def, interval: [99, 99], eliteEvery: 0 };
      let eb = 0, hz = 0, dive = false, aim = false, hits = 0; const hp0 = s3.hurtPlayer.bind(s3); s3.hurtPlayer = (...a) => { hits++; hp0(...a); };
      s3.cheatGod = false; s3.b.hp = 1e9; s3.p.inv = 0;
      for (let i = 0; i < 60 * 8; i++) { s3.p.rollT = 0; s3.update(1 / 60); s3.b.hp = 1e9; eb = Math.max(eb, s3.ebullets.n); hz = Math.max(hz, s3.hazards.n); for (let k = 0; k < s3.enemies.n; k++) { const e = s3.enemies.items[k]; if (e.st === 'dive') dive = true; if (e.st === 'aim') aim = true; } }
      o.attacks = { eb, hz, dive, aim, hits };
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
    ok(r.kinds.n === 36 && r.kinds.b1 === 'fight,fight,saloon,fight' && r.kinds.b5 === 'fight,fight,saloon,fight' && r.kinds.boss === 'fight,saloon,boss', '36 stops: bounty = fight, fight, saloon, fight; boss stop = fight, saloon, boss', JSON.stringify(r.kinds));
    ok(r.times === '45' && r.elite2, 'every fight is 45s; elites only in bounty 5\'s last fight', r.times);
    ok(r.tiers === 'normal | normal+quick | normal+quick+slow | normal+quick+slow', 'enemy tiers: bounty 1 normal, 2 adds quick, 3+ all three', r.tiers);
    ok(r.s1.hp === 1 && r.s1.dmg === 1 && r.mono, 'level scaling: stop 1 base, keeps rising');
    ok(r.reward.join() === '70,190,440,0,7', 'stop reward grows; boss stops pay double + nuggets', r.reward.join(','));
    ok(r.biomes === 'desert,desert,canyon,creek,mine,bayou,badlands,badlands', '6 areas of 6 stops', r.biomes);
    ok(r.bosses === 'bart,kate,undertaker,ironhorse,mossback,jack', 'a boss closes each area', r.bosses);
    ok(r.theme.mine > r.theme.none * 1.5 && r.theme.ilvl === 17, 'loot is themed to the area (its bases 3x as likely) and drops at the stop level', JSON.stringify(r.theme));
    ok(r.heal.ok && r.afterHeal.hp === 70 && r.afterHeal.gold === r.afterHeal.g0 - r.afterHeal.price && !r.healAgain, 'saloon: heal 30% for gold, once', JSON.stringify(r.afterHeal));
    ok(r.perkBuy && !r.perkTwice, 'saloon: buy a perk card (once)');
    ok(r.rerollDoubles, 'saloon: reroll price doubles');
    ok(!r.poor.ok && r.poorGold === 1, "saloon: can't buy what you can't afford");
    ok(r.bag === 'dud,gold,perk,whiskey', 'mystery bag: gold / perk / whiskey / dud', r.bag);
    ok(r.left, 'RIDE ON leaves the saloon');
    ok(r.midElite, "bounty 5's last fight sends elites");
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
      const pv = G.scrapBelow.length && G.scrapBelowPreview(fs, 2), sb = G.scrapBelow(fs, 2);
      o.scrapBelow = { n: sb.n, pv: pv.n, left: fs.gear.bag.map((x) => x.uniq || x.rarity).join(','), gold: sb.gold === pv.gold };
      // bank a run: loot in, codex, overflow auto-scraps the worst (never a Unique)
      fs.gear.bag = []; for (let i = 0; i < 29; i++) fs.gear.bag.push(L.makeItem(rng(30 + i), { rarity: 1 + (i % 3) }));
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
        const all = G.scrapBelow(f, 3).n === 1 && f.gear.bag.length === 1 && f.gear.bag[0] === c0;
        for (let i = 0; i < 29; i++) f.gear.bag.push(L.makeItem(rng(300 + i), { rarity: 2, unique: false }));
        G.bankRun(f, null, [L.makeItem(rng(400), { rarity: 3, unique: false })]);
        const over = f.gear.bag.includes(c0) && f.gear.bag.length === 30;
        const eqFav = G.toggleFav(f, 'starter') && f.gear.equipped.gun.fav === true;
        const off = G.toggleFav(f, c0.id) === false && G.scrap(f, c0.id) > 0;
        const kept = G.sanitizeGear(JSON.parse(JSON.stringify({ ...f.gear, bag: [{ ...f.gear.bag[0], fav: true }] }))).bag[0].fav === true;
        o.fav = { on, single, all, over, eqFav, off, kept }; }
      // ---- in a stage ----
      const mk = (B, idx, gear, extra = {}) => { const s = new Stage({ bounty: B, index: idx, def: E.STAGES[idx], build: newBuild(gear), settings: window.__dd.save.settings, seed: 7, biome: E.biomeFor(B), ...extra }); s.resize(426, 197, { l: 0, r: 0, t: 0, b: 0 }); s.input = { axis: () => ({ x: 0, y: 0 }), takeDash: () => false, joy: {}, lastKeyboard: 0 }; s.cheatGod = true; s.spawnT = 99; s.def = { ...s.def, interval: [99, 99], eliteEvery: 0, eliteAt: 0 }; s.enemies.clear(); return s; };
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
      { const s = mk(2, 1, L.emptyGear()); const e = s.spawn('snake', 0, { elite: true }); e.announced = true; s.damageEnemy(e, 1e9, false, 1, 0, 0); o.eliteDrop = s.drops.map((d) => d.it.rarity); o.ilvl = s.drops[0] && s.drops[0].it.ilvl; }
      { const s = mk(1, 1, L.emptyGear()); const g = s.spawn('golden', 0); s.damageEnemy(g, 1e9, false, 1, 0, 0); o.goldenDrop = s.drops.map((d) => d.it.rarity); }
      // in-run luck counts half for gear: stage drops at luck 8 roll like makeItem at luck 4
      { const s = mk(1, 1, L.emptyGear()); s.S.luck = 8; const N = 4000, rare = (f) => { let n = 0; for (let i = 0; i < N; i++) if (f() >= 2) n++; return n / N; }; const st = rare(() => { s.dropItem(0, 0); return s.drops.pop().it.rarity; }); const l4 = rare(() => L.makeItem(Math.random, { luck: 4 }).rarity), l8 = rare(() => L.makeItem(Math.random, { luck: 8 }).rarity); o.gearLuck = { st, l4, l8, half: L.DROPS.luck, floors: [L.DROPS.bossFloor, L.DROPS.goldenFloor, L.DROPS.eliteFloor].join() }; }
      for (const [B, key] of [[6, 'bossDrop']]) { const s = mk(B, 4, L.emptyGear(), { boss: 'bart' }); s.boss.hp = 1; s.damageEnemy(s.boss, 10, false, 1, 0, 0); o[key] = s.drops.map((d) => d.it.rarity); }
      const normalRate = (boost) => { const s = mk(1, 0, L.emptyGear(), { lootBoost: boost }); let n = 0; for (let i = 0; i < 3000; i++) { const e = s.spawn('snake', 0); s.damageEnemy(e, 1e9, false, 1, 0, 0); n += s.drops.length; s.drops.length = 0; s.enemies.clear(); s.pickups.clear(); s.parts && s.parts.clear && s.parts.clear(); } return n; };
      o.normal = [normalRate(false), normalRate(true)];
      // pick up: walk over it, it goes in the run's loot
      { const s = mk(1, 0, L.emptyGear()); s.dropItem(s.p.x + 30, s.p.y); run(s, 2); o.pick = { loot: s.b.loot.length, left: s.drops.length, msg: !!s.lootMsg }; s.dropItem(s.p.x + 300, s.p.y + 100); s.collectAllDrops(); o.collectAll = s.b.loot.length === 2 && s.drops.length === 0; }
      return o;
    });
    const pct = r.dist.map((x) => (x * 100).toFixed(1));
    ok(r.dist[0] > 0.55 && r.dist[0] < 0.65 && r.dist[5] < 0.004 && r.dist[1] > r.dist[2] && r.dist[2] > r.dist[3] && r.dist[3] > r.dist[4], 'item rarity odds: 6 tiers, ~60% common, mythic very rare', pct.join('/'));
    ok(r.slots === 'boots,charm,duster,gun,hat' && r.gunTypes, 'all 5 slots + 5 gun types drop', r.slots);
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
    ok(r.scrapBelow.n === 2 && r.scrapBelow.pv === 2 && r.scrapBelow.left === '2,peacemaker' && r.scrapBelow.gold, 'scrap all below Rare keeps Rare+ and Uniques', JSON.stringify(r.scrapBelow));
    ok(r.bank.added === 3 && r.bank.len === 30 && r.bank.over === 2 && r.bank.gold && r.bank.kept, 'bank a run: full bag auto-scraps the worst, never a Unique', JSON.stringify(r.bank));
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
    ok(r.eliteDrop.length === 1 && r.eliteDrop[0] >= 0 && r.ilvl === 2, 'announced elite: guaranteed drop (any rarity) at item level = bounty', JSON.stringify(r.eliteDrop));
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
    ok(h.bar === 'wm-town,wm-quests,wm-pass', 'map bar: Town, Quests, Pass', h.bar);
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '40-hub-map.png') });
    await page.click('#wm-quests'); await page.waitForSelector('#hub-panel');
    ok((await page.textContent('#hub-codex')) === 'CODEX 0/10', 'Quests panel: Codex starts at 0/10');
    await page.click('#panel-close'); await page.waitForTimeout(150);
    // put gear in the bag
    const ids = await page.evaluate(() => {
      const hat = window.__dd.give({ slot: 'hat', rarity: 2, base: 'stetson' })[0];
      const gun = window.__dd.give({ slot: 'gun', base: 'scattergun', rarity: 3, unique: false })[0];
      const dm = window.__dd.give({ unique: 'deadmans' })[0];
      const junk = window.__dd.give({ rarity: 0, unique: false }, 3).map((x) => x.id);
      return { hat: hat.id, gun: gun.id, dm: dm.id, junk };
    });
    const dotTown = await page.evaluate(() => !!document.querySelector('#wm-town .tab-dot'));
    await page.evaluate(() => window.__dd.openPanel('gear')); await page.waitForTimeout(200);
    const g1 = await page.evaluate((dt) => ({ count: document.getElementById('bag-count').textContent, eqGun: !!document.querySelector('#eq-gun .item-icon'), dot: dt, fit: document.querySelector('.hub-content').scrollHeight <= document.querySelector('.hub-content').clientHeight + 2 }), dotTown);
    ok(g1.count === 'SADDLEBAG 6/30' && g1.eqGun && g1.dot, 'Gear panel: paper doll + saddlebag (new-item dot on TOWN)', JSON.stringify(g1));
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
    const gold0 = await page.evaluate(() => window.__dd.save.currency.gold);
    await page.click('#scrap-below-1'); await page.click('#scrapall-confirm-yes'); await page.waitForTimeout(200);
    const sc = await page.evaluate(() => ({ bag: window.__dd.save.gear.bag.map((x) => x.id), gold: window.__dd.save.currency.gold }));
    ok(sc.bag.length === 1 && sc.bag[0] === ids.junk[0] && sc.gold === gold0 + 12, 'scrap all below Uncommon (with confirm) skips the favorite', JSON.stringify(sc));
    // codex
    await page.click('#panel-close'); await page.click('#wm-quests'); await page.click('#hub-codex'); await page.waitForTimeout(200);
    const cx = await page.evaluate(() => ({ found: [...document.querySelectorAll('.codex-card.found')].map((c) => c.id).join(','), n: document.querySelectorAll('.codex-card').length, hidden: document.querySelector('#codex-ghost .cx-name').textContent }));
    ok(cx.n === 10 && cx.found === 'codex-deadmans' && cx.hidden === '???', 'Codex: found Uniques shown, the rest are silhouettes', JSON.stringify(cx));
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '43-codex.png') });
    await page.click('#codex-back'); await page.click('#panel-close'); await page.waitForTimeout(150);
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
    // saloon: saddlebag swap
    await page.evaluate(() => window.__dd.cheat({ stage: 2 })); await page.waitForSelector('#saloon', { timeout: 6000 });
    await page.click('#sal-bag'); await page.waitForSelector('#saddlebag');
    const sb = await page.evaluate(() => ({ tiles: document.querySelectorAll('#saddlebag .item-tile').length, boots: window.__dd.bounty.build.loot.findIndex((x) => x.slot === 'boots' && x.rarity === 3) }));
    ok(sb.tiles === 2, 'Saloon: SADDLEBAG shows this run\'s finds', JSON.stringify(sb));
    await page.click('#bag-' + sb.boots); await page.click('#bag-equip'); await page.waitForTimeout(150);
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '45-saddlebag.png') });
    const sw = await page.evaluate(() => ({ boots: window.__dd.bounty.build.gear.boots && window.__dd.bounty.build.gear.boots.rarity, loot: window.__dd.bounty.build.loot.length }));
    ok(sw.boots === 3 && sw.loot === 1, 'Saloon: equip from the saddlebag mid-run', JSON.stringify(sw));
    await page.click('#bag-close'); await page.evaluate(() => window.__dd.saloonGo('door')); await page.click('#sal-ride'); await page.waitForTimeout(400);
    // Dead Man's Hand: first death is free and silent
    await page.evaluate(() => window.__dd.cheat({ stage: 3 })); await page.waitForTimeout(400);
    await page.evaluate(() => window.__dd.cheat({ skip: true })); await page.waitForTimeout(1200);
    await page.evaluate(() => window.__dd.cheat({ kill: true }));
    await page.waitForFunction(() => window.__dd.bounty.deadmansUsed || document.getElementById('revive'), null, { timeout: 8000 }).catch(() => {}); await page.waitForTimeout(300);
    const dm = await page.evaluate(() => ({ revive: !!document.getElementById('revive'), used: window.__dd.bounty.deadmansUsed, phase: window.__dd.debug().phase, hp: window.__dd.run.b.hp }));
    ok(!dm.revive && dm.used && dm.phase === 'play' && dm.hp > 0, "Dead Man's Hand: cheat death once", JSON.stringify(dm));
    await page.evaluate(() => window.__dd.cheat({ kill: true })); await page.waitForSelector('#revive', { timeout: 6000 });
    ok(true, "second death: normal revive offer");
    await page.click('#revive-no'); await page.waitForSelector('#results', { timeout: 8000 });
    await page.waitForTimeout(400);
    const rs = await page.evaluate(() => ({ slots: document.querySelectorAll('#res-loot .loot-slot').length, hidden: document.querySelectorAll('#res-loot .loot-slot.hidden').length }));
    await page.waitForTimeout(2500);
    const rs2 = await page.evaluate(() => ({ shown: document.querySelectorAll('#res-loot .loot-slot.shown').length, bag: window.__dd.save.gear.bag.length, boots: window.__dd.save.gear.equipped.boots && window.__dd.save.gear.equipped.boots.rarity }));
    ok(rs.slots === 1 && rs2.shown === 1, 'results: loot revealed one by one', JSON.stringify([rs, rs2]));
    ok(rs2.bag === 2 && rs2.boots === 3, 'death keeps the loot; swapped gear stays on', JSON.stringify(rs2));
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
      const fresh = (extra = {}) => { const s = S.migrate({ schema: 5, ...extra }); s.saloon.last = T; if (extra.progress) s.progress = { ...s.progress, ...extra.progress }; return s; };
      // ---- upgrades ----
      const g = D.UPGRADE_BY_ID.grit;
      o.expo = [0, 1, 5, 10].every((l) => Math.abs(D.upgradeCost(g, l + 1) / D.upgradeCost(g, l) - g.growth) < 0.02) && D.upgradeCost(g, 0) === g.base;
      o.nUp = D.UPGRADES.length;
      const s1 = fresh({ currency: { gold: 1000, nuggets: 0 } });
      const b1 = E.buyUpgrade(s1, 'grit'), b2 = E.buyUpgrade(s1, 'grit');
      o.buy = b1.ok && b2.ok && s1.currency.gold === 1000 - D.upgradeCost(g, 0) - D.upgradeCost(g, 1) && s1.upgrades.grit === 2;
      s1.currency.gold = 5; o.poor = E.buyUpgrade(s1, 'grit').why === 'gold' && s1.upgrades.grit === 2;
      s1.upgrades.fasthorse = D.UPGRADE_BY_ID.fasthorse.max; s1.currency.gold = 1e9; o.maxed = E.buyUpgrade(s1, 'fasthorse').why === 'maxed';
      s1.upgrades.steady = 4;
      const st = P.computeStats([], s1.gear.equipped, E.metaStats(s1)), st0 = P.computeStats([], s1.gear.equipped);
      o.metaHp = st.maxHp - st0.maxHp; o.metaDmg = Math.round((st.dmgMult - st0.dmgMult) * 100) / 100;
      E.buyUpgrade(s1, 'saddlebag'); o.cap = s1.gear.cap;
      o.noHorses = !('horses' in s1) && !D.UPGRADE_BY_ID.stable && !E.maxHorses;
      // ---- saloon ----
      const s3 = fresh({ records: { bestBounty: 1 } });
      const rate1 = E.saloonRate(s3); s3.records.bestBounty = 6; const rate6 = E.saloonRate(s3);
      o.rate = [rate1, rate6];
      o.hour = Math.round(E.saloonAccrued(s3, T + 3600000));
      o.capped = Math.round(E.saloonAccrued(s3, T + 5 * 86400000)) === E.saloonCap(s3);
      o.backClock = E.saloonAccrued(s3, T - 3600000) >= 0;
      s3.saloon.last = T; s3.saloon.pending = 0; s3.currency.gold = 0;
      const got = E.collectSaloon(s3, T + 2 * 3600000);
      o.collect = got === Math.floor(rate6 * 2) && s3.currency.gold === got && E.saloonAccrued(s3, T + 2 * 3600000) < 1;
      // buying Bartender doesn't pay the new rate for time already passed
      s3.currency.gold = 1e6; const before = E.saloonAccrued(s3, T + 3 * 3600000);
      E.buyUpgrade(s3, 'bartender', T + 3 * 3600000);
      o.noRetro = Math.abs(E.saloonAccrued(s3, T + 3 * 3600000) - before) < 1e-6 && E.saloonRate(s3) > rate6;
      E.buyUpgrade(s3, 'vault', T + 3 * 3600000); o.vault = E.saloonCapHours(s3) === 5;
      // ---- rank ----
      o.rankCurve = [1, 2, 5, 10].map(D.rankXpNeeded);
      const s4 = fresh();
      const ru = E.addRankXp(s4, D.rankXpNeeded(1) + D.rankXpNeeded(2) + D.rankXpNeeded(3) + D.rankXpNeeded(4) + 5);
      o.rankUps = { n: ru.rankUps.length, rank: s4.profile.rank, xp: s4.profile.rankXp, gold: s4.currency.gold, nug: s4.currency.nuggets, big: ru.rankUps[3].big };
      o.runXp = [D.runRankXp({ outcome: 'win', stage: 4, stages: 4, kills: 60, bounty: 1 }), D.runRankXp({ outcome: 'dead', stage: 2, kills: 30, bounty: 1 })];
      // ---- nuggets + revive ----
      o.revive = [0, 1, 2].map(D.reviveCost);
      // ---- legend ----
      const s5 = fresh({ currency: { gold: 9999, nuggets: 77 }, progress: { bounty: 36 } });
      s5.upgrades = { grit: 5, steady: 3, saddlebag: 2 }; s5.gear.cap = E.bagCap(s5); s5.profile.rank = 6;
      s5.gear.bag.push(L.makeItem(rng(3), { rarity: 4, ilvl: 30 })); s5.gear.equipped.hat = L.makeItem(rng(4), { slot: 'hat', rarity: 3, ilvl: 30 });
      o.legLocked = !E.canRideIntoLegend(s5) && !E.rideIntoLegend(s5, T).ok;
      s5.progress.won = true; s5.run = { v: 3 }; o.legRunBlocks = !E.canRideIntoLegend(s5); s5.run = null;
      o.stars = D.LEGEND_STARS;
      const rid = E.rideIntoLegend(s5, T);
      o.legend = { ok: rid.ok, stars: s5.legend.stars, gold: s5.currency.gold, B: s5.progress.bounty, won: s5.progress.won, up: JSON.stringify(s5.upgrades), cap: s5.gear.cap, nug: s5.currency.nuggets, rank: s5.profile.rank, gun: s5.gear.equipped.gun && s5.gear.equipped.gun.base + s5.gear.equipped.gun.rarity, hat: s5.gear.equipped.hat, bag: s5.gear.bag.length };
      const lb = E.buyLegend(s5, 'legdmg'), lb2 = E.buyLegend(s5, 'legdmg');
      o.legBuy = lb.ok && lb.cost === 1 && lb2.ok && lb2.cost === 2 && s5.legend.stars === 7; s5.legend.stars = 0; o.legBuy = o.legBuy && E.buyLegend(s5, 'leggold').why === 'stars';
      o.legDmg = Math.round((P.computeStats([], s5.gear.equipped, E.metaStats(s5)).dmgMult - 1) * 100) / 100;
      s5.legend.levels.headstart = 2;
      const bt = new Bounty({ settings: window.__dd.save.settings, bounty: 1, gear: s5.gear.equipped, meta: E.metaStats(s5), headStart: E.headStart(s5), seed: 4, hooks: { onEnd() {}, saveSnapshot() {}, music() {} } });
      o.headStart = { n: bt.build.perks.length, minR: Math.min(...bt.build.perks.map((p) => p.rarity)) };
      // ---- crates ----
      o.oddsSum = Object.values(D.CRATES).map((c) => Math.round(c.odds.reduce((a, b) => a + b, 0) * 1000) / 1000);
      const cs = fresh({ currency: { gold: 1e9, nuggets: 1e9 }, progress: { bounty: 4 } });
      cs.gear.cap = 1e9;
      const rr = rng(12), cnt = [0, 0, 0, 0, 0, 0];
      let se = 0, sl = 0, maxE = 0, maxL = 0, ilvlOk = true;
      for (let i = 0; i < 6000; i++) {
        const it = E.openCrates(cs, 'nugget', 1, rr, T).items[0]; cnt[it.rarity]++;
        se = it.rarity >= 3 ? 0 : se + 1; sl = it.rarity >= 4 ? 0 : sl + 1; maxE = Math.max(maxE, se); maxL = Math.max(maxL, sl);
        if (it.ilvl !== 4) ilvlOk = false;
        if (i % 100 === 0) cs.gear.bag.length = 0;
      }
      o.crateDist = cnt.map((c) => c / 6000); o.pity = { maxE, maxL }; o.ilvl = ilvlOk; o.codex = Object.keys(cs.codex.found).length;
      o.soft = D.pityOdds(D.CRATES.nugget.odds, 0, 45).slice(4).reduce((a, b) => a + b) > 7 + 20;
      o.hard = D.pityOdds(D.CRATES.nugget.odds, 0, 59)[4] + D.pityOdds(D.CRATES.nugget.odds, 0, 59)[5] === 100;
      o.forced = D.pityOdds(D.CRATES.nugget.odds, 9, 0).slice(0, 3).every((x) => x === 0);
      const cs2 = fresh({ currency: { gold: 0, nuggets: 300 }, progress: { bounty: 3 } });
      const ten = E.openCrates(cs2, 'nugget', 10, rng(5), T);
      o.ten = ten.ok && ten.items.length === 10 && cs2.currency.nuggets === 30 && cs2.gear.bag.length === 10 && ten.items.some((x) => x.rarity >= 3);
      o.tenPoor = E.openCrates(cs2, 'nugget', 10, rng(5), T).why === 'nuggets';
      cs2.currency.nuggets = 1000; cs2.gear.bag.length = cs2.gear.cap - 3;
      o.tenFull = E.openCrates(cs2, 'nugget', 10, rng(5), T).why === 'bag' && cs2.currency.nuggets === 1000;
      o.goldCost = [1, 5].map((B) => E.crateCost({ progress: { bounty: B } }, 'gold'));
      const gc = fresh({ currency: { gold: 1e9, nuggets: 0 } }); gc.gear.cap = 1e9; const gcnt = [0, 0, 0, 0, 0, 0];
      for (let i = 0; i < 3000; i++) gcnt[E.openCrates(gc, 'gold', 1, rr, T).items[0].rarity]++;
      o.goldDist = gcnt.map((c) => c / 3000); o.goldNoPity = gc.crates.pulls === 0;
      // ---- save ----
      const bad = S.migrate({ schema: 6, horses: { n: 'x', t: Date.now() + 9e9 }, saloon: { last: Date.now() + 9e9, pending: -5 }, upgrades: { grit: 999, bogus: 3 }, legend: { stars: -2, levels: { legdmg: 2.7, nope: 1 } }, currency: { gold: NaN, nuggets: -4 }, crates: null });
      o.badSave = { noHorses: !('horses' in bad), sOk: bad.saloon.last <= Date.now() && bad.saloon.pending === 0, grit: bad.upgrades.grit, bogus: 'bogus' in bad.upgrades, stars: bad.legend.stars, ld: bad.legend.levels.legdmg, gold: bad.currency.gold, nug: bad.currency.nuggets, crates: typeof bad.crates.sinceEpic };
      const m6 = S.migrate({ schema: 5, currency: { gold: 50, nuggets: 7 } });
      o.mig6 = { h: 'horses' in m6, gold: m6.currency.gold, nug: m6.currency.nuggets, up: Object.keys(m6.upgrades).length, stars: m6.legend.stars };
      return o;
    });
    ok(r.nUp === 12 && r.expo, '12 upgrades with exponential costs (base × growth^level)');
    ok(r.buy && r.poor && r.maxed, 'buy upgrades with gold; refused when broke or maxed');
    ok(r.metaHp === 12 && r.metaDmg === 0.2, 'upgrades feed run stats (Grit 2 = +12 HP, Steady Hand 4 = +20% dmg)', `${r.metaHp} ${r.metaDmg}`);
    ok(r.cap === 35 && r.noHorses, 'Saddlebag +5 slots; no horses (ride as much as you like)', `${r.cap} ${r.noHorses}`);
    ok(r.rate[1] > r.rate[0] && r.rate[0] === 40, 'Saloon earns $40/hr, more at higher Bounty', r.rate.join(' -> '));
    ok(r.hour === Math.round(r.rate[1]) && r.capped && r.backClock, 'Saloon fills in real time, stops at its cap, survives clock changes', String(r.hour));
    ok(r.collect, 'COLLECT banks the till');
    ok(r.noRetro && r.vault, 'Bartender raises the rate from now on (not retroactively); Vault +1h storage');
    ok(r.rankCurve.every((x, i, a) => i === 0 || x > a[i - 1]), 'Sheriff Rank XP curve rises', r.rankCurve.join(','));
    ok(r.rankUps.n === 4 && r.rankUps.rank === 5 && r.rankUps.xp === 5 && r.rankUps.big && r.rankUps.nug === 5 * 3 + 25, 'rank-ups pay gold + nuggets every rank, big one every 5th', JSON.stringify(r.rankUps));
    ok(r.runXp[0] > r.runXp[1] * 2, 'a win gives much more rank XP', r.runXp.join(' vs '));
    ok(r.revive.join(',') === '10,20,40', 'revive costs 10 nuggets, doubling each use in a run');
    ok(r.legLocked && r.legRunBlocks, 'Ride Into Legend locked until Hollow Jack is beaten, and while a run is saved');
    ok(r.legend.ok && r.stars === 10 && r.legend.stars === 10 && r.legend.gold === 0 && r.legend.nug === 0 && r.legend.B === 1 && !r.legend.won && r.legend.up === '{"saddlebag":2}' && r.legend.cap === 40 && r.legend.rank === 6, 'Legend: +10 stars; map, gold, nuggets, upgrades reset; keeps Saddlebag + rank', JSON.stringify(r.legend));
    ok(r.legend.gun === 'revolver0' && r.legend.hat === null && r.legend.bag === 0, 'Legend: gear resets to a Common Revolver', JSON.stringify(r.legend));
    ok(r.legBuy && r.legDmg === 0.2, 'Legend shop: costs 1, 2, 3… stars; Legendary Aim +10% dmg per level', String(r.legDmg));
    ok(r.headStart.n === 2 && r.headStart.minR >= 1, 'Head Start: free Uncommon+ perks at the start of a run', JSON.stringify(r.headStart));
    ok(r.oddsSum.every((x) => x === 100), 'crate odds add up to 100%', r.oddsSum.join(','));
    const nd = r.crateDist.map((x) => Math.round(x * 1000) / 10);
    ok(nd[0] === 0 && Math.abs(nd[1] - 40) < 4 && Math.abs(nd[2] - 38) < 4 && nd[3] > 15 && nd[4] > 6, 'Wanted Crate results match the shown odds (pity nudges Epic+/Legendary+ up)', nd.join('/'));
    ok(r.pity.maxE <= 9 && r.pity.maxL <= 59, 'pity: Epic+ at least every 10 pulls, Legendary+ by pull 60', JSON.stringify(r.pity));
    ok(r.soft && r.hard && r.forced, 'soft pity ramps after 40, hard pity at 60, 10th pull forced Epic+');
    ok(r.ilvl && r.codex > 0, 'crate items use your Bounty Level; Uniques go in the Codex', String(r.codex));
    ok(r.ten && r.tenPoor && r.tenFull, '10-pull costs 270 (discount), needs nuggets + 10 free bag slots');
    ok(r.goldCost[0] === 150 && r.goldCost[1] === 350 && r.goldNoPity && r.goldDist[5] === 0 && Math.abs(r.goldDist[0] - 0.5) < 0.04, 'Dusty Crate: gold price grows with bounty, weaker odds, no pity', r.goldCost.join(','));
    ok(r.badSave.noHorses && r.badSave.sOk && r.badSave.grit === 40 && !r.badSave.bogus && r.badSave.stars === 0 && r.badSave.ld === 2 && r.badSave.gold === 0 && r.badSave.nug === 0 && r.badSave.crates === 'number', 'broken economy data gets repaired', JSON.stringify(r.badSave));
    ok(!r.mig6.h && r.mig6.gold === 50 && r.mig6.nug === 7 && r.mig6.up === 0 && r.mig6.stars === 0, 'old saves: horses dropped, keeps gold + nuggets', JSON.stringify(r.mig6));
    ok(errs.length === 0, 'no console errors', errs.join('\n'));
    await ctx.close();
  }

  console.log('\niPhone landscape 852x393: town, upgrades, crates, saloon, legend');
  if (want(8)) {
    const ctx = await browser.newContext(IPHONE);
    await ctx.addInitScript(`if (!localStorage.getItem('deadeye.save')) localStorage.setItem('deadeye.save', JSON.stringify({ schema: 8, tutorial: { firstRunDone: true }, currency: { gold: 3000, nuggets: 400 }, progress: { bounty: 3 }, records: { totalRuns: 5, bestBounty: 2 } }));`);
    const page = await ctx.newPage();
    const errs = watch(page, 'p5-ui');
    const station = async (id, panel) => { if (await page.$('#hub-panel')) await page.click('#panel-close'); await page.evaluate((id) => window.__dd.hub.town.walkTo(id), id); await page.waitForFunction((p) => window.__dd.hub.panel === p && !!document.getElementById('hub-panel'), panel, { timeout: 5000 }); await page.waitForTimeout(150); };
    await page.goto(BASE); await page.waitForTimeout(600);
    await page.click('#btn-play'); await page.waitForTimeout(300);
    const top = await page.evaluate(() => ({ gold: document.getElementById('hub-gold').textContent, nug: document.getElementById('hub-nuggets').textContent.trim(), horses: !!document.getElementById('hub-horses'), rank: document.getElementById('hub-rank').textContent, card: window.__dd.hub.card }));
    ok(top.gold === '$3000' && top.nug === '400' && !top.horses && /SHERIFF RANK 1/.test(top.rank) && top.card === 3, 'map top bar: rank, gold, nuggets (no horses); card on stop 3', JSON.stringify(top));
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '50-hub-map.png') });
    // ride to Town
    await page.click('#wm-town');
    ok(await page.evaluate(() => window.__dd.hub.riding), 'TOWN: the rider gallops back down the trail');
    await page.waitForFunction(() => window.__dd.hub.mode === 'town', null, { timeout: 12000 });
    ok(await page.evaluate(() => window.__dd.save.progress.at === 0 && !!document.getElementById('town-map') && window.__dd.song === 'saloon'), 'arrive in Town: the walk-in Saloon, MAP button, saloon music');
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '50b-town.png') });
    // upgrades: the Wanted board
    await station('board', 'upgrades');
    await page.click('#up-grit'); await page.click('#up-grit'); await page.waitForTimeout(100);
    const up = await page.evaluate(() => ({ lvl: window.__dd.save.upgrades.grit, gold: window.__dd.save.currency.gold, cards: document.querySelectorAll('.up-card').length, fit: document.querySelector('.hub-content').scrollHeight <= document.querySelector('.hub-content').clientHeight + 2 }));
    ok(up.lvl === 2 && up.gold === 3000 - 60 - 73 && up.cards === 12, 'Wanted board -> Upgrades: buy Grit twice ($60, $73)', JSON.stringify(up));
    ok(up.fit, 'Upgrades panel fits without scrolling');
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '51-upgrades.png') });
    await station('bag', 'gear');
    ok(await page.evaluate(() => document.getElementById('stat-hp').textContent === '112'), 'Saddlebag -> Gear: upgrades show in the stats (Max HP 112)');
    // crates: the card table
    await station('table', 'crates');
    ok(await page.evaluate(() => document.querySelectorAll('.odds-row').length >= 9 && /EPIC\+ GUARANTEED IN 10/.test(document.getElementById('pity-epic').textContent)), 'Crates tab: odds for every rarity + pity counter shown');
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '52-crates.png') });
    await page.click('#crate-n1'); await page.waitForSelector('#crate-reveal');
    await page.waitForTimeout(500);
    const shaking = await page.evaluate(() => !!document.querySelector('#crate-reveal .cr-crate[class*="shake"]'));
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '53-crate-shake.png') });
    await page.waitForSelector('#crate-ok', { timeout: 5000 });
    const rv = await page.evaluate(() => ({ name: document.querySelector('.cr-name') && document.querySelector('.cr-name').textContent, nug: window.__dd.save.currency.nuggets, bag: window.__dd.save.gear.bag.length }));
    ok(shaking && rv.name && rv.nug === 370 && rv.bag === 1, 'open a crate: shake, glow, reveal; item in the bag', JSON.stringify(rv));
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '54-crate-reveal.png') });
    await page.click('#crate-ok');
    await page.click('#crate-n10'); await page.waitForSelector('#crate-reveal'); await page.waitForTimeout(300);
    await page.mouse.click(426, 60); // tap to skip
    await page.waitForSelector('#crate-ok', { timeout: 3000 });
    const ten = await page.evaluate(() => ({ rc: [...document.querySelectorAll('.cr-mini')].every((m) => { const c = getComputedStyle(m).getPropertyValue('--rc').trim(); return c && c !== '#bcbcbc'; }), n: document.querySelectorAll('.cr-mini').length, nug: window.__dd.save.currency.nuggets, pulls: window.__dd.save.crates.pulls }));
    ok(ten.rc && ten.n === 10 && ten.nug === 100 && ten.pulls === 11, '10-pull: tap to skip, all 10 shown', JSON.stringify(ten));
    await page.waitForTimeout(1200);
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '55-crate-10.png') });
    await page.click('#crate-ok'); await page.waitForTimeout(100);
    // saloon till
    await page.evaluate(() => { window.__dd.save.saloon.last = Date.now() - 2 * 3600e3; });
    await station('bar', 'till');
    const g0 = await page.evaluate(() => window.__dd.save.currency.gold);
    await page.click('#saloon-collect'); await page.waitForTimeout(100);
    const g1 = await page.evaluate(() => window.__dd.save.currency.gold);
    ok(g1 - g0 >= 2 * 46 - 1 && g1 - g0 <= 2 * 46 + 1, 'Saloon till: 2 hours = 2 × $46/hr, COLLECT banks it', `${g1 - g0}`);
    await station('trader', 'shop');
    ok(await page.evaluate(() => !!document.querySelector('#hub-content .shop-tab, #hub-content [id^="shop-"]')), 'Trader -> Shop');
    await page.click('#panel-close');
    await page.evaluate(() => window.__dd.hub.town.walkTo('door')); await page.waitForFunction(() => window.__dd.hub.mode === 'map', null, { timeout: 5000 });
    ok(true, 'out the doors: back on the map');
    // replay a beaten stop
    await page.evaluate(() => window.__dd.showStop(2)); await page.waitForTimeout(150);
    const rp = await page.evaluate(() => ({ btn: document.getElementById('btn-ride').textContent, rw: document.getElementById('wm-reward').textContent }));
    ok(rp.btn === 'RIDE AGAIN' && /REPLAY FOR LOOT/.test(rp.rw), 'a beaten stop: RIDE AGAIN, replay for loot', JSON.stringify(rp));
    await page.click('#btn-ride'); await page.waitForFunction(() => window.__dd.bounty, null, { timeout: 5000 });
    const rd = await page.evaluate(() => ({ B: window.__dd.bounty.B, replay: window.__dd.bounty.replay, meta: window.__dd.bounty.build.meta, hp: window.__dd.bounty.build.hp }));
    ok(rd.B === 2 && rd.replay && rd.meta.some((l) => l.k === 'hp' && l.v === 12) && rd.hp === 112, 'replay stop 2 with your upgrades', JSON.stringify(rd));
    await page.evaluate(() => window.__dd.bounty.quit()); await page.waitForSelector('#results'); await page.click('#res-menu'); await page.waitForTimeout(200);
    // away popup on launch: close the app, come back 3 hours later
    await page.close();
    const page2 = await ctx.newPage();
    const errs2 = watch(page2, 'p5-ui-away');
    await page2.addInitScript(() => {
      if (sessionStorage.getItem('aged')) return; sessionStorage.setItem('aged', '1');
      const s = JSON.parse(localStorage.getItem('deadeye.save'));
      const ago = Date.now() - 3 * 3600e3; s.updatedAt = ago; s.saloon = { last: ago, pending: 0 };
      localStorage.setItem('deadeye.save', JSON.stringify(s));
    });
    await page2.goto(BASE); await page2.waitForTimeout(800);
    const aw = await page2.evaluate(() => ({ open: !!document.getElementById('away'), amt: document.getElementById('away-amt') && document.getElementById('away-amt').textContent }));
    ok(aw.open && /^\$1[34]\d$/.test(aw.amt), 'back after 3 hours: "While you were away" with the Saloon gold', JSON.stringify(aw));
    if (shotsDir) await snap(page2, { path: path.join(shotsDir, '57-away.png') });
    const ga = await page2.evaluate(() => window.__dd.save.currency.gold);
    await page2.click('#away-collect'); await page2.waitForTimeout(100);
    ok(await page2.evaluate((g) => window.__dd.save.currency.gold >= g + 130, ga), 'COLLECT from the pop-up');
    // legend
    await page2.evaluate(() => { const s = window.__dd.save; s.progress.bounty = 36; s.progress.won = true; s.progress.at = 36; s.currency.gold = 5000; });
    await page2.click('#btn-play'); await page2.waitForSelector('#btn-legend-map');
    ok(await page2.evaluate(() => window.__dd.hub.card === 36 && document.getElementById('btn-ride').textContent === 'RIDE AGAIN'), 'after Hollow Jack: stop 36 offers RIDE AGAIN + RIDE INTO LEGEND');
    if (shotsDir) await snap(page2, { path: path.join(shotsDir, '58-legend.png') });
    await page2.click('#btn-legend-map'); await page2.click('#legend-confirm-yes'); await page2.click('#legend-confirm2-yes'); await page2.waitForTimeout(300);
    const lg = await page2.evaluate(() => ({ B: window.__dd.save.progress.bounty, won: window.__dd.save.progress.won, gold: window.__dd.save.currency.gold, nug: window.__dd.save.currency.nuggets, stars: window.__dd.save.legend.stars, grit: window.__dd.save.upgrades.grit || 0, bag: window.__dd.save.gear.bag.length, card: window.__dd.hub.card }));
    ok(lg.B === 1 && !lg.won && lg.gold === 0 && lg.nug === 0 && lg.stars === 10 && lg.grit === 0 && lg.bag === 0 && lg.card === 1, 'Ride Into Legend (double confirm): +10 stars, back to stop 1, gear/gold/nuggets reset', JSON.stringify(lg));
    await page2.evaluate(() => window.__dd.openPanel('upgrades')); await page2.click('#up-view-legend'); await page2.waitForTimeout(150);
    ok(await page2.evaluate(() => document.getElementById('leg-stars').textContent === '10'), 'Legend shop shows 10 stars');
    await page2.click('#leg-legdmg'); await page2.waitForTimeout(100);
    ok(await page2.evaluate(() => window.__dd.save.legend.levels.legdmg === 1 && window.__dd.save.legend.stars === 9), 'buy a Legend upgrade with stars');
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
      const E = await import('/js/data/enemies.js');
      const { Stage, newBuild } = await import('/js/run/stage.js');
      const { rng } = await import('/js/engine/fx.js');
      const o = {}, rr = rng(5);
      const at = (y, m, d, h = 12, mi = 0) => new Date(y, m, d, h, mi).getTime(); // local time
      const fresh = (extra = {}) => S.migrate({ schema: 6, currency: { gold: 0, nuggets: 1000 }, progress: { bounty: 1 }, ...extra });
      const D0 = at(2026, 11, 7); // Mon Dec 7 2026, noon
      const day = (k, h = 12) => D0 + k * 864e5 + (h - 12) * 3600e3;
      // ---- schema 7 ----
      const m = S.migrate({ schema: 6, gear: { equipped: { hat: { slot: 'hat', base: 'stetson', rarity: 4, ilvl: 3, affixes: [] } }, bag: [], cap: 30 } });
      o.mig = { schema: m.schema, br: m.records.bestRarity, has: ['login', 'streak', 'quests', 'event', 'pass', 'shop', 'ach'].every((k) => m[k] && typeof m[k] === 'object'), badge: m.settings.badge };
      const bad = S.migrate({ schema: 7, login: { idx: 99, last: 1e9 }, streak: { n: -3, freezes: 9, last: 'x' }, pass: { xp: -5, premium: 'yes' }, shop: { giftAt: Date.now() + 9e9, missed: 50 } });
      o.bad = { idx: bad.login.idx, lastOk: bad.login.last <= L.dayNum(Date.now()), n: bad.streak.n, fr: bad.streak.freezes, xp: bad.pass.xp, prem: bad.pass.premium, gift: LO.giftIn(bad) === 0, missed: bad.shop.missed };
      // ---- calendar ----
      const c = fresh(); LO.rollover(c, day(0));
      const c1 = LO.claimLogin(c, day(0), rr), c1b = LO.claimLogin(c, day(0, 23), rr);
      const c2 = LO.claimLogin(c, day(1, 0) + 60e3, rr); // 12:01am next day
      o.cal = { d1: c1.ok && c1.day === 1 && c1.got.gold === 150, twice: !c1b.ok, d2: c2.ok && c2.day === 2 && c2.got.nuggets === 5 };
      const c3 = LO.claimLogin(c, day(3), rr); // missed day 2 -> back to day 1
      o.cal.reset = c3.ok && c3.day === 1;
      c.login.idx = 6; c.login.last = L.dayNum(day(3)); const bag0 = c.gear.bag.length;
      const c7 = LO.claimLogin(c, day(4), rr);
      o.cal.d7 = c7.ok && c7.day === 7 && c7.got.items.length === 1 && c7.got.items[0].rarity === 3 && c7.got.nuggets === 25 && c.gear.bag.length === bag0 + 1;
      o.cal.wrap = LO.loginStatus(c, day(5)).idx === 0;
      o.calEsc = L.LOGIN.map((x) => (x.gold || 0) / 50 + (x.nuggets || 0) + (x.item != null ? x.item * 10 : 0));
      // ---- streak + freezes ----
      const st = fresh(); const sum = { outcome: 'quit', kills: 10, stage: 1, stagesCleared: 0, loot: [], killsBy: {} };
      const s1 = LO.onRunEnd(st, sum, day(0), rr).streak, s1b = LO.onRunEnd(st, sum, day(0, 20), rr).streak, s2 = LO.onRunEnd(st, sum, day(1, 1), rr).streak;
      const n0 = st.currency.nuggets; const s3 = LO.onRunEnd(st, sum, day(2), rr).streak;
      o.streak = { s1: s1.n, same: s1b.n === 1 && !s1b.extended, s2: s2.n, s3: s3.n, ms: s3.milestones.length === 1 && s3.milestones[0].n === 3 && st.currency.nuggets - n0 === 10 };
      st.streak.freezes = 1;
      const nf = LO.rollover(st, day(4)); // missed day 3
      o.streak.freeze = nf.some((x) => x.type === 'freeze') && st.streak.n === 3 && st.streak.freezes === 0 && LO.onRunEnd(st, sum, day(4), rr).streak.n === 4;
      st.streak.freezes = 1;
      const nl = LO.rollover(st, day(8)); // missed 3 days, 1 freeze
      o.streak.lost = nl.some((x) => x.type === 'streakLost' && x.n === 4) && st.streak.n === 0 && st.records.longestStreak === 4;
      const fz = fresh({ currency: { gold: 0, nuggets: 100 } });
      o.freeze = [LO.buyFreeze(fz).ok, LO.buyFreeze(fz).ok, LO.buyFreeze(fz).why, fz.currency.nuggets, fz.streak.freezes];
      // ---- local midnight + DST ----
      o.dst = [[2026, 2, 8], [2026, 10, 1]].map(([y, mo, d]) => L.dayNum(at(y, mo, d, 0, 30)) - L.dayNum(at(y, mo, d - 1, 23, 30)));
      o.dstWeek = L.dayNum(at(2026, 2, 15)) - L.dayNum(at(2026, 2, 8)) === 7;
      const mid = fresh(); LO.claimLogin(mid, at(2026, 11, 10, 23, 58), rr);
      o.midnight = !LO.loginStatus(mid, at(2026, 11, 10, 23, 59, 59)).canClaim && LO.loginStatus(mid, at(2026, 11, 11, 0, 1)).canClaim;
      o.resetIn = Math.round(LO.questsResetIn(at(2026, 11, 10, 23, 0)) / 60e3);
      // ---- quests ----
      const q = fresh(), q2 = fresh(); LO.rollover(q, day(0)); LO.rollover(q2, day(0, 22));
      o.q = { n: q.quests.daily.length, distinct: new Set(q.quests.daily.map((x) => x.id)).size === 3, sameForAll: JSON.stringify(q.quests.daily) === JSON.stringify(q2.quests.daily), weekly: !!q.quests.weekly, texts: q.quests.daily.every((x) => LO.questText(x).length > 5) };
      LO.rollover(q2, day(1)); o.q.newDay = JSON.stringify(q.quests.daily.map((x) => x.id + x.n)) !== JSON.stringify(q2.quests.daily.map((x) => x.id + x.n)) && q2.quests.daily.every((x) => x.p === 0);
      LO.rollover(q2, day(6)); const wk0 = q2.quests.week; LO.rollover(q2, day(7)); o.q.weekRoll = q2.quests.week === wk0 + 1;
      o.pool = L.DAILY_POOL.map((x) => x.id).join(',');
      const big = { outcome: 'win', kills: 2000, stage: 5, stagesCleared: 4, gold: 1e6, dashes: 999, levelUps: 99, elites: 50, loot: [{ rarity: 2 }, { rarity: 3 }, { rarity: 3 }, { rarity: 4 }], killsBy: { coyote: 999, bandit: 999, dan: 999, rattler: 999 } };
      q.quests.weekly = { id: 'w_daily', t: 'dailies', mode: 'sum', n: 5, p: 0, claimed: false };
      const pre = q.quests.daily.map((x) => x.p);
      const moved = LO.onRunEnd(q, big, day(0, 14), rr).quests;
      o.q.done = q.quests.daily.every((x) => x.p === x.n) && pre.every((p) => p === 0) && moved.length >= 3;
      o.q.preBonus = !LO.bonusReady(q) && !LO.claimBonus(q, day(0), rr).ok;
      const g0 = q.currency.gold, k0 = q.currency.nuggets;
      const cl = [0, 1, 2].map((i) => LO.claimQuest(q, i, day(0), rr).ok);
      o.q.claim = cl.every(Boolean) && q.currency.gold - g0 === 360 && q.currency.nuggets - k0 === 9 && !LO.claimQuest(q, 0, day(0), rr).ok;
      o.q.weeklyDailies = q.quests.weekly.p === 3;
      const bb = q.gear.bag.length, bo = LO.claimBonus(q, day(0), rr);
      o.q.bonus = bo.ok && bo.got.items[0].rarity === 2 && bo.got.nuggets === 10 && q.gear.bag.length === bb + 1 && !LO.claimBonus(q, day(0), rr).ok;
      const st2 = fresh(); LO.rollover(st2, day(0)); st2.quests.daily = [{ id: 'stage', t: 'stage', mode: 'max', n: 4, p: 0, claimed: false }];
      LO.questsRun(st2, { stage: 3 }); LO.questsRun(st2, { stage: 2 }); o.q.max = st2.quests.daily[0].p === 3;
      // ---- weekly event ----
      o.ev = { ids: [0, 7, 14, 21].map((k) => LO.currentEvent(day(k)).id).sort().join(','), sameWeek: LO.currentEvent(day(0)).id === LO.currentEvent(day(6, 23)).id };
      const endsAt = new Date(day(2) + LO.eventEndsIn(day(2)));
      o.ev.endsMonday = endsAt.getDay() === 1 && endsAt.getHours() === 0 && endsAt.getMinutes() === 0;
      const e = fresh(); LO.rollover(e, day(0));
      const er = LO.eventRun(e, LO.runStats({ outcome: 'win', kills: 80, stagesCleared: 4 }), day(0));
      o.ev.pts = er.gain === 80 + 40 + 50;
      o.ev.track = L.EVENT_TRACK.length === 5 && L.EVENT_TRACK.every((x, i, a) => i === 0 || x.pts > a[i - 1].pts);
      o.ev.claim = LO.claimEvent(e, 0, day(0), rr).ok && !LO.claimEvent(e, 0, day(0), rr).ok && !LO.claimEvent(e, 1, day(0), rr).ok;
      LO.rollover(e, day(7)); o.ev.reset = e.event.pts === 0 && e.event.claimed.length === 0;
      // event effects inside a run
      const MAP = await import('/js/data/map.js'); const F = await import('/js/data/foes.js');
      const mk = (event) => { const s = new Stage({ bounty: 3, lvl: 3, area: F.stopInfo(3).area, stages: 4, index: 0, def: MAP.stagesFor(3)[0], build: { ...newBuild(), event }, settings: window.__dd.save.settings, seed: 7, biome: 'desert' }); s.resize(426, 197, { l: 0, r: 0, t: 0, b: 0 }); s.input = { axis: () => ({ x: 0, y: 0 }), takeDash: () => false, joy: {}, lastKeyboard: 0 }; return s; };
      const gA = mk(null), gB = mk({ gold: 2 }); gA.addGold(100); gB.addGold(100);
      o.goldRush = gB.b.gold === gA.b.gold * 2 || Math.abs(gB.b.gold - gA.b.gold * 2) <= 1;
      const snA = mk(null), snB = mk(L.EVENTS.find((x) => x.id === 'stampede').mods); let a = 0, b2 = 0;
      for (let i = 0; i < 2000; i++) { if (snA.pickTier() === 'quick') a++; if (snB.pickTier() === 'quick') b2++; }
      o.snakes = [a, b2];
      const ps = fresh(); const snakeDay = [0, 7, 14, 21].map((k) => day(k)).find((t) => LO.currentEvent(t).id === 'stampede'), otherDay = [0, 7, 14, 21].map((k) => day(k)).find((t) => LO.currentEvent(t).id !== 'stampede');
      LO.rollover(ps, otherDay); const px1 = LO.addPassXp(ps, 100, otherDay); const px2 = LO.addPassXp(ps, 100, snakeDay);
      o.snakePass = [px1, px2];
      // ---- Trail Pass ----
      const p = fresh({ currency: { gold: 0, nuggets: 1000 } }); LO.rollover(p, day(0));
      const se = LO.seasonEndsIn(day(0)); o.pass = { ends: se > 0 && se <= 28 * 864e5, tiers: L.PASS.tiers, len: L.PASS.days };
      p.pass.xp = 1250; o.pass.tier = LO.passTier(p);
      const sk = LO.skipTier(p); o.pass.skip = sk.ok && LO.passTier(p) === 3 && p.currency.nuggets === 975;
      o.pass.free = LO.passClaimable(p).length === 3;
      const bp = LO.buyPremium(p); o.pass.prem = bp.ok && p.currency.nuggets === 675 && LO.passClaimable(p).length === 6 && !LO.buyPremium(p).ok;
      const ca = LO.claimAllPass(p, day(0), rr); o.pass.all = ca.n === 6 && LO.passClaimable(p).length === 0;
      o.pass.rewards = Array.from({ length: 30 }, (_, i) => [L.passReward(i + 1, false), L.passReward(i + 1, true)]).every(([f, pr]) => f && pr && (f.gold || f.nuggets || f.item != null) && (pr.gold || pr.nuggets || pr.item != null || pr.freeze));
      o.pass.t30 = L.passReward(30, true).item === 4 && L.passReward(30, false).item === 3;
      p.pass.xp = 30 * 500; o.pass.maxSkip = LO.skipTier(p).why === 'maxed';
      const pe = fresh(); LO.rollover(pe, day(0)); pe.pass.season -= 1; pe.pass.xp = 3 * 500; const nug0 = pe.currency.nuggets, gold0 = pe.currency.gold;
      const notes = LO.rollover(pe, day(0, 13));
      const sn = notes.find((x) => x.type === 'seasonEnd');
      o.pass.seasonEnd = !!sn && sn.got.n === 3 && pe.pass.xp === 0 && pe.pass.free.length === 0 && (pe.currency.nuggets > nug0 || pe.currency.gold > gold0);
      // ---- shop ----
      const sh = fresh({ currency: { gold: 0, nuggets: 1000 } });
      const H6 = 6 * 3600e3, base = Math.floor(day(0) / H6) * H6 + 60e3;
      const offs = []; for (let i = 0; i < 40; i++) offs.push(LO.offerInfo(sh, base + i * H6).id);
      o.shop = { rotate: offs.every((x, i) => i === 0 || x !== offs[i - 1]), kinds: new Set(offs).size, endsIn: Math.round(LO.offerInfo(sh, base).endsIn / 60e3) };
      const s2h = fresh({ currency: { gold: 0, nuggets: 1000 } });
      const i0 = LO.offerInfo(s2h, base); LO.seeOffer(s2h, base);
      const i1 = LO.offerInfo(s2h, base + H6); const exp1 = Math.max(1, Math.round(i1.was * (1 - i1.off - 0.1)));
      o.shop.missed = i1.extra === 0.1 && i1.price === exp1 && i1.price < Math.round(i1.was * (1 - i1.off)) && i0.extra === 0;
      LO.seeOffer(s2h, base + H6); LO.offerInfo(s2h, base + 2 * H6); LO.seeOffer(s2h, base + 2 * H6); LO.offerInfo(s2h, base + 3 * H6); LO.seeOffer(s2h, base + 3 * H6);
      o.shop.cap = Math.abs(LO.offerInfo(s2h, base + 4 * H6).extra - 0.3) < 1e-9 && Math.abs(LO.offerInfo(s2h, base + 9 * H6).extra - 0.3) < 1e-9;
      const bo2 = LO.buyOffer(s2h, base + 9 * H6, rr);
      o.shop.buy = bo2.ok && !LO.buyOffer(s2h, base + 9 * H6, rr).ok && LO.offerInfo(s2h, base + 10 * H6).extra === 0;
      const unseen = fresh(); LO.offerInfo(unseen, base); o.shop.unseen = LO.offerInfo(unseen, base + H6).extra === 0;
      const gf = fresh(); const ga = LO.claimGift(gf, base, rr), gb = LO.claimGift(gf, base + 3.9 * 3600e3, rr), gc = LO.claimGift(gf, base + 4 * 3600e3, rr);
      o.shop.gift = ga.ok && !gb.ok && gc.ok && ga.got.gold === 200 && ga.got.nuggets >= 2 && Math.round(LO.giftIn(gf, base + 4 * 3600e3 + 60e3) / 60e3) === 239;
      const ex = fresh({ currency: { gold: 0, nuggets: 15 } }); const x1 = LO.exchange(ex), x2 = LO.exchange(ex);
      o.shop.exchange = x1.ok && x1.gold === 400 && ex.currency.gold === 400 && ex.currency.nuggets === 5 && !x2.ok;
      // ---- achievements ----
      const ac = fresh(); ac.records.bountiesWon = 1; ac.records.totalKills = 1500;
      const al = LO.achList(ac);
      const an0 = ac.currency.nuggets; const a1 = LO.claimAch(ac, 'first'), a2 = LO.claimAch(ac, 'first'), a3 = LO.claimAch(ac, 'b5');
      o.ach = { n: al.length, done: al.filter((x) => x.done).map((x) => x.id).sort().join(','), claim: a1.ok && !a2.ok && !a3.ok && ac.currency.nuggets - an0 === 10, uniq: L.ACHIEVEMENTS.every((x) => x.nuggets > 0 && x.name && x.text) };
      // ---- claimables (dots + badge) ----
      const cb = fresh(); LO.rollover(cb, base);
      const k1 = LO.claimables(cb, base);
      LO.claimLogin(cb, base, rr); LO.seeOffer(cb, base); LO.claimGift(cb, base, rr);
      const k2 = LO.claimables(cb, base);
      cb.records.bountiesWon = 1; cb.pass.xp = 1000;
      const k3 = LO.claimables(cb, base);
      o.claim = { k1, k2, k3 };
      // ---- records ----
      const rc = fresh(); LO.onRunEnd(rc, sum, day(0), rr);
      o.rec = ['bestBounty', 'mostKills', 'fastestBoss', 'longestStreak'].every((k) => k in rc.records) && rc.records.longestStreak === 1;
      return o;
    });
    ok(r.mig.schema === 8 && r.mig.has && r.mig.br === 4 && r.mig.badge === false, 'schema 7: LiveOps state added; best rarity from owned gear; badge off', JSON.stringify(r.mig));
    ok(r.bad.idx >= 0 && r.bad.idx <= 6 && r.bad.lastOk && r.bad.n === 0 && r.bad.fr === 2 && r.bad.xp === 0 && r.bad.prem === false && r.bad.gift && r.bad.missed <= 3, 'broken LiveOps save data gets repaired', JSON.stringify(r.bad));
    ok(r.cal.d1 && r.cal.twice && r.cal.d2, 'login calendar: day 1 ($150), once a day, day 2 right after midnight (5 nuggets)', JSON.stringify(r.cal));
    ok(r.cal.reset, 'login calendar resets to day 1 after a missed day');
    ok(r.cal.d7 && r.cal.wrap, 'calendar day 7: Epic item + 25 nuggets, then back to day 1');
    ok(r.calEsc[6] > r.calEsc[0] && r.calEsc[6] === Math.max(...r.calEsc), 'calendar rewards escalate to day 7', r.calEsc.join(','));
    ok(r.streak.s1 === 1 && r.streak.same && r.streak.s2 === 2 && r.streak.s3 === 3 && r.streak.ms, 'streak: 1 run a day extends it (not twice a day); 3-day milestone pays 10 nuggets', JSON.stringify(r.streak));
    ok(r.streak.freeze, 'a Streak Freeze protects a missed day automatically');
    ok(r.streak.lost, 'too many missed days: streak burns out (longest streak kept)');
    ok(r.freeze.join(',') === 'true,true,full,20,2', 'buy Streak Freezes for 40 nuggets, hold max 2', r.freeze.join(','));
    ok(r.dst.join(',') === '1,1' && r.dstWeek, 'days count right across DST changes');
    ok(r.midnight && r.resetIn === 60, 'daily reset at local midnight', String(r.resetIn));
    ok(r.q.n === 3 && r.q.distinct && r.q.sameForAll && r.q.weekly && r.q.texts, '3 different daily quests + 1 weekly, same for the whole day', JSON.stringify(r.q));
    ok(r.q.newDay && r.q.weekRoll, 'new dailies every day, new weekly every Monday');
    ok(['kills', 'normal', 'quick', 'slow', 'stage', 'rare', 'boss', 'gold', 'dash', 'level'].every((x) => r.pool.split(',').includes(x)), 'quest pool: kills, kill Normal/Quick/Slow, reach stage, find Rare+, win, gold, dashes, level ups', r.pool);
    ok(r.q.done && r.q.preBonus, 'a run moves quest progress; bonus chest waits for all 3');
    ok(r.q.claim && r.q.weeklyDailies, 'claim quests ($120 + 3 nuggets each, once); "complete dailies" weekly counts them');
    ok(r.q.bonus, 'bonus chest for all 3: Rare item + 10 nuggets');
    ok(r.q.max, '"reach stage" quests keep your best, not a sum');
    ok(r.ev.ids === 'goldrush,lucky,stampede,uprising' && r.ev.sameWeek, 'weekly event rotates: Gold Rush, Outlaw Uprising, Stampede, Lucky Week', r.ev.ids);
    ok(r.ev.endsMonday, 'event countdown ends Monday 12:00am');
    ok(r.ev.pts && r.ev.track && r.ev.claim && r.ev.reset, 'event points from runs; 5-milestone track; claims once; resets weekly');
    ok(r.goldRush, 'Gold Rush doubles gold in a run');
    ok(r.snakes[1] > r.snakes[0] * 1.4, 'Stampede: Quick enemies everywhere', r.snakes.join(' vs '));
    ok(r.snakePass[1] === r.snakePass[0] * 2, 'Stampede: 2x pass XP', r.snakePass.join(' vs '));
    ok(r.pass.ends && r.pass.tiers === 30 && r.pass.len === 28 && r.pass.tier === 2, 'Trail Pass: 28-day season, 30 tiers, 500 XP each', JSON.stringify(r.pass));
    ok(r.pass.skip && r.pass.free, 'skip a tier for 25 nuggets');
    ok(r.pass.prem && r.pass.all, 'premium track for 300 nuggets; CLAIM ALL takes both tracks');
    ok(r.pass.rewards && r.pass.t30 && r.pass.maxSkip, 'every tier has a free + premium reward; tier 30 = Epic / Legendary');
    ok(r.pass.seasonEnd, 'season ends: unclaimed rewards are handed out, pass resets');
    ok(r.shop.rotate && r.shop.kinds >= 5 && r.shop.endsIn > 355 && r.shop.endsIn <= 360, 'limited offer rotates every 6 hours, never twice in a row', JSON.stringify(r.shop));
    ok(r.shop.missed && r.shop.unseen, 'saw it and passed: next offer gets +10% off (not if never seen)');
    ok(r.shop.cap && r.shop.buy, 'extra discount caps at 30%, resets after buying; one buy per offer');
    ok(r.shop.gift, 'free gift every 4 hours');
    ok(r.shop.exchange, 'exchange 10 nuggets for $400');
    ok(r.ach.n >= 15 && r.ach.uniq && r.ach.done === 'first,k1k' && r.ach.claim, `${r.ach.n} achievements with nugget rewards; claim once`, r.ach.done);
    ok(r.claim.k1.login === 1 && r.claim.k1.shop === 2 && r.claim.k1.total === r.claim.k1.trail + r.claim.k1.pass + r.claim.k1.shop, 'claimables: login + gift + unseen offer counted', JSON.stringify(r.claim.k1));
    ok(r.claim.k2.total === 0, 'claimables drop to 0 once claimed/seen', JSON.stringify(r.claim.k2));
    ok(r.claim.k3.ach === 1 && r.claim.k3.pass === 2 && r.claim.k3.total === 3, 'achievements + pass tiers show up as claimable', JSON.stringify(r.claim.k3));
    ok(r.rec, 'records: best bounty, most kills, fastest boss, longest streak');
    ok(errs.length === 0, 'no console errors', errs.join('\n'));
    await ctx.close();
  }

  console.log('\niPhone landscape 852x393: LiveOps hub, results, walkable Saloon');
  if (want(10)) {
    const ctx = await browser.newContext(IPHONE);
    await ctx.addInitScript(`if (!localStorage.getItem('deadeye.save')) localStorage.setItem('deadeye.save', JSON.stringify({ schema: 8, tutorial: { firstRunDone: true }, currency: { gold: 2000, nuggets: 600 }, progress: { bounty: 3 }, records: { totalRuns: 5, bestBounty: 2, bountiesWon: 2, totalKills: 1200 } }));`);
    await ctx.addInitScript(() => { window.__badge = []; navigator.setAppBadge = (n) => { window.__badge.push(n); return Promise.resolve(); }; navigator.clearAppBadge = () => { window.__badge.push(0); return Promise.resolve(); }; });
    const page = await ctx.newPage();
    const errs = watch(page, 'p6-ui');
    await page.goto(BASE); await page.waitForTimeout(600);
    await page.click('#btn-play'); await page.waitForTimeout(600);
    const cd0 = await page.evaluate(() => ({ popup: !!document.getElementById('calendar'), dot: !!document.getElementById('dot-quests') }));
    await page.click('#wm-quests'); await page.waitForSelector('#hub-panel');
    const cd = { ...cd0, daily: await page.evaluate(() => !!document.getElementById('dot-daily')) };
    ok(!cd.popup && cd.dot && cd.daily, 'daily calendar: no pop-up; red dot on QUESTS and on its DAILY button', JSON.stringify(cd));
    await page.click('#hub-calendar'); await page.waitForSelector('#calendar');
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '60-calendar.png') });
    const g0 = await page.evaluate(() => window.__dd.save.currency.gold);
    await page.click('#cal-claim'); await page.waitForTimeout(200);
    ok(await page.evaluate((g) => window.__dd.save.currency.gold > g && window.__dd.save.login.idx === 1, g0), 'claim day 1 from the calendar');
    await page.click('#cal-close'); await page.waitForTimeout(150);
    ok(await page.evaluate(() => !document.getElementById('dot-daily')), 'DAILY dot clears once claimed');
    const tr = await page.evaluate(() => ({ ev: !!document.getElementById('ev-banner'), q: document.querySelectorAll('#quests .q-row').length, streak: !!document.getElementById('hub-streak'), timer: /\d/.test(document.getElementById('ev-timer').textContent), fit: document.querySelector('.hub-content').scrollHeight <= document.querySelector('.hub-content').clientHeight + 2 }));
    ok(tr.ev && tr.timer && tr.q === 5 && tr.streak, 'Quests panel: event banner + countdown, 3 dailies + bonus chest + weekly; streak flame in the top bar', JSON.stringify(tr));
    ok(tr.fit, 'Quests panel fits without scrolling');
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '61-quests-live.png') });
    await page.click('#panel-close'); await page.waitForTimeout(100);
    const dots = await page.evaluate(() => ({ town: !!document.querySelector('#dot-town'), shop: window.__dd.LO.claimables(window.__dd.save).shop }));
    ok(dots.town && dots.shop, 'red dot on TOWN (Shop gift ready)', JSON.stringify(dots));
    // Gear stats
    await page.evaluate(() => window.__dd.openPanel('gear')); await page.waitForTimeout(150);
    ok(await page.evaluate(() => !!document.getElementById('stat-hp')), 'stats live in the Gear panel');
    await page.click('#panel-close');
    // Event track
    await page.click('#wm-quests'); await page.click('#ev-banner'); await page.waitForSelector('#event-track');
    ok(await page.evaluate(() => document.querySelectorAll('#event-track .evt-m').length === 5), 'event track shows 5 milestones');
    await page.click('#ev-close'); await page.click('#panel-close');
    // Pass
    await page.click('#wm-pass'); await page.waitForTimeout(200);
    const n0 = await page.evaluate(() => window.__dd.save.currency.nuggets);
    await page.click('#pass-skip'); await page.waitForTimeout(100);
    await page.click('#pass-premium'); await page.waitForTimeout(150);
    const pt = await page.evaluate(() => ({ tier: document.getElementById('pass-tier').textContent, nug: window.__dd.save.currency.nuggets, prem: window.__dd.save.pass.premium, cells: document.querySelectorAll('#pass-track [id^="pass-f-"]').length, timer: /\d/.test(document.getElementById('pass-timer').textContent) }));
    ok(/1/.test(pt.tier) && pt.prem && pt.nug === n0 - 25 - 300 && pt.cells === 30 && pt.timer, 'Pass panel: skip a tier (25), unlock premium (300), 30 tiers, season countdown', JSON.stringify(pt));
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '62-pass.png') });
    await page.click('#pass-claimall'); await page.waitForTimeout(150);
    ok(await page.evaluate(() => window.__dd.save.pass.free.includes(1) && window.__dd.save.pass.prem.includes(1)), 'CLAIM ALL takes tier 1 free + premium');
    // Shop
    await page.click('#panel-close'); await page.evaluate(() => window.__dd.openPanel('shop')); await page.waitForTimeout(200);
    const so = await page.evaluate(() => ({ was: !!document.querySelector('.shop-offer s, .shop-offer .so-was'), timer: /\d/.test(document.getElementById('offer-timer').textContent), seen: window.__dd.save.shop.seen, cards: ['freeze', 'exchange', 'pass'].every((k) => !!document.getElementById('shop-' + k)), horses: !!document.getElementById('shop-horses') }));
    ok(so.was && so.timer && so.seen && so.cards && !so.horses, 'Shop: limited offer with "was" price + countdown; freeze, exchange, pass (no horses)', JSON.stringify(so));
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '63-shop.png') });
    await page.click('#gift-claim'); await page.waitForTimeout(150);
    ok(await page.evaluate(() => !!document.getElementById('gift-timer') && !window.__dd.LO.claimables(window.__dd.save).shop), 'claim the free gift: 4-hour countdown, Shop dot clears');
    const fr = await page.evaluate(() => window.__dd.save.streak.freezes);
    await page.click('#shop-freeze .px-btn'); await page.waitForTimeout(100);
    ok(await page.evaluate((f) => window.__dd.save.streak.freezes === f + 1, fr), 'buy a Streak Freeze in the Shop');
    // Trophies
    await page.click('#panel-close'); await page.click('#wm-quests'); await page.click('#hub-trophies'); await page.waitForTimeout(200);
    const tro = await page.evaluate(() => ({ n: document.querySelectorAll('[id^="ach-row-"]').length, first: !!document.querySelector('#ach-first:not([disabled])') }));
    ok(tro.n >= 15 && tro.first, 'Trophies: achievements list, FIRST BOUNTY claimable', JSON.stringify(tro));
    const an = await page.evaluate(() => window.__dd.save.currency.nuggets);
    await page.click('#ach-first'); await page.waitForTimeout(100);
    ok(await page.evaluate((n) => window.__dd.save.currency.nuggets === n + 10, an), 'claim an achievement for nuggets');
    await page.click('#tro-rec'); await page.waitForTimeout(100);
    ok(await page.evaluate(() => /LONGEST STREAK/i.test(document.getElementById('records').textContent) && /FASTEST BOSS/i.test(document.getElementById('records').textContent)), 'Records: best bounty, most kills, fastest boss, longest streak');
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '64-records.png') });
    await page.click('#trophies-back'); await page.waitForTimeout(100);
    // App badge: off by default, on from Settings
    const b0 = await page.evaluate(() => window.__badge.filter((x) => x > 0).length);
    await page.evaluate(() => { document.getElementById('hub-menu').click(); }); await page.click('#btn-settings'); await page.waitForTimeout(150);
    await page.click('#set-badge button[data-v="true"]'); await page.waitForTimeout(200);
    const bd = await page.evaluate(() => ({ on: window.__dd.save.settings.badge, last: window.__badge[window.__badge.length - 1] }));
    ok(b0 === 0 && bd.on && bd.last > 0, 'app badge: off until turned on in Settings, then shows the claimable count', JSON.stringify({ b0, ...bd }));
    await page.click('#settings-back').catch(() => page.keyboard.press('Escape')); await page.waitForTimeout(150);
    // A run: streak + quests + pass on the results screen
    await page.evaluate(() => window.__dd.openHub('trail')); await page.waitForTimeout(150);
    await page.evaluate(() => { window.__dd.save.quests.daily[0] = { id: 'stage', t: 'stage', mode: 'max', n: 5, p: 0, claimed: false }; });
    await page.click('#btn-ride'); await page.waitForFunction(() => window.__dd.bounty, null, { timeout: 5000 });
    // walkable Saloon
    await page.evaluate(() => window.__dd.cheat({ stage: 2 })); await page.waitForSelector('#saloon', { timeout: 6000 });
    await page.evaluate(() => { const B = window.__dd.bounty; B.build.gold = 500; B.build.hp = 20; B.hud.render(); });
    await page.waitForTimeout(300);
    const sr = await page.evaluate(() => ({ mode: window.__dd.bounty.mode, room: !!window.__dd.bounty.room, station: !!document.getElementById('saloon-station'), canPause: window.__dd.bounty.canPause, noRide: !document.getElementById('sal-go') && !!document.getElementById('sal-bag') }));
    ok(sr.mode === 'saloon' && sr.room && !sr.station && sr.canPause && sr.noRide, 'Saloon is a room you walk around (no menu until you walk up to something; leave by the doors only)', JSON.stringify(sr));
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '65-saloon-room.png') });
    // walk with the touch joystick
    const p0 = await page.evaluate(() => ({ ...window.__dd.bounty.room.p }));
    const jb = await page.evaluate(() => { const L = window.__dd.bounty.layout, sc = window.__dd.state.scale; return { x: L.fixedBase.x * sc, y: L.fixedBase.y * sc, r: L.joyR * sc }; });
    await touch(page, 'down', 21, jb.x, jb.y); await touch(page, 'move', 21, jb.x - jb.r, jb.y);
    await page.waitForTimeout(500);
    await touch(page, 'up', 21, jb.x - jb.r, jb.y);
    const p1 = await page.evaluate(() => ({ ...window.__dd.bounty.room.p }));
    ok(p1.x < p0.x - 15, 'joystick walks the cowboy around the Saloon', `${p0.x.toFixed(0)} -> ${p1.x.toFixed(0)}`);
    for (const [id, check] of [['bar', '#sal-heal'], ['table', '#sal-mystery'], ['trader', '#sal-perk-0']]) {
      await page.evaluate((id) => window.__dd.saloonGo(id), id); await page.waitForTimeout(200);
      const st = await page.evaluate((c) => ({ open: !!document.getElementById('saloon-station'), btn: !!document.querySelector(c), ov: !!window.__dd.bounty.overlay, inp: window.__dd.bounty.input.enabled, pause: window.__dd.bounty.canPause }), check);
      ok(st.open && st.btn && st.ov && !st.inp && !st.pause, `walk up to the ${id}: its menu pops up, movement stops`, JSON.stringify(st));
      if (id === 'bar') {
        const hp0 = await page.evaluate(() => window.__dd.bounty.build.hp);
        await page.click('#sal-heal'); await page.waitForTimeout(100);
        const hb = await page.evaluate(() => ({ hp: window.__dd.bounty.build.hp, hud: document.getElementById('sal-gold').textContent, gold: window.__dd.bounty.build.gold }));
        ok(hb.hp > hp0 && hb.hud === '$' + hb.gold, 'bartender heals; the room HUD gold updates', JSON.stringify(hb));
        if (shotsDir) await snap(page, { path: path.join(shotsDir, '66-saloon-bar.png') });
      }
      if (id === 'trader' && shotsDir) await snap(page, { path: path.join(shotsDir, '67-saloon-trader.png') });
      await page.click('#sal-back'); await page.waitForTimeout(150);
      const bk = await page.evaluate(() => ({ open: !!document.getElementById('saloon-station'), inp: window.__dd.bounty.input.enabled }));
      ok(!bk.open && bk.inp, `BACK closes the ${id} menu and you can walk again`);
      await page.waitForTimeout(150);
      ok(await page.evaluate(() => !document.getElementById('saloon-station')), `standing still at the ${id} doesn't reopen it`);
    }
    await page.evaluate(() => window.__dd.saloonGo('door')); await page.waitForSelector('#sal-ride', { timeout: 2000 });
    await page.click('#sal-back'); await page.waitForTimeout(100);
    await page.evaluate(() => window.__dd.saloonGo('door')); await page.waitForSelector('#sal-ride', { timeout: 2000 });
    await page.click('#sal-ride'); await page.waitForTimeout(300);
    ok(await page.evaluate(() => window.__dd.bounty.index === 3 && !document.getElementById('saloon') && !window.__dd.bounty.room), 'walk out the batwing doors: RIDE ON to stage 4');
    // win the bounty -> results
    await page.waitForFunction(() => window.__dd.run && window.__dd.bounty.index === 3, null, { timeout: 8000 });
    await page.evaluate(() => { window.__dd.cheat({ god: true }); window.__dd.cheat({ time: 0.3 }); });
    for (let i = 0; i < 80 && !(await page.$('#results')); i++) { if (await page.$('#perk-pick')) await page.click('#pick-0').catch(() => {}); await page.waitForTimeout(150); }
    await page.waitForSelector('#results', { timeout: 5000 });
    await page.waitForTimeout(2600);
    const rs = await page.evaluate(() => ({ live: !!document.getElementById('res-live'), quests: !!document.getElementById('res-quests'), streak: window.__dd.save.streak.n, last: window.__dd.last && window.__dd.last.live, burst: !!document.getElementById('streak-burst') }));
    ok(rs.live && rs.quests && rs.streak === 1 && rs.last && rs.last.pass.gain > 0 && rs.last.event.gain > 0, 'results: pass XP bar, event points, quest progress, streak started', JSON.stringify({ ...rs, last: !!rs.last }));
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '68-results-live.png') });
    ok(errs.length === 0, 'no console errors', errs.join('\n'));
    await ctx.close();
  }

  console.log('\nLoading screens (real timing, iPhone landscape)');
  if (want(11)) {
    const ctx = await browser.newContext(IPHONE);
    await ctx.addInitScript(`if (!localStorage.getItem('deadeye.save')) localStorage.setItem('deadeye.save', JSON.stringify({ schema: 8, tutorial: { firstRunDone: true }, currency: { gold: 9000, nuggets: 300 }, progress: { bounty: 36, won: true, at: 36 }, records: { totalRuns: 60, bestBounty: 36, bountiesWon: 36 } }));`);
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
    // 8: Ride Into Legend (stop 36 card, after Hollow Jack)
    await page.click('#btn-legend-map'); await page.click('#legend-confirm-yes'); await page.click('#legend-confirm2-yes'); await page.waitForTimeout(300);
    const l8 = await page.evaluate(() => ({ st: window.__dd.loading(), B: window.__dd.save.progress.bounty }));
    ok(l8.st && l8.B === 1, 'Ride Into Legend: reset saved, loading screen while it settles', JSON.stringify(l8));
    await page.waitForFunction(() => !window.__dd.loading() && window.__dd.hub.card === 1, null, { timeout: 9000 });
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
    // 17: before the boss (stop 6: fight, saloon, boss)
    await page.evaluate(() => { window.__dd.save.progress.bounty = 6; window.__dd.showStop(6); });
    await page.click('#btn-ride'); await page.waitForFunction(() => !window.__dd.loading() && window.__dd.state.inRun, null, { timeout: 9000 });
    await page.evaluate(() => window.__dd.cheat({ stage: 2 })); await page.waitForTimeout(400);
    const l17 = await page.evaluate(() => ({ st: window.__dd.loading(), mode: window.__dd.bounty.mode, canPause: window.__dd.bounty.canPause, stage: !!window.__dd.run }));
    ok(l17.st && l17.st.kind === 'boss' && l17.st.boss === 'bart' && /BART/.test(l17.st.tip) && l17.mode === 'loading' && !l17.canPause && !l17.stage, 'before the boss: WANTED poster loading screen with a boss tip (no pausing)', JSON.stringify(l17));
    if (shotsDir) { await page.waitForTimeout(900); await snap(page, { path: path.join(shotsDir, '82-loading-boss.png') }); }
    await page.waitForFunction(() => !window.__dd.loading() && window.__dd.run && window.__dd.run.boss, null, { timeout: 9000 });
    ok(true, 'boss fight starts after the poster');
    await page.evaluate(() => window.__dd.bounty.quit()); await page.waitForSelector('#results'); await page.waitForTimeout(300);
    await page.click('#res-menu'); await page.waitForFunction(() => !window.__dd.loading() && document.getElementById('hub') && !document.getElementById('results'), null, { timeout: 9000 });
    // 7: import a save
    await page.click('#hub-menu'); await page.click('#btn-save'); await page.waitForTimeout(200);
    const data = await page.evaluate(() => JSON.stringify({ app: 'deadeye-drifter-save', schema: 7, exportedAt: Date.now(), data: { ...window.__dd.save, currency: { gold: 4242, nuggets: 1 } } }));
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
        return { fresh: S.migrate({ schema: 7 }).tutorial.tips, vet: S.migrate({ schema: 6, records: { totalRuns: 4 }, tutorial: { firstRunDone: true } }).tutorial.tips,
          kept: S.migrate({ schema: 7, records: { totalRuns: 9 }, tutorial: { firstRunDone: true, tips: { elite: 1 } } }).tutorial.tips, def: S.defaultSave().tutorial.tips };
      });
      ok(JSON.stringify(m.fresh) === '{}' && m.vet.veteran && !m.kept.veteran && m.kept.elite && JSON.stringify(m.def) === '{}', 'save: tips list (new players see them, existing players skip them, seen ones kept)', JSON.stringify(m));
      // brand-new player: first run
      await page.waitForFunction(() => window.__dd && window.__dd.run && window.__dd.bounty.mode === 'stage', null, { timeout: 15000 });
      await page.waitForTimeout(300); await page.evaluate(() => window.__dd.cheat({ god: true }));
      await page.evaluate(() => window.__dd.run.addXp(window.__dd.run.b.xpNext + 1)); await page.waitForTimeout(500);
      const lv = await page.evaluate(() => ({ tip: document.querySelector('#tip-pop .px-title')?.textContent, pick: !!document.getElementById('perk-pick'), canPause: window.__dd.bounty.canPause, t: window.__dd.run.timeLeft }));
      await page.waitForTimeout(400);
      const t2 = await page.evaluate(() => window.__dd.run.timeLeft);
      ok(lv.tip === 'LEVEL UP!' && !lv.pick && !lv.canPause && t2 === lv.t, 'first level-up: LEVEL UP tip first (game paused, no pause menu), perk pick waits', JSON.stringify(lv));
      if (shotsDir) await snap(page, { path: path.join(shotsDir, '85-tip-levelup.png') });
      await page.keyboard.press('Escape'); await page.waitForTimeout(300);
      ok(await page.evaluate(() => !document.getElementById('tip-pop') && !document.getElementById('pause') && !!document.getElementById('perk-pick')), 'Esc closes the tip (not the pause menu), then the perk pick opens');
      await page.evaluate(() => document.querySelector('#perk-pick .perk-card').click()); await page.waitForTimeout(200);
      await page.evaluate(() => window.__dd.run.spawnElite()); await page.waitForTimeout(300);
      ok(await page.evaluate(() => document.querySelector('#tip-pop .px-title')?.textContent === 'ELITE!'), 'first elite: ELITE tip');
      await page.click('#tip-ok'); await page.waitForTimeout(200);
      ok(await page.evaluate(() => !document.getElementById('tip-pop') && window.__dd.bounty.input.enabled && !window.__dd.bounty.overlay), 'GOT IT closes it and the run goes on');
      await page.evaluate(() => { window.__dd.run.spawnElite(); window.__dd.run.addXp(window.__dd.run.b.xpNext + 1); });
      await page.waitForFunction(() => document.getElementById('perk-pick') || document.getElementById('tip-pop'), null, { timeout: 4000 }).catch(() => {});
      ok(await page.evaluate(() => !document.getElementById('tip-pop') && !!document.getElementById('perk-pick')), 'each tip shows only once (2nd elite / level-up: no tip)');
      await page.evaluate(() => document.querySelector('#perk-pick .perk-card').click());
      await page.evaluate(() => window.__dd.run.spawnGolden()); await page.waitForTimeout(300);
      ok(await page.evaluate(() => document.querySelector('#tip-pop .px-title')?.textContent === 'GOLDEN BANDIT!'), 'first Golden Bandit: tip');
      await page.click('#tip-ok');
      await page.evaluate(() => window.__dd.cheat({ stage: 2 })); await page.waitForTimeout(800);
      ok(await page.evaluate(() => document.querySelector('#tip-pop .px-title')?.textContent === 'THE SALOON' && !window.__dd.bounty.input.enabled), 'first Saloon: walk-around tip (no walking until it closes)');
      if (shotsDir) await snap(page, { path: path.join(shotsDir, '86-tip-saloon.png') });
      await page.click('#tip-ok'); await page.waitForTimeout(200);
      ok(await page.evaluate(() => window.__dd.bounty.input.enabled && window.__dd.bounty.canPause), 'Saloon: walking again after GOT IT');
      const seen = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('deadeye.save')).tutorial.tips).sort().join(','));
      ok(seen === 'elite,golden,levelup,saloon', 'seen tips are saved', seen);
      ok(errs.length === 0, 'no console errors / failed requests', errs.join('\n'));
      await ctx.close();
    }
    // hub tabs: one tip per tab on the first visit; Settings brings them back
    {
      const ctx = await browser.newContext({ ...IPHONE, tips: true });
      await ctx.addInitScript(`if (!localStorage.getItem('deadeye.save')) localStorage.setItem('deadeye.save', JSON.stringify({ schema: 7, tutorial: { firstRunDone: true, tips: {} }, currency: { gold: 500, nuggets: 50 }, records: { totalRuns: 1 } }));`);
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
      for (const [t, want] of [['gear', 'GEAR'], ['upgrades', 'UPGRADES'], ['crates', 'CRATES'], ['pass', 'TRAIL PASS'], ['shop', 'SHOP'], ['quests', 'QUESTS'], ['till', 'SALOON TILL']]) {
        await page.evaluate((t) => window.__dd.openPanel(t), t); await page.waitForTimeout(200);
        tabs.push((await page.evaluate(() => document.querySelector('#tip-pop .px-title')?.textContent)) === want);
        await page.click('#tip-ok'); await page.click('#panel-close');
      }
      ok(tabs.every(Boolean), 'each panel has its tip on the first visit', tabs.join(','));
      await page.evaluate(() => window.__dd.openPanel('gear')); await page.waitForTimeout(200);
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
      await ctx.addInitScript(`if (!localStorage.getItem('deadeye.save')) localStorage.setItem('deadeye.save', JSON.stringify({ schema: 7, tutorial: { firstRunDone: true }, records: { totalRuns: 12 } }));`);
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
      const mk = (idx = 0, build = newBuild()) => { const s = new Stage({ bounty: 2, index: idx, def: E.STAGES[idx], build, settings: { shake: 'off', damageNumbers: true }, seed: 3, biome: 'desert', boss: 'bart' }); s.resize(426, 197, { l: 0, r: 0, t: 0, b: 0 }); s.input = { axis: () => ({ x: 0, y: 0 }), takeDash: () => false, joy: {}, lastKeyboard: 0 }; s.cheatGod = true; return s; };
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
      { const bld = newBuild(); bld.perks.push({ id: 'lasso', rarity: 0 }); const s = mk(0, bld); for (let i = 0; i < 30; i++) s.update(1 / 60);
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
      const mk = (B = 1, extra = {}) => { const s = new Stage({ bounty: B, index: 0, def: E.STAGES[0], build: newBuild(), settings: { shake: 'off', damageNumbers: true }, seed: 3, biome: 'desert', ...extra }); s.resize(426, 197, { l: 0, r: 0, t: 0, b: 0 }); s.input = { axis: () => ({ x: 0, y: 0 }), takeDash: () => false, joy: {}, lastKeyboard: 0 }; s.spawnT = 99; s.def = { ...s.def, interval: [99, 99] }; s.phase = 'play'; s.enemies.clear(); return s; };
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
          const d = F.FOES[id], n = F.AREAS.findIndex((a) => a.id === d.area) * 6 + 3, s = mkL(n);
          const e = s.spawnFoe(id, s.p.x + 70, s.p.y); e.spawnT = 1; s.S.range = 1; // hold fire: an unkillable foe would just get knocked back
          let hurt = 0, threat = 0; const h0 = s.hurtPlayer.bind(s), t0 = s.tickHurt.bind(s); s.hurtPlayer = (dd, ...a) => { hurt += dd; h0(dd, ...a); }; s.tickHurt = (dd, ...a) => { hurt += dd; t0(dd, ...a); };
          for (let i = 0; i < 60 * 8; i++) { e.hp = e.maxHp; s.b.hp = 1e6; s.p.inv = 0; s.update(1 / 60); threat = Math.max(threat, s.ebullets.n + s.hazards.n + s.zones.n); }
          o.foes[id] = { hp: e.maxHp, want: BAL.foeHp(d.tier, n), hurt: Math.round(hurt), threat };
        }
        { const s = mkL(3); const e = s.spawnFoe('bandit', s.p.x + 70, s.p.y, { elite: true }); o.elite2 = { r: e.maxHp / BAL.foeHp('normal', 3) }; }
        // bosses: one per area boss stop; each attacks; a kill ends in slow-mo + clear
        o.bosses2 = {};
        for (const [n, id] of [[6, 'bart'], [12, 'kate'], [18, 'undertaker'], [24, 'ironhorse'], [30, 'mossback'], [36, 'jack']]) {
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
    { const B = r.bosses2, ids = Object.keys(B); ok(ids.length === 6 && ids.every((id) => B[id].kind === 'boss' && B[id].type === id), 'boss stops 6/12/18/24/30/36: Bart, Kate, Undertaker, Iron Horse, Mossback, Hollow Jack', JSON.stringify(B));
      ok(ids.every((id) => B[id].hurt > 0 || B[id].threat > 0), 'every boss attacks', JSON.stringify(B));
      ok(ids.every((id) => B[id].phase === 'clear' && B[id].slow && /BOUNTY COMPLETE/.test(B[id].banner)), 'every boss: kill -> slow-mo + BOUNTY COMPLETE', JSON.stringify(B));
      ok(ids.every((id, i) => i === 0 || B[id].hp / B[id].up > B[ids[i - 1]].hp / B[ids[i - 1]].up), 'boss HP (per second it can be hit) rises stop by stop', ids.map((id) => B[id].hp).join(',')); }
    ok(errs.length === 0, 'no console errors / failed requests', errs.join('\n'));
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
      for (const B of [1, 5]) for (const idx of [0, 1, 3]) {
        let maxOn = 0, early = 0, kills = 0;
        for (let seed = 1; seed <= 2; seed++) {
          const info = F.stopInfo(B), st = MAP.stagesFor(B);
          const r = new Stage({ bounty: B, lvl: B, area: info.area, stages: st.length, index: idx, def: st[idx], build: newBuild(), settings: window.__dd.save.settings, seed, biome: info.area.ground });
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
    ok(dens.B1S1.kills >= 15, 'Stage 1: plenty to shoot (15+ kills with no perks; Normal foes take 4 hits)', String(dens.B1S1.kills));
    ok(Object.values(dens).every((d) => d.maxOn <= 21) && dens.B1S2.kills >= 15 && dens.B1S4.kills >= 15, 'all fight stages (Bounty 1 + 5): crowd stays readable (<= 21 on screen), plenty to shoot', JSON.stringify(dens));
    ok(dens.B5S1.kills >= 7, 'Bounty 5 stage 1: a fresh build still gets kills (enemies are tougher since 1.0.4)', String(dens.B5S1.kills));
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
    // Saloon: walk to the bar with the keyboard, Esc backs out of its menu
    await page.evaluate(() => window.__dd.cheat({ stage: 2 })); await page.waitForSelector('#saloon', { timeout: 6000 }); await page.waitForTimeout(200);
    const hold = async (keys, ms) => { for (const k of keys) await page.keyboard.down(k); await page.waitForTimeout(ms); for (const k of keys) await page.keyboard.up(k); };
    const walkTo = async (target) => {
      for (let i = 0; i < 40; i++) {
        const st = await page.evaluate((t) => { const R = window.__dd.bounty.room, g = R.g, p = R.p; const tx = (g.bar.x0 + g.bar.x1) / 2 + 10; return { open: !!document.getElementById('saloon-station'), dx: tx - p.x, dy: g.floorTop + 4 - p.y, tableBlock: Math.abs(p.x - g.table.x) < g.table.rx + 16 && p.y > g.table.y - 6, leftOfTable: p.x < g.table.x }; }, target);
        if (st.open) return true;
        const keys = [];
        if (Math.abs(st.dx) > 4) keys.push(st.dx < 0 ? 'ArrowLeft' : 'ArrowRight');
        if (st.dy < -2 && Math.abs(st.dx) < 20) { // along the floor first, then up to the bar (not past the trader)
          if (!st.tableBlock) keys.push('ArrowUp');
          else if (!keys.length) keys.push(st.leftOfTable ? 'ArrowLeft' : 'ArrowRight'); // step out from under the card table
        }
        await hold(keys, 120);
      }
      return false;
    };
    ok(await walkTo('bar') && await page.evaluate(() => !!document.querySelector('#saloon-station.station-bar')), 'desktop: walk up to the bar with the arrow keys and its menu opens');
    if (shotsDir) await snap(page, { path: path.join(shotsDir, '21-desktop-saloon.png') });
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    ok(await page.evaluate(() => !document.getElementById('saloon-station') && !document.getElementById('pause') && window.__dd.bounty.input.enabled), 'Esc closes the station menu (not the pause menu)');
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    ok(!!(await page.$('#pause')), 'Esc pauses inside the Saloon');
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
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
