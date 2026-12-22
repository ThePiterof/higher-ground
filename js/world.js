// Turns the level and city data into merged meshes, one per material.
import * as THREE from 'three';
import { makeSurface, makeFacade, SIZE, FACADES, SURFACES, canvasTexture, rnd, reseed } from './textures.js';
import { level, rampFrame } from './level.js';
import { city, streets, trees } from './citymap.js';

const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1], AX = [X, Y, Z];
const RED = [0.62, 0.085, 0.035], WHITE = [0.8, 0.78, 0.72], DARK = [0.12, 0.12, 0.13], YEL = [0.72, 0.4, 0.05], ONE = [1, 1, 1];
const lerp = (a, b, t) => a + (b - a) * t;

class Batch {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; }
  /** quad or triangle; winding is fixed up from the normal */
  face(pts, n, uvs, col) {
    const b = this.p.length / 3, [a, q, r] = pts;
    const e1 = [q[0] - a[0], q[1] - a[1], q[2] - a[2]], e2 = [r[0] - a[0], r[1] - a[1], r[2] - a[2]];
    const cx = e1[1] * e2[2] - e1[2] * e2[1], cy = e1[2] * e2[0] - e1[0] * e2[2], cz = e1[0] * e2[1] - e1[1] * e2[0];
    const nn = Array.isArray(n[0]) ? n : null, m = nn ? nn[0] : n, flip = cx * m[0] + cy * m[1] + cz * m[2] < 0;
    pts.forEach((p, k) => { this.p.push(...p); this.n.push(...(nn ? nn[k] : n)); this.u.push(...uvs[k]); this.c.push(...col); });
    const t = pts.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2];
    for (let k = 0; k < t.length; k += 3) this.i.push(b + t[k], b + t[k + (flip ? 2 : 1)], b + t[k + (flip ? 1 : 2)]);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i); g.computeBoundingSphere(); return g;
  }
}

/** Breaks up tiling with slow world-space variation and dirt. */
export function weather(mat, amount = 1) {
  mat.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      float wh(vec2 p){ p=fract(p*vec2(123.34,345.45)); p+=dot(p,p+34.345); return fract(p.x*p.y); }
      float wn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(wh(i),wh(i+vec2(1,0)),f.x),mix(wh(i+vec2(0,1)),wh(i+vec2(1,1)),f.x),f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec2 q = vHaze.xz + vHaze.y*vec2(0.7,0.4); float m = wn(q*0.13)*0.5 + wn(q*0.41+7.0)*0.3 + wn(q*1.7+3.0)*0.2;
        diffuseColor.rgb *= mix(1.0, mix(0.68, 1.2, m), ${amount.toFixed(2)}); }`);
  };
  mat.customProgramCacheKey = () => 'weather' + amount;
  return mat;
}

export async function buildVisuals(scene, tick) {
  const mats = {}, batches = {};
  const surf = {};
  let done = 0; const total = SURFACES.length + FACADES.length + 3;
  for (const k of SURFACES) { surf[k] = makeSurface(k); await tick(++done / total, 'Mixing materials'); }
  for (const k of SURFACES) {
    const s = surf[k];
    mats[k] = weather(new THREE.MeshStandardMaterial({ map: s.map, normalMap: s.normalMap, roughnessMap: s.orm, metalnessMap: s.orm, metalness: 1, roughness: 1, vertexColors: true }), ['skin', 'cloth'].includes(k) ? 0 : ['steel', 'paintmetal', 'louver'].includes(k) ? 0.6 : 1);
  }
  mats.gravel.normalScale.setScalar(1.2); mats.concrete.normalScale.setScalar(0.55);
  for (const k of FACADES) {
    const s = makeFacade(k);
    mats['f_' + k] = weather(new THREE.MeshStandardMaterial({ map: s.map, normalMap: s.normalMap, roughnessMap: s.orm, metalnessMap: s.orm, metalness: 1, roughness: 1, emissiveMap: s.emissiveMap, emissive: 0xffffff, emissiveIntensity: 1.0, vertexColors: true }), 0.7);
    await tick(++done / total, 'Raising buildings');
  }
  const plain = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
  mats.glass = plain({ roughness: 0.05, metalness: 0.7, color: 0x8fa3ad });
  mats.glow = new THREE.MeshBasicMaterial({ vertexColors: true });
  mats.flat = plain({ roughness: 0.8 });
  mats.gloss = plain({ roughness: 0.28, metalness: 0.3 });

  const B = k => batches[k] || (batches[k] = new Batch());
  const P = (e, y, n) => [e, y, -n];

  // ---- building blocks ----------------------------------------------------------------------------
  /** Box with chamfered edges. c, h, axes in world space. */
  function obox(k, c, h, ax, { col = ONE, b = 0, skip = '', turn = false, scale } = {}) {
    const g = B(k), S = scale || SIZE[k] || 1;
    b = Math.min(b, h[0] * 0.45, h[1] * 0.45, h[2] * 0.45);
    const at = (q) => [0, 1, 2].map(i => c[i] + ax[0][i] * q[0] + ax[1][i] * q[1] + ax[2][i] * q[2]);
    const loc = q => [0, 1, 2].map(i => q[i] + c[0] * ax[i][0] + c[1] * ax[i][1] + c[2] * ax[i][2]);
    const uv = (q, i) => { const l = loc(q); let u = i === 0 ? l[2] : l[0], v = i === 1 ? l[2] : l[1]; if (turn) [u, v] = [v, u]; return [u / S, v / S]; };
    for (let i = 0; i < 3; i++) for (const s of [-1, 1]) {
      if (skip.includes('xyz'[i] + (s < 0 ? '-' : '+'))) continue;
      const j = (i + 1) % 3, m = (i + 2) % 3, pts = [], uvs = [];
      for (const [a, d] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const q = [0, 0, 0]; q[i] = s * h[i]; q[j] = a * (h[j] - b); q[m] = d * (h[m] - b); pts.push(at(q)); uvs.push(uv(q, i)); }
      g.face(pts, ax[i].map(v => v * s), uvs, col);
    }
    if (!b) return;
    const lit = col.map(v => Math.min(1, v * 1.12));
    for (let i = 0; i < 3; i++) for (const s of [-1, 1]) for (const t of [-1, 1]) {
      const j = (i + 1) % 3, m = (i + 2) % 3, pts = [], uvs = [];
      for (const [side, z] of [[0, -1], [1, -1], [1, 1], [0, 1]]) { const q = [0, 0, 0]; q[i] = s * (h[i] - (side ? b : 0)); q[j] = t * (h[j] - (side ? 0 : b)); q[m] = z * (h[m] - b); pts.push(at(q)); uvs.push(uv(q, i)); }
      g.face(pts, [0, 1, 2].map(d => (ax[i][d] * s + ax[j][d] * t) * Math.SQRT1_2), uvs, lit);
    }
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
      const q = [[h[0], h[1] - b, h[2] - b], [h[0] - b, h[1], h[2] - b], [h[0] - b, h[1] - b, h[2]]].map(v => [v[0] * x, v[1] * y, v[2] * z]);
      g.face(q.map(at), [0, 1, 2].map(d => (ax[0][d] * x + ax[1][d] * y + ax[2][d] * z) / Math.sqrt(3)), q.map(v => uv(v, 0)), lit);
    }
  }
  const box = (k, e0, e1, n0, n1, y0, y1, o) => obox(k, [(e0 + e1) / 2, (y0 + y1) / 2, -(n0 + n1) / 2], [(e1 - e0) / 2, (y1 - y0) / 2, (n1 - n0) / 2], AX, o);
  /** Tube between two points [e,y,n]. */
  function rod(k, a, b, r0, r1 = r0, { col = ONE, seg = 8, caps = false, scale } = {}) {
    const A = P(...a), D = P(...b), S = scale || SIZE[k] || 1, d = [D[0] - A[0], D[1] - A[1], D[2] - A[2]], L = Math.hypot(...d) || 1e-6, w = d.map(v => v / L);
    const t = Math.abs(w[1]) > 0.9 ? X : Y; let u = [w[1] * t[2] - w[2] * t[1], w[2] * t[0] - w[0] * t[2], w[0] * t[1] - w[1] * t[0]]; const ul = Math.hypot(...u); u = u.map(v => v / ul);
    const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]], g = B(k);
    const dir = i => { const q = i / seg * Math.PI * 2; return [0, 1, 2].map(m => u[m] * Math.cos(q) + v[m] * Math.sin(q)); };
    const cu = Math.max(1, Math.round(Math.PI * 2 * r0 / S));
    for (let i = 0; i < seg; i++) {
      const p = dir(i), q = dir(i + 1);
      g.face([[0, 1, 2].map(m => A[m] + p[m] * r0), [0, 1, 2].map(m => A[m] + q[m] * r0), [0, 1, 2].map(m => D[m] + q[m] * r1), [0, 1, 2].map(m => D[m] + p[m] * r1)], [p, q, q, p], [[i / seg * cu, 0], [(i + 1) / seg * cu, 0], [(i + 1) / seg * cu, L / S], [i / seg * cu, L / S]], col);
      if (caps) for (const [c, r, s] of [[A, r0, -1], [D, r1, 1]]) if (r > 0.001) g.face([c, [0, 1, 2].map(m => c[m] + p[m] * r), [0, 1, 2].map(m => c[m] + q[m] * r)], w.map(x => x * s), [[0, 0], [0.1, 0], [0.1, 0.1]], col);
    }
  }
  /** Lattice mast between two heights/points, square section. */
  function truss(k, a, b, w, bay, r, col, r2 = r * 0.6) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d), t = d.map(v => v / L), up = Math.abs(t[1]) > 0.9;
    const u = up ? [1, 0, 0] : [0, 1, 0], v = up ? [0, 0, 1] : [t[2], 0, -t[0]], c = (s, i, j) => [0, 1, 2].map(m => a[m] + t[m] * s + (u[m] * i + v[m] * j) * w / 2);
    const Q = [[-1, -1], [1, -1], [1, 1], [-1, 1]], n = Math.max(1, Math.round(L / bay));
    for (const [i, j] of Q) rod(k, c(0, i, j), c(L, i, j), r, r, { col, seg: 6 });
    for (let s = 0; s < n; s++) for (let q = 0; q < 4; q++) { const [i, j] = Q[q], [i2, j2] = Q[(q + 1) % 4], z = (s & 1) ^ (q & 1); rod(k, c(L * s / n, z ? i : i2, z ? j : j2), c(L * (s + 1) / n, z ? i2 : i, z ? j2 : j), r2, r2, { col, seg: 4 }); }
  }

  // ---- buildings ----------------------------------------------------------------------------------
  const TINT = { brick: [[1, 1, 1], [0.85, 0.78, 0.76], [1.05, 0.92, 0.82], [0.72, 0.66, 0.66]], concrete: [[1, 1, 1], [0.86, 0.84, 0.82], [0.95, 0.9, 0.84]], plaster: [[1, 0.95, 0.88], [1, 0.82, 0.68], [0.9, 0.86, 0.86], [1, 0.9, 0.72], [0.82, 0.62, 0.52]], glass: [[1, 1, 1], [0.8, 0.92, 1]] };
  function shell(b, wall, tint, top) {
    const g = B('f_' + wall), { e0, e1, n0, n1, y0, y1 } = b, off = Math.floor(rnd() * 4) / 4;
    const side = (pa, pb, nrm, len) => {
      const bays = Math.max(1, Math.round(len / 3)), h = (y1 - y0) / 13.6, lift = 0.24 / 13.6;
      g.face([[pa[0], y0, pa[1]], [pb[0], y0, pb[1]], [pb[0], y1, pb[1]], [pa[0], y1, pa[1]]], nrm, [[off, lift - h], [off + bays / 4, lift - h], [off + bays / 4, lift], [off, lift]].map(q => [q[0], q[1] + 1]), tint);
    };
    side([e0, -n0], [e1, -n0], Z, e1 - e0); side([e1, -n1], [e0, -n1], [0, 0, -1], e1 - e0);
    side([e1, -n0], [e1, -n1], X, n1 - n0); side([e0, -n1], [e0, -n0], [-1, 0, 0], n1 - n0);
    const S = SIZE[top]; B(top).face([P(e0, y1, n0), P(e1, y1, n0), P(e1, y1, n1), P(e0, y1, n1)], Y, [[e0 / S, n0 / S], [e1 / S, n0 / S], [e1 / S, n1 / S], [e0 / S, n1 / S]], top === 'gravel' ? [0.92, 0.9, 0.88] : ONE);
  }
  function cornice(b, y, d, h, k, col) {
    for (const q of [[b.e0 - d, b.e1 + d, b.n0 - d, b.n0], [b.e0 - d, b.e1 + d, b.n1, b.n1 + d], [b.e0 - d, b.e0, b.n0, b.n1], [b.e1, b.e1 + d, b.n0, b.n1]]) box(k, ...q, y - h, y, { col, b: 0.03 });
  }
  const pick = a => a[rnd() * a.length | 0];

  // ---- things on roofs ----------------------------------------------------------------------------
  function fan(e, n, y, r) { rod('gloss', [e, y, n], [e, y + 0.12, n], r, r, { col: DARK, seg: 18 }); rod('gloss', [e, y + 0.03, n], [e, y + 0.04, n], r * 0.98, r * 0.98, { col: [0.03, 0.03, 0.03], seg: 18, caps: true }); for (let i = 0; i < 5; i++) { const a = i * 1.257; rod('gloss', [e, y + 0.07, n], [e + Math.cos(a) * r * 0.9, y + 0.07, n + Math.sin(a) * r * 0.9], 0.03, 0.09, { col: [0.3, 0.3, 0.3], seg: 4 }); } for (const q of [0.35, 0.65, 0.95]) for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, z = a + Math.PI / 8; rod('gloss', [e + Math.cos(a) * r * q, y + 0.13, n + Math.sin(a) * r * q], [e + Math.cos(z) * r * q, y + 0.13, n + Math.sin(z) * r * q], 0.008, 0.008, { col: [0.35, 0.35, 0.35], seg: 3 }); } }
  const draw = {
    building(s) {
      shell(s, s.wall, pick(TINT[s.wall]), s.top === 'metal' ? 'seam' : s.top === 'concrete' ? 'slabs' : s.top === 'tile' ? 'tile' : s.top);
      cornice(s, s.y1 + 0.01, 0.045, 0.42, s.wall === 'brick' ? 'concrete' : s.wall === 'glass' ? 'paintmetal' : 'plaster', s.wall === 'glass' ? [0.5, 0.52, 0.54] : [0.92, 0.9, 0.86]);
      if (s.mural) { box('brick', s.e0 - 0.02, s.e0 + 0.1, s.n0, s.n1, s.y1 - 16, s.y1, { col: [0.9, 0.86, 0.84] }); }
    },
    kerb: s => { box('concrete', s.e0, s.e1, s.n0, s.n1, s.y0, s.y1 - 0.04, { col: [0.85, 0.82, 0.78] }); box('steel', s.e0 - 0.03, s.e1 + 0.03, s.n0 - 0.03, s.n1 + 0.03, s.y1 - 0.05, s.y1, { col: [0.62, 0.6, 0.58], b: 0.012 }); },
    lowwall: s => { box('brick', s.e0 + 0.03, s.e1 - 0.03, s.n0 + 0.03, s.n1 - 0.03, s.y0, s.y1 - 0.08); box('paintmetal', s.e0 - 0.04, s.e1 + 0.04, s.n0 - 0.04, s.n1 + 0.04, s.y1 - 0.09, s.y1, { col: RED, b: 0.02 }); },
    ac: s => {
      const t = pick([[0.95, 0.93, 0.88], [0.8, 0.8, 0.78], [0.72, 0.76, 0.78]]), y = s.y0 + 0.14, w = s.e1 - s.e0, d = s.n1 - s.n0;
      for (const e of [s.e0 + 0.15, s.e1 - 0.15]) box('steel', e - 0.05, e + 0.05, s.n0, s.n1, s.y0, y);
      box('paintmetal', s.e0, s.e1, s.n0, s.n1, y, s.y1 - 0.02, { col: t, b: 0.03 }); box('paintmetal', s.e0 - 0.02, s.e1 + 0.02, s.n0 - 0.02, s.n1 + 0.02, s.y1 - 0.1, s.y1 - 0.02, { col: t.map(v => v * 0.8), b: 0.015 });
      for (const n of [s.n0 - 0.012, s.n1 - 0.008]) box('louver', s.e0 + 0.15, s.e1 - 0.15, n, n + 0.02, y + 0.15, s.y1 - 0.2, { col: t });
      for (const e of [s.e0 - 0.012, s.e1 - 0.008]) box('louver', e, e + 0.02, s.n0 + 0.15, s.n1 - 0.15, y + 0.15, s.y1 - 0.2, { col: t });
      const r = Math.min(w, d) * 0.36, long = Math.max(w, d), cnt = Math.max(1, Math.floor(long / (r * 2.6)));
      for (let i = 0; i < cnt; i++) { const q = (i + 0.5) / cnt; w > d ? fan(lerp(s.e0, s.e1, q), (s.n0 + s.n1) / 2, s.y1 - 0.02, r) : fan((s.e0 + s.e1) / 2, lerp(s.n0, s.n1, q), s.y1 - 0.02, r); }
    },
    duct: s => {
      const w = s.e1 - s.e0, d = s.n1 - s.n0, along = w > d, L = along ? w : d, n = Math.max(1, Math.round(L / 1.5)), f = 0.035;
      box('steel', s.e0, s.e1, s.n0, s.n1, s.y0, s.y1, { b: 0.03 });
      for (let i = 0; i <= n; i++) { const q = i / n * L; along ? box('steel', s.e0 + q - 0.03, s.e0 + q + 0.03, s.n0 - f, s.n1 + f, s.y0 - f, s.y1 + f, { col: [0.8, 0.8, 0.8] }) : box('steel', s.e0 - f, s.e1 + f, s.n0 + q - 0.03, s.n0 + q + 0.03, s.y0 - f, s.y1 + f, { col: [0.8, 0.8, 0.8] }); }
      if (!s.legs) return;
      const gy = s.y0 - 1.05, side = 0.04;                                       // red band marks "go under"
      for (const q of along ? [s.n0 - side, s.n1] : [s.e0 - side, s.e1]) along ? box('paintmetal', s.e0, s.e1, q, q + side, s.y0 - 0.03, s.y0 + 0.24, { col: RED }) : box('paintmetal', q, q + side, s.n0, s.n1, s.y0 - 0.03, s.y0 + 0.24, { col: RED });
      for (const q of [0.4, L - 0.4]) for (const z of [0.15, (along ? d : w) - 0.15]) { const e = along ? s.e0 + q : s.e0 + z, m = along ? s.n0 + z : s.n0 + q; rod('steel', [e, gy, m], [e, s.y0, m], 0.045, 0.045, { col: [0.7, 0.7, 0.7] }); box('steel', e - 0.12, e + 0.12, m - 0.12, m + 0.12, gy, gy + 0.02); }
    },
    shed: s => {
      const t = pick([[1, 0.9, 0.8], [0.95, 0.95, 0.95], [1, 0.8, 0.68]]); box('plaster', s.e0, s.e1, s.n0, s.n1, s.y0, s.y1 - 0.12, { col: t }); box('concrete', s.e0 - 0.18, s.e1 + 0.18, s.n0 - 0.18, s.n1 + 0.18, s.y1 - 0.14, s.y1, { col: [0.8, 0.78, 0.75], b: 0.03 });
      const c = (s.e0 + s.e1) / 2, m = (s.n0 + s.n1) / 2, D = [0.24, 0.32, 0.33], put = (k, a, z, y0, y1, o) => ({ s: () => box(k, c + a, c + z, s.n0 - o, s.n0 + 0.01, s.y0 + y0, s.y0 + y1, { col: k === 'glow' ? [2.6, 1.5, 0.7] : k === 'concrete' ? [0.7, 0.68, 0.65] : D }), n: () => box(k, c + a, c + z, s.n1 - 0.01, s.n1 + o, s.y0 + y0, s.y0 + y1, { col: D }), w: () => box(k, s.e0 - o, s.e0 + 0.01, m + a, m + z, s.y0 + y0, s.y0 + y1, { col: k === 'glow' ? [2.6, 1.5, 0.7] : D }), e: () => box(k, s.e1 - 0.01, s.e1 + o, m + a, m + z, s.y0 + y0, s.y0 + y1, { col: k === 'glow' ? [2.6, 1.5, 0.7] : D }) })[s.door]();
      put('paintmetal', -0.58, 0.58, 0, 2.22, 0.05); put('paintmetal', -0.5, 0.5, 0.04, 2.14, 0.075); put('gloss', 0.32, 0.4, 0.98, 1.02, 0.14); put('glow', -0.16, 0.16, 2.36, 2.46, 0.12);
    },
    skylight: s => {
      box('paintmetal', s.e0, s.e1, s.n0, s.n1, s.y0, s.y0 + 0.28, { col: [0.45, 0.47, 0.48] }); box('glass', s.e0 + 0.03, s.e1 - 0.03, s.n0 + 0.03, s.n1 - 0.03, s.y0 + 0.28, s.y1 - 0.02); box('glow', s.e0 + 0.06, s.e1 - 0.06, s.n0 + 0.024, s.n0 + 0.028, s.y0 + 0.34, s.y1 - 0.14, { col: [0.5, 0.29, 0.12] });
      const w = s.e1 - s.e0, d = s.n1 - s.n0, al = w > d, L = al ? w : d, n = Math.round(L / 1.1), b = 0.03;
      for (let i = 0; i <= n; i++) { const q = lerp(b, L - b, i / n); al ? box('paintmetal', s.e0 + q - b, s.e0 + q + b, s.n0, s.n1, s.y0 + 0.2, s.y1, { col: RED }) : box('paintmetal', s.e0, s.e1, s.n0 + q - b, s.n0 + q + b, s.y0 + 0.2, s.y1, { col: RED }); }
      for (const q of [0, 1]) al ? box('paintmetal', s.e0, s.e1, q ? s.n1 - 0.06 : s.n0, q ? s.n1 : s.n0 + 0.06, s.y1 - 0.07, s.y1, { col: RED }) : box('paintmetal', q ? s.e1 - 0.06 : s.e0, q ? s.e1 : s.e0 + 0.06, s.n0, s.n1, s.y1 - 0.07, s.y1, { col: RED });
    },
    tank: s => {
      const e = (s.e0 + s.e1) / 2, n = (s.n0 + s.n1) / 2, r = s.r, y = s.y0; box('wood', e - r * 0.95, e + r * 0.95, n - r * 0.95, n + r * 0.95, y - 0.16, y, { col: [0.7, 0.65, 0.6] });
      rod('wood', [e, y, n], [e, s.y1, n], r, r * 0.97, { seg: 28, col: [0.72, 0.6, 0.52] }); for (let i = 0; i < 7; i++) { const q = y + 0.15 + i * (s.y1 - y - 0.3) / 6; rod('steel', [e, q, n], [e, q + 0.05, n], r + 0.018, r + 0.018, { seg: 28, col: [0.45, 0.42, 0.4] }); }
      rod('steel', [e, s.y1, n], [e, s.y1 + 1.0, n], r * 1.08, 0.05, { seg: 28, col: [0.62, 0.6, 0.58] }); const q = r * 0.7, b = y - 2.6; for (const [a, z, c, d] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) { rod('steel', [e + a * q, b + 0.1, n + z * q], [e + c * q, y - 0.2, n + d * q], 0.025); rod('steel', [e + c * q, b + 0.1, n + d * q], [e + a * q, y - 0.2, n + z * q], 0.025); }
      rod('steel', [e, b, n], [e, y, n], 0.09);
    },
    leg: s => box('paintmetal', s.e0, s.e1, s.n0, s.n1, s.y0, s.y1, { col: [0.36, 0.3, 0.27] }),
    girder: s => {
      const al = s.e1 - s.e0 > s.n1 - s.n0; box('steel', s.e0, s.e1, s.n0, s.n1, s.y1 - 0.06, s.y1, { col: [0.75, 0.72, 0.7] });
      for (const q of [0, 1]) { const w = 0.16; al ? box('paintmetal', s.e0, s.e1, q ? s.n1 - w : s.n0, q ? s.n1 : s.n0 + w, s.y0, s.y1 + 0.02, { col: RED, b: 0.015 }) : box('paintmetal', q ? s.e1 - w : s.e0, q ? s.e1 : s.e0 + w, s.n0, s.n1, s.y0, s.y1 + 0.02, { col: RED, b: 0.015 }); }
      const c = al ? (s.n0 + s.n1) / 2 : (s.e0 + s.e1) / 2, a = al ? s.e0 : s.n0, z = al ? s.e1 : s.n1, y = s.y0 - 0.6; al ? truss('paintmetal', [a, y, c], [z, y, c], 1.1, 1.5, 0.05, [0.4, 0.12, 0.08]) : truss('paintmetal', [c, y, a], [c, y, z], 1.1, 1.5, 0.05, [0.4, 0.12, 0.08]);
    },
    jib: s => {
      const c = (s.e0 + s.e1) / 2, w = s.e1 - s.e0; box('steel', s.e0 + 0.1, s.e1 - 0.1, s.n0, s.n1, s.y1 - 0.05, s.y1, { col: [0.7, 0.68, 0.62] }); for (const e of [s.e0 + 0.05, s.e1 - 0.05]) rod('paintmetal', [e, s.y1 - 0.04, s.n0], [e, s.y1 - 0.04, s.n1], 0.06, 0.06, { col: YEL });
      truss('paintmetal', [c, s.y0 - 0.1, s.n0], [c, s.y0 - 0.1, s.n1 + 0.2], w * 0.92, 1.3, 0.05, YEL); for (const n of [228, 242]) truss('paintmetal', [c, 0, n], [c, s.y0 - 0.6, n], 1.5, 1.8, 0.07, YEL);
    },
    trolley: s => { box('paintmetal', s.e0, s.e1, s.n0, s.n1, s.y0 + 0.08, s.y1, { col: YEL, b: 0.05 }); box('paintmetal', s.e0 - 0.02, s.e1 + 0.02, s.n0 - 0.02, s.n1 + 0.02, s.y1 - 0.14, s.y1, { col: RED, b: 0.02 }); box('louver', s.e0 + 0.2, s.e1 - 0.2, s.n0 - 0.02, s.n0 + 0.02, s.y0 + 0.4, s.y1 - 0.4, { col: YEL }); },
    billboard: s => {
      box('paintmetal', s.e0, s.e1, s.n0, s.n1, s.y0, s.y1, { col: [0.5, 0.52, 0.54], b: 0.04 }); poster(s.e0 + 0.3, s.e1 - 0.3, s.n0 - 0.012, s.y0 + 0.5, s.y1 - 0.5);
      for (const e of [s.e0 + 2.4, s.e1 - 2.4]) truss('paintmetal', [e, 0, s.n1 + 1], [e, s.y1, s.n1 + 1], 1.3, 1.8, 0.07, [0.38, 0.4, 0.42]);
      for (const q of [0.15, 0.4, 0.65, 0.9]) { const e = lerp(s.e0, s.e1, q); rod('steel', [e, s.y1, s.n0], [e, s.y1 + 0.5, s.n0 - 1.1], 0.03); box('gloss', e - 0.22, e + 0.22, s.n0 - 1.3, s.n0 - 1.0, s.y1 + 0.42, s.y1 + 0.52, { col: DARK }); }
    },
    hoarding: s => {
      box('ply', s.e0, s.e1, s.n0, s.n1, s.y0, s.y1, { col: [0.95, 0.9, 0.84] }); const back = s.face === 'e' ? s.e0 - 0.9 : s.e1 + 0.9, wall = s.face === 'e' ? s.e0 : s.e1, front = s.face === 'e' ? s.e1 : s.e0 - 0.02;
      for (let n = s.n0; n <= s.n1 + 0.01; n += (s.n1 - s.n0) / Math.round((s.n1 - s.n0) / 2.4)) { for (const e of [back, back + (wall - back) * 0.85]) rod('steel', [e, 0, n], [e, s.y1 + 0.6, n], 0.045, 0.045, { seg: 6 }); for (let y = s.y1 - 1; y > 4; y -= 2.2) rod('steel', [back, y, n], [wall, y, n], 0.035, 0.035, { seg: 5 }); }
      for (let y = s.y1 - 1; y > 4; y -= 2.2) rod('steel', [back, y, s.n0], [back, y, s.n1], 0.035, 0.035, { seg: 5 }); box('paintmetal', front, front + 0.02, s.n0, s.n1, s.y0 + 4.2, s.y0 + 4.5, { col: RED });
    },
    slab: s => { box('concrete', s.e0, s.e1, s.n0, s.n1, s.y0, s.y1, { col: [0.95, 0.93, 0.9] }); },
    column: s => { box('concrete', s.e0, s.e1, s.n0, s.n1, s.y0, s.y1, { b: 0.025 }); if (s.stub) for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 1], [0, -1]]) { const e = (s.e0 + s.e1) / 2 + a * 0.2, n = (s.n0 + s.n1) / 2 + b * 0.2; rod('paintmetal', [e, s.y1, n], [e + (rnd() - 0.5) * 0.12, s.y1 + 0.9 + rnd() * 0.3, n + (rnd() - 0.5) * 0.12], 0.014, 0.014, { col: [0.36, 0.17, 0.09], seg: 5 }); } },
    formwork: s => { box('ply', s.e0, s.e1, s.n0, s.n1, s.y0, s.y1); const al = s.e1 - s.e0 > s.n1 - s.n0, L = al ? s.e1 - s.e0 : s.n1 - s.n0; for (let q = 0.3; q < L; q += 1.2) al ? box('wood', s.e0 + q, s.e0 + q + 0.09, s.n1, s.n1 + 0.09, s.y0, s.y1) : box('wood', s.e1, s.e1 + 0.09, s.n0 + q, s.n0 + q + 0.09, s.y0, s.y1); },
    beam: s => { box('paintmetal', s.e0, s.e1, s.n0, s.n1, s.y0, s.y1, { col: RED, b: 0.02 }); for (let i = 0; i < 7; i++) { const e = s.e0 + 0.4 + i * 0.72; box('paintmetal', e, e + 0.32, s.n0 - 0.008, s.n1 + 0.008, s.y0 - 0.008, s.y0 + 0.2, { col: WHITE }); } },
    bricks: s => { box('wood', s.e0, s.e1, s.n0, s.n1, s.y0, s.y0 + 0.12); box('brick', s.e0 + 0.04, s.e1 - 0.04, s.n0 + 0.04, s.n1 - 0.04, s.y0 + 0.12, s.y1, { col: [1.1, 0.95, 0.86] }); for (const q of [0.25, 0.75]) { const e = lerp(s.e0, s.e1, q); box('paintmetal', e - 0.03, e + 0.03, s.n0 + 0.03, s.n1 - 0.03, s.y0 + 0.1, s.y1 + 0.01, { col: RED }); } },
    scaffold: s => {
      box('wood', s.e0, s.e1, s.n0, s.n1, s.y1 - 0.06, s.y1); box('paintmetal', s.e1 - 0.05, s.e1, s.n0, s.n1, s.y0, s.y1, { col: RED });
      for (const e of [s.e0 + 0.15, s.e1 - 0.15]) for (const n of [s.n0 + 0.1, (s.n0 + s.n1) / 2, s.n1 - 0.1]) { rod('steel', [e, 0, n], [e, s.y0, n], 0.05, 0.05, { seg: 6 }); }
      for (let y = s.y0 - 2; y > 2; y -= 2) { for (const n of [s.n0 + 0.1, s.n1 - 0.1]) rod('steel', [s.e0, y, n], [s.e1, y, n], 0.035, 0.035, { seg: 5 }); for (const e of [s.e0 + 0.15, s.e1 - 0.15]) rod('steel', [e, y, s.n0], [e, y, s.n1], 0.035, 0.035, { seg: 5 }); if (y > 20) box('wood', s.e0, s.e1, s.n0, s.n1, y, y + 0.05); }
    },
    skybridge: s => {
      box('steel', s.e0, s.e1, s.n0, s.n1, s.y1 - 0.22, s.y1, { col: [0.72, 0.72, 0.72], b: 0.03 }); box('concrete', s.e0, s.e1, s.n0, s.n1, s.y0, s.y0 + 0.4); box('glass', s.e0, s.e1, s.n0 + 0.1, s.n1 - 0.1, s.y0 + 0.4, s.y1 - 0.2);
      box('glow', s.e0, s.e1, s.n0 + 0.09, s.n0 + 0.095, s.y1 - 0.55, s.y1 - 0.45, { col: [1.9, 1.2, 0.65] }); for (let e = s.e0; e <= s.e1; e += 1.6) for (const n of [s.n0 + 0.02, s.n1 - 0.1]) box('paintmetal', e - 0.05, e + 0.05, n, n + 0.08, s.y0 + 0.4, s.y1 - 0.2, { col: [0.5, 0.52, 0.54] });
      for (const n of [s.n0, s.n1 - 0.12]) box('paintmetal', s.e0, s.e1, n, n + 0.12, s.y1 - 0.02, s.y1 + 0.03, { col: RED });
    },
    sawface: s => { box('glass', s.e0 - 0.01, s.e0 + 0.02, s.n0, s.n1, s.y0 + 0.4, s.y1 - 0.2); box('concrete', s.e0, s.e1, s.n0, s.n1, s.y0, s.y1); for (let n = s.n0; n <= s.n1 + 0.01; n += 1.5) box('paintmetal', s.e0 - 0.05, s.e0, n - 0.04, n + 0.04, s.y0 + 0.3, s.y1, { col: [0.42, 0.44, 0.45] }); box('paintmetal', s.e0 - 0.06, s.e1 + 0.1, s.n0, s.n1, s.y1 - 0.1, s.y1 + 0.01, { col: RED }); },
    ramp: s => {
      const f = rampFrame(s), v = o => [o.x, o.y, o.z], metal = s.look === 'metal'; obox(metal ? 'seam' : 'wood', v(f.c), [f.h.x, f.h.y, f.h.z], f.axes.map(v), { turn: !metal });
      if (s.solid) { for (const n of [s.b0, s.b1]) B('brick').face([P(s.a0, s.y0, n), P(s.a1, s.y0, n), P(s.a1, s.y1 - 0.05, n)], [0, 0, n === s.b0 ? 1 : -1], [[s.a0 / 1.92, s.y0 / 1.92], [s.a1 / 1.92, s.y0 / 1.92], [s.a1 / 1.92, s.y1 / 1.92]], ONE); return; }
      const n = Math.ceil(Math.abs(s.a1 - s.a0) / 1.6); for (let i = 1; i <= n; i++) { const q = i / n - 0.03, a = lerp(s.a0, s.a1, q), y = lerp(s.y0, s.y1, q) - 0.2; for (const b of [s.b0 + 0.12, s.b1 - 0.12]) { const p = s.axis === 'n' ? [b, a] : [a, b]; if (y > s.y0) rod('steel', [p[0], s.y0, p[1]], [p[0], y, p[1]], 0.04, 0.04, { seg: 6 }); } }
      for (const b of [s.b0, s.b1]) { const A = s.axis === 'n' ? [b, s.y0 - 0.02, s.a0] : [s.a0, s.y0 - 0.02, b], D = s.axis === 'n' ? [b, s.y1 - 0.02, s.a1] : [s.a1, s.y1 - 0.02, b]; rod('paintmetal', A, D, 0.045, 0.045, { col: RED, seg: 6 }); }
    },
  };
  const deco = {
    antenna(d) { const { e, n, y } = d; rod('steel', [e, y, n], [e, y + 4, n], 0.03, 0.02); for (let i = 0; i < 6; i++) { const w = 0.7 - i * 0.07; rod('steel', [e - w, y + 2.6 + i * 0.22, n], [e + w, y + 2.6 + i * 0.22, n], 0.01, 0.01, { seg: 4 }); } for (const [a, b] of [[1.1, 0.4], [-0.9, 0.8], [0, -1.2]]) rod('gloss', [e + a, y, n + b], [e, y + 2.2, n], 0.006, 0.006, { col: DARK, seg: 3 }); },
    vent(d) { const { e, n, y } = d; rod('steel', [e, y, n], [e, y + 0.62, n], 0.17); rod('steel', [e, y + 0.6, n], [e, y + 0.72, n], 0.17, 0.3, { seg: 14 }); for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283; rod('steel', [e + Math.cos(a) * 0.3, y + 0.7, n + Math.sin(a) * 0.3], [e + Math.cos(a + 0.3) * 0.24, y + 1.0, n + Math.sin(a + 0.3) * 0.24], 0.03, 0.02, { seg: 4 }); } rod('steel', [e, y + 0.98, n], [e, y + 1.1, n], 0.27, 0.04, { seg: 14 }); rod('paintmetal', [e, y, n], [e, y + 0.03, n], 0.32, 0.3, { seg: 14, caps: true, col: [0.2, 0.2, 0.2] }); },
    dish(d) { const { e, n, y } = d; rod('steel', [e, y, n], [e, y + 0.95, n], 0.045); const c = [e, y + 1.05, n], t = [-0.5, 0.55, -0.67], r = 6; for (let i = 0; i < r; i++) { const a = i / r, b = (i + 1) / r, at = q => [0, 1, 2].map(m => c[m] + t[m] * q * q * 0.18); rod('paintmetal', at(a), at(b), a * 0.55 + 0.001, b * 0.55, { seg: 20, col: [0.95, 0.94, 0.9] }); rod('paintmetal', at(b), at(a).map((v, m) => v - t[m] * 0.012), b * 0.55, a * 0.55 + 0.001, { seg: 20, col: [0.6, 0.6, 0.58] }); } rod('steel', c, [0, 1, 2].map(m => c[m] + t[m] * 0.55), 0.012); },
    stack(d) { const { e, n, y } = d; rod('brick', [e, y, n], [e, y + 9, n], 0.85, 0.66, { seg: 20 }); rod('concrete', [e, y + 8.8, n], [e, y + 9.2, n], 0.76, 0.78, { seg: 20, caps: true }); for (const q of [2, 4.5, 7]) rod('steel', [e, y + q, n], [e, y + q + 0.08, n], 0.86 - q * 0.02, 0.86 - q * 0.02, { seg: 20, col: [0.4, 0.36, 0.33] }); },
    laundry(d) {
      const al = d.axis === 'e', L = d.len, at = (q, y) => al ? [d.e + q, d.y + y, d.n] : [d.e, d.y + y, d.n + q]; for (const q of [-L / 2, L / 2]) rod('steel', at(q, 0), at(q, 2.05), 0.035); rod('gloss', at(-L / 2, 2), at(L / 2, 2), 0.006, 0.006, { col: [0.7, 0.7, 0.66], seg: 3 });
      for (let q = -L / 2 + 0.3; q < L / 2 - 0.7;) { const w = 0.5 + rnd() * 0.6, h = 0.7 + rnd() * 0.6; cloths.push({ a: at(q, 1.98), b: at(q + w, 1.98), h, col: pick([[0.85, 0.84, 0.8], [0.3, 0.4, 0.55], [0.7, 0.3, 0.22], [0.75, 0.62, 0.4], [0.42, 0.5, 0.44]]) }); q += w + 0.12; }
    },
    crane(d) { const { e, n, h } = d; truss('paintmetal', [e, 0, n], [e, h, n], 2, 2.4, 0.09, YEL); truss('paintmetal', [e, h - 4, n + 14], [e, h - 4, n - 46], 1.5, 2, 0.07, YEL); rod('paintmetal', [e, h, n], [e, h + 6, n], 0.5, 0.1, { col: YEL, seg: 4 }); for (const q of [13, -40, -22]) rod('gloss', [e, h + 6, n], [e, h - 3.2, n + q], 0.03, 0.03, { col: DARK, seg: 4 }); box('concrete', e - 1.2, e + 1.2, n + 10.5, n + 13.5, h - 7, h - 4.5); box('glass', e + 1.1, e + 2.7, n - 1.4, n + 0.8, h - 6.6, h - 4.2); rod('gloss', [e, h - 5, n - 32], [e, 50, n - 32], 0.025, 0.025, { col: DARK, seg: 4 }); box('paintmetal', e - 0.3, e + 0.3, n - 32.3, n - 31.7, 49, 50, { col: RED }); },
    sign(d) { signs.push(d); for (const q of [-5, 0, 5]) { rod('steel', [d.e + q, d.y, d.n], [d.e + q, d.y + 4.8, d.n], 0.06); rod('steel', [d.e + q, d.y, d.n - 1.3], [d.e + q, d.y + 3.4, d.n], 0.04); } for (const y of [1.6, 4.6]) rod('steel', [d.e - 6, d.y + y, d.n], [d.e + 6, d.y + y, d.n], 0.05); },
    helipad() {},
  };
  const cloths = [], signs = [], posters = [];
  function poster(e0, e1, n, y0, y1) { posters.push({ e0, e1, n, y0, y1 }); }

  // ---- assemble the route --------------------------------------------------------------------------
  reseed(4242);
  for (const s of level.solids) draw[s.kind](s);
  for (const d of level.decor) deco[d.kind](d);
  await tick(++done / total, 'Filling the city');

  // ---- the city around it --------------------------------------------------------------------------
  const G = 1000, S8 = SIZE.asphalt;
  B('slabs').face([P(-G, 0, -G), P(G, 0, -G), P(G, 0, G * 1.4), P(-G, 0, G * 1.4)], Y, [[-G / 6, -G / 6], [G / 6, -G / 6], [G / 6, G * 1.4 / 6], [-G / 6, G * 1.4 / 6]], [0.62, 0.6, 0.58]);
  streets.forEach((t, k) => {
    const strip = (o0, o1, a, b, y, mat, col) => { const q = t.axis === 'n' ? [P(o0, y, a), P(o1, y, a), P(o1, y, b), P(o0, y, b)] : [P(a, y, o0), P(b, y, o0), P(b, y, o1), P(a, y, o1)]; B(mat).face(q, Y, q.map(p => [p[0] / S8, p[2] / S8]), col); };
    strip(t.pos - t.w / 2, t.pos + t.w / 2, t.a, t.b, 0.03 + k * 0.006, 'asphalt', ONE);
    for (let a = t.a; a < t.b; a += 7) strip(t.pos - 0.09, t.pos + 0.09, a, a + 3.2, 0.13, 'flat', [0.72, 0.7, 0.62]);
    for (const q of [-1, 1]) strip(t.pos + q * (t.w / 2 - 2.3) - 0.06, t.pos + q * (t.w / 2 - 2.3) + 0.06, t.a, t.b, 0.13, 'flat', [0.6, 0.58, 0.54]);
    for (const c of streets) if (c.axis !== t.axis && c.pos > t.a && c.pos < t.b) for (const q of [-1, 1]) for (let o = -t.w / 2 + 0.6; o < t.w / 2; o += 1.1) strip(t.pos + o, t.pos + o + 0.55, c.pos + q * (c.w / 2 + 1.4) - 1.3, c.pos + q * (c.w / 2 + 1.4) + 1.3, 0.14, 'flat', [0.74, 0.72, 0.66]);
  });
  for (const b of city) {
    const top = pick(['gravel', 'tar', 'tar', 'slabs']); shell(b, b.wall, pick(TINT[b.wall]), top);
    const near = b.near < 130; if (near) cornice(b, b.y1 + 0.35, 0.12, 0.75, 'concrete', [0.85, 0.83, 0.8]);
    else { const s = 1.4; box('concrete', b.e0 + s, b.e1 - s, b.n0 + s, b.n1 - s, b.y1, b.y1 + 1.4, { skip: 'y-' }); }
    const w = b.e1 - b.e0, d = b.n1 - b.n0, y = b.y1;
    if (y > 58) { box('concrete', b.e0 + w * 0.2, b.e1 - w * 0.2, b.n0 + d * 0.2, b.n1 - d * 0.2, y, y + 4 + rnd() * 5, { skip: 'y-' }); if (rnd() < 0.5) rod('steel', [b.e0 + w / 2, y, b.n0 + d / 2], [b.e0 + w / 2, y + 18 + rnd() * 12, b.n0 + d / 2], 0.25, 0.05, { seg: 5 }); }
    else if (near) for (let i = 0; i < 3; i++) {
      const e = b.e0 + 2.5 + rnd() * (w - 5), n = b.n0 + 2.5 + rnd() * (d - 5), r = rnd();
      if (r < 0.4) box('paintmetal', e - 1, e + 1, n - 0.8, n + 0.8, y, y + 1.2, { col: [0.75, 0.75, 0.72] }); else if (r < 0.6) box('plaster', e - 1.8, e + 1.8, n - 1.6, n + 1.6, y, y + 2.7, { col: [0.95, 0.85, 0.75] });
      else if (r < 0.75) draw.tank({ e0: e - 1.2, e1: e + 1.2, n0: n - 1.2, n1: n + 1.2, y0: y + 2.6, y1: y + 5.4, r: 1.4 }); else if (r < 0.9) box('steel', e - 0.5, e + 0.5, b.n0 + 1, b.n1 - 1, y + 0.3, y + 1.0);
    }
  }
  await tick(++done / total, 'Filling the city');

  for (const [k, b] of Object.entries(batches)) {
    const m = new THREE.Mesh(b.geometry(), mats[k]); m.castShadow = m.receiveShadow = k !== 'glow'; m.matrixAutoUpdate = false; m.name = k; scene.add(m);
  }

  // ---- decals, signs, cloth --------------------------------------------------------------------------
  const decal = (t, o = {}) => new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, roughness: 0.7, ...o });
  const wear = (g, w, h, n) => { g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < n; i++) { g.fillStyle = `rgba(0,0,0,${rnd() * 0.5})`; const r = 1 + rnd() * rnd() * 22; g.beginPath(); g.ellipse(rnd() * w, rnd() * h, r, r * (0.2 + rnd()), rnd() * 3, 0, 7); g.fill(); } g.globalCompositeOperation = 'source-over'; };
  const padTex = canvasTexture(512, 256, (g, w, h) => { g.fillStyle = 'rgba(190,38,18,0.92)'; g.fillRect(6, 6, w - 12, h - 12); wear(g, w, h, 520); });
  const flatQuad = (e0, e1, n0, n1, y, mat) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(e1 - e0, n1 - n0), mat); m.rotation.x = -Math.PI / 2; m.position.set((e0 + e1) / 2, y, -(n0 + n1) / 2); m.receiveShadow = true; scene.add(m); return m; };
  const padMat = decal(padTex); for (const p of level.pads) flatQuad(p.e0, p.e1, p.n0, p.n1, p.y + 0.012, padMat);
  const heli = level.decor.find(d => d.kind === 'helipad');
  flatQuad(heli.e - heli.r, heli.e + heli.r, heli.n - heli.r, heli.n + heli.r, heli.y + 0.012, decal(canvasTexture(1024, 1024, (g, w) => { const c = w / 2; g.lineWidth = 34; g.strokeStyle = 'rgba(236,230,216,0.95)'; g.beginPath(); g.arc(c, c, c - 40, 0, 7); g.stroke(); g.lineWidth = 16; g.strokeStyle = 'rgba(190,38,18,0.95)'; g.beginPath(); g.arc(c, c, c - 88, 0, 7); g.stroke(); g.fillStyle = 'rgba(236,230,216,0.95)'; g.fillRect(c - 190, c - 230, 84, 460); g.fillRect(c + 106, c - 230, 84, 460); g.fillRect(c - 110, c - 42, 220, 84); wear(g, w, w, 900); })));
  for (const p of posters) {
    const t = canvasTexture(1408, 896, (g, w, h) => {
      const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, '#0f5e6b'); s.addColorStop(0.62, '#e9a25a'); s.addColorStop(1, '#d9572f'); g.fillStyle = s; g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffe3b0'; g.beginPath(); g.arc(w * 0.74, h * 0.56, 150, 0, 7); g.fill(); g.fillStyle = '#123a44'; for (let i = 0; i < 24; i++) { const bw = 40 + rnd() * 60, bh = 120 + rnd() * 260; g.fillRect(i * 62 - 10, h - bh, bw, bh); }
      g.fillStyle = '#fff4df'; g.font = '800 190px "Arial Narrow", Arial, sans-serif'; g.fillText('HIGHER', 70, 250); g.fillText('GROUND', 70, 430); g.font = '500 54px Arial, sans-serif'; g.fillText('Rooftop season is open', 80, 520);
      g.globalAlpha = 0.12; g.fillStyle = '#000'; for (let i = 0; i < 6; i++) g.fillRect(i * w / 6, 0, 2, h); for (let i = 0; i < 70; i++) { const x = rnd() * w; g.fillRect(x, 0, 1 + rnd() * 5, h * rnd()); }
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(p.e1 - p.e0, p.y1 - p.y0), new THREE.MeshStandardMaterial({ map: t, roughness: 0.55 })); m.position.set((p.e0 + p.e1) / 2, (p.y0 + p.y1) / 2, -p.n); m.receiveShadow = true; scene.add(m);
  }
  for (const d of signs) {
    const t = canvasTexture(1024, 256, (g, w, h) => { g.clearRect(0, 0, w, h); g.font = '700 220px Georgia, serif'; g.textAlign = 'center'; g.fillStyle = '#ff5a2a'; g.fillText('HOTEL', w / 2, 205); });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(12, 3), new THREE.MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide })); m.material.color.setRGB(2.4, 1.5, 1.2); m.position.set(d.e, d.y + 3.1, -d.n); scene.add(m);
  }
  const mural = level.solids.find(s => s.mural), mt = canvasTexture(1024, 768, (g, w, h) => { g.fillStyle = 'rgba(28,58,68,0.8)'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(232,214,178,0.85)'; g.lineWidth = 14; g.strokeRect(34, 34, w - 68, h - 68); g.fillStyle = 'rgba(236,218,184,0.88)'; g.textAlign = 'center'; g.font = '700 170px Georgia, serif'; g.fillText('Marlowe', w / 2, 310); g.font = '600 88px Georgia, serif'; g.fillText('& Sons, Bakers', w / 2, 440); g.font = '500 62px Georgia, serif'; g.fillText('Fresh every morning', w / 2, 590); wear(g, w, h, 3800); });
  const mm = new THREE.Mesh(new THREE.PlaneGeometry(12, 7.5), decal(mt, { roughness: 0.95 })); mm.rotation.y = -Math.PI / 2; mm.position.set(mural.e0 - 0.035, 50.2, -89); mm.receiveShadow = true; scene.add(mm);

  const wind = { value: 0 };
  const clothMat = new THREE.MeshStandardMaterial({ map: surf.cloth.map, normalMap: surf.cloth.normalMap, roughness: 0.85, side: THREE.DoubleSide, vertexColors: true });
  clothMat.onBeforeCompile = sh => { sh.uniforms.wind = wind; sh.vertexShader = 'uniform float wind; attribute float sway;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    { float a = wind*2.6 + position.x*2.3 + position.z*2.9; transformed += normal * sway * (0.16*sin(a) + 0.09*sin(a*2.3+1.0) + 0.1); }`); };
  const cp = [], cn = [], cu = [], cc = [], cs = [], ci = [];
  const sheet = (a, b, h, col, flag) => {                                       // flag: held along its left edge, flies sideways
    const base = cp.length / 3, NX = 8, NY = 8, A = P(...a), D = P(...b), dx = D[0] - A[0], dz = D[2] - A[2], l = Math.hypot(dx, dz);
    for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { cp.push(A[0] + dx * i / NX, A[1] - h * j / NY, A[2] + dz * i / NX); cn.push(dz / l, 0, -dx / l); cu.push(l * i / NX * 2, h * j / NY * 2); cc.push(...col); cs.push(flag ? 1.6 * i / NX : j / NY); }
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const q = base + j * (NX + 1) + i; ci.push(q, q + NX + 1, q + 1, q + 1, q + NX + 1, q + NX + 2); }
  };
  for (const c of cloths) sheet(c.a, c.b, c.h, c.col);
  const poles = new Batch(); batches.poles = poles; mats.poles = mats.steel;
  const saved = batches.steel; batches.steel = poles;
  for (const c of [...level.checkpoints.slice(1), level.finish]) { const a = (c.yaw || 0) * Math.PI / 180, ox = Math.cos(a), oy = Math.sin(a), w = c.r ? 8.5 : 3.4; for (const q of [-1, 1]) { const e = c.e + ox * w * q, n = c.n + oy * w * q; rod('steel', [e, c.y, n], [e, c.y + 3.6, n], 0.03, 0.022); sheet([e, c.y + 3.5, n], [e + 1.1, c.y + 3.5, n - 0.5], 0.62, [0.75, 0.09, 0.035], true); } }
  batches.steel = saved; const pm = new THREE.Mesh(poles.geometry(), mats.steel); pm.castShadow = true; scene.add(pm);
  const cg = new THREE.BufferGeometry(); for (const [k, v, n] of [['position', cp, 3], ['normal', cn, 3], ['uv', cu, 2], ['color', cc, 3], ['sway', cs, 1]]) cg.setAttribute(k, new THREE.Float32BufferAttribute(v, n)); cg.setIndex(ci);
  const cloth = new THREE.Mesh(cg, clothMat); cloth.castShadow = cloth.receiveShadow = true; cloth.frustumCulled = false; scene.add(cloth);

  const life = buildLife(scene, mats);
  return { mats, surf, update(t, dt, pos) { wind.value = t; life(t, dt, pos); } };
}

/** Trees, traffic, pigeons and steam. */
function buildLife(scene, mats) {
  reseed(777); const M = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
  const blob = new THREE.IcosahedronGeometry(1, 1), bp = blob.attributes.position;
  for (let i = 0; i < bp.count; i++) { v.fromBufferAttribute(bp, i); const k = 0.82 + 0.2 * Math.sin(v.x * 7 + v.y * 5) * Math.cos(v.z * 6 + v.y * 3) + 0.12 * Math.sin(v.x * 17 + v.z * 13); bp.setXYZ(i, v.x * k, v.y * k, v.z * k); } blob.computeVertexNormals();
  const tm = new THREE.InstancedMesh(blob, new THREE.MeshStandardMaterial({ roughness: 1 }), trees.length * 2);
  trees.forEach((t, i) => { for (const j of [0, 1]) { M.compose(v.set(t.e + (j ? 0.7 : 0), 4.2 * t.s + j * 1.1, -t.n + (j ? 0.5 : 0)), q.setFromAxisAngle(up, t.r * 6 + j), s.set(2.3 * t.s, 2.5 * t.s, 2.3 * t.s).multiplyScalar(j ? 0.7 : 1)); tm.setMatrixAt(i * 2 + j, M); tm.setColorAt(i * 2 + j, col.setRGB(0.10 + t.r * 0.13, 0.13 + t.r * 0.03, 0.035)); } });
  tm.receiveShadow = true; tm.frustumCulled = false; scene.add(tm);

  // cars: body, cabin and lamps in one vertex-coloured shape
  const parts = [], add = (w, h, l, x, y, z, c, taper = 1) => { const g = new THREE.BoxGeometry(w, h, l).toNonIndexed(), p = g.attributes.position, a = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { if (p.getY(i) > 0) { p.setX(i, p.getX(i) * taper); p.setZ(i, p.getZ(i) * taper); } p.setXYZ(i, p.getX(i) + x, p.getY(i) + y, p.getZ(i) + z); a.set(c, i * 3); } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.computeVertexNormals(); parts.push(g); };
  add(1.8, 0.62, 4.4, 0, 0.62, 0, [1, 1, 1], 0.96); add(1.62, 0.55, 2.3, 0, 1.18, 0.15, [0.06, 0.07, 0.08], 0.78); add(1.3, 0.04, 1.6, 0, 1.46, 0.15, [1, 1, 1]); for (const x of [-0.8, 0.8]) for (const z of [-1.35, 1.4]) add(0.2, 0.62, 0.62, x, 0.32, z, [0.02, 0.02, 0.02]);
  for (const x of [-0.62, 0.62]) { add(0.36, 0.14, 0.06, x, 0.72, -2.2, [14, 11, 7]); add(0.36, 0.12, 0.06, x, 0.76, 2.2, [7, 0.3, 0.1]); }
  const n = parts.reduce((a, g) => a + g.attributes.position.count, 0), car = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'color']) { const a = new Float32Array(n * 3); let o = 0; for (const g of parts) { a.set(g.attributes[k].array, o); o += g.attributes[k].array.length; } car.setAttribute(k, new THREE.BufferAttribute(a, 3)); }
  const cars = [], paint = [[0.55, 0.55, 0.56], [0.03, 0.03, 0.035], [0.7, 0.7, 0.68], [0.28, 0.03, 0.025], [0.05, 0.1, 0.2], [0.75, 0.42, 0.02], [0.18, 0.2, 0.2]];
  for (const t of streets) for (const dir of [-1, 1]) for (let a = t.a + rnd() * 30; a < t.b; a += 13 + rnd() * rnd() * 90) cars.push({ t, dir, a, v: 7 + rnd() * 5, lane: dir * (1.5 + rnd() * 0.5), c: paint[rnd() * paint.length | 0] });
  const cm = new THREE.InstancedMesh(car, new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.35, vertexColors: true }), cars.length); cars.forEach((c, i) => cm.setColorAt(i, col.setRGB(...c.c))); cm.frustumCulled = false; scene.add(cm);

  // pigeons: sit until someone comes close, then scatter
  const flock = []; for (const [e, nn, y, k] of [[3.2, 18, 40, 6], [-4, 47, 39.3, 6], [-3, 99, 43.6, 5], [8, 134, 39.4, 7], [27, 141, 38.8, 5], [71, 146, 40, 6], [80, 208, 41, 5], [78, 266, 42, 6], [36, 272, 40.4, 5], [-6, 268, 44.6, 6], [-76, 266, 39.6, 7], [-78, 298, 42, 5], [-75, 356, 41, 6], [-79, 384.5, 37.2, 6]]) for (let i = 0; i < k; i++) flock.push({ x: e + (rnd() - 0.5) * 3.4, y, z: -nn + (rnd() - 0.5) * 3, h: rnd() * 6.28, fly: 0, wait: rnd() * 0.25, vx: (rnd() - 0.5) * 5, vy: 3.5 + rnd() * 2.5, vz: (rnd() - 0.5) * 5, r: rnd(), home: null }); for (const b of flock) b.home = [b.x, b.y, b.z];
  const bodyG = new THREE.SphereGeometry(0.085, 10, 8); bodyG.scale(0.8, 0.85, 1.75); bodyG.translate(0, 0.12, 0); const head = new THREE.SphereGeometry(0.045, 8, 6); head.translate(0, 0.215, -0.13); const wingG = new THREE.PlaneGeometry(0.3, 0.17); wingG.rotateX(-Math.PI / 2); wingG.translate(0.15, 0, 0);
  const bm = new THREE.MeshStandardMaterial({ color: 0x5b606b, roughness: 0.7, side: THREE.DoubleSide }), bodies = new THREE.InstancedMesh(bodyG, bm, flock.length), heads = new THREE.InstancedMesh(head, bm, flock.length), wings = new THREE.InstancedMesh(wingG, bm, flock.length * 2); for (const m of [bodies, heads, wings]) { m.frustumCulled = false; m.castShadow = true; scene.add(m); }
  const W = new THREE.Matrix4(), L = new THREE.Matrix4();

  // steam from a few vents
  const puffT = canvasTexture(128, 128, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, 'rgba(255,255,255,0.5)'); r.addColorStop(0.5, 'rgba(255,255,255,0.18)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
  const puffs = []; for (const d of level.decor.filter(d => d.kind === 'stack' || d.kind === 'vent').filter((d, i) => d.kind === 'stack' || i % 3 === 0)) for (let i = 0; i < 7; i++) { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffT, transparent: true, fog: false, depthWrite: false, color: new THREE.Color(1.0, 0.8, 0.64), rotation: rnd() * 6 })); m.userData = { d, o: i / 7, big: d.kind === 'stack' ? 2.6 : 1 }; scene.add(m); puffs.push(m); }

  return (t, dt, pos) => {
    cars.forEach((c, i) => { c.a += c.dir * c.v * dt; const L = c.t.b - c.t.a; if (c.a > c.t.b) c.a -= L; if (c.a < c.t.a) c.a += L; const n = c.t.axis === 'n'; v.set(n ? c.t.pos + c.lane : c.a, 0.06, n ? -c.a : -(c.t.pos - c.lane)); q.setFromAxisAngle(up, n ? (c.dir > 0 ? 0 : Math.PI) : (c.dir > 0 ? -Math.PI / 2 : Math.PI / 2)); M.compose(v, q, s.set(1, 1, 1)); cm.setMatrixAt(i, M); }); cm.instanceMatrix.needsUpdate = true;
    flock.forEach((b, i) => {
      const d2 = (b.x - pos.x) ** 2 + (b.z - pos.z) ** 2; if (!b.fly && d2 < 42 && Math.abs(b.y - pos.y) < 6) { b.fly = 1e-3; b.vx += (b.x - pos.x) * 0.9; b.vz += (b.z - pos.z) * 0.9; }
      let flap = 1.45, size = 1;
      if (b.fly) { b.fly += dt; if (b.fly > b.wait) { b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.vy = Math.max(0.6, b.vy - dt * 0.9); b.h = Math.atan2(-b.vx, -b.vz); flap = Math.sin(t * 38 + i) * 1.0; size = b.fly > 7 ? Math.max(0, 8 - b.fly) : 1; } if (b.fly > 45) { [b.x, b.y, b.z] = b.home; b.fly = 0; b.vy = 3.5 + b.r * 2.5; } }
      else if (Math.sin(t * 0.7 + i * 9) > 0.96) b.h += dt * 2;
      q.setFromAxisAngle(up, b.h); M.compose(v.set(b.x, b.y, b.z), q, s.setScalar(size)); bodies.setMatrixAt(i, M); heads.setMatrixAt(i, M);
      for (const k of [0, 1]) { L.makeRotationZ(k ? Math.PI - flap : flap); if (!b.fly) L.makeRotationZ(k ? Math.PI + 1.35 : -1.35).scale(s.set(0.55, 1, 1)); W.multiplyMatrices(M, L.setPosition(k ? -0.05 : 0.05, b.fly ? 0.15 : 0.17, 0.02)); wings.setMatrixAt(i * 2 + k, W); }
    }); for (const m of [bodies, heads, wings]) m.instanceMatrix.needsUpdate = true;
    for (const m of puffs) { const { d, o, big } = m.userData, k = (t * (0.16 / Math.sqrt(big)) + o) % 1; m.position.set(d.e + k * k * 1.8 * big, d.y + (big > 1 ? 9.1 : 1) + k * 2.4 * big, -d.n + k * 0.9 * big); m.scale.setScalar((0.35 + k * 1.7) * big); m.material.opacity = Math.sin(Math.min(1, k * 1.15) * Math.PI) * 0.34; }
  };
}
