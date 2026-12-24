// Motorcycle dynamics: lean-to-steer, friction circle, gearbox, aero, real wheelie / stoppie balance,
// rear-wheel drift, burnouts, jumps and flips, crashes. SI units. Works on any map that offers
// locate / height / rough / guide / solid / respawn.
import { clamp, lerp, smooth, noise } from './track.js';
import { specOf } from './bikes.js';
const G = 9.81, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export const IDLE = 1300;
const tq = n => (.5 + .5 * smooth(.05, .55, n)) * (1 - .28 * smooth(.8, 1, n)) * (n > 1.005 ? 0 : 1); // torque curve over rev fraction
const PN = (() => { let m = 0; for (let i = 0; i <= 100; i++) m = Math.max(m, tq(i / 100) * i / 100); return m; })();

export class BikeSim {
  constructor(map, spec) { this.map = map; this.spec = spec || specOf('sport'); this.loc = {}; this._l = {}; this._r = {}; this.assist = 1; this.aid = 1; }
  reset(s, lat = 0, v = 0) { return this.place(this.map.at(s, lat), v); }
  place(p, v = 0) {
    Object.assign(this, { x: p.x, z: p.z, y: p.y ?? 0, yaw: p.yaw, v, vy: 0, air: false, airT: 0, lean: 0, leanV: 0, steer: 0, pitch: 0, wheelie: 0, wv: 0, gpitch: 0, pv: 0, spun: 0, drift: 0, burn: 0, rpm: this.spec.idle, gear: 1, shiftT: 0, tuck: 0,
      crash: 0, crashT: 0, slip: 0, skid: 0, rev: 0, revT: 0, shift: this.human ? 0 : undefined, thr: 0, brk: 0, wheelF: 0, wheelR: 0, dive: 0, diveV: 0, impact: 0, offroad: 0, acc: 0, vx: 0, vz: 0, ghostT: 2, scrape: 0, _gy: undefined, rag: null, landed: null });
    this.map.locate(this.x, this.z, -1, this.loc); this.y = this.map.height(this.x, this.z, this.loc); this.s = this.loc.s; return this;
  }
  ground(x, z, hint) { return this.map.height(x, z, this.map.locate(x, z, hint, this._l)); }
  _boosted() { const s = this.spec, k = Math.round(this.bst * 8) / 8; if (this._bs !== s || this._bk !== k) { this._bs = s; this._bk = k; this._bo = { ...s, kw: s.kw * (1 + 1.1 * k), vg: s.vg.map(v => v * (1 + (s.jet ? 0 : .16) * k)) }; } return this._bo; }
  get heading() { return this.yaw + this.drift; }

  // inp: throttle brake steer, plus wheelie / stoppie / rear (buttons, 0..1)
  step(dt, inp) {
    this.impact = 0; this.scrape = 0; if (this.ghostT > 0) this.ghostT -= dt; if (this.crash) return this._crashStep(dt);
    this.bst = lerp(this.bst || 0, this.boost ? 1 : 0, 1 - Math.exp(-dt * 5)); const S = this.bst > .01 ? this._boosted() : this.spec, M = S.m, map = this.map, L = this.loc, e = k => 1 - Math.exp(-dt * k); map.locate(this.x, this.z, L.i ?? -1, L); this.s = L.s;
    const raw = map.rough(L), off = this.offroad = raw * (S.dirt ? .35 : 1), mu = lerp(S.mu, S.dirt ? .95 : .62, raw), v = this.v, bw = inp.wheelie || 0, bs = inp.stoppie || 0, br = inp.rear || 0;
    this.thr = lerp(this.thr, inp.throttle, e(14)); this.brk = lerp(this.brk, Math.max(inp.brake, 0), e(16));

    // --- burnout: front brake + throttle at a standstill spins the rear wheel ---
    const burn = v < 1.2 && !this.air && inp.throttle > .5 && (inp.brake > .5 || br > .5); this.burn = lerp(this.burn, burn ? 1 : 0, e(burn ? 6 : 9));
    if (this.burn > .3 && burn) { const w = clamp(inp.steer, -1, 1) * 2.3 * this.burn, wb = S.wb || .7, fx = this.x + Math.cos(this.yaw) * wb, fz = this.z + Math.sin(this.yaw) * wb; this.yaw += w * dt; const nx = fx - Math.cos(this.yaw) * wb, nz = fz - Math.sin(this.yaw) * wb; if (!map.solid(nx, nz, .35, L, this.y)) { this.x = nx; this.z = nz; } }

    // --- gearbox ---
    const N = S.vg.length, frac = g => v / S.vg[g - 1]; let n = frac(this.gear); this.shiftT = Math.max(0, this.shiftT - dt);
    const launch = this.gear === 1 && n < .42 ? .42 * this.thr : 0, idle = S.idle / S.red; const want = this.burn > .3 ? .86 : N === 1 ? Math.max(idle, lerp(.3, .62, this.thr) * smooth(0, 4, v + this.thr * 4), n) : Math.max(n, idle, launch);
    this.rpm = lerp(this.rpm, (this.air ? Math.max(want, this.thr * .92) : want) * S.red, e(this.shiftT > 0 ? 16 : 24));
    if (this.shiftT <= 0 && !this.air && this.burn < .3) { if (n > lerp(.56, .965, this.thr) && this.gear < N) { this.gear++; this.shiftT = S.shift; } else if (this.gear > 1 && frac(this.gear - 1) < lerp(.40, .80, Math.max(this.thr, this.brk))) { this.gear--; this.shiftT = S.shift * .9; } }

    // --- longitudinal ---
    const latG = Math.abs(Math.tan(this.lean)), grip = Math.sqrt(Math.max(.05, 1 - Math.min(.96, (latG / mu) ** 2))) * mu * M * G, vg = S.vg[this.gear - 1], rf = Math.max(n, launch, idle * 1.5);
    let drive = this.shiftT > 0 ? drive0(this) : N === 1 ? Math.min(S.kw * 930 / Math.max(v, 4.5), M * 3.6) * (n > 1 ? 0 : 1) : S.kw * 1000 * .93 * tq(rf) / PN / vg; drive *= this.thr; this.slip = 0; const push = S.jet ? Math.min(drive, M * 27 * smooth(0, 9, v + 2)) : 0; if (drive > grip * .92) { this.slip = clamp((drive - grip * .92) / grip, 0, 1); drive = grip * .92; }
    if (this.burn > .3) { drive = 0; this.slip = 1; }
    const wh = this.wheelie; let brake = this.brk * M * G * 1.05 * S.brk * (wh > .15 ? .5 : 1) + br * M * G * .30; brake = Math.min(brake, grip * .97); if (this.brk > .8 && v > 8) this.slip = Math.max(this.slip, .15 * this.brk + off * .4);
    if (bs && v > 4 && !this.air) brake = Math.max(brake, M * lerp(7.6, 2.4, smooth(-.15, -.62, wh)));
    // rider folds down behind the screen as the speed builds, sits up to brake and on one wheel
    const fold = smooth(2, 13, v) * lerp(.72, 1, smooth(.2, .8, this.thr) * smooth(.2, .5, v / S.vg.at(-1))) * (1 - .45 * this.brk) * (1 - smooth(.2, .5, wh)) * (1 - smooth(.08, .3, -wh)); this.tuck = lerp(this.tuck, fold, e(3)); const cda = S.cda * lerp(1, .82, S.pose?.up > .4 ? 0 : smooth(.8, .97, this.tuck)) * (1 + Math.max(0, wh) * .3);
    const eng = this.thr < .05 && v > 2 ? M * (.55 + .5 * n) : 0, roll = 60 + off * (420 + v * 36) + Math.abs(this.drift) * M * (this.thr > .3 ? 1.6 : 4.2);
    let F = this.air ? 0 : drive - (v > .15 ? brake + eng + roll : Math.max(0, brake - drive)) - M * G * Math.sin(this.gpitch); if (push > drive && !this.air && this.burn < .3) F += push - drive; if (this.burn > .3) F = -brake; F -= .6 * cda * v * v;
    const a = F / M; this.acc = lerp(this.acc, a, e(12)); this.v = Math.max(0, v + a * dt); if (this.v < .25 && inp.throttle < .04) this.v = 0;

    // --- backing up: once stopped, keep holding the brake and the rider walks the bike backwards ---
    this.revT = inp.reverse && inp.throttle < .1 && this.v < .3 && !this.air && !br && !bs ? this.revT + dt : 0;
    const bk = this.revT > .3 ? 2.9 : 0; this.rev += clamp(bk - this.rev, -9 * dt, 2.6 * dt); if (this.rev > 0) { this.v = 0; this.rpm = lerp(this.rpm, S.idle * 1.35, e(6)); }

    // --- wheelie and stoppie: the bike balances over one wheel ---
    if (!this.air) {
      const R = Math.hypot(S.b, S.h), th = Math.atan2(S.h, S.b), bal = Math.PI / 2 - th; let w = this.wheelie, wv = this.wv, acc;
      // The button lifts the front slowly; from then on the throttle alone keeps it where it is.
      const gas = inp.throttle > .2, stop = br || this.brk > .15; if (bw && v > 1.6 && gas && w > .04) this.hold = 1; if (!gas || stop || bs || w <= .03) this.hold = 0;
      if (w >= 0 && !bs) { // moment about the rear contact patch
        const nat = Math.max(0, Math.min(drive / M, S.jet ? 6 : 99)) * R * Math.sin(th + w) - G * R * Math.cos(th + w), can = v > 1.6 && this.thr > .08 && !stop, k = this.aid >= 1 ? 1 : this.aid * 1.4;
        if ((bw || this.hold && k) && can) { // follow a slowly rising target angle
          const top = bal * .97, rise = bw ? lerp(.26, .46, smooth(0, .3, w)) * (1 - .8 * smooth(top - .22, top, w)) : 0; this.wt = w < .02 ? .02 : clamp(this.wt ?? w, w - .05, w + .05); this.wt = Math.min(top, Math.max(this.wt, .34 * !bw) === this.wt || bw ? this.wt + rise * dt : this.wt + .3 * dt);
          const sway = Math.sin(this.s0 = (this.s0 || 0) + dt * 2.1) * .022 * smooth(.25, .6, w), pd = clamp((this.wt + sway - w) * 70 - (wv - rise) * 15, -13, 12); acc = k >= 1 ? pd : lerp(nat + (w < .55 ? 5 : -.5), pd, k); if (w < .02) wv = Math.max(wv, .28); }
        else { acc = nat - wv * 1.6 - (this.aid >= 1 && w > .22 ? 7 : 0) - br * 12 - this.brk * 14; if (this.aid && nat > 0 && w > .16) acc = Math.min(acc, (.24 - w) * 30 - wv * 6); if (w > .05 && acc > -3 && !bw && nat < 0) acc = -3; this.wt = w; if (this.aid && w > .02) { const down = stop ? 2.1 : 1; acc = Math.max(acc, (-down - wv) * 14); } }
      } else if (w <= 0) { const nat = -(brake / M * R * Math.sin(th - w) - G * R * Math.cos(th - w)); // about the front patch
        if (bs && v > 3.2) { const top = -bal * .92, rate = -.85 * (1 - .8 * smooth(top + .25, top, w)); acc = w < top ? clamp((top - w) * 24 - wv * 8, -11, 11) : clamp((rate - wv) * 14, -11, 11); if (w > -.02) wv = Math.min(wv, -.35); } else acc = Math.max(nat, 5) - wv * 2; } else acc = -9 - wv * 2;
      wv += clamp(acc, -26, 26) * dt; if (!this.aid && w > 0) wv = Math.min(wv, .95); const w1 = w + wv * dt; if ((w > 0 && w1 <= 0) || (w < 0 && w1 >= 0) || (w === 0 && Math.abs(w1) < 1e-5)) { this.diveV += clamp(wv * .16, -.5, .5) * Math.sign(w || 1); if (Math.abs(wv) > 2.6) this.impact = Math.max(this.impact, .14); w = 0; wv = 0; } else w = w1;
      if (w === 0) wv = Math.max(0, wv); this.wheelie = w; this.wv = wv; if (w > 1.32) return this._wipe('loop', 0); if (w < -1.15) return this._wipe('high', 0);
    } else { this.wheelie = lerp(this.wheelie, 0, e(4)); this.wv = 0; }

    // --- lean & steering --- positive = right
    const vv = Math.max(this.v, .5), one = smooth(.12, .4, Math.abs(this.wheelie)), maxLean = Math.min(Math.atan(mu * .985) * S.lean, Math.atan(vv * vv / (G * 3.4))) * lerp(1, .42, one), u = clamp(inp.steer, -1, 1);
    // the rider's weight goes first and the bike follows it; the faster you go, the less lean a full push asks for
    let target = Math.sign(u) * Math.pow(Math.abs(u), 1.25) * maxLean * (this.human ? lerp(.94, .66, smooth(18, 80, vv)) : lerp(1, .8, smooth(35, 80, vv)));
    if (this.human) { this.shift = lerp(this.shift || 0, target, e(Math.abs(target) > Math.abs(this.shift || 0) ? 9 : 12)); target = this.shift; }
    const gd = this.assist ? map.guide(L, this.yaw, vv, this) : null; if (gd) { const settle = clamp((gd.dh * 2.6 - gd.lat * .035) * smooth(3, 14, vv), -.5, .5); target += this.assist * (clamp(gd.ff, -.88, .88) * (u * gd.ff < 0 ? .4 : 1) + settle * (1 - Math.abs(u) * .8)) * (gd.k ?? 1); }
    target = clamp(target, -maxLean, maxLean); const w0 = lerp(8.4, 5.4, smooth(15, 75, vv)) * Math.sqrt(S.turn) * (this.air ? .25 : 1); this.leanV += ((target - this.lean) * w0 * w0 - this.leanV * 2 * w0 * .92) * dt; this.leanV = clamp(this.leanV, -3.6, 3.6); this.lean += this.leanV * dt;
    // rear brake breaks the back wheel loose
    const dT = br && !this.air && this.v > 6 && Math.abs(this.wheelie) < .1 ? (Math.abs(u) > .12 ? Math.sign(u) * (.30 + .42 * Math.abs(u)) : this.drift * .97) : this.human && this.slip > .04 && this.thr > .6 && Math.abs(this.lean) > .3 && !this.air ? Math.sign(this.lean) * Math.min(.13, .03 + this.slip * .3) : 0; this.drift = lerp(this.drift, dT, e(dT ? 3.6 : 4.2)); if (Math.abs(this.drift) < .002) this.drift = 0; if (Math.abs(this.drift) > .1) this.slip = Math.max(this.slip, Math.abs(this.drift) * 1.5);
    if (!this.air && this.burn < .3) { const yr = G * Math.tan(clamp(this.lean, -1.08, 1.08)) / vv + this.drift * 1.15 * smooth(4, 12, vv) * lerp(1, .55, smooth(20, 45, vv)); this.yaw += yr * dt; this.steer = lerp(this.steer, clamp(1.75 * yr / Math.max(vv, 2.2) - this.leanV * lerp(.035, .062, smooth(8, 22, vv)) - this.drift * .9, -.55, .55), e(14)); } else if (this.burn > .3) this.steer = lerp(this.steer, u * .4, e(8));
    if (this.rev > .02) { this.steer = lerp(this.steer, u * .5, e(9)); this.yaw -= this.rev * Math.tan(this.steer) / 1.45 * dt; }
    if (off > .7 && Math.abs(this.lean) > .62 && vv > 17) this.skid += dt * 2.4; else this.skid = Math.max(0, this.skid - dt * 2); if (this.skid > .55) return this._wipe('low', 0);

    // --- integrate ---
    const cx = Math.cos(this.yaw), cz = Math.sin(this.yaw), wb = S.wb || .7; const go = this.v - this.rev; this.vx = cx * go; this.vz = cz * go; this.x += this.vx * dt; this.z += this.vz * dt; this.y += this.vy * dt; map.locate(this.x, this.z, L.i, L);
    const o = map.solid(this.x, this.z, .38, L, this.y); if (o && this.bump(-o.nx, -o.nz, o.pen, o.soft)) return;
    const gy = map.height(this.x, this.z, L), fy = this.ground(this.x + cx * wb, this.z + cz * wb, L.i), ry = this.ground(this.x - cx * wb, this.z - cz * wb, L.i); let slope = Math.atan2(fy - ry, 2 * wb); if (Math.abs(slope) > .62) slope = 0; const cl = Math.max(2, this.v * .8), climb = clamp((gy - (this._gy ?? gy)) / dt, -60, cl); this._gy = gy;
    if (this.air) {
      this.airT += dt; this.vy -= G * dt; const c = bw - bs; this.pv += c * 11 * dt; if (!c) this.pv *= Math.exp(-dt * 2.4); this.pv = clamp(this.pv, -6.4, 6.4); this.gpitch += this.pv * dt; this.spun += this.pv * dt; if (!c && this.aid) this.gpitch += wrap(Math.atan2(this.vy, Math.max(6, this.v)) * .7 - this.gpitch) * dt * 1.7 * this.aid;
      if (this.y <= gy) { const hit = this.vy - clamp(climb, -20, 20), tilt = Math.abs(wrap(this.gpitch + this.wheelie - slope)), flips = Math.floor((Math.abs(this.spun) + .9) / 6.283); this.y = gy; this.air = false; this.vy = 0; this.diveV += clamp(hit * .05, -.9, .9); this.impact = Math.max(this.impact, -hit / 11); this.landed = { t: this.airT, flips: Math.sign(this.spun) * flips }; if (hit < -17 || tilt > .95 || (Math.abs(this.lean) > .8 && hit < -3)) return this._wipe('low', 0); this.gpitch = slope + clamp(wrap(this.gpitch - slope), -.5, .5); }
    } else if (this.vy - G * dt * 1.6 > climb + .9 && this.v > 5) { this.air = true; this.airT = 0; this.spun = 0; this.vy = Math.min(this.vy, 15); this.pv = this.wheelie > .1 ? 1.2 : 0; this.gpitch += this.wheelie; this.wheelie = 0; } else { this.y = gy; this.vy = clamp(climb, -14, 15); }
    if (Math.abs(climb) > 60) { this.y = Math.max(this.y, gy); }

    // --- suspension ---
    if (!this.air) this.gpitch = lerp(this.gpitch, slope, e(22)); const bumps = (noise(this.x * .9, this.z * .9) - .5) * (off + .05) * smooth(2, 18, this.v); const dv = clamp(-this.acc / G, -1, 1.05); this.diveV += ((dv * .05 + bumps * .07 - this.dive) * 210 - this.diveV * 17) * dt; this.dive += this.diveV * dt;
    this.pitch = this.gpitch + this.wheelie; this.wheelR += (this.burn > .3 ? 26 : go + this.slip * 6 * this.thr) / S.wr * dt; this.wheelF += (this.wheelie > .03 ? go * .97 : go) / .3 * dt;
    if (gy < map.sea) return this._wipe('water', 0);
  }

  // hit something: (nx,nz) points into it. returns true when it ends in a crash
  bump(nx, nz, pen, soft = 0) {
    const vn = this.vx * nx + this.vz * nz; this.x -= nx * pen; this.z -= nz * pen; if (vn <= 0) return false; if (this.rev > .02) { this.rev = 0; this.vx = this.vz = 0; return false; } this.impact = Math.max(this.impact, vn / 10); if (vn > (soft ? 15 : 8.5)) { this._wipe('high', 1, nx, nz); return true; }
    const tx = this.vx - nx * vn, tz = this.vz - nz * vn, vt = Math.hypot(tx, tz); if (vt > 1.5) { this.scrape = 1; this.yaw += wrap(Math.atan2(tz, tx) + Math.sign(wrap(Math.atan2(tz, tx) - Math.atan2(nz, nx))) * .03 - this.yaw); this.v = vt * (1 - Math.min(.3, vn * .02)); this.leanV -= Math.sign(nx * -this.vz + nz * this.vx) * vn * .14; } else { this.v *= .15; this.wheelie = 0; this.wv = 0; } this.vx = Math.cos(this.yaw) * this.v; this.vz = Math.sin(this.yaw) * this.v; return false;
  }

  _wipe(kind, bounce, nx = 0, nz = 0) {
    this.crash = kind === 'low' ? 1 : kind === 'water' ? 3 : 2; this.crashT = 0; this.impact = 1.4; this.fallSide = Math.sign(this.lean || this.leanV || (Math.random() - .5)); this.yaw = this.heading; this.drift = 0; let vx = this.vx, vz = this.vz; const fly = kind === 'high' || kind === 'loop';
    const r = this.rag = { x: this.x, y: this.y + .85, z: this.z, vx, vy: fly ? 3.6 + Math.min(2, this.v * .05) : 1.2, vz, roll: 0, spin: Math.min(9, 2 + this.v * .25) * this.fallSide, yaw: this.yaw }; if (kind === 'loop') { r.vx *= .75; r.vz *= .75; }
    if (bounce) { const vn = vx * nx + vz * nz; vx -= nx * vn * 1.35; vz -= nz * vn * 1.35; r.vx = vx * .8 + nx * vn * .15; r.vz = vz * .8 + nz * vn * .15; } this.cvx = vx * .9; this.cvz = vz * .9; this.cspin = (Math.random() - .5) * 5 + this.fallSide * 1.5; this.cvy = fly ? 2.6 : Math.max(0, this.vy); this.gpitch = wrap(this.gpitch + this.wheelie);
  }
  _crashStep(dt) {
    const map = this.map, L = this.loc; this.crashT += dt; const f = lerp(6.6, 9.2, map.rough(L)) * dt, sl = (vx, vz) => { const v = Math.hypot(vx, vz); return v < f ? 0 : 1 - f / v; }; const k = this.y <= (this._cg ?? 1e9) + .05 ? sl(this.cvx, this.cvz) : 1; this.cvx *= k; this.cvz *= k; this.x += this.cvx * dt; this.z += this.cvz * dt; this.v = Math.hypot(this.cvx, this.cvz); this.vx = this.cvx; this.vz = this.cvz; this.yaw += this.cspin * dt; this.cspin *= Math.exp(-dt * (this.v < 2 ? 5 : .8));
    map.locate(this.x, this.z, L.i, L); const push = (p, vx, vz, l, r) => { const o = map.solid(p.x, p.z, r, l, p.y); if (!o) return; const vn = -(p[vx] * o.nx + p[vz] * o.nz); if (vn > 0) { p[vx] += o.nx * vn * 1.3; p[vz] += o.nz * vn * 1.3; } p.x += o.nx * o.pen; p.z += o.nz * o.pen; }; push(this, 'cvx', 'cvz', L, .5);
    const gy = this._cg = Math.max(map.sea - 1.5, map.height(this.x, this.z, L)); this.cvy -= G * dt; this.y = Math.max(gy, this.y + this.cvy * dt); if (this.y <= gy) this.cvy = Math.max(0, -this.cvy * .25);
    this.lean = lerp(this.lean, this.fallSide * 1.33, 1 - Math.exp(-dt * 7)); this.gpitch = lerp(this.gpitch, 0, Math.min(1, dt * 3)); this.pitch = this.gpitch; this.thr = 0; this.brk = 0; this.rpm = lerp(this.rpm, 0, dt * 2); this.wheelR += this.v * dt; this.scrape = this.y <= gy + .02 && this.v > 2 ? 1 : 0; this.slip = 0; this.burn = 0; this.wheelie = 0; this.wv = 0; this.air = false; this.steer = lerp(this.steer, .35 * this.fallSide, dt * 4);
    const r = this.rag; r.vy -= G * dt; r.x += r.vx * dt; r.y += r.vy * dt; r.z += r.vz * dt; map.locate(r.x, r.z, this._r.i ?? L.i, this._r); push(r, 'vx', 'vz', this._r, .35); const rg = Math.max(map.sea - 1.5, map.height(r.x, r.z, this._r)) + .16; r.g = rg - .16; if (r.y < rg) { r.y = rg; r.vy = Math.max(0, -r.vy * .3); const q = sl(r.vx, r.vz); r.vx *= q * .999; r.vz *= q * .999; r.spin *= Math.exp(-dt * 1.1); } if (Math.hypot(r.vx, r.vz) < 1.2) r.spin *= Math.exp(-dt * 6); r.roll += r.spin * dt;
    if (this.crashT > 3.1) { this.place(map.respawn(this)); this.respawned = 1; }
  }
}
const drive0 = () => 0;

// computer riders: follow a racing line with a look-ahead speed target (circuit only)
export class AI {
  constructor(sim, skill, lane, seed) { this.sim = sim; this.skill = skill; this.lane = lane; this.seed = seed; this.in = { throttle: 0, brake: 0, steer: 0 }; sim.assist = 0; this.t = seed * 9; }
  think(dt, others) {
    const b = this.sim, tr = b.map; this.t += dt; const v = Math.max(b.v, 3), L = b.loc, la = clamp(v * .55, 6, 42), p = tr.at(b.s + la); let line = this.lane + Math.sin(this.t * .21 + this.seed) * 1.0; const kA = tr.k[tr.at(b.s + la * 1.4).i]; line = clamp(line + clamp(kA * 260, -2.6, 2.6), -4, 4);
    for (const o of others) if (o !== b && !o.crash) { const ds = o.s - b.s; if (ds > 1 && ds < 16 && o.v < b.v + 1 && Math.abs(o.loc.lat - line) < 1.6) line += o.loc.lat > 0 ? -2.6 : 2.6; }
    line = clamp(line, -4.2, 4.2); const tx = p.x - p.tz * line, tz = p.z + p.tx * line, er = wrap(Math.atan2(tz - b.z, tx - b.x) - b.yaw), curv = 2 * Math.sin(er) / la, need = Math.atan(v * v * curv / G), mx = Math.min(Math.atan(b.spec.mu * .985) * b.spec.lean, Math.atan(v * v / (G * 3.4))) * lerp(1, .8, smooth(35, 80, v)), r = clamp(need * 1.12 / mx, -1, 1); this.in.steer = Math.sign(r) * Math.pow(Math.abs(r), .8);
    const vt = Math.min(tr.vmax[L.i ?? 0], tr.vmax[tr.at(b.s + v * .25).i]) * this.skill * .97, d = vt - v; this.in.throttle = clamp(d * .35 + .25, 0, 1) * (Math.abs(b.lean) > .8 ? .5 : 1); this.in.brake = d < -1.2 ? clamp(-d * .16, 0, 1) : 0; return this.in;
  }
}
