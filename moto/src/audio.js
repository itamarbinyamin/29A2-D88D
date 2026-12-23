// All sound is synthesised: inline-four engine loops, wind, tyres, scraping, impacts.
import { clamp, lerp, smooth, mulberry } from './track.js';
export class Sound {
  constructor() { this.on = true; }
  start() {
    if (this.ctx) { this.ctx.resume(); return; } const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const c = this.ctx = new C({ latencyHint: 'interactive' });
    this.master = c.createGain(); this.master.gain.value = this.on ? .8 : 0; const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; this.master.connect(comp).connect(c.destination);
    const lo = this._engine(2600, .9), mid = this._engine(6500, .45), hi = this._engine(11500, .15); this.sets = { i4: [[lo, 2600], [mid, 6500], [hi, 11500]] }; this.loops = this.sets.i4;
    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.noise = nb;
    this.me = this.voice(false, this.kind || 'i4'); this.sir = null; this.wind = this._nz('bandpass', 420, .5); this.wind2 = this._nz('highpass', 2400, .3); this.tyre = this._nz('bandpass', 950, 5); this.scr = this._nz('bandpass', 2600, 1.6); this.dirt = this._nz('lowpass', 520, .7); c.resume();
  }
  _nz(type, f, q) { const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(b).connect(g).connect(this.master); s.start(Math.random()); return { g: g.gain, f: b.frequency, s }; }
  // one second-ish loop made of whole engine cycles; every cylinder fires with its own character
  bank(kind) { // single cylinder and big twin have their own beat, made when first needed
    if (!this.sets[kind]) { const F = kind === 'one' ? [[0], [1.25]] : [[0, .4375], [1, .92]], at = kind === 'one' ? [2200, 5200, 9000] : [1300, 2800, 4800]; this.sets[kind] = at.map((r, i) => [this._engine(r, .7 - i * .22, ...F, kind === 'one' ? 1.12 : .62), r]); } return this.sets[kind]; }
  setBike(kind) { this.kind = kind; if (!this.ctx) return; const g = this.me.kind; if (g === kind) return; this.drop(this.me); this.me = this.voice(false, kind); }
  _engine(rpm, rough, fire = [0, .25, .5, .75], power = [1, .86, .95, .8], tone = 1) {
    const c = this.ctx, sr = c.sampleRate, cyc = 120 / rpm, n = Math.round(.9 / cyc), L = Math.round(n * cyc * sr), b = c.createBuffer(1, L, sr), d = b.getChannelData(0), R = mulberry(rpm);
    const amp = power, off = [0, .004, -.003, .006]; const modes = [[95, 26, 1], [188, 34, .8], [410, 60, .5], [760, 110, .36], [1500, 210, .2], [2900, 420, .1]].map(m => [m[0] * tone, m[1] * (fire.length < 3 ? .7 : 1), m[2]]);
    for (let k = 0; k < n; k++) for (let y = 0; y < fire.length; y++) { const t0 = (k + fire[y] + off[y]) * cyc * sr, a = amp[y] * (1 + (R() - .5) * rough * .5), len = Math.min(L, Math.round(sr * .06)); const ph = modes.map(() => (R() - .5) * rough); for (let i = 0; i < len; i++) { const t = i / sr; let v = 0; for (let m = 0; m < 6; m++) { const [f, dc, g] = modes[m]; v += g * Math.exp(-t * dc) * Math.sin(6.283 * f * t + ph[m]); } v += (Math.random() * 2 - 1) * .32 * Math.exp(-t * 330); d[(Math.round(t0) + i + L) % L] += v * a; } }
    // gear / cam whine
    const w = Math.round(rpm / 60 * 23 * L / sr) * sr / L; for (let i = 0; i < L; i++) d[i] += Math.sin(6.283 * w * i / sr) * .05; let mx = 0, mean = 0; for (const v of d) mean += v / L; for (let i = 0; i < L; i++) { d[i] -= mean; d[i] = Math.tanh(d[i] * .8); mx = Math.max(mx, Math.abs(d[i])); } for (let i = 0; i < L; i++) d[i] /= mx; return b;
  }
  voice(remote, kind = 'i4') {
    const c = this.ctx; if (!c) return null; const out = c.createGain(); out.gain.value = 0; const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1200; lp.Q.value = .8; const v = { out, lp, src: [], g: [] };
    v.loops = this.bank(kind); v.kind = kind; for (const [buf] of v.loops) { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; const g = c.createGain(); g.gain.value = 0; s.connect(g).connect(lp); s.start(0, Math.random() * .5); v.src.push(s); v.g.push(g); } lp.connect(out); if (remote && c.createStereoPanner) { v.pan = c.createStereoPanner(); out.connect(v.pan).connect(this.master); } else out.connect(this.master); return v;
  }
  drop(v) { if (v) { v.src.forEach(s => s.stop()); v.out.disconnect(); } }
  engine(v, rpm, thr, vol, pan = 0, dop = 1) {
    if (!v) return; const t = this.ctx.currentTime, k = .025; const [A, B, C] = v.loops.map(l => l[1]), ab = smooth(A * 1.25, B * .95, rpm), bc = smooth(B * 1.25, C * .97, rpm), w = [1 - ab, ab * (1 - bc), bc]; for (let i = 0; i < 3; i++) { v.src[i].playbackRate.setTargetAtTime(clamp(rpm / v.loops[i][1] * dop, .25, 4), t, k); v.g[i].gain.setTargetAtTime(Math.sqrt(w[i]), t, k); }
    v.lp.frequency.setTargetAtTime(lerp(650, 5200, thr) + rpm * .16, t, .05); v.out.gain.setTargetAtTime(vol * lerp(.30, .62, thr) * lerp(.75, 1, smooth(1200, 9000, rpm)), t, .04); if (v.pan) v.pan.pan.setTargetAtTime(clamp(pan, -1, 1), t, .06);
  }
  frame(b, cockpit) { if (!this.ctx) return; const t = this.ctx.currentTime, set = (n, v, f) => { n.g.setTargetAtTime(v, t, .06); if (f) n.f.setTargetAtTime(f, t, .06); }; const s = b.v / 80; this.engine(this.me, Math.max(b.rpm, 600), b.thr, b.crash ? .35 : 1);
    set(this.wind, (cockpit ? .5 : .32) * s * s, 260 + s * 700); set(this.wind2, .10 * s * s); set(this.tyre, b.crash ? 0 : b.slip > .12 && (b.v > 4 || b.burn > .4) && b.offroad < .5 ? .13 * Math.min(1, b.slip * 1.6) : 0, 800 + b.v * 9); set(this.scr, b.scrape ? .28 * Math.min(1, b.v / 15) : 0); set(this.dirt, b.offroad * Math.min(1, b.v / 20) * .5 * (b.air ? 0 : 1)); }
  siren(v) { if (!this.ctx) return; const c = this.ctx, t = c.currentTime; if (!this.sir) { if (!v) return; const o = c.createOscillator(), l = c.createOscillator(), lg = c.createGain(), g = c.createGain(), f = c.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = 900; l.frequency.value = .42; lg.gain.value = 320; f.type = 'bandpass'; f.frequency.value = 1300; f.Q.value = .8; g.gain.value = 0; l.connect(lg).connect(o.frequency); o.connect(f).connect(g).connect(this.master); o.start(); l.start(); this.sir = g.gain; } this.sir.setTargetAtTime(v * v * .16, t, .15); }
  cash() { this.beep(1180, .12, .16); setTimeout(() => this.beep(1570, .22, .16), 70); }
  quiet() { this.siren(0); if (!this.ctx) return; for (const n of [this.wind, this.wind2, this.tyre, this.scr, this.dirt]) n.g.setTargetAtTime(0, this.ctx.currentTime, .1); this.me.out.gain.setTargetAtTime(0, this.ctx.currentTime, .2); }
  hit(a) { if (!this.ctx) return; const c = this.ctx, t = c.currentTime, s = c.createBufferSource(); s.buffer = this.noise; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(2600, t); f.frequency.exponentialRampToValueAtTime(120, t + .4); const g = c.createGain(); g.gain.setValueAtTime(Math.min(1, a) * .9, t); g.gain.exponentialRampToValueAtTime(.001, t + .55); s.connect(f).connect(g).connect(this.master); s.start(t, Math.random()); s.stop(t + .6); }
  beep(f, d = .18, vol = .25) { if (!this.ctx) return; const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + d); o.connect(g).connect(this.master); o.start(t); o.stop(t + d); }
  mute(m) { this.on = !m; if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : .8, this.ctx.currentTime, .05); }
}
