import test from 'node:test';
import assert from 'node:assert/strict';
import { level, buildWorld, botPath, SHORTCUTS } from '../js/level.js';
import { Game, clockText, readSave } from '../js/game.js';
import { Bot } from '../js/bot.js';
import { nearCity } from '../js/citymap.js';

const DT = 1 / 120;
const mem = (init) => { const m = { v: init }; return { getItem: () => m.v ?? null, setItem: (_, s) => { m.v = s; }, m }; };

export function runBot(choice, limit = 240, trace = false) {
  const g = new Game(level, buildWorld(nearCity), mem()), b = new Bot(botPath(choice));
  let last = 0;
  for (let t = 0; t < limit && !g.finished; t += DT) {
    g.step(DT, b.input(g.player, DT));
    for (const e of g.events) if (e.type !== 'step' && trace) {
      const p = g.player.pos; console.log(t.toFixed(2), e.type, e.kind || e.name || e.how || '', `e${p.x.toFixed(1)} n${(-p.z).toFixed(1)} y${p.y.toFixed(1)} s${g.player.speed.toFixed(1)} wp${b.i}`);
    }
    g.events.length = 0;
    if (g.falls) break;
  }
  return { g, b };
}
const where = r => `cp ${r.g.cp}, wp ${r.b.i} ${JSON.stringify(botPath({})[r.b.i])}, at e${r.g.player.pos.x.toFixed(1)} n${(-r.g.player.pos.z).toFixed(1)} y${r.g.player.pos.y.toFixed(1)}`;

test('the safe route can be finished without a fall', () => {
  const r = runBot({});
  assert.ok(r.g.finished && r.g.falls === 0, where(r));
  assert.ok(r.g.clock > 90 && r.g.clock < 180, clockText(r.g.clock));
});
for (const k of SHORTCUTS) test(`shortcut "${k}" works and saves time`, () => {
  const safe = runBot({}), fast = runBot({ [k]: true });
  assert.ok(fast.g.finished && fast.g.falls === 0, where(fast));
  assert.ok(fast.g.clock < safe.g.clock - 0.5, `${clockText(fast.g.clock)} vs ${clockText(safe.g.clock)}`);
});
test('every checkpoint is a safe place to stand', () => {
  const g = new Game(level, buildWorld(nearCity), mem());
  level.checkpoints.forEach((c, i) => {
    g.cp = i; g.respawn();
    for (let t = 0; t < 1; t += DT) g.step(DT, {});
    assert.ok(g.player.state === 'ground' && Math.abs(g.player.pos.y - c.y) < 0.05 && g.player.fits(g.player.pos, false), c.name);
  });
});
test('stepping off a roof always brings you back to the checkpoint', () => {
  const g = new Game(level, buildWorld(nearCity), mem());
  g.player.yaw = Math.PI / 2;
  for (let t = 0; t < 12; t += DT) g.step(DT, { fwd: g.falls === 0 });
  assert.equal(g.falls, 1); assert.equal(g.player.state, 'ground'); assert.ok(Math.abs(-g.player.pos.z + 8) < 0.1);
});
test('best time is saved, and a slower run does not replace it', () => {
  const s = mem(), g = new Game(level, buildWorld(nearCity), s);
  g.clock = 100; g.finish(); assert.equal(readSave(s).best, 100);
  g.restart(); g.clock = 120; g.finish(); assert.equal(readSave(s).best, 100); assert.equal(g.isBest, false); assert.equal(g.delta, 20);
});
test('missing, corrupt or blocked storage never breaks the game', () => {
  for (const s of [mem(), mem('{oops'), mem('{"best":"x"}'), mem('null'), { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); } }, null]) {
    const g = new Game(level, buildWorld(nearCity), s); assert.equal(g.save.best, null);
    g.clock = 9; g.finish(); assert.equal(g.save.best, 9);
  }
});
test('clock text', () => { assert.equal(clockText(0), '0:00.00'); assert.equal(clockText(125.349), '2:05.34'); });
if (process.env.TRACE) runBot(JSON.parse(process.env.TRACE), 240, true);
