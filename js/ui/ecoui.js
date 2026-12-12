// Economy UI (gold only): the Sheriff's office (upgrades + Ride Into Legend + the
// Legend shop), the gold mine (collect + mine upgrades) and the "while you were away" pop-up.
import { el, modal, toast } from './dom.js';
import { sfx } from '../engine/audio.js';
import { UPGRADES, LEGEND, LEGEND_STARS } from '../data/economy.js';
import { STOP_COUNT } from '../data/map.js';
import * as Eco from '../meta/economy.js';
import { icon, starIcon } from './icons.js';

export const fmtGold = (n) => (n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(n >= 1e5 ? 0 : 1) + 'K' : String(Math.floor(n)));
export function fmtTime(ms) {
  const t = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

/* ---------------- SHERIFF'S OFFICE: upgrades (+ LEGEND) ---------------- */
let upView = 'upgrades';
export function upgradesTab(app, rerender, view) {
  const s = app.save;
  if (view) upView = view;
  const legendOpen = s.legend.rides > 0 || s.progress.won;
  const toggle = el('div', { class: 'up-toggle' }, [
    el('button', { class: 'px-btn small-btn' + (upView === 'upgrades' ? ' on' : ''), id: 'up-view-upgrades', onClick: () => { sfx('click'); upView = 'upgrades'; rerender(); } }, 'UPGRADES'),
    el('button', { class: 'px-btn small-btn' + (upView === 'legend' ? ' on' : ''), id: 'up-view-legend', onClick: () => { sfx('click'); upView = 'legend'; rerender(); } }, [starIcon(1), ` LEGEND ${s.legend.stars}`]),
    el('span', { class: 'up-note' }, upView === 'upgrades' ? 'Permanent. Bought with gold.' : legendOpen ? 'Stars are forever.' : 'Beat Hollow Jack to unlock.'),
  ]);
  return el('div', { class: 'up-tab' }, [toggle, upView === 'legend' ? legendView(app, rerender) : upgradeGrid(app, rerender, (u) => !u.mine)]);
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

function legendView(app, rerender) {
  const s = app.save, pv = Eco.legendPreview(s), can = Eco.canRideIntoLegend(s);
  const left = el('div', { class: 'leg-ride' }, [
    el('div', { class: 'leg-stars' }, [starIcon(3), el('b', { id: 'leg-stars' }, String(s.legend.stars)), el('span', {}, 'LEGEND STARS')]),
    el('div', { class: 'leg-txt' }, s.progress.won
      ? `Hollow Jack is down. Ride into legend for ${LEGEND_STARS} stars: the map, your gear, upgrades (not Saddlebag) and gold reset. Stars, the Legend shop and the Codex stay.`
      : `Beat Hollow Jack at the end of the Badlands to ride into legend for ${LEGEND_STARS} stars (you're on stop ${s.progress.bounty} of ${STOP_COUNT}).`),
    s.run ? el('div', { class: 'det-note' }, 'Finish or abandon your saved run first.') : null,
    el('button', { class: 'px-btn danger', id: 'btn-legend', disabled: can ? null : true, onClick: () => app.legendFlow() }, [`RIDE INTO LEGEND · ${pv.stars} `, starIcon(1)]),
    el('div', { class: 'muted' }, `Rides so far: ${s.legend.rides} · stars earned: ${s.legend.earned}`),
  ]);
  const shop = el('div', { class: 'leg-grid' }, LEGEND.map((u) => {
    const i = Eco.legendInfo(s, u.id), afford = !i.maxed && s.legend.stars >= i.cost;
    return el('div', { class: 'up-card leg' + (i.maxed ? ' maxed' : '') }, [
      el('div', { class: 'up-h' }, [icon(u.icon, 2), el('div', {}, [el('div', { class: 'up-name' }, u.name), el('div', { class: 'up-lv' }, `LV ${i.lvl}/${u.max}`)])]),
      el('div', { class: 'up-fx' }, i.lvl ? u.text(round(i.now)) : '—'),
      el('div', { class: 'up-next' }, i.maxed ? 'MAXED' : '→ ' + u.text(round(i.next))),
      el('button', { class: 'px-btn small-btn up-buy' + (afford ? ' primary' : ''), id: 'leg-' + u.id, disabled: i.maxed || null, onClick: () => {
        const r = Eco.buyLegend(s, u.id);
        if (!r.ok) { sfx('deny'); return; }
        sfx('equip'); app.persist(); rerender();
      } }, i.maxed ? 'MAX' : [starIcon(1), ' ' + i.cost]),
    ]);
  }));
  return el('div', { class: 'leg-view' }, [left, shop]);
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
