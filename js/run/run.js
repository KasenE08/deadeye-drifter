// The core run (Phase 2: one desert fight stage).
// Top-down arena, camera follow, auto-aim revolver with cylinder + reload,
// roll dash with i-frames, coyotes + rattlesnakes, XP gems, coins, HUD, juice.
// Objects are pooled; the frame loop allocates almost nothing.
import { ART } from '../data/art.js';
import * as SP from '../data/sprites.js';
import { PLAYER, DASH, REVOLVER, ENEMIES, STAGE1, xpToNext } from '../data/enemies.js';
import { buildSprite, drawSprite, silhouette, flipped } from '../engine/pixel.js';
import { glow, rng } from '../engine/fx.js';
import { drawText, textWidth } from '../engine/font.js';
import { sfx } from '../engine/audio.js';
import { groundTexture } from './world.js';

const R = (cx, x, y, w, h, c) => { cx.fillStyle = c; cx.fillRect(x | 0, y | 0, w | 0, h | 0); };
function disc(cx, x, y, r, c) { cx.fillStyle = c; for (let dy = -r; dy <= r; dy++) { const hw = Math.floor(Math.sqrt(r * r - dy * dy) + 0.3); cx.fillRect((x - hw) | 0, (y + dy) | 0, hw * 2 + 1, 1); } }
function ring(cx, x, y, r, c, step = 1) { cx.fillStyle = c; const n = Math.max(12, Math.round(r * 6.3 / step)); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; cx.fillRect(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r), 1, 1); } }

class Pool {
  constructor(cap, make) { this.items = Array.from({ length: cap }, make); this.n = 0; }
  spawn() { return this.n < this.items.length ? this.items[this.n++] : null; }
  kill(i) { const last = --this.n; const t = this.items[i]; this.items[i] = this.items[last]; this.items[last] = t; }
  clear() { this.n = 0; }
}

const SHAKE_MULT = { on: 1, reduced: 0.4, off: 0 };
const JOY_RADIUS = 44; // game px at size 100% (fixed stick, bottom corner)

export class Run {
  /**
   * @param {{settings:object, firstRun:boolean, onEnd:(summary)=>void, seed?:number}} o
   */
  constructor(o) {
    this.o = o;
    this.settings = o.settings;
    this.st = ART;
    this.r = rng(o.seed ?? (Date.now() & 0xffff));
    this.stage = STAGE1;
    this.W = STAGE1.world.w; this.H = STAGE1.world.h;
    this.w = 426; this.h = 197; this.safe = { l: 8, r: 8, t: 4, b: 6 };
    this.buildArt();
    this.buildWorld();

    this.p = {
      x: this.W / 2, y: this.H / 2, vx: 0, vy: 0, face: 1,
      hp: PLAYER.hp, maxHp: PLAYER.hp, inv: 0, hurtT: 0,
      rollT: 0, rollCd: 0, rdx: 1, rdy: 0,
      ammo: REVOLVER.cylinder, reloadT: 0, fireT: 0.4, shootT: 0, idleT: 0,
      level: 1, xp: 0, xpNext: xpToNext(1), dmgMult: 1,
      stepT: 0, moved: 0, deadT: 0,
    };
    this.cam = { x: this.p.x - this.w / 2, y: this.p.y - this.h / 2 };
    this.enemies = new Pool(80, () => ({ type: 'coyote', x: 0, y: 0, hp: 0, maxHp: 0, flash: 0, kx: 0, ky: 0, ph: 0, face: 1, def: null, spawnT: 0 }));
    this.bullets = new Pool(64, () => ({ x: 0, y: 0, vx: 0, vy: 0, life: 0, dmg: 0, crit: false }));
    this.pickups = new Pool(260, () => ({ kind: 'coin', x: 0, y: 0, vx: 0, vy: 0, t: 0, val: 1, pull: false }));
    this.parts = new Pool(420, () => ({ x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, c: '#fff', s: 1, g: 0 }));
    this.nums = new Pool(70, () => ({ x: 0, y: 0, v: 0, crit: false, life: 0, heal: false }));
    this.ghosts = new Pool(12, () => ({ x: 0, y: 0, life: 0, spr: null, flip: false, ang: 0 }));
    this.rl = [];

    this.t = 0; this.timeLeft = STAGE1.time; this.phase = 'intro'; this.phaseT = 0;
    this.spawnT = 0.6; this.packDone = false;
    this.kills = 0; this.gold = 0; this.dmgDealt = 0; this.shots = 0; this.dashes = 0; this.levelUps = 0;
    this.shake = 0; this.hitstop = 0; this.slow = 1; this.hurtFlash = 0;
    this.banner = { text: 'STAGE 1 · FIGHT', sub: 'SURVIVE 0:40', t: 0, dur: 2.0 };
    this.lvlFx = 0;
    this.hintT = o.firstRun ? 0 : -1;
    this.ended = false;
    this.input = null;
  }

  buildArt() {
    const st = this.st, B = (rows, key, o = {}) => buildSprite(rows, st, { key, ...o });
    this.spr = {
      idle: SP.COWBOY.idle.map((f, i) => B(f, 'cow-idle' + i)),
      walk: SP.COWBOY.walk.map((f, i) => B(f, 'cow-walk' + i)),
      shoot: SP.COWBOY.shoot.map((f, i) => B(f, 'cow-shoot' + i)),
      coyote: SP.COYOTE.walk.map((f, i) => B(f, 'coy-walk' + i, { outline: st.enemyOutline })),
      snake: SP.SNAKE.walk.map((f, i) => B(f, 'snake' + i, { outline: st.enemyOutline })),
      coin: SP.COIN.map((f, i) => B(f, 'coin' + i)),
      gem: SP.GEM.map((f, i) => B(f, 'gem' + i)),
      heart: B(SP.HEART, 'heart'),
      skull: B(SP.PROPS.skull, 'p-skull'),
      boot: B(SP.ICONS.boots, 'icon-boots'),
    };
    this.col = {
      ink: st.ink, shadow: st.gc('#000000'), txt: st.gc('#fff6e0'), dim: st.gc('#c8b8a0'),
      hp: st.gc('#e8403a'), xp: st.gc('#4ad0ff'), gold: st.gc('#ffd23a'), barBg: st.gc('#3a2a2a'),
      white: st.gc('#ffffff'), bullet: st.gc('#fff27a'), bulletTail: st.gc('#ffb347'), dust: st.gc('#e8d0a0'),
      dustDk: st.gc('#c9a265'), btn: st.gc('#6a4a3a'), empty: st.gc('#4a3a3a'), red: st.gc('#c0282a'), gemC: st.gc('#5fd4ff'),
    };
  }

  buildWorld() {
    this.tex = groundTexture(this.st, 'desert');
    const r = rng(7);
    this.props = [];
    const names = ['cactus', 'rock', 'skull', 'bones', 'rock', 'cactus', 'tumble'];
    for (let i = 0; i < 46; i++) {
      const x = 30 + r() * (this.W - 60), y = 40 + r() * (this.H - 60);
      if (Math.hypot(x - this.W / 2, y - this.H / 2) < 60) continue;
      const name = names[i % names.length];
      this.props.push({ kind: 'prop', x, y, spr: buildSprite(SP.PROPS[name], this.st, { key: 'p-' + name }) });
    }
    // border rocks
    const rock = buildSprite(SP.PROPS.rock, this.st, { key: 'p-rock' });
    for (let x = 0; x < this.W; x += 14) { this.props.push({ kind: 'prop', x: x + r() * 6, y: 10 + r() * 4, spr: rock }); this.props.push({ kind: 'prop', x: x + r() * 6, y: this.H - 2 + r() * 3, spr: rock }); }
    for (let y = 20; y < this.H; y += 12) { this.props.push({ kind: 'prop', x: 4 + r() * 4, y, spr: rock }); this.props.push({ kind: 'prop', x: this.W - 4 - r() * 4, y, spr: rock }); }
  }

  /** Called on resize: view size + safe insets in game px. */
  resize(w, h, safe) {
    this.w = w; this.h = h;
    this.safe = { l: Math.max(8, safe.l), r: Math.max(8, safe.r), t: Math.max(3, safe.t), b: Math.max(5, safe.b) };
    this.layout = this.computeLayout();
  }
  computeLayout() {
    const s = this.safe, w = this.w, h = this.h, lh = !!this.settings.leftHanded;
    const joyR = Math.round(JOY_RADIUS * (this.settings.joySize || 1));
    const dashX = lh ? s.l + 30 : w - s.r - 30, dashY = h - s.b - 30;
    const baseX = lh ? w - s.r - joyR - 12 : s.l + joyR + 12, baseY = h - s.b - joyR - 8;
    return { joyR, joyLeft: !lh, dash: { x: dashX, y: dashY, r: 15 }, pause: { x: w - s.r - 14, y: s.t + 2, w: 14, h: 14 }, fixedBase: { x: baseX, y: baseY } };
  }

  shakeBy(a) { this.shake = Math.max(this.shake, a * SHAKE_MULT[this.settings.shake || 'on']); }

  /* ------------------------------------------------------------- */
  update(dtRaw) {
    if (this.ended) return;
    const inp = this.input;
    if (this.hitstop > 0) { this.hitstop -= dtRaw; if (inp) inp.takeDash(); return; }
    const dt = dtRaw * this.slow;
    this.t += dt; this.phaseT += dt;
    const p = this.p;

    // ---- phase flow ----
    if (this.phase === 'intro' && this.phaseT > 0.9) { this.phase = 'play'; this.phaseT = 0; }
    if (this.phase === 'play') {
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) this.stageClear();
    }
    if (this.phase === 'clear' && this.phaseT > 2.6) return this.finish('clear');
    if (this.phase === 'dead') { this.slow = Math.min(1, 0.3 + this.phaseT * 0.4); if (this.phaseT > 1.8) return this.finish('dead'); }

    // ---- player ----
    const alive = this.phase !== 'dead';
    const ax = alive && inp ? inp.axis() : { x: 0, y: 0 };
    p.inv -= dt; p.hurtT -= dt; p.rollCd -= dt; p.shootT -= dt;
    if (alive && inp && inp.takeDash()) this.tryDash(ax);
    if (p.rollT > 0) {
      p.rollT -= dt;
      const sp = DASH.dist / DASH.dur;
      p.vx = p.rdx * sp; p.vy = p.rdy * sp;
      if (this.r() < 0.7) this.part(p.x + (this.r() - 0.5) * 8, p.y, -p.vx * 0.05, -8 - this.r() * 10, 0.35, this.col.dust, 1 + (this.r() < 0.3 ? 1 : 0));
      if ((this.t * 40 | 0) % 2 === 0) this.ghost();
    } else {
      const tx = ax.x * PLAYER.speed, ty = ax.y * PLAYER.speed;
      const k = Math.min(1, PLAYER.accel * dt);
      p.vx += (tx - p.vx) * k; p.vy += (ty - p.vy) * k;
    }
    p.x = Math.max(18, Math.min(this.W - 18, p.x + p.vx * dt));
    p.y = Math.max(28, Math.min(this.H - 10, p.y + p.vy * dt));
    const moving = Math.hypot(p.vx, p.vy) > 8;
    if (moving) {
      p.moved += dt;
      if (p.rollT <= 0 && Math.abs(p.vx) > 3 && p.shootT <= 0) p.face = p.vx > 0 ? 1 : -1;
      p.stepT -= dt;
      if (p.stepT <= 0 && p.rollT <= 0) { p.stepT = 0.18; this.part(p.x - p.face * 3, p.y, -p.vx * 0.1, -6, 0.4, this.col.dust, 1); }
    }

    // ---- gun ----
    if (alive && this.phase !== 'clear') this.updateGun(dt);

    // ---- bullets ----
    const E = this.enemies;
    for (let i = this.bullets.n - 1; i >= 0; i--) {
      const b = this.bullets.items[i];
      b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      let hit = false;
      for (let j = 0; j < E.n; j++) {
        const e = E.items[j];
        if (e.hp <= 0) continue;
        const dx = b.x - e.x, dy = b.y - (e.y - 5), rr = e.def.radius + 2;
        if (dx * dx + dy * dy < rr * rr) { this.hitEnemy(e, b); hit = true; break; }
      }
      if (hit || b.life <= 0 || b.x < 0 || b.y < 0 || b.x > this.W || b.y > this.H) this.bullets.kill(i);
    }

    // ---- enemies ----
    for (let i = E.n - 1; i >= 0; i--) {
      const e = E.items[i];
      if (e.hp <= 0) { E.kill(i); continue; }
      const d = e.def;
      e.flash -= dt; e.ph += dt; e.spawnT += dt;
      const dx = p.x - e.x, dy = p.y - e.y, dist = Math.hypot(dx, dy) || 1;
      let spd = d.speed * (this.phase === 'clear' ? -2 : 1);
      if (e.type === 'coyote') spd *= 0.85 + Math.sin(e.ph * 3 + i) * 0.25; // lope
      if (!alive) spd *= 0.3;
      let mx = dx / dist * spd, my = dy / dist * spd;
      // separation (cheap)
      for (let j = i - 1; j >= Math.max(0, i - 8); j--) {
        const o = E.items[j];
        const sx = e.x - o.x, sy = e.y - o.y, sd = sx * sx + sy * sy;
        if (sd < 144 && sd > 0.01) { const f = (144 - sd) / 144 * 40; const l = Math.sqrt(sd); mx += sx / l * f; my += sy / l * f; }
      }
      e.x += (mx + e.kx) * dt; e.y += (my + e.ky) * dt;
      const kd = Math.exp(-10 * dt); e.kx *= kd; e.ky *= kd;
      if (Math.abs(mx) > 2) e.face = mx > 0 ? 1 : -1;
      e.x = Math.max(8, Math.min(this.W - 8, e.x)); e.y = Math.max(16, Math.min(this.H - 4, e.y));
      // contact
      if (alive && this.phase === 'play' && dist < d.radius + PLAYER.radius && p.inv <= 0 && p.rollT <= 0) this.hurtPlayer(d.dmg, e);
    }

    // ---- spawner ----
    if (this.phase === 'play' || this.phase === 'intro') this.direct(dt);

    // ---- pickups ----
    const mag = this.phase === 'clear' ? 9999 : PLAYER.pickup;
    for (let i = this.pickups.n - 1; i >= 0; i--) {
      const k = this.pickups.items[i];
      k.t += dt;
      if (k.t < 0.35) { k.x += k.vx * dt; k.y += k.vy * dt; k.vx *= 0.9; k.vy *= 0.9; continue; }
      const dx = p.x - k.x, dy = p.y - 6 - k.y, d = Math.hypot(dx, dy) || 1;
      if (alive && (k.pull || d < mag)) {
        k.pull = true;
        const sp = 90 + k.t * 160;
        k.x += dx / d * sp * dt; k.y += dy / d * sp * dt;
      }
      if (alive && d < 7) { this.collect(k); this.pickups.kill(i); }
    }

    // ---- fx ----
    for (let i = this.parts.n - 1; i >= 0; i--) {
      const q = this.parts.items[i];
      q.life -= dt;
      if (q.life <= 0) { this.parts.kill(i); continue; }
      q.x += q.vx * dt; q.y += q.vy * dt; q.vy += q.g * dt;
      const f = Math.exp(-4 * dt); q.vx *= f; q.vy *= f;
    }
    for (let i = this.nums.n - 1; i >= 0; i--) { const n = this.nums.items[i]; n.life -= dt; if (n.life <= 0) this.nums.kill(i); }
    for (let i = this.ghosts.n - 1; i >= 0; i--) { const g = this.ghosts.items[i]; g.life -= dt; if (g.life <= 0) this.ghosts.kill(i); }
    this.shake = Math.max(0, this.shake - dt * 9);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2.5);
    this.lvlFx = Math.max(0, this.lvlFx - dt);
    if (this.banner) { this.banner.t += dtRaw; if (this.banner.t > this.banner.dur) this.banner = null; }
    if (this.hintT >= 0) { this.hintT += dt; if (this.p.moved > 1.6 || this.hintT > 9) this.hintFade = (this.hintFade || 0) + dt; }

    // ---- camera ----
    const tcx = p.x - this.w / 2 + p.vx * 0.25, tcy = p.y - 8 - this.h / 2 + p.vy * 0.2;
    const ck = Math.min(1, 8 * dt);
    this.cam.x += (tcx - this.cam.x) * ck; this.cam.y += (tcy - this.cam.y) * ck;
    this.cam.x = Math.max(-20, Math.min(this.W - this.w + 20, this.cam.x));
    this.cam.y = Math.max(-20, Math.min(this.H - this.h + 20, this.cam.y));
  }

  tryDash(ax) {
    const p = this.p;
    if (p.rollCd > 0 || p.rollT > 0) return;
    let dx = ax.x, dy = ax.y;
    const l = Math.hypot(dx, dy);
    if (l < 0.2) { dx = p.face; dy = 0; } else { dx /= l; dy /= l; }
    p.rdx = dx; p.rdy = dy; p.rollT = DASH.dur; p.rollCd = DASH.cooldown; p.inv = Math.max(p.inv, DASH.dur + DASH.iframesExtra);
    if (Math.abs(dx) > 0.2) p.face = dx > 0 ? 1 : -1;
    this.dashes++;
    sfx('dash');
    this.shakeBy(0.8);
    for (let i = 0; i < 8; i++) this.part(p.x, p.y, (this.r() - 0.5) * 60 - dx * 30, -this.r() * 20, 0.45, this.col.dust, 2);
  }

  ghost() {
    const g = this.ghosts.spawn(); if (!g) return;
    const p = this.p;
    g.x = p.x; g.y = p.y; g.life = 0.18; g.spr = this.spr.walk[1]; g.flip = p.face < 0; g.ang = this.rollAngle();
  }
  rollAngle() { const k = 1 - Math.max(0, this.p.rollT) / DASH.dur; return Math.min(3, Math.floor(k * 4)) * (Math.PI / 2) * this.p.face; }

  updateGun(dt) {
    const p = this.p, G = REVOLVER;
    p.fireT -= dt;
    if (p.reloadT > 0) {
      p.reloadT -= dt;
      if (p.reloadT <= 0) { p.ammo = G.cylinder; sfx('reload'); }
      return;
    }
    if (p.rollT > 0) return; // no shooting mid-roll
    // nearest enemy in range
    let best = null, bd = G.range * G.range;
    const E = this.enemies;
    for (let i = 0; i < E.n; i++) {
      const e = E.items[i];
      if (e.hp <= 0 || e.spawnT < 0.15) continue;
      const dx = e.x - p.x, dy = e.y - p.y, d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = e; }
    }
    if (!best) {
      p.idleT += dt;
      if (p.ammo < G.cylinder && p.idleT > G.idleReload) { p.reloadT = G.reload; sfx('spin'); }
      return;
    }
    p.idleT = 0;
    if (p.fireT > 0) return;
    const sx = p.x + p.face * 4, sy = p.y - 12;
    const tx = best.x, ty = best.y - 5;
    const a = Math.atan2(ty - sy, tx - sx);
    const b = this.bullets.spawn();
    if (b) {
      const crit = this.r() < G.crit;
      b.x = sx + Math.cos(a) * 8; b.y = sy + Math.sin(a) * 8; b.vx = Math.cos(a) * G.bulletSpeed; b.vy = Math.sin(a) * G.bulletSpeed;
      b.life = G.range / G.bulletSpeed + 0.15; b.crit = crit;
      b.dmg = Math.round(G.damage * p.dmgMult * (crit ? G.critMult : 1) * (0.9 + this.r() * 0.2));
    }
    p.face = best.x >= p.x ? 1 : -1;
    p.shootT = 0.11; p.fireT = G.interval; p.ammo--; this.shots++;
    p.x -= Math.cos(a) * 0.6; p.y -= Math.sin(a) * 0.4; // tiny recoil
    sfx('shot');
    this.shakeBy(0.5);
    this.muzzle = 0.06;
    if (p.ammo <= 0) { p.reloadT = G.reload; sfx('spin'); }
  }

  hitEnemy(e, b) {
    e.hp -= b.dmg; e.flash = 0.09;
    this.dmgDealt += b.dmg;
    const kb = b.crit ? 150 : 90;
    const l = Math.hypot(b.vx, b.vy) || 1;
    e.kx += b.vx / l * kb / e.def.mass; e.ky += b.vy / l * kb / e.def.mass;
    if (this.settings.damageNumbers !== false) this.num(e.x + (this.r() - 0.5) * 6, e.y - 16, b.dmg, b.crit);
    for (let i = 0; i < (b.crit ? 7 : 4); i++) this.part(b.x, b.y, (this.r() - 0.5) * 90 + b.vx * 0.1, (this.r() - 0.5) * 90, 0.22, b.crit ? this.col.gold : this.col.white, 1);
    if (b.crit) { this.hitstop = Math.max(this.hitstop, 0.04); this.shakeBy(1.4); sfx('crit'); } else sfx('hit');
    if (e.hp <= 0) this.killEnemy(e);
  }

  killEnemy(e) {
    const d = e.def;
    this.kills++;
    sfx('kill');
    this.shakeBy(e.type === 'snake' ? 2 : 1.1);
    if (d.hitstop) this.hitstop = Math.max(this.hitstop, d.hitstop);
    for (let i = 0; i < 12; i++) { const a = this.r() * 6.28, s = 20 + this.r() * 60; this.part(e.x, e.y - 5, Math.cos(a) * s, Math.sin(a) * s - 10, 0.5, i % 3 ? this.col.dust : this.col.dustDk, 2); }
    for (let i = 0; i < d.xp; i++) this.drop('gem', e.x, e.y - 3, 1);
    if (this.r() < d.coin * (this.o.firstRun ? 1.25 : 1)) {
      const n = 1 + (this.r() < 0.3 ? 1 : 0) + (e.type === 'snake' ? 1 : 0);
      for (let i = 0; i < n; i++) this.drop('coin', e.x, e.y - 3, 1 + (this.r() < 0.25 ? 1 : 0));
    }
  }

  drop(kind, x, y, val) {
    const k = this.pickups.spawn(); if (!k) return;
    const a = this.r() * 6.28, s = 25 + this.r() * 35;
    k.kind = kind; k.x = x; k.y = y; k.vx = Math.cos(a) * s; k.vy = Math.sin(a) * s * 0.6; k.t = 0; k.val = val; k.pull = false;
  }

  collect(k) {
    const p = this.p;
    if (k.kind === 'coin') {
      this.gold += k.val; sfx('coin');
      this.part(k.x, k.y, 0, -20, 0.3, this.col.gold, 1);
    } else {
      p.xp += k.val; sfx('gem');
      while (p.xp >= p.xpNext) this.levelUp();
    }
  }

  levelUp() {
    const p = this.p;
    p.xp -= p.xpNext; p.level++; p.xpNext = xpToNext(p.level);
    p.dmgMult *= 1.08;
    const heal = Math.min(20, p.maxHp - p.hp);
    p.hp += heal;
    if (heal > 0) this.num(p.x, p.y - 30, heal, false, true);
    this.levelUps++;
    this.lvlFx = 0.9;
    this.hitstop = Math.max(this.hitstop, 0.06);
    this.shakeBy(1.5);
    sfx('levelup');
    for (let i = 0; i < 28; i++) { const a = i / 28 * 6.28; this.part(p.x, p.y - 10, Math.cos(a) * 110, Math.sin(a) * 110, 0.55, i % 2 ? this.col.xp : this.col.gold, 2); }
    // shockwave pushes enemies back
    const E = this.enemies;
    for (let i = 0; i < E.n; i++) { const e = E.items[i]; const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy) || 1; if (d < 70) { e.kx += dx / d * 220 / e.def.mass; e.ky += dy / d * 220 / e.def.mass; } }
    this.banner = { text: 'LEVEL UP!', sub: `LV ${p.level} · +8% DAMAGE`, t: 0, dur: 1.4, small: true };
  }

  hurtPlayer(dmg, e) {
    const p = this.p;
    p.hp -= dmg; p.inv = PLAYER.iframes; p.hurtT = 0.25;
    this.hurtFlash = 1;
    this.shakeBy(3.2);
    this.hitstop = Math.max(this.hitstop, 0.05);
    sfx('hurt');
    const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1;
    p.vx += dx / d * 120; p.vy += dy / d * 120;
    e.kx -= dx / d * 120; e.ky -= dy / d * 120;
    this.num(p.x, p.y - 28, dmg, false, false, true);
    if (p.hp <= 0) { p.hp = 0; this.die(); }
  }

  die() {
    if (this.phase === 'dead') return;
    this.phase = 'dead'; this.phaseT = 0; this.slow = 0.3;
    sfx('death');
    this.shakeBy(4);
    const p = this.p;
    for (let i = 0; i < 20; i++) { const a = this.r() * 6.28, s = 30 + this.r() * 60; this.part(p.x, p.y - 8, Math.cos(a) * s, Math.sin(a) * s, 0.8, i % 2 ? this.col.red : this.col.dust, 2); }
    this.banner = { text: 'GUNNED DOWN', sub: '', t: 0, dur: 3 };
  }

  stageClear() {
    this.phase = 'clear'; this.phaseT = 0; this.timeLeft = 0;
    sfx('clear');
    const E = this.enemies;
    for (let i = 0; i < E.n; i++) { const e = E.items[i]; for (let k = 0; k < 6; k++) this.part(e.x, e.y - 5, (this.r() - 0.5) * 60, (this.r() - 0.5) * 60, 0.5, this.col.dust, 2); e.hp = 0; }
    this.banner = { text: 'STAGE CLEAR!', sub: 'COLLECTING LOOT...', t: 0, dur: 2.6 };
  }

  /** End the run (clear / dead / quit). Banks gold per the rules. */
  finish(outcome) {
    if (this.ended) return;
    this.ended = true;
    const p = this.p;
    const bankRate = outcome === 'clear' ? 1 : 0.5;
    const summary = {
      outcome, kills: this.kills, gold: this.gold, goldBanked: Math.floor(this.gold * bankRate), bankRate,
      level: p.level, xp: p.xp, xpNext: p.xpNext, time: Math.min(STAGE1.time, STAGE1.time - this.timeLeft),
      stageTime: STAGE1.time, hp: Math.max(0, Math.round(p.hp)), maxHp: p.maxHp, shots: this.shots, dashes: this.dashes, levelUps: this.levelUps,
      dmg: this.dmgDealt, stage: outcome === 'clear' ? 1 : 0,
    };
    this.o.onEnd(summary);
  }
  quit() { if (!this.ended) this.finish('quit'); }

  direct(dt) {
    const S = STAGE1, elapsed = S.time - this.timeLeft;
    if (this.enemies.n >= S.maxEnemies) return;
    const gentle = this.o.firstRun ? 1.15 : 1;
    if (!this.packDone && elapsed >= S.packAt) {
      this.packDone = true;
      const a = this.r() * 6.28;
      for (let i = 0; i < S.packSize; i++) this.spawn('coyote', a + (this.r() - 0.5) * 0.6);
      this.banner = { text: 'COYOTE PACK!', sub: '', t: 0, dur: 1.4, small: true };
      sfx('roar');
      return;
    }
    this.spawnT -= dt;
    if (this.spawnT > 0) return;
    const k = Math.min(1, elapsed / S.time);
    const cap = Math.round(S.alive[0] + (S.alive[1] - S.alive[0]) * k);
    if (this.enemies.n >= cap) { this.spawnT = 0.15; return; }
    this.spawnT = (S.interval[0] + (S.interval[1] - S.interval[0]) * k) * gentle;
    const group = Math.min(cap - this.enemies.n, (elapsed < 2 ? 2 : 1) + (elapsed > 25 && this.r() < 0.3 ? 1 : 0));
    const a = this.r() * 6.28;
    for (let i = 0; i < group; i++) {
      const type = elapsed > S.snakeFrom && this.r() < S.snakeChance ? 'snake' : 'coyote';
      this.spawn(type, a + (this.r() - 0.5) * 1.2);
    }
  }

  spawn(type, ang) {
    const e = this.enemies.spawn(); if (!e) return;
    const p = this.p, d = ENEMIES[type];
    let x = 0, y = 0;
    for (let tries = 0; tries < 6; tries++) {
      const dist = Math.hypot(this.w, this.h) / 2 + 14 + this.r() * 30;
      x = Math.max(12, Math.min(this.W - 12, p.x + Math.cos(ang) * dist));
      y = Math.max(20, Math.min(this.H - 8, p.y + Math.sin(ang) * dist));
      const sx = x - this.cam.x, sy = y - this.cam.y;
      if (sx < -6 || sy < -6 || sx > this.w + 6 || sy > this.h + 6) break;
      ang += 1.3;
    }
    const hpMult = this.o.firstRun ? 0.85 : 1;
    e.type = type; e.def = d; e.x = x; e.y = y; e.hp = e.maxHp = Math.round(d.hp * hpMult); e.flash = 0; e.kx = 0; e.ky = 0; e.ph = this.r() * 9; e.face = 1; e.spawnT = 0;
  }

  part(x, y, vx, vy, life, c, s = 1, g = 0) {
    const q = this.parts.spawn(); if (!q) return;
    q.x = x; q.y = y; q.vx = vx; q.vy = vy; q.life = q.max = life; q.c = c; q.s = s; q.g = g;
  }
  num(x, y, v, crit, heal = false, hurt = false) {
    const n = this.nums.spawn(); if (!n) return;
    n.x = x; n.y = y; n.v = v; n.crit = crit; n.life = 0.8; n.heal = heal; n.hurt = hurt;
  }

  /* ------------------------------------------------------------- */
  draw(cx, fps = 0) {
    const st = this.st, C = this.col, p = this.p, W = this.w, H = this.h;
    const sh = this.shake;
    const camX = Math.round(this.cam.x + (sh ? (this.r() - 0.5) * sh * 2 : 0));
    const camY = Math.round(this.cam.y + (sh ? (this.r() - 0.5) * sh * 2 : 0));
    // ground (tiles + darker outside the arena)
    const S = this.tex.width;
    const ox = ((-camX % S) + S) % S - S, oy = ((-camY % S) + S) % S - S;
    for (let y = oy; y < H; y += S) for (let x = ox; x < W; x += S) cx.drawImage(this.tex, x, y);
    cx.globalAlpha = 0.35; cx.fillStyle = C.dustDk;
    if (camX < 0) cx.fillRect(0, 0, -camX, H);
    if (camY < 0) cx.fillRect(0, 0, W, -camY);
    if (camX + W > this.W) cx.fillRect(this.W - camX, 0, W, H);
    if (camY + H > this.H) cx.fillRect(0, this.H - camY, W, H);
    cx.globalAlpha = 1;

    // y-sorted list
    const rl = this.rl; rl.length = 0;
    for (const pr of this.props) { const sx = pr.x - camX, sy = pr.y - camY; if (sx > -24 && sx < W + 24 && sy > -4 && sy < H + 30) rl.push(pr); }
    for (let i = 0; i < this.pickups.n; i++) rl.push(this.pickups.items[i]);
    for (let i = 0; i < this.enemies.n; i++) rl.push(this.enemies.items[i]);
    rl.push(p);
    rl.sort(byY);
    for (let i = 0; i < rl.length; i++) {
      const o = rl[i];
      if (o === p) this.drawPlayer(cx, camX, camY);
      else if (o.kind === 'prop') { const x = o.x - camX, y = o.y - camY; cx.globalAlpha = 0.22; R(cx, x - (o.spr.w >> 1) + 1, y - 2, o.spr.w - 2, 2, C.shadow); cx.globalAlpha = 1; drawSprite(cx, o.spr, x, y); }
      else if (o.def) this.drawEnemy(cx, o, camX, camY);
      else this.drawPickup(cx, o, camX, camY);
    }
    // bullets
    for (let i = 0; i < this.bullets.n; i++) {
      const b = this.bullets.items[i], x = b.x - camX, y = b.y - camY;
      const l = Math.hypot(b.vx, b.vy), ux = b.vx / l, uy = b.vy / l;
      R(cx, x - ux * 4 - 1, y - uy * 4 - 1, 2, 2, C.bulletTail);
      R(cx, x - ux * 2 - 1, y - uy * 2 - 1, 2, 2, C.bullet);
      R(cx, x - 1, y - 1, b.crit ? 3 : 2, b.crit ? 3 : 2, b.crit ? C.white : C.bullet);
    }
    // particles
    for (let i = 0; i < this.parts.n; i++) { const q = this.parts.items[i]; const s = q.life / q.max > 0.4 ? q.s : 1; R(cx, q.x - camX, q.y - camY, s, s, q.c); }
    // level-up ring
    if (this.lvlFx > 0) { const k = 1 - this.lvlFx / 0.9; ring(cx, p.x - camX, p.y - camY - 10, 8 + k * 70, k < 0.5 ? C.gold : C.xp, 2); glow(cx, st, p.x - camX, p.y - camY - 10, 26, '#ffd23a', this.lvlFx); }
    // damage numbers
    for (let i = 0; i < this.nums.n; i++) {
      const n = this.nums.items[i], k = 1 - n.life / 0.8;
      const pop = n.crit && k < 0.18 ? 2 : 1;
      const y = n.y - camY - k * 16 - (k < 0.12 ? (0.12 - k) * 30 : 0);
      const color = n.heal ? C.xp : n.hurt ? C.hp : n.crit ? C.gold : C.white;
      const txt = n.heal ? '+' + n.v : n.hurt ? '-' + n.v : String(n.v);
      if (n.life < 0.15 && ((n.life * 40) | 0) % 2) continue;
      drawText(cx, txt, n.x - camX, y, { align: 'c', color, outline: C.ink, scale: pop });
    }
    // hurt vignette
    if (this.hurtFlash > 0 || (p.hp / p.maxHp < 0.3 && this.phase !== 'dead')) {
      const a = Math.max(this.hurtFlash * 0.5, p.hp / p.maxHp < 0.3 ? 0.18 + Math.sin(this.t * 6) * 0.08 : 0);
      cx.globalAlpha = a; cx.fillStyle = C.red;
      cx.fillRect(0, 0, W, 6); cx.fillRect(0, H - 6, W, 6); cx.fillRect(0, 0, 8, H); cx.fillRect(W - 8, 0, 8, H);
      cx.globalAlpha = a * 0.5; cx.fillRect(0, 6, W, 4); cx.fillRect(0, H - 10, W, 4); cx.fillRect(8, 0, 5, H); cx.fillRect(W - 13, 0, 5, H);
      cx.globalAlpha = 1;
    }
    this.drawHUD(cx);
    this.drawControls(cx);
    this.drawBanner(cx);
    if (this.hintT >= 0 && (this.hintFade || 0) < 0.8 && this.phase !== 'dead') {
      const a = 1 - (this.hintFade || 0) / 0.8;
      const blink = this.hintT < 1.2 ? ((this.hintT * 6) | 0) % 2 : 1;
      if (blink) {
        cx.globalAlpha = a;
        const kb = this.input && this.input.lastKeyboard > 0 && performance.now() - this.input.lastKeyboard < 3000;
        const touch = !kb && (matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0);
        const txt = touch ? `${this.settings.leftHanded ? 'RIGHT' : 'LEFT'} SIDE TO MOVE • YOU SHOOT AUTOMATICALLY` : 'WASD / ARROWS TO MOVE • YOU SHOOT AUTOMATICALLY';
        // sit between the stick and the dash button; if it doesn't fit, go under the HUD
        const tw = textWidth(txt), L = this.layout;
        const x0 = L.joyLeft ? L.fixedBase.x + L.joyR + 4 : L.dash.x + L.dash.r + 4;
        const x1 = L.joyLeft ? L.dash.x - L.dash.r - 4 : L.fixedBase.x - L.joyR - 4;
        const fits = x1 - x0 >= tw + 10;
        const hx = fits ? Math.round((x0 + x1) / 2) : W / 2, hy = fits ? H - this.safe.b - 40 : this.safe.t + 30;
        R(cx, hx - tw / 2 - 5, hy - 3, tw + 10, 13, C.ink);
        drawText(cx, txt, hx, hy, { align: 'c', color: C.txt });
        cx.globalAlpha = 1;
      }
    }
    if (fps) drawText(cx, fps + ' FPS', this.safe.l + 12, this.safe.t + 21, { font: 'small', color: C.txt, outline: C.ink });
  }

  drawPlayer(cx, camX, camY) {
    const p = this.p, C = this.col, x = Math.round(p.x - camX), y = Math.round(p.y - camY);
    // ghosts (roll afterimages)
    for (let i = 0; i < this.ghosts.n; i++) {
      const g = this.ghosts.items[i];
      cx.globalAlpha = g.life / 0.18 * 0.5;
      const s = silhouette(g.spr, C.xp);
      cx.save(); cx.translate(Math.round(g.x - camX), Math.round(g.y - camY - 10)); cx.rotate(g.ang); cx.drawImage((g.flip ? flipped(s) : s).c, -(s.w >> 1), -(s.h >> 1)); cx.restore();
    }
    cx.globalAlpha = 1;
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
    const blink = p.inv > 0 && p.rollT <= 0 && ((this.t * 20) | 0) % 2 === 0;
    if (p.hurtT > 0) fr = silhouette(fr, C.white);
    if (!blink) drawSprite(cx, fr, x, y + bob, { flip: p.face < 0 });
    if (p.shootT > 0.05) {
      const mx = x + p.face * 12, my = y - 13;
      glow(cx, this.st, mx, my, 10, '#fff27a', 0.9);
      R(cx, mx - 2, my, 5, 1, C.bullet); R(cx, mx, my - 2, 1, 5, C.bullet); R(cx, mx, my, 1, 1, C.white); R(cx, mx + p.face * 3, my, 2, 1, C.bullet);
    }
    // reload spinner above head
    if (p.reloadT > 0) {
      const k = 1 - p.reloadT / REVOLVER.reload;
      for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28 + this.t * 8; R(cx, x + Math.cos(a) * 4, y - 30 + Math.sin(a) * 4, 1, 1, i / 6 < k ? C.gold : C.empty); }
    }
  }

  drawEnemy(cx, e, camX, camY) {
    const frames = this.spr[e.type], fr = frames[Math.floor(e.ph * e.def.fps) % frames.length];
    const x = Math.round(e.x - camX), y = Math.round(e.y - camY);
    if (x < -30 || x > this.w + 30 || y < -10 || y > this.h + 30) return;
    cx.globalAlpha = 0.3; R(cx, x - 6, y - 1, 12, 2, this.col.shadow); cx.globalAlpha = 1;
    if (e.spawnT < 0.2 && ((e.spawnT * 30) | 0) % 2) return;
    drawSprite(cx, e.flash > 0 ? silhouette(fr, '#ffffff') : fr, x, y, { flip: e.face < 0 });
    if (e.hp < e.maxHp && e.type === 'snake') { R(cx, x - 6, y + 2, 12, 2, this.col.ink); R(cx, x - 6, y + 2, Math.max(1, 12 * e.hp / e.maxHp), 2, this.col.hp); }
  }

  drawPickup(cx, k, camX, camY) {
    const x = k.x - camX, y = k.y - camY + Math.round(Math.sin(k.t * 7 + k.x) * 1);
    if (x < -8 || x > this.w + 8 || y < -8 || y > this.h + 8) return;
    const arr = k.kind === 'coin' ? this.spr.coin : this.spr.gem;
    const f = arr[Math.floor(k.t * 10 + k.x) % arr.length];
    cx.globalAlpha = 0.25; R(cx, x - 2, y + 4, 5, 1, this.col.shadow); cx.globalAlpha = 1;
    drawSprite(cx, f, x, y, { anchor: 'c' });
    if (k.kind === 'coin' && ((k.t * 6 + k.x) | 0) % 9 === 0) { R(cx, x + 2, y - 4, 1, 1, this.col.white); R(cx, x + 1, y - 4, 3, 1, this.col.white); R(cx, x + 2, y - 5, 1, 3, this.col.white); }
  }

  drawHUD(cx) {
    const C = this.col, p = this.p, W = this.w, s = this.safe, ink = C.ink;
    const L = s.l, T = s.t;
    const bar = (x, y, w, h, frac, c) => { R(cx, x - 1, y - 1, w + 2, h + 2, ink); R(cx, x, y, w, h, C.barBg); R(cx, x, y, Math.round(w * Math.max(0, frac)), h, c); R(cx, x, y, Math.round(w * Math.max(0, frac)), 1, C.white); };
    drawSprite(cx, this.spr.heart, L + 4, T + 9, { anchor: 'c' });
    bar(L + 12, T + 5, 64, 6, p.hp / p.maxHp, C.hp);
    drawText(cx, `${Math.ceil(p.hp)}/${p.maxHp}`, L + 80, T + 5, { font: 'small', color: C.txt, outline: ink });
    bar(L + 12, T + 14, 64, 3, p.xp / p.xpNext, C.xp);
    drawText(cx, 'LV ' + p.level, L + 80, T + 13, { font: 'small', color: C.xp, outline: ink });
    drawText(cx, this.stage.name + ' · ' + this.stage.label, W / 2, T + 2, { align: 'c', font: 'small', color: C.dim, outline: ink });
    const sec = Math.max(0, Math.ceil(this.timeLeft));
    const low = sec <= 5 && this.phase === 'play';
    drawText(cx, `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`, W / 2, T + 9, { align: 'c', color: low && ((this.t * 4) | 0) % 2 ? C.gold : C.txt, outline: ink, scale: 1 });
    const rx = W - s.r - 20;
    const gs = String(this.gold);
    drawText(cx, gs, rx - 2, T + 3, { align: 'r', color: C.gold, outline: ink });
    drawSprite(cx, this.spr.coin[0], rx - 8 - textWidth(gs), T + 6, { anchor: 'c' });
    const ks = String(this.kills);
    drawText(cx, ks, rx - 2, T + 13, { align: 'r', font: 'small', color: C.txt, outline: ink });
    cx.drawImage(this.spr.skull.c, rx - 4 - textWidth(ks, 'small') - this.spr.skull.w, T + 13);
    // pause button
    const pb = this.layout.pause;
    R(cx, pb.x, pb.y, pb.w, pb.h, ink); R(cx, pb.x + 1, pb.y + 1, pb.w - 2, pb.h - 2, C.barBg);
    R(cx, pb.x + 4, pb.y + 3, 2, pb.h - 6, C.txt); R(cx, pb.x + pb.w - 6, pb.y + 3, 2, pb.h - 6, C.txt);
    // ammo pips
    const H = this.h, n = REVOLVER.cylinder, bx = Math.round(W / 2 - n * 5 / 2);
    for (let i = 0; i < n; i++) {
      const full = i < p.ammo && p.reloadT <= 0;
      R(cx, bx + i * 5, H - s.b - 12, 3, 8, ink);
      R(cx, bx + i * 5 + 1, H - s.b - 11, 1, 6, full ? C.gold : C.empty);
      if (full) R(cx, bx + i * 5 + 1, H - s.b - 11, 1, 1, C.white);
    }
    if (p.reloadT > 0) {
      drawText(cx, 'RELOAD', W / 2, H - s.b - 21, { align: 'c', font: 'small', color: C.txt, outline: ink });
      R(cx, bx, H - s.b - 3, Math.round((n * 5 - 2) * (1 - p.reloadT / REVOLVER.reload)), 1, C.txt);
    }
  }

  drawControls(cx) {
    const C = this.col, L = this.layout, inp = this.input;
    if (!inp) return;
    const touchUI = matchMedia('(pointer: coarse)').matches || inp.joy.active;
    if (touchUI) {
      const j = inp.joy;
      const show = j.active || this.settings.joyMode === 'fixed';
      if (show) {
        const bx = j.active ? j.bx : L.fixedBase.x, by = j.active ? j.by : L.fixedBase.y;
        const kx = j.active ? j.kx : bx, ky = j.active ? j.ky : by;
        const R0 = L.joyR;
        cx.globalAlpha = 0.18; disc(cx, bx, by, R0, C.ink);
        cx.globalAlpha = 0.55; ring(cx, bx, by, R0 + 1, C.ink); ring(cx, bx, by, R0, C.txt); ring(cx, bx, by, R0 - 1, C.txt); ring(cx, bx, by, R0 - 2, C.ink);
        const kr = Math.round(R0 * 0.4);
        cx.globalAlpha = 0.7; disc(cx, Math.round(kx), Math.round(ky), kr + 1, C.ink); disc(cx, Math.round(kx), Math.round(ky), kr, C.txt);
        cx.globalAlpha = 1;
      }
    }
    // dash button with cooldown fill
    const d = L.dash, p = this.p;
    cx.globalAlpha = 0.9; disc(cx, d.x, d.y, d.r + 1, C.ink); disc(cx, d.x, d.y, d.r, C.btn); cx.globalAlpha = 1;
    const cd = Math.max(0, p.rollCd) / DASH.cooldown;
    if (cd > 0) { cx.globalAlpha = 0.6; cx.fillStyle = C.ink; const top = Math.round(d.y + d.r - cd * d.r * 2); for (let yy = top; yy <= d.y + d.r; yy++) { const dy = yy - d.y; const hw = Math.floor(Math.sqrt(Math.max(0, d.r * d.r - dy * dy))); cx.fillRect(d.x - hw, yy, hw * 2 + 1, 1); } cx.globalAlpha = 1; }
    cx.globalAlpha = cd > 0 ? 0.5 : 1; cx.drawImage(this.spr.boot.c, d.x - (this.spr.boot.w >> 1), d.y - (this.spr.boot.h >> 1)); cx.globalAlpha = 1;
    if (cd <= 0 && p.rollCd > -0.15) ring(cx, d.x, d.y, d.r + 3, C.gold);
    drawText(cx, 'DASH', d.x, d.y + d.r + 3, { align: 'c', font: 'small', color: C.txt, outline: C.ink });
  }

  drawBanner(cx) {
    const b = this.banner; if (!b) return;
    const C = this.col, W = this.w, k = b.t / b.dur;
    const inK = Math.min(1, b.t / 0.18), outK = k > 0.8 ? (1 - k) / 0.2 : 1;
    const y = Math.round((b.small ? this.h * 0.3 : this.h * 0.15) - (1 - inK) * 20);
    const scale = b.small ? 2 : 3;
    cx.globalAlpha = Math.max(0, outK);
    if (!b.small) { R(cx, 0, y - 6, W, 7 * scale + 12 + (b.sub ? 10 : 0), C.ink); R(cx, 0, y - 6, W, 1, C.gold); R(cx, 0, y + 7 * scale + 5 + (b.sub ? 10 : 0), W, 1, C.gold); }
    drawText(cx, b.text, W / 2, y, { align: 'c', color: C.gold, outline: C.ink, scale });
    if (b.sub) drawText(cx, b.sub, W / 2, y + 7 * scale + 4, { align: 'c', font: 'small', color: C.txt, outline: C.ink });
    cx.globalAlpha = 1;
  }

  /** Debug/test helpers */
  debug() {
    return { phase: this.phase, hp: this.p.hp, kills: this.kills, gold: this.gold, level: this.p.level, enemies: this.enemies.n, timeLeft: this.timeLeft, x: this.p.x, y: this.p.y, ammo: this.p.ammo, dashes: this.dashes, rolling: this.p.rollT > 0, shots: this.shots };
  }
}

function byY(a, b) { return a.y - b.y; }
