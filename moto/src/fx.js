// Screen-space pass for contact shade and wet-road reflections (half size), plus rain.
import * as THREE from 'three';
export const PUD = `float pudAt(vec2 p){float a=texture2D(gravT,p*.0083).g+texture2D(gravT,p*.031+.37).r*.45;return smoothstep(.40,.56,a);}
  float wK(float w,float d){return w>.7?w:step(.01,w)*smoothstep(.72,1.,d);}`; // how wet a spot is: all over in rain and at night, only the puddles after a shower
export class ScreenFx {
  constructor(quad) { // quad: shared fullscreen scene {s, me, c}
    this.quad = quad; const o = { type: THREE.HalfFloatType, depthBuffer: false }; this.A = new THREE.WebGLRenderTarget(4, 4, o); this.B = new THREE.WebGLRenderTarget(4, 4, o); this.on = true; const vs = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}';
    this.m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: { t: { value: null }, d: { value: null }, gravT: { value: null }, iP: { value: new THREE.Matrix4() }, P: { value: new THREE.Matrix4() }, iV: { value: new THREE.Matrix4() }, V: { value: new THREE.Matrix4() }, wet: { value: 0 }, px: { value: new THREE.Vector2() }, tm: { value: 0 }, ao: { value: 1 } }, vertexShader: vs, fragmentShader: `
      uniform sampler2D t,d,gravT;uniform mat4 iP,P,iV,V;uniform float wet,tm,ao;uniform vec2 px;varying vec2 u;${PUD}
      vec3 vp(vec2 q){vec4 c=iP*vec4(vec3(q,texture2D(d,q).r)*2.-1.,1.);return c.xyz/c.w;}
      void main(){float z=texture2D(d,u).r;gl_FragColor=vec4(0.,0.,0.,1.);if(z>=.99999)return;vec3 p=vp(u);
        vec3 r1=vp(u+vec2(px.x,0.)),l1=vp(u-vec2(px.x,0.)),t1=vp(u+vec2(0.,px.y)),b1=vp(u-vec2(0.,px.y));vec3 dx=abs(r1.z-p.z)<abs(p.z-l1.z)?r1-p:p-l1,dy=abs(t1.z-p.z)<abs(p.z-b1.z)?t1-p:p-b1;vec3 n=normalize(cross(dx,dy));
        float ign=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        if(ao>.5&&-p.z<70.){float R=clamp(-p.z*.10,.28,1.5),sc=R*P[1][1]*.5/-p.z,o=0.;for(int i=0;i<9;i++){float f=(float(i)+ign)/9.,a=(float(i)*2.4+ign*6.283);vec2 q=u+vec2(cos(a)*P[0][0]/P[1][1],sin(a))*sc*f;vec3 v=vp(q)-p;float l2=dot(v,v);o+=max(0.,dot(v,n)-.012*-p.z*.12-.01)/(l2+.02)*R*smoothstep(R*R*2.2,0.,l2);}gl_FragColor.a=clamp(1.-o/9.*1.55,.25,1.);}
        if(wet>.01){vec3 wn=mat3(iV)*n,wp=(iV*vec4(p,1.)).xyz;if(wn.y>.93&&wp.y<1.&&-p.z<160.){float pd=pudAt(wp.xz);vec2 rp=(texture2D(gravT,wp.xz*.9).rg-.35)*mix(.10,.012,wet>.7?pd:wK(wet,pd));vec3 v=normalize(wp-iV[3].xyz),nn=normalize(vec3(rp.x,1.,rp.y)),r=reflect(v,nn);r.y=abs(r.y);
          float s=.25+ign*.25,hit=0.;vec2 q=u;for(int i=0;i<26;i++){vec4 c=P*V*vec4(wp+r*s,1.);if(c.w<=0.)break;vec3 k=c.xyz/c.w*.5+.5;if(k.x<0.||k.x>1.||k.y>1.||k.y<0.)break;float zz=-vp(k.xy).z,df=c.w-zz;if(df>0.&&df<max(.5,s*.32)){hit=1.;q=k.xy;break;}s*=1.24;}
          float fr=.04+.96*pow(1.-max(dot(-v,nn),0.),4.),e=smoothstep(0.,.08,min(min(q.x,1.-q.x),1.-q.y));float w=hit*e*(wet>.7?wet*mix(.45,1.,pd):mix(.13,1.,wK(wet,pd)))*clamp(fr*1.5+.05,0.,.9);gl_FragColor.rgb=min(texture2D(t,q).rgb,vec3(6.));gl_FragColor.rgb*=w;gl_FragColor.a*=1.-w;}}}` });
    // edge-aware blur; rgb is the reflection to add, alpha what remains of the picture under it
    this.b = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: { t: { value: this.A.texture }, d: { value: null }, px: { value: new THREE.Vector2() }, nf: { value: new THREE.Vector2(.08, 6000) } }, vertexShader: vs, fragmentShader: `uniform sampler2D t,d;uniform vec2 px,nf;varying vec2 u;float lz(vec2 q){float z=texture2D(d,q).r*2.-1.;return 2.*nf.x*nf.y/(nf.y+nf.x-z*(nf.y-nf.x));}
      void main(){float z=lz(u),W=0.;vec4 c=vec4(0.);for(int i=-2;i<2;i++)for(int j=-2;j<2;j++){vec2 q=u+(vec2(float(i),float(j))+.5)*px;float k=exp(-abs(lz(q)-z)*8./max(z*.25,1.))+1e-4;c+=texture2D(t,q)*k;W+=k;}gl_FragColor=c/W;}` });
  }
  size(w, h) { const a = Math.max(8, w >> 1), b = Math.max(8, h >> 1); this.A.setSize(a, b); this.B.setSize(a, b); }
  render(r, rt, cam, wet, gravT, t) { const { s, me, c } = this.quad, U = this.m.uniforms; U.t.value = rt.texture; U.d.value = this.b.uniforms.d.value = rt.depthTexture; U.gravT.value = gravT; U.iP.value.copy(cam.projectionMatrixInverse); U.P.value.copy(cam.projectionMatrix); U.iV.value.copy(cam.matrixWorld); U.V.value.copy(cam.matrixWorldInverse); U.wet.value = wet; U.px.value.set(1 / this.A.width, 1 / this.A.height); this.b.uniforms.px.value.copy(U.px.value); this.b.uniforms.nf.value.set(cam.near, cam.far); U.tm.value = t;
    me.material = this.m; r.setRenderTarget(this.A); r.render(s, c); me.material = this.b; r.setRenderTarget(this.B); r.render(s, c); return this.B.texture; }
}
export class Rain {
  constructor(low) { const n = low ? 900 : 2200, p = new Float32Array(n * 6), a = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const x = Math.random(), y = Math.random(), z = Math.random(); p.set([x, y, z, x, y, z], i * 6); a[i * 2 + 1] = 1; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('e', new THREE.BufferAttribute(a, 1));
    this.u = { t: { value: 0 }, c: { value: new THREE.Vector3() }, v: { value: new THREE.Vector3() } }; this.o = new THREE.LineSegments(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: this.u, vertexShader: 'attribute float e;uniform float t;uniform vec3 c,v;varying float a;void main(){vec3 b=vec3(26.,16.,26.),f=vec3(1.2,-15.,.6);vec3 p=position*b+f*t;p=c+mod(p-c,b)-b*.5;vec3 d=(f-v)*.022;p+=d*e;vec4 m=viewMatrix*vec4(p,1.);a=(1.-e*.7)*smoothstep(.6,2.5,-m.z)*smoothstep(14.,8.,-m.z);gl_Position=projectionMatrix*m;}', fragmentShader: 'varying float a;void main(){gl_FragColor=vec4(vec3(.75,.8,.86),a*.30);}' })); this.o.frustumCulled = false; this.o.renderOrder = 30; this.o.visible = false; }
  step(dt, cam, vx, vz, on) { this.o.visible = on; if (!on) return; this.u.t.value = (this.u.t.value + dt) % 500; this.u.c.value.copy(cam.position); this.u.v.value.set(vx, 0, vz); }
}
