// The runner. Reads input, moves through a World, reports what happened as events.
// pos is the point between the feet. yaw 0 looks north (-z); positive yaw turns left.
import { World, v3, dot } from './physics.js';

export const TUNE = {
  gravity: 14.2, jump: 5.5,
  topSpeed: 8.8, jogSpeed: 4.5,
  radius: 0.3, step: 0.4,
  coyote: 0.12, jumpBuffer: 0.16, rollWindow: 0.6,
  softDrop: 2.8, stumbleDrop: 5.6, deadlyDrop: 9.6,
  reach: 2.35, grabFall: 7.6, wallRunTime: 1.35, wallRunMin: 4.0,
};
const T = TUNE;
const STAND = { spheres: [0.72, 1.1, 1.45], r: 0.3 };
const LOW = { spheres: [0.6], r: 0.25 };
const RING = [[0, 0]];
for (let i = 0; i < 8; i++) RING.push([Math.cos(i * Math.PI / 4) * 0.2, Math.sin(i * Math.PI / 4) * 0.2]);
const DOWN = v3(0, -1, 0);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

export class Player {
  constructor(world) { this.world = world; this.events = []; this.reset(v3(), 0); }

  reset(pos, yaw) {
    Object.assign(this, {
      pos: { ...pos }, vel: v3(), yaw, pitch: 0,
      state: 'air', time: 0, stateTime: 0, airTime: 0,
      low: false, phase: 0, foot: 0,
      jumpBuf: 0, rollAt: -9, coyote: 0, stumble: 0,
      move: null, ledge: null, wall: null, lastWall: null, usedClimb: false,
      ground: null, lastGroundY: pos.y, dead: false, exertion: 0,
    });
    this.events.length = 0;
  }

  emit(type, data = {}) { this.events.push({ type, ...data }); }
  set(state) { this.state = state; this.stateTime = 0; }
  get speed() { return Math.hypot(this.vel.x, this.vel.z); }
  get forward() { return v3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }
  get grounded() { return this.state === 'ground' || this.state === 'slide' || this.state === 'roll'; }

  step(dt, inp) {
    if (this.dead) return;
    this.time += dt; this.stateTime += dt;
    this.jumpBuf = inp.jumpPressed ? T.jumpBuffer : Math.max(0, this.jumpBuf - dt);
    if (inp.crouchPressed) this.rollAt = this.time;
    this.stumble = Math.max(0, this.stumble - dt);
    this.world.gather(this.pos, 6);

    switch (this.state) {
      case 'ground': this.stepGround(dt, inp); break;
      case 'slide': this.stepSlide(dt, inp); break;
      case 'roll': this.stepRoll(dt, inp); break;
      case 'air': this.stepAir(dt, inp); break;
      case 'wallrun': this.stepWallRun(dt, inp); break;
      case 'wallclimb': this.stepWallClimb(dt, inp); break;
      case 'hang': this.stepHang(dt, inp); break;
      case 'move': this.stepMove(dt, inp); break;
    }
    const effort = this.state === 'ground' ? clamp((this.speed - 4) / 5, 0, 1) : this.grounded ? 0.5 : 0.9;
    this.exertion += (effort - this.exertion) * dt * (effort > this.exertion ? 0.12 : 0.06);
  }

  // ---- shared helpers -------------------------------------------------------

  body(low = this.low) { return low ? LOW : STAND; }

  fits(p, low) {
    const b = low ? LOW : STAND;
    for (const h of b.spheres) if (!this.world.clear(v3(p.x, p.y + h, p.z), b.r - 0.02)) return false;
    return true;
  }

  wish(inp) {
    const f = this.forward, x = (inp.right ? 1 : 0) - (inp.left ? 1 : 0), y = (inp.fwd ? 1 : 0) - (inp.back ? 1 : 0);
    let wx = f.x * y - f.z * x, wz = f.z * y + f.x * x;
    const l = Math.hypot(wx, wz);
    return l ? { x: wx / l, z: wz / l, fwd: y > 0, on: true } : { x: 0, z: 0, fwd: false, on: false };
  }

  /** Highest walkable surface under the feet between y+up and y-down. */
  probe(up, down) {
    let best = null;
    for (const [ox, oz] of RING) {
      const o = v3(this.pos.x + ox, this.pos.y + up, this.pos.z + oz);
      const h = this.world.ray(o, DOWN, up + down);
      if (h && h.n.y > 0.6 && (!best || h.p.y > best.p.y)) best = h;
    }
    return best;
  }

  /** Move by velocity and slide along whatever is hit. Returns the strongest wall hit. */
  slideMove(dt) {
    const p = this.pos, v = this.vel, b = this.body();
    p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt;
    let hit = null, lost = 0;
    for (let it = 0; it < 3; it++) {
      let moved = false;
      for (const h of b.spheres) for (const box of this.world.near) {
        const c = World.push(box, v3(p.x, p.y + h, p.z), b.r);
        if (!c) continue;
        p.x += c.n.x * c.depth; p.y += c.n.y * c.depth; p.z += c.n.z * c.depth;
        const into = dot(v, c.n);
        if (into < 0) {
          v.x -= c.n.x * into; v.y -= c.n.y * into; v.z -= c.n.z * into;
          if (-into > lost && Math.abs(c.n.y) < 0.5) { lost = -into; hit = c; }
        }
        moved = true;
      }
      if (!moved) break;
    }
    if (hit && lost > 3.5) this.emit('bump', { force: lost });
    return hit;
  }

  steer(dt, w, top, turn, grip) {
    const v = this.vel; let s = this.speed;
    if (!w.on) {
      const n = Math.max(0, s - 11 * grip * dt);
      if (s > 0) { v.x *= n / s; v.z *= n / s; }
      return;
    }
    if (s < 0.4) { v.x = w.x * 0.45; v.z = w.z * 0.45; s = 0.45; }
    const cur = Math.atan2(v.x, v.z), want = Math.atan2(w.x, w.z);
    let diff = want - cur;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    if (Math.abs(diff) > 2.0 && s > 1.5) {          // reversing: brake first
      const n = Math.max(0, s - 20 * grip * dt);
      v.x *= n / s; v.z *= n / s; return;
    }
    const rot = clamp(diff, -turn * dt, turn * dt), a = cur + rot;
    s *= Math.exp(-0.28 * Math.abs(rot));
    if (s < top) {
      const push = s < T.jogSpeed ? 10 : 4.2 * (1 - s / 9.6) + 0.15;   // quick to a jog, slow to a sprint
      s = Math.min(top, s + push * grip * dt);
    } else s = Math.max(top, s - 7 * dt);
    v.x = Math.sin(a) * s; v.z = Math.cos(a) * s;
  }

  stride(dt) {
    const s = this.speed;
    if (s < 0.5) return;
    this.phase += (s * dt / (0.62 + s * 0.17)) * Math.PI;
    const k = Math.floor(this.phase / Math.PI);
    if (k !== this.foot) { this.foot = k; this.emit('step', { side: k & 1, speed: s, surface: this.ground?.box.tag }); }
  }

  /** A climbable edge in front: { h, top, p, n, box } or null. */
  findLedge(dir, dist, hmin, hmax) {
    const p = this.pos;
    for (const h of [0.45, 0.7, 1.0, 1.3, 1.6, 1.9, 2.2]) {
      if (h > hmax) break;
      const hit = this.world.ray(v3(p.x, p.y + h, p.z), dir, dist);
      if (!hit || Math.abs(hit.n.y) > 0.3 || -dot(hit.n, dir) < 0.5) continue;
      const q = v3(hit.p.x - hit.n.x * 0.12, p.y + hmax + 0.02, hit.p.z - hit.n.z * 0.12);
      if (!this.world.clear(q, 0.01)) continue;
      const down = this.world.ray(q, DOWN, hmax - hmin + 0.02);
      if (!down || down.n.y < 0.7) continue;
      const top = down.p.y;
      if (!this.fits(v3(q.x - hit.n.x * 0.3, top, q.z - hit.n.z * 0.3), true)) continue;
      return { h: top - p.y, top, p: v3(hit.p.x, top, hit.p.z), n: hit.n, box: hit.box, dist: hit.t };
    }
    return null;
  }

  /** Go over (thin) or onto (deep) an edge. */
  startOver(l, speed) {
    const n = l.n, p = this.pos;
    let far = 0;
    for (let d = 0.2; d <= 1.7; d += 0.15) {
      const o = v3(l.p.x - n.x * d, l.top + 0.4, l.p.z - n.z * d);
      const g = this.world.ray(o, DOWN, 0.75);
      if (!g) { far = d; break; }
    }
    const inward = v3(-n.x, 0, -n.z);
    if (far) {
      const end = v3(l.p.x + inward.x * (far + 0.42), l.top - 0.32, l.p.z + inward.z * (far + 0.42));
      if (this.fits(end, false)) {
        const s = clamp(speed, 4.2, 9), len = Math.hypot(end.x - p.x, end.z - p.z);
        const apex = v3(l.p.x + inward.x * far * 0.5, l.top - 0.12, l.p.z + inward.z * far * 0.5);
        this.begin('vault', len / s, end, apex, v3(inward.x * s * 0.97, -0.4, inward.z * s * 0.97), l, true);
        this.emit('vault', { speed: s });
        return true;
      }
    }
    const end = v3(l.p.x + inward.x * 0.42, l.top, l.p.z + inward.z * 0.42);
    const keep = l.h < 1.4 ? clamp(speed * 0.72, 2, 6.5) : 2.2;
    const dur = l.h < 1.4 ? 0.26 + l.h * 0.2 : 0.72;
    this.begin(l.h < 1.4 ? 'mantle' : 'climb', dur, end, null, v3(inward.x * keep, 0, inward.z * keep), l, false);
    this.emit(l.h < 1.4 ? 'mantle' : 'climb');
    return true;
  }

  begin(kind, dur, end, apex, vel, ledge, toAir) {
    const p0 = { ...this.pos };
    const c = apex
      ? v3(2 * apex.x - (p0.x + end.x) / 2, 2 * apex.y - (p0.y + end.y) / 2, 2 * apex.z - (p0.z + end.z) / 2)
      : v3(p0.x, end.y + 0.12, p0.z);
    this.move = { kind, t: 0, dur, p0, c, end, vel, toAir };
    this.ledge = ledge;
    this.set('move');
  }

  jump() {
    this.jumpBuf = 0; this.coyote = 0; this.low = false;
    this.vel.y = T.jump * (this.stumble > 0 ? 0.75 : 1);
    this.set('air'); this.airTime = 0;
    this.emit('jump', { speed: this.speed });
  }

  fall() { this.set('air'); this.airTime = 0; this.coyote = T.coyote; }

  touchGround(g) {
    this.pos.y = g.p.y; this.ground = g; this.lastGroundY = g.p.y;
    this.lastWall = null; this.usedClimb = false;
  }

  // ---- states ---------------------------------------------------------------

  stepGround(dt, inp) {
    const w = this.wish(inp), v = this.vel;
    if (this.low && !inp.crouch && this.fits(this.pos, false)) this.low = false;
    if (inp.crouchPressed && this.speed > 4 && w.on && !this.stumble) { this.startSlide(); return this.stepSlide(dt, inp); }
    if (inp.crouch && this.speed < 4) this.low = true;

    if (this.jumpBuf > 0 && !this.low) {
      const l = w.fwd && this.findLedge(this.forward, 0.55 + this.speed * 0.2, 0.42, 1.4);
      if (l) { this.jumpBuf = 0; this.startOver(l, this.speed); return; }
      this.jump(); return this.stepAir(dt, inp);
    }
    let top = this.low ? 2.2 : w.fwd ? T.topSpeed : 3.4;
    if (this.stumble > 0) top = Math.min(top, this.stumble > 0.7 ? 1.2 : 3.2);
    const s = this.speed;
    this.steer(dt, w, top, s > 6 ? 5 : 9, this.stumble > 0 ? 0.6 : 1);
    v.y = 0;
    this.slideMove(dt);
    const g = this.probe(0.5, 0.35);
    if (!g) { this.low = false; return this.fall(); }
    this.touchGround(g);
    this.stride(dt);
  }

  startSlide() {
    const s = this.speed, k = Math.min(9.6, s + 0.7) / s;
    this.vel.x *= k; this.vel.z *= k; this.low = true;
    this.set('slide'); this.emit('slide', { speed: s, surface: this.ground?.box.tag });
  }

  stepSlide(dt, inp) {
    const v = this.vel, w = this.wish(inp);
    let s = this.speed;
    const down = this.ground ? -(this.ground.n.x * v.x + this.ground.n.z * v.z) / (s || 1) : 0;   // <0 going downhill
    const n = Math.max(0, s - (2.3 + down * 9) * dt);
    v.x *= n / (s || 1); v.z *= n / (s || 1); s = n;
    if (w.on && s > 0.5) {
      const cur = Math.atan2(v.x, v.z);
      let d = Math.atan2(w.x, w.z) - cur; d = Math.atan2(Math.sin(d), Math.cos(d));
      if (Math.abs(d) < 1.6) { const a = cur + clamp(d, -1.3 * dt, 1.3 * dt); v.x = Math.sin(a) * s; v.z = Math.cos(a) * s; }
    }
    v.y = 0;
    this.slideMove(dt);
    const g = this.probe(0.45, 0.4);
    if (!g) { this.low = false; this.emit('slideEnd'); return this.fall(); }
    this.touchGround(g);
    const room = this.fits(this.pos, false);
    if (this.jumpBuf > 0 && room) { this.emit('slideEnd'); return this.jump(); }
    if ((s < 2.6 || (!inp.crouch && this.stateTime > 0.3)) && (room || s < 2.2)) {
      this.low = !room; this.emit('slideEnd'); this.set('ground');
    }
  }

  stepRoll(dt, inp) {
    this.vel.y = 0;
    this.steer(dt, this.wish(inp), Math.max(this.speed, 4), 2.5, 0.5);
    this.slideMove(dt);
    const g = this.probe(0.45, 0.4);
    if (!g) { this.low = false; return this.fall(); }
    this.touchGround(g);
    if (inp.jumpPressed || this.rollJump) {           // a jump pressed mid-roll fires as you come up
      this.rollJump = true;
      if (this.stateTime > 0.42 && this.fits(this.pos, false)) { this.rollJump = false; this.low = false; this.jumpBuf = 0.05; this.set('ground'); return; }
    }
    if (this.stateTime > 0.62) { this.low = !this.fits(this.pos, false); this.set('ground'); }
  }

  stepAir(dt, inp) {
    const v = this.vel, w = this.wish(inp);
    this.airTime += dt; this.coyote = Math.max(0, this.coyote - dt);
    if (this.jumpBuf > 0 && this.coyote > 0) this.jump();

    if (w.on) {                                         // a little air control, never extra top speed
      const cap = Math.max(this.speed, 3.2);
      v.x += w.x * 4 * dt; v.z += w.z * 4 * dt;
      const s = this.speed; if (s > cap) { v.x *= cap / s; v.z *= cap / s; }
    }
    if (w.fwd && this.tryLedge()) return;
    if (w.fwd && this.tryWall()) return;

    v.y -= T.gravity * dt;
    const falling = v.y;
    this.slideMove(dt);
    if (falling <= 1.0) {
      const g = this.probe(0.5, 0.02);
      if (g && g.p.y >= this.pos.y - 0.02 && g.p.y - this.pos.y < 0.45) return this.land(g, -falling);
    }
  }

  tryLedge() {
    if (this.vel.y > 2.4 || this.vel.y < -T.grabFall) return false;     // falling too fast to hold on
    const l = this.findLedge(this.forward, 0.62, 0.45, T.reach);
    if (!l) return false;
    if (l.h < 1.4) return this.startOver(l, this.speed);
    this.ledge = l;
    this.pos.x = l.p.x + l.n.x * 0.36; this.pos.z = l.p.z + l.n.z * 0.36;
    this.emit('grab', { speed: Math.hypot(this.speed, this.vel.y) });
    this.vel = v3(); this.set('hang');
    this.hangY = Math.min(this.pos.y, l.top - 1.75);
    return true;
  }

  tryWall() {
    const v = this.vel, s = this.speed, f = this.forward, p = this.pos;
    // straight at it: run up
    if (!this.usedClimb && this.airTime < 0.9 && v.y > -3.5) {
      const a = this.world.ray(v3(p.x, p.y + 1.0, p.z), f, 0.66), b = a && this.world.ray(v3(p.x, p.y + 2.0, p.z), f, 0.8);
      if (a && b && Math.abs(a.n.y) < 0.2 && -dot(a.n, f) > 0.76) {
        this.usedClimb = true; this.wall = a;
        v.x = v.z = 0; v.y = Math.max(v.y, 4.6);
        this.set('wallclimb'); this.emit('wallclimb'); return true;
      }
    }
    if (s < T.wallRunMin || this.airTime < 0.08 || v.y > 4.4) return false;
    const d = v3(v.x / s, 0, v.z / s);
    for (const side of [-1, 1]) {
      const r = v3(-d.z * side, 0, d.x * side);        // +1 = right
      const a = this.world.ray(v3(p.x, p.y + 0.7, p.z), r, 0.9);
      if (!a || Math.abs(a.n.y) > 0.15 || !this.world.ray(v3(p.x, p.y + 1.5, p.z), r, 0.95)) continue;
      if (this.lastWall && dot(this.lastWall.n, a.n) > 0.9 && Math.abs(dot(a.n, a.p) - this.lastWall.d) < 1) continue;
      const into = -dot(a.n, v), along = Math.sqrt(Math.max(0, s * s - into * into));
      if (along < T.wallRunMin || into < -1.2 || dot(f, a.n) > 0.35) continue;
      const t = v3(v.x + a.n.x * into, 0, v.z + a.n.z * into);
      const run = Math.max(along, Math.min(s, 7)) / along;
      this.wall = { n: a.n, side, d: dot(a.n, a.p) }; this.lastWall = this.wall;
      v.x = t.x * run; v.z = t.z * run; v.y = clamp(v.y, 2.5, 3.2);
      this.set('wallrun'); this.emit('wallrun', { side }); return true;
    }
    return false;
  }

  stepWallRun(dt, inp) {
    const v = this.vel, p = this.pos, w = this.wall, n = w.n, t = this.stateTime;
    const s = this.speed, into = v3(-n.x, 0, -n.z);
    if (this.jumpBuf > 0 && t > 0.1) {
      const f = this.forward, tx = v.x / s, tz = v.z / s;
      let dx = tx + f.x * 0.8, dz = tz + f.z * 0.8; const l = Math.hypot(dx, dz) || 1;
      dx = dx / l * s; dz = dz / l * s;
      const off = dx * n.x + dz * n.z, need = Math.max(0, 3.6 - off);
      v.x = dx + n.x * need; v.z = dz + n.z * need; v.y = 5.2;
      this.jumpBuf = 0; this.set('air'); this.airTime = 0; this.emit('walljump'); return;
    }
    const hit = this.world.ray(v3(p.x, p.y + 0.8, p.z), into, 1.0);
    if (!hit || !inp.fwd || inp.crouchPressed || t > T.wallRunTime || dot(this.forward, n) > 0.75) {
      v.x += n.x * 0.9; v.z += n.z * 0.9;
      this.set('air'); this.airTime = 0.2; this.emit('wallend'); return;
    }
    const gap = hit.t - 0.4;
    p.x += into.x * gap * Math.min(1, dt * 14); p.z += into.z * gap * Math.min(1, dt * 14);
    v.y -= (3.6 + 5 * t) * dt;
    this.slideMove(dt); this.stride(dt * 0.9);
    if (this.speed < 3 ) { this.set('air'); this.emit('wallend'); return; }
    if (this.vel.y < 0) { const g = this.probe(0.5, 0.05); if (g) this.land(g, -this.vel.y); }
  }

  stepWallClimb(dt, inp) {
    const v = this.vel;
    v.y -= 4 * dt;
    this.slideMove(dt); this.phase += dt * 14;
    if (v.y < 2.4 || this.stateTime > 0.12) if (this.climbGrab()) return;
    if (this.stateTime > 0.38 || !inp.fwd) { this.set('air'); this.airTime = 0.5; }
  }
  climbGrab() { const y = this.vel.y; this.vel.y = 0; const ok = this.tryLedge(); if (!ok) this.vel.y = y; return ok; }

  stepHang(dt, inp) {
    this.pos.y += (this.hangY - this.pos.y) * Math.min(1, dt * 16);
    if (inp.crouchPressed || inp.back) {
      this.vel = v3(this.ledge.n.x * 1.2, 0, this.ledge.n.z * 1.2);
      this.pos.y -= 0.3; this.pos.x += this.ledge.n.x * 0.3; this.pos.z += this.ledge.n.z * 0.3;
      this.set('air'); this.airTime = 1; this.usedClimb = true; this.lastWall = null; return;
    }
    if (this.stateTime > 0.13 && (inp.fwd || this.jumpBuf > 0)) {
      this.jumpBuf = 0; this.ledge.h = this.ledge.top - this.pos.y; this.startOver(this.ledge, 3);
    }
  }

  stepMove(dt) {
    const m = this.move, p = this.pos;
    m.t = Math.min(1, m.t + dt / m.dur);
    const t = m.kind === 'climb' ? m.t * m.t * (3 - 2 * m.t) : m.t, u = 1 - t;
    const q = v3(u * u * m.p0.x + 2 * u * t * m.c.x + t * t * m.end.x, u * u * m.p0.y + 2 * u * t * m.c.y + t * t * m.end.y, u * u * m.p0.z + 2 * u * t * m.c.z + t * t * m.end.z);
    this.vel = v3((q.x - p.x) / dt, 0, (q.z - p.z) / dt);
    this.pos = q;
    if (m.t < 1) return;
    this.vel = m.vel; this.move = null;
    this.lastWall = null; this.usedClimb = false;
    if (m.toAir) { this.set('air'); this.airTime = 0.2; }
    else { this.low = !this.fits(this.pos, false); this.lastGroundY = this.pos.y; this.set('ground'); }
  }

  land(g, impact) {
    const drop = impact * impact / (2 * T.gravity), v = this.vel;
    v.y = 0; this.touchGround(g);
    if (drop >= T.deadlyDrop) { this.dead = true; this.emit('death', { drop }); return; }
    const roll = this.time - this.rollAt < T.rollWindow && drop > 1.6;
    this.low = false; this.set('ground');
    let kind = 'soft';
    if (roll) {
      const k = drop > T.stumbleDrop ? 0.8 : 0.97; v.x *= k; v.z *= k;
      kind = 'roll'; this.rollAt = -9; this.rollJump = false; this.low = true; this.set('roll');
    } else if (drop > T.stumbleDrop) { v.x *= 0.12; v.z *= 0.12; this.stumble = 1.5; kind = 'hard'; }
    else if (drop > T.softDrop) { v.x *= 0.4; v.z *= 0.4; this.stumble = 0.65; kind = 'stumble'; }
    this.emit('land', { impact, drop, kind, surface: g.box.tag });
  }
}
