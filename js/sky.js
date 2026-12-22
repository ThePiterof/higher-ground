// Golden-hour sky, matching haze for every material, and the sun with its shadow.
import * as THREE from 'three';

const el = 17 * Math.PI / 180, az = -48 * Math.PI / 180;      // sun height, and bearing from north (negative = west)
export const SUN = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
const f = x => x.toFixed(5), V = v => `vec3(${f(v.x)},${f(v.y)},${f(v.z)})`;

const HAZE = /* glsl */`
const vec3 SUN_DIR = ${V(SUN)};
vec3 hazeColor(vec3 d){
  float s = max(dot(normalize(vec3(d.x, d.y*0.6, d.z)), SUN_DIR), 0.0);
  float side = dot(normalize(d.xz+1e-5), normalize(SUN_DIR.xz))*0.5+0.5;
  vec3 c = mix(vec3(0.37,0.40,0.50), vec3(1.02,0.56,0.30), side*side);
  return c + vec3(1.5,0.70,0.24)*pow(s, 9.0)*0.55 + vec3(2.4,1.4,0.7)*pow(s, 60.0)*0.5;
}`;

// Replace Three's flat fog with haze that thickens near the streets and glows toward the sun.
THREE.ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG\n varying vec3 vHaze;\n#endif`;
THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG
  vec4 hz = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    hz = instanceMatrix * hz;
  #endif
  vHaze = (modelMatrix * hz).xyz;
#endif`;
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG\n uniform vec3 fogColor; uniform float fogDensity;\n varying vec3 vHaze;\n${HAZE}\n#endif`;
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  vec3 hv = vHaze - cameraPosition; float hd = length(hv); vec3 hdir = hv / max(hd, 1e-4);
  float dy = hv.y; float k = 0.034;
  float hInt = abs(dy) > 0.05 ? (exp(-k*cameraPosition.y) - exp(-k*vHaze.y)) / (k*dy) : exp(-k*cameraPosition.y);
  float ha = 1.0 - exp(-hd * (fogDensity + 0.0040*max(hInt, 0.0)));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeColor(hdir), clamp(ha, 0.0, 1.0));
#endif`;

const skyFrag = /* glsl */`
varying vec3 vDir; uniform float disc; uniform float time;
${HAZE}
float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float fb(vec2 p){ float a=0.5,s=0.0; mat2 m=mat2(1.6,1.2,-1.2,1.6); for(int i=0;i<6;i++){ s+=a*vn(p); p=m*p; a*=0.5; } return s; }
void main(){
  vec3 d = normalize(vDir); float y = max(d.y, 0.0);
  float s = max(dot(d, SUN_DIR), 0.0);
  vec3 zen = vec3(0.105,0.215,0.44), mid = vec3(0.36,0.47,0.62);
  vec3 c = mix(mid, zen, smoothstep(0.08, 0.75, y));
  c = mix(hazeColor(d), c, smoothstep(-0.02, 0.34, d.y));
  c += vec3(1.0,0.52,0.22)*pow(s, 6.0)*0.35;
  if (d.y > 0.015) {
    vec2 p = d.xz / (d.y + 0.12);
    float w = time * 0.004;
    float hi = smoothstep(0.46, 0.86, fb(p*vec2(0.55,1.5) + vec2(w, 3.0))) * 0.5;
    float q = fb(p*0.85 + vec2(w*1.6, 11.0)), low = smoothstep(0.53, 0.74, q);
    float lit = clamp((q - fb(p*0.85 + vec2(w*1.6, 11.0) + SUN_DIR.xz*0.16))*3.2 + 0.5, 0.0, 1.0);
    vec3 warm = vec3(1.55,0.93,0.58) + vec3(2.2,1.2,0.5)*pow(s, 5.0);
    vec3 cl = mix(vec3(0.42,0.40,0.50), warm, lit);
    float fade = smoothstep(0.015, 0.2, d.y);
    c = mix(c, warm*0.86, hi*fade*0.7);
    c = mix(c, cl, low*fade*0.85);
  }
  if (d.y < 0.0) c = mix(c, vec3(0.20,0.17,0.16), smoothstep(0.0, -0.35, d.y));
  c += disc * vec3(60.0,38.0,20.0) * smoothstep(0.99985, 0.99995, s);
  c += disc * vec3(3.0,1.7,0.8) * pow(s, 900.0);
  gl_FragColor = vec4(c, 1.0);
}`;

export function createSky(scene, renderer) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { disc: { value: 0 }, time: { value: 0 } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: skyFrag, side: THREE.BackSide, depthWrite: false, fog: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), mat);
  dome.frustumCulled = false; dome.renderOrder = -10;

  const env = new THREE.Scene(); env.add(dome);
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(env, 0, 0.1, 100).texture; pm.dispose();
  scene.environmentIntensity = 0.95;
  mat.uniforms.disc.value = 1; scene.add(dome);
  scene.fog = new THREE.FogExp2(0x000000, 0.00075);

  const sun = new THREE.DirectionalLight(new THREE.Color(1.0, 0.66, 0.38), 7.4);
  sun.castShadow = true; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.035; sun.shadow.radius = 1.6;
  const cam = sun.shadow.camera; cam.near = 1; cam.far = 420;
  scene.add(sun, sun.target);

  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), SUN).normalize(), up = new THREE.Vector3().crossVectors(SUN, right);
  let half = 60, map = 2048;
  return {
    sun, dome,
    quality(h, m) { half = h; map = m; cam.left = cam.bottom = -h; cam.right = cam.top = h; cam.updateProjectionMatrix(); sun.shadow.mapSize.set(m, m); sun.shadow.map?.dispose(); sun.shadow.map = null; },
    update(t, pos, dir) {
      mat.uniforms.time.value = t;
      // centre the shadow ahead of the view, snapped to whole shadow pixels so edges do not crawl
      const c = new THREE.Vector3(pos.x + dir.x * half * 0.62, pos.y, pos.z + dir.z * half * 0.62), px = half * 2 / map;
      const a = Math.round(c.dot(right) / px) * px, b = Math.round(c.dot(up) / px) * px, d = c.dot(SUN);
      sun.target.position.set(0, 0, 0).addScaledVector(right, a).addScaledVector(up, b).addScaledVector(SUN, d);
      sun.position.copy(sun.target.position).addScaledVector(SUN, 260);
      sun.target.updateMatrixWorld();
    },
  };
}
