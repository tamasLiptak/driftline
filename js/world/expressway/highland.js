// What stands and flows along the way down from the summit, as a plan: meadows with a lake, the old cedars, the gorge with its fall.
// shore.js shapes the land with it, coast.js keeps its forest out of the way, highlandBuild.js draws it. Pure functions, no three.js.
import { ROUTE } from '../../track/routes.js';
import { fbm2, noise2, seeded, smooth } from '../noise.js';

/** Stretches of the road over the summit, m from its start. */
export const MEADOW = [2700, 4500], FOREST = [4560, 5654], GORGE = [5669, 5789];
/** The lake lies in a hollow under the crest; `turn` of its long axis. */
export const LAKE = Object.freeze({ x: -222, z: 2926, y: 365, rx: 172, rz: 50, turn: 0.1 });
/** The fall: middle of its pool, the lip above it, level of the pool; the stream that runs from it under the bridge. */
export const FALL = Object.freeze({ x: -962, z: 2346, pool: 219, lip: 267, r: 13, way: [1, 0], wings: { [-1]: [[-13, -46], [-8, -55], [2, -63], [14, -70], [28, -76]] } }); // wings: as in passNature.js
const STREAM = [[-962, 2346, 218.6], [-1006, 2340, 216.5], [-1060, 2326, 211], [-1120, 2312, 204], [-1200, 2304, 193], [-1300, 2290, 176], [-1400, 2280, 160]];
/** The ropeway over the bends of the way up: its ends, and its posts as [share of the way, m over the ground]. */
export const ROPE = { from: [-400, 2480], to: [180, 2728], posts: [[0, 7], [0.067, 17], [0.208, 17], [0.375, 15], [0.479, 16], [0.583, 15], [0.708, 15], [0.854, 17], [1, 7]] };
/** m from the line of the ropeway on the map. */
export const ropeAt = (x, z) => { const [ax, az] = ROPE.from, dx = ROPE.to[0] - ax, dz = ROPE.to[1] - az, t = Math.min(1.02, Math.max(-0.02, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); return Math.hypot(ax + dx * t - x, az + dz * t - z); };
/** Above the fall the stream comes from here. */
export const BROOK = [[-884, 2404, 270.6], [-902, 2386, 269.6], [-918, 2372, 268.8], [-934, 2360, 268.1], [-945, 2352, 267.4]];
const BOX = { minX: -1420, maxX: 900, minZ: 2180, maxZ: 3320 };

/** m from a line of [x, z, y] and its height there: { d, y }. */
function lineAt(line, x, z, out) {
  out.d = Infinity;
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, az, ay] = line[i], [bx, bz, by] = line[i + 1], dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))), d = Math.hypot(ax + dx * t - x, az + dz * t - z);
    if (d < out.d) { out.d = d; out.y = ay + (by - ay) * t; }
  }
  return out;
}
/** m from the shore of the lake, positive on the water. */
export function lakeAt(x, z) {
  const c = Math.cos(LAKE.turn), s = Math.sin(LAKE.turn), a = (x - LAKE.x) * c + (z - LAKE.z) * s, b = (z - LAKE.z) * c - (x - LAKE.x) * s, e = Math.hypot(a / LAKE.rx, b / LAKE.rz);
  return (1 - e) * LAKE.rz + (e < 2 ? 15 * (noise2(x * 0.021, z * 0.021, 0, 311) - 0.5) : 0);
}

const plans = new WeakMap();
/** @param {object} track contract Track @returns {object|null} null where no road leads over the summit */
export function highlandOf(track) {
  if (!plans.has(track)) plans.set(track, plan(track));
  return plans.get(track);
}
function plan(track) {
  const road = (track.routes ?? []).find((o) => o.id === 'lookout'); if (!road) return null;
  const marks = [], p = {}; for (let u = MEADOW[0]; u <= 5944; u += 9) { track.pointAt(road.base + u, p); marks.push([p.x, p.z, u]); }
  const spot = {}, brook = {};
  /** The nearest place of the road on this stretch: { u, d } in m. */
  const near = (x, z, out = spot) => { let b = Infinity; for (const m of marks) { const d = (m[0] - x) ** 2 + (m[1] - z) ** 2; if (d < b) { b = d; out.u = m[2]; } } out.d = Math.sqrt(b); return out; };
  const inside = (x, z) => x > BOX.minX && x < BOX.maxX && z > BOX.minZ && z < BOX.maxZ;
  /** 0..1 how much a place belongs to a stretch. */
  const part = ([a, b], u, soft = 40) => smooth(a - soft, a + soft, u) * smooth(b + soft, b - soft, u);
  return {
    road, near,
    /** The land with the hollow of the lake and the gorge. */
    shape(x, z, h) {
      if (!inside(x, z)) return h;
      if (z > 2790 && x > -560 && x < 130) {
        const s = lakeAt(x, z), d = -s; if (s > 0) return Math.min(h, LAKE.y - 0.25 - Math.min(6, s * 0.3));
        const wall = LAKE.y + 0.3 + 0.13 * d + Math.max(0, d - 16) * (1.25 + 0.7 * (fbm2(x * 0.02, z * 0.02, 3, 0, 317) - 0.5)) + 9 * smooth(16, 60, d) * (noise2(x * 0.045, z * 0.03, 0, 319) - 0.5);
        return Math.max(Math.min(h, wall), LAKE.y + 0.3 * smooth(0, 5, d) - Math.max(0, d - 22) * 0.7);
      }
      if (x < -840 && z < 2470) {
        const e = Math.hypot(x + 902, (z - 2366) * 0.9), top = FALL.lip + 5 - 0.09 * Math.min(e, 62) - 0.75 * Math.max(0, e - 62) + 2.5 * (noise2(x * 0.06, z * 0.06, 0, 323) - 0.5);
        h = Math.max(h, top); const b = lineAt(BROOK, x, z, brook); h = Math.min(h, b.y - 0.5 + 0.32 * b.d + 0.4 * Math.max(0, b.d - 14));
        const s = lineAt(STREAM, x, z, brook), wide = smooth(-1030, -1110, x), pool = Math.hypot(x - FALL.x, z - FALL.z);
        h = Math.min(h, s.y - 0.9 + Math.max(0, s.d - 4 - 4 * wide) * (1.2 - 0.55 * wide + 0.4 * (noise2(x * 0.05, z * 0.05, 0, 327) - 0.5)), FALL.pool - 1.2 + Math.max(0, pool - FALL.r) * 2.6);
      }
      return h;
    },
    /** What covers the ground: [leaf litter, blossoms, 0, moss], or null where the forest of the hills decides. */
    cover(x, z, out) {
      if (!inside(x, z)) return null; near(x, z); const m = part(MEADOW, spot.u) * smooth(230, 120, spot.d), f = part(FOREST, spot.u) * smooth(130, 70, spot.d); if (m + f < 0.02) return null;
      out[0] = f * (0.75 + 0.5 * noise2(x * 0.05, z * 0.05, 0, 61)); out[1] = m * smooth(0.5, 0.72, noise2(x * 0.024, z * 0.024, 0, 331)) * 0.28; out[2] = 0; out[3] = f; out.share = Math.min(1, m + f); return out;
    },
    /** Neither the closed forest nor single trees of the hills here. */
    clear(x, z, room = 0) {
      if (!inside(x, z)) return false; near(x, z); const { u, d } = spot;
      return (u < MEADOW[1] - 10 && d < 118 + 60 * (noise2(x * 0.02, z * 0.02, 0, 337) - 0.5)) || (u > FOREST[0] - 60 && d < 34) || lakeAt(x, z) > -18 - room || Math.hypot(x - FALL.x, z - FALL.z) < 34 || (x < -940 && x > -1090 && lineAt(STREAM, x, z, brook).d < 22);
    },
    /**
     * The old cedars beside the road, a few larches and birches at the meadows. @param {object} land createLand() @param {number} share of the tier
     * @returns {{ species, x, z, y, scale, yaw, giant }[]}
     */
    trees(land, share) {
      const rnd = seeded(929), list = [], at = {}, q = {}, add = (u, l, species, scale, room) => {
        track.pointAt(road.base + u, at); const x = at.x + at.nx * l, z = at.z + at.nz * l, o = track.project(x, z, undefined, q); if (land.beyond(o.dist, o.lateral) < room || land.bare(x, z) || lakeAt(x, z) > -3 || Math.hypot(x - FALL.x, z - FALL.z) < 24 || lineAt(BROOK, x, z, brook).d < 4 || ropeAt(x, z) < 9) return;
        const y = land.heightAt(x, z), gx = land.heightAt(x + 2, z) - y, gz = land.heightAt(x, z + 2) - y; if (Math.hypot(gx, gz) > 2.4 || list.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < (scale * 1.5) ** 2) || GLADE.some(([a, b, c, d]) => u > a && u < b && l > c && l < d)) return;
        list.push({ species, x, y: y - 0.3, z, scale, yaw: rnd() * 6.28, giant: scale > 1.6 });
      };
      for (let u = FOREST[0]; u < FOREST[1]; u += 7.5) for (const s of [-1, 1]) { add(u + rnd() * 3, s * (7.6 + rnd() * 2.2), 'cedar', 1.9 + rnd() * 0.75, 2.6); if (rnd() < 0.4 + 0.6 * share) add(u + rnd() * 6, s * (14 + rnd() * 7), 'cedar', 1.6 + rnd() * 0.9, 3); if (rnd() < share) add(u + rnd() * 7, s * (23 + rnd() * 12), rnd() < 0.85 ? 'cedar' : 'broadleaf', 1.2 + rnd() * 0.9, 3); }
      for (let u = MEADOW[0]; u < MEADOW[1]; u += 26) for (const s of [-1, 1]) if (rnd() < 0.5) add(u + rnd() * 20, s * (26 + rnd() * 70), rnd() < 0.62 ? 'fir' : rnd() < 0.5 ? 'pine' : 'broadleaf', 0.6 + rnd() * 0.6, 7);
      // The way up: a loose wood of firs below that thins out toward the top.
      for (let u = 200; u < 2150; u += 9) for (const s of [-1, 1]) if (rnd() < (0.95 - 0.36 * u / 1000) * (0.5 + 0.5 * Math.min(1, share)) * (noise2(u * 0.013, s * 4, 0, 339) > 0.42 ? 1.2 : 0.35)) add(u + rnd() * 9, s * (12 + rnd() ** 1.4 * 58), rnd() < 0.8 ? 'fir' : 'pine', (0.95 - 0.2 * u / 1000) * (0.65 + rnd() * 0.6), 6);
      return list;
    },
  };
}
/** Places in the forest that stay open: from, to along the road, from, to across. The shrine; the mouth of the bridge. */
export const GLADE = [[4932, 4966, 6, 40], [5639, 5844, -60, 60]];
/** Place on the road over the summit. */
export const onSummit = (u) => ROUTE * 2 + u;
