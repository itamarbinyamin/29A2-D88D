// The lines on the cloth that show where the balls will go. All of them are one mesh.
// A line is never thinner than a few pixels, so its far end can still be seen on a phone.
import * as T from '../vendor/three.js';

const MAX = 2400;                                        // points in all
export class Guide {
  constructor(scene, y) {
    const g = this.geo = new T.BufferGeometry(), at = (name, n) => { const a = new T.BufferAttribute(new Float32Array(MAX * 2 * n), n); a.setUsage(35048 /* DYNAMIC_DRAW */); g.setAttribute(name, a); return a.array; };
    this.pos = at('position', 3); this.dir = at('dir', 2); this.data = at('data', 4); this.col = at('col', 4); this.y = y; this.n = 0;
    const ix = new Uint16Array(MAX * 6); for (let i = 0; i < MAX - 1; i++) ix.set([i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3], i * 6);
    g.setIndex(new T.BufferAttribute(ix, 1));
    this.mesh = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { res: { value: new T.Vector2() }, ratio: { value: 1 } },
      vertexShader: `attribute vec2 dir; attribute vec4 data, col; uniform vec2 res; uniform float ratio; varying vec4 c; varying vec3 v; varying vec2 d;
        void main() {                                    // data: side, distance along the line, dash length, half width in millimetres
          mat4 m = projectionMatrix * viewMatrix; vec4 a = m * vec4(position, 1.0), b = m * vec4(position.x + dir.x * 0.01, position.y, position.z - dir.y * 0.01, 1.0);
          vec2 s = (b.xy * a.w - a.xy * b.w) * res; s = length(s) > 1e-9 ? normalize(s) : vec2(1.0, 0.0);
          float w = max(data.w * 0.55 * ratio, res.y * 0.5 * projectionMatrix[1][1] * data.w * 0.001 / max(a.w, 0.05)), all = w + 2.0 * ratio;
          a.xy += vec2(-s.y, s.x) * data.x * all * 2.0 / res * a.w; gl_Position = a; c = col; v = vec3(data.x * all, w, all); d = data.yz;
        }`,
      fragmentShader: `uniform float ratio; varying vec4 c; varying vec3 v; varying vec2 d;
        void main() {
          float x = abs(v.x), core = 1.0 - smoothstep(v.y - 0.6, v.y + 0.6, x), dark = 0.38 * (1.0 - smoothstep(v.y, v.z, x)), on = 1.0;
          if (d.y > 0.0) { float s = fract(d.x / d.y); on = smoothstep(0.0, 0.06, s) * (1.0 - smoothstep(0.58, 0.64, s)); }
          float a = max(core, dark) * on * c.a; gl_FragColor = vec4(c.rgb * core / max(core, dark + 1e-4), a);
        }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; this.mesh.visible = false; scene.add(this.mesh);
    const u = this.mesh.material.uniforms; this.mesh.onBeforeRender = r => { r.getDrawingBufferSize(u.res.value); u.ratio.value = r.getPixelRatio(); };
  }

  clear() { this.n = 0; this.last = null; this.mesh.visible = false; }

  // pts: [[x, y], ...]. color: [r, g, b]. width: half, in millimetres. dash: length of one dash and gap, in metres.
  // skip, stop: how much to leave out at the ends, in metres. fade: the last part of the line that melts away, 0 to 1.
  add(pts, { color, alpha = 0.95, width = 3, dash = 0, skip = 0, stop = 0, fade = 0 }) {
    let len = 0; const at = pts.map((p, i) => i ? len += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), end = len - stop;
    if (end - skip < 0.002) return;
    const cut = s => { let i = 1; while (i < pts.length - 1 && at[i] < s) i++; const f = (s - at[i - 1]) / (at[i] - at[i - 1] || 1), a = pts[i - 1], b = pts[i]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, s]; };
    const p = [cut(skip), ...pts.map((q, i) => [q[0], q[1], at[i]]).filter(q => q[2] > skip + 1e-4 && q[2] < end - 1e-4), cut(end)];
    if (this.n + p.length + 2 > MAX) return;
    const put = (q, dx, dy, a) => { for (const side of [-1, 1]) { const i = this.n * 2 + (side + 1) / 2; this.pos.set([q[0], this.y, -q[1]], i * 3); this.dir.set([dx, dy], i * 2); this.data.set([side, q[2] - skip, dash, width], i * 4); this.col.set([...color, a], i * 4); } this.n++; };
    const way = p.map((q, i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; });
    if (this.last) { put(this.last[0], ...this.last[1], 0); put(p[0], ...way[0], 0); }          // an invisible step from the line before
    p.forEach((q, i) => put(q, ...way[i], alpha * (fade ? Math.min(1, (end - q[2]) / ((end - skip) * fade)) : 1)));
    this.last = [p[p.length - 1], way[p.length - 1]];
  }

  ring(x, y, r, o) { this.add(Array.from({ length: 41 }, (_, i) => [x + r * Math.cos(i * Math.PI / 20), y + r * Math.sin(i * Math.PI / 20)]), o); }

  done() { this.mesh.visible = this.n > 1; this.geo.setDrawRange(0, Math.max(0, this.n - 1) * 6); for (const a of Object.values(this.geo.attributes)) a.needsUpdate = true; }
}
