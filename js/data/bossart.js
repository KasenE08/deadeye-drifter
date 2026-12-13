// v1.6 boss art: the 6 bosses redrawn at about 2x the cowboy (25px -> ~50px tall),
// 3 phase looks each. Same format as sprites.js: rows of material letters; the
// engine shades, outlines and grades. Drawn with a tiny shape kit (G) so each
// phase is the same body with parts swapped, torn, lit or grown.
// BOSS_ART2[id] = [phase1, phase2, phase3], each { mats, sets: { walk: [f0, f1], ... } }

class G {
  constructor(w, h) { this.w = w; this.h = h; this.a = Array.from({ length: h }, () => Array(w).fill('.')); }
  p(x, y, c) { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.a[y][x] = c; return this; }
  get(x, y) { return (x >= 0 && y >= 0 && x < this.w && y < this.h) ? this.a[y][x] : '.'; }
  r(x, y, w, h, c) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.p(i, j, c); return this; }
  rows(y0, x0, list) { list.forEach((s, j) => { for (let i = 0; i < s.length; i++) if (s[i] !== '.') this.p(x0 + i, y0 + j, s[i]); }); return this; }
  ell(cx, cy, rx, ry, c) { for (let y = -Math.ceil(ry); y <= Math.ceil(ry); y++) for (let x = -Math.ceil(rx); x <= Math.ceil(rx); x++) if ((x * x) / (rx * rx) + (y * y) / (ry * ry) <= 1.05) this.p(cx + x, cy + y, c); return this; }
  line(x0, y0, x1, y1, c, th = 1) { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1); for (let i = 0; i <= n; i++) this.r(Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n), th, th, c); return this; }
  /** Trapezoid rows y0..y1, left/right edges interpolated. */
  trap(y0, y1, l0, r0, l1, r1, c) { for (let y = y0; y <= y1; y++) { const f = y1 === y0 ? 0 : (y - y0) / (y1 - y0); this.r(Math.round(l0 + (l1 - l0) * f), y, Math.round(r0 + (r1 - r0) * f) - Math.round(l0 + (l1 - l0) * f) + 1, 1, c); } return this; }
  /** Replace c1 with c2 only where it already is (within a box). */
  swapIn(x, y, w, h, from, to) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (this.get(i, j) === from) this.p(i, j, to); return this; }
  clear(x, y, w, h) { return this.r(x, y, w, h, '.'); }
  out() { return this.a.map((r) => r.join('')); }
}
const flipRows = (rows) => rows.map((r) => [...r].reverse().join(''));

/* ================= BLACK BART ================= */
// 44x50 gunslinger. P1: one revolver, long black coat, hat pulled low.
// P2: hat shot off (bare head, slicked hair), coat thrown open, 2nd gun.
// P3: bloodied, torn bandana, red eyes, both guns smoking.
const BART_MATS = { K: '#262030', P: '#141018', p: '#3a3440', h: '#1e181c', v: '#6a2228', r: '#b0302c', s: '#d89a72', f: '#b8785a', w: '#d8cdb6', m: '#a8b0ba', b: '#2e1e1a', a: '#5a3a24', y: '#e0b040', G: '#5a5560', o: '#9a1f22', L: '#d8d2c8' };
const revolver = (g, x, y, dir, metal = 'm') => { // grip at (x,y), barrel pointing dir (+1 right / -1 left)
  g.r(dir > 0 ? x : x - 6, y, 7, 2, metal).p(x + dir * 6, y - 1, metal); // barrel + sight
  g.r(dir > 0 ? x : x - 2, y + 2, 3, 2, 'G').p(x + dir * 3, y + 2, 'G'); // cylinder
  g.r(dir > 0 ? x - 1 : x, y + 2, 2, 4, 'a').p(dir > 0 ? x - 2 : x + 2, y + 5, 'a'); // grip
};
function bart(ph, fr = 0) {
  const g = new G(46, 52), cx = 23, st = fr ? 1 : 0;
  // legs + boots (stride)
  g.r(17 - st, 39, 5, 8, 'p').r(24 + st, 39, 5, 8, 'p').r(17 - st, 39, 1, 8, 'P').r(24 + st, 39, 1, 8, 'P');
  g.r(16 - st, 46, 7, 4, 'b').r(23 + st, 46, 7, 4, 'b').r(15 - st, 49, 8, 1, 'b').r(23 + st, 49, 8, 1, 'b');
  g.p(14 - st, 48, 'm').p(31 + st, 48, 'm').p(13 - st, 48, 'y').p(32 + st, 48, 'y');
  // long coat: shoulders, body, flared tails with a back split
  g.ell(cx, 23, 10, 3, 'K');
  g.trap(23, 42, 13, 33, 10, 36, 'K').clear(21, 39, 5, 4).r(21, 38, 5, 1, 'P');
  if (ph === 3) for (const [x, y] of [[10, 42], [11, 42], [13, 41], [35, 42], [36, 41], [33, 42], [17, 42]]) g.p(x, y, '.');
  if (ph >= 2) { // thrown open: shirt, vest, gunbelt with two holsters
    g.trap(23, 37, 19, 27, 18, 28, 'w').trap(24, 36, 18, 19, 17, 19, 'v').trap(24, 36, 27, 28, 27, 29, 'v');
    g.trap(23, 40, 17, 17, 15, 16, 'P').trap(23, 40, 29, 29, 30, 31, 'P');
    g.r(16, 34, 15, 2, 'a').r(22, 34, 3, 2, 'y').p(23, 30, 'G').p(23, 27, 'G');
  } else { // closed: lapels in a V, belt under the coat
    g.line(19, 23, 23, 31, 'P').line(27, 23, 23, 31, 'P').trap(23, 27, 20, 26, 22, 24, 'w').p(23, 28, 'w');
    g.line(23, 31, 23, 41, 'P'); g.r(14, 34, 19, 1, 'P');
  }
  // sleeves (a dark crease separates them from the coat), hands
  g.trap(23, 34, 11, 14, 9, 13, 'K').trap(23, 34, 32, 35, 33, 37, 'K').line(14, 26, 14, 34, 'P').line(32, 26, 32, 34, 'P');
  g.r(9, 35, 4, 3, 's').r(33, 35, 4, 3, 's');
  revolver(g, 37, 34, 1);
  if (ph >= 2) revolver(g, 8, 34, -1);
  if (ph === 3) { g.p(28, 29, 'o').p(29, 30, 'o').p(28, 31, 'o').p(15, 27, 'o').p(16, 28, 'o'); }
  // bandana
  if (ph === 3) g.trap(19, 23, 17, 29, 21, 25, 'r').p(17, 19, '.').p(18, 20, '.').p(29, 19, '.').p(25, 23, '.').r(30, 21, 2, 1, 'r').p(32, 22, 'r').p(33, 23, 'r');
  else g.trap(19, 24, 16, 30, 22, 24, 'r').p(23, 24, 'v');
  // head: face, eyes, nose, handlebar moustache, stubble
  g.ell(cx, 13, 7, 6.5, 's');
  g.r(16, 16, 15, 1, 'h').p(15, 17, 'h').p(31, 17, 'h').r(20, 15, 7, 1, 'h'); // handlebar
  g.r(18, 18, 11, 1, 'f').r(20, 19, 7, 1, 'f').p(19, 18, 'h').p(23, 19, 'h').p(26, 18, 'h').p(21, 18, 'h'); // stubble jaw
  g.p(23, 14, 'f').p(24, 14, 'f'); // nose shadow
  const eye = ph === 3 ? 'E' : 'e', whites = ph === 3 ? 'o' : 'z';
  g.r(18, 11, 3, 2, whites).r(26, 11, 3, 2, whites).r(19, 11, 2, 2, eye).r(26, 11, 2, 2, eye);
  if (ph === 1) {
    // hat pulled low: brim shades the eyes
    g.r(17, 11, 12, 1, 'f').swapIn(18, 11, 12, 1, 'z', 'k').swapIn(18, 11, 12, 1, 'e', 'k').p(19, 12, 'z').p(27, 12, 'z');
    g.ell(cx, 5, 7, 4.5, 'K').r(16, 5, 15, 5, 'K').r(16, 8, 15, 1, 'v').clear(16, 1, 2, 2).clear(29, 1, 2, 2).p(23, 1, '.').r(21, 2, 5, 1, 'P');
    g.ell(cx, 10, 16, 1.5, 'K').p(6, 9, 'K').p(40, 9, 'K').p(5, 8, 'K').p(41, 8, 'K');
  } else {
    // hat's gone: slicked-back black hair with a parting
    g.ell(cx, 8, 7.5, 3.5, 'h').r(16, 8, 15, 2, 'h').p(16, 10, 'h').p(30, 10, 'h').p(16, 11, 'h').p(30, 11, 'h').line(20, 5, 21, 8, 'P');
    g.r(17, 10, 4, 1, 'h').r(26, 10, 4, 1, 'h'); // brows
    if (ph === 3) { g.r(17, 10, 4, 1, 'h').line(18, 9, 21, 10, 'h').line(29, 9, 26, 10, 'h'); g.line(27, 6, 29, 9, 'o').p(29, 10, 'o').p(30, 12, 'o').p(30, 13, 'o'); }
  }
  if (ph === 3) { // smoke off both muzzles
    g.ell(44, 31, 1, 1, 'L').ell(43, 27, 1.5, 1.5, 'L').ell(45, 23, 1, 1, 'L').ell(2, 31, 1, 1, 'L').ell(3, 27, 1.5, 1.5, 'L').ell(1, 23, 1, 1, 'L');
  }
  return g.out();
}
const BART = [1, 2, 3].map((ph) => ({ mats: BART_MATS, sets: { walk: [bart(ph, 0), bart(ph, 1)] } }));


/* ================= CANNONBALL KATE ================= */
// P1: cavalry officer wheeling a brass cannon. P2: cannon on her shoulder,
// scorched uniform, hair loose. P3: rides a burning powder-keg cart, fuse lit, cannon red-hot.
const KATE_MATS = { c: '#2f467e', P: '#1e2e58', p: '#34487a', y: '#f0c040', s: '#e8b08a', f: '#c88a6a', j: '#a8441e', J: '#7a2e14', h: '#2a3a6a', b: '#2e1c14', a: '#4a2e1a', w: '#e8e0d0', O: '#c8962e', U: '#f0d070', Q: '#7a5418', W: '#8a5a32', X: '#5d3a1f', m: '#8a8f9a', k: '#1e1612', n: '#3a3a3a', L: '#d8d0c0' };
const KATE_HOT = { O: '#d8502a', U: '#ffb060', Q: '#8a2418' };
/** Kate's body (34 wide, 48 tall) at (x0,y0). arm: 'down' | 'up' (holding something over the shoulder). */
function kateBody(g, x0, y0, ph, fr, arm = 'down', legs = true) {
  const X = (x) => x0 + x, Y = (y) => y0 + y, st = fr ? 1 : 0;
  // hair behind the head
  if (ph >= 2) g.trap(Y(6), Y(25), X(9), X(25), X(6), X(28), 'j').trap(Y(14), Y(25), X(6), X(7), X(5), X(6), 'J').trap(Y(14), Y(25), X(27), X(28), X(28), X(29), 'J').p(X(6), Y(23), 'j').p(X(27), Y(23), 'j').p(X(28), Y(21), 'j');
  else g.ell(X(23), Y(12), 3, 3, 'j').p(X(25), Y(10), 'J');
  if (legs) {
    g.r(X(11) - st, Y(34), 5, 9, 'p').r(X(18) + st, Y(34), 5, 9, 'p').r(X(15) - st, Y(34), 1, 9, 'y').r(X(18) + st, Y(34), 1, 9, 'y');
    g.r(X(10) - st, Y(42), 7, 5, 'b').r(X(18) + st, Y(42), 7, 5, 'b').r(X(10) - st, Y(41), 7, 1, 'a').r(X(18) + st, Y(41), 7, 1, 'a');
  }
  // tunic: short cavalry jacket, gold buttons, yellow sash/belt
  g.ell(X(17), Y(20), 9, 3, 'c').trap(Y(20), Y(35), X(9), X(25), X(8), X(26), 'c');
  g.r(X(8), Y(30), 19, 2, 'a').r(X(16), Y(30), 3, 2, 'y');
  for (const yy of [22, 25, 28, 33]) g.p(X(17), Y(yy), 'y');
  g.line(X(13), Y(19), X(16), Y(29), 'P').line(X(21), Y(19), X(18), Y(29), 'P');
  g.r(X(9), Y(19), 3, 1, 'y').r(X(23), Y(19), 3, 1, 'y'); // epaulettes
  // sleeves + hands
  g.trap(Y(20), Y(31), X(6), X(9), X(5), X(8), 'c').r(X(5), Y(31), 4, 1, 'y').r(X(5), Y(32), 4, 3, 's');
  if (arm === 'down') g.trap(Y(20), Y(31), X(25), X(28), X(26), X(29), 'c').r(X(26), Y(31), 4, 1, 'y').r(X(26), Y(32), 4, 3, 's');
  if (ph >= 2) { // scorch marks + a torn sleeve
    for (const [x, y] of [[10, 26], [11, 27], [22, 33], [23, 32], [20, 24], [9, 33]]) g.p(X(x), Y(y), 'k');
    g.p(X(5), Y(30), '.').p(X(6), Y(29), 'k').p(X(8), Y(35), '.');
  }
  // collar + neck
  g.r(X(14), Y(16), 7, 3, 's').r(X(13), Y(18), 9, 1, 'c').r(X(13), Y(17), 1, 2, 'y').r(X(21), Y(17), 1, 2, 'y');
  // head
  g.ell(X(17), Y(10), 6.5, 6, 's');
  g.r(X(13), Y(9), 3, 2, 'w').r(X(19), Y(9), 3, 2, 'w').r(X(14), Y(9), 2, 2, 'e').r(X(19), Y(9), 2, 2, 'e');
  g.p(X(16), Y(12), 'f').p(X(17), Y(12), 'f').r(X(15), Y(14), 4, 1, 'r');
  g.p(X(12), Y(13), 'i').p(X(22), Y(13), 'i');
  if (ph >= 2) g.p(X(13), Y(14), 'k').p(X(21), Y(7), 'k'); // soot on her face
  // hat: kepi (P1), then gone and the hair falls loose
  if (ph === 1) {
    g.trap(Y(0), Y(6), X(11), X(22), X(10), X(23), 'h').r(X(10), Y(5), 14, 1, 'y').r(X(8), Y(7), 13, 1, 'k').r(X(10), Y(6), 14, 1, 'h');
    g.r(X(12), Y(7), 11, 1, 'j').p(X(11), Y(8), 'j').p(X(23), Y(8), 'j');
  } else {
    g.ell(X(17), Y(5), 7.5, 4, 'j').r(X(10), Y(6), 15, 2, 'j').p(X(10), Y(8), 'j').p(X(24), Y(8), 'j').p(X(24), Y(9), 'j').line(X(14), Y(3), X(12), Y(7), 'J').line(X(20), Y(3), X(22), Y(7), 'J');
    g.p(X(9), Y(2), 'j').p(X(26), Y(3), 'j').p(X(8), Y(4), 'j');
  }
}
/** Brass cannon barrel from (x0,y) to the right, length len, breech radius r. */
function barrel(g, x0, y, len, r = 4) {
  for (let i = 0; i <= len; i++) { const rr = Math.round(r - (i / len) * 1.5); g.r(x0 + i, y - rr, 1, rr * 2 + 1, 'O'); g.p(x0 + i, y - rr, 'U'); g.p(x0 + i, y + rr, 'Q'); }
  g.ell(x0, y, 2, r, 'O').p(x0 - 2, y, 'Q').p(x0 - 3, y, 'Q'); // cascabel knob
  g.r(x0 + len - 1, y - r, 2, r * 2 + 1, 'U').r(x0 + 8, y - r - 1, 2, r * 2 + 3, 'Q'); // muzzle ring + reinforce band
  g.r(x0 + len + 1, y - 1, 1, 3, 'k');
}
function wheel(g, cx, cy, R, spin = 0) {
  g.ell(cx, cy, R, R, 'W').ell(cx, cy, R - 2, R - 2, '.');
  for (let k = 0; k < 6; k++) { const a = spin + k * Math.PI / 3; g.line(cx, cy, cx + Math.cos(a) * (R - 1), cy + Math.sin(a) * (R - 1), 'X'); }
  g.ell(cx, cy, 1.5, 1.5, 'm');
}
function kate(ph, fr = 0) {
  if (ph === 1) {
    const g = new G(82, 52);
    // carriage trail on the ground, wheel, barrel, then Kate gripping the trail
    g.line(32, 44, 58, 36, 'X', 2).line(32, 46, 58, 38, 'W', 1);
    barrel(g, 42, 30, 34, 5);
    wheel(g, 56, 41, 10, fr * 0.5);
    kateBody(g, 0, 4, 1, fr, 'down');
    g.r(28, 38, 6, 3, 'X'); // she holds the trail handle
    return g.out();
  }
  if (ph === 2) {
    const g = new G(66, 54);
    // (the cannon is longer than she is tall: it rests across both shoulders)
    barrel(g, 4, 23, 56, 5); // across her shoulders behind the neck, muzzle ahead
    kateBody(g, 6, 6, 2, fr, 'up');
    g.r(32, 18, 4, 3, 's').r(31, 21, 5, 2, 'c'); // her hand on top of the barrel
    return g.out();
  }
  // P3: powder-keg cart
  const g = new G(84, 58);
  // flames off the back of the cart
  const fl = fr ? 1 : 0;
  for (const [x, y, rx, ry, c] of [[6, 42, 5, 7, 'F'], [4, 36 - fl, 3, 5, 'F'], [7, 44, 3, 4, 'Y'], [11, 38 + fl, 3, 6, 'F'], [12, 41, 2, 3, 'Y'], [2, 46, 2, 3, 'E']]) g.ell(x, y, rx, ry, c);
  // the keg: a huge barrel lying on its side, iron hoops, POWDER in chalk
  g.ell(40, 40, 28, 10, 'W').r(12, 34, 57, 13, 'W');
  for (const x of [16, 30, 50, 64]) g.r(x, 30, 2, 21, 'm');
  for (let x = 14; x < 68; x += 5) g.line(x, 31, x, 49, 'X');
  g.ell(68, 40, 3, 9, 'X').ell(68, 40, 1.5, 6, 'a');
  for (const [x, y] of [[34, 38], [36, 38], [38, 38], [41, 38], [43, 38], [46, 38]]) g.r(x, y, 1, 3, 'L');
  // fuse with a spark
  g.line(56, 31, 60, 24, 'a').line(60, 24, 63, 22, 'a'); g.p(64, 21, 'Y').p(65, 20, 'F').p(63, 20, 'F').p(64, 19, 'E').p(66, 22, 'Y');
  // wheels
  wheel(g, 22, 50, 7, fr * 0.6); wheel(g, 58, 50, 7, fr * 0.6 + 0.3);
  // Kate stands in the cart, waist up, red-hot cannon on her shoulder
  barrel(g, 20, 15, 58, 5);
  kateBody(g, 22, -2, 3, 0, 'up', false);
  g.r(48, 10, 4, 3, 's').r(47, 13, 5, 2, 'c');
  g.r(28, 29, 22, 3, 'W').r(28, 32, 22, 1, 'X');
  for (const [x, y] of [[80, 13], [81, 15], [80, 18]]) g.p(x, y, 'F');
  return g.out();
}
const KATE = [1, 2, 3].map((ph) => ({ mats: ph === 3 ? { ...KATE_MATS, ...KATE_HOT } : KATE_MATS, sets: { walk: [kate(ph, 0), kate(ph, 1)] } }));


/* ================= THE UNDERTAKER ================= */
// P1: tall, gaunt, top hat and shovel. P2: skin cracks to show bone, green ghost
// eyes, a coffin strapped on his back. P3: floating skeleton in a tattered coat,
// the coffin lid as a shield.
const UND_MATS = { K: '#211c28', P: '#120e16', p: '#2c2734', s: '#cdc3b4', f: '#a89c8c', H: '#e4dccb', h: '#9a8f80', W: '#5a3a24', X: '#3a2416', m: '#8a8f9a', x: '#6a4a2a', r: '#7a1f2a', C: '#7dffb0', w: '#d8d0c0', L: '#b8f0d0' };
function coffin(g, cx, y0, w, h, c = 'W') { // hexagonal coffin outline, filled
  const sh = Math.round(h * 0.28);
  for (let y = 0; y <= h; y++) { const half = y < sh ? (w / 2) * (0.62 + 0.38 * y / sh) : (w / 2) * (1 - 0.42 * (y - sh) / (h - sh)); g.r(Math.round(cx - half), y0 + y, Math.round(half * 2), 1, c); }
}
function und(ph, fr = 0) {
  const g = new G(46, 60), cx = 22, bob = ph === 3 ? (fr ? 1 : 0) : 0, st = fr && ph < 3 ? 1 : 0;
  if (ph === 2) { coffin(g, cx, 1, 36, 52); coffin(g, cx, 3, 31, 48, 'x'); for (const y of [16, 30, 42]) { g.r(4, y, 3, 2, 'm').r(39, y, 3, 2, 'm'); } g.r(13, 30, 20, 2, 'a'); } // on his back, strap across
  const Y = (y) => y - bob;
  // legs (long and thin) or ghost tatters
  if (ph < 3) {
    g.r(17 - st, Y(42), 4, 12, 'p').r(24 + st, Y(42), 4, 12, 'p');
    g.r(15 - st, Y(53), 7, 3, 'P').r(23 + st, Y(53), 7, 3, 'P').r(15 - st, Y(56), 7, 1, 'P').r(23 + st, Y(56), 7, 1, 'P');
  } else {
    for (let k = 0; k < 6; k++) { const x = 13 + k * 4, len = 6 + ((k * 7 + fr * 3) % 5); g.trap(Y(44), Y(44 + len), x, x + 3, x + 1, x + 1, 'K'); }
    g.ell(cx, 56, 7, 1.5, 'C').ell(cx, 56, 4, 1, 'L'); g.p(14, Y(54), 'C').p(31, Y(53), 'C').p(20, Y(58), 'C');
  }
  // frock coat: narrow, long tails
  g.ell(cx, Y(22), 7, 2.5, 'K').trap(Y(22), Y(45), 16, 29, 13, 32, 'K');
  g.line(22, Y(22), 22, Y(45), 'P').trap(Y(22), Y(30), 19, 25, 21, 23, 'w').r(21, Y(23), 3, 1, 'P').p(22, Y(24), 'P'); // shirt + string tie
  if (ph === 3) { // coat hangs open on a ribcage, tattered hem
    g.trap(Y(23), Y(36), 18, 26, 19, 25, 'P'); for (let y = 25; y <= 35; y += 2) g.r(19, Y(y), 7, 1, 'H'); g.r(22, Y(24), 1, 13, 'H');
    for (const x of [12, 15, 18, 27, 30, 33]) g.clear(x, Y(43 + (x % 3)), 2, 4);
  }
  // arms: long, thin
  g.trap(Y(23), Y(38), 13, 15, 11, 13, 'K').trap(Y(23), Y(38), 30, 32, 32, 34, 'K').line(15, Y(26), 14, Y(38), 'P').line(30, Y(26), 31, Y(38), 'P');
  const hand = ph === 1 ? 's' : 'H';
  g.r(11, Y(38), 3, 4, hand).r(32, Y(38), 3, 4, hand).p(11, Y(42), hand).p(13, Y(42), hand).p(32, Y(42), hand).p(34, Y(42), hand);
  if (ph >= 2) { g.p(11, Y(39), 'h').p(34, Y(40), 'h'); }
  // shovel in the right hand
  g.line(35, Y(8), 35, Y(46), 'x', 2).r(33, Y(7), 6, 2, 'x');
  g.trap(Y(46), Y(55), 32, 39, 33, 38, 'm').p(35, Y(56), 'm').p(36, Y(56), 'm').p(34, Y(47), 'S');
  if (ph === 3) { // coffin lid shield on the left arm, cross nailed on
    coffin(g, 10, Y(22), 16, 30); coffin(g, 10, Y(24), 12, 26, 'x'); g.r(9, Y(28), 2, 14, 'y').r(6, Y(32), 8, 2, 'y');
    for (const [x, y] of [[4, 25], [15, 25], [5, 46], [14, 46]]) g.p(x, Y(y), 'm');
  }
  // head: long gaunt face, hollow cheeks, then bone
  const sk = ph === 3 ? 'H' : 's';
  g.ell(cx, Y(16), 5.5, 7, sk).r(19, Y(22), 7, 2, sk);
  if (ph < 3) {
    g.r(17, Y(17), 1, 4, 'f').r(27, Y(17), 1, 4, 'f'); // hollow cheeks
    g.r(19, Y(21), 7, 1, 'P').p(20, Y(22), 'f').p(24, Y(22), 'f'); // thin grim mouth
    g.r(18, Y(14), 3, 2, 'P').r(24, Y(14), 3, 2, 'P'); // sunken sockets
    if (ph === 1) g.p(19, Y(14), 'r').p(25, Y(14), 'r'); else g.r(19, Y(14), 2, 2, 'C').r(24, Y(14), 2, 2, 'C');
    g.p(22, Y(17), 'f').p(22, Y(18), 'f');
    if (ph === 2) { g.r(23, Y(17), 3, 3, 'H').p(26, Y(18), 'h').line(24, Y(16), 27, Y(12), 'h').r(18, Y(19), 2, 2, 'H').p(17, Y(20), 'h'); }
  } else {
    g.r(18, Y(13), 3, 3, 'P').r(24, Y(13), 3, 3, 'P').p(19, Y(14), 'C').p(25, Y(14), 'C').p(20, Y(14), 'C').p(24, Y(14), 'C');
    g.p(22, Y(17), 'P').p(21, Y(18), 'P').p(23, Y(18), 'P'); // nose hole
    g.r(19, Y(21), 7, 1, 'P'); for (let x = 19; x <= 25; x += 2) g.p(x, Y(22), 'P'); // teeth
    g.clear(17, Y(19), 1, 3).clear(27, Y(19), 1, 3);
  }
  // top hat (dented by P2, battered with a crown hole by P3)
  g.r(16, Y(0), 13, 9, 'K').r(16, Y(7), 13, 1, 'r').ell(cx, Y(9), 10, 1.2, 'K');
  if (ph >= 2) g.clear(25, Y(0), 4, 2).p(24, Y(1), 'P');
  if (ph === 3) { g.clear(17, Y(0), 2, 1).r(20, Y(2), 2, 2, 'P'); g.p(27, Y(4), 'C'); }
  return g.out();
}
const UNDERTAKER = [1, 2, 3].map((ph) => ({ mats: UND_MATS, sets: { walk: [und(ph, 0), und(ph, 1)] } }));


/* ================= THE IRON HORSE ================= */
// P1: black steam locomotive with brass trim. P2: armour plates bolted on, the
// boiler glows red-hot and throws sparks. P3: runaway: its front becomes a
// snarling face, fire roaring from the stack.
const IRON_MATS = { K: '#24212a', P: '#141218', O: '#c8a04a', U: '#f0d07a', Q: '#7a5a20', R: '#b02a22', m: '#9aa0aa', S: '#c9d2da', W: '#6a3a22', X: '#45261a', D: '#565a66', d: '#3e414b', G: '#7a7f8a' };
function driver(g, cx, cy, R, spin) {
  g.ell(cx, cy, R, R, 'm').ell(cx, cy, R - 1.5, R - 1.5, 'K');
  for (let k = 0; k < 8; k++) { const a = spin + k * Math.PI / 4; g.line(cx, cy, cx + Math.cos(a) * (R - 2), cy + Math.sin(a) * (R - 2), 'R'); }
  g.ell(cx, cy, 1.5, 1.5, 'O');
}
function iron(ph, fr = 0) {
  const g = new G(97, 56), spin = fr * 0.4;
  // smoke / fire from the stack
  if (ph === 1) { g.ell(70, 3, 4, 2.5, 'L').ell(62, 2, 3, 2, 'L').ell(55, 1, 2, 1, 'L'); }
  if (ph >= 2) for (const [x, y] of [[66, 2], [74, 4], [61, 6], [79, 1], [70, 0], [57, 3]]) g.p(x + (fr ? 1 : 0), y, ph === 3 ? 'E' : 'Y');
  if (ph === 3) { g.ell(70, 5, 6, 5, 'E').ell(70, 6, 4, 4, 'F').ell(70, 7, 2, 2.5, 'Y').ell(64 - fr, 2, 3, 2, 'F').ell(76 + fr, 1, 2, 2, 'F'); }
  // cab (back), roof, window
  g.r(4, 12, 26, 28, 'W').r(2, 9, 30, 3, 'K').r(2, 12, 30, 1, 'P');
  g.r(8, 16, 8, 8, ph === 1 ? 'Y' : 'F').r(18, 16, 8, 8, ph === 1 ? 'Y' : 'F').r(11, 16, 1, 8, 'X').r(21, 16, 1, 8, 'X');
  g.r(4, 28, 26, 1, 'X').r(4, 34, 26, 1, 'X');
  // boiler
  g.r(28, 20, 52, 19, 'K').r(28, 20, 52, 1, 'G').r(28, 38, 52, 1, 'P');
  for (const x of [36, 48, 60, 72]) g.r(x, 20, 2, 19, ph === 1 ? 'O' : 'E');
  // steam dome + sand dome (brass), stack, headlamp, smokebox door
  g.ell(44, 19, 4, 3, 'O').r(40, 19, 9, 2, 'O').ell(56, 19, 3, 2, 'O');
  g.trap(6, 19, 64, 76, 67, 73, 'K').r(63, 6, 14, 3, 'K').r(63, 9, 14, 1, 'O').r(67, 17, 7, 3, 'O');
  g.r(80, 17, 7, 6, 'K').r(86, 18, 2, 4, 'Y').p(86, 17, 'O');
  g.r(80, 23, 4, 16, 'P').ell(81, 31, 2, 6, 'K');
  // running board + frame + red trim
  g.r(26, 39, 62, 3, 'K').r(26, 41, 62, 1, 'R');
  // cowcatcher
  for (let i = 0; i < 6; i++) g.line(82 + i * 2, 42, 88 + i, 50, 'S');
  g.r(82, 42, 10, 1, 'S');
  // wheels + connecting rod
  driver(g, 14, 46, 6, spin); driver(g, 40, 46, 8, spin); driver(g, 58, 46, 8, spin); driver(g, 78, 48, 5, spin);
  const ry = 46 + Math.round(Math.sin(spin * 3) * 3); g.r(38, ry, 23, 2, 'S').p(40, ry, 'O').p(58, ry, 'O');
  g.r(64, 37, 10, 6, 'K').r(64, 38, 10, 1, 'S'); // cylinder
  if (ph >= 2) { // bolted armour plates with rivets; glow seeps through the gaps
    for (const [x, y, w, h] of [[29, 22, 7, 15], [38, 22, 10, 15], [50, 22, 10, 15], [62, 22, 10, 15], [5, 26, 24, 12]]) {
      g.r(x, y, w, h, 'D').r(x, y, w, 1, 'G').r(x, y + h - 1, w, 1, 'd');
      g.p(x + 1, y + 1, 'm').p(x + w - 2, y + 1, 'm').p(x + 1, y + h - 2, 'm').p(x + w - 2, y + h - 2, 'm');
    }
    g.r(82, 40, 10, 3, 'D').p(83, 41, 'm').p(90, 41, 'm');
    for (const [x, y] of [[33, 18], [51, 16], [88, 30], [30, 14], [77, 14]]) g.p(x + (fr ? 1 : 0), y, 'Y');
  }
  if (ph === 3) { // the front becomes a face: brow, burning eye, a maw full of iron teeth
    g.trap(14, 42, 78, 90, 78, 95, 'D').r(78, 14, 13, 1, 'G');
    g.line(78, 17, 94, 22, 'P', 3); g.ell(87, 25, 3.5, 2.5, 'E').ell(87, 25, 1.5, 1, 'Y'); // furious brow + burning eye
    g.p(93, 27, 'P').p(94, 28, 'P'); // nostril
    g.trap(30, 42, 80, 95, 80, 95, 'P').r(81, 32, 15, 8, 'E').r(83, 34, 12, 4, 'F');
    for (let x = 81; x < 96; x += 3) { g.p(x, 31, 'z').p(x + 1, 31, 'z').p(x + 1, 32, 'z').p(x + 1, 33, 'z'); g.p(x + 1, 41, 'z').p(x, 40, 'z').p(x + 1, 40, 'z').p(x + 1, 39, 'z'); }
  }
  return g.out();
}
const IRONHORSE = [1, 2, 3].map((ph) => ({ mats: IRON_MATS, sets: { walk: [iron(ph, 0), iron(ph, 1)] } }));


/* ================= OLD MOSSBACK ================= */
// A low, heavy, ancient gator; its "shell" is rows of armoured plates grown
// over with moss and hanging weed. P1: lurking. P2: the plates split along the
// spine and its eyes glow swamp-green. P3: rears up, jaws wide; the moss turns
// to vines, with will-o'-wisps around it.
const MOSS_MATS = { g: '#3a4a2a', G: '#4e6236', l: '#9a9068', L: '#b8ac80', D: '#2e3a24', d: '#1e271a', U: '#6a8a3a', V: '#4a6a2a', T: '#24321c', H: '#d8cfae', q: '#5a1c22', n: '#140f0c', C: '#8affc0', Y: '#e8c040', k: '#100c0a', m: '#7a8a5a' };
/** Armoured back: staggered rows of raised scutes between x0..x1 along a top line top(x). */
function scutes(g, x0, x1, top, ph, step = 5) {
  for (let x = x0, i = 0; x <= x1; x += step, i++) {
    const y = top(x);
    if (ph === 2 && (i === 3 || i === 8)) continue; // plates torn away
    g.r(x, y, 3, 3, 'D').p(x + 1, y - 1, 'D').p(x + 1, y, 'G'); // ridge scute
    g.r(x + 2, y + 4, 3, 2, 'D').p(x + 3, y + 3, 'D'); // second row
  }
}
function gatorHead(g, x, y, eye, open = 0) {
  // heavy skull, brow ridge over a small eye, long snout with an overbite
  g.trap(y, y + 9, x, x + 14, x, x + 30, 'g').r(x, y + 9, 31, 2, 'g'); // upper jaw
  g.ell(x + 8, y - 1, 4, 2.5, 'g').r(x + 6, y - 3, 5, 2, 'd'); // brow / eye bump
  g.r(x + 7, y, 3, 2, eye).p(x + 8, y, 'k').p(x + 8, y + 1, 'k');
  g.r(x + 27, y + 3, 4, 2, 'G').p(x + 29, y + 3, 'n'); // nostril bump
  const jy = y + 11 + open;
  g.trap(jy, jy + 4, x + 2, x + 28, x + 4, x + 24, 'g').r(x + 4, jy + 3, 20, 2, 'l'); // lower jaw
  if (open) g.r(x + 4, y + 11, 25, open, 'q').r(x + 8, y + 12, 18, Math.max(1, open - 2), 'n');
  g.line(x + 3, y + 10 + (open ? 0 : 0), x + 30, y + 10, 'n');
  for (let t = x + 5; t < x + 30; t += 3) { g.p(t, y + 11, 'H').p(t, y + 12, 'H'); g.p(t + 1, jy - 1, 'H'); } // teeth both ways
  g.p(x + 29, y + 12, 'H').p(x + 29, y + 13, 'H'); // big front fang
}
function mossback(ph, fr = 0) {
  if (ph < 3) {
    const g = new G(114, 46), st = fr ? 1 : 0, eye = ph === 2 ? 'C' : 'Y';
    const top = (x) => Math.round(17 - 3 * Math.sin(Math.PI * (x - 26) / 56));
    // far-side legs (darker, behind)
    for (const [x, d] of [[44, st], [78, -st]]) g.r(x + d, 32, 6, 8, 'd').r(x - 1 + d, 39, 9, 2, 'd');
    // tail: long, heavy, ridged
    for (let x = 0; x < 32; x++) { const h = 2 + Math.round(x / 3.2), yc = 30 + Math.round(Math.sin(x / 6 + fr) * 1.2); g.r(x, yc - (h >> 1), 1, h, 'g'); if (x % 4 === 1) g.p(x, yc - (h >> 1) - 1, 'D').p(x + 1, yc - (h >> 1) - 1, 'D'); }
    // body: long and low
    g.ell(54, 28, 29, 9, 'g').r(28, 22, 54, 12, 'g');
    for (let x = 30; x < 80; x++) g.p(x, top(x) + 4, 'g').p(x, top(x) + 5, 'g');
    g.r(30, 34, 50, 3, 'l'); for (let x = 32; x < 80; x += 4) g.p(x, 34, 'L'); // belly scales
    // near-side legs: thick and bowed, claws splayed
    for (const [x, d] of [[36, -st], [70, st]]) { g.ell(x + 3 + d, 32, 5, 4, 'g').r(x + d, 33, 7, 7, 'g').r(x - 2 + d, 39, 11, 3, 'g'); for (let k = 0; k < 4; k++) g.p(x - 2 + d + k * 3, 42, 'H'); }
    // armoured, mossy back
    scutes(g, 28, 80, top, ph);
    for (const [x, w] of [[33, 7], [48, 9], [63, 6], [74, 5]]) { const y = top(x + (w >> 1)) - 1; g.r(x, y, w, 2, 'U').r(x + 1, y - 1, w - 2, 1, 'V'); }
    for (const [x, len] of [[35, 6], [41, 4], [52, 7], [57, 4], [66, 5], [76, 3]]) g.line(x, top(x) + 3, x + 1, top(x) + 3 + len, 'T'); // hanging weed
    // head
    gatorHead(g, 80, 18, eye, 0);
    if (ph === 2) { // split along the spine: glowing seams, drips
      for (const [x0, x1] of [[38, 46], [58, 66], [70, 76]]) g.line(x0, top(x0) + 2, x1, top(x1) + 6, 'n', 2).line(x0, top(x0) + 2, x1, top(x1) + 5, 'C');
      for (const [x, y] of [[44, 28], [62, 30], [75, 27]]) g.p(x, y + st, 'C');
    }
    return g.out();
  }
  // P3: rearing up on its hind legs, jaws wide, vines and wisps
  const g = new G(108, 80), sw = fr ? 1 : 0;
  // tail along the ground, curling back
  for (let x = 0; x < 36; x++) { const h = 2 + Math.round(x / 4), yc = 70 + Math.round(Math.sin(x / 5 + fr) * 1.2); g.r(x, yc - (h >> 1), 1, h, 'g'); if (x % 4 === 1) g.p(x, yc - (h >> 1) - 1, 'D'); }
  // far hind leg, then the body as a thick diagonal trunk rising to the right
  g.r(48, 62, 7, 10, 'd').r(46, 71, 11, 2, 'd');
  const P = (t) => [34 + t * 40, 66 - t * 40, 11 - t * 3]; // x, y, radius along the spine
  for (let t = 0; t <= 1.001; t += 0.04) { const [x, y, r] = P(t); g.ell(x, y, r, r, 'g'); }
  for (let t = 0.05; t <= 0.95; t += 0.04) { const [x, y, r] = P(t); g.ell(x + r * 0.55, y + r * 0.55, r * 0.45, r * 0.45, 'l'); } // pale belly on the underside
  for (let t = 0.08; t <= 0.9; t += 0.11) { const [x, y, r] = P(t); g.line(x + r * 0.2, y + r * 0.9, x + r * 0.9, y + r * 0.2, 'L'); } // belly scale lines
  for (let t = 0.02; t <= 0.95; t += 0.09) { const [x, y, r] = P(t); const sx = Math.round(x - r * 0.62), sy = Math.round(y - r * 0.62); g.r(sx - 1, sy - 1, 3, 3, 'D').p(sx - 2, sy - 2, 'D').r(sx + 2, sy - 4, 2, 2, 'D'); } // armoured back ridge
  // near hind leg, planted
  g.ell(36, 64, 7, 6, 'g').r(30, 66, 9, 6, 'g').r(27, 71, 14, 3, 'g'); for (let k = 0; k < 4; k++) g.p(27 + k * 4, 74, 'H');
  // forelimbs hanging forward off the chest, claws hooked
  g.line(68, 38, 78, 48 + sw, 'g', 4).line(62, 44, 70, 54 - sw, 'd', 3);
  for (let k = 0; k < 3; k++) { g.line(78 + k * 2, 50 + sw, 80 + k * 2, 54 + sw, 'H'); g.line(70 + k * 2, 55 - sw, 71 + k * 2, 58 - sw, 'H'); }
  // head thrown up, jaws gaping (rotated: drawn as two angled jaws)
  g.ell(76, 24, 8, 7, 'g'); // skull base
  g.line(76, 18, 102, 4, 'g', 6).line(80, 15, 104, 3, 'g', 2); // upper jaw
  g.line(80, 30, 104, 22, 'g', 5); // lower jaw
  for (let i = 0; i < 20; i++) { const f = i / 20; g.line(Math.round(80 + 22 * f), Math.round(22 - 13 * f), Math.round(82 + 20 * f), Math.round(27 - 5 * f), 'q'); } // mouth
  for (let i = 0; i < 7; i++) { const f = i / 7; g.p(Math.round(82 + 20 * f), Math.round(21 - 12 * f), 'H').p(Math.round(83 + 20 * f), Math.round(26 - 4 * f), 'H'); } // teeth
  g.r(73, 14, 4, 3, 'C').p(74, 15, 'k').r(71, 12, 6, 2, 'd'); // glowing eye under the brow
  g.p(103, 4, 'n');
  // moss gone wild: vines hang off the back and wrap the trunk
  for (const [x, y, len] of [[38, 52, 10], [44, 46, 12], [52, 38, 9], [60, 31, 11], [66, 26, 7]]) { g.line(x, y, x - 3, y + len, 'T').line(x - 3, y + len, x - 1, y + len + 3, 'V'); g.p(x - 2, y + (len >> 1), 'U'); }
  for (const [x0, y0, x1, y1] of [[34, 58, 50, 62], [46, 46, 62, 52], [58, 36, 70, 42]]) g.line(x0, y0, x1, y1, 'T', 2);
  for (const [x, y] of [[44, 60], [58, 49], [66, 40], [40, 48], [54, 40]]) g.ell(x, y, 2, 1.2, 'V').p(x + 1, y - 1, 'U');
  // will-o'-wisps
  for (const [x, y] of [[10, 44 + sw], [24, 30 - sw], [94, 44 + sw], [100, 62 - sw], [16, 58]]) g.ell(x, y, 1.5, 2, 'C').p(x, y - 3, 'H').p(x, y + 2, 'C');
  return g.out();
}
const MOSSBACK = [1, 2, 3].map((ph) => ({ mats: MOSS_MATS, sets: { walk: [mossback(ph, 0), mossback(ph, 1)] } }));


/* ================= HOLLOW JACK ================= */
// P1: a pale gunman in a white duster with an empty face. P2: rides out on a
// skeleton horse. P3: his head bursts into blue flame; the horse burns too,
// a soul lantern swinging.
const JACK_MATS = { L: '#e4ded2', w: '#bdb6aa', P: '#8a8478', K: '#1c1820', k: '#0a080c', p: '#4a4650', b: '#2a2024', m: '#a8b0ba', a: '#4a3a30', G: '#6a6570', H: '#e6e0cc', h: '#9a937e', C: '#6ab8ff', c: '#2a5ad8', F: '#9fe8ff', y: '#c8a04a', Y: '#d8f4ff' };
/** Upper body (hat to hips): 34 wide, 30 tall at (x0,y0). legs: draw standing legs below. */
function jackBody(g, x0, y0, ph, fr, legs) {
  const X = (x) => x0 + x, Y = (y) => y0 + y, st = fr ? 1 : 0;
  if (legs) {
    g.r(X(12) - st, Y(36), 4, 10, 'p').r(X(18) + st, Y(36), 4, 10, 'p');
    g.r(X(11) - st, Y(45), 6, 4, 'b').r(X(18) + st, Y(45), 6, 4, 'b').p(X(10) - st, Y(47), 'm').p(X(24) + st, Y(47), 'm');
    g.trap(Y(20), Y(42), X(9), X(25), X(5), X(29), 'L').clear(X(15), Y(38), 4, 5).line(X(17), Y(22), X(17), Y(37), 'P'); // long duster
    for (const x of [6, 9, 25, 28]) g.p(X(x), Y(42), '.');
  } else g.trap(Y(20), Y(30), X(9), X(25), X(8), X(26), 'L').line(X(17), Y(22), X(17), Y(30), 'P');
  g.ell(X(17), Y(20), 9, 3, 'L').r(X(12), Y(19), 11, 1, 'w'); // shoulders + cape collar
  g.trap(Y(20), Y(legs ? 41 : 30), X(15), X(19), X(14), X(20), 'K').line(X(14), Y(21), X(13), Y(legs ? 41 : 30), 'w').line(X(20), Y(21), X(21), Y(legs ? 41 : 30), 'w'); // open front: black shirt
  g.trap(Y(17), Y(20), X(13), X(21), X(15), X(19), 'K'); // black scarf
  g.trap(Y(21), Y(31), X(6), X(9), X(5), X(8), 'L').trap(Y(21), Y(31), X(25), X(28), X(26), X(29), 'L').line(X(9), Y(23), X(8), Y(31), 'w').line(X(25), Y(23), X(26), Y(31), 'w');
  g.r(X(5), Y(30), 4, 1, 'w').r(X(26), Y(30), 4, 1, 'w');
  g.r(X(5), Y(31), 4, 3, 'H').r(X(26), Y(31), 4, 3, 'H'); // pale, bony hands
  g.r(X(9), Y(28), 17, 2, 'a').r(X(16), Y(28), 2, 2, 'y');
  // head: the face is just a void (two pinpricks), or a skull in blue fire
  if (ph < 3) {
    g.ell(X(17), Y(12), 5.5, 6, 'k').r(X(14), Y(11), 2, 1, 'Y').r(X(19), Y(11), 2, 1, 'Y');
    g.trap(Y(5), Y(8), X(12), X(22), X(11), X(23), 'K').ell(X(17), Y(4), 5, 3, 'K').ell(X(17), Y(8), 15, 1.6, 'K').p(X(1), Y(7), 'K').p(X(33), Y(7), 'K').r(X(11), Y(7), 13, 1, 'p');
  } else {
    const f = fr ? 1 : 0;
    g.ell(X(17), Y(8), 9, 10, 'c').ell(X(17), Y(6) - f, 7, 8, 'C').ell(X(17), Y(5) - f, 4, 5, 'F').p(X(10), Y(-1), 'C').p(X(24), Y(0) + f, 'C').p(X(17), Y(-3) - f, 'F');
    g.ell(X(17), Y(12), 5, 5, 'H').r(X(14), Y(11), 2, 2, 'k').r(X(19), Y(11), 2, 2, 'k').p(X(14), Y(11), 'C').p(X(20), Y(11), 'C').r(X(15), Y(15), 5, 1, 'k').p(X(16), Y(16), 'k').p(X(18), Y(16), 'k');
  }
}
function boneHorse(g, x0, y0, ph, fr) {
  const X = (x) => x0 + x, Y = (y) => y0 + y, st = fr ? 2 : 0, burn = ph === 3;
  // tail
  if (burn) { g.ell(X(5), Y(17), 3, 7, 'c').ell(X(6), Y(16), 2, 5, 'C').p(X(3), Y(9), 'F').p(X(4), Y(25), 'C'); }
  else { g.line(X(9), Y(12), X(3), Y(26), 'h').line(X(10), Y(12), X(5), Y(28), 'H'); }
  // legs: bones with knobby joints and hooves (shorter, sturdier)
  for (const [x, d] of [[16, st], [23, -st], [54, -st], [61, st]]) {
    g.line(X(x), Y(20), X(x + d), Y(30), 'H', 2).line(X(x + d), Y(30), X(x + d * 2), Y(39), 'H', 2).ell(X(x + d), Y(30), 1.5, 1.5, 'h');
    g.r(X(x + d * 2) - 1, Y(40), 4, 2, burn ? 'C' : 'K');
  }
  // spine, pelvis, ribcage (long barrel chest)
  g.r(X(9), Y(9), 56, 2, 'H'); for (let x = 10; x < 64; x += 3) g.p(X(x), Y(8), 'H');
  g.ell(X(17), Y(14), 8, 6, 'H').ell(X(17), Y(14), 4.5, 3, '.');
  for (let x = 28; x <= 60; x += 3) { const d = 11 - Math.abs(x - 44) / 2.5; g.line(X(x), Y(10), X(x - 1), Y(11 + d), 'H'); }
  g.r(X(27), Y(21), 30, 1, 'h');
  // neck reaching forward, long skull
  g.line(X(62), Y(10), X(72), Y(0), 'H', 4);
  for (let k = 0; k < 4; k++) g.p(X(63 + k * 3), Y(8 - k * 3), 'h');
  g.ell(X(75), Y(-1), 6, 5, 'H').trap(Y(-2), Y(6), X(77), X(84), X(78), X(87), 'H').r(X(78), Y(4), 9, 1, 'k');
  for (let x = 79; x < 87; x += 2) g.p(X(x), Y(5), 'k');
  g.r(X(74), Y(-3), 3, 2, burn ? 'C' : 'k').p(X(85), Y(0), 'k');
  g.p(X(72), Y(-6), 'H').p(X(73), Y(-7), 'H').p(X(71), Y(-7), 'H'); // ears
  if (burn) { // mane of blue fire along the neck
    for (let k = 0; k < 6; k++) g.ell(X(62 + k * 2), Y(5 - k * 2) - (k % 2), 2, 3, k % 2 ? 'C' : 'c');
    g.p(X(64), Y(0), 'F').p(X(70), Y(-5), 'F');
  }
  // saddle
  g.r(X(30), Y(5), 16, 4, 'a').r(X(30), Y(3), 3, 2, 'a').r(X(43), Y(3), 3, 2, 'a');
}
function jack(ph, fr = 0) {
  if (ph === 1) { const g = new G(40, 52); jackBody(g, 3, 2, 1, fr, true); g.r(33, 32, 6, 2, 'm').r(33, 34, 2, 3, 'a'); return g.out(); }
  const g = new G(94, 72);
  boneHorse(g, 2, 28, ph, fr);
  jackBody(g, 23, 4, ph, fr, false);
  g.r(37, 35, 4, 11, 'p').r(37, 45, 6, 4, 'b').p(36, 47, 'm'); // his leg down the horse's side
  g.trap(34, 40, 32, 48, 31, 49, 'L').clear(39, 38, 3, 3); // duster tails over the saddle
  // revolver in the right hand; P3 swings a soul lantern from the left
  g.r(52, 35, 6, 2, 'm').r(52, 37, 2, 3, 'a');
  if (ph === 3) {
    const sw = fr ? 2 : 0;
    g.line(29, 38, 26 - sw, 46, 'G'); g.r(23 - sw, 46, 7, 9, 'K').r(24 - sw, 47, 5, 7, 'C').r(25 - sw, 48, 3, 5, 'F').r(23 - sw, 45, 7, 1, 'y').r(24 - sw, 55, 5, 1, 'y');
    g.p(21 - sw, 49, 'C').p(31 - sw, 51, 'C').p(20 - sw, 53, 'F');
  }
  return g.out();
}
const JACK = [1, 2, 3].map((ph) => ({ mats: JACK_MATS, sets: { walk: [jack(ph, 0), jack(ph, 1)] } }));

/* ---------- Mossback options (for picking a direction) ---------- */
// A: giant alligator snapping turtle. B: upright swamp gator-man with a moss cloak.
// C: lurking gator seen from above at an angle, head toward the camera side.
const MA_MATS = { g: '#4a5236', G: '#626c48', d: '#2c3020', D: '#5a5038', P: '#3a3424', m: '#7a7050', l: '#b8a46a', L: '#d4c08a', U: '#6a8a3a', V: '#4a6a2a', T: '#26341c', h: '#c8b890', H: '#e8e0c4', q: '#e07890', n: '#140f0c', C: '#8affc0', Y: '#e8c040', k: '#100c0a', r: '#5a1c22' };
const spike = (g, x, y, c = 'D', hi = 'm') => g.r(x - 1, y, 3, 1, c).p(x, y - 1, c).p(x, y - 2, hi);
function mossA(ph, fr = 0) {
  const st = fr ? 1 : 0;
  if (ph < 3) {
    const g = new G(110, 56), eye = ph === 2 ? 'C' : 'Y';
    // saw-ridged tail
    for (let x = 0; x < 24; x++) { const h = 2 + Math.round(x / 4), yc = 41 + Math.round(Math.sin(x / 5 + fr)); g.r(x, yc - (h >> 1), 1, h, 'g'); if (x % 3 === 0) g.p(x, yc - (h >> 1) - 1, 'D').p(x, yc - (h >> 1) - 2, 'D'); }
    // far legs
    g.r(36 + st, 38, 7, 9, 'd').r(70 - st, 38, 7, 9, 'd');
    // shell: tall carapace, three spiked keels, serrated rim
    g.ell(52, 34, 32, 22, 'D'); g.clear(0, 41, 110, 15);
    g.r(19, 37, 67, 4, 'P'); for (let x = 19; x < 40; x += 3) g.p(x, 41, 'P'); // rear rim serrations
    for (const [x0, x1] of [[30, 27], [42, 41], [56, 57], [70, 73]]) g.line(x0, 14, x1, 37, 'P');
    g.line(22, 27, 82, 27, 'P').line(30, 19, 76, 19, 'P');
    for (let x = 30; x <= 74; x += 6) spike(g, x, 13 + Math.round(Math.abs(x - 52) / 8));
    for (let x = 24; x <= 80; x += 7) spike(g, x, 21 + Math.round(Math.abs(x - 52) / 10));
    // moss and weed draped over the shell
    for (const [x, y, w] of [[34, 15, 8], [50, 12, 10], [64, 16, 7], [27, 24, 6], [72, 23, 6]]) { g.r(x, y, w, 2, 'U').r(x + 1, y + 2, w - 2, 1, 'V'); }
    for (const [x, len] of [[22, 6], [26, 9], [31, 5], [44, 7], [58, 6], [66, 8], [78, 5], [83, 4]]) g.line(x, 38, x + (x % 2), 38 + len, 'T');
    // near legs: thick, scaly, hooked claws
    for (const [x, d] of [[30, -st], [66, st]]) { g.r(x + d, 38, 9, 10, 'g').r(x - 1 + d, 47, 11, 3, 'g'); g.p(x + 2 + d, 41, 'G').p(x + 5 + d, 43, 'G'); for (let k = 0; k < 4; k++) g.p(x - 1 + d + k * 3, 50, 'H'); }
    // thick neck + huge head with a hooked beak
    g.trap(26, 38, 80, 88, 80, 92, 'g');
    g.ell(96, 29, 11, 9, 'g').r(88, 24, 14, 12, 'g');
    for (const [x, y] of [[84, 30], [90, 22], [96, 34], [86, 35], [99, 21]]) g.p(x, y, 'G');
    g.r(92, 21, 5, 2, 'd').r(93, 23, 3, 2, eye).p(94, 23, 'k'); // brow + small mean eye
    // hooked beak
    g.trap(26, 33, 101, 105, 102, 107, 'h').r(105, 33, 3, 2, 'h').r(104, 35, 3, 2, 'h').p(104, 37, 'h').p(103, 37, 'k'); g.p(102, 27, 'n');
    g.line(90, 34, 106, 34, 'n');
    if (ph === 2) { // mouth cracked open on its pink worm lure; shell split, glowing
      g.r(92, 35, 13, 4, 'r').r(96, 36, 3, 2, 'q').trap(39, 41, 90, 106, 92, 104, 'h');
      for (const [x0, y0, x1, y1] of [[40, 15, 46, 30], [46, 30, 42, 37], [62, 14, 58, 26], [58, 26, 63, 36]]) g.line(x0, y0, x1, y1, 'n', 2);
      g.line(41, 16, 46, 29, 'C').line(61, 15, 58, 25, 'C').clear(50, 12, 4, 2);
      for (const [x, y] of [[44, 44], [60, 45]]) g.p(x, y + st, 'C');
    }
    return g.out();
  }
  // P3: up on its hind legs, hunched forward like a brute, shell on its back
  const g = new G(92, 78), sw = fr ? 1 : 0;
  for (let x = 0; x < 26; x++) { const h = 2 + Math.round(x / 4), yc = 72; g.r(x, yc - (h >> 1), 1, h, 'g'); if (x % 3 === 0) g.p(x, yc - (h >> 1) - 1, 'D'); }
  // legs, planted wide
  g.r(28, 56, 10, 15, 'g').r(25, 70, 15, 3, 'g').r(46, 56, 10, 15, 'd').r(45, 70, 14, 3, 'd');
  for (let k = 0; k < 4; k++) g.p(25 + k * 4, 73, 'H');
  // shell on the back (left), tilted; spikes along its outer edge
  g.ell(34, 36, 22, 26, 'D').ell(37, 36, 18, 22, 'P').ell(36, 36, 17, 21, 'D');
  for (const [a, r] of [[2.2, 24], [2.6, 25], [3.0, 25], [3.4, 25], [3.8, 24], [4.2, 22], [1.8, 22]]) { const x = Math.round(34 + Math.cos(a) * r), y = Math.round(36 + Math.sin(a) * r * 1.05); g.r(x - 1, y - 1, 3, 3, 'm').p(x + Math.round(Math.cos(a) * 2), y + Math.round(Math.sin(a) * 2), 'm'); }
  for (const [x, y] of [[26, 20], [22, 34], [28, 48], [40, 26], [38, 44]]) g.r(x, y, 6, 1, 'P');
  // plastron (belly plates) facing forward
  g.trap(22, 58, 50, 58, 46, 58, 'l'); for (let y = 26; y < 58; y += 5) g.r(48, y, 10, 1, 'L');
  // long arms hanging forward, big hooked claws
  g.line(56, 26, 66, 46 + sw, 'g', 5).line(66, 46 + sw, 68, 54 + sw, 'g', 4);
  for (let k = 0; k < 3; k++) g.line(66 + k * 2, 57 + sw, 68 + k * 3, 62 + sw, 'H');
  // neck jutting forward, beaked head roaring
  g.trap(16, 28, 52, 62, 50, 62, 'g');
  g.ell(70, 16, 10, 8, 'g').r(62, 10, 14, 12, 'g');
  g.trap(7, 14, 76, 80, 77, 83, 'h').r(81, 14, 3, 2, 'h').r(80, 16, 3, 2, 'h').p(80, 18, 'h').p(79, 18, 'k'); // upper beak, hooked down
  g.trap(22, 26, 66, 80, 68, 78, 'g').r(74, 22, 6, 2, 'h'); // lower jaw
  g.r(66, 16, 18, 6, 'r').r(72, 18, 3, 2, 'q');
  g.r(66, 7, 6, 2, 'd').r(67, 9, 3, 2, 'C');
  // moss gone wild: vines over the shell and arms, wisps
  for (const [x, y, len] of [[20, 22, 14], [26, 14, 18], [34, 12, 12], [44, 16, 9], [16, 40, 12]]) g.line(x, y, x - 2, y + len, 'T').p(x - 1, y + (len >> 1), 'U');
  g.line(14, 28, 50, 52, 'T', 2).line(58, 30, 66, 44, 'V');
  for (const [x, y] of [[24, 30], [34, 44], [44, 50], [20, 46]]) g.ell(x, y, 2, 1.2, 'V').p(x + 1, y - 1, 'U');
  for (const [x, y] of [[4, 40 + sw], [8, 58], [84, 36 - sw], [88, 54 + sw], [50, 4]]) g.ell(x, y, 1.5, 2, 'C').p(x, y - 3, 'H');
  return g.out();
}

const MB_MATS = { g: '#3e5030', G: '#566a3e', d: '#26321c', D: '#2e3a24', l: '#b0a274', L: '#cfc090', U: '#6a8a3a', V: '#4a6a2a', T: '#24321c', H: '#e8e0c4', q: '#5a1c22', n: '#140f0c', C: '#8affc0', Y: '#e8c040', k: '#100c0a' };
function mossB(ph, fr = 0) {
  const g = new G(70, 72), st = fr ? 1 : 0, sw = fr ? 1 : 0;
  // tail on the ground behind
  for (let x = 2; x < 24; x++) { const h = 1 + Math.round(x / 4); g.r(x, 64 - Math.round((24 - x) / 6) - (h >> 1), 1, h, 'g'); if (x % 3 === 0) g.p(x, 63 - Math.round((24 - x) / 6) - (h >> 1), 'D'); }
  // legs: thick thighs, digitigrade shins, clawed feet pointing ahead
  for (const [x, d, c] of [[22, -st, 'd'], [36, st, 'g']]) {
    g.ell(x + 4, 50, 6, 6, c).r(x + 2 + d, 54, 6, 10, c).r(x + 1 + d, 63, 10, 3, c);
    for (let k = 0; k < 3; k++) g.p(x + 6 + d + k * 2, 66, 'H').p(x + 7 + d + k * 2, 66, 'H');
  }
  // torso: hunched, pale ridged belly in front
  g.ell(32, 36, 15, 16, 'g').r(26, 21, 16, 10, 'g');
  g.trap(24, 50, 36, 44, 34, 42, 'l'); for (let y = 26; y < 50; y += 4) g.r(36, y, 8, 1, 'L');
  if (ph >= 2) for (const [x0, y0, x1, y1] of [[34, 30, 42, 36], [35, 36, 42, 42], [27, 28, 31, 40]]) g.line(x0, y0, x1, y1, 'C'); // glowing scars
  // moss cloak draped over the shoulders, down the back, ragged hem
  const torn = ph >= 2;
  g.ell(28, 20, 12, 5, 'U'); // mossy mantle on the shoulders
  for (let x = 14; x <= 32; x++) { // hanging strands of moss, ragged lengths
    const len = 18 + ((x * 13) % 11) + (x < 20 ? 8 : 0) - (x > 28 ? 10 : 0), c = x % 3 === 0 ? 'T' : x % 3 === 1 ? 'V' : 'U';
    if (torn && (x === 26 || x === 27 || x === 17)) { g.line(x, 21, x, 21 + (len >> 1), c); continue; }
    g.line(x, 21, x + (x % 5 === 0 ? -1 : 0), 21 + len, c);
  }
  for (const [x, y] of [[16, 26], [22, 32], [18, 40], [26, 28], [20, 46]]) g.p(x, y, 'G').p(x + 1, y + 1, 'G');
  for (const x of [22, 26, 30]) spike(g, x, 16, 'D', 'G'); // back scutes poking through
  // arms: near arm forward, claws hooked
  const ax = ph === 3 ? 6 : 0;
  g.line(40, 22, 48 + ax, 36 - ax, 'g', 5).line(48 + ax, 36 - ax, 52 + ax, 44 - ax + sw, 'g', 4);
  for (let k = 0; k < 3; k++) g.line(51 + ax + k * 2, 46 - ax + sw, 52 + ax + k * 3, 50 - ax + sw, 'H');
  g.line(26, 24, 22, 38, 'd', 3); // far arm behind
  // neck and gator head in profile, jutting forward
  g.trap(10, 22, 32, 42, 30, 44, 'g');
  for (const y of [12, 16, 20]) spike(g, 33, y, 'D', 'G');
  const open = ph === 3 ? 5 : 0;
  g.ell(42, 11, 7, 6, 'g').trap(6, 14 - (open ? 3 : 0), 44, 66, 44, 68, 'g'); // skull + upper jaw
  g.r(64, 6, 3, 2, 'G').p(66, 6, 'n'); // nostril
  g.trap(15 + open, 19 + open, 42, 66, 44, 62, 'g').r(46, 18 + open, 16, 2, 'l'); // lower jaw
  if (open) g.r(46, 12, 20, open + 2, 'q').r(50, 13, 12, open, 'n');
  for (let x = 47; x < 66; x += 3) { g.p(x, 14 - (open ? 3 : 0) + 1, 'H').p(x + 1, 15 + open - 1, 'H'); }
  g.r(39, 6, 6, 2, 'd').r(40, 8, 3, 2, ph >= 2 ? 'C' : 'Y').p(41, 8, 'k');
  if (ph === 3) {
    for (const [x0, y0, x1, y1] of [[40, 26, 50, 40], [22, 52, 30, 60], [38, 52, 44, 62], [14, 20, 30, 48]]) g.line(x0, y0, x1, y1, 'T', 2);
    for (const [x, y] of [[46, 34], [26, 56], [42, 58], [20, 34]]) g.ell(x, y, 2, 1.2, 'U');
    for (const [x, y] of [[4, 30 + sw], [8, 50], [62, 30 - sw], [66, 52 + sw], [20, 4]]) g.ell(x, y, 1.5, 2, 'C').p(x, y - 3, 'H');
  }
  return g.out();
}

const MC_MATS = { g: '#3e4e2c', G: '#56683c', d: '#26301c', D: '#5a5a40', P: '#3a3a28', m: '#7a7a58', l: '#a89a6c', U: '#6a8a3a', V: '#4a6a2a', T: '#24321c', H: '#e8e0c4', q: '#7a2228', n: '#140f0c', C: '#8affc0', Y: '#e8c040', k: '#100c0a' };
function mossC(ph, fr = 0) {
  const g = new G(118, 54), st = fr ? 2 : 0, sw = fr ? 1 : 0;
  // legs splayed out to both sides (seen from above): far side up, near side down
  for (const [x, d] of [[40, st], [74, -st]]) { g.line(x, 16, x - 6 + d, 6, 'd', 4); for (let k = 0; k < 4; k++) g.line(x - 7 + d + k * 2, 6, x - 9 + d + k * 3, 2, 'd'); }
  for (const [x, d] of [[40, -st], [74, st]]) { g.line(x, 36, x - 6 + d, 47, 'g', 5); for (let k = 0; k < 4; k++) g.line(x - 8 + d + k * 2, 49, x - 10 + d + k * 3, 52, 'H'); }
  // tail
  for (let x = 0; x < 30; x++) { const h = 2 + Math.round(x / 3.5), yc = 26 + Math.round(Math.sin(x / 5 + fr) * 2); g.r(x, yc - (h >> 1), 1, h, 'g'); if (x % 3 === 0) g.p(x, yc - 1, 'D').p(x, yc + 1, 'D'); }
  // body from above: broad back covered in rows of armour plates
  g.ell(58, 26, 32, 13, 'g');
  for (let row = -2; row <= 2; row++) for (let x = 32; x <= 84; x += 5) {
    const y = 26 + row * 4, inside = ((x - 58) ** 2) / (29 ** 2) + ((y - 26) ** 2) / (10 ** 2) < 1;
    if (!inside) continue;
    if (ph >= 2 && ((x === 52 && row === 0) || (x === 67 && row === 1))) { g.r(x, y - 1, 4, 3, 'n'); continue; }
    g.r(x, y - 1, 4, 3, 'D').p(x, y - 1, 'm').p(x + 3, y + 1, 'P');
  }
  // moss mats on the plates, weed trailing off the sides
  for (const [x, y, w] of [[38, 20, 7], [52, 17, 9], [66, 22, 8], [46, 30, 6], [74, 28, 6]]) g.r(x, y, w, 2, 'U').r(x + 1, y + 1, w - 2, 1, 'V');
  for (const [x, len] of [[36, 5], [48, 7], [60, 6], [70, 8], [80, 4]]) g.line(x, 37, x + 1, 37 + len, 'T');
  if (ph >= 2) for (const [x0, y0, x1, y1] of [[44, 20, 52, 26], [52, 26, 60, 22], [62, 30, 70, 26]]) g.line(x0, y0, x1, y1, 'C');
  // head from above: broad, flat, eyes on top, long snout to the right
  const open = ph === 3;
  g.trap(16, 36, 86, 90, 86, 90, 'g');
  if (!open) {
    g.ell(96, 26, 9, 9, 'g').trap(19, 33, 100, 114, 104, 116, 'g').ell(114, 26, 3, 6, 'g');
    for (let x = 100; x <= 114; x += 3) { g.p(x, 18 + Math.round((x - 100) / 5), 'H').p(x + 1, 34 - Math.round((x - 100) / 5), 'H'); } // teeth along both edges
  } else { // jaws wide: the head splits into a V
    g.ell(96, 26, 9, 9, 'g');
    g.line(100, 22, 116, 12, 'g', 5).line(100, 30, 116, 40, 'g', 5);
    g.trap(24, 28, 102, 106, 102, 106, 'q');
    for (let i = 0; i < 6; i++) { g.p(103 + i * 2, 25 - i * 2, 'H').p(103 + i * 2, 27 + i * 2, 'H'); }
    for (let i = 0; i < 9; i++) g.line(102 + i, 26 - i, 102 + i, 26 + i, 'q');
  }
  g.ell(94, 20, 2.5, 2, 'G').ell(94, 32, 2.5, 2, 'G'); // eye bumps
  const eye = ph >= 2 ? 'C' : 'Y';
  g.r(93, 19, 3, 2, eye).r(93, 32, 3, 2, eye).p(94, 19, 'k').p(94, 33, 'k');
  if (!open) g.p(114, 23, 'n').p(114, 29, 'n'); // nostrils
  if (ph === 3) { // vines lashed over the back, wisps
    for (const [x0, y0, x1, y1] of [[36, 14, 48, 40], [56, 12, 64, 40], [74, 14, 80, 38]]) g.line(x0, y0, x1, y1, 'T', 2);
    for (const [x, y] of [[42, 26], [60, 28], [77, 24]]) g.ell(x, y, 2, 1.2, 'U');
    for (const [x, y] of [[20, 10 + sw], [24, 44], [70, 2 + sw], [88, 48 - sw], [110, 4]]) g.ell(x, y, 1.5, 2, 'C').p(x, y - 3, 'H');
  }
  return g.out();
}
const MOSS_OPTS = {
  mossA: [1, 2, 3].map((ph) => ({ mats: MA_MATS, sets: { walk: [mossA(ph, 0), mossA(ph, 1)] } })),
  mossB: [1, 2, 3].map((ph) => ({ mats: MB_MATS, sets: { walk: [mossB(ph, 0), mossB(ph, 1)] } })),
  mossC: [1, 2, 3].map((ph) => ({ mats: MC_MATS, sets: { walk: [mossC(ph, 0), mossC(ph, 1)] } })),
};

export const BOSS_ART2 = { bart: BART, kate: KATE, undertaker: UNDERTAKER, ironhorse: IRONHORSE, mossback: MOSSBACK, jack: JACK, ...MOSS_OPTS };
export const BOSS_NAMES2 = { bart: 'Black Bart', kate: 'Cannonball Kate', undertaker: 'The Undertaker', ironhorse: 'The Iron Horse', mossback: 'Old Mossback', jack: 'Hollow Jack' };
