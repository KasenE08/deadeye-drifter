// Side-view parallax vistas (title screen / hub / stage intro backdrops).
// Layers are painted in reference colors, then graded once per style.
import { makeCanvas, ctx2d, gradeCanvas, buildSprite, drawSprite } from '../engine/pixel.js';
import { hexToRgb, rgbToHex, mix } from '../engine/color.js';
import { rng, glow, bloomOf, post } from '../engine/fx.js';
import * as SP from '../data/sprites.js';

export const SETTINGS = ['desert', 'canyon', 'ghost', 'mine'];
export const SETTING_NAMES = { desert: 'DESERT DAY', canyon: 'CANYON DUSK', ghost: 'GHOST TOWN NIGHT', mine: 'THE MINE' };

/* ---------- painting helpers (reference colors) ---------- */
const R = (cx, x, y, w, h, c) => { cx.fillStyle = c; cx.fillRect(x | 0, y | 0, w | 0, h | 0); };
function disc(cx, x0, y0, r, c) {
  cx.fillStyle = c;
  for (let dy = -r; dy <= r; dy++) {
    const hw = Math.floor(Math.sqrt(r * r - dy * dy) + 0.35);
    cx.fillRect(x0 - hw, y0 + dy, hw * 2 + 1, 1);
  }
}
function lerpStops(stops, t) {
  const cs = stops.map(hexToRgb);
  const f = Math.max(0, Math.min(0.9999, t)) * (cs.length - 1);
  const i = Math.floor(f);
  return mix(cs[i], cs[i + 1] || cs[i], f - i);
}
/** Banded sky with checker-dithered seams between bands. */
function sky(cx, w, h, stops, bands = 9, y0 = 0) {
  const bh = h / bands;
  for (let y = 0; y < h; y++) {
    const b = Math.min(bands - 1, Math.floor(y / bh));
    const c1 = rgbToHex(lerpStops(stops, (b + 0.5) / bands));
    const c2 = rgbToHex(lerpStops(stops, (b + 1.5) / bands));
    const local = y - b * bh;
    if (b < bands - 1 && local >= bh - 2) {
      for (let x = 0; x < w; x++) R(cx, x, y0 + y, 1, 1, ((x + y) & 1) ? c2 : c1);
    } else R(cx, 0, y0 + y, w, 1, c1);
  }
}
function periodicNoise(seed, period, cells) {
  const r = rng(seed);
  const v = Array.from({ length: cells }, () => r());
  return (x) => {
    const f = ((((x / period) * cells) % cells) + cells) % cells;
    const i = Math.floor(f), t = f - i, s = t * t * (3 - 2 * t);
    return v[i] + (v[(i + 1) % cells] - v[i]) * s;
  };
}
function fbm(seed, period) {
  const n = [periodicNoise(seed, period, 3), periodicNoise(seed + 1, period, 7), periodicNoise(seed + 2, period, 16), periodicNoise(seed + 3, period, 40)];
  return (x) => n[0](x) * 0.5 + n[1](x) * 0.28 + n[2](x) * 0.15 + n[3](x) * 0.07;
}
const shade = (hex, amt) => rgbToHex(mix(hexToRgb(hex), amt < 0 ? [10, 6, 30] : [255, 240, 200], Math.abs(amt)));

/** Ridge: fills from a height profile down to bottom, with lit top edge. */
function ridge(cx, w, h, prof, col, { rim = null, strata = null, strataGap = 5, texture = 0, seed = 1 } = {}) {
  const r = rng(seed);
  for (let x = 0; x < w; x++) {
    const top = Math.round(prof(x));
    R(cx, x, top, 1, h - top, col);
    if (rim) R(cx, x, top, 1, 1, rim);
    if (strata) for (let y = top + 3; y < h; y += strataGap) if (((x >> 2) + (y >> 1)) % 7 !== 0) R(cx, x, y + ((x >> 4) % 2), 1, 1, strata);
    if (texture) for (let y = top + 2; y < h; y++) if (r() < texture) R(cx, x, y, 1, 1, shade(col, r() < 0.5 ? -0.18 : 0.1));
  }
}
function mesaProfile(seed, w, base, amp, steps = 3) {
  const n = fbm(seed, w);
  return (x) => {
    const v = n(x);
    const q = Math.round(v * steps) / steps; // plateaus
    return base - q * amp;
  };
}

/* ---------- prop painters ---------- */
function saguaro(cx, x, y, hgt, c, lit) {
  R(cx, x, y - hgt, 3, hgt, c); R(cx, x, y - hgt, 1, hgt, lit);
  const a = Math.round(hgt * 0.45);
  R(cx, x - 3, y - a, 3, 2, c); R(cx, x - 3, y - a - 5, 2, 5, c); R(cx, x - 3, y - a - 5, 1, 5, lit);
  R(cx, x + 3, y - a - 3, 3, 2, c); R(cx, x + 4, y - a - 8, 2, 5, c);
}
function building(cx, x, base, w, h, o) {
  const { wall, dark, roof, win, lit, sign } = o;
  R(cx, x, base - h, w, h, wall);
  R(cx, x, base - h - 6, w, 6, wall); // false front
  R(cx, x + 2, base - h - 9, w - 4, 3, wall);
  R(cx, x, base - h - 6, w, 1, roof);
  R(cx, x + 2, base - h - 9, w - 4, 1, roof);
  if (sign) R(cx, x + 3, base - h - 4, w - 6, 3, sign);
  for (let wx = x + 3; wx < x + w - 4; wx += 7) {
    R(cx, wx, base - h + 4, 4, 5, dark);
    if (lit && ((wx * 7 + base) % 3 !== 0)) R(cx, wx + 1, base - h + 5, 2, 3, lit);
  }
  R(cx, x + (w >> 1) - 2, base - 9, 5, 9, dark); // door
  R(cx, x - 1, base - 11, w + 2, 2, roof); // porch roof
  for (let px = x; px <= x + w; px += 6) R(cx, px, base - 9, 1, 9, roof);
}

/* ---------- settings ---------- */
const DEF = {
  desert: {
    sky: ['#3b86d6', '#62a8e4', '#9ccbee', '#d8e6e6', '#f6e3ae'],
    sun: { x: 0.74, y: 0.2, r: 9, c: '#fff6cf', halo: '#ffe7a0' },
    cloud: '#ffffff', cloudSh: '#c9dbea',
    far: '#a98aa0', mid: '#d48a54', midRim: '#f2b27a', midStrata: '#b86a40', near: '#e6b26e', nearRim: '#f7d49a',
    ground: '#e9c88a', groundDk: '#c9a265', cactus: '#4f8a3a', cactusLit: '#8fc45a', night: false,
  },
  sunset: { // desert at golden hour (loading screen)
    sky: ['#3a2258', '#7a3a6a', '#d0605a', '#f59a50', '#ffd88a'],
    sun: { x: 0.7, y: 0.5, r: 15, c: '#fff0b0', halo: '#ffb45a' },
    cloud: '#ffb08a', cloudSh: '#b05a6a',
    far: '#8a5070', mid: '#c0603a', midRim: '#f0a060', midStrata: '#9a4a30', near: '#d8904e', nearRim: '#f7c080',
    ground: '#e0a868', groundDk: '#b88048', cactus: '#3a5a2a', cactusLit: '#9a8a3a', night: false,
  },
  canyon: {
    sky: ['#2a1a48', '#5b2a63', '#b0485a', '#ee8a4a', '#ffd27a'],
    sun: { x: 0.3, y: 0.6, r: 16, c: '#ffe39a', halo: '#ffb45a' },
    cloud: '#ff9a6a', cloudSh: '#a84a5a',
    far: '#6a3050', mid: '#a8402e', midRim: '#e0784a', midStrata: '#80302a', near: '#5a2226', nearRim: '#b04a3a',
    ground: '#7e3426', groundDk: '#5e2620', cactus: '#3a3a2a', cactusLit: '#80603a', night: false,
  },
  ghost: {
    sky: ['#070a1c', '#101838', '#1c2a58', '#2e3a6a', '#46467a'],
    sun: { x: 0.8, y: 0.22, r: 11, c: '#eef2d8', halo: '#8090c0', moon: true },
    cloud: '#3a4470', cloudSh: '#242c52',
    far: '#18203e', mid: '#141826', midRim: '#2c3450', near: '#1e1824', nearRim: '#3a3040',
    ground: '#2a2834', groundDk: '#1c1a24', cactus: '#1a2420', cactusLit: '#2a3a30', night: true,
    wall: '#2a2432', dark: '#100c14', roof: '#3c3446', win: '#100c14', lit: '#ffcf6a',
  },
  bayou: { // murky green dusk
    sky: ['#0c1a1a', '#16302a', '#2a4a34', '#4a6a40', '#8a9a5a'],
    sun: { x: 0.68, y: 0.3, r: 10, c: '#f0f0c0', halo: '#8aa070', moon: true },
    cloud: '#4a6050', cloudSh: '#2a3a30',
    far: '#1a2a24', mid: '#24382a', midRim: '#3a5a3a', midStrata: '#1c2c20', near: '#1a2418', nearRim: '#34502e',
    ground: '#2e3a24', groundDk: '#1e2818', cactus: '#2a4a2a', cactusLit: '#4a7a3a', night: true,
    wall: '#2a3226', dark: '#0e140c', roof: '#3a4430', win: '#0e140c', lit: '#ffcf6a',
  },
  badlands: { // hellfire red dusk
    sky: ['#12040a', '#3a0a14', '#7a1a1a', '#c0401a', '#f08a3a'],
    sun: { x: 0.3, y: 0.55, r: 14, c: '#ffd08a', halo: '#ff6a2a' },
    cloud: '#a03a2a', cloudSh: '#5a1a1a',
    far: '#4a1a20', mid: '#6a2018', midRim: '#a8402a', midStrata: '#4a1410', near: '#3a1210', nearRim: '#7a2a1a',
    ground: '#4a1c14', groundDk: '#30100c', cactus: '#2a1a14', cactusLit: '#6a3a1a', night: false,
  },
  mine: {
    rock: '#3a2e2a', rockDk: '#241c1a', rockLt: '#54443c', tunnel: '#0c0808',
    wood: '#7a5230', woodDk: '#4a3018', rail: '#9aa3ad', ground: '#2e2420', crystal: '#5fd4ff', gold: '#f0c040', night: true,
  },
};

export class Vista {
  constructor(style, setting, w = 240, h = 135, opts = {}) {
    this.opts = opts; this.style = style; this.setting = setting; this.w = w; this.h = h; this.LW = w * 2;
    this.layers = [];
    this.actors = [];
    this.seed = 1234 + SETTINGS.indexOf(setting) * 99 + style.num * 7;
    this.build();
  }

  layer(speed, paint, { dither = true, y = 0, h = this.h } = {}) {
    const c = makeCanvas(this.LW, h);
    const cx = ctx2d(c);
    paint(cx, this.LW, h);
    gradeCanvas(c, this.style, { dither });
    this.layers.push({ c, speed, y });
    return c;
  }

  build() {
    const S = this.style.scene, d = DEF[this.setting], w = this.LW, H = this.h;
    const horizon = Math.round(H * 0.62);
    const ground = H - 16;
    this.groundY = ground;
    if (this.setting === 'mine') return this.buildMine(d);

    // SKY + sun/moon
    this.layer(0, (cx) => {
      let stops = d.sky;
      if (S.neon && !d.night) stops = ['#0a0420', '#2a0a50', '#6a1a80', '#c02a90', '#ff6a5a'];
      if (S.gothic && !d.night) stops = ['#40485a', '#6a7280', '#9aa0a0', '#c8c4b0'];
      if (S.gritty) stops = stops.map((c) => rgbToHex(mix(hexToRgb(c), [150, 120, 80], 0.3)));
      sky(cx, w, horizon + 10, stops, S.minimal ? 4 : 9);
      R(cx, 0, horizon + 10, w, H, stops[stops.length - 1]);
      // stars
      if (d.night || S.neon) {
        const r = rng(this.seed);
        for (let i = 0; i < 90; i++) R(cx, r() * w, r() * horizon * 0.9, 1, 1, r() < 0.2 ? '#ffffff' : '#9aa8d8');
      }
      const sun = d.sun;
      const sx = Math.round(sun.x * this.w), sy = Math.round(sun.y * H);
      let r = sun.r;
      if (S.sunset || S.neon) r = Math.round(r * 1.7);
      if (S.minimal) r = Math.round(r * 1.4);
      if (S.gothic && sun.moon) r = Math.round(r * 1.6);
      for (const copy of [0, this.w]) { // two copies so the sky tiles
        const x = sx + copy;
        if (!S.minimal) { disc(cx, x, sy, r + 6, rgbToHex(mix(hexToRgb(sun.halo), lerpStops(d.sky, sun.y), 0.55))); disc(cx, x, sy, r + 3, rgbToHex(mix(hexToRgb(sun.halo), lerpStops(d.sky, sun.y), 0.25))); }
        disc(cx, x, sy, r, S.neon && !d.night ? '#ffe04a' : sun.c);
        if (S.neon && !d.night) { // synth sun gradient + stripes
          for (let yy = 0; yy <= r; yy++) R(cx, x - r, sy + yy, r * 2 + 1, 1, rgbToHex(mix([255, 224, 74], [255, 43, 214], yy / r)));
          for (let k = 0; k < 5; k++) R(cx, x - r - 1, sy + 2 + k * 3 + k, r * 2 + 3, 1 + (k >> 1), stops[2]);
          // redraw circular mask edges
          for (let dy = -r - 1; dy <= r + 1; dy++) {
            const hw = Math.floor(Math.sqrt(Math.max(0, r * r - dy * dy)) + 0.35);
            R(cx, x - r - 2, sy + dy, r - hw + 2, 1, lerpHex(stops, (sy + dy) / (horizon + 10)));
            R(cx, x + hw + 1, sy + dy, r - hw + 2, 1, lerpHex(stops, (sy + dy) / (horizon + 10)));
          }
        } else if (S.sunset && !sun.moon) {
          for (let k = 0; k < 4; k++) R(cx, x - r, sy + 3 + k * 4, r * 2 + 1, 1 + (k >> 1), lerpHex(d.sky, (sy + 3 + k * 4) / (horizon + 10)));
        }
        if (sun.moon) { // craters
          R(cx, x - 3, sy - 2, 2, 2, shade(sun.c, -0.12)); R(cx, x + 2, sy + 3, 3, 2, shade(sun.c, -0.12)); R(cx, x + 4, sy - 4, 1, 1, shade(sun.c, -0.12));
          if (S.gothic) { R(cx, x - r, sy + 2, r * 2, 1, '#2a1018'); } // a bat-thin cloud stripe
        }
      }
    }, { dither: true });

    // CLOUDS (drift)
    this.layer(3, (cx) => {
      const r = rng(this.seed + 5);
      const n = S.minimal ? 3 : 6;
      for (let i = 0; i < n; i++) {
        const x = Math.round((i + r() * 0.5) * (w / n)), y = 8 + Math.round(r() * horizon * 0.35);
        const len = 18 + Math.round(r() * 26);
        if (S.sunset || this.setting === 'canyon' || this.setting === 'sunset') { // long streaks
          for (const ox of [0, -w]) { R(cx, x + ox, y, len * 2, 2, d.cloud); R(cx, x + 6 + ox, y + 2, len * 1.4, 1, d.cloudSh); }
          continue;
        }
        for (const ox of [0, -w]) {
          for (let k = 0; k < len; k += 5) disc(cx, x + k + ox, y - Math.round(Math.sin(k * 0.7 + i) * 2 + 2), S.cute ? 5 : 3 + ((k * 3 + i) % 3), d.cloud);
          R(cx, x - 2 + ox, y + 1, len + 4, 3, d.cloud);
          R(cx, x - 1 + ox, y + 3, len + 2, 1, d.cloudSh);
        }
      }
    }, { y: 0 });

    // FAR range
    this.layer(6, (cx) => {
      const prof = this.setting === 'ghost' ? (x) => horizon - 14 - fbm(this.seed + 9, w)(x) * 22 : mesaProfile(this.seed + 9, w, horizon, 26, S.minimal ? 2 : 4);
      const haze = rgbToHex(mix(hexToRgb(d.far), lerpStops(d.sky, 0.9), 0.35));
      ridge(cx, w, H, prof, haze, { rim: S.minimal ? null : shade(haze, 0.12) });
    });

    // MID range
    this.layer(14, (cx) => {
      if (this.setting === 'ghost') {
        ridge(cx, w, H, (x) => horizon + 4 - fbm(this.seed + 3, w)(x) * 8, d.mid, { rim: d.midRim });
        // town skyline
        const r = rng(this.seed + 11);
        let x = 6;
        while (x < w - 40) {
          const bw = 22 + Math.round(r() * 18), bh = 18 + Math.round(r() * 14);
          const kind = r();
          if (kind < 0.12) { // water tower
            R(cx, x + 3, horizon - 26, 1, 26, d.roof); R(cx, x + 14, horizon - 26, 1, 26, d.roof);
            R(cx, x + 1, horizon - 38, 16, 12, d.wall); R(cx, x, horizon - 40, 18, 2, d.roof);
            x += 24; continue;
          }
          if (kind < 0.22) { // church + steeple + cross
            R(cx, x, horizon - 22, 22, 22, d.wall); R(cx, x + 7, horizon - 36, 8, 14, d.wall);
            R(cx, x + 9, horizon - 42, 4, 6, d.wall); R(cx, x + 10, horizon - 48, 2, 6, d.roof); R(cx, x + 8, horizon - 46, 6, 1, d.roof);
            R(cx, x + 9, horizon - 30, 4, 5, d.lit);
            x += 30; continue;
          }
          building(cx, x, horizon + 2, bw, bh, { wall: d.wall, dark: d.dark, roof: d.roof, lit: d.lit, sign: S.neon ? null : d.roof });
          if (S.neon) { // neon signs
            const nc = r() < 0.5 ? '#ff2bd6' : '#00e5ff';
            R(cx, x + 3, horizon - bh - 4, bw - 6, 1, nc); R(cx, x + 3, horizon - bh - 2, bw - 6, 1, nc);
            R(cx, x + 3, horizon - bh - 4, 1, 3, nc); R(cx, x + bw - 4, horizon - bh - 4, 1, 3, nc);
          }
          x += bw + 4 + Math.round(r() * 8);
        }
        return;
      }
      const prof = this.setting === 'canyon' ? mesaProfile(this.seed + 4, w, horizon + 10, 44, 5) : mesaProfile(this.seed + 4, w, horizon + 12, 24, 3);
      ridge(cx, w, H, prof, d.mid, { rim: S.minimal ? null : d.midRim, strata: S.minimal ? null : d.midStrata, strataGap: this.setting === 'canyon' ? 4 : 6, seed: this.seed });
      if (this.setting === 'canyon' && !S.minimal) { // arch
        const ax = Math.round(w * 0.62), ay = horizon - 8;
        R(cx, ax, ay - 22, 34, 8, d.mid); R(cx, ax, ay - 14, 6, 24, d.mid); R(cx, ax + 28, ay - 14, 6, 24, d.mid);
        R(cx, ax, ay - 22, 34, 1, d.midRim);
      }
    });

    // NEAR dunes / rocks + props
    this.layer(26, (cx) => {
      const prof = (x) => ground - 8 - fbm(this.seed + 21, w)(x) * 14;
      ridge(cx, w, H, prof, d.near, { rim: d.nearRim, texture: S.minimal ? 0 : 0.03, seed: this.seed + 2 });
      const r = rng(this.seed + 31);
      if (this.setting === 'ghost') {
        // fence + graves
        for (let x = 0; x < w; x += 5) { R(cx, x, ground - 14, 1, 7, d.nearRim); }
        R(cx, 0, ground - 12, w, 1, d.nearRim); R(cx, 0, ground - 9, w, 1, d.nearRim);
        if (S.gothic || true) for (let i = 0; i < 8; i++) {
          const gx = Math.round(r() * w);
          R(cx, gx, ground - 16, 5, 8, '#3a3a48'); R(cx, gx + 1, ground - 17, 3, 1, '#3a3a48');
          if (S.gothic) { R(cx, gx + 2, ground - 22, 1, 6, '#3a3a48'); R(cx, gx, ground - 20, 5, 1, '#3a3a48'); }
        }
        return;
      }
      const nCact = S.minimal ? 4 : 9;
      for (let i = 0; i < nCact; i++) {
        const x = Math.round((i + r() * 0.6) * (w / nCact));
        const hh = 12 + Math.round(r() * 14);
        if (S.gothic) { // dead trees instead
          R(cx, x, prof(x) - hh, 2, hh, '#2a2420'); R(cx, x - 4, prof(x) - hh + 3, 5, 1, '#2a2420'); R(cx, x + 2, prof(x) - hh + 6, 5, 1, '#2a2420');
          R(cx, x - 5, prof(x) - hh + 1, 1, 2, '#2a2420'); R(cx, x + 6, prof(x) - hh + 4, 1, 2, '#2a2420');
        } else saguaro(cx, x, Math.round(prof(x)) + 2, hh, d.cactus, d.cactusLit);
      }
    });

    // GROUND strip
    this.layer(40, (cx) => {
      R(cx, 0, ground, w, H - ground, d.ground);
      R(cx, 0, ground, w, 1, shade(d.ground, 0.15));
      const r = rng(this.seed + 41);
      if (!S.minimal) for (let i = 0; i < w * 0.6; i++) R(cx, r() * w, ground + 2 + r() * (H - ground - 2), r() < 0.2 ? 2 : 1, 1, r() < 0.6 ? d.groundDk : shade(d.ground, 0.12));
      if (S.neon) { for (let y = ground + 3, k = 2; y < H; y += k, k++) R(cx, 0, y, w, 1, '#ff2bd6'); for (let x = 0; x < w; x += 16) R(cx, x, ground + 1, 1, H - ground, '#6a2fb0'); }
      if (this.setting === 'ghost') { R(cx, 0, ground + 5, w, 1, d.groundDk); R(cx, 0, ground + 10, w, 1, d.groundDk); }
    }, { y: 0 });

    this.addActors(d);
  }

  buildMine(d) {
    const S = this.style.scene, w = this.LW, H = this.h, ground = this.groundY;
    // back wall
    this.layer(0, (cx) => {
      R(cx, 0, 0, w, H, d.rockDk);
      const r = rng(this.seed);
      for (let i = 0; i < (S.minimal ? 30 : 260); i++) {
        const x = Math.round(r() * w), y = Math.round(r() * H), rr = 2 + Math.round(r() * 5);
        disc(cx, x, y, rr, r() < 0.5 ? d.rock : d.rockLt);
        R(cx, x - rr + 1, y + rr - 1, rr * 2 - 1, 1, d.rockDk);
      }
      // veins
      for (let i = 0; i < 14; i++) {
        let x = r() * w, y = r() * H * 0.7;
        const vein = r() < 0.6 ? d.gold : d.crystal;
        for (let k = 0; k < 10; k++) { R(cx, x, y, 1, 1, vein); x += 1; y += r() < 0.5 ? 1 : 0; }
      }
      // tunnel mouth
      for (const tx of [w * 0.25, w * 0.75]) {
        const cxm = Math.round(tx), cy = Math.round(H * 0.55);
        disc(cx, cxm, cy, 26, d.rockDk); disc(cx, cxm, cy, 22, '#1a1212'); disc(cx, cxm, cy, 16, d.tunnel);
        R(cx, cxm - 22, cy, 45, 40, d.tunnel); R(cx, cxm - 26, cy, 4, 40, d.rockDk); R(cx, cxm + 23, cy, 4, 40, d.rockDk);
      }
    });
    // support beams
    this.layer(22, (cx) => {
      for (let x = 10; x < w; x += 80) {
        R(cx, x, 18, 6, ground - 18, d.wood); R(cx, x, 18, 2, ground - 18, shade(d.wood, 0.2)); R(cx, x + 5, 18, 1, ground - 18, d.woodDk);
        R(cx, x + 54, 18, 6, ground - 18, d.wood); R(cx, x + 54, 18, 2, ground - 18, shade(d.wood, 0.2));
        R(cx, x - 4, 12, 68, 7, d.wood); R(cx, x - 4, 12, 68, 1, shade(d.wood, 0.25)); R(cx, x - 4, 18, 68, 1, d.woodDk);
        R(cx, x + 30, 19, 1, 6, '#3a3a3a'); // lantern hook
        for (let k = 0; k < 3; k++) R(cx, x + 2 + k * 2, 30 + k * 18, 2, 1, d.woodDk); // nails
      }
    });
    // floor + rails
    this.layer(40, (cx) => {
      R(cx, 0, ground - 2, w, H - ground + 2, d.ground);
      const r = rng(this.seed + 4);
      for (let i = 0; i < w * 0.5; i++) R(cx, r() * w, ground + r() * 16, 1, 1, r() < 0.5 ? d.rockDk : d.rock);
      for (let x = 0; x < w; x += 7) R(cx, x, ground + 4, 4, 6, d.woodDk);
      R(cx, 0, ground + 4, w, 1, d.rail); R(cx, 0, ground + 9, w, 1, d.rail);
      R(cx, 0, ground + 5, w, 1, shade(d.rail, -0.4));
    });
    // actors: lanterns under each beam (layer speed 22), crystals sparkle, drips, minecart
    const st = this.style;
    const cart = buildSprite(SP.PROPS.minecart, st, { key: 'p-minecart' });
    const crystal = buildSprite(SP.PROPS.crystal, st, { key: 'p-crystal' });
    const lantern = buildSprite(SP.PROPS.lantern, st, { key: 'p-lantern' });
    this.actors.push((cx, t) => {
      const off = -(t * 22) % this.LW;
      for (const base of [off, off + this.LW]) {
        for (let x = 10; x < this.LW; x += 80) {
          const lx = Math.round(base + x + 30);
          if (lx < -30 || lx > this.w + 30) continue;
          const fl = 0.85 + Math.sin(t * 9 + x) * 0.08 + Math.sin(t * 23 + x) * 0.05;
          glow(cx, st, lx, 30, 22, '#ffb347', fl);
          drawSprite(cx, lantern, lx, 32);
        }
      }
      const coff = -(t * 40) % this.LW;
      for (const base of [coff, coff + this.LW]) {
        const x = Math.round(base + 150 + ((t * 30) % (this.LW * 2)) * 0);
        if (x > -30 && x < this.w + 30) drawSprite(cx, cart, x, this.groundY + 5);
      }
      for (let i = 0; i < 4; i++) {
        const x = (i * 67 + 20) % this.w, y = 40 + (i * 23) % 40;
        if (Math.sin(t * 3 + i * 2) > 0.6) { glow(cx, st, x, y, 6, '#5fd4ff', 0.8); drawSprite(cx, crystal, x, y + 3); }
      }
      // water drips
      for (let i = 0; i < 3; i++) {
        const ph = (t * 0.7 + i * 0.37) % 1, x = 40 + i * 70;
        R(cx, x, 20 + ph * (this.groundY - 20), 1, 2, st.gc('#7fb4d8'));
      }
    });
    if (this.opts.walkers !== false) this.addWalkers();
  }

  addActors(d) {
    const st = this.style, S = st.scene;
    // tumbleweed / vultures / windmill / fog
    if (this.setting === 'desert' || this.setting === 'sunset') {
      const tw = buildSprite(SP.PROPS.tumble, st, { key: 'p-tumble' });
      this.actors.push((cx, t) => {
        const x = this.w + 20 - ((t * 55) % (this.w + 60));
        const y = this.groundY + 2 - Math.abs(Math.sin(t * 5)) * 6;
        cx.save(); cx.translate(Math.round(x), Math.round(y)); cx.rotate(Math.round(-t * 6 / (Math.PI / 2)) * (Math.PI / 2)); cx.drawImage(tw.c, -tw.w >> 1, -tw.h >> 1); cx.restore();
      });
    }
    if (this.setting === 'canyon' || S.gritty || S.gothic) {
      const v = SP.VULTURE.walk.map((f, i) => buildSprite(f, st, { key: 'vul' + i, outline: st.enemyOutline }));
      this.actors.push((cx, t) => {
        for (let i = 0; i < 2; i++) {
          const a = t * 0.5 + i * 3;
          const x = this.w * (0.35 + i * 0.3) + Math.cos(a) * 30, y = 26 + Math.sin(a) * 8;
          const s = v[Math.floor(t * 6 + i) % 4];
          cx.drawImage(s.c, 0, 0, s.w, s.h, Math.round(x), Math.round(y), Math.round(s.w * 0.5), Math.round(s.h * 0.5));
        }
      });
    }
    if (this.setting === 'ghost') {
      // flickering window glows + fog
      this.actors.push((cx, t) => {
        if (st.fx.additive) for (let i = 0; i < 5; i++) {
          const x = ((i * 97 + 30) - t * 14) % this.LW;
          const xx = x < -20 ? x + this.LW : x;
          glow(cx, st, xx, this.h * 0.62 - 14, 10, S.neon ? (i % 2 ? '#ff2bd6' : '#00e5ff') : '#ffcf6a', 0.6 + Math.sin(t * 7 + i) * 0.15);
        }
      });
      const fog = makeCanvas(this.LW, 24);
      const fx = ctx2d(fog);
      const r = rng(5);
      for (let y = 0; y < 24; y++) for (let x = 0; x < this.LW; x++) {
        const dens = (Math.sin(x * 0.05 + y * 0.3) * 0.5 + 0.5) * (1 - Math.abs(y - 12) / 12) * 0.45;
        if (r() < dens && ((x + y) & 1)) { fx.fillStyle = '#8a98b8'; fx.fillRect(x, y, 1, 1); }
      }
      gradeCanvas(fog, st, { dither: false });
      this.actors.push((cx, t) => {
        const o = -(t * 8) % this.LW;
        cx.globalAlpha = st.fx.additive ? 0.5 : 1;
        cx.drawImage(fog, o, this.groundY - 22); cx.drawImage(fog, o + this.LW, this.groundY - 22);
        cx.globalAlpha = 1;
      });
    }
    if (this.setting === 'desert' && !S.minimal) {
      // dust motes
      this.actors.push((cx, t) => {
        const c = st.gc('#fff1c8');
        for (let i = 0; i < 12; i++) {
          const x = (i * 53 + t * (20 + i * 3)) % this.w, y = this.groundY - 10 - ((i * 17 + t * 6) % 40);
          if ((i + Math.floor(t * 4)) % 3) R(cx, this.w - x, y, 1, 1, c);
        }
      });
    }
    if (d.night) {
      this.actors.push((cx, t) => { // twinkles
        const c = st.gc('#ffffff');
        for (let i = 0; i < 8; i++) if (Math.sin(t * 3 + i * 1.7) > 0.7) { const x = (i * 61) % this.w, y = 6 + (i * 13) % 40; R(cx, x - 1, y, 3, 1, c); R(cx, x, y - 1, 1, 3, c); }
      });
    }
    if (this.opts.walkers !== false) this.addWalkers();
  }

  addWalkers() {
    const st = this.style;
    const set = st.set === 'chibi' ? SP.CHIBI : SP.COWBOY;
    const frames = set.walk.map((f, i) => buildSprite(f, st, { key: (st.set === 'chibi' ? 'chibi' : 'cow') + '-walk' + i }));
    const coy = SP.COYOTE.walk.map((f, i) => buildSprite(f, st, { key: 'coy-walk' + i, outline: st.enemyOutline }));
    const neon = st.fx.glow;
    this.actors.push((cx, t) => {
      const fi = Math.floor(t * 8) % 4;
      const x = Math.round(this.w * 0.42), y = this.groundY + 6 + (set.walkBob[fi] || 0);
      const shadow = st.gc('#000000');
      cx.globalAlpha = 0.35; R(cx, x - 6, this.groundY + 5, 13, 2, shadow); cx.globalAlpha = 1;
      if (neon) { const b = bloomOf(frames[fi]); cx.globalCompositeOperation = 'lighter'; cx.globalAlpha = 0.7; cx.drawImage(b.c, x - (frames[fi].w >> 1) - b.pad, y - frames[fi].h - b.pad); cx.globalAlpha = 1; cx.globalCompositeOperation = 'source-over'; }
      drawSprite(cx, frames[fi], x, y);
      // coyote chasing in and out
      const cxp = Math.round(this.w * 0.42 - 40 + Math.sin(t * 0.8) * 14);
      const cf = coy[Math.floor(t * 12) % 4];
      if (neon) { const b = bloomOf(cf); cx.globalCompositeOperation = 'lighter'; cx.globalAlpha = 0.7; cx.drawImage(b.c, cxp - (cf.w >> 1) - b.pad, this.groundY + 6 - cf.h - b.pad); cx.globalAlpha = 1; cx.globalCompositeOperation = 'source-over'; }
      drawSprite(cx, cf, cxp, this.groundY + 6);
    });
  }

  draw(cx, t) {
    for (const L of this.layers) {
      const o = -((t * L.speed) % this.LW);
      cx.drawImage(L.c, Math.round(o), L.y);
      cx.drawImage(L.c, Math.round(o) + this.LW, L.y);
    }
    for (const a of this.actors) a(cx, t);
    post(cx, this.style, this.w, this.h, t);
  }
}

function lerpHex(stops, t) { return rgbToHex(lerpStops(stops, t)); }
