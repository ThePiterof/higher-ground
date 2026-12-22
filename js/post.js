// Picture finishing: contact shading, sun shafts, bloom, film-style tone and grain.
import * as THREE from 'three';
import { SUN } from './sky.js';

const vert = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const DEPTH = `uniform sampler2D tDepth; uniform mat4 invProj; uniform vec2 px;
vec3 vpos(vec2 uv){ float d = texture2D(tDepth, uv).x; vec4 p = invProj * vec4(vec3(uv, d)*2.0-1.0, 1.0); return p.xyz/p.w; }`;
const shader = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader, uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, v]) => [k, { value: v }])), depthTest: false, depthWrite: false, blending: THREE.NoBlending });

const AO = `varying vec2 vUv; uniform float scale; ${DEPTH}
void main(){
  float raw = texture2D(tDepth, vUv).x; if (raw >= 0.99999) { gl_FragColor = vec4(1.0); return; }
  vec3 p = vpos(vUv);
  vec3 r = vpos(vUv+vec2(px.x,0.0))-p, l = p-vpos(vUv-vec2(px.x,0.0)), u = vpos(vUv+vec2(0.0,px.y))-p, d = p-vpos(vUv-vec2(0.0,px.y));
  vec3 n = normalize(cross(abs(r.z)<abs(l.z)?r:l, abs(u.z)<abs(d.z)?u:d));
  float ign = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(0.06711056,0.00583715))));
  float occ = 0.0, R = 0.75, sr = min(scale*R/-p.z, 0.16);
  for (int i=0;i<10;i++){
    float a = (float(i)+ign)*2.399963, q = sqrt((float(i)+0.5)/10.0);
    vec3 v = vpos(vUv + vec2(cos(a), sin(a)*px.y/px.x)*q*sr) - p;
    float d2 = dot(v,v); occ += max(0.0, dot(v,n)-0.012*-p.z*0.12-0.01)/(d2+0.012) * max(0.0, 1.0-d2/(R*R*2.2));
  }
  float ao = max(0.0, 1.0 - occ*0.17);
  gl_FragColor = vec4(vec3(mix(ao*ao, 1.0, smoothstep(40.0, 130.0, -p.z))), 1.0);
}`;
const AOBLUR = `varying vec2 vUv; uniform sampler2D tAO; ${DEPTH}
void main(){ float z = vpos(vUv).z, s = 0.0, w = 0.0;
  for (int y=-2;y<=1;y++) for (int x=-2;x<=1;x++){ vec2 q = vUv+(vec2(x,y)+0.5)*px; float k = exp(-abs(vpos(q).z-z)*5.0/max(1.0,-z*0.12)); s += texture2D(tAO,q).r*k; w += k; }
  gl_FragColor = vec4(vec3(w>0.001 ? s/w : 1.0), 1.0); }`;
const DOWN = `varying vec2 vUv; uniform sampler2D tex; uniform vec2 px; uniform float first;
vec3 g(vec2 o){ vec3 c = min(texture2D(tex, vUv+o*px).rgb, vec3(40.0)); if (first>0.5){ float l = max(c.r,max(c.g,c.b)); c *= smoothstep(0.9, 2.6, l); c /= 1.0+0.05*l; } return c; }
void main(){ vec3 c = g(vec2(0.0))*0.25; for(int i=0;i<4;i++){ float s = i<2?-1.0:1.0, t = (i==0||i==2)?-1.0:1.0; c += g(vec2(s,t))*0.1875; } gl_FragColor = vec4(c,1.0); }`;
const UP = `varying vec2 vUv; uniform sampler2D tex, base; uniform vec2 px; uniform float mixv;
void main(){ vec3 c = vec3(0.0); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ float w = (x==0?2.0:1.0)*(y==0?2.0:1.0)/16.0; c += texture2D(tex, vUv+vec2(x,y)*px).rgb*w; } gl_FragColor = vec4(texture2D(base,vUv).rgb + c*mixv, 1.0); }`;
const SHAFT = `varying vec2 vUv; uniform sampler2D tDepth; uniform vec3 sun; uniform float aspect;
void main(){ vec2 d = sun.xy - vUv; float ign = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(0.06711056,0.00583715)))), s = 0.0;
  for(int i=0;i<20;i++){ vec2 q = vUv + d*(float(i)+ign)/20.0*0.9; float sky = step(0.99999, texture2D(tDepth, clamp(q,0.0,1.0)).x); vec2 e = (q-sun.xy)*vec2(aspect,1.0); s += sky*exp(-dot(e,e)*7.0); }
  gl_FragColor = vec4(vec3(s/20.0*sun.z), 1.0); }`;
const FINAL = `varying vec2 vUv; uniform sampler2D tex, tAO, tBloom, tShaft; uniform float useAO, useShaft, time, blur, fade, drain, aspect;
vec3 aces(vec3 c){ const mat3 A=mat3(0.59719,0.07600,0.02840,0.35458,0.90834,0.13383,0.04823,0.01566,0.83777), B=mat3(1.60475,-0.10208,-0.00327,-0.53108,1.10813,-0.07276,-0.07367,-0.00605,1.07602);
  c = A*c; c = (c*(c+0.0245786)-0.000090537)/(c*(0.983729*c+0.4329510)+0.238081); return clamp(B*c,0.0,1.0); }
void main(){
  vec2 c = vUv-0.5; float r2 = dot(c*vec2(aspect,1.0)/max(aspect,1.0),c*vec2(aspect,1.0)/max(aspect,1.0))*4.0; vec3 col = texture2D(tex, vUv).rgb;
  float b = blur*smoothstep(0.18, 1.0, r2);
  if (b>0.002){ vec3 s = col; float ign = fract(52.98*fract(dot(gl_FragCoord.xy, vec2(0.0671,0.00584)))); for(int i=1;i<7;i++) s += texture2D(tex, vUv - c*b*(float(i)-ign)/6.0).rgb; col = s/7.0; }
  if (useAO>0.5) col *= mix(1.0, texture2D(tAO, vUv).r, 0.85);
  col += texture2D(tBloom, vUv).rgb*0.085;
  if (useShaft>0.5) col += vec3(1.0,0.58,0.28)*texture2D(tShaft, vUv).r*0.3;
  col = aces(col*0.92);
  float l = dot(col, vec3(0.2126,0.7152,0.0722));
  col = mix(vec3(l), col, 1.16 - drain*0.85); col += (1.0-smoothstep(0.0,0.42,l))*vec3(-0.004,0.002,0.012); col *= 1.0 - 0.3*smoothstep(0.35,1.5,r2) - drain*0.35*smoothstep(0.0,1.0,r2);
  col = mix(12.92*col, 1.055*pow(max(col,vec3(0.0)), vec3(1.0/2.4))-0.055, step(0.0031308, col));
  col += (fract(sin(dot(gl_FragCoord.xy+fract(time)*91.0, vec2(12.9898,78.233)))*43758.5453)-0.5)*0.013;
  gl_FragColor = vec4(col*(1.0-fade), 1.0); }`;

export class Post {
  constructor(renderer, scene, camera) {
    Object.assign(this, { r: renderer, scene, camera, ao: true, shafts: true, samples: 4, blur: 0, fade: 0, drain: 0 });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.qs = new THREE.Scene(); this.qs.add(this.quad); this.qc = new THREE.Camera();
    const M = () => new THREE.Matrix4(), v = () => new THREE.Vector2();
    this.m = {
      ao: shader(AO, { tDepth: null, invProj: M(), px: v(), scale: 1 }), blur: shader(AOBLUR, { tDepth: null, tAO: null, invProj: M(), px: v() }),
      down: shader(DOWN, { tex: null, px: v(), first: 0 }), up: shader(UP, { tex: null, base: null, px: v(), mixv: 1 }), shaft: shader(SHAFT, { tDepth: null, sun: new THREE.Vector3(), aspect: 1 }),
      final: shader(FINAL, { tex: null, tAO: null, tBloom: null, tShaft: null, useAO: 0, useShaft: 0, time: 0, blur: 0, fade: 0, drain: 0, aspect: 1 }),
    };
    this.targets = [];
  }
  setSize(w, h, scale) {
    for (const t of this.targets) t.dispose(); this.targets = [];
    w = Math.max(2, Math.round(w * scale)); h = Math.max(2, Math.round(h * scale)); this.w = w; this.h = h;
    const mk = (a, b, o = {}) => { const t = new THREE.WebGLRenderTarget(Math.max(1, a | 0), Math.max(1, b | 0), { type: THREE.HalfFloatType, depthBuffer: false, ...o }); this.targets.push(t); return t; };
    this.main = mk(w, h, { depthBuffer: true, samples: this.samples }); this.main.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    const u8 = { type: THREE.UnsignedByteType }; this.a0 = mk(w / 2, h / 2, u8); this.a1 = mk(w / 2, h / 2, u8); this.s0 = mk(w / 4, h / 4, u8);
    this.d = []; this.u = []; for (let i = 0, a = w / 2, b = h / 2; i < 6; i++, a /= 2, b /= 2) { this.d.push(mk(a, b)); this.u.push(mk(a, b)); }
  }
  pass(m, target) { this.quad.material = m; this.r.setRenderTarget(target); this.r.render(this.qs, this.qc); }
  render(time) {
    const { r, m, camera: cam } = this, D = this.main.depthTexture; cam.updateMatrixWorld();
    r.setRenderTarget(this.main); r.clear(); r.render(this.scene, cam);
    if (this.ao) {
      for (const k of ['ao', 'blur']) { const u = m[k].uniforms; u.tDepth.value = D; u.invProj.value.copy(cam.projectionMatrixInverse); u.px.value.set(2 / this.w, 2 / this.h); }
      m.ao.uniforms.scale.value = cam.projectionMatrix.elements[0] * 0.5; this.pass(m.ao, this.a0); m.blur.uniforms.tAO.value = this.a0.texture; this.pass(m.blur, this.a1);
    }
    let vis = 0; if (this.shafts) {
      const p = new THREE.Vector3().copy(cam.position).addScaledVector(SUN, 500).applyMatrix4(cam.matrixWorldInverse), z = -p.z / 500; p.applyMatrix4(cam.projectionMatrix); vis = Math.max(0, Math.min(1, (z - 0.15) / 0.5));
      if (vis > 0) { m.shaft.uniforms.sun.value.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5, vis); m.shaft.uniforms.tDepth.value = D; m.shaft.uniforms.aspect.value = this.w / this.h; this.pass(m.shaft, this.s0); }
    }
    let src = this.main; this.d.forEach((t, i) => { m.down.uniforms.tex.value = src.texture; m.down.uniforms.px.value.set(1 / src.width, 1 / src.height); m.down.uniforms.first.value = i ? 0 : 1; this.pass(m.down, t); src = t; });
    let up = this.d[5]; for (let i = 4; i >= 0; i--) { const u = m.up.uniforms; u.tex.value = up.texture; u.base.value = this.d[i].texture; u.px.value.set(1 / up.width, 1 / up.height); this.pass(m.up, this.u[i]); up = this.u[i]; }
    const u = m.final.uniforms; u.tex.value = this.main.texture; u.tAO.value = this.a1.texture; u.tBloom.value = up.texture; u.tShaft.value = this.s0.texture; u.useAO.value = +this.ao; u.useShaft.value = vis > 0 ? 1 : 0; u.time.value = time; u.blur.value = this.blur; u.fade.value = this.fade; u.drain.value = this.drain; u.aspect.value = this.w / this.h;
    this.pass(m.final, null);
  }
}
