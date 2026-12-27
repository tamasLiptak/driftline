// Where the land of the Akagane Expressway ends and how high it lies: a coast with a cape in the west, the open sea in the
// north (-z), a bay under the great bridge, hills between coast and city. Pure functions, no three.js.
import { STATION, rimOf } from '../../track/stations.js';
import { ROUTE, flares, flareAt } from '../../track/routes.js';
import { OTHER_SIDE } from './oncoming.js';
import { depthIn } from './tubeLight.js';
import { shapeFalls, fallsOf } from './passNature.js';
import { hamletOf, shapeHamlet } from './passVillage.js';
import { cutLand, cutOf, topOut } from './cuts.js';
import { highlandOf, lakeAt } from './highland.js';
import { createRange } from './range.js';
import { reliefAt } from './relief.js';
import { bankAt } from './passEdge.js';
import { fbm2, noise2, smooth, clamp01 } from '../noise.js';

/** m: level of the sea; the flat ground of the city. */
export const SEA = -10.4, FLAT = -7.4;
/** How far away something is still drawn (m) for a car at the height y: from the mountain one looks over all of it. */
export const reach = (m, y) => m + Math.max(0, Math.min(270, y - 40)) * 13;
/** Everything that is modelled as land lies in here; beyond stand the mountains of mountain.js. */
export const REGION = { minX: -2500, maxX: 3700, minZ: -1250, maxZ: 4600 };

/** The shore, land on its right hand going from west to east. */
const COAST = [[-4500, 2500], [-2600, 2050], [-1750, 1560], [-1180, 1190], [-1010, 950], [-1005, 760], [-1020, 560], [-1130, 430], [-1215, 250], [-1190, 60], [-1090, -90], [-930, -185], [-760, -165], [-600, -118], [-440, -96], [-240, -88], [-60, -94],
  [150, -66], [330, -92], [430, -150], [520, -150], [620, -196], [760, -262], [900, -240], [1060, -214], [1170, -240], [1280, -345], [1390, -405], [1432, -330], [1420, -230], [1350, -90], [1290, 60], [1330, 180], [1560, 240], [1900, 262], [2200, 255], [2360, 130], [2352, -40], [2372, -170], [2470, -215],
  [2580, -120], [2640, 60], [2720, 210], [2830, 285], [2960, 330], [3080, 480], [3120, 900], [3040, 1240], [2860, 1480], [2700, 1560], [2900, 1900], [3300, 2300], [4500, 2900]];
const ISLANDS = [{ x: 255, z: -640, r: 78, high: 34 }, { x: 330, z: -585, r: 30, high: 11 }, { x: 1010, z: -930, r: 120, high: 52 }, { x: -760, z: -720, r: 52, high: 23 }, { x: 2960, z: -420, r: 90, high: 38 }];
const DEEP_SOUTH = 9000;
/** Crest of the mountain south of the city: x, z, m above the sea. The pass lies on its northern flank. */
const CREST = [[-2700, 2900, 60], [-1900, 2850, 230], [-1300, 2820, 400], [-700, 2960, 560], [-150, 3170, 700], [250, 3230, 655], [700, 3080, 610], [1150, 3010, 690], [1700, 2870, 560], [2250, 2800, 400], [2800, 2720, 210], [3500, 2700, 40]];
/** Height of that mountain, m; nothing in the city. */
export function massif(x, z) {
  if (z < 1660) return 0;
  let i = 0; while (i < CREST.length - 2 && x > CREST[i + 1][0]) i++;
  const a = CREST[i], b = CREST[i + 1], t = clamp01((x - a[0]) / (b[0] - a[0])), s = t * t * (3 - 2 * t), top = a[2] + (b[2] - a[2]) * s, crest = a[1] + (b[1] - a[1]) * s + 130 * (noise2(x * 0.0021, 3, 0, 91) - 0.5);
  // Spurs run down to the city, gullies between them; the crest itself goes up and down.
  const spur = noise2(x * 0.0042 + 7, z * 0.0011, 0, 93) - 0.5, rough = fbm2(x * 0.0052, z * 0.0052, 4, 0, 95) - 0.5, k = z < crest ? clamp01((z - 1690) / (crest - 1690)) : clamp01(1 - (z - crest) / 1500);
  return Math.max(0, top * (0.75 * k + 0.25 * k * k) * (1 + 0.55 * spur * (1 - 0.6 * k) + 0.42 * rough) + 60 * k * (noise2(x * 0.0085, z * 0.0085, 0, 97) - 0.5));
}
const LIFT = [26, 330];          // m from a route: the land has its height up to the first, its own beyond the second
const onBridge = (o, u) => (o.def.bridges ?? []).some(([a, b]) => u >= a && u <= b);
const POLY = [...COAST, [4500, DEEP_SOUTH], [-4500, DEEP_SOUTH]];

function shoreDistance(x, z) {
  let best = Infinity, inside = false;
  for (let i = 0, j = POLY.length - 1; i < POLY.length; j = i++) {
    const [ax, az] = POLY[j], [bx, bz] = POLY[i], dx = bx - ax, dz = bz - az, t = clamp01(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)), ex = ax + dx * t - x, ez = az + dz * t - z, d = ex * ex + ez * ez;
    if (d < best) best = d;
    if ((az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
  }
  return Math.sqrt(best) * (inside ? 1 : -1);
}
/** m inland from the water's edge, negative at sea. */
export function inland(x, z) {
  let s = shoreDistance(x, z);
  if (Math.abs(s) < 400) s += (fbm2(x * 0.021, z * 0.021, 3, 0, 5) - 0.5) * 26;
  for (const o of ISLANDS) s = Math.max(s, o.r * (0.72 + 0.56 * noise2(x * 0.03 + o.x, z * 0.03, 0, 9)) - Math.hypot(x - o.x, z - o.z));
  return s;
}

const known = new WeakMap(), flaresOf = (track) => { if (!known.has(track.def)) known.set(track.def, flares(track.def)); return known.get(track.def); };
/** How far out from the edge of the paved ground a place lies, on either side. */
const beyond = (track, dist, lateral) => {
  const road = track.routeOf?.(dist);
  const side = lateral < 0 ? -1 : 1;
  if (road) {
    let edge = Math.max(road.half + road.def.runoff, flareAt(flaresOf(track), dist, side)) + 0.6;
    for (const s of track.stations ?? []) if (s.rest) { const u = track.apart(dist, s.at); if (u > s.rest.from - 4 && u < s.rest.to + 14) edge = Math.max(edge, side * (rimOf(u, side, s) - s.shift) + 0.5); }
    return side * lateral - edge;
  }
  if (lateral < 0) return -lateral - OTHER_SIDE - track.def.width / 2 - track.def.runoff - 0.9;
  let edge = Math.max(track.def.width / 2 + track.def.runoff, flareAt(flaresOf(track), dist)) + 0.6;
  for (const s of track.stations ?? []) { const u = track.apart(dist, s.at); if (Math.abs(u) < STATION.long) edge = Math.max(edge, rimOf(u, 1) + 0.5); }
  return lateral - edge;
};

/**
 * The land. `low` parts of the road run on a dam here (`dams`: from, to along the road), the rest stands on pillars or is a bridge.
 * @param {object} track contract Track of the Akagane Expressway
 */
export function createLand(track) { if (!lands.has(track)) lands.set(track, makeLand(track)); return lands.get(track); }
const lands = new WeakMap(); // one for each track: the hills are worked out once
function makeLand(track) {
  const L = track.length, routes = track.routes ?? [], tunnels = track.def.tunnels ?? [], dams = track.def.dams ?? [], high = highlandOf(track), falls = fallsOf(track), hamlet = hamletOf(track), at = {}, pt = {};
  /** 1 where the road lies on a dam. */
  const onDam = (d) => (d >= ROUTE ? !onBridge(track.routeOf(d), d - track.routeOf(d).base) : dams.some(([a, b]) => (a < b ? d >= a && d <= b : d >= a || d <= b)));
  // Coarse samples of the road, to know how near it is anywhere.
  const M = Math.round(L / 12), N = M + routes.reduce((n, o) => n + Math.ceil(o.length / 12) + 1, 0), rx = new Float32Array(N), rz = new Float32Array(N), ry = new Float32Array(N), deep = new Float32Array(N);
  let fill = M; for (const o of routes) for (let k = 0; k <= Math.ceil(o.length / 12); k++) { const u = Math.min(o.length, k * 12), p = track.pointAt(o.base + u, pt); rx[fill] = p.x; rz[fill] = p.z; ry[fill] = p.y; deep[fill++] = Math.max(0, ...(o.def.bridges ?? []).map(([a, b]) => Math.min(u - a, b - u))); }
  for (let i = 0; i < M; i++) { const p = track.pointAt((i / M) * L, pt); rx[i] = p.x - p.nx * OTHER_SIDE / 2; rz[i] = p.z - p.nz * OTHER_SIDE / 2; }
  // Only the samples that can be the nearest one anywhere in a cell are looked at there: the same answer as from all of them.
  const CELL = 64, SLACK = CELL * Math.SQRT2 + 0.01, cells = new Map(), reachOf = new Float64Array(N), pick = (from, to, cx, cz) => { let b = Infinity; for (let i = from; i < to; i++) { const dx = rx[i] - cx, dz = rz[i] - cz, d = reachOf[i] = dx * dx + dz * dz; if (d < b) b = d; } const list = [], far = (Math.sqrt(b) + SLACK) ** 2; for (let i = from; i < to; i++) if (reachOf[i] <= far) list.push(i); return Int32Array.from(list); };
  // Groups of samples far away count as one each in follow().
  const GROUP = 8, groups = []; for (let i = M; i < N; i += GROUP) { const g = { i, n: 0, x: 0, z: 0, y: 0, a: i, b: Math.min(N, i + GROUP) }; for (let k = i; k < g.b; k++) if (deep[k] === 0) { g.n++; g.x += rx[k]; g.z += rz[k]; g.y += ry[k]; } if (g.n) { g.x /= g.n; g.z /= g.n; g.y /= g.n; groups.push(g); } }
  const cellAt = (x, z) => {
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL), key = i * 65536 + j; let c = cells.get(key); if (c) return c;
    const cx = (i + 0.5) * CELL, cz = (j + 0.5) * CELL, own = N > M ? pick(M, N, cx, cz) : new Int32Array(0); c = { cx, cz, all: pick(0, N, cx, cz), own, close: null, far: null }; cells.set(key, c); return c;
  };
  /** The samples follow() weighs one by one in a cell, and the groups. */
  const weigh = (c) => {
    const { cx, cz } = c, close = [], far = [];
    for (const g of groups) if (Math.hypot(g.x - cx, g.z - cz) > 640) far.push(g.x, g.z, g.y, g.n); else for (let k = g.a; k < g.b; k++) if (deep[k] === 0) close.push(k);
    c.close = Int32Array.from(close); c.far = Float64Array.from(far); return c;
  };
  const roadNear = (x, z) => { const list = cellAt(x, z).all; let b = Infinity; for (let k = 0; k < list.length; k++) { const i = list[k], dx = rx[i] - x, dz = rz[i] - z, d = dx * dx + dz * dz; if (d < b) b = d; } return Math.sqrt(b); };
  /**
   * The land follows the routes: along them it rises to the height of the road, so that this lies on a flank and not on a dam. Under
   * their bridges it stays what it was. @returns {number} m
   */
  const follow = (x, z, h) => {
    let near = Infinity, at = 0, sum = 0, level = 0;
    const c = cellAt(x, z), { own } = c; for (let k = 0; k < own.length; k++) { const i = own[k], dx = rx[i] - x, dz = rz[i] - z, d = dx * dx + dz * dz; if (d < near) { near = d; at = i; } }
    const d = Math.sqrt(near); if (d > LIFT[1]) return h; if (!c.close) weigh(c); const { close, far } = c;
    for (let k = 0; k < close.length; k++) { const i = close[k], dx = rx[i] - x, dz = rz[i] - z, w = 1 / (dx * dx + dz * dz + 500) ** 2; sum += w; level += w * ry[i]; }
    for (let k = 0; k < far.length; k += 4) { const dx = far[k] - x, dz = far[k + 1] - z, w = far[k + 3] / (dx * dx + dz * dz + 500) ** 2; sum += w; level += w * far[k + 2]; }
    const k = (1 - smooth(LIFT[0], LIFT[1], d)) * (1 - smooth(4, 75, deep[at]));
    return h + (level / sum - 1.2 + 14 * smooth(22, 120, d) * (fbm2(x * 0.013, z * 0.013, 3, 0, 57) - 0.5) - h) * k;
  };
  /** How hilly the land is: not in the city, not at the harbour. */
  const wild = (x, z) => {
    const cx = Math.max(-90 - x, 0, x - 2480), cz = Math.max(700 - z, 0, z - 1720);
    return smooth(20, 330, Math.hypot(cx, cz)) * (1 - 0.85 * smooth(1120, 1420, x) * (1 - smooth(2550, 2720, x)) * (1 - smooth(1700, 2100, z)));
  };

  /** The carved mountains (range.js). They leave the land along the roads, around the lake and on the meadow of the summit as it is. */
  const own = (x, z) => { const w = smooth(0.35, 0.95, wild(x, z)) * smooth(1720, 2050, z); if (w <= 0 || (x > -1250 && x < 1000 && z < 2620)) return 0; const s = inland(x, z); return s < 20 ? 0 : w * smooth(20, 240, s) * smooth(95, 220, roadNear(x, z)) * (high ? smooth(-45, -120, lakeAt(x, z)) * (x > 400 && x < 760 && z < 2960 ? smooth(2880, 2960, z) : 1) : 1); };
  let range = null, asked = false; const mountains = () => { if (!asked) { asked = true; range = routes.length ? createRange((x, z) => plain(x, z), own) : null; } return range; };
  /** 0..1: how much a place belongs to the carved mountains; and what the water did there. */
  const alp = (x, z) => (z < 1700 ? 0 : mountains()?.share(x, z) ?? 0);

  /** The land as it was before water wore it down in detail: dev/range.mjs starts from it. */
  function rawAt(x, z, s = inland(x, z), near = roadNear(x, z)) {
    const h = plain(x, z, s, near), k = alp(x, z); return k > 0 ? h + (mountains().height(x, z) - h) * smooth(0, 1, k) : h;
  }
  const heightAt = (x, z, s = inland(x, z), near = roadNear(x, z)) => rawAt(x, z, s, near) + (z > 1700 && near > 24 && routes.length ? reliefAt(x, z) : 0);
  function plain(x, z, s = inland(x, z), near = roadNear(x, z)) {
    let h = s < 0 ? SEA - Math.min(7, -s * 0.22) : SEA + (FLAT - SEA) * smooth(0, 20, s) + 0.6 * smooth(20, 90, s);
    const isle = ISLANDS.find((o) => Math.hypot(x - o.x, z - o.z) < o.r * 1.4);
    if (isle && s > 0) h = SEA + isle.high * (1 - Math.exp(-s / (isle.r * 0.3))) * (0.75 + 0.5 * fbm2(x * 0.03, z * 0.03, 3, 0, 21));
    else if (s > 0) {
      const k = wild(x, z) * smooth(25, 260, s) * smooth(40, 290, near);
      if (k > 0) h += k * (12 + 74 * smooth(0.28, 0.76, fbm2(x * 0.0034 + 3, z * 0.0034, 3, 0, 33)) + 9 * (fbm2(x * 0.019, z * 0.019, 3, 0, 41) - 0.5)) * (1 - 0.75 * smooth(1700, 2300, z));
    }
    if (routes.length && s > 0 && z > 1000) { h += massif(x, z) * smooth(20, 420, s); h = follow(x, z, h); if (high) h = high.shape(x, z, h); if (falls.length) h = shapeFalls(falls, x, z, h); if (hamlet) h = shapeHamlet(hamlet, x, z, h); }
    if (near > 230) return h;
    const p = track.project(x, z, undefined, at), y = track.pointAt(p.dist, pt).y, place = track.routeOf(p.dist)?.place, out = Math.min(beyond(track, p.dist, p.lateral), place ? Math.hypot(x - place.x, z - place.z) - place.r - 1.2 : Infinity), inTube = depthIn(tunnels, p.dist);
    // Never over the road: beneath it, and a cutting beside it.
    const roof = y - (inTube > -14 || (p.dist >= ROUTE && !onDam(p.dist)) ? 2.6 : 0.75) + Math.max(0, out - (inTube > -14 ? 5 : 1.5)) * 0.62;
    if (onDam(p.dist) && inTube < -8) {
      // The dam: a flat shoulder, then a slope down to the shore.
      // Under the deck of a rest area (stationRest.js) the slope begins lower, at the foot of a wall.
      const rest = p.lateral < 0 && (track.stations ?? []).some((s) => s.rest?.terrace && Math.abs(track.apart(p.dist, s.at + (s.rest.from + s.rest.to) / 2)) < (s.rest.to - s.rest.from) / 2 + 2);
      const dam = y - (rest ? 4.6 : 0.7) - Math.max(0, out - (rest ? 0 : 1.6)) / 1.75;
      if (dam > h) h = falls.length && near > 26 ? h + (Math.max(h, shapeFalls(falls, x, z, dam, true)) - h) * smooth(26, 40, near) + (dam - h) * (1 - smooth(26, 40, near)) : dam;
      // Where one is to look far the land falls away right behind the rail, on the side toward the city.
      const own = track.routeOf(p.dist), u = p.dist - (own?.base ?? 0), open = own?.def.view, side = own?.def.viewSide ?? -1;
      if (open && p.lateral * side > 0) h += (Math.min(h, dam) - h) * smooth(0, 60, u - open[0]) * smooth(0, 60, open[1] - u) * (1 - smooth(90, 225, near));
    }
    const road = track.routeOf(p.dist), cut = road?.def.cuts && cutOf(road, p.dist - road.base, p.lateral); h = Math.min(h, roof);
    if (road?.def.wild && out < 62) h += bankAt(road, p.dist - road.base, p.lateral < 0 ? -1 : 1, out) * (lakeAt(x, z) > -70 ? smooth(-14, -60, lakeAt(x, z)) : 1);
    return cut ? cutLand(cut, p.dist - road.base, out, h, y) : h;
  }
  /** Beside a road that is cut into the slope: nothing grows on the wall and right behind it. */
  const bare = (x, z, room = 0) => { if (z < 1700 || roadNear(x, z) > 75) return false; const p = track.project(x, z, undefined, at), road = track.routeOf(p.dist), c = road?.def.cuts && cutOf(road, p.dist - road.base, p.lateral); return !!c && beyond(track, p.dist, p.lateral) < topOut(c, c.high) + 9 + room; };
  /** m to the nearest route beside the ring. */
  const routeNear = (x, z) => { const list = cellAt(x, z).own; let b = Infinity; for (let k = 0; k < list.length; k++) { const i = list[k], dx = rx[i] - x, dz = rz[i] - z, d = dx * dx + dz * dz; if (d < b) b = d; } return Math.sqrt(b); };
  return { high, falls, hamlet, beyond: (dist, lateral) => beyond(track, dist, lateral), heightAt, rawAt, inland, onDam, roadNear, routeNear, bare, wild, alp, get range() { return mountains(); } };
}
