// Everything that is drawn: the baked room, the table, balls, cue, aim lines and the camera.
import * as T from '../vendor/three.js';
import { R, HL, HW, POCKETS } from './physics.js';
import { Sharp } from './sharp.js';

export const BED = 0.79;
const LAMPS = [-0.62, 0, 0.62], LAMP_Y = 1.738;
const COLORS = ['#f4eedd', '#f0b400', '#0c3ea3', '#cf1d1a', '#4c2182', '#ea6410', '#0a6a3c', '#7b1520', '#111010'];
export const ballColor = id => id === 0 ? COLORS[0] : COLORS[id > 8 ? id - 8 : id];

// ---- shaders shared by the cloth, the cushions and the balls -------------------

const BALL_LIGHT = /* glsl */`
  uniform vec4 uBalls[16];               // xyz centre, w: 1 on the table
  uniform vec3 uBallCol[16];
  // Share of the lamp and room light that the balls keep from a point p with normal n.
  float ballShade(vec3 p, vec3 n, int skip) {
    float lit = 1.0;
    for (int i = 0; i < 16; i++) {
      if (i == skip || uBalls[i].w < 0.5) continue;
      vec3 d = uBalls[i].xyz - p; float d2 = dot(d, d);
      if (d2 > 0.09) continue;
      float l = sqrt(d2);
      lit *= 1.0 - clamp(dot(n, d / l), 0.0, 1.0) * min(1.0, ${(R * R).toFixed(8)} / d2) * 0.85;
      for (int k = 0; k < 3; k++) {
        vec3 L = vec3(float(k - 1) * 0.62, ${LAMP_Y}, 0.0) - p; float ll = length(L); L /= ll;
        float t = dot(d, L); if (t < 0.0) continue;
        float off = sqrt(max(d2 - t * t, 0.0)), pen = max(0.0016, 0.052 * t / ll);
        lit *= 1.0 - 0.27 * (1.0 - smoothstep(${R} - pen, ${R} + pen, off)) * step(0.0, dot(n, L));
      }
    }
    return lit;
  }`;

// The colours of ball uSelf at the point n of its own sphere, sharp at any distance.
const BALL_PAINT = /* glsl */`
  vec3 ballPaint(vec3 n) {
    vec3 a = abs(n); float y = a.y, wy = fwidth(y) * 0.75 + 1e-4;
    float s = n.z > 0.0 ? 1.0 : -1.0, r = acos(min(1.0, a.z)), wr = fwidth(r) * 0.75 + 1e-4;
    vec2 cell = vec2(float(uSelf % 4), float(3 - uSelf / 4)), at = clamp(vec2(n.x * s, n.y) / 0.92 + 0.5, 0.01, 0.99);
    float ink = textureGrad(uDigits, (cell + at) / 4.0, dFdx(n.xy) / 3.68, dFdy(n.xy) / 3.68).r;
    if (uSelf == 0) { float d = acos(min(1.0, max(a.x, max(a.y, a.z)))), w = fwidth(d) * 0.75 + 1e-4; return mix(vec3(0.42, 0.016, 0.012), uWhite, smoothstep(0.095 - w, 0.095 + w, d)); }
    vec3 c = uSelf > 8 ? mix(uInk, uWhite, smoothstep(0.548 - wy, 0.548 + wy, y)) : uInk;
    c = mix(uWhite, c, smoothstep(0.487 - wr, 0.487 + wr, r));
    return mix(c, vec3(0.009, 0.007, 0.006), ink * (1.0 - smoothstep(0.46, 0.48, r)));
  }`;

// The last step of every lit surface. The film curve leaves colours pale, so this gives back contrast and colour.
const look = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <tonemapping_fragment>', `#include <tonemapping_fragment>
  { vec3 g = pow( max( gl_FragColor.rgb, vec3( 0.0 ) ), vec3( 0.4545 ) ); float l = dot( g, vec3( 0.2126, 0.7152, 0.0722 ) );
    g = clamp( l + ( g - l ) * 1.20, 0.0, 1.0 ); g = mix( g, g * g * ( 3.0 - 2.0 * g ), 0.50 ); gl_FragColor.rgb = pow( g, vec3( 2.2 ) ); }`); };

// Reflections of the baked surroundings, corrected for where the surface is: the environment was
// captured above the middle of the table, and the lamps hang at a known height.
// For everything that isn't the table top, what lies below is floor and not cloth.
const roomLight = room => /* glsl */`
  vec3 roomFrom(vec3 p, vec3 d, float rough) {             // what is seen from p along d
    bool over = ${room ? 'false' : `p.y > ${(BED - 0.03).toFixed(3)}`};
    vec3 lo = vec3(-3.6, over ? ${BED} : 0.0, -2.9), hi = vec3(3.6, ${LAMP_Y}, 2.9);
    if (p.y < 1.7) {
      vec3 far = d;
      d += vec3(equal(d, vec3(0.0))) * 1e-5;
      vec3 t = max((lo - p) / d, (hi - p) / d); d = p + d * max(min(min(t.x, t.y), t.z), 0.02) - vec3(0.0, 0.885, 0.0);
      d = mix(normalize(d), normalize(far), smoothstep(1.05, 1.65, p.y));       // high up the lamps are level with the eye
    }
    d = normalize(d); vec3 c = textureLod(envMap, envMapRotation * d, roughnessToMip(rough)).rgb;
    if (!over) c = mix(c, dot(c, vec3(0.3, 0.5, 0.2)) * vec3(0.62, 0.40, 0.25), smoothstep(0.12, -0.10, d.y));
    return c * envMapIntensity;
  }
  vec3 roomRadiance(vec3 p, vec3 v, vec3 n, float rough) { return roomFrom(p, normalize(mix(reflect(v, n), n, pow4(rough))), rough); }`;

const texLoader = new T.TextureLoader();

export class View {
  constructor(canvas, base = './') {
    this.base = base; this.canvas = canvas;
    this.r = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.r.toneMapping = T.AgXToneMapping; this.r.toneMappingExposure = 1.35;
    this.scene = new T.Scene(); this.scene.background = new T.Color(0x050403);
    this.cam = new T.PerspectiveCamera(50, 1, 0.03, 20);
    this.balls = []; this.falling = []; this.dirty = true; this.shadowDirty = true;
    this.aim = { dx: 1, dy: 0 }; this.pitch = 0.36; this.mode = 'menu'; this.zoom = 1;
    this.camPos = new T.Vector3(-1.9, 1.5, 1.4); this.camLook = new T.Vector3(0.2, 0.85, 0); this.goalPos = this.camPos.clone(); this.goalLook = this.camLook.clone();
    this.uBalls = { value: Array.from({ length: 16 }, () => new T.Vector4()) };
    this.uBallCol = { value: Array.from({ length: 16 }, (_, i) => new T.Color(ballColor(i)).multiplyScalar(i > 8 ? 1 : 1)) };
    for (let i = 9; i < 16; i++) this.uBallCol.value[i].lerp(new T.Color(COLORS[0]), 0.45);
    this.sharp = new Sharp(window.devicePixelRatio || 1); this.dpr = this.sharp.dpr; this.idle = this.run = 0; this.resize();
  }

  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    this.r.setPixelRatio(this.dpr); this.r.setSize(w, h, false);
    this.cam.aspect = w / h; this.cam.fov = w < h ? 58 : 40; this.cam.updateProjectionMatrix(); this.shifted = undefined; this.dirty = true;
  }

  // onProgress(0..1) by bytes received.
  async load(onProgress = () => {}) {
    const b = this.base + 'assets/', list = await (await fetch(b + 'files.json', { cache: 'no-cache' })).json();
    let got = 0; const total = Object.values(list.files).reduce((a, c) => a + c, 0), blobs = {};
    await Promise.all(Object.keys(list.files).map(async name => {
      for (const cache of ['default', 'reload']) {        // a size that does not fit is a file kept from an older version: get it again
        const res = await fetch(b + name, { cache }); if (!res.ok) throw new Error(name + ' ' + res.status);
        const parts = []; const rd = res.body.getReader();
        for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onProgress(Math.min(0.97, got / total)); }
        blobs[name] = new Blob(parts, { type: name.endsWith('.webp') ? 'image/webp' : 'application/octet-stream' });
        if (blobs[name].size === list.files[name]) break;
      }
    }));
    const max = Math.min(8, this.r.capabilities.getMaxAnisotropy());
    const tex = async (name, srgb, wrap = T.RepeatWrapping) => {
      if (!blobs[name]) return null;
      const url = URL.createObjectURL(blobs[name]), t = await texLoader.loadAsync(url); URL.revokeObjectURL(url);
      t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace; t.wrapS = t.wrapT = wrap; t.anisotropy = max; t.flipY = false; return t;
    };
    const buf = async n => { const t = atob(await blobs[n + '.txt'].text()), a = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) a[i] = t.charCodeAt(i); return a.buffer; };   // binary files travel as text, see tools/pack.py

    const hdr = new T.HDRLoader().parse(await buf('env.hdr'));
    const eq = new T.DataTexture(hdr.data, hdr.width, hdr.height, T.RGBAFormat, hdr.type);
    eq.minFilter = eq.magFilter = T.LinearFilter; eq.flipY = true; eq.mapping = T.EquirectangularReflectionMapping; eq.needsUpdate = true;
    const pm = new T.PMREMGenerator(this.r); this.env = pm.fromEquirectangular(eq).texture; pm.dispose(); eq.dispose();

    const names = new Set(Object.values(list.materials).map(m => m.t).filter(Boolean)), maps = {};
    await Promise.all([...names].flatMap(n => [['c', true], ['n', false], ['r', false]].map(async ([k, s]) => { maps[n + k] = await tex(`${n}_${k}.webp`, s); })));
    const light = {};
    await Promise.all(Object.entries(list.light).map(async ([g, scale]) => { const t = await tex(`light_${g}.webp`, true, T.ClampToEdgeWrapping); if (t) { t.channel = 1; light[g] = { t, scale }; } }));

    this.wear = await tex('wear.webp', false, T.ClampToEdgeWrapping);
    const gl = new T.GLTFLoader(); gl.setMeshoptDecoder(T.MeshoptDecoder);
    const [room, cue] = await Promise.all(['room.glb', 'cue.glb'].map(async n => (await gl.parseAsync(await buf(n), '')).scene));
    this.lampParts = [];
    const dress = root => root.traverse(o => {
      if (!o.isMesh) return;
      const [group, mat] = (o.userData.name || o.parent.userData.name).split('.');
      o.material = this.material(group, mat, list.materials[mat], maps, light[group]);
      o.matrixAutoUpdate = false; o.updateMatrix();
      if (group === 'lamp' || mat === 'bulb') this.lampParts.push(o);
    });
    dress(room); dress(cue); this.scene.add(room);
    this.cue = new T.Group(); this.cue.add(cue); this.scene.add(this.cue); this.cue.visible = false;
    this.makeBalls(); this.makeGuides(); this.makeGlow(); this.makeShadowPass();
    onProgress(1); this.resize();
  }

  material(group, name, d, maps, lm) {
    const c = new T.Color(d.c[0], d.c[1], d.c[2]);
    if (d.e) {
      const m = new T.MeshBasicMaterial({ map: d.t ? maps[d.t + 'c'] : null, color: c.multiplyScalar(d.t ? d.e : d.e * 0.55), side: T.DoubleSide });
      if (name === 'bulb') m.color.setRGB(9, 7.4, 5.2);
      return m;
    }
    const rep = t => { if (!t) return null; t = t.clone(); if (!d.uv) t.repeat.set(1 / d.s, 1 / d.s); return t; };
    const m = new T.MeshStandardMaterial({
      color: c, roughness: Math.min(1, d.r ?? 0.5), metalness: d.m || 0,
      map: d.t ? rep(maps[d.t + 'c']) : null, normalMap: d.t ? rep(maps[d.t + 'n']) : null, roughnessMap: d.t ? rep(maps[d.t + 'r']) : null,
      envMap: this.env, envMapIntensity: 1,
    });
    if (lm) { m.lightMap = lm.t; m.lightMapIntensity = lm.scale * Math.PI * (group === 'shell' || group === 'props' ? 1.45 : 1); }   // the room, a little brighter than life
    const cloth = name === 'cloth', cushion = name === 'cushion', glass = name.startsWith('glass'), casting = name === 'casting';
    m.onBeforeCompile = sh => {
      look(sh);
      if (lm) {
        // The light map already holds all diffuse light, so the environment only adds reflections,
        // and those fade where the baked light says it is dark.
        sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_maps>', `
          vec3 lm = texture2D( lightMap, vLightMapUv ).rgb * lightMapIntensity;
          ${cloth ? 'lm *= texture2D( uShadow, vec2( vWPos.x / 2.08 + 0.5, 0.5 - vWPos.z / 1.09 ) ).rgb * 1.19;' : ''}
          ${cushion ? 'lm *= ballShade( vWPos, normalize( inverseTransformDirection( geometryNormal, viewMatrix ) ), -1 );' : ''}
          ${name === 'liner' ? 'lm *= mix( 0.30, 1.0, smoothstep( 0.68, 0.81, vWPos.y ) );' : ''}     // deep in a pocket it is dark
          irradiance += lm${glass ? ' * 0.45' : ''};
          float occ = clamp( dot( lm, vec3( 0.333 ) ) * ${group === 'lamp' ? '0.5' : group === 'table' || group === 'cloth' ? '0.45' : '2.2'}, 0.03, 1.0 );
          radiance += roomRadiance( vWPos, normalize( vWPos - cameraPosition ), normalize( inverseTransformDirection( geometryNormal, viewMatrix ) ), material.roughness ) * occ * ${cloth || cushion || name === 'liner' ? '0.3' : group === 'shell' || group === 'props' ? '0.75' : name === 'rail' ? '0.6' : '1.0'};
          ${d.m ? `radiance += lm * ${name === 'casting' ? '0.014' : '0.13'};` : ''}                 // brushed metal also scatters the light around it
          `);
        sh.fragmentShader = sh.fragmentShader.replace('#include <clearcoat_pars_fragment>', '#include <clearcoat_pars_fragment>\n' + roomLight(group === 'shell' || group === 'props'));
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWPos; ${cloth ? 'uniform sampler2D uShadow;' : ''} ${cushion ? BALL_LIGHT : ''}`);
        if (cloth) {
          sh.uniforms.uShadow = this.uShadow ||= { value: null };
          // Nap: cloth fibres catch light at a glancing angle.
          sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
            float rim = pow( 1.0 - clamp( dot( normalize( vViewPosition ), normal ), 0.0, 1.0 ), 4.0 );
            outgoingLight += diffuseColor.rgb * lm * rim * 0.20;
            #include <opaque_fragment>`);
        }
        // Glass: the room behind shows through in the colour of the bottle.
        if (glass) sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
            vec3 gn = normalize( inverseTransformDirection( normal, viewMatrix ) ), gv = normalize( vWPos - cameraPosition ), tint = diffuseColor.rgb / max( max( diffuseColor.r, diffuseColor.g ), diffuseColor.b );
            outgoingLight += tint * roomFrom( vWPos, normalize( refract( gv, gn, 0.72 ) ), 0.40 ) * (${({ glassdark: 0.12, glassgreen: 0.34, glassamber: 0.70, glassclear: 0.45 })[name].toFixed(2)} * pow( clamp( -dot( gv, gn ), 0.0, 1.0 ), 0.8 ));
            #include <opaque_fragment>`);
        // The brass pocket plates are a little domed, so light runs across them.
        if (casting) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
            { float top = smoothstep( 0.97, 0.999, dot( normal, normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ) ) );
              vec2 q = vWPos.xz - sign( vWPos.xz ) * ( abs( vWPos.x ) > 0.6 ? vec2( 1.010, 0.515 ) : vec2( 0.0, 0.553 ) ); float l = max( length( q ), 1e-4 ), t = ( l - 0.105 ) * 4.5 * top;
              normal = normalize( normal + ( viewMatrix * vec4( q.x / l * t, 0.0, q.y / l * t, 0.0 ) ).xyz ); }`);
        if (cushion) { sh.uniforms.uBalls = this.uBalls; sh.uniforms.uBallCol = this.uBallCol; }
      }
    };
    m.customProgramCacheKey = () => `${!!lm}|${group}|${cloth}|${cushion}|${!!d.m}|${casting}|${name === 'rail'}|${name === 'liner'}|${glass && name}`;
    return m;
  }

  // ---- balls ----------------------------------------------------------------------

  makeBalls() {
    const geo = new T.SphereGeometry(R, 48, 32), digits = { value: digitSheet() }, white = new T.Color(COLORS[0]);
    for (let i = 0; i < 16; i++) {
      const m = new T.MeshStandardMaterial({ roughness: 0.05, metalness: 0, envMap: this.env, envMapIntensity: 1 });
      m.onBeforeCompile = sh => {
        Object.assign(sh.uniforms, { uBalls: this.uBalls, uBallCol: this.uBallCol, uSelf: { value: i }, uInk: { value: new T.Color(ballColor(i)) }, uWhite: { value: white }, uDigits: digits });
        look(sh);
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos, vOwn;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz; vOwn = position;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWPos, vOwn; uniform int uSelf; uniform vec3 uInk, uWhite; uniform sampler2D uDigits; ${BALL_LIGHT}${BALL_PAINT}
          // What a mirror ray from p along d meets among the other balls: colour, and 1 for a hit.
          vec4 ballMirror(vec3 p, vec3 d) {
            float best = 1.0; vec4 col = vec4(0.0);
            for (int i = 0; i < 16; i++) {
              if (i == uSelf || uBalls[i].w < 0.5) continue;
              vec3 c = uBalls[i].xyz - p; float b = dot(c, d), q = dot(c, c) - b * b;
              if (b < 0.0 || b > best + ${R} || q > ${(R * R).toFixed(8)}) continue;
              float t = b - sqrt(${(R * R).toFixed(8)} - q); if (t < 0.0 || t > best) continue;
              best = t; vec3 n = normalize(d * t - c);
              col = vec4(uBallCol[i] * (0.25 + 1.1 * max(n.y, 0.0)) + vec3(0.02, 0.09, 0.05) * max(-n.y, 0.0), 1.0);
            }
            return col;
          }`)
          .replace('#include <map_fragment>', 'diffuseColor.rgb = ballPaint( normalize( vOwn ) );')
          .replace('#include <clearcoat_pars_fragment>', '#include <clearcoat_pars_fragment>\n' + roomLight(false))
          .replace('#include <lights_fragment_maps>', `
          vec3 wn = normalize( inverseTransformDirection( geometryNormal, viewMatrix ) );
          vec3 wv = normalize( vWPos - cameraPosition ), wr = reflect( wv, wn );
          float shade = ballShade( vWPos, wn, uSelf ), under = smoothstep( -1.0, 0.35, wn.y );
          irradiance += getIBLIrradiance( geometryNormal ) * 1.25 * shade * mix( 0.22, 1.0, under );
          vec4 hit = ballMirror( vWPos + wn * 0.0003, wr );
          // Close to the cloth the ball mirrors its own shadow.
          float down = clamp( -wr.y, 0.0, 1.0 );
          vec3 env = roomRadiance( vWPos, wv, wn, material.roughness ) * mix( 1.0, 0.45 + 0.55 * clamp( ( vWPos.y - ${BED} ) / 0.05, 0.0, 1.0 ), down );
          radiance += mix( env, hit.rgb * 1.6, hit.a );`);
      };
      m.customProgramCacheKey = () => 'ball';
      const o = new T.Mesh(geo, m); o.visible = false; this.scene.add(o); this.balls.push(o);
    }
  }

  scrambleBalls(seed = 1) {
    let a = seed * 9301 + 7; const rnd = () => (a = (a * 9301 + 49297) % 233280) / 233280;
    for (const o of this.balls) o.quaternion.set(rnd() - .5, rnd() - .5, rnd() - .5, rnd() - .5).normalize();
    this.falling.length = 0;
  }

  // Copy the physics state. dt > 0 also turns each ball by its spin. ahead: time since the last physics step.
  setBalls(balls, dt = 0, ahead = 0) {
    for (let i = 0; i < 16; i++) {
      const b = balls[i], o = this.balls[i], u = this.uBalls.value[i];
      const fall = this.falling.find(f => f.id === i);
      if (!b.on) { if (!fall) o.visible = false; u.w = 0; continue; }
      if (fall) this.falling.splice(this.falling.indexOf(fall), 1);
      const x = b.x + b.vx * ahead, y = BED + R + b.z, z = -b.y - b.vy * ahead;
      if (!o.visible || o.position.x !== x || o.position.z !== z || o.position.y !== y) this.shadowDirty = this.dirty = true;
      o.visible = true; o.position.set(x, y, z); u.set(x, y, z, 1);
      if (dt > 0 && b.moving) this.spin(o, b.wx, b.wz, -b.wy, dt);
    }
  }
  spin(o, x, y, z, dt) {
    const w = Math.hypot(x, y, z); if (w < 1e-6) return;
    _q.setFromAxisAngle(_v.set(x / w, y / w, z / w), w * dt); o.quaternion.premultiply(_q).normalize(); this.dirty = true;
  }

  // The physics lets go of a potted ball when its middle is below the cloth. From there it rattles in the cup.
  drop(e) {
    const p = POCKETS[e.p]; this.falling.push({ id: e.a, x: e.x, y: BED + R + e.z, z: -e.y, vx: e.vx, vy: e.vz, vz: -e.vy, px: p.x, pz: -p.y, r: p.r - R, t: 0 });
    this.balls[e.a].visible = true; this.shadowDirty = true;
  }
  stepFalling(dt) {
    for (const f of [...this.falling]) {
      f.t += dt; f.vy -= 9.81 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt;
      const dx = f.x - f.px, dz = f.z - f.pz, d = Math.hypot(dx, dz);
      if (d > f.r) {
        const nx = dx / d, nz = dz / d, vn = f.vx * nx + f.vz * nz; f.x = f.px + nx * f.r; f.z = f.pz + nz * f.r;
        if (vn > 0) { f.vx -= 1.4 * vn * nx; f.vz -= 1.4 * vn * nz; }
      }
      if (f.y < BED - 0.113) { f.y = BED - 0.113; if (f.vy < 0) f.vy *= -0.3; f.vx *= 0.9; f.vz *= 0.9; }
      const o = this.balls[f.id]; o.position.set(f.x, f.y, f.z); this.spin(o, f.vz / R, 0, -f.vx / R, dt); this.dirty = true;
      if (f.t > 1.6) { this.falling.splice(this.falling.indexOf(f), 1); o.visible = false; }
    }
  }

  // ---- soft shadows on the cloth, redrawn only when something moves ------------------

  makeShadowPass() {
    this.rt = new T.WebGLRenderTarget(1664, 872, { depthBuffer: false, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter });
    this.rt.texture.anisotropy = Math.min(8, this.r.capabilities.getMaxAnisotropy());
    this.sScene = new T.Scene(); this.sScene.background = new T.Color(1, 1, 1);
    this.sCam = new T.OrthographicCamera(-1.04, 1.04, 0.545, -0.545, -1, 1);
    const mul = { blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.ZeroFactor, blendDst: T.SrcColorFactor, depthTest: false, depthWrite: false, toneMapped: false };
    // under the shadows: chalk, burns and the foot spot, from tools/wear.py
    const worn = new T.Mesh(new T.PlaneGeometry(2.08, 1.09), new T.MeshBasicMaterial({ map: this.wear, depthTest: false, depthWrite: false, toneMapped: false })); worn.renderOrder = -1; this.sScene.add(worn);
    const g = new T.PlaneGeometry(0.36, 0.36);
    this.sQuads = Array.from({ length: 16 }, () => {
      const m = new T.Mesh(g, new T.ShaderMaterial({ ...mul, uniforms: { c: { value: new T.Vector3() } },
        vertexShader: 'varying vec2 p; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); p = w.xy; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: `varying vec2 p; uniform vec3 c;      // table coordinates; c.z is the height of the ball's centre
          void main(){
            vec3 q = vec3(p, 0.0), d = c - q; float d2 = dot(d, d), l = sqrt(d2), lit = 1.0;
            lit *= 1.0 - (d.z / l) * min(1.0, ${(R * R).toFixed(8)} / d2) * 0.62;
            float e[3]; float sum = 0.0;
            for (int k = 0; k < 3; k++) { vec3 L = vec3(float(k - 1) * 0.62, 0.0, ${(LAMP_Y - BED).toFixed(3)}) - q; float r = length(L); e[k] = L.z / (r * r * r); sum += e[k]; }
            for (int k = 0; k < 3; k++) {
              vec3 L = vec3(float(k - 1) * 0.62, 0.0, ${(LAMP_Y - BED).toFixed(3)}) - q; float r = length(L); L /= r;
              float t = dot(d, L), off = sqrt(max(d2 - t * t, 0.0)), pen = max(0.0015, 0.05 * t / r);
              lit -= 0.74 * e[k] / sum * (1.0 - smoothstep(${R} - pen, ${R} + pen, off)) * step(0.0, t);
            }
            float edge = 1.0 - smoothstep(0.13, 0.18, length(p - c.xy));
            gl_FragColor = vec4(vec3(mix(1.0, max(lit, 0.05), edge)), 1.0);
          }` }));
      this.sScene.add(m); return m;
    });
    this.sCue = LAMPS.map(() => {
      const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(new Float32Array(12), 3)); geo.setAttribute('uv', new T.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2)); geo.setIndex([0, 1, 2, 0, 2, 3]);
      const m = new T.Mesh(geo, new T.ShaderMaterial({ ...mul, side: T.DoubleSide, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'varying vec2 u; void main(){ float a = 1.0 - smoothstep(0.25, 1.0, abs(u.y * 2.0 - 1.0)); gl_FragColor = vec4(vec3(1.0 - 0.24 * a * smoothstep(0.0, 0.01, u.x)), 1.0); }' }));
      m.frustumCulled = false; this.sScene.add(m); return m;
    });
    (this.uShadow ||= { value: null }).value = this.rt.texture;
  }
  renderShadows() {
    this.sQuads.forEach((q, i) => { const u = this.uBalls.value[i]; q.visible = u.w > 0.5; q.position.set(u.x, -u.z, 0); q.material.uniforms.c.value.set(u.x, -u.z, u.y - BED); });
    const tip = _v.set(0, 0, 0).applyMatrix4(this.cue.matrixWorld).clone(), butt = _v.set(0, 1.45, 0).applyMatrix4(this.cue.matrixWorld).clone(), H = LAMP_Y - BED;
    this.sCue.forEach((m, k) => {
      m.visible = this.cue.visible; if (!m.visible) return;
      const pr = (p, w) => { const h = Math.max(0, p.y - BED), s = H / (H - Math.min(h, H * 0.8)); return [LAMPS[k] + (p.x - LAMPS[k]) * s, -p.z * s, w * s + 0.055 * h / (H - Math.min(h, H * 0.8))]; };
      const a = pr(tip, 0.0062), b = pr(butt, 0.0145), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l, P = m.geometry.attributes.position;
      P.setXYZ(0, a[0] - nx * a[2], a[1] - ny * a[2], 0); P.setXYZ(1, b[0] - nx * b[2], b[1] - ny * b[2], 0); P.setXYZ(2, b[0] + nx * b[2], b[1] + ny * b[2], 0); P.setXYZ(3, a[0] + nx * a[2], a[1] + ny * a[2], 0); P.needsUpdate = true;
    });
    const tm = this.r.toneMapping; this.r.toneMapping = 0; this.r.setRenderTarget(this.rt); this.r.render(this.sScene, this.sCam); this.r.setRenderTarget(null); this.r.toneMapping = tm;
  }

  // ---- aim lines ------------------------------------------------------------------------

  makeGuides() {
    const strip = (op, dash) => {
      const m = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { len: { value: 1 }, op: { value: op }, dash: { value: dash }, gold: { value: 0 } },
        vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'varying vec2 u; uniform float len, op, dash, gold; void main(){ float a = 1.0 - smoothstep(0.35, 1.0, abs(u.y * 2.0 - 1.0)); if (dash > 0.0) { float s = fract(u.x * len / dash); a *= smoothstep(0.0, 0.08, s) * (1.0 - smoothstep(0.52, 0.60, s)); } else a *= 1.0 - smoothstep(0.55, 1.0, u.x) * (1.0 - 0.6 * gold); gl_FragColor = vec4(mix(vec3(1.0, 0.98, 0.9), vec3(1.0, 0.76, 0.28), gold) * op, 0.0) * a + vec4(0.0, 0.0, 0.0, op * a); }' }));
      m.rotation.order = 'YXZ'; m.renderOrder = 3; m.visible = false; this.scene.add(m); return m;
    };
    this.lineAim = strip(0.62, 0); this.lineAim.material.uniforms.dash.value = -1; this.lineObj = strip(0.8, 0); this.lineCue = strip(0.45, 0.03);
    this.lineAim.material.fragmentShader = this.lineAim.material.fragmentShader.replace('else a *= 1.0 - smoothstep(0.55, 1.0, u.x);', '');
    this.ghost = new T.Mesh(new T.RingGeometry(R * 0.93, R * 1.03, 48), new T.MeshBasicMaterial({ color: 0xfff8e6, transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false }));
    this.ghost.rotation.x = -Math.PI / 2; this.ghost.renderOrder = 3; this.scene.add(this.ghost);
    this.handRing = new T.Mesh(new T.RingGeometry(R * 1.5, R * 1.75, 56), new T.MeshBasicMaterial({ color: 0xffd58a, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }));
    this.handRing.rotation.x = -Math.PI / 2; this.handRing.renderOrder = 3; this.scene.add(this.handRing); this.ghost.visible = this.handRing.visible = false;
  }
  line(m, x0, y0, dx, dy, len, w = 0.0028) {
    m.visible = len > 0.002; if (!m.visible) return;
    m.scale.set(len, w * 2, 1); m.position.set(x0 + dx * len / 2, BED + 0.0012, -(y0 + dy * len / 2)); m.rotation.set(-Math.PI / 2, Math.atan2(dy, dx), 0); m.material.uniforms.len.value = len;
  }
  setGuide(cueBall, dx, dy, hit, bad) {
    this.dirty = true;
    if (!cueBall) { for (const o of [this.lineAim, this.lineObj, this.lineCue, this.ghost]) o.visible = false; return; }
    this.line(this.lineAim, cueBall.x + dx * R, cueBall.y + dy * R, dx, dy, Math.max(0, hit.t - R * 2), 0.0022);
    this.ghost.visible = true; this.ghost.position.set(hit.gx, BED + 0.0014, -hit.gy); this.ghost.material.color.set(bad ? 0xff5a45 : 0xfff8e6);
    if (hit.ball) {
      const cut = Math.max(0, dx * hit.nx + dy * hit.ny); this.line(this.lineObj, hit.ball.x + hit.nx * R, hit.ball.y + hit.ny * R, hit.nx, hit.ny, Math.min(0.10 + 0.75 * cut, hit.way - R), hit.drops ? 0.0042 : 0.0028);
      this.lineObj.material.uniforms.gold.value = hit.drops ? 1 : 0;       // gold: it ends in a pocket
      let tx = dx - hit.nx * cut, ty = dy - hit.ny * cut; const tl = Math.hypot(tx, ty);
      this.line(this.lineCue, hit.gx + tx / (tl || 1) * R, hit.gy + ty / (tl || 1) * R, tx / (tl || 1), ty / (tl || 1), tl > 0.03 ? 0.04 + 0.2 * tl : 0);
    } else this.lineObj.visible = this.lineCue.visible = false;
  }

  // ---- cue ------------------------------------------------------------------------------

  // pull: metres between tip and ball. side, vert: tip offset in radii.
  setCue(ball, dx, dy, pull = 0.02, side = 0, vert = 0) {
    this.dirty = this.shadowDirty = true;
    if (!ball) { this.cue.visible = false; return; }
    // Raise the butt just enough to clear the cushion behind the ball.
    const back = (p, d, lim) => d > 1e-6 ? (lim + p) / d : d < -1e-6 ? (lim - p) / -d : 9;
    const nose = Math.min(back(ball.x, dx, HL), back(ball.y, dy, HW)), wood = Math.min(back(ball.x, dx, HL + 0.05), back(ball.y, dy, HW + 0.05));
    let tan = 0.05; const h0 = vert * R;
    if (nose < 1.5) tan = Math.max(tan, (0.020 - h0) / Math.max(0.03, nose), (0.036 - h0) / Math.max(0.05, wood));
    for (const o of this.uBalls.value) {
      if (o.w < 0.5) continue; const ex = o.x - ball.x, ey = -o.z - ball.y, t = -(ex * dx + ey * dy);
      if (t > R && t < 1.45 && Math.abs(ex * dy - ey * dx) < R + 0.011) tan = Math.max(tan, (R + 0.011 - h0) / Math.max(R, t - R * 0.4));
    }
    tan = Math.min(tan, 0.75);
    const c = 1 / Math.sqrt(1 + tan * tan), s = tan * c, rx = dy, ry = -dx, reach = Math.sqrt(Math.max(0.2, 1 - side * side - vert * vert)) * R + pull;
    const x = ball.x + rx * side * R - dx * reach * c, y = ball.y + ry * side * R - dy * reach * c;
    this.cue.position.set(x, BED + R + h0 + reach * s, -y);
    _v.set(-dx * c, s, dy * c); this.cue.quaternion.setFromUnitVectors(_up, _v); this.cue.visible = true; this.cue.updateMatrixWorld();
  }

  makeGlow() {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.18, 'rgba(255,255,255,.42)'); r.addColorStop(.45, 'rgba(255,255,255,.12)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    const map = new T.CanvasTexture(c), add = (x, y, z, w, h, col, op) => {
      const s = new T.Sprite(new T.SpriteMaterial({ map, color: col, blending: T.AdditiveBlending, transparent: true, opacity: op, depthWrite: false, toneMapped: false })); s.scale.set(w, h, 1); s.position.set(x, y, z); this.scene.add(s); return s;
    };
    add(3.25, 2.36, 0, 2.1, 1.0, 0xff2a14, 0.34);
    this.lampGlow = LAMPS.map(x => add(x, 1.70, 0, 0.62, 0.42, 0xffc27a, 0.26));
    for (const [x, z] of [[-2.35, 2.57], [2.75, 2.57], [-2.45, -2.57], [2.75, -2.57]]) add(x, 1.88, z, 0.5, 0.5, 0xff9a4a, 0.32);
    for (const z of [1.2, -1.75]) add(-3.27, 1.88, z, 0.5, 0.5, 0xff9a4a, 0.32);
  }

  // ---- camera -----------------------------------------------------------------------------

  // Works out where the camera wants to be; frame() eases it there.
  place(cueBall, t) {
    const P = this.goalPos, L = this.goalLook, wide = this.cam.aspect > 1;
    if (this.mode === 'menu') {
      const a = 2.45 + Math.sin(t * 0.07) * 0.5; P.set(Math.cos(a) * 2.35, 1.42, Math.sin(a) * 1.75); L.set(wide ? 0.1 : 0.15, wide ? 0.95 : 1.0, 0); this.dirty = true;
    } else if (this.mode === 'top') {
      const v = Math.tan(this.cam.fov * Math.PI / 360), h = wide ? Math.max(0.90 / v, 1.36 / (v * this.cam.aspect)) : Math.max(1.72 / v, 0.93 / (v * this.cam.aspect));
      P.set(0, BED + h, wide ? 0.001 : 0); if (!wide) P.x = -0.001; L.set(0, BED, 0);
    } else if (this.mode === 'aim' && cueBall) {
      const { dx, dy } = this.aim, k = this.pitch, d = (0.62 + 0.75 * k) * this.zoom, h = (0.13 + 0.95 * k * k + 0.25 * k) * this.zoom;
      P.set(cueBall.x - dx * d, BED + R + h, -(cueBall.y - dy * d)); const f = 0.62 - 0.35 * k; L.set(cueBall.x + dx * f, BED + 0.02, -(cueBall.y + dy * f));
    } else if (this.mode === 'watch') {
      const { dx, dy } = this.aim, x = cueBall ? cueBall.x : 0, y = cueBall ? cueBall.y : 0;
      P.set(x * 0.25 - dx * (wide ? 1.35 : 1.7), BED + (wide ? 0.95 : 1.25), -(y * 0.25 - dy * (wide ? 1.35 : 1.7))); L.set(x * 0.3 + dx * 0.1, BED, -(y * 0.3 + dy * 0.1));
    }
    P.x = Math.max(-3.1, Math.min(2.0, P.x)); P.z = Math.max(-2.4, Math.min(2.4, P.z));
  }

  frame(dt, t, cueBall) {
    this.place(cueBall, t);
    const k = this.snap ? 1 : 1 - Math.exp(-dt * (this.mode === 'aim' ? 11 : this.mode === 'menu' ? 3 : 4.2)); this.snap = false;
    if (this.camPos.distanceToSquared(this.goalPos) + this.camLook.distanceToSquared(this.goalLook) > 1e-8) { this.camPos.lerp(this.goalPos, k); this.camLook.lerp(this.goalLook, k); this.dirty = true; }
    if (this.falling.length) this.stepFalling(Math.min(dt, 0.03));
    const fixed = this.auto === false;
    if (this.dirty) { this.idle = 0; if (!fixed && this.dpr !== this.sharp.dpr) { this.dpr = this.sharp.dpr; this.resize(); } }
    else {
      this.run = 0; this.idle += dt; if (fixed || this.idle < 0.25 || this.dpr >= this.sharp.still) return false;
      this.dpr = this.sharp.still; this.resize();       // nothing moves: draw it once more with all the pixels
    }
    this.dirty = false;
    this.cam.position.copy(this.camPos); const flat = Math.hypot(this.camPos.x - this.camLook.x, this.camPos.z - this.camLook.z);
    this.cam.up.set(0, 1, 0); if (flat < 0.05) this.cam.up.set(this.cam.aspect > 1 ? 0 : 1, 0, this.cam.aspect > 1 ? -1 : 0);
    this.cam.lookAt(this.camLook);
    const near = this.camPos.y > 2.3 ? this.camPos.y - 1.9 : 0.03, top = this.camPos.y > 2.3;   // from above, look past lamps and beams
    if (near !== this.cam.near || top !== this.shifted) {
      this.cam.near = near; this.shifted = top; const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
      if (top && w < h) this.cam.setViewOffset(w, h, 26, 14, w, h); else this.cam.clearViewOffset(); this.cam.updateProjectionMatrix();
    }
    const lamps = this.camPos.y < 1.60 || Math.abs(this.camPos.z) > 0.9; for (const o of this.lampParts) o.visible = lamps; for (const o of this.lampGlow) o.visible = lamps;
    if (this.shadowDirty) { this.shadowDirty = false; this.renderShadows(); }
    this.r.render(this.scene, this.cam);
    if (this.idle === 0 && ++this.run > 1 && !fixed) this.sharp.frame(dt * 1000, t);       // dt is the time of the frame before
    return true;
  }

  // Screen point -> table coordinates on the plane through the ball centres.
  pick(px, py) {
    const b = this.canvas.getBoundingClientRect(); _n.set((px - b.left) / b.width * 2 - 1, 1 - (py - b.top) / b.height * 2);
    _ray.setFromCamera(_n, this.cam); const hit = _ray.ray.intersectPlane(_plane, _v); return hit ? { x: hit.x, y: -hit.z } : null;
  }
  project(x, y) { _v.set(x, BED + R, -y).project(this.cam); const b = this.canvas.getBoundingClientRect(); return { x: b.left + (_v.x + 1) / 2 * b.width, y: b.top + (1 - _v.y) / 2 * b.height }; }
}
const _q = new T.Quaternion(), _v = new T.Vector3(), _up = new T.Vector3(0, 1, 0), _n = new T.Vector2(), _ray = new T.Raycaster(), _plane = new T.Plane(new T.Vector3(0, 1, 0), -(BED + R));

// The numbers 1-15 in a 4 x 4 sheet, white on black.
function digitSheet() {
  const N = 256, cv = document.createElement('canvas'); cv.width = cv.height = N * 4; const g = cv.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, N * 4, N * 4); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 1; i < 16; i++) {
    const x = (i % 4 + 0.5) * N, y = ((i >> 2) + 0.5) * N; g.font = `700 ${i > 9 ? 124 : 148}px Rubik, Arial, sans-serif`; g.fillText(i, x, y + 8);
    if (i === 6 || i === 9) g.fillRect(x - 34, y + 64, 68, 12);
  }
  const t = new T.CanvasTexture(cv); t.anisotropy = 8; return t;
}
