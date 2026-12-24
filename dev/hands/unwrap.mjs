// Lays pieces of a surface flat with as little stretch as possible (as rigid as possible, Liu et al. 2008) and packs them into
// one square picture, all to the same scale.

/** Solves the symmetric system A x = b (rows: [[column, value], ...] without the diagonal) by conjugate gradients, from x. */
function solve(rows, diagonal, b, x, rounds = 200) {
  const n = b.length, r = new Float64Array(n), d = new Float64Array(n), q = new Float64Array(n), s = new Float64Array(n);
  const times = (v, out) => { for (let i = 0; i < n; i++) { let t = diagonal[i] * v[i]; for (const [j, w] of rows[i]) t += w * v[j]; out[i] = t; } };
  times(x, q);
  let rho = 0;
  for (let i = 0; i < n; i++) { r[i] = b[i] - q[i]; d[i] = r[i] / diagonal[i]; rho += r[i] * d[i]; }
  const end = rho * 1e-10;
  for (let k = 0; k < rounds && rho > end && rho > 1e-24; k++) {
    times(d, q);
    let dq = 0;
    for (let i = 0; i < n; i++) dq += d[i] * q[i];
    const a = rho / dq;
    let next = 0;
    for (let i = 0; i < n; i++) { x[i] += a * d[i]; r[i] -= a * q[i]; s[i] = r[i] / diagonal[i]; next += r[i] * s[i]; }
    for (let i = 0; i < n; i++) d[i] = s[i] + d[i] * next / rho;
    rho = next;
  }
}

/** Border loops of a triangle list, longest first. */
function loops(tri) {
  const next = new Map(), has = new Set();
  for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) has.add(`${tri[t + k]},${tri[t + (k + 1) % 3]}`);
  for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) { const a = tri[t + k], b = tri[t + (k + 1) % 3]; if (!has.has(`${b},${a}`)) next.set(a, b); }
  const out = [];
  while (next.size) {
    const [start] = next.keys(), loop = [];
    for (let v = start; next.has(v);) { loop.push(v); const w = next.get(v); next.delete(v); v = w; }
    out.push(loop);
  }
  return out.sort((a, b) => b.length - a.length);
}

/**
 * @param {number[][]} p corners in space  @param {number[]} tri  @returns {Float64Array} u, v per corner in metres
 */
export function flatten(p, tri, rounds = 60) {
  const n = p.length, border = loops(tri), sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len = (a) => Math.hypot(...a);
  // Triangles laid flat one by one, and the cotangent of every corner.
  const flat = [], cot = [];
  for (let t = 0; t < tri.length; t += 3) {
    const [a, b, c] = [p[tri[t]], p[tri[t + 1]], p[tri[t + 2]]], ab = sub(b, a), ac = sub(c, a), l = len(ab) || 1e-9;
    const x = (ab[0] * ac[0] + ab[1] * ac[1] + ab[2] * ac[2]) / l, y = Math.sqrt(Math.max(1e-16, len(ac) ** 2 - x * x));
    const q = [[0, 0], [l, 0], [x, y]];
    flat.push(q);
    cot.push([0, 1, 2].map((k) => { const o = q[k], u = q[(k + 1) % 3], v = q[(k + 2) % 3], ux = u[0] - o[0], uy = u[1] - o[1], vx = v[0] - o[0], vy = v[1] - o[1]; return Math.min(8, Math.max(0.05, (ux * vx + uy * vy) / Math.max(1e-12, Math.abs(ux * vy - uy * vx)))); }));
  }
  const weight = Array.from({ length: n }, () => new Map());
  for (let t = 0; t < flat.length; t++) for (let k = 0; k < 3; k++) {
    const a = tri[t * 3 + (k + 1) % 3], b = tri[t * 3 + (k + 2) % 3], w = cot[t][k];
    weight[a].set(b, (weight[a].get(b) ?? 0) + w); weight[b].set(a, (weight[b].get(a) ?? 0) + w);
  }
  const rows = weight.map((m) => [...m].map(([j, w]) => [j, -w])), diagonal = weight.map((m) => [...m.values()].reduce((s, w) => s + w, 0) + 1e-9);
  // Start: the border on a circle, the rest between its neighbours. Nothing folds over.
  const uv = [new Float64Array(n), new Float64Array(n)], loop = border[0], pinned = new Uint8Array(n);
  let whole = 0;
  const at = loop.map((v, i) => { const s = whole; whole += len(sub(p[loop[(i + 1) % loop.length]], p[v])); return s; });
  loop.forEach((v, i) => { const a = at[i] / whole * Math.PI * 2, r = whole / Math.PI / 2; uv[0][v] = Math.cos(a) * r; uv[1][v] = Math.sin(a) * r; pinned[v] = 1; });
  for (const x of uv) {
    const b = new Float64Array(n), d2 = diagonal.slice(), rows2 = rows.map((r, i) => { if (pinned[i]) { b[i] = x[i]; d2[i] = 1; return []; } return r.filter(([j, w]) => { if (pinned[j]) { b[i] -= w * x[j]; return false; } return true; }); });
    solve(rows2, d2, b, x, 800);
  }
  for (let round = 0; round < rounds; round++) {
    const b = [new Float64Array(n), new Float64Array(n)];
    for (let t = 0; t < flat.length; t++) {
      // The turn that fits this triangle best, then where its corners would like to be.
      let c = 0, s = 0;
      for (let k = 0; k < 3; k++) {
        const i = tri[t * 3 + (k + 1) % 3], j = tri[t * 3 + (k + 2) % 3], w = cot[t][k], q = flat[t], x = q[(k + 1) % 3][0] - q[(k + 2) % 3][0], y = q[(k + 1) % 3][1] - q[(k + 2) % 3][1];
        const U = uv[0][i] - uv[0][j], W = uv[1][i] - uv[1][j];
        c += w * (x * U + y * W); s += w * (x * W - y * U);
      }
      const l = Math.hypot(c, s) || 1; c /= l; s /= l;
      for (let k = 0; k < 3; k++) {
        const i = tri[t * 3 + (k + 1) % 3], j = tri[t * 3 + (k + 2) % 3], w = cot[t][k], q = flat[t], x = q[(k + 1) % 3][0] - q[(k + 2) % 3][0], y = q[(k + 1) % 3][1] - q[(k + 2) % 3][1];
        const X = w * (c * x - s * y), W = w * (s * x + c * y);
        b[0][i] += X; b[0][j] -= X; b[1][i] += W; b[1][j] -= W;
      }
    }
    solve(rows, diagonal, b[0], uv[0], 60); solve(rows, diagonal, b[1], uv[1], 60);
  }
  const out = new Float64Array(n * 2);
  for (let i = 0; i < n; i++) { out[i * 2] = uv[0][i]; out[i * 2 + 1] = uv[1][i]; }
  return out;
}

/**
 * Puts the pieces into a square picture, as large as they fit.
 * @param {{ uv: Float64Array, tri: number[], scale?: number }[]} charts uv in metres, already turned the way they should lie
 * @returns {{ metres: number }} the uv of the charts are changed to 0..1; metres: length of the side of the picture
 */
export function pack(charts, { size = 1024, padding = 5 }) {
  const G = 256, unit = size / G;
  const place = (metres) => {
    const grid = new Uint8Array(G * G), spots = [];
    const order = charts.map((_, i) => i).sort((a, b) => charts[b].tri.length - charts[a].tri.length);
    for (const i of order) {
      const { uv, tri } = charts[i];
      let best = null;
      for (const turned of [0, 1]) {
        const X = (v) => (turned ? -uv[v * 2 + 1] : uv[v * 2]) / metres * G, Y = (v) => (turned ? uv[v * 2] : uv[v * 2 + 1]) / metres * G;
        let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
        for (let v = 0; v < uv.length / 2; v++) { x0 = Math.min(x0, X(v)); x1 = Math.max(x1, X(v)); y0 = Math.min(y0, Y(v)); y1 = Math.max(y1, Y(v)); }
        const pad = padding / unit, w = Math.ceil(x1 - x0 + pad * 2), h = Math.ceil(y1 - y0 + pad * 2), mask = new Uint8Array(w * h);
        for (let t = 0; t < tri.length; t += 3) {
          const c = [0, 1, 2].map((k) => [X(tri[t + k]) - x0 + pad, Y(tri[t + k]) - y0 + pad]);
          const ax = Math.min(c[0][0], c[1][0], c[2][0]) - pad, bx = Math.max(c[0][0], c[1][0], c[2][0]) + pad, ay = Math.min(c[0][1], c[1][1], c[2][1]) - pad, by = Math.max(c[0][1], c[1][1], c[2][1]) + pad;
          for (let y = Math.max(0, Math.floor(ay)); y < Math.min(h, by); y++) for (let x = Math.max(0, Math.floor(ax)); x < Math.min(w, bx); x++) mask[y * w + x] = 1;
        }
        const cells = [];
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x]) cells.push(y * G + x);
        search: for (let y = 0; y + h <= G; y++) for (let x = 0; x + w <= G; x++) {
          const o = y * G + x;
          let free = true;
          for (let k = 0; k < cells.length; k++) if (grid[o + cells[k]]) { free = false; break; }
          if (!free) continue;
          const score = y + h + (x + w) * 0.02;
          if (!best || score < best.score) best = { score, x, y, turned, x0, y0, pad, cells };
          break search;
        }
      }
      if (!best) return null;
      for (const c of best.cells) grid[best.y * G + best.x + c] = 1;
      spots[i] = best;
    }
    return spots;
  };
  let lo = 0.15, hi = 0.6, spots = null, metres = hi;
  for (let k = 0; k < 9; k++) { const m = (lo + hi) / 2, s = place(m); if (s) { hi = m; spots = s; metres = m; } else lo = m; }
  if (!spots) throw new Error('the pieces do not fit');
  charts.forEach(({ uv }, i) => {
    const s = spots[i];
    for (let v = 0; v < uv.length; v += 2) {
      const a = uv[v], b = uv[v + 1];
      uv[v] = ((s.turned ? -b : a) / metres * G - s.x0 + s.pad + s.x) / G;
      uv[v + 1] = ((s.turned ? a : b) / metres * G - s.y0 + s.pad + s.y) / G;
    }
  });
  return { metres };
}
