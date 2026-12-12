// Menu screens (DOM, pixel styled): Settings, Save Data, How to Play, Credits,
// What's New, confirm dialogs, pause menu, results.
import { nuggetIcon, icon } from './icons.js';
const badgeIcon = (sc) => icon('badge', sc, 'px-canvas');
import { el, modal, toast } from './dom.js';
import { APP_VERSION } from '../version.js';
import { getBackups, pushBackup, save as writeSave, migrate, defaultSave } from '../meta/save.js';
import { exportSave, parseSaveFile, applyImport, readFile, previewOf } from '../meta/saveio.js';
import { fetchVersionInfo, checkForUpdate } from '../update.js';
import { sfx } from '../engine/audio.js';
import { HowTo } from './howto.js';
import { resetTips } from './tips.js';
import { lootReveal } from './gearui.js';
import { resultsLive, resultsQuests, updateBadge, enableBadge, badgeSupported } from './liveui.js';
import { UNIQUE_BY_ID } from '../data/loot.js';
import { showLoading } from './loading.js';

let app = null;
export function initScreens(a) { app = a; }

/* ---------------- primitives ---------------- */
export function screen(id, title, body, { onClose } = {}) {
  document.getElementById(id)?.remove();
  const close = () => { sfx('back'); node.remove(); onClose && onClose(); };
  const node = el('div', { class: 'screen', id }, [
    el('div', { class: 'px-panel' }, [
      el('div', { class: 'scr-head' }, [el('div', { class: 'px-title' }, title), el('button', { class: 'px-btn', id: id + '-back', onClick: close }, 'BACK')]),
      el('div', { class: 'scr-body' }, body),
    ]),
  ]);
  document.body.appendChild(node);
  return { node, close };
}

export function confirmBox({ title, text, ok = 'OK', cancel = 'CANCEL', danger = false, body = null, id = 'confirm' }) {
  return new Promise((resolve) => {
    const m = modal({
      id, title,
      body: [text ? el('p', { style: { textAlign: 'center', margin: '0 0 6px' } }, text) : null].concat(body || []),
      buttons: [
        { label: cancel, id: id + '-no', onClick: () => { sfx('back'); m.close(); resolve(false); } },
        { label: ok, id: id + '-yes', primary: !danger, danger, onClick: () => { sfx('click'); m.close(); resolve(true); } },
      ],
    });
  });
}

function seg(options, value, onPick, id) {
  const wrap = el('div', { class: 'seg', id });
  const render = (v) => wrap.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === String(v)));
  for (const [v, label] of options) {
    wrap.appendChild(el('button', { 'data-v': String(v), onClick: () => { sfx('click'); onPick(v); render(v); } }, label));
  }
  render(value);
  return wrap;
}
function range(min, max, step, value, fmt, onInput, id) {
  const out = el('span', { class: 'rangeval' }, fmt(value));
  const inp = el('input', { type: 'range', class: 'px-range', min, max, step, value, id });
  inp.addEventListener('input', () => { const v = +inp.value; out.textContent = fmt(v); onInput(v); });
  return el('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } }, [inp, out]);
}
const row = (label, ctrl) => el('div', { class: 'setrow' }, [el('label', {}, label), ctrl]);
const pct = (v) => Math.round(v * 100) + '%';

/* ---------------- settings ---------------- */
export function openSettings() {
  const s = app.save.settings;
  const set = (k, v) => { s[k] = v; app.applySettings(); app.persist(); };
  const verLine = el('span', { class: 'muted' }, 'Version v' + APP_VERSION);
  const body = el('div', {}, [
    el('div', { class: 'cols' }, [
      el('div', { class: 'group' }, [el('h4', {}, 'SOUND'),
        row('Sound effects', range(0, 1, 0.05, s.sfx, pct, (v) => set('sfx', v), 'set-sfx')),
        row('Music', range(0, 1, 0.05, s.music, pct, (v) => set('music', v), 'set-music')),
      ]),
      el('div', { class: 'group' }, [el('h4', {}, 'DISPLAY'),
        row('Screen shake', seg([['on', 'ON'], ['reduced', 'LOW'], ['off', 'OFF']], s.shake, (v) => set('shake', v), 'set-shake')),
        row('Damage numbers', seg([[true, 'ON'], [false, 'OFF']], s.damageNumbers, (v) => set('damageNumbers', v), 'set-dmg')),
        row('Show FPS', seg([[true, 'ON'], [false, 'OFF']], s.showFps, (v) => set('showFps', v), 'set-fps')),
        row('Frame cap', seg([[30, '30'], [60, '60']], s.fpsCap, (v) => set('fpsCap', v), 'set-cap')),
      ]),
      el('div', { class: 'group' }, [el('h4', {}, 'CONTROLS'),
        row('Joystick size', range(0.75, 1.25, 0.05, s.joySize, pct, (v) => set('joySize', v), 'set-joysize')),
        row('Joystick', seg([['floating', 'FLOAT'], ['fixed', 'FIXED']], s.joyMode, (v) => set('joyMode', v), 'set-joymode')),
        row('Left-handed', seg([[false, 'OFF'], [true, 'ON']], s.leftHanded, (v) => set('leftHanded', v), 'set-lefty')),
        el('p', { class: 'muted', style: { margin: '6px 0 0' } }, 'Left-handed swaps the joystick and dash sides.'),
        row('App icon badge', seg([[false, 'OFF'], [true, 'ON']], s.badge, async (v) => { if (v) await enableBadge(true); set('badge', v); updateBadge(app.save); }, 'set-badge')),
        el('p', { class: 'muted', style: { margin: '6px 0 0' } }, badgeSupported() ? 'Red number on the icon for rewards waiting. iPhone asks to allow notifications (none are sent).' : 'Works once the game is installed to your Home Screen.'),
      ]),
    ]),
    el('div', { class: 'setrow', style: { marginTop: '10px' } }, [verLine, el('div', { style: { display: 'flex', gap: '8px' } }, [
      el('button', { class: 'px-btn small-btn', id: 'set-tips', onClick: () => { sfx('click'); resetTips(app.save); app.persist(); toast('Tips will show again'); } }, 'SHOW TIPS AGAIN'),
      el('button', { class: 'px-btn small-btn', id: 'set-check', onClick: () => { sfx('click'); checkForUpdate({ manual: true }); } }, 'CHECK FOR UPDATES')])]),
  ]);
  return screen('settings', 'SETTINGS', body);
}

/* ---------------- save data ---------------- */
const fmtDate = (t) => { const d = new Date(t); return isNaN(d) ? '?' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) + ' ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); };

function previewKV(pv) {
  return el('div', { class: 'kv' }, [
    el('span', {}, 'Sheriff Rank'), el('b', {}, String(pv.rank)),
    el('span', {}, 'Best bounty'), el('b', {}, String(pv.bestBounty)),
    el('span', {}, 'Gold'), el('b', {}, String(pv.gold)),
    el('span', {}, 'Gold nuggets'), el('b', {}, String(pv.nuggets)),
    el('span', {}, 'Runs played'), el('b', {}, String(pv.runs)),
    pv.exportedAt ? el('span', {}, 'Exported') : null, pv.exportedAt ? el('b', {}, fmtDate(pv.exportedAt)) : null,
  ]);
}

export function openSaveData() {
  const file = el('input', { type: 'file', accept: '.json,application/json', id: 'import-file', style: { display: 'none' } });
  file.addEventListener('change', async () => {
    const f = file.files && file.files[0];
    file.value = '';
    if (!f) return;
    let text;
    try { text = await readFile(f); } catch { toast('Could not read that file'); return; }
    const res = parseSaveFile(text);
    if (!res.ok) { await confirmBox({ id: 'import-error', title: 'IMPORT FAILED', text: res.error, ok: 'OK', cancel: 'CLOSE' }); return; }
    const yes = await confirmBox({
      id: 'import-confirm', title: 'IMPORT THIS SAVE?', ok: 'IMPORT', danger: true,
      body: [previewKV(res.preview), el('p', { class: 'muted', style: { textAlign: 'center' } }, 'This replaces your current save. Your current save is backed up first.')],
    });
    if (!yes) return;
    app.setSave(applyImport(app.save, res.data));
    showLoading({ kind: 'menu' }, () => { toast('Save imported'); render(); });
  });

  const body = el('div', {});
  const render = () => {
    body.innerHTML = '';
    const backups = getBackups();
    body.appendChild(el('div', { class: 'cols' }, [
      el('div', { class: 'group' }, [el('h4', {}, 'CURRENT SAVE'), previewKV(previewOf(app.save)),
        el('div', { class: 'btn-col' }, [
          el('button', { class: 'px-btn primary', id: 'btn-export', onClick: async () => { sfx('click'); app.persist(); const r = await exportSave(app.save); if (r !== 'cancelled') toast(r === 'shared' ? 'Save shared' : 'Save file downloaded'); } }, 'EXPORT SAVE FILE'),
          el('button', { class: 'px-btn', id: 'btn-import', onClick: () => { sfx('click'); file.click(); } }, 'IMPORT SAVE FILE'),
        ])]),
      el('div', { class: 'group' }, [el('h4', {}, 'AUTO-BACKUPS (LAST 3)'),
        backups.length ? null : el('p', { class: 'muted' }, 'No backups yet. One is made every 10 minutes of play and before imports, restores, resets and updates.'),
        ...backups.map((b, i) => el('div', { class: 'backup' }, [
          el('span', {}, [fmtDate(b.at), el('br'), el('small', { class: 'muted' }, b.reason + ' · ' + (b.data.records?.totalRuns ?? 0) + ' runs · $' + (b.data.currency?.gold ?? 0))]),
          el('button', { class: 'px-btn small-btn', id: 'restore-' + i, onClick: () => restore(b) }, 'RESTORE'),
        ])),
        el('div', { class: 'btn-col' }, [el('button', { class: 'px-btn danger', id: 'btn-reset', onClick: reset }, 'RESET SAVE')]),
      ]),
    ]));
    body.appendChild(file);
  };
  async function restore(b) {
    let data;
    try { data = migrate(b.data); } catch { toast('That backup is damaged'); return; }
    const yes = await confirmBox({ id: 'restore-confirm', title: 'RESTORE BACKUP?', ok: 'RESTORE', danger: true,
      body: [previewKV(previewOf(data)), el('p', { class: 'muted', style: { textAlign: 'center' } }, 'Your current save is backed up first.')] });
    if (!yes) return;
    pushBackup(app.save, 'before restore');
    data.lastSeenVersion = APP_VERSION;
    writeSave(data);
    app.setSave(data);
    toast('Backup restored');
    render();
  }
  async function reset() {
    sfx('click');
    if (!await confirmBox({ id: 'reset-1', title: 'RESET SAVE?', text: 'This erases your progress, gold and records.', ok: 'RESET', danger: true })) return;
    if (!await confirmBox({ id: 'reset-2', title: 'ARE YOU SURE?', text: 'Last chance. (A backup is kept in Auto-backups.)', ok: 'YES, RESET', danger: true })) return;
    pushBackup(app.save, 'before reset');
    const fresh = defaultSave();
    fresh.settings = app.save.settings; // keep your settings
    fresh.lastSeenVersion = APP_VERSION;
    writeSave(fresh);
    app.setSave(fresh);
    toast('Save reset');
    render();
  }
  render();
  return screen('savedata', 'SAVE DATA', body);
}

/* ---------------- how to play ---------------- */
export function openHowTo({ onClose } = {}) {
  const ht = new HowTo();
  const s = screen('howto', 'HOW TO PLAY', ht.node, { onClose: () => { ht.stop(); onClose && onClose(); } });
  return s;
}

/* ---------------- credits ---------------- */
export function openCredits() {
  const lic = async (name, path) => {
    sfx('click');
    let txt = '';
    try { txt = await (await fetch(path)).text(); } catch { txt = 'License text unavailable offline.'; }
    const m = modal({ id: 'license', title: name, wide: true, body: el('pre', { style: { whiteSpace: 'pre-wrap', fontSize: '12px', maxHeight: '55vh', overflow: 'auto', margin: 0 } }, txt), buttons: [{ label: 'CLOSE', primary: true, onClick: () => m.close() }] });
  };
  const body = el('div', { class: 'cols' }, [
    el('div', { class: 'group' }, [el('h4', {}, 'DEADEYE DRIFTER'),
      el('p', {}, 'Made for one player. Built with Claude.'),
      el('p', { class: 'muted' }, 'Every sprite, tile and sound is generated in code: pixel maps for the art, WebAudio square/noise synths for the sound.'),
      el('p', { class: 'muted' }, 'Version v' + APP_VERSION),
      el('div', { class: 'btn-col' }, [el('a', { class: 'px-btn', id: 'btn-art-gallery', href: 'gallery.html', style: { display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' } }, 'ART GALLERY')]),
    ]),
    el('div', { class: 'group' }, [el('h4', {}, 'FONTS (SIL OPEN FONT LICENSE 1.1)'),
      el('p', {}, 'Press Start 2P — Copyright 2012 The Press Start 2P Project Authors (cody@zone38.net).'),
      el('button', { class: 'px-btn small-btn', onClick: () => lic('PRESS START 2P', 'fonts/LICENSE-PressStart2P.txt') }, 'VIEW LICENSE'),
      el('p', {}, 'Pixelify Sans — Copyright 2021 The Pixelify Sans Project Authors.'),
      el('button', { class: 'px-btn small-btn', onClick: () => lic('PIXELIFY SANS', 'fonts/LICENSE-PixelifySans.txt') }, 'VIEW LICENSE'),
    ]),
  ]);
  return screen('credits', 'CREDITS', body);
}

/* ---------------- what's new ---------------- */
export async function openWhatsNew() {
  let vj;
  try { vj = await fetchVersionInfo(); } catch { vj = null; }
  const entries = vj ? vj.changelog : [{ version: APP_VERSION, notes: ['Offline: changelog unavailable right now.'] }];
  const body = el('div', { class: 'upd-notes', style: { maxHeight: 'none' } }, entries.flatMap((c) => [
    el('div', { class: 'upd-ver' }, `v${c.version}${c.date ? ' · ' + c.date : ''}`),
    el('ul', {}, c.notes.map((n) => el('li', {}, n))),
  ]));
  return screen('whats-new', "WHAT'S NEW", body);
}

/* ---------------- pause ---------------- */
export function openPause({ onResume, onQuit }) {
  document.getElementById('pause')?.remove();
  const node = el('div', { class: 'overlay', id: 'pause' }, [
    el('div', { class: 'px-panel pause-panel' }, [
      el('div', { class: 'px-title' }, 'PAUSED'),
      el('button', { class: 'px-btn primary big', id: 'pause-resume', onClick: () => { sfx('click'); node.remove(); onResume(); } }, 'RESUME'),
      el('button', { class: 'px-btn', id: 'pause-settings', onClick: () => { sfx('click'); openSettings(); } }, 'SETTINGS'),
      el('button', { class: 'px-btn', id: 'pause-howto', onClick: () => { sfx('click'); openHowTo(); } }, 'HOW TO PLAY'),
      el('button', { class: 'px-btn danger', id: 'pause-quit', onClick: async () => {
        sfx('click');
        if (await confirmBox({ id: 'quit-confirm', title: 'QUIT RUN?', text: 'Counts as a death: you keep 50% of the gold from this run.', ok: 'QUIT', danger: true })) { node.remove(); onQuit(); }
      } }, 'QUIT RUN'),
    ]),
  ]);
  document.body.appendChild(node);
  return node;
}

/* ---------------- results ---------------- */
/** Sheriff Rank bar that fills from the old XP to the new (wrapping on rank-ups). */
function rankBar(rank) {
  const lbl = el('span', { id: 'res-rank' }, `SHERIFF RANK ${rank.before.rank}`);
  const fill = el('i');
  const box = el('div', { class: 'rank-row' }, [badgeIcon(2), el('div', { class: 'rank-col' }, [el('div', { class: 'rank-h' }, [lbl, el('span', {}, `+${rank.gained} XP`)]), el('div', { class: 'xp-bar' }, [fill])])]);
  const steps = []; // [rank, fromFrac, toFrac]
  let r = rank.before.rank, from = rank.before.xp / rank.before.need;
  for (let i = 0; i < rank.rankUps.length; i++) { steps.push([r, from, 1]); r++; from = 0; }
  steps.push([r, from, rank.after.xp / rank.after.need]);
  fill.style.width = (steps[0][1] * 100) + '%';
  let i = 0;
  const run = () => {
    if (!box.isConnected && i > 0) return;
    const [rk, a, b] = steps[i];
    lbl.textContent = `SHERIFF RANK ${rk}`;
    fill.style.transition = 'none'; fill.style.width = a * 100 + '%';
    requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.transition = 'width .7s steps(14)'; fill.style.width = b * 100 + '%'; }));
    if (++i < steps.length) setTimeout(() => { sfx('levelup'); run(); }, 800);
  };
  setTimeout(run, 500);
  return box;
}

export function openResults(sum, totals, { onAgain, onMenu }) {
  document.getElementById('results')?.remove();
  const win = sum.outcome === 'win';
  const title = win ? (sum.isBossStop ? 'BOSS DOWN!' : 'BOUNTY COMPLETE!') : sum.outcome === 'quit' ? 'RUN ABANDONED' : 'GUNNED DOWN';
  const near = (sum.near || []).slice();
  if (win && sum.bossName) near.push(`${sum.bossName} IS BEHIND BARS`);
  if (win && sum.unlocked) near.push(`STOP ${sum.unlocked} UNLOCKED`);
  if (win && sum.replay) near.push('REPLAY · LOOT ONLY');
  if (totals.newBestKills) near.push(`NEW RECORD: ${sum.kills} KILLS!`);
  if (totals.fastestBoss) near.push('FASTEST BOSS KILL!');
  const bank = totals.bank || { overflow: [], overflowGold: 0, newUniques: [] };
  for (const u of bank.newUniques || []) near.push(`NEW UNIQUE: ${UNIQUE_BY_ID[u].name}!`);
  const rank = totals.rank;
  if (rank) for (const ru of rank.rankUps) near.push(`SHERIFF RANK ${ru.rank}! +$${ru.gold} +${ru.nuggets} NUGGETS`);
  const reveal = lootReveal(sum.loot || []);
  const mm = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const goldEl = el('div', { class: 'big', id: 'res-gold' }, '$0');
  const node = el('div', { class: 'overlay', id: 'results' }, [
    el('div', { class: 'px-panel results-panel' }, [
      el('div', { class: 'px-title' }, title),
      el('div', { class: 'res-grid' }, [
        el('div', { class: 'res-stats' }, [el('div', { class: 'kv' }, [
          el('span', {}, 'Stop'), el('b', {}, `${sum.stop || sum.bounty} · ${sum.areaName || ''}`),
          el('span', {}, 'Stage reached'), el('b', { id: 'res-stage' }, `${sum.stage}/${sum.stages || 4}`),
          el('span', {}, 'Kills'), el('b', {}, String(sum.kills)),
          el('span', {}, 'Time'), el('b', {}, mm(sum.time)),
          el('span', {}, 'Level · perks'), el('b', {}, `${sum.level} · ${sum.perks}`),
          el('span', {}, 'Elites'), el('b', {}, String(sum.elites)),
        ]), el('div', { class: 'nearmiss', id: 'res-near' }, near.map((n) => el('div', {}, n)))]),
        el('div', { class: 'res-gold' }, [
          el('div', {}, `Gold found: ${sum.gold}`),
          goldEl,
          el('div', { class: 'muted' }, win ? (sum.reward ? `Banked 100% + $${sum.reward} bounty` : 'Banked 100%') : 'Banked 50% (death keeps half)'),
          el('div', { class: 'muted', style: { marginTop: '4px' } }, `Total gold: $${totals.gold}`),
          sum.nuggets ? el('div', { class: 'res-nug', id: 'res-nuggets' }, [nuggetIcon(2), ` +${sum.nuggets} nuggets` + (sum.bossNuggets ? ' (boss)' : '')]) : null,
          rank ? rankBar(rank) : null,
          resultsLive(totals.save, totals.live),
        ]),
      ]),
      el('div', { class: 'res-loot' }, [
        el('div', { class: 'res-loot-h' }, [el('span', {}, `LOOT · ${(sum.loot || []).length} ITEM${(sum.loot || []).length === 1 ? '' : 'S'}`),
          bank.overflow && bank.overflow.length ? el('span', { class: 'muted', id: 'res-overflow' }, `BAG FULL: ${bank.overflow.length} scrapped for $${bank.overflowGold}`) : null]),
        el('div', { class: 'res-loot-row' }, [reveal.node, resultsQuests(totals.live)]),
      ]),
      el('div', { class: 'res-btns' }, [
        el('button', { class: 'px-btn', id: 'res-menu', onClick: () => { sfx('click'); reveal.skip(); node.remove(); onMenu(); } }, win ? 'TOWN' : 'MAP'),
        el('button', { class: 'px-btn primary big', id: 'res-again', onClick: () => { sfx('click'); reveal.skip(); node.remove(); onAgain(); } }, win ? (sum.unlocked ? 'NEXT STOP' : 'MAP') : 'RIDE AGAIN'),
      ]),
    ]),
  ]);
  document.body.appendChild(node);
  node.addEventListener('pointerdown', (e) => { if (!e.target.closest('button')) reveal.skip(); }); // tap to show all loot
  const target = sum.goldBanked, t0 = performance.now();
  const tick = (now) => {
    const k = Math.min(1, (now - t0) / 900);
    goldEl.textContent = '$' + Math.round(target * k);
    if (k < 1) { if (Math.random() < 0.5) sfx('coin'); requestAnimationFrame(tick); }
  };
  requestAnimationFrame(tick);
  return node;
}
