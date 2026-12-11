// Economy UI: Upgrades + Legend tab, Wanted Crates tab (odds, pity, reveal
// animation), the out-of-horses pop-up and the "while you were away" pop-up.
import { el, modal } from './dom.js';
import { confirmBox } from './screens.js';
import { sfx } from '../engine/audio.js';
import { RARITY } from '../data/rarity.js';
import { itemName, UNIQUE_BY_ID } from '../data/loot.js';
import { UPGRADES, LEGEND, LEGEND_MIN_BOUNTY, HORSES, CRATES, PITY } from '../data/economy.js';
import * as Eco from '../meta/economy.js';
import { icon, nuggetIcon, horseIcon, starIcon } from './icons.js';
import { showLoading } from './loading.js';
import { iconCanvas, RCOL } from './gearui.js';

export const fmtGold = (n) => (n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(n >= 1e5 ? 0 : 1) + 'K' : String(Math.floor(n)));
export function fmtTime(ms) {
  const t = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

/* ---------------- UPGRADES (+ LEGEND) ---------------- */
let upView = 'upgrades';
export function upgradesTab(app, rerender) {
  const s = app.save;
  const legendOpen = s.legend.rides > 0 || s.progress.bounty >= LEGEND_MIN_BOUNTY;
  const toggle = el('div', { class: 'up-toggle' }, [
    el('button', { class: 'px-btn small-btn' + (upView === 'upgrades' ? ' on' : ''), id: 'up-view-upgrades', onClick: () => { sfx('click'); upView = 'upgrades'; rerender(); } }, 'UPGRADES'),
    el('button', { class: 'px-btn small-btn' + (upView === 'legend' ? ' on' : ''), id: 'up-view-legend', onClick: () => { sfx('click'); upView = 'legend'; rerender(); } }, [starIcon(1), ` LEGEND ${s.legend.stars}`]),
    el('span', { class: 'up-note' }, upView === 'upgrades' ? 'Permanent. Bought with gold.' : legendOpen ? 'Stars are forever.' : `Unlocks at Bounty ${LEGEND_MIN_BOUNTY}.`),
  ]);
  return el('div', { class: 'up-tab' }, [toggle, upView === 'legend' ? legendView(app, rerender) : upgradeGrid(app, rerender)]);
}

function upgradeGrid(app, rerender) {
  const s = app.save;
  return el('div', { class: 'up-grid' }, UPGRADES.map((u) => {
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
    el('div', { class: 'leg-txt' }, s.progress.bounty >= LEGEND_MIN_BOUNTY
      ? `Ride into legend now for ${pv.stars} star${pv.stars === 1 ? '' : 's'}. Resets gold, upgrades (not Saddlebag) and Bounty Level. Keeps gear, nuggets, rank and the Codex.`
      : `Reach Bounty ${LEGEND_MIN_BOUNTY} to ride into legend (you're on ${s.progress.bounty}). Higher bounty = more stars.`),
    s.run ? el('div', { class: 'det-note' }, 'Finish or abandon your saved run first.') : null,
    el('button', { class: 'px-btn danger', id: 'btn-legend', disabled: can ? null : true, onClick: async () => {
      const ok = await confirmBox({ id: 'legend-confirm', title: 'RIDE INTO LEGEND?', text: `You get ${pv.stars} Legend Stars. Gold ($${fmtGold(pv.gold)}), ${pv.upgrades} upgrade levels and Bounty Level ${pv.bounty} reset.`, ok: 'RIDE', danger: true });
      if (!ok) return;
      const ok2 = await confirmBox({ id: 'legend-confirm2', title: 'SURE, PARTNER?', text: 'No take-backs. Back to Bounty 1.', ok: 'INTO LEGEND', danger: true });
      if (!ok2) return;
      const r = Eco.rideIntoLegend(s);
      if (r.ok) { app.persist(); showLoading({ kind: 'menu' }, () => { sfx('jackpot'); rerender(); }); }
    } }, [`RIDE INTO LEGEND · ${pv.stars} `, starIcon(1)]),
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

/* ---------------- CRATES ---------------- */
export function cratesTab(app, rerender) {
  const s = app.save, P = Eco.pityStatus(s), free = Eco.bagFree(s);
  const oddsTable = (odds) => el('div', { class: 'odds' }, RARITY.map((n, r) => odds[r] > 0 ? el('div', { class: 'odds-row', style: { '--rc': RCOL(r) } }, [el('span', {}, n), el('b', {}, fmtPct(odds[r]))]) : null));
  const open = (kind, n) => {
    const r = Eco.openCrates(s, kind, n);
    if (!r.ok) {
      sfx('deny');
      if (r.why === 'bag') confirmBox({ id: 'crate-bag', title: 'SADDLEBAG FULL', text: `Need ${n} free slot${n > 1 ? 's' : ''} (you have ${free}). Scrap some gear first.`, ok: 'OK' });
      return;
    }
    app.persist();
    openCrateReveal(r.items, { kind, onDone: rerender, onAgain: () => open(kind, n) });
  };
  const nugC = CRATES.nugget, goldC = CRATES.gold;
  const goldCost = Eco.crateCost(s, 'gold', 1);
  const nug = el('div', { class: 'crate-card' }, [
    el('div', { class: 'crate-h' }, [icon('crate', 3, 'px-canvas crate-art'), el('div', {}, [el('div', { class: 'crate-name' }, nugC.name), el('div', { class: 'muted' }, 'Rare or better most pulls. Pity included.')])]),
    oddsTable(Eco.crateOdds(s, 'nugget')),
    el('div', { class: 'pity' }, [
      el('div', { id: 'pity-epic' }, `EPIC+ GUARANTEED IN ${P.epicIn}`),
      el('div', { id: 'pity-leg' }, `LEGENDARY+ BY PULL ${P.legHard}` + (P.soft ? ' · ODDS RISING!' : '')),
      el('div', { class: 'xp-bar pity-bar' }, [el('i', { style: { width: (s.crates.sinceLeg / PITY.hard * 100) + '%' } })]),
    ]),
    el('div', { class: 'crate-btns' }, [
      el('button', { class: 'px-btn' + (s.currency.nuggets >= nugC.cost ? ' primary' : ''), id: 'crate-n1', onClick: () => open('nugget', 1) }, ['OPEN 1 · ' + nugC.cost + ' ', nuggetIcon(1)]),
      el('button', { class: 'px-btn' + (s.currency.nuggets >= nugC.cost10 ? ' primary' : ''), id: 'crate-n10', onClick: () => open('nugget', 10) }, ['OPEN 10 · ' + nugC.cost10 + ' ', nuggetIcon(1)]),
    ]),
  ]);
  const gold = el('div', { class: 'crate-card' }, [
    el('div', { class: 'crate-h' }, [icon('dusty', 3, 'px-canvas crate-art'), el('div', {}, [el('div', { class: 'crate-name' }, goldC.name), el('div', { class: 'muted' }, 'Cheap and dusty. No pity.')])]),
    oddsTable(goldC.odds),
    el('div', { class: 'pity muted' }, `Price grows with Bounty Level. Bag: ${free} free.`),
    el('div', { class: 'crate-btns' }, [
      el('button', { class: 'px-btn' + (s.currency.gold >= goldCost ? ' primary' : ''), id: 'crate-g1', onClick: () => open('gold', 1) }, 'OPEN 1 · $' + fmtGold(goldCost)),
    ]),
  ]);
  return el('div', { class: 'crates-tab' }, [nug, gold]);
}
const fmtPct = (v) => (v >= 10 ? Math.round(v) : Math.round(v * 10) / 10) + '%';

/**
 * The reveal: the crate shakes while a glow flickers through rarity colours,
 * slows down and settles on the best rarity inside, then bursts open.
 * One item: big card. Ten: the best first, then all ten pop in.
 */
export function openCrateReveal(items, { kind = 'nugget', onDone, onAgain } = {}) {
  document.getElementById('crate-reveal')?.remove();
  const best = items.reduce((a, b) => (b.rarity > a.rarity || (b.rarity === a.rarity && b.uniq && !a.uniq) ? b : a), items[0]);
  const top = best.rarity;
  const glow = el('div', { class: 'cr-glow' });
  const crate = el('div', { class: 'cr-crate' }, [icon(kind === 'gold' ? 'dusty' : 'crate', 6, 'px-canvas')]);
  const stage = el('div', { class: 'cr-stage' }, [glow, crate]);
  const out = el('div', { class: 'cr-out' });
  const btns = el('div', { class: 'res-btns cr-btns' });
  const hint = el('div', { class: 'muted cr-hint' }, 'TAP TO SKIP');
  const node = el('div', { class: 'overlay cr-overlay', id: 'crate-reveal', 'data-top': String(top) }, [stage, out, btns, hint]);
  document.body.appendChild(node);
  let done = false;
  const timers = [];
  const later = (ms, f) => timers.push(setTimeout(f, ms));
  const setCol = (r) => { glow.style.setProperty('--rc', RCOL(r)); node.style.setProperty('--rc', RCOL(r)); };

  // 1) shake + flicker (accelerating), settle on the top rarity
  crate.classList.add('shake' + Math.min(3, Math.max(1, top - 1)));
  const seq = [];
  let t = 0, step = 55;
  for (let i = 0; i < 12; i++) { seq.push([t, i % (top + 1)]); t += step; step *= 1.1; }
  seq.push([t, top]);
  for (const [ms, r] of seq) later(ms, () => { setCol(r); if (r >= 2) sfx('tick'); });
  const burstAt = t + 350 + top * 120;
  later(burstAt, () => show());

  function show() {
    if (done) return;
    done = true;
    for (const id of timers) clearTimeout(id);
    setCol(top);
    node.classList.add('open', 'r' + top);
    crate.remove();
    sfx('loot' + Math.min(5, top + (best.uniq ? 1 : 0)));
    if (items.length === 1) {
      const it = items[0];
      out.replaceChildren(el('div', { class: 'cr-item' + (it.uniq ? ' uniq' : ''), style: { '--rc': RCOL(it.rarity) } }, [
        el('div', { class: 'cr-rays' }), iconCanvas(it, 5),
        el('div', { class: 'cr-name', style: { color: RCOL(it.rarity) } }, itemName(it)),
        el('div', { class: 'cr-rar' }, (it.uniq ? 'UNIQUE ' : '') + RARITY[it.rarity] + (it.firstFind ? ' · NEW IN THE CODEX!' : '')),
        it.uniq ? el('div', { class: 'det-fx' }, '★ ' + UNIQUE_BY_ID[it.uniq].text) : null,
      ]));
    } else {
      const sorted = items.slice().sort((a, b) => a.rarity - b.rarity);
      out.replaceChildren(el('div', { class: 'cr-grid' }, sorted.map((it, i) => el('div', { class: 'cr-mini' + (it.uniq ? ' uniq' : ''), style: { '--rc': RCOL(it.rarity), animationDelay: (i * 0.09) + 's' } }, [
        iconCanvas(it, 2), el('div', { class: 'loot-name' }, itemName(it)),
      ]))));
    }
    hint.remove();
    btns.replaceChildren(
      el('button', { class: 'px-btn', id: 'crate-ok', onClick: () => { sfx('click'); close(); } }, 'NICE'),
      onAgain ? el('button', { class: 'px-btn primary', id: 'crate-again', onClick: () => { sfx('click'); close(false); onAgain(); } }, 'OPEN AGAIN') : null,
    );
  }
  function close(callDone = true) { for (const id of timers) clearTimeout(id); node.remove(); if (callDone && onDone) onDone(); }
  node.addEventListener('pointerdown', (e) => { if (!done && !e.target.closest('button')) show(); });
  return { node, skip: show, close };
}

/* ---------------- pop-ups ---------------- */
/** Out of horses: countdown to the next one, or refill with nuggets. */
export function openNoHorses({ save, onRefill, onRide }) {
  document.getElementById('nohorses')?.remove();
  const s = save, timer = el('b', { id: 'nh-timer' }, fmtTime(Eco.nextHorseIn(s)));
  const m = modal({
    id: 'nohorses', title: 'OUT OF HORSES',
    body: [el('div', { class: 'nh-body' }, [icon('horse', 4), el('div', {}, [
      el('p', {}, `Every ride costs a horse. They come back one every ${HORSES.regenMs / 60000} minutes.`),
      el('p', {}, ['Next horse in ', timer]),
      el('p', { class: 'muted' }, ['Refill all for ' + HORSES.refillCost + ' ', nuggetIcon(1), ` (you have ${s.currency.nuggets}).`]),
    ])])],
    buttons: [
      { label: 'WAIT', id: 'nohorses-no', onClick: () => { sfx('back'); stop(); } },
      { label: `REFILL · ${HORSES.refillCost} NUGGETS`, id: 'nohorses-refill', primary: true, onClick: () => {
        const r = onRefill();
        if (!r.ok) { sfx('deny'); return; }
        sfx('revive'); stop(); onRide();
      } },
    ],
  });
  const iv = setInterval(() => {
    if (!m.el.isConnected) return clearInterval(iv);
    timer.textContent = fmtTime(Eco.nextHorseIn(s));
    if (Eco.tickHorses(s).n > 0) { stop(); onRide(); }
  }, 1000);
  function stop() { clearInterval(iv); m.close(); }
  return m;
}

/** "While you were away you earned $X" + COLLECT. */
export function openAway({ amount, awayMs, full, onCollect }) {
  const m = modal({
    id: 'away', title: 'WHILE YOU WERE AWAY',
    body: [el('div', { class: 'away-body' }, [icon('mug', 4), el('div', {}, [
      el('p', {}, `The Saloon kept pouring for ${fmtAway(awayMs)}.`),
      el('div', { class: 'big', id: 'away-amt' }, '$' + fmtGold(amount)),
      full ? el('p', { class: 'det-note' }, 'The till is full! Upgrade the Vault to store more.') : null,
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
  Eco.tickHorses(s);
  const max = Eco.maxHorses(s), next = Eco.nextHorseIn(s);
  return el('div', { class: 'hub-wallet' }, [
    el('span', { class: 'hw-gold', id: 'hub-gold' }, '$' + fmtGold(s.currency.gold)),
    el('span', { class: 'hw-nug', id: 'hub-nuggets' }, [nuggetIcon(2), ' ' + s.currency.nuggets]),
    el('span', { class: 'hw-horse' + (s.horses.n ? '' : ' empty'), id: 'hub-horses' }, [horseIcon(2), ` ${s.horses.n}/${max}`, next ? el('small', { id: 'hub-horse-timer' }, ' ' + fmtTime(next)) : null]),
  ]);
}
/** Called every second while the hub is open: horse timer + saloon till. */
export function tickHubTimers(app) {
  const s = app.save;
  const tEl = document.getElementById('hub-horse-timer'), hEl = document.getElementById('hub-horses');
  if (hEl) {
    const before = s.horses.n; Eco.tickHorses(s);
    if (s.horses.n !== before) return true; // re-render
    if (tEl) tEl.textContent = ' ' + fmtTime(Eco.nextHorseIn(s));
  }
  const sal = document.getElementById('saloon-amt');
  if (sal) sal.textContent = '$' + fmtGold(Eco.saloonAccrued(s));
  return false;
}
