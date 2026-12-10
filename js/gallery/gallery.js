// Art gallery page: 10 art directions, each with gameplay mock, 4 parallax
// settings, animated cast, rarity loot frames, UI panel and app icon.
import { STYLES, RARITY_NAMES } from '../data/styles.js';
import { Vista, SETTINGS, SETTING_NAMES } from './scenes.js';
import { ArenaMock } from './arena.js';
import { drawUISample, renderIcon, drawRarityFrame, iconSprite } from './uikit.js';
import { makeCanvas, ctx2d, buildSprite, drawSprite, silhouette } from '../engine/pixel.js';
import { drawText } from '../engine/font.js';
import { bloomOf, post } from '../engine/fx.js';
import * as SP from '../data/sprites.js';
import { el } from '../ui/dom.js';
import { initUpdates } from '../update.js';
import { APP_VERSION } from '../version.js';
import { ART_STYLE_ID } from '../data/art.js';

const views = []; // {canvas, ctx, visible, draw(t, dt)}

function view(w, h, draw, cls = '') {
  const c = makeCanvas(w, h);
  c.className = 'pix ' + cls;
  const v = { c, cx: ctx2d(c), visible: false, draw };
  views.push(v);
  return v;
}

function castView(st) {
  const W = 426, H = 104;
  const chibi = st.set === 'chibi';
  const P = chibi ? SP.CHIBI : SP.COWBOY;
  const k = chibi ? 'chibi' : 'cow';
  const eo = st.enemyOutline;
  const B = (f, key, o = {}) => buildSprite(f, st, { key, ...o });
  const rows = {
    idle: P.idle.map((f, i) => B(f, k + '-idle' + i)),
    walk: P.walk.map((f, i) => B(f, k + '-walk' + i)),
    shoot: P.shoot.map((f, i) => B(f, k + '-shoot' + i)),
  };
  const enemies = [
    ['COYOTE', SP.COYOTE.walk.map((f, i) => B(f, 'coy-walk' + i, { outline: eo })), 12],
    ['RATTLER', SP.SNAKE.walk.map((f, i) => B(f, 'snake' + i, { outline: eo })), 6],
    ['BANDIT', SP.banditWalk(chibi).map((f, i) => B(f, 'bandit-walk' + i, { mats: SP.BANDIT_MATS, outline: eo })), 8],
    ['VULTURE', SP.VULTURE.walk.map((f, i) => B(f, 'vul' + i, { outline: eo })), 8],
    ['DYNAMITE DAN', SP.DAN.walk.map((f, i) => B(f, 'dan-walk' + i, { mats: SP.DAN_MATS, outline: eo })), 5],
  ];
  const boss = SP.BOSS_BART.idle.map((f, i) => B(f, 'bart' + i, { mats: SP.BART_MATS, outline: eo }));
  const bossShoot = B(SP.BOSS_BART.shoot[0], 'bart-shoot', { mats: SP.BART_MATS, outline: eo });
  const u = st.ui;
  const label = (cx, s, x, y) => drawText(cx, s, x, y, { font: 'small', align: 'c', color: u.pageText });
  const put = (cx, spr, x, y, glowOn) => {
    if (glowOn && st.fx.glow) { const b = bloomOf(spr); cx.globalCompositeOperation = 'lighter'; cx.globalAlpha = 0.6; cx.drawImage(b.c, x - (spr.w >> 1) - b.pad, y - spr.h - b.pad); cx.globalAlpha = 1; cx.globalCompositeOperation = 'source-over'; }
    drawSprite(cx, spr, x, y);
  };
  return view(W, H, (cx, t) => {
    cx.fillStyle = u.page; cx.fillRect(0, 0, W, H);
    cx.fillStyle = u.kind === 'lcd' ? u.fill2 : 'rgba(255,255,255,0.06)'; cx.fillRect(0, 40, W, 1); cx.fillRect(0, 96, W, 1);
    const fi = Math.floor(t * 8);
    const hurt = (Math.floor(t * 2) % 4) === 3;
    put(cx, rows.idle[Math.floor(t * 2) % 2], 22, 38, true); label(cx, 'IDLE', 22, 0 + 2);
    put(cx, rows.walk[fi % 4], 52, 38 + (P.walkBob[fi % 4] || 0), true); label(cx, 'WALK', 52, 2);
    const shootF = (Math.floor(t * 4) % 3 === 0) ? rows.shoot[0] : rows.idle[0];
    put(cx, shootF, 84, 38, true); label(cx, 'SHOOT', 84, 2);
    if (shootF === rows.shoot[0]) { const c = st.gc('#fff27a'); cx.fillStyle = c; cx.fillRect(84 + (chibi ? 8 : 11), 38 - (chibi ? 8 : 13), 3, 1); cx.fillRect(84 + (chibi ? 9 : 12), 38 - (chibi ? 9 : 14), 1, 3); }
    put(cx, hurt ? silhouette(rows.idle[0], '#ffffff') : rows.idle[0], 116, 38); label(cx, 'HURT', 116, 2);
    // enemies
    enemies.forEach(([name, frames, fps], i) => {
      const x = 22 + i * 46 + (i > 0 ? 6 : 0);
      const f = frames[Math.floor(t * fps) % frames.length];
      put(cx, f, x, 92 - (name === 'VULTURE' ? 8 + Math.round(Math.sin(t * 3) * 2) : 0), true);
      label(cx, name, x, 98);
    });
    // boss
    const bf = (Math.floor(t * 1.5) % 3 === 2) ? bossShoot : boss[Math.floor(t * 2) % 2];
    put(cx, bf, 300, 92, true);
    label(cx, 'BOSS: BLACK BART', 300, 98);
    drawText(cx, 'CAST', 260, 6, { color: u.pageText });
    drawText(cx, 'BANDIT = PALETTE SWAP', 260, 18, { font: 'small', color: u.pageText });
    drawText(cx, 'ELITES = GOLD OUTLINE', 260, 26, { font: 'small', color: u.pageText });
    const el1 = buildSprite(SP.banditWalk(chibi)[0], st, { key: 'bandit-elite0', mats: SP.BANDIT_MATS, outline: '#ffd23a' });
    drawSprite(cx, el1, 380, 38);
  });
}

function lootView(st) {
  const W = 426, H = 74;
  const slots = ['gun', 'hat', 'duster', 'boots', 'charm', 'gun'];
  return view(W, H, (cx, t) => {
    const u = st.ui;
    cx.fillStyle = u.page; cx.fillRect(0, 0, W, H);
    for (let i = 0; i < 6; i++) {
      const x = 14 + i * 68, y = 8;
      drawRarityFrame(cx, st, x + 18, y, 28, i, t);
      const ico = iconSprite(st, slots[i]);
      cx.drawImage(ico.c, x + 18 + ((28 - ico.w) >> 1), y + ((28 - ico.h) >> 1));
      drawText(cx, RARITY_NAMES[i], x + 32, y + 34, { font: 'small', align: 'c', color: st.rarity[i] });
      const mult = ['x1.0', 'x1.3', 'x1.7', 'x2.2', 'x3.0', 'x4.0'][i];
      drawText(cx, mult + ' ' + ['0', '1', '1', '2', '3', '4'][i] + ' AFX', x + 32, y + 42, { font: 'small', align: 'c', color: u.pageText });
    }
    // gear slots row
    ['gun', 'hat', 'duster', 'boots', 'charm'].forEach((s, i) => {
      const ico = iconSprite(st, s);
      cx.drawImage(ico.c, 118 + i * 40, 56);
    });
    drawText(cx, 'SLOTS', 112, 61, { font: 'small', align: 'r', color: u.pageText });
  });
}

function buildSection(st) {
  const u = st.ui;
  const sec = el('section', { class: 'dir', id: 'dir-' + st.id, style: { background: u.page, color: u.pageText, fontFamily: u.font + ', monospace' } });
  const sw = (st.swatches || [u.frame, u.frameHi, u.fill, u.fill2, u.text, u.accent, ...st.rarity]).map((c) => el('i', { style: { background: c } }));
  sec.appendChild(el('header', { class: 'dir-head' }, [
    el('div', { class: 'dir-num' }, String(st.num).padStart(2, '0')),
    st.id === ART_STYLE_ID ? el('div', { class: 'chosen' }, 'CHOSEN') : null,
    el('div', { class: 'dir-title' }, [el('h2', {}, st.name), el('div', { class: 'dir-tag' }, st.tag), el('p', {}, st.desc)]),
    el('div', { class: 'swatches' }, sw),
  ]));
  const body = el('div', { class: 'dir-body' });
  sec.appendChild(body);
  sec._build = () => {
    if (sec._built) return;
    sec._built = true;
    // gameplay
    let arena = new ArenaMock(st, 'desert');
    const av = view(426, 196, (cx, t, dt) => { arena.update(Math.min(dt, 0.05)); arena.draw(cx); }, 'arena');
    const btns = el('div', { class: 'set-btns' }, SETTINGS.map((s) => el('button', { class: 'chip' + (s === 'desert' ? ' on' : ''), onClick: (e) => {
      arena.setSetting(s); btns.querySelectorAll('.chip').forEach((b) => b.classList.remove('on')); e.target.classList.add('on');
    } }, SETTING_NAMES[s])));
    body.appendChild(el('div', { class: 'block' }, [el('h3', {}, 'GAMEPLAY + HUD (iPhone landscape, 426x196 @2x)'), av.c, btns]));
    // vistas
    const grid = el('div', { class: 'vistas' });
    for (const s of SETTINGS) {
      const vista = new Vista(st, s);
      const vv = view(240, 135, (cx, t) => vista.draw(cx, t));
      grid.appendChild(el('figure', {}, [vv.c, el('figcaption', {}, SETTING_NAMES[s])]));
    }
    body.appendChild(el('div', { class: 'block' }, [el('h3', {}, 'SETTINGS — PARALLAX LAYERS'), grid]));
    // cast + loot
    const cv = castView(st), lv = lootView(st);
    body.appendChild(el('div', { class: 'block' }, [el('h3', {}, 'PLAYER + ENEMIES + BOSS'), cv.c]));
    body.appendChild(el('div', { class: 'block' }, [el('h3', {}, 'LOOT RARITY FRAMES + GEAR ICONS'), lv.c]));
    // UI + icons
    const uv = view(240, 135, (cx, t) => { drawUISample(cx, st, 240, 135, t); post(cx, st, 240, 135, t); });
    const big = renderIcon(st, 512); big.className = 'icon-big';
    const small = renderIcon(st, 120); small.className = 'icon-small';
    const home = el('div', { class: 'home-mock' }, [el('div', { class: 'home-app' }, [small, el('span', {}, 'Deadeye')]),
      ...['#5a8', '#e95', '#59d', '#c6a'].map((c) => el('div', { class: 'home-app' }, [el('b', { style: { background: c } }), el('span', {}, '·····')]))]);
    body.appendChild(el('div', { class: 'block row' }, [
      el('div', {}, [el('h3', {}, 'UI PANEL'), uv.c]),
      el('div', {}, [el('h3', {}, 'APP ICON 512px'), big]),
      el('div', {}, [el('h3', {}, 'HOME SCREEN SIZE'), home]),
    ]));
    for (const v of views) if (v.c.isConnected && !v._obs) { v._obs = true; io.observe(v.c); }
  };
  return sec;
}

const io = new IntersectionObserver((entries) => {
  for (const e of entries) { const v = views.find((x) => x.c === e.target); if (v) v.visible = e.isIntersecting; }
}, { rootMargin: '100px' });
const buildIO = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) e.target._build();
}, { rootMargin: '600px' });

function main() {
  const root = document.getElementById('gallery');
  root.appendChild(el('div', { class: 'top' }, [
    el('a', { href: './', class: 'back' }, '< BACK'),
    el('h1', {}, 'ART DIRECTIONS'),
    el('div', { class: 'nav' }, STYLES.map((s) => el('a', { href: '#dir-' + s.id, title: s.name, class: s.id === ART_STYLE_ID ? 'on' : null }, String(s.num)))),
    el('span', { class: 'ver' }, 'v' + APP_VERSION),
  ]));
  root.appendChild(el('p', { class: 'intro' }, 'Ten pixel-art directions for Deadeye Drifter, all drawn in code from the same pixel maps. Locked choice: #3 FRONTIER 16, standard proportions. The rest stay here for reference.'));
  for (const st of STYLES) {
    const sec = buildSection(st);
    root.appendChild(sec);
    buildIO.observe(sec);
  }
  let last = performance.now();
  const t0 = last;
  function frame(now) {
    const dt = Math.max(0, Math.min(0.1, (now - last) / 1000)); last = now;
    const t = Math.max(0, (now - t0) / 1000);
    for (const v of views) if (v.visible) v.draw(v.cx, t, dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  initUpdates();
  window.__gallery = { views, STYLES, buildAll: () => document.querySelectorAll('section.dir').forEach((s) => s._build()),
    drawSection: (id, t = 2) => { for (const v of views) if (v.c.closest('#dir-' + id)) v.draw(v.cx, t, 1 / 60); } };
}
main();
