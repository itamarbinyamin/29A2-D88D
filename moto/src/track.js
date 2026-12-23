// The circuit and the terrain around it. Everything here is deterministic, so
// every player in a room rides exactly the same world.
export const ROAD_HALF = 5.6;      // asphalt half width, metres
export const RAIL_AT = 8.0;        // lateral distance of guard rails
export const WORLD = 2700;         // terrain square side
const STEP = 2;                    // metres between road samples

// x, z, height. Coastal straight -> forest climb -> hairpins -> summit -> cliff descent.
const CP = [
  [-520, 800, 9], [-300, 838, 9], [-60, 850, 9], [180, 842, 10], [400, 800, 14],
  [570, 700, 22], [600, 560, 31], [500, 460, 39], [400, 380, 46], [410, 270, 53],
  [530, 200, 60], [680, 160, 67], [780, 60, 75], [770, -90, 84], [660, -170, 91],
  [540, -130, 97], [430, -70, 103], [320, -110, 109], [300, -230, 115], [400, -330, 121],
  [480, -450, 126], [420, -590, 129], [260, -650, 128], [90, -610, 124], [-30, -500, 118],
  [-60, -370, 111], [-160, -270, 104], [-290, -280, 97], [-390, -380, 90], [-500, -480, 83],
  [-650, -500, 74], [-770, -400, 65], [-790, -250, 56], [-710, -130, 48], [-600, -40, 41],
  [-590, 90, 34], [-690, 190, 28], [-820, 290, 22], [-860, 440, 17], [-810, 600, 12], [-690, 730, 9.5],
];

export function mulberry(a) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
function hash2(x, y) { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; }
export function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y); let u = x - xi, v = y - yi; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export const fbm = (x, y, o = 4) => { let s = 0, a = .5, f = 1; for (let i = 0; i < o; i++) { s += a * noise(x * f + i * 17.3, y * f - i * 9.1); a *= .5; f *= 2.03; } return s; };
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
export const lerp = (a, b, t) => a + (b - a) * t;

function catmull(p0, p1, p2, p3, t) { // centripetal
  const d = (a, b) => Math.sqrt(Math.hypot(a[0] - b[0], a[1] - b[1]));
  const t0 = 0, t1 = d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3); const u = t1 + (t2 - t1) * t;
  const L = (a, b, ta, tb) => a.map((v, i) => (tb - u) / (tb - ta) * v + (u - ta) / (tb - ta) * b[i]);
  const A1 = L(p0, p1, t0, t1), A2 = L(p1, p2, t1, t2), A3 = L(p2, p3, t2, t3);
  return L(L(A1, A2, t0, t2), L(A2, A3, t1, t3), t1, t2);
}

export class Track {
  constructor() {
    const raw = [], n = CP.length;
    for (let i = 0; i < n; i++) for (let k = 0; k < 60; k++)
      raw.push(catmull(CP[(i + n - 1) % n], CP[i], CP[(i + 1) % n], CP[(i + 2) % n], k / 60));
    const cum = [0];
    for (let i = 1; i <= raw.length; i++) cum.push(cum[i - 1] + Math.hypot(raw[i % raw.length][0] - raw[i - 1][0], raw[i % raw.length][1] - raw[i - 1][1]));
    this.length = cum[raw.length];
    const N = this.n = Math.round(this.length / STEP); this.step = this.length / N;
    this.x = new Float32Array(N); this.z = new Float32Array(N); this.y = new Float32Array(N);
    this.tx = new Float32Array(N); this.tz = new Float32Array(N); this.k = new Float32Array(N); this.bank = new Float32Array(N); this.slope = new Float32Array(N);
    let j = 0;
    for (let i = 0; i < N; i++) {
      const s = i * this.step; while (cum[j + 1] < s) j++;
      const f = (s - cum[j]) / (cum[j + 1] - cum[j]), a = raw[j], b = raw[(j + 1) % raw.length];
      this.x[i] = lerp(a[0], b[0], f); this.z[i] = lerp(a[1], b[1], f); this.y[i] = lerp(a[2], b[2], f);
    }
    this._blur(this.x, 9); this._blur(this.z, 9); this._blur(this.y, 26);
    for (let i = 0; i < N; i++) this.y[i] += 1.1 * Math.sin(i * this.step / 61) * Math.sin(i * this.step / this.length * Math.PI) ** 2;
    const ang = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const a = (i + N - 1) % N, b = (i + 1) % N; const dx = this.x[b] - this.x[a], dz = this.z[b] - this.z[a], l = Math.hypot(dx, dz);
      this.tx[i] = dx / l; this.tz[i] = dz / l; ang[i] = Math.atan2(dz, dx); this.slope[i] = (this.y[b] - this.y[a]) / l;
    }
    // curvature > 0 : the road turns right (clockwise seen from above, x east, z south)
    for (let i = 0; i < N; i++) { let d = ang[(i + 1) % N] - ang[(i + N - 1) % N]; d = Math.atan2(Math.sin(d), Math.cos(d)); this.k[i] = d / (2 * this.step); }
    this._blur(this.k, 6);
    for (let i = 0; i < N; i++) this.bank[i] = clamp(this.k[i] * 5, -.085, .085);
    this._blur(this.bank, 12);
    // spatial hash for "nearest road" lookups
    this.cell = 48; this.grid = new Map();
    for (let i = 0; i < N; i++) { const key = this._key(this.x[i], this.z[i]); let g = this.grid.get(key); if (!g) this.grid.set(key, g = []); g.push(i); }
    // target speed profile (used for the corner hints and the AI)
    this.vmax = new Float32Array(N);
    for (let i = 0; i < N; i++) this.vmax[i] = Math.min(88, Math.sqrt(9.81 * 1.0 / Math.max(1e-4, Math.abs(this.k[i]))));
    for (let p = 0; p < 2; p++) for (let i = N - 1; i >= 0; i--) { const nx = this.vmax[(i + 1) % N]; this.vmax[i] = Math.min(this.vmax[i], Math.sqrt(nx * nx + 2 * 7.2 * this.step)); }
    this._rails();
  }
  _blur(a, r) { const N = a.length, o = Float32Array.from(a); // triangular, closed loop
    for (let i = 0; i < N; i++) { let s = 0, w = 0; for (let d = -r; d <= r; d++) { const q = r + 1 - Math.abs(d); s += o[(i + d + N) % N] * q; w += q; } a[i] = s / w; } }
  _key(x, z) { return Math.floor(x / this.cell) * 4096 + Math.floor(z / this.cell); }
  // nearest sample index; hint makes it O(1) while riding
  nearest(x, z, hint = -1) {
    const N = this.n; let best = 1e18, bi = -1;
    if (hint >= 0) {
      for (let d = -25; d <= 25; d++) { const i = (hint + d + N) % N, e = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2; if (e < best) { best = e; bi = i; } }
      if (best < 45 * 45) return bi; best = 1e18; bi = -1;
    }
    const cx = Math.floor(x / this.cell), cz = Math.floor(z / this.cell);
    for (let r = 1; r <= 3 && best > ((r - 1) * this.cell) ** 2; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
      const g = this.grid.get((cx + a) * 4096 + cz + b); if (g) for (const i of g) { const e = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2; if (e < best) { best = e; bi = i; } } }
    return bi;
  }
  // position relative to the road: continuous s, signed lateral offset (right positive), road height there
  locate(x, z, hint = -1, out = {}) {
    let i = this.nearest(x, z, hint); out.i = i; if (i < 0) { out.lat = 1e3; return out; }
    const N = this.n; let ds = (x - this.x[i]) * this.tx[i] + (z - this.z[i]) * this.tz[i];
    let a = i, f = ds / this.step; if (f < 0) { a = (i + N - 1) % N; f += 1; } f = clamp(f, 0, 1); const b = (a + 1) % N;
    const px = lerp(this.x[a], this.x[b], f), pz = lerp(this.z[a], this.z[b], f); let tx = lerp(this.tx[a], this.tx[b], f), tz = lerp(this.tz[a], this.tz[b], f);
    out.lat = (x - px) * -tz + (z - pz) * tx; out.s = (a + f) * this.step; out.tx = tx; out.tz = tz; out.bank = lerp(this.bank[a], this.bank[b], f);
    out.k = lerp(this.k[a], this.k[b], f); out.y = lerp(this.y[a], this.y[b], f); out.slope = lerp(this.slope[a], this.slope[b], f); out.px = px; out.pz = pz; return out;
  }
  roadY(l) { // height of the paved surface + shoulder for a located point
    const e = clamp(l.lat, -9, 9); return l.y - l.bank * e - .02 * Math.max(0, Math.abs(l.lat) - ROAD_HALF);
  }
  // natural terrain, ignoring the road
  wild(x, z) {
    const r = Math.hypot(x * .97, z * 1.02) + (fbm(x / 420 + 9, z / 420 + 4, 3) - .45) * 330;
    const isl = smooth(1075, 800, r) * (1 - smooth(862, 925, z + (noise(x / 70, 3.7) - .5) * 50)) * smooth(-945, -880, x + (noise(z / 80, 8.2) - .5) * 40);
    const ridge = 1 - Math.abs(2 * fbm(x / 520 + 31, z / 520 - 7, 4) - .95);
    let h = -14 + isl * 24 + smooth(950, 200, r) * 105 + isl * (ridge * ridge * 120 - 26) + isl * (fbm(x / 90, z / 90, 4) - .45) * 26;
    return h;
  }
  height(x, z, l) {
    l = l || this.locate(x, z, -1, this._tmp || (this._tmp = {})); const w = this.wild(x, z), bn = (fbm(x / 11, z / 11, 3) - .45) * 1.6, crag = (fbm(x / 34 + 5, z / 34, 3) - .45) * 15; if (l.i < 0) return w + bn + crag * smooth(4, 14, w);
    const d = Math.abs(l.lat), dd = Math.hypot(x - this.x[l.i], z - this.z[l.i]); const D = Math.max(d, dd * .98 - 2);
    const ry = this.roadY(l); if (D <= 9) return ry;
    // blend over nearby road samples so hairpins do not create steps
    let sw = 0, sy = 0; const cx = Math.floor(x / this.cell), cz = Math.floor(z / this.cell);
    if (D > 16) { for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { const g = this.grid.get((cx + a) * 4096 + cz + b); if (g) for (let q = 0; q < g.length; q += 4) { const i = g[q], e = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2, ww = 1 / (e * e); sw += ww; sy += ww * this.y[i]; } } }
    const by = sw ? lerp(ry, sy / sw, smooth(16, 30, D)) : ry;
    const up = w > by; const t = smooth(9, up ? 62 : 85, D); // cut slopes are steeper than fills
    const bump = bn * smooth(9, 22, D) + crag * smooth(15, 52, D) * smooth(4, 14, w);
    return lerp(by, w, up ? t * .75 + .25 * t * t : t) + bump;
  }
  // --- what the bike physics asks of a map ---
  sea = .3;
  rough(l) { return smooth(ROAD_HALF, ROAD_HALF + 1.8, Math.abs(l.lat)); }
  guide(l, yaw, v) { let dh = Math.atan2(l.tz, l.tx) - yaw; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); if (Math.cos(dh) < .5 || Math.abs(l.lat) > 9) return null; const i = this.at(l.s + v * .32).i; return { dh, lat: l.lat, ff: Math.atan(v * v * this.k[i] / 9.81) }; }
  solid(x, z, r, l) { const a = Math.abs(l.lat), side = Math.sign(l.lat), lim = RAIL_AT - .04 - r, w = this.world, bar = w?.barS && l.s > w.barS[0] && l.s < w.barS[1];
    if (l.i >= 0 && a > lim && a < lim + 2.6 && ((side > 0 ? this.railR : this.railL)[l.i] || bar)) return { nx: l.tz * side, nz: -l.tx * side, pen: a - lim, soft: 0 }; return a > 9 && w ? w.obstacle(x, z, r) : null; }
  respawn(b) { return this.at(b.s, clamp(b.loc.lat, -2.5, 2.5) * .5); }
  _rails() { // guard rails: outside of real corners, and wherever the ground falls away
    const N = this.n; this.railL = new Uint8Array(N); this.railR = new Uint8Array(N);
    for (let i = 0; i < N; i++) for (const side of [-1, 1]) {
      let need = this.k[i] * side < -.0065;
      const px = this.x[i] - this.tz[i] * side * 30, pz = this.z[i] + this.tx[i] * side * 30;
      if (this.height(px, pz) < this.y[i] - 5.5) need = true;
      if (need) for (let d = -10; d <= 10; d++) (side > 0 ? this.railR : this.railL)[(i + d + N) % N] = 1;
    }
    for (const r of [this.railL, this.railR]) { // drop tiny gaps
      for (let i = 0; i < N; i++) if (r[i] && !r[(i + 1) % N]) { let g = 1; while (g < 30 && !r[(i + g) % N]) g++; if (g < 30) for (let q = 1; q < g; q++) r[(i + q) % N] = 1; } }
  }
  at(s, lat = 0) { s = ((s % this.length) + this.length) % this.length; const f = s / this.step, a = Math.floor(f) % this.n, b = (a + 1) % this.n, t = f - Math.floor(f);
    const tx = lerp(this.tx[a], this.tx[b], t), tz = lerp(this.tz[a], this.tz[b], t);
    const x = lerp(this.x[a], this.x[b], t) - tz * lat, z = lerp(this.z[a], this.z[b], t) + tx * lat; return { x, z, tx, tz, i: a, y: lerp(this.y[a], this.y[b], t) - lerp(this.bank[a], this.bank[b], t) * lat, yaw: Math.atan2(tz, tx) }; }
}
export const START_S = 420; // start line, on the coastal straight
