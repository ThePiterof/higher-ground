// The runner's own body: soft tubes for limbs and fingers, posed every frame from the runner's state.
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

/** Many bendable tubes sharing one mesh. Each tube has rings of [t, width, thickness]. */
class Tubes {
  constructor(mat) { this.mat = mat; this.list = []; this.nv = 0; this.idx = []; this.uv = []; this.col = []; }
  add(rings, seg, col, len, cap = true) {
    const o = this.nv, n = rings.length;
    for (let i = 0; i < n; i++) for (let j = 0; j <= seg; j++) { this.uv.push(j / seg * 2, rings[i][0] * len * 5); const c = rings[i][3] || col; this.col.push(...c); }
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) { const a = o + i * (seg + 1) + j, b = a + seg + 1; this.idx.push(a, a + 1, b, b, a + 1, b + 1); }
    this.nv += n * (seg + 1); const t = { o, rings, seg }; this.list.push(t); return t;
  }
  build(scene) {
    const g = this.g = new THREE.BufferGeometry(); this.P = new Float32Array(this.nv * 3); this.N = new Float32Array(this.nv * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.P, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(this.N, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); g.setIndex(this.idx);
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true; scene.add(this.mesh); return this;
  }
  /** joints: world points; side: direction of the wide axis */
  put(t, joints, side) {
    const L = []; let total = 0; for (let i = 1; i < joints.length; i++) { const l = joints[i].distanceTo(joints[i - 1]); L.push(l); total += l; }
    const at = d => { d = clamp(d, -0.05 * total, total * 1.05); let i = 0; while (i < L.length - 1 && d > L[i]) d -= L[i++]; return V().lerpVectors(joints[i], joints[i + 1], d / (L[i] || 1)); };
    const soft = Math.min(0.055, total * 0.12), pt = d => at(d - soft).add(at(d)).add(at(d + soft)).multiplyScalar(1 / 3), T = V(), U = V(), W = V(), n = V();
    const start = t.rings[0][0] * total;
    for (let i = 0; i < t.rings.length; i++) {
      const [q, w, h] = t.rings[i], c = q <= 0.001 || q >= 0.999 ? at(q * total) : pt(q * total); T.copy(at(q * total + 0.012)).sub(at(q * total - 0.012)); if (T.lengthSq() < 1e-10) T.set(0, 1, 0); T.normalize();
      U.copy(side).addScaledVector(T, -side.dot(T)); if (U.lengthSq() < 1e-6) U.set(T.y, T.z, T.x); U.normalize(); W.crossVectors(T, U);
      for (let j = 0; j <= t.seg; j++) {
        const a = j / t.seg * Math.PI * 2, x = Math.cos(a), y = Math.sin(a), k = (t.o + i * (t.seg + 1) + j) * 3;
        this.P[k] = c.x + U.x * x * w + W.x * y * h; this.P[k + 1] = c.y + U.y * x * w + W.y * y * h; this.P[k + 2] = c.z + U.z * x * w + W.z * y * h;
        n.copy(U).multiplyScalar(x / Math.max(w, 1e-3)).addScaledVector(W, y / Math.max(h, 1e-3)).normalize(); if (i === 0) n.addScaledVector(T, -0.9); if (i === t.rings.length - 1) n.addScaledVector(T, 0.9); n.normalize();
        this.N[k] = n.x; this.N[k + 1] = n.y; this.N[k + 2] = n.z;
      }
    }
  }
  flush() { this.g.attributes.position.needsUpdate = this.g.attributes.normal.needsUpdate = true; }
}

function twoBone(a, target, l1, l2, hint) {                        // returns [mid, end]
  const d = V().subVectors(target, a); let L = d.length(); const max = (l1 + l2) * 0.995; if (L > max) { d.multiplyScalar(max / L); L = max; } if (L < Math.abs(l1 - l2) + 0.02) L = Math.abs(l1 - l2) + 0.02;
  const end = V().addVectors(a, d), n = d.clone().normalize(), x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), p = hint.clone().addScaledVector(n, -hint.dot(n)); if (p.lengthSq() < 1e-6) p.set(0, -1, 0.1); p.normalize();
  return [V().copy(a).addScaledVector(n, x).addScaledVector(p, h), end];
}

const JACKET = [0.05, 0.065, 0.075], CUFF = [0.62, 0.085, 0.035], PANTS = [0.075, 0.075, 0.08], GLOVE = [0.035, 0.035, 0.04], SHOE = [0.62, 0.6, 0.56], SOLE = [0.75, 0.12, 0.05], ONE = [1, 1, 1];

export class Body {
  constructor(scene, mats, surf) {
    const cloth = new THREE.MeshStandardMaterial({ map: surf.cloth.map, normalMap: surf.cloth.normalMap, roughness: 0.78, vertexColors: true, side: THREE.DoubleSide }); cloth.normalScale.setScalar(0.7);
    const skin = new THREE.MeshPhysicalMaterial({ map: surf.skin.map, normalMap: surf.skin.normalMap, roughness: 0.55, sheen: 0.5, sheenRoughness: 0.5, sheenColor: new THREE.Color(0.5, 0.18, 0.1), vertexColors: true }); skin.normalScale.setScalar(0.35);
    const C = this.cloth = new Tubes(cloth), S = this.skin = new Tubes(skin); this.arms = []; this.legs = [];
    const fingers = [[-0.031, 0.088, 0.0088], [-0.0105, 0.095, 0.0092], [0.0105, 0.09, 0.0088], [0.031, 0.073, 0.0078]];
    for (const side of [-1, 1]) {
      const arm = { side };
      arm.skin = S.add([[0.6, 0.043, 0.04], [0.68, 0.042, 0.038], [0.78, 0.037, 0.032], [0.88, 0.031, 0.025], [0.95, 0.029, 0.021], [1.0, 0.03, 0.02]], 14, ONE, 0.57);
      const wr = i => 1 + Math.sin(i * 2.7) * 0.035; arm.sleeve = C.add([[0, 0.064, 0.064], [0.08, 0.066, 0.064], [0.18, 0.06, 0.058], [0.28, 0.057, 0.054], [0.38, 0.053, 0.051], [0.46, 0.053, 0.052], [0.52, 0.055, 0.053], [0.58, 0.054, 0.051], [0.64, 0.052, 0.049], [0.69, 0.05, 0.047], [0.71, 0.05, 0.047], [0.712, 0.051, 0.048, CUFF], [0.75, 0.049, 0.046, CUFF], [0.752, 0.043, 0.04, CUFF]].map((r, i) => [r[0], r[1] * wr(i), r[2] * wr(i + 1), r[3]]), 16, JACKET, 0.57);
      arm.palm = C.add([[0, 0.03, 0.021], [0.12, 0.034, 0.021], [0.4, 0.043, 0.02], [0.7, 0.046, 0.0175], [0.92, 0.044, 0.0145], [1, 0.036, 0.008]], 14, GLOVE, 0.1); arm.strap = C.add([[0, 0.032, 0.0235], [0.5, 0.0335, 0.0245], [1, 0.032, 0.0235]], 14, CUFF, 0.02);
      arm.f = fingers.map(([o, len, r]) => ({ o, len, s: S.add([[0, r, r], [0.3, r, r * 0.98], [0.45, r * 1.04, r], [0.6, r * 0.94, r * 0.92], [0.76, r * 0.96, r * 0.92], [0.9, r * 0.86, r * 0.8], [0.97, r * 0.6, r * 0.5], [1, r * 0.15, r * 0.12]], 9, ONE, len), g: C.add([[0, r * 1.28, r * 1.28], [0.2, r * 1.22, r * 1.22], [0.36, r * 1.2, r * 1.18], [0.37, r * 0.98, r * 0.98]], 9, GLOVE, len) }));
      arm.t = { s: S.add([[0, 0.012, 0.012], [0.4, 0.0105, 0.0105], [0.62, 0.011, 0.0105], [0.85, 0.0098, 0.0086], [0.96, 0.0065, 0.0055], [1, 0.0015, 0.0015]], 9, ONE, 0.075), g: C.add([[0, 0.0165, 0.0165], [0.3, 0.0145, 0.0145], [0.5, 0.0132, 0.013], [0.51, 0.0108, 0.0105]], 9, GLOVE, 0.075) };
      this.arms.push(arm);
      const leg = { side }; leg.pant = C.add([[0, 0.092, 0.1], [0.12, 0.09, 0.096], [0.3, 0.077, 0.082], [0.44, 0.063, 0.067], [0.5, 0.061, 0.066], [0.56, 0.061, 0.066], [0.68, 0.06, 0.063], [0.82, 0.05, 0.053], [0.93, 0.045, 0.049], [0.97, 0.046, 0.05], [0.972, 0.038, 0.04]], 16, PANTS, 0.86);
      leg.shoe = C.add([[0, 0.012, 0.02], [0.04, 0.034, 0.042], [0.2, 0.037, 0.05], [0.42, 0.04, 0.046], [0.62, 0.046, 0.036], [0.82, 0.045, 0.028], [0.94, 0.034, 0.021], [1, 0.012, 0.01]], 14, SHOE, 0.28); leg.sole = C.add([[0, 0.015, 0.012], [0.03, 0.037, 0.015], [0.3, 0.038, 0.015], [0.65, 0.05, 0.014], [0.9, 0.042, 0.013], [1, 0.015, 0.01]], 14, SOLE, 0.29); leg.sock = S.add([[0, 0.034, 0.036], [1, 0.033, 0.036]], 10, [0.6, 0.6, 0.6], 0.06); this.legs.push(leg);
    }
    this.torso = C.add([[0, 0.02, 0.02], [0.02, 0.155, 0.11], [0.2, 0.15, 0.105], [0.42, 0.15, 0.103], [0.7, 0.175, 0.115], [0.9, 0.17, 0.1], [0.98, 0.1, 0.07], [1, 0.03, 0.03]], 20, JACKET, 0.6); C.build(scene); S.build(scene);
    const ghost = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); this.head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 12), ghost); this.head.scale.set(0.85, 1.15, 1); this.head.castShadow = true; this.head.frustumCulled = false; scene.add(this.head);
    this.reset(); this.time = 0;
  }
  reset() { this.pose = null; }

  /** Target pose in body space (right, up, forward) from the feet. */
  target(p, pos, eye, toLocal) {
    const s = p.speed, st = p.state, ph = p.phase, k = clamp((s - 1.5) / 5), T = { hip: [0, 0.93, -0.03], chest: [0, 1.44, 0.0], hands: [], feet: [], rate: 16 };
    const hand = (r, u, f, o = {}) => T.hands.push({ p: [r, u, f], d: o.d || [0, 0.35, 1], n: o.n || null, curl: o.curl ?? 0.75, spread: o.spread || 0, rate: o.rate });
    const foot = (r, u, f, pitch = 0) => T.feet.push({ p: [r, u, f], pitch });
    const cycle = (side, sway = 0) => { const q = ph + (side > 0 ? Math.PI : 0), c = Math.cos(q), sw = Math.max(0, -Math.sin(q)), A = Math.min(0.62, 0.1 + s * 0.06); foot(side * 0.09 + sway, 0.09 + sw * sw * (0.1 + 0.045 * s), A * c - 0.05, sw > 0 ? -0.9 * sw * k : 0.25 * Math.max(0, c) * k); };
    const swing = side => { const a = Math.cos(ph + (side > 0 ? 0 : Math.PI)), up = Math.max(0, a); hand(side * lerp(0.25, 0.265 - 0.1 * up, k), lerp(0.9, 1.13 + 0.37 * up + 0.04 * Math.min(0, a), k), lerp(0.1, 0.12 + 0.4 * a, k), { d: [-side * 0.25 * k, lerp(-0.6, 0.75, k), lerp(0.4, 0.75, k)], n: [-side, 0, 0.1], curl: lerp(0.5, 0.95, k) }); };
    const l = p.ledge, onEdge = (gap, inset, pull = 0) => { const n = l.n; for (const side of [-1, 1]) { const w = V(l.p.x - n.x * inset + n.z * side * gap, l.top + 0.028, l.p.z - n.z * inset - n.x * side * gap); T.hands.push({ p: toLocal(w), d: [0, pull, 1], n: [0, -1, 0.1], curl: 0.18, spread: 0.6, rate: 46 }); } };

    if (st === 'ground' || st === 'wallrun') {
      const lean = k * 0.09; T.chest[2] += lean; T.chest[1] -= lean * 0.2;
      if (st === 'ground') { cycle(-1); cycle(1); if (p.stumble > 0.15) { const q = clamp(p.stumble * 1.6); hand(-0.26, lerp(1.1, 1.24, q), 0.5, { curl: 0.2, spread: 0.7, n: [0, -0.7, 0.7], d: [0, 0.6, 0.8] }); hand(0.3, lerp(1.0, 1.12, q), 0.44, { curl: 0.2, spread: 0.7, n: [0, -0.7, 0.7], d: [0, 0.6, 0.8] }); T.hip[1] -= 0.12 * q; } else { swing(-1); swing(1); } if (p.low) { T.hip = [0, 0.5, -0.12]; T.chest = [0, 0.78, 0.0]; T.hands.forEach(h => { h.p[1] *= 0.5; }); } }
      else { const w = p.wall.side; cycle(-1, w * 0.22); cycle(1, w * 0.22); T.feet.forEach(f => { f.p[1] += 0.12; }); T.hip[0] = w * 0.06; T.chest[0] = -w * 0.05; for (const side of [-1, 1]) side === w ? hand(w * 0.372, 1.5, 0.46, { d: [w * 0.12, 0.75, 0.6], n: [w, 0, 0], curl: 0.08, spread: 0.8 }) : hand(side * 0.42, 1.36 + Math.sin(ph) * 0.05, 0.4, { d: [side * 0.5, 0.35, 0.8], n: [0, -1, 0], curl: 0.35, spread: 0.6 }); }
    } else if (st === 'air') {
      const q = clamp((-p.vel.y - 5) / 7), t = this.time * 9; const a = Math.sin(ph) > 0 ? 1 : -1;
      foot(-0.1, lerp(0.34 + 0.08 * a, 0.12, q), lerp(0.26 * a, 0.22, q), -0.25); foot(0.1, lerp(0.34 - 0.08 * a, 0.2, q), lerp(-0.26 * a, 0.1, q), -0.25);
      for (const side of [-1, 1]) hand(side * (0.36 + 0.08 * q) + Math.cos(t + side) * 0.05 * q, 1.38 + 0.08 * (side === a ? 1 : 0) + Math.sin(t + side) * 0.09 * q, 0.4, { d: [side * 0.25, 0.5, 0.8], n: [-side * 0.35, -0.9, 0.2], curl: 0.35, spread: 0.6 }); T.rate = 9;
    } else if (st === 'wallclimb') {
      const q = Math.sin(ph); for (const side of [-1, 1]) hand(side * 0.2, 1.68 + side * q * 0.2, 0.42, { d: [0, 1, 0.12], n: [0, 0, 1], curl: 0.12, spread: 0.6, rate: 20 }); for (const side of [-1, 1]) foot(side * 0.12, 0.42 - side * q * 0.24, 0.24, 0.9);
    } else if (st === 'hang') { onEdge(0.21, 0.05); foot(-0.11, 0.32, 0.18, 0.7); foot(0.11, 0.16, 0.2, 0.7); T.hip[2] = -0.12; }
    else if (st === 'move') {
      const m = p.move, t = m.t; if (m.kind === 'vault') { t < 0.62 ? onEdge(0.2, 0.2) : (hand(-0.3, 0.8, 0.36), hand(0.3, 0.8, 0.36)); const q = Math.sin(clamp(t * 1.15) * Math.PI); foot(0.12 + 0.4 * q, 0.14 + 0.24 * q, 0.1 + 0.4 * q, 0.2); foot(0.3 + 0.34 * q, 0.1 + 0.2 * q, -0.1 + 0.42 * q, 0.2); T.hip = [0.12 * q, 0.46, -0.16]; T.chest = [0, 0.8, 0.02]; T.rate = 22; }
      else { t < 0.72 ? onEdge(0.2, 0.1) : (hand(-0.26, 0.95, 0.35), hand(0.26, 0.95, 0.35)); const q = Math.sin(t * Math.PI); foot(-0.11, 0.1 + 0.55 * q, 0.1 + 0.18 * q, 0.2); foot(0.11, 0.08 + 0.15 * q, -0.1, -0.4); T.hip = [0, 0.78, -0.2]; T.chest = [0, m.kind === 'climb' ? lerp(1.46, 1.2, t) : 1.18, 0.0]; T.rate = 24; }
    } else if (st === 'slide') { T.hip = [0, 0.2, 0.12]; T.chest = [0, 0.56, -0.2]; foot(0.1, 0.12, 0.98, 0.75); foot(-0.12, 0.2, 0.66, 0.5); hand(-0.46, 0.07, -0.05, { d: [-0.5, 0, 0.6], n: [0, -1, 0], curl: 0.1, spread: 0.7 }); hand(0.34, 0.66, 0.34, { d: [-0.1, 0.5, 0.8], n: [-0.5, -0.8, 0], curl: 0.4, spread: 0.5 }); T.rate = 14; }
    else { T.hip = [0, 0.3, -0.45]; T.chest = [0, 0.62, -0.22]; foot(-0.13, 0.2, 0.2, 0.3); foot(0.13, 0.24, 0.1, 0.3); hand(-0.24, 0.5, 0.36, { curl: 0.4 }); hand(0.24, 0.42, 0.4, { curl: 0.4 }); T.rate = 24; }
    return T;
  }

  update(p, pos, cam, dt, show) {
    this.cloth.mesh.visible = this.skin.mesh.visible = this.head.visible = show; if (!show) return; this.time += dt;
    const f = p.forward, F = V(f.x, 0, f.z), R = V(-f.z, 0, f.x), base = V(pos.x, pos.y, pos.z), U = V(0, 1, 0);
    const toLocal = w => { const d = w.clone().sub(base); return [d.dot(R), d.y, d.dot(F)]; }, world = a => V().copy(base).addScaledVector(R, a[0]).addScaledVector(U, a[1]).addScaledVector(F, a[2]), dir = a => V().addScaledVector(R, a[0]).addScaledVector(U, a[1]).addScaledVector(F, a[2]).normalize();
    const T = this.target(p, pos, cam, toLocal), O = this.pose; for (const h of T.hands) h.n ||= [0, -1, 0];
    if (!O) this.pose = T; else {
      const mixA = (a, b, k) => a.map((v, i) => lerp(v, b[i], k)), e = r => 1 - Math.exp(-r * dt); O.hip = mixA(O.hip, T.hip, e(T.rate)); O.chest = mixA(O.chest, T.chest, e(T.rate));
      T.hands.forEach((h, i) => { const o = O.hands[i], k = e(h.rate || T.rate); o.p = mixA(o.p, h.p, k); o.d = mixA(o.d, h.d, k); o.n = mixA(o.n, h.n, k); o.curl = lerp(o.curl, h.curl, k); o.spread = lerp(o.spread, h.spread, k); });
      T.feet.forEach((h, i) => { const o = O.feet[i], k = e(p.state === 'ground' ? 26 : T.rate); o.p = mixA(o.p, h.p, k); o.pitch = lerp(o.pitch, h.pitch, k); });
    }
    const l = p.ledge; if (l && (p.state === 'hang' || p.state === 'move')) {              // below the edge, hands stay on this side of the wall
      const gap = (pos.x - l.p.x) * l.n.x + (pos.z - l.p.z) * l.n.z - 0.19; for (const h of this.pose.hands) if (gap > -0.1 && pos.y + h.p[1] < l.top) h.p[2] = Math.min(h.p[2], Math.max(0.05, gap));
    }
    const Q = this.pose, hip = world(Q.hip), chest = world(Q.chest), back = F.clone().multiplyScalar(-0.09); const tuck = p.state === 'roll' || p.dead; this.cloth.put(this.torso, tuck ? [base, base, base].map((v, i) => v.clone().addScaledVector(U, -0.9 - i * 0.02)) : [hip.clone().add(back).addScaledVector(U, -0.06), V().lerpVectors(hip, chest, 0.55).add(back), chest.clone().add(back)], R);
    this.head.position.copy(chest).addScaledVector(U, 0.24).addScaledVector(F, -0.02);
    this.arms.forEach((a, i) => {
      const h = Q.hands[i], sh = chest.clone().addScaledVector(R, a.side * 0.185).addScaledVector(U, -0.04).addScaledVector(F, -0.03), goal = world(h.p), d = dir(h.d), n = dir(h.n); n.addScaledVector(d, -n.dot(d)); if (n.lengthSq() < 1e-4) n.copy(U).multiplyScalar(-1); n.normalize();
      const wristGoal = goal.clone().addScaledVector(d, -0.045), hint = V().addScaledVector(R, a.side * 0.55).addScaledVector(U, -0.8).addScaledVector(F, -0.35), [el, wr] = twoBone(sh, wristGoal, 0.3, 0.275, hint), w = V().crossVectors(n, d).normalize(), side = w.clone();
      this.skin.put(a.skin, [sh, el, wr], side); this.cloth.put(a.sleeve, [sh, el, wr], side); const kn = wr.clone().addScaledVector(d, 0.098); this.cloth.put(a.palm, [wr.clone().addScaledVector(d, -0.006), kn], w); this.cloth.put(a.strap, [wr.clone().addScaledVector(d, -0.004), wr.clone().addScaledVector(d, 0.018)], w);
      a.f.forEach((g, j) => { const spread = (j - 1.5) * (0.05 + 0.1 * h.spread), c = h.curl * (0.85 + j * 0.08); let q = wr.clone().addScaledVector(d, 0.086 - Math.abs(j - 1.2) * 0.005).addScaledVector(w, g.o), ang = 0; const pts = [q]; for (const [len, bend] of [[0.46, 1.15], [0.3, 1.35], [0.24, 0.85]]) { ang += c * bend; q = q.clone().addScaledVector(d, Math.cos(ang) * g.len * len).addScaledVector(n, Math.sin(ang) * g.len * len).addScaledVector(w, spread * g.len * len); pts.push(q); } this.skin.put(g.s, pts, w); this.cloth.put(g.g, pts, w); });
      const td = V().addScaledVector(w, this.thumbSide(a, w, R, n)).normalize(), t0 = wr.clone().addScaledVector(d, 0.022).addScaledVector(td, 0.028).addScaledVector(n, 0.006), t1 = t0.clone().addScaledVector(d, 0.03).addScaledVector(td, 0.024 * (1 - h.curl * 0.5)).addScaledVector(n, 0.012 * h.curl), t2 = t1.clone().addScaledVector(d, 0.027).addScaledVector(td, 0.006 - 0.02 * h.curl).addScaledVector(n, 0.012 * h.curl); this.skin.put(a.t.s, [t0, t1, t2], n); this.cloth.put(a.t.g, [t0, t1, t2], n);
    });
    this.legs.forEach((l, i) => {
      const ft = Q.feet[i], h = hip.clone().addScaledVector(R, l.side * 0.095), ank = world(ft.p), [kn, an] = twoBone(h, ank, 0.45, 0.43, V().copy(F).addScaledVector(R, l.side * 0.08)); this.cloth.put(l.pant, [h, kn, an], R);
      const c = Math.cos(ft.pitch), s = Math.sin(ft.pitch), fd = V().addScaledVector(F, c).addScaledVector(U, s), fu = V().addScaledVector(U, c).addScaledVector(F, -s), heel = an.clone().addScaledVector(fd, -0.075).addScaledVector(fu, -0.045), toe = heel.clone().addScaledVector(fd, 0.275);
      this.cloth.put(l.shoe, [heel, toe], R); this.cloth.put(l.sole, [heel.clone().addScaledVector(fu, -0.033), toe.clone().addScaledVector(fu, -0.013)], R); this.skin.put(l.sock, [an.clone().addScaledVector(fu, 0.03), an.clone().addScaledVector(fu, -0.02)], R);
    });
    this.cloth.flush(); this.skin.flush();
  }
  /** Thumbs sit toward the body's midline when palms face down, and on top when palms face in. */
  thumbSide(a, w, R, n) { const mid = w.dot(R) * -a.side, top = w.y; return (Math.abs(n.dot(R)) > 0.6 ? top : mid) >= 0 ? 1 : -1; }
}
