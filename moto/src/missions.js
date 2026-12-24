// Jobs in the city: ride into a $ marker, do the job, get paid. Each player runs their own.
import * as THREE from 'three';
import { X0, Z0, BX, BZ, RING, PY } from './city.js';
import { mulberry, clamp } from './track.js';
import { topSpeed } from './bikes.js';
const S = (i, j, side = 1) => [X0 + i * BX + side * 2, Z0 + j * BZ + side * 2]; // a street corner
export class Missions {
  constructor(city, world, low) {
    this.city = city; this.world = world; this.cur = null; this.ev = []; this.t = 0; const g = this.g = new THREE.Group(); world.scene.add(g); this.done = {}; this.cool = 0;
    const at = (x, z, k = 0) => ({ x, z, y: city.base(x, z) + (city.locate(x, z, 0, {}).inG ? .13 : 0) + k }), L = this.list = [], add = (id, type, name, tip, pay, x, z, o = {}) => L.push({ id, type, name, tip, pay, ...at(x, z), ...o });
    // parkour yards: gates follow the three lanes
    city.blocks.filter(b => b.type === 'K').forEach((b, n) => { const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, G = [[-32, -26, 2.4], [-8, -26, 1.2], [14, -26, 2.8], [38, -26, .3], [31, 0, 2.2], [15, 0, 1.7], [-4, 0, 1.7], [-32, 0, 2.2], [-20, 26, .9], [4, 26, .9], [24, 26, 3.4]].map(([a, c, h]) => ({ ...at(cx + a, cz + c, h), yaw: 0 })); add('park' + n, 'gates', n ? 'SKY PARKOUR' : 'BIKE PARKOUR', 'Beams, gaps and big kickers', 1500 + n * 700, cx - 47, cz - 33, { gates: G, time: n ? 75 : 90, start: { x: cx - 47, z: cz - 26, yaw: 0 }, back: [[-47, -26], [-47, -26], [-13, -26], [9, -26], [47, 0, 1], [47, 0, 1], [23, 0, 1], [8, 0, 1], [-46, 26], [-46, 26], [4, 26]].map(([a, c, r]) => ({ x: cx + a, z: cz + c, yaw: r ? Math.PI : 0 })) }); });
    const J = city.blocks.filter(b => b.type === 'J')[0]; { const cx = (J.x0 + J.x1) / 2, cz = (J.z0 + J.z1) / 2; add('air', 'air', 'AIR TIME', 'Stay in the air for 4 seconds in total', 1000, cx - 46, cz + 4, { goal: 4, time: 80, unit: 's' }); }
    const street = pts => pts.map(([i, j]) => { const p = S(i, j, 0); return { ...at(p[0], p[1]), yaw: 0, r: 8 }; });
    add('dash', 'gates', 'CITY DASH', 'Eight gates through downtown', 1200, X0 + 3 * BX + 40, Z0 + 5 * BZ - 3, { gates: street([[4, 5], [4, 3], [2, 3], [2, 1], [5, 1], [5, 3], [6, 3], [6, 5]]), street: 1 });
    add('coast', 'gates', 'COAST SPRINT', 'Flat out along the sea', 1000, X0 + BX - 30, Z0 + 5 * BZ - 3, { gates: street([[2, 5], [4, 5], [6, 5], [8, 5], [8, 4], [8, 2]]), street: 1 });
    add('drop1', 'drop', 'DELIVERY', 'Bring the parcel before the time runs out', 700, X0 + 5 * BX + 30, Z0 + 2 * BZ - 3); add('drop2', 'drop', 'EXPRESS DELIVERY', 'Bring the parcel before the time runs out', 700, X0 + 1 * BX + 34, Z0 + 4 * BZ - 3);
    add('whe', 'wheelie', 'WHEELIE KING', 'Hold a wheelie for 6 seconds', 900, X0 + 2 * BX + 40, Z0 - 3, { goal: 6, time: 60, unit: 's' }); add('drift', 'drift', 'DRIFT SHOW', 'Drift 80 metres in total', 800, X0 + 6 * BX + 45, Z0 + 4 * BZ - 3, { goal: 80, time: 75, unit: 'm' }); add('near', 'near', 'TOO CLOSE', 'Pass 5 cars very close at speed', 1100, X0 + 4 * BX + 50, Z0 + BZ - 3, { goal: 5, time: 100, unit: '' });
    add('speed', 'speed', 'SPEED TRAP', 'Reach top speed on the ring road', 800, -150, RING.z - 3, { time: 60, unit: 'km/h' });
    // look: light column, ring on the ground and a turning $
    const col = document.createElement('canvas'); col.width = 4; col.height = 128; { const x = col.getContext('2d'), q = x.createLinearGradient(0, 0, 0, 128); q.addColorStop(0, 'rgba(255,255,255,0)'); q.addColorStop(.75, 'rgba(255,255,255,.10)'); q.addColorStop(1, 'rgba(255,255,255,.30)'); x.fillStyle = q; x.fillRect(0, 0, 4, 128); } const ct = new THREE.CanvasTexture(col);
    const sc = document.createElement('canvas'); sc.width = sc.height = 256; { const x = sc.getContext('2d'); x.fillStyle = '#ffc21a'; x.strokeStyle = '#7a5300'; x.lineWidth = 14; x.beginPath(); for (let i = 0; i < 6; i++) x.lineTo(128 + Math.sin(i * Math.PI / 3) * 112, 128 + Math.cos(i * Math.PI / 3) * 112); x.closePath(); x.fill(); x.stroke(); x.fillStyle = '#4a3200'; x.font = '900 170px Rubik,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('$', 128, 138); } const st = new THREE.CanvasTexture(sc); st.colorSpace = THREE.SRGBColorSpace;
    const beam = c => new THREE.MeshBasicMaterial({ map: ct, color: c, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }), coin = new THREE.MeshBasicMaterial({ map: st, transparent: true, alphaTest: .4, side: THREE.DoubleSide }), cg = new THREE.PlaneGeometry(1.7, 1.7), bg = new THREE.CylinderGeometry(2.2, 2.2, 3.4, 28, 1, true).translate(0, 1.7, 0), bm = beam(0xffb41a);
    for (const m of L) { m.o = new THREE.Group(); m.o.position.set(m.x, m.y, m.z); m.o.add(new THREE.Mesh(bg, bm)); m.c = new THREE.Mesh(cg, coin); m.c.position.y = 2.3; m.o.add(m.c); g.add(m.o); }
    // gates: the next one is bright, the one after it dim
    this.gm = [0, 1].map(k => { const o = new THREE.Group(), c = k ? 0x2a8fa8 : 0x22e6ff, r = new THREE.Mesh(new THREE.TorusGeometry(1.7, .09, 8, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k ? .7 : 2) })), b = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 14, 32, 1, true).translate(0, 7, 0), beam(c)); o.add(r, b); o.userData = { r, b }; o.visible = false; g.add(o); return o; });
    // loose cash: on streets, in the park and up on the ramps
    const R = mulberry(61); this.cash = []; const put = (x, z, h, v) => this.cash.push({ ...at(x, z, h), v, off: 0 }); for (const b of city.blocks) if (R() < .75) put(b.x0 - 8 + (R() < .5 ? 3 : -3), b.z0 + 20 + R() * 50, .9, 50); for (const r of city.ramps) if (r.h1 > r.h0 && r.h1 > 1.4 && R() < .6) put(r.x + r.c * (r.l / 2 + 3.5), r.z + r.s * (r.l / 2 + 3.5), r.h1 + 1.3, 150); for (let k = 0; k < 6; k++) { const a = k * 1.047; put(PY.x + Math.cos(a) * 21, PY.z + Math.sin(a) * 21, 1, 50); }
    this.cm = new THREE.InstancedMesh(new THREE.PlaneGeometry(.95, .95), coin, this.cash.length); this.cm.frustumCulled = false; g.add(this.cm); this.M = new THREE.Matrix4(); this.Q = new THREE.Quaternion(); this.UP = new THREE.Vector3(0, 1, 0); this.V = new THREE.Vector3(); this.O = new THREE.Vector3(1, 1, 1);
  }
  show(on) { this.g.visible = on; }
  get back() { const c = this.cur; return c?.m.back ? c.m.back[c.n] : null; } // where to stand up again after a fall in a parkour yard
  get target() { const c = this.cur; return c?.gates ? c.gates[c.n] : null; }
  start(m, sim) {
    const c = this.cur = { m, n: 0, got: 0, best: 0, wait: 3, time: m.time, gates: m.gates, pay: m.pay }; const vt = Math.min(topSpeed(sim.spec) * .55, 24); let p = m;
    if (m.type === 'drop') { let k = 0, d = 0, q; do { const a = S(Math.floor(Math.random() * 9), Math.floor(Math.random() * 7), 0); q = { x: a[0], z: a[1] }; d = Math.abs(q.x - m.x) + Math.abs(q.z - m.z); } while ((d < 260 || d > 720) && k++ < 60); c.gates = [{ ...q, y: this.city.base(q.x, q.z), r: 8, yaw: 0 }]; c.pay = Math.round((400 + d * 1.6) / 50) * 50; c.time = Math.round(d / vt + 12); }
    else if (m.street) { let d = 0; for (const g of m.gates) { d += Math.abs(g.x - p.x) + Math.abs(g.z - p.z); p = g; } c.time = Math.round(d / vt + 14); }
    else if (m.type === 'speed') c.goal = Math.round(topSpeed(sim.spec) * 3.6 * .94); c.goal ??= m.goal; c.full = c.time; if (m.start) sim.place(m.start, 0); else sim.v = 0; sim.ghostT = 0; this.ev.push(['start', m]);
  }
  stop(ok) { const c = this.cur; if (!c) return; this.cur = null; this.cool = 4; if (ok) { const first = !this.done[c.m.id], gold = c.time > c.full * .3; this.ev.push(['win', c.m, Math.round(c.pay * (gold ? 1.5 : 1) + (first ? c.pay * .5 : 0)), gold, first]); this.done[c.m.id] = 1; } else this.ev.push(['fail', c.m]); }
  near() { if (this.cur && this.cur.m.type === 'near' && this.cur.wait <= 0) this.cur.got++; }
  step(dt, b) { // called with the physics; b: the rider's bike
    this.cool -= dt; const c = this.cur; for (const k of this.cash) if (k.off > 0) k.off -= dt; else if (Math.abs(b.x - k.x) < 1.5 && Math.abs(b.z - k.z) < 1.5 && Math.abs(b.y + .6 - k.y) < 1.7) { k.off = 240; this.ev.push(['cash', k.v]); }
    if (!c) { if (this.cool <= 0 && !b.crash && !b.air && b.v < 14) for (const m of this.list) if (Math.hypot(b.x - m.x, b.z - m.z) < 2.6) { this.start(m, b); break; } return; }
    if (c.wait > 0) { const w = Math.ceil(c.wait); c.wait -= dt; b.v = 0; if (Math.ceil(c.wait) !== w) this.ev.push(['count', Math.ceil(c.wait)]); return; }
    c.time -= dt; if (c.time <= 0) { this.stop(false); return; } const m = c.m;
    if (c.gates) { const g = c.gates[c.n], r = g.r || 2.6; if (Math.hypot(b.x - g.x, b.z - g.z) < r && (g.r || b.y > g.y - 1)) { c.n++; this.ev.push(['gate', c.n, c.gates.length]); if (c.n >= c.gates.length) this.stop(true); } return; }
    if (b.crash) { if (m.type === 'wheelie') c.got = 0; return; } if (m.type === 'wheelie') c.got = b.wheelie > .3 && !b.air ? c.got + dt : 0; else if (m.type === 'air') { if (b.air) c.got += dt; } else if (m.type === 'drift') { if (Math.abs(b.drift) > .2 && b.v > 6) c.got += b.v * dt; } else if (m.type === 'speed') c.got = b.v * 3.6; if (c.got >= c.goal) this.stop(true);
  }
  text() { const c = this.cur; if (!c) return null; const u = c.m.unit; return [c.m.name, c.gates ? (c.gates.length > 1 ? `${c.n}/${c.gates.length}` : 'DELIVER') : u === 's' ? `${c.got.toFixed(1)}/${c.goal} s` : `${Math.floor(c.got)}/${c.goal} ${u}`, Math.max(0, c.time), c.time < 10]; }
  draw(b, t) {
    const busy = !!this.cur; for (const m of this.list) { m.o.visible = !busy; m.c.rotation.y = t * 1.6; m.c.position.y = 2.3 + Math.sin(t * 2) * .12; } this.Q.setFromAxisAngle(this.UP, t * 2.2); this.cash.forEach((k, i) => this.cm.setMatrixAt(i, this.M.compose(this.V.set(k.x, k.off > 0 ? -50 : k.y + Math.sin(t * 2 + i) * .08, k.z), this.Q, this.O))); this.cm.instanceMatrix.needsUpdate = true;
    const c = this.cur; this.gm.forEach((o, k) => { const g = c?.gates?.[c.n + k]; o.visible = !!g; if (!g) return; const p = k ? c.gates[c.n] : b, big = g.r ? 2.2 : 1; o.position.set(g.x, g.y, g.z); o.rotation.y = Math.atan2(g.x - p.x, g.z - p.z); o.userData.r.scale.setScalar(big); o.userData.r.position.y = g.r ? 3.6 : 1.1; o.userData.b.visible = !k; o.userData.b.scale.set(big * 1.6, 1, big * 1.6); });
  }
}
