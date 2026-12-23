import test from 'node:test';
import assert from 'node:assert/strict';
import { Sharp } from '../js/sharp.js';

// A made-up phone: gpu(ratio) is what one frame costs, shown at the next beat of the screen.
const phone = (screen, gpu, beat = 1000 / 60) => { const s = new Sharp(screen); let t = 0; const seen = [];
  return { s, seen, play(sec, extra = 0) { for (const end = t + sec; t < end;) { const ms = Math.ceil((gpu * s.dpr ** 2 + extra) / beat - 1e-9) * beat; t += ms / 1000; seen.push([t, s.dpr, ms]); s.frame(ms, t); } return s.dpr; } }; };
const share = (p, from, ok) => { const l = p.seen.filter(x => x[0] >= from), sum = a => a.reduce((n, x) => n + x[2], 0); return sum(l.filter(x => ok(x[1]))) / sum(l); };

test('a good phone always draws sharp, and still pictures get every pixel', () => {
  const p = phone(3, 2); p.play(120); assert.equal(share(p, 0, d => d === 2), 1); assert.equal(p.s.still, 3);
  const q = phone(1, 2); q.play(20); assert.equal(q.s.dpr, 1); assert.equal(q.s.still, 1);
});
test('battery saver at 30 frames a second does not blur the picture', () => {
  const p = phone(3, 2, 1000 / 30); p.play(300); assert.equal(p.s.dpr, 2); assert.ok(share(p, 5, d => d === 2) === 1, 'after the first look it stays sharp');
  assert.equal(p.s.still, 3);
});
test('after a stall the picture gets sharp again, every time', () => {
  const p = phone(3, 2); for (let i = 0; i < 6; i++) { p.play(4, 45); p.play(12); assert.equal(p.s.dpr, 2, `stall ${i}`); }
});
test('a slow phone gets fewer pixels, runs faster, and is never drawn below its floor', () => {
  const p = phone(3, 8); p.play(120); assert.ok(p.s.dpr < 2 && p.s.dpr >= 1.2, String(p.s.dpr));
  assert.ok(share(p, 20, d => 8 * d * d <= 1000 / 60) > 0.9, 'mostly at full speed'); assert.equal(p.s.still, 2);
  const weak = phone(2.6, 60); weak.play(120); assert.equal(weak.s.dpr, 1.25);
});
