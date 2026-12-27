// The village on the way down from the summit, as a plan: farmhouses with steep roofs of thatch around a hot spring on the left of the
// road, terraces of rice on the right that step down into the valley, and behind them the line of the mountain railway. Pure:
// shore.js shapes the land with it, coast.js and passNature.js keep the forest away, passVillageBuild.js and passRailway.js build it.
// Places are [s, l]: m along the straight road from its middle, m to the left of it (to the right: negative).
import { noise2, seeded, smooth } from '../noise.js';

/** m along the route 'mountain': the middle of the village, where the railway goes over the road. */
export const HAMLET = Object.freeze({ at: 5880, over: 6200 });
/** Terraces: from, to along the road, m beside its middle, height of a step, how far down the slope goes: [m beside the road, m below it]. */
export const RICE = Object.freeze({ from: -98, to: 100, near: 12.5, far: 127, step: 1.6, slope: [[8, 0.5], [12.5, 1.95], [30, 3.3], [55, 6.4], [80, 12.2], [105, 21.5], [127, 31], [150, 39]] });
/** Farmhouses under thatch [s, l, size, turn], houses with tiles [s, l, w, deep, floors, turn, seed]. */
const THATCH = [[-103, 27, 1.06, 0.1], [-80, 23, 0.95, -0.12], [-58, 27, 1.12, 0.06], [8, 24, 1.1, -0.06], [31, 28, 1.0, 0.14], [-92, 53, 1.0, 0.2], [-66, 57, 0.92, -0.1], [14, 52, 1.05, 0.1], [-48, 78, 1.1, 0.0], [-14, 80, 0.96, 0.16]];
const TILED = [[-22, 55, 17, 9.5, 2, 0, 0.31], [-111, 78, 9, 7.5, 2, 0.25, 0.62], [-80, 82, 10, 7.6, 1, -0.2, 0.18], [-45, 49, 8.4, 7.2, 1, 0.15, 0.77], [12, 78, 9.5, 7.6, 2, 0.1, 0.44]];
/** Pools of the hot spring: [s, l, half length, half width, turn]. */
const POOLS = [[-34, 25, 6.2, 3.7, 0.2], [-18, 22, 4.6, 3.2, -0.35], [-24, 35, 7.0, 3.9, 0.1], [-9, 33, 3.4, 2.7, 0.5]];
/** Beds of vegetables: the same. */
const BEDS = [[-68, 40.5 + 4, 4.5, 3, 0.1], [-104, 43, 4, 3, 0], [-6, 62, 5, 3.4, 0.1], [-95, 68, 4.5, 3, -0.1], [24, 65, 4.2, 3, 0.1], [-34, 66, 4, 2.6, 0]];

/** The village of a track; null without a road over the mountains. */
export function hamletOf(track) {
  const road = track.routes?.find((o) => o.id === 'mountain'); if (!road) return null;
  const mid = track.pointAt(road.base + HAMLET.at, {}), { x, z, tx, tz, nx, nz } = mid, S0 = -170, D = 5, ys = [], p = {}; for (let s = S0; s <= 180; s += D) ys.push(track.pointAt(road.base + HAMLET.at + s, p).y);
  const v = {
    road, x, z, tx, tz, nx, nz, yaw: Math.atan2(-nx, -nz),
    spot: (s, l) => [x + tx * s + nx * l, z + tz * s + nz * l],
    local: (a, b) => [(a - x) * tx + (b - z) * tz, (a - x) * nx + (b - z) * nz],
    /** Height of the road beside s. */
    roadY(s) { const f = Math.min(ys.length - 1.001, Math.max(0, (s - S0) / D)), i = Math.floor(f); return ys[i] + (ys[i + 1] - ys[i]) * (f - i); },
  };
  v.rail = railOf(track, road); return v;
}

const drop = (r) => { const t = RICE.slope; if (r <= t[0][0]) return t[0][1]; for (let i = 1; i < t.length; i++) if (r <= t[i][0]) { const [a, h] = t[i - 1], [b, k] = t[i]; return h + (k - h) * (r - a) / (b - a); } return t.at(-1)[1]; };
/** The slope the terraces are cut into, r m to the right of the road. */
export const riceAt = (v, s, r) => v.roadY(s) - drop(r) + 1.8 * (noise2(s * 0.021 + 5, r * 0.016, 0, 701) - 0.5) * smooth(12, 40, r);
/** Where that slope has the height y: m beside the road, between the first and the last terrace. */
function riceLine(v, s, y) { let a = RICE.near, b = RICE.far; if (riceAt(v, s, a) <= y) return a; if (riceAt(v, s, b) >= y) return b; for (let k = 0; k < 16; k++) { const m = (a + b) / 2; if (riceAt(v, s, m) > y) a = m; else b = m; } return (a + b) / 2; }

/** The land under the terraces: always below them, so that it never shows through. */
export function shapeHamlet(v, x, z, h) {
  if (!v) return h; const [s, l] = v.local(x, z), r = -l; if (s < -135 || s > 140 || r < 7 || r > 152) return h;
  const w = smooth(-124, -99, s) * smooth(128, 101, s) * smooth(7.5, 12, r) * smooth(150, 130, r); return w > 0 ? h + (riceAt(v, s, r) - 2 - h) * w : h;
}
/** No forest here: village, terraces and the view over them, the railway. */
export function clearHamlet(v, x, z, room = 0) {
  if (!v) return false; const [s, l] = v.local(x, z);
  if (l < 0 ? s > -114 - room && s < 116 + room && l > -168 : s > -122 - room && s < 48 + room && l < 96 + room) return true;
  const q = v.rail; if (x < q.box[0] - 30 || x > q.box[1] + 30 || z < q.box[2] - 30 || z > q.box[3] + 30) return false;
  for (let i = 0; i < q.points.length; i += 2) { const p = q.points[i], dx = p.x - x, dz = p.z - z, w = 8 + room; if (dx * dx + dz * dz < w * w) return p.s > -14 && p.s < q.length + 14; } return false;
}

/** The railway: out of the hill on the left, over the road, in a wide bend through the valley behind the terraces and into the next hill.
    s runs from portal to portal; points every 2 m, some of them inside the hills. */
function railOf(track, road) {
  const c = track.pointAt(road.base + HAMLET.over, {}), R = 90, W = 50, run = [], put = (x, z) => run.push([x, z]), line = (a, b) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2); for (let i = 0; i < n; i++) put(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n); };
  const on = (l) => [c.x + c.nx * l, c.z + c.nz * l], arc = (m, a, b) => { const n = Math.ceil(Math.abs(b - a) * R / 2); for (let i = 0; i < n; i++) { const t = a + (b - a) * i / n; put(m[0] + Math.cos(t) * R, m[1] + Math.sin(t) * R); } };
  // Down across the road, a bend to +x, along the valley, a bend to +z.
  const down = on(-88), m1 = [down[0] + c.nz * R, down[1] - c.nx * R], a1 = Math.atan2(down[1] - m1[1], down[0] - m1[0]), low = m1[1] - R, m2 = [-330, low + R];
  line(on(W + 60), down); arc(m1, a1 < 0 ? a1 + Math.PI * 2 : a1, Math.PI * 1.5); line([m1[0], low], [m2[0], low]); arc(m2, -Math.PI / 2, 0); line([m2[0] + R, m2[1]], [m2[0] + R, m2[1] + 60]); put(m2[0] + R, m2[1] + 60);
  const points = run.map(([x, z]) => ({ x, z, s: 0, y: 0, tx: 0, tz: 1 })); for (let i = 1; i < points.length; i++) points[i].s = points[i - 1].s + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
  points.forEach((p, i) => { const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z); p.tx = (b.x - a.x) / l; p.tz = (b.z - a.z) / l; p.s -= 60; });
  const length = points.at(-1).s - 58, over = W, y0 = c.y + 9.7; for (const p of points) p.y = y0 + 7.2 * smooth(over + 30, length, p.s);
  return { points, length, /** Where it crosses the road. */ over, box: [Math.min(...points.map((p) => p.x)), Math.max(...points.map((p) => p.x)), Math.min(...points.map((p) => p.z)), Math.max(...points.map((p) => p.z))] };
}
/** @returns place on the rails s m from the first portal: x, y, z, direction tx, tz */
export function railAt(rail, s, out = {}) {
  const { points } = rail, first = points[0].s; let i = Math.min(points.length - 2, Math.max(0, Math.floor((s - first) / 2))); while (i > 0 && points[i].s > s) i--; while (i < points.length - 2 && points[i + 1].s < s) i++;
  const a = points[i], b = points[i + 1], t = (s - a.s) / (b.s - a.s); for (const k of ['x', 'y', 'z', 'tx', 'tz']) out[k] = a[k] + (b[k] - a[k]) * t; return out;
}

/** What stands where: { homes, tiled, pools, lanterns: [x, y, z][], strips }. */
export function hamletPlan(track, land) {
  const v = land.hamlet; if (!v || v.plan) return v?.plan ?? null; const rnd = seeded(733), H = (s, l) => land.heightAt(...v.spot(s, l));
  const stand = (s, l, w, d, turn) => { const [x, z] = v.spot(s, l), yaw = v.yaw + turn, c = Math.cos(yaw), n = Math.sin(yaw); let low = Infinity, high = -Infinity; for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) { const y = land.heightAt(x + a * w * c + b * d * n, z - a * w * n + b * d * c); low = Math.min(low, y); high = Math.max(high, y); } return { x, z, yaw, low: low - 0.6, y: high * 0.75 + low * 0.25 + 0.25 }; };
  const homes = THATCH.map(([s, l, k, turn], i) => ({ ...stand(s, l, 5 * k, 7 * k, turn), size: k, seed: i * 13 + 5 })), tiled = TILED.map(([s, l, w, deep, floors, turn, seed]) => ({ ...stand(s, l, w / 2, deep / 2, turn), w, deep, floors, seed }));
  const pools = POOLS.map(([s, l, a, b, turn]) => { let top = -Infinity; const [x, z] = v.spot(s, l), yaw = v.yaw + turn; for (let k = 0; k < 12; k++) for (const e of [0.5, 1.05]) { const q = k / 12 * 6.283, u = Math.cos(q) * a * e, w = Math.sin(q) * b * e; top = Math.max(top, land.heightAt(x + u * Math.cos(yaw) + w * Math.sin(yaw), z - u * Math.sin(yaw) + w * Math.cos(yaw))); } return { x, z, yaw, a, b, y: top + 0.42 }; });
  // Lanterns: on posts along the road, along the lane between the houses, around the pools.
  const lanterns = [], post = (s, l, high = 2.1) => { const [x, z] = v.spot(s, l), y = land.heightAt(x, z); lanterns.push({ x, y, z, high }); }; for (let s = -112; s <= 44; s += 13) post(s, 10.4, 2.3); for (let s = -100; s <= 36; s += 17) post(s + 4, 40 + 1.5 * Math.sin(s), 1.9); for (const [s, l] of [[-41.5, 27.5], [-27, 28.8], [-13, 27.6], [-30, 41], [-17, 40.4], [-12, 18.6]]) post(s, l, 1.1);
  // Beds of vegetables: a, b half length and half width.
  const beds = BEDS.map(([s, l, a, b, turn]) => { const [x, z] = v.spot(s, l); return { x, z, y: land.heightAt(x, z), yaw: v.yaw + turn, a, b }; });
  return v.plan = { v, homes, tiled, pools, beds, lanterns, strips: terraces(v) };
}

/** Free places between the houses: n tries, `room` m from walls and pools. put(x, z, s, l, r1, r2) with two random numbers. */
export function gardenPlaces(plan, land, seed, n, room, put) {
  const { v } = plan, rnd = seeded(seed), on = (h, r) => (x, z) => Math.hypot(h.x - x, h.z - z) < r + room, near = [...plan.homes.map((h) => on(h, 7.6)), ...plan.tiled.map((h) => on(h, h.w * 0.6)), ...plan.pools.map((h) => on(h, h.a + 1)), ...plan.beds.map((h) => on(h, h.a))];
  for (let i = 0; i < n; i++) { const s = -118 + rnd() * 162, l = 9.6 + room + rnd() * (84 - room), [x, z] = v.spot(s, l), r1 = rnd(), r2 = rnd(); if (Math.abs(l - 38 - 1.5 * Math.sin(s)) < 1.6 + room * 0.6 || land.roadNear(x, z) < 9 + room || near.some((f) => f(x, z))) continue; put(x, z, s, l, r1, r2); }
}

/** The terraces from the top down: { level, cells: [{ s0, s1, a: [in, out], b: [in, out], field }] }; field: kind 0 water, 1 green, 2 ripe; seed. */
function terraces(v) {
  const rnd = seeded(739), out = [], top = v.roadY(RICE.from) - 1.1, D = 4;
  for (let k = 0; k < 60; k++) {
    const level = top - k * RICE.step, a = RICE.from + 12 * (noise2(k * 0.23, 1, 0, 743) - 0.35), b = RICE.to - 12 * (noise2(k * 0.23, 7, 0, 743) - 0.35), cells = []; let field = null, till = -Infinity;
    for (let s = a; s < b; s += D) {
      const e = Math.min(b, s + D), A = [riceLine(v, s, level), riceLine(v, s, level - RICE.step)], B = [riceLine(v, e, level), riceLine(v, e, level - RICE.step)]; if (A[1] - A[0] < 0.5 && B[1] - B[0] < 0.5) continue;
      if (s >= till) { const r = rnd(); field = { kind: r < (k < 5 ? 0.76 : 0.64) ? 0 : r < 0.86 ? 1 : 2, seed: rnd(), y: rnd() * 0.1 }; till = s + 15 + rnd() * 24; }
      cells.push({ s0: s, s1: e, a: A, b: B, field });
    }
    if (cells.length) out.push({ level, cells, stone: noise2(k * 0.4, 3, 0, 747) > 0.45 });
  }
  return out;
}

/** Its lamps for the map of lamps (streetLamps.js). */
export function hamletLamps(track, land) {
  const plan = hamletPlan(track, land); if (!plan) return []; const out = plan.lanterns.map((o) => ({ x: o.x, y: o.y + o.high + 0.1, z: o.z, color: [1, 0.62, 0.28], power: 30, reach: 15, ground: o.y }));
  for (const h of plan.homes) out.push({ x: h.x + Math.sin(h.yaw) * 8.6 * h.size, y: h.y + 2.4, z: h.z + Math.cos(h.yaw) * 8.6 * h.size, color: [1, 0.66, 0.32], power: 42, reach: 17, ground: h.y }); return out;
}
