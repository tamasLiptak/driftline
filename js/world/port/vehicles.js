// Vehicles of the port, all made in code: civil cars, vans, trucks with their trailers, the heavy transporter under the yard's name.
// Each stands on y = 0 and looks toward +x.
import { Steel } from './build.js';
import { SKIN } from './materials.js';

const INK = [0.8, 0.8, 0.8], DARK = [0.03, 0.032, 0.036], GREY = [0.17, 0.18, 0.19], RUBBER = [0.012, 0.012, 0.013], GLASS = [0.012, 0.016, 0.02], SILVER = [0.32, 0.33, 0.34], YELLOW = [0.62, 0.36, 0.02], WHITE = [0.42, 0.42, 0.4], ORANGE = [0.6, 0.13, 0.015], WOOD = [0.27, 0.17, 0.09];
const at = (table, x) => { for (let i = 1; i < table.length; i++) if (x <= table[i][0]) { const [a, p] = table[i - 1], [b, q] = table[i]; return p + (q - p) * Math.max(0, Math.min(1, (x - a) / (b - a))); } return table.at(-1)[1]; };
/** Quad on a side of a vehicle: x0..x1, y0..y1 at z, looking outward. */
const side = (s, x0, x1, y0, y1, z, c, skin = SKIN.paint) => (z > 0 ? s.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], c, skin) : s.quad([x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z], c, skin));
/** Quad looking toward f * x. */
const end = (s, x, y0, y1, z0, z1, f, c, skin = SKIN.paint) => (f > 0 ? s.quad([x, y0, z1], [x, y0, z0], [x, y1, z0], [x, y1, z1], c, skin) : s.quad([x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0], c, skin));

/** Ring of flat faces around an axle along z: radius r0 at z0 to r1 at z1, looking outward (f). */
/** Flat or slanted ring around (x, y), from radius r0 at z0 to r1 at z1; f: the side it is seen from. */
export function dish(s, x, y, r0, z0, r1, z1, f, c, seg, skin) {
  for (let k = 0; k < seg; k++) { const a = k / seg * Math.PI * 2, b = (k + 1) / seg * Math.PI * 2, p = (r, z, t) => [x + Math.cos(t) * r, y + Math.sin(t) * r, z], q = [p(r0, z0, a), p(r1, z1, a), p(r1, z1, b), p(r0, z0, b)]; s.quad(...(f > 0 ? q : [q[3], q[2], q[1], q[0]]), c, skin); }
}
/** Wheel whose outer face is at z (its sign says which side): tire with its shoulder, rim, spokes or the steel dish of a truck. */
export function wheel(s, x, z, r, w = 0.3, { rim = SILVER, seg = 18, spokes = 0, share = 0.62 } = {}) {
  const f = Math.sign(z), i = z - f * w, R = r * share, skin = SKIN.car; s.tube([[x, r, Math.min(i, z - f * 0.03)], [x, r, Math.max(i, z - f * 0.03)]], r, RUBBER, seg, skin); dish(s, x, r, 0.001, i, r, i, -f, [0.014, 0.014, 0.015], seg, skin);
  dish(s, x, r, r * 0.93, z, r, z - f * 0.03, f, RUBBER, seg, skin); dish(s, x, r, R, z - f * 0.004, r * 0.93, z, f, [0.016, 0.016, 0.017], seg, skin); dish(s, x, r, R * 0.93, z - f * 0.012, R, z - f * 0.002, f, rim, seg, skin);
  if (spokes) { dish(s, x, r, 0.001, z - f * 0.09, R * 0.93, z - f * 0.06, f, [0.02, 0.02, 0.022], seg, skin); for (let k = 0; k < spokes; k++) { const a = k / spokes * Math.PI * 2 + 0.3; s.beam([x, r, z - f * 0.02], [x + Math.cos(a) * R * 0.95, r + Math.sin(a) * R * 0.95, z - f * 0.022], 0.035, R * 0.2, rim, skin); } dish(s, x, r, 0.001, z - f * 0.003, R * 0.2, z - f * 0.008, f, rim, 10, skin); return; }
  dish(s, x, r, R * 0.5, z - f * 0.1, R * 0.93, z - f * 0.05, f, rim, seg, skin); dish(s, x, r, R * 0.36, z + f * 0.01, R * 0.5, z - f * 0.1, f, rim, 12, skin); dish(s, x, r, 0.001, z + f * 0.018, R * 0.36, z + f * 0.01, f, GREY, 12, skin);
  for (let k = 0; k < 8; k++) { const t = k / 8 * Math.PI * 2; s.block(x + Math.cos(t) * R * 0.66, r + Math.sin(t) * R * 0.66 - 0.02, z - f * 0.075, 0.035, 0.035, 0.04, GREY); }
}

/** Half length, half width, line of the bonnet and boot, line of the roof: [x, y]. */
const CARS = {
  saloon: { L: 2.28, W: 0.89, top: [[-2.28, 0.72], [-2.2, 0.95], [-1.5, 1.01], [0.95, 0.97], [1.85, 0.86], [2.16, 0.77], [2.28, 0.66]], roof: [-1.72, -1, 0.12, 1.02, 1.43], r: 0.32, ax: 1.36 },
  hatch: { L: 1.98, W: 0.86, top: [[-1.98, 0.7], [-1.93, 0.95], [-1, 0.99], [0.82, 0.97], [1.6, 0.88], [1.88, 0.78], [1.98, 0.66]], roof: [-1.86, -1.5, 0, 0.92, 1.47], r: 0.31, ax: 1.26 },
  tall: { L: 2.32, W: 0.95, top: [[-2.32, 0.78], [-2.26, 1.08], [-1, 1.12], [1, 1.1], [1.98, 1.02], [2.22, 0.92], [2.32, 0.78]], roof: [-2.18, -1.9, 0.1, 1.08, 1.74], r: 0.38, ax: 1.4 },
};
export const CAR_TYPES = Object.keys(CARS);
/** Line of the painted skin at x, from the sill over the shoulder to the middle: row 0..6. */
const ROWS = 6;
function skinAt(L, W, top, low, x, j, f, out = 0) {
  const e = Math.abs(x) / L, y = at(top, x), k = 1 - 0.1 * e ** 5 - 0.12 * e ** 18, b = low + 0.1 * e ** 6, w = W * k, R = [[w * 0.93, b], [w, b + 0.14], [w * 1.005, (b + y) * 0.52], [w * 0.985, y - 0.13], [w * 0.93, y - 0.03], [w * 0.62, y + 0.015], [0, y + 0.03]], i = Math.min(ROWS - 1, Math.floor(j)), t = j - i;
  return [x, R[i][1] + (R[i + 1][1] - R[i][1]) * t + (j > 4 ? out : 0), f * (R[i][0] + (R[i + 1][0] - R[i][0]) * t + (j > 4 ? 0 : out))];
}
/** The painted skin between the wheels. */
function shell(s, L, W, top, low, n, c, skin) {
  const xs = Array.from({ length: n + 1 }, (_, i) => -L * Math.cos((i / n) * Math.PI) * 0.5 + (-L + (2 * L * i) / n) * 0.5);
  for (const f of [1, -1]) s.sheet(n, ROWS, (i, j) => skinAt(L, W, top, low, xs[i], j, f), () => c, f < 0, skin);
  for (const f of [1, -1]) for (let j = 0; j < ROWS; j++) { const [p, q, r, o] = [[j, 1], [j, -1], [j + 1, -1], [j + 1, 1]].map(([u, g]) => skinAt(L, W, top, low, f * L, u, g)); s.quad(...(f > 0 ? [p, q, r, o] : [q, p, o, r]), j < 1 ? DARK : c, skin); }
}
/** Lamp that wraps around the corner at x = e * L: rows j0..j1, `back` m along the side, `wide` of the end. */
function lampAt(s, L, W, top, low, e, f, j0, j1, back, wide, c, skin = SKIN.car) {
  const p = (x, j) => skinAt(L, W, top, low, x, j, f, 0.012), n = 4; for (let k = 0; k < n; k++) { const x0 = e * (L - back * (1 - k / n)), x1 = e * (L - back * (1 - (k + 1) / n)), t0 = j0 + (j1 - j0) * 0.45 * (1 - k / n), t1 = j0 + (j1 - j0) * 0.45 * (1 - (k + 1) / n), q = [p(x0, t0), p(x1, t1), p(x1, j1), p(x0, j1)]; s.quad(...(e * f > 0 ? q : [q[1], q[0], q[3], q[2]]), c, skin); }
  const a = p(e * L, j0), b = p(e * L, j1), x = e * (L + 0.012), q = [[x, a[1], a[2]], [x, a[1] + 0.02, a[2] * (1 - wide)], [x, b[1], b[2] * (1 - wide)], [x, b[1], b[2]]]; s.quad(...(e * f > 0 ? q : [q[1], q[0], q[3], q[2]]), c, skin);
}
const arches = (s, xs, W, r) => { for (const x of xs) for (const f of [1, -1]) { dish(s, x, r, 0.001, f * (W + 0.007), r + 0.06, f * (W + 0.007), f, [0.006, 0.006, 0.007], 18, SKIN.car); dish(s, x, r, r + 0.06, f * (W + 0.012), r + 0.085, f * (W + 0.004), f, DARK, 18, SKIN.car); } };
/** Civil car; its paint is the instance colour. far: without wheels and small parts. */
export function civilCar(s, type, far = false) {
  const { L, W, top, roof: [xa, xb, xc, xd, H], r, ax } = CARS[type], w = [1, 1, 1], skin = SKIN.car, ya = at(top, xa), yd = at(top, xd), zi = W * 0.7, zo = W * 0.9, low = 0.2;
  shell(s, L, W, top, low, far ? 8 : 22, w, skin);
  // The glass: bent in two between the pillars, the roof on top.
  const N = far ? 1 : 3, side3 = (t, u, f, o = 0) => { const x0 = xa + (xb - xa) * u, x1 = xd + (xc - xd) * u; return [x0 + (x1 - x0) * t, ya + (yd - ya) * t + (H - 0.05 - ya - (yd - ya) * t) * u, f * (zo + (zi - zo) * (u ** 1.35) + o)]; };
  for (const f of [1, -1]) for (let k = 0; k < N; k++) { const u = k / N, z = (k + 1) / N, q = [side3(0, u, f), side3(1, u, f), side3(1, z, f), side3(0, z, f)]; s.quad(...(f > 0 ? q : [q[1], q[0], q[3], q[2]]), GLASS, skin); }
  for (const [t, f] of [[1, 1], [0, -1]]) for (let k = 0; k < N; k++) for (let i = 0; i < N; i++) { const p = (u, h) => { const l = side3(t, u, 1), z = l[2] * (1 - 2 * h); return [l[0] + f * 0.09 * (1 - (2 * h - 1) ** 2) * (far ? 0 : 1), l[1], z]; }, u = k / N, v = (k + 1) / N, h = i / N, g = (i + 1) / N, q = [p(u, h), p(u, g), p(v, g), p(v, h)]; s.quad(...(f > 0 ? q : [q[1], q[0], q[3], q[2]]), GLASS, skin); }
  s.sheet(6, 6, (i, j) => { const u = i / 6, t = (j / 6) * 2 - 1; return [xb - 0.05 + (xc - xb + 0.14) * u, H - 0.055 + 0.055 * (1 - Math.abs(t) ** 2.6) * (1 - Math.abs(2 * u - 1) ** 5 * 0.5), -t * (zi + 0.02)]; }, () => w, false, skin);
  const lamp = (...a) => lampAt(s, L, W, top, low, ...a), tall = type === 'tall';
  for (const f of [1, -1]) { lamp(1, f, 2.35, 3.5, 0.34, 0.36, [0.55, 0.57, 0.6]); lamp(-1, f, 2.3, 3.75, 0.22, 0.3, [0.22, 0.008, 0.007]); }
  if (far) return;
  for (const f of [1, -1]) {
    // Pillars, frames of the doors, rubber around the glass.
    for (const [t, wide] of [[0, tall || type === 'hatch' ? 0.16 : 0.11], [1, 0.055]]) for (let k = 0; k < 3; k++) s.beam(side3(t, k / 3, f, 0.004), side3(t, (k + 1) / 3, f, 0.004), wide, 0.045, w, skin); const m = 0.47; for (let k = 0; k < 3; k++) s.beam(side3(m, k / 3, f, 0.006), side3(m, (k + 1) / 3, f, 0.006), 0.07, 0.02, DARK, skin); s.beam(side3(0.02, 0, f, 0.014), side3(0.98, 0, f, 0.014), 0.02, 0.035, tall ? SILVER : DARK, skin);
    const line = (x, j0, j1, wide = 0.011) => { const p = skinAt(L, W, top, low, x, j0, f, 0.005), q = skinAt(L, W, top, low, x, j1, f, 0.005); s.beam(p, q, wide, 0.004, DARK, skin); }, xm = side3(m, 0, f)[0]; for (const x of [xm, xd - 0.02, xa + 0.42]) { line(x, 0.6, 2); line(x, 2, 3); line(x, 3, 3.9); } for (const x of [xm + 0.1, xa + 0.52]) { const p = skinAt(L, W, top, low, x, 3.1, f, 0.012); s.beam(p, [p[0] + 0.17, p[1], p[2]], 0.03, 0.022, w, skin); }
    s.beam(skinAt(L, W, top, low, -ax + 0.42, 0.5, f, 0.012), skinAt(L, W, top, low, ax - 0.42, 0.5, f, 0.012), 0.02, 0.1, DARK, skin); const y = yd + 0.05, z = f * W * 0.93; s.beam([xd - 0.2, y, z], [xd - 0.2, y + 0.03, z + f * 0.1], 0.05, 0.03, DARK, skin); s.beam([xd - 0.16, y + 0.06, z + f * 0.06], [xd - 0.2, y + 0.06, z + f * 0.27], 0.14, 0.12, w, skin); s.beam([xd - 0.232, y + 0.06, z + f * 0.08], [xd - 0.272, y + 0.06, z + f * 0.25], 0.005, 0.1, [0.3, 0.33, 0.36], skin);
    if (tall) s.beam([xb, H + 0.03, f * zi * 0.95], [xc - 0.1, H + 0.03, f * zi * 0.95], 0.04, 0.04, SILVER, skin); lamp(1, f, 1.1, 1.45, 0.03, 0.22, [0.4, 0.41, 0.42]);
  }
  const wn = W * 0.78, yn = at(top, L); end(s, L + 0.013, yn - 0.2, yn - 0.09, -wn * 0.58, wn * 0.58, 1, DARK, skin); for (let k = 0; k < 2; k++) end(s, L + 0.018, yn - 0.175 + k * 0.045, yn - 0.163 + k * 0.045, -wn * 0.56, wn * 0.56, 1, SILVER, skin); end(s, L + 0.013, 0.32, 0.4, -wn * 0.66, wn * 0.66, 1, DARK, skin); s.box(L - 0.06, 0.24, -wn, L + 0.03, 0.29, wn, DARK, skin); end(s, L + 0.02, yn - 0.31, yn - 0.21, -0.24, 0.24, 1, [0.4, 0.4, 0.37], skin);
  const yt = at(top, -L); end(s, -L - 0.014, yt - 0.2, yt - 0.09, -0.24, 0.24, -1, [0.4, 0.4, 0.37], skin); s.box(-L - 0.03, 0.3, -wn, -L + 0.05, 0.42, wn, DARK, skin); s.beam([-L - 0.013, yt - 0.24, -wn * 0.95], [-L - 0.013, yt - 0.24, wn * 0.95], 0.006, 0.012, DARK, skin); s.tube([[-L - 0.05, 0.27, 0.5], [-L + 0.1, 0.27, 0.5]], 0.035, GREY, 8, skin);
  arches(s, [-ax, ax], W, r); for (const x of [-ax, ax]) for (const f of [1, -1]) wheel(s, x, f * (W + 0.015), r, 0.2, { spokes: tall ? 5 : type === 'hatch' ? 7 : 6, share: 0.7 });
}

/** Delivery van of a company. */
export function van(s, c = WHITE, firm = 'tessaro') {
  const W = 0.97, top = [[-2.55, 1.9], [-2.5, 2.28], [0.75, 2.32], [1.02, 2.2], [1.86, 1.28], [2.4, 1.06], [2.55, 0.68]], skin = SKIN.car;
  shell(s, 2.55, W, top, 0.28, 24, c, skin); const p = (x, z, o = 0.03) => [x + o * 0.6, at(top, x) + 0.015 + o, z];
  s.quad(p(1.74, 0.8), p(1.74, -0.8), p(1.06, -0.72), p(1.06, 0.72), GLASS, skin);
  for (const f of [1, -1]) {
    const z = f * (W + 0.012), q = [[0.3, 1.32, z], [1.55, 1.32, z * 0.99], [1.06, 1.96, z * 0.985], [0.3, 2.02, z * 0.99]]; s.quad(...(f > 0 ? q : [q[1], q[0], q[3], q[2]]), GLASS, skin); for (const x of [0.2, 1.62]) side(s, x, x + 0.015, 0.5, x < 1 ? 2.1 : 1.25, f * (W + 0.01), DARK); side(s, -2.1, 0.1, 1.02, 1.05, f * (W + 0.01), DARK);
    s.mark(firm, -1.15, 1.62, f * (W + 0.02), [f, 0, 0], 2.3, INK, { skin: SKIN.decal }); s.box(1.42, 1.32, f > 0 ? W : -W - 0.24, 1.56, 1.68, f > 0 ? W + 0.24 : -W, DARK);
    lampAt(s, 2.55, W, top, 0.28, 1, f, 2.2, 4.2, 0.3, 0.3, [0.55, 0.57, 0.6]); lampAt(s, 2.55, W, top, 0.28, -1, f, 1.7, 2.35, 0.05, 0.14, [0.25, 0.01, 0.008]);
  }
  end(s, 2.566, 0.42, 0.62, -0.7, 0.7, 1, DARK, SKIN.ribs); end(s, -2.566, 1.5, 2.05, -0.78, -0.05, -1, GLASS, skin); end(s, -2.566, 1.5, 2.05, 0.05, 0.78, -1, GLASS, skin); end(s, -2.567, 0.4, 2.1, -0.012, 0.012, -1, DARK);
  arches(s, [-1.6, 1.62], W, 0.35); for (const x of [-1.6, 1.62]) for (const f of [1, -1]) wheel(s, x, f * (W + 0.014), 0.35, 0.24);
}

/** Cab over the engine, from x = 6.9 to 9.4, with the tractor's frame. high: roof with a wind deflector. */
function cab(s, c, { high = false, firm = null, beacon = false } = {}) {
  const P = [[6.95, 1.2], [8.86, 1.22], [9.2, 1.04], [9.31, 0.5], [9.31, -0.5], [9.2, -1.04], [8.86, -1.22], [6.95, -1.2]], skin = SKIN.car, wall = (y0, y1, k0, k1, pick, color) => { for (let i = 0; i < 7; i++) if (pick(i)) { const [a, b] = [P[i], P[i + 1]], q = ([x, z], y, k) => [6.95 + (x - 6.95) * k, y, z * (0.5 + k / 2)]; s.quad(q(a, y0, k0), q(b, y0, k0), q(b, y1, k1), q(a, y1, k1), color, skin); } }, front = (i) => i > 0 && i < 6;
  const top = high ? 3.55 : 3.05; wall(0.92, 1.92, 1, 1, () => true, c); wall(1.92, 2.72, 1, 0.965, front, GLASS); wall(1.92, 2.72, 1, 0.965, (i) => !front(i), c); wall(2.72, top, 0.965, high ? 0.86 : 0.9, () => true, c);
  const R = P.map(([x, z]) => { const k = high ? 0.86 : 0.9; return [6.95 + (x - 6.95) * k, top, z * (0.5 + k / 2)]; }); for (let i = 0; i < 3; i++) s.quad(R[i], R[i + 1], R[6 - i], R[7 - i], c, skin); end(s, 6.95, 0.92, top, -1.2, 1.2, -1, c, skin);
  for (const f of [1, -1]) {
    for (const [a, b] of [[[8.86, 1.92, 1.225], [8.79, 2.72, 1.2]], [[9.31, 1.92, 0], [9.23, 2.72, 0]]]) if (a[2]) s.beam([a[0], a[1], f * a[2]], [b[0], b[1], f * b[2]], 0.1, 0.07, c, skin);
    side(s, 7.72, 8.74, 1.98, 2.62, f * 1.226, GLASS, skin); for (const x of [7.6, 8.8]) side(s, x, x + 0.015, 0.95, 2.68, f * 1.225, DARK); side(s, 7.7, 7.95, 1.7, 1.75, f * 1.23, DARK); if (firm) s.mark(firm, 8.2, 1.46, f * 1.232, [f, 0, 0], 1.04, INK, { skin: SKIN.decal });
    // Mirrors on their arms, steps, tank, mudguard.
    s.beam([8.95, 2.66, f * 1.18], [9.2, 2.62, f * 1.5], 0.035, 0.035, DARK); s.box(9.12, 1.9, f > 0 ? 1.42 : -1.64, 9.24, 2.6, f > 0 ? 1.64 : -1.42, DARK, SKIN.car); for (const y of [0.42, 0.72]) s.box(7.55, y, f > 0 ? 0.95 : -1.24, 8.0 - y * 0.2, y + 0.05, f > 0 ? 1.24 : -0.95, GREY);
    s.tube([[5.95, 0.82, f * 0.93], [5.96, 0.82, f * 0.93], [7.3, 0.82, f * 0.93], [7.31, 0.82, f * 0.93]], [0.02, 0.33, 0.33, 0.02], SILVER, 14, skin); for (const x of [6.2, 7.05]) s.tube([[x, 0.82, f * 0.93], [x + 0.06, 0.82, f * 0.93]], 0.345, DARK, 14);
    wheel(s, 8.38, f * 1.2, 0.5, 0.32); wheel(s, 5.32, f * 1.2, 0.5, 0.56); s.box(7.78, 0.95, f > 0 ? 0.8 : -1.235, 8.98, 1.08, f > 0 ? 1.235 : -0.8, DARK); s.box(4.72, 1.06, f > 0 ? 0.66 : -1.22, 5.92, 1.12, f > 0 ? 1.22 : -0.66, DARK);
    end(s, 9.435, 0.62, 0.84, f > 0 ? 0.7 : -1.08, f > 0 ? 1.08 : -0.7, 1, [6.4, 5.9, 4.9], SKIN.glow); end(s, 9.436, 0.62, 0.84, f > 0 ? 1.1 : -1.18, f > 0 ? 1.18 : -1.1, 1, [2.4, 0.9, 0.05], SKIN.glow);
    for (const z of [0.35, 0.8]) end(s, 9.12 - (high ? 0.08 : 0.02), top - 0.2, top - 0.12, f * z - 0.07, f * z + 0.07, 1, [2.4, 1.2, 0.25], SKIN.glow);
  }
  s.box(9.0, 0.38, -1.2, 9.43, 0.94, 1.2, high ? c : GREY, skin); s.box(9.28, 1.04, -0.82, 9.345, 1.8, 0.82, DARK, SKIN.ribs); for (const y of [1.18, 1.38, 1.58]) s.box(9.34, y, -0.8, 9.365, y + 0.05, 0.8, SILVER, skin); s.box(9.18, 2.7, -1.02, 9.5, 2.78, 1.02, DARK);
  for (const z of [-0.45, 0.45]) { s.beam([9.36, 1.98, z], [9.27, 2.36, z + 0.42], 0.02, 0.02, DARK); s.box(4.4, 0.82, z - 0.06, 8.9, 1.08, z + 0.06, DARK); } s.block(5.32, 1.08, 0, 1.3, 0.14, 1, GREY); s.tube([[6.78, 0.9, 1.02], [6.78, 3.3, 1.02], [6.66, 3.45, 1.02]], 0.08, SILVER, 8, skin);
  if (beacon) for (const z of [-0.8, 0.8]) s.tube([[8, top, z], [8, top + 0.2, z], [8, top + 0.21, z]], [0.11, 0.1, 0.01], [5, 1.7, 0.08], 8, SKIN.glow);
}
/** Axles, lights and bumper of a trailer; its floor lies at y = 1.5. */
function rear(s, xs = [-5.3, -4.05, -2.8]) {
  for (const x of xs) for (const f of [1, -1]) { wheel(s, x, f * 1.2, 0.48, 0.36); s.box(x - 0.55, 1.02, f > 0 ? 0.8 : -1.22, x + 0.55, 1.07, f > 0 ? 1.22 : -0.8, DARK); }
  for (const z of [-0.48, 0.48]) s.box(-6.2, 1.1, z - 0.07, 6.1, 1.42, z + 0.07, DARK); s.box(-6.3, 0.55, -1.15, -6.2, 0.7, 1.15, GREY); for (const z of [-0.8, 0.8]) s.box(-6.28, 0.6, z - 0.04, -6.18, 1.2, z + 0.04, GREY);
  for (const f of [1, -1]) { end(s, -6.42, 1.12, 1.28, f > 0 ? 0.72 : -1.16, f > 0 ? 1.16 : -0.72, -1, [2.6, 0.06, 0.02], SKIN.glow); for (const x of [-4.6, -1.6, 1.4, 4.2]) side(s, x, x + 0.1, 1.2, 1.26, f * 1.262, [2.4, 1, 0.08], SKIN.glow); s.beam([2.9, 1.1, f * 0.75], [2.9, 0.15, f * 0.75], 0.14, 0.14, GREY); s.block(2.9, 0.08, f * 0.75, 0.3, 0.07, 0.3, GREY); }
  s.box(-6.4, 1.08, -1.2, -6.2, 1.32, 1.2, DARK);
}
/** Kinds of trucks; `box` carries a container (12.19 m, its floor at LIFT.low). */
const TRUCK = {
  box(s, c = [0.25, 0.026, 0.014], firm = 'hagane') { cab(s, c, { firm }); rear(s); for (const x of [-6.25, -2, 2, 5.55]) s.box(x, 1.36, -1.21, x + 0.6, 1.56, 1.21, YELLOW); },
  tanker(s) {
    cab(s, [0.04, 0.15, 0.09], { firm: 'ostrell' }); rear(s); const y = 2.42, R = 1.14, skin = SKIN.car, X = [-6.22, -6.15, -5.95, 5.75, 5.95, 6.02];
    s.tube(X.map((x) => [x, y, 0]), [0.05, 0.75, R, R, 0.75, 0.05], [0.38, 0.39, 0.38], 22, skin); for (const x of [-5.6, -2, 1.7, 5.3]) s.tube([[x, y, 0], [x + 0.09, y, 0]], R + 0.02, SILVER, 22);
    for (const f of [1, -1]) s.band('ostrell', 1, (u, v) => { const a = -0.42 + v * 0.98; return [f * (-3.4 + u * 6.6) - 0.1, y + Math.sin(a) * (R + 0.03), f * Math.cos(a) * (R + 0.03)]; }, [0.05, 0.22, 0.11], 6, SKIN.decal); for (const f of [1, -1]) side(s, -6, 5.8, 1.42, 1.56, f * 0.9, GREY);
    s.box(-5.4, y + R - 0.02, -0.34, 5.2, y + R + 0.05, 0.34, GREY, SKIN.mesh); for (const x of [-3.8, 0, 3.6]) s.tube([[x, y + R, 0], [x, y + R + 0.2, 0], [x, y + R + 0.21, 0]], [0.3, 0.3, 0.02], GREY, 12); for (const x of [-5.4, 5.2]) s.beam([x, y + R, 0.36], [x, y + R + 0.55, 0.36], 0.04, 0.04, YELLOW); s.beam([-5.4, y + R + 0.55, 0.36], [5.2, y + R + 0.55, 0.36], 0.04, 0.04, YELLOW);
    for (const z of [-0.25, 0.25]) s.beam([-6.3, 1.2, z], [-6.05, y + R, z], 0.035, 0.035, GREY); end(s, -6.33, 1.7, 2.1, 0.5, 0.95, -1, ORANGE);
  },
  cold(s) {
    const w = [0.43, 0.43, 0.41], skin = SKIN.car; cab(s, [0.012, 0.012, 0.014], { high: true, firm: 'brunnvik' }); rear(s); s.box(-6.35, 1.42, -1.25, 6, 4.02, 1.25, w, skin, { top: SKIN.car });
    for (const x of [-6.36, 5.9]) for (const f of [1, -1]) s.box(x, 1.4, f > 0 ? 1.15 : -1.27, x + 0.12, 4.04, f > 0 ? 1.27 : -1.15, SILVER); for (const f of [1, -1]) { s.box(-6.35, 3.96, f > 0 ? 1.2 : -1.28, 6, 4.05, f > 0 ? 1.28 : -1.2, SILVER); s.mark('brunnvik', -0.3, 2.86, f * 1.275, [f, 0, 0], 8.4, INK, { skin: SKIN.decal }); side(s, -2.2, 2.6, 0.5, 1.25, f * 1.2, [0.3, 0.3, 0.3]); }
    s.box(6, 2.5, -0.95, 6.5, 3.85, 0.95, [0.5, 0.5, 0.48], SKIN.car); end(s, 6.51, 2.62, 3.2, -0.8, 0.8, 1, DARK, SKIN.ribs); for (const z of [-0.95, -0.35, 0.35, 0.95]) s.beam([-6.4, 1.5, z], [-6.4, 3.95, z], 0.05, 0.05, SILVER); end(s, -6.365, 1.5, 3.95, -0.012, 0.012, -1, DARK);
  },
  coils(s) {
    cab(s, [0.02, 0.05, 0.12], { firm: 'norvant' }); rear(s); s.box(-6.3, 1.4, -1.25, 6.1, 1.56, 1.25, WOOD); s.box(6, 1.5, -1.25, 6.12, 2.9, 1.25, GREY, SKIN.ribs);
    for (const x of [-4.4, -1.4, 1.6, 4.3]) { const r = 0.72; s.tube([[x, 1.62 + r, -0.72], [x, 1.62 + r, -0.72], [x, 1.62 + r, 0.72], [x, 1.62 + r, 0.72], [x, 1.62 + r, 0.5]].map((p, i) => [p[0], p[1], p[2] + i * 0.002]), [0.3, r, r, 0.3, 0.29], [0.33, 0.34, 0.36], 20, SKIN.car); for (const f of [1, -1]) { s.box(x + f * 0.62 - 0.12, 1.56, -0.8, x + f * 0.62 + 0.12, 1.86, 0.8, WOOD); s.beam([x + f * 0.1, 1.6, -1.2], [x + f * 0.1, 1.62 + 2 * r + 0.02, -0.4], 0.04, 0.02, YELLOW); s.beam([x + f * 0.1, 1.6, 1.2], [x + f * 0.1, 1.62 + 2 * r + 0.02, 0.4], 0.04, 0.02, YELLOW); s.beam([x + f * 0.1, 1.64 + 2 * r, -0.4], [x + f * 0.1, 1.64 + 2 * r, 0.4], 0.04, 0.02, YELLOW); } }
  },
};
export const TRUCKS = Object.keys(TRUCK);
export function truckGeometry(kind = 'box') { const s = new Steel(); TRUCK[kind](s); return s.geometry(); }

/** The heavy transporter that carries the name of the container yard: its floor at y = 1.6, long along x, driving toward -x. */
export function transporter(s) {
  s.place(0, 0, 0, Math.PI, () => {
    cab(s, [0.42, 0.22, 0.012], { firm: 'hagane', beacon: true });
    s.box(-6.4, 1.05, -1.5, 6.3, 1.58, 1.5, [0.5, 0.27, 0.015]); for (let k = 0; k < 14; k++) for (const f of [1, -1]) side(s, -6.35 + k * 0.9, -5.9 + k * 0.9, 1.1, 1.52, f * 1.51, k % 2 ? DARK : YELLOW);
    for (let k = 0; k < 8; k++) for (const f of [1, -1]) wheel(s, -5.7 + k * 1.25, f * 1.5, 0.42, 0.34, { seg: 14 });
    for (const f of [1, -1]) { for (const x of [-5.8, 5.6]) s.box(x, 1.5, f > 0 ? 1.2 : -1.5, x + 0.3, 1.75, f > 0 ? 1.5 : -1.2, GREY); end(s, -6.42, 1.15, 1.35, f > 0 ? 1 : -1.4, f > 0 ? 1.4 : -1, -1, [2.6, 0.06, 0.02], SKIN.glow); s.tube([[-6.2, 1.58, f * 1.4], [-6.2, 1.8, f * 1.4], [-6.2, 1.81, f * 1.4]], [0.1, 0.09, 0.01], [5, 1.7, 0.08], 8, SKIN.glow); }
  });
}
