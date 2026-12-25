// The old harbour town and the station: brick houses with shops, the grain silo, the railway bridge over the road and its railcar.
import { Steel } from './build.js';
import { SKIN, wordUv } from './materials.js';
import { BRIDGE } from './plan.js';
import { upperFloors, groundFloor, cornice, plate, dormer, wallAround, reveal } from './facade.js';

const DARK = [0.03, 0.032, 0.036], GREY = [0.2, 0.21, 0.22], IRON = [0.06, 0.1, 0.09], STONE = [0.22, 0.21, 0.19];
const BRICKS = [[0.21, 0.075, 0.05], [0.16, 0.09, 0.062], [0.25, 0.17, 0.11], [0.12, 0.1, 0.09], [0.3, 0.27, 0.22]];
/** Light of the neon signs, brighter than white = lit (materials.js SKIN.text). */
export const NEON = [[2.6, 1.1, 1.6], [1.1, 2.3, 2.6], [2.6, 1.5, 1.05], [1.4, 2.6, 1.3], [2.6, 2.2, 1.4]];

/** One house, front toward +z, w along x. h: plan.js houses. */
export function house(s, h, i) {
  const { w, d, floors, flat, shop } = h, a = w / 2, b = d / 2, brick = BRICKS[h.tone], top = 3.6 + (floors - 1) * 3.3, neon = NEON[i % 5];
  const trim = [[0.26, 0.245, 0.21], [0.2, 0.19, 0.17], [0.3, 0.28, 0.24]][i % 3], all = floors - 1, style = [0, 3, 1, 2][i % 4];
  // The street side in full depth, the two ends with windows, the back drawn (materials.js SKIN.house).
  groundFloor(s, { x0: -a, x1: a, z: b, brick, trim, shop, seed: i });
  upperFloors(s, { x0: -a, x1: a, base: 3.6, floors: all, z: b, brick, trim, style, seed: i });
  for (const f of [1, -1]) s.place(0, 0, 0, f * Math.PI / 2, () => { s.quad([-b, 0, a], [b, 0, a], [b, 3.6, a], [-b, 3.6, a], brick, SKIN.brick); plate(s, -b, 0, b, 0.55, a, a + 0.07, STONE, SKIN.stone); plate(s, -b, 3.46, b, 3.66, a, a + 0.1, trim, SKIN.stone); upperFloors(s, { x0: -b, x1: b, base: 3.6, floors: all, z: a, brick, trim, style: -1, seed: i + 7 * f + 8 }); });
  s.quad([a, 0, -b], [-a, 0, -b], [-a, 3.6, -b], [a, 3.6, -b], brick, SKIN.brick); s.quad([a, 3.6, -b], [-a, 3.6, -b], [-a, top, -b], [a, top, -b], brick, SKIN.house);
  if (h.sign >= 0) {
    const u = Math.min(w - 2, 8.5), y = top + (flat ? 1.7 : -0.1); // above the windows
    s.box(-u / 2 - 0.2, y - 0.62, b + 0.3, u / 2 + 0.2, y + 0.62, b + 0.46, DARK); for (const o of [-u / 2 + 0.3, u / 2 - 0.3]) for (const e of [-0.4, 0.4]) s.beam([o, y + e, b], [o, y + e, b + 0.3], 0.07, 0.07, IRON); s.sign(h.sign, 0, y, b + 0.48, [1, 0, 0], u, neon, 1.15);
    // A box sign standing out over the pavement, with a frame of neon.
    const x = (i % 4 < 2 ? 1 : -1) * (a - 0.8), t = neon.map((v) => v * 1.3), y0 = 5.6, y1 = Math.min(top - 0.3, 9.4);
    if (y1 > y0 + 1.4) { s.box(x - 0.16, y0, b + 0.35, x + 0.16, y1, b + 1.75, DARK); for (const f of [1, -1]) { const [u0, v0, u1, v1] = wordUv(h.sign), X = x + f * 0.19, z0 = b + 1.05 + f * 0.36, z1 = b + 1.05 - f * 0.36, e = (y1 - y0) * 0.08; s.quad([X, y0 + e, z0], [X, y0 + e, z1], [X, y1 - e, z1], [X, y1 - e, z0], neon, SKIN.text, [u1, v0, u1, v1, u0, v1, u0, v0]); } s.beam([x, y1 - 0.3, b], [x, y1 - 0.3, b + 0.5], 0.08, 0.08, GREY); for (const e of [-0.18, 0.18]) { for (const z of [0.42, 1.68]) s.box(x + e - 0.03, y0 + 0.08, b + z - 0.04, x + e + 0.03, y1 - 0.08, b + z + 0.04, t, SKIN.glow); for (const yy of [y0 + 0.08, y1 - 0.12]) s.box(x + e - 0.03, yy, b + 0.42, x + e + 0.03, yy + 0.06, b + 1.68, t, SKIN.glow); } }
  }
  if (flat) {
    for (const [x0, z0, x1, z1] of [[-a, b - 0.3, a, b], [-a, -b, a, -b + 0.3], [-a, -b, -a + 0.3, b], [a - 0.3, -b, a, b]]) s.box(x0, top, z0, x1, top + 0.95, z1, brick, SKIN.brick, { top: SKIN.stone });
    cornice(s, -a, a, top - 0.05, b, trim, { out: 0.6 }); plate(s, -a - 0.08, top + 0.95, a + 0.08, top + 1.08, b - 0.36, b + 0.08, trim, SKIN.stone);
    s.quad([-a, top + 0.05, b], [a, top + 0.05, b], [a, top + 0.05, -b], [-a, top + 0.05, -b], DARK, SKIN.stone);
    const x = a * 0.45; for (const [u, v] of [[-0.8, -0.8], [0.8, -0.8], [0.8, 0.8], [-0.8, 0.8]]) s.beam([x + u, top, v - 1], [x + u, top + 2.2, v - 1], 0.12, 0.12, IRON);
    s.beam([x - 0.8, top + 0.3, -1.8], [x + 0.8, top + 2, -1.8], 0.06, 0.06, IRON); s.beam([x - 0.8, top + 0.3, -0.2], [x + 0.8, top + 2, -0.2], 0.06, 0.06, IRON);
    s.tube([[x, top + 2.2, -1], [x, top + 4.4, -1], [x, top + 5, -1]], [1.25, 1.25, 0.05], [0.14, 0.09, 0.05], 12); for (const y of [2.5, 3.2, 3.9]) s.tube([[x, top + y, -1], [x, top + y + 0.08, -1]], 1.28, IRON, 12); // water tank
    s.block(-a * 0.15, top, -b * 0.45, 3, 2.6, 2.6, brick, SKIN.brick, { top: SKIN.stone }); plate(s, -a * 0.15 - 0.45, top + 0.1, -a * 0.15 + 0.45, top + 2.1, -b * 0.45 + 1.3, -b * 0.45 + 1.36, IRON); // head of the stairs
    for (let k = 0; k < 3; k++) { s.block(-a * 0.6 + k * 1.7, top + 0.2, b * 0.25, 1.2, 1, 0.9, GREY, SKIN.ribs); s.tube([[-a * 0.6 + k * 1.7, top + 1.2, b * 0.25], [-a * 0.6 + k * 1.7, top + 1.3, b * 0.25]], 0.36, DARK, 10); }
    s.tube([[-a * 0.75, top, -b * 0.2], [-a * 0.75, top + 2.8, -b * 0.2], [-a * 0.75 + 0.3, top + 3, -b * 0.2]], 0.16, GREY, 8); s.beam([a * 0.8, top, b * 0.3], [a * 0.8, top + 4.6, b * 0.3], 0.05, 0.05, IRON); for (const y of [3.2, 3.7, 4.2]) s.beam([a * 0.8 - 0.7, top + y, b * 0.3], [a * 0.8 + 0.7, top + y, b * 0.3], 0.03, 0.03, IRON);
  } else {
    const r = top + d * 0.36, roof = [0.075, 0.07, 0.075], rise = (r - top) / b, e = b + 0.55, low = top - 0.55 * rise + 0.12;
    cornice(s, -a, a, top - 0.72, b, trim, { out: 0.36, teeth: 0.9 });
    for (const f of [1, -1]) { // the slopes with their thickness, gutter and drip edge
      const q = (p) => (f > 0 ? p : p.map(([x, y, z]) => [-x, y, -z]));
      s.quad(...q([[-a - 0.35, low, e], [a + 0.35, low, e], [a + 0.35, r + 0.12, 0], [-a - 0.35, r + 0.12, 0]]), roof, SKIN.ribs); s.quad(...q([[a + 0.35, low - 0.16, e], [-a - 0.35, low - 0.16, e], [-a - 0.35, r - 0.06, 0], [a + 0.35, r - 0.06, 0]]), [0.05, 0.045, 0.04]);
      s.quad(...q([[-a - 0.35, low - 0.16, e], [a + 0.35, low - 0.16, e], [a + 0.35, low, e], [-a - 0.35, low, e]]), trim); s.tube(q([[-a - 0.35, low - 0.08, e + 0.09], [a + 0.35, low - 0.08, e + 0.09]]), 0.1, IRON, 7);
      for (const x of [-a - 0.35, a + 0.35]) { const p = [[x, low - 0.16, f * e], [x, r - 0.06, 0], [x, r + 0.12, 0], [x, low, f * e]]; s.quad(...(x * f > 0 ? p : [p[1], p[0], p[3], p[2]]), trim); }
    }
    s.quad([a, top, b], [a, top, -b], [a, r - 0.05, 0], [a, r - 0.05, 0], brick, SKIN.brick); s.quad([-a, top, -b], [-a, top, b], [-a, r - 0.05, 0], [-a, r - 0.05, 0], brick, SKIN.brick);
    const m = Math.max(1, Math.round(w / 6)); for (let k = 0; k < m; k++) dormer(s, ((k + 0.5) / m - 0.5) * (w - 2), top + 1.1 * rise + 0.12, b - 1.1, rise, ((i * 7 + k * 3) % 10) / 10, [0.14, 0.13, 0.12]);
    for (const x of [a * 0.62, -a * 0.7]) { s.block(x, r - 1.4, -b * 0.25, 1.1, 2.9, 0.8, brick, SKIN.brick, { top: SKIN.stone }); s.block(x, r + 1.5, -b * 0.25, 1.35, 0.18, 1.05, trim, SKIN.stone); for (const o of [-0.28, 0.28]) s.tube([[x + o, r + 1.68, -b * 0.25], [x + o, r + 2.2, -b * 0.25]], [0.17, 0.13], [0.2, 0.08, 0.045], 8); }
  }
  for (const x of [a - 0.12, -a + 0.12]) { s.tube([[x, 0.3, b + 0.24], [x, top - 0.4, b + 0.24], [x, top - 0.05, b + (flat ? 0.24 : 0.5)]], 0.07, IRON, 7); for (let y = 1.5; y < top; y += 2.2) s.box(x - 0.11, y, b, x + 0.11, y + 0.07, b + 0.32, IRON); }
}

/** Grain silo, long along x, its name toward +z. */
export function siloGeometry(glows, at) {
  const s = new Steel(), c = [0.4, 0.385, 0.35], R = 5.4, H = 34;
  for (let i = 0; i < 4; i++) for (const z of [-5.3, 5.3]) s.tube([[-16.2 + i * 10.8, 0, z], [-16.2 + i * 10.8, H, z], [-16.2 + i * 10.8, H + 0.6, z]], [R, R, 0.1], c, 18, SKIN.stone);
  s.box(-22, H, -4, 22, H + 5, 4, [0.3, 0.3, 0.28], SKIN.windows); s.box(-22.4, H + 5, -4.4, 22.4, H + 5.5, 4.4, GREY);
  s.box(19, 0, -5, 25, H + 14, 5, c, SKIN.stone); s.box(18.6, H + 14, -5.4, 25.4, H + 14.6, 5.4, GREY); s.beam([-20, 3, 11], [19, H + 9, 3], 1.8, 2, [0.2, 0.24, 0.23], SKIN.ribs); // conveyor
  s.box(-20, H - 9.4, 10.9, 14, H - 4.4, 11.2, DARK); s.sign(24, -3, H - 6.9, 11.25, [1, 0, 0], 32, [2.4, 2, 1.5], 4.4);
  s.box(-20, H - 9.4, -11.2, 14, H - 4.4, -10.9, DARK); s.sign(24, -3, H - 6.9, -11.25, [-1, 0, 0], 32, [2.4, 2, 1.5], 4.4);
  for (let y = 4; y < H; y += 6) glows.push(at({ x: 22, y, z: 5.4, color: [1, 0.7, 0.35], size: 0.6 }));
  for (const x of [-21, 22]) glows.push(at({ x, y: x > 0 ? H + 16 : H + 6.6, z: 0, color: [1.6, 0.06, 0.02], size: 1.5, blink: 1 }));
  return s.geometry();
}

/** The bridge along +x (0 = above the road) with its station at the end, and piers (plan.js piers). */
export function bridgeGeometry(piers, glows, at) {
  const s = new Steel(), { y, station, half, to } = BRIDGE, x0 = station - half, x1 = station + half, iron = [0.05, 0.12, 0.1], low = y - 1.4;
  for (const z of [-2.3, 2.3]) s.box(x1 - 4, low, z - 0.2, to + 60, y + 0.9, z + 0.2, iron);
  s.box(x1 - 4, low + 0.3, -2.2, to + 60, y - 0.1, 2.2, DARK); for (const z of [-0.72, 0.72]) s.box(x0 + 4, y - 0.1, z - 0.05, to + 60, y + 0.05, z + 0.05, [0.3, 0.26, 0.23]);
  // Lattice over the road, plate girders with ribs elsewhere.
  for (const z of [-2.5, 2.5]) { s.beam([-22, y + 5, z], [22, y + 5, z], 0.4, 0.5, iron); for (let k = 0; k < 8; k++) { const a = -22 + k * 5.5, b = a + 5.5; s.beam([a, k % 2 ? y + 5 : y, z], [b, k % 2 ? y : y + 5, z], 0.34, 0.34, iron); s.beam([b, y, z], [b, y + 5, z], 0.24, 0.24, iron); } s.beam([-22, y, z], [-22, y + 5, z], 0.4, 0.4, iron); }
  for (let k = 0; k <= 8; k++) s.beam([-22 + k * 5.5, y + 5, -2.5], [-22 + k * 5.5, y + 5, 2.5], 0.24, 0.24, iron);
  for (let x = x1; x < 330; x += 3.2) for (const z of [-2.55, 2.55]) s.box(x - 0.06, low, Math.min(z, z * 0.95), x + 0.06, y + 0.9, Math.max(z, z * 0.95), iron);
  // Clearance board above the road.
  for (const z of [-2.55, 2.55]) for (let k = -5; k < 5; k++) s.box(k * 1.4, low - 0.02, Math.min(z, z * 1.02), k * 1.4 + 1.4, low + 0.55, Math.max(z, z * 1.02), k % 2 ? DARK : [0.62, 0.36, 0.02]);
  for (const p of piers) { s.box(p.v - 0.9, 0, -2.7, p.v + 0.9, low - 0.6, 2.7, [0.25, 0.16, 0.11], SKIN.brick); s.box(p.v - 1.2, low - 0.6, -3, p.v + 1.2, low, 3, STONE, SKIN.stone); s.box(p.v - 1.2, 0, -3, p.v + 1.2, 0.8, 3, STONE, SKIN.stone); }
  // Station: a brick hall on tall arches, open toward the bridge.
  const w = 7.4, brick = BRICKS[0], eave = y + 6;
  for (const f of [1, -1]) {
    const q = (a, b, y0, y1, o, c, skin) => (f > 0 ? s.quad([a, y0, w + o], [b, y0, w + o], [b, y1, w + o], [a, y1, w + o], c, skin) : s.quad([b, y0, -w - o], [a, y0, -w - o], [a, y1, -w - o], [b, y1, -w - o], c, skin));
    s.place(x0 + half, 0, 0, f > 0 ? 0 : Math.PI, () => {
      const holes = []; for (let k = 0; k < 9; k++) {
        const x = -half + (k + 0.5) * (2 * half / 9), lit = k % 3 === 1, h = [x - 2, 0.6, x + 2, 4.7], u = [x - 2.1, y + 1.2, x + 2.1, y + 4.4]; holes.push(h, u);
        reveal(s, h, w, 0.7, brick, SKIN.brick); s.quad([h[0], h[1], w - 0.7], [h[2], h[1], w - 0.7], [h[2], h[3], w - 0.7], [h[0], h[3], w - 0.7], lit ? [0.9, 0.62, 0.34] : [0.04, 0.05, 0.05], lit ? SKIN.shop : SKIN.paint, [-2, -2, 2, -2, 2, 2, -2, 2]); for (let j = 0; j < 4; j++) plate(s, h[0] + j * 1.31, 0.6, h[0] + j * 1.31 + 0.08, 4.7, w - 0.7, w - 0.6, DARK); plate(s, h[0], 3.4, h[2], 3.5, w - 0.7, w - 0.6, DARK);
        reveal(s, u, w, 0.35, brick, SKIN.brick); s.quad([u[0], u[1], w - 0.35], [u[2], u[1], w - 0.35], [u[2], u[3], w - 0.35], [u[0], u[3], w - 0.35], [1.15, 0.85, 0.5], SKIN.shop, [-2.1, -1.1, 2.1, -1.1, 2.1, 1.1, -2.1, 1.1]); for (let j = 0; j < 5; j++) plate(s, u[0] + j * 1.03, u[1], u[0] + j * 1.03 + 0.08, u[3], w - 0.35, w - 0.25, DARK); plate(s, u[0], u[1] + 2.2, u[2], u[1] + 2.3, w - 0.35, w - 0.25, DARK);
        plate(s, x - 2.3, 4.7, x + 2.3, 5.05, w, w + 0.14, STONE, SKIN.stone); plate(s, x - 0.25, 4.62, x + 0.25, 5.2, w, w + 0.24, STONE, SKIN.stone); plate(s, x - 2.3, u[1] - 0.16, x + 2.3, u[1], w, w + 0.2, STONE, SKIN.stone); plate(s, x - 2.3, u[3], x + 2.3, u[3] + 0.24, w, w + 0.12, STONE, SKIN.stone);
      }
      wallAround(s, -half, half, 0, eave, w, holes, brick, SKIN.brick);
      for (let k = 0; k <= 9; k++) { const x = Math.min(half - 0.4, Math.max(-half + 0.4, -half + k * (2 * half / 9))); plate(s, x - 0.4, 0, x + 0.4, eave - 0.3, w, w + 0.3, brick, SKIN.brick); plate(s, x - 0.52, 0, x + 0.52, 0.9, w, w + 0.42, STONE, SKIN.stone); s.beam([x, eave - 1, w + 0.2], [x, eave - 0.24, w + 0.85], 0.16, 0.16, IRON); }
      s.tube([[-half - 0.8, eave - 0.24, w + 0.95], [half + 3, eave - 0.24, w + 0.95]], 0.13, IRON, 7);
    });
    q(x1, x0, y, eave, -0.4, [0.3, 0.28, 0.24], SKIN.paint);
    s.box(x0, y - 0.6, Math.min(f * w, f * (w + 0.25)), x1, y - 0.2, Math.max(f * w, f * (w + 0.25)), STONE, SKIN.stone);
    s.quad(...(f > 0 ? [[x0 - 0.8, eave - 0.2, w + 0.9], [x1 + 3, eave - 0.2, w + 0.9], [x1 + 3, eave + 3.4, 0], [x0 - 0.8, eave + 3.4, 0]] : [[x1 + 3, eave - 0.2, -w - 0.9], [x0 - 0.8, eave - 0.2, -w - 0.9], [x0 - 0.8, eave + 3.4, 0], [x1 + 3, eave + 3.4, 0]]), [0.07, 0.1, 0.095], SKIN.ribs);
    s.sign(25, x0 + half, y + 5.3, f * (w + 0.34), [f, 0, 0], 22, [2.6, 2.3, 1.7], 1.2);
  }
  s.quad([x0, 0, -w], [x0, 0, w], [x0, eave, w], [x0, eave, -w], brick, SKIN.house); s.quad([x1, 0, w], [x1, 0, -w], [x1, low, -w], [x1, low, w], brick, SKIN.brick);
  s.box(x0, low, -w + 0.4, x1, low + 0.3, w - 0.4, DARK); for (let k = 0; k < 8; k++) { const x = x0 + 4 + k * 7.4; s.box(x - 1.4, eave - 0.7, -0.12, x + 1.4, eave - 0.55, 0.12, [2.4, 2.1, 1.6], SKIN.glow); }
  for (let v = -40; v < 330; v += 26) glows.push(at({ x: v, y: y + 1.6, z: 2.6, color: [1, 0.72, 0.4], size: 0.5 }));
  glows.push(at({ x: -24, y: y + 3.4, z: -3, color: [0.1, 1.6, 0.5], size: 0.9 }), at({ x: 24, y: y + 3.4, z: 3, color: [1.8, 0.08, 0.03], size: 0.9 }));
  return s.geometry();
}

/** The railcar, its middle at 0, on rails at y = 0, windows lit. */
export function railcarGeometry() {
  const s = new Steel(), { cars, pitch } = BRIDGE, red = [0.36, 0.035, 0.02], cream = [0.6, 0.56, 0.45], L = 8.1;
  for (let c = 0; c < cars; c++) {
    const m = (c - (cars - 1) / 2) * pitch;
    s.box(m - L, 0.55, -1.42, m + L, 1.55, 1.42, red); s.box(m - L, 1.55, -1.42, m + L, 2.75, 1.42, cream); s.box(m - L, 2.75, -1.42, m + L, 3.35, 1.42, red); s.box(m - L + 0.2, 3.35, -1.1, m + L - 0.2, 3.6, 1.1, GREY);
    for (const z of [-1, 1]) for (let k = 0; k < 9; k++) { const x = m - L + 1.3 + k * 1.7, d = k % 4 === 1, q = [[x - 0.6, d ? 0.75 : 1.65, z * 1.44], [x + 0.6, d ? 0.75 : 1.65, z * 1.44], [x + 0.6, 2.65, z * 1.44], [x - 0.6, 2.65, z * 1.44]]; s.quad(...(z > 0 ? q : [q[1], q[0], q[3], q[2]]), d ? [0.9, 0.75, 0.5] : [2.1, 1.65, 1.05], SKIN.glow); }
    for (const x of [-5.6, -3.8, 3.8, 5.6]) for (const z of [-0.72, 0.72]) s.tube([[m + x, 0.45, z - 0.06], [m + x, 0.45, z + 0.06]], 0.44, DARK, 10);
  }
  const e = (cars * pitch) / 2 - 0.38;
  for (const f of [1, -1]) { const q = [[f * e, 1.7, f * 1], [f * e, 1.7, -f * 1], [f * e, 2.6, -f * 1], [f * e, 2.6, f * 1]]; s.quad(...q, [1.4, 1.1, 0.7], SKIN.glow); for (const z of [-0.9, 0.9]) { const p = [[f * e, 0.85, z + f * 0.14], [f * e, 0.85, z - f * 0.14], [f * e, 1.12, z - f * 0.14], [f * e, 1.12, z + f * 0.14]]; s.quad(...p, [5, 4.6, 3.6], SKIN.glow); } }
  return s.geometry();
}

/** Lamps on ropes across the street. lines { a, b }: their ends. */
export function lanternGeometry(lines, glows) {
  const s = new Steel();
  for (const [n, { a, b }] of lines.entries()) {
    const at = (t) => [a[0] + (b[0] - a[0]) * t, 8.4 - 5.6 * t * (1 - t), a[1] + (b[1] - a[1]) * t], p = [];
    for (let i = 0; i <= 12; i++) p.push(at(i / 12));
    s.tube(p, 0.025, DARK, 4);
    for (let i = 1; i < 12; i++) { const [x, y, z] = at(i / 12), c = (i + n) % 3 === 0 ? [2.4, 0.5, 0.25] : [2.2, 1.4, 0.6]; s.tube([[x, y - 0.5, z], [x, y - 0.42, z], [x, y - 0.12, z], [x, y - 0.04, z]], [0.07, 0.17, 0.17, 0.07], c, 8, SKIN.glow); glows.push({ x, y: y - 0.27, z, color: c.map((v) => v * 0.2), size: 0.6 }); }
  }
  return s.geometry();
}
