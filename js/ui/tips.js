// Onboarding: a short pop-up tip the first time you see each part of the game.
// Each tip shows once (saved in save.tutorial.tips). Settings > SHOW TIPS AGAIN resets them.
// Saves from before tips existed (runs already played) start with them all marked seen.
import { el, modal } from './dom.js';
import { icon } from './icons.js';
import { sfx } from '../engine/audio.js';

export const TIPS = {
  // hub
  'hub-map': { icon: 'badge', title: 'THE MAP', lines: [
    'Tap a stop to ride there, then RIDE OUT. Beat it to unlock the next one.',
    'Six areas: two bounties each, then the area boss. Enemies and loot get stronger the higher you go.',
    'Beaten stops can be ridden again for loot. Tap the town at the bottom to visit Dusty Gulch.'] },
  'hub-town': { icon: 'sheriff', title: 'DUSTY GULCH', lines: [
    'Walk into a building: the GOLD MINE earns gold, the GEAR SHOP is where you wear and scrap gear,',
    'the BLACKSMITH upgrades gear, the CASINO deals blackjack and the SHERIFF runs Ride Into Legend.',
    'Your 3 daily quests are on the QUEST BOARD in the square. The TRAIL sign at the west end goes back to the map.'] },
  'hub-rewards': { icon: 'scroll', title: 'REWARDS', lines: [
    'Claim your daily login reward. Days 3 and 7 of the calendar also give a Streak Freeze.',
    'Daily quests are on the QUEST BOARD in town.'] },
  'hub-quests': { icon: 'scroll', title: 'QUEST BOARD', lines: [
    'Three WANTED posters a day: finish them on your rides, then come back here to claim the gold.',
    'Finish all 3 for a bonus. New quests every day.'] },
  'hub-mine': { icon: 'pick', title: 'GOLD MINE', lines: [
    'The mine digs gold all the time, even while you are away. COLLECT it here.',
    'It digs faster the further you get on the map. Hire a Foreman and buy Ore Carts to dig more and store more.'] },
  'hub-gearshop': { icon: 'bag', title: 'GEAR SHOP', lines: [
    'Loot you find in runs ends up here. Tap an item to compare it, then EQUIP it.',
    'Drag gear onto the trash can to scrap it for gold, or tap the trash can to pick many at once.',
    'Favorite your best pieces so you never scrap them by accident.'] },
  'hub-smith': { icon: 'flame', title: 'BLACKSMITH', lines: [
    'Put any piece of gear on the anvil and pay gold to raise it one +, up to +10.',
    'Each + adds 10% to every stat on it. It never fails. Scrap an upgraded piece and you get half the gold back.'] },
  'hub-casino': { icon: 'cards', title: 'CASINO', lines: [
    'Blackjack: get closer to 21 than the dealer without going over. The dealer stands on 17.',
    'A win pays 2x your bet, a blackjack pays 2.5x. The table limit grows as you ride further.'] },
  'hub-sheriff': { icon: 'star', title: "SHERIFF'S OFFICE", lines: [
    'Beat Hollow Jack and you can Ride Into Legend here: start over for Legend stars, then pick a heat for the new trip.',
    'Stars buy abilities you keep forever. Bring 1 into runs: it gets a button next to DASH (E on a keyboard).',
    'Gold goes into your gear now: see the Blacksmith next door.'] },
  // in a run
  levelup: { icon: 'star', title: 'LEVEL UP!', lines: [
    'Pick 1 of 3 perks, or level up one you hold (max Lv 5, 6 slots). GOLD cards give +2 levels.',
    'Your perks carry through the whole area: bounty 1, bounty 2, then the boss.'] },
  waves: { icon: 'badge', title: 'WAVES', lines: [
    'Each bounty is 5 waves. The whole wave comes at once: the counter shows how many are left.',
    'Level up during a wave and you pick your perk in the break after it (15 seconds a pick). Clear wave 5 to win.'] },
  elite: { icon: 'coins', title: 'ELITE!', lines: [
    'Elites glow, hit harder and take more shots.',
    'Take them down: they always drop a pile of gold and a shot at gear.'] },
  golden: { icon: 'coins', title: 'GOLDEN BANDIT!', lines: [
    'He runs, he does not fight. Catch him before he escapes.',
    'He drops a pile of gold and guaranteed gear.'] },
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
