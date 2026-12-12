// One map stop: a bounty (FIGHT, FIGHT, SALOON, FIGHT; bounty 5 ends with elites)
// or a boss stop (FIGHT, SALOON, BOSS). Level = stop number.
// Owns the build that carries across stages, the trail interstitial, the
// level-up perk pick (full pause), the Saloon shop, Second Wind, the resume
// snapshot (saved at every stage start) and the end-of-run summary.
import { Stage, newBuild, controlsLayout, safeInsets } from './stage.js';
import { BOSSES2, stopInfo } from '../data/foes.js';
import { stagesFor, stageIcon, stopReward, stopNuggets, goldScale, stopLabel } from '../data/map.js';
import { rollChoices, computeStats, applyPerk, PERK_BY_ID } from '../data/perks.js';
import { itemName } from '../data/loot.js';
import { reviveCost } from '../data/economy.js';
import { Vista } from '../gallery/scenes.js';
import { ART } from '../data/art.js';
import * as SP from '../data/sprites.js';
import { buildSprite, drawSprite, makeCanvas, ctx2d, gradeCanvas } from '../engine/pixel.js';
import { glow, rng } from '../engine/fx.js';
import { drawText } from '../engine/font.js';
import { sfx } from '../engine/audio.js';
import { openPerkPick, openRevive, openSaloon, openSaloonHud, closeRunOverlays } from '../ui/runui.js';
import { openSaddlebag } from '../ui/gearui.js';
import { SaloonRoom } from './saloonroom.js';

const R = (cx, x, y, w, h, c) => { cx.fillStyle = c; cx.fillRect(x | 0, y | 0, w | 0, h | 0); };
const TRAIL_TIME = 2.8;
export const SNAPSHOT_VERSION = 3; // 3: map stops (stop + replay)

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
      this.seed = snap.seed; this.revives = snap.revives || 0; this.firstRun = !!snap.firstRun; this.resumed = true;
      this.stats = { ...snap.stats };
      this.deadmansUsed = !!snap.deadmansUsed;
      if (!this.build.gear) this.build.gear = structuredClone(o.gear || newBuild().gear); // v1 snapshots
      if (!this.build.loot) this.build.loot = [];
      if (o.meta) this.build.meta = o.meta.map((l) => ({ ...l })); // upgrades bought while the run was saved count
      if (!this.build.meta) this.build.meta = [];
      if (!this.build.nuggets) this.build.nuggets = 0;
    } else {
      this.B = Math.max(1, Math.min(36, o.bounty || 1)); this.replay = !!o.replay; this.index = 0; this.build = newBuild(o.gear, o.meta);
      this.build.event = o.event ? { ...o.event } : null;
      this.deadmansUsed = false;
      this.seed = o.seed ?? ((Date.now() ^ (Math.random() * 1e9)) & 0x7fffffff);
      this.revives = 0; this.firstRun = !!o.firstRun; this.resumed = false;
      this.stats = { stagesCleared: 0 };
    }
    this.r = rng(this.seed + this.index * 7919);
    if (!snap && o.headStart) { // Legend: Head Start perks (at least Uncommon)
      const S0 = computeStats([], this.build.gear, this.build.meta);
      for (let i = 0; i < o.headStart; i++) {
        const c = rollChoices(this.r, this.build.perks, S0.luck, 1)[0];
        if (c) applyPerk(this.build, { id: c.id, rarity: Math.max(1, c.rarity) });
      }
    }
    this.info = stopInfo(this.B);
    this.stages = stagesFor(this.B);
    this.scale = { gold: goldScale(this.B), mostWanted: false };
    this.biome = this.info.area.ground;
    this.bossId = this.info.area.boss;
    this.w = 426; this.h = 197; this.safe = safeInsets({ l: 0, r: 0, t: 0, b: 0 });
    this._layout = controlsLayout(this.w, this.h, this.safe, this.settings);
    this._input = null;
    this.stage = null; this.mode = 'trail'; this.t = 0; this.ended = false;
    this.overlay = null; this.revive = null;
    this.icons = {
      fight: buildSprite(SP.PROPS.skull, ART, { key: 'p-skull' }),
      elite: buildSprite(SP.PROPS.skull, ART, { key: 'p-skull-gold', outline: '#ffd23a' }),
      saloon: buildSprite(SP.MUG, ART, { key: 'mug' }),
      boss: buildSprite(SP.BOSS_SKULL, ART, { key: 'boss-skull', outline: '#ff3b30' }),
      keep: buildSprite(SP.BARKEEP.idle[0], ART, { key: 'barkeep0', mats: SP.BARKEEP_MATS }),
      keep2: buildSprite(SP.BARKEEP.idle[1], ART, { key: 'barkeep1', mats: SP.BARKEEP_MATS }),
    };
    this.enterTrail();
  }

  /* ---------- plumbing main.js uses ---------- */
  get input() { return this._input; }
  set input(v) { this._input = v; if (this.stage) this.stage.input = v; }
  get layout() { return this.stage ? this.stage.layout : this._layout; }
  get run() { return this.stage; }
  /** Whether the pause menu may open right now (not over a DOM overlay or the death screen). */
  get canPause() { return !this.ended && !this.overlay && (this.mode === 'trail' || this.mode === 'saloon' || (this.mode === 'stage' && this.stage && this.stage.phase !== 'dead')); }
  resize(w, h, safe) {
    this.w = w; this.h = h; this.safe = safeInsets(safe); this.rawSafe = safe;
    this._layout = controlsLayout(w, h, this.safe, this.settings);
    if (this.stage) this.stage.resize(w, h, safe);
  }
  music(name) { this.hooks.music && this.hooks.music(name); }

  snapshot() {
    return { v: SNAPSHOT_VERSION, B: this.B, replay: this.replay, index: this.index, build: structuredClone(this.build), seed: this.seed, revives: this.revives, firstRun: this.firstRun, stats: { ...this.stats }, deadmansUsed: this.deadmansUsed, savedAt: Date.now() };
  }

  /* ---------- flow ---------- */
  enterTrail() {
    this.mode = 'trail'; this.t = 0; this.stage = null; this.room = null; this.hud = null;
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
    if (def.kind === 'saloon') return this.enterSaloon();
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
      bounty: this.B, lvl: this.B, area: this.info.area, index: this.index, stages: this.stages.length, def, build: this.build, settings: this.settings,
      firstRun: this.firstRun && this.B === 1, seed: (this.seed + this.index * 131) & 0x7fffffff, biome: this.biome, boss: this.bossId, lootBoost: !!this.o.lootBoost,
    });
    this.stage.input = this.input;
    this.stage.resize(this.w, this.h, this.rawSafe || this.safe);
    if (this.input) { this.input.release(); this.input.clearEdges(); this.input.enabled = true; }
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
    if (this.mode === 'saloon') { if (this.room) this.room.update(dt); return; }
    if (this.mode === 'loading') return;
    const st = this.stage;
    if (this.revive) { this.revive.tick(dt); return; }
    if (this.overlay) return; // full pause (perk pick, tip)
    st.update(dt);
    if (st.tipQ && st.tipQ.length && this.tip(st.tipQ.shift())) return;
    if (st.pickReady) return this.tip('levelup') || this.openPick();
    if (st.deadReady && !this.revive) return this.onDeath();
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

  openPick() {
    const st = this.stage, b = this.build;
    if (this.input) { this.input.enabled = false; this.input.release(); }
    const choices = rollChoices(this.r, b.perks, st.S.luck, 3);
    if (!choices.length) { st.pendingLevels = 0; return; }
    this.overlay = openPerkPick({
      level: b.level - st.pendingLevels + 1, choices, perks: b.perks, pending: st.pendingLevels,
      onPick: (c) => {
        st.takePerk(c);
        st.pendingLevels--;
        this.overlay = null;
        if (this.input) { this.input.release(); this.input.clearEdges(); this.input.enabled = true; }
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
    if (this.input) { this.input.enabled = false; this.input.release(); }
    const cost = reviveCost(this.revives), have = this.hooks.nuggets ? this.hooks.nuggets() : 0;
    this.revive = openRevive({
      lines: this.nearMiss(), cost, have,
      onRevive: () => {
        if (!this.hooks.spendNuggets || !this.hooks.spendNuggets(cost)) { this.revive = null; this.finish('dead'); return; }
        this.revive = null; this.revives++;
        this.stage.revive();
        if (this.input) { this.input.release(); this.input.clearEdges(); this.input.enabled = true; }
      },
      onGiveUp: () => { this.revive = null; this.finish('dead'); },
    });
  }

  /** "So close" lines for the revive prompt and the results screen. */
  nearMiss() {
    const out = [], st = this.stage, b = this.build;
    if (st && st.isBoss && st.boss) {
      const pct = Math.max(1, Math.ceil(st.boss.hp / st.boss.maxHp * 100));
      out.push(`${st.boss.def.name} HAD ${pct}% HP LEFT!`);
    } else if (st && !st.isBoss && st.timeLeft > 0) {
      const left = Math.ceil(st.timeLeft);
      out.push(left <= 10 ? `ONLY ${left}S FROM CLEARING THE STAGE!` : `${left}S LEFT ON THE CLOCK`);
    }
    const kills = Math.ceil((b.xpNext - b.xp) / 1.5);
    if (kills <= 4) out.push(`${kills} KILL${kills === 1 ? '' : 'S'} FROM A LEVEL UP!`);
    const left = this.stages.length - this.index;
    if (this.index >= 2 && left <= 2 && out.length < 2) out.push(`${left} STAGE${left === 1 ? '' : 'S'} FROM THE BOUNTY!`);
    return out;
  }

  /* ---------- saloon ---------- */
  enterSaloon() {
    this.mode = 'saloon'; this.t = 0;
    this.music('saloon');
    const shop = this.shop = new Shop(this);
    this.overlay = null;
    this.room = new SaloonRoom(this, { open: (id) => this.openStation(id), price: () => shop.state().goods[2].price });
    this.hud = openSaloonHud(shop, { onBag: () => this.openStation('bag') });
    if (this.input) { this.input.release(); this.input.clearEdges(); this.input.enabled = true; }
    sfx('click');
    this.tip('saloon');
  }
  /** Walked up to a station: its menu pops up (movement stops until it closes). */
  openStation(id) {
    if (this.mode !== 'saloon' || this.overlay || this.ended) return;
    if (this.input) { this.input.enabled = false; this.input.release(); }
    const done = () => {
      this.overlay = null;
      if (this.room) this.room.dress();
      if (this.hud) this.hud.render();
      if (this.input && !this.ended) { this.input.release(); this.input.clearEdges(); this.input.enabled = true; }
    };
    sfx('click');
    if (id === 'bag') this.overlay = openSaddlebag(this.shop, done);
    else this.overlay = openSaloon(this.shop, { station: id, onClose: done, onChange: () => this.hud && this.hud.render() });
  }
  leaveSaloon() {
    closeRunOverlays();
    this.overlay = null; this.room = null; this.hud = null; this.shop = null;
    this.nextStage();
  }

  /* ---------- end ---------- */
  quit() { if (!this.ended) this.finish('quit'); }

  finish(outcome) {
    if (this.ended) return;
    this.ended = true;
    this.offTap();
    closeRunOverlays();
    this.overlay = null; this.revive = null;
    if (this.input) { this.input.enabled = false; this.input.release(); }
    this.hooks.saveSnapshot(null);
    if (this.stage) this.stage.collectAllDrops(); // loot already found is kept, even on death
    const b = this.build, st = this.stage, win = outcome === 'win';
    const bankRate = win ? 1 : 0.5;
    const first = win && !this.replay; // the stop's reward pays once; replays are for loot
    const reward = first ? stopReward(this.B) : 0;
    const S = computeStats(b.perks, b.gear, b.meta);
    const bossNug = first ? stopNuggets(this.B) : 0;
    const sum = {
      outcome, bounty: this.B, stop: this.B, replay: this.replay, isBossStop: this.info.boss, area: this.info.area.id, areaName: this.info.area.name, mostWanted: false,
      biome: this.biome, bossId: this.info.boss ? this.bossId : null, bossName: this.info.boss ? BOSSES2[this.bossId].name : null,
      stage: win ? this.stages.length : this.index + 1, stages: this.stages.length, stagesCleared: this.stats.stagesCleared,
      kills: b.kills, gold: b.gold, bankRate, reward, goldBanked: Math.floor(b.gold * bankRate) + reward,
      level: b.level, xp: b.xp, xpNext: b.xpNext, time: b.time, hp: Math.max(0, Math.round(b.hp)), maxHp: S.maxHp,
      killsBy: { ...(b.killsBy || {}) }, shots: b.shots, dashes: b.dashes, levelUps: b.levelUps, dmg: Math.round(b.dmg), elites: b.elites, goldens: b.goldens,
      perks: b.perks.length, revives: this.revives, bossTime: win ? b.bossTime : 0,
      near: outcome === 'win' ? [] : this.nearMiss(),
      bossHpLeft: st && st.isBoss && st.boss ? st.boss.hp / st.boss.maxHp : null,
      loot: b.loot.slice(), gear: b.gear,
      nuggets: (b.nuggets || 0) + bossNug, bossNuggets: bossNug,
    };
    this.hooks.onEnd(sum);
  }

  debug() {
    const d = this.stage ? this.stage.debug() : {};
    return { ...d, mode: this.mode, bounty: this.B, index: this.index, overlay: !!this.overlay, revive: !!this.revive, revives: this.revives, gold: this.build.gold, level: this.build.level, hp: this.build.hp, perks: this.build.perks.length, loot: this.build.loot.length };
  }

  /* ---------- drawing ---------- */
  draw(cx, fps = 0) {
    if (this.mode === 'stage' && this.stage) return this.stage.draw(cx, fps);
    if (this.mode === 'saloon' && this.room) return this.room.draw(cx);
    if (this.mode === 'saloon') return this.drawSaloon(cx);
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
    // the trail: one node per stage
    const n = this.stages.length, x0 = Math.max(this.safe.l + 40, W / 2 - 150), x1 = Math.min(W - this.safe.r - 40, W / 2 + 150);
    const y = Math.round(H * 0.5);
    const nx = (i) => Math.round(x0 + (x1 - x0) * i / (n - 1));
    for (let i = 0; i < n - 1; i++) for (let x = nx(i) + 10; x < nx(i + 1) - 10; x += 4) R(cx, x, y, 2, 1, i < this.index ? C('#ffd23a') : C('#8a7a6a'));
    for (let i = 0; i < n; i++) {
      const kind = stageIcon(this.stages[i]), spr = this.icons[kind], x = nx(i);
      const cur = i === this.index, done = i < this.index;
      R(cx, x - 9, y - 9, 18, 18, ink);
      R(cx, x - 8, y - 8, 16, 16, cur ? C('#6a4a3a') : done ? C('#3a2a2a') : C('#2a2020'));
      if (cur && ((t * 4) | 0) % 2) { R(cx, x - 10, y - 10, 20, 1, C('#ffd23a')); R(cx, x - 10, y + 9, 20, 1, C('#ffd23a')); R(cx, x - 10, y - 10, 1, 20, C('#ffd23a')); R(cx, x + 9, y - 10, 1, 20, C('#ffd23a')); }
      cx.globalAlpha = fade * (done ? 0.45 : 1);
      drawSprite(cx, spr, x, y, { anchor: 'c' });
      cx.globalAlpha = fade;
      if (done) { R(cx, x - 3, y + 1, 2, 2, C('#9fe36a')); R(cx, x - 1, y + 3, 2, 2, C('#9fe36a')); R(cx, x + 1, y + 1, 2, 2, C('#9fe36a')); R(cx, x + 3, y - 1, 2, 2, C('#9fe36a')); }
      drawText(cx, String(i + 1), x, y + 13, { align: 'c', font: 'small', color: cur ? C('#fff6e0') : C('#8a7a6a'), outline: ink });
    }
    // rider walks from the last node to this one
    const k = Math.min(1, t / 1.1), from = this.index === 0 ? nx(0) - 30 : nx(this.index - 1);
    const rx = Math.round(from + (nx(this.index) - from) * (1 - (1 - k) * (1 - k)));
    drawSprite(cx, this.icons.cow[k < 1 ? Math.floor(t * 9) % 4 : 0], rx, y - 11);
    // what's next
    const def = this.stages[this.index];
    const what = def.kind === 'boss' ? `BOSS · WANTED: ${BOSSES2[this.bossId].name}` : def.kind === 'saloon' ? 'THE SALOON · SPEND YOUR GOLD' : `${def.label} · SURVIVE 0:${String(def.time).padStart(2, '0')}`;
    drawText(cx, `STAGE ${this.index + 1}`, W / 2, y + 26, { align: 'c', color: C('#fff6e0'), outline: ink });
    drawText(cx, what, W / 2, y + 37, { align: 'c', font: 'small', color: def.kind === 'boss' ? C('#ff3b30') : C('#c8b8a0'), outline: ink });
    if (def.kind === 'boss' && !this.replay) drawText(cx, `REWARD $${stopReward(this.B)}`, W / 2, y + 46, { align: 'c', font: 'small', color: C('#ffd23a'), outline: ink });
    if (this.resumed && this.t < 2.4 && this.index === (this.o.snapshot && this.o.snapshot.index)) drawText(cx, 'RUN RESUMED · STAGE RESTARTS', W / 2, H - this.safe.b - 30, { align: 'c', font: 'small', color: C('#9fe36a'), outline: ink });
    if (t > 0.8 && ((t * 3) | 0) % 2) drawText(cx, 'TAP TO RIDE', W / 2, H - this.safe.b - 16, { align: 'c', font: 'small', color: C('#fff6e0'), outline: ink });
    cx.globalAlpha = 1;
  }

  drawSaloon(cx) {
    const W = this.w, H = this.h;
    if (!this.salBg || this.salBg.width !== W || this.salBg.height !== H) this.salBg = paintSaloon(W, H);
    cx.drawImage(this.salBg, 0, 0);
    const t = this.t, bx = Math.round(W * 0.14), by = Math.round(H * 0.66);
    drawSprite(cx, Math.floor(t * 2) % 2 ? this.icons.keep2 : this.icons.keep, bx, by);
    for (const lx of [W * 0.25, W * 0.75]) glow(cx, ART, lx, H * 0.16 + 6, 22, '#ffb347', 0.7 + Math.sin(t * 7 + lx) * 0.1);
  }
}

/* ------------------------------------------------------------------ */
/* Saloon shop                                                          */
/* ------------------------------------------------------------------ */
const PERK_PRICE = [40, 55, 75, 100, 140, 200];
export class Shop {
  constructor(bounty) {
    this.b = bounty; this.build = bounty.build; this.r = bounty.r;
    const k = bounty.scale.gold;
    this.k = k;
    this.price = { heal: Math.round(20 * k), full: Math.round(50 * k), bag: Math.round(45 * k), reroll: Math.round(15 * k) };
    this.rerolls = 0; this.bags = 0; this.sold = { heal: false, full: false };
    this.msg = '';
    this.rollPerks();
  }
  get S() { return computeStats(this.build.perks, this.build.gear, this.build.meta); }
  rollPerks() {
    this.perks = rollChoices(this.r, this.build.perks, this.S.luck, 3).map((c) => ({ ...c, price: Math.round(PERK_PRICE[c.rarity] * this.k), sold: false }));
  }
  state() {
    const b = this.build, S = this.S, gold = b.gold, full = b.hp >= S.maxHp;
    const bagPrice = Math.round(this.price.bag * Math.pow(1.5, this.bags));
    return {
      gold, hp: Math.ceil(b.hp), maxHp: S.maxHp, owned: b.perks, msg: this.msg, gear: b.gear, loot: b.loot,
      rerollPrice: this.price.reroll * Math.pow(2, this.rerolls),
      perks: this.perks.map((p) => ({ ...p, afford: p.price <= gold })),
      goods: [
        { id: 'heal', label: 'HEAL 30%', price: this.price.heal, sold: this.sold.heal, disabled: this.sold.heal || full || this.price.heal > gold },
        { id: 'full', label: 'FULL HEAL', price: this.price.full, sold: this.sold.full, disabled: this.sold.full || full || this.price.full > gold },
        { id: 'bag', label: 'MYSTERY BAG', price: bagPrice, disabled: bagPrice > gold },
      ],
    };
  }
  /** Saddlebag at the Saloon: swap a found item in. The old piece goes back in the bag. */
  equip(i) {
    const b = this.build, it = b.loot[i];
    if (!it) return { ok: false };
    const before = this.S.maxHp, old = b.gear[it.slot];
    b.gear[it.slot] = it;
    b.loot.splice(i, 1);
    if (old) b.loot.push(old);
    const after = this.S.maxHp;
    if (after > before) b.hp += after - before;
    b.hp = Math.min(b.hp, after);
    this.msg = `${itemName(it)} EQUIPPED. LOOKIN' SHARP.`;
    return { ok: true, sfx: 'equip' };
  }
  pay(n) { if (this.build.gold < n) { this.msg = "YOU CAN'T AFFORD THAT, PARTNER."; return false; } this.build.gold -= n; return true; }
  buy(what, i) {
    const b = this.build, S = this.S;
    if (what === 'heal' || what === 'full') {
      if (this.sold[what] || b.hp >= S.maxHp) return { ok: false };
      if (!this.pay(this.price[what])) return { ok: false };
      const before = b.hp;
      b.hp = what === 'full' ? S.maxHp : Math.min(S.maxHp, b.hp + Math.round(S.maxHp * 0.3));
      this.sold[what] = true; this.msg = `+${Math.round(b.hp - before)} HP. THAT'S THE GOOD STUFF.`;
      return { ok: true, sfx: 'buy' };
    }
    if (what === 'perk') {
      const p = this.perks[i];
      if (!p || p.sold) return { ok: false };
      if (!this.pay(p.price)) return { ok: false };
      applyPerk(b, p); p.sold = true;
      this.msg = `${PERK_BY_ID[p.id].name}. FINE CHOICE.`;
      return { ok: true, sfx: 'pick' };
    }
    if (what === 'reroll') {
      const price = this.price.reroll * Math.pow(2, this.rerolls);
      if (!this.pay(price)) return { ok: false };
      this.rerolls++; this.rollPerks(); this.msg = 'FRESH STOCK, STRAIGHT OFF THE WAGON.';
      return { ok: true, sfx: 'spin' };
    }
    if (what === 'bag') {
      const price = Math.round(this.price.bag * Math.pow(1.5, this.bags));
      if (!this.pay(price)) return { ok: false };
      this.bags++;
      return this.openBag(price);
    }
    return { ok: false };
  }
  /** Mystery bag: usually worth it, sometimes a dud. */
  openBag(price) {
    const b = this.build, x = this.r();
    if (x < 0.32) { const g = price * 2; b.gold += g; this.msg = `JACKPOT! $${g} IN GOLD COINS!`; return { ok: true, sfx: 'jackpot', got: 'gold' }; }
    if (x < 0.67) {
      const c = rollChoices(this.r, b.perks, this.S.luck, 1, 1)[0];
      if (c) { applyPerk(b, c); this.msg = `A ${PERK_BY_ID[c.id].name} PERK! (${['COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY', 'MYTHIC'][c.rarity]})`; return { ok: true, sfx: 'levelup', got: 'perk', perk: c }; }
    }
    if (x < 0.85) { applyPerk(b, { id: 'whiskey', rarity: 2 }); this.msg = 'A BOTTLE OF THE GOOD WHISKEY. FULL HEAL + MAX HP!'; return { ok: true, sfx: 'revive', got: 'whiskey' }; }
    b.gold += 5; this.msg = 'A RUSTY SPUR... WORTH $5. TOUGH LUCK.';
    return { ok: true, sfx: 'deny', got: 'dud' };
  }
  leave() { this.b.leaveSaloon(); }
}

/** Saloon interior backdrop (graded to the art style). */
function paintSaloon(W, H) {
  const c = makeCanvas(W, H), cx = ctx2d(c);
  const P = (x, y, w, h, col) => { cx.fillStyle = col; cx.fillRect(x | 0, y | 0, w | 0, h | 0); };
  const r = rng(42);
  // plank wall
  for (let x = 0; x < W; x += 9) { P(x, 0, 9, H, r() < 0.5 ? '#5a3520' : '#64391f'); P(x, 0, 1, H, '#3a2012'); for (let k = 0; k < 3; k++) P(x + 2 + r() * 5, r() * H * 0.6, 1, 2, '#3a2012'); }
  // wainscot + rail
  P(0, H * 0.55, W, H * 0.45, '#4a2a18'); P(0, H * 0.55, W, 2, '#8a5a30');
  // shelves with bottles
  for (const sy of [H * 0.24, H * 0.4]) {
    P(W * 0.05, sy, W * 0.9, 3, '#8a5a30'); P(W * 0.05, sy + 3, W * 0.9, 1, '#2a160c');
    for (let x = W * 0.07; x < W * 0.93; x += 7 + r() * 6) {
      const h = 7 + (r() * 6 | 0), col = ['#2f6a3a', '#7a3a1a', '#c08a2a', '#3a4a7a', '#8a2a2a', '#d8c8a8'][r() * 6 | 0];
      P(x, sy - h, 4, h, col); P(x + 1, sy - h - 3, 2, 3, col); P(x + 1, sy - h + 1, 1, h - 3, '#e8e0d0');
    }
  }
  // big mirror with frame
  P(W * 0.38, H * 0.05, W * 0.24, H * 0.13, '#c9a64a'); P(W * 0.38 + 2, H * 0.05 + 2, W * 0.24 - 4, H * 0.13 - 4, '#6a7a8a');
  // lamps
  for (const lx of [W * 0.25, W * 0.75]) { P(lx, 0, 1, H * 0.16, '#2a160c'); P(lx - 3, H * 0.16, 7, 5, '#c9a64a'); P(lx - 2, H * 0.16 + 5, 5, 3, '#ffcf6a'); }
  // bar counter
  P(0, H * 0.64, W, H * 0.06, '#7a4a28'); P(0, H * 0.64, W, 2, '#b07a40'); P(0, H * 0.70, W, H * 0.14, '#4a2a18');
  for (let x = 6; x < W; x += 22) P(x, H * 0.71, 14, H * 0.11, '#5a3520');
  P(0, H * 0.82, W, 2, '#c9a64a');
  // floor
  for (let y = H * 0.84; y < H; y += 5) { P(0, y, W, 5, r() < 0.5 ? '#6a4020' : '#5e381c'); P(0, y, W, 1, '#3a2012'); }
  gradeCanvas(c, ART);
  return c;
}

