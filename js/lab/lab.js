// Enemy lab: the real Stage engine with a still, auto-firing cowboy.
// Spawn any map enemy or boss, force attacks / abilities, jump boss phases,
// replay any map stop's wave, and swap the gun, rarity and gear level.
import { Stage, newBuild } from '../run/stage.js';
import { AREAS, FOES, BOSSES2, stopInfo, tiersAt, levelScale } from '../data/foes.js';
import { ELITE } from '../data/enemies.js';
import { makeItem, implicitOf, GUNS } from '../data/loot.js';
import { RARITY } from '../data/rarity.js';
import { avgLoadout, foeHp, bossHp } from '../data/balance.js';
import { rng } from '../engine/fx.js';
import { unlockAudio, setVolumes } from '../engine/audio.js';

const $ = (id) => document.getElementById(id);
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const ATTACK = {
  bandit: 'Pistol shot', coyote: 'Bite', dan: 'Toss stick', armadillo: 'Dirt kick', rattler: 'Venom bite', sniper: 'Rifle shot',
  phantom: 'Spectral shot', crawler: 'Claw', digger: 'Shovel swing', miner: 'Pickaxe swing', bat: 'Bite', golem: 'Rock chuck',
  moonshiner: 'Bottle throw', skeeter: 'Sting', gator: 'Snap', skeleton: 'Bone bullet', hellhound: 'Burning bite', scorpion: 'Pincer snap',
};
const RCOL = ['#c8c0b4', '#8fdc6a', '#5fb4ff', '#b98cff', '#ffb347', '#ff5a4a'];
const SHORT = ['Desert', 'Canyon', 'Creek', 'Mine', 'Bayou', 'Badlands'];
const cap = (s) => s.charAt(0) + s.slice(1).toLowerCase();
const VIEWS = { phone: [426, 197], wide: [520, 262] };

const L = {
  area: 0, elvl: 1, glvl: 1, link: true, gun: 'revolver', rarity: 0, elite: false,
  god: true, bars: true, sound: false, wide: true, speed: 1, paused: false, hold: false, frozen: false,
  walk: false, avg: true, hits: {}, bossT0: 0, bossLog: [], wave: null, s: null, taken: {}, kills: {}, dealt: [], dealtAll: 0, t: 0,
};

/* ---------------- walk in circles (fake stick input) ---------------- */
const walkIn = {
  joy: { active: false }, lastKeyboard: 0, takeDash: () => false, release() {}, clearEdges() {},
  axis() {
    const s = L.s, dx = s.p.x - s.W / 2, dy = s.p.y - s.H / 2, r = Math.hypot(dx, dy) || 1;
    const rad = Math.max(-1, Math.min(1, (70 - r) / 25));
    const x = -dy / r + dx / r * rad, y = dx / r + dy / r * rad, l = Math.hypot(x, y) || 1;
    return { x: x / l * 0.8, y: y / l * 0.8 };
  },
};

/* ---------------- gear ---------------- */
function gearSet() {
  const r = rng(1234 + L.rarity * 97 + L.glvl * 13), rar = L.gun === 'gatling' ? Math.max(3, L.rarity) : L.rarity;
  const g = { gun: makeItem(r, { ilvl: L.glvl, rarity: rar, slot: 'gun', base: L.gun, unique: false }) };
  for (const slot of ['hat', 'duster', 'boots', 'charm']) g[slot] = makeItem(r, { ilvl: L.glvl, rarity: L.rarity, slot, unique: false });
  return g;
}
function applyGear() {
  const s = L.s; if (!s) return;
  const boss = !!(s.boss && s.boss.hp > 0);
  if (L.avg) { const lo = avgLoadout(L.elvl, { boss, gun: L.gun }); s.b.gear = lo.gear; s.b.meta = lo.meta; s.b.perks = lo.perks; L.lo = lo; }
  else { s.b.gear = gearSet(); s.b.meta = []; s.b.perks = []; }
  s.refreshGear(); s.b.hp = s.S.maxHp;
  const gun = s.b.gear.gun, T = GUNS[gun.base], dmg = implicitOf(gun)[0].v;
  const per = T.pellets ? `${dmg} × ${T.pellets} pellets` : `${dmg}`;
  let note = `${cap(RARITY[gun.rarity])} ${T.name.toLowerCase()}, level ${gun.ilvl}: ${per} damage a shot, one every ${T.interval}s. Full kit gives ${s.S.maxHp} HP.`;
  if (L.avg) {
    const lo = L.lo, rs = lo.rarities.map((r) => cap(RARITY[r])).join(', ');
    note = `Average player at stop ${L.elvl}${boss ? ' (boss)' : ''}: gear ${rs} at level ${lo.ilvl}; upgrades ${lo.up[0]} damage, ${lo.up[1]} fire rate, ${lo.up[2]} crit; ${lo.perks.length} perks. ` + note;
  } else if (L.gun === 'gatling' && L.rarity < 3) note += ' Gatlings start at Epic.';
  $('gunnote').textContent = note;
  document.querySelectorAll('#rar button, #glvl').forEach((b) => { b.disabled = L.avg; });
}

/* ---------------- stage ---------------- */
function makeStage() {
  const area = AREAS[L.area], [w, h] = L.wide ? VIEWS.wide : VIEWS.phone;
  const s = new Stage({
    bounty: 1, index: 0, lab: true, bars: L.bars, lvl: L.elvl, world: { w: 560, h: 380 }, biome: area.ground,
    def: { kind: 'fight', time: 99999, label: 'LAB', pool: [], alive: [0, 0], interval: [1, 1] },
    build: newBuild(), settings: { shake: 'on', damageNumbers: true, joyMode: 'float' },
    hudLabel: L.wave ? `STOP ${L.wave.stop} · ${area.name}` : `LAB · ${area.name}`,
    labTimer: () => labTimer(),
  });
  s.resize(w, h, { l: 0, r: 0, t: 0, b: 0 });
  s.phase = 'play'; s.banner = null; s.hintT = -1;
  s.cheatGod = L.god; s.noFire = L.hold; s.frozen = L.frozen;
  s.onHurt = (src, d) => { const k = src || '?'; const o = L.taken[k] || (L.taken[k] = { n: 0, d: 0 }); o.n++; o.d += d; };
  s.onDeal = (e, d) => { L.dealt.push([L.t, d]); L.dealtAll += d; e.labHits = (e.labHits || 0) + 1; };
  s.onKill = (e) => {
    L.kills[e.type] = (L.kills[e.type] || 0) + 1;
    const h = L.hits[e.type] || (L.hits[e.type] = { n: 0, sum: 0 }); h.n++; h.sum += e.labHits || 0; e.labHits = 0;
    if (e.boss) { L.bossLog.unshift([e.type, L.t - L.bossT0]); L.bossLog.length = Math.min(L.bossLog.length, 4); setTimeout(applyGear, 0); }
  };
  L.s = s;
  applyGear();
  fit();
}
function alive() { const E = L.s.enemies; let n = 0; for (let i = 0; i < E.n; i++) if (E.items[i].hp > 0 && !E.items[i].boss) n++; return n; }
function labTimer() {
  const n = alive();
  if (!L.wave || L.wave.boss) return `${n} ON THE FIELD`;
  const t = L.wave.t | 0;
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')} · ${n} ON THE FIELD`;
}
function ringPos(r0 = 150, r1 = 200) {
  const p = { x: L.s.W / 2, y: L.s.H / 2 }, a = Math.random() * Math.PI * 2, d = r0 + Math.random() * (r1 - r0);
  return [p.x + Math.cos(a) * d, p.y + Math.sin(a) * d * 0.8];
}
function spawn(id, n, elite = L.elite) {
  const s = L.s, d = FOES[id], g = d.group || 1;
  let [x, y] = ringPos();
  for (let i = 0; i < n; i++) {
    if (i % g === 0) [x, y] = ringPos();
    const e = s.spawnFoe(id, x + (Math.random() - 0.5) * 24, y + (Math.random() - 0.5) * 16, { elite, lvl: L.elvl }); if (e) e.labHits = 0;
  }
}
function spawnBoss(id) {
  const s = L.s;
  clearAll(false);
  s.spawnFoeBoss(id, { lvl: L.elvl }); L.bossT0 = L.t; applyGear();
}
function clearAll(stopWave = true) {
  const s = L.s;
  if (stopWave) { L.wave = null; drawStops(); s.o.hudLabel = `LAB · ${AREAS[L.area].name}`; }
  const E = s.enemies; for (let i = 0; i < E.n; i++) E.items[i].hp = 0;
  E.clear(); s.ebullets.clear(); s.zones.clear(); s.hazards.clear(); s.marks.clear();
  if (s.shocks) s.shocks.length = 0;
  s.stones = null; s.ring = null;
  s.boss = null; s.isBoss = false; s.dark2 = false; s.dimT = 0; s.paleT = 0; s.banner = null;
  if (s.phase !== 'play') { s.phase = 'play'; s.phaseT = 0; s.slow = 1; }
}
function force(id, what) {
  const E = L.s.enemies;
  for (let i = 0; i < E.n; i++) { const e = E.items[i]; if (e.hp > 0 && e.type === id) e[what] = true; }
}

/* ---------------- map-stop waves ---------------- */
function runStop(n) {
  if (L.wave && L.wave.stop === n) { clearAll(); return; }
  const info = stopInfo(n);
  L.elvl = n; $('elvl').value = n; $('elvlo').textContent = n;
  if (L.link) { L.glvl = n; $('glvl').value = n; $('glvlo').textContent = n; }
  const wave = { stop: n, k: info.k, boss: info.boss, t: 0, spawnT: 0.4, eliteT: 12 };
  if (info.areaIndex !== L.area) { L.area = info.areaIndex; L.wave = wave; makeStage(); drawArea(); }
  else { clearAll(); L.wave = wave; applyGear(); }
  L.s.o.hudLabel = `STOP ${n} · ${info.area.name}`;
  if (info.boss) { L.s.spawnFoeBoss(info.area.boss, { lvl: n }); L.bossT0 = L.t; }
  applyGear();
  drawStops(); drawCards();
}
function tickWave(dt) {
  const W = L.wave; if (!W || W.boss) return;
  W.t += dt;
  const k = Math.min(1, W.t / 40), cap = Math.round(7 + 7 * k), interval = 0.85 - 0.3 * k;
  W.spawnT -= dt;
  if (W.spawnT <= 0 && alive() < cap) {
    W.spawnT = interval;
    const area = AREAS[L.area], tiers = tiersAt(W.k);
    const opts = tiers.map((t) => { const id = area[t]; const g = FOES[id].group || 1; return [id, t === 'normal' ? 1 : t === 'quick' ? 2 / g : 0.5]; });
    let r = Math.random() * opts.reduce((a, o) => a + o[1], 0), id = opts[0][0];
    for (const [oid, w] of opts) { if ((r -= w) <= 0) { id = oid; break; } }
    spawn(id, FOES[id].group || 1, false);
  }
  if (W.k >= 2) { W.eliteT -= dt; if (W.eliteT <= 0) { W.eliteT = 20; const area = AREAS[L.area]; spawn(area[tiersAt(W.k)[Math.floor(Math.random() * 3)]], 1, true); } }
}

/* ---------------- panel ---------------- */
function btn(label, on, attrs = '') { return `<button ${attrs} class="${on ? 'on' : ''}">${label}</button>`; }
function drawArea() {
  $('areas').innerHTML = AREAS.map((a, i) => btn(esc(cap(a.name)), i === L.area, `data-area="${i}"`)).join('');
  drawCards();
}
function drawCards() {
  const area = AREAS[L.area], sc = levelScale(L.elvl), el = L.elite;
  $('foes').innerHTML = ['normal', 'quick', 'slow'].map((t) => {
    const id = area[t], d = FOES[id], A = d.attack, B = d.ability;
    const hp = foeHp(d.tier, L.elvl, el), k = sc.dmg * (el ? ELITE.dmg : 1);
    const ad = Math.round(A.dmg * k), bd = B.dmg ? ` <span>${Math.round(B.dmg * k)}</span>` : '';
    return `<div class="card"><div class="hd"><span class="nm">${esc(cap(d.name))}</span><span class="tier ${t}">${cap(t)}</span></div>
      <div class="st">HP <span>${hp}</span> · speed <span>${Math.round(d.speed)}</span>${d.group ? ` · packs of <span>${d.group}</span>` : ''}<br>
      Normal: <i>${ATTACK[id]}</i> <span>${ad}</span><br>Ability: <i>${esc(cap(B.name))}</i>${bd}</div>
      <div class="row">${btn('+1', 0, `data-sp="${id}" data-n="1"`)}${btn('+5', 0, `data-sp="${id}" data-n="5"`)}${btn('+20', 0, `data-sp="${id}" data-n="20"`)}
      ${btn('Attack', 0, `data-f="${id}" data-w="forceAtk"`)}${btn('Ability', 0, `data-f="${id}" data-w="forceAb"`)}</div></div>`;
  }).join('');
  const bid = area.boss, D = BOSSES2[bid], bo = L.s && L.s.boss && L.s.boss.hp > 0 ? L.s.boss : null;
  const td = Array.isArray(D.touch) ? D.touch[0] : D.touch;
  $('boss').innerHTML = `<div class="card"><div class="hd"><span class="nm">${esc(cap(D.name))}</span><span class="tier boss">Boss</span></div>
    <div class="st">${esc(cap(D.title))}<br>HP <span>${bossHp(D, L.elvl)}</span> · touch <span>${Math.round(td * sc.dmg)}</span><br>
    Normal: <i>${esc(cap(D.attack.name))}</i> <span>${Math.round(D.attack.dmg * sc.dmg)}</span><br>
    Phase 1: <i>${esc(cap(D.ability.names[0]))}</i><br>Phase 2 at 66%: <i>${esc(cap(D.ability.names[1]))}</i><br>Phase 3 at 33%: <i>${esc(cap(D.ability.names[2]))}</i></div>
    <div class="row">${btn(bo ? 'Respawn' : 'Spawn', 0, 'data-boss="1"')}${[1, 2, 3].map((p) => btn('Phase ' + p, bo && bo.phase === p, `data-ph="${p}" ${bo ? '' : 'disabled'}`)).join('')}</div>
    <div class="row" style="margin-top:6px">${btn('Attack', 0, `data-bf="forceAtk" ${bo ? '' : 'disabled'}`)}${btn('Ability', 0, `data-bf="forceAb" ${bo ? '' : 'disabled'}`)}</div></div>`;
  L.cardBoss = bo ? bo.phase : 0;
}
function drawStops() {
  let h = '<label></label>' + ['Bounty 1', '2', '3', '4', '5', 'Boss'].map((t) => `<label class="gh">${t}</label>`).join('');
  for (let a = 0; a < 6; a++) {
    h += `<label>${SHORT[a]}</label>`;
    for (let k = 1; k <= 6; k++) { const n = a * 6 + k; h += btn(n, L.wave && L.wave.stop === n, `data-stop="${n}" title="Stop ${n}${k === 6 ? ', boss' : ''}"`).replace('class="', `class="${k === 6 ? 'boss ' : ''}`); }
  }
  $('stops').innerHTML = h;
}
function drawGuns() {
  $('guns').innerHTML = Object.entries(GUNS).map(([id, g]) => btn(esc(cap(g.name)), id === L.gun, `data-gun="${id}"`)).join('');
  $('rar').innerHTML = RARITY.map((n, i) => btn(cap(n), i === L.rarity, `data-rar="${i}" style="${i === L.rarity ? '' : `color:${RCOL[i]}`}"`)).join('');
}
function drawSpeeds() { $('speeds').innerHTML = [0.25, 0.5, 1, 2, 4].map((v) => btn(v + '×', v === L.speed, `data-speed="${v}"`)).join(''); }
function toggle(id, key, after) { $(id).addEventListener('click', () => { L[key] = !L[key]; $(id).classList.toggle('on', L[key]); if (after) after(); }); }

function drawLog() {
  const names = (k) => { const [id, ...rest] = String(k).split(' '), o = FOES[id] || BOSSES2[id]; return esc((o ? cap(o.name) : id) + (rest.length ? ' · ' + rest.join(' ') : '')); };
  const taken = Object.entries(L.taken).sort((a, b) => b[1].d - a[1].d).slice(0, 5);
  const hits = Object.entries(L.hits).filter(([k]) => !BOSSES2[k]).sort((a, b) => b[1].n - a[1].n).slice(0, 4);
  const bo = L.s.boss && L.s.boss.hp > 0 ? L.s.boss : null, clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  L.dealt = L.dealt.filter((x) => L.t - x[0] < 5);
  const dps = Math.round(L.dealt.reduce((a, x) => a + x[1], 0) / 5);
  const s = L.s, row = (a, b) => `<div class="row"><span>${a}</span><b>${b}</b></div>`;
  $('log').innerHTML =
    `<div>${row('Your DPS, last 5s', dps)}${row('Damage dealt', Math.round(L.dealtAll))}${row('Your HP', `${Math.ceil(s.b.hp)}/${s.S.maxHp}`)}</div>` +
    `<div>${taken.length ? taken.map(([k, o]) => row(names(k), `${o.d} · ${o.n}×`)).join('') : row('Damage taken', 0)}</div>` +
    `<div>${hits.length ? hits.map(([k, o]) => row(names(k) + ' hits to kill', (o.sum / o.n).toFixed(1))).join('') : row('Hits to kill', '-')}</div>` +
    `<div>${bo ? row(names(bo.type) + ' fight', clock(L.t - L.bossT0)) : ''}${L.bossLog.map(([k, t]) => row(names(k) + ' killed in', clock(t))).join('') || (bo ? '' : row('Boss fight time', '-'))}</div>`;
}

/* ---------------- canvas ---------------- */
const cv = $('cv'), cx = cv.getContext('2d');
function fit() {
  const s = L.s; if (!s) return;
  cv.width = s.w; cv.height = s.h; cx.imageSmoothingEnabled = false;
  const box = $('wrap').getBoundingClientRect();
  const k = Math.min(box.width / s.w, box.height / s.h), sc = k >= 3 ? Math.floor(k) : k;
  cv.style.width = Math.floor(s.w * sc) + 'px'; cv.style.height = Math.floor(s.h * sc) + 'px';
}
const ro = new ResizeObserver(fit); ro.observe($('wrap'));

let last = 0, logT = 0;
function frame(now) {
  const dt = Math.min(0.05, last ? (now - last) / 1000 : 0); last = now;
  const s = L.s;
  if (!L.paused && s) {
    let left = dt * L.speed;
    while (left > 1e-4) {
      const st = Math.min(1 / 30, left); left -= st; L.t += st;
      s.cheatGod = L.god; s.noFire = L.hold; s.frozen = L.frozen; s.o.bars = L.bars;
      s.input = L.walk ? walkIn : null;
      if (!L.walk) { s.p.x = s.W / 2; s.p.y = s.H / 2; s.p.vx = 0; s.p.vy = 0; }
      tickWave(st);
      s.ended = false;
      s.update(st);
      if (!L.walk) { s.p.x = s.W / 2; s.p.y = s.H / 2; }
      if (s.phase === 'clear' && s.phaseT > 2.5) { s.phase = 'play'; s.phaseT = 0; s.boss = null; s.isBoss = false; s.banner = null; s.slow = 1; if (L.wave && L.wave.boss) { L.wave = null; drawStops(); } }
      if (s.phase === 'dead' && s.phaseT > 1.5) { s.b.hp = s.S.maxHp; s.phase = 'play'; s.phaseT = 0; s.slow = 1; s.deadReady = false; s.p.inv = 1.5; s.banner = { text: 'BACK UP', sub: '', t: 0, dur: 1, small: true }; }
      s.pendingLevels = 0;
    }
  }
  if (s) {
    s.draw(cx);
    const bp = s.boss && s.boss.hp > 0 ? s.boss.phase : 0;
    if (bp !== L.cardBoss) drawCards();
    if ((logT -= dt) <= 0) { logT = 0.3; drawLog(); }
  }
  requestAnimationFrame(frame);
}

/* ---------------- events ---------------- */
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('button'); if (!b || b.disabled) return;
  const d = b.dataset, s = L.s;
  if (d.area != null) { const a = +d.area; if (a !== L.area) { L.area = a; L.wave = null; makeStage(); drawArea(); drawStops(); } }
  else if (d.sp) spawn(d.sp, +d.n);
  else if (d.f) force(d.f, d.w);
  else if (d.boss) { if (L.wave && L.wave.boss) { L.wave = null; drawStops(); } spawnBoss(AREAS[L.area].boss); drawCards(); }
  else if (d.ph && s.boss) { s.setBossPhase(s.boss, +d.ph); drawCards(); }
  else if (d.bf && s.boss) s.boss[d.bf] = true;
  else if (d.stop) runStop(+d.stop);
  else if (d.gun) { L.gun = d.gun; drawGuns(); applyGear(); }
  else if (d.rar != null) { L.rarity = +d.rar; drawGuns(); applyGear(); }
  else if (d.speed) { L.speed = +d.speed; drawSpeeds(); }
});
toggle('elite', 'elite', drawCards);
toggle('god', 'god');
toggle('bars', 'bars');
toggle('hold', 'hold');
toggle('walk', 'walk');
toggle('freeze', 'frozen');
toggle('pause', 'paused');
toggle('link', 'link');
toggle('wide', 'wide', () => { const [w, h] = L.wide ? VIEWS.wide : VIEWS.phone; L.s.resize(w, h, { l: 0, r: 0, t: 0, b: 0 }); fit(); });
toggle('sound', 'sound', () => { if (L.sound) unlockAudio(); setVolumes({ sfx: L.sound ? 0.8 : 0 }); });
$('clear').addEventListener('click', () => { clearAll(); L.taken = {}; L.kills = {}; L.hits = {}; L.bossLog = []; L.dealt = []; L.dealtAll = 0; applyGear(); drawCards(); });
toggle('avg', 'avg', () => { applyGear(); });
$('elvl').addEventListener('input', (e) => { L.elvl = +e.target.value; $('elvlo').textContent = L.elvl; L.s.lvl = L.elvl; if (L.avg) applyGear(); if (L.link) { L.glvl = L.elvl; $('glvl').value = L.glvl; $('glvlo').textContent = L.glvl; applyGear(); } drawCards(); });
$('glvl').addEventListener('input', (e) => { L.glvl = +e.target.value; $('glvlo').textContent = L.glvl; applyGear(); });

setVolumes({ sfx: 0 });
window.LAB = L; // for automated checks
document.fonts.ready.then(() => {
  makeStage(); drawArea(); drawStops(); drawGuns(); drawSpeeds(); applyGear();
  requestAnimationFrame(frame);
});
