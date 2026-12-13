// The Blacksmith: put a piece of gear on the anvil and pay gold to raise it one +,
// from +1 to +10. Each + adds 10% to every stat on the piece; it never fails.
// Scrapping an upgraded piece gives back half the gold put into it.
import { el, toast } from './dom.js';
import { sfx } from '../engine/audio.js';
import { SLOTS, SLOT_NAMES, MAX_PLUS, STATS, statLines, itemName, rarityName, powerText } from '../data/loot.js';
import * as Gear from '../meta/gear.js';
import { tile, emptyTile, iconCanvas, ICOL } from './gearui.js';
import { fmtGold } from './ecoui.js';

let pick = null; // id of the item on the anvil

function owned(s) {
  const eq = SLOTS.map((k) => s.gear.equipped[k]).filter(Boolean);
  const bag = s.gear.bag.slice().sort((a, b) => (b.plus | 0) - (a.plus | 0) || (b.boss ? 1 : 0) - (a.boss ? 1 : 0) || b.rarity - a.rarity || b.ilvl - a.ilvl);
  return { eq, bag };
}

export function smithTab(app, rerender) {
  const s = app.save, locked = !!s.run, { eq, bag } = owned(s);
  if (!pick || !Gear.itemById(s, pick)) pick = s.gear.equipped.gun ? s.gear.equipped.gun.id : null;
  const it = pick && Gear.itemById(s, pick);
  const choose = (x) => () => { sfx('click'); pick = x.id; rerender(); };

  const worn = el('div', { class: 'smith-worn' }, SLOTS.map((k) => {
    const x = s.gear.equipped[k];
    return x ? tile(x, { id: 'smith-eq-' + k, selected: it === x, onClick: choose(x) }) : emptyTile(k, { id: 'smith-eq-' + k });
  }));
  const left = el('div', { class: 'smith-left' }, [
    el('div', { class: 'bag-head' }, [el('b', {}, 'WORN')]), worn,
    el('div', { class: 'bag-head' }, [el('b', {}, `SADDLEBAG ${bag.length}`)]),
    el('div', { class: 'bag-cells smith-bag', id: 'smith-bag' }, bag.length ? bag.map((x) => tile(x, { id: 'smith-bag-' + x.id, selected: it === x, small: true, onClick: choose(x) })) : [el('div', { class: 'muted' }, 'Nothing in the bag.')]),
  ]);

  let right;
  if (!it) right = el('div', { class: 'smith-right empty' }, [el('div', { class: 'muted' }, 'Pick a piece to put on the anvil.')]);
  else {
    const info = Gear.smithInfo(it), now = statLines(it), next = info.maxed ? now : statLines(it, info.plus + 1);
    const afford = !info.maxed && s.currency.gold >= info.cost;
    const pips = el('div', { class: 'smith-pips', id: 'smith-pips' }, Array.from({ length: MAX_PLUS }, (_, i) => el('i', { class: i < info.plus ? 'on' : i === info.plus && !info.maxed ? 'up' : '' })));
    const rows = now.map((l, i) => el('div', { class: 'smith-row' + (l.implicit ? ' imp' : '') }, [
      el('span', {}, STATS[l.k].label),
      el('b', {}, STATS[l.k].fmt(l.v)),
      info.maxed ? null : el('em', {}, '▶ ' + STATS[l.k].fmt(next[i].v)),
    ]));
    const p = powerText(it);
    const head = el('div', { class: 'det-head' }, [iconCanvas(it, 3), el('div', {}, [
      el('div', { class: 'det-name', id: 'smith-name', style: { color: ICOL(it) } }, itemName(it)),
      el('div', { class: 'det-sub' }, `${rarityName(it)} ${SLOT_NAMES[it.slot]} · ITEM LV ${it.ilvl || 1}`),
      pips,
    ])]);
    head.style.setProperty('--rc', ICOL(it));
    right = el('div', { class: 'smith-right' }, [
      head,
      el('div', { class: 'smith-rows' }, rows),
      p ? el('div', { class: 'det-fx' + (it.boss ? ' boss' : '') }, '★ ' + p) : null,
      el('div', { class: 'det-note' }, locked ? 'RUN IN PROGRESS: finish or abandon it to work the anvil.'
        : info.maxed ? `+${MAX_PLUS}: as good as it gets.` : `+${info.plus + 1} adds 10% to every stat. Never fails.` + (info.spent ? ` Spent so far $${fmtGold(info.spent)}${it.boss ? '' : ' (scrapping gives half back)'}.` : '')),
      el('div', { class: 'det-actions' }, [
        el('button', { class: 'px-btn' + (afford ? ' primary' : ''), id: 'smith-up', disabled: locked || info.maxed || null, onClick: () => {
          const r = Gear.smithUpgrade(s, it.id);
          if (!r.ok) { sfx('deny'); if (r.why === 'gold') toast(`NEED $${fmtGold(info.cost)}`); return; }
          sfx('equip'); toast(`+${r.plus}!`); app.persist(); rerender();
          const n = document.getElementById('smith-name'); if (n) n.classList.add('smith-flash');
        } }, info.maxed ? 'MAXED' : `UPGRADE TO +${info.plus + 1} · $${fmtGold(info.cost)}`),
      ]),
    ]);
  }
  return el('div', { class: 'smith-tab' }, [left, right]);
}
