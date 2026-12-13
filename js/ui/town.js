// Town (Dusty Gulch): a long street seen from above at an angle, which scrolls as you walk
// (art in townart.js), with five buildings you walk into and a quest board in the square.
//   GOLD MINE   - collect the mine's gold, buy mine upgrades (Foreman, Ore Carts)
//   GEAR SHOP   - the only place to equip and scrap gear
//   BLACKSMITH  - upgrade gear +1..+10 with gold at the anvil
//   CASINO      - blackjack for gold
//   SHERIFF     - Ride Into Legend and the Legend shop
// Walk up to a door to go in; inside, walk up to the counter and its menu opens;
// walk out the bottom door back to the street. The trail sign at the west end is the map.
import { ART } from '../data/art.js';
import * as SP from '../data/sprites.js';
import { buildSprite, drawSprite, makeCanvas, ctx2d, gradeCanvas } from '../engine/pixel.js';
import { glow, rng } from '../engine/fx.js';
import { drawText, textWidth } from '../engine/font.js';
import { drawJoystick, touchScreen } from '../run/render.js';
import { controlsLayout, safeInsets } from '../run/stage.js';
import { sfx } from '../engine/audio.js';
import * as TA from './townart.js';

const SPEED = 78;
const R = (cx, x, y, w, h, c) => { cx.fillStyle = c; cx.fillRect(x | 0, y | 0, w | 0, h | 0); };
function ellipse(cx, x, y, rx, ry, c) { cx.fillStyle = c; for (let dy = -ry; dy <= ry; dy++) { const hw = Math.floor(rx * Math.sqrt(1 - (dy * dy) / (ry * ry)) + 0.3); cx.fillRect((x - hw) | 0, (y + dy) | 0, hw * 2 + 1, 1); } }

export const BUILDINGS = [
  { id: 'mine', name: 'GOLD MINE', open: 'mine' },
  { id: 'gearshop', name: 'GEAR SHOP', open: 'gear' },
  { id: 'smith', name: 'BLACKSMITH', open: 'smith' },
  { id: 'casino', name: 'CASINO', open: 'casino' },
  { id: 'sheriff', name: 'SHERIFF', open: 'legend' },
];
const MATS = {
  foreman: { h: '#d8a520', j: '#8a6a10', c: '#5a4a3a', w: '#b8a080', r: '#b02a2a', a: '#3a2a1a' },
  shopkeep: { h: '#4a2f5a', j: '#c9a64a', c: '#5a3070', w: '#e8d8b8', r: '#c9a64a' },
  dealer: { h: '#1a1618', j: '#b02a2a', c: '#202030', w: '#efe6d6', r: '#b02a2a', a: '#1a1214' },
  sheriff: { h: '#3a2a1a', j: '#c9a64a', c: '#7a5a3a', w: '#e8d8b8', r: '#c9a64a', a: '#2a1a10' },
  smith: { h: '#2a1a10', j: '#5a3520', c: '#4a3a30', w: '#d8c8a8', r: '#8a2a10', a: '#2a1a10' },
};

/* ------------------------------------------------------------------ */
/* geometry                                                             */
/* ------------------------------------------------------------------ */
// The street is a fixed world (TA.TOWN_W x TA.TOWN_H) the camera scrolls along; doors sit on the north side.
const DOOR_W = { sheriff: 8, gearshop: 7, smith: 14, casino: 8, mine: 20 };
function streetGeo(W, H) {
  const b = BUILDINGS.map((B) => ({ ...B, door: TA.PLACES.find((p) => p.id === B.id).x }));
  return { kind: 'street', W, H, b, walkTop: 107, floorBot: 172, xMin: 4, xMax: 958, oy: H - TA.TOWN_H };
}
function roomGeo(W, H, safe) {
  const wall = Math.round(H * 0.46), floorTop = wall + 12, xMin = safe.l + 6, xMax = W - safe.r - 6, IW = xMax - xMin;
  const floorBot = H - safe.b - 5;
  return { kind: 'room', W, H, wall, floorTop, floorBot, xMin, xMax, IW, at: (k) => Math.round(xMin + IW * k), exit: { x: Math.round(W / 2), w: 30 } };
}

/* ------------------------------------------------------------------ */
/* the scene                                                            */
/* ------------------------------------------------------------------ */
export class TownScene {
  /** @param o {getSave, settings, open(panelId), dot(stationId), toMap(), onPlace(place)} */
  constructor(o) {
    this.o = o; this.settings = o.settings;
    this.w = 426; this.h = 197; this.safe = safeInsets({ l: 0, r: 0, t: 0, b: 0 });
    this.overlay = null; this.input = null; this.wantsInput = true;
    this.layout = controlsLayout(this.w, this.h, this.safe, this.settings);
    this.t = 0; this.walkT = 0; this.moving = false; this.facing = 1; this.near = null; this.armed = {};
    this.place = 'street'; this.fade = 0; this.pending = null; this.placeT = 0;
    this.npc = {};
    for (const [k, m] of Object.entries(MATS)) this.npc[k] = SP.COWBOY.idle.map((f, i) => buildSprite(f, ART, { key: 'town-' + k + i, mats: m }));
    this.tumble = buildSprite(SP.PROPS.tumble, ART, { key: 'p-tumble' });
    this.tw = { x: -40, y: 0, t: 6 };
    this.cam = 0; this.dust = []; this.dustT = 0;
    this.folk = TA.FOLK.map((f) => ({ ...f, fr: TA.folkFrames(f.kind), dir: f.flip ? -1 : 1, rest: 0 }));
    this.birds = TA.PERCHES.map(([x, y], i) => ({ hx: x, hy: y, x, y, fly: 0, back: 0, i }));
    this.dress();
    this.geo();
    this.p = { x: 80, y: 152 };
    this.snapCam();
  }
  get build() { return { gear: this.o.getSave().gear.equipped }; }
  resize(w, h, safe) {
    this.w = w; this.h = h; this.safe = safeInsets(safe || {});
    this.layout = controlsLayout(w, h, this.safe, this.settings);
  }
  /** Re-dress the player (gear changes at the gear shop). */
  dress() {
    const cb = SP.gearCowboy(this.build.gear, ART.rarity);
    if (cb.key === this.dressKey) return;
    this.dressKey = cb.key;
    this.spr = {
      idle: cb.frames.idle.map((f, i) => buildSprite(f, ART, { key: 'cow-' + cb.key + 'i' + i, mats: cb.mats })),
      walk: cb.frames.walk.map((f, i) => buildSprite(f, ART, { key: 'cow-' + cb.key + 'w' + i, mats: cb.mats })),
    };
  }

  geo() {
    const key = this.place + ':' + this.w + 'x' + this.h + ':' + this.safe.l + ',' + this.safe.r + ',' + this.safe.b;
    if (key === this.geoKey) return this.g;
    this.geoKey = key;
    this.g = this.place === 'street' ? streetGeo(this.w, this.h) : roomGeo(this.w, this.h, this.safe);
    this.bg = this.place === 'street' ? null : PAINT[this.place](this.g);
    if (this.place === 'street') { this.clock(); this.layer = null; }
    this.st = null;
    if (this.p) this.clamp();
    return this.g;
  }

  /** The street's look follows the phone's clock (day / sunset / night). */
  clock() {
    const tod = (this.o.timeOfDay || TA.timeOfDay)();
    if (!this.town || this.town.time !== tod) this.town = TA.paintTown(tod);
    this.clockT = 0;
  }
  snapCam() { const g = this.g; if (g && g.kind === 'street') this.cam = this.camTarget(); }
  camTarget() { const W = this.w; return W >= TA.TOWN_W ? (TA.TOWN_W - W) / 2 : Math.max(0, Math.min(TA.TOWN_W - W, this.p.x - W / 2)); }

  /** Spots: zone(p) = standing here opens it; (lx, ly) = label anchor. */
  stations() {
    if (this.st) return this.st;
    const g = this.g;
    if (this.place === 'street') {
      const door = (id) => { const b = g.b.find((x) => x.id === id); return { id, label: b.name, lx: b.door, ly: TA.doorMarkY(id), zone: (p) => Math.abs(p.x - b.door) < DOOR_W[id] && p.y < g.walkTop + 3 }; };
      this.st = ['sheriff', 'gearshop', 'smith', 'casino'].map(door)
        .concat([{ id: 'quests', label: 'QUEST BOARD', lx: 627, ly: 80, zone: (p) => p.x > 606 && p.x < 648 && p.y > 133 && p.y < 142 }, door('mine'),
          { id: 'trail', label: 'MAP', lx: 30, ly: 96, zone: (p) => p.x < 14 }]);
      return this.st;
    }
    const near = g.floorTop + 11, exit = { id: 'exit', label: 'STREET', lx: g.exit.x, ly: g.floorBot - 10, zone: (p) => p.y > g.floorBot - 3 && Math.abs(p.x - g.exit.x) < g.exit.w / 2 }, list = [];
    const counter = (id, label, k0, k1, ly = g.wall - 34) => ({ id, label, lx: (g.at(k0) + g.at(k1)) / 2, ly, zone: (p) => p.x > g.at(k0) && p.x < g.at(k1) && p.y < near });
    if (this.place === 'mine') list.push(counter('mine', 'GOLD', 0.36, 0.64));
    if (this.place === 'gearshop') list.push(counter('gear', 'GEAR', 0.56, 0.86));
    if (this.place === 'sheriff') list.push(counter('legend', 'LEGEND', 0.12, 0.42));
    if (this.place === 'smith') list.push(counter('smith', 'ANVIL', 0.42, 0.64));
    if (this.place === 'casino') {
      const T = this.table();
      list.push({ id: 'casino', label: 'BLACKJACK', lx: T.x, ly: T.y - 40, zone: (p) => ((p.x - T.x) / (T.rx + 14)) ** 2 + ((p.y - T.y + 4) / (T.ry + 12)) ** 2 < 1 });
    }
    return this.st = list.concat([exit]);
  }
  table() { const g = this.g; return { x: Math.round(g.W / 2), y: Math.round(g.floorTop + (g.floorBot - g.floorTop) * 0.45), rx: 30, ry: 7 }; }

  clamp() {
    const g = this.g, p = this.p;
    if (g.kind === 'street') {
      p.x = Math.max(g.xMin, Math.min(g.xMax, p.x));
      p.y = Math.max(g.walkTop, Math.min(p.x > 702 ? 167 : g.floorBot, p.y));
      return;
    }
    p.x = Math.max(g.xMin + 6, Math.min(g.xMax - 6, p.x));
    p.y = Math.max(g.floorTop + 3, Math.min(g.floorBot, p.y));
    if (this.place === 'casino') { // the table is solid
      const T = this.table(), ex = (p.x - T.x) / (T.rx + 6), ey = (p.y - (T.y - 4)) / (T.ry + 4), d = Math.hypot(ex, ey);
      if (d < 1) { const k = 1 / Math.max(d, 1e-3); p.x = T.x + ex * k * (T.rx + 6); p.y = T.y - 4 + ey * k * (T.ry + 4); if (d < 1e-3) p.y = T.y + T.ry + 4; }
    }
  }

  /** Go to a place: 'street' or a building id. `from` = the building we walked out of. */
  go(place, from = null) {
    this.place = place; this.placeT = 0; this.armed = {};
    this.geo();
    const g = this.g;
    if (place === 'street') {
      const b = from && g.b.find((x) => x.id === from);
      this.p = b ? { x: b.door, y: g.walkTop + 8 } : { x: 80, y: 152 };
      if (!b) this.facing = 1;
    } else this.p = { x: g.exit.x, y: g.floorBot - 12 };
    this.clamp(); this.snapCam();
    for (const st of this.stations()) this.armed[st.id] = !st.zone(this.p);
    if (this.o.onPlace) this.o.onPlace(place);
  }
  /** Fade out, switch, fade in. */
  travel(place, from) { if (this.pending) return; this.pending = { place, from }; this.fade = 0.0001; sfx('click'); }

  update(dt) {
    this.t += dt; this.placeT += dt;
    this.geo();
    if (this.pending) {
      this.fade += dt / 0.18;
      if (this.fade >= 1) { const q = this.pending; this.pending = null; this.go(q.place, q.from); this.fade = -1; }
      return;
    }
    if (this.fade < 0) this.fade = Math.min(0, this.fade + dt / 0.18);
    if (this.place === 'street') { this.tumbleweed(dt); this.clockT += dt; if (this.clockT > 60) this.clock(); }
    if (this.overlay) { this.moving = false; if (this.place === 'street') this.streetLife(dt); return; }
    const inp = this.input;
    let ax = 0, ay = 0;
    if (inp && inp.enabled) { const a = inp.axis(); ax = a.x; ay = a.y; inp.takeDash(); }
    this.moving = Math.hypot(ax, ay) > 0.12;
    if (this.moving) {
      const ox = this.p.x, oy = this.p.y;
      this.p.x += ax * SPEED * dt; this.clamp(); if (this.blocked()) this.p.x = ox;
      this.p.y += ay * SPEED * 0.8 * dt; this.clamp(); if (this.blocked()) this.p.y = oy;
      if (Math.abs(ax) > 0.15) this.facing = ax < 0 ? -1 : 1;
      this.walkT += dt;
      if (this.place === 'street' && (this.p.y > TA.Y.walkFront + 2 || this.p.x < 70 || this.p.x > 690)) { this.dustT -= dt; if (this.dustT <= 0) { this.dustT = 0.22; this.dust.push({ x: this.p.x - this.facing * 4, y: this.p.y, t: 0 }); } }
    }
    if (this.place === 'street') this.streetLife(dt);
    this.near = null;
    for (const st of this.stations()) {
      const inside = st.zone(this.p);
      if (inside) this.near = st.id;
      if (!inside) this.armed[st.id] = true;
      else if (this.armed[st.id]) { this.armed[st.id] = false; this.trigger(st.id); return; }
    }
  }
  trigger(id) {
    if (this.place === 'street') {
      if (id === 'trail') { this.o.toMap(); return; }
      if (id === 'quests') { sfx('click'); this.o.open('quests'); return; }
      this.travel(id); return;
    }
    if (id === 'exit') { this.travel('street', this.place); return; }
    this.o.open(id);
  }

  /** Tests / cheats: a building id (from the street) or a spot inside the current building. Opens next frame. */
  walkTo(id) {
    if (this.pending) { this.go(this.pending.place, this.pending.from); this.pending = null; this.fade = 0; }
    if (BUILDINGS.some((b) => b.id === id) && this.place !== id) { this.go('street'); const b = this.g.b.find((x) => x.id === id); this.p = { x: b.door, y: this.g.walkTop }; this.snapCam(); this.armed[id] = true; return; }
    if ((id === 'trail' || id === 'quests') && this.place !== 'street') this.go('street');
    const st = this.stations().find((x) => x.id === id); if (!st) return;
    const g = this.g;
    if (id === 'trail') this.p = { x: 8, y: 140 };
    else if (id === 'quests') { this.p = { x: 627, y: 137 }; this.snapCam(); }
    else if (id === 'exit') this.p = { x: g.exit.x, y: g.floorBot };
    else if (id === 'casino') { const T = this.table(); this.p = { x: T.x, y: T.y + T.ry + 5 }; }
    else this.p = { x: st.lx, y: g.floorTop + 4 };
    this.armed[id] = true;
  }

  tumbleweed(dt) {
    const w = this.tw;
    w.t -= dt;
    if (w.t > 0) return;
    if (w.x < -30 || w.x > TA.TOWN_W) { w.x = -12; w.y = 126 + Math.random() * 34; }
    w.x += 34 * dt; w.ph = (w.ph || 0) + dt;
    if (w.x > 990) { w.t = 8 + Math.random() * 10; w.x = -40; }
  }
  /** Is the player's feet box inside something solid on the street? */
  blocked() {
    if (this.place !== 'street') return false;
    const { x, y } = this.p;
    return TA.SOLIDS.some(([x0, y0, x1, y1]) => x > x0 - 4 && x < x1 + 4 && y > y0 - 1 && y < y1 + 2);
  }
  /** Townsfolk stroll, crows take off when you come close, dust settles, the camera follows. */
  streetLife(dt) {
    for (const f of this.folk) {
      if (f.x0 == null) continue;
      if (f.rest > 0) { f.rest -= dt; continue; }
      f.x += f.dir * f.v * dt;
      if (f.x < f.x0 || f.x > f.x1) { f.x = Math.max(f.x0, Math.min(f.x1, f.x)); f.dir = -f.dir; f.rest = 1.5 + Math.random() * 3; }
      else if (Math.random() < dt * 0.08) f.rest = 1 + Math.random() * 2;
    }
    for (const b of this.birds) {
      if (b.fly > 0) { b.fly += dt; b.x += (b.i % 2 ? 1 : -1) * 40 * dt; b.y -= 26 * dt; if (b.fly > 3) { b.fly = 0; b.back = 8 + Math.random() * 6; b.x = -99; } continue; }
      if (b.back > 0) { b.back -= dt; if (b.back <= 0) { if (Math.abs(this.p.x - b.hx) > 90) { b.x = b.hx; b.y = b.hy; } else b.back = 2; } continue; }
      if (Math.abs(this.p.x - b.hx) < 34) { b.fly = 0.001; }
    }
    for (const d of this.dust) d.t += dt;
    this.dust = this.dust.filter((d) => d.t < 0.6);
    const k = Math.min(1, dt * 8); this.cam += (this.camTarget() - this.cam) * k;
  }

  /* ---------------- drawing ---------------- */
  draw(cx) {
    const g = this.geo(), t = this.t, ink = ART.ink, C = (h) => ART.gc(h);
    if (this.place === 'street') this.drawStreet(cx);
    else {
      cx.drawImage(this.bg.back, 0, 0);
      this.drawRoomLife(cx);
      // labels: the one you're next to glows gold with an arrow
      for (const st of this.stations()) {
        const on = this.near === st.id, y = Math.round(st.ly + (on ? Math.sin(t * 6) * 1.5 : 0));
        const lbl = st.id === 'exit' ? 'EXIT' : st.label;
        drawText(cx, lbl, Math.round(st.lx), y, { align: 'c', font: 'small', color: on ? C('#ffd23a') : C('#e8d8b8'), outline: ink });
        if (on && st.id !== 'exit') { const ax = Math.round(st.lx); R(cx, ax - 2, y + 7, 5, 1, C('#ffd23a')); R(cx, ax - 1, y + 8, 3, 1, C('#ffd23a')); R(cx, ax, y + 9, 1, 1, C('#ffd23a')); }
        if (this.o.dot && this.o.dot(st.id)) { const dx = Math.round(st.lx + textWidth(lbl, 'small') / 2 + 2); R(cx, dx, y - 1, 5, 5, ink); R(cx, dx + 1, y, 3, 3, C('#e8403a')); }
      }
    }
    // name banner when you walk in
    if (this.placeT < 2.4) {
      cx.globalAlpha = Math.max(0, Math.min(1, (2.4 - this.placeT) / 0.5, this.placeT / 0.2));
      const y = Math.round(g.H * (this.place === 'street' ? 0.16 : 0.62)) + 2;
      const name = this.place === 'street' ? 'DUSTY GULCH' : BUILDINGS.find((b) => b.id === this.place).name;
      const sub = this.place === 'street' ? 'WALK UP TO A DOOR TO GO IN · TRAIL SIGN FOR THE MAP' : this.place === 'smith' ? 'WALK UP TO THE ANVIL · BOTTOM DOOR TO LEAVE' : 'WALK UP TO THE COUNTER · BOTTOM DOOR TO LEAVE';
      R(cx, 0, y - 5, g.W, 25, ink);
      drawText(cx, name, g.W / 2, y, { align: 'c', color: C('#ffd23a'), outline: ink });
      drawText(cx, sub, g.W / 2, y + 11, { align: 'c', font: 'small', color: C('#e8d8b8'), outline: ink });
      cx.globalAlpha = 1;
    }
    this.drawControls(cx);
    if (this.fade) { cx.globalAlpha = Math.min(1, Math.abs(this.fade)); R(cx, 0, 0, g.W, g.H, ink); cx.globalAlpha = 1; }
  }

  /** The street: sky, the painted town, then everything that sorts by depth on a layer tinted for the hour, then lights. */
  drawStreet(cx) {
    const g = this.g, town = this.town, t = this.t, W = this.w, H = this.h, ink = ART.ink, C = (h) => ART.gc(h);
    const ox = Math.round(this.cam), oy = g.oy;
    // sky (slow parallax), filled above the world on tall screens
    cx.fillStyle = town.skyTop; cx.fillRect(0, 0, W, H);
    cx.drawImage(town.sky, -Math.round(Math.max(0, ox) * 0.4), oy);
    cx.drawImage(town.scene, -ox, oy);
    if (ox < 0) { R(cx, 0, oy + 100, -ox, H, '#d2a872'); R(cx, W + ox, oy + 100, -ox, H, '#d2a872'); }
    // depth-sorted layer
    if (!this.layer || this.layer.width !== W || this.layer.height !== H) { this.layer = makeCanvas(W, H); this.keep = makeCanvas(W, H); }
    const L = this.layer, lx = ctx2d(L);
    lx.clearRect(0, 0, W, H);
    lx.save(); lx.translate(-ox, oy);
    const items = [{ y: this.p.y, f: () => this.drawPlayer(lx) }];
    const x0 = ox - 40, x1 = ox + W + 40, lit = town.lit > 0;
    for (const p of town.props) items.push({ y: p.y, f: () => p.draw(lx, t, lit) });
    for (const f of this.folk) if (f.x > x0 && f.x < x1) items.push({ y: f.y, f: () => {
      const walking = f.x0 != null && f.rest <= 0, fr = walking ? f.fr.walk[Math.floor(t * 6) % 4] : f.fr.idle[Math.floor(t * 2 + f.x) % 2];
      lx.globalAlpha = 0.3; lx.fillStyle = ink; lx.fillRect(Math.round(f.x) - 5, f.y - 1, 11, 2); lx.globalAlpha = 1;
      drawSprite(lx, fr, Math.round(f.x), f.y + 1, { flip: (f.x0 != null ? f.dir : f.flip ? -1 : 1) < 0 });
    } });
    const w = this.tw;
    if (w.x > x0 && w.x < x1) items.push({ y: w.y, f: () => drawSprite(lx, this.tumble, Math.round(w.x), Math.round(w.y - 2 - Math.abs(Math.sin((w.ph || 0) * 5)) * 4)) });
    for (const d of this.dust) items.push({ y: d.y - 1, f: () => { const k = d.t / 0.6, r = 1 + Math.round(k * 2); lx.globalAlpha = 0.5 * (1 - k); lx.fillStyle = C('#e8cc98'); lx.fillRect(Math.round(d.x - r), Math.round(d.y - 2 - k * 3), r * 2, r); lx.globalAlpha = 1; } });
    items.sort((a, b) => a.y - b.y).forEach((it) => it.f());
    for (const b of this.birds) if (b.x > x0 && b.x < x1 && b.back <= 0) { // crows on the roofs
      lx.fillStyle = ink;
      if (b.fly > 0) { const up = Math.floor(t * 10 + b.i) % 2, bx = Math.round(b.x), by = Math.round(b.y); lx.fillRect(bx - 1, by, 3, 1); lx.fillRect(bx - 3, by - (up ? 1 : -1), 2, 1); lx.fillRect(bx + 2, by - (up ? 1 : -1), 2, 1); }
      else { const bx = b.hx, by = b.hy, peck = Math.floor(t * 0.7 + b.i * 1.7) % 5 === 0; lx.fillRect(bx - 2, by - 2, 4, 2); lx.fillRect(bx + (peck ? 2 : 1), by - (peck ? 2 : 3), 2, 2); lx.fillRect(bx - 3, by - 2, 1, 1); lx.fillStyle = C('#ffcf3a'); lx.fillRect(bx + (peck ? 4 : 3), by - (peck ? 1 : 2), 1, 1); }
    }
    lx.restore();
    if (town.tint) TA.tintCanvas(L, town.tint, this.keep);
    cx.drawImage(L, 0, 0);
    // lights, door marks, the prompt
    cx.save(); cx.translate(-ox, oy);
    TA.drawTownLights(cx, town, t, ox, ox + W, !!(this.o.dot && this.o.dot('quests')));
    for (const st of this.stations()) if (st.id !== 'quests' && st.id !== this.near && this.o.dot && this.o.dot(st.id)) { const dx = st.lx + 6, dy = st.ly + 2; R(cx, dx, dy, 5, 5, ink); R(cx, dx + 1, dy + 1, 3, 3, C('#e8403a')); }
    if (this.near && !this.pending && !this.overlay) TA.drawPrompt(cx, this.near, this.p.x, this.p.y, t);
    cx.restore();
  }

  drawPlayer(cx) {
    const p = this.p, ink = ART.ink;
    cx.globalAlpha = 0.35; ellipse(cx, Math.round(p.x), Math.round(p.y), 6, 2, ink); cx.globalAlpha = 1;
    const fr = this.moving ? this.spr.walk[Math.floor(this.walkT * 9) % 4] : this.spr.idle[Math.floor(this.t * 2) % 2];
    drawSprite(cx, fr, Math.round(p.x), Math.round(p.y) + 1, { flip: this.facing < 0 });
  }

  drawRoomLife(cx) {
    const g = this.g, t = this.t, bob = (k) => Math.floor(t * 2 + k) % 2, items = [{ y: this.p.y, f: () => this.drawPlayer(cx) }];
    if (this.place === 'mine') {
      drawSprite(cx, this.npc.foreman[bob(0)], g.at(0.5) + Math.round(Math.sin(t * 0.5) * 10), g.wall - 1, { flip: Math.cos(t * 0.5) < 0 });
      cx.drawImage(this.bg.front, 0, 0);
      for (const [x, y] of this.bg.sparkles || []) if (((t * 3 + x * 0.37) | 0) % 5 === 0) { R(cx, x, y, 1, 1, '#fff6c0'); R(cx, x - 1, y + 1, 3, 1, '#ffd23a'); }
      for (const lx of [g.at(0.18), g.at(0.82)]) glow(cx, ART, lx, g.wall - 30, 16, '#ffb347', 0.4 + Math.sin(t * 7 + lx) * 0.05);
    } else if (this.place === 'gearshop') {
      drawSprite(cx, this.npc.shopkeep[bob(0.5)], g.at(0.71), g.wall - 1);
      cx.drawImage(this.bg.front, 0, 0);
      glow(cx, ART, g.at(0.5), 10, 26, '#ffe8a0', 0.45);
    } else if (this.place === 'casino') {
      const T = this.table();
      items.push({ y: T.y - 6, f: () => drawSprite(cx, this.npc.dealer[bob(0.3)], T.x, T.y - 7) });
      items.push({ y: T.y, f: () => cx.drawImage(this.bg.table, T.x - (this.bg.table.width >> 1), T.y - this.bg.table.height + 3) });
      cx.drawImage(this.bg.front, 0, 0);
      for (const lx of [g.at(0.25), g.at(0.75)]) glow(cx, ART, lx, 14, 26, '#ffe8a0', 0.55 + Math.sin(t * 5 + lx) * 0.06);
      for (const sx of this.bg.slots || []) { const k = Math.floor(t * 8 + sx) % 3; R(cx, sx + 2, g.wall - 30, 2, 2, ['#ff3b30', '#ffd23a', '#5fd4ff'][k]); R(cx, sx + 6, g.wall - 30, 2, 2, ['#ffd23a', '#5fd4ff', '#ff3b30'][k]); }
    } else if (this.place === 'smith') {
      const ax = g.at(0.53), hit = (t * 1.4) % 1 < 0.12;
      drawSprite(cx, this.npc.smith[bob(0)], g.at(0.38), g.wall - 1);
      cx.drawImage(this.bg.front, 0, 0);
      glow(cx, ART, this.bg.forge.x, this.bg.forge.y, 30, '#ff8a3a', 0.55 + Math.sin(t * 9) * 0.06 + Math.sin(t * 21) * 0.04);
      glow(cx, ART, ax, g.floorTop - 21, 10, '#ff8a3a', hit ? 0.8 : 0.35);
      if (hit) for (let i = 0; i < 5; i++) R(cx, ax - 6 + i * 3 + ((t * 40) % 3), g.floorTop - 24 - ((i * 7 + t * 30) % 6), 1, 1, i % 2 ? '#fff27a' : '#ffd23a');
    } else if (this.place === 'sheriff') {
      drawSprite(cx, this.npc.sheriff[bob(0)], g.at(0.27), g.wall - 1);
      cx.drawImage(this.bg.front, 0, 0);
      glow(cx, ART, g.at(0.7), 26, 16, '#ffd23a', 0.3 + Math.sin(t * 2) * 0.08);
      glow(cx, ART, g.at(0.27), g.wall - 26, 14, '#ffb347', 0.35);
    }
    items.sort((a, c) => a.y - c.y).forEach((it) => it.f());
  }

  drawControls(cx) {
    const inp = this.input, L = this.layout, ink = ART.ink, txt = ART.gc('#fff6e0');
    if (!inp || this.overlay) return;
    const touchUI = touchScreen() || inp.joy.active;
    const j = inp.joy, show = touchUI && (j.active || this.settings.joyMode === 'fixed');
    if (show) {
      const bx = j.active ? j.bx : L.fixedBase.x, by = j.active ? j.by : L.fixedBase.y;
      drawJoystick(cx, bx, by, j.active ? j.kx : bx, j.active ? j.ky : by, L.joyR, ink, txt, false);
    }
  }
}

/* ------------------------------------------------------------------ */
/* painting: the interiors                                              */
/* ------------------------------------------------------------------ */
function roomBase(g, wallFn, floorFn, mortar = '#2a1a10') {
  const { W, H, wall } = g;
  const back = makeCanvas(W, H), cx = ctx2d(back);
  const P = (x, y, w, h, col) => { cx.fillStyle = col; cx.fillRect(x | 0, y | 0, w | 0, h | 0); };
  P(0, 0, W, H, mortar); // fully opaque: gaps between bricks/planks must never show the last frame
  wallFn(P, cx);
  floorFn(P, cx);
  P(0, wall, W, 2, '#1a0f08');
  // exit doormat at the bottom
  const e = g.exit;
  P(e.x - e.w / 2, g.floorBot - 4, e.w, 6, '#5a2a1a'); P(e.x - e.w / 2 + 2, g.floorBot - 3, e.w - 4, 4, '#8a3a24');
  const front = makeCanvas(W, H), fx = ctx2d(front);
  const F = (x, y, w, h, col) => { fx.fillStyle = col; fx.fillRect(x | 0, y | 0, w | 0, h | 0); };
  return { back, cx, P, front, fx, F };
}
function counter(F, x0, x1, top, floorTop, wood, trim, panel = '#5a3520') {
  F(x0 - 2, top - 4, x1 - x0 + 4, 4, '#b07a40'); F(x0 - 2, top - 4, x1 - x0 + 4, 1, '#d8a868'); F(x0 - 2, top, x1 - x0 + 4, 1, '#2a160c');
  F(x0, top + 1, x1 - x0, floorTop - top - 1, wood);
  for (let x = x0 + 3; x < x1 - 6; x += 12) { F(x, top + 3, 9, floorTop - top - 6, panel); F(x, top + 3, 9, 1, '#3a2012'); }
  F(x0, floorTop - 2, x1 - x0, 2, trim);
}
const PAINT = {
  mine(g) {
    const r = rng(11), { W, H, wall, floorTop } = g, sparkles = [];
    const L = roomBase(g, (P) => {
      for (let y = 0; y < wall; y += 3) for (let x = (y * 5) % 7 - 7; x < W; x += 7 + (r() * 3 | 0)) P(x, y, 7, 3, r() < 0.5 ? '#4a3a32' : r() < 0.5 ? '#3e302a' : '#55443a');
      for (let i = 0; i < 26; i++) { const x = r() * W, y = 6 + r() * (wall - 16); P(x, y, 3 + r() * 4, 1, '#c9a64a'); P(x + 1, y + 1, 2, 1, '#8a6a20'); sparkles.push([Math.round(x + 1), Math.round(y)]); }
      // timber frames
      for (const k of [0.08, 0.3, 0.7, 0.92]) { const x = g.at(k); P(x - 3, 0, 6, wall, '#6a4026'); P(x - 3, 0, 1, wall, '#8a5a32'); }
      P(0, 4, W, 5, '#6a4026'); P(0, 4, W, 1, '#8a5a32');
      // lanterns
      for (const k of [0.18, 0.82]) { const x = g.at(k); P(x, 9, 1, wall - 42, '#2a160c'); P(x - 3, wall - 34, 7, 6, '#c9a64a'); P(x - 2, wall - 33, 5, 4, '#ffcf6a'); }
    }, (P) => {
      for (let y = wall; y < H; y += 3) P(0, y, W, 3, (y / 3) % 2 ? '#5a463a' : '#524034');
      for (let i = 0; i < 60; i++) P(r() * W, wall + r() * (H - wall), 2, 1, '#3a2c24');
      // rails into the dark
      const x = g.at(0.5);
      for (let y = floorTop; y < H; y += 4) P(x - 14, y, 28, 2, '#5a3520');
      P(x - 11, floorTop, 2, H - floorTop, '#8a8a92'); P(x + 9, floorTop, 2, H - floorTop, '#8a8a92');
    });
    // the gold counter: an ore cart heaped with nuggets + a scale
    const F = L.F, x0 = g.at(0.36), x1 = g.at(0.64);
    counter(F, x0, x1, wall - 6, floorTop, '#5a4a3a', '#c9a64a', '#4a3a2a');
    F(x0 + 6, wall - 14, 18, 8, '#6a6a72'); F(x0 + 7, wall - 13, 16, 5, '#8a5a32');
    for (let i = 0; i < 6; i++) F(x0 + 8 + i * 2.5, wall - 16 - (i % 2) * 2, 3, 3, i % 2 ? '#ffd23a' : '#f0c040');
    F(x1 - 16, wall - 12, 10, 1, '#c9a64a'); F(x1 - 11, wall - 18, 1, 6, '#c9a64a'); F(x1 - 16, wall - 14, 3, 2, '#c9a64a'); F(x1 - 9, wall - 14, 3, 2, '#c9a64a');
    // barrels + pickaxes
    for (const k of [0.1, 0.9]) { const x = g.at(k); F(x - 6, floorTop - 14, 12, 14, '#3a2012'); F(x - 5, floorTop - 13, 10, 12, '#7a4a28'); F(x - 5, floorTop - 10, 10, 1, '#8a8a92'); F(x - 5, floorTop - 5, 10, 1, '#8a8a92'); }
    F(g.at(0.24), wall - 18, 1, 18, '#6a4026'); F(g.at(0.24) - 4, wall - 19, 9, 2, '#a3acb6');
    gradeCanvas(L.back, ART); gradeCanvas(L.front, ART);
    return { back: L.back, front: L.front, sparkles };
  },
  gearshop(g) {
    const r = rng(23), { W, H, wall, floorTop } = g;
    const L = roomBase(g, (P) => {
      for (let x = 0; x < W; x += 8) { P(x, 0, 8, wall, r() < 0.5 ? '#c8b088' : '#bea67e'); P(x, 0, 1, wall, '#9a8460'); }
      P(0, wall - 14, W, 14, '#6a8a5a'); P(0, wall - 14, W, 2, '#8aaa70');
      // hat shelves on the left
      for (const sy of [wall - 40, wall - 24]) {
        P(g.at(0.04), sy, g.at(0.44) - g.at(0.04), 2, '#7a4a28');
        for (let x = g.at(0.06), i = 0; x < g.at(0.42); x += 14, i++) { const c = ['#7a4b2a', '#2e2a30', '#c9a25a', '#262229', '#2f3e66'][i % 5]; P(x, sy - 3, 11, 3, c); P(x + 2, sy - 7, 7, 4, c); P(x + 2, sy - 4, 7, 1, '#c63a2c'); }
      }
      // big mirror
      const mx = g.at(0.48);
      P(mx - 9, 8, 18, wall - 30, '#c9a64a'); P(mx - 7, 10, 14, wall - 34, '#a8c8d8'); P(mx - 5, 12, 3, 10, '#e8f4f8');
      // coats hanging on the right wall
      for (let x = g.at(0.6), i = 0; x < g.at(0.84); x += 13, i++) { P(x, 8, 10, 2, '#5a3520'); P(x + 1, 10, 8, 22, ['#4a3a6a', '#7a4a28', '#3a4a3a', '#8a2a24'][i % 4]); P(x + 4, 10, 2, 22, '#e8d8b8'); }
      // lamp
      P(g.at(0.5), 0, 1, 6, '#2a160c'); P(g.at(0.5) - 3, 6, 7, 4, '#c9a64a');
    }, (P) => {
      for (let y = wall; y < H; y += 5) { P(0, y, W, 5, (y / 5) % 2 ? '#8a5a32' : '#7e522e'); P(0, y, W, 1, '#5a3a1c'); }
    });
    const F = L.F;
    counter(F, g.at(0.56), g.at(0.86), wall - 5, floorTop, '#6a4026', '#c9a64a');
    F(g.at(0.6), wall - 12, 10, 7, '#c9a25a'); F(g.at(0.62), wall - 15, 6, 3, '#c9a25a'); // a hat for sale
    F(g.at(0.78), wall - 11, 9, 6, '#4a4a52'); F(g.at(0.78) + 2, wall - 13, 2, 2, '#4a4a52'); // a revolver box
    // mannequin in a duster
    const mq = g.at(0.2);
    F(mq - 1, floorTop - 4, 3, 4, '#3a2012'); F(mq - 4, floorTop - 2, 9, 2, '#3a2012');
    F(mq - 5, floorTop - 30, 11, 26, '#7a4a28'); F(mq - 1, floorTop - 30, 3, 26, '#e8d8b8'); F(mq - 3, floorTop - 37, 7, 7, '#d8c8a8'); F(mq - 6, floorTop - 39, 13, 3, '#2e2a30'); F(mq - 3, floorTop - 43, 7, 4, '#2e2a30');
    gradeCanvas(L.back, ART); gradeCanvas(L.front, ART);
    return { back: L.back, front: L.front };
  },
  casino(g) {
    const r = rng(31), { W, H, wall, floorTop } = g, slots = [];
    const L = roomBase(g, (P) => {
      for (let x = 0; x < W; x += 10) { P(x, 0, 10, wall, '#6a1e2a'); P(x + 4, 0, 2, wall, '#7a2432'); }
      P(0, 0, W, 4, '#c9a64a'); P(0, wall - 16, W, 16, '#3a0e16'); P(0, wall - 16, W, 2, '#c9a64a');
      for (let x = 4; x < W; x += 16) P(x, wall - 12, 10, 9, '#4a1220');
      // chandeliers
      for (const k of [0.25, 0.75]) { const x = g.at(k); P(x, 4, 1, 8, '#c9a64a'); P(x - 9, 12, 19, 2, '#c9a64a'); for (let i = -8; i <= 8; i += 4) { P(x + i, 9, 1, 3, '#fff6c0'); P(x + i, 8, 1, 1, '#ffcf6a'); } }
      // slot machines along the back wall
      for (const k of [0.05, 0.14, 0.86, 0.95]) {
        const x = g.at(k) - 6; slots.push(x);
        P(x, wall - 40, 12, 40, '#2a0a12'); P(x + 1, wall - 39, 10, 38, '#c9a64a'); P(x + 2, wall - 34, 8, 8, '#efe6d6'); P(x + 2, wall - 22, 8, 3, '#8a2a3a'); P(x + 12, wall - 30, 2, 6, '#a3acb6'); P(x + 12, wall - 32, 3, 3, '#ff3b30');
      }
      // big framed painting
      const px = g.at(0.5);
      P(px - 16, 10, 32, 20, '#c9a64a'); P(px - 14, 12, 28, 16, '#3a4a3a'); P(px - 12, 22, 24, 4, '#8a6a3a'); P(px - 4, 15, 8, 6, '#efe6d6');
    }, (P) => {
      for (let y = wall; y < H; y += 4) P(0, y, W, 4, (y / 4) % 2 ? '#7a1e2a' : '#701a26');
      for (let y = wall + 6; y < H; y += 12) for (let x = ((y / 12) % 2) * 8; x < W; x += 16) { P(x + 3, y, 2, 2, '#c9a64a'); P(x + 2, y + 1, 4, 1, '#c9a64a'); }
    });
    // the blackjack table (drawn in depth order with the player)
    const T = { rx: 30, ry: 7 }, tc = makeCanvas(T.rx * 2 + 4, 26), tx = ctx2d(tc), m = T.rx + 2;
    tx.fillStyle = '#3a2012'; tx.fillRect(m - 2, 10, 5, 14); tx.fillRect(m - 9, 23, 19, 2);
    ellipse(tx, m, 8, T.rx, T.ry + 1, '#5a3520'); ellipse(tx, m, 7, T.rx - 1, T.ry, '#2a6a3a'); ellipse(tx, m, 7, T.rx - 4, T.ry - 2, '#327a44');
    tx.fillStyle = '#c9a64a'; tx.fillRect(m - T.rx + 6, 9, T.rx * 2 - 11, 1);
    for (const [x, y] of [[-8, 5], [-4, 5], [6, 4], [10, 4]]) { tx.fillStyle = '#efe6d6'; tx.fillRect(m + x, y, 3, 4); tx.fillStyle = '#b02a2a'; tx.fillRect(m + x + 1, y + 1, 1, 1); }
    for (const [x, y, c] of [[-18, 7, '#ff3b30'], [-16, 6, '#ffd23a'], [16, 7, '#5fd4ff'], [18, 6, '#ff3b30']]) { tx.fillStyle = c; tx.fillRect(m + x, y, 3, 2); }
    gradeCanvas(tc, ART); gradeCanvas(L.back, ART); gradeCanvas(L.front, ART);
    return { back: L.back, front: L.front, table: tc, slots };
  },
  smith(g) {
    const r = rng(53), { W, H, wall, floorTop } = g, fx = g.at(0.18);
    const L = roomBase(g, (P) => {
      for (let y = 0; y < wall; y += 5) for (let x = ((y / 5) % 2) * 6 - 6; x < W; x += 12) { P(x, y, 11, 4, r() < 0.5 ? '#5a5450' : '#4e4844'); P(x, y + 4, 12, 1, '#2e2a28'); }
      // the forge: brick hearth, fire, a hood and chimney
      P(fx - 24, wall - 32, 48, 32, '#6a3a2a');
      for (let y = wall - 32; y < wall; y += 4) for (let x = fx - 24 + ((y / 4) % 2) * 4; x < fx + 24; x += 8) P(x, y + 3, 8, 1, '#4a2418');
      P(fx - 17, wall - 24, 34, 18, '#1a0a08'); P(fx - 13, wall - 12, 26, 6, '#ff8a3a'); P(fx - 9, wall - 11, 18, 3, '#ffd23a'); P(fx - 5, wall - 10, 10, 1, '#fff27a');
      for (let y = 8; y < wall - 32; y++) { const k = (y - 8) / (wall - 40); const hw = Math.round(8 + 18 * k); P(fx - hw, y, hw * 2, 1, y % 4 ? '#3a3430' : '#2e2a28'); }
      P(fx - 6, 0, 12, 8, '#3a3430');
      // bellows
      P(fx + 26, wall - 16, 14, 8, '#7a4a28'); P(fx + 26, wall - 16, 14, 1, '#a06a3a'); P(fx + 22, wall - 13, 4, 2, '#4a4a52');
      // tool rack: hammers and tongs
      const tx = g.at(0.82);
      P(tx - 22, 14, 44, 3, '#5a3520');
      for (let i = 0; i < 5; i++) { P(tx - 18 + i * 9, 17, 2, 16, '#7a4a28'); if (i % 2) { P(tx - 19 + i * 9, 32, 1, 5, '#8a8a92'); P(tx - 17 + i * 9, 32, 1, 5, '#8a8a92'); } else P(tx - 21 + i * 9, 15, 8, 4, '#8a8a92'); }
      // horseshoes nailed up
      for (const k of [0.66, 0.72]) { const x = g.at(k); P(x, 18, 2, 7, '#8a8a92'); P(x + 6, 18, 2, 7, '#8a8a92'); P(x, 24, 8, 2, '#8a8a92'); }
      P(0, wall - 6, W, 6, '#3a3430'); P(0, wall - 6, W, 1, '#5a5450');
    }, (P) => {
      for (let y = wall; y < H; y += 4) P(0, y, W, 4, (y / 4) % 2 ? '#4a4038' : '#443a32');
      for (let i = 0; i < 50; i++) P(r() * W, wall + r() * (H - wall), 2, 1, '#2a221c');
    }, '#2e2a28');
    const F = L.F, ax = g.at(0.53);
    // the anvil on a stump
    F(ax - 6, floorTop - 13, 12, 13, '#5a3520'); F(ax - 6, floorTop - 13, 12, 1, '#8a5a32'); F(ax - 4, floorTop - 10, 1, 9, '#3a2012');
    F(ax - 13, floorTop - 21, 26, 5, '#4a4a52'); F(ax - 13, floorTop - 21, 26, 1, '#9a9aa2'); F(ax - 18, floorTop - 20, 6, 3, '#4a4a52'); F(ax - 5, floorTop - 16, 10, 3, '#3a3a42');
    F(ax - 3, floorTop - 23, 11, 2, '#ff8a3a'); F(ax, floorTop - 23, 5, 1, '#ffd23a');
    // quench barrel + a pile of bars
    const bx = g.at(0.9);
    F(bx - 7, floorTop - 14, 14, 14, '#3a2012'); F(bx - 6, floorTop - 13, 12, 12, '#7a4a28'); F(bx - 6, floorTop - 13, 12, 2, '#5fa0c8'); F(bx - 6, floorTop - 8, 12, 1, '#8a8a92');
    for (let i = 0; i < 4; i++) F(g.at(0.7) + i * 3, floorTop - 3 - (i % 2) * 2, 12, 2, '#6a6a72');
    gradeCanvas(L.back, ART); gradeCanvas(L.front, ART);
    return { back: L.back, front: L.front, forge: { x: fx, y: wall - 12 } };
  },
  sheriff(g) {
    const r = rng(41), { W, H, wall, floorTop } = g;
    const L = roomBase(g, (P) => {
      for (let y = 0; y < wall; y += 5) for (let x = ((y / 5) % 2) * 5 - 5; x < W; x += 10) { P(x, y, 9, 4, r() < 0.5 ? '#b89868' : '#a88a5c'); P(x, y + 4, 10, 1, '#7a5a38'); }
      P(0, wall - 12, W, 12, '#5a3a22'); P(0, wall - 12, W, 2, '#8a5a32');
      // wanted posters
      for (const k of [0.05, 0.45, 0.52]) { const x = g.at(k); P(x, 12, 12, 16, '#d8c8a0'); P(x + 1, 14, 10, 2, '#5a3520'); P(x + 3, 17, 6, 6, '#8a6a4a'); P(x + 2, 25, 8, 1, '#5a3520'); }
      // the legend plaque: a big gold star in a frame
      const lx = g.at(0.7);
      P(lx - 15, 8, 30, 30, '#5a3520'); P(lx - 14, 9, 28, 28, '#2a1810');
      P(lx - 1, 12, 3, 22, '#ffd23a'); P(lx - 10, 19, 21, 5, '#ffd23a'); P(lx - 6, 16, 13, 12, '#ffd23a'); P(lx - 8, 28, 4, 4, '#ffd23a'); P(lx + 5, 28, 4, 4, '#ffd23a'); P(lx - 1, 20, 3, 3, '#9a6a08');
      // gun rack
      const gx = g.at(0.06);
      P(gx, wall - 30, 18, 2, '#5a3520'); for (let i = 0; i < 3; i++) { P(gx + 2 + i * 6, wall - 40, 2, 12, '#3a2a2a'); P(gx + 2 + i * 6, wall - 30, 3, 4, '#7a4a28'); }
      // jail cell on the right
      const jx = g.at(0.86);
      P(jx, 6, g.xMax - jx + 6, wall - 6, '#3a2e26');
      for (let x = jx + 2; x < g.xMax + 6; x += 5) P(x, 6, 2, wall + 18, '#8a8a92');
      P(jx, 6, g.xMax - jx + 6, 2, '#a3acb6'); P(jx, wall - 6, g.xMax - jx + 6, 2, '#a3acb6');
    }, (P) => {
      for (let y = wall; y < H; y += 5) { P(0, y, W, 5, (y / 5) % 2 ? '#7a5030' : '#70482a'); P(0, y, W, 1, '#4a2e18'); }
    }, '#7a5a38');
    const F = L.F;
    // the sheriff's desk
    counter(F, g.at(0.12), g.at(0.42), wall - 4, floorTop, '#6a4026', '#8a5a32');
    F(g.at(0.16), wall - 10, 12, 6, '#e9e4d4'); F(g.at(0.17), wall - 9, 8, 1, '#8a8a92'); F(g.at(0.35), wall - 12, 3, 8, '#2f6a3a');
    F(g.at(0.3), wall - 9, 6, 5, '#c9a64a'); F(g.at(0.3) + 1, wall - 12, 1, 3, '#2a160c'); // lamp
    // a bench for the legend corner
    F(g.at(0.62), floorTop - 6, g.at(0.78) - g.at(0.62), 3, '#7a4a28'); F(g.at(0.63), floorTop - 3, 2, 3, '#3a2012'); F(g.at(0.77) - 2, floorTop - 3, 2, 3, '#3a2012');
    gradeCanvas(L.back, ART); gradeCanvas(L.front, ART);
    return { back: L.back, front: L.front };
  },
};
