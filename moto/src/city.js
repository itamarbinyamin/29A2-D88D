// The open city: a street grid with a ring road round it, sea to the south, hills to the north.
// Pure layout and collision (no rendering); everything is deterministic so friends share the same streets.
import { clamp, lerp, smooth, mulberry, fbm } from './track.js';
export const BX = 120, BZ = 100, NX = 8, NZ = 6, HALF = 8, SIDE = 4, X0 = -480, Z0 = -300, X1 = X0 + NX * BX, Z1 = Z0 + NZ * BZ;
export const RING = { x: 640, z: 460, r: 170, half: 9 };
const NS = [1, 4, 7], EW = [1, 4]; // streets that run on out to the ring road
// R homes, S shops, O offices, T towers, P park, L parking, J stunt park, K parkour yard, G rider plaza, V seafront
// PY: the glass pyramid in the middle of the park next to the plaza
export const PY = { x: X0 + 4.5 * BX, z: Z0 + 4.5 * BZ, r: 13, h: 17 };
const PLAN = ['RSOOTSRR', 'SROTTOSK', 'RSOTPTSJ', 'LKOTOSRJ', 'SRSOPOSR', 'VVSGSVVV'];
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export const ringD = (x, z) => { const a = Math.abs(x) - (RING.x - RING.r), b = Math.abs(z) - (RING.z - RING.r); return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - RING.r; };

// rounded rectangle walked clockwise (seen from above): the traffic loops and the ring road
export class Loop {
  constructor(x0, z0, x1, z1, r, vMax, vTurn, rev) {
    const seg = [[x0 + r, z0, 1, 0, x1 - x0 - 2 * r], [x1, z0 + r, 0, 1, z1 - z0 - 2 * r], [x1 - r, z1, -1, 0, x1 - x0 - 2 * r], [x0, z1 - r, 0, -1, z1 - z0 - 2 * r]]; this.pts = []; const st = 2, arc = Math.PI / 2 * r;
    seg.forEach(([x, z, dx, dz, l], k) => { const n = Math.max(1, Math.round(l / st)); for (let i = 0; i < n; i++) this.pts.push([x + dx * l * i / n, z + dz * l * i / n, Math.atan2(dz, dx), 0]); const m = Math.max(4, Math.round(arc / st)), cx = x + dx * l - dz * r, cz = z + dz * l + dx * r, a0 = Math.atan2(-dx, dz); for (let i = 0; i < m; i++) { const a = a0 + i / m * Math.PI / 2; this.pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r, a + Math.PI / 2, 1]); } });
    if (rev) { this.pts.reverse(); this.pts = this.pts.map(p => [p[0], p[1], p[2] + Math.PI, p[3]]); }
    const P = this.pts, N = P.length, d = P.map((p, i) => Math.hypot(P[(i + 1) % N][0] - p[0], P[(i + 1) % N][1] - p[1])), v = P.map(p => p[3] ? vTurn : vMax);
    for (let k = 0; k < 2; k++) { for (let i = 2 * N - 1; i >= 0; i--) v[i % N] = Math.min(v[i % N], Math.sqrt(v[(i + 1) % N] ** 2 + 2 * 2.6 * d[i % N])); for (let i = 0; i < 2 * N; i++) v[(i + 1) % N] = Math.min(v[(i + 1) % N], Math.sqrt(v[i % N] ** 2 + 2 * 1.8 * d[i % N])); }
    this.t = [0]; this.v = v; this.len = 0; for (let i = 0; i < N; i++) { this.t.push(this.t[i] + d[i] / ((v[i] + v[(i + 1) % N]) / 2)); this.len += d[i]; } this.T = this.t[N];
  }
  at(t, o = {}) { t = ((t % this.T) + this.T) % this.T; let a = 0, b = this.t.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (this.t[m] <= t) a = m; else b = m; } const P = this.pts, p = P[a], q = P[(a + 1) % P.length], f = (t - this.t[a]) / (this.t[a + 1] - this.t[a]); o.x = lerp(p[0], q[0], f); o.z = lerp(p[1], q[1], f); o.yaw = p[2] + wrap(q[2] - p[2]) * f; o.v = lerp(this.v[a], this.v[(a + 1) % P.length], f); return o; }
}

// sharp crests and gullies on the high ground
const ridged = (x, z) => (1 - Math.abs(2 * fbm(x / 230 + 3, z / 230 - 5, 4) - .94)) ** 3 * 50 + (fbm(x / 41 - 8, z / 41 + 2, 3) - .44) * 15;

export class City {
  constructor() {
    this.sea = -1.2; this.blocks = []; this.buildings = []; this.ramps = []; this.grid = new Map(); this.posts = []; this.boxes = [];
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const x0 = X0 + i * BX + HALF, z0 = Z0 + j * BZ + HALF; this.blocks.push({ i, j, x0, z0, x1: x0 + BX - 2 * HALF, z1: z0 + BZ - 2 * HALF, type: PLAN[j][i] }); }
    this._build(); this._ramps(); this._street(); this._props(); this._loops(); this.spawn = { x: X0 + 3.62 * BX, z: Z0 + 5.70 * BZ, yaw: -Math.PI / 2 }; this.addBox(PY.x - PY.r, PY.z - PY.r, PY.x + PY.r, PY.z + PY.r, 7);
  }
  _hash(x0, z0, x1, z1, o) { for (let a = Math.floor(x0 / 24); a <= Math.floor(x1 / 24); a++) for (let b = Math.floor(z0 / 24); b <= Math.floor(z1 / 24); b++) { const k = a * 4096 + b; (this.grid.get(k) || this.grid.set(k, []).get(k)).push(o); } }
  addBox(x0, z0, x1, z1, h = 99, base = 0) { this._hash(x0 - 1, z0 - 1, x1 + 1, z1 + 1, { x0, z0, x1, z1, h: base + h }); }
  addPost(x, z, r) { this._hash(x - 1, z - 1, x + 1, z + 1, { c: 1, x, z, r }); }

  _build() {
    const R = mulberry(41), F = 3.4, pick = a => a[Math.floor(R() * a.length)];
    const put = (x0, z0, x1, z1, fl, fac, shop, b) => { const h = fl * F + (shop ? 4.5 : 0); this.buildings.push({ x0, z0, x1, z1, h, fac, shop, seed: R(), b }); this.addBox(x0, z0, x1, z1, h); };
    for (const b of this.blocks) {
      const x0 = b.x0 + SIDE, z0 = b.z0 + SIDE, x1 = b.x1 - SIDE, z1 = b.z1 - SIDE, t = b.type; // 96 x 76
      const row = (ax, az, len, horiz, dep, face) => { let p = 0; while (p < len) { const w = Math.min(len - p, 12 * pick([1, 2, 2, 3])); const gap = R() < .16 && p > 0 ? 0 : 0; const [fl, fac, sh] = face(); if (horiz) put(ax + p, az, ax + p + w - gap, az + dep, fl, fac, sh, b); else put(ax, az + p, ax + dep, az + p + w, fl, fac, sh, b); p += w; } };
      if (t === 'R' || t === 'S') { const S = t === 'S', f = () => [S ? 2 + Math.floor(R() * 4) : 4 + Math.floor(R() * 5), pick(S ? ['brick', 'stucco', 'loft', 'deco'] : ['modern', 'stucco', 'loft', 'hotel']), S || R() < .25]; row(x0, z0, 96, 1, 16, f); row(x0, z1 - 16, 96, 1, 16, f); row(x0, z0 + 20, 36, 0, 16, f); row(x1 - 16, z0 + 20, 36, 0, 16, f); }
      else if (t === 'O') { put(x0, z0, x0 + 36, z0 + 36, 8 + Math.floor(R() * 7), pick(['ribbon', 'deco', 'glass']), 1, b); put(x0 + 48, z0, x1, z0 + 24, 6 + Math.floor(R() * 6), pick(['ribbon', 'glass']), 0, b); put(x0 + 60, z1 - 36, x1, z1, 10 + Math.floor(R() * 9), pick(['glass', 'stone']), 0, b); put(x0, z1 - 24, x0 + 48, z1, 5 + Math.floor(R() * 5), pick(['ribbon', 'loft']), 1, b); }
      else if (t === 'T') { for (const [px, pz, w, d] of [[x0 + 77, z0 + 14, 32, 17], [x0 + 24, z1 - 12, 34, 14]]) { (this.pools ||= []).push({ x: px, z: pz, w, d }); this.addBox(px - w / 2, pz - d / 2, px + w / 2, pz + d / 2, .62); } const n = 18 + Math.floor(R() * 20); put(x0 + 12, z0 + 8, x0 + 48, z0 + 44, n, pick(['glass', 'glass', 'ribbon']), 0, b); put(x0 + 60, z1 - 40, x1 - 4, z1 - 8, Math.round(n * (.45 + R() * .4)), pick(['stone', 'glass', 'ribbon']), 0, b); }
      else if (t === 'V') { for (let k = 0; k < 4; k++) put(x0 + k * 24 + 2, z0, x0 + k * 24 + 20, z0 + 18, 2 + Math.floor(R() * 2), pick(['stucco', 'modern']), 0, b); for (let k = 0; k < 2; k++) put(x0 + 6 + k * 48, z1 - 24, x0 + 42 + k * 48, z1 - 4, 5 + Math.floor(R() * 3), (b.i + k) % 2 ? 'hotel' : 'modern', 0, b); }
      
    }
  }
  _ramps() {
    // a wedge rises from its low end along +u. curve>1 kicks up like a skate ramp. flat boxes have h0 = h1
    const add = (x, z, yaw, l, w, h0, h1, curve = 1.35) => this.ramps.push({ x, z, yaw, l, w, h0, h1, curve, c: Math.cos(yaw), s: Math.sin(yaw), top: Math.max(h0, h1) }); this._addRamp = add; const P = Math.PI;
    for (const b of this.blocks.filter(b => b.type === 'J')) { const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
      // table-tops: kicker, flat deck, long landing. Fall short and you land on the deck.
      const table = (x, z, dir, l0, w, h, k, gap, deck, l1, h1 = h) => { const c = dir > 0 ? 1 : -1, y = dir > 0 ? 0 : P; add(x, z, y, l0, w, 0, h, k); const e = x + c * (l0 / 2 + gap); add(e + c * deck / 2, z, y, deck, w + 1, h1 * .92, h1 * .92); add(e + c * (deck + l1 / 2), z, y + P, l1, w + 1, 0, h1 * .92, 1); };
      if (b.j === 2) { table(cx - 34, cz - 18, 1, 11, 6, 2.6, 1.5, 0, 9, 16); table(cx + 34, cz + 18, -1, 9, 6, 1.9, 1.5, 0, 8, 14); add(cx, cz, 0, 10, 5, 1.2, 1.2); add(cx - 10, cz, 0, 10, 5, 0, 1.2, 1); add(cx + 10, cz, P, 10, 5, 0, 1.2, 1); }
      else { table(cx - 32, cz - 20, 1, 16, 8, 4.8, 1.7, 8, 12, 24, 4.2); add(cx - 24, cz + 14, 0, 8, 5, 0, 1.8, 1.4); add(cx + 2, cz + 14, 0, 8, 5, 0, 1.8, 1.4); add(cx + 28, cz + 14, 0, 8, 5, 0, 1.8, 1.4); } }
    // parkour yards: three lanes of beams, containers and kickers, driven like a snake
    this.blocks.filter(b => b.type === 'K').forEach((b, n) => { const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, C = [[.62, .16, .08], [.10, .30, .52], [.70, .48, .08], [.13, .42, .30]]; let k = n; const w0 = n ? 1.5 : 2.1, box = (a, e, z, w, h, c) => { add(cx + (a + e) / 2, cz + z, 0, e - a, w, h, h); if (c) this.ramps.at(-1).col = C[k++ % 4]; }, up = (a, e, z, w, h0, h1, cv = 1) => add(cx + (a + e) / 2, cz + z, e > a ? 0 : P, Math.abs(e - a), w, h0, h1, cv);
      up(-43, -34, -26, 3.4, 0, 2.2); box(-34, -17, -26, w0, 2.2); box(-14, -1, -26, 3.2, 1.2, 1); up(-1, 7, -26, 3.2, 1.2, 2.8); box(7, 21, -26, 3.2, 2.8, 1); box(24, 34, -26, 4, 1.7, 1); up(43, 34, -26, 4, 0, 1.7);
      up(41, 29.5, 0, 4, 0, 2.3, 1.4); box(9, 25, 0, 3.4, 1.7, 1); box(-9, 9, 0, w0, 1.7); up(-18, -9, 0, 3.4, 0, 1.7); up(-22, -31, 0, 4, 0, 1.9, 1.5);
      for (let i = 0; i < 5; i++) { const x = -34 + i * 9; up(x - 3.2, x, 26, 4.2, 0, .85); up(x + 3.2, x, 26, 4.2, 0, .85); } up(12, 24, 26, 5, 0, 3.2, 1.6); up(44, 32, 26, 6, 0, 2.7); });
    for (const b of this.blocks.filter(b => b.type === 'L')) add((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, 0, 9, 5, 0, 2, 1.4);
    // kickers on the quiet link roads and a long jump on the seafront
    add(X0 + 4 * BX - 4, Z0 - 60, -P / 2, 9, 5, 0, 1.9, 1.4); add(X0 + 4 * BX + 4, Z1 + 70, P / 2, 9, 5, 0, 1.9, 1.4); add(X0 - 70, Z0 + 4 * BZ, P, 9, 5, 0, 1.7, 1.4); add(X1 + 70, Z0 + BZ, 0, 9, 5, 0, 1.7, 1.4);
    for (const r of this.ramps) { const e = Math.hypot(r.l, r.w) / 2; this._hash(r.x - e, r.z - e, r.x + e, r.z + e, { ramp: r }); }
  }
  _street() { // lamps, trees, hydrants stand on the kerb side of the pavement
    const R = mulberry(9); this.lamps = []; this.trees = []; this.hydrants = []; this.signals = []; this.benches = []; const lamp = (x, z, yaw) => { this.lamps.push({ x, z, yaw }); this.addPost(x, z, .14); };
    this.stops = []; this.masts = []; this.walls = []; const tree = (x, z, s, f) => { const u = R(); this.trees.push({ x, z, s: s ?? 7 + R() * 3, k: u < .5 ? 3 : 5, f: f || (u < .8 ? 'tree' : 'fir') }); this.addPost(x, z, .28); };
    for (const b of this.blocks) { const av = b.j >= 4 || b.type === 'T' || b.type === 'O' && (b.i + b.j) % 2 ? 'palm' : ''; // palms along the sea and the business streets
      for (let k = 0; k < 4; k++) { const x = b.x0 + 13 + k * 26; lamp(x, b.z0 + .8, -Math.PI / 2); lamp(x, b.z1 - .8, Math.PI / 2); if (R() < .8) tree(x + 13 > b.x1 - 9 ? x - 9 : x + 13, b.z0 + 1.1, undefined, av); if (R() < .8) tree(x + 13 > b.x1 - 9 ? x - 9 : x + 13, b.z1 - 1.1, undefined, av); }
      for (let k = 0; k < 3; k++) { const z = b.z0 + 14 + k * 28; lamp(b.x0 + .8, z, Math.PI); lamp(b.x1 - .8, z, 0); if (R() < .7) tree(b.x0 + 1.1, z + 13 > b.z1 - 9 ? z - 9 : z + 13, undefined, av); if (R() < .7) tree(b.x1 - 1.1, z + 13 > b.z1 - 9 ? z - 9 : z + 13, undefined, av); }
      if (R() < .8) { const h = { x: b.x0 + 7 + R() * 4, z: b.z0 + .9, r: R() * 6 }; this.hydrants.push(h); this.addPost(h.x, h.z, .2); }
      this.signals.push({ x: b.x0 + .7, z: b.z0 + .7, yaw: Math.PI / 4 }, { x: b.x1 - .7, z: b.z1 - .7, yaw: -Math.PI * .75 }); this.addPost(b.x0 + .7, b.z0 + .7, .12); this.addPost(b.x1 - .7, b.z1 - .7, .12);
      if (b.type === 'P') for (let k = 0; k < 26; k++) { const x = lerp(b.x0 + 9, b.x1 - 9, R()), z = lerp(b.z0 + 9, b.z1 - 9, R()); if (Math.abs(x - (b.x0 + b.x1) / 2) < 5 || Math.abs(z - (b.z0 + b.z1) / 2) < 5 || (Math.abs(x - PY.x) < 21 && Math.abs(z - PY.z) < 21)) continue; tree(x, z, 8 + R() * 7); }
      if ('RSOT'.includes(b.type) && R() < .5) { const t = { x: b.x0 + 46, z: b.z1 - 1.5, yaw: 0 }; this.stops.push(t); this.addBox(t.x - 2.1, t.z - .75, t.x + 2.1, t.z - .5, 2.6); }
      if (b.type === 'G') { const cx = (b.x0 + b.x1) / 2; for (const [x, z] of [[b.x0 + 14, b.z0 + 24], [b.x1 - 14, b.z0 + 24], [b.x0 + 14, b.z1 - 14], [b.x1 - 14, b.z1 - 14]]) { this.masts.push({ x, z }); this.addPost(x, z, .3); } for (const x of [b.x0 + 9, b.x0 + 22, b.x1 - 22, b.x1 - 9]) tree(x, b.z0 + 7.5, 9, 'tree'); for (let k = 0; k < 7; k++) if (k !== 3) tree(b.x0 + 10 + k * 14, b.z1 - 7, 9, 'palm'); for (const [a, c] of [[b.x0 + 6, cx - 12], [cx + 12, b.x1 - 6]]) { this.walls.push({ x0: a, x1: c, z: b.z0 + 10.5 }); this.addBox(a, b.z0 + 10.25, c, b.z0 + 10.75, .75); } }
    }
    // ring road lamps: outer edge
    const L = new Loop(-RING.x - 10.5, -RING.z - 10.5, RING.x + 10.5, RING.z + 10.5, RING.r + 10.5, 10, 10); let d = 0; L.pts.forEach((p, i) => { d += 2; if (d >= 36) { d = 0; lamp(p[0], p[1], p[2] + Math.PI / 2); } });
    // parked cars: the car park and the plaza
    this.parked = []; for (const b of this.blocks) if (b.type === 'L' || b.type === 'G') { const rows = b.type === 'L' ? [b.z0 + 13, b.z1 - 13] : [b.z0 + 15]; for (const z of rows) for (let x = b.x0 + 14; x < b.x1 - 12; x += 3.1) if (R() < (b.type === 'L' ? .55 : .35) && !(b.type === 'G' && Math.abs(x - (b.x0 + b.x1) / 2) < 22)) { const c = { x, z, yaw: Math.PI / 2 * (R() < .5 ? 1 : -1), kind: Math.floor(R() * 4), col: Math.floor(R() * 9) }; this.parked.push(c); this.addBox(x - .95, z - 2.35, x + .95, z + 2.35, 1.4); } }
  }
  _props() { // small things on the pavements; the solid ones stop a bike
    const R = mulberry(61), near = (x, z) => this.grid.get(Math.floor(x / 24) * 4096 + Math.floor(z / 24))?.some(q => q.c && Math.hypot(q.x - x, q.z - z) < 1.7 || !q.c && !q.ramp && x > q.x0 - .5 && x < q.x1 + .5 && z > q.z0 - .5 && z < q.z1 + .5); this.props = { bin: [], bench: [], planter: [], meter: [], cafe: [] };
    const add = (k, x, z, r, solid) => { if (near(x, z)) return; this.props[k].push({ x, z, r, v: R() }); if (solid) this.addPost(x, z, solid); };
    for (const b of this.blocks) { if ('JK'.includes(b.type)) continue; const side = (x, z, r) => { const u = R(); if (u < .22) add('bin', x, z, r, .3); else if (u < .42) add('bench', x, z, r, .55); else if (u < .60) add('planter', x, z, r, .6); else if (u < .80) add('meter', x, z, r, .1); };
      for (let x = b.x0 + 8; x < b.x1 - 7; x += 5.5) { side(x, b.z0 + 1.15, 0); side(x, b.z1 - 1.15, Math.PI); } for (let z = b.z0 + 8; z < b.z1 - 7; z += 5.5) { side(b.x0 + 1.15, z, Math.PI / 2); side(b.x1 - 1.15, z, -Math.PI / 2); } }
    for (const b of this.buildings) if (b.shop && b.z0 - b.b.z0 < 5 && R() < .45) { const x = lerp(b.x0 + 2, b.x1 - 2, R()); for (const o of [-1.1, 1.1]) add('cafe', x + o, b.z0 - 1.1, R() * 6, .35); }
  }
  _loops() { // every loop only turns right around its own set of blocks, so streams never cross
    const R = mulberry(17), used = new Set(), key = (i, j) => i * 10 + j; this.loops = []; const sizes = [[2, 2], [2, 1], [1, 2], [1, 1]];
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { if (used.has(key(i, j))) continue; const S = sizes.slice().sort(() => R() - .6); for (const [w, h] of S.concat([[1, 1]])) { let ok = i + w <= NX && j + h <= NZ; for (let a = 0; a < w && ok; a++) for (let b = 0; b < h; b++) if (used.has(key(i + a, j + b))) ok = false; if (!ok) continue; for (let a = 0; a < w; a++) for (let b = 0; b < h; b++) used.add(key(i + a, j + b)); const o = 5.4, l = new Loop(X0 + i * BX + o, Z0 + j * BZ + o, X0 + (i + w) * BX - o, Z0 + (j + h) * BZ - o, 6.5, 12.5, 5.2); l.n = Math.max(1, Math.round(l.T / 14)); this.loops.push(l); break; } }
    const r = RING, a = new Loop(-r.x - 6, -r.z - 6, r.x + 6, r.z + 6, r.r + 6, 21, 19, true), b = new Loop(-r.x + 6, -r.z + 6, r.x - 6, r.z - 6, r.r - 6, 21, 18); a.n = 20; b.n = 20; a.ring = b.ring = 1; this.loops.push(a, b); // right-hand traffic both ways
  }

  // --- geometry queries ---
  base(x, z) { const d = ringD(x, z), dip = smooth(-330, -400, z) * (3.2 + 2.6 * Math.sin(x / 95)); if (d < 12) return dip; const south = smooth(60, 330, z), e = d - 12; return dip + lerp(smooth(4, 170, e) * (18 + fbm(x / 150 + 7, z / 150, 4) * 95) + (fbm(x / 17, z / 17, 2) - .4) * 2 * smooth(3, 20, e) + ridged(x, z) * smooth(50, 230, e), -smooth(14, 60, e) * 9, south); }
  // which strip are we on: distance to the nearest street centre in each direction
  locate(x, z, _h, o = {}) {
    o.i = 0; o.s = 0; o.d = ringD(x, z); const i = Math.round((x - X0) / BX), j = Math.round((z - Z0) / BZ), dx = x - (X0 + i * BX), dz = z - (Z0 + j * BZ), inG = x > X0 - HALF && x < X1 + HALF && z > Z0 - HALF && z < Z1 + HALF;
    o.vs = i >= 0 && i <= NX && ((z > Z0 - HALF && z < Z1 + HALF) || (NS.includes(i) && o.d < 0)); o.hs = j >= 0 && j <= NZ && ((x > X0 - HALF && x < X1 + HALF) || (EW.includes(j) && o.d < 0)); o.ad = o.vs ? Math.abs(dx) : 1e3; o.bd = o.hs ? Math.abs(dz) : 1e3; o.dx = dx; o.dz = dz; o.inG = inG; o.ii = i; o.jj = j; o.lat = Math.min(o.ad, o.bd, Math.abs(o.d)); o.k = 0; o.tx = 1; o.tz = 0; return o;
  }
  paved(o) { return o.ad < HALF || o.bd < HALF || Math.abs(o.d) < RING.half; }
  block(x, z) { const i = Math.floor((x - X0) / BX), j = Math.floor((z - Z0) / BZ); return i >= 0 && j >= 0 && i < NX && j < NZ ? this.blocks[j * NX + i] : null; }
  rough(o) { if (o.inG) { const b = o.b; if (!b || b.type !== 'P') return 0; return o.ad > 12 && o.bd > 12 && !o.path ? 1 : 0; } const e = Math.min(o.ad - HALF, o.bd - HALF, Math.abs(o.d) - RING.half); return smooth(.2, 2, e); }
  height(x, z, o) {
    const bs = this.base(x, z); let y = bs; if (o.inG) { const b = o.b = this.block(x, z); if (b) { const e = Math.min(o.ad, o.bd) - HALF; y += .13 * smooth(-.1, 1.1, e); if (b.type === 'P') { const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2; o.path = Math.abs(x - cx) < 2 || Math.abs(z - cz) < 2; } } }
    const g = this.grid.get(Math.floor(x / 24) * 4096 + Math.floor(z / 24)); if (g) for (const q of g) if (q.ramp) { const h = this.rampH(q.ramp, x, z); if (h > 0) y = Math.max(y, bs + h); } return y;
  }
  rampH(r, x, z) { const dx = x - r.x, dz = z - r.z, u = dx * r.c + dz * r.s + r.l / 2, w = -dx * r.s + dz * r.c; if (u < 0 || u > r.l || Math.abs(w) > r.w / 2) return -1; return lerp(r.h0, r.h1, Math.pow(u / r.l, r.curve)); }
  guide(o, yaw, v, sim) { // settle along the street you are roughly pointing down
    if (sim && sim.y > .6 + this.base(sim.x, sim.z)) return null; let best = null; const tr = (h, off, w, ff = 0) => { let dh = wrap(h - yaw); if (Math.abs(dh) > Math.PI / 2) dh = wrap(dh + Math.PI); if (Math.abs(dh) < .42 && (!best || Math.abs(dh) < Math.abs(best.dh))) best = { dh, lat: 0, ff, k: w }; };
    if (Math.abs(o.d) < RING.half + 1) { const x = sim.x, z = sim.z, a = Math.abs(x) - (RING.x - RING.r), b = Math.abs(z) - (RING.z - RING.r); let gx = 0, gz = 0, R = 0; if (a > 0 && b > 0) { const l = Math.hypot(a, b); gx = Math.sign(x) * a / l; gz = Math.sign(z) * b / l; R = l; } else if (a > b) gx = Math.sign(x); else gz = Math.sign(z); const h = Math.atan2(gx, -gz); const cw = Math.abs(wrap(h - yaw)) < Math.PI / 2 ? 1 : -1; tr(h, 0, 1, R ? cw * Math.atan(v * v / R / 9.81) : 0); if (best) return best; }
    if (o.ad < HALF + 3) tr(Math.PI / 2, 0, .8); if (o.bd < HALF + 3) tr(0, 0, .8); return best;
  }
  solid(x, z, r, o, y = 0) {
    if (o && o.d > 150) { const a = Math.atan2(z, x); return { nx: -Math.cos(a), nz: -Math.sin(a), pen: Math.min(2, o.d - 150), soft: 1 }; }
    const g = this.grid.get(Math.floor(x / 24) * 4096 + Math.floor(z / 24)); let hit = null; if (g) for (const q of g) {
      if (q.c) { const dx = x - q.x, dz = z - q.z, d = Math.hypot(dx, dz), m = q.r + r; if (d < m && y < 6) hit = { nx: dx / (d || 1), nz: dz / (d || 1), pen: m - d, soft: 0 }; }
      else if (q.ramp) { const k = q.ramp; const dx = x - k.x, dz = z - k.z, u = dx * k.c + dz * k.s + k.l / 2, w = -dx * k.s + dz * k.c, e = r * .6; if (u < 0 || u > k.l + e || Math.abs(w) > k.w / 2 + e) continue; const h = lerp(k.h0, k.h1, Math.pow(Math.min(1, u / k.l), k.curve)); if (h - (y - this.base(x, z)) < .55) continue; const pb = k.l + e - u, ps = k.w / 2 + e - Math.abs(w); if (k.h0 > 0 && u < 1) hit = { nx: -k.c, nz: -k.s, pen: u, soft: 0 }; else if (pb < ps) hit = { nx: k.c, nz: k.s, pen: pb, soft: 0 }; else { const s = Math.sign(w); hit = { nx: -k.s * s, nz: k.c * s, pen: ps, soft: 0 }; } }
      else if (x > q.x0 - r && x < q.x1 + r && z > q.z0 - r && z < q.z1 + r && y < q.h) { const a = x - q.x0 + r, b = q.x1 + r - x, c = z - q.z0 + r, d = q.z1 + r - z, m = Math.min(a, b, c, d); hit = m === a ? { nx: -1, nz: 0, pen: a } : m === b ? { nx: 1, nz: 0, pen: b } : m === c ? { nx: 0, nz: -1, pen: c } : { nx: 0, nz: 1, pen: d }; hit.soft = 0; }
    } return hit;
  }
  blocked(x, z, y) { const g = this.grid.get(Math.floor(x / 24) * 4096 + Math.floor(z / 24)); if (g) for (const q of g) if (!q.c && !q.ramp && q.h > 3 && y < q.h && x > q.x0 - .3 && x < q.x1 + .3 && z > q.z0 - .3 && z < q.z1 + .3) return true; return false; }
  at() { return { ...this.spawn, y: 0 }; }
  respawn(b) { return this.toRoad(b.x, b.z, b.yaw); }
  toRoad(x, z, yaw = 0) { // nearest free spot on a street, facing along it
    const o = this.locate(x, z, 0, {}); if (o.d > -40 && !o.inG) { const cx = clamp(x, -RING.x + RING.r, RING.x - RING.r), cz = clamp(z, -RING.z + RING.r, RING.z - RING.r), dx = x - cx, dz = z - cz, l = Math.hypot(dx, dz) || 1; let px, pz; if (dx && dz) { px = cx + dx / l * (RING.r - 2); pz = cz + dz / l * (RING.r - 2); } else if (dx) { px = Math.sign(dx) * (RING.x - 2); pz = z; } else { px = x; pz = Math.sign(z) * (RING.z - 2); } const h = Math.atan2(px - cx || 0, -(pz - cz) || 0), q = Math.abs(wrap(h - yaw)) < Math.PI / 2 ? h : h + Math.PI; return { x: px, z: pz, yaw: q, y: 0 }; }
    const i = clamp(Math.round((x - X0) / BX), 0, NX), j = clamp(Math.round((z - Z0) / BZ), 0, NZ), sx = X0 + i * BX, sz = Z0 + j * BZ; const v = Math.abs(x - sx) < Math.abs(z - sz); if (v) { const s = Math.sin(yaw) >= 0 ? 1 : -1; return { x: sx - 2 * s, z: clamp(z, Z0, Z1), yaw: s * Math.PI / 2, y: 0 }; } const s = Math.cos(yaw) >= 0 ? 1 : -1; return { x: clamp(x, X0, X1), z: sz + 2 * s, yaw: s > 0 ? 0 : Math.PI, y: 0 };
  }
  // map outline for the minimap
  streets() { const a = []; for (let i = 0; i <= NX; i++) { const o = NS.includes(i); a.push([X0 + i * BX, o ? -RING.z : Z0, X0 + i * BX, o ? RING.z : Z1]); } for (let j = 0; j <= NZ; j++) { const o = EW.includes(j); a.push([o ? -RING.x : X0, Z0 + j * BZ, o ? RING.x : X1, Z0 + j * BZ]); } return a; }
}
export { NS, EW };
