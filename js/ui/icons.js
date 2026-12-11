// Small pixel icons for the economy UI: nugget, horse, star, saddlebag, vault,
// rank badge and the Wanted Crate. Drawn from string rows like every sprite.
import { el } from './dom.js';
import { ART } from '../data/art.js';
import { buildSprite } from '../engine/pixel.js';
import { PERK_ICONS, MUG } from '../data/sprites.js';

export const NUGGET = [
  '...yyy..',
  '..yYyyy.',
  '.yYyyyyy',
  'yyyyyyya',
  'yyyyyyaa',
  '.yyyyaa.',
  '..aaaa..',
];
export const STAR = [
  '.....yy.....',
  '.....yy.....',
  '....yYYy....',
  'yyyyyYYyyyyy',
  '.yyyYYYYyyy.',
  '..yyyYYyyy..',
  '...yyyyyy...',
  '...yyyyyy...',
  '..yyy..yyy..',
  '..yy....yy..',
  '.yy......yy.',
  '............',
];
export const BAG = [
  '....xxxx....',
  '...x....x...',
  '..xxxxxxxx..',
  '.xccccccccx.',
  'xccccyycccc.',
  'xcccyyyyccx.',
  'xccccyycccx.',
  'xccccccccccx',
  'xccccccccccx',
  'xccccccccccx',
  '.xxxxxxxxxx.',
  '............',
];
export const VAULT = [
  'kkkkkkkkkkkk',
  'kmmmmmmmmmmk',
  'kmSSSSSSSSmk',
  'kmSmmmmmmSmk',
  'kmSmkkkkmSmk',
  'kmSmkyykmSmk',
  'kmSmkyykmSmk',
  'kmSmkkkkmSmk',
  'kmSmmmmmmSmk',
  'kmSSSSSSSSmk',
  'kmmmmmmmmmmk',
  'kk........kk',
];
const HORSE_ICON = [
  '....kk.kk...',
  '...kxxkxxk..',
  '..kXxxxxxxk.',
  '.kXXxxekxxk.',
  '.kXXxxxxxxxk',
  'kXXxxxxxxxxk',
  'kXXxxxxkxxnk',
  'kXXxxxk.kkk.',
  'kXXxxxk.....',
  'kXXxxxk.....',
  '.kkkkkk.....',
  '............',
];
export const BADGE = [
  '.....yy.....',
  '....yYYy....',
  'yy.yyyyyy.yy',
  '.yyyyyyyyyy.',
  '..yyykkyyy..',
  '.yyyykkyyyy.',
  'yyyyyyyyyyyy',
  '..yyyyyyyy..',
  '..yyy..yyy..',
  '.yy......yy.',
  '............',
];
// 24x20 Wanted Crate: plank box, iron bands, WANTED poster nailed on.
export const CRATE = [
  '........................',
  '.XXXXXXXXXXXXXXXXXXXXXX.',
  'XWWWWWWWWWWWWWWWWWWWWWWX',
  'XmmmmmmmmmmmmmmmmmmmmmmX',
  'XWWWWWWWWWWWWWWWWWWWWWWX',
  'XXXXXXXXXXXXXXXXXXXXXXXX',
  'XWWWWWLLLLLLLLLLLLWWWWWX',
  'XWWWWWLkkLkLkkLkkLWWWWWX',
  'XWWWWWLLLLLLLLLLLLWWWWWX',
  'XXXXXXLLLLcccLLLLLXXXXXX',
  'XmmmmmLLLcfffcLLLLmmmmmX',
  'XWWWWWLLLLcccLLLLLWWWWWX',
  'XWWWWWLLLLLLLLLLLLWWWWWX',
  'XXXXXXLLyyyyyyyyLLXXXXXX',
  'XWWWWWLLLLLLLLLLLLWWWWWX',
  'XWWWWWWWWWWWWWWWWWWWWWWX',
  'XmmmmmmmmmmmmmmmmmmmmmmX',
  'XWWWWWWWWWWWWWWWWWWWWWWX',
  '.XXXXXXXXXXXXXXXXXXXXXX.',
  '........................',
];
// Dusty (gold) crate: same box, no poster, rope instead of iron.
export const DUSTY_CRATE = CRATE.map((r, i) => (i >= 6 && i <= 14 ? r.replace(/[Lkcfy]/g, 'W') : r).replace(/m/g, 't'));

const ICON_ROWS = { nugget: NUGGET, horse: HORSE_ICON, star: STAR, bag: BAG, vault: VAULT, badge: BADGE, mug: MUG, crate: CRATE, dusty: DUSTY_CRATE };

export function rowsFor(name) { return ICON_ROWS[name] || PERK_ICONS[name] || STAR; }
export function iconSprite(name) { return buildSprite(rowsFor(name), ART, { key: 'ui-ic-' + name }); }
export function icon(name, scale = 2, cls = 'px-canvas') {
  const spr = iconSprite(name);
  const c = el('canvas', { width: spr.w, height: spr.h, class: cls });
  c.getContext('2d').drawImage(spr.c, 0, 0);
  c.style.width = spr.w * scale + 'px'; c.style.height = spr.h * scale + 'px';
  return c;
}
export const nuggetIcon = (scale = 2) => icon('nugget', scale, 'px-canvas ic-nugget');
export const horseIcon = (scale = 2) => icon('horse', scale, 'px-canvas ic-horse');
export const starIcon = (scale = 2) => icon('star', scale, 'px-canvas ic-star');
