// Stage rendering (mixed into Stage.prototype): world, entities, telegraphs,
// night darkness, HUD (timer or boss bar), touch controls, banners.
import * as SP from '../data/sprites.js';
import { drawSprite, silhouette, flipped, makeCanvas, ctx2d, buildSprite } from '../engine/pixel.js';
import { glow } from '../engine/fx.js';
import { drawText, textWidth } from '../engine/font.js';
import { itemName as SP_NAME } from '../data/loot.js';
import { PICKUP_LIFE } from '../data/enemies.js';
import { PERK_BY_ID } from '../data/perks.js';

const R = (cx, x, y, w, h, c) => { cx.fillStyle = c; cx.fillRect(x | 0, y | 0, w | 0, h | 0); };
function disc(cx, x, y, r, c) { cx.fillStyle = c; for (let dy = -r; dy <= r; dy++) { const hw = Math.floor(Math.sqrt(r * r - dy * dy) + 0.3); cx.fillRect((x - hw) | 0, (y + dy) | 0, hw * 2 + 1, 1); } }
function ring(cx, x, y, r, c, step = 1, sy = 1) { cx.fillStyle = c; const n = Math.max(12, Math.round(r * 6.3 / step)); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; cx.fillRect(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r * sy), 1, 1); } }
function ellipse(cx, x, y, rx, ry, c) { cx.fillStyle = c; for (let dy = -ry; dy <= ry; dy++) { const hw = Math.floor(rx * Math.sqrt(1 - (dy * dy) / (ry * ry)) + 0.3); cx.fillRect((x - hw) | 0, (y + dy) | 0, hw * 2 + 1, 1); } }
const byY = (a, b) => a.y - b.y;
/** Perk icon for the HUD / cards. An evolution wears its first perk's icon with a gold outline. */
export function perkHudIcon(st, id) {
  const P = PERK_BY_ID[id], ev = P && P.evo, rows = SP.PERK_ICONS[ev ? P.from[0] : id] || SP.PERK_ICONS.split;
  return buildSprite(rows, st, { key: 'perk-' + id, outline: ev ? '#ffd23a' : undefined });
}
/** Enemy bullet looks for the map enemies (foes.js). */
const BULLET_LOOKS = {
  pistol: (cx, x, y, q, C) => { if (q.big) { disc(cx, x, y, 3, C.ink); disc(cx, x, y, 2, C.ebullet); R(cx, x - 1, y - 1, 1, 1, C.ebulletHi); } else { R(cx, x - 2, y - 1, 4, 3, C.ink); R(cx, x - 1, y - 2, 2, 5, C.ink); R(cx, x - 1, y - 1, 2, 3, C.ebullet); R(cx, x - 1, y - 1, 1, 1, C.ebulletHi); } },
  rifle: (cx, x, y, q, C) => { const l = Math.hypot(q.vx, q.vy) || 1, ux = q.vx / l, uy = q.vy / l; for (let d = 0; d < 7; d++) R(cx, x - ux * d - 1, y - uy * d - 1, 3, 3, C.ink); for (let d = 0; d < 6; d++) R(cx, x - ux * d, y - uy * d, 1, 1, d < 2 ? C.white : C.ebullet); },
  dirt: (cx, x, y) => { R(cx, x - 2, y - 2, 4, 4, '#2a1a14'); R(cx, x - 1, y - 1, 2, 2, '#9a6a4a'); },
  spectral: (cx, x, y, q, C, t) => { disc(cx, x, y, 3, '#1f5a46'); disc(cx, x, y, 2, '#7dffb0'); R(cx, x - 1, y - 1, 1, 1, '#e6fff4'); if (((t * 20) | 0) % 2) R(cx, x - Math.sign(q.vx) * 4, y, 2, 1, '#7dffb0'); },
  rock: (cx, x, y) => { disc(cx, x, y, 4, '#2a2420'); disc(cx, x, y, 3, '#9a948c'); R(cx, x - 1, y - 2, 2, 1, '#c8c0b4'); },
  bottle: (cx, x, y, q, C, t) => { const k = ((t * 12) | 0) % 2; R(cx, x - 2, y - 3, 5, 6, C.ink); R(cx, x - 1, y - 2, 3, 4, k ? '#6a9a6a' : '#4a7a4a'); R(cx, x, y - 3 + (k ? 0 : 5), 1, 1, '#d8f0d0'); },
  bone: (cx, x, y) => { R(cx, x - 3, y - 2, 7, 4, '#1a1410'); R(cx, x - 2, y - 1, 5, 2, '#f0e8d8'); R(cx, x - 3, y - 2, 2, 1, '#f0e8d8'); R(cx, x + 2, y + 1, 2, 1, '#f0e8d8'); },
  coal: (cx, x, y, q, C, t) => { disc(cx, x, y, 3, C.ink); disc(cx, x, y, 2, '#3a2a2a'); if (((t * 16) | 0) % 2) R(cx, x, y, 1, 1, C.fire); R(cx, x - Math.sign(q.vx) * 4, y - 1, 2, 2, C.fire); },
  cannon: (cx, x, y) => { disc(cx, x, y, 5, '#141018'); disc(cx, x, y, 4, '#3a3a44'); R(cx, x - 2, y - 2, 2, 1, '#9a9aa6'); },
  mud: (cx, x, y) => { disc(cx, x, y, 3, '#1a2010'); disc(cx, x, y, 2, '#5a6a2a'); R(cx, x - 1, y - 1, 1, 1, '#9faa6a'); },
  soul: (cx, x, y, q, C, t) => { disc(cx, x, y, 3, '#0e2030'); disc(cx, x, y, 2, '#5fd4ff'); R(cx, x, y - 1, 1, 1, '#ffffff'); if (((t * 20) | 0) % 2) R(cx, x - Math.sign(q.vx || 1) * 4, y, 2, 1, '#bfefff'); },
  skull: (cx, x, y) => { disc(cx, x, y, 4, '#0e2030'); disc(cx, x, y, 3, '#dff8ff'); R(cx, x - 2, y - 1, 1, 1, '#0e2030'); R(cx, x + 1, y - 1, 1, 1, '#0e2030'); R(cx, x - 1, y + 2, 3, 1, '#9ab0c0'); },
  shard: (cx, x, y) => { R(cx, x - 2, y - 2, 4, 4, '#141018'); R(cx, x - 1, y - 1, 2, 2, '#c8a060'); },
};

/* Touch controls are pixel circles: paint each look once into a small canvas and blit it (was ~1000 fillRects a frame). */
const stamps = new Map();
function stamp(key, r, paint) {
  let s = stamps.get(key);
  if (!s) { const n = r * 2 + 1, c = makeCanvas(n, n); paint(ctx2d(c), r); s = { c, r }; stamps.set(key, s); if (stamps.size > 64) stamps.delete(stamps.keys().next().value); }
  return s;
}
const blit = (cx, s, x, y) => cx.drawImage(s.c, Math.round(x) - s.r, Math.round(y) - s.r);
/** Joystick: ring base + knob, drawn from cached stamps (shared with the Saloon). `inner` adds the 2nd light ring. */
export function drawJoystick(cx, bx, by, kx, ky, R0, ink, txt, inner = true) {
  const base = stamp(`jb${R0}${ink}${txt}${inner}`, R0 + 2, (c, o) => {
    c.globalAlpha = 0.18; disc(c, o, o, R0, ink);
    c.globalAlpha = 0.55; ring(c, o, o, R0 + 1, ink); ring(c, o, o, R0, txt); if (inner) { ring(c, o, o, R0 - 1, txt); ring(c, o, o, R0 - 2, ink); } else ring(c, o, o, R0 - 1, ink);
  });
  const kr = Math.round(R0 * 0.4);
  const knob = stamp(`jk${kr}${ink}${txt}`, kr + 1, (c, o) => { c.globalAlpha = 0.7; disc(c, o, o, kr + 1, ink); disc(c, o, o, kr, txt); });
  blit(cx, base, bx, by); blit(cx, knob, kx, ky);
}
let coarse = null;
export const touchScreen = () => { if (coarse == null) { coarse = matchMedia('(pointer: coarse)'); } return coarse.matches; };
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

export const RENDER = {
  draw(cx, fps = 0) {
    const C = this.col, p = this.p, W = this.w, H = this.h;
    const sh = this.shake;
    const camX = Math.round(this.cam.x + (sh ? (this.r() - 0.5) * sh * 2 : 0));
    const camY = Math.round(this.cam.y + (sh ? (this.r() - 0.5) * sh * 2 : 0));
    // ground
    const S = this.tex.width;
    const ox = ((-camX % S) + S) % S - S, oy = ((-camY % S) + S) % S - S;
    for (let y = oy; y < H; y += S) for (let x = ox; x < W; x += S) cx.drawImage(this.tex, x, y);
    cx.globalAlpha = 0.4; cx.fillStyle = C.ink;
    if (camX < 0) cx.fillRect(0, 0, -camX, H);
    if (camY < 0) cx.fillRect(0, 0, W, -camY);
    if (camX + W > this.W) cx.fillRect(this.W - camX, 0, W, H);
    if (camY + H > this.H) cx.fillRect(0, this.H - camY, W, H);
    cx.globalAlpha = 1;

    if (this.zones.n) this.drawZones(cx, camX, camY);
    this.drawMarks(cx, camX, camY);
    if (this.venom.n) this.drawVenom(cx, camX, camY);
    this.drawHazards(cx, camX, camY, false);
    this.drawPerkGround(cx, camX, camY);
    this.drawAbilityGround(cx, camX, camY);

    // y-sorted list
    const rl = this.rl; rl.length = 0;
    for (const pr of this.props) { const sx = pr.x - camX, sy = pr.y - camY; if (sx > -24 && sx < W + 24 && sy > -4 && sy < H + 30) rl.push(pr); }
    for (let i = 0; i < this.pickups.n; i++) rl.push(this.pickups.items[i]);
    for (let i = 0; i < this.drops.length; i++) rl.push(this.drops[i]);
    for (let i = 0; i < this.enemies.n; i++) rl.push(this.enemies.items[i]);
    if (this.stones) for (const z of this.stones) if (z.landed) rl.push(z);
    if (this.ring) for (const z of this.ring.pts) rl.push(z);
    rl.push(p);
    rl.sort(byY);
    for (let i = 0; i < rl.length; i++) {
      const o = rl[i];
      if (o === p) { if (this.smokeT > 0) cx.globalAlpha = 0.3; this.drawPlayer(cx, camX, camY); cx.globalAlpha = 1; }
      else if (o.kind === 'stone') this.drawStone(cx, o, camX, camY);
      else if (o.kind === 'prop') { const x = o.x - camX, y = o.y - camY; cx.globalAlpha = 0.22; R(cx, x - (o.spr.w >> 1) + 1, y - 2, o.spr.w - 2, 2, C.shadow); cx.globalAlpha = 1; drawSprite(cx, o.spr, x, y); }
      else if (o.def) this.drawEnemy(cx, o, camX, camY);
      else if (o.kind === 'item') this.drawDrop(cx, o, camX, camY);
      else this.drawPickup(cx, o, camX, camY);
    }
    this.drawPerkTop(cx, camX, camY);
    this.drawAbilityTop(cx, camX, camY);
    // flying stuff (vultures above everything on the ground)
    for (let i = 0; i < this.enemies.n; i++) { const e = this.enemies.items[i]; if (e.ai === 'flyer') this.drawEnemy(cx, e, camX, camY, true); }
    this.drawHazards(cx, camX, camY, true);
    // ropes
    for (let i = 0; i < this.ropes.n; i++) {
      const rp = this.ropes.items[i], e = rp.e;
      const x0 = p.x - camX, y0 = p.y - camY - 12, x1 = e.x - camX, y1 = e.y - camY - e.hy;
      const k0 = rp.life / 0.5, n = Math.max(8, Math.round(Math.hypot(x1 - x0, y1 - y0) / 2));
      // thick rope (ink outline) that sags as it goes taut
      for (let pass = 0; pass < 2; pass++) for (let k = 0; k <= n; k++) {
        const t = k / n, xx = x0 + (x1 - x0) * t, yy = y0 + (y1 - y0) * t - Math.sin(t * Math.PI) * 10 * k0;
        if (pass === 0) R(cx, xx - 1, yy - 1, 3, 3, C.ink); else R(cx, xx, yy, 2, 1, C.rope);
      }
    }
    // player bullets
    for (let i = 0; i < this.bullets.n; i++) {
      const b = this.bullets.items[i], x = b.x - camX, y = b.y - camY;
      const l = Math.hypot(b.vx, b.vy), ux = b.vx / l, uy = b.vy / l;
      R(cx, x - ux * 4 - 1, y - uy * 4 - 1, 2, 2, C.bulletTail);
      R(cx, x - ux * 2 - 1, y - uy * 2 - 1, 2, 2, C.bullet);
      if (b.big) { R(cx, x - ux * 6 - 1, y - uy * 6 - 1, 2, 2, C.bulletTail); R(cx, x - 2, y - 2, 4, 4, C.ink); R(cx, x - 1, y - 1, 3, 3, b.crit ? C.white : C.gold); }
      else R(cx, x - 1, y - 1, b.crit ? 3 : 2, b.crit ? 3 : 2, b.crit ? C.white : C.bullet);
    }
    // chain lightning
    for (let i = 0; i < this.bolts.n; i++) {
      const g = this.bolts.items[i], n = 6;
      let px = g.x0 - camX, py = g.y0 - camY;
      for (let k = 1; k <= n; k++) {
        const t = k / n, jx = k < n ? (this.r() - 0.5) * 8 : 0, jy = k < n ? (this.r() - 0.5) * 8 : 0;
        const nx = g.x0 + (g.x1 - g.x0) * t - camX + jx, ny = g.y0 + (g.y1 - g.y0) * t - camY + jy;
        const steps = Math.max(1, Math.ceil(Math.hypot(nx - px, ny - py)));
        for (let q = 0; q <= steps; q++) { const xx = px + (nx - px) * q / steps, yy = py + (ny - py) * q / steps; R(cx, xx, yy, 1, 1, ((this.t * 30) | 0) % 2 ? C.white : C.gemC); }
        px = nx; py = ny;
      }
    }
    // particles + flashes
    for (let i = 0; i < this.parts.n; i++) { const q = this.parts.items[i]; const s = q.life / q.max > 0.4 ? q.s : 1; R(cx, q.x - camX, q.y - camY, s, s, q.c); }
    for (let i = 0; i < this.flashes.n; i++) { const f = this.flashes.items[i]; glow(cx, this.st, f.x - camX, f.y - camY, Math.min(64, f.r), '#ffb347', Math.min(1, f.life * 5)); if (f.life > 0.12) disc(cx, f.x - camX, f.y - camY, Math.round(f.r * 0.3 * (f.life * 4)), C.white); }

    if (this.night || this.dark2) this.drawDarkness(cx, camX, camY);
    // dangers always read on top of the dark
    this.drawLaneWarn(cx, camX, camY);
    this.drawQuickLine(cx, camX, camY);
    this.drawEBullets(cx, camX, camY);
    this.drawHazardRings(cx, camX, camY);
    this.drawFoeOverlay(cx, camX, camY);
    if (this.stones || this.ring) this.drawStoneWarn(cx, camX, camY);
    this.drawGoldenMarker(cx, camX, camY);

    if (this.lvlFx > 0) { const k = 1 - this.lvlFx / 0.9; ring(cx, p.x - camX, p.y - camY - 10, 8 + k * 70, k < 0.5 ? C.gold : C.xp, 2); glow(cx, this.st, p.x - camX, p.y - camY - 10, 26, '#ffd23a', this.lvlFx); }
    // damage numbers
    for (let i = 0; i < this.nums.n; i++) {
      const n = this.nums.items[i], k = 1 - n.life / 0.8;
      const pop = n.crit && k < 0.18 ? 2 : 1;
      const y = n.y - camY - k * 16 - (k < 0.12 ? (0.12 - k) * 30 : 0);
      const color = n.txt ? C.white : n.heal ? C.xp : n.hurt ? C.hp : n.crit ? C.gold : C.white;
      const txt = n.txt || (n.heal ? '+' + n.v : n.hurt ? '-' + n.v : String(n.v));
      if (n.life < 0.15 && ((n.life * 40) | 0) % 2) continue;
      drawText(cx, txt, n.x - camX, y, { align: 'c', color, outline: C.ink, scale: pop });
    }
    // hurt vignette
    const hpK = this.b.hp / this.S.maxHp;
    if (this.hurtFlash > 0 || (hpK < 0.3 && this.phase !== 'dead')) {
      const a = Math.max(this.hurtFlash * 0.5, hpK < 0.3 ? 0.18 + Math.sin(this.t * 6) * 0.08 : 0);
      cx.globalAlpha = a; cx.fillStyle = C.red;
      cx.fillRect(0, 0, W, 6); cx.fillRect(0, H - 6, W, 6); cx.fillRect(0, 0, 8, H); cx.fillRect(W - 8, 0, 8, H);
      cx.globalAlpha = a * 0.5; cx.fillRect(0, 6, W, 4); cx.fillRect(0, H - 10, W, 4); cx.fillRect(8, 0, 5, H); cx.fillRect(W - 13, 0, 5, H);
      cx.globalAlpha = 1;
    }
    if (this.phase === 'dead') { cx.globalAlpha = Math.min(0.45, this.phaseT * 0.4); R(cx, 0, 0, W, H, C.ink); cx.globalAlpha = 1; }
    this.drawAbilityTint(cx);
    this.drawHUD(cx);
    this.drawControls(cx);
    this.drawBanner(cx);
    this.drawLootMsg(cx);
    this.drawHint(cx);
    if (fps) drawText(cx, fps + ' FPS', this.safe.l + 12, this.safe.t + 21, { font: 'small', color: C.txt, outline: C.ink });
  },

  drawHint(cx) {
    if (!(this.hintT >= 0 && (this.hintFade || 0) < 0.8 && this.phase !== 'dead')) return;
    const C = this.col, W = this.w, H = this.h;
    const a = 1 - (this.hintFade || 0) / 0.8;
    const blink = this.hintT < 1.2 ? ((this.hintT * 6) | 0) % 2 : 1;
    if (!blink) return;
    cx.globalAlpha = a;
    const kb = this.input && this.input.lastKeyboard > 0 && performance.now() - this.input.lastKeyboard < 3000;
    const touch = !kb && (matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0);
    const txt = touch ? `${this.settings.leftHanded ? 'RIGHT' : 'LEFT'} SIDE TO MOVE • YOU SHOOT AUTOMATICALLY` : 'WASD / ARROWS TO MOVE • YOU SHOOT AUTOMATICALLY';
    const tw = textWidth(txt), L = this.layout;
    const x0 = L.joyLeft ? L.fixedBase.x + L.joyR + 4 : L.dash.x + L.dash.r + 4;
    const x1 = L.joyLeft ? L.dash.x - L.dash.r - 4 : L.fixedBase.x - L.joyR - 4;
    const fits = x1 - x0 >= tw + 10;
    const hx = fits ? Math.round((x0 + x1) / 2) : W / 2, hy = fits ? H - this.safe.b - 40 : this.safe.t + 30;
    R(cx, hx - tw / 2 - 5, hy - 3, tw + 10, 13, C.ink);
    drawText(cx, txt, hx, hy, { align: 'c', color: C.txt });
    cx.globalAlpha = 1;
  },

  drawDarkness(cx, camX, camY) {
    const W = this.w, H = this.h, st = this.st;
    if (!this.dark || this.dark.width !== W || this.dark.height !== H) { this.dark = makeCanvas(W, H); this.dctx = ctx2d(this.dark); }
    if (!this.holes) this.holes = new Map();
    const d = this.dctx;
    d.globalCompositeOperation = 'source-over';
    d.clearRect(0, 0, W, H);
    d.fillStyle = st.gc('#05040c'); d.fillRect(0, 0, W, H);
    d.globalCompositeOperation = 'destination-out';
    const hole = (x, y, r) => {
      let hc = this.holes.get(r);
      if (!hc) {
        hc = makeCanvas(r * 2, r * 2);
        const hx = ctx2d(hc), img = hx.createImageData(r * 2, r * 2);
        for (let yy = 0; yy < r * 2; yy++) for (let xx = 0; xx < r * 2; xx++) {
          const dd = Math.hypot(xx - r, yy - r) / r;
          if (dd > 1) continue;
          const v = 1 - dd;
          const a = st.fx.additive ? Math.ceil(v * 4) / 4 : (BAYER[(yy & 3) * 4 + (xx & 3)] / 16 < Math.min(1, v * 1.8) ? 1 : 0);
          img.data[(yy * r * 2 + xx) * 4 + 3] = Math.round(a * 255);
        }
        hx.putImageData(img, 0, 0);
        this.holes.set(r, hc);
      }
      d.drawImage(hc, Math.round(x - r), Math.round(y - r));
    };
    const p = this.p;
    hole(p.x - camX, p.y - camY - 8, 92);
    for (const pr of this.props) if (pr.light) { const x = pr.x - camX, y = pr.y - camY; if (x > -50 && x < W + 50 && y > -50 && y < H + 50) hole(x, y - 6, 40); }
    if (p.shootT > 0) hole(p.x - camX + p.face * 12, p.y - camY - 13, 34);
    for (let i = 0; i < this.flashes.n; i++) { const f = this.flashes.items[i]; hole(f.x - camX, f.y - camY, 60); }
    for (let i = 0; i < this.enemies.n; i++) { const e = this.enemies.items[i]; if (e.boss || e.elite || e.type === 'golden') hole(e.x - camX, e.y - camY - e.hy, e.boss ? 40 : 24); }
    cx.globalAlpha = 0.62; cx.drawImage(this.dark, 0, 0); cx.globalAlpha = 1;
    for (const pr of this.props) if (pr.light) { const x = pr.x - camX, y = pr.y - camY; if (x > -20 && x < W + 20 && y > -20 && y < H + 20) glow(cx, st, x, y - 6, 16, '#ffb347', 0.5 + Math.sin(this.t * 8 + pr.x) * 0.1); }
  },

  drawPlayer(cx, camX, camY) {
    const p = this.p, C = this.col, x = Math.round(p.x - camX), y = Math.round(p.y - camY);
    for (let i = 0; i < this.ghosts.n; i++) {
      const g = this.ghosts.items[i];
      cx.globalAlpha = g.life / 0.18 * 0.5;
      const s = silhouette(g.spr, C.xp);
      cx.save(); cx.translate(Math.round(g.x - camX), Math.round(g.y - camY - 10)); cx.rotate(g.ang); cx.drawImage((g.flip ? flipped(s) : s).c, -(s.w >> 1), -(s.h >> 1)); cx.restore();
    }
    cx.globalAlpha = 0.35; R(cx, x - 6, y - 1, 13, 2, C.shadow); R(cx, x - 4, y, 9, 1, C.shadow); cx.globalAlpha = 1;
    if (this.phase === 'dead') {
      const fr = this.spr.idle[0];
      const k = Math.min(1, this.phaseT * 3);
      cx.save(); cx.translate(x, y - 4); cx.rotate(k * Math.PI / 2 * -p.face); cx.drawImage((p.face < 0 ? flipped(fr) : fr).c, -(fr.w >> 1), -fr.h + 4); cx.restore();
      return;
    }
    if (p.rollT > 0) {
      const fr = this.spr.walk[1];
      cx.save(); cx.translate(x, y - 10); cx.rotate(this.rollAngle()); cx.drawImage((p.face < 0 ? flipped(fr) : fr).c, -(fr.w >> 1), -(fr.h >> 1)); cx.restore();
      return;
    }
    const moving = Math.hypot(p.vx, p.vy) > 8;
    const fi = Math.floor(this.t * 9) % 4;
    let fr, bob = 0;
    if (p.shootT > 0) fr = this.spr.shoot[p.ammo % 2];
    else if (moving) { fr = this.spr.walk[fi]; bob = SP.COWBOY.walkBob[fi]; }
    else fr = this.spr.idle[Math.floor(this.t * 2) % 2];
    const blink = p.inv > 0 && p.rollT <= 0 && !this.abUntouchable() && ((this.t * 20) | 0) % 2 === 0;
    if (p.hurtT > 0) fr = silhouette(fr, C.white);
    else if (p.poison && p.poison.length && ((this.t * 6) | 0) % 2) fr = silhouette(fr, '#8fbf58');
    if (p.grabT > 0) { cx.save(); cx.translate(x, y - 10); cx.rotate(this.t * 14); cx.drawImage((p.face < 0 ? flipped(fr) : fr).c, -(fr.w >> 1), -(fr.h >> 1)); cx.restore(); }
    else if (!blink) drawSprite(cx, fr, x, y + bob, { flip: p.face < 0 });
    if (p.slowMul < 1) for (let k = 0; k < 3; k++) { const hx = x - 5 + k * 5, hy = y - 1; R(cx, hx, hy - 3, 1, 3, '#8fa070'); R(cx, hx - 1, hy - 4, 3, 1, '#8fa070'); }
    if (p.blurT > 0) for (let k = 0; k < 5; k++) { const a = this.t * 7 + k * 1.26; R(cx, x + Math.cos(a) * 7, y - 29 + Math.sin(a) * 2, 1, 1, '#b08ad0'); }
    if (p.poison && p.poison.length) drawText(cx, 'x' + p.poison.length, x + 8, y - 30, { font: 'small', color: '#8fbf58', outline: C.ink });
    if (p.shootT > 0.05) {
      const mx = x + p.face * 12, my = y - 13;
      glow(cx, this.st, mx, my, 10, '#fff27a', 0.9);
      R(cx, mx - 2, my, 5, 1, C.bullet); R(cx, mx, my - 2, 1, 5, C.bullet); R(cx, mx, my, 1, 1, C.white); R(cx, mx + p.face * 3, my, 2, 1, C.bullet);
    }
    if (p.reloadT > 0) {
      const k = 1 - p.reloadT / this.S.reload;
      for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28 + this.t * 8; R(cx, x + Math.cos(a) * 4, y - 30 + Math.sin(a) * 4, 1, 1, i / 6 < k ? C.gold : C.empty); }
    }
  },

  drawEnemy(cx, e, camX, camY, air = false) {
    if (e.ai === 'flyer' && !air) { // ground shadow only; the bird is drawn in the air pass
      const x = Math.round(e.x - camX), y = Math.round(e.y - camY);
      const s = Math.max(3, 8 - e.alt * 0.2);
      cx.globalAlpha = 0.3; R(cx, x - s, y - 1, s * 2, 2, this.col.shadow); cx.globalAlpha = 1;
      return;
    }
    if (e.boss && e.st === 'away') return;
    if (e.hidden) return;
    const C = this.col, v2 = !!e.def.v2;
    const shooting = !v2 && (e.st === 'aim' || e.st === 'burst' || e.st === 'ring' || e.st === 'cast' || e.st === 'slam' || e.st === 'quick') && e.shootFrames;
    const frames = v2 ? e.fr : shooting ? e.shootFrames : e.frames;
    const fps = e.def.fps || 6;
    const fi = Math.floor(e.ph * fps * (e.st === 'charge' ? 3 : 1)), fr = frames[fi % frames.length];
    const x = Math.round(e.x - camX), y = Math.round(e.y - camY - (e.alt || 0));
    const mg = e.boss && fr ? (fr.w >> 1) + 10 : 40;
    if (x < -mg || x > this.w + mg || y < -10 || y > this.h + 40 + (e.boss && fr ? fr.h : 0)) return;
    if (!fr) return;
    if (e.boss && e.hw) { cx.globalAlpha = 0.3; ellipse(cx, x, y - 1, Math.round(fr.w * 0.36), 3, C.shadow); cx.globalAlpha = 1; }
    else if (e.ai !== 'flyer') { const sw = Math.max(6, (fr.w * 0.55) | 0); cx.globalAlpha = 0.3; R(cx, x - (sw >> 1), y - 1, sw, 2, C.shadow); cx.globalAlpha = 1; }
    if (e.boss && e.morph) { this.drawMorph(cx, e, fi, x, y); return; }
    if (e.spawnT < 0.2 && ((e.spawnT * 30) | 0) % 2) return;
    if (e.elite || e.type === 'golden') glow(cx, this.st, x, y - e.hy, 14 + (e.elite ? 4 : 0), '#ffd23a', 0.45 + Math.sin(this.t * 6 + e.ph) * 0.15);
    let spr = fr, over = null;
    const tele = (v2 ? e.tele : (e.st === 'wind' || e.st === 'aim' || e.st === 'crouch' || e.st === 'rear' || e.st === 'quick')) && ((this.t * 14) | 0) % 2 === 0;
    if (e.flash > 0) { if (e.boss) over = silhouette(fr, '#ffffff'); else spr = silhouette(fr, '#ffffff'); } // bosses: a light white wash, not a blank shape
    else if (tele) spr = silhouette(fr, C.warn);
    if (v2 && e.boss && e.type === 'ironhorse' && e.st === 'charge') { const j = ((this.t * 30) | 0) % 2; drawSprite(cx, spr, x, y + j, { flip: e.face < 0 }); }
    else if (v2 && e.type === 'gator' && e.st === 'roll') { cx.save(); cx.translate(x, y - fr.h / 2); cx.rotate(e.ph * 2); const s2 = e.face < 0 ? flipped(spr) : spr; cx.drawImage(s2.c, -(s2.w >> 1), -(s2.h >> 1)); cx.restore(); }
    else drawSprite(cx, spr, x, y, { flip: e.face < 0 });
    if (over) { cx.globalAlpha = 0.45; drawSprite(cx, over, x, y, { flip: e.face < 0 }); cx.globalAlpha = 1; }
    if (v2) {
      if (e.boss) this.drawBossFlash(cx, e);
      if (!e.boss && (this.o.bars || e.elite || e.def.tier === 'slow') && e.hp < e.maxHp) { const bw = e.elite ? 18 : 12, by = e.ai === 'flyer' ? y + 3 : y + 2; R(cx, x - bw / 2 - 1, by - 1, bw + 2, 4, C.ink); R(cx, x - bw / 2, by, Math.max(1, bw * e.hp / e.maxHp), 2, e.elite ? C.gold : C.hp); }
      return;
    }
    // telegraph glint
    if (e.st === 'rear') drawText(cx, '!', x, y - fr.h - 9, { align: 'c', color: '#8fbf58', outline: C.ink });
    if (e.st === 'aim') {
      const k = e.wt / (e.def.windup || 0.5);
      if (((this.t * 10) | 0) % 2 === 0 || k < 0.35) drawText(cx, e.fan ? '!!' : '!', x, y - fr.h - 9, { align: 'c', color: C.warn, outline: C.ink });
      if (e.ai === 'gunner') { const gx = x + e.face * 10, gy = y - 12; R(cx, gx - 1, gy, 3, 1, C.white); R(cx, gx, gy - 1, 1, 3, C.white); }
      else { drawSprite(cx, this.spr.dyn, x + e.face * 3, y - fr.h + 2); }
    }
    if (e.ropedUntil > this.t) { const my = y - Math.round(fr.h * 0.45); ring(cx, x, my, e.rad + 2, C.ink, 1, 0.45); ring(cx, x, my - 1, e.rad + 1, C.rope, 1, 0.45); } // tied up
    if (e.stun > 0) for (let k = 0; k < 3; k++) { const a = this.t * 6 + k * 2.1, sx = x + Math.cos(a) * 7, sy = y - fr.h - 3 + Math.sin(a) * 2; R(cx, sx - 1, sy - 1, 3, 3, C.ink); R(cx, sx, sy, 1, 1, C.gold); R(cx, sx - 1, sy, 3, 1, C.gold); R(cx, sx, sy - 1, 1, 3, C.gold); }
    // HP bars: tanky things only
    if (!e.boss && e.hp < e.maxHp && (e.elite || e.type === 'snake' || e.type === 'golden' || e.type === 'dan')) {
      const bw = e.elite ? 18 : 12, by = e.ai === 'flyer' ? y + 3 : y + 2;
      R(cx, x - bw / 2 - 1, by - 1, bw + 2, 4, C.ink);
      R(cx, x - bw / 2, by, Math.max(1, bw * e.hp / e.maxHp), 2, e.elite || e.type === 'golden' ? C.gold : C.hp);
    }
    if (e.boss && e.type === 'ironhorse' && (e.st === 'charge' || e.st === 'warn')) {
      if (((this.t * 12) | 0) % 2) drawSprite(cx, this.spr.steam, x + e.side * 18, y - fr.h + 1);
      if (e.st === 'warn') glow(cx, this.st, x + e.side * 25, y - 27, 14, '#fff27a', 0.8);
    }
  },

  /** Loot on the ground: rarity light beam, bobbing icon, sparkles. */
  drawDrop(cx, d, camX, camY) {
    const x = Math.round(d.x - camX), y = Math.round(d.y - camY), it = d.it, C = this.col;
    if (x < -30 || x > this.w + 30 || y < -80 || y > this.h + 30) return;
    const col = this.st.rarity[it.rarity], rr = it.rarity + (it.uniq ? 1 : 0);
    const bh = 26 + rr * 12, bw = rr >= 3 ? 5 : 3, pulse = 0.25 + Math.sin(this.t * 5 + d.x) * 0.08;
    glow(cx, this.st, x, y - 2, 10 + rr * 3, col, 0.55 + pulse);
    cx.globalAlpha = pulse; R(cx, x - (bw >> 1), y - bh, bw, bh, col);
    cx.globalAlpha = pulse * 0.6; R(cx, x - (bw >> 1) - 2, y - bh * 0.7, bw + 4, bh * 0.7, col);
    cx.globalAlpha = 0.35; ellipse(cx, x, y, 8, 3, C.shadow); cx.globalAlpha = 1;
    const bob = Math.round(Math.sin(this.t * 4 + d.x) * 1.5);
    drawSprite(cx, d.spr, x, y - Math.round(d.h) + bob);
    if (((this.t * 3 + d.x) | 0) % 5 === 0) { R(cx, x + 5, y - 17 + bob, 1, 3, C.white); R(cx, x + 4, y - 16 + bob, 3, 1, C.white); }
  },
  drawStar(cx, x, y) {
    const C = this.col;
    R(cx, x - 1, y - 3, 3, 7, C.gold); R(cx, x - 3, y - 1, 7, 3, C.gold); R(cx, x, y - 4, 1, 9, C.gold); R(cx, x - 4, y, 9, 1, C.gold); R(cx, x, y, 1, 1, C.white);
    R(cx, x + 3, y - 6, 1, 1, C.white); R(cx, x + 5, y - 9, 1, 1, C.gold);
  },
  drawVenom(cx, camX, camY) {
    const V = this.venom;
    for (let i = 0; i < V.n; i++) {
      const v = V.items[i], k = Math.min(1, v.life / 0.6);
      cx.globalAlpha = 0.5 * k; ellipse(cx, Math.round(v.x - camX), Math.round(v.y - camY), 4, 2, '#5a8a2a');
      cx.globalAlpha = 0.7 * k; R(cx, Math.round(v.x - camX) - 1, Math.round(v.y - camY), 2, 1, '#8fbf58');
    }
    cx.globalAlpha = 1;
  },
  /** "Picked up" toast under the HUD, coloured by rarity. */
  drawLootMsg(cx) {
    const m = this.lootMsg; if (!m) return;
    const C = this.col, it = m.it, col = this.st.rarity[it.rarity];
    const a = m.t < 1.8 ? 1 : 1 - (m.t - 1.8) / 0.4;
    const y = this.h - this.safe.b - 44 + (m.t < 0.15 ? (0.15 - m.t) * 60 : 0); // bottom-centre, clear of the stage banners
    cx.globalAlpha = Math.max(0, a);
    const name = SP_NAME(it), tag = (it.uniq ? 'UNIQUE ' : '') + ['COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY', 'MYTHIC'][it.rarity];
    const tw = Math.max(textWidth(name), textWidth(tag, 'small')) + 36;
    R(cx, this.w / 2 - tw / 2, y - 3, tw, 22, C.ink); R(cx, this.w / 2 - tw / 2, y - 3, tw, 1, col); R(cx, this.w / 2 - tw / 2, y + 18, tw, 1, col);
    drawText(cx, name, this.w / 2 + 9, y, { align: 'c', color: col, outline: C.ink });
    drawText(cx, tag, this.w / 2 + 9, y + 10, { align: 'c', font: 'small', color: C.txt, outline: C.ink });
    if (!m.spr) m.spr = this.itemSprite(it);
    cx.drawImage(m.spr.c, Math.round(this.w / 2 - tw / 2 + 2), Math.round(y - 2));
    cx.globalAlpha = 1;
  },

  drawPickup(cx, k, camX, camY) {
    const x = k.x - camX, y = k.y - camY + Math.round(Math.sin(k.t * 7 + k.x) * 1);
    if (x < -8 || x > this.w + 8 || y < -8 || y > this.h + 8) return;
    const left = PICKUP_LIFE - k.t; // about to fade: blink, faster at the end
    if (!k.pull && left < 3 && ((k.t * (left < 1 ? 16 : 8)) | 0) % 2) return;
    const arr = k.kind === 'coin' ? this.spr.coin : this.spr.gem;
    const f = arr[Math.floor(k.t * 10 + k.x) % arr.length];
    cx.globalAlpha = 0.25; R(cx, x - 2, y + 4, 5, 1, this.col.shadow); cx.globalAlpha = 1;
    drawSprite(cx, f, x, y, { anchor: 'c' });
    if (k.kind === 'coin' && ((k.t * 6 + k.x) | 0) % 9 === 0) { R(cx, x + 2, y - 4, 1, 1, this.col.white); R(cx, x + 1, y - 4, 3, 1, this.col.white); R(cx, x + 2, y - 5, 1, 3, this.col.white); }
  },

  /** Ground telegraphs: dive targets, slam rings, grave spots. */
  drawMarks(cx, camX, camY) {
    const C = this.col;
    for (let i = 0; i < this.marks.n; i++) {
      const m = this.marks.items[i], x = Math.round(m.x - camX), y = Math.round(m.y - camY), k = 1 - m.life / m.max;
      if (m.kind === 'x') {
        const s = m.r, blink = ((this.t * 12) | 0) % 2;
        for (let d = -s; d <= s; d++) { R(cx, x + d, y + (d >> 1), 1, 1, blink ? C.warn : C.ink); R(cx, x + d, y - (d >> 1), 1, 1, blink ? C.warn : C.ink); }
      } else if (m.kind === 'ring') {
        cx.globalAlpha = 0.18 + k * 0.25; ellipse(cx, x, y, m.r, Math.round(m.r * 0.6), C.warn); cx.globalAlpha = 1;
        ring(cx, x, y, m.r, C.warn, 2, 0.6);
        ring(cx, x, y, Math.max(1, m.r * k), C.white, 3, 0.6);
      } else if (m.kind === 'grave') {
        cx.globalAlpha = 0.5; ellipse(cx, x, y, 7, 3, C.dustDk); cx.globalAlpha = 1;
        const h = Math.round(k * 9);
        R(cx, x - 1, y - h, 2, h, C.dim); R(cx, x - 3, y - h + 2, 6, 1, C.dim);
        if (((this.t * 10) | 0) % 2) R(cx, x - 5 + ((this.t * 37) % 10 | 0), y - 1, 1, 1, C.purple);
      }
    }
  },

  /** Dynamite: in flight (airborne pass) or lying on the ground (ground pass). */
  drawHazards(cx, camX, camY, air) {
    for (let i = 0; i < this.hazards.n; i++) {
      const z = this.hazards.items[i];
      const flying = z.t < z.flight;
      if (flying !== air) continue;
      let x = z.x, y = z.y;
      if (flying) {
        const k = z.t / z.flight;
        x = z.sx + (z.x - z.sx) * k; y = z.sy + (z.y - z.sy) * k - Math.sin(k * Math.PI) * 26;
      }
      x = Math.round(x - camX); y = Math.round(y - camY);
      if (x < -20 || x > this.w + 20 || y < -30 || y > this.h + 20) continue;
      if (z.kind === 'star') { this.drawStar(cx, x, y - 4); continue; }
      if (z.kind === 'foe') { this.drawFoeHazard(cx, z, x, y, flying); continue; }
      if (z.kind === 'hand') continue; // the grave mark is the telegraph
      if (z.kind === 'glob') { R(cx, x - 2, y - 2, 5, 4, this.col.ink); R(cx, x - 1, y - 1, 3, 2, '#8fbf58'); R(cx, x - 1, y - 1, 1, 1, '#d8f0a8'); continue; }
      if (z.kind === 'coal') { R(cx, x - 2, y - 2, 5, 5, this.col.ink); R(cx, x - 1, y - 1, 3, 3, '#3a2a2a'); if (((this.t * 16) | 0) % 2) R(cx, x, y, 1, 1, this.col.fire); continue; }
      if (z.kind === 'coffin') { R(cx, x - 4, y - 7, 9, 13, this.col.ink); R(cx, x - 3, y - 6, 7, 11, '#6b4a2b'); R(cx, x - 1, y - 4, 3, 1, '#c8a878'); R(cx, x, y - 5, 1, 4, '#c8a878'); continue; }
      if (z.kind === 'bone') { // falls straight down onto its shadow
        if (!flying) continue;
        const k = z.t / z.flight, bx = Math.round(z.x - camX), by = Math.round(z.y - camY - (1 - k) * 80);
        R(cx, bx - 4, by - 2, 9, 4, this.col.ink); R(cx, bx - 3, by - 1, 7, 2, '#f0e8d8'); R(cx, bx - 4, by - 2, 2, 2, '#f0e8d8'); R(cx, bx + 3, by, 2, 2, '#f0e8d8');
        continue;
      }
      if (z.kind === 'dynbig') { drawSprite(cx, this.spr.dyn, x - 3, y); drawSprite(cx, this.spr.dyn, x + 3, y); drawSprite(cx, this.spr.dyn, x, y - 2); }
      else drawSprite(cx, this.spr.dyn, x, y);
      if (!flying && ((this.t * 20) | 0) % 2) { R(cx, x + 1, y - 7, 1, 1, this.col.white); R(cx, x + 2, y - 8, 1, 1, this.col.gold); }
    }
  },
  /** Blast radius of enemy dynamite, blinking faster as the fuse runs out. */
  drawHazardRings(cx, camX, camY) {
    const C = this.col;
    for (let i = 0; i < this.hazards.n; i++) {
      const z = this.hazards.items[i];
      if (z.owner !== 'e' || z.noRing) continue;
      const left = z.flight + z.fuse - z.t, x = Math.round(z.x - camX), y = Math.round(z.y - camY);
      if (z.kind === 'bone') { const k = Math.min(1, z.t / z.flight), rx = Math.max(1, Math.round(z.r * k)); cx.globalAlpha = 0.25 + k * 0.35; ellipse(cx, x, y, rx, Math.max(1, Math.round(rx * 0.5)), C.shadow); cx.globalAlpha = 1; continue; }
      const rate = left < 0.4 ? 24 : left < 0.9 ? 12 : 6;
      cx.globalAlpha = 0.12 + (1 - left / (z.flight + z.fuse)) * 0.2; ellipse(cx, x, y, z.r, Math.round(z.r * 0.6), C.warn); cx.globalAlpha = 1;
      if (((this.t * rate) | 0) % 2) ring(cx, x, y, z.r, C.warn, 2, 0.6);
    }
  },
  /** Enemy puddles: snake venom (green), coal fire (orange). Fade out at the end. */
  drawZones(cx, camX, camY) {
    for (let i = 0; i < this.zones.n; i++) {
      const z = this.zones.items[i], x = Math.round(z.x - camX), y = Math.round(z.y - camY);
      const a = Math.min(1, z.life / 0.4);
      if (z.kind === 'pit') { cx.globalAlpha = a; ellipse(cx, x, y, z.r, Math.round(z.r * 0.6), '#1a1210'); ellipse(cx, x, y + 1, z.r - 2, Math.round(z.r * 0.6) - 2, '#0a0608'); R(cx, x - z.r, y - 1, 2, 2, '#5e4634'); R(cx, x + z.r - 2, y - 1, 2, 2, '#5e4634'); cx.globalAlpha = 1; continue; }
      const fire = z.kind === 'fire';
      cx.globalAlpha = 0.55 * a; ellipse(cx, x, y, z.r, Math.round(z.r * 0.6), fire ? '#c8401a' : '#4f8a2a');
      cx.globalAlpha = 0.6 * a; ellipse(cx, x, y, Math.round(z.r * 0.6), Math.round(z.r * 0.35), fire ? '#ffb347' : '#8fbf58');
      cx.globalAlpha = 1;
    }
  },
  /** Golden Bandit marker: a bouncing gold arrow over him, or an edge arrow pointing to him when he's off-screen. */
  drawGoldenMarker(cx, camX, camY) {
    let g = null;
    for (let i = 0; i < this.enemies.n; i++) { const e = this.enemies.items[i]; if (e.type === 'golden' && e.hp > 0) { g = e; break; } }
    if (!g) return;
    const C = this.col, W = this.w, H = this.h, x = g.x - camX, y = g.y - camY - (g.hy || 8) * 2;
    const tri = (px, py, a, s, c) => { cx.fillStyle = c; cx.beginPath(); cx.moveTo(px + Math.cos(a) * s, py + Math.sin(a) * s); cx.lineTo(px + Math.cos(a + 2.4) * s, py + Math.sin(a + 2.4) * s); cx.lineTo(px + Math.cos(a - 2.4) * s, py + Math.sin(a - 2.4) * s); cx.closePath(); cx.fill(); };
    const pulse = Math.sin(this.t * 8);
    const m = 14, top = 24, inside = x > m && x < W - m && y > top && y < H - m;
    if (inside) { // bouncing arrow over his head
      const by = Math.round(y - 12 + pulse * 2);
      tri(x, by, Math.PI / 2, 6, C.ink); tri(x, by - 1, Math.PI / 2, 4, C.gold);
      return;
    }
    const px = this.p.x - camX, py = this.p.y - camY - 10, a = Math.atan2(y - py, x - px);
    const M = 22, ex = Math.max(M, Math.min(W - M, x)), ey = Math.max(top + 10, Math.min(H - M, y));
    glow(cx, this.st, ex, ey, 14, '#ffd23a', 0.55 + pulse * 0.2);
    disc(cx, ex, ey, 6, C.ink); disc(cx, ex, ey, 5, C.gold); R(cx, ex - 1, ey - 3, 2, 6, C.ink); R(cx, ex - 2, ey - 2, 4, 1, C.ink); R(cx, ex - 2, ey + 1, 4, 1, C.ink); // a gold coin "$"
    const ax = ex + Math.cos(a) * 11, ay = ey + Math.sin(a) * 11, s = 6 + (pulse > 0 ? 1 : 0);
    tri(ax, ay, a, s, C.ink); tri(ax, ay, a, s - 2, C.gold);
  },
  /** Black Bart's quickdraw: a red line from his gun through where you stood. */
  drawQuickLine(cx, camX, camY) {
    const e = this.boss;
    if (!e || e.def.v2 || e.type !== 'bart' || e.st !== 'quick' || e.hp <= 0) return;
    const k = 1 - e.n / e.def.quick.windup;
    if (k < 0.75 && ((this.t * 14) | 0) % 2) return;
    const x0 = e.x + e.face * 14 - camX, y0 = e.y - 18 - camY, ca = Math.cos(e.ang2), sa = Math.sin(e.ang2);
    cx.globalAlpha = 0.5 + k * 0.5;
    for (let d = 6; d < 600; d += 2) R(cx, x0 + ca * d, y0 + sa * d, k > 0.75 ? 2 : 1, k > 0.75 ? 2 : 1, this.col.hp);
    cx.globalAlpha = 1;
  },
  /** Iron Horse lane telegraph. */
  drawLaneWarn(cx, camX, camY) {
    const e = this.boss;
    if (!e || e.def.v2 || e.type !== 'ironhorse' || e.st !== 'warn' || e.hp <= 0) return;
    const C = this.col, y0 = Math.round(e.ty - 16 - camY), h = 26;
    const k = 1 - e.wt / e.def.charge.windup;
    cx.globalAlpha = 0.12 + k * 0.18; R(cx, 0, y0, this.w, h, C.warn); cx.globalAlpha = 1;
    if (((this.t * (k > 0.7 ? 16 : 8)) | 0) % 2) { R(cx, 0, y0, this.w, 1, C.warn); R(cx, 0, y0 + h - 1, this.w, 1, C.warn); }
    // chevrons pointing the way it will run
    const dir = e.side, off = ((this.t * 60) | 0) % 24;
    for (let x = (dir > 0 ? off : 24 - off) - 24; x < this.w + 24; x += 24) {
      const cxp = x, cy = y0 + (h >> 1);
      for (let d = 0; d < 4; d++) { R(cx, cxp + d * dir, cy - 3 + d, 1, 1, C.warn); R(cx, cxp + d * dir, cy + 3 - d, 1, 1, C.warn); }
    }
  },

  drawEBullets(cx, camX, camY) {
    const C = this.col;
    for (let i = 0; i < this.ebullets.n; i++) {
      const q = this.ebullets.items[i], x = Math.round(q.x - camX), y = Math.round(q.y - camY);
      if (x < -6 || x > this.w + 6 || y < -6 || y > this.h + 6) continue;
      if (q.look && BULLET_LOOKS[q.look]) { BULLET_LOOKS[q.look](cx, x, y, q, C, this.t); continue; }
      if (q.big) { disc(cx, x, y, 3, C.ink); disc(cx, x, y, 2, C.ebullet); R(cx, x - 1, y - 1, 1, 1, C.ebulletHi); }
      else { R(cx, x - 2, y - 1, 4, 3, C.ink); R(cx, x - 1, y - 2, 2, 5, C.ink); R(cx, x - 1, y - 1, 2, 3, C.ebullet); R(cx, x - 1, y - 1, 1, 1, C.ebulletHi); }
    }
  },

  drawHUD(cx) {
    const C = this.col, p = this.p, b = this.b, W = this.w, s = this.safe, ink = C.ink;
    const L = s.l, T = s.t;
    const bar = (x, y, w, h, frac, c) => { R(cx, x - 1, y - 1, w + 2, h + 2, ink); R(cx, x, y, w, h, C.barBg); R(cx, x, y, Math.round(w * Math.max(0, Math.min(1, frac))), h, c); R(cx, x, y, Math.round(w * Math.max(0, Math.min(1, frac))), 1, C.white); };
    drawSprite(cx, this.spr.heart, L + 4, T + 9, { anchor: 'c' });
    bar(L + 12, T + 5, 64, 6, b.hp / this.S.maxHp, C.hp);
    drawText(cx, `${Math.ceil(b.hp)}/${this.S.maxHp}`, L + 80, T + 5, { font: 'small', color: C.txt, outline: ink });
    bar(L + 12, T + 14, 64, 3, b.xp / b.xpNext, C.xp);
    drawText(cx, 'LV ' + b.level, L + 80, T + 13, { font: 'small', color: C.xp, outline: ink });
    // perk slots: icon + level (evolutions in gold)
    for (let i = 0; i < b.perks.length; i++) {
      const o = b.perks[i], spr = perkHudIcon(this.st, o.id), x = L + 4 + i * 15, y = T + 21;
      cx.drawImage(spr.c, x, y);
      drawText(cx, String(o.lv), x + spr.w - 2, y + spr.h - 5, { font: 'small', color: o.lv >= 5 ? C.gold : C.txt, outline: ink });
    }
    // centre: bounty / stage + timer or boss bar
    const mw = false;
    const wv = this.waves, wn = wv ? Math.min(this.wave + 1, wv.length) : 0;
    drawText(cx, this.o.hudLabel || (wv ? `STOP ${this.B} · WAVE ${wn}/${wv.length}` : `STOP ${this.B} · LV ${this.lvl}`), W / 2, T + 2, { align: 'c', font: 'small', color: C.dim, outline: ink });
    if (this.isBoss && this.boss) {
      const e = this.boss, bw = Math.min(170, W - 200), bx = Math.round(W / 2 - bw / 2);
      drawText(cx, e.def.name, W / 2, T + 9, { align: 'c', font: 'small', color: C.txt, outline: ink });
      R(cx, bx - 2, T + 16, bw + 4, 7, ink); R(cx, bx - 1, T + 17, bw + 2, 5, C.bossBg);
      const k = Math.max(0, e.hp / e.maxHp);
      R(cx, bx, T + 18, Math.round(bw * k), 3, C.boss); R(cx, bx, T + 18, Math.round(bw * k), 1, C.white);
      if (e.def.v2) { R(cx, bx + Math.round(bw * 0.66), T + 17, 1, 5, ink); R(cx, bx + Math.round(bw * 0.33), T + 17, 1, 5, ink); drawText(cx, 'PHASE ' + e.phase, bx + bw + 6, T + 16, { font: 'small', color: C.warn, outline: ink }); }
      else R(cx, bx + (bw >> 1), T + 17, 1, 5, ink); // half-HP rage marker
    } else if (this.o.lab) {
      drawText(cx, this.o.labTimer ? this.o.labTimer() : 'TEST', W / 2, T + 9, { align: 'c', color: C.txt, outline: ink });
    } else {
      if (wv && this.wave < wv.length) { // wave counter: how many of this wave are left; the bar empties as you kill
        const fight = this.waveSt === 'fight', need = wv[this.wave].kills, left = fight ? Math.max(0, this.waveLeft) : 0, bw = 60, bx = Math.round(W / 2 - bw / 2), y = T + 20;
        if (this.waveFx > 0) this.waveFx = Math.max(0, this.waveFx - 1 / 40);
        const flash = this.waveFx > 0 && ((this.t * 10) | 0) % 2;
        drawText(cx, fight ? `${left} LEFT` : 'WAVE CLEAR!', W / 2, T + 9, { align: 'c', color: flash || !fight ? C.gold : C.txt, outline: ink });
        R(cx, bx - 1, y - 1, bw + 2, 5, ink); R(cx, bx, y, bw, 3, C.barBg);
        R(cx, bx, y, Math.round(bw * left / need), 3, flash ? C.white : C.warn);
      } else if (!wv) {
        const sec = Math.max(0, Math.ceil(this.timeLeft));
        const low = sec <= 5 && this.phase === 'play';
        drawText(cx, `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`, W / 2, T + 9, { align: 'c', color: low && ((this.t * 4) | 0) % 2 ? C.gold : C.txt, outline: ink });
      }
    }
    if (mw) drawText(cx, 'MOST WANTED', W / 2, T + (this.isBoss ? 27 : 19), { align: 'c', font: 'small', color: C.warn, outline: ink });
    const rx = W - s.r - 20;
    const gs = String(b.gold);
    drawText(cx, gs, rx - 2, T + 3, { align: 'r', color: C.gold, outline: ink });
    drawSprite(cx, this.spr.coin[0], rx - 8 - textWidth(gs), T + 6, { anchor: 'c' });
    const ks = String(b.kills);
    drawText(cx, ks, rx - 2, T + 13, { align: 'r', font: 'small', color: C.txt, outline: ink });
    cx.drawImage(this.spr.skull.c, rx - 4 - textWidth(ks, 'small') - this.spr.skull.w, T + 13);
    const pb = this.layout.pause;
    R(cx, pb.x, pb.y, pb.w, pb.h, ink); R(cx, pb.x + 1, pb.y + 1, pb.w - 2, pb.h - 2, C.barBg);
    R(cx, pb.x + 4, pb.y + 3, 2, pb.h - 6, C.txt); R(cx, pb.x + pb.w - 6, pb.y + 3, 2, pb.h - 6, C.txt);
    // ammo pips (cylinder grows with perks)
    const H = this.h, n = this.S.cylinder, step = n > 12 ? 4 : 5, bx = Math.round(W / 2 - n * step / 2);
    for (let i = 0; i < n; i++) {
      const full = i < p.ammo && p.reloadT <= 0;
      R(cx, bx + i * step, H - s.b - 12, 3, 8, ink);
      R(cx, bx + i * step + 1, H - s.b - 11, 1, 6, full ? C.gold : C.empty);
      if (full) R(cx, bx + i * step + 1, H - s.b - 11, 1, 1, C.white);
    }
    if (p.reloadT > 0) {
      drawText(cx, 'RELOAD', W / 2, H - s.b - 21, { align: 'c', font: 'small', color: C.txt, outline: ink });
      R(cx, bx, H - s.b - 3, Math.round((n * step - 2) * (1 - p.reloadT / this.S.reload)), 1, C.txt);
    }
  },

  drawControls(cx) {
    const C = this.col, L = this.layout, inp = this.input;
    if (!inp || this.o.lab) return;
    const touchUI = touchScreen() || inp.joy.active;
    if (touchUI) {
      const j = inp.joy;
      const show = j.active || this.settings.joyMode === 'fixed';
      if (show) {
        const bx = j.active ? j.bx : L.fixedBase.x, by = j.active ? j.by : L.fixedBase.y;
        drawJoystick(cx, bx, by, j.active ? j.kx : bx, j.active ? j.ky : by, L.joyR, C.ink, C.txt);
      }
    }
    const d = L.dash, p = this.p;
    blit(cx, stamp(`db${d.r}${C.ink}${C.btn}`, d.r + 1, (c, o) => { c.globalAlpha = 0.9; disc(c, o, o, d.r + 1, C.ink); disc(c, o, o, d.r, C.btn); }), d.x, d.y);
    const cd = Math.max(0, p.rollCd) / this.S.dashCd;
    if (cd > 0) { cx.globalAlpha = 0.6; cx.fillStyle = C.ink; const top = Math.round(d.y + d.r - cd * d.r * 2); for (let yy = top; yy <= d.y + d.r; yy++) { const dy = yy - d.y; const hw = Math.floor(Math.sqrt(Math.max(0, d.r * d.r - dy * dy))); cx.fillRect(d.x - hw, yy, hw * 2 + 1, 1); } cx.globalAlpha = 1; }
    cx.globalAlpha = cd > 0 ? 0.5 : 1; cx.drawImage(this.spr.boot.c, d.x - (this.spr.boot.w >> 1), d.y - (this.spr.boot.h >> 1)); cx.globalAlpha = 1;
    if (cd <= 0 && p.rollCd > -0.15) blit(cx, stamp(`dr${d.r}${C.gold}`, d.r + 3, (c, o) => ring(c, o, o, d.r + 3, C.gold)), d.x, d.y);
    drawText(cx, 'DASH', d.x, d.y + d.r + 3, { align: 'c', font: 'small', color: C.txt, outline: C.ink });
    this.drawAbilityButton(cx);
  },

  drawBanner(cx) {
    const b = this.banner; if (!b) return;
    const C = this.col, W = this.w, k = b.t / b.dur;
    const inK = Math.min(1, b.t / 0.18), outK = k > 0.8 ? (1 - k) / 0.2 : 1;
    const y = Math.round((b.small ? this.h * 0.3 : b.boss ? this.h * 0.36 : this.h * 0.15) - (1 - inK) * 20);
    const scale = b.small ? 2 : 3;
    cx.globalAlpha = Math.max(0, outK);
    if (!b.small) {
      const bh = 7 * scale + 12 + (b.sub ? 10 : 0), edge = b.boss ? C.warn : C.gold;
      const slide = b.boss ? Math.round((1 - inK) * W) : 0;
      R(cx, -slide, y - 6, W, bh, C.ink); R(cx, -slide, y - 6, W, 1, edge); R(cx, slide, y - 6 + bh - 1, W, 1, edge);
      if (b.boss) { R(cx, -slide, y - 4, W, 1, edge); R(cx, slide, y - 6 + bh - 3, W, 1, edge); }
    }
    drawText(cx, b.text, W / 2, y, { align: 'c', color: b.boss ? C.warn : C.gold, outline: C.ink, scale });
    if (b.sub) drawText(cx, b.sub, W / 2, y + 7 * scale + 4, { align: 'c', font: 'small', color: C.txt, outline: C.ink });
    cx.globalAlpha = 1;
  },
};

