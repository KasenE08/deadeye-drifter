// Run-perk effects (mixed into Stage.prototype). Every perk is an effect, not a stat:
// companions (knives, vultures, deputies, turrets, tumbleweeds, dust devils), status
// (burning, WANTED), triggers (on shot, hit, kill, hurt, dash, reload) and their draws.
// Damage is a multiple of your gun's damage (G), so perks grow with your gear.
// Levels live in this.S.pk[id] (an evolution also sets both of its perks).
import { PERK_VALUES as V, at, KNIFE_DMG, STORM_DMG, POSSE_DMG, FIRE_DPS, SENTRY_DMG, WEED_DMG, RING_DMG, BURN_TIME } from '../data/perks.js';
import { GOLD_COIN } from '../data/enemies.js';
import * as SP from '../data/sprites.js';
import { buildSprite, drawSprite, flipped } from '../engine/pixel.js';
import { drawText } from '../engine/font.js';
import { sfx } from '../engine/audio.js';

const TAU = Math.PI * 2;
const R = (cx, x, y, w, h, c) => { cx.fillStyle = c; cx.fillRect(x | 0, y | 0, w | 0, h | 0); };
const d2 = (ax, ay, bx, by) => (ax - bx) ** 2 + (ay - by) ** 2;
const live = (e) => e.hp > 0 && e.spawnT >= 0.15 && !e.untarget && !(e.boss && e.st === 'away');

const BIRD = ['x.......x', 'xx.xxx.xx', '.xxxwxxx.', '...xxx...', '....y....'];
const TURRET = ['...KKKKKK.', '.mmmmmmmmm', 'Kmmkmmkmm.', '.KKmmmm...', '..xx......', '.x..x.....', 'x....x....'];
const WEED = ['..xfxfx..', '.fx.f.xf.', 'xf.x.x.fx', 'f.x.f.x.f', 'xf.x.x.fx', '.fx.f.xf.', '..xfxfx..'];
const FLASK_MAX = (pk) => (pk.medicine ? 2 : 1);

export const PERK_METHODS = {
  /** Per-stage perk state (called once the player exists). */
  perkInit() {
    const p = this.p;
    p.shield = false; p.shieldT = 99; p.fanN = 0; p.hhN = 0; p.stN = 0; p.wantT = 3; p.sentryT = 1.5; p.weedT = 1.2;
    p.dashId = 0; p.dashBack = false; p.trailX = 0; p.trailY = 0; p.nestFast = 0; p.flaskN = FLASK_MAX(this.S.pk); p.flaskT = 0; p.medT = 0;
    p.hatT = 0; p.hatN = 0; p.cannonN = 0; p.souls = 0; // boss gear
    this.pkf = { knA: 0, knR: 24, vults: [], deps: [], turrets: [], weeds: [], devils: [], fire: [], graves: [] };
    const st = this.st;
    this.pkSpr = {
      bird: buildSprite(BIRD, st, { key: 'pk-bird' }),
      turret: buildSprite(TURRET, st, { key: 'pk-turret' }),
      weed: buildSprite(WEED, st, { key: 'pk-weed', mats: { f: '#c8a060', x: '#8a6a3a' } }),
      dep: SP.COWBOY.walk.map((f, i) => buildSprite(f, st, { key: 'pk-dep' + i, mats: { h: '#d8d0c0', j: '#8a2a2a', c: '#4a6a8a' } })),
    };
  },
  gD() { return this.S.damage * this.S.dmgMult; },

  /** A wave starts: the flask refills. */
  perkWave() { this.p.flaskN = FLASK_MAX(this.S.pk); },

  /* ---------------- every frame ---------------- */
  perkTick(dt, alive) {
    const p = this.p, pk = this.S.pk, E = this.enemies, F = this.pkf, t = this.t, G = this.gD();
    if (!F) return;
    const play = alive && this.phase === 'play';
    // Tin Star: recharge
    if (pk.tinstar && !p.shield) { p.shieldT += dt; if (p.shieldT >= at(V.tinstar.every, pk.tinstar) / (pk.badge ? 2 : 1)) { p.shield = true; p.shieldT = 0; if (this.t > 1) sfx('pick'); } }
    if (!pk.tinstar) p.shield = false;
    // boss stops have no waves: the flask comes back every 40s
    if (pk.flask && !this.waves) { p.flaskT += dt; if (p.flaskT > 40) { p.flaskT = 0; p.flaskN = FLASK_MAX(pk); } }
    p.nestFast -= dt; p.medT -= dt;
    // burning enemies
    for (let i = 0; i < E.n; i++) {
      const e = E.items[i];
      if (e.burnT > 0 && e.hp > 0) {
        e.burnT -= dt; e.burnTk -= dt;
        if (this.r() < dt * 10) this.part(e.x + (this.r() - 0.5) * e.rad, e.y - e.hy * 2 * this.r(), 0, -20, 0.35, this.r() < 0.5 ? this.col.fire : '#ff6a3a', 1);
        if (e.burnTk <= 0) { e.burnTk = 0.5; this.quietHit(e, Math.max(1, Math.round(e.burnD * 0.5))); }
      }
    }
    if (!play) { this.perkMoveOnly(dt); return; }
    this.bossGearTick(dt);
    // Spiked Vest: what touches you gets hurt and shoved
    if (pk.spiked) {
      const dmg = Math.round(at(V.spiked.dmg, pk.spiked) * G);
      for (let i = 0; i < E.n; i++) { const e = E.items[i]; if (!live(e) || e.alt > 6) continue; const r = e.rad + 10; if (d2(e.x, e.y, p.x, p.y) < r * r && e.spkT <= t) { e.spkT = t + 0.6; this.damageEnemy(e, dmg, false, e.x - p.x, e.y - p.y, 240); for (let k = 0; k < 4; k++) this.part(e.x, e.y - e.hy, (this.r() - 0.5) * 70, -this.r() * 40, 0.25, this.col.white, 1); } }
    }
    // dash: Afterimage cuts, Trail Blazer fire
    if (p.rollT > 0) {
      if (pk.afterimage) {
        const dmg = Math.round(at(V.afterimage.dmg, pk.afterimage) * G);
        for (let i = 0; i < E.n; i++) { const e = E.items[i]; if (!live(e) || e.dashHit === p.dashId) continue; const r = e.rad + 9; if (d2(e.x, e.y - e.hy * 0.5, p.x, p.y - 8) < r * r) { e.dashHit = p.dashId; this.damageEnemy(e, dmg, false, p.rdx, p.rdy, 160); if (!p.dashBack) { p.dashBack = true; p.rollCd = Math.max(0, p.rollCd - this.S.dashCd * at(V.afterimage.back, pk.afterimage)); } } }
      }
      if (pk.trailblazer && d2(p.x, p.y, p.trailX, p.trailY) > 36) {
        p.trailX = p.x; p.trailY = p.y;
        const life = at(V.trailblazer.dur, pk.trailblazer) * (pk.wildfire ? 2 : 1);
        if (F.fire.length < 90) F.fire.push({ x: p.x, y: p.y, life, max: life });
      }
    }
    // fire patches
    for (let i = F.fire.length - 1; i >= 0; i--) {
      const f = F.fire[i]; f.life -= dt; if (f.life <= 0) { F.fire.splice(i, 1); continue; }
      for (let j = 0; j < E.n; j++) { const e = E.items[j]; if (!live(e) || e.alt > 6 || e.fireT > t) continue; if (d2(e.x, e.y, f.x, f.y) < 100) { e.fireT = t + 0.4; this.quietHit(e, Math.max(1, Math.round(FIRE_DPS * 0.4 * G))); if (pk.burning) this.ignite(e); } }
    }
    // Bowie Knives
    if (pk.knives) {
      const n = at(V.knives.n, pk.knives) * (pk.whirlwind ? 2 : 1), base = pk.whirlwind ? 32 : 24;
      F.knA += dt * (pk.whirlwind ? 5 : 4.2);
      const want = pk.whirlwind && p.rollT > 0 ? 70 : base; F.knR += (want - F.knR) * Math.min(1, dt * (want > F.knR ? 16 : 6));
      const dmg = Math.max(1, Math.round(KNIFE_DMG * G));
      for (let k = 0; k < n; k++) {
        const a = F.knA + k / n * TAU, kx = p.x + Math.cos(a) * F.knR, ky = p.y - 8 + Math.sin(a) * F.knR * 0.75;
        for (let i = 0; i < E.n; i++) { const e = E.items[i]; if (!live(e) || e.knT > t) continue; const r = e.rad + 4; if (d2(e.x, e.y - e.hy, kx, ky) < r * r) { e.knT = t + 0.35; this.damageEnemy(e, dmg, false, e.x - p.x, e.y - p.y, 90); } }
      }
    }
    // WANTED marks
    if (pk.wanted) {
      p.wantT -= dt;
      const want = pk.deadoralive ? 2 : 1;
      let have = 0; for (let i = 0; i < E.n; i++) if (E.items[i].wanted && E.items[i].hp > 0) have++;
      if (have < want && p.wantT <= 0) {
        let best = null, bs = -1;
        for (let i = 0; i < E.n; i++) { const e = E.items[i]; if (!live(e) || e.boss || e.wanted || e.type === 'golden') continue; const sc = e.maxHp + (e.elite ? 1e4 : 0); if (sc > bs) { bs = sc; best = e; } }
        if (best) { best.wanted = true; p.wantT = at(V.wanted.every, pk.wanted); this.num(best.x, best.y - best.hy - 16, 0, false, false, false, 'WANTED!'); sfx('elite'); }
        else p.wantT = 0.5;
      }
    }
    // Vulture Friend
    const nv = pk.vulture ? at(V.vulture.n, pk.vulture) : 0;
    while (F.vults.length < nv) F.vults.push({ x: p.x, y: p.y - 20, a: F.vults.length * Math.PI, st: 'orbit', cd: 1 + F.vults.length * 0.5, tgt: null });
    F.vults.length = nv;
    for (const v of F.vults) {
      v.a += dt * 2.4;
      if (v.st === 'orbit') {
        const tx = p.x + Math.cos(v.a) * 26, ty = p.y - 22 + Math.sin(v.a) * 12;
        v.x += (tx - v.x) * Math.min(1, dt * 6); v.y += (ty - v.y) * Math.min(1, dt * 6);
        v.cd -= dt;
        if (v.cd <= 0) {
          let tg = null;
          if (pk.deadoralive) for (let i = 0; i < E.n; i++) { const e = E.items[i]; if (e.wanted && live(e)) { tg = e; break; } }
          if (!tg) { let bd = 140 * 140; for (let i = 0; i < E.n; i++) { const e = E.items[i]; if (!live(e)) continue; const dd = d2(e.x, e.y, p.x, p.y); if (dd < bd) { bd = dd; tg = e; } } }
          if (tg) { v.st = 'dive'; v.tgt = tg; } else v.cd = 0.4;
        }
      } else {
        const e = v.tgt;
        if (!e || e.hp <= 0) { v.st = 'orbit'; v.cd = 0.3; continue; }
        const tx = e.x, ty = e.y - e.hy - e.alt, dx = tx - v.x, dy = ty - v.y, l = Math.hypot(dx, dy) || 1;
        if (l < 8) {
          const mult = pk.deadoralive && e.wanted ? 2 : 1;
          this.damageEnemy(e, Math.max(1, Math.round(at(V.vulture.dmg, pk.vulture) * G * mult)), false, dx, dy, 70);
          v.st = 'orbit'; v.cd = at(V.vulture.every, pk.vulture); sfx('hit');
        } else { v.x += dx / l * 230 * dt; v.y += dy / l * 230 * dt; }
      }
      // it grabs loot for you
      for (let i = 0; i < this.pickups.n; i++) { const k = this.pickups.items[i]; if (!k.pull && k.t > 0.35 && d2(k.x, k.y, v.x, v.y + 14) < 55 * 55) k.pull = true; }
    }
    // Posse
    const nd = pk.posse ? at(V.posse.n, pk.posse) : 0;
    while (F.deps.length < nd) F.deps.push({ x: p.x, y: p.y, fireT: 0.6, face: 1, sh: 0 });
    F.deps.length = nd;
    const OFF = [[-22, 6], [22, 6], [0, 16]];
    for (let k = 0; k < nd; k++) {
      const d = F.deps[k], o = OFF[k], tx = p.x + o[0] * (k < 2 ? 1 : 0) - (k === 2 ? p.face * 16 : 0), ty = p.y + o[1];
      d.x += (tx - d.x) * Math.min(1, dt * 5); d.y += (ty - d.y) * Math.min(1, dt * 5); d.sh -= dt;
      d.fireT -= dt;
      if (d.fireT <= 0) {
        const tg = this.nearestFrom(d.x, d.y, this.S.range);
        if (tg) { d.face = tg.x >= d.x ? 1 : -1; d.sh = 0.12; this.fire(d.x + d.face * 4, d.y - 12, Math.atan2(tg.y - tg.hy - tg.alt - (d.y - 12), tg.x - d.x), POSSE_DMG * G, false); d.fireT = at(V.posse.every, pk.posse); }
        else d.fireT = 0.3;
      }
    }
    // Sentry Gun / Gatling Nest
    if (pk.gatlingnest) { // Sentry Gun x2, with Fan the Hammer: they stay put, and fire 3x as fast after you reload
      p.sentryT -= dt;
      if (p.sentryT <= 0) {
        p.sentryT = at(V.gatlingnest.every, pk.gatlingnest);
        for (const side of [-1, 1]) F.turrets.push({ x: p.x + side * 14, y: p.y + 2, life: V.gatlingnest.life, fireT: 0.2, perm: false, face: side });
        sfx('slam');
      }
    } else if (pk.sentry) {
      p.sentryT -= dt;
      if (p.sentryT <= 0) { p.sentryT = at(V.sentry.every, pk.sentry); F.turrets.push({ x: p.x + p.face * 10, y: p.y + 2, life: 6, fireT: 0.2, perm: false }); sfx('slam'); }
    }
    for (let i = F.turrets.length - 1; i >= 0; i--) {
      const u = F.turrets[i]; u.life -= dt;
      if (u.life <= 0 || (u.perm && !pk.gatlingnest)) { F.turrets.splice(i, 1); continue; }
      u.fireT -= dt;
      if (u.fireT <= 0) {
        const tg = this.nearestFrom(u.x, u.y, 150);
        if (tg) { u.face = tg.x >= u.x ? 1 : -1; this.fire(u.x + u.face * 6, u.y - 6, Math.atan2(tg.y - tg.hy - tg.alt - (u.y - 6), tg.x - u.x) + (this.r() - 0.5) * 0.12, SENTRY_DMG * G, false); u.fireT = pk.gatlingnest && p.nestFast > 0 ? 0.055 : 0.16; if (this.r() < 0.4) sfx('shot'); }
        else u.fireT = 0.2;
      }
    }
    // Tumbleweeds
    if (pk.tumbleweeds) {
      p.weedT -= dt;
      if (p.weedT <= 0) {
        p.weedT = at(V.tumbleweeds.every, pk.tumbleweeds);
        const tg = this.nearestFrom(p.x, p.y, 220), a = tg ? Math.atan2(tg.y - p.y, tg.x - p.x) : this.r() * TAU;
        F.weeds.push({ x: p.x - Math.cos(a) * 8, y: p.y - Math.sin(a) * 8, vx: Math.cos(a) * 120, vy: Math.sin(a) * 120, life: 2.6, rot: 0, hit: [] });
      }
    }
    for (let i = F.weeds.length - 1; i >= 0; i--) {
      const w = F.weeds[i]; w.life -= dt; if (w.life <= 0) { F.weeds.splice(i, 1); continue; }
      w.x += w.vx * dt; w.y += w.vy * dt; w.rot += dt * 9 * Math.sign(w.vx || 1);
      if (w.x < 14 || w.x > this.W - 14) w.vx = -w.vx; if (w.y < 24 || w.y > this.H - 8) w.vy = -w.vy;
      if (this.r() < dt * 12) this.part(w.x, w.y, -w.vx * 0.1, -6, 0.4, this.col.dust, 1);
      for (let j = 0; j < E.n; j++) { const e = E.items[j]; if (!live(e) || e.alt > 6 || w.hit.includes(e)) continue; const r = e.rad + 5; if (d2(e.x, e.y, w.x, w.y) < r * r) { w.hit.push(e); this.damageEnemy(e, Math.max(1, Math.round(WEED_DMG * G)), false, w.vx, w.vy, 260); if (!e.boss) e.stun = Math.max(e.stun, 0.3); } }
    }
    // Dust Devils
    for (let i = F.devils.length - 1; i >= 0; i--) {
      const dv = F.devils[i]; dv.life -= dt; dv.tk -= dt; if (dv.life <= 0) { F.devils.splice(i, 1); continue; }
      const tg = this.nearestFrom(dv.x, dv.y, 200);
      if (tg) { const dx = tg.x - dv.x, dy = tg.y - dv.y, l = Math.hypot(dx, dy) || 1; dv.x += dx / l * 45 * dt; dv.y += dy / l * 45 * dt; }
      const hit = dv.tk <= 0; if (hit) dv.tk = 0.3;
      for (let j = 0; j < E.n; j++) {
        const e = E.items[j]; if (!live(e) || e.boss) continue;
        const dx = dv.x - e.x, dy = dv.y - e.y, dd = dx * dx + dy * dy;
        if (dd < 60 * 60) { const l = Math.sqrt(dd) || 1; e.x += dx / l * 40 * dt; e.y += dy / l * 40 * dt; }
        if (hit && dd < 24 * 24) this.quietHit(e, Math.max(1, Math.round(0.5 * G)));
      }
      if (this.r() < dt * 30) { const a = this.r() * TAU, rr = 4 + this.r() * 12; this.part(dv.x + Math.cos(a) * rr, dv.y - this.r() * 26, -Math.sin(a) * 40, -10, 0.4, this.r() < 0.5 ? this.col.dust : this.col.dustDk, 1); }
    }
  },
  /** Companions keep following while the fight is paused between phases (no attacks). */
  perkMoveOnly(dt) {
    const p = this.p, F = this.pkf;
    for (const v of F.vults) { v.a += dt * 2.4; v.st = 'orbit'; const tx = p.x + Math.cos(v.a) * 26, ty = p.y - 22 + Math.sin(v.a) * 12; v.x += (tx - v.x) * Math.min(1, dt * 6); v.y += (ty - v.y) * Math.min(1, dt * 6); }
    F.knA += dt * 4.2;
    for (let i = F.fire.length - 1; i >= 0; i--) { F.fire[i].life -= dt; if (F.fire[i].life <= 0) F.fire.splice(i, 1); }
    for (let i = F.graves.length - 1; i >= 0; i--) { F.graves[i].life -= dt; if (F.graves[i].life <= 0) F.graves.splice(i, 1); }
  },

  /** Nearest live enemy to (x, y) within range. */
  nearestFrom(x, y, range) {
    const E = this.enemies; let best = null, bd = range * range;
    for (let i = 0; i < E.n; i++) { const e = E.items[i]; if (!live(e)) continue; if (e.x < 0 || e.x > this.W || e.y < 0 || e.y > this.H + 10) continue; const dd = d2(e.x, e.y, x, y); if (dd < bd) { bd = dd; best = e; } }
    return best;
  },
  /** Damage over time (no sound, no knockback). */
  /** Boss gear powers that tick: Bart's Black Hat (quickdraw timer), Iron Horse Boots (steam charge), Undertaker's hands. */
  bossGearTick(dt) {
    const p = this.p, fx = this.S.fx, E = this.enemies, G = this.gD(), F = this.pkf;
    if (fx.blackhat && p.hatN <= 0) {
      p.hatT += dt;
      if (p.hatT >= 5) { p.hatT = 0; p.hatN = 6; sfx('spin'); this.num(p.x, p.y - 34, 0, false, false, false, 'QUICKDRAW'); }
    }
    if (fx.ironhorse && p.rollT > 0) {
      if (this.r() < dt * 50) this.part(p.x - p.rdx * 8 + (this.r() - 0.5) * 8, p.y - 4 - this.r() * 10, -p.rdx * 30 + (this.r() - 0.5) * 30, -20 - this.r() * 30, 0.45, this.r() < 0.5 ? '#e8ecf0' : '#a8b0bc', 2);
      const dmg = Math.max(1, Math.round(1.5 * G));
      for (let i = 0; i < E.n; i++) {
        const e = E.items[i]; if (!live(e) || e.ramHit === p.dashId) continue;
        const r = e.rad + 12;
        if (d2(e.x, e.y - e.hy * 0.5, p.x, p.y - 8) < r * r) {
          e.ramHit = p.dashId; this.damageEnemy(e, dmg, false, p.rdx, p.rdy, 340);
          if (!e.boss) e.stun = Math.max(e.stun, 0.35);
          this.shakeBy(1.2);
          for (let k = 0; k < 6; k++) this.part(e.x, e.y - e.hy, (this.r() - 0.5) * 80, -this.r() * 50, 0.4, k % 2 ? '#e8ecf0' : '#c8ccd4', 2);
        }
      }
    }
    for (let i = F.graves.length - 1; i >= 0; i--) {
      const g = F.graves[i]; g.life -= dt;
      if (g.life <= 0) { F.graves.splice(i, 1); continue; }
      for (const e of g.held) if (live(e) && e.graveId === g.id) { e.x += (g.hx.get(e) - e.x) * Math.min(1, dt * 20); e.stun = Math.max(e.stun, 0.05); }
    }
  },
  /** Undertaker's Shroud: a kill raises grave hands that hold the enemies around it for 1.5s. */
  graveHands(x, y) {
    const F = this.pkf, E = this.enemies, t = this.t; if (F.graves.length > 12) return;
    const g = { id: ++this._graveN || (this._graveN = 1), x, y, life: 1.5, held: [], hx: new Map() };
    for (let i = 0; i < E.n; i++) {
      const e = E.items[i]; if (!live(e) || e.alt > 6 || (e.graveUntil || 0) > t) continue;
      if (d2(e.x, e.y, x, y) > 44 * 44) continue;
      e.graveId = g.id; e.graveUntil = t + (e.boss ? 4 : 2.5);
      if (e.boss) { e.stun = Math.max(e.stun || 0, 0.5); continue; }
      e.stun = Math.max(e.stun, 1.5); g.held.push(e); g.hx.set(e, e.x);
    }
    F.graves.push(g);
    for (let k = 0; k < 6; k++) this.part(x + (this.r() - 0.5) * 20, y, (this.r() - 0.5) * 30, -this.r() * 25, 0.5, k % 2 ? '#5a4a3a' : '#3a3a4a', 2);
  },
  /** Mossback Shell: getting hit splashes swamp acid on everything close. */
  acidSplash() {
    const p = this.p, E = this.enemies, dmg = Math.max(1, Math.round(1.5 * this.gD()));
    for (let i = 0; i < E.n; i++) { const e = E.items[i]; if (!live(e)) continue; if (d2(e.x, e.y, p.x, p.y) < 56 * 56) { this.damageEnemy(e, dmg, false, e.x - p.x, e.y - p.y, 160); if (e.hp > 0 && !(e.burnT > 0)) { e.burnD = 0.4 * this.gD(); e.burnT = 2; e.burnTk = 0.5; } } }
    for (let k = 0; k < 18; k++) { const a = k / 18 * TAU; this.part(p.x, p.y - 6, Math.cos(a) * (70 + this.r() * 40), Math.sin(a) * (35 + this.r() * 20) - 10, 0.45, k % 3 ? '#7ac850' : '#c8f070', 2); }
  },
  /** Jack's Lantern: 15 stored souls break loose and hit every enemy on screen. */
  soulStorm() {
    const E = this.enemies, dmg = Math.max(1, Math.round(4 * this.gD()));
    sfx('star'); this.shakeBy(2.4); this.num(this.p.x, this.p.y - 36, 0, false, false, false, 'SOUL STORM');
    const hit = [];
    for (let i = 0; i < E.n; i++) { const e = E.items[i]; if (live(e) && e.x > -10 && e.x < this.W + 10 && e.y > -10 && e.y < this.H + 20) hit.push(e); }
    for (const e of hit) {
      for (let k = 0; k < 8; k++) this.part(e.x + (this.r() - 0.5) * 10, e.y - this.r() * 30, (this.r() - 0.5) * 20, -40 - this.r() * 50, 0.6, k % 2 ? '#6cf0a0' : '#3fd8c4', 2);
      this.damageEnemy(e, dmg, false, 0, -1, 60);
    }
  },
  quietHit(e, dmg) { this._quiet = true; this.damageEnemy(e, dmg, false, 0, 0, 0); this._quiet = false; },
  ignite(e) { const pk = this.S.pk; if (!pk.burning) return; e.burnT = BURN_TIME; e.burnD = at(V.burning.dps, pk.burning) * this.gD(); if (!(e.burnTk > 0)) e.burnTk = 0.5; },

  /* ---------------- triggers ---------------- */
  /** Dash start. */
  perkDash() { const p = this.p; p.dashId++; p.dashBack = false; p.trailX = -999; p.trailY = -999; },

  /** Reload start: Reload Ring, Gatling Nest burst, Dust Devil. */
  perkReload() {
    const p = this.p, pk = this.S.pk, G = this.gD();
    if (pk.reloadring) {
      const n = at(V.reloadring.n, pk.reloadring), a0 = this.r() * TAU;
      for (let k = 0; k < n; k++) this.fire(p.x, p.y - 10, a0 + k / n * TAU, RING_DMG * G, false);
      sfx('spin');
    }
    if (pk.gatlingnest) p.nestFast = V.gatlingnest.fast;
    if (pk.dustdevil && this.pkf.devils.length < 3) { this.pkf.devils.push({ x: p.x, y: p.y, life: 5, tk: 0 }); sfx('dash'); }
  },
  /** Reload done: Fan the Hammer. */
  perkReloaded() { const pk = this.S.pk; if (pk.fan) this.p.fanN = at(V.fan.n, pk.fan); },

  /**
   * About to fire a shot: returns this shot's modifiers. Headhunter (sure crits), Storm Rounds (every 6th),
   * Last Bullet / Buckshot (the cylinder's last round).
   */
  perkShot() {
    const p = this.p, pk = this.S.pk, o = { sure: false, storm: false, mult: 1, boom: 0, buck: 0, fan: false };
    if (pk.headhunter && ++p.hhN >= at(V.headhunter.every, pk.headhunter)) { p.hhN = 0; o.sure = true; }
    if (pk.storm && ++p.stN >= 6) { p.stN = 0; o.storm = true; }
    if (pk.lastbullet && p.ammo === 1) {
      o.mult = at(V.lastbullet.mult, pk.lastbullet);
      if (pk.buckshot) o.buck = 8; else o.boom = 26;
    }
    if (p.fanN > 0) { p.fanN--; o.fan = true; }
    const fx = this.S.fx;
    if (fx.blackhat && p.hatN > 0) { p.hatN--; o.quick = true; }                  // Bart's Black Hat
    if (fx.cannon && ++p.cannonN >= 3) { p.cannonN = 0; o.cannon = true; if (!o.boom) o.boom = 30; } // Kate's Hand Cannon
    return o;
  },

  /** A player bullet hit e (after damage). */
  perkHit(e, bl) {
    const pk = this.S.pk;
    if (pk.burning && e.hp > 0) this.ignite(e);
    if (bl.storm) { bl.storm = false; this.chainLightning(e, Math.round(STORM_DMG * this.gD()), at(V.storm.n, pk.storm)); }
    if (bl.sure && pk.thunderhead) { bl.sure = false; this.chainLightning(e, Math.round(STORM_DMG * this.gD()), at(V.storm.n, pk.storm)); }
    if (bl.boom) { const r = bl.boom; bl.boom = 0; this.miniBlast(bl.x, bl.y, r, Math.round(bl.dmg * 0.6), '#ffb347', e); }
  },

  /** A (non-boss) enemy died. */
  perkKill(e) {
    const pk = this.S.pk, b = this.b, y0 = e.y - e.hy - e.alt;
    if (pk.explosive && (!this._inBoom || (pk.cluster && this._inBoom < 2))) {
      this._inBoom = (this._inBoom || 0) + 1;
      this.miniBlast(e.x, y0, at(V.explosive.r, pk.explosive), Math.round(at(V.explosive.dmg, pk.explosive) * this.gD()), '#ff8a3a', e);
      this._inBoom--;
    }
    if (pk.snakeoil && this.r() < at(V.snakeoil.chance, pk.snakeoil)) this.healP(Math.max(4, Math.round(this.S.maxHp * 0.04)));
    if (e.wanted && !this.o.lab) {
      e.wanted = false;
      const n = at(V.wanted.coins, pk.wanted || 1), p0 = this.pickups.n;
      for (let i = 0; i < n; i++) this.drop('coin', e.x, y0, GOLD_COIN.elite);
      if (pk.deadoralive) for (let i = p0; i < this.pickups.n; i++) this.pickups.items[i].pull = true;
      this.healP(Math.round(this.S.maxHp * 0.1));
      this.num(e.x, y0 - 12, 0, false, false, false, 'BOUNTY!');
      sfx('jackpot');
    }
    const fx = this.S.fx;
    if (fx.shroud && !this.o.lab) this.graveHands(e.x, e.y);
    if (fx.lantern && !this.o.lab) {
      const p = this.p; p.souls++;
      for (let k = 0; k < 3; k++) this.part(e.x, y0, (p.x - e.x) * 1.6 + (this.r() - 0.5) * 20, (p.y - 12 - y0) * 1.6, 0.5, '#6cf0a0', 1);
      if (p.souls >= 15) { p.souls = 0; this.soulStorm(); }
    }
    if (pk.wildfire && e.burnT > 0) {
      const E = this.enemies;
      for (let i = 0; i < E.n; i++) { const o = E.items[i]; if (o === e || !live(o)) continue; if (d2(o.x, o.y, e.x, e.y) < 45 * 45) this.ignite(o); }
      for (let i = 0; i < 10; i++) { const a = this.r() * TAU; this.part(e.x, y0, Math.cos(a) * 60, Math.sin(a) * 40, 0.4, this.col.fire, 2); }
    }
  },

  /** About to be hurt: Tin Star blocks it. Returns true if blocked. */
  perkBlock() {
    const p = this.p, pk = this.S.pk;
    if (!pk.tinstar || !p.shield) return false;
    p.shield = false; p.shieldT = 0; p.inv = Math.max(p.inv, 0.6);
    sfx('gavel'); this.shakeBy(1.2);
    this.num(p.x, p.y - 28, 0, false, false, false, 'BLOCKED');
    for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; this.part(p.x, p.y - 10, Math.cos(a) * 80, Math.sin(a) * 60, 0.35, i % 2 ? this.col.gold : this.col.white, 2); }
    if (pk.badge) { // Sheriff's Badge: the shield bursts outward
      const E = this.enemies, dmg = Math.round(2 * this.gD());
      for (let i = 0; i < E.n; i++) { const e = E.items[i]; if (!live(e)) continue; if (d2(e.x, e.y, p.x, p.y) < 60 * 60) { this.damageEnemy(e, dmg, false, e.x - p.x, e.y - p.y, 320); if (!e.boss) e.stun = Math.max(e.stun, 0.4); } }
      const f = this.flashes.spawn(); if (f) { f.x = p.x; f.y = p.y - 8; f.life = 0.2; f.r = 60; }
    }
    return true;
  },
  /** Just took a hit (still alive): Whiskey Flask. */
  perkHurt() {
    const p = this.p, pk = this.S.pk, b = this.b;
    if (pk.flask && p.flaskN > 0 && b.hp > 0 && b.hp < this.S.maxHp * 0.3) {
      p.flaskN--;
      this.healP(Math.round(this.S.maxHp * at(V.flask.heal, pk.flask)));
      this.num(p.x, p.y - 40, 0, false, false, false, 'GULP!');
      sfx('revive');
    }
  },
  /** Heal the player (perk heals); Medicine Show turns every heal into a shockwave. */
  healP(h) {
    const b = this.b, p = this.p;
    h = Math.min(h, this.S.maxHp - b.hp);
    if (h > 0) { b.hp += h; this.num(p.x, p.y - 30, h, false, true); }
    if (this.S.pk.medicine && p.medT <= 0) {
      p.medT = 0.5;
      const E = this.enemies, dmg = Math.round(1.5 * this.gD());
      for (let i = 0; i < E.n; i++) { const e = E.items[i]; if (!live(e)) continue; if (d2(e.x, e.y, p.x, p.y) < 50 * 50) this.damageEnemy(e, dmg, false, e.x - p.x, e.y - p.y, 200); }
      for (let i = 0; i < 20; i++) { const a = i / 20 * TAU; this.part(p.x, p.y - 8, Math.cos(a) * 110, Math.sin(a) * 80, 0.35, i % 2 ? '#9fe36a' : this.col.white, 2); }
    }
  },

  /** Bullet Storm: bounce off the edges of the view (and the world). */
  edgeBounce(bl) {
    const x0 = Math.max(2, this.cam.x), x1 = Math.min(this.W - 2, this.cam.x + this.w), y0 = Math.max(2, this.cam.y), y1 = Math.min(this.H - 2, this.cam.y + this.h);
    let b = false;
    if (bl.x < x0 && bl.vx < 0) { bl.vx = -bl.vx; b = true; } else if (bl.x > x1 && bl.vx > 0) { bl.vx = -bl.vx; b = true; }
    if (bl.y < y0 && bl.vy < 0) { bl.vy = -bl.vy; b = true; } else if (bl.y > y1 && bl.vy > 0) { bl.vy = -bl.vy; b = true; }
    if (b) { bl.nh = 0; bl.pierce = Math.max(bl.pierce, this.S.pierce); } // back for another pass: everyone's fair game again
  },

  /* ---------------- drawing ---------------- */
  /** Ground layer: fire trail, dust devils' base, WANTED rings, the Tin Star. */
  drawPerkGround(cx, camX, camY) {
    const F = this.pkf; if (!F) return;
    const C = this.col, t = this.t;
    for (const f of F.fire) {
      const x = f.x - camX, y = f.y - camY, k = Math.min(1, f.life / 0.6);
      cx.globalAlpha = 0.55 * k; R(cx, x - 5, y - 2, 10, 4, '#8a2a10'); cx.globalAlpha = k;
      const j = ((t * 14 + f.x) | 0) % 3;
      R(cx, x - 3 + j, y - 4, 2, 3, C.fire); R(cx, x + 1 - j, y - 5, 2, 4, '#ff6a3a'); R(cx, x - 1, y - 3 - j, 1, 2, '#fff27a');
      cx.globalAlpha = 1;
    }
    for (const g of F.graves) {
      const k = Math.min(1, (1.5 - g.life) / 0.15, g.life / 0.2);
      const spots = [{ x: g.x, y: g.y }]; for (const e of g.held) if (e.hp > 0 && e.graveId === g.id) spots.push(e);
      for (const q of spots) {
        const x = Math.round(q.x - camX), y = Math.round(q.y - camY), hgt = Math.round(6 * k);
        cx.globalAlpha = 0.5; R(cx, x - 6, y - 1, 12, 3, '#2a2018'); cx.globalAlpha = 1;
        for (const sx of [-4, 3]) { R(cx, x + sx, y - hgt, 2, hgt, '#c8c0a8'); R(cx, x + sx - 1, y - hgt - 1, 1, 2, '#c8c0a8'); R(cx, x + sx + 2, y - hgt - 1, 1, 2, '#c8c0a8'); R(cx, x + sx, y - hgt - 2, 1, 1, '#e8e0c8'); }
      }
    }
    for (let i = 0; i < this.enemies.n; i++) { const e = this.enemies.items[i]; if (!e.wanted || e.hp <= 0) continue; const x = e.x - camX, y = e.y - camY; const pulse = ((t * 4) | 0) % 2; cx.globalAlpha = 0.8; for (let a = 0; a < 20; a++) { const q = a / 20 * TAU; R(cx, x + Math.cos(q) * (e.rad + 4 + pulse), y + Math.sin(q) * (e.rad + 4 + pulse) * 0.45, 1, 1, C.gold); } cx.globalAlpha = 1; }
  },
  /** Above the y-sorted world: knives, deputies, turrets, tumbleweeds, dust devils, vultures, WANTED tags, shield. */
  drawPerkTop(cx, camX, camY) {
    const F = this.pkf; if (!F) return;
    const C = this.col, p = this.p, pk = this.S.pk, t = this.t, S = this.pkSpr;
    for (const u of F.turrets) { const x = u.x - camX, y = u.y - camY; drawSprite(cx, S.turret, x, y, { flip: (u.face || 1) < 0 }); if (!u.perm && u.life < 1.5 && ((t * 8) | 0) % 2) R(cx, x - 1, y - 12, 2, 2, C.warn); }
    for (const d of F.deps) { const fr = S.dep[d.sh > 0 ? 1 : (((t * 8) | 0) % 4)], x = d.x - camX, y = d.y - camY; cx.globalAlpha = 0.22; R(cx, x - 5, y - 1, 10, 2, C.shadow); cx.globalAlpha = 1; drawSprite(cx, fr, x, y, { flip: d.face < 0 }); }
    for (const w of F.weeds) { const s = S.weed, x = Math.round(w.x - camX), y = Math.round(w.y - camY - 4); cx.save(); cx.translate(x, y); cx.rotate(w.rot); cx.drawImage(s.c, -(s.w >> 1), -(s.h >> 1)); cx.restore(); }
    for (const dv of F.devils) {
      const x = dv.x - camX, y = dv.y - camY;
      for (let k = 0; k < 9; k++) { const hh = k * 3, rw = 3 + k * 1.4, a = t * 12 + k; R(cx, x + Math.cos(a) * rw - 1, y - hh, 3, 2, k % 2 ? C.dust : C.dustDk); R(cx, x - Math.cos(a) * rw - 1, y - hh - 1, 2, 2, C.dustDk); }
    }
    if (pk.knives) {
      const n = at(V.knives.n, pk.knives) * (pk.whirlwind ? 2 : 1);
      for (let k = 0; k < n; k++) {
        const a = F.knA + k / n * TAU, kx = p.x + Math.cos(a) * F.knR - camX, ky = p.y - 8 + Math.sin(a) * F.knR * 0.75 - camY, ta = a + Math.PI / 2;
        const ux = Math.cos(ta), uy = Math.sin(ta) * 0.75;
        for (let q = -3; q <= 3; q++) R(cx, kx + ux * q - 1, ky + uy * q - 1, 3, 3, C.ink);
        for (let q = -1; q <= 3; q++) R(cx, kx + ux * q, ky + uy * q, 1, 1, '#d8dee6');
        for (let q = -3; q <= -2; q++) R(cx, kx + ux * q, ky + uy * q, 1, 1, '#8a5a2b');
      }
    }
    for (const v of F.vults) { const x = v.x - camX, y = v.y - camY; cx.globalAlpha = 0.2; R(cx, x - 3, y + 18, 6, 2, C.shadow); cx.globalAlpha = 1; const flap = ((t * 10) | 0) % 2; drawSprite(cx, S.bird, x, y + flap, { anchor: 'c', flip: v.st === 'dive' && v.tgt && v.tgt.x < v.x }); }
    for (let i = 0; i < this.enemies.n; i++) { const e = this.enemies.items[i]; if (!e.wanted || e.hp <= 0) continue; const fr = e.frames && e.frames[0]; const top = e.y - camY - (fr ? fr.h : 16) - e.alt - 6; R(cx, e.x - camX - 5, top - 6, 11, 8, C.ink); R(cx, e.x - camX - 4, top - 5, 9, 6, '#e9d8a8'); drawText(cx, '$', e.x - camX, top - 5, { align: 'c', font: 'small', color: '#8a2a10' }); }
    if (this.S.fx.lantern && p.souls > 0) { const x = p.x - camX, y = p.y - camY - 12; for (let a = 0; a < p.souls; a++) { const q = a / 15 * TAU + t * 1.5; R(cx, Math.round(x + Math.cos(q) * 15), Math.round(y + Math.sin(q) * 7), 1, 1, a % 2 ? '#6cf0a0' : '#3fd8c4'); } }
    if (this.S.fx.blackhat && p.hatN > 0) { const x = p.x - camX, y = p.y - camY - 30; for (let a = 0; a < p.hatN; a++) R(cx, Math.round(x - p.hatN * 1.5 + a * 3), y, 2, 2, C.gold); }
    if (pk.tinstar && p.shield) { const x = p.x - camX, y = p.y - camY - 10; for (let a = 0; a < 24; a++) { const q = a / 24 * TAU + t; if (a % 3 === 0) continue; R(cx, x + Math.cos(q) * 13, y + Math.sin(q) * 14, 1, 1, C.gold); } }
  },
};
