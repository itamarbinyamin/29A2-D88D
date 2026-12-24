import test from 'node:test';
import assert from 'node:assert/strict';
import { Table, HL, HW, R, MOUTHS, powerToSpeed, aimAt, trace } from '../js/physics.js';
import { DRILLS, judgeDrill, drillStars } from '../js/drills.js';
import { STAGES } from '../js/career.js';
import { think } from '../js/ai.js';
import { rack } from '../js/physics.js';
import { newGame } from '../js/rules.js';

const lay = d => { const t = new Table(); t.balls.forEach(b => b.on = false); Object.assign(t.balls[0], { on: true, x: d.cue[0], y: d.cue[1] }); for (const [id, x, y] of d.balls) Object.assign(t.balls[id], { on: true, x, y }); return t; };
const play = (t, dx, dy, p, vert, side = 0) => { const u = t.clone(); u.strike(dx, dy, powerToSpeed(p), side, vert); u.run(20); return u; };

test('every practice table is laid out properly', () => {
  assert.equal(new Set(DRILLS.map(d => d.id)).size, DRILLS.length);
  for (const d of DRILLS) {
    const all = [d.cue, ...d.balls.map(b => b.slice(1))]; for (const [x, y] of all) assert.ok(Math.abs(x) < HL - R && Math.abs(y) < HW - R, `${d.id} ${x} ${y}`);
    all.forEach((a, i) => all.slice(i + 1).forEach(b => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) > 2 * R + 0.01, d.id))); assert.ok(d.stars[0] < d.stars[1] && d.stars[1] < d.shots); assert.deepEqual([drillStars(d, d.stars[0]), drillStars(d, d.stars[1]), drillStars(d, d.shots)], [3, 2, 1]);
  }
});

// One ball: some single shot does it. Several: potting one after the other does it, in the shots that three stars allow.
test('every practice shot can be made, for three stars', () => {
  const pots = (t, id, test, vs = [0, 0.3, -0.3, 0.45, -0.45]) => {
    const b = t.balls[id], c = t.balls[0];
    for (const p of [0.25, 0.35, 0.45, 0.55, 0.65, 0.8]) for (const vert of vs) for (const m of MOUTHS) {
      const l = Math.hypot(m.x - b.x, m.y - b.y), d = aimAt(c, b, (m.x - b.x) / l, (m.y - b.y) / l, powerToSpeed(p), 0, vert); if (!d || trace(t, d.dx, d.dy).ball !== b) continue; const u = play(t, d.dx, d.dy, p, vert); if (test(u)) return u;
    } return null;
  };
  for (const d of DRILLS) {
    let t = lay(d);
    if (d.goal === 'bank') { let ok = false; for (let k = 0; k < 3600 && !ok; k++) { const a = Math.PI / 2 + (k % 2 ? 1 : -1) * k / 3600 * 0.6; for (const p of [0.4, 0.5, 0.6]) { const u = play(t, Math.cos(a), Math.sin(a), p, 0); if (judgeDrill(d, u.events, u.balls) === 'done') { ok = true; break; } } } assert.ok(ok, d.id); continue; }
    if (d.goal === 'zone') { assert.ok(pots(t, d.balls[0][0], u => judgeDrill(d, u.events, u.balls) === 'done'), d.id); continue; }
    const solve = (t, left, n) => { if (!left.length) return n; for (const id of left) { const u = pots(t, id, u => !u.balls[id].on && u.balls[0].on && left.filter(i => i !== id).every(i => u.balls[i].on), [0, -0.3, 0.3]); if (u) { const r = solve(u, left.filter(i => i !== id), n + 1); if (r) return r; } } return 0; };
    const n = solve(t, d.balls.map(b => b[0]), 0); assert.ok(n && n <= d.stars[0], `${d.id}: ${n}`);
  }
});

test('the rivals of the journey get better all the way', () => {
  for (let i = 1; i < STAGES.length; i++) { const a = STAGES[i - 1], b = STAGES[i]; assert.ok(b.err < a.err && b.perr < a.perr && b.plans >= a.plans && b.miss < a.miss); }
  const t = new Table(); rack(t, 3); for (const s of [STAGES[0], STAGES[11]]) { const g = think(t, newGame(0), s); let r; do r = g.next(); while (!r.done); assert.ok(Number.isFinite(r.value.dx) && r.value.power <= 1); }
});
