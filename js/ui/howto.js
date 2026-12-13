// HOW TO PLAY: 4 illustrated, animated pages drawn with the real game sprites.
import { el } from './dom.js';
import { ART } from '../data/art.js';
import * as SP from '../data/sprites.js';
import { buildSprite, drawSprite, silhouette, flipped, ctx2d } from '../engine/pixel.js';
import { drawText } from '../engine/font.js';
import { groundTexture } from '../run/world.js';
import { sfx } from '../engine/audio.js';

const W = 160, H = 90;
const PAGES = [
  { title: 'MOVE', text: ['Put your thumb on the big stick in the bottom-left corner and drag to move.', 'Keyboard: WASD or arrows.', 'Left-handed? Flip sides in Settings. You can also resize the stick there.'] },
  { title: 'SHOOT', text: ['Your revolver fires on its own at the nearest enemy in range.', 'Six shots, then a reload. Stop moving for a moment and you top up early.', 'Just keep moving and stay out of reach.'] },
  { title: 'DASH', text: ['Tap DASH (right side) to roll. You are untouchable mid-roll.', 'Roll THROUGH a pack to escape. It recharges in about a second.', 'Keyboard: Space or Shift.'] },
  { title: 'LOOT & LEVEL UP', text: ['Enemies drop blue XP gems; elites and bosses drop gold. Walk near to pull them in. They blink and fade after 12 seconds, so grab them!', 'Fill the XP bar to level up. Level-ups wait for the break after the wave: pick 1 of 3 perks, or level one up (max Lv 5, 6 slots). GOLD cards give +2 levels. Hold two partner perks and an evolution card shows up on your next level-up: it merges both into one stronger perk.', 'Your perks, level and XP carry through an area: bounty 1, bounty 2, then the boss. You get a full heal at each stop; die and you retry that stop with the build you brought. Beating the boss ends the build.', 'A bounty is 5 waves. Each wave comes all at once; level up during a wave and you pick the perk in the break after it (15 seconds a pick). Clear wave 5 to bank your gold plus the reward. Die and you keep half.'] },
];

export class HowTo {
  constructor(startPage = 0) {
    this.page = startPage;
    this.cv = el('canvas', { width: W, height: H, id: 'howto-cv' });
    this.cx = ctx2d(this.cv);
    this.h3 = el('h3');
    this.ps = el('div');
    this.dots = el('div', { class: 'dots' }, PAGES.map(() => el('i')));
    this.prev = el('button', { class: 'px-btn small-btn', id: 'howto-prev', onClick: () => this.go(-1) }, '< PREV');
    this.next = el('button', { class: 'px-btn primary small-btn', id: 'howto-next', onClick: () => this.go(1) }, 'NEXT >');
    this.node = el('div', { class: 'howto' }, [
      this.cv,
      el('div', {}, [this.h3, this.ps, el('div', { class: 'howto-nav' }, [this.prev, this.dots, this.next])]),
    ]);
    const st = ART, B = (rows, key, o = {}) => buildSprite(rows, st, { key, ...o });
    this.s = {
      idle: SP.COWBOY.idle.map((f, i) => B(f, 'cow-idle' + i)),
      walk: SP.COWBOY.walk.map((f, i) => B(f, 'cow-walk' + i)),
      shoot: SP.COWBOY.shoot.map((f, i) => B(f, 'cow-shoot' + i)),
      coyote: SP.COYOTE.walk.map((f, i) => B(f, 'coy-walk' + i, { outline: st.enemyOutline })),
      coin: SP.COIN.map((f, i) => B(f, 'coin' + i)),
      gem: SP.GEM.map((f, i) => B(f, 'gem' + i)),
      cactus: B(SP.PROPS.cactus, 'p-cactus'),
      rock: B(SP.PROPS.rock, 'p-rock'),
    };
    this.tex = groundTexture(st, 'desert');
    this.c = { ink: st.ink, txt: st.gc('#fff6e0'), gold: st.gc('#ffd23a'), xp: st.gc('#4ad0ff'), bullet: st.gc('#fff27a'), red: st.gc('#e8403a'), barBg: st.gc('#3a2a2a'), white: st.gc('#ffffff'), btn: st.gc('#6a4a3a') };
    this.t0 = performance.now();
    this.alive = true;
    this.render();
    const loop = (now) => { if (!this.alive) return; this.draw((now - this.t0) / 1000); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
  stop() { this.alive = false; }
  go(d) {
    const n = this.page + d;
    if (n < 0) return;
    if (n >= PAGES.length) { document.getElementById('howto-back')?.click(); return; }
    sfx('click'); this.page = n; this.t0 = performance.now(); this.render();
  }
  render() {
    const p = PAGES[this.page];
    this.h3.textContent = `${this.page + 1}/${PAGES.length} ${p.title}`;
    this.ps.innerHTML = '';
    for (const t of p.text) this.ps.appendChild(el('p', {}, t));
    [...this.dots.children].forEach((d, i) => d.classList.toggle('on', i === this.page));
    this.prev.disabled = this.page === 0;
    this.prev.style.visibility = this.page === 0 ? 'hidden' : 'visible';
    this.next.textContent = this.page === PAGES.length - 1 ? 'GOT IT' : 'NEXT >';
  }
  box(x, y, w, h, c) { this.cx.fillStyle = c; this.cx.fillRect(x | 0, y | 0, w | 0, h | 0); }
  draw(t) {
    const cx = this.cx, C = this.c, S = this.s;
    for (let y = 0; y < H; y += 128) for (let x = 0; x < W; x += 128) cx.drawImage(this.tex, x - 20, y - 30);
    drawSprite(cx, S.cactus, 18, 30); drawSprite(cx, S.rock, 140, 82);
    [this.pMove, this.pShoot, this.pDash, this.pLoot][this.page].call(this, cx, t, C, S);
  }
  cow(x, y, t, moving, face, shooting) {
    const S = this.s, fi = Math.floor(t * 9) % 4;
    const fr = shooting ? S.shoot[0] : moving ? S.walk[fi] : S.idle[Math.floor(t * 2) % 2];
    this.box(x - 5, y - 1, 11, 2, 'rgba(0,0,0,.3)');
    drawSprite(this.cx, fr, x, y + (moving ? SP.COWBOY.walkBob[fi] : 0), { flip: face < 0 });
  }
  coy(x, y, t, face, flash) {
    const S = this.s, fr = S.coyote[Math.floor(t * 12) % S.coyote.length];
    drawSprite(this.cx, flash ? silhouette(fr, '#ffffff') : fr, x, y, { flip: face < 0 });
  }
  /* page 1: thumb drags a stick, cowboy walks a loop */
  pMove(cx, t, C) {
    const a = t * 1.6, dx = Math.cos(a), dy = Math.sin(a) * 0.6;
    this.cow(100 + dx * 30, 56 + dy * 22, t, true, -Math.sin(a) >= 0 ? 1 : -1);
    const bx = 26, by = 64, R = 20;
    cx.globalAlpha = 0.6; ring(cx, bx, by, R, C.txt); cx.globalAlpha = 1;
    const kx = bx - Math.sin(a) * 13, ky = by + Math.cos(a) * 9;
    disc(cx, kx, ky, 8, C.txt);
    // thumb
    this.box(kx + 2, ky + 2, 6, 9, '#e8b48a'); this.box(kx + 2, ky + 2, 6, 2, '#f5d0a8'); this.box(kx + 8, ky + 4, 1, 7, C.ink);
    this.box(80, 0, 1, H, 'rgba(255,255,255,.18)');
    drawText(cx, 'MOVE HERE', 40, 4, { align: 'c', font: 'small', color: C.txt, outline: C.ink });
  }
  /* page 2: coyotes come in, auto-fire, ammo pips + reload */
  pShoot(cx, t, C) {
    const cyc = t % 4.2, shots = Math.min(6, Math.floor(cyc / 0.35));
    const reloading = cyc > 2.3;
    this.cow(52, 58, t, false, 1, !reloading && (cyc % 0.35) < 0.12);
    for (let i = 0; i < 3; i++) {
      const born = i * 0.7, k = cyc - born;
      if (k < 0) continue;
      const dead = k > 0.75 + 0.1 * i;
      const x = 150 - Math.min(k, 0.75) * 50 - i * 6, y = 44 + i * 12;
      if (!dead) this.coy(x, y, t, -1, (k % 0.35) < 0.06);
      else if (k < 1.1) { for (let j = 0; j < 6; j++) this.box(x + Math.cos(j) * (k - 0.75) * 30, y - 5 + Math.sin(j * 2) * (k - 0.75) * 20, 2, 2, j % 2 ? C.gold : '#e8d0a0'); }
      if (!dead && !reloading) { const bx = 64 + ((cyc * 300) % (x - 64)); this.box(bx, y - 6, 3, 1, C.bullet); }
    }
    const n = reloading ? 0 : 6 - shots;
    for (let i = 0; i < 6; i++) { this.box(62 + i * 5, 80, 3, 8, C.ink); this.box(63 + i * 5, 81, 1, 6, i < n ? C.gold : '#4a3a3a'); }
    if (reloading) drawText(cx, 'RELOAD', 76, 72, { align: 'c', font: 'small', color: C.txt, outline: C.ink });
    drawText(cx, 'AUTO-AIM', 52, 4, { align: 'c', font: 'small', color: C.gold, outline: C.ink });
  }
  /* page 3: roll through a coyote pack */
  pDash(cx, t, C, S) {
    const cyc = t % 2.4;
    for (let i = 0; i < 4; i++) this.coy(86 + (i % 2) * 10, 40 + i * 9, t, -1);
    let x = 40, rolling = false;
    if (cyc > 0.7 && cyc < 1.0) { x = 40 + (cyc - 0.7) / 0.3 * 90; rolling = true; } else if (cyc >= 1.0) x = 130;
    if (rolling) {
      for (let g = 1; g <= 3; g++) { cx.globalAlpha = 0.4 / g; const s = silhouette(S.walk[1], C.xp); cx.drawImage(s.c, x - g * 10 - (s.w >> 1), 46 - (s.h >> 1)); }
      cx.globalAlpha = 1;
      const fr = S.walk[1]; cx.save(); cx.translate(x, 46); cx.rotate(Math.floor((cyc - 0.7) / 0.3 * 4) * Math.PI / 2); cx.drawImage(fr.c, -(fr.w >> 1), -(fr.h >> 1)); cx.restore();
    } else this.cow(x, 58, t, false, cyc >= 1.0 ? -1 : 1);
    // dash button
    const bx = 140, by = 72, pressed = cyc > 0.6 && cyc < 0.85;
    disc(cx, bx, by, 11, C.ink); disc(cx, bx, by, 10, pressed ? C.gold : C.btn);
    drawText(cx, 'DASH', bx, by - 3, { align: 'c', font: 'small', color: C.txt, outline: C.ink });
    if (rolling) drawText(cx, 'UNTOUCHABLE!', x, 22, { align: 'c', font: 'small', color: C.xp, outline: C.ink });
  }
  /* page 4: gems + coins fly in, XP bar fills, LEVEL UP */
  pLoot(cx, t, C, S) {
    const cyc = t % 3.6, px = 80, py = 60;
    this.cow(px, py, t, false, 1);
    const k = Math.min(1, cyc / 1.4);
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * 6.28, r0 = 46, r = r0 * (1 - Math.pow(k, 2 + (i % 3) * 0.4));
      if (r < 3) continue;
      const arr = i % 3 ? S.gem : S.coin;
      drawSprite(cx, arr[Math.floor(t * 10 + i) % arr.length], px + Math.cos(a) * r, py - 10 + Math.sin(a) * r * 0.6, { anchor: 'c' });
    }
    const fill = Math.min(1, cyc / 1.4);
    this.box(39, 5, 82, 5, C.ink); this.box(40, 6, 80, 3, C.barBg); this.box(40, 6, 80 * fill, 3, C.xp);
    if (cyc > 1.4 && cyc < 2.8) {
      const q = (cyc - 1.4) / 1.4;
      ring(cx, px, py - 10, 8 + q * 50, q < 0.5 ? C.gold : C.xp, 2);
      drawText(cx, 'LEVEL UP!', px, 18, { align: 'c', color: C.gold, outline: C.ink });
    }
  }
}

function disc(cx, x, y, r, c) { cx.fillStyle = c; for (let dy = -r; dy <= r; dy++) { const hw = Math.floor(Math.sqrt(r * r - dy * dy) + 0.3); cx.fillRect((x - hw) | 0, (y + dy) | 0, hw * 2 + 1, 1); } }
function ring(cx, x, y, r, c, step = 1) { cx.fillStyle = c; const n = Math.max(12, Math.round(r * 6.3 / step)); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; cx.fillRect(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r), 1, 1); } }
