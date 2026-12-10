// In-canvas UI kit per art direction: panels, buttons, rarity frames, icons.
import { makeCanvas, ctx2d, buildSprite, drawSprite, gradeCanvas } from '../engine/pixel.js';
import { drawText, textWidth } from '../engine/font.js';
import { glow, bloomOf } from '../engine/fx.js';
import { hexToRgb, rgbToHex, mix } from '../engine/color.js';
import { RARITY_NAMES } from '../data/styles.js';
import * as SP from '../data/sprites.js';

const R = (cx, x, y, w, h, c) => { cx.fillStyle = c; cx.fillRect(x | 0, y | 0, w | 0, h | 0); };
const darker = (hex, t) => rgbToHex(mix(hexToRgb(hex), [0, 0, 0], t));
const lighter = (hex, t) => rgbToHex(mix(hexToRgb(hex), [255, 255, 255], t));

/** Rounded rect made of pixel rows (radius r in pixels). */
function rrect(cx, x, y, w, h, r, c) {
  cx.fillStyle = c;
  for (let i = 0; i < h; i++) {
    let inset = 0;
    if (i < r) inset = r - Math.round(Math.sqrt(r * r - (r - i - 0.5) ** 2));
    else if (i >= h - r) inset = r - Math.round(Math.sqrt(r * r - (i - (h - r) + 0.5) ** 2));
    cx.fillRect(x + inset, y + i, w - inset * 2, 1);
  }
}

export function drawPanel(cx, st, x, y, w, h, { title = null, t = 0 } = {}) {
  const u = st.ui;
  switch (u.kind) {
    case 'wood': {
      R(cx, x, y, w, h, st.ink);
      R(cx, x + 1, y + 1, w - 2, h - 2, u.frame);
      R(cx, x + 1, y + 1, w - 2, 1, u.frameHi); R(cx, x + 1, y + 1, 1, h - 2, u.frameHi);
      R(cx, x + 1, y + h - 2, w - 2, 1, u.frameLo); R(cx, x + w - 2, y + 1, 1, h - 2, u.frameLo);
      for (let px = x + 10; px < x + w - 4; px += 14) { R(cx, px, y + 1, 1, 4, u.frameLo); R(cx, px + 5, y + h - 5, 1, 4, u.frameLo); }
      R(cx, x + 5, y + 5, w - 10, h - 10, st.ink);
      R(cx, x + 6, y + 6, w - 12, h - 12, u.fill);
      R(cx, x + 6, y + 6, w - 12, 1, lighter(u.fill, 0.4));
      for (const [nx, ny] of [[x + 2, y + 2], [x + w - 4, y + 2], [x + 2, y + h - 4], [x + w - 4, y + h - 4]]) { R(cx, nx, ny, 2, 2, '#c9d2da'); R(cx, nx + 1, ny + 1, 1, 1, '#5a5a6a'); }
      if (title) {
        const tw = textWidth(title) + 16;
        const tx = x + (w - tw) / 2 | 0;
        R(cx, tx - 3, y - 4, tw + 6, 13, st.ink); R(cx, tx - 2, y - 3, tw + 4, 11, u.accent);
        R(cx, tx - 2, y - 3, tw + 4, 1, lighter(u.accent, 0.35)); R(cx, tx - 2, y + 7, tw + 4, 1, darker(u.accent, 0.35));
        R(cx, tx - 7, y + 1, 5, 7, darker(u.accent, 0.3)); R(cx, tx + tw + 2, y + 1, 5, 7, darker(u.accent, 0.3));
        drawText(cx, title, x + w / 2, y - 1, { align: 'c', color: '#fff4dc', shadow: darker(u.accent, 0.6) });
      }
      break;
    }
    case 'lcd': {
      R(cx, x, y, w, h, u.frame); R(cx, x + 2, y + 2, w - 4, h - 4, u.fill); R(cx, x + 3, y + 3, w - 6, h - 6, u.frame); R(cx, x + 4, y + 4, w - 8, h - 8, u.fill);
      if (title) { R(cx, x + 4, y + 4, w - 8, 11, u.frame); drawText(cx, title, x + w / 2, y + 6, { align: 'c', color: u.fill }); }
      break;
    }
    case 'nes': {
      R(cx, x, y, w, h, u.fill);
      R(cx, x + 2, y + 2, w - 4, 2, u.frame); R(cx, x + 2, y + h - 4, w - 4, 2, u.frame);
      R(cx, x + 2, y + 2, 2, h - 4, u.frame); R(cx, x + w - 4, y + 2, 2, h - 4, u.frame);
      for (const [cxp, cyp] of [[x + 2, y + 2], [x + w - 4, y + 2], [x + 2, y + h - 4], [x + w - 4, y + h - 4]]) R(cx, cxp + (cxp > x + 4 ? 1 : 0), cyp + (cyp > y + 4 ? 1 : 0), 1, 1, u.fill);
      if (title) drawText(cx, title, x + w / 2, y + 7, { align: 'c', color: u.text });
      break;
    }
    case 'leather': {
      rrect(cx, x, y, w, h, 4, st.ink); rrect(cx, x + 1, y + 1, w - 2, h - 2, 4, u.frame);
      rrect(cx, x + 3, y + 3, w - 6, h - 6, 3, u.fill);
      for (let px = x + 6; px < x + w - 6; px += 4) { R(cx, px, y + 4, 2, 1, u.frameHi); R(cx, px, y + h - 5, 2, 1, u.frameHi); }
      for (let py = y + 6; py < y + h - 6; py += 4) { R(cx, x + 4, py, 1, 2, u.frameHi); R(cx, x + w - 5, py, 1, 2, u.frameHi); }
      if (title) {
        drawText(cx, title, x + w / 2, y + 8, { align: 'c', color: u.accent, shadow: st.ink });
        R(cx, x + 14, y + 17, w - 28, 1, u.frameHi);
      }
      break;
    }
    case 'iron': {
      R(cx, x, y, w, h, st.ink); R(cx, x + 1, y + 1, w - 2, h - 2, u.frame); R(cx, x + 1, y + 1, w - 2, 1, u.frameHi);
      R(cx, x + 4, y + 4, w - 8, h - 8, st.ink); R(cx, x + 5, y + 5, w - 10, h - 10, u.fill);
      for (let px = x + 8; px < x + w - 6; px += 10) { R(cx, px, y + 2, 1, 1, u.frameHi); R(cx, px, y + h - 3, 1, 1, u.frameHi); }
      for (const [sx, sy, dx, dy] of [[x, y, 1, 1], [x + w - 1, y, -1, 1], [x, y + h - 1, 1, -1], [x + w - 1, y + h - 1, -1, -1]]) {
        for (let k = 0; k < 6; k++) { R(cx, sx + dx * k, sy + dy * k, 1, 1, u.frameHi); }
        R(cx, sx + dx * 2, sy, 1, 1, u.accent); R(cx, sx, sy + dy * 2, 1, 1, u.accent);
      }
      if (title) { R(cx, x + 5, y + 5, w - 10, 12, darker(u.accent, 0.45)); R(cx, x + 5, y + 16, w - 10, 1, u.accent); drawText(cx, title, x + w / 2, y + 7, { align: 'c', color: u.text }); }
      break;
    }
    case 'neon': {
      cx.globalAlpha = 0.88; R(cx, x, y, w, h, u.fill); cx.globalAlpha = 1;
      const line = (c, ins) => {
        R(cx, x + ins + 3, y + ins, w - ins * 2 - 6, 1, c); R(cx, x + ins + 3, y + h - ins - 1, w - ins * 2 - 6, 1, c);
        R(cx, x + ins, y + ins + 3, 1, h - ins * 2 - 6, c); R(cx, x + w - ins - 1, y + ins + 3, 1, h - ins * 2 - 6, c);
        for (let k = 0; k < 3; k++) { R(cx, x + ins + k, y + ins + 3 - k, 1, 1, c); R(cx, x + w - ins - 1 - k, y + ins + 3 - k, 1, 1, c); R(cx, x + ins + k, y + h - ins - 4 + k, 1, 1, c); R(cx, x + w - ins - 1 - k, y + h - ins - 4 + k, 1, 1, c); }
      };
      cx.globalCompositeOperation = 'lighter'; cx.globalAlpha = 0.25 + Math.sin(t * 4) * 0.05;
      for (const o of [-1, 1]) { cx.save(); cx.translate(o, 0); line(u.frame, 0); cx.restore(); cx.save(); cx.translate(0, o); line(u.frame, 0); cx.restore(); }
      cx.globalAlpha = 1; cx.globalCompositeOperation = 'source-over';
      line(u.frame, 0); line(u.frameLo, 3);
      if (title) drawText(cx, title, x + w / 2, y + 8, { align: 'c', color: u.accent, shadow: '#3a0030' });
      break;
    }
    case 'bubble': {
      rrect(cx, x, y + 2, w, h, 6, u.frameLo);
      rrect(cx, x, y, w, h, 6, u.frame); rrect(cx, x + 2, y + 2, w - 4, h - 4, 5, u.fill);
      R(cx, x + 7, y + 3, w - 14, 1, '#ffffff');
      if (title) {
        const tw = textWidth(title) + 14, tx = x + (w - tw) / 2 | 0;
        rrect(cx, tx, y - 5, tw, 13, 6, u.frame); rrect(cx, tx + 1, y - 4, tw - 2, 11, 5, u.accent);
        drawText(cx, title, x + w / 2, y - 2, { align: 'c', color: '#ffffff', shadow: darker(u.accent, 0.4) });
      }
      break;
    }
    case 'grit': {
      R(cx, x, y, w, h, st.ink); R(cx, x + 1, y + 1, w - 2, h - 2, u.frame);
      R(cx, x + 3, y + 3, w - 6, h - 6, u.fill);
      let s = 7;
      for (let i = 0; i < (w * h) / 40; i++) { s = (s * 16807) % 2147483647; const px = x + 3 + (s % (w - 6)); s = (s * 16807) % 2147483647; const py = y + 3 + (s % (h - 6)); R(cx, px, py, (s & 3) ? 1 : 3, 1, (s & 4) ? u.fill2 : st.ink); }
      for (let px = x + 4; px < x + w - 3; px += 9) { R(cx, px, y + 1, 1, 1, u.frameHi); R(cx, px + 3, y + h - 2, 1, 1, '#5a2a1a'); }
      R(cx, x, y, 3, 1, st.ink); R(cx, x + w - 4, y + h - 1, 4, 1, st.ink); // dents
      if (title) { drawText(cx, title, x + 10, y + 8, { color: u.text, shadow: st.ink }); R(cx, x + 10, y + 17, textWidth(title), 1, u.accent); }
      break;
    }
    case 'card': {
      R(cx, x, y, w, h, u.fill);
      R(cx, x + 2, y + 2, w - 4, 1, u.frame); R(cx, x + 2, y + h - 3, w - 4, 1, u.frame); R(cx, x + 2, y + 2, 1, h - 4, u.frame); R(cx, x + w - 3, y + 2, 1, h - 4, u.frame);
      R(cx, x + 4, y + 4, w - 8, 1, u.frameHi); R(cx, x + 4, y + h - 5, w - 8, 1, u.frameHi); R(cx, x + 4, y + 4, 1, h - 8, u.frameHi); R(cx, x + w - 5, y + 4, 1, h - 8, u.frameHi);
      for (const [fx, fy, dx, dy] of [[x + 6, y + 6, 1, 1], [x + w - 7, y + 6, -1, 1], [x + 6, y + h - 7, 1, -1], [x + w - 7, y + h - 7, -1, -1]]) {
        R(cx, fx, fy, 1, 1, u.frame); R(cx, fx + dx, fy, 1, 1, u.frame); R(cx, fx, fy + dy, 1, 1, u.frame); R(cx, fx + dx * 2, fy + dy * 2, 1, 1, u.frame);
      }
      if (title) { drawText(cx, title, x + w / 2, y + 9, { align: 'c', color: u.text }); R(cx, x + w / 2 - 20, y + 19, 40, 1, u.frameHi); R(cx, x + w / 2 - 1, y + 18, 3, 3, u.frameHi); }
      break;
    }
    case 'flat':
    default: {
      R(cx, x + 3, y + 3, w, h, u.frameLo);
      R(cx, x, y, w, h, u.frame); R(cx, x + 1, y + 1, w - 2, h - 2, u.fill);
      if (title) drawText(cx, title, x + 8, y + 7, { color: u.text });
      break;
    }
  }
}

export function drawButton(cx, st, x, y, w, h, label, { primary = false, t = 0 } = {}) {
  const u = st.ui;
  const fill = primary ? u.accent : u.fill2;
  const textC = primary ? (u.kind === 'lcd' ? u.fill : (u.kind === 'nes' || u.kind === 'neon' || u.kind === 'grit' || u.kind === 'iron' || u.kind === 'card' || u.kind === 'leather') ? u.text : '#ffffff') : u.text;
  switch (u.kind) {
    case 'bubble': rrect(cx, x, y + 2, w, h, 4, u.frameLo); rrect(cx, x, y, w, h, 4, u.frame); rrect(cx, x + 1, y + 1, w - 2, h - 2, 3, fill); R(cx, x + 4, y + 2, w - 8, 1, '#ffffff'); break;
    case 'neon': R(cx, x, y, w, h, u.fill); R(cx, x, y, w, 1, primary ? u.accent : u.frame); R(cx, x, y + h - 1, w, 1, primary ? u.accent : u.frame); R(cx, x, y, 1, h, primary ? u.accent : u.frame); R(cx, x + w - 1, y, 1, h, primary ? u.accent : u.frame); break;
    case 'nes': R(cx, x, y, w, h, primary ? u.accent : u.fill2); R(cx, x, y, w, 1, u.frame); R(cx, x, y + h - 1, w, 1, u.frame); R(cx, x, y, 1, h, u.frame); R(cx, x + w - 1, y, 1, h, u.frame); break;
    case 'lcd': R(cx, x, y, w, h, u.frame); R(cx, x + 1, y + 1, w - 2, h - 2, primary ? u.frame : u.fill); break;
    case 'flat': R(cx, x + 2, y + 2, w, h, u.frameLo); R(cx, x, y, w, h, primary ? u.accent : u.fill2); R(cx, x, y, w, 1, u.frame); R(cx, x, y + h - 1, w, 1, u.frame); R(cx, x, y, 1, h, u.frame); R(cx, x + w - 1, y, 1, h, u.frame); break;
    case 'card': R(cx, x, y, w, h, u.fill); R(cx, x, y, w, 1, u.frame); R(cx, x, y + h - 1, w, 1, u.frame); if (primary) { R(cx, x + 2, y + 2, w - 4, h - 4, u.fill2); } break;
    default:
      R(cx, x, y, w, h, st.ink); R(cx, x + 1, y + 1, w - 2, h - 2, fill);
      R(cx, x + 1, y + 1, w - 2, 1, lighter(fill, 0.3)); R(cx, x + 1, y + h - 2, w - 2, 1, darker(fill, 0.35));
  }
  const lc = (u.kind === 'lcd' && primary) ? u.fill : textC;
  drawText(cx, label, x + w / 2, y + (h - 7) / 2, { align: 'c', color: lc });
}

/** Rarity frame: border color + ornament level rises with tier so it reads even in 4 colors. */
export function drawRarityFrame(cx, st, x, y, s, tier, t = 0) {
  const c = st.rarity[tier];
  const ink = st.ink;
  const bg = st.ui.kind === 'lcd' ? st.ui.fill2 : darker(st.ui.fill === '#000000' ? '#202020' : st.ui.fill, st.ui.kind === 'bubble' || st.ui.kind === 'flat' || st.ui.kind === 'wood' ? 0.12 : 0);
  R(cx, x, y, s, s, ink);
  R(cx, x + 1, y + 1, s - 2, s - 2, c);
  R(cx, x + 2, y + 2, s - 4, s - 4, tier >= 1 ? darker(c, 0.25) : c);
  R(cx, x + 3, y + 3, s - 6, s - 6, bg);
  if (tier >= 1 && st.ui.kind !== 'lcd') { cx.globalAlpha = 0.18 + tier * 0.04; R(cx, x + 3, y + s - 3 - (s - 6) * 0.4, s - 6, (s - 6) * 0.4, c); cx.globalAlpha = 1; }
  // corner pips = tier count
  const pips = [[x + 1, y + 1], [x + s - 2, y + 1], [x + 1, y + s - 2], [x + s - 2, y + s - 2], [x + (s >> 1), y + 1]];
  for (let i = 0; i < Math.min(tier, 5); i++) R(cx, pips[i][0], pips[i][1], 1, 1, i < 4 ? lighter(c, 0.6) : '#ffffff');
  if (tier >= 4) { // ornate notches
    R(cx, x + (s >> 1) - 2, y - 1, 5, 1, c); R(cx, x + (s >> 1) - 2, y + s, 5, 1, c);
    R(cx, x - 1, y + (s >> 1) - 2, 1, 5, c); R(cx, x + s, y + (s >> 1) - 2, 1, 5, c);
  }
  if (tier === 5) { // animated sparkle
    const ph = (t * 1.6) % 1, per = (s - 1) * 4, p = Math.floor(ph * per);
    let sx, sy;
    if (p < s - 1) { sx = x + p; sy = y; } else if (p < 2 * (s - 1)) { sx = x + s - 1; sy = y + p - (s - 1); } else if (p < 3 * (s - 1)) { sx = x + s - 1 - (p - 2 * (s - 1)); sy = y + s - 1; } else { sx = x; sy = y + s - 1 - (p - 3 * (s - 1)); }
    R(cx, sx - 1, sy, 3, 1, '#ffffff'); R(cx, sx, sy - 1, 1, 3, '#ffffff');
  }
}

export function iconSprite(st, name) { return buildSprite(SP.ICONS[name], st, { key: 'icon-' + name }); }

/** LEVEL UP panel sample (240x135). */
export function drawUISample(cx, st, W, H, t) {
  const u = st.ui;
  R(cx, 0, 0, W, H, u.page);
  // faint backdrop pattern
  for (let y = 0; y < H; y += 6) for (let x = (y / 6) % 2 ? 3 : 0; x < W; x += 6) R(cx, x, y, 1, 1, rgbToHex(mix(hexToRgb(u.page), hexToRgb(u.pageText), 0.12)));
  drawPanel(cx, st, 10, 12, W - 20, H - 20, { title: 'LEVEL UP!', t });
  const perks = [['gun', 'QUICKDRAW', '+18% RATE', 2], ['charm', 'LUCKY SHOE', '+12 LUCK', 4], ['boots', 'SPURS', '+10% SPEED', 1]];
  const cw = 62, gap = 7, x0 = (W - (cw * 3 + gap * 2)) / 2 | 0, y0 = 30;
  perks.forEach(([ic, name, val, tier], i) => {
    const x = x0 + i * (cw + gap);
    const sel = i === 1;
    const bob = sel ? Math.round(Math.sin(t * 5) * 1) - 1 : 0;
    const border = sel ? st.rarity[tier] : (u.kind === 'nes' || u.kind === 'neon' || u.kind === 'card' || u.kind === 'iron' || u.kind === 'grit' ? u.frameHi : u.frame);
    R(cx, x, y0 + bob, cw, 62, border);
    R(cx, x + 1, y0 + 1 + bob, cw - 2, 60, u.fill2);
    if (sel) { R(cx, x + 1, y0 + 1 + bob, cw - 2, 1, '#ffffff'); }
    drawRarityFrame(cx, st, x + (cw - 22) / 2 | 0, y0 + 5 + bob, 22, tier, t);
    const ico = iconSprite(st, ic);
    cx.drawImage(ico.c, x + (cw - ico.w) / 2 | 0, y0 + 7 + bob);
    drawText(cx, RARITY_NAMES[tier], x + cw / 2, y0 + 31 + bob, { font: 'small', align: 'c', color: st.rarity[tier] });
    drawText(cx, name, x + cw / 2, y0 + 39 + bob, { font: 'small', align: 'c', color: u.text });
    drawText(cx, val, x + cw / 2, y0 + 49 + bob, { font: 'small', align: 'c', color: u.dim });
  });
  drawButton(cx, st, 26, H - 27, 70, 13, 'REROLL', { t });
  drawButton(cx, st, W - 96, H - 27, 70, 13, 'TAKE', { primary: true, t });
  drawText(cx, '$ 40', 61, H - 37, { font: 'small', align: 'c', color: u.dim });
}

/** App icon: 32x32 art, background graded into the style. */
export function renderIcon(st, size = 32) {
  const c = makeCanvas(32, 32);
  const x = ctx2d(c);
  const bg = st.scene.neon ? ['#1a0640', '#5a1070', '#c02a90', '#ff7a4a'] : st.scene.gothic ? ['#0c1018', '#1c2a40', '#3a4a5a', '#6a7a7a'] : ['#3a1e50', '#a03c5a', '#f08a4a', '#ffd27a'];
  for (let y = 0; y < 32; y++) {
    const f = y / 31 * (bg.length - 1), i = Math.min(bg.length - 2, Math.floor(f));
    const col = rgbToHex(mix(hexToRgb(bg[i]), hexToRgb(bg[i + 1]), Math.round((f - i) * 3) / 3));
    R(x, 0, y, 32, 1, col);
  }
  // sun / moon disc
  const sunC = st.scene.gothic ? '#e8ecd0' : '#ffe9a0';
  for (let dy = -11; dy <= 11; dy++) { const hw = Math.floor(Math.sqrt(121 - dy * dy) + 0.3); R(x, 16 - hw, 13 + dy, hw * 2 + 1, 1, sunC); }
  if (st.scene.neon || st.scene.sunset) for (let k = 0; k < 4; k++) R(x, 4, 16 + k * 3, 24, 1, bg[2]);
  gradeCanvas(c, st, { dither: true });
  const spr = buildSprite(SP.APP_ICON, st, { key: 'appicon' });
  if (st.fx.glow) { const b = bloomOf(spr); x.globalCompositeOperation = 'lighter'; x.globalAlpha = 0.6; x.drawImage(b.c, -1 - b.pad, -1 - b.pad + 1); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; }
  x.drawImage(spr.c, -1, 0);
  if (size === 32) return c;
  const out = makeCanvas(size, size);
  const ox = ctx2d(out);
  ox.drawImage(c, 0, 0, size, size);
  return out;
}
