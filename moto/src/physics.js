// Motorcycle dynamics: lean-to-steer, friction circle, gearbox, aero, suspension pitch,
// wheelies / stoppies, off-road, guard rails, crashes. SI units.
import { clamp, lerp, smooth, RAIL_AT, ROAD_HALF, noise } from './track.js';
const G = 9.81, M = 275, WR = .315; // bike + rider mass, rear wheel radius
const GEARS = [0, 2.6, 2.05, 1.7, 1.48, 1.32, 1.21], PRIMARY = 1.65 * 2.62;
export const IDLE = 1300, REDLINE = 14200;
const torque = r => { r = clamp(r, 0, 15000) / 1000; return 114 * (.42 + .58 * smooth(1, 8.5, r)) * (1 - .30 * smooth(11.4, 14.6, r)) * (r > 14.3 ? 0 : 1); };

export class BikeSim {
  constructor(track, world) { this.track = track; this.world = world; this.loc = {}; this._l = {}; this.assist = 1; this.reset(0, 0); }
  reset(s, lat = 0, v = 0) {
    const p = this.track.at(s, lat); Object.assign(this, { x: p.x, z: p.z, y: p.y, yaw: p.yaw, v, vy: 0, air: false, lean: 0, leanV: 0, steer: 0, pitch: 0, pitchV: 0, wheelie: 0, gpitch: 0, rpm: IDLE, gear: 1, shiftT: 0, clutch: 1, tuck: 0,
      crash: 0, crashT: 0, slip: 0, skid: 0, thr: 0, brk: 0, wheelF: 0, wheelR: 0, dive: 0, diveV: 0, impact: 0, offroad: 0, acc: 0, vx: 0, vz: 0, rough: 0, ghostT: 2, scrape: 0, _gy: undefined, rag: null });
    this.track.locate(this.x, this.z, -1, this.loc); this.s = this.loc.s; return this;
  }
  ground(x, z, hint) { const l = this.track.locate(x, z, hint, this._l); return this.track.height(x, z, l); }

  step(dt, inp) {
    this.impact = 0; this.scrape = 0; if (this.ghostT > 0) this.ghostT -= dt;
    if (this.crash) return this._crashStep(dt);
    const tr = this.track, L = this.loc; tr.locate(this.x, this.z, L.i ?? -1, L); this.s = L.s;
    const alat = Math.abs(L.lat), off = this.offroad = smooth(ROAD_HALF, ROAD_HALF + 1.8, alat); const mu = lerp(1.28, .62, off);
    this.thr = lerp(this.thr, inp.throttle, 1 - Math.exp(-dt * 14)); this.brk = lerp(this.brk, inp.brake, 1 - Math.exp(-dt * 16)); const v = this.v;

    // --- gearbox ---
    const ratio = GEARS[this.gear] * PRIMARY, wr = v / WR * ratio * 9.549; this.shiftT = Math.max(0, this.shiftT - dt);
    const slipClutch = this.gear === 1 && wr < 5200 ? this.thr : 0; const want = Math.max(wr, IDLE + slipClutch * 5200); this.rpm = lerp(this.rpm, want, 1 - Math.exp(-dt * (this.shiftT > 0 ? 16 : 26)));
    if (this.shiftT <= 0 && !this.air) { const up = lerp(7600, 13700, this.thr); if (wr > up && this.gear < 6) { this.gear++; this.shiftT = .11; this.shifted = 1; } else if (this.gear > 1) { const lower = v / WR * GEARS[this.gear - 1] * PRIMARY * 9.549; if (lower < lerp(5200, 11200, Math.max(this.thr, this.brk))) { this.gear--; this.shiftT = .1; this.shifted = -1; } } }

    // --- longitudinal ---
    const latG = Math.abs(Math.tan(this.lean)); const gripLeft = Math.sqrt(Math.max(.04, 1 - Math.min(.97, (latG / mu) ** 2))) * mu * M * G;
    let drive = this.shiftT > 0 ? 0 : torque(Math.max(this.rpm, 4200 * this.thr)) * ratio * .93 / WR * this.thr; drive = Math.min(drive, M * G * .98); // front wheel lift limit
    const tc = gripLeft * .92; this.slip = 0; if (drive > tc) { this.slip = clamp((drive - tc) / tc, 0, 1); drive = tc; }
    const brake = Math.min(this.brk * M * G * 1.08, gripLeft * .97); if (this.brk > .8 && v > 8) this.slip = Math.max(this.slip, .18 * this.brk + off * .4);
    const cda = lerp(.47, .385, this.tuck); this.tuck = lerp(this.tuck, v > 38 && this.thr > .7 && Math.abs(this.lean) < .35 ? 1 : 0, 1 - Math.exp(-dt * 2.6));
    const eng = this.thr < .05 && v > 2 ? 190 + 26 * ratio : 0; const roll = 60 + off * (520 + v * 42); let F = 0;
    if (!this.air) { F = drive - (v > .15 ? brake + eng + roll : Math.max(0, brake - drive)) - M * G * L.slope * Math.cos(this.yaw - Math.atan2(L.tz, L.tx)) * .85; } F -= .5 * 1.2 * cda * v * v;
    const a = F / M; this.acc = lerp(this.acc, a, 1 - Math.exp(-dt * 12)); this.v = Math.max(0, v + a * dt); if (this.v < .25 && inp.throttle < .04) this.v = 0;

    // --- lean & steering --- positive = right
    const vv = Math.max(this.v, .5), maxLean = Math.min(Math.atan(mu * .985), Math.atan(vv * vv / (G * 4.2)));
    const u = clamp(inp.steer, -1, 1), hdg = Math.atan2(L.tz, L.tx); let dh = hdg - this.yaw; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); const along = Math.cos(dh);
    let target = Math.sign(u) * Math.pow(Math.abs(u), 1.25) * maxLean * lerp(1, .8, smooth(35, 80, vv));
    if (this.assist && along > .5 && alat < 9) { // rider aid: hold the curve of the road and settle parallel to it when you let go
      const look = tr.at(L.s + vv * .32), ff = Math.atan(vv * vv * tr.k[look.i] / G); const settle = clamp((dh * 2.6 - L.lat * .035) * smooth(3, 14, vv), -.5, .5); const free = 1 - Math.abs(u) * .8;
      target += this.assist * (clamp(ff, -.88, .88) * (u * ff < 0 ? .4 : 1) + settle * free); }
    target = clamp(target, -maxLean, maxLean);
    const w = lerp(8.2, 5.4, smooth(15, 75, vv)) * (this.air ? .25 : 1); this.leanV += ((target - this.lean) * w * w - this.leanV * 2 * w * .92) * dt; this.leanV = clamp(this.leanV, -3.4, 3.4); this.lean += this.leanV * dt;
    if (!this.air) { const bankFx = -L.bank * along; const yr = G * Math.tan(clamp(this.lean + bankFx * -.6, -1.05, 1.05)) / vv; this.yaw += yr * dt; this.steer = lerp(this.steer, clamp(1.42 * yr / Math.max(vv, 2.2) * 1.25 - this.leanV * .035, -.5, .5), 1 - Math.exp(-dt * 14)); }
    // sliding out: too much lean for the surface
    if (off > .7 && Math.abs(this.lean) > .62 && vv > 17) { this.skid += dt * 2.4; } else this.skid = Math.max(0, this.skid - dt * 2); if (this.skid > .55) return this._wipe('low', 0);

    // --- integrate ---
    const cx = Math.cos(this.yaw), cz = Math.sin(this.yaw); this.vx = cx * this.v; this.vz = cz * this.v; this.x += this.vx * dt; this.z += this.vz * dt; this.y += this.vy * dt;
    tr.locate(this.x, this.z, L.i, L); this._walls(L); if (this.crash) return;
    const gy = tr.height(this.x, this.z, L); const fy = this.ground(this.x + cx * .72, this.z + cz * .72, L.i), ry = this.ground(this.x - cx * .72, this.z - cz * .72, L.i); const slope = Math.atan2(fy - ry, 1.44);
    const climb = (gy - (this._gy ?? gy)) / dt; this._gy = gy;
    if (this.air) { this.vy -= G * dt; if (this.y <= gy) { const hit = this.vy - clamp(climb, -20, 20); this.y = gy; this.air = false; this.diveV += hit * .05; this.impact = Math.max(this.impact, -hit / 9); if (hit < -11 || (Math.abs(this.lean) > .75 && hit < -3)) return this._wipe('low', 0); } }
    else if (this.vy - G * dt * 1.6 > climb + .9 && this.v > 12) { this.air = true; this.vy = Math.min(this.vy, 9); } else { this.y = gy; this.vy = clamp(climb, -14, 14); }
    if (Math.abs(climb) > 30) { this.y = gy; this.air = false; }

    // --- pitch: suspension, wheelie, stoppie ---
    this.gpitch = lerp(this.gpitch, this.air ? this.gpitch - .1 * dt : slope, 1 - Math.exp(-dt * 22)); const bumps = (noise(this.x * .9, this.z * .9) - .5) * (off * 1.0 + .06) * smooth(2, 18, this.v); this.rough = bumps;
    const dv = clamp(-this.acc / G, -1, 1.05); this.diveV += ((dv * .05 + bumps * .07 - this.dive) * 210 - this.diveV * 17) * dt; this.dive += this.diveV * dt;
    const lift = this.gear <= 3 && this.thr > .93 && this.acc > 6.4 && Math.abs(this.lean) < .3 ? .2 * smooth(6.4, 9, this.acc) : this.brk > .95 && this.acc < -9 && this.v > 5 ? -.09 : 0; this.wheelie = lerp(this.wheelie, lift, 1 - Math.exp(-dt * (Math.abs(lift) > Math.abs(this.wheelie) ? 2.4 : 5)));
    this.pitch = this.gpitch + this.wheelie - this.dive; this.wheelR += this.v / WR * dt; this.wheelF += (this.wheelie > .03 ? this.v * .97 : this.v) / .3 * dt;
    if (gy < .3) return this._wipe('water', 0);
  }

  _walls(L) {
    const tr = this.track, side = Math.sign(L.lat), lim = RAIL_AT - .42, a = Math.abs(L.lat); const rail = (side > 0 ? tr.railR : tr.railL)[L.i], bar = this.world?.barS && L.s > this.world.barS[0] && L.s < this.world.barS[1];
    if ((rail || bar) && a > lim && a < lim + 2.6) {
      const nx = -L.tz * side, nz = L.tx * side, vn = this.vx * nx + this.vz * nz; // outward normal speed
      this.x -= nx * (a - lim); this.z -= nz * (a - lim); L.lat = side * lim;
      if (vn > 0) { this.impact = Math.max(this.impact, vn / 10); this.scrape = 1; if (vn > 8.5) return this._wipe('high', 1, nx, nz); const hdg = Math.atan2(L.tz, L.tx); let dh = hdg - this.yaw; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); const fwd = Math.abs(dh) < Math.PI / 2 ? dh : dh - Math.sign(dh) * Math.PI; this.yaw += fwd * 1.06; this.v *= 1 - vn * .035; this.leanV -= side * vn * .16; }
    }
    if (a > 9 && this.world) { const o = this.world.obstacle(this.x, this.z, .35); if (o) { const vn = -(this.vx * o.nx + this.vz * o.nz); this.x += o.nx * o.pen; this.z += o.nz * o.pen; if (vn > 7) return this._wipe('high', 1, -o.nx, -o.nz); if (vn > 0) { this.v *= .5; this.impact = .5; } } }
  }

  _wipe(kind, bounce, nx = 0, nz = 0) {
    this.crash = kind === 'low' ? 1 : kind === 'high' ? 2 : 3; this.crashT = 0; this.impact = 1.4; this.fallSide = Math.sign(this.lean || this.leanV || (Math.random() - .5)); let vx = this.vx, vz = this.vz;
    const r = this.rag = { x: this.x, y: this.y + .85, z: this.z, vx, vy: kind === 'high' ? 4.5 : 1.2, vz, roll: 0, spin: Math.min(9, this.v * .3) * this.fallSide, yaw: this.yaw };
    if (bounce) { const vn = vx * nx + vz * nz; vx -= nx * vn * 1.35; vz -= nz * vn * 1.35; r.vx = vx * .8 + nx * vn * .15; r.vz = vz * .8 + nz * vn * .15; } this.cvx = vx * .9; this.cvz = vz * .9; this.cspin = (Math.random() - .5) * 5 + this.fallSide * 1.5; this.bounced = bounce; this.cvy = kind === 'high' ? 2.6 : 0;
  }
  _crashStep(dt) {
    this.crashT += dt; const f = kindFric(this.loc) * dt, sl = (vx, vz) => { const v = Math.hypot(vx, vz); return v < f ? 0 : 1 - f / v; }; const k = sl(this.cvx, this.cvz); this.cvx *= k; this.cvz *= k; this.x += this.cvx * dt; this.z += this.cvz * dt; this.v = Math.hypot(this.cvx, this.cvz); this.vx = this.cvx; this.vz = this.cvz; this.yaw += this.cspin * dt; this.cspin *= Math.exp(-dt * (this.v < 2 ? 5 : .8));
    this.track.locate(this.x, this.z, this.loc.i, this.loc); const L = this.loc, tr = this.track, side = Math.sign(L.lat), rail = (side > 0 ? tr.railR : tr.railL)[L.i], lim = RAIL_AT - .5;
    if (rail && Math.abs(L.lat) > lim && Math.abs(L.lat) < lim + 2.5) { const nx = -L.tz * side, nz = L.tx * side, vn = this.cvx * nx + this.cvz * nz; if (vn > 0) { this.cvx -= nx * vn * 1.3; this.cvz -= nz * vn * 1.3; } this.x -= nx * (Math.abs(L.lat) - lim); this.z -= nz * (Math.abs(L.lat) - lim); }
    const gy = Math.max(-1.2, tr.height(this.x, this.z, L)); this.cvy -= G * dt; this.y = Math.max(gy, this.y + this.cvy * dt); if (this.y <= gy) this.cvy = Math.max(0, -this.cvy * .25);
    this.lean = lerp(this.lean, this.fallSide * 1.33, 1 - Math.exp(-dt * 7)); this.gpitch = lerp(this.gpitch, 0, dt * 2); this.pitch = this.gpitch; this.thr = 0; this.brk = 0; this.rpm = lerp(this.rpm, 0, dt * 2); this.wheelR += this.v * dt; this.scrape = this.y <= gy + .02 && this.v > 2 ? 1 : 0; this.slip = 0; this.wheelie = 0; this.steer = lerp(this.steer, .35 * this.fallSide, dt * 4);
    const r = this.rag; r.vy -= G * dt; r.x += r.vx * dt; r.y += r.vy * dt; r.z += r.vz * dt; tr.locate(r.x, r.z, L.i, this._l); const rg = Math.max(-1.2, tr.height(r.x, r.z, this._l)) + .16; if (r.y < rg) { r.y = rg; r.vy = Math.max(0, -r.vy * .3); const q = sl(r.vx, r.vz); r.vx *= q * .999; r.vz *= q * .999; r.spin *= Math.exp(-dt * 1.1); } const rv = Math.hypot(r.vx, r.vz); if (rv < 1.2) r.spin *= Math.exp(-dt * 6); r.roll += r.spin * dt;
    if (this.crashT > 3.1) { const s = this.s; this.reset(s, clamp(L.lat, -2.5, 2.5) * .5, 0); this.respawned = 1; }
  }
}
const kindFric = l => Math.abs(l.lat ?? 0) > 6 ? 9.2 : 6.6;

// computer riders: follow a racing line with a look-ahead speed target
export class AI {
  constructor(sim, skill, lane, seed) { this.sim = sim; this.skill = skill; this.lane = lane; this.seed = seed; this.in = { throttle: 0, brake: 0, steer: 0 }; sim.assist = 0; this.t = seed * 9; }
  think(dt, others) {
    const b = this.sim, tr = b.track; this.t += dt; const v = Math.max(b.v, 3), L = b.loc, la = clamp(v * .55, 6, 42), p = tr.at(b.s + la); let line = this.lane + Math.sin(this.t * .21 + this.seed) * 1.0; const kA = tr.k[tr.at(b.s + la * 1.4).i]; line = clamp(line + clamp(kA * 260, -2.6, 2.6), -4, 4);
    for (const o of others) if (o !== b && !o.crash) { let ds = o.s - b.s; if (ds > 1 && ds < 16 && o.v < b.v + 1 && Math.abs(o.loc.lat - line) < 1.6) line += o.loc.lat > 0 ? -2.6 : 2.6; }
    line = clamp(line, -4.2, 4.2); const tx = p.x - p.tz * line, tz = p.z + p.tx * line; let e = Math.atan2(tz - b.z, tx - b.x) - b.yaw; e = Math.atan2(Math.sin(e), Math.cos(e)); const curv = 2 * Math.sin(e) / la, need = Math.atan(v * v * curv / G); const mx = Math.min(Math.atan(1.26), Math.atan(v * v / (G * 4.2))) * lerp(1, .8, smooth(35, 80, v)); const r = clamp(need * 1.12 / mx, -1, 1); this.in.steer = Math.sign(r) * Math.pow(Math.abs(r), .8);
    const vt = Math.min(tr.vmax[L.i ?? 0], tr.vmax[tr.at(b.s + v * .25).i]) * this.skill * .97, d = vt - v; this.in.throttle = clamp(d * .35 + .25, 0, 1) * (Math.abs(b.lean) > .8 ? .5 : 1); this.in.brake = d < -1.2 ? clamp(-d * .16, 0, 1) : 0; return this.in;
  }
}
