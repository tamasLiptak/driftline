// Parts that more than one car wears: exhausts, mirror plates, stickers, wings, lips, intakes, scoops. Each takes the kit `k` of
// buildModel() (model.js) or a body and adds geometry to its buckets. What only one car has lies in that car's own file.
import * as THREE from 'three';
import { ATLAS, Bucket, roundBox } from './shell.js';
import { ART } from './paint.js';
import { proGrid, proSweep } from './solids.js';

/** Exhaust pipe opening to the rear; returns the tip position. */
export function exhaust(chrome, dark, x, y, z, r) {
  chrome.add(new THREE.LatheGeometry([[r * 0.82, -0.16], [r * 0.82, 0.004], [r, 0.006], [r * 1.02, 0], [r, -0.01], [r * 0.98, -0.2]].reverse().map(([a, b]) => new THREE.Vector2(a, b)), 20)
    .rotateX(-Math.PI / 2).translate(x, y, z));
  dark.add(new THREE.CircleGeometry(r * 0.84, 16).rotateY(Math.PI).translate(x, y, z + 0.06));
  return new THREE.Vector3(x, y, z);
}

/** Atlas rect [x, y, w, h] in px to a UV at (u, v) inside it, v = 0 at the bottom. */
export const rectUv = (r, u, v) => [(r[0] + r[2] * u) / ATLAS.w, 1 - (r[1] + r[3] * (1 - v)) / ATLAS.h];

/** Sticker on both flanks between z0 > z1 and y0 < y1, mapped to atlas rect `r`; the right copy is flipped so text reads. */
export function decal(paint, body, z0, z1, y0, y1, r) {
  const s0 = body.outline.sAtZ(z0), s1 = body.outline.sAtZ(z1);
  for (const k of [1, -1]) {
    const g = body.patch([[s0, y0], [s1, y0], [s1, y1], [s0, y1]], 0.003, { nu: 10, nv: 4 }), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, ...rectUv(r, k > 0 ? uv.getX(i) : 1 - uv.getX(i), uv.getY(i)));
    if (k < 0) {
      const p = g.attributes.position, n = g.attributes.normal, idx = g.index.array;
      for (let i = 0; i < p.count; i++) { p.setX(i, -p.getX(i)); n.setX(i, -n.getX(i)); }
      for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    }
    paint.add(g);
  }
}

/** Windscreen banner: strip over the top of the screen between heights t0..t1 and columns ±iMax, mapped to atlas rect `r`. */
export function banner(paint, cabin, t0, t1, iMax, r) {
  const b = new Bucket(), p = new THREE.Vector3(), a = new THREE.Vector3(), c = new THREE.Vector3(), e = new THREE.Vector3(), NI = 48, NT = 3;
  for (let ii = 0; ii <= NI; ii++) {
    for (let j = 0; j <= NT; j++) {
      const i = -iMax + 2 * iMax * ii / NI, t = t0 + (t1 - t0) * j / NT;
      cabin.point(i + 0.5, t, a); cabin.point(i - 0.5, t, c); a.sub(c);
      cabin.point(i, t + 0.01, e); cabin.point(i, t - 0.01, c); e.sub(c);
      a.cross(e).normalize();
      if (a.z < 0) a.negate();
      cabin.point(i, t, p).addScaledVector(a, 0.003);
      b.vert(p.x, p.y, p.z, a.x, a.y, a.z, ...rectUv(r, ii / NI, j / NT));
    }
  }
  for (let ii = 0; ii < NI; ii++) for (let j = 0; j < NT; j++) { const q = ii * (NT + 1) + j, w = q + NT + 1; b.quad(q, w, w + 1, q + 1); }
  paint.add(b.build());
}

/** Flat paint colour: point all UVs of `g` at one clean atlas spot, on the rear deck: far from gaps and stripes, not on the bonnet. */
export function plainUv(g, body) {
  const [u, v] = body.uvTop(0.4, -2.01), a = g.attributes.uv;
  for (let i = 0; i < a.count; i++) a.setXY(i, u, v);
  return g;
}

/** UV rect [u0, v0, u1, v1] of a cell of the sticker sheet (ART.proSheet). */
export function proCell(name) {
  const [x, y, w, h] = ART.proSheet.cells[name], S = 1024;
  return [x / S, 1 - (y + h) / S, (x + w) / S, 1 - y / S];
}

/** Point the UVs of bucket `b` from vertex `from` on at a sheet cell; `mirrored` flips u on the right-hand copy (second half). */
export function proRemap(b, from, cell, mirrored) {
  const [u0, v0, u1, v1] = proCell(cell), half = from + (b.size - from) / 2;
  for (let i = from; i < b.size; i++) {
    const u = mirrored && i >= half ? 1 - b.uv[i * 2] : b.uv[i * 2];
    b.uv[i * 2] = u0 + (u1 - u0) * u;
    b.uv[i * 2 + 1] = v0 + (v1 - v0) * b.uv[i * 2 + 1];
  }
}

/**
 * Brawler stickers share the plate material: the first sticker patch makes the sheet its map, the plate itself is
 * one of the cells. Flank stickers span z0 (front) to z1 and y0 to y1 on both sides; the right side reads forward too.
 */
export function proSticker(k, cell, z0, z1, y0, y1) {
  const b = k.out.sticker, from = b.size, s0 = k.body.outline.sAtZ(z0), s1 = k.body.outline.sAtZ(z1);
  k.patch('sticker', 'proSheet', [[s0, y0], [s1, y0], [s1, y1], [s0, y1]], 0.003, { nu: 14, nv: 20 });
  proRemap(b, from, cell, true);
}

/** Sticker lying on the bonnet across the centre line, read from the front: x ±w/2, from z0 (front edge) back to z1. */
export function proTopSticker(k, cell, w, z0, z1) {
  const { body, out } = k, from = out.sticker.size, h = 0.005, n = new THREE.Vector3();
  out.sticker.add(proGrid(9, 7, (u, v) => {
    const x = u * w - w / 2, z = z0 + (z1 - z0) * v;
    n.set(body.topAt(x - h, z) - body.topAt(x + h, z), 2 * h, body.topAt(x, z - h) - body.topAt(x, z + h)).normalize();
    return [x, body.topAt(x, z) + 0.003, z, n.x, n.y, n.z];
  }));
  proRemap(out.sticker, from, cell, false);
}

/** Sun strip across the top of the windscreen, read from the front. Uses the glasshouse surface, built once more. */
export function proBanner(k) {
  const cab = k.cabin, I = cab.pillarA[0] - 2, [a, b, c, n] = [0, 0, 0, 0].map(() => new THREE.Vector3());
  const from = k.out.sticker.size;
  k.out.sticker.add(proGrid(24, 3, (u, v) => {
    const i = (u * 2 - 1) * I, t = 0.81 + 0.1 * v;
    cab.point(i + 0.5, t, a).sub(cab.point(i - 0.5, t, b));
    n.subVectors(cab.point(i, t + 0.01, b), cab.point(i, t - 0.01, c)).cross(a).normalize();
    if (n.z < 0) n.negate();
    cab.point(i, t, a).addScaledVector(n, 0.004);
    return [a.x, a.y, a.z, n.x, n.y, n.z];
  }));
  proRemap(k.out.sticker, from, 'banner', false);
}

/**
 * Inverted cambered wing section, trailing edge up: [z, y] from the trailing edge over the top to the nose at (zLE, yLE)
 * and back below.
 */
export function wingSection(zLE, yLE, chord, aoa, K = 12) {
  const foil = [];
  for (const side of [1, -1]) {
    for (let k2 = 0; k2 <= K; k2++) {
      const t = side > 0 ? K - k2 : k2, x = (1 - Math.cos(Math.PI * t / K)) / 2;
      if (side < 0 && (t === 0 || t === K)) continue;
      const yt = 0.6 * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4) * chord;
      const py = -0.045 * chord * 4 * x * (1 - x) + side * yt, px = x * chord;
      foil.push([zLE - px * Math.cos(aoa) + py * Math.sin(aoa), yLE + py * Math.cos(aoa) + px * Math.sin(aoa)]);
    }
  }
  return foil;
}

/** Paint colour of the skin for parts that run along it: `at(u, v)` gives [s, y] for the part's own UVs. */
export function skinUv(g, body, at) {
  const uv = g.attributes.uv, p = g.attributes.position;
  for (let i = 0; i < uv.count; i++) { const [s, y] = at(uv.getX(i), uv.getY(i), p.getY(i)); uv.setXY(i, ...body.uvWall(Math.min(s, 2 * body.outline.length - s), y)); }
  return g;
}

/** Recess behind an opening: a painted edge that turns inwards, dark walls, and a floor for a mesh or a cooler. */
export function recess(k, cut, depth, { edge = 0.014, floor = null, rep = 10, walls = 'trim' } = {}) {
  const { body, out } = k;
  out.paint.add(skinUv(body.loft(cut, [[1, 0], [1, -edge * 0.35, -0.0025], [1, -edge, -0.004]], { flat: true }), body, (s, y) => [s, y]), true);
  out[walls].add(body.loft(cut, [[1, -edge, -0.004], [1, -depth, -0.012]]), true);
  const g = body.loft(cut, [[1, -depth, -0.011], [0.5, -depth], [0.01, -depth]], { flat: !!floor });
  if (!floor) { out.dark.add(g, true); return; }
  const uv = g.attributes.uv, [rx, ry, y0 = 0] = Array.isArray(rep) ? rep : [rep, rep];
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * rx, (uv.getY(i) - y0) * ry);
  k.art(floor);
  (out[floor] ??= new Bucket()).add(g, true);
}

/** Edge of an opening that holds a whole row of parts: painted lip, dark walls and a black back that follows the skin. */
export function frame(k, cut, depth) {
  const { body, out } = k, s = cut.pts.map((p) => p[0]), y = cut.pts.map((p) => p[1]), s1 = Math.max(...s), y0 = Math.min(...y), y1 = Math.max(...y);
  out.paint.add(skinUv(body.loft(cut, [[1, 0], [1, -0.004, -0.0015], [1, -0.01, -0.002]], { flat: true }), body, (a, b) => [a, b]), true);
  out.trim.add(body.loft(cut, [[1, -0.01, -0.002], [1, -depth]]), true);
  k.patch('dark', null, [[0, y0], [s1, y0], [s1, y1], [0, y1]], -depth, { rear: !!cut.rear, nu: 30 });
}

/** Black panel with air slots between bonnet and windscreen, as wide as the screen. */
export function cowl(k, depth = 0.1) {
  const { body, d, out } = k, { front, a } = d.cabin.base, half = a[0] - 0.02, zAt = (x) => front + (a[1] - front) * (x / a[0]) ** 2;
  const sheet = (x0, x1, v0, v1, h) => proGrid(30, 4, (u, v) => {
    const x = x0 + (x1 - x0) * u, z = zAt(x) + depth * (v0 + (v1 - v0) * v) * (1 - 0.35 * (x / half) ** 4), e = 0.01;
    return [x, body.topAt(x, z) + h, z, ...new THREE.Vector3(body.topAt(x - e, z) - body.topAt(x + e, z), 2 * e, body.topAt(x, z - e) - body.topAt(x, z + e)).normalize().toArray()];
  });
  out.trim.add(sheet(-half, half, -0.2, 1, 0.003));
  for (const [p, q] of [[0.06, 0.3], [0.34, 0.56]]) for (const v of [0.45, 0.62, 0.79]) out.dark.add(sheet(p, q, v, v + 0.07, 0.0045), true);
}

/** Bonnet scoop, open to the front: a hump in body colour (or carbon, with the bonnet) over a dark duct with a mesh and a bar in the middle. */
export function scoop(k, { half, z0, z1, h }) {
  const { body, out } = k, ease = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  const rise = (x, z) => h * (1 - ease(half * 0.7, half, Math.abs(x))) * ease(z1, z0 - 0.2, z), top = (x, z) => body.topAt(x, z) + 0.0015 + rise(x, z);
  const from = (x) => z0 - 0.05 * (x / half) ** 2, e = 0.006; // the mouth is bowed
  const nrm = (x, z) => new THREE.Vector3(top(x - e, z) - top(x + e, z), 2 * e, top(x, z - e) - top(x, z + e)).normalize().toArray();
  const hump = proGrid(48, 30, (u, v) => { const x = half * (2 * u - 1), z = from(x) + (z1 - from(x)) * v; return [x, top(x, z), z, ...nrm(x, z)]; });
  const p = hump.attributes.position, uv = hump.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, ...body.uvTop(p.getX(i), p.getZ(i)));
  out.paint.add(hump);
  // Rolled lip, then the roof of the duct and its end.
  const wide = half * 0.96, skin = (x) => Math.min(0.011, rise(x, from(x)) * 0.4);
  (k.parts.carbonBonnet ? out.carbon : out.paint).add(plainUv(proGrid(48, 5, (u, v) => { const x = half * (2 * u - 1), a = v * Math.PI / 2, t = skin(x); return [x, top(x, from(x)) - t * (1 - Math.cos(a)), from(x) + t * 0.6 * Math.sin(a * 2), 0, Math.cos(a), Math.sin(a) + 0.1]; }), body));
  out.dark.add(proGrid(40, 2, (u, v) => { const x = wide * (2 * u - 1); return [x, top(x, from(x)) - skin(x) - 0.001, from(x) - 0.12 * v, 0, -1, 0]; }));
  const mesh = proGrid(40, 4, (u, v) => { const x = wide * (2 * u - 1), z = from(x) - 0.05, lo = body.topAt(x, z), hi = top(x, from(x)) - skin(x); return [x, lo + (hi - lo) * v, z, 0, 0, 1]; }), q = mesh.attributes.uv;
  k.art('grille');
  for (let i = 0; i < q.count; i++) q.setXY(i, q.getX(i) * 6, q.getY(i) * 0.75);
  out.grille.add(mesh);
  out.trim.add(roundBox(0.012, h * 0.94, 0.07, 0.004, 2).translate(0, body.topAt(0, z0) + h * 0.44, z0 - 0.047));
}

/** Point of the glasshouse at column i and height t, `off` metres above it. */
export function onGlass(cabin, i, t, off) {
  const p = cabin.point(i, t, new THREE.Vector3()), a = cabin.point(i + 1, t, new THREE.Vector3()).sub(cabin.point(i - 1, t, new THREE.Vector3())), n = cabin.point(i, t + 0.01, new THREE.Vector3()).sub(cabin.point(i, t - 0.01, new THREE.Vector3())).cross(a).normalize();
  return p.addScaledVector(n.y < 0 ? n.negate() : n, off);
}

/**
 * Wipers at rest on a screen, each { root, from, to, t0, t1, foot, rear }: the arm comes out of the spindle at column `root` and height
 * `foot` and holds the blade, which lies with its rubber on the glass from column `from` at height t0 to `to` at t1.
 * Those of the windscreen go into the bucket `wipers`, the ones marked `rear` stay with the trim.
 */
export function screenWipers(k, list) {
  const { cabin, out } = k;
  /** Bar between two places [column, height, off], `w` high along the glass, `h` thick, thinner by `slim` at its ends. */
  const bar = (p, q, w, h, slim, n = 12, arc = 0) => proSweep(n, 4, (i, j) => {
    const u = i / (n - 1), s = 1 - slim * Math.abs(2 * u - 1) ** 3, l = (e) => p[e] + (q[e] - p[e]) * u, up = j === 0 || j === 3 ? -1 : 1;
    return onGlass(cabin, l(0), l(1) + up * w * s, l(2) + arc * 4 * u * (1 - u) + (j < 2 ? 0 : h * s)).toArray();
  });
  for (const { root, from, to, t0, t1, foot = 0.015, rear = false } of list) {
    const mid = (from + to) / 2, tm = (t0 + t1) / 2, d = (from - to) * 0.15, bucket = rear ? out.trim : out.wipers;
    bucket.add(bar([from, t0, -0.001], [to, t1, -0.001], 0.006, 0.0085, 0.3, 24));
    bucket.add(bar([from - d, t0 + (t1 - t0) * 0.12, 0.0065], [to + d, t1 - (t1 - t0) * 0.12, 0.0065], 0.0095, 0.006, 0.6, 16));
    bucket.add(bar([root, foot, 0.02], [mid, tm, 0.013], 0.011, 0.007, 0.35, 12, 0.006));
    bucket.add(new THREE.CylinderGeometry(0.013, 0.016, 0.024, 16).translate(...onGlass(cabin, root, foot, 0.02).toArray()));
  }
}

/**
 * Cut a hole into the top of a bucket of skin, the same on both sides: `ring` is its convex outline as [x, z], x > 0. Triangles across the edge are cut along it, so
 * the edge is exact. Only faces that look up are touched.
 */
export function openTop(bucket, ring) {
  const { p: P, n: N, uv: U, i: I } = bucket, xs = ring.map((q) => q[0]), zs = ring.map((q) => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), cut = [];
  const area = ring.reduce((s, [x, z], i) => { const [u, v] = ring[(i + 1) % ring.length]; return s + x * v - u * z; }, 0), turn = Math.sign(area);
  /** Metres inside the edge i of the ring, times its length. */
  const inside = (v, i) => { const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length]; return turn * ((bx - ax) * (P[v * 3 + 2] - az) - (bz - az) * (Math.abs(P[v * 3]) - ax)); };
  const between = (a, b, t) => { const m = (list, w, c) => list[a * w + c] + (list[b * w + c] - list[a * w + c]) * t; return bucket.vert(m(P, 3, 0), m(P, 3, 1), m(P, 3, 2), m(N, 3, 0), m(N, 3, 1), m(N, 3, 2), m(U, 2, 0), m(U, 2, 1)); };
  const fan = (poly) => { for (let i = 2; i < poly.length; i++) cut.push(poly[0], poly[i - 1], poly[i]); };
  const near = (a, b, c) => {
    const za = P[a * 3 + 2], zb = P[b * 3 + 2], zc = P[c * 3 + 2];
    if ((za < z0 && zb < z0 && zc < z0) || (za > z1 && zb > z1 && zc > z1)) return false;
    const xa = Math.abs(P[a * 3]), xb = Math.abs(P[b * 3]), xc = Math.abs(P[c * 3]);
    return Math.max(xa, xb, xc) > x0 && Math.min(xa, xb, xc) < x1;
  };
  let to = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    if (N[a * 3 + 1] > 0.5 && near(a, b, c)) {
      let poly = [a, b, c];
      const rest = [];
      for (let i = 0; i < ring.length && poly.length > 2; i++) {
        const d = poly.map((v) => inside(v, i)), inner = [], outer = [];
        poly.forEach((v, j) => {
          const w = poly[(j + 1) % poly.length], u = d[j], q = d[(j + 1) % poly.length];
          (u > 0 ? inner : outer).push(v);
          if (u > 0 !== q > 0 && u !== 0 && q !== 0) { const m = between(v, w, u / (u - q)); inner.push(m); outer.push(m); }
        });
        if (outer.length > 2) rest.push(outer);
        poly = inner;
      }
      if (poly.length > 2) { rest.forEach(fan); continue; } // what is left of the polygon lies in the hole
    }
    I[to++] = a; I[to++] = b; I[to++] = c;
  }
  I.length = to;
  for (const v of cut) I.push(v);
}

/** Bonnet outlet on each side: a black frame sunk behind a thin edge, with slats that open backwards. */
export function louvres(k, x0, x1, z0, z1, n = 5) {
  const { body, out } = k, at = (x, z, h) => [x, body.topAt(x, z) + h, z], nrm = (x, z) => { const e = 0.01, v = new THREE.Vector3(body.topAt(x - e, z) - body.topAt(x + e, z), 2 * e, body.topAt(x, z - e) - body.topAt(x, z + e)).normalize(); return v.toArray(); };
  const sheet = (a0, a1, b0, b1, h) => proGrid(8, 8, (u, v) => { const x = a0 + (a1 - a0) * u, z = b0 + (b1 - b0) * v; return [...at(x, z, h), ...nrm(x, z)]; });
  out.trim.add(sheet(x0 - 0.007, x1 + 0.007, z0 + 0.007, z1 - 0.007, 0.002), true);
  out.dark.add(sheet(x0, x1, z0, z1, 0.0035), true);
  const step = (z0 - z1) / n;
  for (let i = 0; i < n; i++) {
    const z = z0 - step * (i + 0.42), y = body.topAt((x0 + x1) / 2, z) + 0.008, tilt = Math.atan2(body.topAt((x0 + x1) / 2, z - 0.05) - body.topAt((x0 + x1) / 2, z + 0.05), 0.1);
    const roll = Math.atan2(body.topAt(x1, z) - body.topAt(x0, z), x1 - x0);
    out.trim.add(roundBox(x1 - x0, 0.004, step * 0.72, 0.0018, 1).rotateX(tilt + 0.2).rotateZ(roll).translate((x0 + x1) / 2, y, z), true);
  }
}

/** proSweep() makes no UVs; the paint bucket needs them. */
export function withUv(g) {
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  return g;
}

/** Big wing on two swan-neck stands, with end plates and a gurney flap; end plates carry stickers. */
export function proWing(k, { span = 1.68, zLE = -2.2, yLE = 1.3, x = 0.4, sticker = true } = {}) {
  const { body, out } = k, chord = 0.32, aoa = 0.2;
  const foil = wingSection(zLE, yLE, chord, aoa);
  out.gloss.add(proSweep(2, foil.length, (i, j) => [span / 2 * (i ? -1 : 1), foil[j][1], foil[j][0]]));
  const te = [zLE - chord * Math.cos(aoa), yLE + chord * Math.sin(aoa)];
  out.gloss.add(roundBox(span, 0.03, 0.006, 0.002, 1).translate(0, te[1] + 0.012, te[0] + 0.004));
  // End plates, with a sticker on the outer face.
  const zc = zLE - chord / 2, yc = yLE + 0.01;
  out.gloss.add(roundBox(0.012, 0.2, 0.4, 0.012, 2).rotateX(-0.08).translate(span / 2 + 0.006, yc, zc - 0.01), true);
  if (sticker) {
    const from = out.sticker.size;
    out.sticker.add(new THREE.PlaneGeometry(0.22, 0.11).rotateY(Math.PI / 2).rotateX(-0.08).translate(span / 2 + 0.014, yc, zc - 0.01), true);
    proRemap(out.sticker, from, 'arcline', true);
  }
  // Swan necks: rise from the deck lid, arc over the wing and hold it from above.
  const foot = body.topAt(x, zLE), N = 28, tan = new THREE.Vector3(), nrm = new THREE.Vector3();
  const path = new THREE.CatmullRomCurve3([[x, foot - 0.03, zLE + 0.01], [x, yLE - 0.14, zLE + 0.03], [x, yLE + 0.07, zLE], [x, yLE + 0.14, zLE - 0.08], [x, yLE + 0.11, zLE - 0.16], [x, yLE + 0.03, zLE - 0.18]]
    .map(([a, b, c]) => new THREE.Vector3(a, b, c)));
  const pts = path.getSpacedPoints(N - 1), sec = [[-0.007, -1], [-0.007, -1], [0.007, -1], [0.007, -1], [0.007, 1], [0.007, 1], [-0.007, 1], [-0.007, 1]];
  out.trim.add(proSweep(N, sec.length, (i, j) => {
    path.getTangentAt(i / (N - 1), tan);
    nrm.set(0, -tan.z, tan.y).normalize();
    const half = 0.03 - 0.008 * i / (N - 1), [dx, s] = sec[j];
    return [pts[i].x + dx, pts[i].y + nrm.y * half * s, pts[i].z + nrm.z * half * s];
  }), true);
  out.trim.add(roundBox(0.05, 0.012, 0.11, 0.004, 1).translate(x, foot - 0.002, zLE), true);
}

/** Deep lip under the front bumper, `half` along the outline each way, its top at the bumper's lower edge y. */
export function frontLip(k, y, half) {
  const sec = [[0, 0], [0.02, -0.006], [0.045, -0.026], [0.08, -0.042], [0.09, -0.054], [0.088, -0.08], [0.072, -0.092], [-0.12, -0.094], [-0.12, 0]];
  k.out.trim.add(k.body.sweep(-half, half, sec.map(([a, b]) => [a, y + b]), { taper: 0.14 }));
}

/** Flat splitter well out in front on two rods, a stepped lip above it; top of the lip at y, rods from the bumper at rodY. */
export function splitter(k, y, half, rodY) {
  const { body, d, out } = k;
  out.trim.add(body.sweep(-half - 0.1, half + 0.1, [[0.075, y - 0.086], [0.078, y - 0.08], [0.075, y - 0.072], [-0.12, y - 0.07], [-0.12, y - 0.086]], { taper: 0.25, follow: false }));
  out.trim.add(body.sweep(-half, half, [[0.012, y - 0.07], [0.026, y - 0.064], [0.028, y - 0.046], [0.014, y - 0.02], [-0.004, y], [-0.12, y], [-0.12, y - 0.07]], { taper: 0.2 }));
  const rod = [body.wall(0.44, rodY, -0.01, new THREE.Vector3()), new THREE.Vector3(0.45, y - 0.074, d.outline[0][1] + 0.052)];
  out.chrome.add(new THREE.TubeGeometry(new THREE.LineCurve3(...rod), 2, 0.0055, 10), true);
  out.chrome.add(new THREE.SphereGeometry(0.011, 12, 8).translate(...rod[1].toArray()), true);
}

/**
 * Pressed or moulded part with hard folds and shut ends: ring i < n of corners j < m from at(i, j) -> [x, y, z]. Along the way it is smooth;
 * across it every side is flat, except at the corners in `soft`, which are rounded over.
 */
export function pressed(n, m, at, soft = []) {
  const P = Array.from({ length: n }, (_, i) => Array.from({ length: m }, (_, j) => new THREE.Vector3(...at(i, j)))), b = new Bucket(), a = new THREE.Vector3(), c = new THREE.Vector3(), o = P[0][0];
  let volume = 0;
  const count = (u, v, w) => { volume += a.subVectors(u, o).dot(c.subVectors(v, o).cross(w.clone().sub(o))); };
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < m; j++) { const k = (j + 1) % m; count(P[i][j], P[i][k], P[i + 1][k]); count(P[i][j], P[i + 1][k], P[i + 1][j]); }
  const out = volume > 0;
  // Outward normal of the side between corner j and the next one, at every ring.
  const side = P.map((ring, i) => ring.map((p, j) => {
    const along = c.subVectors(P[Math.min(n - 1, i + 1)][j], P[Math.max(0, i - 1)][j]);
    return new THREE.Vector3().subVectors(ring[(j + 1) % m], p).cross(along).normalize().multiplyScalar(out ? 1 : -1);
  }));
  const put = (p, q) => b.vert(p.x, p.y, p.z, q.x, q.y, q.z, 0, 0);
  for (let j = 0; j < m; j++) {
    const k = (j + 1) % m, first = b.size, turned = (i, corner, other) => (soft.includes(corner) ? a.copy(side[i][j]).add(side[i][other]).normalize() : side[i][j]);
    for (let i = 0; i < n; i++) { put(P[i][j], turned(i, j, (j + m - 1) % m)); put(P[i][k], turned(i, k, k)); }
    for (let i = 0; i < n - 1; i++) { const f = first + i * 2; if (out) b.quad(f, f + 1, f + 3, f + 2); else b.quad(f, f + 2, f + 3, f + 1); }
  }
  const centre = (ring) => ring.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(m);
  for (const i of [0, n - 1]) {
    const mid = centre(P[i]), way = mid.clone().sub(centre(P[i ? n - 2 : 1])).normalize(), f = put(mid, way);
    for (const p of P[i]) put(p, way);
    for (let j = 0; j < m; j++) { const u = f + 1 + j, v = f + 1 + (j + 1) % m; if (out === i > 0) b.i.push(f, u, v); else b.i.push(f, v, u); }
  }
  return b.build();
}

/** Column and height [i, t] of the glasshouse at length z and height y, on its side near the door mirror. */
export function sideOfGlass(cabin, z, y) {
  const p = new THREE.Vector3(), up = new THREE.Vector3(), on = new THREE.Vector3();
  let i = cabin.windows[0][0], t = 0.25;
  for (let n = 0; n < 8; n++) {
    cabin.point(i, t, p); cabin.point(i, t + 0.01, up).sub(p); cabin.point(i + 0.5, t, on).sub(p);
    const rise = (y - p.y) / up.y;
    t += rise * 0.01; i += (z - p.z - up.z * rise) / on.z * 0.5;
  }
  return [i, t];
}

/**
 * Black plate that fills the front corner of the door window and carries the mirror. `corners`: three [z, y, rounding], front, top, rear. It
 * follows the glass; its back stays outside the pillar, whose other side is the lining the driver sees.
 */
export function mirrorPlate(cabin, corners) {
  const loop = [], mid = [0, 1].map((k) => corners.reduce((s, c) => s + c[k], 0) / 3);
  corners.forEach(([z, y, r], c) => {
    const [from, to] = [corners[(c + 2) % 3], corners[(c + 1) % 3]].map(([a, b]) => new THREE.Vector2(a - z, b - y).setLength(r));
    for (let e = 0; e <= 4; e++) { const u = e / 4, a = (1 - u) ** 2, b = u * u; loop.push([z + from.x * a + to.x * b, y + from.y * a + to.y * b]); }
    const last = loop[loop.length - 1], [nz, ny, nr] = corners[(c + 1) % 3], next = new THREE.Vector2(z - nz, y - ny).setLength(nr);
    for (let q = 1; q < 6; q++) loop.push([last[0] + (nz + next.x - last[0]) * q / 6, last[1] + (ny + next.y - last[1]) * q / 6]);
  });
  // From the middle of the back over the edge to the middle of the face: [size, metres above the glass, how far the normal leans out].
  const rings = [[0.02, 0.0008, -0.01], [0.5, 0.0008, -0.01], [1, 0.0008, -0.01], [1, 0.0008, 1], [1, 0.0055, 1], [1, 0.0055, 0.6], [0.97, 0.0075, 0.3], [0.97, 0.0075, 0], [0.5, 0.0075, 0], [0.02, 0.0075, 0]];
  const place = Object.fromEntries([0.02, 0.5, 0.97, 1].map((size) => [size, loop.map(([z, y]) => sideOfGlass(cabin, mid[0] + (z - mid[0]) * size, mid[1] + (y - mid[1]) * size))]));
  const n = new THREE.Vector3(), edge = new THREE.Vector3();
  return proGrid(loop.length + 1, rings.length, (u, v) => {
    const c = Math.round(u * loop.length) % loop.length, [z, y] = loop[c], [size, off, lean] = rings[Math.round(v * (rings.length - 1))], p = onGlass(cabin, ...place[size][c], off);
    n.copy(onGlass(cabin, ...place[size][c], off + 0.01)).sub(p).normalize().multiplyScalar(lean < 0 ? -1 : 1 - lean);
    return [...p.toArray(), ...n.add(edge.set(0, y - mid[1], z - mid[0]).setLength(Math.max(0, lean))).normalize().toArray()];
  });
}
