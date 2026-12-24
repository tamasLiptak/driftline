// Takes triangles out of a closed mesh where they are missed least (quadric error, Garland and Heckbert).

/**
 * @param {Float32Array} position  @param {Uint32Array} index
 * @param {{ target: number, longest?: (x, y, z) => number, care?: (x, y, z) => number }} o target: triangles left;
 *   longest: longest edge allowed at a place, m; care: how much an error counts there
 * @returns {{ position: Float32Array, index: Uint32Array }}
 */
export function simplify(position, index, { target, longest = () => 1, care = () => 1 }) {
  const n = position.length / 3, p = Float64Array.from(position), Q = new Float64Array(n * 10), tri = Uint32Array.from(index), alive = new Uint8Array(index.length / 3).fill(1);
  const faces = Array.from({ length: n }, () => []), version = new Uint32Array(n), gone = new Uint8Array(n);
  let left = alive.length;
  const normal = (a, b, c, out) => {
    const ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2], vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2];
    out[0] = uy * vz - uz * vy; out[1] = uz * vx - ux * vz; out[2] = ux * vy - uy * vx;
    return Math.hypot(out[0], out[1], out[2]);
  };
  const N = [0, 0, 0], N2 = [0, 0, 0];
  for (let t = 0; t < alive.length; t++) {
    const [a, b, c] = [tri[t * 3], tri[t * 3 + 1], tri[t * 3 + 2]], l = normal(a, b, c, N);
    for (const v of [a, b, c]) faces[v].push(t);
    if (l < 1e-14) continue;
    const x = N[0] / l, y = N[1] / l, z = N[2] / l, d = -(x * p[a * 3] + y * p[a * 3 + 1] + z * p[a * 3 + 2]), w = l * care(p[a * 3], p[a * 3 + 1], p[a * 3 + 2]);
    const q = [x * x, x * y, x * z, x * d, y * y, y * z, y * d, z * z, z * d, d * d];
    for (const v of [a, b, c]) for (let i = 0; i < 10; i++) Q[v * 10 + i] += q[i] * w;
  }
  const error = (a, b, x, y, z) => {
    const q = (i) => Q[a * 10 + i] + Q[b * 10 + i];
    return q(0) * x * x + 2 * q(1) * x * y + 2 * q(2) * x * z + 2 * q(3) * x + q(4) * y * y + 2 * q(5) * y * z + 2 * q(6) * y + q(7) * z * z + 2 * q(8) * z + q(9);
  };
  // Heap of edges, cheapest first; an entry is stale when one of its ends has moved since.
  const heap = [], up = (i) => { const e = heap[i]; while (i) { const j = (i - 1) >> 1; if (heap[j].cost <= e.cost) break; heap[i] = heap[j]; i = j; } heap[i] = e; };
  const pop = () => {
    const top = heap[0], e = heap.pop();
    if (heap.length) {
      let i = 0;
      for (;;) { let j = i * 2 + 1; if (j >= heap.length) break; if (j + 1 < heap.length && heap[j + 1].cost < heap[j].cost) j++; if (heap[j].cost >= e.cost) break; heap[i] = heap[j]; i = j; }
      heap[i] = e;
    }
    return top;
  };
  const push = (a, b) => {
    const A = a * 3, B = b * 3, L = Math.hypot(p[A] - p[B], p[A + 1] - p[B + 1], p[A + 2] - p[B + 2]);
    let x = (p[A] + p[B]) / 2, y = (p[A + 1] + p[B + 1]) / 2, z = (p[A + 2] + p[B + 2]) / 2;
    const most = longest(x, y, z);
    // The best place: solve the 3 x 3 system, stay near the edge.
    const q = (i) => Q[a * 10 + i] + Q[b * 10 + i], [m0, m1, m2, m4, m5, m7] = [q(0), q(1), q(2), q(4), q(5), q(7)], r = [-q(3), -q(6), -q(8)];
    const det = m0 * (m4 * m7 - m5 * m5) - m1 * (m1 * m7 - m5 * m2) + m2 * (m1 * m5 - m4 * m2), size = m0 + m4 + m7;
    if (Math.abs(det) > 1e-4 * size ** 3) {
      const X = (r[0] * (m4 * m7 - m5 * m5) - m1 * (r[1] * m7 - m5 * r[2]) + m2 * (r[1] * m5 - m4 * r[2])) / det;
      const Y = (m0 * (r[1] * m7 - r[2] * m5) - r[0] * (m1 * m7 - m5 * m2) + m2 * (m1 * r[2] - r[1] * m2)) / det;
      const Z = (m0 * (m4 * r[2] - m5 * r[1]) - m1 * (m1 * r[2] - r[1] * m2) + r[0] * (m1 * m5 - m4 * m2)) / det;
      if (Math.hypot(X - x, Y - y, Z - z) < L) { x = X; y = Y; z = Z; }
    }
    // Short edges first where the surface is flat, and never much longer than allowed.
    const cost = Math.max(0, error(a, b, x, y, z)) + 1e-13 * (L / most) ** 2 + (L > most * 0.62 ? 1 : 0) * 1e-4 * L;
    heap.push({ cost, a, b, x, y, z, va: version[a], vb: version[b] });
    up(heap.length - 1);
  };
  const around = (v) => { const s = new Set(); for (const t of faces[v]) if (alive[t]) for (let i = 0; i < 3; i++) s.add(tri[t * 3 + i]); s.delete(v); return s; };
  for (let v = 0; v < n; v++) for (const w of around(v)) if (w > v) push(v, w);
  while (left > target && heap.length) {
    const e = pop(), { a, b } = e;
    if (gone[a] || gone[b] || version[a] !== e.va || version[b] !== e.vb) continue;
    const na = around(a), nb = around(b);
    let shared = 0;
    for (const v of na) if (nb.has(v)) shared++;
    if (shared !== 2) continue; // would pinch the surface
    // No triangle may turn over or become a sliver.
    const old = [p[a * 3], p[a * 3 + 1], p[a * 3 + 2], p[b * 3], p[b * 3 + 1], p[b * 3 + 2]], rest = [];
    for (const v of [a, b]) for (const t of faces[v]) if (alive[t]) { const c = [tri[t * 3], tri[t * 3 + 1], tri[t * 3 + 2]]; if (!(c.includes(a) && c.includes(b))) { const l = normal(...c, N); rest.push([c, N[0] / l, N[1] / l, N[2] / l]); } }
    for (const v of [a, b]) { p[v * 3] = e.x; p[v * 3 + 1] = e.y; p[v * 3 + 2] = e.z; }
    let ok = true;
    const speck = Math.hypot(old[0] - old[3], old[1] - old[4], old[2] - old[5]) < 3e-4; // these have to go in any case
    if (!speck) for (const [c, x, y, z] of rest) {
      const l = normal(...c, N2);
      if ((N2[0] * x + N2[1] * y + N2[2] * z) < 0.55 * l || l < 1e-9) { ok = false; break; }
      let longestEdge = 0;
      for (let i = 0; i < 3; i++) { const u = c[i] * 3, w = c[(i + 1) % 3] * 3; longestEdge = Math.max(longestEdge, Math.hypot(p[u] - p[w], p[u + 1] - p[w + 1], p[u + 2] - p[w + 2])); }
      if (l < 0.13 * longestEdge * longestEdge) { ok = false; break; }
    }
    if (!ok) { for (let i = 0; i < 3; i++) { p[a * 3 + i] = old[i]; p[b * 3 + i] = old[3 + i]; } continue; }
    for (const t of faces[b]) {
      if (!alive[t]) continue;
      if (tri[t * 3] === a || tri[t * 3 + 1] === a || tri[t * 3 + 2] === a) { alive[t] = 0; left--; continue; }
      for (let i = 0; i < 3; i++) if (tri[t * 3 + i] === b) tri[t * 3 + i] = a;
      faces[a].push(t);
    }
    faces[a] = faces[a].filter((t) => alive[t]);
    gone[b] = 1; version[a]++;
    for (let i = 0; i < 10; i++) Q[a * 10 + i] += Q[b * 10 + i];
    for (const v of around(a)) push(a, v);
  }
  const to = new Int32Array(n).fill(-1), out = [], idx = [];
  for (let t = 0; t < alive.length; t++) if (alive[t]) for (let i = 0; i < 3; i++) {
    const v = tri[t * 3 + i];
    if (to[v] < 0) { to[v] = out.length / 3; out.push(p[v * 3], p[v * 3 + 1], p[v * 3 + 2]); }
    idx.push(to[v]);
  }
  return { position: Float32Array.from(out), index: Uint32Array.from(idx) };
}

/** Vertices next to each vertex. */
export function neighbours(count, index) {
  const s = Array.from({ length: count }, () => new Set());
  for (let i = 0; i < index.length; i += 3) for (let k = 0; k < 3; k++) { s[index[i + k]].add(index[i + (k + 1) % 3]); s[index[i + (k + 1) % 3]].add(index[i + k]); }
  return s.map((x) => [...x]);
}
