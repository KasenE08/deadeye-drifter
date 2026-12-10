// 8-bit sound effects synthesized with WebAudio (square / triangle / noise).
// The context is created on the first user gesture (iOS requirement).

let ctx = null, master = null, sfxBus = null, musicBus = null, noiseBuf = null;
let vol = { sfx: 0.8, music: 0.6 };
const lastPlay = new Map();

export function unlockAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
  sfxBus = ctx.createGain(); sfxBus.connect(master);
  musicBus = ctx.createGain(); musicBus.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  setVolumes(vol);
}
export function setVolumes(v) {
  vol = { ...vol, ...v };
  if (!ctx) return;
  sfxBus.gain.value = vol.sfx * 0.5;
  musicBus.gain.value = vol.music * 0.35;
}
export function audioState() { return ctx ? ctx.state : 'none'; }
export function musicOut() { return musicBus; }
export function actx() { return ctx; }

function tone({ type = 'square', f0 = 440, f1 = null, dur = 0.1, vol: v = 0.3, at = 0, attack = 0.002 }) {
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1 != null) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(v, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(sfxBus);
  o.start(t); o.stop(t + dur + 0.02);
}
function noise({ dur = 0.1, vol: v = 0.3, at = 0, filter = 'bandpass', f0 = 1200, f1 = null, q = 1 }) {
  const t = ctx.currentTime + at;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const fl = ctx.createBiquadFilter(); fl.type = filter; fl.Q.value = q;
  fl.frequency.setValueAtTime(f0, t);
  if (f1 != null) fl.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(v, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(fl); fl.connect(g); g.connect(sfxBus);
  s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
}

const SFX = {
  shot: () => { noise({ dur: 0.09, vol: 0.5, f0: 2400, f1: 400, q: 0.7 }); tone({ f0: 320, f1: 70, dur: 0.08, vol: 0.18 }); },
  reload: () => { tone({ f0: 1400, dur: 0.02, vol: 0.12 }); tone({ f0: 1100, dur: 0.02, vol: 0.1, at: 0.07 }); tone({ f0: 1700, dur: 0.03, vol: 0.14, at: 0.16 }); },
  spin: () => { for (let i = 0; i < 4; i++) tone({ f0: 2200, dur: 0.012, vol: 0.06, at: i * 0.05 }); },
  hit: () => tone({ f0: 240, f1: 110, dur: 0.06, vol: 0.18 }),
  crit: () => { tone({ f0: 900, f1: 300, dur: 0.08, vol: 0.2 }); noise({ dur: 0.05, vol: 0.2, f0: 4000 }); },
  kill: () => { noise({ dur: 0.14, vol: 0.28, f0: 900, f1: 200 }); tone({ type: 'triangle', f0: 180, f1: 60, dur: 0.12, vol: 0.2 }); },
  coin: () => { tone({ f0: 988, dur: 0.05, vol: 0.12 }); tone({ f0: 1319, dur: 0.09, vol: 0.12, at: 0.05 }); },
  gem: () => tone({ type: 'triangle', f0: 1568, f1: 2093, dur: 0.07, vol: 0.14 }),
  levelup: () => { [523, 659, 784, 1047, 1319].forEach((f, i) => tone({ f0: f, dur: 0.12, vol: 0.16, at: i * 0.07 })); tone({ type: 'triangle', f0: 262, dur: 0.4, vol: 0.2, at: 0 }); },
  dash: () => { noise({ dur: 0.2, vol: 0.3, filter: 'bandpass', f0: 600, f1: 2600, q: 2 }); },
  hurt: () => { tone({ type: 'sawtooth', f0: 220, f1: 60, dur: 0.18, vol: 0.22 }); noise({ dur: 0.1, vol: 0.2, f0: 600 }); },
  explosion: () => { noise({ dur: 0.6, vol: 0.6, filter: 'lowpass', f0: 1800, f1: 80 }); tone({ type: 'triangle', f0: 90, f1: 30, dur: 0.5, vol: 0.35 }); },
  roar: () => { tone({ type: 'sawtooth', f0: 110, f1: 55, dur: 0.8, vol: 0.3 }); noise({ dur: 0.8, vol: 0.25, filter: 'lowpass', f0: 600, f1: 150 }); },
  click: () => tone({ f0: 660, dur: 0.03, vol: 0.1 }),
  back: () => tone({ f0: 440, f1: 330, dur: 0.05, vol: 0.1 }),
  clear: () => { [392, 523, 659, 784, 659, 784, 1047].forEach((f, i) => tone({ f0: f, dur: i === 6 ? 0.4 : 0.11, vol: 0.16, at: i * 0.11 })); },
  death: () => { [392, 370, 349, 330, 262].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.22, vol: 0.2, at: i * 0.18 })); },
  empty: () => tone({ f0: 300, dur: 0.02, vol: 0.08 }),
};
const MIN_GAP = { coin: 0.035, gem: 0.03, hit: 0.025, shot: 0.03, kill: 0.04 };

export function sfx(name) {
  if (!ctx || ctx.state !== 'running' || vol.sfx <= 0) return;
  const now = ctx.currentTime, gap = MIN_GAP[name] || 0;
  if (gap && now - (lastPlay.get(name) || 0) < gap) return;
  lastPlay.set(name, now);
  try { SFX[name](); } catch (e) { /* ignore */ }
}
