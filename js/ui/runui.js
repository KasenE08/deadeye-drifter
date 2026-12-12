// In-run DOM overlays: the level-up perk pick.
// Pixel styled; work with touch, mouse and keys (1-3 / Enter / Esc).
import { el } from './dom.js';
import { ART } from '../data/art.js';
import { PERK_ICONS } from '../data/sprites.js';
import { PERK_BY_ID, RARITY, perkText, stacksOf } from '../data/perks.js';
import { buildSprite } from '../engine/pixel.js';
import { sfx } from '../engine/audio.js';

const RCOL = (r) => ART.rarity[r] || '#fff';

/** 12x12 perk icon as a crisp canvas, drawn at `scale`. */
export function perkIcon(id, scale = 4) {
  const spr = buildSprite(PERK_ICONS[id], ART, { key: 'perk-' + id });
  const c = el('canvas', { width: spr.w, height: spr.h, class: 'perk-icon' });
  c.getContext('2d').drawImage(spr.c, 0, 0);
  c.style.width = spr.w * scale + 'px'; c.style.height = spr.h * scale + 'px';
  return c;
}

export function card(choice, perks, { id, price, sold, onClick }) {
  const P = PERK_BY_ID[choice.id];
  const st = stacksOf(perks, choice.id);
  const node = el('button', { class: 'perk-card r' + choice.rarity + (sold ? ' sold' : '') + (choice.afford === false && !sold ? ' poor' : ''), id, disabled: sold || null, onClick }, [
    el('div', { class: 'pc-rar' }, RARITY[choice.rarity]),
    perkIcon(choice.id, 3),
    el('div', { class: 'pc-name' }, P.name),
    el('div', { class: 'pc-text' }, perkText(choice)),
    el('div', { class: 'pc-stack' }, P.instant ? 'INSTANT' : st ? `OWNED ${st}/${P.max}` : 'NEW'),
    price != null ? el('div', { class: 'pc-price' }, sold ? 'SOLD' : '$' + price) : null,
  ]);
  node.style.setProperty('--rc', RCOL(choice.rarity));
  return node;
}

let keyHandler = null;
function onKeys(fn) {
  offKeys();
  keyHandler = (e) => { if (fn(e)) { e.preventDefault(); e.stopPropagation(); } };
  window.addEventListener('keydown', keyHandler, true);
}
function offKeys() { if (keyHandler) window.removeEventListener('keydown', keyHandler, true); keyHandler = null; }

/** Level-up: pick 1 of 3. Full pause while open. `timer` (s): when it runs out, one is picked for you. */
export function openPerkPick({ level, title, choices, perks, pending, onPick, timer = 0 }) {
  document.getElementById('perk-pick')?.remove();
  let done = false;
  const pick = (i, auto = false) => { if (done) return; done = true; sfx('pick'); offKeys(); node.remove(); onPick(choices[i], auto); };
  const fill = timer ? el('div', { class: 'pick-timer-fill' }) : null, secs = timer ? el('span', { class: 'pick-secs', id: 'pick-secs' }, String(timer)) : null;
  const node = el('div', { class: 'overlay pick', id: 'perk-pick' }, [
    el('div', { class: 'pick-wrap' }, [
      el('div', { class: 'pick-head' }, [el('span', { class: 'pick-lv' }, title || `LEVEL ${level}!`), el('span', {}, pending > 1 ? `CHOOSE A PERK (${pending} TO PICK)` : 'CHOOSE A PERK'), secs]),
      timer ? el('div', { class: 'pick-timer', id: 'pick-timer' }, [fill]) : null,
      el('div', { class: 'cards' }, choices.map((c, i) => card(c, perks, { id: 'pick-' + i, onClick: () => pick(i) }))),
      el('div', { class: 'pick-keys' }, timer ? 'TAP A CARD · KEYS 1-3 · OR ONE IS PICKED FOR YOU' : 'TAP A CARD · KEYS 1-3'),
    ]),
  ]);
  document.body.appendChild(node);
  onKeys((e) => { const n = Number(e.key); if (n >= 1 && n <= choices.length) { pick(n - 1); return true; } return e.key === 'Escape'; });
  sfx('levelup');
  if (timer) { // counts real play time: a hidden tab (no frames) doesn't eat it
    let left = timer, last = performance.now();
    const tick = (now) => {
      if (done) return;
      left -= Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
      fill.style.width = (Math.max(0, left) / timer * 100).toFixed(1) + '%';
      secs.textContent = String(Math.max(0, Math.ceil(left)));
      node.classList.toggle('hurry', left <= 1.5);
      if (left <= 0) return pick(Math.floor(Math.random() * choices.length), true);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  return node;
}

export function closeRunOverlays() {
  offKeys();
  for (const id of ['perk-pick', 'revive', 'saloon', 'saloon-station', 'saddlebag', 'tip-pop']) document.getElementById(id)?.remove();
}
