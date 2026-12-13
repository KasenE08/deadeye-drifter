// One map stop: a bounty (one 90 s fight in 5 waves) or a boss stop (the boss alone).
// Perks, level and XP carry through an area (bounty 1 -> bounty 2 -> boss) via o.carry. Owns the build, the trail interstitial, the level-up
// perk pick (full pause), the resume snapshot (saved at the fight's start) and the
// end-of-run summary. No revives: when you drop, the bounty's over.
import { Stage, newBuild, controlsLayout, safeInsets } from './stage.js';
import { BOSSES2, stopInfo } from '../data/foes.js';
import { stagesFor, stopReward, goldScale, stopLabel, BREAK_PICK } from '../data/map.js';
import { rollChoices, computeStats, evolutionCard, normPerks } from '../data/perks.js';
import { Vista } from '../gallery/scenes.js';
import { ART } from '../data/art.js';
import * as SP from '../data/sprites.js';
import { buildSprite, drawSprite } from '../engine/pixel.js';
import { rng } from '../engine/fx.js';
import { drawText } from '../engine/font.js';
import { openPerkPick, closeRunOverlays } from '../ui/runui.js';

const R = (cx, x, y, w, h, c) => { cx.fillStyle = c; cx.fillRect(x | 0, y | 0, w | 0, h | 0); };
const TRAIL_TIME = 2.8;
export const SNAPSHOT_VERSION = 5; // 5: leveled perks, area builds

export class Bounty {
  /**
   * @param {{settings:object, firstRun?:boolean, bounty?:number, snapshot?:object, seed?:number, gear?:object, lootBoost?:boolean,
   *   hooks:{onEnd:(sum)=>void, saveSnapshot:(snap|null)=>void, music?:(name)=>void}}} o
   */
  constructor(o) {
    this.o = o;
    this.settings = o.settings;
    this.hooks = o.hooks;
    const snap = o.snapshot;
    if (snap) {
      this.B = snap.B; this.replay = !!snap.replay; this.index = snap.index; this.build = structuredClone(snap.build);
      this.seed = snap.seed; this.firstRun = !!snap.firstRun; this.resumed = true;
      this.stats = { ...snap.stats };
      this.deadmansUsed = !!snap.deadmansUsed;
      if (!this.build.gear) this.build.gear = structuredClone(o.gear || newBuild().gear); // v1 snapshots
      if (!this.build.loot) this.build.loot = [];
      if (o.meta) this.build.meta = o.meta.map((l) => ({ ...l })); // upgrades bought while the run was saved count
      if (!this.build.meta) this.build.meta = [];
      this.build.perks = normPerks(this.build.perks);
    } else {
      this.B = Math.max(1, Math.min(18, o.bounty || 1)); this.replay = !!o.replay; this.index = 0; this.build = newBuild(o.gear, o.meta);
      this.build.event = o.event ? { ...o.event } : null;
      this.deadmansUsed = false;
      this.seed = o.seed ?? ((Date.now() ^ (Math.random() * 1e9)) & 0x7fffffff);
      this.firstRun = !!o.firstRun; this.resumed = false;
      this.stats = { stagesCleared: 0 };
      const c = o.carry; // the area's build so far: perks, level, XP, picks owed; full heal
      if (c) {
        const b = this.build;
        b.perks = normPerks(c.perks); b.level = c.level || 1; b.xp = c.xp || 0; b.xpNext = c.xpNext || b.xpNext; b.owed = c.owed || 0;
        b.hp = computeStats(b.perks, b.gear, b.meta).maxHp;
      }
    }
    this.r = rng(this.seed + this.index * 7919);
    this.info = stopInfo(this.B);
    this.stages = stagesFor(this.B);
    this.scale = { gold: goldScale(this.B), mostWanted: false };
    this.biome = this.info.area.ground;
    this.bossId = this.info.area.boss;
    this.w = 426; this.h = 197; this.safe = safeInsets({ l: 0, r: 0, t: 0, b: 0 });
    this._layout = controlsLayout(this.w, this.h, this.safe, this.settings);
    this._input = null;
    this.stage = null; this.mode = 'trail'; this.t = 0; this.ended = false;
    this.overlay = null;
    this.freePicks = 0;
    this.icons = {
      fight: buildSprite(SP.PROPS.skull, ART, { key: 'p-skull' }),
      elite: buildSprite(SP.PROPS.skull, ART, { key: 'p-skull-gold', outline: '#ffd23a' }),
      boss: buildSprite(SP.BOSS_SKULL, ART, { key: 'boss-skull', outline: '#ff3b30' }),
    };
    this.enterTrail();
  }

  /* ---------- plumbing main.js uses ---------- */
  get input() { return this._input; }
  set input(v) { this._input = v; if (this.stage) this.stage.input = v; }
  get layout() { return this.stage ? this.stage.layout : this._layout; }
  get run() { return this.stage; }
  /** Whether the pause menu may open right now (not over a DOM overlay or the death screen). */
  get canPause() { return !this.ended && !this.overlay && (this.mode === 'trail' || (this.mode === 'stage' && this.stage && this.stage.phase !== 'dead')); }
  resize(w, h, safe) {
    this.w = w; this.h = h; this.safe = safeInsets(safe); this.rawSafe = safe;
    this._layout = controlsLayout(w, h, this.safe, this.settings);
    if (this.stage) this.stage.resize(w, h, safe);
  }
  music(name) { this.hooks.music && this.hooks.music(name); }

  snapshot() {
    return { v: SNAPSHOT_VERSION, B: this.B, replay: this.replay, index: this.index, build: structuredClone(this.build), seed: this.seed, firstRun: this.firstRun, stats: { ...this.stats }, deadmansUsed: this.deadmansUsed, savedAt: Date.now() };
  }

  /* ---------- flow ---------- */
  enterTrail() {
    this.mode = 'trail'; this.t = 0; this.stage = null;
    const cb = SP.gearCowboy(this.build.gear, ART.rarity); // the rider wears the current gear
    this.icons.cow = cb.frames.walk.map((f, i) => buildSprite(f, ART, { key: 'cow-' + cb.key + 'w' + i, mats: cb.mats }));
    this.hooks.saveSnapshot(this.snapshot()); // resume restarts this stage
    this.music(this.stages[this.index].kind === 'boss' ? 'boss' : this.biome);
    if (this.input) { this.input.release(); this.input.clearEdges(); }
    this.offTap();
    this.tapFn = () => { if (this.mode === 'trail' && this.t > 0.6) this.skipTrail = true; };
    window.addEventListener('pointerdown', this.tapFn);
  }
  offTap() { if (this.tapFn) window.removeEventListener('pointerdown', this.tapFn); this.tapFn = null; }

  startStage() {
    this.offTap();
    const def = this.stages[this.index];
    if (def.kind === 'boss' && this.hooks.loading && !this.bossIntro) {
      // WANTED poster loading screen, then the boss stage
      this.bossIntro = true; this.mode = 'loading';
      if (this.input) { this.input.enabled = false; this.input.release(); }
      this.hooks.loading({ kind: 'boss', bossId: this.bossId, biome: this.biome, bounty: this.B }, () => { if (!this.ended && this.mode === 'loading' && this.stages[this.index].kind === 'boss') this.startStage(); });
      return;
    }
    this.bossIntro = false;
    this.mode = 'stage';
    this.stage = new Stage({
      bounty: this.B, lvl: this.info.lvl, area: this.info.area, index: this.index, stages: this.stages.length, def, build: this.build, settings: this.settings,
      firstRun: this.firstRun && this.B === 1, seed: (this.seed + this.index * 131) & 0x7fffffff, biome: this.biome, boss: this.bossId, lootBoost: !!this.o.lootBoost,
      ability: this.o.ability || null, heat: this.o.heat || null,
    });
    this.stage.input = this.input;
    this.stage.resize(this.w, this.h, this.rawSafe || this.safe);
    if (this.input) { this.input.release(); this.input.clearEdges(); this.input.enabled = true; }
    this.freePicks = this.build.owed || 0; this.build.owed = 0; // level-ups won at the area's last stop
    this.inBreak = false; this.breakFree = 0;
  }

  nextStage() {
    this.stats.stagesCleared++;
    this.index++;
    if (this.index >= this.stages.length) return this.finish('win');
    this.enterTrail();
  }

  update(dt) {
    if (this.ended) return;
    this.t += dt;
    if (this.mode === 'trail') {
      const skip = this.input && this.input.takeDash();
      if (this.t > TRAIL_TIME || (skip && this.t > 0.6) || this.skipTrail) { this.skipTrail = false; this.startStage(); }
      return;
    }
    if (this.mode === 'loading') return;
    const st = this.stage;
    if (this.overlay) return; // full pause (perk pick, tip)
    if (this.freePicks > 0) return this.openPick(true);
    if (st.breakReady) return this.waveBreak();
    st.update(dt);
    if (st.tipQ && st.tipQ.length && this.tip(st.tipQ.shift())) return;
    if (st.pickReady) return this.tip('levelup') || this.openPick();
    if (st.deadReady) return this.onDeath();
    if (st.ended && st.outcome === 'clear') {
      if (st.isBoss) this.stats.bossTime = st.b.bossTime;
      return this.nextStage();
    }
  }

  /** First-time tip `id` as a full-pause overlay. Returns true if one opened. */
  tip(id) {
    if (!this.hooks.tip || this.overlay || this.ended) return false;
    const o = this.hooks.tip(id, () => {
      if (this.overlay !== o) return;
      this.overlay = null;
      if (this.input) { this.input.release(); this.input.clearEdges(); this.input.enabled = true; }
    });
    if (!o) return false;
    this.overlay = o;
    if (this.input) { this.input.enabled = false; this.input.release(); }
    return true;
  }

  /** Between waves: a free perk, then the level-ups saved from the wave (5s each), then the next wave. */
  waveBreak() {
    const st = this.stage;
    if (!this.inBreak) { this.inBreak = true; this.breakFree = 1; }
    if (this.breakFree > 0) return this.openPick(true, true);
    if (st.pendingLevels > 0) return this.tip('levelup') || this.openPick(false, true);
    this.inBreak = false;
    st.nextWave();
    if (this.input) { this.input.release(); this.input.clearEdges(); this.input.enabled = true; }
  }

  /** Level-up pick, or (free) a level-up owed from the area's last stop / the wave break's free perk (+ an evolution card). */
  openPick(free = false, inBreak = false) {
    const st = this.stage, b = this.build;
    if (this.input) { this.input.enabled = false; this.input.release(); }
    const choices = rollChoices(this.r, b.perks, st.S.luck, 3);
    const evo = inBreak && free ? evolutionCard(this.r, b.perks) : null; // partners held: a 4th, glowing card
    if (evo) choices.push(evo);
    if (!choices.length) { if (inBreak) { this.breakFree = 0; st.pendingLevels = 0; } else if (free) this.freePicks = 0; else st.pendingLevels = 0; return; }
    const pending = inBreak ? this.breakFree + st.pendingLevels : free ? this.freePicks : st.pendingLevels;
    this.overlay = openPerkPick({
      level: b.level - (free && !inBreak ? this.freePicks : st.pendingLevels) + 1, title: inBreak && free ? 'WAVE CLEAR!' : free ? 'LEVEL UP!' : null, choices, perks: b.perks, pending,
      timer: inBreak ? BREAK_PICK : 0,
      onPick: (c) => {
        st.takePerk(c);
        if (inBreak && free) this.breakFree--; else if (free) this.freePicks--; else st.pendingLevels--;
        this.overlay = null;
        if (this.input) { this.input.release(); this.input.clearEdges(); this.input.enabled = !inBreak; }
      },
    });
  }

  onDeath() {
    const st = this.stage;
    if (st.S.fx.deadmans && !this.deadmansUsed) { // Dead Man's Hand: cheat death once, no questions asked
      this.deadmansUsed = true;
      st.revive();
      st.banner = { text: "DEAD MAN'S HAND!", sub: 'CHEATED DEATH', t: 0, dur: 1.8, small: true };
      return;
    }
    this.finish('dead');
  }

  /** "So close" lines for the results screen. */
  nearMiss() {
    const out = [], st = this.stage, b = this.build;
    if (st && st.isBoss && st.boss) {
      const pct = Math.max(1, Math.ceil(st.boss.hp / st.boss.maxHp * 100));
      out.push(`${st.boss.def.name} HAD ${pct}% HP LEFT!`);
    } else if (st && st.waves && st.wave < st.waves.length) {
      const last = st.wave === st.waves.length - 1, left = Math.max(0, st.waveLeft);
      out.push(last ? `LAST WAVE! ONLY ${left} LEFT TO GO` : `WAVE ${st.wave + 1} OF ${st.waves.length} · ${left} LEFT TO GO`);
    }
    const kills = Math.ceil((b.xpNext - b.xp) / 1.5);
    if (kills <= 4 && out.length < 2) out.push(`${kills} KILL${kills === 1 ? '' : 'S'} FROM A LEVEL UP!`);
    return out;
  }

  /* ---------- end ---------- */
  quit() { if (!this.ended) this.finish('quit'); }

  finish(outcome) {
    if (this.ended) return;
    this.ended = true;
    this.offTap();
    closeRunOverlays();
    this.overlay = null;
    if (this.input) { this.input.enabled = false; this.input.release(); }
    this.hooks.saveSnapshot(null);
    if (this.stage) this.stage.collectAllDrops(); // loot already found is kept, even on death
    const b = this.build, st = this.stage, win = outcome === 'win';
    const bankRate = win ? 1 : 0.5;
    const first = win && !this.replay; // the stop's reward pays once; replays are for loot
    const reward = first ? stopReward(this.B) : 0;
    const S = computeStats(b.perks, b.gear, b.meta);
    const sum = {
      outcome, bounty: this.B, stop: this.B, replay: this.replay, isBossStop: this.info.boss, area: this.info.area.id, areaName: this.info.area.name, mostWanted: false,
      biome: this.biome, bossId: this.info.boss ? this.bossId : null, bossName: this.info.boss ? BOSSES2[this.bossId].name : null,
      stage: win ? this.stages.length : this.index + 1, stages: this.stages.length, stagesCleared: this.stats.stagesCleared,
      wave: st && st.waves ? Math.min(st.wave + 1, st.waves.length) : 0, waves: st && st.waves ? st.waves.length : 0, wonEarly: !!(st && st.wonEarly), level: b.level,
      kills: b.kills, gold: b.gold, bankRate, reward, goldBanked: Math.floor(b.gold * bankRate) + reward,
      level: b.level, xp: b.xp, xpNext: b.xpNext, time: b.time, hp: Math.max(0, Math.round(b.hp)), maxHp: S.maxHp,
      killsBy: { ...(b.killsBy || {}) }, shots: b.shots, dashes: b.dashes, levelUps: b.levelUps, dmg: Math.round(b.dmg), elites: b.elites, goldens: b.goldens,
      perks: b.perks.length, bossTime: win ? b.bossTime : 0,
      near: outcome === 'win' ? [] : this.nearMiss(),
      bossHpLeft: st && st.isBoss && st.boss ? st.boss.hp / st.boss.maxHp : null,
      loot: b.loot.slice(), gear: b.gear,
      carry: { perks: b.perks.map((p) => ({ ...p })), level: b.level, xp: b.xp, xpNext: b.xpNext, owed: b.owed || 0 }, // the area build after this stop
    };
    this.hooks.onEnd(sum);
  }

  debug() {
    const d = this.stage ? this.stage.debug() : {};
    const st = this.stage;
    return { ...d, mode: this.mode, bounty: this.B, index: this.index, overlay: !!this.overlay, wave: st && st.waves ? st.wave + 1 : 0, waveLeft: st ? st.waveLeft : 0, freePicks: this.freePicks, gold: this.build.gold, level: this.build.level, hp: this.build.hp, perks: this.build.perks.length, loot: this.build.loot.length };
  }

  /* ---------- drawing ---------- */
  draw(cx, fps = 0) {
    if (this.mode === 'stage' && this.stage) return this.stage.draw(cx, fps);
    this.drawTrail(cx);
  }

  drawTrail(cx) {
    const W = this.w, H = this.h, t = this.t, C = (h) => ART.gc(h), ink = ART.ink;
    if (!this.vista || this.vista.w !== W || this.vista.h !== H) this.vista = new Vista(ART, this.biome, W, H);
    this.vista.draw(cx, 3 + t * 0.6);
    cx.globalAlpha = 0.55; R(cx, 0, 0, W, H, ink); cx.globalAlpha = 1;
    const fade = Math.min(1, t / 0.25);
    cx.globalAlpha = fade;
    const top = this.safe.t + 12;
    drawText(cx, this.info.area.name, W / 2, top, { align: 'c', color: C('#ffd23a'), outline: ink, scale: 2 });
    drawText(cx, `STOP ${this.B} · ${stopLabel(this.B)}` + (this.replay ? ' · REPLAY' : ''), W / 2, top + 19, { align: 'c', font: 'small', color: this.info.boss ? C('#ff3b30') : C('#c8b8a0'), outline: ink });
    // the trail: one node per wave (the last one gold), or the boss alone
    const def = this.stages[this.index], boss = def.kind === 'boss';
    const n = boss ? 1 : def.waves.length, y = Math.round(H * 0.5);
    const x0 = Math.max(this.safe.l + 40, W / 2 - 120), x1 = Math.min(W - this.safe.r - 40, W / 2 + 120);
    const nx = (i) => (n === 1 ? Math.round(W / 2) : Math.round(x0 + (x1 - x0) * i / (n - 1)));
    for (let i = 0; i < n - 1; i++) for (let x = nx(i) + 10; x < nx(i + 1) - 10; x += 4) R(cx, x, y, 2, 1, C('#8a7a6a'));
    for (let i = 0; i < n; i++) {
      const spr = boss ? this.icons.boss : i === n - 1 ? this.icons.elite : this.icons.fight, x = nx(i), cur = i === 0;
      R(cx, x - 9, y - 9, 18, 18, ink);
      R(cx, x - 8, y - 8, 16, 16, cur ? C('#6a4a3a') : C('#2a2020'));
      if (cur && ((t * 4) | 0) % 2) { R(cx, x - 10, y - 10, 20, 1, C('#ffd23a')); R(cx, x - 10, y + 9, 20, 1, C('#ffd23a')); R(cx, x - 10, y - 10, 1, 20, C('#ffd23a')); R(cx, x + 9, y - 10, 1, 20, C('#ffd23a')); }
      drawSprite(cx, spr, x, y, { anchor: 'c' });
      if (!boss) drawText(cx, String(def.waves[i].kills), x, y + 13, { align: 'c', font: 'small', color: cur ? C('#fff6e0') : C('#8a7a6a'), outline: ink });
    }
    // rider walks up to the first node
    const k = Math.min(1, t / 1.1), from = nx(0) - 40;
    const rx = Math.round(from + (nx(0) - from) * (1 - (1 - k) * (1 - k)));
    drawSprite(cx, this.icons.cow[k < 1 ? Math.floor(t * 9) % 4 : 0], boss ? rx - 22 : rx, y - 11);
    const what = boss ? `WANTED: ${BOSSES2[this.bossId].name}` : 'ENEMIES PER WAVE ABOVE · A FREE PERK AFTER EACH WAVE';
    drawText(cx, boss ? 'BOSS FIGHT' : `CLEAR ALL ${n} WAVES`, W / 2, y + 26, { align: 'c', color: C('#fff6e0'), outline: ink });
    drawText(cx, what, W / 2, y + 37, { align: 'c', font: 'small', color: boss ? C('#ff3b30') : C('#c8b8a0'), outline: ink });
    const bp = this.build.perks.length, kept = bp ? `YOUR BUILD: ${bp} PERK${bp === 1 ? '' : 'S'} · LV ${this.build.level}` : this.info.k === 1 ? 'NEW AREA · FRESH BUILD' : null;
    if (kept) drawText(cx, kept, W / 2, y + 46, { align: 'c', font: 'small', color: C('#9fe36a'), outline: ink });
    if (!this.replay) drawText(cx, `REWARD $${stopReward(this.B)}`, W / 2, y + (kept ? 55 : 46), { align: 'c', font: 'small', color: C('#ffd23a'), outline: ink });
    if (this.resumed && this.t < 2.4 && this.index === (this.o.snapshot && this.o.snapshot.index)) drawText(cx, 'RUN RESUMED · FIGHT RESTARTS', W / 2, H - this.safe.b - 30, { align: 'c', font: 'small', color: C('#9fe36a'), outline: ink });
    if (t > 0.8 && ((t * 3) | 0) % 2) drawText(cx, 'TAP TO RIDE', W / 2, H - this.safe.b - 16, { align: 'c', font: 'small', color: C('#fff6e0'), outline: ink });
    cx.globalAlpha = 1;
  }
}
