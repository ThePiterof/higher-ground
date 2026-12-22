// Camera feel: where the runner's head is, and how it reacts.
const ease = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const RAD = Math.PI / 180;

export class View {
  constructor() { this.calm = false; this.fovBase = 74; this.reset(); }
  reset() { Object.assign(this, { eye: 1.66, roll: 0, dip: 0, dipV: 0, tilt: 0, shake: 0, off: 0, lastY: null, fov: this.fovBase, bob: 0, t: 0, nod: 0, fwd: 0 }); }

  event(e) {
    const m = this.calm ? 0.35 : 1;
    if (e.type === 'land') { this.dipV -= Math.min(9, e.impact * (e.kind === 'soft' ? 0.24 : e.kind === 'roll' ? 0.1 : 0.6)) * m; if (e.kind === 'stumble' || e.kind === 'hard') { this.shake = (e.kind === 'hard' ? 1 : 0.55) * m; this.tilt += (Math.random() < 0.5 ? -1 : 1) * 9 * RAD * m; } }
    if (e.type === 'bump') this.shake = Math.min(1, e.force * 0.07) * m;
    if (e.type === 'grab') { this.dipV -= 2.2 * m; this.shake = 0.25 * m; }
    if (e.type === 'vault') this.tilt += 5 * RAD * m;
    if (e.type === 'jump' || e.type === 'walljump') this.dipV += 0.5 * m;
    if (e.type === 'dead' && e.how === 'impact') this.shake = 1.2 * m;
  }

  update(cam, p, pos, dt) {
    const m = this.calm ? 0.3 : 1, s = p.speed, st = p.state; this.t += dt;
    if (this.lastY !== null && p.grounded) { const d = pos.y - this.lastY; if (Math.abs(d) > 0.03 && Math.abs(d) < 0.6) this.off -= d; }
    this.lastY = pos.y; this.off = ease(this.off, 0, 13, dt);
    const want = st === 'roll' ? 0.62 : st === 'slide' ? 0.74 : p.low ? 0.86 : st === 'move' ? (p.move?.kind === 'climb' ? 1.62 : p.move?.kind === 'vault' ? 0.98 : 1.4) : p.dead ? 0.35 : 1.66;
    this.eye = ease(this.eye, want, st === 'roll' ? 16 : 11, dt);
    this.dipV += (-150 * this.dip - 15 * this.dipV) * dt; this.dip += this.dipV * dt; this.dip = Math.max(-0.75, this.dip);

    const run = (st === 'ground' || st === 'wallrun') ? Math.min(1, s / 8) : 0; this.bob = ease(this.bob, run, 8, dt);
    const ph = p.phase, bx = Math.sin(ph) * 0.028 * this.bob * m, by = -Math.abs(Math.cos(ph)) * 0.062 * this.bob * m + 0.03 * this.bob * m, br = Math.sin(ph) * 0.55 * RAD * this.bob * m;
    this.tilt = ease(this.tilt, 0, 6, dt); this.shake = ease(this.shake, 0, 5, dt);
    const side = st === 'wallrun' ? p.wall.side * 11 * RAD * m : 0; const f = p.forward, slip = s > 1 ? (p.vel.x * -f.z + p.vel.z * f.x) / s : 0;
    this.roll = ease(this.roll, side - slip * Math.min(1, s / 6) * 2.2 * RAD * m, 9, dt);
    let nod = 0; if (st === 'hang') nod = 7 * RAD; if (st === 'move' && p.move) nod = -Math.sin(p.move.t * Math.PI) * (p.move.kind === 'vault' ? 24 : 26) * RAD; if (st === 'slide') nod = 2 * RAD;
    this.nod = ease(this.nod, nod * m, 10, dt);
    let spin = 0; if (st === 'roll') { const k = Math.min(1, p.stateTime / 0.58), q = k * k * (3 - 2 * k); spin = this.calm ? -Math.sin(k * Math.PI) * 0.35 : -q * Math.PI * 2; }

    const n = (a) => (Math.sin(this.t * 47 + a) + Math.sin(this.t * 71 + a * 2.3)) * 0.5 * this.shake;
    this.fwd = ease(this.fwd, st === 'slide' ? -0.12 : st === 'hang' || st === 'wallclimb' || p.move?.kind === 'climb' ? -0.16 : p.move ? -0.02 : 0.1, 9, dt);
    const rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
    cam.position.set(pos.x + f.x * this.fwd + rx * bx, pos.y + this.off + this.eye + this.dip + by + n(1) * 0.05, pos.z + f.z * this.fwd + rz * bx);
    cam.rotation.set(p.pitch + this.nod + spin + n(2) * 0.03 + this.dip * 0.12, p.yaw + n(3) * 0.015, this.roll + this.tilt + br + n(4) * 0.03, 'YXZ');
    const air = st === 'air' && p.vel.y < -8 ? Math.min(6, (-p.vel.y - 8) * 0.7) : 0;
    this.fov = ease(this.fov, this.fovBase + (this.calm ? 3 : 11) * Math.max(0, Math.min(1, (s - 3.5) / 5.3)) + air * m, 5, dt);
    if (Math.abs(cam.fov - this.fov) > 0.01) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
  }
}
