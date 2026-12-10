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

const IPHONE = { viewport: { width: 852, height: 393 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: devices['iPhone 15 Pro'] ? devices['iPhone 15 Pro'].userAgent : undefined };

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
    ok(r.mig.schema === 1 && r.mig.sfx === 0.1 && r.mig.music === 0.6 && r.mig.created === 5, 'migrate fills defaults, keeps data', JSON.stringify(r.mig));
    ok(r.newer === 'threw', 'migrate rejects newer schema');
    ok(r.garbage === 'threw', 'migrate rejects non-object');
    ok(r.backups === 3 && r.backupNewest, 'rolling backups capped at 3, newest first', String(r.backups));
    ok(r.fallback, 'corrupt save falls back to backup');
    ok(r.fresh, 'empty storage gives fresh save');
    ok(r.ver.app === r.ver.json && r.ver.json === r.ver.sw && r.ver.top === r.ver.json, 'versions match (version.js / version.json / sw.js / changelog)', JSON.stringify(r.ver));
    ok(r.assets.n > 10 && r.assets.missing.length === 0, `all ${r.assets.n} precached assets exist`, JSON.stringify(r.assets.missing));
    ok(errs.length === 0, 'unit page: no console errors', errs.join('\n'));
    await ctx.close();
  }

  /* ---------------- iPhone landscape ---------------- */
  console.log('\niPhone landscape 852x393');
  {
    const ctx = await browser.newContext(IPHONE);
    const page = await ctx.newPage();
    const errs = watch(page, 'iphone');
    await page.goto(BASE);
    await page.waitForFunction(() => navigator.serviceWorker.controller || window.__swReady, null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(800);
    const vis = await page.evaluate(() => ({
      logo: !!document.querySelector('.logo') && document.querySelector('.logo').getBoundingClientRect().width > 50,
      rotate: getComputedStyle(document.getElementById('rotate')).display,
      ver: document.getElementById('ver').textContent,
      bg: document.getElementById('bg').width + 'x' + document.getElementById('bg').height,
      overflow: document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight,
      sw: !!navigator.serviceWorker.controller,
      save: !!localStorage.getItem('deadeye.save'),
    }));
    ok(vis.logo, 'title logo visible');
    ok(vis.rotate === 'none', 'rotate screen hidden in landscape');
    ok(/^v\d/.test(vis.ver), 'version shown in corner', vis.ver);
    ok(vis.bg === '426x197', 'backdrop canvas integer-scaled to ~196px high', vis.bg);
    ok(vis.overflow, 'no page overflow/scroll');
    ok(vis.save, 'save written on boot');
    if (shotsDir) await page.screenshot({ path: path.join(shotsDir, '01-title-iphone.png') });
    // What's New + manual check
    await page.click('#btn-news');
    await page.waitForSelector('#whats-new');
    if (shotsDir) await page.screenshot({ path: path.join(shotsDir, '02-whats-new.png') });
    await page.click('#whats-new .px-btn');
    await page.click('#btn-check');
    await page.waitForSelector('#toast.show', { timeout: 5000 }).catch(() => {});
    const toastTxt = await page.textContent('#toast').catch(() => '');
    ok(/up to date/i.test(toastTxt), 'manual check says up to date', toastTxt);
    // touch tap works on gallery link
    await page.tap('#btn-gallery');
    await page.waitForURL(/gallery\.html/);
    ok(true, 'tap navigates to gallery');
    ok(errs.length === 0, 'no console errors / failed requests', errs.join('\n'));
    await ctx.close();
  }

  /* ---------------- portrait ---------------- */
  console.log('\nPortrait');
  {
    const ctx = await browser.newContext({ ...IPHONE, viewport: { width: 393, height: 852 } });
    const page = await ctx.newPage();
    const errs = watch(page, 'portrait');
    await page.goto(BASE);
    await page.waitForTimeout(1200);
    const d = await page.evaluate(() => getComputedStyle(document.getElementById('rotate')).display);
    ok(d === 'flex', 'rotate-your-phone screen shown in portrait', d);
    if (shotsDir) await page.screenshot({ path: path.join(shotsDir, '03-rotate-portrait.png') });
    ok(errs.length === 0, 'no errors', errs.join('\n'));
    await ctx.close();
  }

  /* ---------------- desktop ---------------- */
  console.log('\nDesktop 1280x800');
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    const errs = watch(page, 'desktop');
    await page.goto(BASE);
    await page.waitForTimeout(1200);
    const d = await page.evaluate(() => ({ rotate: getComputedStyle(document.getElementById('rotate')).display, bg: document.getElementById('bg').height }));
    ok(d.rotate === 'none', 'no rotate screen on desktop');
    ok(d.bg >= 180 && d.bg <= 216, 'desktop backdrop height in 180-216', String(d.bg));
    await page.keyboard.press('Space'); await page.keyboard.press('ArrowLeft');
    if (shotsDir) await page.screenshot({ path: path.join(shotsDir, '04-title-desktop.png') });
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
    const v1 = path.join(tmp, 'v1'), v2 = path.join(tmp, 'v2');
    fs.cpSync(root, v1, { recursive: true, filter: (s) => !s.includes('.git') && !s.includes('node_modules') });
    fs.cpSync(v1, v2, { recursive: true });
    const cur = JSON.parse(fs.readFileSync(path.join(v1, 'version.json'), 'utf8')).version;
    const next = cur.split('.').map((n, i) => (i === 2 ? +n + 1 : n)).join('.');
    const vj = JSON.parse(fs.readFileSync(path.join(v2, 'version.json'), 'utf8'));
    vj.version = next; vj.changelog.unshift({ version: next, date: '2026-12-10', notes: ['Test update note'] });
    fs.writeFileSync(path.join(v2, 'version.json'), JSON.stringify(vj));
    fs.writeFileSync(path.join(v2, 'js/version.js'), `export const APP_VERSION = '${next}';\n`);
    fs.writeFileSync(path.join(v2, 'sw.js'), fs.readFileSync(path.join(v2, 'sw.js'), 'utf8').replace(/const VERSION = '[^']+'/, `const VERSION = '${next}'`));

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
    // put a marker in the save
    await page.evaluate(() => { const s = window.__dd.save; s.settings.sfx = 0.33; s.marker = 'keep-me'; window.__dd.Save.save(s); });

    // ---- deploy v2 while app is open, mid-run first ----
    us.dir = v2;
    await page.evaluate(() => window.__dd.setInRun(true));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // "came back to foreground"
    await page.waitForSelector('#update-banner', { timeout: 30000 }).catch(() => {});
    const banner = await page.$('#update-banner');
    ok(!!banner, 'mid-run: banner shown instead of pop-up');
    ok(!(await page.$('#update-popup')), 'mid-run: no pop-up');
    if (shotsDir && banner) await page.screenshot({ path: path.join(shotsDir, '05-update-banner-midrun.png') });

    // ---- second context: plain foreground check shows pop-up ----
    const page2 = await ctx.newPage();
    await page.close();
    const errs2 = watch(page2, 'update2');
    await page2.goto(U);
    await page2.waitForSelector('#update-popup', { timeout: 30000 }).catch(() => {});
    const popup = await page2.$('#update-popup');
    ok(!!popup, 'launch with old SW: UPDATE READY pop-up appears');
    const title = popup ? await page2.textContent('#update-popup .px-title') : '';
    ok(title.includes('UPDATE READY') && title.includes('v' + next), 'pop-up title shows new version', title);
    const notes = popup ? await page2.textContent('#update-popup .upd-notes') : '';
    ok(notes.includes('Test update note'), 'pop-up lists changelog');
    if (shotsDir && popup) await page2.screenshot({ path: path.join(shotsDir, '06-update-popup.png') });
    // LATER closes it
    await page2.click('#upd-later');
    ok(!(await page2.$('#update-popup')), 'LATER dismisses');
    // manual check re-offers
    await page2.evaluate(() => window.__dd.check({ manual: true }));
    await page2.waitForSelector('#update-popup', { timeout: 15000 });
    ok(true, 'manual check re-offers pop-up');
    // UPDATE NOW -> reload into new version
    await Promise.all([page2.waitForNavigation({ timeout: 20000 }), page2.click('#upd-now')]);
    await page2.waitForFunction((n) => document.getElementById('ver') && document.getElementById('ver').textContent === 'v' + n, next, { timeout: 15000 }).catch(() => {});
    const after = await page2.textContent('#ver');
    ok(after === 'v' + next, `UPDATE NOW reloads into v${next}`, after);
    const saveAfter = await page2.evaluate(() => ({ m: window.__dd.save.marker, sfx: window.__dd.save.settings.sfx, last: window.__dd.save.lastSeenVersion }));
    ok(saveAfter.m === 'keep-me' && saveAfter.sfx === 0.33, 'save survives the update', JSON.stringify(saveAfter));
    ok(saveAfter.last === next, 'save migrated/stamped with new version');
    const cacheKeys = await page2.evaluate(() => caches.keys());
    ok(cacheKeys.length === 1 && cacheKeys[0] === 'deadeye-' + next, 'old cache deleted, new cache active', JSON.stringify(cacheKeys));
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
