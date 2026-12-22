// Follows a list of [east, north, action] points using ordinary player input.
// Used by the tests to prove the route can be finished, and to take screenshots.
export class Bot {
  constructor(path) { this.path = path; this.i = 0; this.slide = 0; this.log = []; }
  /** Continue from the first point ahead of a respawn. */
  resume(i) { this.i = i; }

  input(p, dt) {
    const inp = { fwd: true, back: false, left: false, right: false, crouch: false, jumpPressed: false, crouchPressed: false };
    const wp = this.path[this.i];
    if (!wp) return { ...inp, fwd: false };
    const e = p.pos.x, n = -p.pos.z, de = wp[0] - e, dn = wp[1] - n, d = Math.hypot(de, dn);
    const want = Math.atan2(-de, dn);
    let turn = want - p.yaw; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    if (p.state !== 'move' && p.state !== 'hang' && d > 0.5) p.yaw += Math.max(-7 * dt, Math.min(7 * dt, turn));

    const s = p.speed || 1, ahead = (de * p.vel.x - dn * p.vel.z) / s;
    if ((ahead < 0.08 && d < 2.2) || d < 0.25) {
      const act = wp[2], busy = p.state === 'move' || p.state === 'hang';
      if (!(busy && act)) {
        if (act === 'J' && p.grounded) { inp.jumpPressed = true; this.i++; }
        else if (act === 'W') { inp.jumpPressed = p.state === 'wallrun'; this.i++; }
        else if (act === 'S') { inp.crouchPressed = true; this.slide = 0.75; this.i++; }
        else if (act !== 'J' || p.state === 'air') this.i++;
      }
    }
    if (this.slide > 0) { this.slide -= dt; inp.crouch = true; }
    // roll out of anything high
    if (p.state === 'air' && p.vel.y < -6 && p.time - p.rollAt > 0.6) {
      const g = p.probe(0, 1.6);
      if (g && (p.vel.y ** 2) / 28.4 + p.pos.y - g.p.y > 2.75) inp.crouchPressed = true;
    }
    return inp;
  }
}
