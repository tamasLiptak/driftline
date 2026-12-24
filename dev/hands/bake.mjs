// Draws the two pictures of the glove: where the true surface leans away from the mesh (red, green), how deep a place lies
// (blue), and what it is made of.
import { gradient } from './mesher.mjs';

/**
 * @param {object} o charts ({ uv 0..1, tri, from }), P and normal of the mesh, size of the pictures in pixels, metres they cover,
 *   surface: relief(), shape: the formula the mesh was made from
 * @returns {{ relief: Uint8Array, mask: Uint8Array }} RGBA, first row at the top (v = 1)
 */
export function bake({ charts, P, normal, size, surface, shape }) {
  const relief = new Uint8Array(size * size * 4), mask = new Uint8Array(size * size * 4), done = new Uint8Array(size * size), g = [0, 0, 0];
  const E = 0.00013, WIDE = 0.0011;
  for (const { uv, tri, from } of charts) for (let t = 0; t < tri.length; t += 3) {
    const c = [0, 1, 2].map((k) => tri[t + k]), v = c.map((i) => from[i]), X = c.map((i) => uv[i * 2] * size), Y = c.map((i) => (1 - uv[i * 2 + 1]) * size);
    const area = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0]);
    if (Math.abs(area) < 1e-9) continue;
    // Directions in which u and v grow, in space.
    const e1 = [0, 1, 2].map((a) => P[v[1] * 3 + a] - P[v[0] * 3 + a]), e2 = [0, 1, 2].map((a) => P[v[2] * 3 + a] - P[v[0] * 3 + a]);
    const du1 = X[1] - X[0], du2 = X[2] - X[0], dv1 = Y[0] - Y[1], dv2 = Y[0] - Y[2], det = du1 * dv2 - du2 * dv1;
    const T0 = e1.map((x, a) => (x * dv2 - e2[a] * dv1) / det), B0 = e1.map((x, a) => (e2[a] * du1 - x * du2) / det);
    const x0 = Math.max(0, Math.floor(Math.min(...X) - 1)), x1 = Math.min(size - 1, Math.ceil(Math.max(...X) + 1)), y0 = Math.max(0, Math.floor(Math.min(...Y) - 1)), y1 = Math.min(size - 1, Math.ceil(Math.max(...Y) + 1));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5, b1 = ((px - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (py - Y[0])) / area, b2 = ((X[1] - X[0]) * (py - Y[0]) - (px - X[0]) * (Y[1] - Y[0])) / area, b0 = 1 - b1 - b2;
      const least = Math.min(b0, b1, b2), o = y * size + x;
      if (least < -0.35 || done[o] === 2 || (done[o] && least < 0)) continue;
      const w = [b0, b1, b2].map((q) => Math.max(0, q)), sum = w[0] + w[1] + w[2], p = [0, 0, 0], n = [0, 0, 0];
      for (let k = 0; k < 3; k++) for (let a = 0; a < 3; a++) { p[a] += P[v[k] * 3 + a] * w[k] / sum; n[a] += normal[v[k] * 3 + a] * w[k] / sum; }
      const l = Math.hypot(...n), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a) => { const q = dot(a, n), r = a.map((z, i) => z - n[i] * q), m = Math.hypot(...r) || 1; return r.map((z) => z / m); };
      for (let a = 0; a < 3; a++) n[a] /= l;
      const T = unit(T0), B = unit(B0);
      for (let k = 0; k < 2; k++) { const d = Math.max(-0.0015, Math.min(0.0015, shape(...p))); for (let a = 0; a < 3; a++) p[a] -= n[a] * d; }
      gradient(shape, ...p, 0.00025, g);
      const high = (d, a, b) => { const r = surface.detail(p[0] + T[0] * a * d + B[0] * b * d, p[1] + T[1] * a * d + B[1] * b * d, p[2] + T[2] * a * d + B[2] * b * d); return r.h; };
      const hu = (high(E, 1, 0) - high(E, -1, 0)) / (2 * E), hv = (high(E, 0, 1) - high(E, 0, -1)) / (2 * E), wide = (high(WIDE, 1, 0) + high(WIDE, -1, 0) + high(WIDE, 0, 1) + high(WIDE, 0, -1)) / 4;
      const r = surface.detail(...p);
      // Deep: lower than what is around it, or close to another part of the hand.
      let near = 0;
      for (const [d, k] of [[0.0025, 0.5], [0.007, 0.35]]) near += k * Math.max(0, 1 - Math.max(0, shape(p[0] + g[0] * d, p[1] + g[1] * d, p[2] + g[2] * d)) / d);
      const deep = Math.max(0, wide - r.h) / 0.00045, open = Math.max(0.12, (1 - Math.min(0.62, deep * 0.55)) * (1 - near));
      let sx = dot(g, T) - hu * 0.95, sy = dot(g, B) - hv * 0.95;
      const s = Math.hypot(sx, sy, Math.max(0.2, dot(g, n)));
      sx /= s; sy /= s;
      relief[o * 4] = Math.round(127.5 + 127 * sx); relief[o * 4 + 1] = Math.round(127.5 + 127 * sy); relief[o * 4 + 2] = Math.round(255 * open); relief[o * 4 + 3] = 255;
      mask[o * 4] = Math.round(255 * r.leather); mask[o * 4 + 1] = Math.round(255 * r.accent); mask[o * 4 + 2] = Math.round(255 * r.thread); mask[o * 4 + 3] = 255;
      done[o] = least >= 0 ? 2 : 1;
    }
  }
  // The border of every piece runs on outward, so no smaller copy of the picture mixes in what is beside it.
  let ring = done.map((d) => (d ? 1 : 0));
  for (let round = 0; round < 10; round++) {
    const next = ring.slice();
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const o = y * size + x;
      if (ring[o]) continue;
      let k = 0;
      const a = [0, 0, 0, 0, 0, 0];
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const q = (y + j) * size + x + i; if (x + i < 0 || x + i >= size || y + j < 0 || y + j >= size || !ring[q]) continue; k++; for (let c = 0; c < 3; c++) { a[c] += relief[q * 4 + c]; a[c + 3] += mask[q * 4 + c]; } }
      if (!k) continue;
      for (let c = 0; c < 3; c++) { relief[o * 4 + c] = a[c] / k; mask[o * 4 + c] = a[c + 3] / k; }
      relief[o * 4 + 3] = mask[o * 4 + 3] = 255;
      next[o] = 1;
    }
    ring = next;
  }
  for (let o = 0; o < size * size; o++) if (!ring[o]) { relief.set([128, 128, 255, 255], o * 4); mask.set([0, 0, 0, 255], o * 4); }
  return { relief, mask };
}
