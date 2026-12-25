// Gets a world ready behind the loading picture, so that nothing has to be prepared in the middle of a ride:
// programs are built side by side, pictures go to the chip a few at a time, then everything is drawn once, unseen, in small groups.
const nap = () => new Promise(r => setTimeout(r, 0));
export async function warm(r, roots, scene, cam, rt, textures, say = () => { }, limit = 12) {
  const end = performance.now() + limit * 1000, late = () => performance.now() > end, was = r.getRenderTarget(), small = rt ? rt.clone() : null; if (small) small.setSize(64, 32); const L = [], keep = [], lights = [];
  for (const o of roots) o.traverse(q => { if (q.isLight) { let v = true; for (let p = q; p; p = p.parent) v &&= p.visible; lights.push([q, q.visible]); q.visible = v; } });
  const seen = new Set(), show = o => { for (let p = o; p && !seen.has(p); p = p.parent) { seen.add(p); if (!p.isLight && !p.visible) { keep.push([p, 'visible', false]); p.visible = true; } } };
  for (const q of roots) q.traverse(o => { if (!o.material || !(o.isMesh || o.isPoints || o.isLine || o.isSprite) || !o.layers.test(cam.layers)) return; show(o); L.push([o, o.layers.mask, o.frustumCulled, o.isInstancedMesh && !o.count]); });
  try {
    r.setRenderTarget(small); await Promise.race([Promise.all(roots.map(o => r.compileAsync(o, cam, scene))).catch(e => console.warn('compile', e)), new Promise(q => setTimeout(q, limit * 500))]); say(.35);
    let i = 0, t0 = performance.now(); const T = [...textures]; for (const t of T) { if (late()) break; if (t.image && !t.isRenderTargetTexture) r.initTexture(t); if (performance.now() - t0 > 10 || ++i % 5 === 0) { say(.35 + .35 * i / T.length); await nap(); t0 = performance.now(); } }
    for (const [o] of L) { o.layers.mask = 1 << 30; o.frustumCulled = false; }
    for (let k = 0; k < L.length && !late(); k += 24) { const g = L.slice(k, k + 24); for (const [o, m, , none] of g) { o.layers.mask = m; if (none) o.count = 1; } r.setRenderTarget(small); r.render(scene, cam); for (const [o, , , none] of g) { o.layers.mask = 1 << 30; if (none) o.count = 0; } say(.7 + .3 * k / L.length); await nap(); }
  } finally { for (const [o, m, f, none] of L) { o.layers.mask = m; o.frustumCulled = f; if (none) o.count = 0; } for (const [o, k, v] of keep) o[k] = v; for (const [l, v] of lights) l.visible = v; r.setRenderTarget(was); if (small) { small.depthTexture?.dispose(); small.dispose(); } }
}
