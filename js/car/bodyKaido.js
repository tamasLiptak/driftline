// The Kaido's own parts on top of its skin (DESIGNS.kaido86): dark lamp rows with depth, bolt-on arches, skirts, lips, duck tail,
// square mirrors, exhaust and the small parts.
import * as THREE from 'three';
import { Bucket, roundBox } from './shell.js';
import { ATLAS_DECALS } from './paint.js';
import { stanceOf } from './stance.js';
import { fitGlass } from './mirrors.js';
import { proGrid, proSweep } from './solids.js';
import { bezel, clear, lensCell, squareLamp } from './lamps.js';
import { decal, banner, recess, frame, cowl, scoop, screenWipers, onGlass, louvres, plainUv, proWing, frontLip, splitter } from './bodyParts.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), ramp = (a, b, v) => Math.min(1, Math.max(0, (v - a) / (b - a)));

/**
 * Pressed part with hard folds: ring i < n of corners j < m from at(i, j) -> [x, y, z]. Smooth along the way, every side flat across it
 * except at the corners in `soft`, both ends shut.
 */
function folded(n, m, at, soft = []) {
  const P = Array.from({ length: n }, (_, i) => Array.from({ length: m }, (_, j) => V(...at(i, j)))), b = new Bucket(), a = V(), c = V(), o = P[0][0];
  let volume = 0;
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < m; j++) {
    const p = P[i][j], q = P[i][(j + 1) % m], r = P[i + 1][(j + 1) % m], s = P[i + 1][j];
    for (const [u, v, w] of [[p, q, r], [p, r, s]]) volume += a.subVectors(u, o).dot(c.subVectors(v, o).cross(w.clone().sub(o)));
  }
  const out = volume > 0, along = (i, j) => c.subVectors(P[Math.min(n - 1, i + 1)][j], P[Math.max(0, i - 1)][j]);
  // Outward normal of the side between corner j and the next one, at every ring.
  const side = P.map((ring, i) => ring.map((p, j) => V().subVectors(ring[(j + 1) % m], p).cross(along(i, j)).normalize().multiplyScalar(out ? 1 : -1)));
  for (let j = 0; j < m; j++) {
    const k = (j + 1) % m, first = b.size;
    for (let i = 0; i < n; i++) {
      const normal = (corner, other) => { a.copy(side[i][j]); if (soft.includes(corner)) a.add(side[i][other]).normalize(); return a; };
      b.vert(...P[i][j].toArray(), ...normal(j, (j + m - 1) % m).toArray(), 0, 0); b.vert(...P[i][k].toArray(), ...normal(k, k).toArray(), 0, 0);
    }
    for (let i = 0; i < n - 1; i++) { const f = first + i * 2; if (out) b.quad(f, f + 1, f + 3, f + 2); else b.quad(f, f + 2, f + 3, f + 1); }
  }
  for (const i of [0, n - 1]) {
    const centre = (ring) => ring.reduce((s, p) => s.add(p), V()).divideScalar(m), mid = centre(P[i]);
    const dir = a.subVectors(mid, centre(P[i ? n - 2 : 1])).normalize().toArray(), f = b.vert(...mid.toArray(), ...dir, 0, 0);
    for (const p of P[i]) b.vert(...p.toArray(), ...dir, 0, 0);
    for (let j = 0; j < m; j++) { const u = f + 1 + j, v = f + 1 + (j + 1) % m; if (out === i > 0) b.i.push(f, u, v); else b.i.push(f, v, u); }
  }
  return b.build();
}

/** Wheel opening of the bolt-on arches: round about the wheel as it sits in the lowered body, so the tire fills it evenly. */
export const ARCH = { r: 0.319, y: 0.295 + stanceOf('kaido86').drop - 0.005, wide: 0.05 };

/** Place on the flank without its creases, `off` metres out: the arches lie flat across the steps of the bumpers. */
function smooth(body, z, y, off) {
  const F = body.frame(body.outline.sAtZ(z)), o = F.o, k = body.insetAt(F, y, true) - off;
  return [o.x - o.nx * k, y, o.z - o.nz * k];
}

/** Bolt-on arch around the axle at z: a flat outer face with a hard edge on both sides that turns in to the wheel, down to the sill. */
function boltArch(k, z) {
  const { body, d, out } = k, { r, y: yc, wide } = ARCH, N = 40, S = 3, low = d.sill + 0.004;
  // [metres from the wheel opening, outward]
  const section = [[0, -0.06], [0, 0.0235], [0.0025, 0.0265], [wide - 0.0055, 0.026], [wide - 0.0015, 0.0225], [wide, -0.012]];
  out.trim.add(folded(N + 1 + 2 * S, section.length, (i, j) => {
    const [g, off] = section[j], t = i - S, a = Math.PI * Math.min(1, Math.max(0, t / N)), down = t < 0 ? -t / S : t > N ? (t - N) / S : 0;
    return smooth(body, z + (r + g) * Math.cos(a), yc + (r + g) * Math.sin(a) + (low - yc) * down, off);
  }), true);
}

/** Skirt between the arches; towards both wheels it rises and stands out as a straight wedge that closes to the arch. */
function skirt(k) {
  const { body, d, out } = k, end = d.axle - ARCH.r - 0.004, flare = 0.21, zs = [end, end - flare / 2, end - flare, end - flare - 0.02, 0.3, 0, -0.3];
  const z = [...zs, ...zs.slice(0, 4).reverse().map((v) => -v)];
  out.trim.add(folded(z.length, 6, (i, j) => {
    const e = ramp(end - flare, end, Math.abs(z[i])), top = 0.258 + 0.115 * e, stand = 0.02 + 0.016 * e;
    const [off, y] = [[-0.03, top], [0.004, top], [stand, top - 0.03 - 0.02 * e], [stand + 0.003, 0.176], [stand - 0.004, 0.166], [-0.05, 0.166]][j];
    return smooth(body, z[i], y, off);
  }), true);
  for (const at of [0.56, -0.56]) out.dark.add(roundBox(0.012, 0.02, 0.07, 0.003, 1).translate(smooth(body, at, 0.18, 0.02)[0], 0.178, at), true); // jacking notches
}

/** Nose between bonnet edge and bumper: a dark row, everything in it stands in its own frame behind the edge of the skin. */
function nose(k, cut) {
  const { body, d, out } = k, bar = (bucket, s, section) => out[bucket].add(body.sweep(-s, s, section, { div: 0.08 }));
  frame(k, cut, 0.095);
  k.picture('head', 'lampHead');
  squareLamp(k, [[0.428, 0.584], [0.736, 0.584], [0.732, 0.687], [0.428, 0.692]]);
  const corner = [[0.761, 0.584], [0.939, 0.584], [0.92, 0.673], [0.757, 0.685]], amber = { round: 0.008, pts: corner };
  bezel(k, amber, 0.008, { wide: 0.009 });
  lensCell(k, 'lampAmber', corner.map(([s, y], i) => [s + (i % 3 ? -0.0015 : 0.0015), y + (i < 2 ? 0.0015 : -0.0015)]), { set: 0.015, ribs: 13, amp: 0.0016 });
  clear(k, amber, 0.0095);
  // Grille: a black frame, slats one behind the edge of the other, the mesh well behind them.
  const grille = { centre: true, round: 0.006, pts: [[0, 0.579], [0.408, 0.579], [0.408, 0.697], [0, 0.7]] };
  bezel(k, grille, 0.009, { deep: 0.06 });
  k.patch('grille', 'grille', [[0, 0.575], [0.41, 0.575], [0.41, 0.7], [0, 0.7]], -0.066, { nu: 16, rep: [5, 1.4] });
  for (const y of [0.598, 0.6175, 0.637, 0.6565, 0.676]) bar('trim', 0.407, [[-0.016, y - 0.003], [-0.0145, y + 0.0012], [-0.017, y + 0.0035], [-0.05, y + 0.009], [-0.05, y + 0.005]]);
  bar('chrome', 0.403, [[-0.0085, 0.5835], [-0.0065, 0.5845], [-0.0065, 0.5875], [-0.0085, 0.5885], [-0.013, 0.586]]);
  // Bumper: a long slot between slim lamps, below it the intake with the cooler.
  const at = (name) => d.cuts.find((c) => c.name === name);
  recess(k, at('slot'), 0.05, { floor: 'grille', rep: 13 });
  bar('trim', 0.396, [[-0.01, 0.412], [-0.0085, 0.4155], [-0.01, 0.419], [-0.045, 0.4185], [-0.045, 0.4125]]);
  recess(k, at('mouth'), 0.13);
  for (let i = 0; i < 6; i++) { const y = 0.246 + i * 0.0125; bar('cooler', 0.58, [[-0.112, y], [-0.109, y + 0.003], [-0.112, y + 0.006], [-0.129, y + 0.006], [-0.129, y]]); }
  for (const y of [0.266, 0.292]) bar('trim', 0.63, [[-0.014, y - 0.0025], [-0.012, y + 0.001], [-0.014, y + 0.0045], [-0.05, y + 0.008], [-0.05, y + 0.003]]);
  // Uprights in the intake.
  for (const s of [0, 0.32]) out.trim.add(body.sweep(s - 0.007, s + 0.007, [[-0.012, 0.236], [-0.012, 0.324], [-0.05, 0.324], [-0.05, 0.236]], { div: 0.014 }), s > 0);
  const marker = at('marker'), [m0, m1] = [marker.pts[0], marker.pts[2]];
  bezel(k, { ...marker, pts: marker.pts }, 0.003, { wide: 0, deep: 0.03 });
  lensCell(k, 'lampAmber', [[m0[0] + 0.004, m0[1] + 0.004], [m1[0] - 0.004, m0[1] + 0.004], [m1[0] - 0.004, m1[1] - 0.004], [m0[0] + 0.004, m1[1] - 0.004]], { set: 0.004, ribs: 20 });
}

/** Tail: a bright strip under the edge of the panel, the lamps deep in a dark band, the plate in its own hollow between them. */
function tail(k, cut) {
  const { body, out } = k, L = body.outline.length, across = (bucket, s, section) => out[bucket].add(body.sweep(L - s, L + s, section, { div: 0.07 }));
  frame(k, cut, 0.055);
  k.picture('tail', 'kaidoTail');
  const y0 = 0.611, y1 = 0.735, box = (a, b, lo = y0, hi = y1) => [[a, lo], [b, lo], [b - (b > 0.9 ? 0.017 : 0), hi], [a, hi]], lamp = { rear: true, round: 0.008, pts: box(0.352, 0.934) };
  bezel(k, lamp, 0.006, { deep: 0.04 });
  out.trim.add(body.loft(lamp, [[1, -0.022], [0.5, -0.022], [0.02, -0.022]]), true); // the back between the cells
  for (const [bucket, a, b, rect] of [['tail', 0.355, 0.43, [0.75, 0, 1, 1]], ['reverse', 0.434, 0.5, [0, 0, 1, 1]], ['tail', 0.504, 0.727, [0, 0, 0.75, 1]], ['lampAmber', 0.731, 0.931, [0, 0, 1, 1]]])
    lensCell(k, bucket, box(a, b, y0 + 0.003, y1 - 0.003), { set: 0.013, rear: true, ribs: 8, lying: true, amp: 0.0015, rect });
  clear(k, lamp, 0.0075);
  // Middle: a dark panel with three grooves on each side, the plate deeper in it under two small lamps.
  const panel = [[0.198, 0.608], [0.342, 0.608], [0.342, 0.738], [0.198, 0.738]];
  bezel(k, { rear: true, round: 0.006, pts: panel }, 0.011, { deep: 0.04, wide: 0.002 });
  k.patch('trim', null, panel, -0.018, { rear: true, nv: 2 });
  for (let i = 0; i < 4; i++) out.trim.add(body.sweep(L - 0.334, L - 0.206, [0, 1, 2, 3].map((j) => [[-0.02, -0.0125, -0.0125, -0.02][j], 0.6195 + i * 0.0285 + [0, 0.002, 0.0195, 0.0215][j]]), { div: 0.05 }), true);
  k.plate('86-DRFT', 0.665, -1, 0.33, 0.108, -0.03);
  const z = body.wall(L, 0.665, -0.03, V()).z;
  out.trim.add(roundBox(0.332, 0.11, 0.028, 0.002, 1).translate(0, 0.665, z + 0.015)); // holder of the plate
  out.trim.add(roundBox(0.06, 0.012, 0.03, 0.004, 2).translate(0.095, 0.7315, z - 0.008), true);
  const lens = roundBox(0.042, 0.006, 0.016, 0.0025, 2).rotateX(0.3).translate(0.095, 0.7245, z - 0.012), uv = lens.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.75, 1 - 128 / 288); // middle of the lit lens in the lamp picture
  out.head.add(lens, true);
  across('chrome', 0.95, [[-0.004, 0.7475], [0.003, 0.7485], [0.0045, 0.7515], [0.003, 0.7545], [-0.004, 0.7555]]);
  // Lock of the hatch.
  const lock = body.wall(L, 0.806, 0, V()), n = body.wallNormal(L, 0.806, V()), turn = Math.atan2(n.y, -n.z);
  const round = (r, h, to) => new THREE.CylinderGeometry(r, r, h, 20).rotateX(-Math.PI / 2 + turn).translate(0, lock.y + n.y * to, lock.z + n.z * to);
  out.trim.add(round(0.0135, 0.006, 0.001)); out.chrome.add(round(0.0105, 0.008, 0.002)); out.dark.add(round(0.004, 0.0086, 0.002));
}

/**
 * Duck tail on the edge of the hatch: hollow on top, a 14 mm rear edge with small radii, a thick root over the edge of the panel. Towards the
 * corners of the hatch it sinks and narrows until it is gone. `rubber`: bucket of the thin black line at its foot.
 */
function duckTail(k, rubber) {
  const { body, out } = k, L = body.outline.length, N = 81, end = 0.9, foot = -1.955, o = {}, last = body.round(L - end, Math.PI / 2, V());
  // [share of the way to the front foot, metres behind the edge of the panel, up]: hollow face, rear edge, underside, root in the panel.
  const wing = [[1, 0, -0.004], [0.84, 0, 0.002], [0.68, 0, 0.007], [0.52, 0, 0.0135], [0.36, 0, 0.0215], [0.18, 0, 0.0325], [0, 0, 0.046], [0, 0.026, 0.0635], [0, 0.0415, 0.0745],
    [0, 0.0438, 0.0752], [0, 0.0459, 0.0741], [0, 0.0516, 0.0663], [0, 0.0519, 0.0642], [0, 0.0503, 0.0623], [0, 0.036, 0.05], [0, 0.0235, 0.034], [0, 0.0155, 0.015], [0, 0.0115, -0.004], [0, 0.009, -0.016], [0.5, 0, -0.02]];
  /** Where ring i stands: t 0 in the middle to 1 at an end, how much of the tail is left there, the side of the car. */
  const at = (i) => { const u = 1 - 2 * i / (N - 1), t = Math.abs(u) ** 0.85, e = ramp(1, 0.5, t); return { t, up: e * e * (3 - 2 * e), side: Math.sign(u) || 1 }; };
  /** Point of ring i, w from the edge of the panel to the front foot on the deck; both lines meet at the ends. */
  const ring = (i, w, back, h) => {
    const { t, up, side } = at(i), p = body.round(L - end * t, Math.PI / 2, V());
    p.x += (last.x * t - p.x) * w; p.z += (foot + (last.z - foot) * t ** 6 - p.z) * w;
    const y = body.topAt(p.x, p.z) + h * up + 0.0015 * (1 - up);
    body.outline.at(L - end * t, o);
    return [(p.x + o.nx * back * up) * side, y, p.z + o.nz * back * up];
  };
  out.paint.add(plainUv(folded(N, wing.length, (i, j) => ring(i, ...wing[j]), wing.map((_, j) => j).slice(1, -2)), body));
  // Rubber: on the deck, and where the underside comes out of the rounded edge of the panel.
  // Both lines get thinner towards the corners of the hatch and sink into the skin there.
  const thin = (t) => ramp(1, 0.8, t) ** 0.5, sunk = (t, v) => (v > 0 ? v - (v + 0.001) * (1 - thin(t)) : v);
  rubber.add(folded(N, 4, (i, j) => { const { t } = at(i), p = ring(i, 0.98 + [0.07, 0.05, -0.05, -0.07][j] * thin(t), 0, 0); return [p[0], p[1] + sunk(t, [-0.004, 0.0028, 0.0028, -0.004][j]), p[2]]; }));
  rubber.add(folded(N, 4, (i, j) => {
    const { t, up, side } = at(i), s = L - end * t, a = Math.PI / 2 * (1 - up ** 1.5), p = body.round(s, a, V());
    const [out, wide] = [[-0.003, -0.004], [0.0025, -0.003], [0.0025, 0.002], [-0.003, 0.003]][j], off = sunk(t, out), down = wide * thin(t), away = off * Math.cos(a) + down * Math.sin(a);
    body.outline.at(s, o);
    return [(p.x + o.nx * away) * side, p.y + off * Math.sin(a) - down * Math.cos(a), p.z + o.nz * away];
  }));
}

/** Column and height [i, t] of the glasshouse near the front corner of the door window, from length z and height y. */
function onSide(cabin, z, y) {
  const p = V(), up = V(), on = V();
  let i = cabin.windows[0][0], t = 0.25;
  for (let n = 0; n < 8; n++) {
    cabin.point(i, t, p); cabin.point(i, t + 0.01, up).sub(p); cabin.point(i + 0.5, t, on).sub(p);
    const rise = (y - p.y) / up.y;
    t += rise * 0.01; i += (z - p.z - up.z * rise) / on.z * 0.5;
  }
  return [i, t];
}

/**
 * Black triangle that fills the front corner of the door window: over the rubber of the window, along its sloping front edge. It follows the
 * glass; its back stays outside the pillar, whose other side is the lining the driver sees.
 */
function cornerPlate(cabin) {
  // Front, top and rear corner as [z, y, rounding], then the outline as points around the middle.
  const corners = [[0.485, 0.913, 0.012], [0.335, 1.002, 0.006], [0.335, 0.913, 0.006]], loop = [];
  corners.forEach(([z, y, r], c) => {
    const way = [corners[(c + 2) % 3], corners[(c + 1) % 3]].map(([a, b]) => new THREE.Vector2(a - z, b - y).setLength(r)), [from, to] = way;
    for (let e = 0; e <= 4; e++) { const u = e / 4, a = (1 - u) ** 2, b = u * u; loop.push([z + from.x * a + to.x * b, y + from.y * a + to.y * b]); }
  });
  for (let c = 2; c >= 0; c--) { const at = c * 5 + 4, [a, b] = [loop[at], loop[(at + 1) % loop.length]]; loop.splice(at + 1, 0, ...[1, 2, 3, 4, 5].map((q) => [a[0] + (b[0] - a[0]) * q / 6, a[1] + (b[1] - a[1]) * q / 6])); }
  const mid = [0.375, 0.94], n = V(), edge = V();
  // From the middle of the back over the edge to the middle of the face: [size, metres above the glass, how far the normal leans out].
  const rings = [[0.02, 0.0008, -0.01], [0.5, 0.0008, -0.01], [1, 0.0008, -0.01], [1, 0.0008, 1], [1, 0.0055, 1], [1, 0.0055, 0.6], [0.97, 0.0075, 0.3], [0.97, 0.0075, 0], [0.5, 0.0075, 0], [0.02, 0.0075, 0]];
  const place = Object.fromEntries([0.02, 0.5, 0.97, 1].map((size) => [size, loop.map(([z, y]) => onSide(cabin, mid[0] + (z - mid[0]) * size, mid[1] + (y - mid[1]) * size))]));
  return proGrid(loop.length + 1, rings.length, (u, v) => {
    const c = Math.round(u * loop.length) % loop.length, [z, y] = loop[c], [size, off, lean] = rings[Math.round(v * (rings.length - 1))], p = onGlass(cabin, ...place[size][c], off);
    n.copy(onGlass(cabin, ...place[size][c], off + 0.01)).sub(p).normalize().multiplyScalar(lean < 0 ? -1 : 1 - lean);
    return [...p.toArray(), ...n.add(edge.set(0, y - mid[1], z - mid[0]).setLength(Math.max(0, lean))).normalize().toArray()];
  });
}

/** Square door mirrors: a box with broken edges that tapers forward, on an arm from the plate in the corner of the window. (x, y, z): middle of the glass. */
function mirrors(k, x, y, z) {
  const { cabin, out } = k, w = 0.0875, h = 0.055, C = 4;
  /** Rectangle with rounded corners, w and h half its size: 4 C points. */
  const box = (w, h, r) => [[1, 1], [-1, 1], [-1, -1], [1, -1]].flatMap(([sx, sy], q) => Array.from({ length: C }, (_, i) => { const a = (q + i / (C - 1)) * Math.PI / 2; return [sx * (w - r) + r * Math.cos(a), sy * (h - r) + r * Math.sin(a)]; }));
  const turn = (g) => g.rotateY(-0.16).translate(x, y, z);
  // Rings from the rear edge to the front face: [z, size, height, corner, shift inwards].
  const rings = [[-0.004, 1, 1, 0.014, 0], [0.001, 1.012, 1.02, 0.015, 0], [0.03, 0.985, 0.975, 0.016, 0.001], [0.064, 0.9, 0.87, 0.018, 0.006], [0.079, 0.83, 0.79, 0.02, 0.01], [0.086, 0.68, 0.62, 0.02, 0.014]];
  const shape = rings.map(([, a, b, r]) => box(w * a, h * b, r));
  out.trim.add(turn(proSweep(rings.length, 4 * C, (i, j) => [shape[i][j][0] - rings[i][4], shape[i][j][1], rings[i][0]])), true);
  out.gloss.add(turn(proSweep(2, 4 * C, (i, j) => { const q = shape[0][j]; return [q[0] * (0.965 - 0.01 * i), q[1] * (0.95 - 0.015 * i), -0.0035 - 0.003 * i]; })), true);
  // Both glasses have uv 0..1 from left to right as the driver sees them, for the picture of js/car/mirrors.js.
  const pane = new THREE.Shape(box(w * 0.93, h * 0.89, 0.011).map(([a, b]) => new THREE.Vector2(-a, b)));
  const left = turn(new THREE.ShapeGeometry(pane).rotateY(Math.PI).translate(0, 0, -0.0085)), right = left.clone(), q = right.attributes.position, m = right.attributes.normal, ix = right.index.array;
  for (let i = 0; i < q.count; i++) { q.setX(i, -q.getX(i)); m.setX(i, -m.getX(i)); }
  for (let i = 0; i < ix.length; i += 3) [ix[i + 1], ix[i + 2]] = [ix[i + 2], ix[i + 1]];
  out.mirror.add(fitGlass(left)).add(fitGlass(right));
  // A stubby arm from the housing into the plate; every corner of it ends on the glasshouse.
  out.trim.add(cornerPlate(cabin), true);
  const around = [[1, 0.5], [0.5, 1], [-0.5, 1], [-1, 0.5], [-1, -0.5], [-0.5, -1], [0.5, -1], [1, -0.5]], foot = around.map(([a, b]) => onGlass(cabin, ...onSide(cabin, z - 0.036 + a * 0.024, y - 0.026 + b * 0.015), 0.002));
  out.trim.add(folded(5, 8, (i, j) => {
    const t = i / 4, [a, b] = around[j], from = [x - w + 0.03, y - 0.022 + b * 0.017, z + 0.032 + a * 0.024], q = foot[j].toArray();
    return from.map((v, c) => v + (q[c] - v) * (c === 1 ? t * t : t));
  }), true);
}

/** Pull-up handles flush in the doors: a black frame around a hollow (cut `handle`), a flap hinged at its upper edge, the lock under it. */
function handles(k, cut) {
  const { body, out } = k, [[a, lo], , [b, hi]] = cut.pts, p = V();
  bezel(k, cut, -0.002, { wide: 0.0045, deep: 0.018 });
  out.dark.add(body.loft(cut, [[1, 0], [1, -0.016], [0.5, -0.02], [0.02, -0.02]]), true);
  const s = [a + 0.004, b - 0.004], at = (i, y, off) => body.wall(s[i], y, off, p).toArray(), mid = lo + 0.012;
  out.gloss.add(folded(2, 5, (i, j) => at(i, ...[[hi - 0.002, -0.004], [hi - 0.005, 0.0008], [mid, 0.0014], [mid - 0.0025, -0.001], [hi - 0.004, -0.009]][j])), true);
  const where = body.wall(b - 0.03, lo - 0.028, 0, V()), n = body.wallNormal(b - 0.03, lo - 0.028, V()), yaw = Math.atan2(n.x, n.z);
  const round = (r, h, off) => new THREE.CylinderGeometry(r, r, h, 18).rotateX(Math.PI / 2).rotateY(yaw).translate(where.x + n.x * off, where.y, where.z + n.z * off);
  out.trim.add(round(0.0115, 0.004, 0.0005), true); out.chrome.add(round(0.0092, 0.006, 0.0008), true); out.dark.add(round(0.0022, 0.0064, 0.0008), true);
}

/** Tail pipe of steel with a rolled edge and a dark inside, held by a loop of wire in a rubber; returns its opening. */
function pipe(k, x, y, z, r) {
  const { out } = k, lathe = (pts) => new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a * r, b)).reverse(), 32).rotateX(Math.PI / 2).rotateX(0.04).translate(x, y, z);
  out.chrome.add(lathe([[0.86, 0.12], [0.87, 0.012], [0.9, 0.002], [0.95, 0], [0.99, 0.003], [1, 0.01], [1, 0.16], [0.97, 0.166], [0.8, 0.19], [0.62, 0.2], [0.6, 0.42]]));
  out.dark.add(new THREE.CircleGeometry(r * 0.87, 24).rotateY(Math.PI).translate(x, y - 0.003, z + 0.085));
  const hoop = new THREE.CatmullRomCurve3([[0.3, 0.9, 0.1], [0.45, 1.5, 0.085], [0, 1.95, 0.08], [-0.45, 1.5, 0.085], [-0.3, 0.9, 0.1]].map(([a, b, c]) => V(x + a * r, y + b * r, z + c)));
  out.chrome.add(new THREE.TubeGeometry(hoop, 14, 0.0035, 6));
  out.trim.add(roundBox(0.03, 0.034, 0.018, 0.007, 2).translate(x, y + r * 1.85 + 0.006, z + 0.08));
  return V(x, y, z);
}

/** Towing eye on a stem that comes out of the front bumper, or down from the floor behind the rear one (`hang`). */
function towEye(k, x, y, z, hang = false) {
  const stem = new THREE.CylinderGeometry(0.007, 0.007, 0.12, 10);
  k.out.chrome.add(new THREE.TorusGeometry(0.02, 0.0055, 8, 24).rotateY(Math.PI / 2).translate(x, y, z));
  k.out.trim.add(hang ? stem.translate(x, y + 0.078, z) : stem.rotateX(Math.PI / 2).translate(x, y, z - 0.076));
}

/** Everything on the Kaido besides skin, glasshouse and seats; returns the exhaust tips. `k`: the kit of buildModel() (model.js). */
export function buildKaido(k) {
  const { body, d, out } = k, p = k.parts, L = body.outline.length, at = (z) => body.outline.sAtZ(z), cut = (name) => d.cuts.find((c) => c.name === name);
  nose(k, cut('nose'));
  // Lip: closed against the bumper, hollow in front, its edge turned down.
  const front = k.as('carbonFront'), end = at(d.axle + ARCH.r + ARCH.wide + 0.004);
  if (p.front === 'splitter') splitter(front, 0.226, 0.8, 0.36);
  else if (p.front === 'deep') frontLip(front, 'deep', 0.226, end - 0.01);
  else front.out.trim.add(body.sweep(-end, end, [[-0.02, 0.232], [0.004, 0.232], [0.011, 0.226], [0.017, 0.206], [0.034, 0.19], [0.056, 0.183], [0.061, 0.178], [0.06, 0.15], [0.054, 0.147], [-0.09, 0.15]], { div: 0.045 }));
  for (const z of [d.axle, -d.axle]) boltArch(k, z);
  skirt(k);
  // Rubber moulding with a bright line along the split, broken at the gaps of the door.
  for (const [a, b] of [[0.9, 0.7], [0.693, -0.534], [-0.541, -0.9]]) {
    out.trim.add(body.sweep(at(a), at(b), [[-0.004, 0.5425], [0.0075, 0.544], [0.0095, 0.548], [0.0095, 0.5645], [0.0075, 0.5685], [-0.004, 0.57]], { div: 0.12 }), true);
    out.chrome.add(body.sweep(at(a) + 0.003, at(b) - 0.003, [[0.008, 0.5575], [0.0108, 0.5582], [0.0108, 0.5614], [0.008, 0.562]], { div: 0.15 }), true);
  }
  tail(k, cut('band'));
  out.trim.add(folded(2, 4, (i, j) => { const y = i ? 0.118 : 0.31, lean = i ? -0.02 : 0; return [0.735 + [0.088, -0.092, -0.092, 0.088][j], y, -d.axle - 0.392 + lean + [0, 0, 0.005, 0.005][j]]; }), true); // mud flaps
  const wing = k.as('carbonWing');
  if (p.wing === 'stock') duckTail(wing, out.trim);
  else if (p.wing === 'race') proWing(wing, { span: 1.42, zLE: -1.94, yLE: 1.17, x: 0.34, sticker: false });
  if (p.bonnet === 'vented') louvres(k, 0.26, 0.42, 1.45, 1.2);
  else if (p.bonnet === 'scoop') scoop(k, { half: 0.22, z0: 1.5, z1: 1.0, h: 0.05 });
  // Small parts of the cabin and the doors.
  cowl(k);
  screenWipers(k, [{ root: 64, from: 70, to: 10, t0: 0.1, t1: 0.13 }, { root: 0, from: 6, to: -56, t0: 0.1, t1: 0.135 }, { root: k.cabin.columns, from: k.cabin.columns + 9, to: k.cabin.columns + 27, t0: 0.2, t1: 0.66, foot: 0.03, rear: true }]);
  mirrors(k, 0.885, 0.965, 0.42);
  handles(k, cut('handle'));
  out.bonnetParts.add(roundBox(0.02, 0.009, 0.024, 0.004, 2).rotateX(0.09).translate(0.2, body.topAt(0.2, 0.965) + 0.004, 0.965), true); // washer jets
  // Aerial on the right front wing, leaning like the pillar behind it.
  const ax = -0.752, az = 0.72, ay = body.topAt(ax, az), lean = (g) => g.rotateX(-0.72).rotateZ(0.12).translate(ax, ay, az);
  out.trim.add(lean(new THREE.CylinderGeometry(0.008, 0.0125, 0.018, 14).translate(0, 0.006, 0)));
  out.chrome.add(lean(new THREE.CylinderGeometry(0.0014, 0.0026, 0.34, 8).translate(0, 0.18, 0))); out.trim.add(lean(new THREE.SphereGeometry(0.0036, 8, 6).translate(0, 0.351, 0)));
  // Stickers: windscreen banner, one on each front wing and rear quarter.
  banner(out.sticker, k.cabin, 0.8, 0.925, 80, ATLAS_DECALS.banner);
  decal(out.sticker, body, 1.02, 0.736, 0.688, 0.738, ATLAS_DECALS.wing);
  decal(out.sticker, body, -0.61, -0.89, 0.69, 0.742, ATLAS_DECALS.quarter);
  if (p.front !== 'deep') towEye(k, -0.42, 0.19, body.wall(0.42, 0.26, 0, V()).z + 0.022);
  const zR = body.wall(L, 0.26, 0, V()).z;
  if (p.exhaust === 'twin') return [0.48, -0.48].map((x) => pipe(k, x, 0.16, zR - 0.03, 0.037));
  towEye(k, -0.5, 0.158, zR + 0.07, true);
  return p.exhaust === 'big' ? [pipe(k, 0.46, 0.156, zR - 0.045, 0.051)] : [pipe(k, 0.48, 0.16, zR - 0.03, 0.039)];
}
