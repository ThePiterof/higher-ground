// Collision world made of boxes. Pure JS, no rendering. Metres and seconds.
// A box is axis-aligned, or pitched/turned when it carries its own axes (ramps).

export const v3 = (x = 0, y = 0, z = 0) => ({ x, y, z });
export const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;

const CELL = 8;
const AX = [v3(1, 0, 0), v3(0, 1, 0), v3(0, 0, 1)];

/** Box from centre, half size and optional orthonormal axes [right, up, back]. */
export function makeBox(c, h, axes = null, tag = '') {
  const b = { c, h: [h.x, h.y, h.z], ax: axes || AX, aligned: !axes, tag };
  const r = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    r[0] += Math.abs(b.ax[i].x) * b.h[i];
    r[1] += Math.abs(b.ax[i].y) * b.h[i];
    r[2] += Math.abs(b.ax[i].z) * b.h[i];
  }
  b.min = v3(c.x - r[0], c.y - r[1], c.z - r[2]);
  b.max = v3(c.x + r[0], c.y + r[1], c.z + r[2]);
  return b;
}

export class World {
  constructor() { this.boxes = []; this.grid = new Map(); this.near = []; this.stamp = 0; }

  add(box) {
    box.seen = 0;
    this.boxes.push(box);
    for (let i = Math.floor(box.min.x / CELL); i <= Math.floor(box.max.x / CELL); i++)
      for (let k = Math.floor(box.min.z / CELL); k <= Math.floor(box.max.z / CELL); k++) {
        const key = i + ',' + k;
        if (!this.grid.has(key)) this.grid.set(key, []);
        this.grid.get(key).push(box);
      }
    return box;
  }

  /** Fill this.near with every box around a point; later tests use only those. */
  gather(p, r) {
    const near = this.near; near.length = 0;
    const s = ++this.stamp;
    for (let i = Math.floor((p.x - r) / CELL); i <= Math.floor((p.x + r) / CELL); i++)
      for (let k = Math.floor((p.z - r) / CELL); k <= Math.floor((p.z + r) / CELL); k++) {
        const cell = this.grid.get(i + ',' + k);
        if (!cell) continue;
        for (const b of cell) {
          if (b.seen === s) continue;
          b.seen = s;
          if (b.min.x < p.x + r && b.max.x > p.x - r && b.min.z < p.z + r && b.max.z > p.z - r) near.push(b);
        }
      }
    return near;
  }

  /** Nearest hit along a unit direction, or null. A ray that starts inside a box ignores it. */
  ray(o, d, max) {
    let best = max, hit = null, hitAxis = 0, hitSign = 0;
    for (const b of this.near) {
      const dx = o.x - b.c.x, dy = o.y - b.c.y, dz = o.z - b.c.z;
      let t0 = -Infinity, t1 = Infinity, axis = 0, sign = 0, miss = false;
      for (let i = 0; i < 3; i++) {
        const a = b.ax[i];
        const p = dx * a.x + dy * a.y + dz * a.z;
        const q = d.x * a.x + d.y * a.y + d.z * a.z;
        if (Math.abs(q) < 1e-9) { if (Math.abs(p) > b.h[i]) { miss = true; break; } continue; }
        const inv = 1 / q;
        const near = (-Math.sign(q) * b.h[i] - p) * inv, far = (Math.sign(q) * b.h[i] - p) * inv;
        if (near > t0) { t0 = near; axis = i; sign = -Math.sign(q); }
        if (far < t1) t1 = far;
        if (t0 > t1) { miss = true; break; }
      }
      if (miss || t0 < 0 || t0 > best) continue;
      best = t0; hit = b; hitAxis = axis; hitSign = sign;
    }
    if (!hit) return null;
    const a = hit.ax[hitAxis];
    return {
      t: best, box: hit,
      n: v3(a.x * hitSign, a.y * hitSign, a.z * hitSign),
      p: v3(o.x + d.x * best, o.y + d.y * best, o.z + d.z * best),
    };
  }

  /** Push vector needed to free a sphere from one box, or null. */
  static push(b, p, r) {
    const dx = p.x - b.c.x, dy = p.y - b.c.y, dz = p.z - b.c.z;
    const l = [0, 0, 0], q = [0, 0, 0];
    let inside = true, d2 = 0;
    for (let i = 0; i < 3; i++) {
      const a = b.ax[i];
      l[i] = dx * a.x + dy * a.y + dz * a.z;
      q[i] = Math.max(-b.h[i], Math.min(b.h[i], l[i]));
      const e = l[i] - q[i];
      if (e !== 0) inside = false;
      d2 += e * e;
    }
    if (!inside) {
      if (d2 >= r * r) return null;
      const d = Math.sqrt(d2), n = v3();
      for (let i = 0; i < 3; i++) {
        const e = (l[i] - q[i]) / d;
        n.x += b.ax[i].x * e; n.y += b.ax[i].y * e; n.z += b.ax[i].z * e;
      }
      return { n, depth: r - d };
    }
    let m = 0, gap = Infinity;
    for (let i = 0; i < 3; i++) if (b.h[i] - Math.abs(l[i]) < gap) { gap = b.h[i] - Math.abs(l[i]); m = i; }
    const s = l[m] < 0 ? -1 : 1, a = b.ax[m];
    return { n: v3(a.x * s, a.y * s, a.z * s), depth: r + gap };
  }

  /** True when a sphere touches nothing. */
  clear(p, r) {
    for (const b of this.near) if (World.push(b, p, r)) return false;
    return true;
  }
}
