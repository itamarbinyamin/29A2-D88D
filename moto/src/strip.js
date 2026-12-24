// The speed strip: a runway on a salt flat that never ends. The same four kilometres come round again and again,
// so there is always room to reach a thousand.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { World } from './world.js';
export const LOOP = 4000, WIDE = 18;
export class Strip {
  constructor() { this.sea = -50; this.spawn = { x: 200, z: 0, yaw: 0 }; this.length = LOOP; }
  locate(x, z, _h, o = {}) { return Object.assign(o, { i: 0, lat: z, s: x, tx: 1, tz: 0, bank: 0, k: 0, y: 0, slope: 0, px: x, pz: 0 }); }
  height() { return 0; }
  rough(l) { return Math.abs(l.lat) > WIDE + 4 ? .22 : 0; }
  guide(l, yaw, v) { const dh = Math.atan2(Math.sin(-yaw), Math.cos(-yaw)); return Math.cos(dh) > .8 && Math.abs(l.lat) < WIDE ? { dh, lat: 0, ff: 0 } : null; }
  solid() { return null; }
  blocked() { return false; }
  at(s, lat = 0) { return { x: s, z: lat, tx: 1, tz: 0, i: 0, y: 0, yaw: 0 }; }
  respawn(b) { return { x: b.x, z: Math.max(-10, Math.min(10, b.z)), yaw: 0 }; }
}
const canvas = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
export class StripWorld extends World {
  async build(time) {
    const [road, roadN, gravel, crk] = await Promise.all([this.tex('road_d.jpg', 1), this.tex('road_n.jpg'), this.tex('gravel_d.jpg', 1), this.tex('crk.webp')]); this.T = { road, roadN, gravel, crk }; this.lights = [];
    const step = async f => { f.call(this); this.onProgress?.(); await new Promise(r => setTimeout(r)); }; this._sun(); this.isleC = [[.30, .24, .18], [.26, .20, .15], [.62, .58, .52]]; await step(this._salt); await step(this._isles); await step(this._gear); await this.setTime(time);
  }
  _salt() {
    const m = new THREE.MeshStandardMaterial({ map: this.T.road, normalMap: this.T.roadN, roughness: .9, metalness: 0 }); m.onBeforeCompile = s => {
      s.uniforms.gravT = { value: this.T.gravel }; s.uniforms.crkT = { value: this.T.crk }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 wP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nwP=(modelMatrix*vec4(position,1.)).xyz;');
      // every scale below repeats a whole number of times in 4000 m, so the jump back cannot be seen
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 wP;uniform sampler2D gravT,crkT;float asp,pnt;float bd(float x,float a,float b){float w=fwidth(x)*.75+.004;return smoothstep(a-w,a+w,x)*(1.-smoothstep(b-w,b+w,x));}')
        .replace('#include <map_fragment>', `vec2 p=wP.xz;float ax=abs(p.y),n1=texture2D(gravT,p*.013).g,n2=texture2D(gravT,p*.25).g,n3=texture2D(gravT,p*.002).g;
          vec3 salt=vec3(.60,.575,.53)*(.72+n2*.35+n1*.4)*(.8+n3*.5);float cr=texture2D(crkT,p*.05).r*.8+texture2D(crkT,p.yx*.0125+.3).g*.6;salt*=1.-cr*.33;
          vec3 r=texture2D(map,p*.25).rgb*.75+texture2D(map,p.yx*.07).rgb*.35;r*=.62+n1*.6;r*=1.-(exp(-pow((ax-1.2)/.8,2.))+exp(-pow((ax-7.)/1.,2.))*.6)*.38*(.5+n3);float sl=texture2D(gravT,p*vec2(.0005,.05)).g;r*=.8+sl*.5;
          asp=1.-smoothstep(${WIDE}.,${WIDE}.7,ax+(n2-.4)*.9);float d1=bd(fract(p.x/50.),0.,.6);pnt=max(bd(ax,${WIDE - 1}.,${WIDE - 1}.45),bd(ax,0.,.22)*d1);float th=step(fract(p.x/1000.),.03)*bd(fract(ax/1.8),.22,.78)*step(ax,15.5);pnt=max(pnt,th);pnt*=smoothstep(.10,.34,texture2D(gravT,p*.7).g+.14);r=mix(r,vec3(.80,.80,.77),pnt*.9);
          diffuseColor.rgb*=mix(salt,r,asp);`)
        .replace('#include <normal_fragment_maps>', 'vec3 mn=texture2D(normalMap,wP.xz*.25).xyz*2.-1.;normal=normalize(normalize(vNormal)+(viewMatrix*vec4(mn.x,0.,-mn.y,0.)).xyz*mix(.5,.6,asp)*(1.-smoothstep(8.,60.,length(vViewPosition))));').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.86,.74-pnt*.1,asp);'); };
    // small squares by the rider, big ones far off: two giant triangles lose centimetres of depth and swallow the wheels
    const n = 36, grid = new THREE.PlaneGeometry(2, 2, n, n).rotateX(-Math.PI / 2), G = grid.attributes.position, far = v => Math.sign(v) * Math.abs(v) ** 3.2 * 7000; for (let i = 0; i < G.count; i++) G.setXYZ(i, far(G.getX(i)), 0, far(G.getZ(i)));
    this.ground = new THREE.Mesh(grid, m); this.ground.receiveShadow = true; this.ground.frustumCulled = false; this.scene.add(this.ground);
  }
  _gear() {
    const A = -1200, B = LOOP + 3400, bx = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z), at = (n, z, o = {}) => { const l = []; for (let x = A; x < B; x += n) for (const s of [-1, 1]) l.push({ x, y: 0, z: s * z, r: s > 0 ? Math.PI : 0, ...o }); return l; };
    const stripe = canvas(32, 128, (c) => { for (let i = 0; i < 6; i++) { c.fillStyle = i % 2 ? '#f4f4f0' : '#ff5a1f'; c.fillRect(0, i * 22, 32, 22); } }); this._inst(bx(.16, 1.3, .16, 0, .65, 0), new THREE.MeshStandardMaterial({ map: stripe, roughness: .6 }), at(50, WIDE + 3.5), true, 0);
    const arrow = canvas(512, 256, (c, w, h) => { c.fillStyle = '#0d1014'; c.fillRect(0, 0, w, h); c.fillStyle = '#ffc21a'; for (let i = 0; i < 4; i++) { const x = 40 + i * 118; c.beginPath(); c.moveTo(x, 30); c.lineTo(x + 45, 30); c.lineTo(x + 110, 128); c.lineTo(x + 45, 226); c.lineTo(x, 226); c.lineTo(x + 62, 128); c.fill(); } });
    const board = new THREE.PlaneGeometry(7, 3.5).translate(0, 3.1, 0), back = new THREE.PlaneGeometry(7, 3.5).rotateY(Math.PI).translate(0, 3.1, -.02), st = new THREE.MeshStandardMaterial({ color: 0x30353a, roughness: .6, metalness: .5 }); { const u = back.attributes.uv; for (let i = 0; i < 4; i++) u.setX(i, 1 - u.getX(i)); } const L = at(250, WIDE + 9); const l1 = L.filter(o => o.z < 0), l2 = L.filter(o => o.z > 0); const flip = board.clone(); { const u = flip.attributes.uv; for (let i = 0; i < 4; i++) u.setX(i, 1 - u.getX(i)); }
    const bm = new THREE.MeshStandardMaterial({ map: arrow, roughness: .55, emissive: 0xffffff, emissiveMap: arrow, emissiveIntensity: .25 }); this._inst(board, bm, l1, true); this._inst(flip, bm, l2, true); this._inst(mergeGeometries([bx(.14, 2.6, .14, -2.6, .7, -.1), bx(.14, 2.6, .14, 2.6, .7, -.1), bx(7.1, 3.6, .06, 0, 3.1, -.06)]), st, L, true);
    // an arch every kilometre
    const ban = canvas(2048, 192, (c, w, h) => { c.fillStyle = '#0d1014'; c.fillRect(0, 0, w, h); c.fillStyle = '#ff5a1f'; c.fillRect(0, h - 14, w, 14); c.fillStyle = '#fff'; c.font = 'italic 900 128px RubikI, Rubik, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('MOTO RIDERS  SPEED STRIP', w / 2, h / 2 - 4); }), arch = []; for (let x = Math.ceil(A / 1000) * 1000; x < B; x += 1000) arch.push({ x: x + 60, y: 0, z: 0 });
    const W = WIDE + 5, tr = []; for (const s of [-1, 1]) { for (const [a, b] of [[-.5, -.5], [.5, -.5], [-.5, .5], [.5, .5]]) tr.push(bx(.12, 9.6, .12, a, 4.8, s * W + b)); for (let i = 0; i < 9; i++) for (const b of [-.5, .5]) { const g = new THREE.BoxGeometry(.07, 1.42, .07); g.rotateZ(i % 2 ? .78 : -.78); tr.push(g.translate(0, .6 + i * 1.03, s * W + b)); } } for (const y of [8.6, 9.6]) for (const a of [-.5, .5]) tr.push(bx(.12, .12, W * 2, a, y, 0));
    this._inst(mergeGeometries(tr), st, arch, true); const face = new THREE.PlaneGeometry(26, 2.4).rotateY(-Math.PI / 2).translate(-.62, 8.2, 0), f2 = new THREE.PlaneGeometry(26, 2.4).rotateY(Math.PI / 2).translate(.62, 8.2, 0); this._inst(mergeGeometries([face, f2]), new THREE.MeshStandardMaterial({ map: ban, roughness: .6, emissive: 0xffffff, emissiveMap: ban, emissiveIntensity: .3 }), arch, true);
  }
  update(focus, dt, cam) { super.update(focus, dt, cam); this.ground.position.set(Math.round(focus.x / 100) * 100, 0, 0); if (this.isles) this.isles.position.set(focus.x, -2, 0); }
}
