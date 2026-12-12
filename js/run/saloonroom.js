// The Saloon (stage 3) as a small walkable room. Walk up to the bar (drinks),
// the card table (mystery bag), the trader (perks) or the trunk (saddlebag)
// and that station's menu pops up. Out the batwing doors to ride on.
// Town mode (hooks.town): the same room is the home base. Bar = Saloon till,
// cards = Crates, trader = Shop, trunk = Gear, the wanted board = Upgrades, doors = the map.
import { ART } from '../data/art.js';
import * as SP from '../data/sprites.js';
import { buildSprite, drawSprite, makeCanvas, ctx2d, gradeCanvas } from '../engine/pixel.js';
import { glow, rng } from '../engine/fx.js';
import { drawText, textWidth } from '../engine/font.js';
import { drawJoystick, touchScreen } from './render.js';

const SPEED = 74;
const R = (cx, x, y, w, h, c) => { cx.fillStyle = c; cx.fillRect(x | 0, y | 0, w | 0, h | 0); };
function ellipse(cx, x, y, rx, ry, c) { cx.fillStyle = c; for (let dy = -ry; dy <= ry; dy++) { const hw = Math.floor(rx * Math.sqrt(1 - (dy * dy) / (ry * ry)) + 0.3); cx.fillRect((x - hw) | 0, (y + dy) | 0, hw * 2 + 1, 1); } }

const TRADER_MATS = { h: '#4a2f5a', j: '#c9a64a', c: '#5a3070', w: '#e8d8b8', r: '#c9a64a' };
const DEALER_MATS = { h: '#1a1618', j: '#b02a2a', c: '#202030', w: '#efe6d6', r: '#b02a2a', a: '#1a1214' };

/** Room geometry for a W x H view (game pixels) with safe-area insets. */
export function roomGeo(W, H, safe) {
  const wall = Math.round(H * 0.46), floorTop = wall + 12;
  const xMin = safe.l + 6, xMax = W - safe.r - 6, IW = xMax - xMin;
  const at = (k) => Math.round(xMin + IW * k);
  const floorBot = H - safe.b - 6;
  return {
    W, H, wall, floorTop, floorBot, xMin, xMax,
    trunk: { x0: at(0.015), x1: at(0.015) + 26 },
    bar: { x0: at(0.13), x1: at(0.43) },
    trader: { x0: at(0.57), x1: at(0.75) },
    door: { x: at(0.885), w: 30 },
    table: { x: at(0.44), y: Math.round(floorTop + (floorBot - floorTop) * 0.62), rx: 20, ry: 6 },
  };
}

export class SaloonRoom {
  /** @param bounty the Bounty (or the Town's stand-in); @param hooks {open(id), price(), town?, dot?(id)} */
  constructor(bounty, hooks) {
    this.b = bounty; this.hooks = hooks;
    this.t = 0; this.walkT = 0; this.moving = false; this.facing = -1; this.near = null;
    this.keep = SP.BARKEEP.idle.map((f, i) => buildSprite(f, ART, { key: 'barkeep' + i, mats: SP.BARKEEP_MATS }));
    this.trader = SP.COWBOY.idle.map((f, i) => buildSprite(f, ART, { key: 'trader' + i, mats: TRADER_MATS }));
    this.dealer = SP.COWBOY.idle.map((f, i) => buildSprite(f, ART, { key: 'dealer' + i, mats: DEALER_MATS }));
    this.dress();
    this.geo();
    const g = this.g;
    this.p = { x: g.door.x - 4, y: g.floorBot - 10 };
    this.armed = {};
  }

  /** Re-dress the player (gear can change at the trunk). */
  dress() {
    const cb = SP.gearCowboy(this.b.build.gear, ART.rarity);
    if (cb.key === this.dressKey) return;
    this.dressKey = cb.key;
    this.spr = {
      idle: cb.frames.idle.map((f, i) => buildSprite(f, ART, { key: 'cow-' + cb.key + 'i' + i, mats: cb.mats })),
      walk: cb.frames.walk.map((f, i) => buildSprite(f, ART, { key: 'cow-' + cb.key + 'w' + i, mats: cb.mats })),
    };
  }

  geo() {
    const b = this.b, key = b.w + 'x' + b.h + ':' + b.safe.l + ',' + b.safe.r + ',' + b.safe.b;
    if (key === this.geoKey) return this.g;
    this.geoKey = key;
    this.g = roomGeo(b.w, b.h, b.safe);
    this.bg = paintRoom(this.g);
    if (this.p) this.clamp();
    return this.g;
  }

  /** Station list: zone = where standing opens it; label anchor above it. */
  stations() {
    if (this.stKey === this.geoKey) return this.st;
    this.stKey = this.geoKey;
    const g = this.g, near = g.floorTop + 11, T = g.table, town = !!this.hooks.town;
    const list = [
      { id: 'bag', label: town ? 'GEAR' : 'SADDLEBAG', lx: (g.trunk.x0 + g.trunk.x1) / 2, ly: g.wall - 24, zone: (p) => p.x < g.trunk.x1 + 8 && p.y < near },
      { id: 'bar', label: town ? 'TILL' : 'DRINKS', lx: (g.bar.x0 + g.bar.x1) / 2, ly: g.wall - 36, zone: (p) => p.x > g.bar.x0 + 2 && p.x < g.bar.x1 - 2 && p.y < near },
      { id: 'table', label: town ? 'CRATES' : 'CARDS', lx: T.x, ly: T.y - 38, zone: (p) => ((p.x - T.x) / (T.rx + 13)) ** 2 + ((p.y - T.y + 6) / (T.ry + 11)) ** 2 < 1 },
      { id: 'trader', label: town ? 'SHOP' : 'TRADER', lx: (g.trader.x0 + g.trader.x1) / 2, ly: g.wall - 36, zone: (p) => p.x > g.trader.x0 + 2 && p.x < g.trader.x1 - 2 && p.y < near },
      { id: 'door', label: town ? 'MAP' : 'RIDE ON', lx: g.door.x, ly: g.wall - 60, zone: (p) => Math.abs(p.x - g.door.x) < g.door.w / 2 + 2 && p.y < near },
    ];
    if (town) list.splice(2, 0, { id: 'board', label: 'UPGRADES', lx: (g.bar.x1 + g.trader.x0) / 2, ly: 35, zone: (p) => p.x > g.bar.x1 + 1 && p.x < g.trader.x0 - 1 && p.y < near });
    return this.st = list;
  }

  clamp() {
    const g = this.g, p = this.p, T = g.table;
    p.x = Math.max(g.xMin + 6, Math.min(g.xMax - 6, p.x));
    p.y = Math.max(g.floorTop + 3, Math.min(g.floorBot, p.y));
    // the card table is solid: push the feet out of its footprint ellipse
    const ex = (p.x - T.x) / (T.rx + 6), ey = (p.y - (T.y - 6)) / (T.ry + 4), d = Math.hypot(ex, ey);
    if (d < 1) { const k = 1 / Math.max(d, 1e-3); p.x = T.x + ex * k * (T.rx + 6); p.y = T.y - 6 + ey * k * (T.ry + 4); if (d < 1e-3) p.y = T.y + T.ry; }
  }

  update(dt) {
    this.t += dt;
    this.geo();
    if (this.b.overlay) { this.moving = false; return; }
    const inp = this.b.input;
    let ax = 0, ay = 0;
    if (inp && inp.enabled) { const a = inp.axis(); ax = a.x; ay = a.y; inp.takeDash(); }
    const mag = Math.hypot(ax, ay);
    this.moving = mag > 0.12;
    if (this.moving) {
      this.p.x += ax * SPEED * dt; this.p.y += ay * SPEED * 0.8 * dt;
      if (Math.abs(ax) > 0.15) this.facing = ax < 0 ? -1 : 1;
      this.walkT += dt;
      this.clamp();
    }
    this.near = null;
    for (const st of this.stations()) {
      const inside = st.zone(this.p);
      if (inside) this.near = st.id;
      if (!inside) this.armed[st.id] = true;
      else if (this.armed[st.id]) { this.armed[st.id] = false; this.hooks.open(st.id); return; }
    }
  }

  /** Teleport next to a station (tests / cheats). */
  walkTo(id) {
    const g = this.g;
    const spot = { board: [(g.bar.x1 + g.trader.x0) / 2, g.floorTop + 4], bag: [g.trunk.x1 - 4, g.floorTop + 4], bar: [(g.bar.x0 + g.bar.x1) / 2, g.floorTop + 4], trader: [(g.trader.x0 + g.trader.x1) / 2, g.floorTop + 4], door: [g.door.x, g.floorTop + 4], table: [g.table.x, g.table.y + g.table.ry + 1] }[id];
    if (!spot) return;
    this.p.x = spot[0]; this.p.y = spot[1]; this.armed[id] = true;
  }

  draw(cx) {
    const g = this.geo(), b = this.b, W = b.w, H = b.h, t = this.t, ink = ART.ink, C = (h) => ART.gc(h);
    cx.drawImage(this.bg.back, 0, 0);
    // people behind the counters
    const bob = (k) => Math.floor(t * 2 + k) % 2;
    drawSprite(cx, this.keep[bob(0)], Math.round((g.bar.x0 + g.bar.x1) / 2 + Math.sin(t * 0.6) * (g.bar.x1 - g.bar.x0) * 0.25), g.wall - 1, { flip: Math.cos(t * 0.6) < 0 });
    drawSprite(cx, this.trader[bob(0.5)], Math.round((g.trader.x0 + g.trader.x1) / 2), g.wall - 1);
    cx.drawImage(this.bg.front, 0, 0);
    // table + dealer + player, back to front
    const T = g.table;
    const items = [
      { y: T.y - 6, f: () => drawSprite(cx, this.dealer[bob(0.3)], T.x, T.y - 7) },
      { y: T.y, f: () => cx.drawImage(this.bg.table, T.x - this.bg.table.width / 2, T.y - this.bg.table.height + 2) },
      { y: this.p.y, f: () => this.drawPlayer(cx) },
    ].sort((a, c) => a.y - c.y);
    for (const it of items) it.f();
    // lamp light
    for (const lx of g.lamps || []) glow(cx, ART, lx, 18, 24, '#ffb347', 0.62 + Math.sin(t * 7 + lx) * 0.08);
    // station labels: the one you're next to glows gold with an arrow
    for (const st of this.stations()) {
      const on = this.near === st.id, y = Math.round(st.ly + (on ? Math.sin(t * 6) * 1.5 : 0));
      drawText(cx, st.label, Math.round(st.lx), y, { align: 'c', font: 'small', color: on ? C('#ffd23a') : C('#e8d8b8'), outline: ink });
      if (on) { const ax = Math.round(st.lx); R(cx, ax - 2, y + 7, 5, 1, C('#ffd23a')); R(cx, ax - 1, y + 8, 3, 1, C('#ffd23a')); R(cx, ax, y + 9, 1, 1, C('#ffd23a')); }
      if (this.hooks.dot && this.hooks.dot(st.id)) { const dx = Math.round(st.lx + textWidth(st.label, 'small') / 2 + 2); R(cx, dx, y - 1, 5, 5, ink); R(cx, dx + 1, y, 3, 3, C('#e8403a')); }
    }
    // welcome banner
    if (t < 3.2) {
      cx.globalAlpha = Math.min(1, (3.2 - t) / 0.5, t / 0.2);
      const y = Math.round(H * 0.6);
      R(cx, 0, y - 5, W, 25, ink);
      const town = !!this.hooks.town;
      drawText(cx, town ? 'DUSTY GULCH' : 'THE RUSTY SPUR', W / 2, y, { align: 'c', color: C('#ffd23a'), outline: ink });
      drawText(cx, town ? 'WALK UP TO A SPOT · OUT THE DOORS FOR THE MAP' : 'WALK UP TO SHOP · OUT THE DOORS TO RIDE ON', W / 2, y + 11, { align: 'c', font: 'small', color: C('#e8d8b8'), outline: ink });
      cx.globalAlpha = 1;
    }
    this.drawControls(cx);
  }

  drawPlayer(cx) {
    const p = this.p, ink = ART.ink;
    cx.globalAlpha = 0.35; ellipse(cx, Math.round(p.x), Math.round(p.y), 6, 2, ink); cx.globalAlpha = 1;
    const fr = this.moving ? this.spr.walk[Math.floor(this.walkT * 9) % 4] : this.spr.idle[Math.floor(this.t * 2) % 2];
    drawSprite(cx, fr, Math.round(p.x), Math.round(p.y) + 1, { flip: this.facing < 0 });
  }

  drawControls(cx) {
    const b = this.b, L = b.layout, inp = b.input, ink = ART.ink, txt = ART.gc('#fff6e0');
    if (inp && !b.overlay) {
      const touchUI = touchScreen() || inp.joy.active;
      const j = inp.joy, show = touchUI && (j.active || b.settings.joyMode === 'fixed');
      if (show) {
        const bx = j.active ? j.bx : L.fixedBase.x, by = j.active ? j.by : L.fixedBase.y;
        drawJoystick(cx, bx, by, j.active ? j.kx : bx, j.active ? j.ky : by, L.joyR, ink, txt, false);
      }
    }
    if (this.hooks.town) return;
    const pb = L.pause;
    R(cx, pb.x, pb.y, pb.w, pb.h, ink); R(cx, pb.x + 1, pb.y + 1, pb.w - 2, pb.h - 2, ART.gc('#4a2a18'));
    R(cx, pb.x + 4, pb.y + 3, 2, pb.h - 6, txt); R(cx, pb.x + pb.w - 6, pb.y + 3, 2, pb.h - 6, txt);
  }
}

/** Static layers: back (wall, floor, door, shelves), front (counters, trunk), table. */
function paintRoom(g) {
  const { W, H, wall, floorTop } = g;
  const r = rng(42);
  const back = makeCanvas(W, H), cx = ctx2d(back);
  const P = (x, y, w, h, col) => { cx.fillStyle = col; cx.fillRect(x | 0, y | 0, w | 0, h | 0); };
  // plank wall
  for (let x = 0; x < W; x += 9) { P(x, 0, 9, wall, r() < 0.5 ? '#5a3520' : '#64391f'); P(x, 0, 1, wall, '#3a2012'); for (let k = 0; k < 3; k++) P(x + 2 + r() * 5, r() * wall * 0.8, 1, 2, '#3a2012'); }
  P(0, 0, W, 3, '#2a160c'); P(0, 3, W, 1, '#8a5a30');
  // wainscot + rail
  P(0, wall - 16, W, 16, '#4a2a18'); P(0, wall - 16, W, 2, '#8a5a30');
  for (let x = 4; x < W; x += 18) P(x, wall - 12, 12, 10, '#55301b');
  // doorway: hot daylight outside, batwing doors
  const d = g.door, dx0 = d.x - d.w / 2, dTop = wall - 50;
  P(dx0 - 3, dTop - 3, d.w + 6, wall - dTop + 3, '#2a160c');
  for (let y = dTop; y < wall; y++) { const k = (y - dTop) / (wall - dTop); P(dx0, y, d.w, 1, k < 0.55 ? (k < 0.25 ? '#f6c57a' : '#f0a860') : k < 0.6 ? '#c87a40' : '#d89a58'); }
  P(dx0 + 4, wall - 24, 3, 6, '#3e7a3a'); P(dx0 + 5, wall - 27, 1, 3, '#3e7a3a'); // a cactus out there
  for (const [x0, flip] of [[dx0, 0], [dx0 + d.w / 2 + 1, 1]]) {
    const w = d.w / 2 - 1, y0 = wall - 34;
    P(x0, y0, w, 20, '#8a5a30'); P(x0, y0, w, 1, '#c08a4a'); P(x0, y0 + 19, w, 1, '#4a2a18');
    for (let x = x0 + 2; x < x0 + w - 1; x += 3) P(x, y0 + 3, 1, 14, '#5a3520');
    P(flip ? x0 + w - 1 : x0, y0, 1, 20, '#c9a64a');
  }
  P(d.x - 19, dTop - 14, 38, 10, '#2a160c'); P(d.x - 18, dTop - 13, 36, 8, '#5a3520'); P(d.x - 18, dTop - 13, 36, 1, '#c9a64a'); P(d.x - 12, dTop - 17, 1, 3, '#2a160c'); P(d.x + 12, dTop - 17, 1, 3, '#2a160c');
  // shelves with bottles behind the bar + a big mirror above
  const b = g.bar;
  P(b.x0 + 8, 8, b.x1 - b.x0 - 16, 22, '#c9a64a'); P(b.x0 + 10, 10, b.x1 - b.x0 - 20, 18, '#6a7a8a'); P(b.x0 + 14, 12, 6, 1, '#a8b8c8'); P(b.x0 + 12, 14, 3, 1, '#a8b8c8');
  for (const sy of [wall - 34, wall - 22]) {
    P(b.x0, sy, b.x1 - b.x0, 2, '#8a5a30'); P(b.x0, sy + 2, b.x1 - b.x0, 1, '#2a160c');
    for (let x = b.x0 + 2; x < b.x1 - 4; x += 5 + r() * 4) {
      const h = 6 + (r() * 4 | 0), col = ['#2f6a3a', '#7a3a1a', '#c08a2a', '#3a4a7a', '#8a2a2a', '#d8c8a8'][r() * 6 | 0];
      P(x, sy - h, 3, h, col); P(x + 1, sy - h - 2, 1, 2, col); P(x + 1, sy - h + 1, 1, h - 3, '#e8e0d0');
    }
  }
  // trader's wares on the wall: hats, a rifle, a lantern
  const tr = g.trader, tw = tr.x1 - tr.x0;
  P(tr.x0, 6, tw, 1, '#2a160c');
  P(tr.x0 + 2, wall - 36, tw - 4, 2, '#8a5a30');
  for (let i = 0; i < 3; i++) { const x = tr.x0 + 6 + i * (tw - 12) / 3; P(x, wall - 41, 10, 3, ['#7a4b2a', '#3a2a2a', '#c8a878'][i]); P(x + 2, wall - 45, 6, 4, ['#7a4b2a', '#3a2a2a', '#c8a878'][i]); P(x + 2, wall - 42, 6, 1, '#b02a2a'); }
  P(tr.x0 + 4, 18, tw - 8, 2, '#4a3a2a'); P(tr.x0 + 4, 18, 6, 4, '#4a3a2a'); P(tr.x1 - 14, 17, 9, 1, '#8a8a9a');
  // wanted posters between the stations
  for (const px of [Math.round((g.trunk.x1 + b.x0) / 2) - 6, Math.round((b.x1 + tr.x0) / 2) - 6, Math.round((tr.x1 + dx0) / 2) - 6]) {
    if (px < 2) continue;
    P(px, 14, 13, 17, '#d8c8a0'); P(px + 1, 15, 11, 2, '#5a3520'); P(px + 3, 19, 7, 6, '#8a6a4a'); P(px + 5, 20, 3, 2, '#e8c8a0'); P(px + 2, 27, 9, 1, '#5a3520'); P(px + 3, 29, 7, 1, '#9a6a08');
  }
  // lamps
  g.lamps = [Math.round((b.x0 + b.x1) / 2), Math.round((tr.x0 + tr.x1) / 2)];
  for (const lx of g.lamps) { P(lx, 0, 1, 12, '#2a160c'); P(lx - 3, 12, 7, 4, '#c9a64a'); P(lx - 2, 16, 5, 3, '#ffcf6a'); }
  // floor (darker toward the back) + a rug under the card table
  for (let y = wall; y < H; y += 5) { const k = (y - wall) / (H - wall); P(0, y, W, 5, r() < 0.5 ? (k < 0.3 ? '#55331a' : '#6a4020') : (k < 0.3 ? '#4e2f17' : '#5e381c')); P(0, y, W, 1, '#3a2012'); for (let x = (y * 7) % 31; x < W; x += 31 + (r() * 20 | 0)) P(x, y + 1, 1, 4, '#3a2012'); }
  P(0, wall, W, 2, '#2a160c');
  const T = g.table;
  ellipse(cx, T.x, T.y - 3, T.rx + 14, T.ry + 6, '#6a1e1e'); ellipse(cx, T.x, T.y - 3, T.rx + 12, T.ry + 4, '#8a2a24'); ellipse(cx, T.x, T.y - 3, T.rx + 6, T.ry + 1, '#6a1e1e'); ellipse(cx, T.x, T.y - 3, T.rx + 5, T.ry, '#8a2a24');
  gradeCanvas(back, ART);

  // front layer: the bar, the trader's counter and the trunk
  const front = makeCanvas(W, H), fx = ctx2d(front);
  const F = (x, y, w, h, col) => { fx.fillStyle = col; fx.fillRect(x | 0, y | 0, w | 0, h | 0); };
  const counter = (x0, x1, top, wood, trim) => {
    F(x0 - 2, top - 4, x1 - x0 + 4, 4, '#b07a40'); F(x0 - 2, top - 4, x1 - x0 + 4, 1, '#d8a868'); F(x0 - 2, top, x1 - x0 + 4, 1, '#2a160c');
    F(x0, top + 1, x1 - x0, floorTop - top - 1, wood);
    for (let x = x0 + 3; x < x1 - 6; x += 12) { F(x, top + 3, 9, floorTop - top - 6, '#5a3520'); F(x, top + 3, 9, 1, '#3a2012'); }
    F(x0, floorTop - 2, x1 - x0, 2, trim);
  };
  counter(b.x0, b.x1, wall - 6, '#7a4a28', '#c9a64a');
  // glasses + a bottle on the bar
  F(b.x0 + 10, wall - 9, 3, 5, '#c8d8e0'); F(b.x0 + 16, wall - 8, 3, 4, '#ffcf6a'); F(b.x1 - 16, wall - 13, 3, 9, '#2f6a3a'); F(b.x1 - 15, wall - 15, 1, 2, '#2f6a3a');
  counter(tr.x0, tr.x1, wall - 4, '#6a4026', '#9a6a3a');
  // the trader's goods on the counter
  F(tr.x0 + 4, wall - 10, 6, 6, '#c9a64a'); F(tr.x0 + 5, wall - 9, 4, 4, '#e8c860'); F(tr.x1 - 12, wall - 9, 8, 5, '#3a4a7a'); F(tr.x1 - 11, wall - 8, 6, 1, '#d8c8a8');
  // trunk + saddle
  const k = g.trunk, ky = floorTop - 16;
  F(k.x0, ky, k.x1 - k.x0, 16, '#2a160c'); F(k.x0 + 1, ky + 1, k.x1 - k.x0 - 2, 14, '#6a4020'); F(k.x0 + 1, ky + 1, k.x1 - k.x0 - 2, 4, '#7a4a28');
  F(k.x0 + 1, ky + 5, k.x1 - k.x0 - 2, 1, '#2a160c'); for (const x of [k.x0 + 4, k.x1 - 6]) F(x, ky + 1, 2, 14, '#8a8a9a');
  F((k.x0 + k.x1) / 2 - 2, ky + 6, 4, 4, '#c9a64a');
  F(k.x0 + 3, ky - 6, k.x1 - k.x0 - 6, 6, '#8a4a20'); F(k.x0 + 5, ky - 8, 5, 3, '#8a4a20'); F(k.x0 + 3, ky - 6, k.x1 - k.x0 - 6, 1, '#b06a30'); F(k.x1 - 9, ky - 2, 3, 6, '#5a3018');
  gradeCanvas(front, ART);

  // the card table (drawn in depth order with the player)
  const tc = makeCanvas(T.rx * 2 + 4, 24), tx = ctx2d(tc), cxm = T.rx + 2;
  tx.fillStyle = '#3a2012'; tx.fillRect(cxm - 2, 10, 5, 12); tx.fillRect(cxm - 7, 21, 15, 2);
  ellipse(tx, cxm, 8, T.rx, T.ry + 1, '#2a160c'); ellipse(tx, cxm, 7, T.rx - 1, T.ry, '#2f6a3a'); ellipse(tx, cxm, 7, T.rx - 4, T.ry - 2, '#3a7a44');
  tx.fillStyle = '#5a3520'; tx.fillRect(cxm - T.rx + 3, 11, T.rx * 2 - 5, 2);
  for (const [x, y] of [[-7, 5], [-4, 6], [5, 4], [8, 7]]) { tx.fillStyle = '#efe6d6'; tx.fillRect(cxm + x, y, 3, 4); tx.fillStyle = '#b02a2a'; tx.fillRect(cxm + x + 1, y + 1, 1, 1); }
  for (const [x, y] of [[-1, 8], [1, 8], [0, 7], [-13, 7]]) { tx.fillStyle = '#ffd23a'; tx.fillRect(cxm + x, y, 2, 1); }
  gradeCanvas(tc, ART);
  return { back, front, table: tc };
}
