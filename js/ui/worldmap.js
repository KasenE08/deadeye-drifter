// World map screen: a pixel-art overworld painted at game resolution, graded
// with the locked art style, landmarks built through the sprite engine.
import { makeCanvas, ctx2d, gradeCanvas, buildSprite, drawSprite, silhouette } from '../engine/pixel.js';
import { rng, glow } from '../engine/fx.js';
import { drawText, textWidth } from '../engine/font.js';
import { ART } from '../data/art.js';
import * as SP from '../data/sprites.js';


/* ---------------- layout: Town, then 6 areas of 5 bounties + a boss ---------------- */
export const AREAS = [
  { id: 'desert', name: 'SUNDOWN DESERT', boss: 'BLACK BART' },
  { id: 'canyon', name: 'RED ROCK CANYON', boss: 'CANNONBALL KATE' },
  { id: 'ghost', name: 'HOLLOW CREEK', boss: 'THE UNDERTAKER' },
  { id: 'mine', name: 'THE OLD MINE', boss: 'THE IRON HORSE' },
  { id: 'bayou', name: 'BLACK WATER BAYOU', boss: 'OLD MOSSBACK' },
  { id: 'badlands', name: 'THE BADLANDS', boss: 'HOLLOW JACK', final: true },
];
const TOWN_H = 110, AREA_H = 300;
export const MAP_W = 426, MAP_H = TOWN_H + AREAS.length * AREA_H;
const XS = [118, 250, 326, 236, 112];
export const areaBottom = (a) => MAP_H - TOWN_H - a * AREA_H;
export const STOPS = [{ id: 'town', kind: 'town', name: 'DUSTY GULCH', short: 'TOWN', area: 0, x: 150, y: MAP_H - 56 }];
AREAS.forEach((A, a) => {
  const yb = areaBottom(a), mir = (x) => (a % 2 ? MAP_W - x : x);
  for (let k = 0; k < 5; k++) STOPS.push({ id: A.id + k, kind: 'bounty', area: a, k, name: A.name, short: String(k + 1), lvl: a * 6 + k + 1, x: mir(XS[k]), y: yb - 30 - k * 44 });
  STOPS.push({ id: A.id + 'boss', kind: 'boss', area: a, name: A.name, boss: A.boss, short: A.boss.replace('THE ', ''), lvl: a * 6 + 6, final: !!A.final, x: 213, y: yb - 258 });
});

const GROUNDS = {
  town: ['#d2a96e', '#b88f58', '#e6c590'],
  desert: ['#e0b878', '#c99f62', '#f0d4a0'],
  canyon: ['#b45e3c', '#86412c', '#d07a52'],
  ghost: ['#6e5f72', '#4e4258', '#8a7a8e'],
  mine: ['#5e5852', '#423d39', '#7a726a'],
  bayou: ['#4f6b3a', '#3a5230', '#6a8a4a'],
  badlands: ['#40231f', '#26140f', '#5e3026'],
};

const R = (cx, x, y, w, h, c) => { cx.fillStyle = c; cx.fillRect(x | 0, y | 0, w | 0, h | 0); };
function disc(cx, x0, y0, r, c, sy = 1) {
  cx.fillStyle = c;
  for (let dy = -Math.ceil(r * sy); dy <= Math.ceil(r * sy); dy++) {
    const q = dy / sy, hw = Math.floor(Math.sqrt(Math.max(0, r * r - q * q)) + 0.35);
    cx.fillRect(Math.round(x0 - hw), Math.round(y0 + dy), hw * 2 + 1, 1);
  }
}

/* ---------------- sprite grid builder ---------------- */
class G {
  constructor(w, h) { this.w = w; this.h = h; this.a = Array.from({ length: h }, () => Array(w).fill('.')); }
  p(x, y, c) { if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.a[y][x] = c; return this; }
  r(x, y, w, h, c) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.p(i, j, c); return this; }
  row(y, x, s) { for (let i = 0; i < s.length; i++) if (s[i] !== '.') this.p(x + i, y, s[i]); return this; }
  tri(cx, top, base, halfW, c, jag = 0, seed = 1) { // filled peak from apex (cx,top) to row base
    const r = rng(seed);
    for (let y = top; y <= base; y++) {
      const f = (y - top) / Math.max(1, base - top), hw = Math.round(halfW * f + (jag ? (r() - 0.5) * jag : 0));
      this.r(cx - hw, y, hw * 2 + 1, 1, c);
    }
    return this;
  }
  rows() { return this.a.map((r) => r.join('')); }
}
const MATS = {
  A: '#8a5a32', B: '#5d3a1f', N: '#f1dfb8', // wood light / dark / sign paper
  O: '#c4542f', P: '#e07a52', Q: '#86412c', // canyon rock
  M: '#3d3448', V: '#5a4e66', // church boards
  I: '#6a6e78', J: '#8e939c', Z: '#e8eef2', // mountain + snow
  K: '#2a2420', // tunnel dark
  T: '#3b4a2e', U: '#56693c', g: '#8ea86a', // cypress
  w: '#2e5a50', // swamp water
  S: '#17100f', X: '#2c1a17', // badlands spire
  H: '#e8dcc8', // bone
};
const spr = (key, g, mats = {}) => buildSprite(g.rows(), ART, { key: 'wm-' + key, mats: { ...MATS, ...mats } });

function saloonSprite() {
  const g = new G(34, 27);
  g.r(2, 0, 30, 10, 'A').r(2, 0, 30, 1, 'B').r(2, 0, 1, 10, 'B').r(31, 0, 1, 10, 'B'); // false front
  g.r(4, 2, 26, 7, 'N');                                   // sign board
  g.r(0, 10, 34, 1, 'B'); for (let x = 0; x < 34; x += 2) g.p(x, 11, 'B'); g.r(0, 12, 34, 1, 'B'); // balcony
  g.r(2, 13, 30, 13, 'A');
  for (const x of [4, 26]) g.r(x, 15, 4, 4, 'F').r(x, 15, 4, 1, 'B');    // lit windows
  g.r(14, 14, 6, 12, 'k').r(14, 17, 6, 5, 'B').r(16, 17, 2, 5, 'k');   // door + batwings
  g.r(0, 26, 34, 1, 'B');
  for (let y = 13; y < 26; y += 3) g.r(2, y, 1, 1, 'B').r(31, y, 1, 1, 'B');
  return g;
}
function houseSprite(roof = 'r') {
  const g = new G(16, 15);
  g.tri(8, 0, 5, 8, roof);
  g.r(1, 6, 14, 9, 'A').r(1, 6, 14, 1, 'B');
  g.r(3, 8, 3, 3, 'F').r(10, 9, 3, 6, 'B');
  return g;
}
function towerSprite() { // water tower
  const g = new G(12, 20);
  g.r(1, 0, 10, 2, 'B').r(1, 2, 10, 8, 'A'); for (let y = 3; y < 10; y += 3) g.r(1, y, 10, 1, 'B');
  for (const x of [2, 9]) g.r(x, 10, 1, 10, 'B');
  for (let y = 11; y < 20; y += 4) g.r(2, y, 8, 1, 'B');
  return g;
}
function mesaSprite(w, h, seed) {
  const g = new G(w, h), r = rng(seed);
  for (let x = 0; x < w; x++) {
    const edge = Math.min(x, w - 1 - x), top = edge < 3 ? 3 - edge + Math.round(r()) : Math.round(r() * 0.7);
    g.r(x, top, 1, h - top, 'O'); g.p(x, top, 'P');
  }
  for (let y = 4; y < h; y += 4) for (let x = 1; x < w - 1; x++) if ((x + y) % 5) g.p(x, y + (x % 7 === 0 ? 1 : 0), 'Q');
  return g;
}
function archSprite() {
  const g = new G(26, 22);
  g.r(1, 0, 24, 6, 'O').r(1, 0, 24, 1, 'P').r(3, 6, 6, 16, 'O').r(17, 6, 6, 16, 'O');
  g.r(9, 6, 8, 2, 'O').r(10, 8, 6, 1, 'O');
  for (let y = 4; y < 22; y += 4) { g.r(3, y, 6, 1, 'Q'); g.r(17, y, 6, 1, 'Q'); }
  return g;
}
function churchSprite() {
  const g = new G(22, 34);
  g.r(10, 0, 1, 6, 'H').r(8, 2, 5, 1, 'H');                // cross
  g.tri(10, 6, 12, 4, 'M');                                // steeple
  g.r(7, 12, 7, 8, 'M').r(9, 14, 3, 4, 'F');                // bell tower + lit window
  g.tri(10, 18, 23, 11, 'V');                              // roof
  g.r(1, 23, 19, 11, 'M');
  for (let x = 2; x < 20; x += 3) g.r(x, 24, 1, 10, 'V');
  g.r(8, 27, 5, 7, 'k').r(3, 26, 3, 4, 'F').r(15, 26, 3, 4, 'F');
  return g;
}
function mountainSprite(w, h, seed, snow = true) {
  const g = new G(w, h), mid = w >> 1;
  g.tri(mid, 0, h - 1, mid, 'I', 3, seed);
  const r = rng(seed + 3);
  for (let y = 2; y < h; y++) for (let x = mid; x < w; x++) if (g.a[y][x] === 'I' && x > mid + (y >> 1) * 0.2) g.a[y][x] = r() < 0.92 ? 'J' : 'I';
  if (snow) for (let y = 0; y < (h * 0.25) | 0; y++) for (let x = 0; x < w; x++) if (g.a[y][x] !== '.' && (y < (h * 0.18) || (x + y) % 3)) g.a[y][x] = 'Z';
  return g;
}
function mineSprite() {
  const g = mountainSprite(40, 30, 41, false);
  g.r(13, 14, 14, 16, 'K');
  g.r(12, 13, 2, 17, 'A').r(26, 13, 2, 17, 'A').r(11, 12, 18, 2, 'A').r(11, 12, 18, 1, 'B');
  g.p(10, 16, 'k').p(10, 17, 'F').p(10, 18, 'F').p(10, 19, 'k'); // lantern
  g.r(15, 26, 10, 1, 'm').r(15, 28, 10, 1, 'm');                 // rails into the tunnel
  return g;
}
function cypressSprite(h = 30, seed = 1) {
  const g = new G(20, h), r = rng(seed);
  g.r(8, 8, 4, h - 8, 'X').r(6, h - 4, 8, 4, 'X').r(5, h - 2, 10, 2, 'X');
  g.r(1, 3, 18, 4, 'T').r(3, 1, 14, 3, 'T').r(0, 5, 20, 3, 'T').r(4, 0, 9, 1, 'U').r(2, 2, 6, 1, 'U');
  for (let i = 0; i < 7; i++) { const x = 1 + Math.round(r() * 17), L = 3 + Math.round(r() * 7); g.r(x, 8, 1, L, 'g'); }
  return g;
}
function shackSprite() {
  const g = new G(24, 24);
  g.r(1, 0, 22, 3, 'B').r(0, 3, 24, 2, 'B');
  g.r(2, 5, 20, 10, 'A'); for (let x = 3; x < 22; x += 3) g.r(x, 5, 1, 10, 'B');
  g.r(5, 7, 4, 3, 'F').r(14, 8, 4, 7, 'B');
  for (const x of [2, 8, 15, 21]) g.r(x, 15, 1, 9, 'B');
  g.r(1, 15, 22, 1, 'B');
  return g;
}
function skullRockSprite() {
  const g = new G(38, 30);
  g.tri(19, 0, 18, 14, 'X').r(5, 10, 28, 12, 'X').r(9, 22, 20, 8, 'X');
  g.r(10, 11, 7, 6, 'k').r(21, 11, 7, 6, 'k').r(12, 13, 3, 2, 'E').r(23, 13, 3, 2, 'E');
  g.r(17, 18, 4, 3, 'k');
  for (let x = 11; x < 28; x += 3) g.r(x, 24, 2, 4, 'S');
  return g;
}
function spireSprite(w, h, seed) { return new G(w, h).tri(w >> 1, 0, h - 1, w >> 1, 'S', 4, seed); }
function flagSprite(c) {
  const g = new G(10, 16);
  g.r(1, 0, 1, 16, 'B').r(2, 1, 7, 2, c).r(2, 3, 6, 2, c).r(2, 5, 5, 1, c);
  return g;
}
function lockSprite() {
  const g = new G(7, 8);
  g.r(1, 0, 5, 1, 'm').r(1, 1, 1, 2, 'm').r(5, 1, 1, 2, 'm').r(0, 3, 7, 5, 'y').p(3, 5, 'k').p(3, 6, 'k');
  return g;
}
function bridgeSprite() { // rope bridge seen from above, spans left to right
  const g = new G(18, 7);
  g.r(0, 0, 18, 1, 'B').r(0, 6, 18, 1, 'B');
  for (let x = 1; x < 17; x += 2) g.r(x, 1, 1, 5, 'A');
  return g;
}

/* ---------------- horse + rider (gallops facing right) ---------------- */
const HORSE_MATS = { 2: '#8a5634', 3: '#6a3e24', 4: '#2e1c14', 5: '#3a3036', 6: '#e8dcc8' };
function line(g, x0, y0, x1, y1, c, th = 2) {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let i = 0; i <= n; i++) { const x = Math.round(x0 + (x1 - x0) * i / n), y = Math.round(y0 + (y1 - y0) * i / n); g.r(x, y, th, 1, c); }
}
// foot targets per gallop frame: [front near, front far, hind near, hind far]
const GALLOP = [
  { bob: 0, f: [[27, 19], [25, 18]], h: [[2, 18], [5, 19]], head: 0, tail: 0 },
  { bob: -1, f: [[21, 19], [19, 18]], h: [[12, 19], [10, 18]], head: 1, tail: 1 },
  { bob: 0, f: [[22, 19], [25, 17]], h: [[7, 19], [13, 18]], head: 0, tail: 2 },
  { bob: -1, f: [[18, 17], [23, 19]], h: [[9, 19], [4, 17]], head: -1, tail: 1 },
];
function riderFrame(fi) {
  const F = GALLOP[fi], oy = 9 + F.bob, g = new G(32, 30);
  // far legs (darker) first
  line(g, 21, oy + 11, F.f[1][0], oy + F.f[1][1] - 1, '3'); g.r(F.f[1][0], oy + F.f[1][1], 2, 1, '5');
  line(g, 8, oy + 11, F.h[1][0], oy + F.h[1][1] - 1, '3'); g.r(F.h[1][0], oy + F.h[1][1], 2, 1, '5');
  // tail
  const tl = [[[5, 6], [3, 8], [2, 11], [2, 13]], [[5, 6], [3, 7], [1, 9], [0, 11]], [[5, 6], [3, 8], [3, 11], [4, 14]]][F.tail];
  for (let i = 0; i < tl.length - 1; i++) line(g, tl[i][0], oy + tl[i][1], tl[i + 1][0], oy + tl[i + 1][1], '4');
  // barrel + chest + rump
  g.r(6, oy + 5, 17, 7, '2').r(7, oy + 4, 14, 1, '2').r(8, oy + 12, 13, 1, '2');
  g.r(5, oy + 6, 2, 5, '2');
  // neck + head (longer face, white blaze, dark mane)
  const hy = oy + F.head;
  line(g, 19, oy + 6, 23, hy + 2, '2', 4);
  g.r(23, hy - 1, 5, 4, '2').r(27, hy, 3, 3, '2').r(30, hy + 1, 1, 2, '3');
  g.p(24, hy - 2, '3').p(25, hy - 3, '3').p(25, hy - 2, '2');
  g.p(25, hy, 'k'); g.p(27, hy - 1, '6').p(28, hy, '6').p(29, hy + 1, '6'); g.p(30, hy + 2, '4');
  line(g, 19, oy + 3, 23, hy - 2, '4', 2);
  // near legs
  line(g, 20, oy + 11, F.f[0][0], oy + F.f[0][1] - 1, '2'); g.r(F.f[0][0], oy + F.f[0][1], 2, 1, '5');
  line(g, 9, oy + 11, F.h[0][0], oy + F.h[0][1] - 1, '2'); g.r(F.h[0][0], oy + F.h[0][1], 2, 1, '5');
  // saddle + blanket
  g.r(11, oy + 4, 7, 2, 'r').r(12, oy + 3, 5, 1, 'B').r(11, oy + 3, 1, 1, 'B');
  // rider: hat to belt from the cowboy sprite, sitting in the saddle
  const cow = SP.COWBOY.idle[0];
  const top = cow.slice(0, 14), ry = oy + 3 - 14 + 1;
  top.forEach((row, y) => { for (let x = 0; x < row.length; x++) if (row[x] !== '.') g.p(x - 11 + 14, ry + y, row[x]); });
  g.r(13, oy + 4, 2, 5, 'p').r(13, oy + 9, 3, 2, 'b'); // near leg + boot in the stirrup
  g.r(17, ry + 10, 3, 1, 'c').p(20, ry + 10, 's');     // arm forward holding the reins
  line(g, 20, ry + 11, 28, hy + 2, '4', 1);
  return g;
}

function posterSprite(c) { // a wanted poster nailed to a post
  const g = new G(9, 14);
  g.r(4, 6, 1, 8, 'B').r(0, 0, 9, 7, 'N').r(1, 1, 7, 1, c).r(2, 3, 5, 2, 'B').r(2, 5, 5, 1, c);
  return g;
}

/* ---------------- the map ---------------- */
export class WorldMap {
  constructor() {
    this.w = MAP_W; this.h = MAP_H;
    this.stops = STOPS.map((s) => ({ ...s }));
    this.build();
  }

  trail() {
    const P = this.stops, raw = [];
    for (let i = 0; i < P.length - 1; i++) {
      const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
      for (let t = 0; t < 1; t += 0.004) {
        const t2 = t * t, t3 = t2 * t;
        const f = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        raw.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y), seg: i + t });
      }
    }
    raw.push({ x: P[P.length - 1].x, y: P[P.length - 1].y, seg: P.length - 1 });
    const out = [raw[0]];
    for (const p of raw) { const q = out[out.length - 1]; if (Math.hypot(p.x - q.x, p.y - q.y) >= 1) out.push(p); }
    return out;
  }

  /** Area index by height, with wavy borders between areas. */
  areaAt(x, y) {
    for (let a = AREAS.length - 1; a >= 1; a--) {
      const edge = areaBottom(a) + Math.sin(x * 0.045 + a * 2) * 9 + Math.sin(x * 0.13 + a) * 3;
      if (y < edge) return a;
    }
    return 0;
  }

  nearTrail(x, y, d) { for (let i = 0; i < this.T.length; i += 2) { const p = this.T[i]; if (Math.abs(p.y - y) < d && Math.hypot(p.x - x, p.y - y) < d) return true; } return false; }

  build() {
    const { w, h } = this;
    const c = makeCanvas(w, h), cx = ctx2d(c), r = rng(9);
    const reg = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) reg[y * w + x] = this.areaAt(x, y);
    this.reg = reg;
    const G0 = (k) => GROUNDS[AREAS[k].id];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = reg[y * w + x], gr = G0(k);
      let col = gr[0];
      const q = r();
      if (q < 0.04) col = gr[1]; else if (q < 0.07) col = gr[2];
      const ku = y > 0 ? reg[(y - 1) * w + x] : k, kd = y < h - 1 ? reg[(y + 1) * w + x] : k;
      if (ku !== k) col = ((x + y) & 1) ? gr[1] : G0(ku)[1];
      else if (kd !== k) col = ((x + y) & 1) ? G0(kd)[1] : gr[1];
      R(cx, x, y, 1, 1, col);
    }
    this.T = this.trail();
    this.paintTerrain(cx, r);
    for (const p of this.T) disc(cx, p.x, p.y, 4, '#6a4a2c');
    for (const p of this.T) disc(cx, p.x, p.y, 3, '#d9bb88');
    this.T.forEach((p, i) => { if (i % 9 === 0) R(cx, p.x, p.y, 1, 1, '#b8965e'); });
    gradeCanvas(c, ART, { dither: true });
    this.bg = c;
    this.sprites();
  }

  paintTerrain(cx, r) {
    const { w, h, reg } = this;
    const at = (x, y) => AREAS[reg[Math.max(0, Math.min(h - 1, y | 0)) * w + Math.max(0, Math.min(w - 1, x | 0))]].id;
    const inA = (a) => [areaBottom(a) - AREA_H, a === 0 ? MAP_H : areaBottom(a)];
    const rnd = (a) => { const [y0, y1] = inA(a); return [r() * w, y0 + r() * (y1 - y0)]; };
    for (let k = 0; k < 160; k++) { // dune ripples
      const [x0, y0] = rnd(0);
      for (let i = 0; i < 12 + r() * 10; i++) { const x = x0 + i, y = y0 + Math.round(Math.sin(i * 0.35) * 1.2); if (at(x, y) === 'desert') { R(cx, x, y, 1, 1, '#c99f62'); R(cx, x, y - 1, 1, 1, '#f0d4a0'); } }
    }
    for (let k = 0; k < 70; k++) { let [x, y] = rnd(1); for (let i = 0; i < 12; i++) { if (at(x, y) === 'canyon') R(cx, x, y, 1, 1, '#86412c'); x += r() < 0.6 ? 1 : 0; y += r() < 0.5 ? 1 : -1; } }
    // the canyon river runs across the whole map; the trail crosses it on a bridge
    const ry = areaBottom(1) - 186;
    this.riverY = (x) => ry + Math.sin(x * 0.03) * 10 + Math.sin(x * 0.11) * 2;
    for (let x = 0; x < w; x++) { const y = this.riverY(x); R(cx, x, y - 5, 1, 11, '#5e2a20'); R(cx, x, y - 4, 1, 9, '#3b7fa3'); if (r() < 0.25) R(cx, x, y - 2 + r() * 4, 2, 1, '#8fd0e8'); }
    for (let k = 0; k < 220; k++) { const [x, y] = rnd(2); if (at(x, y) === 'ghost') { R(cx, x, y, 1, 2, '#3e3348'); R(cx, x + 1, y + 1, 1, 1, '#3e3348'); } }
    for (let k = 0; k < 300; k++) { const [x, y] = rnd(3); if (at(x, y) === 'mine') R(cx, x, y, 2, 1, r() < 0.5 ? '#423d39' : '#857c72'); }
    const rail = areaBottom(3) - 120;
    for (let x = 0; x < w; x++) { const y = rail + Math.sin(x * 0.02) * 4; R(cx, x, y, 1, 1, '#a3acb6'); R(cx, x, y + 4, 1, 1, '#a3acb6'); if (x % 4 === 0) R(cx, x, y + 1, 1, 3, '#5d3a1f'); }
    this.pools = [];
    for (let k = 0; k < 200 && this.pools.length < 8; k++) {
      const [x, y] = rnd(4), rr = 7 + r() * 8;
      if (at(x, y) !== 'bayou' || this.nearTrail(x, y, rr + 10) || this.pools.some((p) => Math.hypot(p.x - x, p.y - y) < p.r + rr + 12)) continue;
      this.pools.push({ x, y, r: rr });
      disc(cx, x, y, rr + 1, '#3a5230', 0.55); disc(cx, x, y, rr, '#2e5a50', 0.55);
      for (let i = 0; i < 4; i++) R(cx, x - rr * 0.6 + r() * rr * 1.2, y - rr * 0.3 + r() * rr * 0.5, 3, 1, '#4f8a7a');
      for (let i = 0; i < 3; i++) { const lx = x - rr * 0.5 + r() * rr, ly = y - rr * 0.25 + r() * rr * 0.4; R(cx, lx, ly, 3, 2, '#7fbf6a'); R(cx, lx + 1, ly, 1, 1, '#2e5a50'); }
    }
    this.cracks = [];
    for (let k = 0; k < 120 && this.cracks.length < 24; k++) {
      let [x, y] = rnd(5); if (at(x, y) !== 'badlands' || this.nearTrail(x, y, 8)) continue;
      const pts = []; for (let i = 0; i < 10; i++) { pts.push([x | 0, y | 0]); x += r() < 0.7 ? 1 : 0; y += r() < 0.5 ? 1 : -1; x += r() < 0.3 ? 1 : 0; }
      this.cracks.push(pts); for (const [a, b] of pts) R(cx, a, b, 1, 1, '#ff6a2a');
    }
  }

  sprites() {
    const items = [], r = rng(31);
    const add = (s, x, y, o = {}) => { items.push({ s, x: Math.round(x), y: Math.round(y), ...o }); };
    const prop = (name) => buildSprite(SP.PROPS[name], ART, { key: 'wm-prop-' + name });
    const boss = (a) => this.stops.find((s) => s.kind === 'boss' && s.area === a);
    // a few props per area, kept off the trail and away from each other
    const scatter = (a, list, n) => {
      const y0 = areaBottom(a) - AREA_H + 16, y1 = areaBottom(a) - 10;
      for (let tries = 0, k = 0; k < n && tries < 400; tries++) {
        const x = 14 + r() * (MAP_W - 28), y = y0 + r() * (y1 - y0), s = list[k % list.length];
        if (this.nearTrail(x, y, 22) || items.some((it) => Math.hypot(it.x - x, it.y - y) < 34) || this.stops.some((st) => Math.hypot(st.x - x, st.y - y) < 30)) continue;
        if (Math.abs(y - (this.riverY ? this.riverY(x) : -99)) < 14) continue;
        add(s(), x, y); k++;
      }
    };
    // town
    const t = this.stops[0];
    add(spr('house1', houseSprite('R')), t.x - 82, t.y + 6);
    add(spr('saloon', saloonSprite()), t.x - 44, t.y, { sign: true });
    add(spr('tower', towerSprite()), t.x + 48, t.y + 26);
    add(prop('barrel'), t.x - 20, t.y + 6);
    // landmarks at each boss stop
    const b = AREAS.map((_, a) => boss(a));
    add(prop('skull'), b[0].x + 22, b[0].y + 4); add(spr('skullpost', new G(13, 18).r(6, 6, 1, 12, 'B').r(0, 0, 2, 1, 'H').r(11, 0, 2, 1, 'H').r(1, 1, 2, 1, 'H').r(10, 1, 2, 1, 'H').r(3, 1, 7, 4, 'H').r(4, 5, 5, 2, 'H').p(4, 2, 'k').p(8, 2, 'k').p(5, 6, 'k').p(7, 6, 'k')), b[0].x + 34, b[0].y - 4); add(prop('cactus'), b[0].x + 56, b[0].y - 14);
    add(spr('arch', archSprite()), b[1].x, b[1].y - 22); add(spr('mesa1', mesaSprite(28, 22, 3)), b[1].x - 60, b[1].y); add(spr('mesa2', mesaSprite(24, 30, 7)), b[1].x + 62, b[1].y - 10);
    add(spr('church', churchSprite()), b[2].x, b[2].y - 22, { night: true }); add(prop('grave'), b[2].x - 32, b[2].y + 2); add(prop('grave'), b[2].x + 30, b[2].y + 4);
    add(spr('mtn1', mountainSprite(50, 36, 5)), b[3].x - 54, b[3].y - 10); add(spr('mtn2', mountainSprite(40, 30, 9)), b[3].x + 58, b[3].y - 16); add(spr('mine', mineSprite()), b[3].x, b[3].y - 22);
    add(spr('shack', shackSprite()), b[4].x, b[4].y - 22); add(spr('cyp1', cypressSprite(32, 1)), b[4].x - 44, b[4].y - 2); add(spr('cyp2', cypressSprite(26, 2)), b[4].x + 48, b[4].y + 2);
    add(spr('skullrock', skullRockSprite()), b[5].x, b[5].y - 22, { eyes: true }); add(spr('sp1', spireSprite(12, 40, 1)), b[5].x - 52, b[5].y - 2); add(spr('sp2', spireSprite(10, 30, 2)), b[5].x + 54, b[5].y + 4);
    // sparse scatter
    scatter(0, [() => prop('cactus'), () => prop('rock'), () => prop('cactus'), () => prop('skull'), () => prop('tumble')], 9);
    scatter(1, [() => spr('mesa3', mesaSprite(26, 18, 11)), () => prop('deadtree'), () => prop('rock'), () => spr('mesa4', mesaSprite(20, 24, 15))], 7);
    scatter(2, [() => prop('grave'), () => prop('deadtree'), () => prop('grave'), () => prop('barrel')], 8);
    scatter(3, [() => spr('mtn3', mountainSprite(34, 26, 13)), () => prop('crystal'), () => prop('minecart'), () => prop('crate'), () => spr('mtn4', mountainSprite(28, 22, 17))], 7);
    scatter(4, [() => spr('cyp3', cypressSprite(30, 3)), () => spr('cyp4', cypressSprite(24, 4)), () => spr('cyp5', cypressSprite(28, 5))], 7);
    scatter(5, [() => spr('sp3', spireSprite(14, 46, 3)), () => spr('sp4', spireSprite(10, 34, 4)), () => prop('bones'), () => prop('skull')], 8);
    items.sort((a, b2) => a.y - b2.y);
    this.items = items;
    this.poster = { done: spr('post-done', posterSprite('R')), on: spr('post-on', posterSprite('r')), locked: spr('post-lock', posterSprite('G'), { N: '#9a8f80', B: '#4a3a30' }) };
    this.flag = { on: spr('flag-r', flagSprite('R')), done: spr('flag-g', flagSprite('g')) };
    this.lock = spr('lock', lockSprite());
    this.bridge = spr('bridge-v', new G(9, 16).r(0, 0, 1, 16, 'B').r(8, 0, 1, 16, 'B').r(1, 1, 7, 1, 'A').r(1, 3, 7, 1, 'A').r(1, 5, 7, 1, 'A').r(1, 7, 7, 1, 'A').r(1, 9, 7, 1, 'A').r(1, 11, 7, 1, 'A').r(1, 13, 7, 1, 'A').r(1, 15, 7, 1, 'A'));
    this.horse = GALLOP.map((_, i) => buildSprite(riderFrame(i).rows(), ART, { key: 'wm-horse-' + i, mats: { ...MATS, ...HORSE_MATS } }));
    this.horseStand = this.horse[2];
  }

  /** Stop index under map point (mx, my), or -1. Bounty posters count too. */
  stopAt(mx, my) {
    let best = -1, bd = 18 * 18;
    this.stops.forEach((s, i) => {
      for (const [x, y] of [[s.x, s.y + 2], [s.x + (s.kind === 'bounty' ? 22 : 0), s.y - 4], [s.x, s.y - (s.kind === 'boss' ? 18 : 0)]]) {
        const d = (x - mx) ** 2 + (y - my) ** 2; if (d < bd) { bd = d; best = i; }
      }
    });
    return best;
  }

  pointAt(seg) {
    const T = this.T; let lo = 0, hi = T.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (T[mid].seg < seg) lo = mid + 1; else hi = mid; }
    return { p: T[lo], i: lo };
  }

  plate(cx, x, y, label, { locked = false, sel = false, boss = false } = {}) {
    const tw = textWidth(label, 'small'), pw = tw + 8 + (locked ? 9 : 0), px = Math.round(x - pw / 2), py = y;
    R(cx, px - 1, py - 1, pw + 2, 11, '#1a0f0a');
    R(cx, px, py, pw, 9, locked ? '#4a3a30' : sel ? '#a3683c' : boss ? '#8a2a20' : '#6b3f22');
    R(cx, px, py, pw, 1, locked ? '#5e4a3e' : boss ? '#c4372c' : '#a3683c'); R(cx, px, py + 8, pw, 1, '#3d2213');
    drawText(cx, label, x + (locked ? 4 : 0), py + 2, { font: 'small', color: locked ? '#9a8a78' : '#f1dfb8', align: 'c' });
    if (locked) drawSprite(cx, this.lock, px + 6, py + 9);
  }

  /** Draws the map into a view of vw x vh with the camera's top at camY. */
  draw(cx, st, vw, vh, camY) {
    const t = st.t || 0;
    cx.save(); cx.translate(Math.round((vw - this.w) / 2), -Math.round(camY));
    const y0 = camY - 50, y1 = camY + vh + 50;
    cx.drawImage(this.bg, 0, 0);
    const cross = this.T.find((p) => Math.abs(p.y - this.riverY(p.x)) < 1);
    if (cross) drawSprite(cx, this.bridge, cross.x, cross.y + 8);
    for (const p of this.pools) if (((t * 2 + p.x) | 0) % 3 === 0) R(cx, p.x - 2, p.y, 4, 1, '#8fd0e8');
    for (const p of this.T) if (p.seg < st.cleared && p.y > y0 && p.y < y1 && ((p.x * 3 + p.y) | 0) % 6 === 0) R(cx, p.x, p.y, 1, 1, '#fff0b8');
    const pulse = 0.5 + 0.5 * Math.sin(t * 3);
    for (const cr of this.cracks) { const [a, b] = cr[cr.length >> 1]; if (b > y0 && b < y1) glow(cx, ART, a, b, 6, '#ff5a1f', 0.35 + pulse * 0.35); }
    // markers under the depth-sorted sprites
    this.stops.forEach((s, i) => {
      if (s.y < y0 || s.y > y1 || s.kind !== 'bounty') return;
      const locked = i > st.current, done = i <= st.cleared;
      drawSprite(cx, locked ? this.poster.locked : done ? this.poster.done : this.poster.on, s.x + 22, s.y + 2);
    });
    const rider = st.rider;
    let riderDrawn = false;
    const drawRider = () => {
      riderDrawn = true; if (!rider) return;
      const fr = rider.moving ? this.horse[((t * 10) | 0) % 4] : this.horseStand;
      cx.globalAlpha = 0.3; disc(cx, rider.x, rider.y + 1, 10, '#1a0f0a', 0.3); cx.globalAlpha = 1;
      drawSprite(cx, fr, rider.x, rider.y + 3, { flip: !!rider.flip });
      if (rider.moving && ((t * 10) | 0) % 2 === 0) R(cx, rider.x + (rider.flip ? 12 : -14), rider.y + 1, 2, 1, '#e9d6b0');
    };
    for (const it of this.items) {
      if (it.y < y0 || it.y - it.s.h > y1 + 60) continue;
      if (!riderDrawn && rider && it.y > rider.y + 3) drawRider();
      drawSprite(cx, it.s, it.x, it.y);
      if (it.sign) drawText(cx, 'SALOON', it.x + 1, it.y - it.s.h + 4, { font: 'small', color: '#5a3320', align: 'c' });
      if (it.eyes) { glow(cx, ART, it.x - 4, it.y - 16, 5, '#ff3b30', 0.5 + pulse * 0.4); glow(cx, ART, it.x + 6, it.y - 16, 5, '#ff3b30', 0.5 + pulse * 0.4); }
      if (it.night) glow(cx, ART, it.x, it.y - 18, 9, '#ffb347', 0.35);
    }
    if (!riderDrawn) drawRider();
    // ambient: fireflies (bayou), embers (badlands), fog (ghost town)
    const r = rng(5), by = areaBottom(4), bb = areaBottom(5), gb = areaBottom(2);
    for (let i = 0; i < 16; i++) { const fx = 20 + r() * 386 + Math.sin(t * 1.3 + i) * 4, fy = by - 20 - r() * 260 + Math.cos(t * 1.1 + i * 2) * 3; if (Math.sin(t * 4 + i * 1.7) > -0.2) glow(cx, ART, fx, fy, 2, '#fff27a', 0.9); }
    for (let i = 0; i < 22; i++) { const ex = r() * this.w, ey = bb - ((t * 12 + r() * 290) % 290); R(cx, ex + Math.sin(t + i) * 2, ey, 1, 1, i % 3 ? '#ff8a3a' : '#ffd27a'); }
    cx.globalAlpha = 0.18;
    for (let i = 0; i < 10; i++) { const fx = ((t * 6 + i * 70) % 480) - 40, fy = gb - 30 - i * 26; R(cx, fx, fy, 30, 2, '#d8c8f0'); R(cx, fx + 6, fy - 1, 16, 1, '#d8c8f0'); }
    cx.globalAlpha = 1;
    // plates, area signs
    this.stops.forEach((s, i) => {
      if (s.y < y0 || s.y > y1) return;
      const locked = i > st.current, done = i <= st.cleared && i > 0;
      if (s.kind === 'boss') {
        this.plate(cx, s.x, s.y + 8, s.short, { locked, sel: st.sel === i, boss: true });
      } else this.plate(cx, s.x, s.y + 8, s.short, { locked, sel: st.sel === i });
      if (i === 0 && st.townDot) { const tw = textWidth(s.short, 'small'); R(cx, s.x + tw / 2 + 2, s.y + 4, 5, 5, '#1a0f0a'); R(cx, s.x + tw / 2 + 3, s.y + 5, 3, 3, '#e8403a'); }
    });
    AREAS.forEach((A, a) => { // area name sign where each area starts
      const y = areaBottom(a) - 16, x = a % 2 ? 12 : MAP_W - 12;
      if (y < y0 || y > y1) return;
      const tw = textWidth(A.name, 'small');
      const px = a % 2 ? x : x - tw - 10;
      R(cx, px - 1, y - 1, tw + 12, 13, '#1a0f0a'); R(cx, px, y, tw + 10, 11, '#3d2213'); R(cx, px + 1, y + 1, tw + 8, 9, '#6b3f22');
      drawText(cx, A.name, px + 5 + tw / 2, y + 3, { font: 'small', color: '#f2b636', align: 'c' });
    });
    const cs = this.stops[st.current], bob = Math.round(Math.abs(Math.sin(t * 4)) * 3);
    const ax = cs.x + (cs.kind === 'bounty' ? 22 : 0), ay = cs.y - (cs.kind === 'boss' ? 44 : 24) - bob;
    R(cx, ax - 4, ay - 1, 9, 3, '#1a0f0a'); R(cx, ax - 3, ay + 2, 7, 1, '#1a0f0a'); R(cx, ax - 2, ay + 3, 5, 1, '#1a0f0a'); R(cx, ax - 1, ay + 4, 3, 1, '#1a0f0a'); R(cx, ax, ay + 5, 1, 1, '#1a0f0a');
    R(cx, ax - 3, ay, 7, 2, '#f2b636'); R(cx, ax - 2, ay + 2, 5, 1, '#f2b636'); R(cx, ax - 1, ay + 3, 3, 1, '#f2b636'); R(cx, ax, ay + 4, 1, 1, '#f2b636');
    cx.restore();
  }
}
