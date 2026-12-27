// Routes that leave the ring of an expressway, or another route, and come back to it (TrackDef.routes). The ring keeps its metres
// 0 .. length; a place on route k is ROUTE * (k + 1) + m from its start. So one number says where something is, on any road:
// project() gives it, pointAt() takes it. What must not mix up two roads asks track.apart(). Pure JS.
import { filletOpen, resampleOpen, smoothOpen, differentiateOpen } from './spline.js';

/** Distances from here on lie on a route: ROUTE * (its number, 1..) + m from its start. */
export const ROUTE = 100000;
const EASE = 8, BANK_GAIN = 1.8, BANK_MAX = 0.04, BANK_REACH = 9; // as in buildTrack.js and terrain.js
const SAME = [15, 44];           // m from the middle of the old road: up to the first both are one surface, from the second each has its own height
const LEVEL = 8;                 // m of level road before and behind a round place on the way

/** The road that a route leaves: { half, runoff, lanes, first, end }: the ring, or another route. first, end: its numbers. */
export function parentOf(def, o) {
  const k = Math.floor(o.from.at / ROUTE), p = k ? def.routes[k - 1] : def;
  return { half: p.width / 2, runoff: p.runoff ?? def.runoff, lanes: p.lanes, number: k };
}
/** 1: its lanes lie to the left of the road it leaves, -1: to the right. */
export const sideOf = (o) => (o.from.l < 0 ? -1 : 1);
const both = (track, inside) => (track.routes ?? []).flatMap((o) => {
  const { from, to } = o.def, side = sideOf(o.def), [a, b] = inside ? o.split : o.open, less = inside ? 14 : 0;
  return [[from.at - from.taper + less, from.at + a, side], [to.at - b, to.at + to.taper - less, side]];
});
/** Stretches [from, to, side] of a road that are open on one side because a route leaves or joins there. */
export const openings = (track) => both(track, false);
/** The same, only as far as one may change between both: there the line between them is broken. */
export const crossings = (track) => both(track, true);

/**
 * Where the lanes of a route open and close beside the road it leaves, before its first metre and behind its last: [from, to, edge(dist), side, route],
 * the edge in m from the middle of that road, where the wall stands.
 */
export function flares(def) {
  return (def.routes ?? []).flatMap((o) => {
    const p = parentOf(def, o), side = sideOf(o), wall = p.half + p.runoff - 0.2; // just inside the wall of the road, or both would touch in one point
    const full = Math.abs(o.from.l) + o.width / 2 + (o.runoff ?? def.runoff), edge = (t) => wall + (full - wall) * (clamp(t, 0, 1) * 0.5 + 0.5 * smoothstep(0, 1, t));
    return [[o.from.at - o.from.taper, o.from.at, (d) => edge((d - o.from.at) / o.from.taper + 1), side, o], [o.to.at, o.to.at + o.to.taper, (d) => edge((o.to.at - d) / o.to.taper + 1), side, o]];
  });
}
/** Edge of a flare at a place on that side of a road, or 0 where there is none. */
export const flareAt = (list, d, side = 1) => { for (const [a, b, edge, s] of list) if (s === side && d >= a && d <= b) return edge(d); return 0; };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smoothstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/**
 * Centre line of a route.
 * @param {object} def TrackDef.routes[k]: { id, name, width, lanes, runoff?, from: { at, l, taper }, to: { at, l, taper }, place?: { x, z, y, r }, corners, heights? }
 *   from, to: the place on a road that is there already, l m to its left (below 0: it leaves to the right). The first corner may
 *   have `run` (m straight ahead from the start) instead of x, z; so may the last one before `to` (m back from it).
 *   place: a round place of r m that the road runs over. corners: { x, z, r, y } as in TrackDef.corners, or { at, l, r } beside the road it leaves; or without y
 *   and `heights`: [m from the start, y]. taper: m over which its lanes open or close beside the ring (flares);
 *   view: [from, to] where the land falls away at once on the lower side, so that one looks far; viewSide: 1 left, -1 right (usual)
 * @param {number} number 1..
 * @param {(dist: number) => object} lineAt raw sample of a road that is there already: { x, z, tx, tz, nx, nz, y, bank }
 * @param {(x: number, z: number, near: number) => { lat: number, y: number }} beside plane of the road at `near` under a place
 * @param {object} parent parentOf() of this route
 */
export function buildRoute(def, number, lineAt, beside, parent) {
  const base = ROUTE * number, foot = ({ at, l }) => {
    const p = lineAt(at);
    return { x: p.x + p.nx * l, z: p.z + p.nz * l, tx: p.tx, tz: p.tz, y: p.y + p.bank * clamp(l, -24, 24) };
  };
  const a = foot(def.from), b = foot(def.to);
  const corners = def.corners.map((c, i) => c.at !== undefined ? { ...c, ...foot(c) } : c.run === undefined ? c : i === 0 ? { ...c, x: a.x + a.tx * c.run, z: a.z + a.tz * c.run } : { ...c, x: b.x - b.tx * c.run, z: b.z - b.tz * c.run });
  const { path, arcs } = filletOpen(a, corners, b, 0.25), raw = resampleOpen(path.map((p) => p[0]), path.map((p) => p[1]));
  const { x, z, n, step, length } = resampleOpen(smoothOpen(raw.x, EASE, 2, true), smoothOpen(raw.z, EASE, 2, true));
  const { tx, tz, k } = differentiateOpen(x, z, step), curvature = smoothOpen(k, 2);
  const nx = Float64Array.from(tz), nz = Float64Array.from(tx, (v) => -v);

  const sampleAt = ([px, pz]) => { let best = 0, bd = Infinity; for (let i = 0; i < n; i++) { const d = (x[i] - px) ** 2 + (z[i] - pz) ** 2; if (d < bd) { bd = d; best = i; } } return best; };
  const knots = [[0, a.y]], place = def.place ? { ...def.place, at: sampleAt([def.place.x, def.place.z]) } : null;
  if (def.heights) for (const [u, h] of def.heights) knots.push([Math.round(u / step), h]);
  else arcs.forEach((arc, i) => { const { y } = corners[i], [y0, y1] = Array.isArray(y) ? y : [y, y]; knots.push([sampleAt(arc.from), y0], [sampleAt(arc.to), y1]); });
  if (place) { const flat = Math.round((place.r + LEVEL) / step); knots.push([place.at - flat, place.y], [place.at + flat, place.y]); knots.sort((p, q) => p[0] - q[0]); place.u = place.at * step; }
  knots.push([n - 1, b.y]);
  const rough = new Float64Array(n);
  for (let i = 0; i < knots.length - 1; i++) { const [i0, v0] = knots[i], [i1, v1] = knots[i + 1]; for (let j = i0; j <= i1; j++) rough[j] = i1 > i0 ? v0 + (v1 - v0) * (j - i0) / (i1 - i0) : v1; }
  const y = smoothOpen(rough, 18, 3, true), bank = smoothOpen(Float64Array.from(curvature, (v) => clamp(-v * BANK_GAIN, -BANK_MAX, BANK_MAX)), 11, 2);

  // Beside the old road both are one plane, so that nobody feels where one ends and the other begins.
  const lat = new Float64Array(n).fill(Infinity); // m beside the old road, near both ends
  const join = (at, i0, i1, way) => {
    for (let i = i0; i !== i1; i += way) {
      const p = beside(x[i], z[i], at + (i - i0) * step), d = Math.abs(p.lat);
      if (d > SAME[1]) break;
      const own = smoothstep(SAME[0], SAME[1], d);
      lat[i] = d; y[i] = p.y + (y[i] - p.y) * own; bank[i] = p.bank + (bank[i] - p.bank) * own;
    }
  };
  join(def.from.at, 0, n, 1);
  join(def.to.at, n - 1, -1, -1);

  // m from each end up to where the two roads have parted and the walls begin between them.
  const wide = parent.half + parent.runoff + 0.4 + def.width / 2 + (def.runoff ?? 1) + 0.6, first = lat.findIndex((l) => l > wide), last = n - 1 - lat.findLastIndex((l) => l > wide);
  /** m from each end up to where the lines between both roads part. */
  const parted = Math.abs(def.from.l) + 0.5, split = [lat.findIndex((l) => l > parted) * step, (n - 1 - lat.findLastIndex((l) => l > parted)) * step];
  // Its height comes in slowly beside the old road, or that would get a bump where the new samples begin.
  const slow = (m) => 10 ** (5 * (smoothstep(0, 95, m) - 1)); // the weight of a sample falls with a high power, so it comes in by powers too
  const share = Float64Array.from({ length: n }, (_, i) => slow(i * step) * slow((n - 1 - i) * step));
  return { side: sideOf(def), parent, place, share, split, open: [first * step, last * step], def, id: def.id, number, base, n, step, length, x, z, tx, tz, nx, nz, y, bank, curvature, lat, width: def.width, half: def.width / 2 };
}
