// Every picture of the worlds comes through here. Most have a second copy that the phone's graphics chip reads as it is
// (KTX2: ASTC or ETC2 on an iPhone), which takes a quarter to an eighth of the memory. ?tex=orig shows the originals, to compare.
import * as THREE from 'three';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
export const ORIG = new URLSearchParams(location.search).get('tex') === 'orig';
// Only what gains from it is listed. Small pictures, the light volume and baked light maps stay as they are.
const K = new Set('grass_d road_d rock_d props tile_d ads trees leaf green people kit asph_n pave_n gr_n rk_n road_n crk tile_n props_n sky_day sky_sunset sky_rain sky_night fac_brick_n fac_stucco_n fac_glass_n fac_ribbon_n fac_modern_n fac_stone_n fac_loft_n fac_deco_n fac_hotel_n fac_shops_n'.split(' '));
const GREY = /^fac_\w+_h\.webp$|^wall_d\.webp$/; // read through one channel only: one byte a pixel instead of four, and nothing is lost
let kt = null; export function ktx(renderer, base) { return kt ||= new KTX2Loader().setTranscoderPath(base.replace('assets/', 'basis/')).setWorkerLimit(3).detectSupport(renderer); }
const cache = new Map();
export function texture(renderer, base, file, { srgb, rep, aniso }) {
  const key = [file, !!srgb, !!rep, aniso].join('|'); if (!ORIG && cache.has(key)) return cache.get(key); // the maps share what they have in common
  const name = file.replace(/\.\w+$/, ''), plain = () => new THREE.TextureLoader().loadAsync(base + file).then(t => { if (!ORIG && GREY.test(file)) t.format = THREE.RedFormat; return t; });
  const p = (file.endsWith('.ktx2') || !ORIG && K.has(name) ? ktx(renderer, base).loadAsync(base + name + '.ktx2').catch(e => { if (file.endsWith('.ktx2')) throw e; console.warn('ktx2', file, e); return plain(); }) : plain()).then(t => { t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; if (t.isCompressedTexture) { t.magFilter = THREE.LinearFilter; t.minFilter = t.mipmaps.length > 1 ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; } t.needsUpdate = true; return t; });
  cache.set(key, p); p.catch(() => cache.delete(key)); return p;
}
// every picture a scene shows (render targets left out: what was drawn into them cannot be loaded again)
export function texturesOf(scene, extra = []) {
  const S = new Set(), add = v => { if (v?.isTexture && !v.isRenderTargetTexture && !v.isFramebufferTexture && !v.isDepthTexture) S.add(v); }; const mat = m => { for (const k in m) add(m[k]); for (const k in m.uniforms || {}) add(m.uniforms[k]?.value); };
  scene.traverse(o => { for (const m of [].concat(o.material || [], o.customDepthMaterial || [])) mat(m); }); for (const v of extra) add(v); return S;
}
// Hands the graphics memory of everything in `old` back, except what `keep` still needs. Coming back to it just uploads it again.
export function release(old, keep) { if (ORIG) return 0; let n = 0; for (const t of old) if (!keep.has(t)) { t.dispose(); n++; } return n; }
