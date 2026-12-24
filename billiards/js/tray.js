// The ball return: a tube beside the table. A ball that drops into a pocket rolls out at the top and down to the others.
// The balls are small, so each is painted pixel by pixel here, the same way as the big ones in scene.js.
import { ballColor } from './scene.js';

const SLOTS = 15, PULL = 15, CELL = 96;                  // PULL: ball widths per second, per second
const rgb = h => [1, 3, 5].map(i => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2), WHITE = rgb('#f4eedd');
const step = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const L1 = [-0.34, 0.74, 0.58], L2 = [0.30, 0.50, 0.81];

const digits = {};
function digit(id) {
  if (digits[id]) return digits[id]; const cv = document.createElement('canvas'); cv.width = cv.height = CELL; const g = cv.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${id > 9 ? 47 : 56}px Rubik, Arial, sans-serif`; g.fillText(id, CELL / 2, CELL / 2 + 3); if (id === 6 || id === 9) g.fillRect(CELL / 2 - 13, CELL / 2 + 24, 26, 5);
  const d = g.getImageData(0, 0, CELL, CELL).data; return digits[id] = Float32Array.from({ length: CELL * CELL }, (_, i) => d[i * 4 + 3] / 255);
}

// One ball, n pixels wide, turned by `roll` about the level axis and by `lean` about the line of sight.
function paint(g, n, id, roll, lean, color = ballColor(id)) {
  const im = g.createImageData(n, n), o = im.data, c = rgb(color), ink = digit(id), r = n / 2, soft = 1.3 / r, cr = Math.cos(roll), sr = Math.sin(roll), cl = Math.cos(lean), sl = Math.sin(lean);
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k += 4) {
    const x = (i + 0.5 - r) / r, y = (r - j - 0.5) / r, q = x * x + y * y, edge = Math.min(1, (1 - Math.sqrt(q)) * r + 0.5); if (edge <= 0) continue;
    const z = Math.sqrt(Math.max(0, 1 - q)), y1 = y * cr - z * sr, bz = y * sr + z * cr, bx = x * cl - y1 * sl, by = x * sl + y1 * cl;     // where this pixel is on the ball
    const s = bz > 0 ? 1 : -1, a = Math.acos(Math.min(1, Math.abs(bz))), band = id > 8 ? step(0.548 - soft, 0.548 + soft, Math.abs(by)) : 0, white = Math.max(band, 1 - step(0.487 - soft, 0.487 + soft, a));
    let dark = 0; if (a < 0.47) { const u = Math.min(CELL - 1.01, Math.max(0, (bx * s / 0.92 + 0.5) * CELL - 0.5)), v = Math.min(CELL - 1.01, Math.max(0, (0.5 - by / 0.92) * CELL - 0.5)), u0 = u | 0, v0 = v | 0, fu = u - u0, fv = v - v0, p = v0 * CELL + u0; dark = (ink[p] * (1 - fu) + ink[p + 1] * fu) * (1 - fv) + (ink[p + CELL] * (1 - fu) + ink[p + CELL + 1] * fu) * fv; }
    const l1 = Math.max(0, x * L1[0] + y * L1[1] + z * L1[2]), h1 = Math.max(0, 2 * l1 * z - L1[2]), h2 = Math.max(0, 2 * Math.max(0, x * L2[0] + y * L2[1] + z * L2[2]) * z - L2[2]);
    const lit = (0.16 + 0.95 * l1) * (0.55 + 0.45 * z), shine = 0.95 * h1 ** 60 + 0.35 * h2 ** 120 + 0.05 * (1 - z) ** 3;
    for (let m = 0; m < 3; m++) o[k + m] = 255 * Math.min(1, ((c[m] * (1 - white) + WHITE[m] * white) * (1 - dark * 0.98) * lit + shine)) ** (1 / 2.2);
    o[k + 3] = 255 * edge;
  }
  g.putImageData(im, 0, 0);
}

// One ball as a picture: for signs and shop cards. cv: a canvas, n: its width in dots.
export function drawBall(cv, n, id, color, roll = 0.12, lean = 0.1) { cv.width = cv.height = n; paint(cv.getContext('2d'), n, id, roll, lean, color); }

export class Tray {
  constructor(box, onHit = () => {}) {
    this.cv = document.createElement('canvas'); box.prepend(this.cv); this.g = this.cv.getContext('2d'); this.onHit = onHit; this.balls = []; this.n = 0;
  }
  get ids() { return this.balls.map(b => b.id); }

  // A ball fell into a pocket: it shows up here a moment later.
  roll(id, wait = 0.55) { if (!this.balls.some(b => b.id === id)) this.balls.push({ id, y: -0.7, v: 0, wait, lean: ((id * 37) % 11 - 5) * 0.07 }); this.dirty = true; }

  // Exactly these balls are down. What is already here, or on its way, stays as it is.
  set(ids) {
    this.balls = this.balls.filter(b => ids.includes(b.id));
    for (const id of ids) if (!this.balls.some(b => b.id === id)) { this.roll(id, 0); const b = this.balls[this.balls.length - 1]; b.y = SLOTS - this.balls.length + 0.5; }
    this.dirty = true;
  }

  frame(dt) {
    for (let left = Math.min(dt, 0.1); left > 1e-6;) {
      const h = Math.min(left, 0.01); left -= h; let floor = SLOTS + 0.5;
      this.balls.forEach((b, i) => {
        const rest = floor - 1; if (b.wait > 0) { b.wait -= h; floor = Math.min(floor - 1, 0); this.dirty = true; return; }
        if (b.y < rest - 1e-4 || b.v) {
          b.v += PULL * h; b.y += b.v * h; this.dirty = true;
          if (b.y >= rest) { b.y = rest; if (b.v > 1.2) this.onHit(b.v, i); b.v = b.v > 1.2 ? -0.24 * b.v : 0; }
        }
        floor = b.y;
      });
    }
    if (this.dirty) this.draw();
  }

  repaint() { for (const b of this.balls) b.seen = null; this.dirty = true; }

  draw() {
    const w = this.cv.clientWidth; if (!w) return; this.dirty = false;
    const n = Math.round(w * Math.min(3, window.devicePixelRatio || 1)); if (this.n !== n) { this.n = n; this.cv.width = n; this.cv.height = n * SLOTS; for (const b of this.balls) b.seen = null; }
    this.g.clearRect(0, 0, n, n * SLOTS);
    this.balls.forEach((b, i) => {
      if (b.wait > 0) return; const roll = (SLOTS - 0.5 - i - b.y) * 2, seen = roll.toFixed(3);
      if (!b.cv) { b.cv = document.createElement('canvas'); b.g = b.cv.getContext('2d'); }
      if (b.seen !== seen) { b.seen = seen; if (b.cv.width !== n) b.cv.width = b.cv.height = n; paint(b.g, n, b.id, roll, b.lean); }
      this.g.drawImage(b.cv, 0, (b.y - 0.5) * n);
    });
  }
}
