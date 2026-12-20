// Dash, centre stack, console, door cards and steering wheel of the Raijin, built from the cabin measurements like
// the plain trim in cockpit.js. Body space; `B` holds one bucket per material.
import * as THREE from 'three';
import { roundBox } from './shell.js';
import { loftRings, proSweep } from './solids.js';

const STACK_W = 0.256;

/** Centre stack face: audio unit, climate controls, switches. Colour left, lit parts right, on one canvas. */
function stackPicture() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 512;
  const g = c.getContext('2d');
  const box = (x, y, w, h, r, style) => { g.fillStyle = style; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
  const text = (s, x, y, size, style, weight = 600) => { g.fillStyle = style; g.font = `${weight} ${size}px system-ui, sans-serif`; g.fillText(s, x, y); };
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const lit of [false, true]) {
    const o = lit ? 512 : 0, plain = (x, y, w, h, r, style) => { if (!lit) box(x, y, w, h, r, style); };
    g.fillStyle = lit ? '#000' : '#15171a'; g.fillRect(o, 0, 512, 512);
    g.save(); g.translate(o, 0);
    // Switch row with the hazard light.
    for (let k = 0; k < 5; k++) { plain(34 + k * 92, 14, 78, 46, 7, '#24272b'); plain(36 + k * 92, 16, 74, 20, 6, '#2f3338'); }
    g.strokeStyle = lit ? '#ff3020' : '#d6281c'; g.lineWidth = 5; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(257, 24); g.lineTo(274, 50); g.lineTo(240, 50); g.closePath(); g.stroke();
    for (const k of [0, 1, 3, 4]) { g.fillStyle = lit ? '#2f8f5a' : '#7d858d'; g.fillRect(62 + k * 92, 44, 22, 4); }
    // Audio: display, station keys, two knobs.
    plain(20, 76, 472, 176, 12, '#0b0c0e'); plain(26, 82, 460, 164, 9, '#1b1e22');
    box(104, 94, 304, 70, 6, lit ? '#06222c' : '#050a0d');
    text('FM2  98.6', 238, 130, 42, lit ? '#59d4ff' : '#1d5468', 700); text('VOL 12', 360, 108, 15, lit ? '#59d4ff' : '#1d5468');
    for (let k = 0; k < 6; k++) { plain(104 + k * 51, 182, 46, 40, 5, '#30343a'); text(String(k + 1), 127 + k * 51, 202, 20, lit ? '#b8c6cf' : '#c6ccd2'); }
    for (const x of [62, 450]) {
      if (!lit) { const k = g.createRadialGradient(x - 8, 146, 3, x, 154, 32); k.addColorStop(0, '#6d747b'); k.addColorStop(0.7, '#2c3035'); k.addColorStop(1, '#101214'); g.fillStyle = k; g.beginPath(); g.arc(x, 154, 32, 0, 7); g.fill(); }
      g.fillStyle = lit ? '#b8c6cf' : '#dfe4e8'; g.fillRect(x - 2, 126, 4, 12);
    }
    // Climate: scales around three knobs (the knobs themselves are solid).
    plain(20, 268, 472, 232, 12, '#111316');
    for (const [x, from, to] of [[104, '#4aa8ff', '#ff5a3c'], [256, '#c9d2d9', '#c9d2d9'], [408, '#c9d2d9', '#c9d2d9']]) {
      for (let k = 0; k <= 10; k++) {
        const a = Math.PI * (0.78 + 1.44 * k / 10);
        g.strokeStyle = x === 104 ? (k < 5 ? from : to) : from; g.globalAlpha = lit ? 0.8 : 1; g.lineWidth = k % 5 ? 3 : 5;
        g.beginPath(); g.moveTo(x + Math.cos(a) * 66, 384 + Math.sin(a) * 66); g.lineTo(x + Math.cos(a) * 76, 384 + Math.sin(a) * 76); g.stroke(); g.globalAlpha = 1;
      }
    }
    const ink = lit ? '#9fb0bb' : '#b9c0c7';
    text('TEMP', 104, 476, 17, ink); text('FAN', 256, 476, 17, ink); text('MODE', 408, 476, 17, ink);
    g.restore();
  }
  return c;
}

/** Centre display: boost dial on the left, two bar rows on the right. Needle and bars are meshes. */
function displayPicture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 320;
  const g = c.getContext('2d');
  g.fillStyle = '#04080c'; g.fillRect(0, 0, 512, 320);
  g.fillStyle = '#0b1a24'; g.fillRect(0, 0, 512, 40);
  g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = '#7fd8ff'; g.font = '700 24px system-ui, sans-serif'; g.fillText('MULTI DISPLAY', 16, 21);
  g.textAlign = 'center';
  const A0 = Math.PI * 0.8, SW = Math.PI * 1.4;
  for (let k = 0; k <= 12; k++) {
    const a = A0 + SW * k / 12, major = k % 3 === 0;
    g.strokeStyle = k > 9 ? '#ff5038' : '#d9e6ee'; g.lineWidth = major ? 6 : 3;
    g.beginPath(); g.moveTo(150 + Math.cos(a) * (major ? 88 : 96), 184 + Math.sin(a) * (major ? 88 : 96)); g.lineTo(150 + Math.cos(a) * 108, 184 + Math.sin(a) * 108); g.stroke();
    if (major) { g.fillStyle = '#d9e6ee'; g.font = '600 22px system-ui, sans-serif'; g.fillText(['-1', '0', '1', '2', '3'][k / 3], 150 + Math.cos(a) * 66, 184 + Math.sin(a) * 66); }
  }
  g.fillStyle = '#7fd8ff'; g.font = '700 22px system-ui, sans-serif'; g.fillText('BOOST', 150, 284);
  for (const [y, t] of [[84, 'THROTTLE'], [184, 'REVS']]) {
    g.textAlign = 'left'; g.fillStyle = '#7fd8ff'; g.font = '700 22px system-ui, sans-serif'; g.fillText(t, 296, y);
    g.fillStyle = '#122029'; g.fillRect(296, y + 20, 192, 34);
  }
  return c;
}

function texture(c) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * Adds everything between the windscreen and the front seats.
 * @param {object} o { B, seat, gauge, faceW, faceH, wide, uv, seam, surface, glassZ, pivot }: buckets, measurements
 *   (buildModel), the gauge group, half width of the dash and the helpers of cockpit.js
 * @returns {{ group, update(car), geos, mats, textures }} the parts with their own materials
 */
export function gtCabin({ B, seat, gauge, faceW, faceH, wide, uv, seam, surface, glassZ, pivot }) {
  const { dashTop: T, dashRear: R, floor, side, seatZ, belt, consoleH, eye } = seat;
  const toDriver = (n) => n.z < 0, yTop = floor + consoleH;
  const bump = (x, a, b) => { const t = Math.min(1, Math.max(0, (b - Math.abs(x)) / (b - a))); return t * t * (3 - 2 * t); };
  /** The driver's side of the dash stands a little higher and nearer than the passenger's. */
  const cowl = (x) => bump(x - 0.3, 0.2, 0.4);

  // --- dash: top, and one face that rolls over its edge, sinks into a groove and tucks under ---
  const top = (x) => T - 0.018 + 0.014 * cowl(x);
  B.dash.add(uv(surface(64, 14, (u, v, o) => {
    const x = (u * 2 - 1) * (wide + 0.005);
    o.set(x, top(x) + 0.016 * Math.sin(Math.PI * Math.min(1, v * 1.1)) - 0.02 * v * v, R + 0.02 + (glassZ(Math.abs(x)) - R - 0.02) * v);
  }, (n) => n.y > 0)));
  const face = [[0.02, 0], [0.002, -0.003], [-0.01, -0.012], [-0.014, -0.026], [-0.012, -0.044], [0.004, -0.058], [0.008, -0.068], [-0.002, -0.082], [-0.006, -0.13], [0.004, -0.185], [0.03, -0.235], [0.08, -0.27], [0.16, -0.285]];
  B.dash.add(uv(surface(64, 48, (u, v, o) => {
    const x = (u * 2 - 1) * wide, f = v * (face.length - 1), i = Math.min(face.length - 2, Math.floor(f)), t = f - i;
    const P = (k) => face[Math.min(face.length - 1, Math.max(0, k))], cr = (k) => 0.5 * (2 * P(i)[k] + (P(i + 1)[k] - P(i - 1)[k]) * t + (2 * P(i - 1)[k] - 5 * P(i)[k] + 4 * P(i + 1)[k] - P(i + 2)[k]) * t * t + (3 * P(i)[k] - P(i - 1)[k] - 3 * P(i + 1)[k] + P(i + 2)[k]) * t ** 3);
    o.set(x, top(x) + cr(1), R + cr(0));
  }, toDriver)));
  B.seam.add(seam(wide * 2 - 0.06).translate(0, T - 0.0365, R - 0.0165));
  // Metal strip in the groove on the passenger side, airbag lid and glove box with their gaps and a latch.
  const px = -(STACK_W / 2 + wide) / 2, pw = wide - STACK_W / 2 - 0.05, gap = (x0, y0, x1, y1, z) => B.dark.add(roundBox(Math.abs(x1 - x0) + 0.0022, Math.abs(y1 - y0) + 0.0022, 0.003, 0.0008, 1).translate((x0 + x1) / 2, (y0 + y1) / 2, z));
  B.metal.add(roundBox(pw, 0.011, 0.008, 0.003, 2).translate(px, T - 0.081, R + 0.004));
  for (const [x0, y0, x1, y1, z] of [[-0.2, -0.2, -0.62, -0.2, 0.009], [-0.2, -0.105, -0.2, -0.2, -0.0035], [-0.62, -0.105, -0.62, -0.2, -0.0035], [-0.2, -0.105, -0.62, -0.105, -0.0045]]) gap(x0, T + y0, x1, T + y1, R + z);
  B.metal.add(roundBox(0.07, 0.016, 0.01, 0.005, 2).translate(-0.41, T - 0.118, R - 0.006));

  // --- gauge hood: a deep arch that flows out of the dash top ---
  const rx = faceW / 2 + 0.012, ry = faceH / 2 + 0.014, M = 26;
  const arch = (grow, z) => Array.from({ length: M + 1 }, (_, i) => { const a = Math.PI * (1.06 - 1.12 * i / M), c = Math.cos(a), s = Math.sin(a); return new THREE.Vector3(Math.sign(c) * Math.abs(c) ** 0.8 * (rx + grow), s * (ry + grow) - 0.004, z); });
  const rows = [arch(0, 0.006), arch(0.001, -0.052), arch(0.006, -0.062), arch(0.013, -0.058), arch(0.018, -0.03), arch(0.03, 0.06)];
  B.dash.add(uv(surface(M, rows.length * 4 - 4, (u, v, o) => {
    const i = Math.round(u * M), f = v * (rows.length - 1), j = Math.min(rows.length - 2, Math.floor(f));
    o.lerpVectors(rows[j][i], rows[j + 1][i], f - j);
  }, (n, p) => n.dot(p) < 0 || n.z < 0).applyMatrix4(gauge.matrix)));
  const plate = new THREE.Shape(arch(-0.002, 0).map((p) => new THREE.Vector2(p.x, p.y)));
  B.dark.add(new THREE.ShapeGeometry(plate, 1).rotateY(Math.PI).translate(0, 0, 0.004).applyMatrix4(gauge.matrix));

  // --- centre stack: one swept block from the dash down onto the console ---
  const hw = STACK_W / 2, path = [[R - 0.004, T - 0.03, 0], [R - 0.026, T - 0.04, 0.12], [R - 0.034, T - 0.075, 0.1], [R - 0.044, T - 0.16, 0.12], [R - 0.06, T - 0.245, 0.3], [R - 0.095, yTop + 0.045, 0.8], [R - 0.16, yTop + 0.012, 1.3], [R - 0.24, yTop + 0.004, 1.5]];
  const spot = (t) => { const f = t * (path.length - 1), i = Math.min(path.length - 2, Math.floor(f)), k = f - i; return path[i].map((v, q) => v + (path[i + 1][q] - v) * k); };
  B.panel.add(uv(proSweep(36, 8, (i, j) => {
    const t = i / 35, [z, y, a] = spot(t), w = hw - 0.016 * t, [x, d] = [[w, 0.1], [w, 0.1], [w, 0.012], [w - 0.012, 0], [-(w - 0.012), 0], [-w, 0.012], [-w, 0.1], [-w, 0.1]][j];
    return [x, y - Math.sin(a) * d, z + Math.cos(a) * d];
  }), 10));
  // Two square vents under the edge of the dash top, one more at each end; slats with a turning wheel.
  const vent = (x, y, z, w, h) => {
    B.dark.add(roundBox(w + 0.014, h + 0.014, 0.014, 0.006, 2).translate(x, y, z));
    B.dark.add(roundBox(w, h, 0.004, 0.002, 1).translate(x, y, z - 0.0075));
    for (let k = 0; k < 4; k++) B.metal.add(roundBox(w - 0.004, 0.0035, 0.012, 0.0014, 1).rotateX(0.35).translate(x, y + (k - 1.5) * h / 4, z - 0.008));
    B.metal.add(roundBox(0.007, h * 0.5, 0.012, 0.003, 1).translate(x, y, z - 0.013));
  };
  for (const x of [0.06, -0.06]) vent(x, T - 0.073, R - 0.036, 0.094, 0.042);
  for (const x of [wide - 0.07, -(wide - 0.07)]) vent(x, T - 0.1, R - 0.006, 0.085, 0.05);
  // Picture plate with solid knobs.
  const own = { geos: [], mats: [], textures: [], group: new THREE.Group() };
  const mesh = (g, m, order) => { own.geos.push(g); if (!own.mats.includes(m)) own.mats.push(m); const o = new THREE.Mesh(g, m); o.receiveShadow = true; if (order) o.renderOrder = order; own.group.add(o); return o; };
  const pic = texture(stackPicture()), lit = pic.clone();
  pic.repeat.set(0.5, 1); lit.repeat.set(0.5, 1); lit.offset.set(0.5, 0);
  own.textures.push(pic, lit);
  const faceY0 = T - 0.104, faceY1 = T - 0.25, tilt = -0.11, FW = 0.212, FH = faceY0 - faceY1;
  const onStack = (g) => g.rotateX(tilt).translate(0, (faceY0 + faceY1) / 2, R - 0.0485);
  mesh(onStack(new THREE.PlaneGeometry(FW, FH).rotateY(Math.PI)), new THREE.MeshStandardMaterial({ map: pic, emissiveMap: lit, emissive: '#ffffff', emissiveIntensity: 0.9, roughness: 0.42 }));
  for (const u of [104, 256, 408]) {
    const x = (0.5 - u / 512) * FW, y = (0.5 - 384 / 512) * FH;
    B.dark.add(onStack(new THREE.CylinderGeometry(0.019, 0.0215, 0.016, 28).rotateX(Math.PI / 2).translate(x, y, -0.008)));
    B.metal.add(onStack(new THREE.TorusGeometry(0.0195, 0.0014, 6, 32).translate(x, y, -0.0155)));
    B.metal.add(onStack(roundBox(0.0022, 0.014, 0.002, 0.0006, 1).translate(x, y + 0.009, -0.0165)));
  }

  // --- multi display in its own hood on top of the dash, turned to the driver ---
  const DW = 0.116, DH = 0.0725, pod = new THREE.Matrix4().compose(new THREE.Vector3(0.012, T + 0.03, R + 0.065), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.2, 0.42, 0, 'YXZ')), new THREE.Vector3(1, 1, 1));
  const inPod = (g) => g.applyMatrix4(pod);
  B.dash.add(uv(inPod(roundBox(DW + 0.022, DH + 0.022, 0.06, 0.018, 5).translate(0, -0.002, 0.034))));
  for (const [w, h, x, y] of [[DW + 0.02, 0.007, 0, DH / 2 + 0.0055], [DW + 0.02, 0.006, 0, -DH / 2 - 0.005], [0.006, DH + 0.014, DW / 2 + 0.006, 0], [0.006, DH + 0.014, -(DW / 2 + 0.006), 0]]) B.dash.add(uv(inPod(roundBox(w, h, 0.02, 0.0028, 2).translate(x, y, 0))));
  B.dash.add(uv(inPod(roundBox(0.07, 0.05, 0.05, 0.015, 3).translate(0, -DH / 2 - 0.016, 0.04))));
  B.dark.add(inPod(roundBox(DW + 0.01, DH + 0.008, 0.006, 0.003, 1).translate(0, 0, 0.0045)));
  const dTex = texture(displayPicture());
  own.textures.push(dTex);
  const glow = (o) => { const m = new THREE.MeshBasicMaterial({ toneMapped: false, ...o }); m.color.multiplyScalar(1.15); return m; };
  mesh(inPod(new THREE.PlaneGeometry(DW, DH).rotateY(Math.PI)), glow({ map: dTex }));
  // Moving parts live in display space: x to the driver's left, the face looks along -z.
  const dyn = new THREE.Group();
  dyn.applyMatrix4(pod);
  const px2 = DW / 512, at = (u, v) => [(256 - u) * px2, (160 - v) * px2], red = glow({ color: '#ff5a2c' }), blue = glow({ color: '#59d4ff' });
  own.mats.push(red, blue);
  const needleGeo = new THREE.PlaneGeometry(100 * px2, 6 * px2).rotateY(Math.PI).translate(-42 * px2, 0, 0), barGeo = new THREE.PlaneGeometry(1, 34 * px2).rotateY(Math.PI).translate(-0.5, 0, 0);
  own.geos.push(needleGeo, barGeo);
  const needle = new THREE.Mesh(needleGeo, red), bars = [121, 221].map((v) => { const m = new THREE.Mesh(barGeo, blue); m.position.set(...at(296, v), -0.0008); m.scale.x = 1e-4; return m; });
  needle.position.set(...at(150, 184), -0.0008);
  dyn.add(needle, ...bars);
  own.group.add(dyn);

  // --- console: from the stack back between the seats, with an arm rest ---
  const z0 = R - 0.12, z1 = seatZ - 0.1;
  const ring = [[-0.1, -consoleH], [0.1, -consoleH], [0.104, -0.05], [0.1, -0.02], [0.084, -0.004], [0.05, 0], [-0.05, 0], [-0.084, -0.004], [-0.1, -0.02], [-0.104, -0.05]];
  B.dash.add(uv(proSweep(14, ring.length, (i, j) => { const t = i / 13; return [ring[j][0] * (1 - 0.06 * t), yTop + ring[j][1] - 0.012 * t * t, z0 + (z1 - z0) * t]; })));
  const well = (seatZ + 0.06 + z0) / 2;
  B.carbon.add(uv(roundBox(0.158, 0.006, z0 - seatZ - 0.1, 0.0028, 1).translate(0, yTop + 0.0005, well), 8));
  B.dash.add(uv(roundBox(0.165, 0.085, 0.3, 0.03, 4).translate(0, yTop + 0.028, seatZ + 0.005)));
  B.seam.add(seam(0.13).rotateX(Math.PI / 2).translate(0, yTop + 0.0711, seatZ + 0.1));
  // Gear lever: pleated boot in a metal frame, short shaft, weighted metal knob.
  const g0 = new THREE.Vector3(-0.034, yTop + 0.004, seatZ + 0.62);
  B.metal.add(new THREE.TorusGeometry(0.05, 0.0042, 8, 4).rotateZ(Math.PI / 4).rotateX(Math.PI / 2).translate(g0.x, g0.y, g0.z));
  B.panel.add(uv(loftRings(20, 24, (i, j) => {
    const t = i / 19, a = j / 24 * Math.PI * 2, sq = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) ** (0.85 * (1 - t)), r = 0.0355 * sq * (1 - t) ** 0.75 + 0.0125 + 0.0028 * Math.sin(t * Math.PI * 7) * (1 - t);
    return [g0.x + Math.cos(a) * r, g0.y + 0.082 * t, g0.z + Math.sin(a) * r - 0.014 * t];
  })));
  B.metal.add(new THREE.CylinderGeometry(0.0062, 0.0075, 0.1, 12).rotateX(-0.2).translate(g0.x, g0.y + 0.125, g0.z - 0.024));
  B.metal.add(new THREE.LatheGeometry([[0.0001, 0.052], [0.012, 0.05], [0.0205, 0.041], [0.0235, 0.028], [0.0215, 0.013], [0.014, 0.003], [0.009, 0]].reverse().map(([r, y]) => new THREE.Vector2(r, y)), 28).rotateX(-0.2).translate(g0.x, g0.y + 0.168, g0.z - 0.033));
  B.accent.add(new THREE.TorusGeometry(0.0222, 0.0012, 6, 32).rotateX(Math.PI / 2 - 0.2).translate(g0.x, g0.y + 0.183, g0.z - 0.036));
  B.dark.add(uv(roundBox(0.06, 0.026, 0.12, 0.01, 2).translate(pivot.x - 0.012, pivot.y + 0.006, pivot.z)));
  // Pedals and a foot rest.
  for (const [x, w, h] of [[0.43, 0.06, 0.07], [0.33, 0.065, 0.07], [0.235, 0.05, 0.13]]) {
    B.metal.add(roundBox(w, h, 0.01, 0.006, 2).rotateX(-0.5).translate(x, floor + 0.13, R + 0.34));
    B.dark.add(roundBox(0.014, 0.2, 0.014, 0.004, 1).rotateX(0.5).translate(x, floor + 0.2, R + 0.38));
  }

  // --- door cards: one moulded skin with an arm rest, cloth and speaker on it ---
  const zF = R + 0.1, zB = seatZ - 0.5, H = belt - floor;
  const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  /** How far the card stands into the cabin at height y (0..1 of the door) and z. */
  const card = (h, z) => {
    const rest = smooth(0.43, 0.53, h) * (1 - smooth(0.6, 0.67, h)) * smooth(zB - 0.02, zB + 0.2, z) * (1 - smooth(zF - 0.3, zF - 0.12, z));
    return 0.012 + 0.02 * smooth(0.9, 0.975, h) - 0.02 * smooth(0.99, 1, h) + 0.052 * rest + 0.01 * (1 - smooth(0.1, 0.4, h));
  };
  for (const s of [1, -1]) {
    const x = (h, z, off = 0) => s * (side - 0.012 - card(h, z) - off), inward = (n) => n.x * s < 0;
    const skin = (h0, h1, a, b, off, nu = 40, nv = 30) => surface(nu, nv, (u, v, o) => { const z = a + (b - a) * u, h = h0 + (h1 - h0) * v; o.set(x(h, z, off), floor + H * h + 0.014 * smooth(0.97, 1, h), z); }, inward);
    B.dash.add(uv(skin(0, 1, zB, zF, 0, 48, 44)));
    B.cloth.add(uv(skin(0.665, 0.885, zB + 0.06, zF - 0.16, 0.003, 30, 8), 10));
    B.accent.add(uv(skin(0.893, 0.9, zB + 0.06, zF - 0.16, 0.0035, 30, 1)));
    // Pull handle, opener, window switches on the arm rest, speaker.
    const hz = seatZ + 0.36;
    B.metal.add(roundBox(0.012, 0.02, 0.1, 0.005, 2).translate(x(0.78, hz + 0.12, 0.012), floor + H * 0.79, hz + 0.12));
    B.dark.add(roundBox(0.008, 0.044, 0.13, 0.004, 2).translate(x(0.78, hz + 0.12, 0.005), floor + H * 0.785, hz + 0.12));
    B.dark.add(roundBox(0.044, 0.008, 0.13, 0.004, 2).translate(s * (side - 0.05), floor + H * 0.632, hz));
    for (const k of [0, 1]) B.metal.add(roundBox(0.015, 0.006, 0.026, 0.002, 1).rotateX(0.15).translate(s * (side - 0.05), floor + H * 0.64, hz + 0.025 - k * 0.045));
    const speaker = new THREE.Vector3(x(0.24, zF - 0.16, 0.004), floor + H * 0.25, zF - 0.16);
    B.dark.add(new THREE.CylinderGeometry(0.068, 0.072, 0.01, 32).rotateZ(Math.PI / 2).translate(speaker.x, speaker.y, speaker.z));
    for (const r of [0.066, 0.045, 0.024]) B.metal.add(new THREE.TorusGeometry(r, 0.0016, 6, 32).rotateY(Math.PI / 2).translate(speaker.x - s * 0.0055, speaker.y, speaker.z));
  }

  // Side walls of the foot wells, from the door to the bulkhead.
  for (const s of [1, -1]) B.panel.add(uv(roundBox(0.03, T - 0.11 - floor, 0.5, 0.008, 2).translate(s * (side - 0.03), (T - 0.11 + floor) / 2, zF + 0.17)));

  // --- moving display ---
  let boost = 0;
  const A0 = Math.PI * 0.8, SW = Math.PI * 1.4;
  return {
    ...own,
    update(car) {
      const rpm = Math.min(1, Math.max(0, car.rpm || 0)), gas = Math.min(1, Math.max(0, car.throttle || 0));
      boost += (gas * rpm ** 0.7 - boost) * 0.08;
      needle.rotation.z = A0 + SW * (0.06 + 0.8 * boost);
      bars[0].scale.x = Math.max(1e-4, gas * 192 * px2); bars[1].scale.x = Math.max(1e-4, rpm * 192 * px2);
    },
  };
}

/**
 * Steering wheel in mount space (+x left, +y up, +z away from the driver; the hub sits \`dish\` in front of the rim):
 * a padded centre, three broad spokes with metal clips, thumb rests on the rim.
 */
export function gtWheel(W, { rim, tube, dish }) {
  const ring = new THREE.TorusGeometry(rim, tube, 24, 128), p = ring.attributes.position, v = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const a = Math.atan2(v.y, v.x), near = Math.min(Math.abs(a - 0.62), Math.abs(a - (Math.PI - 0.62)));
    c.set(Math.cos(a) * rim, Math.sin(a) * rim, 0);
    v.sub(c).multiplyScalar(1 + 0.14 * Math.exp(-((near / 0.13) ** 2))).add(c);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  ring.computeVertexNormals();
  W.rim.add(ring);
  // Spokes: wide at the hub, running out flat into the rim.
  const r0 = 0.045, r1 = rim - tube * 0.35, L = r1 - r0;
  for (const [a, w0, w1] of [[0.06, 0.036, 0.02], [Math.PI - 0.06, 0.036, 0.02], [-Math.PI / 2, 0.03, 0.017]]) {
    const at = (t, across, h) => { const r = r0 + L * t, e = 3 * t * t - 2 * t ** 3, half = w0 + (w1 - w0) * Math.sin(t * Math.PI / 2); return new THREE.Vector3(r, across * half, dish * (1 - e) * 0.72 + h).applyAxisAngle(new THREE.Vector3(0, 0, 1), a).toArray(); };
    const sec = [[-1, 0.004], [-0.86, -0.006], [0, -0.009], [0.86, -0.006], [1, 0.004], [0.8, 0.012], [-0.8, 0.012]];
    W.dark.add(proSweep(14, sec.length, (i, j) => at(i / 13, ...sec[j])));
    const clip = [[-0.5, -0.0075], [0.5, -0.0075], [0.5, -0.0115], [-0.5, -0.0115]];
    W.spoke.add(proSweep(8, 4, (i, j) => at(0.42 + 0.46 * i / 7, ...clip[j])));
  }
  // Centre pad: a soft rounded triangle that bulges toward the driver.
  const pad = (a) => { const q = Math.cos(a), s = Math.sin(a); return 1 / (Math.abs(q / 0.066) ** 2.8 + Math.abs(s / (s > 0 ? 0.047 : 0.058)) ** 2.8) ** (1 / 2.8); };
  const zPad = dish * 0.72;
  W.dark.add(proSweep(10, 48, (i, j) => { const t = i / 9 * Math.PI / 2, a = j / 48 * Math.PI * 2, r = pad(a) * Math.max(0.02, Math.cos(t)) ** 0.5; return [Math.cos(a) * r, Math.sin(a) * r, zPad + 0.01 - 0.03 * Math.sin(t)]; }));
  // A bolt of lightning on the pad (the car's own sign), buttons on the side spokes.
  const bolt = new THREE.Shape([[0.006, 0.013], [-0.007, -0.001], [-0.001, -0.001], [-0.006, -0.013], [0.007, 0.002], [0.001, 0.002]].map(([x, y]) => new THREE.Vector2(x, y)));
  W.marker.add(new THREE.ShapeGeometry(bolt).rotateY(Math.PI).translate(0, 0.004, zPad - 0.0208));
  for (const s of [1, -1]) for (const k of [0, 1]) W.spoke.add(new THREE.SphereGeometry(0.0045, 12, 8).scale(1, 1, 0.5).translate(s * (0.083 + k * 0.014), 0.004, zPad - 0.0135 - k * 0.005));
}
