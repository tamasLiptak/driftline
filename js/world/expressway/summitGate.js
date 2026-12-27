// So that nobody misses the road up to the summit: which boards hang over the road it leaves, a row of low lamps along the lane that
// leaves, and a lit wooden gate where the road begins. Drawn into the gantries' mesh (roadside.js).
import { flares, flareAt } from '../../track/routes.js';
import { FACE } from './surfaces.js';

const WOOD = [0.085, 0.045, 0.024], BEAM = [0.2, 0.052, 0.026], TILE = [0.05, 0.056, 0.062], IRON = [0.04, 0.042, 0.046], WARM = [2.6, 1.55, 0.72];
const CLEAR = 5.7;               // m under the lower beam
const GATE = 24;                 // m behind the place where both roads have parted
const LAMP = { every: 26, high: 5.2, arm: 1.1, color: [1, 0.72, 0.42], power: 120, reach: 28 };
const summits = (track) => (track.routes ?? []).filter((o) => o.place && o.parent.number);

/** Gantries over the road that a summit road leaves: [m, board of the road itself, board of the summit road] (BOARDS in roadside.js). */
export const summitGantries = (track) => summits(track).flatMap(({ def: { from } }) => [[from.at - from.taper - 500, 12, 9], [from.at - from.taper - 100, 12, 10], [from.at - from.taper + 12, 12, 11]]);
/** m from the middle of a route to the edge of its paved ground on the left, wider where another road leaves it. */
export const leftOf = (track, d) => { const o = track.routeOf(d); return Math.max(o.half + o.def.runoff, flareAt(flares(track.def), d)); };
const gateAt = (o) => o.base + o.open[0] + GATE;

/** The low lamps: { x, y, z, yaw, side: where the arm points }, y the ground at the edge of the road. */
function posts(track) {
  const out = [], stand = (d, l, side) => { const p = track.pointAt(d, {}); out.push({ x: p.x + p.nx * l, y: p.y, z: p.z + p.nz * l, yaw: Math.atan2(p.tx, p.tz), side }); };
  for (const o of summits(track)) {
    const { at, taper } = o.def.from, edge = o.half + o.def.runoff + 0.75, end = gateAt(o) - 10;
    for (let d = at - taper + 22; d < at - 5; d += LAMP.every) stand(d, leftOf(track, d) + 0.75, -1);
    for (let d = o.base + 8; d < end; d += LAMP.every) stand(d, edge, -1);
    for (let d = gateAt(o) + LAMP.every; d < gateAt(o) + LAMP.every * 4.5; d += LAMP.every) stand(d, edge, -1);
  }
  return out;
}
/** Their light and that of the gate: for the map of lamps and the glow far away (streetLamps.js). */
export function summitLamps(track) {
  const of = (p, l, high, power) => ({ x: p.x + Math.cos(p.yaw) * l, y: p.y + high, z: p.z - Math.sin(p.yaw) * l, ground: p.y, color: LAMP.color, power, reach: LAMP.reach });
  return [...posts(track).map((p) => of(p, p.side * LAMP.arm, LAMP.high - 0.2, LAMP.power)), ...summits(track).flatMap((o) => { const p = track.pointAt(gateAt(o), {}), g = { x: p.x, y: p.y, z: p.z, yaw: Math.atan2(p.tx, p.tz) }; return [-2.6, 2.6].map((l) => of(g, l, CLEAR - 0.3, LAMP.power * 1.5)); })];
}

/** Local as on the gantries: x to the left of the road, z along it; a driver sees the side at -z. */
function gate(s, w, plate) {
  const X = w + 0.75, top = CLEAR + 2.5;
  for (const f of [-1, 1]) {
    for (const z of [-0.75, 0.75]) {
      s.tube([[f * X, -3, z], [f * X, 0.35, z]], [0.42, 0.36], [0.3, 0.29, 0.27], 12, FACE.stone); s.tube([[f * X, 0.3, z], [f * X, top, z]], [0.27, 0.23], WOOD, 14, FACE.plain);
      s.tube([[f * X, 0.34, z], [f * X, 0.62, z]], 0.285, IRON, 14, FACE.steel);
    }
    for (const y of [1.5, CLEAR - 0.9]) s.box(f * X - 0.09, y, -1.15, f * X + 0.09, y + 0.24, 1.15, BEAM, FACE.plain);
    // A brace on the inner side, high enough for every lorry.
    s.beam([f * X, CLEAR - 0.95, 0], [f * (X - 1.0), CLEAR + 0.1, 0], 0.16, 0.2, WOOD, FACE.plain);
  }
  // Two beams across on either side, the board between them, rafters and a roof of shingles whose eaves rise at the ends.
  for (const z of [-0.75, 0.75]) { s.box(-X - 0.9, CLEAR, z - 0.13, X + 0.9, CLEAR + 0.36, z + 0.13, BEAM, FACE.plain); s.box(-X - 0.6, top - 0.35, z - 0.11, X + 0.6, top - 0.05, z + 0.11, WOOD, FACE.plain); }
  for (let i = 0; i <= 10; i++) { const x = -X + 2 * X * i / 10; s.box(x - 0.06, top - 0.05, -1.45, x + 0.06, top + 0.09, 1.45, WOOD, FACE.plain); }
  const E = X + 1.5, N = 16, rise = (x) => 0.55 * (Math.abs(x) / E) ** 3, rows = [[1.75, 0], [1.2, 0.36], [0.62, 0.82], [0, 1.42]];
  for (let i = 0; i < N; i++) {
    const a = -E + 2 * E * i / N, b = -E + 2 * E * (i + 1) / N;
    for (const f of [-1, 1]) for (let k = 0; k < rows.length - 1; k++) {
      const [z0, y0] = rows[k], [z1, y1] = rows[k + 1], p = (x, z, y) => [x, top + 0.08 + y + rise(x), f * z], [l, r] = f < 0 ? [b, a] : [a, b];
      s.quad(p(l, z0, y0 + 0.07), p(r, z0, y0 + 0.07), p(r, z1, y1 + 0.07), p(l, z1, y1 + 0.07), TILE, FACE.ribs); s.quad(p(r, z0, y0), p(l, z0, y0), p(l, z1, y1), p(r, z1, y1), WOOD, FACE.plain);
      if (!k) s.quad(p(l, z0, y0 - 0.05), p(r, z0, y0 - 0.05), p(r, z0, y0 + 0.08), p(l, z0, y0 + 0.08), BEAM, FACE.plain);
    }
    s.beam([a, top + 1.56 + rise(a), 0], [b, top + 1.56 + rise(b), 0], 0.2, 0.22, TILE, FACE.steel);
  }
  for (const f of [-1, 1]) { const y = top + 0.08 + rise(E); for (const z of [-1, 1]) s.quad([f * E, y, z * 1.75], [f * E, y + 1.49, 0], [f * E, y + 1.42, 0], [f * E, y - 0.05, z * 1.75], BEAM, FACE.plain); }
  s.box(-3.55, CLEAR + 0.42, -0.98, 3.55, CLEAR + 2.0, -0.84, WOOD, FACE.plain); plate(0, CLEAR + 1.21, 6.8, 1.36, -1.0);
  // Lanterns under the beam and at the posts.
  const lantern = (x, y, z, r) => { s.tube([[x, y + r * 1.3, z], [x, y + r * 1.9, z]], 0.02, IRON, 5, FACE.steel); for (const h of [-1.32, 1.18]) s.tube([[x, y + r * h, z], [x, y + r * (h + 0.14), z]], r * 0.62, IRON, 12, FACE.steel); s.tube([-1.2, -0.75, 0, 0.75, 1.2].map((k) => [x, y + r * k, z]), [0.6, 0.93, 1, 0.93, 0.6].map((k) => k * r), WARM, 14, FACE.glow); };
  for (const x of [-0.84, -0.5, 0.5, 0.84]) lantern(x * w, CLEAR - 0.42, -0.75, 0.21);
  for (const f of [-1, 1]) lantern(f * (X + 0.62), CLEAR - 0.62, -0.75, 0.3);
}

/** A wooden post with an arm and a lantern. */
function lamp(s, side) {
  const { high, arm } = LAMP; s.box(-0.2, -1.6, -0.2, 0.2, 0.25, 0.2, [0.3, 0.29, 0.27], FACE.stone); s.box(-0.085, 0.2, -0.085, 0.085, high + 0.35, 0.085, WOOD, FACE.plain);
  s.beam([0, high + 0.12, 0], [side * (arm + 0.22), high + 0.12, 0], 0.1, 0.12, WOOD, FACE.plain); s.beam([0, high - 0.5, 0], [side * 0.6, high + 0.08, 0], 0.07, 0.08, WOOD, FACE.plain);
  const x = side * arm; s.box(x - 0.24, high - 0.06, -0.24, x + 0.24, high, 0.24, IRON, FACE.steel); s.box(x - 0.16, high - 0.5, -0.16, x + 0.16, high - 0.06, 0.16, WARM, FACE.glow); s.box(x - 0.18, high - 0.55, -0.18, x + 0.18, high - 0.5, 0.18, IRON, FACE.steel);
}

/** @param {(fn: (s: object) => void, x: number, y: number, z: number, yaw: number, far: number) => void} build a mesh of its own at a place @param {(s, x, y, wide, high, z) => void} plate draws the board of the gate */
export function buildSummitGate(track, build, plate) {
  for (const o of summits(track)) { const p = track.pointAt(gateAt(o), {}); build((s) => gate(s, o.half + o.def.runoff, (...a) => plate(s, ...a)), p.x, p.y, p.z, Math.atan2(p.tx, p.tz), 900); }
  for (const p of posts(track)) build((s) => lamp(s, p.side), p.x, p.y, p.z, p.yaw, 420);
}
