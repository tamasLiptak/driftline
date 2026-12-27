// Where lanes leave the expressway and come back, painted the way real ones are: a broad broken line beside a lane that opens, an
// area with chevrons where both roads part, solid lines on both sides of it, arrows, a crash cushion at the tip, warning signs before a
// road that joins. The same for fuel stations and for whole routes. Where things lie is pure JS; roadDetail.js draws it.
import { LANE } from '../../track/trackDefs.js';
import { STATION, laneOf, lineOf } from '../../track/stations.js';
import { flareAt, flares } from '../../track/routes.js';

/** m from the middle of a road to its left edge line. */
export const edgeLine = (lanes) => (lanes * LANE) / 2;

/**
 * Every place where lanes leave (`way` 1) or join (-1), in the numbers of the road they leave, on its left (`side` 1) or right (-1; all m count to that side):
 * { at: where the line between both is still broken and the area with chevrons begins, way, tip: m from there to the cushion,
 *   road, ramp: (d) => m to the left of the line on either side of the area, wall: of the road, inner: (d) => m to the wall of the ramp, long: m of lane before \`at\`,
 *   lanes: m to the left of the middle of every lane that leaves, from: where these begin, name }
 */
export function junctions(track) {
  const out = [], L = track.length;
  for (const s of track.stations ?? []) if (!s.rest) {
    const o = track.routeOf(s.at), lanes = o ? o.def.lanes : track.def.lanes, road = edgeLine(lanes), wall = o ? o.half + o.def.runoff : track.def.width / 2 + track.def.runoff, on = (d) => (o ? d : ((d % L) + L) % L);
    for (const way of [1, -1]) {
      const u = (d) => track.apart(d, s.at), ramp = (d) => lineOf(u(d), -1) - s.shift;
      let tip = 0; while (tip < STATION.taper && laneOf(STATION.split - tip) - STATION.ramp - s.shift < wall + 1.6) tip += 0.5;
      out.push({ at: on(s.at - way * STATION.split), way, side: 1, tip, road, wall, ramp, inner: (d) => laneOf(u(d)) - STATION.ramp - s.shift, long: STATION.full - STATION.split, taper: STATION.long - STATION.full, lanes: [STATION.start - s.shift], station: s, name: s.name });
    }
  }
  for (const o of track.routes ?? []) for (const way of [1, -1]) {
    const end = way > 0 ? o.def.from : o.def.to, sample = (d) => Math.max(0, Math.min(o.n - 1, Math.round(way > 0 ? (d - end.at) / o.step : o.n - 1 + (d - end.at) / o.step))), split = o.split[way > 0 ? 0 : 1];
    // Along the road a metre is not quite a metre along the route: what is asked for is what lies beside, near enough here.
    const mid = edgeLine(o.def.lanes), wall = o.parent.half + o.parent.runoff, i0 = sample(end.at + way * split); let tip = 0; while (tip < 160 && o.lat[Math.max(0, Math.min(o.n - 1, i0 + way * Math.round(tip / o.step)))] - o.half - o.def.runoff < wall + 1.6) tip += 0.5;
    out.push({ at: end.at + way * split, way, side: o.side, tip, road: edgeLine(o.parent.lanes), wall, ramp: (d) => o.lat[sample(d)] - mid, inner: (d) => o.lat[sample(d)] - o.half - o.def.runoff, long: split, taper: end.taper, lanes: Array.from({ length: o.def.lanes }, (_, i) => Math.abs(end.l) + (i - (o.def.lanes - 1) / 2) * LANE), route: o, name: o.def.name });
  }
  return out;
}

/** m to the left of the ring's middle where the paved ground ends, at any place along it. */
export function edgeAt(track, d) {
  const L = track.length, wall = track.def.width / 2 + track.def.runoff; let edge = Math.max(wall, flareAt(flares(track.def), d));
  for (const s of track.stations ?? []) { const u = track.apart(d, s.at); if (Math.abs(u) < STATION.long) edge = Math.max(edge, Math.abs(u) > STATION.full ? wall + (STATION.start + STATION.ramp - wall) * (STATION.long - Math.abs(u)) / (STATION.long - STATION.full) : laneOf(u) + STATION.ramp); }
  for (const o of track.routes ?? []) if (!o.parent.number) for (const [at, way, open] of [[o.def.from.at, 1, o.open[0]], [o.def.to.at, -1, o.open[1]]]) {
    const past = (d - at) * way; if (past >= 0 && past <= open && d < L) edge = Math.max(edge, o.lat[Math.max(0, Math.min(o.n - 1, way > 0 ? Math.round(past / o.step) : o.n - 1 - Math.round(past / o.step)))] + o.half + o.def.runoff);
  }
  return edge;
}

/** Paint; what is new does not have to look as worn as the lines everybody drives over. */
const PAINT = [1, 1, 1], FRESH = [1, 1, 2], GUIDE = [0.25, 0.042, 0.034], GRIP = [0.2, 0.05, 0.03];
/** All of a drawer for the left side turned over to the right one. */
const turned = ({ strip, quad, arrow, word, coat, post, cushion, warning, plate }) => ({
  strip: (a, b, r, l, ...o) => strip(a, b, (d) => -l(d), (d) => -r(d), ...o), coat: (a, b, r, l, ...o) => coat(a, b, (d) => -l(d), (d) => -r(d), ...o),
  quad: (q, ...o) => quad([...q].reverse().map(([d, l]) => [d, -l]), ...o), arrow: (d, l, name) => arrow(d, -l, name, true), word: (d, l, name) => word(d, -l, name),
  post: (d, l) => post(d, -l), cushion: (d, l) => cushion(d, -l), warning: (d, l) => warning(d, -l, true), plate: (d, l, j) => plate(d, -l, j, true),
});
/**
 * The paint and the furniture of all junctions, as on a Japanese expressway: a broad broken line, dense chevrons between solid lines, a row of rubber
 * posts on both sides of them, a crash cushion with a lit EXIT board, a red line that leads into the other road, rough red bands on the ramp.
 * @param {object} draw strip(d0, d1, right(d), left(d), color): a painted band; quad([d, l][4], color): a painted shape; arrow(d, l, name, flip): an arrow in a
 *   lane; word(d, l, name): a word in a lane; coat(d0, d1, right(d), left(d), color): coloured tarmac; post(d, l): a rubber post; cushion(d, l), plate(d, l, junction, flip),
 *   warning(d, l, flip): what stands there (roadDetail.js)
 */
export function drawJunctions(track, draw) {
  const own = flares(track.def);
  for (const j of junctions(track)) {
    const { strip, quad, arrow, word, coat, post, cushion, warning, plate } = j.side < 0 ? turned(draw) : draw;
    const { at, way, tip, road, ramp } = j, d = (m) => at + way * m; // m from where the lines part, toward the cushion. Both lines are there already
    const wide = (m) => ramp(d(m)) - road;
    // Chevrons: their tips look at the cars that come, at a road that joins at those that go.
    for (let m = 4; m < tip - 1.5; m += 2.3) {
      const w = wide(m + 1); if (w < 0.6) continue;
      const mid = (m0) => road + wide(m0) / 2, band = 0.75, lean = Math.min(3.4, w * 0.75);
      for (const side of [-1, 1]) {
        const e = (m0) => (side > 0 ? ramp(d(m0)) - 0.3 : road + 0.3);
        const a = [d(m), mid(m)], b = [d(m + band), mid(m + band)], c = [d(m + lean + band), e(m + lean + band)], f = [d(m + lean), e(m + lean)];
        quad(side * way > 0 ? [a, b, c, f] : [a, f, c, b], FRESH);
      }
    }
    for (let m = 8; m < tip - 0.5; m += 2.6) if (wide(m) > 1.5) for (const l of [road + 0.42, ramp(d(m)) - 0.42]) post(d(m), l);
    if (way > 0) {
      const only = j.lanes.length === 1, first = only ? j.long * 0.4 - 22 : j.long + (j.taper ?? 0) * 0.35; // in a single lane it begins behind the word
      // A red line leads from the first lane that opens to behind the cushion; on the ramp of a fuel station there are bands of rough tarmac instead.
      if (j.route) { const l = (q) => (q < at - j.long ? j.lanes[0] : ramp(q) + LANE / 2); coat(d(-first), d(tip + 30), (q) => l(q) - 0.26, (q) => l(q) + 0.26, GUIDE); }
      else for (let m = tip - 14, k = 0; m < tip + 34; m += 4.2 - k * 0.12, k++) coat(d(m), d(m + 1.7), (q) => ramp(q) + 0.12, (q) => ramp(q) + 3.4, GRIP);
      for (const [k, l] of j.lanes.entries()) if (only || k > 0) word(d(-j.long * 0.4), l, 'exitWord'); word(d(tip - 32), ramp(d(tip - 29)) + LANE / 2, 'forty');
    }
    // Arrows in the lanes that leave; at a road that joins they point to the middle.
    for (const [k, l] of j.lanes.entries()) if (way < 0 || !j.route || k > 0 || j.lanes.length === 1) for (let m = way > 0 ? j.long * 0.4 + 26 : 12 + (k % 2) * 4; m < j.long + 8; m += 40) arrow(way > 0 ? d(-m) : d(-m + 8), l, way > 0 ? 'left' : k === 0 || m > 50 ? 'merge' : 'arrow');
    if (j.route) { // the outer line of the lanes that open; the broken ones between them belong to their tarmac
      const [from, to, edge] = own.find(([a, b, , side, o]) => o === j.route.def && side === j.side && (way > 0 ? Math.abs(b - (at - j.long)) < 2 : Math.abs(a - (at + j.long)) < 2)), line = (q) => road + (edge(q) - j.wall) * (j.lanes.length * LANE) / (edge(way > 0 ? to : from) - j.wall);
      strip(from + 2, to - 0.01, (q) => line(q) - 0.09, (q) => line(q) + 0.09, PAINT);
    }
    // The tip: cushion and a board over it. Before a road that joins a yellow sign warns on both roads.
    const p = d(tip + 1), l = (j.wall + j.inner(p)) / 2 + 0.05;
    if (way > 0) { cushion(p, l); plate(d(tip + 10), l + 0.2, j); } else warning(d(tip + 95), j.wall + 0.85);
  }
}
