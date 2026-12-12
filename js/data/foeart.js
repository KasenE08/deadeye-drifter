// Sprites for the 18 map enemies and the 6 bosses (3 looks each). Same format
// as sprites.js: rows of material letters; the engine shades, outlines and grades.
// FOE_ART[id] = { mats, outline?, sets: { walk, ...state frames } }
// BOSS_ART[id] = [phase1, phase2, phase3], each { mats, sets }
import { withRows, shiftDown } from '../engine/pixel.js';
import * as SP from './sprites.js';

/* ---------- helpers ---------- */
class G {
  constructor(w, h) { this.w = w; this.h = h; this.a = Array.from({ length: h }, () => Array(w).fill('.')); }
  p(x, y, c) { if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.a[y][x] = c; return this; }
  r(x, y, w, h, c) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.p(i, j, c); return this; }
  rows(y0, x0, list) { list.forEach((s, j) => { for (let i = 0; i < s.length; i++) if (s[i] !== '.') this.p(x0 + i, y0 + j, s[i]); }); return this; }
  ell(cx, cy, rx, ry, c) { for (let y = -ry; y <= ry; y++) for (let x = -rx; x <= rx; x++) if ((x * x) / (rx * rx) + (y * y) / (ry * ry) <= 1.05) this.p(cx + x, cy + y, c); return this; }
  line(x0, y0, x1, y1, c, th = 1) { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1); for (let i = 0; i <= n; i++) this.r(Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n), th, th, c); return this; }
  swap(from, to) { for (const row of this.a) for (let i = 0; i < row.length; i++) if (row[i] === from) row[i] = to; return this; }
  out() { return this.a.map((r) => r.join('')); }
}
const grid = (rows) => { const g = new G(Math.max(...rows.map((r) => r.length)), rows.length); g.rows(0, 0, rows); return g; };
const padTo = (rows, w) => rows.map((r) => r.padEnd(w, '.'));
const C = SP.COWBOY;

/* ================= SUNDOWN DESERT ================= */
const BANDIT = { mats: SP.BANDIT_MATS, sets: { walk: SP.BANDIT.walk, idle: SP.BANDIT.idle, shoot: SP.BANDIT.shoot } };
const COYOTE = { sets: { walk: SP.COYOTE.walk, crouch: SP.COYOTE.idle, leap: [SP.COYOTE.walk[1]] } };
const DAN = { mats: SP.DAN_MATS, sets: { walk: SP.DAN.walk, idle: SP.DAN.idle, shoot: SP.DAN.shoot, bundle: [withRows(SP.DAN.shoot[0], { 1: '.................RYR..', 2: '................RRRRR.', 3: '.........hhhh...RRRRR.', 4: '........hhhhhh...RRR..' })] } };

/* ================= RED ROCK CANYON ================= */
const ARMA = [
  '......SSSSSSS.........',
  '....SSTSSTSSTSS.......',
  '...STSSTSSTSSTSS......',
  '..SSSSSSSSSSSSSSSQQ...',
  '.STSSTSSTSSTSSTSQkQQ..',
  'QSSSSSSSSSSSSSSSQQQQq.',
  '.SSSSSSSSSSSSSSSS.QQ..',
];
const ARMA_L = [
  ['...QQ.QQ.....QQ.QQ....', '...nn.nn.....nn.nn....'],
  ['..QQ...QQ...QQ...QQ...', '..nn...nn...nn...nn...'],
];
function armaBall(rot) {
  const g = new G(13, 13).ell(6, 6, 6, 6, 'S');
  for (let k = 0; k < 4; k++) { const a = rot + k * Math.PI / 4; for (let t = -6; t <= 6; t++) { const x = Math.round(6 + Math.cos(a) * t), y = Math.round(6 + Math.sin(a) * t); if ((x - 6) ** 2 + (y - 6) ** 2 <= 30) g.p(x, y, 'T'); } }
  return g.out();
}
const ARMA_WALK = ARMA_L.map((l) => padTo([...ARMA, ...l, '......................'], 22));
const ARMADILLO = {
  mats: { S: '#8f8a96', T: '#5e5866', Q: '#d9a08a', q: '#f08a9a', n: '#2a1a14' },
  sets: {
    walk: ARMA_WALK,
    kick: [withRows(ARMA_WALK[0], { 7: '...QQ.QQ.....QQ.QQQ...', 8: '...nn.nn.....nn...n...' })],
    curl: [padTo(['', '', ...armaBall(0).map((x) => '....' + x)].slice(0, 10), 22)],
    roll: [0, 0.4, 0.8, 1.2].map((r) => padTo(['.....', ...armaBall(r).map((x) => '....' + x)], 22)),
  },
};

// Rattler ~18x9: small sandy rattlesnake with brown diamonds.
function rattler(phase, pose = 'slither') {
  const g = new G(18, 9);
  if (pose === 'slither') {
    for (let x = 2; x <= 12; x++) {
      const yc = 6 + Math.round(Math.sin(x * 0.7 + phase) * 1.2 * Math.min(1, (x - 1) / 4));
      const th = x < 4 ? 1 : 2;
      for (let t = 0; t < th; t++) g.p(x, yc - t, 'g');
      if (th === 2 && (x + Math.round(phase * 2)) % 3 === 0) g.p(x, yc - 1, 'l');
    }
    const ry = 6 + Math.round(Math.sin(2 * 0.7 + phase) * 0.3);
    g.p(0, ry, 't').p(1, ry, 't').p(0, ry - 1, 't');
    g.p(12, 4, 'g').p(13, 4, 'g').p(13, 3, 'g');
    g.rows(2, 13, ['.ggg.', 'ggegq', 'ggg..']);
  } else if (pose === 'coil') {
    g.ell(8, 6, 5, 2, 'g').ell(8, 6, 3, 1, 'l').p(6, 5, 'g').p(10, 7, 'g');
    g.p(3, 3, 't').p(3, 2, 't').p(4, 1, 't').p(3, 4, 'g');                // rattle up, shaking
    g.line(11, 5, 12, 2, 'g', 1).rows(0, 12, ['.ggg.', 'ggegq', '.gg..']);
  } else { // rear: neck up, mouth open
    g.ell(7, 7, 5, 1, 'g').p(5, 7, 'l').p(9, 7, 'l').p(1, 7, 't').p(0, 6, 't');
    g.line(11, 6, 12, 2, 'g', 2).rows(0, 12, ['.ggg..', 'ggegg.', 'gg..qq', 'ggg...']);
  }
  return g.out();
}
const RATTLER = {
  mats: { g: '#c9a26a', l: '#6a4626', t: '#efe0b8', e: '#1a1010', q: '#ef5d7a' },
  sets: { walk: [0, 1.5, 3, 4.5].map((p) => rattler(p)), coil: [rattler(0, 'coil')], rear: [rattler(0, 'rear')] },
};

// Canyon Sniper 28x23: tank bandito in a sombrero + poncho with a long rifle.
const SOMBRERO = {
  0: '..........hh..........', 1: '.........hhhh.........', 2: '........hjjjjh........',
  3: '..hhhhhhhhhhhhhhhhhh..', 4: '...hhhhhhhhhhhhhhhh...', 7: '........skkkks........',
};
const PONCHO = {
  9: '.......cccccccc.......', 10: '......ccRRRRRRcc......', 11: '.....cccccccccccc.....',
  12: '....ccRRRRRRRRRRcc....', 13: '....cccccccccccccc....', 14: '.....s.pppppppp.s.....', 15: '......ccppppppcc......',
};
const sniperBase = (f) => padTo(withRows(f, { ...SOMBRERO, ...PONCHO }), 28);
const RIFLE_REST = { 5: '.......kssssss....x...', 6: '.......ksssses...x....', 7: '........skkkks..x.....', 8: '.........rrrr..m......', 9: '.......cccccccmm......', 10: '......ccRRRRRmcc......' };
const SNIPER_AIM = padTo(withRows(sniperBase(C.idle[0]), { 11: '.....cccccccccccxxxmmmmmmmm.', 12: '....ccRRRRRRRRRRsxm.........' }), 28);
const SNIPER = {
  mats: { h: '#d0a85a', j: '#9a2a22', c: '#a0582e', R: '#e3b542', p: '#4a3a2a', P: '#3a2c20', r: '#9a2a22', x: '#6a3e1e' },
  sets: {
    walk: C.walk.map((f) => padTo(withRows(sniperBase(f), RIFLE_REST), 28)),
    idle: C.idle.map((f) => padTo(withRows(sniperBase(f), RIFLE_REST), 28)),
    aim: [SNIPER_AIM],
  },
};

/* ================= HOLLOW CREEK ================= */
const WISP = [
  ['......cccccccccc......', '.......cccccccc.......', '.......c.cccc.c.......', '........c.cc.c........', '.........c..c.........', '..........cc..........', '......................'],
  ['......cccccccccc......', '.......cccccccc.......', '......c..cccc..c......', '.......c..cc..c.......', '........c.cc.c........', '.........c..c.........', '......................'],
];
const phantomTop = (f) => withRows(f.slice(0, 16), { 6: '.......ksssEsE........', 7: '........ssssss........' });
const PHANTOM = {
  mats: { h: '#cfe6dc', j: '#7dffb0', s: '#e6fff4', k: '#a8c8bc', r: '#7dffb0', c: '#a6c6bc', w: '#e8fff8', a: '#7a9a90', y: '#7dffb0', p: '#9ab8b0', m: '#d8f0ea', x: '#9ab8b0', E: '#7dffb0' },
  outline: '#1f5a46',
  sets: { walk: WISP.map((w, i) => [...phantomTop(C.idle[i % 2]), ...w]), shoot: C.shoot.map((f, i) => [...phantomTop(f), ...WISP[i % 2]]) },
};

function crawler(arm) {
  const g = new G(24, 12);
  g.rows(0, 0, [
    '...................kk...',
    '.................ssssk..',
    '................sYssYs..',
    '................sssss0..',
    '.......ccccccccc0s0s....',
    '.....cccccwwwcccc.......',
    '....cccccwwwcccccc......',
    '...pppccccccccccc.......',
    '..pppp..ccc..cc.........',
    '.pp.....................',
    'BB......................',
  ]);
  const hand = arm ? [[17, 6], [18, 7], [19, 8], [20, 9], [21, 9]] : [[17, 7], [18, 8], [19, 9], [19, 10], [20, 10]];
  hand.forEach(([x, y]) => g.p(x, y, 's'));
  const back = arm ? [[9, 9], [9, 10], [10, 11]] : [[13, 9], [13, 10], [14, 11]];
  back.forEach(([x, y]) => g.p(x, y, 's'));
  return g.out();
}
const MOUND = (h, w = 24, hh = 12) => { const g = new G(w, hh); g.ell(w >> 1, hh - 1, (w >> 1) - 2, 4, 'D').ell(w >> 1, hh - 1, (w >> 1) - 5, 2, 'H'); if (h) g.r((w >> 1) + 2, hh - 1 - h, 1, h, 's').r((w >> 1) + 1, hh - 2 - h, 3, 1, 's'); return g.out(); };
const CRAWLER = {
  mats: { s: '#8fa070', k: '#3a3a2a', c: '#3e3448', w: '#7a6a7a', p: '#2e2836', B: '#1e1a20', Y: '#f2f060', D: '#5e4634', H: '#7e6248' },
  sets: { walk: [crawler(0), crawler(1)], rise: [MOUND(0), MOUND(2), MOUND(4)], reach: [crawler(1)] },
};

// Gravedigger 26x26: hunched brute, flat cap, dirty apron, long shovel.
function digger(pose = 'walk', step = 0) {
  const g = new G(28, 26);
  g.r(9, 3, 9, 2, 'h').r(8, 5, 12, 1, 'h').r(18, 5, 2, 1, 'j');                            // flat cap + brim
  g.r(9, 6, 8, 5, 's').p(14, 7, 'k').p(15, 7, 'k').r(9, 9, 8, 2, 'j').p(13, 9, 's');          // head, eyes, stubble
  g.ell(12, 15, 8, 5, 'c').r(5, 12, 4, 3, 'c');                                              // hunched back + shoulders
  g.r(10, 13, 8, 9, 'w').r(10, 13, 8, 1, 'L').p(12, 17, 'a').p(15, 19, 'a').p(11, 20, 'a');   // apron (dirty)
  g.r(7, 20, 3, 2, 'c').r(18, 20, 2, 2, 'c');
  const L = step ? [[9, 21, 4], [15, 22, 3]] : [[10, 22, 3], [14, 21, 4]];
  for (const [x, y, h] of L) g.r(x, y, 3, h, 'p').r(x - 1, y + h, 4, 1, 'B');
  if (pose === 'walk') {                                                                       // shovel over the shoulder
    g.line(4, 4, 18, 16, 'x', 1).r(1, 1, 4, 4, 'm').r(2, 0, 2, 1, 'm');
    g.r(17, 14, 3, 3, 's');
  } else if (pose === 'swing') {                                                               // shovel swung out front
    g.line(16, 14, 24, 14, 'x', 1).r(24, 11, 3, 7, 'm').r(27, 13, 1, 3, 'm');
    g.r(15, 13, 3, 3, 's').r(19, 13, 2, 3, 's');
  } else {                                                                                     // stab: shovel driven down
    g.line(21, 9, 21, 22, 'x', 1).r(20, 22, 3, 4, 'm');
    g.r(19, 12, 3, 3, 's').r(20, 16, 2, 2, 's');
  }
  return g.out();
}
const DIGGER = {
  mats: { h: '#3a342e', j: '#5a4a3c', s: '#b8a890', k: '#1a1010', c: '#4a4038', w: '#a89a7a', L: '#c8bca0', a: '#6a5a40', p: '#3a3430', B: '#221c18', x: '#7a4b2a', m: '#8a8f9a' },
  sets: { walk: [digger('walk', 0), digger('walk', 1)], swing: [digger('swing')], stab: [digger('stab')] },
};

/* ================= THE OLD MINE ================= */
const BAT_UP = ['K..............K', 'KK............KK', '.KKK...KK...KKK.', '..KKKKKKKKKKKK..', '....KKEKKEKK....', '......KKKK......', '.......KK.......', '................'];
const BAT_DN = ['................', '......K..K......', '.....KKKKKK.....', '...KKKEKKEKKK...', '.KKKKKKKKKKKKKK.', 'KK.KK.KKKK.KK.KK', 'K..K...KK...K..K', '................'];
const BAT_SCREECH = ['K..............K', 'KK....KKKK....KK', '.KKKKKKKKKKKKKK.', '..KKKKEKKEKKKK..', '....KKKkkKKK....', '......KkkK......', '.......KK.......', '................'];
const BAT = { mats: { K: '#4a3460' }, sets: { walk: [BAT_UP, BAT_DN], screech: [BAT_SCREECH] } };

const HELMET = { 0: '......................', 1: '.........hhhh.........', 2: '........hhhhhhF.......', 3: '........hhhhhhFF......', 4: '.......hhhhhhhh.......', 7: '........kkkkkk........', 8: '.........kkkk.........' };
const PICK_REST = { 13: '.....ccaaaayaaacc..x..', 14: '.....s.cppppppc.sx....', 15: '......ccppppppccx.....', 16: '......ccPP..ppccm.....' };
const PICK_UP = { 0: '...............mmmm...', 1: '.........hhhh..xm.m...', 2: '........hhhhhhFx....m.', 3: '........hhhhhhFx......', 4: '.......hhhhhhhhx......', 9: '.......crrrrrrcs......', 10: '......ccwwwrwwcs......' };
const MINER = {
  mats: { h: '#d0a83a', F: '#ffe27a', k: '#7a4a2a', c: '#b0402a', w: '#d06a4a', p: '#3e5a8a', P: '#2e4470', a: '#3e5a8a', y: '#c9c9c9', x: '#7a4b2a', D: '#4e3e36', H: '#6e5a4c', s: '#e8a87c' },
  sets: {
    walk: C.walk.map((f) => withRows(withRows(f, HELMET), PICK_REST)),
    swing: [withRows(withRows(C.idle[0], HELMET), PICK_UP)],
    under: [MOUND(0, 22, 12).map((r, i) => (i === 7 ? '..........hhF.........' : r)), MOUND(0, 22, 12)],
  },
};

// Rock Golem 30x30: stone hulk with gold ore veins and a busted lantern in its shoulder.
function golem(pose = 'walk', step = 0) {
  const g = new G(30, 30);
  const up = pose === 'stomp', dn = pose === 'slam';
  g.ell(15, 16, 10, 8, 'D').ell(15, 12, 8, 4, 'H');                                           // torso
  g.ell(15, 6, 4, 3, 'D').p(14, 6, 'Y').p(17, 6, 'Y');                                         // head + glowing eyes
  g.line(8, 13, 21, 19, 'Y').line(12, 20, 19, 15, 'Y').p(10, 17, 'Y').p(20, 12, 'Y');         // ore veins
  g.r(5, 6, 4, 5, 'm').r(6, 7, 2, 3, 'F').p(8, 5, 'm');                                        // lantern stuck in the shoulder
  if (up) { g.ell(6, 3, 3, 3, 'D').ell(24, 3, 3, 3, 'D').r(5, 5, 3, 8, 'D').r(22, 5, 3, 8, 'D'); }
  else if (dn) { g.ell(4, 25, 4, 3, 'D').ell(26, 25, 4, 3, 'D').r(3, 15, 3, 9, 'D').r(25, 15, 3, 9, 'D'); }
  else if (pose === 'throw') { g.ell(4, 18, 3, 4, 'D').ell(25, 3, 3, 3, 'D').r(23, 5, 3, 9, 'D').ell(25, 0, 2, 1, 'o'); }
  else { g.ell(4, 18 + step, 3, 4, 'D').ell(26, 18 - step, 3, 4, 'D'); }
  const L = step ? [[9, 23, 6], [17, 24, 5]] : [[9, 24, 5], [17, 23, 6]];
  for (const [x, y, h] of L) g.r(x, y, 5, h, 'D').r(x, y + h - 1, 5, 1, 'o');
  return g.out();
}
const GOLEM = {
  mats: { D: '#7a7470', H: '#9a948c', o: '#4a4440', Y: '#ffd23a', m: '#5a5a62', F: '#ffb347' },
  sets: { walk: [golem('walk', 0), golem('walk', 1)], throw: [golem('throw')], stomp: [golem('stomp')], slam: [golem('slam')] },
};

/* ================= BLACK WATER BAYOU ================= */
const STRAW = { 0: '......................', 1: '.........hhhh.........', 2: '........hhhhhh........', 3: '........jjjjjj........', 4: '....h.hhhhhhhhhh.h....', 7: '........kkkkkk........', 8: '.........kkkk.........' };
const OVERALLS = { 9: '.......cppcppc........', 10: '......ccpppppcc.......', 11: '.....cccpppppccc......', 12: '.....cccpppppccc......', 13: '.....ccppppyppcc......' };
const JUG = { 13: '.....ccppppyppcc.XX...', 14: '.....s.ppppppp.sXXX...', 15: '......ccppppppccXXX...', 16: '......ccPP..ppcc......' };
const SWIG = { 4: '....h.hhhhhhhhhh.h....', 5: '.......ksssssXX.......', 6: '.......kssssXXXX......', 7: '........kkkkXXXF......', 8: '.........kkkkk........', 9: '.......cppcppcs.......' };
const moon = (f, x) => withRows(withRows(withRows(f, STRAW), OVERALLS), x);
const MOONSHINER = {
  mats: { h: '#d9c36a', j: '#9a7a3a', k: '#b8b0a0', c: '#c8b89a', w: '#c8b89a', p: '#3e6a8a', P: '#2e5070', a: '#3e6a8a', y: '#c9c9c9', X: '#9a6a3a', L: '#e8dcc8' },
  sets: {
    walk: C.walk.map((f) => moon(f, JUG)),
    swig: [moon(C.idle[0], SWIG)],
    throw: [moon(C.idle[0], { 2: '........hhhhhh...m...', 3: '........jjjjjj..mm...', 4: '....h.hhhhhhhhhhsm...', 9: '.......cppcppcs.......' })],
  },
};

// Skeeter 10x8: swamp mosquito, fat red belly, needle nose.
function skeeter(up, latch) {
  const g = new G(11, 8);
  if (up) g.r(2, 0, 3, 2, 'S').r(5, 0, 2, 2, 'S'); else g.r(1, 2, 3, 1, 'S').r(5, 2, 3, 1, 'S');
  g.ell(4, 4, 2, 1, 'q').p(2, 4, 'q').r(6, 3, 2, 2, 'K').p(7, 3, 'E');
  if (latch) g.line(8, 5, 9, 7, 'm'); else g.line(8, 4, 10, 5, 'm');
  g.p(4, 6, 'K').p(6, 6, 'K').p(3, 7, 'K').p(7, 7, 'K');
  return g.out();
}
const SKEETER = { mats: { S: '#d8e4ec', q: '#c0283a', K: '#2a2420', m: '#8a7a6a', E: '#ff5a3a' }, sets: { walk: [skeeter(true), skeeter(false)], latch: [skeeter(true, true), skeeter(false, true)] } };

function gator(step, open) {
  const g = new G(36, 10);
  g.r(3, 3, 24, 4, 'g').r(6, 2, 18, 1, 'g').r(0, 4, 4, 2, 'g').r(0, 3, 2, 1, 'g');
  for (let x = 7; x < 24; x += 3) g.p(x, 2, 'G');
  g.r(5, 6, 20, 1, 'l');
  if (!open) { g.r(26, 3, 9, 3, 'g').r(26, 6, 9, 1, 'l').p(33, 4, 'z').p(31, 4, 'z').p(29, 4, 'z'); g.r(25, 2, 3, 1, 'g').p(26, 2, 'k'); }
  else { g.line(26, 3, 34, 0, 'g', 2).r(25, 1, 3, 2, 'g').p(26, 1, 'k'); g.r(26, 5, 9, 2, 'g').r(26, 7, 9, 1, 'l'); for (let x = 28; x < 35; x += 2) { g.p(x, 4, 'z'); g.p(x - 1, 2 - Math.floor((x - 28) / 3), 'z'); } g.r(27, 4, 7, 1, 'q'); }
  const L = step ? [[7, 8], [10, 7], [19, 8], [22, 7]] : [[8, 7], [11, 8], [18, 7], [21, 8]];
  L.forEach(([x, y]) => g.r(x, 7, 2, y - 6, 'g').p(x, y + 1, 'n').p(x + 1, y + 1, 'n'));
  return g.out();
}
const GATOR = { mats: { g: '#4d6a34', G: '#6a8a46', l: '#c9c08a', z: '#f2ead8', q: '#c0485a', n: '#2a2418', L: '#9fd0c8' }, sets: { walk: [gator(0, false), gator(1, false)], open: [gator(0, true)] } };

/* ================= THE BADLANDS ================= */
// Skeleton Gunman 22x23: skeleton cowboy, tattered hat + duster, red eye sockets.
const SKULL = {
  4: '.....hhh.hhhhh.hhh....', 5: '........HHHHHH........', 6: '........HEHHEH........', 7: '........HHkHHH........', 8: '.........HkHk.........',
  10: '......ccHkHkHcc.......', 11: '.....cc.HkHkH.cc......', 12: '.....cc.HHHHH.cc......', 13: '.....c.aaaayaaa.c.....',
};
const skel = (f) => withRows(f, SKULL);
const CROSS = { 10: '......ccHkHkHcc.......', 11: '....mmccHkHkHccmm.....', 12: '...m..cmHHHHHmc..m....', 13: '.....c..mmaamm..c.....' };
const SKELETON = {
  mats: { h: '#5a4a3a', j: '#3a2a20', H: '#e6dccb', E: '#ff3b30', c: '#5a5048', w: '#5a5048', p: '#3a3430', P: '#2a2622', b: '#2a2420', B: '#1e1a18', a: '#3a2a20', s: '#e6dccb' },
  sets: { walk: C.walk.map(skel), shoot: C.shoot.map(skel), cross: [withRows(skel(C.idle[0]), CROSS)] },
};

const HELLHOUND = {
  mats: { f: '#231a1e', u: '#5a2a24', e: '#ff5a1f', n: '#120c0c' },
  sets: {
    walk: SP.COYOTE.walk.map((fr, i) => fr.map((r, y) => {
      let s = r;
      if (y === 6 && i % 2) s = s.slice(0, 6) + 'F.F' + s.slice(9);
      if (y >= 11) s = s.replace(/f(?=[^f]*$)/, 'F').replace(/f/, y === 12 ? 'Y' : 'F');
      return s;
    })),
  },
};
HELLHOUND.sets.flare = [HELLHOUND.sets.walk[0].map((r, y) => (y === 4 ? r.replace('e', 'F') : y >= 10 ? r.replace(/f/g, 'F') : r))];

function scorp(step, sting) {
  const g = new G(32, 18);
  g.ell(12, 12, 9, 3, 'S').r(4, 10, 16, 1, 'T');
  for (let x = 6; x < 20; x += 3) g.p(x, 11, 'T');
  const tail = sting ? [[4, 11], [3, 9], [3, 7], [4, 5], [6, 3], [9, 2], [12, 2], [15, 3], [18, 5]] : [[4, 11], [2, 9], [2, 6], [3, 4], [5, 2], [8, 1], [11, 1], [13, 2], [14, 4]];
  tail.forEach(([x, y], i) => g.r(x, y, 2, 2, i % 2 ? 'T' : 'S'));
  const [sx, sy] = tail[tail.length - 1]; g.r(sx + 1, sy + 2, 2, 2, 'E').p(sx + 3, sy + 3, 'E');
  g.r(20, 10, 4, 4, 'S').p(22, 10, 'k').p(23, 10, 'k');
  g.line(23, 11, 27, 9, 'S', 2).r(27, 7, 4, 2, 'S').r(27, 10, 4, 1, 'S').r(29, 9, 2, 1, 'S');
  g.line(23, 13, 28, 14, 'S', 2).r(28, 13, 3, 1, 'S').r(29, 15, 3, 1, 'S');
  for (let k = 0; k < 4; k++) { const x = 7 + k * 4 + (step && k % 2 ? 1 : 0); g.line(x, 14, x - 2 + (k % 2) * 3, 17, 'T'); }
  return g.out();
}
const SCORPION = { mats: { S: '#5a1a14', T: '#8a2a1e', E: '#ffb347', k: '#ffd27a' }, sets: { walk: [scorp(0), scorp(1)], sting: [scorp(0, true)], snap: [scorp(1)] } };

export const FOE_ART = {
  bandit: BANDIT, coyote: COYOTE, dan: DAN,
  armadillo: ARMADILLO, rattler: RATTLER, sniper: SNIPER,
  phantom: PHANTOM, crawler: CRAWLER, digger: DIGGER,
  miner: MINER, bat: BAT, golem: GOLEM,
  moonshiner: MOONSHINER, skeeter: SKEETER, gator: GATOR,
  skeleton: SKELETON, hellhound: HELLHOUND, scorpion: SCORPION,
};

/* ================= BOSSES (3 looks each) ================= */
/* --- Black Bart --- */
const BART_W = SP.BOSS_BART.walk[0], BART_S = SP.BOSS_BART.shoot[0];
const oneGun = { 21: '.....ssKKKKpppppppppKKKssmm.....', 22: '.......KKKKpppppppppKKK....m....' };
const torn = { 23: '.......KK.KppppppppK.KK.........', 24: '.......K.KKppp..pppKK.K.........', 25: '..........Kppp..ppp.K...........' };
const brimShot = { 5: '......hhhhhhhh.hhhhhhhhhh.......', 6: '.....hhhhhhhhh..hhhhhhhhh......' };
const noHat = { 1: '................................', 2: '................................', 3: '................................', 4: '................................',
  5: '...........jjjjjjjj.............', 6: '..........jjjjjjjjjj............', 8: '..........ksssEssEsk............' };
const bart = (edits, mats = {}) => ({
  mats: { ...SP.BART_MATS, ...mats },
  sets: { walk: [withRows(BART_W, edits), shiftDown(withRows(BART_W, edits), 0, 22, 1)], shoot: [withRows(BART_S, edits)] },
});
const BART_P = [
  bart({ ...oneGun }),
  bart({ ...brimShot, ...torn }),
  bart({ ...noHat, ...torn, 23: '.......K..KppppppppK..K.........' }, { j: '#2a2024' }),
];

/* --- Cannonball Kate --- */
function kateFrame({ bob = 0, recoil = 0, smoke = false, ph = 1 } = {}) {
  const g = new G(52, 32);
  const o = bob, cx = 24 - recoil;
  g.line(cx, 29, cx + 12, 22, 'X', 2).line(cx + 1, 28, cx + 12, 21, 'W', 1);
  for (let x = 0; x <= 19; x++) {
    const yc = 18 - x * 0.2, ht = x > 17 ? 3 : 2.6 - x * 0.05;
    for (let y = Math.round(yc - ht); y <= Math.round(yc + ht); y++) g.p(cx + 3 + x, y, y === Math.round(yc - ht) ? 'U' : y === Math.round(yc + ht) ? 'Q' : 'O');
  }
  g.ell(cx + 2, 18, 2, 2, 'O').p(cx, 18, 'Q');
  for (const bx of [cx + 8, cx + 14]) for (let y = 13; y <= 20; y++) if (g.a[y][bx] === 'O') g.p(bx, y, ph === 3 ? 'n' : 'Q');
  if (ph === 3) { for (const bx of [cx + 5, cx + 11, cx + 17]) for (let y = 12; y <= 21; y++) if ('OUQ'.includes(g.a[y][bx])) g.p(bx, y, 'n'); g.line(cx + 9, 15, cx + 13, 19, 'k').line(cx + 15, 16, cx + 18, 14, 'k'); }
  g.r(cx + 22, 14, 1, 2, 'k');
  g.ell(cx + 10, 25, 5, 5, 'W').ell(cx + 10, 25, 4, 4, 'X');
  for (let a = 0; a < 8; a++) g.line(cx + 10, 25, cx + 10 + Math.round(Math.cos(a * 0.785) * 4), 25 + Math.round(Math.sin(a * 0.785) * 4), 'W');
  g.r(cx + 9, 24, 3, 3, 'm');
  if (ph >= 2) { g.ell(cx + 2, 25, 3, 3, 'X').r(cx, 23, 5, 1, 'm').r(cx, 27, 5, 1, 'm'); g.ell(cx + 17, 27, 2, 2, 'X').r(cx + 15, 26, 5, 1, 'm'); } // powder kegs
  if (ph === 3) { g.p(cx + 3, 26, 'k').p(cx + 6, 29, 'k').p(cx + 19, 24, 'k'); }                                                       // scorch
  if (smoke) { g.ell(cx + 26, 13, 3, 3, 'L').ell(cx + 24, 10, 2, 2, 'L').ell(cx + 29, 10, 2, 2, 'L').p(cx + 24, 14, 'F').p(cx + 23, 15, 'Y'); }
  const head = ph === 3 ? [
    '.....k.k..k.k.......',
    '....kkkkkkkkkk......',
    '....kkkSSkSSkkk.....',
    '...kkkk.kkkkk.kk....',
    '.......sssssss......',
    '......ksssesse......',
    '......kssssssss.....',
    '......kk.sssss......',
    '.....kk.RRRRRRR.....',
    '....kk.RRRRRRRRR....',
  ] : [
    '......hhhhhhh.......',
    '.....hhhhhhhhh......',
    ph === 2 ? '.....hhhhhhhhh......' : '.....hhSSmSSmh......',
    '...hhhhhhhhhhhhhh...',
    '.......sssssss......',
    ph === 2 ? '......kSSmSSmse.....' : '......ksssesse......',
    '......kssssssss.....',
    '......kk.sssss......',
    '.....kk.RRRRRRR.....',
    '....kk.RRRRRRRRR....',
  ];
  g.rows(1 + o, 2, head);
  g.rows(11 + o, 2, [
    '...cccccyccyccccc...',
    '..ccccccccccccccccc.',
    '.cccccccyccyccccccc.',
    '.ccc.ccccccccccc.ccc',
    '.ccc.ccccccccccc.ccs',
    '.sss.aaaaayaaaaa.sss',
    '.....ccccccccccc....',
    '.....ccccccccccc....',
    '.....ppppp.ppppp....',
    '.....ppppp.ppppp....',
    '.....pppp...pppp....',
    '.....pppp...pppp....',
    '.....bbbb...bbbb....',
    '....bbbbb...bbbbb...',
  ].slice(0, 32 - 11 - o));
  return g.out();
}
const KATE_MATS = { h: '#2f3e66', S: '#bfe6f0', m: '#b08a3a', k: '#5a2e1a', R: '#c4372c', c: '#33467a', y: '#f0c040', a: '#3a2a1c', p: '#6a5038', b: '#2e1c14', O: '#b0802a', U: '#f0c86a', Q: '#7a5418', W: '#8a5a32', X: '#5d3a1f', L: '#d8d0c0', n: '#2a2630' };
const kate = (ph, mats = {}) => ({
  mats: { ...KATE_MATS, ...mats },
  sets: { walk: [kateFrame({ ph }), kateFrame({ bob: 1, ph })], fire: [kateFrame({ recoil: 2, smoke: true, ph })] },
});
const KATE_P = [kate(1), kate(2, { O: '#e0702a', U: '#ffc06a', Q: '#a04a18' }), kate(3, { O: '#c8602a', U: '#f0a050', Q: '#7a3a18', k: '#3a1a10' })];

/* --- The Undertaker --- */
const UND = SP.UNDERTAKER.walk[0], UND_CAST = SP.UNDERTAKER.shoot[0];
const dented = { 1: '..............KKKK..............', 2: '.............KKKKK..............', 3: '............KKKKKK..............' };
const ribs = { 13: '.........KKKKKHkHKKKK.......m...', 14: '........KKKKKHkHkKKKKK.....mmm..', 15: '........KKKKKHkHkKKKKK.....mmm..', 16: '........KKKKKKHkHKKKKK.....mmm..' };
const skull = { 1: '................................', 2: '................................', 3: '............KK..KK..............', 4: '............K.KK.K..............', 5: '................................',
  6: '..........K.KK.KK.K.............', 7: '............HHHHHH..............', 8: '............HEHHEH..............', 9: '............HHkkHH..............', 10: '.............HkHk...............', 11: '.............HHHH...............' };
const rags = { 17: '........K.K.KK.KKKK.K.K.....x...', 19: '........K.K.KK.KKKK.Kss..x.....', 21: '.......s..K.K.KKK.K.....x.......', 24: '...........K.KK.KK.K.x..........', 25: '...........K.K.KK.KKx...........' };
const und = (edits, mats = {}) => ({
  mats: { ...SP.UNDERTAKER_MATS, H: '#e6dccb', ...mats },
  sets: { walk: [withRows(UND, edits), shiftDown(withRows(UND, edits), 0, 25, 1)], shoot: [withRows(UND_CAST, edits)] },
});
const UND_P = [und({}), und({ ...dented, ...ribs }, { E: '#7dffb0' }), und({ ...skull, ...ribs, ...rags }, { E: '#7dffb0' })];

/* --- The Iron Horse --- */
const TRAIN = SP.IRONHORSE.walk;
const bentCatcher = { 27: '.....mkkkRkkm.....mkkkRRkkkm...mkkkRRkkkm....SSSSSSSSSS..mGm....', 28: '.....mkkRRkkm.....mRRSSSSSSSSSSSSSSSSSSSSSSSSSmmmmmmmmm..mGmG...', 31: '.....mmkkRkmm......mmkkRkmm.....mmkkRkmm........mRRR....mG.GmG..', 32: '......mmmRmm........mmmRmm.......mmmRmm.........mmRm....mGm.mGm.' };
const crackFire = (rows) => { const g = grid(rows); g.r(27, 14, 7, 5, 'F').r(29, 15, 3, 3, 'Y').line(24, 13, 27, 15, 'k').line(34, 18, 38, 20, 'k'); for (let y = 7; y <= 10; y++) for (let x = 56; x <= 60; x++) if (g.a[y][x] === 'Y' || g.a[y][x] === 'z') g.p(x, y, 'E'); return g.out(); };
const IRON_P = [
  { mats: SP.TRAIN_MATS, sets: { walk: TRAIN } },
  { mats: { ...SP.TRAIN_MATS, S: '#ff8a3a' }, sets: { walk: TRAIN.map((f) => withRows(f, bentCatcher)) } },
  { mats: { ...SP.TRAIN_MATS, S: '#ff6a2a', K: '#241e26' }, sets: { walk: TRAIN.map((f) => crackFire(withRows(f, bentCatcher))) } },
];

/* --- Old Mossback --- */
function moss(step, open, under, ph = 1) {
  const g = new G(66, 26);
  if (under) {
    g.rows(14, 30, [ph === 3 ? 'FkF.....FkF' : 'YkY.....YkY', 'ggg.....ggg']);
    for (let x = 6; x < 64; x += 1) if ((x * 7) % 11 < 4) g.p(x, 18 + ((x >> 3) % 2), 'L');
    g.r(20, 17, 6, 1, 'L').r(44, 19, 8, 1, 'L');
    return g.out();
  }
  g.ell(28, 14, 22, 7, 'g').r(0, 13, 10, 4, 'g').r(0, 12, 4, 2, 'g');
  for (let x = 10; x < 48; x += 4) g.r(x, 6 + ((x >> 2) % 2), 2, 2, 'G');
  const mossN = ph === 1 ? 26 : 11;
  for (let i = 0; i < mossN; i++) { const x = 9 + ((i * 37) % 40), y = 7 + ((i * 13) % 4); g.p(x, y, 'U'); }
  for (const x of (ph === 1 ? [14, 22, 31, 39] : [22, 39])) g.r(x, 8, 1, 3 + (x % 3), 'U');
  if (ph >= 2) { g.line(18, 11, 24, 15, 'q').line(30, 10, 34, 16, 'q').line(40, 12, 43, 17, 'q'); }             // scars
  if (ph === 3) { for (let i = 0; i < 14; i++) { const x = 11 + ((i * 29) % 36), y = 7 + ((i * 7) % 4); g.p(x, y, 'C'); } g.line(14, 16, 20, 13, 'n').line(26, 17, 33, 14, 'n').line(36, 18, 41, 15, 'n'); }
  g.r(8, 19, 40, 2, 'l');
  const teeth = (y0, skip) => { for (let x = 52; x < 64; x += 2) if (!(skip && x === 56)) g.p(x, y0, 'z'); };
  if (!open) { g.r(48, 9, 17, 6, 'g').r(48, 15, 17, 2, 'l').r(49, 7, 6, 2, 'g'); teeth(14, ph >= 2); }
  else { g.line(48, 10, 64, 2, 'g', 4).r(49, 6, 6, 3, 'g'); g.r(48, 15, 17, 3, 'g').r(48, 18, 17, 1, 'l'); for (let x = 52; x < 64; x += 2) { if (!(ph >= 2 && x === 56)) g.p(x, 14, 'z'); g.p(x, 9 - Math.floor((x - 52) / 2), 'z'); } g.line(50, 13, 63, 13, 'q').line(50, 12, 62, 7, 'q'); }
  const eye = ph === 3 ? 'F' : 'Y';
  g.r(50, open ? 6 : 7, ph >= 2 ? 4 : 3, 2, eye).p(51, open ? 6 : 7, 'k');
  for (let y = 8; y < 19; y += 2) g.p(46, y, 'm').p(47, y + 1, 'm');
  g.r(44, 19, 5, 1, 'm').r(46, 20, 1, 3, 'm').r(44, 22, 5, 1, 'm');
  const L = step ? [[12, 24], [20, 23], [36, 24], [43, 23]] : [[13, 23], [21, 24], [35, 23], [42, 24]];
  L.forEach(([x, y]) => g.r(x, 20, 4, y - 20, 'g').r(x, y, 4, 1, 'n'));
  return g.out();
}
const MOSS_MATS = { g: '#3e5a2c', G: '#56703a', U: '#8ea86a', l: '#b8b07a', z: '#f2ead8', q: '#b0384a', n: '#22201a', m: '#8a8f9a', Y: '#ffe27a', L: '#9fd0c8', C: '#7dffd0' };
const mossP = (ph, mats = {}) => ({ mats: { ...MOSS_MATS, ...mats }, sets: { walk: [moss(0, 0, 0, ph), moss(1, 0, 0, ph)], bite: [moss(0, true, 0, ph)], under: [moss(0, false, true, ph)] } });
const MOSS_P = [mossP(1), mossP(2, { q: '#c8485a' }), mossP(3, { g: '#34502a', q: '#c8485a' })];

/* --- Hollow Jack --- */
const RIDER_HEAD = [
  '................................',
  '............KKKKKKK.............',
  '...........KKKKKKKKK............',
  '...........KKKKKKKKK............',
  '...........jjjjjjjjj............',
  '......KKKKKKKKKKKKKKKKKKK.......',
  '.....KKKKKKKKKKKKKKKKKKKKK......',
  '..........kkkkkkkkkk............',
  '..........kkkCkkkCkk............',
  '..........kkkkkkkkkk............',
  '...........kkkkkkkk.............',
];
const SKULL_FACE = ['..........HHHHHHHHHH............', '..........HkCHHHkCHH............', '..........HHHHkkHHHH............', '...........HkHkHkHH.............'];
function riderFoot(shoot, skullFace = false) {
  const g = new G(32, 30).rows(0, 0, skullFace ? [...RIDER_HEAD.slice(0, 7), ...SKULL_FACE] : RIDER_HEAD);
  g.r(11, 11, 9, 1, 'L').r(10, 12, 11, 4, 'L').r(14, 12, 3, 9, 'o').r(13, 17, 5, 1, 'a').p(15, 17, 'y');
  g.r(7, 13, 3, 6, 'L').r(21, 13, 3, 6, 'L').r(7, 19, 3, 1, 'H').r(21, 19, 3, 1, 'H');
  g.r(6, 20, 1, 2, 'm').r(5, 21, 2, 1, 'm');
  if (shoot) g.r(24, 18, 5, 1, 'm').r(24, 19, 1, 1, 'm'); else g.r(24, 20, 1, 2, 'm').r(24, 21, 2, 1, 'm');
  for (let y = 16; y <= 25; y++) { const sp = Math.floor((y - 16) / 3); g.r(10 - sp, y, 4, 1, 'L').r(17 + sp, y, 4, 1, 'L'); }
  for (const [x, y] of [[8, 26], [11, 26], [19, 26], [22, 26], [7, 25], [23, 25]]) g.p(x, y, 'L');
  g.r(13, 21, 2, 6, 'o').r(16, 21, 2, 6, 'o').r(12, 27, 3, 1, 'K').r(16, 27, 3, 1, 'K').p(11, 27, 'F').p(19, 27, 'F');
  return g.out();
}
function boneHorse(step) {
  const g = new G(52, 26);
  g.r(38, 3, 9, 5, 'H').r(44, 6, 6, 3, 'H').r(39, 2, 2, 1, 'H').p(40, 5, 'k').p(41, 5, 'C').p(48, 8, 'k');
  g.line(30, 9, 38, 5, 'H', 3);
  g.r(10, 9, 22, 2, 'H');
  for (let x = 14; x < 30; x += 3) g.line(x, 11, x - 1, 17, 'H');
  g.r(13, 17, 18, 1, 'H').r(6, 9, 5, 4, 'H');
  g.line(6, 10, 1, 16, 'F', 1).line(5, 10, 2, 13, 'Y', 1);
  for (let x = 36; x > 30; x -= 2) g.p(x, 6 + (36 - x) / 2, 'F');
  const legs = step ? [[30, 25], [33, 23], [8, 25], [11, 23]] : [[27, 24], [34, 25], [5, 24], [12, 25]];
  const hips = [[29, 17], [31, 17], [9, 13], [10, 13]];
  legs.forEach(([x, y], i) => { g.line(hips[i][0], hips[i][1], x, y - 1, 'H', 2); g.r(x - 1, y - 1, 3, 2, 'F').p(x, y - 2, 'Y'); });
  return g;
}
function mounted(step, skullFace = false) {
  const g = new G(52, 40), h = boneHorse(step), top = riderFoot(false, skullFace);
  h.a.forEach((row, y) => row.forEach((c, x) => { if (c !== '.') g.p(x, y + 14, c); }));
  top.slice(0, 18).forEach((row, y) => { for (let x = 0; x < row.length; x++) if (row[x] !== '.') g.p(x + 6, y + 4, row[x]); });
  g.r(19, 22, 4, 6, 'L').r(22, 26, 2, 5, 'o').r(22, 31, 3, 1, 'K').p(21, 31, 'F');
  if (skullFace) for (let k = 0; k < 6; k++) g.p(3 + k * 7, 38 - (k % 2), 'F').p(4 + k * 7, 37, 'Y');   // blue fire licks
  return g.out();
}
const JACK_MATS = { K: '#1c1820', j: '#6a6470', k: '#0e0a10', C: '#bfefff', L: '#d9d4cc', o: '#3a343c', a: '#2a2228', y: '#c9c9c9', H: '#e6dccb', m: '#c9d2da' };
const JACK_FOOT = riderFoot(false);
const JACK_P = [
  { mats: JACK_MATS, sets: { walk: [JACK_FOOT, shiftDown(JACK_FOOT, 0, 20, 1)], shoot: [riderFoot(true)] } },
  { mats: JACK_MATS, sets: { walk: [mounted(0), mounted(1)] } },
  { mats: { ...JACK_MATS, F: '#5fd4ff', Y: '#dff8ff', C: '#5fd4ff' }, sets: { walk: [mounted(0, true), mounted(1, true)] } },
];

export const BOSS_ART = { bart: BART_P, kate: KATE_P, undertaker: UND_P, ironhorse: IRON_P, mossback: MOSS_P, jack: JACK_P };
