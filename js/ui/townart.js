// New town (Dusty Gulch), 3/4 top-down view: one long street you scroll along.
// paintTown(time) paints the whole street once for a time of day ('day' | 'sunset' | 'night')
// and returns the static picture plus the props and folk that sort with the player by y.
// Layout (world px, x grows east): sheriff, gear shop, blacksmith, casino, quest board,
// then the gold mine dug into the hill that closes the street. The trail out is at the west end.
import { ART } from '../data/art.js';
import * as SP from '../data/sprites.js';
import { buildSprite, drawSprite, makeCanvas, ctx2d, gradeCanvas, withRows } from '../engine/pixel.js';
import { glow, rng } from '../engine/fx.js';
import { drawText } from '../engine/font.js';

export const TOWN_W = 1040, TOWN_H = 200;
export const Y = { nb: 104, walkFront: 116, st0: 119, st1: 166, sb: 174 }; // north base, boardwalk edge, street, south roofs
export const PLACES = [
  { id: 'trail', name: 'TRAIL', x: 26, y: 140 },
  { id: 'sheriff', name: 'SHERIFF', x: 139, y: 108, door: [132, 146] },
  { id: 'gearshop', name: 'GEAR SHOP', x: 240, y: 108, door: [234, 246] },
  { id: 'smith', name: 'BLACKSMITH', x: 362, y: 108, door: [344, 382] },
  { id: 'casino', name: 'CASINO', x: 479, y: 108, door: [471, 487] },
  { id: 'quests', name: 'QUEST BOARD', x: 626, y: 136 },
  { id: 'mine', name: 'GOLD MINE', x: 818, y: 108, door: [796, 840] },
];

const TIMES = {
  day: { sky: ['#3f86d0', '#5a9ade', '#78b0e6', '#9cc8ee', '#c4dcec', '#e4e8dc'], tint: null, lit: 0, mesa: ['#b48a8a', '#c89a72'] },
  sunset: { sky: ['#2e1d4e', '#4e2a62', '#7a3a6a', '#b04e60', '#de7050', '#f4a050', '#ffd27a'], tint: '#f2bc98', lit: 0.6, mesa: ['#8a4a5a', '#b05a48'] },
  night: { sky: ['#05071a', '#0a1028', '#101a3a', '#18244a', '#202e58', '#283662'], tint: '#5664aa', lit: 1, mesa: ['#3a3048', '#4a3a48'] },
};
/** Real clock: day 6:00-17:59, sunset 18:00-20:29, night otherwise. */
export function timeOfDay(d = new Date()) { const h = d.getHours() + d.getMinutes() / 60; return h >= 6 && h < 18 ? 'day' : h >= 18 && h < 20.5 ? 'sunset' : 'night'; }

/* ------------------------------------------------------------------ */
/* small painting kit                                                   */
/* ------------------------------------------------------------------ */
function kit(cx, seed) {
  const r = rng(seed);
  const P = (x, y, w, h, c) => { if (w <= 0 || h <= 0) return; cx.fillStyle = c; cx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
  const shade = (x, y, w, h, c = '#8a7e9a', a = 1) => { cx.save(); cx.globalCompositeOperation = 'multiply'; cx.globalAlpha = a; P(x, y, w, h, c); cx.restore(); };
  const clap = (x, y, w, h, c, dk, lt) => { P(x, y, w, h, c); for (let yy = y + 3; yy < y + h; yy += 4) { P(x, yy, w, 1, dk); if (lt) P(x, yy + 1, w, 1, lt); } };
  const brick = (x, y, w, h, c, alt, mortar, bw = 6, bh = 3) => {
    P(x, y, w, h, mortar);
    for (let yy = y, row = 0; yy < y + h; yy += bh + 1, row++) for (let xx = x - (row % 2) * (bw >> 1); xx < x + w; xx += bw + 1) {
      const xa = Math.max(x, xx), xb = Math.min(x + w, xx + bw); P(xa, yy, xb - xa, Math.min(bh, y + h - yy), r() < 0.3 ? alt : c);
    }
  };
  const shingles = (x, y, w, h, c, dk, lt) => {
    P(x, y, w, h, c);
    for (let yy = y, row = 0; yy < y + h; yy += 3, row++) { P(x, yy + 2, w, 1, dk); for (let xx = x + (row % 2) * 2; xx < x + w; xx += 4) { P(xx, yy, 1, 2, dk); if (lt && r() < 0.35) P(xx + 1, yy, 2, 1, lt); } }
  };
  const tin = (x, y, w, h, c, lt, dk) => { P(x, y, w, h, c); for (let xx = x + 1; xx < x + w; xx += 4) { P(xx, y, 1, h, lt); P(xx + 2, y, 1, h, dk); } };
  const planks = (x, y, w, h, c, seam, lt) => {
    P(x, y, w, h, c);
    for (let yy = y; yy < y + h; yy += 3) { P(x, yy + 2, w, 1, seam); let xx = x + Math.floor(r() * 12); while (xx < x + w) { P(xx, yy, 1, 2, seam); if (lt) P(xx + 1, yy, Math.min(4, x + w - xx - 1), 1, lt); xx += 10 + Math.floor(r() * 10); } }
  };
  const text = (s, x, y, col, o = {}) => drawText(cx, s, x, y, { align: 'c', font: 'small', color: ART.gc(col), ...o });
  return { r, P, shade, clap, brick, shingles, tin, planks, text };
}

/* windows + lamps register here so night can light them */
function makeLights() { return { win: [], lamp: [], warm: [] }; }

/* ------------------------------------------------------------------ */
/* the static street                                                    */
/* ------------------------------------------------------------------ */
function paintGround(K, L) {
  const { P, r, shade, planks } = K, W = TOWN_W;
  // back lots behind the north row, then the street dirt
  for (let y = 72; y < Y.nb; y += 2) P(0, y, W, 2, (y >> 1) % 3 ? '#d6ae78' : '#cfa670');
  for (let i = 0; i < 160; i++) { const x = r() * W, y = 74 + r() * 28; P(x, y, 2, 1, r() < 0.5 ? '#b88c58' : '#e4c08a'); }
  for (let i = 0; i < 14; i++) { const x = r() * W, y = 76 + r() * 20; P(x, y, 3, 2, '#8a9a4a'); P(x + 1, y - 1, 1, 1, '#a8b85a'); }
  // street dirt
  for (let y = Y.st0 - 18; y < TOWN_H; y += 2) P(0, y, W, 2, (y >> 1) % 3 ? '#d8b07a' : '#d2a872');
  for (let i = 0; i < 700; i++) { const x = r() * W, y = Y.st0 + r() * (TOWN_H - Y.st0); P(x, y, 1 + (r() < 0.3), 1, r() < 0.5 ? '#b88c58' : '#ecca94'); }
  // wagon ruts + hoofprints
  for (const ry of [134, 141, 152, 159]) for (let x = 0; x < 990; x += 1) if (r() < 0.82) P(x, ry + Math.round(Math.sin(x * 0.02 + ry) * 1.2), 1, 1, '#b4865a');
  for (let i = 0; i < 70; i++) { const x = 60 + r() * 900, y = 128 + r() * 34; P(x, y, 2, 1, '#b08254'); P(x, y + 1, 1, 1, '#b08254'); }
  // north boardwalk (top + front riser) from the trail to the plaza
  planks(70, Y.nb, 620, Y.walkFront - Y.nb, '#a0703e', '#6e4826', '#b8844e');
  P(70, Y.walkFront, 620, 3, '#5a3820'); P(70, Y.walkFront, 620, 1, '#7a4e2a');
  for (let x = 74; x < 690; x += 16) P(x, Y.walkFront + 1, 2, 2, '#3e2614'); // joist ends
  // steps down to the street in front of doors
  for (const pl of PLACES) if (pl.door && pl.id !== 'mine') { const x = Math.round(pl.x) - 8; P(x, Y.walkFront, 16, 3, '#a0703e'); P(x, Y.walkFront + 2, 16, 1, '#6e4826'); }
  // south boardwalk
  planks(60, Y.st1, 900, Y.sb - Y.st1, '#9a6a3a', '#6a4424', '#b07e48');
  P(60, Y.st1, 900, 1, '#5a3820');
  // mine yard: packed dirt, gravel
  for (let i = 0; i < 260; i++) P(690 + r() * 300, 70 + r() * 50, 1, 1, r() < 0.5 ? '#a88a6a' : '#8a6e54');
  // shade along the boardwalk edge
  shade(70, Y.walkFront + 3, 620, 2, '#b8a090');
}

function paintSky(cx, time, W, H) {
  const T = TIMES[time], n = T.sky.length, hz = 64;
  for (let i = 0; i < n; i++) { cx.fillStyle = T.sky[i]; cx.fillRect(0, Math.floor(hz * i / n), W, Math.ceil(hz / n) + 1); }
  cx.fillStyle = T.sky[n - 1]; cx.fillRect(0, hz, W, H - hz);
  const r = rng(5);
  if (time === 'night') {
    for (let i = 0; i < 160; i++) { cx.fillStyle = r() < 0.2 ? '#ffffff' : '#9aa8d8'; cx.fillRect(Math.floor(r() * W), Math.floor(r() * 56), 1, 1); }
    cx.fillStyle = '#eef0d8'; const mx = 690, my = 16; for (let dy = -6; dy <= 6; dy++) { const hw = Math.floor(Math.sqrt(36 - dy * dy)); cx.fillRect(mx - hw, my + dy, hw * 2 + 1, 1); }
    cx.fillStyle = '#c8ccb4'; cx.fillRect(mx - 2, my - 2, 2, 2); cx.fillRect(mx + 2, my + 2, 2, 1);
  } else if (time === 'day') {
    cx.fillStyle = '#fff6cf'; const sx = 330, sy = 14; for (let dy = -6; dy <= 6; dy++) { const hw = Math.floor(Math.sqrt(36 - dy * dy)); cx.fillRect(sx - hw, sy + dy, hw * 2 + 1, 1); }
    for (const [x, y, w] of [[80, 18, 40], [520, 10, 54], [760, 22, 36], [930, 12, 44]]) { cx.fillStyle = '#ffffff'; cx.fillRect(x, y, w, 4); cx.fillRect(x + 6, y - 3, w - 16, 3); cx.fillStyle = '#d8e6f0'; cx.fillRect(x + 2, y + 4, w - 4, 2); }
  } else {
    cx.fillStyle = '#fff0b0'; const sx = 120, sy = 44; for (let dy = -10; dy <= 10; dy++) { const hw = Math.floor(Math.sqrt(100 - dy * dy)); cx.fillRect(sx - hw, sy + dy, hw * 2 + 1, 1); }
    for (const [x, y, w] of [[240, 20, 60], [600, 12, 70], [860, 26, 44]]) { cx.fillStyle = '#ff9a6a'; cx.fillRect(x, y, w, 3); cx.fillStyle = '#a84a5a'; cx.fillRect(x + 4, y + 3, w - 8, 2); }
  }
}

function paintMesas(K, time) {
  const { P } = K, [far, near] = TIMES.day.mesa;
  for (let x = 0; x < TOWN_W; x += 2) {
    const h1 = 22 + Math.round(9 * Math.sin(x * 0.013) + 6 * Math.sin(x * 0.041 + 1)), top1 = 62 - h1;
    P(x, top1, 2, 70 - top1, far);
    const flat = Math.sin(x * 0.009 + 2) > 0.2, h2 = flat ? 18 : 10 + Math.round(4 * Math.sin(x * 0.07)), top2 = 70 - h2;
    P(x, top2, 2, 80 - top2, near); if (flat) P(x, top2, 2, 1, '#e0b088');
  }
  void time;
}

/* each building paints itself; door/window rects go into L for night lighting */
function paintBuildings(K, L) {
  const { P, shade, clap, brick, shingles, tin, text, r } = K, NB = Y.nb;
  const win = (x, y, w, h, o = {}) => {
    P(x - 1, y - 1, w + 2, h + 2, o.frame || '#3a2414');
    P(x, y, w, h, o.glass || '#7aa6c0'); P(x + 1, y + 1, 2, h - 2, '#b8dcec');
    if (o.cross !== false) { P(x + (w >> 1), y, 1, h, o.frame || '#3a2414'); P(x, y + (h >> 1), w, 1, o.frame || '#3a2414'); }
    L.win.push({ x, y, w, h, cross: o.cross !== false, frame: o.frame || '#3a2414', warm: o.warm });
    if (o.sill !== false) P(x - 2, y + h + 1, w + 4, 1, o.sillC || '#e8d8b8');
  };
  const door = (x, y, w, h, c, o = {}) => {
    P(x - 1, y - 1, w + 2, h + 1, '#2a1a10'); P(x, y, w, h, c);
    P(x + 1, y + 2, w - 2, 1, '#00000030'); P(x + w - 3, y + (h >> 1), 1, 2, '#e0c060');
    if (o.glass) { P(x + 2, y + 3, w - 4, 7, '#7aa6c0'); L.win.push({ x: x + 2, y: y + 3, w: w - 4, h: 7, cross: false, frame: '#2a1a10' }); }
    shade(x, y, w, 3, '#9a8aa0');
  };
  const post = (x, y0, y1, c = '#7a4e2a', dk = '#4a2e18') => { P(x, y0, 3, y1 - y0, c); P(x + 2, y0, 1, y1 - y0, dk); };

  /* ---- SHERIFF (adobe, flat roof, star parapet, wood porch roof) ---- */
  {
    const x0 = 84, x1 = 170, w = x1 - x0, top = 52;
    P(x0 - 2, top - 8, w + 4, 8, '#d8c09a'); for (let i = 0; i < 10; i++) P(x0 + r() * w, top - 7 + r() * 6, 4, 1, '#c4aa84'); // flat roof seen from above
    P(x0 + 64, top - 14, 6, 8, '#8a6a4a'); P(x0 + 64, top - 14, 6, 1, '#a8885e'); // stove pipe box
    brick(x0, top, w, NB - top, '#cda476', '#c09468', '#a8825a', 7, 3);
    P(x0 - 2, top, w + 4, 2, '#b08a5e'); P(x0 - 2, top + 2, w + 4, 1, '#8a6a46');
    // stepped parapet in the middle with the star
    const px0 = x0 + 24, px1 = x1 - 24;
    brick(px0, top - 12, px1 - px0, 12, '#cda476', '#c09468', '#a8825a', 7, 3); P(px0 + 6, top - 16, px1 - px0 - 12, 4, '#cda476'); P(px0 - 1, top - 12, px1 - px0 + 2, 1, '#e0bc8a'); P(px0 + 5, top - 16, px1 - px0 - 10, 1, '#e0bc8a');
    const sx = (px0 + px1) >> 1, sy = top - 11;
    P(sx - 1, sy, 3, 10, '#ffd23a'); P(sx - 5, sy + 3, 11, 3, '#ffd23a'); P(sx - 3, sy + 2, 7, 6, '#ffd23a'); P(sx - 4, sy + 7, 2, 2, '#ffd23a'); P(sx + 3, sy + 7, 2, 2, '#ffd23a'); P(sx, sy + 4, 1, 2, '#a87a10'); P(sx - 1, sy + 1, 1, 3, '#fff27a');
    L.warm.push({ x: sx, y: sy + 5, r: 10, c: '#ffd23a', a: 0.45 });
    // sign
    P(x0 + 14, top + 5, w - 28, 10, '#3a2012'); P(x0 + 15, top + 6, w - 30, 8, '#ecdcb8'); text('SHERIFF', (x0 + x1) >> 1, top + 7, '#3a2012');
    // porch roof (wood shingles) + its shadow
    shingles(x0 - 3, 66, w + 6, 6, '#7a5232', '#4e321c', '#9a6a42'); P(x0 - 3, 72, w + 6, 1, '#3a2414');
    shade(x0, 73, w, 4, '#9a8aa0'); shade(x0 - 3, NB, w + 6, 8, '#a898b0');
    // barred window, poster board, door, small window
    win(x0 + 6, 78, 22, 14, { cross: false, frame: '#4a3020' }); for (let x = x0 + 8; x < x0 + 28; x += 3) P(x, 78, 1, 14, '#9aa3ad');
    P(x0 + 34, 78, 14, 18, '#5a3a22'); P(x0 + 35, 79, 12, 16, '#8a6a42'); // notice board
    P(x0 + 36, 80, 5, 7, '#efe2c0'); P(x0 + 36, 80, 5, 1, '#a02a20'); P(x0 + 42, 82, 4, 6, '#e4d6b0'); P(x0 + 37, 88, 6, 6, '#efe2c0'); P(x0 + 38, 90, 4, 2, '#8a6a4a');
    door(132, 80, 14, NB - 80, '#5a3520', { glass: false }); P(134, 84, 10, 1, '#3a2012'); P(134, 92, 10, 1, '#3a2012');
    win(x1 - 18, 78, 12, 14, {});
    // bench by the wall
    P(x0 + 52, 98, 18, 2, '#8a5a32'); P(x0 + 53, 100, 2, 4, '#5a3820'); P(x0 + 67, 100, 2, 4, '#5a3820');
  }

  /* ---- GEAR SHOP (green clapboard, false front, striped awning, display windows) ---- */
  {
    const x0 = 196, x1 = 282, w = x1 - x0, top = 50;
    shingles(x0 - 2, top - 6, w + 4, 8, '#6a4a3a', '#4a3226', '#8a624a'); // roof peeking behind
    const fx0 = x0 + 6, fx1 = x1 - 6;
    clap(fx0, top - 12, fx1 - fx0, 12, '#5e8a58', '#4a6e46', '#6e9a66'); P(fx0 - 2, top - 14, fx1 - fx0 + 4, 3, '#e8d8b8'); P(fx0 - 2, top - 14, fx1 - fx0 + 4, 1, '#fff4d8');
    for (let x = fx0; x < fx1; x += 6) P(x, top - 11, 2, 2, '#e8d8b8'); // dentils
    clap(x0, top, w, NB - top, '#5e8a58', '#4a6e46', '#6e9a66');
    P(x0, top, 2, NB - top, '#e8d8b8'); P(x1 - 2, top, 2, NB - top, '#e8d8b8'); // corner boards
    // sign
    P(x0 + 8, top + 2, w - 16, 11, '#2a1a10'); P(x0 + 9, top + 3, w - 18, 9, '#efe2c0'); text('GEAR SHOP', (x0 + x1) >> 1, top + 5, '#2a4a2a');
    // awning: canvas stripes sloping out over the boardwalk, scalloped edge
    for (let x = x0 - 3; x < x1 + 3; x += 6) { P(x, 66, 3, 12, '#c63a2c'); P(x + 3, 66, 3, 12, '#f2e8d6'); }
    P(x0 - 3, 66, w + 6, 1, '#8a2a1e');
    for (let x = x0 - 3; x < x1 + 3; x += 6) { P(x, 78, 3, 2, '#c63a2c'); P(x + 1, 80, 1, 1, '#c63a2c'); P(x + 3, 78, 3, 2, '#f2e8d6'); P(x + 4, 80, 1, 1, '#f2e8d6'); }
    shade(x0 - 3, 72, w + 6, 6, '#e0d0d8'); // lower half of the awning in its own shadow
    shade(x0, 81, w, 3, '#9a8aa0'); shade(x0 - 3, NB, w + 6, 6, '#a898b0');
    // display windows with a hat and a duster, door with glass
    win(x0 + 6, 84, 26, 17, { cross: false });
    P(x0 + 12, 95, 14, 2, '#7a4b2a'); P(x0 + 15, 91, 8, 4, '#7a4b2a'); P(x0 + 15, 94, 8, 1, '#c63a2c'); P(x0 + 10, 99, 18, 1, '#d8c8a0'); // hat on a stand
    win(x1 - 32, 84, 26, 17, { cross: false });
    P(x1 - 22, 86, 6, 13, '#3a5a8a'); P(x1 - 20, 86, 2, 13, '#e8d8b8'); P(x1 - 24, 88, 2, 8, '#3a5a8a'); P(x1 - 16, 88, 2, 8, '#3a5a8a'); P(x1 - 20, 85, 2, 2, '#8a6a42'); // duster on a form
    door(234, 82, 12, NB - 82, '#7a4a28', { glass: true });
    P(x0 + 34, 100, 6, 4, '#7a4a28'); P(x0 + 34, 100, 6, 1, '#9a6a3a'); // crate
  }

  /* ---- BLACKSMITH (stone, tin gable roof, chimney, open forge) ---- */
  {
    const x0 = 306, x1 = 388, w = x1 - x0, top = 60;
    tin(x0 - 3, top - 16, w + 6, 16, '#56606e', '#76808e', '#424a56'); P(x0 - 3, top - 17, w + 6, 2, '#2e343c'); P(x0 - 3, top - 1, w + 6, 1, '#2e343c');
    // chimney
    brick(x1 - 22, 22, 12, top - 16 - 22 + 2, '#8a4a3a', '#7a3e30', '#4a2a22', 4, 2); P(x1 - 24, 20, 16, 3, '#3a2a26'); P(x1 - 24, 20, 16, 1, '#6a5a56');
    brick(x0, top, w, NB - top, '#827a72', '#746c66', '#4e4842', 7, 4);
    P(x0, top, w, 1, '#3a3430');
    // sign with an anvil
    P(x0 + 6, top + 3, w - 12, 10, '#2a1a10'); P(x0 + 7, top + 4, w - 14, 8, '#e8dcc0'); text('BLACKSMITH', ((x0 + x1) >> 1) + 5, top + 6, '#2a1a10');
    const ax = x0 + 13; P(ax - 4, top + 6, 8, 2, '#3a3a42'); P(ax - 5, top + 6, 1, 1, '#3a3a42'); P(ax - 1, top + 8, 3, 1, '#3a3a42'); P(ax - 3, top + 9, 7, 1, '#3a3a42');
    // open forge: timber frame, dark inside, glowing hearth, bellows, tools on the wall
    const fx0 = 344, fx1 = 382;
    P(fx0 - 3, 74, fx1 - fx0 + 6, 3, '#6a4426'); post(fx0 - 3, 77, NB); post(fx1, 77, NB);
    P(fx0, 77, fx1 - fx0, NB - 77, '#1e120c'); P(fx0, 77, fx1 - fx0, 3, '#140a06');
    P(fx0 + 8, 88, 22, 12, '#4a3a34'); P(fx0 + 8, 88, 22, 1, '#6a5a54'); // hearth
    P(fx0 + 11, 90, 16, 5, '#ff7a2a'); P(fx0 + 13, 91, 12, 3, '#ffc23a'); P(fx0 + 16, 91, 6, 2, '#fff27a');
    L.warm.push({ x: fx0 + 19, y: 92, r: 22, c: '#ff8a3a', a: 0.55, always: true });
    P(fx0 + 2, 92, 6, 4, '#6a3a22'); P(fx0 + 2, 96, 6, 1, '#3a2012'); // bellows
    for (const [tx, tl] of [[fx0 + 4, 7], [fx0 + 8, 9], [fx0 + 30, 8], [fx0 + 34, 6]]) { P(tx, 80, 1, tl, '#8a8a92'); P(tx - 1, 80, 3, 2, '#5a5a62'); }
    // left part: small window + horseshoes on the wall + door
    win(x0 + 6, 80, 14, 12, {});
    for (const hx of [x0 + 24, x0 + 30]) { P(hx, 81, 4, 1, '#9aa3ad'); P(hx, 82, 1, 4, '#9aa3ad'); P(hx + 3, 82, 1, 4, '#9aa3ad'); }
    shade(x0, NB, w, 4, '#b0a0b0');
  }

  /* ---- CASINO (two storeys, marquee, balcony, batwing doors) ---- */
  {
    const x0 = 414, x1 = 544, w = x1 - x0, top = 30;
    // fancy false front crown
    const cx0 = x0 + 30, cx1 = x1 - 30;
    clap(cx0, top - 12, cx1 - cx0, 12, '#7a2030', '#62182a', '#8a2a3a'); P(cx0 + 12, top - 18, cx1 - cx0 - 24, 6, '#7a2030');
    P(cx0 - 2, top - 13, cx1 - cx0 + 4, 2, '#d8b04a'); P(cx0 + 10, top - 19, cx1 - cx0 - 20, 2, '#d8b04a'); P(cx0 + 10, top - 19, cx1 - cx0 - 20, 1, '#ffe08a');
    P(((cx0 + cx1) >> 1) - 3, top - 24, 7, 5, '#d8b04a'); P(((cx0 + cx1) >> 1) - 1, top - 26, 3, 2, '#d8b04a'); // finial
    clap(x0, top, w, NB - top, '#7a2030', '#62182a', '#8a2a3a');
    P(x0 - 2, top - 2, w + 4, 3, '#d8b04a'); P(x0 - 2, top - 2, w + 4, 1, '#ffe08a');
    P(x0, top, 2, NB - top, '#d8b04a'); P(x1 - 2, top, 2, NB - top, '#d8b04a');
    // marquee (bulbs + the word are drawn live too)
    P(x0 + 16, top + 3, w - 32, 16, '#2a0a12'); P(x0 + 17, top + 4, w - 34, 14, '#1a0608');
    for (let x = x0 + 18; x < x1 - 18; x += 4) { P(x, top + 4, 2, 1, '#ffe27a'); P(x, top + 17, 2, 1, '#ffe27a'); }
    text('CASINO', (x0 + x1) >> 1, top + 8, '#ffd23a', { outline: ART.ink });
    // upstairs windows, curtains
    for (let i = 0; i < 4; i++) {
      const wx = x0 + 10 + i * 30; win(wx, 54, 17, 12, { frame: '#3a0e16', glass: '#4a5a7a', cross: false, warm: true });
      P(wx, 54, 3, 12, '#b02a40'); P(wx + 14, 54, 3, 12, '#b02a40');
    }
    // balcony: deck, railing, shadow below
    P(x0 - 3, 70, w + 6, 4, '#5a1a22'); P(x0 - 3, 70, w + 6, 1, '#d8b04a'); P(x0 - 3, 73, w + 6, 1, '#3a0e16');
    P(x0 - 3, 62, w + 6, 2, '#d8b04a'); for (let x = x0 - 2; x < x1 + 3; x += 4) P(x, 64, 1, 6, '#d8b04a');
    shade(x0, 74, w, 5, '#9a8aa0'); shade(x0 - 3, NB, w + 6, 8, '#a898b0');
    // downstairs: windows with lamps behind, batwing doors, card suits
    win(x0 + 8, 82, 40, 14, { frame: '#3a0e16', glass: '#4a5a7a', cross: true, warm: true });
    win(x1 - 48, 82, 40, 14, { frame: '#3a0e16', glass: '#4a5a7a', cross: true, warm: true });
    P(471, 80, 16, NB - 80, '#140608'); L.win.push({ x: 471, y: 80, w: 16, h: 6, cross: false, frame: '#140608', warm: true }); L.win.push({ x: 471, y: 98, w: 16, h: 6, cross: false, frame: '#140608', warm: true });
    P(471, 86, 7, 12, '#a0603a'); P(479, 86, 7, 12, '#a0603a'); for (const bx of [472, 480]) { P(bx, 88, 5, 1, '#6a3a22'); P(bx, 92, 5, 1, '#6a3a22'); P(bx, 95, 5, 1, '#6a3a22'); }
    P(470, 79, 18, 1, '#d8b04a');
    for (const [sx, c] of [[x0 + 54, '#ffd23a'], [x1 - 56, '#ffd23a']]) { P(sx, 88, 3, 3, c); P(sx - 1, 89, 5, 1, c); P(sx + 1, 91, 1, 2, c); }
    // red carpet onto the boardwalk
    P(470, NB, 18, Y.walkFront - NB, '#a0203a'); P(470, NB, 1, Y.walkFront - NB, '#d8b04a'); P(487, NB, 1, Y.walkFront - NB, '#d8b04a');
  }

  /* ---- water tower in the alley behind ---- */
  {
    const x = 552, top = 18;
    for (const lx of [x + 2, x + 30]) P(lx, top + 30, 3, NB - 6 - top - 30, '#5a3a22');
    for (let y = top + 36; y < NB - 8; y += 12) { P(x + 3, y, 28, 1, '#5a3a22'); }
    P(x, top + 8, 34, 24, '#8a5a32'); for (let xx = x + 2; xx < x + 34; xx += 4) P(xx, top + 8, 1, 24, '#6a4226');
    P(x, top + 13, 34, 1, '#3a3a42'); P(x, top + 25, 34, 1, '#3a3a42');
    P(x - 2, top + 4, 38, 4, '#5a4a42'); P(x + 4, top, 26, 4, '#5a4a42'); P(x + 12, top - 3, 10, 3, '#5a4a42'); P(x - 2, top + 4, 38, 1, '#7a6a62');
    // barrels + crates in the alley
    P(554, 94, 8, 10, '#7a4a28'); P(554, 96, 8, 1, '#3a3a42'); P(554, 101, 8, 1, '#3a3a42'); P(564, 96, 9, 8, '#9a6a3a'); P(564, 96, 9, 1, '#b8844e'); P(565, 97, 7, 6, '#00000000');
  }

  /* ---- GOLD MINE (hill closing the street, timber portal, rails, carts) ---- */
  {
    // the hill + its rock face
    const prof = (x) => x < 700 ? 200 : Math.round(Math.max(14, 70 - (x - 700) * 0.42 + Math.sin(x * 0.07) * 3 + Math.sin(x * 0.19) * 2));
    for (let x = 690; x < TOWN_W; x++) {
      const t = prof(x);
      if (t >= NB) continue;
      P(x, t, 1, NB - t, ((x * 7) % 11) < 2 ? '#7a6050' : '#8a6e58');
      P(x, t, 1, 2, '#a48a70');
      for (let y = t + 6; y < NB; y += 9) if (((x + y * 3) % 17) < 9) P(x, y + ((x >> 3) % 3), 1, 1, '#6a5244'); // strata
    }
    for (let i = 0; i < 40; i++) { const x = 700 + r() * 330, t = prof(x) + 4 + r() * 30; if (t < NB - 4) { P(x, t, 4 + r() * 4, 2, '#6a5244'); P(x, t - 1, 3, 1, '#b09a80'); } }
    for (let i = 0; i < 8; i++) { const x = 720 + r() * 300, t = prof(x); P(x, t - 3, 3, 3, '#5a7a3a'); P(x + 1, t - 4, 1, 1, '#7a9a4a'); } // scrub on top
    // the hill wraps round across the east end of the street
    for (let y = 60; y < TOWN_H; y++) {
      const ex = 990 + Math.round(Math.sin(y * 0.11) * 6 + Math.sin(y * 0.31) * 3) - (y > 120 ? 0 : (120 - y) * 0.4);
      P(ex, y, TOWN_W - ex, 1, ((y * 5) % 13) < 3 ? '#7a6050' : '#8a6e58'); P(ex, y, 2, 1, '#a48a70');
    }
    for (const [bx, by, bw] of [[970, 150, 18], [952, 176, 14], [978, 186, 20], [960, 124, 12]]) { P(bx, by - 6, bw, 7, '#8a6e58'); P(bx + 2, by - 8, bw - 4, 2, '#a48a70'); P(bx, by, bw, 1, '#5a4434'); }
    // timber portal
    const px0 = 790, px1 = 846;
    P(px0 + 4, 60, px1 - px0 - 8, NB - 60, '#0c0806');
    for (let y = 60; y < NB; y += 2) P(px0 + 6, y, px1 - px0 - 12, 1, y < 80 ? '#120c08' : '#1a120c');
    P(px0, 54, px1 - px0, 6, '#8a5a32'); P(px0, 54, px1 - px0, 1, '#b07a40'); P(px0, 59, px1 - px0, 1, '#4a2e18');
    post(px0, 60, NB, '#8a5a32', '#4a2e18'); P(px0 + 3, 60, 2, NB - 60, '#8a5a32'); post(px1 - 5, 60, NB, '#8a5a32', '#4a2e18'); P(px1 - 3, 60, 2, NB - 60, '#8a5a32');
    for (const bx of [px0 + 14, px1 - 18]) P(bx, 60, 4, 6, '#6a4426'); // braces
    // sign
    P(px0 + 4, 40, px1 - px0 - 8, 12, '#3a2012'); P(px0 + 5, 41, px1 - px0 - 10, 10, '#5a3820'); text('GOLD MINE', (px0 + px1) >> 1, 43, '#ffd23a', { outline: ART.ink });
    P(px0 + 10, 52, 1, 2, '#3a2012'); P(px1 - 11, 52, 1, 2, '#3a2012');
    // lanterns on the posts
    for (const lx of [px0 - 3, px1 + 1]) { P(lx, 70, 3, 5, '#3a2a1a'); P(lx + 1, 71, 1, 3, '#ffcf6a'); L.lamp.push({ x: lx + 1, y: 72, r: 14 }); }
    // rails out of the tunnel down into the yard
    for (let y = 62; y < 150; y += 3) P(808, y, 20, 1, y < NB ? '#2a1a12' : '#6a4426');
    for (const rx of [810, 824]) { P(rx, 62, 2, 88, '#8a8a92'); P(rx, 62, 1, 88, '#b0b0b8'); }
    P(806, 148, 24, 4, '#6a4426'); P(806, 148, 24, 1, '#9a6a3a'); // buffer stop
    // tailings pile + tools
    for (let i = 0; i < 26; i++) { const k = r(); P(744 + k * 34, 98 - Math.sin(k * Math.PI) * 10 + r() * 6, 3, 2, r() < 0.5 ? '#7a6858' : '#968272'); }
    P(856, 84, 1, 20, '#7a4e2a'); P(853, 83, 7, 2, '#8a8a92'); P(862, 86, 1, 18, '#7a4e2a'); P(860, 102, 5, 3, '#8a8a92');
  }
}

/* the south side: roofs of the buildings across the street + chimneys */
function paintSouth(K, L) {
  const { P, shingles, tin, brick, r, shade } = K, S = Y.sb;
  const roofs = [
    { x: 70, w: 100, kind: 'shingle', c: ['#7a4a2a', '#56321c', '#9a6440'] },
    { x: 186, w: 112, kind: 'flat', c: ['#5a5660', '#46424c', '#77737e'] },
    { x: 304, w: 118, kind: 'tin', c: ['#8a3a2a', '#a8584a', '#6a2a1e'] },
    { x: 462, w: 140, kind: 'barn', c: ['#8a3a2a', '#6a2a1e', '#a84a3a'] },
    { x: 610, w: 92, kind: 'shingle', c: ['#4a5a6a', '#34404c', '#6a7a8a'] },
  ];
  for (const R of roofs) {
    if (R.kind === 'shingle') { shingles(R.x, S, R.w, 14, R.c[0], R.c[1], R.c[2]); P(R.x, S + 14, R.w, 2, R.c[1]); shingles(R.x, S + 16, R.w, TOWN_H - S - 16, R.c[2], R.c[1]); }
    else if (R.kind === 'tin') { tin(R.x, S, R.w, 13, R.c[0], R.c[1], R.c[2]); P(R.x, S + 13, R.w, 2, '#3a1a12'); tin(R.x, S + 15, R.w, TOWN_H - S - 15, R.c[1], R.c[0], R.c[2]); }
    else if (R.kind === 'barn') { shingles(R.x, S, R.w, 12, R.c[0], R.c[1]); P(R.x, S + 12, R.w, 2, '#3a1a12'); shingles(R.x, S + 14, R.w, TOWN_H - S - 14, R.c[2], R.c[1]); P(R.x + R.w / 2 - 8, S + 2, 16, 8, '#3a2012'); P(R.x + R.w / 2 - 7, S + 3, 14, 7, '#d8b060'); for (let i = 0; i < 5; i++) P(R.x + R.w / 2 - 6 + r() * 12, S + 3 + r() * 5, 2, 1, '#b08a40'); }
    else { P(R.x, S, R.w, TOWN_H - S, R.c[0]); P(R.x, S, R.w, 2, R.c[2]); P(R.x, S, 2, TOWN_H - S, R.c[2]); P(R.x + R.w - 2, S, 2, TOWN_H - S, R.c[1]); for (let i = 0; i < 30; i++) P(R.x + 3 + r() * (R.w - 6), S + 3 + r() * 22, 2, 1, R.c[1]); P(R.x + 20, S + 8, 14, 8, '#8ab0c8'); P(R.x + 20, S + 8, 14, 1, '#c8e0ec'); P(R.x + 70, S + 6, 9, 9, '#7a4a28'); P(R.x + 70, S + 6, 9, 2, '#9a6a3a'); }
    shade(R.x, S - 3, R.w, 3, '#9a8aa0'); // eave shadow on the boardwalk
  }
  // chimneys / stovepipes poking up
  for (const [x, h] of [[96, 10], [150, 8], [330, 12], [398, 10], [640, 9]]) { brick(x, S - h + 4, 7, h, '#8a4a3a', '#7a3e30', '#4a2a22', 3, 2); P(x - 1, S - h + 3, 9, 2, '#3a2a26'); L.smoke = L.smoke || []; L.smoke.push({ x: x + 3, y: S - h + 2 }); }
  P(548, S - 8, 3, 12, '#4a4a52'); P(547, S - 9, 5, 2, '#2a2a32');
  // gaps: a fence, a hay wagon spot, then the open desert by the mine
  for (let x = 172; x < 186; x += 4) { P(x, S - 6, 2, 10, '#7a4e2a'); } P(170, S - 4, 16, 1, '#9a6a3a'); P(170, S, 16, 1, '#9a6a3a');
  for (let x = 704; x < 960; x += 6) { P(x, S - 6, 2, 9, '#7a4e2a'); P(x, S - 6, 2, 1, '#9a6a3a'); } P(704, S - 4, 256, 1, '#9a6a3a'); P(704, S - 1, 256, 1, '#9a6a3a');
  P(704, S + 3, 290, TOWN_H - S - 3, '#d2a872');
  for (let i = 0; i < 4; i++) { const x = 720 + i * 60 + r() * 20; P(x, S + 6, 4, 14, '#3e7a3a'); P(x + 1, S + 6, 1, 14, '#5a9a4a'); P(x - 3, S + 10, 3, 3, '#3e7a3a'); P(x + 4, S + 8, 3, 3, '#3e7a3a'); }
  // west end: open desert, cactus, the trail
  for (let y = S - 8; y < TOWN_H; y += 2) P(0, y, 60, 2, (y >> 1) % 3 ? '#d8b07a' : '#d2a872');
  for (const [x, y] of [[14, 96], [52, 186], [8, 182]]) { P(x, y - 14, 4, 14, '#3e7a3a'); P(x + 1, y - 14, 1, 14, '#5a9a4a'); P(x - 3, y - 10, 3, 3, '#3e7a3a'); P(x + 4, y - 8, 3, 3, '#3e7a3a'); }
  for (const [x, y] of [[40, 100], [6, 120]]) { P(x, y - 3, 7, 3, '#9a8576'); P(x + 1, y - 4, 4, 1, '#c9b8a6'); }
}

/* ------------------------------------------------------------------ */
/* sprites: townsfolk, horses, props                                    */
/* ------------------------------------------------------------------ */
const FOLK_MATS = {
  deputy: { h: '#5a4630', j: '#c9a64a', c: '#6a5a3a', w: '#d8c8a8', r: '#3a5a8a', a: '#2a1a10', p: '#4a4038', P: '#3a3028' },
  lady: { h: '#7a3a8a', j: '#e8c0f0', c: '#7a3a8a', w: '#f0e0f0', r: '#e8c0f0', p: '#8a3a9a', P: '#6a2a7a', a: '#5a1a6a', k: '#6a3a1a' },
  townsman: { h: '#2e2a30', j: '#8a1a1a', c: '#4a4a5a', w: '#e8e0d0', r: '#2a2a3a', p: '#5a4a3a', P: '#4a3a2a' },
  prospector: { h: '#6a5a40', j: '#4a3a2a', c: '#8a6a4a', w: '#c8b898', r: '#d8d8d4', p: '#5a4a7a', P: '#4a3a6a', a: '#3a2a1a' },
  smith: { h: '#2a1a10', j: '#5a3520', c: '#4a3a30', w: '#d8c8a8', r: '#8a2a10', a: '#2a1a10' },
  dealer: { h: '#1a1618', j: '#b02a2a', c: '#202030', w: '#efe6d6', r: '#b02a2a', a: '#1a1214' },
};
const DRESS = {
  1: '..........hhh.........', 2: '........hhhhhhh.......', 3: '.......hjjjjjjjh......', 4: '.......kkkkkkkk.......',
  13: '......cwwwwwwwwc......', 14: '.....s.cppppppc.s.....', 15: '......pppppppppp......',
  16: '.....pppppppppppp.....', 17: '.....pPppppppppPp.....', 18: '....pppppppppppppp....', 19: '....pPpppppppppPpp....', 20: '....pppppppppppppp....', 21: '.......bb....bb.......',
};
function folkSprite(kind, frame = 0) {
  let rows = SP.COWBOY.idle[frame % 2];
  if (kind === 'lady') rows = withRows(rows, DRESS);
  if (kind !== 'deputy' && kind !== 'townsman') rows = rows.map((row, i) => (i === 15 || i === 16) ? row.slice(0, 17) + '.' + row.slice(18) : row); // no six-gun
  return buildSprite(rows, ART, { key: 'twn-' + kind + frame, mats: FOLK_MATS[kind] });
}

const HORSE_COATS = [
  { coat: '#8a5530', dk: '#5e3a20', lt: '#b07a45', mane: '#2a1a14', blanket: '#3a5a8a' },
  { coat: '#3a2a24', dk: '#22160f', lt: '#5a463a', mane: '#140c08', blanket: '#b02a2a' },
  { coat: '#d8ccb8', dk: '#a89a88', lt: '#f0e8da', mane: '#6a5a4a', blanket: '#3a7a3a' },
];
/** Standing horse, side-on, tied up. Anchor = bottom-centre (hooves). */
const horseCache = new Map();
function horseSprite(ci, swish = 0) {
  const key = ci * 2 + swish;
  if (!horseCache.has(key)) horseCache.set(key, paintHorse(ci, swish));
  return horseCache.get(key);
}
function paintHorse(ci, swish) {
  const W = 40, H = 32, ox = 20, oy = H - 2, col = HORSE_COATS[ci];
  const c = makeCanvas(W, H), cx = ctx2d(c);
  const P = (x, y, w, h, cc) => { cx.fillStyle = cc; cx.fillRect(Math.round(ox + x), Math.round(oy + y), w, h); };
  const leg = (x, near) => { const cc = near ? col.coat : col.dk; P(x, -11, 3, 7, cc); P(x, -4, 2, 4, cc); P(x - 1, 0, 3, 1, '#1b1218'); };
  leg(-8, false); leg(7, false);
  // tail
  P(-13, -17, 3, 3, col.mane); P(-15, -14, 3, 6, col.mane); P(-15 + swish, -8, 2, 4, col.mane);
  for (let dy = -5; dy <= 5; dy++) { const hw = Math.floor(11 * Math.sqrt(1 - (dy * dy) / 30)); P(-hw, -15 + dy, hw * 2 + 1, 1, dy > 2 ? col.dk : dy < -3 ? col.lt : col.coat); }
  // neck + head held low (grazing-ish rest)
  P(8, -22, 5, 8, col.coat); P(11, -25, 5, 6, col.coat); P(15, -22, 5, 4, col.coat); P(19, -21, 1, 2, col.dk); P(14, -23, 1, 1, '#1b1218'); P(12, -27, 2, 3, col.coat);
  P(7, -22, 2, 8, col.mane); P(9, -26, 3, 2, col.mane);
  leg(-6, true); leg(9, true);
  P(-6, -21, 11, 4, col.blanket); P(-4, -23, 8, 3, '#4a2a18'); P(4, -25, 2, 2, '#4a2a18'); // saddle
  P(17, -20, 1, 1, '#3a2414');
  gradeCanvas(c, ART, { dither: false });
  // ink outline
  const img = cx.getImageData(0, 0, W, H), d = img.data, out = cx.createImageData(W, H), o = out.data;
  const ink = [0x1b, 0x12, 0x18], op = (x, y) => x >= 0 && y >= 0 && x < W && y < H && d[(y * W + x) * 4 + 3] > 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    if (d[i + 3] > 0) { o[i] = d[i]; o[i + 1] = d[i + 1]; o[i + 2] = d[i + 2]; o[i + 3] = 255; }
    else if (op(x - 1, y) || op(x + 1, y) || op(x, y - 1) || op(x, y + 1)) { o[i] = ink[0]; o[i + 1] = ink[1]; o[i + 2] = ink[2]; o[i + 3] = 255; }
  }
  cx.putImageData(out, 0, 0);
  return { c, w: W, h: H, pad: 0 };
}

/** Everything that sorts with the player by its base y. Each item: {y, draw(cx, t, lit)}. */
function makeProps(L) {
  const items = [], R = (cx, x, y, w, h, c) => { cx.fillStyle = ART.gc(c); cx.fillRect(Math.round(x), Math.round(y), w, h); };
  const add = (y, draw) => items.push({ y, draw });
  // porch / balcony posts along the boardwalk edge (you walk behind them)
  for (const x of [81, 169, 413, 478, 543]) add(Y.walkFront, (cx) => { R(cx, x, 72, 3, Y.walkFront - 72, '#7a4e2a'); R(cx, x + 2, 72, 1, Y.walkFront - 72, '#4a2e18'); R(cx, x - 1, Y.walkFront - 2, 5, 2, '#5a3820'); });
  // lamp posts
  for (const [x, y] of [[188, Y.walkFront], [300, Y.walkFront], [402, Y.walkFront], [596, Y.walkFront], [700, 124], [120, Y.sb], [444, Y.sb], [770, Y.sb]]) {
    add(y, (cx, t, lit) => { R(cx, x, y - 34, 2, 34, '#2e2a30'); R(cx, x - 1, y - 2, 4, 2, '#2e2a30'); R(cx, x - 2, y - 40, 6, 7, '#2e2a30'); R(cx, x - 1, y - 39, 4, 5, lit ? '#ffcf6a' : '#8a7a5a'); R(cx, x - 2, y - 41, 6, 1, '#4a4650'); });
    L.lamp.push({ x: x + 1, y: y - 37, r: 20 });
  }
  // hitching rails + horses
  for (const [x0, x1, y] of [[88, 126, 128], [420, 470, 162], [500, 540, 162]]) add(y, (cx) => { R(cx, x0, y - 9, x1 - x0, 2, '#8a5a32'); R(cx, x0, y - 9, x1 - x0, 1, '#a8784a'); R(cx, x0 + 1, y - 7, 2, 7, '#5a3820'); R(cx, x1 - 3, y - 7, 2, 7, '#5a3820'); });
  const horses = [[106, 138, 0, true], [446, 172, 1, false], [520, 172, 2, true]];
  for (const [x, y, ci, flip] of horses) { add(y, (cx, t) => { const swish = Math.sin(t * 2 + x) > 0.6 ? 1 : 0; drawSprite(cx, horseSprite(ci, swish), x, y, { flip }); }); }
  // water troughs, barrels, crates
  for (const [x, y] of [[140, 130], [560, 126]]) add(y, (cx) => { R(cx, x, y - 7, 22, 7, '#6a4426'); R(cx, x + 1, y - 7, 20, 2, '#5fa0c8'); R(cx, x + 1, y - 7, 20, 1, '#9ad0e8'); R(cx, x, y - 1, 22, 1, '#3e2614'); });
  for (const [x, y] of [[290, 112], [302, 114], [548, 113], [640, 172], [694, 112]]) add(y, (cx) => { R(cx, x, y - 10, 8, 10, '#7a4a28'); R(cx, x, y - 10, 8, 1, '#9a6a3a'); R(cx, x, y - 8, 8, 1, '#3a3a42'); R(cx, x, y - 3, 8, 1, '#3a3a42'); R(cx, x + 2, y - 9, 1, 8, '#9a6a3a'); });
  // covered wagon parked by the casino
  add(156, (cx) => {
    const x = 578, y = 156;
    R(cx, x, y - 14, 34, 5, '#7a4a28'); R(cx, x, y - 14, 34, 1, '#9a6a3a');
    R(cx, x + 2, y - 28, 30, 14, '#ece2cc'); R(cx, x + 4, y - 31, 26, 3, '#ece2cc'); for (const hx of [x + 8, x + 17, x + 26]) R(cx, hx, y - 30, 1, 16, '#c8b898');
    for (const wx of [x + 4, x + 26]) { R(cx, wx, y - 9, 8, 8, '#4a2e18'); R(cx, wx + 1, y - 8, 6, 6, '#8a5a32'); R(cx, wx + 3, y - 6, 2, 2, '#4a2e18'); }
    R(cx, x + 34, y - 11, 10, 1, '#5a3820');
  });
  // anvil + quench barrel + grindstone at the smithy
  add(112, (cx) => { const x = 352; R(cx, x, y0(112) - 8, 14, 3, '#4a4a52'); R(cx, x, y0(112) - 8, 14, 1, '#9a9aa2'); R(cx, x - 3, y0(112) - 7, 3, 2, '#4a4a52'); R(cx, x + 4, y0(112) - 5, 6, 5, '#3a3a42'); });
  add(113, (cx) => { const x = 386; R(cx, x, 103, 9, 10, '#5a3820'); R(cx, x + 1, 104, 7, 2, '#3a5a7a'); R(cx, x, 106, 9, 1, '#3a3a42'); });
  // ore carts on the rails + gold glints
  add(140, (cx, t) => { const x = 808, y = 140; R(cx, x, y - 10, 20, 8, '#5a5a62'); R(cx, x, y - 10, 20, 1, '#8a8a92'); R(cx, x + 1, y - 9, 18, 3, '#6a4426'); for (const [dx, dy] of [[3, -13], [7, -14], [11, -13], [15, -12], [5, -12], [13, -14]]) R(cx, x + dx, y + dy, 3, 3, '#ffd23a'); if ((t * 2 | 0) % 3 === 0) R(cx, x + 8, y - 15, 1, 1, '#ffffff'); R(cx, x + 2, y - 2, 4, 3, '#2a2630'); R(cx, x + 14, y - 2, 4, 3, '#2a2630'); });
  add(112, (cx) => { const x = 752, y = 112; for (const [dx, dy] of [[0, 0], [10, 0], [5, -8]]) { R(cx, x + dx, y + dy - 9, 10, 9, '#9a6a3a'); R(cx, x + dx, y + dy - 9, 10, 1, '#b8844e'); R(cx, x + dx + 1, y + dy - 6, 8, 1, '#6a4426'); }
    R(cx, x + 22, y - 6, 12, 6, '#8a2a1a'); R(cx, x + 22, y - 6, 12, 1, '#b04a2a'); drawText(cx, 'TNT', x + 28, y - 5, { align: 'c', font: 'small', color: ART.gc('#f0e0c0') }); });
  // the quest board: two posts, a shingle cap, posters (one marked ready to claim)
  add(134, (cx, t) => {
    const x0 = 604, x1 = 650, y = 134;
    R(cx, x0 + 2, y - 36, 3, 36, '#6a4426'); R(cx, x1 - 5, y - 36, 3, 36, '#6a4426');
    R(cx, x0, y - 34, x1 - x0, 24, '#4a2e18'); R(cx, x0 + 1, y - 33, x1 - x0 - 2, 22, '#8a6038');
    R(cx, x0 - 3, y - 40, x1 - x0 + 6, 6, '#5a3a24'); for (let x = x0 - 3; x < x1 + 3; x += 3) R(cx, x, y - 36, 1, 2, '#3a2414'); R(cx, x0 - 3, y - 40, x1 - x0 + 6, 1, '#7a5232');
    for (let i = 0; i < 3; i++) {
      const px = x0 + 4 + i * 14, py = y - 31 + (i === 1 ? 1 : 0);
      R(cx, px, py, 11, 15, '#efe2c0'); R(cx, px + 1, py + 1, 9, 2, '#a02a20'); R(cx, px + 2, py + 4, 7, 5, '#8a6a4a'); R(cx, px + 1, py + 11, 9, 1, '#5a3a22'); R(cx, px + 2, py + 13, 6, 1, '#5a3a22');
      R(cx, px + 5, py - 1, 1, 1, '#9aa3ad');
    }
  });
  // well in the plaza
  add(152, (cx) => {
    const x = 676, y = 152;
    R(cx, x - 12, y - 10, 24, 10, '#8a8278'); for (let i = 0; i < 6; i++) R(cx, x - 12 + i * 4, y - 10 + (i % 2) * 4, 3, 2, '#a49a8e'); R(cx, x - 10, y - 12, 20, 3, '#3a3a52');
    R(cx, x - 12, y - 30, 2, 20, '#6a4426'); R(cx, x + 10, y - 30, 2, 20, '#6a4426'); R(cx, x - 15, y - 34, 30, 5, '#7a5232'); R(cx, x - 15, y - 34, 30, 1, '#9a6a42');
    R(cx, x - 1, y - 29, 1, 10, '#c8b898'); R(cx, x - 3, y - 20, 5, 4, '#7a4a28');
  });
  // trail signpost at the west end
  add(146, (cx) => {
    const x = 30, y = 146;
    R(cx, x, y - 38, 3, 38, '#6a4426');
    R(cx, x - 18, y - 36, 30, 9, '#3a2012'); R(cx, x - 17, y - 35, 28, 7, '#a8784a'); R(cx, x - 21, y - 34, 3, 5, '#a8784a'); R(cx, x - 22, y - 33, 1, 3, '#a8784a');
    drawText(cx, 'TRAIL', x - 3, y - 34, { align: 'c', font: 'small', color: ART.gc('#3a2012') });
    R(cx, x - 6, y - 24, 22, 8, '#3a2012'); R(cx, x - 5, y - 23, 20, 6, '#c8a070');
  });
  return items;
}
const y0 = (y) => y;

/** Townsfolk: some stand about, some stroll back and forth (x0..x1). */
export const FOLK = [
  { kind: 'deputy', x: 156, y: 112, flip: true },
  { kind: 'smith', x: 344, y: 113 },
  { kind: 'dealer', x: 532, y: 111, flip: true },
  { kind: 'prospector', x: 868, y: 126, flip: true },
  { kind: 'lady', x: 500, y: 111, x0: 422, x1: 514, v: 7, flip: true },
  { kind: 'townsman', x: 270, y: 147, x0: 196, x1: 556, v: 15 },
  { kind: 'townsman', x: 740, y: 156, x0: 712, x1: 930, v: 12, flip: true },
];
/** Idle + walk frames for a townsfolk kind (the lady's skirt has no legs to walk with). */
export function folkFrames(kind) {
  const idle = [folkSprite(kind, 0), folkSprite(kind, 1)];
  if (kind === 'lady') return { idle, walk: [idle[0], idle[0], idle[1], idle[1]] };
  const walk = SP.COWBOY.walk.map((rows, i) => {
    const r = kind !== 'deputy' && kind !== 'townsman' ? rows.map((row, j) => (j === 15 || j === 16) ? row.slice(0, 17) + '.' + row.slice(18) : row) : rows;
    return buildSprite(r, ART, { key: 'twn-' + kind + 'w' + i, mats: FOLK_MATS[kind] });
  });
  return { idle, walk };
}

/** Feet boxes you can't walk through: [x0, y0, x1, y1]. */
export const SOLIDS = [
  [86, 124, 127, 139], // sheriff hitching rail + horse
  [140, 123, 162, 130], [560, 119, 582, 126], // troughs
  [290, 109, 310, 114], [548, 110, 556, 113], [640, 169, 648, 172], [694, 109, 702, 112], // barrels
  [578, 150, 622, 156], // wagon
  [349, 107, 366, 112], [386, 107, 395, 113], // anvil, quench barrel
  [806, 134, 830, 141], [806, 146, 830, 151], // ore cart, buffer stop
  [752, 103, 786, 112], // crates + TNT
  [604, 128, 650, 134], // quest board
  [664, 143, 688, 152], // well
  [27, 141, 34, 146], // trail sign
  [420, 158, 470, 163], [500, 158, 540, 163], [426, 166, 466, 173], [500, 166, 540, 173], // casino rails + horses
  ...[[188, Y.walkFront], [300, Y.walkFront], [402, Y.walkFront], [596, Y.walkFront], [700, 124], [120, Y.sb], [444, Y.sb], [770, Y.sb]].map(([x, y]) => [x - 1, y - 2, x + 3, y]), // lamp posts
];
/** Roof perches for the crows: they fly off when you walk close. */
export const PERCHES = [[96, 43], [150, 43], [446, 26], [512, 26], [326, 43], [566, 21], [880, 31], [930, 24]];

const cache = new Map();
/** Paint (once per time of day) the street, already tinted for the hour, with lit windows baked in. */
export function paintTown(time = 'day') {
  if (cache.has(time)) return cache.get(time);
  const W = TOWN_W, H = TOWN_H, L = makeLights(), T = TIMES[time];
  const scene = makeCanvas(W, H), cx = ctx2d(scene), K = kit(cx, 41);
  paintMesas(K, time);
  paintGround(K, L);
  paintBuildings(K, L);
  paintSouth(K, L);
  gradeCanvas(scene, ART);
  if (T.tint) tintCanvas(scene, T.tint);
  if (T.lit > 0) for (const w of L.win) { // windows glow warm after dark
    cx.globalAlpha = T.lit; cx.fillStyle = ART.gc(w.warm ? '#ffb85a' : '#ffcf6a'); cx.fillRect(w.x, w.y, w.w, w.h); cx.globalAlpha = 1;
    if (w.cross) { cx.fillStyle = ART.gc(w.frame); cx.fillRect(w.x + (w.w >> 1), w.y, 1, w.h); cx.fillRect(w.x, w.y + (w.h >> 1), w.w, 1); }
  }
  const sky = makeCanvas(W, H); paintSky(ctx2d(sky), time, W, H);
  const town = { time, scene, sky, skyTop: T.sky[0], L, props: makeProps(L), tint: T.tint, lit: T.lit };
  cache.set(time, town);
  return town;
}
/** Multiply a canvas by a colour, keeping its alpha. `keep` is a scratch canvas the same size (or made here). */
export function tintCanvas(c, tint, keep = null) {
  const k = keep || makeCanvas(c.width, c.height), kx = ctx2d(k), cx = ctx2d(c);
  kx.clearRect(0, 0, k.width, k.height); kx.drawImage(c, 0, 0);
  cx.globalCompositeOperation = 'multiply'; cx.fillStyle = tint; cx.fillRect(0, 0, c.width, c.height);
  cx.globalCompositeOperation = 'destination-in'; cx.drawImage(k, 0, 0); cx.globalCompositeOperation = 'source-over';
}

/** The things that light up and move on their own, drawn over everything (world coords; x0..x1 = what's on screen). */
export function drawTownLights(cx, town, t, x0, x1, questReady) {
  const L = town.L, C = (h) => ART.gc(h), lit = town.lit, vis = (x, r = 40) => x > x0 - r && x < x1 + r;
  if (lit > 0) {
    for (const w of L.win) if (vis(w.x)) glow(cx, ART, w.x + (w.w >> 1), w.y + (w.h >> 1), Math.max(10, w.w), '#ffb347', 0.3 * lit);
    for (const l of L.lamp) if (vis(l.x)) glow(cx, ART, l.x, l.y, l.r, '#ffcf6a', 0.45 * lit + Math.sin(t * 9 + l.x) * 0.05);
  }
  for (const g of L.warm) if ((g.always || lit > 0) && vis(g.x)) glow(cx, ART, g.x, g.y, g.r, g.c, g.a * (g.always ? 1 : lit) + Math.sin(t * 11 + g.x) * 0.04);
  if (vis(479, 60)) { // casino bulbs chase
    for (let i = 0, x = 432; x < 526; x += 4, i++) { const on = (i + Math.floor(t * 6)) % 3 === 0; cx.fillStyle = C(on ? '#fff27a' : '#8a5a10'); cx.fillRect(x, 34, 2, 1); cx.fillRect(x, 47, 2, 1); }
    if (lit > 0) { glow(cx, ART, 479, 41, 40, '#ff5a8a', 0.3 * lit); drawText(cx, 'CASINO', 479, 38, { align: 'c', font: 'small', color: C(Math.floor(t * 2) % 2 ? '#fff27a' : '#ffd23a'), outline: ART.ink }); }
  }
  if (lit > 0 && vis(818)) { drawText(cx, 'GOLD MINE', 818, 43, { align: 'c', font: 'small', color: C('#ffd23a'), outline: ART.ink }); glow(cx, ART, 818, 46, 26, '#ffb347', 0.25 * lit); }
  if (vis(363)) { // forge sparks
    for (let i = 0; i < 3; i++) { const k = (t * 1.6 + i / 3) % 1; if (k > 0.7) continue; cx.fillStyle = C(i % 2 ? '#fff27a' : '#ffb347'); cx.fillRect(Math.round(362 + Math.sin(i * 7 + Math.floor(t * 1.6)) * 6 * k), Math.round(90 - k * 14), 1, 1); }
  }
  if (questReady && vis(627)) { const b = Math.round(Math.sin(t * 5) * 1.5), y = 82 + b; cx.fillStyle = ART.ink; cx.fillRect(625, y, 4, 8); cx.fillRect(625, y + 9, 4, 3); cx.fillStyle = C('#ffd23a'); cx.fillRect(626, y + 1, 2, 6); cx.fillRect(626, y + 10, 2, 1); }
  // chimney smoke
  for (const s of (L.smoke || []).concat([{ x: 372, y: 20 }])) if (vis(s.x)) for (let i = 0; i < 4; i++) {
    const k = (t * 0.3 + i / 4 + s.x * 0.01) % 1; cx.globalAlpha = 0.5 * (1 - k); cx.fillStyle = C(lit > 0.8 ? '#5a5a6a' : '#b8b0a8');
    cx.fillRect(Math.round(s.x - 2 + Math.sin((t + i) * 1.3) * 2 * k + k * 8), Math.round(s.y - k * 22), Math.round(3 + k * 5), Math.round(2 + k * 3));
  }
  cx.globalAlpha = 1;
}

/** Prompt over the player's head for the place you're next to, and a bouncing arrow at its door (world coords). */
export function drawPrompt(cx, near, px, py, t = 0) {
  const p = PLACES.find((q) => q.id === near); if (!p) return;
  const C = (h) => ART.gc(h), ink = ART.ink, gold = C('#ffd23a');
  const label = p.id === 'trail' ? 'MAP' : p.name;
  drawText(cx, label, Math.round(px), Math.round(py) - 34, { align: 'c', font: 'small', color: gold, outline: ink });
  const ay = doorMarkY(p.id) + Math.round(Math.sin(t * 6) * 2);
  arrow(cx, p.x, ay, gold);
}
export const doorMarkY = (id) => id === 'quests' ? 80 : id === 'trail' ? 96 : id === 'mine' ? 50 : id === 'smith' ? 62 : 70;
function arrow(cx, ax, ay, gold) {
  cx.fillStyle = ART.ink; cx.fillRect(ax - 4, ay - 1, 9, 4); cx.fillRect(ax - 3, ay + 3, 7, 2); cx.fillRect(ax - 2, ay + 5, 5, 1); cx.fillRect(ax - 1, ay + 6, 3, 1);
  cx.fillStyle = gold; cx.fillRect(ax - 3, ay, 7, 2); cx.fillRect(ax - 2, ay + 2, 5, 2); cx.fillRect(ax - 1, ay + 4, 3, 1); cx.fillRect(ax, ay + 5, 1, 1);
}
export { folkSprite, horseSprite };
