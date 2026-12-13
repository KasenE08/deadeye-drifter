// Input: multi-touch virtual joystick (floating or fixed) on one half of the
// screen, dash + ability + pause buttons, plus keyboard (WASD/arrows, Space, E/Q, Esc/P).
// All coordinates are in game pixels.

const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'dash', ShiftLeft: 'dash', ShiftRight: 'dash', KeyK: 'dash', KeyE: 'ability', KeyQ: 'ability', KeyJ: 'ability', Escape: 'pause', KeyP: 'pause',
};

export class Input {
  constructor(el) {
    this.el = el;
    this.layout = null;
    this.keys = new Set();
    this.move = { x: 0, y: 0 };
    this.joy = { id: null, active: false, bx: 0, by: 0, kx: 0, ky: 0 };
    this.dashPointer = null;
    this._dash = false; this._ability = false; this._pause = false; this._any = false;
    this.enabled = false;
    this.lastKeyboard = 0;
    const opt = { passive: false };
    el.addEventListener('pointerdown', (e) => this.down(e), opt);
    window.addEventListener('pointermove', (e) => this.moveP(e), opt);
    window.addEventListener('pointerup', (e) => this.up(e), opt);
    window.addEventListener('pointercancel', (e) => this.up(e), opt);
    window.addEventListener('keydown', (e) => this.key(e, true));
    window.addEventListener('keyup', (e) => this.key(e, false));
    window.addEventListener('blur', () => { this.keys.clear(); this.release(); });
  }

  /** layout: { toGame(cx,cy)->[x,y], w, h, joyLeft, joyR, mode, fixedBase:{x,y}, dash:{x,y,r}, pause:{x,y,w,h} } */
  setLayout(l) { this.layout = l; if (l.mode === 'fixed' && !this.joy.active) { this.joy.bx = l.fixedBase.x; this.joy.by = l.fixedBase.y; this.joy.kx = this.joy.bx; this.joy.ky = this.joy.by; } }

  release() { this.joy.id = null; this.joy.active = false; this.dashPointer = null; this.move.x = 0; this.move.y = 0; }

  down(e) {
    if (!this.enabled || !this.layout) return;
    e.preventDefault();
    this._any = true;
    const L = this.layout;
    const [x, y] = L.toGame(e.clientX, e.clientY);
    if (x >= L.pause.x - 4 && x <= L.pause.x + L.pause.w + 4 && y >= L.pause.y - 4 && y <= L.pause.y + L.pause.h + 4) { this._pause = true; return; }
    const d = L.dash, ab = L.ability;
    if (ab && Math.hypot(x - ab.x, y - ab.y) <= ab.r + 6) { this._ability = true; this.dashPointer = e.pointerId; return; }
    if (Math.hypot(x - d.x, y - d.y) <= d.r + 8) { this._dash = true; this.dashPointer = e.pointerId; return; }
    const inJoyHalf = L.joyLeft ? x < L.w / 2 : x >= L.w / 2;
    if (inJoyHalf && this.joy.id === null) {
      this.joy.id = e.pointerId; this.joy.active = true;
      if (L.mode === 'fixed') { this.joy.bx = L.fixedBase.x; this.joy.by = L.fixedBase.y; }
      else { this.joy.bx = x; this.joy.by = y; }
      this.updateJoy(x, y);
      try { this.el.setPointerCapture(e.pointerId); } catch { /* ok */ }
    } else if (!inJoyHalf) {
      // tapping the action side anywhere near the dash button also dashes (forgiving)
      if (Math.hypot(x - d.x, y - d.y) <= d.r * 2.2) { this._dash = true; this.dashPointer = e.pointerId; }
    }
  }
  moveP(e) {
    if (this.joy.id !== e.pointerId || !this.layout) return;
    e.preventDefault();
    const [x, y] = this.layout.toGame(e.clientX, e.clientY);
    this.updateJoy(x, y);
  }
  up(e) {
    if (this.joy.id === e.pointerId) {
      this.joy.id = null; this.joy.active = false; this.move.x = 0; this.move.y = 0;
      if (this.layout && this.layout.mode === 'fixed') { this.joy.bx = this.layout.fixedBase.x; this.joy.by = this.layout.fixedBase.y; }
      this.joy.kx = this.joy.bx; this.joy.ky = this.joy.by;
    }
    if (this.dashPointer === e.pointerId) this.dashPointer = null;
  }
  updateJoy(x, y) {
    const R = this.layout.joyR;
    let dx = x - this.joy.bx, dy = y - this.joy.by;
    const d = Math.hypot(dx, dy);
    if (d > R) {
      if (this.layout.mode !== 'fixed') { // floating base follows the thumb
        this.joy.bx += dx - (dx / d) * R; this.joy.by += dy - (dy / d) * R;
      }
      dx = dx / d * R; dy = dy / d * R;
    }
    this.joy.kx = this.joy.bx + dx; this.joy.ky = this.joy.by + dy;
    const m = Math.min(1, Math.hypot(dx, dy) / R);
    const dead = 0.12;
    if (m < dead) { this.move.x = 0; this.move.y = 0; return; }
    const k = (m - dead) / (1 - dead) / (Math.hypot(dx, dy) || 1);
    this.move.x = dx * k; this.move.y = dy * k;
  }

  key(e, isDown) {
    const a = KEYMAP[e.code];
    if (!a) return;
    if (this.enabled) e.preventDefault();
    this.lastKeyboard = performance.now();
    if (isDown) {
      this._any = true;
      if (a === 'dash' && !e.repeat) this._dash = true;
      if (a === 'ability' && !e.repeat) this._ability = true;
      if (a === 'pause' && !e.repeat) this._pause = true;
      this.keys.add(a);
    } else this.keys.delete(a);
  }

  /** Movement vector: keyboard overrides touch when keys are held. */
  axis() {
    const kx = (this.keys.has('right') ? 1 : 0) - (this.keys.has('left') ? 1 : 0);
    const ky = (this.keys.has('down') ? 1 : 0) - (this.keys.has('up') ? 1 : 0);
    if (kx || ky) { const l = Math.hypot(kx, ky); return { x: kx / l, y: ky / l }; }
    return this.move;
  }
  takeDash() { const d = this._dash; this._dash = false; return d; }
  takeAbility() { const d = this._ability; this._ability = false; return d; }
  takePause() { const p = this._pause; this._pause = false; return p; }
  takeAny() { const a = this._any; this._any = false; return a; }
  clearEdges() { this._dash = false; this._ability = false; this._pause = false; }
}
