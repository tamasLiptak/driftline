// Where the land of the Akagane Expressway ends and how high it lies: a coast with a cape in the west, the open sea in the
// north (-z), a bay under the great bridge, hills between coast and city. Pure functions, no three.js.
import { STATION, rimOf } from '../../track/stations.js';
import { OTHER_SIDE } from './oncoming.js';
import { depthIn } from './tubeLight.js';
import { fbm2, noise2, smooth, clamp01 } from '../noise.js';

/** m: level of the sea; the flat ground of the city. */
export const SEA = -10.4, FLAT = -7.4;
/** Everything that is modelled as land lies in here; beyond stand the mountains of mountain.js. */
export const REGION = { minX: -2500, maxX: 3700, minZ: -1250, maxZ: 2700 };

/** The shore, land on its right hand going from west to east. */
const COAST = [[-4500, 2500], [-2600, 2050], [-1750, 1560], [-1180, 1190], [-1010, 950], [-1005, 760], [-1020, 560], [-1130, 430], [-1215, 250], [-1190, 60], [-1090, -90], [-930, -185], [-760, -165], [-600, -118], [-440, -96], [-240, -88], [-60, -94],
  [150, -66], [330, -92], [430, -150], [520, -150], [620, -196], [760, -262], [900, -240], [1060, -214], [1170, -240], [1280, -345], [1390, -405], [1432, -330], [1420, -230], [1350, -90], [1290, 60], [1330, 180], [1560, 240], [1900, 262], [2200, 255], [2360, 130], [2352, -40], [2372, -170], [2470, -215],
  [2580, -120], [2640, 60], [2720, 210], [2830, 285], [2960, 330], [3080, 480], [3120, 900], [3040, 1240], [2860, 1480], [2700, 1560], [2900, 1900], [3300, 2300], [4500, 2900]];
const ISLANDS = [{ x: 255, z: -640, r: 78, high: 34 }, { x: 330, z: -585, r: 30, high: 11 }, { x: 1010, z: -930, r: 120, high: 52 }, { x: -760, z: -720, r: 52, high: 23 }, { x: 2960, z: -420, r: 90, high: 38 }];
const DEEP_SOUTH = 9000;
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

/** How far out from the edge of the paved ground a place lies, on either side. */
const beyond = (track, dist, lateral) => {
  if (lateral < 0) return -lateral - OTHER_SIDE - track.def.width / 2 - track.def.runoff - 0.9;
  let edge = track.def.width / 2 + track.def.runoff + 0.6;
  for (const s of track.stations ?? []) { const u = dist - s.at - track.length * Math.round((dist - s.at) / track.length); if (Math.abs(u) < STATION.long) edge = Math.max(edge, rimOf(u, 1) + 0.5); }
  return lateral - edge;
};

/**
 * The land. `low` parts of the road run on a dam here (`dams`: from, to along the road), the rest stands on pillars or is a bridge.
 * @param {object} track contract Track of the Akagane Expressway
 */
export function createLand(track) {
  const L = track.length, tunnels = track.def.tunnels ?? [], dams = track.def.dams ?? [], at = {}, pt = {};
  /** 1 where the road lies on a dam. */
  const onDam = (d) => dams.some(([a, b]) => (a < b ? d >= a && d <= b : d >= a || d <= b));
  // Coarse samples of the road, to know how near it is anywhere.
  const N = Math.round(L / 12), rx = new Float32Array(N), rz = new Float32Array(N);
  for (let i = 0; i < N; i++) { const p = track.pointAt((i / N) * L, pt); rx[i] = p.x - p.nx * OTHER_SIDE / 2; rz[i] = p.z - p.nz * OTHER_SIDE / 2; }
  const roadNear = (x, z) => { let b = Infinity; for (let i = 0; i < N; i++) { const dx = rx[i] - x, dz = rz[i] - z, d = dx * dx + dz * dz; if (d < b) b = d; } return Math.sqrt(b); };
  /** How hilly the land is: not in the city, not at the harbour. */
  const wild = (x, z) => {
    const cx = Math.max(-90 - x, 0, x - 2480), cz = Math.max(700 - z, 0, z - 1720);
    return smooth(20, 330, Math.hypot(cx, cz)) * (1 - 0.85 * smooth(1120, 1420, x) * (1 - smooth(2550, 2720, x)) * (1 - smooth(1700, 2100, z)));
  };

  function heightAt(x, z, s = inland(x, z), near = roadNear(x, z)) {
    let h = s < 0 ? SEA - Math.min(7, -s * 0.22) : SEA + (FLAT - SEA) * smooth(0, 20, s) + 0.6 * smooth(20, 90, s);
    const isle = ISLANDS.find((o) => Math.hypot(x - o.x, z - o.z) < o.r * 1.4);
    if (isle && s > 0) h = SEA + isle.high * (1 - Math.exp(-s / (isle.r * 0.3))) * (0.75 + 0.5 * fbm2(x * 0.03, z * 0.03, 3, 0, 21));
    else if (s > 0) {
      const k = wild(x, z) * smooth(25, 260, s) * smooth(40, 290, near);
      if (k > 0) h += k * (12 + 74 * smooth(0.28, 0.76, fbm2(x * 0.0034 + 3, z * 0.0034, 3, 0, 33)) + 9 * (fbm2(x * 0.019, z * 0.019, 3, 0, 41) - 0.5)) * (1 + 1.3 * smooth(1700, 2600, z));
    }
    if (near > 230) return h;
    const p = track.project(x, z, undefined, at), y = track.pointAt(p.dist, pt).y, out = beyond(track, p.dist, p.lateral), inTube = depthIn(tunnels, p.dist);
    // Never over the road: beneath it, and a cutting beside it.
    const roof = y - (inTube > -14 ? 2.6 : 0.75) + Math.max(0, out - (inTube > -14 ? 5 : 1.5)) * 0.62;
    if (onDam(p.dist) && inTube < -8) {
      // The dam: a flat shoulder, then a slope down to the shore.
      const dam = y - 0.7 - Math.max(0, out - 1.6) / 1.75;
      h = Math.max(h, dam);
    }
    return Math.min(h, roof);
  }
  return { heightAt, inland, onDam, roadNear, wild };
}
