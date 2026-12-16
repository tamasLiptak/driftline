// Centerline geometry: straights joined by circular arcs, resampled by arc length
// and smoothed so that curvature eases in and out. Pure JS.

/**
 * Closed path through corner vertices. Each corner is rounded with its radius, the parts
 * between the arcs are straight. The path starts (and ends) at `start`, which must lie on
 * the straight between the last and the first corner.
 * @param {{x:number, z:number}} start
 * @param {Array<{x:number, z:number, r:number}>} corners in driving order
 * @param {number} [maxStep] largest point spacing on arcs
 * @returns {{ path: number[][], arcs: Array<{ from: number[], to: number[] }> }}
 *   dense points [x, z] and the [x, z] tangent points of every arc
 */
export function filletLoop(start, corners, maxStep = 0.25) {
  const n = corners.length;
  const path = [[start.x, start.z]];
  const arcs = [];
  for (let i = 0; i < n; i++) {
    const p = corners[(i + n - 1) % n], c = corners[i], q = corners[(i + 1) % n];
    const inLen = Math.hypot(c.x - p.x, c.z - p.z), outLen = Math.hypot(q.x - c.x, q.z - c.z);
    const ax = (c.x - p.x) / inLen, az = (c.z - p.z) / inLen;
    const bx = (q.x - c.x) / outLen, bz = (q.z - c.z) / outLen;
    const angle = Math.atan2(ax * bz - az * bx, ax * bx + az * bz); // signed turn
    const tangent = c.r * Math.tan(Math.abs(angle) / 2);
    const from = [c.x - ax * tangent, c.z - az * tangent];
    // Arc center: perpendicular to the entry direction, on the inner side.
    const s = Math.sign(angle);
    const ox = from[0] - az * s * c.r, oz = from[1] + ax * s * c.r;
    const steps = Math.max(4, Math.ceil((c.r * Math.abs(angle)) / maxStep));
    const rx = from[0] - ox, rz = from[1] - oz;
    for (let k = 0; k <= steps; k++) {
      const a = (angle * k) / steps, cos = Math.cos(a), sin = Math.sin(a);
      path.push([ox + rx * cos - rz * sin, oz + rx * sin + rz * cos]);
    }
    arcs.push({ from, to: path[path.length - 1].slice() });
  }
  return { path, arcs };
}

/**
 * Resample a closed polyline at (almost exactly) `step` spacing. The spacing is
 * length / round(length / step), so the loop closes exactly.
 * @param {ArrayLike<number>} px
 * @param {ArrayLike<number>} pz
 * @param {number} [step]
 * @returns {{ x: Float64Array, z: Float64Array, n: number, step: number, length: number }}
 */
export function resampleLoop(px, pz, step = 1) {
  const m = px.length;
  const cum = new Float64Array(m + 1);
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    cum[i + 1] = cum[i] + Math.hypot(px[j] - px[i], pz[j] - pz[i]);
  }
  const length = cum[m];
  const n = Math.round(length / step);
  const x = new Float64Array(n), z = new Float64Array(n);
  for (let i = 0, j = 0; i < n; i++) {
    const d = (i * length) / n;
    while (j < m - 1 && cum[j + 1] <= d) j++;
    const k = (j + 1) % m, seg = cum[j + 1] - cum[j];
    const t = seg > 1e-9 ? (d - cum[j]) / seg : 0;
    x[i] = px[j] + (px[k] - px[j]) * t;
    z[i] = pz[j] + (pz[k] - pz[j]) * t;
  }
  return { x, z, n, step: length / n, length };
}

/**
 * Moving average over a closed array (window 2 * radius + 1), applied `passes` times.
 * @returns {Float64Array} a smoothed copy
 */
export function smoothLoop(arr, radius, passes = 1) {
  const n = arr.length;
  let src = Float64Array.from(arr);
  for (let p = 0; p < passes; p++) {
    const dst = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let k = i - radius; k <= i + radius; k++) sum += src[((k % n) + n) % n];
      dst[i] = sum / (2 * radius + 1);
    }
    src = dst;
  }
  return src;
}

/**
 * Unit tangents and signed curvature (+ = turns left) of a closed, evenly spaced line.
 * @returns {{ tx: Float64Array, tz: Float64Array, k: Float64Array }}
 */
export function differentiateLoop(x, z, step) {
  const n = x.length;
  const tx = new Float64Array(n), tz = new Float64Array(n), k = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = (i + n - 1) % n, b = (i + 1) % n;
    const dx = x[b] - x[a], dz = z[b] - z[a], l = Math.hypot(dx, dz);
    tx[i] = dx / l;
    tz[i] = dz / l;
  }
  for (let i = 0; i < n; i++) {
    const a = (i + n - 1) % n, b = (i + 1) % n;
    // The left normal is (tz, -tx): a left turn bends the tangent toward it.
    k[i] = Math.atan2(tx[b] * tz[a] - tz[b] * tx[a], tx[a] * tx[b] + tz[a] * tz[b]) / (2 * step);
  }
  return { tx, tz, k };
}

// ---- open lines (a pass: start and finish in different places)

/**
 * Open path from `start` through the rounded corners to `finish`.
 * @param {{x:number, z:number}} start
 * @param {Array<{x:number, z:number, r:number}>} corners in driving order
 * @param {{x:number, z:number}} finish
 * @param {number} [maxStep] largest point spacing on arcs
 * @returns {{ path: number[][], arcs: Array<{ from: number[], to: number[] }> }}
 */
export function filletOpen(start, corners, finish, maxStep = 0.25) {
  const n = corners.length;
  const path = [[start.x, start.z]];
  const arcs = [];
  for (let i = 0; i < n; i++) {
    const p = i ? corners[i - 1] : start, c = corners[i], q = i < n - 1 ? corners[i + 1] : finish;
    arcs.push(filletArc(p, c, q, maxStep, path));
  }
  path.push([finish.x, finish.z]);
  return { path, arcs };
}

/** Round vertex `c` between `p` and `q` with radius c.r; pushes the arc points onto `path`. */
function filletArc(p, c, q, maxStep, path) {
  const inLen = Math.hypot(c.x - p.x, c.z - p.z), outLen = Math.hypot(q.x - c.x, q.z - c.z);
  const ax = (c.x - p.x) / inLen, az = (c.z - p.z) / inLen;
  const bx = (q.x - c.x) / outLen, bz = (q.z - c.z) / outLen;
  const angle = Math.atan2(ax * bz - az * bx, ax * bx + az * bz);
  const tangent = c.r * Math.tan(Math.abs(angle) / 2);
  const from = [c.x - ax * tangent, c.z - az * tangent];
  const s = Math.sign(angle);
  const ox = from[0] - az * s * c.r, oz = from[1] + ax * s * c.r;
  const steps = Math.max(4, Math.ceil((c.r * Math.abs(angle)) / maxStep));
  const rx = from[0] - ox, rz = from[1] - oz;
  for (let k = 0; k <= steps; k++) {
    const a = (angle * k) / steps, cos = Math.cos(a), sin = Math.sin(a);
    path.push([ox + rx * cos - rz * sin, oz + rx * sin + rz * cos]);
  }
  return { from, to: path[path.length - 1].slice() };
}

/**
 * Resample an open polyline at (almost exactly) `step` spacing; first and last point are kept.
 * @returns {{ x: Float64Array, z: Float64Array, n: number, step: number, length: number }} n samples
 */
export function resampleOpen(px, pz, step = 1) {
  const m = px.length;
  const cum = new Float64Array(m);
  for (let i = 1; i < m; i++) cum[i] = cum[i - 1] + Math.hypot(px[i] - px[i - 1], pz[i] - pz[i - 1]);
  const length = cum[m - 1];
  const segs = Math.round(length / step), n = segs + 1;
  const x = new Float64Array(n), z = new Float64Array(n);
  for (let i = 0, j = 0; i < n; i++) {
    const d = (i * length) / segs;
    while (j < m - 2 && cum[j + 1] <= d) j++;
    const seg = cum[j + 1] - cum[j];
    const t = seg > 1e-9 ? Math.min(1, (d - cum[j]) / seg) : 0;
    x[i] = px[j] + (px[j + 1] - px[j]) * t;
    z[i] = pz[j] + (pz[j + 1] - pz[j]) * t;
  }
  return { x, z, n, step: length / segs, length };
}

/**
 * Moving average over an open array. `reflect` mirrors the values through the end points
 * (keeps straight lines and steady grades exact), otherwise the end values repeat.
 * @returns {Float64Array} a smoothed copy
 */
export function smoothOpen(arr, radius, passes = 1, reflect = false) {
  const n = arr.length;
  let src = Float64Array.from(arr);
  for (let p = 0; p < passes; p++) {
    const dst = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let k = i - radius; k <= i + radius; k++) {
        if (k < 0) sum += reflect ? 2 * src[0] - src[Math.min(n - 1, -k)] : src[0];
        else if (k >= n) sum += reflect ? 2 * src[n - 1] - src[Math.max(0, 2 * (n - 1) - k)] : src[n - 1];
        else sum += src[k];
      }
      dst[i] = sum / (2 * radius + 1);
    }
    src = dst;
  }
  return src;
}

/**
 * Unit tangents and signed curvature of an open, evenly spaced line. One-sided at the ends.
 * @returns {{ tx: Float64Array, tz: Float64Array, k: Float64Array }}
 */
export function differentiateOpen(x, z, step) {
  const n = x.length;
  const tx = new Float64Array(n), tz = new Float64Array(n), k = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    const dx = x[b] - x[a], dz = z[b] - z[a], l = Math.hypot(dx, dz);
    tx[i] = dx / l;
    tz[i] = dz / l;
  }
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    k[i] = Math.atan2(tx[b] * tz[a] - tz[b] * tx[a], tx[a] * tx[b] + tz[a] * tz[b]) / ((b - a) * step);
  }
  return { tx, tz, k };
}
