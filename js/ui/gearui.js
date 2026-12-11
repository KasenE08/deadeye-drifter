// Gear UI building blocks: item icons/tiles, the item detail + compare card,
// the cowboy preview, the Saloon saddlebag and the results loot reveal.
import { el } from './dom.js';
import { ART } from '../data/art.js';
import * as SP from '../data/sprites.js';
import { buildSprite, silhouette } from '../engine/pixel.js';
import { sfx } from '../engine/audio.js';
import { RARITY } from '../data/rarity.js';
import { SLOT_NAMES, UNIQUE_BY_ID, statLines, statText, itemName, rarityName, baseName, compare, scrapValue, gunDps, GUNS } from '../data/loot.js';

export const RCOL = (r) => ART.rarity[r] || '#bcbcbc';

function spriteCanvas(spr, scale, cls) {
  const c = el('canvas', { width: spr.w, height: spr.h, class: cls || 'px-canvas' });
  c.getContext('2d').drawImage(spr.c, 0, 0);
  c.style.width = spr.w * scale + 'px'; c.style.height = spr.h * scale + 'px';
  return c;
}
export function itemSprite(it) {
  const ic = SP.itemIcon(it, ART.rarity);
  return buildSprite(ic.rows, ART, { key: 'item-' + it.base + it.rarity + (it.uniq || ''), mats: ic.mats });
}
export function iconCanvas(it, scale = 2) { return spriteCanvas(itemSprite(it), scale, 'item-icon'); }
/** Black silhouette of an item (Codex entries not found yet). */
export function silhouetteCanvas(it, scale = 2) {
  const s = itemSprite(it);
  return spriteCanvas(silhouette(s, '#2a1a14'), scale, 'item-icon');
}

/** The cowboy dressed in `gear`, idle frame. */
export function cowboyCanvas(gear, scale = 4) {
  const cb = SP.gearCowboy(gear, ART.rarity);
  return spriteCanvas(buildSprite(cb.frames.idle[0], ART, { key: 'cow-' + cb.key + 'i0', mats: cb.mats }), scale, 'cowboy-canvas');
}

/** Inventory tile. */
export function tile(it, { id, selected, onClick, small } = {}) {
  const n = el('button', { class: 'item-tile' + (selected ? ' sel' : '') + (it.uniq ? ' uniq' : '') + (small ? ' small' : ''), id, onClick }, [
    iconCanvas(it, small ? 1.5 : 2),
    it.isNew ? el('i', { class: 'new-dot' }) : null,
    it.fav ? el('i', { class: 'fav-star', title: 'Favorite' }) : null,
    el('span', { class: 'it-lvl' }, String(it.ilvl || 1)),
  ]);
  n.style.setProperty('--rc', RCOL(it.rarity));
  return n;
}
/** Empty slot tile (paper-doll). */
export function emptyTile(slot, { id, onClick } = {}) {
  return el('button', { class: 'item-tile empty', id, onClick, 'aria-label': SLOT_NAMES[slot] }, [el('span', { class: 'slot-lbl' }, SLOT_NAMES[slot])]);
}

/** Detail card: name, rarity, stats, unique effect, and a compare block vs `cur`. */
export function detail(it, cur, { actions = [], note } = {}) {
  const U = it.uniq && UNIQUE_BY_ID[it.uniq];
  const head = el('div', { class: 'det-head' }, [
    iconCanvas(it, 3),
    el('div', {}, [
      el('div', { class: 'det-name', style: { color: RCOL(it.rarity) } }, itemName(it)),
      el('div', { class: 'det-sub' }, `${rarityName(it)} ${SLOT_NAMES[it.slot]} · ITEM LV ${it.ilvl || 1}`),
      it.slot === 'gun' ? el('div', { class: 'det-sub' }, `${baseName(it)} · ${GUNS[it.base].blurb}`) : el('div', { class: 'det-sub' }, baseName(it)),
    ]),
  ]);
  head.style.setProperty('--rc', RCOL(it.rarity));
  const lines = el('div', { class: 'det-lines' }, statLines(it).map((s) => el('div', { class: s.implicit ? 'imp' : 'aff' }, statText(s))));
  const fx = U ? el('div', { class: 'det-fx' }, '★ ' + U.text) : null;
  let cmp = null;
  if (cur !== undefined && cur !== it) {
    const rows = compare(it, cur).filter((r) => r.diff !== 0);
    cmp = el('div', { class: 'det-cmp' }, [
      el('div', { class: 'cmp-h' }, cur ? 'VS EQUIPPED' : 'SLOT IS EMPTY'),
      ...rows.slice(0, 7).map((r) => {
        const better = r.k === 'armor' || r.k === 'dashcd' ? r.diff > 0 : r.diff > 0; // all stored as "more is better"
        return el('div', { class: 'cmp-row ' + (better ? 'up' : 'down') }, [el('span', {}, r.label), el('b', {}, (better ? '▲ ' : '▼ ') + fmtDiff(r))]);
      }),
      cur && cur.uniq && !it.uniq ? el('div', { class: 'cmp-row down' }, [el('span', {}, 'Loses'), el('b', {}, '▼ ' + UNIQUE_BY_ID[cur.uniq].name)]) : null,
    ]);
  }
  return el('div', { class: 'item-detail' }, [head, lines, fx, cmp, note ? el('div', { class: 'det-note' }, note) : null,
    actions.length ? el('div', { class: 'det-actions' }, actions) : null]);
}
function fmtDiff(r) {
  if (r.k === 'dps') return (r.diff > 0 ? '+' : '') + r.diff;
  if (r.k === 'gundmg') return (r.diff > 0 ? '+' : '') + Math.round(r.diff * 10) / 10;
  if (r.k === 'hp' || r.k === 'pierce') return (r.diff > 0 ? '+' : '') + Math.round(r.diff);
  if (r.k === 'luck') return (r.diff > 0 ? '+' : '') + Math.round(r.diff * 10) / 10;
  return (r.diff > 0 ? '+' : '') + Math.round(r.diff * 100) + '%';
}

/* ---------------- Saloon saddlebag ---------------- */
/** Swap gear found this run. `shop.equip(i)` does the work; onChange re-renders the saloon. */
export function openSaddlebag(shop, onChange) {
  document.getElementById('saddlebag')?.remove();
  let sel = 0;
  const node = el('div', { class: 'overlay', id: 'saddlebag' });
  const close = () => { node.remove(); onChange(); };
  const render = () => {
    const s = shop.state(), loot = s.loot;
    if (sel >= loot.length) sel = loot.length - 1;
    const it = loot[sel];
    node.replaceChildren(el('div', { class: 'px-panel bag-panel' }, [
      el('div', { class: 'sal-head' }, [el('div', { class: 'px-title' }, 'SADDLEBAG'), el('div', { class: 'muted' }, 'Gear found this run. Swap it in before the boss.'),
        el('button', { class: 'px-btn small-btn', id: 'bag-close', onClick: () => { sfx('back'); close(); } }, 'DONE')]),
      el('div', { class: 'bag-body' }, [
        el('div', { class: 'bag-grid' }, loot.length ? loot.map((x, i) => tile(x, { id: 'bag-' + i, selected: i === sel, onClick: () => { sfx('click'); sel = i; render(); } }))
          : [el('div', { class: 'muted' }, 'Nothing found yet. Elites and the boss always drop gear.')]),
        it ? detail(it, s.gear[it.slot], { actions: [el('button', { class: 'px-btn primary', id: 'bag-equip', onClick: () => { const r = shop.equip(sel); sfx(r.ok ? 'equip' : 'deny'); render(); } }, 'EQUIP')] }) : el('div'),
      ]),
    ]));
  };
  render();
  document.body.appendChild(node);
  return { node, close };
}

/* ---------------- results: loot reveal ---------------- */
/** Reveal items one at a time (higher rarity = longer beat + bigger effect). Returns {node, skip}. */
export function lootReveal(items, { onDone } = {}) {
  const sorted = items.slice().sort((a, b) => (a.rarity + (a.uniq ? 0.5 : 0)) - (b.rarity + (b.uniq ? 0.5 : 0)));
  const row = el('div', { class: 'loot-row', id: 'res-loot' });
  const slots = sorted.map((it, i) => {
    const t = el('div', { class: 'loot-slot hidden', id: 'loot-' + i }, [el('div', { class: 'loot-back' }, '?')]);
    t.style.setProperty('--rc', RCOL(it.rarity));
    row.appendChild(t);
    return t;
  });
  let i = 0, timer = 0, done = false;
  const show = (k) => {
    const it = sorted[k], t = slots[k];
    t.className = 'loot-slot shown r' + it.rarity + (it.uniq ? ' uniq' : '');
    t.replaceChildren(iconCanvas(it, 2), el('div', { class: 'loot-name' }, itemName(it)));
    t.title = `${rarityName(it)} · ${statLines(it).map(statText).join(', ')}`;
  };
  const next = () => {
    if (i >= sorted.length) { done = true; onDone && onDone(); return; }
    const it = sorted[i];
    show(i);
    sfx('loot' + Math.min(5, it.rarity + (it.uniq ? 1 : 0)));
    i++;
    timer = setTimeout(next, 260 + it.rarity * 160 + (it.uniq ? 400 : 0));
  };
  if (!sorted.length) { row.appendChild(el('div', { class: 'muted' }, 'No gear this run.')); done = true; }
  else timer = setTimeout(next, 500);
  return {
    node: row,
    skip() { if (done) return; clearTimeout(timer); for (; i < sorted.length; i++) show(i); done = true; onDone && onDone(); },
    get done() { return done; },
  };
}

export { RARITY, scrapValue, gunDps };
