// One stage of a Bounty: a fight (timer), or a boss fight. Top-down arena,
// camera follow, auto-aim revolver (perk-modified), roll dash with i-frames,
// all enemy types, elites, Golden Bandit, bosses, hazards, pickups, juice.
// The player's build (HP, level, perks, gold...) lives in `build` and carries
// across stages. Everything hot is pooled.
import { ART } from '../data/art.js';
import * as SP from '../data/sprites.js';
import { PLAYER, DASH, REVOLVER, ENEMIES, ELITE, GOLDEN, GOLD_COIN, BOSSES, xpToNext, WORLD, BOSS_WORLD, PICKUP_LIFE } from '../data/enemies.js';
import { AREAS, FOES, TIERS, levelScale } from '../data/foes.js';
import { foeHp } from '../data/balance.js';
import { computeStats, applyPerk } from '../data/perks.js';
import { makeItem, DROPS, emptyGear } from '../data/loot.js';
import { buildSprite } from '../engine/pixel.js';
import { rng } from '../engine/fx.js';
import { sfx } from '../engine/audio.js';
import { groundTexture, GROUND } from './world.js';
import { updateEnemy, updateBoss, bossIntro } from './ai.js';
import { RENDER } from './render.js';
import { FOE_METHODS } from './foes.js';
import { PERK_METHODS } from './perkfx.js';
import { ABILITY_METHODS } from './abilities.js';
import { BOSSFX_METHODS } from './bossfx.js';
const NO_EVENT = {};
/** Clear per-enemy perk state (pooled enemies are reused). */
export function resetPk(e) { e.burnT = 0; e.burnTk = 0; e.burnD = 0; e.spkT = 0; e.knT = 0; e.fireT = 0; e.dashHit = -1; e.wanted = false; e.graveUntil = 0; e.graveId = 0; e.hw = 0; e.morph = null; }

const LASSO_RANGE = 170; // px from the player (about the visible half-screen)
export const ROPE_SHOW = 0.5; // s the thrown rope stays drawn

export class Pool {
  constructor(cap, make) { this.items = Array.from({ length: cap }, make); this.n = 0; }
  spawn() { return this.n < this.items.length ? this.items[this.n++] : null; }
  kill(i) { const last = --this.n; const t = this.items[i]; this.items[i] = this.items[last]; this.items[last] = t; }
  clear() { this.n = 0; }
}

const SHAKE_MULT = { on: 1, reduced: 0.4, off: 0 };
const JOY_RADIUS = 44; // game px at size 100% (fixed stick, bottom corner)
const EMPTY_AXIS = { x: 0, y: 0 };

/** Touch-control + HUD button layout (game px). */
export function controlsLayout(w, h, s, settings, ability = false) {
  const lh = !!settings.leftHanded;
  const joyR = Math.round(JOY_RADIUS * (settings.joySize || 1));
  const dashX = lh ? s.l + 30 : w - s.r - 30, dashY = h - s.b - 30;
  const baseX = lh ? w - s.r - joyR - 12 : s.l + joyR + 12, baseY = h - s.b - joyR - 8;
  // the Legend ability button sits beside dash, toward the middle and a little higher
  const ab = ability ? { x: dashX + (lh ? 38 : -38), y: dashY - 10, r: 13 } : null;
  return { joyR, joyLeft: !lh, dash: { x: dashX, y: dashY, r: 15 }, ability: ab, pause: { x: w - s.r - 14, y: s.t + 2, w: 14, h: 14 }, fixedBase: { x: baseX, y: baseY } };
}
export function safeInsets(safe) { return { l: Math.max(8, safe.l), r: Math.max(8, safe.r), t: Math.max(3, safe.t), b: Math.max(5, safe.b) }; }

/** A fresh build for a new Bounty run. `gear` = the equipped set it rides out with (copied). */
export function newBuild(gear = null, meta = null) {
  const g = structuredClone(gear || emptyGear());
  const b = { hp: PLAYER.hp, level: 1, xp: 0, xpNext: xpToNext(1), perks: [], gold: 0, kills: 0, dmg: 0, shots: 0, dashes: 0, levelUps: 0, time: 0, elites: 0, goldens: 0, bossTime: 0,
    gear: g, loot: [], meta: meta ? meta.map((l) => ({ ...l })) : [] };
  b.hp = computeStats([], g, b.meta).maxHp;
  return b;
}

export class Stage {
  /**
   * @param {{bounty:number, index:number, def:object, build:object, settings:object, firstRun?:boolean, seed?:number, biome:string, boss?:string}} o
   */
  constructor(o) {
    this.o = o;
    this.settings = o.settings;
    this.st = ART;
    this.b = o.build;
    this.def = o.def;
    this.B = o.bounty;
    this.lvl = o.lvl || o.bounty || 1; // the stop's level = enemy + gear level
    this.heat = o.heat || { hp: 1, dmg: 1, speed: 1 }; // Legend heat: tougher enemies all trip
    const ls = levelScale(this.lvl);
    this.scale = { hp: ls.hp, dmg: ls.dmg, gold: ls.gold, extraAlive: Math.min(4, Math.floor((this.lvl - 1) / 8)), mostWanted: false };
    this.area = o.area || AREAS[Math.min(5, Math.floor((this.lvl - 1) / 6))];
    this.biome = o.biome || 'desert';
    this.isBoss = o.def.kind === 'boss';
    this.r = rng(o.seed ?? (Date.now() & 0xffff));
    const world = o.world || (this.isBoss ? BOSS_WORLD : WORLD);
    this.W = world.w; this.H = world.h;
    this.w = 426; this.h = 197; this.safe = { l: 8, r: 8, t: 4, b: 6 };
    this.refreshStats();
    if (this.b.hp > this.S.maxHp) this.b.hp = this.S.maxHp;
    this.buildArt();
    this.buildWorld();

    this.p = {
      x: this.W / 2, y: this.H / 2 + (this.isBoss ? 40 : 0), vx: 0, vy: 0, face: 1,
      inv: 0, hurtT: 0, rollT: 0, rollCd: 0, rdx: 1, rdy: 0,
      ammo: this.S.cylinder, reloadT: 0, fireT: 0.4, shootT: 0, idleT: 0,
      stepT: 0, moved: 0, dynT: 2, lassoT: 3, gavelN: 0, twin: 1, starT: 2, venomT: 0, venomTick: 0,
    };
    this.perkInit();
    this.abilityInit();
    this.cam = { x: this.p.x - this.w / 2, y: this.p.y - this.h / 2 };
    this.enemies = new Pool(90, () => ({ type: 'coyote', def: null, ai: 'chase', x: 0, y: 0, hp: 0, maxHp: 0, flash: 0, kx: 0, ky: 0, ph: 0, face: 1, spawnT: 0,
      elite: false, boss: false, stun: 0, alt: 0, st: '', t: 0, wt: 0, tx: 0, ty: 0, life: 0, dmg: 0, speed: 0, rad: 7, hy: 5, side: 1, frames: null, shootFrames: null, n: 0, ang: 0, cd: 0, k: 0, fan: false }));
    this.bullets = new Pool(220, () => ({ x: 0, y: 0, vx: 0, vy: 0, life: 0, dmg: 0, crit: false, pierce: 0, nh: 0, ric: 0, big: false, sure: false, storm: false, boom: 0, kb: 0, edge: false, hit: new Array(12).fill(null) }));
    this.ebullets = new Pool(180, () => ({ x: 0, y: 0, vx: 0, vy: 0, life: 0, dmg: 0, big: false }));
    this.hazards = new Pool(64, () => ({ owner: 'e', kind: 'dyn', sx: 0, sy: 0, x: 0, y: 0, t: 0, flight: 0, fuse: 0, r: 0, dmg: 0, done: false }));
    this.pickups = new Pool(320, () => ({ kind: 'coin', x: 0, y: 0, vx: 0, vy: 0, t: 0, val: 1, pull: false }));
    this.parts = new Pool(480, () => ({ x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, c: '#fff', s: 1, g: 0 }));
    this.nums = new Pool(70, () => ({ x: 0, y: 0, v: 0, crit: false, life: 0, heal: false, hurt: false, txt: null }));
    this.ghosts = new Pool(12, () => ({ x: 0, y: 0, life: 0, spr: null, flip: false, ang: 0 }));
    this.flashes = new Pool(16, () => ({ x: 0, y: 0, life: 0, r: 40 }));
    this.ropes = new Pool(16, () => ({ x: 0, y: 0, e: null, life: 0 }));
    this.marks = new Pool(32, () => ({ x: 0, y: 0, life: 0, max: 1, r: 10, kind: 'x' }));
    this.bolts = new Pool(24, () => ({ x0: 0, y0: 0, x1: 0, y1: 0, life: 0 }));
    this.venom = new Pool(40, () => ({ x: 0, y: 0, life: 0 }));
    this.zones = new Pool(24, () => ({ x: 0, y: 0, r: 10, life: 0, max: 1, dmg: 0, kind: 'poison' })); // enemy puddles: snake venom, coal fire
    this.drops = [];      // loot on the ground: {it, x, y, vx, vy, t, kind:'item'}
    this.lootMsg = null;  // "picked up" toast
    this.xpFrac = 0;
    this.rl = [];

    this.t = 0; this.timeLeft = this.def.time || 0; this.phase = 'intro'; this.phaseT = 0;
    this.spawnT = 0.6; this.packDone = false; this.eliteDone = false; this.eliteT = this.def.eliteEvery || 0;
    this.shake = 0; this.hitstop = 0; this.slow = 1; this.hurtFlash = 0; this.slowT = 0;
    this.goldFrac = 0;
    this.pendingLevels = 0;
    this.lvlFx = 0;
    this.boss = null;
    this.stageKills = 0;
    this.stageCount = o.stages || 1;
    // waves: the whole wave comes onto the board; the next waits until they're all down (and a perk break)
    this.waves = this.def.waves || null; this.wave = 0; this.waveLeft = this.waves ? this.waves[0].kills : 0; this.waveFx = 0;
    this.waveSt = 'fight'; this.waveQ = this.waveLeft; this.waveT = 0; this.goldenRolled = false;
    if (this.waves) this.tipQ = ['waves'];
    const tm = this.def.time ? `${Math.floor(this.def.time / 60)}:${String(this.def.time % 60).padStart(2, '0')}` : '';
    this.banner = this.isBoss ? null : this.waves
      ? { text: 'WAVE 1', sub: `${this.waveLeft} TO TAKE DOWN · ${this.waves.length} WAVES`, t: 0, dur: 2.2 }
      : { text: this.def.label, sub: tm ? 'SURVIVE ' + tm : '', t: 0, dur: 2.0 };
    this.hintT = o.firstRun && o.index === 0 ? 0 : -1;
    this.ended = false; this.outcome = null; this.deadReady = false;
    this.input = null;
    if (this.isBoss && !o.lab) this.spawnFoeBoss(o.boss, { lvl: this.lvl });
  }

  get ev() { return this.b.event || NO_EVENT; }
  refreshStats() {
    this.S = computeStats(this.b.perks, this.b.gear, this.b.meta);
    if (this.p) this.p.ammo = Math.min(this.p.ammo, this.S.cylinder);
  }

  /** Player frames dressed in the equipped gear (hat / coat / boots / gun). */
  cowboyArt() {
    const st = this.st, cb = SP.gearCowboy(this.b.gear, st.rarity);
    const mk = (arr, tag) => arr.map((f, i) => buildSprite(f, st, { key: 'cow-' + cb.key + tag + i, mats: cb.mats }));
    return { idle: mk(cb.frames.idle, 'i'), walk: mk(cb.frames.walk, 'w'), shoot: mk(cb.frames.shoot, 's') };
  }
  /** Re-dress the cowboy (gear changed at the Saloon). */
  refreshGear() { this.refreshStats(); Object.assign(this.spr, this.cowboyArt()); }
  /** Icon sprite for a dropped item. */
  itemSprite(it) {
    const ic = SP.itemIcon(it, this.st.rarity);
    return buildSprite(ic.rows, this.st, { key: 'item-' + it.base + it.rarity + (it.uniq || ''), mats: ic.mats });
  }

  buildArt() {
    const st = this.st, B = (rows, key, o = {}) => buildSprite(rows, st, { key: 'g3-' + key, ...o });
    const EO = st.enemyOutline, GOLD = '#ffd23a';
    const set = (name, rows, mats, o = {}) => ({
      n: rows.map((f, i) => B(f, name + i, { mats, outline: o.outline ?? EO })),
      e: rows.map((f, i) => B(f, name + '-el' + i, { mats, outline: GOLD })),
    });
    this.spr = {
      ...this.cowboyArt(),
      coin: SP.COIN.map((f, i) => buildSprite(f, st, { key: 'coin' + i })),
      gem: SP.GEM.map((f, i) => buildSprite(f, st, { key: 'gem' + i })),
      heart: buildSprite(SP.HEART, st, { key: 'heart' }),
      skull: buildSprite(SP.PROPS.skull, st, { key: 'p-skull' }),
      boot: buildSprite(SP.ICONS.boots, st, { key: 'icon-boots' }),
      dyn: B(SP.DYNAMITE, 'dyn'),
      steam: B(SP.STEAM, 'steam', { noOutline: true }),
    };
    this.esp = {
      coyote: set('coy', SP.COYOTE.walk),
      snake: set('snake', SP.SNAKE.walk),
      bandit: { ...set('bandit', SP.BANDIT.walk, SP.BANDIT_MATS), s: set('bandit-s', SP.BANDIT.shoot, SP.BANDIT_MATS) },
      vulture: set('vul', SP.VULTURE.walk),
      dan: { ...set('dan', SP.DAN.walk, SP.DAN_MATS), s: set('dan-s', SP.DAN.shoot, SP.DAN_MATS) },
      golden: set('golden', SP.BANDIT.walk, SP.GOLDEN_MATS, { outline: '#fff27a' }),
    };
    if (this.isBoss) {
      this.esp.bart = { ...set('bart', SP.BOSS_BART.walk, SP.BART_MATS), s: set('bart-s', SP.BOSS_BART.shoot, SP.BART_MATS) };
      this.esp.undertaker = { ...set('und', SP.UNDERTAKER.walk, SP.UNDERTAKER_MATS), s: set('und-s', SP.UNDERTAKER.shoot, SP.UNDERTAKER_MATS) };
      this.esp.ironhorse = set('train', SP.IRONHORSE.walk, SP.TRAIN_MATS);
    }
    const C = (h) => st.gc(h);
    this.col = {
      ink: st.ink, shadow: C('#000000'), txt: C('#fff6e0'), dim: C('#c8b8a0'),
      hp: C('#e8403a'), xp: C('#4ad0ff'), gold: C('#ffd23a'), barBg: C('#3a2a2a'),
      white: C('#ffffff'), bullet: C('#fff27a'), bulletTail: C('#ffb347'), dust: C('#e8d0a0'),
      dustDk: C('#c9a265'), btn: C('#6a4a3a'), empty: C('#4a3a3a'), red: C('#c0282a'), gemC: C('#5fd4ff'),
      ebullet: C('#ff5a3a'), ebulletHi: C('#ffd0a0'), warn: C('#ff3b30'), purple: C('#b05cff'), rope: C('#c8a060'),
      boss: C('#e8403a'), bossBg: C('#2a1818'), smoke: C('#9a9aa6'), fire: C('#ffb347'),
    };
  }

  buildWorld() {
    this.tex = groundTexture(this.st, this.biome);
    this.night = !!GROUND[this.biome].night;
    const r = rng(7 + this.o.index * 13 + this.B * 101);
    const names = GROUND[this.biome].props;
    this.props = [];
    const n = this.isBoss ? 14 : 46;
    for (let i = 0; i < n; i++) {
      const x = 30 + r() * (this.W - 60), y = 40 + r() * (this.H - 60);
      if (Math.hypot(x - this.W / 2, y - this.H / 2) < 70) continue;
      const name = names[i % names.length];
      this.props.push({ kind: 'prop', x, y, spr: buildSprite(SP.PROPS[name], this.st, { key: 'p-' + name }) });
    }
    if (this.night) {
      const lan = buildSprite(SP.PROPS.lantern, this.st, { key: 'p-lantern' });
      const post = buildSprite(SP.PROPS.post, this.st, { key: 'p-post' });
      for (let i = 0; i < (this.isBoss ? 4 : 9); i++) {
        const x = 50 + ((i * 211) % (this.W - 100)), y = 50 + ((i * 137) % (this.H - 80));
        this.props.push({ kind: 'prop', x, y, spr: post });
        this.props.push({ kind: 'prop', x, y: y - 9, spr: lan, light: true, ly: y - 12 });
      }
    }
    const rockName = this.biome === 'mine' ? 'crate' : this.biome === 'ghost' ? 'post' : 'rock';
    const rock = buildSprite(SP.PROPS[rockName], this.st, { key: 'p-' + rockName });
    const step = rockName === 'post' ? 9 : 14;
    for (let x = 0; x < this.W; x += step) { this.props.push({ kind: 'prop', x: x + r() * 4, y: 10 + r() * 4, spr: rock }); this.props.push({ kind: 'prop', x: x + r() * 4, y: this.H - 2 + r() * 3, spr: rock }); }
    for (let y = 20; y < this.H; y += 12) { this.props.push({ kind: 'prop', x: 4 + r() * 4, y, spr: rock }); this.props.push({ kind: 'prop', x: this.W - 4 - r() * 4, y, spr: rock }); }
  }

  /** Called on resize: view size + safe insets in game px. */
  resize(w, h, safe) {
    this.w = w; this.h = h;
    this.safe = safeInsets(safe);
    this.layout = this.computeLayout();
  }
  computeLayout() { return controlsLayout(this.w, this.h, this.safe, this.settings, !!this.ab); }

  shakeBy(a) { this.shake = Math.max(this.shake, a * SHAKE_MULT[this.settings.shake || 'on']); }
  get maxHp() { return this.S.maxHp; }

  /* ------------------------------------------------------------- */
  update(dtRaw) {
    if (this.ended) return;
    const inp = this.input;
    if (this.hitstop > 0) { this.hitstop -= dtRaw; if (inp) { inp.takeDash(); if (inp.takeAbility) inp.takeAbility(); } return; }
    if (this.slowT > 0) { this.slowT -= dtRaw; if (this.slowT <= 0 && this.phase !== 'dead') this.slow = 1; }
    const dt = dtRaw * this.slow;
    this.t += dt; this.phaseT += dt;
    const p = this.p, b = this.b, S = this.S;

    // ---- phase flow ----
    if (this.phase === 'intro' && this.phaseT > (this.isBoss ? 2.2 : 0.9)) { this.phase = 'play'; this.phaseT = 0; }
    if (this.phase === 'play') {
      b.time += dt;
      if (this.waves) this.waveTick(dt);
      else if (!this.isBoss) { this.timeLeft -= dt; if (this.timeLeft <= 0) this.stageClear(); } else b.bossTime += dt;
    }
    if (this.phase === 'clear' && this.phaseT > (this.isBoss ? 3.2 : 2.6) && this.pendingLevels === 0 && (this.drops.length === 0 || this.phaseT > 5)) return this.finish('clear');
    if (this.phase === 'dead') { this.slow = Math.min(1, 0.3 + this.phaseT * 0.4); if (this.phaseT > 1.4) this.deadReady = true; }

    // ---- player ----
    const alive = this.phase !== 'dead';
    const ax = alive && inp ? inp.axis() : EMPTY_AXIS;
    p.inv -= dt; p.hurtT -= dt; p.rollCd -= dt; p.shootT -= dt;
    this.updateStatus(dt);
    if (alive && inp && inp.takeDash()) this.tryDash(ax);
    if (alive && inp && inp.takeAbility && inp.takeAbility()) this.useAbility();
    if (p.rollT > 0) {
      p.rollT -= dt;
      const sp = DASH.dist / DASH.dur;
      p.vx = p.rdx * sp; p.vy = p.rdy * sp;
      if (this.r() < 0.7) this.part(p.x + (this.r() - 0.5) * 8, p.y, -p.vx * 0.05, -8 - this.r() * 10, 0.35, this.col.dust, 1 + (this.r() < 0.3 ? 1 : 0));
      if ((this.t * 40 | 0) % 2 === 0) this.ghost();
    } else {
      const sp = p.grabT > 0 ? 0 : S.speed * (p.slowMul ?? 1) * (this.spiritT > 0 ? 1.8 : 1);
      const tx = ax.x * sp, ty = ax.y * sp;
      const k = Math.min(1, PLAYER.accel * dt);
      p.vx += (tx - p.vx) * k; p.vy += (ty - p.vy) * k;
    }
    p.x = Math.max(18, Math.min(this.W - 18, p.x + p.vx * dt));
    p.y = Math.max(28, Math.min(this.H - 10, p.y + p.vy * dt));
    if (Math.hypot(p.vx, p.vy) > 8) {
      p.moved += dt;
      if (p.rollT <= 0 && Math.abs(p.vx) > 3 && p.shootT <= 0) p.face = p.vx > 0 ? 1 : -1;
      p.stepT -= dt;
      if (p.stepT <= 0 && p.rollT <= 0) { p.stepT = 0.18; this.part(p.x - p.face * 3, p.y, -p.vx * 0.1, -6, 0.4, this.col.dust, 1); }
    }

    // ---- gun + perk weapons ----
    if (alive && this.phase !== 'clear' && !(p.grabT > 0) && !this.noFire) { this.updateGun(dt); this.updatePerkWeapons(dt); }
    this.perkTick(dt, alive);
    this.abilityTick(dt, alive);
    const edt = this.worldDt(dt); // Bullet Time slows everything but you

    // ---- bullets ----
    const E = this.enemies;
    for (let i = this.bullets.n - 1; i >= 0; i--) {
      const bl = this.bullets.items[i];
      bl.x += bl.vx * dt; bl.y += bl.vy * dt; bl.life -= dt;
      if ((this.stones || this.ring) && this.bulletStone(bl)) { this.bullets.kill(i); continue; }
      let gone = false;
      for (let j = 0; j < E.n; j++) {
        const e = E.items[j];
        if (e.hp <= 0 || e.spawnT < 0.1 || e.untarget) continue;
        const dx = bl.x - e.x, dy = bl.y - (e.y - e.hy - e.alt), rr = e.rad + 2;
        if (e.hw) { if (Math.abs(dx) > e.hw + 2 || Math.abs(dy) > e.hh + 2) continue; } // bosses: body box
        else if (dx * dx + dy * dy >= rr * rr) continue;
        let seen = false;
        for (let h = 0; h < bl.nh; h++) if (bl.hit[h] === e) { seen = true; break; }
        if (seen) continue;
        this.hitEnemy(e, bl);
        if (bl.pierce > 0 && bl.nh < 12) { bl.pierce--; bl.hit[bl.nh++] = e; if (bl.pierce < 50) bl.dmg = Math.round(bl.dmg * 0.85); }
        else if (bl.ric > 0 && bl.nh < 12 && this.ricochet(bl, e)) break;
        else { gone = true; break; }
      }
      if (!gone && bl.edge && bl.life > 0) this.edgeBounce(bl);
      if (gone || bl.life <= 0 || bl.x < 0 || bl.y < 0 || bl.x > this.W || bl.y > this.H) this.bullets.kill(i);
    }

    // ---- enemy bullets ----
    for (let i = this.ebullets.n - 1; i >= 0; i--) {
      const q = this.ebullets.items[i];
      if (!this.moveEBullet(q, edt)) { q.x += q.vx * edt; q.y += q.vy * edt; }
      q.life -= edt;
      const dx = q.x - p.x, dy = q.y - (p.y - 9), rr = q.r ? q.r + 2 : q.big ? 6 : 4.5;
      if (alive && this.phase !== 'clear' && dx * dx + dy * dy < rr * rr && p.inv <= 0 && p.rollT <= 0) { this.hurtPlayer(q.dmg, q.x, q.y, false, q.src); this.bulletFx(q); this.ebullets.kill(i); continue; }
      if (q.life <= 0 || q.x < -10 || q.y < -10 || q.x > this.W + 10 || q.y > this.H + 10 || this.phase === 'clear') this.ebullets.kill(i);
    }

    // ---- hazards (dynamite) ----
    for (let i = this.hazards.n - 1; i >= 0; i--) {
      const z = this.hazards.items[i];
      z.t += edt;
      if (z.t >= z.flight + z.fuse) { this.explode(z); this.hazards.kill(i); }
    }
    // ---- enemy puddles (snake venom, coal fire): tick damage while you stand in them ----
    for (let i = this.zones.n - 1; i >= 0; i--) {
      const z = this.zones.items[i]; z.life -= edt;
      if (z.life <= 0 || this.phase === 'clear') { this.zones.kill(i); continue; }
      if (z.kind !== 'pit' && this.r() < dt * 6) this.part(z.x + (this.r() - 0.5) * z.r * 1.6, z.y + (this.r() - 0.5) * z.r * 0.8, 0, -14, 0.5, z.kind === 'fire' ? this.col.fire : '#8fbf58', 1);
      const dx = (p.x - z.x) / z.r, dy = (p.y - z.y) / (z.r * 0.6), inZone = dx * dx + dy * dy < 1;
      if (z.kind === 'pit') { if (inZone) { const l = Math.hypot(dx, dy) || 1; p.x = z.x + dx / l * z.r * 1.02; p.y = z.y + dy / l * z.r * 0.6 * 1.02; } continue; }
      if (z.kind === 'venom') { z.tk = (z.tk || 0) - dt; if (alive && this.phase === 'play' && inZone && z.tk <= 0) { z.tk = 0.5; this.addPoison(1); } continue; }
      if (alive && this.phase === 'play' && inZone && p.inv <= 0 && p.rollT <= 0) this.hurtPlayer(z.dmg, z.x, z.y, true, z.src);
    }

    // ---- enemies ----
    // Smoke Bomb: they lose track of you and go for the smoke instead
    const realP = this.p;
    if (this.smokeT > 0 && this.abf.smoke) { const d = this.abDecoy || (this.abDecoy = Object.create(realP)); d.x = this.abf.smoke.x; d.y = this.abf.smoke.y; d.vx = 0; d.vy = 0; d.inv = 9; d.rollT = 0; this.p = d; }
    try {
      for (let i = E.n - 1; i >= 0; i--) {
        const e = E.items[i];
        if (e.hp <= 0) { E.kill(i); continue; }
        e.flash -= dt; e.ph += edt; e.spawnT += dt;
        if (e.stun > 0) { e.stun -= edt; e.x += e.kx * dt; e.y += e.ky * dt; const kd = Math.exp(-10 * dt); e.kx *= kd; e.ky *= kd; continue; }
        if (e.def.v2) { if (e.boss) this.updateFoeBoss(e, edt, alive); else this.updateFoe(e, edt, alive, i); }
        else if (e.boss) updateBoss(this, e, edt, alive); else updateEnemy(this, e, edt, alive, i);
        if (e.hp <= 0 && !e.boss) { E.kill(i); continue; }
      }
    } finally { this.p = realP; }

    // ---- spawner ----
    if (!this.o.lab && (this.phase === 'play' || this.phase === 'intro') && (!this.isBoss || this.def.adds)) this.direct(dt);
    this.updateShocks(dt);
    if (this.stones || this.ring) this.updateStones(dt);

    // ---- pickups ----
    // Gold and XP fade PICKUP_LIFE seconds after they drop (blinking near the end): grab them or lose them.
    // Only the boss's loot shower flies to you once the bounty is won.
    const mag = this.phase === 'clear' && this.isBoss ? 9999 : S.pickup;
    for (let i = this.pickups.n - 1; i >= 0; i--) {
      const k = this.pickups.items[i];
      k.t += dt;
      if (k.t > PICKUP_LIFE && !k.pull && !(this.phase === 'clear' && this.isBoss)) { this.pickups.kill(i); continue; }
      if (k.t < 0.35) { k.x += k.vx * dt; k.y += k.vy * dt; k.vx *= 0.9; k.vy *= 0.9; continue; }
      const dx = p.x - k.x, dy = p.y - 6 - k.y, d = Math.hypot(dx, dy) || 1;
      if (alive && (k.pull || d < mag || (S.fx.goldspurs && k.kind === 'coin'))) {
        k.pull = true;
        const sp = 90 + k.t * 160;
        k.x += dx / d * sp * dt; k.y += dy / d * sp * dt;
      }
      if (alive && d < 7) { this.collect(k); this.pickups.kill(i); }
    }

    // ---- loot on the ground ----
    this.updateDrops(dt, alive);
    // ---- venom trail (Rattler Boots) ----
    if (this.venom.n) this.updateVenom(dt);
    for (let i = this.bolts.n - 1; i >= 0; i--) { const g = this.bolts.items[i]; g.life -= dt; if (g.life <= 0) this.bolts.kill(i); }
    if (this.lootMsg) { this.lootMsg.t += dtRaw; if (this.lootMsg.t > 2.2) this.lootMsg = null; }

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
    for (let i = this.flashes.n - 1; i >= 0; i--) { const g = this.flashes.items[i]; g.life -= dt; if (g.life <= 0) this.flashes.kill(i); }
    for (let i = this.ropes.n - 1; i >= 0; i--) { const g = this.ropes.items[i]; g.life -= dt; if (g.life <= 0) this.ropes.kill(i); }
    for (let i = this.marks.n - 1; i >= 0; i--) { const g = this.marks.items[i]; g.life -= dt; if (g.life <= 0) this.marks.kill(i); }
    this.shake = Math.max(0, this.shake - dt * 9);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2.5);
    this.lvlFx = Math.max(0, this.lvlFx - dt);
    if (this.banner) { this.banner.t += dtRaw; if (this.banner.t > this.banner.dur) this.banner = null; }
    if (this.hintT >= 0) { this.hintT += dt; if (p.moved > 1.6 || this.hintT > 9) this.hintFade = (this.hintFade || 0) + dt; }

    // ---- camera ----
    let tcx = p.x - this.w / 2 + p.vx * 0.25, tcy = p.y - 8 - this.h / 2 + p.vy * 0.2;
    const bo = this.boss;
    if (bo && bo.hp > 0 && bo.st !== 'away') { // lean toward the boss so both stay in view
      const mx = this.w / 2 - 50, my = this.h / 2 - 42;
      tcx += Math.max(-mx, Math.min(mx, (bo.x - p.x) * 0.45));
      tcy += Math.max(-my, Math.min(my, (bo.y - bo.hy - p.y) * 0.45));
    }
    const ck = Math.min(1, 8 * dt);
    this.cam.x += (tcx - this.cam.x) * ck; this.cam.y += (tcy - this.cam.y) * ck;
    this.cam.x = Math.max(-20, Math.min(this.W - this.w + 20, this.cam.x));
    this.cam.y = Math.max(-20, Math.min(this.H - this.h + 20, this.cam.y));
  }

  /** Ready to show the perk pick (after the level-up burst has a moment). */
  get pickReady() { return !this.waves && this.pendingLevels > 0 && this.lvlFx < 0.5 && this.phase !== 'dead' && !this.ended; }
  /** Wave fights: the perk break between waves is due (level-ups wait for it). */
  get breakReady() { return !!this.waves && this.waveSt === 'break' && this.phase === 'play' && !this.ended; }

  tryDash(ax) {
    const p = this.p;
    if (p.rollCd > 0 || p.rollT > 0) return;
    let dx = ax.x, dy = ax.y;
    const l = Math.hypot(dx, dy);
    if (l < 0.2) { dx = p.face; dy = 0; } else { dx /= l; dy /= l; }
    p.rdx = dx; p.rdy = dy; p.rollT = DASH.dur; p.rollCd = this.S.dashCd; p.inv = Math.max(p.inv, DASH.dur + DASH.iframesExtra);
    this.perkDash();
    if (Math.abs(dx) > 0.2) p.face = dx > 0 ? 1 : -1;
    this.b.dashes++;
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

  /** Nearest valid target within range (squared distance), or null. */
  nearest(range) {
    const p = this.p, E = this.enemies;
    let best = null, bd = range * range;
    for (let i = 0; i < E.n; i++) {
      const e = E.items[i];
      if (e.hp <= 0 || e.spawnT < 0.15 || e.untarget || (e.boss && e.st === 'away')) continue;
      if (e.x < 0 || e.x > this.W || e.y < 0 || e.y > this.H + 10) continue;
      const dx = e.x - p.x, dy = e.y - p.y, d = (dx * dx + dy * dy) * (e.boss ? 0.45 : 1); // bosses get priority
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  updateGun(dt) {
    const p = this.p, S = this.S;
    p.fireT -= dt;
    if (p.reloadT > 0) {
      p.reloadT -= dt;
      if (p.reloadT <= 0) { p.ammo = S.cylinder; sfx('reload'); this.perkReloaded(); }
      if (this.gatT <= 0) return;
      p.reloadT = 0; p.ammo = S.cylinder; // Gatling Burst: no reloading
    }
    if (p.rollT > 0) return; // no shooting mid-roll
    const best = this.nearest(S.range);
    if (!best) {
      p.idleT += dt;
      if (p.ammo < S.cylinder && p.idleT > REVOLVER.idleReload) { p.reloadT = S.reload; sfx('spin'); this.perkReload(); }
      return;
    }
    p.idleT = 0;
    if (p.fireT > 0) return;
    p.face = best.x >= p.x ? 1 : -1;
    let sx = p.x + p.face * 4, sy = p.y - 12;
    if (S.gun === 'twin') { p.twin = -p.twin; if (p.twin < 0) { sx = p.x - p.face * 5; sy = p.y - 9; } } // alternate hands
    const tx = best.x, ty = best.y - best.hy - best.alt;
    const a = Math.atan2(ty - sy, tx - sx);
    const M = this.perkShot();
    const crit = M.sure || M.crit || this.r() < S.crit;
    let base = S.damage * S.dmgMult * (crit ? S.critMult : 1) * M.mult, big = M.mult > 1 || !!M.cannon;
    if (M.cannon) { sfx('explosion'); this.shakeBy(1.2); }
    if (S.fx.gavel && ++p.gavelN >= 6) { p.gavelN = 0; base *= 5; big = true; sfx('gavel'); this.shakeBy(1.6); } // Judge's Gavel
    const n = S.pellets, first = this.bullets.n;
    if (M.buck) { // Buckshot: the last round is a wide shotgun blast
      for (let k = 0; k < M.buck; k++) { this.fire(sx, sy, a + (k / (M.buck - 1) - 0.5) * 0.9 + (this.r() - 0.5) * 0.05, base * 0.45, crit, true); const bl = this.bullets.items[this.bullets.n - 1]; if (bl) bl.kb = 280; }
      this.shakeBy(2); sfx('explosion');
    } else {
      for (let k = 0; k < n; k++) {
        const off = n > 1 ? (k / (n - 1) - 0.5) * S.spread : 0;
        const jit = (S.jitter ? (this.r() - 0.5) * 2 * S.jitter : 0) + (p.blurT > 0 ? (this.r() - 0.5) * 0.52 : 0);
        this.fire(sx, sy, a + off + jit, base, crit, big);
      }
      for (let k = 1; k <= S.split; k++) {
        const off = (n > 1 ? S.spread / 2 + 0.08 : 0) + 0.13 * Math.ceil(k / 2);
        this.fire(sx, sy, a + off * (k % 2 ? 1 : -1), base * S.splitDmg, crit);
      }
    }
    for (let i = first; i < this.bullets.n; i++) { // this shot's bullets carry its perk marks
      const bl = this.bullets.items[i];
      if (M.sure) { bl.sure = true; bl.pierce += 3; }
      if (i === first) { if (M.storm) bl.storm = true; if (M.boom) bl.boom = M.boom; }
    }
    p.shootT = 0.11; p.fireT = M.quick ? Math.min(0.07, S.interval) : S.interval / (M.fan ? 3 : 1) / (this.gatT > 0 ? 5 : 1); if (this.gatT <= 0 && !M.quick) p.ammo--; this.b.shots++;
    const kick = S.gun === 'scattergun' || S.gun === 'rifle' ? 1.6 : S.gun === 'gatling' ? 0.3 : 0.6;
    p.x -= Math.cos(a) * kick; p.y -= Math.sin(a) * kick * 0.66; // recoil
    sfx(big ? 'crit' : 'shot');
    this.shakeBy(S.gun === 'scattergun' || S.gun === 'rifle' ? 0.9 : S.gun === 'gatling' ? 0.25 : 0.5);
    if (p.ammo <= 0) { p.reloadT = S.reload; sfx('spin'); this.perkReload(); }
  }
  fire(sx, sy, a, dmg, crit, big = false) {
    const bl = this.bullets.spawn(); if (!bl) return;
    const S = this.S, sp = S.bulletSpeed * (0.94 + this.r() * 0.12 * (S.pellets > 1 ? 1 : 0));
    bl.x = sx + Math.cos(a) * 8; bl.y = sy + Math.sin(a) * 8; bl.vx = Math.cos(a) * sp; bl.vy = Math.sin(a) * sp;
    bl.life = S.range / sp + 0.15; bl.crit = crit; bl.pierce = S.pierce; bl.nh = 0; bl.big = big || S.gun === 'rifle';
    bl.ric = (S.fx.ricochet ? 1 : 0) + S.ric;
    bl.sure = false; bl.storm = false; bl.boom = 0; bl.kb = 0; bl.edge = !!S.pk.bulletstorm;
    if (bl.edge) bl.life = Math.max(bl.life, 2);
    bl.dmg = Math.max(1, Math.round(dmg * (0.9 + this.r() * 0.2)));
  }
  /** The Peacemaker: bounce to the nearest other enemy. */
  ricochet(bl, from) {
    const E = this.enemies;
    let best = null, bd = 100 * 100;
    for (let i = 0; i < E.n; i++) {
      const e = E.items[i]; if (e === from || e.hp <= 0 || (e.boss && e.st === 'away')) continue;
      let seen = false; for (let h = 0; h < bl.nh; h++) if (bl.hit[h] === e) { seen = true; break; }
      if (seen) continue;
      const d = (e.x - bl.x) ** 2 + (e.y - e.hy - bl.y) ** 2; if (d < bd) { bd = d; best = e; }
    }
    if (!best) return false;
    bl.ric--; bl.hit[bl.nh++] = from;
    const a = Math.atan2(best.y - best.hy - best.alt - bl.y, best.x - bl.x), sp = Math.hypot(bl.vx, bl.vy);
    bl.vx = Math.cos(a) * sp; bl.vy = Math.sin(a) * sp; bl.life = 0.5; bl.dmg = Math.max(1, Math.round(bl.dmg * 0.8));
    for (let i = 0; i < 4; i++) this.part(bl.x, bl.y, (this.r() - 0.5) * 60, (this.r() - 0.5) * 60, 0.2, this.col.gold, 1);
    return true;
  }

  updatePerkWeapons(dt) {
    const p = this.p, S = this.S;
    if (S.fx.stars) { // Stetson of Stars
      p.starT -= dt;
      if (p.starT <= 0) {
        const t = this.randomTarget(170);
        if (t) { p.starT = 1.6; this.throwDynamite('p', t.x + 30, t.y - 120, t.x, t.y, 0.45, 0, 20, Math.round(S.damage * S.dmgMult * 1.8), 'star'); sfx('star'); }
        else p.starT = 0.3;
      }
    }
    if (S.fx.venom) { // Rattler Boots
      p.venomT -= dt;
      if (p.venomT <= 0 && Math.hypot(p.vx, p.vy) > 20) { p.venomT = 0.14; const v = this.venom.spawn(); if (v) { v.x = p.x + (this.r() - 0.5) * 3; v.y = p.y; v.life = 1.8; } }
    }
    if (S.dynamite) {
      p.dynT -= dt;
      if (p.dynT <= 0) {
        const t = this.nearest(150);
        if (t) {
          p.dynT = S.dynamite.every;
          this.throwDynamite('p', p.x, p.y - 14, t.x + (this.r() - 0.5) * 10, t.y, 0.5, 0.25, S.dynamite.r, Math.round(S.dynamite.dmgX * this.gD()));
        } else p.dynT = 0.4;
      }
    }
    if (S.lasso) {
      p.lassoT -= dt;
      if (p.lassoT <= 0) {
        p.lassoT = S.lasso.every;
        const E = this.enemies;
        let roped = 0;
        // rope the toughest enemies in reach (not the weak one the gun is about to kill), yank them toward you and stun them
        const pile = [], count = S.lasso.count + (S.pk.roundup ? this.pkf.deps.length : 0);
        for (let c = 0; c < count; c++) {
          let best = null, bs = -1;
          for (let i = 0; i < E.n; i++) {
            const e = E.items[i]; if (e.hp <= 0 || e.boss || e.stun > 0) continue;
            const d2 = (e.x - p.x) ** 2 + (e.y - p.y) ** 2; if (d2 > LASSO_RANGE * LASSO_RANGE) continue;
            const sc = e.hp + (e.elite ? 1e4 : 0) - Math.sqrt(d2) * 0.01;
            if (sc > bs) { bs = sc; best = e; }
          }
          if (!best) break;
          best.stun = S.lasso.dur; best.ropedUntil = this.t + S.lasso.dur; best.flash = 0.1; roped++; pile.push(best);
          const dx = p.x - best.x, dy = p.y - best.y, d = Math.hypot(dx, dy) || 1, pull = Math.min(260, d * 4); // ~25px yank
          best.kx = dx / d * pull; best.ky = dy / d * pull;
          const rp = this.ropes.spawn(); if (rp) { rp.e = best; rp.x = best.x; rp.y = best.y; rp.life = ROPE_SHOW; }
          if (c === 0) this.num(best.x, best.y - best.hy - 14, 0, false, false, false, 'ROPED!');
        }
        if (S.pk.roundup && pile.length > 1) { // Round-Up: drag them together into one pile
          let mx = 0, my = 0; for (const e of pile) { mx += e.x; my += e.y; } mx /= pile.length; my /= pile.length;
          for (const e of pile) { e.kx = (mx - e.x) * 5; e.ky = (my - e.y) * 5; }
        }
        if (roped) sfx('lasso'); else p.lassoT = 0.5;
      }
    }
  }

  /** A random live enemy within `range` of the player (not bosses that are away). */
  randomTarget(range) {
    const E = this.enemies, p = this.p; let n = 0, pick = null;
    for (let i = 0; i < E.n; i++) {
      const e = E.items[i]; if (e.hp <= 0 || e.spawnT < 0.2 || e.untarget || (e.boss && e.st === 'away')) continue;
      if ((e.x - p.x) ** 2 + (e.y - p.y) ** 2 > range * range) continue;
      n++; if (this.r() * n < 1) pick = e; // reservoir sample
    }
    return pick;
  }

  throwDynamite(owner, sx, sy, tx, ty, flight, fuse, r, dmg, kind = 'dyn') {
    const z = this.hazards.spawn(); if (!z) return;
    z.owner = owner; z.kind = kind; z.sx = sx; z.sy = sy; z.x = Math.max(10, Math.min(this.W - 10, tx)); z.y = Math.max(20, Math.min(this.H - 6, ty));
    z.t = 0; z.flight = flight; z.fuse = fuse; z.r = r; z.dmg = dmg; z.src = null; z.noRing = false; z.look = null; z.extra = null;
    if (owner === 'e' && kind !== 'hand' && kind !== 'bone' && kind !== 'glob') sfx('throw');
  }

  /** Enemy lobbed thing (glob, bone, coffin, coal, grave hand): lands after `flight`, then pops after `fuse`. */
  lob(kind, sx, sy, tx, ty, flight, r, dmg, fuse = 0, extra = null) {
    this.throwDynamite('e', sx, sy, tx, ty, flight, fuse, r, dmg, kind);
    const z = this.hazards.items[this.hazards.n - 1];
    if (z && z.kind === kind) z.extra = extra;
    return z;
  }
  zone(kind, x, y, r, life, dmg, src = null) { const z = this.zones.spawn(); if (!z) return; z.kind = kind; z.x = x; z.y = y; z.r = r; z.life = z.max = life; z.dmg = dmg; z.src = src; z.tk = 0; }

  explode(z) {
    if (z.kind === 'star') return this.miniBlast(z.x, z.y, z.r, z.dmg, '#ffd23a', null);
    if (z.kind === 'foe') return this.foeLand(z);
    if (z.kind !== 'dyn' && z.kind !== 'dynbig') return this.landLob(z);
    sfx('explosion');
    this.shakeBy(z.owner === 'p' ? 1.6 : 2.6);
    const f = this.flashes.spawn(); if (f) { f.x = z.x; f.y = z.y - 4; f.life = 0.22; f.r = z.r + 18; }
    for (let i = 0; i < 22; i++) { const a = this.r() * 6.28, s = 30 + this.r() * 90; this.part(z.x, z.y - 3, Math.cos(a) * s, Math.sin(a) * s * 0.7 - 20, 0.5 + this.r() * 0.3, i % 3 === 0 ? this.col.fire : i % 3 === 1 ? this.col.smoke : this.col.gold, 2); }
    if (z.owner === 'p') {
      const E = this.enemies;
      for (let i = 0; i < E.n; i++) {
        const e = E.items[i]; if (e.hp <= 0) continue;
        const dx = e.x - z.x, dy = e.y - z.y;
        if (dx * dx + dy * dy < (z.r + e.rad) ** 2) this.damageEnemy(e, z.dmg, false, dx, dy, 160);
      }
      if (this.S.pk.cluster && z.kind === 'dyn') { // Cluster Bombs: 4 smaller blasts around it
        const a0 = this.r() * 6.28;
        for (let k = 0; k < 4; k++) { const a = a0 + k * 1.571; this.miniBlast(z.x + Math.cos(a) * z.r * 0.8, z.y + Math.sin(a) * z.r * 0.55, Math.round(z.r * 0.55), Math.round(z.dmg * 0.5), '#ffb347', null); }
      }
    } else {
      const p = this.p, dx = p.x - z.x, dy = p.y - z.y;
      if (this.phase !== 'dead' && dx * dx + dy * dy < (z.r + 4) ** 2 && p.inv <= 0 && p.rollT <= 0) this.hurtPlayer(z.dmg, z.x, z.y, false, z.src);
    }
  }

  landLob(z) {
    const p = this.p, dx = p.x - z.x, dy = p.y - z.y, X = z.extra || {};
    if (this.phase === 'play' && dx * dx + dy * dy < (z.r + 4) ** 2 && p.inv <= 0 && p.rollT <= 0) this.hurtPlayer(z.dmg, z.x, z.y);
    const puff = (n, c, sp = 50) => { for (let i = 0; i < n; i++) { const a = this.r() * 6.28, s = 10 + this.r() * sp; this.part(z.x, z.y - 2, Math.cos(a) * s, Math.sin(a) * s * 0.6 - 15, 0.4, c, 2); } };
    if (z.kind === 'glob') { sfx('splat'); puff(10, '#8fbf58'); if (X.puddle) this.zone('poison', z.x, z.y, X.puddle.r, X.puddle.life, X.puddle.dmg); }
    else if (z.kind === 'bone') { sfx('bonk'); puff(6, this.col.white, 30); }
    else if (z.kind === 'coal') { sfx('bonk'); puff(10, this.col.fire); if (X.fire) this.zone('fire', z.x, z.y, X.fire.r, X.fire.life, X.fire.dmg); }
    else if (z.kind === 'hand') { sfx('bonk'); puff(10, this.col.purple, 40); for (let i = 0; i < 6; i++) this.part(z.x + (this.r() - 0.5) * 6, z.y, 0, -40 - this.r() * 30, 0.35, this.col.white, 1); }
    else if (z.kind === 'coffin') {
      sfx('slam'); this.shakeBy(2); puff(16, this.col.dustDk, 70);
      const n = X.shards || 4, sp = X.speed || 85;
      for (let k = 0; k < n; k++) this.shoot(z.x, z.y - 4, Math.PI / 4 + k / n * 6.283, sp, X.shardDmg || z.dmg);
    }
  }

  hitEnemy(e, bl) {
    const S = this.S, x = bl.x, y = bl.y;
    this.damageEnemy(e, bl.dmg, bl.crit, bl.vx, bl.vy, bl.kb || (bl.crit ? 150 : 90), x, y);
    this.perkHit(e, bl);
    if (!bl.crit) return;
    if (S.fx.boomcrit) this.miniBlast(x, y, 24, Math.round(bl.dmg * 0.5), '#ffb347', e);   // Widowmaker
    if (S.fx.chain) this.chainLightning(e, Math.round(bl.dmg * 0.6), 3);               // Thunderbird Feather
  }
  /** Small player-side explosion (Widowmaker crits, falling stars). Skips `skip`. */
  miniBlast(x, y, r, dmg, color, skip) {
    sfx(color === '#ffd23a' ? 'star' : 'explosion');
    this.shakeBy(0.8);
    const f = this.flashes.spawn(); if (f) { f.x = x; f.y = y - 2; f.life = 0.14; f.r = r + 8; }
    for (let i = 0; i < 12; i++) { const a = this.r() * 6.28, s = 30 + this.r() * 60; this.part(x, y, Math.cos(a) * s, Math.sin(a) * s * 0.7, 0.4, i % 2 ? color : this.col.white, 2); }
    const E = this.enemies;
    for (let i = 0; i < E.n; i++) {
      const e = E.items[i]; if (e === skip || e.hp <= 0) continue;
      const dx = e.x - x, dy = e.y - e.hy - y;
      if (dx * dx + dy * dy < (r + e.rad) ** 2) this.damageEnemy(e, dmg, false, dx, dy, 60);
    }
  }
  /** Lightning hops from `from` to up to n nearby enemies. */
  chainLightning(from, dmg, n) {
    const E = this.enemies; let cur = from; const hit = [from];
    for (let k = 0; k < n; k++) {
      let best = null, bd = 85 * 85;
      for (let i = 0; i < E.n; i++) { const e = E.items[i]; if (e.hp <= 0 || hit.includes(e) || (e.boss && e.st === 'away')) continue; const d = (e.x - cur.x) ** 2 + (e.y - cur.y) ** 2; if (d < bd) { bd = d; best = e; } }
      if (!best) break;
      const b = this.bolts.spawn(); if (b) { b.x0 = cur.x; b.y0 = cur.y - cur.hy - cur.alt; b.x1 = best.x; b.y1 = best.y - best.hy - best.alt; b.life = 0.16; }
      hit.push(best);
      this.damageEnemy(best, dmg, false, best.x - cur.x, best.y - cur.y, 40);
      cur = best;
    }
    if (hit.length > 1) sfx('zap');
  }
  updateVenom(dt) {
    const p = this.p, V = this.venom, E = this.enemies;
    for (let i = V.n - 1; i >= 0; i--) { const v = V.items[i]; v.life -= dt; if (v.life <= 0) V.kill(i); }
    p.venomTick -= dt;
    if (p.venomTick > 0) return;
    p.venomTick = 0.35;
    const dmg = Math.max(1, Math.round(this.S.damage * this.S.dmgMult * 0.4));
    for (let j = 0; j < E.n; j++) {
      const e = E.items[j]; if (e.hp <= 0 || e.alt > 4 || e.boss && e.st === 'away') continue;
      for (let i = 0; i < V.n; i++) { const v = V.items[i]; if ((e.x - v.x) ** 2 + (e.y - v.y) ** 2 < (e.rad + 6) ** 2) { this.damageEnemy(e, dmg, false, 0, 0, 0); if (this.r() < 0.5) this.part(e.x, e.y - 4, 0, -20, 0.4, '#8fbf58', 1); break; } }
    }
  }

  /* ---------------- loot ---------------- */
  /** Roll an item and drop it at (x, y) with a rarity beam + jingle. */
  dropItem(x, y, o = {}) {
    const it = makeItem(this.r, { ilvl: this.lvl, theme: this.area.id, luck: this.S.luck * DROPS.luck, floor: o.floor || 0 });
    const a = this.r() * 6.28;
    this.drops.push({ kind: 'item', it, spr: this.itemSprite(it), x, y, vx: Math.cos(a) * 40, vy: Math.sin(a) * 25, t: 0, h: 10 });
    sfx('loot' + Math.min(5, it.rarity + (it.uniq ? 1 : 0)));
    if (it.rarity >= 3) { this.hitstop = Math.max(this.hitstop, 0.05 + 0.02 * it.rarity); this.shakeBy(1 + it.rarity * 0.4); }
    const col = this.st.rarity[it.rarity];
    for (let i = 0; i < 8 + it.rarity * 6; i++) { const ang = this.r() * 6.28, s = 30 + this.r() * (40 + it.rarity * 20); this.part(x, y - 6, Math.cos(ang) * s, Math.sin(ang) * s - 20, 0.6, i % 2 ? col : this.col.white, 2); }
    return it;
  }
  updateDrops(dt, alive) {
    const p = this.p, D = this.drops, clear = this.phase === 'clear';
    for (let i = D.length - 1; i >= 0; i--) {
      const d = D[i];
      d.t += dt;
      if (d.t < 0.45) { d.x += d.vx * dt; d.y += d.vy * dt; d.vx *= 0.92; d.vy *= 0.92; d.h = 10 * Math.sin(Math.min(1, d.t / 0.45) * Math.PI) + 2; continue; }
      d.h = 2;
      const dx = p.x - d.x, dy = p.y - 4 - d.y, dist = Math.hypot(dx, dy) || 1;
      if (alive && (clear || dist < 26 || d.pull)) { d.pull = true; const sp = 70 + d.t * 60; d.x += dx / dist * sp * dt; d.y += dy / dist * sp * dt; }
      if (alive && dist < 9) { this.pickItem(d); D.splice(i, 1); }
      else if (d.t % 0.3 < dt && d.it.rarity >= 2) this.part(d.x + (this.r() - 0.5) * 8, d.y - 4 - this.r() * 14, 0, -12, 0.6, this.st.rarity[d.it.rarity], 1);
    }
  }
  pickItem(d) {
    this.b.loot.push(d.it);
    sfx('pickup');
    this.lootMsg = { it: d.it, t: 0 };
    for (let i = 0; i < 10; i++) { const a = i / 10 * 6.28; this.part(this.p.x, this.p.y - 10, Math.cos(a) * 50, Math.sin(a) * 50, 0.35, this.st.rarity[d.it.rarity], 1); }
  }
  /** Bank anything still on the ground (stage over / run over). */
  collectAllDrops() { for (const d of this.drops) this.b.loot.push(d.it); this.drops.length = 0; }

  damageEnemy(e, dmg, crit, dx, dy, kb, hx = e.x, hy = e.y - e.hy) {
    if (e.hp <= 0) return;
    if (e.inv > 0) { if (this.r() < 0.2) this.num(e.x, e.y - e.hy - 14, 0, false, false, false, 'IMMUNE'); return; }
    if (e.armored) { sfx('bonk'); for (let i = 0; i < 4; i++) this.part(hx, hy, (this.r() - 0.5) * 80, -this.r() * 50, 0.2, this.col.gold, 1); if (this.r() < 0.3) this.num(e.x, e.y - e.hy - 12, 0, false, false, false, 'PING'); return; }
    e.hp -= dmg; e.flash = 0.09;
    if (this.onDeal) this.onDeal(e, dmg);
    this.b.dmg += dmg;
    const l = Math.hypot(dx, dy) || 1, mass = e.boss ? 40 : e.def.mass * (e.elite ? 2.5 : 1);
    e.kx += dx / l * kb / mass; e.ky += dy / l * kb / mass;
    if (this.settings.damageNumbers !== false && (!this._quiet || this.r() < 0.35)) this.num(e.x + (this.r() - 0.5) * 6, e.y - e.hy - e.alt - 11, dmg, crit);
    for (let i = 0; i < (crit ? 7 : 4); i++) this.part(hx, hy, (this.r() - 0.5) * 90 + dx / l * 30, (this.r() - 0.5) * 90, 0.22, crit ? this.col.gold : this.col.white, 1);
    if (crit) { this.hitstop = Math.max(this.hitstop, 0.04); this.shakeBy(1.4); sfx('crit'); } else if (!this._quiet) sfx('hit');
    if (e.hp <= 0) return this.killEnemy(e);
    if (e.boss && e.def.v2) this.bossPhaseCheck(e);
    if (e.boss || e.stun > 0 || this.phase !== 'play') return;
    const R = e.def.roll;
    if (R && e.st === '' && e.cd <= 0 && this.r() < R.chance) { // bandit: duck and roll sideways
      const ax = this.p.x - e.x, ay = this.p.y - e.y, al = Math.hypot(ax, ay) || 1, sd = this.r() < 0.5 ? 1 : -1;
      e.st = 'roll'; e.wt = R.dur; e.tx = -ay / al * sd; e.ty = ax / al * sd; e.cd = R.cd;
    }
    const F = e.def.flock;
    if (F && e.st === '' && (this.flockT || 0) <= this.t) { // vulture: screech, the flock dives early
      let n = 0;
      for (let i = 0; i < this.enemies.n; i++) { const o = this.enemies.items[i]; if (o === e || o.hp <= 0 || o.ai !== 'flyer' || o.st !== '' || o.t < 0.6) continue; if ((o.x - e.x) ** 2 + (o.y - e.y) ** 2 > F.range * F.range) continue; o.t = 0.15 + this.r() * 0.45; n++; }
      if (n) { sfx('screech'); this.flockT = this.t + 1.5; }
    }
  }

  killEnemy(e) {
    const d = e.def, b = this.b;
    if (e.boss) return this.bossDown(e);
    b.kills++; this.stageKills++;
    if (!b.killsBy) b.killsBy = {};
    b.killsBy[e.type] = (b.killsBy[e.type] || 0) + 1;
    sfx('kill');
    this.shakeBy(e.elite ? 3 : e.type === 'snake' ? 2 : 1.1);
    const hs = e.elite ? 0.09 : d.hitstop;
    if (hs) this.hitstop = Math.max(this.hitstop, hs);
    const y0 = e.y - e.hy - e.alt;
    for (let i = 0; i < (e.elite ? 26 : 12); i++) { const a = this.r() * 6.28, s = 20 + this.r() * (e.elite ? 110 : 60); this.part(e.x, y0, Math.cos(a) * s, Math.sin(a) * s - 10, 0.5, e.elite ? (i % 2 ? this.col.gold : this.col.dust) : (i % 3 ? this.col.dust : this.col.dustDk), 2); }
    this.perkKill(e);
    if (this.S.leech && this.r() < this.S.leech) { const h = Math.min(Math.max(3, Math.round(this.S.maxHp * 0.03)), this.S.maxHp - b.hp); if (h > 0) { b.hp += h; this.num(this.p.x, this.p.y - 30, h, false, true); } }
    if (this.o.lab) { if (this.onKill) this.onKill(e); return; }
    const xp = d.xp * (e.elite ? ELITE.xp : 1) * (this.o.def.xpMult || 1); // bigger-wave areas: each kill is worth less
    const gems = Math.max(1, Math.min(10, Math.round(xp)));
    for (let i = 0; i < gems; i++) this.drop('gem', e.x, y0 + 2, xp / gems);
    if (e.type === 'golden') {
      b.goldens++;
      const n = GOLDEN.coins[0] + Math.floor(this.r() * (GOLDEN.coins[1] - GOLDEN.coins[0]));
      for (let i = 0; i < n; i++) this.drop('coin', e.x, y0, GOLD_COIN.golden);
      for (let i = 0; i < 30; i++) { const a = this.r() * 6.28, s = 40 + this.r() * 90; this.part(e.x, y0, Math.cos(a) * s, Math.sin(a) * s, 0.9, i % 2 ? this.col.gold : this.col.white, 2); }
      this.banner = { text: 'JACKPOT!', sub: 'GOLDEN BANDIT DOWN', t: 0, dur: 1.8, small: true };
      this.dropItem(e.x, y0, { floor: DROPS.goldenFloor });
      sfx('jackpot');
      this.hitstop = Math.max(this.hitstop, 0.1);
      return;
    }
    if (e.elite) {
      b.elites++;
      const n = ELITE.coins[0] + Math.floor(this.r() * (ELITE.coins[1] - ELITE.coins[0]));
      for (let i = 0; i < n; i++) this.drop('coin', e.x, y0, GOLD_COIN.elite);
      sfx('jackpot');
      if (e.announced || this.r() < DROPS.eliteRandom * (this.ev.loot || 1)) this.dropItem(e.x, y0, { floor: DROPS.eliteFloor });
      return;
    }
    if (this.r() < (this.o.lootBoost ? DROPS.normalFirstRuns : DROPS.normal) * (1 + 0.05 * this.S.luck) * (this.ev.loot || 1)) this.dropItem(e.x, y0);
    // regular enemies drop no gold: only elites, the Golden Bandit and bosses do
  }

  /** Wave fights: count what's left of this wave (on the board + still to come); at 0 the wave's done. */
  waveTick(dt) {
    if (this.waveSt === 'fight') {
      if (!this.goldenRolled && this.phase === 'play') { this.goldenRolled = true; if (this.r() < GOLDEN.chance * (1 + 0.1 * this.S.luck) && !this.hasType('golden')) this.spawnGolden(); }
      const tag = this.wave + 1; let alive = 0;
      for (let i = 0; i < this.enemies.n; i++) { const e = this.enemies.items[i]; if (e.wv === tag && e.hp > 0) alive++; }
      const left = alive + this.waveQ;
      if (left < this.waveLeft) this.waveFx = 1;
      this.waveLeft = left;
      if (left <= 0) this.waveDone();
    } else if (this.waveSt === 'cleared') {
      this.waveT += dt;
      if (this.waveT > 1.5 && this.lvlFx < 0.5) this.waveSt = 'break';
    }
  }
  waveDone() {
    this.wave++;
    if (this.wave >= this.waves.length) { this.wonEarly = true; this.stageClear(); return; }
    this.waveSt = 'cleared'; this.waveT = 0;
    // a clean break: stray summons poof, enemy shots fizzle
    const E = this.enemies;
    for (let i = 0; i < E.n; i++) { const e = E.items[i]; if (e.hp <= 0 || e.boss || e.type === 'golden') continue; for (let k = 0; k < 6; k++) this.part(e.x, e.y - 5, (this.r() - 0.5) * 60, (this.r() - 0.5) * 60, 0.5, this.col.dust, 2); e.hp = 0; }
    this.ebullets.clear();
    for (let i = this.hazards.n - 1; i >= 0; i--) if (this.hazards.items[i].owner === 'e') this.hazards.kill(i);
    this.banner = { text: 'WAVE CLEAR!', sub: `WAVE ${this.wave + 1} OF ${this.waves.length} NEXT`, t: 0, dur: 1.5, small: true };
    sfx('clear');
  }
  /** After the perk break: bring on the next wave. */
  nextWave() {
    if (!this.waves || this.waveSt === 'fight' || this.ended) return;
    const W = this.waves[this.wave];
    this.waveSt = 'fight'; this.waveQ = W.kills; this.waveLeft = W.kills; this.spawnT = 0.4; this.goldenRolled = false; this.waveFx = 1;
    this.perkWave();
    this.banner = { text: 'WAVE ' + (this.wave + 1), sub: this.wave === this.waves.length - 1 ? `LAST WAVE! ${W.kills} TO TAKE DOWN` : `${W.kills} TO TAKE DOWN`, t: 0, dur: 1.6, small: true };
    sfx('elite');
  }
  /** Tests / cheats: finish the current wave now. */
  clearWave() {
    if (!this.waves || this.waveSt !== 'fight' || this.phase !== 'play') return;
    const tag = this.wave + 1; this.waveQ = 0;
    for (let i = 0; i < this.enemies.n; i++) { const e = this.enemies.items[i]; if (e.wv === tag && e.hp > 0) { e.hp = 0; this.b.kills++; this.stageKills++; } }
    this.waveTick(0);
  }

  drop(kind, x, y, val) {
    const k = this.pickups.spawn(); if (!k) { if (kind === 'coin') this.addGold(val); else this.addXp(val); return; }
    const a = this.r() * 6.28, s = 25 + this.r() * 35;
    k.kind = kind; k.x = x; k.y = y; k.vx = Math.cos(a) * s; k.vy = Math.sin(a) * s * 0.6; k.t = 0; k.val = val; k.pull = false;
  }

  addGold(v) {
    const g = v * this.scale.gold * this.S.goldMult * (this.ev.gold || 1) + this.goldFrac;
    const whole = Math.floor(g); this.goldFrac = g - whole;
    this.b.gold += whole;
  }
  addXp(v) {
    const b = this.b;
    const x = v * (this.S.xpMult || 1) + this.xpFrac, whole = Math.floor(x);
    this.xpFrac = x - whole;
    b.xp += whole;
    while (b.xp >= b.xpNext) this.levelUp();
  }

  collect(k) {
    if (k.kind === 'coin') { this.addGold(k.val); sfx('coin'); this.part(k.x, k.y, 0, -20, 0.3, this.col.gold, 1); }
    else { sfx('gem'); this.addXp(k.val); }
  }

  levelUp() {
    const b = this.b, p = this.p;
    b.xp -= b.xpNext; b.level++; b.xpNext = xpToNext(b.level);
    b.levelUps++;
    if (!(this.phase === 'clear' && (this.isBoss || this.waves))) this.pendingLevels++;
    else if (!this.isBoss) b.owed = (b.owed || 0) + 1; // won: the pick waits for the area's next stop
    const heal = Math.min(Math.round(this.S.maxHp * 0.1), this.S.maxHp - b.hp);
    if (heal > 0) { b.hp += heal; this.num(p.x, p.y - 30, heal, false, true); }
    this.lvlFx = 0.9;
    this.hitstop = Math.max(this.hitstop, 0.06);
    this.shakeBy(1.5);
    sfx('levelup');
    for (let i = 0; i < 28; i++) { const a = i / 28 * 6.28; this.part(p.x, p.y - 10, Math.cos(a) * 110, Math.sin(a) * 110, 0.55, i % 2 ? this.col.xp : this.col.gold, 2); }
    const E = this.enemies; // shockwave pushes enemies back
    for (let i = 0; i < E.n; i++) { const e = E.items[i]; if (e.boss) continue; const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy) || 1; if (d < 70) { e.kx += dx / d * 220 / e.def.mass; e.ky += dy / d * 220 / e.def.mass; } }
    for (let i = this.ebullets.n - 1; i >= 0; i--) { const q = this.ebullets.items[i]; if (Math.hypot(q.x - p.x, q.y - p.y) < 60) this.ebullets.kill(i); }
    this.banner = { text: 'LEVEL UP!', sub: `LV ${b.level}`, t: 0, dur: 1.0, small: true };
  }

  /** Apply a chosen perk (from the level-up pick or the Saloon). */
  takePerk(choice) {
    applyPerk(this.b, choice);
    this.refreshStats();
  }

  /** soft: puddle ticks (short i-frames, no knockback / big shake). */
  hurtPlayer(dmg, fx, fy, soft = false, src = null) {
    const p = this.p, b = this.b;
    if (this.cheatGod && !this.o.lab) return;
    if (this.abUntouchable()) return; // Smoke Bomb / Spirit Horse
    if (this.S.dodge && this.r() < this.S.dodge) { // Ghost Duster
      p.inv = 0.35; sfx('dodge'); this.num(p.x, p.y - 28, 0, false, false, false, 'DODGE');
      for (let i = 0; i < 6; i++) this.part(p.x, p.y - 8, (this.r() - 0.5) * 60, -this.r() * 30, 0.4, '#d8e0e8', 1);
      return;
    }
    if (this.perkBlock()) return; // Tin Star
    if (this.S.fx.shell) dmg *= 0.85; // Mossback Shell
    const d = Math.max(1, Math.round(dmg * (1 - this.S.armor)));
    if (this.onHurt) this.onHurt(src || '?', d);
    if (!this.cheatGod) b.hp -= d;
    p.inv = soft ? 0.45 : PLAYER.iframes; p.hurtT = 0.25;
    this.hurtFlash = soft ? 0.5 : 1;
    this.shakeBy(soft ? 1 : 3.2);
    if (!soft) this.hitstop = Math.max(this.hitstop, 0.05);
    sfx('hurt');
    const dx = p.x - fx, dy = p.y - fy, l = Math.hypot(dx, dy) || 1;
    if (!soft) { p.vx += dx / l * 120; p.vy += dy / l * 120; }
    this.num(p.x, p.y - 28, d, false, false, true);
    if (b.hp <= 0) { b.hp = 0; this.die(); return; }
    if (this.S.fx.shell && !soft) this.acidSplash();
    this.perkHurt();
  }

  die() {
    if (this.phase === 'dead') return;
    this.phase = 'dead'; this.phaseT = 0; this.slow = 0.3; this.deadReady = false;
    sfx('death');
    this.shakeBy(4);
    const p = this.p;
    for (let i = 0; i < 20; i++) { const a = this.r() * 6.28, s = 30 + this.r() * 60; this.part(p.x, p.y - 8, Math.cos(a) * s, Math.sin(a) * s, 0.8, i % 2 ? this.col.red : this.col.dust, 2); }
    this.banner = { text: 'GUNNED DOWN', sub: '', t: 0, dur: 3 };
  }

  /** Second Wind: back on your feet with half HP, a blast that clears the area. */
  revive() {
    const p = this.p, b = this.b;
    b.hp = Math.round(this.S.maxHp * 0.5);
    this.phase = 'play'; this.phaseT = 0; this.slow = 1; this.deadReady = false;
    p.inv = 2.5; p.vx = 0; p.vy = 0;
    this.ebullets.clear(); this.zones.clear();
    for (let i = this.hazards.n - 1; i >= 0; i--) if (this.hazards.items[i].owner === 'e') this.hazards.kill(i);
    this.stones = null; this.ring = null;
    const E = this.enemies;
    for (let i = 0; i < E.n; i++) { const e = E.items[i]; const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy) || 1; if (d < 120) { if (e.boss) continue; e.kx += dx / d * 320; e.ky += dy / d * 320; e.stun = 1.2; } }
    for (let i = 0; i < 40; i++) { const a = i / 40 * 6.28; this.part(p.x, p.y - 10, Math.cos(a) * 140, Math.sin(a) * 140, 0.7, i % 2 ? this.col.gold : this.col.white, 2); }
    this.lvlFx = 0.9; this.shakeBy(3);
    sfx('revive');
    this.banner = { text: 'SECOND WIND!', sub: '', t: 0, dur: 1.6, small: true };
  }

  stageClear() {
    this.phase = 'clear'; this.phaseT = 0; this.timeLeft = 0;
    if (this.waves) { this.b.owed = (this.b.owed || 0) + this.pendingLevels; this.pendingLevels = 0; } // won: unpicked level-ups carry to the area's next stop
    sfx('clear');
    const E = this.enemies;
    for (let i = 0; i < E.n; i++) { const e = E.items[i]; for (let k = 0; k < 6; k++) this.part(e.x, e.y - 5, (this.r() - 0.5) * 60, (this.r() - 0.5) * 60, 0.5, this.col.dust, 2); e.hp = 0; }
    this.ebullets.clear(); this.zones.clear();
    for (let i = this.hazards.n - 1; i >= 0; i--) if (this.hazards.items[i].owner === 'e') this.hazards.kill(i);
    this.stones = null; this.ring = null;
    const heal = Math.min(Math.round(this.S.maxHp * 0.1), this.S.maxHp - this.b.hp);
    if (heal > 0) { this.b.hp += heal; this.num(this.p.x, this.p.y - 30, heal, false, true); }
    this.banner = { text: this.wonEarly ? 'ALL WAVES DOWN!' : 'YOU SURVIVED!', sub: 'GRAB THE LOOT BEFORE IT FADES', t: 0, dur: 2.6 };
  }

  bossDown(e) {
    if (this.onKill) this.onKill(e);
    this.dark2 = false;
    this.phase = 'clear'; this.phaseT = 0;
    this.b.kills++; this.stageKills++;
    this.slow = 0.25; this.slowT = 1.6;
    this.hitstop = 0.18;
    this.shakeBy(6);
    sfx('bossdie');
    const y0 = e.y - e.hy;
    for (let i = 0; i < 60; i++) { const a = this.r() * 6.28, s = 40 + this.r() * 160; this.part(e.x, y0, Math.cos(a) * s, Math.sin(a) * s, 0.9 + this.r() * 0.5, [this.col.fire, this.col.gold, this.col.smoke, this.col.white][i % 4], 2); }
    for (let k = 0; k < 4; k++) { const f = this.flashes.spawn(); if (f) { f.x = e.x + (this.r() - 0.5) * 30; f.y = y0 + (this.r() - 0.5) * 20; f.life = 0.4 + k * 0.1; f.r = 60; } }
    const coins = this.o.lab ? 0 : 24 + this.lvl;
    for (let i = 0; i < coins; i++) this.drop('coin', e.x, y0, GOLD_COIN.boss);
    if (!this.o.lab) for (let i = 0; i < 10; i++) this.drop('gem', e.x, y0, 2);
    if (!this.o.lab) this.dropItem(e.x, y0, { floor: DROPS.bossFloor });
    const E = this.enemies;
    for (let i = 0; i < E.n; i++) { const o = E.items[i]; if (o !== e && o.hp > 0) { o.hp = 0; for (let k = 0; k < 6; k++) this.part(o.x, o.y - 5, (this.r() - 0.5) * 60, (this.r() - 0.5) * 60, 0.5, this.col.dust, 2); } }
    this.ebullets.clear(); this.zones.clear();
    this.hazards.clear();
    this.stones = null; this.ring = null;
    this.banner = { text: 'BOUNTY COMPLETE!', sub: e.def.name + ' IS DOWN', t: 0, dur: 3.2 };
  }

  /** End the stage. */
  finish(outcome) {
    if (this.ended) return;
    this.collectAllDrops();
    this.ended = true; this.outcome = outcome;
  }

  /* ---------------- spawning ---------------- */
  // Bounty fights: the wave sets how many are on screen, how fast they come and how fast they move.
  // Bounty 1 of an area: Normal + Quick; bounty 2: all three. Quick come in groups and spawn twice
  // as often per enemy as Normal; Slow half as often. Elites can show up in any wave.
  // Boss stops: a trickle of the area's Normal / Quick for XP.
  direct(dt) {
    if (this.waves) return this.spawnWave(dt);
    const S = this.def, A = this.isBoss ? S.adds : null;
    const W = A || this.waves[Math.min(this.wave, this.waves.length - 1)];
    const elapsed = this.t;
    const gentle = this.o.firstRun ? 1.15 : 1;
    if (!A && S.eliteWave != null && !this.eliteDone && this.wave >= S.eliteWave && this.phase === 'play') { this.eliteDone = true; this.spawnElite(); return; }
    this.spawnT -= dt;
    if (this.spawnT > 0) return;
    const cap = W.alive + (A ? 1 : this.scale.extraAlive);
    if (this.enemies.n >= cap) { this.spawnT = 0.15; return; }
    this.spawnT = W.interval * gentle;
    if (!A && this.r() < GOLDEN.chance * (1 + 0.1 * this.S.luck) && !this.hasType('golden')) { this.spawnGolden(); return; }
    const tier = this.pickTier(A ? A.tiers : null), id = this.area[tier], d = FOES[id];
    const room = cap - this.enemies.n;
    const n = Math.max(1, Math.min(room, tier === 'quick' ? (d.group || 3) : (elapsed < 2 ? 2 : 1) + (this.wave >= 2 && this.r() < 0.3 ? 1 : 0)));
    const ec = A ? 0 : (S.eliteChance || 0) * (this.ev.elite || 1) + (this.ev.eliteAdd || 0);
    const a = this.r() * 6.28, [x, y] = this.offscreen(a);
    for (let i = 0; i < n; i++) {
      const elite = tier !== 'quick' && ec > 0 && this.r() < ec;
      this.spawnFoe(id, x + (this.r() - 0.5) * 30, y + (this.r() - 0.5) * 22, { elite, lvl: this.lvl, speed: W.speed || 1, dmg: A ? A.dmg : 1 });
    }
  }
  /** Wave fights: bring the whole wave in from off-screen, a group every 0.35s (elites count toward it). */
  spawnWave(dt) {
    if (this.waveSt !== 'fight' || this.waveQ <= 0 || this.phase !== 'play') return;
    this.spawnT -= dt;
    if (this.spawnT > 0) return;
    const W0 = this.waves[this.wave];
    this.spawnT = (W0.interval ?? 0.35) * (this.o.firstRun ? 1.3 : 1); // (interval: tests hold spawns)
    const S = this.def, W = this.waves[this.wave], tag = this.wave + 1;
    if (S.eliteWave != null && !this.eliteDone && this.wave >= S.eliteWave) { // the announced elite is one of this wave's
      this.eliteDone = true; const e = this.spawnElite(); if (e) { e.wv = tag; this.waveQ--; return; }
    }
    const tier = this.pickTier(), id = this.area[tier], d = FOES[id];
    const n = Math.max(1, Math.min(this.waveQ, tier === 'quick' ? (d.group || 3) : 1 + (this.r() < 0.4 ? 1 : 0)));
    const ec = (S.eliteChance || 0) * (this.ev.elite || 1) + (this.ev.eliteAdd || 0);
    const a = this.r() * 6.28, [x, y] = this.offscreen(a);
    for (let i = 0; i < n; i++) {
      const elite = tier !== 'quick' && ec > 0 && this.r() < ec;
      const e = this.spawnFoe(id, x + (this.r() - 0.5) * 30, y + (this.r() - 0.5) * 22, { elite, lvl: this.lvl, speed: W.speed || 1 });
      if (e) e.wv = tag;
      this.waveQ--;
    }
  }
  pickTier(only) {
    const tiers = only || this.def.tiers || ['normal'];
    const w = (t) => TIERS[t].spawn / (t === 'quick' ? (FOES[this.area.quick].group || 3) / (this.ev.quick || 1) : 1);
    let tot = 0; for (const t of tiers) tot += w(t);
    let x = this.r() * tot;
    for (const t of tiers) { x -= w(t); if (x < 0) return t; }
    return tiers[0];
  }
  /** A point just off-screen at angle `ang` from the player. */
  offscreen(ang) {
    const p = this.p; let x = p.x, y = p.y;
    for (let tries = 0; tries < 6; tries++) {
      const dist = Math.hypot(this.w, this.h) / 2 + 14 + this.r() * 30;
      x = Math.max(12, Math.min(this.W - 12, p.x + Math.cos(ang) * dist));
      y = Math.max(20, Math.min(this.H - 8, p.y + Math.sin(ang) * dist));
      const sx = x - this.cam.x, sy = y - this.cam.y;
      if (sx < -6 || sy < -6 || sx > this.w + 6 || sy > this.h + 6) break;
      ang += 1.3;
    }
    return [x, y];
  }
  hasType(t) { for (let i = 0; i < this.enemies.n; i++) if (this.enemies.items[i].type === t && this.enemies.items[i].hp > 0) return true; return false; }
  spawnElite(tier) {
    const tiers = (this.def.tiers || ['normal']).filter((t) => t !== 'quick');
    const t = tier || tiers[Math.floor(this.r() * tiers.length)] || 'normal';
    const [x, y] = this.offscreen(this.r() * 6.28);
    const e = this.spawnFoe(this.area[t], x, y, { elite: true, lvl: this.lvl, speed: this.waves ? this.waves[Math.min(this.wave, 4)].speed : 1 });
    if (e) e.announced = true;
    (this.tipQ || (this.tipQ = [])).push('elite');
    this.banner = { text: 'ELITE INCOMING!', sub: 'GOLD = BIG LOOT', t: 0, dur: 1.5, small: true };
    sfx('elite');
    return e;
  }
  spawnGolden() {
    this.spawn('golden', this.r() * 6.28);
    (this.tipQ || (this.tipQ = [])).push('golden');
    this.banner = { text: 'GOLDEN BANDIT!', sub: "DON'T LET HIM ESCAPE", t: 0, dur: 1.8, small: true };
    sfx('golden');
  }

  /** Spawn just off-screen at angle `ang` from the player (or at o.x/o.y). */
  spawn(type, ang, o = {}) {
    const e = this.enemies.spawn(); if (!e) return null; e.wv = 0; resetPk(e);
    const p = this.p, d = ENEMIES[type];
    let x = o.x, y = o.y;
    if (x == null) {
      for (let tries = 0; tries < 6; tries++) {
        const dist = Math.hypot(this.w, this.h) / 2 + 14 + this.r() * 30;
        x = Math.max(12, Math.min(this.W - 12, p.x + Math.cos(ang) * dist));
        y = Math.max(20, Math.min(this.H - 8, p.y + Math.sin(ang) * dist));
        const sx = x - this.cam.x, sy = y - this.cam.y;
        if (sx < -6 || sy < -6 || sx > this.w + 6 || sy > this.h + 6) break;
        ang += 1.3;
      }
    }
    const sc = this.scale, elite = !!o.elite;
    const H = this.heat || { hp: 1, dmg: 1, speed: 1 };
    const hpMult = (this.o.firstRun ? 0.85 : 1) * sc.hp * (elite ? ELITE.hp : 1) * H.hp;
    e.type = type; e.def = d; e.ai = d.ai; e.x = x; e.y = y;
    e.hp = e.maxHp = type === 'golden' ? Math.round(foeHp('normal', this.lvl) * 1.75 * H.hp) : Math.round(d.hp * hpMult);
    e.dmg = Math.round(d.dmg * sc.dmg * (elite ? ELITE.dmg : 1) * H.dmg);
    e.speed = d.speed * (elite ? ELITE.speed : 1) * H.speed;
    e.elite = elite; e.announced = false; e.boss = false; e.stun = 0; e.alt = d.ai === 'flyer' ? d.alt : 0;
    e.flash = 0; e.kx = 0; e.ky = 0; e.ph = this.r() * 9; e.face = 1; e.spawnT = 0; e.untarget = false; e.hidden = false; e.armored = false; e.inv = 0;
    e.st = ''; e.t = 1 + this.r() * 1.5; e.wt = 0; e.tx = 0; e.ty = 0; e.life = d.life || 0; e.cd = 1.5 + this.r() * 1.5; e.k = 0; e.fan = false; e.side = this.r() < 0.5 ? 1 : -1; e.n = 0; e.ang = this.r() * 6.28;
    const set = this.esp[type];
    e.frames = elite ? set.e : set.n;
    e.shootFrames = set.s ? (elite ? set.s.e : set.s.n) : null;
    e.rad = d.radius + (elite ? 2 : 0);
    e.hy = Math.round(e.frames[0].h * 0.42);
    return e;
  }

  /** Enemy bullet. */
  shoot(x, y, a, speed, dmg, big = false) {
    const q = this.ebullets.spawn(); if (!q) return;
    q.x = x; q.y = y; q.vx = Math.cos(a) * speed; q.vy = Math.sin(a) * speed; q.life = 5; q.dmg = dmg; q.big = big;
    q.look = null; q.src = null; q.home = 0; q.knock = 0; q.poison = 0; q.r = 0; q.orbit = false; q.burst = null;
  }

  mark(x, y, life, r, kind) { const m = this.marks.spawn(); if (!m) return; m.x = x; m.y = y; m.life = m.max = life; m.r = r; m.kind = kind; }

  part(x, y, vx, vy, life, c, s = 1, g = 0) {
    const q = this.parts.spawn(); if (!q) return;
    q.x = x; q.y = y; q.vx = vx; q.vy = vy; q.life = q.max = life; q.c = c; q.s = s; q.g = g;
  }
  num(x, y, v, crit, heal = false, hurt = false, txt = null) {
    const n = this.nums.spawn(); if (!n) return;
    n.x = x; n.y = y; n.v = v; n.crit = crit; n.heal = heal; n.hurt = hurt; n.life = 0.8; n.txt = txt;
  }

  /** Debug/test helpers */
  debug() {
    const b = this.b;
    return { phase: this.phase, hp: b.hp, maxHp: this.S.maxHp, kills: b.kills, gold: b.gold, level: b.level, enemies: this.enemies.n, timeLeft: this.timeLeft, x: this.p.x, y: this.p.y,
      ammo: this.p.ammo, dashes: b.dashes, rolling: this.p.rollT > 0, shots: b.shots, boss: this.boss ? { hp: this.boss.hp, max: this.boss.maxHp, st: this.boss.st } : null, pending: this.pendingLevels, ebullets: this.ebullets.n, hazards: this.hazards.n, drops: this.drops.length, loot: b.loot.length };
  }
}

Object.assign(Stage.prototype, RENDER, FOE_METHODS, PERK_METHODS, ABILITY_METHODS, BOSSFX_METHODS);
