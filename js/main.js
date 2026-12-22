import * as THREE from 'three';
import { level, buildWorld, botPath } from './level.js';
import { nearCity } from './citymap.js';
import { Game, clockText, readSave } from './game.js';
import { createSky } from './sky.js';
import { buildVisuals } from './world.js';
import { Body } from './body.js';
import { View } from './view.js';
import { Post } from './post.js';
import { Audio } from './audio.js';
import { Bot } from './bot.js';

const $ = id => document.getElementById(id), DT = 1 / 120;
const show = (id, on) => { $(id).hidden = !on; };
let store = null; try { store = window.localStorage; } catch { /* storage blocked: play without saving */ }

// ---- settings ------------------------------------------------------------------------------------
const opt = { sens: 1, fov: 74, vol: 0.8, gfx: 'auto', calm: matchMedia('(prefers-reduced-motion: reduce)').matches, invert: false };
try { const s = JSON.parse(store.getItem('rooftop-settings')) || {}; for (const k in opt) if (typeof s[k] === typeof opt[k]) opt[k] = s[k]; } catch { /* defaults */ }

// ---- engine --------------------------------------------------------------------------------------
const canvas = $('view');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false }); }
catch { $('load').querySelector('span').textContent = 'This browser has 3D graphics (WebGL) turned off, so the game cannot start.'; throw new Error('no webgl'); }
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.autoClear = true; renderer.info.autoReset = false;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(74, 1, 0.06, 1500);
const sky = createSky(scene, renderer), post = new Post(renderer, scene, camera), view = new View(), audio = new Audio();

const PRESET = { low: { px: 0.8, samples: 0, ao: false, shafts: false, half: 48, map: 1536 }, medium: { px: 1, samples: 4, ao: true, shafts: true, half: 62, map: 2048 }, high: { px: 1.5, samples: 4, ao: true, shafts: true, half: 80, map: 4096 } };
let preset = 'medium', scale = 1, tried = false;
function applySize() {
  const w = innerWidth || 2, h = innerHeight || 2, P = PRESET[preset], dpr = Math.min(P.px, devicePixelRatio || 1) * (preset === 'low' ? Math.max(0.8, Math.min(1, P.px)) : 1);
  renderer.setPixelRatio(dpr * scale); renderer.setSize(w, h, false); post.setSize(w * dpr * scale, h * dpr * scale, 1); camera.aspect = w / h; camera.updateProjectionMatrix();
}
function setPreset(k) { preset = k; const P = PRESET[k]; post.samples = P.samples; post.ao = P.ao; post.shafts = P.shafts; sky.quality(P.half, P.map); applySize(); }
addEventListener('resize', applySize);

// Automatic quality: lower the resolution when frames run long, step up once if there is room.
let slow = 0, quick = 0;
function autoQuality(ms) {
  if (opt.gfx !== 'auto' || document.hidden || ms > 250) return;
  slow = ms > 21 ? slow + 1 : Math.max(0, slow - 0.5); quick = ms < 17.6 ? quick + 1 : Math.max(0, quick - 3);
  if (slow > 40) { slow = quick = 0; if (preset === 'high') { setPreset('medium'); tried = true; } else if (scale > 0.62) { scale = Math.max(0.6, scale - 0.12); applySize(); } else if (preset === 'medium') { scale = 0.85; setPreset('low'); } }
  if (quick > 260) { quick = 0; if (scale < 1) { scale = Math.min(1, scale + 0.1); applySize(); } else if (preset === 'medium' && !tried && mode === 'menu') { tried = true; setPreset('high'); } }
}

// ---- game state ----------------------------------------------------------------------------------
const game = new Game(level, buildWorld(nearCity), store);
let body = null, visuals = null, mode = 'load', acc = 0, last = performance.now(), clock = 0, bot = null, noteT = 0, splitT = 0, fade = 0;
const prev = new THREE.Vector3(), pos = new THREE.Vector3(), p3 = new THREE.Vector3();

// ---- input ---------------------------------------------------------------------------------------
const held = new Set(), once = { jump: false, crouch: false };
const MAP = { KeyW: 'fwd', ArrowUp: 'fwd', KeyS: 'back', ArrowDown: 'back', KeyA: 'left', KeyD: 'right', Space: 'jump', ShiftLeft: 'crouch', ShiftRight: 'crouch', KeyC: 'crouch', ArrowLeft: 'lookl', ArrowRight: 'lookr' };
addEventListener('keydown', e => {
  if (mode !== 'play') { if (e.code === 'Escape' && !$('settings').hidden) closeSettings(); return; }
  if (e.code === 'Escape' || e.code === 'KeyP') { pause(); return; }
  const k = MAP[e.code]; if (k) { e.preventDefault(); if (!e.repeat) { held.add(k); if (k in once) once[k] = true; } }
  if (e.code === 'KeyR' && !e.repeat) game.dying || game.respawn();
});
addEventListener('keyup', e => { const k = MAP[e.code]; if (k) held.delete(k); });
const release = () => { held.clear(); once.jump = once.crouch = false; drag = false; };
let drag = false, locked = false, everLocked = false;
function look(dx, dy) { const k = 0.0021 * opt.sens, p = game.player; p.yaw -= dx * k; p.pitch = Math.max(-1.45, Math.min(1.45, p.pitch - dy * k * (opt.invert ? -1 : 1))); }
addEventListener('mousemove', e => { if (mode === 'play' && (locked || drag) && Math.abs(e.movementX) < 400) look(e.movementX, e.movementY); });
canvas.addEventListener('mousedown', () => { if (mode === 'play' && !locked) { drag = true; lock(); } });
addEventListener('mouseup', () => { drag = false; });
async function lock() { try { await canvas.requestPointerLock(); } catch { /* refused: hold the mouse button and drag, or use the arrow keys */ } }
document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === canvas; if (locked) everLocked = true; else if (mode === 'play') pause(); });
addEventListener('blur', () => { if (mode === 'play' && !bot) pause(); }); document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'play') pause(); });

// ---- screens -------------------------------------------------------------------------------------
function screen(name) { for (const s of ['home', 'done', 'settings']) show(s, s === name); show('menu', !!name); show('hud', !name); $('menu').scrollTop = 0; }
function bestLine() { const b = game.save.best; $('bestline').textContent = b ? `Best time ${clockText(b)}` : 'No best time yet'; }
function play() {
  audio.start(); audio.mute(false); release(); mode = 'play'; screen(null); canvas.focus?.(); document.activeElement?.blur?.(); last = performance.now(); acc = 0; lock();
  setTimeout(() => { if (mode === 'play' && !locked) { if (everLocked) lock(); else note('Drag to look around', 3); } }, 1350);
}
function pause() { if (mode !== 'play') return; mode = 'pause'; release(); audio.mute(true); if (document.pointerLockElement) document.exitPointerLock(); $('play').textContent = 'Keep running'; show('again', true); bestLine(); screen('home'); $('play').focus({ preventScroll: true }); }
function freshRun() { game.restart(); view.reset(); body.reset(); prev.set(game.player.pos.x, game.player.pos.y, game.player.pos.z); note(''); $('split').className = ''; }
function finish(e) {
  mode = 'done'; release(); if (document.pointerLockElement) document.exitPointerLock();
  $('donehead').textContent = e.best ? (e.delta === null ? 'First finish' : 'New best time') : 'Finished'; $('donetime').textContent = clockText(e.time);
  const falls = game.falls ? `${game.falls} ${game.falls === 1 ? 'fall' : 'falls'}` : 'No falls';
  $('doneline').textContent = e.delta === null ? `${falls}. That is the time to beat.` : `${falls}. ${clockText(Math.abs(e.delta))} ${e.delta < 0 ? 'faster than' : 'behind'} your best.`;
  const t = [0, ...game.splits.slice(1), e.time], legs = t.slice(1).map((v, i) => v - t[i]), top = Math.max(...legs), box = $('splits'); box.textContent = '';
  legs.forEach((v, i) => { const d = document.createElement('div'), a = document.createElement('span'), b = document.createElement('i'), c = document.createElement('b'), n = document.createElement('span'); a.textContent = level.checkpoints[i].name; c.style.width = v / top * 100 + '%'; n.textContent = v.toFixed(1) + ' s'; b.append(c); d.append(a, b, n); box.append(d); });
  setTimeout(() => { if (mode === 'done') { screen('done'); $('rerun').focus({ preventScroll: true }); } }, 1400);
}
$('play').onclick = play; $('again').onclick = () => { freshRun(); play(); }; $('rerun').onclick = () => { freshRun(); play(); };
$('tohome').onclick = () => { freshRun(); mode = 'menu'; $('play').textContent = 'Run'; show('again', false); bestLine(); screen('home'); };
$('openset').onclick = () => { screen('settings'); $('sens').focus({ preventScroll: true }); }; $('closeset').onclick = closeSettings;
function closeSettings() { screen('home'); $('openset').focus({ preventScroll: true }); }
const fmt = { sens: v => (+v).toFixed(2), fov: v => v + '°', vol: v => Math.round(v * 100) + '%' };
function applyOptions() { view.fovBase = opt.fov; view.calm = opt.calm; audio.setVolume(opt.vol); if (mode === 'pause') audio.mute(true); if (opt.gfx !== 'auto') { scale = 1; if (preset !== opt.gfx) setPreset(opt.gfx); } }
for (const k in opt) { const el = $(k), c = el.type === 'checkbox', out = el.parentElement.querySelector('output'); if (c) el.checked = opt[k]; else el.value = opt[k]; const paint = () => { if (out) out.textContent = fmt[k](el.value); }; paint(); el.addEventListener('input', () => { opt[k] = c ? el.checked : el.type === 'range' ? +el.value : el.value; if (k === 'gfx') { tried = false; slow = quick = 0; } paint(); applyOptions(); try { store.setItem('rooftop-settings', JSON.stringify(opt)); } catch { /* not saved */ } }); }

// ---- heads-up display ----------------------------------------------------------------------------
function note(text, secs = 1.6) { const n = $('note'); if (text) n.textContent = text; n.className = text ? 'on' : ''; noteT = secs; }
let hintNow = null;
function hud(dt) {
  $('time').textContent = clockText(game.clock); $('pace').firstElementChild.style.transform = `scaleX(${Math.min(1, game.player.speed / 8.8).toFixed(3)})`;
  if (noteT > 0 && (noteT -= dt) <= 0) note(''); if (splitT > 0 && (splitT -= dt) <= 0) $('split').className = '';
  const p = game.player.pos, h = level.hints.find(h => p.x > h.e0 && p.x < h.e1 && -p.z > h.n0 && -p.z < h.n1 && p.y > 30) || null;
  if (h !== hintNow) { hintNow = h; const el = $('hint'); el.className = h ? 'on' : ''; if (h) { el.textContent = ''; for (const k of h.keys) { const b = document.createElement('kbd'); b.textContent = k; el.append(b); } el.append(h.text); } }
  const t = game.target, m = $('marker'); p3.set(t.e, t.y + 2.6, -t.n); const d = Math.hypot(t.e - p.x, -t.n - p.z); p3.applyMatrix4(camera.matrixWorldInverse); const behind = p3.z > -0.1; p3.applyMatrix4(camera.projectionMatrix);
  let x = p3.x, y = p3.y; if (behind) { x = p3.x > 0 ? -1 : 1; y = -0.2; } x = Math.max(-0.92, Math.min(0.92, x)); y = Math.max(-0.75, Math.min(0.8, y));
  m.style.transform = `translate(${((x + 1) / 2 * innerWidth).toFixed(1)}px, ${((1 - y) / 2 * innerHeight).toFixed(1)}px) translate(-50%, -100%)`; m.lastElementChild.textContent = `${Math.round(d)} m`; m.style.opacity = d < 9 ? 0 : 0.92;
}
function onEvent(e) {
  view.event(e); audio.event(e);
  if (e.type === 'checkpoint') { note(e.name); const s = $('split'); if (e.delta !== null) { s.textContent = `${e.delta < 0 ? '−' : '+'}${Math.abs(e.delta).toFixed(2)}`; s.className = 'on ' + (e.delta < 0 ? 'ahead' : 'behind'); splitT = 3; } }
  if (e.type === 'respawn') { fade = 1; view.reset(); body.reset(); const q = game.player.pos; prev.set(q.x, q.y, q.z); }
  if (e.type === 'finish') finish(e);
}

// ---- main loop -----------------------------------------------------------------------------------
function simulate(dt) {
  acc = Math.min(acc + dt, 0.1);
  while (acc >= DT) {
    acc -= DT; const p = game.player; prev.set(p.pos.x, p.pos.y, p.pos.z);
    let inp; if (bot) inp = bot.input(p, DT); else if (mode === 'play') { const turn = (held.has('lookl') ? 1 : 0) - (held.has('lookr') ? 1 : 0); if (turn) p.yaw += turn * 2.4 * DT; inp = { fwd: held.has('fwd'), back: held.has('back'), left: held.has('left'), right: held.has('right'), crouch: held.has('crouch'), jumpPressed: once.jump, crouchPressed: once.crouch }; } else inp = {};
    once.jump = once.crouch = false; game.step(DT, inp);
    for (const e of game.events) onEvent(e); game.events.length = 0;
  }
  const p = game.player.pos, a = acc / DT; pos.set(prev.x + (p.x - prev.x) * a, prev.y + (p.y - prev.y) * a, prev.z + (p.z - prev.z) * a); if (pos.distanceTo(prev) > 2) pos.set(p.x, p.y, p.z);
}
function menuCamera(t) {                                               // slow drift beside the start roof, sun over the city
  const a = Math.sin(t * 0.05) * 0.16; camera.position.set(9.5 + Math.sin(t * 0.07) * 1.2, 44.6 + Math.sin(t * 0.09) * 0.3, 15.5); camera.rotation.set(-0.09, 0.62 + a, 0, 'YXZ'); if (camera.fov !== 58) { camera.fov = 58; camera.updateProjectionMatrix(); }
}
const dir = new THREE.Vector3();
function frame(now) {
  requestAnimationFrame(frame); const ms = now - last; last = now; if (ms <= 0) return; step(Math.min(ms / 1000, 0.1)); autoQuality(ms);
}
function step(dt) {
  clock += dt; const live = mode === 'play' || mode === 'done';
  if (live) { simulate(dt); view.update(camera, game.player, pos, dt); if (mode === 'play') hud(dt); }
  else if (mode === 'menu') menuCamera(clock);
  const inRun = mode !== 'menu'; body.update(game.player, inRun ? pos : pos.set(game.player.pos.x, game.player.pos.y, game.player.pos.z), camera, live ? dt : 0.016, inRun);
  visuals.update(clock, mode === 'pause' ? 0 : dt, inRun ? pos : dir.set(1e4, 0, 0)); audio.update(game.player, dt, live);
  camera.getWorldDirection(dir); dir.y = 0; dir.normalize(); sky.update(clock, camera.position, dir);
  const p = game.player, down = Math.max(0, (p.lastGroundY - p.pos.y - 7) / 6); fade = Math.max(0, fade - dt * 2.2);
  post.fade = !inRun ? 0 : Math.min(1, Math.max(fade, p.state === 'air' ? down * 0.75 : 0, game.dying > 0 ? 1 - Math.max(0, game.dying - 0.35) * 1.4 : 0)); post.drain = p.dead ? 0.8 : p.stumble > 0 && inRun ? Math.min(0.35, p.stumble * 0.3) : 0;
  post.blur = opt.calm || !inRun ? 0 : Math.max(0, (Math.hypot(p.speed, p.vel.y) - 6.5) * 0.0085);
  renderer.info.reset(); post.render(clock);
}

// ---- start ---------------------------------------------------------------------------------------
const bar = $('load').querySelector('b'), say = $('load').querySelector('span');
const tick = async (k, text) => { bar.style.transform = `scaleX(${k})`; say.textContent = text; await new Promise(r => setTimeout(r)); };
if (matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches) show('touch', true);
bestLine();
visuals = await buildVisuals(scene, tick); body = new Body(scene, visuals.mats, visuals.surf);
applyOptions(); if (opt.gfx === 'auto') setPreset('medium'); else setPreset(opt.gfx);
menuCamera(0); renderer.compile(scene, camera); mode = 'menu'; step(0.016);
show('load', false); show('go', true); $('play').focus({ preventScroll: true }); last = performance.now(); requestAnimationFrame(frame);

// For automated checks: step the game by hand with the route follower.
window.higherGround = { game, camera, view, renderer, opt, setPreset, step, readSave, autopilot(choice) { bot = choice === null ? null : new Bot(botPath(choice)); }, get mode() { return mode; }, set mode(m) { mode = m; screen(m === 'play' ? null : 'home'); } };
