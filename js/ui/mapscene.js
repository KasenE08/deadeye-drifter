// The world map as a game-canvas scene: Town at the bottom, 36 stops above it.
// Tap a stop and the rider gallops along the trail to it (tap again to skip the
// ride); drag to look around. The hub draws the DOM on top (top bar, card, buttons).
import { WorldMap, MAP_H, MAP_W } from './worldmap.js';
import { STOP_COUNT } from '../data/map.js';

const stand = (seg) => (seg === 0 ? 0.08 : seg);
/** Ride time: ~4 s to the next stop, a little more per extra stop, never more than 10 s. */
export const rideTime = (from, to) => Math.min(10, 3 + Math.abs(to - from));

let MAP = null; // painted once per session
export const worldMap = () => MAP || (MAP = new WorldMap());

export class MapScene {
  /** @param o {getSave:()=>save, at:number, onTap(i), onArrive(i), toGame(cx,cy)->[x,y]} */
  constructor(o) {
    this.o = o; this.map = worldMap();
    this.w = 426; this.h = 197; this.safe = { l: 0, r: 0, t: 0, b: 0 };
    this.st = { cleared: 0, current: 1, sel: null, t: 0, rider: null, townDot: false };
    this.at = Math.max(0, Math.min(STOP_COUNT, o.at || 0));
    this.ride = null; this.camY = null; this.manual = false; this.t = 0;
    this.sync();
    this.place(stand(this.at), false);
  }
  get layout() { return null; }
  /** Pull progress from the save (cleared stops, the next one). */
  sync() {
    const s = this.o.getSave(), won = !!s.progress.won;
    this.st.cleared = won ? STOP_COUNT : s.progress.bounty - 1;
    this.st.current = won ? STOP_COUNT : s.progress.bounty;
  }
  resize(w, h, safe) { this.w = w; this.h = h; this.safe = safe || this.safe; }
  place(seg, moving) {
    const T = this.map.T, { p, i } = this.map.pointAt(seg);
    const q = T[Math.min(T.length - 1, i + 3)], back = T[Math.max(0, i - 3)];
    const prev = this.st.rider;
    const flip = moving ? q.x - back.x < 0 : prev ? prev.flip : false;
    this.st.rider = { x: p.x, y: p.y, moving, flip };
  }
  /** Gallop to stop i. Calls onArrive(i) when there. */
  rideTo(i) {
    if (i === this.at && !this.ride) { this.o.onArrive && this.o.onArrive(i); return; }
    const from = this.ride ? this.rideSeg() : stand(this.at);
    this.ride = { from, to: stand(i), i, t: 0, d: rideTime(from, i) };
    this.manual = false;
  }
  rideSeg() { const r = this.ride, k = Math.min(1, r.t / r.d), e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2; return r.from + (r.to - r.from) * e; }
  get riding() { return !!this.ride; }
  /** Stand on stop i right away (no ride). */
  jump(i) { this.ride = null; this.at = i; this.place(stand(i), false); this.camY = null; this.manual = false; }
  skipRide() { if (this.ride) this.ride.t = this.ride.d; }
  /** Screen x (game px) of a stop: the card goes on the other side. */
  screenX(i) { return Math.round((this.w - MAP_W) / 2) + this.map.stops[i].x; }

  update(dt) {
    this.t += dt; this.st.t = this.t;
    if (this.ride) {
      this.ride.t += dt;
      const done = this.ride.t >= this.ride.d;
      this.place(this.rideSeg(), !done);
      if (done) { const i = this.ride.i; this.ride = null; this.at = i; this.o.onArrive && this.o.onArrive(i); }
    }
    const want = Math.max(0, Math.min(MAP_H - this.h, this.st.rider.y - this.h * 0.55));
    if (this.camY == null) this.camY = want;
    else if (!this.manual) this.camY += (want - this.camY) * Math.min(1, dt * 5);
  }

  draw(cx) {
    cx.fillStyle = '#1a0f0a'; cx.fillRect(0, 0, this.w, this.h);
    this.map.draw(cx, this.st, this.w, this.h, Math.round(this.camY || 0));
  }

  /* ---- touch: tap a stop, drag to scroll ---- */
  attach(cv) {
    this.cv = cv;
    this.down = (e) => { this.ptr = { id: e.pointerId, x: e.clientX, y: e.clientY, cam: this.camY, moved: false }; };
    this.move = (e) => {
      const P = this.ptr; if (!P || P.id !== e.pointerId) return;
      const [, gy0] = this.o.toGame(P.x, P.y), [, gy] = this.o.toGame(e.clientX, e.clientY);
      if (Math.abs(gy - gy0) > 4) P.moved = true;
      if (P.moved) { this.manual = true; this.camY = Math.max(0, Math.min(MAP_H - this.h, P.cam - (gy - gy0))); }
    };
    this.up = (e) => {
      const P = this.ptr; if (!P || P.id !== e.pointerId) return;
      this.ptr = null;
      if (P.moved) return;
      if (this.ride) { this.skipRide(); return; }
      const [gx, gy] = this.o.toGame(e.clientX, e.clientY);
      const i = this.map.stopAt(gx - Math.round((this.w - MAP_W) / 2), gy + Math.round(this.camY || 0));
      if (i >= 0 && this.o.onTap) this.o.onTap(i);
    };
    cv.addEventListener('pointerdown', this.down);
    window.addEventListener('pointermove', this.move);
    window.addEventListener('pointerup', this.up);
    this.wheel = (e) => { this.manual = true; this.camY = Math.max(0, Math.min(MAP_H - this.h, (this.camY || 0) + e.deltaY * 0.25)); };
    cv.addEventListener('wheel', this.wheel, { passive: true });
  }
  detach() {
    if (!this.cv) return;
    this.cv.removeEventListener('pointerdown', this.down);
    window.removeEventListener('pointermove', this.move);
    window.removeEventListener('pointerup', this.up);
    this.cv.removeEventListener('wheel', this.wheel);
    this.cv = null;
  }
  /** Tests: map stop i in client coords. */
  stopClient(i, scale) { const s = this.map.stops[i]; return [(this.screenX(i) + (s.kind === 'bounty' ? 22 : 0)) * scale, (s.y - 4 - (this.camY || 0)) * scale]; }
}
