// LiveOps on the save: login calendar, daily streak + freezes, daily/weekly
// quests, weekly event track, Trail Pass, shop (gift, rotating offer), achievements,
// claimable counts. Pure functions on the save object (main.js persists).
// All "days" are local calendar days (midnight rollover); big gaps and clocks set
// backwards never crash or hand out duplicate rewards.
import * as L from '../data/liveops.js';
import { levelScale, FOES } from '../data/foes.js';
import { makeItem } from '../data/loot.js';
import { bankRun } from './gear.js';

const { dayNum, weekNum } = L;

/** Small seeded RNG (mulberry32) so a day's quests / a slot's offer are stable. */
export function seeded(seed) {
  let a = (seed * 2654435761) >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function defaultLive() {
  return {
    login: { idx: 0, last: null },
    streak: { n: 0, last: null, freezes: 0, ms: 0 },
    quests: { day: null, daily: [], bonus: false, week: null, weekly: null },
    event: { week: null, pts: 0, claimed: [] },
    pass: { season: null, xp: 0, premium: false, free: [], prem: [] },
    shop: { giftAt: 0, slot: null, offer: null, seen: false, bought: false, missed: 0 },
    ach: { claimed: {} },
  };
}

const int = (v, lo = 0, hi = 1e15) => { v = Math.floor(Number(v)); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo; };
const dayOrNull = (v) => (Number.isFinite(Number(v)) && v !== null ? Math.floor(Number(v)) : null);

/** Repair/clamp everything (bad imports, hand edits, clocks). */
export function sanitizeLive(s, now = Date.now()) {
  const d = defaultLive(), today = dayNum(now);
  for (const k of Object.keys(d)) if (!s[k] || typeof s[k] !== 'object' || Array.isArray(s[k])) s[k] = d[k];
  const lg = s.login; lg.idx = int(lg.idx, 0, 6); lg.last = dayOrNull(lg.last); if (lg.last > today) lg.last = today;
  const st = s.streak; st.n = int(st.n); st.freezes = int(st.freezes, 0, L.FREEZE.max); st.ms = int(st.ms, 0, L.STREAK_MILESTONES.length);
  st.last = dayOrNull(st.last); if (st.last > today) st.last = today;
  const q = s.quests;
  if (!Array.isArray(q.daily) || q.daily.length > 3 || q.daily.some((x) => !x || typeof x !== 'object' || !questDef(x))) { q.daily = []; q.day = null; }
  if (q.weekly && (typeof q.weekly !== 'object' || !questDef(q.weekly))) { q.weekly = null; q.week = null; }
  for (const x of q.daily) { x.p = int(x.p); x.n = int(x.n, 1); x.claimed = !!x.claimed; }
  q.bonus = !!q.bonus;
  if (q.weekly && typeof q.weekly === 'object') { q.weekly.p = int(q.weekly.p); q.weekly.n = int(q.weekly.n, 1); q.weekly.claimed = !!q.weekly.claimed; } else { q.weekly = null; q.week = null; }
  const ev = s.event; ev.pts = int(ev.pts); if (!Array.isArray(ev.claimed)) ev.claimed = []; ev.claimed = ev.claimed.slice(0, L.EVENT_TRACK.length).map(Boolean);
  const ps = s.pass; ps.xp = int(ps.xp, 0, L.PASS.tiers * L.PASS.xpPer); ps.premium = ps.premium === true;
  for (const k of ['free', 'prem']) ps[k] = Array.isArray(ps[k]) ? [...new Set(ps[k].map((t) => int(t, 1, L.PASS.tiers)))] : [];
  const sh = s.shop; sh.giftAt = int(sh.giftAt); if (sh.giftAt > now) sh.giftAt = now - L.SHOP.giftMs; // clock went back: gift ready
  sh.missed = int(sh.missed, 0, L.SHOP.missedMax); sh.seen = !!sh.seen; sh.bought = !!sh.bought;
  if (!s.ach.claimed || typeof s.ach.claimed !== 'object') s.ach.claimed = {};
  if (s.settings && typeof s.settings.badge !== 'boolean') s.settings.badge = false;
  s.records.bestRarity = int(s.records.bestRarity, 0, 5);
  s.records.longestStreak = Math.max(int(s.records.longestStreak), st.n);
  return s;
}

/* ---------------- rewards ---------------- */
export const goldScale = (s) => levelScale(s.progress.bounty).gold;
/** Hand out a reward {gold, nuggets, item (rarity), items (count), freeze, pxp}. Gold scales with Bounty Level. */
export function grant(s, rw, now = Date.now(), r = Math.random) {
  const out = { gold: 0, nuggets: 0, items: [], freeze: 0, pxp: 0, overflowGold: 0 };
  if (!rw) return out;
  if (rw.gold) { out.gold = Math.round(rw.gold * goldScale(s)); s.currency.gold += out.gold; s.records.totalGold += out.gold; }
  if (rw.nuggets) { out.nuggets = rw.nuggets; s.currency.nuggets += rw.nuggets; }
  if (rw.freeze) { out.freeze = Math.min(rw.freeze, L.FREEZE.max - s.streak.freezes); s.streak.freezes += out.freeze; }
  if (rw.item != null) {
    const items = [];
    for (let i = 0; i < (rw.items || 1); i++) items.push(makeItem(r, { rarity: rw.item, ilvl: s.progress.bounty }));
    const bank = bankRun(s, null, items, now);
    out.items = items; out.overflowGold = bank.overflowGold || 0;
  }
  if (rw.pxp) out.pxp = addPassXp(s, rw.pxp, now);
  return out;
}

/* ---------------- day rollover ---------------- */
/** Bring every timed system up to `now`. Returns notes for the UI (freezes used, streak lost, season ended). */
export function rollover(s, now = Date.now()) {
  const today = dayNum(now), notes = [];
  const st = settleStreak(s, today); if (st) notes.push(st);
  ensureQuests(s, today);
  ensureEvent(s, today);
  const ps = ensurePass(s, today, now); if (ps) notes.push(ps);
  ensureShop(s, now);
  return notes;
}

/* ---------------- login calendar ---------------- */
export function loginStatus(s, now = Date.now()) {
  const today = dayNum(now), lg = s.login;
  const claimedToday = lg.last === today;
  const missed = lg.last != null && today - lg.last > 1;
  const idx = claimedToday ? (lg.idx + 6) % 7 : missed ? 0 : lg.idx; // the day shown as "today"
  return { canClaim: !claimedToday, idx, missed, claimedToday };
}
export function claimLogin(s, now = Date.now(), r = Math.random) {
  const st = loginStatus(s, now);
  if (!st.canClaim) return { ok: false };
  const got = grant(s, L.LOGIN[st.idx], now, r);
  s.login.last = dayNum(now); s.login.idx = (st.idx + 1) % 7;
  return { ok: true, day: st.idx + 1, got };
}

/* ---------------- streak ---------------- */
/** Missed days: spend freezes, or lose the streak. */
export function settleStreak(s, today) {
  const st = s.streak;
  if (st.last == null || today - st.last <= 1) return null;
  const missed = today - st.last - 1;
  if (st.n > 0 && st.freezes >= missed) { st.freezes -= missed; st.last = today - 1; return { type: 'freeze', used: missed, n: st.n }; }
  const lost = st.n; st.n = 0; st.ms = 0; st.last = null;
  return lost > 0 ? { type: 'streakLost', n: lost } : null;
}
export const streakDoneToday = (s, now = Date.now()) => s.streak.last === dayNum(now);
/** A run finished today. Returns {n, extended, milestones: [{n, got}]}. */
export function streakRun(s, now = Date.now(), r = Math.random) {
  const today = dayNum(now), st = s.streak;
  settleStreak(s, today);
  if (st.last === today) return { n: st.n, extended: false, milestones: [] };
  st.n = st.last === today - 1 ? st.n + 1 : 1;
  st.last = today;
  s.records.longestStreak = Math.max(s.records.longestStreak, st.n);
  const milestones = [];
  while (st.ms < L.STREAK_MILESTONES.length && st.n >= L.STREAK_MILESTONES[st.ms].n) {
    const m = L.STREAK_MILESTONES[st.ms++];
    milestones.push({ n: m.n, got: grant(s, m, now, r) });
  }
  return { n: st.n, extended: true, milestones };
}
export function buyFreeze(s) {
  if (s.streak.freezes >= L.FREEZE.max) return { ok: false, why: 'full' };
  if (s.currency.nuggets < L.FREEZE.cost) return { ok: false, why: 'nuggets' };
  s.currency.nuggets -= L.FREEZE.cost; s.streak.freezes++;
  return { ok: true };
}

/* ---------------- quests ---------------- */
function rollQuest(pool, r, s) {
  const q = pool[Math.floor(r() * pool.length)];
  let n = q.n[Math.floor(r() * q.n.length)];
  if (q.gold) n = Math.round(n * goldScale(s) / 50) * 50;
  return { id: q.id, t: q.t, mode: q.mode || 'sum', n, p: 0, claimed: false };
}
export function ensureQuests(s, today) {
  const q = s.quests;
  if (q.day !== today) {
    const r = seeded(today * 31 + 7), ids = new Set();
    q.daily = [];
    let guard = 0;
    while (q.daily.length < 3 && guard++ < 100) {
      const x = rollQuest(L.DAILY_POOL, r, s);
      if (ids.has(x.id)) continue;
      ids.add(x.id); q.daily.push(x);
    }
    q.day = today; q.bonus = false;
  }
  const wk = weekNum(today);
  if (q.week !== wk || !q.weekly) { q.weekly = rollQuest(L.WEEKLY_POOL, seeded(wk * 97 + 3), s); q.week = wk; }
}
export const questsResetIn = (now = Date.now()) => L.dayStart(dayNum(now) + 1) - now;
export const questDef = (x) => L.DAILY_POOL.find((d) => d.id === x.id) || L.WEEKLY_POOL.find((d) => d.id === x.id);
export const questText = (x) => { const d = questDef(x); return d ? d.text(x.n) : x.id; };
const bump = (x, v) => { if (x.claimed || x.p >= x.n) return false; const before = x.p; x.p = Math.min(x.n, x.mode === 'max' ? Math.max(x.p, v) : x.p + v); return x.p !== before; };
/** Run stats the quests count, from a run summary. */
export function runStats(sum) {
  const rs = {
    kills: sum.kills || 0, stage: sum.stage || 0, wins: sum.outcome === 'win' ? 1 : 0, gold: sum.gold || 0,
    dashes: sum.dashes || 0, levelUps: sum.levelUps || 0, elites: sum.elites || 0, stagesCleared: sum.stagesCleared || 0,
    rares: (sum.loot || []).filter((it) => it.rarity >= 2).length, epics: (sum.loot || []).filter((it) => it.rarity >= 3).length,
  };
  for (const [k, v] of Object.entries(sum.killsBy || {})) { rs['k_' + k] = v; const t = FOES[k] && FOES[k].tier; if (t) rs['k_' + t] = (rs['k_' + t] || 0) + v; }
  return rs;
}
export function questsRun(s, rs) {
  const q = s.quests, moved = [];
  for (const x of [...q.daily, q.weekly]) if (x && bump(x, rs[x.t] || 0)) moved.push({ text: questText(x), p: x.p, n: x.n, done: x.p >= x.n });
  return moved;
}
export function claimQuest(s, i, now = Date.now(), r = Math.random) {
  const q = s.quests, x = i === 'weekly' ? q.weekly : q.daily[i];
  if (!x || x.claimed || x.p < x.n) return { ok: false };
  x.claimed = true;
  const got = grant(s, i === 'weekly' ? L.WEEKLY_REWARD : L.QUEST_REWARD, now, r);
  if (i !== 'weekly' && q.weekly && q.weekly.t === 'dailies') bump(q.weekly, 1);
  return { ok: true, got };
}
export const bonusReady = (s) => s.quests.daily.length === 3 && s.quests.daily.every((x) => x.claimed) && !s.quests.bonus;
export function claimBonus(s, now = Date.now(), r = Math.random) {
  if (!bonusReady(s)) return { ok: false };
  s.quests.bonus = true;
  return { ok: true, got: grant(s, L.QUEST_BONUS, now, r) };
}

/* ---------------- weekly event ---------------- */
export function ensureEvent(s, today) {
  const wk = weekNum(today);
  if (s.event.week !== wk) { s.event.week = wk; s.event.pts = 0; s.event.claimed = []; }
}
export const currentEvent = (now = Date.now()) => L.eventFor(dayNum(now));
export const eventEndsIn = (now = Date.now()) => L.dayStart(L.weekStartDay(weekNum(dayNum(now)) + 1)) - now;
export function eventMods(now = Date.now()) { return { ...currentEvent(now).mods, id: currentEvent(now).id }; }
export function eventRun(s, rs, now = Date.now()) {
  ensureEvent(s, dayNum(now));
  const before = s.event.pts, gain = L.runEventPts(rs);
  s.event.pts += gain;
  return { before, after: s.event.pts, gain };
}
export function claimEvent(s, i, now = Date.now(), r = Math.random) {
  const m = L.EVENT_TRACK[i];
  if (!m || s.event.claimed[i] || s.event.pts < m.pts) return { ok: false };
  s.event.claimed[i] = true;
  return { ok: true, got: grant(s, m, now, r) };
}

/* ---------------- Trail Pass ---------------- */
export const passTier = (s) => Math.min(L.PASS.tiers, Math.floor(s.pass.xp / L.PASS.xpPer));
export const seasonEndsIn = (now = Date.now()) => L.dayStart(L.seasonStartDay(L.seasonOf(dayNum(now)) + 1)) - now;
export function addPassXp(s, xp, now = Date.now()) {
  ensurePass(s, dayNum(now), now);
  const mult = currentEvent(now).mods.passXp || 1;
  const gain = Math.round(xp * mult), cap = L.PASS.tiers * L.PASS.xpPer;
  const before = s.pass.xp;
  s.pass.xp = Math.min(cap, s.pass.xp + gain);
  return s.pass.xp - before;
}
/** A new season: rewards already reached but not claimed are handed out, then the pass resets. */
export function ensurePass(s, today, now = Date.now()) {
  const season = L.seasonOf(today), ps = s.pass;
  if (ps.season === season) return null;
  let note = null;
  if (ps.season != null && ps.season < season) {
    const got = claimAllPass(s, now);
    note = { type: 'seasonEnd', season: ps.season, got };
  }
  s.pass = { season, xp: 0, premium: false, free: [], prem: [] };
  return note && (note.got.gold || note.got.nuggets || note.got.items.length) ? note : null;
}
export function passClaimable(s) {
  const t = passTier(s), out = [];
  for (let i = 1; i <= t; i++) {
    if (!s.pass.free.includes(i)) out.push({ tier: i, premium: false });
    if (s.pass.premium && !s.pass.prem.includes(i)) out.push({ tier: i, premium: true });
  }
  return out;
}
export function claimPass(s, tier, premium, now = Date.now(), r = Math.random) {
  const list = premium ? s.pass.prem : s.pass.free;
  if (tier < 1 || tier > passTier(s) || list.includes(tier) || (premium && !s.pass.premium)) return { ok: false };
  list.push(tier);
  return { ok: true, got: grant(s, L.passReward(tier, premium), now, r) };
}
export function claimAllPass(s, now = Date.now(), r = Math.random) {
  const sum = { gold: 0, nuggets: 0, items: [], freeze: 0, n: 0 };
  for (const c of passClaimable(s)) {
    const res = claimPass(s, c.tier, c.premium, now, r);
    if (!res.ok) continue;
    sum.n++; sum.gold += res.got.gold + res.got.overflowGold; sum.nuggets += res.got.nuggets; sum.items.push(...res.got.items); sum.freeze += res.got.freeze;
  }
  return sum;
}
export function buyPremium(s) {
  if (s.pass.premium) return { ok: false, why: 'owned' };
  if (s.currency.nuggets < L.PASS.premium) return { ok: false, why: 'nuggets' };
  s.currency.nuggets -= L.PASS.premium; s.pass.premium = true;
  return { ok: true };
}
export function skipTier(s) {
  if (passTier(s) >= L.PASS.tiers) return { ok: false, why: 'maxed' };
  if (s.currency.nuggets < L.PASS.skip) return { ok: false, why: 'nuggets' };
  s.currency.nuggets -= L.PASS.skip;
  s.pass.xp = (passTier(s) + 1) * L.PASS.xpPer;
  return { ok: true, tier: passTier(s) };
}

/* ---------------- shop ---------------- */
export const offerSlot = (now = Date.now()) => Math.floor(now / L.SHOP.offerMs);
function offerFor(slot) {
  const r = seeded(slot * 13 + 5), prev = seeded((slot - 1) * 13 + 5);
  let i = Math.floor(r() * L.OFFERS.length);
  if (i === Math.floor(prev() * L.OFFERS.length)) i = (i + 1) % L.OFFERS.length; // never the same twice in a row
  return L.OFFERS[i].id;
}
export function ensureShop(s, now = Date.now()) {
  const sh = s.shop, slot = offerSlot(now);
  if (sh.slot === slot) return;
  if (sh.slot != null && slot > sh.slot) {
    if (sh.bought) sh.missed = 0;
    else if (sh.seen) sh.missed = Math.min(L.SHOP.missedMax, sh.missed + 1);
  }
  sh.slot = slot; sh.offer = offerFor(slot); sh.seen = false; sh.bought = false;
}
export function offerInfo(s, now = Date.now()) {
  ensureShop(s, now);
  const o = L.OFFERS.find((x) => x.id === s.shop.offer) || L.OFFERS[0];
  const off = o.off + s.shop.missed * L.SHOP.missedStep;
  return { ...o, price: Math.max(1, Math.round(o.was * (1 - off))), offPct: Math.round(off * 100), extra: s.shop.missed * L.SHOP.missedStep, bought: s.shop.bought, endsIn: (s.shop.slot + 1) * L.SHOP.offerMs - now, seen: s.shop.seen };
}
export function seeOffer(s, now = Date.now()) { ensureShop(s, now); s.shop.seen = true; }
export function buyOffer(s, now = Date.now(), r = Math.random) {
  const o = offerInfo(s, now);
  if (o.bought) return { ok: false, why: 'bought' };
  if (s.currency.nuggets < o.price) return { ok: false, why: 'nuggets' };
  s.currency.nuggets -= o.price; s.shop.bought = true; s.shop.seen = true;
  return { ok: true, got: grant(s, o.reward, now, r), price: o.price };
}
export const giftIn = (s, now = Date.now()) => Math.max(0, s.shop.giftAt + L.SHOP.giftMs - now);
export function claimGift(s, now = Date.now(), r = Math.random) {
  if (giftIn(s, now) > 0) return { ok: false };
  s.shop.giftAt = now;
  const extra = r() < 0.2 ? 5 : 0;
  return { ok: true, got: grant(s, { ...L.SHOP.gift, nuggets: L.SHOP.gift.nuggets + extra }, now, r) };
}
export const exchangeGold = (s) => Math.round(L.SHOP.exchange.gold * goldScale(s));
export function exchange(s) {
  if (s.currency.nuggets < L.SHOP.exchange.nuggets) return { ok: false, why: 'nuggets' };
  const g = exchangeGold(s);
  s.currency.nuggets -= L.SHOP.exchange.nuggets; s.currency.gold += g;
  return { ok: true, gold: g };
}

/* ---------------- achievements ---------------- */
export function achList(s) {
  return L.ACHIEVEMENTS.map((a) => { const [cur, n] = a.p(s); return { ...a, cur: Math.min(cur, n), n, done: cur >= n, claimed: !!s.ach.claimed[a.id] }; });
}
export function claimAch(s, id, now = Date.now()) {
  const a = achList(s).find((x) => x.id === id);
  if (!a || !a.done || a.claimed) return { ok: false };
  s.ach.claimed[id] = now;
  return { ok: true, got: grant(s, { nuggets: a.nuggets }, now) };
}

/* ---------------- claimables (red dots + app badge) ---------------- */
export function claimables(s, now = Date.now()) {
  const q = s.quests;
  const login = loginStatus(s, now).canClaim ? 1 : 0;
  const quests = q.daily.filter((x) => !x.claimed && x.p >= x.n).length + (bonusReady(s) ? 1 : 0) + (q.weekly && !q.weekly.claimed && q.weekly.p >= q.weekly.n ? 1 : 0);
  const event = L.EVENT_TRACK.filter((m, i) => s.event.pts >= m.pts && !s.event.claimed[i]).length;
  const ach = achList(s).filter((a) => a.done && !a.claimed).length;
  const pass = passClaimable(s).length;
  const shop = (giftIn(s, now) === 0 ? 1 : 0) + (offerInfo(s, now).seen ? 0 : 1);
  const trail = login + quests + event + ach;
  return { login, quests, event, ach, pass, shop, trail, total: trail + pass + shop };
}

/* ---------------- one finished run ---------------- */
/** Everything LiveOps does when a run ends. Returns what to show on the results screen. */
export function onRunEnd(s, sum, now = Date.now(), r = Math.random) {
  rollover(s, now);
  const rs = runStats(sum);
  const streak = streakRun(s, now, r);
  const quests = questsRun(s, rs);
  const event = eventRun(s, rs, now);
  const tierBefore = passTier(s), xpBefore = s.pass.xp;
  const pxp = addPassXp(s, L.runPassXp(rs), now);
  return { streak, quests, event, pass: { gain: pxp, xpBefore, xp: s.pass.xp, tierBefore, tier: passTier(s) } };
}

