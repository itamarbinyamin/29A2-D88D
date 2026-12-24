// Computer player: lists pots, plays the promising ones in the real physics, keeps the best.
import { Table, R, MOUTHS, HL, HW, powerToSpeed, nearestPlace, trace, aimAt } from './physics.js';
import { legalTargets, judge, groupOf } from './rules.js';

// err, perr: how far aim and power stray. plans: how many shots are weighed. miss: how often a shot goes badly wrong.
// nerve: from this many balls in a row on, it starts to miss.
const LEVELS = {
  easy:   { err: 0.021, perr: 0.16, plans: 3, miss: 0.25, quick: true },
  medium: { err: 0.0075, perr: 0.08, plans: 6, miss: 0.08 },
  hard:   { err: 0.0021, perr: 0.033, plans: 12, miss: 0.005, nerve: 4 },   // against a fair player it wins most games in two or three turns, hardly ever in one
  max:    { err: 0.0016, perr: 0.03, plans: 12, miss: 0 },                   // about one win in seven is a whole table in one turn
};

const clear = (balls, ax, ay, bx, by, skip, w = 2 * R * 0.985) => {
  const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy);
  if (l < 1e-6) return true;
  for (const b of balls) {
    if (!b.on || skip.includes(b.id)) continue;
    const t = ((b.x - ax) * dx + (b.y - ay) * dy) / l;
    if (t < 0 || t > l) { if (t > l && Math.hypot(b.x - bx, b.y - by) < w) return false; continue; }
    if (Math.abs((b.x - ax) * dy - (b.y - ay) * dx) / l < w) return false;
  }
  return true;
};

// Every pot that can be seen from (cx, cy), easiest first.
export function findPots(balls, targets, cx, cy) {
  const out = [];
  for (const id of targets) {
    const b = balls[id];
    MOUTHS.forEach((m, p) => {
      let ox = m.x - b.x, oy = m.y - b.y; const od = Math.hypot(ox, oy); ox /= od; oy /= od;
      const face = -(ox * m.nx + oy * m.ny);
      if (face < (p % 3 === 1 ? 0.5 : 0.3) && od > 0.06) return;
      const gx = b.x - ox * 2 * R, gy = b.y - oy * 2 * R;
      if (Math.abs(gx) > HL - R * 0.9 || Math.abs(gy) > HW - R * 0.9) return;
      let dx = gx - cx, dy = gy - cy; const cd = Math.hypot(dx, dy); if (cd < 1e-4) return; dx /= cd; dy /= cd;
      const cut = dx * ox + dy * oy;
      if (cut < 0.22 || !clear(balls, b.x, b.y, m.x, m.y, [0, id]) || !clear(balls, cx, cy, gx, gy, [0, id])) return;
      out.push({ id, p, dx, dy, ox, oy, cd, od, cut, score: cut * cut * (0.4 + 0.6 * face) / ((0.35 + cd) * (0.3 + od)) });
    });
  }
  return out.sort((a, b) => b.score - a.score);
}

const gauss = rnd => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());

// level: one of the names above, or a rival from career.js.
// Generator: yields between simulations so that the page keeps drawing. Returns {x, y, dx, dy, power, side, vert}.
export function* think(table, game, level = 'medium', rnd = Math.random) {
  const L = typeof level === 'object' ? { ...level, quick: level.plans < 4 } : LEVELS[level], me = game.turn, balls = table.balls, before = balls.filter(b => b.on).map(b => b.id);
  let cx = balls[0].x, cy = balls[0].y;

  if (!game.broke) {
    const y = (rnd() - 0.5) * 0.3, [x0, y0] = nearestPlace(table, -HL / 2, y, true);
    const a = Math.atan2(-y0 + (rnd() - 0.5) * 0.01, HL / 2 - x0);
    return { x: x0, y: y0, dx: Math.cos(a), dy: Math.sin(a), power: 0.9 + rnd() * 0.1, side: 0, vert: 0.05 };
  }

  const targets = legalTargets(game, balls);
  if (game.hand) {                                          // try cue-ball places behind each easy pot
    let best = null;
    const kitchen = game.hand === 'kitchen';
    for (const id of targets) for (const m of MOUTHS) {
      const b = balls[id]; let ox = m.x - b.x, oy = m.y - b.y; const od = Math.hypot(ox, oy); ox /= od; oy /= od;
      if (-(ox * m.nx + oy * m.ny) < 0.45 || !clear(balls, b.x, b.y, m.x, m.y, [0, id])) continue;
      for (const dist of [0.25, 0.4, 0.6]) for (const off of [-0.35, 0, 0.35]) {
        const c = Math.cos(off), s = Math.sin(off), x = b.x - (ox * c - oy * s) * dist, y = b.y - (ox * s + oy * c) * dist;
        const [px, py] = nearestPlace(table, x, y, kitchen);
        if (Math.hypot(px - x, py - y) > 0.02) continue;
        const pot = findPots(balls, [id], px, py)[0];
        if (pot && (!best || pot.score > best.score)) best = { score: pot.score, px, py };
      }
    }
    [cx, cy] = best ? [best.px, best.py] : nearestPlace(table, -HL / 2, 0, kitchen);
    yield;
  }

  const start = table.clone(); Object.assign(start.balls[0], { x: cx, y: cy, on: true });
  const evaluate = shot => {
    const t = start.clone();
    t.strike(shot.dx, shot.dy, powerToSpeed(shot.power), shot.side, shot.vert); t.run(14);
    const j = judge(game, before, t.events, t.balls);
    if (j.game.winner !== null) return j.game.winner === me ? 1e4 : -1e4;
    let s = j.foul ? -300 : 0;
    const keep = j.game.turn === me && !j.foul;
    for (const id of j.potted) if (id) s += (groupOf(id) === (j.game.groups[me] || groupOf(id))) ? 60 : -50;
    const next = findPots(t.balls, legalTargets(j.game, t.balls), t.balls[0].x, t.balls[0].y)[0];
    const ease = next ? Math.min(40, next.score * 22) : 0;
    return s + (keep ? 120 + ease : -ease);
  };

  let best = null;
  const consider = shot => { const v = evaluate(shot); if (!best || v > best.v) best = { v, ...shot }; };
  const pots = findPots(start.balls, targets, cx, cy).slice(0, L.plans);
  for (const p of pots) {
    const need = Math.min(0.72, 0.2 + 0.13 * (p.cd + p.od / Math.max(0.3, p.cut)));
    for (const [power, vert] of [[need, 0], [need, -0.3], [need, 0.3], [Math.min(0.85, need + 0.17), 0]]) {
      const d = aimAt({ x: cx, y: cy }, balls[p.id], p.ox, p.oy, powerToSpeed(power), 0, vert) || p;
      for (const da of [0, 0.003, -0.003]) consider({ dx: d.dx - d.dy * da, dy: d.dy + d.dx * da, power, side: 0, vert });
      yield;
      if (L.quick) break;
    }
  }
  if (!best || best.v < 0) {                                // no pot: look for any legal hit, cushions included
    const n = L.quick ? 40 : 110;
    for (let k = 0; k < n; k++) {
      const a = (k + rnd()) / n * 2 * Math.PI;
      const shot = { dx: Math.cos(a), dy: Math.sin(a), power: 0.28 + rnd() * 0.3, side: 0, vert: 0 };
      const h = trace(start, shot.dx, shot.dy, start.balls[0]);
      if (h.ball && !targets.includes(h.ball.id)) continue;
      consider(shot);
      if (k % 4 === 3) yield;
    }
  }
  best ||= { dx: 1, dy: 0, power: 0.4, side: 0, vert: 0 };
// A long run gets on its nerves, more with every ball, so that it does not clear the table in one turn.
  const over = game.streak - L.nerve, worn = L.nerve && rnd() < (over + 1) / 3 ? Math.min(36, 14 + 11 * over) : 1;
  let e = gauss(rnd) * L.err * worn * (rnd() < L.miss ? 3 : 1); if (L.nerve && (over >= 2 || (over >= 0 && targets[0] === 8)) && Math.abs(e) < 0.05) e = (e < 0 ? -1 : 1) * (0.05 + rnd() * 0.03);        // two balls later it surely does, and so it does on the 8 at the end of a long run
  const c = Math.cos(e), s = Math.sin(e);
  return {
    x: cx, y: cy, dx: best.dx * c - best.dy * s, dy: best.dx * s + best.dy * c,
    power: Math.max(0.05, Math.min(1, best.power * (1 + gauss(rnd) * L.perr))), side: best.side, vert: best.vert,
  };
}
