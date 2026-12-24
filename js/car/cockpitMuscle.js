// Dash, centre stack, console, door cards and steering wheel of the Brawler: a broad padded dash sewn in orange, four dials in
// round barrels, a centre that turns to the driver, a broad console under a brushed plate. Built from the cabin measurements like
// cockpitGt.js. Body space; `B` holds one bucket per material (cockpit.js).
import * as THREE from 'three';
import { Bucket, roundBox } from './shell.js';
import { loftRings, proSweep } from './solids.js';
import { doorSkin, ease, fine, footWalls, gearBoot, keyCap, line, nitroButtons, ownParts, pedals, ribbed, roundVent, screenShroud, screw, seamLine, smooth, speaker, withStick } from './cockpitParts.js';

/** Everything printed in this cabin lies on one picture. Places [x, y, width, height] on it. */
const ART = [512, 352], SCREEN = [0, 0, 248, 116], LAMP = [492, 332, 16, 16];
const DIAL = (k) => [250 + k * 131, 0, 130, 130], CLIMATE = (k) => [k * 86, 134, 84, 84], NAMES = [262, 134, 246, 34], START = [262, 172, 56, 56], LIGHTS = [322, 172, 84, 84], KEYS = [410, 172, 96, 48];
/** The small dials: name, unit, numbers of the scale, where the red begins, where the needle rests (shares of the scale). */
const GAUGES = [['OIL', 'bar', ['0', '4', '8'], 0, 0.3], ['WATER', '\u00b0C', ['40', '80', '120'], 0.82, 0.42]];
const SCALE = [Math.PI * 0.75, Math.PI * 1.5]; // first angle and sweep, as on the big dials

/** Screen, small dials, scales of the knobs, names of the switches. Colour left, lit parts right. */
function print() {
  const c = document.createElement('canvas');
  c.width = ART[0] * 2; c.height = ART[1];
  const g = c.getContext('2d');
  const box = (x, y, w, h, r, style) => { g.fillStyle = style; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
  const text = (s, x, y, size, style, weight = 600, align = 'center') => { g.textAlign = align; g.fillStyle = style; g.font = `${weight} ${size}px system-ui, sans-serif`; g.fillText(s, x, y); };
  const path = (style, w, ...pts) => { g.strokeStyle = style; g.lineWidth = w; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
  const ring = (x, y, r, w, style, a = 0, b = Math.PI * 2) => { g.strokeStyle = style; g.lineWidth = w; g.beginPath(); g.arc(x, y, r, a, b); g.stroke(); };
  g.textBaseline = 'middle'; g.lineJoin = g.lineCap = 'round';
  for (const lit of [false, true]) {
    const plain = (...a) => { if (!lit) box(...a); }, ink = lit ? '#e6ad78' : '#c9ccce', hot = lit ? '#ff8a2a' : '#d06a1c';
    const at = ([x, y, w, h], draw) => { g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, w, h); g.clip(); draw(w, h); g.restore(); };
    g.save(); g.translate(lit ? ART[0] : 0, 0);
    g.fillStyle = lit ? '#000' : '#141518'; g.fillRect(0, 0, ...ART);
    // Screen: g circle, lap times, oil and angle. Dark where it is not lit.
    at(SCREEN, (w, h) => {
      const on = lit ? '#e8ecef' : '#2c2f32', amber = lit ? '#ff8a2a' : '#3a200c', low = lit ? '#59606a' : '#1b1d20';
      box(0, 0, w, h, 0, lit ? '#06080a' : '#050607'); box(0, 0, w, 17, 0, lit ? '#24140a' : '#0a0705');
      text('TRACK PAGE', 8, 9, 11, amber, 700, 'left'); text('21:48', w - 8, 9, 11, on, 600, 'right');
      for (const r of [15, 29, 43]) ring(54, 66, r, 1.2, low);
      path(low, 1.2, [9, 66], [99, 66]); path(low, 1.2, [54, 21], [54, 111]);
      path(amber, 2, [54, 66], [68, 58]); g.fillStyle = amber; g.beginPath(); g.arc(68, 58, 4.5, 0, 7); g.fill();
      [['LAP', '1:12.48'], ['BEST', '1:11.06'], ['ANGLE', '38\u00b0'], ['POWER', '460']].forEach(([k, v], i) => { const y = 31 + i * 23; text(k, 114, y, 10, amber, 600, 'left'); text(v, w - 8, y, 17, on, 700, 'right'); g.fillStyle = lit ? '#1b1f23' : '#0a0b0d'; g.fillRect(114, y + 11, 126, 1); });
    });
    GAUGES.forEach(([name, unit, numbers, red], k) => at(DIAL(k), () => {
      const [A0, SW] = SCALE, m = 65, dir = (t) => [Math.cos(A0 + SW * t), Math.sin(A0 + SW * t)], arc = (r, wide, style, a, b) => { g.lineCap = 'butt'; ring(m, m, r, wide, style, A0 + SW * a, A0 + SW * b); g.lineCap = 'round'; };
      plain(0, 0, 130, 130, 0, '#0a0b0d');
      const white = lit ? '#f2dcc2' : '#e6e8ea';
      arc(36, 1.6, lit ? '#a8591c' : '#d06a1c', 0, 1); arc(60, 1.6, '#7d838c', 0, 1);
      if (red) arc(56, 8, lit ? '#d3261a' : '#c4211c', red, 1);
      for (let i = 0; i <= 16; i++) { const [x, y] = dir(i / 16), r = i % 8 ? i % 4 ? 54 : 50 : 46; path(white, i % 4 ? 1.6 : 3.4, [m + x * r, m + y * r], [m + x * 59, m + y * 59]); }
      numbers.forEach((s, i) => { const [x, y] = dir(i / 2), r = i === 1 ? 33 : 35; text(s, m + x * r, m + y * r + (i === 1 ? 2 : -5), 18, white, 700); });
      text(name, m, 111, 13, hot, 700); text(unit, m, 92, 10, lit ? '#8a6a44' : '#8b9096');
    }));
    // Scales round the three climate knobs: warmth, fan, direction of the air.
    for (let k = 0; k < 3; k++) at(CLIMATE(k), () => {
      plain(0, 0, 84, 84, 0, '#101113');
      for (let i = 0; i <= 12; i++) { const a = Math.PI * (0.8 + 1.4 * i / 12), x = Math.cos(a), y = Math.sin(a), on = k ? ink : i < 5 ? '#4aa8ff' : i > 7 ? '#ff5a3c' : ink; path(on, k === 1 ? 1 + i * 0.28 : 2.2, [42 + x * 34, 42 + y * 34], [42 + x * 39.5, 42 + y * 39.5]); }
      text(['TEMP', 'FAN', 'AIR'][k], 42, 77, 11, ink);
    });
    at(NAMES, (w, h) => { plain(0, 0, w, h, 0, '#17181b'); ['PUMP', 'FAN', 'LINE', 'N2O'].forEach((s, k) => { text(s, 72 + k * 46, 8, 11, k === 3 ? hot : ink, 700); box(68 + k * 46, 29, 8, 3, 1, lit ? (k === 3 ? '#ff4a30' : '#ff9a4a') : '#50545a'); }); });
    at(START, () => { plain(0, 0, 56, 56, 0, '#a3170f'); ring(28, 28, 24, 2, lit ? '#ff6a3a' : '#e8e2dc'); text('START', 28, 34, 13, lit ? '#ffd2bc' : '#fff', 800); ring(28, 21, 5, 1.8, lit ? '#ffd2bc' : '#fff', -1.1, Math.PI + 1.1); path(lit ? '#ffd2bc' : '#fff', 1.8, [28, 12], [28, 19]); });
    at(LIGHTS, () => { // off, side lamp, main lamp
      plain(0, 0, 84, 84, 0, '#101113');
      for (const [k, a] of [-2.2, -Math.PI / 2, -0.94].entries()) { const x = 42 + Math.cos(a) * 33, y = 42 + Math.sin(a) * 33; if (!k) { ring(x, y, 4, 2, ink); continue; } g.fillStyle = ink; g.beginPath(); g.arc(x, y, k + 1.6, 0, 7); g.fill(); for (let i = 0; i < 6; i++) { const b = i / 6 * Math.PI * 2; path(ink, 1.6, [x + Math.cos(b) * 5.4, y + Math.sin(b) * 5.4], [x + Math.cos(b) * 7.6, y + Math.sin(b) * 7.6]); } }
    });
    at(KEYS, () => { for (const k of [0, 1]) { plain(k * 48, 0, 48, 48, 0, '#2b2d31'); if (k) { path(ink, 3, [62, 34], [68, 16], [80, 16], [86, 34], [62, 34]); path(hot, 3, [90, 14], [56, 36]); } else { path(ink, 2.6, [12, 16], [36, 16]); path(ink, 2.6, [14, 32], [20, 26], [26, 34], [34, 25]); } } }); // drift aid off, valves of the exhaust
    box(...LAMP, 0, lit ? '#ff6a1e' : '#e4591c');
    g.restore();
  }
  return c;
}

/** Lays the piece `rect` of the picture on a part that faces -z, w x h m large around (cx, cy). */
function printed(g, [x, y, a, b], w, h, cx = 0, cy = 0) {
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (x + a * (0.5 - (p.getX(i) - cx) / w)) / ART[0], 1 - (y + b * (0.5 - (p.getY(i) - cy) / h)) / ART[1]);
  return g;
}

/** Turned part [radius, height]; `toFace` lets it look at the driver (-z), its height counts towards him. */
const turned = (pts, n = 32) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), n);
const toFace = (g) => g.rotateX(-Math.PI / 2);

/**
 * Adds everything between the windscreen and the front seats; same call and result as gtCabin().
 */
export function muscleCabin({ B, seat, gauge, faceW, wide, uv, surface, glassZ, pivot }) {
  const { dashTop: T, dashRear: R, floor, side, seatZ, belt, consoleH, wheel } = seat, yTop = floor + consoleH, HX = wheel.x;
  const V = (x, y, z) => new THREE.Vector3(x, y, z), still = new THREE.Matrix4(), toDriver = (n) => n.z < 0;
  const { own, mesh, picture } = ownParts(), prints = new Bucket();
  const place = (x, y, z, rx = 0, ry = 0) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')), V(1, 1, 1));
  /** Brushed metal with its lines along x, or along z. */
  const brushed = (g, along = 'x') => { uv(g); if (along === 'z') { const a = g.attributes.uv; for (let i = 0; i < a.count; i++) a.setXY(i, a.getY(i), a.getX(i)); } return g; };
  /** Moulding through the places `xs` with the section `pts` [z, y] from (R, T); `least(x)`: how far back it stays at x, m behind R. */
  const strip = (bucket, pts, xs, least = () => -1) => B[bucket].add(uv(surface(xs.length - 1, pts.length - 1, (u, v, o) => { const [z, y] = pts[Math.round(v * (pts.length - 1))], x = xs[Math.round(u * (xs.length - 1))]; o.set(x, T + y, R + Math.max(z, least(x))); }, toDriver)));
  const steps = (a, b, n) => Array.from({ length: n + 1 }, (_, k) => a + (b - a) * k / n);

  // --- dash: suede on top up to the defroster slots, a thick leather roll sewn to it in orange, a hollow band with brushed plates ---
  const EDGE = 0.034, topAt = (x, v) => { const z0 = R + EDGE; return [x, T - 0.015 + 0.007 * Math.sin(Math.PI * Math.min(1, v * 1.1)) - (0.007 + 0.014 * smooth(0.3, 0.62, Math.abs(x))) * v * v, z0 + (glassZ(Math.abs(x)) - z0) * v]; };
  /** Share of the way to the glass at `d` m before it; never less than nothing in the corners, where the glass comes close. */
  const before = (x, d) => Math.max(0, 1 - d / Math.max(0.03, glassZ(Math.abs(x)) - R - EDGE)), over = (x, d, h) => { const p = topAt(x, before(x, d)); p[1] += h; return p; };
  const half = wide + 0.005, slots = 0.085;
  B.suede.add(uv(surface(48, 9, (u, v, o) => { const x = (u * 2 - 1) * half; o.set(...topAt(x, v * before(x, slots))); }, (n) => n.y > 0)));
  B.panel.add(uv(surface(48, 4, (u, v, o) => o.set(...over((u * 2 - 1) * half, slots * (1 - v), 0.0004 + 0.0012 * Math.min(1, v * 4))), (n) => n.y > 0)));
  for (const [a, b] of [[0.62, 0.33], [0.29, 0.02], [-0.02, -0.29], [-0.33, -0.62]]) {
    B.black.add(surface(12, 1, (u, v, o) => o.set(...over(a + (b - a) * u, 0.052 - 0.022 * v, 0.0021)), (n) => n.y > 0));
    for (const d of [0.053, 0.029]) B.dark.add(proSweep(12, 4, (i, k) => { const [x, y, z] = over(a + (b - a) * i / 11, d, 0.0016); return [x, y + [0.0024, 0.0024, -0.001, -0.001][k], z + [0.0014, -0.0014, -0.0024, 0.0024][k]]; }));
    for (let k = 1; k < 22; k++) { const [x, y, z] = over(a + (b - a) * k / 22, 0.041, 0.0024); B.dark.add(new THREE.BoxGeometry(0.0022, 0.002, 0.022).translate(x, y, z)); }
  }
  screenShroud(B, seat, (x) => topAt(x, 1).slice(1), half, 0.055, 0.12);
  const hidden = 0.149, room = (x) => (Math.abs(x - HX) < hidden ? 0.014 : -1), wall = [HX - hidden - 0.0005, HX - hidden + 0.0005, HX, HX + hidden - 0.0005, HX + hidden + 0.0005]; // room for the barrels
  const all = [...steps(-half, wall[0], 30), ...wall.slice(1, 4), ...steps(wall[4], half, 10)];
  strip('dash', [[0.037, -0.0155], [0.03, -0.0142], [0.02, -0.0118], [0.008, -0.0122], [-0.005, -0.0162], [-0.0145, -0.024], [-0.0195, -0.0345], [-0.0185, -0.0455], [-0.012, -0.0535], [-0.001, -0.0572], [0.0105, -0.0576]], all, room);
  B.seam.add(seamLine(line(150, (t) => [half * (1 - 2 * t), T - 0.0141, R + 0.0345]), () => V(0, 1, 0), { twin: true, width: 0.0135, lift: 0.0014 }));
  for (const xs of [steps(-half, -0.12, 20), steps(0.119, half, 16)]) strip('panel', [[0.0098, -0.056], [0.0098, -0.118]], xs, room);
  /** Brushed plate in the band from x0 to x1, with a bright line above it and a screw at each end. */
  const plate = (x0, x1) => {
    const w = x0 - x1, x = (x0 + x1) / 2;
    B.black.add(keyCap(w + 0.004, 0.049, 0.001, 0.0004).translate(x, T - 0.0875, R + 0.0099));
    B.metal.add(brushed(keyCap(w, 0.045, 0.0055, 0.0018)).translate(x, T - 0.0875, R + 0.0099));
    for (const e of [x0 - 0.011, x1 + 0.011]) for (const y of [0.0135, -0.0135]) screw(B, still, e, T - 0.0875 + y, R + 0.0044, 0.0028);
  };
  const VENT = [0.0305, wide - 0.066, T - 0.0935];
  plate(-0.142, -VENT[1] + 0.045); plate(VENT[1] - 0.045, HX + 0.163);
  for (const s of [1, -1]) roundVent(B, new THREE.Matrix4().makeTranslation(s * VENT[1], VENT[2], R - 0.011).multiply(place(0, 0, 0, 0.1, s * 0.12)), VENT[0]);
  // Under the passenger's band: a padded lid with a sewn edge in a dark gap, a pull with a lock.
  const lower = [[0.0098, -0.1165], [0.003, -0.119], [-0.0065, -0.1225], [-0.0105, -0.13], [-0.0115, -0.142], [-0.0105, -0.185], [-0.005, -0.208], [0.006, -0.226], [0.024, -0.241], [0.06, -0.256], [0.14, -0.27]];
  strip('panel', lower, steps(-half, -0.12, 26));
  const lid = [-0.15, -wide + 0.03], puff = (u, v) => 0.0075 * Math.min(1, Math.min(u, 1 - u) * 14, Math.min(v, 1 - v) * 7) ** 0.5, onLid = (x, v, off) => { const y = -0.1335 - 0.066 * v; let k = 1; while (k < lower.length - 1 && lower[k][1] > y) k++; const [a, b] = [lower[k - 1], lower[k]]; return [x, T + y, R + a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) - off]; };
  B.black.add(surface(20, 6, (u, v, o) => o.set(...onLid(lid[0] + 0.004 + (lid[1] - lid[0] - 0.008) * u, -0.05 + 1.1 * v, 0.0008)), toDriver));
  B.dash.add(uv(surface(26, 12, (u, v, o) => o.set(...onLid(lid[0] + (lid[1] - lid[0]) * u, v, 0.0005 + puff(u, v))), toDriver)));
  const hem = [[0.018, 0.13], [0.982, 0.13], [0.982, 0.87], [0.018, 0.87]].flatMap(([u, v], k, q) => { const [a, b] = q[(k + 1) % 4]; return line(k % 2 ? 8 : 60, (t) => { const p = u + (a - u) * t, w = v + (b - v) * t; return onLid(lid[0] + (lid[1] - lid[0]) * p, w, 0.0002 + puff(p, w)); }).slice(0, -1); });
  B.seam.add(seamLine(hem, () => V(0, 0, -1), { closed: true, width: 0.0046 }));
  const gx = lid[0] - 0.13;
  B.metal.add(brushed(keyCap(0.092, 0.017, 0.0035, 0.0012)).translate(...onLid(gx, 0.3, 0.0068)));
  B.black.add(keyCap(0.05, 0.009, 0.0008, 0.0003).translate(...onLid(gx - 0.012, 0.3, 0.0103)));
  B.metal.add(toFace(turned([[0.0056, 0], [0.0056, 0.0026], [0.0046, 0.0036], [0.0001, 0.0036]], 20)).translate(...onLid(gx + 0.034, 0.3, 0.0098)));
  B.black.add(keyCap(0.0011, 0.005, 0.0004, 0.0001).translate(...onLid(gx + 0.034, 0.3, 0.0135)));
  // Knee panel behind the wheel: it lies back, so that knuckles on the lower rim pass; joints, screws.
  const knee = [[0.0098, -0.1165], [0.013, -0.1195], [0.022, -0.128], [0.028, -0.14], [0.035, -0.162], [0.047, -0.192], [0.071, -0.228], [0.11, -0.254], [0.2, -0.272]];
  strip('panel', knee, steps(0.119, half, 24));
  const onKnee = (x, y, d = 0) => { let k = 1; while (k < knee.length - 1 && knee[k][1] > y) k++; const [a, b] = [knee[k - 1], knee[k]]; return V(x, T + y, R + a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) - d); };
  for (const x of [HX - 0.13, HX + 0.18]) {
    B.black.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line(8, (t) => onKnee(x, -0.122 - 0.13 * t).toArray())), 12, 0.0013, 4));
    for (const y of [-0.136, -0.205]) screw(B, still, ...onKnee(x + (x < HX ? 0.014 : -0.014), y, 0.0004).toArray());
  }
  // Rotary switch of the lamps beside the wheel.
  const lamps = V(HX + 0.196, T - 0.0875, R + 0.0044), atLamps = (g) => g.translate(lamps.x, lamps.y, lamps.z);
  B.metal.add(atLamps(toFace(turned([[0.0208, -0.001], [0.0208, 0.0022], [0.0196, 0.0032], [0.0186, 0.0026]], 40))));
  prints.add(atLamps(printed(new THREE.CircleGeometry(0.0188, 32).rotateY(Math.PI), LIGHTS, 0.0384, 0.0384).translate(0, 0, -0.0026)));
  B.dark.add(atLamps(toFace(ribbed([[0.0112, 0.0026], [0.0112, 0.0125], [0.0096, 0.0146], [0.0001, 0.0146]], 22, 0.0006, 0.01))));
  B.mirror.add(atLamps(new THREE.BoxGeometry(0.0016, 0.0085, 0.0005).translate(0, 0.0056, -0.0148)));

  // --- instruments: each of the big dials deep in its own barrel, a bright ring at its mouth, sewn leather around it ---
  const on = (g) => g.applyMatrix4(gauge.matrix), N = 48;
  /** Point at angle a on the barrel of side s: radius, how far toward the driver at the top of the mouth, how far down. The mouth is cut on a slant, below there is room for the fingers. */
  const onBarrel = (s, a, r, d, low = 0) => [s * 0.07 + Math.cos(a) * r, Math.sin(a) * r - low, -d * (d > 0 ? 0.56 + 6 * Math.sin(a) * r : 1)];
  const barrel = (s, rows, facing) => on(hoops(rows.map((q) => (j) => onBarrel(s, j / N * Math.PI * 2, ...q)), N, facing));
  for (const s of [1, -1]) {
    B.dark.add(barrel(s, [[0.0664, 0.0585], [0.0655, 0.055], [0.0652, 0.047], [0.0632, 0.0465], [0.0628, 0.034], [0.0608, 0.0335], [0.0603, 0.02], [0.0585, 0.0195], [0.058, -0.002]], (n) => n.y < 0));
    B.metal.add(barrel(s, [[0.0656, 0.057], [0.0658, 0.0615], [0.0672, 0.0642], [0.0692, 0.0642], [0.0707, 0.0615], [0.0709, 0.054]], toDriver));
    B.dash.add(uv(barrel(s, [[0.0704, 0.0585], [0.073, 0.0605], [0.0765, 0.0585], [0.0788, 0.0525], [0.08, 0.042], [0.08, 0.02], [0.079, -0.02, 0.003], [0.075, -0.06, 0.009], [0.067, -0.1, 0.017], [0.052, -0.14, 0.026], [0.03, -0.165, 0.034]], (n) => n.y > 0)));
    const crown = (t) => Math.PI * (s > 0 ? 0.03 + 0.8 * t : 0.17 + 0.8 * t);
    B.seam.add(on(seamLine(line(44, (t) => onBarrel(s, crown(t), 0.0803, 0.034)), (i) => V(Math.cos(crown(i / 44)), Math.sin(crown(i / 44)), 0), { twin: true, width: 0.0115 })));
  }
  // What the barrels stand in.
  B.panel.add(uv(roundBox(hidden * 2 + 0.004, 0.135, 0.03, 0.01, 2).translate(HX, T - 0.072, R + 0.029)));
  // The small dials: a bullet each on the roll, one beside either barrel, turned to the eye.
  const needle = (r) => { const s = new THREE.Shape([[0.2 * r, -0.0011], [0.2 * r, 0.0011], [-0.86 * r, 0.0003], [-0.86 * r, -0.0003]].map(([x, y]) => new THREE.Vector2(x, y))); return new THREE.ShapeGeometry(s, 1).rotateX(Math.PI); };
  const pods = [1, -1].map((s) => place(HX + s * 0.213, T + 0.0075, R - 0.05, 0.2, s * 0.3)), rd = 0.0262, [A0, SW] = SCALE;
  const hands = pods.map((pod, k) => {
    const put = (g) => g.applyMatrix4(pod);
    B.dash.add(uv(put(toFace(turned([[0.0001, -0.081], [rd - 0.014, -0.074], [rd - 0.0035, -0.06], [rd + 0.0055, -0.04], [rd + 0.0098, -0.018], [rd + 0.0108, 0.002], [rd + 0.0104, 0.0115], [rd + 0.0088, 0.016], [rd + 0.0062, 0.0172], [rd + 0.0044, 0.0155]], 40)))));
    B.metal.add(put(toFace(turned([[rd + 0.0052, 0.0135], [rd + 0.0051, 0.018], [rd + 0.0038, 0.0198], [rd + 0.0022, 0.0198], [rd + 0.0008, 0.0182], [rd + 0.0004, 0.0145]], 48))));
    B.dark.add(put(toFace(turned([[rd + 0.0007, 0.0165], [rd + 0.0004, 0.009], [rd - 0.0003, 0.0085], [rd - 0.0006, 0]], 40))));
    prints.add(put(printed(new THREE.CircleGeometry(rd, 44).rotateY(Math.PI), DIAL(k), rd * 2.05, rd * 2.05)));
    B.dark.add(put(toFace(turned([[0.0046, 0.001], [0.0046, 0.0036], [0.0034, 0.0046], [0.0001, 0.0046]], 20))));
    const m = mesh(needle(rd), new THREE.MeshBasicMaterial({ color: '#ff6a1e', toneMapped: false }));
    m.applyMatrix4(new THREE.Matrix4().multiplyMatrices(pod, new THREE.Matrix4().makeTranslation(0, 0, -0.0028)));
    return { m, upright: m.quaternion.clone() };
  });
  // Stalks on the steering column, with bright collars: out from under the barrels, seen between them and the spokes.
  for (const s of [1, -1]) {
    const root = V(HX + s * 0.036, T - 0.136, R + 0.018), tip = V(HX + s * 0.142, T - 0.109, R - 0.014), spin = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), tip.clone().sub(root).normalize());
    const put = (g, t) => g.applyQuaternion(spin).translate(...root.clone().lerp(tip, t).toArray());
    B.dark.add(put(new THREE.CylinderGeometry(0.0046, 0.006, 0.098, 12), 0.42));
    B.dark.add(put(roundBox(0.013, 0.036, 0.017, 0.0055, 2), 0.95));
    B.metal.add(put(new THREE.CylinderGeometry(0.0066, 0.0066, 0.003, 14), 0.75));
  }

  // --- centre stack, turned to the driver: two round vents, screen between two knobs, climate, a row of toggles, all in one frame ---
  const stack = place(0, T - 0.049, R + 0.0015, 0.12, -0.18), at = (g) => g.applyMatrix4(stack), SW2 = 0.112, L = (T - 0.049 - yTop) / Math.cos(0.12) + 0.006;
  const put = (bucket, g) => B[bucket].add(at(g)), show = (g) => prints.add(at(g));
  put('panel', uv(roundBox(SW2 * 2, L + 0.02, 0.13, 0.006, 2)).translate(0, -L / 2 + 0.004, 0.065));
  B.panel.add(uv(roundBox(0.25, T - 0.066 - yTop, 0.24, 0.006, 1).translate(0, (T - 0.066 + yTop) / 2 - 0.01, R + 0.136))); // closes the tunnel behind it
  for (const s of [1, -1]) {
    const rail = [[-0.008, 0.004], [-0.0062, -0.008], [-0.002, -0.0125], [0.004, -0.0125], [0.0085, -0.0085], [0.0105, 0.002], [0.0105, 0.13], [-0.008, 0.13]];
    const DOWN = [0, 0.001, 0.004, 0.009, 0.016, 0.024, 0.06, 0.12, L - 0.012]; // the upper end is round and runs in under the roll
    put('dash', uv(proSweep(DOWN.length, rail.length, (i, j) => { const q = Math.max(0, 1 - DOWN[i] / 0.024); return [s * (SW2 + rail[j][0]), -0.008 - DOWN[i], Math.max(rail[j][1], rail[j][1] + 0.022 * (1 - Math.sqrt(1 - q * q)))]; })));
    B.seam.add(seamLine(line(50, (t) => [s * (SW2 + 0.001), -0.024 - (L - 0.036) * t, -0.0129]), () => V(0, 0, -1), { width: 0.0046 }).applyMatrix4(stack));
    roundVent(B, new THREE.Matrix4().multiplyMatrices(stack, place(s * 0.0505, -0.0475, -0.001, 0.05, -s * 0.06)), 0.0345);
  }
  // Screen in a glossy frame, a knob on either side.
  const sy = -0.123, frame = (w, h, r) => (grow, z) => (j) => { const c = Math.floor(j / 6), a = (j % 6 / 5 + c) * Math.PI / 2, sx = c === 0 || c === 3 ? 1 : -1, up = c < 2 ? 1 : -1, q = r + grow; return [sx * (w / 2 - r) + Math.cos(a) * q, up * (h / 2 - r) + Math.sin(a) * q, z]; };
  /** Rounded frame around (0, y) of the stack, `wide` m across, `high` m out of it. */
  const bezel = (bucket, w, h, r, y, thick, high) => { const f = frame(w, h, r), rows = [f(0, 0.001), f(0, -high + 0.0008), f(0.0008, -high), f(thick - 0.0008, -high), f(thick, -high + 0.0008), f(thick, 0.001)]; put(bucket, hoops(rows, 24, toDriver).translate(0, y, 0)); };
  put('black', keyCap(0.192, 0.066, 0.0008, 0.0003).translate(0, sy, 0));
  put('dark', keyCap(0.19, 0.0635, 0.0055, 0.0018).translate(0, sy, 0));
  bezel('metal', 0.19, 0.0635, 0.004, sy, 0.0026, 0.0062);
  show(printed(keyCap(0.1255, 0.0587, 0.0004, 0.0001), SCREEN, 0.1255, 0.0587).translate(0, sy, -0.0056));
  /** Turning knob on the stack: ribbed, with a bright ring at its foot, a bright cap and a mark. */
  const knob = (x, y, z, r, h, turn) => {
    const k = (g) => g.rotateZ(turn).translate(x, y, z);
    put('metal', k(toFace(turned([[r + 0.0026, 0], [r + 0.0026, 0.002], [r + 0.0012, 0.0032], [r, 0.0032]], 36))));
    put('dark', k(toFace(ribbed([[r, 0.001], [r * 0.95, h - 0.0018], [r * 0.86, h]], 26, 0.0007, r * 0.9))));
    put('metal', k(toFace(turned([[r * 0.86, h - 0.0003], [r * 0.82, h + 0.0009], [r * 0.7, h + 0.0009], [r * 0.64, h + 0.0002], [0.0001, h + 0.0002]], 32))));
    put('accent', k(new THREE.BoxGeometry(0.0016, r * 0.5, 0.0006).translate(0, r * 0.52, -h - 0.0009)));
  };
  for (const s of [1, -1]) knob(s * 0.0782, sy + 0.0125, -0.0055, 0.0098, 0.0125, s * 0.6);
  for (const s of [1, -1]) for (const k of [0, 1]) { put('black', keyCap(0.0205, 0.0098, 0.0006, 0.0002).translate(s * 0.0782, sy - 0.0098 - k * 0.0112, -0.0055)); put('panel', keyCap(0.0185, 0.0078, 0.0026, 0.0008).translate(s * 0.0782, sy - 0.0098 - k * 0.0112, -0.0055)); }
  // Climate: three knobs over printed scales.
  const ky = -0.181;
  for (const k of [0, 1, 2]) {
    const x = (1 - k) * 0.0635;
    show(printed(toFace(turned([[0.0262, 0.0012], [0.0001, 0.0012]], 40)), CLIMATE(k), 0.0535, 0.0535).translate(x, ky, 0));
    put('metal', toFace(turned([[0.0278, 0], [0.0278, 0.0018], [0.0268, 0.0026], [0.0259, 0.0022], [0.0259, 0.001]], 44)).translate(x, ky, 0));
    knob(x, ky, -0.0012, 0.0158, 0.0165, [0.75, -0.35, 0.2][k]);
  }
  // Toggles on a brushed plate: round button for the engine, three bare levers, a fourth under a red cap.
  const ty = -0.2295, tx = (k) => 0.0355 - k * 0.0352;
  put('black', keyCap(0.198, 0.0375, 0.0008, 0.0003).translate(0, ty, 0));
  put('metal', brushed(keyCap(0.196, 0.0355, 0.004, 0.0014)).translate(0, ty, 0));
  show(printed(keyCap(0.188, 0.026, 0.0006, 0.0001), NAMES, 0.188, 0.026).translate(0, ty, -0.0037));
  show(printed(toFace(turned([[0.0122, 0], [0.0122, 0.0062], [0.0112, 0.0074], [0.0001, 0.0068]], 32)), START, 0.0246, 0.0246).translate(0.0752, ty, -0.004));
  put('metal', toFace(turned([[0.0158, 0], [0.0158, 0.0034], [0.0146, 0.0048], [0.0128, 0.0042], [0.0124, 0.001]], 36)).translate(0.0752, ty, -0.004));
  for (const k of [0, 1, 2, 3]) {
    const x = tx(k), y = ty - 0.0012, up = [1, 1, -1, -1][k];
    put('metal', toFace(turned([[0.0062, 0.0003], [0.0062, 0.0028], [0.0054, 0.0034]], 6)).translate(x, y, -0.004));
    put('metal', toFace(turned([[0.0042, 0.003], [0.0042, 0.0062], [0.003, 0.0072]], 16)).translate(x, y, -0.004));
    if (k < 3) put('mirror', toFace(turned([[0.0014, 0], [0.0017, 0.009], [0.0026, 0.0165], [0.0025, 0.0185], [0.0014, 0.0198], [0.0001, 0.02]], 14)).rotateX(up * 0.42).translate(x, y, -0.009));
    else put('accent', roundBox(0.0125, 0.0235, 0.012, 0.0028, 2).rotateX(0.18).translate(x, y - 0.0015, -0.0125));
  }

  // --- console: leather rails, between them a brushed plate with the lever, wells for cups, two keys and the slot of the hand brake ---
  const z0 = R + 0.03, z1 = seatZ - 0.1, PZ = seatZ + 0.268, w = (z) => 0.098 + 0.072 * smooth(seatZ + 0.4, seatZ + 0.462, z), deep = (z) => 0.004 + 0.04 * smooth(PZ - 0.03, PZ - 0.012, z);
  const cut = [0, 0.16, 0.24, 0.3, 0.35, 0.39, 0.405, 0.42, 0.435, 0.45, 0.47, 0.5, 0.535, 0.55, 0.57, 0.6, 0.7, 1].map((t) => z0 + (z1 - z0) * t);
  B.dash.add(uv(loftRings(cut.length, 20, (i, j) => {
    const z = cut[i], a = w(z), low = deep(z), h = [[0, -consoleH], [0, -0.05], [-0.0006, -0.016], [-0.005, -0.0015], [-0.011, 0.0045], [-0.0175, 0.0045], [-0.0225, 0.0005], [-0.0235, -0.005], [-0.0235, -low], [-0.024, -low - 0.0005]], q = h[j < 10 ? j : 19 - j];
    return [(j < 10 ? 1 : -1) * (a + q[0]), yTop + q[1], z];
  })));
  for (const s of [1, -1]) B.seam.add(seamLine(line(120, (t) => { const z = z0 - 0.06 + (PZ - 0.02 - z0 + 0.06) * t; return [s * (w(z) - 0.0142), yTop + 0.005, z]; }), () => V(0, 1, 0), { width: 0.0046 }));
  const g0 = V(-0.028, yTop + 0.003, seatZ + 0.6), CUPS = [seatZ + 0.412 - 0.026, seatZ + 0.312], cup = 0.034;
  const plan = new THREE.Shape(), edge = [...steps(R + 0.01, seatZ + 0.47, 1), ...steps(seatZ + 0.462, seatZ + 0.4, 6), PZ].map((z) => [w(z) - 0.0245, -z]);
  plan.moveTo(...edge[0]); for (const p of edge.slice(1)) plan.lineTo(...p); for (const [x, y] of edge.slice().reverse()) plan.lineTo(-x, y); plan.closePath();
  for (const z of CUPS) { const h = new THREE.Path(); h.absarc(0, -z, cup, 0, Math.PI * 2, true); plan.holes.push(h); }
  const slot = [0.0165, 0.05], hole = new THREE.Path(); hole.moveTo(pivot.x - slot[0], -pivot.z - slot[1]); hole.lineTo(pivot.x - slot[0], -pivot.z + slot[1] - 0.01); hole.lineTo(pivot.x + slot[0] - 0.003, -pivot.z + slot[1] - 0.01); hole.lineTo(pivot.x + slot[0] - 0.003, -pivot.z - slot[1]); hole.closePath(); 
  plan.holes.push(hole);
  B.metal.add(brushed(fine(new THREE.ExtrudeGeometry(plan, { depth: 0.0024, bevelEnabled: true, bevelThickness: 0.0009, bevelSize: 0.0009, bevelSegments: 1, curveSegments: 40 }).rotateX(-Math.PI / 2).translate(0, yTop - 0.0028, 0), 0.04), 'z'));
  for (const z of CUPS) {
    B.dark.add(turned([[cup + 0.0022, 0.0004], [cup + 0.0016, 0.0026], [cup - 0.0006, 0.003], [cup - 0.0016, 0.0016], [cup - 0.002, -0.018], [cup - 0.004, -0.0185], [cup - 0.0045, -0.0375]], 44).translate(0, yTop, z));
    B.metal.add(turned([[cup + 0.0042, 0.0004], [cup + 0.0036, 0.003], [cup + 0.0024, 0.0036], [cup + 0.0012, 0.0028]], 44).translate(0, yTop, z));
    B.black.add(turned([[cup - 0.003, -0.037], [0.0001, -0.037]], 36).translate(0, yTop, z));
    for (const r of [0.012, 0.022]) B.dark.add(new THREE.TorusGeometry(r, 0.0011, 5, 32).rotateX(Math.PI / 2).translate(0, yTop - 0.0365, z));
  }
  // Slot of the hand brake: a dark brush in a bright frame.
  B.black.add(keyCap(slot[0] * 2, slot[1] * 2, 0.001, 0.0004).rotateX(Math.PI / 2).translate(pivot.x, yTop - 0.006, pivot.z));
  for (const s of [1, -1]) B.dark.add(roundBox(0.0085, 0.006, slot[1] * 2 - 0.008, 0.002, 1).translate(pivot.x - 0.0015 + s * 0.0125, yTop - 0.0015, pivot.z + 0.004));
  // Lever: a sewn boot in a square bright frame, the bare shaft, the T-handle.
  const collar = [[0.0555, -0.001], [0.0555, 0.0044], [0.054, 0.0062], [0.0505, 0.0062], [0.049, 0.0046], [0.049, -0.001]], square = (r, j) => { const a = j / 40 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), q = r / (Math.abs(c) ** 5 + Math.abs(s) ** 5) ** 0.2; return [c * q, s * q]; };
  B.metal.add(hoops(collar.map(([r, y]) => (j) => { const [x, z] = square(r, j); return [g0.x + x, yTop + y, g0.z + z * 1.08]; }), 40, (n) => n.y > 0));
  B.black.add(keyCap(0.1, 0.108, 0.0008, 0.0002).rotateX(Math.PI / 2).translate(g0.x, yTop + 0.0006, g0.z));
  for (const x of [1, -1]) for (const z of [1, -1]) B.dark.add(new THREE.SphereGeometry(0.0026, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).translate(g0.x + x * 0.0452, yTop + 0.0058, g0.z + z * 0.0488));
  gearBoot(B, uv, V(g0.x, g0.y, g0.z), { bucket: 'suede', width: 0.0355, height: 0.09, pleats: 6 });
  B.metal.add(withStick(turned([[0.0125, -0.006], [0.0128, 0], [0.0112, 0.003], [0.0088, 0.0045], [0.0088, 0.03], [0.0078, 0.034], [0.0078, 0.075]], 24).rotateX(-0.2).translate(g0.x, g0.y + 0.09, g0.z - 0.017)));
  B.metal.add(withStick(proSweep(13, 20, (i, j) => { // T-handle: a bar that swells in the middle
    const t = i / 12 * 2 - 1, r = 0.0135 * Math.sqrt(Math.max(0.02, 1 - Math.abs(t) ** 9)) * (1 + 0.22 * (1 - t * t)), a = j / 20 * Math.PI * 2;
    return [g0.x + t * 0.042, g0.y + 0.17 + Math.sin(a) * r, g0.z - 0.033 + Math.cos(a) * r * 1.15];
  })));
  B.accent.add(withStick(new THREE.CylinderGeometry(0.006, 0.006, 0.004, 20).rotateZ(Math.PI / 2).translate(g0.x + 0.042, g0.y + 0.17, g0.z - 0.033)));
  // Two keys behind the boot, on the passenger's side of the hand brake.
  for (const k of [0, 1]) {
    const x = 0.048 - k * 0.043, z = pivot.z + 0.018;
    B.black.add(keyCap(0.04, 0.03, 0.0006, 0.0002).rotateX(Math.PI / 2).translate(x, yTop + 0.0004, z));
    prints.add(printed(keyCap(0.037, 0.027, 0.0055, 0.0016), [KEYS[0] + (1 - k) * 48, KEYS[1], 48, 48], 0.037, 0.037).rotateX(Math.PI / 2 + 0.1).translate(x, yTop + 0.0006, z));
  }
  // Padded arm rest with a box seam on its lid.
  const AZ = [PZ - 0.012, seatZ - 0.11], arm = (i) => { const t = i / 15, e = Math.sqrt(Math.max(0, 1 - (Math.max(0, Math.abs(t - 0.5) - 0.43) / 0.072) ** 2)); return [AZ[0] + (AZ[1] - AZ[0]) * t, e]; };
  const AS = [[0.074, -0.02], [0.0865, 0.002], [0.09, 0.018], [0.0885, 0.034], [0.081, 0.0445], [0.068, 0.0495], [0.03, 0.0525]], armRing = [...AS, ...AS.slice().reverse().map(([x, y]) => [-x, y])];
  B.dash.add(uv(loftRings(16, armRing.length, (i, j) => { const [z, e] = arm(i), [x, y] = armRing[j]; return [x * (0.93 + 0.07 * e), yTop + (y > 0 ? y * (0.55 + 0.45 * e) : y), z]; })));
  const box = [[0.066, AZ[0] - 0.03], [0.066, AZ[1] + 0.03], [-0.066, AZ[1] + 0.03], [-0.066, AZ[0] - 0.03]];
  B.seam.add(seamLine(box.flatMap(([x, z], k) => { const [a, b] = box[(k + 1) % 4]; return line(k % 2 ? 24 : 50, (t) => { const q = x + (a - x) * t; return [q, yTop + 0.0499 + 0.003 * smooth(0.068, 0.03, Math.abs(q)), z + (b - z) * t]; }).slice(0, -1); }), () => V(0, 1, 0), { closed: true, twin: true, width: 0.011 }));
  B.metal.add(brushed(roundBox(0.044, 0.009, 0.007, 0.0025, 2)).translate(0, yTop + 0.018, AZ[0] + 0.0015));
  pedals(B, floor, R);

  // --- door cards: sewn leather roll at the sill, suede with a bright blade under it, padded arm rest with a pull, pocket, speaker ---
  const zF = R + 0.1, zB = seatZ - 0.5, span = zF - zB, climb = (z) => 0.1 * ((z - zB) / span - 0.5); // everything climbs to the front
  const reach = (z) => smooth(zB - 0.02, zB + 0.18, z) * (1 - smooth(zF - 0.3, zF - 0.1, z));
  const card = (h, z) => {
    const q = h - climb(z), rest = smooth(0.4, 0.51, q) * (1 - smooth(0.575, 0.612, q)) * reach(z);
    return 0.012 + 0.027 * smooth(0.862, 0.902, h) - 0.024 * smooth(0.965, 1, h) + 0.055 * rest + 0.017 * (1 - smooth(0.3, 0.36, q)) + 0.004 * smooth(0.355, 0.38, q) * (1 - smooth(0.6, 0.63, q));
  };
  for (const s of [1, -1]) {
    const { x, skin, H } = doorSkin({ seat, surface, s, card }), y = (h) => floor + H * h, inward = () => V(-s, 0, 0);
    B.dash.add(uv(skin(0.33, 1, zB, zF, 0, 34, 54))); B.panel.add(uv(skin(0, 0.33, zB, zF, 0, 14, 8)));
    const za = zB + 0.05, zb = zF - 0.06, on2 = (q, z, off) => { const h = Math.min(0.852, q + climb(z)); return [x(h, z, off), y(h), z]; };
    // Suede, a little padded, between a sewn edge above and a blade of brushed metal below.
    B.suede.add(uv(surface(26, 10, (u, v, o) => { const z = za + (zb - za) * u, e = Math.min(1, Math.min(v, 1 - v) * 9, Math.min(u, 1 - u) * 26) ** 0.5; o.set(...on2(0.655 + 0.15 * v, z, 0.0003 + 0.0045 * e)); }, (n) => n.x * s < 0)));
    B.seam.add(seamLine(line(70, (t) => on2(0.795, za + 0.012 + (zb - za - 0.024) * t, 0.0042)), inward, { width: 0.0046 }));
    B.seam.add(seamLine(line(80, (t) => { const z = zB + 0.02 + (span - 0.04) * t; return [x(0.905, z, 0.0008), y(0.905), z]; }), () => V(-s, 0.6, 0), { twin: true, width: 0.0125 }));
    B.metal.add(brushed(proSweep(26, 6, (i, k) => { const t = i / 25, z = za + (zb - za) * t, b = 0.0035 + 0.008 * smooth(0.1, 0.95, t), p = on2(0.632, z, [-0.001, 0.0042, 0.0062, 0.0062, 0.0042, -0.001][k]); p[1] += [1, 1, 0.75, -0.75, -1, -1][k] * b; return p; }), 'z'));
    // Pull: a bowed bar of metal on two feet in front of the suede.
    const hz = seatZ + 0.33, bar = (t) => { const z = hz - 0.07 + 0.2 * t, p = on2(0.725 + 0.012 * t, z, 0.012 + 0.024 * Math.sin(Math.PI * t) ** 0.6); return p; };
    B.metal.add(proSweep(20, 10, (i, j) => { const a = j / 10 * Math.PI * 2, p = bar(i / 19); return [p[0] + Math.cos(a) * 0.0055, p[1] + Math.sin(a) * 0.0105, p[2]]; }));
    for (const t of [0.045, 0.955]) { const p = bar(t); B.dark.add(new THREE.CylinderGeometry(0.0125, 0.0145, 0.014, 20).rotateZ(s * Math.PI / 2).translate(p[0] + s * 0.004, p[1], p[2])); }
    // Opener in a bright shell in front of it.
    const oz = seatZ + 0.53, op = on2(0.735, oz, 0.0035), lean = (g) => g.rotateX(-0.08).translate(...op);
    B.metal.add(lean(keyCap(0.1, 0.047, 0.004, 0.0015).rotateY(s * Math.PI / 2)));
    B.black.add(lean(keyCap(0.09, 0.037, 0.0007, 0.0003).rotateY(s * Math.PI / 2).translate(-s * 0.0042, 0, 0)));
    B.metal.add(lean(proSweep(8, 8, (i, j) => { const t = i / 7, q = j / 8 * Math.PI * 2; return [-s * (0.0065 + 0.008 * smooth(0, 0.7, t)) + Math.cos(q) * 0.0022, Math.sin(q) * 0.0115, 0.038 - 0.06 * t]; })));
    // Arm rest: seam along its edge, a hollow for the hand, a plate with the window keys.
    const ra = zB + 0.13, rb = zF - 0.24;
    B.seam.add(seamLine(line(56, (t) => { const z = ra + (rb - ra) * t; return on2(0.553, z, 0.0006); }), () => V(-s, 0.35, 0), { width: 0.0046 }));
    const kz = seatZ + 0.36, kp = [x(0.62 + climb(kz), kz) - s * 0.029, y(0.592 + climb(kz)), kz], tilt = Math.atan2(0.1 * H, span), lay = (g) => g.rotateX(-tilt).translate(...kp);
    B.metal.add(lay(brushed(keyCap(0.04, 0.12, 0.006, 0.0016).rotateX(Math.PI / 2), 'z')));
    for (const k of [0, 1]) { B.black.add(lay(keyCap(0.026, 0.04, 0.0006, 0.0002).rotateX(Math.PI / 2).translate(0, 0.0058, -0.024 + k * 0.048))); B.dark.add(lay(keyCap(0.022, 0.034, 0.0045, 0.0016).rotateX(Math.PI / 2 + 0.12).translate(0, 0.006, -0.024 + k * 0.048))); }
    // Below: speaker in a bright ring, a pocket with a dark mouth and a sewn lip.
    const sz = zF - 0.165, sx = x(0.2, sz, 0.002);
    speaker(B, s, sx, y(0.21), sz, 0.068);
    B.metal.add(new THREE.TorusGeometry(0.0745, 0.0036, 8, 48).rotateY(Math.PI / 2).translate(sx - s * 0.002, y(0.21), sz));
    const pf = zF - 0.31, pb = zB + 0.12, pocket = [[0.04, 0.002], [0.06, 0.02], [0.1, 0.027], [0.24, 0.03], [0.262, 0.032], [0.275, 0.0295], [0.277, 0.023]];
    B.dash.add(uv(surface(14, pocket.length - 1, (u, v, o) => { const [q, d] = pocket[Math.round(v * (pocket.length - 1))], k = Math.min(1, Math.min(u, 1 - u) * 14); o.set(x(0.2, 0) - s * d * (0.05 + 0.95 * k), y(q), pb + (pf - pb) * u); }, (m) => m.x * s < 0)));
    B.black.add(surface(14, 1, (u, v, o) => { const k = Math.min(1, Math.min(u, 1 - u) * 14); o.set(x(0.2, 0) - s * (0.023 * k * v + 0.0008), y(0.274), pb + (pf - pb) * u); }, (m) => m.y > 0));
    B.seam.add(seamLine(line(40, (t) => { const u = 0.08 + 0.84 * t; return [x(0.2, 0) - s * 0.0315, y(0.235), pb + (pf - pb) * u]; }), inward, { width: 0.0046 }));
    B.dark.add(turned([[0.008, 0], [0.0072, 0.003], [0.0036, 0.004], [0.0036, 0.016], [0.0052, 0.019], [0.0052, 0.028], [0.0035, 0.0305], [0.0001, 0.031]], 16).translate(s * (side - 0.03), belt + 0.011, seatZ - 0.06)); // lock pin
  }
  footWalls(B, uv, { top: T - 0.11, floor, side, z: zF + 0.17 });

  picture(prints.build(), print(), { glow: 0.8, roughness: 0.4 });
  const spin = new THREE.Quaternion(), axis = V(0, 0, 1), glow = pods.map((m) => V(0, -0.03, -0.04).applyMatrix4(m)), glass = V(0, sy, -0.05).applyMatrix4(stack), shown = GAUGES.map((d) => d[4]);
  const turn = (k) => hands[k].m.quaternion.copy(hands[k].upright).multiply(spin.setFromAxisAngle(axis, A0 + SW * shown[k]));
  turn(1);
  return {
    ...own,
    stick: { foot: g0, knob: V(g0.x, g0.y + 0.17, g0.z - 0.033), pose: 'tee' },
    lamps: [...glow.map((p) => [p.x, p.y, p.z, 0.07]), [glass.x, glass.y, glass.z, 0.09]],
    update(car, dt) {
      const rpm = Math.min(1, Math.max(0, car.rpm || 0));
      shown[0] += (0.24 + 0.42 * Math.min(1, rpm * 1.6) - shown[0]) * ease(0.06, dt); // the oil pressure follows the revs, the water warms up slowly
      shown[1] += (0.42 + 0.12 * rpm - shown[1]) * ease(0.006, dt);
      turn(0); turn(1);
    },
  };
}

/** Open band through closed rings, rows[i](j) for corner j < m. facing(normal): whether a corner in the middle, a quarter round, looks the right way. */
function hoops(rows, m, facing) {
  const P = [], I = [];
  for (const row of rows) for (let j = 0; j < m; j++) P.push(...row(j));
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + (j + 1) % m; I.push(a, a + m, b, b, a + m, b + m); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setIndex(I);
  g.computeVertexNormals();
  if (!facing(new THREE.Vector3().fromBufferAttribute(g.attributes.normal, (rows.length >> 1) * m + (m >> 2)))) {
    for (let t = 0; t < I.length; t += 3) [I[t + 1], I[t + 2]] = [I[t + 2], I[t + 1]];
    g.setIndex(I);
    g.computeVertexNormals();
  }
  return g;
}

/**
 * Steering wheel in mount space (as gtWheel): a thick rim sewn all the way round in orange, three drilled spokes of brushed metal,
 * a round pad in a bright ring.
 */
export function muscleWheel(W, { rim, tube, dish }) {
  const thick = tube * 1.04, turnedAt = (pts, n, z) => new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), n).rotateX(-Math.PI / 2).translate(0, 0, z);
  W.rim.add(new THREE.TorusGeometry(rim, thick, 24, 120));
  const sew = 0.62, arc = line(150, (t) => { const a = t * Math.PI * 2, r = rim - thick * Math.cos(sew); return [Math.cos(a) * r, Math.sin(a) * r, -thick * Math.sin(sew)]; }).slice(0, -1);
  W.seam.add(seamLine(arc, (i) => new THREE.Vector3(-arc[i].x * 5.4, -arc[i].y * 5.4, -0.6), { twin: true, closed: true, width: 0.0112, lift: 0.0009 }));
  // Spokes: plates from the boss up to the rim, each with four round holes that get smaller, and a clamp at the rim.
  const r0 = 0.036, r1 = rim - thick * 0.4, zHub = dish * 0.55, len = Math.hypot(r1 - r0, zHub), tilt = Math.atan2(zHub, r1 - r0);
  for (const a of [-0.1, Math.PI + 0.1, -Math.PI / 2]) {
    const s = new THREE.Shape(), half = (t) => 0.0125 + 0.0045 * (1 - t) ** 1.5 + 0.004 * smooth(0.8, 1, t);
    s.moveTo(0, -half(0));
    for (let k = 1; k <= 10; k++) s.lineTo(len * k / 10, -half(k / 10));
    for (let k = 10; k >= 0; k--) s.lineTo(len * k / 10, half(k / 10));
    for (const [t, r] of [[0.36, 0.0098], [0.555, 0.0082], [0.72, 0.0068], [0.857, 0.0054]]) { const p = new THREE.Path(); p.absarc(len * t, 0, r, 0, Math.PI * 2, true); s.holes.push(p); }
    W.spoke.add(new THREE.ExtrudeGeometry(s, { depth: 0.0032, bevelEnabled: true, bevelThickness: 0.0011, bevelSize: 0.0012, bevelSegments: 2, curveSegments: 14 }).translate(0, 0, -0.0016).rotateY(tilt).translate(r0, 0, zHub).rotateZ(a));
    W.dark.add(roundBox(0.02, 0.041, 0.012, 0.0055, 2).rotateY(tilt).translate(r1 - 0.006, 0, 0.003).rotateZ(a));
  }
  nitroButtons(W, { arm: 'dark', foot: [0.112, 0, 0.011], wide: 0.02, neck: 0.0105, thick: 0.006, trim: 'spoke' });
  // Boss, the ring with six bolts that holds the spokes, the pad: leather, domed, with a bright ring at its foot.
  W.dark.add(turnedAt([[0.0285, -0.0085], [0.0315, -0.0065], [0.0402, -0.0035]], 40, zHub));
  W.spoke.add(turnedAt([[0.0402, -0.0035], [0.0407, 0.0042], [0.0393, 0.0062], [0.028, 0.0062]], 48, zHub));
  for (let k = 0; k < 6; k++) {
    const a = (k + 0.5) / 6 * Math.PI * 2, x = Math.cos(a) * 0.0362, y = Math.sin(a) * 0.0362;
    W.spoke.add(new THREE.CylinderGeometry(0.0027, 0.0031, 0.003, 12).rotateX(Math.PI / 2).translate(x, y, zHub - 0.0076));
    W.dark.add(new THREE.CircleGeometry(0.0015, 6).rotateY(Math.PI).translate(x, y, zHub - 0.0093));
  }
  W.spoke.add(turnedAt([[0.0328, 0.004], [0.0332, 0.0135], [0.0322, 0.0154], [0.0303, 0.0156], [0.0291, 0.0144]], 56, zHub));
  W.dark.add(turnedAt([[0.0295, 0.012], [0.0289, 0.015], [0.027, 0.0178], [0.0235, 0.0202], [0.0195, 0.0214], [0.0187, 0.0207], [0.0178, 0.0216], [0.01, 0.0224], [0.0001, 0.0226]], 48, zHub));
  // Two chevrons on the pad (the car's own sign).
  for (const y of [0.0056, -0.0056]) for (const s of [1, -1]) W.marker.add(roundBox(0.0125, 0.0036, 0.002, 0.0008, 1).rotateZ(s * 0.5).translate(s * 0.0048, y - 0.001, zHub - 0.0228));
}
