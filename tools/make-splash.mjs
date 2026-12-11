#!/usr/bin/env node
// Renders the iOS launch screens (apple-touch-startup-image) for each iPhone size,
// landscape and portrait: sunset sky, the cowboy-face icon and the title logo.
// Writes splash/*.png and rewrites the <link rel="apple-touch-startup-image"> block in index.html.
//   node tools/make-splash.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// [device-width, device-height] in CSS points (portrait), pixel ratio
const DEVICES = [
  [440, 956, 3], // 16 Pro Max
  [402, 874, 3], // 16 Pro
  [430, 932, 3], // 15/14 Pro Max, 15/16 Plus
  [393, 852, 3], // 15/16, 15/14 Pro
  [428, 926, 3], // 13/12 Pro Max, 14 Plus
  [390, 844, 3], // 14, 13, 12 (+ Pro)
  [375, 812, 3], // 13/12 mini, 11 Pro, XS, X
  [414, 896, 3], // 11 Pro Max, XS Max
  [414, 896, 2], // 11, XR
  [375, 667, 2], // SE 2/3, 8
];

const srv = await serve(root, 8098);
const browser = await chromium.launch();
const outDir = path.join(root, 'splash');
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
const links = [];
for (const [dw, dh, dpr] of DEVICES) {
  for (const land of [true, false]) {
    const w = land ? dh : dw, h = land ? dw : dh;
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
    await page.goto('http://localhost:8098/index.html');
    await page.evaluate((land) => {
      document.head.querySelectorAll('script').forEach((s) => s.remove());
      document.body.className = '';
      document.body.innerHTML = `
        <div id="sp" style="position:fixed;inset:0;display:flex;flex-direction:${land ? 'row' : 'column'};align-items:center;justify-content:center;gap:${land ? '6vh' : '5vh'};
          background:linear-gradient(#2a1540 0.0% 10.0%,#3e1c4e 10.0% 20.0%,#552455 20.0% 30.0%,#6e2c58 30.0% 40.0%,#8a3656 40.0% 50.0%,#a84450 50.0% 60.0%,#c8584a 60.0% 70.0%,#dc7048 70.0% 80.0%,#ea8a4c 80.0% 90.0%,#f0a050 90.0% 100.0%)">
          <img src="icons/icon-512.png" style="width:${land ? '34vh' : '42vw'};height:auto;image-rendering:pixelated;box-shadow:0 0 0 4px #1a0f0a, 8px 8px 0 4px rgba(26,15,10,.5)">
          <div class="logo" style="font-size:${land ? '7.5vh' : '8vw'}"><span>DEADEYE</span><span>DRIFTER</span></div>
        </div>`;
    }, land);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => document.querySelector('#sp img').complete);
    const name = `splash-${w * dpr}x${h * dpr}.png`;
    await page.screenshot({ path: path.join(outDir, name) });
    await page.close();
    links.push(`<link rel="apple-touch-startup-image" media="(device-width: ${dw}px) and (device-height: ${dh}px) and (-webkit-device-pixel-ratio: ${dpr}) and (orientation: ${land ? 'landscape' : 'portrait'})" href="splash/${name}">`);
  }
}
await browser.close(); srv.close();

const idx = path.join(root, 'index.html');
let html = fs.readFileSync(idx, 'utf8');
const block = '<!--SPLASH-START-->\n' + links.join('\n') + '\n<!--SPLASH-END-->';
if (html.includes('<!--SPLASH-START-->')) html = html.replace(/<!--SPLASH-START-->[\s\S]*?<!--SPLASH-END-->/, block);
else html = html.replace(/(<link rel="apple-touch-icon"[^>]*>)/, `$1\n${block}`);
fs.writeFileSync(idx, html);
console.log(`${links.length} launch screens written to splash/`);
