// The casino: blackjack for gold. Bet within the table limit (it grows with your
// furthest stop), DEAL, then HIT / STAND / DOUBLE. A win pays 2x the bet back,
// a blackjack 2.5x, a push returns it. Walking away mid-hand stands for you.
import { el } from './dom.js';
import { sfx } from '../engine/audio.js';
import * as Eco from '../meta/economy.js';
import { fmtGold } from './ecoui.js';

let hand = null;           // the hand on the table (meta/economy bjDeal state)
let bet = 0;               // last bet (kept between hands)

const SUIT = { S: '♠', H: '♥', D: '♦', C: '♣' };
const RESULT = { blackjack: 'BLACKJACK!', win: 'YOU WIN!', push: 'PUSH', lose: 'DEALER WINS', bust: 'BUST!' };

function cardEl(c, hidden = false, i = 0) {
  if (hidden) return el('div', { class: 'bj-card back', style: { animationDelay: i * 0.08 + 's' } });
  const red = c.s === 'H' || c.s === 'D';
  return el('div', { class: 'bj-card' + (red ? ' red' : ''), style: { animationDelay: i * 0.08 + 's' } }, [
    el('b', {}, c.r), el('span', {}, SUIT[c.s]), el('i', {}, SUIT[c.s]),
  ]);
}

/** Leaving the table with cards out: stand (the hand plays out and pays). */
export function casinoLeave(app) {
  if (hand && !hand.done) { Eco.bjStand(app.save, hand); app.persist(); }
  hand = null;
}
/** Tests / debug. */
export const casinoState = () => hand;

export function casinoTab(app, rerender) {
  const s = app.save, lim = Eco.tableLimit(s), gold = s.currency.gold;
  if (!bet) bet = lim.min;
  bet = Math.max(lim.min, Math.min(lim.max, bet));
  const live = hand && !hand.done;
  const dealerCards = hand ? hand.dealer.map((c, i) => cardEl(c, live && i === 1, i)) : [];
  const playerCards = hand ? hand.player.map((c, i) => cardEl(c, false, i)) : [];
  const dVal = hand ? (live ? Eco.handValue([hand.dealer[0]]) + ' + ?' : String(Eco.handValue(hand.dealer))) : '';
  const pVal = hand ? String(Eco.handValue(hand.player)) : '';
  const act = (fn, snd) => () => { if (!hand) return; fn(s, hand); sfx(hand.done ? resultSfx(hand) : snd); app.persist(); rerender(); };
  const setBet = (v) => { sfx('click'); bet = Math.max(lim.min, Math.min(lim.max, Math.floor(v))); rerender(); };
  let controls;
  if (live) {
    controls = el('div', { class: 'bj-btns' }, [
      el('button', { class: 'px-btn primary', id: 'bj-hit', onClick: act(Eco.bjHit, 'tick') }, 'HIT'),
      el('button', { class: 'px-btn primary', id: 'bj-stand', onClick: act(Eco.bjStand, 'click') }, 'STAND'),
      el('button', { class: 'px-btn', id: 'bj-double', disabled: Eco.canDouble(s, hand) ? null : true, onClick: act(Eco.bjDouble, 'coin') }, `DOUBLE $${fmtGold(hand.bet)}`),
    ]);
  } else {
    const can = gold >= bet;
    controls = el('div', { class: 'bj-bet' }, [
      el('div', { class: 'bj-chips' }, [
        el('button', { class: 'px-btn small-btn', id: 'bj-min', onClick: () => setBet(lim.min) }, 'MIN'),
        el('button', { class: 'px-btn small-btn', id: 'bj-half', onClick: () => setBet(bet / 2) }, '½'),
        el('b', { class: 'bj-amt', id: 'bj-amt' }, '$' + fmtGold(bet)),
        el('button', { class: 'px-btn small-btn', id: 'bj-dbl', onClick: () => setBet(bet * 2) }, '×2'),
        el('button', { class: 'px-btn small-btn', id: 'bj-max', onClick: () => setBet(Math.min(lim.max, Math.max(lim.min, gold))) }, 'MAX'),
      ]),
      el('button', { class: 'px-btn big' + (can ? ' primary' : ''), id: 'bj-deal', disabled: can ? null : true, onClick: () => {
        const h = Eco.bjDeal(s, bet);
        if (!h.ok) { sfx('deny'); return; }
        hand = h; sfx(h.done ? resultSfx(h) : 'spin'); app.persist(); rerender();
      } }, can ? 'DEAL' : 'NOT ENOUGH GOLD'),
    ]);
  }
  const res = hand && hand.done ? el('div', { class: 'bj-result r-' + hand.result, id: 'bj-result' }, [
    el('b', {}, RESULT[hand.result]),
    el('span', {}, hand.paid > hand.bet ? `+$${fmtGold(hand.paid - hand.bet)}` : hand.paid === hand.bet ? 'BET BACK' : `-$${fmtGold(hand.bet)}`),
  ]) : null;
  return el('div', { class: 'casino-tab' }, [
    el('div', { class: 'bj-table', id: 'bj-table' }, [
      el('div', { class: 'bj-side' }, [el('div', { class: 'bj-lbl' }, ['DEALER ', el('b', { id: 'bj-dval' }, dVal)]), el('div', { class: 'bj-hand', id: 'bj-dealer' }, dealerCards)]),
      res || el('div', { class: 'bj-mid' }, hand ? `BET $${fmtGold(hand.bet)}` + (hand.doubled ? ' · DOUBLED' : '') : 'BLACKJACK PAYS 3 TO 2 · DEALER STANDS ON 17'),
      el('div', { class: 'bj-side' }, [el('div', { class: 'bj-lbl' }, ['YOU ', el('b', { id: 'bj-pval' }, pVal)]), el('div', { class: 'bj-hand', id: 'bj-player' }, playerCards)]),
    ]),
    controls,
    el('div', { class: 'muted bj-note' }, `TABLE LIMIT $${fmtGold(lim.min)}–$${fmtGold(lim.max)} (grows with your furthest stop) · WIN PAYS 2×, BLACKJACK 2.5×`),
  ]);
}
const resultSfx = (h) => (h.result === 'blackjack' ? 'jackpot' : h.result === 'win' ? 'coin' : h.result === 'push' ? 'click' : 'deny');
