// Draws the open city laid out by city.js: ground shader, pavements, facades, ramps, street furniture.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { World } from './world.js';
import { BX, BZ, NX, NZ, HALF, SIDE, X0, Z0, X1, Z1, RING, NS, EW, ringD } from './city.js';
import { mulberry, clamp, lerp, smooth } from './track.js';
const f = v => Number(v).toFixed(3), LM = { x: -760, z: -580, w: 1520, h: 1160 };
// street layout in GLSL, the twin of City.locate
const GRID = `
  vec2 street(vec2 p,out vec2 d){vec2 o=vec2(${f(X0)},${f(Z0)}),b=vec2(${f(BX)},${f(BZ)});vec2 id=floor((p-o)/b+.5);d=p-(o+id*b);return id;}
  float ringD(vec2 p){vec2 q=abs(p)-vec2(${f(RING.x - RING.r)},${f(RING.z - RING.r)});return length(max(q,0.))+min(max(q.x,q.y),0.)-${f(RING.r)};}
  float band(float x,float a,float b){float w=fwidth(x)*.75+.004;return smoothstep(a-w,a+w,x)*(1.-smoothstep(b-w,b+w,x));}`;
const LAMP = `uniform sampler2D lampT;uniform float night;vec3 lampAt(vec3 p){return texture2D(lampT,(p.xz-vec2(${f(LM.x)},${f(LM.z)}))/vec2(${f(LM.w)},${f(LM.h)})).r*vec3(1.,.72,.42)*night;}`;

export class CityWorld extends World {
  async build(time, models) {
    this.city = this.track; this.models = models; const names = ['brick', 'stucco', 'glass', 'ribbon', 'modern', 'stone', 'shops']; const T = this.T = {};
    const load = async (k, file, srgb, rep) => { T[k] = await this.tex(file, srgb, rep); };
    await Promise.all([load('asph', 'asph_d.webp', 1), load('asphN', 'asph_n.webp'), load('pave', 'pave_d.webp', 1), load('paveN', 'pave_n.webp'), load('grass', 'grass_d.jpg', 1), load('grassN', 'grass_n.jpg'), load('gravel', 'gravel_d.jpg', 1), load('trees', 'trees.webp', 1, false), ...names.flatMap(n => [load(n, `fac_${n}.webp`, 1), load(n + 'N', `fac_${n}_n.webp`)])]);
    const step = async fn => { fn.call(this); this.onProgress?.(); await new Promise(r => setTimeout(r)); };
    this._sun(); this.scene.fog = new THREE.FogExp2(0xffffff, .0004); this._lampMap();
    await step(this._ground); await step(this._slabs); await step(this._buildings); await step(this._ramps); await step(this._furniture); await step(this._greens); await step(this._sea); this.sea.position.y = -1.6; this.sea.rotation.y = 0;
    await this.setTime(time);
  }
  get envTint() { return [1.16, 1, .84]; }
  setLights() { }
  onTime(t) { this.scene.environmentIntensity = t.env * (t.night ? 1 : t.el < 20 ? .85 : 1.45); this.lampHead.emissiveIntensity = t.night ? 9 : 0; this.lightTint.value.multiplyScalar(t.night ? 1.6 : 1); }
  // street light falling on the ground, drawn once into a small map (also read by the bikes)
  _lampMap() {
    const c = document.createElement('canvas'); c.width = 1520; c.height = 1160; const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.globalCompositeOperation = 'lighter';
    for (const l of this.city.lamps) { const a = l.x - LM.x + Math.cos(l.yaw) * 2, b = l.z - LM.z + Math.sin(l.yaw) * 2, g = x.createRadialGradient(a, b, 0, a, b, 17); g.addColorStop(0, 'rgb(190,190,190)'); g.addColorStop(.25, 'rgb(120,120,120)'); g.addColorStop(.6, 'rgb(34,34,34)'); g.addColorStop(1, '#000'); x.fillStyle = g; x.fillRect(a - 17, b - 17, 34, 34); }
    for (const b of this.city.buildings) if (b.shop) { x.fillStyle = 'rgba(70,70,70,1)'; x.filter = 'blur(3px)'; x.fillRect(b.x0 - LM.x - 1.5, b.z0 - LM.z - 1.5, b.x1 - b.x0 + 3, b.z1 - b.z0 + 3); x.filter = 'none'; }
    this.lampPix = x.getImageData(0, 0, c.width, c.height).data; const t = new THREE.CanvasTexture(c); t.flipY = false; t.generateMipmaps = true; this.lampTex = { value: t }; this.lampW = c.width;
  }
  lampAt(x, z) { const a = Math.round(x - LM.x), b = Math.round(z - LM.z); return this.night.value && a >= 0 && b >= 0 && a < LM.w && b < LM.h ? this.lampPix[(b * this.lampW + a) * 4] / 255 : 0; }
  // a standard material that knows its world position and the street lamps
  _mat(o, vars, color, normal, rough, emis, key) {
    const m = new THREE.MeshStandardMaterial(o); m.onBeforeCompile = s => {
      s.uniforms.lampT = this.lampTex; s.uniforms.night = this.night; Object.assign(s.uniforms, vars.uniforms || {});
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 wP;varying vec3 wN;${vars.vs || ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n#ifdef USE_INSTANCING\nwP=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;wN=mat3(modelMatrix)*mat3(instanceMatrix)*normal;\n#else\nwP=(modelMatrix*vec4(position,1.)).xyz;wN=mat3(modelMatrix)*normal;\n#endif\n${vars.vm || ''}`);
      let fs = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 wP;varying vec3 wN;${LAMP}${vars.fs || ''}`);
      if (color) fs = fs.replace('#include <map_fragment>', color); if (normal) fs = fs.replace('#include <normal_fragment_maps>', normal); if (rough) fs = fs.replace('#include <roughnessmap_fragment>', rough);
      fs = fs.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*lampAt(wP)*${vars.lamp || '1.5'};${emis || ''}`); s.fragmentShader = fs; }; m.customProgramCacheKey = () => 'city' + key; return m;
  }

  _ground() {
    const C = this.city, d = this.q.low ? 12 : 8, ext = 330, ax = -RING.x - ext, az = -RING.z - ext, w = 2 * (RING.x + ext), h = 2 * (RING.z + ext), cx = 10, cz = 8;
    const crossw = `
      vec2 dd;vec2 id=street(wP.xz,dd);vec2 ad=abs(dd);float rd=ringD(wP.xz);vec2 p=wP.xz;
      bool inX=p.x>${f(X0 - HALF)}&&p.x<${f(X1 + HALF)},inZ=p.y>${f(Z0 - HALF)}&&p.y<${f(Z1 + HALF)};
      bool nsx=${NS.map(i => `id.x==${i}.`).join('||')},ewx=${EW.map(i => `id.y==${i}.`).join('||')};
      bool vs=id.x>=0.&&id.x<=${NX}.&&(inZ||(nsx&&rd<0.)),hs=id.y>=0.&&id.y<=${NZ}.&&(inX||(ewx&&rd<0.));
      float A=vs?ad.x:1e3,B=hs?ad.y:1e3,R=abs(rd);float edge=min(min(A,B)-${f(HALF)},R-${f(RING.half)});
      vec3 a1=texture2D(map,p*.21).rgb,a2=texture2D(map,p.yx*.053).rgb;vec3 as=(a1*.7+a2*.42)*vec3(.62,.63,.66);
      float blot=texture2D(gravT,p*.011).g;as*=.74+blot*.75;float cr=smoothstep(.0,.022,abs(texture2D(gravT,p*.017).r-.37));as*=mix(.72,1.,cr);
      float wn=texture2D(gravT,p*.6).g;float pk=smoothstep(.10,.30,wn+.12)*.86;float white=0.,yel=0.;
      bool junc=A<9.&&B<9.;
      if(R<9.2){float l=rd;yel=max(band(abs(l),.10,.24),0.);float al=abs(p.x)-${f(RING.x - RING.r)}>abs(p.y)-${f(RING.z - RING.r)}?p.y:p.x;white=max(band(abs(abs(l)-4.4),0.,.07)*step(.6,fract(al/9.)),band(abs(l),8.35,8.52));wear2=exp(-pow((abs(abs(l)-6.)-.85)/.4,2.));}
      else if(!junc){bool v=A<8.;float l=v?dd.x:dd.y,al=v?dd.y:dd.x;float toJ=v?B:A;float near=toJ<1e2?toJ-8.:50.;
        if(min(A,B)<8.){if(near>4.6){yel=band(abs(l),.09,.22);white=band(abs(abs(l)-3.9),0.,.06)*step(.62,fract(al/7.5));white=max(white,band(abs(l),7.35,7.47)*.8);}
        if(toJ<1e2){white=max(white,band(near,1.2,3.6)*step(abs(l),7.1)*step(.5,fract(l/1.05)));float side=v?-sign(dd.x)*sign(dd.y):sign(dd.x)*sign(dd.y);white=max(white,band(near,4.3,4.65)*step(.3,abs(l))*step(abs(l),7.3)*step(side,0.));}
        wear2=exp(-pow((abs(abs(l)-5.4)-.8)/.38,2.))+exp(-pow((abs(abs(l)-1.95)-.8)/.38,2.));}}
      as*=1.-wear2*.13;vec2 mh=vec2(fract(p.x/60.+.31)*60.-30.,fract(p.y/50.+.17)*50.-25.);float mr=length(mh);if(min(A,B)<7.)as=mix(as,vec3(.05)+.05*step(.5,fract(mh.x*5.))*step(mr,.3),(1.-smoothstep(.33,.36,mr))*.9);
      as=mix(as,vec3(.72,.72,.69),clamp(white,0.,1.)*pk);as=mix(as,vec3(.72,.46,.05),clamp(yel,0.,1.)*pk);pnt=max(white,yel);
      vec3 g=mix(texture2D(grassT,p*.22).rgb,texture2D(grassT,p.yx*.037).rgb,.45);vec3 big=texture2D(grassT,p*.0061).rgb;g*=.55+big*1.5;
      float slope=normalize(wN).y;vec3 dirt=texture2D(gravT,p*.3).rgb;g=mix(g,dirt*vec3(.9,.82,.7),smoothstep(.93,.82,slope));
      float beach=smoothstep(${f(RING.z + 14)},${f(RING.z + 26)},p.y+(big.g-.3)*14.)*smoothstep(.6,-.7,wP.y);beach=max(beach,smoothstep(-.3,-1.1,wP.y));g=mix(g,dirt*vec3(1.85,1.65,1.32),beach);
      float sh=1.-smoothstep(.25,2.2,edge+(wn-.4)*1.6);g=mix(g,dirt*.95,sh*.85);asp=1.-smoothstep(-.02,.16,edge+(wn-.4)*.12);if(inX&&inZ)asp=1.;
      diffuseColor.rgb*=mix(g,as,asp);`;
    const mat = this.groundMat = this._mat({ map: this.T.asph, normalMap: this.T.asphN, roughness: .9 }, { uniforms: { grassT: { value: this.T.grass }, grassNT: { value: this.T.grassN }, gravT: { value: this.T.gravel } }, fs: `uniform sampler2D grassT,grassNT,gravT;float asp,pnt,wear2;${GRID}`, lamp: '5.2' }, 'wear2=0.;' + crossw,
      `vec3 mn=mix(texture2D(grassNT,wP.xz*.22).xyz,texture2D(normalMap,wP.xz*.21).xyz,asp)*2.-1.;normal=normalize(normalize(vNormal)+(viewMatrix*vec4(mn.x,0.,-mn.y,0.)).xyz*mix(.9,.6,asp)*(1.-clamp(pnt,0.,1.)*.6));`, 'float roughnessFactor=mix(.98,.78-wear2*.10-pnt*.12,asp);', '', 'ground');
    // lattice shared by all chunks; the flat middle is a single sheet
    const L = {}; const H = (x, z) => C.base(x, z);
    for (let j = 0; j < cz; j++) for (let i = 0; i < cx; i++) {
      const x0 = ax + w * i / cx, x1 = ax + w * (i + 1) / cx, z0 = az + h * j / cz, z1 = az + h * (j + 1) / cz; const n = Math.ceil((x1 - x0) / d), m = Math.ceil((z1 - z0) / d), P = [], N = [], U = [], I = []; let top = -9;
      for (let b = 0; b <= m; b++) for (let a = 0; a <= n; a++) { const x = lerp(x0, x1, a / n), z = lerp(z0, z1, b / m), y = H(x, z); top = Math.max(top, y); const e = 1.5; P.push(x, y - (ringD(x, z) > 9.5 && ringD(x, z) < 14 ? .03 : 0), z); const v = new THREE.Vector3(H(x - e, z) - H(x + e, z), 2 * e, H(x, z - e) - H(x, z + e)).normalize(); N.push(v.x, v.y, v.z); U.push(0, 0); }
      if (top < -4) continue; for (let b = 0; b < m; b++) for (let a = 0; a < n; a++) { const k = b * (n + 1) + a; I.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); const me = new THREE.Mesh(g, mat); me.receiveShadow = true; me.matrixAutoUpdate = false; this.scene.add(me);
    }
  }

  _slabs() { // raised blocks: kerb, pavement and whatever the yard is made of
    const P = [], N = [], U = [], I = [], K = []; const y = .13, kind = { P: 1, L: 2, J: 3, G: 4, V: 4 };
    for (const b of this.city.blocks) { const k = kind[b.type] || 0, a = [[b.x0, b.z0], [b.x1, b.z0], [b.x1, b.z1], [b.x0, b.z1]]; const s = P.length / 3; for (const [x, z] of a) { P.push(x, y, z); N.push(0, 1, 0); U.push(0, 0); K.push(k); } I.push(s, s + 3, s + 1, s + 1, s + 3, s + 2);
      a.forEach(([x, z], i) => { const [x2, z2] = a[(i + 1) % 4], o = P.length / 3, nx = [0, 1, 0, -1][i], nz = [-1, 0, 1, 0][i]; for (const [u, v, h] of [[x, z, 0], [x2, z2, 0], [x2, z2, y], [x, z, y]]) { P.push(u, h - (h ? 0 : .05), v); N.push(nx, .35, nz); U.push(0, 0); K.push(k); } I.push(o, o + 2, o + 1, o, o + 3, o + 2); }); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('kind', new THREE.Float32BufferAttribute(K, 1)); g.setIndex(I);
    const mat = this._mat({ map: this.T.pave, normalMap: this.T.paveN, roughness: .9, side: THREE.DoubleSide }, { uniforms: { grassT: { value: this.T.grass }, asphT: { value: this.T.asph }, gravT: { value: this.T.gravel } }, vs: 'attribute float kind;varying float kd;', vm: 'kd=kind;', fs: `varying float kd;uniform sampler2D grassT,asphT,gravT;float gr;${GRID}`, lamp: '3.0' }, `
      vec2 q=(wP.xz-vec2(${f(X0)},${f(Z0)}))/vec2(${f(BX)},${f(BZ)});vec2 c=(fract(q)-.5)*vec2(${f(BX)},${f(BZ)});vec2 hf=vec2(${f(BX / 2 - HALF)},${f(BZ / 2 - HALF)});vec2 e2=hf-abs(c);float e=min(e2.x,e2.y);vec2 p=wP.xz;
      vec3 pv=texture2D(map,p*.25).rgb*.8+texture2D(map,p.yx*.061).rgb*.3;pv*=vec3(.80,.78,.75);float st=texture2D(gravT,p*.023).g;pv*=.72+st*.8;
      vec3 col=pv;gr=0.;float y4=smoothstep(3.95,4.05,e);
      if(kd>.5&&kd<1.5){float path=min(abs(c.x),abs(c.y));float ro=length(c)-9.;float pa=max(1.-smoothstep(1.9,2.1,path),(1.-smoothstep(0.,.2,ro)));vec3 g=mix(texture2D(grassT,p*.22).rgb,texture2D(grassT,p.yx*.037).rgb,.45)*(.7+texture2D(grassT,p*.0061).rgb*1.3);gr=y4*(1.-pa);col=mix(col,mix(g,texture2D(gravT,p*.35).rgb*vec3(1.25,1.12,.92),pa),y4);}
      else if(kd>1.5&&kd<3.5){vec3 a=texture2D(asphT,p*.21).rgb*.62+texture2D(asphT,p.yx*.053).rgb*.3;a*=.75+st*.6;
        if(kd<2.5){float r=abs(abs(c.y)-29.);float ln=band(fract((c.x+38.)/3.1),0.,.045)*step(r,2.7)*step(abs(c.x),38.)*step(1.,abs(c.y));a=mix(a,vec3(.72),ln*.85);}
        else{a=mix(a,vec3(.29,.285,.27)*(.7+st*.7),.75);vec2 j=abs(fract(c/6.)-.5);a*=1.-.35*smoothstep(.494,.498,max(j.x,j.y));float hz=band(e,4.05,4.55);a=mix(a,mix(vec3(.62,.36,.02),vec3(.03),step(.5,fract((c.x+c.y)*.9))),hz*.9);}
        col=mix(col,a,y4);}
      else if(kd>3.5){vec2 t=fract(p*.5);float j=max(step(.985,t.x),step(.985,t.y));vec2 ti=floor(p*.5);vec3 w=vec3(.34,.315,.28)*(.82+.28*fract(sin(dot(ti,vec2(12.9,78.2)))*437.5))*(.75+st*.6);col=mix(col,w*(1.-j*.4),y4);}
      vec3 kb=vec3(.46,.455,.44)*(.7+st*.7)*(1.-.4*step(.985,fract((p.x+p.y))));float kbm=1.-smoothstep(.26,.29,e);col=mix(col,kb,kbm);col*=mix(.72,1.,smoothstep(-.02,.13,wP.y));
      if(abs(normalize(wN).y)<.6)col=kb*.8;diffuseColor.rgb*=col;`,
      `vec3 mn=texture2D(normalMap,wP.xz*.25).xyz*2.-1.;normal=normalize(normalize(vNormal)*(gl_FrontFacing?1.:-1.)+(viewMatrix*vec4(mn.x,0.,-mn.y,0.)).xyz*mix(.7,.25,gr));`, 'float roughnessFactor=mix(.86,.98,gr);', '', 'slab');
    mat.side = THREE.FrontSide; const me = new THREE.Mesh(g, mat); me.receiveShadow = true; me.frustumCulled = false; this.scene.add(me);
  }

  _buildings() {
    const R = mulberry(77), by = {}, plain = { P: [], N: [], C: [], I: [] }; const bucket = k => by[k] ||= { P: [], N: [], U: [], S: [], I: [] };
    const wall = (o, ax, az, bx, bz, y0, y1, u0, u1, v0, v1, sd) => { const s = o.P.length / 3, l = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / l, nz = (bx - ax) / l; for (const [x, z, y, u, v] of [[ax, az, y0, u0, v0], [bx, bz, y0, u1, v0], [bx, bz, y1, u1, v1], [ax, az, y1, u0, v1]]) { o.P.push(x, y, z); o.N.push(nx, 0, nz); o.U.push(u, v); o.S.push(sd[0], sd[1]); } o.I.push(s, s + 1, s + 2, s, s + 2, s + 3); };
    const box = (x0, y0, z0, x1, y1, z1, c) => { const q = [[[x0, z1], [x1, z1], 0, 1], [[x1, z1], [x1, z0], 1, 0], [[x1, z0], [x0, z0], 0, -1], [[x0, z0], [x0, z1], -1, 0]]; for (const [a, b, nx, nz] of q) { const s = plain.P.length / 3; for (const [p, y] of [[a, y0], [b, y0], [b, y1], [a, y1]]) { plain.P.push(p[0], y, p[1]); plain.N.push(nx, 0, nz); plain.C.push(...c); } plain.I.push(s, s + 1, s + 2, s, s + 2, s + 3); } const s = plain.P.length / 3; for (const [x, z] of [[x0, z1], [x1, z1], [x1, z0], [x0, z0]]) { plain.P.push(x, y1, z); plain.N.push(0, 1, 0); plain.C.push(...c); } plain.I.push(s, s + 1, s + 2, s, s + 2, s + 3); if (y0 > .5) { const t = plain.P.length / 3; for (const [x, z] of [[x0, z1], [x1, z1], [x1, z0], [x0, z0]]) { plain.P.push(x, y0, z); plain.N.push(0, -1, 0); plain.C.push(...c.map(v => v * .6)); } plain.I.push(t, t + 2, t + 1, t, t + 3, t + 2); } };
    const tone = { brick: [.52, .47, .41], stucco: [.66, .60, .50], glass: [.10, .12, .14], ribbon: [.46, .45, .43], modern: [.70, .69, .66], stone: [.55, .50, .42] }; const G = .13;
    for (const b of this.city.buildings) {
      const o = bucket(b.fac), sd = [b.seed, .82 + R() * .3], yb = G + (b.shop ? 4.5 : 0), H = G + b.h, cs = [[b.x0, b.z1, b.x1, b.z1], [b.x1, b.z1, b.x1, b.z0], [b.x1, b.z0, b.x0, b.z0], [b.x0, b.z0, b.x0, b.z1]]; const t = tone[b.fac].map(v => v * sd[1]);
      cs.forEach(([ax, az, bx, bz], k) => { const l = Math.hypot(bx - ax, bz - az), bays = Math.max(1, Math.round(l / 3)) / 4, fl = Math.round((H - yb) / 3.4) / 3; wall(o, ax, az, bx, bz, yb, H, 0, bays, 0, fl, sd);
        if (b.shop) { const n = Math.max(1, Math.round(l / 6)); for (let i = 0; i < n; i++) { const c = Math.floor(R() * 4), r = Math.floor(R() * 2), e = .002; wall(bucket('shops'), lerp(ax, bx, i / n), lerp(az, bz, i / n), lerp(ax, bx, (i + 1) / n), lerp(az, bz, (i + 1) / n), G, yb, c / 4 + e, (c + 1) / 4 - e, r / 2 + e, (r + 1) / 2 - e, sd); } } });
      const e = b.fac === 'glass' ? .06 : .28; if (b.shop) box(b.x0 - .22, yb - .1, b.z0 - .22, b.x1 + .22, yb + .16, b.z1 + .22, t); box(b.x0 - e, H - .25, b.z0 - e, b.x1 + e, H + .12, b.z1 + e, t); // string course, cornice / roof plate
      const pw = .22, ph = H + .85, x0 = b.x0, x1 = b.x1, z0 = b.z0, z1 = b.z1; box(x0, H, z0, x1, ph, z0 + pw, t); box(x0, H, z1 - pw, x1, ph, z1, t); box(x0, H, z0, x0 + pw, ph, z1, t); box(x1 - pw, H, z0, x1, ph, z1, t);
      const g = [.36, .37, .38], cx = lerp(x0 + 3, x1 - 3, R()), cz = lerp(z0 + 3, z1 - 3, R()); box(cx - 2, H, cz - 1.6, cx + 2, H + 2.6, cz + 1.6, t); for (let k = 0; k < 3; k++) { const a = lerp(x0 + 2, x1 - 2, R()), c = lerp(z0 + 2, z1 - 2, R()); box(a - .7, H, c - .5, a + .7, H + 1, c + .5, g); }
      if (b.h > 62) { const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2; box(mx - 6, H, mz - 6, mx + 6, H + 5, mz + 6, t); box(mx - .15, H, mz - .15, mx + .15, H + 19, mz + .15, g); }
    }
    this.facMats = []; for (const k in by) { const o = by[k], g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(o.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(o.N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(o.U, 2)); g.setAttribute('sd', new THREE.Float32BufferAttribute(o.S, 2)); g.setIndex(o.I); const shop = k === 'shops', cw = k === 'glass';
      const mat = this._mat({ map: this.T[k], normalMap: this.T[k + 'N'], roughness: .9, metalness: .01 }, { vs: 'attribute vec2 sd;varying vec2 sdv;', vm: 'sdv=sd;', fs: 'varying vec2 sdv;float gl;float hs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}', lamp: 'exp(-max(0.,wP.y-2.5)*.33)*2.4' },
        `vec4 tx=texture2D(map,vMapUv);vec3 nm=texture2D(normalMap,vNormalMapUv).xyz;gl=smoothstep(.35,.65,nm.b);vec3 tc=tx.rgb*mix(vec3(sdv.y)*(.94+.12*fract(sdv.x*vec3(7.,13.,29.))),vec3(1.),gl);float dirt=texture2D(map,vMapUv*vec2(.13,.07)).g;tc*=mix(.86+dirt*.25,1.,gl);tc*=mix(.62,1.,smoothstep(0.,2.6,wP.y));diffuseColor.rgb*=tc*${cw ? '1.' : 'mix(1.,.8,gl)'};`,
        `vec3 T=normalize(cross(vec3(0.,1.,0.),wN));vec2 nn=nm.xy*2.-1.;normal=normalize((viewMatrix*vec4(normalize(wN)*1.+T*nn.x*mix(1.,.12,gl)+vec3(0.,1.,0.)*nn.y*mix(1.,.12,gl),0.)).xyz);`,
        `float roughnessFactor=mix(.88,.07,gl);`,
        shop ? `totalEmissiveRadiance+=tx.rgb*night*mix(.10,1.5,gl)*step(.18,hs(floor(vMapUv*vec2(4.,2.))+sdv.x));if(vMapUv.y*2.-floor(vMapUv.y*2.)>.72)totalEmissiveRadiance+=tx.rgb*night*.9;`
          : `vec2 w=floor(vMapUv*vec2(4.,3.))+floor(sdv.x*97.);float on=step(${cw ? '.62' : '.66'},hs(w));vec2 wf=fract(vMapUv*vec2(4.,3.));vec3 wc=mix(vec3(1.,.62,.28),vec3(.75,.88,1.),step(${cw ? '.45' : '.82'},hs(w+7.)));totalEmissiveRadiance+=wc*gl*on*night*(.25+.65*hs(w+3.))*mix(.45,1.,wf.y);`, 'fac' + (shop ? 's' : cw ? 'g' : ''));
      const met = mat.onBeforeCompile; mat.onBeforeCompile = s => { met(s); s.fragmentShader = s.fragmentShader.replace('#include <metalnessmap_fragment>', `float metalnessFactor=gl*${cw ? '.75' : '.35'};`); }; mat.color.setScalar(cw ? 1.5 : k === 'brick' ? 1.75 : k === 'stone' ? 1.3 : 1.12);
      const me = new THREE.Mesh(g, mat); me.castShadow = me.receiveShadow = true; me.frustumCulled = false; this.scene.add(me); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(plain.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(plain.N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(plain.C, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(plain.P.length / 3 * 2), 2)); g.setIndex(plain.I);
    const pm = this._mat({ vertexColors: true, roughness: .9 }, { uniforms: { gravT: { value: this.T.gravel } }, fs: 'uniform sampler2D gravT;', lamp: 'exp(-max(0.,wP.y-2.5)*.33)*2.4' }, `diffuseColor.rgb*=.7+texture2D(gravT,abs(wN.y)>.5?wP.xz*.11:vec2(wP.x+wP.z,wP.y)*.11).g*.8;`, '', '', '', 'plain'); const me = new THREE.Mesh(g, pm); me.castShadow = me.receiveShadow = true; me.frustumCulled = false; this.scene.add(me);
  }

  _ramps() {
    const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'), R = mulberry(3); x.fillStyle = '#9a7a52'; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(${60 + R() * 60 | 0},${40 + R() * 40 | 0},20,${R() * .22})`; x.fillRect(0, R() * 256, 256, 1 + R() * 2); } x.fillStyle = 'rgba(25,18,10,.75)'; for (const y of [0, 85, 170]) x.fillRect(0, y, 256, 2); x.fillRect(127, 0, 2, 256); const wood = new THREE.CanvasTexture(c); wood.colorSpace = THREE.SRGBColorSpace; wood.wrapS = wood.wrapT = THREE.RepeatWrapping; wood.anisotropy = 8;
    const P = [], N = [], U = [], C = [], I = [], quad = (a, n, uv, col) => { const s = P.length / 3; a.forEach((p, i) => { P.push(...p); N.push(...(Array.isArray(n[0]) ? n[i] : n)); U.push(...uv[i]); C.push(...col); }); I.push(s, s + 1, s + 2, s, s + 2, s + 3); };
    for (const r of this.city.ramps) { const b = this.city.base(r.x, r.z), W = (u, w, y) => [r.x + r.c * (u - r.l / 2) - r.s * w, y, r.z + r.s * (u - r.l / 2) + r.c * w], D = (u, w, y) => [r.c * u - r.s * w, y, r.s * u + r.c * w], h = t => lerp(r.h0, r.h1, Math.pow(t, r.curve)), n = r.h0 === r.h1 ? 1 : r.curve === 1 ? 2 : 10, hw = r.w / 2, by = (u, w) => { const p = W(u, w, 0); return this.city.base(p[0], p[2]); };
      for (let i = 0; i < n; i++) { const a = i / n, d = (i + 1) / n, ua = a * r.l, ud = d * r.l, ha = h(a) + .004, hd = h(d) + .004, sl = Math.atan2(hd - ha, ud - ua), nn = D(-Math.sin(sl), 0, Math.cos(sl)); const ya = by(ua, 0), yd = by(ud, 0); const last = i === n - 1 && r.h1 > r.h0; // deck, then painted edges
        quad([W(ua, hw, ya + ha), W(ud, hw, yd + hd), W(ud, -hw, yd + hd), W(ua, -hw, ya + ha)], nn, [[ua * .4, 0], [ud * .4, 0], [ud * .4, r.w * .4], [ua * .4, r.w * .4]], last ? [1.7, .5, .1] : [1, 1, 1]);
        for (const s of [-1, 1]) { const q = [W(ua, s * hw, ya - .2), W(ud, s * hw, yd - .2), W(ud, s * hw, yd + hd), W(ua, s * hw, ya + ha)]; if (s < 0) q.reverse(); quad(q, D(0, s, 0), [[ua * .3, 0], [ud * .3, 0], [ud * .3, hd * .3], [ua * .3, ha * .3]], [.62, .62, .66]); } }
      for (const [u, hh, s] of [[r.l, r.h1, 1], [0, r.h0, -1]]) if (hh > .05) { const y = by(u, 0), q = [W(u, hw, y - .2), W(u, -hw, y - .2), W(u, -hw, y + hh), W(u, hw, y + hh)]; if (s < 0) q.reverse(); quad(q, D(s, 0, 0), [[0, 0], [r.w * .3, 0], [r.w * .3, hh * .3], [0, hh * .3]], [.5, .5, .54]); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); const m = this._mat({ map: wood, vertexColors: true, roughness: .75, side: THREE.DoubleSide }, {}, '', '', '', '', 'ramp'); const me = new THREE.Mesh(g, m); me.castShadow = me.receiveShadow = true; me.frustumCulled = false; this.scene.add(me);
  }

  _furniture() {
    const C = this.city, steel = new THREE.MeshStandardMaterial({ color: 0x3a4046, metalness: .6, roughness: .5 }), cyl = (a, b, h, n = 8) => new THREE.CylinderGeometry(a, b, h, n), yOf = o => C.base(o.x, o.z) + (C.locate(o.x, o.z).inG ? .13 : 0);
    const pole = mergeGeometries([cyl(.055, .10, 7.4).translate(0, 3.7, 0), cyl(.13, .15, .7).translate(0, .35, 0), cyl(.04, .05, 2.3).rotateZ(-Math.PI / 2 + .12).translate(1.1, 7.48, 0)]); const head = new THREE.BoxGeometry(.75, .10, .26).translate(2.2, 7.6, 0); this.lampHead = new THREE.MeshStandardMaterial({ color: 0xbfc3c4, roughness: .4, emissive: 0xffc27a, emissiveIntensity: 0 });
    const L = C.lamps.map(l => ({ x: l.x, z: l.z, y: yOf(l), r: -l.yaw })); this._inst(pole, steel, L, true); this._inst(head, this.lampHead, L, false);
    const sig = mergeGeometries([cyl(.06, .08, 5.6).translate(0, 2.8, 0), cyl(.045, .05, 4.6).rotateZ(Math.PI / 2).translate(2.3, 5.5, 0), new THREE.BoxGeometry(.26, .8, .26).translate(4.4, 5.35, 0), new THREE.BoxGeometry(.24, .75, .24).translate(0, 3.1, .22)]); const S = C.signals.map(l => ({ x: l.x, z: l.z, y: yOf(l), r: -(l.yaw + Math.PI) })); this._inst(sig, new THREE.MeshStandardMaterial({ color: 0x16191c, metalness: .4, roughness: .55 }), S, true);
    this.amber = new THREE.MeshBasicMaterial({ color: 0xff9a10 }); this._inst(mergeGeometries([new THREE.SphereGeometry(.09, 8, 6).translate(4.4, 5.35, .13), new THREE.SphereGeometry(.09, 8, 6).translate(4.4, 5.35, -.13), new THREE.SphereGeometry(.08, 8, 6).translate(0, 3.1, .34)]), this.amber, S, false);
    // hydrants, park benches
    const hy = this.models.hydrant.scene; hy.updateMatrixWorld(true); const src = []; hy.traverse(o => { if (o.isMesh && !/aged/.test(o.name) && !/aged/.test(o.parent?.name) && !/aged/.test(o.material.name)) src.push(o); }); const H = C.hydrants.map(l => ({ x: l.x, z: l.z, y: yOf(l), r: l.r })); for (const o of src) { const g = o.geometry.clone(); if (g.attributes.position.isInterleavedBufferAttribute || g.attributes.position.normalized) { const p = g.attributes.position, a = new Float32Array(p.count * 3), v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).toArray(a, i * 3); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); const q = g.attributes.normal, b = new Float32Array(q.count * 3), nm = new THREE.Matrix3().getNormalMatrix(o.matrixWorld); for (let i = 0; i < q.count; i++) v.fromBufferAttribute(q, i).applyMatrix3(nm).normalize().toArray(b, i * 3); g.setAttribute('normal', new THREE.BufferAttribute(b, 3)); } else g.applyMatrix4(o.matrixWorld); this._inst(g, o.material, H, true); }
  }

  _greens() {
    const R = mulberry(12), C = this.city, all = C.trees.map(t => ({ x: t.x, z: t.z, y: C.base(t.x, t.z) + .05, k: C.block(t.x, t.z)?.type === 'P' ? t.k + (R() < .5 ? 1 : 0) : 7, s: t.s * (C.block(t.x, t.z)?.type === 'P' ? 1.1 : .95), sh: .75 + R() * .3, fl: R() < .5 ? -1 : 1 })), n = this.q.low ? 700 : 2000; let g = 0, L = {};
    while (all.length < n && g++ < 30000) { const x = (R() * 2 - 1) * (RING.x + 260), z = (R() * 2 - 1) * (RING.z + 260), d = ringD(x, z); if ((d > -13 && d < 17) || d > 250) continue; C.locate(x, z, 0, L); if (L.inG || L.ad < 13 || L.bd < 13 || (x > X0 - 14 && x < X1 + 14 && z > Z0 - 14 && z < Z1 + 14)) continue; if (z > 250 && d > 0) continue; if (z > 300 && R() < .8) continue; const y = C.base(x, z); if (y < -.6) continue; const pine = y > 24 && R() < .75; all.push({ x, z, y: y - .15, k: pine ? Math.floor(R() * 3) : 3 + Math.floor(R() * 4), s: (pine ? 17 : 10) * (.75 + R() * .6), sh: .7 + R() * .35, fl: R() < .5 ? -1 : 1 }); }
    this._billboards(all);
  }
  obstacle() { return null; }
  update(focus, dt) { super.update(focus, dt); this.amber.color.setScalar(1).multiply(AMB).multiplyScalar(this.time.value % 1.1 < .55 ? (this.night.value ? 6 : 3) : .12); }
}
const AMB = new THREE.Color(1, .55, .05);
