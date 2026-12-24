// All sounds are synthesised, so there is nothing to download.
let ctx, out, noise; const last = {};
export const sound = { on: true, level: 1 };
export function volume(v) { sound.level = v; sound.on = v > 0.01; if (out) out.gain.value = .9 * v; }
export function unlock() {
  if (ctx) { if (ctx.state !== 'running') ctx.resume(); return; }
  const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
  ctx = new C(); const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.connect(ctx.destination); out = ctx.createGain(); out.gain.value = .9 * sound.level; out.connect(comp);
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // a small room
  const len = ctx.sampleRate * .55 | 0, ir = ctx.createBuffer(2, len, ctx.sampleRate); for (let c = 0; c < 2; c++) { const b = ir.getChannelData(c); for (let i = 0; i < len; i++) b[i] = (Math.random() * 2 - 1) * Math.exp(-i / len * 6.5); }
  const rv = ctx.createConvolver(); rv.buffer = ir; const wet = ctx.createGain(); wet.gain.value = .10; out.connect(rv); rv.connect(wet); wet.connect(comp);
}
const ready = (k, gap) => { if (!ctx || !sound.on || ctx.state !== 'running') return false; const t = ctx.currentTime; if (t - (last[k] || -1) < gap) return false; last[k] = t; return true; };
function env(g, t, peak, dur) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + .0006); g.gain.exponentialRampToValueAtTime(1e-4, t + dur); }
function tone(f, peak, dur, pan = 0, type = 'sine', slide = 1) {
  const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner?.(); o.type = type; o.frequency.setValueAtTime(f, t); if (slide !== 1) o.frequency.exponentialRampToValueAtTime(f * slide, t + dur);
  env(g, t, peak, dur); o.connect(g); if (p) { p.pan.value = pan; g.connect(p); p.connect(out); } else g.connect(out); o.start(t); o.stop(t + dur + .02);
}
function hiss(f, q, peak, dur, pan = 0, type = 'bandpass') {
  const t = ctx.currentTime, s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner?.(); s.buffer = noise; b.type = type; b.frequency.value = f; b.Q.value = q; env(g, t, peak, dur);
  s.connect(b); b.connect(g); if (p) { p.pan.value = pan; g.connect(p); p.connect(out); } else g.connect(out); s.start(t, Math.random() * .8); s.stop(t + dur + .02);
}
export function click(v, pan = 0) { if (v < .02 || !ready('click', .004)) return; const a = Math.min(1, (v / 4) ** .75), r = .97 + Math.random() * .06; tone(2450 * r, .34 * a, .032, pan); tone(5900 * r, .20 * a, .014, pan); tone(1180 * r, .16 * a, .045, pan); hiss(5200, .8, .30 * a, .008, pan); }
export function rail(v, pan = 0) { if (v < .08 || !ready('rail', .02)) return; const a = Math.min(1, v / 4); tone(118, .42 * a, .11, pan, 'sine', .7); hiss(420, .9, .34 * a, .05, pan); }
export function leather(v, pan = 0) { if (!ready('liner', .03)) return; const a = Math.min(1, .15 + v / 5); hiss(520, .7, .45 * a, .06, pan); tone(88, .5 * a, .12, pan, 'sine', .7); }
export function strike(v) { if (!ready('cue', .05)) return; const a = Math.min(1, .25 + v / 7); hiss(1900, 1.1, .42 * a, .020); tone(760, .26 * a, .035, 0, 'triangle', .8); tone(210, .20 * a, .06); }
export function pocket(v, pan = 0) { if (!ready('pot', .03)) return; const a = Math.min(1, .4 + v / 4); hiss(700, .7, .3 * a, .07, pan); tone(95, .5 * a, .16, pan, 'sine', .6); setTimeout(() => { if (ctx) { tone(150, .36 * a, .12, pan, 'sine', .7); hiss(300, .8, .3 * a, .09, pan); } }, 110); setTimeout(() => { if (ctx) tone(130, .16 * a, .09, pan, 'sine', .8); }, 250); }
export function ding(good) { if (!ready('ding', .2)) return; (good ? [523, 659, 784] : [330, 262]).forEach((f, i) => setTimeout(() => ctx && tone(f, .12, .5, 0, 'triangle'), i * 110)); }
export function tick() { if (ready('tick', .2)) tone(980, .08, .05); }
export function tap() { if (ready('tap', .04)) { hiss(2600, 1.2, .10, .012); tone(620, .05, .03, 0, 'triangle'); } }
export function coin() { if (!ready('coin', .12)) return; [1318, 1760, 2093].forEach((f, i) => setTimeout(() => ctx && (tone(f, .10, .22, 0, 'sine'), tone(f * 2.76, .035, .09)), i * 60)); }
export function fanfare() { if (!ready('fan', .5)) return; [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => ctx && (tone(f, .11, i === 3 ? .7 : .22, 0, 'triangle'), tone(f / 2, .06, .3)), i * 95)); }
