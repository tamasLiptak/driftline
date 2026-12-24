// Engine of the Kaido 86: a small straight four with two camshafts, standing lengthwise, close to the firewall and leaning a
// little to the left. Dark crackle covers, red leads in a comb, a ribbed cover over the cam belt. On the right four open
// trumpets, or a plenum for the cone filter and the turbo; on the left the exhaust. The rest of the bay stays empty enough
// to see its floor. Laid out from the bay (frame of js/car/engineBay.js), so it moves with the shape of the car.
import {
  add, airBox, airPipe, along, at, battery, belt, bent, blowOff, bolt, bolts, booster, braided, clamp, coneFilter, coupler, fuseBox,
  heatTint, hose, leanLine, loom, mix, pad, plug, pulley, radiator, rounded, screw, shieldWall, snail, soft, strutBrace, sub, unit,
} from './parts.js';
import * as THREE from 'three';

const LONG = 0.45;                      // m: length of the head
const PORTS = [0, 1, 2, 3].map((i) => 0.058 + i * 0.09);
const HALF = 0.15;                      // m: half the width of the head
const CAM = 0.088;                      // m: camshafts beside the middle
const COVER = 0.068;                    // m: height of the covers
const HIGH = 0.086;                     // m: top of the leads over the covers
const NOSE = 0.058;                     // m: thickness of the belt cover
const LEAN = 0.045, ROLL = 0.07;        // rad: lower in front, the head a little to the left
const PIPE = 0.03;                      // m: radius of the big air pipes
const HORN = unit([-1, 0.2, 0]);        // way out of the intake ports
const LEAD = 0.0042;                    // m: radius of an ignition lead

/** Screw cap with a ribbed rim, along dir. */
function knob(m, p, dir, r, surface = 'plastic', label = null) {
  const n = 36, ring = (y, k, rib) => Array.from({ length: n }, (_, j) => { const a = j / n * 6.2832, q = r * k * (j % 4 < 2 ? 1 : rib); return [Math.cos(a) * q, y * r, -Math.sin(a) * q]; });
  m.in(along(p, dir), () => {
    m.use(surface).skin([ring(0, 1.02, 0.93), ring(0.56, 1.02, 0.93), ring(0.66, 0.96, 0.97), ring(0.72, 0.86, 1)], { caps: [false, true] });
    if (label) m.in(at(0, r * 0.72 + 0.0006, 0), () => m.sticker(label, r * 1.15, r * 1.15));
  });
}

const circle = (x, y, r, n = 24) => Array.from({ length: n }, (_, j) => { const a = j / n * 6.2832; return [x + Math.cos(a) * r, y + Math.sin(a) * r]; });

/** Block, head, covers, valley. Local space: y = 0 where the covers sit on the head, z = 0 the rear of the head. */
function core(m) {
  // Block with its ribs, flange of the sump, the sump, the bell of the gearbox.
  m.use('castDark').in(at(0, -0.235, LONG / 2), () => m.box(0.25, 0.23, LONG - 0.012, 0.01));
  m.both(() => { for (let k = 0; k < 4; k++) m.in(at(0.126, -0.22, 0.06 + k * 0.11), () => m.box(0.014, 0.17, 0.011, 0.003)); m.in(at(0.127, -0.165, LONG / 2), () => m.box(0.012, 0.012, LONG - 0.03, 0.004)); });
  m.use('steel').in(at(0, -0.352, LONG / 2), () => m.box(0.284, 0.006, LONG - 0.004, 0.002));

  m.use('blackSteel').in(at(0, -0.375, LONG / 2 + 0.02), () => m.box(0.24, 0.045, LONG - 0.06, 0.012));
  m.use('cast').in(along([0, -0.2, 0.02], [0, 0, -1]), () => m.lathe([[0.17, 0], [0.184, 0.001], [0.186, 0.004], [0.186, 0.014], [0.176, 0.017], [0.165, 0.05], [0.14, 0.085], [0.12, 0.1]], 32));
  for (const a of [0.1, 0.5, 2.64, 3.04]) bolt(m, [Math.cos(a) * 0.178, -0.2 + Math.sin(a) * 0.178, 0.021], [0, 0, 1], 0.0055);
  // Head: bright casting, a step under the covers, core plugs between the ports.
  m.use('cast').in(at(0, -0.062, LONG / 2), () => m.box(HALF * 2, 0.118, LONG, 0.007));
  m.use('steel').in(at(0, -0.1215, LONG / 2), () => m.box(HALF * 2 - 0.006, 0.0025, LONG - 0.004, 0.001));
  for (const z of PORTS) m.in(along([HALF, -0.022, z + 0.045], [1, 0, 0]), () => m.use('zinc').lathe([[0.0125, 0], [0.0122, 0.0016], [0.0105, 0.0018], [0.009, 0.0006], [0, 0.0006]], 12));
  // Covers: crackle paint, two ground ribs each, domed nuts along the outer flange and the valley.
  const dark = 'wrinkleBlack';
  m.use(dark).plate(pad(HALF * 2 + 0.006, LONG + 0.002, 0.018, 0, LONG / 2), 0.009, { b: 0.0025 });
  m.both(() => {
    m.use(dark).pillow(pad(0.108, LONG - 0.012, 0.036, CAM, LONG / 2), [[0, 0.006], [0.001, 0.014], [0.0035, 0.034], [0.0075, 0.049], [0.014, 0.0595], [0.022, 0.0655], [0.031, 0.0678], [0.038, 0.068]]);
    for (const s of [-1, 1]) {
      m.use(dark).in(at(CAM + s * 0.0175, COVER - 0.0015, LONG / 2 - 0.008), () => m.box(0.0082, 0.008, LONG - 0.1, 0.002));
      m.use('machined').in(at(CAM + s * 0.0175, COVER + 0.0027, LONG / 2 - 0.008), () => m.box(0.006, 0.0018, LONG - 0.104, 0.0007));
    }
    for (const z of [0.03, 0.128, 0.226, 0.324, 0.42]) {
      m.use('polished').in(at(HALF - 0.0035, 0.0085, z), () => m.lathe([[0.0082, 0], [0.0078, 0.0016], [0.0058, 0.0018], [0.0055, 0.0065], [0.0035, 0.0098], [0, 0.0108]], 8));
    }
  });
  // Valley between them: a ground panel on small screws, one red cap over each plug.
  m.use('cast').in(at(0, 0.0085, LONG / 2), () => m.plate(pad(0.062, LONG - 0.03, 0.012), 0.0035, { b: 0.001, holes: PORTS.map((z) => circle(0, z - LONG / 2 + 0.01, 0.0195, 18)) }));
  for (const z of [0.024, PORTS[1] + 0.055, LONG - 0.024]) m.both(() => screw(m, [0.021, 0.012, z], [0, 1, 0], 0.0038, 'steel'));
  for (const z of PORTS) {
    m.use('rubber').in(at(0, 0.009, z + 0.01), () => m.lathe([[0.0195, 0], [0.0175, 0.006], [0.0125, 0.008]], 18));
    m.use('red').in(at(0, 0.01, z + 0.01), () => m.lathe([[0.0125, 0], [0.0125, 0.038], [0.0155, 0.04], [0.0162, 0.051], [0.0135, 0.057], [0, 0.059]], 16));
    m.in(at(0.008, 0.062, z + 0.01), () => m.box(0.026, 0.0125, 0.0125, 0.0035));
  }
  // Oil cap on the front of the right cover, breathers behind.
  m.use(dark).in(at(-CAM, COVER - 0.008, LONG - 0.062), () => m.lathe([[0.034, 0], [0.032, 0.0085], [0.029, 0.01], [0, 0.01]], 24));
  knob(m, [-CAM, COVER + 0.0005, LONG - 0.062], [0, 1, 0], 0.0225, 'gloss', 'cap');
  m.both(() => m.use('machined').in(along([CAM, 0.045, 0.012], [0, 0.35, -1]), () => m.lathe([[0.011, 0], [0.011, 0.016], [0.0085, 0.018], [0.0085, 0.028], [0, 0.028]], 14)));
  // Lifting eye at the rear, dipstick with its yellow loop at the front on the right.
  m.use('zinc').in(at(0.03, -0.02, -0.004, -Math.PI / 2), () => m.plate(rounded([[-0.016, -0.05], [0.016, -0.05], [0.016, 0.03], [-0.016, 0.03]], 0.012), 0.005, { holes: [circle(0, -0.032, 0.008, 12)] }));
  leanLine(m, [[-0.132, -0.2, LONG - 0.03], [-0.166, -0.13, LONG - 0.026], [-0.166, -0.02, LONG - 0.016], [-0.164, 0.03, LONG - 0.012]], 0.0042, 'zinc', 12);
  m.use('yellow').tube(Array.from({ length: 15 }, (_, j) => { const a = j / 14 * 6.2832 - Math.PI / 2; return [-0.164 + Math.cos(a) * 0.0115, 0.045 + Math.sin(a) * 0.0145, LONG - 0.012]; }), 0.0026, { radial: 7 });
}

/** Distributor standing beside the head at the front on the left, four leads that cross the cover one behind the other and run to it side by side. */
function ignition(m) {
  const p = [HALF + 0.037, -0.104, LONG - 0.042], dir = unit([0.2, 1, 0.04]), M = along(p, dir, [0, 0, 1]), place = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(M).toArray();
  m.use('cast').in(along([HALF - 0.004, -0.09, LONG - 0.042], [1, 0, 0]), () => m.lathe([[0.027, 0], [0.027, 0.01], [0.02, 0.013], [0.02, 0.042]], 18));
  m.in(M, () => {
    m.use('cast').lathe([[0, -0.012], [0.017, -0.011], [0.02, -0.006], [0.02, 0.028], [0.031, 0.033], [0.034, 0.036], [0.034, 0.047], [0.031, 0.048]], 24);
    m.use('gloss').lathe([[0.0335, 0.047], [0.0335, 0.05], [0.0305, 0.051], [0.0295, 0.066], [0.0255, 0.071], [0, 0.072]], 24);
    for (const [a, b] of [[0, 0], [-1, -1], [1, -1], [1, 1], [-1, 1]]) m.in(at(a * 0.0155, 0.068, b * 0.0155), () => m.lathe([[0.0072, 0], [0.0066, 0.015], [0, 0.015]], 10));
    m.use('steel'); for (const s of [-1, 1]) m.in(at(0, 0.048, s * 0.034), () => m.box(0.012, 0.024, 0.0022, 0.0008));
  });
  plug(m, place(-0.004, 0.04, -0.032), [1, -0.5, -0.1], 0.7);
  const boot = (q, d) => m.use('red').in(along(q, d), () => m.lathe([[0.0086, -0.007], [0.0084, 0.006], [0.0058, 0.011], [LEAD, 0.017]], 10));
  const lanes = [];
  PORTS.forEach((z0, i) => {
    // The lead from the rear runs furthest out, so none crosses another.
    const z = z0 + 0.01, lane = 3 - i, x = HALF + 0.007 + lane * 0.0102, y = 0.051 - lane * 0.004, [a, b] = [[1, 1], [-1, 1], [-1, -1], [1, -1]][lane], tower = place(a * 0.0155, 0.081, b * 0.0155);
    lanes[lane] = [x, y];
    const way = [[0.018, 0.064, z], [0.04, HIGH - 0.0095, z + 0.001], [CAM, HIGH - 0.006, z + 0.003], [HALF - 0.01, 0.067, z + 0.007], [x - 0.001, y + 0.004, z + 0.026]];
    if (i < 3) way.push([x, y, z + 0.055], [x, y, LONG - 0.115]);
    way.push([mix([x, 0, 0], tower, 0.45)[0], y + 0.001, tower[2] - 0.034], add(add(tower, dir, 0.04), [0, 0, -0.009]), add(tower, dir, 0.017));
    leanLine(m, way, LEAD, 'red', i < 3 ? 30 : 20, 6);
    boot(tower, dir);
    // Saddle on the cover.
    m.use('gloss').in(at(CAM, HIGH - 0.0105, z + 0.003), () => m.box(0.011, 0.012, 0.0125, 0.002));
  });
  for (const [z, n] of [[PORTS[2] - 0.012, 2], [PORTS[3] - 0.006, 3]]) {
    const far = lanes[3], near = lanes[4 - n], mid = mix([...far, z], [...near, z], 0.5), wide = Math.hypot(far[0] - near[0], far[1] - near[1]) + 0.017;
    m.use('gloss').in(at(mid[0], mid[1], z, 0, 0, Math.atan2(far[1] - near[1], far[0] - near[0])), () => m.box(wide, 0.0135, 0.009, 0.0025));
  }
  return { coil: place(0, 0.082, 0), dir, boot };
}

/** Front of the engine: ribbed cover over the cam belt, lower cover, pulleys, alternator, water outlet. */
function front(m) {
  const z = LONG, up = 0.07, low = -0.155, face = z + NOSE;
  m.in(at(0, 0, z + 0.0005, Math.PI / 2), () => {
    m.use('castDark').plate(rounded([[-0.152, -0.05], [0.152, -0.05], [0.152, 0.07], [0.115, 0.34], [-0.115, 0.34], [-0.152, 0.07]], 0.03, 5), 0.01, { b: 0.002 });
    m.use('plastic').pillow(rounded([[-0.15, -up], [0.15, -up], [0.154, 0.02], [0.118, -low], [-0.118, -low], [-0.154, 0.02]], 0.04, 7), [[-0.004, 0.01], [-0.004, 0.016], [0, 0.0165], [0, NOSE - 0.014], [0.002, NOSE - 0.007], [0.007, NOSE - 0.002], [0.014, NOSE]]);
    m.use('plastic').plate(rounded([[-0.108, 0.16], [0.108, 0.16], [0.095, 0.33], [-0.095, 0.33]], 0.03, 5), 0.034, { b: 0.005 });
  });
  // Ribs across, a blank panel where others print a name.
  for (let k = 0; k < 11; k++) {
    const y = 0.05 - k * 0.0172, half = y > -0.02 ? 0.132 : 0.132 - (-0.02 - y) * 0.27, cutAt = y < -0.035 && y > -0.095;
    m.use('plastic');
    if (cutAt) { m.in(at((0.026 + half) / 2, y, face + 0.0015), () => m.box(half - 0.026, 0.0075, 0.009, 0.0024)); m.in(at(-half + 0.012, y, face + 0.0015), () => m.box(0.024, 0.0075, 0.009, 0.0024)); }
    else m.in(at(0, y, face + 0.0015), () => m.box(half * 2, 0.0075, 0.009, 0.0024));
  }
  m.use('machined').in(at(-0.036, -0.0653, face + 0.0005), () => m.box(0.104, 0.046, 0.006, 0.0025));
  m.use('wrinkleBlack').in(at(-0.036, -0.0653, face + 0.0016), () => m.box(0.0975, 0.0395, 0.006, 0.001));
  bolts(m, [[0.131, 0.056, z + 0.05], [-0.131, 0.056, z + 0.05], [0.114, -0.136, z + 0.05], [-0.114, -0.136, z + 0.05]], [0, 0, 1], 0.0056);
  // Accessories on one belt.
  const zb = face + 0.02, wheels = [[0.182, -0.205, 0.031], [0.0, -0.175, 0.046], [0, -0.325, 0.062]];
  pulley(m, [wheels[0][0], wheels[0][1], zb], [0, 0, 1], wheels[0][2], 0.02, 'steel');
  m.use('blackSteel').in(along([0, wheels[2][1], zb], [0, 0, 1]), () => m.lathe([[0.064, -0.01], [0.064, 0.01], [0.054, 0.01], [0.05, 0.003], [0.024, 0.003], [0.022, 0.012], [0, 0.012]], 22));
  bolt(m, [0, wheels[2][1], zb + 0.012], [0, 0, 1], 0.0105);
  m.use('machined').in(along([0, wheels[1][1], zb], [0, 0, 1]), () => m.lathe([[0.046, -0.01], [0.046, 0.01], [0.04, 0.01], [0.036, 0.002], [0.018, 0.002], [0.016, 0.01], [0, 0.01]], 22));
  belt(m, wheels, zb, 0.016);
  m.use('cast').in(along([0.182, -0.205, zb - 0.118], [0, 0, 1]), () => m.lathe([[0.03, 0], [0.05, 0.007], [0.055, 0.018], [0.055, 0.042], [0.059, 0.044], [0.059, 0.052], [0.055, 0.054], [0.055, 0.084], [0.045, 0.097], [0.018, 0.1], [0.018, 0.108]], 26));
  for (let k = 0; k < 10; k++) { const a = k / 10 * 6.283; m.use('shade').in(at(0.182 + Math.cos(a) * 0.048, -0.205 + Math.sin(a) * 0.048, zb - 0.029, Math.PI / 2, 0, a), () => m.plate([[-0.0065, -0.003], [0.0065, -0.003], [0.0065, 0.003], [-0.0065, 0.003]], 0.005, { b: 0.001 })); }
  m.use('steel').tube(bent([[0.176, -0.148, zb - 0.045], [0.165, -0.125, zb - 0.05], [0.12, -0.12, zb - 0.055]], 0.02), 0.005, { radial: 8, flat: [2.4, 0.7] });
  bolt(m, [0.175, -0.147, zb - 0.04], [0, 0, 1], 0.0065);
  m.use('cast').in(along([0, -0.175, z + 0.03], [0, 0, 1]), () => m.lathe([[0.05, 0], [0.05, 0.02], [0.022, 0.028], [0.022, 0.044]], 22));
  // Water outlet on the right corner of the head, sensor on top.
  m.use('cast').in(along([-HALF - 0.022, -0.085, z - 0.055], [0, 0, 1]), () => m.lathe([[0, 0], [0.026, 0.002], [0.03, 0.01], [0.03, 0.03], [0.034, 0.031], [0.034, 0.039], [0.025, 0.044], [0.0185, 0.056], [0.0185, 0.09]], 22));
  m.in(at(-HALF - 0.006, -0.085, z - 0.035), () => m.box(0.03, 0.04, 0.036, 0.006));
  plug(m, [-HALF - 0.022, -0.056, z - 0.038], [-0.2, 1, 0], 0.75);
  return [-HALF - 0.022, -0.085, z + 0.026];
}

/** Four throttle bodies with open trumpets, fuel rail, linkage. */
function trumpets(m) {
  const base = (z) => [-HALF, -0.048, z], out = (z, s, up = 0) => add(add(base(z), HORN, s), [0.196, 0.981, 0], up);
  m.use('machined').in(at(-HALF - 0.004, -0.05, LONG / 2 - 0.03), () => m.box(0.01, 0.074, LONG - 0.075, 0.002));
  for (const z of PORTS) {
    m.in(along(base(z), HORN), () => {
      m.use('cast').lathe([[0.0265, 0.006], [0.0255, 0.03], [0.0255, 0.044]], 22);
      m.use('machined').lathe([[0.0255, 0.042], [0.0355, 0.042], [0.0355, 0.0535], [0.028, 0.0535]], 22);
      m.use('cast').lathe([[0.0285, 0.0535], [0.0285, 0.088]], 22);
      m.use('machined').lathe([[0.0285, 0.086], [0.0335, 0.086], [0.0335, 0.093], [0.0255, 0.093]], 24);
      // Trumpet: outside, rolled lip, inside down to the throttle plate on its brass shaft.
      m.use('polished').lathe([[0.0262, 0.092], [0.0264, 0.11], [0.0292, 0.132], [0.0342, 0.1455], [0.0398, 0.1525], [0.0412, 0.1558], [0.0385, 0.158]], 26);
      m.use('machined', '#8f9296').lathe([[0.0385, 0.158], [0.0335, 0.1525], [0.0275, 0.138], [0.0245, 0.118]], 26);
      m.use('iron').lathe([[0.0245, 0.118], [0.0238, 0.066]], 18);
      m.use('brass').lathe([[0.0238, 0.068], [0, 0.068]], 16);
      m.use('steel').in(at(0, 0.069, 0), () => m.box(0.047, 0.005, 0.006, 0.0015));
    });
    for (const s of [-1, 1]) for (const e of [-1, 1]) bolt(m, add(out(z, 0.0535, e * 0.0225), [0, 0, s * 0.0225]), HORN, 0.0038, 'zinc');
    // Injector between port and rail with its plug.
    const lo = out(z, 0.026, 0.024), hi = out(z, 0.03, 0.062), way = sub(hi, lo);
    m.in(along(lo, way), () => { m.use('machined').lathe([[0.0115, -0.006], [0.0115, 0.005], [0.0078, 0.006]], 12); m.use('accent').lathe([[0.0072, 0.005], [0.0072, 0.026], [0.0055, 0.027], [0.0055, 0.036]], 12); });
    plug(m, add(lo, unit(way), 0.017), [-0.2, 0.25, 1], 0.55);
    // Lever on the shaft of the throttle.
    m.use('zinc').in(along(out(z, 0.0705, 0.0), [0, 0, 1]), () => m.lathe([[0.0045, 0.028], [0.0045, 0.038], [0, 0.038]], 10));
    m.in(at(...add(out(z, 0.0705, 0.012), [0, 0, 0.0355]), 0, 0, 0.2), () => m.box(0.009, 0.032, 0.0025, 0.001));
  }
  // Rod that moves the four levers, ball joints, a wheel for the cable, the spring that shuts it.
  const rod = (z) => out(z, 0.0705, 0.0275);
  m.use('steel').tube([rod(PORTS[0] + 0.02), rod(PORTS[3] + 0.052)], 0.0028, { radial: 8, caps: true });
  for (const z of PORTS) m.use('brass').in(at(...rod(z + 0.0355)), () => m.box(0.009, 0.009, 0.01, 0.002));
  const wheel = out((PORTS[1] + PORTS[2]) / 2, 0.0705, 0.02);
  m.use('zinc').in(along(wheel, [0, 0, 1]), () => m.lathe([[0, -0.0045], [0.0195, -0.0045], [0.0195, -0.003], [0.0165, -0.0015], [0.0165, 0.0015], [0.0195, 0.003], [0.0195, 0.0045], [0.005, 0.005], [0.005, 0.009], [0, 0.009]], 22));
  const s0 = rod(PORTS[2] + 0.044), s1 = rod(PORTS[3] + 0.028);
  m.use('steel').tube(Array.from({ length: 57 }, (_, j) => { const t = j / 56, a = t * 8 * 6.2832; return add(mix(s0, s1, t), [Math.cos(a) * 0.0056, Math.sin(a) * 0.0056 + 0.012, 0]); }), 0.0012, { radial: 4 });
  // Rail over the injectors with its brackets, regulator in front, feed from the firewall.
  const rail = (z) => out(z, 0.031, 0.068), r0 = rail(0.02), r1 = rail(LONG - 0.066);
  m.use('machined').tube([r0, r1], 0.0098, { radial: 14, caps: true });
  for (const z of [PORTS[0] + 0.045, PORTS[2] + 0.045]) { m.use('machined').in(at(...rail(z), 0, 0, 0.2), () => m.box(0.03, 0.005, 0.014, 0.0015)); bolt(m, add(rail(z), [0.012, 0.005, 0]), [0, 1, 0], 0.0045); }
  m.in(along(r1, [0, 0, 1]), () => m.use('machined').lathe([[0.0115, 0], [0.0115, 0.008], [0.0175, 0.01], [0.0185, 0.014], [0.0185, 0.02], [0.011, 0.027], [0.0045, 0.028], [0.0045, 0.037], [0, 0.037]], 20));
  braided(m, [r0, add(r0, [0, -0.002, -0.03]), add(r0, [-0.03, -0.05, -0.066]), add(r0, [-0.045, -0.17, -0.07])], 0.006, 12);
  loom(m, [[-HALF - 0.008, 0.004, 0.0], [-HALF - 0.012, 0.006, 0.06], [-HALF - 0.012, 0.006, 0.2], [-HALF - 0.012, 0.004, PORTS[3] + 0.02]], 0.0046, 16);
  return { cable: add(wheel, [0, 0.018, 0]) };
}

/** Four runners into a cast plenum, throttle at its front end. @returns { mouth, cable } in local space, the mouth open to the front */
function plenum(m) {
  const px = -0.292, py = 0.002, z0 = 0.024, L = LONG - 0.082, half = [0.056, 0.045], zt = z0 + L;
  m.use('machined').in(at(-HALF - 0.004, -0.05, LONG / 2 - 0.03), () => m.box(0.01, 0.074, LONG - 0.075, 0.002));
  const rows = [[0.043, 0], [0.02, 0.003], [0.008, 0.01], [0.002, 0.02], [0, 0.032]];
  for (const z of [0.075, 0.155, 0.235, 0.315]) rows.push([0, z - 0.004], [-0.0032, z - 0.0025], [-0.0032, z + 0.0025], [0, z + 0.004]);
  rows.push([0, L - 0.03], [0.003, L - 0.016], [0.01, L - 0.006], [0.018, L]);
  m.use('cast').in(at(px, py, z0, Math.PI / 2), () => m.pillow(pad(half[0] * 2, half[1] * 2, 0.03), rows));
  for (const z of PORTS) {
    m.use('cast').tube(bent([[-HALF, -0.05, z], [-HALF - 0.05, -0.044, z], [px + 0.02, -0.012, z + 0.004]], 0.06, 0.14), (t) => 0.0235 + 0.009 * Math.max(0, t - 0.62) / 0.38, { radial: 16, flat: [1.2, 1], side: [0, 1, 0] });
    for (const s of [-1, 1]) bolt(m, [-HALF - 0.009, -0.024, z + s * 0.032], [-1, 0, 0], 0.0055, 'zinc');
    const lo = [-HALF - 0.026, -0.022, z], hi = [-HALF - 0.04, 0.018, z];
    m.in(along(lo, sub(hi, lo)), () => { m.use('machined').lathe([[0.0115, -0.004], [0.0115, 0.005], [0.0078, 0.006]], 12); m.use('accent').lathe([[0.0072, 0.005], [0.0072, 0.028], [0.0055, 0.029], [0.0055, 0.038]], 12); });
    plug(m, mix(lo, hi, 0.45), [0.3, 0.3, 1], 0.55);
  }
  const rx = -HALF - 0.041, ry = 0.023;
  m.use('machined').tube([[rx, ry, 0.022], [rx, ry, LONG - 0.08]], 0.0098, { radial: 14, caps: true });
  for (const z of [PORTS[0] + 0.045, PORTS[2] + 0.045]) { m.use('machined').in(at(rx + 0.012, ry - 0.006, z), () => m.box(0.028, 0.005, 0.014, 0.0015)); bolt(m, [rx + 0.02, ry - 0.003, z], [0, 1, 0], 0.0045); }
  m.in(along([rx, ry, LONG - 0.08], [0, 0, 1]), () => m.use('machined').lathe([[0.0115, 0], [0.0115, 0.008], [0.0165, 0.01], [0.0175, 0.014], [0.0175, 0.02], [0.011, 0.026], [0.0045, 0.027], [0.0045, 0.036], [0, 0.036]], 20));
  braided(m, [[rx, ry, 0.022], [rx, ry, -0.006], [rx - 0.03, ry - 0.04, -0.045], [rx - 0.05, ry - 0.16, -0.05]], 0.006, 12);
  // Lid of the plenum on screws, vacuum lines, idle valve.
  m.use('machined').in(at(px, py + half[1] - 0.0015, z0 + 0.195), () => m.plate(pad(0.062, 0.07, 0.01), 0.006, { b: 0.0015 }));
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) screw(m, [px + a * 0.024, py + half[1] + 0.0045, z0 + 0.195 + b * 0.028], [0, 1, 0], 0.0036);
  for (const z of [0.05, 0.3]) leanLine(m, [[px + 0.02, py + half[1] - 0.004, z0 + z], [px + 0.03, py + half[1] + 0.014, z0 + z], [rx + 0.012, 0.05, z0 + z + 0.02], [-HALF - 0.012, 0.02, z0 + z + 0.03]], 0.0034, 'rubber', 12);
  m.use('blackSteel').in(along([px - 0.006, py + half[1] + 0.011, z0 + 0.09], [0, 0, 1]), () => m.lathe([[0, 0], [0.0135, 0.001], [0.0145, 0.006], [0.0145, 0.036], [0.0105, 0.04], [0.0105, 0.05], [0, 0.051]], 18));
  // Throttle: flange, housing, open mouth, cable wheel, sensor, return spring.
  m.in(along([px, py, zt], [0, 0, 1]), () => {
    m.use('machined').lathe([[0.03, -0.001], [0.047, -0.001], [0.047, 0.009], [0.036, 0.01]], 26);
    m.use('cast').lathe([[0.037, 0.009], [0.037, 0.042], [0.0335, 0.044], [0.0335, 0.064]], 26);
  });
  for (let k = 0; k < 4; k++) { const a = (k + 0.5) / 4 * 6.283; bolt(m, [px + Math.cos(a) * 0.0415, py + Math.sin(a) * 0.0415, zt + 0.009], [0, 0, 1], 0.0045, 'zinc'); }
  m.use('zinc').in(along([px + 0.034, py + 0.004, zt + 0.026], [1, 0, 0]), () => m.lathe([[0.006, 0], [0.006, 0.01], [0.021, 0.01], [0.0205, 0.013], [0.0178, 0.0145], [0.0205, 0.016], [0.021, 0.019], [0.006, 0.02], [0, 0.02]], 22));
  m.use('brass').in(along([px + 0.054, py + 0.004, zt + 0.026], [1, 0, 0]), () => m.lathe([[0.009, 0], [0.009, 0.008], [0.004, 0.009], [0, 0.009]], 14));
  m.use('plastic').in(at(px - 0.044, py, zt + 0.026), () => m.box(0.022, 0.03, 0.026, 0.004)); plug(m, [px - 0.05, py + 0.012, zt + 0.026], [-0.4, 1, 0], 0.7);
  return { mouth: [px, py, zt + 0.062], cable: [px + 0.049, py + 0.023, zt + 0.026] };
}

/** Flange and studs of the exhaust ports. */
function flanges(m) {
  for (const z of PORTS) {
    m.use('steel').in(at(HALF + 0.004, -0.064, z), () => m.box(0.01, 0.056, 0.074, 0.003));
    bolt(m, [HALF + 0.009, -0.044, z + 0.028], [1, 0, 0], 0.0055, 'zinc'); bolt(m, [HALF + 0.009, -0.048, z - 0.03], [1, 0, 0], 0.0055, 'zinc');
  }
}

/** Four pipes into one, coloured by the heat, behind a sheet that keeps it from the wing. */
function headers(m) {
  flanges(m);
  const zc = 0.17, meet = [0.226, -0.27, zc];
  PORTS.forEach((z, i) => {
    const s = i < 2 ? -1 : 1, e = i % 3 ? 1 : -1, end = add(meet, [e * 0.0175, 0, s * 0.0175]), far = Math.abs(z - zc) * 0.12;
    m.use('hot').tube(bent([[HALF + 0.006, -0.064, z], [0.216 + far, -0.058, z], [0.232 + far, -0.155, z + (zc - z) * 0.35], add(end, [0, 0.055, 0]), end], 0.042, 0.2), 0.0172, { radial: 12, tint: (t) => heatTint(0.08 + 0.78 * t) });
  });
  m.use('hot').tube([meet, add(meet, [0, -0.02, 0]), add(meet, [-0.004, -0.075, -0.006]), add(meet, [-0.012, -0.13, -0.03])], (t) => 0.039 - 0.013 * Math.min(1, t * 1.8), { radial: 20, tint: (t) => heatTint(0.9 - 0.8 * t) });
  // Shield: a pressed sheet with rolled edges, on three brackets.
  const A = 9, Z = 22, z0 = 0.018, z1 = 0.322, rows = Array.from({ length: A }, (_, i) => {
    const a = i / (A - 1), t = Math.min(1, a / 0.4) * Math.PI / 2, x = 0.262 + 0.034 * Math.sin(t), y = a < 0.4 ? -0.135 + 0.03 * Math.cos(t) : -0.135 - 0.19 * (a - 0.4) / 0.6;
    return Array.from({ length: Z }, (_, j) => { const v = j / (Z - 1), bead = Math.max(0, Math.cos((v * 4 - 0.5) * 6.2832)) ** 6 * 0.003 * Math.sin(Math.PI * a); return [x + bead, y, z0 + (z1 - z0) * v]; });
  });
  m.use('shield').skin(rows, { closed: false, uv: (i, j) => [i * 1.1, j * 1.05] });
  m.skin(rows.map((r) => r.map((p) => add(p, [-0.0012, -0.0006, 0]))), { closed: false, turn: true, uv: (i, j) => [i * 1.1, j * 1.05] });
  for (const edge of [rows[0], rows[A - 1], rows.map((r) => r[0]), rows.map((r) => r[Z - 1])]) m.tube(edge, 0.0024, { radial: 6 });
  for (const z of [0.05, 0.17, 0.29]) { m.use('steel').in(at(0.281, -0.1095, z, 0, 0, -0.5), () => m.box(0.036, 0.003, 0.018, 0.001)); bolt(m, [0.285, -0.109, z], [0.45, 1, 0], 0.0058); }
}

/** Small turbo on a short manifold. @returns { inlet, outlet } in local space: mouth of the compressor (to the front), end of its channel (down) */
function turbo(m) {
  flanges(m);
  const x = 0.272, y = -0.052, zt = 0.158, zc = 0.246, hot = (a, b) => (t) => heatTint(a + (b - a) * t), meet = [x - 0.02, -0.142, zt];
  for (const z of PORTS) m.use('hot').tube(bent([[HALF + 0.006, -0.064, z], [0.196, -0.068, z], [0.222, -0.118, z + (zt - z) * 0.4], meet], 0.034, 0.28), 0.0165, { radial: 10, tint: hot(0.1, 0.95) });
  m.use('iron').in(at(x - 0.018, -0.128, zt), () => m.box(0.076, 0.018, 0.068, 0.005));
  for (const [a, b] of [[1, -1], [1, 1]]) bolt(m, [x - 0.018 + a * 0.029, -0.119, zt + b * 0.025], [0, 1, 0], 0.0055, 'zinc');
  // Turbine, tinted by the heat; its outlet turns down in front of the firewall.
  snail(m, [x, y, zt], 'hot', { r0: 0.011, r1: 0.025, ring: 0.035, out: 0.046, tint: hot(0.25, 0.85) });
  m.in(along([x, y, zt], [0, 0, -1]), () => {
    m.use('hot').lathe([[0.042, -0.024], [0.05, -0.016], [0.05, 0.011], [0.04, 0.021], [0.034, 0.027], [0.034, 0.036]], 28, hot(0.55, 0.8));
    m.use('steel').lathe([[0.034, 0.032], [0.044, 0.032], [0.0455, 0.037], [0.044, 0.042], [0.032, 0.042]], 28);
  });
  m.use('hot').tube(bent([[x, y, zt - 0.036], [x, y, zt - 0.094], [x - 0.012, y - 0.11, zt - 0.112], [x - 0.045, -0.37, zt - 0.12]], 0.05, 0.22), 0.0305, { radial: 16, tint: (t) => heatTint(0.95 - 0.9 * t) });
  // Bearing housing with oil and water.
  m.use('iron').in(along([x, y, zt + 0.022], [0, 0, 1]), () => m.lathe([[0.04, 0], [0.029, 0.005], [0.024, 0.016], [0.025, 0.036], [0.036, 0.043], [0.049, 0.046]], 24));
  braided(m, [[x, y + 0.024, zt + 0.041], [x - 0.004, y + 0.05, zt + 0.038], [x - 0.07, y + 0.04, zt + 0.02], [HALF + 0.004, -0.03, zt + 0.018]], 0.0048, 14);
  leanLine(m, [[x, y - 0.024, zt + 0.041], [x, y - 0.06, zt + 0.045], [x - 0.05, y - 0.13, zt + 0.07], [0.13, -0.24, zt + 0.08]], 0.0072, 'rubber', 12);
  // Compressor: polished, wide mouth, on the back plate the two bolts that its channel leaves in sight.
  const outlet = snail(m, [x, y, zc], 'polished', { r0: 0.009, r1: 0.0225, ring: 0.045, out: 0.036 });
  m.in(along([x, y, zc], [0, 0, 1]), () => {
    m.use('polished').lathe([[0.032, -0.024], [0.06, -0.024], [0.062, -0.021], [0.062, -0.016], [0.053, -0.013], [0.053, 0.005], [0.046, 0.014], [0.037, 0.021], [0.033, 0.027], [0.032, 0.046]], 32); // its mouth ends inside the coupler
    for (const k of [3, 4]) { const a = k / 6 * 6.283; bolt(m, [Math.cos(a) * 0.057, -0.016, Math.sin(a) * 0.057], [0, 1, 0], 0.0034); }
  });
  // Wastegate can on its bracket, rod to the lever at the turbine.
  const can = [x + 0.046, y + 0.062, zc - 0.026];
  m.use('zinc').in(at(can[0] - 0.01, can[1] - 0.01, can[2] + 0.004), () => m.box(0.026, 0.0035, 0.042, 0.001));
  m.in(along(can, [0, -0.06, -1]), () => { m.use('accent').lathe([[0, -0.025], [0.015, -0.024], [0.019, -0.02], [0.019, -0.003]], 22); m.use('machined').lathe([[0.019, -0.003], [0.0225, -0.003], [0.0225, 0.002], [0.019, 0.003], [0.0175, 0.013], [0.01, 0.018], [0.003, 0.019], [0.003, 0.082], [0, 0.082]], 22); });
  m.use('steel').in(at(can[0] - 0.006, can[1] - 0.018, zt - 0.006), () => m.box(0.018, 0.032, 0.005, 0.0015));
  leanLine(m, [add(can, [0, 0.003, 0.023]), add(can, [0.004, 0.005, 0.045]), [x + 0.062, y + 0.016, zc + 0.03], [x + 0.053, y - 0.016, zc + 0.01]], 0.0034, 'rubber', 12);
  return { inlet: [x, y, zc + 0.05], outlet };
}

/** Moulded tank of yellowed milky plastic with a seam, level marks and a cap; w x h x d on the local origin, its fluid shining through. */
function tank(m, w, h, d, { fluid, lid = 'plastic', level = 0.55, neck = 0 }) {
  const shape = pad(w, d, 0.024), y = h * level;
  m.use('tank', fluid).pillow(shape, [[0.014, 0], [0.003, 0.005], [0, 0.016], [0, y]]);
  m.use('tank', '#e2dcc2').pillow(shape, [[0, y], [0, h * 0.66], [-0.0022, h * 0.66 + 0.001], [-0.0022, h * 0.66 + 0.005], [0, h * 0.66 + 0.006], [0.001, h - 0.026], [0.005, h - 0.011], [0.014, h - 0.002], [0.024, h]]);
  m.use('tank', '#e2dcc2').in(at(0, h, neck), () => m.lathe([[0.027, -0.002], [0.0225, 0.004], [0.0215, 0.012]], 20));
  knob(m, [0, h + 0.009, neck], [0, 1, 0], 0.0245, lid);
  for (const s of [-1, 1]) for (const k of [0.3, 0.75]) m.use('gloss').in(at(s * (w / 2 + 0.0002), h * k, d * 0.18), () => m.box(0.0014, 0.0022, 0.02, 0.0006));
}

export const kaido = {
  accent: '#a3161a',
  wideCore: true, slam: 0.0425,

  /** @param {Mold} m @param {object} F bayFrame() @param {{ turbo: boolean, intake: 'stock'|'cold-air' }} parts */
  * build(m, F, { turbo: blown, intake }) {
    // As high as the closed lid and the brace between the towers let it.
    const z0 = F.fire + 0.112, x0 = 0.006, [tx, ty, tz] = F.tower, brace = 0.013, rise = 0.015, under = ty + 0.004 + rise - brace - 0.004;
    const v = new THREE.Vector3(), tilt = at(x0, 0, z0, LEAN, 0, -ROLL);
    let y0 = Infinity;
    for (let z = 0; z <= LONG + NOSE + 0.001; z += (LONG + NOSE) / 16) for (const x of [-0.31, -0.14, 0, 0.14]) {
      v.set(x, x < -HALF ? 0.05 : z > LONG ? 0.072 : HIGH, z).applyMatrix4(tilt);
      y0 = Math.min(y0, (Math.abs(v.z - tz) < 0.035 ? Math.min(under, F.roof(v.x, v.z)) : F.roof(v.x, v.z)) - 0.004 - v.y);
    }
    const E = at(x0, y0, z0, LEAN, 0, -ROLL), world = (p) => v.set(...p).applyMatrix4(E).toArray(), cold = intake === 'cold-air', open = !blown && !cold;
    let spark, water, breath, feed;
    m.in(E, () => core(m));
    yield;
    m.in(E, () => { water = front(m); });
    yield;
    m.in(E, () => { spark = ignition(m); });
    yield;
    m.in(E, () => { breath = open ? trumpets(m) : plenum(m); });
    yield;
    m.in(E, () => { if (blown) feed = turbo(m); else headers(m); });
    yield;

    // Cone filter or air box in the right front corner. The way there: from the plenum, or across the front from the turbo.
    const corner = F.front - 0.115, tray = F.shelf(corner), wBox = 0.135, xBox = Math.min(F.inner + 0.035, F.side(corner) - 0.052 - wBox / 2);
    const mouth = [cold ? -(F.inner - 0.1) : -(xBox - wBox / 2 - 0.004), Math.min(tray + 0.2, F.roof(F.inner, corner + 0.03) - 0.08), corner - 0.012];
    const throttle = breath.mouth && world(breath.mouth);
    if (blown) {
      const from = world(feed.inlet), zx = F.front - 0.165, yx = Math.min(mouth[1] + 0.012, F.roof(0, zx) - PIPE - 0.02);
      const way = airPipe(m, [from, [from[0], yx, zx], [mouth[0] + 0.13, yx, zx], [mouth[0] + 0.06, mouth[1], mouth[2]], mouth], PIPE, 0.075), p = way[Math.floor(way.length * 0.52)];
      m.use('machined').in(at(p[0], p[1] + PIPE, p[2]), () => m.lathe([[0.013, -0.004], [0.013, 0.006], [0.008, 0.007]], 14));
      plug(m, [p[0], p[1] + PIPE + 0.004, p[2]], [0, 1, -0.6], 0.8);
    } else if (cold) {
      // A black moulded elbow, straight from the throttle.
      const way = bent([throttle, [throttle[0], throttle[1], mouth[2] - 0.03], [mouth[0] + 0.05, mouth[1], mouth[2]], mouth], 0.08, 0.13), e = way.length - 1;
      m.use('gloss').tube(way, (t) => 0.0365 + 0.003 * Math.sin(Math.PI * t), { radial: 24 });
      clamp(m, add(way[0], [0, 0, 0.012]), [0, 0, 1], 0.037, 0.9);
      const out = unit(sub(way[e], way[e - 1]));
      clamp(m, add(way[e], out, -0.014), out, 0.037, 0.9);
      const nib = add(way[0], [0.006, 0.034, 0.05]);
      m.use('gloss').in(along(nib, [0.2, 1, 0]), () => m.lathe([[0.0085, -0.004], [0.0085, 0.012], [0.007, 0.014]], 12));
      leanLine(m, [add(nib, [0.001, 0.006, 0]), add(nib, [0.012, 0.034, -0.008]), world([-0.215, 0.07, LONG - 0.03]), world([-CAM - 0.034, 0.05, LONG - 0.045])], 0.0062, 'rubber', 14);
    }
    if (cold) {
      coneFilter(m, add(mouth, [-0.034, 0, 0]), [-1, 0, 0.06], 0.066, 0.145);
      const xw = -(F.inner - 0.085), zw = corner - 0.1;
      shieldWall(m, F, [xw, F.front - 0.012], [xw, zw], tray - 0.01, [F.front - 0.012 - mouth[2], mouth[1], 0.045]);
      shieldWall(m, F, [xw, zw], [-(F.side(zw) - 0.055), zw], tray - 0.01);
    } else if (blown) {
      m.in(at(-xBox, tray + 0.004, corner), () => airBox(m, wBox, Math.min(0.25, F.roof(xBox, corner + 0.1) - tray - 0.014), 0.18));
      m.use('plastic').in(along(add(mouth, [0.006, 0, 0]), [-1, 0, 0]), () => m.lathe([[PIPE - 0.002, -0.02], [PIPE + 0.0005, -0.02], [PIPE + 0.0005, 0.004], [PIPE + 0.012, 0.007], [PIPE + 0.012, 0.018]], 24));
    }
    yield;

    // Radiator under its black plate, with cap, hoses and overflow.
    const zr = F.front - 0.012, deep = 0.044, top = F.top(0.3, F.front) - 0.07, cooler = radiator(m, 0.6, F.pan + 0.08, top, zr, deep);
    m.use('gloss').in(at(0, top + 0.004, zr - deep / 2), () => m.plate(pad(0.5, deep + 0.008, 0.01), 0.004, { b: 0.0015 }));
    for (const x of [-0.225, 0.225]) screw(m, [x, top + 0.008, zr - deep / 2], [0, 1, 0], 0.0042, 'steel');
    m.use('machined').in(at(...cooler.cap), () => m.lathe([[0.019, -0.004], [0.019, 0.007]], 20));
    m.in(at(cooler.cap[0], cooler.cap[1] + 0.004, cooler.cap[2]), () => { m.use('polished').lathe([[0.0245, 0], [0.0245, 0.006], [0.019, 0.0085], [0, 0.0095]], 24); m.in(at(0, 0.0102, 0, 0, 0.7), () => m.sticker('hot', 0.032, 0.016)); });
    const out = world(water), ahead = unit(sub(world([0, 0, 1]), world([0, 0, 0]))), inTop = [cooler.right[0], cooler.right[1] - 0.012, cooler.right[2]];
    for (const p of [inTop, cooler.low]) m.use('polished').in(along(add(p, [0, 0, 0.012]), [0, 0, -1]), () => m.lathe([[0.0185, 0], [0.0185, 0.045]], 18));
    hose(m, [out, add(out, ahead, 0.045), add(inTop, [0.004, 0.0, -0.075]), add(inTop, [0, 0, -0.012])], 0.0212, { radial: 16, n: 18, off: 0.0005 });
    const low = world([0.1, -0.255, LONG + 0.02]);
    hose(m, [low, add(low, [0.05, -0.02, 0.07]), add(cooler.low, [0.0, 0.02, -0.08]), add(cooler.low, [0, 0, -0.012])], 0.0205, { radial: 12, n: 14, clamps: false, off: 0.0005 });
    clamp(m, add(cooler.low, [0, 0, -0.024]), [0, 0, 1], 0.021, 0.5);
    yield;

    if (blown) {
      // To the intercooler in the nose on the left, back from it on the right, up to the throttle; blow-off valve on the way.
      const o = world(feed.outlet), side = 0.39, y1 = F.pan + 0.17, end = F.front + 0.02;
      const pipe = (pts, r, bend) => { // the far end is out of sight in the nose
        const way = bent(pts, bend, 0.26), d = sub(way[1], way[0]);
        m.use('polished').tube(way, r, { radial: 16 });
        coupler(m, add(way[0], unit(d), 0.014), d, r, 0.056);
        return way;
      };
      pipe([add(o, [0, -0.002, 0]), [o[0] + 0.004, o[1] - 0.085, o[2] + 0.01], [side, y1, o[2] + 0.13], [side, y1, end]], 0.0235, 0.06);
      const zx = throttle[2] + 0.072, way = pipe([throttle, [throttle[0] - 0.004, throttle[1], zx], [-side + 0.02, throttle[1] - 0.17, zx + 0.012], [-side, y1, zx + 0.05], [-side, y1, end]], 0.0265, 0.056);
      const p = way.reduce((a, b) => (Math.abs(b[1] - throttle[1] + 0.07) < Math.abs(a[1] - throttle[1] + 0.07) ? b : a)), lift = unit([-0.42, 0.9, 0.12]);
      blowOff(m, p, lift, { screws: 0 });
      const nib = add(p, lift, 0.112);
      leanLine(m, [nib, add(nib, lift, 0.014), world([-0.36, 0.062, LONG - 0.06]), world([-0.31, 0.045, LONG - 0.13])], 0.0036, 'rubber', 14);
    }
    yield;

    // Left front corner: battery on a tray, cables to starter, wing and fuse box.
    const sideX = (z, w) => F.side(z) - 0.05 - w / 2, zb = F.front - 0.112, bb = F.shelf(zb), wb = 0.172, xb = sideX(zb + 0.065, wb + 0.05), hb = Math.min(0.165, F.roof(xb, zb + 0.07) - bb - 0.05);
    m.use('blackSteel').in(at(xb, bb + 0.004, zb), () => m.plate(pad(wb + 0.045, 0.155, 0.012), 0.012, { b: 0.003, under: true }));
    m.in(at(xb, bb + 0.016, zb), () => battery(m, wb, hb, 0.122));
    const plus = [xb + wb * 0.37, bb + 0.016 + hb + 0.012, zb - 0.032], minus = [xb - wb * 0.37, plus[1] - 0.006, zb - 0.034];
    m.use('red').in(at(plus[0], plus[1] + 0.004, plus[2]), () => { m.box(0.04, 0.02, 0.05, 0.007); m.in(at(-0.012, 0.0, -0.03), () => m.box(0.018, 0.016, 0.026, 0.005)); });
    // Down the inner wing and back along the leg of the frame to the starter.
    const leg = F.pan + 0.187, xl = F.inner - 0.03;
    leanLine(m, [add(plus, [-0.012, 0.0, -0.04]), add(plus, [-0.03, -0.004, -0.07]), [xl + 0.012, bb + 0.03, zb - 0.105], [xl + 0.012, leg + 0.04, zb - 0.13], [xl, leg, zb - 0.19], [xl, leg, zb - 0.32], [xl, leg, tz + 0.02], [xl - 0.06, leg + 0.02, tz - 0.06], world([0.14, -0.26, 0.06])], 0.0058, 'red', 34);
    yield;

    // Tanks: coolant on the left shelf in front of the tower, washer water hung in the well on the right.
    const stand = (x, z, w, d, build) => { // on a bracket that evens out the slope of the shelf
      const lo = Math.min(F.shelf(z - d / 2), F.shelf(z + d / 2)), y = Math.max(F.shelf(z - d / 2), F.shelf(z), F.shelf(z + d / 2)) + 0.004;
      m.use('body').in(at(x, (lo + y) / 2 - 0.004, z), () => m.box(w * 0.8, y - lo + 0.004, d * 0.86, 0.004));
      m.in(at(x, y, z), () => build(y));
      return y;
    };
    const zc = tz + 0.255, dc = 0.105, wc = 0.092, xc = sideX(zc + dc / 2, wc + 0.004);
    let hc = 0;
    const yc = stand(xc, zc, wc, dc, (y) => { hc = Math.min(0.13, F.roof(xc, zc + dc / 2) - y - 0.034); tank(m, wc, hc, dc, { fluid: '#a9c08e', level: 0.5 }); });
    leanLine(m, [[xc - 0.03, yc + hc - 0.02, zc + dc / 2], [xc - 0.05, yc + hc - 0.01, zc + dc / 2 + 0.03], [F.inner - 0.09, F.top(0.4, F.front - 0.1) - 0.08, F.front - 0.1], [cooler.cap[0] + 0.045, cooler.cap[1] + 0.008, cooler.cap[2] - 0.012], add(cooler.cap, [0.02, 0.003, 0])], 0.0048, 'rubber', 20);
    const grommet = (p, dir) => m.use('rubber').in(along(p, dir), () => m.lathe([[0.0125, -0.002], [0.012, 0.0025], [0.0065, 0.0045], [0.002, 0.005]], 14));
    const zw = Math.min(tz + 0.3, corner - 0.1 - 0.078), xw = -(F.inner - 0.062), hw = 0.165, yw = F.roof(0.45, zw + 0.06) - 0.05 - hw;
    const xo = F.side(zw - 0.15) - 0.044, yo = F.top(xo, zw - 0.15) - 0.1;
    m.in(at(xw, yw, zw), () => tank(m, 0.098, hw, 0.13, { fluid: '#cfc79f', lid: 'blue', level: 0.62, neck: 0.024 }));
    m.use('zinc').in(at(-F.inner + 0.006, yw + hw * 0.85, zw), () => m.box(0.012, 0.03, 0.05, 0.002));
    m.use('gloss').in(along([xw + 0.02, yw + 0.03, zw - 0.066], [0, 0, -1]), () => m.lathe([[0.016, 0], [0.016, 0.03], [0.008, 0.032], [0, 0.032]], 16));
    leanLine(m, [[xw + 0.02, yw + 0.03, zw - 0.098], [xw + 0.02, yw + 0.06, zw - 0.12], [-F.inner - 0.012, F.shelf(zw - 0.13) + 0.006, zw - 0.13], [-xo + 0.02, F.shelf(zw - 0.13) + 0.03, zw - 0.14], [-xo, yo, zw - 0.15]], 0.0036, 'rubber', 22);
    grommet([-xo + 0.001, yo, zw - 0.15], [1, 0, 0]);
    // Fuse box behind the right tower, ignition coil on the left one's shelf.
    const zf = tz - 0.215, wf = 0.095, xf = sideX(zf, wf + 0.01);
    stand(-xf, zf, wf, 0.13, (y) => fuseBox(m, wf, Math.min(0.07, F.roof(xf, zf) - y - 0.012), 0.13));
    yield;

    const zi = tz + 0.155, coil = [F.inner + 0.012, F.shelf(zi) + 0.026, zi], tip = add(coil, unit([-1, 0.35, 0.1]), 0.05);
    m.use('zinc').in(at(coil[0] + 0.012, coil[1] - 0.014, zi), () => m.box(0.03, 0.028, 0.034, 0.002));
    m.in(along(coil, [-1, 0.35, 0.1]), () => { m.use('blackSteel').lathe([[0, -0.056], [0.021, -0.055], [0.0225, -0.05], [0.0225, 0.022], [0.0205, 0.025]], 22); m.use('steel').lathe([[0.0225, -0.02], [0.0236, -0.02], [0.0236, 0.0], [0.0225, 0.0]], 22); m.use('gloss').lathe([[0.02, 0.024], [0.0175, 0.034], [0.009, 0.036], [0.0082, 0.05], [0, 0.05]], 18); });
    const centre = world(spark.coil), away = unit(sub(world(add(spark.coil, spark.dir)), centre));
    m.use('red').tube(soft([centre, add(centre, away, 0.03), add(mix(centre, tip, 0.5), [0, 0.022, 0.012]), add(tip, [-0.028, 0.006, 0]), tip], 24), LEAD, { radial: 8 });
    spark.boot(centre, away); spark.boot(tip, unit([-1, 0.35, 0.1]));
    // Earth strap from the head to the firewall.
    const strap = world([HALF - 0.03, 0.012, 0.014]), ground = [strap[0] + 0.075, strap[1] + 0.03, F.fire + 0.004];
    m.use('braid').tube(soft([strap, add(strap, [0.012, 0.002, -0.03]), add(mix(strap, ground, 0.55), [0.004, -0.032, 0]), add(ground, [-0.006, -0.02, 0.012]), ground], 16), 0.0026, { radial: 8, flat: [2.6, 0.8], side: [0, 1, 0] });
    bolt(m, strap, [0, 1, 0], 0.0055); bolt(m, ground, [0, 0, 1], 0.0055);
    // Brake booster with its tank, line from the intake, a second small tank for the clutch.
    const xk = 0.415, yk = F.roof(0.41, F.fire + 0.16) - 0.11;
    booster(m, [xk, yk, F.fire], 0.092, { seg: 28, top: knob });
    hose(m, [[xk - 0.045, yk + 0.045, F.fire + 0.07], [xk - 0.08, yk + 0.075, F.fire + 0.06], [0.1, y0 + 0.055, F.fire + 0.045], [-0.12, y0 + 0.05, F.fire + 0.05], world(open ? [-HALF - 0.02, 0.0, 0.004] : [-0.292, 0.01, 0.028])], 0.0072, { n: 22, radial: 8, off: 0.0003 });
    const jar = [Math.min(xk + 0.15, F.side(F.fire + 0.05) - 0.09), yk + 0.01, F.fire + 0.036];
    m.use('tank', '#e2dcc2').in(at(...jar), () => m.lathe([[0.014, -0.03], [0.021, -0.024], [0.0225, 0], [0.0225, 0.026], [0.019, 0.03]], 20));
    m.use('tank', '#b98a2e').in(at(...jar), () => m.lathe([[0.0227, -0.006], [0.0229, 0.008], [0.0227, 0.009]], 20));
    knob(m, add(jar, [0, 0.028, 0]), [0, 1, 0], 0.022, 'plastic');
    m.use('zinc').in(at(jar[0], jar[1] - 0.012, F.fire + 0.007), () => m.box(0.036, 0.03, 0.014, 0.002));
    leanLine(m, [add(jar, [0, -0.028, 0]), add(jar, [-0.004, -0.06, 0.002]), add(jar, [-0.014, -0.085, -0.012]), add(jar, [-0.02, -0.09, -0.037])], 0.0045, 'rubber', 10);
    grommet([jar[0] - 0.02, jar[1] - 0.09, F.fire], [0, 0, 1]);
    yield;

    // Firewall: heater hoses, throttle cable, looms along both inner wings, plate.
    const yq = F.top(0, F.fire) - 0.1;
    for (const k of [0, 1]) hose(m, [[-0.2 - k * 0.05, yq - 0.05, F.fire], [-0.2 - k * 0.05, yq - 0.05, F.fire + 0.028], [-0.16 - k * 0.045, yq - 0.1, F.fire + 0.045], [-0.1 - k * 0.05, yq - 0.2, F.fire + 0.06], [-0.1 - k * 0.05, yq - 0.3, F.fire + 0.09]], 0.0095, { radial: 8, n: 10, clamps: k ? false : 1, off: 0.0005 });
    const pull = world(breath.cable);
    leanLine(m, [pull, add(pull, [0.002, 0.004, -0.05]), world([breath.cable[0] + 0.01, HIGH - 0.03, 0.02]), [-0.12, yq - 0.02, F.fire + 0.03], [0.16, yq + 0.0, F.fire + 0.02], [0.24, yq - 0.03, F.fire]], 0.0028, 'gloss', 26);
    const wire = [[xk + 0.2, -0.06], [0.42, 0.012], [0.26, 0.006], [0.1, -0.004], [-0.06, -0.006], [-0.22, 0.0], [-0.36, 0.004], [-0.46, -0.004]].map(([x, dy]) => [x, yq + dy, F.wall(x, yq + dy) + 0.0125]);
    loom(m, [...wire, [-xf + wf / 2 - 0.01, F.shelf(zf) + 0.045, zf - 0.075]], 0.0085, 22);
    // Out of the inner wing in front of each tower, along it and through the front frame.
    for (const s of [-1, 1]) grommet([s * (F.inner - 0.0005), F.shelf(tz) - 0.0625, tz + 0.135], [-s, 0, 0]);
    for (const s of [-1, 1]) loom(m, [[0.012, 0.065, 0.13], [-0.012, 0.06, 0.15], [-0.013, 0.08, 0.2], [-0.013, 0.15, F.front - 0.16 - tz], [-0.013, 0.16, F.front - 0.05 - tz], [-0.013, 0.16, F.front + 0.01 - tz]].map(([x, y, z]) => [s * (F.inner + x), F.shelf(tz) - y, tz + z]), 0.0066, 15);
    m.in(at(-0.36, yq - 0.085, F.fire + 0.001, Math.PI / 2), () => m.sticker('vin', 0.08, 0.032));
    // What shows of the floor: legs of the frame, engine mounts, anti-roll bar, trays with pressed beads and holes.
    const z1 = tz + 0.2, z2 = F.front - 0.085, wt = F.inner - 0.09;
    m.use('cast').in(at(0, F.pan + 0.02, (z1 + z2) / 2), () => m.plate(pad(wt * 2, z2 - z1, 0.02), 0.004, { b: 0.0015, holes: [-0.3, -0.1, 0.1, 0.3].map((x) => circle(x, 0, 0.032, 18)) }));
    for (const x of [-0.4, -0.2, 0, 0.2, 0.4]) if (Math.abs(x) < wt - 0.03) m.in(at(x, F.pan + 0.025, (z1 + z2) / 2), () => m.box(0.022, 0.008, (z2 - z1) * 0.7, 0.004));
    const w0 = 0.17, w1 = F.inner - 0.085, z3 = F.fire + 0.02, z4 = tz - 0.01;
    m.both(() => {
      m.use('cast').in(at((w0 + w1) / 2, F.pan + 0.01, (z3 + z4) / 2), () => m.plate(pad(w1 - w0, z4 - z3, 0.02), 0.004, { b: 0.0015, holes: [circle(0.06, -0.05, 0.028, 16)] }));
      m.in(at((w0 + w1) / 2 - 0.05, F.pan + 0.015, (z3 + z4) / 2), () => m.box(0.022, 0.008, (z4 - z3) * 0.7, 0.004));
      // Bush of the anti-roll bar, foot of the brace.
      m.use('rubber').in(at(F.inner - 0.018, F.pan + 0.2, tz + 0.215), () => m.box(0.036, 0.04, 0.036, 0.006));
      m.use('machined').in(at(tx - 0.052, ty + 0.004 + rise, tz), () => m.box(0.026, 0.034, 0.042, 0.004));
      bolt(m, [tx - 0.052, ty + 0.004 + rise, tz + 0.021], [0, 0, 1], 0.0062);

      m.use('body').in(at(F.inner - 0.042, F.pan + 0.13, (F.fire + F.front) / 2), () => m.box(0.08, 0.1, F.front - F.fire - 0.004, 0.012));
      m.use('blackSteel').in(at(0.29, F.pan + 0.17, z0 + 0.27, 0, 0, 0.28), () => m.box(0.34, 0.03, 0.07, 0.006));
      m.use('rubber').in(at(0.4, F.pan + 0.185, z0 + 0.27), () => m.lathe([[0.034, 0], [0.034, 0.042], [0, 0.043]], 16));
      bolt(m, [0.4, F.pan + 0.228, z0 + 0.27], [0, 1, 0], 0.0095);
    });
    m.use('blackSteel').tube(bent([[-F.inner - 0.01, F.pan + 0.205, tz + 0.2], [-F.inner + 0.1, F.pan + 0.205, tz + 0.34], [F.inner - 0.1, F.pan + 0.205, tz + 0.34], [F.inner + 0.01, F.pan + 0.205, tz + 0.2]], 0.06), 0.0105, { radial: 10 });
    strutBrace(m, [tx, ty + 0.004, tz], [-tx, ty + 0.004, tz], { surface: 'polished', r: brace, rise });
  },
};
