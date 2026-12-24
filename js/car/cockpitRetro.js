// Dash, centre stack, console, door cards and steering wheel of the Kaido: a square, upright cabin of the eighties with sport
// parts. Black padding above, grey moulded plastic below. Built from the cabin measurements like cockpitGt.js. Body space;
// `B` holds one bucket per material (cockpit.js).
import * as THREE from 'three';
import { Bucket, roundBox } from './shell.js';
import { loftRings, proSweep } from './solids.js';
import { doorSkin, ease, footWalls, keyCap, line, nitroButtons, ownParts, pedals, ribbed, screenShroud, screw, seamLine, smooth, speaker, vent, withStick } from './cockpitParts.js';

/** Everything printed in this cabin lies on one picture. Places [x, y, width, height] on it. */
const ART = [512, 448], RADIO = [0, 0, 384, 116], HEATER = [0, 118, 384, 106], LAMP = [488, 296, 16, 16];
const DIAL = (k) => [k * 160, 288, 160, 160], TILE = (k) => [390 + k % 2 * 60, 4 + Math.floor(k / 2) * 40, 56, 36], SIGN = (k) => [4 + k * 50, 230, 48, 48];
/** Raised pieces of radio and heater, in pixels of their picture. */
const PRESET = (k) => [86 + k * 36, 88, 33, 20], SLIDE = [84, 246], SLIDERS = [0.3, 0.72, 0.45];
/** The extra dials: name, unit, numbers of the scale, where the red begins, where the needle rests (shares of the scale). */
const GAUGES = [['WATER', '\u00b0C', ['40', '80', '120'], 0.82, 0.55], ['OIL P', 'bar', ['0', '4', '8'], 0, 0.3], ['OIL T', '\u00b0C', ['50', '100', '150'], 0.84, 0.44]];
const SCALE = [Math.PI * 0.75, Math.PI * 1.5]; // first angle and sweep, as on the big dials

/** Radio, heater, extra dials, signs of the switches. Colour left, lit parts right. */
function print() {
  const c = document.createElement('canvas');
  c.width = ART[0] * 2; c.height = ART[1];
  const g = c.getContext('2d');
  const box = (x, y, w, h, r, style) => { g.fillStyle = style; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
  const text = (s, x, y, size, style, weight = 600) => { g.fillStyle = style; g.font = `${weight} ${size}px system-ui, sans-serif`; g.fillText(s, x, y); };
  const path = (style, w, ...pts) => { g.strokeStyle = style; g.lineWidth = w; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = g.lineCap = 'round';
  for (const lit of [false, true]) {
    const plain = (...a) => { if (!lit) box(...a); }, ink = lit ? '#e0a566' : '#c3c6c8', green = lit ? '#6fe39a' : '#4c7d62';
    const at = ([x, y, w, h], draw) => { g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, w, h); g.clip(); draw(w, h); g.restore(); };
    g.save(); g.translate(lit ? ART[0] : 0, 0);
    g.fillStyle = lit ? '#000' : '#1a1c1f'; g.fillRect(0, 0, ...ART);
    // Radio: tuning scale with a red pointer, cassette slot, keys, two knobs (solid).
    at(RADIO, (w, h) => {
      plain(0, 0, w, h, 0, '#15171a');
      box(84, 12, 216, 40, 2, lit ? '#0b2418' : '#09110d');
      for (let k = 0; k <= 26; k++) { g.fillStyle = green; g.fillRect(93 + k * 7.6, 34, 1.6, k % 4 ? 6 : 12); }
      ['88', '92', '96', '100', '104', '108'].forEach((s, k) => text(s, 97 + k * 37.5, 23, 13, green));
      box(214, 15, 3, 34, 1, lit ? '#ff4428' : '#c2301d');
      plain(84, 58, 216, 22, 2, '#030303'); plain(87, 61, 210, 9, 1, '#2f3338'); plain(87, 61, 210, 2, 1, '#565b61');
      for (let k = 0; k < 6; k++) { const [x, y, a, b] = PRESET(k); plain(x, y, a, b, 0, '#3b3f44'); plain(x, y, a, 4, 0, '#5b6066'); text(k < 5 ? String(k + 1) : 'AM', x + a / 2, y + b / 2 + 2, 11, ink); }
      text('VOL', 42, 86, 11, ink); text('TUNE', 342, 86, 11, ink);
      for (const x of [42, 342]) for (let k = 0; k <= 8; k++) { const a = Math.PI * (0.8 + 1.4 * k / 8); path(ink, 1.5, [x + Math.cos(a) * 30, 42 + Math.sin(a) * 30], [x + Math.cos(a) * 33, 42 + Math.sin(a) * 33]); }
    });
    // Heater: three levers over their scales, a blue to red wedge for the temperature.
    at(HEATER, (w, h) => {
      plain(0, 0, w, h, 0, '#17191c');
      SLIDERS.forEach((_, k) => {
        const y = 20 + k * 32;
        plain(SLIDE[0], y - 3, SLIDE[1], 6, 3, '#000');
        for (let i = 0; i <= 12; i++) { g.fillStyle = k === 1 ? (i < 6 ? '#4aa8ff' : '#ff5a3c') : ink; g.globalAlpha = lit ? 0.7 : 0.95; g.fillRect(SLIDE[0] + 3 + i * (SLIDE[1] - 8) / 12, y + 9, 2, i % 6 ? 4 : 7); }
        g.globalAlpha = 1;
        text(['AIR', 'TEMP', 'FAN'][k], 42, y + 1, 13, ink);
        text(['DEF', 'HOT', '4'][k], 356, y + 1, 13, ink);
      });
    });
    GAUGES.forEach(([name, unit, numbers, red], k) => at(DIAL(k), () => {
      const [A0, SW] = SCALE, dir = (t) => [Math.cos(A0 + SW * t), Math.sin(A0 + SW * t)], arc = (r, wide, style, a, b) => { g.lineCap = 'butt'; g.strokeStyle = style; g.lineWidth = wide; g.beginPath(); g.arc(80, 80, r, A0 + SW * a, A0 + SW * b); g.stroke(); g.lineCap = 'round'; };
      plain(0, 0, 160, 160, 0, '#0a0b0d');
      const white = lit ? '#f0dcc0' : '#e6e8ea';
      arc(73, 2, lit ? '#8a6a44' : '#7d838c', 0, 1);
      if (red) arc(68, 9, lit ? '#d3261a' : '#c4211c', red, 1);
      for (let i = 0; i <= 16; i++) { const [x, y] = dir(i / 16), r = i % 8 ? i % 4 ? 65 : 60 : 54; path(white, i % 4 ? 2 : 4, [80 + x * r, 80 + y * r], [80 + x * 72, 80 + y * 72]); }
      numbers.forEach((s, i) => { const [x, y] = dir(i / 2); text(s, 80 + x * (i === 1 ? 38 : 40), 80 + y * (i === 1 ? 38 : 40) + (i === 1 ? 0 : -6), 21, white, 700); });
      text(name, 80, 135, 16, lit ? '#e0a566' : '#c3c6c8', 700); text(unit, 80, 112, 12, lit ? '#8a6a44' : '#8b9096');
    }));
    // Signs of the push switches: rear screen heater, fog lamp, warning light, wiper, lamps; the last one is a blank plate.
    for (let k = 0; k < 6; k++) at(TILE(k), (w, h) => {
      plain(0, 0, w, h, 0, k === 2 ? '#7c1c14' : '#303439');
      if (k === 5) return;
      const s = k === 2 ? (lit ? '#ff5a40' : '#ffd9d2') : ink, x = w / 2;
      if (k === 0) { path(s, 2, [x - 11, 9], [x + 11, 9], [x + 14, 24], [x - 14, 24], [x - 11, 9]); for (const d of [-5, 0, 5]) path(s, 1.6, [x + d, 21], [x + d + 1.5, 17], [x + d - 1.5, 14], [x + d, 11]); }
      if (k === 1 || k === 4) { g.strokeStyle = s; g.lineWidth = 2; g.beginPath(); g.arc(x - 2, 17, 8, -Math.PI / 2, Math.PI / 2, k === 1); g.closePath(); g.stroke(); for (const d of [-6, 0, 6]) path(s, 1.8, [x + (k === 1 ? 4 : 11), 17 + d], [x + (k === 1 ? 13 : 19), 17 + d + 3]); }
      if (k === 2) { path(s, 2.4, [x, 7], [x + 12, 26], [x - 12, 26], [x, 7]); path(s, 1.6, [x, 14], [x + 5.5, 22.5], [x - 5.5, 22.5], [x, 14]); }
      if (k === 3) { path(s, 2, [x - 14, 25], [x + 8, 9]); g.beginPath(); g.arc(x, 28, 20, -Math.PI * 0.85, -Math.PI * 0.2); g.stroke(); }
      box(x - 9, h - 5, 18, 2, 1, lit ? (k === 4 ? '#7dff9a' : '#6b4a26') : '#6d7278');
    });
    // Signs round the rotary switches: off, side lamp, main lamp; off, interval, wiper.
    for (let k = 0; k < 6; k++) at(SIGN(k), (w) => {
      const x = w / 2; plain(0, 0, w, w, 0, '#101113');
      if (k % 3 === 0) { g.strokeStyle = ink; g.lineWidth = 4; g.beginPath(); g.arc(x, x, 13, 0, Math.PI * 2); g.stroke(); return; }
      if (k === 1 || k === 2) { g.fillStyle = ink; g.beginPath(); g.arc(x, x, k === 1 ? 7 : 9, 0, Math.PI * 2); g.fill(); for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, r = k === 1 ? 11 : 13; path(ink, 3.5, [x + Math.cos(a) * r, x + Math.sin(a) * r], [x + Math.cos(a) * (r + 6), x + Math.sin(a) * (r + 6)]); } return; }
      path(ink, 4.5, [x - 14, 36], [x + 10, 12]); if (k === 5) { g.strokeStyle = ink; g.lineWidth = 3.5; g.beginPath(); g.arc(x, 38, 26, -Math.PI * 0.85, -Math.PI * 0.2); g.stroke(); }
    });
    box(...LAMP, 0, lit ? '#ff5a24' : '#e2512a');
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

/**
 * Adds everything between the windscreen and the front seats; same call and result as gtCabin().
 */
export function retroCabin({ B, seat, gauge, faceW, faceH, wide, uv, surface, glassZ, pivot }) {
  const { dashTop: T, dashRear: R, floor, side, seatZ, consoleH } = seat, yTop = floor + consoleH;
  const V = (x, y, z) => new THREE.Vector3(x, y, z), toDriver = (n) => n.z < 0, still = new THREE.Matrix4();
  const { own, mesh, picture } = ownParts(), prints = new Bucket();
  const turned = (pts, n = 32) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), n);
  const toFace = (g) => g.rotateX(-Math.PI / 2); // a turned part that looks at the driver
  /** Moulding from x0 to x1 with the section `pts` [z, y] from (R, T); a corner needs two points close to each other. */
  const strip = (bucket, pts, x0, x1, n = 24, sink = 0) => B[bucket].add(uv(surface(n, pts.length - 1, (u, v, o) => { const [z, y] = pts[Math.round(v * (pts.length - 1))]; o.set(x0 + (x1 - x0) * u, T + y, R + z + sink); }, toDriver)));
  const slab = (bucket, w, h, d, x, y, z, r = 0.003, seg = 2) => B[bucket].add(uv(roundBox(w, h, d, r, seg).translate(x, y, z)));
  const HW = 0.238, hood = seat.wheel.x; // half width of the instrument box, and its middle

  // --- dash: a black pad with a sewn roll at its edge, and a grey panel with the defroster slots along the glass ---
  const topAt = (x, v) => { const z0 = R + 0.03; return [x, T - 0.016 + 0.008 * Math.sin(Math.PI * Math.min(1, v * 1.1)) - 0.018 * v * v, z0 + (glassZ(Math.abs(x)) - z0) * v]; };
  /** Share of the way to the glass at `d` m before it; never less than nothing in the corners, where the glass comes close. */
  const before = (x, d) => Math.max(0, 1 - d / Math.max(0.03, glassZ(Math.abs(x)) - R - 0.03)), over = (x, d, h) => { const p = topAt(x, before(x, d)); p[1] += h; return p; };
  const seamAt = 0.088, half = wide + 0.005;
  B.dash.add(uv(surface(44, 8, (u, v, o) => { const x = (u * 2 - 1) * half; o.set(...topAt(x, v * before(x, seamAt))); }, (n) => n.y > 0)));
  B.black.add(surface(44, 2, (u, v, o) => o.set(...over((u * 2 - 1) * half, seamAt - 0.006 * v, -0.0045 * Math.sin(Math.PI * v) - 0.0004)), (n) => n.y > 0));
  B.panel.add(uv(surface(44, 5, (u, v, o) => o.set(...over((u * 2 - 1) * half, (seamAt - 0.006) * (1 - v), 0.0012 * Math.min(1, v * 5))), (n) => n.y > 0)));
  for (const [a, b] of [[0.6, 0.31], [0.27, 0.02], [-0.02, -0.27], [-0.31, -0.6]]) {
    const bar = (d) => proSweep(12, 4, (i, k) => { const [x, y, z] = over(a + (b - a) * i / 11, d, 0.0012); return [x, y + [0.0024, 0.0024, -0.001, -0.001][k], z + [0.0014, -0.0014, -0.0024, 0.0024][k]]; });
    B.black.add(surface(12, 1, (u, v, o) => o.set(...over(a + (b - a) * u, 0.054 - 0.022 * v, 0.0017)), (n) => n.y > 0));
    B.dark.add(bar(0.055), bar(0.031));
    for (let k = 1; k < 20; k++) { const [x, y, z] = over(a + (b - a) * k / 20, 0.043, 0.002); B.dark.add(new THREE.BoxGeometry(0.0022, 0.002, 0.022).translate(x, y, z)); }
  }
  screenShroud(B, seat, (x) => topAt(x, 1).slice(1), half);
  const roll = [[0.03, -0.016], [0.0255, -0.0185], [0.021, -0.0165], [0.012, -0.0128], [0, -0.0135], [-0.0085, -0.0175], [-0.0145, -0.0245], [-0.017, -0.034], [-0.0155, -0.043], [-0.0105, -0.0495], [-0.002, -0.053], [0.012, -0.0545]];
  const right = [hood - HW + 0.012, -wide], left = [wide, hood + HW - 0.012];
  for (const [x0, x1] of [right, left]) {
    const n = Math.round(Math.abs(x1 - x0) / 0.018);
    strip('dash', roll, x0, x1, n);
    B.seam.add(seamLine(line(n * 2, (t) => [x0 + (x1 - x0) * t, T - 0.0205, R - 0.0118]), () => V(0, 0.65, -0.75), { twin: true, width: 0.0115 }));
  }
  // Face below the roll: pressed ribs in grey plastic between two smooth edges, a bright line above them.
  const ribs = [[0.012, -0.053], [0.001, -0.0545], [-0.003, -0.0575], [-0.003, -0.0635]];
  for (let k = 0; k < 6; k++) { const y = -0.0645 - k * 0.0052; ribs.push([-0.0008, y], [-0.0008, y - 0.0018], [-0.003, y - 0.0028], [-0.003, y - 0.0042]); }
  ribs.push([-0.003, -0.0985], [-0.0005, -0.1015], [0.012, -0.1025]);
  const tray = [-0.122, -(wide - 0.018)];
  strip('panel', ribs, tray[0], -wide, 26); strip('panel', ribs, wide, left[1], 6);
  B.metal.add(keyCap(tray[0] + wide - 0.014, 0.0022, 0.002, 0.0006).translate((tray[0] - wide + 0.014) / 2, T - 0.0605, R - 0.0025));
  vent(B, -(wide - 0.056), T - 0.079, R - 0.006, 0.082, 0.034, { slats: 4 });
  vent(B, wide - 0.043, T - 0.079, R - 0.006, 0.05, 0.034, { slats: 4 });
  // Open tray in front of the passenger: black inside, a red line on its lip.
  const tw = tray[0] - tray[1], tx = (tray[0] + tray[1]) / 2;
  strip('black', [[0.01, -0.102], [0.07, -0.104], [0.072, -0.106], [0.072, -0.13]], ...tray, 2);
  B.carpet.add(uv(new THREE.PlaneGeometry(tw, 0.07).rotateX(-Math.PI / 2).translate(tx, T - 0.1305, R + 0.037)));
  B.accent.add(keyCap(tw, 0.0026, 0.0018, 0.0006).translate(tx, T - 0.1365, R - 0.0085));
  // Lower half: lip of the tray, the lid of the glove box standing out of it with a gap all round, a pull with a lock.
  const lower = [[0.004, -0.1335], [0.002, -0.129], [-0.002, -0.1275], [-0.0065, -0.129], [-0.0085, -0.1335], [-0.0085, -0.141], [-0.0055, -0.1445], [-0.0045, -0.15], [-0.0045, -0.205], [-0.002, -0.218], [0.008, -0.232], [0.05, -0.252], [0.14, -0.268]];
  strip('panel', lower, tray[0] + 0.012, -wide, 24);
  const gx0 = -0.158, gx1 = -(wide - 0.045), gx = (gx0 + gx1) / 2, gw = gx0 - gx1, gy = T - 0.181, gh = 0.062;
  B.black.add(keyCap(gw + 0.0066, gh + 0.0066, 0.001, 0.0005).translate(gx, gy, R - 0.0043));
  B.panel.add(uv(keyCap(gw, gh, 0.006, 0.0028).translate(gx, gy, R - 0.0043)));
  B.black.add(keyCap(0.082, 0.02, 0.001, 0.0005).translate(gx, gy + 0.013, R - 0.0101));
  slab('dark', 0.078, 0.0105, 0.009, gx, gy + 0.018, R - 0.0135, 0.0035);
  B.metal.add(toFace(turned([[0.0062, 0], [0.0062, 0.003], [0.005, 0.0042], [0.0001, 0.0042]], 20)).translate(gx - 0.056, gy + 0.013, R - 0.0101));
  B.black.add(keyCap(0.0012, 0.0055, 0.0005, 0.0002).translate(gx - 0.056, gy + 0.013, R - 0.0142));
  // Knee panel behind the wheel: it lies back, so that knuckles on the lower rim pass; joints, screws and the flap over the fuses.
  const knee = [[0.028, -0.095], [0.026, -0.118], [0.028, -0.135], [0.034, -0.16], [0.046, -0.19], [0.07, -0.226], [0.11, -0.252], [0.2, -0.27]], kx = [hood - HW + 0.018, wide];
  strip('panel', knee, kx[1], kx[0], 24);
  const onKnee = (x, y, d = 0) => { let k = 1; while (k < knee.length - 1 && knee[k][1] > y) k++; const [a, b] = [knee[k - 1], knee[k]]; return V(x, T + y, R + a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) - d); };
  for (const x of [0.215, 0.475]) {
    B.black.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line(8, (t) => onKnee(x, -0.12 - 0.12 * t).toArray())), 12, 0.0013, 4));
    for (const y of [-0.132, -0.2]) screw(B, still, ...onKnee(x + (x < 0.3 ? 0.014 : -0.014), y, 0.0004).toArray());
  }
  for (let k = 0; k < 3; k++) { const p = onKnee(0.522 + k * 0.034, -0.145, 0.001); B.black.add(keyCap(0.03, 0.023, 0.001, 0.0004).translate(...p.toArray())); prints.add(printed(keyCap(0.027, 0.02, 0.006, 0.0018), TILE(k ? 5 : 1), 0.027, 0.02).rotateX(0.12).translate(p.x, p.y, p.z - 0.0006)); }

  // --- instrument box: a wedge with a thin sewn brow, the dials deep inside, a grey pod with switches on both sides ---
  const on = (g) => g.applyMatrix4(gauge.matrix), h = faceH / 2;
  const brow = [[-0.0575, h + 0.0245], [-0.0595, h + 0.0205], [-0.0575, h + 0.0165], [-0.052, h + 0.0145], [0, h + 0.009], [0.05, h + 0.005], [0.127, -0.01], [0.137, h - 0.03], [0.067, h + 0.0255], [0.03, h + 0.0335], [-0.03, h + 0.0325], [-0.051, h + 0.0285]];
  const ends = [0, 0.002, 0.006, 0.012, 0.022, 0.12, 0.238], across = [...ends.slice(0, -1).map((d) => HW - d), 0, ...ends.slice(0, -1).reverse().map((d) => d - HW)];
  const corner = (x) => 1 - Math.sqrt(1 - (1 - Math.min(1, (HW - Math.abs(x)) / 0.022)) ** 2); // rounded shoulders
  B.dash.add(uv(on(loftRings(across.length, brow.length, (i, j) => { const [z, y] = brow[j], c = corner(across[i]) * (y > h + 0.016 || z > 0.09 ? 1 : 0); return [across[i], y - 0.016 * c, z + (z < 0 ? 0.007 : 0) * c]; }))));
  B.seam.add(on(seamLine([...line(4, (t) => [HW - 0.03, h + 0.0345, 0.022 - 0.045 * t]), ...line(2, (t) => [HW - 0.031 - 0.005 * t, h + 0.0335, -0.03 - 0.004 * t]), ...line(50, (t) => [(HW - 0.042) * (1 - 2 * t), h + 0.0325, -0.0355]),
    ...line(2, (t) => [0.036 + 0.005 * t - HW, h + 0.0335, -0.034 + 0.004 * t]), ...line(4, (t) => [0.03 - HW, h + 0.0345, -0.023 + 0.045 * t])], () => V(0, 1, -0.12), { twin: true, width: 0.0125, lift: 0.0014 })));
  for (const s of [1, -1]) {
    const cheek = [[0.087, -h - 0.02], [0.087, h + 0.012], [-0.05, h + 0.018], [-0.0525, h + 0.014], [-0.022, -h - 0.012], [-0.016, -h - 0.02]];
    B.dash.add(uv(on(proSweep(2, cheek.length, (i, j) => [s * (HW - 0.002 - 0.008 * i), cheek[j][1], cheek[j][0]]))));
    // Pod: a plate with a bevel in a dark joint.
    const px = s * (faceW / 2 + 0.0485), pw = 0.0855, ph = faceH + 0.024;
    B.black.add(on(keyCap(pw + 0.004, ph + 0.004, 0.012, 0.001).translate(px, 0, 0.004)));
    B.panel.add(uv(on(keyCap(pw, ph, 0.018, 0.0035).translate(px, 0, 0.004))));
    // Above: rotary switch with its marks, a ribbed ring and a grip bar with a white line.
    const sw = (g, y = 0.034) => on(g.translate(px, y, -0.0138));
    B.dark.add(sw(toFace(turned([[0.0345, -0.001], [0.0345, 0.0012], [0.033, 0.0024], [0.0001, 0.0024]], 40))));
    for (let k = 0; k < 13; k++) B.mirror.add(sw(new THREE.BoxGeometry(0.0011, k % 6 ? 0.0024 : 0.0042, 0.0006).translate(0, 0.0258, -0.0026).rotateZ(Math.PI * (0.5 - k / 12))));
    [[0.62, 0], [0, 1], [-0.62, 2]].forEach(([a, k]) => prints.add(sw(printed(keyCap(0.0068, 0.0068, 0.0004, 0.0001), SIGN(k + (s > 0 ? 0 : 3)), 0.0068, 0.0068).translate(Math.sin(a) * 0.0305, Math.cos(a) * 0.0305 - 0.0003, -0.0022))));
    B.dark.add(sw(toFace(ribbed([[0.0232, 0.002], [0.0232, 0.0095], [0.0205, 0.0125], [0.0001, 0.0125]], 30, 0.0008, 0.022))));
    B.metal.add(sw(toFace(turned([[0.0248, 0.002], [0.0248, 0.0042], [0.0236, 0.005]], 40))));
    const turn = s > 0 ? 0.62 : -0.2;
    B.panel.add(sw(roundBox(0.0105, 0.04, 0.014, 0.0035, 2).rotateZ(-turn).translate(0, 0, -0.0175)));
    B.mirror.add(sw(new THREE.BoxGeometry(0.0018, 0.012, 0.0006).translate(0, 0.0125, -0.0246).rotateZ(-turn)));
    // Below: a round vent, flat, because the fingers on the rim pass in front of it.
    const low = (g) => sw(g, -0.0405);
    B.dark.add(low(toFace(turned([[0.0345, -0.001], [0.0345, 0.002], [0.0325, 0.0036], [0.0285, 0.003], [0.0265, 0.0002]], 40))));
    B.black.add(low(toFace(turned([[0.0268, 0.0003], [0.0001, 0.0003]], 28))));
    for (const y of [-0.0165, -0.0055, 0.0055, 0.0165]) B.panel.add(low(new THREE.BoxGeometry(2 * Math.sqrt(0.0268 ** 2 - y * y), 0.0014, 0.0075).rotateX(0.5).translate(0, y, -0.0012)));
    B.metal.add(low(new THREE.BoxGeometry(0.006, 0.0125, 0.002).translate(0, 0, -0.005)));
  }
  B.dark.add(on(roundBox(faceW + 0.004, faceH + 0.028, 0.02, 0.004, 1).translate(0, 0, 0.0125)));
  for (const s of [1, -1]) B.dash.add(uv(on(keyCap(0.006, faceH + 0.026, 0.026, 0.0015).translate(s * (faceW / 2 + 0.0025), 0, 0.01))));
  B.dash.add(uv(on(roundBox(HW * 2 - 0.004, 0.018, 0.07, 0.006, 2).translate(0, -h - 0.013, 0.02))));
  B.metal.add(on(keyCap(faceW - 0.004, 0.0016, 0.0008, 0.0004).translate(0, -h - 0.0085, -0.0148)));
  // Stalks on the steering column.
  for (const s of [1, -1]) {
    const root = V(seat.wheel.x + s * 0.036, T - 0.1, R - 0.012), tip = V(seat.wheel.x + s * 0.142, T - 0.088, R - 0.016), way = tip.clone().sub(root).normalize(), spin = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), way);
    const put = (g, t) => g.applyQuaternion(spin).translate(...root.clone().lerp(tip, t).toArray());
    B.dark.add(put(new THREE.CylinderGeometry(0.0046, 0.006, 0.09, 12), 0.4), put(roundBox(0.013, 0.036, 0.017, 0.0045, 2), 0.95));
    B.panel.add(put(new THREE.CylinderGeometry(0.0064, 0.0064, 0.004, 12), 0.72));
  }

  // --- three extra dials in a holder of their own before the roll of the dash, which would hide their lower half; turned to the driver, below the
  // line from the eye over the dash, and narrow enough to lie between the instrument box and the edge of the picture at 80 degrees ---
  const holder = new THREE.Matrix4().compose(V(0.0005, T + 0.0035, R - 0.041), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.2, -0.2, 0, 'YXZ')), V(1, 1, 1)), inHold = (g) => g.applyMatrix4(holder);
  const PW = 0.152, PH = 0.054, PITCH = 0.0488, frame = (w, y, z, r) => (j) => { const c = Math.floor(j / 4), a = (j % 4 / 3 + c) * Math.PI / 2, sx = c === 0 || c === 3 ? 1 : -1, sy = c < 2 ? 1 : -1; return [sx * (w / 2 - r) + Math.cos(a) * r, y + sy * (PH / 2 - r + (w - PW) / 2) + Math.sin(a) * r, z]; };
  const housing = [frame(PW - 0.004, 0, 0.004, 0.006), frame(PW + 0.002, 0, 0.001, 0.008), frame(PW + 0.006, 0, 0.004, 0.01), frame(PW + 0.006, -0.001, 0.03, 0.01), frame(PW, -0.006, 0.08, 0.012), frame(PW - 0.02, -0.018, 0.12, 0.012)];
  B.dash.add(uv(inHold(loftRings(housing.length, 16, (i, j) => housing[i](j)))));
  B.panel.add(uv(inHold(keyCap(PW - 0.005, PH - 0.005, 0.0035, 0.001).translate(0, 0, 0.0035))));
  for (const x of [1, -1]) for (const y of [1, -1]) screw(B, holder, x * (PW / 2 - 0.006), y * (PH / 2 - 0.006), -0.0002, 0.0023);
  const needle = (r) => { const s = new THREE.Shape([[0.2 * r, -0.0009], [0.2 * r, 0.0009], [-0.86 * r, 0.0003], [-0.86 * r, -0.0003]].map(([x, y]) => new THREE.Vector2(x, y))); return new THREE.ShapeGeometry(s, 1).rotateX(Math.PI); };
  const [A0, SW] = SCALE, rd = 0.0208;
  GAUGES.forEach(([, , , , rest], k) => {
    const x = (1 - k) * PITCH, put = (g) => inHold(g.translate(x, 0, -0.0012));
    prints.add(put(printed(new THREE.CircleGeometry(rd, 40).rotateY(Math.PI), DIAL(k), rd * 2.03, rd * 2.03)));
    B.metal.add(put(toFace(turned([[rd + 0.0032, -0.002], [rd + 0.0032, 0.0052], [rd + 0.0024, 0.0064], [rd + 0.001, 0.0066], [rd + 0.0003, 0.0058]], 44))));
    B.black.add(put(toFace(turned([[rd + 0.0003, 0.0058], [rd - 0.0001, 0.0002]], 32))));
    B.dark.add(put(toFace(turned([[0.0042, 0.0012], [0.0042, 0.0038], [0.003, 0.0046], [0.0001, 0.0046]], 18))));
    if (k !== 1) prints.add(put(printed(needle(rd).rotateZ(A0 + SW * rest).translate(0, 0, -0.0026), LAMP, 0.2, 0.2)));
  });
  // The needle of the oil pressure follows the revs.
  const pressure = mesh(needle(rd), new THREE.MeshBasicMaterial({ color: '#ff5a24', toneMapped: false }));
  pressure.applyMatrix4(new THREE.Matrix4().multiplyMatrices(holder, new THREE.Matrix4().makeTranslation(0, 0, -0.0038)));
  const upright = pressure.quaternion.clone(), spinZ = new THREE.Quaternion(), axis = V(0, 0, 1);

  // --- centre stack from the holder down to the console: grey plate between two black rails, vents, push switches, radio, heater, ashtray ---
  const sz = R - 0.022, bottom = yTop - 0.004, top = T - 0.043, SWI = 0.224;
  slab('panel', SWI, top - bottom, 0.13, 0, (top + bottom) / 2, sz + 0.065, 0.004);
  for (const s of [1, -1]) {
    const rail = [[-0.007, 0.004], [-0.0055, -0.0065], [-0.002, -0.0095], [0.003, -0.0095], [0.0068, -0.0065], [0.008, 0.004], [0.008, 0.13], [-0.007, 0.13]];
    B.dash.add(uv(proSweep(10, rail.length, (i, j) => { const t = i / 9, e = Math.min(1, Math.min(t, 1 - t) * 9); return [s * (SWI / 2 + 0.002 + rail[j][0] + 0.006 * smooth(0.6, 1, t)), top + 0.002 + (bottom - 0.004 - top) * t, sz + rail[j][1] + 0.004 * (1 - e)]; })));
  }
  const cap = (rect, w, hh, x, y, d, at, W, H, z = 0) => prints.add(printed(keyCap(w, hh, d).translate(x, y, 0), rect, W, H, ...at).translate(0, 0, sz - z));
  for (const s of [1, -1]) {
    vent(B, s * 0.0505, T - 0.0725, sz - 0.001, 0.086, 0.034, { slats: 4 });
    B.dark.add(ribbed([[0.0001, -0.0025], [0.0075, -0.0025], [0.0075, 0.0025], [0.0001, 0.0025]], 14, 0.0009, 0.004).rotateZ(Math.PI / 2).translate(s * 0.0505, T - 0.0885, sz - 0.0125)); // thumb wheel in the lower edge
  }
  for (let k = 0; k < 5; k++) {
    const x = (2 - k) * 0.039, y = T - 0.1085;
    B.black.add(keyCap(0.0365, 0.0225, 0.001, 0.0004).translate(x, y, sz));
    prints.add(printed(keyCap(0.0335, 0.0195, k === 3 ? 0.0045 : 0.0075, 0.0018), TILE([0, 1, 2, 4, 3][k]), 0.0335, 0.0195).rotateX(0.07).translate(x, y, sz));
  }
  const FW = 0.192, px = FW / RADIO[2], RH = RADIO[3] * px, HH = HEATER[3] * px, ry = T - 0.1225 - RH / 2, hy = ry - RH / 2 - 0.004 - HH / 2;
  for (const [rect, y, hh] of [[RADIO, ry, RH], [HEATER, hy, HH]]) { B.black.add(keyCap(FW + 0.005, hh + 0.005, 0.001, 0.0004).translate(0, y, sz)); cap(rect, FW, hh, 0, y, 0.005, [0, y], FW, hh); }
  const rx = (x) => (RADIO[2] / 2 - x) * px;
  for (let k = 0; k < 6; k++) { const [x, y, w, d] = PRESET(k); cap(RADIO, w * px, d * px, rx(x + w / 2), ry + (RADIO[3] / 2 - y - d / 2) * px, 0.005, [0, ry], FW, RH, 0.005); }
  B.black.add(keyCap(0.108, 0.0112, 0.0006, 0.0002).translate(rx(192), ry + (RADIO[3] / 2 - 69) * px, sz - 0.005));
  B.dark.add(keyCap(0.104, 0.0072, 0.003, 0.001).rotateX(0.25).translate(rx(192), ry + (RADIO[3] / 2 - 66) * px, sz - 0.0045));
  for (const x of [42, 342]) {
    const put = (g) => toFace(g).translate(rx(x), ry + (RADIO[3] / 2 - 42) * px, sz - 0.005);
    B.dark.add(put(ribbed([[0.0118, 0], [0.0112, 0.0125], [0.01, 0.0138], [0.0001, 0.0138]], 24, 0.0006, 0.0105)));
    B.metal.add(put(turned([[0.0134, 0], [0.0134, 0.0022], [0.012, 0.0032]], 32)), put(turned([[0.0086, 0.0137], [0.0082, 0.0146], [0.0001, 0.0146]], 28)));
  }
  SLIDERS.forEach((t, k) => { const x = rx(SLIDE[0] + SLIDE[1] * t), y = hy + (HEATER[3] / 2 - 20 - k * 32) * px; B.dark.add(keyCap(0.0085, 0.0125, 0.0115, 0.002).translate(x, y, sz - 0.004)); B.mirror.add(keyCap(0.0011, 0.0105, 0.0004, 0.0001).translate(x, y, sz - 0.0155)); });
  // Ashtray: a lid with a rolled lip in a dark gap, down to the console.
  const ay = (hy - HH / 2 - 0.004 + yTop + 0.004) / 2, ah = hy - HH / 2 - 0.004 - yTop - 0.004;
  B.black.add(keyCap(0.15, ah, 0.001, 0.0004).translate(0, ay, sz));
  B.panel.add(uv(keyCap(0.1465, ah - 0.0035, 0.006, 0.0022).translate(0, ay, sz)));
  slab('metal', 0.052, 0.006, 0.009, 0, ay + ah / 2 - 0.008, sz - 0.0085, 0.0025);

  // --- console: black flanks with rounded edges, an inlaid grey top, pressed rubber boot, bare lever, blank switches, coin tray, lid ---
  const z0 = R + 0.02, z1 = seatZ - 0.08, ring = [[-0.098, -consoleH], [0.098, -consoleH], [0.098, -0.03], [0.0975, -0.012], [0.094, -0.0025], [0.087, 0.0015], [0.0795, 0], [-0.0795, 0], [-0.087, 0.0015], [-0.094, -0.0025], [-0.0975, -0.012], [-0.098, -0.03]];
  const fall = (z) => { const t = (z - z0) / (z1 - z0); return -0.03 * smooth(0.45, 0.62, t); }, narrow = (z) => 1 - 0.1 * (z - z0) / (z1 - z0);
  B.dash.add(uv(loftRings(16, ring.length, (i, j) => { const z = z0 + (z1 - z0) * i / 15; return [ring[j][0] * narrow(z), yTop + ring[j][1] + fall(z), z]; })));
  const g0 = V(-0.034, yTop + 0.002, seatZ + 0.6);
  const plateAt = (zf, zb) => { B.black.add(keyCap(0.151, zf - zb + 0.003, 0.001, 0.0004).rotateX(Math.PI / 2).translate(0, yTop, (zf + zb) / 2)); B.panel.add(uv(keyCap(0.148, zf - zb, 0.0032, 0.0014).rotateX(Math.PI / 2).translate(0, yTop, (zf + zb) / 2))); };
  plateAt(R - 0.034, 0.118); plateAt(0.114, 0.062);
  for (let k = 0; k < 3; k++) { // two switches and a blank plate
    const x = 0.034 - k * 0.034;
    B.black.add(keyCap(0.029, 0.037, 0.0006, 0.0002).rotateX(Math.PI / 2).translate(x, yTop + 0.0031, 0.088));
    B.dark.add(keyCap(0.026, 0.034, k === 2 ? 0.0022 : 0.006, 0.0016).rotateX(Math.PI / 2 + (k === 2 ? 0 : 0.12)).translate(x, yTop + 0.003, 0.088));
    if (k < 2) B.mirror.add(keyCap(0.012, 0.0014, 0.0003, 0.0001).rotateX(Math.PI / 2 + 0.12).translate(x, yTop + 0.0092, 0.079));
  }
  const share = (y) => smooth(0.004, 0.062, y - g0.y); // from the frame to the neck of the boot
  const square = (r, y, dz) => (j) => { const a = j / 32 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), q = r / (Math.abs(c) ** 6 + Math.abs(s) ** 6) ** (1 / 6 * smooth(0.012, 0.03, r)); return [g0.x + c * q, g0.y + y, g0.z + s * q * 1.1 - dz]; };
  const collar = [square(0.0535, 0, 0), square(0.0535, 0.004, 0), square(0.052, 0.006, 0), square(0.049, 0.006, 0), square(0.0475, 0.003, 0)];
  B.metal.add(loftRings(collar.length, 32, (i, j) => collar[i](j)));
  const boot = [square(0.048, 0.003, 0), square(0.0475, 0.0065, 0)];
  for (let k = 0; k < 5; k++) { const r = 0.0445 - k * 0.0068, y = 0.0075 + k * 0.0105, z = 0.0028 * k; boot.push(square(r, y, z), square(r, y + 0.0055, z + 0.001), square(r - 0.0012, y + 0.0068, z + 0.0013), square(r - 0.0065, y + 0.0074, z + 0.0015)); }
  boot.push(square(0.0105, 0.0625, 0.0135), square(0.0098, 0.0715, 0.0155), square(0.007, 0.0725, 0.0157));
  B.dark.add(withStick(loftRings(boot.length, 32, (i, j) => boot[i](j)), share));
  B.metal.add(withStick(new THREE.CylinderGeometry(0.0055, 0.0065, 0.15, 16).rotateX(-0.2).translate(g0.x, g0.y + 0.135, g0.z - 0.03)));
  const onKnob = (g) => withStick(g.rotateX(-0.2).translate(g0.x, g0.y + 0.203, g0.z - 0.044));
  B.metal.add(onKnob(turned([[0.0078, -0.011], [0.0082, -0.002], [0.0098, 0], [0.0098, 0.004]], 24)));
  B.dark.add(onKnob(turned([[0.008, 0], [0.012, 0.001], [0.0178, 0.0052], [0.0215, 0.01], [0.0238, 0.016], [0.0245, 0.023], [0.0238, 0.0295], [0.0215, 0.035], [0.0178, 0.0395], [0.013, 0.0428]], 36)));
  B.metal.add(onKnob(turned([[0.013, 0.0428], [0.0122, 0.0438], [0.0001, 0.0442]], 28)));
  for (const [x, z, w, l] of [[-0.0055, 0, 0.0011, 0.013], [0, 0, 0.0011, 0.013], [0.0055, 0, 0.0011, 0.013], [0, 0, 0.0121, 0.0011]]) B.black.add(onKnob(new THREE.BoxGeometry(w, 0.0005, l).translate(x, 0.0443, z)));
  // Foot of the hand brake: a plinth with a black slot between two ribs.
  slab('dash', 0.066, 0.032, 0.17, pivot.x - 0.012, pivot.y - 0.006, pivot.z, 0.009, 3);
  B.black.add(keyCap(0.03, 0.115, 0.001, 0.0004).rotateX(Math.PI / 2).translate(pivot.x, pivot.y + 0.0098, pivot.z + 0.012));
  for (const s of [1, -1]) slab('dark', 0.004, 0.006, 0.125, pivot.x + s * 0.0175, pivot.y + 0.011, pivot.z + 0.012, 0.0018);
  // Tray for coins behind the switches, then a padded lid.
  const cz = seatZ + 0.33, cy = yTop + fall(cz) + 0.002, wall = [square(0.03, 0, 0), square(0.03, 0.006, 0), square(0.0275, 0.0075, 0), square(0.0255, 0.006, 0), square(0.0235, -0.001, 0)];
  B.dark.add(loftRings(wall.length, 32, (i, j) => wall[i](j)).translate(-g0.x - 0.012, cy - g0.y - 0.003, cz - g0.z));
  for (const [x, z, r] of [[-0.006, 0.006, 0.0118], [0.006, -0.008, 0.0105], [-0.009, -0.011, 0.01]]) B.metal.add(turned([[r, 0], [r, 0.0014], [r - 0.0012, 0.0018], [0.0001, 0.0014]], 20).rotateX(0.04).translate(x - 0.012, cy + 0.0005 + 0.0016 * (z < 0 ? 1 : 0), cz + z));
  const lz = seatZ + 0.08, ly = yTop + fall(lz);
  B.black.add(keyCap(0.156, 0.303, 0.001, 0.0004).rotateX(Math.PI / 2).translate(0, ly, lz));
  slab('dash', 0.152, 0.02, 0.3, 0, ly + 0.008, lz, 0.0085, 3);
  const pad = [[0.058, 0.13], [0.058, -0.13], [-0.058, -0.13], [-0.058, 0.13]], loop = pad.flatMap(([x, z], k) => { const [a, b] = pad[(k + 1) % 4]; return line(24, (t) => [x + (a - x) * t, ly + 0.018, lz + z + (b - z) * t]).slice(0, -1); });
  B.seam.add(seamLine(loop, () => V(0, 1, 0), { width: 0.005, closed: true }));
  slab('metal', 0.03, 0.006, 0.006, 0, ly + 0.011, lz + 0.152, 0.002);
  pedals(B, floor, R);

  // --- door cards: sewn black roll at the sill, a cloth panel in a bright frame, arm rest with a pull, crank, opener, pocket, speaker ---
  const zF = R + 0.1, zB = seatZ - 0.5, restAt = [zB + 0.1, zF - 0.25];
  /** How far the card stands into the cabin at height q (0..1 of the door). */
  const card = (q) => 0.012 + 0.022 * smooth(0.895, 0.93, q) - 0.02 * smooth(0.965, 1, q) - 0.004 * smooth(0.625, 0.64, q) * (1 - smooth(0.88, 0.895, q)) + 0.006 * (1 - smooth(0.44, 0.47, q));
  const rows = [0, 0.2, 0.43, 0.445, 0.46, 0.475, 0.55, 0.625, 0.632, 0.64, 0.76, 0.88, 0.8875, 0.895, 0.9025, 0.9125, 0.9225, 0.932, 0.95, 0.965, 0.975, 0.985, 0.993, 1];
  for (const s of [1, -1]) {
    const { x, H } = doorSkin({ seat, surface, s, card }), y = (q) => floor + H * q, inward = V(-s, 0, 0), rise = (q) => 0.014 * smooth(0.97, 1, q);
    const face = (list, a, b, off, n) => surface(n, list.length - 1, (u, v, o) => { const z = a + (b - a) * u, q = list[Math.round(v * (list.length - 1))]; o.set(x(q, z, off), y(q) + rise(q), z); }, (m) => m.x * s < 0);
    B.panel.add(uv(face(rows.slice(0, 5), zB, zF, 0, 8)));
    B.dash.add(uv(face(rows.slice(4), zB, zF, 0, 10)));
    // Cloth, a little padded, sewn along its middle, with a bright strip above and below.
    const za = zB + 0.04, zb = zF - 0.05, puff = (q, z) => 0.0035 * Math.min(1, Math.min(q - 0.64, 0.88 - q) / 0.02, Math.max(0, Math.min(z - za, zb - z)) / 0.01) ** 0.5;
    B.cloth.add(uv(surface(16, 10, (u, v, o) => { const e = (t, k) => (t < 1 / k ? 0.08 * t * k : t > 1 - 1 / k ? 1 - 0.08 * (1 - t) * k : 0.08 + 0.84 * (t - 1 / k) / (1 - 2 / k)), q = 0.64 + 0.24 * e(v, 10), z = za + (zb - za) * e(u, 16); o.set(x(q, z, 0.0004 + puff(q, z)), y(q), z); }, (m) => m.x * s < 0)));
    B.seam.add(seamLine(line(60, (t) => { const z = za + 0.01 + (zb - za - 0.02) * t; return [x(0.93, z, 0.0004), y(0.932), z]; }), () => V(-s, 0.5, 0), { width: 0.005 }));
    for (const q of [0.8895, 0.6305]) B.metal.add(proSweep(2, 4, (i, k) => { const z = i ? zb : za; return [x(q, z, [0, 0.0028, 0.0028, 0][k]), y(q) + [0.0022, 0.0014, -0.0014, -0.0022][k], z]; }));
    // Arm rest: a padded bar that runs out to both ends, a hollow for the hand and a bowed pull in front of it.
    const bar = 26, reach = (t) => smooth(0, 0.12, t) * (1 - smooth(0.8, 1, t)), restZ = (t) => restAt[0] + (restAt[1] - restAt[0]) * t, body = [[-0.004, -0.036], [0.02, -0.034], [0.036, -0.026], [0.044, -0.012], [0.045, 0.002], [0.041, 0.0095], [0.034, 0.012], [-0.004, 0.012]];
    B.dash.add(uv(proSweep(bar, body.length, (i, j) => { const t = i / (bar - 1), k = 0.12 + 0.88 * reach(t); return [x(0.55, 0) - s * body[j][0] * k, y(0.565) + body[j][1] * (0.55 + 0.45 * k), restZ(t)]; })));
    B.seam.add(seamLine(line(40, (t) => { const q = 0.13 + 0.66 * t; return [x(0.55, 0) - s * 0.0385, y(0.565) + 0.0112, restZ(q)]; }), () => V(-s * 0.4, 1, 0), { width: 0.005 }));
    const pz = seatZ + 0.36;
    B.black.add(keyCap(0.12, 0.026, 0.0008, 0.0003).rotateX(Math.PI / 2).translate(x(0.55, 0) - s * 0.019, y(0.565) + 0.0116, pz));
    B.dark.add(proSweep(14, 10, (i, j) => { const t = i / 13, a = j / 10 * Math.PI * 2, r = 0.0062; return [x(0.55, 0) - s * 0.0205 + Math.cos(a) * r, y(0.565) + 0.008 + 0.021 * Math.sin(Math.PI * t) ** 0.45 + Math.sin(a) * r * 1.2, pz - 0.066 + 0.132 * t]; }));
    // Opener: a lever in a shell in a bright frame.
    const oz = seatZ + 0.5, ox = x(0.76, oz, 0.004);
    B.metal.add(keyCap(0.108, 0.053, 0.004, 0.0015).rotateY(s * Math.PI / 2).translate(ox, y(0.76), oz));
    B.black.add(keyCap(0.098, 0.043, 0.0007, 0.0003).rotateY(s * Math.PI / 2).translate(ox - s * 0.0042, y(0.76), oz));
    B.metal.add(proSweep(8, 8, (i, j) => { const t = i / 7, q = j / 8 * Math.PI * 2; return [ox - s * (0.0065 + 0.008 * smooth(0, 0.7, t)) + Math.cos(q) * 0.0022, y(0.76) + Math.sin(q) * 0.0125, oz + 0.04 - 0.062 * t]; }));
    // Window crank: boss, bowed arm, turning knob.
    const wz = seatZ + 0.32, wy = y(0.74), wx = x(0.74, wz, 0.004), sideways = (g) => g.rotateZ(s * Math.PI / 2), put = (g, d, up, z) => g.translate(wx - s * d, wy + up, wz + z);
    B.dark.add(put(sideways(turned([[0.021, 0], [0.02, 0.006], [0.0145, 0.0105], [0.0125, 0.019], [0.0001, 0.0205]], 26)), 0, 0, 0));
    B.dark.add(uv(proSweep(8, 6, (i, k) => { const t = i / 7, q = k / 6 * Math.PI * 2, w = 0.0085 - 0.0025 * t; return [wx - s * (0.0155 + 0.006 * t) + Math.cos(q) * 0.0042, wy + 0.058 * t - Math.sin(q) * w * 0.7, wz - 0.052 * t - Math.sin(q) * w * 0.7]; })));
    B.metal.add(put(sideways(turned([[0.0048, 0], [0.0048, 0.0014], [0.0001, 0.002]], 16)), 0.0202, 0, 0));
    B.dark.add(put(sideways(ribbed([[0.0088, 0], [0.0102, 0.003], [0.0102, 0.02], [0.0085, 0.023], [0.0001, 0.0236]], 14, 0.0007, 0.0095)), 0.021, 0.058, -0.052));
    // Lock pin at the rear end of the sill.
    B.dark.add(turned([[0.008, 0], [0.0072, 0.003], [0.0036, 0.004], [0.0036, 0.016], [0.0052, 0.019], [0.0052, 0.028], [0.0035, 0.0305], [0.0001, 0.031]], 16).translate(s * (side - 0.03), seat.belt + 0.011, seatZ - 0.06));
    // Pocket: a second skin with a dark opening and a rolled lip; the speaker in front of it.
    const pf = zF - 0.31, pb = zB + 0.12, pocket = [[0.05, 0.002], [0.07, 0.02], [0.12, 0.028], [0.29, 0.031], [0.315, 0.033], [0.33, 0.0305], [0.332, 0.024]];
    B.panel.add(uv(surface(14, pocket.length - 1, (u, v, o) => { const [q, d] = pocket[Math.round(v * (pocket.length - 1))], k = Math.min(1, Math.min(u, 1 - u) * 14); o.set(x(0.2, 0) - s * d * (0.05 + 0.95 * k), y(q), pb + (pf - pb) * u); }, (m) => m.x * s < 0)));
    B.black.add(surface(14, 1, (u, v, o) => { const k = Math.min(1, Math.min(u, 1 - u) * 14); o.set(x(0.2, 0) - s * (0.024 * k * v + 0.0008), y(0.329), pb + (pf - pb) * u); }, (m) => m.y > 0));
    speaker(B, s, x(0.24, 0, 0.002), y(0.25), zF - 0.17, 0.064);
    for (const [q, z] of [[0.38, zB + 0.07], [0.38, zF - 0.045], [0.07, zF - 0.045]]) B.dark.add(new THREE.SphereGeometry(0.0062, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.4, 1).rotateZ(s * Math.PI / 2).translate(x(q, z, 0.0003), y(q), z));
    B.seam.add(seamLine(line(50, (t) => [x(0.452, 0, 0.001), y(0.4515), zB + 0.03 + (zF - zB - 0.06) * t]), () => inward, { width: 0.005 }));
  }
  footWalls(B, uv, { top: T - 0.11, floor, side, z: zF + 0.17 });

  picture(prints.build(), print(), { glow: 0.75, roughness: 0.5 });
  const lit = V(0, -0.045, -0.03).applyMatrix4(holder);
  let oil = GAUGES[1][4];
  return {
    ...own,
    stick: { foot: g0, knob: V(g0.x, g0.y + 0.226, g0.z - 0.0487), pose: 'knob' },
    lamps: [[lit.x, lit.y, lit.z, 0.2], [0, ry, sz - 0.05, 0.16]],
    update(car, dt) {
      const rpm = Math.min(1, Math.max(0, car.rpm || 0));
      oil += (0.24 + 0.42 * Math.min(1, rpm * 1.6) - oil) * ease(0.06, dt);
      pressure.quaternion.copy(upright).multiply(spinZ.setFromAxisAngle(axis, A0 + SW * oil));
    },
  };
}

/**
 * Steering wheel in mount space (as gtWheel): a thin rim with thicker grips at the hands, three flat plates with three openings each,
 * bolted to a boss, and a big pad with six corners.
 */
export function retroWheel(W, { rim, tube, dish }) {
  const thin = tube * 0.92, full = tube * 0.985, grip = 0.62; // rad above and below the middle of each side where the grips end
  /** Radius of the tube at angle a: the grips stand out by a millimetre, with a groove at both ends. */
  const thick = (a) => { const d = Math.abs(Math.atan2(Math.sin(a), Math.abs(Math.cos(a)))) - grip; return Math.abs(d) < 0.008 ? thin - 0.0008 : d < 0 ? full : thin; };
  const steps = [];
  for (const k of [0, 1]) for (let i = 0; i < 2; i++) { // equal steps, and close ones around each groove
    const a = k * Math.PI + (i ? grip : -grip), b = k * Math.PI + (i ? Math.PI - grip : grip), n = 24;
    steps.push(a - 0.011, a - 0.0065, a + 0.0065, a + 0.011); for (let j = 1; j < n; j++) steps.push(a + (b - a) * j / n);
  }
  steps.sort((a, b) => a - b); steps.push(steps[0] + Math.PI * 2);
  const M = 20, P = [], U = [], I = [];
  steps.forEach((a, i) => { for (let j = 0; j <= M; j++) { const q = j / M * Math.PI * 2, r = thick(a), d = rim + r * Math.cos(q); P.push(Math.cos(a) * d, Math.sin(a) * d, r * Math.sin(q)); U.push(a / (Math.PI * 2), j / M); if (i && j) { const c = i * (M + 1) + j; I.push(c, c - M - 2, c - 1, c, c - M - 1, c - M - 2); } } });
  const ring = new THREE.BufferGeometry();
  ring.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); ring.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); ring.setIndex(I); ring.computeVertexNormals();
  W.rim.add(ring);
  // Seam on the inner side of the grips.
  for (const k of [0, 1]) {
    const arc = line(44, (t) => { const a = k * Math.PI + (t * 2 - 1) * (grip - 0.02), r = rim - full * Math.cos(0.5); return [Math.cos(a) * r, Math.sin(a) * r, -full * Math.sin(0.5)]; });
    W.seam.add(seamLine(arc, (i) => new THREE.Vector3(-arc[i].x * 5, -arc[i].y * 5, -0.5), { twin: true, width: 0.0105, lift: 0.0009 }));
  }
  // Spokes: plates that run from the boss up to the rim.
  const r0 = 0.034, r1 = rim - thin * 0.4, zHub = dish * 0.8, len = Math.hypot(r1 - r0, zHub), tilt = Math.atan2(zHub, r1 - r0);
  for (const a of [-0.12, Math.PI + 0.12, -Math.PI / 2]) {
    const s = new THREE.Shape(), half = (t) => 0.0155 + 0.008 * (1 - t) ** 1.6;
    s.moveTo(0, -half(0));
    for (let k = 1; k <= 8; k++) s.lineTo(len * k / 8, -half(k / 8));
    for (let k = 8; k >= 0; k--) s.lineTo(len * k / 8, half(k / 8));
    for (const [u, v] of [[0.4, 0.54], [0.6, 0.72], [0.78, 0.88]]) { // three slots, shorter toward the rim
      const p = new THREE.Path(), q = half(u) * 0.46, b = len * u + q, e = len * v - q * 0.4;
      p.moveTo(b, -q); p.lineTo(e, -q); p.absarc(e, 0, q, -Math.PI / 2, Math.PI / 2, false); p.lineTo(b, q); p.absarc(b, 0, q, Math.PI / 2, Math.PI * 1.5, false);
      s.holes.push(p);
    }
    W.spoke.add(new THREE.ExtrudeGeometry(s, { depth: 0.0026, bevelEnabled: true, bevelThickness: 0.0008, bevelSize: 0.001, bevelSegments: 1, curveSegments: 6 }).translate(0, 0, -0.0013).rotateY(tilt).translate(r0, 0, zHub).rotateZ(a));
    W.dark.add(roundBox(0.02, 0.038, 0.011, 0.005, 2).rotateY(tilt).translate(r1 - 0.006, 0, 0.003).rotateZ(a)); // clamp at the rim
  }
  nitroButtons(W, { arm: 'dark', foot: [0.112, 0, 0.0165], wide: 0.02, neck: 0.0095, thick: 0.0045, square: 1 });
  // Boss behind the plates, and the ring that holds them with its six bolts.
  const turned = (pts, k = 40) => new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), k).rotateX(-Math.PI / 2).translate(0, 0, zHub);
  W.dark.add(turned([[0.033, -0.026], [0.036, -0.012], [0.052, -0.003]]));
  W.spoke.add(turned([[0.052, -0.003], [0.0525, 0.004], [0.0505, 0.0062], [0.03, 0.0062]]));
  for (let k = 0; k < 6; k++) {
    const a = (k + 0.5) / 6 * Math.PI * 2, x = Math.cos(a) * 0.0455, y = Math.sin(a) * 0.0455;
    W.spoke.add(new THREE.CylinderGeometry(0.0036, 0.004, 0.003, 14).rotateX(Math.PI / 2).translate(x, y, zHub - 0.0076));
    W.dark.add(new THREE.CircleGeometry(0.002, 6).rotateY(Math.PI).translate(x, y, zHub - 0.0093));
  }
  // Pad: six corners, wide at the top, on a neck, with a bevel all round and a sunk middle.
  const C = [[0.047, 0.04], [0.068, 0.011], [0.037, -0.05], [-0.037, -0.05], [-0.068, 0.011], [-0.047, 0.04]], m = C.length;
  const point = (j, k, depth) => { const q = C[j % m], l = Math.hypot(...q); return [q[0] * (1 - k / l), q[1] * (1 - k / l), depth]; };
  const pad = (rows) => loftRings(rows.length, m * 5, (i, j) => { const t = [0.05, 0.1, 0.5, 0.9, 0.95][j % 5], a = point(Math.floor(j / 5), ...rows[i]), b = point(Math.floor(j / 5) + 1, ...rows[i]); return a.map((v, q) => v + (b[q] - v) * t); });
  const zp = zHub - 0.012;
  W.dark.add(pad([[0.018, zp + 0.008], [0.017, zp]]), pad([[0.002, zp], [0, zp - 0.0025], [0, zp - 0.008], [0.0022, zp - 0.0112], [0.0095, zp - 0.0165], [0.0112, zp - 0.0172], [0.0135, zp - 0.0172], [0.0148, zp - 0.0162], [0.03, zp - 0.0168]]));
  // Two slanted strokes on the pad (the car's own sign).
  for (const x of [0.0055, -0.0055]) W.marker.add(roundBox(0.0055, 0.022, 0.002, 0.0008, 1).rotateZ(-0.35).translate(x, -0.004, zp - 0.0174));
}
