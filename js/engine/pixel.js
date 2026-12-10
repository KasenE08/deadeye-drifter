// Pixel sprite engine.
// Sprites are authored as string rows of flat "material" characters. At build
// time each style turns them into finished pixel art:
//   1. per-material hue-shifted ramps + automatic light/shadow (top-left light)
//   2. outline pass (black / selective-colored / fixed color / none)
//   3. the style's grade (palette quantize, gradient map, tint ...)
// Results are cached per (style, sprite, variant).
import { makeRamp, hexToRgb, mix } from './color.js';

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0);
  return c;
}
export function ctx2d(c) {
  const x = c.getContext('2d', { willReadFrequently: false });
  x.imageSmoothingEnabled = false;
  return x;
}

// Reference materials. shade:false = drawn flat (details, emissive).
export const MATERIALS = {
  '0': { hex: '#1b1218', shade: false, ink: true },
  h: { hex: '#7a4b2a' }, j: { hex: '#3b2416' },
  s: { hex: '#e8a87c' }, e: { hex: '#24161a', shade: false },
  r: { hex: '#c63a2c' }, w: { hex: '#e2d6bb' }, v: { hex: '#5b3a29' },
  c: { hex: '#b07a45' }, a: { hex: '#5a3a22' }, y: { hex: '#f0c040' },
  p: { hex: '#46598a' }, P: { hex: '#33416a' }, b: { hex: '#6e3c25' }, B: { hex: '#4f2a1a' },
  m: { hex: '#a3acb6' }, x: { hex: '#8b5a2b' },
  z: { hex: '#ffffff', shade: false }, k: { hex: '#151018', shade: false },
  f: { hex: '#c88f57' }, u: { hex: '#efd5a8' }, n: { hex: '#2a1a14', shade: false },
  g: { hex: '#6f9a3a' }, l: { hex: '#d9c36a' }, q: { hex: '#ef5d7a', shade: false }, t: { hex: '#d8b880' },
  o: { hex: '#453234' }, i: { hex: '#d98a84' },
  R: { hex: '#d23f2c' }, Y: { hex: '#fff27a', shade: false, glow: true },
  G: { hex: '#bdb4a3' }, K: { hex: '#2e2832' }, S: { hex: '#c9d2da' },
  E: { hex: '#ff3b30', shade: false, glow: true }, C: { hex: '#5fd4ff', shade: false, glow: true },
  W: { hex: '#8a5a32' }, X: { hex: '#5d3a1f' }, // wood light / dark
  T: { hex: '#5a8a3a' }, U: { hex: '#8fbf58' }, // cactus
  D: { hex: '#9a8576' }, H: { hex: '#c9b8a6' }, // rock / bone
  F: { hex: '#ffb347', shade: false, glow: true }, // lantern flame
  L: { hex: '#e9e4d4' }, // light cloth / paper
};

const isEmpty = (c) => !c || c === '.' || c === ' ';

/** Parse rows -> {w,h,grid} padded to equal width. */
export function parseRows(rows) {
  const w = Math.max(...rows.map((r) => r.length));
  return { w, h: rows.length, grid: rows.map((r) => r.padEnd(w, '.')) };
}

/** Overlay rows b onto a ('.' in b is transparent). */
export function overlay(a, b, dx = 0, dy = 0) {
  const out = a.slice();
  b.forEach((row, y) => {
    const ty = y + dy;
    if (ty < 0 || ty >= out.length) return;
    const arr = out[ty].split('');
    for (let x = 0; x < row.length; x++) {
      const c = row[x];
      if (!isEmpty(c) && x + dx >= 0 && x + dx < arr.length) arr[x + dx] = c;
    }
    out[ty] = arr.join('');
  });
  return out;
}
/** Replace rows by index: {12: '....'} */
export function withRows(base, patch) {
  const out = base.slice();
  for (const [i, r] of Object.entries(patch)) out[+i] = r;
  return out;
}
/** Shift rows [from,to] down by dy (rows above `from` become blank). */
export function shiftDown(rows, from, to, dy) {
  const out = rows.slice();
  const blank = '.'.repeat(rows[0].length);
  for (let y = to; y >= from; y--) out[y + dy] = rows[y];
  for (let y = from; y < from + dy; y++) out[y] = blank;
  return out;
}
export function mirrorRows(rows) { return rows.map((r) => r.split('').reverse().join('')); }

const rampCache = new Map();
function rampFor(style, hex) {
  const k = style.id + hex;
  let r = rampCache.get(k);
  if (!r) { r = makeRamp(hex, style.ramp || {}); rampCache.set(k, r); }
  return r;
}

function matHex(style, ch, mats) {
  if (mats && mats[ch]) return mats[ch];
  if (style.mats && style.mats[ch]) return style.mats[ch];
  const m = MATERIALS[ch];
  return m ? m.hex : '#ff00ff';
}

const spriteCache = new Map();

/**
 * Build a sprite.
 * @param {string[]} rows
 * @param {object} style  art direction
 * @param {{key?:string, mats?:object, outline?:string|null, noOutline?:boolean, pad?:number, dither?:boolean}} o
 * @returns {{c:HTMLCanvasElement,w:number,h:number,pad:number}}
 */
export function buildSprite(rows, style, o = {}) {
  const ck = o.key ? style.id + '|' + o.key : null;
  if (ck && spriteCache.has(ck)) return spriteCache.get(ck);
  const pad = o.pad ?? 1;
  const { w, h, grid } = parseRows(rows);
  const W = w + pad * 2, H = h + pad * 2;
  const cv = makeCanvas(W, H);
  const cx = ctx2d(cv);
  const img = cx.createImageData(W, H);
  const d = img.data;
  const at = (x, y) => (y < 0 || y >= h || x < 0 || x >= w) ? '.' : grid[y][x];
  const levels = style.shade ?? 3;
  const ink = hexToRgb(style.ink || MATERIALS['0'].hex);
  const cols = new Array(W * H).fill(null);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = grid[y][x];
      if (isEmpty(c)) continue;
      const mat = MATERIALS[c] || {};
      let rgb;
      if (c === '0') rgb = ink;
      else if (mat.shade === false || levels === 0) rgb = hexToRgb(matHex(style, c, o.mats));
      else {
        const up = at(x, y - 1), dn = at(x, y + 1), lf = at(x - 1, y), rt = at(x + 1, y);
        const topE = isEmpty(up), leftE = isEmpty(lf), botE = isEmpty(dn), rightE = isEmpty(rt);
        let lv = 0;
        if (topE || leftE) lv += 1;
        if (botE || rightE) lv -= 1;
        const upMat = MATERIALS[up];
        if (!topE && up !== c && !(upMat && upMat.shade === false)) lv -= 1; // occlusion shadow
        if (levels >= 5) {
          if (topE && leftE) lv = 2;
          else if (botE && rightE && lv < 0) lv = -2;
        }
        const min = levels >= 5 ? -2 : -1, max = levels >= 5 ? 2 : (levels === 2 ? 0 : 1);
        lv = Math.max(min, Math.min(max, lv));
        rgb = rampFor(style, matHex(style, c, o.mats))[lv + 2];
      }
      cols[(y + pad) * W + (x + pad)] = rgb;
    }
  }

  // outline pass
  const mode = o.noOutline ? 'none' : (o.outline || style.outline || 'black');
  if (mode !== 'none') {
    const fixed = mode.startsWith('#') ? hexToRgb(mode) : null;
    const filled = (x, y) => x >= pad && y >= pad && x < w + pad && y < h + pad && !isEmpty(grid[y - pad][x - pad]);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (filled(x, y)) continue;
        const nb = [[x, y + 1], [x, y - 1], [x - 1, y], [x + 1, y]].find(([a, b]) => filled(a, b));
        if (!nb) continue;
        let rgb;
        if (fixed) rgb = fixed;
        else if (mode === 'selective') {
          const ch = grid[nb[1] - pad][nb[0] - pad];
          const base = (MATERIALS[ch] && MATERIALS[ch].shade === false) ? ink : rampFor(style, matHex(style, ch, o.mats))[0];
          rgb = mix(base, ink, 0.55);
        } else rgb = ink;
        cols[y * W + x] = rgb;
      }
    }
  }

  const grade = style.grade;
  for (let i = 0; i < cols.length; i++) {
    const c = cols[i];
    if (!c) continue;
    const x = i % W, y = (i / W) | 0;
    const g = grade ? grade(c[0] | 0, c[1] | 0, c[2] | 0, x, y, !!o.dither) : c;
    d[i * 4] = g[0]; d[i * 4 + 1] = g[1]; d[i * 4 + 2] = g[2]; d[i * 4 + 3] = 255;
  }
  cx.putImageData(img, 0, 0);
  const spr = { c: cv, w: W, h: H, pad };
  if (ck) spriteCache.set(ck, spr);
  return spr;
}

const flipCache = new WeakMap();
export function flipped(spr) {
  let f = flipCache.get(spr);
  if (!f) {
    const c = makeCanvas(spr.w, spr.h);
    const x = ctx2d(c);
    x.translate(spr.w, 0); x.scale(-1, 1); x.drawImage(spr.c, 0, 0);
    f = { ...spr, c };
    flipCache.set(spr, f);
  }
  return f;
}

const tintCache = new WeakMap();
/** Solid-color silhouette (hit flash, shadows). */
export function silhouette(spr, color) {
  let m = tintCache.get(spr);
  if (!m) { m = new Map(); tintCache.set(spr, m); }
  let s = m.get(color);
  if (!s) {
    const c = makeCanvas(spr.w, spr.h);
    const x = ctx2d(c);
    x.drawImage(spr.c, 0, 0);
    x.globalCompositeOperation = 'source-in';
    x.fillStyle = color; x.fillRect(0, 0, spr.w, spr.h);
    s = { ...spr, c };
    m.set(color, s);
  }
  return s;
}

/** Run a style's grade over a whole canvas (backgrounds). */
export function gradeCanvas(cv, style, { dither = true } = {}) {
  const grade = style.bgGrade || style.grade;
  if (!grade) return cv;
  const cx = ctx2d(cv);
  const img = cx.getImageData(0, 0, cv.width, cv.height);
  const d = img.data, W = cv.width;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    const p = i >> 2;
    const g = grade(d[i], d[i + 1], d[i + 2], p % W, (p / W) | 0, dither);
    d[i] = g[0]; d[i + 1] = g[1]; d[i + 2] = g[2];
    d[i + 3] = d[i + 3] < 128 ? 0 : 255; // keep alpha hard-edged
  }
  cx.putImageData(img, 0, 0);
  return cv;
}

/** Draw sprite with its pad accounted for; anchor = bottom-center by default. */
export function drawSprite(cx, spr, x, y, { flip = false, anchor = 'bc' } = {}) {
  const s = flip ? flipped(spr) : spr;
  let dx = x, dy = y;
  if (anchor === 'bc') { dx = x - (s.w >> 1); dy = y - s.h; }
  else if (anchor === 'c') { dx = x - (s.w >> 1); dy = y - (s.h >> 1); }
  cx.drawImage(s.c, Math.round(dx), Math.round(dy));
}

export function clearSpriteCache() { spriteCache.clear(); rampCache.clear(); }
