// Where things stand in the port (def.place 'harbour'): land and sea, quay wall, lamps, cranes, ships, container stacks.
// Pure JS (no three.js): tests check here that nothing stands in the road. Units m, +z is the sea side, y = 0 the yard.
import { seeded } from '../noise.js';

/** Water level. */
export const SEA_LEVEL = -2.6;
/** Edge of the land from west to north-east; the sea lies on its right-hand side. */
export const QUAY = [[-1300, 66], [-238, 66], [-150, 20], [432, 20], [432, -170], [565, -170], [565, -1300]];
/** Is this point off the land? */
export function isSea(x, z) {
  if (x > 565) return true;
  if (x > 432) return z > -170;
  if (x > -150) return z > 20;
  if (x > -238) return z > 66 + ((x + 238) / 88) * -46;
  return z > 66;
}

/** Rails of the quay cranes (z), height of the lowest beam over the road, of the girder the trolley runs on. */
export const CRANE = { land: -14.2, sea: 16.4, half: 9, portal: 14.5, girder: 43, back: -36, reach: 60 };
/** x of the cranes. `works`: this one moves containers; `up`: its boom is folded up. */
export const CRANES = [{ x: -52, no: 1 }, { x: 34, no: 2, works: true }, { x: 112, no: 3 }, { x: 300, no: 4, up: true }];
/** Ship at the quay: bow at x0, stern at x1, hull from z0 to z1, main deck height. */
export const SHIP = { x0: -92, x1: 216, z0: 23.2, z1: 65.2, deck: 12.5 };
/** The ship that passes offshore: its line and speed (m/s). */
export const PASSING = { z: 250, from: -900, to: 950, speed: 6.5 };
/** The working crane: seconds of one round, where it takes and leaves the boxes (z), lowest height above the road (m). */
export const LIFT = { round: 64, take: 44, leave: -25, high: 33, low: 1.6, ship: 19 };

const ease = (t) => t * t * (3 - 2 * t);
const part = (t, a, b) => ease(Math.min(1, Math.max(0, (t - a) / (b - a))));
/**
 * Trolley and spreader of the working crane at a time. It lifts straight up, crosses high above the road, lowers behind it.
 * @returns {{ z: number, y: number, loaded: boolean }} y: underside of the container
 */
export function liftAt(time, out = {}) {
  const t = ((time % LIFT.round) + LIFT.round) % LIFT.round, { take, leave, high, low, ship } = LIFT;
  const over = part(t, 11, 27) - part(t, 43, 58);
  out.z = take + (leave - take) * over;
  if (t < 32) out.y = ship + (high - ship) * part(t, 2, 12) - (high - low) * part(t, 26, 35);
  else out.y = low + (high - low) * (1 - part(t, 26, 35)) + (high - low) * part(t, 36, 44) - (high - ship) * part(t, 57, 64);
  out.loaded = t > 1.5 && t < 35.5;
  return out;
}

/** The tractor that takes the boxes of the working crane away, behind the wall: { x, box: does it carry the container }. */
export function truckAt(time, out = {}) {
  const t = ((time % LIFT.round) + LIFT.round) % LIFT.round, x = CRANES.find((c) => c.works).x;
  out.x = t < 37 ? x - 112 * (1 - part(t, 4, 24)) : x + 250 * Math.min(1, (t - 37) / 26) ** 1.6;
  out.box = t >= 35.5 && t < 63;
  return out;
}
/** Colours of the lamps, linear: old sodium lamps and white floodlights. */
export const SODIUM = [1, 0.47, 0.13], WHITE = [0.82, 0.93, 1];

/** The railway behind the northern stretch: its line, the shed the train comes out of (x), wagons and speed. */
export const RAIL = { z: -488, shed: 436, end: -700, pitch: 14.2, wagons: 26, speed: 16, half: 6 };
/** x of the locomotive at a time; it runs toward -x, the wagons follow. */
export const trainAt = (time) => RAIL.shed + 12 - ((time * RAIL.speed + 1393) % (RAIL.shed - RAIL.end + RAIL.wagons * RAIL.pitch));
/** The hull on the slipway, its bow over the dry dock hairpin: middle, scale of the ship at the quay. */
export const YARD_SHIP = { x: -48, y: 3.7, z: -190, scale: 0.55 };
/** Hall over the road: road distance of its ends, height of the eaves. */
/** Works of the refinery (units.js): width, depth, height. */
export const WORKS = { frame: [25, 13, 23], control: [27, 11, 9], heater: [15, 11, 34], cooler: [31, 10, 13] };
/** The dry dock hall: where the road enters and leaves it, height of the eave, of the opening for the road, width of the bay with the dock. */
export const HALL = { from: 1836, to: 1922, high: 16, gate: 9.4, dock: 22 };

/** Distance from a point along a direction to the first wall, or Infinity. */
export function wallAt(walls, x, z, dx, dz) {
  let best = Infinity;
  for (const w of walls) {
    const ex = w.x2 - w.x1, ez = w.z2 - w.z1, den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-9) continue;
    const ax = w.x1 - x, az = w.z1 - z, t = (ax * ez - az * ex) / den, u = (ax * dz - az * dx) / den;
    if (t > 0 && t < best && u >= 0 && u <= 1) best = t;
  }
  return best;
}

/** Free ground: beyond(x, z) = m outside the walls (40 at most), take(...) = reserve an upright box if nothing is there yet. */
function createSite(track) {
  const SIDE = 40, cells = new Map(), key = (x, z) => Math.floor(x / SIDE) * 4096 + Math.floor(z / SIDE), taken = new Map();
  for (let d = 0; d < track.length; d += 2) {
    const a = track.pointAt(d), p = { x: a.x, z: a.z, nx: a.nx, nz: a.nz, left: wallAt(track.walls, a.x, a.z, a.nx, a.nz), right: wallAt(track.walls, a.x, a.z, -a.nx, -a.nz) };
    const k = key(p.x, p.z); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(p);
  }
  const beyond = (x, z) => {
    let best = 1e9, out = SIDE;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const p of cells.get(key(x + i * SIDE, z + j * SIDE)) ?? []) {
      const dx = x - p.x, dz = z - p.z, d = Math.sqrt(dx * dx + dz * dz);
      if (d < best) { best = d; out = d - (dx * p.nx + dz * p.nz > 0 ? p.left : p.right); }
    }
    return Math.min(SIDE, out);
  };
  const corners = (b) => { const c = Math.cos(b.yaw), s = Math.sin(b.yaw); return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([i, j]) => [b.x + (i * b.w * c + j * b.d * s) / 2, b.z + (-i * b.w * s + j * b.d * c) / 2]); };
  const apart = (a, b) => {
    for (const { yaw } of [a, b]) for (const [ux, uz] of [[Math.cos(yaw), -Math.sin(yaw)], [Math.sin(yaw), Math.cos(yaw)]]) {
      let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
      for (const [x, z] of a.c) { const v = x * ux + z * uz; a0 = Math.min(a0, v); a1 = Math.max(a1, v); }
      for (const [x, z] of b.c) { const v = x * ux + z * uz; b0 = Math.min(b0, v); b1 = Math.max(b1, v); }
      if (a1 <= b0 + 1e-3 || b1 <= a0 + 1e-3) return true;
    }
    return false;
  };
  const near = (b) => { const r = (b.w + b.d) / 2, out = []; for (let i = Math.floor((b.x - r) / SIDE); i <= Math.floor((b.x + r) / SIDE); i++) for (let j = Math.floor((b.z - r) / SIDE); j <= Math.floor((b.z + r) / SIDE); j++) out.push(i * 4096 + j); return out; };
  return {
    beyond,
    /** w along the box's own x, d along its z; clear: m to the wall of the road. force: reserve in any case. */
    take(x, z, w, d, yaw = 0, clear = 1.2, force = false) {
      const b = { x, z, w, d, yaw }; b.c = corners(b);
      const keys = near(b);
      if (!force) {
        const n = Math.ceil(w / 5), m = Math.ceil(d / 5), c = Math.cos(yaw), s = Math.sin(yaw);
        for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
          const u = (i / n - 0.5) * w, v = (j / m - 0.5) * d, px = x + u * c + v * s, pz = z - u * s + v * c;
          if (beyond(px, pz) < clear || isSea(px, pz) || isSea(px + 3, pz) || isSea(px, pz + 3)) return false;
        }
        for (const k of keys) for (const o of taken.get(k) ?? []) if (!apart(b, o)) return false;
      }
      for (const k of keys) { if (!taken.has(k)) taken.set(k, []); taken.get(k).push(b); }
      return true;
    },
  };
}

/**
 * The seven parts of the lap: where they begin (m along the road), the colour of the band on the walls (linear), the light of their lamps.
 */
export const ZONES = [
  { key: 'quay', from: 2620, color: [0.62, 0.05, 0.02], lamp: SODIUM },
  { key: 'terminal', from: 330, color: [0.02, 0.13, 0.6], lamp: WHITE },
  { key: 'town', from: 962, color: [0.42, 0.13, 0.04], lamp: [1, 0.56, 0.24] },
  { key: 'rail', from: 1250, color: [0.7, 0.36, 0.01], lamp: SODIUM },
  { key: 'refinery', from: 1560, color: [0.03, 0.36, 0.1], lamp: [0.78, 1, 0.72] },
  { key: 'dock', from: 1830, color: [0.02, 0.34, 0.4], lamp: [0.72, 0.9, 1] },
  { key: 'sea', from: 2200, color: [0.03, 0.12, 0.4], lamp: [1, 0.7, 0.4] },
];
/** Index into ZONES at a road distance. */
export const zoneAt = (d) => { let k = 0; for (let i = 1; i < ZONES.length; i++) if (d >= ZONES[i].from) k = i; return d >= ZONES[0].from ? 0 : k; };
/**
 * The meet behind the outer wall of the hairpin in the container yard; x along the road, +z toward it, its middle `o` m behind the wall.
 * deck: the ramp [x0, x1, z0, z1], `high` m; cars [x, z, yaw, light under the sills]; show: the one on a container; back: z of the wall
 * of containers, `rows` of them; people [x, y, z, sitting]
 */
export const MEET = {
  d: 752, side: -1, o: 15.5, w: 44, deep: 27, deck: [-14.5, 11.5, -6.8, 2.2], high: 0.95, back: -10.4, rows: 3, fires: [[-10.4, 7], [10.6, 5.6]],
  cars: [[-11.2, -2.2, 0.42, [1, 0.35, 0.05]], [-4.8, -2.4, 0.2, [0.65, 0.08, 1]], [1.6, -2.4, -0.2, [0.3, 1, 0.1]], [8, -2.2, -0.42, [0.1, 0.5, 1]]], show: [16.4, 0, -0.06, [1, 0.06, 0.4]],
  people: [
    [-18.6, 0, 8.4], [-17.3, 0, 9.4], [-14.2, 0, 9.8], [-13.3, 0, 8.8], [-12.1, 0, 10], [-9, 0, 9.6], [-7.9, 0, 8.9], [-3.6, 0, 10.6], [-2.7, 0, 9.8], [2.4, 0, 10.4], [3.4, 0, 9.7], [4.3, 0, 10.5], [8.6, 0, 9.4], [9.7, 0, 8.5], [12.4, 0, 8.6], [13.3, 0, 9.3], [18.8, 0, 7.8],
    [-16.6, 0, 4], [-8, 0.95, 0.6], [-7.3, 0.95, -0.4], [-1.6, 0.95, 0.9], [4.9, 0.95, 0.4], [5.5, 0.95, -0.7], [-11.2, 7.8, -9.9], [-9.8, 7.8, -9.8], [8.3, 7.8, -9.9], [9.5, 7.8, -9.7], [-13.4, 7.8, -9.35, true], [11.6, 7.8, -9.35, true], [12.5, 7.8, -9.35, true], [16.2, 2.6, 6, true], [16.9, 2.6, 6, true],
  ],
};

/** A crane on wheels takes a container along over the straight: from and to in m of the lap, the underside of its box, its legs beside the road. */
export const RIDE = { from: 820, to: 930, box: 9, leg: 11.4, round: 76 };
/** Where it is, 0 at `from` .. 1 at `to`: it rolls, waits, rolls back. */
export function rideAt(time) { const t = (((time % RIDE.round) + RIDE.round) % RIDE.round) / RIDE.round * 2, u = Math.min(1, (t % 1) / 0.76), s = u * u * (3 - 2 * u); return t < 1 ? s : 1 - s; }

/** What spans the road where a part begins: the arch of the old town, the sign of the station. The other parts write their name on what stands there anyway (`titles`). */
const GATES = [[985, 2], [1272, 3]];

/** Railway bridge over the road: a point of it above the road, its direction (away from the station), height of the rails, and how far the
 *  railcar runs (m from that point; negative: inside the station). */
export const BRIDGE = { x: 31, z: -404, dx: 0.68, dz: -0.7332, y: 8.6, station: -92, half: 30, to: 620, cars: 3, pitch: 17 };
/** Place of the middle of the railcar on the bridge at a time: it waits in the station, runs out over the road, and comes back. */
export function railcarAt(time) {
  const run = BRIDGE.to - BRIDGE.station, go = run / 17, t = ((time + 22) % (2 * go + 22)), k = t < 8 ? 0 : t < 8 + go ? (t - 8) / go : t < 14 + go ? 1 : t < 14 + 2 * go ? 1 - (t - 14 - go) / go : 0;
  return BRIDGE.station + run * k * k * (3 - 2 * k);
}
/** Gantry crane over the ship on land: x of its two gates, z of its legs, height. */
export const GOLIATH = { x: 14, half: 11, z0: -206, z1: -124, high: 62 };
export const LIGHTHOUSE = { x: 700, z: 120, h: 26 };
/** Fireworks: seconds between two shows, rockets in one, when the first one starts, seconds between two rockets and for one to rise. */
export const FIREWORKS = { every: 64, rockets: 13, first: 9, gap: 1.35, rise: 1.5 };
/** The motorway: a line far around the port, and its height. */
export const WAY = [[-830, 20], [-760, -70], [-640, -240], [-500, -450], [-330, -590], [-60, -640], [220, -650], [430, -720], [535, -860]], DECK = 17;
/** Flare of the refinery. */
export const FLARE = { x: -352, z: -372, h: 74 };

/** Lamps of the hall for the light on its floor and walls, in its own axes (dock.js). */
function dockLamps(h, night = true) {
  const D = (h.row + h.wide / 2) / 2, out = [];
  for (let i = 0; i < 6; i++) for (const [z, power] of [[-HALL.dock / 2, 150], [D, 120]]) out.push({ x: ((i + 0.5) / 6 - 0.5) * h.long, y: h.high - 1.3, z, color: [0.8, 1, 0.92], power, reach: 36 });
  for (const x of [-22.8, -3, 13.4]) out.push({ x, y: 4.2, z: h.row + 2.3, color: [1, 0.78, 0.5], power: 42, reach: 13 }); // work lamps before the submarine
  out.push({ x: 6, y: 5.5, z: D - 4.6, color: [1, 0.6, 0.28], power: 36, reach: 11 }); // out of its open side
  if (night) for (const [x, y, z] of [[-51, 12, -17], [-51, 12, -5], [-51, 12, D - 5], [-51, 12, D + 5]]) out.push({ x, y, z, color: [1, 0.84, 0.62], power: 185, reach: 21, gate: true }); // on arms over the gate
  return out;
}

/**
 * @param {object} track contract Track of Hagane Harbor
 * @returns {object} everything has x, z and mostly yaw:
 *   masts { h, arm, color }: lamp posts behind the wall, the arm points to the road;  floods { y, color, power }: lamps on cranes and high masts;
 *   stacks { y, yaw, tone }: containers;  rtgs: cranes that ride over a block;  sheds { size 0|1 };  tanks, spheres, columns { r, h };
 *   houses { w, d, floors, flat, shop };  silo;  racks [[x, z, yaw]..]: pipes along the road;  crossings { a, b }: pipes over it;  fences: lines;  strings { a, b, y, posts }: ropes with lanterns;  gates { a, b, zone }: signs, a and b their posts;
 *   titles { yard, refinery, sea }: names of parts of the lap on a loaded transporter, a tank, an old hull;  boards { x, z, yaw, y, firm }: company signs on sheds;
 *   meet: where MEET stands;  ride { a, b, yaw, posts }: the way of the crane over the road, low lamps beside it;
 *   props { kind }: machines, cars, boats;  piers of the bridge;  hall { long, wide, high }: the roof over the road;
 *   lamps { x, y, z, color, power, reach, real? }: everything that throws light, for the light map (light.js); real: may light cars
 */
export function planPort(track) {
  const masts = [], stacks = [], floods = [], sheds = [], tanks = [], rtgs = [], spheres = [], columns = [], houses = [], racks = [], gates = [], props = [], piers = [], extra = [];
  const rnd = seeded(77), site = createSite(track), { take } = site;
  /** Both sides of the road at a distance: at(o, u) = the point o m behind the wall and u m along the road. */
  const beside = (d, s) => {
    const a = track.pointAt(d), hit = wallAt(track.walls, a.x, a.z, a.nx * s, a.nz * s), yaw = Math.atan2(-a.tz, a.tx);
    return { a, hit, yaw: s > 0 ? yaw : yaw + Math.PI, along: yaw, at: (o, u = 0) => [a.x + a.nx * s * (hit + o) + a.tx * u, a.z + a.nz * s * (hit + o) + a.tz * u] };
  };
  // ---- what has its fixed place
  for (const c of CRANES) for (const z of [CRANE.land, CRANE.sea]) take(c.x, z, 27, 2.6, 0, 0, true);
  take(110, LIFT.leave, 480, 3.6, 0, 0, true);
  take((RAIL.shed + RAIL.end) / 2, RAIL.z, RAIL.shed - RAIL.end, 2 * RAIL.half, 0, 0, true); take(RAIL.shed + 54, RAIL.z, 112, 24, 0, 0, true);
  take(-120, RAIL.z - 15, 700, 18, 0, 0, true); // sidings
  const k = YARD_SHIP.scale; take(YARD_SHIP.x + k * (SHIP.x0 + SHIP.x1) / 2, YARD_SHIP.z + k * (SHIP.z0 + SHIP.z1) / 2, k * (SHIP.x1 - SHIP.x0) + 8, k * (SHIP.z1 - SHIP.z0) + 9, 0, 0, true);
  for (const z of [GOLIATH.z0, GOLIATH.z1]) take(GOLIATH.x, z, 2 * GOLIATH.half + 8, 5, 0, 0, true);
  take(FLARE.x, FLARE.z, 9, 9, 0, 0, true);
  const a0 = track.pointAt(HALL.from), a1 = track.pointAt(HALL.to), long = Math.hypot(a1.x - a0.x, a1.z - a0.z);
  let wide = 0;
  for (let d = HALL.from; d <= HALL.to; d += 2) { const a = track.pointAt(d), off = Math.abs((a.x - a0.x) * (a1.z - a0.z) - (a.z - a0.z) * (a1.x - a0.x)) / long; for (const s of [1, -1]) wide = Math.max(wide, off + wallAt(track.walls, a.x, a.z, a.nx * s, a.nz * s)); }
  const bay = 2 * wide + 2.4, hyaw = Math.atan2(-(a1.z - a0.z), a1.x - a0.x), aside = HALL.dock / 2; // the dock lies beside the road, toward the way back
  const hall = { x: (a0.x + a1.x) / 2 + Math.sin(hyaw) * aside, z: (a0.z + a1.z) / 2 + Math.cos(hyaw) * aside, yaw: hyaw, long, wide: bay + HALL.dock, high: HALL.high, gate: HALL.gate, row: bay - (bay + HALL.dock) / 2 };
  take(hall.x, hall.z, long + 2, hall.wide + 3, hall.yaw, 0, true);
  // The bridge: its station, and piers wherever the ground is free.
  const byaw = Math.atan2(-BRIDGE.dz, BRIDGE.dx), on = (v) => [BRIDGE.x + BRIDGE.dx * v, BRIDGE.z + BRIDGE.dz * v];
  const station = { x: on(BRIDGE.station)[0], z: on(BRIDGE.station)[1], yaw: byaw, w: 2 * BRIDGE.half, d: 15 };
  take(station.x, station.z, station.w + 2, station.d + 2, byaw, 0, true);
  for (let v = BRIDGE.station + BRIDGE.half + 6; v < BRIDGE.to + 40; v += 3) if (!piers.length || v - piers.at(-1).v > 21) { const [x, z] = on(v); if (take(x, z, 2.4, 6, byaw, 1.4)) piers.push({ v, x, z, yaw: byaw }); }
  for (const [d, zone] of GATES) { const l = beside(d, 1), r = beside(d, -1), a = l.at(1.1), b = r.at(1.1); gates.push({ a, b, zone, tx: l.a.tx, tz: l.a.tz }); for (const [x, z] of [a, b]) take(x, z, 1.4, 1.4, 0, 0, true); }

  const crossings = [1606, 1672, 1738, 1794].map((d) => { const l = beside(d, 1), r = beside(d, -1), a = l.at(1.5), b = r.at(1.5); take(...a, 4, 1.2, l.along, 0, true); take(...b, 4, 1.2, l.along, 0, true); return { a, b }; });
  // Wire fence right behind the walls of the working parts, strings of lamps over the street of the old town.
  const fences = [], strings = [];
  for (const s of [1, -1]) for (const [from, to] of [[436, 958], [1290, 1566], [1580, 1816], [2224, 2330]]) { const line = []; for (let d = from; d <= to; d += 3.5) line.push(beside(d, s).at(0.75)); fences.push(line); }
  for (let d = 1006; d < 1244; d += 21) strings.push({ a: beside(d, 1).at(2.25), b: beside(d + 4, -1).at(2.25), y: 6.7 });

  // ---- the meet, and the lanes of the crane that rides over the road
  const mb = beside(MEET.d, MEET.side), meet = { x: mb.at(MEET.o)[0], z: mb.at(MEET.o)[1], yaw: mb.yaw }, local = (x, z) => [meet.x + x * Math.cos(meet.yaw) + z * Math.sin(meet.yaw), meet.z - x * Math.sin(meet.yaw) + z * Math.cos(meet.yaw)];
  take(meet.x, meet.z, MEET.w, MEET.deep, meet.yaw, 0, true);
  for (let i = 0; i < 3; i++) for (let k = 0; k < MEET.rows; k++) { const [x, z] = local((i - 1) * 12.4, MEET.back); stacks.push({ x, y: k * 2.6, z, yaw: meet.yaw, tone: [6, 9, 1, 9, 6, 11, 3, 6, 9][i * 3 + k] }); }
  { const [x, z] = local(MEET.show[0], MEET.show[1]); stacks.push({ x, y: 0, z, yaw: meet.yaw + Math.PI / 2, tone: 9 }); }
  for (const [x, z, , c] of [...MEET.cars, MEET.show]) { const [u, v] = local(x, z); for (const s of [-1, 1]) extra.push({ x: u + Math.sin(meet.yaw) * s * 1.1, y: 2.4, z: v + Math.cos(meet.yaw) * s * 1.1, color: c, power: 9, reach: 6, inside: true }); }
  for (const [x, z] of MEET.fires) { const [u, v] = local(x, z); extra.push({ x: u, y: 3, z: v, color: [1, 0.42, 0.1], power: 20, reach: 11, inside: true }); }
  for (const [x, z, c, p] of [[-4, 9, [1, 0.62, 0.28], 46], [7, 9, [1, 0.62, 0.28], 46], [-14, 7, [1, 0.62, 0.28], 40], [15, 7, [1, 0.62, 0.28], 40], [-4, -6, [1, 0.12, 0.5], 60], [5, -6, [0.12, 0.6, 1], 60]]) { const [u, v] = local(x, z); extra.push({ x: u, y: 5, z: v, color: c, power: p, reach: 17, inside: true }); }
  const ra = track.pointAt(RIDE.from), rb = track.pointAt(RIDE.to), ride = { a: [ra.x, ra.z], b: [rb.x, rb.z], yaw: Math.atan2(-(rb.z - ra.z), rb.x - ra.x), posts: [] };
  { const l = Math.hypot(rb.x - ra.x, rb.z - ra.z), mx = (ra.x + rb.x) / 2, mz = (ra.z + rb.z) / 2, nx = -(rb.z - ra.z) / l, nz = (rb.x - ra.x) / l; for (const s of [1, -1]) take(mx + nx * s * (RIDE.leg + 0.3), mz + nz * s * (RIDE.leg + 0.3), l + 15, 3.4, ride.yaw, 0, true); }
  // No lamp post fits under it: low lamps on the fence light this stretch.
  for (let d = RIDE.from - 6, i = 0; d <= RIDE.to + 6; d += 15, i++) { const s = i % 2 ? 1 : -1, b = beside(d, s), [x, z] = b.at(0.75), [u, v] = b.at(-1.4); ride.posts.push({ x, z, yaw: b.yaw }); extra.push({ x: u, y: 5, z: v, color: WHITE, power: 75, reach: 21, inside: true }); }

  // ---- names of the parts on things beside the road, turned to those who come
  const titles = {}, facingBack = (d, x, z) => { const p = track.pointAt(d); return Math.atan2(p.x - x, p.z - z); };
  const spot = (name, from, to, w, dd, clear, o0) => {
    for (let o = o0; o < o0 + 9; o += 1.5) for (let d = from; d < to; d += 4) for (const s of [1, -1]) {
      const [x, z] = beside(d, s).at(o), yaw = facingBack(d - 42, x, z); if (!take(x, z, w, dd, yaw, clear)) continue;
      return (titles[name] = { x, z, yaw, d, s });
    }
    return null;
  };
  const sign = spot('yard', 366, 460, 19.4, 3.6, 1.6, 6); for (let k = 0; k < 3 && sign; k++) stacks.push({ x: sign.x, z: sign.z, y: 1.6 + k * 2.6, yaw: sign.yaw, tone: 6, name: 2 - k });
  const drum = spot('refinery', 1584, 1668, 16.5, 16.5, 2.4, 10); if (drum) tanks.push({ x: drum.x, z: drum.z, r: 7.4, h: 12, look: -1, yaw: 4.57 - Math.atan2(Math.cos(drum.yaw), Math.sin(drum.yaw)) });
  spot('sea', 2236, 2310, 15.5, 6, 1.8, 6);
  const old = titles.sea; if (old) take(old.x + Math.sin(old.yaw) * 8, old.z + Math.cos(old.yaw) * 8, 17, 9, old.yaw, 0, true);
  if (drum) take(drum.x + Math.sin(drum.yaw) * 17, drum.z + Math.cos(drum.yaw) * 17, 15, 17, drum.yaw, 0, true); // nothing before it
  for (const [t, y, color, out, power] of [[sign, 10.6, WHITE, 5, 60], [drum, 13, WHITE, 12, 260], [titles.sea, 8, [1, 0.7, 0.4], 8, 170]]) if (t) extra.push({ x: t.x + Math.sin(t.yaw) * out, y, z: t.z + Math.cos(t.yaw) * out, color, power, reach: 26, inside: true });

  // ---- lamp posts: one after the other on both sides, with dark road between their pools of light, in the light of their part
  let side = 1;
  for (let d = 20; d < track.length - 12; d += 47) {
    const a = track.pointAt(d);
    if ((a.z > -30 && a.x > -75 && a.x < 330) || (d > HALL.from - 14 && d < HALL.to + 14)) continue; // cranes and high masts light the quay
    for (const s of [side, -side]) {
      const { hit, at } = beside(d, s), [x, z] = at(1.3), [fx, fz] = at(3);
      if (hit > 16 || isSea(fx, fz) || !take(x, z, 0.9, 0.9, 0, 0.5)) continue;
      masts.push({ x, z, yaw: Math.atan2(-a.nx * s, -a.nz * s), h: 11, arm: 3, color: ZONES[zoneAt(d)].lamp }); side = -side;
      break;
    }
  }
  for (const c of CRANES) {
    for (const s of [-1, 1]) floods.push({ x: c.x + s * 7.5, y: CRANE.portal - 0.5, z: -4 + s * 5, color: WHITE, power: 120, reach: 40 });
    if (!c.up) floods.push({ x: c.x, y: CRANE.girder - 1, z: 40, color: WHITE, power: 700, reach: 80 });
  }
  const mast = (x, z, color, power, real = false) => { if (real || take(x, z, 3, 3, 0, 4)) floods.push({ x, y: 27, z, color, power, reach: 62, mast: true, real }); };
  for (let x = -92; x < 340; x += 78) { mast(x, -31, SODIUM, 520, true); take(x, -31, 3, 3, 0, 0, true); }

  // ---- containers: straight blocks with lanes between them. A block belongs mostly to one line and is highest in its middle.
  const pile = (x, z, top, tone, inner = false) => { for (let i = inner ? Math.max(0, top - 3) : 0; i < top; i++) stacks.push({ x, y: i * 2.6, z, yaw: rnd() < 0.5 ? 0 : Math.PI, tone: rnd() < 0.72 ? tone : -1 }); };
  const LONG = 12.7, ROW = 2.62;
  const block = (x0, z0, bays, rows, top, clear = 4) => {
    const tone = Math.floor(rnd() * 12), got = [], full = [];
    for (let i = 0; i < bays; i++) for (let r = 0; r < rows; r++) {
      const x = x0 + (i - (bays - 1) / 2) * LONG, z = z0 + (r - (rows - 1) / 2) * ROW;
      if (take(x, z, 12.3, 2.5, 0, clear)) { full[i * rows + r] = true; got.push([x, z, i, r]); }
    }
    for (const [x, z, i, r] of got) {
      const end = i === 0 || i === bays - 1, hidden = r > 0 && r < rows - 1 && full[i * rows + r - 1] && full[i * rows + r + 1] && !end;
      pile(x, z, Math.max(1, top - (end ? 1 + Math.floor(rnd() * 2) : 0) - Math.floor(rnd() * 1.8)), rnd() < 0.7 ? tone : Math.floor(rnd() * 12), hidden && top > 3);
    }
    return got.length;
  };
  // Beside the quay road one low row right behind the wall, then blocks.
  for (let x = -118; x < 322; x += LONG) if (Math.abs(x - 34) > 26 && Math.floor(x / 52) % 3 && take(x, -19.6, 12.3, 2.5, 0, 1.2)) pile(x, -19.6, 1 + Math.floor(rnd() * 2.6), Math.floor(x / 52) & 7);
  for (let i = 0; i < 5; i++) block(-46 + i * 81, -45, 5, 7, 4 + (i % 2), 2);
  // The terminal: blocks on both sides of the road, cranes on wheels over some of them.
  const crane = (x, z) => { for (const s of [1, -1]) if (site.beyond(x - 5, z + s * 11.4) < 2.5 || site.beyond(x + 5, z + s * 11.4) < 2.5 || isSea(x + 6, z + s * 12)) return; if (take(x, z - 11.4, 11, 2, 0, 2) && take(x, z + 11.4, 11, 2, 0, 2)) { rtgs.push({ x, z, yaw: 0 }); extra.push({ x, y: 18, z: z - 6, color: WHITE, power: 190, reach: 34 }, { x, y: 18, z: z + 6, color: WHITE, power: 190, reach: 34 }); } };
  for (let j = 0; j < 16; j++) for (let i = 0; i < 6; i++) {
    const x = 168 + i * 79, z = -78 - j * 26.5;
    if ((z < -340 && x < 300) || (z < -300 && x < 220)) continue;
    if (block(x, z, 5, 6, 3 + ((i * 5 + j * 3) % 4)) > 12 && (i + j) % 3 === 1) crane(x + ((i * 7 + j * 11) % 5 - 2) * 9, z);
    if (j % 3 === 1) mast(x + 39.5, z, WHITE, 330);
  }

  // ---- the old harbour town: houses wall to wall along the street, a grain silo above them
  const row = (from, to, make) => { for (const s of [1, -1]) for (let d = from; d < to;) d += make(d, s) || 2; };
  let silo = null, names = 0, walls = 0; const before = { 1: null, '-1': null };
  for (const [d, s, o] of [[1188, 1, 24], [1188, -1, 24], [1160, 1, 26], [1215, -1, 26], [1140, -1, 26]]) {
    const b = beside(d, s), [x, z] = b.at(o); if (!take(x, z, 50, 26, b.yaw, 6)) continue;
    silo = { x, z, yaw: b.yaw }; break;
  }
  row(968, 1246, (d, s) => {
    const w = [15, 21, 12, 18, 25][Math.floor(rnd() * 5)], dd = 10 + Math.floor(rnd() * 3) * 1.5, b = beside(d + w / 2, s), [x, z] = b.at(2.6 + dd / 2);
    if (!take(x, z, w, dd, b.yaw, 2)) return 0;
    const n = houses.length, floors = 2 + Math.floor(rnd() * 3.2); houses.push({ x, z, yaw: b.yaw, w, d: dd, floors, flat: rnd() < 0.55, tone: n % 5, shop: n % 3 !== 2, sign: n % 3 !== 2 ? (names++ + (s < 0 ? 3 : 0)) % 8 : -1 });
    // An old painting on the end that shows above a lower neighbour, or beside a gap, to those who come. side: its local x; free: from this height on.
    const own = houses[n], last = before[s]; before[s] = { d: d + w, floors }; const low = !last || d - last.d > 4 ? 0.6 : 3.9 + (last.floors - 1) * 3.3 + 1.6; if (3.6 + (floors - 1) * 3.3 - low > 3.2) { own.side = -s; own.free = low; own.wall = walls++ % 5; }
    const [lx, lz] = b.at(1.4); extra.push({ x: lx, y: 3.4, z: lz, color: [1, 0.55, 0.22], power: 22, reach: 15, inside: true });
    return w + 0.6;
  });

  // The ropes end at a house or at a post of their own; every second lantern lights the street.
  for (const l of strings) {
    l.posts = [l.a, l.b].map(([x, z]) => !houses.some((h) => { const c = Math.cos(h.yaw), n = Math.sin(h.yaw), u = (x - h.x) * c - (z - h.z) * n, v = (x - h.x) * n + (z - h.z) * c; return Math.abs(u) < h.w / 2 && Math.abs(v) < h.d / 2 + 1; }));
    for (const t of [0.22, 0.5, 0.78]) extra.push({ x: l.a[0] + (l.b[0] - l.a[0]) * t, y: 5.1, z: l.a[1] + (l.b[1] - l.a[1]) * t, color: [1, 0.52, 0.19], power: 11, reach: 14, inside: true });
  }

  // ---- sheds and tanks
  const shed = (x, z, yaw, size, clear) => { const [w, dd] = SHEDS[size]; if (!take(x, z, w + 1, dd + 1, yaw, clear)) return false; sheds.push({ x, z, yaw, size }); return true; };
  const tank = (x, z, r, h, clear) => { if (!take(x, z, r * 2 + 2, r * 2 + 2, 0, clear)) return false; tanks.push({ x, z, r, h, look: (tanks.length * 5 + (r > 10 ? 1 : 0)) % 4 }); return true; };
  // Goods sheds of the rail yard, workshops of the dock, the fish market by the sea.
  for (const [from, to] of [[1258, 1545], [2050, 2196], [2262, 2330]]) row(from, to, (d, s) => { const b = beside(d + 17, s), [x, z] = b.at(5.5 + SHEDS[1][1] / 2); return shed(x, z, b.yaw, 1, 3) ? 37 : 0; });

  // ---- the refinery: its works close to the road, pipes on racks right beside it, columns, spheres and tanks behind them
  const units = [];
  ['frame', 'control', 'cooler', 'frame', 'heater', 'frame', 'heater'].forEach((kind, i) => {
    const [w, dd, h] = WORKS[kind];
    for (let o = 9.5; o < 32; o += 2.5) for (let k = 0; k < 58; k++) {
      const d = 1584 + ((i * 53 + k * 4) % 232), b = beside(d, (i + (k > 28 ? 1 : 0)) % 2 ? 1 : -1), [x, z] = b.at(o + dd / 2), yaw = b.yaw;
      if (!take(x, z, w + 3, dd + 4, yaw, 3)) continue;
      const to = Math.atan2(b.a.x - x, b.a.z - z); units.push({ kind, x, z, yaw: Math.cos(to - yaw) > 0 ? yaw : yaw + Math.PI, w, d: dd, h });
      const u = units.at(-1); for (const e of [-0.28, 0.28]) extra.push({ x: u.x + Math.cos(u.yaw) * e * w + Math.sin(u.yaw) * (dd / 2 + 3.4), y: 8, z: u.z - Math.sin(u.yaw) * e * w + Math.cos(u.yaw) * (dd / 2 + 3.4), color: kind === 'heater' ? [1, 0.6, 0.28] : kind === 'control' ? [1, 0.8, 0.52] : [0.85, 1, 0.78], power: 52, reach: 19, inside: true });
      return;
    }
  });
  for (const s of [1, -1]) {
    let line = [];
    for (let d = 1580; d <= 1812; d += 8) { const b = beside(d, s), [x, z] = b.at(5); if (take(x, z, 7.6, 4, b.yaw, 2.4)) line.push([x, z, b.along]); else { if (line.length > 2) racks.push(line); line = []; } }
    if (line.length > 2) racks.push(line);
  }
  for (let d = 1575; d < 1822; d += 6) for (const s of [1, -1]) for (let o = 13; o < 74; o += 5) {
    const b = beside(d, s), [x, z] = b.at(o), kind = rnd();
    if (x > -178 && z > -400) continue;
    if (kind < 0.3 && columns.length < 26) { const r = 1.3 + rnd() * 1.7, h = 20 + rnd() * 34; if (take(x, z, r * 2 + 3.4, r * 2 + 3.4, 0, 8)) columns.push({ x, z, r, h }); }
    else if (kind < 0.4 && spheres.length < 5) { if (take(x, z, 20, 20, 0, 8)) spheres.push({ x, z, r: 8 }); }
    else if (kind < 0.6) tank(x, z, o > 30 ? 13 : 8, o > 30 ? 15 : 11, 8);
  }
  for (const c of columns) extra.push({ x: c.x + c.r + 2, y: 9, z: c.z, color: [0.85, 1, 0.75], power: 110, reach: 26, inside: true });
  extra.push({ x: FLARE.x, y: FLARE.h, z: FLARE.z, color: [1, 0.45, 0.12], power: 1500, reach: 150 });

  // ---- machines, vehicles, boats
  const prop = (kind, x, z, w, d, yaw, clear = 2) => { if (!take(x, z, w, d, yaw, clear)) return false; props.push({ kind, x, z, yaw }); return true; };
  // New cars wait for their ship beside the sea, in rows under high masts.
  for (const x of [-350, -285, -220]) mast(x, -28, WHITE, 420);
  for (let z = 8; z > -84; z -= 7.4) for (let x = -372; x < -196; x += 2.9) if (Math.floor((x + 372) / 2.9) % 12 !== 11 && rnd() < 0.93) prop('car', x, z, 2.2, 4.9, Math.PI / 2, 5);
  for (const [x, z, yaw] of [[-296, 72.5, 0.05], [-330, 73, 3.1], [-264, 73.5, 0.02], [-372, 72, 0.08], [-352, 80, 3.2]]) props.push({ kind: 'boat', x, z, yaw });
  for (const [x, z] of [[-505, -70], [-560, 30], [-640, -40]]) if (take(x, z, 8, 8, 0, 6)) props.push({ kind: 'turbine', x, z, yaw: 0.5 });
  for (const [d, s, o] of [[2040, 1, 9], [2040, -1, 9], [2075, 1, 26], [1940, 1, 10], [2110, -1, 28], [2140, 1, 26]]) { const b = beside(d, s), [x, z] = b.at(o); prop('section', x, z, 14, 12, b.yaw + 0.2, 3); }
  // Along the road: every few metres something small that the light can catch.
  const LITTLE = { quay: ['truck', 'forklift', 'crates'], terminal: ['truck', 'cones', 'reach', 'drums', 'truck', 'crates', 'cones'], town: ['parked', 'van', 'crates', 'parked'], rail: ['crates', 'forklift', 'drums', 'parked'], refinery: ['drums', 'van', 'truck'], dock: ['drums', 'plates', 'forklift', 'plates'], sea: ['parked', 'nets', 'van', 'crates'] };
  const SIZE = { truck: [16, 3], reach: [11, 4.4], forklift: [4, 1.6], crates: [3.6, 2.4], cones: [3, 1], van: [5.3, 2.2], parked: [5.1, 2.1], drums: [2.6, 1.6], plates: [7, 3], nets: [4, 2.4] };
  for (let d = 30, i = 0; d < track.length - 10; d += 13, i++) for (const s of [1, -1]) {
    const list = LITTLE[ZONES[zoneAt(d)].key], kind = list[(i * 7 + (s > 0 ? 0 : 3)) % list.length], [w, dd] = SIZE[kind], b = beside(d, s), [x, z] = b.at(1.6 + dd / 2 + rnd() * 1.5);
    if (!(d > HALL.from - 10 && d < HALL.to + 10)) prop(kind, x, z, w, dd, b.along + (rnd() < 0.5 ? 0 : Math.PI), 1);
  }

  // ---- the ground inside and behind: low sheds, a few blocks, tanks; the tall landmarks show above them
  for (let z = -72; z > -470; z -= 44) for (let x = -520; x < 150; x += 76) {
    const jx = x + (rnd() - 0.5) * 14, jz = z + (rnd() - 0.5) * 8, kind = rnd();
    if (jx < -430 && jz > -190 && kind < 0.5) continue;
    if (kind < 0.42 && shed(jx, jz, rnd() < 0.7 ? 0 : Math.PI, 0, 9)) continue;
    if (kind < 0.55 && jx < -120 && tank(jx, jz, 14, 17, 9)) { tank(jx + 31, jz, 14, 17, 9); continue; }
    if (kind > 0.6) block(jx, jz, 4, 5, 2 + Math.floor(rnd() * 3), 7);
    if (kind > 0.5) mast(jx + 34, jz, kind > 0.8 ? WHITE : SODIUM, 300);
  }

  // Companies hang their sign on the sheds beside the road.
  const boards = sheds.filter((h) => h.size === 1 || site.beyond(h.x, h.z) < 39).map((h, i) => ({ x: h.x, z: h.z, yaw: h.yaw, v: SHEDS[h.size][1] / 2, y: h.size ? 7.5 : 11, firm: (i * 3 + 1) % 8 }));

  const tubes = dockLamps(hall).map((l) => ({ ...l, x: hall.x + Math.cos(hall.yaw) * l.x + Math.sin(hall.yaw) * l.z, z: hall.z - Math.sin(hall.yaw) * l.x + Math.cos(hall.yaw) * l.z, inside: true, hall: true }));
  const lamps = [
    ...masts.map((m) => ({ x: m.x + Math.sin(m.yaw) * m.arm, y: m.h - 0.3, z: m.z + Math.cos(m.yaw) * m.arm, color: m.color, power: 170, reach: 36, real: true })),
    ...floods.map(({ x, y, z, color, power, reach, real }) => ({ x, y, z, color, power, reach, real: !!real })), ...tubes, ...extra,
    // Lamps over the gates of the sheds: each draws its own pool on wall and ground.
    ...sheds.filter((h) => h.size === 1 || site.beyond(h.x, h.z) < 39).flatMap((h) => {
      const [w, d] = SHEDS[h.size], n = Math.max(2, Math.round(w / 11)), c = Math.cos(h.yaw), e = Math.sin(h.yaw);
      return Array.from({ length: n }, (_, k) => { const u = ((k + 0.5) / n - 0.5) * w, v = d / 2 + 1.6; return { x: h.x + u * c + v * e, y: 5, z: h.z - u * e + v * c, color: SODIUM, power: 20, reach: 13, inside: true }; });
    }),
  ];
  return { masts, floods, stacks, rtgs, sheds, tanks, spheres, columns, houses, silo, station, piers, units, racks, crossings, gates, titles, boards, fences, strings, props, meet, ride, hall, tubes, lamps };
}
/** Length and depth of the two kinds of sheds, m. */
export const SHEDS = [[62, 30], [34, 18]];
