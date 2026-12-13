// Gear UI building blocks: item icons/tiles, the item detail + compare card,
// the cowboy preview and the results loot reveal.
import { el } from './dom.js';
import { ART } from '../data/art.js';
import * as SP from '../data/sprites.js';
import { buildSprite, silhouette } from '../engine/pixel.js';
import { sfx } from '../engine/audio.js';
import { RARITY } from '../data/rarity.js';
import { SLOT_NAMES, UNIQUE_BY_ID, statLines, statText, itemName, rarityName, baseName, compare, scrapValue, gunDps, GUNS, BOSS_COLOR, powerText } from '../data/loot.js';

export const RCOL = (r) => ART.rarity[r] || '#bcbcbc';
/** An item's colour: its rarity, or the boss colour. */
export const ICOL = (it) => (it && it.boss ? BOSS_COLOR : RCOL(it ? it.rarity : 0));

function spriteCanvas(spr, scale, cls) {
  const c = el('canvas', { width: spr.w, height: spr.h, class: cls || 'px-canvas' });
  c.getContext('2d').drawImage(spr.c, 0, 0);
  c.style.width = spr.w * scale + 'px'; c.style.height = spr.h * scale + 'px';
  return c;
}
export function itemSprite(it) {
  const ic = SP.itemIcon(it, ART.rarity);
  return buildSprite(ic.rows, ART, { key: 'item-' + it.base + it.rarity + (it.uniq || '') + (it.boss || ''), mats: ic.mats });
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
  const n = el('button', { class: 'item-tile' + (selected ? ' sel' : '') + (it.uniq || it.boss ? ' uniq' : '') + (it.boss ? ' boss' : '') + (small ? ' small' : ''), id, onClick }, [
    iconCanvas(it, small ? 1.5 : 2),
    it.isNew ? el('i', { class: 'new-dot' }) : null,
    it.fav ? el('i', { class: 'fav-star', title: 'Favorite' }) : null,
    el('span', { class: 'it-lvl' }, String(it.ilvl || 1)),
    it.plus ? el('span', { class: 'it-plus' }, '+' + it.plus) : null,
  ]);
  n.style.setProperty('--rc', ICOL(it));
  return n;
}
/** Empty slot tile (paper-doll). */
export function emptyTile(slot, { id, onClick } = {}) {
  return el('button', { class: 'item-tile empty', id, onClick, 'aria-label': SLOT_NAMES[slot] }, [el('span', { class: 'slot-lbl' }, SLOT_NAMES[slot])]);
}

/** Detail card: name, rarity, stats, unique effect, and a compare block vs `cur`. */
export function detail(it, cur, { actions = [], note } = {}) {
  const ptxt = powerText(it);
  const head = el('div', { class: 'det-head' }, [
    iconCanvas(it, 3),
    el('div', {}, [
      el('div', { class: 'det-name', style: { color: ICOL(it) } }, itemName(it)),
      el('div', { class: 'det-sub' }, `${rarityName(it)} ${SLOT_NAMES[it.slot]} · ITEM LV ${it.ilvl || 1}`),
      it.slot === 'gun' ? el('div', { class: 'det-sub' }, `${baseName(it)} · ${GUNS[it.base].blurb}`) : el('div', { class: 'det-sub' }, baseName(it)),
    ]),
  ]);
  head.style.setProperty('--rc', ICOL(it));
  const lines = el('div', { class: 'det-lines' }, statLines(it).map((s) => el('div', { class: s.implicit ? 'imp' : 'aff' }, statText(s))));
  const fx = ptxt ? el('div', { class: 'det-fx' + (it.boss ? ' boss' : '') }, '★ ' + ptxt) : null;
  let cmp = null;
  if (cur !== undefined && cur !== it) {
    const rows = compare(it, cur).filter((r) => r.diff !== 0);
    cmp = el('div', { class: 'det-cmp' }, [
      el('div', { class: 'cmp-h' }, cur ? 'VS EQUIPPED' : 'SLOT IS EMPTY'),
      ...rows.slice(0, 7).map((r) => {
        const better = r.k === 'armor' || r.k === 'dashcd' ? r.diff > 0 : r.diff > 0; // all stored as "more is better"
        return el('div', { class: 'cmp-row ' + (better ? 'up' : 'down') }, [el('span', {}, r.label), el('b', {}, (better ? '▲ ' : '▼ ') + fmtDiff(r))]);
      }),
      cur && (cur.uniq || cur.boss) && powerText(cur) !== powerText(it) ? el('div', { class: 'cmp-row down' }, [el('span', {}, 'Loses'), el('b', {}, '▼ ' + itemName({ ...cur, plus: 0 }))]) : null,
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

/* ---------------- results: loot reveal ---------------- */
/** Reveal items one at a time (higher rarity = longer beat + bigger effect). Returns {node, skip}. */
export function lootReveal(items, { onDone } = {}) {
  const rank = (x) => x.rarity + (x.uniq ? 0.5 : 0) + (x.boss ? 2 : 0);
  const sorted = items.slice().sort((a, b) => rank(a) - rank(b));
  const row = el('div', { class: 'loot-row', id: 'res-loot' });
  const slots = sorted.map((it, i) => {
    const t = el('div', { class: 'loot-slot hidden', id: 'loot-' + i }, [el('div', { class: 'loot-back' }, '?')]);
    t.style.setProperty('--rc', ICOL(it));
    row.appendChild(t);
    return t;
  });
  let i = 0, timer = 0, done = false;
  const show = (k) => {
    const it = sorted[k], t = slots[k];
    t.className = 'loot-slot shown r' + it.rarity + (it.uniq || it.boss ? ' uniq' : '') + (it.boss ? ' boss' : '');
    t.replaceChildren(iconCanvas(it, 2), el('div', { class: 'loot-name' }, itemName(it)));
    t.title = `${rarityName(it)} · ${statLines(it).map(statText).join(', ')}`;
  };
  const next = () => {
    if (i >= sorted.length) { done = true; onDone && onDone(); return; }
    const it = sorted[i];
    show(i);
    sfx('loot' + Math.min(5, it.rarity + (it.uniq || it.boss ? 1 : 0)));
    i++;
    timer = setTimeout(next, 260 + it.rarity * 160 + (it.uniq || it.boss ? 400 : 0));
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
