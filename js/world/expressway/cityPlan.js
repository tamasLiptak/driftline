// Where the houses of the city stand: rows beside the road, streets that cross below it, blocks behind them. Nothing may lie over
// either carriageway, a fuel station or another house. Pure functions, no three.js.
import { STATION } from '../../track/stations.js';
import { seeded, noise2, smooth } from '../noise.js';
import { depthIn } from './tubeLight.js';
import { FLAT } from './shore.js';
import { clearFalls } from './passNature.js';
import { wayGround, waysPlan } from './waysPlan.js';

/** The landmark tower: middle and m around it that stay free. */
export const TOWER = { x: 70, z: 1250, room: 66 };

/** Along the road: where the city begins and ends. */
export const CITY = { from: 4395, to: 7925 };
/**
 * Kinds of house, by the number their front has in the shader (fronts.js): width of a bay and height of a floor in m, floors, m along
 * the road, share of the houses in the first row and behind it.
 */
export const FRONT = {
  glass: { id: 0, bay: 1.5, floor: 3.9, floors: [14, 40], wide: [21, 34], share: [0.13, 0.22] },
  office: { id: 1, bay: 3.2, floor: 3.7, floors: [9, 26], wide: [17, 32], share: [0.13, 0.2] },
  flats: { id: 2, bay: 5.4, floor: 3.0, floors: [10, 30], wide: [17, 34], share: [0.14, 0.2] },
  tile: { id: 3, bay: 2.7, floor: 3.4, floors: [7, 14], wide: [14, 26], share: [0.11, 0.11] },
  band: { id: 4, bay: 4.2, floor: 3.6, floors: [7, 20], wide: [17, 32], share: [0.13, 0.12] },
  brick: { id: 5, bay: 3.4, floor: 4.2, floors: [6, 9], wide: [18, 30], share: [0.08, 0.05] },
  shops: { id: 6, bay: 3.0, floor: 3.5, floors: [8, 13], wide: [8.5, 13], share: [0.16, 0] },
  hotel: { id: 7, bay: 2.4, floor: 3.0, floors: [13, 28], wide: [14, 26], share: [0.08, 0.1] },
  parking: { id: 8, bay: 5.0, floor: 2.9, floors: [7, 10], wide: [20, 30], share: [0.025, 0] },
  site: { id: 9, bay: 3.6, floor: 3.6, floors: [8, 14], wide: [18, 28], share: [0.015, 0] },
};
export const CLEAR = 24.5;       // m from the middle between both carriageways to the nearest wall: 5 m beside the barriers

const corners = (o) => { const c = Math.cos(o.yaw), s = Math.sin(o.yaw); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [o.x + c * a * o.w / 2 + s * b * o.deep / 2, o.z - s * a * o.w / 2 + c * b * o.deep / 2]); };
/** Do two turned rectangles touch? */
export function touch(a, b) {
  const dx = a.x - b.x, dz = a.z - b.z, r = (Math.hypot(a.w, a.deep) + Math.hypot(b.w, b.deep)) / 2; if (dx * dx + dz * dz > r * r) return false;
  for (const yaw of [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2]) {
    const c = Math.cos(yaw), s = -Math.sin(yaw), reach = (o) => { const p = o.corners.map(([x, z]) => x * c + z * s); return [Math.min(...p), Math.max(...p)]; }, [l0, h0] = reach(a), [l1, h1] = reach(b);
    if (h0 < l1 || h1 < l0) return false;
  }
  return true;
}

/**
 * @param {object} track contract Track @param {object} land createLand() @param {number} [far] houses behind the rows
 * @returns {{ houses: object[], streets: object[], ways: object[] }} house: { x, z, yaw, w (along the road), deep, high, front, seed, row, side }
 */
export function cityPlan(track, land, far = 500, ways = waysPlan(track)) {
  const rnd = seeded(4242), houses = [], streets = [], all = [], at = {}, tunnels = track.def.tunnels ?? [], L = track.length;
  const yards = (track.stations ?? []).filter((s) => s.ground === 'city');
  const clear = (o, room) => {
    const c = o.corners; for (let e = 0; e < 4; e++) { const [a, b] = [c[e], c[(e + 1) % 4]], n = Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / 5); for (let k = 0; k < n; k++) { const x = a[0] + (b[0] - a[0]) * k / n, z = a[1] + (b[1] - a[1]) * k / n, near = land.roadNear(x, z); if (near < room) return false;
      if (near < 120) { const p = track.project(x, z, undefined, at); if (depthIn(tunnels, p.dist) > -34) return false; if (p.lateral > 0) for (const s of yards) { const u = track.apart(p.dist, s.at); if (Math.abs(u) < STATION.long + 8 && p.lateral < STATION.depth + 9) return false; } } } }
    return land.inland(o.x, o.z) > 45 && land.wild(o.x, o.z) < 0.35;
  };
  // The tower stays in sight along two lines from the road: houses in them stay low.
  const sights = [6640, 5860].map((d) => track.pointAt(d, {})), sink = (o) => { for (const p of sights) { const dx = TOWER.x - p.x, dz = TOWER.z - p.z, l = Math.hypot(dx, dz), a = ((o.x - p.x) * dx + (o.z - p.z) * dz) / l, b = Math.abs((o.x - p.x) * dz - (o.z - p.z) * dx) / l; if (a > 0 && a < l && b < 34 + (o.w + o.deep) / 4) { const f = FRONT[o.front], top = Math.max(6, Math.floor((24 + a * 0.13) / f.floor)); if (o.floors > top) { o.floors = top; o.high = top * f.floor; } } } };
  const add = (o, room = CLEAR) => { if (o.front) sink(o); o.corners = corners(o); if (!clear(o, room)) return false; for (const b of all) if (touch(o, b)) return false; all.push(o); return true; };
  const NAMES = Object.keys(FRONT), pick = (row) => { let r = rnd(); for (const k of NAMES) if ((r -= FRONT[k].share[row === 1 ? 0 : 1]) <= 0) return k; return 'office'; };
  /** Tall in two quarters, lower between them. */
  const core = (x, z) => Math.max(Math.exp(-(((x - 1500) / 620) ** 2) - ((z - 1330) / 480) ** 2), 0.85 * Math.exp(-(((x - 330) / 520) ** 2) - ((z - 1060) / 420) ** 2));
  const house = (x, z, yaw, w, deep, row, side, name = pick(row)) => {
    const f = FRONT[name], grow = 0.45 + 0.75 * core(x, z) + (row > 1 ? 0.12 : 0), n = Math.max(6, Math.round((f.floors[0] + (f.floors[1] - f.floors[0]) * rnd() ** 1.4) * grow)), wide = Math.max(3, Math.round(w / f.bay)) * f.bay, long = Math.max(3, Math.round(deep / f.bay)) * f.bay;
    return { x, z, yaw, w: wide, deep: long, high: n * f.floor, floors: n, front: name, seed: rnd() * 0.98 + 0.01, row, side };
  };

  // What crosses above the road and the tower have their places already.
  const crossing = wayGround(ways); for (const o of [...crossing, { ...TOWER, yaw: 0, w: TOWER.room, deep: TOWER.room }]) { o.corners = corners(o); all.push(o); }
  // Streets below the road: they keep the view open between the houses.
  for (let d = CITY.from + 90; d < CITY.to - 60; d += 165 + rnd() * 60) {
    if (yards.some((s) => Math.abs(d - s.at) < STATION.long + 25)) continue;
    const p = track.pointAt(d, {}), yaw = Math.atan2(p.tx, p.tz);
    for (const side of [1, -1]) {
      let long = 0; const l0 = side > 0 ? 13 : 33;
      while (long < 330) { const l = side * (l0 + long + 10); const x = p.x + p.nx * l, z = p.z + p.nz * l; if ((long > 24 && land.roadNear(x, z) < 34) || land.routeNear(x, z) < 26) break; long += 10; }
      if (long < 60) continue;
      const l = side * (l0 + long / 2), o = { x: p.x + p.nx * l, z: p.z + p.nz * l, yaw, w: long, deep: 15, street: true, side, d }; o.corners = corners(o);
      if (all.some((b) => !b.way && touch(o, b))) continue; all.push(o); streets.push(o);
    }
  }
  // Rows along both sides.
  let last = '';
  for (const [row, off, gap] of [[1, 0, 3], [2, 40, 8], [3, 84, 12], [4, 134, 16]]) for (const side of [1, -1]) for (let d = CITY.from; d < CITY.to;) {
    // Narrow houses full of small shops stand in groups; no other kind stands beside itself.
    let name = last === 'shops' && row === 1 && rnd() < 0.55 ? 'shops' : pick(row); if (name === last && name !== 'shops') name = pick(row); last = name;
    const [w0, w1] = FRONT[name].wide, w = w0 + rnd() * (w1 - w0 + (row > 1 ? 7 : 0)), deep = 18 + rnd() * 15, p = track.pointAt(d + w / 2, {}), yard = side > 0 && yards.some((s) => Math.abs(d + w / 2 - s.at) < STATION.long + 14 + w / 2);
    const base = side > 0 ? (yard ? STATION.depth + 12 : 17.5) : 37.5, l = side * (base + off + deep / 2 + rnd() * 3), o = house(p.x + p.nx * l, p.z + p.nz * l, Math.atan2(p.tx, p.tz) + Math.PI / 2, w, deep, row, side, name); o.d = d + w / 2;
    if (add(o)) houses.push(o); d += (o.w + (name === 'shops' ? 1.2 : gap)) * (row > 2 ? 1.3 : 1);
  }
  // The town behind, on a grid of its own.
  for (let k = 0, n = 0; k < far * 9 && n < far; k++) {
    const x = -620 + rnd() * 3500, z = 480 + rnd() * 1650, near = land.roadNear(x, z); if (near < 110 || rnd() > 0.35 + core(x, z) + 0.3 * smooth(900, 250, near)) continue;
    const o = house(x, z, 0.16 + (rnd() < 0.5 ? 0 : Math.PI / 2) + 0.03 * (noise2(x * 0.01, z * 0.01, 0, 5) - 0.5), 18 + rnd() * 26, 16 + rnd() * 20, 5, 0); if (add(o, 60)) { houses.push(o); n++; }
  }
  return { houses: houses.filter((o) => !clearFalls(land.falls ?? [], o.x, o.z, 22)), streets, ways, ground: FLAT };
}
