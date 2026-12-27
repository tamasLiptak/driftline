// Fuel stations beside an expressway (TrackDef.stations), on the left: a lane leaves the road, opens into a yard with pumps, a
// shop and parking bays, and joins the road again. Everything is laid out in u (m along the road from the middle of the
// station) and l (m to the left of the centre line). Pure JS: the walls, the driver and the drawing read the same numbers.

/**
 * m from the middle of the yard. A lane of its own opens beside the road (`long` to `full`), runs along it (to `split`), then parts
 * from it (to `split - taper`); behind the yard the same the other way round. `ramp`: half the width of the paved lane; `start`,
 * `lane`: its middle beside the road and beside the yard; `depth` of the yard; `wall`: where that lane begins, just inside the wall of the road.
 *
 * A station with `rest: { from, to, terrace }` lies on a road of its own (a route), which is that lane: its yard is longer (`from` to `to`), has a hotel, and on
 * the other side of the lane, `terrace` m deep, bays from which one looks into the valley. Without `terrace` it is a small station on such a road.
 */
export const STATION = { long: 320, full: 272, split: 212, taper: 146, ramp: 3.7, lane: 18.6, start: 9.2, depth: 58, wall: 9.3 };
const ROUTE = 100000;            // as in routes.js, which this file cannot read without a circle
const DISC = 3;                  // m, the walls are the outline of circles this large

const clamp01 = (t) => Math.max(0, Math.min(1, t));
const smooth = (t) => { const x = clamp01(t); return x * x * (3 - 2 * x); };
/** As smooth, without a jump in the curvature: nobody steers at once. */
const ease = (t) => { const x = clamp01(t); return x * x * x * (x * (6 * x - 15) + 10); };

/** First and last metre of a station along its road. */
export const spanOf = (s) => (s?.rest ? [s.rest.from - 4, s.rest.to + 14] : [-STATION.long, STATION.long]);
/** Middle of the lane that leaves and joins the road. */
export const laneOf = (u, s) => (s?.rest ? STATION.lane : STATION.start + (STATION.lane - STATION.start) * ease((STATION.split - Math.abs(u)) / STATION.taper));
export const innerOf = (u, s) => laneOf(u, s) - STATION.ramp - (s?.rest?.terrace ? s.rest.terrace * smooth((u - s.rest.from) / 26) * smooth((s.rest.to - u) / 26) : 0);
export const outerOf = (u, s) => {
  const a = Math.abs(u), yard = (STATION.depth - STATION.lane - STATION.ramp) * smooth((u + 80) / 38) * smooth(((s?.rest ? s.rest.to + 8 : 88) - u) / 38);
  if (s?.rest) return STATION.lane + STATION.ramp + yard;
  return a > STATION.full ? STATION.wall + (STATION.start + STATION.ramp - STATION.wall) * smooth((STATION.long - a) / (STATION.long - STATION.full)) : laneOf(u) + STATION.ramp + yard;
};

/** m that the bays at the edge of the valley lie below the lane: they slope down, so one looks over the edge out of the car. */
export const tiltOf = (l, u, s) => (s.rest?.tilt ?? 0) * smooth((STATION.lane - 4.6 - l) / 12.5) * smooth((u - s.rest.from - 6) / 26) * smooth((s.rest.to - 6 - u) / 26);

/** Painted lines of that lane, on its left (1) and right (-1): as wide as a lane of the road beside it, wider beside the yard. */
export const lineOf = (u, side) => {
  const a = Math.abs(u), half = 1.8 + 1.25 * ease((STATION.split - a) / STATION.taper), full = laneOf(u) + side * half;
  return side > 0 && a > STATION.full ? STATION.start - 1.8 + 3.6 * smooth((STATION.long - a) / (STATION.long - STATION.full)) : full;
};

/** Parts of the yard, each turned like the road at its own u: { u, l, hu, hl } middle and half sizes; `high` in m. */
export const YARD = Object.freeze({
  canopy: { u: -18, l: 32, hu: 18.5, hl: 8.6, high: 5.3 },
  islands: [-26, -10].flatMap((u) => [28.4, 35.6].map((l) => ({ u, l, hu: 3.4, hl: 0.55, high: 0.18 }))),
  shop: { u: 25, l: 50.6, hu: 13, hl: 5.2, high: 4.6 },
  /** Pavement before the shop, behind its bollards. */
  porch: { u: 25, l: 44.7, hu: 12.9, hl: 0.6, high: 0.9 },
  /** Wash and workshop beside the pumps; their gates look at the road. */
  garage: { u: -15, l: 51.8, hu: 9.5, hl: 4.6, high: 5 },
  vending: { u: 41.4, l: 46.3, hu: 2.6, hl: 0.5, high: 1.9 },
  mast: { u: -47, l: 24.6, hu: 0.9, hl: 0.35, high: 15 },
  /** Parking bays in front of the shop: the first and last, the space between two, near and far end. */
  bays: { from: 13.5, to: 38, every: 2.72, near: 37.2, far: 42.6 },
  /** Where a run starts: between the pumps, looking the way the road goes. */
  start: { u: -19, l: 32 },
});
/** What a rest area has besides (`rest`): the hotel, its bays, and those at the edge of the valley, where cars stand with their nose to the view. */
export const REST = Object.freeze({
  hotel: { u: 101, l: 49.6, hu: 27, hl: 7.2, high: 17 },
  yard: { from: 76, to: 126, every: 2.78, near: 28.4, far: 33.8 },
  view: { from: -40, to: 122, every: 2.9, near: 7.4, far: 2 },
  /** Cars that stand there: [bay number, kind, paint 0..1, 1: in front of the hotel]. */
  parked: [[3, 'tall', 0.3, 0], [9, 'saloon', 0.7, 0], [10, 'hatch', 0.2, 0], [21, 'saloon', 0.05, 0], [33, 'van', 0.5, 0], [41, 'tall', 0.9, 0], [44, 'hatch', 0.44, 0], [1, 'saloon', 0.08, 1], [4, 'tall', 0.62, 1], [5, 'saloon', 0.9, 1], [11, 'van', 0.02, 1], [14, 'hatch', 0.33, 1]],
});
const lengthOf = (kind) => (kind === 'van' ? 2.5 : kind === 'hatch' ? 2 : 2.3);
/** Where a car of REST.parked stands: { u, l }. */
export const restAt = ([bay, kind, , hotel]) => { const b = hotel ? REST.yard : REST.view; return { u: b.from + (bay + 0.5) * b.every, l: hotel ? b.far - lengthOf(kind) - 0.2 : b.far + lengthOf(kind) + 0.25 }; };
/** Cars that stand in the bays: [bay number, kind, paint 0..1, nose to the shop]. */
export const PARKED = [[1, 'tall', 0.12, 1], [2, 'hatch', 0.55, 0], [5, 'saloon', 0.36, 1], [7, 'van', 0.03, 1]];

/** The lateral a driver holds through the yard: between the pumps, else along the lane. */
export const wayOf = (u, s) => laneOf(u, s) - (s?.rest ? 0 : 3.8) * smooth((Math.abs(u) - STATION.full + 30) / (STATION.long - STATION.full + 20)) + (YARD.start.l - laneOf(u, s)) * smooth((u + 85) / 45) * smooth((62 - u) / 60);

/** Furthest left (side 1) and right (-1) edge of the drivable ground of a station at u, as its walls stand. */
export function rimOf(u, side, s) {
  const line = side > 0 ? outerOf : innerOf;
  let best = -Infinity;
  for (let v = -DISC; v <= DISC; v += 0.25) best = Math.max(best, side * line(u + v, s) - DISC + Math.sqrt(DISC * DISC - v * v));
  return side * best;
}

/** Circles [u, l, r] whose outline is the station's. */
export function stationDiscs(s) {
  const out = [], [from, to] = spanOf(s);
  for (let u = from; u <= to; u++) {
    const inner = innerOf(u, s), b = outerOf(u, s) - DISC, a = Math.min(b, (s?.rest || inner > STATION.wall + 1.1 ? inner : Math.min(inner, STATION.wall - 1)) + DISC), n = Math.max(1, Math.ceil((b - a) / 4));
    for (let k = 0; k <= n; k++) out.push([u, a + (b - a) * k / n, DISC]);
  }
  return out;
}

/** Things a car can hit: pump islands with their posts, shop with its pavement, garage, machines, mast, parked cars. */
export function stationSolids(s) {
  const cars = PARKED.map(([bay, kind]) => ({ u: bayAt(bay), l: carAt(kind), hu: 0.92, hl: lengthOf(kind) }));
  if (s?.rest?.terrace) cars.push(REST.hotel, ...REST.parked.map((c) => ({ ...restAt(c), hu: 0.92, hl: lengthOf(c[1]) })));
  return [...YARD.islands, YARD.shop, YARD.porch, YARD.garage, YARD.vending, YARD.mast, ...cars];
}
/** Beside a pump island: m from its middle to the middle of a car that stops there; how far off that it may stand, across and along. */
export const PUMP = { side: 1.95, across: 1.05, along: 3.6 };
/** The pump at a place of a station: { number 1.., u, l } with the place where a car stands best, or null. */
export function pumpAt(u, l) {
  for (let i = 0; i < YARD.islands.length; i++) {
    const o = YARD.islands[i], side = Math.sign(l - o.l) || 1;
    if (Math.abs(u - o.u) < PUMP.along && Math.abs(Math.abs(l - o.l) - PUMP.side) < PUMP.across) return { number: i + 1, u: o.u, l: o.l + side * PUMP.side };
  }
  return null;
}
export const bayAt = (i) => YARD.bays.from + (i + 0.5) * YARD.bays.every;
export const carAt = (kind) => YARD.bays.far - (kind === 'van' ? 2.75 : 2.5);

/** A place of a station in the world: { x, z, yaw, tx, tz, nx, nz }. Beside a narrower road the whole station lies `shift` m nearer to it. */
export function stationAt(track, station, u, l, out = {}) {
  const k = l - (station.shift ?? 0), p = track.pointAt(station.at + u, out), x = p.x + p.nx * k, z = p.z + p.nz * k;
  out.x = x; out.z = z; out.yaw = Math.atan2(p.tx, p.tz);
  return out;
}

/** Cars that stand at the rim of the round place on a summit, noses out: { kind, paint, x, y, z, yaw, people }. */
export function placeCars(track) {
  const o = track.routes?.find((q) => q.place?.parked); if (!o) return []; const { x, y, z, r, parked } = o.place;
  return parked.map(([deg, kind, paint, people]) => { const a = deg * Math.PI / 180, d = r - 0.9 - lengthOf(kind), c = { x: x + Math.cos(a) * d, z: z + Math.sin(a) * d }; return { kind, paint, people, ...c, y, yaw: Math.atan2(Math.cos(a), Math.sin(a)) }; });
}
const boxWalls = (p, hu, hl) => { const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [p.x + p.tx * hu * a + p.nx * hl * b, p.z + p.tz * hu * a + p.nz * hl * b]); return c.map(([x1, z1], i) => { const [x2, z2] = c[(i + 1) % 4]; return { x1, z1, x2, z2, h: 1, kind: 'concrete', solid: true }; }); };
export const placeWalls = (track) => placeCars(track).flatMap((o) => { const s = Math.sin(o.yaw), c = Math.cos(o.yaw); return boxWalls({ x: o.x, z: o.z, tx: c, tz: -s, nx: s, nz: c }, 0.92, lengthOf(o.kind)); });

/** Walls around the things of a station, drawn by nobody: the things themselves are drawn. */
export function solidWalls(track, station) {
  return stationSolids(station).flatMap(({ u, l, hu, hl }) => {
    const p = stationAt(track, station, u, l);
    const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [p.x + p.tx * hu * a + p.nx * hl * b, p.z + p.tz * hu * a + p.nz * hl * b]);
    return c.map(([x1, z1], i) => { const [x2, z2] = c[(i + 1) % 4]; return { x1, z1, x2, z2, h: 1, kind: 'concrete', solid: true }; });
  });
}

/** m that a station lies nearer to its road, because that is narrower than the ring. */
export const shiftOf = (def, s) => { if (s.rest) return STATION.lane; const o = def.routes?.[Math.floor(s.at / ROUTE) - 1]; return o ? (def.width - o.width) / 2 : 0; };

/** Adds `stations` and `stationNear(dist, lateral)` to a track. */
export function addStations(track) {
  const list = (track.def.stations ?? []).map((s) => ({ ...s, shift: shiftOf(track.def, s) }));
  track.stations = list;
  /** The station whose ground lies at this place beside the road, else null; its `u` is then the place along it. */
  track.stationNear = (dist, lateral) => {
    const half = track.routeOf?.(dist)?.half ?? track.def.width / 2;
    for (let i = 0; i < list.length; i++) {
      const s = list[i], u = track.apart(dist, s.at), l = lateral + s.shift;
      if (s.rest ? u < s.rest.from || u > s.rest.to + 8 || Math.abs(lateral) <= half : lateral <= half || Math.abs(u) > STATION.long + 3) continue;
      if (l < STATION.depth + 2) { list[i].u = u; return list[i]; }
    }
    return null;
  };
}
