import test from 'node:test';
import assert from 'node:assert/strict';
import { World, makeBox, v3 } from '../js/physics.js';
import { Player } from '../js/player.js';

const DT = 1 / 120;
// boxes as [e0,e1,n0,n1,y0,y1]
function setup(boxes, at = [0, 0, 0]) {
  const w = new World();
  for (const [e0, e1, n0, n1, y0, y1] of boxes)
    w.add(makeBox(v3((e0 + e1) / 2, (y0 + y1) / 2, -(n0 + n1) / 2), v3((e1 - e0) / 2, (y1 - y0) / 2, (n1 - n0) / 2)));
  const p = new Player(w); p.reset(v3(at[0], at[2], -at[1]), 0);
  return p;
}
/** plan(p, t) returns the input for this step; stops early when until(p) is true. */
function run(p, secs, plan = () => ({ fwd: true }), until) {
  const ev = [];
  for (let t = 0; t < secs; t += DT) {
    p.step(DT, plan(p, t) || {}); ev.push(...p.events); p.events.length = 0;
    if (until?.(p)) break;
  }
  return ev.map(e => e.kind || e.type).filter(e => e !== 'step');
}
const n = p => -p.pos.z;
const once = (cond, input) => { let done = false; return p => { const r = { fwd: true }; if (!done && cond(p)) { done = true; Object.assign(r, input); } return r; }; };
const FLOOR = [-20, 20, -10, 200, -1, 0];

test('speed builds up gradually to a sprint', () => {
  const p = setup([FLOOR]);
  run(p, 1); assert.ok(p.speed > 4 && p.speed < 6.5, `1s: ${p.speed}`);
  run(p, 5); assert.ok(p.speed > 8.2, `6s: ${p.speed}`);
});
test('a sprint jump clears a 5 m gap but not a 9 m one', () => {
  for (const [gap, ok] of [[5, true], [9, false]]) {
    const p = setup([[-5, 5, -45, 10, -1, 0], [-5, 5, 10 + gap, 60, -1, 0]], [0, -44, 0]);
    run(p, 9, once(p => n(p) > 9.7, { jumpPressed: true }), p => n(p) > 10 + gap + 2 || p.pos.y < -8);
    assert.equal(p.pos.y > -0.5, ok, `gap ${gap}: y ${p.pos.y}`);
  }
});
test('vaulting a low wall keeps speed', () => {
  const p = setup([FLOOR, [-5, 5, 30, 30.4, 0, 0.95]]);
  const before = { s: 0 };
  const ev = run(p, 8, once(p => { before.s = p.speed; return n(p) > 28.6; }, { jumpPressed: true }), p => n(p) > 32.5);
  assert.ok(ev.includes('vault'), ev.join()); assert.ok(p.speed > before.s * 0.8, `${p.speed} from ${before.s}`);
  assert.ok(n(p) > 32);
});
test('climbs a 2.6 m ledge and a 3.6 m wall, not a 6 m wall', () => {
  for (const [h, ok] of [[2.6, true], [3.6, true], [6, false]]) {
    const p = setup([FLOOR, [-5, 5, 20, 40, 0, h]]);
    run(p, 9, once(p => n(p) > 18.6, { jumpPressed: true }), p => n(p) > 23);
    assert.equal(p.pos.y > h - 0.1, ok, `${h} m: y ${p.pos.y}`);
  }
});
test('hanging from a ledge: back drops down', () => {
  const p = setup([FLOOR, [-5, 5, 20, 40, 0, 2.9]]);
  run(p, 9, once(p => n(p) > 18.8, { jumpPressed: true }), p => p.state === 'hang');
  assert.equal(p.state, 'hang');
  run(p, 1.5, () => ({ back: true })); assert.ok(p.pos.y < 0.1 && p.state === 'ground');
});
const WALLGAP = [[-5, 2, -40, 10, -1, 0], [-5, 6, 20, 60, -2, -1], [2, 3, 5, 24, -3, 6]];
test('a wall-run crosses a 10 m gap that a jump cannot', () => {
  const plan = () => once(p => n(p) > 9.6, { jumpPressed: true }), end = p => n(p) > 22 || p.pos.y < -8;
  const a = setup(WALLGAP, [1.4, -20, 0]); const ev = run(a, 9, plan(), end);
  assert.ok(ev.includes('wallrun')); assert.ok(a.pos.y > -1.2, `y ${a.pos.y}`);
  const b = setup(WALLGAP.slice(0, 2), [1.4, -20, 0]); run(b, 9, plan(), end);
  assert.ok(b.pos.y < -5);
});
test('a wall-jump leaves the wall sideways and up', () => {
  const p = setup(WALLGAP, [1.4, -20, 0]);
  run(p, 9, once(p => n(p) > 9.6, { jumpPressed: true }), p => p.state === 'wallrun' && p.stateTime > 0.5);
  p.step(DT, { fwd: true, jumpPressed: true });
  assert.ok(p.vel.x < -3 && p.vel.y > 4, JSON.stringify(p.vel));
});
test('slides under a 1 m gap and cannot stand up beneath it', () => {
  const p = setup([FLOOR, [-5, 5, 20, 34, 1, 3]]);
  run(p, 9, once(p => n(p) > 18, { crouchPressed: true, crouch: true }), p => n(p) > 22);
  assert.ok(p.low); run(p, 1, () => ({})); assert.ok(p.low && p.pos.y < 0.05);
  run(p, 9, () => ({ fwd: true }), p => n(p) > 36); assert.ok(n(p) > 36 && !p.low);
});
const DROP = h => [[-5, 5, -40, 10, -1, 0], [-5, 5, 10, 80, -h - 1, -h]];
test('a 4 m drop stumbles you; a roll keeps the speed', () => {
  const a = setup(DROP(4), [0, -20, 0]); let ev = run(a, 9, undefined, p => p.stumble > 0);
  assert.ok(ev.includes('stumble')); assert.ok(a.speed < 4.5);
  const b = setup(DROP(4), [0, -20, 0]);
  ev = run(b, 9, once(p => p.pos.y < -2.6, { crouchPressed: true }), p => p.state === 'roll' && p.stateTime > 0.3);
  assert.ok(ev.includes('roll')); assert.ok(b.speed > 7, `${b.speed}`);
});
test('a 12 m drop is fatal', () => {
  const p = setup(DROP(12), [0, -20, 0]); run(p, 9, undefined, p => p.dead); assert.ok(p.dead);
});
test('never falls through a roof at terminal speed', () => {
  const p = setup([[-5, 5, -5, 5, -0.3, 0]], [0, 0, 120]); run(p, 9, () => ({}), p => p.dead);
  assert.ok(p.dead && Math.abs(p.pos.y) < 0.1);
});
test('running into walls never pushes the runner inside them', () => {
  const p = setup([FLOOR, [-6, -4, 5, 60, 0, 9], [4, 6, 5, 60, 0, 9], [-6, 6, 40, 42, 0, 9]]);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  run(p, 60, () => { p.yaw += (rnd() - 0.5) * 0.5; return { fwd: rnd() > 0.1, left: rnd() > 0.7, right: rnd() > 0.7, jumpPressed: rnd() > 0.97, crouch: rnd() > 0.8, crouchPressed: rnd() > 0.98 }; });
  assert.ok(p.pos.y > -0.01 && Number.isFinite(p.pos.x));
});
