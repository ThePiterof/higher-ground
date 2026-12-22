// Plays in a real browser with real key presses and checks the screens. Runs at a tiny size so software rendering keeps up.
import { createRequire } from 'node:module'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright'), root = path.resolve(import.meta.dirname, '..'), out = process.argv[2];
const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const srv = http.createServer((q, r) => { const f = path.join(root, q.url.replace(/\/$/, '/index.html')); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': type[path.extname(f)] || 'text/plain' }); r.end(d); }); }).listen(0);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), errs = [];
const open = async (init) => { const c = await b.newContext({ viewport: { width: 400, height: 225 } }), p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_|Failed to load/.test(m.text())) errs.push(m.text()); }); if (init) await p.addInitScript(init); await p.goto(`http://localhost:${srv.address().port}/`); await p.waitForFunction(() => window.higherGround, null, { timeout: 60000 }); return p; };
const S = p => p.evaluate(() => { const g = higherGround.game, q = g.player; return { mode: higherGround.mode, n: -q.pos.z, yaw: q.yaw, clock: g.clock, state: q.state, speed: q.speed, best: g.save.best, falls: g.falls }; });
const ok = m => console.log('ok  ', m);

const p = await open(() => { localStorage.setItem('rooftop-settings', JSON.stringify({ gfx: 'low' })); });
let s = await S(p); assert.equal(s.mode, 'menu'); assert.equal(s.clock, 0); ok('opens on the menu, clock stopped');
await p.click('#play'); await p.waitForTimeout(700); s = await S(p); assert.equal(s.mode, 'play'); assert.equal(s.clock, 0); ok('Run starts play; clock waits for the first move');
await p.keyboard.down('KeyW'); await p.waitForFunction(() => -higherGround.game.player.pos.z > -3, null, { timeout: 15000 }); s = await S(p); assert.ok(s.speed > 3 && s.clock > 0); ok('holding W runs');
const y0 = s.yaw; const locked = await p.evaluate(() => !!document.pointerLockElement); await p.evaluate(() => { for (let i = 0; i < 4; i++) window.dispatchEvent(new MouseEvent('mousemove', { movementX: 40, movementY: 0 })); });   // headless pointer lock reports its own re-centring, so send clean movement
await p.waitForTimeout(150); s = await S(p); assert.ok(Math.abs(s.yaw - y0) > 0.05); assert.ok(locked); ok('mouse turns the view with the pointer locked');
await p.keyboard.press('KeyP'); await p.waitForTimeout(200); s = await S(p); assert.equal(s.mode, 'pause'); const c0 = s.clock, n0 = s.n; await p.waitForTimeout(500); s = await S(p); assert.equal(s.clock, c0); assert.equal(s.n, n0); ok('pause stops the clock and the runner');
await p.keyboard.up('KeyW'); await p.click('#openset'); assert.ok(await p.isVisible('#settings')); if (out) await p.setViewportSize({ width: 1100, height: 640 }), await p.waitForTimeout(400), await p.screenshot({ path: out + '/settings.png' }), await p.setViewportSize({ width: 400, height: 225 }); await p.fill('#sens', '2'); await p.click('#closeset'); assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('rooftop-settings')).sens), 2); ok('settings open, change and save');
await p.click('#play'); await p.waitForTimeout(400); s = await S(p); assert.equal(s.mode, 'play'); await p.evaluate(() => window.dispatchEvent(new Event('blur'))); s = await S(p); assert.equal(s.mode, 'pause'); ok('losing focus pauses');
await p.click('#again'); await p.waitForTimeout(300); s = await S(p); assert.equal(s.clock, 0); assert.ok(s.n < -7); ok('restart goes back to the start');
await p.evaluate(() => { const h = higherGround; window.requestAnimationFrame = () => 0; h.autopilot({ all: true }); const r = h.renderer, real = r.render.bind(r); r.render = () => {}; for (let i = 0; i < 130 * 60 && h.mode === 'play'; i++) h.step(1 / 60); r.render = real; h.autopilot(null); });
await p.waitForSelector('#done:not([hidden])', { timeout: 5000 }); s = await S(p); assert.equal(s.mode, 'done'); assert.ok(s.best > 90 && s.best < 180); assert.equal(s.falls, 0); ok(`full run finishes in the browser: ${(await p.textContent('#donetime'))}`);
if (out) { await p.setViewportSize({ width: 1100, height: 700 }); await p.evaluate(() => higherGround.step(1 / 60)); await p.waitForTimeout(300); await p.screenshot({ path: out + '/done.png' }); }
await p.reload(); await p.waitForFunction(() => window.higherGround); assert.match(await p.textContent('#bestline'), /Best time 1:/); ok('best time survives a reload');
await p.context().close();
const q = await open(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }); Element.prototype.requestPointerLock = () => Promise.reject(new Error('refused')); });
await q.click('#play'); await q.waitForTimeout(1700); s = await S(q); assert.equal(s.mode, 'play'); await q.mouse.move(100, 100); await q.mouse.down(); await q.mouse.move(250, 110, { steps: 4 }); await q.waitForTimeout(200); assert.ok(Math.abs((await S(q)).yaw) > 0.05); ok('works with storage blocked and pointer lock refused (drag to look)');
assert.deepEqual(errs, []); ok('no errors'); await b.close(); srv.close();
