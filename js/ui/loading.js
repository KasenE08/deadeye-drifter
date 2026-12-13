// Loading screens: a sunset desert ride with a bullet-belt progress bar,
// funny status lines and a gameplay tip. Before a boss it's a WANTED poster.
// Each one lasts a random 2.5–7s and can't be skipped. Every bullet drops into
// the belt with the same flight time; they're scheduled (bursts and stalls,
// like a real load) so the last one seats just as the load finishes. The work
// (open the hub, start the run…) happens then, under the cover, and it fades out.
import { ART } from '../data/art.js';
import * as SP from '../data/sprites.js';
import { BOSSES2 } from '../data/foes.js';
import { BOSS_ART, BOSS_ANCHORS } from '../data/foeart.js';
import { stopReward } from '../data/map.js';
import { Vista } from '../gallery/scenes.js';
import { buildSprite, drawSprite, makeCanvas, ctx2d, gradeCanvas } from '../engine/pixel.js';
import { drawText, textWidth } from '../engine/font.js';
import { glow } from '../engine/fx.js';
import { sfx } from '../engine/audio.js';
import { el } from './dom.js';

const BASE_H = 180;
const MIN_S = 2.5, MAX_S = 7;
const BULLETS = 12;
const FADE_MS = 350;
/** Seconds every bullet takes to fall from the air into its loop (same for all). */
export const FLIGHT = 0.4;
const FALL = 30; // pixels it falls
/** Beat with the full belt showing before the work runs. */
const END_BEAT = 0.15;

export const TIPS = [
  "DASH THROUGH BULLETS: YOU CAN'T BE HIT MID-ROLL.",
  'ELITES ALWAYS DROP A PILE OF GOLD.',
  'COINS AND XP GEMS FADE AFTER 12 SECONDS. A MAGNET HAT GRABS MORE.',
  'CATCH THE GOLDEN BANDIT BEFORE IT ESCAPES.',
  'LEGEND STARS BUY ABILITIES YOU KEEP FOREVER. BRING ONE INTO EVERY RUN.',
  'MORE HEAT, TOUGHER ENEMIES, MORE LEGEND STARS ON THE NEXT RIDE.',
  'PERKS COME FROM LEVEL-UPS. YOU PICK THEM IN THE BREAK AFTER THE WAVE.',
  'A STREAK FREEZE SAVES YOUR STREAK IF YOU MISS A DAY.',
  'FAVORITE YOUR BEST GEAR SO YOU NEVER SCRAP IT.',
  'THE GOLD MINE DIGS WHILE YOU ARE AWAY.',
  'YOUR PERKS CARRY THROUGH THE AREA: BOUNTY 1, BOUNTY 2, THEN THE BOSS.',
  'HOLD TWO PARTNER PERKS AND AN EVOLUTION CARD SHOWS UP ON YOUR NEXT LEVEL-UP.',
  'A GOLD CARD GIVES +2 LEVELS.',
  'BEATEN STOPS CAN BE REPLAYED FOR LOOT AT THEIR LEVEL.',
  "GEAR DROPS AT THE STOP'S LEVEL, THEMED TO ITS AREA.",
  'RELOADING LEAVES YOU OPEN. COUNT YOUR SHOTS.',
  "DAN'S DYNAMITE SHOWS WHERE IT WILL LAND. MOVE!",
  'A FLASHING COYOTE IS ABOUT TO LUNGE. SIDESTEP IT.',
  "RATTLER VENOM LEAVES A PUDDLE. DON'T STAND IN IT.",
  'BANDIT AIMING LONGER? HE IS ABOUT TO FAN THE HAMMER.',
  'A CANYON SNIPER TRACKS YOU WITH A RED LINE. BREAK IT!',
  'FLASHING MEANS AN ATTACK IS COMING. GET MOVING.',
  'ONLY ELITES, THE GOLDEN BANDIT AND BOSSES DROP GOLD.',
  'THE BLACKSMITH NEVER FAILS: EACH + IS 10% MORE STATS.',
  'EVERY BOSS DROPS ITS OWN PIECE OF GEAR, ONCE A TRIP.',
  'BLACKJACK PAYS 2X. A NATURAL 21 PAYS 2.5X.',
  'FINISH ALL 3 DAILY QUESTS FOR BONUS GOLD.',
  'DRAG GEAR TO THE TRASH IN THE GEAR SHOP TO SCRAP IT.',
];
const BOSS_TIPS = {
  bart: 'BART DRAWS FAST. RED LINE? GET OFF IT!',
  kate: 'KATE SHELLS THE GROUND. WATCH FOR THE TARGETS.',
  undertaker: 'THE UNDERTAKER RINGS THE BELL. MIND THE GRAVES.',
  ironhorse: 'THE IRON HORSE HITS HARD. GET OFF THE TRACK!',
  mossback: 'OLD MOSSBACK HUNTS FROM BELOW. KEEP MOVING.',
  jack: 'HOLLOW JACK SENDS RINGS OF SOULS. FIND THE GAP.',
};
const LINES = ['SADDLING THE HORSE', 'COUNTING BULLETS', 'POLISHING SPURS', 'OILING THE SIX-SHOOTER', 'BRIBING THE SHERIFF',
  'SWEEPING THE CASINO', 'FEEDING THE HORSE', 'PRINTING WANTED POSTERS', 'TUNING THE BANJO', 'CHASING TUMBLEWEEDS',
  'BREWING CAMP COFFEE', 'SHOOING THE COYOTES', 'DUSTING OFF THE HAT', 'LOADING THE WAGON'];
const BOSS_LINES = ['LOADING THE CYLINDER', 'THE BOSS IS WAITING', 'STEADYING YOUR AIM', 'COUNTING THE REWARD', 'TIGHTENING THE GUN BELT', 'SAYING YOUR PRAYERS'];

let ctx = { getSave: () => null };
export function initLoading(c) { ctx = c; }
let active = null;
export const loadingActive = () => !!active;
/** Tests: skip the wait entirely (localStorage 'deadeye.fastload' = '1'). */
const fast = () => { try { return localStorage.getItem('deadeye.fastload') === '1'; } catch { return false; } };

/**
 * Bar progress over time: a few segments, some fast, some stalled, ending full a beat before the end.
 * @returns {(t:number)=>number} t seconds → progress 0..1
 */
export function progressCurve(D, r = Math.random, end = D * (0.86 + r() * 0.06)) {
  const n = 4 + Math.floor(r() * 3);
  const tw = Array.from({ length: n }, () => 0.4 + r()), pw = tw.map((_, i) => (i > 0 && i < n - 1 && r() < 0.35 ? 0.03 : 0.4 + r()));
  const ts = tw.reduce((a, b) => a + b, 0), ps = pw.reduce((a, b) => a + b, 0);
  const seg = []; let t0 = 0, p0 = 0;
  for (let i = 0; i < n; i++) { const t1 = t0 + tw[i] / ts * end, p1 = i === n - 1 ? 1 : p0 + pw[i] / ps; seg.push([t0, t1, p0, p1]); t0 = t1; p0 = p1; }
  return (t) => {
    if (t >= end) return 1;
    for (const [a, b, pa, pb] of seg) if (t < b) { const k = (t - a) / (b - a); return pa + (pb - pa) * (1 - (1 - k) * (1 - k)); }
    return 1;
  };
}

/**
 * When each bullet seats in the belt (seconds, ascending). The first can't land
 * before one flight time (it has to fall in), the last lands END_BEAT before D.
 * @returns {number[]} BULLETS landing times
 */
export function landSchedule(D, r = Math.random) {
  const span = Math.max(0.5, D - FLIGHT - END_BEAT), f = progressCurve(span, r, span);
  return Array.from({ length: BULLETS }, (_, i) => {
    const want = (i + 1) / BULLETS; let a = 0, b = span;
    for (let k = 0; k < 40; k++) { const m = (a + b) / 2; if (f(m) >= want - 1e-9) b = m; else a = m; }
    return FLIGHT + (i === BULLETS - 1 ? span : b);
  });
}

/**
 * Show a loading screen, then run `work` under it and fade out.
 * @param {{kind?:'menu'|'ride'|'boss', biome?:string, bossId?:string, bounty?:number, seconds?:number}} o
 * @param {() => void} [work]
 * @returns {Promise<void>} resolves after the fade-out
 */
export function showLoading(o = {}, work = () => {}) {
  if (active || fast()) { work(); return Promise.resolve(); }
  const D = o.seconds || MIN_S + Math.random() * (MAX_S - MIN_S);
  const land = landSchedule(D);
  const boss = o.kind === 'boss' ? o.bossId || 'bart' : null;
  const tip = boss ? BOSS_TIPS[boss] : TIPS[Math.floor(Math.random() * TIPS.length)];
  const lines = shuffle((boss ? BOSS_LINES : LINES).slice());
  const cv = el('canvas', { class: 'ld-cv' });
  const node = el('div', { class: 'loading' + (boss ? ' ld-boss' : ''), id: 'loading' }, [cv, boss ? null : el('div', { class: 'logo ld-logo' }, [el('span', {}, 'DEADEYE'), el('span', {}, 'DRIFTER')])]);
  document.body.appendChild(node);
  const cx = ctx2d(cv);
  const scene = new Scene(o, boss);
  const t0 = performance.now();
  let shown = 0, raf = 0, done = false;
  const st = active = { kind: o.kind || 'menu', D, boss, tip, node, land, progress: 0, bullets: 0, air: 0 };
  return new Promise((resolve) => {
    const frame = (now) => {
      const t = Math.max(0, (now - t0) / 1000);
      const scale = Math.max(1, Math.floor(window.innerHeight / BASE_H));
      const w = Math.ceil(window.innerWidth / scale), h = Math.ceil(window.innerHeight / scale);
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; ctx2d(cv); cv.style.width = w * scale + 'px'; cv.style.height = h * scale + 'px'; }
      const n = land.filter((L) => t >= L).length;
      if (n > shown) { shown = n; sfx('tick'); }
      st.progress = n / BULLETS; st.bullets = n; st.air = land.filter((L) => t < L && t >= L - FLIGHT).length;
      try { scene.draw(cx, w, h, t, land, lines[Math.floor(t / 1.15) % lines.length], tip); } catch (e) { if (!st.err) { st.err = true; console.warn('loading screen draw', e); } } // never get stuck on a drawing bug
      if (t >= D && !done) {
        done = true;
        try { work(); } finally {
          node.classList.add('out');
          setTimeout(() => { cancelAnimationFrame(raf); node.remove(); active = null; resolve(); }, FADE_MS);
        }
      }
      if (!done || node.isConnected) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  });
}
/** For tests / debug: what the current loading screen shows. */
export const loadingState = () => active && { kind: active.kind, D: active.D, boss: active.boss, tip: active.tip, progress: active.progress, bullets: active.bullets, air: active.air, land: active.land.slice() };

function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

/* ------------------------------------------------------------------ */
class Scene {
  constructor(o, boss) {
    this.o = o; this.boss = boss;
    this.setting = boss || o.kind === 'ride' ? (o.biome || 'desert') : 'sunset';
    const save = ctx.getSave && ctx.getSave();
    this.gear = (save && save.gear && save.gear.equipped) || {};
    this.bounty = o.bounty || (save && save.progress && save.progress.bounty) || 1;
    this.rider = riderFrames(this.gear);
    this.dust = [];
    if (boss) this.poster = wantedPoster(boss, this.bounty);
  }
  draw(cx, w, h, t, land, line, tip) {
    if (!this.vista || this.vista.w !== w || this.vista.h !== h) this.vista = new Vista(ART, this.setting, w, h, { walkers: false });
    const ink = ART.ink, C = (x) => ART.gc(x);
    this.vista.draw(cx, t * (this.boss ? 0.6 : 7));
    const R = (x, y, ww, hh, c) => { cx.fillStyle = c; cx.fillRect(x | 0, y | 0, ww | 0, hh | 0); };
    if (this.boss) {
      cx.globalAlpha = 0.5; R(0, 0, w, h, ink); cx.globalAlpha = 1;
      const P = this.poster, ph = Math.min(P.height, h - 46), k = ph / P.height;
      const pw = Math.round(P.width * k), px = Math.round(w / 2 - pw / 2), py = 8;
      cx.save(); cx.globalAlpha = 0.45; R(px + 3, py + 3, pw, ph, ink); cx.restore();
      cx.drawImage(P, px, py + Math.round(Math.sin(t * 1.3)), pw, ph); // the poster sways; the belt stays put
      this.drawBelt(cx, w / 2, py + ph + 10, land, t);
      drawText(cx, line + dots(t), w / 2, py + ph + 24, { align: 'c', font: 'small', color: C('#fff6e0'), outline: ink });
      this.drawTip(cx, w, h - 9, tip);
      return;
    }
    // the rider gallops in place while the desert rolls by
    const g = this.vista.groundY, rx = Math.round(w * 0.5 + Math.sin(t * 0.5) * w * 0.08), ry = g + 9;
    const fi = Math.floor(t * 12) % this.rider.length, bob = [0, -1, -2, -1, 0, -1, -2, -1][fi % 8];
    if (Math.random() < 0.4) this.dust.push({ x: rx - 14, y: ry - 1, vx: -30 - Math.random() * 30, vy: -6 - Math.random() * 8, life: 0.5 });
    for (const d of this.dust) { d.life -= 1 / 60; d.x += d.vx / 60; d.y += d.vy / 60; d.vy += 0.3; }
    this.dust = this.dust.filter((d) => d.life > 0);
    for (const d of this.dust) { cx.globalAlpha = Math.max(0, d.life * 1.6); R(d.x, d.y, 2, 2, C('#f0d8a8')); } cx.globalAlpha = 1;
    cx.globalAlpha = 0.35; R(rx - 15, ry, 30, 2, ink); cx.globalAlpha = 1;
    drawSprite(cx, this.rider[fi], rx, ry + bob);
    // bottom panel: bullet belt, status line, tip
    const by = Math.round(h * 0.6);
    this.drawBelt(cx, w / 2, by, land, t);
    drawText(cx, line + dots(t), w / 2, by + 14, { align: 'c', font: 'small', color: C('#fff6e0'), outline: ink });
    this.drawTip(cx, w, by + 26, tip);
  }
  drawTip(cx, w, y, tip) {
    const ink = ART.ink, max = Math.min(w - 24, 300), words = ('TIP: ' + tip).split(' '), out = [''];
    for (const wd of words) { const tryL = out[out.length - 1] ? out[out.length - 1] + ' ' + wd : wd; if (textWidth(tryL, 'small') > max && out[out.length - 1]) out.push(wd); else out[out.length - 1] = tryL; }
    out.forEach((l, i) => drawText(cx, l, w / 2, y + i * 8 - (out.length - 1) * (this.boss ? 8 : 0), { align: 'c', font: 'small', color: ART.gc(i === 0 ? '#ffd23a' : '#f0e0c0'), outline: ink }));
  }
  /** A leather belt with BULLETS loops. A cartridge appears in the air one FLIGHT before its landing time, falls in, and sits still. */
  drawBelt(cx, mx, y, land, t) {
    const ink = ART.ink, C = (x) => ART.gc(x), R = (x, yy, ww, hh, c) => { cx.fillStyle = c; cx.fillRect(x | 0, yy | 0, ww | 0, hh | 0); };
    const step = 7, bw = BULLETS * step + 10, x0 = Math.round(mx - bw / 2);
    R(x0 - 1, y - 1, bw + 2, 9, ink); R(x0, y, bw, 7, C('#7a4a28')); R(x0, y, bw, 1, C('#a06a3a')); R(x0, y + 6, bw, 1, C('#4a2a18'));
    for (let x = x0 + 2; x < x0 + bw - 2; x += 3) R(x, y + 3, 1, 1, C('#5a3520')); // stitching
    // buckle
    R(x0 + bw - 1, y - 2, 6, 11, ink); R(x0 + bw, y - 1, 4, 9, C('#c9a64a')); R(x0 + bw + 1, y + 1, 2, 5, C('#7a4a28'));
    const shell = (bx, top) => {
      R(bx - 1, top - 1, 5, 13, ink);
      R(bx, top, 3, 3, C('#c87a40')); R(bx, top, 1, 2, C('#f0b070')); // copper tip
      R(bx, top + 3, 3, 8, C('#d8a838')); R(bx, top + 3, 1, 8, C('#fff0a0')); R(bx, top + 10, 3, 1, C('#a07820'));
    };
    const loop = (bx) => { R(bx - 1, y + 1, 5, 5, C('#5a3520')); R(bx - 1, y + 1, 5, 1, C('#8a5a30')); };
    let n = 0;
    for (let i = 0; i < BULLETS; i++) {
      const bx = x0 + 6 + i * step, L = land[i];
      if (t >= L) {
        n++; shell(bx, y - 6);
        if (t - L < 0.1) { R(bx - 3, y - 4, 1, 1, C('#fff6e0')); R(bx + 5, y - 4, 1, 1, C('#fff6e0')); } // seat spark
      } else if (t >= L - FLIGHT) { // in the air: falls into its loop (gravity ease-in, same flight time for every one)
        const k = (t - (L - FLIGHT)) / FLIGHT; shell(bx, y - 6 - Math.round(FALL * (1 - k * k)));
      }
      loop(bx);
    }
    if (n >= BULLETS) glow(cx, ART, mx, y + 3, Math.round(bw * 0.6), '#ffd23a', 0.25 + Math.sin(t * 10) * 0.08);
  }
}
const dots = (t) => '.'.repeat(1 + (Math.floor(t * 3) % 3));

/* ---------------- horse + rider (procedural gallop, 8 frames) ---------------- */
const RIDER = [
  '....hhhhh....',
  '....hjjjh....',
  '..hhhhhhhhh..',
  '.....ssss....',
  '.....sses....',
  '.....ssss....',
  '....wrrww....',
  '...ccwwwccs..',
  '...ccwwwc....',
  '...ccwwcc....',
  '...cccccc....',
  '...ppppppp...',
  '.....pppp....',
  '......pp.....',
  '......bbb....',
];
function riderFrames(gear) {
  const cb = SP.gearCowboy(gear, ART.rarity);
  const rider = buildSprite(RIDER, ART, { key: 'ld-rider-' + cb.key, mats: cb.mats, noOutline: true });
  const out = [];
  for (let f = 0; f < 8; f++) {
    const key = 'ld-horse-' + cb.key + '-' + f;
    out.push(horseFrame(f / 8, rider, key));
  }
  return out;
}
const HORSE_COL = { coat: '#8a5530', coatDk: '#5e3a20', coatLt: '#b07a45', mane: '#2a1a14', hoof: '#1b1218', blanket: '#b02a2a', saddle: '#4a2a18', eye: '#1b1218' };
const horseCache = new Map();
function horseFrame(ph, rider, key) {
  if (horseCache.has(key)) return horseCache.get(key);
  const W = 46, H = 40, ox = 22, oy = H - 2; // origin = hooves line, body center x
  const c = makeCanvas(W, H), cx = ctx2d(c);
  const P = (x, y, w, h, col) => { cx.fillStyle = col; cx.fillRect(Math.round(ox + x), Math.round(oy + y), w, h); };
  const line = (x0, y0, x1, y1, wd, col) => { const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0)) + 1; for (let i = 0; i <= n; i++) { const k = i / n; P(x0 + (x1 - x0) * k - wd / 2, y0 + (y1 - y0) * k - wd / 2, wd, wd, col); } };
  const a = ph * Math.PI * 2, bob = -Math.round(Math.abs(Math.sin(a)) * 2);
  // legs: [hipX, phase offset, near?]
  const leg = (hx, off, near) => {
    const s = Math.sin(a + off), k = Math.cos(a + off);
    const hy = -11 + bob, kx = hx + s * 5, ky = hy + 6, fx = kx + (k > 0 ? s * 3 + 2 : -3 + s * 2), fy = Math.min(0, ky + 5 - Math.max(0, k) * 3);
    const col = near ? HORSE_COL.coat : HORSE_COL.coatDk;
    line(hx, hy, kx, ky, 3, col); line(kx, ky, fx, fy, 2, col); P(fx - 1, fy - 1, 3, 2, HORSE_COL.hoof);
  };
  leg(-8, Math.PI * 0.9, false); leg(6, Math.PI * 0.4, false);
  // tail
  const tw = Math.sin(a * 2) * 2;
  line(-11, -16 + bob, -16, -12 + bob + tw, 3, HORSE_COL.mane); line(-16, -12 + bob + tw, -18, -7 + bob + tw, 2, HORSE_COL.mane);
  // body
  for (let dy = -5; dy <= 5; dy++) { const hw = Math.floor(11 * Math.sqrt(1 - (dy * dy) / 30)); P(-hw, -15 + bob + dy, hw * 2 + 1, 1, dy > 2 ? HORSE_COL.coatDk : dy < -3 ? HORSE_COL.coatLt : HORSE_COL.coat); }
  // neck + head (stretches with the stride)
  const nod = Math.round(Math.sin(a) * 1.5);
  line(8, -17 + bob, 13, -25 + bob + nod, 6, HORSE_COL.coat);
  line(13, -25 + bob + nod, 19, -21 + bob + nod, 4, HORSE_COL.coat);
  P(18, -22 + bob + nod, 2, 2, HORSE_COL.coatDk); // nostril/muzzle
  P(13, -26 + bob + nod, 1, 1, HORSE_COL.eye);
  P(10, -30 + bob + nod, 2, 3, HORSE_COL.coat); // ear
  line(7, -19 + bob, 11, -27 + bob + nod, 2, HORSE_COL.mane); // mane
  leg(-6, Math.PI * 1.0, true); leg(8, Math.PI * 0.5, true);
  // blanket + saddle, then the rider
  P(-6, -21 + bob, 10, 4, HORSE_COL.blanket); P(-4, -23 + bob, 7, 3, HORSE_COL.saddle); P(4, -24 + bob, 2, 2, HORSE_COL.saddle);
  // reins
  line(5, -27 + bob, 14, -24 + bob + nod, 1, HORSE_COL.mane);
  cx.drawImage(rider.c, Math.round(ox - 7), Math.round(oy - 37 + bob));
  gradeCanvas(c, ART, { dither: false });
  // outline every opaque pixel's empty neighbours
  const img = cx.getImageData(0, 0, W, H), d = img.data, out = cx.createImageData(W, H), o = out.data;
  const ink = hexToRgb(ART.ink), op = (x, y) => x >= 0 && y >= 0 && x < W && y < H && d[(y * W + x) * 4 + 3] > 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    if (d[i + 3] > 0) { o[i] = d[i]; o[i + 1] = d[i + 1]; o[i + 2] = d[i + 2]; o[i + 3] = 255; }
    else if (op(x - 1, y) || op(x + 1, y) || op(x, y - 1) || op(x, y + 1)) { o[i] = ink[0]; o[i + 1] = ink[1]; o[i + 2] = ink[2]; o[i + 3] = 255; }
  }
  cx.putImageData(out, 0, 0);
  const spr = { c, w: W, h: H, pad: 0 };
  horseCache.set(key, spr);
  return spr;
}
function hexToRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }

/* ---------------- WANTED poster ---------------- */
function wantedPoster(bossId, B) {
  const W = 104, H = 142, c = makeCanvas(W, H), cx = ctx2d(c);
  const R = (x, y, w, h, col) => { cx.fillStyle = col; cx.fillRect(x | 0, y | 0, w | 0, h | 0); };
  R(0, 0, W, H, '#5a3a22'); R(1, 1, W - 2, H - 2, '#e8d4a4');
  // stains + torn edges
  for (let i = 0; i < 40; i++) R(2 + Math.random() * (W - 6), 2 + Math.random() * (H - 6), 1 + Math.random() * 3, 1, '#d4bc88');
  for (let x = 1; x < W - 1; x += 3) { if (Math.random() < 0.4) R(x, H - 2, 2, 1, '#5a3a22'); if (Math.random() < 0.3) R(x, 1, 2, 1, '#5a3a22'); }
  R(W / 2 - 2, 2, 4, 4, '#8a8a9a'); R(W / 2 - 1, 3, 2, 2, '#d8d8e0'); // nail
  const ink = '#3a1a10', red = '#8a1a14';
  drawText(cx, 'WANTED', W / 2, 9, { align: 'c', color: red, scale: 2 });
  R(8, 26, W - 16, 1, ink);
  // portrait box
  const P = (BOSS_ART[bossId] || BOSS_ART.bart)[0];
  const spr = buildSprite(P.sets.walk[0], ART, { key: 'ld-boss-' + bossId, mats: P.mats });
  R(14, 30, W - 28, 60, '#c8b080'); R(15, 31, W - 30, 58, '#a89060');
  // mugshot at 1x, standing on the frame's floor; wide bosses centre on the head
  const hd = (BOSS_ANCHORS[bossId] || BOSS_ANCHORS.bart)[0].head, fw = W - 30;
  const ox = spr.w <= fw ? Math.round(W / 2 - spr.w / 2) : Math.round(W / 2 - Math.max(fw / 2, Math.min(spr.w - fw / 2, hd[0] + 1)));
  cx.imageSmoothingEnabled = false;
  cx.save(); cx.beginPath(); cx.rect(15, 31, W - 30, 58); cx.clip();
  cx.drawImage(spr.c, ox, Math.max(31, 89 - spr.h), spr.w, spr.h);
  cx.restore();
  const b = BOSSES2[bossId] || BOSSES2.bart;
  drawText(cx, b.name, W / 2, 95, { align: 'c', color: ink });
  drawText(cx, b.title, W / 2, 105, { align: 'c', font: 'small', color: '#6a4a2a' });
  R(8, 113, W - 16, 1, ink);
  drawText(cx, 'DEAD OR ALIVE', W / 2, 117, { align: 'c', font: 'small', color: red });
  drawText(cx, 'REWARD $' + stopReward(B), W / 2, 126, { align: 'c', color: ink });
  gradeCanvas(c, ART, { dither: false });
  return c;
}
