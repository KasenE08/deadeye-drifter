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
// P1: a huge gator with a mossy shell. P2: the shell cracks open, eyes glow
// swamp-green. P3: rears up on its hind legs; the moss turns to vines, with
// will-o'-wisps around it.
const MOSS_MATS = { g: '#3e5a2c', G: '#56703a', l: '#c8bc86', L: '#e6dcae', D: '#6a6248', d: '#4a4432', U: '#7aa04a', T: '#2e4a22', V: '#5a8a3a', z: '#f2ead8', q: '#b0384a', n: '#1a1812', C: '#8affc0', Y: '#ffe27a', k: '#141210' };
function mossback(ph, fr = 0) {
  if (ph < 3) {
    const g = new G(108, 46), st = fr ? 1 : 0, eye = ph === 2 ? 'C' : 'Y';
    // tail
    for (let x = 0; x < 26; x++) { const h = 2 + Math.round(x / 4); g.r(x, 30 - Math.round(h / 2) + Math.round(Math.sin(x / 5 + fr) * 1), 1, h, 'g'); if (x % 3 === 0) g.p(x, 29 - Math.round(h / 2), 'G'); }
    // legs
    for (const [x, d] of [[24, -st], [38, st], [62, -st], [76, st]]) { g.r(x + d, 36, 7, 6, 'g').r(x - 1 + d, 41, 9, 2, 'g'); for (let k = 0; k < 4; k++) g.p(x - 1 + d + k * 2, 43, 'l'); }
    // body + pale belly
    g.ell(52, 30, 32, 9, 'g').r(24, 34, 58, 4, 'l').r(26, 38, 52, 1, 'l');
    // head + long snout, teeth, nostrils, eye bump
    g.ell(86, 28, 10, 7, 'g').r(86, 26, 20, 8, 'g').r(86, 33, 20, 2, 'l').r(104, 26, 2, 1, 'n');
    for (let x = 88; x < 105; x += 3) g.p(x, 33, 'z').p(x + 1, 32, 'z');
    g.r(86, 32, 20, 1, 'n');
    g.ell(88, 21, 3, 2.5, 'g').r(88, 20, 2, 2, eye).p(89, 20, 'k');
    // the shell: a big mossy dome of plates
    g.ell(50, 21, 26, 12, 'D').r(24, 21, 53, 10, 'D');
    for (const x of [32, 42, 52, 62, 70]) g.line(x, 10, x - 2, 31, 'd');
    g.line(26, 22, 75, 22, 'd');
    for (const [x, y, rx, ry] of [[32, 11, 6, 3], [46, 9, 8, 3], [60, 10, 7, 3], [70, 15, 5, 3], [27, 17, 4, 3], [52, 15, 4, 2]]) g.ell(x, y, rx, ry, 'U').ell(x + 1, y + 1, rx - 2, ry - 1.5, 'G');
    for (const [x, y] of [[30, 15], [44, 13], [58, 14], [66, 19], [38, 18]]) g.p(x, y, 'T').p(x, y + 1, 'T').p(x + 1, y + 2, 'T'); // hanging moss strands
    if (ph === 2) { // shell split: a glowing seam and broken plates
      g.line(36, 9, 42, 17, 'n', 2).line(42, 17, 40, 25, 'n', 2).line(40, 25, 46, 31, 'n', 2);
      g.line(58, 9, 55, 20, 'n', 2).line(55, 20, 60, 30, 'n', 2);
      g.line(37, 10, 42, 18, 'C').line(56, 11, 55, 19, 'C');
      g.clear(46, 6, 5, 3).clear(64, 8, 3, 3);
    }
    return g.out();
  }
  // P3: rearing up, belly to us, vines and wisps
  const g = new G(76, 76), sw = fr ? 1 : 0;
  // tail sweeping out to the right on the ground
  for (let x = 40; x < 76; x++) { const h = Math.max(2, 9 - Math.round((x - 40) / 5)); g.r(x, 68 - h + Math.round(Math.sin(x / 6 + fr) * 1), 1, h, 'g'); if (x % 3 === 0) g.p(x, 67 - h, 'G'); }
  // torso: shell rim behind, pale ridged belly in front
  g.ell(36, 42, 20, 19, 'D').ell(36, 42, 18, 17, 'd');
  g.ell(36, 44, 14, 17, 'l'); for (let y = 30; y < 60; y += 3) g.r(25, y, 23, 1, 'L');
  // thick hind legs planted wide, in front of the belly
  g.ell(24, 60, 6, 7, 'g').ell(48, 60, 6, 7, 'g').r(17, 66, 13, 4, 'g').r(43, 66, 13, 4, 'g');
  for (let k = 0; k < 4; k++) { g.p(17 + k * 4, 70, 'z'); g.p(43 + k * 4, 70, 'z'); }
  // arms raised, claws out
  g.line(22, 34, 9, 20 - sw, 'g', 4).line(50, 34, 63, 20 + sw, 'g', 4);
  for (let k = 0; k < 3; k++) { g.line(8 + k * 2, 19 - sw, 6 + k * 3, 14 - sw, 'z'); g.line(62 + k * 2, 19 + sw, 60 + k * 3, 14 + sw, 'z'); }
  // head thrown back, jaws open wide
  g.ell(36, 20, 11, 9, 'g');
  g.trap(1, 13, 30, 42, 28, 44, 'g'); // upper snout
  g.trap(21, 27, 29, 43, 31, 41, 'g'); // lower jaw
  g.r(30, 13, 13, 8, 'q').r(32, 15, 9, 4, 'n');
  for (let x = 30; x < 43; x += 3) { g.p(x, 13, 'z').p(x + 1, 14, 'z'); g.p(x, 20, 'z').p(x + 1, 19, 'z'); }
  g.r(26, 10, 4, 3, 'C').r(42, 10, 4, 3, 'C').p(27, 11, 'k').p(44, 11, 'k');
  g.p(34, 1, 'n').p(38, 1, 'n');
  // vines spiralling round the body, with leaves
  for (const [x0, y0, x1, y1] of [[18, 30, 54, 38], [18, 42, 54, 50], [20, 54, 52, 60], [9, 21, 20, 34], [63, 21, 52, 34]]) g.line(x0, y0, x1, y1, 'T', 2);
  for (const [x, y] of [[26, 32], [44, 36], [30, 45], [48, 48], [26, 56], [42, 58], [13, 26], [59, 26]]) g.ell(x, y, 2, 1.2, 'V').p(x + 1, y - 1, 'U');
  g.line(18, 30, 14, 40, 'T').line(54, 38, 58, 47, 'T'); // trailing ends
  // will-o'-wisps
  for (const [x, y] of [[3, 34 + sw], [70, 34 - sw], [6, 54], [68, 50 + sw], [36, 72 - sw]]) g.ell(x, y, 1.5, 2, 'C').p(x, y - 3, 'L').p(x, y + 2, 'C');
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

export const BOSS_ART2 = { bart: BART, kate: KATE, undertaker: UNDERTAKER, ironhorse: IRONHORSE, mossback: MOSSBACK, jack: JACK };
export const BOSS_NAMES2 = { bart: 'Black Bart', kate: 'Cannonball Kate', undertaker: 'The Undertaker', ironhorse: 'The Iron Horse', mossback: 'Old Mossback', jack: 'Hollow Jack' };
