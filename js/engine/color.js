// Color math for the pixel engine: hex <-> rgb/hsl, hue-shifted ramps,
// palette quantizers with ordered (Bayer) dithering.

export function hexToRgb(hex) {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function rgbToHex([r, g, b]) {
  return '#' + ((1 << 24) | (clamp255(r) << 16) | (clamp255(g) << 8) | clamp255(b)).toString(16).slice(1);
}
export const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v | 0);
export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function rgbToHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (mx + mn) / 2;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    if (mx === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return [h, s, l];
}
export function hslToRgb([h, s, l]) {
  h = ((h % 360) + 360) % 360 / 360;
  if (s === 0) return [l * 255, l * 255, l * 255].map(Math.round);
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t) => {
    if (t < 0) t += 1; if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)].map((v) => Math.round(v * 255));
}

export function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
export function luma([r, g, b]) { return (0.299 * r + 0.587 * g + 0.114 * b) / 255; }

/** Move hue a toward b by amount (deg), shortest way. */
function hueToward(h, target, amt) {
  let d = ((target - h + 540) % 360) - 180;
  const step = Math.sign(d) * Math.min(Math.abs(d), amt);
  return h + step;
}

/**
 * Hue-shifted ramp around a base color. Shadows drift toward shadowHue and get
 * more saturated; highlights drift toward lightHue (warm). Returns 5 rgb arrays:
 * [deep, dark, base, light, hi].
 */
export function makeRamp(hex, o = {}) {
  const shadowHue = o.shadowHue ?? 250, lightHue = o.lightHue ?? 55;
  const step = o.step ?? 0.13, hueStep = o.hueStep ?? 9;
  const [h, s, l] = rgbToHsl(hexToRgb(hex));
  const at = (k) => {
    if (k === 0) return hexToRgb(hex);
    const hh = k < 0 ? hueToward(h, shadowHue, -k * hueStep) : hueToward(h, lightHue, k * hueStep * 0.7);
    const ss = clamp01(s * (k < 0 ? 1 - 0.14 * -k : 1 - 0.08 * k));
    const ll = clamp01(l + k * step * (k < 0 ? 1 : 0.9));
    return hslToRgb([hh, ss, ll]);
  };
  return [at(-2), at(-1), at(0), at(1), at(2)];
}

// 4x4 Bayer matrix normalised to -0.5..0.5
export const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16 - 0.5);

/**
 * Build a grade function rgb -> rgb for a style.
 * prep: optional transform first (tint, gradient map, ...).
 * palette: optional list of hexes to snap to. dither: Bayer strength (0..1).
 */
export function makeGrader({ prep = null, palette = null, dither = 0 }) {
  const pal = palette ? palette.map(hexToRgb) : null;
  const cache = new Map();
  const nearest = (r, g, b) => {
    let best = 0, bd = Infinity;
    for (let i = 0; i < pal.length; i++) {
      const p = pal[i];
      const dr = r - p[0], dg = g - p[1], db = b - p[2];
      const rm = (r + p[0]) / 2; // redmean weighted distance
      const d = (2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db;
      if (d < bd) { bd = d; best = i; }
    }
    return pal[best];
  };
  return function grade(r, g, b, x = 0, y = 0, useDither = true) {
    const cell = (useDither && dither && pal) ? ((y & 3) * 4 + (x & 3)) : 16;
    const key = ((r << 16) | (g << 8) | b) * 17 + cell;
    let out = cache.get(key);
    if (out) return out;
    let c = [r, g, b];
    if (prep) c = prep(c);
    if (pal) {
      if (cell !== 16) {
        const o = BAYER4[cell] * dither * 64;
        c = nearest(c[0] + o, c[1] + o, c[2] + o);
      } else c = nearest(c[0], c[1], c[2]);
    }
    out = [clamp255(c[0]), clamp255(c[1]), clamp255(c[2])];
    if (cache.size > 200000) cache.clear();
    cache.set(key, out);
    return out;
  };
}

/** Gradient map: luminance -> color along stops (array of hex). */
export function gradientMap(stops, { contrast = 1, bias = 0 } = {}) {
  const cs = stops.map(hexToRgb);
  return (c) => {
    let t = clamp01((luma(c) - 0.5) * contrast + 0.5 + bias);
    const f = t * (cs.length - 1);
    const i = Math.min(cs.length - 2, Math.floor(f));
    return mix(cs[i], cs[i + 1], f - i);
  };
}

export function saturate(c, amt) {
  const [h, s, l] = rgbToHsl(c);
  return hslToRgb([h, clamp01(s * amt), l]);
}
