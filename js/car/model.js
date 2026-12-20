// Assembles the body of one car from analytic surfaces, patches and small solid parts.
import * as THREE from 'three';
import { ATLAS, Body, Bucket, buildCabin, roundBox } from './shell.js';
import { DESIGNS } from './designs.js';
import { paintTexture, reliefTexture, repaintTexture, ART, ATLAS_DECALS } from './paint.js';
import { createCarPaint } from './carPaint.js';
import { interiorTextures, metricUv } from './interiorTextures.js';
import { boxLamp, headLamp, ribbed, roundLamp, tailLamp } from './lamps.js';
import { loftRings, proGrid, proSweep } from './solids.js';
import { sportCabin } from './seats.js';
import { bodyOf } from './build.js';

/** Boxes that close the car from below and behind the wheels. */
function underbody(b, d) {
  const inner = d.size.trackWidth / 2 - d.tireWidth / 2 - 0.05;
  const zF = d.outline[0][1], zR = d.outline[d.outline.length - 1][1], lo = d.sill - 0.02;
  const box = (w, y0, y1, z0, z1) => b.add(new THREE.BoxGeometry(w * 2, y1 - y0, z1 - z0).translate(0, (y0 + y1) / 2, (z0 + z1) / 2));
  const core = d.topY[d.topY.length - 1][1] - 0.12;
  if (d.floor) { // an open cabin: the core is low between the bulkhead and the rear shelf
    box(inner, lo, core, d.axle - d.arch - 0.12, zF - 0.16);
    box(inner, lo, d.floor, zR + 0.16, d.axle - d.arch - 0.12);
    box(inner, d.floor, core, zR + 0.16, -d.axle + d.arch - 0.24);
  } else box(inner, lo, core, zR + 0.16, zF - 0.16);
  const wide = d.halfWidth - 0.1, gap = d.arch + 0.02;
  box(wide - 0.08, lo, 0.45, d.axle + gap, zF - 0.2);
  box(wide, lo, 0.45, -d.axle + gap, d.axle - gap);
  box(wide - 0.06, lo, 0.45, zR + 0.2, -d.axle - gap);
}

/**
 * Seats, carpet and rear bench (seats.js) and, on the Kaido, a cage; visible through the glass.
 * Dash, doors, console and steering wheel are the cockpit (cockpit.js); this returns the measurements it is built
 * from, all in body space.
 */
function interior(out, body, cabin, d, id) {
  const { cage } = out, belt = body.topAt(0, -0.3), seatZ = d.cabin.top.a[1] - 0.42, head = d.size.height;
  const floor = d.floor ?? d.topY[d.topY.length - 1][1] - 0.12; // top of the dark core under the cabin
  sportCabin(out, body, d, { seatZ, floor, ...CABIN[id].seats });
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
    eye, header, dashTop, dashRear, outline, floor, belt, seatZ, head, consoleH: d.consoleH ?? 0.16,
    wheel: new THREE.Vector3(0.34, dashTop - 0.1, eye.z + 0.48),
    side: at(cabin.sideColumn, belt)[0],          // inner half width at the window sill
    cabin,                                        // the glasshouse: point(column, height), roofAt(x, z), pillarA
    rear: d.cabin.base.c[1],
    // The body's top skin runs under the cabin at sill height. From the seat it is cut away inside this box,
    // which opens the foot well down to the dark core (the floor).
    cutaway: { x: at(cabin.sideColumn, belt)[0] - 0.01, y0: floor - 0.05, y1: belt + 0.06, z0: seatZ - 0.75, z1: dashRear + 0.25 },
    // The same box from outside: a little smaller, so it never reaches the feet of the pillars.
    open: { x: at(cabin.sideColumn, belt)[0] - 0.035, y0: floor - 0.05, y1: belt + 0.03, z0: seatZ - 0.75, z1: dashRear + 0.25 },
  };
}

/** Exhaust pipe opening to the rear; returns the tip position. */
function exhaust(chrome, dark, x, y, z, r) {
  chrome.add(new THREE.LatheGeometry([[r * 0.82, -0.16], [r * 0.82, 0.004], [r, 0.006], [r * 1.02, 0], [r, -0.01], [r * 0.98, -0.2]].reverse().map(([a, b]) => new THREE.Vector2(a, b)), 20)
    .rotateX(-Math.PI / 2).translate(x, y, z));
  dark.add(new THREE.CircleGeometry(r * 0.84, 16).rotateY(Math.PI).translate(x, y, z + 0.06));
  return new THREE.Vector3(x, y, z);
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
  k.patch('sticker', 'proSheet', [[s0, y0], [s1, y0], [s1, y1], [s0, y1]], 0.003, { nu: 14, nv: 20 });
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

// Lip of a bolt-on fender [radial, outward]: upright inner face, rounded crest, sloping back onto the flare.
const WIDE_LIP = [[0.002, -0.006], [0.002, 0.026], [0.002, 0.026], [0.01, 0.036], [0.026, 0.036], [0.07, 0.008], [0.08, -0.006], [0.08, -0.006]];

/** Bolt-on fender over the arch at axle `z`: a lip around the opening and a ring of rivets on the flare. */
function proFender(k, z, { section: sec = WIDE_LIP, rivets = 9 } = {}) {
  const { body, d, out } = k, p = new THREE.Vector3(), n = new THREE.Vector3();
  const a0 = Math.asin((d.sill - 0.01 - d.wheelY) / d.arch), span = Math.PI - 2 * a0;
  const at = (a, r, off) => {
    const zz = z + Math.cos(a) * (d.arch + r), y = d.wheelY + Math.sin(a) * (d.arch + r);
    return body.wall(body.outline.sAtZ(zz), y, off, p).toArray();
  };
  out.trim.add(proSweep(40, sec.length, (i, j) => at(a0 + span * i / 39, ...sec[j])), true);
  if (!rivets) return;
  const dome = new THREE.SphereGeometry(0.011, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
  for (let r = 0; r < rivets; r++) {
    const a = a0 + 0.12 + (span - 0.24) * r / (rivets - 1), zz = z + Math.cos(a) * (d.arch + 0.105), y = d.wheelY + Math.sin(a) * (d.arch + 0.105), s = body.outline.sAtZ(zz);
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

/**
 * Street wing in body colour: a blade with thick rounded ends and a lower element, on two upright stands that grow
 * out of the boot lid, with a brake light under the trailing edge.
 */
function gtWing(k) {
  const { body, out } = k, half = 0.735, y = 1.208, zLE = -1.985, N = 48;
  const blade = (chord, aoa, y0, z0, wide, lip) => {
    const foil = wingSection(z0, y0, chord, aoa), mid = foil.reduce((v, [, b]) => v + b, 0) / foil.length;
    const at = (i, j) => {
      const x = wide * (1 - 2 * i / (N - 1)), e = Math.max(0, (Math.abs(x) - (wide - 0.075)) / 0.075), fat = 1 + lip * e * e;
      return [x, mid + (foil[j][1] - mid) * fat - 0.01 * lip * e * e, foil[j][0]];
    };
    return plainUv(withUv(proSweep(N, foil.length, at)), body);
  };
  out.paint.add(blade(0.265, 0.13, y, zLE, half, 1.1));
  out.gloss.add(blade(0.09, 0.3, y - 0.052, zLE - 0.17, 0.56, 0));
  // Stands: a leaning airfoil slice that widens at the foot, on a base plate.
  const x0 = 0.59, foot = body.topAt(x0, -2.1) - 0.012, P = 14, R = 18;
  out.gloss.add(proSweep(P, R, (i, j) => {
    const t = i / (P - 1), a = j / R * Math.PI * 2, len = 0.085 + 0.04 * (1 - t) ** 3, w = 0.011 + 0.016 * (1 - t) ** 4;
    return [x0 - 0.02 * t + Math.cos(a) * w, foot + (y - 0.006 - foot) * t, -2.085 - 0.03 * t + Math.sin(a) * len];
  }), true);
  out.gloss.add(roundBox(1.4, 0.014, 0.01, 0.004, 1).translate(0, y + 0.045, zLE - 0.262));
  out.trim.add(roundBox(0.3, 0.014, 0.012, 0.004, 2).translate(0, y + 0.012, zLE - 0.262));
}

/** Paint colour of the skin for parts that run along it: `at(u, v)` gives [s, y] for the part's own UVs. */
function skinUv(g, body, at) {
  const uv = g.attributes.uv, p = g.attributes.position;
  for (let i = 0; i < uv.count; i++) { const [s, y] = at(uv.getX(i), uv.getY(i), p.getY(i)); uv.setXY(i, ...body.uvWall(Math.min(s, 2 * body.outline.length - s), y)); }
  return g;
}

/** Recess behind an opening: a painted edge that turns inwards, dark walls, and a floor for a mesh or a cooler. */
function recess(k, cut, depth, { edge = 0.014, floor = null, rep = 10 } = {}) {
  const { body, out } = k;
  out.paint.add(skinUv(body.loft(cut, [[1, 0], [1, -edge * 0.35, -0.0025], [1, -edge, -0.004]], { flat: true }), body, (s, y) => [s, y]), true);
  out.trim.add(body.loft(cut, [[1, -edge, -0.004], [1, -depth, -0.012]]), true);
  const g = body.loft(cut, [[1, -depth, -0.011], [0.5, -depth], [0.01, -depth]], { flat: !!floor });
  if (!floor) { out.dark.add(g, true); return; }
  const uv = g.attributes.uv, [rx, ry, y0 = 0] = Array.isArray(rep) ? rep : [rep, rep];
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * rx, (uv.getY(i) - y0) * ry);
  k.art(floor);
  (out[floor] ??= new Bucket()).add(g, true);
}

/** Edge of an opening that holds a whole row of parts: painted lip, dark walls and a black back that follows the skin. */
function frame(k, cut, depth) {
  const { body, out } = k, s = cut.pts.map((p) => p[0]), y = cut.pts.map((p) => p[1]), s1 = Math.max(...s), y0 = Math.min(...y), y1 = Math.max(...y);
  out.paint.add(skinUv(body.loft(cut, [[1, 0], [1, -0.004, -0.0015], [1, -0.01, -0.002]], { flat: true }), body, (a, b) => [a, b]), true);
  out.trim.add(body.loft(cut, [[1, -0.01, -0.002], [1, -depth]]), true);
  k.patch('dark', null, [[0, y0], [s1, y0], [s1, y1], [0, y1]], -depth, { rear: !!cut.rear, nu: 30 });
}

/** Black panel with air slots between bonnet and windscreen, as wide as the screen. */
function cowl(k, depth = 0.1) {
  const { body, d, out } = k, { front, a } = d.cabin.base, half = a[0] - 0.02, zAt = (x) => front + (a[1] - front) * (x / a[0]) ** 2;
  const sheet = (x0, x1, v0, v1, h) => proGrid(30, 4, (u, v) => {
    const x = x0 + (x1 - x0) * u, z = zAt(x) + depth * (v0 + (v1 - v0) * v) * (1 - 0.35 * (x / half) ** 4), e = 0.01;
    return [x, body.topAt(x, z) + h, z, ...new THREE.Vector3(body.topAt(x - e, z) - body.topAt(x + e, z), 2 * e, body.topAt(x, z - e) - body.topAt(x, z + e)).normalize().toArray()];
  });
  out.trim.add(sheet(-half, half, -0.2, 1, 0.003));
  for (const [p, q] of [[0.06, 0.3], [0.34, 0.56]]) for (const v of [0.45, 0.62, 0.79]) out.dark.add(sheet(p, q, v, v + 0.07, 0.0045), true);
}

/** Bonnet scoop, open to the front: a hump in body colour over a dark duct with a mesh and a bar in the middle. */
function scoop(k, { half, z0, z1, h }) {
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
  out.paint.add(plainUv(proGrid(48, 5, (u, v) => { const x = half * (2 * u - 1), a = v * Math.PI / 2, t = skin(x); return [x, top(x, from(x)) - t * (1 - Math.cos(a)), from(x) + t * 0.6 * Math.sin(a * 2), 0, Math.cos(a), Math.sin(a) + 0.1]; }), body));
  out.dark.add(proGrid(40, 2, (u, v) => { const x = wide * (2 * u - 1); return [x, top(x, from(x)) - skin(x) - 0.001, from(x) - 0.12 * v, 0, -1, 0]; }));
  const mesh = proGrid(40, 4, (u, v) => { const x = wide * (2 * u - 1), z = from(x) - 0.05, lo = body.topAt(x, z), hi = top(x, from(x)) - skin(x); return [x, lo + (hi - lo) * v, z, 0, 0, 1]; }), q = mesh.attributes.uv;
  k.art('grille');
  for (let i = 0; i < q.count; i++) q.setXY(i, q.getX(i) * 6, q.getY(i) * 0.75);
  out.grille.add(mesh);
  out.trim.add(roundBox(0.012, h * 0.94, 0.07, 0.004, 2).translate(0, body.topAt(0, z0) + h * 0.44, z0 - 0.047));
}

/** Racing fuel cap on the left flank: black seat, polished flip lid with a ring of screws. */
function fuelCap(k, z, y, r = 0.058) {
  const { body, out } = k, s = body.outline.sAtZ(z), p = body.wall(s, y, 0, new THREE.Vector3()), n = body.wallNormal(s, y, new THREE.Vector3());
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n), put = (g) => g.applyQuaternion(turn).translate(p.x, p.y, p.z);
  const lathe = (pts) => put(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a * r, b)), 40));
  out.trim.add(lathe([[1.22, -0.012], [1.2, 0.004], [1.0, 0.006]]));
  out.chrome.add(lathe([[1.02, 0], [1.02, 0.012], [0.98, 0.015], [0.84, 0.015], [0.8, 0.01], [0.74, 0.01], [0.7, 0.016], [0.3, 0.02], [0.0001, 0.021]]));
  for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * Math.PI * 2; out.trim.add(put(new THREE.CylinderGeometry(0.0032, 0.0032, 0.003, 10).translate(Math.cos(a) * r * 0.91, 0.0155, Math.sin(a) * r * 0.91))); }
}

/** Wiper lying on the hatch glass. */
function hatchWiper(k) {
  const { cabin, out } = k, at = (i, t, off) => { const c = cabin.columns, p = cabin.point(c + i, t, new THREE.Vector3()), a = cabin.point(c + i + 1, t, new THREE.Vector3()).sub(cabin.point(c + i - 1, t, new THREE.Vector3())), b = cabin.point(c + i, t + 0.01, new THREE.Vector3()).sub(cabin.point(c + i, t - 0.01, new THREE.Vector3())), n = a.cross(b).normalize(); if (n.y < 0) n.negate(); return p.addScaledVector(n, off); };
  const line = (pts, r) => out.trim.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, r, 6));
  line([at(0, 0.03, 0.012), at(4, 0.16, 0.016), at(12, 0.3, 0.012)], 0.0055);
  line([at(-22, 0.2, 0.007), at(6, 0.28, 0.008), at(38, 0.4, 0.007)], 0.005);
  out.trim.add(new THREE.SphereGeometry(0.016, 14, 8).translate(...at(0, 0.03, 0.006).toArray()));
}

/** Bonnet outlet on each side: a black frame sunk behind a thin edge, with slats that open backwards. */
function louvres(k, x0, x1, z0, z1, n = 5) {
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

/** Door mirrors: a shell with a flat glass in a dark frame, on a foot at the corner of the side window. `square`: 1 oval, 0 a box. */
function doorMirrors(k, x, y, z, { w = 0.2, h = 0.125, square = 0.62, shell = 'paint' } = {}) {
  const { body, out } = k, N = 10, M = 24;
  const ring = (t, i) => { const a = i / M * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), f = (v) => Math.sign(v) * Math.abs(v) ** square, r = Math.cos(t * Math.PI / 2) ** 0.55; return [f(c) * w / 2 * r - 0.012 * t * (c > 0 ? 1 : 0), f(s) * h / 2 * r + 0.004 * t, 0.1 * Math.sin(t * Math.PI / 2)]; };
  const at = (g) => g.rotateY(-0.16).translate(x, y, z);
  out[shell].add(at(plainUv(withUv(proSweep(N, M, (i, j) => ring(i / (N - 1) * 0.985, j))), body)), true);
  out.trim.add(at(proSweep(2, M, (i, j) => { const q = ring(0, j); return [q[0] * 0.985, q[1] * 0.985, -0.012 * i - 0.0005]; })), true);
  const glass = new THREE.Shape(Array.from({ length: M }, (_, j) => { const q = ring(0, j); return new THREE.Vector2(-q[0] * 0.91, q[1] * 0.88); }));
  out.mirror.add(at(new THREE.ShapeGeometry(glass).rotateY(Math.PI).translate(0, 0, -0.0135)), true);
  out.trim.add(proSweep(6, 12, (i, j) => { const t = i / 5, a = j / 12 * Math.PI * 2; return [x - 0.07 - 0.11 * t, y - h / 2 + 0.016 - 0.035 * t * t + Math.sin(a) * (0.011 + 0.012 * t), z + 0.035 + Math.cos(a) * (0.03 + 0.03 * t)]; }), true);
}

/** proSweep() makes no UVs; the paint bucket needs them. */
function withUv(g) {
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  return g;
}

/** Big wing on two swan-neck stands, with end plates and a gurney flap; end plates carry stickers. */
function proWing(k, { span = 1.68, zLE = -2.2, yLE = 1.3, x = 0.4, sticker = true } = {}) {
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

/** Duck tail in body colour along the edge of the boot or hatch, `half` wide each way, on a deck edge at height y0. */
function duckTail(k, half, y0) {
  const { body, out } = k, L = body.outline.length, N = 60, o = { x: 0, z: 0, nx: 0, nz: 0 };
  const section = [[-0.16, 0.888], [-0.1, 0.905], [-0.045, 0.93], [-0.014, 0.944], [-0.004, 0.943], [-0.005, 0.934], [-0.03, 0.918], [-0.062, 0.885], [-0.075, 0.85], [-0.16, 0.85]];
  out.paint.add(plainUv(withUv(loftRings(N, section.length, (i, j) => {
    const s = half * (1 - 2 * i / (N - 1)), e = Math.min(1, (half - Math.abs(s)) / 0.16), up = e * (2 - e), [off, y] = section[j];
    body.outline.at(L - s, o);
    return [o.x + o.nx * off, y0 + (y - 0.86) * (0.2 + 0.8 * up), o.z + o.nz * off];
  })), body));
}

/**
 * Lip under the front bumper, `half` along the outline each way, its top at the bumper's lower edge y.
 * 'street' is the Kaido's own small lip, 'deep' reaches further down and out.
 */
function frontLip(k, kind, y, half) {
  const sec = kind === 'deep'
    ? [[0, 0], [0.02, -0.006], [0.045, -0.026], [0.08, -0.042], [0.09, -0.054], [0.088, -0.08], [0.072, -0.092], [-0.12, -0.094], [-0.12, 0]]
    : [[0, 0], [0.014, -0.004], [0.03, -0.021], [0.056, -0.034], [0.064, -0.044], [0.062, -0.066], [0.05, -0.076], [-0.1, -0.078], [-0.1, 0]];
  k.out.trim.add(k.body.sweep(-half, half, sec.map(([a, b]) => [a, y + b]), { taper: kind === 'deep' ? 0.14 : 0.12 }));
}

/** Flat splitter well out in front on two rods, a stepped lip above it; top of the lip at y, rods from the bumper at rodY. */
function splitter(k, y, half, rodY) {
  const { body, d, out } = k;
  out.trim.add(body.sweep(-half - 0.1, half + 0.1, [[0.075, y - 0.086], [0.078, y - 0.08], [0.075, y - 0.072], [-0.12, y - 0.07], [-0.12, y - 0.086]], { taper: 0.25, follow: false }));
  out.trim.add(body.sweep(-half, half, [[0.012, y - 0.07], [0.026, y - 0.064], [0.028, y - 0.046], [0.014, y - 0.02], [-0.004, y], [-0.12, y], [-0.12, y - 0.07]], { taper: 0.2 }));
  const rod = [body.wall(0.44, rodY, -0.01, new THREE.Vector3()), new THREE.Vector3(0.45, y - 0.074, d.outline[0][1] + 0.052)];
  out.chrome.add(new THREE.TubeGeometry(new THREE.LineCurve3(...rod), 2, 0.0055, 10), true);
  out.chrome.add(new THREE.SphereGeometry(0.011, 12, 8).translate(...rod[1].toArray()), true);
}

/** Exhaust tips: one pipe at x, or a mirrored pair at ±x for each entry of xs. */
function pipes(k, xs, y, z, r, pair = true) {
  const tips = [];
  for (const x of xs) for (const side of pair ? [1, -1] : [1]) tips.push(exhaust(k.out.chrome, k.out.dark, x * side, y, z, r));
  return tips;
}

/** Per car: tail lamp glow map, seat cloth, seat accents (belts), cage. */
const CABIN = {
  kaido86: { glow: 'kaidoTailGlow', headGlow: 'lampHeadGlow', cloth: '#5c6672', accent: '#a8251d', cage: '#a8251d', seats: { look: 'retro', carpet: 'interior', belts: 'harness' } },
  brawlerV8: { glow: 'brawlerTailGlow', headGlow: 'lampHeadGlow', cloth: '#33353b', accent: '#c9641c', cage: '#3a3e43', seats: { look: 'muscle', carpet: 'interior', belts: 'harness' } },
  raijinGt: { glow: 'raijinTailGlow', headGlow: 'lampHeadGlow', cloth: '#353c4a', accent: '#2a63bd', cage: '#3a3e43', seats: {} },
};

const BUILD = {
  kaido86(k) {
    const { body, d, out } = k, L = body.outline.length, cut = (name) => d.cuts.find((c) => c.name === name);
    const bar = (bucket, s, section) => out[bucket].add(body.sweep(-s, s, section, { div: 0.06 }));
    // Nose: one dark row with a square lamp, an amber corner and a slatted grille between the lamps.
    frame(k, cut('nose'), 0.05);
    const p = k.parts;
    k.picture('head', 'lampHead');
    boxLamp(k, [[0.43, 0.577], [0.742, 0.577], [0.736, 0.675], [0.43, 0.68]]);
    out.trim.add(body.loft({ round: 0.012, pts: [[0.756, 0.577], [0.936, 0.577], [0.918, 0.671], [0.752, 0.675]] }, [[1, -0.04], [1, -0.001]]), true);
    ribbed(k, 'lampAmber', [[0.758, 0.579], [0.934, 0.579], [0.916, 0.669], [0.754, 0.673]], { off: 0.0005, ribs: 14 });
    k.patch('grille', 'grille', [[0, 0.57], [0.42, 0.57], [0.42, 0.69], [0, 0.69]], -0.042, { nu: 16, rep: [5, 1.4] });
    bar('trim', 0.412, [[-0.002, 0.672], [0.002, 0.677], [0.002, 0.686], [-0.03, 0.689], [-0.03, 0.668]]);
    bar('trim', 0.412, [[-0.002, 0.573], [0.002, 0.576], [0.002, 0.594], [-0.004, 0.599], [-0.03, 0.6], [-0.03, 0.571]]);
    for (const y of [0.618, 0.636, 0.654]) bar('trim', 0.412, [[-0.01, y - 0.0035], [-0.008, y], [-0.01, y + 0.0035], [-0.032, y + 0.0015], [-0.032, y - 0.0055]]);
    for (const s of [0.415]) out.trim.add(body.loft({ round: 0.003, pts: [[s - 0.008, 0.572], [s + 0.006, 0.572], [s + 0.006, 0.688], [s - 0.008, 0.688]] }, [[1, -0.045], [1, 0], [0.9, 0.002], [0.02, 0.002]]), true);
    // Bumper: grooved rubber band, a slot with the marker lamps beside it, a low intake over the lip.
    const groove = (y) => [[-0.004, y - 0.002], [0.008, y], [0.011, y + 0.004], [0.011, y + 0.01], [0.008, y + 0.014], [-0.004, y + 0.016]];
    for (const y of [0.442, 0.4615]) out.trim.add(body.sweep(-1.15, 1.15, groove(y), { taper: 0.03 }));
    recess(k, cut('slot'), 0.05, { floor: 'grille', rep: 13 });
    recess(k, cut('mouth'), 0.08, { floor: 'grille', rep: 13 });
    bar('trim', 0.63, [[-0.012, 0.276], [-0.01, 0.282], [-0.012, 0.288], [-0.05, 0.286], [-0.05, 0.278]]);
    out.trim.add(body.loft(cut('marker'), [[1, 0], [1, -0.012]]), true);
    ribbed(k, 'lampAmber', [[0.474, 0.39], [0.746, 0.39], [0.746, 0.428], [0.474, 0.428]], { off: -0.001, ribs: 22 });
    if (p.front === 'splitter') splitter(k, 0.226, 0.8, 0.36);
    else frontLip(k, p.front === 'deep' ? 'deep' : 'street', 0.226, 1.1);
    // Flanks: black bolt-on arches that run into the skirts, a rubber strip along the waist.
    const s0 = body.outline.sAtZ(d.axle - d.arch - 0.02), s1 = body.outline.sAtZ(-d.axle + d.arch + 0.02);
    for (const z of [d.axle, -d.axle]) proFender(k, z, { section: [[0.002, -0.006], [0.002, 0.014], [0.002, 0.014], [0.007, 0.021], [0.02, 0.0225], [0.046, 0.014], [0.056, 0.006], [0.06, -0.006], [0.06, -0.006]], rivets: 0 });
    out.trim.add(body.sweep(s0, s1, [[0.028, 0.146], [0.038, 0.158], [0.036, 0.196], [0.026, 0.232], [0.012, 0.25], [-0.004, 0.256], [-0.06, 0.256], [-0.06, 0.146]], { taper: 0.05 }), true);
    out.trim.add(body.sweep(s0 + 0.04, s1 - 0.04, [[-0.004, 0.546], [0.006, 0.548], [0.0085, 0.556], [0.006, 0.564], [-0.004, 0.566]], { taper: 0.02 }), true);
    // Tail: wide lamps in a dark band, amber outside, the plate between them.
    frame(k, cut('band'), 0.03);
    k.picture('tail', 'kaidoTail');
    const rear = (c) => ({ rear: true, round: 0.01, pts: c }), lamp = (a, b, y0 = 0.609, y1 = 0.733) => [[a, y0], [b, y0], [b - (b > 0.9 ? 0.016 : 0), y1], [a, y1]];
    out.trim.add(body.loft(rear(lamp(0.35, 0.93, 0.606, 0.736)), [[1, -0.035], [1, 0], [0.9, -0.004], [0.5, -0.004], [0.02, -0.004]]), true);
    for (const [bucket, p, q, ribs, rect] of [['tail', 0.356, 0.436, 9, [0.75, 0, 1, 1]], ['reverse', 0.441, 0.508, 9, [0, 0, 1, 1]], ['tail', 0.513, 0.728, 9, [0, 0, 0.75, 1]], ['lampAmber', 0.733, 0.924, 9, [0, 0, 1, 1]]]) ribbed(k, bucket, lamp(p, q), { off: 0.0015, ribs, lying: true, rear: true, amp: 0.0011, rect });
    k.patch('trim', null, [[0, 0.6], [0.345, 0.6], [0.345, 0.742], [0, 0.742]], -0.026, { rear: true });
    for (let i = 0; i < 4; i++) out.trim.add(body.sweep(L - 0.34, L + 0.34, [[-0.027, 0.618 + i * 0.032], [-0.021, 0.62 + i * 0.032], [-0.021, 0.63 + i * 0.032], [-0.027, 0.632 + i * 0.032]], { div: 0.08 }));
    k.plate('86-DRFT', 0.668, -1, 0.33, 0.108, -0.016);
    out.trim.add(body.sweep(L - 0.33, L + 0.33, [[-0.03, 0.727], [0.002, 0.728], [0.004, 0.742], [-0.03, 0.744]], { div: 0.06 }));
    for (const y of [0.452, 0.474]) out.trim.add(body.sweep(L - 1.24, L + 1.24, groove(y), { taper: 0.03 }));
    out.trim.add(body.sweep(L - 0.98, L + 0.98, [[0, 0.262], [0.01, 0.256], [0.014, 0.212], [0.008, 0.19], [-0.08, 0.186], [-0.08, 0.262]], { taper: 0.08 }));
    // Wing: duck tail along the edge of the hatch, none, or a race wing on the hatch.
    if (p.wing === 'stock') duckTail(k, 0.735, 0.86);
    else if (p.wing === 'race') proWing(k, { span: 1.42, zLE: -1.94, yLE: 1.17, x: 0.34, sticker: false });
    if (p.bonnet === 'vented') louvres(k, 0.36, 0.52, 1.45, 1.2);
    else if (p.bonnet === 'scoop') scoop(k, { half: 0.22, z0: 1.5, z1: 1.0, h: 0.05 });
    doorMirrors(k, 0.885, 0.965, 0.42, { w: 0.175, h: 0.112, square: 0.36, shell: 'trim' });
    doorHandles(out.dark, out.trim, body, -0.36, 0.752, 0.13);
    // Stickers: windscreen banner, one on each front wing and rear quarter.
    banner(out.sticker, k.cabin, 0.8, 0.925, 80, ATLAS_DECALS.banner);
    decal(out.sticker, body, 1.2, 0.86, 0.685, 0.742, ATLAS_DECALS.wing);
    decal(out.sticker, body, -0.62, -0.92, 0.69, 0.742, ATLAS_DECALS.quarter);
    for (const x of [0.28, -0.26]) out.trim.add(roundBox(0.5, 0.012, 0.018, 0.005, 2).rotateY(0.1).rotateX(0.5).translate(x, 0.905, 0.73));
    cowl(k);
    hatchWiper(k);
    if (p.exhaust === 'twin') return pipes(k, [0.48], 0.225, -2.19, 0.046);
    if (p.exhaust === 'big') return pipes(k, [0.46], 0.235, -2.19, 0.062, false);
    return [exhaust(out.chrome, out.dark, 0.48, 0.225, -2.19, 0.046)];
  },

  brawlerV8(k) {
    const { body, d, out } = k, L = body.outline.length, cut = (name) => d.cuts.find((c) => c.name === name);
    const bar = (bucket, s, section) => out[bucket].add(body.sweep(-s, s, section, { div: 0.06 }));
    // Nose: one deep black mouth under the bonnet edge, two round lamps a side, a framed mesh between them.
    const p = k.parts;
    frame(k, cut('grille'), 0.085);
    k.picture('head', 'lampHead');
    for (const s of [0.6, 0.765]) roundLamp(k, s, 0.624, 0.0585, { set: 0.026 + (s > 0.7 ? 0.004 : 0), projector: s > 0.7 });
    for (const y of [0.578, 0.6, 0.622, 0.644, 0.666]) out.trim.add(body.sweep(0.47, 0.83, [[-0.062, y - 0.0045], [-0.056, y], [-0.062, y + 0.0045], [-0.084, y + 0.002], [-0.084, y - 0.006]]), true);
    k.patch('grille', 'grille', [[0, 0.56], [0.475, 0.56], [0.475, 0.69], [0, 0.69]], -0.052, { nu: 18, rep: [6, 1.6] });
    const hoop = { centre: true, round: 0.03, pts: [[0, 0.566], [0.485, 0.568], [0.475, 0.682], [0, 0.686]] };
    out.trim.add(body.loft(hoop, [[1, -0.084], [1, -0.026], [0.985, -0.022], [0.962, -0.024], [0.955, -0.05]]), true);
    out.chrome.add(body.loft(hoop, [[0.985, -0.0215], [0.975, -0.0195], [0.965, -0.0235]]), true);
    bar('gloss', 0.46, [[-0.034, 0.619], [-0.03, 0.623], [-0.03, 0.63], [-0.034, 0.634], [-0.052, 0.634], [-0.052, 0.619]]);
    // Bumper in body colour with a black insert, the cooler deep in the chin, a duct for the brakes on each corner.
    bar('trim', 0.94, [[-0.004, 0.447], [0.006, 0.45], [0.009, 0.457], [0.009, 0.469], [0.006, 0.476], [-0.004, 0.479]]);
    recess(k, cut('chin'), 0.1, { floor: 'cooler', rep: [1.4, 4.6, 0.25] });
    bar('gloss', 0.555, [[-0.02, 0.31], [-0.017, 0.316], [-0.02, 0.322], [-0.06, 0.32], [-0.06, 0.312]]);
    recess(k, cut('duct'), 0.07, { floor: 'grille', rep: 13 });
    out.trim.add(body.loft({ round: 0.008, pts: [[0.985, 0.448], [1.115, 0.448], [1.115, 0.482], [0.985, 0.482]] }, [[1, -0.004], [1, 0.004], [0.97, 0.005], [0.95, -0.002]]), true);
    ribbed(k, 'lampAmber', [[0.99, 0.452], [1.11, 0.452], [1.11, 0.478], [0.99, 0.478]], { off: 0.005, ribs: 12 });
    // Pro-drift kit: flat splitter well out in front on two rods, a stepped lip above it, canards on the corners.
    if (p.front === 'stock') {
      splitter(k, 0.232, 1.12, 0.42);
      for (const [y, s] of [[0.33, 0.9], [0.415, 0.96]]) out.gloss.add(body.sweep(s, 1.13, [[0.05, y], [0.05, y + 0.007], [-0.02, y + 0.03], [-0.02, y]], { taper: 0.08 }), true);
    } else frontLip(k, p.front === 'deep' ? 'deep' : 'street', 0.232, 1.12);
    // Bonnet: an open scoop in the middle, outlets beside it, a quick-release pin on each front corner.
    if (p.bonnet === 'stock') scoop(k, { half: 0.25, z0: 1.6, z1: 0.96, h: 0.062 });
    if (p.bonnet !== 'smooth') louvres(k, 0.44, 0.6, 1.42, 1.14);
    for (const r of [[0.024, 0.004, 'trim'], [0.016, 0.008, 'chrome'], [0.005, 0.02, 'chrome']]) out[r[2]].add(new THREE.CylinderGeometry(r[0] * 0.94, r[0], r[1], 24).translate(0.6, body.topAt(0.6, 2.02) + r[1] / 2 - 0.001, 2.02), true);
    // Flanks: bolted arches, a skirt with a flat blade under it, a race cap on the left quarter.
    for (const z of [d.axle, -d.axle]) proFender(k, z);
    const s0 = body.outline.sAtZ(d.axle - d.arch - 0.03), s1 = body.outline.sAtZ(-d.axle + d.arch + 0.03);
    out.trim.add(body.sweep(s0, s1, [[0.028, 0.168], [0.044, 0.18], [0.046, 0.2], [0.032, 0.232], [0.012, 0.262], [-0.004, 0.27], [-0.06, 0.27], [-0.06, 0.168]], { taper: 0.1 }), true);
    out.trim.add(body.sweep(s0 + 0.02, s1 - 0.02, [[0.085, 0.15], [0.085, 0.158], [-0.06, 0.16], [-0.06, 0.148]], { taper: 0.2 }), true);
    fuelCap(k, -1.83, 0.865);
    // Tail: a black band across the whole car with two long light bars a side and a ribbed panel in the middle.
    frame(k, cut('band'), 0.04);
    k.picture('tail', 'brawlerTail');
    for (const [a, b] of [[0.315, 0.592], [0.606, 0.882]]) {
      const lens = [[a, 0.729], [b, 0.729], [b - (b > 0.8 ? 0.012 : 0), 0.847], [a, 0.847]];
      out.trim.add(body.loft({ rear: true, round: 0.026, pts: [[a - 0.007, 0.722], [b + 0.006, 0.722], [b + (b > 0.8 ? -0.006 : 0.006), 0.854], [a - 0.007, 0.854]] }, [[1, -0.038], [1, -0.006], [0.97, -0.004], [0.9, -0.01], [0.02, -0.01]]), true);
      ribbed(k, 'tail', lens, { off: -0.003, ribs: 7, lying: true, rear: true, amp: 0.0012, edge: 0.006 });
    }
    k.patch('gloss', null, [[0, 0.715], [0.295, 0.715], [0.295, 0.861], [0, 0.861]], -0.03, { rear: true });
    for (let i = 0; i < 5; i++) out.trim.add(body.sweep(L - 0.29, L + 0.29, [[-0.03, 0.727 + i * 0.027], [-0.02, 0.73 + i * 0.027], [-0.02, 0.738 + i * 0.027], [-0.03, 0.741 + i * 0.027]], { div: 0.08 }));
    out.chrome.add(body.sweep(L - 0.86, L + 0.86, [[-0.006, 0.867], [0.004, 0.869], [0.005, 0.873], [0.003, 0.877], [-0.006, 0.878]], { div: 0.06, taper: 0.05 }));
    recess(k, cut('plate'), 0.028);
    out.trim.add(body.loft({ rear: true, round: 0.008, pts: [[0.385, 0.55], [0.585, 0.55], [0.585, 0.59], [0.385, 0.59]] }, [[1, 0], [1, 0.003], [0.95, 0.003], [0.02, 0.003]]), true);
    ribbed(k, 'reverse', [[0.39, 0.554], [0.58, 0.554], [0.58, 0.586], [0.39, 0.586]], { off: 0.004, ribs: 20, rear: true });
    // Valance: an open black tunnel with deep fins, a pipe in each end of it.
    const zR = d.outline[d.outline.length - 1][1];
    recess(k, cut('valance'), 0.14);
    for (const x of [0, 0.15, 0.3]) out.gloss.add(roundBox(0.01, 0.17, 0.34, 0.004, 1).rotateX(0.14).translate(x, 0.225, zR + 0.13), x > 0);
    out.trim.add(body.sweep(L - 0.96, L + 0.96, [[0.02, 0.2], [0.028, 0.19], [0.02, 0.178], [-0.3, 0.15], [-0.3, 0.2]], { taper: 0.12 }));
    if (p.wing === 'stock') proWing(k);
    else if (p.wing === 'duck') duckTail(k, 0.8, 0.985);
    // Stickers: plate, race number on doors and bonnet, sponsors, windscreen banner.
    proSticker(k, 'number', 0.2, -0.27, 0.44, 0.8);
    out.plate.add(new THREE.PlaneGeometry(0.36, 0.115).rotateY(Math.PI).translate(0, 0.556, body.wall(L, 0.556, -0.018, new THREE.Vector3()).z));
    proRemap(out.plate, out.plate.size - 4, 'plate', false);
    proSticker(k, 'torqwerk', 0.42, -0.12, 0.83, 0.9);
    proSticker(k, 'sideways', 0.38, -0.3, 0.29, 0.355);
    proSticker(k, 'moonshift', -1.92, -2.25, 0.54, 0.6);
    proTopSticker(k, 'number', 0.42, 2.04, 1.69);
    proTopSticker(k, 'hexgrip', 0.5, 0.93, 0.83);
    proBanner(k);
    doorMirrors(k, 1.0, 1.025, 0.16, { w: 0.185, h: 0.104, square: 0.5 });
    doorHandles(out.dark, out.trim, body, -0.58, 0.82, 0.15);
    cowl(k);
    for (const x of [0.32, -0.28]) out.trim.add(roundBox(0.54, 0.012, 0.018, 0.005, 2).rotateY(0.1).rotateX(0.5).translate(x, 0.975, 0.54));
    if (p.exhaust === 'quad') return pipes(k, [0.44, 0.6], 0.3, -2.47, 0.044);
    if (p.exhaust === 'center') return pipes(k, [0.075], 0.3, -2.47, 0.044);
    return [exhaust(out.chrome, out.dark, 0.52, 0.3, -2.47, 0.052), exhaust(out.chrome, out.dark, -0.52, 0.3, -2.47, 0.052)];
  },

  raijinGt(k) {
    const { body, d, out } = k, L = body.outline.length, p = k.parts;
    const painted = (a, b, section, taper) => skinUv(body.sweep(a, b, section, { taper }), body, (u, v, y) => [a + (b - a) * u, y]);
    const cut = (name) => d.cuts.find((c) => c.name === name);
    // Nose: deep lamps in the corners, a framed grille between them, the cooler deep in the mouth, side intakes
    // and a brake duct in front of each wheel.
    k.picture('head', 'lampHead');
    headLamp(k, cut('head'), { depth: 0.075, bulbs: [[0.715, 0.64, 0.053, 'projector'], [0.553, 0.64, 0.047, 'reflector'], [0.868, 0.64, 0.036, 'amber']] });
    recess(k, cut('grille'), 0.05, { floor: 'grille', rep: 13 });
    out.gloss.add(body.sweep(-0.352, 0.352, [[-0.016, 0.632], [-0.016, 0.645], [-0.034, 0.648], [-0.034, 0.629]], { div: 0.06 }));
    recess(k, cut('mouth'), 0.085, { floor: 'cooler', rep: [1.4, 4.6, 0.25] });
    recess(k, cut('sideIntake'), 0.07, { floor: 'grille', rep: 13 });
    recess(k, cut('duct'), 0.05);
    k.patch('trim', null, [[0.612, 0.428], [0.738, 0.428], [0.738, 0.468], [0.612, 0.468]], 0.002);
    k.patch('lampAmber', null, [[0.619, 0.434], [0.731, 0.434], [0.731, 0.462], [0.619, 0.462]], 0.005);
    k.patch('trim', null, [[body.outline.sAtZ(0.872), 0.69], [body.outline.sAtZ(0.808), 0.69], [body.outline.sAtZ(0.808), 0.722], [body.outline.sAtZ(0.872), 0.722]], 0.002);
    k.patch('lampAmber', null, [[body.outline.sAtZ(0.867), 0.695], [body.outline.sAtZ(0.813), 0.695], [body.outline.sAtZ(0.813), 0.717], [body.outline.sAtZ(0.867), 0.717]], 0.005);
    // Black lip under the bumper, painted skirts over a black sill, painted corners at the tail.
    if (p.front === 'stock') out.trim.add(body.sweep(-1.14, 1.14, [[0, 0.224], [0.016, 0.22], [0.034, 0.205], [0.062, 0.198], [0.07, 0.19], [0.07, 0.166], [0.058, 0.152], [-0.1, 0.148], [-0.1, 0.224]], { taper: 0.14 }));
    else if (p.front === 'deep') frontLip(k, 'deep', 0.224, 1.14);
    else splitter(k, 0.224, 0.86, 0.4);
    const s0 = body.outline.sAtZ(d.axle - d.arch - 0.015), s1 = body.outline.sAtZ(-d.axle + d.arch + 0.015);
    out.paint.add(painted(s0, s1, [[0, 0.278], [0.014, 0.272], [0.03, 0.25], [0.038, 0.225], [0.034, 0.202], [0, 0.194], [-0.02, 0.194], [-0.02, 0.278]], 0.12), true);
    out.trim.add(body.sweep(s0, s1, [[0.03, 0.2], [0.046, 0.192], [0.046, 0.172], [0.03, 0.16], [-0.03, 0.16], [-0.03, 0.2]], { taper: 0.12 }), true);
    out.paint.add(painted(L - 1.06, L - 0.42, [[0, 0.31], [0.012, 0.285], [0.026, 0.225], [0.03, 0.182], [0.018, 0.168], [-0.04, 0.168], [-0.04, 0.31]], 0.12), true);
    // Tail: two round lamps a side, the outer one bigger; the plate in its own recess in the bumper.
    k.picture('tail', 'raijinTail');
    tailLamp(k, cut('tailOuter'), 0.045);
    tailLamp(k, cut('tailInner'), 0.045);
    recess(k, cut('plate'), 0.026);
    k.plate('RJN-GT', 0.508, -1, 0.34, 0.112, -0.016);
    for (const [bucket, a, b] of [['lampAmber', 0.7, 0.79], ['reverse', 0.6, 0.694]]) {
      k.patch('trim', null, [[a - 0.007, 0.483], [b + 0.007, 0.483], [b + 0.007, 0.533], [a - 0.007, 0.533]], 0.002, { rear: true });
      k.patch(bucket, null, [[a, 0.489], [b, 0.489], [b, 0.527], [a, 0.527]], 0.005, { rear: true });
    }
    // Diffuser between the bumper corners, one big round pipe in its own cut-out.
    recess(k, cut('valance'), 0.11);
    const zR = d.outline[d.outline.length - 1][1];
    for (const x of [0.085, 0.235]) out.gloss.add(roundBox(0.01, 0.12, 0.26, 0.004, 1).rotateX(0.16).translate(x, 0.228, zR + 0.12), true);
    out.trim.add(body.sweep(L - 0.6, L + 0.6, [[0.006, 0.206], [0.012, 0.196], [0.006, 0.186], [-0.3, 0.16], [-0.3, 0.206]], { taper: 0.1 }));
    if (p.bonnet === 'stock') louvres(k, 0.42, 0.57, 1.36, 1.1);
    else if (p.bonnet === 'scoop') scoop(k, { half: 0.24, z0: 1.55, z1: 1.0, h: 0.055 });
    if (p.wing === 'stock') gtWing(k);
    else if (p.wing === 'race') proWing(k, { span: 1.6, zLE: -1.98, yLE: 1.27, x: 0.42, sticker: false });
    doorMirrors(k, 0.955, 1.0, 0.3);
    doorHandles(out.dark, out.paint, body, -0.44, 0.795, 0.16);
    banner(out.sticker, k.cabin, 0.8, 0.925, 80, ATLAS_DECALS.banner);
    decal(out.sticker, body, 0.5, 0.2, 0.6, 0.644, ATLAS_DECALS.wing);
    for (const x of [0.3, -0.27]) out.trim.add(roundBox(0.52, 0.012, 0.018, 0.005, 2).rotateY(0.1).rotateX(0.5).translate(x, 0.948, 0.7));
    if (p.exhaust === 'twin') return pipes(k, [0.5], 0.245, -2.385, 0.054);
    if (p.exhaust === 'quad') return pipes(k, [0.43, 0.57], 0.245, -2.385, 0.046);
    return [exhaust(out.chrome, out.dark, 0.5, 0.245, -2.385, 0.06)];
  },
};

/**
 * Build the body of `spec` in body space (y = 0 ground, z = 0 midway between the axles).
 * `parts`: the body parts (js/car/build.js bodyOf; a whole build works too), stock when left out.
 * @returns {{ group, cabin, inner, seat: {eye, wheel}, tail, reverse, tips: THREE.Vector3[], design, parts,
 *   setPaint(color, livery): boolean, setParts(parts): boolean, dispose() }}
 */
export function buildModel(spec, color, livery = true, parts) {
  const id = DESIGNS[spec.id] ? spec.id : 'kaido86';
  const d = DESIGNS[id];
  const body = new Body(d);
  const NAMES = ['paint', 'trim', 'gloss', 'dark', 'chrome', 'mirror', 'grille', 'head', 'tail', 'reverse', 'lampAmber', 'cooler', 'lens', 'plate', 'sticker', 'cabinPaint', 'cabinTrim', 'glass', 'interior', 'seatCloth', 'seatAccent', 'cage'];
  const textures = [], extra = [];
  const art = (name, ...args) => { const t = ART[name](...args); textures.push(t); return t; };
  const tex = {}; // pictures, made once: a rebuild with other parts finds them here

  /** All geometry of the car with these parts, in buckets by material. */
  function shape(p) {
  const out = Object.fromEntries(NAMES.map((n) => [n, new Bucket()]));
  for (const g of body.skin()) out.paint.add(g, true);
  for (const g of body.liners(d.size.trackWidth / 2 - d.tireWidth / 2 - 0.06)) out.dark.add(g, true);
  underbody(out.dark, d);
  const cabin = buildCabin(body, d.cabin);
  out.cabinPaint.add(cabin.paint, true);
  out.cabinTrim.add(cabin.trim, true);
  out.glass.add(cabin.glass, true);
  const seat = interior(out, body, cabin, d, id);

  const kit = {
    body, d, out, cabin, parts: p,
    patch(bucket, artName, corners, off, { rear = false, nu, nv, rep } = {}) {
      const g = body.patch(corners, off, { rear, nu, nv });
      if (artName && bucket !== 'grille') tex[bucket] ??= art(artName);
      if (bucket === 'grille') {
        const uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * rep[0], uv.getY(i) * rep[1]);
        if (!tex[artName]) { tex[artName] = art(artName); tex[artName].wrapS = tex[artName].wrapT = THREE.RepeatWrapping; }
        out.grille.add(g, true);
        return;
      }
      out[bucket].add(g, true);
    },
    /** Repeating picture for a bucket of the same name (meshes, coolers). */
    art(name) { if (!tex[name]) { tex[name] = art(name); tex[name].wrapS = tex[name].wrapT = THREE.RepeatWrapping; } },
    /** Picture of a material whose parts are solid geometry, not patches. */
    picture(bucket, artName) { tex[bucket] ??= art(artName); },
    /** Flat number plate on the centre line at the front (+1) or rear (−1). */
    plate(text, y, end, w, h, off = 0.014) {
      const p = body.wall(end > 0 ? 0 : body.outline.length, y, off, new THREE.Vector3());
      const g = new THREE.PlaneGeometry(w, h);
      if (end < 0) g.rotateY(Math.PI);
      out.plate.add(g.translate(0, y, p.z));
      tex.plate ??= art('plate', text);
    },
  };
  const tips = BUILD[id](kit);
  return { out, cabin, seat, tips };
  }
  let current = bodyOf(parts);
  const first = shape(current), { cabin, seat } = first;
  let tips = first.tips;

  const paintMap = paintTexture(body, id, color, livery);
  textures.push(paintMap);
  const M = (C, o) => { const m = new C(o); extra.push(m); return m; };
  const P = THREE.MeshPhysicalMaterial, S = THREE.MeshStandardMaterial;
  const relief = reliefTexture(body, id);
  if (relief) textures.push(relief);
  const paint = relief ? createCarPaint({ map: paintMap, relief }) : M(P, { map: paintMap, metalness: 0.18, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.035, envMapIntensity: 1.15 });
  if (relief) { extra.push(paint); paint.userData.setColor(color); }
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
    head: M(S, { map: tex.head, emissiveMap: CABIN[id].headGlow ? art(CABIN[id].headGlow) : tex.head, emissive: '#fff4dc', emissiveIntensity: 0.55, metalness: 0.2, roughness: 0.2 }),
    tail: tailMat, reverse: reverseMat,
    lampAmber: M(S, { color: '#e07a16', emissive: '#a34a00', emissiveIntensity: 0.25, roughness: 0.3 }),
    cooler: M(S, { color: '#8d9297', map: tex.cooler ?? null, roughness: 0.45, metalness: 0.5 }),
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
  else if (relief) mats.sticker = M(S, { map: paintMap, roughness: 0.3 }); // printed film: no flakes
  const group = new THREE.Group(), cabinGroup = new THREE.Group();
  group.add(cabinGroup);
  const IN_CABIN = new Set(['cabinPaint', 'cabinTrim', 'glass', 'interior', 'seatCloth', 'seatAccent', 'cage']);
  const CAST = new Set(['paint', 'cabinPaint', 'cabinTrim', 'gloss', 'dark', 'glass']);
  // One mesh per material, also for a bucket that is empty with these parts (hidden then): a part change only swaps
  // geometry, so meshes, materials and the scene stay as they are and nothing compiles.
  const built = {}, meshes = {};
  const geometryOf = (b) => (b.size ? b.build() : new THREE.BufferGeometry());
  for (const name of NAMES) {
    const b = first.out[name], g = geometryOf(b), mesh = new THREE.Mesh(g, mats[name]);
    built[name] = g;
    meshes[name] = mesh;
    mesh.visible = b.size > 0;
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
  const lined = {};
  for (const name of ['paint', 'cabinPaint', 'cabinTrim']) inner.add(lined[name] = new THREE.Mesh(built[name], lining));
  group.add(inner);

  // Fit small deviations between the design and the physics spec.
  const n = d.size;
  group.scale.set((spec.width ?? n.width) / n.width, (spec.height ?? n.height) / n.height, (spec.wheelbase ?? n.wheelbase) / n.wheelbase);

  // Livery off: the sticker mesh is hidden (compiles nothing) and the paint map is drawn without the livery layer.
  const sticker = meshes.sticker;
  sticker.visible = livery !== false && first.out.sticker.size > 0;
  let look = { color, livery: livery !== false };

  return {
    group, cabin: cabinGroup, inner, seat, paint, tail: tailMat, reverse: reverseMat, head: mats.head, design: d, id, sticker,
    /** Exhaust tip positions in body space; new ones after setParts(). */
    get tips() { return tips; },
    /** The body parts on show. */
    get parts() { return { ...current }; },
    /**
     * Show other body parts: the car is built again and the new geometry goes into the same meshes. Materials,
     * textures, seat and cabin stay. No-op when the parts are the same. @returns {boolean} whether anything changed
     */
    setParts(next) {
      const p = bodyOf(next);
      if (Object.keys(p).every((k) => p[k] === current[k])) return false;
      current = p;
      const s = shape(p);
      for (const name of NAMES) {
        const b = s.out[name], g = geometryOf(b), old = built[name];
        meshes[name].geometry = g;
        if (lined[name]) lined[name].geometry = g;
        meshes[name].visible = b.size > 0 && (name !== 'sticker' || look.livery);
        built[name] = g;
        old.dispose();
      }
      tips = s.tips;
      return true;
    },
    /** Repaint in place: same texture and material, only the canvas is redrawn. No-op when nothing changes. */
    setPaint(c, on = true) {
      on = on !== false;
      if (c === look.color && on === look.livery) return false;
      look = { color: c, livery: on };
      repaintTexture(paintMap, body, id, c, on);
      paint.userData.setColor?.(c);
      sticker.visible = on && built.sticker.attributes.position !== undefined;
      return true;
    },
    get look() { return { ...look }; },
    dispose() { for (const x of [...Object.values(built), ...extra, ...textures]) x.dispose(); },
  };
}
