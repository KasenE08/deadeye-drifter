// In-run DOM overlays: level-up perk pick, Saloon shop, Second Wind revive.
// Pixel styled; work with touch, mouse and keys (1-3 / Enter / Esc).
import { el } from './dom.js';
import { ART } from '../data/art.js';
import { PERK_ICONS } from '../data/sprites.js';
import { nuggetIcon } from './icons.js';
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

function card(choice, perks, { id, price, sold, onClick }) {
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

/** Level-up: pick 1 of 3. Full pause while open. */
export function openPerkPick({ level, choices, perks, pending, onPick }) {
  document.getElementById('perk-pick')?.remove();
  let done = false;
  const pick = (i) => { if (done) return; done = true; sfx('pick'); offKeys(); node.remove(); onPick(choices[i]); };
  const node = el('div', { class: 'overlay pick', id: 'perk-pick' }, [
    el('div', { class: 'pick-wrap' }, [
      el('div', { class: 'pick-head' }, [el('span', { class: 'pick-lv' }, `LEVEL ${level}!`), el('span', {}, pending > 1 ? `CHOOSE A PERK (${pending} TO PICK)` : 'CHOOSE A PERK')]),
      el('div', { class: 'cards' }, choices.map((c, i) => card(c, perks, { id: 'pick-' + i, onClick: () => pick(i) }))),
      el('div', { class: 'pick-keys' }, 'TAP A CARD · KEYS 1-3'),
    ]),
  ]);
  document.body.appendChild(node);
  onKeys((e) => { const n = Number(e.key); if (n >= 1 && n <= choices.length) { pick(n - 1); return true; } return e.key === 'Escape'; });
  sfx('levelup');
  return node;
}

/** Second Wind: 5-second countdown. Costs nuggets (doubles each use in a run). */
export function openRevive({ lines, cost, have, onRevive, onGiveUp }) {
  const afford = have >= cost;
  document.getElementById('revive')?.remove();
  let done = false;
  const finish = (yes) => { if (done) return; done = true; offKeys(); node.remove(); (yes ? onRevive : onGiveUp)(); };
  const num = el('div', { class: 'rv-num', id: 'revive-count' }, '5');
  const bar = el('i');
  const node = el('div', { class: 'overlay', id: 'revive' }, [
    el('div', { class: 'px-panel revive-panel' }, [
      el('div', { class: 'px-title' }, 'SECOND WIND?'),
      el('div', { class: 'nearmiss' }, lines.map((l) => el('div', {}, l))),
      el('div', { class: 'rv-timer' }, [num, el('div', { class: 'rv-bar' }, [bar])]),
      el('div', { class: 'res-btns' }, [
        el('button', { class: 'px-btn', id: 'revive-no', onClick: () => { sfx('back'); finish(false); } }, 'GIVE UP'),
        el('button', { class: 'px-btn primary big rv-buy', id: 'revive-yes', disabled: afford ? null : true, onClick: () => { if (!afford) return; sfx('click'); finish(true); } }, [`REVIVE · ${cost} `, nuggetIcon(2)]),
      ]),
      el('div', { class: 'muted', style: { textAlign: 'center', marginTop: '6px' } }, afford ? `Back up with half HP. You have ${have} nuggets.` : `Not enough nuggets (${have}/${cost}).`),
    ]),
  ]);
  document.body.appendChild(node);
  onKeys((e) => { if ((e.key === 'Enter' || e.key === ' ') && afford) { finish(true); return true; } if (e.key === 'Escape') { finish(false); return true; } return false; });
  let left = 5, lastWhole = 5;
  return {
    node,
    tick(dt) {
      if (done) return;
      left -= dt;
      const w = Math.max(0, Math.ceil(left));
      if (w !== lastWhole) { lastWhole = w; num.textContent = String(w); if (w > 0) sfx('tick'); }
      bar.style.width = Math.max(0, left / 5 * 100) + '%';
      if (left <= 0) finish(false);
    },
    close() { done = true; offKeys(); node.remove(); },
  };
}

const STATIONS = {
  bar: { title: 'THE BAR', hello: "What'll it be, partner? Drinks patch you up." },
  table: { title: 'CARD TABLE', hello: 'Feeling lucky? The pot could be gold, a perk, whiskey... or a rusty spur.' },
  trader: { title: 'TRADING POST', hello: 'Fresh perks off the wagon. Reroll if nothing suits you.' },
  door: { title: 'RIDE ON?', hello: 'The next stage is waiting. Unspent gold rides with you.' },
};

/** A Saloon station's menu. `shop` owns prices + logic; this just renders one station of it. */
export function openSaloon(shop, { station = 'bar', onClose = () => {}, onChange = () => {} } = {}) {
  document.getElementById('saloon-station')?.remove();
  const info = STATIONS[station] || STATIONS.bar;
  const node = el('div', { class: 'overlay saloon station-' + station, id: 'saloon-station' });
  let closed = false;
  const close = () => { if (closed) return; closed = true; offKeys(); node.remove(); onClose(); };
  const render = () => {
    const s = shop.state();
    const goods = s.goods.filter((g) => station === 'bar' ? g.id !== 'bag' : station === 'table' ? g.id === 'bag' : false);
    const goodBtn = (g) => el('button', {
      class: 'px-btn sal-good' + (g.disabled ? ' off' : ''), id: g.id === 'bag' ? 'sal-mystery' : 'sal-' + g.id, disabled: g.disabled || null,
      onClick: () => after(shop.buy(g.id)),
    }, [el('span', {}, g.id === 'bag' ? 'DEAL ME IN' : g.label), el('b', {}, g.sold ? 'SOLD' : '$' + g.price)]);
    let body;
    if (station === 'trader') body = el('div', { class: 'cards sal-cards' }, s.perks.map((o, i) => card(o, s.owned, { id: 'sal-perk-' + i, price: o.price, sold: o.sold, onClick: () => after(shop.buy('perk', i)) })));
    else if (station === 'door') body = el('div', { class: 'sal-door' }, [el('div', { class: 'muted' }, s.gold > 0 ? `You still have $${s.gold}.` : 'Pockets empty. Good spending.')]);
    else body = el('div', { class: 'sal-goods sal-goods-row' }, goods.map(goodBtn));
    const btns = [el('button', { class: 'px-btn', id: 'sal-back', onClick: () => { sfx('back'); close(); } }, station === 'door' ? 'STAY' : 'BACK')];
    if (station === 'trader') btns.push(el('button', { class: 'px-btn', id: 'sal-reroll', disabled: s.rerollPrice > s.gold || null, onClick: () => after(shop.buy('reroll')) }, `REROLL $${s.rerollPrice}`));
    if (station === 'door') btns.push(el('button', { class: 'px-btn primary big', id: 'sal-ride', onClick: () => { sfx('click'); closed = true; offKeys(); node.remove(); shop.leave(); } }, 'RIDE ON'));
    node.replaceChildren(el('div', { class: 'px-panel saloon-panel st-' + station }, [
      el('div', { class: 'sal-head' }, [
        el('div', { class: 'px-title' }, info.title),
        el('div', { class: 'sal-wallet' }, [el('span', { class: 'sal-gold', id: 'st-gold' }, '$' + s.gold), el('span', { class: 'sal-hp', id: 'st-hp' }, `HP ${s.hp}/${s.maxHp}`)]),
      ]),
      body,
      el('div', { class: 'sal-msg', id: 'sal-msg' }, s.msg && station !== 'door' ? s.msg : info.hello),
      el('div', { class: 'res-btns' }, btns),
    ]));
  };
  const after = (r) => { if (r && r.ok) sfx(r.sfx || 'buy'); else sfx('deny'); render(); onChange(); };
  shop.msg = '';
  render();
  document.body.appendChild(node);
  onKeys((e) => {
    if (e.key === 'Escape') { sfx('back'); close(); return true; }
    if (station === 'door' && e.key === 'Enter') { document.getElementById('sal-ride')?.click(); return true; }
    const n = Number(e.key);
    if (station === 'trader' && n >= 1 && n <= 3) { document.getElementById('sal-perk-' + (n - 1))?.click(); return true; }
    return false;
  });
  return { node, render, close };
}

/** The Saloon room HUD: wallet + SADDLEBAG / RIDE ON. Sits over the walkable room. */
export function openSaloonHud(shop, { onBag, onRide }) {
  document.getElementById('saloon')?.remove();
  const node = el('div', { class: 'sal-hud', id: 'saloon' });
  const render = () => {
    const s = shop.state();
    node.replaceChildren(
      el('div', { class: 'sal-hud-top' }, [el('span', { class: 'sal-gold', id: 'sal-gold' }, '$' + s.gold), el('span', { class: 'sal-hp', id: 'sal-hp' }, `HP ${s.hp}/${s.maxHp}`)]),
      el('div', { class: 'sal-hud-btns' }, [
        el('button', { class: 'px-btn', id: 'sal-bag', onClick: () => onBag() }, [`SADDLEBAG (${s.loot.length})`, s.loot.some((x) => x.isNew) ? el('i', { class: 'tab-dot' }, '!') : null]),
        el('button', { class: 'px-btn primary', id: 'sal-go', onClick: () => { sfx('click'); onRide(); } }, 'RIDE ON'),
      ]),
    );
  };
  render();
  document.body.appendChild(node);
  return { node, render, close() { node.remove(); } };
}

export function closeRunOverlays() {
  offKeys();
  for (const id of ['perk-pick', 'revive', 'saloon', 'saloon-station', 'saddlebag']) document.getElementById(id)?.remove();
}
