// In-run DOM overlays: the level-up perk pick.
// Pixel styled; work with touch, mouse and keys (1-3 / Enter / Esc).
import { el } from './dom.js';
import { ART } from '../data/art.js';
import { PERK_BY_ID, perkText, levelOf, cardLevel, partnerOf, MAX_LV, MAX_SLOTS } from '../data/perks.js';
import { perkHudIcon } from '../run/render.js';
import { sfx } from '../engine/audio.js';

/** 12x12 perk icon as a crisp canvas, drawn at `scale`. */
export function perkIcon(id, scale = 4) {
  const spr = perkHudIcon(ART, id);
  const c = el('canvas', { width: spr.w, height: spr.h, class: 'perk-icon' });
  c.getContext('2d').drawImage(spr.c, 0, 0);
  c.style.width = spr.w * scale + 'px'; c.style.height = spr.h * scale + 'px';
  return c;
}

/** One card: a new perk, a level-up, a GOLD card (2 levels) or an evolution. */
export function card(choice, perks, { id, onClick }) {
  const P = PERK_BY_ID[choice.id], have = levelOf(perks, choice.id), lv = cardLevel(perks, choice);
  const kind = choice.evo ? 'evo' : choice.gold ? 'gold' : 'plain';
  const tag = choice.evo ? 'EVOLUTION' : choice.gold ? 'GOLD · +2 LEVELS' : have ? 'LEVEL UP' : 'NEW PERK';
  const pips = el('div', { class: 'pc-pips' }, Array.from({ length: MAX_LV }, (_, i) => el('i', { class: i < have ? 'on' : i < lv ? 'up' : '' })));
  let foot;
  if (choice.evo) foot = `MERGES ${P.from.map((x) => PERK_BY_ID[x].name).join(' + ')}`;
  else { const mate = partnerOf(choice.id); foot = mate ? `EVOLVES WITH ${PERK_BY_ID[mate].name}` : ''; }
  return el('button', { class: 'perk-card k-' + kind, id, onClick }, [
    el('div', { class: 'pc-rar' }, tag),
    perkIcon(choice.id, 3),
    el('div', { class: 'pc-name' }, P.name),
    el('div', { class: 'pc-lv' }, have && !choice.evo ? `LV ${have} > ${lv}` : `LV ${lv}`),
    pips,
    el('div', { class: 'pc-text' }, perkText(choice, perks)),
    el('div', { class: 'pc-stack' }, foot),
  ]);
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
  const slots = `PERKS ${perks.length}/${MAX_SLOTS}`;
  document.getElementById('perk-pick')?.remove();
  let done = false;
  const pick = (i, auto = false) => { if (done) return; done = true; sfx('pick'); offKeys(); node.remove(); onPick(choices[i], auto); };
  const fill = timer ? el('div', { class: 'pick-timer-fill' }) : null, secs = timer ? el('span', { class: 'pick-secs', id: 'pick-secs' }, String(timer)) : null;
  const node = el('div', { class: 'overlay pick', id: 'perk-pick' }, [
    el('div', { class: 'pick-wrap' }, [
      el('div', { class: 'pick-head' }, [el('span', { class: 'pick-lv' }, title || `LEVEL ${level}!`), el('span', {}, (pending > 1 ? `CHOOSE A PERK (${pending} TO PICK)` : 'CHOOSE A PERK') + ' · ' + slots), secs]),
      timer ? el('div', { class: 'pick-timer', id: 'pick-timer' }, [fill]) : null,
      el('div', { class: 'cards' + (choices.length > 3 ? ' four' : '') }, choices.map((c, i) => card(c, perks, { id: 'pick-' + i, onClick: () => pick(i) }))),
      el('div', { class: 'pick-keys' }, `TAP A CARD · KEYS 1-${choices.length}` + (timer ? ' · OR ONE IS PICKED FOR YOU' : '')),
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
      if (left <= 0) { const plain = choices.map((c, i) => (c.evo ? -1 : i)).filter((i) => i >= 0); return pick(plain.length ? plain[Math.floor(Math.random() * plain.length)] : 0, true); }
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
