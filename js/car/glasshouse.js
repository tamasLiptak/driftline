// Glasshouse with windows of any outline: windscreen, one opening per side that holds door glass, black post and quarter window,
// rear screen, pillars and roof of the left half. It answers like buildCabin() of shell.js, so the cockpit, the rain drops and the
// seats work with both. Used by designs whose `cabin` has `openings`.
//
//   cabin: { base, top, round, fillet, bulge, roof, roofCrown,   the surface, as for buildCabin()
//     openings: { screen, rear: { gap, lo, hi, round },   gap: m between glass and corner of the pillar; lo, hi: share of the height
//                 side: [[z, y, round], ...] },           outline of the side windows seen from the side, from the front lower corner back
//     post: { z: [low, high], w }, ditch: |x| of the drip mouldings on the roof }
import * as THREE from 'three';
import { Bucket, profile } from './shell.js';

const COUNT = [90, 150, 80], N = COUNT[0] + COUNT[1] + COUNT[2], A = COUNT[0], C = A + COUNT[1];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Plan line through windscreen, side and rear screen, one point per column; corners rounded by averaging over `soft` metres. */
function plan(k, soft) {
  const X = new Float64Array(N + 1), Z = new Float64Array(N + 1), x = new Float64Array(N + 1), z = new Float64Array(N + 1);
  for (let i = 0; i <= N; i++) {
    if (i < A) { const t = i / A; X[i] = k.a[0] * t; Z[i] = k.front + (k.a[1] - k.front) * t * t; }
    else if (i < C) { const t = (i - A) / COUNT[1]; X[i] = k.a[0] + (k.c[0] - k.a[0]) * t + k.bow * 4 * t * (1 - t); Z[i] = k.a[1] + (k.c[1] - k.a[1]) * t; }
    else { const t = 1 - (i - C) / COUNT[2]; X[i] = k.c[0] * t; Z[i] = k.rear + (k.c[1] - k.rear) * t * t; }
  }
  for (let i = 0; i <= N; i++) {
    let sx = 0, sz = 0, w = 0;
    for (let j = i - 30; j <= i + 30; j++) {
      const m = j < 0 ? -j : j > N ? 2 * N - j : j, qx = m === j ? X[m] : -X[m], qz = Z[m], g = 1 - Math.hypot(qx - X[i], qz - Z[i]) / soft;
      if (g > 0) { sx += qx * g; sz += qz * g; w += g; }
    }
    x[i] = sx / w; z[i] = sz / w;
  }
  return { x, z };
}

/** Closed or open line with rounded corners [u, v, round] and points at most `step` apart; an open one keeps its ends. */
function rounded(pts, open, step = 0.03) {
  const out = [], n = pts.length, toward = (a, b, d) => { const t = Math.min(0.48, d / Math.hypot(b[0] - a[0], b[1] - a[1])); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
  for (let i = 0; i < n; i++) {
    const p = pts[i], end = open && (i === 0 || i === n - 1), b = end ? p : toward(p, pts[(i + 1) % n], p[2]);
    if (end) out.push([p[0], p[1]]);
    else { const a = toward(p, pts[(i + n - 1) % n], p[2]); for (let k = 0; k <= 6; k++) { const t = k / 6, s = 1 - t; out.push([s * s * a[0] + 2 * s * t * p[0] + t * t * b[0], s * s * a[1] + 2 * s * t * p[1] + t * t * b[1]]); } }
    if (open && i === n - 1) break;
    const j = (i + 1) % n, q = open && j === n - 1 ? pts[j] : toward(pts[j], p, pts[j][2]), m = Math.ceil(Math.hypot(q[0] - b[0], q[1] - b[1]) / step);
    for (let k = 1; k < m; k++) out.push([b[0] + (q[0] - b[0]) * k / m, b[1] + (q[1] - b[1]) * k / m]);
  }
  return out;
}

/** Rubber around a window, [inward, outward] from its edge: a lip on the paint, a rounded crest, down to the glass. */
const RUBBER = [[-0.003, -0.001], [-0.0025, 0.0022], [0.0015, 0.0036], [0.0085, 0.0032], [0.0125, 0.001], [0.0135, -0.008]];
/** m the glass lies behind the skin. */
const GLASS = 0.006;

/**
 * @param {import('./shell.js').Body} body
 * @param {object} c design.cabin
 * @returns the same as buildCabin(): { paint, trim, glass, base, roofAt, point, columns, sideColumn, pillarA, windows }; also sideLine,
 *   the outline of the side windows as [column, height]
 */
export function buildGlasshouse(body, c) {
  const base = plan(c.base, c.round), top = plan(c.top, c.round * 1.2), roofY = profile(c.roof), r = c.fillet;
  const roofAt = (x, z) => roofY(z) - c.roofCrown * (x / c.top.a[0]) ** 2;
  // Foot and head of the surface at every column with the outward direction in plan, so point() only mixes.
  const y0 = new Float64Array(N + 1), y1 = new Float64Array(N + 1), nx = new Float64Array(N + 1), nz = new Float64Array(N + 1);
  for (let i = 0; i <= N; i++) {
    y0[i] = body.topAt(base.x[i], base.z[i]) - 0.012; y1[i] = roofAt(top.x[i], top.z[i]) - r;
    const X = (j) => (j < 0 ? -top.x[-j] : j > N ? -top.x[2 * N - j] : top.x[j]), Z = (j) => top.z[j < 0 ? -j : j > N ? 2 * N - j : j];
    const tx = X(i + 8) - X(i - 8), tz = Z(i + 8) - Z(i - 8), l = Math.hypot(tx, tz) || 1;
    nx[i] = -tz / l; nz[i] = tx / l;
  }
  // `roll`: the walls run on along their slope into the roof instead of standing up into a round of 90 degrees. They end `fillet` before
  // the line where they would meet the roof; edge() is the arc from there onto it.
  let edge = null;
  if (c.roll) {
    const ex = Float64Array.from(top.x), ez = Float64Array.from(top.z);
    for (let i = 0; i <= N; i++) {
      const y = roofAt(ex[i], ez[i]), dx = ex[i] - base.x[i], dy = y - y0[i], dz = ez[i] - base.z[i], k = r / Math.hypot(dx, dy, dz);
      top.x[i] = ex[i] - dx * k; top.z[i] = ez[i] - dz * k; y1[i] = y - dy * k;
    }
    edge = (i, g, out) => {
      const k = i > N ? 2 * N - i : Math.abs(i), a = Math.min(N - 1, Math.floor(k)), f = k - a, mix = (v) => v[a] + (v[a + 1] - v[a]) * f, x = mix(ex), z = mix(ez);
      const qx = x - mix(nx) * r, qz = z - mix(nz) * r, s = (1 - g) ** 2, m = 2 * g * (1 - g), e = g * g;
      return out.set((s * mix(top.x) + m * x + e * qx) * (k === i ? 1 : -1), s * mix(y1) + m * roofAt(x, z) + e * roofAt(qx, qz), s * mix(top.z) + m * z + e * qz);
    };
  }
  const point = (i, t, out) => {
    const flip = i < 0 || i > N ? -1 : 1, k = i < 0 ? -i : i > N ? 2 * N - i : i, a = Math.min(N - 1, Math.floor(k)), f = k - a, mix = (v) => v[a] + (v[a + 1] - v[a]) * f;
    const bx = mix(base.x), bz = mix(base.z), by = mix(y0), swell = c.bulge * 4 * t * (1 - t);
    return out.set((bx + (mix(top.x) - bx) * t + mix(nx) * swell) * flip, by + (mix(y1) - by) * t + swell * 0.35, bz + (mix(top.z) - bz) * t + mix(nz) * swell);
  };
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), p = new THREE.Vector3(), n = new THREE.Vector3();
  const normal = (i, t, out) => {
    point(i + 1.5, t, v1).sub(point(i - 1.5, t, v2)); point(i, t + 0.012, v3).sub(point(i, t - 0.012, v2));
    out.crossVectors(v1, v3);
    if (i === 0 || i === N) out.x = 0;
    return out.normalize();
  };

  const out = { paint: new Bucket(), trim: new Bucket(), glass: new Bucket() };
  const put = (b, q, m) => b.vert(q.x, q.y, q.z, m.x, m.y, m.z, ...body.uvTop(q.x, q.z));

  // ---- outlines of the openings as [column, share of the height]
  const { screen, rear, side } = c.openings, high = (i) => point(i, 0, v1).distanceTo(point(i, 1, v2));
  /** Half a screen, from the centre line round the outer corner back to it; `i0` the centre column, `dir` the way to the pillar. */
  const pane = ({ gap, lo, hi, round }, i0, dir, count) => {
    const h = high(i0), long = (t) => point(i0 + dir * count, t, v1).distanceTo(point(i0 + dir * count * 0.5, t, v2)) + v2.distanceTo(point(i0, t, v1));
    const wide = long(0.5), edge = (t) => wide * (1 - gap / long(t));
    const line = rounded([[0, lo * h], [edge(lo), lo * h, round], [edge(hi), hi * h, round], [0, hi * h]], true).map(([u, v]) => [i0 + dir * u / wide * count, v / h]);
    return dir > 0 ? line : line.reverse(); // seen from outside always counter-clockwise
  };
  /** Column and height of a side surface point given by z and y. */
  const find = (z, y, i = A + COUNT[1] / 2, t = 0.5) => {
    for (let k = 0; k < 6; k++) {
      point(i, t, p); point(i + 0.5, t, v1); point(i, t + 0.01, v2);
      const a = (v1.z - p.z) * 2, b = (v2.z - p.z) * 100, e = (v1.y - p.y) * 2, d = (v2.y - p.y) * 100, det = a * d - b * e, rz = z - p.z, ry = y - p.y;
      i = clamp(i + (rz * d - ry * b) / det, A - 10, C + 10); t = clamp(t + (ry * a - rz * e) / det, 0, 1);
      if (Math.abs(rz) + Math.abs(ry) < 1e-5) break;
    }
    return [i, t];
  };
  let last;
  const holes = [
    { line: pane(screen, 0, 1, A), c: [0, 0.5], open: true, band: 0.03 },
    { line: rounded(side, false).map(([z, y]) => (last = find(z, y, ...(last ?? [])))), open: false },
    { line: pane(rear, N, -1, COUNT[2]), c: [N, 0.5], open: true, band: 0.03 },
  ];

  // ---- painted skin: a grid that leaves out the cells of the openings, sewn to their edges
  const rows = [0, 0.03, 0.08, 0.16, 0.26, 0.36, 0.46, 0.56, 0.66, 0.76, 0.86, 0.92, 0.96, 1], cols = [];
  const every = (a, b, d) => { const m = Math.round((b - a) / d); for (let k = 0; k < m; k++) cols.push(a + (b - a) * k / m); };
  every(0, A - 12, 6); every(A - 12, A + 12, 2); every(A + 12, C - 16, 6); every(C - 16, C + 20, 3); every(C + 20, N, 6); cols.push(N);
  for (const h of holes) {
    const i = h.line.map((q) => q[0]), lo = Math.min(...h.line.map((q) => q[1])) - 0.008, hi = Math.max(...h.line.map((q) => q[1])) + 0.008;
    h.i0 = Math.max(0, Math.min(...i) - 1); h.i1 = Math.min(N, Math.max(...i) + 1);
    if (h.open) h[h.c[0] ? 'i1' : 'i0'] = h.c[0];
    else h.c = [(h.i0 + h.i1) / 2, 0.5];
    h.j0 = Math.max(0, rows.findLastIndex((t) => t < lo)); h.j1 = rows.findIndex((t) => t > hi);
    if (h.j1 < 0) throw new Error('glasshouse: an opening reaches into the edge of the roof');
    for (const v of [h.i0, h.i1]) { const near = cols.findIndex((q) => Math.abs(q - v) < 0.9); if (near >= 0 && cols[near] !== 0 && cols[near] !== N) cols[near] = v; else if (near < 0) cols.push(v); }
  }
  cols.sort((a, b) => a - b);
  const ids = cols.map((i) => rows.map((t) => { point(i, t, p); return put(out.paint, p, normal(i, t, n)); }));
  for (const h of holes) { h.a = cols.indexOf(h.i0); h.b = cols.indexOf(h.i1); }
  for (let i = 0; i < cols.length - 1; i++) for (let j = 0; j < rows.length - 1; j++) {
    if (!holes.some((h) => i >= h.a && i < h.b && j >= h.j0 && j < h.j1)) out.paint.quad(ids[i][j], ids[i + 1][j], ids[i + 1][j + 1], ids[i][j + 1]);
  }
  for (const h of holes) {
    const { a, b, j0, j1, line, open } = h, edge = [], go = (i, j) => edge.push({ i: cols[i], t: rows[j], id: ids[i][j] });
    // Counter-clockwise from the lower front corner; the side on the centre line stays open.
    const low = () => { for (let i = a; i < b; i++) go(i, j0); }, back = () => { for (let j = j0; j < j1; j++) go(b, j); }, up = () => { for (let i = b; i > a; i--) go(i, j1); }, front = () => { for (let j = j1; j > j0; j--) go(a, j); };
    if (!open) { low(); back(); up(); front(); } else if (h.c[0] === 0) { low(); back(); up(); go(a, j1); } else { up(); front(); low(); go(b, j0); }
    // The line as points of the surface with a frame: n outward, q along the line, m into the opening.
    h.frame = line.map(([i, t]) => ({ i, t, p: point(i, t, new THREE.Vector3()), n: normal(i, t, new THREE.Vector3()) }));
    ways(h.frame, !open);
    const inner = h.frame.map((f) => ({ i: f.i, t: f.t, id: put(out.paint, f.p, f.n) }));
    sew(out.paint, edge, inner, h.c, [(h.i1 - h.i0) / (open ? 1 : 2), 0.5], open);
  }

  // ---- rubber, dark band behind the glass, glass
  for (const h of holes) {
    strip(out.paint, h.frame, [[0, 0], [0.0008, -0.004]], !h.open, put);
    strip(out.trim, h.frame, RUBBER, !h.open, put);
    if (h.band) strip(out.trim, h.frame, [[0.004, -GLASS - 0.0015], [h.band, -GLASS - 0.0015]], !h.open, put);
    const m = h.frame.length + (h.open ? 0 : 1), first = out.glass.size, rings = [1, 0.9, 0.7, 0.4, 0.01];
    for (const k of rings) for (let q = 0; q < m; q++) {
      const f = h.frame[q % h.frame.length], i = h.c[0] + (f.i - h.c[0]) * k, t = h.c[1] + (f.t - h.c[1]) * k;
      point(i, t, p); normal(i, t, n); put(out.glass, p.addScaledVector(n, -GLASS), n);
    }
    for (let k = 0; k < rings.length - 1; k++) for (let q = 0; q < m - 1; q++) { const a = first + k * m + q; out.glass.quad(a, a + 1, a + m + 1, a + m); }
  }

  // ---- black post between door glass and quarter window, with the gap of the door in it
  const S = holes[1], tLow = Math.min(...S.line.map((q) => q[1])), tHigh = Math.max(...S.line.map((q) => q[1])), post = { w: 0.075, ...c.post };
  const yAt = (z, low) => { const l = S.frame.filter((f) => (low ? f.t < 0.5 : f.t > 0.5)).sort((a, b) => Math.abs(a.p.z - z) - Math.abs(b.p.z - z)); return l[0].p.y; };
  const foot = find(post.z[0], yAt(post.z[0], true)), head = find(post.z[1], yAt(post.z[1], false));
  const line = (path) => { const f = path.map(([i, t]) => ({ i, t, p: point(i, t, new THREE.Vector3()), n: normal(i, t, new THREE.Vector3()) })); ways(f, false); return f; };
  const mid = line(Array.from({ length: 9 }, (_, k) => [foot[0] + (head[0] - foot[0]) * k / 8, foot[1] + (head[1] - foot[1]) * k / 8])), w = post.w / 2;
  // Going up, `m` points forward.
  strip(out.trim, mid, [[-w, -GLASS - 0.001], [-w, -0.0015], [-0.003, -0.0005], [-0.003, -0.006], [0.003, -0.006], [0.003, -0.0005], [w, -0.0015], [w, -GLASS - 0.001]], false, put);

  // ---- moulding along the waist from the front corner of the door to the end of the windows, drip mouldings on the roof
  const back = S.frame.reduce((a, b) => (b.i > a.i ? b : a)), waist = [];
  for (let i = S.i0 - 3; i < back.i; i += back.i - i > 8 ? 6 : 1) waist.push([i, 0]);
  waist.push([back.i, 0]);
  // Its end runs out into the skin instead of stopping as a blunt cut.
  const trimLine = line(waist), tip = trimLine[trimLine.length - 1].p;
  for (const f of trimLine) f.thin = Math.min(1, f.p.distanceTo(tip) / 0.06);
  strip(out.trim, trimLine, [[0.004, 0.0005], [0.0045, 0.0075], [0.012, 0.0095], [0.0205, 0.0085], [0.0245, 0.0045], [0.026, 0]], false, put);
  if (c.ditch) {
    const ditch = Array.from({ length: 25 }, (_, k) => {
      const z = c.top.a[1] - 0.035 + (c.top.c[1] - c.top.a[1] + 0.085) * k / 24, x = c.ditch * (1 - 0.03 * (k / 24) ** 2), e = 0.01;
      return { p: new THREE.Vector3(x, roofAt(x, z), z), n: new THREE.Vector3(roofAt(x - e, z) - roofAt(x + e, z), 2 * e, roofAt(x, z - e) - roofAt(x, z + e)).normalize() };
    });
    ways(ditch, false);
    strip(out.trim, ditch, [[-0.0065, -0.001], [-0.005, 0.003], [0.005, 0.003], [0.0065, -0.001]], false, put);
  }

  // ---- edge of the roof and the roof itself
  const ROUND = 6, CAP = 12, zFront = c.top.front - 0.22, zRear = c.top.rear + 0.22, sideways = new THREE.Vector3(), up = new THREE.Vector3(), first = out.paint.size, R = ROUND + 1 + CAP;
  const roofNormal = (x, z, o) => { const h = 0.01; return o.set(roofAt(x - h, z) - roofAt(x + h, z), 2 * h, roofAt(x, z - h) - roofAt(x, z + h)).normalize(); };
  for (const i of cols) {
    const a = Math.min(N - 1, Math.floor(i)), f = i - a, mix = (v) => v[a] + (v[a + 1] - v[a]) * f, x = mix(top.x), z = mix(top.z), mx = mix(nx), mz = mix(nz);
    normal(i, 1, sideways);
    for (let j = 0; j <= ROUND; j++) {
      const g = j / ROUND * Math.PI / 2, k = r * (1 - Math.cos(g));
      if (edge) edge(i, j / ROUND, p); else { p.set(x - mx * k, 0, z - mz * k); p.y = roofAt(p.x, p.z) - r + r * Math.sin(g); }
      put(out.paint, p, n.copy(sideways).multiplyScalar(Math.cos(g)).addScaledVector(roofNormal(p.x, p.z, up), Math.sin(g)).normalize());
    }
    const qx = p.x, qz = p.z, end = clamp(qz, zRear, zFront);
    for (let j = 1; j <= CAP; j++) { const t = j / CAP; p.set(qx * (1 - t), 0, qz + (end - qz) * t); p.y = roofAt(p.x, p.z); put(out.paint, p, roofNormal(p.x, p.z, n)); }
  }
  for (let i = 0; i < cols.length - 1; i++) for (let j = 0; j < R - 1; j++) { const a = first + i * R + j; out.paint.quad(a, a + R, a + R + 1, a + 1); }

  const half = holes[0].line, edgeAt = (l, pick) => pick(...l.filter((q) => q[1] > 0.3 && q[1] < 0.7).map((q) => q[0]));
  const front = edgeAt(S.line, Math.min), span = post.w / 2 / (point(foot[0] + 1, 0.5, v1).distanceTo(point(foot[0], 0.5, v2)) || 1), cut = (foot[0] + head[0]) / 2;
  return { paint: out.paint.build(), trim: out.trim.build(), glass: out.glass.build(), base: Array.from(base.x, (x, i) => [x, base.z[i]]), roofAt, point, edge, columns: N, sideColumn: A + COUNT[1] * 0.3,
    pillarA: [edgeAt(half, Math.max), front], windows: [[front, cut - span], [cut + span, edgeAt(S.line, Math.max)]], height: [tLow, tHigh], sideLine: S.line };
}

/** Adds to every point of a line its direction q and the way m into what it goes round (left of it, seen from outside). */
function ways(line, closed) {
  const L = line.length, flip = (v) => new THREE.Vector3(-v.x, v.y, v.z), onCentre = (f) => Math.abs(f.p.x) < 1e-6;
  line.forEach((f, k) => {
    const a = k ? line[k - 1].p : closed ? line[L - 1].p : onCentre(f) ? flip(line[1].p) : f.p, b = k < L - 1 ? line[k + 1].p : closed ? line[0].p : onCentre(f) ? flip(line[k - 1].p) : f.p;
    f.q = b.clone().sub(a).normalize(); f.m = new THREE.Vector3().crossVectors(f.n, f.q).normalize();
  });
}

/** Band along a line with the section [[m, n], ...] in the frame of each point; every side of the section has its own normals. `thin` of a point (1 when left out) shrinks it there. */
function strip(b, line, section, closed, put) {
  const p = new THREE.Vector3(), n = new THREE.Vector3(), L = line.length + (closed ? 1 : 0);
  for (let j = 0; j < section.length - 1; j++) {
    const [m0, h0] = section[j], [m1, h1] = section[j + 1], first = b.size;
    for (let k = 0; k < L; k++) {
      const f = line[k % line.length];
      n.copy(f.n).multiplyScalar(m1 - m0).addScaledVector(f.m, h0 - h1).normalize();
      const { thin = 1 } = f;
      put(b, p.copy(f.p).addScaledVector(f.m, m0 * thin).addScaledVector(f.n, h0 * thin), n); put(b, p.copy(f.p).addScaledVector(f.m, m1 * thin).addScaledVector(f.n, h1 * thin), n);
    }
    for (let k = 0; k < L - 1; k++) {
      const a = first + k * 2;
      // In a tight corner the inner side runs backwards for a few mm: its neighbours cover that place already.
      if (forward(b.p, a, a + 2, line[k].q) && forward(b.p, a + 1, a + 3, line[k].q)) b.quad(a, a + 2, a + 3, a + 1);
    }
  }
}
const forward = (p, a, b, q) => (p[b * 3] - p[a * 3]) * q.x + (p[b * 3 + 1] - p[a * 3 + 1]) * q.y + (p[b * 3 + 2] - p[a * 3 + 2]) * q.z > 0;

/** Triangles between an outer line and the one inside it, both counter-clockwise around `c`, joined by their angle. */
function sew(b, outer, inner, c, size, open) {
  const turn = (line) => { let was; return line.map((q) => { let a = Math.atan2((q.t - c[1]) / size[1], (q.i - c[0]) / size[0]); while (was !== undefined && a < was - Math.PI) a += 2 * Math.PI; while (was !== undefined && a > was + Math.PI) a -= 2 * Math.PI; was = a; return a; }); };
  let a = turn(outer), d = turn(inner), I = inner;
  if (!open) {
    // Start the inner line where the outer one starts.
    let at = 0; const off = (v) => Math.abs(Math.atan2(Math.sin(v - a[0]), Math.cos(v - a[0])));
    d.forEach((v, k) => { if (off(v) < off(d[at])) at = k; });
    I = [...inner.slice(at), ...inner.slice(0, at + 1)]; outer = [...outer, outer[0]];
    a = turn(outer); d = turn(I);
    const shift = Math.round((a[0] - d[0]) / (2 * Math.PI)) * 2 * Math.PI; d = d.map((v) => v + shift);
  } else { const shift = Math.round((a[0] - d[0]) / (2 * Math.PI)) * 2 * Math.PI; d = d.map((v) => v + shift); }
  let i = 0, j = 0;
  while (i < outer.length - 1 || j < I.length - 1) {
    if (j === I.length - 1 || (i < outer.length - 1 && a[i + 1] + a[i] < d[j + 1] + d[j])) { b.i.push(outer[i].id, outer[i + 1].id, I[j].id); i++; }
    else { b.i.push(outer[i].id, I[j + 1].id, I[j].id); j++; }
  }
}
