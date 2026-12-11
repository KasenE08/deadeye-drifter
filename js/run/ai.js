// Enemy behaviours and boss scripts. Every attack is telegraphed.
import { PLAYER, BOSSES, bossHpMult, BOSS_FIRST_RUN } from '../data/enemies.js';
import { sfx } from '../engine/audio.js';

const onScreen = (s, e, m = 4) => { const x = e.x - s.cam.x, y = e.y - s.cam.y; return x > m && x < s.w - m && y > m && y < s.h - m + 10; };

function separate(s, e, i, out) {
  const E = s.enemies;
  for (let j = i - 1; j >= Math.max(0, i - 8); j--) {
    const o = E.items[j];
    if (o.ai === 'flyer' || o.boss) continue;
    const sx = e.x - o.x, sy = e.y - o.y, sd = sx * sx + sy * sy;
    if (sd < 144 && sd > 0.01) { const f = (144 - sd) / 144 * 40; const l = Math.sqrt(sd); out.x += sx / l * f; out.y += sy / l * f; }
  }
}
const mv = { x: 0, y: 0 };

function contact(s, e, dist, dmg) {
  const p = s.p;
  if (s.phase === 'play' && dist < e.rad + PLAYER.radius && p.inv <= 0 && p.rollT <= 0) s.hurtPlayer(dmg, e.x, e.y);
}

export function updateEnemy(s, e, dt, alive, i) {
  const p = s.p, d = e.def;
  const dx = p.x - e.x, dy = p.y - e.y, dist = Math.hypot(dx, dy) || 1;
  const fleeing = s.phase === 'clear';
  mv.x = 0; mv.y = 0;
  let spd = e.speed * (alive ? 1 : 0.3);

  switch (e.ai) {
    case 'chase': {
      const L = d.lunge;
      if (L && e.st === 'crouch') { // telegraph: flashes, locked on where you were
        e.wt -= dt; e.ph += dt * 2;
        if (e.wt <= 0) { e.st = 'leap'; e.wt = L.dur; sfx('lunge'); }
        break;
      }
      if (L && e.st === 'leap') {
        mv.x = e.tx * L.speed * (e.elite ? 1.1 : 1); mv.y = e.ty * L.speed * (e.elite ? 1.1 : 1);
        e.wt -= dt; if (s.r() < dt * 40) s.part(e.x, e.y, -mv.x * 0.1, -8, 0.3, s.col.dust, 1);
        if (e.wt <= 0) { e.st = 'winded'; e.wt = L.recover; }
        break;
      }
      const Sp = d.spit;
      if (Sp && e.st === 'rear') { // telegraph: rears up and flashes, then spits at where you are now
        e.wt -= dt; e.face = dx > 0 ? 1 : -1;
        if (e.wt <= 0) {
          const k = e.dmg / d.dmg;
          s.lob('glob', e.x + e.face * 6, e.y - 10, p.x, p.y, Sp.flight, Sp.r, Math.round(Sp.dmg * k), 0, { puddle: { ...Sp.puddle, dmg: Math.max(1, Math.round(Sp.puddle.dmg * k)) } });
          sfx('spit'); e.st = ''; e.cd = Sp.every[0] + s.r() * (Sp.every[1] - Sp.every[0]);
        }
        break;
      }
      if (Sp && !e.st) {
        e.cd -= dt;
        if (e.cd <= 0 && alive && s.phase === 'play' && dist > Sp.range[0] && dist < Sp.range[1] && onScreen(s, e, 10)) { e.st = 'rear'; e.wt = Sp.windup * (s.o.firstRun ? 1.4 : 1); }
      }
      if (L && e.st === 'winded') { e.wt -= dt; spd *= 0.35; if (e.wt <= 0) { e.st = ''; e.t = L.every[0] + s.r() * (L.every[1] - L.every[0]); } }
      else if (e.type === 'coyote') spd *= 0.85 + Math.sin(e.ph * 3 + i) * 0.25; // lope
      mv.x = dx / dist * spd; mv.y = dy / dist * spd;
      if (L && !e.st) {
        e.t -= dt;
        if (e.t <= 0 && alive && s.phase === 'play' && dist < L.range && dist > 12 && onScreen(s, e, 6)) {
          e.st = 'crouch'; e.wt = L.windup * (s.o.firstRun ? 1.4 : 1); e.tx = dx / dist; e.ty = dy / dist;
        }
      }
      break;
    }
    case 'gunner':
    case 'lobber': {
      if (e.st === 'roll') { // bandit ducks and rolls aside
        const R = d.roll; mv.x = e.tx * R.speed; mv.y = e.ty * R.speed; e.wt -= dt;
        if (s.r() < dt * 40) s.part(e.x, e.y, (s.r() - 0.5) * 20, -10, 0.35, s.col.dust, 2);
        if (e.wt <= 0) e.st = '';
        break;
      }
      if (e.st === 'flee') { // Dan after a panic drop
        mv.x = -dx / dist * spd * 1.7; mv.y = -dy / dist * spd * 1.7; e.wt -= dt; if (e.wt <= 0) e.st = '';
        break;
      }
      if (d.roll && e.st !== 'aim') e.cd -= dt;
      const Pn = d.panic;
      if (Pn && e.st !== 'aim') {
        e.cd -= dt;
        if (e.cd <= 0 && dist < Pn.range && alive && s.phase === 'play') {
          s.throwDynamite('e', e.x, e.y - 12, e.x, e.y + 2, 0.12, Pn.fuse - 0.12, d.blast, e.dmg);
          e.cd = Pn.cd; e.st = 'flee'; e.wt = Pn.run;
          break;
        }
      }
      if (e.st === 'aim') {
        e.wt -= dt;
        e.face = dx > 0 ? 1 : -1;
        if (e.wt <= 0) {
          e.st = ''; e.t = (e.ai === 'gunner' ? d.fireEvery : d.throwEvery) * (0.85 + s.r() * 0.3);
          if (e.ai === 'gunner') {
            const sx = e.x + e.face * 10, sy = e.y - 12;
            const a = Math.atan2(p.y - 9 - sy, p.x - sx);
            const F = d.fan, n = e.fan ? (e.elite ? F.nElite : F.n) : e.elite ? 3 : 1, spr = e.fan ? F.spread : 0.2;
            for (let k = 0; k < n; k++) s.shoot(sx, sy, a + (k - (n - 1) / 2) * spr, d.bulletSpeed * (e.elite ? 1.15 : 1), e.dmg);
            sfx('eshot');
            for (let k = 0; k < 4; k++) s.part(sx, sy, Math.cos(a) * 40 + (s.r() - 0.5) * 30, Math.sin(a) * 40 + (s.r() - 0.5) * 30, 0.2, s.col.fire, 1);
          } else {
            const n = e.elite ? 3 : 1;
            for (let k = 0; k < n; k++) {
              const ox = n > 1 ? (k - 1) * 26 : 0, oy = n > 1 ? (s.r() - 0.5) * 16 : 0;
              const big = e.fan && (n === 1 || k === 1); // every 3rd throw: a big bundle (elites: the middle one)
              s.throwDynamite('e', e.x, e.y - 18, p.x + p.vx * 0.45 + ox, p.y + p.vy * 0.45 + oy, d.flight, d.fuse, Math.round(d.blast * (big ? d.big.r : 1)), e.dmg, big ? 'dynbig' : 'dyn');
            }
          }
        }
        break;
      }
      const [near, far] = d.keep;
      if (dist > far) { mv.x = dx / dist * spd; mv.y = dy / dist * spd; }
      else if (dist < near) { mv.x = -dx / dist * spd; mv.y = -dy / dist * spd; }
      else { mv.x = -dy / dist * spd * 0.55 * e.side; mv.y = dx / dist * spd * 0.55 * e.side; if (s.r() < dt * 0.4) e.side = -e.side; }
      e.t -= dt;
      if (e.t <= 0 && alive && s.phase === 'play' && dist < 180 && onScreen(s, e, 10)) {
        e.st = 'aim'; e.k++;
        const sp = d.fan || d.big; e.fan = !!sp && e.k % sp.every === 0; // the special 3rd shot / throw
        e.wt = e.fan && d.fan ? d.fan.windup : d.windup;
        if (e.fan && d.fan) sfx('cock');
      }
      break;
    }
    case 'flyer': {
      if (e.st === 'wind') {
        e.wt -= dt; e.ph += dt * 1.5; // flap harder
        if (e.wt <= 0) { e.st = 'dive'; e.n = 0.9; }
      } else if (e.st === 'dive') {
        const tx = e.tx - e.x, ty = e.ty - e.y, td = Math.hypot(tx, ty) || 1;
        mv.x = tx / td * d.diveSpeed; mv.y = ty / td * d.diveSpeed;
        e.alt = Math.max(2, e.alt - dt * 70);
        e.n -= dt;
        if (td < 6 || e.n <= 0) { e.st = 'climb'; e.n = 0.6; }
        if (e.alt < 9) contact(s, e, dist, e.dmg);
      } else if (e.st === 'climb') {
        e.alt = Math.min(d.alt, e.alt + dt * 40);
        mv.x = -dx / dist * spd * 0.6; mv.y = -dy / dist * spd * 0.6;
        e.n -= dt;
        if (e.n <= 0) { e.st = ''; e.t = d.diveEvery * (0.8 + s.r() * 0.4); }
      } else {
        e.ang += dt * 0.9 * e.side;
        const ox = p.x + Math.cos(e.ang) * d.orbit - e.x, oy = p.y + Math.sin(e.ang) * d.orbit * 0.7 - e.y, od = Math.hypot(ox, oy) || 1;
        mv.x = ox / od * spd; mv.y = oy / od * spd;
        e.alt += (d.alt - e.alt) * Math.min(1, dt * 3);
        e.t -= dt;
        const Bo = d.bone;
        if (Bo) {
          e.cd -= dt;
          if (e.cd <= 0 && e.t > 1 && alive && s.phase === 'play' && onScreen(s, e, 10)) { // growing shadow, then a bone lands
            e.cd = Bo.every[0] + s.r() * (Bo.every[1] - Bo.every[0]);
            s.lob('bone', p.x, p.y - 80, p.x, p.y, Bo.fall * (s.o.firstRun ? 1.3 : 1), Bo.r, Math.round(Bo.dmg * e.dmg / d.dmg));
          }
        }
        if (e.t <= 0 && alive && s.phase === 'play' && onScreen(s, e, 10)) {
          e.st = 'wind'; e.wt = d.windup; e.tx = p.x; e.ty = p.y;
          s.mark(e.tx, e.ty, d.windup + 0.6, 7, 'x');
          sfx('screech');
        }
      }
      if (fleeing) { mv.x = -dx / dist * 120; mv.y = -dy / dist * 120; }
      e.x += (mv.x + e.kx) * dt; e.y += (mv.y + e.ky) * dt;
      const kd = Math.exp(-10 * dt); e.kx *= kd; e.ky *= kd;
      if (Math.abs(mv.x) > 2) e.face = mv.x > 0 ? 1 : -1;
      e.x = Math.max(8, Math.min(s.W - 8, e.x)); e.y = Math.max(30, Math.min(s.H - 4, e.y));
      return;
    }
    case 'runner': {
      e.life -= dt;
      const ax = -dx / dist + Math.sin(e.ph * 1.3) * 0.6, ay = -dy / dist + Math.cos(e.ph * 1.1) * 0.6, al = Math.hypot(ax, ay) || 1;
      mv.x = ax / al * spd; mv.y = ay / al * spd;
      // slide along walls instead of sticking
      if (e.x < 30 && mv.x < 0) mv.x = 0; if (e.x > s.W - 30 && mv.x > 0) mv.x = 0;
      if (e.y < 40 && mv.y < 0) mv.y = 0; if (e.y > s.H - 20 && mv.y > 0) mv.y = 0;
      if (s.r() < dt * 8) s.part(e.x + (s.r() - 0.5) * 12, e.y - 6 - s.r() * 16, 0, -10, 0.5, s.col.gold, 1);
      if (e.life <= 0 && e.hp > 0) {
        e.hp = 0;
        for (let k = 0; k < 20; k++) s.part(e.x, e.y - 8, (s.r() - 0.5) * 80, (s.r() - 0.5) * 80, 0.5, s.col.dust, 2);
        s.banner = { text: 'IT GOT AWAY...', sub: '', t: 0, dur: 1.4, small: true };
        sfx('back');
        return;
      }
      break;
    }
  }

  if (fleeing) { mv.x = -dx / dist * spd * 2; mv.y = -dy / dist * spd * 2; }
  separate(s, e, i, mv);
  e.x += (mv.x + e.kx) * dt; e.y += (mv.y + e.ky) * dt;
  const kd = Math.exp(-10 * dt); e.kx *= kd; e.ky *= kd;
  if (Math.abs(mv.x) > 2 && e.st !== 'aim') e.face = mv.x > 0 ? 1 : -1;
  e.x = Math.max(8, Math.min(s.W - 8, e.x)); e.y = Math.max(16, Math.min(s.H - 4, e.y));
  if (alive && e.ai !== 'runner') contact(s, e, dist, e.ai === 'chase' ? e.dmg : Math.round(e.dmg * 0.6));
}

/* ------------------------------------------------------------------ */
/* Bosses                                                              */
/* ------------------------------------------------------------------ */
export function bossIntro(s, id) {
  const def = BOSSES[id];
  const e = s.enemies.spawn();
  const sc = s.scale;
  e.type = id; e.def = def; e.ai = 'boss'; e.boss = true; e.elite = false;
  e.hp = e.maxHp = Math.round(def.hp * sc.hp * bossHpMult(s.B) * (s.o.firstRun ? BOSS_FIRST_RUN : 1));
  e.dmg = Math.round(def.dmg * sc.dmg);
  e.speed = def.speed; e.stun = 0; e.ropedUntil = 0; e.alt = 0; e.flash = 0; e.kx = 0; e.ky = 0; e.ph = 0; e.face = 1; e.spawnT = 1;
  e.frames = s.esp[id].n; e.shootFrames = s.esp[id].s ? s.esp[id].s.n : null;
  e.rad = def.radius; e.hy = Math.round(e.frames[0].h * 0.45);
  e.t = 2.5; e.wt = 1.5; e.n = 0; e.ang = 0; e.side = 1; e.life = 0; e.tx = 0; e.ty = 0;
  e.qt = 4.5; e.ct = 3; e.gt = 1.5; e.posse = false; e.k = 0; e.cd = 0;
  if (id === 'ironhorse') { e.st = 'away'; e.x = -80; e.y = s.H / 2; e.n = 1.4; e.side = 1; e.face = -1; }
  else { e.st = 'enter'; e.x = s.W / 2; e.y = s.p.y - 120; }
  s.boss = e;
  s.bossId = id;
  s.banner = { text: def.name, sub: (sc.mostWanted ? 'MOST WANTED · ' : '') + def.title, t: 0, dur: 2.4, boss: true };
  sfx('roar');
}

export function updateBoss(s, e, dt, alive) {
  const p = s.p, def = e.def;
  const dx = p.x - e.x, dy = p.y - e.y, dist = Math.hypot(dx, dy) || 1;
  const rage = e.hp < e.maxHp * 0.5;
  const play = s.phase === 'play' && alive;
  const kd = Math.exp(-6 * dt); e.kx *= kd; e.ky *= kd;
  if (s.phase === 'clear') return;

  if (e.type === 'ironhorse') return ironHorse(s, e, dt, play, rage);

  if (e.st === 'enter') {
    e.y += 30 * dt; e.face = dx > 0 ? 1 : -1;
    if (e.y >= s.p.y - 85 || s.phase === 'play') e.st = 'move';
    return;
  }

  if (e.type === 'bart') {
    const R = def.ring, Bu = def.burst;
    if (e.st === 'move') {
      const want = 100, sgn = dist > want ? 1 : dist < want - 30 ? -1 : 0;
      const spd = e.speed * (rage ? 1.2 : 1);
      e.x += (dx / dist * spd * sgn - dy / dist * spd * 0.6 * e.side + e.kx) * dt;
      e.y += (dy / dist * spd * sgn + dx / dist * spd * 0.6 * e.side + e.ky) * dt;
      if (s.r() < dt * 0.5) e.side = -e.side;
      e.face = dx > 0 ? 1 : -1;
      if (play) { e.t -= dt; e.wt -= dt; e.qt -= dt; }
      if (rage && !e.posse && play) { // once: whistle in the posse
        e.posse = true; sfx('whistle');
        for (let k = 0; k < def.posse; k++) s.spawn('bandit', k / def.posse * 6.283 + s.r() * 0.6);
        s.banner = { text: 'BART CALLS HIS POSSE!', sub: '', t: 0, dur: 1.4, small: true };
      }
      if (e.qt <= 0 && e.t > 0.8) { // quickdraw: red line through where you stand, then one fast shot along it
        e.st = 'quick'; e.n = def.quick.windup * (s.o.firstRun ? 1.3 : 1); e.ang2 = Math.atan2(p.y - 9 - (e.y - 18), p.x - (e.x + e.face * 14)); sfx('cock');
      } else if (e.t <= 0) { e.st = 'ring'; e.n = R.windup; sfx('spin'); }
      else if (e.wt <= 0) { e.st = 'burst'; e.n = Bu.shots + (rage ? 2 : 0); e.tx = 0.25; }
    } else if (e.st === 'ring') {
      e.n -= dt;
      if (s.r() < dt * 30) { const a = s.r() * 6.28; s.part(e.x + Math.cos(a) * 18, e.y - e.hy + Math.sin(a) * 18, -Math.cos(a) * 40, -Math.sin(a) * 40, 0.3, s.col.warn, 1); }
      if (e.n <= 0) {
        const cnt = R.count + (rage ? 6 : 0), sp = R.speed * (rage ? 1.15 : 1) * (s.o.firstRun ? 0.9 : 1);
        e.ang += 0.37;
        for (let k = 0; k < cnt; k++) s.shoot(e.x, e.y - e.hy, e.ang + k / cnt * 6.283, sp, e.dmg, true);
        if (rage) e.life = 0.4; // second ring soon
        sfx('eshot'); s.shakeBy(1.5);
        e.st = 'move'; e.t = R.every * (rage ? 0.85 : 1);
      }
    } else if (e.st === 'quick') {
      e.n -= dt; e.face = Math.cos(e.ang2) > 0 ? 1 : -1;
      if (e.n <= 0) {
        const Q = def.quick;
        s.shoot(e.x + e.face * 14, e.y - 18, e.ang2, Q.speed, Math.round(e.dmg * Q.mult), true);
        sfx('eshot'); s.shakeBy(2);
        e.st = 'move'; e.qt = Q.every * (rage ? 0.8 : 1) * (0.9 + s.r() * 0.2);
      }
    } else if (e.st === 'burst') {
      e.tx -= dt; e.face = dx > 0 ? 1 : -1;
      if (e.tx <= 0) {
        e.tx = Bu.gap;
        const sx = e.x + e.face * 14, sy = e.y - 18;
        const a = Math.atan2(p.y - 9 - sy, p.x - sx) + (s.r() - 0.5) * 0.12;
        s.shoot(sx, sy, a, Bu.speed * (rage ? 1.15 : 1), e.dmg);
        sfx('eshot');
        e.n--;
        if (e.n <= 0) { e.st = 'move'; e.wt = Bu.every * (rage ? 0.8 : 1); }
      }
    }
    if (e.life > 0) {
      e.life -= dt;
      if (e.life <= 0) { const cnt = R.count + 6; for (let k = 0; k < cnt; k++) s.shoot(e.x, e.y - e.hy, e.ang + (k + 0.5) / cnt * 6.283, R.speed, e.dmg, true); sfx('eshot'); }
    }
  } else if (e.type === 'undertaker') {
    const Su = def.summon, Sl = def.slam;
    if (e.st === 'move') {
      const spd = e.speed * (rage ? 1.3 : 1);
      e.x += (dx / dist * spd + e.kx) * dt; e.y += (dy / dist * spd + e.ky) * dt;
      e.face = dx > 0 ? 1 : -1;
      if (play) { e.t -= dt; e.wt -= dt; e.ct -= dt; if (rage) e.gt -= dt; }
      const Co = def.coffin, G = def.graveyard;
      if (play && e.ct <= 0 && dist > Sl.range + 24) { // coffin toss: smashes into bone shards
        e.ct = Co.every * (0.9 + s.r() * 0.2);
        s.lob('coffin', e.x, e.y - 24, p.x, p.y, Co.flight, Co.r, e.dmg, 0, { shards: Co.shards, speed: Co.shardSpeed, shardDmg: Math.round(e.dmg * 0.8) });
      }
      if (play && rage && e.gt <= 0) { // graveyard: hands burst up under you and in a ring around you
        e.gt = G.every;
        for (let k = 0; k < G.n; k++) {
          const a = k / (G.n - 1) * 6.283 + s.r() * 0.3, r = k === 0 ? 0 : G.ring;
          const x = Math.max(16, Math.min(s.W - 16, p.x + Math.cos(a) * r)), y = Math.max(30, Math.min(s.H - 8, p.y + Math.sin(a) * r * 0.7));
          s.mark(x, y, G.warn, 8, 'grave');
          s.lob('hand', x, y, x, y, 0, G.r, Math.round(e.dmg * G.mult), G.warn);
        }
        sfx('summon');
      }
      if (e.wt <= 0 && dist < Sl.range) { e.st = 'slam'; e.n = Sl.windup; s.mark(e.x, e.y, Sl.windup, Sl.radius, 'ring'); sfx('spin'); }
      else if (e.t <= 0) {
        e.st = 'cast'; e.n = Su.windup;
        const cnt = Su.count + (rage ? 2 : 0);
        e.spots = e.spots || [];
        e.spots.length = 0;
        for (let k = 0; k < cnt; k++) {
          const a = k / cnt * 6.283 + s.r() * 0.5, r = 60 + s.r() * 25;
          const x = Math.max(20, Math.min(s.W - 20, p.x + Math.cos(a) * r)), y = Math.max(30, Math.min(s.H - 10, p.y + Math.sin(a) * r * 0.75));
          e.spots.push(x, y);
          s.mark(x, y, Su.windup + 0.2, 8, 'grave');
        }
        sfx('summon');
      }
    } else if (e.st === 'cast') {
      e.n -= dt;
      if (s.r() < dt * 25) s.part(e.x + (s.r() - 0.5) * 20, e.y - 30, 0, -20, 0.5, s.col.purple, 1);
      if (e.n <= 0) {
        const types = s.B >= 4 ? ['coyote', 'snake', 'bandit'] : s.B >= 2 ? ['coyote', 'snake'] : ['coyote', 'coyote', 'snake'];
        const cap = (Su.cap || 5) + (rage ? 3 : 0);
        for (let k = 0; k < e.spots.length; k += 2) {
          if (s.enemies.n > cap) break;
          const a = s.spawn(types[(k / 2) % types.length], 0, { x: e.spots[k], y: e.spots[k + 1] });
          if (a) for (let q = 0; q < 8; q++) s.part(e.spots[k], e.spots[k + 1], (s.r() - 0.5) * 50, -s.r() * 50, 0.5, s.col.dustDk, 2);
        }
        e.st = 'move'; e.t = Su.every * (rage ? 0.7 : 1);
      }
    } else if (e.st === 'slam') {
      e.n -= dt;
      if (e.n <= 0) {
        s.shakeBy(4); sfx('slam');
        for (let k = 0; k < 30; k++) { const a = k / 30 * 6.28; s.part(e.x + Math.cos(a) * 10, e.y, Math.cos(a) * 120, Math.sin(a) * 80, 0.45, s.col.dustDk, 2); }
        if (Math.hypot(p.x - e.x, p.y - e.y) < Sl.radius && p.inv <= 0 && p.rollT <= 0 && alive) s.hurtPlayer(Math.round(e.dmg * 1.4), e.x, e.y);
        e.st = 'move'; e.wt = Sl.every;
      }
    }
  }
  e.x = Math.max(16, Math.min(s.W - 16, e.x)); e.y = Math.max(40, Math.min(s.H - 6, e.y));
  if (alive && s.phase === 'play' && dist < e.rad + PLAYER.radius && p.inv <= 0 && p.rollT <= 0) s.hurtPlayer(Math.round(def.contact * s.scale.dmg), e.x, e.y);
}

function ironHorse(s, e, dt, play, rage) {
  // Ping-pongs across the arena: whistle + lane telegraph, charge (dropping
  // dynamite), then a steaming rest at the far side where it's open to fire.
  const def = e.def, C = def.charge, T = def.trail, p = s.p;
  const edgeL = 36, edgeR = s.W - 36; // half the 64px engine + a little
  if (e.st === 'away') { // only at the very start: roll in from off-screen
    e.n -= dt;
    if (e.n <= 0 && (play || s.phase === 'intro')) startWarn(s, e, rage, -1);
  } else if (e.st === 'rest') {
    e.n -= dt;
    if (s.r() < dt * 6) s.part(e.x + e.face * 18 + (s.r() - 0.5) * 8, e.y - 36, (s.r() - 0.5) * 10, -18, 1, s.col.smoke, 2);
    if (play && s.r() < dt * 0.35 && s.enemies.n < 5) s.spawn('coyote', s.r() * 6.28);
    const Co = def.coal; e.cd -= dt;
    if (play && e.k > 0 && e.cd <= 0) { // coal volley from the smokestack
      e.k--; e.cd = Co.gap;
      s.lob('coal', e.x + e.face * 18, e.y - 38, p.x + (s.r() - 0.5) * 14, p.y + (s.r() - 0.5) * 10, Co.flight, Co.r, Math.round(Co.dmg * s.scale.dmg), 0, { fire: { ...Co.fire, dmg: Math.max(1, Math.round(Co.fire.dmg * s.scale.dmg)) } });
    }
    if (e.n <= 0 && play) startWarn(s, e, rage, e.x < s.W / 2 ? 1 : -1);
  } else if (e.st === 'warn') {
    e.wt -= dt;
    e.y += Math.max(-60 * dt, Math.min(60 * dt, e.ty - e.y)); // line up with the lane
    if (s.r() < dt * 20) s.part(e.x + e.side * 18, e.y - 36, (s.r() - 0.5) * 12, -24, 0.8, s.col.smoke, 2);
    if (e.wt <= 0) { e.st = 'charge'; e.tx = 0; e.y = e.ty; s.shakeBy(2); }
  } else if (e.st === 'charge') {
    const sp = C.speed * (rage ? 1.15 : 1);
    e.x += e.side * sp * dt;
    e.tx += sp * dt;
    e.ph += dt * 3;
    if (s.r() < dt * 30) s.part(e.x + e.side * 14, e.y - 36, -e.side * 30, -30, 0.7, s.col.smoke, 2);
    if (e.tx >= T.gap) { e.tx -= T.gap; s.throwDynamite('e', e.x - e.side * 30, e.y - 4, e.x - e.side * 30, e.y + (s.r() - 0.5) * 14, 0.05, T.fuse, T.blast, Math.round(T.dmg * s.scale.dmg)); }
    if (Math.abs(p.x - e.x) < 32 && Math.abs(p.y - e.y + 3) < 13 && p.inv <= 0 && p.rollT <= 0 && s.phase === 'play') { s.hurtPlayer(e.dmg, e.x, e.y); p.vy += (p.y < e.y ? -1 : 1) * 200; }
    if ((e.side > 0 && e.x >= edgeR) || (e.side < 0 && e.x <= edgeL)) {
      e.x = e.side > 0 ? edgeR : edgeL;
      s.shakeBy(2.5); sfx('slam');
      for (let k = 0; k < 14; k++) s.part(e.x + e.side * 30, e.y, (s.r() - 0.5) * 60, -s.r() * 50, 0.6, s.col.dustDk, 2);
      if (rage && e.life < 2) { e.life++; startWarn(s, e, rage, -e.side, 0.55); } // enraged: triple charge
      else { e.life = 0; e.st = 'rest'; e.n = C.rest * (rage ? 0.75 : 1); e.k = def.coal.n; e.cd = def.coal.first; }
    }
  }
}
function startWarn(s, e, rage, side, k = 1) {
  const C = e.def.charge;
  e.side = side; e.face = side;
  if (e.st === 'away') { e.x = side > 0 ? 36 : s.W - 36; e.y = s.p.y; }
  e.ty = Math.max(50, Math.min(s.H - 20, s.p.y + (s.r() - 0.5) * 16));
  e.st = 'warn'; e.wt = C.windup * (rage ? 0.8 : 1) * k; e.tx = 0;
  sfx('whistle');
}
