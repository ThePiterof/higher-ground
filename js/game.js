// Rules of the run: clock, checkpoints, respawns, best time. No rendering.
import { Player } from './player.js';
import { v3 } from './physics.js';

const KEY = 'rooftop-run-v1';
const RESPAWN = 1.15;

export function readSave(store) {
  try {
    const s = JSON.parse(store.getItem(KEY));
    const ok = s && Number.isFinite(s.best) && s.best > 0 && Array.isArray(s.splits) && s.splits.every(Number.isFinite);
    return ok ? { best: s.best, splits: s.splits } : { best: null, splits: [] };
  } catch { return { best: null, splits: [] }; }
}
function writeSave(store, s) { try { store.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; } }

export class Game {
  constructor(level, world, store) {
    this.level = level; this.world = world; this.store = store;
    this.player = new Player(world); this.save = readSave(store); this.events = [];
    this.restart();
  }

  spawn(i) {
    const c = this.level.checkpoints[i];
    this.player.reset(v3(c.e, c.y + 0.05, -c.n), c.yaw * Math.PI / 180);
  }

  restart() {
    Object.assign(this, { clock: 0, running: false, finished: false, cp: 0, splits: [], falls: 0, dying: 0, isBest: false, delta: null });
    this.spawn(0); this.emit('restart');
  }

  /** Back to the last checkpoint; the clock keeps going. */
  respawn() { this.dying = 0; this.spawn(this.cp); this.emit('respawn'); }

  emit(type, d = {}) { this.events.push({ type, ...d }); }

  get target() { return this.level.checkpoints[this.cp + 1] || this.level.finish; }

  step(dt, inp) {
    const p = this.player;
    if (!this.running && !this.finished && (inp.fwd || inp.back || inp.left || inp.right || inp.jumpPressed)) this.running = true;
    if (this.running) this.clock += dt;
    p.step(dt, inp);
    this.events.push(...p.events); p.events.length = 0;

    if (this.dying > 0) { this.dying -= dt; if (this.dying <= 0) this.respawn(); return; }
    if (p.dead || p.pos.y < p.lastGroundY - 13) { this.die(p.dead ? 'impact' : 'fall'); return; }
    if (this.finished) return;

    const t = this.target, near = Math.hypot(p.pos.x - t.e, -p.pos.z - t.n) < (t.r || 6) && Math.abs(p.pos.y - t.y) < 2.2 && p.state !== 'air';
    if (!near) return;
    if (t === this.level.finish) return this.finish();
    this.cp++;
    this.splits[this.cp] = this.clock;
    const ref = this.save.splits[this.cp];
    this.delta = Number.isFinite(ref) && ref > 0 ? this.clock - ref : null;
    this.emit('checkpoint', { index: this.cp, name: t.name, time: this.clock, delta: this.delta });
  }

  die(how) { this.dying = how === 'impact' ? RESPAWN : 0.6; this.falls++; this.emit('dead', { how }); }

  finish() {
    this.running = false; this.finished = true;
    const old = this.save.best;
    this.isBest = old === null || this.clock < old;
    this.delta = old === null ? null : this.clock - old;
    if (this.isBest) {
      this.save = { best: this.clock, splits: Array.from(this.level.checkpoints, (_, i) => this.splits[i] ?? 0) };
      this.saved = writeSave(this.store, this.save);
    }
    this.emit('finish', { time: this.clock, best: this.isBest, delta: this.delta });
  }
}

export function clockText(t) {
  const c = Math.floor(t * 100 + 1e-6), m = Math.floor(c / 6000), s = Math.floor(c / 100) % 60;
  return `${m}:${String(s).padStart(2, '0')}.${String(c % 100).padStart(2, '0')}`;
}
