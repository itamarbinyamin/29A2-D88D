import test from 'node:test';
import assert from 'node:assert/strict';
import { Table, rack, R, HL, HW, POCKETS, MOUTHS, trace, aimAt, plan, predict, powerToSpeed, canPlace, nearestPlace, respot } from '../js/physics.js';
import { newGame, judge, legalTargets } from '../js/rules.js';
import { think } from '../js/ai.js';

const only = (...list) => { const t = new Table(); t.balls.forEach(b => b.on = false); for (const [id, x, y] of list) Object.assign(t.balls[id], { on: true, x, y }); return t; };
const energy = t => t.balls.reduce((s, b) => s + (b.on ? b.vx ** 2 + b.vy ** 2 + b.vz ** 2 + 2 * 9.81 * (b.z + 0.05) + 0.4 * R * R * (b.wx ** 2 + b.wy ** 2 + b.wz ** 2) : 0), 0);
const drain = g => { for (;;) { const r = g.next(); if (r.done) return r.value; } };

test('a rolling ball stops after v²/(2 mu g), plus the sliding start', () => {
  const t = only([0, -0.9, 0]); t.strike(1, 0, 0.5, 0, 0.4); t.run();
  assert.ok(Math.abs(t.balls[0].x + 0.9 - 0.25 / (2 * 0.010 * 9.81)) < 0.02, String(t.balls[0].x));
});

test('a centre-ball stun shot stops dead; draw comes back; follow goes on', () => {
  const shot = vert => { const t = only([0, 0, 0], [1, 0.12, 0]); t.strike(1, 0, 2, 0, vert); t.run(0.6); return t.balls[0].x; };
  const stun = shot(0), draw = shot(-0.45), follow = shot(0.4);
  assert.ok(draw < -0.05, `draw ${draw}`); assert.ok(follow > 0.2, `follow ${follow}`); assert.ok(Math.abs(stun - 0.08) < 0.06, `stun ${stun}`);
});

test('right english turns the rebound to the right', () => {
  const x = side => { const t = only([0, -0.5, 0]); t.strike(0, 1, 2, side, 0); while (t.balls[0].vy > 0) t.step(); t.run(0.4); return t.balls[0].x; };
  assert.ok(Math.abs(x(0) + 0.5) < 1e-9); assert.ok(x(0.5) > -0.45); assert.ok(Math.abs(x(0.5) + x(-0.5) + 1) < 1e-9);
});

test('energy never grows, balls never leave, nothing overlaps at rest', () => {
  for (let s = 1; s <= 40; s++) {
    const t = new Table(); rack(t, s); t.strike(1, (s - 20) * 0.0004, powerToSpeed(1), 0, 0);
    let e = energy(t), n = 0;
    while (t.moving && n++ < 40000) { t.step(); const f = energy(t); assert.ok(f <= e + 1e-6, `seed ${s} energy ${e} -> ${f}`); e = f; }
    assert.ok(!t.moving, 'comes to rest');
    for (const b of t.balls) if (b.on) {
      assert.ok(Number.isFinite(b.x) && Math.abs(b.x) < HL + 0.05 && Math.abs(b.y) < HW + 0.05, `seed ${s} ball ${b.id} at ${b.x},${b.y}`);
      for (const c of t.balls) if (c.on && c.id > b.id) assert.ok(Math.hypot(b.x - c.x, b.y - c.y) > 2 * R - 2e-4);
    }
  }
});

test('the break spreads the rack and sometimes pots', () => {
  let potted = 0, legal = 0;
  for (let s = 1; s <= 60; s++) {
    const t = new Table(); rack(t, s); const before = t.balls.map(b => b.id);
    t.strike(1, 0, powerToSpeed(0.97)); t.run();
    const j = judge(newGame(0), before, t.events, t.balls);
    if (j.potted.some(Boolean)) potted++; if (j.foul !== 'break') legal++;
  }
  assert.equal(legal, 60); assert.ok(potted > 15 && potted < 58, `pots on ${potted}/60 breaks`);
});

test('straight pots drop in all six pockets, slow and fast', () => {
  for (const v of [0.9, 3]) MOUTHS.forEach((m, p) => {
    const ox = m.x + m.nx * 0.3, oy = m.y + m.ny * 0.3, t = only([0, ox + m.nx * 0.2, oy + m.ny * 0.2], [3, ox, oy]);
    t.strike(-m.nx, -m.ny, v, 0, -0.1); t.run();
    assert.ok(!t.balls[3].on, `pocket ${p} at ${v}`); assert.equal(t.events.find(e => e.k === 'pot' && e.a === 3).p, p);
  });
});

test('a ball aimed at a pocket goes in, whatever the cut, speed or spin', () => {
  let shots = 0, miss = 0;
  for (let k = 0; k < 6; k++) for (const face of [-0.5, 0, 0.5]) for (const od of [0.25, 0.7]) for (const cut of [-0.9, -0.4, 0, 0.4, 0.9]) for (const [p, side, vert] of [[0.35, 0, 0], [0.6, 0.3, -0.2], [0.85, 0, 0.3]]) {
    const m = MOUTHS[k], c = Math.cos(face), s = Math.sin(face), bx = m.x + (m.nx * c - m.ny * s) * od, by = m.y + (m.nx * s + m.ny * c) * od, ox = (m.x - bx) / od, oy = (m.y - by) / od;
    const u = Math.cos(cut), w = Math.sin(cut), gx = bx - ox * 2 * R, gy = by - oy * 2 * R, cx = gx - (ox * u - oy * w) * 0.3, cy = gy - (ox * w + oy * u) * 0.3;
    if ([[bx, by], [cx, cy], [gx, gy]].some(([x, y]) => Math.abs(x) > HL - 0.03 || Math.abs(y) > HW - 0.03)) continue;
    const t = only([0, cx, cy], [1, bx, by]), d = aimAt(t.balls[0], t.balls[1], ox, oy, powerToSpeed(p), side, vert);
    t.strike(d.dx, d.dy, powerToSpeed(p), side, vert); t.run(6); shots++; if (t.balls[1].on) miss++;
  }
  assert.ok(shots > 250 && miss <= shots * 0.01, `${miss} of ${shots} missed`);
});

test('a ball that is over a hole never comes back out', () => {
  for (const k of [1, 2]) for (const v of [0.3, 2, 5, 8]) for (const off of [-0.04, -0.02, 0, 0.02, 0.04]) for (const an of [-0.5, 0, 0.5]) for (const roll of [0, 1]) {
    const m = MOUTHS[k], c = Math.cos(an), s = Math.sin(an), dx = -(m.nx * c - m.ny * s), dy = -(m.nx * s + m.ny * c), t = only([1, m.x - m.ny * off - dx * 0.2, m.y + m.nx * off - dy * 0.2]), b = t.balls[1];
    Object.assign(b, { vx: dx * v, vy: dy * v, wx: -dy * v / R * roll, wy: dx * v / R * roll, moving: true }); let over = false;
    while (t.moving && t.time < 2) { t.step(); if (Math.hypot(b.x - POCKETS[k].x, b.y - POCKETS[k].y) < 0.04) over = true; assert.ok(!(over && b.on && b.hole < 0), `pocket ${k} at ${v} m/s, ${off} off, ${an} rad`); }
  }
});

test('throw: slow half-ball hits leave the line of centres by a few degrees, fast ones less, side spin changes it', () => {
  const angle = (v, side) => { const t = only([0, -0.02, 0]), n = 30 / 57.29578; Object.assign(t.balls[1], { on: true, x: 2 * R * Math.cos(n), y: 2 * R * Math.sin(n) }); t.strike(1, 0, v, side, 0); while (!t.balls[1].moving) t.step(); return 30 - Math.atan2(t.balls[1].vy, t.balls[1].vx) * 57.29578; };
  assert.ok(angle(0.9, 0) > 3 && angle(0.9, 0) < 6.5, String(angle(0.9, 0))); assert.ok(angle(6, 0) < 0.6 * angle(0.9, 0), String(angle(6, 0))); assert.ok(angle(2, 0.4) < angle(2, 0) - 1);
});

test('cushions: a full-power shot runs four to six lengths, and leaves the rail slower and lower than it came', () => {
  const t = only([0, -0.7, 0.1]), b = t.balls[0]; let d = 0, x = b.x; t.strike(1, 0, powerToSpeed(1)); while (t.moving) { t.step(); d += Math.abs(b.x - x); x = b.x; assert.ok(b.z < 0.02); }
  assert.ok(d / (2 * HL) > 4 && d / (2 * HL) < 6, String(d / (2 * HL)));
});

test('a ball frozen to the rail rolls into the corner', () => {
  const t = only([0, -0.2, HW - 0.0275]); t.strike(1, 0, 1.6, 0, 0.4); t.run();
  assert.equal(t.balls[0].on, false);
});

test('the same shot is the same to the last bit after a JSON round trip', () => {
  const a = new Table(); rack(a, 77); const b = new Table(); b.load(JSON.parse(JSON.stringify(a.save())));
  const d = JSON.parse(JSON.stringify([Math.cos(0.013), Math.sin(0.013)]));
  a.strike(Math.cos(0.013), Math.sin(0.013), 7.7, 0.2, 0.1); b.strike(d[0], d[1], 7.7, 0.2, 0.1); a.run();
  while (b.advance(1 / 47)); // a different frame rate
  assert.deepEqual(a.save(), b.save());
});

test('the aim line meets the ball that the physics hits', () => {
  for (let s = 1; s < 30; s++) {
    const t = new Table(); rack(t, s); t.strike(1, 0, 6); t.run(); if (!t.balls[0].on) continue;
    const a = s * 0.7, dx = Math.cos(a), dy = Math.sin(a), h = trace(t, dx, dy);
    if (!h.ball) continue;
    t.strike(dx, dy, 3); t.run(3);
    const e = t.events.find(e => e.k === 'ball' && !(e.a && e.b));
    assert.equal(e.a || e.b, h.ball.id);
  }
});

test('placing: legal spots only', () => {
  const t = new Table(); rack(t, 5);
  assert.ok(!canPlace(t, t.balls[8].x, 0, false)); assert.ok(!canPlace(t, 0.2, 0, true)); assert.ok(!canPlace(t, 1.5, 0, false));
  for (const [x, y] of [[0.55, 0], [2, 2], [-3, 0]]) for (const k of [false, true]) assert.ok(canPlace(t, ...nearestPlace(t, x, y, k), k));
  t.balls[8].on = false; respot(t, 8); assert.ok(t.balls[8].on);
});

const ev = (...l) => l.map((e, i) => ({ t: i, ...e })), all = [...Array(16).keys()];
const hit = b => ({ k: 'ball', a: 0, b, v: 1 }), pot = a => ({ k: 'pot', a, p: 0 }), rail = a => ({ k: 'rail', a, v: 1 });
const G = (o = {}) => ({ ...newGame(0), broke: true, hand: null, ...o });

test('rules', () => {
  let r = judge(G(), all, ev(hit(3), pot(3))); assert.deepEqual(r.game.groups, ['solid', 'stripe']); assert.equal(r.game.turn, 0); assert.equal(r.foul, null);
  r = judge(G(), all, ev(hit(3), rail(3))); assert.equal(r.game.turn, 1); assert.equal(r.game.hand, null);
  r = judge(G(), all, ev(hit(3))); assert.equal(r.foul, 'norail'); assert.equal(r.game.hand, 'any');
  r = judge(G(), all, ev(hit(8), rail(8))); assert.equal(r.foul, 'wrong');
  r = judge(G(), all, ev(hit(3), pot(3), pot(0))); assert.equal(r.foul, 'scratch'); assert.deepEqual(r.game.groups, [null, null]); assert.equal(r.game.turn, 1);
  r = judge(G(), all, ev(rail(0))); assert.equal(r.foul, 'nohit');
  const mine = G({ groups: ['solid', 'stripe'] });
  r = judge(mine, all, ev(hit(9), pot(9))); assert.equal(r.foul, 'wrong');
  r = judge(mine, all, ev(hit(2), pot(9))); assert.equal(r.foul, null); assert.equal(r.game.turn, 1);
  r = judge(mine, all, ev(hit(2), pot(8))); assert.equal(r.game.winner, 1);
  r = judge(mine, [0, 2, 8, 9], ev(hit(2), pot(2), pot(8))); assert.equal(r.game.winner, 1, 'the last ball and the 8 in one shot loses');
  r = judge(mine, [0, 8, 9], ev(hit(8), pot(8))); assert.equal(r.game.winner, 0);
  r = judge(mine, [0, 8, 9], ev(hit(8), pot(8), pot(0))); assert.equal(r.game.winner, 1);
  r = judge(newGame(0), all, ev(hit(3), pot(8))); assert.equal(r.respot8, true); assert.equal(r.game.winner, null);
  r = judge(newGame(0), all, ev(hit(3), pot(0))); assert.equal(r.game.hand, 'kitchen');
});

test('computer players finish whole games', () => {
  let shots = 0, wins = 0, fouls = 0, ms = 0; const N = 6;
  for (let s = 1; s <= N; s++) {
    const t = new Table(); rack(t, s); let g = newGame(s % 2), n = 0;
    while (g.winner === null && n++ < 160) {
      const before = t.balls.filter(b => b.on).map(b => b.id), t0 = performance.now();
      const shot = drain(think(t, g, g.turn === 0 ? 'hard' : 'easy')); ms += performance.now() - t0; shots++;
      if (g.hand) { assert.ok(canPlace(t, shot.x, shot.y, g.hand === 'kitchen')); Object.assign(t.balls[0], { on: true, x: shot.x, y: shot.y }); }
      t.strike(shot.dx, shot.dy, powerToSpeed(shot.power), shot.side, shot.vert); t.run();
      const j = judge(g, before, t.events, t.balls); if (j.foul) fouls++; if (j.respot8) respot(t, 8); g = j.game;
    }
    assert.notEqual(g.winner, null, `game ${s} ended after ${n} shots`); if (g.winner === 0) wins++;
  }
  console.log(`  ${N} games, ${shots} shots, ${fouls} fouls, hard beat easy ${wins}/${N}, ${(ms / shots).toFixed(0)} ms a shot`);
  assert.ok(wins >= N - 2);
});

test('the drawn lines are the shot itself: every point of them is where the ball really passes', () => {
  let points = 0, pots = 0, scratches = 0, ends = new Set();
  for (let s = 1; s < 26; s++) {
    const t = new Table(); rack(t, s); t.strike(1, s * 0.001, 6); t.run(); if (!t.balls[0].on) continue;
    for (let k = 0; k < 8; k++) {
      const a = s + k * 0.7853, before = JSON.stringify(t.balls), p = plan(t, { dx: Math.cos(a), dy: Math.sin(a), side: (k % 3 - 1) * 0.3, vert: (k % 2) * 0.4 - 0.2 }, [0.12, 0.3, 0.5, 0.8, 1][k % 5]), { cue, object } = predict(t, p);
      assert.equal(JSON.stringify(t.balls), before, 'the real table must not move');
      const u = t.clone(), went = [new Set([u.balls[0].x + ',' + u.balls[0].y]), new Set(object ? [u.balls[object.id].x + ',' + u.balls[object.id].y] : [])];
      u.strike(p.dx, p.dy, powerToSpeed(p.power), p.side, p.vert); for (let n = 7000; n-- > 0 && u.moving;) { u.step(); [0, object?.id ?? 0].forEach((id, i) => went[i].add(u.balls[id].x + ',' + u.balls[id].y)); }
      [cue, object].forEach((w, i) => { if (!w) return; ends.add(w.end); for (const l of w.legs) for (const [x, y] of l) { points++; assert.ok(went[i].has(x + ',' + y)); } if (w.end === 'pot') { i ? pots++ : scratches++; assert.ok(!u.balls[w.id].on); } });
      const h = u.events.find(e => e.k === 'ball'); if (object) assert.equal(object.id, h.b);
    }
  }
  assert.ok(points > 5000 && pots > 0 && scratches > 0, `${points} points, ${pots} pots, ${scratches} scratches`); assert.deepEqual([...ends].sort(), ['ball', 'more', 'pot', 'stop']);
});

test('a harder shot has longer lines', () => {
  const t = only([0, -0.3, 0], [1, -0.2, 0.01]), far = power => { const { object } = predict(t, plan(t, { dx: 1, dy: 0 }, power)); return object.legs.flat().reduce((n, q, i, l) => i ? n + Math.hypot(q[0] - l[i - 1][0], q[1] - l[i - 1][1]) : 0, 0); };
  const d = [0.06, 0.1, 0.16, 0.24].map(far); assert.ok(d[0] < d[1] && d[1] < d[2] && d[2] < d[3], d.join());
});
