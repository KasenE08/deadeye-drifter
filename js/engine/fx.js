// Shared visual FX: glows (additive or dithered), sprite bloom, vignette,
// film grain/scratches, scanlines. All cached per style.
import { makeCanvas, ctx2d } from './pixel.js';
import { hexToRgb } from './color.js';

export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const glowCache = new Map();
/**
 * Light glow. Additive styles get soft stepped rings blended with 'lighter';
 * limited-palette styles get a dithered ring in the (graded) light color.
 */
export function glow(cx, style, x, y, r, hex, alpha = 1) {
  const key = style.id + hex + r;
  let g = glowCache.get(key);
  if (!g) {
    const size = r * 2 + 1;
    g = makeCanvas(size, size);
    const gx = ctx2d(g);
    const col = style.gc(hex);
    const [R, G, B] = hexToRgb(col);
    const img = gx.createImageData(size, size);
    for (let yy = 0; yy < size; yy++) {
      for (let xx = 0; xx < size; xx++) {
        const d = Math.hypot(xx - r, yy - r) / r;
        if (d > 1) continue;
        const i = (yy * size + xx) * 4;
        if (style.fx.additive) {
          const ring = Math.ceil((1 - d) * 4) / 4; // 4 stepped rings
          img.data[i] = R; img.data[i + 1] = G; img.data[i + 2] = B; img.data[i + 3] = Math.round(ring * ring * 150);
        } else {
          const dens = d < 0.4 ? 0.375 : d < 0.7 ? 0.1875 : 0.0625;
          const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5][(yy & 3) * 4 + (xx & 3)] / 16;
          if (bayer < dens) { img.data[i] = R; img.data[i + 1] = G; img.data[i + 2] = B; img.data[i + 3] = 255; }
        }
      }
    }
    gx.putImageData(img, 0, 0);
    glowCache.set(key, g);
  }
  const prev = cx.globalCompositeOperation, pa = cx.globalAlpha;
  if (style.fx.additive) cx.globalCompositeOperation = 'lighter';
  cx.globalAlpha = style.fx.additive ? alpha : 1;
  cx.drawImage(g, Math.round(x - r), Math.round(y - r));
  cx.globalCompositeOperation = prev; cx.globalAlpha = pa;
}

const bloomCache = new WeakMap();
/** Pre-blurred copy of a sprite for neon bloom (manual blur: Safari-safe). */
export function bloomOf(spr, radius = 2) {
  let b = bloomCache.get(spr);
  if (b) return b;
  const P = radius * 2;
  const W = spr.w + P * 2, H = spr.h + P * 2;
  const c = makeCanvas(W, H);
  const x = ctx2d(c);
  x.drawImage(spr.c, P, P);
  const img = x.getImageData(0, 0, W, H);
  const src = img.data;
  const pass = (data, horiz) => {
    const out = new Uint8ClampedArray(data.length);
    for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) {
      let r = 0, g = 0, bl = 0, a = 0, n = 0;
      for (let k = -radius; k <= radius; k++) {
        const sx = horiz ? xx + k : xx, sy = horiz ? yy : yy + k;
        if (sx < 0 || sy < 0 || sx >= W || sy >= H) { n++; continue; }
        const i = (sy * W + sx) * 4;
        r += data[i] * data[i + 3]; g += data[i + 1] * data[i + 3]; bl += data[i + 2] * data[i + 3]; a += data[i + 3]; n++;
      }
      const o = (yy * W + xx) * 4;
      if (a) { out[o] = r / a; out[o + 1] = g / a; out[o + 2] = bl / a; }
      out[o + 3] = a / n;
    }
    return out;
  };
  const blurred = pass(pass(src, true), false);
  img.data.set(blurred);
  x.putImageData(img, 0, 0);
  b = { c, pad: P };
  bloomCache.set(spr, b);
  return b;
}

const vigCache = new Map();
export function vignette(cx, style, w, h, strength = 0.6) {
  const key = style.id + w + 'x' + h + strength;
  let v = vigCache.get(key);
  if (!v) {
    v = makeCanvas(w, h);
    const vx = ctx2d(v);
    const img = vx.createImageData(w, h);
    const [R, G, B] = hexToRgb(style.ink);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = (x - w / 2) / (w / 2), dy = (y - h / 2) / (h / 2);
      const d = Math.sqrt(dx * dx * 0.75 + dy * dy * 1.1);
      const t = Math.max(0, (d - 0.78) / 0.55) * strength;
      const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5][(y & 3) * 4 + (x & 3)] / 16;
      if (bayer < t) { const i = (y * w + x) * 4; img.data[i] = R; img.data[i + 1] = G; img.data[i + 2] = B; img.data[i + 3] = 255; }
    }
    vx.putImageData(img, 0, 0);
    vigCache.set(key, v);
  }
  cx.drawImage(v, 0, 0);
}

/** Old-film overlay: flicker, grain, scratches, dust. */
export function film(cx, style, w, h, t) {
  const r = rng(Math.floor(t * 24) + 7);
  const dark = style.gc('#1a120b'), light = style.gc('#f4e2c0');
  // flicker
  cx.globalAlpha = 0.05 + r() * 0.09;
  cx.fillStyle = dark; cx.fillRect(0, 0, w, h);
  cx.globalAlpha = 1;
  // grain
  const n = (w * h) / 90;
  for (let i = 0; i < n; i++) {
    cx.fillStyle = r() < 0.5 ? dark : light;
    cx.fillRect((r() * w) | 0, (r() * h) | 0, 1, 1);
  }
  // scratches
  if (r() < 0.6) {
    const x = (r() * w) | 0;
    cx.fillStyle = r() < 0.7 ? light : dark;
    cx.fillRect(x, 0, 1, h);
  }
  // dust specks / hairs
  if (r() < 0.25) {
    const x = (r() * w) | 0, y = (r() * h) | 0;
    cx.fillStyle = dark;
    for (let i = 0; i < 6; i++) cx.fillRect(x + i, y + Math.round(Math.sin(i) * 2), 1, 1);
  }
  vignette(cx, style, w, h, 0.55);
}

export function scanlines(cx, w, h) {
  cx.globalAlpha = 0.14;
  cx.fillStyle = '#000';
  for (let y = 1; y < h; y += 2) cx.fillRect(0, y, w, 1);
  cx.globalAlpha = 1;
}

/** Apply a style's post FX to a finished frame. */
export function post(cx, style, w, h, t) {
  if (style.fx.scanlines) scanlines(cx, w, h);
  if (style.fx.film) film(cx, style, w, h, t);
  else if (style.fx.vignette) vignette(cx, style, w, h, style.fx.vignette);
}
