// Reference sprite maps (flat materials; the engine adds shading/outline/grade).
// Material keys are documented in engine/pixel.js MATERIALS.
import { withRows, overlay, shiftDown } from '../engine/pixel.js';

/* ------------------------------------------------------------------ */
/* Cowboy (standard proportions) 22x23, facing right                   */
/* ------------------------------------------------------------------ */
const COWBOY_TOP = [
  //0123456789012345678901
  '......................', // 0
  '.........hhhh.........', // 1
  '........hhhhhh........', // 2
  '........jjjjjj........', // 3
  '.....hhhhhhhhhhhh.....', // 4
  '.......kssssss........', // 5
  '.......ksssses........', // 6
  '........ssssss........', // 7
  '.........rrrr.........', // 8
  '.......crrrrrrc.......', // 9
  '......ccwwwrwwcc......', // 10
  '.....cccwwwwwwccc.....', // 11
  '.....cccwwwwwwccc.....', // 12
  '.....ccaaaayaaacc.....', // 13
  '.....s.cppppppc.s.....', // 14
  '......ccppppppcc.m....', // 15
];
const LEGS_IDLE = [
  '......ccPP..ppcc.m....', // 16
  '......c.PP..pp.c......', // 17
  '........PP..pp........', // 18
  '........PP..pp........', // 19
  '........BB..bb........', // 20
  '........BBB.bbb.......', // 21
  '......................', // 22
];
const LEGS_W1 = [
  '......ccPP..ppcc.m....',
  '.....c..PP...pp..c....',
  '.......PP.....pp......',
  '.......PP.....pp......',
  '.......BB.....bb......',
  '.......BBB....bbb.....',
  '......................',
];
const LEGS_W3 = [
  '......ccpp..PPcc.m....',
  '.....c..pp...PP..c....',
  '.......pp.....PP......',
  '.......pp.....PP......',
  '.......bb.....BB......',
  '.......bbb....BBB.....',
  '......................',
];
const SHOOT_ARM = {
  11: '.....cccwwwwwwccccsmmm',
  12: '.....cccwwwwwwcc..xm..',
  13: '.....ccaaaayaaacc.....',
  14: '.....s.cppppppc.......',
  15: '......ccppppppcc......',
};

function cowboyFrame(legs) { return [...COWBOY_TOP, ...legs]; }
function noHangingGun(rows) { return rows.map((r, i) => (i === 15 || i === 16) ? r.slice(0, 17) + '.' + r.slice(18) : r); }

export const COWBOY = {
  idle: [cowboyFrame(LEGS_IDLE), shiftDown(cowboyFrame(LEGS_IDLE), 0, 14, 1)],
  walk: [cowboyFrame(LEGS_W1), cowboyFrame(LEGS_IDLE), cowboyFrame(LEGS_W3), cowboyFrame(LEGS_IDLE)],
  shoot: [noHangingGun(withRows(cowboyFrame(LEGS_IDLE), SHOOT_ARM)),
    noHangingGun(withRows(cowboyFrame(LEGS_IDLE), { ...SHOOT_ARM, 11: '.....cccwwwwwwcccccsmm', 10: '......ccwwwrwwcc...mm.' }))],
  walkBob: [0, -1, 0, -1],
  muzzle: { x: 22, y: 11 }, // relative to sprite top-left (before pad)
};

// Bandit: palette swap + mask overlay (bandana over the face).
export const BANDIT_MATS = { h: '#2b2430', j: '#a7adb5', c: '#7c2f2a', w: '#3b3346', r: '#2b2430', p: '#3d3838', P: '#2c2828', b: '#2b2024', B: '#1e171a', a: '#2b2024' };
const MASK = { 7: '........rrrrrr........' };
export const BANDIT = {
  idle: COWBOY.idle.map((f, i) => withRows(f, i === 1 ? { 8: MASK[7] } : MASK)),
  walk: COWBOY.walk.map((f) => withRows(f, MASK)),
  shoot: COWBOY.shoot.map((f) => withRows(f, MASK)),
};

/* ------------------------------------------------------------------ */
/* Dynamite Dan 22x23                                                  */
/* ------------------------------------------------------------------ */
const DAN_TOP = [
  '......................', // 0
  '..................Y...', // 1
  '.................Y.Y..', // 2
  '.........hhhh....YnY..', // 3  bowler + fuse spark
  '........hhhhhh....n...', // 4
  '.......jjjjjjjj...R...', // 5
  '.......hhhhhhhh...R...', // 6
  '........ssssess...R...', // 7
  '.......GssssssG...s...', // 8
  '.......GGGssGGG..ss...', // 9
  '......wGGGGGGGGwws....', // 10
  '.....wwwGGGGGGwww.....', // 11
  '.....www.GGGG.ww......', // 12
  '.....wwwwwGwwwww......', // 13
  '.....wwaaaayaaaw......', // 14
  '.....s.wwwwwwww.......', // 15
];
const DAN_IDLE_TOP = withRows(DAN_TOP, {
  1: '......................', 2: '......................', 3: '.........hhhh.........', 4: '........hhhhhh........',
  5: '.......jjjjjjjj.......', 6: '.......hhhhhhhh.......', 7: '........ssssess.......', 8: '.......GssssssG.......',
  9: '.......GGGssGGG.......', 10: '......wGGGGGGGGw......', 11: '.....wwwGGGGGGwww.....',
  12: '.....www.GGGG.www.....', 13: '.....wwwwwGwwwwww.....', 14: '.....wwaaaayaaaww.....', 15: '.....s.wwwwwwww.s.....',
});
const DAN_LEGS = [
  '.......PPPpppppp.RY...',
  '.......PPP..pppp.R....',
  '........PP...pp..R....',
  '........PP...pp.......',
  '........BB...bb.......',
  '.......BBB...bbb......',
  '......................',
];
const DAN_LEGS_W = [
  '.......PPPpppppp.RY...',
  '......PPP....pp..R....',
  '......PP......pp.R....',
  '......PP......pp......',
  '......BB......bb......',
  '.....BBB......bbb.....',
  '......................',
];
export const DAN_MATS = { h: '#3c3a3f', j: '#7d2a2a', w: '#b83a33', G: '#d8d2c4', p: '#5b4a3a', P: '#43362a', a: '#3a2a1c' };
export const DAN = {
  idle: [[...DAN_IDLE_TOP, ...DAN_LEGS], shiftDown([...DAN_IDLE_TOP, ...DAN_LEGS], 0, 15, 1)],
  walk: [[...DAN_IDLE_TOP, ...DAN_LEGS_W], [...DAN_IDLE_TOP, ...DAN_LEGS]],
  shoot: [[...DAN_TOP, ...DAN_LEGS.map((r) => r.slice(0, 16) + '......')]], // windup: dynamite overhead
};

/* ------------------------------------------------------------------ */
/* Coyote 22x14 run cycle                                              */
/* ------------------------------------------------------------------ */
const COY_BODY = [
  //0123456789012345678901
  '......................', // 0
  '...............f..f...', // 1
  '...............ff.ff..', // 2
  '..............fffffff.', // 3
  '..............ffffeff.', // 4
  '.ff...........fffffffn', // 5
  'fff..fffffffffffffuu..', // 6
  'ff.ffffffffffffffuu...', // 7
  'f...ffffffffffffff....', // 8
  '.....fuuuuuuuuuff.....', // 9
];
const COY_LEGS = [
  ['.....ff.ff...ff.ff....', '.....f..f.....f..f....', '....ff..ff...ff..ff...', '......................'],
  ['....ff....f..f....ff..', '...ff.....ff.ff....ff.', '..ff........f......f..', '......................'],
  ['......ff.f...ff.f.....', '......f..f....f..f....', '.....ff.ff...ff.ff....', '......................'],
  ['.....f....ff.f....ff..', '....ff....f..ff...f...', '...ff.....f...f.......', '......................'],
];
export const COYOTE = {
  walk: COY_LEGS.map((l, i) => [...(i % 2 ? shiftDown(COY_BODY, 0, 9, 1).slice(0, 10) : COY_BODY), ...l]),
  idle: [[...COY_BODY, ...COY_LEGS[0]]],
  walkBob: [0, 0, 0, 0],
};

/* ------------------------------------------------------------------ */
/* Rattlesnake: generated from a sine wave, 24x12                      */
/* ------------------------------------------------------------------ */
function snakeFrame(phase) {
  const W = 24, H = 12;
  const g = Array.from({ length: H }, () => Array(W).fill('.'));
  for (let x = 2; x <= 17; x++) {
    const yc = 8 + Math.round(Math.sin((x * 0.55) + phase) * 1.6 * Math.min(1, (x - 1) / 5));
    const th = x < 5 ? 1 : 2;
    for (let t = 0; t < th; t++) g[yc - t][x] = ((x + Math.round(phase * 2)) % 4 === 0 && t === th - 1) ? 'l' : 'g';
    if (th === 2 && x % 4 === 2) g[yc][x] = 'l';
  }
  // rattle
  const ry = 8 + Math.round(Math.sin(2 * 0.55 + phase) * 1.6 * 0.2);
  g[ry][0] = 't'; g[ry][1] = 't'; g[ry - 1][0] = 't';
  // raised neck + head
  const neck = [[17, 6], [18, 5], [18, 4], [19, 3]];
  neck.forEach(([x, y]) => { g[y][x] = 'g'; g[y + 1][x] = 'g'; });
  const head = ['.ggg..', 'ggeggq', 'gggg..'];
  head.forEach((r, y) => r.split('').forEach((c, x) => { if (c !== '.') g[1 + y][18 + x] = c; }));
  return g.map((r) => r.join(''));
}
export const SNAKE = {
  walk: [0, 1.5, 3, 4.5].map(snakeFrame),
  idle: [snakeFrame(0), snakeFrame(0.6)],
  walkBob: [0, 0, 0, 0],
};

/* ------------------------------------------------------------------ */
/* Vulture 26x16 flap cycle (front view)                               */
/* ------------------------------------------------------------------ */
const VUL_HEAD = [
  '...........iiii...........',
  '..........ieiiei..........',
  '...........iyyi...........',
  '..........uuuuuu..........',
];
const VUL_UP = [
  'oo......................oo',
  '.ooo...................ooo',
  '..oooo......uu......oooo..',
  '...ooooo...oooo...ooooo...',
  '....oooooooooooooooooo....',
  '......oooooooooooooo......',
  '..........oooooo..........',
  '...........oooo...........',
  '..........y....y..........',
];
const VUL_MID = [
  '..........................',
  '..oooooooooooooooooooooo..',
  'oooooooooooooooooooooooooo',
  'o.o.ooooooooooooooooooo.o.',
  '....o.o.oooooooooo.o.o....',
  '..........oooooo..........',
  '...........oooo...........',
  '..........y....y..........',
  '..........................',
];
const VUL_DOWN = [
  '..........................',
  '......oooooooooooooo......',
  '....oooooooooooooooooo....',
  '...ooooo.oooooooo.ooooo...',
  '..oooo....oooooo....oooo..',
  '.ooo......oooooo......ooo.',
  'oo.........oooo.........oo',
  '..........y....y..........',
  '..........................',
];
export const VULTURE = {
  walk: [VUL_UP, VUL_MID, VUL_DOWN, VUL_MID].map((w) => [...VUL_HEAD, ...w, '..........................', '..........................', '..........................']),
  idle: [[...VUL_HEAD, ...VUL_MID, '..........................', '..........................', '..........................']],
  walkBob: [0, 1, 2, 1],
};

/* ------------------------------------------------------------------ */
/* Boss: Black Bart 32x32                                              */
/* ------------------------------------------------------------------ */
const BART = [
  //01234567890123456789012345678901
  '................................', // 0
  '............hhhhhhh.............', // 1
  '...........hhhhhhhhh............', // 2
  '...........hhhhhhhhh............', // 3
  '...........SSSSSSSSS............', // 4
  '......hhhhhhhhhhhhhhhhhhh.......', // 5
  '.....hhhhhhhhhhhhhhhhhhhhh......', // 6
  '..........kkkkkkkkkk............', // 7
  '..........ksssssEssk............', // 8
  '..........sssssssEss............', // 9
  '..........sss00sssss............', // 10
  '...........GGGGGGGG.............', // 11
  '.........rrGGGGGGGGrr...........', // 12
  '.......KKKrrrrrrrrrrKKK.........', // 13
  '......KKKKKwwrrwwwwKKKKK........', // 14
  '.....KKKKKKwwwwwwwwKKKKKK.......', // 15
  '....KKKKKKKwwwwwwwwKKKKKKK......', // 16
  '....KKKKKKKvvvwwvvvKKKKKKK......', // 17
  '....KKKKKKKvvvwwvvvKKKKKKK......', // 18
  '....KKKKKKKaaaaySaaaKKKKKK......', // 19
  '....ssKKKKKaamaaaamaKKKKss......', // 20
  '...mmssKKKKpppppppppKKKssmm.....', // 21
  '...m...KKKKpppppppppKKK....m....', // 22
  '.......KKKKppppppppKKKK.........', // 23
  '.......KKKKppp..pppKKKK.........', // 24
  '.......KKK.ppp..ppp.KKK.........', // 25
  '...........ppp..ppp.............', // 26
  '...........ppp..ppp.............', // 27
  '...........bbb..bbb.............', // 28
  '..........bbbbSbbbbS............', // 29
  '................................', // 30
];
export const BART_MATS = { h: '#231e26', p: '#2f2a35', P: '#221e27', b: '#2a1f22', w: '#a83232', v: '#4a3b44', G: '#7e7a86', a: '#3a2a26' };
const BART_SHOOT = withRows(BART, {
  20: '....ssKKKKKaamaaaamaKKKKsmmmm...',
  21: '...mmssKKKKpppppppppKKKs....m...',
  22: '...m...KKKKpppppppppKKK.........',
});
export const BOSS_BART = {
  idle: [BART, shiftDown(BART, 0, 22, 1)],
  shoot: [BART_SHOOT],
  walk: [BART, shiftDown(BART, 0, 22, 1)],
  walkBob: [0, 0],
};

/* ------------------------------------------------------------------ */
/* Chibi set (cute direction): cowboy 18x18                            */
/* ------------------------------------------------------------------ */
const CHIBI_TOP = [
  //012345678901234567
  '..................', // 0
  '.......hhhh.......', // 1
  '......hhhhhh......', // 2
  '......jjjjjj......', // 3
  '..hhhhhhhhhhhhhh..', // 4
  '....ssssssssss....', // 5
  '....sssssssssss...', // 6
  '....sssssezsezs...', // 7
  '....ssssseesees...', // 8
  '....sssqsssssss...', // 9
  '.....ssssssssss...', // 10
  '......crrrrrc.....', // 11
  '.....ccwwywwcc....', // 12
];
const CHIBI_LEGS = [
  ['.....s.pppp.s.m..', '.......P..p.......', '.......B..b.......', '..................'],
  ['.....s.pppp.s.m..', '......P....p......', '......B....b......', '..................'],
  ['.....s.pppp.s.m..', '.......p..P.......', '.......b..B.......', '..................'],
];
export const CHIBI = {
  idle: [[...CHIBI_TOP, ...CHIBI_LEGS[0]], shiftDown([...CHIBI_TOP, ...CHIBI_LEGS[0]], 0, 12, 1)],
  walk: [[...CHIBI_TOP, ...CHIBI_LEGS[1]], [...CHIBI_TOP, ...CHIBI_LEGS[0]], [...CHIBI_TOP, ...CHIBI_LEGS[2]], [...CHIBI_TOP, ...CHIBI_LEGS[0]]],
  shoot: [[...withRows(CHIBI_TOP, { 12: '.....ccwwywwccsmm.' }), '.....s.pppp.......', '.......P..p.......', '.......B..b.......', '..................']],
  walkBob: [0, -1, 0, -1],
};
export const CHIBI_BANDIT_MASK = { 9: '....rrrrrrrrrrr...', 10: '.....rrrrrrrrrr...' };

/* ------------------------------------------------------------------ */
/* Pickups, bullets, FX                                                */
/* ------------------------------------------------------------------ */
export const COIN = [
  ['..yyy..', '.yyyyy.', 'yyYyyyy', 'yyYyyyy', 'yyyyyyy', '.yyyyy.', '..yyy..'],
  ['..yyy..', '..yyy..', '.yyYyy.', '.yyYyy.', '.yyyyy.', '..yyy..', '..yyy..'],
  ['...y...', '...y...', '...y...', '...Y...', '...y...', '...y...', '...y...'],
  ['..yyy..', '..yyy..', '.yyYyy.', '.yyYyy.', '.yyyyy.', '..yyy..', '..yyy..'],
];
export const GEM = [
  ['..C..', '.CCC.', 'CCzCC', 'CCCCC', '.CCC.', '..C..'],
  ['..C..', '.CzC.', 'CCCCC', 'CCCCC', '.CCC.', '..C..'],
];
export const HEART = ['.RR.RR.', 'RRRRRRR', 'RRRRRRR', '.RRRRR.', '..RRR..', '...R...'];
export const BULLET = ['YYY', 'YYY'];
export const DYNAMITE = ['....Y.', '...Y..', '..n...', '.RR...', 'RRR...', 'RR....'];

/* ------------------------------------------------------------------ */
/* Props (top-down arena + vistas)                                     */
/* ------------------------------------------------------------------ */
export const PROPS = {
  cactus: [
    '.....TT.....', '....TUUT....', '....TUUT....', '.TT.TUUT....', 'TUUTTUUT.TT.', 'TUUTTUUTTUUT',
    'TUUTTUUTTUUT', '.TTTTUUTTUUT', '....TUUTTTT.', '....TUUT....', '....TUUT....', '....TUUT....', '....TUUT....', '...TTTTTT...',
  ],
  rock: ['...DDDD...', '.DDHHDDDD.', 'DDHHDDDDDD', 'DDDDDDDDDD', '.DDDDDDDD.'],
  skull: ['.HHHH...', 'HkHkH.HH', 'HHHHHHHH', '.H.H.HH.'],
  tumble: ['..X.XX..', '.XWX.WX.', 'XW.XWX.X', '.XXW.XWX', 'XW.XX.W.', '.XWX.WX.', '..XX.X..'],
  barrel: ['.XXXXXX.', 'XWWmWWWX', 'XWWmWWWX', 'mmmmmmmm', 'XWWmWWWX', 'XWWmWWWX', 'mmmmmmmm', 'XWWmWWWX', '.XXXXXX.'],
  crate: ['WWWWWWWWW', 'WXWWWWWXW', 'WWXWWWXWW', 'WWWXWXWWW', 'WWWWXWWWW', 'WWWXWXWWW', 'WWXWWWXWW', 'WXWWWWWXW', 'WWWWWWWWW'],
  grave: ['..DDDD..', '.DDDDDD.', 'DDDkDDDD', 'DDkkkDDD', 'DDDkDDDD', 'DDDDDDDD', 'DDDDDDDD', 'DDDDDDDD'],
  lantern: ['.k.', 'kmk', 'mFm', 'mFm', 'kmk'],
  post: ['XX', 'XX', 'XX', 'XX', 'XX', 'XX', 'XX', 'XX', 'XX', 'XX'],
  deadtree: [
    '..X.......X...', '..XX.....XX...', '...XX...XX..X.', 'X...XX.XX..XX.', 'XX...XXX..XX..', '.XXX..XX.XX...',
    '...XX.XXXX....', '.....XXXX.....', '......XXX.....', '......XXX.....', '......XXX.....', '.....XXXXX....', '....XX.X.XX...',
  ],
  bones: ['H.....H', '.HHHHH.', 'H.....H'],
  minecart: ['.mmmmmmmmmmmm.', 'mXWWWWWWWWWWXm', 'mXWWWWWWWWWWXm', 'mmmmmmmmmmmmmm', '.kk........kk.', '.kk........kk.'],
  crystal: ['..C..', '.CCC.', 'CCzCC', '.CCC.', '.CC..'],
};

/* ------------------------------------------------------------------ */
/* Gear icons 16x16                                                    */
/* ------------------------------------------------------------------ */
export const ICONS = {
  gun: [
    '................', '................', '................', '..mmmmmmmmmmmmm.', '..mmmmmmmmmmmmm.', '.mmmmmmmmm......',
    '.mmmmmymm.......', '..mmmmmm........', '...xxxx.........', '..xxxxx.........', '..xxxxx.........', '.xxxxx..........',
    '.xxxx...........', '................', '................', '................',
  ],
  hat: [
    '................', '................', '................', '.....hhhhhh.....', '....hhhhhhhh....', '....hhhhhhhh....',
    '....hhhhhhhh....', '....jjjjjjjj....', '....jjjyjjjj....', '.hhhhhhhhhhhhhh.', 'hhhhhhhhhhhhhhhh', '.hh..........hh.',
    '................', '................', '................', '................',
  ],
  duster: [
    '................', '.....cc..cc.....', '....cccwwccc....', '...ccccwwcccc...', '..cccccwwccccc..', '..cc.ccwwcc.cc..',
    '..cc.ccwwcc.cc..', '..cc.ccyycc.cc..', '..cc.ccwwcc.cc..', '..ss.ccwwcc.ss..', '.....ccwwcc.....', '.....cccwccc....',
    '....ccccwcccc...', '....cccc.cccc...', '................', '................',
  ],
  boots: [
    '................', '................', '...bbbbb........', '...bbbbb........', '...bbybb........', '...bbbbb........',
    '...bbbbb........', '...bbbbb........', '...bbbbbbbb.....', '..bbbbbbbbbbb...', '..bbbbbbbbbbbb..', '..BBBBBBBBBBBB..',
    '...mm...........', '..m..m..........', '...mm...........', '................',
  ],
  charm: [
    '................', '...mmm....mmm...', '..mm.m....m.mm..', '..m..........m..', '.mm..........mm.', '.m.y........y.m.',
    '.m............m.', '.mm..........mm.', '..m..........m..', '..mm........mm..', '...mm......mm...', '....mmmmmmmm....',
    '......mmmm......', '................', '................', '................',
  ],
};

/* ------------------------------------------------------------------ */
/* App icon 32x32: cowboy face under hat, sun behind                   */
/* ------------------------------------------------------------------ */
export const APP_ICON = [
  //01234567890123456789012345678901
  '................................',
  '................................',
  '...........hhhhhhhhhh...........',
  '.........hhhhhhhhhhhhhh.........',
  '........hhhhhhhhhhhhhhhh........',
  '........hhhhhhhhhhhhhhhh........',
  '........hhhhhhhhhhhhhhhh........',
  '........jjjjjjjjjjjjjjjj........',
  '........jjjjjjjyyjjjjjjj........',
  '..hhhhhhhhhhhhhhhhhhhhhhhhhhhh..',
  '.hhhhhhhhhhhhhhhhhhhhhhhhhhhhhh.',
  'hhhh....kkkkkkkkkkkkkkkk....hhhh',
  'hh......kkkkkkkkkkkkkkkk......hh',
  '.........kkffffffffffkk.........',
  '.........kfffssssssfffk.........',
  '.........kffssssssssffk.........',
  '.........kfsssssssssffk.........',
  '.........kfsssssssssffk.........',
  '..........fsssssssssff..........',
  '...........ffssssssff...........',
  '............ffffffff............',
  '.............ssssss.............',
  '..........rrrrrrrrrrrr..........',
  '.........rrrrrrRRrrrrrr.........',
  '.......ccccrrrrRRrrrrcccc.......',
  '.....cccccccrrrrrrrcccccccc.....',
  '...cccccccccwrrrrrwccccccccc....',
  '...ccccccccccwwrrwwcccccccccc...',
  '..cccccccccccwwwwwwccccccccccc..',
  '.ccccccccccccwwwwwwcccccccccccc.',
  '.cccccccccccccwwwwccccccccccccc.',
  '.cccccccccccccwyywccccccccccccc.',
];

/* Rotate-your-phone sprite (16x24 phone + arrow), 3 frames */
const PHONE_P = [
  '....kkkkkkkk....', '...kmmmmmmmmk...', '...kmkkkkkkmk...', '...kmkCCCCkmk...', '...kmkCCCCkmk...', '...kmkCCCCkmk...',
  '...kmkCCCCkmk...', '...kmkCCCCkmk...', '...kmkCCCCkmk...', '...kmkkkkkkmk...', '...kmmmmmmmmk...', '....kkkkkkkk....',
];
const PHONE_L = [
  '................', '................', '..kkkkkkkkkkkk..', '.kmmmmmmmmmmmmk.', '.kmkkkkkkkkkkmk.', '.kmkCCCCCCCCkmk.',
  '.kmkCCCCCCCCkmk.', '.kmkkkkkkkkkkmk.', '.kmmmmmmmmmmmmk.', '..kkkkkkkkkkkk..', '................', '................',
];
export const PHONE = { portrait: PHONE_P, landscape: PHONE_L };

export { overlay };

/** Bandit walk frames for either sprite set (palette swap + mask). */
export function banditWalk(chibi) { return chibi ? CHIBI.walk.map((f) => withRows(f, CHIBI_BANDIT_MASK)) : BANDIT.walk; }

/* ------------------------------------------------------------------ */
/* Phase 3: bosses, palette swaps, perk icons, trail + saloon bits     */
/* ------------------------------------------------------------------ */
// Golden Bandit: gold palette swap of the bandit (same rows).
export const GOLDEN_MATS = { ...BANDIT_MATS, h: '#d8a520', j: '#8a5a10', c: '#e8b830', w: '#fff0a0', p: '#c89020', P: '#a07018', r: '#f0d050', b: '#8a5a10', B: '#6a4008', a: '#8a5a10' };
// Barkeep: cowboy rows, no hat colour (dark hair), vest, white shirt, mustache.
export const BARKEEP_MATS = { h: '#2a2020', j: '#2a2020', c: '#3d2626', w: '#efe6d6', a: '#2a1a14', r: '#b02a2a' };
export const BARKEEP = { idle: COWBOY.idle.map((f) => withRows(f, { 7: '........kkkkkk........' })) };

// The Undertaker 32x32: gaunt, stovepipe hat, glowing eyes, shovel.
const UND = [
  //01234567890123456789012345678901
  '................................', // 0
  '............KKKKKK..............', // 1
  '............KKKKKK..............', // 2
  '............KKKKKK..............', // 3
  '............KKKKKK..............', // 4
  '............SSSSSS..............', // 5
  '.........KKKKKKKKKKKK...........', // 6
  '............ssssss..............', // 7
  '............sEssEs..............', // 8
  '............ssssss..............', // 9
  '.............s00s...............', // 10
  '.............ssss...............', // 11
  '..........KKKLLLLKKK............', // 12
  '.........KKKKKLLKKKKK.......m...', // 13
  '........KKKKKKrrKKKKKK.....mmm..', // 14
  '........KKKKKKrrKKKKKK.....mmm..', // 15
  '........KKKKKKKKKKKKKK.....mmm..', // 16
  '........KKK.KKKKKKK.KKK.....x...', // 17
  '........KKK.KKKKKKK.KKKs...x....', // 18
  '........KKK.KKKKKKK.KKss..x.....', // 19
  '.......sKKK.KKKKKKK.KK...x......', // 20
  '.......s.KK.KKKKKKK.KK..x.......', // 21
  '.........K..KKKKKKK..K.x........', // 22
  '............KKKKKKK...x.........', // 23
  '...........KKKKKKKKK.x..........', // 24
  '...........KKKKKKKKKx...........', // 25
  '...........KKK...KKK............', // 26
  '...........KKK...KKK............', // 27
  '............pp...pp.............', // 28
  '............pp...pp.............', // 29
  '...........BBB...BBB............', // 30
  '................................', // 31
];
const UND_CAST = withRows(UND, {
  7: '......s.....ssssss..............', 8: '......s.....sEssEs..............', 9: '......KK....ssssss..............',
  10: '......KK.....s00s...............', 11: '.......KK....ssss...............', 12: '........KKKKKLLLLKKK............',
  20: '........KKK.KKKKKKK.KK...x......', 21: '.........KK.KKKKKKK.KK..x.......',
});
export const UNDERTAKER_MATS = { K: '#221d29', s: '#cfc6b8', p: '#2c2733', B: '#1a1418', r: '#8a1f2a' };
export const UNDERTAKER = { idle: [UND, shiftDown(UND, 0, 25, 1)], walk: [UND, shiftDown(UND, 0, 25, 1)], shoot: [UND_CAST] };

// The Iron Horse 64x34: runaway locomotive (faces right), a touch bigger than
// Black Bart. Two wheel frames (spokes + connecting rod).
const TRAIN_A = [
  '.............................................KKKKKKKKKK.........', // 0
  '.............................................SSSSSSSSSS.........', // 1
  '..............................................KKKKKKKK..........', // 2
  '.RRRRRRRRRRRRRRRRRRR...........................KKKKKK...........', // 3
  '.KKKKKKKKKKKKKKKKKKK............................KKKK............', // 4
  '..XWWWWWWWWWWWWWWWX.............................KKKK............', // 5
  '..XWWWWWWWWWWWWWWWX.............................KKKK..KKKKKK....', // 6
  '..XWWWWWWWWWWWWWWWX...S...........SSSS..........SSSS..KKYYYY....', // 7
  '..XWWXXXXXXXXXXXWWX...m....KK....SSSSSS.........KKKK..KKYYYz....', // 8
  '..XWWXYYYYXYYYYXWWX...m...KKKK...SSSSSS.........KKKK..KKYYYY....', // 9
  '..XWWXYYYYXYYYYXWWX...m...KKKK...SSSSSS.........KKKK..KKYYYY....', // 10
  '..XWWXYYYYXYYYYXWWX...m...KKKK...SSSSSS.........KKKK..KKKKKK....', // 11
  '..XWWXYYYYXYYYYXWWXooooooSoooooooooSoooooooooSooooooooo..KK.....', // 12
  '..XWWXYYYYXYYYYXWWXKKKKKKSKKKKKKKKKSKKKKKKKKKSKKKKKKKKKkkkk.....', // 13
  '..XWWXXXXXXXXXXXWWXKKKKKKSKKKKKKKKKSKKKKKKKKKSKKKKKKKKKkkkk.....', // 14
  '..XWWWWWWWWWWWWWWWXKKKKKKSKKKKKKKKKSKKKKKKKKKSKKKKKKKKKkkkk.....', // 15
  '..XWWWWWWWWWWWWWWWXKKKKKKSKKKKKKKKKSKKKKKKKKKSKKKKKKKKKkkkk.....', // 16
  '..XXXXXXXXXXXXXXXXXKKKKKKSKKKKKKKKKSKKKKKKKKKSKKKKKKKKKkkkk.....', // 17
  '..XWWWWWWWWWWWWWWWXKKKKKKSKKKKKKKKKSKKKKKKKKKSKKKKKKKKKkkkE.....', // 18
  '..XWWWWWWWWWWWWWWWXKKKKKKSKKKKKKKKKSKKKKKKKKKSKKKKKKKKKkkkk.....', // 19
  '..XWWWWWWWWWWWWWWWXKKKKKKSKKKKKKKKKSKKKKKKKKKSKKKKKKKKKkkkk.....', // 20
  '..XXXXXXXXXXXXXXXXXKKKKKKSKKKKKKKKKSKKKKKKKKKSKKKKKKKKKkkkk.....', // 21
  '..XWWWWWWWWWWWWWWWXKKKKKKSKKKKKKKKKSKKKKKKKKKSKKKKKKKKKkkkk.....', // 22
  '..XWWWWWWWWWWWWWWWXKmmmmmmKKKKKKKmmmmmmKKKKKKSKKKKKKKKKkkkk.....', // 23
  '..XWWWWWWWWWWWWWWWXmmkkRkmmKKKKKmmkkRkmmKKKKKSKKKKKKKKKkkkk.....', // 24
  '.RRRRRmmmmmmRRRRRRmmkkkRkkmmRRRmmkkkRkkmmRRRRRRRRRRRRRRRmGmRR...', // 25
  '.oooommkkRkmmooooomkkkkRkkkmooomkkkkRkkkmooooooooooooooomGmoo...', // 26
  '.....mkkkRkkm.....mkkkRRkkkm...mkkkRRkkkm....SSSSSSSSSS.mGmG....', // 27
  '.....mkkRRkkm.....mRRSSSSSSSSSSSSSSSSSSSSSSSSSmmmmmmmmm.mGmG....', // 28
  '.....mRRRRRRR.....mkkkkRkkkm...mkkkkRkkkm....mmmmmmmmmm.mGmGm...', // 29
  '.....mkkkRkkm.....mmkkkRkkmm...mmkkkRkkmm.......mRRm....mGmGmG..', // 30
  '.....mmkkRkmm......mmkkRkmm.....mmkkRkmm........mRRR....mGmGmG..', // 31
  '......mmmRmm........mmmRmm.......mmmRmm.........mmRm....mGmGmGm.', // 32
  '........................................................mGmGmGmG', // 33
];
const TRAIN_B = [
  '.............................................KKKKKKKKKK.........', // 0
  '.............................................SSSSSSSSSS.........', // 1
  '..............................................KKKKKKKK..........', // 2
  '.RRRRRRRRRRRRRRRRRRR...........................KKKKKK...........', // 3
  '.KKKKKKKKKKKKKKKKKKK............................KKKK............', // 4
  '..XWWWWWWWWWWWWWWWX.............................KKKK............', // 5
  '..XWWWWWWWWWWWWWWWX.............................KKKK..KKKKKK....', // 6
  '..XWWWWWWWWWWWWWWWX...S...........SSSS..........SSSS..KKYYYY....', // 7
  '..XWWXXXXXXXXXXXWWX...m....KK....SSSSSS.........KKKK..KKYYYz....', // 8
  '..XWWXYYYYXYYYYXWWX...m...KKKK...SSSSSS.........KKKK..KKYYYY....', // 9
  '..XWWXYYYYXYYYYXWWX...m...KKKK...SSSSSS.........KKKK..KKYYYY....', // 10
  '..XWWXYYYYXYYYYXWWX...m...KKKK...SSSSSS.........KKKK..KKKKKK....', // 11
  '..XWWXYYYYXYYYYXWWXooooooSoooooooooSoooooooooSooooooooo..KK.....', // 12
  '..XWWXYYYYXYYYYXWWXKKKKKKSKKKKKKKKKSKKKKKKKKKSKKKKKKKKKkkkk.....', // 13
  '..XWWXXXXXXXXXXXWWXKKKKKKSKKKKKKKKKSKKKKKKKKKSKKKKKKKKKkkkk.....', // 14
  '..XWWWWWWWWWWWWWWWXKKKKKKSKKKKKKKKKSKKKKKKKKKSKKKKKKKKKkkkk.....', // 15
  '..XWWWWWWWWWWWWWWWXKKKKKKSKKKKKKKKKSKKKKKKKKKSKKKKKKKKKkkkk.....', // 16
  '..XXXXXXXXXXXXXXXXXKKKKKKSKKKKKKKKKSKKKKKKKKKSKKKKKKKKKkkkk.....', // 17
  '..XWWWWWWWWWWWWWWWXKKKKKKSKKKKKKKKKSKKKKKKKKKSKKKKKKKKKkkkE.....', // 18
  '..XWWWWWWWWWWWWWWWXKKKKKKSKKKKKKKKKSKKKKKKKKKSKKKKKKKKKkkkk.....', // 19
  '..XWWWWWWWWWWWWWWWXKKKKKKSKKKKKKKKKSKKKKKKKKKSKKKKKKKKKkkkk.....', // 20
  '..XXXXXXXXXXXXXXXXXKKKKKKSKKKKKKKKKSKKKKKKKKKSKKKKKKKKKkkkk.....', // 21
  '..XWWWWWWWWWWWWWWWXKKKKKKSKKKKKKKKKSKKKKKKKKKSKKKKKKKKKkkkk.....', // 22
  '..XWWWWWWWWWWWWWWWXKmmmmmmKKKKKKKmmmmmmKKKKKKSKKKKKKKKKkkkk.....', // 23
  '..XWWWWWWWWWWWWWWWXmmkkkkmmKKKKKmmkkkkmmKKKKKSKKKKKKKKKkkkk.....', // 24
  '.RRRRRmmmmmmRRRRRRmmRkkkkkRmRRRmmRkkkkkRmRRRRRRRRRRRRRRRmGmRR...', // 25
  '.oooommkkkkmmooooomkkRkkkRkmooomkkRkkkRkmooooooooooooooomGmoo...', // 26
  '.....mkRkkkRm.....mkkkRRRkkm...mkkkRRRkkm....SSSSSSSSSS.mGmG....', // 27
  '.....mkkRRRkm.....mkkkRRkkkm...mkkkRRkkSSSSSSSmmmmmmmmm.mGmG....', // 28
  '.....mkkRRkkm.....mkkkRkRkkm...mkkkRkRkkm....mmmmmmmmmm.mGmGm...', // 29
  '.....mkkRkRkm.....mmkSSSSSSSSSSSSSSSSSSmm.......mRRm....mGmGmG..', // 30
  '.....mmRkkkRm......mRkkkkmR.....mRkkkkmR........mRRm....mGmGmG..', // 31
  '......mmmmmm........mmmmmm.......mmmmmm.........mmmm....mGmGmGm.', // 32
  '........................................................mGmGmGmG', // 33
];
export const TRAIN_MATS = { K: '#2a2630', S: '#c9a64a', W: '#6a3a22', R: '#b02a22' };
export const IRONHORSE = { walk: [TRAIN_A, TRAIN_B] };
export const STEAM = ['.LL.', 'LLLL', 'LLLL', '.LL.'];

// Perk icons 12x12
export const PERK_ICONS = {
  quickdraw: ['......YY....', '.....YY.....', '....YY......', '...YYYYYY...', '......YY....', '.....YY.....', '....YY......', '...YY.......', '..Y.........', '............', '............', '............'],
  hollow: ['............', '....mmmm....', '...mkkkkm...', '...mymmym...', '...myyyym...', '...myyyym...', '...myyyym...', '...myyyym...', '...aaaaaa...', '...aaaaaa...', '............', '............'],
  chamber: ['....mmmm....', '..mmmmmmmm..', '.mmkkmmkkmm.', '.mmkkmmkkmm.', 'mmmmmkkmmmmm', 'mkkmmkkmmkkm', 'mkkmmmmmmkkm', 'mmmmmkkmmmmm', '.mmkkmmkkmm.', '.mmkkmmkkmm.', '..mmmmmmmm..', '....mmmm....'],
  split: ['..........yy', '........yy..', '......yy....', 'yy..........', '..yyyyyyyyyy', 'yy..........', '......yy....', '........yy..', '..........yy', '............', '............', '............'],
  pierce: ['............', '.....R......', '.....R......', 'yyyy.R.yyyy.', 'yyyyyRyyyyyy', 'yyyy.R.yyyy.', '.....R......', '.....R......', '............', '............', '............', '............'],
  deadeye: ['....RRRR....', '..RR....RR..', '.R...RR...R.', '.R...RR...R.', 'R....RR....R', 'RRRRRRRRRRRR', 'R....RR....R', '.R...RR...R.', '.R...RR...R.', '..RR....RR..', '....RRRR....', '............'],
  sharpshooter: ['.....Y......', '.....Y......', '..R..Y..R...', '..R.....R...', 'YYY.RRR.YYY.', '..R..R..R...', '..R.....R...', '.....Y......', '.....Y......', '............', '............', '............'],
  thickhide: ['..cc....cc..', '.cccc..cccc.', 'cccccccccccc', 'cccccccccccc', 'ccccccRccccc', 'cccccRRRcccc', '.ccccRRRccc.', '..ccccRcccc.', '...cccccc...', '....cccc....', '.....cc.....', '............'],
  spurs: ['............', '...m..m..m..', '....m.m.m...', '.mm.mmmmm.mm', '....mmymm...', '.mm.mmmmm.mm', '....m.m.m...', '...m..m..m..', '......m.....', '...bbbbbb...', '..bbbbbbbb..', '............'],
  magnet: ['............', '..RRR..RRR..', '..RRR..RRR..', '..RRR..RRR..', '..RRR..RRR..', '..RRR..RRR..', '..RRRRRRRR..', '...RRRRRR...', '............', '..mmm..mmm..', '..mmm..mmm..', '............'],
  horseshoe: ['............', '..mmm..mmm..', '..mkm..mkm..', '..mmm..mmm..', '..mkm..mkm..', '..mmm..mmm..', '..mmmmmmmm..', '...mkmmkm...', '....mmmm....', '............', '.....yy.....', '............'],
  dynamite: ['.......Y....', '......Y.Y...', '.......n....', '......n.....', '..RRRRRR....', '..RRRRRR....', '..RRRRRR....', '..LLLLLL....', '..RRRRRR....', '..RRRRRR....', '..RRRRRR....', '............'],
  lasso: ['...xxxxxx...', '..x......x..', '.x........x.', '.x........x.', '.x........x.', '..x......x..', '...xxxxxx...', '......x.....', '.....x......', '....x.......', '...x........', '............'],
  whiskey: ['.....kk.....', '.....xx.....', '.....xx.....', '....xxxx....', '...xxxxxx...', '...xLLLLx...', '...xLRRLx...', '...xLLLLx...', '...xxxxxx...', '...xxxxxx...', '....xxxx....', '............'],
  bountyhunter: ['..LLLLLLLL..', '..LkLkLkLL..', '..LLLLLLLL..', '..LLyyyyLL..', '..LLyLLLLL..', '..LLyyyyLL..', '..LLLLLyLL..', '..LLyyyyLL..', '..LLLLLLLL..', '..LkkkkkkL..', '..LLLLLLLL..', '............'],
  fasthands: ['....CCCC....', '..CC....C...', '.C.........C', '.C......CCC.', 'C........C..', 'C...........', 'C...........', '.C.........C', '.C........C.', '..CC....CC..', '....CCCC....', '............'],
  // v1.3 run perks (12x12)
  burning: ['.....F......', '....FF......', '....FRF.....', '...FRRF..F..', '..FRRYRF.F..', '..FRYYRFFF..', '.FRRYYYRRF..', '.FRYYYYYRF..', '.FRYYYYYRF..', '..FRYYYRF...', '...FFFFF....', '............'],
  knives: ['..........m.', '.........mm.', '........mm..', '.......mm...', '......mm....', '.....mm.....', '....mm......', '..xkm.......', '..xx........', '.xx.........', 'xx..........', '............'],
  tinstar: ['.....yy.....', '.....yy.....', '....yyyy....', 'yyyyyyyyyyyy', '.yyyykkyyyy.', '..yyykkyyy..', '...yyyyyy...', '..yyyyyyyy..', '..yyy..yyy..', '.yyy....yyy.', '.yy......yy.', '............'],
  snakeoil: ['.....kk.....', '.....xx.....', '....UUUU....', '...UUUUUU...', '...ULLLLU...', '...ULggLU...', '...ULLLLU...', '...UUUUUU...', '...UUUUUU...', '....UUUU....', '............', '............'],
  ricochet: ['Y...........', '.Y.......Y..', '..Y.....Y.Y.', '...Y...Y...Y', '....Y.Y.....', '.....Y......', '..mm........', '.mmmm.......', '..mm........', '............', '............', '............'],
  storm: ['..GGGG......', '.GGGGGGGG...', 'GGGGGGGGGG..', '.GGGGGGGG...', '....CC......', '...CC.......', '..CCCCC.....', '....CC......', '...CC.......', '..C.........', '............', '............'],
  posse: ['............', '..jj....hh..', '.jjjj..hhhh.', 'jjjjjjhhhhhh', '..ss....ss..', '..ss....ss..', '.pppp..cccc.', '.pppp..cccc.', '.p..p..c..c.', '............', '............', '............'],
  trailblazer: ['............', '.......bb...', '.......bb...', '.......bb...', '......bbb...', '.F..bbbbbb..', 'FRF.bbbbbbb.', 'FYRF........', '.FYRFF.F....', '..FFRRFRF...', '............', '............'],
  sentry: ['............', '...KKKKKK...', '.mmmmmmmmmm.', 'Kmmkmmkmmmm.', '.KKmmmmm....', '...KK.......', '...xx.......', '..x..x......', '.x....x.....', 'x......x....', '............', '............'],
  tumbleweeds: ['...xfxfx....', '..fx.f.xf...', '.xf.x.x.fx..', '.f.x.f.x.f..', '.xf.x.x.fx..', '..fx.f.xf...', '...xfxfx....', '............', '.DD.DD.DD...', '............', '............', '............'],
  vulture: ['............', 'x..........x', 'xx..xxx...xx', '.xxxxwxxxxx.', '..xxxxxxx...', '....xxx.....', '.....y......', '............', '............', '............', '............', '............'],
  explosive: ['.....Y......', '..Y..F..Y...', '...FFFFF....', '..FFRRRFF...', 'YFFRRYRRFFY.', '..FFRRRFF...', '...FFFFF....', '..Y..F..Y...', '.....Y......', '............', '............', '............'],
};
// Reworked perks keep their old look.
Object.assign(PERK_ICONS, { fan: PERK_ICONS.quickdraw, headhunter: PERK_ICONS.deadeye, lastbullet: PERK_ICONS.chamber, reloadring: PERK_ICONS.fasthands, spiked: PERK_ICONS.thickhide, afterimage: PERK_ICONS.spurs, flask: PERK_ICONS.whiskey, wanted: PERK_ICONS.bountyhunter });


// Trail map node icons
export const MUG = ['.LLLLL...', 'LLLLLLL..', 'yyyyyyymm', 'yyyyyyy.m', 'yyyyyyy.m', 'yyyyyyymm', 'yyyyyyy..', '.yyyyy...'];
export const BOSS_SKULL = ['..HHHHHH..', '.HHHHHHHH.', 'HHHHHHHHHH', 'HEEHHHHEEH', 'HEEHHHHEEH', 'HHHHkkHHHH', '.HHHHHHHH.', '..HkHkHk..', '..HHHHHH..'];

/* ------------------------------------------------------------------ */
/* Phase 4: gear icons (16x16) + gear on the cowboy                    */
/* ------------------------------------------------------------------ */
const _ = '................';
export const GEAR_ICONS = {
  revolver: ICONS.gun,
  scattergun: [_, _, _, _, '.......mmmmmmmmm', '......mmmmmmmmmm', '.xxxxxmmmmmmmmmm', 'xxxxxxxmmm......', 'xxxxxxxx.k......', 'xxxx..xk........', 'xxx.............', 'xx..............', _, _, _, _],
  rifle: [_, _, _, _, _, '..............m.', 'mmmmmmmmmmmmmmmm', 'xxxxxxxmmmmm....', 'xxxxxxxxk.......', 'xxxx...k........', 'xx..............', _, _, _, _, _],
  twin: [_, '.mmmmmmm........', '.mmmmmmm........', 'mmmmmm..........', '.xxx............', '.xxx...mmmmmmmm.', 'xxx....mmmmmmmm.', 'xx....mmmmmm....', '.......xxx......', '.......xxx......', '......xxx.......', '......xx........', _, _, _, _],
  gatling: [_, _, '....mmmmmmmmmmmm', '...kmmmmmmmmmmmm', '...kmmmmmmmmmmmm', '..xxkkmmmmmmmmm.', '..xxxxk.........', '.xxxxxxx........', '..xmmm.xmmm.....', '.mmkmm.mmkmm....', '.mkkkm.mkkkm....', '.mmkmm.mmkmm....', '..mmm...mmm.....', _, _, _],
  stetson: ICONS.hat,
  bowler: [_, _, _, '......hhhh......', '.....hhhhhh.....', '....hhhhhhhh....', '....hhhhhhhh....', '....jjjjjjjj....', '...hhhhhhhhhh...', '..hhhhhhhhhhhh..', _, _, _, _, _, _],
  sombrero: [_, '.......hh.......', '......hhhh......', '......hhhh......', '.....hhhhhh.....', '.....jjjjjj.....', '.hhhhhhhhhhhhhh.', 'hhhhhhhhhhhhhhhh', 'hh............hh', _, _, _, _, _, _, _],
  tophat: ['.....hhhhhh.....', '.....hhhhhh.....', '.....hhhhhh.....', '.....hhhhhh.....', '.....hhhhhh.....', '.....jjjjjj.....', '.....hhhhhh.....', '..hhhhhhhhhhhh..', _, _, _, _, _, _, _, _],
  cavalry: [_, _, '......hhhh......', '.....hhhhhh.....', '.....hhhhhh.....', '.....yjjjjj.....', '..hhhhhhhhhhhh..', '.hhhhhhhhhhhhhh.', 'hh............hh', _, _, _, _, _, _, _],
  duster: ICONS.duster,
  poncho: [_, '......rrrr......', '.....cwwwwc.....', '....cccccccc....', '...cccccccccc...', '..cccccccccccc..', '.RcRcRcRcRcRcRc.', '.cccccccccccccc.', '..cccccccccccc..', '..c.c.c.c.c.c.c.', _, _, _, _, _, _],
  vest: [_, '....cc....cc....', '...ccwwwwwwcc...', '...cccwwwwccc...', '...ccccwwcccc...', '...ccccwwcccc...', '...ccyywwyyccc..', '...ccccwwcccc...', '...ccccwwcccc...', '...ccccwwcccc...', '....ccc..ccc....', _, _, _, _, _],
  riding: ICONS.boots.map((r, i) => (i >= 12 ? _ : r)),
  spurred: ICONS.boots.map((r, i) => (i === 12 ? '...yy...........' : i === 13 ? '..y..y..........' : i === 14 ? '...yy...........' : r)),
  moccasins: [_, _, _, _, _, _, _, _, '....bbbbb.......', '...bbbbbbb......', '...bRyRybbbbb...', '..bbbbbbbbbbbb..', '..bbbbbbbbbbbbb.', '..BBBBBBBBBBBBB.', _, _],
  horseshoe: ICONS.charm,
  badge: ['.......SS.......', '......SSSS......', '......SSSS......', '.SSSSSSSSSSSSSS.', '..SSSSSSSSSSSS..', '...SSSSkkSSSS...', '....SSSkkSSS....', '....SSSSSSSS....', '...SSSSSSSSSS...', '...SSSS..SSSS...', '..SSS......SSS..', '..SS........SS..', _, _, _, _],
  rabbit: ['......yy........', '.....y..y.......', '......yy........', '......LL........', '.....LLLL.......', '.....LLLL.......', '....LLLLLL......', '....LLLLLL......', '....LLLLLLL.....', '...LLLLLLLLL....', '...LLLLLLLLL....', '....LiLiLiL.....', _, _, _, _],
  arrowhead: ['...aa......aa...', '.....aa..aa.....', '.......aa.......', '.....DDDDDD.....', '....DDDDDDDD....', '.....DDDDDD.....', '.....DDDDDD.....', '......DDDD......', '......DDDD......', '.......DD.......', '.......DD.......', _, _, _, _, _],
  cards: [_, '..LLLLL.........', '..LkLLLLLLL.....', '..LLLLrLLLLLLL..', '..LLLLLLLrLLLL..', '..LLLLLLLLLLkL..', '..LLLkLLLLLLLL..', '..LLLLLLrLLLLL..', '..LLLLLLLLLLLL..', '..LLLLLLLLLrLL..', '...LLLLLLLLLLL..', '.....LLLLLLLLL..', '........LLLLLL..', _, _, _],
  gunbelt: [_, _, _, _, '........m.m.m...', 'xxxxxxyyyyxmxmxx', 'xxxxxxykkyxmxmxx', 'xxxxxxykkyxmxmxx', 'xxxxxxyyyyxxxxxx', '.........xx.....', '.........xx.....', '........xxxx....', _, _, _, _],
  bandolier: ['..xx............', '..xxx...........', '...xmx..........', '....xmx.........', '.....xmx........', '......xmx.......', '.......xmx......', '........xmx.....', '.........xmx....', '..........xmx...', '...........xxx..', '............xx..', _, _, _, _],
  sash: [_, _, _, _, 'rrrrrrrrrrrrrrrr', 'RRRRRRRRRRRRRRRR', 'rrrrrrrrrrrrrrrr', 'rrrrrrrrrrrrrrrr', 'RRRRRRRRRRRrrRRR', '..........rr.r..', '.........rr...r.', '.........r......', _, _, _, _],
  lantern: [_, _, '......mmmm......', '.....m....m.....', '......kkkk......', '.....kFFFFk.....', '.....kFYYFk.....', '.....kFYYFk.....', 'xxxxxkFFFFkxxxxx', 'xxxxxkkkkkkxxxxx', 'xxxxxxyyyyxxxxxx', '......y..y......', _, _, _, _],
  shell: [_, _, _, '.....GGGGGG.....', '....GgGGGGgG....', '...GGGgGGgGGG...', '..GgGGGggGGGgG..', '..GGGgGGGGgGGG..', '..GGgGGGGGGgGG..', '...GGGGGGGGGG...', '....kkkkkkkk....', _, _, _, _, _],
  feather: ['............CC..', '..........CCCC..', '.........CCCCC..', '........CCCCC...', '.......CCyCC....', '......CCyCC.....', '.....CCyCC......', '....CCyCC.......', '...CCyCC........', '...CyCC.........', '..m.............', '.m..............', _, _, _, _],
};
/** Boss gear colour overrides (icons and the cowboy). */
export const BOSS_MATS = {
  bart: { h: '#1a1618', j: '#b02a2a' },
  kate: { m: '#4a4650', x: '#2a1a10', y: '#ff3b30' },
  undertaker: { c: '#2a2630', w: '#7a7088' },
  ironhorse: { b: '#5a5a64', B: '#2a2a32' },
  mossback: { G: '#5a8a3a', g: '#2e5a24' },
  jack: { x: '#3a2a3a', F: '#7aff6a', Y: '#d8ffb0' },
};
/** Star sprinkles drawn over the Stetson of Stars. */
export const STAR_SPRINKLE = { 3: '.....z..........', 5: '..........z.....', 9: '...........z....' };

/** Coat / boot / hat colours. Coats and boots follow the item's rarity; hats keep their type colour with a rarity band. */
export const COAT_COLORS = ['#8a6a45', '#5a7a3a', '#3a5a8a', '#6a3a8a', '#b0702a', '#8a2222'];
export const BOOT_COLORS = ['#5a3a24', '#4a5a2a', '#2a3a5a', '#4a2a5a', '#8a5a1a', '#6a1a1a'];
export const HAT_COLORS = { stetson: '#7a4b2a', bowler: '#2e2a30', sombrero: '#c9a25a', tophat: '#262229', cavalry: '#2f3e66' };
/** Per-Unique colour overrides (icons and the cowboy). */
export const UNIQUE_MATS = {
  peacemaker: { m: '#d8b040', x: '#e8e0d0' },
  widowmaker: { m: '#3a3640', x: '#5a1a1a' },
  gavel: { m: '#b8bec6', x: '#3a2412', y: '#ffd23a' },
  organ: { m: '#8a2a2a', k: '#2a0a0a', x: '#3a1a1a' },
  stetson: { h: '#1e2a5a', j: '#ffd23a' },
  ghost: { c: '#d8e0e8', w: '#b8c4d0' },
  rattler: { b: '#6a8a3a', B: '#3a5a1a' },
  goldspurs: { b: '#d8a520', B: '#a07018' },
};

/** Icon rows + mats for an item (rarity colours passed in from the art style). */
export function itemIcon(it, rarityCols) {
  let rows = GEAR_ICONS[it.base] || ICONS[it.slot];
  const mats = {};
  if (it.slot === 'hat') { mats.h = HAT_COLORS[it.base] || '#7a4b2a'; mats.j = it.rarity ? rarityCols[it.rarity] : '#3b2416'; }
  if (it.slot === 'duster') mats.c = COAT_COLORS[it.rarity];
  if (it.slot === 'boots') { mats.b = BOOT_COLORS[it.rarity]; mats.B = shadeHex(BOOT_COLORS[it.rarity], -0.3); }
  if (it.uniq) Object.assign(mats, UNIQUE_MATS[it.uniq] || {});
  if (it.boss) Object.assign(mats, BOSS_MATS[it.boss] || {});
  if (it.uniq === 'stetson') rows = withRows(rows, STAR_SPRINKLE);
  return { rows, mats };
}

function shadeHex(hex, k) {
  const n = parseInt(hex.slice(1), 16), f = (c) => Math.max(0, Math.min(255, Math.round(c * (1 + k))));
  return '#' + [n >> 16, (n >> 8) & 255, n & 255].map((c) => f(c).toString(16).padStart(2, '0')).join('');
}

// Hats replace rows 0-4 of the cowboy.
const HAT_ROWS = {
  stetson: null, // the default hat
  bowler: ['......................', '.........hhhh.........', '........hhhhhh........', '........jjjjjj........', '.......hhhhhhhh.......'],
  sombrero: ['..........hh..........', '.........hhhh.........', '.........hhhh.........', '........jjjjjj........', '..hhhhhhhhhhhhhhhhhh..'],
  tophat: ['........hhhhhh........', '........hhhhhh........', '........hhhhhh........', '........jjjjjj........', '......hhhhhhhhhh......'],
  cavalry: ['......................', '.........hhhh.........', '........hhhhhhy.......', '........jjjjjj........', '....hhhhhhhhhhhhhh....'],
};
const NO_HAT = ['......................', '......................', '.........jjjj.........', '........jjjjjj........', '........jjjjjj........']; // bare head: hair

function editRows(rows, fn) { return rows.map((r, y) => r.split('').map((c, x) => fn(c, x, y)).join('')); }

/** Gun pixels in the hand for each gun type (shoot frames) + holster for idle/walk. */
function gunEdit(rows, base, shooting) {
  if (base === 'revolver' || !base) return rows;
  return editRows(rows, (c, x, y) => {
    if (shooting) {
      if (base === 'rifle') { if (y === 11 && x === 17) return 's'; if (y === 11 && x >= 18) return 'm'; if (y === 12 && (x === 15 || x === 16)) return 'x'; }
      if (base === 'scattergun') { if (y === 10 && x >= 19) return 'm'; if (y === 11 && x >= 19) return 'm'; }
      if (base === 'gatling') { if ((y === 10 || y === 11 || y === 12) && x >= 18) return y === 11 ? 'k' : 'm'; }
      if (base === 'twin' && y === 14 && x === 4) return 'm';
    } else {
      if (base === 'rifle' && (y === 12 || y === 13 || y === 14) && x === 17 && c === '.') return 'm'; // slung on the back
      if (base === 'twin' && (y === 15 || y === 16) && x === 4 && c === '.') return 'm';
      if (base === 'gatling' && y >= 13 && y <= 15 && x >= 17 && x <= 18 && c === '.') return 'm';
      if (base === 'scattergun' && y >= 13 && y <= 16 && x === 18 && c === '.') return 'm';
    }
    return c;
  });
}

/** Coat styles recolour/reshape the 'c' coat; the default (no duster) is the plain tan coat. */
function coatEdit(rows, base) {
  if (!base) return rows;
  return editRows(rows, (c, x, y) => {
    if (base === 'duster' && (y === 18 || y === 19) && (x === 7 || x === 14) && c === '.') return 'c'; // long tails
    if (base === 'poncho') { if (y === 12 && (c === 'c' || c === 'w') && x % 2 === 0) return 'R'; if (y >= 10 && y <= 12 && c === 'w') return 'c'; }
    if (base === 'vest' && y >= 10 && y <= 12 && c === 'c' && (x <= 6 || x >= 15) && x < 17) return 'w';
    return c;
  });
}

function bootEdit(rows, base) {
  if (base !== 'spurred') return rows;
  return editRows(rows, (c, x, y) => (y === 21 && c === '.' && (x === 7 || x === 15) ? 'y' : c));
}

/** Cowboy frames + mats for an equipped gear set. */
export function gearCowboy(gear, rarityCols) {
  const g = gear || {};
  const hat = g.hat, coat = g.duster, boots = g.boots, gun = g.gun;
  const dressed = (rows, shooting) => {
    let out = rows;
    if (hat) out = withRows(out, Object.fromEntries((HAT_ROWS[hat.base] || COWBOY_TOP.slice(0, 5)).map((r, i) => [i, r])));
    else out = withRows(out, Object.fromEntries(NO_HAT.map((r, i) => [i, r])));
    if (hat && hat.uniq === 'stetson') out = withRows(out, { 1: '.........hzhh.........', 2: '........hhhhzh........' });
    out = coatEdit(out, coat && coat.base);
    out = bootEdit(out, boots && boots.base);
    return gunEdit(out, gun && gun.base, shooting);
  };
  // idle bob frame shifts the top down a pixel: dress first, then shift
  const idle0 = dressed(cowboyFrame(LEGS_IDLE), false);
  const frames = {
    idle: [idle0, shiftDown(idle0, 0, 14, 1)],
    walk: [LEGS_W1, LEGS_IDLE, LEGS_W3, LEGS_IDLE].map((l) => dressed(cowboyFrame(l), false)),
    shoot: COWBOY.shoot.map((f) => dressed(f, true)),
  };
  const mats = {};
  if (hat) { mats.h = HAT_COLORS[hat.base] || '#7a4b2a'; mats.j = hat.rarity ? rarityCols[hat.rarity] : '#3b2416'; }
  else mats.j = '#3b2416';
  if (coat) mats.c = COAT_COLORS[coat.rarity];
  if (boots) { mats.b = BOOT_COLORS[boots.rarity]; mats.B = shadeHex(BOOT_COLORS[boots.rarity], -0.3); }
  for (const it of [hat, coat, boots]) if (it && it.uniq) Object.assign(mats, UNIQUE_MATS[it.uniq] || {});
  for (const it of [hat, coat, boots]) if (it && it.boss) Object.assign(mats, BOSS_MATS[it.boss] || {});
  if (gun && gun.uniq && UNIQUE_MATS[gun.uniq]) mats.m = UNIQUE_MATS[gun.uniq].m;
  if (gun && gun.boss && BOSS_MATS[gun.boss]) mats.m = BOSS_MATS[gun.boss].m;
  const id = (it) => it.base + (it.uniq || '') + (it.boss || '') + it.rarity;
  const key = ['g', hat ? id(hat) : '-', coat ? id(coat) : '-', boots ? id(boots) : '-', gun ? gun.base + (gun.uniq || '') + (gun.boss || '') : '-'].join('.');
  return { frames, mats, key };
}
