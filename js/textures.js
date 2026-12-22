// All surfaces are painted in code: colour, bumps (as a normal map) and roughness/metalness.
import * as THREE from 'three';

let seed = 1;
export const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
export const reseed = s => { seed = s; };
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Tileable value noise lattice; call n(u, v, freq) with u,v in 0..1. */
const LAT = new Float32Array(256 * 256);
for (let i = 0; i < LAT.length; i++) LAT[i] = rnd();
function noise(u, v, f, o = 0) {
  const x = u * f, y = v * f, xi = Math.floor(x), yi = Math.floor(y);
  let fx = x - xi, fy = y - yi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const x0 = ((xi % f) + f) % f, x1 = (x0 + 1) % f, y0 = ((yi % f) + f) % f, y1 = (y0 + 1) % f;
  const g = (a, b) => LAT[((b + o * 17) & 255) * 256 + ((a + o * 31) & 255)];
  return mix(mix(g(x0, y0), g(x1, y0), fx), mix(g(x0, y1), g(x1, y1), fx), fy);
}
function fbm(u, v, f, oct = 4, o = 0) {
  let s = 0, a = 0.5, t = 0;
  for (let i = 0; i < oct && f <= 256; i++) { s += a * noise(u, v, f, o + i); t += a; a *= 0.5; f *= 2; }
  return s / t;
}

function tex(data, w, h, srgb) {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.flipY = false;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true; return t;
}

/** height (metres-ish) -> tangent-space normals. tilt adds a per-pixel lean (used for uneven window panes). */
function normals(H, w, h, strength, tilt) {
  const d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, l = H[y * w + (x + w - 1) % w], r = H[y * w + (x + 1) % w], b = H[((y + h - 1) % h) * w + x], t = H[((y + 1) % h) * w + x];
    let nx = (l - r) * strength, ny = (b - t) * strength;
    if (tilt) { nx += tilt[i * 2]; ny += tilt[i * 2 + 1]; }
    const k = 127.5 / Math.hypot(nx, ny, 1);
    d[i * 4] = 127.5 + nx * k; d[i * 4 + 1] = 127.5 + ny * k; d[i * 4 + 2] = 127.5 + k; d[i * 4 + 3] = 255;
  }
  return tex(d, w, h);
}

/** Per-pixel surface. fn(u, v, out) fills out.r,g,b (0-255), out.h, out.rough, out.metal */
function paint(size, strength, fn) {
  const C = new Uint8Array(size * size * 4), R = new Uint8Array(size * size * 4), H = new Float32Array(size * size);
  const o = { r: 0, g: 0, b: 0, h: 0, rough: 0.9, metal: 0 };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x; o.metal = 0; o.rough = 0.9; o.h = 0;
    fn(x / size, y / size, o, x, y);
    C[i * 4] = clamp(o.r, 0, 255); C[i * 4 + 1] = clamp(o.g, 0, 255); C[i * 4 + 2] = clamp(o.b, 0, 255); C[i * 4 + 3] = 255;
    R[i * 4 + 1] = clamp(o.rough) * 255; R[i * 4 + 2] = clamp(o.metal) * 255; R[i * 4 + 3] = 255; H[i] = o.h;
  }
  return { map: tex(C, size, size, true), normalMap: normals(H, size, size, strength), orm: tex(R, size, size) };
}

// cell noise for gravel: nearest and second-nearest distance plus an id, tileable
function cells(u, v, f) {
  const x = u * f, y = v * f, xi = Math.floor(x), yi = Math.floor(y); let d1 = 9, d2 = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = ((xi + i) % f + f) % f, cy = ((yi + j) % f + f) % f, a = LAT[(cy & 255) * 256 + (cx & 255)], b = LAT[((cy + 97) & 255) * 256 + ((cx + 41) & 255)];
    const d = Math.hypot(xi + i + a - x, yi + j + b - y);
    if (d < d1) { d2 = d1; d1 = d; id = LAT[((cy + 11) & 255) * 256 + ((cx + 173) & 255)]; } else if (d < d2) d2 = d;
  }
  return [d1, d2, id];
}

const S = {
  brick: () => paint(512, 5, (u, v, o) => {                                     // 1.92 m tile: 8 bricks x 24 courses
    const row = Math.floor(v * 24), x = u * 8 + (row & 1) * 0.5, col = Math.floor(x) % 8, fx = x - Math.floor(x), fy = v * 24 - row;
    const w = fbm(u, v, 32, 3) * 0.05, e = Math.min(smooth(0.02 + w, 0.07 + w, fx), smooth(0.02 + w, 0.07 + w, 1 - fx), smooth(0.05 + w, 0.17 + w, fy), smooth(0.05 + w, 0.17 + w, 1 - fy));
    const id = LAT[row * 256 + col + 40], id2 = LAT[row * 256 + col + 90], n = fbm(u, v, 64, 3, 5), dirt = fbm(u, v, 4, 4, 9);
    const k = 0.62 + id * 0.5 + (n - 0.5) * 0.35, dark = id2 > 0.88 ? 0.55 : 1;
    const m = 118 + n * 50;
    o.r = mix(m, 158 * k * dark, e); o.g = mix(m * 0.96, 84 * k * dark, e); o.b = mix(m * 0.9, 62 * k * dark, e);
    const g = mix(0.72, 1.08, dirt); o.r *= g; o.g *= g; o.b *= g; o.h = e * (0.75 + id * 0.3) + n * 0.28; o.rough = 0.95 - e * 0.1;
  }),
  concrete: () => paint(512, 2.2, (u, v, o) => {                                // 4 m tile: 2 panels, tie holes
    const n = fbm(u, v, 4, 6), f = fbm(u, v, 64, 3, 7), st = fbm(u, v * 0.25 + 0.1, 32, 3, 3);
    const px = Math.abs(((u * 2) % 1) - 0.5) * 2, py = Math.abs(((v * 2) % 1) - 0.5) * 2, seam = Math.max(smooth(0.985, 0.996, px), smooth(0.985, 0.996, py));
    const hx = ((u * 4) % 1) - 0.5, hy = ((v * 4) % 1) - 0.5, hole = 1 - smooth(0.02, 0.032, Math.hypot(hx, hy)), pit = smooth(0.74, 0.8, noise(u, v, 128, 4));
    const k = (0.8 + (n - 0.5) * 0.45 + (f - 0.5) * 0.12) * (1 - seam * 0.35) * (1 - hole * 0.55) * (1 - smooth(0.55, 0.8, st) * 0.18) * (1 - pit * 0.2);
    o.r = 172 * k; o.g = 167 * k; o.b = 158 * k; o.h = f * 0.35 - seam * 0.9 - hole * 1.4 - pit * 0.5; o.rough = 0.86 - n * 0.12;
  }),
  plaster: () => paint(512, 2.4, (u, v, o) => {                                 // 4 m tile
    const n = fbm(u, v, 3, 5, 2), f = fbm(u, v, 96, 2, 8), c = Math.abs(fbm(u, v, 6, 4, 12) - 0.5), crack = 1 - smooth(0.0, 0.006, c), peel = smooth(0.64, 0.67, fbm(u, v, 7, 4, 20));
    const k = 0.86 + (n - 0.5) * 0.3 + (f - 0.5) * 0.12 - crack * 0.18;
    o.r = mix(214 * k, 146, peel * 0.7); o.g = mix(200 * k, 128, peel * 0.7); o.b = mix(178 * k, 112, peel * 0.7); o.h = f * 0.7 - peel * 0.9 - crack * 0.6; o.rough = 0.92;
  }),
  gravel: () => paint(512, 3.2, (u, v, o) => {                                  // 1.6 m tile
    const [d1, d2, id] = cells(u, v, 44), [e1, e2, jd] = cells((u + 0.37) % 1, (v + 0.61) % 1, 90), big = smooth(0.02, 0.34, d2 - d1), sm = smooth(0.02, 0.4, e2 - e1), n = fbm(u, v, 3, 4, 6);
    const pick = big > 0.2, t = pick ? id : jd, k = (pick ? 0.5 + big * 0.5 : 0.28 + sm * 0.35) * (0.62 + t * 0.62) * mix(0.8, 1.12, n), warm = t > 0.7 ? 1 : 0;
    o.r = (168 + warm * 22) * k; o.g = (160 + warm * 4) * k; o.b = (150 - warm * 16) * k; o.h = (pick ? big * (0.9 - d1 * 0.5) + 0.25 : sm * 0.35); o.rough = 0.95;
  }),
  tar: () => paint(512, 1.8, (u, v, o) => {                                     // 4 m tile: felt strips 1 m wide
    const n = fbm(u, v, 3, 5, 1), g = noise(u, v, 256, 3), s = (u * 4) % 1, w = (fbm(u, v, 12, 3, 9) - 0.5) * 0.03, lap = smooth(0.02 + w, 0.035 + w, s) , bead = 1 - smooth(0.0, 0.03, Math.abs(s - 0.035 - w)), pud = smooth(0.56, 0.62, fbm(u, v, 2, 4, 15));
    const spark = g > 0.86 ? 26 : 0, k = 0.75 + (n - 0.5) * 0.6 + (g - 0.5) * 0.25;
    o.r = 84 * k + spark - bead * 26; o.g = 83 * k + spark - bead * 26; o.b = 84 * k + spark - bead * 24;
    const p = pud * 0.75; o.r *= 1 - p * 0.45; o.g *= 1 - p * 0.42; o.b *= 1 - p * 0.36; o.h = (g * 0.5) * (1 - pud) + lap * 0.5 + bead * 0.5; o.rough = mix(0.93 - bead * 0.3, 0.12, pud * pud);
  }),
  slabs: () => paint(512, 2.4, (u, v, o) => {                                   // 2.4 m tile: 60 cm pavers
    const x = u * 4, y = v * 4, fx = x % 1, fy = y % 1, id = LAT[(Math.floor(y) + 3) * 256 + Math.floor(x) + 7], e = Math.min(smooth(0.008, 0.03, fx), smooth(0.008, 0.03, 1 - fx), smooth(0.008, 0.03, fy), smooth(0.008, 0.03, 1 - fy)), n = fbm(u, v, 6, 5, 4), g = noise(u, v, 200, 6);
    const k = (0.72 + id * 0.2 + (n - 0.5) * 0.4 + (g - 0.5) * 0.16) * (0.4 + e * 0.6);
    o.r = 168 * k; o.g = 158 * k; o.b = 146 * k; o.h = e * (0.8 + id * 0.25) + g * 0.16; o.rough = 0.88;
  }),
  tile: () => paint(512, 4, (u, v, o) => {                                      // 1.8 m tile: terracotta pavers
    const x = u * 6, y = v * 6, fx = x % 1, fy = y % 1, id = LAT[(Math.floor(y) + 13) * 256 + Math.floor(x) + 57], e = Math.min(smooth(0.02, 0.06, fx), smooth(0.02, 0.06, 1 - fx), smooth(0.02, 0.06, fy), smooth(0.02, 0.06, 1 - fy)), n = fbm(u, v, 5, 5, 4), g = noise(u, v, 128, 6);
    const k = 0.66 + id * 0.3 + (n - 0.5) * 0.5 + (g - 0.5) * 0.14;
    o.r = mix(96, 172 * k, e); o.g = mix(90, 104 * k, e); o.b = mix(82, 78 * k, e); o.h = e * (0.8 + id * 0.3) + g * 0.12; o.rough = 0.85 - e * 0.16;
  }),
  steel: () => paint(256, 1.0, (u, v, o) => {                                   // 1.2 m tile: galvanised sheet
    const [d1, d2, id] = cells(u, v, 10), b = fbm(u, v, 3, 5, 3), st = fbm(u, v * 0.2, 24, 3, 8), k = 0.84 + (id - 0.5) * 0.09 + (b - 0.5) * 0.3 - smooth(0.6, 0.85, st) * 0.2, rust = smooth(0.7, 0.78, fbm(u, v, 5, 4, 30));
    o.r = mix(176 * k, 122, rust * 0.7); o.g = mix(178 * k, 80, rust * 0.7); o.b = mix(180 * k, 52, rust * 0.7); o.metal = 0.85 - rust * 0.7; o.rough = 0.42 + b * 0.26 + rust * 0.3 + (id - 0.5) * 0.06; o.h = b * 0.6 + rust * 0.2;
  }),
  paintmetal: () => paint(512, 2.2, (u, v, o) => {                              // 1.2 m tile: painted steel, chipped. Tinted per object.
    const n = fbm(u, v, 4, 5, 3), chip = smooth(0.66, 0.68, fbm(u, v, 12, 4, 22)), k = 0.9 + (n - 0.5) * 0.28;
    o.r = mix(232 * k, 96, chip); o.g = mix(232 * k, 66, chip); o.b = mix(232 * k, 48, chip); o.metal = chip * 0.3; o.rough = 0.42 + n * 0.22 + chip * 0.35; o.h = (1 - chip) * 0.5 + n * 0.3;
  }),
  seam: () => paint(512, 4, (u, v, o) => {                                      // 2 m tile: standing-seam roof, ribs along v
    const s = (u * 4) % 1, rib = 1 - smooth(0.03, 0.07, Math.abs(s - 0.5)), n = fbm(u, v, 3, 5, 2), st = fbm(u, v * 0.15, 32, 3, 9), rust = smooth(0.6, 0.72, fbm(u, v * 0.5, 8, 4, 33)) * 0.8, k = 0.82 + (n - 0.5) * 0.3 - smooth(0.55, 0.8, st) * 0.18;
    o.r = mix(128 * k, 128, rust); o.g = mix(140 * k, 76, rust); o.b = mix(140 * k, 48, rust); o.metal = 0.55 * (1 - rust); o.rough = 0.45 + n * 0.2 + rust * 0.4; o.h = rib * 1.6 + n * 0.3;
  }),
  louver: () => paint(256, 5, (u, v, o) => {                                    // 0.8 m tile
    const s = (v * 12) % 1, h = smooth(0, 0.75, s) * (1 - smooth(0.75, 0.98, s)), n = fbm(u, v, 6, 4, 3), k = (0.4 + h * 0.6) * (0.86 + (n - 0.5) * 0.3);
    o.r = 205 * k; o.g = 205 * k; o.b = 198 * k; o.metal = 0.3; o.rough = 0.55; o.h = h;
  }),
  wood: () => paint(512, 2.6, (u, v, o) => {                                    // 1.6 m tile: 8 scaffold boards along v
    const b = Math.floor(u * 8), f = (u * 8) % 1, id = LAT[b + 20], id2 = LAT[b + 60], gap = Math.min(smooth(0.01, 0.05, f), smooth(0.01, 0.05, 1 - f)), gr = fbm((u * 1 + id) % 1, (v * 0.06 + id2) % 1, 128, 2, b), ring = Math.abs(Math.sin((f - 0.5) * 9 + fbm(u, v, 4, 3, b) * 9)), n = fbm(u, v, 5, 4, 14);
    const k = (0.6 + id * 0.32 + (gr - 0.5) * 0.5 - ring * 0.08 + (n - 0.5) * 0.3) * (0.3 + gap * 0.7);
    o.r = 188 * k; o.g = 152 * k; o.b = 112 * k; o.h = gap * 0.9 + gr * 0.3; o.rough = 0.82;
  }),
  ply: () => paint(512, 1.6, (u, v, o) => {                                     // 2.4 m tile: sheets 1.2 x 2.4
    const x = (u * 2) % 1, e = Math.min(smooth(0.003, 0.012, x), smooth(0.003, 0.012, 1 - x), smooth(0.002, 0.006, v), smooth(0.002, 0.006, 1 - v)), id = Math.floor(u * 2), n = fbm(u, v, 3, 4, 3 + id), g = fbm((u + n * 0.08) % 1, (v * 0.1) % 1, 64, 3, 7), sx = (x * 4) % 1 - 0.5, sy = (v * 8) % 1 - 0.5, screw = 1 - smooth(0.02, 0.05, Math.hypot(sx, sy * 1.2));
    const k = (0.78 + id * 0.08 + (n - 0.5) * 0.35 + (g - 0.5) * 0.35) * (0.35 + e * 0.65) * (1 - screw * 0.5);
    o.r = 196 * k; o.g = 160 * k; o.b = 112 * k; o.h = e * 0.8 + g * 0.22 - screw * 0.4; o.rough = 0.78;
  }),
  asphalt: () => paint(512, 1.2, (u, v, o) => {                                 // 8 m tile
    const n = fbm(u, v, 3, 5, 5), g = noise(u, v, 256, 9), k = 0.8 + (n - 0.5) * 0.5 + (g - 0.5) * 0.3; o.r = 74 * k; o.g = 73 * k; o.b = 74 * k; o.h = g * 0.4; o.rough = 0.88 - smooth(0.5, 0.7, n) * 0.2;
  }),
  cloth: () => paint(256, 3, (u, v, o) => {                                     // 0.25 m tile: ripstop weave
    const x = u * 64, y = v * 64, w = (Math.sin(x * Math.PI * 2) * Math.sin(y * Math.PI * 2)) * 0.5 + 0.5, rip = Math.max(1 - smooth(0, 0.05, Math.abs(((u * 8) % 1) - 0.5)), 1 - smooth(0, 0.05, Math.abs(((v * 8) % 1) - 0.5))), n = fbm(u, v, 4, 4, 2), k = 0.84 + w * 0.12 + rip * 0.08 + (n - 0.5) * 0.2;
    o.r = o.g = o.b = 235 * k; o.h = w * 0.4 + rip * 0.4 + n * 0.8; o.rough = 0.82;
  }),
  skin: () => paint(256, 1.2, (u, v, o) => {
    const n = fbm(u, v, 5, 4, 2), p = cells(u, v, 60), k = 0.93 + (n - 0.5) * 0.18, red = fbm(u, v, 3, 3, 8);
    o.r = 206 * k; o.g = (148 - red * 16) * k; o.b = (118 - red * 18) * k; o.h = smooth(0, 0.3, p[1] - p[0]) * 0.5; o.rough = 0.56 + n * 0.12;
  }),
};

// ---- facades: 4 bays x 4 floors, 12 m x 13.6 m ------------------------------------------------------
const FW = 1024;
function facade(style) {
  const layer = () => { const c = document.createElement('canvas'); c.width = c.height = FW; const g = c.getContext('2d', { willReadFrequently: true }); return g; };
  const C = layer(), H = layer(), R = layer(), E = layer(), tilt = new Float32Array(FW * FW * 2);
  const all = (g, c) => { g.fillStyle = c; g.fillRect(0, 0, FW, FW); };
  const grey = v => `rgb(${v | 0},${v | 0},${v | 0})`, rm = (r, m) => `rgb(0,${r * 255 | 0},${m * 255 | 0})`;
  const rect = (x, y, w, h, c, z, r, m = 0) => { C.fillStyle = c; C.fillRect(x, y, w, h); H.fillStyle = grey(z); H.fillRect(x, y, w, h); R.fillStyle = rm(r, m); R.fillRect(x, y, w, h); };
  const px = FW / 12, py = FW / 13.6;     // pixels per metre
  all(E, '#000');
  const pane = (x, y, w, h, lit) => {
    const t = 60 + rnd() * 24, g = C.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, `rgb(${t},${t + 10},${t + 18})`); g.addColorStop(1, `rgb(${t * 0.5},${t * 0.56},${t * 0.62})`);
    C.fillStyle = g; C.fillRect(x, y, w, h); H.fillStyle = grey(40); H.fillRect(x, y, w, h); R.fillStyle = rm(0.07, 0.75); R.fillRect(x, y, w, h);
    const a = (rnd() - 0.5) * 0.045, b = (rnd() - 0.5) * 0.045;
    for (let j = y | 0; j < y + h; j++) for (let i = x | 0; i < x + w; i++) { const k = ((FW - 1 - j) * FW + i) * 2; tilt[k] = a + (i - x) / w * 0.03; tilt[k + 1] = b; }
    if (lit) { const q = E.createLinearGradient(x, y, x, y + h), z = 0.55 + rnd() * 0.45; q.addColorStop(0, `rgb(${255 * z | 0},${182 * z | 0},${96 * z | 0})`); q.addColorStop(1, `rgb(${150 * z | 0},${88 * z | 0},${38 * z | 0})`); E.fillStyle = q; E.fillRect(x, y, w, h); }
    else if (rnd() < 0.4) { const d = h * (0.2 + rnd() * 0.6); C.fillStyle = `rgba(196,186,168,0.62)`; C.fillRect(x, y, w, d); R.fillStyle = rm(0.3, 0.2); R.fillRect(x, y, w, d); }
  };
  const base = { brick: ['#8d5a45', 150, 0.92], concrete: ['#a59f94', 150, 0.88], plaster: ['#cbb594', 150, 0.9], glass: ['#2c3338', 120, 0.4] }[style];
  rect(0, 0, FW, FW, base[0], base[1], base[2], style === 'glass' ? 0.4 : 0);
  if (style === 'brick') for (let r = 0; r < 160; r++) for (let c = 0; c < 50; c++) {
    const x = (c + (r & 1) * 0.5) * FW / 50, y = r * FW / 160, k = 0.72 + rnd() * 0.5; rect(x + 0.8, y + 0.8, FW / 50 - 1.4, FW / 160 - 1.4, `rgb(${142 * k | 0},${84 * k | 0},${63 * k | 0})`, 150 + rnd() * 16, 0.9);
  }
  for (let f = 0; f < 4; f++) for (let b = 0; b < 4; b++) {
    const X = b * 3 * px, Y = f * 3.4 * py, lit = rnd() < 0.09;
    if (style === 'brick') {
      const w = 1.3 * px, h = 1.95 * py, x = X + 0.85 * px, y = Y + 0.75 * py;
      rect(x - 0.14 * px, y - 0.24 * py, w + 0.28 * px, 0.24 * py, '#b9ab96', 190, 0.85); rect(x - 0.12 * px, y + h, w + 0.24 * px, 0.13 * py, '#b3a690', 215, 0.85);
      rect(x, y, w, h, '#1c1a19', 60, 0.8); rect(x + 4, y + 4, w - 8, h - 8, '#d8d2c4', 88, 0.5);
      pane(x + 10, y + 10, w - 20, h / 2 - 14, lit); pane(x + 10, y + h / 2 + 3, w - 20, h / 2 - 13, lit);
    } else if (style === 'concrete') {
      rect(X, Y, 3 * px, 3, '#6d6962', 90, 0.9); rect(X, Y, 3, 3.4 * py, '#6d6962', 90, 0.9);
      const w = 2.3 * px, h = 1.55 * py, x = X + 0.35 * px, y = Y + 0.8 * py;
      rect(x - 5, y - 5, w + 10, h + 12, '#8c867c', 110, 0.85); rect(x, y, w, h, '#33383b', 70, 0.5, 0.4);
      pane(x + 5, y + 5, w * 0.62 - 8, h - 10, lit); pane(x + w * 0.62 + 2, y + 5, w * 0.38 - 7, h - 10, lit);
      if (rnd() < 0.3) { rect(x + w * 0.5, y + h + 8, 0.8 * px, 0.5 * py, '#c9c6bd', 230, 0.6, 0.2); rect(x + w * 0.5 + 8, y + h + 14, 0.4 * px, 0.36 * py, '#55534f', 200, 0.7); }
    } else if (style === 'plaster') {
      const w = 1.1 * px, h = 2.2 * py, x = X + 0.95 * px, y = Y + 0.6 * py;
      rect(x - 0.12 * px, y - 0.16 * py, w + 0.24 * px, h + 0.24 * py, '#e2d4ba', 185, 0.85); rect(x, y, w, h, '#2a2521', 70, 0.8);
      pane(x + 6, y + 6, w / 2 - 9, h - 12, lit); pane(x + w / 2 + 3, y + 6, w / 2 - 9, h - 12, lit);
      const s = 0.5 * px, col = ['#4f6357', '#5b6a5d', '#46584f'][rnd() * 3 | 0];
      if (rnd() < 0.8) for (const sx of [x - s - 0.12 * px, x + w + 0.12 * px]) { rect(sx, y, s, h, col, 205, 0.75); for (let q = 6; q < h - 6; q += 7) rect(sx + 5, y + q, s - 10, 3, 'rgba(0,0,0,0.35)', 178, 0.8); }
      rect(X, Y + 3.22 * py, 3 * px, 0.12 * py, '#dccdb0', 200, 0.88);
    } else {
      for (let k = 0; k < 2; k++) { pane(X + k * 1.5 * px + 4, Y + 4, 1.5 * px - 7, 2.45 * py, rnd() < 0.08); rect(X + k * 1.5 * px + 4, Y + 2.56 * py, 1.5 * px - 7, 0.78 * py, '#39444b', 60, 0.25, 0.6); }
      rect(X, Y - 2, 3 * px, 5, '#9aa0a2', 190, 0.35, 0.8);
      for (let k = 0; k < 2; k++) rect(X + k * 1.5 * px - 2, Y, 5, 3.4 * py, '#9aa0a2', 210, 0.35, 0.8);
    }
  }
  const c = C.getImageData(0, 0, FW, FW).data, h = H.getImageData(0, 0, FW, FW).data, r = R.getImageData(0, 0, FW, FW).data, e = E.getImageData(0, 0, FW, FW).data;
  const flip = (src) => { const d = new Uint8Array(FW * FW * 4); for (let y = 0; y < FW; y++) d.set(src.subarray(y * FW * 4, (y + 1) * FW * 4), (FW - 1 - y) * FW * 4); return d; };
  const cf = flip(c), hf = flip(h), rf = flip(r), ef = flip(e), HH = new Float32Array(FW * FW);
  for (let y = 0; y < FW; y++) for (let x = 0; x < FW; x++) {
    const i = y * FW + x, glass = rf[i * 4 + 1] < 30, n = fbm(x / FW, y / FW, 8, 5, 3), s = fbm(x / FW, y / FW * 0.1, 64, 3, 6);
    HH[i] = hf[i * 4] / 255 * 3 + (glass ? 0 : n * 0.5);
    if (!glass) { const k = (0.8 + n * 0.4) * (1 - smooth(0.5, 0.85, s) * 0.22); for (let q = 0; q < 3; q++) cf[i * 4 + q] = clamp(cf[i * 4 + q] * k, 0, 255); }
  }
  return { map: tex(cf, FW, FW, true), normalMap: normals(HH, FW, FW, 1.6, tilt), orm: tex(rf, FW, FW), emissiveMap: tex(ef, FW, FW, true) };
}

/** Tile size in metres for each surface. */
export const SIZE = { brick: 1.92, concrete: 4, plaster: 4, gravel: 1.6, tar: 4, slabs: 2.4, tile: 1.8, steel: 1.2, paintmetal: 1.2, seam: 2, louver: 0.8, wood: 1.6, ply: 2.4, asphalt: 8, cloth: 0.25, skin: 0.2 };
export const FACADES = ['brick', 'concrete', 'plaster', 'glass'];
export const SURFACES = Object.keys(S);
export const makeSurface = k => { reseed(11 + SURFACES.indexOf(k)); return S[k](); };
export const makeFacade = k => { reseed(101 + FACADES.indexOf(k)); return facade(k); };

export function canvasTexture(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
