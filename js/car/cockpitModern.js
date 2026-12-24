// Dash, console, door cards and steering wheel of the Valkor: a modern sport coupe. Low black top, a carbon band across, orange
// leather below, and one long curved glass display that stands on the dash from the driver to the middle.
// Built from the cabin measurements. Body space; `B` holds one bucket per material (cockpit.js), `cloth` is the orange leather.
import * as THREE from 'three';
import { Bucket, roundBox } from './shell.js';
import { loftRings, proSweep } from './solids.js';
import { doorSkin, footWalls, keyCap, line, nitroButtons, ownParts, pedals, ribbed, screenShroud, seamLine, smooth, speaker, withStick } from './cockpitParts.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const FONT = 'system-ui, sans-serif';
const WEAVE = 20; // uv units per metre on carbon: threads of 3 mm

/**
 * The display in the space of the gauge group (cockpit.js): x of its left and right end, half its height, where it begins to bend toward
 * the driver and how much, m; its place from the top and the rear edge of the dash, and how far it leans back (rad).
 */
export const SCREEN = { left: 0.17, right: -0.505, half: 0.066, bend: [-0.1, 0.17], corner: 0.009, at: [-0.038, 0.02], lean: 0.1 };
/** Dials on it, in layout units of createDials: middle, radius; the gear and the row of shift lights between them. */
export const SCREEN_LAYOUT = { dials: [{ x: 398, y: 172, r: 80 }, { x: 114, y: 172, r: 80 }], gear: { x: 256, y: 144, h: 60 }, lights: { x: 256, y: 99, step: 10.5 }, x0: -66.4, y0: 2.8, w: 1280, h: 250.4 };

const bendAt = (x) => -SCREEN.bend[1] * Math.max(0, SCREEN.bend[0] - x) ** 2;
/** Half the height of the glass at x: the corners are round. */
const tallAt = (x, grow = 0) => { const r = SCREEN.corner + grow, d = Math.min(SCREEN.left + grow - x, x - SCREEN.right + grow); return SCREEN.half + grow - (d < r ? r - Math.sqrt(Math.max(0, r * r - (r - d) ** 2)) : 0); };
/** Columns along the display, close together at its round ends. */
const COLUMNS = (() => { const e = [0, 0.0004, 0.0016, 0.0035, 0.006, 0.009], { left: a, right: b } = SCREEN; return [...e.map((d) => a - d), ...Array.from({ length: 39 }, (_, k) => a + (b - a) * (k + 1) / 40), ...e.map((d) => b + d).reverse()]; })();

/** The front of the display, one piece of glass; uv 0..1 over all of it. `off`: m toward the driver. */
export function screenFace(off = 0) {
  const P = [], N = [], T = [], I = [], { left, right, half } = SCREEN;
  COLUMNS.forEach((x, i) => {
    const h = tallAt(x), slope = 2 * SCREEN.bend[1] * Math.max(0, SCREEN.bend[0] - x), l = Math.hypot(1, slope);
    for (const y of [h, -h]) { P.push(x, y, bendAt(x) - off); N.push(slope / l, 0, -1 / l); T.push((left - x) / (left - right), 0.5 + y / half / 2); }
    if (i) { const a = i * 2 - 2; I.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  });
  const g = new THREE.BufferGeometry();
  for (const [name, data, n] of [['position', P, 3], ['normal', N, 3], ['uv', T, 2]]) g.setAttribute(name, new THREE.Float32BufferAttribute(data, n));
  // Seen from -z: the first triangle must turn its front there.
  const [ax, ay, , bx, by] = P, cx = P[9], cy = P[10];
  if ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax) > 0) for (let t = 0; t < I.length; t += 3) [I[t + 1], I[t + 2]] = [I[t + 2], I[t + 1]];
  g.setIndex(I);
  return g;
}

/**
 * Everything on the display that stands still, drawn once: two dials left, a map and the drift page right. `g` counts in layout units.
 * @param {object} o { accent, top, redline, A0, SWEEP } as in createDials
 */
export function drawScreen(g, { accent, top, redline, A0, SWEEP }) {
  const { x0, y0, w, h, dials: [tach, speedo], gear } = SCREEN_LAYOUT, x1 = x0 + w, y1 = y0 + h;
  const text = (s, x, y, size, color, weight = 600, align = 'center') => { g.fillStyle = color; g.textAlign = align; g.textBaseline = 'middle'; g.font = `${weight} ${size}px ${FONT}`; g.fillText(s, x, y); };
  const path = (pts, close = true) => { g.beginPath(); pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); if (close) g.closePath(); };
  g.fillStyle = '#030406'; g.fillRect(x0, y0, w, h);
  // --- driver's side: a cool glow behind the dials ---
  for (const d of [tach, speedo]) {
    const hot = d === tach, glow = g.createRadialGradient(d.x, d.y, d.r * 0.1, d.x, d.y, d.r * 1.02);
    glow.addColorStop(0, '#05070a'); glow.addColorStop(0.7, '#0a1119'); glow.addColorStop(0.97, hot ? '#2a1409' : '#122233'); glow.addColorStop(1, '#030406');
    g.fillStyle = glow; g.beginPath(); g.arc(d.x, d.y, d.r * 1.02, A0 - 0.12, A0 + SWEEP + 0.12); g.closePath(); g.fill();
    const arc = (r, thick, color, a = 0, b = 1) => { g.strokeStyle = color; g.lineWidth = d.r * thick; g.beginPath(); g.arc(d.x, d.y, d.r * r, A0 + SWEEP * a, A0 + SWEEP * b); g.stroke(); };
    const n = hot ? top : 7, fine = hot ? 2 : 4, red = hot ? redline / 1000 / top : 2;
    arc(0.985, 0.02, '#8d99a8'); if (hot) arc(0.93, 0.09, '#d0201a', red); arc(0.56, 0.014, accent);
    for (let k = 0; k <= n * fine; k++) {
      const t = k / (n * fine), a = A0 + SWEEP * t, major = k % fine === 0, r0 = major ? 0.84 : 0.9;
      g.strokeStyle = t > red - 1e-6 ? '#ffd2cc' : major ? '#f2f6fb' : '#8d99a8'; g.lineWidth = d.r * (major ? 0.028 : 0.014);
      g.beginPath(); g.moveTo(d.x + Math.cos(a) * d.r * r0, d.y + Math.sin(a) * d.r * r0); g.lineTo(d.x + Math.cos(a) * d.r * 0.975, d.y + Math.sin(a) * d.r * 0.975); g.stroke();
      if (major) text(String(k / fine * (hot ? 1 : 40)), d.x + Math.cos(a) * d.r * 0.71, d.y + Math.sin(a) * d.r * 0.71, d.r * (hot ? 0.17 : 0.145), t > red + 1e-6 ? '#ff7a6a' : '#dfe6ee', 700);
    }
  }
  text('km/h', speedo.x, speedo.y + speedo.r * 0.4, 10.5, '#8d99a8'); text('x1000', tach.x, tach.y - 4, 11, '#8d99a8'); text('rpm', tach.x, tach.y + 9, 11, '#8d99a8');
  g.strokeStyle = '#263241'; g.lineWidth = 1.2;
  for (const s of [1, -1]) { path([[gear.x + s * 30, gear.y - 34], [gear.x + s * 40, gear.y], [gear.x + s * 30, gear.y + 34]], false); g.stroke(); }
  text('SPORT', gear.x, gear.y + 48, 10, accent, 700);
  text('+18 \u00b0C', gear.x, 24, 11, '#9aa6b4'); text('RANGE 340 km', speedo.x, 24, 10, '#7c8896'); text('OIL 98 \u00b0C', tach.x, 24, 10, '#7c8896');
  // --- middle: page keys, then the map with a slanted right edge ---
  const mx = 520, my = y0 + 24, mw = 392, mh = h - 48, skew = 64;
  ['NAV', 'CAR', 'MED', 'TEL'].forEach((s, k) => { g.fillStyle = k ? '#0c1219' : '#17456e'; g.beginPath(); g.roundRect(mx - 46, my + 4 + k * 50, 38, 40, 5); g.fill(); text(s, mx - 27, my + 24 + k * 50, 11, k ? '#8d99a8' : '#e6f2ff', 700); });
  g.save();
  path([[mx, my], [mx + mw, my], [mx + mw - skew, my + mh], [mx, my + mh]]); g.clip();
  g.fillStyle = '#16222b'; g.fillRect(mx, my, mw, mh);
  const blob = (x, y, r, color) => { g.fillStyle = color; g.beginPath(); for (let k = 0; k <= 14; k++) { const a = k / 14 * Math.PI * 2, q = r * (1 + 0.16 * Math.sin(a * 3 + x) + 0.08 * Math.cos(a * 5 + y)); g.lineTo(mx + x + Math.cos(a) * q * 1.4, my + y + Math.sin(a) * q); } g.closePath(); g.fill(); };
  for (const [x, y, r] of [[40, 40, 40], [210, 30, 34], [330, 150, 46], [120, 190, 42], [250, 110, 22]]) blob(x, y, r, '#1b3226');
  for (const [x, y, r] of [[40, 40, 24], [330, 150, 27], [120, 190, 24]]) blob(x, y, r, '#234031');
  blob(292, 60, 20, '#1d4a6b'); blob(18, 142, 26, '#1d4a6b');
  const road = (pts, wide, color) => { g.strokeStyle = color; g.lineWidth = wide; g.lineJoin = g.lineCap = 'round'; g.beginPath(); g.moveTo(mx + pts[0][0], my + pts[0][1]); for (let k = 1; k < pts.length - 1; k++) { const [a, b] = pts[k], [c, d] = pts[k + 1]; g.quadraticCurveTo(mx + a, my + b, mx + (a + c) / 2, my + (b + d) / 2); } g.lineTo(mx + pts.at(-1)[0], my + pts.at(-1)[1]); g.stroke(); };
  for (const r of [[[-5, 70], [60, 80], [110, 60], [170, 74], [230, 58], [400, 90]], [[70, -5], [84, 60], [60, 120], [80, 210]], [[180, -5], [172, 60], [204, 130], [190, 210]], [[-5, 170], [70, 150], [140, 160], [220, 150], [300, 186], [400, 170]], [[262, -5], [256, 50], [300, 100], [286, 210]]]) road(r, 3, '#4a5a66');
  const pass = [[-5, 120], [50, 112], [96, 130], [120, 96], [150, 120], [176, 90], [150, 66], [190, 40], [236, 74], [226, 120], [268, 138], [310, 104], [400, 120]];
  road(pass, 9, '#0d151b'); road(pass, 6, '#e8b45a'); road(pass.slice(3, 11), 4, '#3aa0ff');
  const [px, py] = [mx + 163, my + 105]; // where the car is
  g.fillStyle = 'rgba(58,160,255,0.25)'; g.beginPath(); g.arc(px, py, 20, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#ffffff'; path([[px, py - 12], [px + 9, py + 9], [px, py + 4], [px - 9, py + 9]]); g.fill();
  text('KUROGANE PASS', mx + 268, my + 24, 11, '#c9d6e2', 700); text('Akane Ridge', mx + 62, my + 176, 10, '#93a5b3'); text('Mori Lake', mx + 44, my + 134, 10, '#8cc4ea'); text('Old Tollgate', mx + 296, my + 172, 10, '#93a5b3');
  g.fillStyle = 'rgba(4,8,12,0.85)'; g.beginPath(); g.roundRect(mx + 8, my + 8, 122, 34, 5); g.fill();
  g.strokeStyle = '#3aa0ff'; g.lineWidth = 4; g.beginPath(); g.moveTo(mx + 22, my + 34); g.lineTo(mx + 22, my + 24); g.quadraticCurveTo(mx + 22, my + 17, mx + 34, my + 17); g.stroke(); path([[mx + 33, my + 11], [mx + 42, my + 17], [mx + 33, my + 23]]); g.fillStyle = '#3aa0ff'; g.fill();
  text('350 m', mx + 86, my + 25, 16, '#ffffff', 700);
  g.restore();
  // --- right: the drift page behind a slanted edge ---
  const dx = mx + mw + 8, right = x1 - 12;
  const back = g.createLinearGradient(dx, my, right, my + mh); back.addColorStop(0, '#0c1c2c'); back.addColorStop(1, '#060a10');
  g.fillStyle = back; path([[dx, my], [right, my], [right, my + mh], [dx - skew, my + mh]]); g.fill();
  g.strokeStyle = accent; g.lineWidth = 2; path([[dx, my], [dx - skew, my + mh]], false); g.stroke();
  const cx = dx + 128, cy = my + 134, R = 84;
  for (let k = -9; k <= 9; k++) { const a = -Math.PI / 2 + k * 0.139, big = k % 3 === 0; g.strokeStyle = Math.abs(k) > 6 ? '#ff4a36' : big ? '#e8f0f8' : '#60707f'; g.lineWidth = big ? 2.6 : 1.4; g.beginPath(); g.moveTo(cx + Math.cos(a) * (R - (big ? 13 : 8)), cy + Math.sin(a) * (R - (big ? 13 : 8))); g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); g.stroke(); if (big) text(String(Math.abs(k) * 10), cx + Math.cos(a) * (R - 25), cy + Math.sin(a) * (R - 25), 10, '#9fb0bf'); }
  g.fillStyle = '#e8f0f8'; g.save(); g.translate(cx, cy - 12); g.rotate(0.5); g.beginPath(); g.roundRect(-11, -24, 22, 48, 7); g.fill(); g.fillStyle = '#16222b'; g.beginPath(); g.roundRect(-8, -11, 16, 9, 2); g.fill(); g.beginPath(); g.roundRect(-8, 11, 16, 6, 2); g.fill(); g.restore();
  text('DRIFT ANGLE', cx, my + 20, 12, '#cfe0ef', 700); text('BEST  47\u00b0', cx, my + 164, 15, accent, 700); text('CHAIN x4', cx, my + 184, 11, '#8ea2b4');
  const bx = cx + 104;
  ['TIRE FL', 'TIRE FR', 'TIRE RL', 'TIRE RR'].forEach((s, k) => { const y = my + 30 + k * 44, v = [0.42, 0.46, 0.78, 0.82][k]; text(s, bx, y, 10, '#8ea2b4', 600, 'left'); g.fillStyle = '#16232f'; g.fillRect(bx, y + 9, right - bx - 12, 8); g.fillStyle = v > 0.6 ? accent : '#3aa0ff'; g.fillRect(bx, y + 9, (right - bx - 12) * v, 8); });
  // --- status lines above and below ---
  text('22:40', right - 26, y0 + 13, 13, '#e8f0f8', 700); text('A/C   AUTO', mx + 200, y1 - 12, 11, '#8d99a8'); text('21.0', mx + 40, y1 - 12, 15, '#e8f0f8', 700); text('21.0', right - 40, y1 - 12, 15, '#e8f0f8', 700);
  for (const [x, c] of [[mx + 40, '#3aa0ff'], [right - 40, '#ff6a3a']]) { g.fillStyle = c; g.fillRect(x - 22, y1 - 3.5, 44, 1.6); }
}

/** Pieces [x, y, width, height] of the one picture for everything printed, 512 x 512; colour left, what glows right. */
const PRINT = { strip: [0, 0, 512, 64], start: [0, 72, 112, 112], keys: (k) => [120 + k * 96, 72, 92, 60], gate: [120, 140, 60, 180], lamps: [192, 140, 220, 60] };
function print() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 512;
  const g = c.getContext('2d');
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const lit of [false, true]) {
    const ink = lit ? '#aab8c6' : '#c3cad1', text = (s, x, y, size, color = ink, weight = 700) => { g.fillStyle = color; g.font = `${weight} ${size}px ${FONT}`; g.fillText(s, x, y); };
    const box = (x, y, w, h, r, color) => { g.fillStyle = color; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); }, ground = (p, color) => { if (!lit) box(...p, 0, color); };
    g.save(); g.translate(lit ? 512 : 0, 0);
    g.fillStyle = lit ? '#000' : '#111214'; g.fillRect(0, 0, 512, 512);
    ground(PRINT.strip, '#131417');
    ['AUTO', 'MAX', 'REC', '', 'FRONT', 'REAR', 'A/C'].forEach((s, k) => {
      const x = 92 + k * 58;
      if (s) text(s, x, 27, 15); else { g.strokeStyle = lit ? '#ff3020' : '#e8412f'; g.lineWidth = 4; g.lineJoin = 'round'; g.beginPath(); g.moveTo(x, 13); g.lineTo(x + 16, 40); g.lineTo(x - 16, 40); g.closePath(); g.stroke(); }
      box(x - 9, 47, 18, 4, 2, s === 'AUTO' || s === 'A/C' ? '#ff8a2a' : lit ? '#14181c' : '#3b4046');
      if (!lit && k) { g.fillStyle = '#050607'; g.fillRect(x - 30, 6, 2, 52); }
    });
    ground(PRINT.start, '#b3161a');
    text('START', 56, 112, 25, lit ? '#ffb0a4' : '#ffffff'); text('STOP', 56, 138, 25, lit ? '#ffb0a4' : '#ffffff'); text('ENGINE', 56, 162, 15, lit ? '#a86458' : '#ffd9d4');
    ['DRIFT', 'EXH', 'LIFT', 'CAM'].forEach((s, k) => { const [x, y, w] = PRINT.keys(k); ground(PRINT.keys(k), '#1b1d20'); text(s, x + w / 2, y + 25, 22); box(x + w / 2 - 14, y + 44, 28, 5, 2, k < 2 ? '#ff8a2a' : lit ? '#14181c' : '#3b4046'); });
    const [x, y] = PRINT.gate; ['P', 'R', 'N', 'D'].forEach((s, k) => text(s, x + 30, y + 24 + k * 44, 34, k === 3 ? '#ff8a2a' : ink));
    ground(PRINT.lamps, '#1b1d20'); ['AUTO', 'LOW', 'FOG'].forEach((s, k) => { text(s, 230 + k * 72, 164, 20); box(218 + k * 72, 182, 24, 4, 2, k ? (lit ? '#14181c' : '#3b4046') : '#5fd08a'); });
    g.restore();
  }
  return c;
}
/** uv of a flat piece facing the driver (-z), `w` x `h` m around the origin: it shows the piece `p` of the picture. */
function printed(g, [x, y, a, b], w, h) {
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (x + (0.5 - p.getX(i) / w) * a) / 512, 1 - (y + (0.5 - p.getY(i) / h) * b) / 512);
  return g;
}

/** Corners of an outline made round with radius about r, `n` + 1 points each. */
const rounded = (pts, r, n = 4) => pts.flatMap(([x, y], i) => {
  const near = ([a, b]) => { const l = Math.hypot(a - x, b - y), k = Math.min(0.48, r / l); return [x + (a - x) * k, y + (b - y) * k]; }, a = near(pts.at(i - 1)), b = near(pts[(i + 1) % pts.length]);
  return Array.from({ length: n + 1 }, (_, k) => { const t = k / n, q = (j) => (1 - t) ** 2 * a[j] + 2 * t * (1 - t) * [x, y][j] + t * t * b[j]; return [q(0), q(1)]; });
});
/** The outline `d` m further out. */
const grown = (pts, d) => {
  const n = pts.length, turn = Math.sign(pts.reduce((s, [x, y], i) => { const [a, b] = pts[(i + 1) % n]; return s + x * b - a * y; }, 0));
  return pts.map(([x, y], i) => { const [a, b] = pts.at(i - 1), [c, e] = pts[(i + 1) % n], l = Math.hypot(c - a, e - b) || 1; return [x + turn * (e - b) / l * d, y - turn * (c - a) / l * d]; });
};
const flat = (pts, z) => new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(-x, y))), 1).rotateY(Math.PI).translate(0, 0, z);

/**
 * Opening with a frame, placed by `m`, facing -z there: `pts` its outline. The frame stands `deep` out of the panel and reaches `back` into it.
 * slats: how many lie in it (0: an empty black well); wide: how broad the frame is; bed: where the bottom of the well lies, before the panel
 */
function framed(B, m, pts, { slats = 0, frame = 'metal', deep = 0.007, back = 0.03, wide = 0.0045, vanes = 0, bed = -0.0008 } = {}) {
  const put = (bucket, g) => B[bucket].add(g.applyMatrix4(m)), ring = (d, z) => grown(pts, d).map(([x, y]) => [x, y, z]);
  const rows = [ring(wide, back), ring(wide, 0.0022 - deep), ring(wide - 0.0014, -deep), ring(0.0012, -deep), ring(0, 0.0014 - deep), ring(-0.0008, bed + 0.003)];
  put(frame, loftRings(rows.length, pts.length, (i, j) => rows[i][j]));
  put('black', flat(pts, bed));
  const ys = pts.map((p) => p[1]), lo = Math.min(...ys), hi = Math.max(...ys);
  const mid = (bed - deep) / 2 - 0.001, reach = (deep + bed) * 0.42, across = (y) => { const x = []; pts.forEach(([a, b], i) => { const [c, d] = pts[(i + 1) % pts.length]; if ((b - y) * (d - y) < 0) x.push(a + (c - a) * (y - b) / (d - b)); }); return [Math.min(...x), Math.max(...x)]; };
  for (let k = 0; k < slats; k++) {
    const y = lo + (hi - lo) * (k + 0.5) / slats, [a, b] = across(y);
    put('panel', loftRings(2, 8, (i, j) => { const e = [[-1, 0.4], [-0.6, 0.9], [0.4, 0.8], [1, 0.3], [1, -0.3], [0.4, -0.5], [-0.6, -0.6], [-1, -0.4]][j]; return [i ? b : a, y + e[1] * 0.0014 - e[0] * 0.0016, mid + e[0] * reach]; }));
    if (k === slats >> 1) put('metal', roundBox((b - a) * 0.96, 0.0012, 0.0014, 0.0005, 1).translate((a + b) / 2, y + 0.0016, mid - reach));
  }
  for (let k = 1; k < vanes; k++) { const [a, b] = across((lo + hi) / 2); put('dark', roundBox(0.0014, (hi - lo) * 0.9, 0.003, 0.0005, 1).translate(a + (b - a) * k / vanes, (lo + hi) / 2, bed - 0.0015)); }
}
const turned = (pts, n = 36) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), n);

/**
 * Adds everything between the windscreen and the front seats.
 * @param {object} o as gtCabin() in cockpitGt.js
 */
export function modernCabin({ B, seat, gauge, wide, uv, surface, glassZ, pivot }) {
  const { dashTop: T, dashRear: R, floor, seatZ, side, consoleH, belt } = seat, yTop = floor + consoleH, toDriver = (n) => n.z < 0;
  const { own, picture } = ownParts(), prints = new Bucket();
  const bump = (x, a, b) => 1 - smooth(a, b, Math.abs(x)), half = wide + 0.005;
  /** Seen from above: the dash falls back a little before the passenger and comes round at both doors. */
  const plan = (x) => 0.02 * smooth(0.16, 0.42, -x) - 0.024 * smooth(0.54, 0.74, Math.abs(x));
  const knees = (x, y) => 0.034 * bump(x - 0.34, 0.12, 0.26) * smooth(-0.13, -0.2, y); // room for the hands under the wheel

  // --- dash: black top, a thin roll, carbon band, orange leather that tucks in below ---
  const curve = (pts, v) => {
    const f = Math.min(1, Math.max(0, v)) * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(f)), t = f - i, P = (k) => pts[Math.min(pts.length - 1, Math.max(0, k))];
    return [0, 1].map((k) => 0.5 * (2 * P(i)[k] + (P(i + 1)[k] - P(i - 1)[k]) * t + (2 * P(i - 1)[k] - 5 * P(i)[k] + 4 * P(i + 1)[k] - P(i + 2)[k]) * t * t + (3 * P(i)[k] - P(i - 1)[k] - 3 * P(i + 1)[k] + P(i + 2)[k]) * t ** 3));
  };
  const roll = [[0.08, -0.018], [0.064, -0.0205], [0.052, -0.027], [0.046, -0.038], [0.048, -0.05], [0.058, -0.056]];
  const band = [[0.057, -0.05], [0.0465, -0.057], [0.035, -0.079], [0.02, -0.104], [0.011, -0.122], [0.014, -0.128]];
  const hide = [[0.016, -0.125], [0.001, -0.1275], [-0.008, -0.136], [-0.011, -0.155], [-0.007, -0.186], [0.01, -0.22], [0.04, -0.248], [0.08, -0.264]];
  const under = [[0.07, -0.256], [0.1, -0.27], [0.17, -0.285], [0.24, -0.29]];
  /** Point of a profile at x, `off` m out of it. */
  const face = (x, pts, v, off = 0) => { const [z, y] = curve(pts, v); return [x, T + y, R + plan(x) + z + knees(x, y) - off]; };
  const topAt = (x, v) => { const z0 = R + plan(x) + 0.079, z1 = glassZ(Math.abs(x)); return [x, T - 0.018 + 0.01 * Math.sin(Math.PI * Math.min(1, v * 1.15)) + 0.01 * v * v, z0 + Math.max(0.004, z1 - z0) * v]; };
  B.dash.add(uv(surface(64, 14, (u, v, o) => o.set(...topAt((u * 2 - 1) * half, v)), (n) => n.y > 0)));
  const strip = (bucket, pts, nu, nv, k) => B[bucket].add(uv(surface(nu, nv, (u, v, o) => o.set(...face((u * 2 - 1) * wide, pts, v)), toDriver), k));
  strip('dash', roll, 64, 12); strip('carbon', band, 64, 10, WEAVE); strip('cloth', hide, 80, 26); strip('panel', under, 40, 6);
  screenShroud(B, seat, (x) => { const [, y, z] = topAt(x, 1); return [y, z]; }, half, 0.055, 0.05);
  B.seam.add(seamLine(line(150, (t) => face((t * 2 - 1) * (wide - 0.01), roll, 0.42)), () => V(0, 0.6, -1), { width: 0.0046 }));
  B.seam.add(seamLine(line(170, (t) => face((t * 2 - 1) * (wide - 0.01), hide, 0.335, 0.0003)), () => V(0, 0.1, -1), { width: 0.0046 }));
  const rod = (pts, v, a, b, h, d) => proSweep(60, 4, (i, k) => { const [x, y, z] = face(a + (b - a) * i / 59, pts, v, 0.0004); return [x, y + [h, h, -h, -h][k], z + [0.003, -d, -d, 0.003][k]]; });
  B.metal.add(rod(band, 0.93, wide - 0.004, 0.004 - wide, 0.0019, 0.0024)); // bright line between carbon and leather
  // Sun sensor and a slot for the windscreen on the top.
  B.dark.add(uv(surface(50, 2, (u, v, o) => { const [x, y, z] = topAt((u * 2 - 1) * 0.56, 0.72 + 0.09 * v); o.set(x, y + 0.0012, z); }, (n) => n.y > 0)));

  /** Matrix of a flat part that lies on a profile at x and height y (m from the dash top), facing the driver. */
  const lie = (x, y, pts = hide, lean = null) => {
    let lo = 0, hi = 1;
    for (let k = 0; k < 20; k++) { const m = (lo + hi) / 2; if (curve(pts, m)[1] > y) lo = m; else hi = m; }
    const [, py, pz] = face(x, pts, lo), [, ay, az] = face(x, pts, lo - 0.02), [, by, bz] = face(x, pts, lo + 0.02);
    const side0 = Math.atan2(face(x + 0.01, pts, lo)[2] - face(x - 0.01, pts, lo)[2], 0.02);
    return new THREE.Matrix4().compose(V(x, py, pz), new THREE.Quaternion().setFromEuler(new THREE.Euler(lean ?? Math.atan2(az - bz, ay - by), -side0, 0, 'YXZ')), V(1, 1, 1));
  };
  // Vents: a tall one at each door, one long slim one under the display.
  for (const s of [1, -1]) framed(B, lie(s * 0.643, -0.082, band, 0.24), rounded([[s * 0.052, 0.027], [-s * 0.036, 0.024], [-s * 0.056, -0.026], [s * 0.052, -0.026]], 0.008), { slats: 3, vanes: 6, deep: 0.024, back: 0.03, wide: 0.0055, bed: -0.008 });
  const centre = lie(0, -0.1535), long = rounded([[0.128, 0.0145], [-0.128, 0.0145], [-0.116, -0.0145], [0.116, -0.0145]], 0.008);
  framed(B, centre, long, { slats: 2, vanes: 14, deep: 0.0165, wide: 0.005, bed: -0.0015 });
  B.dark.add(roundBox(0.01, 0.03, 0.014, 0.002, 2).translate(0, 0, -0.007).applyMatrix4(centre));
  for (const x of [0.064, -0.064]) B.metal.add(roundBox(0.012, 0.009, 0.006, 0.002, 2).translate(x, -0.0057, -0.015).applyMatrix4(centre));
  // Row of buttons under it with a small roller at its left end.
  const row = lie(0, -0.196), rowPts = rounded([[0.112, 0.0115], [-0.112, 0.0115], [-0.106, -0.0115], [0.106, -0.0115]], 0.005);
  framed(B, row, rowPts, { deep: 0.0045, wide: 0.0022, back: 0.03 });
  prints.add(printed(keyCap(0.208, 0.0205, 0.004, 0.0008), PRINT.strip, 0.208, 0.026).applyMatrix4(row));
  const onRow = (g, x) => g.rotateX(-Math.PI / 2).translate(x, 0, -0.0035).applyMatrix4(row);
  B.dark.add(onRow(ribbed([[0.0082, 0], [0.0082, 0.0062], [0.0072, 0.0072], [0.0001, 0.0072]], 24, 0.0005, 0.008), 0.09));
  B.metal.add(onRow(turned([[0.0092, 0], [0.0092, 0.0016], [0.0083, 0.0022]], 28), 0.09));
  // Driver's left: switches for the lamps.
  const lampsAt = lie(0.615, -0.158);
  framed(B, lampsAt, rounded([[0.047, 0.0125], [-0.047, 0.0125], [-0.044, -0.0125], [0.047, -0.0125]], 0.004), { deep: 0.0045, wide: 0.0022 });
  prints.add(printed(keyCap(0.088, 0.0225, 0.004, 0.0008), PRINT.lamps, 0.088, 0.024).applyMatrix4(lampsAt));
  // Glove box: a gap around its lid, a slim pull.
  const gx = [-0.205, -0.665], gap = [...line(40, (t) => face(gx[0] + (gx[1] - gx[0]) * t, hide, 0.45)), ...line(10, (t) => face(gx[1], hide, 0.45 + 0.4 * t)).slice(1), ...line(40, (t) => face(gx[1] + (gx[0] - gx[1]) * t, hide, 0.85)).slice(1), ...line(10, (t) => face(gx[0], hide, 0.85 - 0.4 * t)).slice(1, -1)];
  B.black.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(gap, true, 'centripetal'), 150, 0.0014, 4, true));
  framed(B, lie(-0.29, -0.186), rounded([[0.036, 0.0075], [-0.03, 0.0075], [-0.036, -0.0075], [0.03, -0.0075]], 0.005), { frame: 'dark', deep: 0.0055, wide: 0.003 });
  B.metal.add(roundBox(0.054, 0.004, 0.003, 0.0014, 2).translate(0, 0.0034, -0.0045).applyMatrix4(lie(-0.29, -0.186)));
  for (const x of [0.17, 0.53]) B.black.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line(12, (t) => face(x, hide, 0.42 + 0.56 * t, -0.0003))), 22, 0.0012, 5));

  // --- display: the case behind the glass, one long slab with round ends on a foot ---
  const on = (g) => g.applyMatrix4(gauge.matrix), ends = [0.0021, 0.0016, 0.0006], cols = [...ends.map((d) => SCREEN.left + d), ...COLUMNS.slice(1, -1), ...ends.map((d) => SCREEN.right - d).reverse()];
  const caseRing = [[1, 0.0016], [0.985, 0.0002], [-0.985, 0.0002], [-1, 0.0016], [-1, 0.0075], [-0.93, 0.0125], [0.93, 0.0125], [1, 0.0075]];
  B.dark.add(on(loftRings(cols.length, caseRing.length, (i, j) => { const x = cols[i], h = tallAt(x, 0.0022); return [x, h * caseRing[j][0], bendAt(x) + caseRing[j][1]]; })));
  B.panel.add(uv(on(loftRings(9, 10, (i, j) => { const a = j / 10 * Math.PI * 2, x = SCREEN.left - 0.02 + (SCREEN.right + 0.06 - SCREEN.left) * i / 8; return [x, -0.028 + Math.sin(a) * 0.026, bendAt(x) + 0.03 + Math.cos(a) * 0.024]; }))));
  // Stalks behind the wheel.
  for (const s of [1, -1]) {
    const root = V(seat.wheel.x + s * 0.034, T - 0.112, R - 0.014), tip = V(seat.wheel.x + s * 0.142, T - 0.1, R - 0.018), way = tip.clone().sub(root).normalize(), spin = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), way);
    const put = (g, t) => g.applyQuaternion(spin).translate(...root.clone().lerp(tip, t).toArray());
    B.dark.add(put(new THREE.CylinderGeometry(0.0042, 0.006, 0.09, 12), 0.42));
    B.panel.add(put(turned([[0.0001, -0.02], [0.005, -0.0195], [0.0072, -0.014], [0.0078, 0], [0.0074, 0.013], [0.0045, 0.0175], [0.0001, 0.018]], 18), 0.9));
    B.metal.add(put(new THREE.CylinderGeometry(0.0079, 0.0079, 0.0012, 18, 1, true), 0.84));
  }

  // --- console: black flanks, bright rails that climb to the dash, a carbon lid in front, a dark plate with lever and controls ---
  const z0 = R + 0.125, z1 = seatZ - 0.1, climb = (z) => 0.05 * smooth(seatZ + 0.6, R + 0.06, z), broad = (z) => 0.104 + 0.02 * smooth(seatZ + 0.6, R + 0.04, z) - 0.006 * smooth(seatZ + 0.2, z1, z);
  const flank = [[0, -consoleH], [0.001, -0.06], [-0.001, -0.018], [-0.006, -0.004], [-0.014, 0.001], [-0.021, -0.001], [-0.0225, -0.0045]], ring = [...flank, ...flank.slice().reverse().map(([x, y]) => [x, y, 1])];
  const zs = Array.from({ length: 27 }, (_, i) => z0 + (z1 - z0) * i / 26);
  B.dash.add(uv(loftRings(zs.length, ring.length, (i, j) => { const z = zs[i], [x, y, r] = ring[j]; return [(r ? -1 : 1) * (broad(z) + x), yTop + y + (y < -0.1 ? 0 : climb(z)), z]; })));
  const zr = seatZ + 0.17, rail = (s) => (t) => { const z = z0 - 0.03 + (zr - z0 + 0.03) * t; return [s * (broad(z) - 0.0225), yTop + climb(z), z]; };
  for (const s of [1, -1]) {
    B.metal.add(proSweep(44, 6, (i, k) => { const [x, y, z] = rail(s)(i / 43), w = 0.0024 + 0.0022 * (1 - i / 43); return [x + [w, w * 0.6, -w * 0.6, -w, -w, w][k], y + [0.0015, 0.0042, 0.0042, 0.0015, -0.006, -0.006][k], z]; }));
    B.seam.add(seamLine(line(90, (t) => { const z = z0 - 0.05 + (z1 - z0 + 0.06) * t; return [s * (broad(z) - 0.0085), yTop + climb(z) - 0.0009, z]; }), () => V(s * 0.5, 1, 0), { width: 0.0046 }));
  }
  const flatTop = (bucket, a, b, off, k, n = 14) => B[bucket].add(uv(surface(6, n, (u, v, o) => { const z = a + (b - a) * v; o.set((u * 2 - 1) * (broad(z) - 0.024), yTop - 0.0015 + climb(z) + off, z); }, (n2) => n2.y > 0), k));
  const lid = seatZ + 0.625;
  flatTop('carbon', lid, z0 - 0.01, 0.0012, WEAVE); flatTop('carbon', zr, seatZ + 0.36, 0, WEAVE); flatTop('dark', seatZ + 0.36, lid, 0);
  B.metal.add(roundBox((broad(lid) - 0.024) * 2, 0.0036, 0.0034, 0.0012, 1).translate(0, yTop + climb(lid) - 0.0005, lid));
  B.black.add(roundBox((broad(lid) - 0.024) * 2, 0.0024, 0.0016, 0.0006, 1).translate(0, yTop + 0.0002, seatZ + 0.36));
  // Selector: one smooth grip that grows out of a slot, a bright collar at its waist and on its top.
  const g0 = V(-0.018, yTop + 0.001, seatZ + 0.55), HIGH = 0.1005, slotPts = rounded([[0.021, 0.036], [-0.021, 0.036], [-0.021, -0.04], [0.021, -0.04]], 0.014, 5), down = (x, y, z) => new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(x, y, z);
  framed(B, down(g0.x, g0.y, g0.z), slotPts, { deep: 0.0042, wide: 0.004, back: 0.012, bed: -0.0004 });
  const lever = [[0, 0.0165, 0.026], [0.005, 0.0163, 0.0255], [0.012, 0.0158, 0.0245], [0.035, 0.0145, 0.021], [0.062, 0.0138, 0.0178], [0.082, 0.0128, 0.0148], [0.095, 0.0118, 0.0126], [0.1005, 0.0112, 0.0112], [0.1075, 0.0125, 0.0125], [0.1125, 0.0166, 0.0166], [0.1215, 0.0207, 0.0207], [0.1315, 0.0222, 0.0222], [0.1385, 0.0213, 0.0213], [0.1432, 0.0184, 0.0184], [0.146, 0.0138, 0.0138], [0.1471, 0.007, 0.007]];
  const shaft = (y) => 0.0205 * smooth(0, HIGH, y) + Math.max(0, y - HIGH) * 0.2, share = (y) => smooth(0, 0.095, y - g0.y);
  const grip = (rows, grow = 0) => withStick(loftRings(rows.length, 32, (i, j) => { const [y, a, b] = rows[i], q = j / 32 * Math.PI * 2, c = Math.cos(q); return [g0.x + c * (a + grow), g0.y + y + Math.sin(q) * b * 0.2 * smooth(0.09, 0.11, y), g0.z - shaft(y) + Math.sin(q) * (b + grow)]; }), share);
  B.dash.add(uv(grip(lever)));
  B.metal.add(grip([[0.0905, 0.0121, 0.0133], [0.0915, 0.0135, 0.0146], [0.0955, 0.0131, 0.0139], [0.097, 0.0115, 0.0121]]));
  const cap = (g) => withStick(g.rotateX(-0.2).translate(g0.x, g0.y + 0.1464, g0.z - shaft(0.1464)));
  B.metal.add(cap(turned([[0.0128, -0.0012], [0.0122, 0.0004], [0.0106, 0.0008], [0.0098, 0.0002]], 32)));
  B.dark.add(cap(turned([[0.0099, 0.0003], [0.005, 0.0007], [0.0001, 0.0008]], 28)));
  for (const s of [1, -1]) B.mirror.add(cap(roundBox(0.0014, 0.0005, 0.0072, 0.0002, 1).rotateY(s * 0.42).translate(s * 0.0014, 0.0009, 0)));
  // Gate letters beside the lever, the red start button, a round controller, four keys.
  const lay = (g, x, y, z) => g.rotateX(Math.PI / 2).translate(x, yTop + y, z);
  prints.add(lay(printed(keyCap(0.017, 0.052, 0.0016, 0.0004), PRINT.gate, 0.017, 0.052), 0.0225, -0.001, g0.z));
  const toUp = (g, x, z, y = 0) => g.translate(x, yTop + y, z);
  const sx = 0.047, sz = seatZ + 0.468;
  prints.add(lay(printed(turned([[0.0125, 0], [0.0125, 0.0052], [0.0116, 0.0064], [0.0001, 0.0058]], 32).rotateX(-Math.PI / 2), PRINT.start, 0.0255, 0.0255), sx, 0, sz));
  B.metal.add(toUp(turned([[0.0162, -0.001], [0.0162, 0.003], [0.015, 0.0042], [0.0133, 0.0036], [0.0129, 0]], 36), sx, sz));
  const cxz = [-0.036, seatZ + 0.452], knob = (g, y = 0) => toUp(g, ...cxz, y);
  B.metal.add(knob(turned([[0.0295, -0.001], [0.0295, 0.0018], [0.0282, 0.003], [0.0265, 0.0026]], 48)));
  B.dark.add(knob(turned([[0.0265, 0.001], [0.0225, 0.0015], [0.0225, 0.007]], 44)));
  B.metal.add(knob(ribbed([[0.0232, 0.005], [0.0236, 0.0065], [0.0236, 0.0165], [0.0226, 0.0182], [0.0208, 0.0188]], 48, 0.0005, 0.0233)));
  B.metal.add(knob(turned([[0.021, 0.0187], [0.0198, 0.0192], [0.019, 0.0186]], 44)));
  B.dark.add(knob(turned([[0.0191, 0.0186], [0.011, 0.0181], [0.0001, 0.0178]], 40)));
  for (let k = 0; k < 4; k++) { const x = 0.0495 - k * 0.033, z = seatZ + 0.393; B.black.add(lay(keyCap(0.031, 0.022, 0.0006, 0.0002), x, -0.001, z)); prints.add(lay(printed(keyCap(0.0288, 0.0195, 0.0042, 0.0012), PRINT.keys(k), 0.0288, 0.0195), x, -0.001, z)); }
  // Arm rest in black leather with an orange seam, split lid.
  const arm = [[0.076, -0.03], [0.0865, 0.002], [0.088, 0.02], [0.0855, 0.036], [0.077, 0.0455], [0.062, 0.0495], [0.028, 0.0515]], armRing = [...arm, ...arm.slice().reverse().map(([x, y]) => [-x, y])], a0 = seatZ + 0.158, a1 = seatZ - 0.13;
  B.dash.add(uv(loftRings(18, armRing.length, (i, j) => { const t = i / 17, e = Math.sqrt(Math.max(0, 1 - (Math.max(0, Math.abs(t - 0.5) - 0.44) / 0.062) ** 2)), [x, y] = armRing[j]; return [x * (0.94 + 0.06 * e), yTop + (y > 0 ? y * (0.55 + 0.45 * e) : y), a0 + (a1 - a0) * t]; })));
  for (const s of [1, -1]) B.seam.add(seamLine(line(40, (t) => [s * 0.056, yTop + 0.0499, a0 - 0.03 + (a1 - a0 + 0.06) * t]), () => V(s * 0.12, 1, 0), { width: 0.0046 }));
  B.black.add(roundBox(0.0018, 0.004, 0.25, 0.0008, 1).translate(0, yTop + 0.0506, (a0 + a1) / 2));
  B.metal.add(roundBox(0.05, 0.007, 0.006, 0.0025, 2).translate(0, yTop + 0.028, a0 + 0.0005));
  // Foot of the drift handbrake.
  B.panel.add(uv(roundBox(0.06, 0.03, 0.17, 0.011, 4).translate(pivot.x - 0.012, pivot.y - 0.007, pivot.z + 0.01)));
  B.black.add(roundBox(0.03, 0.003, 0.11, 0.0014, 2).translate(pivot.x, pivot.y + 0.0075, pivot.z + 0.012));
  pedals(B, floor, R);

  // --- door cards: black sill, a carbon blade with a bright edge that climbs to the front, orange arm rest, black pocket and speaker ---
  const zF = R + 0.1, zB = seatZ - 0.5, span = zF - zB, rise = (z) => 0.13 * ((z - zB) / span - 0.5);
  const reach = (z) => smooth(zB - 0.02, zB + 0.18, z) * (1 - smooth(zF - 0.26, zF - 0.06, z));
  const card = (h, z) => {
    const q = h - rise(z), rest = smooth(0.36, 0.5, q) * (1 - smooth(0.585, 0.625, q)) * reach(z);
    return 0.012 + 0.024 * smooth(0.84, 0.9, h) - 0.02 * smooth(0.97, 1, h) + 0.056 * rest + 0.014 * (1 - smooth(0.26, 0.36, q));
  };
  for (const s of [1, -1]) {
    const { x, H } = doorSkin({ seat, surface, s, card }), y = (h) => floor + H * h, inward = (n) => n.x * s < 0, facing = () => V(-s, 0, 0);
    const at = (h, z, off = 0) => [x(h, z, off), y(h) + 0.014 * smooth(0.97, 1, h), z];
    /** Piece of the card between two lines that climb with it. */
    const piece = (bucket, lo, hi, nu, nv, off = 0, a = zB, b = zF, k) => B[bucket].add(uv(surface(nu, nv, (u, v, o) => { const z = a + (b - a) * u, h0 = lo(z), h1 = hi(z); o.set(...at(h0 + (h1 - h0) * v, z, off)); }, inward), k));
    const cut = (q) => (z) => q + rise(z);
    piece('panel', () => 0, cut(0.3), 20, 10); piece('cloth', cut(0.3), cut(0.655), 40, 34); piece('dash', cut(0.655), () => 1, 32, 30);
    piece('carbon', cut(0.672), (z) => cut(0.7)(z) + 0.075 * smooth(zB + 0.1, zF - 0.1, z), 30, 3, 0.0022, zB + 0.05, zF - 0.04, WEAVE);
    B.metal.add(proSweep(34, 6, (i, k) => { const z = zB + 0.05 + (span - 0.09) * i / 33, p = at(cut(0.662)(z), z, [-0.001, 0.0034, 0.0046, 0.0046, 0.0034, -0.001][k]); p[1] += [1, 1, 0.7, -0.7, -1, -1][k] * 0.0034; return p; }));
    B.seam.add(seamLine(line(90, (t) => { const z = zB + 0.02 + (span - 0.04) * t; return at(0.872, z, 0.0005); }), () => V(-s, 0.6, 0), { width: 0.0046 }));
    B.seam.add(seamLine(line(70, (t) => { const z = zB + 0.12 + (span - 0.36) * t; return at(0.545 + rise(z), z, 0.0006); }), () => V(-s, 0.4, 0), { width: 0.0046 }));
    // Opener: a slanted metal frame around a well, the lever in it.
    const oz = seatZ + 0.57, oh = 0.765 + rise(oz) * 0.6, well = new THREE.Matrix4().makeRotationY(s * Math.PI / 2).setPosition(...at(oh, oz, 0.002));
    framed(B, well, rounded([[-s * 0.058, 0.024], [s * 0.044, 0.018], [s * 0.056, -0.02], [-s * 0.046, -0.02]], 0.01), { deep: 0.013, wide: 0.0055, back: 0.012, bed: -0.0035 });
    B.metal.add(proSweep(12, 8, (i, j) => { const t = i / 11, a = j / 8 * Math.PI * 2; return [s * (0.034 - 0.07 * t), Math.sin(a) * 0.0085, -0.006 - 0.008 * smooth(0, 0.7, t) + Math.cos(a) * 0.002]; }).applyMatrix4(well));
    // Pull: a bowed bar of brushed metal over the arm rest.
    const hz = seatZ + 0.22, bar = (t) => { const z = hz + 0.2 * t; return at(0.652 + rise(z) - 0.01, z, 0.012 + 0.026 * Math.sin(Math.PI * t) ** 0.6); };
    B.metal.add(proSweep(22, 10, (i, j) => { const a = j / 10 * Math.PI * 2, p = bar(i / 21); return [p[0] + Math.cos(a) * 0.0055, p[1] + 0.012 + Math.sin(a) * 0.0115, p[2]]; }));
    for (const t of [0.05, 0.95]) { const p = bar(t); B.dark.add(new THREE.CylinderGeometry(0.0125, 0.014, 0.018, 18).rotateZ(s * Math.PI / 2).translate(p[0] + s * 0.007, p[1] + 0.012, p[2])); }
    // Window keys on the arm rest.
    const kz = seatZ + 0.4, kq = 0.6 + rise(kz), kp = [s * (side - 0.012 - card(0.545 + rise(kz), kz) + 0.027), y(kq) + 0.003, kz], tilt = Math.atan2(0.13 * H, span), flatly = (g) => g.rotateX(-tilt).translate(...kp);
    B.dark.add(flatly(roundBox(0.042, 0.011, 0.12, 0.004, 2)));
    for (const k of s > 0 ? [0, 1] : [0]) { B.black.add(flatly(keyCap(0.026, 0.04, 0.0006, 0.0002).rotateX(Math.PI / 2).translate(0, 0.0053, -0.024 + k * 0.048))); B.metal.add(flatly(keyCap(0.021, 0.033, 0.0042, 0.0014).rotateX(Math.PI / 2 + 0.12).translate(0, 0.0056, -0.024 + k * 0.048))); }
    // Speaker in a bright ring, a net of the pocket behind it.
    const pz = zF - 0.16, px = x(0.19, pz, 0.002);
    speaker(B, s, px, y(0.2), pz, 0.066);
    B.metal.add(new THREE.TorusGeometry(0.0725, 0.0032, 8, 48).rotateY(Math.PI / 2).translate(px - s * 0.002, y(0.2), pz));
    const pf = zF - 0.3, pb = zB + 0.12, pocket = [[0.04, 0.002], [0.06, 0.02], [0.1, 0.027], [0.2, 0.03], [0.222, 0.031], [0.232, 0.0285], [0.234, 0.022]];
    B.dash.add(uv(surface(14, pocket.length - 1, (u, v, o) => { const [q, d] = pocket[Math.round(v * (pocket.length - 1))], k = Math.min(1, Math.min(u, 1 - u) * 14); o.set(x(0.15, 0) - s * d * (0.05 + 0.95 * k), y(q), pb + (pf - pb) * u); }, inward)));
    B.black.add(surface(14, 1, (u, v, o) => { const k = Math.min(1, Math.min(u, 1 - u) * 14); o.set(x(0.15, 0) - s * (0.022 * k * v + 0.0008), y(0.231), pb + (pf - pb) * u); }, (n) => n.y > 0));
    B.seam.add(seamLine(line(40, (t) => [x(0.15, 0) - s * 0.0308, y(0.2), pb + (pf - pb) * (0.08 + 0.84 * t)]), facing, { width: 0.0046 }));
    // Tweeter in the front corner under the window.
    B.metal.add(new THREE.TorusGeometry(0.0185, 0.0016, 8, 32).rotateY(Math.PI / 2).translate(...at(0.8, zF - 0.1, 0.002)));
    B.dark.add(new THREE.SphereGeometry(0.018, 18, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.25, 1).rotateZ(s * Math.PI / 2).translate(...at(0.8, zF - 0.1, 0.001)));
    B.dark.add(turned([[0.008, 0], [0.0072, 0.003], [0.0036, 0.004], [0.0036, 0.016], [0.0052, 0.019], [0.0052, 0.028], [0.0035, 0.0305], [0.0001, 0.031]], 16).translate(s * (side - 0.03), belt + 0.011, seatZ - 0.06)); // lock pin
  }
  footWalls(B, uv, { top: T - 0.13, floor, side, z: zF + 0.17 });

  picture(prints.build(), print(), { glow: 0.7, roughness: 0.4 });
  const map = V(-0.36, -0.01, -0.06).applyMatrix4(gauge.matrix), keys = V(0, 0, -0.05).applyMatrix4(row);
  return {
    ...own,
    stick: { foot: g0, knob: V(g0.x, g0.y + 0.1258, g0.z - 0.0256), pose: 'knob' },
    lamps: [[map.x, map.y, map.z, 0.2], [keys.x, keys.y, keys.z, 0.05]],
    update() {},
  };
}

/**
 * Steering wheel in mount space (as gtWheel): a thick leather rim, flat at the bottom, two broad side spokes with key pads in a bright
 * frame, a split lower spoke of dark metal, shift paddles behind, and a round pad with a chevron.
 */
export function modernWheel(W, { rim, tube, dish }) {
  const thick = tube * 1.04, FLAT = rim - 0.007; // m from the axis to the flat bottom: shallow, the hands hold a round rim
  /** Radius of the middle of the tube at angle a: the smaller of circle and chord, with a soft corner. */
  const radius = (a) => { const s = -Math.sin(a), chord = s > 0.5 ? FLAT / s : 1, d = chord - rim; return d > 0.004 ? rim : d < -0.004 ? chord : (rim + chord) / 2 - ((d / 0.004) ** 2 + 1) * 0.001; };
  const swell = (a) => { const near = Math.min(Math.abs(a - 0.6), Math.abs(a - (Math.PI - 0.6))); return 1 + 0.11 * Math.exp(-((near / 0.14) ** 2)); };
  const ring = new THREE.TorusGeometry(rim, thick, 20, 120), p = ring.attributes.position, v = V(0, 0, 0), c = V(0, 0, 0);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const a = Math.atan2(v.y, v.x);
    v.sub(c.set(Math.cos(a) * rim, Math.sin(a) * rim, 0)).multiplyScalar(swell(a));
    v.x += Math.cos(a) * radius(a); v.y += Math.sin(a) * radius(a);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  ring.computeVertexNormals();
  W.rim.add(ring);
  const sew = 0.55, arc = line(170, (t) => { const a = Math.atan2(Math.sin(t * Math.PI * 2), Math.cos(t * Math.PI * 2)), r = radius(a) - thick * swell(a) * Math.cos(sew); return [Math.cos(a) * r, Math.sin(a) * r, -thick * swell(a) * Math.sin(sew)]; }).slice(0, -1);
  W.seam.add(seamLine(arc, (i) => V(-arc[i].x * 5.4, -arc[i].y * 5.4, -0.55), { closed: true, width: 0.0052, lift: 0.0009 }));
  W.marker.add(new THREE.TorusGeometry(rim, thick * 1.02, 24, 8, 0.082).rotateZ(Math.PI / 2 - 0.041));

  const zHub = dish * 0.68;
  // Side spokes: broad at the hub, narrow at the rim, a little below the middle.
  for (const s of [1, -1]) {
    const wing = (t) => { const x = 0.03 + (rim - 0.012 - 0.03) * t; return { x, up: 0.026 - 0.011 * smooth(0.15, 0.95, t), low: -0.03 + 0.006 * smooth(0.2, 0.9, t), z: zHub - 0.002 - (zHub - 0.002) * smooth(0.25, 1, t) }; };
    const section = [[0.96, 0.0045], [1, 0], [0.9, -0.0058], [0, -0.0074], [-0.9, -0.0058], [-1, 0], [-0.96, 0.0045], [0, 0.0062]];
    W.dark.add(proSweep(18, section.length, (i, j) => { const w = wing(i / 17), [a, z] = section[j], m = (w.up + w.low) / 2, h = (w.up - w.low) / 2; return [s * w.x, m + a * h, w.z + z]; }));
    // Pad: a bright frame, a dark plate, keys on it that follow the slope of the spoke.
    const zAt = (x) => wing((x - 0.03) / (rim - 0.042)).z - 0.0062;
    const pad = rounded([[s * 0.066, 0.0165], [s * 0.128, 0.0085], [s * 0.134, -0.006], [s * 0.126, -0.021], [s * 0.066, -0.0245]], 0.008, 4), lay = (pts, z) => pts.map(([x, y]) => [x, y, zAt(Math.abs(x)) + z]);
    const rows = [lay(grown(pad, 0.0024), 0.003), lay(grown(pad, 0.0022), -0.0024), lay(grown(pad, 0.0012), -0.0034), lay(pad, -0.0028), lay(grown(pad, -0.0002), -0.0004)];
    W.spoke.add(loftRings(rows.length, pad.length, (i, j) => rows[i][j]));
    const slope = Math.atan2(zAt(0.12) - zAt(0.075), 0.045), key = (x, y, w, h) => W.dark.add(keyCap(w, h, 0.005, 0.0012).rotateY(-s * slope).translate(s * x, y, zAt(x) + 0.0008));
    for (const [x, y, w] of [[0.0775, 0.0095, 0.017], [0.0975, 0.0075, 0.0185], [0.0775, -0.0175, 0.017], [0.0975, -0.016, 0.0185]]) key(x, y, w, 0.0092);
    for (const x of [0.0775, 0.0975]) key(x, -0.0045, 0.0175, 0.0105);
    key(0.1175, -0.0055, 0.0155, 0.019);
    for (const [x, y] of [[0.0775, 0.0095], [0.0975, 0.0075], [0.0775, -0.0175], [0.0975, -0.016], [0.0775, -0.0045], [0.0975, -0.0045], [0.1175, -0.0015], [0.1175, -0.0095]]) W.spoke.add(roundBox(0.006, 0.0011, 0.0006, 0.0002, 1).rotateY(-s * slope).translate(s * x, y, zAt(x) - 0.0044));
    // Shift paddle behind the rim's inner side.
    const blade = rounded([[s * 0.072, 0.03], [s * 0.112, 0.056], [s * 0.128, 0.042], [s * 0.128, -0.022], [s * 0.112, -0.034], [s * 0.072, -0.014]], 0.012, 4), leaf = [[-0.0014, 0.0322], [0, 0.0334], [0, 0.0352], [-0.0014, 0.0364]].map(([d, z]) => grown(blade, d).map(([x, y]) => [x, y, z]));
    W.spoke.add(loftRings(leaf.length, blade.length, (i, j) => leaf[i][j]));
    // Lower spoke: two legs of dark metal that open toward the rim.
    const leg = (t) => [s * (0.0165 + 0.0195 * t), -0.03 - (FLAT - 0.012 - 0.03) * t, zHub * (1 - smooth(0.1, 1, t)) - 0.001], sq = [[1, 0.003], [1, -0.0024], [0.72, -0.0044], [-0.72, -0.0044], [-1, -0.0024], [-1, 0.003]];
    W.spoke.add(proSweep(14, sq.length, (i, j) => { const t = i / 13, q = leg(t), w = 0.0102 - 0.0016 * Math.sin(Math.PI * t); return [q[0] + sq[j][0] * w, q[1], q[2] + sq[j][1]]; }));
  }
  W.dark.add(proSweep(8, 6, (i, j) => { const t = i / 7, h = 0.0065 + 0.0195 * t * 0.55, a = [[1, 0.002], [1, -0.002], [0.4, -0.0032], [-0.4, -0.0032], [-1, -0.002], [-1, 0.002]][j]; return [a[0] * h, -0.032 - 0.042 * t, zHub - 0.002 * t - zHub * smooth(0.1, 1, t * 0.4) + a[1]]; })); // web between the legs
  nitroButtons(W, { arm: 'dark', foot: [0.112, 0, 0.011], wide: 0.02, neck: 0.0095, thick: 0.005 });
  // Hub: a leather pad, domed, with a sunk joint, and the emblem: a chevron on a dark disc in a bright ring.
  const pad = rounded([[0.046, 0.034], [0.05, 0], [0.04, -0.034], [0.022, -0.046], [-0.022, -0.046], [-0.04, -0.034], [-0.05, 0], [-0.046, 0.034], [-0.024, 0.046], [0.024, 0.046]], 0.018, 4);
  const dome = [[0.0005, 0.006], [0.0012, -0.004], [0, -0.0095], [-0.0045, -0.0135], [-0.012, -0.0165], [-0.022, -0.0182], [-0.034, -0.0188]].map(([d, z]) => (d > -0.02 ? grown(pad, d) : pad.map(([x, y]) => { const k = 1 + d / 0.05; return [x * k, y * k]; })).map(([x, y]) => [x, y, zHub + z]));
  W.dark.add(loftRings(dome.length, pad.length, (i, j) => dome[i][j]));
  const lathe = (pts, n) => turned(pts, n).rotateX(-Math.PI / 2).translate(0, 0, zHub);
  W.spoke.add(lathe([[0.0192, 0.016], [0.0192, 0.0198], [0.0182, 0.021], [0.0168, 0.0205], [0.0164, 0.0196]], 48));
  W.dark.add(lathe([[0.0166, 0.0197], [0.009, 0.0202], [0.0001, 0.0204]], 40));
  for (const s of [1, -1]) W.spoke.add(proSweep(2, 6, (i, j) => { const [a, z] = [[1, 0.001], [1, -0.0008], [0.5, -0.0016], [-0.5, -0.0016], [-1, -0.0008], [-1, 0.001]][j]; return [s * (i ? 0.0104 : 0) + a * 0.0024 * 1.1, i ? 0.0082 : -0.0088, zHub - 0.0205 + z]; }));
}
