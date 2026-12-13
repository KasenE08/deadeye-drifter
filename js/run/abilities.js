// Legend abilities (mixed into Stage.prototype): one per run, on the button next to dash.
// Bought with stars in the Sheriff's Office (data/economy.js ABILITIES). Damage is a multiple
// of your gun's damage (G), so abilities grow with your gear.
import { ABILITY_BY_ID } from '../data/economy.js';
import { buildSprite, drawSprite } from '../engine/pixel.js';
import { drawText } from '../engine/font.js';
import { sfx } from '../engine/audio.js';

const TAU = Math.PI * 2;
const R = (cx, x, y, w, h, c) => { cx.fillStyle = c; cx.fillRect(x | 0, y | 0, w | 0, h | 0); };
const d2 = (ax, ay, bx, by) => (ax - bx) ** 2 + (ay - by) ** 2;
const live = (e) => e.hp > 0 && e.spawnT >= 0.15 && !e.untarget && !(e.boss && e.st === 'away');

// tuning
export const AB = {
  slow: 0.3,                       // Bullet Time: the world's speed
  lasso: { range: 170, cone: 1.15, pull: 0.3, to: 34 },
  gatling: { rate: 5 },
  keg: { speed: 170, roll: 0.9, r: 58, dmg: 10 },
  stampede: { n: 6, speed: 270, gap: 17, dmg: 4 },
  showdown: { n: 3, mult: 5, gap: 0.18 },
  spirit: { speed: 1.8, dmg: 2, every: 0.4 },
};

const HORSE_A = ['..............mm......', '.............mbbm.....', '............mbbbbe....', '...........mbbbbbbbn..', '..........mbbb..dddd..', '.tt......mbbb.........',
  'ttbbbbbbbbbbb.........', '.tbbbbbbbbbbb.........', '..bbbbbbbbbbd.........', '..bbbbbbbbbbd.........', '..d.b.......b.d.......', '.d...b.....b...d......', 'h.....h...h.....h.....'];
const HORSE_B = [...HORSE_A.slice(0, 10), '...bd........db.......', '...b.d......d.b.......', '...h..h....h..h.......'];
const HORSE_MATS = { b: '#8a5530', d: '#5e3a20', m: '#2a1a14', t: '#2a1a14', e: '#1b1218', n: '#3a2418', h: '#1b1218' };
const SPIRIT_MATS = { b: '#bfe8f0', d: '#7fb8d0', m: '#eafaff', t: '#eafaff', e: '#2a6aa0', n: '#7fb8d0', h: '#5a9ac0' };
const KEG = ['.kkkkk.', 'kbbbbbk', 'yyyyyyy', 'kbbbbbk', 'kbbbbbk', 'yyyyyyy', 'kbbbbbk', '.kkkkk.'];

/** Tiny 7x7 button icons. */
export const AB_ICONS = {
  bullettime: ['yyyyyyy', '.y...y.', '..y.y..', '...y...', '..y.y..', '.y.y.y.', 'yyyyyyy'],
  smoke: ['..yyy..', '.yyyyy.', 'yyyyyyy', '.yyy.yy', '..y....', '.......', '.......'],
  lasso: ['..yyy..', '.y...y.', 'y.....y', '.y...y.', '..yyy..', '....y..', '.....y.'],
  gatling: ['yyyyyy.', '.......', 'yyyyyy.', '.......', 'yyyyyyy', '....yy.', '....y..'],
  keg: ['.yyyyy.', 'y.....y', 'yyyyyyy', 'y.....y', 'yyyyyyy', 'y.....y', '.yyyyy.'],
  stampede: ['yy...yy', 'y.....y', 'y.....y', 'y.....y', '.y...y.', '..yyy..', '.......'],
  showdown: ['...y...', '.yyyyy.', '.y.y.y.', 'yyy.yyy', '.y.y.y.', '.yyyyy.', '...y...'],
  spirit: ['..yy...', '.yyyy..', 'yyyyyy.', '..yyyyy', '..yy..y', '..yy...', '..yy...'],
};
export function drawAbIcon(cx, id, x, y, color, scale = 1) {
  const rows = AB_ICONS[id]; if (!rows) return;
  cx.fillStyle = color;
  for (let j = 0; j < rows.length; j++) for (let i = 0; i < rows[j].length; i++) if (rows[j][i] !== '.') cx.fillRect(x + i * scale, y + j * scale, scale, scale);
}

export const ABILITY_METHODS = {
  abilityInit() {
    const a = this.o.ability && !this.o.lab ? ABILITY_BY_ID[this.o.ability.id] : null;
    this.ab = a ? { id: a.id, name: a.name, cd: a.cd, dur: a.dur, t: 0, uses: 0 } : null;
    this.btT = 0; this.smokeT = 0; this.gatT = 0; this.spiritT = 0;
    this.abf = { kegs: [], horses: [], sd: null, tracers: [], pulls: [], smoke: null };
    const st = this.st;
    this.abSpr = {
      horse: [buildSprite(HORSE_A, st, { key: 'ab-horse-a', mats: HORSE_MATS }), buildSprite(HORSE_B, st, { key: 'ab-horse-b', mats: HORSE_MATS })],
      ghost: [buildSprite(HORSE_A, st, { key: 'ab-ghost-a', mats: SPIRIT_MATS }), buildSprite(HORSE_B, st, { key: 'ab-ghost-b', mats: SPIRIT_MATS })],
      keg: buildSprite(KEG, st, { key: 'ab-keg', mats: { k: '#3a2418', b: '#8a5a2b', y: '#c9a64a' } }),
    };
  },
  /** The world's dt under Bullet Time (you keep full speed). */
  worldDt(dt) { return this.btT > 0 ? dt * AB.slow : dt; },
  /** Can't be touched: smoke or the spirit horse. */
  abUntouchable() { return this.smokeT > 0 || this.spiritT > 0; },

  /** Button pressed. Returns true if it fired (a whiff, e.g. Showdown with no one around, costs nothing). */
  useAbility() {
    const A = this.ab;
    if (!A || A.t > 0 || this.phase !== 'play') { if (A && A.t > 0) sfx('deny'); return false; }
    const p = this.p, G = this.gD(), F = this.abf;
    const dir = this.abAim();
    switch (A.id) {
      case 'bullettime': this.btT = A.dur; sfx('bell'); break;
      case 'smoke': {
        this.smokeT = A.dur; F.smoke = { x: p.x, y: p.y };
        for (let i = 0; i < 26; i++) { const a = this.r() * TAU, s = 10 + this.r() * 40; this.part(p.x + Math.cos(a) * 4, p.y - 6 - this.r() * 10, Math.cos(a) * s, Math.sin(a) * s * 0.6 - 10, 0.9 + this.r() * 0.6, i % 3 ? '#9a9aa8' : '#d8d8e0', 2); }
        sfx('dodge'); break;
      }
      case 'lasso': {
        const tx = p.x + dir.x * AB.lasso.to, ty = p.y + dir.y * AB.lasso.to;
        let n = 0;
        for (let i = 0; i < this.enemies.n; i++) {
          const e = this.enemies.items[i]; if (!live(e)) continue;
          const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy) || 1;
          if (d > AB.lasso.range) continue;
          const ang = Math.acos(Math.max(-1, Math.min(1, (dx * dir.x + dy * dir.y) / d)));
          if (ang > AB.lasso.cone) continue;
          n++;
          e.stun = Math.max(e.stun || 0, e.boss ? 0.6 : A.dur + AB.lasso.pull);
          if (!e.boss) F.pulls.push({ e, x0: e.x, y0: e.y, tx: tx + (this.r() - 0.5) * 10, ty: ty + (this.r() - 0.5) * 6, t: 0 });
          const rp = this.ropes.spawn(); if (rp) { rp.e = e; rp.x = e.x; rp.y = e.y; rp.life = 0.5; }
        }
        sfx('lasso');
        if (!n) for (let k = 0; k < 8; k++) this.part(p.x + dir.x * 30, p.y - 8 + dir.y * 30, (this.r() - 0.5) * 30, -this.r() * 20, 0.4, '#c9a64a', 1);
        break;
      }
      case 'gatling': this.gatT = A.dur; if (p.reloadT > 0) { p.reloadT = 0; p.ammo = this.S.cylinder; } sfx('cock'); break;
      case 'keg': F.kegs.push({ x: p.x + dir.x * 10, y: p.y + dir.y * 6, vx: dir.x * AB.keg.speed, vy: dir.y * AB.keg.speed, t: 0, rot: 0, dmg: Math.round(AB.keg.dmg * G) }); sfx('throw'); break;
      case 'stampede': {
        const right = dir.x >= 0, cam = this.cam;
        for (let k = 0; k < AB.stampede.n; k++) {
          const y = Math.max(30, Math.min(this.H - 10, p.y + (k - (AB.stampede.n - 1) / 2) * AB.stampede.gap));
          const x = right ? cam.x - 30 - this.r() * 50 : cam.x + this.w + 30 + this.r() * 50;
          F.horses.push({ x, y, dir: right ? 1 : -1, end: right ? cam.x + this.w + 60 : cam.x - 60, id: (this.t * 1000 | 0) + k, dmg: Math.round(AB.stampede.dmg * G), ph: this.r() });
        }
        this.shakeBy(2); sfx('slam'); break;
      }
      case 'showdown': {
        const list = [];
        for (let i = 0; i < this.enemies.n; i++) { const e = this.enemies.items[i]; if (live(e)) list.push(e); }
        if (!list.length) { sfx('deny'); return false; }
        list.sort((a, b) => b.hp - a.hp);
        const marks = list.slice(0, AB.showdown.n);
        while (marks.length < AB.showdown.n) marks.push(marks[0]); // fewer than 3: the toughest takes the rest
        F.sd = { q: marks, t: 0.35, dmg: Math.round(AB.showdown.mult * G) };
        sfx('cock'); break;
      }
      case 'spirit': this.spiritT = A.dur; sfx('summon'); for (let i = 0; i < 14; i++) this.part(p.x + (this.r() - 0.5) * 20, p.y - this.r() * 16, (this.r() - 0.5) * 40, -10 - this.r() * 30, 0.6, '#bfe8f0', 1); break;
      default: return false;
    }
    A.t = A.cd; A.uses++;
    this.num(p.x, p.y - 36, 0, false, false, false, A.name);
    return true;
  },
  /** Where an ability points: the nearest enemy, else the way you face. */
  abAim() {
    const p = this.p, e = this.nearest(220);
    if (e) { const dx = e.x - p.x, dy = e.y - p.y, l = Math.hypot(dx, dy) || 1; return { x: dx / l, y: dy / l }; }
    return { x: p.face || 1, y: 0 };
  },

  /** Every frame (real time: you're never slowed by your own Bullet Time). */
  abilityTick(dt, alive) {
    const A = this.ab; if (!A) return;
    const p = this.p, F = this.abf, E = this.enemies;
    if (A.t > 0 && this.phase === 'play') A.t = Math.max(0, A.t - dt);
    this.btT = Math.max(0, this.btT - dt); this.smokeT = Math.max(0, this.smokeT - dt); this.gatT = Math.max(0, this.gatT - dt); this.spiritT = Math.max(0, this.spiritT - dt);
    if (!alive) { this.btT = 0; this.spiritT = 0; }
    // lasso pulls
    for (let i = F.pulls.length - 1; i >= 0; i--) {
      const q = F.pulls[i]; q.t += dt; const k = Math.min(1, q.t / AB.lasso.pull), s = k * k * (3 - 2 * k);
      if (q.e.hp > 0) { q.e.x = q.x0 + (q.tx - q.x0) * s; q.e.y = q.y0 + (q.ty - q.y0) * s; q.e.kx = 0; q.e.ky = 0; }
      if (k >= 1) F.pulls.splice(i, 1);
    }
    // powder kegs
    for (let i = F.kegs.length - 1; i >= 0; i--) {
      const g = F.kegs[i]; g.t += dt; g.x += g.vx * dt; g.y += g.vy * dt; g.rot += dt * 14 * Math.sign(g.vx || 1);
      g.x = Math.max(10, Math.min(this.W - 10, g.x)); g.y = Math.max(26, Math.min(this.H - 6, g.y));
      if (this.r() < dt * 20) this.part(g.x, g.y, -g.vx * 0.1, -6, 0.3, this.col.dust, 1);
      let hit = g.t >= AB.keg.roll;
      if (!hit) for (let j = 0; j < E.n; j++) { const e = E.items[j]; if (!live(e) || e.alt > 6) continue; const r = e.rad + 5; if (d2(e.x, e.y, g.x, g.y) < r * r) { hit = true; break; } }
      if (hit) { this.kegBlast(g); F.kegs.splice(i, 1); }
    }
    // stampede
    for (let i = F.horses.length - 1; i >= 0; i--) {
      const h = F.horses[i]; h.x += h.dir * AB.stampede.speed * dt;
      if (this.r() < dt * 12) this.part(h.x - h.dir * 8, h.y, -h.dir * 20, -8, 0.4, this.col.dust, 2);
      for (let j = 0; j < E.n; j++) {
        const e = E.items[j]; if (!live(e) || e.stmp === h.id || e.alt > 8) continue;
        const r = e.rad + 9; if (d2(e.x, e.y, h.x, h.y) >= r * r) continue;
        e.stmp = h.id; this.damageEnemy(e, h.dmg, false, h.dir, 0, 300); if (!e.boss) e.stun = Math.max(e.stun, 0.5);
      }
      if ((h.dir > 0 && h.x > h.end) || (h.dir < 0 && h.x < h.end)) F.horses.splice(i, 1);
    }
    // showdown: 3 shots, one after another, each straight to its mark
    if (F.sd) {
      const S = F.sd; S.t -= dt;
      if (S.t <= 0) {
        let e = S.q.shift();
        while (e && e.hp <= 0 && S.q.length) e = S.q.shift();
        if (e && e.hp > 0) {
          const x0 = p.x + (p.face || 1) * 6, y0 = p.y - 13, x1 = e.x, y1 = e.y - e.hy - e.alt;
          F.tracers.push({ x0, y0, x1, y1, life: 0.2 });
          p.face = e.x >= p.x ? 1 : -1; p.shootT = 0.12;
          this.damageEnemy(e, S.dmg, true, x1 - x0, y1 - y0, 160);
          this.hitstop = Math.max(this.hitstop, 0.04); this.shakeBy(1.4); sfx('gavel');
        }
        S.t = AB.showdown.gap;
        if (!S.q.length) F.sd = null;
      }
    }
    for (let i = F.tracers.length - 1; i >= 0; i--) { F.tracers[i].life -= dt; if (F.tracers[i].life <= 0) F.tracers.splice(i, 1); }
    // spirit horse: trample what you touch
    if (this.spiritT > 0 && alive) {
      const dmg = Math.max(1, Math.round(AB.spirit.dmg * this.gD()));
      for (let j = 0; j < E.n; j++) {
        const e = E.items[j]; if (!live(e) || e.alt > 8 || (e.trT || 0) > this.t) continue;
        const r = e.rad + 12; if (d2(e.x, e.y, p.x, p.y) >= r * r) continue;
        e.trT = this.t + AB.spirit.every; this.damageEnemy(e, dmg, false, e.x - p.x, e.y - p.y, 260);
      }
      if (this.r() < dt * 30) this.part(p.x + (this.r() - 0.5) * 18, p.y - this.r() * 6, -p.vx * 0.2, -14, 0.5, this.r() < 0.5 ? '#bfe8f0' : '#eafaff', 1);
    }
    if (this.smokeT > 0 && this.r() < dt * 20) this.part(p.x + (this.r() - 0.5) * 14, p.y - 4 - this.r() * 14, (this.r() - 0.5) * 10, -8, 0.7, '#9a9aa8', 2);
  },
  kegBlast(g) {
    const E = this.enemies, r = AB.keg.r;
    for (let j = 0; j < E.n; j++) {
      const e = E.items[j]; if (e.hp <= 0 || e.untarget) continue;
      const dx = e.x - g.x, dy = e.y - g.y; if (dx * dx + dy * dy > (r + e.rad) ** 2) continue;
      this.damageEnemy(e, g.dmg, false, dx, dy, 320); if (!e.boss) e.stun = Math.max(e.stun, 0.4);
    }
    for (let k = 0; k < 40; k++) { const a = this.r() * TAU, s = 30 + this.r() * 110; this.part(g.x, g.y - 6, Math.cos(a) * s, Math.sin(a) * s * 0.6 - 20, 0.5 + this.r() * 0.4, k % 3 ? this.col.fire : '#fff27a', 2); }
    for (let k = 0; k < 16; k++) { const a = this.r() * TAU; this.part(g.x + Math.cos(a) * r * 0.6, g.y + Math.sin(a) * r * 0.35, Math.cos(a) * 20, -10, 0.9, '#5a4a3a', 2); }
    this.shakeBy(4.5); this.hitstop = Math.max(this.hitstop, 0.06); sfx('explosion');
    this.abf.boom = { x: g.x, y: g.y, life: 0.3 };
  },

  /* ---------------- drawing ---------------- */
  drawAbilityGround(cx, camX, camY) {
    const F = this.abf; if (!F) return;
    if (this.spiritT > 0) { // the ghost horse under you
      const p = this.p, fr = this.abSpr.ghost[((this.t * 10) | 0) % 2];
      cx.globalAlpha = 0.55 + Math.sin(this.t * 12) * 0.15; drawSprite(cx, fr, p.x - camX, p.y - camY + 3, { flip: (p.face || 1) < 0 }); cx.globalAlpha = 1;
    }
    if (F.boom) { const b = F.boom, k = b.life / 0.3; cx.globalAlpha = k * 0.7; cx.fillStyle = '#fff27a'; cx.beginPath(); cx.ellipse(b.x - camX, b.y - camY, AB.keg.r * (1.2 - k * 0.4), AB.keg.r * 0.55 * (1.2 - k * 0.4), 0, 0, TAU); cx.fill(); cx.globalAlpha = 1; b.life -= 1 / 60; if (b.life <= 0) F.boom = null; }
  },
  drawAbilityTop(cx, camX, camY) {
    const F = this.abf; if (!F) return;
    for (const g of F.kegs) { const s = this.abSpr.keg, x = Math.round(g.x - camX), y = Math.round(g.y - camY - 4); cx.save(); cx.translate(x, y); cx.rotate(g.rot); cx.drawImage(s.c, -(s.w >> 1), -(s.h >> 1)); cx.restore(); if (((this.t * 12) | 0) % 2) R(cx, x - 1, y - 7, 2, 2, '#ff6a3a'); }
    for (const h of F.horses) { const fr = this.abSpr.horse[((this.t * 12 + h.ph * 2) | 0) % 2]; cx.globalAlpha = 0.25; R(cx, h.x - camX - 9, h.y - camY - 1, 18, 2, this.col.shadow); cx.globalAlpha = 1; drawSprite(cx, fr, h.x - camX, h.y - camY, { flip: h.dir < 0 }); }
    if (F.sd) for (const e of F.sd.q) if (e && e.hp > 0) { const x = e.x - camX, y = e.y - camY - e.hy - e.alt; R(cx, x - 6, y, 4, 1, this.col.warn); R(cx, x + 3, y, 4, 1, this.col.warn); R(cx, x, y - 6, 1, 4, this.col.warn); R(cx, x, y + 3, 1, 4, this.col.warn); }
    for (const t of F.tracers) {
      cx.globalAlpha = Math.min(1, t.life / 0.1); cx.strokeStyle = '#fff27a'; cx.lineWidth = 2;
      cx.beginPath(); cx.moveTo(t.x0 - camX, t.y0 - camY); cx.lineTo(t.x1 - camX, t.y1 - camY); cx.stroke(); cx.lineWidth = 1; cx.globalAlpha = 1;
    }
  },
  /** Full-screen tint while Bullet Time runs. */
  drawAbilityTint(cx) {
    if (this.btT > 0) { const k = Math.min(1, this.btT / 0.3); cx.globalAlpha = 0.18 * k; cx.fillStyle = '#3a6aa0'; cx.fillRect(0, 0, this.w, this.h); cx.globalAlpha = 1; }
  },
  /** The ability button next to dash. */
  drawAbilityButton(cx) {
    const A = this.ab, L = this.layout; if (!A || !L.ability) return;
    const C = this.col, b = L.ability, k = A.t / A.cd;
    cx.globalAlpha = 0.9; cx.fillStyle = C.ink; cx.beginPath(); cx.arc(b.x, b.y, b.r + 1, 0, TAU); cx.fill();
    cx.fillStyle = k > 0 ? C.btn : '#5a3a7a'; cx.beginPath(); cx.arc(b.x, b.y, b.r, 0, TAU); cx.fill(); cx.globalAlpha = 1;
    if (k > 0) { cx.globalAlpha = 0.6; cx.fillStyle = C.ink; cx.beginPath(); cx.moveTo(b.x, b.y); cx.arc(b.x, b.y, b.r, -Math.PI / 2, -Math.PI / 2 + k * TAU); cx.closePath(); cx.fill(); cx.globalAlpha = 1; }
    cx.globalAlpha = k > 0 ? 0.5 : 1; drawAbIcon(cx, A.id, b.x - 7, b.y - 7, k > 0 ? C.txt : '#fff27a', 2); cx.globalAlpha = 1;
    if (k <= 0) { cx.strokeStyle = C.gold; cx.beginPath(); cx.arc(b.x, b.y, b.r + 3, 0, TAU); cx.stroke(); }
    else drawText(cx, String(Math.ceil(A.t)), b.x, b.y - 3, { align: 'c', font: 'small', color: C.white, outline: C.ink });
    drawText(cx, 'ABILITY', b.x, b.y + b.r + 3, { align: 'c', font: 'small', color: C.txt, outline: C.ink });
  },
};
