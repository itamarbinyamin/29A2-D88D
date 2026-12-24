// Dust, sparks and stars. One draw call; every speck flies on its own in the vertex shader.
import * as T from '../vendor/three.js';

const N = 900, GRAVITY = 9.81;
export class Effects {
  constructor(scene) {
    const g = this.geo = new T.BufferGeometry(), at = (name, n) => { const a = new T.BufferAttribute(new Float32Array(N * n), n); a.setUsage(35048 /* DYNAMIC_DRAW */); g.setAttribute(name, a); return a; };
    this.pos = at('position', 3); this.vel = at('vel', 4); this.time = at('time', 4); this.col = at('col', 4); this.next = 0; this.t = 0; this.until = -1;
    this.uniforms = { now: { value: 0 }, tall: { value: 1000 } };
    // vel.w: how strongly it falls. time: born, life, size in metres, shape (0 soft, 1 star, 2 paper). col.a: 0 glows, 1 covers.
    this.points = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: 201 /* one */, blendDst: 205 /* one minus alpha */, uniforms: this.uniforms,
      vertexShader: `attribute vec4 vel, time, col; uniform float now, tall; varying vec4 c; varying vec3 s;
        void main() {
          float a = now - time.x, k = a / time.y; if (a < 0.0 || k > 1.0) { gl_Position = vec4(9.0); gl_PointSize = 0.0; return; }
          float drag = vel.w < 0.5 ? 2.6 : 0.5, f = (1.0 - exp(-drag * a)) / drag; vec3 p = position + vel.xyz * f; p.y -= 0.5 * ${GRAVITY} * vel.w * a * a; if (vel.w > 0.0) p.y = max(p.y, 0.794);
          vec4 q = projectionMatrix * viewMatrix * vec4(p, 1.0); gl_Position = q; float grow = time.w < 0.5 && vel.w < 0.5 ? 0.6 + 1.7 * k : 1.0;
          gl_PointSize = clamp(time.z * grow * tall * projectionMatrix[1][1] * 0.5 / q.w, 1.0, 220.0); c = vec4(col.rgb, col.a); s = vec3(time.w, k, position.x * 91.0 + a * (time.w > 1.5 ? 9.0 : 4.0));
        }`,
      fragmentShader: `varying vec4 c; varying vec3 s;
        void main() {
          vec2 p = gl_PointCoord * 2.0 - 1.0; float r = length(p), a, fade = 1.0 - s.y; fade *= smoothstep(0.0, 0.04, s.y);
          if (s.x < 0.5) a = pow(max(0.0, 1.0 - r), c.a > 0.5 ? 1.3 : 2.0) * fade * (c.a > 0.5 ? 0.34 : 1.0);
          else if (s.x < 1.5) { float t = s.z, x = abs(p.x * cos(t) - p.y * sin(t)), y = abs(p.x * sin(t) + p.y * cos(t)); a = clamp((0.13 / (x * y * 14.0 + 0.08) - 0.42) * (1.0 - r), 0.0, 1.0) * fade * (0.55 + 0.45 * sin(s.z * 7.0)); }
          else { float t = s.z * 0.6, x = abs(p.x * cos(t) - p.y * sin(t)) / (0.25 + 0.75 * abs(cos(s.z))), y = abs(p.x * sin(t) + p.y * cos(t)); a = step(max(x, y), 0.62) * min(1.0, fade * 4.0); }
          if (a < 0.004) discard; gl_FragColor = vec4(c.rgb * a, a * c.a);
        }` }));
    this.points.frustumCulled = false; this.points.renderOrder = 7; this.points.visible = false; scene.add(this.points);
    this.points.onBeforeRender = r => { this.uniforms.tall.value = r.domElement.height; };
  }

  add(x, y, z, vx, vy, vz, { fall = 0, life = 0.8, size = 0.01, shape = 0, color = [1, 1, 1], cover = 0, late = 0 }) {
    const i = this.next; this.next = (i + 1) % N; this.pos.setXYZ(i, x, y, z); this.vel.setXYZW(i, vx, vy, vz, fall); this.time.setXYZW(i, this.t + late, life, size, shape); this.col.setXYZW(i, ...color, cover); this.until = Math.max(this.until, this.t + late + life); this.fresh = true;
  }

  // kind: one of EFFECTS in goods.js, or 'chalk' or 'win'. color: of the ball that dropped.
  burst(kind, x, y, z, color = [1, 1, 1]) {
    const r = Math.random, out = (v, up, spread = 1) => { const a = r() * 6.283, s = v * (0.3 + r() * 0.7) * spread; return [Math.cos(a) * s, up * (0.45 + r() * 0.55), Math.sin(a) * s]; }, soft = color.map(c => c * 0.75 + 0.2);
    if (kind === 'dust') for (let i = 0; i < 22; i++) this.add(x, y, z, ...out(0.22, 0.22), { life: 0.5 + r() * 0.5, size: 0.035, color: [0.86, 0.80, 0.68], cover: 1 });
    if (kind === 'chalk') for (let i = 0; i < 9; i++) this.add(x, y, z, ...out(0.12, 0.12), { life: 0.35 + r() * 0.35, size: 0.016, color: [0.35, 0.55, 0.80], cover: 1 });
    if (kind === 'sparks') for (let i = 0; i < 70; i++) this.add(x, y, z, ...out(0.75, 1.9), { fall: 0.62, life: 0.45 + r() * 0.65, size: 0.007 + r() * 0.007, color: r() < 0.3 ? [1, 0.93, 0.7] : [1, 0.55, 0.16] });
    if (kind === 'smoke') for (let i = 0; i < 34; i++) this.add(x, y - 0.01, z, ...out(0.13, 0.62), { life: 0.9 + r() * 0.9, size: 0.075, color: soft, cover: 1, late: r() * 0.18 });
    if (kind === 'stars') for (let i = 0; i < 34; i++) this.add(x, y, z, ...out(0.42, 1.15), { fall: 0.22, life: 0.8 + r() * 0.8, size: 0.024 + r() * 0.030, shape: 1, color: r() < 0.5 ? [1, 0.86, 0.45] : soft.map(c => c * 1.2) });
    if (kind === 'gold') { for (let i = 0; i < 120; i++) this.add(x, y, z, ...out(0.40, 2.5), { fall: 0.72, life: 0.9 + r() * 0.8, size: 0.006 + r() * 0.010, color: r() < 0.4 ? [1, 0.95, 0.68] : [1, 0.66, 0.18], late: r() * 0.28 }); for (let i = 0; i < 10; i++) this.add(x, y, z, ...out(0.3, 1.3), { fall: 0.25, life: 1.2, size: 0.05, shape: 1, color: [1, 0.8, 0.35] }); }
    if (kind === 'win') for (let i = 0; i < 260; i++) this.add((r() - 0.5) * 2.3, 1.70 + r() * 0.5, (r() - 0.5) * 1.3, (r() - 0.5) * 0.5, -0.1 - r() * 0.4, (r() - 0.5) * 0.5, { fall: 0.045, life: 3.2 + r() * 1.6, size: 0.016 + r() * 0.012, shape: 2, color: [[1, 0.72, 0.22], [0.95, 0.90, 0.78], [0.86, 0.16, 0.12], [0.10, 0.55, 0.32]][i % 4], cover: 1, late: r() * 1.4 });
  }

  // Returns true while there is something to draw.
  frame(dt) {
    this.t += dt; const live = this.t < this.until; this.points.visible = live; this.uniforms.now.value = this.t; if (this.fresh) { this.fresh = false; for (const a of [this.pos, this.vel, this.time, this.col]) a.needsUpdate = true; } return live;
  }
}
