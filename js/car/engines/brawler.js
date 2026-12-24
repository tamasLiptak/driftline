// Engine of the Brawler V8: a wide V of eight cylinders under a big silver intake, whose eight ribs are its runners: they come up
// on one side, cross over the top and go down to the bank on the other. Black covers with a coil and an orange lead for each plug,
// orange fuel rails, headers down both sides, a fat tube to the air box in the left front corner, a silver brace bent round the
// intake. Laid out from the bay (frame of js/car/engineBay.js), so it moves with the shape of the car.
import {
  add, airBox, along, at, battery, belt, bent, blowOff, bolt, booster, braided, clamp, coneFilter, fuseBox, heatTint,
  hose, line, loom, mix, pad, plug, rounded, shieldWall, snail, soft, sub, unit,
} from './parts.js';
import * as THREE from 'three';

// Space of the engine: y = 0 the crankshaft, z = 0 the rear of the heads.
const LONG = 0.53;                      // m: length of the heads
const PORTS = [0, 1, 2, 3].map((i) => 0.097 + i * 0.112);
const DECK = 0.235, HEAD = 0.345, COVER = 0.418; // m along a bank from the crankshaft: top of the block, of the head, of its cover
const RIB = 0.056;                      // m: from runner to runner on top of the intake
const LEAN = 0.05;                      // rad: the engine hangs lower in front
const TUBE = 0.047, PIPE = 0.034;       // m: radius of the intake tube, of the pipes of the turbos
const COVERED = 0.0405;                 // m: how far the black covers lie under the skin
const SILVER = '#c9ccd0';

/** Small screw with six sides: there are many, and none is seen from near. */
const stud = (m, p, dir, r, surface = 'steel') => m.use(surface).in(along(p, dir), () => m.lathe([[r * 1.1, 0], [r, r * 1.1], [0, r * 1.1]], 6));

/** Plain block without broken edges, standing on the local origin; its underside is left out. */
function block(m, w, h, d) {
  const x = w / 2, z = d / 2, side = (a, b, n) => m.quad(m.vert(a[0], 0, a[1], ...n), m.vert(a[0], h, a[1], ...n), m.vert(b[0], h, b[1], ...n), m.vert(b[0], 0, b[1], ...n));
  side([-x, z], [-x, -z], [-1, 0, 0]); side([x, -z], [x, z], [1, 0, 0]); side([x, z], [-x, z], [0, 0, 1]); side([-x, -z], [x, -z], [0, 0, -1]);
  m.quad(m.vert(-x, h, -z, 0, 1, 0), m.vert(-x, h, z, 0, 1, 0), m.vert(x, h, z, 0, 1, 0), m.vert(x, h, -z, 0, 1, 0));
}

/** Small plug of a coil or an injector, along dir. */
const jack = (m, p, dir, s = 1) => m.in(along(p, dir), () => { m.use('trim'); block(m, 0.017 * s, 0.018 * s, 0.013 * s); m.use('gloss').in(at(0, 0.018 * s, 0), () => block(m, 0.012 * s, 0.013 * s, 0.009 * s)); });

/** Silicone sleeve with its two bands over the end of a pipe at p, along dir. */
function sleeve(m, p, dir, r) {
  const R = r + 0.0045, h = 0.029;
  m.in(along(p, dir), () => {
    m.use('accent').lathe([[r, -h], [R, -h + 0.0012], [R, h - 0.0012], [r, h]], 20);
    for (const y of [-h + 0.012, h - 0.012]) { m.use('steel').lathe([[R, y - 0.006], [R + 0.0018, y - 0.005], [R + 0.0018, y + 0.005], [R, y + 0.006]], 16); m.in(at((R + 0.001) * 0.6, y - 0.0055, (R + 0.001) * 0.8, 0, -0.93), () => block(m, 0.012, 0.011, 0.018)); }
  });
}

/** Polished pipe bent through points, with a sleeve at its start and, if asked, at its end. */
function duct(m, pts, r, bend, { radial = 20, step = 0.2, last = false } = {}) {
  const way = bent(pts, bend, step), e = way.length - 1, d = unit(sub(way[1], way[0])), b = unit(sub(way[e - 1], way[e]));
  m.use('polished').tube(way, r, { radial });
  if (radial < 14) return; // out of sight
  sleeve(m, add(way[0], d, 0.014), d, r);
  if (last) sleeve(m, add(way[e], b, 0.014), b, r);
}

/** Screw cap with a ribbed rim, along dir; r: its radius. */
function lid(m, p, dir, r, surface, label = null) {
  const n = 28, ring = (y, k, rib) => Array.from({ length: n }, (_, j) => { const a = j / n * 6.2832, q = r * k * (j % 4 < 2 ? 1 : rib); return [Math.cos(a) * q, y * r, -Math.sin(a) * q]; });
  m.in(along(p, dir), () => {
    m.use(surface).skin([ring(0, 1.03, 0.93), ring(0.58, 1.03, 0.93), ring(0.7, 0.9, 1)], { caps: [false, true] });
    if (label) m.in(at(0, r * 0.7 + 0.0006, 0), () => m.sticker(label, r * 1.15, r * 1.15));
  });
}
const ease = (t) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

/** Both banks: local y up along the cylinders, x outwards. The left one stands a little ahead, as the rods share their pins. */
const BANK = [1, -1].map((s) => new THREE.Matrix4().makeScale(s, 1, 1).multiply(at(0, 0, s * 0.009, 0, 0, -Math.PI / 4)));
const banks = (m, build) => BANK.forEach((place, i) => m.in(place, () => build(i ? -1 : 1)));
/** A point of the left bank in the space of the engine; the right one is its mirror picture. */
const onBank = (n, u, z) => [(n + u) * Math.SQRT1_2, (u - n) * Math.SQRT1_2, z];

/** Block, heads and covers. */
function core(m) {
  const mid = LONG / 2;
  m.use('castDark').in(at(0, -0.01, mid), () => m.box(0.27, 0.19, LONG - 0.012, 0.012));
  m.use('castDark').in(at(0, 0.21, mid), () => m.box(0.24, 0.13, LONG - 0.03, 0.01));
  m.use('cast').in(along([0, 0.02, 0.01], [0, 0, -1]), () => m.lathe([[0.18, 0], [0.19, 0.002], [0.19, 0.014], [0.176, 0.02], [0.15, 0.06]], 32));
  banks(m, (s) => {
    m.use('castDark').in(at(0, 0.15, mid), () => m.box(0.17, 0.18, LONG - 0.01, 0.01));
    m.use('steel').in(at(0, DECK, mid), () => m.box(0.196, 0.003, LONG - 0.004, 0.001));
    m.use('cast').in(at(0, (DECK + HEAD) / 2, mid), () => m.box(0.2, HEAD - DECK - 0.003, LONG, 0.008));
    // Front of the head: a core plug and bolts.
    m.use('zinc').in(along([0.045, 0.285, LONG], [0, 0, 1]), () => m.lathe([[0.017, 0], [0.0165, 0.002], [0.0145, 0.0022], [0.013, 0.0006], [0, 0.0006]], 16));
    for (const n of [-0.075, 0, 0.084]) stud(m, [n, 0.318, LONG], [0, 0, 1], 0.006, 'zinc');
    // Cover: a flange with bolts, a high box with rounded shoulders in crackle paint.
    m.use('wrinkleBlack').in(at(0, HEAD, mid), () => m.plate(pad(0.206, LONG + 0.002, 0.02), 0.011, { b: 0.003 }));
    m.in(at(0, HEAD, mid), () => m.pillow(pad(0.176, LONG - 0.02, 0.03), [[0, 0.008], [0.001, 0.02], [0.005, 0.045], [0.009, 0.058], [0.016, 0.068], [0.024, COVER - HEAD - 0.0008], [0.032, COVER - HEAD]]));
    for (const z of [0.018, 0.153, 0.377, LONG - 0.018]) for (const n of [-0.0955, 0.0955]) stud(m, [n, HEAD + 0.0105, z], [0, 1, 0], 0.0048);
    // Two ground ribs along the outer shoulder.
    for (const k of [0, 1]) m.use('machined').in(at(0.0735 + k * 0.0105, HEAD + 0.0555 - k * 0.0125, mid, 0, 0, -0.9), () => m.box(0.0055, 0.004, LONG - 0.075, 0.001));
    if (s > 0) {
      // Filler with its cap on the left cover in front.
      m.use('machined').in(at(-0.012, COVER - 0.006, LONG - 0.052), () => m.lathe([[0.031, 0], [0.03, 0.008], [0.023, 0.01], [0.023, 0.03]], 26));
      lid(m, [-0.012, COVER + 0.022, LONG - 0.052], [0, 1, 0], 0.0285, 'gloss', 'cap');
    } else m.use('machined').in(at(-0.02, COVER - 0.004, LONG - 0.05), () => m.lathe([[0.015, 0], [0.015, 0.012], [0.0095, 0.014], [0.0095, 0.03], [0, 0.03]], 16));
  });
}

/** Four coils on a rail on each cover, each with a short lead that loops over the edge down to its plug. */
function ignition(m) {
  banks(m, (s) => {
    m.use('machined').in(at(-0.002, COVER + 0.0015, 0.2652), () => m.plate(pad(0.074, 0.424, 0.012), 0.0045, { b: 0.0015 }));
    PORTS.forEach((z) => {
      m.in(at(-0.004, COVER + 0.005, z), () => {
        m.use('gloss'); block(m, 0.062, 0.008, 0.068);
        m.use('plastic').in(at(0.002, 0.008, 0), () => m.plate(rounded([[-0.023, -0.025], [0.023, -0.025], [0.023, 0.025], [-0.023, 0.025]], 0.007, 2), 0.022, { b: 0.004 }));
        for (let k = -2; k <= 2; k++) m.in(at(0.002, 0.0295, k * 0.0088), () => block(m, 0.034, 0.0035, 0.0036));
        stud(m, [-0.024, 0.008, 0.027], [0, 1, 0], 0.0046);
      });
      jack(m, [-0.02, COVER + 0.02, z], [-1, 0.15, 0], 0.8);
      // Lead: out of the coil, over the shoulder of the cover, down to the plug above the port.
      const a = [0.022, COVER + 0.02, z], p = [0.1, 0.302, z + 0.03], boot = (q, d) => m.use('accent').in(along(q, d), () => m.lathe([[0.0098, -0.004], [0.0098, 0.015], [0.0074, 0.027], [0.0046, 0.033]], 8));
      m.use('accent').tube(soft([a, [0.05, COVER + 0.024, z + 0.001], [0.088, COVER + 0.016, z + 0.006], [0.121, COVER - 0.026, z + 0.018], [0.135, 0.342, z + 0.027], [0.124, 0.314, z + 0.03], p], 13), 0.0046, { radial: 5 });
      boot(a, [1, 0.1, 0]);
      boot(p, unit([0.75, 0.42, 0]));
      m.use('steel').in(along(p, [1, 0.5, 0]), () => m.lathe([[0.011, -0.012], [0.011, -0.004], [0.007, -0.003]], 6));
    });
    loom(m, [[-0.05, COVER + 0.012, -0.02], [-0.0525, COVER + 0.016, 0.06], [-0.0525, COVER + 0.016, 0.26], [-0.0525, COVER + 0.014, s > 0 ? 0.43 : 0.45]], 0.0058, 12);
  });
}

/** The intake: one casting whose ribs are the runners, flanges on the heads, throttle in front. @returns the mouth of the throttle, open to the front */
function intake(m) {
  // Outline across, from the left head over the top to the right one, at the bottom of the grooves.
  const half = soft([[0.1475, 0.284, 0], [0.147, 0.33, 0], [0.138, 0.378, 0], [0.117, 0.42, 0], [0.084, 0.449, 0], [0.043, 0.4635, 0], [0, 0.467, 0]], 14), arch = [...half, ...half.slice(0, -1).reverse().map(([x, y]) => [-x, y, 0])], K = arch.length - 1;
  const way = [0]; for (let k = 1; k <= K; k++) way.push(way[k - 1] + Math.hypot(arch[k][0] - arch[k - 1][0], arch[k][1] - arch[k - 1][1]));
  const out = arch.map((_, k) => { const a = arch[Math.max(0, k - 1)], b = arch[Math.min(K, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[1] - a[1]) / l, (a[0] - b[0]) / l]; });
  // The runners lean a little: each ends at the port of its cylinder.
  const mid = LONG / 2, z0 = mid - RIB * 4, lean = PORTS[0] + 0.009 - (z0 + RIB * 1.5), S = 7, rings = [];
  /** Height of rib i at place k of the outline: full down to its own head, running out into the casting on the other side. */
  const high = (i, k) => { const s = (way[k] / way[K] * 2 - 1) * (i % 2 ? -1 : 1); return s > 0 ? 0.017 + 0.017 * ease(s * 1.1) : 0.017 * (1 - ease((-s - 0.6) / 0.3)); };
  const ring = (z, inset, rib) => rings.push(arch.map(([x, y], k) => { const h = rib(k) - inset; return [x + out[k][0] * h, y + out[k][1] * h, z + lean * (1 - 2 * way[k] / way[K])]; }));
  for (const [dz, inset] of [[-0.024, 0.04], [-0.021, 0.024], [-0.014, 0.01], [-0.006, 0.002]]) ring(z0 + dz, inset, () => 0);
  for (let j = 0; j <= 8 * S; j++) {
    const i = Math.min(7, Math.floor(j / S)), t = Math.abs((j / S - i) * 2 - 1);
    ring(z0 + j / S * RIB, 0, (k) => high(i, k) * (1 - t ** 3.2) ** 0.55);
  }
  for (const [dz, inset] of [[0.006, 0.002], [0.014, 0.01], [0.021, 0.024], [0.024, 0.04]]) ring(z0 + 8 * RIB + dz, inset, () => 0);
  m.use('satin').skin(rings, { closed: false, caps: [true, true] });
  banks(m, (s) => {
    // Flange on the head, its bolts between the runners, an injector at each of them.
    m.use('satin').in(at(-0.107, 0.297, LONG / 2), () => m.box(0.016, 0.07, LONG - 0.03, 0.003));
    for (let k = 1; k < 5; k++) stud(m, [-0.115, 0.318, 0.041 + k * 0.112], [-1, 0, 0], 0.0066);
  });
  // Fuel rails with their injectors, joined by a braided line in front of the intake.
  const rail = [0.2035, 0.402], ends = [];
  for (const s of [1, -1]) {
    m.in(new THREE.Matrix4().makeScale(s, 1, 1), () => {
      m.use('accent').tube([[...rail, 0.045], [...rail, LONG - 0.045]], 0.0112, { radial: 16, caps: true });
      for (const z of [0.045, LONG - 0.045]) m.use('gloss').in(along([...rail, z], [0, 0, z < 0.1 ? -1 : 1]), () => m.lathe([[0.0128, -0.012], [0.0128, 0.004], [0.0085, 0.006], [0.0085, 0.016]], 12));
      for (let i = 0; i < 4; i++) {
        const z = PORTS[i] + s * 0.009, lo = [0.183, 0.334, z], hi = [...rail, z], d = unit(sub(lo, hi));
        m.in(along(hi, d), () => { m.use('machined').lathe([[0.011, 0.008], [0.011, 0.02], [0.0078, 0.021]], 8); m.use('gloss').lathe([[0.0078, 0.02], [0.006, 0.06]], 8); m.use('machined').lathe([[0.0125, 0.054], [0.0125, 0.068]], 8); });
        jack(m, mix(hi, lo, 0.5), [0.5, 0.35, 0.8], 0.66);
        if (i % 2) { m.use('machined').in(at(0.192, 0.392, z + RIB), () => m.box(0.03, 0.006, 0.016, 0.0015)); stud(m, [0.181, 0.395, z + RIB], [0, 1, 0], 0.005); }
      }
    });
    ends.push([s * rail[0], rail[1], LONG - 0.03]);
  }
  braided(m, [ends[0], add(ends[0], [-0.004, -0.004, 0.028]), [0.12, 0.33, LONG + 0.034], [0, 0.315, LONG + 0.03], [-0.12, 0.33, LONG + 0.034], add(ends[1], [0.004, -0.004, 0.028]), ends[1]], 0.0062, 22);
  // Throttle: neck of the casting, flange, housing with its motor on the side.
  const y = 0.392, zn = z0 + 8 * RIB + 0.018;
  m.in(along([0, y, zn], [0, 0, 1]), () => {
    m.use('satin').lathe([[0.078, -0.012], [0.07, 0], [0.0615, 0.01], [0.0585, 0.02], [0.07, 0.02], [0.07, 0.03]], 30);
    m.use('machined').lathe([[0.066, 0.03], [0.068, 0.031], [0.068, 0.041], [0.0545, 0.043]], 30);
    m.use('cast').lathe([[0.0545, 0.042], [0.0535, 0.082], [0.047, 0.085], [0.047, 0.1]], 30);
  });
  for (let k = 0; k < 4; k++) { const a = (k + 0.5) / 4 * 6.283; bolt(m, [Math.cos(a) * 0.063, y + Math.sin(a) * 0.063, zn + 0.041], [0, 0, 1], 0.0055); }
  m.in(at(0.052, y + 0.026, zn + 0.062, 0, 0, -0.55), () => {
    m.use('satin').in(at(0.012, 0, 0, Math.PI / 2), () => { m.in(at(0, -0.019, 0), () => m.plate(rounded([[-0.02, -0.042], [0.022, -0.036], [0.026, 0.036], [-0.02, 0.046]], 0.018, 5), 0.038, { b: 0.004, under: true })); });
    for (const [a, b] of [[-0.004, 0.03], [0.026, 0.024], [0.028, -0.026], [-0.002, -0.034]]) stud(m, [a + 0.002, b, 0.019], [0, 0, 1], 0.0036);
  });
  plug(m, [0.082, y + 0.052, zn + 0.062], [0.5, 1, 0], 0.95);
  m.use('red').in(at(0.0935, y + 0.0725, zn + 0.0675, 0, 0, -0.46), () => m.box(0.012, 0.006, 0.006, 0.001));
  // Hose of the crankcase breather from the right cover into the neck.
  const breath = onBank(-0.02, COVER + 0.024, LONG - 0.059); breath[0] *= -1;
  hose(m, [breath, add(breath, [-0.02, 0.022, 0.004]), add(breath, [0.012, 0.055, 0.02]), [-0.12, y + 0.04, zn + 0.008], [-0.055, y + 0.028, zn + 0.004]], 0.0088, { radial: 8, n: 14, clamps: false });
  return [0, y, zn + 0.1];
}

/** Front of the engine: cast cover over the chain, water pump, pulleys on one belt, alternator, compressor. @returns the necks for the water hoses */
function front(m) {
  const z = LONG, zb = z + 0.118;
  m.in(at(0, 0, z - 0.004, Math.PI / 2), () => m.use('cast').plate(rounded([[-0.15, 0.09], [0.15, 0.09], [0.185, -0.1], [0.12, -0.27], [-0.12, -0.27], [-0.185, -0.1]], 0.05, 6), 0.05, { b: 0.008 }));
  for (const [x, y] of [[0.155, 0.02], [0.155, 0.13], [0.108, 0.235]]) for (const s of [-1, 1]) stud(m, [s * x, y, z + 0.046], [0, 0, 1], 0.0068, 'zinc');
  // Pump: a spiral housing with two arms into the block.
  m.use('cast').in(along([0, 0.205, z + 0.04], [0, 0, 1]), () => m.lathe([[0.078, 0], [0.076, 0.022], [0.066, 0.03], [0.034, 0.036], [0.03, 0.058]], 30));
  m.both(() => m.use('cast').tube(bent([[0.02, 0.2, z + 0.052], [0.1, 0.19, z + 0.056], [0.128, 0.12, z + 0.034]], 0.04, 0.3), 0.026, { radial: 11 }));
  for (let k = 0; k < 6; k++) { const a = k / 6 * 6.283 + 0.3; stud(m, [Math.cos(a) * 0.068, 0.205 + Math.sin(a) * 0.068, z + 0.064], [0, 0, 1], 0.0058, 'zinc'); }
  const wheels = [[0.232, 0.178, 0.032], [0, 0.212, 0.058], [-0.222, 0.16, 0.05], [0, 0, 0.086]];
  for (const [k, surface] of ['steel', 'blackSteel', 'machined'].entries()) {
    const [x, y, r] = wheels[k];
    m.use(surface).in(along([x, y, zb], [0, 0, 1]), () => m.lathe([[r * 0.8, -0.011], [r * 1.05, -0.011], [r, -0.009], [r, 0.009], [r * 1.05, 0.011], [r * 0.86, 0.011], [r * 0.8, 0.004], [r * 0.42, 0.004], [r * 0.36, 0.013], [0, 0.013]], 17));
    stud(m, [x, y, zb + 0.013], [0, 0, 1], r * 0.19);
  }
  m.use('blackSteel').in(along([0, 0, zb], [0, 0, 1]), () => m.lathe([[0.03, -0.05], [0.092, -0.046], [0.092, -0.014], [0.088, -0.012], [0.088, 0.011], [0.074, 0.011], [0.07, 0.002], [0.036, 0.002], [0.032, 0.012], [0, 0.012]], 24));
  bolt(m, [0, 0, zb + 0.012], [0, 0, 1], 0.012);
  belt(m, wheels, zb, 0.02);
  // Idler that wraps the belt, on its arm.
  m.use('cast').in(at(-0.112, 0.108, z + 0.074, 0, 0, 0.5), () => m.box(0.09, 0.034, 0.064, 0.006));
  m.use('gloss').in(along([-0.13, 0.1, zb], [0, 0, 1]), () => m.lathe([[0.024, -0.011], [0.024, 0.011], [0.016, 0.011], [0.013, 0.006], [0, 0.006]], 20));
  // Alternator on the left: finned case, dark slots, regulator plug and the thick cable behind.
  m.use('cast').in(along([0.232, 0.178, zb - 0.135], [0, 0, 1]), () => m.lathe([[0.04, 0], [0.058, 0.008], [0.063, 0.02], [0.063, 0.05], [0.067, 0.052], [0.067, 0.06], [0.063, 0.062], [0.063, 0.094], [0.05, 0.108], [0.02, 0.112], [0.02, 0.124]], 22));
  for (let k = 0; k < 12; k++) {
    const a = k / 12 * 6.283, spot = (r, back) => [0.232 + Math.cos(a) * r, 0.178 + Math.sin(a) * r, zb - back];
    m.use('shade').in(at(...spot(0.049, 0.03), Math.PI / 2, 0, 0).multiply(at(0, 0, 0, 0, -a)), () => block(m, 0.016, 0.0055, 0.006));
    m.in(at(...spot(0.0625, 0.057), 0, 0, a - Math.PI / 2), () => block(m, 0.007, 0.0012, 0.022));
  }
  m.use('cast').in(at(0.19, 0.236, zb - 0.062, 0, 0, 0.75), () => m.box(0.03, 0.05, 0.03, 0.005)); bolt(m, [0.203, 0.247, zb - 0.045], [0, 0, 1], 0.0068);
  // Compressor of the cooling on the right.
  m.use('cast').in(along([-0.222, 0.16, zb - 0.155], [0, 0, 1]), () => m.lathe([[0, 0], [0.05, 0], [0.056, 0.006], [0.056, 0.066], [0.06, 0.068], [0.06, 0.082], [0.054, 0.084], [0.054, 0.122], [0.04, 0.132], [0.02, 0.134], [0.02, 0.145]], 20));
  for (let k = 0; k < 5; k++) { const a = k / 5 * 6.283 + 0.4; stud(m, [-0.222 + Math.cos(a) * 0.05, 0.16 + Math.sin(a) * 0.05, zb - 0.033], [0, 0, 1], 0.005); }
  // Housing of the thermostat above the pump.
  const neck = [-0.068, 0.292, z + 0.07];
  m.use('cast').in(at(-0.05, 0.268, z + 0.05), () => m.box(0.075, 0.05, 0.056, 0.012));
  m.in(along(add(neck, [0, 0, -0.012]), [-0.25, 0.15, 1]), () => m.lathe([[0.034, 0], [0.034, 0.011], [0.024, 0.014], [0.021, 0.022], [0.021, 0.05]], 22));
  for (const s of [-1, 1]) bolt(m, add(neck, [s * 0.028, 0.008 * s, 0.002]), [-0.25, 0.15, 1], 0.0055, 'zinc');
  plug(m, [-0.026, 0.292, z + 0.05], [0.2, 1, 0], 0.75);
  return { top: add(neck, [-0.007, 0.004, 0.026]), low: [0.1, 0.13, z + 0.07] };
}

/** Flanges of the exhaust ports. */
function flanges(m) {
  banks(m, () => {
    for (const z of PORTS) m.use('steel').in(at(0.099, 0.272, z, 0, 0, -Math.PI / 2), () => block(m, 0.056, 0.0115, 0.082));
  });
}

/** Headers on both sides: four pipes that swing out and gather in one, coloured by the heat. */
function headers(m) {
  flanges(m);
  BANK.forEach((_, b) => m.in(new THREE.Matrix4().makeScale(b ? -1 : 1, 1, 1), () => {
    const dz = b ? -0.009 : 0.009, zc = 0.13, meet = [0.43, -0.075, zc];
    PORTS.forEach((p, i) => {
      const z = p + dz, a = onBank(0.108, 0.272, z), e = [i % 2 ? 1 : -1, i < 2 ? -1 : 1], end = add(meet, [e[0] * 0.0195, 0, e[1] * 0.0195]), far = 0.425 + (i % 2) * 0.026;
      m.use('hot').tube(bent([a, add(a, [0.05, -0.012, 0]), [far, 0.118 - i * 0.004, z - 0.012], [far + 0.012, 0.03, z + (zc - z) * 0.55], add(end, [0, 0.05, 0]), end], 0.045, 0.27), 0.0205, { radial: 10, tint: (t) => heatTint(0.04 + 0.92 * t ** 0.8) });
    });
    m.use('hot').tube([meet, add(meet, [0, -0.025, 0]), add(meet, [-0.006, -0.08, -0.012]), add(meet, [-0.03, -0.13, -0.05])], (t) => 0.043 - 0.012 * Math.min(1, t * 1.8), { radial: 16, tint: (t) => heatTint(0.86 - 0.75 * t) });
    // Oxygen sensor with its cable.
    m.use('steel').in(along([0.462, -0.09, zc], [1, 0.4, 0]), () => m.lathe([[0.011, -0.004], [0.011, 0.01], [0.007, 0.012], [0.007, 0.034], [0, 0.036]], 12));
    line(m, [[0.494, -0.077, zc], [0.512, -0.05, zc - 0.02], [0.505, 0.06, 0.03], [0.44, 0.2, -0.05]], 0.0032, 'rubber', 12);
  }));
}

/** A turbo in front of each bank on a cast log. @returns { inlet, outlet } of the left one: mouth of the compressor (to the front), end of its channel (down) */
function turbos(m) {
  flanges(m);
  const x = 0.402, y = 0.262, zt = 0.604, zc = 0.714, hot = (a, b) => (t) => heatTint(a + (b - a) * t), meet = [x - 0.046, y - 0.112, zt];
  let outlet;
  BANK.forEach((_, b) => m.in(new THREE.Matrix4().makeScale(b ? -1 : 1, 1, 1), () => {
    const dz = b ? -0.009 : 0.009, log = [0.384, 0.112];
    for (const p of PORTS) { const a = onBank(0.108, 0.272, p + dz); m.use('hot').tube(bent([a, add(a, [0.04, -0.004, 0]), [log[0], log[1], p + dz + 0.03]], 0.04, 0.4), 0.021, { radial: 9, tint: hot(0.12, 0.5) }); }
    m.use('hot').tube(bent([[...log, PORTS[0] + dz - 0.02], [...log, zt - 0.07], add(meet, [0, -0.012, 0]), meet], 0.05, 0.35), (t) => 0.024 + 0.007 * t, { radial: 11, caps: true, tint: hot(0.35, 0.95) });
    m.use('iron').in(at(meet[0] + 0.022, y - 0.1, zt), () => m.box(0.095, 0.022, 0.085, 0.006));
    for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) stud(m, [meet[0] + 0.022 + a * 0.036, y - 0.089, zt + c * 0.032], [0, 1, 0], 0.0078, 'zinc');
    snail(m, [x, y, zt], 'hot', { r0: 0.013, r1: 0.031, ring: 0.044, out: 0.062, tint: hot(0.25, 0.85), n: 18, radial: 12 });
    m.in(along([x, y, zt], [0, 0, -1]), () => { m.use('hot').lathe([[0.052, -0.03], [0.062, -0.02], [0.062, 0.014], [0.05, 0.026], [0.042, 0.034], [0.042, 0.046]], 20, hot(0.55, 0.8)); m.use('steel').lathe([[0.042, 0.04], [0.055, 0.042], [0.055, 0.05], [0.04, 0.052]], 18); });
    m.use('hot').tube(bent([[x, y, zt - 0.046], [x + 0.004, y, zt - 0.11], [x + 0.068, y - 0.07, zt - 0.17], [x + 0.068, -0.02, zt - 0.24], [x + 0.03, -0.18, zt - 0.34]], 0.06, 0.32), 0.036, { radial: 12, tint: (t) => heatTint(0.95 - 0.9 * t) });
    m.use('iron').in(along([x, y, zt + 0.028], [0, 0, 1]), () => m.lathe([[0.05, 0], [0.03, 0.012], [0.03, 0.045], [0.06, 0.058]], 18));
    line(m, [[x, y + 0.03, zt + 0.052], [x - 0.01, y + 0.056, zt + 0.048], [x - 0.07, y + 0.05, zt], [0.29, 0.17, LONG - 0.012]], 0.0055, 'braid', 10);
    const end = snail(m, [x, y, zc], 'polished', { r0: 0.011, r1: 0.028, ring: 0.056, out: 0.05, n: 20, radial: 13 });
    outlet ??= end;
    m.in(along([x, y, zc], [0, 0, 1]), () => {
      m.use('polished').lathe([[0.04, -0.03], [0.074, -0.03], [0.077, -0.026], [0.077, -0.02], [0.066, -0.016], [0.066, 0.006], [0.058, 0.018], [0.046, 0.026], [0.041, 0.034], [0.04, 0.062]], 23);
      for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283; stud(m, [Math.cos(a) * 0.071, -0.02, Math.sin(a) * 0.071], [0, 1, 0], 0.0044); }
    });
    // Wastegate can, its rod to the lever at the turbine.
    const can = [x + 0.058, y + 0.075, zc - 0.03];
    m.use('zinc').in(at(can[0] - 0.012, can[1] - 0.012, can[2] + 0.004), () => m.box(0.03, 0.004, 0.05, 0.001));
    m.in(along(can, [0, -0.06, -1]), () => { m.use('accent').lathe([[0, -0.03], [0.018, -0.029], [0.023, -0.024], [0.023, -0.004]], 16); m.use('machined').lathe([[0.027, -0.004], [0.027, 0.002], [0.021, 0.016], [0.0035, 0.023]], 16); m.lathe([[0.0035, 0.022], [0.0035, 0.1], [0, 0.1]], 7); });
    m.use('steel').in(at(can[0] - 0.006, can[1] - 0.02, zt - 0.004), () => m.box(0.022, 0.036, 0.006, 0.002));
  }));
  return { inlet: [x, y, zc + 0.062], outlet };
}

/** Rear edge of the opening at x, from its outline. */
function backOf(F, x) {
  for (let k = 1; k < F.half.length; k++) {
    const a = F.half[k - 1], b = F.half[k];
    if (b[1] < F.fire && b[0] < F.corner[0] + 1e-6 && a[0] >= x && b[0] <= x) return b[1] + (a[1] - b[1]) * (x - b[0]) / (a[0] - b[0] || 1);
  }
  return F.corner[1];
}

/**
 * Moulded cover that follows the bonnet, `drop` under the skin. cols: [x, z0, z1] from left to right, the same x twice makes a step in
 * its edge. The edge is turned down by `skirt`.
 */
function sheet(m, F, cols, drop, skirt, rows) {
  const n = new THREE.Vector3(), grid = cols.map(([x, z0, z1]) => Array.from({ length: rows + 1 }, (_, j) => { const z = z0 + (z1 - z0) * j / rows; return [x, F.top(x, z) - drop, z]; }));
  const ids = grid.map((r) => r.map(([x, y, z]) => { F.body.topNormal(x, z, n); return m.vert(x, y, z, n.x, n.y, n.z); }));
  for (let i = 0; i < cols.length - 1; i++) for (let j = 0; j < rows; j++) m.quad(ids[i][j], ids[i + 1][j], ids[i + 1][j + 1], ids[i][j + 1]);
  const L = grid.length - 1, edge = [...grid.map((r) => r[0]), ...grid[L].slice(1), ...grid.slice(0, L).reverse().map((r) => r[rows]), ...grid[0].slice(1, -1).reverse()].filter((p, i, all) => Math.hypot(...sub(p, all[(i + 1) % all.length])) > 1e-4);
  const N = edge.length, out = edge.map((_, i) => { const e = unit(sub(edge[(i + 1) % N], edge[(i + N - 1) % N])); return [-e[2], 0, e[0]]; });
  m.skin([[0, 0], [0.002, -0.0008], [0.0035, -0.0035], [0.004, -skirt]].map(([k, y]) => edge.map((p, i) => add(add(p, out[i], k), [0, y, 0]))), { turn: true });
}

/** Radiator as one sees it from above and behind: side tanks, top bar, shroud with two fans. w wide, from y0 to y1, its front at z. @returns where the hoses go */
function radiator(m, w, y0, y1, z) {
  const y = (y0 + y1) / 2, h = y1 - y0, d = 0.05, zs = z - d, R = Math.min(h, w * 0.46) * 0.46;
  m.both(() => m.use('polished').in(at(w / 2 - 0.022, y, z - d / 2), () => m.box(0.048, h, d, 0.012)));
  m.use('machined').in(at(0, y1 - 0.006, z - d / 2), () => m.box(w - 0.08, 0.014, d, 0.003));
  m.in(at(0, y, zs, -Math.PI / 2), () => m.use('trim').plate(pad(w * 0.9, h * 0.96, 0.02), 0.014, { holes: [-1, 1].map((s) => Array.from({ length: 24 }, (_, j) => { const a = j / 24 * Math.PI * 2; return [s * w * 0.225 + Math.cos(a) * R, Math.sin(a) * R]; })) }));
  for (const s of [-1, 1]) m.in(along([s * w * 0.225, y, zs - 0.01], [0, 0, -1]), () => {
    m.use('gloss').lathe([[R, 0.004], [R + 0.004, 0.018], [R - 0.002, 0.018]], 24);
    m.lathe([[0.042, 0], [0.042, 0.026], [0.036, 0.032], [0, 0.034]], 16);
    m.use('plastic'); for (let k = 0; k < 7; k++) m.in(new THREE.Matrix4().makeRotationY(k / 7 * Math.PI * 2), () => m.skin([0.036, R - 0.006].map((q, i) => { const c = 0.022 + 0.014 * i, t = 0.6 - i * 0.24; return [[q, 0.008 - c * Math.sin(t), -c], [q, 0.01, 0.002 * i], [q, 0.008 + c * Math.sin(t), c], [q, 0.006, 0]]; })));
  });
  return { left: [w / 2 - 0.022, y1 - 0.05, zs], right: [-w / 2 + 0.022, y1 - 0.05, zs], low: [w / 2 - 0.022, y0 + 0.05, zs] };
}

/** Tank of milky plastic, blown in one piece: its fluid shines through the lower part, a seam runs round it. Stands on the local origin. */
function tank(m, w, h, d, { fluid, level, top }) {
  const shape = pad(w, d, 0.03), y = h * level;
  m.use('tank', fluid).pillow(shape, [[0.016, 0], [0.004, 0.005], [0, 0.018], [0, y]]);
  m.use('tank', '#e6e3d2').pillow(shape, [[0, y], [0, h * 0.6], [-0.003, h * 0.6 + 0.001], [-0.003, h * 0.6 + 0.006], [0, h * 0.6 + 0.007], [0.001, h - 0.03], [0.007, h - 0.011], [0.026, h]]);
  m.in(at(0, h, 0), () => { m.use('tank', '#e6e3d2').lathe([[0.031, -0.003], [0.0255, 0.004], [0.0245, 0.013]], 22); lid(m, [0, 0.01, 0], [0, 1, 0], 0.027, top); });
  for (const k of [0.3, 0.75]) m.use('gloss').in(at(w * 0.2, h * k, d / 2 - 0.0004, Math.PI / 2), () => block(m, 0.024, 0.001, 0.0022));
}

export const brawler = {
  accent: '#e8590c',
  wideCore: true,

  /** @param {Mold} m @param {object} F bayFrame() @param {{ turbo: boolean, intake: 'stock'|'cold-air' }} parts */
  * build(m, F, { turbo: blown, intake: kind }) {
    // As high as the closed lid lets the intake and the coils.
    const z0 = F.fire + 0.1, [tx, ty, tz] = F.tower, v = new THREE.Vector3(), tilt = at(0, 0, z0, LEAN), cold = kind === 'cold-air';
    let y0 = Infinity;
    for (let z = 0; z <= LONG; z += LONG / 12) for (const [x, y] of [[0, 0.489], [0.06, 0.482], [0.115, 0.452], [0.33, 0.29]]) { v.set(x, y, z).applyMatrix4(tilt); y0 = Math.min(y0, F.roof(x, v.z) - 0.004 - v.y); }
    const E = at(0, y0, z0, LEAN), world = (p) => v.set(...p).applyMatrix4(E).toArray(), ahead = unit(sub(world([0, 0, 1]), world([0, 0, 0])));
    let mouth, water, feed;
    m.in(E, () => core(m));
    yield;
    m.in(E, () => ignition(m));
    yield;
    m.in(E, () => { mouth = intake(m); });
    yield;
    m.in(E, () => { water = front(m); });
    yield;
    m.in(E, () => { if (blown) feed = turbos(m); else headers(m); });
    yield;
    mouth = world(mouth);

    // Air box or open filter in the left front corner. From there a fat tube to the throttle, or a pipe to both turbos.
    const wBox = 0.215, dBox = 0.25, zBox = F.front - 0.155, xBox = F.side(zBox) - 0.052 - wBox / 2, foot = F.shelf(zBox) + 0.006, hBox = Math.min(0.34, F.roof(xBox, zBox + dBox / 2) - foot - 0.012);
    const zIn = blown ? world(feed.inlet)[2] + 0.062 : F.front - 0.195, r = blown ? PIPE : TUBE;
    const xIn = xBox - wBox / 2, inlet = [cold ? xIn + 0.035 : xIn - 0.004, blown ? world(feed.inlet)[1] : Math.min(mouth[1] - 0.006, F.roof(xBox + 0.07, zIn + 0.08) - 0.088), zIn];
    if (blown) {
      const l = world(feed.inlet), right = [-l[0], l[1], l[2]];
      duct(m, [right, [right[0], right[1], zIn], [l[0] * 0.5, inlet[1], zIn], inlet], PIPE, 0.058, { last: true });
      m.use('polished').tube([l, [l[0], l[1], zIn]], PIPE, { radial: 20 });
      sleeve(m, add(l, [0, 0, 0.014]), [0, 0, 1], PIPE);
    } else {
      const xb = inlet[0] - 0.1, way = bent([mouth, add(mouth, ahead, 0.03), [0, mouth[1] - 0.004, zIn], [xb, inlet[1], zIn], [xb + 0.012, inlet[1], zIn]], 0.125, 0.1), d = unit(sub(way[1], way[0]));
      m.use('steel', SILVER).tube(way, TUBE, { radial: 30 });
      m.use('rubber').in(along(add(mouth, ahead, 0.004), d), () => m.lathe([[TUBE, -0.014], [TUBE + 0.004, -0.013], [TUBE + 0.005, 0], [TUBE + 0.004, 0.036], [TUBE, 0.037]], 28));
      for (const k of [-0.004, 0.03]) clamp(m, add(mouth, ahead, k), d, TUBE + 0.005, 2.3);
      // Bellows between the tube and the box.
      const L = inlet[0] - xb, fold = (L - 0.036) / 4, rows = [[TUBE, -0.016], [TUBE + 0.006, -0.015], [TUBE + 0.006, 0.012]];
      for (let k = 0; k < 4; k++) { const y = 0.016 + k * fold; rows.push([TUBE + 0.005, y], [TUBE + 0.013, y + fold * 0.32], [TUBE + 0.013, y + fold * 0.62], [TUBE + 0.005, y + fold * 0.96]); }
      m.use('rubber').in(along([xb, inlet[1], zIn], [1, 0, 0]), () => m.lathe([...rows, [TUBE + 0.006, L - 0.018], [TUBE + 0.006, L + 0.004]], 30));
      for (const k of [-0.004, L - 0.008]) clamp(m, [xb + k, inlet[1], zIn], [1, 0, 0], TUBE + 0.006, 4.4);
      // Meter for the air with its plug.
      const p = [xb - 0.05, inlet[1], zIn];
      m.use('gloss').in(at(p[0] - 0.02, p[1] + TUBE - 0.003, p[2]), () => m.box(0.05, 0.012, 0.03, 0.003));
      plug(m, [p[0] - 0.02, p[1] + TUBE + 0.002, p[2] - 0.004], [0, 0.35, -1], 0.85);
    }
    if (cold) {
      coneFilter(m, add(inlet, [0.03, 0, 0]), [1, 0.02, 0.05], blown ? 0.062 : 0.075, Math.min(0.17, F.side(zIn) - 0.07 - inlet[0] - 0.03), { n: 30, seg: 24 });
      const xw = xIn + 0.012, zw = Math.max(zIn - 0.12, tz + 0.33), low = F.shelf(F.front) - 0.02;
      shieldWall(m, F, [xw, zw], [xw, F.front - 0.012], low, [zIn - zw, inlet[1], r + 0.012]);
      shieldWall(m, F, [F.side(zw) - 0.055, zw], [xw, zw], Math.max(low, F.shelf(zw) - 0.01), null, 6);
    } else {
      m.in(at(xBox, foot, zBox), () => airBox(m, wBox, hBox, dBox));
      m.use('plastic').in(along(add(inlet, [-0.004, 0, 0]), [1, 0, 0]), () => m.lathe([[r - 0.002, -0.02], [r + 0.0005, -0.02], [r + 0.0005, 0.0], [r + 0.017, 0.002], [r + 0.017, 0.014]], 28));
    }
    yield;

    // Radiator behind the nose and the wide moulded cover over it, with a gap for the catch of the lid.
    const zr = F.front - 0.012, top = Math.min(F.top(0.36, F.front), F.top(0, F.front)) - 0.08, cooler = radiator(m, 0.8, F.pan + 0.08, top, zr), xc = 0.56, cols = [];
    const edge = (x) => F.nose(x) - 0.05, rear = F.front - 0.085, gap = 0.072;
    for (let k = 0; k <= 34; k++) { const x = xc * (1 - k / 17); if (Math.abs(x) > gap + 0.004) cols.push([x, rear + 0.03 * ease((Math.abs(x) - 0.4) / 0.16), edge(x)]); }
    cols.splice(cols.findIndex(([x]) => x < 0), 0, [gap, rear, edge(gap)], ...[1, 0.5, 0, -0.5, -1].map((k) => [k * gap, rear, F.front + 0.016]), [-gap, rear, edge(gap)]);
    m.use('trim');
    sheet(m, F, cols, COVERED, 0.014, 5);
    const lie = (x, z, build) => m.in(along([x, F.top(x, z) - COVERED, z], F.body.topNormal(x, z, new THREE.Vector3()).toArray()), build);
    const pin = (x, z) => lie(x, z, () => m.use('gloss').lathe([[0.0108, -0.001], [0.0095, 0.003], [0, 0.0034]], 10));
    // Pressed rounds and beads, push pins along the edge.
    m.both(() => {
      lie(0.27, F.front + 0.018, () => m.use('trim').lathe([[0.043, -0.001], [0.041, 0.003], [0.037, 0.004], [0.034, 0.002], [0, 0.002]], 24));
      lie(0.47, F.front - 0.002, () => m.use('trim').lathe([[0.024, -0.001], [0.0225, 0.0025], [0.02, 0.0032], [0.018, 0.0015], [0, 0.0015]], 18));
      for (const [x, z] of [[0.13, F.front - 0.055], [0.37, F.front - 0.05], [0.13, edge(0.13) - 0.02], [0.38, edge(0.38) - 0.02], [0.53, F.front + 0.05]]) pin(x, z);
      m.use('trim'); for (let k = 0; k < 9; k++) { const x = 0.17 + k * 0.024; m.tube([0.07, 0.063, 0.035, 0.028].map((q) => [x, F.top(x, F.front - q) - COVERED - 0.0004, F.front - q]), (t) => (t % 1 ? 0.0048 : 0.001), { radial: 6 }); }
    });
    yield;

    // Water: from the thermostat to the upper corner of the radiator, from the lower one to the pump. With turbos the pipes to the throttle go down on the
    // right, so the hose goes left, between the pipe of the turbos and that of the throttle.
    const out = world(water.top), inTop = blown ? [cooler.left[0], cooler.left[1] - 0.01, cooler.left[2]] : [cooler.right[0], cooler.right[1] - 0.012, cooler.right[2]];
    const sideways = blown ? [0.03, 0.27].map((x, i) => [x, Math.min(inlet[1] + PIPE + 0.032, mouth[1] - PIPE - 0.034), zIn - 0.085 + i * 0.1]) : [add(out, [-0.05, 0.022, 0.07]), [inTop[0] + 0.05, inTop[1] + 0.006, inTop[2] - 0.12]];
    hose(m, [out, add(out, [-0.008, 0.006, 0.026]), ...sideways, add(inTop, [0, 0, -0.012])], 0.0225, { radial: 13, n: 18 });
    const from = world(water.low);
    hose(m, [from, add(from, [0.05, -0.03, 0.06]), add(cooler.low, [-0.02, 0.03, -0.1]), add(cooler.low, [0, 0, -0.012])], 0.0215, { radial: 9, n: 10, clamps: false });
    for (const p of [inTop, cooler.low]) m.use('polished').in(along(add(p, [0, 0, 0.012]), [0, 0, -1]), () => m.lathe([[0.0195, 0], [0.0195, 0.045]], 18));
    if (blown) {
      // Down past the radiator to the cooler in the nose on both sides, back up on the right to the throttle, with the blow-off valve.
      const o = world(feed.outlet), side = F.inner - 0.117, y1 = F.pan + 0.13, y2 = y1 + 0.115, end = F.front + 0.02;
      m.both(() => duct(m, [add(o, [0, -0.002, 0]), [o[0] + 0.004, o[1] - 0.1, o[2] + 0.004], [side, y1, o[2] + 0.1], [side, y1, end]], 0.0285, 0.065, { radial: 11, step: 0.35 }));
      const zx = F.front - 0.17, xr = -cooler.left[0] + 0.02, yr = mouth[1] - 0.004;
      duct(m, [mouth, [0, yr, zx], [xr, yr, zx], [xr, y2, zx], [-side, y2, zx + 0.01], [-side, y2, end]], PIPE, 0.062);
      const p = [xr * 0.52, yr, zx], lift = unit([-0.25, 0.12, -1]);
      blowOff(m, p, lift, { seg: 18, screws: 0 });
      line(m, [add(p, lift, 0.112), add(p, lift, 0.13), world([-0.19, 0.34, LONG + 0.1]), world([-0.1, 0.4, LONG])], 0.0036, 'rubber', 16);
    }
    yield;

    // Right front corner: battery on a raised tray, behind it the big fuse box, on the hump of the wheel house.
    const zb = F.front - 0.165, wb = 0.205, xb = F.side(zb + 0.08) - 0.08 - wb / 2, hb = 0.18, yb = Math.min(F.shelf(zb) + 0.12, F.roof(xb, zb + 0.09) - hb - 0.055);
    m.use('blackSteel').in(at(-xb, yb - 0.014, zb), () => m.plate(pad(wb + 0.05, 0.185, 0.014), 0.012, { b: 0.003, under: true }));
    for (const z of [-0.06, 0.06]) m.in(at(-xb - 0.075, (yb + F.shelf(zb)) / 2 - 0.01, zb + z), () => m.box(0.03, yb - F.shelf(zb), 0.03, 0.004));
    m.in(at(-xb, yb, zb), () => battery(m, wb, hb, 0.145));
    const plus = [-xb + wb * 0.37, yb + hb + 0.01, zb - 0.04], minus = [-xb - wb * 0.37, yb + hb + 0.006, zb - 0.04];
    m.use('red').in(at(...plus), () => { m.box(0.044, 0.024, 0.056, 0.007); m.in(at(0, 0, -0.034), () => m.box(0.02, 0.018, 0.028, 0.005)); });
    const zf = tz + 0.305, wf = 0.165, df = 0.2, xf = F.side(zf + df / 2) - 0.056 - wf / 2, yf = F.shelf(zf - df / 2) + 0.006, hf = Math.min(0.1, F.roof(xf, zf + df / 2) - yf - 0.012);
    m.use('plastic').in(at(-xf - 0.004, F.shelf(zf + df / 2) + 0.03, zf + 0.012), () => m.plate(pad(wf * 0.8, df * 0.82, 0.02), yf - F.shelf(zf + df / 2) - 0.03, { b: 0.001 }));
    m.in(at(-xf, yf, zf), () => fuseBox(m, wf, hf, df));
    // Thick cable from the battery into the fuse box, earth to the wing.
    line(m, [add(plus, [0, 0, -0.045]), add(plus, [0.004, -0.004, -0.075]), [-xf + wf / 2 + 0.02, yf + 0.03, zf + df / 2 + 0.01], [-xf + wf / 2 + 0.018, yf + 0.03, zf + 0.05], [-xf + wf / 2 - 0.002, yf + 0.034, zf + 0.035]], 0.0065, 'red', 22);
    line(m, [add(minus, [0, 0.004, -0.02]), add(minus, [-0.004, 0.004, -0.045]), add(minus, [-0.02, -0.05, -0.06]), [-F.side(zb - 0.08) + 0.046, yb + 0.05, zb - 0.09]], 0.006, 'gloss', 14);
    yield;

    // Tanks: coolant on the left hump in front of the tower, washer water behind the right one.
    const stand = (x, z, w, d, high, look) => { // on a bracket that evens out the slope of the shelf
      const lo = Math.min(F.shelf(z - d / 2), F.shelf(z + d / 2)), y = Math.max(F.shelf(z - d / 2), F.shelf(z), F.shelf(z + d / 2)) + 0.004, h = Math.min(high, F.roof(x, z + d / 2) - y - 0.036);
      m.use('body').in(at(x, (lo + y) / 2 - 0.004, z), () => m.box(w * 0.8, y - lo + 0.004, d * 0.86, 0.004));
      m.in(at(x, y, z), () => tank(m, w, h, d, look));
      return [x, y + h, z];
    };
    const zc = tz + 0.2, wc = 0.12, dc = 0.13, coolant = stand(F.side(zc + dc / 2) - 0.056 - wc / 2, zc, wc, dc, 0.16, { fluid: '#d9793a', level: 0.5, top: 'plastic' });
    const zq = tz - 0.215, wq = 0.115, washer = stand(-(F.side(zq + 0.06) - 0.056 - wq / 2), zq, wq, 0.12, 0.17, { fluid: '#a9c8d8', level: 0.55, top: 'blue' });
    // Overflow hose to the radiator: over the edge of the shelf and along the wing, below the air box or the shield.
    const yo = F.pan + 0.215, xo = F.inner - 0.012;
    line(m, [add(coolant, [-0.02, -0.02, dc / 2]), add(coolant, [-0.045, -0.02, dc / 2 + 0.03]), [xo, F.shelf(zc + 0.1) - 0.01, zc + 0.11], [xo, yo, zc + 0.19], [xo, yo, F.front - 0.16],
      [cooler.left[0], yo, zr - 0.09], [cooler.left[0], yo, zr - 0.04]], 0.0055, 'rubber', 26);
    line(m, [add(washer, [0.03, -0.1, 0.06]), add(washer, [0.05, -0.09, 0.075]), [-F.inner - 0.006, F.shelf(tz - 0.1) + 0.006, tz - 0.12]], 0.0036, 'rubber', 10);

    // Brake booster on the driver's side with its hose from the intake, a small tank for the clutch beside it.
    const xk = 0.445, yk = Math.min(F.roof(0.41, F.fire + 0.16) - 0.145, y0 + 0.36);
    booster(m, [xk, yk, F.fire], 0.102, { seg: 20, top: lid });
    hose(m, [[xk - 0.05, yk + 0.05, F.fire + 0.075], [xk - 0.085, yk + 0.085, F.fire + 0.075], [0.23, y0 + 0.42, F.fire + 0.045], [0.12, y0 + 0.42, F.fire + 0.05], world([0.085, 0.42, 0.03])], 0.0085, { n: 14, radial: 8, clamps: false });
    const jar = [Math.min(xk + 0.165, F.side(F.fire + 0.05) - 0.09), yk + 0.04, F.fire + 0.045];
    m.use('tank', '#e2dcc2').in(at(...jar), () => m.lathe([[0.014, -0.03], [0.023, -0.024], [0.025, 0], [0.025, 0.028], [0.02, 0.032]], 20));
    m.use('tank', '#b98a2e').in(at(...jar), () => m.lathe([[0.0252, -0.012], [0.0254, 0.004], [0.0252, 0.005]], 20));
    lid(m, add(jar, [0, 0.03, 0]), [0, 1, 0], 0.024, 'plastic');
    m.use('zinc').in(at(jar[0], jar[1] - 0.012, F.fire + 0.01), () => m.box(0.036, 0.03, 0.022, 0.002));
    line(m, [add(jar, [0, -0.028, 0]), add(jar, [-0.004, -0.06, 0.002]), add(jar, [-0.014, -0.085, -0.012]), add(jar, [-0.02, -0.09, -0.044])], 0.0045, 'rubber', 10);
    yield;

    // Black cover over the scuttle behind the engine, with slots for the air of the cabin; under its lip the looms and heater hoses.
    const back = [], xs = F.corner[0] - 0.095;
    for (let k = 0; k <= 26; k++) { const x = xs * (1 - k / 13); back.push([x, backOf(F, Math.abs(x)) + 0.05, F.fire + 0.012]); }
    m.use('trim');
    sheet(m, F, back, COVERED, 0.026, 5);
    m.both(() => { for (let k = 0; k < 17; k++) { const x = 0.23 + k * 0.014, z = (backOf(F, x) + F.fire) / 2 + 0.02; lie(x, z, () => m.use('shade').in(at(0, -0.0006, 0), () => block(m, 0.0068, 0.0012, 0.1))); } });
    m.both(() => { for (const x of [0.12, 0.34, 0.52]) pin(x, F.fire - 0.012); });
    const yw = F.top(0.4, F.fire) - 0.125;
    for (const k of [0, 1]) hose(m, [[-0.23 - k * 0.055, yw - 0.02, F.fire], [-0.23 - k * 0.055, yw - 0.02, F.fire + 0.03], [-0.225 - k * 0.055, yw - 0.07, F.fire + 0.05], [-0.2 - k * 0.05, yw - 0.2, F.fire + 0.06], [-0.2 - k * 0.05, yw - 0.32, F.fire + 0.06]], 0.0105, { radial: 8, n: 9, clamps: false });
    const zf0 = F.fire + 0.014;
    loom(m, [[xk + 0.16, yw - 0.13, F.fire - 0.002], [xk + 0.15, yw - 0.1, zf0 + 0.006], [xk + 0.02, yw + 0.035, zf0], [0.25, yw + 0.04, zf0], [0, yw + 0.045, zf0], [-0.3, yw + 0.04, zf0], [-0.5, yw + 0.01, zf0 + 0.006],
      [-F.inner + 0.035, F.shelf(zq) + 0.01, zq - 0.05], [-F.inner + 0.03, F.shelf(zq) - 0.04, zq - 0.042], [-F.inner - 0.006, F.shelf(zq) - 0.05, zq - 0.04]], 0.0105, 24);
    for (const s of [1, -1]) loom(m, [[s * 0.24, yw + 0.04, F.fire + 0.016], [s * 0.26, yw + 0.02, F.fire + 0.04], world([s * 0.258, 0.35, -0.03]), world([s * 0.2575, 0.334, 0])], 0.006, 9);
    // From the fuse box into the right wing in front of the tower; rubber grommets where a loom goes through sheet metal.
    const grommet = (p, dir) => m.use('rubber').in(along(p, dir), () => m.lathe([[0.019, -0.002], [0.018, 0.004], [0.0105, 0.007], [0.008, 0.009]], 14)), hole = [-F.inner, F.shelf(tz) - 0.085, tz + 0.145];
    loom(m, [[-xf + wf / 2 - 0.01, yf + 0.02, zf - 0.03], [-xf + wf / 2 + 0.03, yf + 0.012, zf - 0.05], add(hole, [0.04, 0.03, 0.02]), add(hole, [-0.004, 0, 0])], 0.0085, 11);
    grommet(hole, [1, 0, 0]); grommet([xk + 0.16, yw - 0.13, F.fire], [0, 0, 1]); grommet([-F.inner - 0.004, F.shelf(zq) - 0.05, zq - 0.04], [1, 0, 0]);
    m.in(at(-0.49, yw - 0.06, F.fire + 0.001, Math.PI / 2), () => m.sticker('vin', 0.085, 0.034));
    yield;

    // Brace: a silver tube from tower to tower, bent back round the intake, on brackets with turned caps.
    const rb = 0.018, zs = F.fire + 0.052, yBar = F.roof(0.305, zs) - rb - 0.004, xEnd = tx - 0.1, foot0 = [xEnd, Math.min(ty + 0.036, F.roof(xEnd + 0.03, tz) - rb - 0.008), tz - 0.03], bar = bent([foot0, [0.305, yBar, zs], [-0.305, yBar, zs], [-foot0[0], foot0[1], foot0[2]]], 0.09, 0.18);
    m.use('steel', SILVER).tube(bar, rb, { radial: 16 });
    m.in(at(0, yBar + rb * 0.4, zs + rb * 0.93, Math.PI / 2 - 0.45), () => {
      m.use('machined').in(at(0, -0.002, 0), () => m.box(0.176, 0.004, 0.028, 0.001));
      m.in(at(0, 0.0005, 0), () => m.sticker('brawler', 0.166, 0.0228));
      for (const s of [-1, 1]) stud(m, [s * 0.0845, 0, 0], [0, 1, 0], 0.003);
    });
    m.both(() => {
      m.use('machined').in(at(tx, ty + 0.001, tz), () => m.plate(rounded([[-0.112, -0.056], [-0.03, -0.068], [0.06, -0.03], [0.06, 0.034], [-0.02, 0.066], [-0.112, -0.004]], 0.03, 4), 0.007, { b: 0.002 }));
      // The end of the tube sits in a turned sleeve on an upright web.
      m.use('machined').in(along(foot0, sub(bar[1], foot0)), () => m.lathe([[0, -0.016], [rb + 0.002, -0.016], [rb + 0.005, -0.013], [rb + 0.005, 0.026], [rb - 0.001, 0.03]], 18));
      m.use('satin').in(at(foot0[0], ty - 0.016, foot0[2], 0, Math.atan2(foot0[2] - bar[1][2], bar[1][0] - foot0[0])), () => m.box(0.05, 0.05, 0.012, 0.002));
      m.use('machined').in(at(tx, ty + 0.007, tz), () => m.lathe([[0.035, 0], [0.035, 0.007], [0.032, 0.009], [0.031, 0.016], [0.022, 0.017], [0.021, 0.0145], [0, 0.0145]], 24));
      for (const a of [1.2, 3.6, 5.4]) bolt(m, [tx + Math.cos(a) * 0.05, ty + 0.007, tz + Math.sin(a) * 0.05], [0, 1, 0], 0.0072);
      // What shows of the floor: legs of the frame, mounts of the engine.
      m.use('body').in(at(F.inner - 0.042, F.pan + 0.13, (F.fire + F.front) / 2), () => m.box(0.08, 0.1, F.front - F.fire - 0.004, 0.012));
      m.use('blackSteel').in(at(0.32, F.pan + 0.12, z0 + 0.27, 0, 0, 0.2), () => m.box(0.4, 0.04, 0.08, 0.006));
    });
    // Anti-roll bar: held by two clamps on the legs, its arms go down through them.
    const xl = F.inner - 0.05, yl = F.pan + 0.198, arm = [[xl, yl - 0.05, tz + 0.19], [xl, yl, tz + 0.22], [xl, yl, tz + 0.4]];
    m.use('blackSteel').tube(bent([...arm, ...arm.map(([x, y, z]) => [-x, y, z]).reverse()], 0.05), 0.0125, { radial: 10 });
    m.both(() => m.use('rubber').in(at(xl, yl - 0.019, tz + 0.3), () => block(m, 0.044, 0.038, 0.034)));
  },
};
