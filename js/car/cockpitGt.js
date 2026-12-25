// Dash, centre stack, console, door cards and steering wheel of the Raijin: a coupe of the late nineties, everything turned
// to the driver. Built from the cabin measurements. Body space; `B` holds one bucket per material (cockpit.js).
import * as THREE from 'three';
import { Bucket, roundBox } from './shell.js';
import { loftRings, proSweep } from './solids.js';
import { doorSkin, ease, footWalls, gearBoot, line, nitroButtons, ownParts, pedals, screw, seamLine, smooth, speaker, texture, vent, withStick } from './cockpitParts.js';

/** Raised keys of the centre stack, [x, y, width, height] in the picture: the picture and the solid parts use the same places. */
const KEYS = { station: (k) => [112 + k * 48.6, 100, 45, 40], toggle: (k) => [24 + k * 94, 374, 88, 56], air: (k) => [156 + k * 104, 314, 96, 26] };

/** Centre stack: audio unit, climate controls, switches. Colour left, lit parts right, on one canvas. */
function stackPicture() {
  const c = document.createElement('canvas');
  c.width = 2048; c.height = 938;
  const g = c.getContext('2d');
  g.scale(2, 2);
  const box = (x, y, w, h, r, style) => { g.fillStyle = style; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
  const text = (s, x, y, size, style, weight = 600) => { g.fillStyle = style; g.font = `${weight} ${size}px system-ui, sans-serif`; g.fillText(s, x, y); };
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const lit of [false, true]) {
    const plain = (...a) => { if (!lit) box(...a); }, ink = lit ? '#8fb4d8' : '#b9c0c7';
    g.save(); g.translate(lit ? 512 : 0, 0);
    g.beginPath(); g.rect(0, 0, 512, 469); g.clip();
    g.fillStyle = lit ? '#000' : '#141518'; g.fillRect(0, 0, 512, 469);
    // Audio: display, station keys, two knobs (the knobs are solid).
    plain(8, 6, 496, 162, 8, '#1a1c20');
    box(112, 22, 288, 62, 3, lit ? '#04161e' : '#04080b');
    text('FM2', 142, 38, 14, lit ? '#59d4ff' : '#1d5468'); text('98.6', 240, 54, 46, lit ? '#59d4ff' : '#1d5468', 700);
    text('MHz', 318, 66, 14, lit ? '#59d4ff' : '#1d5468'); text('VOL 12', 366, 36, 12, lit ? '#59d4ff' : '#1d5468');
    for (let k = 0; k < 9; k++) box(336 + k * 6, 72 - k * 1.6, 4, 4 + k * 1.6, 0.5, lit ? (k < 6 ? '#59d4ff' : '#0c2c38') : '#0f2a34');
    for (let k = 0; k < 6; k++) { const [x, y, w, h] = KEYS.station(k); plain(x, y, w, h, 3, '#2a2d33'); text(String(k + 1), x + w / 2, y + 16, 17, ink); box(x + 14, y + 30, w - 28, 2, 1, lit ? '#2b4a66' : '#5c636b'); }
    text('PWR', 60, 102, 11, ink); text('TUNE', 452, 102, 11, ink);
    plain(24, 150, 464, 3, 1, '#0a0b0c');
    // Climate: scales around three knobs.
    plain(8, 184, 496, 166, 8, '#17191c');
    for (const [x, from, to] of [[104, '#4aa8ff', '#ff5a3c'], [256, '#c9d2d9', '#c9d2d9'], [408, '#c9d2d9', '#c9d2d9']]) {
      for (let k = 0; k <= 10; k++) {
        const a = Math.PI * (0.78 + 1.44 * k / 10);
        g.strokeStyle = x === 104 ? (k < 5 ? from : to) : from; g.globalAlpha = lit ? 0.75 : 1; g.lineWidth = k % 5 ? 2 : 3.5;
        g.beginPath(); g.moveTo(x + Math.cos(a) * 49, 262 + Math.sin(a) * 49); g.lineTo(x + Math.cos(a) * 57, 262 + Math.sin(a) * 57); g.stroke(); g.globalAlpha = 1;
      }
    }
    text('TEMP', 104, 332, 13, ink); text('FAN', 256, 200, 13, ink); text('MODE', 408, 332, 13, ink);
    ['A/C', 'REC'].forEach((s, k) => { const [x, y, w, h] = KEYS.air(k); plain(x, y, w, h, 3, '#2a2d33'); text(s, x + w / 2 - 8, y + h / 2 + 1, 13, ink); box(x + w - 20, y + 9, 8, 8, 2, lit ? (k ? '#0a1a10' : '#48e08a') : '#29402f'); });
    // Switch row with the hazard light in its middle.
    plain(8, 366, 496, 72, 6, '#0e0f11');
    for (let k = 0; k < 5; k++) { const [x, y, w, h] = KEYS.toggle(k); plain(x, y, w, h, 5, k === 2 ? '#3a1512' : '#24272b'); plain(x + 3, y + 3, w - 6, 14, 4, k === 2 ? '#54201b' : '#2f3338'); }
    g.strokeStyle = lit ? '#ff3020' : '#e8503f'; g.lineWidth = 4; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(256, 386); g.lineTo(275, 416); g.lineTo(237, 416); g.closePath(); g.stroke();
    ['DEF', 'FOG', '', 'TRC', 'LMP'].forEach((s, k) => { if (!s) return; const [x, y, w] = KEYS.toggle(k); text(s, x + w / 2, y + 30, 14, ink); box(x + w / 2 - 12, y + 43, 24, 3, 1, lit ? (k === 3 ? '#ffb020' : '#1c3a55') : '#5c636b'); });
    g.restore();
  }
  return c;
}

// Places on the display picture, 1024 x 576: middle of the boost dial, its scale [first angle, sweep], left end and width of the
// bars, and the rows [y, label, unit, first and last number].
const DIAL = [300, 320], SCALE = [Math.PI * 0.8, Math.PI * 1.4], BAR_X = 600, BAR_W = 376;
const BARS = [[96, 'OIL TEMP', '\u00b0C', '50', '150'], [252, 'WATER TEMP', '\u00b0C', '50', '130'], [408, 'THROTTLE', '%', '0', '100']];

/** Centre display: boost dial on the left, three bar rows on the right. Needle and bars are meshes. */
function displayPicture() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 576;
  const g = c.getContext('2d'), font = (w, s) => { g.font = `${w} ${s}px system-ui, sans-serif`; };
  const back = g.createLinearGradient(0, 0, 0, 576);
  back.addColorStop(0, '#07121b'); back.addColorStop(1, '#02060a');
  g.fillStyle = back; g.fillRect(0, 0, 1024, 576);
  g.strokeStyle = 'rgba(70,140,190,0.1)'; g.lineWidth = 2;
  for (let k = 1; k < 16; k++) { g.beginPath(); g.moveTo(k * 64, 0); g.lineTo(k * 64, 576); g.stroke(); }
  g.textBaseline = 'middle'; g.textAlign = 'center';
  const [cx, cy] = DIAL, [A0, SW] = SCALE, arc = (r, w, style, from, to) => { g.strokeStyle = style; g.lineWidth = w; g.beginPath(); g.arc(cx, cy, r, A0 + SW * from, A0 + SW * to); g.stroke(); };
  arc(206, 26, '#0c2230', 0, 1); arc(206, 26, '#7a1c10', 0.8, 1); arc(224, 4, '#59d4ff', 0, 0.8); arc(224, 4, '#ff5038', 0.8, 1);
  for (let k = 0; k <= 20; k++) {
    const a = A0 + SW * k / 20, major = k % 5 === 0, r0 = major ? 184 : 198;
    g.strokeStyle = k >= 16 ? '#ff8a78' : '#e4eef4'; g.lineWidth = major ? 8 : 4;
    g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a) * 219, cy + Math.sin(a) * 219); g.stroke();
    if (major) { g.fillStyle = '#e4eef4'; font('italic 700', 46); g.fillText(['-1', '0', '1', '2', '3'][k / 5], cx + Math.cos(a) * 142, cy + Math.sin(a) * 142); }
  }
  g.fillStyle = '#7fd8ff'; font(700, 44); g.fillText('BOOST', cx, 474);
  g.fillStyle = '#6f8593'; font(600, 28); g.fillText('x100 kPa', cx, 516);
  for (const [y, label, unit, lo, hi] of BARS) {
    g.textAlign = 'left'; g.fillStyle = '#7fd8ff'; font(700, 36); g.fillText(label, BAR_X, y - 8);
    g.textAlign = 'right'; g.fillStyle = '#6f8593'; font(600, 30); g.fillText(unit, BAR_X + BAR_W, y - 8);
    g.fillStyle = '#0d2533'; g.fillRect(BAR_X, y + 24, BAR_W, 40);
    font(600, 24); g.fillStyle = '#6f8593'; g.fillText(hi, BAR_X + BAR_W, y + 86); g.textAlign = 'left'; g.fillText(lo, BAR_X, y + 86);
  }
  return c;
}

/**
 * Adds everything between the windscreen and the front seats.
 * @param {object} o { B, seat, gauge, faceW, faceH, wide, uv, seam, surface, glassZ, pivot }: buckets, measurements
 *   (buildModel), the gauge group, half width of the dash and the helpers of cockpit.js
 * @returns {{ group, update(car, dt), geos, mats, textures, pictures, lamps, stick }} the parts with their own materials,
 *   lamps [x, y, z, strength] that glow on the parts around them, and of the gear lever its foot, the middle of what the hand
 *   holds (both at rest) and the pose of the hand on it
 */
export function gtCabin({ B, seat, gauge, faceW, faceH, wide, uv, surface, glassZ, pivot }) {
  const { dashTop: T, dashRear: R, floor, side, seatZ, consoleH } = seat;
  const V = (x, y, z) => new THREE.Vector3(x, y, z), toDriver = (n) => n.z < 0, yTop = floor + consoleH;
  const bump = (x, a, b) => { const t = Math.min(1, Math.max(0, (b - Math.abs(x)) / (b - a))); return t * t * (3 - 2 * t); };
  /** The driver's side of the dash stands a little higher than the passenger's. */
  const cowl = (x) => bump(x - 0.3, 0.2, 0.4);
  /** The dash wraps around the driver: nearer at the door, falling back in front of the passenger. */
  const plan = (x) => 0.034 * smooth(0.1, 0.27, -x) - 0.018 * smooth(0.5, 0.7, -x) - 0.034 * smooth(0.52, 0.72, x);

  // --- dash: a leather top that rolls over its edge, a suede band sunk into the face, a moulded lower half ---
  const top = (x) => T - 0.018 + 0.014 * cowl(x);
  const topAt = (x, v) => { const z0 = R + plan(x) + 0.02; return [x, top(x) + 0.016 * Math.sin(Math.PI * Math.min(1, v * 1.1)) - 0.02 * v * v, z0 + (glassZ(Math.abs(x)) - z0) * v]; };
  B.dash.add(uv(surface(64, 16, (u, v, o) => o.set(...topAt((u * 2 - 1) * (wide + 0.005), v)), (n) => n.y > 0)));
  // From its front edge down along the glass and through the skin of the body: seen from outside, that lay open as a strip of body colour.
  const sill = seat.cabin.point(0, 0, V(0, 0, 0)), pane = seat.cabin.point(0, 0.2, V(0, 0, 0)), rake = (sill.z - pane.z) / (pane.y - sill.y);
  B.dash.add(uv(surface(64, 3, (u, v, o) => { const [x, y, z] = topAt((u * 2 - 1) * (wide + 0.005), 1), y1 = y + (T - 0.07 - y) * v; o.set(x, y1, z + rake * (y - y1 + (T - y) * v)); }, (n) => n.y > 0)));
  /** Smooth curve through profile points [z, y] at v = 0..1. */
  const curve = (pts, v) => {
    const f = v * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(f)), t = f - i, P = (k) => pts[Math.min(pts.length - 1, Math.max(0, k))];
    const cr = (k) => 0.5 * (2 * P(i)[k] + (P(i + 1)[k] - P(i - 1)[k]) * t + (2 * P(i - 1)[k] - 5 * P(i)[k] + 4 * P(i + 1)[k] - P(i + 2)[k]) * t * t + (3 * P(i)[k] - P(i - 1)[k] - 3 * P(i + 1)[k] + P(i + 2)[k]) * t ** 3);
    return [cr(0), cr(1)];
  };
  const roll = [[0.02, 0], [0.003, -0.002], [-0.009, -0.01], [-0.014, -0.023], [-0.013, -0.036], [-0.004, -0.047], [0.009, -0.05]];
  const band = [[0.011, -0.047], [0.0035, -0.052], [0.002, -0.06], [0.002, -0.094], [0.0035, -0.1], [0.012, -0.104]];
  const lower = [[0.012, -0.099], [-0.002, -0.103], [-0.007, -0.112], [-0.008, -0.14], [-0.005, -0.19], [0.022, -0.236], [0.075, -0.27], [0.16, -0.285]];
  const strip = (bucket, pts, nu, nv, x0 = -wide, x1 = wide, off = () => 0) => B[bucket].add(uv(surface(nu, nv, (u, v, o) => { const x = x0 + (x1 - x0) * u, [z, y] = curve(pts, v); o.set(x, top(x) + y, R + plan(x) + z - off(u, v)); }, toDriver)));
  strip('dash', roll, 72, 18);
  strip('suede', band, 72, 10);
  strip('panel', lower, 72, 24);
  // Two rows of thread along the edge of the top, one line of the car's colour in the band.
  const face = (x, pts, v, off = 0) => { const [z, y] = curve(pts, v); return [x, top(x) + y, R + plan(x) + z - off]; };
  B.seam.add(seamLine(line(150, (t) => face((t * 2 - 1) * (wide - 0.01), roll, 0.43)), () => V(0, 0.35, -1), { twin: true }));
  const px0 = -0.165, px1 = -(wide - 0.115);
  B.metal.add(proSweep(40, 4, (i, k) => { const x = px0 + (px1 - px0) * i / 39, [, y, z] = face(x, band, 0.86, 0.0002); return [x, y + [0.0022, 0.0022, -0.0022, -0.0022][k], z + [0.003, -0.0022, -0.0022, 0.003][k]]; }));
  B.accent.add(proSweep(40, 4, (i, k) => { const x = px0 + (px1 - px0) * i / 39, [, y, z] = face(x, band, 0.74, 0.0002); return [x, y + [0.0008, 0.0008, -0.0008, -0.0008][k], z + [0.002, -0.0009, -0.0009, 0.002][k]]; }));
  // Glove box: a lid that stands out of the lower half, its edges rolled into a dark gap; pull handle with a lock.
  const gx0 = -0.185, gx1 = -(wide - 0.055), lid = [[-0.0062, -0.112], [-0.0085, -0.128], [-0.0085, -0.15], [-0.006, -0.182], [0.004, -0.204]];
  const edge = (u, v) => { const d = Math.min(Math.min(u, 1 - u) * (gx0 - gx1), Math.min(v, 1 - v) * 0.1); return -0.004 + 0.0075 * Math.sqrt(1 - (1 - Math.min(1, d / 0.007)) ** 2); };
  const cells = (n, w) => (t) => { const k = Math.round(t * n); return k <= 5 ? k / 5 * w : k >= n - 5 ? 1 - (n - k) / 5 * w : w + (k - 5) / (n - 10) * (1 - 2 * w); }; // fine columns at the edges
  const cu = cells(40, 0.018), cv = cells(22, 0.075);
  B.panel.add(uv(surface(40, 22, (u, v, o) => { const a = cu(u), b = cv(v); o.set(...face(gx1 + (gx0 - gx1) * a, lid, b, edge(a, b))); }, toDriver)));
  const around = [...line(40, (t) => face(gx0 + (gx1 - gx0) * t, lid, 0, 0.0006)), ...line(12, (t) => face(gx1, lid, t, 0.0006)), ...line(40, (t) => face(gx1 + (gx0 - gx1) * t, lid, 1, 0.0006)), ...line(12, (t) => face(gx0, lid, 1 - t, 0.0006))];
  B.black.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(around, true), 110, 0.0016, 4, true));
  const hx = (gx0 + gx1) / 2, [, hy, hz] = face(hx, lid, 0.2, 0.0045);
  B.dark.add(roundBox(0.092, 0.021, 0.008, 0.0036, 3).translate(hx, hy, hz));
  B.black.add(roundBox(0.078, 0.009, 0.002, 0.0009, 1).translate(hx, hy - 0.0035, hz - 0.0036));
  B.metal.add(new THREE.CylinderGeometry(0.0048, 0.0052, 0.003, 20).rotateX(Math.PI / 2).translate(hx - 0.036, hy + 0.0045, hz - 0.0045));
  // Panel joints of the lower half, a screw in every corner of the knee panel, switches beside the column.
  const still = new THREE.Matrix4();
  for (const x of [0.185, 0.505]) B.black.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line(12, (t) => face(x, lower, 0.05 + 0.75 * t, -0.0004))), 24, 0.0012, 5));
  for (const x of [0.2, 0.49]) for (const v of [0.34, 0.62]) { const [, y, z] = face(x, lower, v, 0.0006); screw(B, still, x, y, z); }
  for (let k = 0; k < 3; k++) {
    const x = 0.545 + k * 0.03, [, y, z] = face(x, lower, 0.47, 0.001);
    B.black.add(roundBox(0.0255, 0.0235, 0.003, 0.0012, 1).translate(x, y, z));
    B.dark.add(roundBox(0.023, 0.021, 0.007, 0.0025, 2).rotateX(0.14).translate(x, y, z - 0.002));
    B.mirror.add(roundBox(0.009, 0.0014, 0.0008, 0.0003, 1).translate(x, y + 0.005, z - 0.0066));
  }

  // --- gauge hood: a deep arch that flows out of the dash top, sewn along its brow ---
  const rx = faceW / 2 + 0.012, ry = faceH / 2 + 0.014, M = 44;
  const arch = (grow, z, sink = 0) => Array.from({ length: M + 1 }, (_, i) => { const a = Math.PI * (1.06 - 1.12 * i / M), c = Math.cos(a), s = Math.sin(a); return V(Math.sign(c) * Math.abs(c) ** 0.8 * (rx + grow), s * (ry + grow - sink) - 0.004, z); });
  const loft = (rows, sub) => surface(M, (rows.length - 1) * sub, (u, v, o) => {
    const i = Math.round(u * M), f = v * (rows.length - 1), j = Math.min(rows.length - 2, Math.floor(f + 1e-9));
    o.lerpVectors(rows[j][i], rows[j + 1][i], f - j);
  }, (n, p) => n.dot(p) < 0 || n.z < 0);
  const on = (g) => g.applyMatrix4(gauge.matrix);
  B.suede.add(uv(on(loft([arch(-0.001, 0.006), arch(0, -0.02), arch(0.001, -0.042), arch(0.003, -0.0465)], 2))));
  const brow = [[0.002, -0.046], [0.0045, -0.0505], [0.009, -0.0515], [0.0135, -0.048], [0.0165, -0.038], [0.0185, -0.022], [0.019, 0.005], [0.0185, 0.05]];
  B.dash.add(uv(on(loft([...brow.map(([g, z]) => arch(g, z)), arch(0.0185, 0.1, 0.013), arch(0.0185, 0.15, 0.032), arch(0.014, 0.2, 0.06), arch(0.006, 0.25, 0.1)], 2))));
  const crest = arch(0.0181, -0.026).slice(2, -2);
  B.seam.add(on(seamLine(crest, (i) => V(crest[i].x * 0.5, crest[i].y + 0.004, -0.02), { twin: true })));
  const plate = new THREE.Shape(arch(-0.002, 0).map((p) => new THREE.Vector2(p.x, p.y)));
  B.dark.add(on(new THREE.ShapeGeometry(plate, 1).rotateY(Math.PI).translate(0, 0, 0.004)));
  // Stalks for lamps and wipers behind the wheel.
  for (const s of [1, -1]) {
    const root = V(seat.wheel.x + s * 0.036, T - 0.092, R - 0.018), tip = V(seat.wheel.x + s * 0.148, T - 0.077, R - 0.046), way = tip.clone().sub(root).normalize(), spin = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), way);
    const put = (g, t) => g.applyQuaternion(spin).translate(...root.clone().lerp(tip, t).toArray());
    B.dark.add(put(new THREE.CylinderGeometry(0.0046, 0.0062, 0.1, 14), 0.42));
    B.panel.add(put(new THREE.LatheGeometry([[0.0001, -0.017], [0.0055, -0.0165], [0.0082, -0.012], [0.0088, 0], [0.0082, 0.013], [0.005, 0.0175], [0.0001, 0.018]].map(([a, b]) => new THREE.Vector2(a, b)), 20), 0.94));
    B.mirror.add(put(new THREE.CylinderGeometry(0.0089, 0.0089, 0.0012, 20, 1, true), 0.9));
  }

  // --- centre stack: turned toward the driver, leather cheeks on both sides, everything on it stands out of the plate ---
  // Stack space: x to the left, y up along the plate, the plate in z = 0, facing -z.
  const stack = new THREE.Matrix4().compose(V(-0.004, T - 0.044, R - 0.018), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.15, -0.2, 0, 'YXZ')), V(1, 1, 1));
  const S = (g) => g.applyMatrix4(stack), W = 0.114, deepest = -0.262;
  B.panel.add(uv(S(roundBox(W * 2, -deepest + 0.012, 0.09, 0.006, 2).translate(0, (deepest - 0.004) / 2, 0.045))));
  for (const s of [1, -1]) {
    const cheek = (t) => [s * (W + 0.005), 0.012 - 0.29 * t, 0.004 - 0.02 * Math.sin(Math.PI * Math.min(1, t * 1.25)) - 0.05 * smooth(0.7, 1, t)];
    B.dash.add(uv(S(proSweep(30, 14, (i, k) => { const t = i / 29, [x, y, z] = cheek(t), a = k / 14 * Math.PI * 2, r = 0.0125 * Math.min(1, Math.sqrt(Math.min(t, 1 - t) * 14 + 0.05)); return [x + Math.cos(a) * r, y, z + Math.max(-1, Math.sin(a)) * r * (Math.sin(a) > 0 ? 6 : 1.25)]; }))));
    B.seam.add(S(seamLine(line(60, (t) => { const [x, y, z] = cheek(0.05 + 0.88 * t); return [x, y, z - 0.0157]; }), () => V(0, 0, -1), { width: 0.0046 })));
  }
  for (const x of [0.0565, -0.0565]) vent(B, x, -0.028, -0.004, 0.088, 0.036, { slats: 4, frame: 'dark', turn: stack });
  const { own, mesh, picture } = ownParts();
  // Every raised piece takes its colours from one picture, by where it lies on the plate.
  const FW = 0.214, FH = 0.196, fy = -0.053, plates = new Bucket(), onPlate = (g) => {
    const p = g.attributes.position, uvs = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uvs.setXY(i, 0.5 - p.getX(i) / FW, (p.getY(i) - fy + FH) / FH);
    plates.add(g);
  };
  const px = FW / 512, key = (x, y, w, h, z = 0.004, r = 0.0016) => onPlate(roundBox(w * px, h * px, z * 2, r, 2).translate((256 - x - w / 2) * px, fy - (y + h / 2) * px, 0));
  key(8, 6, 496, 162, 0.0045, 0.003); key(8, 184, 496, 166, 0.0035, 0.003); key(8, 366, 496, 72, 0.003, 0.002);
  key(112, 22, 288, 62, 0.0052, 0.001);
  for (let k = 0; k < 6; k++) key(...KEYS.station(k), 0.0072);
  for (let k = 0; k < 5; k++) key(...KEYS.toggle(k), 0.0064, 0.002);
  for (let k = 0; k < 2; k++) key(...KEYS.air(k), 0.0056);
  picture(S(plates.build()), stackPicture());
  const knob = (x, y, r, high) => {
    const put = (g) => S(g.rotateX(-Math.PI / 2).translate((256 - x) * px, fy - y * px, -0.004)), turned = (pts, n = 36) => new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a * r, b * high)), n);
    const grip = turned([[1.04, 0], [1.02, 0.12], [0.93, 0.18], [0.9, 0.86], [0.8, 1], [0.0001, 1]], 44), p = grip.attributes.position;
    for (let i = 0; i < p.count; i++) { const h = p.getY(i) / high, q = Math.hypot(p.getX(i), p.getZ(i)); if (h > 0.15 && h < 0.95 && q > r * 0.7) { const k = 1 + 0.03 * Math.cos(Math.atan2(p.getZ(i), p.getX(i)) * 22); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } }
    grip.computeVertexNormals();
    B.dark.add(put(grip));
    B.metal.add(put(turned([[1.1, 0], [1.1, 0.13], [1.03, 0.17]])));
    B.metal.add(put(turned([[0.8, 0.985], [0.74, 1.05], [0.0001, 1.05]])));
    B.mirror.add(put(roundBox(0.0016, 0.0006, r * 0.5, 0.0003, 1).translate(0, high * 1.06, -r * 0.42)));
  };
  for (const x of [60, 452]) knob(x, 60, 0.0105, 0.012);
  for (const x of [104, 256, 408]) knob(x, 262, 0.0155, 0.016);

  // --- display: a slim screen in a frame that grows out of the dash top, turned toward the driver ---
  const DW = 0.112, DH = 0.063, pod = new THREE.Matrix4().compose(V(-0.004, T + 0.0275, R + 0.045), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.14, -0.3, 0, 'YXZ')), V(1, 1, 1));
  const inPod = (g) => g.applyMatrix4(pod);
  const frame = (w, h, z, r) => (j) => { const q = j / 40 * 4, c = Math.floor(q), a = (q - c) * Math.PI / 2 + c * Math.PI / 2, sx = c === 0 || c === 3 ? 1 : -1, sy = c < 2 ? 1 : -1; return [sx * (w - r) + Math.cos(a) * r, sy * (h - r) + Math.sin(a) * r, z]; };
  const hw = DW / 2, hh = DH / 2;
  const case_ = [frame(hw, hh, -0.001, 0.003), frame(hw + 0.0015, hh + 0.0015, -0.0035, 0.004), frame(hw + 0.006, hh + 0.006, -0.0045, 0.008), frame(hw + 0.0085, hh + 0.0085, -0.001, 0.0105), frame(hw + 0.0085, hh + 0.0085, 0.01, 0.0105), frame(hw + 0.002, hh + 0.003, 0.03, 0.014), frame(hw - 0.016, hh - 0.008, 0.045, 0.014)];
  B.panel.add(uv(inPod(loftRings(case_.length, 40, (i, j) => case_[i](j)))));
  // The foot: a leather hump that swells out of the dash and carries the case.
  B.dash.add(uv(surface(30, 16, (u, v, o) => {
    const x = -0.006 + (u * 2 - 1) * 0.105, w = v, h = 0.03 * (1 - Math.abs(u * 2 - 1) ** 2.6) * Math.sin(Math.PI * Math.min(1, 0.02 + w * 1.02)) ** 0.7;
    o.set(x, topAt(x, 0.14 + 0.44 * w)[1] - 0.002 + h, topAt(x, 0.14 + 0.44 * w)[2]);
  }, (n) => n.y > 0)));
  const dTex = texture(displayPicture());
  own.textures.push(dTex);
  const glow = (o) => { const m = new THREE.MeshBasicMaterial({ toneMapped: false, ...o }); m.color.multiplyScalar(1.15); return m; };
  mesh(inPod(new THREE.PlaneGeometry(DW, DH).rotateY(Math.PI).translate(0, 0, -0.0014)), glow({ map: dTex }));
  // Moving parts live in display space: x to the driver's left, the face looks along -z.
  const dyn = new THREE.Group();
  dyn.applyMatrix4(pod);
  const px2 = DW / 1024, at = (u, v) => [(512 - u) * px2, (288 - v) * px2], red = glow({ color: '#ff5a2c' }), blue = glow({ color: '#59d4ff' });
  own.mats.push(red, blue);
  const needleGeo = new THREE.ShapeGeometry(new THREE.Shape([[36, -9], [36, 9], [-150, 3], [-150, -3]].map(([x, y]) => new THREE.Vector2(x * px2, y * px2))), 1).rotateX(Math.PI), barGeo = new THREE.PlaneGeometry(1, 40 * px2).rotateY(Math.PI).translate(-0.5, 0, 0);
  own.geos.push(needleGeo, barGeo);
  const needle = new THREE.Mesh(needleGeo, red), bars = BARS.map(([y]) => { const m = new THREE.Mesh(barGeo, blue); m.position.set(...at(BAR_X, y + 44), -0.0022); m.scale.x = 1e-4; return m; });
  needle.position.set(...at(...DIAL), -0.0024);
  dyn.add(needle, ...bars);
  own.group.add(dyn);

  // --- console: leather flanks with a sewn edge, a carbon top, arm rest ---
  const z0 = R - 0.07, z1 = seatZ - 0.1;
  const flank = [[-0.1, -consoleH], [0.1, -consoleH], [0.105, -0.05], [0.102, -0.016], [0.095, -0.003], [0.085, 0.001], [0.076, -0.003], [-0.076, -0.003], [-0.085, 0.001], [-0.095, -0.003], [-0.102, -0.016], [-0.105, -0.05]];
  const rise = (t) => 0.018 * (1 - smooth(0, 0.3, t)) - 0.012 * t * t;
  B.dash.add(uv(proSweep(26, flank.length, (i, j) => { const t = i / 25; return [flank[j][0] * (1 - 0.06 * t), yTop + flank[j][1] + (flank[j][1] < -0.1 ? 0 : rise(t)), z0 + (z1 - z0) * t]; })));
  for (const s of [1, -1]) B.seam.add(seamLine(line(110, (t) => { const q = 0.01 + 0.95 * t; return [s * 0.0855 * (1 - 0.06 * q), yTop + 0.0012 + rise(q), z0 + (z1 - z0) * q]; }), () => V(0, 1, 0), { twin: true, width: 0.0115 }));
  const zc0 = seatZ + 0.17, zc1 = z0 - 0.012, ct = (z) => rise((z - z0) / (z1 - z0));
  B.carbon.add(uv(surface(4, 20, (u, v, o) => { const z = zc0 + (zc1 - zc0) * v; o.set((u * 2 - 1) * 0.0735, yTop + 0.0012 + ct(z), z); }, (n) => n.y > 0), 8));
  B.dash.add(uv(roundBox(0.158, 0.075, 0.29, 0.026, 5).translate(0, yTop + 0.03, seatZ + 0.01)));
  for (const s of [1, -1]) B.seam.add(seamLine(line(30, (t) => [s * 0.054, yTop + 0.0678, seatZ - 0.105 + 0.23 * t]), () => V(0, 1, 0), { width: 0.0046 }));
  B.black.add(roundBox(0.16, 0.0024, 0.292, 0.001, 1).translate(0, yTop + 0.019, seatZ + 0.01));
  B.metal.add(roundBox(0.034, 0.012, 0.006, 0.0025, 2).translate(0, yTop + 0.03, seatZ + 0.1555));
  // Gear lever: a sewn boot in a metal ring, short shaft, a turned knob with its pattern and a line of colour.
  const g0 = V(-0.018, yTop + 0.003 + ct(seatZ + 0.55), seatZ + 0.55), lean = -0.2, onKnob = (g) => withStick(g.rotateX(lean).translate(g0.x, g0.y + 0.128, g0.z - 0.026));
  const oval = (r, y) => (j) => { const a = j / 40 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), n = 1 / (Math.abs(c) ** 4 + Math.abs(s) ** 4) ** 0.25; return [g0.x + c * n * r, g0.y + y, g0.z + s * n * r * 1.12]; };
  const collar = [oval(0.0455, 0.001), oval(0.0458, 0.0052), oval(0.049, 0.0066), oval(0.0535, 0.005), oval(0.0545, -0.001)];
  B.metal.add(loftRings(collar.length, 40, (i, j) => collar[i](j)));
  gearBoot(B, uv, g0, { bucket: 'dash', width: 0.037, height: 0.085 });
  B.metal.add(withStick(new THREE.CylinderGeometry(0.0056, 0.0062, 0.06, 16).rotateX(lean).translate(g0.x, g0.y + 0.106, g0.z - 0.02)));
  const turned = (pts, n = 36) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), n);
  B.metal.add(onKnob(turned([[0.0085, -0.002], [0.0105, 0.001], [0.0108, 0.006], [0.0125, 0.0075]])));
  B.dash.add(uv(onKnob(turned([[0.0125, 0.0075], [0.0165, 0.012], [0.0208, 0.021], [0.0222, 0.031], [0.0212, 0.0385]]))));
  B.metal.add(onKnob(turned([[0.0212, 0.0385], [0.0214, 0.0405], [0.0196, 0.0435], [0.0165, 0.0448]])));
  B.dark.add(onKnob(turned([[0.0165, 0.0448], [0.009, 0.0462], [0.0001, 0.0466]])));
  B.accent.add(onKnob(turned([[0.0174, 0.04452], [0.0169, 0.0451], [0.0158, 0.0452]])));
  for (const [x, z, w, l] of [[-0.006, 0, 0.0011, 0.014], [0, 0, 0.0011, 0.014], [0.006, 0, 0.0011, 0.014], [0, 0, 0.013, 0.0011]]) B.mirror.add(onKnob(roundBox(w, 0.0006, l, 0.0002, 1).translate(x, 0.0466, z)));
  // Foot of the handbrake: a slot in a plinth with a leather gaiter.
  B.panel.add(uv(roundBox(0.062, 0.03, 0.17, 0.011, 4).translate(pivot.x - 0.014, pivot.y - 0.006, pivot.z + 0.01)));
  B.black.add(roundBox(0.03, 0.003, 0.11, 0.0014, 2).translate(pivot.x, pivot.y + 0.0085, pivot.z + 0.012));
  pedals(B, floor, R);

  // --- door cards: a sewn leather roll at the sill, a suede panel, an arm rest with a grip, a pocket and a speaker below ---
  const zF = R + 0.1, zB = seatZ - 0.5;
  /** How far the card stands into the cabin at height h (0..1 of the door) and z. */
  const card = (h, z) => {
    const rest = smooth(0.43, 0.53, h) * (1 - smooth(0.6, 0.67, h)) * smooth(zB - 0.02, zB + 0.2, z) * (1 - smooth(zF - 0.3, zF - 0.12, z));
    const pocket = smooth(0.05, 0.09, h) * (1 - smooth(0.24, 0.27, h)) * smooth(zB + 0.14, zB + 0.2, z) * (1 - smooth(zF - 0.36, zF - 0.3, z));
    return 0.012 + 0.024 * smooth(0.885, 0.965, h) - 0.02 * smooth(0.985, 1, h) + 0.054 * rest + 0.008 * (1 - smooth(0.3, 0.42, h)) + 0.026 * pocket;
  };
  for (const s of [1, -1]) {
    const { x, skin, H } = doorSkin({ seat, surface, s, card }), y = (h) => floor + H * h, inward = V(-s, 0, 0), a = zB + 0.05, b = zF - 0.13;
    B.panel.add(uv(skin(0, 0.42, zB, zF, 0, 44, 22)));
    B.dash.add(uv(skin(0.415, 1, zB, zF, 0.0006, 44, 40)));
    // The suede panel, bordered by a seam that runs all around it.
    const h0 = 0.675, h1 = 0.862, r = 0.03, corner = (cz, ch, from) => line(6, (t) => { const q = from + t * Math.PI / 2; return [0, ch + Math.sin(q) * r / H, cz + Math.cos(q) * r]; });
    const loop = [...corner(b - r, h1 - r / H, 0), ...corner(a + r, h1 - r / H, Math.PI / 2), ...corner(a + r, h0 + r / H, Math.PI), ...corner(b - r, h0 + r / H, Math.PI * 1.5)];
    const dense = loop.flatMap((p, i) => { const q = loop[(i + 1) % loop.length], n = Math.max(1, Math.round(Math.hypot(q.z - p.z, (q.y - p.y) * H) / 0.012)); return Array.from({ length: n }, (_, k) => p.clone().lerp(q, k / n)); });
    const rim = dense.map((p) => V(x(p.y, p.z, 0.0028), y(p.y), p.z)), mid = (h0 + h1) / 2;
    B.suede.add(uv(surface(rim.length, 5, (u, v, o) => { const p = dense[Math.round(u * rim.length) % rim.length], h = mid + (p.y - mid) * v, z = (a + b) / 2 + (p.z - (a + b) / 2) * v; o.set(x(h, z, 0.0026 + 0.004 * (1 - v ** 4)), y(h), z); }, (n) => n.x * s < 0)));
    B.seam.add(seamLine(rim, () => inward, { twin: true, width: 0.0115, closed: true }));
    B.seam.add(seamLine(line(120, (t) => { const z = zB + 0.02 + (zF - zB - 0.05) * t; return [x(0.925, z, 0.0006), y(0.925), z]; }), () => V(-s, 0.6, 0), { width: 0.0046 }));
    B.accent.add(uv(skin(0.4215, 0.4275, zB + 0.02, zF - 0.02, 0.0022, 40, 1)));
    // Grip: a bowed bar in front of a recess, opener in a metal shell, window switches on the arm rest.
    const gz = seatZ + 0.3, bar = (t) => [x(0.6, gz + 0.17 * t, 0.012 + 0.024 * Math.sin(Math.PI * t) ** 0.6), y(0.652 + 0.02 * t), gz + 0.17 * t];
    B.dash.add(uv(proSweep(22, 14, (i, j) => { const q = j / 14 * Math.PI * 2, e = Math.sqrt(Math.max(0.05, Math.sin(Math.PI * Math.min(1, Math.max(0, i / 21))))), p = bar(i / 21); return [p[0] + Math.cos(q) * 0.0085 * Math.min(1, e * 1.6), p[1] + Math.sin(q) * 0.0125 * Math.min(1, e * 1.6), p[2]]; })));
    const oz = seatZ + 0.55, ox = x(0.77, oz, 0.006);
    B.dark.add(uv(roundBox(0.012, 0.052, 0.112, 0.0055, 4).translate(ox, y(0.77), oz)));
    B.black.add(roundBox(0.004, 0.036, 0.084, 0.0018, 3).translate(ox - s * 0.0045, y(0.77), oz));
    B.metal.add(proSweep(12, 8, (i, j) => { const t = i / 11, q = j / 8 * Math.PI * 2; return [ox - s * (0.007 + 0.009 * smooth(0, 0.7, t)) + Math.cos(q) * 0.0024, y(0.77) + Math.sin(q) * 0.0115, oz + 0.036 - 0.066 * t]; }));
    const wz = seatZ + 0.18, wx = s * (side - 0.012 - card(0.575, wz) + 0.026), wy = y(0.633);
    B.dark.add(uv(roundBox(0.044, 0.012, 0.15, 0.005, 3).translate(wx, wy, wz)));
    for (let k = 0; k < (s > 0 ? 3 : 1); k++) {
      B.black.add(roundBox(0.022, 0.002, 0.034, 0.001, 1).translate(wx, wy + 0.0058, wz + 0.046 - k * 0.044));
      B.panel.add(roundBox(0.0185, 0.008, 0.029, 0.003, 2).rotateX(0.16).translate(wx, wy + 0.0068, wz + 0.046 - k * 0.044));
      B.mirror.add(roundBox(0.0014, 0.0006, 0.007, 0.0002, 1).rotateX(0.16).translate(wx, wy + 0.0114, wz + 0.05 - k * 0.044));
    }
    speaker(B, s, x(0.25, zF - 0.16, 0.002), y(0.26), zF - 0.16);
    B.black.add(uv(skin(0.262, 0.274, zB + 0.17, zF - 0.33, 0.0008, 24, 2)));
    for (const [h, z] of [[0.36, zB + 0.06], [0.36, zF - 0.05], [0.08, zF - 0.05]]) B.dark.add(new THREE.SphereGeometry(0.006, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.35, 1).rotateZ(s * Math.PI / 2).translate(x(h, z, 0.0004), y(h), z));
  }

  footWalls(B, uv, { top: T - 0.11, floor, side, z: zF + 0.17 });

  // --- moving display: boost follows gas and revs, the oil warms up with the work it does ---
  const [DA, DS] = SCALE;
  let boost = 0, oil = 0.42;
  const spot = V(0, -0.1, -0.02).applyMatrix4(stack), screen = V(0, 0, -0.02).applyMatrix4(pod);
  return {
    ...own,
    stick: { foot: g0, knob: V(g0.x, g0.y + 0.1538, g0.z - 0.0312), pose: 'knob' },
    lamps: [[screen.x, screen.y, screen.z, 0.2], [spot.x, spot.y, spot.z, 0.16]],
    update(car, dt) {
      const rpm = Math.min(1, Math.max(0, car.rpm || 0)), gas = Math.min(1, Math.max(0, car.throttle || 0));
      boost += (gas * rpm ** 0.7 - boost) * ease(0.08, dt);
      oil += (0.42 + 0.3 * gas * rpm - oil) * ease(0.0006, dt);
      needle.rotation.z = DA + DS * (0.25 * Math.min(1, 0.35 + rpm * 0.65) + 0.62 * boost);
      bars[0].scale.x = oil * BAR_W * px2; bars[1].scale.x = (0.5 + 0.12 * (oil - 0.42)) * BAR_W * px2; bars[2].scale.x = Math.max(1e-4, gas * BAR_W * px2);
    },
  };
}

/**
 * Steering wheel in mount space (+x left, +y up, +z away from the driver; the hub sits `dish` in front of the rim): a sport
 * wheel with a sewn suede rim, three plates of anodized metal on a ring of bolts, and a round horn button.
 */
export function gtWheel(W, { rim, tube, dish }) {
  const ring = new THREE.TorusGeometry(rim, tube, 20, 112), p = ring.attributes.position, v = new THREE.Vector3(), c = new THREE.Vector3();
  const swell = (a) => { const near = Math.min(Math.abs(a - 0.62), Math.abs(a - (Math.PI - 0.62))); return 1 + 0.14 * Math.exp(-((near / 0.13) ** 2)); }; // thumb rests
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const a = Math.atan2(v.y, v.x);
    c.set(Math.cos(a) * rim, Math.sin(a) * rim, 0);
    v.sub(c).multiplyScalar(swell(a)).add(c);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  ring.computeVertexNormals();
  W.rim.add(ring);
  // Seam on the inner side of the rim, where the cover is closed, and the mark that shows straight ahead.
  const n = 190, around = Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2, q = Math.atan2(Math.sin(a), Math.cos(a)), r = rim - tube * swell(q) * Math.cos(0.5); return new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, -tube * swell(q) * Math.sin(0.5)); });
  W.seam.add(seamLine(around, (i) => new THREE.Vector3(-around[i].x * 5, -around[i].y * 5, -0.5), { twin: true, width: 0.011, lift: 0.0009, closed: true }));
  W.marker.add(new THREE.TorusGeometry(rim, tube * 1.025, 24, 8, 0.075).rotateZ(Math.PI / 2 - 0.0375));
  // Spokes: flat plates that run from the hub up to the rim, each with a long opening.
  const r0 = 0.036, r1 = rim - tube * 0.45, zHub = dish * 0.86, len = Math.hypot(r1 - r0, zHub), tilt = Math.atan2(zHub, r1 - r0);
  const spoke = (angle, w0, w1) => {
    const s = new THREE.Shape(), half = (t) => w1 + (w0 - w1) * (1 - t) ** 1.8;
    s.moveTo(0, -half(0));
    for (let k = 1; k <= 12; k++) s.lineTo(len * k / 12, -half(k / 12));
    for (let k = 12; k >= 0; k--) s.lineTo(len * k / 12, half(k / 12));
    const slot = new THREE.Path(), a = len * 0.36, b = len * 0.78, q = (x) => half(x / len) * 0.44;
    slot.moveTo(a, -q(a)); slot.lineTo(b, -q(b)); slot.absarc(b, 0, q(b), -Math.PI / 2, Math.PI / 2, false); slot.lineTo(a, q(a)); slot.absarc(a, 0, q(a), Math.PI / 2, Math.PI * 1.5, false);
    s.holes.push(slot);
    W.spoke.add(new THREE.ExtrudeGeometry(s, { depth: 0.0026, bevelEnabled: true, bevelThickness: 0.0009, bevelSize: 0.0011, bevelSegments: 2, curveSegments: 10 }).translate(0, 0, -0.0013).rotateY(tilt).translate(r0, 0, zHub).rotateZ(angle));
    // Leather clamp where the plate meets the rim.
    W.dark.add(roundBox(0.02, w1 * 2 + 0.008, 0.011, 0.005, 3).rotateY(tilt).translate(r1 - 0.006, 0, 0.003).rotateZ(angle));
  };
  spoke(-0.05, 0.03, 0.0165); spoke(Math.PI + 0.05, 0.03, 0.0165); spoke(-Math.PI / 2, 0.027, 0.015);
  nitroButtons(W, { foot: [0.117, -0.004, 0.0165], wide: 0.02, neck: 0.0072, thick: 0.0034 });
  // Hub ring with six bolts, horn button with the car's own sign: a bolt of lightning.
  const turned = (pts, k = 48) => new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), k).rotateX(-Math.PI / 2).translate(0, 0, zHub);
  W.spoke.add(turned([[0.051, -0.008], [0.0515, 0.0035], [0.0495, 0.0062], [0.034, 0.0066], [0.031, 0.005]]));
  for (let k = 0; k < 6; k++) {
    const a = (k + 0.5) / 6 * Math.PI * 2, x = Math.cos(a) * 0.0425, y = Math.sin(a) * 0.0425;
    W.spoke.add(new THREE.CylinderGeometry(0.0042, 0.0045, 0.0034, 18).rotateX(Math.PI / 2).translate(x, y, zHub - 0.0082));
    W.dark.add(new THREE.CircleGeometry(0.0023, 6).rotateY(Math.PI).translate(x, y, zHub - 0.01));
  }
  W.dark.add(turned([[0.0325, 0.004], [0.0325, 0.0105], [0.031, 0.0132], [0.0285, 0.0142]]));
  W.marker.add(turned([[0.0285, 0.0142], [0.0276, 0.0152], [0.0264, 0.0148]]));
  W.dark.add(turned([[0.0264, 0.0148], [0.018, 0.0172], [0.009, 0.0184], [0.0001, 0.0188]]));
  const bolt = new THREE.Shape([[0.0066, 0.0143], [-0.0077, -0.0011], [-0.0011, -0.0011], [-0.0066, -0.0143], [0.0077, 0.0022], [0.0011, 0.0022]].map(([x, y]) => new THREE.Vector2(x, y)));
  W.marker.add(new THREE.ShapeGeometry(bolt).rotateY(Math.PI).translate(0, 0, zHub - 0.0193));
}
