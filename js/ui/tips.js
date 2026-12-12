// Onboarding: a short pop-up tip the first time you see each part of the game.
// Each tip shows once (saved in save.tutorial.tips). Settings > SHOW TIPS AGAIN resets them.
// Saves from before tips existed (runs already played) start with them all marked seen.
import { el, modal } from './dom.js';
import { icon } from './icons.js';
import { sfx } from '../engine/audio.js';

export const TIPS = {
  // hub tabs
  'hub-map': { icon: 'badge', title: 'THE MAP', lines: [
    'Tap a stop to ride there, then RIDE OUT. Beat it to unlock the next one.',
    'Six areas, five bounties each, then the area boss. Enemies and loot get stronger the higher you go.',
    'Beaten stops can be ridden again for loot. Town (at the bottom) has your gear, upgrades, crates and the shop.'] },
  'hub-town': { icon: 'mug', title: 'DUSTY GULCH', lines: [
    'Walk up to a spot: the trunk is your GEAR, the bar is the Saloon TILL, cards are CRATES,',
    'the trader is the SHOP and the wanted board has UPGRADES.',
    'Out the doors to get back to the map.'] },
  'hub-quests': { icon: 'scroll', title: 'QUESTS', lines: [
    'Daily and weekly quests, the weekly event, the daily login calendar, trophies and the Codex.'] },
  'hub-till': { icon: 'mug', title: 'SALOON TILL', lines: [
    'The Saloon earns gold while you are away. COLLECT it here.'] },
  'hub-gear': { icon: 'bag', title: 'GEAR', lines: [
    'Loot you find in runs lands in your saddlebag.',
    'Tap an item to compare it with what you wear, then EQUIP or SCRAP it for gold.',
    'Favorite your best pieces so you never scrap them by accident.'] },
  'hub-upgrades': { icon: 'star', title: 'UPGRADES', lines: [
    'Spend gold on permanent upgrades. They count in every run.',
    'Beat Hollow Jack and you can Ride Into Legend: start the map over for 10 Legend stars and permanent boosts.'] },
  'hub-crates': { icon: 'crate', title: 'CRATES', lines: [
    'Dusty Crates cost gold. Wanted Crates cost nuggets and roll rarer gear.',
    'Wanted Crates give an Epic or better at least every 10 pulls.'] },
  'hub-pass': { icon: 'ticket', title: 'TRAIL PASS', lines: [
    'Runs and quests earn Pass XP. Every tier has a free reward.',
    'Unlock Premium with nuggets for a second, better reward on every tier.'] },
  'hub-shop': { icon: 'gift', title: 'SHOP', lines: [
    'A free gift every few hours, plus a limited offer that changes every 6 hours.',
    'Streak Freezes live here too: they save your streak if you miss a day.'] },
  // in a run
  levelup: { icon: 'star', title: 'LEVEL UP!', lines: [
    'Pick 1 of 3 perks. They stack up for the rest of this bounty.',
    'Rarer cards are stronger. Check the label at the top of each card.'] },
  elite: { icon: 'coins', title: 'ELITE!', lines: [
    'Elites glow, hit harder and take more shots.',
    'Take them down: they always drop a pile of gold and a shot at gear.'] },
  golden: { icon: 'nugget', title: 'GOLDEN BANDIT!', lines: [
    'He runs, he does not fight. Catch him before he escapes.',
    'He drops nuggets and guaranteed gear.'] },
  saloon: { icon: 'mug', title: 'THE SALOON', lines: [
    'Walk up to things to shop with the gold from this run:',
    'BAR heals you · CARDS for a mystery prize · TRADER sells perks · SADDLEBAG swaps in gear you found.',
    'Walk out the doors when you are ready to ride on.'] },
};

let ctx = { getSave: () => null, persist: () => {} };
export function initTips(c) { ctx = c; }
/** Tests: no tips at all (localStorage 'deadeye.notips' = '1'). */
const off = () => { try { return localStorage.getItem('deadeye.notips') === '1'; } catch { return false; } };

export function tipSeen(save, id) { const t = save && save.tutorial && save.tutorial.tips; return !!(t && (t[id] || t.veteran)); }
/** Settings: show every tip again. */
export function resetTips(save) { save.tutorial.tips = {}; }

/**
 * Show tip `id` if it hasn't been seen. Marks it seen right away.
 * @param {string} id
 * @param {() => void} [onClose]
 * @returns {{el:HTMLElement, close:() => void}|null} null when nothing was shown
 */
export function showTip(id, onClose) {
  const T = TIPS[id], s = ctx.getSave();
  if (!T || !s || off() || tipSeen(s, id) || document.getElementById('tip-pop')) return null;
  s.tutorial.tips = { ...(s.tutorial.tips || {}), [id]: Date.now() };
  ctx.persist();
  sfx('click');
  let closed = false;
  const close = () => {
    if (closed) return; closed = true;
    window.removeEventListener('keydown', keys, true);
    m.el.remove(); sfx('click');
    if (onClose) onClose();
  };
  const keys = (e) => { if (['Enter', 'Space', 'Escape', 'NumpadEnter'].includes(e.code)) { e.preventDefault(); e.stopPropagation(); close(); } };
  const m = modal({
    id: 'tip-pop', title: T.title,
    body: el('div', { class: 'tip-body' }, [icon(T.icon, 3), el('div', {}, T.lines.map((l) => el('p', {}, l)))]),
    buttons: [{ label: 'GOT IT', id: 'tip-ok', primary: true, onClick: close }],
  });
  m.el.classList.add('tip-back');
  window.addEventListener('keydown', keys, true);
  return { el: m.el, close };
}
