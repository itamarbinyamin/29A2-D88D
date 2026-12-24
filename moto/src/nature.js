// Vegetation up close: scanned trees near the camera (pictures of the same trees take over further out) and real blades of grass.
import * as THREE from 'three';
const KIND = [3, 3, 3, 1, 1, 2, 2, 0], TALL = [.98, .98, .98, .775, .775, .775, .775, .98]; // picture number -> scanned tree, and how much of the picture's height the tree fills
const IGN = 'float ign=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));';
// placing, bending and colouring one blade; shared by both maps. Leaves the offset from the tuft in q.
export const BLADE = hi => `float D=distance(o.xz,cameraPosition.xz),s=o.w*(1.-smoothstep(${hi ? '21.,30.' : '14.,21.'},D)),a=fract(o.x*3.17+o.z*7.7)*6.283,ca=cos(a),sa=sin(a);vec3 q=position;q.xz=mat2(ca,sa,-sa,ca)*q.xz;q*=vec3(1.+s,s,1.+s)*step(.004,s);float w=uv.y*uv.y;q.x+=(sin(wT*1.6+o.x*.35+o.z*.2)*.5+sin(wT*3.7+o.x*1.7)*.2)*w*s*.55;vec2 p=o.xz;vec3 g=mix(textureLod(grassT,p*.22,3.).rgb,textureLod(grassT,p.yx*.037,2.).rgb,.45);g*=.55+textureLod(grassT,p*.0061,0.).rgb*1.5;gc=g*mix(.55,1.75,uv.y)*mix(vec3(1.),vec3(1.12,1.1,.8),uv.y*fract(a*3.));`;
export const treeOf = o => ({ k: KIND[o.k], h: o.s * TALL[o.k] });
export async function loadTrees(base, tex) {
  const [b, map] = await Promise.all([fetch(base + 'trees.bin').then(r => { if (!r.ok) throw new Error('trees ' + r.status); return r.arrayBuffer(); }), tex('leaf.webp', true, false)]); const n = new DataView(b).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), o = 4 + n;
  const geos = h.map(t => { const g = new THREE.BufferGeometry(), V = t.v, p = new Int16Array(b, o + t.o[0], V * 3), P = new Float32Array(V * 3); for (let i = 0; i < V * 3; i++) P[i] = p[i] * t.s; g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(b, o + t.o[1], V * 3), 3, true)); g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(b, o + t.o[2], V * 2), 2, true)); g.setAttribute('ao', new THREE.BufferAttribute(new Uint8Array(b, o + t.o[3], V * 2), 2, true)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(b, o + t.o[4], t.i), 1)); return g; }); map.anisotropy = 4;
  return { geos, map };
}
export class NearTrees {
  constructor(scene, set, all, { R, cap, wind, far, tint }) {
    this.R = R; this.cap = cap; this.u = { nearR: { value: R } }; this.last = new THREE.Vector3(1e9, 0, 0); this.L = all.map(o => { const t = treeOf(o); return { x: o.x, y: o.y, z: o.z, ...t, r: ((o.x * 7.31 + o.z * 3.77) % 6.283), sh: o.sh ?? 1, d: 0 }; });
    const m = new THREE.MeshStandardMaterial({ map: set.map, alphaTest: .45, side: THREE.DoubleSide, roughness: .78, metalness: 0, alphaToCoverage: true });
    m.onBeforeCompile = s => { s.uniforms.wT = wind; s.uniforms.nearR = this.u.nearR; s.uniforms.lt = tint; if (far) Object.assign(s.uniforms, far.u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 ao;uniform float wT;varying vec3 wP;varying vec3 tv;varying float td;').replace('#include <begin_vertex>', '#include <begin_vertex>\n{vec3 o=instanceMatrix[3].xyz;float k=position.y*position.y;transformed.x+=(sin(wT*1.2+o.x+position.y*5.)*.6+sin(wT*3.1+position.x*22.+o.z)*.25*(1.-ao.y))*.012*k;transformed.z+=(cos(wT*1.05+o.z+position.y*4.)*.6+cos(wT*2.7+position.z*24.)*.25*(1.-ao.y))*.012*k;wP=(instanceMatrix*vec4(transformed,1.)).xyz;tv=vec3(ao.x*1.275,ao.y,instanceColor.r);td=distance(o,cameraPosition);}').replace('#include <color_vertex>', '');
      let f = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 wP;varying vec3 tv;varying float td;uniform float nearR;' + (far ? far.fn : 'float farSh(vec3 p,vec3 n){return 1.;}')).replace('#include <color_fragment>', '');
      f = f.replace('#include <map_fragment>', `#include <map_fragment>\n{${IGN}if(ign>1.-smoothstep(nearR-5.,nearR-1.,td))discard;}diffuseColor.rgb*=tv.x*mix(tv.z*1.12,1.,tv.y)*mix(vec3(1.32,1.24,.86),vec3(1.1),tv.y);`)
        .replace('#include <alphatest_fragment>', '{vec2 px=fwidth(vMapUv)*2048.;float mp=max(0.,.5*log2(max(dot(px,px),1.)));float a=diffuseColor.a*(1.+mp*.25);a=mix(clamp((a-.45)/max(fwidth(a),.001)+.5,0.,1.),1.,step(.5,tv.y));if(a<.04)discard;diffuseColor.a=a;}')
        .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );directLight.color*=farSh(wP,vec3(0.));'))
        .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectSpecular*=.22;reflectedLight.directSpecular*=.45;' + (far ? 'reflectedLight.indirectDiffuse*=giAt(wP);' : '')).replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal);if(tv.y>.5&&!gl_FrontFacing)normal=-normal;vec3 nonPerturbedNormal=normal;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#if NUM_DIR_LIGHTS>0\n{float bk=clamp(dot(-normal,directionalLights[0].direction)*.5+.5,0.,1.),vl=pow(clamp(dot(normalize(vViewPosition),-directionalLights[0].direction),0.,1.),4.);totalEmissiveRadiance+=(1.-tv.y)*diffuseColor.rgb*directionalLights[0].color*vec3(.85,1.,.35)*(bk*.095+vl*.16)*farSh(wP,vec3(0.));}\n#endif'); s.fragmentShader = f; };
    m.customProgramCacheKey = () => 'near3' + !!far;
    this.im = set.geos.map(g => { const i = new THREE.InstancedMesh(g, m, cap); i.count = 0; i.setColorAt(0, new THREE.Color(1, 1, 1)); i.frustumCulled = false; i.castShadow = i.receiveShadow = true; i.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(i); return i; }); this.M = new THREE.Matrix4(); this.Q = new THREE.Quaternion(); this.P = new THREE.Vector3(); this.S = new THREE.Vector3(); this.C = new THREE.Color(); this.Y = new THREE.Vector3(0, 1, 0);
  }
  mat(t) { return this.M.compose(this.P.set(t.x, t.y, t.z), this.Q.setFromAxisAngle(this.Y, t.r), this.S.setScalar(t.h)); }
  update(cam) {
    const p = cam.position; if (p.distanceToSquared(this.last) < 4) return; this.last.copy(p); const N = [], R2 = (this.R + 3) ** 2; for (const t of this.L) { const d = (t.x - p.x) ** 2 + (t.y - p.y) ** 2 + (t.z - p.z) ** 2; if (d < R2) { t.d = d; N.push(t); } } N.sort((a, b) => a.d - b.d); const c = [0, 0, 0, 0]; let r = this.R;
    for (const t of N) { if (c[t.k] >= this.cap) { r = Math.min(r, Math.sqrt(t.d) - 2.2); continue; } const im = this.im[t.k], i = c[t.k]++; im.setMatrixAt(i, this.mat(t)); im.setColorAt(i, this.C.setRGB(t.sh, 1, 1)); }
    this.u.nearR.value = Math.max(8, r); this.im.forEach((im, k) => { im.count = c[k]; im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; });
  }
  // every tree of a list drawn once for the town-wide shadow picture
  shadowSet(scene, set, keep) { const m = new THREE.MeshBasicMaterial({ map: set.map, alphaTest: .4, side: THREE.DoubleSide, colorWrite: false }), out = []; set.geos.forEach((g, k) => { const l = this.L.filter(t => t.k === k && keep(t)); if (!l.length) return; const i = new THREE.InstancedMesh(g, m, l.length); l.forEach((t, q) => i.setMatrixAt(q, this.mat(t))); i.frustumCulled = false; i.layers.set(2); scene.add(i); out.push(i); }); return out; }
}
// A square lawn that travels with the camera: cells that fall off one side come back on the other.
export class Lawn {
  constructor(scene, mat, n, d, ground) {
    this.n = n; this.d = d; this.ground = ground; this.o = new Float32Array(n * n * 4); this.ix = new Int32Array(n * n).fill(1e9); this.iz = new Int32Array(n * n).fill(1e9); this.cx = this.cz = 1e9;
    const P = [], B = [], I = [], K = 5; for (let i = 0; i < K; i++) { const a = i / K * 6.283 + (i * 1.7 % 1), r = .04 + (i * .618 % 1) * .24, x = Math.cos(a) * r, z = Math.sin(a) * r, f = i * 2.4, w = .011 + (i * .37 % 1) * .008, h = .62 + (i * .73 % 1) * .5, lx = Math.cos(f + 1.57), lz = Math.sin(f + 1.57), s = P.length / 3; for (const [t, ww, ben] of [[0, 1, 0], [.5, .78, .10], [1, 0, .38]]) for (const q of t === 1 ? [0] : [-1, 1]) { P.push(x + Math.cos(f) * w * ww * q + lx * ben * h * .5, t * h, z + Math.sin(f) * w * ww * q + lz * ben * h * .5); B.push(t); } I.push(s, s + 1, s + 3, s, s + 3, s + 2, s + 2, s + 3, s + 4); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(B.flatMap(t => [0, t]), 2)); g.setIndex(I); this.at = new THREE.InstancedBufferAttribute(this.o, 4); this.at.setUsage(THREE.DynamicDrawUsage); g.setAttribute('o', this.at); g.instanceCount = n * n; const m = this.mesh = new THREE.Mesh(g, mat); m.frustumCulled = false; m.receiveShadow = true; scene.add(m);
  }
  update(cam) {
    const { n, d } = this, cx = Math.round(cam.position.x / d), cz = Math.round(cam.position.z / d); if (cx === this.cx && cz === this.cz) return; this.cx = cx; this.cz = cz; const x0 = cx - (n >> 1), z0 = cz - (n >> 1), md = v => ((v % n) + n) % n; let ch = 0;
    for (let j = 0; j < n; j++) { const wz = z0 + md(j - z0); for (let i = 0; i < n; i++) { const wx = x0 + md(i - x0), k = j * n + i; if (this.ix[k] === wx && this.iz[k] === wz) continue; this.ix[k] = wx; this.iz[k] = wz; ch = 1; const h = Math.sin(wx * 127.1 + wz * 311.7) * 43758.5, a = h - Math.floor(h), b = (a * 57.31) % 1, x = (wx + (a - .5) * .9) * d, z = (wz + (b - .5) * .9) * d, g = this.ground(x, z); this.o[k * 4] = x; this.o[k * 4 + 2] = z; if (g) { this.o[k * 4 + 1] = g.y; this.o[k * 4 + 3] = g.s * (.65 + ((a * 91.7) % 1) * .7); } else this.o[k * 4 + 3] = 0; } }
    if (ch) this.at.needsUpdate = true;
  }
}
