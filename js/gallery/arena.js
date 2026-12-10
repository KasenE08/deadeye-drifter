// Top-down gameplay mock for the art gallery: ground tiles, props, the cowboy
// auto-firing at enemies, juice (flash, numbers, particles, loot beam) and HUD.
import { makeCanvas, ctx2d, gradeCanvas, buildSprite, drawSprite, silhouette, flipped } from '../engine/pixel.js';
import { hexToRgb, rgbToHex, mix } from '../engine/color.js';
import { rng, glow, bloomOf, post } from '../engine/fx.js';
import { drawText, textWidth } from '../engine/font.js';
import * as SP from '../data/sprites.js';

const R = (cx, x, y, w, h, c) => { cx.fillStyle = c; cx.fillRect(x | 0, y | 0, w | 0, h | 0); };

const GROUND = {
  desert: { base: '#e0b878', dk: '#c99f62', lt: '#f0d4a0', props: ['cactus', 'rock', 'skull', 'bones', 'rock', 'cactus'] },
  canyon: { base: '#b45e3c', dk: '#7e3a2a', lt: '#d07a52', props: ['rock', 'deadtree', 'bones', 'rock', 'skull'] },
  ghost: { base: '#7e6248', dk: '#5e4634', lt: '#9a7a5a', props: ['barrel', 'crate', 'grave', 'post', 'barrel', 'grave'], night: true },
  mine: { base: '#4a3a34', dk: '#30241f', lt: '#66544a', props: ['crate', 'minecart', 'crystal', 'rock', 'barrel'], night: true },
};

function groundTexture(style, setting) {
  const g = GROUND[setting], S = 128;
  const c = makeCanvas(S, S), cx = ctx2d(c);
  const r = rng(77 + setting.length);
  R(cx, 0, 0, S, S, g.base);
  const minimal = style.scene.minimal;
  if (!minimal) for (let i = 0; i < S * S * 0.06; i++) R(cx, r() * S, r() * S, 1, 1, r() < 0.55 ? g.dk : g.lt);
  if (setting === 'desert') {
    for (let k = 0; k < 9; k++) { // wind ripples
      const y0 = r() * S, x0 = r() * S, len = 14 + r() * 20;
      for (let i = 0; i < len; i++) { const x = (x0 + i) % S, y = (y0 + Math.round(Math.sin(i * 0.3) * 1.5) + S) % S; R(cx, x, y, 1, 1, g.dk); R(cx, x, (y - 1 + S) % S, 1, 1, g.lt); }
    }
  } else if (setting === 'canyon') {
    for (let k = 0; k < 6; k++) { let x = r() * S, y = r() * S; for (let i = 0; i < 30; i++) { R(cx, x % S, y % S, 1, 1, g.dk); x += r() < 0.6 ? 1 : 0; y += r() < 0.5 ? 1 : -1; if (y < 0) y += S; } }
    for (let k = 0; k < 5; k++) { const x = r() * S, y = r() * S; R(cx, x, y, 6, 3, g.lt); }
  } else if (setting === 'ghost') {
    for (const yy of [40, 48, 100, 108]) for (let x = 0; x < S; x++) if ((x * 7) % 11) R(cx, x, yy + (x % 9 < 2 ? 1 : 0), 1, 2, g.dk);
    for (let k = 0; k < 8; k++) { const x = r() * S, y = r() * S; R(cx, x, y, 2, 2, g.dk); R(cx, x + 4, y + 2, 2, 2, g.dk); }
  } else if (setting === 'mine') {
    for (let i = 0; i < S * S * 0.05; i++) R(cx, r() * S, r() * S, 2, 1, r() < 0.5 ? g.dk : g.lt);
  }
  if (!minimal) for (let k = 0; k < 10; k++) { const x = r() * S, y = r() * S; R(cx, x, y, 2, 2, g.lt); R(cx, x, y + 2, 2, 1, g.dk); }
  gradeCanvas(c, style, { dither: true });
  return c;
}

export class ArenaMock {
  constructor(style, setting = 'desert', w = 426, h = 196) {
    this.st = style; this.w = w; this.h = h; this.t = 0;
    this.r = rng(9 + style.num);
    this.setSetting(setting);
    const st = style, chibi = st.set === 'chibi';
    const P = chibi ? SP.CHIBI : SP.COWBOY;
    this.P = P;
    this.spr = {
      walk: P.walk.map((f, i) => buildSprite(f, st, { key: (chibi ? 'chibi' : 'cow') + '-walk' + i })),
      shoot: P.shoot.map((f, i) => buildSprite(f, st, { key: (chibi ? 'chibi' : 'cow') + '-shoot' + i })),
    };
    const eo = st.enemyOutline;
    const B = chibi ? null : SP.BANDIT;
    this.enemyTypes = {
      coyote: { frames: SP.COYOTE.walk.map((f, i) => buildSprite(f, st, { key: 'coy-walk' + i, outline: eo })), speed: 34, hp: 3, bob: SP.COYOTE.walkBob },
      snake: { frames: SP.SNAKE.walk.map((f, i) => buildSprite(f, st, { key: 'snake' + i, outline: eo })), speed: 12, hp: 6, bob: [0, 0, 0, 0] },
      bandit: { frames: SP.banditWalk(chibi).map((f, i) => buildSprite(f, st, { key: 'bandit-walk' + i, mats: SP.BANDIT_MATS, outline: eo })), speed: 18, hp: 5, bob: P.walkBob },
      vulture: { frames: SP.VULTURE.walk.map((f, i) => buildSprite(f, st, { key: 'vul' + i, outline: eo })), speed: 26, hp: 3, fly: true, bob: [0, 0, 0, 0] },
      dan: { frames: SP.DAN.walk.map((f, i) => buildSprite(f, st, { key: 'dan-walk' + i, mats: SP.DAN_MATS, outline: eo })), speed: 15, hp: 6, bob: [0, -1] },
    };
    this.eliteFrames = SP.banditWalk(chibi).map((f, i) => buildSprite(f, st, { key: 'bandit-elite' + i, mats: SP.BANDIT_MATS, outline: '#ffd23a' }));
    this.coin = SP.COIN.map((f, i) => buildSprite(f, st, { key: 'coin' + i }));
    this.gem = SP.GEM.map((f, i) => buildSprite(f, st, { key: 'gem' + i }));
    this.bullet = buildSprite(SP.BULLET, st, { key: 'bullet', noOutline: true });
    this.heart = buildSprite(SP.HEART, st, { key: 'heart' });
    this.dyn = buildSprite(SP.DYNAMITE, st, { key: 'dyn' });
    this.skull = buildSprite(SP.PROPS.skull, st, { key: 'p-skull' });
    this.bootIcon = buildSprite(SP.ICONS.boots, st, { key: 'icon-boots' });
    this.player = { x: 300, y: 200, vx: 0, vy: 0, face: 1, fire: 0, shootT: 0, ammo: 6, reload: 0, hp: 86, xp: 0.62 };
    this.enemies = []; this.bullets = []; this.parts = []; this.nums = []; this.drops = []; this.ebullets = [];
    this.kills = 57; this.gold = 1240; this.shake = 0; this.hitstop = 0; this.beam = null;
    this.spawnT = 0;
    for (let i = 0; i < 9; i++) this.spawn();
  }

  setSetting(s) {
    this.setting = s;
    this.tex = groundTexture(this.st, s);
    const g = GROUND[s], r = rng(41);
    this.props = [];
    for (let i = 0; i < 26; i++) {
      const name = g.props[i % g.props.length];
      this.props.push({ x: r() * 640, y: r() * 420, spr: buildSprite(SP.PROPS[name], this.st, { key: 'p-' + name }), name });
    }
    if (s === 'ghost' || s === 'mine') for (let i = 0; i < 6; i++) this.props.push({ x: 60 + i * 100, y: 60 + (i % 2) * 260, spr: buildSprite(SP.PROPS.lantern, this.st, { key: 'p-lantern' }), name: 'lantern', light: true });
  }

  spawn(type) {
    const types = ['coyote', 'coyote', 'snake', 'bandit', 'vulture', 'dan'];
    const ty = type || types[Math.floor(this.r() * types.length)];
    const a = this.r() * Math.PI * 2, d = 150 + this.r() * 60;
    const p = this.player;
    this.enemies.push({ ty, x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d * 0.7, hp: this.enemyTypes[ty].hp, flash: 0, kx: 0, ky: 0, elite: this.r() < 0.12 && ty === 'bandit', ph: this.r() * 10, fuse: 0 });
  }

  update(dt) {
    if (this.hitstop > 0) { this.hitstop -= dt; return; }
    this.t += dt;
    const p = this.player, t = this.t;
    // figure-8 wander
    const tx = 320 + Math.sin(t * 0.45) * 160, ty = 210 + Math.sin(t * 0.9) * 90;
    p.vx = (tx - p.x) * 1.2; p.vy = (ty - p.y) * 1.2;
    const sp = Math.hypot(p.vx, p.vy), max = 60;
    if (sp > max) { p.vx *= max / sp; p.vy *= max / sp; }
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (Math.abs(p.vx) > 4) p.face = p.vx > 0 ? 1 : -1;
    if (this.r() < dt * 6) this.parts.push({ x: p.x + (this.r() - 0.5) * 6, y: p.y, vx: -p.vx * 0.1, vy: -6, life: 0.4, max: 0.4, c: '#e8d0a0', s: 1 });

    // fire at nearest
    let near = null, nd = 1e9;
    for (const e of this.enemies) { const d = Math.hypot(e.x - p.x, e.y - p.y); if (d < nd) { nd = d; near = e; } }
    p.fire -= dt; p.shootT -= dt;
    if (p.reload > 0) { p.reload -= dt; if (p.reload <= 0) p.ammo = 6; }
    else if (near && nd < 170 && p.fire <= 0) {
      const a = Math.atan2(near.y - 8 - (p.y - 10), near.x - p.x);
      this.bullets.push({ x: p.x + Math.cos(a) * 10, y: p.y - 10 + Math.sin(a) * 4, vx: Math.cos(a) * 260, vy: Math.sin(a) * 260, life: 0.8 });
      p.fire = 0.26; p.shootT = 0.1; p.face = near.x > p.x ? 1 : -1;
      p.ammo--; if (p.ammo <= 0) p.reload = 0.9;
      this.shake = Math.max(this.shake, 0.6);
    }
    // bullets
    for (const b of this.bullets) {
      b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      for (const e of this.enemies) {
        if (e.hp <= 0) continue;
        const ey = e.y - (this.enemyTypes[e.ty].fly ? 26 : 7);
        if (Math.abs(b.x - e.x) < 8 && Math.abs(b.y - ey) < 8) {
          b.life = 0;
          const crit = this.r() < 0.22;
          const dmg = crit ? 38 + Math.floor(this.r() * 20) : 12 + Math.floor(this.r() * 8);
          e.hp -= crit ? 3 : 1; e.flash = 0.08; e.kx = b.vx * 0.03; e.ky = b.vy * 0.03;
          this.nums.push({ x: e.x, y: ey - 8, v: dmg, crit, life: 0.8 });
          for (let i = 0; i < 4; i++) this.parts.push({ x: b.x, y: b.y, vx: (this.r() - 0.5) * 60, vy: (this.r() - 0.5) * 60, life: 0.25, max: 0.25, c: '#ffffff', s: 1 });
          if (crit) this.hitstop = 0.04;
          if (e.hp <= 0) this.kill(e);
          break;
        }
      }
    }
    this.bullets = this.bullets.filter((b) => b.life > 0);
    // enemies
    for (const e of this.enemies) {
      const T = this.enemyTypes[e.ty];
      e.flash -= dt;
      const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1;
      let s = T.speed;
      if (e.ty === 'bandit' && d < 90) s = -10;
      e.x += (dx / d) * s * dt + e.kx; e.y += (dy / d) * s * dt + e.ky; e.kx *= 0.8; e.ky *= 0.8;
      e.ph += dt;
      if (e.ty === 'bandit' && this.r() < dt * 0.5) this.ebullets.push({ x: e.x, y: e.y - 10, vx: dx / d * 80, vy: dy / d * 80, life: 1.6 });
      if (e.ty === 'dan') { e.fuse += dt; if (e.fuse > 3) { e.fuse = 0; this.parts.push({ dyn: true, x: e.x, y: e.y - 14, tx: p.x + (this.r() - .5) * 30, ty: p.y + (this.r() - .5) * 20, life: 1.1, max: 1.1 }); } }
    }
    for (const b of this.ebullets) { b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt; }
    this.ebullets = this.ebullets.filter((b) => b.life > 0);
    this.enemies = this.enemies.filter((e) => e.hp > 0);
    this.spawnT -= dt;
    if (this.spawnT <= 0 && this.enemies.length < 11) { this.spawn(); this.spawnT = 0.7; }
    // drops magnet
    for (const dr of this.drops) {
      dr.t += dt;
      const dx = p.x - dr.x, dy = p.y - 6 - dr.y, d = Math.hypot(dx, dy);
      if (dr.t > 0.5 && d < 70) { const k = Math.min(1, (70 - d) / 70 + 0.2) * 220 * dt; dr.x += dx / d * k; dr.y += dy / d * k; }
      if (d < 6) { dr.got = true; if (dr.kind === 'coin') this.gold += 5; else p.xp = (p.xp + 0.04) % 1; }
    }
    this.drops = this.drops.filter((d) => !d.got);
    for (const pt of this.parts) {
      pt.life -= dt;
      if (pt.dyn) { if (pt.life <= 0) this.explode(pt.tx, pt.ty); continue; }
      pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vx *= 0.92; pt.vy *= 0.92;
    }
    this.parts = this.parts.filter((pt) => pt.life > 0);
    for (const n of this.nums) n.life -= dt;
    this.nums = this.nums.filter((n) => n.life > 0);
    this.shake = Math.max(0, this.shake - dt * 6);
    if (this.beam) { this.beam.t += dt; if (this.beam.t > 3.2) this.beam = null; }
  }

  explode(x, y) {
    this.shake = 2.2;
    for (let i = 0; i < 18; i++) { const a = this.r() * 6.28, s = 30 + this.r() * 70; this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.6, life: 0.5, max: 0.5, c: i % 3 ? '#ffb347' : '#5a4a40', s: 2 }); }
    this.parts.push({ flashLight: true, x, y, life: 0.18, max: 0.18 });
  }

  kill(e) {
    this.kills++;
    this.shake = Math.max(this.shake, e.elite ? 2.5 : 1.2);
    if (e.elite) this.hitstop = 0.08;
    for (let i = 0; i < 10; i++) { const a = this.r() * 6.28, s = 20 + this.r() * 50; this.parts.push({ x: e.x, y: e.y - 6, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.45, max: 0.45, c: '#d8c8a8', s: 2 }); }
    const n = e.elite ? 6 : 1 + Math.floor(this.r() * 2);
    for (let i = 0; i < n; i++) this.drops.push({ kind: 'coin', x: e.x + (this.r() - 0.5) * 12, y: e.y - 4 + (this.r() - 0.5) * 8, t: 0 });
    this.drops.push({ kind: 'gem', x: e.x, y: e.y - 4, t: 0 });
    if ((e.elite || this.r() < 0.08) && !this.beam) this.beam = { x: e.x, y: e.y, t: 0, tier: e.elite ? 4 : 2 + Math.floor(this.r() * 3) };
  }

  draw(cx) {
    const st = this.st, p = this.player, W = this.w, H = this.h;
    const shakeAmt = this.shake;
    const camX = Math.round(p.x - W / 2 + (shakeAmt ? (this.r() - 0.5) * shakeAmt * 2 : 0));
    const camY = Math.round(p.y - H / 2 - 6 + (shakeAmt ? (this.r() - 0.5) * shakeAmt * 2 : 0));
    // ground
    const S = this.tex.width;
    const ox = ((-camX % S) + S) % S - S, oy = ((-camY % S) + S) % S - S;
    for (let y = oy; y < H; y += S) for (let x = ox; x < W; x += S) cx.drawImage(this.tex, x, y);
    if (st.scene.neon) { // neon grid floor
      const gl = st.gc('#46208a'), gx = st.gc('#ff2bd6');
      for (let x = ((-camX % 32) + 32) % 32; x < W; x += 32) R(cx, x, 0, 1, H, gl);
      for (let y = ((-camY % 32) + 32) % 32; y < H; y += 32) R(cx, 0, y, W, 1, gl);
      for (let x = ((-camX % 32) + 32) % 32; x < W; x += 32) for (let y = ((-camY % 32) + 32) % 32; y < H; y += 32) R(cx, x - 1, y, 3, 1, gx);
    }
    if (this.setting === 'mine') { // rails across the world
      const ry = 250 - camY;
      const wood = st.gc('#4a3018'), rail = st.gc('#9aa3ad');
      for (let x = ((-camX % 8) + 8) % 8 - 8; x < W; x += 8) R(cx, x, ry - 2, 4, 12, wood);
      R(cx, 0, ry, W, 1, rail); R(cx, 0, ry + 7, W, 1, rail);
    }
    if (this.setting === 'ghost') { // boardwalk strip
      const by = 120 - camY;
      const pl = st.gc('#7a5230'), dk = st.gc('#4a3018');
      R(cx, 0, by, W, 18, pl);
      for (let x = ((-camX % 10) + 10) % 10 - 10; x < W; x += 10) R(cx, x, by, 1, 18, dk);
      R(cx, 0, by + 18, W, 1, dk);
    }
    const shadowC = st.gc('#000000');
    const ents = [];
    for (const pr of this.props) ents.push({ y: pr.y, draw: () => { const x = pr.x - camX, y = pr.y - camY; if (x < -30 || x > W + 30 || y < -30 || y > H + 40) return; cx.globalAlpha = 0.25; R(cx, x - pr.spr.w / 2 + 1, y - 2, pr.spr.w - 2, 2, shadowC); cx.globalAlpha = 1; drawSprite(cx, pr.spr, x, y); } });
    for (const dr of this.drops) ents.push({ y: dr.y, draw: () => {
      const x = dr.x - camX, y = dr.y - camY + Math.sin(dr.t * 8) * 1;
      const sprs = dr.kind === 'coin' ? this.coin : this.gem;
      const f = sprs[Math.floor(dr.t * 10) % sprs.length];
      drawSprite(cx, f, x, y, { anchor: 'c' });
      if (dr.kind === 'coin' && Math.floor(dr.t * 6) % 5 === 0) R(cx, x + 2, y - 4, 1, 1, st.gc('#ffffff'));
    } });
    for (const e of this.enemies) {
      const T = this.enemyTypes[e.ty];
      ents.push({ y: e.y, draw: () => {
        const fi = Math.floor(e.ph * (e.ty === 'coyote' ? 12 : 7)) % T.frames.length;
        const fr = e.elite ? this.eliteFrames[fi % this.eliteFrames.length] : T.frames[fi];
        const x = e.x - camX, y = e.y - camY;
        const flip = p.x < e.x;
        const fly = T.fly ? 22 + Math.sin(e.ph * 3) * 3 : 0;
        cx.globalAlpha = 0.3; R(cx, x - 6, y - 1, 12, 2, shadowC); cx.globalAlpha = 1;
        if (e.elite) glow(cx, st, x, y - 10, 14, '#ffd23a', 0.5);
        if (st.fx.glow) { const b = bloomOf(fr); cx.globalCompositeOperation = 'lighter'; cx.globalAlpha = 0.6; const bf = flip ? -1 : 1; cx.save(); cx.translate(x, 0); cx.scale(bf, 1); cx.drawImage(b.c, -(fr.w >> 1) - b.pad, y - fly - fr.h - b.pad); cx.restore(); cx.globalAlpha = 1; cx.globalCompositeOperation = 'source-over'; }
        drawSprite(cx, e.flash > 0 ? silhouette(fr, '#ffffff') : fr, x, y - fly, { flip });
        if (e.ty === 'dan' && e.fuse > 2.2) { const c = st.gc('#ff4a3a'); if (Math.floor(this.t * 10) % 2) { R(cx, x - 1, y - fly - fr.h - 5, 2, 3, c); } }
      } });
    }
    ents.push({ y: p.y, draw: () => {
      const x = p.x - camX, y = p.y - camY;
      const moving = Math.hypot(p.vx, p.vy) > 6;
      const fi = Math.floor(this.t * 9) % 4;
      const fr = p.shootT > 0 ? this.spr.shoot[0] : this.spr.walk[moving ? fi : 1];
      const bob = (p.shootT > 0 || !moving) ? 0 : this.P.walkBob[fi];
      cx.globalAlpha = 0.35; R(cx, x - 6, y - 1, 13, 2, shadowC); R(cx, x - 4, y, 9, 1, shadowC); cx.globalAlpha = 1;
      if (st.fx.glow) { const b = bloomOf(fr); cx.globalCompositeOperation = 'lighter'; cx.globalAlpha = 0.7; cx.save(); cx.translate(x, 0); cx.scale(p.face, 1); cx.drawImage(b.c, -(fr.w >> 1) - b.pad, y + bob - fr.h - b.pad); cx.restore(); cx.globalAlpha = 1; cx.globalCompositeOperation = 'source-over'; }
      drawSprite(cx, fr, x, y + bob, { flip: p.face < 0 });
      if (p.shootT > 0.04) { // muzzle flash
        const mx = x + p.face * (this.st.set === 'chibi' ? 9 : 12), my = y - (this.st.set === 'chibi' ? 7 : 13);
        glow(cx, st, mx, my, 9, '#fff27a', 0.9);
        const c = st.gc('#fff27a'), w = st.gc('#ffffff');
        R(cx, mx - 2, my, 5, 1, c); R(cx, mx, my - 2, 1, 5, c); R(cx, mx, my, 1, 1, w); R(cx, mx + p.face * 3, my, 2, 1, c);
      }
    } });
    ents.sort((a, b) => a.y - b.y);
    for (const e of ents) e.draw();

    // loot beam
    if (this.beam) {
      const b = this.beam, x = b.x - camX, y = b.y - camY, c = st.rarity[b.tier];
      const a = Math.min(1, b.t * 3) * (b.t > 2.6 ? (3.2 - b.t) / 0.6 : 1);
      cx.globalAlpha = 0.35 * a; R(cx, x - 3, 0, 7, y, c); cx.globalAlpha = 0.6 * a; R(cx, x - 1, 0, 3, y, c); cx.globalAlpha = 1;
      glow(cx, st, x, y - 4, 16, c, a);
      const ico = buildSprite(SP.ICONS[['gun', 'hat', 'duster', 'boots', 'charm'][b.tier % 5]], st, { key: 'icon-' + ['gun', 'hat', 'duster', 'boots', 'charm'][b.tier % 5], outline: c });
      drawSprite(cx, ico, x, y - 2 + Math.round(Math.sin(b.t * 5) * 2), { anchor: 'bc' });
      for (let i = 0; i < 4; i++) { const ph = (b.t * 1.5 + i * 0.25) % 1; R(cx, x - 6 + i * 4, y - ph * 40, 1, 2, st.gc('#ffffff')); }
    }
    // bullets
    const bc = st.gc('#fff27a');
    for (const b of this.bullets) { const x = b.x - camX, y = b.y - camY; R(cx, x - 1, y - 1, 3, 2, bc); R(cx, x - 1 - Math.sign(b.vx) * 2, y - 1, 2, 2, st.gc('#ffb347')); if (st.fx.additive) glow(cx, st, x, y, 4, '#fff27a', 0.5); }
    const ec = st.gc('#ff4a3a');
    for (const b of this.ebullets) { const x = b.x - camX, y = b.y - camY; R(cx, x - 1, y - 1, 3, 3, ec); R(cx, x, y, 1, 1, st.gc('#ffffff')); }
    // particles
    for (const pt of this.parts) {
      if (pt.flashLight) { glow(cx, st, pt.x - camX, pt.y - camY, 24, '#ffd27a', pt.life / pt.max); continue; }
      if (pt.dyn) {
        const k = 1 - pt.life / pt.max, x = pt.x + (pt.tx - pt.x) * k - camX, y = pt.y + (pt.ty - pt.y) * k - camY - Math.sin(k * Math.PI) * 30;
        const tx = pt.tx - camX, ty = pt.ty - camY, c = st.gc('#ff4a3a');
        for (let a = 0; a < 16; a++) if ((a + Math.floor(this.t * 12)) % 2) R(cx, tx + Math.cos(a / 16 * 6.28) * 12, ty + Math.sin(a / 16 * 6.28) * 7, 1, 1, c);
        drawSprite(cx, this.dyn, x, y, { anchor: 'c' });
        continue;
      }
      const a = pt.life / pt.max;
      R(cx, pt.x - camX, pt.y - camY, pt.s * (a > 0.5 ? 1 : 1), pt.s, st.gc(pt.c));
    }
    // damage numbers
    for (const n of this.nums) {
      const k = 1 - n.life / 0.8, y = n.y - camY - k * 14 - (k < 0.15 ? (0.15 - k) * 20 : 0);
      drawText(cx, String(n.v), n.x - camX, y, { align: 'c', color: n.crit ? st.gc('#ffd23a') : st.gc('#ffffff'), outline: st.ink, scale: n.crit && k < 0.2 ? 2 : 1 });
    }
    // darkness + lights
    if (GROUND[this.setting].night) this.drawDarkness(cx, camX, camY);
    this.drawHUD(cx);
    post(cx, st, W, H, this.t);
  }

  drawDarkness(cx, camX, camY) {
    const W = this.w, H = this.h;
    if (!this.dark) { this.dark = makeCanvas(W, H); this.dctx = ctx2d(this.dark); this.holes = new Map(); }
    const d = this.dctx;
    d.globalCompositeOperation = 'source-over';
    d.clearRect(0, 0, W, H);
    d.fillStyle = this.st.gc('#05040c'); d.fillRect(0, 0, W, H);
    d.globalCompositeOperation = 'destination-out';
    const hole = (x, y, r) => {
      let hc = this.holes.get(r);
      if (!hc) {
        hc = makeCanvas(r * 2, r * 2);
        const hx = ctx2d(hc), img = hx.createImageData(r * 2, r * 2);
        const B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
        for (let yy = 0; yy < r * 2; yy++) for (let xx = 0; xx < r * 2; xx++) {
          const dd = Math.hypot(xx - r, yy - r) / r;
          if (dd > 1) continue;
          const v = 1 - dd;
          const a = this.st.fx.additive ? Math.ceil(v * 4) / 4 : (B[(yy & 3) * 4 + (xx & 3)] / 16 < Math.min(1, v * 1.8) ? 1 : 0);
          img.data[(yy * r * 2 + xx) * 4 + 3] = Math.round(a * 255);
        }
        hx.putImageData(img, 0, 0);
        this.holes.set(r, hc);
      }
      d.drawImage(hc, Math.round(x - r), Math.round(y - r));
    };
    const p = this.player;
    hole(p.x - camX, p.y - camY - 8, 92);
    for (const pr of this.props) if (pr.light) hole(pr.x - camX, pr.y - camY - 6, 40);
    if (p.shootT > 0) hole(p.x - camX + p.face * 12, p.y - camY - 13, 34);
    for (const pt of this.parts) if (pt.flashLight) hole(pt.x - camX, pt.y - camY, 60);
    if (this.beam) hole(this.beam.x - camX, this.beam.y - camY, 30);
    cx.globalAlpha = 0.62; cx.drawImage(this.dark, 0, 0); cx.globalAlpha = 1;
    for (const pr of this.props) if (pr.light) glow(cx, this.st, pr.x - camX, pr.y - camY - 6, 16, '#ffb347', 0.5 + Math.sin(this.t * 8 + pr.x) * 0.1);
  }

  drawHUD(cx) {
    const st = this.st, W = this.w, H = this.h, p = this.player;
    const SL = 30, SR = 30; // safe-area insets (Dynamic Island / rounded corners) in game px
    const ink = st.ink, txt = st.gc('#fff6e0'), dim = st.gc('#c8b8a0');
    const hpC = st.gc('#e8403a'), xpC = st.gc('#4ad0ff'), gold = st.gc('#ffd23a');
    const bar = (x, y, w, h, frac, c) => { R(cx, x - 1, y - 1, w + 2, h + 2, ink); R(cx, x, y, w, h, st.gc('#3a2a2a')); R(cx, x, y, Math.round(w * frac), h, c); R(cx, x, y, Math.round(w * frac), 1, st.gc('#ffffff')); };
    // HP + XP
    drawSprite(cx, this.heart, SL + 4, 13, { anchor: 'c' });
    bar(SL + 12, 9, 64, 6, p.hp / 100, hpC);
    drawText(cx, `${p.hp}/100`, SL + 80, 9, { font: 'small', color: txt, outline: ink });
    bar(SL + 12, 18, 64, 3, p.xp, xpC);
    drawText(cx, 'LV 4', SL + 80, 17, { font: 'small', color: xpC, outline: ink });
    // stage + timer
    drawText(cx, 'STAGE 1-2', W / 2, 5, { align: 'c', font: 'small', color: dim, outline: ink });
    const sec = Math.max(0, 45 - Math.floor(this.t % 45));
    drawText(cx, `0:${String(sec).padStart(2, '0')}`, W / 2, 12, { align: 'c', color: txt, outline: ink });
    // gold + kills + pause
    const rx = W - SR - 18;
    const gs = this.gold.toLocaleString('en-US');
    drawText(cx, gs, rx - 4, 7, { align: 'r', color: gold, outline: ink });
    drawSprite(cx, this.coin[0], rx - 10 - textWidth(gs), 10, { anchor: 'c' });
    const ks = String(this.kills);
    drawText(cx, ks, rx - 4, 17, { align: 'r', font: 'small', color: txt, outline: ink });
    cx.drawImage(this.skull.c, rx - 6 - textWidth(ks, 'small') - this.skull.w, 17);
    // pause button
    R(cx, W - SR - 13, 5, 13, 13, ink); R(cx, W - SR - 12, 6, 11, 11, st.gc('#3a2a2a')); R(cx, W - SR - 9, 8, 2, 7, txt); R(cx, W - SR - 5, 8, 2, 7, txt);
    // ammo pips
    const bx = W / 2 - 6 * 5 / 2;
    for (let i = 0; i < 6; i++) {
      const full = i < p.ammo && p.reload <= 0;
      R(cx, bx + i * 5, H - 16, 3, 7, ink);
      R(cx, bx + i * 5 + 1, H - 15, 1, 5, full ? gold : st.gc('#4a3a3a'));
      if (full) R(cx, bx + i * 5 + 1, H - 15, 1, 1, st.gc('#ffffff'));
    }
    if (p.reload > 0) {
      drawText(cx, 'RELOAD', W / 2, H - 25, { align: 'c', font: 'small', color: txt, outline: ink });
      R(cx, bx, H - 7, Math.round(30 * (1 - p.reload / 0.9)), 1, txt);
    }
    // joystick (floating, left half)
    const jx = SL + 34, jy = H - 34;
    cx.globalAlpha = 0.45;
    for (let a = 0; a < 64; a++) { const ang = a / 64 * Math.PI * 2; R(cx, jx + Math.round(Math.cos(ang) * 20), jy + Math.round(Math.sin(ang) * 20), 1, 1, txt); }
    const sp = Math.hypot(p.vx, p.vy) || 1;
    const kx = jx + Math.round(p.vx / 60 * 12), ky = jy + Math.round(p.vy / 60 * 12);
    for (let dy = -8; dy <= 8; dy++) { const hw = Math.floor(Math.sqrt(64 - dy * dy)); R(cx, kx - hw, ky + dy, hw * 2 + 1, 1, txt); }
    cx.globalAlpha = 1;
    // dash button + ability slot
    const dx = W - SR - 30, dy = H - 30;
    cx.globalAlpha = 0.85;
    for (let yy = -15; yy <= 15; yy++) { const hw = Math.floor(Math.sqrt(225 - yy * yy)); R(cx, dx - hw, dy + yy, hw * 2 + 1, 1, ink); }
    for (let yy = -14; yy <= 14; yy++) { const hw = Math.floor(Math.sqrt(196 - yy * yy)); R(cx, dx - hw, dy + yy, hw * 2 + 1, 1, st.gc('#6a4a3a')); }
    cx.globalAlpha = 1;
    cx.drawImage(this.bootIcon.c, dx - (this.bootIcon.w >> 1), dy - (this.bootIcon.h >> 1));
    drawText(cx, 'DASH', dx, dy + 17, { align: 'c', font: 'small', color: txt, outline: ink });
    cx.globalAlpha = 0.4;
    for (let yy = -9; yy <= 9; yy++) { const hw = Math.floor(Math.sqrt(81 - yy * yy)); R(cx, dx - 36 - hw, dy - 6 + yy, hw * 2 + 1, 1, ink); }
    cx.globalAlpha = 1;
    drawText(cx, '?', dx - 36, dy - 9, { align: 'c', color: dim });
  }
}
