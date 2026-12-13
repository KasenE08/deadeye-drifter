// Economy UI (gold only): the Sheriff's office (Ride Into Legend, abilities, heat),
// the gold mine (collect + mine upgrades) and the "while you were away" pop-up.
import { el, modal, toast } from './dom.js';
import { sfx } from '../engine/audio.js';
import { UPGRADES, ABILITIES, ABILITY_BY_ID, HEAT_MAX, HEAT_STARS, LEGEND_STARS, heatMods } from '../data/economy.js';
import { drawAbIcon } from '../run/abilities.js';
import { STOP_COUNT } from '../data/map.js';
import * as Eco from '../meta/economy.js';
import { icon, starIcon } from './icons.js';

export const fmtGold = (n) => (n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(n >= 1e5 ? 0 : 1) + 'K' : String(Math.floor(n)));
export function fmtTime(ms) {
  const t = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

/* ---------------- SHERIFF'S OFFICE: Ride Into Legend + abilities ---------------- */
export function legendTab(app, rerender) {
  const s = app.save, H = s.legend.heat || 0;
  const note = s.legend.rides > 0 ? `Stars are forever. Bring 1 ability into your runs. This trip: HEAT ${H}.` : 'Beat Hollow Jack and ride into legend to earn stars for abilities.';
  return el('div', { class: 'up-tab' }, [
    el('div', { class: 'up-toggle' }, [el('span', { class: 'up-note' }, [starIcon(1), ` LEGEND ${s.legend.stars} · ` + note])]),
    legendView(app, rerender),
  ]);
}
/** A small canvas with an ability's pixel icon. */
export function abIcon(id, scale = 2, color = '#fff27a') {
  const c = el('canvas', { class: 'ab-icon', width: 7 * scale, height: 7 * scale });
  drawAbIcon(c.getContext('2d'), id, 0, 0, color, scale);
  return c;
}
const heatLine = (h) => { const m = heatMods(h); return h ? `Enemies +${Math.round((m.hp - 1) * 100)}% HP, +${Math.round((m.dmg - 1) * 100)}% damage, +${Math.round((m.speed - 1) * 100)}% speed` : 'Normal enemies'; };
/** Pick the new trip's heat (right after riding into Legend; locked until the next ride). */
const HEAT_COL = ['#e8a33a', '#e8862a', '#e0642a', '#d0402a', '#b8202a', '#8a0a1a'];
export function openHeatPicker(app, onDone) {
  document.getElementById('heat-pick')?.remove();
  const s = app.save;
  let m = null, h = 0;
  const fill = el('div', { class: 'thermo-fill' }), bulb = el('div', { class: 'thermo-bulb' });
  const big = el('b', { id: 'heat-val' }), line = el('span', { id: 'heat-line' }), pay = el('em', { id: 'heat-pay' });
  const range = el('input', { type: 'range', id: 'heat-range', class: 'thermo-range', min: 0, max: HEAT_MAX, step: 1, value: 0, 'aria-label': 'Heat',
    onInput: () => set(+range.value) });
  const ticks = el('div', { class: 'thermo-ticks' }, Array.from({ length: HEAT_MAX + 1 }, (_, i) => el('span', { class: 'thermo-tick', style: { left: (i / HEAT_MAX * 100) + '%' } }, String(i))));
  function set(v) {
    const was = h; h = Math.max(0, Math.min(HEAT_MAX, v | 0)); range.value = h;
    const c = HEAT_COL[h];
    fill.style.width = `calc(7px + (100% - 14px) * ${h / HEAT_MAX})`; fill.style.background = c; bulb.style.background = c;
    m.el.style.setProperty('--heat', c);
    big.textContent = 'HEAT ' + h; big.style.color = c;
    line.textContent = heatLine(h);
    pay.replaceChildren(starIcon(1), ` ${LEGEND_STARS + HEAT_STARS * h} stars on your next ride`);
    if (h !== was) sfx('tick');
  }
  const choose = () => { const r = Eco.setHeat(s, h); if (!r.ok) return; sfx(h ? 'roar' : 'equip'); app.persist(); m.close(); toast(`HEAT ${h}` + (h ? ` · NEXT RIDE ${LEGEND_STARS + HEAT_STARS * h} STARS` : '')); if (onDone) onDone(h); };
  m = modal({
    id: 'heat-pick', title: 'PICK YOUR HEAT', wide: true,
    body: [el('p', { class: 'heat-note' }, 'Slide it up for tougher enemies and more stars on your next ride into legend. Locked for the whole trip.'),
      el('div', { class: 'thermo' }, [bulb, el('div', { class: 'thermo-tube' }, [fill, el('div', { class: 'thermo-glint' }), range]), ticks]),
      el('div', { class: 'heat-read' }, [big, line, pay])],
    buttons: [{ id: 'heat-go', label: 'LOCK IT IN', primary: true, onClick: choose }],
  });
  set(0); h = 0;
  return m;
}

function upgradeGrid(app, rerender, which = () => true) {
  const s = app.save;
  return el('div', { class: 'up-grid' }, UPGRADES.filter(which).map((u) => {
    const i = Eco.upgradeInfo(s, u.id), afford = !i.maxed && s.currency.gold >= i.cost;
    return el('div', { class: 'up-card' + (i.maxed ? ' maxed' : '') }, [
      el('div', { class: 'up-h' }, [icon(u.icon, 2), el('div', {}, [el('div', { class: 'up-name' }, u.name), el('div', { class: 'up-lv' }, `LV ${i.lvl}/${u.max}`)])]),
      el('div', { class: 'up-fx' }, i.lvl ? u.text(round(i.now)) : '—'),
      el('div', { class: 'up-next' }, i.maxed ? 'MAXED' : '→ ' + u.text(round(i.next))),
      el('button', { class: 'px-btn small-btn up-buy' + (afford ? ' primary' : ''), id: 'up-' + u.id, disabled: i.maxed || null, onClick: () => {
        const r = Eco.buyUpgrade(s, u.id);
        if (!r.ok) { sfx('deny'); return; }
        sfx('equip'); app.persist(); rerender();
      } }, i.maxed ? 'MAX' : '$' + fmtGold(i.cost)),
    ]);
  }));
}

let abSel = null;
function legendView(app, rerender) {
  const s = app.save, pv = Eco.legendPreview(s), can = Eco.canRideIntoLegend(s);
  const left = el('div', { class: 'leg-ride' }, [
    el('div', { class: 'leg-stars' }, [starIcon(3), el('b', { id: 'leg-stars' }, String(s.legend.stars)), el('span', {}, 'LEGEND STARS')]),
    el('div', { class: 'leg-txt' }, s.progress.won
      ? `Hollow Jack is down. Ride into legend for ${pv.stars} stars (10 + 4 per heat). The map, your gear, the mine's upgrades and gold reset; stars and abilities stay.`
      : `Beat Hollow Jack at the end of the Badlands to ride into legend for ${pv.stars} stars (you're on stop ${s.progress.bounty} of ${STOP_COUNT}).`),
    s.run ? el('div', { class: 'det-note' }, 'Finish or abandon your saved run first.') : null,
    el('button', { class: 'px-btn danger', id: 'btn-legend', disabled: can ? null : true, onClick: () => app.legendFlow() }, [`RIDE INTO LEGEND · ${pv.stars} `, starIcon(1)]),
    el('div', { class: 'muted', id: 'leg-heat' }, `HEAT ${pv.heat} · rides ${s.legend.rides} · stars earned ${s.legend.earned}`),
  ]);
  if (!ABILITY_BY_ID[abSel]) abSel = s.legend.pick || ABILITIES[0].id;
  const tiles = el('div', { class: 'ab-grid' }, ABILITIES.map((a) => {
    const own = Eco.owns(s, a.id), on = s.legend.pick === a.id;
    return el('button', { class: 'ab-tile' + (own ? ' own' : '') + (on ? ' on' : '') + (abSel === a.id ? ' sel' : ''), id: 'ab-' + a.id, onClick: () => { sfx('click'); abSel = a.id; rerender(); } }, [
      abIcon(a.id, 2, own ? '#fff27a' : '#c9b08a'), el('span', { class: 'ab-n' }, a.name), el('span', { class: 'ab-c' }, own ? (on ? 'BRINGING' : 'OWNED') : [starIcon(1), ' ' + a.cost]),
    ]);
  }));
  const a = ABILITY_BY_ID[abSel], own = Eco.owns(s, a.id), on = s.legend.pick === a.id, afford = s.legend.stars >= a.cost;
  const act = own
    ? el('button', { class: 'px-btn small-btn' + (on ? '' : ' primary'), id: 'ab-act', onClick: () => { const ok = Eco.pickAbility(s, on ? null : a.id); if (!ok) return; sfx(on ? 'back' : 'equip'); app.persist(); rerender(); } }, on ? 'LEAVE IT' : 'BRING IT')
    : el('button', { class: 'px-btn small-btn' + (afford ? ' primary' : ''), id: 'ab-act', onClick: () => {
      const r = Eco.buyAbility(s, a.id);
      if (!r.ok) { sfx('deny'); toast(r.why === 'stars' ? `NEED ${a.cost} STARS` : 'CAN\'T BUY'); return; }
      sfx('buy'); toast(a.name + '!'); app.persist(); rerender();
    } }, ['BUY · ', starIcon(1), ' ' + a.cost]);
  const det = el('div', { class: 'ab-det' }, [
    el('div', { class: 'ab-dh' }, [abIcon(a.id, 3), el('div', {}, [el('div', { class: 'ab-dn', id: 'ab-name' }, a.name), el('div', { class: 'ab-cd' }, `${a.cd}s COOLDOWN` + (on ? ' · ON YOUR BUTTON' : ''))])]),
    el('div', { class: 'ab-tx' }, a.text),
    act,
  ]);
  return el('div', { class: 'leg-view' }, [left, el('div', { class: 'ab-col' }, [tiles, det])]);
}
const round = (v) => Math.round(v * 100) / 100;

/* ---------------- GOLD MINE: collect + mine upgrades ---------------- */
export function mineTab(app, rerender) {
  const s = app.save, amt = Eco.mineAccrued(s), cap = Eco.mineCap(s);
  return el('div', { class: 'mine-tab' }, [
    el('div', { class: 'saloon-till big-till' }, [icon('pick', 4), el('div', { class: 'st-col' }, [
      el('div', {}, ['THE MINE ', el('b', { id: 'mine-amt' }, '$' + fmtGold(amt)), ` / $${fmtGold(cap)}`]),
      el('div', { class: 'xp-bar mine-bar' }, [el('i', { id: 'mine-fill', style: { width: Math.min(100, amt / Math.max(1, cap) * 100) + '%' } })]),
      el('small', {}, `$${fmtGold(Eco.mineRate(s))}/HR · HOLDS ${Eco.mineCapHours(s)}H`),
      el('small', { class: 'muted' }, 'The crew digs while you ride. Reach further stops for a richer seam.'),
    ]), el('button', { class: 'px-btn' + (amt >= 1 ? ' primary' : ''), id: 'mine-collect', onClick: () => {
      const g = Eco.collectMine(s); if (!g) { sfx('deny'); return; }
      sfx('jackpot'); toast('+$' + fmtGold(g)); app.persist(); rerender();
    } }, 'COLLECT')]),
    upgradeGrid(app, rerender, (u) => u.mine),
  ]);
}

/* ---------------- pop-ups ---------------- */
/** "While you were away you earned $X" + COLLECT. */
export function openAway({ amount, awayMs, full, onCollect }) {
  const m = modal({
    id: 'away', title: 'WHILE YOU WERE AWAY',
    body: [el('div', { class: 'away-body' }, [icon('pick', 4), el('div', {}, [
      el('p', {}, `The gold mine kept digging for ${fmtAway(awayMs)}.`),
      el('div', { class: 'big', id: 'away-amt' }, '$' + fmtGold(amount)),
      full ? el('p', { class: 'det-note' }, 'The mine is full! Buy Ore Carts at the mine to store more.') : null,
    ])])],
    buttons: [{ label: 'COLLECT', id: 'away-collect', primary: true, onClick: () => { const g = onCollect(); sfx(g ? 'jackpot' : 'click'); m.close(); } }],
  });
  sfx('coin');
  return m;
}
function fmtAway(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return h < 48 ? `${h}h ${m % 60}m` : `${Math.floor(h / 24)} days`;
}

/* ---------------- hub top bar pieces ---------------- */
export function walletBar(app) {
  const s = app.save;
  return el('div', { class: 'hub-wallet' }, [
    el('span', { class: 'hw-gold', id: 'hub-gold' }, '$' + fmtGold(s.currency.gold)),
  ]);
}
/** Called every second while the hub is open: the mine counter. */
export function tickHubTimers(app) {
  const s = app.save;
  const m = document.getElementById('mine-amt');
  if (m) { const a = Eco.mineAccrued(s); m.textContent = '$' + fmtGold(a); const f = document.getElementById('mine-fill'); if (f) f.style.width = Math.min(100, a / Math.max(1, Eco.mineCap(s)) * 100) + '%'; }
  return false;
}
