// The aim lines: from the cue ball to a circle where it will touch, and from there two short ones that show
// which way each ball leaves. Drawn over the balls, from middle to middle, and just as wide near and far.
import * as T from '../vendor/three.js';
import { R } from './physics.js';

const WIDTH = 1.5, EDGE = 1.6;                           // half the white line and its dark edge, in screen points
const FRAGMENT = `uniform vec3 color; uniform float ratio; varying vec3 v; varying float size;
  void main() {
    #ifdef RING
      float d = abs(length(v.xy) - size);
    #else
      vec2 p = v.xy / v.z; float d = length(vec2(max(max(-p.x, p.x - size), 0.0), p.y));
    #endif
    float w = ${WIDTH.toFixed(2)} * ratio, a = 1.0 - smoothstep(w - 0.6, w + 0.6, d); vec3 c = color;
    #ifdef DARK
      a = 0.45 * (1.0 - smoothstep(w, w + ${EDGE.toFixed(2)} * ratio, d)); c = vec3(0.0);
    #endif
    if (a < 0.004) discard; gl_FragColor = vec4(c, a);
  }`;
const LINE = `uniform vec3 a, b; uniform vec2 res; uniform float ratio; varying vec3 v; varying float size;
  void main() {
    mat4 m = projectionMatrix * viewMatrix; vec4 p = m * vec4(a, 1.0), q = m * vec4(b, 1.0); vec2 s = (q.xy / q.w - p.xy / p.w) * res * 0.5; size = length(s); s = size > 1e-4 ? s / size : vec2(1.0, 0.0);
    float o = ${(WIDTH + EDGE).toFixed(2)} * ratio + 1.0; vec4 c = position.x < 0.0 ? p : q; vec2 at = vec2(position.x < 0.0 ? -o : size + o, position.y * 2.0 * o);
    c.xy += (s * position.x * 2.0 * o + vec2(-s.y, s.x) * at.y) * 2.0 / res * c.w; gl_Position = c; v = vec3(at, 1.0) * c.w;
  }`;
const RING = `uniform vec3 a; uniform vec2 res; uniform float ratio; varying vec3 v; varying float size;
  void main() {
    vec4 c = projectionMatrix * viewMatrix * vec4(a, 1.0); size = res.y * 0.5 * projectionMatrix[1][1] * ${R} / c.w;
    vec2 at = position.xy * 2.0 * (size + ${(WIDTH + EDGE).toFixed(2)} * ratio + 1.0); c.xy += at * 2.0 / res * c.w; gl_Position = c; v = vec3(at, 1.0);
  }`;

export class Guide {
  constructor(scene, bed) {
    this.y = bed + R; const res = { value: new T.Vector2() }, ratio = { value: 1 }, flat = new T.PlaneGeometry(1, 1);
    const make = (vertexShader, defines = {}) => {       // the dark edges of all lines first, then the white, so that they join cleanly
      const uniforms = { a: { value: new T.Vector3() }, b: { value: new T.Vector3() }, color: { value: new T.Vector3(1, 1, 1) }, res, ratio }, pair = new T.Group(); pair.visible = false; pair.uniforms = uniforms; scene.add(pair);
      for (const [order, extra] of [[5, { DARK: 1 }], [6, {}]]) {
        const m = new T.Mesh(flat, new T.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, side: T.DoubleSide, defines: { ...defines, ...extra }, vertexShader, fragmentShader: FRAGMENT, uniforms }));
        m.frustumCulled = false; m.renderOrder = order; m.onBeforeRender = r => { r.getDrawingBufferSize(res.value); ratio.value = r.getPixelRatio(); }; pair.add(m);
      }
      return pair;
    };
    this.lines = [make(LINE), make(LINE), make(LINE)]; this.ring = make(RING, { RING: 1 });
  }

  // lines: what aimLines() found, or null for nothing. bad: the circle turns red, it is the wrong ball.
  set(lines, bad) {
    this.ring.visible = !!lines; const { aim, object, cue } = lines || {};
    [aim, object, cue].forEach((l, i) => { const m = this.lines[i], u = m.uniforms; m.visible = !!l; if (l) { u.a.value.set(l[0], this.y, -l[1]); u.b.value.set(l[2], this.y, -l[3]); } });
    if (lines) { const u = this.ring.uniforms; u.a.value.set(aim[2], this.y, -aim[3]); u.color.value.set(1, bad ? 0.33 : 1, bad ? 0.25 : 1); }
  }
}
