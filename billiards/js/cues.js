// The cues. One turned shape, and for each cue a skin that is painted here: its colours, and beside them how rough and
// how metallic every spot is. The wood is the scanned maple and mahogany of the table. Tip at 0, butt end at LENGTH.
import * as T from '../vendor/three.js';
import { decode, partsOf } from './design.js';

export const LENGTH = 1.45;
const S = { tip: 0.010, ferrule: 0.032, shaft: 0.730, collar: 0.760, fore: 1.060, wrap: 1.300, sleeve: 1.420 };
// distance from the tip, radius, both in millimetres
const PROFILE = [[0, 0], [0.5, 2.4], [1.6, 4.3], [3.4, 5.6], [6, 6.15], [10, 6.25], [10.2, 6.3], [32, 6.4], [120, 6.55], [260, 6.8], [420, 7.8], [560, 9.0], [729, 10.4], [730, 10.9], [738, 10.95], [739, 10.6], [751, 10.7], [752, 11.05], [760, 11.05], [761, 10.8],
  [860, 11.4], [960, 12.0], [1052, 12.5], [1053, 12.85], [1060, 12.85], [1061, 12.75], [1180, 13.3], [1299, 13.8], [1300, 14.1], [1308, 14.1], [1309, 13.9], [1410, 14.4], [1411, 14.75], [1420, 14.75], [1421, 14.3], [1442, 14.2], [1448, 12.8], [1450, 9.5], [1450.1, 0]];

// The skins are painted on a cue of ordinary proportions, half of it plain shaft. But a player looks along the cue from
// behind, and of such a cue sees nothing but the shaft. So on the cue itself the painted part begins close to the tip.
// WARP: pairs of where it is painted, where it is on the cue, in metres.
const WARP = [[0, 0], [S.ferrule, S.ferrule], [S.shaft, 0.200], [S.collar, 0.235], [S.fore, 0.760], [S.wrap, 1.240], [LENGTH, LENGTH]];
const piece = (v, i) => { let k = 0; while (k < WARP.length - 2 && v > WARP[k + 1][i]) k++; return k; }, along = (v, i, o) => { const a = WARP[piece(v, i)], b = WARP[piece(v, i) + 1]; return a[o] + (v - a[i]) / (b[i] - a[i]) * (b[o] - a[o]); };
const real = y => along(y, 0, 1), painted = y => along(y, 1, 0), stretch = y => { const k = piece(y, 0); return (WARP[k + 1][1] - WARP[k][1]) / (WARP[k + 1][0] - WARP[k][0]); };
const taper = y => { const k = Math.max(0, y - S.ferrule); return 0.0064 + (k < 0.698 ? k / 0.698 * 0.0045 : 0.0045 + (k - 0.698) / 0.69 * 0.0038); };        // how thick a cue is, y metres from the tip
const thick = y => taper(real(y));

let shape;
function geometry() {
  if (shape) return shape; const turned = PROFILE.map(([y, r]) => y <= 32 ? [y, r, y] : [real(y / 1000) * 1000, r * taper(real(y / 1000)) / taper(y / 1000), y]);
  const N = 36, n = turned.length, pos = [], nor = [], uv = [], ix = [];
  turned.forEach(([y, r, at], i) => {
    const a = turned[Math.max(0, i - 1)], b = turned[Math.min(n - 1, i + 1)], dy = b[0] - a[0], dr = b[1] - a[1], l = Math.hypot(dy, dr) || 1;
    for (let k = 0; k <= N; k++) { const t = k / N * 2 * Math.PI; pos.push(r / 1000 * Math.cos(t), y / 1000, r / 1000 * Math.sin(t)); nor.push(dy / l * Math.cos(t), -dr / l, dy / l * Math.sin(t)); uv.push(k / N, Math.min(1, at / 1000 / LENGTH)); }
  });
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < N; k++) { const a = i * (N + 1) + k, b = a + N + 1; ix.push(a, b, a + 1, b, b + 1, a + 1); }
  shape = new T.BufferGeometry(); shape.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3)); shape.setAttribute('normal', new T.BufferAttribute(new Float32Array(nor), 3)); shape.setAttribute('uv', new T.BufferAttribute(new Float32Array(uv), 2)); shape.setIndex(ix); return shape;
}

// ---- painting ----------------------------------------------------------------------

// Across: 0 to 1 is once round the cue. Along: metres from the tip.
class Painter {
  constructor(images, k = 1) {
    this.im = images; this.W = Math.round(384 * k); this.H = Math.round(4096 * k); const make = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d'); };
    this.c = make(this.W, this.H); this.m = make(this.W >> 1, this.H >> 1); this.c.scale(this.W, this.H / LENGTH); this.m.scale(this.W >> 1, (this.H >> 1) / LENGTH); this.seed = 7;
  }
  rnd() { this.seed = this.seed * 48271 % 2147483647; return this.seed / 2147483647; }
  // rough and metal, both 0 to 1, into the second picture
  both(f, color, rough, metal = 0) { this.c.fillStyle = this.c.strokeStyle = color; f(this.c); if (rough !== null) { this.m.fillStyle = this.m.strokeStyle = `rgb(0,${Math.round(rough * 255)},${Math.round(metal * 255)})`; f(this.m); } }
  band(a, b, color, rough = 0.3, metal = 0) { this.both(g => g.fillRect(0, a, 1, b - a), color, rough, metal); }
  // the scan, grain along the cue; tint multiplies it, light adds
  wood(a, b, kind, tint = '#fff', { light = 0, rough = 0.28, at = 0.2, wide = 0.07 } = {}) {
    const im = this.im[kind], g = this.c, w = im.width, h = im.height;
    for (let k = 0; k < WARP.length - 1; k++) {                // each piece of the cue with grain of the same size
      const from = Math.max(a, WARP[k][0]), to = Math.min(b, WARP[k + 1][0]); if (from >= to) continue; const l = 0.5 / stretch((from + to) / 2); g.save(); g.beginPath(); g.rect(0, from, 1, to - from); g.clip();
      for (const side of [0, 1]) for (let y = from; y < to; y += l) { g.save(); g.translate(side ? 1 : 0, y); g.scale(side ? -1 : 1, 1); g.transform(0, 1, 1, 0, 0, 0); g.drawImage(im, 0, h * at, w, h * wide, 0, 0, l * 1.002, 0.5); g.restore(); }
      g.restore();
    }
    g.save(); g.beginPath(); g.rect(0, a, 1, b - a); g.clip(); g.globalCompositeOperation = 'multiply'; g.fillStyle = tint; g.fillRect(0, a, 1, b - a); if (light) { g.globalCompositeOperation = 'screen'; g.fillStyle = `rgba(255,236,200,${light})`; g.fillRect(0, a, 1, b - a); }
    g.restore(); this.m.fillStyle = `rgb(0,${Math.round(rough * 255)},0)`; this.m.fillRect(0, a, 1, b - a);
  }
  // rings: a list of [width in mm, colour, rough, metal] from `a` on
  rings(a, list) { for (const [mm, color, rough, metal] of list) { this.band(a, a + mm / 1000 + 0.0002, color, rough, metal); a += mm / 1000; } return a; }
  // n points that rise from b towards the tip, up to a, as on a spliced cue. shift: turn by this part of a point.
  points(a, b, n, color, { shift = 0, wide = 1, rough = 0.2, metal = 0, round = false } = {}) {
    for (let k = -1; k <= n; k++) { const x = (k + 0.5 + shift) / n, w = wide / n / 2; this.both(g => { g.beginPath(); g.moveTo(x - w, b); if (round) { g.bezierCurveTo(x - w * 0.9, a + (b - a) * 0.35, x - w * 0.55, a, x, a); g.bezierCurveTo(x + w * 0.55, a, x + w * 0.9, a + (b - a) * 0.35, x + w, b); } else { g.lineTo(x, a); g.lineTo(x + w, b); } g.closePath(); g.fill(); }, color, rough, metal); }
  }
  // a small sign, `size` mm: f draws it in a square from -1 to 1 with the same scale both ways
  sign(x, y, size, f, color, rough = 0.2, metal = 0, r = 0.0125) {
    const across = size / 1000 / (2 * Math.PI * r), high = size / 2000 * thick(y) / r / stretch(y); for (const ox of [-1, 0, 1]) this.both(g => { g.save(); g.translate(x + ox, y); g.scale(across / 2, high); f(g); g.restore(); }, color, rough, metal);
  }
  linen(a, b, one, two) {      // wound thread: two colours, broken up
    this.band(a, b, one, 0.75); const step = 0.0007; for (let y = a; y < b; y += step) for (let x = this.rnd() * 0.04; x < 1; x += 0.03 + this.rnd() * 0.06) { this.c.fillStyle = this.rnd() < 0.5 ? two : one; this.c.globalAlpha = 0.45 + this.rnd() * 0.5; this.c.fillRect(x, y, 0.012 + this.rnd() * 0.03, step * 0.8); } this.c.globalAlpha = 1;
    for (let y = a; y < b; y += step * 2) { this.c.fillStyle = 'rgba(0,0,0,.20)'; this.c.fillRect(0, y, 1, step * 0.6); }
  }
  leather(a, b, tint, seam) {
    const im = this.im.leather, g = this.c; g.save(); g.beginPath(); g.rect(0, a, 1, b - a); g.clip(); for (let y = a; y < b; y += 0.09) for (const s of [0, 0.5]) g.drawImage(im, 0, 0, im.width, im.height, s, y, 0.502, 0.0905); g.globalCompositeOperation = 'multiply'; g.fillStyle = tint; g.fillRect(0, a, 1, b - a); g.restore(); this.m.fillStyle = 'rgb(0,150,0)'; this.m.fillRect(0, a, 1, b - a);
    if (seam) for (let y = a + 0.004; y < b - 0.003; y += 0.0052) for (const d of [-1, 1]) this.both(g => { g.lineWidth = 0.006; g.beginPath(); g.moveTo(0.5, y); g.lineTo(0.5 + d * 0.035, y + 0.0028); g.stroke(); }, seam, 0.5);
  }
  carbon(a, b, rough = 0.22, dark = 0) {      // 2 x 2 twill: threads that go over two and under two
    const n = 36, cell = 2 * Math.PI * thick((a + b) / 2) / 36 / stretch((a + b) / 2); for (let j = 0, y = a; y < b; y += cell, j++) for (let i = 0; i < n; i++) { const over = (i + j) % 4 < 2, v = (over ? 44 : 20) - dark + this.rnd() * 5; this.c.fillStyle = `rgb(${v},${v + 1},${v + 4})`; this.c.fillRect(i / n, y, 1 / n + 0.002, cell * 1.1); }
    this.m.fillStyle = `rgb(0,${Math.round(rough * 255)},40)`; this.m.fillRect(0, a, 1, b - a);
  }
  // clouds of colour: list of [colour, how many, size, how much]
  swirl(a, b, base, list, rough = 0.12) {
    this.band(a, b, base, rough); const g = this.c; g.save(); g.beginPath(); g.rect(0, a, 1, b - a); g.clip(); g.lineCap = 'round';
    for (const [color, n, size, alpha] of list) for (let k = 0; k < n; k++) { g.strokeStyle = color; g.globalAlpha = alpha * (0.4 + this.rnd() * 0.6); let x = this.rnd(), y = a + this.rnd() * (b - a), t = this.rnd() * 6.28; const w = size * (0.3 + this.rnd()); for (const ox of [-1, 0, 1]) { let px = x + ox, py = y, q = t; g.save(); g.lineWidth = w; g.beginPath(); g.moveTo(px, py); for (let i = 0; i < 6; i++) { q += Math.sin(k * 1.7 + i) * 0.8; const nx = px + Math.cos(q) * 0.16, ny = py + Math.sin(q) * 0.012; g.quadraticCurveTo(px + Math.cos(q + 1) * 0.06, py + Math.sin(q + 1) * 0.006, nx, ny); px = nx; py = ny; } g.stroke(); g.restore(); } }
    g.restore();
  }
  specks(a, b, n, color, size, alpha = 1) { const g = this.c; g.fillStyle = color; for (let k = 0; k < n; k++) { g.globalAlpha = alpha * (0.3 + this.rnd() * 0.7); const s = size * (0.4 + this.rnd()), x = this.rnd(), y = a + this.rnd() * (b - a); g.beginPath(); g.ellipse(x, y, s / 1000 / (2 * Math.PI * thick(y)), s / 1000 / stretch(y), 0, 0, 7); g.fill(); } g.globalAlpha = 1; }
}

// ---- signs --------------------------------------------------------------------------

const poly = (...p) => g => { g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fill(); };
const diamond = poly([0, -1], [0.55, 0], [0, 1], [-0.55, 0]), disc = g => { g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); };
const star = (n = 5, r = 0.42) => poly(...Array.from({ length: n * 2 }, (_, i) => { const a = i * Math.PI / n - Math.PI / 2, d = i % 2 ? r : 1; return [Math.cos(a) * d, Math.sin(a) * d]; }));
const crown = poly([-1, 0.7], [-1, -0.4], [-0.5, 0.05], [0, -0.85], [0.5, 0.05], [1, -0.4], [1, 0.7]);
const moon = p => g => { g.beginPath(); g.arc(0, 0, 1, -Math.PI / 2, Math.PI / 2); g.ellipse(0, 0, Math.abs(p), 1, 0, Math.PI / 2, -Math.PI / 2, p > 0); g.fill(); };
const scroll = g => { g.lineWidth = 0.15; g.lineCap = 'round'; for (const s of [-1, 1]) { g.save(); g.scale(s, 1); g.beginPath(); g.moveTo(0, 1); g.bezierCurveTo(0.1, 0.4, 0.95, 0.5, 0.9, -0.1); g.bezierCurveTo(0.85, -0.6, 0.25, -0.5, 0.35, -0.1); g.bezierCurveTo(0.4, 0.1, 0.6, 0.1, 0.62, -0.05); g.stroke(); g.beginPath(); g.moveTo(0, 0.55); g.bezierCurveTo(0.1, 0.1, 0.18, -0.4, 0, -1); g.stroke(); g.restore(); } };

const GOLD = ['#f0bd55', 0.18, 1], SILVER = ['#d9dadd', 0.16, 1], STEEL = ['#a9abb0', 0.25, 1], COPPER = ['#d07a48', 0.24, 1], BLACK = ['#0b0a0a', 0.2, 0], IVORY = ['#efe4c8', 0.25, 0], PEARL = ['#e9ecf2', 0.10, 0.25];
const ring = (mm, m) => [mm, ...m];
const nose = (p, tip, ferrule) => { p.band(0, S.tip, tip, 0.95); p.specks(0, 0.004, 60, '#ffffff', 0.5, 0.25); p.band(S.tip, S.ferrule, ...ferrule); p.band(S.ferrule - 0.0008, S.ferrule, '#0c0b0a', 0.3); };
const joint = (p, a, b = a) => { p.rings(S.shaft, [ring(8, a), ring(1.2, BLACK), ring(10, b), ring(1.2, BLACK), ring(9.6, a)]); };
const ends = (p, a, cap = BLACK) => { p.rings(S.fore - 0.008, [ring(3, a), ring(1.5, BLACK), ring(3.7, a)]); p.rings(S.wrap, [ring(3.2, a), ring(1.6, BLACK), ring(3.4, a)]); p.rings(S.sleeve - 0.010, [ring(4, a), ring(1.6, BLACK), ring(4.4, a)]); p.band(S.sleeve, S.sleeve + 0.014, ...cap); p.band(S.sleeve + 0.014, LENGTH, '#0c0b0b', 0.7); };
const around = (n, f) => { for (let k = 0; k < n; k++) f((k + 0.5) / n, k); };

const SKINS = {
  house(p) { nose(p, '#2f5f9e', IVORY); p.wood(S.ferrule, S.shaft, 'maple'); p.wood(S.collar, S.fore, 'sapele', '#c08a62'); p.band(S.fore, S.wrap, '#141212', 0.6); p.wood(S.wrap, S.sleeve, 'sapele', '#c08a62', { at: 0.6 }); joint(p, STEEL); ends(p, STEEL); },
  ash(p) {
    nose(p, '#3d6f7d', ['#d9a94e', 0.22, 1]); p.wood(S.ferrule, 1.20, 'maple', '#fff3dc', { light: 0.16, wide: 0.05 });
    for (let k = 0; k < 9; k++) for (const x of [0, 0.5, 1]) p.both(g => { const at = y => painted(y + k * 0.07); g.lineWidth = 0.006; g.globalAlpha = 0.5; for (const w of [0.10, 0.17]) for (const s of [-1, 1]) { g.beginPath(); g.moveTo(x, at(0.055)); for (let i = 1; i <= 8; i++) g.lineTo(x + s * w * (i / 8) ** 2.2, at(0.055 + 0.062 * i / 8)); g.stroke(); } g.globalAlpha = 1; }, '#7c5b33', null);
    p.points(0.93, 1.16, 4, '#c79a58', { round: true, wide: 1.08 }); p.points(0.94, 1.16, 4, '#5a1d16', { round: true, wide: 1.02 }); p.points(0.95, 1.16, 4, '#17100d', { round: true, wide: 0.95 }); p.band(1.16, S.sleeve, '#17100d', 0.2); p.sign(0.5, 1.345, 17, disc, ...GOLD); p.sign(0.5, 1.345, 13, disc, '#26170c', 0.4); p.sign(0.5, 1.345, 8, star(), ...GOLD); p.rings(S.sleeve - 0.004, [ring(5, GOLD)]); p.band(S.sleeve + 0.001, LENGTH, ...BLACK);
  },
  walnut(p) { nose(p, '#2f5f9e', IVORY); p.wood(S.ferrule, S.shaft, 'maple', '#ffeccb'); p.wood(S.collar, S.fore, 'sapele', '#7a6a58', { at: 0.4 }); p.points(0.86, S.fore, 4, '#e2c79a', { wide: 0.86 }); p.points(0.872, S.fore, 4, '#2a1c14', { wide: 0.74 }); p.linen(S.fore, S.wrap, '#e9e0cd', '#6b4a30'); p.wood(S.wrap, S.sleeve, 'sapele', '#7a6a58', { at: 0.4 }); joint(p, SILVER, IVORY); ends(p, SILVER); },
  week(p) {
    nose(p, '#26201d', ['#e8d9bd', 0.3, 0]); p.wood(S.ferrule, S.shaft, 'maple', '#c98f55', { at: 0.5 });
    const char = (a, b) => { p.band(a, b, '#120d0b', 0.45); for (let k = 0; k < 46; k++) { const x = p.rnd(), y = a + p.rnd() * (b - a); p.both(g => { g.lineCap = 'round'; for (const [w, al] of [[0.0065, 0.28], [0.0026, 0.75], [0.0009, 1]]) { g.lineWidth = w; g.globalAlpha = al; g.strokeStyle = w < 0.001 ? '#ffb45a' : '#b8390c'; g.beginPath(); g.moveTo(x, y); for (let i = 1; i < 5; i++) g.lineTo(x + Math.sin(k * 3.1 + i * 1.9) * 0.07, y + i * 0.0055); g.stroke(); } g.globalAlpha = 1; }, '#e0531a', null); } };
    char(S.collar, S.fore); p.leather(S.fore, S.wrap, '#4a2c20', '#c96f3a'); char(S.wrap, S.sleeve); joint(p, COPPER); ends(p, COPPER);
  },
  pro(p) {
    nose(p, '#2f5f9e', IVORY); p.wood(S.ferrule, S.shaft, 'maple', '#fff6e2', { light: 0.08 }); p.wood(S.collar, S.fore, 'maple', '#ffe9c4', { at: 0.7 });
    for (const [shift, top] of [[0.5, 0.885], [0, 0.80]]) { p.points(top, S.fore, 4, '#f4efe2', { shift, wide: 1.02 }); p.points(top + 0.009, S.fore, 4, '#a31c1c', { shift, wide: 0.95 }); p.points(top + 0.018, S.fore, 4, '#f4efe2', { shift, wide: 0.88 }); p.points(top + 0.027, S.fore, 4, '#120e0d', { shift, wide: 0.81 }); }
    p.linen(S.fore, S.wrap, '#17171a', '#f0ede6'); p.band(S.wrap, S.sleeve, '#120e0d', 0.16); around(4, x => { p.sign(x, 1.36, 34, diamond, ...PEARL, 0.014); p.sign(x + 0.125, 1.36, 12, diamond, ...SILVER, 0.014); }); joint(p, SILVER, PEARL); ends(p, SILVER);
  },
  ocean(p) {
    nose(p, '#1f4b6e', ['#eef3f4', 0.2, 0]); p.wood(S.ferrule, S.shaft, 'maple', '#fff2da', { light: 0.05 }); const sea = (a, b) => p.swirl(a, b, '#062a47', [['#03121f', 22, 0.022, 0.8], ['#0d5a86', 34, 0.013, 0.55], ['#1f93a8', 26, 0.0050, 0.6], ['#dff3f2', 26, 0.0014, 0.8]]);
    sea(S.collar, S.sleeve); p.wood(1.16, 1.262, 'sapele', '#d9a878', { at: 0.3, rough: 0.14 }); for (const [y, d] of [[1.16, 1], [1.262, -1]]) p.both(g => { g.beginPath(); g.moveTo(0, y); for (let i = 0; i <= 24; i++) g.lineTo(i / 24, y + d * (0.012 + 0.009 * Math.sin(i / 24 * 6.283 * 3) + 0.004 * Math.sin(i / 24 * 6.283 * 7))); g.lineTo(1, y); g.closePath(); g.fill(); }, '#1470a0', 0.12); p.specks(S.collar, S.sleeve, 240, '#dff6f8', 0.7, 0.7); joint(p, SILVER); p.rings(S.sleeve - 0.010, [ring(10, SILVER)]); p.band(S.sleeve, LENGTH, '#0a1c28', 0.3);
  },
  carbon(p) {
    const RED = ['#d8202a', 0.22, 0.85]; nose(p, '#1b1b1d', ['#f2f2f0', 0.2, 0]); p.carbon(S.ferrule, S.shaft, 0.40, 4); p.carbon(S.collar, S.sleeve, 0.12); p.band(S.fore, S.wrap, '#101012', 0.85); for (let y = S.fore + 0.004; y < S.wrap - 0.004; y += 0.008) p.band(y, y + 0.0035, '#1d1d20', 0.7);
    around(2, x => { p.both(g => { g.beginPath(); g.moveTo(x - 0.03, S.collar + 0.02); g.lineTo(x + 0.03, S.collar + 0.02); g.lineTo(x + 0.09, 1.0); g.lineTo(x, 1.04); g.lineTo(x - 0.09, 1.0); g.closePath(); g.fill(); }, '#d8202a', 0.14, 0.3); p.both(g => { g.beginPath(); g.moveTo(x - 0.012, S.collar + 0.03); g.lineTo(x + 0.012, S.collar + 0.03); g.lineTo(x + 0.05, 0.995); g.lineTo(x, 1.018); g.lineTo(x - 0.05, 0.995); g.closePath(); g.fill(); }, '#0c0c0e', 0.14); }); joint(p, RED, BLACK); ends(p, RED); p.band(S.ferrule, S.ferrule + 0.004, ...RED);
  },
  rose(p) {
    nose(p, '#2f5f9e', IVORY); p.wood(S.ferrule, S.shaft, 'maple', '#fff4de', { light: 0.06 }); p.wood(S.collar, S.fore, 'sapele', '#b2452f', { at: 0.15, rough: 0.14 }); p.wood(S.wrap, S.sleeve, 'sapele', '#b2452f', { at: 0.5, rough: 0.14 });
    around(4, x => { for (const [y, s] of [[0.776, 9], [0.792, 13], [0.813, 19], [0.840, 27], [0.876, 38], [0.914, 30], [0.945, 22], [0.972, 30], [1.010, 40], [1.044, 22]]) { p.sign(x, y, s + 5, diamond, ...SILVER); p.sign(x, y, s, diamond, ...PEARL); p.sign(x, y, s * 0.42, diamond, '#8a1f16', 0.2); } for (const y of [0.858, 0.895, 0.992]) p.sign(x + 0.125, y, 26, scroll, ...SILVER); }); p.leather(S.fore, S.wrap, '#7c3d28', '#e8d2a6');
    around(4, x => { p.sign(x, 1.36, 42, diamond, ...SILVER, 0.014); p.sign(x, 1.36, 36, diamond, ...PEARL, 0.014); p.sign(x, 1.36, 14, diamond, '#8a1f16', 0.2, 0, 0.014); p.sign(x + 0.125, 1.36, 11, disc, ...SILVER, 0.014); }); joint(p, SILVER, PEARL); ends(p, SILVER, SILVER);
  },
  champion(p) {
    const green = (a, b) => { p.band(a, b, '#06402a', 0.09); p.specks(a, b, 300, '#1c6b48', 0.4, 0.5); }; nose(p, '#0f5a3a', ['#f3ead2', 0.2, 0]); p.wood(S.ferrule, S.shaft, 'maple', '#fff6e4', { light: 0.1 }); green(S.collar, S.fore); green(S.wrap, S.sleeve);
    p.points(0.90, S.fore, 6, ...['#f0bd55'], { rough: 0.18, metal: 1, wide: 0.9 }); p.points(0.908, S.fore, 6, '#06402a', { rough: 0.09, wide: 0.76 }); around(3, x => { p.sign(x, 0.835, 22, crown, ...GOLD); p.sign(x + 0.1667, 0.80, 7, star(), ...GOLD); }); around(6, x => p.sign(x, 1.02, 10, star(), ...GOLD));
    p.linen(S.fore, S.wrap, '#0c3b28', '#d9b867'); around(3, x => { p.sign(x, 1.36, 24, crown, ...GOLD, 0.014); p.sign(x + 0.1667, 1.36, 12, star(), ...GOLD, 0.014); }); joint(p, GOLD); ends(p, GOLD, GOLD);
  },
  royal(p) {
    nose(p, '#141414', ['#f3ead2', 0.2, 0]); p.wood(S.ferrule, S.shaft, 'maple', '#fff6e4', { light: 0.1 }); p.rings(S.ferrule, [ring(2.4, GOLD)]); p.wood(S.collar, S.fore, 'sapele', '#2b2220', { at: 0.3, rough: 0.12 }); p.wood(S.wrap, S.sleeve, 'sapele', '#2b2220', { at: 0.7, rough: 0.12 });
    around(3, x => { for (let y = 0.782; y < 1.045; y += 0.0285) p.sign(x, y, 44, scroll, ...GOLD); for (let y = 0.796; y < 1.035; y += 0.0285) { p.sign(x + 0.1667, y, 28, scroll, ...GOLD); p.sign(x + 0.1667, y + 0.0145, 7, diamond, ...GOLD); } }); p.leather(S.fore, S.wrap, '#2a2422', '#f0bd55');
    around(3, x => { p.sign(x, 1.36, 58, scroll, ...GOLD, 0.014); p.sign(x + 0.1667, 1.36, 26, crown, ...GOLD, 0.014); }); joint(p, GOLD, IVORY); ends(p, GOLD, GOLD);
  },
  legend(p) {
    nose(p, '#141a2e', ['#e8ecf6', 0.15, 0]); p.wood(S.ferrule, S.shaft, 'maple', '#3a4266', { rough: 0.16 }); p.specks(S.ferrule, S.shaft, 420, '#cfd8ff', 0.5, 0.8); p.rings(S.ferrule, [ring(2.4, GOLD)]);
    const sky = (a, b) => { p.swirl(a, b, '#0b1030', [['#1b1145', 26, 0.040, 0.6], ['#10285c', 20, 0.024, 0.5], ['#4b2470', 12, 0.014, 0.4]], 0.08); p.specks(a, b, 420, '#ffffff', 0.30, 0.9); p.specks(a, b, 50, '#ffe2a0', 0.8); }; sky(S.collar, S.fore); sky(S.wrap, S.sleeve);
    const map = [[0.10, 0.80], [0.22, 0.83], [0.31, 0.81], [0.42, 0.86], [0.38, 0.92], [0.55, 0.95], [0.66, 0.90], [0.78, 0.93], [0.88, 0.88], [0.72, 1.00], [0.50, 1.02], [0.25, 0.99]]; p.both(g => { g.lineWidth = 0.0018; g.beginPath(); map.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); }, ...GOLD); map.forEach(([x, y], i) => p.sign(x, y, i % 3 ? 6 : 10, star(4, 0.3), ...GOLD));
    p.leather(S.fore, S.wrap, '#23284a', '#f0bd55'); [-1, -0.45, 0.1, 0.6, 1].forEach((m, i) => p.sign((i + 0.5) / 5, 1.36, 20, moon(m), ...GOLD, 0.014)); joint(p, GOLD, ['#0b1030', 0.1, 0]); ends(p, GOLD, GOLD);
  },
};

// ---- a cue that a player designed ----------------------------------------------------

const tone = (hex, k) => '#' + [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16); return Math.round(k < 1 ? v * k : v + (255 - v) * (k - 1)).toString(16).padStart(2, '0'); }).join('');
const heart = g => { g.beginPath(); g.moveTo(0, 0.95); g.bezierCurveTo(-1.5, -0.15, -0.75, -1.25, 0, -0.45); g.bezierCurveTo(0.75, -1.25, 1.5, -0.15, 0, 0.95); g.fill(); }, bolt = poly([0.25, -1], [-0.6, 0.15], [-0.08, 0.15], [-0.28, 1], [0.62, -0.22], [0.08, -0.22]);
const SIGNS = { star: star(), disc, heart, diamond, moon: g => { g.beginPath(); g.arc(0.1, 0, 0.95, 0.75, 5.53); g.bezierCurveTo(0.05, -0.55, 0.05, 0.55, 0.79, 0.65); g.fill(); }, bolt, crown }, METALS = { steel: STEEL, black: BLACK, copper: COPPER, silver: SILVER, gold: GOLD };

function own(p, d) {
  const C = d.color, dark = tone(C, 0.45), pale = tone(C, 1.45), M = METALS[d.metal], edge = d.metal === 'black' ? IVORY : M;
  const ground = (a, b) => ({ mahogany: () => p.wood(a, b, 'sapele', '#c08a62', { rough: 0.2 }), walnut: () => p.wood(a, b, 'sapele', '#7a6a58', { at: 0.4, rough: 0.2 }), maple: () => p.wood(a, b, 'maple', '#ffe9c4', { at: 0.7, rough: 0.2 }), ebony: () => p.band(a, b, '#120e0d', 0.14), rose: () => p.wood(a, b, 'sapele', '#b2452f', { at: 0.15, rough: 0.14 }), carbon: () => p.carbon(a, b, 0.12),
    pearl: () => p.swirl(a, b, '#d9d6d2', [['#f6f3ee', 26, 0.02, 0.6], ['#b9bcc8', 20, 0.012, 0.4], ['#efd9dc', 14, 0.012, 0.4]], 0.08) })[d.base]();
  nose(p, d.color === '#ece6d8' ? '#2f5f9e' : C, IVORY);
  ({ light: () => p.wood(S.ferrule, S.shaft, 'maple', '#fff6e2', { light: 0.08 }), honey: () => p.wood(S.ferrule, S.shaft, 'maple', '#dba765'), smoked: () => p.wood(S.ferrule, S.shaft, 'maple', '#8a6a4e', { at: 0.5 }), black: () => p.band(S.ferrule, S.shaft, '#151517', 0.18), white: () => p.band(S.ferrule, S.shaft, '#ebe6da', 0.18) })[d.shaft]();
  ground(S.collar, S.sleeve); const fields = [[S.collar, S.fore], [S.wrap, S.sleeve]];
  for (const [a, b] of fields) {
    const h = b - a, big = h > 0.2, r = big ? 0.0117 : 0.014, mid = (a + b) / 2;
    if (d.pattern === 'plain') for (const y of [a + 0.012, b - 0.020]) p.band(y, y + 0.008, C, 0.16);
    if (d.pattern === 'points') { const top = big ? a + 0.04 : a + 0.014; p.points(top, b, 5, edge[0], { rough: edge[1], metal: edge[2], wide: 0.96 }); p.points(top + h * 0.05, b, 5, C, { wide: 0.82, rough: 0.14 }); if (big) p.points(top + h * 0.38, b, 5, dark, { wide: 0.50, rough: 0.14 }); }
    if (d.pattern === 'stripes') for (let y = a + 0.012, i = 0; y < b - 0.012; y += 0.020, i++) { p.band(y, y + 0.009, C, 0.14); p.band(y + 0.0102, y + 0.0116, ...edge); }
    if (d.pattern === 'diamonds') for (let y = a + 0.016, i = 0; y < b - 0.010; y += 0.030 / stretch(mid), i++) around(4, x => { p.sign(x + (i % 2) / 8, y, 27, diamond, ...edge, r); p.sign(x + (i % 2) / 8, y, 23, diamond, C, 0.14, 0, r); });
    if (d.pattern === 'spiral') { const turns = h * stretch(mid) / 0.085, slant = (w, off, color, rough, metal) => p.both(g => { for (let k = -Math.ceil(turns) - 1; k < 3; k++) for (const s of [0, 0.5]) { g.beginPath(); g.moveTo(k + s + off, a); g.lineTo(k + s + off + w, a); g.lineTo(k + s + off + w + turns, b); g.lineTo(k + s + off + turns, b); g.closePath(); g.fill(); } }, color, rough, metal); slant(0.25, 0, ...edge); slant(0.21, 0.02, C, 0.14, 0); }
    if (d.pattern === 'checker') { const n = 8, cell = 2 * Math.PI * thick(mid) / n / stretch(mid); for (let y = a, j = 0; y < b; y += cell, j++) for (let i = j % 2; i < n; i += 2) p.both(g => g.fillRect(i / n, y, 1 / n, Math.min(cell, b - y)), C, 0.14); }
    // These two are inlaid between rings, so that the wood around them still shows.
    const from = a + (big ? 0.052 : 0.022), to = b - (big ? 0.040 : 0.018), inlay = () => { for (const y of [from - 0.002, to]) p.band(y, y + 0.002, ...edge); };
    if (d.pattern === 'marble') { p.swirl(from, to, C, [[dark, 24, 0.020, 0.7], [pale, 20, 0.009, 0.5], [tone(C, 1.8), 16, 0.0022, 0.85]], 0.09); inlay(); }
    if (d.pattern === 'flames') { for (const [k, c, shift] of [[0.98, dark, 0.5], [0.90, C, 0], [0.62, pale, 0], [0.34, '#fff0b8', 0]]) p.points(b - h * k * 0.94, b, 4, c, { round: true, wide: 0.75 + 0.55 * k, shift, rough: 0.12 }); }
    if (d.pattern === 'bolts') around(3, (x, i) => { for (let y = a + (big ? 0.026 : 0.030), j = 0; y < b - 0.012; y += 0.062 / stretch(mid), j++) { const at = x + (j % 2) / 6; p.sign(at, y, 60, bolt, ...edge, r); p.sign(at, y, 50, bolt, C, 0.12, 0, r); } });
    if (d.pattern === 'galaxy') { p.swirl(from, to, tone(C, 0.22), [[dark, 26, 0.034, 0.55], [C, 16, 0.016, 0.35], [pale, 10, 0.006, 0.25]], 0.08); p.specks(from, to, big ? 300 : 110, '#ffffff', 0.32, 0.9); for (let i = 0; i < (big ? 14 : 5); i++) p.sign(p.rnd(), from + 0.006 + p.rnd() * (to - from - 0.012), 3 + p.rnd() * 6, star(4, 0.28), ...edge, r); inlay(); }
  }
  ({ rubber: () => { p.band(S.fore, S.wrap, '#141212', 0.6); }, linen: () => p.linen(S.fore, S.wrap, '#e9e0cd', '#6b4a30'), none: () => ground(S.fore, S.wrap), tint: () => p.linen(S.fore, S.wrap, tone(C, 0.8), C === '#ece6d8' ? '#8d8778' : pale), brown: () => p.leather(S.fore, S.wrap, '#7c3d28', '#e8d2a6'), dark: () => p.leather(S.fore, S.wrap, '#2a2422', edge[0]) })[d.wrap]();
  // the sign: once where the player sees it in play, near the joint, and once at the end
  if (d.sign !== 'none') for (const y of [0.812, 1.36]) around(3, x => { p.sign(x, y, 27, disc, ...edge, 0.014); p.sign(x, y, 24, disc, '#140e0b', 0.2, 0, 0.014); p.sign(x, y, d.sign === 'disc' ? 13 : 16, SIGNS[d.sign], ...(d.sign === 'heart' || d.sign === 'disc' ? [C === '#17171a' ? edge[0] : C, 0.14, 0] : edge), 0.014); });
  joint(p, M, d.metal === 'black' ? BLACK : [C, 0.14, 0]); ends(p, M);
}

function paint(id, images, k) { const p = new Painter(images, k); p.band(0, LENGTH, '#111', 0.4); if (decode(id)) own(p, partsOf(id)); else SKINS[id](p); return p; }

// The cue as a mesh. images: the scans; dress: what the scene adds to every lit surface.
export function makeCue(id, images, env, dress, sharp = 8) {
  const p = paint(id, images, 1), tex = (g, srgb) => { const t = new T.CanvasTexture(g.canvas); t.flipY = false; t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace; t.wrapS = T.RepeatWrapping; t.anisotropy = sharp; return t; }, orm = tex(p.m, false);
  const m = new T.MeshStandardMaterial({ color: new T.Color(0.74, 0.74, 0.74), map: tex(p.c, true), roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1, envMap: env, envMapIntensity: 1 }); m.onBeforeCompile = dress; m.customProgramCacheKey = () => 'cue'; return new T.Mesh(geometry(), m);
}

// The cue as a round thing in a flat picture: len dots long, fat to each side, tip first. from, to: metres on the cue.
function flat(g, p, fat, len, from, to) {
  const N = Math.min(24, Math.max(8, Math.round(fat * 2))), cuts = [from, ...WARP.map(w => w[1]).filter(y => y > from && y < to), to];
  for (let j = 0; j < cuts.length - 1; j++) {
    const a = painted(cuts[j] + 1e-6) / LENGTH * p.H, b = painted(cuts[j + 1] - 1e-6) / LENGTH * p.H, y = (cuts[j] - from) / (to - from) * len, h = (cuts[j + 1] - cuts[j]) / (to - from) * len;
    for (let i = 0; i < N; i++) { const t = -Math.PI / 2 + i / N * Math.PI, x0 = Math.sin(t) * fat, x1 = Math.sin(t + Math.PI / N) * fat; g.drawImage(p.c.canvas, (0.25 + i / N * 0.5) * p.W, a, p.W * 0.5 / N, b - a, x0, y, x1 - x0 + 0.6, h + 0.6); }
  }
  const s = g.createLinearGradient(-fat, 0, fat, 0); for (const [t, c] of [[0, 'rgba(0,0,0,.72)'], [0.22, 'rgba(0,0,0,.12)'], [0.34, 'rgba(255,255,255,.42)'], [0.42, 'rgba(255,255,255,.05)'], [0.72, 'rgba(0,0,0,.25)'], [1, 'rgba(0,0,0,.78)']]) s.addColorStop(t, c); g.fillStyle = s; g.fillRect(-fat, 0, fat * 2 + 0.6, len);
}

// A small picture for the shop, across canvas cv: thicker than life, or nothing would be seen of it.
export function cuePicture(cv, id, images, from = 0.17, to = 0.82) {
  const p = paint(id, images, to - from < 0.4 ? 0.7 : 0.45), g = cv.getContext('2d'), w = cv.width, h = cv.height, len = Math.hypot(w, h) * 0.98; g.clearRect(0, 0, w, h); g.save(); g.translate(w / 2, h / 2); g.rotate(-Math.atan2(h, w) + Math.PI / 2 + Math.PI); g.translate(0, -len / 2); flat(g, p, Math.min(w, h) * 0.17, len, from, to); g.restore();
}
// The whole cue upright, tip on top: the one that is pulled at the side of the screen.
export function cueUpright(cv, id, images) { const p = paint(id, images, 0.375), g = cv.getContext('2d'); g.clearRect(0, 0, cv.width, cv.height); g.save(); g.translate(cv.width / 2, 0); flat(g, p, cv.width / 2, cv.height, 0, LENGTH); g.restore(); }
