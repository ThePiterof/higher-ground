// Screenshots along the route. usage: node test/shots.mjs outDir [t1,t2,...] [choiceJSON] [width]
import { createRequire } from 'node:module'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const [,, out, times = '', choice = '{}', W = '1280'] = process.argv, root = path.resolve(import.meta.dirname, '..');
const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': type[path.extname(f)] || 'text/plain' }); r.end(d); }); }).listen(0);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: +W, height: Math.round(W * 9 / 16) } });
p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|fonts.googleapis|ERR_/.test(m.text())) console.log('console', m.type(), m.text().slice(0, 1500)); }); p.on('pageerror', e => console.log('PAGEERROR', e.message, e.stack?.split('\n')[1]));
fs.mkdirSync(out, { recursive: true }); const t0 = Date.now(); await p.goto(`http://localhost:${srv.address().port}/`); await p.waitForFunction(() => window.higherGround, null, { timeout: 180000 }); console.log('ready', Date.now() - t0, 'ms');
await p.evaluate(() => { window.requestAnimationFrame = () => 0; }); await p.waitForTimeout(300); await p.screenshot({ path: `${out}/menu.png`, timeout: 120000 });
if (times) {
  await p.evaluate(c => { const h = window.higherGround; h.opt.gfx = 'x'; h.setPreset('medium'); h.mode = 'play'; h.autopilot(JSON.parse(c)); window.T = 0; const post = h.renderer.render.bind(h.renderer); window.real = post; }, choice);
  for (const t of times.split(',').map(Number)) {
    const s = await p.evaluate(t => { const h = window.higherGround, r = h.renderer; r.render = () => {}; while (T < t - 0.02) { h.step(1 / 60); T += 1 / 60; } r.render = window.real; h.step(1 / 60); T += 1 / 60; const q = h.game.player; return `${T.toFixed(2)} ${q.state} e${q.pos.x.toFixed(1)} n${(-q.pos.z).toFixed(1)} calls ${r.info.render.calls} tris ${r.info.render.triangles}`; }, t); console.log(s);
    await p.screenshot({ path: `${out}/t${String(t).padStart(5, '0')}.png`, timeout: 120000 });
  }
}
await b.close(); srv.close();
