// Dash, console, door cards and steering wheel of the Brawler: two big round instruments, a metal-framed centre and a
// broad console with a T-handle. Built from the cabin measurements like cockpitGt.js. Body space; `B` holds one
// bucket per material.
import * as THREE from 'three';
import { roundBox } from './shell.js';
import { proSweep } from './solids.js';
import { doorSkin, footWalls, gearBoot, nitroButtons, ownParts, pedals, screenShroud, smooth, speaker, vent, withStick } from './cockpitParts.js';

const ORANGE = '#ff8a2a';

/** Centre screen: run timer, g-force circle and a row of buttons. Colour left, lit parts right. */
function screenPicture() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 352;
  const g = c.getContext('2d');
  const text = (s, x, y, size, style, weight = 600) => { g.fillStyle = style; g.font = `${weight} ${size}px system-ui, sans-serif`; g.fillText(s, x, y); };
  g.textBaseline = 'middle';
  for (const lit of [false, true]) {
    const dim = lit ? 1 : 0.25, ink = lit ? '#e8ecef' : '#3a3d40', hot = lit ? ORANGE : '#40230c';
    g.save(); g.translate(lit ? 512 : 0, 0);
    g.beginPath(); g.rect(0, 0, 512, 352); g.clip();
    g.fillStyle = lit ? '#07090b' : '#050607'; g.fillRect(0, 0, 512, 352);
    g.fillStyle = lit ? '#1d1109' : '#0a0705'; g.fillRect(0, 0, 512, 42);
    g.textAlign = 'left'; text('TRACK PAGE', 18, 22, 22, hot, 700);
    g.textAlign = 'right'; text('21:48', 494, 22, 22, ink);
    // g circle
    g.globalAlpha = dim; g.strokeStyle = '#5a6067'; g.lineWidth = 2;
    for (const r of [34, 66, 98]) { g.beginPath(); g.arc(126, 164, r, 0, 7); g.stroke(); }
    g.beginPath(); g.moveTo(28, 164); g.lineTo(224, 164); g.moveTo(126, 66); g.lineTo(126, 262); g.stroke(); g.globalAlpha = 1;
    g.fillStyle = hot; g.beginPath(); g.arc(158, 142, 10, 0, 7); g.fill();
    // rows
    for (const [i, [k, v]] of [['LAP', '1:12.48'], ['BEST', '1:11.06'], ['ANGLE', '38°'], ['OIL', '94 °C']].entries()) {
      const y = 74 + i * 50;
      g.textAlign = 'left'; text(k, 262, y, 20, hot); g.textAlign = 'right'; text(v, 494, y, 30, ink, 700);
      g.fillStyle = lit ? '#23272b' : '#0c0d0f'; g.fillRect(262, y + 24, 232, 2);
    }
    for (let k = 0; k < 6; k++) { g.fillStyle = lit ? (k === 1 ? '#4a2408' : '#15181b') : '#08090a'; g.beginPath(); g.roundRect(14 + k * 82, 286, 74, 52, 6); g.fill(); g.fillStyle = k === 1 ? hot : ink; g.fillRect(38 + k * 82, 304, 26, 5); g.fillRect(42 + k * 82, 316, 18, 5); }
    g.restore();
  }
  return c;
}

/** Closed tube along a rounded rectangle in the plane facing the driver. */
function frameTube(w, h, r, tube) {
  const pts = [];
  for (const [sx, sy, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let k = 0; k <= 5; k++) { const a = (a0 + k / 5) * Math.PI / 2; pts.push(new THREE.Vector3(sx * (w / 2 - r) + Math.cos(a) * r, sy * (h / 2 - r) + Math.sin(a) * r, 0)); }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.2), 140, tube, 8, true);
}

/** Outline [x, y] of the instruments: one round hump of radius r per dial, joined at height `valley`; open at the bottom. */
export function twinHood(r, valley = 0.045, cx = 0.0728, n = 16) {
  const a1 = Math.PI - Math.asin(valley / r), half = [];
  for (let k = 0; k <= n; k++) { const a = -0.75 + (a1 + 0.75) * k / n; half.push([cx + Math.cos(a) * r, Math.sin(a) * r]); }
  return [...half, ...half.slice().reverse().map(([x, y]) => [-x, y])];
}

/**
 * Adds everything between the windscreen and the front seats; same call and result as gtCabin().
 */
export function muscleCabin({ B, seat, gauge, faceH, wide, uv, seam, surface, glassZ, pivot }) {
  const { dashTop: T, dashRear: R, floor, side, seatZ, belt, consoleH } = seat, yTop = floor + consoleH;
  const { own, picture } = ownParts();

  // --- dash: a thick padded roll with a seam, a recessed band, the lower half leaning away ---
  const top = (x, v) => [T - 0.016 + 0.016 * Math.sin(Math.PI * Math.min(1, v * 1.1)) - 0.02 * v * v, R + 0.02 + (glassZ(Math.abs(x)) - R - 0.02) * v];
  B.dash.add(uv(surface(56, 14, (u, v, o) => { const x = (u * 2 - 1) * (wide + 0.005); o.set(x, ...top(x, v)); }, (n) => n.y > 0)));
  screenShroud(B, seat, (x) => top(x, 0.76), wide + 0.005); // from where the painted skin rises over the dash
  const face = [[0.02, 0], [0.004, -0.002], [-0.01, -0.01], [-0.018, -0.024], [-0.016, -0.042], [-0.002, -0.054], [0.008, -0.062], [0.01, -0.1], [0.008, -0.138], [-0.006, -0.146], [-0.012, -0.158], [-0.006, -0.18], [0.014, -0.222], [0.06, -0.262], [0.14, -0.28]];
  const behind = (x, dy) => (Math.abs(x - seat.wheel.x) < 0.16 && dy > -0.14 ? 0.05 : -1); // room for the instruments
  B.dash.add(uv(surface(80, 56, (u, v, o) => {
    const x = (u * 2 - 1) * wide, f = v * (face.length - 1), i = Math.min(face.length - 2, Math.floor(f)), t = f - i, s = t * t * (3 - 2 * t) * 0.5 + t * 0.5, dy = face[i][1] + (face[i + 1][1] - face[i][1]) * s;
    o.set(x, T - 0.016 + dy, R + Math.max(behind(x, dy), face[i][0] + (face[i + 1][0] - face[i][0]) * s));
  }, (n) => n.z < 0)));
  const x1 = -(wide - 0.02), x0 = -0.165, pw = x0 - x1;
  B.seam.add(seam(pw).translate((x0 + x1) / 2, T - 0.047, R - 0.0152));
  // Passenger side: brushed panel in the band, glove box with its gaps and a latch.
  B.metal.add(roundBox(pw - 0.1, 0.05, 0.006, 0.0028, 2).translate((x0 + x1) / 2 + 0.045, T - 0.117, R + 0.0075));
  const line = (w, h, x, y, z) => B.dark.add(roundBox(w, h, 0.003, 0.0008, 1).translate(x, T + y, R + z));
  line(pw - 0.06, 0.0028, (x0 + x1) / 2, -0.177, -0.0125); line(0.0028, 0.06, x0 - 0.02, -0.206, -0.004); line(0.0028, 0.06, x1 + 0.04, -0.206, -0.004);
  B.dark.add(roundBox(0.08, 0.016, 0.01, 0.004, 2).translate((x0 + x1) / 2, T - 0.192, R - 0.0105));

  // --- instruments: a hood with one hump per dial, a metal edge around both ---
  const on = (g) => g.applyMatrix4(gauge.matrix), r0 = faceH / 2 + 0.003;
  const hump = (grow, z) => twinHood(r0 + grow, 0.045 + grow).map(([x, y]) => new THREE.Vector3(x, y, z));
  const rows = [hump(0, 0.008), hump(0.001, -0.05), hump(0.006, -0.059), hump(0.013, -0.055), hump(0.018, -0.03), hump(0.026, 0.07)], N = rows[0].length - 1;
  B.dash.add(uv(on(surface(N, rows.length * 4 - 4, (u, v, o) => { const i = Math.round(u * N), f = v * (rows.length - 1), j = Math.min(rows.length - 2, Math.floor(f)); o.lerpVectors(rows[j][i], rows[j + 1][i], f - j); }, (n, p) => n.z < 0 || n.dot(p) < 0))));
  B.metal.add(on(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hump(0.003, -0.0575)), 90, 0.0022, 8)));
  B.dark.add(on(new THREE.ShapeGeometry(new THREE.Shape(hump(0.004, 0).map((p) => new THREE.Vector2(p.x, p.y))), 1).rotateY(Math.PI).translate(0, 0, 0.005)));
  B.dash.add(uv(on(roundBox(0.25, 0.03, 0.07, 0.012, 3).translate(0, -r0 + 0.004, 0.004))));
  // Vent beside them at the door, start button and stalks at the column.
  const tall = (x, w = 0.066) => { vent(B, x, T - 0.103, R - 0.004, w, 0.078, { slats: 4 }); B.metal.add(frameTube(w + 0.018, 0.096, 0.018, 0.0028).translate(x, T - 0.103, R - 0.012)); };
  tall(wide - 0.055); tall(-(wide - 0.055));
  B.metal.add(new THREE.CylinderGeometry(0.019, 0.02, 0.008, 32).rotateX(Math.PI / 2).translate(0.17, T - 0.185, R - 0.014));
  B.accent.add(new THREE.CylinderGeometry(0.0145, 0.0145, 0.004, 32).rotateX(Math.PI / 2).translate(0.17, T - 0.185, R - 0.0195));
  for (const s of [1, -1]) {
    B.dark.add(new THREE.CylinderGeometry(0.005, 0.006, 0.12, 12).rotateZ(Math.PI / 2 - s * 0.12).translate(seat.wheel.x + s * 0.085, T - 0.118, R - 0.012));
    B.dark.add(roundBox(0.036, 0.017, 0.013, 0.005, 2).rotateZ(s * 0.12).translate(seat.wheel.x + s * 0.145, T - 0.11, R - 0.012));
  }

  // --- centre: screen between two upright vents in one metal frame, three climate dials below ---
  const CW = 0.292, CH = 0.118, cy = T - 0.1, cz = R - 0.022;
  B.panel.add(uv(roundBox(CW, CH, 0.05, 0.02, 4).translate(0, cy, cz + 0.022)));
  B.metal.add(frameTube(CW - 0.006, CH - 0.006, 0.024, 0.0042).translate(0, cy, cz - 0.003));
  for (const s of [1, -1]) vent(B, s * 0.112, cy, cz - 0.004, 0.038, 0.088, { slats: 3, upright: true });
  B.dark.add(roundBox(0.162, 0.1, 0.008, 0.005, 2).translate(0, cy, cz - 0.004));
  picture(new THREE.PlaneGeometry(0.148, 0.148 * 352 / 512 * 0.86).rotateY(Math.PI).translate(0, cy, cz - 0.0086), screenPicture(), { glow: 1.15, roughness: 0.25 });
  const ky = T - 0.2, kz = R - 0.026;
  B.panel.add(uv(roundBox(0.25, T - 0.16 - yTop + 0.02, 0.07, 0.016, 3).translate(0, (T - 0.16 + yTop) / 2, kz + 0.034)));
  B.metal.add(roundBox(0.222, 0.062, 0.006, 0.003, 2).translate(0, ky, kz - 0.002));
  for (const [i, x] of [0.07, 0, -0.07].entries()) {
    B.dark.add(new THREE.CylinderGeometry(0.0265, 0.028, 0.008, 40).rotateX(Math.PI / 2).translate(x, ky, kz - 0.007));
    B.metal.add(new THREE.TorusGeometry(0.0262, 0.0015, 8, 44).translate(x, ky, kz - 0.0112));
    for (let k = 0; k < 9; k++) { const a = Math.PI * (1.2 - 1.4 * k / 8); (i === 1 && k > 4 ? B.accent : B.mirror).add(roundBox(0.0012, 0.003, 0.001, 0.0004, 1).translate(0, 0.0228, 0).rotateZ(a - Math.PI / 2).translate(x, ky, kz - 0.0115)); }
    B.dark.add(new THREE.CylinderGeometry(0.0165, 0.019, 0.017, 32).rotateX(Math.PI / 2).translate(x, ky, kz - 0.0185));
    B.metal.add(roundBox(0.0025, 0.014, 0.0015, 0.0006, 1).translate(0, 0.0075, 0).rotateZ([0.7, -0.5, 0.1][i]).translate(x, ky, kz - 0.0277));
  }

  // --- console: broad, with a metal edge on each side, T-handle, cup holders, arm rest ---
  const z0 = R - 0.0, z1 = seatZ - 0.1, hw = 0.112, sag = (t) => 0.02 * smooth(0, 0.35, t);
  const ring = [[-hw, -consoleH], [hw, -consoleH], [hw, -0.04], [hw - 0.004, -0.014], [hw - 0.018, 0], [-(hw - 0.018), 0], [-(hw - 0.004), -0.014], [-hw, -0.04]];
  B.dash.add(uv(proSweep(18, ring.length, (i, j) => { const t = i / 17; return [ring[j][0] * (1 - 0.08 * t), yTop + ring[j][1] + (ring[j][1] < -0.1 ? 0 : 0.02 - sag(t)), z0 + (z1 - z0) * t]; })));
  for (const s of [1, -1]) B.metal.add(proSweep(16, 4, (i, j) => { const t = i / 15 * 0.66; return [s * ((hw - 0.011) * (1 - 0.08 * t) + [0.006, 0.006, -0.006, -0.006][j]), yTop + 0.02 - sag(t) + [-0.009, 0.0005, 0.0035, -0.004][j], z0 - 0.02 + (z1 - z0) * t]; }));
  const g0 = new THREE.Vector3(-0.028, yTop + 0.003, seatZ + 0.6);
  B.panel.add(uv(roundBox(0.142, 0.008, 0.175, 0.0035, 2).translate(0, g0.y, g0.z + 0.004)));
  B.metal.add(frameTube(0.104, 0.12, 0.028, 0.0036).rotateX(Math.PI / 2).translate(g0.x, g0.y + 0.0045, g0.z));
  gearBoot(B, uv, new THREE.Vector3(g0.x, g0.y + 0.003, g0.z), { width: 0.036, height: 0.088 });
  B.metal.add(withStick(new THREE.CylinderGeometry(0.0075, 0.009, 0.075, 16).rotateX(-0.2).translate(g0.x, g0.y + 0.125, g0.z - 0.024)));
  B.metal.add(withStick(proSweep(13, 20, (i, j) => { // T-handle: a bar that swells in the middle
    const t = i / 12 * 2 - 1, r = 0.0135 * Math.sqrt(Math.max(0.02, 1 - Math.abs(t) ** 9)) * (1 + 0.22 * (1 - t * t)), a = j / 20 * Math.PI * 2;
    return [g0.x + t * 0.042, g0.y + 0.17 + Math.sin(a) * r, g0.z - 0.033 + Math.cos(a) * r * 1.15];
  })));
  B.accent.add(withStick(new THREE.CylinderGeometry(0.006, 0.006, 0.004, 20).rotateZ(Math.PI / 2).translate(g0.x + 0.042, g0.y + 0.17, g0.z - 0.033)));
  for (const k of [0, 1]) {
    const z = seatZ + 0.425 - k * 0.095;
    B.dark.add(new THREE.CylinderGeometry(0.036, 0.034, 0.003, 36).translate(-0.04, yTop + 0.0015, z));
    B.metal.add(new THREE.TorusGeometry(0.0375, 0.0028, 8, 44).rotateX(Math.PI / 2).translate(-0.04, yTop + 0.002, z));
  }
  B.dash.add(uv(roundBox(0.19, 0.085, 0.28, 0.03, 4).translate(0, yTop + 0.022, seatZ + 0.02)));
  for (const s of [1, -1]) B.seam.add(seam(0.22).rotateX(Math.PI / 2).rotateY(Math.PI / 2).translate(s * 0.055, yTop + 0.0652, seatZ + 0.02));
  B.dark.add(uv(roundBox(0.058, 0.026, 0.12, 0.01, 2).translate(pivot.x - 0.012, pivot.y + 0.004, pivot.z)));
  pedals(B, floor, R);

  // --- door cards: leather with a rising arm rest, a long metal pull, stitched panel, speaker in a ring ---
  const zF = R + 0.1, zB = seatZ - 0.5, span = zF - zB;
  const card = (h, z) => {
    const q = h - 0.1 * ((z - zB) / span - 0.5); // everything climbs to the front
    const rest = smooth(0.42, 0.52, q) * (1 - smooth(0.57, 0.65, q)) * smooth(zB - 0.02, zB + 0.18, z) * (1 - smooth(zF - 0.28, zF - 0.08, z));
    return 0.012 + 0.024 * smooth(0.87, 0.95, h) - 0.02 * smooth(0.985, 1, h) + 0.058 * rest + 0.016 * (1 - smooth(0.28, 0.42, q));
  };
  for (const s of [1, -1]) {
    const { x, skin, H } = doorSkin({ seat, surface, s, card }), y = (h) => floor + H * h;
    B.dash.add(uv(skin(0, 1, zB, zF, 0, 54, 50)));
    B.cloth.add(uv(skin(0.7, 0.845, zB + 0.05, zF - 0.14, 0.003, 36, 8), 10));
    B.accent.add(uv(skin(0.852, 0.859, zB + 0.05, zF - 0.14, 0.0035, 36, 1)));
    const hz = seatZ + 0.36, bar = (t) => [x(0.77 + 0.03 * t, hz + 0.16 * t, 0.03 * Math.sin(Math.PI * t) + 0.004), y(0.755 + 0.035 * t), hz - 0.06 + 0.22 * t];
    B.metal.add(proSweep(18, 10, (i, j) => { const a = j / 10 * Math.PI * 2, p = bar(i / 17); return [p[0] + Math.cos(a) * 0.006, p[1] + Math.sin(a) * 0.0095, p[2]]; }));
    for (const k of [0, 1]) B.dark.add(roundBox(0.018, 0.007, 0.03, 0.002, 1).translate(s * (side - 0.056), y(0.597) + 0.004 * k, hz - 0.02 + k * 0.045));
    const sz = zF - 0.17, sx = x(0.24, sz, 0.004);
    speaker(B, s, sx, y(0.25), sz, 0.07);
    B.metal.add(new THREE.TorusGeometry(0.0755, 0.0036, 8, 48).rotateY(Math.PI / 2).translate(sx - s * 0.002, y(0.25), sz));
  }
  footWalls(B, uv, { top: T - 0.11, floor, side, z: zF + 0.17 });
  return { ...own, stick: { foot: g0, knob: new THREE.Vector3(g0.x, g0.y + 0.17, g0.z - 0.033), pose: 'tee' }, update() {} };
}

/** Steering wheel in mount space (as gtWheel): thick rim, a round-cornered pad in a metal ring, a forked metal lower spoke. */
export function muscleWheel(W, { rim, tube, dish }) {
  W.rim.add(new THREE.TorusGeometry(rim, tube * 1.04, 24, 120));
  const zPad = dish * 0.72, axis = new THREE.Vector3(0, 0, 1), sec = [[-1, 0.004], [-0.84, -0.006], [0, -0.0085], [0.84, -0.006], [1, 0.004], [0.8, 0.011], [-0.8, 0.011]];
  const r0 = 0.045, L = rim - tube * 0.35 - r0;
  const arm = (bucket, a, w0, w1, shift = 0, from = 0) => bucket.add(proSweep(14, sec.length, (i, j) => {
    const t = from + (1 - from) * i / 13, e = 3 * t * t - 2 * t ** 3, half = w0 + (w1 - w0) * t;
    return new THREE.Vector3(r0 + L * t, sec[j][0] * half + shift * (0.75 + 0.6 * t), zPad * (1 - e) + sec[j][1]).applyAxisAngle(axis, a).toArray();
  }));
  for (const a of [0.1, Math.PI - 0.1]) {
    arm(W.dark, a, 0.033, 0.02);
    // Switch plate on each side spoke: metal edge, two keys.
    W.spoke.add(proSweep(8, 4, (i, j) => { const t = 0.36 + 0.42 * i / 7, e = 3 * t * t - 2 * t ** 3, q = [[-0.023, -0.0078], [0.023, -0.0078], [0.023, -0.0102], [-0.023, -0.0102]][j]; return new THREE.Vector3(r0 + L * t, q[0] * (1 - 0.3 * t), zPad * (1 - e) + q[1]).applyAxisAngle(axis, a).toArray(); }));
    for (const k of [-1, 1]) W.dark.add(proSweep(5, 4, (i, j) => { const t = 0.42 + 0.3 * i / 4, e = 3 * t * t - 2 * t ** 3, q = [[-0.0055, -0.01], [0.0055, -0.01], [0.0055, -0.0122], [-0.0055, -0.0122]][j]; return new THREE.Vector3(r0 + L * t, q[0] + k * 0.0078, zPad * (1 - e) + q[1]).applyAxisAngle(axis, a).toArray(); }));
  }
  nitroButtons(W, { arm: 'dark', foot: [0.112, 0.018, 0.008], wide: 0.022, neck: 0.013, thick: 0.009, trim: 'spoke' });
  for (const s of [1, -1]) arm(W.spoke, -Math.PI / 2, 0.0085, 0.0125, s * 0.0255, 0.05);
  // Pad: a wide rounded shape, domed, with a metal ring laid into its edge.
  const edge = (a) => { const q = Math.cos(a), s = Math.sin(a); return 1 / (Math.abs(q / 0.068) ** 3.2 + Math.abs(s / (s > 0 ? 0.044 : 0.055)) ** 3.2) ** (1 / 3.2); };
  W.dark.add(proSweep(10, 56, (i, j) => { const t = i / 9 * Math.PI / 2, a = j / 56 * Math.PI * 2, r = edge(a) * Math.max(0.02, Math.cos(t)) ** 0.45; return [Math.cos(a) * r, Math.sin(a) * r, zPad + 0.01 - 0.03 * Math.sin(t)]; }));
  const loop = Array.from({ length: 48 }, (_, j) => { const a = j / 48 * Math.PI * 2, r = edge(a) * 0.76; return new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, zPad - 0.0175); });
  W.spoke.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(loop, true), 120, 0.0022, 8, true));
  // Two chevrons on the pad (the car's own sign).
  for (const y of [0.006, -0.006]) for (const s of [1, -1]) W.marker.add(roundBox(0.016, 0.0042, 0.002, 0.0008, 1).rotateZ(s * 0.5).translate(s * 0.0062, y, zPad - 0.0208));
}
