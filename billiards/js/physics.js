// Pool physics. Metres, seconds, radians. x runs along the table, y across it, z up.
// The step uses only + - * / and sqrt, which IEEE 754 defines exactly, so two phones
// that start from the same numbers get the same shot to the last bit.

export const R = 0.028575;            // ball radius, 2 1/4 in
export const HL = 0.99, HW = 0.495;   // half length / width between cushion noses
export const DT = 1 / 1000;
const G = 9.81, R2 = R * R;

// Measured values: Alciatore (billiards.colostate.edu, TP A-14, B-2, B-5, B-6), Mathavan et al. 2010.
const MU_SLIDE = 0.2, MU_ROLL = 0.010, SPIN_DECAY = 10;           // ball on cloth
const E_BALL = 0.95;                                              // ball on ball
const E_BED = 0.5;                                                // ball dropped on cloth over slate
const MU_NOSE = 0.14, MU_FACE = 0.16;                             // ball on rail cloth, on pocket facing
const NOSE_H = 0.0363;                                            // nose height above the bed: 63.5 % of a ball
const LEAN = (NOSE_H - R) / R;                                    // sine of the push-down angle at the nose
const NOSE = 0.02752;                                             // horizontal reach of a ball under the nose
const DEPTH = 0.05;                                               // cushion depth, nose to wood
const E_LINER = 0.22, MU_LINER = 0.08, TILT = 0.24;               // leather at the back of a pocket, leaning in at the top
const HOP = 0.8;                                                  // no ball leaves the bed faster than this

export const MAX_SPEED = 8.4;         // cue-ball speed at full power

// Friction between two balls falls with their sliding speed: 0.00995 + 0.108 exp(-1.088 v), the fit to
// Marlow's data in TP A-14. exp() may differ between browsers in the last bit, so it is a series here.
function ballFriction(v) { const x = 1.088 * v; return 0.00995 + 0.108 / (1 + x * (1 + x / 2 * (1 + x / 3 * (1 + x / 4 * (1 + x / 5))))); }

// Holes in the slate. Mouths: 5 in at the corners, 5 1/2 in at the sides - the generous end of real tables.
const CORNER = 0.0898, SIDE = 0.070;  // corner jaw to corner point, side jaw to centre line
const CX = HL + 0.020, CY = HW + 0.020, SY = HW + 0.058, RC = 0.060, RS = 0.058, Q = 0.7071067811865476;
export const POCKETS = [              // nx, ny: out of the pocket, towards the table
  { x: -CX, y: CY, r: RC, nx: Q, ny: -Q }, { x: 0, y: SY, r: RS, nx: 0, ny: -1 }, { x: CX, y: CY, r: RC, nx: -Q, ny: -Q },
  { x: -CX, y: -CY, r: RC, nx: Q, ny: Q }, { x: 0, y: -SY, r: RS, nx: 0, ny: 1 }, { x: CX, y: -CY, r: RC, nx: -Q, ny: Q },
];

// Where to aim so that the ball drops: the middle of each mouth.
export const MOUTHS = POCKETS.map((p, i) => ({ x: p.x + p.nx * (i % 3 === 1 ? 0.045 : 0.060), y: p.y + p.ny * (i % 3 === 1 ? 0.045 : 0.060), nx: p.nx, ny: p.ny }));

// Cushion noses and pocket facings, as segments with a normal that faces the cloth.
const C38 = 0.7880107536, S38 = 0.6156614753, C76 = 0.2419218956, S76 = 0.9702957263;
export const SEGMENTS = [];
const POINTS = [];                    // jaw tips, and the inner ends of the facings
{
  const X = HL - CORNER, Y = HW - CORNER;
  const add = (ax, ay, bx, by, nx, ny, face) => SEGMENTS.push({ ax, ay, bx, by, nx, ny, face, tx: 0, ty: 0, len: 0 });
  for (const s of [1, -1]) {
    add(SIDE, s * HW, X, s * HW, 0, -s, false);
    add(-X, s * HW, -SIDE, s * HW, 0, -s, false);
    add(s * HL, -Y, s * HL, Y, -s, 0, false);
    for (const q of [1, -1]) {
      const lc = DEPTH / S38, ls = DEPTH / S76;
      add(q * X, s * HW, q * (X + C38 * lc), s * (HW + S38 * lc), q * S38, -s * C38, true);
      add(q * HL, s * Y, q * (HL + S38 * lc), s * (Y + C38 * lc), -q * C38, s * S38, true);
      add(q * SIDE, s * HW, q * (SIDE - C76 * ls), s * (HW + S76 * ls), -q * S76, -s * C76, true);
    }
  }
  for (const g of SEGMENTS) {
    const dx = g.bx - g.ax, dy = g.by - g.ay;
    g.len = Math.sqrt(dx * dx + dy * dy); g.tx = dx / g.len; g.ty = dy / g.len;
    if (g.face) POINTS.push({ x: g.ax, y: g.ay }, { x: g.bx, y: g.by });
  }
}

const still = { z: 0, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, moving: false, hole: -1, late: 0 };
export function makeBalls() { return Array.from({ length: 16 }, (_, id) => ({ id, x: 0, y: 0, ...still, on: true })); }

export class Table {                  // z is the height of a ball above its place on the cloth
  constructor() { this.balls = makeBalls(); this.time = 0; this.events = []; this.acc = 0; }

  clone() {
    const t = new Table();
    for (let i = 0; i < 16; i++) Object.assign(t.balls[i], this.balls[i]);
    return t;
  }

  get moving() { for (const b of this.balls) if (b.on && b.moving) return true; return false; }

  // Compact state for the network: [x, y] per ball, 0 when it is down.
  save() { return this.balls.map(b => b.on ? [b.x, b.y] : 0); }
  load(s) {
    s.forEach((p, i) => {
      const b = Object.assign(this.balls[i], still);
      if (p) { b.on = true; b.x = +p[0]; b.y = +p[1]; } else b.on = false;
    });
  }

  // dx,dy: unit direction. v: speed. side, vert: tip offset from centre in ball radii (-0.5..0.5).
  strike(dx, dy, v, side = 0, vert = 0) {
    const b = this.balls[0], k = 2.5 * v / R;
    b.vx = dx * v; b.vy = dy * v; b.z = 0;
    b.vz = v > 4 ? (v - 4) * 0.05 : 0;                       // a cue always points a little down: hard shots skip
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
      if (b.z > 0 || b.vz > 0 || b.hole >= 0) {              // in the air, or over a hole: only gravity
        b.vz -= G * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
        if (b.z <= 0 && b.hole < 0) this.land(b);
        continue;
      }
      if (b.vz < 0) this.land(b);                            // pressed into the cloth by another ball
      const ux = b.vx - R * b.wy, uy = b.vy + R * b.wx;      // slip of the contact point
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
      if (b.vx === 0 && b.vy === 0 && b.wz === 0 && u <= max && b.vz <= 0) { b.moving = false; b.z = b.vz = 0; continue; }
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
        const dz = b.z - a.z, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 4 * R2 && d2 > 0) this.hitBalls(a, b, dx, dy, dz, d2);
      }
    }
    for (let i = 0; i < 16; i++) { const b = B[i]; if (b.on && b.moving) this.edges(b); }
  }

  // Friction impulse against a surface: r points from the centre to the contact (length R), n is the push
  // direction, jn the push per unit mass. Sliding friction, but never more than what stops the sliding.
  rub(b, rx, ry, rz, nx, ny, nz, jn, mu) {
    let sx = b.vx + b.wy * rz - b.wz * ry, sy = b.vy + b.wz * rx - b.wx * rz, sz = b.vz + b.wx * ry - b.wy * rx;
    const sn = sx * nx + sy * ny + sz * nz; sx -= sn * nx; sy -= sn * ny; sz -= sn * nz;
    const s = Math.sqrt(sx * sx + sy * sy + sz * sz);
    if (s < 1e-9) return;
    let f = mu * jn; if (f > s * 2 / 7) f = s * 2 / 7; f /= -s;
    const jx = f * sx, jy = f * sy, jz = f * sz, k = 2.5 / R2;
    b.vx += jx; b.vy += jy; b.vz += jz;
    b.wx += k * (ry * jz - rz * jy); b.wy += k * (rz * jx - rx * jz); b.wz += k * (rx * jy - ry * jx);
  }

  land(b) {
    const v = -b.vz; b.z = 0;
    if (v <= 0) return;
    const e = v > 0.12 ? E_BED : 0;
    b.vz = e * v;
    this.rub(b, 0, 0, -R, 0, 0, 1, (1 + e) * v, MU_SLIDE); b.vz = e * v;
  }

  hitBalls(a, b, dx, dy, dz, d2) {
    let rvx = a.vx - b.vx, rvy = a.vy - b.vy, rvz = a.vz - b.vz;
    const vd = rvx * dx + rvy * dy + rvz * dz;
    if (vd > 0) {
      // Go back to the moment of contact, so that the normal is exact.
      const vv = rvx * rvx + rvy * rvy + rvz * rvz, disc = vd * vd - vv * (d2 - 4 * R2);
      let t = disc > 0 ? (-vd + Math.sqrt(disc)) / vv : 0;
      if (t > DT) t = DT;
      a.x -= a.vx * t; a.y -= a.vy * t; a.z -= a.vz * t; b.x -= b.vx * t; b.y -= b.vy * t; b.z -= b.vz * t;
      dx = b.x - a.x; dy = b.y - a.y; dz = b.z - a.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz), nx = dx / d, ny = dy / d, nz = dz / d;
      const vn = rvx * nx + rvy * ny + rvz * nz;
      if (vn > 0) {
        const jn = (1 + E_BALL) * 0.5 * vn;                  // impulse / mass
        const sx = a.wx + b.wx, sy = a.wy + b.wy, sz = a.wz + b.wz;
        const tx = rvx - vn * nx + R * (sy * nz - sz * ny), ty = rvy - vn * ny + R * (sz * nx - sx * nz), tz = rvz - vn * nz + R * (sx * ny - sy * nx);
        const tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
        let jx = 0, jy = 0, jz = 0;
        if (tl > 1e-9) {
          const jt = Math.min(ballFriction(tl) * jn, tl / 7) / tl;
          jx = -jt * tx; jy = -jt * ty; jz = -jt * tz;
        }
        a.vx += -jn * nx + jx; a.vy += -jn * ny + jy; a.vz += -jn * nz + jz;
        b.vx += jn * nx - jx; b.vy += jn * ny - jy; b.vz += jn * nz - jz;
        const k = 2.5 / R, wx = k * (ny * jz - nz * jy), wy = k * (nz * jx - nx * jz), wz = k * (nx * jy - ny * jx);
        a.wx += wx; a.wy += wy; a.wz += wz; b.wx += wx; b.wy += wy; b.wz += wz;
        a.moving = b.moving = true;
        for (const c of [a, b]) if (c.vz > HOP) c.vz = HOP; else if (c.vz > 0 && c.vz < 0.03 && c.z <= 0) c.vz = 0;
        this.events.push({ t: this.time, k: 'ball', a: a.id, b: b.id, v: vn });
      }
      a.x += a.vx * t; a.y += a.vy * t; a.z += a.vz * t; b.x += b.vx * t; b.y += b.vy * t; b.z += b.vz * t;
      for (const c of [a, b]) if (c.z < 0 && c.hole < 0) c.z = 0;
      dx = b.x - a.x; dy = b.y - a.y; dz = b.z - a.z; d2 = dx * dx + dy * dy + dz * dz;
    }
    if (d2 < 4 * R2 && d2 > 0) {                             // resting overlap
      const d = Math.sqrt(d2), p = (2 * R - d) * 0.5 / d;
      a.x -= dx * p; a.y -= dy * p; b.x += dx * p; b.y += dy * p;
    }
  }

  edges(b) {
    const ax = b.x < 0 ? -b.x : b.x, ay = b.y < 0 ? -b.y : b.y;
    if (ax < HL - NOSE - 0.001 && ay < HW - NOSE - 0.001) { b.hole = -1; return; }
    if (b.z > -0.02) {
      let hit = false;
      for (const s of SEGMENTS) {
        const px = b.x - s.ax, py = b.y - s.ay, along = px * s.tx + py * s.ty;
        if (along < 0 || along > s.len) continue;
        const d = px * s.nx + py * s.ny;
        if (d < NOSE && d > -NOSE) { this.hitCushion(b, s.nx, s.ny, NOSE - d, s.face); hit = true; }
      }
      if (!hit) for (const q of POINTS) {
        const dx = b.x - q.x, dy = b.y - q.y, d2 = dx * dx + dy * dy;
        if (d2 < NOSE * NOSE && d2 > 0) { const d = Math.sqrt(d2); this.hitCushion(b, dx / d, dy / d, NOSE - d, true); }
      }
    }
    let hole = -1;
    for (let i = 0; i < 6; i++) {
      const p = POCKETS[i], dx = b.x - p.x, dy = b.y - p.y;
      if (dx * dx + dy * dy < p.r * p.r) { hole = i; break; }
    }
    if (b.hole >= 0 && b.z < 0) hole = b.hole;               // below the cloth there is only one way: down
    b.hole = hole;
    if (hole >= 0) this.overHole(b, POCKETS[hole]);
    else { b.late = 0; if (b.z < 0) b.z = 0; }
  }

  // The slate is cut in a circle. The ball rolls over the rim, or flies to the leather at the back, and drops.
  overHole(b, p) {
    const dx = b.x - p.x, dy = b.y - p.y, d = Math.sqrt(dx * dx + dy * dy) || 1e-9, ux = dx / d, uy = dy / d;
    const front = ux * p.nx + uy * p.ny > 0.17;
    if (front && b.z > -R) {                                 // the rim
      const h = p.r - d, v = R + b.z, l2 = h * h + v * v;
      if (h > 0 && l2 < R2) {
        const l = Math.sqrt(l2), nx = -ux * h / l, ny = -uy * h / l, nz = v / l;
        b.x += nx * (R - l); b.y += ny * (R - l); b.z += nz * (R - l);
        const vn = -(b.vx * nx + b.vy * ny + b.vz * nz);
        if (vn > 0) { const j = (vn > 0.2 ? 1.3 : 1) * vn; b.vx += j * nx; b.vy += j * ny; b.vz += j * nz; this.rub(b, -nx * R, -ny * R, -nz * R, nx, ny, nz, j, MU_SLIDE); }
      }
    } else if (d > p.r - R) {                                // the leather
      b.x = p.x + ux * (p.r - R); b.y = p.y + uy * (p.r - R);
      const vn = b.vx * ux + b.vy * uy;
      if (vn > 0) {
        const c = 1 - TILT * TILT / 2, into = vn * c + b.vz * TILT, j = into > 0 ? (1 + E_LINER) * into : 0;
        b.vx -= j * c * ux; b.vy -= j * c * uy; b.vz -= j * TILT;
        this.rub(b, ux * R, uy * R, 0, -ux, -uy, 0, j, MU_LINER);
        if (vn > 0.4) this.events.push({ t: this.time, k: 'liner', a: b.id, p: b.hole, v: vn });
      }
    }
    if (b.z < -R || ++b.late > 1500) {                       // its middle is below the cloth: it is down
      this.events.push({ t: this.time, k: 'pot', a: b.id, p: b.hole, v: Math.sqrt(b.vx * b.vx + b.vy * b.vy), x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz });
      b.on = b.moving = false;
    }
  }

  // The nose touches the ball above its middle, so it also presses the ball into the cloth, and both
  // contacts rub while the rubber gives and pushes back (Mathavan, Jackson & Parkin 2010). The push is
  // cut into small parts: first until the ball stops coming, then until the rubber has returned its share.
  hitCushion(b, nx, ny, depth, face) {
    b.x += nx * depth; b.y += ny * depth;
    const vn = -(b.vx * nx + b.vy * ny);
    if (vn <= 0) return;
    if (vn < 0.004) { b.vx += vn * nx; b.vy += vn * ny; return; }
    const low = b.z < 0.006 ? (b.z > 0 ? b.z : 0) : 0.006, s = face ? 0.1 : LEAN - low / R, c = Math.sqrt(1 - s * s);
    const Nx = c * nx, Ny = c * ny, Nz = -s, rx = -Nx * R, ry = -Ny * R, rz = -Nz * R, bed = b.z <= 0.0005 && b.hole < 0;
    const mu = face ? MU_FACE : MU_NOSE;
    let e = face ? 0.60 - 0.05 * vn : 0.95 - 0.035 * vn; const least = face ? 0.35 : 0.68; if (e < least) e = least;
    let come = -(b.vx * Nx + b.vy * Ny + b.vz * Nz), work = 0, press = 0;
    if (come <= 0) return;
    const part = come / 12; let back = false, left = 0;
    for (let i = 0; i < 80; i++) {
      const v0 = b.vx * Nx + b.vy * Ny + b.vz * Nz, x = b.vx, y = b.vy, z = b.vz, wx = b.wx, wy = b.wy, wz = b.wz;
      this.rub(b, rx, ry, rz, Nx, Ny, Nz, part, mu);
      b.vx += part * Nx; b.vy += part * Ny; b.vz += part * Nz;
      let t = 0;
      if (bed && b.vz < 0) { t = -b.vz; b.vz = 0; this.rub(b, 0, 0, -R, 0, 0, 1, t, MU_SLIDE); b.vz = 0; }
      const v1 = b.vx * Nx + b.vy * Ny + b.vz * Nz, w = (v0 + v1) * 0.5 * part;
      let f = 1, end = false;
      if (!back) { if (v1 >= 0) { f = -v0 / (v1 - v0); work += -v0 * 0.5 * part * f; left = e * e * work; back = true; } else work -= w; }
      else if (w >= left) { f = left / w; end = true; } else left -= w;
      if (f < 1) {
        b.vx = x + (b.vx - x) * f; b.vy = y + (b.vy - y) * f; b.vz = z + (b.vz - z) * f;
        b.wx = wx + (b.wx - wx) * f; b.wy = wy + (b.wy - wy) * f; b.wz = wz + (b.wz - wz) * f;
      }
      press += t * f;
      if (end) break;
    }
    if (bed) { b.vz = 0.12 * press - 0.04; if (b.vz < 0) b.vz = 0; }        // the slate pushes back: fast balls hop off the rail
    if (b.vz > HOP) b.vz = HOP;
    this.events.push({ t: this.time, k: 'rail', a: b.id, v: vn, nose: !face });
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
    Object.assign(b, still, { on: true });
    b.x = FOOT + i * row + (rnd() - 0.5) * 0.00008; b.y = (j - i / 2) * gap + (rnd() - 0.5) * 0.00008;
  }
  const c = table.balls[0];
  Object.assign(c, still, { on: true, x: HEAD, y: 0 });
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
  Object.assign(b, still, { on: false });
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
  // Never past the wood, even where a line slips between a cushion's end and the hole.
  const far = (p, d, lim) => d ? Math.max(0, (d > 0 ? lim - p : lim + p) / Math.abs(d)) : 10;
  let best = { t: Math.min(10, far(from.x, dx, HL + 0.035), far(from.y, dy, HW + 0.035)), ball: null };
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

// Where the cue points when a turn begins: past all balls, at a bare cushion, so that finding the shot is left to the
// player. Of the free directions, the one that looks most towards the balls. If the cue ball is shut in, at the farthest ball.
export function emptyAim(table) {
  const c = table.balls[0], rest = table.balls.filter(b => b.on && b !== c); let mx = 0, my = 0, best = null, far = null;
  for (const b of rest) { mx += (b.x - c.x) / rest.length; my += (b.y - c.y) / rest.length; }
  const m = Math.hypot(mx, my) || 1;
  for (const room of [1.5 * R, 0.5 * R, 0]) {               // how far the line stays from grazing a ball
    for (let k = 0; k < 180; k++) {
      const a = k * Math.PI / 90, dx = Math.cos(a), dy = Math.sin(a), h = trace(table, dx, dy);
      if (h.ball) { if (!far || h.t > far.t) far = { t: h.t, dx, dy }; continue; }
      if (h.pocket || rest.some(b => { const x = b.x - c.x, y = b.y - c.y; return x * dx + y * dy > 0 && Math.abs(x * dy - y * dx) < 2 * R + room; })) continue;
      const score = (dx * mx + dy * my) / m - (h.t < 0.3 ? 1 : 0); if (!best || score > best.score) best = { score, dx, dy };
    }
    if (best) return best;
  }
  return far || { dx: 1, dy: 0 };
}

const lab = new Table();              // an empty table for trying things out
const alone = (b, more) => { for (const o of lab.balls) o.on = false; lab.events.length = 0; return Object.assign(lab.balls[b.id], still, { on: true, x: b.x, y: b.y }, more); };

// Two balls that rub throw the object ball off the line of centres, by up to six degrees on slow shots, and
// spin changes it. This gives the direction to shoot from cue ball c so that ball b still leaves along (ox, oy),
// the way a player corrects without thinking. null if b cannot be sent there from here.
export function aimAt(c, b, ox, oy, v, side = 0, vert = 0) {
  let nx = ox, ny = oy;
  for (let i = 0; ; i++) {
    let dx = b.x - nx * 2 * R - c.x, dy = b.y - ny * 2 * R - c.y; const l = Math.sqrt(dx * dx + dy * dy); if (l < 1e-6) return null;
    dx /= l; dy /= l;
    if (dx * nx + dy * ny < 0.06) return i ? undefined : null;
    if (i === 4) return { dx, dy };
    const o = alone(b), q = lab.balls[0]; Object.assign(q, still, { on: true, x: c.x, y: c.y }); lab.strike(dx, dy, v, side, vert);
    for (let n = 4000; n-- > 0 && !o.moving && q.on && q.moving;) lab.step();
    if (!o.moving) return i ? undefined : { dx, dy };                                          // too soft to get there
    const m = Math.sqrt(o.vx * o.vx + o.vy * o.vy) || 1, s = (o.vx * oy - o.vy * ox) / m;
    const x = nx - ny * s, y = ny + nx * s, k = Math.sqrt(x * x + y * y); nx = x / k; ny = y / k;
  }
}

// The shot as it will be played: the cue turned by the hair that keeps the object ball on the line of centres.
export function plan(table, { dx, dy, side = 0, vert = 0 }, power) {
  const c = table.balls[0], p = { x: c.x, y: c.y, dx, dy, power, side, vert }, h = trace(table, dx, dy);
  if (h.ball) { const d = aimAt(c, h.ball, h.nx, h.ny, powerToSpeed(power), side, vert); if (d && trace(table, d.dx, d.dy).ball === h.ball) Object.assign(p, d); }
  return p;
}

// The lines to draw for an aim, each [x0, y0, x1, y1]: aim, up to where the cue ball touches; object, a short one along
// which the ball that is hit leaves; cue, a short one for the cue ball, at a right angle to it. The fuller the hit,
// the longer the first and the shorter the second, as the speed is shared.
const HINT = 0.17;
export function aimLines(c, dx, dy, hit, reach = 1) {      // reach: a better cue shows a little more
  const aim = [c.x, c.y, hit.gx, hit.gy]; if (!hit.ball) return { aim, object: null, cue: null };
  const full = Math.max(0, dx * hit.nx + dy * hit.ny), tx = dx - hit.nx * full, ty = dy - hit.ny * full, thin = Math.sqrt(tx * tx + ty * ty);
  const inside = (p, d, lim) => d > 0 ? (lim - p) / d : d < 0 ? (-lim - p) / d : 9;           // a line stops at the cushion
  const line = (x, y, ux, uy, len) => { const l = Math.max(0, Math.min(len, inside(x, ux, HL), inside(y, uy, HW))); return l > 0.012 ? [x, y, x + ux * l, y + uy * l] : null; };
  return { aim, object: line(hit.ball.x, hit.ball.y, hit.nx, hit.ny, Math.max(0.06, HINT * reach * full)), cue: thin > 0.05 ? line(hit.gx, hit.gy, tx / thin, ty / thin, 0.03 + HINT * reach * thin) : null };
}

export function powerToSpeed(p) { return 0.25 + (MAX_SPEED - 0.25) * p ** 1.7; }
