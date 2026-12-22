// Where the surrounding city stands. Pure data, same every time.
import { level } from './level.js';

let s = 90210; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;

export const streets = [                                   // axis 'n' runs north-south at e = pos
  { axis: 'n', pos: 52, a: -330, b: 800, w: 15 }, { axis: 'n', pos: -34, a: -330, b: 236, w: 13 }, { axis: 'n', pos: 132, a: -330, b: 800, w: 15 },
  { axis: 'n', pos: -132, a: -330, b: 800, w: 15 }, { axis: 'n', pos: 230, a: -330, b: 800, w: 13 }, { axis: 'n', pos: -240, a: -330, b: 800, w: 13 },
  { axis: 'e', pos: 235, a: -460, b: 460, w: 15 }, { axis: 'e', pos: -70, a: -460, b: 460, w: 15 }, { axis: 'e', pos: 470, a: -460, b: 460, w: 15 },
  { axis: 'e', pos: 82, a: 52, b: 460, w: 13 }, { axis: 'e', pos: 90, a: -460, b: -34, w: 13 }, { axis: 'e', pos: 350, a: 52, b: 460, w: 13 }, { axis: 'e', pos: 600, a: -460, b: 460, w: 13 },
];

const route = level.solids.filter(b => b.kind === 'building' || b.kind === 'slab' || b.kind === 'skybridge' || b.kind === 'hoarding' || b.kind === 'billboard' || b.kind === 'jib' || b.kind === 'girder' || b.kind === 'scaffold');
const gap = (b, e0, e1, n0, n1) => Math.hypot(Math.max(0, b.e0 - e1, e0 - b.e1), Math.max(0, b.n0 - n1, n0 - b.n1));

export const city = [];                                    // { e0,e1,n0,n1,y0,y1, wall, near }
export const trees = [];
for (let e = -430; e < 430; e += 26) for (let n = -300; n < 780; n += 26) {
  const w = 16 + rnd() * 8, d = 16 + rnd() * 8, ce = e + (rnd() - 0.5) * 6, cn = n + (rnd() - 0.5) * 6;
  const e0 = ce - w / 2, e1 = ce + w / 2, n0 = cn - d / 2, n1 = cn + d / 2, r1 = rnd(), r2 = rnd(), wall = ['brick', 'concrete', 'plaster', 'plaster', 'concrete', 'glass'][rnd() * 6 | 0];
  if (streets.some(t => t.axis === 'n' ? (Math.max(e0 - t.pos, t.pos - e1) < t.w / 2 + 3 && n1 > t.a && n0 < t.b) : (Math.max(n0 - t.pos, t.pos - n1) < t.w / 2 + 3 && e1 > t.a && e0 < t.b))) continue;
  let near = 1e9, cap = 1e9;
  for (const b of route) { const g = gap(b, e0, e1, n0, n1); near = Math.min(near, g); if (g < 48) cap = Math.min(cap, (b.kind === 'building' ? b.y1 : 40) - 11.5); }
  if (near < 4) continue;
  const centre = Math.exp(-(((ce + 330) / 130) ** 2 + ((cn - 330) / 150) ** 2)), east = Math.exp(-(((ce - 330) / 110) ** 2 + ((cn - 480) / 150) ** 2));
  let h = 13 + r1 * r1 * 26 + (centre + east * 0.8) * (30 + r2 * 105);
  if (near < 48) h = near > 13 && r2 < 0.085 ? 56 + r1 * 16 : Math.min(h, cap, 14 + r1 * 14);
  city.push({ kind: 'city', e0, e1, n0, n1, y0: 0, y1: h, wall: h > 60 && r2 > 0.3 ? 'glass' : wall, near });
}
for (const t of streets) for (let a = t.a + 6; a < t.b; a += 9) for (const side of [-1, 1]) {
  if (rnd() < 0.35) continue;
  const o = t.pos + side * (t.w / 2 + 1.4), e = t.axis === 'n' ? o : a, n = t.axis === 'n' ? a : o;
  if (streets.some(q => q !== t && (q.axis === 'n' ? Math.abs(e - q.pos) < q.w / 2 + 2 : Math.abs(n - q.pos) < q.w / 2 + 2))) continue;
  if (route.some(b => gap(b, e, e, n, n) < 2.2)) continue;
  trees.push({ e, n, s: 0.75 + rnd() * 0.6, r: rnd() });
}
export const nearCity = city.filter(b => b.near < 40);
