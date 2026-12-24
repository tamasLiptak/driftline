// The Raijin's own parts on top of its skin (DESIGNS.raijinGt): lamps, intakes, lips, wing, diffuser, mirrors, wipers, small parts.
import * as THREE from 'three';
import { Bucket, roundBox } from './shell.js';
import { ATLAS_DECALS } from './paint.js';
import { fitGlass } from './mirrors.js';
import { proGrid, proSweep } from './solids.js';
import { headLamp, marker, tailLamp } from './lamps.js';
import { decal, banner, cowl, openTop, plainUv, wingSection, skinUv, recess, scoop, withUv, proWing, frontLip, splitter } from './bodyParts.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** Flat plate of thickness `t` standing upright along the car, outline [[z, y], ...], its edges broken; middle at x. */
export function plate(x, t, pts, round = 0) {
  const s = new THREE.Shape(), n = pts.length, cut = Math.min(0.0015, t / 4);
  pts.forEach((p, i) => {
    const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], to = (q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]), k = Math.min(0.48, round / l); return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]; }, [u, v] = [to(a), to(b)];
    if (i) s.lineTo(...u); else s.moveTo(...u);
    if (round) s.quadraticCurveTo(...p, ...v);
  });
  const g = new THREE.ExtrudeGeometry(s, { depth: t - 2 * cut, bevelEnabled: true, bevelThickness: cut, bevelSize: cut, bevelOffset: -cut, bevelSegments: 1, curveSegments: 3 });
  // The shape lies in (x, y) and is drawn out along z: turn its x to the car's z.
  return g.translate(0, 0, -t / 2 + cut).rotateY(-Math.PI / 2).translate(x, 0, 0);
}
const bolt = (x, y, z, r = 0.0055) => new THREE.CylinderGeometry(r, r, 0.006, 6).translate(x, y, z);

/** Street wing in body colour: a blade with a lower element between slim end plates, on two plate mounts bolted to the boot, brake light in its edge. */
function gtWing(k) {
  const { body, out } = k, half = 0.735, y = 1.178, zLE = -1.99, N = 23;
  const blade = (chord, aoa, y0, z0, wide, drop) => {
    const foil = wingSection(z0, y0, chord, aoa, 14);
    // The middle hangs a little lower than the ends.
    return plainUv(withUv(proSweep(N, foil.length, (i, j) => { const x = wide * (1 - 2 * i / (N - 1)), e = Math.min(1, Math.max(0, (Math.abs(x) - 0.42) / 0.24)); return [x, foil[j][1] - drop * (1 - e * e * (3 - 2 * e)), foil[j][0]]; })), body);
  };
  out.paint.add(blade(0.25, 0.14, y, zLE, half, 0.018));
  out.gloss.add(blade(0.085, 0.36, y - 0.052, zLE - 0.185, half, 0.018));
  out.paint.add(plainUv(plate(half + 0.003, 0.009, [[zLE + 0.02, y + 0.014], [zLE - 0.17, y + 0.042], [zLE - 0.278, y + 0.052], [zLE - 0.284, y - 0.03], [zLE - 0.21, y - 0.066], [zLE + 0.012, y - 0.026]], 0.014), body), true);
  // Mounts: a leaning plate with a wide foot under the blade.
  const x = 0.56, foot = body.topAt(x, -2.1), under = y - 0.03;
  out.gloss.add(plate(x, 0.011, [[-2.0, foot - 0.004], [-2.03, foot + 0.03], [-2.06, under], [-2.17, under + 0.012], [-2.165, foot + 0.05], [-2.205, foot - 0.004]], 0.02), true);
  out.gloss.add(roundBox(0.048, 0.009, 0.215, 0.004, 2).rotateX(-0.03).translate(x, foot + 0.003, -2.103), true);
  for (const z of [-2.025, -2.18]) out.chrome.add(bolt(x + 0.015, foot + 0.009, z), true);
  // Third brake light in the trailing edge of the blade.
  const light = roundBox(0.26, 0.008, 0.012, 0.003, 2).rotateX(-0.14).translate(0, y + 0.0095, zLE - 0.2445), uv = light.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.9, 0.556);
  out.tail.add(light);
}

/** Exhaust tip with a rolled edge, blue to straw where the heat was (picture `chromeHeat`); returns its opening. */
function tip(k, x, y, z, r) {
  const { out } = k, seg = 40;
  const pts = [[0.8, 0.1, 0.02], [0.84, 0.015, 0.7], [0.87, 0.003, 0.97], [0.93, -0.001, 1], [0.99, 0.002, 0.97], [1, 0.009, 0.92], [1, 0.05, 0.62], [1, 0.1, 0.34], [1, 0.15, 0.12], [0.96, 0.2, 0.02], [0.7, 0.27, 0.02], [0.7, 0.4, 0.02]];
  const g = new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a * r, b)).reverse(), seg).rotateX(Math.PI / 2), uv = g.attributes.uv, n = pts.length;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pts[n - 1 - i % n][2], 0.5);
  out.chrome.add(g.translate(x, y, z));
  out.dark.add(new THREE.CircleGeometry(r * 0.81, 28).rotateY(Math.PI).translate(x, y, z + 0.09));
  return V(x, y, z);
}

/** Towing eye on a stem that comes out of a bumper; `dir` 1 forward, -1 to the rear. */
function towHook(k, x, y, z, dir) {
  const ring = new THREE.TorusGeometry(0.025, 0.0065, 10, 28).rotateY(Math.PI / 2).translate(x, y, z + dir * 0.03);
  k.out.chrome.add(ring); k.out.trim.add(new THREE.CylinderGeometry(0.008, 0.008, 0.12, 12).rotateX(Math.PI / 2).translate(x, y, z - dir * 0.055));
}

/** Two wipers at rest on the lower edge of the windscreen: arm from the cowl, blade with a rubber lip on the glass. */
function wipers(k) {
  const { cabin, out } = k, a = V(), b = V(), c = V();
  const at = (i, t, off) => { const p = cabin.point(i, t, V()); cabin.point(i + 1, t, a).sub(cabin.point(i - 1, t, b)); cabin.point(i, t + 0.01, b).sub(cabin.point(i, t - 0.01, c)); a.cross(b).normalize(); return p.addScaledVector(a.z < 0 ? a.negate() : a, off); };
  /** Bar through points of the glass: [column, height, off] at both ends, `w` high along the glass, `h` thick, thinner by `slim` at its ends. */
  const bar = (p, q, w, h, slim, n = 12, arc = 0) => proSweep(n, 4, (i, j) => {
    const u = i / (n - 1), s = 1 - slim * Math.abs(2 * u - 1) ** 3, l = (e) => p[e] + (q[e] - p[e]) * u, up = j === 0 || j === 3 ? -1 : 1, off = j < 2 ? 0 : 1;
    return at(l(0), l(1) + up * w * s, l(2) + arc * 4 * u * (1 - u) + off * h * s).toArray();
  });
  for (const [root, from, to, t0, t1] of [[66, 72, 14, 0.105, 0.145], [2, 10, -52, 0.105, 0.14]]) {
    const mid = (from + to) / 2, tm = (t0 + t1) / 2;
    out.wipers.add(bar([from, t0, -0.004], [to, t1, -0.004], 0.006, 0.0105, 0.3, 20));
    out.wipers.add(bar([from - 9, t0 + 0.006, 0.0065], [to + 9, t1 - 0.006, 0.0065], 0.0095, 0.006, 0.6, 16));
    out.wipers.add(bar([root, 0.015, 0.02], [mid, tm, 0.013], 0.011, 0.007, 0.35, 12, 0.006));
    out.wipers.add(new THREE.CylinderGeometry(0.013, 0.016, 0.024, 16).translate(...at(root, 0.015, 0.02).toArray()));
  }
}

/** Door handle: a lever in body colour across a hollow that is cut into the door (cut `handle`). */
export function handles(k, cut) {
  const { body, out } = k, s = cut.pts.map((p) => p[0]), y = cut.pts.map((p) => p[1]), mid = (y[0] + y[2]) / 2;
  out.paint.add(skinUv(body.loft(cut, [[1, 0], [0.97, -0.004], [0.9, -0.013], [0.78, -0.019], [0.4, -0.022], [0.02, -0.022]], { flat: true }), body, (a, b) => [a, b]), true);
  const n = 18, lever = proSweep(n, 12, (i, j) => {
    const u = i / (n - 1), a = j / 12 * Math.PI * 2, end = Math.sqrt(Math.max(0, 1 - Math.abs(2 * u - 1) ** 14)), p = V();
    body.wall(s[0] - 0.006 + (s[1] - s[0] + 0.012) * u, mid + 0.004 + Math.sin(a) * 0.0115 * (0.35 + 0.65 * end), 0.003 + 0.004 * end + Math.cos(a) * 0.0062, p);
    return p.toArray();
  });
  out.paint.add(plainUv(withUv(lever), body), true);
}

/** Number plate deep in the bumper: painted walls that lean inwards, a dark floor, two small lamps under the upper edge. */
function plateRecess(k, cut) {
  const { body, out } = k, deep = 0.042, y = 0.486;
  out.paint.add(skinUv(body.loft(cut, [[1, 0], [1, -0.0016, -0.0008], [1, -0.004, -0.002], [1, -0.03, -0.012], [1, -deep, -0.015]], { flat: true }), body, (s, v) => [s, v]), true);
  out.trim.add(body.loft(cut, [[1, -deep, -0.015], [0.5, -deep], [0.02, -deep]]), true);
  k.plate('RJN-GT', y, -1, 0.34, 0.112, 0.006 - deep);
  const z = body.wall(body.outline.length, y, -deep, V()).z;
  out.trim.add(roundBox(0.062, 0.013, 0.026, 0.004, 2).translate(0.105, 0.5535, z - 0.012), true);
  const lens = roundBox(0.044, 0.007, 0.016, 0.003, 2).rotateX(0.35).translate(0.105, 0.546, z - 0.014), uv = lens.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.75, 1 - 128 / 288); // middle of the lit lens in the lamp picture
  out.head.add(lens, true);
}

/** Two openings in the bonnet with painted slats that rise to the rear, so the air leaves backwards; the black below them goes into `bonnetParts`. */
export function louvres(k, x0, x1, z0, z1, n = 5) {
  const { body, out } = k, r = 0.012, deep = -0.017, e = 0.004, ring = [];
  for (const [cx, cz, a0] of [[x1 - r, z0 - r, 0], [x0 + r, z0 - r, 1], [x0 + r, z1 + r, 2], [x1 - r, z1 + r, 3]]) for (let i = 0; i <= 4; i++) { const a = (a0 + i / 4) * Math.PI / 2; ring.push([cx + r * Math.cos(a), cz + r * Math.sin(a)]); }
  openTop(out.paint, ring);
  const slope = (x, z) => [(body.topAt(x + e, z) - body.topAt(x - e, z)) / (2 * e), (body.topAt(x, z + e) - body.topAt(x, z - e)) / (2 * e)], N = ring.length;
  // The skin turns down over a small round edge; what comes below is black.
  const wall = (bucket, rows) => {
    const b = new Bucket(), at = ([x, z], [inset, h]) => { const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, l = Math.hypot(x - cx, z - cz), q = 1 - inset / l; x = cx + (x - cx) * q; z = cz + (z - cz) * q; return [x, body.topAt(x, z) + h, z]; };
    for (const row of rows) for (let i = 0; i <= N; i++) { const p = ring[i % N], [cx, cz] = [(ring[(i + N - 1) % N][1] - ring[(i + 1) % N][1]), (ring[(i + 1) % N][0] - ring[(i + N - 1) % N][0])], l = Math.hypot(cx, cz); b.vert(...at(p, row), cx / l * (1 - row[2]), row[2], cz / l * (1 - row[2]), ...body.uvTop(p[0], p[1])); }
    for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i; b.quad(a, a + 1, a + N + 2, a + N + 1); }
    out[bucket].add(b.build(), true);
  };
  wall('paint', [[0, 0, 1], [0.0008, -0.0004, 0.75], [0.0016, -0.0018, 0.2], [0.0018, -0.006, 0]]);
  wall('bonnetParts', [[0.0018, -0.006, 0], [0.002, deep, 0]]);
  const flat = (bucket, b0, b1, h, down = 0) => {
    const g = proGrid(6, 5, (u, v) => { const x = x0 + (x1 - x0) * u, z = b0 + (b1 - b0) * v, [mx, mz] = slope(x, z), dh = (h(v + 0.01) - h(v - 0.01)) / 0.02 / (b1 - b0), l = Math.hypot(mx, 1, mz + dh); return [x, body.topAt(x, z) + h(v) - down * v, z, -mx / l, 1 / l, -(mz + dh) / l]; }), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, ...body.uvTop(p.getX(i), p.getZ(i)));
    out[bucket].add(g, true);
  };
  flat('bonnetParts', z0, z1, () => deep);
  const step = (z0 - z1) / n;
  for (let i = 0; i < n; i++) {
    const a = z0 - step * i - 0.007, b = z0 - step * (i + 1) + (i === n - 1 ? 0.012 : 0), h = (v) => -0.0135 + 0.017 * Math.max(0, v) ** 1.25;
    flat('paint', a, b, h);
    // Rolled rear edge of the slat, seen from the driver's seat and the chase camera.
    out.paint.add(plainUv(proGrid(6, 3, (u, v) => { const x = x0 + (x1 - x0) * u, t = v * Math.PI / 2; return [x, body.topAt(x, b) + 0.0035 - 0.003 * v, b - 0.0008 * Math.sin(t), 0, Math.cos(t), -Math.sin(t)]; }), body), true);
  }
}

/**
 * Door mirrors: a painted cap over a black base with a gap line between them, flat below and with a hard lower edge, on a foot
 * that stands on the door. (x, y, z): middle of the glass, which faces the driver. `cap`: bucket of the upper half.
 */
export function mirrors(k, x, y, z, cap = 'paint') {
  const { body, out } = k, split = -0.03, N = 11, C = 5;
  // Seen from behind, outward to the right: [out, up, radius of the corner].
  const shape = [[-0.098, -0.05, 0.012], [0.07, -0.056, 0.014], [0.1, -0.022, 0.03], [0.088, 0.05, 0.026], [-0.074, 0.06, 0.026], [-0.103, 0.0, 0.03]];
  const outline = shape.flatMap(([px, py, r], i) => {
    const to = ([qx, qy]) => { const l = Math.hypot(qx - px, qy - py), t = Math.min(r, l * 0.45) / l; return [px + (qx - px) * t, py + (qy - py) * t]; };
    const a = to(shape[(i + shape.length - 1) % shape.length]), b = to(shape[(i + 1) % shape.length]);
    return Array.from({ length: C }, (_, j) => { const t = j / (C - 1), s = 1 - t; return [a[0] * s * s + 2 * px * s * t + b[0] * t * t, a[1] * s * s + 2 * py * s * t + b[1] * t * t]; });
  });
  /** The part of the outline above (dir 1) or below (-1) the height h, its two new corners doubled so that they stay sharp. */
  const half = (h, dir) => {
    const list = [], n = outline.length;
    for (let i = 0; i < n; i++) {
      const p = outline[i], q = outline[(i + 1) % n], u = (p[1] - h) * dir, v = (q[1] - h) * dir;
      if (u > 0) list.push(p);
      if (u > 0 !== v > 0) { const t = u / (u - v), c = [p[0] + (q[0] - p[0]) * t, h]; list.push(c, c); }
    }
    return list;
  };
  const turn = (g) => g.rotateY(-0.16).translate(x, y, z);
  // Towards the front the cap falls to the gap line and draws in at the outside; the base follows it.
  const hull = (pts, h, grow, long = 0.104) => proSweep(N, pts.length, (i, j) => {
    const t = i / (N - 1) * 0.985, [px, py] = pts[j], r = Math.cos(t * Math.PI / 2) ** 0.5;
    return [-0.02 + (px + 0.02) * (0.25 + 0.75 * r) * grow, h + (py - h) * r, long * Math.sin(t * Math.PI / 2)];
  });
  out[cap].add(turn(plainUv(withUv(hull(half(split, 1), split, 1)), body)), true);
  out.trim.add(turn(hull(half(split - 0.003, -1), split - 0.003, 0.985)), true);
  out.dark.add(turn(hull(outline.map(([a, b]) => [a * 0.95, split + (b - split) * 0.88]), split, 0.95, 0.094)), true); // what the gap shows
  out.trim.add(turn(proSweep(2, outline.length, (i, j) => [outline[j][0] * 0.975, outline[j][1] * 0.965, -0.011 * i - 0.0005])), true);
  const glass = new THREE.Shape(outline.map(([a, b]) => new THREE.Vector2(-a * 0.91, b * 0.88)));
  // Both glasses have uv 0..1 from left to right as the driver sees them, for the picture of js/car/mirrors.js.
  const left = turn(new THREE.ShapeGeometry(glass).rotateY(Math.PI).translate(0, 0, -0.0125)), right = left.clone(), q = right.attributes.position, m = right.attributes.normal, ix = right.index.array;
  for (let i = 0; i < q.count; i++) { q.setX(i, -q.getX(i)); m.setX(i, -m.getX(i)); }
  for (let i = 0; i < ix.length; i += 3) [ix[i + 1], ix[i + 2]] = [ix[i + 2], ix[i + 1]];
  out.mirror.add(fitGlass(left)).add(fitGlass(right));
  // Foot: a flat arm out of the base, wider where it stands on the plate at the window corner.
  const foot = [x - 0.183, y - 0.068, z + 0.028];
  out.trim.add(proSweep(9, 16, (i, j) => {
    const t = i / 8, e = t * t * (3 - 2 * t), a = j / 16 * Math.PI * 2, f = (v) => Math.sign(v) * Math.abs(v) ** 0.7;
    return [x - 0.045 + (foot[0] - x + 0.045) * t, y - 0.052 + (foot[1] - y + 0.052) * e + f(Math.sin(a)) * (0.0075 + 0.0105 * e), z + 0.022 + (foot[2] - z - 0.022) * t + f(Math.cos(a)) * (0.022 + 0.026 * e)];
  }), true);
  out.trim.add(roundBox(0.02, 0.05, 0.125, 0.007, 2).rotateZ(0.32).translate(foot[0] - 0.004, foot[1], foot[2]), true);
}

/** Everything on the Raijin besides skin, glasshouse and seats; returns the exhaust tips. `k`: the kit of buildModel() (model.js). */
export function buildRaijin(k) {
  const { body, d, out } = k, L = body.outline.length, p = k.parts, at = (z) => body.outline.sAtZ(z);
  const painted = (a, b, section, taper) => skinUv(body.sweep(a, b, section, { taper }), body, (u, v, y) => [a + (b - a) * u, y]);
  const cut = (name) => d.cuts.find((c) => c.name === name), box = (s0, s1, y0, y1) => [[s0, y0], [s1, y0], [s1, y1], [s0, y1]];
  // Nose: deep dark lamps in the corners, a low mesh with two bars between them, the cooler deep in the mouth, side intakes and a
  // brake duct in front of each wheel.
  k.picture('head', 'lampHead');
  headLamp(k, cut('head'), { depth: 0.08, bulbs: [[0.72, 0.632, 0.049, 'projector'], [0.56, 0.629, 0.043, 'reflector'], [0.873, 0.633, 0.036, 'amber']] });
  recess(k, cut('grille'), 0.055, { floor: 'grille', rep: 13 });
  for (const y of [0.614, 0.642]) out.gloss.add(body.sweep(-0.347, 0.347, [[-0.012, y - 0.004], [-0.01, y + 0.004], [-0.034, y + 0.006], [-0.034, y - 0.006]], { div: 0.06 }));
  recess(k, cut('mouth'), 0.09, { floor: 'cooler', rep: [1.4, 4.6, 0.25] });
  recess(k, cut('sideIntake'), 0.07, { floor: 'grille', rep: 13 });
  // A painted frame stands around each corner intake, two slats cross it.
  out.paint.add(skinUv(body.loft(cut('sideIntake'), [[1, -0.001, 0.015], [1, 0.0045, 0.0135], [1, 0.0068, 0.011], [1, 0.0075, 0.005], [1, 0.0068, 0.0012], [1, 0.004, -0.0008], [1, -0.022, -0.005]], { flat: true }), body, (s, y) => [s, y]), true);
  for (const y of [0.308, 0.341]) out.gloss.add(body.sweep(0.562, 0.838, [[-0.008, y - 0.003], [-0.006, y + 0.003], [-0.032, y + 0.006], [-0.032, y - 0.004]], { div: 0.04 }), true);
  recess(k, cut('duct'), 0.05);
  marker(k, ['lampAmber'], box(0.6, 0.755, 0.428, 0.456));
  marker(k, ['lampAmber'], box(at(0.862), at(0.806), 0.7, 0.722));
  // Two layers under the bumper: a painted step that belongs to it, a thin black blade below; painted skirts over a black sill.
  const front = k.as('carbonFront'), wing = k.as('carbonWing');
  out.paint.add(painted(-1.14, 1.14, [[0, 0.254], [0.014, 0.249], [0.02, 0.244], [0.034, 0.224], [0.036, 0.217], [0.03, 0.212], [-0.03, 0.21], [-0.03, 0.254]], 0.12));
  if (p.front === 'stock') front.out.trim.add(body.sweep(-1.14, 1.14, [[0.022, 0.212], [0.024, 0.2], [0.07, 0.194], [0.075, 0.189], [0.072, 0.182], [0.05, 0.176], [-0.1, 0.17], [-0.1, 0.212]], { taper: 0.3 }));
  else if (p.front === 'deep') frontLip(front, 0.224, 1.14);
  else splitter(front, 0.224, 0.86, 0.4);
  const s0 = at(d.axle - d.arch - 0.015), s1 = at(-d.axle + d.arch + 0.015);
  out.paint.add(painted(s0, s1, [[0, 0.276], [0.012, 0.271], [0.034, 0.247], [0.04, 0.238], [0.034, 0.202], [0, 0.194], [-0.02, 0.194], [-0.02, 0.276]], 0.12), true);
  out.trim.add(body.sweep(s0, s1, [[0.03, 0.2], [0.05, 0.191], [0.05, 0.179], [0.03, 0.166], [-0.03, 0.166], [-0.03, 0.2]], { taper: 0.12 }), true);
  // Tail: two round lamps a side in shallow dishes, the outer one bigger; the plate in its own recess in the bumper.
  k.picture('tail', 'raijinTail');
  tailLamp(k, cut('tailOuter'), 0.052, 0.015);
  tailLamp(k, cut('tailInner'), 0.05, 0.01);
  plateRecess(k, cut('plate'));
  recess(k, cut('outlet'), 0.05, { floor: 'grille', rep: 13 });
  marker(k, ['reverse', 'lampAmber'], box(0.575, 0.76, 0.492, 0.522), true);
  // Under the bumper: a wide opening with a tray that rises to the rear, thin fins, the pipe on the left and the towing eye on the right.
  recess(k, cut('valance'), 0.13);
  out.trim.add(body.loft(cut('valance'), [[1, -0.003, 0.024], [1, 0.0055, 0.0225], [1, 0.0075, 0.019], [1, 0.0075, 0.003], [1, 0.005, 0], [1, -0.02, -0.003]]), true); // black frame of the diffuser
  const zR = d.outline[d.outline.length - 1][1], floorAt = (z) => 0.166 + 0.13 * Math.max(0, (zR + 0.4 - z) / 0.4) ** 1.5;
  out.trim.add(proGrid(2, 10, (u, v) => { const z = zR + 0.4 - 0.385 * v, e = 0.01, m = (floorAt(z + e) - floorAt(z - e)) / (2 * e), l = Math.hypot(1, m); return [0.4 - 0.8 * u, floorAt(z), z, 0, -1 / l, m / l]; }));
  for (const x of [0.07, 0.2, 0.33]) out.gloss.add(plate(x, 0.006, [[zR + 0.36, 0.172], [zR + 0.32, 0.15], [zR + 0.06, 0.158], [zR - 0.012, 0.185], [zR - 0.004, 0.292], [zR + 0.13, 0.232]], 0.008), true);
  out.gloss.add(roundBox(0.8, 0.007, 0.024, 0.003, 1).translate(0, floorAt(zR + 0.02) + 0.003, zR + 0.018));
  if (p.exhaust === 'stock') towHook(k, -0.52, 0.262, zR - 0.004, -1); // the other exhausts have a pipe there
  if (p.bonnet === 'stock') louvres(k, 0.4, 0.55, 1.36, 1.1);
  else if (p.bonnet === 'scoop') scoop(k, { half: 0.24, z0: 1.55, z1: 1.0, h: 0.055 });
  if (p.wing === 'stock') gtWing(wing);
  else if (p.wing === 'race') proWing(wing, { span: 1.6, zLE: -1.98, yLE: 1.27, x: 0.42, sticker: false });
  // Small parts of the cabin and the doors.
  cowl(k); wipers(k); handles(k, cut('handle'));
  mirrors(k, 0.96, 1.005, 0.4);
  out.bonnetParts.add(roundBox(0.022, 0.009, 0.026, 0.004, 2).rotateX(0.07).translate(0.2, body.topAt(0.2, 0.99) + 0.004, 0.99), true); // washer jets
  const zA = -0.9, yA = k.cabin.roofAt(0, zA);
  out.trim.add(roundBox(0.03, 0.014, 0.06, 0.006, 3).rotateX(-0.12).translate(0, yA + 0.004, zA));
  out.trim.add(new THREE.CylinderGeometry(0.0016, 0.0034, 0.19, 10).translate(0, 0.095, 0).rotateX(-0.95).translate(0, yA + 0.008, zA - 0.008));
  banner(out.sticker, k.cabin, 0.82, 0.93, 74, ATLAS_DECALS.banner);
  decal(out.sticker, body, 0.5, 0.2, 0.6, 0.644, ATLAS_DECALS.wing);
  // Exhaust last: everything of chrome before it is plain metal, only the tips use the rest of the picture.
  k.picture('chrome', 'chromeHeat');
  for (let i = 0; i < out.chrome.uv.length; i++) out.chrome.uv[i] = i % 2 ? 0.5 : 0.02;
  const pipes = { stock: [[0.5, 0.06]], twin: [[0.5, 0.054], [-0.5, 0.054]], quad: [[0.44, 0.045], [0.55, 0.045], [-0.44, 0.045], [-0.55, 0.045]] }[p.exhaust];
  return pipes.map(([x, r]) => tip(k, x, 0.25, -2.375, r));
}
