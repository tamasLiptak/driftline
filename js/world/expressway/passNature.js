// What grows and falls beside the road over the mountains, as a plan: every stretch with trees and undergrowth of its own right behind
// the rail, and two waterfalls, one at the end of the first bridge, one beside the great bridge. shore.js shapes the land with it, coast.js
// plants the trees, passNatureBuild.js draws the rest. Pure functions, no three.js.
import { atOnce } from '../../track/steps.js';
import { dressTree, roadRoom } from '../forest.js';
import { FALL, lakeAt } from './highland.js';
import { clearHamlet, gardenPlaces, hamletPlan } from './passVillage.js';
import { fbm2, noise2, seeded, smooth } from '../noise.js';

/**
 * Stretches, m from the start of the route. mix: species and their shares; rows: [m beyond the rail, spread, m between two trees];
 * size: scale from, to; under: undergrowth per m and side at full detail; tall: how much of it stands high.
 */
export const STRETCHES = Object.freeze([
  { id: 'bamboo', from: 915, to: 1330, mix: { bamboo: 0.93, broadleaf: 0.07 }, rows: [[2.4, 1.6, 2.3], [5, 3, 2.1], [9, 4.5, 2.3], [15, 9, 2.6]], size: [0.95, 1.3], under: { fern: 0.5, grass: 0.9, lily: 0.55, straw: 3.4 } },
  { id: 'cedar', from: 1330, to: 2130, mix: { cedar: 0.86, broadleaf: 0.14 }, rows: [[3.2, 2.2, 7.5], [9, 5, 6.5], [18, 9, 6]], size: [1.05, 1.6], under: { fern: 1.1, grass: 0.5, bush: 0.12 } },
  { id: 'beech', from: 2130, to: 3215, mix: { broadleaf: 0.74, cedar: 0.16, maple: 0.1 }, rows: [[2.8, 2, 8], [9, 5, 7.5], [18, 9, 7]], size: [0.9, 1.3], under: { grass: 1.0, fern: 0.35, bush: 0.16, bloom: 0.5 } },
  { id: 'heights', from: 3505, to: 4700, mix: { cedar: 0.7, broadleaf: 0.3 }, rows: [[7, 9, 34], [20, 14, 26]], size: [0.5, 0.85], under: { grass: 1.5, bloom: 1.7, plume: 0.35 } },
  { id: 'gold', from: 4700, to: 5400, mix: { broadleaf: 0.62, maple: 0.26, cedar: 0.12 }, rows: [[2.8, 2, 7.5], [8.5, 5, 7], [17, 9, 7]], size: [0.9, 1.35], under: { grass: 0.9, fern: 0.3, bush: 0.14, leaf: 0.5 }, gold: 1 },
  { id: 'moss', from: 5400, to: 6340, mix: { cedar: 0.8, broadleaf: 0.12, maple: 0.08 }, rows: [[3.2, 2.2, 7], [9, 5, 6.5], [18, 9, 6]], size: [1.1, 1.75], under: { fern: 1.4, grass: 0.4, bush: 0.08 } },
  { id: 'maple', from: 6340, to: 7130, mix: { maple: 0.94, cedar: 0.06 }, rows: [[2.0, 0.9, 5.6], [6.5, 3.5, 5.6], [13, 6, 6.2]], size: [1.0, 1.4], under: { leaf: 2.2, grass: 0.45, fern: 0.25 }, over: 0.75 },
  { id: 'lower', from: 7130, to: 7560, mix: { broadleaf: 0.55, maple: 0.13, cedar: 0.32 }, rows: [[3, 2, 9], [9, 6, 9], [19, 9, 9]], size: [0.85, 1.25], under: { grass: 1.2, bloom: 0.7, bush: 0.2, plume: 0.3 } },
  { id: 'shore', from: 7560, to: 7985, mix: { cedar: 0.6, broadleaf: 0.4 }, rows: [[8, 8, 24], [18, 12, 20]], size: [0.6, 0.95], under: { grass: 1.3, plume: 0.9, bush: 0.15, bloom: 0.3 } },
]);
/** The stretch at u m of the route, or null (bridges, joints). */
export const stretchAt = (u) => STRETCHES.find((s) => u >= s.from && u < s.to) ?? null;

/**
 * The falls. x, z: middle of the pool; way: unit vector from the pool to the cliff; pool, lip: heights; r of the pool; brook: where the water
 * comes from, stream: where it goes [x, z, y]; crown: half width of the rise the cliff belongs to; wings: foot of the wall beyond both ends of the
 * bowl (cascade.js), m from the pool toward the cliff and across it.
 */
export const FALLS = Object.freeze([
  { id: 'valley', x: 1937, z: 1784, way: [-0.72, 0.694], pool: 23, lip: 113, r: 13, crown: 34, brook: [[1846, 1868, 121], [1866, 1850, 117.5], [1890, 1828, 114.5], [1904, 1815, 113]], wings: { [-1]: [[-14, -55], [-10, -66], [-3, -76], [0, -90], [0, -104], [3, -119]], 1: [[-14, 54], [-10, 65], [0, 73], [16, 78], [34, 82], [54, 84]] },
    stream: [[1937, 1784, 22.5], [1962, 1764, 15], [1992, 1744, 7], [2018, 1722, 0], [2040, 1700, -5.6], [2062, 1668, -7.4]] },
  { id: 'gorge', x: 986, z: 2098, way: [0, 1], pool: 146, lip: 266, r: 15, crown: 40, brook: [[998, 2236, 273.5], [990, 2204, 271], [983, 2174, 268.5], [986, 2142, 266.4]], wings: { [-1]: [[-16, -56], [-11, -67], [2, -73], [22, -74], [45, -74], [66, -73], [86, -72], [106, -75], [130, -77], [155, -76], [180, -72], [205, -65], [226, -58]], 1: [[-16, 55], [-12, 66], [-6, 78], [-2, 90], [0, 103], [4, 118]] },
    stream: [[986, 2098, 145.5], [988, 2068, 134], [984, 2036, 119], [987, 2000, 106], [992, 1960, 93], [998, 1900, 74], [1006, 1840, 54], [1013, 1780, 33], [1018, 1724, 10]] },
]);
const spot = {};
function lineAt(line, x, z, out) {
  out.d = Infinity;
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, az, ay] = line[i], [bx, bz, by] = line[i + 1], dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))), d = Math.hypot(ax + dx * t - x, az + dz * t - z);
    if (d < out.d) { out.d = d; out.y = ay + (by - ay) * t; }
  }
  return out;
}
/** m from the pool toward the cliff and across it. */
const local = (f, x, z) => { const dx = x - f.x, dz = z - f.z; return [dx * f.way[0] + dz * f.way[1], dx * -f.way[1] + dz * f.way[0]]; };
/** The falls of a track; none without a road over the mountains. */
export const fallsOf = (track) => (track.routes?.some((o) => o.id === 'mountain') ? FALLS : []);

/** The land with the cliffs, pools and beds of the falls. down: only what lies over them is taken away (the dam of a road beside them). */
export function shapeFalls(falls, x, z, h, down = false) {
  for (const f of falls) {
    const [a, b] = local(f, x, z); if (a < -430 || a > 190 || Math.abs(b) > 190) continue;
    if (a > 0 && !down) {
      const e = Math.hypot((a - f.r - 34) * 1.1, Math.max(0, Math.abs(b) - 8)), top = f.lip + 4 - 0.07 * Math.min(e, f.crown) - 1.5 * Math.max(0, e - f.crown) + 2.4 * (noise2(x * 0.06, z * 0.06, 0, 521) - 0.5);
      h = Math.max(h, top); const s = lineAt(f.brook, x, z, spot); h = Math.min(h, s.y - 0.5 + 0.34 * s.d + 0.5 * Math.max(0, s.d - 12));
    }
    const pool = Math.hypot(a, b), s = lineAt(f.stream, x, z, spot);
    h = Math.min(h, s.y - 1 + Math.max(0, a - 4) * 7 + Math.max(0, s.d - 5) * (0.95 + 0.4 * (noise2(x * 0.05, z * 0.05, 0, 527) - 0.5)), f.pool - 1.6 + Math.max(0, pool - f.r - 9) * 7.5);
  }
  return h;
}
/** Beside the water nothing of the forest grows, and no house stands there. */
export function clearFalls(falls, x, z, room = 0) {
  for (const f of falls) {
    const [a, b] = local(f, x, z); if (a < -430 || a > 190 || Math.abs(b) > 190) continue;
    if (Math.hypot(a, b) < f.r + 24 + room || lineAt(f.stream, x, z, spot).d < 9 + room || lineAt(f.brook, x, z, spot).d < 9 + room) return true;
  }
  return false;
}
/** Where the wall of a fall runs on beyond its bowl: nothing grows in the rock, 9 m before its foot to 28 m behind it. */
export function onWing(falls, x, z) {
  if (falls.length) for (const f of [...falls, FALL]) {
    const [a, b] = local(f, x, z), e = b < 0 ? -1 : 1, line = f.wings[e]; if (!line || a < -40 || a > 245 || Math.abs(b) > 140) continue;
    let best = Infinity, inside = false;
    for (let i = 1; i < line.length; i++) {
      const [pa, pb] = line[i - 1], da = line[i][0] - pa, db = line[i][1] - pb, t = Math.min(1, Math.max(0, ((a - pa) * da + (b - pb) * db) / (da * da + db * db))), oa = a - pa - da * t, ob = b - pb - db * t, d = Math.hypot(oa, ob);
      if (d < best) { best = d; inside = (oa * db - ob * da) * e > 0; }
    }
    if (best < (inside ? 28 : 9)) return true;
  }
  return false;
}

/** Undergrowth is this much denser than its numbers above say. */
const MORE = 2.1;
/** Open land beside the roads: from, to in m, how dense. */
const FIELDS = { mountain: [[900, 1330, 0.5], [2130, 3215, 0.5], [3505, 4760, 1], [4760, 5400, 0.4], [7130, 7985, 0.7], [3196, 3240, 9, 1.2]], lookout: [[160, 1740, 0.8], [1740, 2560, 2, 1.2], [2660, 4550, 1.15], [5560, 5830, 1.8], [5830, 6660, 2.4, 1.2]] };

/** The power line on its poles: stretches of the route, all on one side; m between two poles, m beyond the rail. */
export const POLES = Object.freeze({ every: 37, out: 1.7, runs: [[935, 1395], [1765, 2560], [2805, 3205], [5085, 5345], [5600, 5750], [6375, 7545]] });
const POLE_SIDE = 1;
/** Places of the poles, one list per stretch: u in m of the route. */
export const poleRuns = () => POLES.runs.map(([a, b]) => { const n = Math.round((b - a) / POLES.every); return Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n); });
const poleNear = (u) => { for (const [a, b] of POLES.runs) if (u > a - 3 && u < b + 3) { const n = Math.round((b - a) / POLES.every), s = (b - a) / n; return Math.abs((u - a) - Math.round((u - a) / s) * s); } return Infinity; };

/** Autumn on the way down: yellow and copper; a maple keeps its own red. */
const GOLD = [[1.55, 1.2, 0.5], [1.4, 1.02, 0.45], [1.25, 1.2, 0.5], [1.5, 1.05, 0.42]];

/**
 * All that stands right beside the road.
 * @param {object} track contract Track @param {object} land createLand()
 * @param {{ trees: number, under: number }} share of the tier, 1 = high
 * @returns {{ trees: object[], under: Record<string, object[]>, stones: object[] }} trees as in treeField.js; undergrowth { x, y, z, k, yaw, c }
 */
export const planNature = (track, land, share) => atOnce(planNatureSteps(track, land, share));
/** The same in steps (steps.js). */
export function* planNatureSteps(track, land, share) {
  const road = track.routes?.find((o) => o.id === 'mountain'), trees = [], under = { fern: [], grass: [], bush: [], bloom: [], lily: [], plume: [], leaf: [], straw: [], tuft: [], pine: [] }, stones = []; if (!road) return { trees, under, stones };
  const rnd = seeded(6151), at = {}, q = {}, falls = fallsOf(track), edge = road.half + road.def.runoff + 0.6, view = road.def.view, grid = new Map(), base = road.base;
  const samples = (put) => { for (const o of track.routes) for (let u = 0; u < o.length; u += 1.3) { if (o !== road && (u > 260 && u < o.length - 260)) continue; const p = track.pointAt(o.base + u, at), w = o.half + 0.4; for (let k = -4; k <= 4; k++) put(p.x + p.nx * w * k / 4, p.y, p.z + p.nz * w * k / 4); } };
  const room = roadRoom(samples);
  const near = (x, z, r) => { const i = Math.floor(x / 4), j = Math.floor(z / 4); for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const t of grid.get(a * 10007 + b) ?? []) if ((t.x - x) ** 2 + (t.z - z) ** 2 < r * r) return true; return false; };
  /** A place `out` m beyond the rail, or null where something else is. */
  const place = (u, side, out, slack = 0.4) => {
    const p = track.pointAt(base + u, at), l = side * (edge + out), x = p.x + p.nx * l, z = p.z + p.nz * l, py = p.y, yaw = Math.atan2(p.nx * side, p.nz * side), o = track.project(x, z, undefined, q), own = track.routeOf(o.dist);
    if (land.beyond(o.dist, o.lateral) < out * 0.8 - slack || land.beyond(o.dist, o.lateral) < 0.5 || land.bare(x, z, 0) || (own && own !== road && own.id !== 'lookout') || (side === POLE_SIDE && out < 5 && poleNear(u) < 2.6) || clearFalls(falls, x, z, -8) || clearHamlet(land.hamlet, x, z)) return null;
    const y = out < 30 && !own ? land.heightAt(x, z) : land.heightAt(x, z, undefined, out < 30 ? Math.min(39, edge + out) : undefined); return Math.abs(y - py) > 26 + out ? null : { x, z, y, yaw, u, side, out, seen: u > view[0] - 40 && u < view[1] + 20 && side * (road.def.viewSide ?? -1) > 0 };
  };
  const steep = (p, d = 2) => Math.hypot(land.heightAt(p.x + d, p.z) - p.y, land.heightAt(p.x, p.z + d) - p.y) / d;
  for (const s of STRETCHES) {
    const kinds = Object.entries(s.mix), pick = (r) => { for (const [id, k] of kinds) if ((r -= k) < 0) return id; return kinds[0][0]; };
    s.rows.forEach(([out, wide, every], row) => {
      for (const side of [-1, 1]) for (let u = s.from + rnd() * every; u < s.to; u += every * (0.7 + 0.6 * rnd())) {
        const r1 = rnd(), r2 = rnd(), r3 = rnd(), r4 = rnd(), gap = noise2(u * 0.021, side * 7 + row * 0.3, 0, 541);
        // Small gaps let the light in and show the valley; the lower tiers leave out the rows behind first.
        if (gap < (s.id === 'maple' || s.id === 'bamboo' ? 0.2 : 0.33) || r1 > share.trees * (row === 0 ? 1.5 : row === 1 ? 1.05 : 0.9)) continue;
        const p = place(u, side, out + r2 * wide); if (!p || p.seen || steep(p) > 1.5) continue;
        const species = pick(r3); if (near(p.x, p.z, species === 'bamboo' ? 1.3 : species === 'cedar' ? 3 : 3.6)) continue;
        const over = row === 0 && species !== 'cedar' && species !== 'bamboo' && r4 < (s.over ?? 0.3), look = dressTree(species, rnd, over), t = { x: p.x, y: p.y - 0.2, z: p.z, yaw: over ? p.yaw + (rnd() - 0.5) * 0.4 : rnd() * 6.283, scale: s.size[0] + rnd() * (s.size[1] - s.size[0]), ...look };
        if (s.gold && species === 'broadleaf') { const g = GOLD[Math.floor(rnd() * GOLD.length)], k = 0.75 + rnd() * 0.4; t.tone = g.map((v) => v * k); }
        if (out < 16 && !room.fit(t, p.yaw)) continue;
        const key = Math.floor(p.x / 4) * 10007 + Math.floor(p.z / 4); if (!grid.has(key)) grid.set(key, []); grid.get(key).push(t); trees.push(t);
      }
    });
    yield;
    for (const [kind, much] of Object.entries(s.under)) for (const side of [-1, 1]) for (let n = Math.round((s.to - s.from) * much * MORE * share.under); n > 0; n--) {
      if (!(n & 255)) yield;
      const u = s.from + rnd() * (s.to - s.from), r = rnd(), k = rnd(), v = rnd(), yaw = rnd() * 6.283, drift = fbm2(u * 0.05, side * 5 + r * 1.4, 2, 0, 547);
      if ((kind === 'bloom' || kind === 'lily') && drift < 0.42) continue;
      const out = (kind === 'leaf' ? -1.2 : kind === 'bush' ? 1.4 : 0.35) + (kind === 'grass' || kind === 'straw' ? 17 : kind === 'leaf' ? 11 : 24) * r ** 1.6, p = kind === 'leaf' && out < 0.5 ? onShoulder(u, side, out) : place(u, side, out); if (!p || (kind === 'bush' && (p.seen || near(p.x, p.z, 1.6))) || steep(p) > 1.6) continue;
      const g = 0.75 + 0.45 * v; let c = [g, g, g], size = 0.7 + k * 0.7;
      if (kind === 'grass') { size = 0.45 + k * 0.55; c = s.id === 'heights' || s.id === 'shore' ? [1.5 * g, 1.4 * g, 0.75 * g] : s.gold || s.id === 'maple' ? [1.5 * g, 1.15 * g, 0.55 * g] : [1.05 * g, 1.3 * g, 0.6 * g]; }
      else if (kind === 'plume') { size = 0.9 + k * 0.7; c = [1.9 * g, 1.75 * g, 1.35 * g]; }
      else if (kind === 'bloom') { const T = [[0.86, 0.84, 0.76], [0.9, 0.36, 0.02], [0.72, 0.2, 0.38], [0.2, 0.14, 0.6], [0.88, 0.66, 0.05]][Math.min(4, Math.floor(5.4 * noise2(p.x * 0.02, p.z * 0.02, 0, 551)))]; c = T.map((w) => w * g); size = 0.8 + k * 0.6; }
      else if (kind === 'lily') { c = [0.85 * g, 0.035 * g, 0.02 * g]; size = 0.95 + k * 0.5; }
      else if (kind === 'leaf') { c = s.gold ? [1.3 * g, 0.9 * g, 0.4 * g] : [g, g, g]; size = 0.5 + k * 0.9; }
      else if (kind === 'straw') { c = [3.1 * g, 2.05 * g, 1.7 * g]; size = 0.8 + k * 0.9; }
      under[kind].push({ x: p.x, y: p.y, z: p.z, k: size, yaw, c });
    }
    if (s.id !== 'bamboo') for (let u = s.from; u < s.to; u += 11 + rnd() * 26) {
      const side = rnd() < 0.5 ? -1 : 1, p = place(u, side, 1.7 + rnd() ** 1.5 * 13); if (!p) continue;
      for (let k = 0, n = 1 + Math.floor(rnd() * 3.4); k < n; k++) { const r = (k ? 0.25 + rnd() * 0.4 : 0.45 + rnd() ** 2 * 1.5) * (p.out < 4 ? 0.7 : 1), a = rnd() * 6.283, x = p.x + (k ? Math.cos(a) * (0.8 + r) : 0), z = p.z + (k ? Math.sin(a) * (0.8 + r) : 0), o = track.project(x, z, undefined, q); if (land.beyond(o.dist, o.lateral) > r + 0.4) stones.push([x, land.heightAt(x, z) + r * 0.12, z, r]); }
    }
  }
  // Farther out, where no forest stands: tufts of long grass, dwarf pines and rocks, so that a meadow is no bare sheet.
  for (const o of track.routes) for (const [a, b, dense, near = 7] of FIELDS[o.id] ?? []) for (const side of [-1, 1]) for (let n = Math.round((b - a) * dense * 3.4 * share.under); n > 0; n--) {
    if (!(n & 255)) yield;
    const u = a + rnd() * (b - a), out = near + rnd() ** (near < 7 ? 1.9 : 1.35) * 118, r = near < 7 && out < 9 ? 0.2 + rnd() * 0.8 : rnd(), v = rnd(), k = rnd(), yaw = rnd() * 6.283, p = track.pointAt(o.base + u, at), l = side * (o.half + o.def.runoff + out), x = p.x + p.nx * l, z = p.z + p.nz * l, py = p.y, w = track.project(x, z, undefined, q);
    if (land.beyond(w.dist, w.lateral) < Math.min(out * 0.7, 6) || land.bare(x, z, 0) || clearFalls(falls, x, z, -10) || clearHamlet(land.hamlet, x, z) || (land.high && lakeAt(x, z) > -2)) continue; const own = track.routeOf(w.dist), place = own?.place; if (place && Math.hypot(x - place.x, z - place.z) < place.r + 3) continue;
    const y = land.heightAt(x, z), e = { x, z, y }; if (Math.abs(y - py) > 75 || steep(e, 3) > 1.35) continue; const patch = noise2(x * 0.031, z * 0.031, 0, 577), g = 0.7 + 0.5 * v;
    if (r < 0.1) { if (patch > 0.46) under.pine.push({ x, y, z, k: 0.7 + k * 1.1, yaw, c: [0.55 * g, 0.72 * g, 0.5 * g] }); } else if (r < 0.125) stones.push([x, y + 0.1, z, 0.35 + k ** 3 * 2.3]); else if (near < 7 && r > 0.45 && out < 45) under.grass.push({ x, y, z, k: 0.55 + k * 0.6, yaw, c: [0.95 * g, 1.25 * g, 0.5 * g] }); else if (patch < 0.66) under.tuft.push({ x, y, z, k: 0.75 + k * 0.85, yaw, c: k > 0.7 ? [1.15 * g, 1.08 * g, 0.66 * g] : [0.72 * g, 0.98 * g, 0.46 * g] });
  }
  // The gardens of the village: maples and pines between the houses, clipped bushes, flowers, long grass.
  const village = land.hamlet ? hamletPlan(track, land) : null; if (village) {
    const c = (r, a, b, d) => { const g = 0.75 + 0.45 * r; return [a * g, b * g, d * g]; }, put = (kind, seed, n, room, make) => gardenPlaces(village, land, seed, Math.round(n * share.under), room, (x, z, s, l, r1, r2) => { const o = make(r1, r2, x, z); if (o) under[kind].push({ x, y: land.heightAt(x, z), z, yaw: r1 * 6.283, ...o }); });
    gardenPlaces(village, land, 811, Math.round(150 * Math.min(1.2, share.trees + 0.3)), 2.2, (x, z, s, l, r1, r2) => { if (near(x, z, 7) || (l < 20 && r2 > 0.35)) return; const species = r1 < 0.5 ? 'maple' : r1 < 0.72 ? 'cedar' : 'broadleaf', t = { x, y: land.heightAt(x, z) - 0.2, z, yaw: r2 * 6.283, scale: 0.42 + r2 * 0.34, ...dressTree(species, rnd, false) }, key = Math.floor(x / 4) * 10007 + Math.floor(z / 4); if (species === 'broadleaf') t.tone = GOLD[Math.floor(r2 * GOLD.length)]; if (!grid.has(key)) grid.set(key, []); grid.get(key).push(t); trees.push(t); });
    put('bush', 812, 260, 0.9, (a, b) => ({ k: 0.45 + b * 0.5, c: a < 0.25 ? c(b, 1.5, 0.45, 0.3) : c(b, 0.9, 1.1, 0.7) })); put('bloom', 813, 700, 0, (a, b, x, z) => { const T = [[0.72, 0.2, 0.38], [0.86, 0.84, 0.76], [0.88, 0.5, 0.05], [0.3, 0.2, 0.7]]; return noise2(x * 0.12, z * 0.12, 0, 814) > 0.5 && { k: 0.8 + b * 0.6, c: c(a, ...T[Math.min(3, Math.floor(noise2(x * 0.05, z * 0.05, 0, 815) * 4.5))]) }; });
    put('plume', 816, 260, 0.3, (a, b, x, z) => noise2(x * 0.08, z * 0.08, 0, 817) > 0.58 && { k: 0.8 + b * 0.6, c: c(a, 2.5, 2.2, 1.65) }); put('tuft', 818, 900, 0.2, (a, b) => ({ k: 0.45 + b * 0.6, c: c(a, 1.2, 1.4, 0.65) })); put('fern', 819, 260, 0.2, (a, b) => ({ k: 0.5 + b * 0.5, c: c(a, 1, 1, 1) }));
  }
  const bare = (o) => !onWing(falls, o.x, o.z); for (const kind of Object.keys(under)) under[kind] = under[kind].filter(bare);
  return { trees: trees.filter(bare), under, stones };
  /** On the concrete beside the lane, where the wind leaves them. */
  function onShoulder(u, side, out) { const l = side * (edge + out - 0.35), p = track.pointAt(base + u, at), o = track.project(p.x + p.nx * l, p.z + p.nz * l, undefined, q); if (land.beyond(o.dist, o.lateral) < out - 0.6) return null; track.pointAt(base + u, at); return { x: p.x + p.nx * l, z: p.z + p.nz * l, y: p.y + 0.03, out, seen: false, flat: true }; }
}
