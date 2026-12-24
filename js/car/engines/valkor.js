// Engine of the Valkor: a modern straight six standing lengthwise with two turbos, nearly all of it under a big black cover in two
// parts. A flat black brace runs in a V from the strut towers to the front frame, a bar from tower to tower between the parts of the
// cover. Two air boxes with ribbed hoses stand in the front corners. Bigger turbos take the outer half of the front cover away and
// show themselves, their pipes and the coils. Laid out from the bay (frame of js/car/engineBay.js), so it moves with the car's shape.
import * as THREE from 'three';
import {
  add, along, at, belt, bent, blowOff, bolt, bolts, booster, braided, cap, clamp, coneFilter, heatTint, hose, leanLine, loom,
  mix, pad, plug, rounded, screw, snail, soft, sub, unit,
} from './parts.js';

const LONG = 0.7;                       // m: from the rear edge of the rear cover to the tip of the front one
const SPLIT = [0.208, 0.256];           // m: rear cover ends, front cover begins; the bar runs between them
const PORTS = [0, 1, 2, 3, 4, 5].map((i) => 0.075 + i * 0.098);
const MID = -0.075;                     // m: the engine stands to the right of the middle
const FIELD = -0.014;                   // m: ground of the covers under their raised edge
const HOSE = 0.043, PIPE = 0.034;       // m: radius of the ribbed hoses, of the big air pipes
const GREY = '#404347', DARK = '#232528';

/** Flat face through points in one plane, turned towards `way`. */
function facet(m, pts, way) {
  const [ax, ay, az] = sub(pts[1], pts[0]), [bx, by, bz] = sub(pts[2], pts[0]);
  let n = unit([ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx]);
  const turned = n[0] * way[0] + n[1] * way[1] + n[2] * way[2] < 0;
  if (turned) n = n.map((v) => -v);
  const id = pts.map((p) => m.vert(...p, ...n));
  for (let i = 2; i < id.length; i++) if (turned) m.tri(id[0], id[i], id[i - 1]); else m.tri(id[0], id[i - 1], id[i]);
}

/** The outline [x, z], counter-clockwise, moved inwards by k, at height y. */
function inset(p, k, y) {
  const N = p.length;
  return p.map((q, i) => { const a = p[(i + N - 1) % N], b = p[(i + 1) % N], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [q[0] - (b[1] - a[1]) / l * k, y, q[1] + (b[0] - a[0]) / l * k]; });
}

// --- Lettering ------------------------------------------------------------------------------------------------------------

/** Letters as outlines [right, up] in a height of 1: [width, plates, holes of the first plate]. */
const LETTERS = {
  V: [0.84, [[[0, 1], [0.21, 1], [0.42, 0.3], [0.63, 1], [0.84, 1], [0.53, 0], [0.31, 0]]]],
  A: [0.84, [[[0, 0], [0.31, 1], [0.53, 1], [0.84, 0], [0.63, 0], [0.42, 0.7], [0.21, 0]], [[0.3, 0.17], [0.54, 0.17], [0.49, 0.33], [0.35, 0.33]]]],
  L: [0.6, [[[0, 0], [0, 1], [0.19, 1], [0.19, 0.19], [0.6, 0.19], [0.6, 0]]]],
  K: [0.8, [[[0, 0], [0, 1], [0.19, 1], [0.19, 0]], [[0.23, 0.5], [0.55, 1], [0.8, 1], [0.47, 0.5], [0.8, 0], [0.55, 0]]]],
  O: [0.8, [[[0, 0.17], [0, 0.83], [0.17, 1], [0.63, 1], [0.8, 0.83], [0.8, 0.17], [0.63, 0], [0.17, 0]]], [[[0.19, 0.26], [0.19, 0.74], [0.26, 0.81], [0.54, 0.81], [0.61, 0.74], [0.61, 0.26], [0.54, 0.19], [0.26, 0.19]]]],
  R: [0.77, [[[0, 0], [0, 1], [0.58, 1], [0.74, 0.84], [0.74, 0.53], [0.6, 0.38], [0.77, 0], [0.55, 0], [0.4, 0.34], [0.19, 0.34], [0.19, 0]]], [[[0.19, 0.52], [0.19, 0.82], [0.49, 0.82], [0.55, 0.76], [0.55, 0.58], [0.49, 0.52]]]],
};

/** Raised letters, `high` tall and `deep` thick, lying in the local xz plane around the origin, read from +z. */
function lettering(m, word, high, deep) {
  const gap = 0.2, all = [...word], wide = all.reduce((s, c) => s + LETTERS[c][0] + gap, -gap);
  let x = -wide / 2;
  for (const c of all) {
    const [w, plates, holes = []] = LETTERS[c], put = (p) => p.map(([u, v]) => [(x + u) * high, (0.5 - v) * high]);
    plates.forEach((p, i) => m.plate(put(p), deep, { b: 0.0003, holes: i ? [] : holes.map(put) }));
    x += w + gap;
  }
}

// --- The covers -----------------------------------------------------------------------------------------------------------

/** One part of the cover on an outline [x, z]: dark skirt, wide raised grey edge, sunk black field at y = FIELD. */
function shellOf(m, outline, skirt = 0.13, edge = 0.03) {
  const area = outline.reduce((s, q, i) => { const r = outline[(i + 1) % outline.length]; return s + q[0] * r[1] - r[0] * q[1]; }, 0), p = area > 0 ? outline : [...outline].reverse();
  const rings = (rows, caps = false) => m.skin(rows.map(([k, y]) => inset(p, k, y)), { turn: true, caps: [false, caps] });
  m.use('trim'); rings([[-0.004, -skirt], [0, -0.05], [0, -0.032]]);
  m.use('trim', GREY); rings([[0, -0.032], [0.0015, -0.028], [0.004, -0.0245], [edge - 0.006, -0.003], [edge - 0.002, -0.0006], [edge + 0.003, 0]]);
  rings([[edge + 0.003, 0], [edge + 0.0055, -0.0025], [edge + 0.0085, FIELD]]);
  m.use('trim'); rings([[edge + 0.0084, FIELD - 0.004], [edge + 0.0085, FIELD]], true); // the last step upright: the lid of a skin faces along it
}

/** Slanted louvres in a column: slats that rise towards the front, each over a dark slot. x: [right, left], z: [rear, front]. */
function louvres(m, [x0, x1], [z0, z1], n, slant = 0.016) {
  const pitch = (z1 - z0) / n, top = -0.0012;
  for (let i = 0; i < n; i++) {
    const a = z0 + i * pitch, b = a + pitch * 0.6, c = a + pitch * 0.96, P = (x, y, z) => [x, y, z + slant * (x - x0) / (x1 - x0)], in0 = x0 + 0.004, in1 = x1 - 0.004;
    m.use('trim', '#3a3d41'); facet(m, [P(x0, FIELD, a), P(x1, FIELD, a), P(in1, top, b), P(in0, top, b)], [0, 1, 0]);
    m.use('trim', '#5d6165'); facet(m, [P(in0, top, b), P(in1, top, b), P(in1, top - 0.0012, b + 0.0035), P(in0, top - 0.0012, b + 0.0035)], [0, 1, 0]);
    m.use('trim', DARK); for (const [x, q, s] of [[x0, in0, -1], [x1, in1, 1]]) facet(m, [P(x, FIELD, a), P(q, top, b), P(q, top - 0.0012, b + 0.0035), P(x, FIELD, c)], [s, 0.3, 0]);
    m.use('shade'); facet(m, [P(in0, top - 0.0012, b + 0.0035), P(in1, top - 0.0012, b + 0.0035), P(x1, FIELD + 0.0003, c), P(x0, FIELD + 0.0003, c)], [0, 1, 1]);
  }
}

/** The black cover, local space: y = 0 its highest plane, z = 0 its rear edge, x = 0 the middle of the engine. */
function covers(m, blown) {
  const [r1, f0] = SPLIT;
  // Rear part, behind the bar.
  shellOf(m, rounded([[-0.195, 0.03], [-0.165, 0], [0.12, 0], [0.205, 0.075], [0.205, r1], [-0.195, r1]], 0.034, 4), 0.13, 0.024);
  louvres(m, [-0.158, -0.058], [0.036, 0.158], 3, 0.012);
  m.use('trim', DARK).in(at(0.062, FIELD, 0), () => m.pillow(rounded([[-0.09, 0.036], [0.045, 0.036], [0.1, 0.09], [0.1, 0.168], [-0.055, 0.168]], 0.02, 3), [[0, 0], [0.002, 0.007], [0.008, 0.0115], [0.014, 0.012]]));
  // Front part, narrow towards the nose; with bigger turbos only the half with the name.
  const x0 = blown ? -0.083 : -0.21;
  shellOf(m, rounded(blown ? [[x0, f0], [0.21, f0], [0.21, 0.615], [0.125, LONG], [-0.015, LONG], [x0, 0.625]] : [[x0, f0], [0.21, f0], [0.21, 0.615], [0.125, LONG], [-0.06, LONG], [x0, 0.545]], 0.045, 5));
  if (!blown) louvres(m, [-0.164, -0.056], [f0 + 0.045, f0 + 0.245], 4);
  // Flat panel that widens to the front, the name in relief along it, a chevron at its foot.
  m.use('trim', '#0f1012').in(at(0, FIELD, 0), () => m.plate(rounded([[-0.012, f0 + 0.043], [0.092, f0 + 0.043], [0.158, 0.603], [0.108, 0.655], [0.0, 0.655], [-0.036, 0.6]], 0.012, 3), 0.005, { b: 0.0015 }));
  m.use('satin').in(at(0.045, FIELD + 0.0048, 0.436, 0, Math.PI / 2), () => lettering(m, 'VALKOR', 0.042, 0.0026));
  const V = (x, z, w, h, t) => [[x - w, z - h], [x - w + t, z - h], [x, z + h * 0.45], [x + w - t, z - h], [x + w, z - h], [x, z + h]];
  m.use('accent').in(at(0, FIELD + 0.0048, 0), () => m.plate(V(0.057, 0.622, 0.034, 0.018, 0.017), 0.003, { b: 0.0006 }));
  for (const [x, z] of [[0.186, f0 + 0.035], [0.186, 0.59]]) screw(m, [x, -0.0035, z], [0, 1, 0], 0.006, 'blackSteel');
}

/** Block, head, front with its belt. */
function core(m, blown) {
  m.use('castDark').in(at(0, -0.4, LONG / 2 - 0.02), () => m.box(0.3, 0.32, LONG - 0.09, 0.012));
  m.use('cast').in(at(0, -0.19, LONG / 2 - 0.02), () => m.box(0.34, 0.13, LONG - 0.08, 0.01));
  m.use('plastic').in(at(0, -0.1, LONG / 2 - 0.03), () => m.box(0.35, 0.06, LONG - 0.11, 0.014));
  const z = LONG - 0.055;
  m.in(at(0, 0, z, Math.PI / 2), () => m.use('castDark').plate(rounded([[-0.16, 0.1], [0.16, 0.1], [0.15, 0.32], [0.09, 0.52], [-0.09, 0.52], [-0.15, 0.32]], 0.04, 4), 0.014, { b: 0.003 }));
  const zb = z + 0.05, wheels = [[0.15, -0.24, 0.036], [0.02, -0.2, 0.05], [-0.14, -0.25, 0.034], [0, -0.44, 0.07]];
  wheels.forEach(([x, y, r], i) => m.use(i === 1 ? 'machined' : i === 3 ? 'blackSteel' : 'steel').in(along([x, y, zb], [0, 0, 1]), () => m.lathe([[r, -0.011], [r * 1.05, -0.011], [r * 1.05, 0.011], [r * 0.86, 0.011], [r * 0.8, 0.004], [r * 0.4, 0.004], [r * 0.36, 0.013], [0, 0.013]], 18))); // plain: they lie in the dark under the brace
  belt(m, wheels, zb, 0.02);
  m.use('cast').in(along([0.15, -0.24, zb - 0.12], [0, 0, 1]), () => m.lathe([[0.04, 0], [0.056, 0.01], [0.058, 0.05], [0.062, 0.052], [0.062, 0.06], [0.056, 0.064], [0.05, 0.1], [0.018, 0.108], [0.018, 0.114]], 22));
  if (!blown) return;
  // Where the half of the cover is gone: the head cover with a coil and its lead over each cylinder.
  m.use('wrinkleBlack').in(at(-0.133, -0.088, 0), () => m.pillow(pad(0.09, 0.4, 0.022, 0, 0.445), [[0, 0], [0.001, 0.034], [0.004, 0.042], [0.011, 0.046]]));
  for (const q of PORTS.slice(2)) {
    const p = [-0.133, -0.043, q];
    m.use('gloss').in(at(...p), () => m.box(0.04, 0.012, 0.034, 0.003));
    m.use('accent').in(at(p[0] - 0.004, p[1] + 0.012, p[2]), () => m.box(0.026, 0.014, 0.024, 0.004));
    screw(m, [p[0] + 0.026, p[1] + 0.002, p[2] + 0.012], [0, 1, 0], 0.0045, 'steel');
    leanLine(m, [[p[0] - 0.014, p[1] + 0.013, q], [p[0] - 0.034, p[1] + 0.013, q - 0.004], [p[0] - 0.045, p[1] - 0.004, q - 0.02]], 0.0036, 'accent', 8);
  }
  loom(m, [[-0.182, -0.05, 0.27], [-0.182, -0.047, 0.4], [-0.182, -0.047, 0.52], [-0.178, -0.06, 0.63]], 0.0062, 16);
}

/** Moulded intake on the left of the head: six swellings under a net of ribs. @returns the mouth at its front, open to the front */
function manifold(m) {
  const z0 = 0.05, z1 = 0.6, Z = 48, side = [[0.165, -0.115], [0.195, -0.082], [0.24, -0.068], [0.29, -0.074], [0.33, -0.1], [0.352, -0.145], [0.355, -0.21], [0.335, -0.27], [0.27, -0.31]];
  const swell = (z) => Math.abs(Math.sin(Math.PI * (z - z0) / (z1 - z0) * 6)) ** 0.6, out = (k, z, lift = 0) => {
    const [x, y] = side[k], q = 0.004 + 0.012 * swell(z) * Math.sin(Math.PI * k / (side.length - 1)) + lift, l = Math.hypot(x - 0.25, y + 0.19);
    return [x + (x - 0.25) / l * q, y + (y + 0.19) / l * q, z];
  };
  m.use('plastic').skin(side.map((_, k) => Array.from({ length: Z + 1 }, (_, i) => out(k, z0 + (z1 - z0) * i / Z))), { closed: false });
  for (const [z, w] of [[z0, -1], [z1, 1]]) facet(m, side.map((_, k) => out(k, z)), [0, 0, w]);
  m.use('trim', '#2b2d30');
  for (let k = 1; k < 8; k++) m.tube(Array.from({ length: 25 }, (_, i) => out(k, z0 + 0.004 + (z1 - z0 - 0.008) * i / 24, 0.0012)), 0.0032, { radial: 5 });
  for (let i = 0; i < 25; i++) { const z = z0 + 0.012 + (z1 - z0 - 0.024) * i / 24; m.tube(side.slice(0, 8).map((_, k) => out(k, z, 0.0012)), 0.0032, { radial: 5 }); }
  // Injectors between it and the cover with their loom, throttle in front.
  for (const z of PORTS.slice(2)) plug(m, [0.216, -0.066, z - 0.03], [-0.5, 1, 0], 0.7);
  loom(m, [[0.225, -0.045, 0.22], [0.222, -0.045, 0.4], [0.226, -0.05, 0.56], [0.2, -0.1, 0.64]], 0.0055, 16);
  const mouth = [0.27, -0.165, z1 + 0.06];
  m.in(along([mouth[0], mouth[1], z1 - 0.004], [0, 0, 1]), () => { m.use('castDark').lathe([[0.056, 0], [0.056, 0.014], [0.044, 0.016], [0.044, 0.05]], 26); m.use('machined').lathe([[0.044, 0.044], [0.047, 0.046], [0.047, 0.058], [0.04, 0.064], [0.034, 0.064], [0.034, 0.03]], 26); });
  for (let k = 0; k < 4; k++) { const a = (k + 0.5) / 4 * 6.283; bolt(m, [mouth[0] + Math.cos(a) * 0.05, mouth[1] + Math.sin(a) * 0.05, z1 + 0.01], [0, 0, 1], 0.005); }
  m.use('plastic').in(at(mouth[0] + 0.05, mouth[1] + 0.012, z1 + 0.03), () => m.box(0.03, 0.04, 0.034, 0.005));
  return mouth;
}

/** Ribbed rubber hose through points. */
function ribbed(m, pts, r, ribs, radial = 16) {
  const line = soft(pts, ribs * 4);
  m.use('rubber').tube(line, (t) => r + 0.0034 * Math.cos(t * ribs * Math.PI * 2), { radial });
  return line;
}

/** Shields over the small turbos of the stock engine, deep on its right side: dark sheet with beads. */
function shields(m) {
  const row = [[-0.175, -0.13], [-0.21, -0.105], [-0.255, -0.103], [-0.295, -0.13], [-0.315, -0.18], [-0.318, -0.27]];
  for (const [z0, z1] of [[0.15, 0.36], [0.39, 0.585]]) {
    m.use('blackSteel').skin(row.map(([x, y], k) => Array.from({ length: 13 }, (_, i) => { const v = i / 12, bead = 0.004 * Math.max(0, Math.cos(v * 6 * Math.PI)) ** 3 * Math.sin(Math.PI * k / 5); return [x - bead, y + bead, z0 + (z1 - z0) * v]; })), { closed: false });
    for (const z of [z0, z1]) m.tube(row.map(([x, y]) => [x, y, z]), 0.003, { radial: 6 });
    for (const z of [z0 + 0.03, z1 - 0.03]) bolt(m, [-0.232, -0.1, z], [0, 1, 0], 0.0065);
  }
}

/** Big turbo in its own space: turbine at the origin, compressor towards +z, its channel down on the +x side. @returns the end of the channel */
function turbo(m) {
  const zc = 0.094;
  snail(m, [0, 0, 0], 'hot', { r0: 0.013, r1: 0.029, ring: 0.043, out: 0.05, n: 24, radial: 14, tint: (t) => heatTint(0.3 + 0.5 * t) });
  m.use('hot').in(along([0, 0, 0], [0, 0, -1]), () => m.lathe([[0.05, -0.028], [0.06, -0.018], [0.06, 0.014], [0.048, 0.024], [0.04, 0.03], [0.04, 0.04]], 26, (t) => heatTint(0.55 + 0.25 * t)));
  m.use('iron').in(along([0, 0, 0.026], [0, 0, 1]), () => m.lathe([[0.048, 0], [0.034, 0.006], [0.028, 0.018], [0.03, 0.036], [0.058, 0.046]], 22));
  const end = snail(m, [0, 0, zc], 'polished', { r0: 0.012, r1: 0.029, ring: 0.055, out: 0.05, n: 26 });
  m.use('polished').in(along([0, 0, zc], [0, 0, 1]), () => m.lathe([[0.04, -0.028], [0.073, -0.028], [0.076, -0.018], [0.066, -0.014], [0.066, 0.006], [0.056, 0.018], [0.044, 0.026], [0.039, 0.034], [0.039, 0.052], [0.035, 0.052], [0.033, 0.03]], 32));
  m.use('machined').in(along([0, 0, zc + 0.012], [0, 0, 1]), () => m.lathe([[0.034, 0], [0.016, 0.004], [0.009, 0.02], [0, 0.026]], 16));
  // Wastegate can with its rod.
  m.in(along([0.055, 0.066, zc - 0.03], [0, -0.05, -1]), () => { m.use('accent').lathe([[0, -0.026], [0.018, -0.025], [0.021, -0.02], [0.021, -0.003]], 18); m.use('machined').lathe([[0.021, -0.003], [0.025, -0.003], [0.025, 0.003], [0.02, 0.012], [0.003, 0.018], [0.003, 0.075], [0, 0.075]], 18); });
  return end;
}

/** Silicone sleeve with its two bands over the joint of two pipes at p, along dir. */
function sleeve(m, p, dir, r, surface = 'accent') {
  const h = 0.029, R = r + 0.0045;
  m.in(along(p, dir), () => {
    m.use(surface).lathe([[r, -h], [R, -h + 0.001], [R, h - 0.001], [r, h]], 20);
    for (const y of [-0.0175, 0.0175]) { m.use('steel').lathe([[R, y - 0.006], [R + 0.0016, y - 0.006], [R + 0.0016, y + 0.006], [R, y + 0.006]], 20); m.in(at(R * 0.8, y, R * 0.68, 0, -0.7), () => m.box(0.012, 0.011, 0.018, 0.002)); }
  });
}

/** Polished pipe bent through points with a sleeve at each end. */
function duct(m, pts, r, bend) {
  const way = bent(pts, bend, 0.18), e = way.length - 1;
  m.use('polished').tube(way, r, { radial: 20 });
  for (const [a, b] of [[way[0], way[1]], [way[e], way[e - 1]]]) sleeve(m, add(a, unit(sub(b, a)), 0.014), unit(sub(b, a)), r);
}

/** Flat bar of the brace from a to b, w wide: two edges over a sunk middle. */
function bar(m, a, b, w) {
  const d = sub(b, a), l = Math.hypot(...d), place = along(mix(a, b, 0.5), d, [d[2], 0, -d[0]]);
  m.in(place, () => {
    m.use('blackSteel').box(w, l, 0.012, 0.003);
    for (const s of [-1, 1]) for (const f of [-1, 1]) m.in(at(s * (w / 2 - 0.0045), 0, f * 0.0075), () => m.box(0.009, l, 0.006, 0.002));
  });
}

/** Black sheet that follows the bonnet, `drop` under the skin. cols: [x, z0, z1] from left to right; the same x twice makes a step. */
function sheet(m, F, cols, drop, skirt, rows) {
  const n = new THREE.Vector3(), grid = cols.map(([x, z0, z1]) => Array.from({ length: rows + 1 }, (_, j) => { const z = z0 + (z1 - z0) * j / rows; return [x, F.top(x, z) - drop, z]; }));
  const ids = grid.map((r) => r.map(([x, y, z]) => { F.body.topNormal(x, z, n); return m.vert(x, y, z, n.x, n.y, n.z); })), L = grid.length - 1;
  for (let i = 0; i < L; i++) for (let j = 0; j < rows; j++) m.quad(ids[i][j], ids[i + 1][j], ids[i + 1][j + 1], ids[i][j + 1]);
  const edge = [...grid.map((r) => r[0]), ...grid[L].slice(1), ...grid.slice(0, L).reverse().map((r) => r[rows]), ...grid[0].slice(1, -1).reverse()].filter((p, i, all) => Math.hypot(...sub(p, all[(i + 1) % all.length])) > 1e-4);
  const N = edge.length, out = edge.map((_, i) => { const e = unit(sub(edge[(i + 1) % N], edge[(i + N - 1) % N])); return [-e[2], 0, e[0]]; });
  m.skin([[0, 0], [0.002, -0.0008], [0.0035, -0.0035], [0.004, -skirt]].map(([k, y]) => edge.map((p, i) => add(add(p, out[i], k), [0, y, 0]))), { turn: true });
}

/** Dark screw cap with a yellow mark on top. */
function marked(m, p, r) {
  cap(m, p, [0, 1, 0], r, 'trim');
  m.use('yellow').in(at(p[0], p[1] + r * 0.74, p[2]), () => { m.plate(pad(r * 1.15, r * 0.42, 0.003, 0, -r * 0.32), 0.0012, { b: 0.0004 }); m.plate(pad(r * 0.8, r * 0.3, 0.003, 0, r * 0.36), 0.0012, { b: 0.0004 }); });
}

export const valkor = {
  accent: '#b4521c',

  /** @param {Mold} m @param {object} F bayFrame() @param {{ turbo: boolean, intake: 'stock'|'cold-air' }} parts */
  * build(m, F, { turbo: blown, intake }) {
    const cold = intake === 'cold-air', z0 = F.fire + 0.036, low = (z, xs = [-0.285, -0.18, 0, 0.13]) => Math.min(...xs.map((x) => F.roof(x, z)));
    const y0 = low(z0 + 0.03) - 0.002, lean = Math.atan((y0 - low(z0 + LONG - 0.02) + 0.002) / (LONG - 0.05)), E = at(MID, y0 + 0.03 * Math.tan(lean), z0, lean), v = new THREE.Vector3();
    const world = (p) => v.set(...p).applyMatrix4(E).toArray(), lie = (x, z, drop, build) => m.in(along([x, F.top(x, z) - drop, z], F.body.topNormal(x, z, new THREE.Vector3()).toArray()), build);
    m.in(E, () => covers(m, blown));
    yield;
    m.in(E, () => core(m, blown));
    yield;
    let throttle;
    m.in(E, () => { throttle = manifold(m); });
    throttle = world(throttle);
    yield;

    // The brace: a bar from tower to tower between the covers, two in a V to one bolt on the front frame.
    const [tx, ty, tz] = F.tower, zBar = z0 + (SPLIT[0] + SPLIT[1]) / 2, zf = F.front - 0.135, yf = Math.min(F.roof(0, zf), F.roof(0.5, zf)) - 0.006, yBar = Math.min(F.roof(0, zBar), F.roof(tx - 0.06, zBar)) - 0.012;
    const foot = [tx - 0.035, Math.min(ty + 0.022, F.roof(tx, tz + 0.055) - 0.012), tz + 0.05], tip = [0.03, yf + 0.004, zf - 0.01];
    bar(m, [-tx + 0.05, yBar, zBar], [tx - 0.05, yBar, zBar], 0.044);
    m.both(() => {
      bar(m, foot, tip, 0.046);
      // Plate on the tower: the ends of both bars on it, each on two bright bolts.
      m.use('blackSteel').in(at(tx, ty + 0.002, tz), () => m.plate(rounded([[-0.105, -0.115], [-0.03, -0.125], [0.05, -0.05], [0.055, 0.045], [0.0, 0.085], [-0.085, 0.075], [-0.115, 0.0]], 0.025, 4), 0.006, { b: 0.002 }));
      m.in(at(tx - 0.075, (ty + yBar) / 2, zBar + 0.004), () => m.box(0.06, Math.max(0.012, yBar - ty), 0.04, 0.003));
      m.in(at(foot[0], (ty + foot[1]) / 2, foot[2]), () => m.box(0.05, Math.max(0.01, foot[1] - ty), 0.04, 0.003));
      const d = unit(sub(tip, foot));
      for (const p of [[tx - 0.066, yBar + 0.0062, zBar], [tx - 0.104, yBar + 0.0062, zBar], add(add(foot, d, 0.016), [0, 0.0062, 0]), add(add(foot, d, 0.054), [0, 0.0062, 0])]) bolt(m, p, [0, 1, 0], 0.0098, 'steel');
      for (const a of [0.4, 2.6]) bolt(m, [tx + Math.cos(a) * 0.05, ty + 0.007, tz + Math.sin(a) * 0.04], [0, 1, 0], 0.0072);
    });
    // Front frame: a beam across the bay on two feet; the bolt in its middle holds both bars.
    m.use('blackSteel').in(at(0, yf - 0.018, zf), () => m.box(1.06, 0.024, 0.05, 0.004));
    m.in(at(0, yf - 0.032, zf), () => m.box(1.0, 0.03, 0.026, 0.003));
    m.in(at(0, yf - 0.005, zf - 0.006), () => m.plate(rounded([[-0.075, -0.02], [-0.04, -0.034], [0.04, -0.034], [0.075, -0.02], [0.05, 0.03], [-0.05, 0.03]], 0.012, 3), 0.007, { b: 0.002 }));
    m.use('machined').in(at(0, yf + 0.009, zf), () => m.lathe([[0.024, -0.008], [0.024, -0.002], [0.021, 0.0005], [0.0155, 0.0005]], 26));
    bolt(m, [0, yf + 0.009, zf], [0, 1, 0], 0.0125, 'steel');
    m.both(() => {
      for (const x of [0.105, 0.2, 0.31, 0.42]) bolt(m, [x, yf - 0.006, zf], [0, 1, 0], 0.0088, 'steel');
      const end = F.side(zf) - 0.05, ye = yf - 0.045;
      m.use('blackSteel').in(at((0.5 + end) / 2, ye, zf, 0, 0, -0.1), () => m.box(end - 0.5 + 0.06, 0.012, 0.07, 0.003));
      for (const x of [0.575, 0.625]) bolt(m, [x, ye + 0.0065 - (x - (0.5 + end) / 2) * 0.1, zf], [0.1, 1, 0], 0.0095, 'steel');
    });
    yield;

    // Air: a box in each front corner with a ribbed hose to the middle, or two open filters. Big turbos stand beside the right one.
    const X = 0.075, Y = 0.7, tb = [-0.34, Math.min(y0 - 0.175, Y - 0.005)], zMid = z0 + 0.445, IN = 0.19; // turbos: x, y, middle between them, from there to their mouths
    const corner = (s, shift = 0) => {
      const zb = F.front - 0.5, yb = F.roof(0.55, zb) - 0.012, tilt = Math.atan((yb - F.roof(0.5, zb + 0.3) + 0.012) / 0.3), k = new THREE.Matrix4().makeScale(s, 1, 1).multiply(at(0, yb, zb, tilt));
      const line = [[0.475 + shift * 0.3, 0.02], [0.585, 0.005], [0.612, 0.17], [0.51, 0.292], [0.425 + shift * 0.3, 0.262], [0.345 + shift, 0.12]], p = rounded(line, 0.03, 4);
      m.in(k, () => {
        m.use('plastic').pillow(p, [[0.004, -0.2], [0, -0.075], [0, -0.07], [-0.006, -0.069], [-0.006, -0.06], [-0.003, -0.058]]);
        m.use('trim', '#1d1f22').pillow(p, [[-0.0025, -0.058], [0.001, -0.05], [0.008, -0.03], [0.026, -0.006], [0.031, -0.002], [0.038, -0.0005]]);
        for (const [a, b] of [[line[0], line[1]], [line[2], line[3]], [line[5], line[0]]]) { const c = mix([...a, 0], [...b, 0], 0.5), turn = Math.atan2(b[1] - a[1], b[0] - a[0]); m.use('steel').in(at(c[0], -0.062, c[1], 0, -turn), () => m.box(0.022, 0.034, 0.016, 0.0015)); }
        for (const q of [0.35, 0.5, 0.65]) { const a = mix([line[0][0], 0, line[0][1]], [line[1][0], 0, line[1][1]], q), b = mix([line[4][0], 0, line[4][1]], [line[3][0], 0, line[3][1]], q); m.use('trim', '#1d1f22').tube([mix(a, b, 0.24), mix(a, b, 0.76)], 0.0028, { radial: 6 }); }
      });
      const a = line[4], b = line[5], n = unit([-(a[1] - b[1]), 0, a[0] - b[0]]), mid = [s * (a[0] + b[0]) / 2, Y, zb + (a[1] + b[1]) / 2], dir = [n[0] * s, 0, n[2]];
      m.use('plastic').in(along(mid, dir), () => m.lathe([[HOSE + 0.016, -0.03], [HOSE + 0.012, 0.004], [HOSE + 0.001, 0.008], [HOSE + 0.001, 0.034]], 24));
      return { mid, dir };
    };
    const filter = (p, dir, r = 0.068) => { coneFilter(m, add(p, unit(dir), 0.034), dir, r, 0.14, { n: 36, seg: 26 }); };
    if (!blown) {
      const to = [X, Y - 0.02, zf - 0.052];
      for (const s of [1, -1]) {
        const end = [s * to[0], to[1], to[2]];
        if (cold) {
          const p = [s * 0.315, Y + 0.004, zf - 0.125];
          duct(m, [[end[0] - s * 0.03, end[1] - 0.09, end[2]], end, [s * 0.2, Y, zf - 0.07], p], PIPE + 0.002, 0.06);
          filter(p, [s * 0.86, 0.04, -0.5]);
        } else {
          const { mid, dir } = corner(s), a = add(mid, dir, 0.02);
          ribbed(m, [a, add(a, dir, 0.05), [s * 0.2, Y - 0.006, zf - 0.066], end, [s * 0.03, to[1] - 0.09, to[2]]], HOSE, 17);
          clamp(m, add(mid, dir, 0.026), dir, HOSE + 0.004, 1.2 * s);
        }
      }
    } else {
      // The left one runs down and across below the frame, the right one feeds both mouths directly.
      const dive = [[0.3, Y - 0.035, zf - 0.09], [0.24, Y - 0.12, zf - 0.055], [0.16, Y - 0.2, zf - 0.05]];
      if (cold) { const p = [0.35, Y + 0.004, zf - 0.13]; duct(m, [dive[2], dive[1], [0.27, Y, zf - 0.09], p], PIPE, 0.05); filter(p, [0.86, 0.04, -0.4]); } else {
        const { mid, dir } = corner(1), a = add(mid, dir, 0.02);
        ribbed(m, [a, add(a, dir, 0.04), ...dive], HOSE, 14); clamp(m, add(mid, dir, 0.026), dir, HOSE + 0.004, 1.2);
      }
      const front = [tb[0], tb[1], zMid + IN], rear = [tb[0], tb[1], zMid - IN], zx = front[2] + 0.055, meet = [-0.44, tb[1], zx], xo = -(F.inner - 0.118);
      if (!cold) corner(-1, 0.115);
      duct(m, [front, [tb[0], tb[1], zx], meet], 0.0335, 0.045);
      duct(m, [rear, [tb[0], tb[1], rear[2] - 0.05], [xo, tb[1] + 0.004, rear[2] - 0.05], [xo, tb[1] + 0.004, cold ? zx - 0.055 : F.front - 0.462]], 0.031, 0.05);
      if (cold) { m.use('polished').in(along(add(meet, [0.02, 0, 0]), [-1, 0, 0]), () => m.lathe([[0.0335, 0], [0.047, 0.02], [0.048, 0.075], [0.044, 0.08]], 26)); filter(add(meet, [-0.05, 0.002, 0.004]), [-0.8, 0.03, 0.38], 0.062); }
    }
    yield;

    if (blown) {
      // Two turbos back to back beside the head, short cast pipes from the ports, one way out between them.
      const unitAt = (s) => at(tb[0], tb[1], zMid + s * 0.044).multiply(new THREE.Matrix4().makeScale(-1, 1, s)), ends = [1, -1].map((s) => { let e; m.in(unitAt(s), () => { e = turbo(m); }); return v.set(...e).applyMatrix4(unitAt(s)).toArray(); });
      m.use('hot').in(along([tb[0], tb[1], zMid - 0.03], [0, 0, 1]), () => m.lathe([[0.04, 0], [0.043, 0.01], [0.043, 0.05], [0.04, 0.06]], 24, () => heatTint(0.85)));
      m.tube(bent([[tb[0], tb[1] - 0.02, zMid], [tb[0] - 0.01, tb[1] - 0.13, zMid], [tb[0] + 0.05, F.pan + 0.1, zMid - 0.1]], 0.06, 0.2), 0.036, { radial: 16, tint: (t) => heatTint(0.85 - 0.8 * t) });
      m.in(E, () => { m.use('steel').in(at(-0.176, -0.19, 0.41), () => m.box(0.012, 0.07, 0.5, 0.003)); });
      PORTS.slice(1).forEach((z, i) => { const a = world([-0.18, -0.19, z]), e = [tb[0] + 0.045, tb[1] - 0.055, zMid + (i < 2 ? -0.05 : 0.05)]; m.use('hot').tube(bent([a, add(a, [-0.035, 0.0, 0]), e], 0.03, 0.25), 0.0175, { radial: 10, tint: (t) => heatTint(0.15 + 0.7 * t) }); });
      braided(m, [[tb[0], tb[1] + 0.034, zMid + 0.084], [tb[0] + 0.02, tb[1] + 0.07, zMid + 0.08], world([-0.178, -0.13, 0.5])], 0.0055, 10);
      braided(m, [[tb[0], tb[1] + 0.034, zMid - 0.084], [tb[0] + 0.02, tb[1] + 0.07, zMid - 0.08], world([-0.178, -0.13, 0.36])], 0.0055, 10);
      yield;
      // Down from both to the cooler in the nose, back up beside the radiator and across the front to the throttle, coloured all the way.
      const joint = (p, d, r) => sleeve(m, p, unit(d), r, 'rubber'), yc = F.pan + 0.17;
      for (const e of ends) { m.use('accent').tube(bent([add(e, [0, 0.012, 0]), [e[0], e[1] - 0.09, e[2]], [e[0] - 0.02, yc, e[2] + 0.1], [e[0] - 0.02, yc, F.front - 0.07]], 0.05, 0.2), 0.03, { radial: 16 }); joint(add(e, [0, -0.012, 0]), [0, 1, 0], 0.03); }
      const zc = zf - 0.067, yx = Math.min(throttle[1], F.roof(0, zc) - 0.085), way = bent([[-0.265, yc, F.front - 0.08], [-0.265, yc + 0.1, zc + 0.02], [-0.265, yx, zc], [throttle[0] - 0.012, yx, zc], throttle], 0.052, 0.16), n = way.length - 1;
      m.use('accent').tube(way, PIPE, { radial: 22 });
      joint(add(way[n], unit(sub(way[n - 1], way[n])), 0.01), sub(way[n], way[n - 1]), PIPE);
      joint([-0.1, yx, zc], [1, 0, 0], PIPE);
      blowOff(m, [-0.165, yx, zc], [-0.3, 0.3, -0.9], { seg: 18, screws: 0 });
      m.use('polished').in(along([-0.03, yx + PIPE - 0.004, zc], [0, 1, 0]), () => m.lathe([[0.014, 0], [0.014, 0.008], [0.008, 0.01]], 14)); plug(m, [-0.03, yx + PIPE + 0.004, zc], [0, 1, 0], 0.8);
    } else {
      m.in(E, () => shields(m));
      // Hard pipe from the throttle down to the cooler, black like everything else here.
      m.use('plastic').tube(bent([throttle, add(throttle, [0.0, -0.004, 0.06]), [throttle[0] + 0.02, F.pan + 0.2, zf - 0.03]], 0.05, 0.18), PIPE, { radial: 18 });
      clamp(m, add(throttle, [0, 0, 0.008]), [0, 0, 1], PIPE + 0.001, 0.8);
      ribbed(m, [world([-0.25, -0.2, 0.56]), world([-0.255, -0.17, 0.62]), world([-0.19, -0.18, 0.69]), world([-0.1, -0.24, 0.73])], 0.032, 11, 14);
    }
    yield;

    // Radiator under a black panel that reaches from the frame to the nose, with room for the catch of the lid.
    const zr = F.front - 0.012, top = Math.min(F.top(0.36, zr), F.top(0, zr)) - 0.09, tank = [0.368, top - 0.05, zr - 0.05];
    m.both(() => m.use('machined').in(at(tank[0], (F.pan + 0.08 + top) / 2, zr - 0.025), () => m.box(0.048, top - F.pan - 0.08, 0.05, 0.012)));
    m.use('trim').in(at(0, (F.pan + 0.08 + top) / 2, zr - 0.025), () => m.box(0.69, top - F.pan - 0.09, 0.056, 0.006));
    for (const s of [-1, 1]) m.in(along([s * 0.175, (F.pan + 0.08 + top) / 2, zr - 0.052], [0, 0, -1]), () => {
      m.use('gloss').lathe([[0.165, 0], [0.168, 0.02], [0.16, 0.02], [0.158, 0.004]], 26); m.lathe([[0.042, 0], [0.042, 0.024], [0.034, 0.03], [0, 0.031]], 16);
      m.use('plastic'); for (let k = 0; k < 7; k++) m.in(new THREE.Matrix4().makeRotationY(k / 7 * 6.2832), () => facet(m, [[0.03, 0.012, -0.012], [0.03, 0.02, 0.012], [0.155, 0.018, 0.034], [0.155, 0.008, -0.004]], [0, 1, 0]));
    });
    const drop = 0.0455, wide = 0.56, gap = 0.061, edge = (x) => F.nose(x) - 0.05, rear = zf + 0.032, cols = [];
    for (let k = 0; k <= 30; k++) { const x = wide * (1 - k / 15); if (Math.abs(x) > gap + 0.004) cols.push([x, rear + 0.105 * Math.max(0, (Math.abs(x) - 0.46) / 0.1) ** 1.3, edge(x)]); }
    cols.splice(cols.findIndex(([x]) => x < 0), 0, [gap, rear, edge(gap)], ...[1, 0, -1].map((k) => [k * gap, rear, F.front + 0.02]), [-gap, rear, edge(gap)]);
    const out0 = [0.665, 0.62, 0.575, wide].map((x) => [x, F.front + 0.002, edge(x)]);
    cols.unshift(...out0); cols.push(...out0.map(([x, a, b]) => [-x, a, b]).reverse());
    m.use('trim', '#1a1b1e'); sheet(m, F, cols, drop, 0.02, 5);
    sheet(m, F, [1, 0, -1].map((k) => [k * (gap + 0.004), F.front + 0.08, edge(0) + 0.0005]), drop - 0.0005, 0.01, 1);
    sheet(m, F, [1, 0, -1].map((k) => [k * (gap + 0.002), F.front + 0.018, F.front + 0.082]), drop + 0.0018, 0.001, 1); // under the catch
    m.both(() => {
      // Two pressed beads beside the middle, a recess with a turned edge in each half, push pins.
      const zc = (rear + F.front) / 2 + 0.03, on = (x, z, up) => [x, F.top(x, z) - drop + up, z], tri = rounded([[0.2, rear + 0.028], [0.4, rear + 0.03], [0.44, F.front + 0.004], [0.36, F.front + 0.012]], 0.014, 3);
      m.use('gloss').tube(Array.from({ length: 7 }, (_, k) => { const t = k / 6; return on(0.036 + 0.012 * t, rear + 0.016 + (F.front - 0.012 - rear) * t, 0); }), 0.0048, { radial: 8, caps: true });
      m.use('trim', '#303236').tube([...tri, tri[0], tri[1]].map(([x, z]) => on(x, z, 0.0008)), 0.0034, { radial: 6 });
      m.use('shade').in(at(0, 0, 0), () => { const n = tri.length, c = tri.reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n], [0, 0]); for (let i = 0; i < n; i++) facet(m, [on(...c, 0.0045), on(...tri[i], 0.0026), on(...tri[(i + 1) % n], 0.0026)], [0, 1, 0]); });
      for (const [x, z] of [[0.12, rear + 0.018], [0.13, edge(0.13) - 0.018], [0.32, edge(0.32) - 0.018], [0.5, edge(0.5) - 0.022], [0.15, zc]]) lie(x, z, drop, () => m.use('gloss').lathe([[0.0105, -0.001], [0.009, 0.003], [0, 0.0036]], 10));
      // Corner beside the lamp: a ribbed driver box, a yellow plug, a loom.
      const zl = zf + 0.075, xl = 0.61, yl = F.top(xl, zl) - 0.105;
      m.use('plastic').in(at(xl - 0.005, yl - 0.012, zl, 0.12), () => m.plate(rounded([[-0.075, -0.06], [0.055, -0.06], [0.05, 0.04], [0.0, 0.085], [-0.075, 0.085]], 0.02, 3), 0.01, { b: 0.002 }));
      m.in(at(xl + 0.012, yl + 0.012, zl - 0.012, 0.12, 0.15), () => { m.use('cast').box(0.066, 0.022, 0.07, 0.003); for (let k = 0; k < 7; k++) m.use('machined').in(at(-0.027 + k * 0.009, 0.017, 0), () => m.box(0.003, 0.014, 0.062, 0.0008)); });
      m.use('yellow').in(at(xl - 0.052, yl + 0.016, zl - 0.018, 0.12, -0.3), () => m.box(0.02, 0.02, 0.05, 0.003));
      m.use('gloss').in(at(xl - 0.061, yl + 0.013, zl + 0.016, 0.12, -0.3), () => m.box(0.015, 0.015, 0.018, 0.002));
      loom(m, [[xl - 0.064, yl + 0.012, zl + 0.022], [xl - 0.075, yl + 0.004, zl + 0.045], [xl - 0.1, yl - 0.02, zl + 0.03], [xl - 0.1, yl + 0.02, zf - 0.02], [F.inner + 0.03, F.shelf(zf - 0.25) + 0.014, zf - 0.25], [F.inner + 0.02, F.shelf(tz + 0.12) + 0.012, tz + 0.12]], 0.0068, 22);
    });
    yield;
    // Water: from the head to the radiator, under the brace.
    const out = world([0.06, -0.15, LONG - 0.03]);
    hose(m, [out, add(out, [0.02, -0.03, 0.05]), add(tank, [-0.06, -0.08, -0.05]), add(tank, [0, -0.02, 0])], 0.02, { n: 14, radial: 12 });

    // Rubber seal that runs in a bow from tower to tower behind the engine; outside it a mesh panel right, a closed one left.
    const bow = [];
    for (let k = -20; k <= 20; k++) { const x = k / 20 * (tx - 0.03), u = Math.max(0, (Math.abs(x) - 0.2) / (tx - 0.23)), z = F.fire + 0.02 + 0.2 * u ** 1.7; bow.push([x, F.roof(x, z) - 0.004, z]); }
    m.use('rubber').tube(bow, 0.0125, { radial: 9, caps: true });
    m.use('trim', '#26282b').tube(bow.map(([x, y, z]) => [x, y - 0.02, z]), 0.016, { radial: 7, caps: true });
    const rim = (x) => { // rear edge of the opening at x
      for (let k = 1; k < F.half.length; k++) { const a = F.half[k - 1], b = F.half[k]; if (b[1] < F.fire && a[0] >= x && b[0] <= x && a[0] <= F.corner[0] + 1e-6) return b[1] + (a[1] - b[1]) * (x - b[0]) / (a[0] - b[0] || 1); }
      return F.corner[1];
    };
    const DEEP = 0.0425, wing = Math.min(F.corner[0], F.side(F.fire)) - 0.056, back = [];
    for (let k = 0; k <= 30; k++) { const x = wing * (1 - k / 15), q = Math.abs(x), a = rim(q) + 0.052 + 0.02 * Math.max(0, q - wing + 0.05) / 0.05; back.push([x, a, Math.max(a + 0.02, F.fire + 0.004 + 0.2 * Math.min(1, Math.max(0, (q - 0.2) / (tx - 0.23))) ** 1.7)]); }
    m.use('trim', '#1b1c1f'); sheet(m, F, back, DEEP, 0.04, 4);
    // Honeycomb of the mesh: dark cells in the sheet.
    const span = (x) => { const i = Math.max(1, back.findIndex((c) => c[0] <= x)), a = back[i - 1], b = back[i], t = (x - a[0]) / (b[0] - a[0]); return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
    m.use('shade');
    for (let i = 0; i < 20; i++) for (let j = 0; j < 22; j++) {
      const x = -0.69 + i * 0.0165, z = 0.83 + F.fire - 1.01 + (j + (i % 2) / 2) * 0.019, [a, b] = span(x);
      if (x < 0.02 - wing || z < a + 0.016 || z > b - 0.02) continue;
      facet(m, [0, 1, 2, 3, 4, 5].map((k) => { const q = k / 6 * 6.2832, px = x + Math.cos(q) * 0.0085, pz = z + Math.sin(q) * 0.0085; return [px, F.top(px, pz) - DEEP + 0.0024, pz]; }), [0, 1, 0]);
    }
    yield;

    // Washer filler with a blue cap in the right corner, coolant tank in front of the bar, brake fluid at the left rear.
    const zw = F.fire + 0.2, xw = -(F.side(zw) - 0.085), yw = F.shelf(zw);
    m.use('plastic').in(at(xw, yw, zw), () => m.lathe([[0.04, 0], [0.04, 0.05], [0.026, 0.07], [0.026, F.roof(xw, zw) - yw - 0.045]], 20));
    cap(m, [xw, F.roof(xw, zw) - 0.046, zw], [0, 1, 0], 0.031, 'blue');
    m.use('blue').in(at(xw, F.roof(xw, zw) - 0.024, zw, 0, 0.5), () => m.box(0.05, 0.01, 0.012, 0.003));
    const jar = [-0.43, 0, tz + 0.025], yj = F.roof(jar[0], jar[2]) - 0.032;
    if (!blown) {
      m.use('plastic').in(at(jar[0], yj - 0.17, jar[2]), () => m.lathe([[0.05, 0], [0.066, 0.012], [0.07, 0.03], [0.07, 0.07], [0.073, 0.072], [0.073, 0.08], [0.07, 0.082], [0.068, 0.11], [0.05, 0.138], [0.034, 0.146], [0.034, 0.156]], 30));
      marked(m, [jar[0], yj - 0.014, jar[2]], 0.038);
      hose(m, [[jar[0] + 0.03, yj - 0.09, jar[2] - 0.055], [jar[0] + 0.05, yj - 0.08, jar[2] - 0.09], [jar[0] + 0.02, yj - 0.1, F.fire + 0.12], [jar[0] - 0.02, yj - 0.2, F.fire + 0.03]], 0.0115, { radial: 10, n: 12, clamps: 1 });
      hose(m, [[jar[0] + 0.06, yj - 0.13, jar[2] + 0.03], [jar[0] + 0.1, yj - 0.13, jar[2] + 0.07], [jar[0] + 0.09, yj - 0.2, jar[2] + 0.17], [jar[0] + 0.05, yj - 0.3, jar[2] + 0.22]], 0.013, { radial: 10, n: 12, clamps: 1 });
    } else {
      // The pipe of the rear turbo runs here: the tank moves behind the bar.
      const q = [-0.42, F.roof(-0.42, F.fire + 0.13) - 0.034, F.fire + 0.13];
      m.use('plastic').in(at(q[0], q[1] - 0.1, q[2]), () => m.pillow(pad(0.15, 0.1, 0.03), [[0.004, -0.06], [0, -0.04], [0, 0.06], [0.006, 0.075], [0.02, 0.082], [0.026, 0.083]]));
      marked(m, [q[0] - 0.02, q[1] - 0.018, q[2]], 0.03);
    }
    const xb = 0.4, yb = F.roof(xb, F.fire + 0.17) - 0.125;
    booster(m, [xb, yb - 0.03, F.fire], 0.092, { seg: 26, top: (_, p) => marked(m, [p[0], p[1], p[2]], 0.024) });
    // Black lining of the firewall and of the well, engine control unit between the bars on the left.
    m.use('trim', '#1c1d20'); facet(m, [[-0.575, F.pan + 0.05, F.fire + 0.003], [0.575, F.pan + 0.05, F.fire + 0.003], ...Array.from({ length: 13 }, (_, k) => { const x = 0.575 * (1 - k / 6); return [x, F.top(x, F.fire) - 0.068, F.fire + 0.003]; })], [0, 0, 1]);
    m.both(() => { for (const [a, b] of [[F.fire + 0.005, tz], [tz, F.front]]) { const h = (z) => F.shelf(z) - 0.044; facet(m, [[F.inner - 0.0062, F.pan + 0.03, a], [F.inner - 0.0062, F.pan + 0.03, b], ...Array.from({ length: 17 }, (_, k) => { const z = b + (a - b) * k / 16; return [F.inner - 0.0062, h(z), z]; })], [-1, 0, 0]); } });
    const box = [0.44, F.roof(0.44, tz + 0.05) - 0.07, tz + 0.045];
    m.in(at(...box, lean, 0.12), () => {
      m.use('plastic').pillow(pad(0.145, 0.15, 0.016), [[0.004, -0.14], [0, -0.03], [-0.004, -0.028], [-0.004, -0.02], [0, -0.018], [0.004, 0.006], [0.01, 0.011], [0.014, 0.012]]);
      for (let k = 0; k < 4; k++) m.use('trim', '#26282b').in(at(0, 0.0125, (k - 1.5) * 0.026), () => m.box(0.09, 0.004, 0.009, 0.0015));
    });
    if (!blown) ribbed(m, [add(box, [0.0, -0.09, 0.08]), add(box, [-0.03, -0.075, 0.14]), world([0.36, -0.13, 0.6]), throttle], 0.027, 14, 12);
    // Control box beside it, hoses over the gap to the wing.
    const xs = F.inner + 0.03, zs = tz + 0.2;
    m.use('plastic').in(at(0.255, F.roof(0.25, F.fire + 0.12) - 0.05, F.fire + 0.125, lean), () => { m.plate(pad(0.115, 0.13, 0.016), 0.022, { b: 0.006, under: true }); for (let k = 0; k < 5; k++) m.in(at(0, 0.023, (k - 2) * 0.02), () => m.box(0.08, 0.004, 0.006, 0.0015)); });
    for (const k of [0, 1]) hose(m, [[0.3 + k * 0.03, F.roof(0.3, F.fire + 0.07) - 0.05 - k * 0.01, F.fire + 0.07], [0.42 + k * 0.03, F.roof(0.42, F.fire + 0.1) - 0.02, F.fire + 0.085 + k * 0.03], [0.52 + k * 0.01, F.roof(0.52, zBar - 0.08) - 0.03, zBar - 0.09 + k * 0.026], [0.57, ty - 0.02, zBar - 0.055 + k * 0.03]], 0.0105, { radial: 10, n: 14, clamps: 1 });
    yield;

    // Looms along both wings and under the bar, vacuum lines, sensors.
    m.both(() => {
      loom(m, [[xs, F.shelf(zs) + 0.014, zs + 0.07], [xs + 0.012, F.shelf(tz + 0.15) + 0.014, tz + 0.15], [xs + 0.02, F.shelf(tz + 0.11) + 0.006, tz + 0.115], [xs + 0.022, F.shelf(tz + 0.09) - 0.04, tz + 0.095]], 0.009, 14);
      leanLine(m, [[xs - 0.002, F.shelf(zs) + 0.01, zs + 0.05], [xs + 0.05, F.shelf(zs) + 0.02, zs], [xs + 0.075, F.shelf(tz + 0.13) + 0.016, tz + 0.13], [tx + 0.12, F.shelf(tz) + 0.05, tz + 0.02]], 0.0045, 'gloss', 16);
      m.use('blackSteel').in(at(xs + 0.03, F.shelf(zs) + 0.006, zs + 0.01, 0.1), () => m.plate(pad(0.05, 0.075, 0.01), 0.004, { b: 0.001 }));
      bolts(m, [[xs + 0.03, F.shelf(zs) + 0.012, zs - 0.01], [xs + 0.03, F.shelf(zs) + 0.01, zs + 0.035]], [0, 1, 0.1], 0.0065);
    });
    loom(m, [world([-0.17, -0.06, 0.232]), world([-0.05, -0.03, 0.232]), world([0.1, -0.03, 0.232]), world([0.23, -0.05, 0.232])], 0.008, 16);
    leanLine(m, [world([0.25, -0.05, 0.6]), world([0.3, -0.045, 0.5]), world([0.36, -0.06, 0.38]), [0.44, F.roof(0.44, zBar + 0.06) - 0.07, zBar + 0.06]], 0.0055, 'rubber', 16);
    leanLine(m, [world([0.2, -0.04, 0.28]), world([0.28, -0.03, 0.3]), world([0.37, -0.05, 0.34]), world([0.42, -0.12, 0.42])], 0.005, 'rubber', 14);
    if (!blown) leanLine(m, [world([-0.2, -0.06, 0.32]), world([-0.26, -0.07, 0.36]), world([-0.27, -0.085, 0.48]), world([-0.22, -0.09, 0.6])], 0.0055, 'gloss', 16);
    m.use('red').in(at(-0.33, F.roof(-0.33, F.fire + 0.16) - 0.05, zBar - 0.055, 0.2, 0.4), () => m.box(0.05, 0.022, 0.026, 0.005));
    m.in(at(-F.inner - 0.045, F.shelf(zs + 0.1) + 0.003, zs + 0.105), () => m.sticker('vin', 0.07, 0.028));
  },
};
