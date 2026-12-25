// The old harbour town and the station: brick houses with shops, the grain silo, the railway bridge over the road and its railcar.
import { Steel } from './build.js';
import { SKIN } from './materials.js';
import { markShape } from './brands.js';
import { BRIDGE } from './plan.js';
import { upperFloors, groundFloor, cornice, plate, dormer, wallAround, reveal, gables, lantern, scroll } from './facade.js';

const DARK = [0.03, 0.032, 0.036], GREY = [0.2, 0.21, 0.22], IRON = [0.06, 0.1, 0.09], STONE = [0.22, 0.21, 0.19];
const BRICKS = [[0.21, 0.075, 0.05], [0.16, 0.09, 0.062], [0.25, 0.17, 0.11], [0.12, 0.1, 0.09], [0.3, 0.27, 0.22]];
/** Lime plaster over the brick, faded by salt and sun. */
const PLASTER = [[0.4, 0.25, 0.1], [0.38, 0.19, 0.13], [0.15, 0.2, 0.22], [0.42, 0.37, 0.27], [0.18, 0.21, 0.14]], TILES = [[0.15, 0.05, 0.03], [0.075, 0.07, 0.075], [0.11, 0.05, 0.035]];
const POLE = 1.6; // how far a sign stands out over the pavement

/**
 * One house, front toward +z, w along x. h: plan.js houses. glow(x, y, z, size): a lamp of it is seen from afar.
 */
export function house(s, h, i, glow = () => {}) {
  const { w, d, floors, flat, shop } = h, a = w / 2, b = d / 2, plaster = i % 5 === 1 || i % 5 === 3 || i % 7 === 6, brick = plaster ? PLASTER[(i * 3) % 5] : BRICKS[h.tone], skin = plaster ? SKIN.stone : SKIN.brick, top = 3.6 + (floors - 1) * 3.3, roof = TILES[i % 3];
  const trim = [[0.26, 0.245, 0.21], [0.2, 0.19, 0.17], [0.3, 0.28, 0.24]][i % 3], all = floors - 1, style = flat ? [2, 3, 2, -1][i % 4] : [0, 3, 1, 3][i % 4], named = h.sign >= 0;
  // The street side in full depth, the two ends with windows or an old painting, the back drawn (materials.js SKIN.house).
  groundFloor(s, { x0: -a, x1: a, z: b, brick, trim, shop, seed: i, named, wall: skin });
  upperFloors(s, { x0: -a, x1: a, base: 3.6, floors: all, z: b, brick, trim, style, seed: i, skin });
  for (const f of [1, -1]) s.place(0, 0, 0, f * Math.PI / 2, () => {
    s.quad([-b, 0, a], [b, 0, a], [b, 3.6, a], [-b, 3.6, a], brick, skin); plate(s, -b, 0, b, 0.55, a, a + 0.07, STONE, SKIN.stone); plate(s, -b, 3.46, b, 3.66, a, a + 0.1, trim, SKIN.stone);
    if (f !== h.side) { upperFloors(s, { x0: -b, x1: b, base: 3.6, floors: all, z: a, brick, trim, style: -1, seed: i + 7 * f + 8, skin }); return; }
    s.quad([-b, 3.6, a], [b, 3.6, a], [b, top, a], [-b, top, a], brick, skin); const high = Math.min((top - h.free) * 0.92, (d - 1) / 1.2, 7.5); s.mark(`wall${h.wall}`, 0, top - 0.25 - high / 2, a + 0.03, [1, 0, 0], high * 1.2, [1, 1, 1], { skin: SKIN.wall });
  });
  s.quad([a, 0, -b], [-a, 0, -b], [-a, 3.6, -b], [a, 3.6, -b], brick, SKIN.brick); s.quad([a, 3.6, -b], [-a, 3.6, -b], [-a, top, -b], [a, top, -b], brick, SKIN.house);
  if (named) {
    // The board over the shop window under small lamps on bent arms.
    const u = Math.min(w - 1.2, 6.2), t = u / markShape(`shop${h.sign}`), y = 3.3; s.box(-u / 2, y - t / 2, b + 0.2, u / 2, y + t / 2, b + 0.33, [0.05, 0.035, 0.025]); s.mark(`shop${h.sign}`, 0, y, b + 0.345, [1, 0, 0], u, [1.22, 1.16, 1.05]);
    for (const x of [-u * 0.3, u * 0.3]) { s.tube([[x, y + t / 2 + 0.1, b + 0.2], [x, y + t / 2 + 0.42, b + 0.45], [x, y + t / 2 + 0.36, b + 0.75], [x, y + t / 2 + 0.24, b + 0.78]], 0.022, IRON, 5); s.tube([[x, y + t / 2 + 0.26, b + 0.79], [x, y + t / 2 + 0.12, b + 0.8]], [0.05, 0.16], IRON, 8); s.block(x, y + t / 2 + 0.08, b + 0.8, 0.12, 0.05, 0.12, [4.6, 2.6, 1.1], SKIN.glow); }
    // The painted board on its iron arm.
    const x = (i % 4 < 2 ? 1 : -1) * (a - 0.7), Y = 6.35, e = b + 0.95; s.beam([x, Y, b], [x, Y, b + POLE + 0.15], 0.06, 0.06, IRON); s.beam([x, Y - 1.1, b + 0.02], [x, Y + 0.45, b + 0.02], 0.07, 0.04, IRON); s.tube([[x, Y - 1, b + 0.03], [x, Y - 0.85, b + 0.16], [x, Y - 0.4, b + 0.24], [x, Y - 0.03, b + 0.42]], 0.025, IRON, 5);
    scroll(s, [x, Y + 0.02, b + 0.3], [0, 0, 1], 0.17, 1.3); scroll(s, [x, Y + 0.02, b + 0.85], [0, 0, -1], 0.12, 1.2); s.tube([[x, Y, b + POLE + 0.12], [x, Y + 0.05, b + POLE + 0.24], [x, Y + 0.14, b + POLE + 0.2]], 0.02, IRON, 4);
    for (const o of [-0.38, 0.38]) s.beam([x, Y, e + o], [x, Y - 0.2, e + o], 0.02, 0.02, IRON);
    for (const f of [1, -1]) s.mark(`arm${h.sign}`, x + f * 0.035, Y - 0.82, e, [0, 0, -f], 1.3, [1.18, 1.12, 1]);
  }
  // Lanterns beside the doors.
  for (const x of shop ? [-a + 0.28, a - 0.28] : [((i % 3) - 1) * a * 0.5]) { const y = 2.95, z = b + 0.62; s.beam([x, y + 0.02, b], [x, y + 0.02, z], 0.035, 0.035, IRON); s.tube([[x, y - 0.5, b + 0.03], [x, y - 0.36, b + 0.2], [x, y - 0.05, b + 0.36]], 0.018, IRON, 4); lantern(s, x, y, z, 0.62); glow(x, y - 0.38, z, 0.7); }
  if (flat) gables(s, { x0: -a, x1: a, y: top, z: b, z1: -b, brick, trim, roof, skin, seed: i });
  else {
    const r = top + d * 0.36, rise = (r - top) / b, e = b + 0.55, low = top - 0.55 * rise + 0.12;
    cornice(s, -a, a, top - 0.72, b, trim, { out: 0.36, teeth: 0.9 });
    for (const f of [1, -1]) { // the slopes with their thickness, gutter and drip edge
      const q = (p) => (f > 0 ? p : p.map(([x, y, z]) => [-x, y, -z]));
      s.quad(...q([[-a - 0.2, low, e], [a + 0.2, low, e], [a + 0.2, r + 0.12, 0], [-a - 0.2, r + 0.12, 0]]), roof, SKIN.ribs); s.quad(...q([[a + 0.2, low - 0.16, e], [-a - 0.2, low - 0.16, e], [-a - 0.2, r - 0.06, 0], [a + 0.2, r - 0.06, 0]]), [0.05, 0.045, 0.04]);
      s.quad(...q([[-a - 0.2, low - 0.16, e], [a + 0.2, low - 0.16, e], [a + 0.2, low, e], [-a - 0.2, low, e]]), trim); s.tube(q([[-a - 0.2, low - 0.08, e + 0.09], [a + 0.2, low - 0.08, e + 0.09]]), 0.1, IRON, 7);
      for (const x of [-a - 0.2, a + 0.2]) { const p = [[x, low - 0.16, f * e], [x, r - 0.06, 0], [x, r + 0.12, 0], [x, low, f * e]]; s.quad(...(x * f > 0 ? p : [p[1], p[0], p[3], p[2]]), trim); }
    }
    s.quad([a, top, b], [a, top, -b], [a, r - 0.05, 0], [a, r - 0.05, 0], brick, skin); s.quad([-a, top, -b], [-a, top, b], [-a, r - 0.05, 0], [-a, r - 0.05, 0], brick, skin);
    const m = Math.max(1, Math.round(w / 6)); for (let k = 0; k < m; k++) dormer(s, ((k + 0.5) / m - 0.5) * (w - 2), top + 1.1 * rise + 0.12, b - 1.1, rise, ((i * 7 + k * 3) % 10) / 10, [0.14, 0.13, 0.12]);
  }
  const r = flat ? top + 2.6 : top + d * 0.36; for (const x of [a * 0.62, -a * 0.7]) { s.block(x, r - 2.6, -b * 0.35, 1.1, 4.3, 0.8, BRICKS[0], SKIN.brick, { top: SKIN.stone }); s.block(x, r + 1.7, -b * 0.35, 1.35, 0.18, 1.05, trim, SKIN.stone); for (const o of [-0.28, 0.28]) s.tube([[x + o, r + 1.88, -b * 0.35], [x + o, r + 2.4, -b * 0.35]], [0.17, 0.13], [0.2, 0.08, 0.045], 8); }
  for (const x of [a - 0.12, -a + 0.12]) { s.tube([[x, 0.3, b + 0.24], [x, top - 0.4, b + 0.24], [x, top - 0.05, b + (flat ? 0.24 : 0.5)]], 0.07, IRON, 7); for (let y = 1.5; y < top; y += 2.2) s.box(x - 0.11, y, b, x + 0.11, y + 0.07, b + 0.32, IRON); }
}

/** Grain silo, long along x, its name toward +z. */
export function siloGeometry(glows, at) {
  const s = new Steel(), c = [0.4, 0.385, 0.35], R = 5.4, H = 34;
  for (let i = 0; i < 4; i++) for (const z of [-5.3, 5.3]) s.tube([[-16.2 + i * 10.8, 0, z], [-16.2 + i * 10.8, H, z], [-16.2 + i * 10.8, H + 0.6, z]], [R, R, 0.1], c, 18, SKIN.stone);
  s.box(-22, H, -4, 22, H + 5, 4, [0.3, 0.3, 0.28], SKIN.windows); s.box(-22.4, H + 5, -4.4, 22.4, H + 5.5, 4.4, GREY);
  s.box(19, 0, -5, 25, H + 14, 5, c, SKIN.stone); s.box(18.6, H + 14, -5.4, 25.4, H + 14.6, 5.4, GREY); s.beam([-20, 3, 11], [19, H + 9, 3], 1.8, 2, [0.2, 0.24, 0.23], SKIN.ribs); // conveyor
  for (const f of [1, -1]) { s.box(-20, H - 9.8, Math.min(f * 10.9, f * 11.2), 14, H - 2.4, Math.max(f * 10.9, f * 11.2), [0.5, 0.46, 0.37], SKIN.stone); s.mark('grain', -3, H - 6.1, f * 11.25, [f, 0, 0], 32, [1.12, 1.1, 1.05]); for (let x = -17; x < 14; x += 7) { s.beam([x, H - 2.4, f * 11.1], [x, H - 1.6, f * 12.9], 0.1, 0.1, GREY); s.block(x, H - 1.9, f * 12.9, 0.9, 0.3, 0.5, [3.4, 2.6, 1.5], SKIN.glow); } }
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
    s.box(x0 + half - 4.2, y + 4.6, Math.min(f * (w + 0.3), f * (w + 0.42)), x0 + half + 4.2, y + 6.2, Math.max(f * (w + 0.3), f * (w + 0.42)), DARK); s.mark('rail', x0 + half, y + 5.4, f * (w + 0.44), [f, 0, 0], 8, [1.3, 1.3, 1.25]);
  }
  s.quad([x0, 0, -w], [x0, 0, w], [x0, eave, w], [x0, eave, -w], brick, SKIN.house); s.quad([x1, 0, w], [x1, 0, -w], [x1, low, -w], [x1, low, w], brick, SKIN.brick);
  s.box(x0, low, -w + 0.4, x1, low + 0.3, w - 0.4, DARK); for (let k = 0; k < 8; k++) { const x = x0 + 4 + k * 7.4; s.box(x - 1.4, eave - 0.7, -0.12, x + 1.4, eave - 0.55, 0.12, [2.4, 2.1, 1.6], SKIN.glow); }
  for (let v = -40; v < 330; v += 26) glows.push(at({ x: v, y: y + 1.6, z: 2.6, color: [1, 0.72, 0.4], size: 0.5 }));
  glows.push(at({ x: -24, y: y + 3.4, z: -3, color: [0.1, 1.6, 0.5], size: 0.9 }), at({ x: 24, y: y + 3.4, z: 3, color: [1.8, 0.08, 0.03], size: 0.9 }));
  return s.geometry();
}

/** Where the lanterns of a rope of this length hang (x along it, y below its ends). */
const SAG = 0.95, HANG = 0.32, sagAt = (t) => -4 * SAG * t * (1 - t);
export const lanternsOf = (long) => { const n = Math.max(3, Math.round(long / 4.6)); return Array.from({ length: n }, (_, i) => { const t = (i + 1) / (n + 1); return { x: t * long, y: sagAt(t) - HANG }; }); };
/** One rope with its lanterns, from the origin along +x; it swings around that line. */
export function lanternGeometry(long) {
  const s = new Steel(), p = []; for (let i = 0; i <= 16; i++) p.push([long * i / 16, sagAt(i / 16), 0]);
  s.tube(p, 0.024, [0.07, 0.055, 0.04], 4); for (const { x, y } of lanternsOf(long)) { s.beam([x, y + HANG, 0], [x, y, 0], 0.016, 0.016, IRON); lantern(s, x, y, 0, 1.15); }
  return s.geometry();
}
/** What holds the ropes: an iron plate on a house, or a post where there is none. list { x, z, y, post } */
export function ropeEnds(list) {
  const s = new Steel();
  for (const { x, y, z, post } of list) if (post) { s.tube([[x, 0, z], [x, 0.5, z], [x, 0.9, z], [x, 1, z], [x, y + 0.2, z]], [0.24, 0.2, 0.17, 0.09, 0.07], IRON, 8); s.tube([[x, y + 0.2, z], [x, y + 0.34, z], [x, y + 0.5, z]], [0.12, 0.12, 0.01], IRON, 8); } else { s.block(x, y - 0.18, z, 0.3, 0.36, 0.3, IRON); s.tube([[x, y - 0.06, z], [x, y + 0.06, z]], 0.22, IRON, 8); }
  return s.geometry();
}
/** Cast-iron lamp post of the old streets: a lantern under a swan neck toward +z. */
export function oldLampGeometry(h, arm) {
  const s = new Steel(), y = h - 0.05, neck = []; for (let i = 0; i <= 10; i++) { const t = i / 10 * Math.PI; neck.push([0, y + 0.35 + Math.sin(t) * 0.9, arm / 2 - Math.cos(t) * arm / 2]); }
  s.tube([[0, 0, 0], [0, 0.35, 0], [0, 0.4, 0], [0, 1.15, 0], [0, 1.2, 0], [0, 1.35, 0], [0, h * 0.5, 0], [0, h * 0.5 + 0.1, 0], [0, h * 0.5 + 0.2, 0], [0, y + 0.35, 0]], [0.34, 0.32, 0.22, 0.18, 0.24, 0.12, 0.1, 0.15, 0.09, 0.07], IRON, 10); s.tube(neck, 0.05, IRON, 6);
  scroll(s, [0, y - 0.5, 0.05], [0, 0, 1], 0.42, 1.3, 1, 0.03); scroll(s, [0, y + 0.3, 1.1], [0, 0, 1], 0.24, 1.2, 1, 0.026); lantern(s, 0, y + 0.38, arm, 1.5, [3.6, 2, 0.85]);
  return s.geometry();
}
/** Arch of wrought iron over the road where the old town begins, its name in gilded letters. gate { a, b, tx, tz } */
export function archGeometry({ a, b, tx, tz }, glows) {
  const s = new Steel(), l = Math.hypot(b[0] - a[0], b[1] - a[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], yaw = Math.atan2(tx, tz) + Math.PI, half = l / 2;
  s.place(m[0], 0, m[1], yaw, () => { // here the road runs toward -z: +x is right, +z faces the driver
    const foot = 5.4, rise = 3.6, arc = (t, o) => { const u = -half + t * l, q = Math.sin(t * Math.PI); return [u, foot + o + rise * q ** 0.8, 0]; }, line = (o, n = 28) => Array.from({ length: n + 1 }, (_, i) => arc(i / n, o));
    for (const f of [-1, 1]) {
      s.box(f * half - 0.6, 0, -0.6, f * half + 0.6, 1.5, 0.6, STONE, SKIN.stone); s.box(f * half - 0.7, 1.5, -0.7, f * half + 0.7, 1.68, 0.7, [0.3, 0.28, 0.24], SKIN.stone);
      for (const [x, z] of [[-0.32, -0.32], [0.32, -0.32], [0.32, 0.32], [-0.32, 0.32]]) s.beam([f * half + x, 1.6, z], [f * half + x * 0.7, foot + 1.2, z * 0.7], 0.1, 0.1, IRON);
      for (let k = 0; k < 4; k++) for (const z of [-0.3, 0.3]) scroll(s, [f * half, 1.8 + k * 1.1, z], [k % 2 ? 1 : -1, 0, 0], 0.27, 1.25, 1, 0.028);
      s.box(f * half - 0.4, foot + 1.2, -0.4, f * half + 0.4, foot + 1.35, 0.4, IRON); lantern(s, f * half, foot + 2.9, 0, 1.7, [3.4, 1.8, 0.7]); s.beam([f * half, foot + 1.35, 0], [f * half, foot + 1.5, 0], 0.3, 0.3, IRON);
      const side = f * (half - 1.5); s.beam([side, foot + 1.5, 0], [side, foot + 1.1, 0], 0.03, 0.03, IRON); lantern(s, side, foot + 1.1, 0, 1.25);
    }
    s.tube(line(0), 0.09, IRON, 6); s.tube(line(1.75), 0.08, IRON, 6); s.tube(line(-0.28), 0.035, IRON, 5);
    for (let k = 1; k < 44; k++) { const t = k / 44, p = arc(t, 0), q = arc(t, k > 7 && k < 37 ? -0.28 : 1.75); s.beam(p, q, 0.035, 0.035, IRON); }
    for (let k = 0; k < 9; k++) { const p = arc(0.08 + k * 0.105, 1.78); scroll(s, p, [k < 4 ? 1 : -1, 0, 0], k === 4 ? 0.34 : 0.22, 1.3, 1, 0.026); }
    const top = arc(0.5, 1.75); s.beam(top, [0, top[1] + 0.9, 0], 0.07, 0.07, IRON); s.mark('arm1', 0, top[1] + 1.25, 0.02, [1, 0, 0], 1.5, [1.2, 1.15, 1.05]); s.mark('arm1', 0, top[1] + 1.25, -0.02, [-1, 0, 0], 1.5);
    const name = (z, f, c) => s.band('town', 26, (u, v) => { const p = arc(0.17 + (f > 0 ? u : 1 - u) * 0.66, 0.16 + v * 1.45); return [p[0], p[1], z]; }, c); name(0.08, 1, [2.1, 1.95, 1.6]); name(-0.08, -1, [1.2, 1.15, 1]);
  });
  const at = (x, y) => ({ x: m[0] + x * Math.cos(yaw), y, z: m[1] - x * Math.sin(yaw) }); for (const f of [-1, 1]) { glows.push({ ...at(f * half, 7.2), color: [0.9, 0.5, 0.2], size: 1.6 }, { ...at(f * (half - 1.5), 5.8), color: [0.8, 0.42, 0.16], size: 1.1 }); }
  return s.geometry();
}
