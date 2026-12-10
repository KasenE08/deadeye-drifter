// The 10 candidate art directions. Each one is a full "style": how sprites are
// shaded/outlined, how every color is graded into its palette, which sprite
// set it uses, scene flags, UI kit and FX.
import { makeGrader, gradientMap, hexToRgb, rgbToHsl, hslToRgb, mix, luma, saturate, clamp01 } from '../engine/color.js';

const NES = ['#7C7C7C', '#0000FC', '#0000BC', '#4428BC', '#940084', '#A80020', '#A81000', '#881400', '#503000', '#007800', '#006800', '#005800', '#004058', '#000000',
  '#BCBCBC', '#0078F8', '#0058F8', '#6844FC', '#D800CC', '#E40058', '#F83800', '#E45C10', '#AC7C00', '#00B800', '#00A800', '#00A844', '#008888',
  '#F8F8F8', '#3CBCFC', '#6888FC', '#9878F8', '#F878F8', '#F85898', '#F87858', '#FCA044', '#F8B800', '#B8F818', '#58D854', '#58F898', '#00E8D8', '#787878',
  '#FCFCFC', '#A4E4FC', '#B8B8F8', '#D8B8F8', '#F8B8F8', '#F8A4C0', '#F0D0B0', '#FCE0A8', '#F8D878', '#D8F878', '#B8F8B8', '#B8F8D8', '#00FCFC'];

const RARITY_BASE = ['#9aa0a6', '#4cc44c', '#3c8cf0', '#a855f7', '#ff9a1f', '#ff3030'];
export const RARITY_NAMES = ['COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY', 'MYTHIC'];

function hueNeon(c) {
  const [h, s, l] = rgbToHsl(c);
  if ((s > 0.85 && l > 0.3 && l < 0.95) || (s > 0.55 && l > 0.28 && l < 0.62)) {
    if (h < 18 || h >= 320) return hexToRgb('#ff2bd6');
    if (h < 45) return hexToRgb('#ff8a1f');
    if (h < 75) return hexToRgb('#fff23a');
    if (h < 160) return hexToRgb('#39ff88');
    if (h < 250) return hexToRgb('#00e5ff');
    return hexToRgb('#b45cff');
  }
  return null;
}

const STYLES = [
  {
    id: 'dmg', num: 1, name: 'DOT-MATRIX DRIFTER', tag: '4-color handheld',
    desc: 'Four shades of green, chunky dithered skies, crisp black-green outlines. Pure 1989 pocket console.',
    shade: 3, outline: 'black', ink: '#0f380f', set: 'std',
    palette: ['#0f380f', '#306230', '#8bac0f', '#9bbc0f'],
    prep: gradientMap(['#0f380f', '#306230', '#8bac0f', '#9bbc0f'], { contrast: 1.7, bias: -0.08 }),
    dither: 0.9,
    ui: { kind: 'lcd', font: "'Press Start 2P'", frame: '#0f380f', frameHi: '#306230', fill: '#9bbc0f', fill2: '#8bac0f', text: '#0f380f', dim: '#306230', accent: '#306230', bg: '#8bac0f', page: '#0f380f', pageText: '#9bbc0f' },
    rarity: ['#306230', '#306230', '#0f380f', '#0f380f', '#0f380f', '#0f380f'],
    fx: { additive: false, lcd: true }, scene: {},
  },
  {
    id: 'nes', num: 2, name: '8-BIT OUTLAW', tag: 'NES-limited',
    desc: 'Locked to the 54-color NES palette, flat 3-tone sprites, hard color bands and black outlines.',
    shade: 3, outline: 'black', ink: '#000000', set: 'std',
    palette: NES, dither: 0.0, bgDither: 0.35,
    prep: (c) => saturate(c, 1.25),
    ui: { kind: 'nes', font: "'Press Start 2P'", frame: '#FCFCFC', frameHi: '#BCBCBC', fill: '#000000', fill2: '#0000BC', text: '#FCFCFC', dim: '#BCBCBC', accent: '#F83800', bg: '#000000', page: '#000000', pageText: '#FCFCFC' },
    rarity: ['#BCBCBC', '#58D854', '#3CBCFC', '#9878F8', '#FCA044', '#F83800'],
    fx: { additive: false }, scene: {},
  },
  {
    id: 'snes', num: 3, name: 'FRONTIER 16', tag: 'Rich 16-bit',
    desc: 'Full hue-shifted ramps, colored selective outlines, warm light accents and deep parallax. The polished SNES look.',
    shade: 5, outline: 'selective', ink: '#24131c', set: 'std',
    ramp: { shadowHue: 255, lightHue: 50, step: 0.12 },
    prep: (c) => saturate(c, 1.08),
    ui: { kind: 'wood', font: "'Pixelify Sans'", frame: '#5a3320', frameHi: '#a3683c', frameLo: '#331b12', fill: '#f1dfb8', fill2: '#d9bf8c', text: '#2a1710', dim: '#7a5a40', accent: '#d8402c', bg: '#2a1710', page: '#1b0f0b', pageText: '#f1dfb8' },
    rarity: RARITY_BASE,
    fx: { additive: true }, scene: {},
  },
  {
    id: 'sunset', num: 4, name: 'SPAGHETTI SUNSET', tag: 'Spaghetti-western duotone',
    desc: 'Everything graded through a molten sunset ramp. Giant banded sun, purple shadows, long silhouettes.',
    shade: 3, outline: '#2a0f2e', ink: '#2a0f2e', set: 'std',
    ramp: { shadowHue: 290, lightHue: 40 },
    palette: ['#140a1f', '#2a0f2e', '#3b1238', '#5a1a3f', '#7a1f3d', '#a32e36', '#c2412d', '#d85a2b', '#ee7b2e', '#f79a40', '#ffb45a', '#ffcf7e', '#ffe3a3', '#fff4d6', '#4a2a5a', '#6a3a6a'],
    prep: (() => { const gm = gradientMap(['#140a1f', '#3b1238', '#7a1f3d', '#c2412d', '#ee7b2e', '#ffb45a', '#fff1c8'], { contrast: 1.1 }); return (c) => mix(gm(c), c, 0.3); })(),
    dither: 0.55,
    ui: { kind: 'leather', font: "'Pixelify Sans'", frame: '#3b1238', frameHi: '#c2412d', frameLo: '#140a1f', fill: '#5a1a3f', fill2: '#7a1f3d', text: '#ffe3a3', dim: '#f79a40', accent: '#ffb45a', bg: '#140a1f', page: '#140a1f', pageText: '#ffe3a3' },
    rarity: ['#a07a7a', '#c8c060', '#8ab0e0', '#d080d0', '#ffb45a', '#ff4a3a'],
    fx: { additive: true }, scene: { sunset: true },
  },
  {
    id: 'gothic', num: 5, name: 'WEIRD WEST GOTHIC', tag: 'Gothic "weird west"',
    desc: 'Cold, desaturated moonlight; crimson and ghost-green the only saturated colors. Graves, fog, red eyes in the dark.',
    shade: 3, outline: 'black', ink: '#07080c', set: 'std',
    ramp: { shadowHue: 200, lightHue: 120 },
    palette: ['#07080c', '#11151f', '#1c2433', '#2b3a4a', '#3f5560', '#5e7a7a', '#8a9e92', '#b9c4a8', '#e3e0c6', '#5a0f1a', '#8a1c2b', '#c2283a', '#4fa64a', '#9fe36a', '#d8ff9a'],
    prep: (() => {
      const gm = gradientMap(['#07080c', '#1c2433', '#3f5560', '#8a9e92', '#e3e0c6'], { contrast: 1.15, bias: -0.06 });
      return (c) => {
        const [h, s, l] = rgbToHsl(c);
        if (s > 0.6 && (h < 20 || h > 335) && l > 0.3) return mix(hexToRgb('#8a1c2b'), hexToRgb('#c2283a'), clamp01((l - 0.3) * 2));
        if (s > 0.5 && h > 160 && h < 210 && l > 0.4) return hexToRgb('#9fe36a');
        if (s > 0.6 && h > 45 && h < 70 && l > 0.6) return hexToRgb('#d8ff9a');
        return gm(c);
      };
    })(),
    dither: 0.6,
    ui: { kind: 'iron', font: "'Pixelify Sans'", frame: '#2b3a4a', frameHi: '#5e7a7a', frameLo: '#07080c', fill: '#11151f', fill2: '#1c2433', text: '#e3e0c6', dim: '#8a9e92', accent: '#c2283a', bg: '#07080c', page: '#07080c', pageText: '#b9c4a8' },
    rarity: ['#8a9e92', '#9fe36a', '#7fb0d0', '#b08ad0', '#e0b060', '#c2283a'],
    fx: { additive: false, fog: true }, scene: { gothic: true },
  },
  {
    id: 'neon', num: 6, name: 'NEON FRONTIER', tag: 'Neon cyber-west',
    desc: 'A synthwave frontier: deep violet night, glowing neon rim-light, holo signs and a striped chrome sun.',
    shade: 3, outline: '#00e5ff', enemyOutline: '#ff2bd6', ink: '#07021a', set: 'std',
    ramp: { shadowHue: 270, lightHue: 300 },
    palette: ['#07021a', '#120530', '#1f0a4a', '#2e1065', '#46208a', '#6a2fb0', '#a070e0', '#ff2bd6', '#ff7ae6', '#00e5ff', '#7af4ff', '#fff23a', '#ff8a1f', '#39ff88', '#b45cff', '#ffffff'],
    prep: (() => { const gm = gradientMap(['#07021a', '#1f0a4a', '#46208a', '#6a2fb0', '#a070e0'], { contrast: 1.05, bias: -0.08 }); return (c) => hueNeon(c) || gm(c); })(),
    dither: 0.5,
    ui: { kind: 'neon', font: "'Press Start 2P'", frame: '#00e5ff', frameHi: '#7af4ff', frameLo: '#ff2bd6', fill: '#120530', fill2: '#1f0a4a', text: '#7af4ff', dim: '#a070e0', accent: '#ff2bd6', bg: '#07021a', page: '#07021a', pageText: '#7af4ff' },
    rarity: ['#a070e0', '#39ff88', '#00e5ff', '#b45cff', '#ff8a1f', '#ff2bd6'],
    fx: { additive: true, glow: true, scanlines: true }, scene: { neon: true },
  },
  {
    id: 'chibi', num: 7, name: 'POCKET POSSE', tag: 'Cute chibi',
    desc: 'Big-headed chibi cast, soft pastel candy palette, plum outlines, bouncy UI bubbles and sparkles.',
    shade: 3, outline: '#5b3f66', ink: '#5b3f66', set: 'chibi',
    ramp: { shadowHue: 280, lightHue: 60, step: 0.1 },
    prep: (c) => { const [h, s, l] = rgbToHsl(c); return hslToRgb([h, clamp01(s * 0.9 + 0.08), 0.3 + l * 0.68]); },
    ui: { kind: 'bubble', font: "'Pixelify Sans'", frame: '#5b3f66', frameHi: '#ffffff', frameLo: '#c9a6d8', fill: '#fff5ec', fill2: '#ffe3d1', text: '#5b3f66', dim: '#a77fb5', accent: '#ff7aa8', bg: '#ffd9c2', page: '#ffe9dc', pageText: '#5b3f66' },
    rarity: ['#b9b3c2', '#7fdc8a', '#7ab8ff', '#c99bff', '#ffb35c', '#ff6f8a'],
    fx: { additive: true, sparkle: true }, scene: { cute: true },
  },
  {
    id: 'gritty', num: 8, name: 'BLOOD & DUST', tag: 'Gritty dark',
    desc: 'Low-key, crushed shadows, dusty olive-brown grade, blood-red accents, heavy vignette. Mean and dirty.',
    shade: 5, outline: 'black', ink: '#0b0a09', set: 'std',
    ramp: { shadowHue: 30, lightHue: 45, step: 0.11 },
    palette: ['#0b0a09', '#1a1714', '#2b2520', '#3d342b', '#524638', '#6b5b47', '#857158', '#a08a6a', '#bba582', '#d4c29e', '#3b0d0d', '#6b1414', '#9a1f1f', '#3a4030', '#566048', '#77805f'],
    prep: (c) => {
      const [h, s, l] = rgbToHsl(c);
      if (s > 0.62 && (h < 15 || h > 340) && l > 0.35) return hslToRgb([h, 0.7, l * 0.7]);
      const L = luma(c), curve = L < 0.5 ? 2 * L * L : 1 - 2 * (1 - L) * (1 - L);
      const g = curve * 255;
      return mix([g * 1.02, g * 0.95, g * 0.78], c, 0.28);
    },
    dither: 0.45,
    ui: { kind: 'grit', font: "'Pixelify Sans'", frame: '#3d342b', frameHi: '#6b5b47', frameLo: '#0b0a09', fill: '#1a1714', fill2: '#2b2520', text: '#d4c29e', dim: '#857158', accent: '#9a1f1f', bg: '#0b0a09', page: '#0b0a09', pageText: '#bba582' },
    rarity: ['#857158', '#77805f', '#6a7f96', '#7f6a8a', '#bb8a3a', '#9a1f1f'],
    fx: { additive: false, vignette: 0.4 }, scene: { gritty: true },
  },
  {
    id: 'sepia', num: 9, name: 'SILVER SCREEN', tag: 'Sepia old-film',
    desc: 'A 1920s reel: sepia tones, film grain, scratches, flicker, gate-weave and intertitle-card menus.',
    shade: 3, outline: 'black', ink: '#1a120b', set: 'std',
    palette: ['#1a120b', '#2e2014', '#45311f', '#5e452c', '#7a5c3c', '#977651', '#b39168', '#cdae84', '#e3c9a2', '#f4e2c0'],
    prep: gradientMap(['#1a120b', '#5e452c', '#b39168', '#f4e2c0'], { contrast: 1.2 }),
    dither: 0.45,
    ui: { kind: 'card', font: "'Pixelify Sans'", frame: '#f4e2c0', frameHi: '#cdae84', frameLo: '#1a120b', fill: '#1a120b', fill2: '#2e2014', text: '#f4e2c0', dim: '#b39168', accent: '#e3c9a2', bg: '#1a120b', page: '#1a120b', pageText: '#e3c9a2' },
    rarity: ['#7a5c3c', '#977651', '#b39168', '#cdae84', '#e3c9a2', '#f4e2c0'],
    fx: { additive: false, film: true, vignette: 0.6 }, scene: {},
  },
  {
    id: 'bleach', num: 10, name: 'BLEACHED BONE', tag: 'Sun-bleached minimalist',
    desc: 'High-key, flat shapes, no outlines, a handful of chalky desert tones. Calm, graphic, poster-like.',
    shade: 2, outline: 'none', ink: '#3f3236', set: 'std',
    ramp: { shadowHue: 20, step: 0.14 },
    palette: ['#f6eedc', '#ecdcbc', '#e2c79a', '#d4a77a', '#c2825d', '#9a5f4a', '#6e4a42', '#3f3236', '#a9c4c9', '#d7e3df', '#c7b46a', '#e06a4a'],
    prep: (c) => { const [h, s, l] = rgbToHsl(c); return hslToRgb([h, s * 0.7, 0.22 + l * 0.78]); },
    dither: 0,
    ui: { kind: 'flat', font: "'Pixelify Sans'", frame: '#3f3236', frameHi: '#f6eedc', frameLo: '#c2825d', fill: '#f6eedc', fill2: '#ecdcbc', text: '#3f3236', dim: '#9a5f4a', accent: '#e06a4a', bg: '#ecdcbc', page: '#ecdcbc', pageText: '#3f3236' },
    rarity: ['#9a8a7a', '#7aa07a', '#6a9ab0', '#9a7ab0', '#d4903a', '#e06a4a'],
    fx: { additive: false }, scene: { minimal: true },
  },
];

for (const s of STYLES) {
  s.grade = makeGrader({ prep: s.prep || null, palette: s.palette || null, dither: s.dither ?? 0 });
  s.bgGrade = (s.bgDither != null) ? makeGrader({ prep: s.prep || null, palette: s.palette || null, dither: s.bgDither }) : s.grade;
  if (!s.swatches) s.swatches = s.palette ? s.palette.slice(0, 16) : null;
  const cache = new Map();
  /** graded hex for a reference color */
  s.gc = (hex, x = 0, y = 0) => {
    const k = hex + (x & 3) + (y & 3);
    let v = cache.get(k);
    if (!v) { const g = s.grade(...hexToRgb(hex), x, y, false); v = '#' + ((1 << 24) | (g[0] << 16) | (g[1] << 8) | g[2]).toString(16).slice(1); cache.set(k, v); }
    return v;
  };
}

export { STYLES };
export const styleById = (id) => STYLES.find((s) => s.id === id);
