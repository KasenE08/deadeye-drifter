#!/usr/bin/env node
// Renders the app icon from code (js/gallery/uikit.js renderIcon) to PNGs.
//   node tools/make-icons.mjs [styleId]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const styleId = process.argv[2] || 'snes';
const srv = await serve(root, 8097);
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto('http://localhost:8097/gallery.html');
const out = await page.evaluate(async (id) => {
  const { styleById } = await import('/js/data/styles.js');
  const { renderIcon } = await import('/js/gallery/uikit.js');
  const st = styleById(id);
  const res = {};
  for (const [name, size] of [['icon-512', 512], ['icon-192', 192], ['apple-touch-icon', 180]]) {
    // render at an integer multiple of 32 then fit, to keep pixels crisp
    const big = renderIcon(st, Math.ceil(size / 32) * 32);
    const c = document.createElement('canvas'); c.width = size; c.height = size;
    const x = c.getContext('2d'); x.imageSmoothingEnabled = size % 32 !== 0; x.drawImage(big, 0, 0, size, size);
    res[name] = c.toDataURL('image/png');
  }
  return res;
}, styleId);
fs.mkdirSync(path.join(root, 'icons'), { recursive: true });
for (const [name, data] of Object.entries(out)) fs.writeFileSync(path.join(root, 'icons', name + '.png'), Buffer.from(data.split(',')[1], 'base64'));
await browser.close(); srv.close();
console.log('icons written for style', styleId);
