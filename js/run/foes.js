// AI for the map's 18 enemies and 6 bosses (data in data/foes.js).
// Mixed into Stage.prototype (FOE_METHODS). Each enemy has a normal attack
// (no warning) and one telegraphed ability; each boss has a normal attack and
// one ability that evolves over 3 phases, with a new look each phase.
import { FOES, BOSSES2, POISON, SLOW_CAP, PHASE_AT, PHASE_INV, levelScale, AREA_BY_ID } from '../data/foes.js';
import { FOE_ART, BOSS_ART, BOSS_ANCHORS } from '../data/foeart.js';
import { resetPk } from './stage.js';
import { foeHp, bossHp, avgPower } from '../data/balance.js';
import { ELITE, PLAYER } from '../data/enemies.js';
import { buildSprite, drawSprite } from '../engine/pixel.js';
import { drawText } from '../engine/font.js';
import { glow } from '../engine/fx.js';
import { sfx } from '../engine/audio.js';

const DEFS = Object.fromEntries(Object.entries(FOES).map(([k, d]) => [k, { ...d, v2: true, hitstop: d.tier === 'slow' ? 0.03 : 0.015 }]));
const BDEFS = Object.fromEntries(Object.entries(BOSSES2).map(([k, d]) => [k, { ...d, v2: true, mass: 40 }]));
const TAU = Math.PI * 2;
const rnd = (s, v) => (Array.isArray(v) ? v[0] + s.r() * (v[1] - v[0]) : v);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const R = (cx, x, y, w, h, c) => { cx.fillStyle = c; cx.fillRect(x | 0, y | 0, w | 0, h | 0); };
function ring(cx, x, y, r, c, step = 1, sy = 1) { cx.fillStyle = c; const n = Math.max(12, Math.round(r * 6.3 / step)); for (let i = 0; i < n; i++) { const a = i / n * TAU; cx.fillRect(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r * sy), 1, 1); } }
function ellipse(cx, x, y, rx, ry, c) { cx.fillStyle = c; for (let dy = -ry; dy <= ry; dy++) { const hw = Math.floor(rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry))) + 0.3); cx.fillRect((x - hw) | 0, (y + dy) | 0, hw * 2 + 1, 1); } }
const onScreen = (s, e, m = 4) => { const x = e.x - s.cam.x, y = e.y - s.cam.y; return x > m && x < s.w - m && y > m && y < s.h - m + 10; };
const mv = { x: 0, y: 0 };
const D = (e, v) => Math.max(1, Math.round(v * e.k));
const HEAT0 = { hp: 1, dmg: 1, speed: 1 };

/* ---------------- art ---------------- */
function foeSprites(s, id) {
  s.foeArt = s.foeArt || {};
  if (s.foeArt[id]) return s.foeArt[id];
  const A = FOE_ART[id], st = s.st, out = {};
  for (const [k, fr] of Object.entries(A.sets)) out[k] = {
    n: fr.map((f, i) => buildSprite(f, st, { key: `fo-${id}-${k}${i}`, mats: A.mats, outline: A.outline ?? st.enemyOutline })),
    e: fr.map((f, i) => buildSprite(f, st, { key: `fo-${id}-${k}${i}-el`, mats: A.mats, outline: '#ffd23a' })),
  };
  return (s.foeArt[id] = out);
}
function bossSprites(s, id) {
  s.bossArt = s.bossArt || {};
  if (s.bossArt[id]) return s.bossArt[id];
  const st = s.st;
  return (s.bossArt[id] = BOSS_ART[id].map((P, ph) => {
    const out = {};
    for (const [k, fr] of Object.entries(P.sets)) out[k] = { n: fr.map((f, i) => buildSprite(f, st, { key: `bo-${id}-${ph}-${k}${i}`, mats: P.mats, outline: st.enemyOutline })) };
    return out;
  }));
}
/** Boss body size from its current frame: box hitbox, contact radius, anchors. */
function sizeBoss(e) {
  const f = e.fr[0];
  e.bw = f.w; e.bh = f.h; e.hw = Math.round(f.w * 0.38); e.hh = Math.round(f.h * 0.4); e.hy = Math.round(f.h * 0.45);
  e.rad = Math.max(e.def.radius, Math.round(Math.min(e.hw, e.hh) * 0.9));
  e.anc = BOSS_ANCHORS[e.type][e.phase - 1];
}
/** World point of a named boss anchor (gun, stack, lamp, head), mirrored with facing. */
export function bossAt(e, key, face = e.face) {
  const a = e.anc && e.anc[key]; if (!a) return { x: e.x, y: e.y - e.hy };
  return { x: e.x + face * (a[0] + 1 - (e.bw >> 1)), y: e.y + a[1] + 1 - e.bh };
}
function look(e, name) {
  const set = e.sets[name] || e.sets.walk;
  e.fr = e.elite && set.e ? set.e : set.n;
}

/* ---------------- shared moves ---------------- */
function moveFoe(s, e, dt, dx, dy, dist, spd) {
  const d = e.def;
  switch (d.move) {
    case 'chase': mv.x = dx / dist * spd; mv.y = dy / dist * spd; if (e.type === 'coyote' || e.type === 'hellhound') { const k = 0.85 + Math.sin(e.ph * 3) * 0.25; mv.x *= k; mv.y *= k; } break;
    case 'keep': case 'float': {
      const [near, far] = d.keep;
      if (dist > far) { mv.x = dx / dist * spd; mv.y = dy / dist * spd; }
      else if (dist < near) { mv.x = -dx / dist * spd; mv.y = -dy / dist * spd; }
      else { mv.x = -dy / dist * spd * 0.55 * e.side; mv.y = dx / dist * spd * 0.55 * e.side; if (s.r() < dt * 0.4) e.side = -e.side; }
      if (d.move === 'float') mv.y += Math.sin(e.ph * 2.2) * 14;
      if (d.stagger) { mv.x += Math.sin(e.ph * 3.1) * 16; mv.y += Math.cos(e.ph * 2.3) * 10; }
      if (d.jerky && (e.ph % 0.45) > 0.3) { mv.x = 0; mv.y = 0; }
      break;
    }
    case 'plant': {
      const [, far] = d.keep;
      if (dist < d.near) { mv.x = -dx / dist * spd; mv.y = -dy / dist * spd; }
      else if (dist > far) { mv.x = dx / dist * spd * 0.6; mv.y = dy / dist * spd * 0.6; }
      break;
    }
    case 'fly': {
      const zig = Math.sin(e.ph * (d.jitter ? 11 : 4) + e.side) * (d.jitter ? 1.1 : 0.8);
      const ux = dx / dist, uy = dy / dist;
      mv.x = (ux - uy * zig) * spd; mv.y = (uy + ux * zig) * spd;
      if (d.jitter && ((e.ph * 4) | 0) % 3 === 0) { mv.x *= 0.2; mv.y *= 0.2; }
      break;
    }
  }
}

/** Enemy bullet with a look (+ homing, poison, knockback...). */
function fire(s, src, x, y, a, speed, dmg, lookName, o = {}) {
  s.shoot(x, y, a, speed, dmg, !!o.big);
  const q = s.ebullets.items[s.ebullets.n - 1];
  if (!q || q.x !== x) return null;
  q.look = lookName; q.src = src; q.home = o.home || 0; q.knock = o.knock || 0; q.poison = o.poison || 0; q.r = o.r || 0; q.burst = o.burst || null;
  return q;
}
/** Lobbed / delayed ground strike: lands after flight, goes off after fuse. */
function strike(s, src, lookName, sx, sy, tx, ty, flight, fuse, r, dmg, extra = null, noRing = false) {
  const z = s.hazards.spawn(); if (!z) return null;
  z.owner = 'e'; z.kind = 'foe'; z.look = lookName; z.src = src; z.sx = sx; z.sy = sy;
  z.x = clamp(tx, 10, s.W - 10); z.y = clamp(ty, 20, s.H - 6); z.t = 0; z.flight = flight; z.fuse = fuse; z.r = r; z.dmg = dmg; z.extra = extra; z.noRing = noRing; z.done = false;
  return z;
}
function hurtP(s, dmg, x, y, src, soft = false) {
  const p = s.p;
  if (s.phase !== 'play' || p.inv > 0 || p.rollT > 0) return false;
  s.hurtPlayer(dmg, x, y, soft, src);
  return true;
}
function wave(s, src, x, y, max, grow, dmg, kind, extra = {}) {
  (s.shocks || (s.shocks = [])).push({ x, y, r: 2, max, speed: max / grow, dmg, kind, src, hit: false, ...extra });
}
function aimAt(s, x, y) { const p = s.p; return Math.atan2(p.y - 9 - y, p.x - x); }
const muzzle = (e) => ({ x: e.x + e.face * 9, y: e.y - Math.round(e.hy * 1.1) });

/* ---------------- normal attacks ---------------- */
function normalAttack(s, e, play, dist) {
  const A = e.def.attack;
  if (A.kind === 'touch' || !play) return;
  if (e.cd > 0 && !e.forceAtk) return;
  const forced = e.forceAtk; e.forceAtk = false;
  const p = s.p;
  if (!forced && (!onScreen(s, e, 6) || dist > (A.range || 190))) return;
  e.cd = A.every * (0.9 + s.r() * 0.2);
  e.face = p.x >= e.x ? 1 : -1;
  if (A.kind === 'shot') {
    const m = muzzle(e), a = aimAt(s, m.x, m.y);
    fire(s, e.type, m.x, m.y, a, A.speed * (e.elite ? 1.1 : 1), D(e, A.dmg), A.look, { home: A.home, big: A.look === 'rock' || A.look === 'rifle' });
    e.shootT = 0.22; sfx(A.look === 'pistol' || A.look === 'rifle' || A.look === 'bone' || A.look === 'spectral' ? 'eshot' : 'throw');
  } else if (A.kind === 'melee') {
    e.swingT = 0.28;
    for (let k = 0; k < 6; k++) { const a = Math.atan2(p.y - e.y, p.x - e.x) + (k - 2.5) * 0.25; s.part(e.x + Math.cos(a) * A.range, e.y - 6 + Math.sin(a) * A.range * 0.6, Math.cos(a) * 30, Math.sin(a) * 20, 0.2, s.col.white, 1); }
    if (dist < A.range + PLAYER.radius + 4) hurtP(s, D(e, A.dmg), e.x, e.y, e.type);
    sfx('slam');
  } else if (A.kind === 'lob') {
    s.throwDynamite('e', e.x, e.y - 18, p.x, p.y, A.flight, A.fuse, A.r, D(e, A.dmg));
    const z = s.hazards.items[s.hazards.n - 1]; if (z) z.src = e.type;
    e.shootT = 0.3;
  }
}

/* ---------------- abilities ---------------- */
// start(s, e, dist, force) -> true if it began; run(s, e, dt, play, dx, dy, dist) -> true while busy
const AB = {
  fan: {
    start(s, e, dist, f) { if (!f && (dist > 180 || !onScreen(s, e, 10))) return false; e.st = 'aim'; e.wt = e.def.ability.windup; e.tele = true; look(e, 'idle'); sfx('cock'); return true; },
    run(s, e, dt) {
      e.wt -= dt; e.face = s.p.x >= e.x ? 1 : -1;
      if (e.wt > 0) return true;
      const B = e.def.ability, m = muzzle(e), a = aimAt(s, m.x, m.y), n = e.elite ? B.nElite : B.n;
      for (let k = 0; k < n; k++) fire(s, e.type, m.x, m.y, a + (k - (n - 1) / 2) * B.spread, e.def.attack.speed, D(e, e.def.attack.dmg), 'pistol');
      sfx('eshot'); e.shootT = 0.3; return false;
    },
  },
  lunge: {
    start(s, e, dist, f) { const B = e.def.ability; if (!f && (dist > B.range || dist < 12)) return false; e.st = 'crouch'; e.wt = B.windup; e.tele = true; e.tx = (s.p.x - e.x) / dist; e.ty = (s.p.y - e.y) / dist; look(e, 'crouch'); return true; },
    run(s, e, dt, play, dx, dy, dist) {
      const B = e.def.ability; e.wt -= dt;
      if (e.st === 'crouch') { if (e.wt <= 0) { e.st = 'leap'; e.wt = B.dur; e.tele = false; e.hitOnce = false; look(e, 'leap'); sfx('lunge'); } return true; }
      mv.x = e.tx * B.speed; mv.y = e.ty * B.speed;
      if (!e.hitOnce && dist < e.rad + PLAYER.radius + 2 && hurtP(s, D(e, B.dmg), e.x, e.y, e.type)) e.hitOnce = true;
      if (s.r() < dt * 40) s.part(e.x, e.y, -mv.x * 0.1, -8, 0.3, s.col.dust, 1);
      return e.wt > 0;
    },
  },
  bundle: {
    start(s, e, dist, f) { if (!f && (dist > 200 || !onScreen(s, e, 10))) return false; e.st = 'wind'; e.wt = e.def.ability.windup; e.tele = true; look(e, 'bundle'); sfx('cock'); return true; },
    run(s, e, dt) {
      e.wt -= dt; e.face = s.p.x >= e.x ? 1 : -1;
      if (e.wt > 0) return true;
      const B = e.def.ability;
      s.throwDynamite('e', e.x, e.y - 22, s.p.x, s.p.y, B.flight, B.fuse, B.r, D(e, B.dmg), 'dynbig');
      const z = s.hazards.items[s.hazards.n - 1]; if (z) z.src = e.type + ' BUNDLE';
      return false;
    },
  },
  roll: {
    start(s, e, dist, f) { const B = e.def.ability; if (!f && dist > B.range) return false; e.st = 'curl'; e.wt = B.windup; e.tele = true; look(e, 'curl'); sfx('spin'); return true; },
    run(s, e, dt, play, dx, dy, dist) {
      const B = e.def.ability; e.wt -= dt;
      if (e.st === 'curl') {
        e.x += (s.r() - 0.5) * 1.2;
        if (e.wt <= 0) { e.st = 'roll'; e.wt = B.maxT; e.n = B.bounces; e.armored = true; e.tele = false; e.hitCd = 0; const a = Math.atan2(s.p.y - e.y, s.p.x - e.x); e.tx = Math.cos(a); e.ty = Math.sin(a); look(e, 'roll'); sfx('lunge'); }
        return true;
      }
      mv.x = e.tx * B.speed; mv.y = e.ty * B.speed; e.ph += dt * 3; e.hitCd -= dt;
      if (e.hitCd <= 0 && dist < e.rad + PLAYER.radius + 2 && hurtP(s, D(e, B.dmg), e.x, e.y, e.type + ' ROLL')) e.hitCd = 0.5;
      if (s.r() < dt * 30) s.part(e.x - e.tx * 6, e.y, -e.tx * 20, -10, 0.3, s.col.dustDk, 1);
      const nx = e.x + mv.x * dt, ny = e.y + mv.y * dt, hitX = nx < 14 || nx > s.W - 14, hitY = ny < 30 || ny > s.H - 8;
      if (hitX || hitY) {
        s.shakeBy(1.2); sfx('bonk');
        if (e.n-- <= 0) { e.armored = false; return false; }
        const a = Math.atan2(s.p.y - e.y, s.p.x - e.x); e.tx = Math.cos(a); e.ty = Math.sin(a); // re-aim at you after each bounce
        if (hitX && Math.sign(e.tx) === Math.sign(nx - s.W / 2)) e.tx = -e.tx;
        if (hitY && Math.sign(e.ty) === Math.sign(ny - s.H / 2)) e.ty = -e.ty;
        mv.x = e.tx * B.speed; mv.y = e.ty * B.speed;
      }
      if (e.wt <= 0) { e.armored = false; return false; }
      return true;
    },
  },
  spit: {
    start(s, e, dist, f) { const B = e.def.ability; if (!f && (dist < B.range[0] || dist > B.range[1])) return false; e.st = 'rear'; e.wt = B.windup; e.tele = true; look(e, 'rear'); return true; },
    run(s, e, dt) {
      e.wt -= dt; e.face = s.p.x >= e.x ? 1 : -1;
      if (e.wt > 0) return true;
      const B = e.def.ability;
      strike(s, e.type + ' SPIT', 'glob', e.x + e.face * 6, e.y - 8, s.p.x, s.p.y, B.flight, 0, B.r, D(e, B.dmg), { poison: 1, zone: { kind: 'venom', r: B.puddle.r, life: B.puddle.life } });
      sfx('spit'); return false;
    },
  },
  deadeye: {
    start(s, e, dist, f) { if (!f && (dist > 260 || !onScreen(s, e, 4))) return false; e.st = 'track'; e.wt = e.def.ability.track; e.tele = true; look(e, 'aim'); sfx('cock'); return true; },
    run(s, e, dt) {
      const B = e.def.ability; e.wt -= dt;
      const m = { x: e.x + e.face * 16, y: e.y - 12 };
      if (e.st === 'track') { e.face = s.p.x >= e.x ? 1 : -1; e.ang = aimAt(s, m.x, m.y); if (e.wt <= 0) { e.st = 'lock'; e.wt = B.lock; } return true; }
      if (e.wt > 0) return true;
      fire(s, e.type + ' DEADEYE', m.x, m.y, e.ang, B.speed, D(e, B.dmg), 'rifle', { big: true, knock: B.knock });
      sfx('eshot'); s.shakeBy(1.5); e.shootT = 0.3; return false;
    },
  },
  fade: {
    start(s, e, dist, f) { if (!f && !onScreen(s, e, 4)) return false; e.st = 'gone'; e.wt = e.def.ability.gone; e.hidden = true; e.untarget = true; for (let k = 0; k < 10; k++) s.part(e.x, e.y - 10, (s.r() - 0.5) * 40, -s.r() * 30, 0.5, '#7dffb0', 1); return true; },
    run(s, e, dt) {
      const B = e.def.ability, p = s.p; e.wt -= dt;
      if (e.st === 'gone') {
        if (e.wt <= 0) {
          const behind = Math.atan2(-(p.face || 1) * 0, -(p.face || 1)), a = behind + (s.r() - 0.5) * 2.2, r = rnd(s, B.dist);
          e.sx = clamp(p.x + Math.cos(a) * r, 14, s.W - 14); e.sy = clamp(p.y + Math.sin(a) * r * 0.7, 30, s.H - 8);
          e.st = 'shimmer'; e.wt = B.shimmer;
        }
        return true;
      }
      if (e.st === 'shimmer') { if (e.wt <= 0) { e.x = e.sx; e.y = e.sy; e.hidden = false; e.untarget = false; e.st = 'volley'; e.n = B.shots; e.wt = 0; look(e, 'shoot'); } return true; }
      if (e.wt <= 0) {
        e.face = p.x >= e.x ? 1 : -1; const m = muzzle(e);
        fire(s, e.type + ' FADE', m.x, m.y, aimAt(s, m.x, m.y), e.def.attack.speed, D(e, e.def.attack.dmg), 'spectral', { home: e.def.attack.home });
        sfx('eshot'); e.wt = B.gap; if (--e.n <= 0) return false;
      }
      return true;
    },
  },
  grab: {
    start(s, e, dist, f) { const B = e.def.ability; if (!f && dist > B.range + 8) return false; e.st = 'reach'; e.wt = B.windup; e.tele = true; e.sx = s.p.x; e.sy = s.p.y; look(e, 'reach'); return true; },
    run(s, e, dt) {
      const B = e.def.ability; e.wt -= dt;
      if (e.wt > 0) return true;
      const p = s.p;
      for (let k = 0; k < 6; k++) s.part(e.sx + (s.r() - 0.5) * 6, e.sy, 0, -30 - s.r() * 20, 0.35, '#8fa070', 1);
      if (Math.hypot(p.x - e.sx, p.y - e.sy) < 10 && s.phase === 'play') { s.tickHurt(D(e, B.dmg), e.type + ' GRAB'); s.addSlow(B.slow, B.dur); sfx('bonk'); }
      return false;
    },
  },
  opengrave: {
    start(s, e, dist, f) { if (!f && (dist > 200 || !onScreen(s, e, 4))) return false; e.st = 'stab'; e.wt = 0.3; e.tele = true; look(e, 'stab'); const B = e.def.ability; strike(s, e.type + ' GRAVE', 'grave', s.p.x, s.p.y, s.p.x, s.p.y, 0, B.warn, B.r, D(e, B.dmg), { pit: B.pit }, true); sfx('slam'); return true; },
    run(s, e, dt) { e.wt -= dt; return e.wt > 0; },
  },
  tunnel: {
    start(s, e, dist, f) { if (!f && dist < 30) return false; e.st = 'under'; e.wt = e.def.ability.maxT; e.hidden = true; e.untarget = true; for (let k = 0; k < 10; k++) s.part(e.x, e.y, (s.r() - 0.5) * 50, -s.r() * 30, 0.4, s.col.dustDk, 2); sfx('bonk'); return true; },
    run(s, e, dt, play, dx, dy, dist) {
      const B = e.def.ability; e.wt -= dt;
      if (e.st === 'under') {
        mv.x = dx / dist * B.speed; mv.y = dy / dist * B.speed;
        if (s.r() < dt * 30) s.part(e.x + (s.r() - 0.5) * 6, e.y, (s.r() - 0.5) * 10, -12, 0.6, s.col.dustDk, 2);
        if (e.wt <= 0 || dist < 6) { e.st = 'pop'; e.wt = B.warn; e.sx = e.x; e.sy = e.y; }
        return true;
      }
      if (e.wt > 0) { e.x = e.sx + (s.r() - 0.5) * 1.5; return true; }
      e.hidden = false; e.untarget = false; look(e, 'swing'); e.swingT = 0.3;
      s.shakeBy(1.6); sfx('slam');
      for (let k = 0; k < 14; k++) { const a = s.r() * TAU; s.part(e.x, e.y - 3, Math.cos(a) * 60, Math.sin(a) * 40 - 20, 0.5, s.col.dustDk, 2); }
      const p = s.p, d2 = Math.hypot(p.x - e.x, p.y - e.y);
      if (d2 < B.r + PLAYER.radius && hurtP(s, D(e, B.dmg), e.x, e.y, e.type + ' AMBUSH')) { p.vx += (p.x - e.x) / (d2 || 1) * B.knock; p.vy += (p.y - e.y) / (d2 || 1) * B.knock; }
      return false;
    },
  },
  screech: {
    start(s, e, dist, f) { if (!f && (dist > 120 || !onScreen(s, e, 6))) return false; e.st = 'flare'; e.wt = e.def.ability.windup; e.tele = true; look(e, 'screech'); return true; },
    run(s, e, dt) {
      e.wt -= dt; if (e.wt > 0) return true;
      const B = e.def.ability;
      wave(s, e.type + ' SCREECH', e.x, e.y - e.alt - 4, B.r, 0.35, D(e, B.dmg), 'screech', { blur: B.dur, sy: 1 });
      sfx('screech'); return false;
    },
  },
  quake: {
    start(s, e, dist, f) { if (!f && (dist > 170 || !onScreen(s, e, 4))) return false; e.st = 'fists'; e.wt = e.def.ability.windup; e.tele = true; look(e, 'stomp'); return true; },
    run(s, e, dt) {
      const B = e.def.ability; e.wt -= dt;
      if (e.st === 'fists') {
        if (e.wt <= 0) {
          e.st = 'slam'; e.wt = 0.45; e.tele = false; look(e, 'slam');
          wave(s, e.type + ' QUAKE', e.x, e.y, B.r, B.grow, D(e, B.dmg), 'shock');
          s.shakeBy(3); sfx('slam');
          for (let k = 0; k < B.rocks; k++) { const a = s.r() * TAU, r = 10 + s.r() * 30; strike(s, e.type + ' ROCKFALL', 'rock', 0, 0, s.p.x + Math.cos(a) * r, s.p.y + Math.sin(a) * r * 0.7, 0, B.rockWarn, B.rockR, D(e, B.rockDmg), null, true); }
        }
        return true;
      }
      return e.wt > 0;
    },
  },
  firewater: {
    start(s, e, dist, f) { if (!f && (dist > 200 || !onScreen(s, e, 10))) return false; e.st = 'swig'; e.wt = e.def.ability.windup; e.tele = true; look(e, 'swig'); return true; },
    run(s, e, dt) {
      e.wt -= dt; e.face = s.p.x >= e.x ? 1 : -1; if (e.wt > 0) return true;
      const B = e.def.ability;
      strike(s, e.type + ' FIREWATER', 'jug', e.x + e.face * 6, e.y - 20, s.p.x, s.p.y, B.flight, 0, B.r, D(e, B.dmg), { zone: { kind: 'fire', r: B.fire.r, life: B.fire.life, dmg: D(e, B.fire.dmg) } });
      look(e, 'throw'); e.shootT = 0.3; sfx('throw'); return false;
    },
  },
  bloodsuck: {
    start(s, e, dist, f) { const B = e.def.ability; if (!f && dist > B.range) return false; e.st = 'buzz'; e.wt = B.windup; e.tele = true; return true; },
    run(s, e, dt, play, dx, dy, dist) {
      const B = e.def.ability, p = s.p; e.wt -= dt;
      if (e.st === 'buzz') {
        mv.x = dx / dist * e.speed * 0.4; mv.y = dy / dist * e.speed * 0.4;
        if (e.wt <= 0) { if (dist > B.range + 14 || s.phase !== 'play') return false; e.st = 'latch'; e.wt = B.dur; e.tele = false; e.n = 0; e.ox = clamp(e.x - p.x, -6, 6); look(e, 'latch'); sfx('bonk'); }
        return true;
      }
      e.x = p.x + e.ox; e.y = p.y - 1; e.alt = 12; e.n -= dt;
      if (e.n <= 0) { e.n = B.tick; const d = D(e, B.dmg); s.tickHurt(d, e.type + ' BLOODSUCK'); e.hp = Math.min(e.maxHp, e.hp + d); s.part(p.x, p.y - 12, 0, -20, 0.4, '#c0283a', 1); }
      if (e.wt <= 0 || s.phase !== 'play') { look(e, 'walk'); e.kx = (s.r() - 0.5) * 200; e.ky = -120; return false; }
      return true;
    },
  },
  deathroll: {
    start(s, e, dist, f) { const B = e.def.ability; if (!f && dist > B.dist + 20) return false; e.st = 'jaws'; e.wt = B.windup; e.tele = true; e.tx = (s.p.x - e.x) / dist; e.ty = (s.p.y - e.y) / dist; look(e, 'open'); e.face = e.tx >= 0 ? 1 : -1; return true; },
    run(s, e, dt, play, dx, dy, dist) {
      const B = e.def.ability, p = s.p; e.wt -= dt;
      if (e.st === 'jaws') { if (e.wt <= 0) { e.st = 'lunge'; e.wt = B.dist / B.speed; e.tele = false; sfx('lunge'); } return true; }
      if (e.st === 'lunge') {
        mv.x = e.tx * B.speed; mv.y = e.ty * B.speed;
        if (dist < e.rad + PLAYER.radius + 3 && s.phase === 'play' && p.inv <= 0) { hurtP(s, D(e, B.dmg), e.x, e.y, e.type + ' DEATH ROLL'); e.st = 'roll'; e.wt = B.hold; p.grabT = B.hold; sfx('slam'); }
        return e.wt > 0;
      }
      e.x = p.x - e.face * 10; e.y = p.y + 1; e.ph += dt * 6;
      if (e.wt <= 0) { const a = Math.atan2(p.y - e.y, p.x - e.x) || 0; p.vx += Math.cos(a) * B.toss; p.vy += Math.sin(a) * B.toss; p.grabT = 0; look(e, 'walk'); return false; }
      return true;
    },
  },
  crossdraw: {
    start(s, e, dist, f) { if (!f && (dist > 190 || !onScreen(s, e, 10))) return false; e.st = 'cross'; e.wt = e.def.ability.windup; e.tele = true; look(e, 'cross'); sfx('cock'); return true; },
    run(s, e, dt) {
      e.wt -= dt; e.face = s.p.x >= e.x ? 1 : -1; if (e.wt > 0) return true;
      const B = e.def.ability, m = muzzle(e), a = aimAt(s, m.x, m.y), A = e.def.attack;
      for (const off of [-B.aim, B.aim, -B.side, B.side]) fire(s, e.type + " DEAD MAN'S DRAW", m.x, m.y, a + off, A.speed, D(e, A.dmg), 'bone');
      sfx('eshot'); e.shootT = 0.3; return false;
    },
  },
  firedash: {
    start(s, e, dist, f) { const B = e.def.ability; if (!f && dist > B.range) return false; e.st = 'flare'; e.wt = B.windup; e.tele = true; e.tx = (s.p.x - e.x) / dist; e.ty = (s.p.y - e.y) / dist; look(e, 'flare'); return true; },
    run(s, e, dt, play, dx, dy, dist) {
      const B = e.def.ability; e.wt -= dt;
      if (e.st === 'flare') { if (e.wt <= 0) { e.st = 'dash'; e.wt = B.dur; e.tele = false; e.hitOnce = false; e.n = 0; look(e, 'walk'); sfx('lunge'); } return true; }
      mv.x = e.tx * B.speed; mv.y = e.ty * B.speed; e.ph += dt * 2;
      if (!e.hitOnce && dist < e.rad + PLAYER.radius + 2 && hurtP(s, D(e, B.dmg), e.x, e.y, e.type + ' FIRE DASH')) e.hitOnce = true;
      e.n -= B.speed * dt; if (e.n <= 0) { e.n = 9; s.zone('fire', e.x, e.y, B.fire.r, B.fire.life, D(e, B.fire.dmg), e.type + ' FIRE TRAIL'); }
      return e.wt > 0;
    },
  },
  stinger: {
    start(s, e, dist, f) { const B = e.def.ability; if (!f && dist > B.reach) return false; e.st = 'sting'; e.wt = B.warn; e.tele = true; look(e, 'sting'); strike(s, e.type + ' STINGER', 'sting', s.p.x, s.p.y, s.p.x, s.p.y, 0, B.warn, B.r, D(e, B.dmg), { poison: B.poison }, true); return true; },
    run(s, e, dt) { e.wt -= dt; if (e.wt <= 0) { s.shakeBy(1.4); sfx('slam'); return false; } return true; },
  },
};

/* ---------------- bosses ---------------- */
const BOSS = {
  bart: {
    enter(s, e) { e.x = s.W / 2; e.y = s.p.y - 90; },
    move(s, e, dt, dx, dy, dist, spd) {
      const want = 100, sgn = dist > want ? 1 : dist < want - 30 ? -1 : 0;
      mv.x = dx / dist * spd * sgn - dy / dist * spd * 0.6 * e.side; mv.y = dy / dist * spd * sgn + dx / dist * spd * 0.6 * e.side;
      if (s.r() < dt * 0.5) e.side = -e.side;
    },
    attack(s, e) { e.burst = e.def.attack.n[e.phase - 1]; e.bt = 0; },
    ability(s, e) {
      const B = e.def.ability, m = bossAt(e, 'gun'), p = s.p;
      e.lines = [];
      if (e.phase === 1) { e.lines.push({ a: aimAt(s, m.x, m.y), lock: 0 }); e.st = 'quick'; e.wt = B.windup; }
      else if (e.phase === 2) {
        const a = aimAt(s, m.x, m.y), mvx = p.vx, mvy = p.vy, sp = Math.hypot(mvx, mvy);
        const lead = sp > 10 ? Math.atan2(p.y + mvy * 0.5 - 9 - m.y, p.x + mvx * 0.5 - m.x) : a + (s.r() < 0.5 ? 0.25 : -0.25);
        e.lines.push({ a, lock: 0 }, { a: lead, lock: 0 }); e.st = 'quick'; e.wt = B.windup;
      } else { e.st = 'noon'; e.wt = 0; e.n = 0; s.dimT = 3; sfx('whistle'); s.banner = { text: 'HIGH NOON', sub: '', t: 0, dur: 1.2, small: true }; }
      sfx('cock');
      return true;
    },
    run(s, e, dt) {
      const B = e.def.ability, m = bossAt(e, 'gun');
      e.wt -= dt;
      if (e.st === 'quick') {
        if (e.wt > 0) return true;
        for (const l of e.lines) fire(s, 'bart ' + B.names[e.phase - 1], m.x, m.y, l.a, B.speed, D(e, B.dmg), 'pistol', { big: true });
        sfx('eshot'); s.shakeBy(2); e.lines = null; e.shootT = 0.3; return false;
      }
      // High Noon: 5 lines lock on one after another, then each fires in turn
      const N = B.noon;
      s.dimT = Math.max(s.dimT || 0, 0.3);
      if (e.n < N.n) { if (e.wt <= 0) { e.lines.push({ a: aimAt(s, m.x, m.y), lock: 1 }); e.n++; e.wt = N.gap; sfx('cock'); } return true; }
      if (e.n === N.n) { if (e.wt <= 0) { e.n++; e.k2 = 0; e.wt = 0.35; } return true; }
      if (e.wt <= 0) {
        const l = e.lines[e.k2++]; if (l) { fire(s, 'bart HIGH NOON', m.x, m.y, l.a, B.speed, D(e, B.dmg), 'pistol', { big: true }); l.done = true; sfx('eshot'); s.shakeBy(1.5); e.shootT = 0.2; }
        e.wt = N.gap;
        if (e.k2 >= e.lines.length) { e.lines = null; return false; }
      }
      return true;
    },
    tick(s, e, dt) { // burst stream (normal attack)
      if (!e.burst) return;
      e.bt -= dt; if (e.bt > 0) return;
      const A = e.def.attack, m = bossAt(e, 'gun');
      fire(s, 'bart REVOLVER', m.x, m.y, aimAt(s, m.x, m.y) + (s.r() - 0.5) * 0.12, A.speed, D(e, A.dmg), 'pistol');
      sfx('eshot'); e.burst--; e.bt = A.gap; e.shootT = 0.15;
    },
  },
  kate: {
    enter(s, e) { e.x = s.W / 2 + 60; e.y = s.p.y - 80; },
    move(s, e, dt, dx, dy, dist, spd) { const want = 130, sgn = dist > want ? 1 : dist < want - 30 ? -1 : 0; mv.x = dx / dist * spd * sgn + Math.sin(e.ph * 0.7) * spd * 0.5; mv.y = dy / dist * spd * sgn; },
    attack(s, e) {
      const A = e.def.attack, m = bossAt(e, 'gun');
      fire(s, 'kate CANNON SHOT', m.x, m.y, aimAt(s, m.x, m.y), A.speed, D(e, A.dmg), 'cannon', { big: true, r: A.r });
      sfx('explosion'); s.shakeBy(1.2); e.shootT = 0.3;
    },
    ability(s, e) {
      const B = e.def.ability, p = s.p, src = 'kate ' + B.names[e.phase - 1], dmg = D(e, B.dmg);
      if (e.phase === 1) {
        strike(s, src, 'mortar', 0, 0, p.x, p.y, 0, B.warn, B.r, dmg);
        for (let k = 0; k < 2; k++) { const a = s.r() * TAU; strike(s, src, 'mortar', 0, 0, p.x + Math.cos(a) * 30, p.y + Math.sin(a) * 20, 0, B.warn, B.r, dmg); }
      } else if (e.phase === 2) {
        const W = B.walk, a = Math.atan2(p.y - e.y, p.x - e.x);
        for (let k = 0; k < W.n; k++) { const back = (W.n - 1 - k) * W.step; strike(s, src, 'mortar', 0, 0, p.x - Math.cos(a) * back, p.y - Math.sin(a) * back * 0.8, 0, B.warn + k * W.gap, B.r, dmg); }
      } else {
        const S = B.storm;
        strike(s, src, 'mortar', 0, 0, p.x, p.y, 0, B.warn, B.r, dmg, { shards: S.shards, shardDmg: D(e, S.shardDmg), shardSpeed: S.shardSpeed });
        for (let k = 0; k < S.n; k++) { const a = k / S.n * TAU; strike(s, src, 'mortar', 0, 0, p.x + Math.cos(a) * S.ring, p.y + Math.sin(a) * S.ring * 0.7, 0, B.warn + 0.1, B.r, dmg, { shards: S.shards, shardDmg: D(e, S.shardDmg), shardSpeed: S.shardSpeed }); }
      }
      e.st = 'tilt'; e.wt = 0.5; e.shootT = 0.5; sfx('explosion'); s.shakeBy(1.5);
      return true;
    },
    run(s, e, dt) { e.wt -= dt; return e.wt > 0; },
  },
  undertaker: {
    enter(s, e) { e.x = s.W / 2; e.y = s.p.y - 90; },
    move(s, e, dt, dx, dy, dist, spd) {
      const Rg = s.ring;
      if (Rg) { // stay outside the ring: your shots at him break the stones in between
        const ox = e.x - Rg.x, oy = e.y - Rg.y, od = Math.hypot(ox, oy / 0.7) || 1, want = Rg.r + 45;
        if (Math.abs(od - want) > 4) { const sg = od < want ? 1 : -1; mv.x = ox / od * spd * 1.6 * sg; mv.y = oy / od * spd * 1.6 * sg; }
        e.face = dx > 0 ? 1 : -1; return;
      }
      if (dist > 40) { mv.x = dx / dist * spd; mv.y = dy / dist * spd; }
    },
    attack(s, e) {
      const A = e.def.attack, m = bossAt(e, 'gun'), a = aimAt(s, m.x, m.y);
      for (let k = 0; k < A.n; k++) fire(s, 'undertaker BONE TOSS', m.x, m.y, a + (k - (A.n - 1) / 2) * A.spread, A.speed, D(e, A.dmg), 'bone');
      sfx('throw'); e.shootT = 0.3;
    },
    ability(s, e) { // DEATH KNELL: bell tolls drop tombstones on you; P2 they crack into bone shards; P3 a ring of stones buries you
      const B = e.def.ability;
      if (e.phase < 3) { e.st = 'toll'; e.n = B.tolls[e.phase - 1]; e.wt = B.windup; }
      else { e.st = 'cast'; e.wt = 0.8; e.n = 0; s.buryRing(e); }
      e.shootT = 0.6; sfx('bell');
      return true;
    },
    run(s, e, dt) {
      const B = e.def.ability;
      e.wt -= dt;
      if (s.r() < dt * 25) s.part(e.x + (s.r() - 0.5) * 20, e.y - 30, 0, -20, 0.5, e.phase > 1 ? '#7dffb0' : s.col.purple, 1);
      if (e.st === 'toll' && e.wt <= 0) {
        if (e.n <= 0) return false;
        e.n--; e.wt = B.gap; e.shootT = 0.3;
        s.dropStone(e, s.p.x, s.p.y);
        sfx('bell');
      }
      return e.st === 'toll' || e.wt > 0;
    },
  },
  ironhorse: {
    enter(s, e) { e.st = 'away'; e.x = -80; e.y = s.H / 2; e.wt = 1.2; e.face = 1; e.hidden = true; e.untarget = true; },
    move() {},
    attack(s, e) {
      if (e.st === 'charge' || e.st === 'away') { e.cd = 0.3; return; }
      const A = e.def.attack, m = bossAt(e, 'stack');
      fire(s, 'ironhorse HOT COAL', m.x, m.y, aimAt(s, m.x, m.y), A.speed, D(e, A.dmg), 'coal', { big: true });
      sfx('throw');
    },
    ability(s, e) { if (e.st === 'away') return false; this.warn(s, e, e.x < s.W / 2 ? 1 : -1, 1); e.n = e.phase === 3 ? e.def.ability.runaway.n : 1; return true; },
    warn(s, e, side, k) {
      const B = e.def.ability;
      e.side = side; e.face = side; e.hidden = false; e.untarget = false;
      e.ty = clamp(s.p.y + (s.r() - 0.5) * 12, 50, s.H - 20);
      e.st = 'warn'; e.wt = (k === 1 ? B.windup : B.runaway.warn); sfx('whistle');
    },
    run(s, e, dt) {
      const B = e.def.ability, p = s.p, edgeL = 36, edgeR = s.W - 36;
      if (e.st === 'away') { e.wt -= dt; if (e.wt <= 0 && s.phase === 'play') { e.x = 36; this.warn(s, e, 1, 1); e.n = 1; } return true; }
      if (e.st === 'warn') {
        e.wt -= dt; e.y += clamp(e.ty - e.y, -60 * dt, 60 * dt);
        if (s.r() < dt * 20) { const k = bossAt(e, 'stack', e.side); s.part(k.x, k.y, (s.r() - 0.5) * 12, -24, 0.8, e.phase > 1 ? '#c8401a' : s.col.smoke, 2); }
        if (e.wt <= 0) { e.st = 'charge'; e.y = e.ty; e.tx = 0; e.hitOnce = false; s.shakeBy(2); }
        return true;
      }
      if (e.st === 'charge') {
        e.x += e.side * B.speed * dt; e.ph += dt * 3; e.tx += B.speed * dt;
        if (s.r() < dt * 30) { const k = bossAt(e, 'stack', e.side); s.part(k.x, k.y, -e.side * 30, -30, 0.7, e.phase > 1 ? '#c8401a' : s.col.smoke, 2); }
        if (e.phase >= 2 && e.tx >= 14) { e.tx -= 14; s.zone('fire', e.x - e.side * e.hw * 0.7, e.y - 2, 10, B.fire.life, D(e, B.fire.dmg), 'ironhorse BURNING RAILS'); }
        if (!e.hitOnce && Math.abs(p.x - e.x) < e.hw + 4 && Math.abs(p.y - e.y + 3) < 13 && hurtP(s, D(e, B.dmg), e.x, e.y, 'ironhorse ' + B.names[e.phase - 1])) { e.hitOnce = true; p.vy += (p.y < e.y ? -1 : 1) * 200; }
        if ((e.side > 0 && e.x >= edgeR) || (e.side < 0 && e.x <= edgeL)) {
          e.x = e.side > 0 ? edgeR : edgeL; s.shakeBy(2.5); sfx('slam');
          for (let k = 0; k < 14; k++) s.part(e.x + e.side * e.hw, e.y, (s.r() - 0.5) * 60, -s.r() * 50, 0.6, s.col.dustDk, 2);
          if (--e.n > 0) { this.warn(s, e, -e.side, 2); return true; }
          e.st = ''; return false;
        }
        return true;
      }
      return false;
    },
  },
  mossback: {
    enter(s, e) { e.x = s.W / 2; e.y = s.p.y - 80; },
    move(s, e, dt, dx, dy, dist, spd) { if (dist > 50) { mv.x = dx / dist * spd; mv.y = dy / dist * spd; } },
    attack(s, e) {
      const A = e.def.attack, m = bossAt(e, 'gun'), a = aimAt(s, m.x, m.y);
      for (let k = 0; k < A.n; k++) fire(s, 'mossback SWAMP SPIT', m.x, m.y, a + (k - (A.n - 1) / 2) * A.spread, A.speed, D(e, A.dmg), 'mud');
      sfx('spit'); e.shootT = 0.3;
    },
    ability(s, e) {
      e.st = 'sink'; e.wt = 0.4; e.n = e.phase === 3 ? e.def.ability.frenzy.n : 1; sfx('splat');
      for (let k = 0; k < 24; k++) s.part(e.x + (s.r() - 0.5) * e.bw * 0.8, e.y, (s.r() - 0.5) * 40, -s.r() * 40, 0.5, '#9fd0c8', 2);
      return true;
    },
    run(s, e, dt) {
      const B = e.def.ability, p = s.p; e.wt -= dt;
      if (e.st === 'sink') { if (e.wt <= 0) { e.st = 'under'; e.wt = B.follow; e.hidden = true; e.untarget = true; e.bx = e.x; e.by = e.y; } return true; }
      if (e.st === 'under') {
        const ddx = p.x - e.bx, ddy = p.y - e.by, dd = Math.hypot(ddx, ddy) || 1, sp = Math.min(dd / dt, 110);
        e.bx += ddx / dd * sp * dt; e.by += ddy / dd * sp * dt;
        if (s.r() < dt * 20) s.part(e.bx + (s.r() - 0.5) * 12, e.by, 0, -14, 0.5, '#9fd0c8', 1);
        if (e.wt <= 0) { e.st = 'burst'; e.wt = B.warn; e.sx = p.x; e.sy = p.y; }
        return true;
      }
      if (e.st === 'burst') {
        if (e.wt > 0) return true;
        e.x = e.sx; e.y = e.sy + 6; e.hidden = false; e.untarget = false; e.biteT = 0.5;
        s.shakeBy(3.5); sfx('slam');
        for (let k = 0; k < 22; k++) { const a = s.r() * TAU; s.part(e.sx, e.sy, Math.cos(a) * 80, Math.sin(a) * 50 - 30, 0.6, k % 2 ? '#9fd0c8' : '#3e5a2c', 2); }
        if (Math.hypot(p.x - e.sx, p.y - e.sy) < B.r + PLAYER.radius) hurtP(s, D(e, B.dmg), e.sx, e.sy, 'mossback ' + B.names[e.phase - 1]);
        if (e.phase >= 2) wave(s, 'mossback SPLASH WAVE', e.sx, e.sy, B.wave.r, B.wave.grow, D(e, B.wave.dmg), 'splash');
        if (--e.n > 0) { e.st = 'next'; e.wt = B.frenzy.gap - B.warn; return true; }
        return false;
      }
      if (e.st === 'next') { if (e.wt <= 0) { e.st = 'burst'; e.wt = B.warn; e.sx = p.x; e.sy = p.y; e.hidden = true; e.untarget = true; e.bx = p.x; e.by = p.y; } return true; }
      return false;
    },
  },
  jack: {
    enter(s, e) { e.x = s.W / 2; e.y = s.p.y - 90; },
    move(s, e, dt, dx, dy, dist, spd) {
      if (e.phase === 1) { const want = 100, sgn = dist > want ? 1 : dist < want - 30 ? -1 : 0; mv.x = dx / dist * spd * sgn - dy / dist * spd * 0.5 * e.side; mv.y = dy / dist * spd * sgn + dx / dist * spd * 0.5 * e.side; if (s.r() < dt * 0.4) e.side = -e.side; return; }
      // riding loops around the arena centre
      e.ang += dt * spd / 130 * e.side;
      const tx = s.W / 2 + Math.cos(e.ang) * 150, ty = s.H / 2 + Math.sin(e.ang) * 95, ddx = tx - e.x, ddy = ty - e.y, dd = Math.hypot(ddx, ddy) || 1;
      mv.x = ddx / dd * spd; mv.y = ddy / dd * spd;
    },
    attack(s, e) {
      const A = e.def.attack, m = bossAt(e, 'gun'), a = aimAt(s, m.x, m.y);
      for (let k = 0; k < A.n; k++) fire(s, 'jack SOUL SHOT', m.x, m.y, a + (k - (A.n - 1) / 2) * A.spread, A.speed, D(e, A.dmg), 'soul', { home: A.home });
      sfx('eshot'); e.shootT = 0.25;
    },
    ability(s, e) { e.st = 'raise'; e.wt = e.def.ability.windup; e.tele = true; sfx('summon'); return true; },
    run(s, e, dt) {
      e.wt -= dt; if (e.wt > 0) return true;
      const B = e.def.ability, p = s.p, src = 'jack ' + B.names[e.phase - 1], dmg = D(e, B.dmg);
      const skullRing = (r, spin) => {
        const gap = Math.floor(s.r() * B.n), a0 = s.r() * TAU;
        for (let k = 0; k < B.n; k++) {
          if (k === gap) continue;
          const q = fire(s, src, p.x, p.y, 0, 0, dmg, 'skull', { r: 5 });
          if (q) { q.orbit = true; q.ocx = p.x; q.ocy = p.y - 9; q.or = r; q.oa = a0 + k / B.n * TAU; q.ovr = B.speed; q.ova = spin; q.life = r / B.speed + 0.2; }
        }
      };
      if (e.phase === 1) skullRing(B.ring, 0);
      else if (e.phase === 2) skullRing(B.ring, B.spin * (s.r() < 0.5 ? 1 : -1));
      else { skullRing(B.ring, B.spin); skullRing(B.ring + 26, -B.spin); }
      e.tele = false; sfx('screech'); return false;
    },
  },
};

/* ---------------- Stage methods ---------------- */
export const FOE_METHODS = {
  /** Spawn a map enemy at (x, y). o: {elite, lvl, speed, dmg (multiplier: boss-fight adds hit softer)} */
  spawnFoe(id, x, y, o = {}) {
    const e = this.enemies.spawn(); if (!e) return null; e.wv = 0; resetPk(e);
    const d = DEFS[id], el = !!o.elite, lvl = o.lvl ?? this.lvl ?? 1, sc = levelScale(lvl);
    e.type = id; e.def = d; e.ai = d.fly ? 'flyer' : 'v2'; e.x = clamp(x, 12, this.W - 12); e.y = clamp(y, 24, this.H - 8);
    const H = this.heat || HEAT0; // Legend heat
    e.hp = e.maxHp = Math.round(foeHp(d.tier, lvl, el) * H.hp); e.lvl = lvl;
    e.k = sc.dmg * (AREA_BY_ID[d.area]?.dmg || 1) * (el ? ELITE.dmg : 1) * H.dmg * (o.dmg || 1); e.dmg = D(e, d.touch);
    e.speed = d.speed * (el ? ELITE.speed : 1) * (o.speed || 1) * H.speed;
    e.elite = el; e.announced = false; e.boss = false; e.stun = 0; e.alt = d.fly ? d.alt : 0;
    e.flash = 0; e.kx = 0; e.ky = 0; e.ph = this.r() * 9; e.face = 1; e.spawnT = 0;
    e.st = ''; e.wt = 0; e.tx = 0; e.ty = 0; e.life = 0; e.n = 0; e.ang = 0; e.side = this.r() < 0.5 ? 1 : -1;
    e.cd = d.attack.every * (0.4 + this.r() * 0.6); e.at = rnd(this, d.ability.every) * (0.4 + this.r() * 0.6);
    e.bite = 0; e.shootT = 0; e.swingT = 0; e.tele = false; e.hidden = false; e.untarget = false; e.armored = false; e.inv = 0;
    e.forceAb = false; e.forceAtk = false; e.ropedUntil = 0;
    e.sets = foeSprites(this, id); look(e, 'walk');
    e.frames = e.fr; e.shootFrames = null;
    e.rad = d.radius + (el ? 2 : 0);
    e.hy = Math.round(e.fr[0].h * 0.42);
    if (d.rise) { e.st = 'rise'; e.wt = d.rise; e.untarget = true; look(e, 'rise'); }
    return e;
  },

  spawnFoeBoss(id, o = {}) {
    const e = this.enemies.spawn(); if (!e) return null; e.wv = 0; resetPk(e);
    const def = BDEFS[id], lvl = o.lvl ?? this.lvl ?? 1, sc = levelScale(lvl);
    e.type = id; e.def = def; e.ai = 'v2boss'; e.boss = true; e.elite = false;
    const H = this.heat || HEAT0;
    e.hp = e.maxHp = Math.round(bossHp(def, lvl) * H.hp); e.lvl = lvl;
    e.k = sc.dmg * (def.dmgK || 1) * H.dmg; e.phase = 1; e.inv = 0; // dmgK: bosses fight ~2:00, so each hit is softer
    e.stun = 0; e.ropedUntil = 0; e.alt = 0; e.flash = 0; e.kx = 0; e.ky = 0; e.ph = 0; e.face = 1; e.spawnT = 1;
    e.st = ''; e.wt = 0; e.n = 0; e.ang = 0; e.side = 1; e.life = 0; e.tx = 0; e.ty = 0;
    e.cd = 1.6; e.at = 3; e.burst = 0; e.bt = 0; e.lines = null; e.shootT = 0; e.tele = false; e.hidden = false; e.untarget = false; e.armored = false; e.forceAb = false; e.forceAtk = false;
    e.bsets = bossSprites(this, id); e.sets = e.bsets[0]; look(e, 'walk'); e.frames = e.fr; e.shootFrames = null;
    sizeBoss(e);
    BOSS[id].enter(this, e);
    this.boss = e; this.bossId = id; this.isBoss = true;
    this.banner = { text: def.name, sub: def.title, t: 0, dur: 2.4, boss: true };
    sfx('roar');
    return e;
  },

  /** Jump a boss to a phase (lab). */
  setBossPhase(e, ph) {
    const cut = [1, PHASE_AT[0], PHASE_AT[1]][ph - 1];
    e.hp = Math.min(e.hp, Math.floor(e.maxHp * cut) - (ph > 1 ? 1 : 0));
    if (ph === 1) e.hp = e.maxHp;
    this.enterPhase(e, ph, ph > e.phase);
  },
  enterPhase(e, ph, announce = true) {
    if (ph === e.phase) return;
    const oldFr = e.bsets[e.phase - 1].walk.n;
    e.phase = ph; e.sets = e.bsets[ph - 1]; look(e, 'walk');
    e.st = ''; e.lines = null; e.burst = 0; e.hidden = false; e.untarget = false;
    if (e.type === 'ironhorse' && e.st !== 'charge') { e.st = ''; }
    if (e.type === 'jack') { this.dark2 = ph === 3; if (ph === 2) { e.ang = Math.atan2(e.y - this.H / 2, e.x - this.W / 2); } }
    sizeBoss(e);
    if (!announce) return;
    e.inv = PHASE_INV; e.at = 1.5; e.cd = 1.2;
    const t = e.def.taunts[ph - 1];
    this.banner = { text: 'PHASE ' + ph, sub: t, t: 0, dur: 1.6, small: true };
    this.shakeBy(2);
    this.startMorph(e, ph, oldFr); // flash, shake + this boss's own transformation (bossfx.js)
  },
  bossPhaseCheck(e) {
    const k = e.hp / e.maxHp;
    const want = k <= PHASE_AT[1] ? 3 : k <= PHASE_AT[0] ? 2 : 1;
    if (want > e.phase && e.hp > 0) this.enterPhase(e, want, true);
  },

  updateFoe(e, dt, alive, i) {
    const s = this, p = s.p, d = e.def;
    const dx = p.x - e.x, dy = p.y - e.y, dist = Math.hypot(dx, dy) || 1;
    if (s.frozen) return;
    const play = alive && s.phase === 'play';
    e.cd -= dt; e.at -= dt; e.bite -= dt; e.shootT -= dt; e.swingT -= dt;
    mv.x = 0; mv.y = 0;
    if (e.st === 'rise') { e.wt -= dt; if (e.wt <= 0) { e.st = ''; e.untarget = false; look(e, 'walk'); } return; }
    let busy = false;
    if (e.st !== '') { busy = AB[d.ability.id].run(s, e, dt, play, dx, dy, dist); if (!busy) { e.st = ''; e.tele = false; e.at = rnd(s, d.ability.every); if (!e.hidden) look(e, 'walk'); } }
    if (!busy) {
      if (s.phase === 'clear') { mv.x = -dx / dist * e.speed * 2; mv.y = -dy / dist * e.speed * 2; }
      else moveFoe(s, e, dt, dx, dy, dist, e.speed * (alive ? 1 : 0.3));
      normalAttack(s, e, play, dist);
      if (play && (e.at <= 0 || e.forceAb) && !e.hidden && AB[d.ability.id].start(s, e, dist, e.forceAb)) e.forceAb = false;
      if (e.st === '' && !e.hidden) look(e, e.swingT > 0 ? (e.sets.swing ? 'swing' : e.sets.snap ? 'snap' : 'walk') : e.shootT > 0 && e.sets.shoot ? 'shoot' : e.shootT > 0 && e.sets.throw ? 'throw' : 'walk');
    }
    // integrate
    if (e.ai !== 'flyer' && !e.hidden && e.st !== 'roll') {
      const E = s.enemies;
      for (let j = i - 1; j >= Math.max(0, i - 8); j--) { const o = E.items[j]; if (o.ai === 'flyer' || o.boss || o.hidden) continue; const sx = e.x - o.x, sy = e.y - o.y, sd = sx * sx + sy * sy; if (sd < 144 && sd > 0.01) { const f = (144 - sd) / 144 * 40, l = Math.sqrt(sd); mv.x += sx / l * f; mv.y += sy / l * f; } }
    }
    const pinned = (e.type === 'skeeter' && e.st === 'latch') || (e.type === 'gator' && e.st === 'roll');
    if (!pinned) { e.x += (mv.x + e.kx) * dt; e.y += (mv.y + e.ky) * dt; }
    const kd = Math.exp(-10 * dt); e.kx *= kd; e.ky *= kd;
    if (Math.abs(mv.x) > 2 && e.st === '') e.face = mv.x > 0 ? 1 : -1;
    e.x = clamp(e.x, 8, s.W - 8); e.y = clamp(e.y, d.fly ? 30 : 16, s.H - 4);
    if (d.fly && e.st !== 'latch') e.alt += (d.alt - e.alt) * Math.min(1, dt * 3);
    // touch damage (normal attack for touch enemies; bumping into anything else hurts a bit)
    if (alive && !e.hidden && e.st !== 'latch' && e.st !== 'roll' && dist < e.rad + PLAYER.radius && e.bite <= 0) {
      const A = d.attack, touch = A.kind === 'touch';
      if (hurtP(s, touch ? D(e, A.dmg) : e.dmg, e.x, e.y, e.type)) { e.bite = touch ? A.every : 0.8; if (touch && A.poison) s.addPoison(A.poison, e.k); }
    }
  },

  updateFoeBoss(e, dt, alive) {
    const s = this, p = s.p, B = BOSS[e.type];
    const dx = p.x - e.x, dy = p.y - e.y, dist = Math.hypot(dx, dy) || 1;
    const kd = Math.exp(-6 * dt); e.kx *= kd; e.ky *= kd;
    if (s.phase === 'clear' || s.frozen) return;
    const play = alive && s.phase === 'play';
    e.inv -= dt; e.shootT -= dt; e.biteT = (e.biteT || 0) - dt;
    if (e.inv > 0) { e.ph += dt; if (e.morph) s.tickMorph(e, dt); return; }
    if (e.morph) e.morph = null; // transformation over
    mv.x = 0; mv.y = 0;
    const spd = e.def.speed[e.phase - 1] * (s.heat || HEAT0).speed;
    let busy = false;
    if (e.st !== '' && e.st !== 'move') { busy = B.run.call(B, s, e, dt); if (!busy) { e.st = ''; e.tele = false; e.at = rnd(s, Array.isArray(e.def.ability.every) ? e.def.ability.every[e.phase - 1] : e.def.ability.every); } }
    if (!busy) {
      B.move.call(B, s, e, dt, dx, dy, dist, spd);
      if (play) {
        e.cd -= dt; e.at -= dt;
        if (e.cd <= 0 || e.forceAtk) { e.forceAtk = false; e.cd = e.def.attack.every; B.attack.call(B, s, e); }
        if ((e.at <= 0 || e.forceAb) && B.ability.call(B, s, e)) e.forceAb = false;
      }
    }
    if (B.tick) B.tick.call(B, s, e, dt);
    if (e.type !== 'ironhorse') {
      e.x += (mv.x + e.kx) * dt; e.y += (mv.y + e.ky) * dt;
      e.x = clamp(e.x, 16, s.W - 16); e.y = clamp(e.y, 40, s.H - 6);
      e.face = e.lines ? e.face : dx > 0 ? 1 : -1;
    }
    // look
    const sets = e.sets;
    if (e.type === 'mossback') look(e, e.biteT > 0 ? 'bite' : 'walk');
    else if (e.shootT > 0 && (sets.shoot || sets.fire)) look(e, sets.shoot ? 'shoot' : 'fire');
    else if (e.tele && sets.shoot) look(e, 'shoot');
    else look(e, 'walk');
    // contact
    if (alive && !e.hidden && s.phase === 'play' && e.type !== 'ironhorse' && dist < e.rad + PLAYER.radius) {
      const t = Array.isArray(e.def.touch) ? e.def.touch[e.phase - 1] : e.def.touch;
      hurtP(s, D(e, t), e.x, e.y, e.type);
    }
  },

  /* ---- player status ---- */
  addPoison(n, k = 1) {
    const p = this.p; p.poison = p.poison || [];
    for (let i = 0; i < n; i++) {
      if (p.poison.length < POISON.max) p.poison.push({ t: POISON.dur, dps: POISON.dps * k });
      else { p.poison.sort((a, b) => a.t - b.t); p.poison[0].t = POISON.dur; }
    }
  },
  addSlow(amt, dur) { const p = this.p; (p.slows = p.slows || []).push({ t: dur, a: amt }); },
  tickHurt(dmg, src) {
    const b = this.b, p = this.p;
    if (this.phase !== 'play') return;
    const d = Math.max(1, Math.round(dmg * (1 - this.S.armor)));
    if (this.onHurt) this.onHurt(src, d);
    if (!this.cheatGod) { b.hp -= d; if (b.hp <= 0) { b.hp = 0; this.die(); } }
    this.num(p.x + (this.r() - 0.5) * 8, p.y - 26, d, false, false, true);
    this.hurtFlash = Math.max(this.hurtFlash, 0.25);
  },
  updateStatus(dt) {
    const p = this.p;
    if (p.poison && p.poison.length) {
      p.poisonAcc = (p.poisonAcc || 0); p.poisonT = (p.poisonT || 0) - dt;
      let dps = 0;
      for (let i = p.poison.length - 1; i >= 0; i--) { const q = p.poison[i]; q.t -= dt; dps += q.dps; if (q.t <= 0) p.poison.splice(i, 1); }
      p.poisonAcc += dps * dt;
      if (p.poisonT <= 0) { p.poisonT = 0.5; const d = Math.floor(p.poisonAcc); if (d >= 1) { p.poisonAcc -= d; this.tickHurt(d, 'POISON'); } }
      if (this.r() < dt * 8) this.part(p.x + (this.r() - 0.5) * 8, p.y - 10 - this.r() * 8, 0, -12, 0.5, '#8fbf58', 1);
    }
    let slow = 0;
    if (p.slows) for (let i = p.slows.length - 1; i >= 0; i--) { const q = p.slows[i]; q.t -= dt; if (q.t <= 0) p.slows.splice(i, 1); else slow += q.a; }
    p.slowMul = 1 - Math.min(SLOW_CAP, slow);
    p.blurT = Math.max(0, (p.blurT || 0) - dt);
    p.grabT = Math.max(0, (p.grabT || 0) - dt);
    if (this.dimT > 0) this.dimT -= dt;
    if (this.paleT > 0) this.paleT -= dt;
  },
  /** Extra effects when an enemy bullet hits you. */
  bulletFx(q) {
    const p = this.p;
    if (q.poison) this.addPoison(q.poison);
    if (q.knock) { const l = Math.hypot(q.vx, q.vy) || 1; p.vx += q.vx / l * q.knock; p.vy += q.vy / l * q.knock; }
  },
  /** Enemy bullets that steer or orbit. Returns true if it moved the bullet. */
  moveEBullet(q, dt) {
    if (q.orbit) {
      q.or -= q.ovr * dt; q.oa += q.ova * dt;
      q.x = q.ocx + Math.cos(q.oa) * q.or; q.y = q.ocy + Math.sin(q.oa) * q.or * 0.75;
      if (q.or <= 3) q.life = 0;
      return true;
    }
    if (q.home) {
      const p = this.p, want = Math.atan2(p.y - 9 - q.y, p.x - q.x), cur = Math.atan2(q.vy, q.vx), sp = Math.hypot(q.vx, q.vy);
      let da = want - cur; while (da > Math.PI) da -= TAU; while (da < -Math.PI) da += TAU;
      const na = cur + clamp(da, -q.home * dt, q.home * dt);
      q.vx = Math.cos(na) * sp; q.vy = Math.sin(na) * sp;
    }
    return false;
  },
  updateShocks(dt) {
    const W = this.shocks; if (!W || !W.length) return;
    const p = this.p;
    for (let i = W.length - 1; i >= 0; i--) {
      const w = W[i]; w.r += w.speed * dt;
      if (!w.hit) {
        const sy = w.sy || 0.6, dd = Math.hypot(p.x - w.x, (p.y - (w.sy === 1 ? 9 : 0) - w.y) / sy);
        if (Math.abs(dd - w.r) < 6 && hurtP(this, w.dmg, w.x, w.y, w.src)) { w.hit = true; if (w.blur) p.blurT = w.blur; }
      }
      if (w.r >= w.max) W.splice(i, 1);
    }
  },
  /** A foe strike / lob lands. */
  foeLand(z) {
    const p = this.p, X = z.extra || {}, inside = Math.hypot(p.x - z.x, (p.y - z.y) / 0.8) < z.r + 4;
    const puff = (n, c, sp = 50) => { for (let i = 0; i < n; i++) { const a = this.r() * TAU, s = 10 + this.r() * sp; this.part(z.x, z.y - 2, Math.cos(a) * s, Math.sin(a) * s * 0.6 - 15, 0.4, c, 2); } };
    let hit = false;
    if (this.phase === 'play' && inside && z.dmg > 0) hit = hurtP(this, z.dmg, z.x, z.y, z.src);
    if (hit && X.poison) this.addPoison(X.poison);
    if (hit && X.slow) this.addSlow(X.slow.amt, X.slow.dur);
    switch (z.look) {
      case 'glob': sfx('splat'); puff(10, '#8fbf58'); break;
      case 'jug': sfx('explosion'); puff(16, this.col.fire, 70); this.shakeBy(1.4); break;
      case 'grave': sfx('slam'); puff(14, this.col.dustDk, 50); this.shakeBy(1.6); break;
      case 'rock': sfx('bonk'); puff(10, '#9a948c', 40); this.shakeBy(1); break;
      case 'hand': sfx('bonk'); puff(8, '#7dffb0', 30); for (let i = 0; i < 5; i++) this.part(z.x + (this.r() - 0.5) * 6, z.y, 0, -40 - this.r() * 30, 0.35, this.col.white, 1); break;
      case 'sting': sfx('slam'); puff(8, '#ffb347', 30); break;
      case 'mortar': sfx('explosion'); puff(18, this.col.fire, 80); this.shakeBy(2); { const f = this.flashes.spawn(); if (f) { f.x = z.x; f.y = z.y - 4; f.life = 0.18; f.r = z.r + 12; } } break;
      default: puff(8, this.col.dust);
    }
    if (X.zone) this.zone(X.zone.kind, z.x, z.y, X.zone.r, X.zone.life, X.zone.dmg || 0, z.src);
    if (X.pit) { this.zone('pit', z.x, z.y, z.r, X.pit, 0, z.src); }
    if (X.shards) for (let k = 0; k < X.shards; k++) fire(this, (z.src || '') + ' SHRAPNEL', z.x, z.y - 4, Math.PI / 4 + k / X.shards * TAU, X.shardSpeed, X.shardDmg, 'shard');
    if (X.crawler && this.enemies.n < 40) { const c = this.spawnFoe('crawler', z.x, z.y, { lvl: this.lvl }); if (c) c.st = 'rise'; }
  },

  /* ---- Undertaker tombstones: walls that block you and your bullets (not enemy shots) ---- */
  dropStone(e, x, y) {
    const B = e.def.ability, S = this.stones || (this.stones = []), sh = Math.round(B.stoneHits * avgPower(e.lvl).hit);
    if (S.length >= B.max) S.shift();
    S.push({ kind: 'stone', x: Math.max(16, Math.min(this.W - 16, x)), y: Math.max(30, Math.min(this.H - 8, y)), t: 0, warn: B.warn, landed: false,
      hp: sh, max: sh, life: B.life, r: B.r, dmg: D(e, B.dmg), shards: e.phase >= 2 ? B.shards : null, k: e.k, src: 'undertaker ' + B.names[e.phase - 1] });
  },
  buryRing(e) {
    const B = e.def.ability.ring, p = this.p;
    const hp = Math.round(B.hits * avgPower(e.lvl).hit);
    this.ring = { x: p.x, y: p.y, r: B.r, r0: B.r, end: B.end, t: 0, close: B.close, n: B.n, hp: new Array(B.n).fill(hp), max: hp, dmg: D(e, B.dmg), src: 'undertaker ' + e.def.ability.names[2], pts: [] };
  },
  stoneCrumble(x, y) {
    sfx('bonk');
    for (let i = 0; i < 10; i++) this.part(x + (this.r() - 0.5) * 10, y - 6 - this.r() * 8, (this.r() - 0.5) * 70, -this.r() * 50, 0.5, i % 2 ? '#8a8a96' : '#5a5a66', 2);
  },
  updateStones(dt) {
    const p = this.p, S = this.stones, alive = this.phase === 'play';
    if (S) for (let i = S.length - 1; i >= 0; i--) {
      const z = S[i]; z.t += dt;
      if (!z.landed) {
        if (z.t < z.warn) continue;
        z.landed = true; sfx('slam'); this.shakeBy(2);
        for (let k = 0; k < 10; k++) { const a = this.r() * TAU; this.part(z.x, z.y - 2, Math.cos(a) * 60, Math.sin(a) * 30 - 10, 0.4, this.col.dustDk, 2); }
        if (alive && Math.hypot(p.x - z.x, (p.y - z.y) / 0.7) < z.r + 4) hurtP(this, z.dmg, z.x, z.y, z.src);
        if (z.shards) for (let k = 0; k < z.shards.n; k++) fire(this, z.src + ' SHARD', z.x, z.y - 8, Math.PI / 4 + k / z.shards.n * TAU, z.shards.speed, Math.round(z.shards.dmg * z.k), 'bone');
      }
      z.life -= dt;
      if (z.life <= 0 || z.hp <= 0) { this.stoneCrumble(z.x, z.y); S.splice(i, 1); continue; }
      // push the player out of the stone's footprint (14 x 7 at its base)
      const dx = p.x - z.x, dy = p.y - (z.y - 2), ox = 7 + 4 - Math.abs(dx), oy = 3.5 + 3 - Math.abs(dy);
      if (ox > 0 && oy > 0) { if (ox < oy) p.x += Math.sign(dx || 1) * ox; else p.y += Math.sign(dy || 1) * oy; }
    }
    const R = this.ring; if (!R) return;
    R.t += dt;
    R.r = R.r0 + (R.end - R.r0) * Math.min(1, R.t / R.close);
    // the player can only cross the ring through a broken stone
    const dx = p.x - R.x, dy = (p.y - R.y) / 0.7, d = Math.hypot(dx, dy) || 1;
    const idx = ((Math.round(Math.atan2(dy, dx) / TAU * R.n) % R.n) + R.n) % R.n;
    if (R.hp[idx] > 0 && Math.abs(d - R.r) < 7) { const nd = d < R.r ? R.r - 7 : R.r + 7; p.x = R.x + dx / d * nd; p.y = R.y + dy / d * nd * 0.7; }
    if (R.t >= R.close) { // buried alive
      const d2 = Math.hypot(p.x - R.x, (p.y - R.y) / 0.7);
      if (alive && d2 < R.end + 10) hurtP(this, R.dmg, R.x, R.y, R.src);
      sfx('slam'); this.shakeBy(4);
      for (let k = 0; k < R.n; k++) if (R.hp[k] > 0) { const a = k / R.n * TAU; this.stoneCrumble(R.x + Math.cos(a) * R.r, R.y + Math.sin(a) * R.r * 0.7); }
      this.ring = null; return;
    }
    R.pts.length = 0;
    for (let k = 0; k < R.n; k++) if (R.hp[k] > 0) { const a = k / R.n * TAU; R.pts.push({ kind: 'stone', x: R.x + Math.cos(a) * R.r, y: R.y + Math.sin(a) * R.r * 0.7, hp: R.hp[k], max: R.max, landed: true, ring: true }); }
  },
  /** A player bullet hits a tombstone? (damages it, true = bullet stops) */
  bulletStone(bl) {
    const S = this.stones;
    if (S) for (const z of S) {
      if (!z.landed || Math.abs(bl.x - z.x) > 7 || bl.y < z.y - 15 || bl.y > z.y + 1) continue;
      z.hp -= bl.dmg; z.fl = 0.08; this.part(bl.x, bl.y, -bl.vx * 0.1, -20, 0.2, '#c8c8d0', 1); return true;
    }
    const R = this.ring;
    if (R) {
      const dx = bl.x - R.x, dy = (bl.y + 6 - R.y) / 0.7, d = Math.hypot(dx, dy);
      if (Math.abs(d - R.r) < 6) {
        const idx = ((Math.round(Math.atan2(dy, dx) / TAU * R.n) % R.n) + R.n) % R.n;
        if (R.hp[idx] > 0) { R.hp[idx] -= bl.dmg; this.part(bl.x, bl.y, -bl.vx * 0.1, -20, 0.2, '#c8c8d0', 1); if (R.hp[idx] <= 0) this.stoneCrumble(bl.x, bl.y + 6); return true; }
      }
    }
    return false;
  },
  drawStone(cx, z, camX, camY) {
    const C = this.col, x = Math.round(z.x - camX), y = Math.round(z.y - camY);
    if (x < -20 || x > this.w + 20 || y < -30 || y > this.h + 20) return;
    const body = z.fl > 0 ? '#ffffff' : '#8a8a96', dk = '#5a5a66', hi = '#b8b8c4';
    cx.globalAlpha = 0.3; R(cx, x - 7, y - 1, 14, 3, C.shadow); cx.globalAlpha = 1;
    R(cx, x - 6, y - 14, 12, 14, C.ink); R(cx, x - 5, y - 15, 10, 1, C.ink); R(cx, x - 3, y - 16, 6, 1, C.ink);
    R(cx, x - 5, y - 13, 10, 12, body); R(cx, x - 4, y - 14, 8, 1, body); R(cx, x - 2, y - 15, 4, 1, body);
    R(cx, x - 5, y - 13, 1, 12, hi); R(cx, x + 4, y - 13, 1, 12, dk); R(cx, x - 5, y - 2, 10, 1, dk);
    R(cx, x - 1, y - 12, 2, 7, dk); R(cx, x - 3, y - 10, 6, 2, dk); // cross
    const k = z.hp / z.max;
    if (k < 0.66) { R(cx, x - 4, y - 7, 2, 1, C.ink); R(cx, x - 3, y - 6, 1, 2, C.ink); }
    if (k < 0.33) { R(cx, x + 2, y - 13, 1, 3, C.ink); R(cx, x + 3, y - 10, 1, 2, C.ink); R(cx, x + 1, y - 4, 2, 1, C.ink); }
    R(cx, x - 6, y - 1, 12, 1, '#3a3a44');
  },
  /** Falling stones: shadow + "!" while warning, stone dropping in the last moment. Drawn above the dark. */
  drawStoneWarn(cx, camX, camY) {
    const S = this.stones;
    if (S) for (const z of S) {
      if (z.landed) { if (z.fl > 0) z.fl -= 1 / 60; continue; }
      const x = Math.round(z.x - camX), y = Math.round(z.y - camY), k = z.t / z.warn;
      cx.globalAlpha = 0.35 + k * 0.4; cx.fillStyle = this.col.warn;
      const rw = Math.round(z.r * (0.5 + k * 0.5)), rh = Math.max(2, Math.round(rw * 0.55));
      for (let yy = -rh; yy <= rh; yy++) { const hw = Math.round(rw * Math.sqrt(1 - (yy * yy) / (rh * rh))); cx.fillRect(x - hw, y + yy, hw * 2, 1); }
      cx.globalAlpha = 1;
      if (k > 0.6) this.drawStone(cx, { x: z.x, y: z.y - (1 - k) / 0.4 * 120, hp: 1, max: 1 }, camX, camY);
    }
    const Rg = this.ring;
    if (Rg) { // warning outline where the ring ends up
      const x = Math.round(Rg.x - camX), y = Math.round(Rg.y - camY);
      cx.globalAlpha = 0.5 + 0.3 * Math.sin(this.t * 12); cx.fillStyle = this.col.warn;
      for (let a = 0; a < TAU; a += 0.15) cx.fillRect(Math.round(x + Math.cos(a) * Rg.end), Math.round(y + Math.sin(a) * Rg.end * 0.7), 2, 1);
      cx.globalAlpha = 1;
    }
  },

  /* ---- drawing ---- */
  drawFoeHazard(cx, z, x, y, flying) {
    const C = this.col, k = z.flight ? Math.min(1, z.t / z.flight) : 1;
    if (z.look === 'glob') { R(cx, x - 2, y - 2, 5, 4, C.ink); R(cx, x - 1, y - 1, 3, 2, '#8fbf58'); R(cx, x - 1, y - 1, 1, 1, '#d8f0a8'); return; }
    if (z.look === 'jug') { R(cx, x - 3, y - 4, 7, 7, C.ink); R(cx, x - 2, y - 3, 5, 5, '#9a6a3a'); R(cx, x - 1, y - 5, 3, 2, '#e8dcc8'); if (((this.t * 16) | 0) % 2) { R(cx, x, y - 8, 1, 2, C.fire); R(cx, x + 1, y - 9, 1, 1, '#fff27a'); } return; }
    if (flying) return;
    const left = z.flight + z.fuse - z.t, frac = 1 - left / Math.max(0.01, z.fuse);
    if (z.look === 'grave') { // grave outline under you
      const w = z.r, h = Math.round(z.r * 0.55), blink = ((this.t * (left < 0.3 ? 20 : 10)) | 0) % 2;
      cx.globalAlpha = 0.25 + frac * 0.3; R(cx, x - w, y - h, w * 2, h * 2, '#3a2a20'); cx.globalAlpha = 1;
      const c = blink ? C.warn : C.ink;
      R(cx, x - w, y - h, w * 2, 1, c); R(cx, x - w, y + h - 1, w * 2, 1, c); R(cx, x - w, y - h, 1, h * 2, c); R(cx, x + w - 1, y - h, 1, h * 2, c);
      R(cx, x - 1, y - h - 6, 2, 6, C.dim); R(cx, x - 3, y - h - 4, 6, 1, C.dim);
      return;
    }
    if (z.look === 'rock') { // stalactite shadow grows, rock falls at the end
      const rx = Math.max(1, Math.round(z.r * (0.3 + frac * 0.7)));
      cx.globalAlpha = 0.3 + frac * 0.4; ellipse(cx, x, y, rx, Math.max(1, Math.round(rx * 0.5)), C.shadow); cx.globalAlpha = 1;
      if (frac > 0.6) { const fy = y - Math.round((1 - frac) / 0.4 * 70); R(cx, x - 3, fy - 8, 7, 9, C.ink); R(cx, x - 2, fy - 7, 5, 6, '#9a948c'); R(cx, x - 1, fy - 1, 3, 2, '#7a7470'); }
      return;
    }
    if (z.look === 'hand') { // grave + bony fingers poking up
      cx.globalAlpha = 0.5; ellipse(cx, x, y, 7, 3, C.dustDk); cx.globalAlpha = 1;
      const h = Math.round(frac * 8);
      for (let f = -2; f <= 2; f += 2) R(cx, x + f, y - h, 1, h, '#e6dccb');
      if (((this.t * 10) | 0) % 2) R(cx, x - 5 + ((this.t * 37) % 10 | 0), y - 1, 1, 1, '#7dffb0');
      ring(cx, x, y, z.r, ((this.t * 12) | 0) % 2 ? C.warn : C.ink, 2, 0.6);
      return;
    }
    if (z.look === 'sting') { // red target mark on you
      const s = z.r + 2, blink = ((this.t * 14) | 0) % 2;
      ring(cx, x, y, s, blink ? C.warn : C.ink, 1, 0.6); ring(cx, x, y, Math.max(2, s * (1 - frac)), C.warn, 2, 0.6);
      R(cx, x - s - 2, y, 4, 1, C.warn); R(cx, x + s - 1, y, 4, 1, C.warn); R(cx, x, y - Math.round(s * 0.6) - 2, 1, 3, C.warn); R(cx, x, y + Math.round(s * 0.6), 1, 3, C.warn);
      return;
    }
    if (z.look === 'mortar') { // cannonball dropping onto its circle
      if (frac > 0.55) { const fy = y - Math.round((1 - frac) / 0.45 * 110); R(cx, x - 3, fy - 6, 7, 7, C.ink); R(cx, x - 2, fy - 5, 5, 5, '#3a3a44'); R(cx, x - 1, fy - 4, 1, 1, '#9a9aa6'); }
    }
  },
  drawFoeOverlay(cx, camX, camY) {
    const C = this.col, E = this.enemies;
    if (this.dimT > 0) { cx.globalAlpha = Math.min(0.45, this.dimT * 0.6); R(cx, 0, 0, this.w, this.h, '#05040c'); cx.globalAlpha = 1; }
    if (this.paleT > 0) { cx.globalAlpha = this.paleT; R(cx, 0, 0, this.w, this.h, '#dff8ff'); cx.globalAlpha = 1; }
    // expanding rings
    if (this.shocks) for (const w of this.shocks) {
      const x = Math.round(w.x - camX), y = Math.round(w.y - camY), a = 1 - w.r / w.max;
      const col = w.kind === 'screech' ? '#b08ad0' : w.kind === 'splash' ? '#9fd0c8' : '#c8a878';
      cx.globalAlpha = 0.4 + a * 0.6; ring(cx, x, y, w.r, col, 1, w.sy || 0.6); ring(cx, x, y, Math.max(1, w.r - 2), C.ink, 2, w.sy || 0.6); cx.globalAlpha = 1;
    }
    for (let i = 0; i < E.n; i++) {
      const e = E.items[i]; if (!e.def || !e.def.v2 || e.hp <= 0) continue;
      const x = Math.round(e.x - camX), y = Math.round(e.y - camY);
      if (e.type === 'sniper' && (e.st === 'track' || e.st === 'lock')) {
        const lock = e.st === 'lock', blink = ((this.t * 20) | 0) % 2, x0 = x + e.face * 16, y0 = y - 12, ca = Math.cos(e.ang), sa = Math.sin(e.ang);
        cx.globalAlpha = lock ? 1 : 0.6;
        for (let d = 4; d < 520; d += lock ? 1 : 2) R(cx, x0 + ca * d, y0 + sa * d, lock ? 2 : 1, lock ? 2 : 1, lock && blink ? C.white : C.hp);
        cx.globalAlpha = 1;
      }
      if (e.boss && e.lines) {
        const g0 = bossAt(e, 'gun'), x0 = Math.round(g0.x - camX), y0 = Math.round(g0.y - camY);
        for (const l of e.lines) {
          if (l.done) continue;
          const ca = Math.cos(l.a), sa = Math.sin(l.a), thick = e.st === 'noon' || e.wt < 0.25;
          if (!thick && ((this.t * 14) | 0) % 2) continue;
          for (let d = 6; d < 520; d += 2) R(cx, x0 + ca * d, y0 + sa * d, thick ? 2 : 1, thick ? 2 : 1, C.hp);
        }
      }
      if (e.type === 'phantom' && e.st === 'shimmer') {
        const sx = Math.round(e.sx - camX), sy = Math.round(e.sy - camY);
        glow(cx, this.st, sx, sy - 10, 14, '#7dffb0', 0.7);
        for (let k = 0; k < 6; k++) { const a = this.t * 8 + k; R(cx, sx + Math.cos(a) * 6, sy - 10 + Math.sin(a) * 9, 1, 2, '#e6fff4'); }
      }
      if (e.type === 'miner' && e.hidden) {
        const mx = Math.round((e.st === 'pop' ? e.sx : e.x) - camX), my = Math.round((e.st === 'pop' ? e.sy : e.y) - camY);
        ellipse(cx, mx + (e.st === 'pop' ? Math.round((this.r() - 0.5) * 2) : 0), my, 7, 3, '#4e3e36'); ellipse(cx, mx, my - 1, 4, 2, '#6e5a4c');
        if (e.st === 'pop') ring(cx, mx, my, e.def.ability.r, ((this.t * 16) | 0) % 2 ? C.warn : C.ink, 2, 0.6);
      }
      if (e.type === 'crawler' && e.st === 'reach') {
        const hx = Math.round(e.sx - camX), hy = Math.round(e.sy - camY), k = 1 - e.wt / e.def.ability.windup;
        cx.globalAlpha = 0.6; ellipse(cx, hx, hy, 5, 2, C.dustDk); cx.globalAlpha = 1;
        for (let f = -1; f <= 1; f++) R(cx, hx + f * 2, hy - Math.round(k * 7), 1, Math.round(k * 7), '#8fa070');
      }
      if (e.type === 'armadillo' && e.st === 'curl') drawText(cx, '!', x, y - 18, { align: 'c', color: C.warn, outline: C.ink });
      if (e.type === 'rattler' && e.st === 'rear') drawText(cx, '!', x, y - 14, { align: 'c', color: '#8fbf58', outline: C.ink });
      if (e.type === 'mossback' && e.hidden) {
        const bx = Math.round((e.st === 'under' ? e.bx : e.sx) - camX), by = Math.round((e.st === 'under' ? e.by : e.sy) - camY);
        for (let k = 0; k < 5; k++) { const a = this.t * 5 + k * 1.3; R(cx, bx + Math.cos(a) * 8, by + Math.sin(a) * 3, 2, 2, '#9fd0c8'); }
        if (e.st === 'burst') { const r = e.def.ability.r; cx.globalAlpha = 0.3; ellipse(cx, bx, by, r, Math.round(r * 0.6), C.warn); cx.globalAlpha = 1; ring(cx, bx, by, r, ((this.t * 16) | 0) % 2 ? C.warn : C.white, 2, 0.6); }
      }
      if (e.type === 'ironhorse' && e.st === 'warn') {
        const y0 = Math.round(e.ty - 16 - camY), h = 26, k = 1 - e.wt / e.def.ability.windup;
        cx.globalAlpha = 0.12 + k * 0.18; R(cx, 0, y0, this.w, h, C.warn); cx.globalAlpha = 1;
        if (((this.t * (k > 0.7 ? 16 : 8)) | 0) % 2) { R(cx, 0, y0, this.w, 1, C.warn); R(cx, 0, y0 + h - 1, this.w, 1, C.warn); }
        const dir = e.side, off = ((this.t * 60) | 0) % 24;
        for (let xx = (dir > 0 ? off : 24 - off) - 24; xx < this.w + 24; xx += 24) for (let q = 0; q < 4; q++) { R(cx, xx + q * dir, y0 + 13 - 3 + q, 1, 1, C.warn); R(cx, xx + q * dir, y0 + 13 + 3 - q, 1, 1, C.warn); }
        { const l = bossAt(e, 'lamp', e.side); glow(cx, this.st, Math.round(l.x - camX), Math.round(l.y - camY), 16, e.phase === 3 ? '#ff3b30' : '#fff27a', 0.8); }
      }
      if (e.boss && e.inv > 0 && !e.morph) { const r = Math.max(26, e.hw + 6) + Math.sin(this.t * 20) * 2; ring(cx, x, y - e.hy, r, C.gold, 2, Math.min(1, (e.hh + 8) / r)); }
      if (e.boss && e.phase === 3 && (e.type === 'undertaker' || e.type === 'bart') && this.r() < 0.5) this.part(e.x + (this.r() - 0.5) * e.hw, e.y - e.bh + 4, 0, -18, 0.5, e.type === 'undertaker' ? '#7dffb0' : this.col.smoke, 1);
      if (e.boss && e.phase >= 2 && e.type === 'kate' && this.r() < 0.3) { const g0 = bossAt(e, 'gun'); this.part(g0.x, g0.y, 0, -14, 0.6, this.col.smoke, 1); }
    }
  },
};
