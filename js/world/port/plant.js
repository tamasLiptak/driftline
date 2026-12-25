// The refinery: columns with lamps on every platform, gas spheres, pipe racks along the road and over it, the flare.
import { Steel } from './build.js';
import { SKIN } from './materials.js';
import { FLARE } from './plan.js';
import { unit } from './units.js';

const DARK = [0.03, 0.032, 0.036], GREY = [0.24, 0.25, 0.25], SILVER = [0.42, 0.43, 0.42], GREEN = [0.05, 0.17, 0.11], YELLOW = [0.62, 0.36, 0.02], RUST = [0.26, 0.12, 0.06];
const LAMP = [[1, 0.95, 0.72], [0.8, 1, 0.8], [1, 0.72, 0.38]];

function column(s, { r, h }, i, lamp) {
  const c = i % 3 ? SILVER : [0.5, 0.48, 0.42], n = Math.max(3, Math.round(h / 6.5));
  s.tube([[0, 0, 0], [0, 1.2, 0], [0, 1.3, 0], [0, h * 0.62, 0], [0, h * 0.66, 0], [0, h, 0], [0, h + r * 0.5, 0], [0, h + r * 0.75, 0]], [r * 1.3, r * 1.3, r, r, r * 0.82, r * 0.82, r * 0.5, 0.05], c, 14);
  for (let k = 1; k <= n; k++) {
    const y = (k / n) * (h - 1.5), R = (y > h * 0.64 ? r * 0.82 : r) + 1.15, a0 = k * 1.9, seg = 9;
    const p = (j, q, yy) => [Math.cos(a0 + j * 0.52) * q, yy, Math.sin(a0 + j * 0.52) * q];
    for (let j = 0; j < seg; j++) { s.quad(p(j, R - 1.2, y), p(j + 1, R - 1.2, y), p(j + 1, R, y), p(j, R, y), GREY); s.quad(p(j, R, y), p(j + 1, R, y), p(j + 1, R - 1.2, y), p(j, R - 1.2, y), GREY); s.beam(p(j, R, y + 1.05), p(j + 1, R, y + 1.05), 0.05, 0.05, YELLOW); s.beam(p(j, R, y), p(j, R, y + 1.05), 0.05, 0.05, YELLOW); }
    for (const j of [1, 5, 8]) { const [x, , z] = p(j, R, 0); s.block(x, y + 2, z, 0.22, 0.2, 0.22, LAMP[i % 3].map((v) => v * 3), SKIN.glow); s.beam([x, y + 1, z], [x, y + 2, z], 0.05, 0.05, GREY); lamp(x, y + 2.1, z, LAMP[i % 3], 0.75); }
  }
  s.beam([r + 0.35, 0, 0.3], [r + 0.35, h * 0.62, 0.3], 0.5, 0.08, GREY); // ladder
  for (const [a, q] of [[2.4, 0.24], [3.5, 0.16]]) { const x = Math.cos(a) * (r + 0.4), z = Math.sin(a) * (r + 0.4); s.tube([[x * 2.2, 0.8, z * 2.2], [x * 1.4, 0.8, z * 1.4], [x, 1.6, z], [x, h * 0.9, z], [x * 0.6, h * 0.97, z * 0.6]], q, i % 2 ? SILVER : GREEN, 7); }
  if (h > 38) lamp(0, h + r + 1, 0, [1.6, 0.06, 0.02], 1.4, 1);
}

function sphere(s, { r }, i, lamp) {
  const y = r + 3.4, p = [], q = [];
  for (let k = 0; k <= 12; k++) { const a = (k / 12) * Math.PI; p.push([0, y - Math.cos(a) * r, 0]); q.push(Math.max(0.05, Math.sin(a) * r)); }
  s.tube(p, q, [0.52, 0.52, 0.48], 24);
  for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.2832, x = Math.cos(a) * r * 0.99, z = Math.sin(a) * r * 0.99, b = a + 0.7854; s.tube([[x, 0, z], [x, y, z]], 0.3, GREY, 8); s.beam([x, 0.6, z], [Math.cos(b) * r, y - 1.6, Math.sin(b) * r], 0.1, 0.1, GREY); }
  for (let k = 0; k < 14; k++) { const a = k * 0.13, b = a + 0.13, y0 = 0.4 + (k / 14) * (2 * r + 2.6), R = (yy) => Math.sqrt(Math.max(0.4, r * r - (yy - y) ** 2)) * (yy > y ? 1 : 0) + (yy > y ? 0.4 : r + 0.5), y1 = y0 + (2 * r + 2.6) / 14; s.beam([Math.cos(a) * R(y0), y0, Math.sin(a) * R(y0)], [Math.cos(b) * R(y1), y1, Math.sin(b) * R(y1)], 0.8, 0.12, YELLOW); }
  lamp(0, 2 * r + 5, 0, LAMP[i % 3], 1); lamp(r + 0.6, 4, 0, LAMP[(i + 1) % 3], 0.8);
}

/** Pipes on frames through points [x, z, yaw of the road]. */
function rack(s, points, lamp) {
  const side = ([, , yaw]) => [Math.sin(yaw), Math.cos(yaw)];
  points.forEach((p, i) => {
    const [ux, uz] = side(p), at = (o, y) => [p[0] + ux * o, y, p[1] + uz * o];
    for (const o of [-1.7, 1.7]) s.beam(at(o, 0), at(o, 8.2), 0.3, 0.3, GREEN); for (const y of [4.6, 6.4, 8.1]) s.beam(at(-2, y), at(2, y), 0.24, 0.28, GREEN);
    if (i % 2 === 0) { const l = at(0, 4.35); s.block(l[0], l[1], l[2], 1, 0.1, 0.24, [2.2, 2.7, 2], SKIN.glow); lamp(l[0], l[1], l[2], [0.55, 0.7, 0.5], 0.8); }
  });
  for (const [o, y, r, c] of [[-1.3, 5.05, 0.3, SILVER], [-0.55, 4.95, 0.2, YELLOW], [0.1, 5.05, 0.3, RUST], [0.95, 5.15, 0.4, SILVER], [-1.1, 6.95, 0.42, SILVER], [-0.1, 6.75, 0.22, GREEN], [0.5, 6.75, 0.22, RUST], [1.2, 6.9, 0.34, SILVER], [-0.7, 8.5, 0.24, SILVER], [0.6, 8.55, 0.3, RUST]]) s.tube(points.map((p) => { const [ux, uz] = side(p); return [p[0] + ux * o, y, p[1] + uz * o]; }), r, c, 8);
}

/** Pipes over the road between two posts a and b [x, z]. */
function crossing(s, { a, b }, lamp) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, at = (u, o, y) => [a[0] + dx * u - dz * o, y, a[1] + dz * u + dx * o], n = Math.round(l / 3.4);
  for (const u of [0, l]) for (const o of [-1.5, 1.5]) s.beam(at(u, o, 0), at(u, o, 10), 0.42, 0.42, GREEN);
  for (const o of [-1.5, 1.5]) { for (const y of [7.2, 10]) s.beam(at(-0.5, o, y), at(l + 0.5, o, y), 0.3, 0.34, GREEN); for (let k = 0; k < n; k++) s.beam(at((k * l) / n, o, k % 2 ? 10 : 7.2), at(((k + 1) * l) / n, o, k % 2 ? 7.2 : 10), 0.18, 0.18, GREEN); }
  for (let k = 0; k <= n; k += 2) s.beam(at((k * l) / n, -1.5, 7.2), at((k * l) / n, 1.5, 7.2), 0.2, 0.2, GREEN);
  for (const [o, y, r, c] of [[-1, 7.8, 0.36, SILVER], [-0.2, 7.65, 0.22, YELLOW], [0.4, 7.65, 0.22, RUST], [1, 7.75, 0.32, SILVER], [-0.6, 9, 0.42, SILVER], [0.6, 8.9, 0.3, RUST]]) s.tube([at(-0.4, o, 1), at(-0.4, o, y - 0.5), at(0.2, o, y), at(l - 0.2, o, y), at(l + 0.4, o, y - 0.5), at(l + 0.4, o, 1)], r, c, 8);
  for (const t of [0.2, 0.5, 0.8]) { const p = at(l * t, 0, 7); s.block(p[0], 6.95, p[2], 0.9, 0.12, 0.9, [2.4, 2.9, 2.1], SKIN.glow); lamp(p[0], 6.9, p[2], [0.5, 0.62, 0.45], 0.9); }
}

/** Everything of the refinery in one geometry. plan: planPort(). */
export function plantGeometry(plan, glows) {
  const s = new Steel(), lamp = (x, y, z, color, size, blink = 0) => glows.push({ x, y, z, color, size, blink });
  plan.columns.forEach((c, i) => s.place(c.x, 0, c.z, 0, () => column(s, c, i, (x, y, z, ...o) => lamp(c.x + x, y, c.z + z, ...o))));
  plan.spheres.forEach((c, i) => s.place(c.x, 0, c.z, 0, () => sphere(s, c, i, (x, y, z, ...o) => lamp(c.x + x, y, c.z + z, ...o))));
  plan.units.forEach((o, i) => { const c = Math.cos(o.yaw), n = Math.sin(o.yaw); s.place(o.x, 0, o.z, o.yaw, () => unit(s, o.kind, i, (x, y, z, ...a) => lamp(o.x + x * c + z * n, y, o.z - x * n + z * c, ...a))); });
  for (const r of plan.racks) rack(s, r, lamp);
  for (const c of plan.crossings) crossing(s, c, lamp);
  const { x, z, h } = FLARE;
  for (const [a, b] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) s.beam([x + a * 3, 0, z + b * 3], [x + a * 0.7, h - 4, z + b * 0.7], 0.28, 0.28, a * b > 0 ? [0.5, 0.05, 0.03] : [0.5, 0.05, 0.03]);
  for (let y = 0; y < h - 6; y += 6) { const w = 3 - (y / h) * 2.4, v = 3 - ((y + 6) / h) * 2.4; for (const [a, b, c, d] of [[1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1], [-1, 1, 1, 1]]) { s.beam([x + a * w, y, z + b * w], [x + c * v, y + 6, z + d * v], 0.13, 0.13, SILVER); s.beam([x + a * v, y + 6, z + b * v], [x + c * v, y + 6, z + d * v], 0.13, 0.13, SILVER); } }
  s.tube([[x, 0, z], [x, h, z], [x, h + 1, z]], [0.5, 0.5, 0.8], DARK, 10);
  return s.geometry();
}
