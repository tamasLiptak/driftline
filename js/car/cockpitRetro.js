// Dash, console, door cards and steering wheel of the Kaido: a flat, boxy cabin of the eighties. Built from the cabin
// measurements like cockpitGt.js. Body space; `B` holds one bucket per material.
import * as THREE from 'three';
import { roundBox } from './shell.js';
import { proSweep } from './solids.js';
import { doorSkin, footWalls, gearBoot, nitroButtons, ownParts, pedals, smooth, speaker, vent, withStick } from './cockpitParts.js';

/** Radio with slider heater controls below it. Colour left, lit parts right. */
function stackPicture() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 384;
  const g = c.getContext('2d');
  const box = (x, y, w, h, r, style) => { g.fillStyle = style; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
  const text = (s, x, y, size, style) => { g.fillStyle = style; g.font = `600 ${size}px system-ui, sans-serif`; g.fillText(s, x, y); };
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const lit of [false, true]) {
    const plain = (...a) => { if (!lit) box(...a); };
    g.save(); g.translate(lit ? 512 : 0, 0);
    g.fillStyle = lit ? '#000' : '#17191b'; g.fillRect(0, 0, 512, 384);
    // Radio: tuning scale with a red pointer, cassette slot, push buttons, two knobs.
    plain(10, 10, 492, 176, 6, '#0a0b0c'); plain(14, 14, 484, 168, 5, '#22252a');
    box(112, 26, 288, 52, 3, lit ? '#0d2a1c' : '#0b1410');
    for (let k = 0; k <= 24; k++) { g.fillStyle = lit ? '#6fe39a' : '#47705a'; g.fillRect(126 + k * 10.8, 54, 2, k % 4 ? 8 : 15); }
    ['88', '92', '96', '100', '104', '108'].forEach((s, k) => text(s, 134 + k * 49, 40, 17, lit ? '#6fe39a' : '#47705a'));
    box(276, 30, 4, 44, 1, lit ? '#ff4428' : '#b02a1a');
    plain(112, 92, 288, 34, 3, '#050505'); plain(116, 96, 280, 12, 2, '#303439');
    for (let k = 0; k < 5; k++) { plain(114 + k * 58, 138, 52, 32, 3, '#3a3e43'); plain(116 + k * 58, 140, 48, 8, 2, '#565b61'); }
    // Heater: three sliders over their scales, a blue to red temperature wedge.
    plain(10, 200, 492, 174, 6, '#101214');
    const ink = lit ? '#a8d8b8' : '#b5bbc0';
    for (const [k, at] of [0.3, 0.72, 0.5].entries()) {
      const y = 232 + k * 50;
      plain(96, y - 4, 330, 8, 4, '#000');
      for (let i = 0; i <= 10; i++) { g.fillStyle = k === 1 ? (i < 5 ? '#4aa8ff' : '#ff5a3c') : ink; g.globalAlpha = lit ? 0.7 : 0.9; g.fillRect(100 + i * 32, y + 10, 3, 7); g.globalAlpha = 1; }
      plain(96 + at * 318, y - 13, 16, 26, 3, '#c9cdd0'); plain(102 + at * 318, y - 11, 4, 22, 1, '#2a2d30');
      text(['AIR', 'TEMP', 'FAN'][k], 52, y + 2, 19, ink);
      text(['MAX', 'HOT', '4'][k], 460, y + 2, 17, ink);
    }
    g.restore();
  }
  return c;
}

/**
 * Adds everything between the windscreen and the front seats; same call and result as gtCabin().
 */
export function retroCabin({ B, seat, gauge, faceW, faceH, wide, uv, seam, surface, glassZ, pivot }) {
  const { dashTop: T, dashRear: R, floor, side, seatZ, belt, consoleH } = seat, yTop = floor + consoleH;
  const { own, picture } = ownParts();

  // --- dash: flat top, a thick square edge, a tray under it, then the lower box ---
  B.dash.add(uv(surface(48, 12, (u, v, o) => {
    const x = (u * 2 - 1) * (wide + 0.005);
    o.set(x, T - 0.016 + 0.008 * Math.sin(Math.PI * Math.min(1, v * 1.1)) - 0.018 * v * v, R + 0.02 + (glassZ(Math.abs(x)) - R - 0.02) * v);
  }, (n) => n.y > 0)));
  const face = [[0.02, 0], [0, -0.001], [-0.011, -0.006], [-0.016, -0.016], [-0.016, -0.04], [-0.016, -0.068], [-0.01, -0.078], [0.02, -0.082], [0.036, -0.086], [0.036, -0.118], [0.004, -0.122], [-0.004, -0.13], [-0.005, -0.17], [-0.004, -0.21], [0.012, -0.224], [0.06, -0.25], [0.14, -0.262]];
  const behind = (x, dy) => (Math.abs(x - seat.wheel.x) < 0.222 && dy > -0.112 ? 0.05 : -1); // room for the instruments
  B.dash.add(uv(surface(64, face.length * 3 - 3, (u, v, o) => {
    const f = v * (face.length - 1), i = Math.min(face.length - 2, Math.floor(f + 1e-6)), t = f - i;
    const x = (u * 2 - 1) * wide, dy = face[i][1] + (face[i + 1][1] - face[i][1]) * t;
    o.set(x, T - 0.016 + dy, R + Math.max(behind(x, dy), face[i][0] + (face[i + 1][0] - face[i][0]) * t));
  }, (n) => n.z < 0)));
  B.seam.add(seam(wide + 0.08, 0.004).translate(-(wide - 0.08) / 2, T - 0.028, R - 0.0172));
  // Glove box with its gaps and a latch, a thin red line in the tray.
  const x0 = -0.16, x1 = -(wide - 0.05), gx = (x0 + x1) / 2, gw = x0 - x1, line = (w, h, x, y) => B.dark.add(roundBox(w, h, 0.003, 0.0008, 1).translate(x, T + y, R - 0.0048));
  line(gw, 0.0028, gx, -0.218); line(gw, 0.0028, gx, -0.146); line(0.0028, 0.072, x0, -0.182); line(0.0028, 0.072, x1, -0.182);
  B.dark.add(roundBox(0.075, 0.022, 0.008, 0.004, 2).translate(gx, T - 0.163, R - 0.006));
  B.metal.add(roundBox(0.05, 0.008, 0.008, 0.003, 1).translate(gx, T - 0.16, R - 0.009));
  B.accent.add(roundBox(gw, 0.0035, 0.004, 0.0015, 1).translate(gx, T - 0.131, R + 0.0335));

  // --- instrument box: wide and square, the dials between two pods with rotary switches ---
  const on = (g) => g.applyMatrix4(gauge.matrix), HW = 0.238, h = faceH / 2;
  const hood = [[0.09, h + 0.004], [0.09, h + 0.03], [0.02, h + 0.034], [-0.052, h + 0.029], [-0.061, h + 0.022], [-0.06, h + 0.014], [-0.05, h + 0.009], [0.0, h + 0.004]];
  B.dash.add(uv(on(proSweep(8, hood.length, (i, j) => { const e = [0, 0.012, 0.03, 0.2, 0.8, 0.97, 0.988, 1][i], d = Math.min(e, 1 - e), drop = 0.006 * Math.max(0, 1 - d / 0.03) ** 2; return [HW * (1 - 2 * e), hood[j][1] - drop, hood[j][0] + drop * 0.6]; }))));
  for (const s of [1, -1]) {
    const cheek = [[0.09, -h - 0.02], [0.09, h + 0.026], [-0.05, h + 0.022], [-0.053, h + 0.01], [-0.02, -h - 0.012], [-0.012, -h - 0.02]];
    B.dash.add(uv(on(proSweep(2, cheek.length, (i, j) => [s * (HW - 0.001 - 0.013 * i), cheek[j][1], cheek[j][0]]))));
    // Pod: grey panel with two switches, each a ring, a knob and its grip bar.
    const px = s * (faceW / 2 + 0.047);
    B.panel.add(uv(on(roundBox(0.092, faceH + 0.028, 0.04, 0.007, 2).translate(px, 0, 0.008))));
    for (const y of [0.037, -0.037]) {
      B.dark.add(on(new THREE.CylinderGeometry(0.031, 0.032, 0.006, 36).rotateX(Math.PI / 2).translate(px, y, -0.0135)));
      for (let k = 0; k < 7; k++) { const a = Math.PI * (-0.1 + k * 0.2); B.mirror.add(on(roundBox(0.0012, 0.004, 0.001, 0.0004, 1).translate(0, 0.0275, 0).rotateZ(a - Math.PI / 2).translate(px, y, -0.0168))); }
      B.dark.add(on(new THREE.CylinderGeometry(0.0215, 0.0235, 0.016, 32).rotateX(Math.PI / 2).translate(px, y, -0.023)));
      B.panel.add(on(roundBox(0.0105, 0.042, 0.014, 0.004, 2).rotateZ(y > 0 ? 0.5 : -0.25).translate(px, y, -0.0335)));
    }
  }
  B.dark.add(on(roundBox(faceW + 0.004, faceH + 0.028, 0.02, 0.004, 1).translate(0, 0, 0.0125)));
  for (const s of [1, -1]) B.dash.add(uv(on(roundBox(0.006, faceH + 0.028, 0.05, 0.0025, 1).translate(s * (faceW / 2 + 0.001), 0, 0.004))));
  B.dash.add(uv(on(roundBox(HW * 2 - 0.004, 0.018, 0.07, 0.006, 2).translate(0, -h - 0.013, 0.014))));
  // Stalks on the steering column.
  for (const s of [1, -1]) {
    B.dark.add(new THREE.CylinderGeometry(0.005, 0.006, 0.12, 12).rotateZ(Math.PI / 2 - s * 0.12).translate(seat.wheel.x + s * 0.085, T - 0.098, R - 0.012));
    B.dark.add(roundBox(0.036, 0.017, 0.013, 0.005, 2).rotateZ(-s * -0.12).translate(seat.wheel.x + s * 0.145, T - 0.09, R - 0.012));
  }

  // --- centre: clock panel and slat vents in the edge of the dash, the stack below ---
  const cx = -0.022;
  for (const k of [-1, 1]) vent(B, cx + k * 0.053, T - 0.054, R - 0.018, 0.088, 0.044, { slats: 5, frame: 'panel' });
  vent(B, -(wide - 0.062), T - 0.054, R - 0.018, 0.088, 0.044, { slats: 5, frame: 'panel' });
  const sh = T - 0.094 - yTop, sz = R - 0.022;
  B.dash.add(uv(roundBox(0.236, sh + 0.02, 0.15, 0.008, 2).translate(0, yTop + sh / 2 - 0.006, sz + 0.075)));
  B.panel.add(uv(roundBox(0.212, sh - 0.012, 0.01, 0.004, 1).translate(0, yTop + sh / 2, sz - 0.002)));
  const FW = 0.19, FH = FW * 384 / 512, fy = yTop + sh - 0.012 - FH / 2;
  picture(new THREE.PlaneGeometry(FW, FH).rotateY(Math.PI).translate(0, fy, sz - 0.0078), stackPicture(), { glow: 0.7, roughness: 0.5 });
  for (const s of [1, -1]) { // radio knobs
    const x = s * FW * 0.403, y = fy + FH * (0.5 - 58 / 384);
    B.dark.add(new THREE.CylinderGeometry(0.0125, 0.0135, 0.014, 24).rotateX(Math.PI / 2).translate(x, y, sz - 0.014));
    B.metal.add(new THREE.CylinderGeometry(0.0085, 0.009, 0.006, 24).rotateX(Math.PI / 2).translate(x, y, sz - 0.0235));
  }

  // --- low console with a gear lever in a rubber boot, hand brake plinth, coin tray ---
  const z0 = R + 0.02, z1 = seatZ - 0.08, ring = [[-0.098, -consoleH], [0.098, -consoleH], [0.098, -0.03], [0.095, -0.008], [0.086, 0], [-0.086, 0], [-0.095, -0.008], [-0.098, -0.03]];
  B.dash.add(uv(proSweep(12, ring.length, (i, j) => { const t = i / 11; return [ring[j][0] * (1 - 0.1 * t), yTop + ring[j][1] - 0.03 * smooth(0.45, 0.62, t), z0 + (z1 - z0) * t]; })));
  const g0 = new THREE.Vector3(-0.034, yTop + 0.002, seatZ + 0.6);
  B.panel.add(uv(roundBox(0.118, 0.008, 0.16, 0.003, 1).translate(g0.x, g0.y, g0.z)));
  const follow = (y) => smooth(0.004, 0.08, y - g0.y); // from the plate to the top of the boot
  for (let k = 0; k < 4; k++) { const r = 0.047 - k * 0.0085; B.dark.add(withStick(roundBox(r * 2, 0.013, r * 2, 0.006, 2).translate(g0.x, g0.y + 0.009 + k * 0.011, g0.z - k * 0.003), follow)); } // bellows
  gearBoot(B, uv, new THREE.Vector3(g0.x, g0.y + 0.044, g0.z - 0.01), { bucket: 'dark', width: 0.01, height: 0.04, pleats: 4, share: (t) => follow(g0.y + 0.044 + 0.04 * t) });
  B.metal.add(withStick(new THREE.CylinderGeometry(0.0055, 0.0065, 0.15, 12).rotateX(-0.2).translate(g0.x, g0.y + 0.135, g0.z - 0.03)));
  B.dark.add(withStick(new THREE.LatheGeometry([[0.0001, 0.044], [0.013, 0.043], [0.0215, 0.035], [0.0245, 0.023], [0.0215, 0.01], [0.012, 0.001], [0.008, 0]].reverse().map(([r, y]) => new THREE.Vector2(r, y)), 28).rotateX(-0.2).translate(g0.x, g0.y + 0.203, g0.z - 0.044)));
  B.mirror.add(withStick(new THREE.CylinderGeometry(0.0115, 0.0115, 0.002, 24).rotateX(-0.2).translate(g0.x, g0.y + 0.2465, g0.z - 0.053)));
  B.dark.add(uv(roundBox(0.062, 0.03, 0.15, 0.008, 2).translate(pivot.x - 0.012, pivot.y - 0.004, pivot.z)));
  B.dark.add(roundBox(0.1, 0.012, 0.13, 0.004, 1).translate(0, yTop - 0.027, seatZ + 0.16));
  B.metal.add(roundBox(0.09, 0.003, 0.12, 0.001, 1).translate(0, yTop - 0.0215, seatZ + 0.16));
  pedals(B, floor, R);

  // --- door cards: cloth panel, square arm rest, recessed opener, window crank, map pocket ---
  const zF = R + 0.1, zB = seatZ - 0.5;
  const card = (q, z) => {
    const rest = smooth(0.5, 0.535, q) * (1 - smooth(0.6, 0.625, q)) * smooth(zB + 0.06, zB + 0.12, z) * (1 - smooth(zF - 0.27, zF - 0.2, z));
    const pocket = (1 - smooth(0.3, 0.33, q)) * smooth(0.04, 0.07, q) * smooth(zB + 0.16, zB + 0.2, z) * (1 - smooth(zF - 0.34, zF - 0.3, z));
    return 0.012 + 0.018 * smooth(0.91, 0.95, q) - 0.018 * smooth(0.985, 1, q) + 0.045 * rest + 0.03 * pocket;
  };
  for (const s of [1, -1]) {
    const { x, skin, H } = doorSkin({ seat, surface, s, card }), y = (q) => floor + H * q;
    B.dash.add(uv(skin(0, 1, zB, zF, 0, 60, 60)));
    B.cloth.add(uv(skin(0.64, 0.89, zB + 0.04, zF - 0.06, 0.003, 40, 8), 10));
    B.cloth.add(uv(skin(0.36, 0.49, zB + 0.04, zF - 0.3, 0.003, 40, 6), 10));
    B.metal.add(uv(skin(0.898, 0.905, zB + 0.04, zF - 0.06, 0.004, 40, 1)));
    const hz = seatZ + 0.52, hx = x(0.76, hz);
    B.dark.add(roundBox(0.012, 0.05, 0.105, 0.004, 2).translate(hx - s * 0.004, y(0.77), hz));
    B.metal.add(roundBox(0.008, 0.024, 0.066, 0.003, 2).translate(hx - s * 0.012, y(0.77), hz));
    // Window crank: boss, arm, knob.
    const cz = hz - 0.2, cy = y(0.72), bx = x(0.72, cz) - s * 0.006;
    B.dark.add(new THREE.CylinderGeometry(0.016, 0.018, 0.016, 24).rotateZ(Math.PI / 2).translate(bx, cy, cz));
    B.dark.add(roundBox(0.009, 0.1, 0.018, 0.004, 2).translate(0, 0.042, 0).rotateX(-0.7).translate(bx - s * 0.012, cy, cz));
    B.dark.add(new THREE.CylinderGeometry(0.0095, 0.011, 0.028, 18).rotateZ(Math.PI / 2).translate(bx - s * 0.028, cy + 0.067, cz - 0.056));
    speaker(B, s, x(0.24, zF - 0.17, 0.004), y(0.26), zF - 0.17, 0.062);
  }
  footWalls(B, uv, { top: T - 0.11, floor, side, z: zF + 0.17 });
  return { ...own, stick: { foot: g0, knob: new THREE.Vector3(g0.x, g0.y + 0.226, g0.z - 0.0487), pose: 'knob' }, update() {} };
}

/** Steering wheel in mount space (as gtWheel): thin round rim, three flat spokes and a big angular pad. */
export function retroWheel(W, { rim, tube, dish }) {
  W.rim.add(new THREE.TorusGeometry(rim, tube * 0.92, 24, 112));
  const r0 = 0.04, r1 = rim - tube * 0.4, L = r1 - r0, zPad = dish * 0.7, z = new THREE.Vector3(0, 0, 1);
  const sec = [[-1, 0.005], [-1, -0.003], [-0.8, -0.008], [0.8, -0.008], [1, -0.003], [1, 0.005]];
  for (const [a, w0, w1] of [[-0.16, 0.034, 0.024], [Math.PI + 0.16, 0.034, 0.024], [-Math.PI / 2, 0.034, 0.026]]) {
    const at = (t, across, h) => { const e = 3 * t * t - 2 * t ** 3; return new THREE.Vector3(r0 + L * t, across * (w0 + (w1 - w0) * t), zPad * (1 - e) + h).applyAxisAngle(z, a).toArray(); };
    W.dark.add(proSweep(12, sec.length, (i, j) => at(i / 11, ...sec[j])));
    const slot = [[-0.45, -0.0078], [0.45, -0.0078], [0.45, -0.0095], [-0.45, -0.0095]];
    W.spoke.add(proSweep(6, 4, (i, j) => at(0.5 + 0.34 * i / 5, ...slot[j])));
  }
  nitroButtons(W, { arm: 'dark', foot: [0.112, 0, 0.006], wide: 0.021, neck: 0.0115, thick: 0.007, square: 1 });
  // Pad: six corners, wide at the top, with a bevel all round.
  const P = [[0.05, 0.042], [0.075, 0.012], [0.04, -0.056], [-0.04, -0.056], [-0.075, 0.012], [-0.05, 0.042]], M = P.length;
  const point = (j, k, depth) => { const q = P[j % M], l = Math.hypot(...q); return [q[0] * (1 - k / l), q[1] * (1 - k / l), depth]; };
  const rows = [[0, zPad + 0.012], [0, zPad - 0.012], [0.002, zPad - 0.016], [0.011, zPad - 0.023], [0.014, zPad - 0.024], [0.05, zPad - 0.0255]];
  W.dark.add(proSweep(rows.length, M * 4, (i, j) => { const t = (j % 4) / 4, a = point(Math.floor(j / 4), ...rows[i]), b = point(Math.floor(j / 4) + 1, ...rows[i]), e = t === 0 ? 0.06 : t; return a.map((v, q) => v + (b[q] - v) * e); }));
  // Two slanted strokes on the pad (the car's own sign).
  for (const x of [0.0055, -0.0055]) W.marker.add(roundBox(0.0055, 0.022, 0.002, 0.0008, 1).rotateZ(-0.35).translate(x, -0.004, zPad - 0.0262));
}
