// Chiptune spaghetti-western music: a lookahead WebAudio sequencer on the
// music bus. Whistle / trumpet / bell / piano leads, twangy plucked bass,
// strummed chords and galloping drums. All melodies are original.
import { actx, musicOut } from './audio.js';

const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function midi(tok) { // "C#5", "Bb4"
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(tok);
  if (!m) return null;
  return 12 * (Number(m[3]) + 1) + NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
function chord(name) { // "Am", "F", "C7", "Bb", "F#m"
  const m = /^([A-G][#b]?)(m?)(7?)$/.exec(name);
  const root = NOTE[m[1][0]] + (m[1][1] === '#' ? 1 : m[1][1] === 'b' ? -1 : 0);
  const iv = [0, m[2] ? 3 : 4, 7];
  if (m[3]) iv.push(10);
  return { root, iv };
}
/** "A4 - - . E5" -> [{step, m, len}] ('-' holds, '.' rests, '|' ignored) */
function line(str) {
  const toks = str.split(/\s+/).filter((t) => t && t !== '|');
  const ev = [];
  toks.forEach((t, i) => {
    if (t === '-') { if (ev.length && ev[ev.length - 1].open) ev[ev.length - 1].len++; return; }
    if (ev.length) ev[ev.length - 1].open = false;
    if (t === '.') return;
    ev.push({ step: i, m: midi(t), len: 1, open: true });
  });
  return { ev, n: toks.length };
}

/*
 * Songs: 8 bars of 8 eighth-note steps. chords: one per bar. bass/strum/drum
 * patterns are per bar: R = chord root, 5 = fifth, 8 = octave, x = strum.
 */
const SONGS = {
  title: {
    bpm: 92, lead: 'whistle', leadVol: 1,
    melody: 'A4 - - - E5 - - - | D5 - C5 B4 A4 - - - | G4 - - - A4 - C5 - | B4 - - - - - . . | A4 - - - E5 - - - | G5 - F5 E5 D5 - - - | C5 - B4 - A4 - G#4 - | A4 - - - - - . .',
    chords: ['Am', 'Dm', 'G', 'E', 'Am', 'Dm', 'C', 'E'], bass: 'R...5...', strum: '....x...', drums: ['....h...', '..h...h.'],
  },
  desert: {
    bpm: 136, lead: 'whistle', leadVol: 1,
    melody: 'D5 - - A4 D5 - F5 - | E5 - D5 - C5 - A4 - | Bb4 - - A4 G4 - A4 - | A4 - - - - - . . | D5 - - A4 D5 - F5 - | G5 - F5 - E5 - D5 - | C5 - E5 - A4 - C#5 - | D5 - - - - - . .',
    chords: ['Dm', 'C', 'Bb', 'A', 'Dm', 'Gm', 'A', 'Dm'], bass: 'R.5.R.5.', strum: '..x...x.', drums: ['k.hhk.hh', 'k.hhs.hh'],
  },
  canyon: {
    bpm: 116, lead: 'twang', leadVol: 0.9,
    melody: 'E5 - F5 E5 B4 - - - | C5 - B4 A4 B4 - - - | E5 - F5 E5 G5 - F5 E5 | F5 - - - E5 - . . | G5 - - F5 E5 - D5 - | F5 - E5 - C5 - - - | B4 - C5 - D5 - F5 - | E5 - - - - - . .',
    chords: ['Em', 'F', 'Em', 'F', 'G', 'F', 'Em', 'Em'], bass: 'R..R5.R.', strum: 'x...x...', drums: ['k..hk.h.', 'k..hs.hh'],
  },
  ghost: {
    bpm: 84, lead: 'bell', leadVol: 1,
    melody: 'E5 - - - . . . . | C5 - D5 - E5 - - - | F5 - - - E5 - - - | D#5 - - - E5 - - - | A4 - - - . . C5 - | B4 - - - A4 - - - | G#4 - - - B4 - - - | A4 - - - - - . .',
    chords: ['Am', 'Am', 'F', 'E', 'Am', 'Dm', 'E', 'Am'], bass: 'R...5...', strum: '........', drums: ['..h...h.', '..h..oh.'],
  },
  mine: {
    bpm: 108, lead: 'whistle', leadVol: 0.9,
    melody: 'G4 - Bb4 - D5 - - - | C5 - Bb4 - A4 - G4 - | F4 - G4 - A4 - Bb4 - | A4 - - - D4 - . . | G4 - Bb4 - D5 - G5 - | F5 - Eb5 - D5 - C5 - | Bb4 - A4 - F#4 - A4 - | G4 - - - - - . .',
    chords: ['Gm', 'Cm', 'F', 'D', 'Gm', 'Bb', 'D', 'Gm'], bass: 'R.R.5.R.', strum: '....x...', drums: ['k.c.k.cc', 'k.c.s.c.'],
  },
  saloon: {
    bpm: 150, lead: 'piano', leadVol: 0.9,
    melody: 'C5 A4 C5 F5 A5 - F5 - | G5 F5 E5 F5 G5 - C5 - | Bb4 D5 F5 Bb5 A5 - G5 - | F5 - A5 - C6 - - . | C5 A4 C5 F5 A5 - F5 - | D6 C6 Bb5 A5 G5 - E5 - | F5 E5 F5 G5 A5 - G5 - | F5 - - - F4 . . .',
    chords: ['F', 'C', 'Bb', 'F', 'F', 'Bb', 'C7', 'F'], bass: 'R...5...', strum: '..x...x.', drums: ['k.h.s.h.', 'k.h.s.hh'], strumVoice: 'piano',
  },
  boss: {
    bpm: 156, lead: 'trumpet', leadVol: 1,
    melody: 'E5 - - B4 E5 - G5 - | F#5 - E5 - D5 - B4 - | C5 - - B4 A4 - B4 - | B4 - - - - - B4 C5 | E5 - - B4 E5 - G5 - | A5 - G5 - F#5 - E5 - | D5 - F#5 - A5 - G5 F#5 | E5 - - - - - . .',
    chords: ['Em', 'D', 'C', 'B', 'Em', 'Am', 'B', 'Em'], bass: 'R.RR5.RR', strum: 'x...x...', drums: ['k.hhk.hh', 'k.hhs.ss'],
  },
};
export const SONG_NAMES = Object.keys(SONGS);

let noiseBuf = null;
function noise() {
  const ctx = actx();
  if (!noiseBuf) { noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; return s;
}
function env(g, t, a, peak, dur, rel = 0.06) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.setValueAtTime(peak, t + Math.max(a, dur - rel));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
}

/* ---------- voices ---------- */
const V = {
  whistle(out, f, t, dur, v) {
    const ctx = actx(), o = ctx.createOscillator(), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(f * 0.96, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
    lfo.frequency.value = 5.6; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * 0.014, t + Math.min(0.25, dur));
    lfo.connect(lg); lg.connect(o.frequency);
    env(g, t, 0.035, 0.2 * v, dur, 0.08);
    o.connect(g); g.connect(out);
    o.start(t); lfo.start(t); o.stop(t + dur + 0.02); lfo.stop(t + dur + 0.02);
  },
  trumpet(out, f, t, dur, v) {
    const ctx = actx(), o = ctx.createOscillator(), fl = ctx.createBiquadFilter(), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
    o.type = 'square'; o.frequency.setValueAtTime(f * 0.94, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.04);
    lfo.frequency.value = 6.2; lg.gain.value = f * 0.01; lfo.connect(lg); lg.connect(o.frequency);
    fl.type = 'lowpass'; fl.frequency.setValueAtTime(900, t); fl.frequency.linearRampToValueAtTime(2600, t + 0.06); fl.Q.value = 2;
    env(g, t, 0.02, 0.09 * v, dur, 0.05);
    o.connect(fl); fl.connect(g); g.connect(out);
    o.start(t); lfo.start(t); o.stop(t + dur + 0.02); lfo.stop(t + dur + 0.02);
  },
  bell(out, f, t, dur, v) {
    const ctx = actx();
    for (const [mul, vol, d] of [[1, 0.16, 1.4], [2.76, 0.05, 0.6], [5.4, 0.02, 0.3]]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f * mul;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * v, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + d + 0.02);
    }
  },
  piano(out, f, t, dur, v) {
    const ctx = actx(), o = ctx.createOscillator(), o2 = ctx.createOscillator(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'square'; o.frequency.value = f; o2.type = 'square'; o2.frequency.value = f * 1.004;
    fl.type = 'lowpass'; fl.frequency.setValueAtTime(3200, t); fl.frequency.exponentialRampToValueAtTime(700, t + 0.3);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.07 * v, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.25, dur));
    o.connect(fl); o2.connect(fl); fl.connect(g); g.connect(out);
    o.start(t); o2.start(t); o.stop(t + dur + 0.3); o2.stop(t + dur + 0.3);
  },
  twang(out, f, t, dur, v) { // plucked, slightly detuned, bright attack
    const ctx = actx(), o = ctx.createOscillator(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(f * 1.02, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.06);
    fl.type = 'lowpass'; fl.Q.value = 6; fl.frequency.setValueAtTime(3000, t); fl.frequency.exponentialRampToValueAtTime(500, t + 0.25);
    const d = Math.max(0.3, dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.11 * v, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(fl); fl.connect(g); g.connect(out); o.start(t); o.stop(t + d + 0.02);
  },
  bass(out, f, t, dur) {
    const ctx = actx(), o = ctx.createOscillator(), s = ctx.createOscillator(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(f * 1.03, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.04);
    s.type = 'sawtooth'; s.frequency.setValueAtTime(f * 1.03, t); s.frequency.exponentialRampToValueAtTime(f, t + 0.04);
    fl.type = 'lowpass'; fl.Q.value = 4; fl.frequency.setValueAtTime(1400, t); fl.frequency.exponentialRampToValueAtTime(220, t + 0.18);
    const sg = ctx.createGain(); sg.gain.value = 0.35;
    const d = Math.min(0.5, Math.max(0.2, dur));
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.32, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g); s.connect(sg); sg.connect(fl); fl.connect(g); g.connect(out);
    o.start(t); s.start(t); o.stop(t + d + 0.02); s.stop(t + d + 0.02);
  },
  strum(out, fs, t, voice) {
    fs.forEach((f, i) => {
      if (voice === 'piano') return V.piano(out, f, t, 0.18, 0.5);
      const ctx = actx(), o = ctx.createOscillator(), fl = ctx.createBiquadFilter(), g = ctx.createGain(), tt = t + i * 0.014;
      o.type = 'sawtooth'; o.frequency.value = f;
      fl.type = 'lowpass'; fl.frequency.setValueAtTime(2200, tt); fl.frequency.exponentialRampToValueAtTime(400, tt + 0.2);
      g.gain.setValueAtTime(0.0001, tt); g.gain.exponentialRampToValueAtTime(0.035, tt + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, tt + 0.28);
      o.connect(fl); fl.connect(g); g.connect(out); o.start(tt); o.stop(tt + 0.3);
    });
  },
  k(out, t) { const ctx = actx(), o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12); g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14); o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.16); },
  nz(out, t, type, f, q, vol, d) { const ctx = actx(), s = noise(), fl = ctx.createBiquadFilter(), g = ctx.createGain(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d); s.connect(fl); fl.connect(g); g.connect(out); s.start(t, Math.random() * 0.5); s.stop(t + d + 0.02); },
  h(out, t) { V.nz(out, t, 'highpass', 7000, 0.7, 0.09, 0.035); },
  o(out, t) { V.nz(out, t, 'highpass', 6000, 0.7, 0.07, 0.18); },
  s(out, t) { V.nz(out, t, 'bandpass', 1800, 0.9, 0.18, 0.11); },
  c(out, t) { V.nz(out, t, 'bandpass', 3200, 12, 0.35, 0.07); const ctx = actx(), o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'square'; o.frequency.value = 1730; g.gain.setValueAtTime(0.025, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05); o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.06); },
};

/* ---------- compile songs ---------- */
const compiled = {};
function compile(name) {
  if (compiled[name]) return compiled[name];
  const S = SONGS[name], mel = line(S.melody), steps = 64;
  const bass = [], strum = [], drums = [];
  S.chords.forEach((cn, bar) => {
    const c = chord(cn), root = 36 + c.root; // bass octave 2
    for (let i = 0; i < 8; i++) {
      const b = S.bass[i];
      if (b === 'R') bass.push({ step: bar * 8 + i, m: root });
      else if (b === '5') bass.push({ step: bar * 8 + i, m: root + 7 });
      else if (b === '8') bass.push({ step: bar * 8 + i, m: root + 12 });
      if (S.strum[i] === 'x') strum.push({ step: bar * 8 + i, ms: c.iv.map((v) => 55 + ((c.root + v - 55 % 12 + 24) % 12)) });
      const d = S.drums[bar % S.drums.length][i];
      if (d !== '.') drums.push({ step: bar * 8 + i, d });
    }
  });
  const by = (arr) => { const a = Array.from({ length: steps }, () => []); for (const e of arr) a[e.step % steps].push(e); return a; };
  return (compiled[name] = { S, steps, lead: by(mel.ev), bass: by(bass), strum: by(strum), drums: by(drums) });
}

/* ---------- player ---------- */
let want = 'title', cur = null, timer = null, ducked = false;

/** Ask for a song. Safe to call before audio is unlocked (it starts on unlock). */
export function playMusic(name) {
  if (!SONGS[name]) return;
  want = name;
  const ctx = actx();
  if (!ctx) return;
  if (cur && cur.name === name) return;
  const now = ctx.currentTime;
  if (cur) { const old = cur.out; old.gain.cancelScheduledValues(now); old.gain.setValueAtTime(old.gain.value, now); old.gain.linearRampToValueAtTime(0.0001, now + 0.5); setTimeout(() => old.disconnect(), 800); }
  const out = ctx.createGain();
  out.gain.setValueAtTime(0.0001, now); out.gain.linearRampToValueAtTime(ducked ? 0.3 : 1, now + 0.35);
  out.connect(musicOut());
  const song = compile(name);
  cur = { name, out, song, step: 0, nextT: now + 0.08, dur: 60 / song.S.bpm / 2 };
  if (!timer) timer = setInterval(tick, 25);
  tick();
}
/** Start whatever was last requested (call after the first user gesture). */
export function kickMusic() { const n = want; cur = cur && cur.name === n ? cur : null; playMusic(n); }
export function currentSong() { return cur ? cur.name : null; }
export function duckMusic(on) {
  ducked = on;
  const ctx = actx(); if (!ctx || !cur) return;
  const g = cur.out.gain, now = ctx.currentTime;
  g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(on ? 0.3 : 1, now + 0.2);
}

function tick() {
  const ctx = actx();
  if (!ctx || !cur || ctx.state !== 'running') return;
  const c = cur, sg = c.song, now = ctx.currentTime;
  if (c.nextT < now - 0.1) c.nextT = now + 0.05; // tab was throttled: skip ahead rather than burst
  while (c.nextT < now + 0.15) {
    const t = c.nextT, i = c.step, d = c.dur;
    for (const e of sg.lead[i]) V[sg.S.lead](c.out, hz(e.m), t, e.len * d * 0.95, sg.S.leadVol);
    for (const e of sg.bass[i]) V.bass(c.out, hz(e.m), t, d * 1.6);
    for (const e of sg.strum[i]) V.strum(c.out, e.ms.map(hz), t, sg.S.strumVoice);
    for (const e of sg.drums[i]) V[e.d](c.out, t);
    c.nextT += d; c.step = (i + 1) % sg.steps;
  }
}
