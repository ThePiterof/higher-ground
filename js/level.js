// The route, as data. Coordinates are (e = east, n = north, y = up); street level is y = 0.
// World space is x = e, y, z = -n. Everything the runner can touch is listed in `solids`.
import { World, makeBox, v3 } from './physics.js';

const solids = [];   // { e0,e1,n0,n1,y0,y1, kind, ... } or { ramp }
const decor = [];    // look only: { kind, e, n, y, ... }
const pads = [];     // painted route marks on the roof: { e0,e1,n0,n1,y }

const box = (kind, e0, e1, n0, n1, y0, y1, o = {}) => { const s = { kind, e0, e1, n0, n1, y0, y1, ...o }; solids.push(s); return s; };

/** A building with a low kerb round its roof. `open` lists kerb gaps: { n: [e0,e1], s:…, e: [n0,n1], w:… } */
function roof(e0, e1, n0, n1, y, { wall = 'brick', top = 'gravel', open = {}, kerb = 0.32, base = 0 } = {}) {
  box('building', e0, e1, n0, n1, base, y, { wall, top });
  const k = 0.3;
  const run = (side, a0, a1, mk) => {
    const cuts = open[side] ? [].concat(Array.isArray(open[side][0]) ? open[side] : [open[side]]) : [];
    let a = a0;
    for (const [c0, c1] of cuts) { if (c0 > a) mk(a, c0); a = c1; }
    if (a < a1) mk(a, a1);
  };
  if (!kerb) return;
  run('n', e0, e1, (a, b) => box('kerb', a, b, n1 - k, n1, y, y + kerb));
  run('s', e0, e1, (a, b) => box('kerb', a, b, n0, n0 + k, y, y + kerb));
  run('e', n0 + k, n1 - k, (a, b) => box('kerb', e1 - k, e1, a, b, y, y + kerb));
  run('w', n0 + k, n1 - k, (a, b) => box('kerb', e0, e0 + k, a, b, y, y + kerb));
}
const pad = (e0, e1, n0, n1, y) => pads.push({ e0, e1, n0, n1, y });
const lowWall = (e0, e1, n0, n1, y, h = 0.95, o) => box('lowwall', e0, e1, n0, n1, y, y + h, o);
const ac = (e, n, y, w = 2.2, d = 1.6, h = 1.25) => box('ac', e - w / 2, e + w / 2, n - d / 2, n + d / 2, y, y + h);
const duct = (e0, e1, n0, n1, y0, y1, o) => box('duct', e0, e1, n0, n1, y0, y1, o);
const shed = (e0, e1, n0, n1, y, h = 2.9, door = 's') => box('shed', e0, e1, n0, n1, y, y + h, { door });
const skylight = (e0, e1, n0, n1, y, h = 0.8) => box('skylight', e0, e1, n0, n1, y, y + h);
const deco = (kind, e, n, y, o = {}) => decor.push({ kind, e, n, y, ...o });
/** Sloped plank deck from (n0 or e0, y0) to (n1/e1, y1). axis 'n' or 'e'. */
function ramp(axis, a0, a1, b0, b1, y0, y1, o = {}) {
  solids.push({ kind: 'ramp', axis, a0, a1, b0, b1, y0, y1, t: 0.16, ...o });
}
function tank(e, n, y, r = 1.7, h = 3.4, legs = 2.6) {
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box('leg', e + x * r * 0.7 - 0.1, e + x * r * 0.7 + 0.1, n + z * r * 0.7 - 0.1, n + z * r * 0.7 + 0.1, y, y + legs);
  box('tank', e - r * 0.86, e + r * 0.86, n - r * 0.86, n + r * 0.86, y + legs, y + legs + h, { r });
}

// 1 ── A: first steps ---------------------------------------------------------
roof(-7, 7, -14, 22, 40, { wall: 'brick', top: 'gravel', open: { n: [-3, 3] } });
shed(-6, -1.5, -13.4, -10, 40);
lowWall(-6.7, 6.7, 6, 6.4, 40);
ac(-4.6, 1.5, 40); ac(4.9, 11, 40, 2, 3); duct(-6.7, 2.2, 14, 14.8, 40, 40.75);
pad(-1.6, 1.6, 4.4, 5.9, 40); pad(-3, 3, 20.8, 22, 40);
deco('antenna', -5.4, 20, 40); deco('vent', 5.6, 3, 40); deco('vent', 5.6, -4, 40); deco('dish', 5.8, -11, 40);
deco('laundry', 3.6, -7.5, 40, { len: 5 });

// 2 ── B: slide ---------------------------------------------------------------
roof(-9, 8, 25.5, 52, 39.3, { wall: 'plaster', top: 'tar', open: { s: [-4, 4], n: [-3.5, 3.5] } });
duct(-8.7, 7.7, 38, 39.4, 40.35, 41.7, { legs: true });
pad(-1.8, 1.8, 34.6, 36.4, 39.3); pad(-3.5, 3.5, 50.8, 52, 39.3);
ac(-6.4, 30, 39.3); ac(5.4, 33.5, 39.3); ac(6, 46, 39.3, 2, 2.6); shed(-8.4, -5, 43, 48, 39.3);
deco('vent', 3.5, 28, 39.3); deco('antenna', 7, 50, 39.3);

// 3 ── C: climb ---------------------------------------------------------------
roof(-7, 8, 56, 72, 42, { wall: 'concrete', top: 'concrete', open: { s: [-4, 4] } });
roof(-7, 4.5, 72, 84, 45.4, { wall: 'concrete', top: 'gravel', open: { s: [-6.7, 4.2], n: [0.5, 4.2] } });
ac(6.4, 59, 42, 2, 2); duct(6.2, 7, 62, 71.8, 42, 42.6);
pad(-2, 2, 69.4, 71, 42); pad(1.6, 4.4, 82.6, 84, 45.4);
deco('vent', -5, 62, 42); deco('dish', -5.6, 82, 45.4); tank(-4.4, 78, 45.4);

// 4 ── wall-run to D ----------------------------------------------------------
box('building', 4.5, 22, 80, 97.5, 0, 55, { wall: 'brick', top: 'gravel', mural: true });
roof(-9, 10, 94, 121, 43.6, { wall: 'brick', top: 'tar', open: { s: [-2, 6], n: [-4, 4] } });
lowWall(-3, 9.7, 103, 103.4, 43.6); skylight(-4, 3.6, 109.5, 110.7, 43.6, 0.9); ac(7.4, 108, 43.6); shed(-8.6, -5, 98, 103, 43.6);
pad(-4, 4, 119.8, 121, 43.6); deco('vent', 6.5, 116, 43.6); deco('antenna', -7.6, 118, 43.6); deco('vent', -7, 112, 43.6);

// 5 ── E: long drop, turn east -------------------------------------------------
roof(-8, 13, 124, 151, 39.4, { wall: 'plaster', top: 'gravel', open: { s: [-6, 6], e: [138, 148] } });
tank(-5, 146, 39.4); ac(-5.6, 131, 39.4); shed(4.6, 9.6, 126, 130.5, 39.4); duct(-7.7, 3, 150, 150.7, 39.4, 40.2);
pad(11.8, 13, 138, 148, 39.4); deco('vent', 1, 147.8, 39.4); deco('laundry', 6, 149.4, 39.4, { len: 5, axis: 'e' });

// 6 ── F: heading east ----------------------------------------------------------
roof(17, 44, 130, 152, 38.8, { wall: 'concrete', top: 'tar', open: { w: [138, 148], e: [[131, 135], [143, 149]] } });
skylight(23, 24.4, 134.5, 151.7, 38.8, 0.95); duct(31, 32.3, 137, 151.7, 39.8, 41, { legs: true }); ac(31.6, 133.4, 38.8, 1.6, 6.4, 1.3);
pad(42.8, 44, 131.5, 134.5, 38.8); pad(42.4, 44, 144.4, 148.6, 38.8);
shed(35, 38.5, 138, 142, 38.8, 2.9, 'w'); deco('antenna', 43, 137, 38.8); deco('vent', 28, 149.6, 38.8); deco('vent', 27.4, 132, 38.8);
// crossing the avenue: steel footbridge (safe) or the billboard (fast)
box('girder', 43.9, 60.2, 132, 134, 37.2, 37.65);
box('billboard', 45, 58.6, 149.2, 149.7, 36.5, 46);

// 7 ── G: turn north -------------------------------------------------------------
roof(60, 92, 126, 152, 40, { wall: 'glass', top: 'concrete', open: { w: [[131, 135], [142, 149]], n: [78, 90] } });
ac(67, 131, 40, 2.4, 3); ac(72, 131, 40, 2.4, 3); lowWall(75, 75.4, 126.3, 151.7, 40, 1.0); shed(62, 66, 136.5, 141, 40, 2.9, 'e');
tank(88, 131, 40, 2); ramp('n', 145, 151.8, 86, 89, 40, 41.75, { look: 'wood' }); pad(79, 85.6, 150.8, 152, 40); pad(86.2, 88.8, 143.6, 144.9, 40); deco('dish', 90, 146, 40); deco('vent', 70, 149.6, 40);

// 8 ── H: unfinished concrete frame ------------------------------------------------
box('slab', 72, 92, 157, 190, 38.05, 38.4);
box('slab', 77.7, 92, 163, 190, 41.65, 42); box('slab', 84.6, 91.6, 157.6, 163, 41.65, 42);      // upper floor + balcony
box('slab', 72, 77.7, 163, 175.5, 41.65, 42); box('slab', 72, 77.7, 187.5, 190, 41.65, 42); box('slab', 72, 73.3, 175.5, 187.5, 41.65, 42);
box('slab', 72, 92, 157, 190, 34.4, 34.75);
for (const e of [73, 79, 85, 91]) for (const n of [158, 163.6, 171, 180, 189]) box('column', e - 0.28, e + 0.28, n - 0.28, n + 0.28, 0, n < 163 ? 38.05 : 41.65);
for (const [e, n] of [[73, 171], [79, 189], [91, 163.6], [91, 189], [73, 189]]) box('column', e - 0.28, e + 0.28, n - 0.28, n + 0.28, 42, 43.6, { stub: true });
box('formwork', 72.2, 78.7, 163, 163.3, 38.4, 41.65);
box('beam', 79.28, 84.72, 167.4, 167.9, 39.45, 40.2, { hazard: true });
box('bricks', 80.4, 83.6, 171.2, 172, 38.4, 39.3);
box('formwork', 84.4, 84.7, 163.9, 189, 38.4, 41.6);
ramp('n', 175.6, 186.8, 74, 77.2, 38.4, 42);
pad(74, 86, 188.8, 190, 42); pad(84.8, 91.4, 157.6, 158.6, 42); pad(74.2, 77, 174, 175.5, 38.4); deco('crane', 100, 172, 0, { h: 74 });
box('bricks', 89.4, 91, 178, 180.4, 42, 43); box('bricks', 80, 81.4, 181, 183, 42, 42.9);

// 9 ── I: hotel roof ------------------------------------------------------------------
roof(70, 97, 195, 222, 41, { wall: 'plaster', top: 'tile', open: { s: [71, 90], n: [[73, 77.4], [90, 96]] } });
lowWall(77, 96.7, 204, 204.4, 41); duct(70.3, 90, 211, 212.2, 42.05, 43.2, { legs: true }); shed(90.6, 95, 198, 202.5, 41, 2.9, 'w');
ac(80, 216.5, 41, 3, 2); ac(85, 216.5, 41, 3, 2); tank(73.4, 200, 41);
pad(73.2, 77, 220.6, 222, 41); pad(91, 95, 220.6, 222, 41); deco('sign', 83.6, 221.6, 41); deco('vent', 94, 208, 41);
// crossing the wide street: crane jib (safe) or two hoardings (fast)
box('jib', 92.4, 93.7, 220.8, 249, 41, 41.7);
box('trolley', 92.3, 93.8, 231, 234, 41.7, 43.5);
box('hoarding', 72.6, 73, 223, 237, 37, 48, { face: 'e' });
box('hoarding', 76.8, 77.2, 234, 247, 37, 48, { face: 'w' });

// 10 ── J: turn west --------------------------------------------------------------------
roof(66, 99, 248, 282, 42, { wall: 'brick', top: 'gravel', open: { s: [[72, 79], [90, 96]], w: [262, 274] } });
skylight(76, 90, 257, 258.2, 42, 0.85); ac(94, 262, 42, 2.4, 3); shed(83, 88, 274, 279, 42, 2.9, 'w'); lowWall(74, 74.4, 260, 281.7, 42);
pad(66, 67.2, 265, 271, 42); deco('antenna', 97, 280, 42); deco('vent', 79, 279, 42); deco('dish', 97, 251, 42);
// glazed skybridge: run along its roof
box('skybridge', 43.8, 66.2, 266, 270, 37.6, 41.2);
ac(58.4, 268, 41.2, 0.9, 3.4, 0.9); duct(49.6, 50.7, 265.8, 270.2, 42.25, 43.1, { legs: true });

// 11 ── K → L: up -----------------------------------------------------------------------
roof(14, 44, 255, 284, 40.4, { wall: 'concrete', top: 'tar', open: { e: [264, 272], w: [[257, 262], [266, 274]] } });
lowWall(34, 34.4, 262, 283.7, 40.4); ac(27, 276, 40.4, 3, 2); shed(26, 30, 256, 260, 40.4, 2.9, 'e'); duct(22, 42, 282, 283, 40.4, 41.3);
pad(14, 15.4, 267, 273, 40.4); pad(14, 15.4, 257.8, 261, 40.4); deco('vent', 38, 258, 40.4); deco('antenna', 17, 281, 40.4);
box('scaffold', 10.02, 13.4, 256, 263, 42.2, 42.4, { base: 0 });
roof(-14, 10, 254, 284, 44.6, { wall: 'brick', top: 'gravel', open: { e: [[256, 263], [266, 274]], w: [264, 274] } });
skylight(-1, 0.2, 258, 280, 44.6, 0.9); ac(5, 277, 44.6); ac(5, 281, 44.6); tank(-9, 279, 44.6, 2); deco('dish', 7, 255.6, 44.6); deco('vent', -7, 257, 44.6);
pad(-14, -12.8, 265, 273, 44.6);

// 12 ── Q: factory with sloped roofs -------------------------------------------------------
roof(-64, -18, 252, 284, 40.4, { wall: 'brick', top: 'metal', open: { e: [262, 276], w: [264, 272] } });
for (const e of [-30, -41, -52]) {              // run up a slope heading west, hop off the glazed face
  ramp('e', e, e - 7.5, 258, 279, 40.4, 42.7, { solid: true, look: 'metal' });
  box('sawface', e - 7.7, e - 7.5, 258, 279, 40.4, 42.7);
}
ac(-22.6, 280, 40.4); ac(-61.4, 256, 40.4); duct(-63.7, -20, 282.6, 283.6, 40.4, 41.4); deco('vent', -24, 256, 40.4);
deco('stack', -34, 255, 40.4); deco('stack', -47, 255, 40.4); pad(-64, -62.8, 265, 271, 40.4);

// 13 ── R: turn north ---------------------------------------------------------------------
roof(-92, -68, 252, 288, 39.6, { wall: 'plaster', top: 'gravel', open: { e: [262, 274], n: [-84, -76] } });
ac(-73.5, 281, 39.6, 3, 2); lowWall(-91.7, -72, 277, 277.4, 39.6, 1.0); shed(-91, -86, 268, 273, 39.6, 2.9, 'e'); tank(-88.6, 257, 39.6);
skylight(-82, -74, 256, 258, 39.6); pad(-84, -76, 286.8, 288, 39.6); deco('laundry', -88, 283, 39.6, { len: 5 }); deco('vent', -71, 260, 39.6);

// 14 ── S: higher block, pipes -------------------------------------------------------------
roof(-90, -66, 292.2, 326, 42, { wall: 'glass', top: 'concrete', open: { s: [-86, -74], n: [[-88, -84], [-82, -74]] } });
duct(-89.7, -66.3, 303, 304.4, 43.05, 44.3, { legs: true }); lowWall(-86, -66.3, 313, 313.4, 42, 1.0); ac(-86.5, 298, 42); ac(-69, 308.6, 42, 2.4, 3);
pad(-82, -74, 324.8, 326, 42); deco('dish', -68, 324, 42); deco('antenna', -88, 322, 42); deco('vent', -88, 309, 42);
box('hoarding', -73.6, -73.2, 323, 339, 37, 49, { face: 'w' });

// 15 ── T: across the light well --------------------------------------------------------------
roof(-92, -64, 335.5, 366, 41, { wall: 'concrete', top: 'tar', open: { s: [[-88, -84], [-82, -74]], n: [-84, -74] } });
box('girder', -87, -85, 325.9, 335.6, 38.9, 39.35);
skylight(-84, -70, 343, 344.2, 41, 0.9); duct(-91.7, -72, 352, 353.3, 42.05, 43.2, { legs: true }); shed(-90.6, -86, 339, 344, 41, 2.9, 'e'); ac(-68, 349, 41, 2.4, 3);
pad(-84, -74, 364.6, 366, 41); deco('vent', -70, 360, 41); deco('antenna', -90, 362, 41);

// 16 ── U: descending ----------------------------------------------------------------------------
roof(-90, -66, 370, 396, 37.2, { wall: 'brick', top: 'gravel', open: { s: [-86, -72], n: [-84, -73] } });
lowWall(-89.7, -72, 380, 380.4, 37.2); ac(-69, 376, 37.2); tank(-87, 390, 37.2); deco('dish', -68, 393, 37.2);
ramp('n', 389.5, 396, -80.5, -76.5, 37.2, 38.3, { look: 'wood' });
pad(-80.4, -76.6, 387.6, 389.4, 37.2);

// 17 ── finish: helipad across the last street -----------------------------------------------------
roof(-96, -61, 405, 440, 33.6, { wall: 'glass', top: 'concrete', open: { s: [-88, -69] } });
deco('helipad', -78.5, 425, 33.6, { r: 9 }); shed(-94, -89, 432, 438, 33.6, 3.2, 's'); ac(-64, 434, 33.6, 2.4, 3); ac(-64, 429, 33.6, 2.4, 3);

// ── checkpoints: { e, n, y, yaw in degrees (0 north, -90 east, 90 west), r } --------------------------
const checkpoints = [
  { e: 0, n: -8, y: 40, yaw: 0, name: 'Start' },
  { e: 0, n: 59.5, y: 42, yaw: 0, name: 'The climb' },
  { e: 2.4, n: 97, y: 43.6, yaw: 8, name: 'Long drop' },
  { e: 20, n: 143, y: 38.8, yaw: -90, name: 'Avenue' },
  { e: 80, n: 142, y: 40, yaw: 0, name: 'Site' },
  { e: 82, n: 198, y: 41, yaw: 0, name: 'Hotel' },
  { e: 84, n: 254, y: 42, yaw: 40, name: 'Skybridge' },
  { e: 39, n: 268, y: 40.4, yaw: 90, name: 'Up' },
  { e: -22, n: 269, y: 40.4, yaw: 90, name: 'Factory' },
  { e: -79, n: 281, y: 39.6, yaw: 0, name: 'Blocks' },
  { e: -78, n: 338.5, y: 41, yaw: 0, name: 'Descent' },
  { e: -78, n: 374, y: 37.2, yaw: 0, name: 'Last leap' },
];
const finish = { e: -78.5, n: 425, y: 33.6, r: 9, name: 'Finish' };

// ── teaching text, shown while inside the area -------------------------------------------------------
const hints = [
  { e0: -7, e1: 7, n0: -14, n1: 0, keys: ['W'], text: 'Hold to run. Speed builds the longer you keep moving.' },
  { e0: -7, e1: 7, n0: 0, n1: 6.2, keys: ['Space'], text: 'Vault the wall as you reach it.' },
  { e0: -7, e1: 7, n0: 14.8, n1: 23, keys: ['Space'], text: 'Jump at the red edge.' },
  { e0: -9, e1: 8, n0: 25, n1: 38.5, keys: ['Shift'], text: 'Slide under the duct.' },
  { e0: -9, e1: 8, n0: 43, n1: 57, keys: ['Space', 'W'], text: 'Jump, and keep holding W to catch the ledge and climb.' },
  { e0: -7, e1: 8, n0: 60, n1: 72, keys: ['Space', 'W'], text: 'Jump into the wall to run up it.' },
  { e0: -7, e1: 4.6, n0: 74, n1: 86, keys: ['Space', 'W'], text: 'Jump close beside the wall on your right and hold W to run along it.' },
  { e0: -9, e1: 10, n0: 111, n1: 125, keys: ['Shift'], text: 'Long drop. Tap just before you land to roll.' },
  { e0: 36, e1: 45, n0: 142, n1: 152, keys: ['Space'], text: 'Shortcut: wall-run the billboard, then jump off it. The bridge on your right is safer.' },
];

// ── how the test runner gets round: [e, n, action]. J jump, S slide, W jump off a wall ----------------
const A = [[0, 4.6, 'J'], [3.6, 12], [2.9, 16], [0, 21.7, 'J'], [0, 27], [0, 36, 'S'], [0, 51.7, 'J'], [0, 60], [0, 70.8, 'J'], [1, 74], [3.6, 79], [3.75, 83.6, 'J'], [3.75, 95], [2, 101.6, 'J'], [0, 108, 'J'], [0, 120.8], [0, 128], [6, 138], [12.6, 143, 'J'], [18, 143], [21.6, 143, 'J'], [28.6, 143, 'S'], [33.6, 143]];
const SAFE = {
  avenue: [[34.4, 134.6], [40, 133], [58.6, 133, 'J'], [63, 133.6], [69.6, 135.4], [73.6, 137, 'J'], [77, 139]],
  site: [[82, 151.7, 'J'], [82, 159], [82, 165.3, 'S'], [82, 169.4, 'J'], [80.4, 174], [75.7, 177.4], [75.6, 187.6], [76.4, 189.7, 'J'], [79, 197]],
  street: [[82, 202.4, 'J'], [87, 208.4, 'S'], [93.05, 213.5], [93.05, 218.6, 'J'], [93.05, 224], [93.05, 229.4, 'J'], [93.05, 246, 'J'], [92.6, 251], [86, 255.4, 'J'], [83, 261]],
  up: [[16.4, 259.5], [14.6, 259.5, 'J'], [10.8, 259.5, 'J'], [6, 262], [1.8, 266, 'J']],
  well: [[-83.4, 316], [-86, 322], [-86, 334.2, 'J'], [-86, 337], [-82, 341.6, 'J'], [-79.4, 346]],
};
const FAST = {
  avenue: [[39, 147.6], [43.7, 148.4, 'J'], [53.4, 148.6, 'W'], [62, 147.4], [73.7, 146.4, 'J'], [78, 147]],
  site: [[86.4, 142], [87.4, 145], [87.5, 151.5, 'J'], [87.5, 161], [87, 166], [84, 189.7, 'J'], [82.4, 197]],
  street: [[80, 202.4, 'J'], [78, 209, 'S'], [75, 216], [73.7, 221.7, 'J'], [73.7, 232.5, 'W'], [76.1, 238], [76.1, 246, 'W'], [77.5, 250], [79, 255.4, 'J'], [79, 261]],
  up: [[20, 270], [14.4, 270, 'J'], [8, 270], [1.8, 270, 'J']],
  well: [[-76, 318], [-74.4, 325.7, 'J'], [-74.4, 337], [-77, 341.2, 'J'], [-78, 346]],
};
const JK = [[76, 267], [75.9, 267.8, 'J'], [70, 268], [60.2, 268, 'J'], [53.4, 268, 'S'], [44, 268], [36.2, 268, 'J'], [30, 268]];
const LQ = [[-13.7, 269, 'J'], [-20, 269], [-29, 269], [-37.4, 268, 'J'], [-41, 268], [-48.4, 268, 'J'], [-52, 268], [-59.4, 268, 'J'], [-63.7, 268, 'J'], [-70, 268], [-77, 271], [-79, 275.2, 'J'], [-79, 281], [-79, 287.7, 'J'], [-79, 294], [-79, 300.6, 'S'], [-79, 306], [-79, 311, 'J']];
const TU = [[-78.5, 349.4, 'S'], [-78.5, 355], [-78.5, 365.7, 'J'], [-78.5, 372], [-78.5, 378.4, 'J'], [-78.5, 388], [-78.5, 395.7, 'J'], [-78.5, 407], [-78.5, 425]];
export function botPath(choice = {}) {
  const pick = k => (choice[k] || choice.all) ? FAST[k] : SAFE[k];
  return [...A, ...pick('avenue'), ...pick('site'), ...pick('street'), ...JK, ...pick('up'), ...LQ, ...pick('well'), ...TU];
}
export const SHORTCUTS = Object.keys(FAST);

export const level = { solids, decor, pads, checkpoints, finish, hints };

/** Ramp geometry shared by collision and drawing: centre, half size, axes. */
export function rampFrame(s) {
  const run = s.a1 - s.a0, rise = s.y1 - s.y0, len = Math.hypot(run, rise);
  const f = s.axis === 'n' ? v3(0, rise / len, -run / len) : v3(run / len, rise / len, 0);          // along
  const side = s.axis === 'n' ? v3(1, 0, 0) : v3(0, 0, 1);
  let up = v3(f.y * side.z - f.z * side.y, f.z * side.x - f.x * side.z, f.x * side.y - f.y * side.x);
  if (up.y < 0) up = v3(-up.x, -up.y, -up.z);
  const mid = s.axis === 'n' ? v3((s.b0 + s.b1) / 2, (s.y0 + s.y1) / 2, -(s.a0 + s.a1) / 2) : v3((s.a0 + s.a1) / 2, (s.y0 + s.y1) / 2, -(s.b0 + s.b1) / 2);
  const c = v3(mid.x - up.x * s.t / 2, mid.y - up.y * s.t / 2, mid.z - up.z * s.t / 2);
  return { c, h: v3((s.b1 - s.b0) / 2, s.t / 2, len / 2), axes: [side, up, f] };
}

const SURFACE = { duct: 'metal', ac: 'metal', girder: 'metal', jib: 'metal', billboard: 'metal', hoarding: 'wood', ramp: 'wood', formwork: 'wood', scaffold: 'wood', skylight: 'metal', skybridge: 'metal', tank: 'wood', sawface: 'metal' };

const CLUTTER = { vent: [0.3, 1.05], antenna: [0.07, 4], dish: [0.25, 1.3], stack: [0.8, 9] };   // half width, height

export function buildWorld(extra = []) {
  const w = new World();
  for (const s of [...solids, ...extra]) {
    if (s.kind === 'ramp') {
      const f = rampFrame(s);
      w.add(makeBox(f.c, f.h, f.axes, s.look || 'wood')).src = s;
      continue;
    }
    const tag = s.kind === 'building' ? (s.top === 'gravel' ? 'gravel' : s.top === 'metal' ? 'metal' : 'concrete') : SURFACE[s.kind] || 'concrete';
    w.add(makeBox(v3((s.e0 + s.e1) / 2, (s.y0 + s.y1) / 2, -(s.n0 + s.n1) / 2), v3((s.e1 - s.e0) / 2, (s.y1 - s.y0) / 2, (s.n1 - s.n0) / 2), null, tag)).src = s;
  }
  for (const d of decor) {
    const c = CLUTTER[d.kind]; if (!c) continue;
    w.add(makeBox(v3(d.e, d.y + c[1] / 2, -d.n), v3(c[0], c[1] / 2, c[0]), null, 'metal')).src = { kind: d.kind };
  }
  return w;
}
