import test from 'node:test';
import assert from 'node:assert/strict';
import { Table, rack, R, HL, HW, POCKETS, MOUTHS, trace, powerToSpeed, canPlace, nearestPlace, respot } from '../js/physics.js';
import { newGame, judge, legalTargets } from '../js/rules.js';
import { think } from '../js/ai.js';

const only = (...list) => { const t = new Table(); t.balls.forEach(b => b.on = false); for (const [id, x, y] of list) Object.assign(t.balls[id], { on: true, x, y }); return t; };
const energy = t => t.balls.reduce((s, b) => s + (b.on ? b.vx ** 2 + b.vy ** 2 + 0.4 * R * R * (b.wx ** 2 + b.wy ** 2 + b.wz ** 2) : 0), 0);
const drain = g => { for (;;) { const r = g.next(); if (r.done) return r.value; } };

test('a rolling ball stops after v²/(2 mu g), plus the sliding start', () => {
  const t = only([0, -0.9, 0]); t.strike(1, 0, 0.5, 0, 0.4); t.run();
  assert.ok(Math.abs(t.balls[0].x + 0.9 - 0.25 / (2 * 0.0105 * 9.81)) < 0.02, String(t.balls[0].x));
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
