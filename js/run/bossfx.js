// Boss phase changes. Every boss flashes white, shakes the screen and swaps to
// its next look; on top of that each boss has its own transformation (MORPH).
// The boss can't be hurt while it plays (PHASE_INV). Mixed into Stage.prototype.
import { silhouette, drawSprite } from '../engine/pixel.js';
import { glow } from '../engine/fx.js';
import { sfx } from '../engine/audio.js';
import { bossAt } from './foes.js';
import { PHASE_INV } from '../data/foes.js';

const TAU = Math.PI * 2;
const R = (cx, x, y, w, h, c) => { cx.fillStyle = c; cx.fillRect(x | 0, y | 0, w | 0, h | 0); };
function ellipse(cx, x, y, rx, ry, c) { cx.fillStyle = c; for (let dy = -ry; dy <= ry; dy++) { const hw = Math.floor(rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry))) + 0.3); cx.fillRect((x - hw) | 0, (y + dy) | 0, hw * 2 + 1, 1); } }

/** Fire once when the morph passes k = at. */
const at = (m, key, k, t) => (k >= t && !m.done[key] ? (m.done[key] = 1) : 0);
/** Particle burst: n parts from (x,y), speed sp, upward bias up, gravity g. */
function burst(s, x, y, n, sp, life, cols, size = 2, up = 0, g = 0, spread = 1) {
  for (let i = 0; i < n; i++) {
    const a = s.r() * TAU, v = sp * (0.35 + s.r() * 0.65);
    s.part(x + (s.r() - 0.5) * spread, y, Math.cos(a) * v, Math.sin(a) * v * 0.7 - up, life * (0.6 + s.r() * 0.4), cols[i % cols.length], size, g);
  }
}
const body = (s, e) => ({ x: e.x + (s.r() - 0.5) * e.hw * 1.6, y: e.y - s.r() * e.bh * 0.85 });

const SMOKE = ['#8a8a92', '#b8b8c0', '#6a6a72'], FIRE = ['#ff6a1a', '#ffc040', '#ff3b30', '#fff27a'], GHOST = ['#7dffb0', '#d8fff0', '#3ac07a'];
const WATER = ['#9fd0c8', '#d8fff0', '#5a8f7a'], DIRT = ['#6e4e30', '#4a3424', '#9a7a52'], SOUL = ['#5fd4ff', '#dff8ff', '#2a5ad8'];

/**
 * Per boss, per new phase (2 or 3):
 *  swap: when the new look snaps in. mode: 'swap' | 'sink' (old sinks into the
 *  ground, new rises out) | 'flicker' (old/new strobe while it changes) | 'slide'.
 *  tick(s, e, m, k, dt): the effects, k = 0..1 through the morph.
 */
const MORPH = {
  bart: {
    2: { swap: 0.2, mode: 'swap', // his hat gets shot clean off, then he throws the coat open and draws a 2nd gun
      tick(s, e, m, k) {
        const h = bossAt(e, 'head');
        if (at(m, 'shot', k, 0.12)) { sfx('eshot'); m.hat = { x: h.x, y: h.y - 4, vx: -e.face * 55, vy: -150, r: 0 }; burst(s, h.x, h.y - 4, 10, 70, 0.35, ['#fff27a', '#ffffff']); }
        if (at(m, 'gun', k, 0.55)) { sfx('cock'); const g = bossAt(e, 'gun', -e.face); burst(s, g.x, g.y, 8, 50, 0.3, ['#fff27a', '#c9d2da']); }
      } },
    3: { swap: 0.45, mode: 'swap', // winged: blood flies, then both guns go off into the sky
      tick(s, e, m, k) {
        const h = bossAt(e, 'head');
        if (at(m, 'hit', k, 0.1)) { sfx('hurt'); burst(s, h.x, h.y + 6, 18, 90, 0.5, ['#b0302c', '#7a1a14', '#d84040'], 2, 30, 300); }
        if (at(m, 'guns', k, 0.5)) { sfx('eshot'); for (const f of [1, -1]) { const g = bossAt(e, 'gun', f * e.face); burst(s, g.x, g.y, 14, 45, 0.9, SMOKE, 2, 40); s.part(g.x, g.y - 4, 0, -220, 0.25, '#fff27a', 2); } }
      } },
  },
  kate: {
    2: { swap: 0.5, mode: 'swap', // a cloud of powder smoke, and she comes out with the cannon on her shoulders
      tick(s, e, m, k) {
        if (k < 0.55 && s.r() < 0.9) { const b = body(s, e); s.part(b.x, b.y, (s.r() - 0.5) * 40, -10 - s.r() * 20, 0.8, SMOKE[(s.r() * 3) | 0], 3); }
        if (at(m, 'heave', k, 0.5)) { sfx('slam'); const g = bossAt(e, 'gun'); burst(s, g.x, g.y, 12, 80, 0.4, FIRE); }
      } },
    3: { swap: 0.5, mode: 'slide', // her powder store blows up; she rolls back in on a burning keg cart
      tick(s, e, m, k) {
        if (at(m, 'boom', k, 0.25)) { sfx('explosion'); s.shakeBy(5); burst(s, e.x, e.y - 12, 34, 150, 0.7, FIRE, 2, 30); burst(s, e.x, e.y - 6, 14, 120, 0.9, DIRT, 2, 60, 280); s.paleT = Math.max(s.paleT || 0, 0.3); }
        if (k > 0.5 && s.r() < 0.6) { const b = body(s, e); s.part(b.x, e.y - 4 - s.r() * 10, 0, -30, 0.5, FIRE[(s.r() * 4) | 0], 2); }
      } },
  },
  undertaker: {
    2: { swap: 0.6, mode: 'flicker', // his skin cracks away in green ghost-fire, bone shards fly
      tick(s, e, m, k) {
        if (at(m, 'bell', k, 0.05)) sfx('bell');
        if (s.r() < 0.8) { const b = body(s, e); s.part(b.x, b.y, 0, -30 - s.r() * 30, 0.6, GHOST[(s.r() * 3) | 0], 2); }
        if (at(m, 'shards', k, 0.5)) { sfx('bonk'); burst(s, e.x, e.y - e.hy, 16, 110, 0.5, ['#e4dccb', '#cdc3b4'], 2, 20, 200); }
      } },
    3: { swap: 0.5, mode: 'sink', // sinks into his own grave and claws back out as a floating skeleton
      tick(s, e, m, k) {
        if (at(m, 'down', k, 0.05)) sfx('bell');
        if (at(m, 'up', k, 0.5)) { sfx('summon'); s.shakeBy(3); burst(s, e.x, e.y - 2, 26, 110, 0.7, DIRT, 2, 50, 300, e.hw); }
        if (s.r() < 0.6) s.part(e.x + (s.r() - 0.5) * e.hw * 1.5, e.y - 2, 0, -40, 0.6, GHOST[(s.r() * 3) | 0], 2);
      } },
  },
  ironhorse: {
    2: { swap: 0.5, mode: 'swap', // armour plates slam on, sparks fly, the boiler starts to glow
      tick(s, e, m, k) {
        for (const [key, t] of [['a', 0.12], ['b', 0.26], ['c', 0.4]]) if (at(m, key, k, t)) { sfx('bonk'); s.shakeBy(1.5); const b = body(s, e); burst(s, b.x, b.y, 12, 110, 0.35, ['#fff27a', '#ffc040', '#ffffff'], 1); }
        if (at(m, 'steam', k, 0.5)) { sfx('whistle'); const st = bossAt(e, 'stack'); burst(s, st.x, st.y, 18, 60, 0.9, ['#ffffff', '#d8d8e0'], 3, 70); }
      } },
    3: { swap: 0.45, mode: 'swap', // the boiler blows: a column of fire out of the stack
      tick(s, e, m, k) {
        if (at(m, 'w', k, 0.05)) sfx('whistle');
        if (at(m, 'blow', k, 0.45)) { sfx('explosion'); s.shakeBy(6); s.paleT = Math.max(s.paleT || 0, 0.3); const b = bossAt(e, 'head'); burst(s, b.x, b.y, 24, 140, 0.5, FIRE, 2, 20); }
        if (k > 0.45 && s.r() < 0.9) { const st = bossAt(e, 'stack'); s.part(st.x + (s.r() - 0.5) * 8, st.y, (s.r() - 0.5) * 30, -90 - s.r() * 60, 0.5, FIRE[(s.r() * 4) | 0], 3); }
      } },
  },
  mossback: {
    2: { swap: 0.5, mode: 'sink', // dives under the black water and surfaces with its hide split open
      tick(s, e, m, k) {
        if (at(m, 'dive', k, 0.05)) { sfx('splat'); burst(s, e.x, e.y, 20, 90, 0.6, WATER, 2, 40, 260, e.hw); }
        if (at(m, 'rise', k, 0.55)) { sfx('splat'); s.shakeBy(3); burst(s, e.x, e.y, 30, 120, 0.7, WATER, 2, 60, 260, e.hw * 1.5); }
        if (k > 0.55 && s.r() < 0.7) { const b = body(s, e); s.part(b.x, b.y, 0, -26, 0.6, '#8affc0', 1); }
      } },
    3: { swap: 0.5, mode: 'roar', // jaws gape in a long roar, then vines whip out and the wisps burst free
      tick(s, e, m, k) {
        if (at(m, 'roar', k, 0.08)) { sfx('roar'); s.shakeBy(4); }
        if (k < 0.5 && s.r() < 0.5) { const g = bossAt(e, 'gun'); s.part(g.x, g.y, e.face * (60 + s.r() * 40), (s.r() - 0.5) * 50, 0.3, '#d8fff0', 1); }
        if (at(m, 'vines', k, 0.5)) { sfx('lunge'); for (let i = 0; i < 14; i++) { const a = -Math.PI * (0.1 + s.r() * 0.8); s.part(e.x + (s.r() - 0.5) * e.hw, e.y - e.hh, Math.cos(a) * 140, Math.sin(a) * 140, 0.35, i % 2 ? '#3e5a2a' : '#b0c060', 2, 300); } burst(s, e.x, e.y - e.hy, 16, 70, 1, ['#8affc0', '#d8fff0'], 2, 30); }
      } },
  },
  jack: {
    2: { swap: 0.5, mode: 'sink', // the ground splits in blue fire and he rises back out on a skeleton horse
      tick(s, e, m, k) {
        if (at(m, 'split', k, 0.08)) { sfx('summon'); for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; s.part(e.x + Math.cos(a) * 30, e.y + Math.sin(a) * 10, 0, -40, 0.8, SOUL[i % 3], 2); } }
        if (at(m, 'ride', k, 0.55)) { sfx('whistle'); s.shakeBy(3); burst(s, e.x, e.y, 24, 100, 0.7, DIRT, 2, 50, 280, e.hw); }
        if (s.r() < 0.7) s.part(e.x + (s.r() - 0.5) * 50, e.y - 2, 0, -50, 0.5, SOUL[(s.r() * 3) | 0], 2);
      } },
    3: { swap: 0.45, mode: 'swap', // his empty head bursts into blue flame; the horse catches too
      tick(s, e, m, k) {
        const h = bossAt(e, 'head');
        if (k < 0.45 && s.r() < 0.5) s.part(h.x + (s.r() - 0.5) * 6, h.y, 0, -30, 0.4, SOUL[(s.r() * 3) | 0], 1);
        if (at(m, 'ignite', k, 0.45)) { sfx('screech'); s.paleT = 0.6; burst(s, h.x, h.y, 30, 120, 0.7, SOUL, 2, 60); }
        if (k > 0.45 && s.r() < 0.8) { const b = body(s, e); s.part(b.x, b.y, 0, -45, 0.45, SOUL[(s.r() * 3) | 0], 2); }
      } },
  },
};

export const BOSSFX_METHODS = {
  startMorph(e, ph, oldFrames) {
    e.morph = { t: 0, dur: PHASE_INV, ph, old: oldFrames, done: {}, hat: null };
  },
  tickMorph(e, dt) {
    const m = e.morph; if (!m) return;
    m.t += dt; const k = Math.min(1, m.t / m.dur), spec = MORPH[e.type] && MORPH[e.type][m.ph];
    if (at(m, 'flash', k, spec ? spec.swap : 0.5)) { this.shakeBy(3); sfx('roar'); }
    if (spec) spec.tick(this, e, m, k, dt);
    if (m.hat) { const h = m.hat; h.vy += 420 * dt; h.x += h.vx * dt; h.y += h.vy * dt; h.r += dt * 14; if (h.y > e.y + 4) m.hat = null; }
    if (m.t >= m.dur) e.morph = null;
  },
  /** Draw a boss mid-morph (after its shadow). fr: frame index. */
  drawMorph(cx, e, fi, x, y) {
    const m = e.morph, k = Math.min(1, m.t / m.dur), spec = (MORPH[e.type] && MORPH[e.type][m.ph]) || { swap: 0.5, mode: 'swap' };
    const sw = spec.swap, oldF = m.old[fi % m.old.length], newF = e.fr[fi % e.fr.length];
    let spr = k < sw ? oldF : newF, dy = 0, dx = 0, hide = false;
    if (spec.mode === 'flicker' && k > 0.2 && k < sw) spr = ((m.t * 18) | 0) % 2 ? newF : oldF;
    if (spec.mode === 'sink') {
      if (k < 0.45) dy = Math.round(k / 0.45 * oldF.h);
      else if (k < 0.55) hide = true;
      else dy = Math.round((1 - (k - 0.55) / 0.45) * newF.h);
    }
    if (spec.mode === 'slide' && k >= sw) dx = -e.face * Math.round(Math.max(0, 1 - (k - sw) / 0.3) * 50);
    if (spec.mode === 'roar' && k < sw && e.sets.bite) spr = e.bsets[m.ph - 2].bite.n[0];
    const blink = Math.abs(k - sw) < 0.08 && ((m.t * 24) | 0) % 2 === 0;
    if (spec.mode === 'roar' && k < sw) dx = Math.round(Math.sin(m.t * 60) * 1);
    if (!hide) {
      const img = blink ? silhouette(spr, '#ffffff') : spr;
      if (dy) { // sinking / rising: clip at the ground line
        cx.save(); cx.beginPath(); cx.rect(x + dx - spr.w, y - spr.h - 60, spr.w * 2, spr.h + 60); cx.clip();
        drawSprite(cx, img, x + dx, y + dy, { flip: e.face < 0 }); cx.restore();
        ellipse(cx, x + dx, y, Math.round(spr.w * 0.36), 3, e.type === 'mossback' ? '#3a5a50' : '#2a2018');
        ellipse(cx, x + dx, y - 1, Math.round(spr.w * 0.3), 1, e.type === 'mossback' ? '#9fd0c8' : '#4a3424');
      } else drawSprite(cx, img, x + dx, y, { flip: e.face < 0 });
    } else ellipse(cx, x, y, Math.round(e.bw * 0.36), 3, e.type === 'mossback' ? '#3a5a50' : '#2a2018');
    if (m.hat) { // Bart's hat spinning away
      const hx = Math.round(m.hat.x - this.cam.x), hy = Math.round(m.hat.y - this.cam.y), w = Math.round(Math.abs(Math.cos(m.hat.r)) * 6) + 2;
      R(cx, hx - w - 1, hy + 1, w * 2 + 2, 3, '#0a080c'); R(cx, hx - w, hy + 2, w * 2, 1, '#1e181c'); R(cx, hx - 4, hy - 4, 8, 6, '#0a080c'); R(cx, hx - 3, hy - 3, 6, 4, '#1e181c'); R(cx, hx - 3, hy, 6, 1, '#6a2228');
    }
    if (e.type === 'bart' && m.ph === 3 && k > sw) { const h = bossAt(e, 'head'); glow(cx, this.st, Math.round(h.x - this.cam.x), Math.round(h.y - this.cam.y + 6), 8, '#ff3b30', 0.6); }
    if (e.type === 'ironhorse' && m.ph === 3 && k > sw) glow(cx, this.st, x, y - e.hy, e.hw, '#ff6a1a', 0.35 * (1 - k));
  },
  /** Muzzle flash / spit puff at a boss's gun while it attacks. */
  drawBossFlash(cx, e) {
    if (!(e.shootT > 0.12) || !e.anc || e.morph) return;
    const g = bossAt(e, 'gun'), x = Math.round(g.x - this.cam.x), y = Math.round(g.y - this.cam.y), f = e.face;
    if (e.type === 'bart' || e.type === 'jack') { const c = e.type === 'jack' ? '#9fe8ff' : '#fff27a'; R(cx, x + f, y - 1, 3, 3, c); R(cx, x + f * 3, y, 2, 1, '#ffffff'); glow(cx, this.st, x + f * 2, y, 6, c, 0.6); }
    else if (e.type === 'kate') { ellipse(cx, x + f * 4, y, 4, 3, '#ffc040'); ellipse(cx, x + f * 4, y, 2, 2, '#ffffff'); glow(cx, this.st, x + f * 4, y, 10, '#ff8a3a', 0.7); }
    else if (e.type === 'mossback') { ellipse(cx, x + f * 3, y, 3, 2, '#6a7a3a'); R(cx, x + f * 3, y - 1, 1, 1, '#b0c060'); }
    else if (e.type === 'undertaker') glow(cx, this.st, x, y, 6, '#7dffb0', 0.6);
  },
};
