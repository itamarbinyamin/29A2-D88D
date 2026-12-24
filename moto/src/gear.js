// What the rider wears on top of the body: a leather riding jacket and boots, skinned to the rider's own bones.
import * as THREE from 'three';
import { H } from './detail.js';
let G = null;
export async function loadGear(base, ktx2) {
  const tex = (n, srgb) => ktx2.loadAsync(base + n + '.ktx2').then(t => { t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.needsUpdate = true; return t; });
  const [b, map, normalMap, orm] = await Promise.all([fetch(base + 'gear.bin').then(r => { if (!r.ok) throw new Error('gear ' + r.status); return r.arrayBuffer(); }), tex('jacket_d', true), tex('jacket_n'), tex('jacket_o')]);
  const n = new DataView(b).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), o = 4 + n, geo = {};
  for (const m of h.m) { const g = new THREE.BufferGeometry(), A = (T, k, s, norm) => new THREE.BufferAttribute(new T(b.slice(o + m[k], o + m[k] + m.n * s * T.BYTES_PER_ELEMENT)), s, norm); g.setAttribute('position', A(Float32Array, 'p', 3)); const q = new Int8Array(b, o + m.nr, m.n * 3), f = new Float32Array(m.n * 3); for (let i = 0; i < f.length; i++) f[i] = q[i] / 127; g.setAttribute('normal', new THREE.BufferAttribute(f, 3)); g.setAttribute('uv', A(Float32Array, 'uv', 2)); g.setAttribute('skinIndex', A(Uint8Array, 'j', 4)); g.setAttribute('skinWeight', A(Uint8Array, 'w', 4, true)); g.setAttribute('kd', new THREE.BufferAttribute(Float32Array.from(new Uint8Array(b, o + m.k, m.n)), 1)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(b.slice(o + m.ix, o + m.ix + m.i * 2)), 1)); geo[m.name] = g; }
  return G = { bones: h.bones, geo, map, normalMap, orm };
}
function jacketMat(U) {
  const m = new THREE.MeshPhysicalMaterial({ map: G.map, normalMap: G.normalMap, roughnessMap: G.orm, metalnessMap: G.orm, aoMap: G.orm, metalness: 1, roughness: 1, clearcoat: .22, clearcoatRoughness: .42, side: THREE.DoubleSide }); m.normalScale.set(1.25, 1.25); m.name = 'jacket';
  // the picture's own shading stays, its colour becomes the one the player picked
  m.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 jc,ja;uniform float nk;').replace('#include <map_fragment>', 'if(length(vViewPosition)<nk)discard;{vec3 t=texture2D(map,vMapUv).rgb;float l=dot(t,vec3(.33));diffuseColor.rgb=jc*clamp(l/.022,.25,2.2);}'); };
  m.customProgramCacheKey = () => 'jacket'; return m;
}
function bootMat(U) {
  const m = new THREE.MeshPhysicalMaterial({ roughness: .5, clearcoat: .15, clearcoatRoughness: .4, side: THREE.DoubleSide }); m.name = 'boots';
  m.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float kd;varying float vK;varying vec3 vR;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvK=kd;vR=position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 bc;varying float vK;varying vec3 vR;float bG;' + H).replace('#include <map_fragment>', '{float nr=1.-smoothstep(.8,3.,length(vViewPosition));float a=dN(vR*700.)*.6+dN(vR*1500.)*.4;bG=a*nr;float d=dN(vR*60.);vec3 c=vK<.5?bc*(.75+.5*d):vK<1.5?vec3(.020)*(.8+d):vK<2.5?bc*.62*(.7+.6*step(.5,fract(vR.y*420.))):vK<3.5?vec3(.028):vec3(.42);diffuseColor.rgb=c;}').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vK<.5?.40+.18*bG:vK<1.5?.86:vK<3.5?.92:.3;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vK>3.5?1.:0.;').replace('#include <normal_fragment_maps>', 'normal=dB(normal,bG*(vK<.5?.00022:.0004),1.);'); };
  m.customProgramCacheKey = () => 'boots'; return m;
}
export function gloveMat(src) { const m = new THREE.MeshPhysicalMaterial({ color: 0x141416, roughness: .5, clearcoat: .12, clearcoatRoughness: .45 }); m.name = 'glove'; m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vR;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvR=uv;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vR;float gG;' + H).replace('#include <map_fragment>', '{float nr=1.-smoothstep(.6,2.4,length(vViewPosition));vec3 q=vec3(vR*1.,.5);float fold=dN(q*90.);gG=(dN(q*900.)*.6+dN(q*2100.)*.4)*nr+(1.-abs(2.*fold-1.))*1.6*nr;diffuseColor.rgb*=.7+.6*fold;}').replace('#include <normal_fragment_maps>', 'normal=dB(normal,gG*.00032,1.);'); }; m.defines = { ...m.defines, USE_UV: '' }; m.customProgramCacheKey = () => 'glove'; return m; }
// puts both on; rider must still be standing in its rest pose
export function wear(rider) {
  if (!G) return null; const inv = rider.matrixWorld.clone().invert(), bones = [], bi = []; for (const n of G.bones) { const b = rider.getObjectByName(n); if (!b) return null; bones.push(b); bi.push(new THREE.Matrix4().multiplyMatrices(inv, b.matrixWorld).invert()); }
  const U = { jc: { value: new THREE.Color() }, ja: { value: new THREE.Color() }, bc: { value: new THREE.Color() }, nk: { value: 0 } }, sk = new THREE.Skeleton(bones, bi), mk = (n, m) => { const o = new THREE.SkinnedMesh(G.geo[n], m); o.name = n; o.bind(sk, new THREE.Matrix4()); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; rider.add(o); return o; };
  return { U, jacket: mk('jacket', jacketMat(U)), boots: mk('boots', bootMat(U)) };
}
