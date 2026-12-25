import { loadNature, Scatter, KIT } from './scatter.js';
import { texture, ktx, texturesOf, ORIG } from './texload.js';
import { NearTrees, loadTrees, Lawn, BLADE } from './nature.js';
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROAD_HALF, RAIL_AT, WORLD, START_S, mulberry, fbm, noise, smooth, clamp } from './track.js';

export const TIMES = {
  day:       { name: 'Day', el: 46, sunGlow: .9, sun: 0xfff0d6, sunI: 7.2, env: .48, fog: 0xa9bdd6, fogD: .00016, sky: 1.95, tree: [1.20, 1.14, .86], exposure: 1.0, sea: 0x0b3350, wet: .5, air: .0004, airC: 0x86a8d6, airK: .85, airS: 1.0 },
  afternoon: { name: 'Afternoon', el: 24, pic: 1, sunGlow: 2.0, sun: 0xffd09a, sunI: 6.8, env: .50, fog: 0xb9bdbf, fogD: .00020, sky: 1.7, tree: [1.20, 1.00, .66], exposure: 1.06, sea: 0x0f3448, wet: .3, air: .00055, airC: 0x90a6c0, airK: .8, airS: 1.1 },
  sunset:    { name: 'Sunset', env0: 'dusk', el: 9, sunGlow: 2.6, sun: 0xffa25c, sunI: 5.6, env: .95, fog: 0x9b8794, fogD: .00026, sky: 1.35, tree: [.86, .72, .57], exposure: 1.14, sea: 0x103040, wet: .5, air: .0008, airC: 0x8a7f9c, airK: .62, airS: 1.15 },
  cloudy:    { name: 'Cloudy', el: 38, pic: 1, sunGlow: .2, sun: 0xe9edf2, sunI: 2.9, env: .92, fog: 0x8b9095, fogD: .00026, sky: 1.55, tree: [.92, .92, .80], exposure: 1.24, sea: 0x1c3a48, wet: .35, dull: 1, air: .0006, airC: 0x949ca6, airK: .72, airS: .7 },
  rain:      { name: 'Rain', el: 42, sun: 0xdfe6ee, sunI: .5, env: .42, fog: 0x6f7b88, fogD: .0009, sky: .62, tree: [.52, .56, .56], exposure: .98, sea: 0x24343f, wet: 1, air: .0019, airC: 0x7b8794, airK: .5, airS: .4 },
  night:     { name: 'Night', el: 38, sunGlow: .10, sun: 0xa9c4ff, sunI: .62, env: .58, fog: 0x0e1420, fogD: .00085, sky: .24, tree: [.13, .15, .19], exposure: 1.42, sea: 0x03080f, night: 1, wet: .75, air: .0006, airC: 0x101826, airK: .5, airS: .05 },
};
const SUN_AZ = -.10; // where the sun of the panorama is turned to

function canvasTex(w, h, draw, srgb = true) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }

export class World {
  constructor(track, renderer, q, base, onProgress) { this.track = track; this.r = renderer; this.q = q; this.base = base; this.onProgress = onProgress; this.scene = new THREE.Scene(); this.trees = []; this.treeGrid = new Map(); this.time = { value: 0 }; this.lightTint = { value: new THREE.Vector3(1, 1, 1) }; this.night = { value: 0 }; this.wet = { value: 0 }; }

  tex(f, srgb, rep = true) { return texture(this.r, this.base, f, { srgb, rep, aniso: this.q.aniso }); }

  async build(time) {
    if (!this.q.low) this.treeSet = await loadTrees(this.base, (f, a, r) => this.tex(f, a, r)).catch(() => null);
    const [road, roadN, grass, grassN, rock, rockN, gravel, trees, tuft, shrub] = await Promise.all([
      this.tex('road_d.jpg', 1), this.tex('road_n.jpg'), this.tex('grass_d.jpg', 1), this.tex('gr_n.webp'), this.tex('rock_d.jpg', 1), this.tex('rk_n.webp'),
      this.tex('gravel_d.jpg', 1), this.tex('trees.webp', 1, false), this.tex('grass.webp', 1, false), this.tex('shrub.webp', 1, false)]);
    const [crk, cliff, cliffN, crag, sandD, trail] = await Promise.all([this.tex('crk.webp'), this.tex('cliff_d.ktx2', 1), this.tex('cliff_n.ktx2'), this.tex('crag_d.ktx2', 1), this.tex('sand_d.ktx2', 1), this.tex('trail_d.ktx2', 1)]);
    Object.assign(this, { T: { cliff, cliffN, crag, sandD, trail, road, roadN, grass, grassN, rock, rockN, gravel, trees, tuft, shrub, crk } });
    const step = async (f) => { await f.call(this); this.onProgress?.(); await new Promise(r => setTimeout(r)); };
    this._sun();
    await step(this._terrain); await step(this._road); await step(this._rails); await step(this._trees); await step(this._grass); await step(this._islandLawn); await step(this._sea); await step(this._isles); await step(this._village); await step(this._props);
    await this.setTime(time);
  }
  // GPU-compressed colour picture
  async big(file) { const t = await ktx(this.r, this.base).loadAsync(this.base + file.replace('.webp', '.ktx2')); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = this.q.aniso; t.needsUpdate = true; return t; }
  onTime(t) { this.scene.environmentIntensity = t.env * (t.night ? 1 : t.wet === 1 ? 1.3 : t.dull ? 1.05 : t.el < 20 ? .85 : 1.25); if (!this.q.low) { const p = this.track.at(START_S - 10, 0); this.mirP = new THREE.Vector3(p.x, p.y + 5, p.z); this._mirror(); } }
  _mirror() { // one picture of the town from the main square, used by everything made of glass
    const r = this.r, rt = new THREE.WebGLCubeRenderTarget(512, { type: THREE.UnsignedByteType, colorSpace: THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), c = new THREE.CubeCamera(1, 5000, rt); c.position.copy(this.mirP || new THREE.Vector3(-60, 24, 215)); this.scene.add(c); const sh = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false; if (this.near3) this.near3.u.nearR.value = 0; for (const m of this.glassMats || []) { m.envMap = null; m.needsUpdate = true; } c.update(r, this.scene); r.shadowMap.autoUpdate = sh; if (this.near3) this.near3.last.x = 1e9; c.removeFromParent(); const pm = new THREE.PMREMGenerator(r), e = pm.fromCubemap(rt.texture); pm.dispose(); rt.dispose(); this.mirror?.dispose(); this.mirror = e; for (const m of this.glassMats || []) { m.envMap = e.texture; m.envMapIntensity = this.night.value ? 1.4 : 1.9; m.needsUpdate = true; } for (const m of this.carMats || []) { m.envMap = e.texture; m.envMapIntensity = this.night.value ? 1.1 : 1.5; m.needsUpdate = true; } }
  activate() { this.r.toneMappingExposure = this.timeCfg.exposure * this.lift; }
  get envTint() { return [1.24, 1, .74]; }
  get lift() { return this.giAt || this.timeCfg.night ? 1 : 1.06; } // open country is shot a little brighter than the streets

  // three.js would make the same map with four unused colour bytes for every pixel; only the depth is ever read
  _shadowMap() { if (ORIG) return; const n = this.q.shadow, m = this.sun.shadow.map = new THREE.WebGLRenderTarget(n, n, { format: THREE.RedFormat }), d = m.depthTexture = new THREE.DepthTexture(n, n, THREE.UnsignedShortType); d.format = THREE.DepthFormat; d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; this.sun.shadow.camera.updateProjectionMatrix(); /* three.js does this only for maps it makes itself */ }
  // leaving a map: its pictures and its shadow map go, and come back by themselves on return
  textures() { return texturesOf(this.scene, [...Object.values(this.T || {}), this.scene.environment, this.gi, ...(this.used || []), ...(this.natureTex ? [this.natureTex.rn, this.natureTex.kn] : [])]); }
  sleep() { if (ORIG || !this.sun?.shadow.map) return; const m = this.sun.shadow.map; m.depthTexture?.dispose(); m.dispose(); this.sun.shadow.map = null; }
  wake() { }
  _sun() {
    this.sun = new THREE.DirectionalLight(0xffffff, 3); this.sun.castShadow = this.q.shadow > 0; this.scene.add(this.sun, this.sun.target);
    if (this.q.shadow) { this.sun.shadow.mapSize.set(this.q.shadow, this.q.shadow); const c = this.sun.shadow.camera, e = this.shE = this.q.ao ? 40 : 28; c.left = c.bottom = -e; c.right = c.top = e; c.near = 1; c.far = 260; this.sun.shadow.bias = -.00006; this.sun.shadow.normalBias = .02; this.sun.shadow.radius = this.q.ao ? 2.4 : 1.6; }
    this.scene.fog = new THREE.FogExp2(0xffffff, .0004);
  }

  cold = true; // nothing of it is on the chip yet
  async setTime(name) {
    const t = this.timeCfg = TIMES[name] || TIMES.day; this.timeName = name;
    const [env, sky] = await Promise.all([new HDRLoader().loadAsync(this.base + `env_${t.env0 || (TIMES[name] ? name : 'day')}.hdr`), this.tex(t.pic || t.env0 ? `sky_${t.env0 || name}.ktx2` : `sky_${name}.jpg`, 1, false)]);
    if ((name === 'sunset' || name === 'day' || name === 'afternoon') && this.envTint) { const kd = name === 'day' ? .30 : 0, ET = kd ? [1.05, 1.01, .92] : this.envTint; const d = env.image.data, h = env.type === THREE.HalfFloatType, F = THREE.DataUtils; for (let i = 0; i < d.length; i += 4) { const c = [0, 1, 2].map(k => h ? F.fromHalfFloat(d[i + k]) : d[i + k]), l = (c[0] + c[1] + c[2]) / 3; for (let k = 0; k < 3; k++) { const v = (c[k] * (.45 + kd) + l * (.55 - kd)) * ET[k]; d[i + k] = h ? F.toHalfFloat(v) : v; } } } env.mapping = THREE.EquirectangularReflectionMapping; const pm = new THREE.PMREMGenerator(this.r); const rt = pm.fromEquirectangular(env); pm.dispose(); env.dispose();
    this.scene.environment = rt.texture; this.scene.environmentIntensity = t.env; this.scene.environmentRotation.set(0, this.skyRot = SUN_AZ, 0);
    // panorama sun sits at u=.5975; three maps u = atan2(z,x)/2pi + .5
    const az = (.5975 - .5) * 2 * Math.PI - SUN_AZ, el = t.el * Math.PI / 180;
    this.sunDir = new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
    this.sun.color.set(t.sun); this.sun.intensity = t.sunI; this.scene.fog.color.set(t.fog); this.scene.fog.density = t.fogD; this.lightTint.value.fromArray(t.tree);
    if (!this.sky) {
      this.skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { m: { value: sky }, k: { value: 2 }, rot: { value: 0 }, fogC: { value: new THREE.Color() }, sun: { value: new THREE.Vector3() }, sunC: { value: new THREE.Color() } },
        vertexShader: 'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=p.xyww;}',
        fragmentShader: `uniform sampler2D m;uniform float k,rot;uniform vec3 fogC,sun,sunC;varying vec3 d;void main(){vec3 n=normalize(d);float u=(atan(n.z,n.x)+rot)/6.2831853+.5;float v=acos(clamp(n.y,-1.,1.))/3.14159265/.53;
          vec3 c=textureLod(m,vec2(fract(u),1.-clamp(v,0.,.995)),0.).rgb*k;c=mix(c,fogC,smoothstep(.085,-.005,n.y)*.92);float s=max(dot(n,sun),0.);c+=sunC*(pow(s,2200.)*18.+pow(s,60.)*.22);gl_FragColor=vec4(c,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          }` });
      this.sky = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 24), this.skyMat); this.sky.frustumCulled = false; this.sky.renderOrder = 10; this.scene.add(this.sky);
    }
    sky.minFilter = THREE.LinearFilter; sky.generateMipmaps = false; const u = this.skyMat.uniforms; u.m.value = sky; u.k.value = t.sky; u.rot.value = SUN_AZ; u.fogC.value.copy(this.scene.fog.color); u.sun.value.copy(this.sunDir); u.sunC.value.set(t.sun).multiplyScalar(t.night ? .05 : 1);
    if (this.sea) this.sea.material.color.set(t.sea);
    this.night.value = t.night ? 1 : 0; this.wet.value = t.wet || 0; this.onTime?.(t);
  }

  _terrain() {
    const cells = this.q.low ? 280 : 384, chunks = 8, cs = cells / chunks, d = WORLD / cells, tr = this.track, n = cells + 1, H = new Float32Array(n * n), L = {};
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i * d - WORLD / 2, z = j * d - WORLD / 2; tr.locate(x, z, -1, L); let h = tr.height(x, z, L); if (L.i >= 0) { const a = Math.abs(L.lat); if (Math.hypot(x - tr.x[L.i], z - tr.z[L.i]) < 24) h -= 2.4 * (1 - smooth(13, 22, a)); } H[j * n + i] = h; }
    const mat = new THREE.MeshStandardMaterial({ map: this.T.grass, normalMap: this.T.grassN, roughness: .97, metalness: 0, normalScale: new THREE.Vector2(.9, .9) });
    mat.onBeforeCompile = s => {
      s.uniforms.rockT = { value: this.T.cliff }; s.uniforms.rockNT = { value: this.T.cliffN }; s.uniforms.cragT = { value: this.T.crag }; s.uniforms.sandT = { value: this.T.sandD }; s.uniforms.gravT = { value: this.T.gravel }; s.uniforms.shT = this.shadeT ||= { value: null }; s.uniforms.cT = this.time;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 wP;varying vec3 wN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nwP=position;wN=normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 wP;varying vec3 wN;uniform sampler2D rockT,rockNT,gravT,shT,cragT,sandT;float bw,wetS;vec3 rn1;uniform float cT;float cloudK(vec2 p,float t){vec2 q=p*.0042+vec2(t*.0045,t*.0021);q+=vec2(sin(q.y*2.3+1.),sin(q.x*2.1))*.45;return 1.-.42*smoothstep(.10,.62,sin(q.x*2.)*sin(q.y*1.7+.6)+.5*sin(q.x*4.3+q.y*3.1)+.25*sin(q.y*9.-q.x*6.));}float rk;vec2 ruv;`)
        .replace('#include <map_fragment>', `vec3 g=mix(texture2D(map,wP.xz*.22).rgb,texture2D(map,wP.zx*.037).rgb,.45);
          vec3 big=texture2D(map,wP.xz*.0061).rgb;g*=.55+big*1.5;
          vec3 N=normalize(wN);bw=smoothstep(.36,.64,abs(N.x)/(abs(N.x)+abs(N.z)+1e-4));vec2 ux=wP.zy+vec2(wP.x*.21,0.),uz=wP.xy+vec2(wP.z*.17,0.);
          vec3 r=mix(texture2D(rockT,uz*.115).rgb,texture2D(rockT,ux*.115).rgb,bw),rl=mix(texture2D(rockT,uz*vec2(.019,.027)).rgb,texture2D(rockT,ux*vec2(.019,.027)).rgb,bw);rn1=mix(texture2D(rockNT,uz*.115).xyz,texture2D(rockNT,ux*.115).xyz,bw);
          r*=.30+rl*3.1;r*=.62+rn1.z*.62;float str=texture2D(gravT,vec2(wP.y*.012+rl.g*.25,wP.x*.0011+wP.z*.0013)).g;r*=mix(vec3(.78,.76,.76),vec3(1.24,1.16,1.02),smoothstep(.25,.7,str));r*=.80+texture2D(gravT,wP.xz*.004).g*.7;r=mix(vec3(dot(r,vec3(.3,.59,.11))),r,.50)*vec3(.94,.93,.90);
          vec3 cg=texture2D(cragT,wP.xz*.036).rgb;float mc=texture2D(gravT,wP.xz*.0051).g+texture2D(gravT,wP.zx*.023).g*.5;g*=mix(vec3(.72,.82,.62),vec3(1.22,1.08,.80),smoothstep(.40,.85,mc));{float d1=texture2D(gravT,wP.xz*.031).g,d2=texture2D(gravT,wP.zx*.113+.4).g,d3=texture2D(gravT,wP.xz*.0117+.7).g;g*=.52+d1*.62+d2*.42;g=mix(g,g*vec3(1.55,1.22,.72),smoothstep(.52,.78,d3)*.6);g=mix(g,texture2D(sandT,wP.xz*.21).rgb*vec3(.72,.62,.48),smoothstep(.66,.80,d1*.55+d3*.55)*.55);}
          float br=big.g*.9+g.g*.35;rk=smoothstep(.80,.66,N.y+(br-.35)*.28+(rn1.z-.5)*.10);{float cr2=smoothstep(.93,.82,N.y+(br-.35)*.2)*(1.-rk);g=mix(g,mix(vec3(dot(cg,vec3(.33))),cg,.72)*vec3(.80,.86,.80),cr2*.85);}
          float sand=smoothstep(5.2,2.2,wP.y+(br-.3)*5.);vec3 sd=texture2D(sandT,wP.xz*.21).rgb*(.6+texture2D(sandT,wP.zx*.031).rgb*1.6)*vec3(1.75,1.60,1.30);wetS=smoothstep(1.15,.35,wP.y+(br-.3)*.8+sin(cT*.55+wP.x*.02+wP.z*.03)*.10);sd*=mix(vec3(1.),vec3(.44,.42,.40),wetS);
          diffuseColor.rgb*=mix(mix(g,sd,sand),r,rk)*(1.-texture2D(shT,wP.xz/2800.+.5).r*.62*(1.-rk*.5))*cloudK(wP.xz,cT);`)
        .replace('#include <normal_fragment_maps>', `vec3 mn=texture2D(normalMap,wP.xz*.22).xyz*2.-1.;vec3 wn=normalize(wN),pt=vec3(mn.x,0.,-mn.y)*.8*(1.-rk);
          if(rk>.01){vec2 a=rn1.xy*2.-1.;vec2 ux=wP.zy+vec2(wP.x*.21,0.),uz=wP.xy+vec2(wP.z*.17,0.);vec2 lw=mix(texture2D(rockNT,uz*vec2(.019,.027)).xy,texture2D(rockNT,ux*vec2(.019,.027)).xy,bw)*2.-1.;float nr=1.-smoothstep(8.,40.,length(vViewPosition));if(nr>0.)a+=(mix(texture2D(rockNT,uz*.61).xy,texture2D(rockNT,ux*.61).xy,bw)*2.-1.)*nr*.8;a=a*1.25+lw*2.1;pt+=mix(vec3(a.x,a.y,0.),vec3(0.,a.y,a.x),bw)*rk;}
          normal=normalize((viewMatrix*vec4(normalize(wn+pt),0.)).xyz);`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(mix(.97,.86,rk),.24,wetS*(1.-rk)*step(wP.y,2.2));');
    };
    this.terrainMat = mat; const g = new THREE.Group();
    const nrm = (i, j) => { const a = H[j * n + Math.max(0, i - 1)], b = H[j * n + Math.min(n - 1, i + 1)], c = H[Math.max(0, j - 1) * n + i], e = H[Math.min(n - 1, j + 1) * n + i]; const v = new THREE.Vector3(a - b, 2 * d, c - e); return v.normalize(); };
    for (let cj = 0; cj < chunks; cj++) for (let ci = 0; ci < chunks; ci++) {
      const p = [], no = [], uv = [], ix = [], m = cs + 1; let mx = -99;
      for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const I = ci * cs + i, J = cj * cs + j, h = H[J * n + I]; mx = Math.max(mx, h); p.push(I * d - WORLD / 2, h, J * d - WORLD / 2); const v = nrm(I, J); no.push(v.x, v.y, v.z); uv.push(0, 0); }
      if (mx < -3) continue;
      for (let j = 0; j < cs; j++) for (let i = 0; i < cs; i++) { const a = j * m + i; ix.push(a, a + m, a + 1, a + 1, a + m, a + m + 1); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(no, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(ix);
      const me = new THREE.Mesh(geo, mat); me.receiveShadow = true; me.matrixAutoUpdate = false; g.add(me);
    }
    this.scene.add(g);
  }

  // builds chunked strips along the road. prof(i) -> array of [lateral, height]
  _strip(prof, mat, o = {}) {
    const tr = this.track, N = tr.n, per = 125, grp = new THREE.Group();
    for (let c = 0; c < N; c += per) {
      const p = [], uv = [], ix = [], lat = []; let rows = 0, w = 0; const end = Math.min(c + per, N);
      for (let i = c; i <= end; i++) { const q = i % N, pr = prof(q, i); w = pr.length; for (const [l, y, u] of pr) { p.push(tr.x[q] - tr.tz[q] * l, y, tr.z[q] + tr.tx[q] * l); uv.push(u ?? l, i * tr.step); lat.push(l); } rows++; }
      for (let r = 0; r < rows - 1; r++) for (let k = 0; k < w - 1; k++) { if (o.skip && o.skip((c + r) % N, k)) continue; const a = r * w + k; ix.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
      if (!ix.length) continue;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = !!o.cast; m.matrixAutoUpdate = false; grp.add(m);
    }
    this.scene.add(grp); return grp;
  }

  _road() {
    const tr = this.track, L = {};
    const lats = [-19, -15, -12, -10, -8.6, -7.4, -6.4, -5.8, -3, 0, 3, 5.8, 6.4, 7.4, 8.6, 10, 12, 15, 19];
    const mat = new THREE.MeshStandardMaterial({ map: this.T.road, normalMap: this.T.roadN, roughness: .9, metalness: 0 });
    mat.onBeforeCompile = s => {
      s.uniforms.trailT = { value: this.T.trail }; s.uniforms.grassT = { value: this.T.grass }; s.uniforms.gravT = { value: this.T.gravel }; s.uniforms.startS = { value: START_S }; s.uniforms.crkT = { value: this.T.crk }; s.uniforms.cT = this.time; s.uniforms.shT = this.shadeT ||= { value: null };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 rp;varying vec3 wP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nrp=uv;wP=position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec2 rp;varying vec3 wP;uniform float cT;float cloudK(vec2 p,float t){vec2 q=p*.0042+vec2(t*.0045,t*.0021);q+=vec2(sin(q.y*2.3+1.),sin(q.x*2.1))*.45;return 1.-.42*smoothstep(.10,.62,sin(q.x*2.)*sin(q.y*1.7+.6)+.5*sin(q.x*4.3+q.y*3.1)+.25*sin(q.y*9.-q.x*6.));}uniform sampler2D grassT,gravT,crkT,shT,trailT;uniform float startS;float asp,paint,wear,ckd,tar;
        float band(float x,float a,float b){float w=fwidth(x)*.75+.004;return smoothstep(a-w,a+w,x)*(1.-smoothstep(b-w,b+w,x));}`)
        .replace('#include <map_fragment>', `
          float ax=abs(rp.x);vec3 g=mix(texture2D(grassT,wP.xz*.22).rgb,texture2D(grassT,wP.zx*.037).rgb,.45);vec3 big=texture2D(grassT,wP.xz*.0061).rgb;g*=.55+big*1.5;{float mc=texture2D(gravT,wP.xz*.0051).g+texture2D(gravT,wP.zx*.023).g*.5;g*=mix(vec3(.72,.82,.62),vec3(1.22,1.08,.80),smoothstep(.40,.85,mc));}
          vec3 gr=texture2D(trailT,wP.xz*.42).rgb*(.62+texture2D(trailT,wP.zx*.057).rgb*.95);gr=mix(vec3(dot(gr,vec3(.33))),gr,.42)*vec3(.76,.75,.72);float nz=texture2D(grassT,wP.xz*.11).g*1.6+texture2D(gravT,wP.xz*.9).g*.8;
          vec3 r=texture2D(map,wP.xz*.33).rgb*.75+texture2D(map,wP.zx*.071).rgb*.35;
          float patchy=texture2D(gravT,wP.xz*.013).g;r*=.78+patchy*.75;
          wear=exp(-pow((ax-1.55)/.55,2.))+exp(-pow((ax-3.9)/.5,2.));r*=1.-wear*.13;
          float seam=band(abs(rp.x+.15),.0,.02);r*=1.-seam*.35;
          {float dm=texture2D(gravT,rp.yx*vec2(.0061,.019)+.13).g,d2=texture2D(gravT,wP.xz*.0171+.61).g;ckd=texture2D(crkT,rp*vec2(.17,.115)).r*smoothstep(.28,.55,dm)+texture2D(crkT,rp.yx*.26+.4).g*smoothstep(.55,.70,d2);ckd=clamp(ckd,0.,1.);r*=1.-ckd*.6;r*=1.-texture2D(crkT,wP.xz*.083).b*.25;float sg=floor(rp.y/41.),sh=fract(sin(sg*91.7)*4375.5),ty=mod(rp.y,41.)-sh*32.+(texture2D(gravT,vec2(rp.x*.05,.71+sg*.13)).g-.4)*.7;tar=(1.-smoothstep(.022,.045,abs(ty)))*step(.4,sh);r=mix(r,vec3(.03),tar*.85);}
          paint=band(ax,5.02,5.17);
          float tight=0.;float dash=band(fract(rp.y/9.),0.,.45);paint=max(paint,band(ax,.0,.075)*dash);
          float st=rp.y-startS;float chk=step(.5,fract(floor(rp.x/.6)*.5+floor(st/.6)*.5));float inS=band(st,0.,1.8)*step(ax,5.);
          float wn=texture2D(gravT,wP.xz*.7).g;paint*=smoothstep(.12,.34,wn+.12);
          r=mix(r,vec3(.74,.74,.70),paint*.88*(1.-ckd*.8)*(1.-tar));r=mix(r,mix(vec3(.03),vec3(.8),chk),inS*.92);
          for(float k=1.;k<5.;k++){float q=st+k*7.;float box=max(band(q,0.,.12)*step(abs(ax-2.5),1.),band(abs(ax-2.5),.94,1.05)*band(q,-1.6,.1));r=mix(r,vec3(.75),box*.85);}
          { // rubber laid down where everybody rides, oil down the middle of the lane, old skids, sand blown in from the side
            float lane=exp(-pow((ax-2.75)/.42,2.)),lo=texture2D(gravT,vec2(rp.x*.11,rp.y*.0043)).g,sk=0.;r*=vec3(.86,.865,.88)*(1.-lane*.13);r*=1.-smoothstep(.45,.75,lo)*(exp(-pow((ax-1.55)/.40,2.))+exp(-pow((ax-3.9)/.38,2.)))*.30;
            for(float k=0.;k<2.;k++){float cs=floor(rp.y/(83.+k*41.)),hq=fract(sin(cs*37.7+k*11.)*917.3),u=fract(rp.y/(83.+k*41.))*(83.+k*41.),ln=(hq-.5)*8.2+sin(u*.09+hq*6.)*.28;sk=max(sk,step(.42,hq)*smoothstep(.10,.045,abs(rp.x-ln))*smoothstep(0.,2.5,u-4.)*smoothstep(34.*hq+9.,12.*hq,u)*(.55+texture2D(gravT,vec2(rp.x*3.,rp.y*.05)).g*.6));}r*=1.-clamp(sk,0.,1.)*.62;
            float bl=smoothstep(3.9,5.7,ax+(texture2D(gravT,wP.xz*.037).g-.4)*3.2)*smoothstep(.30,.62,texture2D(gravT,wP.xz*.21).g+.10);r=mix(r,texture2D(trailT,wP.xz*.42).rgb*vec3(.62,.60,.56),bl*.62);
            vec3 mic=texture2D(map,wP.xz*1.31).rgb;float nr=1.-smoothstep(4.,22.,length(vViewPosition));r*=mix(1.,.62+mic.g*1.75,nr*.8);}
          asp=1.-smoothstep(5.45,5.75,ax+(nz-.7)*.22);float gv=1.-smoothstep(6.6,9.3,ax+(nz-.7)*2.6);
          diffuseColor.rgb*=mix(mix(g,gr,gv),r,asp)*(1.-texture2D(shT,wP.xz/2800.+.5).r*.5)*cloudK(wP.xz,cT);`)
        .replace('#include <normal_fragment_maps>', `vec3 mn=texture2D(normalMap,wP.xz*.33).xyz*2.-1.;mn.xy+=(texture2D(normalMap,wP.zx*1.13).xy-.5)*1.2*(1.-smoothstep(4.,18.,length(vViewPosition)));vec3 vn=normalize(vNormal);
          normal=normalize(vn+(viewMatrix*vec4(mn.x,0.,-mn.y,0.)).xyz*mix(.9,.85,asp)*(1.-paint*.6));`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.98,.80-wear*.14-paint*.15,asp);');
    };
    const N = tr.n;
    this._strip((q) => lats.map(l => { const x = tr.x[q] - tr.tz[q] * l, z = tr.z[q] + tr.tx[q] * l; const a = Math.abs(l); let y;
      if (a <= 9) y = tr.y[q] - tr.bank[q] * l - .02 * Math.max(0, a - ROAD_HALF); else { tr.locate(x, z, q, L); y = tr.height(x, z, L); if (a >= 19) y -= 1.1; } return [l, y]; }), mat);
  }

  _rails() {
    const tr = this.track, metal = new THREE.MeshStandardMaterial({ color: 0xb9bdc0, metalness: .85, roughness: .42, side: THREE.DoubleSide });
    const posts = []; const w = [[.0, .42], [.045, .47], [.0, .53], [.0, .57], [.045, .63], [.0, .69]];
    for (const side of [-1, 1]) {
      const on = side > 0 ? tr.railR : tr.railL;
      this._strip(q => w.map(([o, h], k) => { const l = side * (RAIL_AT - o); return [l, tr.y[q] - tr.bank[q] * l - .02 * (RAIL_AT - ROAD_HALF) + h, k * .06]; }), metal, { cast: true, skip: q => !on[q] || !on[(q + 1) % tr.n] });
      for (let i = 0; i < tr.n; i += 2) if (on[i]) posts.push([i, side * (RAIL_AT + .08)]);
    }
    this._inst(new THREE.BoxGeometry(.09, 1.1, .13), metal, posts.map(([i, l]) => ({ x: tr.x[i] - tr.tz[i] * l, y: tr.y[i] - tr.bank[i] * l + .12, z: tr.z[i] + tr.tx[i] * l, r: -Math.atan2(tr.tz[i], tr.tx[i]) })), true);
    // reflector posts on the open stretches
    const del = []; for (let i = 0; i < tr.n; i += 15) for (const s of [-1, 1]) if (!(s > 0 ? tr.railR : tr.railL)[i]) del.push([i, s * 7.4]);
    const dt = canvasTex(32, 128, (c) => { c.fillStyle = '#e9e9e4'; c.fillRect(0, 0, 32, 128); c.fillStyle = '#16181a'; c.fillRect(0, 22, 32, 26); c.fillStyle = '#ff8a2a'; c.fillRect(8, 28, 16, 14); });
    this._inst(new THREE.BoxGeometry(.05, 1, .12), new THREE.MeshStandardMaterial({ map: dt, roughness: .6 }), del.map(([i, l]) => ({ x: tr.x[i] - tr.tz[i] * l, y: tr.y[i] - tr.bank[i] * l + .4, z: tr.z[i] + tr.tx[i] * l, r: -Math.atan2(tr.tz[i], tr.tx[i]) })), true);
  }

  // instanced meshes, split into spatial groups so culling works
  _inst(geo, mat, list, cast, far = 0) { // far: hidden beyond this many metres
    const cell = far ? this.cellF || 90 : this.cellN || 340;
    const cells = new Map(); for (const o of list) { const k = Math.floor(o.x / cell) + ',' + Math.floor(o.z / cell); (cells.get(k) || cells.set(k, []).get(k)).push(o); }
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3(), out = [];
    for (const a of cells.values()) { const im = new THREE.InstancedMesh(geo, mat, a.length); a.forEach((o, i) => { E.set(o.rx || 0, o.r || 0, o.rz || 0); const s = o.s || 1; im.setMatrixAt(i, M.compose(P.set(o.x, o.y, o.z), Q.setFromEuler(E), Array.isArray(s) ? S.fromArray(s) : S.setScalar(s))); if (o.c) im.setColorAt(i, o.c); }); im.castShadow = !!cast; im.receiveShadow = true; im.computeBoundingSphere(); this.scene.add(im); out.push(im); if (far) (this.cullL ||= []).push({ im, c: im.boundingSphere.center, r: im.boundingSphere.radius + far }); }
    return out;
  }

  _trees() {
    const rnd = mulberry(77), tr = this.track, L = {}, all = []; const want = this.q.low ? 4200 : 8200; const h = WORLD / 2 - 60; let tries = 0;
    const kinds = [ // tile, real size of the square tile, collision radius
      [0, 19.3, .3], [1, 19.3, .3], [2, 14.3, .3], [3, 13, .5], [4, 13, .5], [5, 7.6, .6], [6, 7.6, .6], [7, 8.4, .25]];
    while (all.length < want && tries++ < 90000) {
      let x, z; if (rnd() < .62) { const i = Math.floor(rnd() * tr.n), s = rnd() < .5 ? -1 : 1, l = s * (13 + rnd() * rnd() * 95); x = tr.x[i] - tr.tz[i] * l; z = tr.z[i] + tr.tx[i] * l; } else { x = (rnd() * 2 - 1) * h; z = (rnd() * 2 - 1) * h; }
      tr.locate(x, z, -1, L); const dist = L.i < 0 ? 200 : Math.hypot(x - tr.x[L.i], z - tr.z[L.i]); if (dist < 12.5) continue;
      const y = tr.height(x, z, L); if (y < 4.2) continue; const sl = Math.abs(tr.height(x + 2, z) - y) + Math.abs(tr.height(x, z + 2) - y); if (sl > 2.5) continue;
      const f = fbm(x / 150 + 50, z / 150 + 11, 3); if (f < .36 + rnd() * .16) continue; // clearings
      // keep the sea view open on the straight and near the coast
      if (y < 16 && z > 860 && rnd() < .85) continue;
      const pine = smooth(26, 80, y + (noise(x / 80, z / 80) - .5) * 60); let k = rnd() < pine ? Math.floor(rnd() * 3) : rnd() < .5 ? 5 + Math.floor(rnd() * 2) : rnd() < .6 ? 7 : 3 + Math.floor(rnd() * 2);
      const K = kinds[k], sc = .75 + rnd() * .55; all.push({ x, z, y: y - .15, k, s: K[1] * sc, sh: .72 + rnd() * .36, fl: rnd() < .5 ? -1 : 1 });
      if (dist < 70) { const key = Math.floor(x / 12) * 4096 + Math.floor(z / 12); (this.treeGrid.get(key) || this.treeGrid.set(key, []).get(key)).push([x, z, K[2] * sc]); }
    }
    this._billboards(all);
  }
  // camera-facing trees; each entry: x y z, k atlas tile, s size, sh shade, fl flip
  _billboards(all) {
    if (this.city == null) { this._sites(); all = all.filter(t => !this.houses.some(h => (h.x - t.x) ** 2 + (h.z - t.z) ** 2 < 130)); }
    this._shade(all);
    const quad = new THREE.PlaneGeometry(1, 1); quad.translate(0, .5, 0);
    const vs = `attribute vec4 inst;attribute vec3 inf;varying vec2 vUv2;varying float shd;varying float vH;
      vec3 bill(vec3 p,vec3 c,float s,vec3 rt){return c+rt*p.x*s*inf.z+vec3(0.,p.y*s,0.);}
      vec2 tile(vec2 u){float k=inf.x;u=clamp(u,.006,.994);return vec2((mod(k,4.)+u.x)/4.,1.-(floor(k/4.)+1.-u.y)/2.);}`;
    const mat = new THREE.ShaderMaterial({ fog: true, uniforms: { ...THREE.UniformsLib.fog, m: { value: this.T.trees }, tint: this.lightTint, nearR: this.treeSet ? (this.near3 = new NearTrees(this.scene, this.treeSet, all, { R: this.q.ao ? 62 : 44, cap: this.q.ao ? 30 : 16, wind: this.time, tint: this.lightTint, far: this.farHook })).u.nearR : { value: 0 } }, side: THREE.DoubleSide,
      vertexShader: vs + `
      #include <fog_pars_vertex>
      varying float bd;void main(){vec3 c=inst.xyz;bd=distance(c,cameraPosition);vec3 d=cameraPosition-c;d.y=0.;vec3 rt=normalize(vec3(d.z,0.,-d.x));vec3 w=bill(position,c,inst.w,rt);vUv2=tile(uv);shd=inf.y;vH=uv.y;vec4 mvPosition=viewMatrix*vec4(w,1.);gl_Position=projectionMatrix*mvPosition;
      #include <fog_vertex>
      }`,
      fragmentShader: `uniform sampler2D m;uniform vec3 tint;uniform float nearR;varying float bd;varying vec2 vUv2;varying float shd;varying float vH;
      #include <fog_pars_fragment>
      void main(){if(nearR>1.&&bd<nearR){float ign=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));if(ign<=1.-smoothstep(nearR-5.,nearR-1.,bd))discard;}vec4 t=texture2D(m,vUv2);vec2 px=fwidth(vUv2)*vec2(2048.,1024.);float mip=max(0.,.5*log2(max(dot(px,px),1.)));float a=t.a*(1.+mip*.28);float e=max(fwidth(a),.0001);a=clamp((a-.45)/e+.5,0.,1.);if(a<.05)discard;
      if(vUv2.x>.75&&vUv2.y<.5)t.rgb*=vec3(.78,.80,.82);{float y=dot(t.rgb,vec3(.3,.59,.11));t.rgb=mix(vec3(y),t.rgb,.74)*vec3(1.06,.97,.94);}gl_FragColor=vec4(t.rgb*tint*shd*mix(.62,1.08,smoothstep(0.,.75,vH)),a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
      }` });
    // fog must be mixed before tone mapping
    mat.fragmentShader = mat.fragmentShader.replace(/#include <tonemapping_fragment>\s*#include <colorspace_fragment>\s*#include <fog_fragment>/, '#include <fog_fragment>\n#include <tonemapping_fragment>\n#include <colorspace_fragment>');
    mat.alphaToCoverage = true; this.treeMat = mat;
    const dep = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { m: { value: this.T.trees } }, vertexShader: vs + `void main(){vec3 rt=normalize(vec3(viewMatrix[0][0],0.,viewMatrix[2][0]));vec3 w=bill(position,inst.xyz,inst.w,rt);vUv2=tile(uv);shd=1.;vH=0.;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,
      fragmentShader: `#include <packing>
      uniform sampler2D m;varying vec2 vUv2;void main(){if(texture2D(m,vUv2).a<.4)discard;gl_FragColor=packDepthToRGBA(gl_FragCoord.z);}` });
    const cells = new Map(); for (const t of all) { const k = Math.floor(t.x / 300) + ',' + Math.floor(t.z / 300); (cells.get(k) || cells.set(k, []).get(k)).push(t); }
    for (const a of cells.values()) {
      const g = new THREE.InstancedBufferGeometry(); g.index = quad.index; g.attributes.position = quad.attributes.position; g.attributes.uv = quad.attributes.uv; const A = new Float32Array(a.length * 4), B = new Float32Array(a.length * 3); const box = new THREE.Box3();
      a.forEach((t, i) => { A.set([t.x, t.y, t.z, t.s], i * 4); B.set([t.k, t.sh, t.fl], i * 3); box.expandByPoint(new THREE.Vector3(t.x - 10, t.y, t.z - 10)); box.expandByPoint(new THREE.Vector3(t.x + 10, t.y + 22, t.z + 10)); });
      g.setAttribute('inst', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('inf', new THREE.InstancedBufferAttribute(B, 3)); g.instanceCount = a.length; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); g.boundingBox = box;
      const m = new THREE.Mesh(g, mat); m.customDepthMaterial = dep; m.castShadow = true; this.scene.add(m);
    }
    this.treeCount = all.length;
  }

  // level spots a little way off the road, in clusters
  _sites() { if (this.houses) return; const tr = this.track, R = mulberry(733), H = this.houses = [], L = {}; for (let t = 0; t < 9000 && H.length < (this.q.low ? 16 : 40); t++) { const s = R() * tr.length; if (fbm(s / 260, 3.7, 2) < .42) continue; const side = R() < .5 ? -1 : 1, a = tr.at(s, side * (21 + R() * 34)); tr.locate(a.x, a.z, -1, L); if (Math.hypot(a.x - tr.x[L.i], a.z - tr.z[L.i]) < 20) continue; const y = tr.height(a.x, a.z, L); if (y < 4.5) continue; let lo = y, hi = y; for (const [dx, dz] of [[6, 5], [-6, 5], [6, -5], [-6, -5]]) { tr.locate(a.x + dx, a.z + dz, -1, L); const q = tr.height(a.x + dx, a.z + dz, L); lo = Math.min(lo, q); hi = Math.max(hi, q); } if (hi - lo > 3.4 || H.some(h => Math.hypot(h.x - a.x, h.z - a.z) < 17)) continue; const p = tr.at(s, 0); H.push({ x: a.x, z: a.z, y: hi - .15, lo, r: Math.atan2(p.x - a.x, p.z - a.z) + (R() - .5) * .25, w: 9 + Math.floor(R() * 3) * 1.5, d: 7.5 + R() * 2, f: 1 + (R() < .55 ? 1 : 0), c: Math.floor(R() * 6), v: R() }); } }
  async _village() {
    this._sites(); const H = this.houses; if (!H.length) return; const [wall, wn, tile, tn] = await Promise.all([this.big('fac_stucco.webp').catch(() => this.tex('fac_stucco.webp', 1)), this.tex('fac_stucco_n.webp'), this.tex('tile_d.webp', 1), this.tex('tile_n.webp')]); (this.used ||= []).push(wn);
    const COL = [[1.05, 1.02, .98], [1.05, .86, .62], [.98, .70, .56], [.80, .88, .92], [1.02, .95, .80], [.88, .92, .78]], A = () => ({ P: [], N: [], U: [], C: [], I: [] }), W = A(), T = A(), S = A(); const quad = (o, h, a, uv, c) => { const cs = Math.cos(h.r), sn = Math.sin(h.r), v = a.map(([x, y, z]) => new THREE.Vector3(h.x + x * cs + z * sn, h.y + y, h.z - x * sn + z * cs)), n = new THREE.Vector3().subVectors(v[1], v[0]).cross(new THREE.Vector3().subVectors(v[2], v[0])).normalize(), s = o.P.length / 3; v.forEach((p, i) => { o.P.push(p.x, p.y, p.z); o.N.push(n.x, n.y, n.z); o.U.push(...uv[i]); o.C.push(...c); }); o.I.push(s, s + 1, s + 2); if (a.length > 3) o.I.push(s, s + 2, s + 3); };
    const box = (o, h, x0, y0, z0, x1, y1, z1, c) => { for (const a of [[[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]]]) quad(o, h, a, [[0, 0], [1, 0], [1, 1], [0, 1]], c); };
    for (const h of H) { const w = h.w / 2, d = h.d / 2, e = h.f * 3.4, c = COL[h.c], rh = d * .62, ov = .55, u0 = Math.floor(h.v * 4) / 4, bays = q => Math.max(1, Math.round(q / 3)) / 4; const wl = (a, b, l) => quad(W, h, [[a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], e, b[1]], [a[0], e, a[1]]], [[u0, 0], [u0 + bays(l), 0], [u0 + bays(l), h.f / 3], [u0, h.f / 3]], c); wl([-w, d], [w, d], h.w); wl([w, d], [w, -d], h.d); wl([w, -d], [-w, -d], h.w); wl([-w, -d], [-w, d], h.d);
      for (const s of [-1, 1]) quad(S, h, s > 0 ? [[w, e, d], [w, e, -d], [w, e + rh, 0]] : [[-w, e, -d], [-w, e, d], [-w, e + rh, 0]], [[0, 0], [1, 0], [.5, 1]], c.map(v => v * .78)); const sl = Math.hypot(d + ov, rh * (d + ov) / d), yb = e - rh * ov / d, X = w + .45; for (const s of [1, -1]) { quad(T, h, s > 0 ? [[-X, yb + .12, d + ov], [X, yb + .12, d + ov], [X, e + rh + .12, 0], [-X, e + rh + .12, 0]] : [[X, yb + .12, -d - ov], [-X, yb + .12, -d - ov], [-X, e + rh + .12, 0], [X, e + rh + .12, 0]], [[0, 0], [2 * X / 2.6, 0], [2 * X / 2.6, sl / 2.6], [0, sl / 2.6]], [1, 1, 1]); quad(S, h, s > 0 ? [[X, yb, d + ov], [-X, yb, d + ov], [-X, e + rh, 0], [X, e + rh, 0]] : [[-X, yb, -d - ov], [X, yb, -d - ov], [X, e + rh, 0], [-X, e + rh, 0]], [[0, 0], [1, 0], [1, 1], [0, 1]], [.32, .24, .17]); }
      box(S, h, -w - .12, h.lo - h.y - 1, -d - .12, w + .12, .28, d + .12, [.42, .40, .37]); box(S, h, w * .4, e, -d * .45, w * .4 + .8, e + rh + .9, -d * .45 + .8, [.50, .32, .25]); box(S, h, -w - .9, h.lo - h.y - .8, d + .1, w + .9, .06, d + 3.2, [.52, .49, .44]); for (const x of [-w - .8, -w * .3, w * .3, w + .7]) box(S, h, x, 0, d + 3, x + .12, .95, d + 3.12, [.86, .85, .82]); box(S, h, -w - .85, .82, d + 3.02, w + .85, .92, d + 3.1, [.86, .85, .82]); }
    const geo = o => { const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', o.P, 3], ['normal', o.N, 3], ['uv', o.U, 2], ['color', o.C, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); g.setIndex(o.I); return g; };
    const wm = new THREE.MeshStandardMaterial({ map: wall, vertexColors: true, roughness: .88 }); wm.onBeforeCompile = s => { s.uniforms.wnT = { value: wn }; s.uniforms.night = this.night; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D wnT;uniform float night;').replace('#include <color_fragment>', 'vec3 wnn=texture2D(wnT,vMapUv).xyz;float gls=smoothstep(.35,.65,wnn.b);diffuseColor.rgb*=mix(vColor.rgb,vec3(.55,.62,.7),gls);').replace('#include <normal_fragment_maps>', '{vec3 dp1=dFdx(-vViewPosition),dp2=dFdy(-vViewPosition);vec2 d1=dFdx(vMapUv),d2=dFdy(vMapUv);vec3 q1=cross(dp2,normal),q0=cross(normal,dp1);vec3 Tt=q1*d1.x+q0*d2.x,Bt=q1*d1.y+q0*d2.y;float iv=inversesqrt(max(max(dot(Tt,Tt),dot(Bt,Bt)),1e-12));vec2 nn=(wnn.xy*2.-1.)*(1.-gls*.9);normal=normalize(normal+(Tt*nn.x+Bt*nn.y)*iv*.9);}').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.88,.10,gls);').replace('#include <emissivemap_fragment>', '{vec2 cl=floor(vMapUv*vec2(4.,3.));float h=fract(sin(dot(cl,vec2(12.9,78.2)))*437.5);totalEmissiveRadiance+=vec3(1.,.66,.32)*gls*night*step(.4,h)*1.1;}'); };
    for (const [o, m] of [[W, wm], [T, new THREE.MeshStandardMaterial({ map: tile, normalMap: tn, vertexColors: true, roughness: .85 })], [S, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 })]]) { const me = new THREE.Mesh(geo(o), m); me.castShadow = me.receiveShadow = true; this.scene.add(me); }
  }
  // cast concrete: stains running down, black rubber where it has been brushed, green at the foot
  _concrete() { const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .92 }); m.onBeforeCompile = s => { s.uniforms.gT = { value: this.T.gravel }; s.uniforms.cT2 = { value: this.T.cliffN }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 bP,bL,bN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nbP=(instanceMatrix*vec4(position,1.)).xyz;bL=position;bN=mat3(instanceMatrix)*normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 bP,bL,bN;uniform sampler2D gT,cT2;vec2 bU;').replace('#include <color_fragment>', `#include <color_fragment>\n{float al=dot(bP.xz,vec2(.71,.70));bU=vec2(bL.z+al*.37,bL.y);float a=texture2D(gT,bU*.9).g,b=texture2D(gT,bU*vec2(1.7,.12)+.3).g,c=texture2D(gT,bU*.23+.6).g,h=texture2D(cT2,bU*.8).z;vec3 k=diffuseColor.rgb*vec3(.86,.84,.80)*(.55+a*.42+h*.30);k*=1.-smoothstep(.42,.72,b)*.42*smoothstep(.05,.75,bL.y);float ru=smoothstep(.10,.03,abs(bL.y-.30-c*.12))*smoothstep(.45,.62,texture2D(gT,vec2(bU.x*.13,.2)).g);k=mix(k,vec3(.035),ru*.7);k=mix(k,vec3(.10,.115,.055),smoothstep(.26,.0,bL.y+(a-.5)*.3)*.75);k*=1.-smoothstep(1.90,1.955,abs(bL.z))*.55;diffuseColor.rgb=k;}`)
      .replace('#include <normal_fragment_maps>', '{vec2 n=texture2D(cT2,bU*.8).xy*2.-1.;vec3 bn=normalize(bN),t=normalize(cross(vec3(0.,1.,0.),bn)+vec3(1e-4));normal=normalize(normal+(viewMatrix*vec4(t*n.x+vec3(0.,1.,0.)*n.y,0.)).xyz*.55);}'); }; return m; }
  _farRock() { const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }); if (!this.T.cliff) return m; m.onBeforeCompile = s => { s.uniforms.rkT = { value: this.T.cliff }; s.uniforms.rkN = { value: this.T.cliffN }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 iP,iN;').replace('#include <begin_vertex>', '#include <begin_vertex>\niP=position;iN=normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 iP,iN;uniform sampler2D rkT,rkN;float fW;vec3 fN;').replace('#include <color_fragment>', '#include <color_fragment>\n{vec3 n=normalize(iN);fW=smoothstep(.36,.64,abs(n.x)/(abs(n.x)+abs(n.z)+1e-4));vec2 a=iP.zy,b=iP.xy;fN=mix(texture2D(rkN,b*vec2(.0021,.0032)).xyz,texture2D(rkN,a*vec2(.0021,.0032)).xyz,fW)*.6+mix(texture2D(rkN,b*.0089).xyz,texture2D(rkN,a*.0089).xyz,fW)*.4;float l=dot(mix(texture2D(rkT,b*.0043).rgb,texture2D(rkT,a*.0043).rgb,fW),vec3(.33));diffuseColor.rgb*=(.35+l*3.2)*(.55+fN.z*.85);}').replace('#include <normal_fragment_maps>', '{vec2 q=(fN.xy*2.-1.)*2.4;normal=normalize(normal+(viewMatrix*vec4(mix(vec3(q.x,q.y,0.),vec3(0.,q.y,q.x),fW),0.)).xyz);}'); }; return m; }
  _isles() { // land on the horizon
    const IC = this.isleC || [[.075, .105, .040], [.20, .19, .175], [.42, .37, .27]], P = [], N = [], C = [], I = [], R = mulberry(19), k = this.q.low ? 26 : 54; for (let q = 0; q < 8; q++) { const a = q / 8 * 6.283 + R() * .5, D = 2500 + R() * 1500, cx = Math.cos(a) * D, cz = Math.sin(a) * D, rx = 420 + R() * 620, rz = 300 + R() * 380, hh = 130 + R() * 330, ro = R() * 3.14; const f = (x, z) => { const dx = x - cx, dz = z - cz, u = (dx * Math.cos(ro) + dz * Math.sin(ro)) / rx, v = (-dx * Math.sin(ro) + dz * Math.cos(ro)) / rz, m = Math.max(0, 1 - Math.hypot(u, v) - (fbm(x / 210 + q, z / 210, 3) - .45) * .5); return -8 + m * (hh * .55 + hh * 1.5 * (1 - Math.abs(2 * fbm(x / 300 + q * 7, z / 300, 4) - .95)) ** 2); }, s0 = P.length / 3, ex = Math.max(rx, rz) * 1.25; for (let j = 0; j <= k; j++) for (let i = 0; i <= k; i++) { const x = cx + (i / k * 2 - 1) * ex, z = cz + (j / k * 2 - 1) * ex, y = f(x, z), e = 7, n = new THREE.Vector3(f(x - e, z) - f(x + e, z), 2 * e, f(x, z - e) - f(x, z + e)).normalize(); P.push(x, y, z); N.push(n.x, n.y, n.z); const st = smooth(.86, .62, n.y), g = .7 + fbm(x / 60, z / 60, 2) * .7, sd = smooth(9, 2, y); C.push(...[0, 1, 2].map(c => (((IC[0][c] * (1 - st) + IC[1][c] * st) * (1 - sd) + IC[2][c] * sd) * g))); } for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) { const v = s0 + j * (k + 1) + i; if (Math.max(P[v * 3 + 1], P[v * 3 + 4], P[(v + k + 1) * 3 + 1], P[(v + k + 2) * 3 + 1]) < -7) continue; I.push(v, v + k + 1, v + 1, v + 1, v + k + 1, v + k + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); const m = new THREE.Mesh(g, this._farRock()); m.frustumCulled = false; this.isles = m; this.scene.add(m); }
  _islandLawn() { if (this.q.low) return; const tr = this.track, L = {}, G = { y: 0, s: 0 }, L2 = {};
    const ground = (x, z) => { tr.locate(x, z, -1, L); const a = Math.abs(L.lat); if (L.i >= 0 && a < 8.4) return null; const y = tr.height(x, z, L); if (y < 4) return null; tr.locate(x + 1, z, -1, L2); const sx = tr.height(x + 1, z, L2) - y; tr.locate(x, z + 1, -1, L2); const sz = tr.height(x, z + 1, L2) - y; if (sx * sx + sz * sz > .45) return null; G.y = y - .02; G.s = .18 + .16 * fbm(x / 9, z / 9, 2); return G; };
    const m = new THREE.MeshStandardMaterial({ roughness: .85, side: THREE.DoubleSide }); m.onBeforeCompile = s => { s.uniforms.grassT = { value: this.T.grass }; s.uniforms.wT = this.time; s.uniforms.shT = this.shadeT; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 o;uniform sampler2D grassT,shT;uniform float wT;varying vec3 gc;').replace('#include <begin_vertex>', `vec3 transformed;{${BLADE(this.q.ao)}transformed=o.xyz+q;gc*=1.-textureLod(shT,o.xz/2800.+.5,0.).r*.5;}`); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 gc;').replace('#include <map_fragment>', 'diffuseColor.rgb*=gc;').replace('#include <normal_fragment_begin>', 'vec3 normal=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);vec3 nonPerturbedNormal=normal;'); };
    this.lawn = new Lawn(this.scene, m, this.q.ao ? 104 : 76, this.q.ao ? .5 : .54, ground); }
  _grass() {
    const tr = this.track, rnd = mulberry(5), L = {}, n = this.q.grass; if (!n) return;
    const q1 = new THREE.PlaneGeometry(1, .5); q1.translate(0, .22, 0); const q2 = q1.clone().rotateY(Math.PI / 2); const geo = mergeGeometries([q1, q2]);
    const mk = (tex, cut, grow) => { const m = new THREE.ShaderMaterial({ fog: true, side: THREE.DoubleSide, uniforms: { ...THREE.UniformsLib.fog, m: { value: tex }, tint: this.lightTint, t: this.time },
      vertexShader: `uniform float t;varying vec2 u;varying float s;varying float f;
      #include <fog_pars_vertex>
      void main(){u=uv;vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);s=.75+.35*fract(w.x*.37+w.z*.71);w.x+=sin(t*1.7+w.x*.6+w.z*.4)*.06*uv.y;f=length(w.xyz-cameraPosition);vec4 mvPosition=viewMatrix*w;gl_Position=projectionMatrix*mvPosition;
      #include <fog_vertex>
      }`, fragmentShader: `uniform sampler2D m;uniform vec3 tint;varying vec2 u;varying float s;varying float f;
      #include <fog_pars_fragment>
      void main(){vec4 c=texture2D(m,u);float a=c.a*(1.+f*.012);if(a<.32||f>${grow.toFixed(1)})discard;gl_FragColor=vec4(c.rgb*tint*s*mix(.7,1.15,u.y),1.);
      #include <fog_fragment>
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` }); return m; };
    const list = [], sh = [];
    for (let i = 0; i < n; i++) { const q = Math.floor(rnd() * tr.n), s = rnd() < .5 ? -1 : 1, rail = (s > 0 ? tr.railR : tr.railL)[q]; const l = s * ((rail ? 8.5 : 8.1) + rnd() * rnd() * 17); const x = tr.x[q] - tr.tz[q] * l + (rnd() - .5) * 2, z = tr.z[q] + tr.tx[q] * l + (rnd() - .5) * 2; tr.locate(x, z, q, L); if (Math.abs(L.lat) < 7.9) continue; const y = tr.height(x, z, L); if (y < 3.5) continue; const k = .8 + rnd() * 1.1; (rnd() < .06 && Math.abs(L.lat) > 10 ? sh : list).push({ x, y: y - .04, z, r: rnd() * 6.3, s: [k * 1.7, k * (1 + rnd() * .7), k * 1.7] }); }
    this.grass = this._inst(geo, mk(this.T.tuft, .3, 130), list, false);
    const g2 = mergeGeometries([new THREE.PlaneGeometry(1, 1).translate(0, .48, 0), new THREE.PlaneGeometry(1, 1).translate(0, .48, 0).rotateY(1.57)]); this.grass.push(...this._inst(g2, mk(this.T.shrub, .3, 200), sh.map(o => ({ ...o, s: 1.5 })), false));
  }

  // sea floor as a picture, so the water knows how deep it is
  _depths() { const { fn, x, z, w, h, n } = this._floor(); const F = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) F[j * n + i] = (fn(x + (i + .5) / n * w, z + (j + .5) / n * h) + 30) / 60; const H = new Uint16Array(n * n); for (let i = 0; i < n * n; i++) H[i] = THREE.DataUtils.toHalfFloat(F[i]); const t = new THREE.DataTexture(H, n, n, THREE.RedFormat, THREE.HalfFloatType); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return { t, b: new THREE.Vector4(x, z, w, h) }; }
  _floor() { const tr = this.track, L = {}; return { fn: (x, z) => { tr.locate(x, z, -1, L); return tr.height(x, z, L); }, x: -1400, z: -1400, w: 2800, h: 2800, n: this.q.low ? 192 : 320 }; }
  // darkness under the trees, painted once
  _shade(all) { if (this.city) return; const n = 1024, c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, n, n); const k = n / 2800; for (const o of all) { const r = o.s * .55 * k, a = (o.x + 1400) * k, b = (o.z + 1400) * k, g = x.createRadialGradient(a, b, 0, a, b, r * 1.5); g.addColorStop(0, 'rgba(255,255,255,.62)'); g.addColorStop(.5, 'rgba(255,255,255,.32)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(a - r * 1.5, b - r * 1.5, r * 3, r * 3); } const t = new THREE.CanvasTexture(c); t.flipY = false; (this.shadeT ||= { value: null }).value = t; }
  _sea() {
    const nt = canvasTex(256, 256, (c, w) => { const im = c.createImageData(w, w), H = new Float32Array(w * w); const R = mulberry(4), waves = Array.from({ length: 34 }, () => { const a = R() * 6.28, f = 1 + Math.floor(R() * 13); return [Math.round(Math.cos(a) * f), Math.round(Math.sin(a) * f), R() * 6.28, 1 / (1 + f)]; });
      for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) { let h = 0; for (const [a, b, p, m] of waves) h += m * Math.sin((a * i + b * j) / w * 6.28318 + p); H[j * w + i] = h; }
      for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) { const dx = H[j * w + (i + 1) % w] - H[j * w + i], dy = H[((j + 1) % w) * w + i] - H[j * w + i]; const k = (j * w + i) * 4; im.data[k] = 128 - dx * 480; im.data[k + 1] = 128 - dy * 480; im.data[k + 2] = 230; im.data[k + 3] = 255; } c.putImageData(im, 0, 0); }, false);
    nt.wrapS = nt.wrapT = THREE.RepeatWrapping;
    const m = new THREE.MeshStandardMaterial({ color: 0x0b3350, roughness: .10, metalness: .0, normalMap: nt, transparent: true }); const dp = this._depths();
    m.onBeforeCompile = s => { s.uniforms.tt = this.time; s.uniforms.dpT = { value: dp.t }; s.uniforms.gravF = { value: this.T.gravel }; s.uniforms.dpB = { value: dp.b }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 sp;varying float sy;').replace('#include <begin_vertex>', '#include <begin_vertex>\nsp=(modelMatrix*vec4(position,1.)).xz;sy=modelMatrix[3].y;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 sp;varying float sy;uniform float tt;float wvS;uniform sampler2D dpT,gravF;uniform vec4 dpB;').replace('#include <map_fragment>', `vec2 du=(sp-dpB.xy)/dpB.zw;float inn=step(0.,du.x)*step(du.x,1.)*step(0.,du.y)*step(du.y,1.),dep=mix(30.,sy-(texture2D(dpT,clamp(du,0.,1.)).r*60.-30.),inn);dep=max(dep,0.);float lum=dot(diffuseColor.rgb,vec3(.3,.5,.2))*7.;
          float n1=texture2D(normalMap,sp*.045+tt*.013).x+texture2D(normalMap,sp.yx*.11-tt*.021).y-1.,n2=texture2D(normalMap,sp*.31+tt*.02).x*2.-1.;
          // light is swallowed on its way down: red first, then green
          vec3 wcol=(vec3(.30,.27,.19)*exp(-dep*vec3(1.35,.42,.36))+vec3(.006,.052,.078)*(1.-exp(-dep*vec3(.9,.34,.26))))*lum;
          // swell runs in along the depth lines, steepens and breaks
          float ph=dep*2.6+tt*.85+n1*3.2,wv=sin(ph),cr=smoothstep(.55,1.,wv)*smoothstep(3.6,.7,dep)*smoothstep(.05,.35,dep);wvS=cos(ph)*smoothstep(4.5,.6,dep)*.26;
          float lace=smoothstep(.10,.34,abs(texture2D(gravF,sp*.23+n1*.05).g-.42+n2*.10)),foam=cr*(.45+.55*lace)+smoothstep(.60,.10,dep+n1*.35+sin(tt*.85)*.09)*(.35+.65*lace)+smoothstep(2.6,.5,dep)*smoothstep(.2,.75,sin(ph-1.1))*lace*.42;foam=clamp(foam,0.,1.);wcol+=vec3(.02,.16,.13)*cr*lum;diffuseColor.rgb=mix(wcol,vec3(.74,.78,.79)*min(1.,lum*2.2),foam);diffuseColor.a=clamp(dep*2.2+foam*.8,0.,1.)*smoothstep(0.,.07,dep);float fo=foam;`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(mix(.15,.30,smoothstep(40.,900.,length(vViewPosition))),.85,fo);').replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectSpecular*=.80*(1.-fo);').replace('#include <normal_fragment_maps>', `float dd=length(vViewPosition);vec2 a=(texture2D(normalMap,sp*.035+tt*.012).xy+texture2D(normalMap,sp.yx*.011-tt*.006).xy+texture2D(normalMap,sp*.0023+tt*.001).xy-1.5)*1.25;a+=(texture2D(normalMap,sp*.13+tt*.03).xy+texture2D(normalMap,sp.yx*.29-tt*.045).yx-1.)*1.1*(1.-smoothstep(25.,220.,dd));a+=(texture2D(normalMap,sp*.83+tt*.07).xy-.5)*.7*(1.-smoothstep(6.,40.,dd));float am=mix(.40,.13,smoothstep(30.,600.,dd));vec2 gd=vec2(dFdx(dep),dFdy(dep));vec2 dx=vec2(dFdx(sp.x),dFdy(sp.x)),dz=vec2(dFdx(sp.y),dFdy(sp.y));vec2 gs=vec2(dot(gd,dx)/max(dot(dx,dx),1e-6),dot(gd,dz)/max(dot(dz,dz),1e-6));gs/=max(length(gs),1e-3);normal=normalize((viewMatrix*vec4(vec3(a.x*am,1.,a.y*am)-vec3(gs.x,0.,gs.y)*wvS*(1.-smoothstep(60.,220.,dd)),0.)).xyz);`); };
    this.sea = new THREE.Mesh(new THREE.CircleGeometry(9000, 48).rotateX(-Math.PI / 2), m); this.scene.add(this.sea);
  }

  _props() {
    const tr = this.track, std = (c, r = .7, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
    // corner chevrons + advance warning signs
    const chev = [canvasTex(128, 128, (c) => { c.fillStyle = '#c8102e'; c.fillRect(0, 0, 128, 128); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(24, 14); c.lineTo(62, 14); c.lineTo(108, 64); c.lineTo(62, 114); c.lineTo(24, 114); c.lineTo(70, 64); c.fill(); })];
    const right = [], left = []; let skip = 0;
    for (let i = 0; i < tr.n; i++) { if (skip-- > 0) continue; const k = tr.k[i]; if (Math.abs(k) > .0095) { const side = k > 0 ? -1 : 1, l = side * 9.6; (k > 0 ? right : left).push({ x: tr.x[i] - tr.tz[i] * l, z: tr.z[i] + tr.tx[i] * l, y: tr.y[i] - tr.bank[i] * side * 9 + 1.05, r: Math.atan2(-tr.tx[i], -tr.tz[i]) - side * .5 }); skip = 7; } }
    const board = new THREE.PlaneGeometry(.95, .95), bm = new THREE.MeshStandardMaterial({ map: chev[0], roughness: .5, side: THREE.DoubleSide }); const flip = board.clone(); { const u = flip.attributes.uv; for (let i = 0; i < 4; i++) u.setX(i, 1 - u.getX(i)); }
    this._inst(board, bm, right, true); this._inst(flip, bm, left, true); this._inst(new THREE.CylinderGeometry(.035, .035, 1.7, 6), std(0x8b9094, .5, .7), [...right, ...left].map(o => ({ ...o, y: o.y - .6 })), true);
    // start gantry
    const p = tr.at(START_S + 1), g = new THREE.Group(); g.position.set(p.x, p.y, p.z); g.rotation.y = -p.yaw; const steel = std(0x2b2f35, .45, .8);
    const truss = (len) => { const a = []; for (const [y, z] of [[0, 0], [.7, 0], [0, .7], [.7, .7]]) a.push(new THREE.BoxGeometry(len, .07, .07).translate(0, y, z)); const n = Math.round(len / .8); for (let i = 0; i < n; i++) { const x = -len / 2 + (i + .5) * .8; for (const z of [0, .7]) a.push(new THREE.BoxGeometry(1.05, .04, .04).rotateZ(i % 2 ? .72 : -.72).translate(x, .35, z)); for (const y of [0, .7]) a.push(new THREE.BoxGeometry(1.05, .04, .04).rotateY(i % 2 ? .72 : -.72).translate(x, y, .35)); } return mergeGeometries(a); };
    const beam = new THREE.Mesh(truss(19), steel); beam.rotation.y = Math.PI / 2; beam.position.set(-.35, 6.3, 0); beam.castShadow = true; g.add(beam);
    for (const s of [-1, 1]) { const c = new THREE.Mesh(truss(7), steel); c.rotation.z = Math.PI / 2; c.position.set(.35, 3.5, s * 9.3 - .35); c.castShadow = true; g.add(c); }
    const ban = canvasTex(2048, 256, (c, w, h) => { const gr = c.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#0c0f14'); gr.addColorStop(1, '#171c25'); c.fillStyle = gr; c.fillRect(0, 0, w, h); for (let i = 0; i < 2; i++) for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) { c.fillStyle = (a + b) % 2 ? '#fff' : '#0c0f14'; c.fillRect((i ? w - 258 : 0) + a * 43, b * 43, 43, 43); } c.fillStyle = '#ff5a1f'; c.fillRect(258, h - 16, w - 516, 16); c.fillStyle = '#fff'; c.font = 'italic 900 150px Rubik, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.direction = 'ltr'; c.fillText('START  /  FINISH', w / 2, h / 2 - 2); });
    const bmat = new THREE.MeshStandardMaterial({ map: ban, roughness: .75 }); for (const s of [-1, 1]) { const b = new THREE.Mesh(new THREE.PlaneGeometry(13, 1.62), bmat); b.position.set(s * .45, 6.65, 0); b.rotation.y = s * Math.PI / 2; g.add(b); } this.scene.add(g); this.gantry = g;
    this.lights = []; for (let i = 0; i < 5; i++) { const l = new THREE.Mesh(new THREE.SphereGeometry(.17, 14, 10), new THREE.MeshBasicMaterial({ color: 0x1a0505 })); l.position.set(-.55, 5.4, (i - 2) * .75); g.add(l); this.lights.push(l); } const lb = new THREE.Mesh(new THREE.BoxGeometry(.18, .55, 4), std(0x0a0b0d, .6)); lb.position.set(-.42, 5.4, 0); g.add(lb);
    // concrete barriers along the start straight + tyre marks of civilisation: utility poles with wires
    const prof = new THREE.Shape([[-.3, 0], [.3, 0], [.3, .08], [.14, .33], [.1, .82], [-.1, .82], [-.14, .33], [-.3, .08]].map(a => new THREE.Vector2(...a))); const jb = new THREE.ExtrudeGeometry(prof, { depth: 3.92, bevelEnabled: true, bevelSize: .015, bevelThickness: .02, bevelSegments: 1 }).translate(0, 0, -1.96); const bar = [];
    for (let s = START_S - 120; s < START_S + 90; s += 4) for (const side of [-1, 1]) { const a = tr.at(s, side * 8.1); if ((side > 0 ? tr.railR : tr.railL)[a.i]) continue; bar.push({ x: a.x, y: a.y - .06, z: a.z, r: Math.atan2(a.tx, a.tz), c: new THREE.Color().setHSL(.1, .04, .5 + .12 * Math.sin(s * 7.3 + side)) }); }
    this._inst(jb, this._concrete(), bar, true); this.barS = [START_S - 122, START_S + 90];
    const poles = [], rnd = mulberry(8); let prev = null; const wire = [];
    for (let s = 700; s < tr.length - 900; s += 46) { const a = tr.at(s, -13.5), y = tr.height(a.x, a.z); const up = tr.k[a.i] > .004; poles.push({ x: a.x, y: y + 4, z: a.z, r: -a.yaw, rz: (rnd() - .5) * .04 }); const cur = [-.9, 0, .9].map(o => new THREE.Vector3(a.x - a.tz * o, y + 8.1, a.z + a.tx * o)); if (prev) for (let w = 0; w < 3; w++) for (let q = 0; q < 6; q++) for (const f of [q / 6, (q + 1) / 6]) { const v = prev[w].clone().lerp(cur[w], f); v.y -= 1.1 * 4 * f * (1 - f); wire.push(v.x, v.y, v.z); } prev = cur; }
    this._inst(mergeGeometries([new THREE.CylinderGeometry(.11, .15, 8.6, 8), new THREE.BoxGeometry(.11, .13, 2.2).translate(0, 3.9, 0)]), std(0x4a3a2c, .95), poles, true); for (const o of poles) { const key = Math.floor(o.x / 12) * 4096 + Math.floor(o.z / 12); (this.treeGrid.get(key) || this.treeGrid.set(key, []).get(key)).push([o.x, o.z, .2]); }
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3)); this.scene.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x15171a })));
  }

  // Boulders by the road where the old ones stood (same places, same size to bump into), crags breaking out of the cliffs, stones on the shoulder, rocks on the shore, ferns and flowers
  async addNature(load) {
    const N = await loadNature(load, (f, a, r) => this.tex(f, a, r)), tr = this.track, rnd = mulberry(21), L = {}, L2 = {}, list = [], low = this.q.low; let t = 0; const H = (x, z) => { tr.locate(x, z, -1, L2); return tr.height(x, z, L2); }, off = (x, z) => { tr.locate(x, z, -1, L); return L.i < 0 ? 200 : Math.hypot(x - tr.x[L.i], z - tr.z[L.i]); };
    while (list.length < (low ? 260 : 620) && t++ < 9000) { const i = Math.floor(rnd() * tr.n), s = rnd() < .5 ? -1 : 1, l = s * (12.5 + rnd() * rnd() * 70), x = tr.x[i] - tr.tz[i] * l, z = tr.z[i] + tr.tx[i] * l; tr.locate(x, z, -1, L); if (Math.hypot(x - tr.x[L.i], z - tr.z[L.i]) < 11.5) continue; const y = tr.height(x, z, L); if (y < 1) continue; const sc = .5 + rnd() * rnd() * 2.6, r = rnd() * 6.3, rx = (rnd() - .5) * .4; list.push({ x, y: y - .22 * sc, z, r, rx, s: .78 * sc, k: [0, 1, 3, 4, 5, 6, 7, 8][Math.floor((r * 97) % 8)], sh: .8 + (r * 31 % 1) * .4 }); if (Math.abs(L.lat) < 60) { const key = Math.floor(x / 12) * 4096 + Math.floor(z / 12); (this.treeGrid.get(key) || this.treeGrid.set(key, []).get(key)).push([x, z, .55 * sc]); } }
    const R = mulberry(4242), put = o => list.push(o); let n = 0;
    for (let q = 0; q < 26000 && n < (low ? 240 : 760); q++) { const i = Math.floor(R() * tr.n), l = (R() < .5 ? -1 : 1) * (15 + R() ** 1.6 * 120), x = tr.x[i] - tr.tz[i] * l, z = tr.z[i] + tr.tx[i] * l, d = off(x, z), sx = (H(x + 3, z) - H(x - 3, z)) / 6, sz = (H(x, z + 3) - H(x, z - 3)) / 6, g = Math.hypot(sx, sz); if (g < .7 || g > 1.7) continue; const sc = 2 + R() * R() * 6; if (d < 12.5 + sc * 1.15) continue; const y = H(x, z); if (y < 2) continue; const nx = -sx / g, nz = -sz / g; if (H(x - nx * sc * 1.4, z - nz * sc * 1.4) < y + sc * .95) continue; const a = Math.atan2(nx, nz); n++; put({ x: x - nx * sc * .42, y: y - sc * (.40 + .2 * R()), z: z - nz * sc * .42, r: a + (R() - .5) * .9, rx: Math.min(.75, Math.atan(g) * .55) + (R() - .5) * .3, rz: (R() - .5) * .5, s: sc, sy: 1 + R() * .5, k: [2, 2, 2, 2, 2, 1][Math.floor(R() * 6)], sh: .78 + R() * .28 }); }
    for (let q = 0; q < (low ? 1200 : 5200); q++) { const i = Math.floor(R() * tr.n), l = (R() < .5 ? -1 : 1) * (7.6 + R() * R() * 9); if (R() > .25 + Math.abs(Math.sin(i * .013)) * .75) continue; const x = tr.x[i] - tr.tz[i] * l, z = tr.z[i] + tr.tx[i] * l, d = off(x, z); if (d < 7.4) continue; const sc = .035 + R() ** 3 * .16, y = d < 9 ? tr.y[L.i] - tr.bank[L.i] * L.lat - .02 * Math.max(0, Math.abs(L.lat) - ROAD_HALF) : H(x, z); if (y < 1) continue; put({ x, y: y - sc * .2, z, r: R() * 6.3, rx: R() * .7, s: sc, k: Math.floor(R() * 9), sh: .85 + R() * .5 }); }
    n = 0; for (let q = 0; q < 60000 && n < (low ? 120 : 460); q++) { const x = (R() * 2 - 1) * (WORLD / 2 - 80), z = (R() * 2 - 1) * (WORLD / 2 - 80), y = H(x, z); if (y < -.7 || y > 1.9 || off(x, z) < 16 || fbm(x / 60, z / 60, 2) < .5) continue; n++; const sc = .5 + R() * R() * 3.2; put({ x, y: y - sc * .28, z, r: R() * 6.3, rx: (R() - .5) * .5, s: sc, k: [0, 1, 3, 4, 5, 6, 7, 8][Math.floor(R() * 8)], sh: .55 + R() * .3 }); }
    if (!low) for (let q = 0; q < 2600; q++) { const i = Math.floor(R() * tr.n), l0 = (R() < .5 ? -1 : 1) * (9.5 + R() ** 1.5 * 38), x0 = tr.x[i] - tr.tz[i] * l0, z0 = tr.z[i] + tr.tx[i] * l0, f = fbm(x0 / 150 + 50, z0 / 150 + 11, 3), fern = f > .5; if (!fern && R() < .35) continue; const c = 2 + Math.floor(R() * 4); for (let j = 0; j < c; j++) { const x = x0 + (R() - .5) * 2.6, z = z0 + (R() - .5) * 2.6; if (off(x, z) < 9) continue; const y = H(x, z); if (y < 4.4 || Math.abs(H(x + 1, z) - y) + Math.abs(H(x, z + 1) - y) > 1) continue; put({ x, y: y - .02, z, r: R() * 6.3, rx: (R() - .5) * .3, s: fern ? .9 + R() * .9 : .8 + R() * .7, k: fern ? 9 + Math.floor(R() * 4) : 13 + Math.floor(R() * 3), sh: .8 + R() * .5 }); } }
    // broken rock along the waterline and under the cliffs, aloes on the dry slopes
    { if (!low) for (let q = 0, n = 0; q < 60000 && n < 110; q++) { const x = (R() * 2 - 1) * (WORLD / 2 - 90), z = (R() * 2 - 1) * (WORLD / 2 - 90), y = H(x, z); if (y < -.5 || y > 1.1 || off(x, z) < 20) continue; const sx = (H(x + 4, z) - H(x - 4, z)) / 8, sz = (H(x, z + 4) - H(x, z - 4)) / 8, g = Math.hypot(sx, sz); if (g < .06 || g > .8) continue; n++; put({ x, y: y - .45, z, r: Math.atan2(-sx / g, -sz / g) + (R() - .5) * 1.2, rx: Math.atan(g) * .8, s: .6 + R() * .8, k: KIT.rubble, sh: .55 + R() * .25 }); }
      if (!low) for (let q = 0, n = 0; q < 14000 && n < 150; q++) { const i = Math.floor(R() * tr.n), l = (R() < .5 ? -1 : 1) * (15 + R() * 60), x = tr.x[i] - tr.tz[i] * l, z = tr.z[i] + tr.tx[i] * l, sx = (H(x + 3, z) - H(x - 3, z)) / 6, sz = (H(x, z + 3) - H(x, z - 3)) / 6, g = Math.hypot(sx, sz); if (g < .22 || g > .75 || off(x, z) < 15) continue; const nx = -sx / g, nz = -sz / g; if (H(x - nx * 9, z - nz * 9) < H(x, z) + 7) continue; n++; put({ x, y: H(x, z) - .35, z, r: Math.atan2(nx, nz) + (R() - .5), rx: Math.atan(g) * .8, s: .55 + R() * .6, k: KIT.rubble, sh: .8 + R() * .3 }); }
      if (!low) for (let q = 0, n = 0; q < 30000 && n < 420; q++) { const i = Math.floor(R() * tr.n), l = (R() < .5 ? -1 : 1) * (10.5 + R() * 40), x0 = tr.x[i] - tr.tz[i] * l, z0 = tr.z[i] + tr.tx[i] * l; if (H(x0, z0) > 26 || fbm(x0 / 150 + 50, z0 / 150 + 11, 3) > .46) continue; for (let j = 0; j < 1 + Math.floor(R() * 4); j++) { const x = x0 + (R() - .5) * 7, z = z0 + (R() - .5) * 7, y = H(x, z); if (off(x, z) < 10 || y < 2.4) continue; n++; put({ x, y: y - .05, z, r: R() * 6.3, rx: (R() - .5) * .2, s: .6 + R() * R() * 1.7, k: KIT.aloe, sh: .85 + R() * .35 }); } } }
    this.scatter = new Scatter(this.scene, N, list, { top: [.13, .17, .06], topK: .5, wind: this.time, low }); this.natureTex = N;
  }

  setLights(n, go) { this.lights.forEach((l, i) => l.material.color.set(go ? 0x2bff66 : i < n ? 0xff2010 : 0x1a0505)); }
  obstacle(x, z, r) { const cx = Math.floor(x / 12), cz = Math.floor(z / 12); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const g = this.treeGrid.get((cx + a) * 4096 + cz + b); if (g) for (const o of g) { const dx = x - o[0], dz = z - o[1], d = Math.hypot(dx, dz); if (d < o[2] + r) return { nx: dx / (d || 1), nz: dz / (d || 1), pen: o[2] + r - d }; } } return null; }

  // the phone cannot keep up: 1 no grass blades, 2 fewer full trees, 3 sun shadows every other frame
lite(n) { this.ln = n; if (this.lawn) this.lawn.mesh.visible = n < 1; if (this.scatter) { this.scatter.k = n > 1 ? .5 : n ? .75 : 1; this.scatter.last.x = 1e9; } const hi = this.q.ao; if (this.crowd) { this.crowd.R = n > 1 ? 30 : n ? 46 : hi ? 72 : 48; this.crowd.cap = n > 1 ? 3 : n ? 6 : hi ? 9 : 6; } if (this.near3) { this.near3.R = n > 1 ? 30 : hi ? 62 : 44; this.near3.cap = n > 1 ? 10 : hi ? 30 : 16; this.near3.last.x = 1e9; } if (n < 3) this.r.shadowMap.autoUpdate = true; }
  update(focus, dt, cam) {
    if (this.sun.castShadow && !this.sun.shadow.map) this._shadowMap(); // here and no earlier: the mirror picture is taken before any shadow is drawn
    if (this.ln > 2) { this.r.shadowMap.autoUpdate = false; if (this.fr = !this.fr) this.r.shadowMap.needsUpdate = true; }
    if (cam && !(this.ln > 0)) this.lawn?.update(cam);
    if (cam) { this.near3?.update(cam); this.scatter?.update(cam); if (this.cullL) for (const o of this.cullL) o.im.visible = o.c.distanceToSquared(cam.position) < o.r * o.r; }
    this.time.value += dt; const s = this.sun, e = this.shE || 28, texel = 2 * e / (this.q.shadow || 1024);
    // snap the shadow frustum to texels so shadows do not shimmer
    const d = this.sunDir, r = new THREE.Vector3(-d.z, 0, d.x).normalize(), u = new THREE.Vector3().crossVectors(d, r); const a = Math.round(focus.dot(r) / texel) * texel, b = Math.round(focus.dot(u) / texel) * texel, c = focus.dot(d);
    s.target.position.set(0, 0, 0).addScaledVector(r, a).addScaledVector(u, b).addScaledVector(d, c); s.position.copy(s.target.position).addScaledVector(d, 150);
  }
}
