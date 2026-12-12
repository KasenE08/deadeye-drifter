// World generation shared by the game and the art gallery: tileable ground
// textures per setting (painted in reference colors, then graded per style).
import { makeCanvas, ctx2d, gradeCanvas } from '../engine/pixel.js';
import { rng } from '../engine/fx.js';

const R = (cx, x, y, w, h, c) => { cx.fillStyle = c; cx.fillRect(x | 0, y | 0, w | 0, h | 0); };

export const GROUND = {
  desert: { base: '#e0b878', dk: '#c99f62', lt: '#f0d4a0', props: ['cactus', 'rock', 'skull', 'bones', 'rock', 'cactus'] },
  canyon: { base: '#b45e3c', dk: '#7e3a2a', lt: '#d07a52', props: ['rock', 'deadtree', 'bones', 'rock', 'skull'] },
  ghost: { base: '#7e6248', dk: '#5e4634', lt: '#9a7a5a', props: ['barrel', 'crate', 'grave', 'post', 'barrel', 'grave'], night: true },
  mine: { base: '#4a3a34', dk: '#30241f', lt: '#66544a', props: ['crate', 'minecart', 'crystal', 'rock', 'barrel'], night: true },
  bayou: { base: '#3f4a30', dk: '#2c3522', lt: '#56633e', props: ['deadtree', 'barrel', 'rock', 'bones', 'deadtree'] },
  badlands: { base: '#8a6250', dk: '#5e3e32', lt: '#a8806a', props: ['skull', 'bones', 'rock', 'deadtree', 'skull'] },
};

export function groundTexture(style, setting) {
  const g = GROUND[setting], S = 128;
  const c = makeCanvas(S, S), cx = ctx2d(c);
  const r = rng(77 + setting.length);
  R(cx, 0, 0, S, S, g.base);
  const minimal = style.scene.minimal;
  if (!minimal) for (let i = 0; i < S * S * 0.06; i++) R(cx, r() * S, r() * S, 1, 1, r() < 0.55 ? g.dk : g.lt);
  if (setting === 'desert') {
    for (let k = 0; k < 9; k++) { // wind ripples
      const y0 = r() * S, x0 = r() * S, len = 14 + r() * 20;
      for (let i = 0; i < len; i++) { const x = (x0 + i) % S, y = (y0 + Math.round(Math.sin(i * 0.3) * 1.5) + S) % S; R(cx, x, y, 1, 1, g.dk); R(cx, x, (y - 1 + S) % S, 1, 1, g.lt); }
    }
  } else if (setting === 'canyon') {
    for (let k = 0; k < 6; k++) { let x = r() * S, y = r() * S; for (let i = 0; i < 30; i++) { R(cx, x % S, y % S, 1, 1, g.dk); x += r() < 0.6 ? 1 : 0; y += r() < 0.5 ? 1 : -1; if (y < 0) y += S; } }
    for (let k = 0; k < 5; k++) { const x = r() * S, y = r() * S; R(cx, x, y, 6, 3, g.lt); }
  } else if (setting === 'ghost') {
    for (const yy of [40, 48, 100, 108]) for (let x = 0; x < S; x++) if ((x * 7) % 11) R(cx, x, yy + (x % 9 < 2 ? 1 : 0), 1, 2, g.dk);
    for (let k = 0; k < 8; k++) { const x = r() * S, y = r() * S; R(cx, x, y, 2, 2, g.dk); R(cx, x + 4, y + 2, 2, 2, g.dk); }
  } else if (setting === 'bayou') { // murky puddles + reeds
    for (let k = 0; k < 7; k++) { const x = r() * S, y = r() * S, w = 8 + r() * 14; for (let i = -w; i <= w; i++) { const h = Math.round(Math.sqrt(Math.max(0, 1 - (i * i) / (w * w))) * 3); R(cx, (x + i + S) % S, y - h, 1, h * 2 + 1, '#2a3a38'); } R(cx, x - 2, y - 1, 3, 1, '#4a6a62'); }
    for (let k = 0; k < 14; k++) { const x = r() * S, y = r() * S; R(cx, x, y, 1, 3, g.lt); R(cx, x + 2, y + 1, 1, 2, g.lt); }
  } else if (setting === 'badlands') { // cracked hardpan
    for (let k = 0; k < 10; k++) { let x = r() * S, y = r() * S; for (let i = 0; i < 22; i++) { R(cx, (x + S) % S, (y + S) % S, 1, 1, g.dk); x += r() < 0.5 ? 1 : -1; y += r() < 0.6 ? 1 : 0; } }
  } else if (setting === 'mine') {
    for (let i = 0; i < S * S * 0.05; i++) R(cx, r() * S, r() * S, 2, 1, r() < 0.5 ? g.dk : g.lt);
  }
  if (!minimal) for (let k = 0; k < 10; k++) { const x = r() * S, y = r() * S; R(cx, x, y, 2, 2, g.lt); R(cx, x, y + 2, 2, 1, g.dk); }
  gradeCanvas(c, style, { dither: true });
  return c;
}

