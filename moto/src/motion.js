// How bike and rider move on top of the physics: suspension at each wheel, and a rider whose body is a
// set of spring-held weights. It reads only the bike's motion, so friends and rivals move the same way.
import { clamp, lerp, smooth, noise } from './track.js';
const TAU = Math.PI * 2;
class Spring { // damped spring: f in Hz, z = damping ratio (under 1 overshoots a little)
  constructor(f, z) { this.w = f * TAU; this.z = z; this.x = 0; this.v = 0; }
  step(to, dt) { this.v += ((to - this.x) * this.w * this.w - 2 * this.z * this.w * this.v) * dt; this.x += this.v * dt; return this.x; }
}
export class Motion {
  constructor(spec) {
    this.up = spec.pose?.up ?? 0; this.dirt = spec.dirt || this.up > .9 && spec.type === 'SUPERMOTO' ? 1 : 0; this.race = this.up < .35 ? 1 : 0;
    this.s = { hang: new Spring(2, .95), tuck: new Spring(1.1, 1), surge: new Spring(1.5, .8), heave: new Spring(2.3, .6), stand: new Spring(1.8, .85), leg: new Spring(1.5, .95), look: new Spring(1.8, 1), whee: new Spring(1.6, .9) };
    this.cf = new Spring(2.5, .42); this.cr = new Spring(2.2, .45); this.side = 1; this.t = Math.random() * 60; this.reset();
  }
  reset() { this.ax = this.lr = this.vy = this.wob = this.fall = this.kick = this.w0 = 0; this.p = null; for (const k in this.s) this.s[k].x = this.s[k].v = 0; this.cf.x = this.cf.v = this.cr.x = this.cr.v = 0; }
  step(s, dt) {
    if (!(dt > 0)) return; const p = this.p, w = s.crash ? 0 : s.wheelie || 0, lean = clamp(s.lean, -1.1, 1.1); this.t += dt;
    if (!p || Math.hypot(s.x - p.x, s.z - p.z) > 8 + s.v * .2 || s.crash) { this.reset(); this.p = { x: s.x, y: s.y, z: s.z, v: s.v, lean, gear: s.gear }; if (s.crash) return; this.s.hang.x = lean; this.s.tuck.x = s.tuck || 0; return; }
    const e = k => 1 - Math.exp(-dt * k), vy = clamp((s.y - p.y) / dt, -20, 20); let dv = clamp(vy - this.vy, -7, 7); this.vy = vy;
    this.ax = lerp(this.ax, clamp((s.v - p.v) / dt, -12, 12), e(13)); this.lr = lerp(this.lr, clamp((lean - p.lean) / dt, -4, 4), e(12));
    this.fall = dv / dt < -6 && s.v > 3 ? this.fall + dt : Math.max(0, this.fall - dt * 4); const air = s.air ?? this.fall > .09 ? 1 : 0; if (air) dv = Math.max(dv, 0);
    if (s.gear !== p.gear) this.kick = 1; this.kick = Math.max(0, this.kick - dt * 5.5);
    if (this.w0 > .07 && w <= .03 && s.v > 9) this.wob = Math.min(.075, this.w0 * .1 + s.v * .0009); this.w0 = w > .03 ? Math.max(w, this.w0 - dt) : 0; this.wob *= Math.exp(-dt * 3.4);
    Object.assign(p, { x: s.x, y: s.y, z: s.z, v: s.v, lean, gear: s.gear });

    const v = s.v, g = this.ax / 9.81, al = Math.abs(lean), rough = clamp(s.offroad || 0, 0, 1), bump = smooth(3, 25, v) * (.0045 + rough * .02), b1 = (noise(s.x * 1.1, s.z * 1.1) - .5) * 2 * bump, b2 = (noise(s.x * 1.1 - Math.cos(s.yaw) * 1.5, s.z * 1.1 - Math.sin(s.yaw) * 1.5) - .5) * 2 * bump;
    const load = (1 / Math.cos(Math.min(1, al)) - 1) * .022, one = clamp(w * 5, 0, 1), nose = clamp(-w * 5, 0, 1);
    const tf = air ? -.035 : lerp(clamp(-g * .046, -.02, .052) + load, -.035, one) + nose * .02, tr = air ? -.035 : lerp(clamp(g * .034, -.03, .026) + load, -.035, nose) + one * .022;
    // braking and throttle under the rider's own weight
    const brake = clamp(-g, 0, 1.1), hard = this.race && v > 15 && brake > .55 && al < .3 && !air && Math.abs(w) < .06; if (hard && this.s.leg.x < .1) this.side = (s.steer || 0) * 6 + lean > .1 ? -1 : 1;
    const T = { hang: clamp(s.shift === undefined ? lean + this.lr * .20 : lean * .45 + s.shift * .55, -1, 1) * (1 - one * .6), tuck: (s.tuck || 0) * (1 - .35 * brake), surge: clamp(g, -1.1, .9), heave: 0, stand: air ? 1 : Math.max(this.dirt * smooth(.25, .8, rough) * smooth(4, 9, v) * .75, nose * .25), leg: hard ? 1 : 0, look: clamp(lean * .8 + (s.steer || 0) * .9 + this.lr * .08, -1, 1), whee: w };
    const n = Math.max(1, Math.ceil(dt * 90)), h = dt / n; this.s.heave.v -= dv * .20; this.cf.v += dv > 0 ? Math.min(dv, 3) * .22 : dv * .05; this.cr.v += Math.max(0, dv) * .22;
    for (let i = 0; i < n; i++) { for (const k in T) this.s[k].step(T[k], h); this.cf.step(tf + b1, h); this.cr.step(tr + b2, h); for (const c of [this.cf, this.cr]) { if (c.x > .062) { c.x = .062; c.v = Math.min(0, c.v); } if (c.x < -.04) { c.x = -.04; c.v = Math.max(0, c.v); } } }
    const H = this.s.heave; if (H.x < -.10) { H.x = -.10; H.v = Math.max(0, H.v); } if (H.x > .07) { H.x = .07; H.v = Math.min(0, H.v); }
  }
  get shake() { return this.wob * Math.sin(this.t * 44); }
}
