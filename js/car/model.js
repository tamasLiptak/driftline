// Assembles the body of one car from analytic surfaces, patches and small solid parts.
import * as THREE from 'three';
import { ATLAS, Body, Bucket, buildCabin, roundBox } from './shell.js';
import { DESIGNS } from './designs.js';
import { paintTexture, repaintTexture, ART, ATLAS_DECALS } from './paint.js';
import { interiorTextures, metricUv } from './interiorTextures.js';
import { headLamp, tailLamp } from './lamps.js';

/** Boxes that close the car from below and behind the wheels. */
function underbody(b, d) {
  const inner = d.size.trackWidth / 2 - d.tireWidth / 2 - 0.05;
  const zF = d.outline[0][1], zR = d.outline[d.outline.length - 1][1], lo = d.sill - 0.02;
  const box = (w, y0, y1, z0, z1) => b.add(new THREE.BoxGeometry(w * 2, y1 - y0, z1 - z0).translate(0, (y0 + y1) / 2, (z0 + z1) / 2));
  box(inner, lo, d.topY[d.topY.length - 1][1] - 0.12, zR + 0.16, zF - 0.16);
  const wide = d.halfWidth - 0.1, gap = d.arch + 0.02;
  box(wide - 0.08, lo, 0.45, d.axle + gap, zF - 0.2);
  box(wide, lo, 0.45, -d.axle + gap, d.axle - gap);
  box(wide - 0.06, lo, 0.45, zR + 0.2, -d.axle - gap);
}

/**
 * Bucket seats (cloth centres, leather bolsters, harness belts) and, on the Kaido, a cage; visible through the glass.
 * Dash, doors, console and steering wheel are the cockpit (cockpit.js); this returns the measurements it is built
 * from, all in body space.
 */
function interior(out, body, cabin, d, id) {
  const b = out.interior, cloth = out.seatCloth, accent = out.seatAccent, cage = out.cage;
  const belt = body.topAt(0, -0.3), seatZ = d.cabin.top.a[1] - 0.42, head = d.size.height;
  const floor = d.topY[d.topY.length - 1][1] - 0.12; // top of the dark core under the cabin
  const uv = (g) => metricUv(g, 9);
  for (const x of [0.34, -0.34]) {
    b.add(uv(roundBox(0.48, 0.12, 0.5, 0.05, 3).rotateX(0.08).translate(x, floor + 0.08, seatZ + 0.2)));       // cushion
    cloth.add(uv(roundBox(0.3, 0.03, 0.42, 0.014, 2).rotateX(0.08).translate(x, floor + 0.14, seatZ + 0.2)));  // cushion insert
    const lo = floor + 0.1, hi = head - 0.27, mid = (lo + hi) / 2, back = seatZ - 0.05 - (hi - lo) * 0.1;
    b.add(uv(roundBox(0.48, hi - lo, 0.13, 0.05, 3).rotateX(-0.2).translate(x, mid, back))); // back
    cloth.add(uv(roundBox(0.3, hi - lo - 0.12, 0.03, 0.014, 2).rotateX(-0.2).translate(x, mid + 0.02, back + 0.065)));  // back insert
    for (const s of [1, -1]) {
      b.add(uv(roundBox(0.075, hi - lo - 0.05, 0.19, 0.035, 3).rotateX(-0.2).translate(x + s * 0.22, mid, seatZ - 0.03 - (hi - lo) * 0.1))); // bolsters
      b.add(uv(roundBox(0.07, 0.1, 0.46, 0.035, 3).rotateX(0.08).translate(x + s * 0.205, floor + 0.15, seatZ + 0.2)));                        // thigh bolsters
      // Harness: two shoulder straps over the back and the seat edge.
      accent.add(roundBox(0.045, hi - lo - 0.1, 0.008, 0.003, 1).rotateX(-0.2).translate(x + s * 0.07, mid + 0.03, back + 0.085));
    }
    accent.add(roundBox(0.3, 0.012, 0.012, 0.004, 1).rotateX(-0.2).translate(x, hi - 0.04, back + 0.06)); // top stripe
    b.add(uv(roundBox(0.25, 0.17, 0.1, 0.045, 3).rotateX(-0.15).translate(x, head - 0.17, seatZ - 0.12)));
  }
  if (id !== 'kaido86') return seatMeasures(cabin, d, belt, seatZ, head, floor);
  const tube = (pts) => cage.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.15), 24, 0.018, 7), false);
  const zb = seatZ - 0.22, top = cabin.roofAt(0.4, zb) - 0.07, xt = d.cabin.top.c[0] - 0.06, xb = d.cabin.base.c[0] - 0.1;
  tube([[xb, belt, zb], [xt, top, zb], [-xt, top, zb], [-xb, belt, zb]]);
  tube([[xb, belt, zb], [-xt, top, zb]]);
  for (const s of [1, -1]) tube([[xt * s, top, zb], [xb * 0.92 * s, belt + 0.02, zb - 0.72]]);
  return seatMeasures(cabin, d, belt, seatZ, head, floor);
}

/** Where the driver sits, in body space: eye, wheel, dash and door measurements the cockpit is built from. */
function seatMeasures(cabin, d, belt, seatZ, head, floor) {
  // Point on the inside of the cabin at column i (0 = windscreen centre) and height y.
  const N = cabin.columns, v = new THREE.Vector3();
  const at = (i, y) => {
    let lo = 0, hi = 1;
    for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (cabin.point(i, m, v).y < y) lo = m; else hi = m; }
    cabin.point(i, lo, v);
    return [v.x, v.z];
  };
  // The driver's head sits close behind the windscreen header, halfway between header and dash height, so the
  // screen fills about half of the view, as in a real car seen from the seat.
  const header = cabin.point(0, 0.925, new THREE.Vector3());
  const dashTop = belt + 0.03;
  const eye = new THREE.Vector3(0.34, (header.y + dashTop) / 2, header.z - 0.42);
  const dashRear = eye.z + 0.55;
  const outline = [];
  for (let i = 0; i <= N; i += 3) {
    const [x, z] = at(i, dashTop);
    if (z < dashRear) { outline.push([x, dashRear]); break; }
    outline.push([x, z]);
  }
  return {
    eye, header, dashTop, dashRear, outline, floor, belt, seatZ, head,
    wheel: new THREE.Vector3(0.34, dashTop - 0.1, eye.z + 0.48),
    side: at(cabin.sideColumn, belt)[0],          // inner half width at the window sill
    cabin,                                        // the glasshouse: point(column, height), roofAt(x, z), pillarA
    rear: d.cabin.base.c[1],
    // The body's top skin runs under the cabin at sill height. From the seat it is cut away inside this box,
    // which opens the foot well down to the dark core (the floor).
    cutaway: { x: at(cabin.sideColumn, belt)[0] - 0.01, y0: floor - 0.05, y1: belt + 0.06, z0: seatZ - 0.75, z1: dashRear + 0.25 },
  };
}

/** Exhaust pipe opening to the rear; returns the tip position. */
function exhaust(chrome, dark, x, y, z, r) {
  chrome.add(new THREE.LatheGeometry([[r * 0.82, -0.16], [r * 0.82, 0.004], [r, 0.006], [r * 1.02, 0], [r, -0.01], [r * 0.98, -0.2]].reverse().map(([a, b]) => new THREE.Vector2(a, b)), 20)
    .rotateX(-Math.PI / 2).translate(x, y, z));
  dark.add(new THREE.CircleGeometry(r * 0.84, 16).rotateY(Math.PI).translate(x, y, z + 0.06));
  return new THREE.Vector3(x, y, z);
}

/** Bullet mirrors: painted half-egg housing, glass in a dark bezel facing back, slim arm down to the door. */
function mirrors(paint, glass, dark, body, x, y, z, w, h) {
  for (const s of [1, -1]) {
    const at = (g) => g.rotateY(-0.12 * s).translate(x * s, y, z);
    paint.add(at(plainUv(new THREE.SphereGeometry(1, 20, 12, 0, Math.PI).scale(w / 2, h / 2, 0.085), body)));
    dark.add(at(new THREE.RingGeometry(0.9, 1, 24).rotateY(Math.PI).scale(w / 2, h / 2, 1).translate(0, 0, -0.001)));
    glass.add(at(new THREE.CircleGeometry(0.9, 24).rotateY(Math.PI).scale(w / 2, h / 2, 1).translate(0, 0, -0.004)));
    dark.add(roundBox(0.1, 0.018, 0.03, 0.008, 2).rotateZ(0.45 * s).translate((x - w / 2 - 0.02) * s, y - h * 0.42, z + 0.03));
  }
}

/** Door handle on both flanks at (z, y): dark recess with a slim lever, set on the skin. */
function doorHandles(dark, chrome, body, z, y, len) {
  const s = body.outline.sAtZ(z), p = body.wall(s, y, 0, new THREE.Vector3()), n = body.wallNormal(s, y, new THREE.Vector3());
  const yaw = Math.atan2(-n.z, n.x);
  dark.add(roundBox(0.012, 0.036, len + 0.02, 0.008, 2).rotateY(yaw).translate(p.x, p.y, p.z), true);
  chrome.add(roundBox(0.016, 0.014, len, 0.006, 2).rotateY(yaw).translate(p.x + n.x * 0.006, p.y + 0.006, p.z + n.z * 0.006), true);
}

/** Atlas rect [x, y, w, h] in px to a UV at (u, v) inside it, v = 0 at the bottom. */
const rectUv = (r, u, v) => [(r[0] + r[2] * u) / ATLAS.w, 1 - (r[1] + r[3] * (1 - v)) / ATLAS.h];

/** Sticker on both flanks between z0 > z1 and y0 < y1, mapped to atlas rect `r`; the right copy is flipped so text reads. */
function decal(paint, body, z0, z1, y0, y1, r) {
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
function banner(paint, cabin, t0, t1, iMax, r) {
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

/** Flat paint colour: point all UVs of `g` at one clean atlas spot. */
function plainUv(g, body) {
  const [u, v] = body.uvTop(0.58, 1.5), a = g.attributes.uv;
  for (let i = 0; i < a.count; i++) a.setXY(i, u, v);
  return g;
}

/** Grid of cols × rows vertices from f(u, v) → [x, y, z, nx, ny, nz]; faces turned toward the given normals. */
function proGrid(cols, rows, f) {
  const b = new Bucket();
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { const u = i / (cols - 1), v = j / (rows - 1); b.vert(...f(u, v), u, v); }
  const p = (k) => new THREE.Vector3(b.p[k * 3], b.p[k * 3 + 1], b.p[k * 3 + 2]), o = p(0);
  const out = p(rows).sub(o).cross(p(rows + 1).sub(o)).dot(new THREE.Vector3(b.n[0], b.n[1], b.n[2])) > 0;
  for (let i = 0; i < cols - 1; i++) {
    for (let j = 0; j < rows - 1; j++) { const a = i * rows + j, c = a + rows; if (out) b.quad(a, c, c + 1, a + 1); else b.quad(a, a + 1, c + 1, c); }
  }
  return b.build();
}

/**
 * Closed convex section swept along a path and capped: at(i, j) → [x, y, z] for step i < n and corner j < m.
 * Normals are smooth; repeat a corner to keep that edge sharp.
 */
function proSweep(n, m, at) {
  const P = [], I = [], V = (k) => new THREE.Vector3(P[k * 3], P[k * 3 + 1], P[k * 3 + 2]);
  const ring = (i) => { const c = new THREE.Vector3(); for (let j = 0; j < m; j++) c.add(new THREE.Vector3(...at(i, j))); return c.divideScalar(m); };
  const tri = (a, b, c, ref) => { const o = V(a), q = V(b).sub(o).cross(V(c).sub(o)); I.push(...(q.dot(ref) >= 0 ? [a, b, c] : [a, c, b])); };
  for (let i = 0; i < n; i++) for (let j = 0; j <= m; j++) P.push(...at(i, j % m));
  for (let i = 0; i < n - 1; i++) {
    const c = ring(i);
    for (let j = 0; j < m; j++) {
      const a = i * (m + 1) + j, b = a + m + 1, ref = V(a).sub(c);
      tri(a, b, b + 1, ref); tri(a, b + 1, a + 1, ref);
    }
  }
  for (const i of [0, n - 1]) {
    const c = ring(i), ref = c.clone().sub(ring(i ? n - 2 : 1)), base = P.length / 3;
    P.push(c.x, c.y, c.z);
    for (let j = 0; j < m; j++) P.push(...at(i, j));
    for (let j = 0; j < m; j++) tri(base, base + 1 + j, base + 1 + (j + 1) % m, ref);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setIndex(I);
  g.computeVertexNormals();
  return g;
}

/** UV rect [u0, v0, u1, v1] of a cell of the sticker sheet (ART.proSheet). */
function proCell(name) {
  const [x, y, w, h] = ART.proSheet.cells[name], S = 1024;
  return [x / S, 1 - (y + h) / S, (x + w) / S, 1 - y / S];
}

/** Point the UVs of bucket `b` from vertex `from` on at a sheet cell; `mirrored` flips u on the right-hand copy (second half). */
function proRemap(b, from, cell, mirrored) {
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
function proSticker(k, cell, z0, z1, y0, y1) {
  const b = k.out.sticker, from = b.size, s0 = k.body.outline.sAtZ(z0), s1 = k.body.outline.sAtZ(z1);
  k.patch('sticker', 'proSheet', [[s0, y0], [s1, y0], [s1, y1], [s0, y1]], 0.003, { nu: 10 });
  proRemap(b, from, cell, true);
}

/** Sticker lying on the bonnet across the centre line, read from the front: x ±w/2, from z0 (front edge) back to z1. */
function proTopSticker(k, cell, w, z0, z1) {
  const { body, out } = k, from = out.sticker.size, h = 0.005, n = new THREE.Vector3();
  out.sticker.add(proGrid(9, 7, (u, v) => {
    const x = u * w - w / 2, z = z0 + (z1 - z0) * v;
    n.set(body.topAt(x - h, z) - body.topAt(x + h, z), 2 * h, body.topAt(x, z - h) - body.topAt(x, z + h)).normalize();
    return [x, body.topAt(x, z) + 0.003, z, n.x, n.y, n.z];
  }));
  proRemap(out.sticker, from, cell, false);
}

/** Sun strip across the top of the windscreen, read from the front. Uses the glasshouse surface, built once more. */
function proBanner(k) {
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

/** Bolt-on fender over the arch at axle `z`: a lip around the opening and a ring of rivets on the flare. */
function proFender(k, z) {
  const { body, d, out } = k, p = new THREE.Vector3(), n = new THREE.Vector3();
  const a0 = Math.asin((d.sill - 0.01 - d.wheelY) / d.arch), span = Math.PI - 2 * a0;
  const at = (a, r, off) => {
    const zz = z + Math.cos(a) * (d.arch + r), y = d.wheelY + Math.sin(a) * (d.arch + r);
    return body.wall(body.outline.sAtZ(zz), y, off, p).toArray();
  };
  // Lip section [radial, outward]: upright inner face, rounded crest, sloping back onto the flare.
  const sec = [[0.002, -0.006], [0.002, 0.026], [0.002, 0.026], [0.01, 0.036], [0.026, 0.036], [0.07, 0.008], [0.08, -0.006], [0.08, -0.006]];
  out.trim.add(proSweep(40, sec.length, (i, j) => at(a0 + span * i / 39, ...sec[j])), true);
  const dome = new THREE.SphereGeometry(0.011, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
  for (let r = 0; r < 9; r++) {
    const a = a0 + 0.12 + (span - 0.24) * r / 8, zz = z + Math.cos(a) * (d.arch + 0.105), y = d.wheelY + Math.sin(a) * (d.arch + 0.105), s = body.outline.sAtZ(zz);
    body.wall(s, y, 0.001, p); body.wallNormal(s, y, n);
    out.chrome.add(dome.clone().applyQuaternion(q.setFromUnitVectors(up, n)).translate(p.x, p.y, p.z), true);
  }
  dome.dispose();
}

/**
 * Inverted cambered wing section, trailing edge up: [z, y] from the trailing edge over the top to the nose at (zLE, yLE)
 * and back below.
 */
function wingSection(zLE, yLE, chord, aoa, K = 12) {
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

/** Street wing in body colour: a wide blade whose ends sweep down into two painted pillars on the boot lid, with a brake light. */
function gtWing(k) {
  const { body, out } = k, x0 = 0.69, y = 1.205, zLE = -2.1, foil = wingSection(zLE, y, 0.23, 0.12), N = 40, m = foil.length;
  // The blade droops a little toward its ends.
  const at = (i, j) => { const x = x0 * 1.06 * (1 - 2 * i / (N - 1)), r = Math.abs(x) / x0; return [x, foil[j][1] - 0.016 * r ** 10, foil[j][0]]; };
  out.paint.add(plainUv(withUv(proSweep(N, m, at)), body));
  // Pillars: an upright airfoil slice, wide at the foot.
  const foot = body.topAt(x0 - 0.03, -2.22) - 0.02, P = 14, R = 16;
  out.paint.add(plainUv(withUv(proSweep(P, R, (i, j) => {
    const t = i / (P - 1), a = j / R * Math.PI * 2, len = 0.105 - 0.02 * Math.sin(t * Math.PI / 2), w = 0.02 + 0.012 * (1 - t) ** 2;
    return [x0 - 0.035 * (1 - t) + Math.cos(a) * w, foot + (y - 0.012 - foot) * t, -2.165 - 0.045 * t + Math.sin(a) * len];
  })), body), true);
  out.gloss.add(roundBox(1.16, 0.022, 0.012, 0.005, 2).translate(0, y + 0.036, zLE - 0.225));
  out.trim.add(roundBox(0.24, 0.016, 0.012, 0.005, 2).translate(0, y + 0.014, zLE - 0.228));
}

/** proSweep() makes no UVs; the paint bucket needs them. */
function withUv(g) {
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  return g;
}

/** Bonnet scoop on the centre line: painted hood over a dark mouth that faces forward. */
function scoop(k, z0, z1, w, h) {
  const { body, out } = k, N = 12, M = 11;
  out.paint.add(plainUv(withUv(proSweep(N, M, (i, j) => {
    const t = i / (N - 1), z = z0 + (z1 - z0) * t, rise = h * (1 - t * t * (3 - 2 * t)) + 0.003, half = w / 2 * (1 - 0.12 * t);
    if (j >= M - 2) { const x = j === M - 2 ? -half : half; return [x, body.topAt(x, z) - 0.012, z]; }
    const u = 1 - 2 * j / (M - 3), x = half * u, edge = 1 - Math.abs(u) ** 8;
    return [x, body.topAt(x, z) + rise * edge, z];
  })), body));
  const mouth = new THREE.PlaneGeometry(w * 0.8, h * 0.62), y = body.topAt(0, z0) + h * 0.4;
  out.dark.add(mouth.translate(0, y, z0 + 0.004));
}

/** Big wing on two swan-neck stands, with end plates and a gurney flap; end plates carry stickers. */
function proWing(k) {
  const { body, out } = k, span = 1.68, chord = 0.32, aoa = 0.2, zLE = -2.2, yLE = 1.3;
  const foil = wingSection(zLE, yLE, chord, aoa);
  out.gloss.add(proSweep(2, foil.length, (i, j) => [span / 2 * (i ? -1 : 1), foil[j][1], foil[j][0]]));
  const te = [zLE - chord * Math.cos(aoa), yLE + chord * Math.sin(aoa)];
  out.gloss.add(roundBox(span, 0.03, 0.006, 0.002, 1).translate(0, te[1] + 0.012, te[0] + 0.004));
  // End plates, with a sticker on the outer face.
  const zc = zLE - chord / 2, yc = yLE + 0.01;
  out.gloss.add(roundBox(0.012, 0.2, 0.4, 0.012, 2).rotateX(-0.08).translate(span / 2 + 0.006, yc, zc - 0.01), true);
  const from = out.sticker.size;
  out.sticker.add(new THREE.PlaneGeometry(0.22, 0.11).rotateY(Math.PI / 2).rotateX(-0.08).translate(span / 2 + 0.014, yc, zc - 0.01), true);
  proRemap(out.sticker, from, 'arcline', true);
  // Swan necks: rise from the deck lid, arc over the wing and hold it from above.
  const x = 0.4, foot = body.topAt(x, -2.2), N = 28, tan = new THREE.Vector3(), nrm = new THREE.Vector3();
  const path = new THREE.CatmullRomCurve3([[x, foot - 0.03, -2.19], [x, 1.16, -2.17], [x, 1.37, -2.2], [x, 1.44, -2.28], [x, 1.41, -2.36], [x, 1.33, -2.38]]
    .map(([a, b, c]) => new THREE.Vector3(a, b, c)));
  const pts = path.getSpacedPoints(N - 1), sec = [[-0.007, -1], [-0.007, -1], [0.007, -1], [0.007, -1], [0.007, 1], [0.007, 1], [-0.007, 1], [-0.007, 1]];
  out.trim.add(proSweep(N, sec.length, (i, j) => {
    path.getTangentAt(i / (N - 1), tan);
    nrm.set(0, -tan.z, tan.y).normalize();
    const half = 0.03 - 0.008 * i / (N - 1), [dx, s] = sec[j];
    return [pts[i].x + dx, pts[i].y + nrm.y * half * s, pts[i].z + nrm.z * half * s];
  }), true);
  out.trim.add(roundBox(0.05, 0.012, 0.11, 0.004, 1).translate(x, foot - 0.002, -2.2), true);
}

/** Per car: tail lamp glow map, seat cloth, seat accents (belts), cage. */
const CABIN = {
  kaido86: { glow: 'kaidoTailGlow', cloth: '#3b3e45', accent: '#9b2420', cage: '#a8251d' },
  brawlerV8: { glow: 'brawlerTailGlow', cloth: '#2a2c31', accent: '#d06a1c', cage: '#3a3e43' },
  raijinGt: { glow: 'raijinTailGlow', headGlow: 'raijinHeadGlow', cloth: '#353c4a', accent: '#2a63bd', cage: '#3a3e43' },
};

const BUILD = {
  kaido86(k) {
    const { body, d, out } = k;
    // Front: square lamps, slatted grille between them, black chin with an intake.
    k.patch('grille', 'slats', [[0, 0.562], [0.43, 0.562], [0.43, 0.682], [0, 0.682]], 0.004, { rep: [6, 1] });
    k.patch('trim', null, [[0.42, 0.552], [0.845, 0.552], [0.845, 0.692], [0.42, 0.692]], 0.002);
    k.patch('head', 'kaidoHead', [[0.435, 0.56], [0.835, 0.56], [0.835, 0.685], [0.435, 0.685]], 0.008, { nu: 20 });
    k.patch('grille', 'grille', [[0, 0.225], [0.5, 0.225], [0.46, 0.335], [0, 0.335]], 0.004, { rep: [5, 1.1] });
    k.patch('lampAmber', null, [[0.56, 0.4], [0.72, 0.4], [0.72, 0.45], [0.56, 0.45]], 0.004);
    // Street kit: deep front lip with a flat blade, wide side skirts, ducktail.
    out.trim.add(body.sweep(0, 1.04, [[0.06, 0.142], [0.066, 0.156], [0.03, 0.19], [0.0, 0.215], [-0.1, 0.205], [-0.1, 0.142]], { taper: 0.16 }), true);
    out.trim.add(body.sweep(0, 0.98, [[0.012, 0.352], [0.014, 0.372], [-0.02, 0.378], [-0.02, 0.346]], { taper: 0.04 }), true);
    const s0 = body.outline.sAtZ(d.axle - d.arch - 0.02), s1 = body.outline.sAtZ(-d.axle + d.arch + 0.02), L = body.outline.length;
    out.trim.add(body.sweep(s0, s1, [[0.03, 0.142], [0.042, 0.158], [0.036, 0.2], [0.0, 0.255], [-0.06, 0.255], [-0.06, 0.142]], { taper: 0.08 }), true);
    // Rear: wide lamps with a plate panel between them.
    k.patch('trim', null, [[0, 0.585], [0.83, 0.585], [0.83, 0.745], [0, 0.745]], 0.002, { rear: true, nu: 20 });
    k.patch('tail', 'kaidoTail', [[0.335, 0.6], [0.815, 0.6], [0.815, 0.73], [0.335, 0.73]], 0.007, { rear: true, nu: 20 });
    k.patch('reverse', null, [[0.235, 0.612], [0.318, 0.612], [0.318, 0.718], [0.235, 0.718]], 0.007, { rear: true });
    k.plate('86-DRFT', 0.665, -1, 0.34, 0.11);
    out.trim.add(body.sweep(L - 0.96, L, [[0.012, 0.355], [0.014, 0.378], [-0.02, 0.384], [-0.02, 0.35]], { taper: 0.04 }), true);
    // Ducktail: kicks up from the hatch edge.
    out.paint.add(plainUv(body.sweep(L - 0.8, L, [[-0.075, 0.84], [-0.022, 0.94], [-0.038, 0.947], [-0.26, 0.886]], { taper: 0, follow: false }), body), true);
    mirrors(out.paint, out.mirror, out.trim, body, 0.875, 0.955, 0.42, 0.15, 0.095);
    doorHandles(out.dark, out.chrome, body, -0.4, 0.74, 0.12);
    // Stickers: windscreen banner, one on each front wing and rear quarter.
    banner(out.sticker, k.cabin, 0.8, 0.925, 80, ATLAS_DECALS.banner);
    decal(out.sticker, body, 1.2, 0.86, 0.67, 0.73, ATLAS_DECALS.wing);
    decal(out.sticker, body, -0.62, -0.92, 0.64, 0.7, ATLAS_DECALS.quarter);
    // Wipers.
    for (const x of [0.28, -0.26]) out.trim.add(roundBox(0.5, 0.012, 0.018, 0.005, 2).rotateY(0.1).rotateX(0.5).translate(x, 0.905, 0.73));
    return [exhaust(out.chrome, out.dark, 0.48, 0.235, -2.16, 0.042)];
  },

  brawlerV8(k) {
    const { body, d, out } = k;
    // Front: one wide dark mouth under an overhanging nose, twin round lamps inside.
    k.patch('grille', 'grille', [[0, 0.545], [0.86, 0.565], [0.84, 0.712], [0, 0.725]], 0.003, { nu: 24, rep: [7, 1.4] });
    k.patch('head', 'brawlerHead', [[0.49, 0.568], [0.82, 0.575], [0.81, 0.705], [0.49, 0.71]], 0.012, { nu: 16 });
    out.chrome.add(body.sweep(0, 0.88, [[0.014, 0.722], [0.018, 0.733], [0.0, 0.74], [-0.02, 0.73]], { taper: 0.03 }), true);
    k.patch('grille', 'grille', [[0, 0.255], [0.62, 0.255], [0.56, 0.4], [0, 0.4]], 0.004, { nu: 18, rep: [5, 1.3] });
    k.patch('lampAmber', null, [[0.95, 0.46], [1.06, 0.46], [1.06, 0.49], [0.95, 0.49]], 0.004);
    // Pro-drift kit: flat splitter well out in front, canards on the bumper corners, wide fenders, wing, diffuser.
    out.trim.add(body.sweep(0, 1.22, [[0.065, 0.148], [0.065, 0.162], [-0.1, 0.162], [-0.1, 0.148]], { taper: 0.25, follow: false }), true);
    out.trim.add(body.sweep(0, 1.1, [[0.02, 0.162], [0.026, 0.178], [0.0, 0.2], [-0.1, 0.2], [-0.1, 0.162]], { taper: 0.2 }), true);
    out.gloss.add(body.sweep(0.9, 1.12, [[0.05, 0.33], [0.05, 0.338], [-0.02, 0.36], [-0.02, 0.33]], { taper: 0.08 }), true);
    for (const z of [d.axle, -d.axle]) proFender(k, z);
    const s0 = body.outline.sAtZ(d.axle - d.arch - 0.03), s1 = body.outline.sAtZ(-d.axle + d.arch + 0.03);
    out.trim.add(body.sweep(s0, s1, [[0.03, 0.165], [0.05, 0.19], [0.0, 0.27], [-0.06, 0.27], [-0.06, 0.165]], { taper: 0.12 }), true);
    // Rear: full-width dark panel, three upright lamps per side, twin pipes.
    k.patch('trim', null, [[0, 0.655], [0.88, 0.665], [0.88, 0.868], [0, 0.872]], 0.003, { rear: true, nu: 24 });
    k.patch('tail', 'brawlerTail', [[0.36, 0.672], [0.86, 0.676], [0.86, 0.858], [0.36, 0.862]], 0.008, { rear: true, nu: 20 });
    k.patch('reverse', null, [[0.46, 0.585], [0.6, 0.585], [0.6, 0.607], [0.46, 0.607]], 0.008, { rear: true });
    // Diffuser: dark panel, a ramp rising to the rear and seven deep fins under it.
    const zR = d.outline[d.outline.length - 1][1];
    k.patch('trim', null, [[0, 0.205], [0.72, 0.205], [0.62, 0.385], [0, 0.385]], 0.003, { rear: true, nu: 18 });
    out.gloss.add(new THREE.BoxGeometry(0.98, 0.01, 0.42).rotateX(0.28).translate(0, 0.205, zR + 0.06));
    const fin = new THREE.Shape([[zR + 0.26, 0.15], [zR - 0.09, 0.15], [zR - 0.09, 0.27], [zR + 0.26, 0.17]].map(([a, b]) => new THREE.Vector2(a, b)));
    const fins = new THREE.ExtrudeGeometry(fin, { depth: 0.012, bevelEnabled: false }).rotateY(-Math.PI / 2);
    for (const x of [0, 0.16, -0.16, 0.32, -0.32, 0.46, -0.46]) out.gloss.add(fins.clone().translate(x + 0.006, 0, 0));
    fins.dispose();
    proWing(k);
    // Stickers: plate, race number on doors and bonnet, sponsors, windscreen banner.
    proSticker(k, 'number', 0.2, -0.27, 0.44, 0.8);
    out.plate.add(new THREE.PlaneGeometry(0.36, 0.115).rotateY(Math.PI).translate(0, 0.48, body.wall(body.outline.length, 0.48, 0.014, new THREE.Vector3()).z));
    proRemap(out.plate, out.plate.size - 4, 'plate', false);
    proSticker(k, 'torqwerk', 0.42, -0.12, 0.83, 0.9);
    proSticker(k, 'sideways', 0.38, -0.3, 0.29, 0.355);
    proSticker(k, 'moonshift', -1.92, -2.25, 0.54, 0.6);
    proTopSticker(k, 'number', 0.42, 2.04, 1.69);
    proTopSticker(k, 'hexgrip', 0.62, 1.0, 0.88);
    proBanner(k);
    mirrors(out.paint, out.mirror, out.trim, body, 0.975, 1.02, 0.1, 0.16, 0.1);
    for (const s of [1, -1]) out.trim.add(roundBox(0.02, 0.03, 0.17, 0.009, 2).translate(0.915 * s, 0.8, -0.6));
    for (const x of [0.32, -0.28]) out.trim.add(roundBox(0.54, 0.012, 0.018, 0.005, 2).rotateY(0.1).rotateX(0.5).translate(x, 0.975, 0.54));
    return [exhaust(out.chrome, out.dark, 0.52, 0.3, -2.47, 0.052), exhaust(out.chrome, out.dark, -0.52, 0.3, -2.47, 0.052)];
  },

  raijinGt(k) {
    const { body, d, out } = k, L = body.outline.length;
    const cut = (name) => d.cuts.find((c) => c.name === name);
    // Front: deep lamps in the corners, a shallow grille between them, a wide mouth with the intercooler.
    k.patch('trim', null, [[0, 0.58], [0.395, 0.583], [0.385, 0.69], [0, 0.686]], 0.002, { nu: 14 });
    k.patch('grille', 'grille', [[0, 0.59], [0.38, 0.593], [0.371, 0.68], [0, 0.676]], 0.004, { rep: [4.5, 1] });
    k.picture('head', 'raijinHead');
    headLamp(k, cut('head'), { depth: 0.07, bulbs: [[0.7, 0.654, 0.05, 'projector'], [0.555, 0.649, 0.045, 'reflector'], [0.832, 0.658, 0.034, 'amber']] });
    k.patch('trim', null, [[0, 0.228], [0.66, 0.228], [0.6, 0.445], [0, 0.445]], 0.002, { nu: 20 });
    k.patch('cooler', 'cooler', [[0, 0.262], [0.44, 0.262], [0.44, 0.418], [0, 0.418]], 0.004);
    k.patch('grille', 'grille', [[0.455, 0.245], [0.63, 0.245], [0.58, 0.43], [0.455, 0.43]], 0.004, { rep: [2, 1.5] });
    k.patch('lampAmber', null, [[0.79, 0.4], [0.93, 0.4], [0.93, 0.435], [0.79, 0.435]], 0.004);
    // Street kit: lip with upright corners, skirts, rear spats.
    out.trim.add(body.sweep(-1.14, 1.14, [[0.05, 0.145], [0.058, 0.158], [0.022, 0.19], [0.0, 0.215], [-0.1, 0.205], [-0.1, 0.145]], { taper: 0.18 }));
    out.gloss.add(body.sweep(-1.0, 1.0, [[0.074, 0.138], [0.074, 0.148], [-0.08, 0.15], [-0.08, 0.138]], { taper: 0.16, follow: false }));
    const s0 = body.outline.sAtZ(d.axle - d.arch - 0.02), s1 = body.outline.sAtZ(-d.axle + d.arch + 0.02);
    out.trim.add(body.sweep(s0, s1, [[0.028, 0.148], [0.042, 0.165], [0.03, 0.212], [0.0, 0.256], [-0.06, 0.256], [-0.06, 0.148]], { taper: 0.1 }), true);
    scoop(k, 1.4, 0.98, 0.46, 0.052);
    // Rear: two round lamps a side set into the painted panel, the outer one bigger; plate in the bumper.
    k.picture('tail', 'raijinTail');
    tailLamp(k, cut('tailOuter'));
    tailLamp(k, cut('tailInner'));
    k.patch('reverse', null, [[0.5, 0.505], [0.64, 0.505], [0.64, 0.535], [0.5, 0.535]], 0.005, { rear: true });
    k.plate('RJN-GT', 0.47, -1, 0.36, 0.115);
    // Rear valance: dark panel with four fins, one big round pipe.
    k.patch('trim', null, [[0, 0.2], [0.78, 0.2], [0.68, 0.36], [0, 0.36]], 0.003, { rear: true, nu: 18 });
    const zR = d.outline[d.outline.length - 1][1];
    for (const x of [0.13, 0.3]) out.gloss.add(roundBox(0.012, 0.11, 0.2, 0.004, 1).rotateX(0.18).translate(x - 0.06, 0.205, zR + 0.07), true);
    out.trim.add(body.sweep(L - 1.0, L - 0.62, [[0.03, 0.15], [0.036, 0.17], [0.01, 0.3], [-0.04, 0.3], [-0.04, 0.15]], { taper: 0.14 }), true);
    gtWing(k);
    mirrors(out.paint, out.mirror, out.trim, body, 0.93, 0.995, 0.2, 0.165, 0.1);
    doorHandles(out.dark, out.paint, body, -0.62, 0.79, 0.15);
    banner(out.sticker, k.cabin, 0.8, 0.925, 80, ATLAS_DECALS.banner);
    decal(out.sticker, body, 0.46, 0.02, 0.585, 0.65, ATLAS_DECALS.wing);
    decal(out.sticker, body, -1.78, -2.06, 0.66, 0.715, ATLAS_DECALS.quarter);
    for (const x of [0.3, -0.27]) out.trim.add(roundBox(0.52, 0.012, 0.018, 0.005, 2).rotateY(0.1).rotateX(0.5).translate(x, 0.945, 0.68));
    return [exhaust(out.chrome, out.dark, 0.52, 0.262, -2.36, 0.058)];
  },
};

/**
 * Build the body of `spec` in body space (y = 0 ground, z = 0 midway between the axles).
 * @returns {{ group, cabin, inner, seat: {eye, wheel}, tail, reverse, tips: THREE.Vector3[], design, dispose() }}
 */
export function buildModel(spec, color, livery = true) {
  const id = DESIGNS[spec.id] ? spec.id : 'kaido86';
  const d = DESIGNS[id];
  const body = new Body(d);
  const names = ['paint', 'trim', 'gloss', 'dark', 'chrome', 'mirror', 'grille', 'head', 'tail', 'reverse', 'lampAmber', 'cooler', 'lens', 'plate', 'sticker', 'cabinPaint', 'cabinTrim', 'glass', 'interior', 'seatCloth', 'seatAccent', 'cage'];
  const out = Object.fromEntries(names.map((n) => [n, new Bucket()]));
  const textures = [], extra = [];
  const art = (name, ...args) => { const t = ART[name](...args); textures.push(t); return t; };
  const tex = {};

  for (const g of body.skin()) out.paint.add(g, true);
  for (const g of body.liners(d.size.trackWidth / 2 - d.tireWidth / 2 - 0.06)) out.dark.add(g, true);
  underbody(out.dark, d);
  const cabin = buildCabin(body, d.cabin);
  out.cabinPaint.add(cabin.paint, true);
  out.cabinTrim.add(cabin.trim, true);
  out.glass.add(cabin.glass, true);
  const seat = interior(out, body, cabin, d, id);

  const kit = {
    body, d, out, cabin,
    patch(bucket, artName, corners, off, { rear = false, nu, rep } = {}) {
      const g = body.patch(corners, off, { rear, nu });
      if (artName && bucket !== 'grille') tex[bucket] ??= art(artName);
      if (bucket === 'grille') {
        const uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * rep[0], uv.getY(i) * rep[1]);
        if (!tex[artName]) { tex[artName] = art(artName); tex[artName].wrapS = tex[artName].wrapT = THREE.RepeatWrapping; }
        out[artName === 'slats' ? 'slats' : 'grille'] ??= new Bucket();
        out[artName === 'slats' ? 'slats' : 'grille'].add(g, true);
        return;
      }
      out[bucket].add(g, true);
    },
    /** Picture of a material whose parts are solid geometry, not patches. */
    picture(bucket, artName) { tex[bucket] ??= art(artName); },
    /** Flat number plate on the centre line at the front (+1) or rear (−1). */
    plate(text, y, end, w, h) {
      const p = body.wall(end > 0 ? 0 : body.outline.length, y, 0.014, new THREE.Vector3());
      const g = new THREE.PlaneGeometry(w, h);
      if (end < 0) g.rotateY(Math.PI);
      out.plate.add(g.translate(0, y, p.z));
      tex.plate = art('plate', text);
    },
  };
  const tips = BUILD[id](kit);

  const paintMap = paintTexture(body, id, color, livery);
  textures.push(paintMap);
  const M = (C, o) => { const m = new C(o); extra.push(m); return m; };
  const P = THREE.MeshPhysicalMaterial, S = THREE.MeshStandardMaterial;
  const paint = M(P, { map: paintMap, metalness: 0.18, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.035, envMapIntensity: 1.15 });
  const trim = M(S, { color: '#131416', roughness: 0.62 });
  const tailMat = M(S, { map: tex.tail, emissiveMap: art(CABIN[id].glow), emissive: '#ffffff', emissiveIntensity: 0.25, roughness: 0.25 });
  const reverseMat = M(S, { color: '#d9dcde', emissive: '#ffffff', emissiveIntensity: 0, roughness: 0.25 });
  const mats = {
    paint, cabinPaint: paint, trim, cabinTrim: trim,
    gloss: M(S, { color: '#0c0d0f', roughness: 0.12 }),
    dark: M(S, { color: '#050506', roughness: 1, envMapIntensity: 0.15, side: THREE.DoubleSide }),
    chrome: M(S, { color: '#c9cdd1', metalness: 1, roughness: 0.18, side: THREE.DoubleSide }),
    mirror: M(S, { color: '#aeb6bd', metalness: 1, roughness: 0.05 }),
    grille: M(S, { map: tex.grille, roughness: 0.7, metalness: 0.2, envMapIntensity: 0.6 }),
    slats: M(S, { map: tex.slats ?? null, roughness: 0.6, envMapIntensity: 0.7 }),
    head: M(S, { map: tex.head, emissiveMap: CABIN[id].headGlow ? art(CABIN[id].headGlow) : tex.head, emissive: '#fff4dc', emissiveIntensity: 0.55, metalness: 0.2, roughness: 0.2 }),
    tail: tailMat, reverse: reverseMat,
    lampAmber: M(S, { color: '#e07a16', emissive: '#a34a00', emissiveIntensity: 0.25, roughness: 0.3 }),
    cooler: M(S, { map: tex.cooler ?? null, roughness: 0.45, metalness: 0.5 }),
    plate: M(S, { map: tex.plate ?? tex.sticker ?? null, roughness: 0.5 }),
    sticker: paint,   // livery stickers: Kaido and Raijin on the paint atlas; the cockpit lining must not copy them (it would cover the windscreen banner)
    glass: M(S, { color: '#0a0d0f', roughness: 0.03, metalness: 0, transparent: true, opacity: 0.62, envMapIntensity: 1.4, side: THREE.FrontSide, depthWrite: false }),
    lens: M(S, { color: '#ffffff', roughness: 0.04, metalness: 1, transparent: true, opacity: 0.17, envMapIntensity: 1.3, side: THREE.FrontSide, depthWrite: false }), // clear lamp cover: a thin mirror film, so only its reflections show
    interior: M(S, { color: '#1c1d20', map: interiorTextures().leather, roughness: 0.75, envMapIntensity: 0.4, side: THREE.DoubleSide }),
    seatCloth: M(S, { color: CABIN[id].cloth, map: interiorTextures().cloth, roughness: 0.95, envMapIntensity: 0.3 }),
    seatAccent: M(S, { color: CABIN[id].accent, roughness: 0.7 }),
    cage: M(S, { color: CABIN[id].cage, roughness: 0.45, metalness: 0.3 }),
  };

  // Brawler stickers sit on the sticker sheet, which the plate material carries: same material, own mesh to hide.
  if (id === 'brawlerV8') mats.sticker = mats.plate;
  const group = new THREE.Group(), cabinGroup = new THREE.Group();
  group.add(cabinGroup);
  const IN_CABIN = new Set(['cabinPaint', 'cabinTrim', 'glass', 'interior', 'seatCloth', 'seatAccent', 'cage']);
  const CAST = new Set(['paint', 'cabinPaint', 'cabinTrim', 'gloss', 'dark', 'glass']);
  const geos = [], built = {}, meshes = {};
  for (const [name, b] of Object.entries(out)) {
    if (!b.size) continue;
    const g = b.build(), mesh = new THREE.Mesh(g, mats[name]);
    geos.push(g);
    built[name] = g;
    meshes[name] = mesh;
    mesh.castShadow = CAST.has(name);
    const clear = name === 'glass' || name === 'lens';
    mesh.receiveShadow = !clear;
    mesh.renderOrder = clear ? 5 : -5;
    (IN_CABIN.has(name) ? cabinGroup : group).add(mesh);
  }

  // Seen from the driver's seat the outer skin is culled: its back faces become door cards, pillars and headliner.
  const inner = new THREE.Group();
  inner.visible = false;
  const lining = M(S, { color: '#34363b', emissive: '#1e1f22', roughness: 0.9, envMapIntensity: 0.6, side: THREE.BackSide });
  for (const name of ['paint', 'cabinPaint', 'cabinTrim']) if (built[name]) inner.add(new THREE.Mesh(built[name], lining));
  group.add(inner);

  // Fit small deviations between the design and the physics spec.
  const n = d.size;
  group.scale.set((spec.width ?? n.width) / n.width, (spec.height ?? n.height) / n.height, (spec.wheelbase ?? n.wheelbase) / n.wheelbase);

  // Livery off: the sticker mesh is hidden (compiles nothing) and the paint map is drawn without the livery layer.
  const sticker = meshes.sticker ?? null;
  if (sticker) sticker.visible = livery !== false;
  let look = { color, livery: livery !== false };

  return {
    group, cabin: cabinGroup, inner, seat, paint, tail: tailMat, reverse: reverseMat, head: mats.head, tips, design: d, id, sticker,
    /** Repaint in place: same texture and material, only the canvas is redrawn. No-op when nothing changes. */
    setPaint(c, on = true) {
      on = on !== false;
      if (c === look.color && on === look.livery) return false;
      look = { color: c, livery: on };
      repaintTexture(paintMap, body, id, c, on);
      if (sticker) sticker.visible = on;
      return true;
    },
    get look() { return { ...look }; },
    dispose() { for (const x of [...geos, ...extra, ...textures]) x.dispose(); },
  };
}
