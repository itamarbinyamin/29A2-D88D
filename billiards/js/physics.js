// Pool physics. Metres, seconds, radians. x runs along the table, y across it, z up.
// The step uses only + - * / and sqrt, which IEEE 754 defines exactly, so two phones
// that start from the same numbers get the same shot to the last bit.

export const R = 0.028575;            // ball radius
export const HL = 0.99, HW = 0.495;   // half length / width between cushion noses
export const DT = 1 / 1000;
const G = 9.81;
const MU_SLIDE = 0.2, MU_ROLL = 0.0105, SPIN_DECAY = 11;
const E_BALL = 0.95, MU_BALL = 0.055;
const MU_CUSHION = 0.17;
const NOSE = 0.0274;                  // horizontal reach of a ball under the cushion nose
const DEPTH = 0.05;                   // cushion depth, nose to wood
const R2 = R * R;

export const MAX_SPEED = 8.4;         // cue-ball speed at full power

export const POCKETS = [
  { x: -1.018, y: 0.523, r: 0.060 }, { x: 0, y: 0.545, r: 0.058 }, { x: 1.018, y: 0.523, r: 0.060 },
  { x: -1.018, y: -0.523, r: 0.060 }, { x: 0, y: -0.545, r: 0.058 }, { x: 1.018, y: -0.523, r: 0.060 },
];

// Where to aim so that the ball drops: the middle of each mouth.
export const MOUTHS = [
  { x: -0.968, y: 0.473, nx: 0.70710678, ny: -0.70710678 }, { x: 0, y: 0.508, nx: 0, ny: -1 }, { x: 0.968, y: 0.473, nx: -0.70710678, ny: -0.70710678 },
  { x: -0.968, y: -0.473, nx: 0.70710678, ny: 0.70710678 }, { x: 0, y: -0.508, nx: 0, ny: 1 }, { x: 0.968, y: -0.473, nx: -0.70710678, ny: 0.70710678 },
];

// Cushion noses and pocket jaws, as segments with a normal that faces the cloth.
const C38 = 0.7880107536, S38 = 0.6156614753, C76 = 0.2419218956, S76 = 0.9702957263;
export const SEGMENTS = [];
const POINTS = [];
{
  const add = (ax, ay, bx, by, nx, ny) => SEGMENTS.push({ ax, ay, bx, by, nx, ny, tx: 0, ty: 0, len: 0 });
  for (const s of [1, -1]) {
    add(0.065, s * HW, 0.907, s * HW, 0, -s);
    add(-0.907, s * HW, -0.065, s * HW, 0, -s);
    add(s * HL, -0.412, s * HL, 0.412, -s, 0);
    for (const q of [1, -1]) {
      const lc = DEPTH / S38, ls = DEPTH / S76;
      add(q * 0.907, s * HW, q * (0.907 + C38 * lc), s * (HW + S38 * lc), q * S38, -s * C38);
      add(q * HL, s * 0.412, q * (HL + S38 * lc), s * (0.412 + C38 * lc), -q * C38, s * S38);
      add(q * 0.065, s * HW, q * (0.065 - C76 * ls), s * (HW + S76 * ls), -q * S76, -s * C76);
      POINTS.push([q * 0.907, s * HW], [q * HL, s * 0.412], [q * 0.065, s * HW]);
    }
  }
  for (const g of SEGMENTS) {
    const dx = g.bx - g.ax, dy = g.by - g.ay;
    g.len = Math.sqrt(dx * dx + dy * dy); g.tx = dx / g.len; g.ty = dy / g.len;
  }
}

export function makeBalls() {
  return Array.from({ length: 16 }, (_, id) => ({
    id, x: 0, y: 0, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0, on: true, moving: false,
  }));
}

export class Table {
  constructor() { this.balls = makeBalls(); this.time = 0; this.events = []; this.acc = 0; }

  clone() {
    const t = new Table();
    for (let i = 0; i < 16; i++) Object.assign(t.balls[i], this.balls[i]);
    return t;
  }

  get moving() { for (const b of this.balls) if (b.on && b.moving) return true; return false; }

  // Compact state for the network: [on, x, y] per ball.
  save() { return this.balls.map(b => b.on ? [b.x, b.y] : 0); }
  load(s) {
    s.forEach((p, i) => {
      const b = this.balls[i];
      b.vx = b.vy = b.wx = b.wy = b.wz = 0; b.moving = false;
      if (p) { b.on = true; b.x = +p[0]; b.y = +p[1]; } else b.on = false;
    });
  }

  // dx,dy: unit direction. v: speed. side, vert: tip offset from centre in ball radii (-0.5..0.5).
  strike(dx, dy, v, side = 0, vert = 0) {
    const b = this.balls[0], k = 2.5 * v / R;
    b.vx = dx * v; b.vy = dy * v;
    b.wx = -dy * k * vert; b.wy = dx * k * vert; b.wz = k * side;
    b.moving = true; this.time = 0; this.events.length = 0; this.acc = 0;
  }

  // Advance by real seconds. Returns true while anything still moves.
  advance(sec) {
    this.acc += sec;
    while (this.acc >= DT) { this.acc -= DT; this.step(); if (!this.moving) { this.acc = 0; return false; } }
    return true;
  }

  run(maxSec = 30) { let n = Math.round(maxSec / DT); while (n-- > 0 && this.moving) this.step(); return this; }

  step() {
    const B = this.balls, dt = DT;
    this.time += dt;
    for (let i = 0; i < 16; i++) {
      const b = B[i];
      if (!b.on || !b.moving) continue;
      const ux = b.vx - R * b.wy, uy = b.vy + R * b.wx;     // slip of the contact point
      const u = Math.sqrt(ux * ux + uy * uy), max = 3.5 * MU_SLIDE * G * dt;
      if (u > max) {
        const ax = -MU_SLIDE * G * ux / u, ay = -MU_SLIDE * G * uy / u, k = 2.5 / R * dt;
        b.vx += ax * dt; b.vy += ay * dt; b.wx += k * ay; b.wy -= k * ax;
      } else {
        b.vx -= ux * 2 / 7; b.vy -= uy * 2 / 7;
        const v = Math.sqrt(b.vx * b.vx + b.vy * b.vy), dv = MU_ROLL * G * dt;
        if (v <= dv) { b.vx = b.vy = 0; } else { const f = (v - dv) / v; b.vx *= f; b.vy *= f; }
        b.wx = -b.vy / R; b.wy = b.vx / R;
      }
      const ds = SPIN_DECAY * dt;
      b.wz = b.wz > ds ? b.wz - ds : b.wz < -ds ? b.wz + ds : 0;
      if (b.vx === 0 && b.vy === 0 && b.wz === 0 && u <= max) { b.moving = false; continue; }
      b.x += b.vx * dt; b.y += b.vy * dt;
    }
    for (let i = 0; i < 15; i++) {
      const a = B[i];
      if (!a.on) continue;
      for (let j = i + 1; j < 16; j++) {
        const b = B[j];
        if (!b.on || !(a.moving || b.moving)) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        if (dx > 2 * R || dx < -2 * R) continue;
        const d2 = dx * dx + dy * dy;
        if (d2 < 4 * R2 && d2 > 0) this.hitBalls(a, b, dx, dy, d2);
      }
    }
    for (let i = 0; i < 16; i++) { const b = B[i]; if (b.on && b.moving) this.edges(b); }
  }

  hitBalls(a, b, dx, dy, d2) {
    let rvx = a.vx - b.vx, rvy = a.vy - b.vy;
    if (rvx * dx + rvy * dy > 0) {
      // Go back to the moment of contact, so that the normal is exact.
      const vv = rvx * rvx + rvy * rvy, vd = rvx * dx + rvy * dy;
      const disc = vd * vd - vv * (d2 - 4 * R2);
      let t = disc > 0 ? (-vd + Math.sqrt(disc)) / vv : 0;
      if (t > DT) t = DT;
      a.x -= a.vx * t; a.y -= a.vy * t; b.x -= b.vx * t; b.y -= b.vy * t;
      dx = b.x - a.x; dy = b.y - a.y;
      const d = Math.sqrt(dx * dx + dy * dy), nx = dx / d, ny = dy / d;
      const vn = rvx * nx + rvy * ny;
      if (vn > 0) {
        const jn = (1 + E_BALL) * 0.5 * vn;                  // impulse / mass
        const sx = a.wx + b.wx, sy = a.wy + b.wy, sz = a.wz + b.wz;
        const tx = rvx - vn * nx - R * sz * ny, ty = rvy - vn * ny + R * sz * nx, tz = R * (sx * ny - sy * nx);
        const tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
        let jx = 0, jy = 0, jz = 0;
        if (tl > 1e-9) {
          const jt = Math.min(MU_BALL * jn, tl / 7) / tl;
          jx = -jt * tx; jy = -jt * ty; jz = -jt * tz;
        }
        a.vx += -jn * nx + jx; a.vy += -jn * ny + jy; b.vx += jn * nx - jx; b.vy += jn * ny - jy;
        const k = 2.5 / R, wx = k * ny * jz, wy = -k * nx * jz, wz = k * (nx * jy - ny * jx);
        a.wx += wx; a.wy += wy; a.wz += wz; b.wx += wx; b.wy += wy; b.wz += wz;
        a.moving = b.moving = true;
        this.events.push({ t: this.time, k: 'ball', a: a.id, b: b.id, v: vn });
      }
      a.x += a.vx * t; a.y += a.vy * t; b.x += b.vx * t; b.y += b.vy * t;
      dx = b.x - a.x; dy = b.y - a.y; d2 = dx * dx + dy * dy;
    }
    if (d2 < 4 * R2 && d2 > 0) {                             // resting overlap
      const d = Math.sqrt(d2), p = (2 * R - d) * 0.5 / d;
      a.x -= dx * p; a.y -= dy * p; b.x += dx * p; b.y += dy * p;
    }
  }

  edges(b) {
    const ax = b.x < 0 ? -b.x : b.x, ay = b.y < 0 ? -b.y : b.y;
    if (ax < HL - NOSE - 0.001 && ay < HW - NOSE - 0.001) return;
    for (let i = 0; i < 6; i++) {
      const p = POCKETS[i], dx = b.x - p.x, dy = b.y - p.y;
      if (dx * dx + dy * dy < p.r * p.r) {
        this.events.push({ t: this.time, k: 'pot', a: b.id, p: i, v: Math.sqrt(b.vx * b.vx + b.vy * b.vy), vx: b.vx, vy: b.vy, x: b.x, y: b.y });
        b.on = false; b.moving = false; return;
      }
    }
    let hit = false;
    for (const s of SEGMENTS) {
      const px = b.x - s.ax, py = b.y - s.ay, along = px * s.tx + py * s.ty;
      if (along < 0 || along > s.len) continue;
      const d = px * s.nx + py * s.ny;
      if (d < NOSE && d > -NOSE) { this.hitCushion(b, s.nx, s.ny, NOSE - d); hit = true; }
    }
    if (!hit) for (const q of POINTS) {
      const dx = b.x - q[0], dy = b.y - q[1], d2 = dx * dx + dy * dy;
      if (d2 < NOSE * NOSE && d2 > 0) { const d = Math.sqrt(d2); this.hitCushion(b, dx / d, dy / d, NOSE - d); }
    }
  }

  hitCushion(b, nx, ny, depth) {
    b.x += nx * depth; b.y += ny * depth;
    const vn = -(b.vx * nx + b.vy * ny);
    if (vn <= 0) return;
    let e = 0.86 - 0.045 * vn; if (e < 0.55) e = 0.55;
    const jn = (1 + e) * vn;
    const sx = b.vx + vn * nx + R * b.wz * ny, sy = b.vy + vn * ny - R * b.wz * nx, sz = -R * (b.wx * ny - b.wy * nx);
    const sl = Math.sqrt(sx * sx + sy * sy + sz * sz);
    b.vx += jn * nx; b.vy += jn * ny;
    if (sl > 1e-9) {
      const jt = Math.min(MU_CUSHION * jn, sl * 2 / 7) / sl, jx = -jt * sx, jy = -jt * sy, jz = -jt * sz;
      b.vx += jx; b.vy += jy;
      const k = 2.5 / R;                                     // r = -R n, so torque = r x J
      b.wx += -k * ny * jz; b.wy += k * nx * jz; b.wz += -k * (nx * jy - ny * jx);
    }
    this.events.push({ t: this.time, k: 'rail', a: b.id, v: vn });
  }
}

// ---- setup -------------------------------------------------------------------

export function rng(seed) {            // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const FOOT = HL / 2, HEAD = -HL / 2;

export function rack(table, seed) {
  const rnd = rng(seed), shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const solids = shuffle([1, 2, 3, 4, 5, 6, 7]), stripes = shuffle([9, 10, 11, 12, 13, 14, 15]);
  const flip = rnd() < 0.5;
  const c1 = flip ? solids.pop() : stripes.pop(), c2 = flip ? stripes.pop() : solids.pop();
  const rest = shuffle([...solids, ...stripes]);
  const gap = 2 * R + 0.0001, row = gap * 0.8660254037844386;
  let k = 0;
  for (let i = 0; i < 5; i++) for (let j = 0; j <= i; j++, k++) {
    const id = k === 4 ? 8 : k === 10 ? c1 : k === 14 ? c2 : rest.pop(), b = table.balls[id];
    b.on = true; b.moving = false; b.vx = b.vy = b.wx = b.wy = b.wz = 0;
    b.x = FOOT + i * row + (rnd() - 0.5) * 0.00008; b.y = (j - i / 2) * gap + (rnd() - 0.5) * 0.00008;
  }
  const c = table.balls[0];
  Object.assign(c, { on: true, moving: false, x: HEAD, y: 0, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0 });
}

export function canPlace(table, x, y, kitchen) {
  const m = NOSE + 0.001;
  if (x < -HL + m || x > HL - m || y < -HW + m || y > HW - m || (kitchen && x > HEAD + 1e-9)) return false;
  for (const p of POCKETS) if ((x - p.x) ** 2 + (y - p.y) ** 2 < (p.r + R * 0.6) ** 2) return false;
  for (const b of table.balls) if (b.id && b.on && (b.x - x) ** 2 + (b.y - y) ** 2 < (2 * R + 0.0005) ** 2) return false;
  return true;
}

// Nearest legal place to (x, y), searching in rings.
export function nearestPlace(table, x, y, kitchen) {
  const m = NOSE + 0.0015;
  x = Math.max(-HL + m, Math.min(kitchen ? HEAD : HL - m, x)); y = Math.max(-HW + m, Math.min(HW - m, y));
  if (canPlace(table, x, y, kitchen)) return [x, y];
  for (let r = 0.004; r < 1; r += 0.004) for (let k = 0; k < 24; k++) {
    const a = k * Math.PI / 12, px = x + r * Math.cos(a), py = y + r * Math.sin(a);
    if (canPlace(table, px, py, kitchen)) return [px, py];
  }
  return [HEAD, 0];
}

export function respot(table, id) {
  const b = table.balls[id];
  Object.assign(b, { on: false, moving: false, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0 });
  for (let k = 0; k < 400; k++) {
    const x = FOOT + (k < 200 ? k : 199 - k) * 0.002;
    let ok = true;
    for (const o of table.balls) if (o !== b && o.on && (o.x - x) ** 2 + o.y ** 2 < 4 * R2) { ok = false; break; }
    if (ok) { b.x = x; b.y = 0; b.on = true; return; }
  }
}

// ---- aiming help -------------------------------------------------------------

// First thing the cue ball meets: {t, ball?, gx, gy (cue-ball centre), nx, ny (object-ball line)}.
export function trace(table, dx, dy, from = table.balls[0], skip = 0) {
  let best = { t: 10, ball: null };
  for (const b of table.balls) {
    if (!b.on || b.id === skip || b === from) continue;
    const ex = b.x - from.x, ey = b.y - from.y, p = ex * dx + ey * dy;
    if (p <= 0) continue;
    const q = 4 * R2 - (ex * ex + ey * ey - p * p);
    if (q <= 0) continue;
    const t = p - Math.sqrt(q);
    if (t >= 0 && t < best.t) best = { t, ball: b };
  }
  for (const s of SEGMENTS) {
    const vn = -(dx * s.nx + dy * s.ny);
    if (vn <= 1e-9) continue;
    const d = (from.x - s.ax) * s.nx + (from.y - s.ay) * s.ny - NOSE, t = d / vn;
    if (t < 0 || t > best.t) continue;
    const along = (from.x + dx * t - s.ax) * s.tx + (from.y + dy * t - s.ay) * s.ty;
    if (along >= 0 && along <= s.len) best = { t, ball: null };
  }
  for (const p of POCKETS) {
    const ex = p.x - from.x, ey = p.y - from.y, c = ex * dx + ey * dy, q = p.r * p.r - (ex * ex + ey * ey - c * c);
    if (c > 0 && q > 0) { const t = c - Math.sqrt(q); if (t >= 0 && t < best.t) best = { t, ball: null, pocket: true }; }
  }
  best.gx = from.x + dx * best.t; best.gy = from.y + dy * best.t;
  if (best.ball) { best.nx = (best.ball.x - best.gx) / (2 * R); best.ny = (best.ball.y - best.gy) / (2 * R); }
  return best;
}

export function powerToSpeed(p) { return 0.25 + (MAX_SPEED - 0.25) * p ** 1.7; }
