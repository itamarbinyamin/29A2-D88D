// City traffic and police. Traffic follows fixed loops driven by a shared clock, so friends meet the same cars;
// each phone only adds its own small delay when a rider is in the way.
import * as THREE from 'three';
import { clamp, lerp, smooth, mulberry } from './track.js';
import { X0, Z0, BX, BZ, NX, NZ, RING, ringD } from './city.js';
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const COL = ['#d8dadb', '#16181b', '#8d9296', '#7c1216', '#123a6e', '#e7e4da', '#2f4a3a', '#5b5f66', '#b9812a'], TAXI = '#f0b400', LEN = [2.15, 2.3, 2.4, 2.5]; // hatch sedan suv van (half length)
const KINDS = ['hatch', 'sedan', 'suv', 'van'];

export class Traffic {
  constructor(city, world, models, low) {
    this.city = city; this.world = world; this.low = low; this.clock = Date.now() / 1000; this.cars = []; this.near = 0; this.cops = []; this.wanted = 0; this.heat = 0; this.lost = 0; this.busted = 0; this.enabled = true; this.ev = []; this.siren = 0;
    const R = mulberry(23); let n = 0; city.loops.forEach((l, k) => { for (let i = 0; i < l.n; i++) { const cop = n % 11 === 5, taxi = !cop && R() < .14; this.cars.push({ l, o: i * l.T / l.n + R() * 3, lag: 0, stop: 0, kind: cop || taxi ? 1 : Math.floor(R() * 4), col: cop ? '#f2f4f6' : taxi ? TAXI : COL[Math.floor(R() * COL.length)], cop, taxi, x: 0, z: 0, yaw: 0, v: 0, miss: 0, id: n }); n++; } });
    this.parked = city.parked.map(p => ({ ...p, col: COL[p.col], v: 0, parked: 1 }));
    const mat = this.mat = world._mat({ vertexColors: true, roughness: .5, metalness: 0 }, { vs: 'varying vec2 cu;varying vec3 ic;', vm: 'cu=uv;\n#ifdef USE_INSTANCING_COLOR\nic=instanceColor;\n#else\nic=vec3(1.);\n#endif\n', fs: 'varying vec2 cu;varying vec3 ic;float ck,cp;', lamp: '1.6' },
      'ck=cu.y;cp=step(.12,ck)*step(ck,.38);vec3 vc=vColor.rgb/max(ic,vec3(.001));diffuseColor.rgb=mix(vc,vColor.rgb,cp);', '', 'float gg=step(.88,ck);float roughnessFactor=mix(mix(cu.x,.09,cp),.05,gg);',
      'float hl=step(.38,ck)*step(ck,.62),tl=step(.62,ck)*step(ck,.88);totalEmissiveRadiance+=vec3(1.,.9,.7)*hl*(.75+night*7.)+vec3(1.,.03,.02)*tl*(.85+night*2.6);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.02),gg*.6);', 'car');
    (world.carMats ||= []).push(mat); if (world.mirror) { mat.envMap = world.mirror.texture; mat.envMapIntensity = 1.5; } const met = mat.onBeforeCompile; mat.onBeforeCompile = s => { met(s); s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=gg*.45;'); };
    const geo = (g, k) => { let m; g.scene.traverse(o => { if (o.isMesh && (o.name === k || o.parent?.name === k)) m = o; }); g.scene.updateMatrixWorld(true); const a = m.geometry.clone(), p = a.attributes.position, q = a.attributes.normal, P = new Float32Array(p.count * 3), N = new Float32Array(p.count * 3), v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).toArray(P, i * 3); v.fromBufferAttribute(q, i).applyMatrix3(nm).normalize().toArray(N, i * 3); } a.setAttribute('position', new THREE.BufferAttribute(P, 3)); a.setAttribute('normal', new THREE.BufferAttribute(N, 3)); a.rotateY(Math.PI / 2); a.computeBoundingBox(); return a; }; // models face +Z, traffic drives along +X
    const im = (g, n, sh) => { const m = new THREE.InstancedMesh(g, mat, n); m.setColorAt(0, new THREE.Color(1, 1, 1)); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = sh; m.receiveShadow = sh; m.count = 0; world.scene.add(m); return m; };
    this.hi = KINDS.map(k => im(geo(models.cars, k), 14, true)); this.lo = KINDS.map(k => im(geo(models.carsLo, k), 90, false));
    // police light bar + taxi sign
    const bar = new THREE.BoxGeometry(.32, .13, .52).translate(0, 1.53, 0); this.bars = ['z', 'z'].map((_, i) => { const m = new THREE.InstancedMesh(bar.clone().translate(0, 0, i ? .3 : -.3), new THREE.MeshBasicMaterial({ color: i ? 0x2040ff : 0xff1010 }), 24); m.frustumCulled = false; m.count = 0; world.scene.add(m); return m; });
    this.taxiS = new THREE.InstancedMesh(new THREE.BoxGeometry(.25, .16, .6).translate(0, 1.55, 0), new THREE.MeshStandardMaterial({ color: 0xffe9a0, emissive: 0xffc040, emissiveIntensity: .7 }), 30); this.taxiS.frustumCulled = false; this.taxiS.count = 0; world.scene.add(this.taxiS);
    const dc = document.createElement('canvas'); dc.width = 256; dc.height = 64; const x = dc.getContext('2d'); x.fillStyle = '#0b2f8a'; x.fillRect(0, 0, 256, 64); x.fillStyle = '#fff'; x.font = '900 46px Rubik, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('POLICE', 128, 34); const dt = new THREE.CanvasTexture(dc); dt.colorSpace = THREE.SRGBColorSpace; const dg = new THREE.PlaneGeometry(1.9, .34);
    this.door = [1, -1].map(s => { const m = new THREE.InstancedMesh(dg.clone().rotateY(s > 0 ? 0 : Math.PI).translate(-.1, .74, s * (geo(models.cars, 'sedan').boundingBox?.max.z ?? .95)), new THREE.MeshStandardMaterial({ map: dt, roughness: .5 }), 24); m.frustumCulled = false; m.count = 0; world.scene.add(m); return m; });
    const sc = document.createElement('canvas'); sc.width = 64; sc.height = 32; const sx = sc.getContext('2d'); sx.filter = 'blur(4px)'; sx.fillStyle = '#000'; sx.fillRect(7, 7, 50, 18); const st = new THREE.CanvasTexture(sc); this.shade = new THREE.InstancedMesh(new THREE.PlaneGeometry(5.3, 2.35).rotateX(-Math.PI / 2).translate(0, .02, 0), new THREE.MeshBasicMaterial({ map: st, transparent: true, opacity: .85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), 130); this.shade.frustumCulled = false; this.shade.count = 0; this.shade.renderOrder = 4; world.scene.add(this.shade);
    this.M = new THREE.Matrix4(); this.Q = new THREE.Quaternion(); this.P = new THREE.Vector3(); this.S = new THREE.Vector3(1, 1, 1); this.C = new THREE.Color(); this.F = new THREE.Vector3(); this.UP = new THREE.Vector3(0, 1, 0);
  }
  // riders: array of {x,z,yaw,v}; t: shared clock in seconds
  step(dt, t, riders) {
    this.clock = t; const o = this._o ||= {};
    for (const c of this.cars) {
      const p = c.l.at(t + c.o - c.lag, o); c.x = p.x; c.z = p.z; c.yaw = p.yaw; c.v = c.stop > .5 ? 0 : p.v; let block = 0; const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw);
      for (const r of riders) { const dx = r.x - c.x, dz = r.z - c.z; if (Math.abs(dx) > 26 || Math.abs(dz) > 26) continue; const f = dx * cs + dz * sn, s = Math.abs(-dx * sn + dz * cs), look = 4.6 + p.v * .75; if (f > 0 && f < look && s < 1.7 && r.v * Math.cos(r.yaw - c.yaw) < p.v - .5) block = 1; }
      for (const k of this.cops) { const dx = k.x - c.x, dz = k.z - c.z, f = dx * cs + dz * sn, s = Math.abs(-dx * sn + dz * cs); if (f > 0 && f < 9 && s < 1.9) block = 1; }
      c.stop = lerp(c.stop, block, 1 - Math.exp(-dt * (block ? 6 : 1.6))); if (c.stop > .02) c.lag += dt * c.stop; else if (c.lag > 0) c.lag = Math.max(0, c.lag - dt * .25);
      if (c.lag > c.l.T / c.l.n * .6) { // the car behind would catch up: jump back to schedule once nobody can see it
        if (!riders.some(r => (r.x - c.x) ** 2 + (r.z - c.z) ** 2 < 150 ** 2)) c.lag = 0; }
    }
  }
  // hit test for the rider's own bike; returns events
  collide(b, dt) {
    if (b.crash || b.ghostT > 0 || b.y > this.city.base(b.x, b.z) + 1.35) return; const hit = (c, bonus) => {
      const dx = b.x - c.x, dz = b.z - c.z; if (Math.abs(dx) > 9 || Math.abs(dz) > 9) return; const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw), f = dx * cs + dz * sn, s = -dx * sn + dz * cs, L = LEN[c.kind] + .35, W = .93 + .32; const rv = Math.hypot(b.vx - cs * c.v, b.vz - sn * c.v);
      if (Math.abs(f) < L && Math.abs(s) < W) { const pf = L - Math.abs(f), ps = W - Math.abs(s); let nx, nz, pen; if (ps < pf) { nx = -sn * Math.sign(s); nz = cs * Math.sign(s); pen = ps; } else { nx = cs * Math.sign(f); nz = sn * Math.sign(f); pen = pf; }
        const vn = -((b.vx - cs * c.v) * nx + (b.vz - sn * c.v) * nz); b.x += nx * pen; b.z += nz * pen; if (vn > 7.5) { b._wipe('high', 1, -nx, -nz); this.ev.push('hit'); return 1; } if (vn > 0) { b.impact = Math.max(b.impact, vn / 9); if (ps < pf) { b.leanV += Math.sign(nx * -Math.sin(b.yaw) + nz * Math.cos(b.yaw)) * vn * .12; b.v *= 1 - Math.min(.3, vn * .03); } else b.v = Math.max(0, b.v - vn); if (vn > 2.5) this.ev.push('scrape'); } c.miss = 3; return 1; }
      if (bonus && c.miss <= 0 && rv > 11 && b.v > 14 && Math.abs(f) < L && Math.abs(s) < W + 1.05) { c.miss = 6; this.ev.push('miss'); } };
    for (const c of this.cars) { if (c.miss > 0) c.miss -= dt; hit(c, true); if (b.crash) return; } for (const c of this.parked) { hit(c, false); if (b.crash) return; } for (const c of this.cops) { hit(c, false); if (b.crash) return; }
  }
  // --- police ---
  police(dt, b, playing) {
    if (!this.enabled || !playing) { this.wanted = this.heat = 0; this.cops.length = 0; this.siren = 0; return; }
    let seen = 1e9; for (const c of this.cars) if (c.cop) seen = Math.min(seen, Math.hypot(c.x - b.x, c.z - b.z)); let near = 1e9; for (const k of this.cops) near = Math.min(near, Math.hypot(k.x - b.x, k.z - b.z));
    if (!this.wanted) { this.heat = seen < 60 && b.v > 27.8 ? this.heat + dt * (b.v / 28) : Math.max(0, this.heat - dt * .4); if (this.heat > 1.1 || (seen < 70 && this.crime)) { this.wanted = 1; this.wt = 0; this.lost = 0; this.bust = 0; this.ev.push('chase'); const c = this.cars.filter(c => c.cop).sort((a, d) => Math.hypot(a.x - b.x, a.z - b.z) - Math.hypot(d.x - b.x, d.z - b.z))[0]; this._spawn(b, c && seen < 70 ? c : null); } this.crime = 0; this.siren = 0; return; }
    this.crime = 0; this.wt += dt; const lvl = this.wt > 55 ? 3 : this.wt > 22 ? 2 : 1; if (lvl > this.wanted) { this.wanted = lvl; this.ev.push('level'); } while (this.cops.length < this.wanted) this._spawn(b);
    const slow = b.v < 2.5 || b.crash; this.bust = near < 8 && slow ? this.bust + dt : Math.max(0, this.bust - dt); this.lost = near > 105 ? this.lost + dt : Math.max(0, this.lost - dt * 2); this.siren = clamp(1 - near / 170, 0, 1);
    if (this.bust > 2.4) { this.ev.push('busted'); this.end(); return; } if (this.lost > 9) { this.ev.push('escaped'); this.end(); return; }
    for (const k of this.cops) this._drive(k, b, dt);
  }
  end() { this.lvl = this.wanted; this.wanted = 0; this.heat = -4; this.cops.length = 0; this.siren = 0; }
  _spawn(b, from) { let p; if (from) p = { x: from.x, z: from.z, yaw: from.yaw }; else { const a = b.yaw + Math.PI + (Math.random() - .5) * 1.6, d = 85 + Math.random() * 40; p = this.city.toRoad(clamp(b.x + Math.cos(a) * d, -RING.x, RING.x), clamp(b.z + Math.sin(a) * d, -RING.z, RING.z), b.yaw); } this.cops.push({ x: p.x, z: p.z, yaw: p.yaw, v: Math.min(b.v, 20), kind: 1, col: '#f2f4f6', cop: 1, chase: 1, stuck: 0, far: 0 }); }
  _drive(k, b, dt) {
    const C = this.city, L = k.L ||= {}, P = k.P ||= {}; C.locate(k.x, k.z, 0, L); C.locate(b.x, b.z, 0, P); const dx = b.x - k.x, dz = b.z - k.z, D = Math.hypot(dx, dz); let tx = b.x + b.vx * Math.min(1, D / 40), tz = b.z + b.vz * Math.min(1, D / 40), straight = D < 26 || !L.inG && !P.inG;
    if (!straight && L.inG) { const onV = L.ad < 9, onH = L.bd < 9, px = X0 + P.ii * BX, pz = Z0 + P.jj * BZ; if ((onV && P.ad < 10 && L.ii === P.ii) || (onH && P.bd < 10 && L.jj === P.jj)) straight = true; else { const j = clamp(P.jj, 0, NZ), i = clamp(P.ii, 0, NX), wx = X0 + i * BX, wz = Z0 + j * BZ, mx = X0 + clamp(L.ii, 0, NX) * BX, mz = Z0 + clamp(L.jj, 0, NZ) * BZ; const pv = P.ad < P.bd; // player rides a north-south street
          if (pv) { if (onH && !(onV && L.ii === i)) { tx = wx; tz = mz; } else { tx = mx; tz = L.ii === i ? b.z : wz; } } else { if (onV && !(onH && L.jj === j)) { tx = mx; tz = wz; } else { tz = mz; tx = L.jj === j ? b.x : wx; } } if (onV && onH) { if (pv ? L.ii !== i : L.jj === j) { tx = wx; tz = mz; } else { tx = mx; tz = pv ? b.z : wz; } } } }
    const want = Math.atan2(tz - k.z, tx - k.x), er = wrap(want - k.yaw), top = 34 + this.wanted * 5, vt = D < 11 ? Math.max(b.v + 1.5, D * .45) : Math.min(top, Math.max(b.v + 9, 21)) * lerp(1, .32, smooth(.25, 1.1, Math.abs(er))); k.v += clamp(vt - k.v, -14 * dt, 8.5 * dt); if (k.stuck > .8) { k.v = -6; k.stuck -= dt * .5; if (k.stuck < .85) k.stuck = 0; } k.yaw += clamp(er * 3.2, -2.3, 2.3) * dt * smooth(0, 6, Math.abs(k.v)) * Math.sign(k.v || 1); const x0 = k.x, z0 = k.z; k.x += Math.cos(k.yaw) * k.v * dt; k.z += Math.sin(k.yaw) * k.v * dt;
    for (const s of [1.3, -1.3]) { const o = C.solid(k.x + Math.cos(k.yaw) * s, k.z + Math.sin(k.yaw) * s, .95, null, 0); if (o) { k.x += o.nx * o.pen; k.z += o.nz * o.pen; k.v *= 1 - dt * 3; } } for (const q of this.cops) if (q !== k) { const ax = k.x - q.x, az = k.z - q.z, d = Math.hypot(ax, az); if (d < 3.6 && d > .01) { k.x += ax / d * (3.6 - d) * .5; k.z += az / d * (3.6 - d) * .5; } }
    if (Math.hypot(k.x - x0, k.z - z0) < Math.abs(k.v) * dt * .35 && vt > 5 && D > 9) k.stuck += dt * 2; k.far = D > 230 ? k.far + dt : 0; if (k.far > 5) { this.cops.splice(this.cops.indexOf(k), 1); }
  }
  draw(cam, T) {
    const n = [0, 0, 0, 0], m = [0, 0, 0, 0]; let nb = 0, nt = 0, ns = 0; const { M, Q, P, S, C, F, UP } = this; cam.getWorldDirection(F); const blink = Math.floor(T * 7) % 2, cp = cam.position;
    const put = c => { const dx = c.x - cp.x, dz = c.z - cp.z, d = Math.hypot(dx, dz); if (d > 420 || (d > 25 && dx * F.x + dz * F.z < -4)) return; const y = this.city.base(c.x, c.z) + (c.parked ? .13 : 0); M.compose(P.set(c.x, y, c.z), Q.setFromAxisAngle(UP, -c.yaw), S); const near = d < (this.low ? 26 : 48) && n[c.kind] < 14, a = near ? this.hi[c.kind] : this.lo[c.kind], i = near ? n[c.kind]++ : m[c.kind]++; if (i >= a.instanceMatrix.count) return; if (d < 160 && ns < 130) this.shade.setMatrixAt(ns++, M); a.setMatrixAt(i, M); a.setColorAt(i, C.set(c.col)); if (c.cop && nb < 24) { for (const s of this.door) s.setMatrixAt(nb, M); this.bars.forEach(s => s.setMatrixAt(nb, M)); nb++; } if (c.taxi && nt < 30) this.taxiS.setMatrixAt(nt++, M); };
    for (const c of this.cops) put(c); for (const c of this.cars) put(c); for (const c of this.parked) put(c);
    const fin = (a, k) => { a.count = Math.min(k, a.instanceMatrix.count); a.instanceMatrix.needsUpdate = true; if (a.instanceColor) a.instanceColor.needsUpdate = true; }; this.hi.forEach((a, k) => fin(a, n[k])); this.lo.forEach((a, k) => fin(a, m[k])); this.door.forEach(a => fin(a, nb)); this.bars.forEach((a, i) => { fin(a, nb); const on = this.wanted ? blink === i : .25; a.material.color.setRGB(i ? .05 : 1, .05, i ? 1 : .04).multiplyScalar(this.wanted ? (on ? 7 : .25) : .45); }); fin(this.taxiS, nt); fin(this.shade, ns);
  }
}
