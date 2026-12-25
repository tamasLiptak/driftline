// Fuel stations beside an expressway (TrackDef.stations), on the left: a lane leaves the road, opens into a yard with pumps, a
// shop and parking bays, and joins the road again. Everything is laid out in u (m along the road from the middle of the
// station) and l (m to the left of the centre line). Pure JS: the walls, the driver and the drawing read the same numbers.

/** m from the middle to where the lanes leave and join; half the width of such a lane; its middle beside the yard; depth of the yard. */
export const STATION = { long: 190, taper: 120, ramp: 3.7, lane: 18.6, start: 5.4, depth: 58 };
const DISC = 3;                  // m, the walls are the outline of circles this large

const smooth = (t) => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); };

/** Middle of the lane that leaves and joins the road. */
export const laneOf = (u) => STATION.start + (STATION.lane - STATION.start) * smooth((STATION.long - Math.abs(u)) / STATION.taper);
export const innerOf = (u) => laneOf(u) - STATION.ramp;
export const outerOf = (u) => laneOf(u) + STATION.ramp + (STATION.depth - STATION.lane - STATION.ramp) * smooth((u + 80) / 38) * smooth((88 - u) / 38);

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
/** Cars that stand in the bays: [bay number, kind, paint 0..1, nose to the shop]. */
export const PARKED = [[1, 'tall', 0.12, 1], [2, 'hatch', 0.55, 0], [5, 'saloon', 0.36, 1], [7, 'van', 0.03, 1]];

/** The lateral a driver holds through the yard: between the pumps, else along the lane. */
export const wayOf = (u) => laneOf(u) + (YARD.start.l - laneOf(u)) * smooth((u + 85) / 45) * smooth((62 - u) / 60);

/** Furthest left (side 1) and right (-1) edge of the drivable ground of a station at u, as its walls stand. */
export function rimOf(u, side) {
  const line = side > 0 ? outerOf : innerOf;
  let best = -Infinity;
  for (let v = -DISC; v <= DISC; v += 0.25) best = Math.max(best, side * line(u + v) - DISC + Math.sqrt(DISC * DISC - v * v));
  return side * best;
}

/** Circles [u, l, r] whose outline is the station's. */
export function stationDiscs() {
  const out = [];
  for (let u = -STATION.long; u <= STATION.long; u++) {
    const a = innerOf(u) + DISC, b = outerOf(u) - DISC, n = Math.max(1, Math.ceil((b - a) / 4));
    for (let k = 0; k <= n; k++) out.push([u, a + (b - a) * k / n, DISC]);
  }
  return out;
}

/** Things a car can hit: pump islands with their posts, shop with its pavement, garage, machines, mast, parked cars. */
export function stationSolids() {
  const cars = PARKED.map(([bay, kind]) => ({ u: bayAt(bay), l: carAt(kind), hu: 0.92, hl: kind === 'van' ? 2.5 : kind === 'hatch' ? 2 : 2.3 }));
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

/** A place of a station in the world: { x, z, yaw, tx, tz, nx, nz }. */
export function stationAt(track, station, u, l, out = {}) {
  const p = track.pointAt(station.at + u, out), x = p.x + p.nx * l, z = p.z + p.nz * l;
  out.x = x; out.z = z; out.yaw = Math.atan2(p.tx, p.tz);
  return out;
}

/** Walls around the things of a station, drawn by nobody: the things themselves are drawn. */
export function solidWalls(track, station) {
  return stationSolids().flatMap(({ u, l, hu, hl }) => {
    const p = stationAt(track, station, u, l);
    const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [p.x + p.tx * hu * a + p.nx * hl * b, p.z + p.tz * hu * a + p.nz * hl * b]);
    return c.map(([x1, z1], i) => { const [x2, z2] = c[(i + 1) % 4]; return { x1, z1, x2, z2, h: 1, kind: 'concrete', solid: true }; });
  });
}

/** Adds `stations` and `stationNear(dist, lateral)` to a track. */
export function addStations(track) {
  const list = (track.def.stations ?? []).map((s) => ({ ...s })), L = track.length;
  track.stations = list;
  /** The station whose ground lies at this place beside the road, else null; its `u` is then the place along it. */
  track.stationNear = (dist, lateral) => {
    if (lateral <= track.def.width / 2) return null;
    for (let i = 0; i < list.length; i++) {
      const u = dist - list[i].at - L * Math.round((dist - list[i].at) / L);
      if (Math.abs(u) <= STATION.long + 3 && lateral < STATION.depth + 2) { list[i].u = u; return list[i]; }
    }
    return null;
  };
}
