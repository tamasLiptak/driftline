// Engine of the Raijin GT: a straight six with two camshafts, standing lengthwise. Red wrinkle-paint covers with ground ribs, open
// cam wheels, six runners to a plenum on the right, the exhaust on the left: headers under a heat shield, or a turbo with its
// pipes. Laid out from the bay (frame of js/car/engineBay.js), so it moves with the shape of the car.
import {
  add, airBox, along, at, battery, belt, bent, bolt, bolts, booster, bottle, braided, cap, clamp, coneFilter, coupler, fuseBox, heatTint, hose, line, loom,
  mix, pad, plug, pulley, radiator, rounded, screw, strutBrace, sub, unit,
} from './parts.js';
import * as THREE from 'three';

const LONG = 0.6;                       // m: length of the head
const PORTS = [0, 1, 2, 3, 4, 5].map((i) => 0.06 + i * 0.096);
const CAM = 0.105;                      // m: camshafts beside the middle
const COVER = 0.094;                    // m: height of the covers with their ribs
const LEAN = 0.05;                      // rad: the engine hangs lower in front
const PIPE = 0.036;                     // m: radius of the big air pipes

/** Block, head and the two covers. Local space: y = 0 where the covers sit on the head, z = 0 the rear of the head. */
function core(m) {
  m.use('castDark').in(at(0, -0.29, LONG / 2), () => m.box(0.3, 0.3, LONG - 0.02, 0.012));
  m.use('cast').in(at(0, -0.07, LONG / 2), () => m.box(0.352, 0.14, LONG, 0.008));
  for (const z of PORTS) m.both(() => { m.in(at(0.173, -0.018, z + 0.048), () => m.box(0.016, 0.03, 0.022, 0.004)); m.in(at(0.148, -0.2, z), () => m.box(0.016, 0.1, 0.018, 0.005)); });
  // Covers: a common base, a long hump over each camshaft.
  const red = 'wrinkle';
  m.use(red).plate(pad(0.366, LONG + 0.004, 0.022, 0, LONG / 2), 0.014, { b: 0.004 });
  m.both(() => {
    m.use(red).pillow(pad(0.138, LONG - 0.012, 0.04, CAM, LONG / 2), [[0, 0.01], [0.001, 0.02], [0.004, 0.05], [0.008, 0.066], [0.014, 0.077], [0.022, 0.084], [0.03, 0.0868], [0.038, 0.0875]]);
    for (const z of [0.02, 0.118, 0.216, 0.314, 0.412, 0.51, 0.585]) screw(m, [0.176, 0.013, z], [0, 1, 0], 0.0052, 'steel');
  });
  // Ribs with ground tops; the left cover leaves room for the oil cap.
  for (const s of [1, -1]) for (let k = -2; k <= 2; k++) {
    const z0 = 0.052 + 0.006 * Math.abs(k), z1 = LONG - (s > 0 ? 0.135 : 0.05) - 0.006 * Math.abs(k), x = s * CAM + k * 0.0172;
    m.use(red).in(at(x, 0.0865 - Math.abs(k) * 0.0004, (z0 + z1) / 2), () => m.box(0.0084, 0.01, z1 - z0, 0.0022));
    m.use('machined').in(at(x, 0.0917 - Math.abs(k) * 0.0004, (z0 + z1) / 2), () => m.box(0.0062, 0.0022, z1 - z0 - 0.004, 0.0008));
  }
  m.use(red).in(at(CAM, 0.08, LONG - 0.082), () => m.lathe([[0.036, 0], [0.034, 0.009], [0.03, 0.011], [0, 0.011]], 28));
  cap(m, [CAM, 0.089, LONG - 0.082], [0, 1, 0], 0.026, 'machined', 'cap');
  // Coil cover between them.
  m.use('wrinkleBlack').in(at(0, 0.012, 0), () => m.pillow(pad(0.07, LONG - 0.03, 0.012, 0, LONG / 2), [[0, 0], [0, 0.042], [0.0015, 0.0455], [0.004, 0.0475], [0.007, 0.048]]));
  m.in(at(0, 0.0606, 0.46, 0, Math.PI / 2), () => m.sticker('plate', 0.236, 0.043));
  for (const z of [0.045, 0.17, 0.295, LONG - 0.04]) m.both(() => screw(m, [0.0265, 0.0595, z], [0, 1, 0], 0.0048, 'steel'));
  loom(m, [[0, 0.045, 0.02], [0.0, 0.05, -0.004], [-0.05, 0.03, -0.014], [-0.14, 0.02, -0.012], [-0.2, 0.01, 0.0]], 0.0085, 14);
  // Breathers of the covers.
  m.both(() => m.use('machined').in(along([CAM, 0.074, 0.03], [0, 0.5, -1]), () => m.lathe([[0.012, 0], [0.012, 0.02], [0.0095, 0.022], [0.0095, 0.03], [0, 0.03]], 14)));
}

/** Front of the engine: cam wheels with their belt, covers, pulleys, alternator, pump. */
function front(m) {
  const z = LONG;
  m.in(at(0, 0, z, Math.PI / 2), () => m.use('castDark').plate(rounded([[-0.176, -0.055], [0.176, -0.055], [0.176, 0.06], [0.12, 0.3], [0.08, 0.42], [-0.08, 0.42], [-0.12, 0.3], [-0.176, 0.06]], 0.045, 6), 0.012, { b: 0.003 }));
  m.both(() => m.in(along([CAM, -0.004, z + 0.026], [0, 0, 1]), () => {
    // Adjustable cam wheel: toothed rim, five spokes, clamping bolts on slots.
    m.use('machined').lathe([[0.05, -0.013], [0.061, -0.013], [0.061, 0.013], [0.05, 0.013], [0.05, -0.013]], 36);
    m.use('accent').lathe([[0.02, -0.006], [0.051, -0.006]], 30);
    for (let k = 0; k < 5; k++) m.in(new THREE.Matrix4().makeRotationY(k / 5 * 6.2832), () => { m.in(at(0.034, 0.002, 0), () => m.box(0.038, 0.014, 0.0135, 0.003)); bolt(m, [0.0445, 0.009, 0], [0, 1, 0], 0.0042); m.use('accent'); });
    m.lathe([[0.021, -0.006], [0.021, 0.011], [0.018, 0.013], [0, 0.013]], 22);
    bolt(m, [0, 0.013, 0], [0, 1, 0], 0.0095);
  }));
  belt(m, [[CAM, -0.004, 0.0612], [-CAM, -0.004, 0.0612], [0, -0.33, 0.05]], z + 0.026, 0.022);
  m.in(along([0, -0.09, z + 0.026], [0, 0, 1]), () => m.use('machined').lathe([[0.026, -0.012], [0.028, -0.012], [0.028, 0.012], [0.02, 0.012], [0.018, 0.006], [0, 0.006]], 24));
  bolt(m, [0, -0.09, z + 0.033], [0, 0, 1], 0.008);
  // Lower cover.
  m.in(at(0, 0, z + 0.012, Math.PI / 2), () => m.use('plastic').plate(rounded([[-0.13, 0.13], [0.13, 0.13], [0.115, 0.3], [0.075, 0.42], [-0.075, 0.42], [-0.115, 0.3]], 0.03, 5), 0.034, { b: 0.006 }));
  bolts(m, [[0.108, -0.155, z + 0.046], [-0.108, -0.155, z + 0.046], [0.09, -0.31, z + 0.046], [-0.09, -0.31, z + 0.046]], [0, 0, 1], 0.006);
  // Accessories on one ribbed belt.
  const zb = z + 0.078, wheels = [[0.165, -0.2, 0.05], [0, -0.17, 0.052], [-0.172, -0.19, 0.03], [0, -0.35, 0.072]];
  wheels.forEach(([x, y, r], i) => pulley(m, [x, y, zb], [0, 0, 1], r, 0.022, i === 1 ? 'machined' : i === 3 ? 'blackSteel' : 'steel'));
  belt(m, wheels, zb, 0.02);
  m.use('cast').in(along([-0.172, -0.19, zb - 0.135], [0, 0, 1]), () => m.lathe([[0.04, 0], [0.058, 0.008], [0.062, 0.02], [0.062, 0.05], [0.066, 0.052], [0.066, 0.06], [0.062, 0.062], [0.062, 0.095], [0.05, 0.11], [0.02, 0.114], [0.02, 0.124]], 26));
  for (let k = 0; k < 10; k++) { const a = k / 10 * 6.283; m.use('shade').in(at(-0.172 + Math.cos(a) * 0.047, -0.19 + Math.sin(a) * 0.047, zb - 0.0275, 0, 0, a), () => m.box(0.016, 0.006, 0.006, 0.001)); }
  m.use('castDark').in(along([0.165, -0.2, zb - 0.11], [0, 0, 1]), () => m.lathe([[0, 0], [0.036, 0], [0.042, 0.01], [0.042, 0.07], [0.03, 0.084], [0.018, 0.086], [0.018, 0.1]], 22));
}

/** Runners, plenum, throttle, fuel rail. @returns the mouth of the throttle in local space, open to the front */
function intakeSide(m) {
  const px = -0.385, py = 0.004, r = 0.06, mouth = [px, py, LONG + 0.034];
  m.use('machined').in(at(-0.18, -0.055, LONG / 2), () => m.box(0.012, 0.074, LONG - 0.012, 0.003));
  m.use('cast').in(along([px, py, 0], [0, 0, 1]), () => m.lathe([[0, 0.006], [0.02, 0.008], [0.044, 0.018], [0.057, 0.034], [r, 0.052], [r, 0.3], [r, LONG - 0.052], [0.055, LONG - 0.036], [0.05, LONG - 0.03]], 30));
  for (const z of [0.12, 0.3, 0.48]) m.in(along([px, py, z], [0, 0, 1]), () => m.lathe([[r, -0.003], [r + 0.0022, -0.002], [r + 0.0022, 0.002], [r, 0.003]], 30));
  PORTS.forEach((z, i) => {
    const way = bent([[-0.184, -0.055, z], [-0.245, -0.05, z], [-0.35, -0.004, z]], 0.07, 0.12);
    m.use('cast').tube(way, (t) => 0.0225 + 0.012 * Math.max(0, t - 0.72) / 0.28, { radial: 14, flat: [1.32, 1], side: [0, 1, 0] });
    for (const s of [-1, 1]) bolt(m, [-0.187, -0.03, z + s * 0.036], [-1, 0, 0], 0.0062);
    // Injector between runner and rail, its plug, and the plug's wire.
    const lo = [-0.214, -0.028, z], hi = [-0.236, 0.016, z];
    m.in(along(lo, sub(hi, lo)), () => { m.use('machined').lathe([[0.012, -0.004], [0.012, 0.006], [0.008, 0.007]], 12); m.use('blue').lathe([[0.0075, 0.006], [0.0075, 0.03], [0.0055, 0.031], [0.0055, 0.04]], 12); });
    plug(m, [-0.217, -0.003, z], [0.75, 0.6, 0], 0.62);
    line(m, [[-0.198, 0.014, z], [-0.194, 0.024, z + 0.008], [-0.198, 0.024, z + 0.026]], 0.0022, 'gloss', 5);
    if (i % 2) line(m, [[px + 0.02, py + r - 0.002, z + 0.03], [px + 0.045, py + r + 0.012, z + 0.03], [px + 0.09, 0.03, z + 0.02], [px + 0.12, -0.02, z + 0.03]], 0.0026, 'accent', 10);
  });
  loom(m, [[-0.2, 0.012, 0.0], [-0.199, 0.026, 0.06], [-0.199, 0.026, 0.3], [-0.199, 0.026, LONG - 0.05]], 0.0055, 20);
  m.use('red').tube([[-0.24, 0.024, 0.026], [-0.24, 0.024, LONG - 0.028]], 0.0112, { radial: 14, caps: true });
  for (const z of [0.108, 0.3, 0.492]) { m.use('machined').in(at(-0.226, 0.008, z), () => m.box(0.03, 0.006, 0.016, 0.002)); bolt(m, [-0.215, 0.011, z], [0, 1, 0], 0.005); }
  // Pressure regulator at the front of the rail, lines at both ends.
  m.in(along([-0.24, 0.024, LONG - 0.028], [0, 0, 1]), () => { m.use('machined').lathe([[0.013, 0], [0.013, 0.012], [0.02, 0.014], [0.021, 0.02], [0.021, 0.026], [0.012, 0.034], [0.005, 0.036], [0.005, 0.046], [0, 0.046]], 20); });
  braided(m, [[-0.24, 0.024, 0.026], [-0.24, 0.024, -0.005], [-0.27, 0.0, -0.03], [-0.3, -0.12, -0.035]], 0.0068, 12);
  // Throttle: flange, housing, shaft with its wheel and cable, sensor.
  m.in(along([px, py, LONG - 0.03], [0, 0, 1]), () => {
    m.use('machined').lathe([[0.046, 0], [0.056, 0], [0.056, 0.012], [0.042, 0.013]], 28);
    m.use('cast').lathe([[0.042, 0.012], [0.0425, 0.05], [0.039, 0.052]], 26); m.use('machined').lathe([[0.039, 0.05], [0.039, 0.064], [0.035, 0.064], [0.035, 0.03]], 26);
  });
  for (let k = 0; k < 4; k++) { const a = (k + 0.5) / 4 * 6.283; bolt(m, [px + Math.cos(a) * 0.05, py + Math.sin(a) * 0.05, LONG - 0.018], [0, 0, 1], 0.0055); }
  m.use('zinc').in(along([px + 0.04, py + 0.004, LONG], [1, 0, 0]), () => m.lathe([[0.007, 0], [0.007, 0.012], [0.023, 0.012], [0.0225, 0.015], [0.0195, 0.0165], [0.0225, 0.018], [0.023, 0.021], [0.006, 0.022], [0, 0.022]], 22));
  line(m, [[px + 0.057, py + 0.026, LONG], [px + 0.057, py + 0.034, LONG - 0.06], [px + 0.07, 0.06, 0.28], [px + 0.04, 0.05, 0.06], [px + 0.06, 0.02, -0.05]], 0.0026, 'gloss', 18);
  m.use('plastic').in(at(px - 0.052, py, LONG), () => m.box(0.026, 0.034, 0.03, 0.004)); plug(m, [px - 0.06, py + 0.012, LONG], [-0.4, 1, 0], 0.8);
  // Idle valve on the plenum.
  m.use('blackSteel').in(along([px + 0.005, py + r + 0.012, 0.19], [0, 0, 1]), () => m.lathe([[0, 0], [0.015, 0.001], [0.016, 0.006], [0.016, 0.05], [0.012, 0.054], [0.012, 0.066], [0, 0.067]], 18));
  m.use('machined').in(at(px + 0.005, py + r, 0.218), () => m.box(0.04, 0.012, 0.03, 0.003));
  return mouth;
}

/** Headers under a pressed heat shield. */
function headers(m) {
  PORTS.forEach((z, i) => {
    const to = 0.2 - (i % 3) * 0.02;
    m.use('hot').tube(bent([[0.176, -0.066, z], [0.236 + (i % 2) * 0.012, -0.07, z], [0.262, -0.2, z * 0.55 + to * 0.6], [0.25, -0.4, 0.14 + i * 0.012]], 0.055, 0.2), 0.0195, { radial: 12, tint: (t) => heatTint(0.15 + 0.75 * t) });
    m.use('steel').in(at(0.182, -0.066, z), () => m.box(0.01, 0.062, 0.078, 0.003));
    for (const s of [-1, 1]) bolt(m, [0.187, -0.066 + s * 0.022, z + s * 0.03], [1, 0, 0], 0.0062, 'zinc');
  });
  // Shield: a sheet bent over the pipes, with beads and rolled edges, on four bolts with washers.
  const A = 11, Z = 34, z0 = 0.045, z1 = LONG - 0.045;
  const rows = Array.from({ length: A }, (_, i) => {
    const a = i / (A - 1), t = Math.PI * 0.5 * Math.min(1, a / 0.6), x = a < 0.6 ? 0.205 + 0.09 * Math.sin(t) : 0.295 + 0.012 * (a - 0.6), y = a < 0.6 ? -0.08 + 0.072 * Math.cos(t) : -0.08 - 0.3 * (a - 0.6);
    return Array.from({ length: Z }, (_, j) => { const v = j / (Z - 1), bead = Math.max(0, Math.cos((v * 5 - 0.5) * Math.PI * 2)) ** 6 * 0.0035 * Math.sin(Math.PI * a); return [x + bead, y + bead, z0 + (z1 - z0) * v]; });
  });
  m.use('shield').skin(rows, { closed: false, uv: (i, j) => [i * 0.9, j * 0.95] });
  for (const e of [0, Z - 1]) m.use('shield').tube(rows.map((r) => r[e]), 0.0026, { radial: 6 });
  m.tube(rows[0], 0.0026, { radial: 6 }); m.tube(rows[A - 1], 0.0026, { radial: 6 });
  for (const z of [z0 + 0.045, z0 + 0.19, z1 - 0.19, z1 - 0.045]) bolt(m, [0.226, -0.0095, z], [0.25, 1, 0], 0.0072);
  // Oxygen sensor.
  m.use('steel').in(along([0.302, -0.12, 0.2], [1, 0.25, 0]), () => m.lathe([[0.011, -0.004], [0.011, 0.01], [0.007, 0.012], [0.007, 0.034], [0.004, 0.036], [0, 0.036]], 12));
  line(m, [[0.335, -0.11, 0.2], [0.36, -0.1, 0.18], [0.36, -0.12, 0.08], [0.3, -0.06, -0.02]], 0.0032, 'rubber', 12);
}

/** Snail around the z axis at c: the channel grows for one turn and leaves downwards on the outside. @returns end of the channel */
function snail(m, c, surface, { r0, r1, ring, out, tint }) {
  const n = 30, way = [], size = [];
  for (let i = 0; i <= n; i++) { const t = i / n, a = Math.PI * (1.86 * (1 - t)), q = ring + (r0 + (r1 - r0) * t) * 0.55; way.push([c[0] + Math.cos(a) * q, c[1] + Math.sin(a) * q, c[2]]); size.push(r0 + (r1 - r0) * t); }
  const last = way[n], end = [last[0], last[1] - out, last[2]];
  for (const k of [0.5, 1]) { way.push(mix(last, end, k)); size.push(r1); }
  const at01 = (t) => { const x = t * (size.length - 1), i = Math.min(size.length - 2, Math.floor(x)); return size[i] + (size[i + 1] - size[i]) * (x - i); };
  m.use(surface).tube(way, at01, { radial: 16, side: [0, 0, 1], tint });
  return end;
}

/** Turbo with its manifold. @returns { inlet, outlet } in local space: the mouth of the compressor (to the front) and the end of its channel (down) */
function turbo(m) {
  const x = 0.318, y = -0.03, zt = 0.335, zc = 0.45, hot = (a, b) => (t) => heatTint(a + (b - a) * t);
  // Pipes from the ports into one flange under the turbine.
  const meet = [0.272, -0.142, zt];
  PORTS.forEach((z) => {
    m.use('hot').tube(bent([[0.176, -0.066, z], [0.226, -0.068, z], [0.25, -0.12, mix([z, 0, 0], [zt, 0, 0], 0.35)[0]], meet], 0.04, 0.2), 0.019, { radial: 12, tint: hot(0.1, 0.95) });
    m.use('steel').in(at(0.182, -0.066, z), () => m.box(0.01, 0.062, 0.078, 0.003));
    for (const s of [-1, 1]) bolt(m, [0.187, -0.066 + s * 0.022, z + s * 0.03], [1, 0, 0], 0.0062, 'zinc');
  });
  m.use('iron').in(at(x - 0.024, -0.13, zt), () => m.box(0.095, 0.022, 0.085, 0.006));
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) bolt(m, [x - 0.024 + a * 0.036, -0.118, zt + b * 0.032], [0, 1, 0], 0.007, 'zinc');
  // Turbine: cast, tinted by the heat; its outlet turns down in front of the firewall.
  snail(m, [x, y, zt], 'hot', { r0: 0.013, r1: 0.031, ring: 0.044, out: 0.062, tint: hot(0.25, 0.85) });
  m.use('hot').in(along([x, y, zt], [0, 0, -1]), () => { m.lathe([[0.052, -0.03], [0.062, -0.02], [0.062, 0.014], [0.05, 0.026], [0.042, 0.034], [0.042, 0.046]], 30, hot(0.55, 0.8)); m.use('steel').lathe([[0.042, 0.04], [0.054, 0.04], [0.056, 0.046], [0.054, 0.052], [0.04, 0.052]], 30); });
  m.use('hot').tube(bent([[x, y, zt - 0.046], [x, y, zt - 0.115], [x - 0.02, y - 0.12, zt - 0.14], [x - 0.05, -0.42, zt - 0.16]], 0.06, 0.16), 0.037, { radial: 18, tint: (t) => heatTint(0.95 - 0.9 * t) });
  // Bearing housing with oil and water lines.
  m.use('iron').in(along([x, y, zt + 0.028], [0, 0, 1]), () => m.lathe([[0.05, 0], [0.036, 0.006], [0.029, 0.02], [0.03, 0.045], [0.044, 0.054], [0.06, 0.058]], 26));
  braided(m, [[x, y + 0.03, zt + 0.052], [x - 0.008, y + 0.058, zt + 0.05], [x - 0.075, y + 0.045, zt + 0.01], [0.2, -0.04, zt - 0.05]], 0.0055, 14);
  line(m, [[x + 0.02, y - 0.03, zt + 0.05], [x + 0.03, y - 0.08, zt + 0.05], [x - 0.02, y - 0.16, zt + 0.06], [0.17, -0.22, zt + 0.06]], 0.008, 'rubber', 12);
  // Compressor: polished, back plate with bolts, wide bell.
  const outlet = snail(m, [x, y, zc], 'polished', { r0: 0.011, r1: 0.028, ring: 0.056, out: 0.05 });
  m.use('polished').in(along([x, y, zc], [0, 0, 1]), () => {
    m.lathe([[0.04, -0.03], [0.074, -0.03], [0.077, -0.026], [0.077, -0.02], [0.066, -0.016], [0.066, 0.006], [0.058, 0.018], [0.046, 0.026], [0.041, 0.034], [0.04, 0.05], [0.042, 0.052], [0.042, 0.06], [0.038, 0.062], [0.034, 0.055], [0.03, 0.03]], 36);
    for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283; bolt(m, [Math.cos(a) * 0.071, -0.02, Math.sin(a) * 0.071], [0, 1, 0], 0.0042); }
  });
  // Wastegate can on its bracket, rod to the lever at the turbine.
  const can = [x + 0.058, y + 0.075, zc - 0.03];
  m.use('zinc').in(at(can[0] - 0.012, can[1] - 0.012, can[2] + 0.004), () => m.box(0.03, 0.004, 0.05, 0.001));
  m.in(along(can, [0, -0.06, -1]), () => { m.use('accent').lathe([[0, -0.03], [0.018, -0.029], [0.023, -0.024], [0.023, -0.004]], 22); m.use('machined').lathe([[0.023, -0.004], [0.027, -0.004], [0.027, 0.002], [0.023, 0.003], [0.021, 0.016], [0.012, 0.022], [0.0035, 0.023], [0.0035, 0.1], [0, 0.1]], 22); });
  m.use('steel').in(at(can[0] - 0.006, can[1] - 0.02, zt - 0.004), () => m.box(0.022, 0.036, 0.006, 0.002));
  line(m, [add(can, [0, 0.004, 0.028]), add(can, [0.004, 0.006, 0.055]), [x + 0.075, y + 0.02, zc + 0.035], [x + 0.066, y - 0.02, zc + 0.012]], 0.0036, 'accent', 12);
  return { inlet: [x, y, zc + 0.062], outlet };
}

/** Big pipe with a silicone coupler at each end, polished. */
function airPipe(m, pts, r, bend = 0.085) {
  const way = bent(pts, bend, 0.13), e = way.length - 1;
  m.use('polished').tube(way, r, { radial: 24 });
  coupler(m, add(way[0], unit(sub(way[1], way[0])), 0.014), sub(way[1], way[0]), r, 0.062);
  coupler(m, add(way[e], unit(sub(way[e - 1], way[e])), 0.014), sub(way[e], way[e - 1]), r, 0.062);
  return way;
}

/** Blow-off valve standing on a pipe at p, along dir. */
function blowOff(m, p, dir) {
  m.in(along(p, dir), () => {
    m.use('polished').lathe([[0.016, 0.02], [0.016, 0.05], [0.026, 0.052], [0.027, 0.055], [0.027, 0.062], [0.024, 0.064]], 24);
    m.use('accent').lathe([[0.024, 0.064], [0.0265, 0.067], [0.0265, 0.09]], 24);
    m.use('machined').lathe([[0.0265, 0.09], [0.029, 0.091], [0.029, 0.096], [0.025, 0.102], [0.012, 0.104], [0.006, 0.105], [0.006, 0.114], [0, 0.114]], 24);
    m.use('polished').in(along([0, 0.058, 0.02], [0, 0.25, 1]), () => m.lathe([[0.015, 0], [0.017, 0.022], [0.021, 0.034], [0.019, 0.034], [0.014, 0.02], [0.013, 0.004]], 20));
    for (let k = 0; k < 6; k++) { const a = k / 6 * 6.283; screw(m, [Math.cos(a) * 0.0235, 0.096, Math.sin(a) * 0.0235], [0, 1, 0], 0.003, 'steel'); }
  });
  clamp(m, add(p, unit(dir), 0.052), dir, 0.0275, 2);
}

export const raijin = {
  accent: '#1450c8',

  /** @param {Mold} m @param {object} F bayFrame() @param {{ turbo: boolean, intake: 'stock'|'cold-air' }} parts */
  * build(m, F, { turbo: blown, intake }) {
    const z0 = F.fire + 0.03, x0 = -0.015, y0 = F.roof(0.1, z0 + LONG) - 0.01 - COVER + LONG * Math.sin(LEAN), E = at(x0, y0, z0, LEAN), out = new THREE.Vector3();
    const world = (p) => out.set(...p).applyMatrix4(E).toArray();
    let throttle, feed;
    m.in(E, () => core(m));
    yield;
    m.in(E, () => front(m));
    yield;
    m.in(E, () => { throttle = intakeSide(m); });
    yield;
    m.in(E, () => { if (blown) feed = turbo(m); else headers(m); });
    yield;
    throttle = world(throttle);

    // Air box or open filter in the left front corner; the pipe goes to the turbo beside it or across the front to the throttle.
    const corner = F.front - 0.115, tray = F.shelf(corner), bx = F.inner + 0.035, py = Math.min(tray + 0.2, F.roof(bx, corner + 0.03) - 0.075), cold = intake === 'cold-air';
    const mouth = cold ? [F.inner - 0.1, py, corner - 0.012] : [bx - 0.087, py, corner - 0.012];
    if (blown) {
      const from = world(feed.inlet);
      airPipe(m, [from, [from[0], mix(from, mouth, 0.7)[1], mouth[2]], mouth], PIPE, 0.08);
    } else {
      const zx = F.front - 0.2, yx = Math.min(throttle[1] + 0.012, F.roof(0, zx) - PIPE - 0.004);
      const way = airPipe(m, [throttle, [throttle[0], yx, zx], [0.12, yx, zx], [mouth[0] - 0.085, mouth[1], mouth[2]], mouth], PIPE, 0.075), mid = way[Math.floor(way.length * 0.55)];
      m.use('machined').in(at(mid[0], mid[1] + PIPE, mid[2]), () => m.lathe([[0.014, -0.004], [0.014, 0.006], [0.008, 0.007]], 14));
      plug(m, [mid[0], mid[1] + PIPE + 0.004, mid[2]], [0, 1, -0.6], 0.85);
    }
    if (cold) {
      coneFilter(m, add(mouth, [0.034, 0, 0]), [1, 0, 0.06], 0.068, 0.15);
      // Shield against the heat of the engine: two walls, their upper edge under a rubber trim.
      const wall = (a, b, hole) => {
        const d = unit([b[0] - a[0], 0, b[1] - a[1]]), l = Math.hypot(b[0] - a[0], b[1] - a[1]), y = tray - 0.01, h = (t) => F.roof(a[0] + d[0] * t, a[1] + d[2] * t) - 0.006 - y;
        // Plate lying in the wall: local x along it, local -z up.
        const place = new THREE.Matrix4().set(d[0], -d[2], 0, a[0], 0, 0, -1, y, d[2], d[0], 0, a[1], 0, 0, 0, 1);
        m.use('machined').in(place, () => m.plate([[0, 0], [l, 0], [l, -h(l)], [l / 2, -h(l / 2)], [0, -h(0)]], 0.003, { b: 0.0008, under: true, holes: hole ? [Array.from({ length: 24 }, (_, j) => { const t = j / 24 * 6.283; return [hole[0] + Math.cos(t) * hole[2], -(hole[1] - y) + Math.sin(t) * hole[2]]; })] : [] }));
        m.use('rubber').tube([0, 0.5, 1].map((t) => [a[0] + d[0] * l * t, y + h(l * t), a[1] + d[2] * l * t]), 0.0055, { radial: 8, caps: true });
        for (const t of [0.12, 0.88]) screw(m, [a[0] + d[0] * l * t - d[2] * 0.003, y + 0.03, a[1] + d[2] * l * t + d[0] * 0.003], [-d[2], 0, d[0]], 0.005, 'steel');
      };
      const xw = F.inner - 0.085, zw = corner - 0.1, xo = F.side(zw) - 0.055;
      wall([xw, zw], [xw, F.front - 0.012], [mouth[2] - zw, mouth[1], PIPE + 0.012]);
      wall([xo, zw], [xw, zw]);
    } else {
      m.in(at(bx, tray + 0.004, corner), () => airBox(m, 0.165, Math.min(0.255, F.roof(bx, corner + 0.1) - tray - 0.012), 0.19));
      m.use('plastic').in(along(add(mouth, [-0.008, 0, 0]), [1, 0, 0]), () => m.lathe([[PIPE - 0.002, -0.02], [PIPE + 0.0005, -0.02], [PIPE + 0.0005, 0.004], [PIPE + 0.014, 0.008], [PIPE + 0.014, 0.02]], 24));
    }
    yield;

    // Radiator, its hoses and cap.
    const zr = F.front - 0.012, top = F.top(0.3, F.front) - 0.066, cooler = radiator(m, 0.7, F.pan + 0.06, top, zr, 0.052);
    m.use('machined').in(at(cooler.cap[0], cooler.cap[1] - 0.002, cooler.cap[2]), () => m.lathe([[0.019, 0], [0.019, 0.008]], 20));
    m.in(at(cooler.cap[0], cooler.cap[1] + 0.005, cooler.cap[2]), () => { m.use('polished').lathe([[0.026, 0], [0.026, 0.006], [0.02, 0.009], [0, 0.0105]], 24); m.in(at(0, 0.0112, 0, 0, 0.7), () => m.sticker('hot', 0.034, 0.017)); });
    m.in(at(0, top + 0.0046, zr - 0.026), () => m.sticker('radiator', 0.16, 0.034));
    const neck = world([-0.12, -0.1, LONG + 0.05]), hoseTop = [cooler.right[0], cooler.right[1] - 0.02, cooler.right[2]];
    m.use('cast').in(along(add(neck, [0, 0, -0.05]), [0, 0.1, 1]), () => m.lathe([[0.036, 0], [0.036, 0.012], [0.024, 0.018], [0.0205, 0.03], [0.0205, 0.06]], 20));
    hose(m, [neck, add(neck, [-0.005, 0.006, 0.05]), add(hoseTop, [0.01, 0, -0.07]), hoseTop], 0.0225, { surface: 'accent', radial: 18 });
    const low = world([0.13, -0.26, LONG + 0.02]);
    hose(m, [low, add(low, [0.04, -0.02, 0.08]), add(cooler.low, [0.0, 0.02, -0.08]), cooler.low], 0.0225, { surface: 'accent', radial: 14 });
    yield;

    if (blown) {
      // To the intercooler in the nose on the left, back from it on the right, up to the throttle; blow-off valve on the way.
      const o = world(feed.outlet), side = 0.43, y1 = F.pan + 0.17, end = F.front + 0.02;
      airPipe(m, [add(o, [0, -0.002, 0]), [o[0] + 0.004, o[1] - 0.09, o[2] + 0.01], [side, y1, o[2] + 0.12], [side, y1, end]], 0.0285, 0.07);
      const zx = F.front - 0.185, up = [-side + 0.012, throttle[1], zx], way = airPipe(m, [throttle, [throttle[0], throttle[1], zx - 0.02], [up[0], throttle[1] - 0.16, zx + 0.025], [-side, y1, zx + 0.05], [-side, y1, end]], 0.033, 0.07);
      const p = way.reduce((a, b) => (Math.abs(b[1] - throttle[1] + 0.07) < Math.abs(a[1] - throttle[1] + 0.07) ? b : a));
      blowOff(m, p, [0.86, 0.5, -0.12]);
      line(m, [add(p, [0.1, 0.057, -0.014]), add(p, [0.12, 0.085, -0.06]), world([-0.27, 0.05, LONG - 0.03]), world([-0.35, 0.05, LONG - 0.1])], 0.0036, 'accent', 14);
    }
    yield;

    // Battery on its tray in the right front corner, booster at the firewall, tanks and boxes on the shelves.
    const zb = F.front - 0.125, bb = F.shelf(zb), xb = -(F.inner + 0.02);
    m.use('blackSteel').in(at(xb, bb + 0.004, zb), () => m.plate(pad(0.235, 0.175, 0.014), 0.012, { b: 0.003, under: true }));
    m.in(at(xb, bb + 0.016, zb), () => battery(m, 0.19, 0.168, 0.135));
    line(m, [[xb + 0.07, bb + 0.2, zb - 0.036], [xb + 0.08, bb + 0.215, zb - 0.1], [-F.inner - 0.05, F.shelf(zb - 0.2) + 0.05, zb - 0.2], [-F.inner + 0.004, F.shelf(F.tower[2] + 0.17) + 0.012, F.tower[2] + 0.18], [-F.inner + 0.02, F.shelf(F.tower[2] + 0.15) - 0.12, F.tower[2] + 0.17]], 0.0062, 'red', 30);
    line(m, [[xb - 0.07, bb + 0.195, zb - 0.036], [xb - 0.085, bb + 0.2, zb - 0.09], [xb - 0.09, bb + 0.16, zb - 0.12]], 0.006, 'gloss', 10);
    const yb = F.roof(0.41, F.fire + 0.16) - 0.112;
    booster(m, [0.405, yb, F.fire], 0.102);
    line(m, [[0.36, yb + 0.05, F.fire + 0.07], [0.33, yb + 0.07, F.fire + 0.1], [0.2, yb + 0.03, F.fire + 0.02], [-0.1, yb + 0.02, F.fire + 0.014], [-0.36, yb - 0.03, F.fire + 0.05]], 0.0075, 'rubber', 20);
    const shelfAt = (x, z, build) => m.in(at(x, F.shelf(z), z), build), xs = F.inner + 0.066, zq = F.tower[2] + 0.225;
    shelfAt(xs, zq, () => fuseBox(m, 0.105, Math.min(0.075, F.roof(xs, zq) - F.shelf(zq) - 0.012), 0.165));
    shelfAt(-xs, zq, () => bottle(m, 0.1, 0.055, 0.13, { capColor: 'blue' }));
    const zt = F.tower[2] - 0.195, high = Math.min(0.13, F.roof(xs, zt) - F.shelf(zt) - 0.05);
    shelfAt(-xs, zt, () => bottle(m, 0.105, high, 0.12, { capColor: 'plastic', fill: '#1f8a62' }));
    // Oil catch can, polished, with braided lines from the covers.
    shelfAt(xs, zt, () => {
      m.use('polished').lathe([[0.036, 0], [0.04, 0.004], [0.04, high - 0.004], [0.036, high], [0.016, high + 0.002], [0.016, high + 0.012], [0, high + 0.012]], 30);
      m.use('blue').lathe([[0.0405, high * 0.42], [0.0412, high * 0.44], [0.0412, high * 0.56], [0.0405, high * 0.58]], 30);
    });
    const can = [xs, F.shelf(zt) + high, zt], r1 = world([CAM, 0.088, 0.004]), r2 = world([-CAM, 0.088, 0.004]);
    braided(m, [r1, add(r1, [0.05, 0.004, -0.022]), [0.42, F.roof(0.42, F.fire + 0.03) - 0.008, F.fire + 0.012], add(can, [-0.035, 0.035, 0]), add(can, [-0.018, 0.0, 0.012])], 0.0078, 26);
    line(m, [r2, add(r2, [0.02, 0.004, -0.02]), add(r1, [-0.05, 0.004, -0.024]), add(r1, [-0.01, 0.0, -0.004])], 0.007, 'rubber', 14);
    yield;

    // On the firewall: heater hoses, loom, wiper motor, plate.
    const yw = F.top(0, F.fire) - 0.1;
    for (const x of [-0.07, -0.13]) hose(m, [[x - 0.05, yw - 0.02, F.fire], [x - 0.05, yw - 0.02, F.fire + 0.026], [x - 0.12, yw - 0.06, F.fire + 0.03], [x - 0.14, yw - 0.22, F.fire + 0.05]], 0.0095, { surface: 'rubber', radial: 10, n: 12 });
    loom(m, [[-0.55, yw - 0.05, F.fire + 0.012], [-0.3, yw + 0.012, F.fire + 0.012], [0.1, yw + 0.018, F.fire + 0.012], [0.27, yw + 0.0, F.fire + 0.012]], 0.0105, 26);
    const zl = F.tower[2] + 0.14, up = [-F.inner + 0.02, F.shelf(zl) - 0.12, zl];
    loom(m, [up, [-F.inner - 0.008, F.shelf(zl) + 0.012, zl + 0.03], [-F.inner - 0.014, F.shelf(zq) + 0.012, zq + 0.02], [-F.inner - 0.03, bb + 0.09, zb - 0.11]], 0.0085, 22);
    m.in(at(-0.55, yw - 0.1, F.fire + 0.001, Math.PI / 2), () => m.sticker('vin', 0.085, 0.034));
    m.use('steel').both(() => line(m, [[F.inner + 0.012, F.shelf(zt) + 0.03, zt - 0.06], [F.inner + 0.01, F.shelf(F.tower[2]) + 0.004, F.tower[2] - 0.1]], 0.0025, 'zinc', 6));
    const [tx, ty, tz] = F.tower;
    strutBrace(m, [tx, ty + 0.004, tz], [-tx, ty + 0.004, tz], { surface: 'polished', r: 0.0135, rise: 0.012 });
  },
};
