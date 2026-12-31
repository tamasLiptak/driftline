// Lamps with real depth: openings cut into the skin (Body.cuts, shell.js), a dark housing behind them, reflector
// bowls and lenses as geometry, a clear cover flush with the skin. The openings are data: DESIGNS[id].cuts.
// Lit parts go into the `head` and `tail` buckets, so switching lamps, remote cars and ghosts work as before.
import * as THREE from 'three';
import { proGrid } from './solids.js';

/**
 * Cells of the 512 x 288 lamp pictures (lampPicture() in paint.js): reflector or ring left, lens right, below them a
 * strip from dark to bright metal for the housing walls.
 */
const CELL = { left: 0.25, right: 0.75 }, HALF = [0.245, 0.435], MID = 1 - 128 / 288, STRIP = 1 - 272 / 288;

/**
 * Round part turned from [radius, depth] pairs, outermost first, facing +z; UVs lie flat on one picture cell,
 * the picture's circle touches the cell edges at radius `full`.
 */
function turned(pts, cell, full, seg = 32) {
  const g = new THREE.LatheGeometry(pts.map(([r, z]) => new THREE.Vector2(Math.max(r, 1e-5), z)), seg).rotateX(Math.PI / 2);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, CELL[cell] + p.getX(i) / full * HALF[0], MID + p.getY(i) / full * HALF[1]);
  return g;
}

/** Glass dome of radius r, its rim at depth z, `h` high. */
const dome = (r, z, h, n = 8) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n * Math.PI / 2; return [r * Math.cos(t), z + h * Math.sin(t)]; });
/** Reflector bowl from the rim radius r at depth 0 down to the neck. */
const bowl = (r, neck, deep, n = 8) => Array.from({ length: n + 1 }, (_, i) => { const q = r + (neck - r) * (i / n); return [q, -deep * (1 - ((q - neck) / (r - neck)) ** 2)]; });

/** Puts a +z part at `at` (Vector3), turned by yaw (outwards, rad) and tilted up by pitch. */
const place = (g, at, yaw, pitch = 0) => g.rotateX(-pitch).rotateY(yaw).translate(at.x, at.y, at.z);

/** Housing and seam every lamp shares. `lit`: bucket of the metal walls (with a lamp picture), black without. */
export function shell(k, cut, depth, lit = null) {
  const { body, out } = k;
  /** Metal shade along the depth: the u of the strip per row. */
  const shade = (g, rows) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) { const t = uv.getY(i) * (rows.length - 1), a = Math.min(rows.length - 2, Math.floor(t)); uv.setXY(i, rows[a] + (rows[a + 1] - rows[a]) * (t - a), STRIP); } return g; };
  const wall = body.loft(cut, [[1, 0.0005], [0.975, -depth * 0.22], [0.95, -depth * 0.25], [0.9, -depth]]);
  const back = body.loft(cut, [[0.9, -depth], [0.5, -depth], [0.02, -depth]]);
  if (lit) out[lit].add(shade(wall, [0.05, 0.42, 0.3, 0.12]), true).add(shade(back, [0.12, 0.08, 0.05]), true);
  else out.dark.add(wall, true).add(back, true);
  out.trim.add(body.loft(cut, [[1, 0.0012, 0.0045], [1, 0.0012]]), true);
}

/**
 * Small flat lamp on the skin over the four corners `c` ([s, y], as for Body.patch): a rounded rubber frame and a lens that
 * swells out of it. Several `buckets` share the frame, side by side in s.
 */
export function marker(k, buckets, c, rear = false) {
  const { body, out } = k, cut = { pts: c, round: 0.007, rear }, n = buckets.length, [a, b] = [c[0][0], c[1][0]];
  out.trim.add(body.loft(cut, [[1, -0.001, 0.0065], [1, 0.0032, 0.0055], [1, 0.0042, 0.0025], [1, 0.0005, 0]]), true);
  buckets.forEach((bucket, i) => {
    const s0 = a + (b - a) * i / n + (i ? 0.0015 : 0.001), s1 = a + (b - a) * (i + 1) / n - (i < n - 1 ? 0.0015 : 0.001), y0 = c[0][1] + 0.001, y1 = c[2][1] - 0.001;
    out[bucket].add(body.loft({ pts: [[s0, y0], [s1, y0], [s1, y1], [s0, y1]], round: 0.006, rear }, [[1, 0], [1, 0.0035, -0.0004], [1, 0.0056, -0.0022], [1, 0.0062, -0.005], [0.02, 0.0064]]), true);
  });
}

/**
 * Headlamp with round units in a metal housing. `bulbs`: [s, y, radius, kind] along the nose, kind is 'projector',
 * 'reflector' or 'amber' (indicator).
 */
export function headLamp(k, cut, { depth, bulbs }) {
  const { body, out } = k, at = new THREE.Vector3(), n = new THREE.Vector3();
  shell(k, cut, depth, 'head');
  for (const [s, y, r, kind] of bulbs) {
    body.wall(s, y, -depth * 0.42, at); body.wallNormal(s, y, n);
    const yaw = Math.atan2(n.x, n.z) * 0.6;
    const put = (g) => place(g, at, yaw);
    if (kind === 'projector') {
      out.chrome.add(put(turned([[r, -0.004], [r, 0.002], [r * 0.95, 0.004], [r * 0.9, 0], [r * 0.82, -0.014], [r * 0.7, -0.018]], 'left', r)), true);
      out.trim.add(put(turned([[r * 0.72, -0.018], [r * 0.7, 0.002], [r * 0.64, 0.002]], 'left', r)), true);
      out.head.add(put(turned(dome(r * 0.65, -0.002, r * 0.3), 'right', r * 0.65)), true);
    } else {
      out.chrome.add(put(turned([[r, -0.004], [r * 1.0, 0.002], [r * 0.95, 0.003], [r * 0.93, 0]], 'left', r)), true);
      const deep = r * 0.6;
      (kind === 'amber' ? out.chrome : out.head).add(put(turned(bowl(r * 0.94, r * 0.16, deep), 'left', r * 0.94)), true);
      if (kind === 'amber') out.lampAmber.add(put(turned(dome(r * 0.8, -deep * 0.45, r * 0.6, 6), 'right', r, 20)), true);
      else out.head.add(put(turned(dome(r * 0.2, -deep, r * 0.42, 5), 'right', r * 0.62, 16)), true);
    }
  }
  out.lens.add(body.loft(cut, [[1, 0.0006], [0.75, 0.0015], [0.5, 0.002], [0.25, 0.002], [0.02, 0.002]], { smooth: true }), true);
}

/**
 * Round tail lamp: chrome ring, red outer lens with a raised lip, dark groove, bright core lens, thin clear cover. With `dish` the
 * lamp sits that deep (m) at the end of a painted slope.
 */
export function tailLamp(k, cut, depth = 0.03, dish = 0) {
  const { body, out } = k, [s, y] = cut.c, r = cut.r * 0.985 - dish, at = new THREE.Vector3(), n = new THREE.Vector3();
  if (dish) {
    const slope = body.loft(cut, [[1, 0], [1, -0.0015, -0.0015], [1, -dish + 0.001, -dish + 0.0015], [1, -dish - 0.001, -dish]], { flat: true }), uv = slope.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, ...body.uvWall(uv.getX(i), uv.getY(i)));
    out.paint.add(slope, true);
    out.dark.add(body.loft(cut, [[1, -dish - 0.001, -dish], [1, -depth, -dish]]), true).add(body.loft(cut, [[1, -depth, -dish], [0.02, -depth]]), true);
  } else shell(k, cut, depth);
  const L = body.outline.length;
  body.wall(L - s, y, -dish, at); body.wallNormal(L - s, y, n);
  // The part faces +z in its own space; n points backwards, so the turn is about half a circle.
  const yaw = Math.atan2(n.x, n.z), pitch = Math.asin(n.y), put = (g) => place(g, at, yaw, pitch);
  out.chrome.add(put(turned([[r, -0.012], [r, 0.003], [r * 0.97, 0.005], [r * 0.935, 0.002], [r * 0.92, -0.01]], 'left', r, 40)), true);
  const rim = r * 0.925, groove = r * 0.5;
  out.tail.add(put(turned([[rim, -0.009], [rim * 0.97, -0.002], [rim * 0.9, 0.0025], [rim * 0.78, 0.004], [rim * 0.66, 0.002], [groove * 1.03, -0.005], [groove, -0.013]], 'left', r, 40)), true);
  out.tail.add(put(turned(dome(groove * 0.88, -0.013, 0.0165), 'right', groove * 0.88, 32)), true);
  if (dish) out.lens.add(put(turned(dome(rim, 0.0025, 0.007, 5), 'left', r, 40)), true);
}

/**
 * Moulded lens with ribs: lies `off` above the skin over the four corners [s, y] (inner low, outer low, outer high,
 * inner high), its edge rolls in by `edge` (0: a plain sheet with fewer triangles, for a lens in its own rim). `ribs` upright flutes, or lying ones with `lying`. `rect` is the part
 * [u0, v0, u1, v1] of the lamp picture it shows.
 */
function ribbed(k, bucket, c, { off = 0.001, ribs = 24, amp = 0.0012, lying = false, rear = false, edge = 0.007, rect = [0, 0, 1, 1] } = {}) {
  const { body, out } = k, L = body.outline.length, at = new THREE.Vector3(), n = new THREE.Vector3(), lip = [0, 0.004, 0.012, 0.03];
  const ends = edge ? 7 : 1, nu = (lying ? (edge ? 14 : 10) : ribs * 4) + ends, nv = (lying ? ribs * 4 : 6) + ends;
  /** Even steps with a few close ones at both ends for the rolled edge. */
  const step = (i, m) => (!edge ? i / (m - 1) : i < 4 ? lip[i] : i > m - 5 ? 1 - lip[m - 1 - i] : 0.03 + 0.94 * (i - 3) / (m - 7));
  const g = proGrid(nu, nv, (a, b) => {
    const u = step(Math.round(a * (nu - 1)), nu), v = step(Math.round(b * (nv - 1)), nv), s = (c[0][0] * (1 - u) + c[1][0] * u) * (1 - v) + (c[3][0] * (1 - u) + c[2][0] * u) * v, y = (c[0][1] * (1 - u) + c[1][1] * u) * (1 - v) + (c[3][1] * (1 - u) + c[2][1] * u) * v;
    const d = Math.min(u, 1 - u, v, 1 - v), roll = edge * (1 - Math.min(1, d / 0.012)) ** 2, rib = amp * Math.abs(Math.sin(Math.PI * ribs * (lying ? v : u)));
    body.wall(rear ? L - s : s, y, off + rib - roll, at); body.wallNormal(rear ? L - s : s, y, n);
    return [...at.toArray(), ...n.toArray()];
  });
  g.computeVertexNormals();
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, rect[0] + (rect[2] - rect[0]) * step(Math.round(uv.getX(i) * (nu - 1)), nu), rect[1] + (rect[3] - rect[1]) * step(Math.round(uv.getY(i) * (nv - 1)), nv));
  out[bucket].add(g, true);
}

/** Black frame around a lamp or grille that sits `set` behind the skin: a wall from the back, a rolled front edge, a short way in. */
export function bezel(k, cut, set, { wide = 0.005, deep = 0.05 } = {}) {
  k.out.trim.add(k.body.loft(cut, [[1, -set - deep, wide], [1, -set + 0.001, wide], [1, -set + 0.003, wide * 0.6], [1, -set + 0.0025, 0], [1, -set, -0.001], [1, -set - 0.008, -0.0015]]), true);
}

/**
 * One cell of a moulded lamp: a lens with a raised rim and a ribbed face a little lower, `set` behind the skin. The other
 * arguments as for ribbed(); clear() closes a row of cells with one pane.
 */
export function lensCell(k, bucket, c, { set = 0.01, rear = false, rect = [0, 0, 1, 1], ...ribs } = {}) {
  const { body, out } = k, L = body.outline.length, a = Math.min(...c.map((p) => p[0])), b = Math.max(...c.map((p) => p[0])), y0 = Math.min(...c.map((p) => p[1])), y1 = Math.max(...c.map((p) => p[1]));
  const rim = body.loft({ rear, round: 0.004, pts: c }, [[1, -set - 0.02], [1, -set, -0.0003], [1, -set + 0.0014, -0.0014], [1, -set + 0.0014, -0.0032], [1, -set - 0.0003, -0.0068]], { flat: true }), uv = rim.attributes.uv;
  for (let i = 0; i < uv.count; i++) { const s = uv.getX(i); uv.setXY(i, rect[0] + (rect[2] - rect[0]) * ((rear ? L - s : s) - a) / (b - a), rect[1] + (rect[3] - rect[1]) * (uv.getY(i) - y0) / (y1 - y0)); }
  out[bucket].add(rim, true);
  const cs = (a + b) / 2, cy = (y0 + y1) / 2, e = 0.0018;
  ribbed(k, bucket, c.map(([s, y]) => [s + (s < cs ? e : -e), y + (y < cy ? e : -e)]), { off: -set - 0.002, rear, rect, edge: 0, ...ribs });
}

/** Clear pane over an opening or a row of lamp cells, `set` behind the skin: a thin mirror film. */
export function clear(k, cut, set) {
  k.out.lens.add(k.body.loft(cut, [[1, -set], [0.75, -set], [0.5, -set], [0.25, -set], [0.02, -set]], { smooth: true }), true);
}

/**
 * Square headlamp in its own black frame, all of it behind the edge of the skin: frame, bright rim, square-cut reflector with a
 * projector in the middle, fluted glass. `c` as in ribbed(), `set` metres behind the skin, `r` radius of the projector.
 */
export function squareLamp(k, c, { set = 0.011, depth = 0.07, round = 0.008, ribs = 30, r = 0.034 } = {}) {
  const { body, out } = k, cut = { pts: c, round }, at = new THREE.Vector3(), n = new THREE.Vector3();
  const s0 = (c[0][0] + c[1][0] + c[2][0] + c[3][0]) / 4, y0 = (c[0][1] + c[1][1] + c[2][1] + c[3][1]) / 4;
  bezel(k, cut, set, { wide: 0.009 });
  out.chrome.add(body.loft(cut, [[1, -set - 0.004, -0.0015], [1, -set - 0.005, -0.0045], [1, -set - 0.012, -0.0052]]), true);
  const rows = [[1, -0.012, -0.005], [0.93, -depth * 0.35], [0.82, -depth * 0.62], [0.66, -depth * 0.84], [0.45, -depth * 0.96], [0.04, -depth]], g = body.loft(cut, rows.map(([a, off, m]) => [a, off - set, m ?? 0])), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) { const a = uv.getX(i) * Math.PI * 2, q = rows[Math.round(uv.getY(i) * (rows.length - 1))][0]; if (q > 0.9) uv.setXY(i, q === 1 ? 0.12 : 0.5, STRIP); else uv.setXY(i, CELL.left + Math.cos(a) * q * HALF[0], MID + Math.sin(a) * q * HALF[1]); }
  out.head.add(g, true);
  body.wall(s0, y0, -set - depth * 0.36, at); body.wallNormal(s0, y0, n);
  const yaw = Math.atan2(n.x, n.z), put = (q) => place(q, at, yaw);
  out.chrome.add(put(turned([[r, -depth * 0.5], [r, 0.004], [r * 0.95, 0.006], [r * 0.88, 0.002], [r * 0.8, -0.012]], 'left', r)), true);
  out.trim.add(put(turned([[r * 0.82, -0.012], [r * 0.78, -0.004], [r * 0.7, -0.003]], 'left', r)), true);
  out.head.add(put(turned(dome(r * 0.72, -0.005, r * 0.36), 'right', r * 0.72)), true);
  ribbed(k, 'lens', c.map(([s, y]) => [s + (s < s0 ? 0.002 : -0.002), y + (y < y0 ? 0.002 : -0.002)]), { off: -set - 0.003, ribs, amp: 0.0014, edge: 0 });
}

/**
 * Round lamp deep in a black bowl of its own: the bowl with a rolled edge, a bright ring at its floor and a lens in the middle, all under a
 * clear dome. The middle is a projector, or with `reflector` a dished mirror with its bulb. `set`: metres from the skin to the edge of the bowl.
 * `turn`: the light ring is also the turn signal (bucket `turn`, js/car/model.js).
 */
export function bowlLamp(k, s, y, r, { set = 0.03, reflector = false, turn = false } = {}) {
  const { body, out } = k, at = new THREE.Vector3(), n = new THREE.Vector3();
  body.wall(s, y, -set, at); body.wallNormal(s, y, n);
  const yaw = Math.atan2(n.x, n.z) * 0.6, put = (g) => place(g, at, yaw), add = (bucket, pts, cell, full, seg = 44) => out[bucket].add(put(turned(pts, cell, full, seg)), true);
  add('trim', [[r * 1.17, -0.06], [r * 1.17, 0.003], [r * 1.145, 0.0085], [r * 1.09, 0.0105], [r * 1.05, 0.0085], [r * 1.02, 0.003]], 'left', r);
  add('gloss', [[r * 1.02, 0.003], [r * 0.99, -0.008], [r * 0.955, -0.02]], 'left', r);
  add('chrome', [[r * 0.965, -0.02], [r * 0.955, -0.0165], [r * 0.935, -0.016]], 'left', r);
  // The light ring: the picture is bright in the middle of the lens cell, dark at its edge.
  for (const bucket of turn ? ['head', 'turn'] : ['head']) add(bucket, [[r * 0.94, -0.018], [r * 0.925, -0.0135], [r * 0.875, -0.012], [r * 0.825, -0.0135], [r * 0.81, -0.019]], 'right', r * 3);
  if (reflector) {
    add('head', bowl(r * 0.81, r * 0.15, r * 0.6).map(([a, z]) => [a, z - 0.019]), 'left', r * 0.81);
    add('chrome', [[r * 0.24, -0.03], [r * 0.2, -0.0265], [0.001, -0.024]], 'left', r, 20);
    add('head', dome(r * 0.17, -r * 0.6 - 0.019, r * 0.4, 5), 'right', r * 0.5, 16);
  } else {
    add('gloss', [[r * 0.81, -0.019], [r * 0.76, -0.027], [r * 0.64, -0.034], [r * 0.58, -0.035]], 'left', r);
    add('chrome', [[r * 0.6, -0.036], [r * 0.59, -0.022], [r * 0.565, -0.0195], [r * 0.535, -0.022], [r * 0.52, -0.03]], 'left', r);
    add('head', dome(r * 0.525, -0.026, r * 0.26), 'right', r * 0.525);
  }
  add('lens', dome(r * 1.03, 0.0035, r * 0.16, 6), 'left', r);
}

/**
 * Closed light bar: an even glowing tube around the four corners `c` ([s, y], as for Body.patch, s from the middle of the tail) with a smoked pane
 * in its middle. Upper half of the tail picture across the tube, lower half on the pane. `wide`: width of the tube, `high`: how far it stands
 * out of the floor that lies `set` behind the skin. `turn`: the pane is also the turn signal.
 */
export function lightLoop(k, c, { round = 0.024, wide = 0.014, high = 0.011, set = 0.026, turn = false } = {}) {
  const { body, out } = k, L = body.outline.length, line = [], at = new THREE.Vector3(), n = new THREE.Vector3(), up = new THREE.Vector3(), side = new THREE.Vector3(), near = new THREE.Vector3();
  // The line as [s, y, inward s, inward y]: rounded corners with straight pieces between them.
  for (let q = 0; q < 4; q++) {
    const p = c[q], way = (o) => { const l = Math.hypot(o[0] - p[0], o[1] - p[1]); return [(o[0] - p[0]) / l, (o[1] - p[1]) / l]; }, a = way(c[(q + 3) % 4]), b = way(c[(q + 1) % 4]);
    const from = line[line.length - 1], start = [p[0] + a[0] * round, p[1] + a[1] * round];
    if (from) for (let e = 1; e < 4; e++) line.push([from[0] + (start[0] - from[0]) * e / 4, from[1] + (start[1] - from[1]) * e / 4, from[2], from[3]]);
    for (let e = 0; e <= 6; e++) {
      const t = e / 6, u = 1 - t, l = Math.hypot(b[0] * u + a[0] * t, b[1] * u + a[1] * t);
      line.push([start[0] * u * u + 2 * u * t * p[0] + (p[0] + b[0] * round) * t * t, start[1] * u * u + 2 * u * t * p[1] + (p[1] + b[1] * round) * t * t, (b[0] * u + a[0] * t) / l, (b[1] * u + a[1] * t) / l]);
    }
  }
  for (let e = 1; e < 4; e++) { const a = line[line.length - e], b = line[0]; line.push([a[0] + (b[0] - a[0]) * e / 4, a[1] + (b[1] - a[1]) * e / 4, a[2], a[3]]); }
  const N = line.length, SEC = 7;
  const tube = proGrid(N + 1, SEC, (u, v) => {
    const [s, y, ds, dy] = line[Math.round(u * N) % N], a = v * Math.PI, d = wide / 2 * (1 - Math.cos(a)), S = L - s - ds * d, Y = y + dy * d;
    body.wall(S, Y, high * Math.sin(a) ** 0.7 - set, at); body.wallNormal(S, Y, n);
    // Across the tube, towards the middle of the loop.
    body.wall(S - ds * 0.002, Y + dy * 0.002, 0, side).sub(body.wall(S, Y, 0, near)).normalize();
    up.copy(n).multiplyScalar(Math.sin(a) + 0.05).addScaledVector(side, -Math.cos(a)).normalize();
    return [...at.toArray(), ...up.toArray()];
  }), uv = tube.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i), 0.52 + 0.46 * uv.getY(i));
  out.tail.add(tube, true);
  const inner = c.map(([s, y], i) => [s + (i % 3 ? -wide : wide) * 0.8, y + (i < 2 ? wide : -wide) * 0.8]);
  for (const bucket of turn ? ['tail', 'turn'] : ['tail']) ribbed(k, bucket, inner, { off: -set + 0.002, ribs: 5, lying: true, rear: true, edge: 0, rect: [0, 0.02, 0.9, 0.46] });
}

/**
 * Open light bar: an even glowing tube along the points `pts` ([s, y], s from the middle of the nose, or of the tail with `rear`), its corners
 * rounded by `round` metres, both ends running out into the floor. `wide` and `high`: section of the tube, `set`: how far its floor lies behind the skin.
 * `across(v)`: place in the picture of the bucket for v from one edge of the tube (0) to the other (1).
 */
export function lightLine(k, bucket, pts, { round = 0.012, wide = 0.012, high = 0.008, set = 0.02, rear = false, across = (v) => [0.5, 0.52 + 0.46 * v] } = {}) {
  const { body, out } = k, L = body.outline.length, line = [], at = new THREE.Vector3(), SEC = 7, last = pts.length - 1;
  const toward = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), t = Math.min(0.48, round / l); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
  const straight = (q) => { const p = line[line.length - 1], n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.02)); for (let e = 1; e <= n; e++) line.push([p[0] + (q[0] - p[0]) * e / n, p[1] + (q[1] - p[1]) * e / n]); };
  pts.forEach((p, i) => {
    if (i === 0) { line.push(p); return; }
    if (i === last) { straight(p); return; }
    const a = toward(p, pts[i - 1]), b = toward(p, pts[i + 1]);
    straight(a);
    for (let e = 1; e <= 5; e++) { const t = e / 5, u = 1 - t; line.push([a[0] * u * u + 2 * u * t * p[0] + b[0] * t * t, a[1] * u * u + 2 * u * t * p[1] + b[1] * t * t]); }
  });
  const N = line.length - 1, side = line.map((p, i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(N, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; });
  const g = proGrid(N + 1, SEC, (u, v) => {
    const i = Math.round(u * N), [s, y] = line[i], a = v * Math.PI, d = -Math.cos(a) * wide / 2, end = i === 0 || i === N ? 0 : 1, S = s + side[i][0] * d, Y = y + side[i][1] * d;
    body.wall(rear ? L - S : S, Y, high * end * Math.sin(a) ** 0.7 - set, at);
    body.wallNormal(rear ? L - S : S, Y, NORMAL);
    return [...at.toArray(), ...NORMAL.toArray()];
  });
  g.computeVertexNormals();
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, ...across(uv.getY(i)));
  out[bucket].add(g, true);
}
const NORMAL = new THREE.Vector3();

/**
 * Slim modern headlamp: a black housing with two projectors behind square bright masks, under each a bracket of light (`lines`, paths for lightLine()),
 * a clear cover flush with the skin. `eyes`: [s, y, radius] of the projectors.
 */
export function bracketLamp(k, cut, { depth = 0.07, eyes, lines, set = 0.022 }) {
  const { body, out } = k, at = new THREE.Vector3(), n = new THREE.Vector3();
  shell(k, cut, depth);
  // A black shelf that carries the brackets: everything between them lies deeper.
  for (const [s, y, r] of eyes) {
    body.wall(s, y, -depth * 0.62, at); body.wallNormal(s, y, n);
    const yaw = Math.atan2(n.x, n.z) * 0.7, put = (g) => place(g, at, yaw);
    out.gloss.add(put(turned([[r * 1.32, -0.02], [r * 1.3, 0.004], [r * 1.18, 0.007], [r * 1.05, 0.002]], 'left', r, 36)), true);
    out.chrome.add(put(turned([[r * 1.05, 0.002], [r * 1.02, 0.0045], [r * 0.98, 0.002], [r * 0.95, -0.006]], 'left', r, 36)), true);
    out.head.add(put(turned(dome(r * 0.95, -0.004, r * 0.34), 'right', r * 0.95, 28)), true);
  }
  // The middle of the lens in the lamp picture is its brightest place.
  // The brackets are the turn signals as well.
  for (const path of lines) for (const bucket of ['head', 'turn']) lightLine(k, bucket, path, { wide: 0.0125, high: 0.009, set, round: 0.014, across: () => [CELL.right, MID] });
  clear(k, cut, -0.0008);
}

/**
 * Small lamp or reflector of one colour in a black bed that follows the skin: corners as [s0, s1, y0, y1]. `spot`: place of its colour in the
 * picture of the bucket, `off`: metres in front of the skin.
 */
export function reflector(k, bucket, [s0, s1, y0, y1], { rear = false, spot = [0.97, 0.25], off = 0 } = {}) {
  const { body, out } = k, L = body.outline.length, a = rear ? L - s1 : s0, b = rear ? L - s0 : s1, r = Math.min(0.004, (y1 - y0) / 4);
  const raised = (e, foot, edge, top) => [[foot, y0 - e], [off + edge, y0 - e], [off + top, y0 - e + r], [off + top, y1 + e - r], [off + edge, y1 + e], [foot, y1 + e]];
  out.trim.add(body.sweep(a - 0.0045, b + 0.0045, raised(0.0045, off - 0.004, 0.002, 0.0035), { div: 0.03 }), true);
  const lens = body.sweep(a, b, raised(0, off, 0.0045, 0.0065), { div: 0.03 }), uv = lens.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, ...spot);
  out[bucket].add(lens, true);
}
