// Turns a TrackDef into the Track object described in CONTRACT.md. Pure JS, deterministic.
// A circuit is a closed loop; a pass is an open road from `start` to `finish`.
import { findPuddles } from './puddles.js';
import { surfaceOf, roadStateOf } from './water.js';
import {
  filletLoop, resampleLoop, smoothLoop, differentiateLoop,
  filletOpen, resampleOpen, smoothOpen, differentiateOpen,
} from './spline.js';
import { bakeTerrain } from './terrain.js';
import { contourLoops, createWallIndex, roundedBox } from './walls.js';
import { addStations, solidWalls, stationAt, stationDiscs, YARD } from './stations.js';
import { createNearest } from './nearest.js';

const EASE = 8;              // corner entry and exit easing, m
const CORNER_K = 1 / 130;    // curvature that counts as a corner
const BANK_GAIN = 1.8;       // cross slope per curvature
const BANK_MAX = 0.04;       // largest cross slope
const CURB = 0.8;            // curb width
const RUNOFF = 5.5;          // road edge to wall
const RUNOFF_OUTSIDE = 9;    // the same on corner outsides
const PAD_VERGE = 3;         // pad edge to wall
const ENTRANCE_VERGE = 2;    // entrance edge to wall
const MARGIN = 35;           // walls to bounds
const WET_LEAD = 12;         // wet road before and after a wet corner
const SPAWN_BACK = 8;        // spawn before the line
const LONG_STRAIGHT = 250;   // straights of this length get concrete walls
const WALL_HEIGHT = { rail: 0.8, concrete: 1, tires: 1.1 };
const START_DIST = 20;       // default start line of a pass, m from the road's first point
const START_FLAT = 25;       // level road after the start line of a pass, m
const TILT_GAP = 1.5;        // a pass: the mountain slope starts this far beyond the wall line
const TILT_RAMP = 8;         // ... and is fully there this much further out
const HILL_PROBE = 14;       // m beyond the wall where the ground decides hill side or valley side
const HILL_RISE = 1.5;       // m the ground must rise there for a rock face instead of a rail

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const inside = (r, x, z) => !!r && x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;
const grow = (r, m) => ({ minX: r.minX - m, maxX: r.maxX + m, minZ: r.minZ - m, maxZ: r.maxZ + m });

/** Centerline of a def: dense fillet path, the arc ends, and whether it is open. */
function filletDef(def, maxStep) {
  return def.kind === 'pass'
    ? filletOpen(def.start, def.corners, def.finish, maxStep)
    : filletLoop(def.start, def.corners, maxStep);
}

/**
 * Cheap outline for menu cards: the filleted centerline at `n` evenly spaced points, no buildTrack.
 * @param {import('./trackDefs.js').TrackDef} def
 * @param {number} [n]
 * @returns {Array<[number, number]>} [x, z] in driving order; a circuit does not repeat its first point
 */
export function trackOutline(def, n = 96) {
  const open = def.kind === 'pass';
  const { path } = filletDef(def, 2);
  const m = path.length, segs = open ? m - 1 : m;
  const cum = new Float64Array(segs + 1);
  for (let i = 0; i < segs; i++) {
    const a = path[i], b = path[(i + 1) % m];
    cum[i + 1] = cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const length = cum[segs], out = [];
  for (let i = 0, j = 0; i < n; i++) {
    const d = open ? (i * length) / (n - 1) : (i * length) / n;
    while (j < segs - 1 && cum[j + 1] < d) j++;
    const a = path[j], b = path[(j + 1) % m], seg = cum[j + 1] - cum[j];
    const t = seg > 1e-9 ? clamp((d - cum[j]) / seg, 0, 1) : 0;
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return out;
}

/**
 * @param {import('./trackDefs.js').TrackDef} def
 * @returns {object} Track, see CONTRACT.md. Extra fields: `corners`
 *   [{ from, to, radius, side (+1 left, -1 right) }] in lap distance, `entrance` (asphalt rectangle
 *   between road and pad; on a pass the run-out after the finish), `curbWidth`, `tilt` (the mountain
 *   plane of a pass, height = a x + b z + c, or null), and per point `bank`, `curbLeft`, `curbRight`,
 *   `gravelLeft`, `gravelRight`. Walls on the hill side of a pass carry `rock: true`.
 */
export function buildTrack(def) {
  const open = def.kind === 'pass';
  const closed = !open;

  // ---- centerline
  const { path, arcs } = filletDef(def, 0.25);
  let line, d1;
  if (closed) {
    const raw = resampleLoop(path.map((p) => p[0]), path.map((p) => p[1]));
    line = resampleLoop(smoothLoop(raw.x, EASE, 2), smoothLoop(raw.z, EASE, 2));
    d1 = differentiateLoop(line.x, line.z, line.step);
  } else {
    const raw = resampleOpen(path.map((p) => p[0]), path.map((p) => p[1]));
    line = resampleOpen(smoothOpen(raw.x, EASE, 2, true), smoothOpen(raw.z, EASE, 2, true));
    d1 = differentiateOpen(line.x, line.z, line.step);
  }
  const { x: px, z: pz, n, step, length } = line;
  const { tx, tz, k } = d1;
  /** Smoothing that matches the topology. */
  const smooth = (arr, radius, passes = 1, reflect = false) =>
    (closed ? smoothLoop(arr, radius, passes) : smoothOpen(arr, radius, passes, reflect));
  const curvature = smooth(k, 2);
  const wrap = closed ? (i) => ((i % n) + n) % n : (i) => clamp(i, 0, n - 1);
  /** Set arr[i] = value for all samples from a to b (wrapping around the lap on a circuit). */
  const paint = (arr, a, b, value = 1) => {
    if (open) {
      for (let i = clamp(a, 0, n - 1); i <= clamp(b, 0, n - 1); i++) arr[i] = value;
      return;
    }
    for (let i = 0, count = wrap(b - a); i <= count; i++) arr[wrap(a + i)] = value;
  };

  // The def gives corner data at the arc ends; find the samples that belong to them.
  const sampleAt = ([x, z]) => {
    let best = 0, bd = Infinity;
    for (let i = 0; i < n; i++) {
      const d = (px[i] - x) ** 2 + (pz[i] - z) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  };
  const spans = arcs.map((a) => [sampleAt(a.from), sampleAt(a.to)]);

  // ---- height profile, linear between the arc ends, then smoothed
  const knots = def.corners.flatMap((c, i) => {
    const [a, b] = Array.isArray(c.y) ? c.y : [c.y, c.y];
    return [[wrap(spans[i][0] - (c.lead ?? 0)), a], [spans[i][1], b]];
  });
  const profileRaw = new Float64Array(n);
  if (closed) {
    knots.forEach(([i0, v0], i) => {
      const [i1, v1] = knots[(i + 1) % knots.length];
      const count = wrap(i1 - i0);
      for (let j = 0; j < count; j++) profileRaw[wrap(i0 + j)] = v0 + ((v1 - v0) * j) / count;
    });
  } else {
    // Level ground at both ends: the start area and the run-out are flat.
    const first = knots[0][1], last = knots[knots.length - 1][1];
    const y0 = def.start.y ?? first, flat = Math.round((def.startDist ?? START_DIST) + START_FLAT);
    const all = [[0, y0], [flat, y0], ...knots, [n - 1, def.finish.y ?? last]];
    for (let i = 0; i < all.length - 1; i++) {
      const [i0, v0] = all[i], [i1, v1] = all[i + 1];
      for (let j = i0; j <= i1; j++) profileRaw[j] = i1 > i0 ? v0 + ((v1 - v0) * (j - i0)) / (i1 - i0) : v1;
    }
  }
  const profile = smooth(profileRaw, 18, 3, true);

  // ---- width, surface, banking
  const widthRaw = new Float64Array(n).fill(def.width);
  const wet = new Uint8Array(n);
  def.corners.forEach((c, i) => {
    paint(widthRaw, spans[i][0], spans[i][1], c.w ?? def.width);
    if (c.wet) paint(wet, spans[i][0] - WET_LEAD, spans[i][1] + WET_LEAD);
  });
  const width = smooth(widthRaw, 12, 2);
  const nx = Float64Array.from(tz), nz = Float64Array.from(tx, (v) => -v);
  // Banking drops the inner side: in a left turn the left side is lower.
  const bank = smooth(curvature.map((v) => clamp(-v * BANK_GAIN, -BANK_MAX, BANK_MAX)), 11, 2);

  // ---- corners, curbs, gravel
  const corners = [];
  const onStraight = new Uint8Array(n); // part of a long straight
  for (let i = 0, cur = null; i < n; i++) {
    const side = Math.abs(curvature[i]) > CORNER_K ? Math.sign(curvature[i]) : 0;
    if (side && cur && cur.side === side) cur.b = i;
    else {
      cur = side ? { a: i, b: i, side } : null;
      if (cur) corners.push(cur);
    }
  }
  const curbL = new Uint8Array(n), curbR = new Uint8Array(n);
  const gravelL = new Uint8Array(n), gravelR = new Uint8Array(n);
  const racing = !open && !def.paved; // a mountain road and a paved yard have neither curbs nor gravel traps
  const wideL = def.paved ? new Uint8Array(n) : gravelL, wideR = def.paved ? new Uint8Array(n) : gravelR; // more room to the wall
  corners.forEach((c, i) => {
    const left = c.side > 0;
    if (racing) {
      paint(left ? curbL : curbR, c.a, c.b);             // inside
      paint(left ? curbR : curbL, c.b - 12, c.b + 20);   // exit
    }
    if (!open) paint(left ? wideR : wideL, c.a, c.b + 15); // outside: gravel on a race circuit
    const next = closed ? corners[(i + 1) % corners.length].a : corners[i + 1]?.a ?? n - 1;
    if (wrap(next - c.b) >= LONG_STRAIGHT || (open && next - c.b >= LONG_STRAIGHT)) paint(onStraight, c.b, next);
  });
  const baseRunoff = def.runoff ?? RUNOFF;
  const runoff = (gravel) => smooth(Float64Array.from(gravel, (g) => (g ? def.runoffOutside ?? RUNOFF_OUTSIDE : baseRunoff)), 10, 2);
  const runL = runoff(wideL), runR = runoff(wideR);

  // ---- walls around the drivable area
  const pad = def.pad ?? null;
  const entrance = def.entrance ?? def.runout ?? null;
  const discs = Array.from({ length: n }, (_, i) => {
    const shift = (runL[i] - runR[i]) / 2;
    return { x: px[i] + nx[i] * shift, z: pz[i] + nz[i] * shift, r: (width[i] + runL[i] + runR[i]) / 2 };
  });
  for (const s of def.stations ?? []) for (const [u, l, r] of stationDiscs()) {
    const i = wrap(Math.round((s.at + u) / step));
    discs.push({ x: px[i] + nx[i] * l, z: pz[i] + nz[i] * l, r });
  }
  const area = pad ? grow(pad, PAD_VERGE) : null;
  const bounds = area ? { ...area } : { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  const extend = (r) => {
    bounds.minX = Math.min(bounds.minX, r.minX);
    bounds.maxX = Math.max(bounds.maxX, r.maxX);
    bounds.minZ = Math.min(bounds.minZ, r.minZ);
    bounds.maxZ = Math.max(bounds.maxZ, r.maxZ);
  };
  for (const d of discs) extend({ minX: d.x - d.r, maxX: d.x + d.r, minZ: d.z - d.r, maxZ: d.z + d.r });
  if (entrance) extend(grow(entrance, ENTRANCE_VERGE));
  for (const key of ['minX', 'minZ']) bounds[key] = Math.floor(bounds[key]) - MARGIN;
  for (const key of ['maxX', 'maxZ']) bounds[key] = Math.ceil(bounds[key]) + MARGIN;
  const shapes = [];
  if (area) shapes.push(roundedBox(area, PAD_VERGE));
  if (entrance) shapes.push(roundedBox(grow(entrance, ENTRANCE_VERGE), 1));
  const loops = contourLoops(discs, shapes, bounds);

  // ---- terrain. A pass lies on a mountain: beyond the walls the ground follows a plane fitted to the road.
  let tilt = null;
  const edge = new Float64Array(n);
  if (open) {
    let sx = 0, sz = 0, sy = 0, sxx = 0, sxz = 0, szz = 0, sxy = 0, szy = 0;
    for (let i = 0; i < n; i++) {
      sx += px[i]; sz += pz[i]; sy += profile[i];
    }
    const mx = sx / n, mz = sz / n, my = sy / n;
    for (let i = 0; i < n; i++) {
      const dx = px[i] - mx, dz = pz[i] - mz, dy = profile[i] - my;
      sxx += dx * dx; sxz += dx * dz; szz += dz * dz; sxy += dx * dy; szy += dz * dy;
    }
    const det = sxx * szz - sxz * sxz;
    const a = (sxy * szz - szy * sxz) / det, b = (szy * sxx - sxy * sxz) / det;
    tilt = { a, b, c: my - a * mx - b * mz, from: TILT_GAP, ramp: TILT_RAMP };
    for (let i = 0; i < n; i++) edge[i] = width[i] / 2 + Math.max(runL[i], runR[i]);
  }
  const nearest = createNearest(px, pz, bounds);
  const { heightAt, normalAt } = bakeTerrain(
    { x: px, z: pz, nx, nz, y: profile, bank, n, edge }, bounds, [pad, entrance].filter(Boolean),
    def.padHeight ?? 0, tilt);

  // Result of the last `locate` call. Kept here so that surfaceAt needs no allocation.
  let locDist = 0, locLateral = 0, locIndex = 0;
  /** Exact projection onto the centerline. Beyond the ends of a pass the lateral is the distance to the end. */
  function locate(x, z) {
    const near = nearest(x, z);
    let best = Infinity;
    for (let s = 0; s < 2; s++) {
      let i;
      if (closed) i = s === 1 ? near : near === 0 ? n - 1 : near - 1;
      else {
        i = s === 1 ? near : near - 1;
        if (i < 0 || i > n - 2) continue;
      }
      const j = i === n - 1 ? 0 : i + 1;
      const ex = px[j] - px[i], ez = pz[j] - pz[i];
      const rx = x - px[i], rz = z - pz[i];
      const t = clamp((rx * ex + rz * ez) / (ex * ex + ez * ez), 0, 1);
      const dx = rx - ex * t, dz = rz - ez * t, d2 = dx * dx + dz * dz;
      if (d2 < best) {
        best = d2;
        locDist = (i + t) * step;
        locLateral = dx * ez - dz * ex >= 0 ? Math.sqrt(d2) : -Math.sqrt(d2);
      }
    }
    if (closed) {
      if (locDist >= length) locDist = 0;
      locIndex = Math.round(locDist / step) % n;
    } else {
      if (locDist > length) locDist = length;
      locIndex = Math.min(n - 1, Math.round(locDist / step));
    }
  }

  /** `hintIndex` is part of the contract, but the lookup is exact and fast without it. */
  function project(x, z, hintIndex, out = { dist: 0, lateral: 0, index: 0, offRoad: false }) {
    locate(x, z);
    out.dist = locDist;
    out.lateral = locLateral;
    out.index = locIndex;
    out.offRoad = Math.abs(locLateral) > width[locIndex] / 2;
    return out;
  }

  // Road state (setRoad): the weather wets the paved road; puddles only on a wet road.
  let road = 'dry', puddlesOn = false, puddles = [], water = null;
  const roofed = def.roofed ?? null;
  const paved = (x, z) => (water ? surfaceOf(water, x, z, locLateral, def.lanes) : road === 'dry' ? 'asphalt' : road);
  function surfaceAt(x, z) {
    locate(x, z);
    const over = Math.abs(locLateral) - width[locIndex] / 2;
    if (roofed) for (const [from, to] of roofed) if (locDist > from && locDist < to) return 'asphalt';
    if (over <= 0) {
      const full = water ? water.pools : puddlesOn ? 1 : 0;
      if (full > 0) for (let i = 0; i < puddles.length; i++) {
        const q = puddles[i];
        if ((x - q.x) ** 2 + (z - q.z) ** 2 < q.r * q.r * full) return 'puddle';
      }
      return wet[locIndex] ? 'wet' : paved(x, z);
    }
    if (def.paved || inside(pad, x, z) || inside(entrance, x, z)) return paved(x, z);
    const left = locLateral > 0;
    if (over <= CURB && (left ? curbL : curbR)[locIndex]) return road === 'wet' ? 'wet' : 'curb';
    return over <= RUNOFF_OUTSIDE + 1 && (left ? gravelL : gravelR)[locIndex] ? 'gravel' : 'grass';
  }

  // ---- public data
  const points = Array.from({ length: n }, (_, i) => ({
    x: px[i], y: heightAt(px[i], pz[i]), z: pz[i], tx: tx[i], tz: tz[i], nx: nx[i], nz: nz[i],
    width: width[i], dist: i * step, surface: wet[i] ? 'wet' : 'asphalt', curvature: curvature[i],
    bank: bank[i], curbLeft: !!curbL[i], curbRight: !!curbR[i],
    gravelLeft: !!gravelL[i], gravelRight: !!gravelR[i],
  }));

  /** Interpolated centerline point; wraps on a circuit, clamps to [0, length] on a pass. Pass `out` to avoid an allocation. */
  function pointAt(dist, out = {}) {
    let i, t, b;
    if (closed) {
      const s = (((dist % length) + length) % length) / step;
      i = Math.floor(s) % n;
      t = s - Math.floor(s);
      b = points[i === n - 1 ? 0 : i + 1];
    } else {
      const s = (dist < 0 ? 0 : dist > length ? length : dist) / step;
      i = Math.min(n - 2, Math.floor(s));
      t = s - i;
      b = points[i + 1];
    }
    const a = points[i];
    const ux = a.tx + (b.tx - a.tx) * t, uz = a.tz + (b.tz - a.tz) * t, l = Math.hypot(ux, uz);
    out.x = a.x + (b.x - a.x) * t;
    out.y = a.y + (b.y - a.y) * t;
    out.z = a.z + (b.z - a.z) * t;
    out.tx = ux / l;
    out.tz = uz / l;
    out.nx = out.tz;
    out.nz = -out.tx;
    out.width = a.width + (b.width - a.width) * t;
    out.curvature = a.curvature + (b.curvature - a.curvature) * t;
    return out;
  }
  const scratch = {};
  function yawAt(dist) {
    pointAt(dist, scratch);
    return Math.atan2(scratch.tx, scratch.tz);
  }

  // A pass: rails where the ground falls away, a rock face where it rises. Decided per side and
  // smoothed along the road, so the barrier does not flicker between the two.
  let hillL = null, hillR = null;
  if (open) {
    const probe = (i, side) => {
      const d = width[i] / 2 + (side > 0 ? runL[i] : runR[i]) + HILL_PROBE;
      return heightAt(px[i] + nx[i] * d * side, pz[i] + nz[i] * d * side) - profile[i];
    };
    const rise = (side) => smoothOpen(Float64Array.from({ length: n }, (_, i) => probe(i, side)), 15, 2);
    hillL = rise(1);
    hillR = rise(-1);
  }
  const nearPad = pad ? grow(pad, 12) : null;
  const wallKind = (x, z) => {
    if (inside(nearPad, x, z)) return 'concrete';
    locate(x, z);
    if (open) {
      const end = locDist <= 0 || locDist >= length;
      return !end && (locLateral > 0 ? hillL : hillR)[locIndex] > HILL_RISE ? 'rock' : 'rail';
    }
    if (def.paved) return 'concrete';
    if ((locLateral > 0 ? gravelL : gravelR)[locIndex]) return 'tires';
    return onStraight[locIndex] ? 'concrete' : 'rail';
  };
  const walls = loops.flatMap((loop) => loop.map(([x1, z1], i) => {
    const [x2, z2] = loop[(i + 1) % loop.length];
    const kind = wallKind((x1 + x2) / 2, (z1 + z2) / 2);
    if (kind === 'rock') return { x1, z1, x2, z2, h: WALL_HEIGHT.concrete, kind: 'concrete', rock: true };
    return { x1, z1, x2, z2, h: WALL_HEIGHT[kind], kind };
  }));

  for (const s of def.stations ?? []) walls.push(...solidWalls({ pointAt }, s));

  const startDist = closed ? 0 : def.startDist ?? START_DIST;
  const count = def.checkpoints;
  const checkpoints = Array.from({ length: count }, (_, i) => {
    const dist = i === count - 1 ? length : startDist + ((length - startDist) * (i + 1)) / count;
    const p = pointAt(dist);
    return { dist, x: p.x, y: heightAt(p.x, p.z), z: p.z, yaw: yawAt(dist), width: p.width };
  });
  const spawnDist = closed ? length - SPAWN_BACK : startDist - SPAWN_BACK;
  const home = def.stations?.find((s) => s.start); // a run may start at a fuel station
  const start = home ? stationAt({ pointAt }, home, YARD.start.u, YARD.start.l) : pointAt(spawnDist);

  const track = {
    def, closed, length, points, bounds,
    laps: def.laps ?? (closed ? 3 : 1), mood: def.mood ?? 'day', startDist,
    pad: pad ? { ...pad } : null, entrance: entrance ? { ...entrance } : null, curbWidth: CURB, tilt,
    corners: corners.map(({ a, b, side }) => {
      let max = 0;
      for (let i = a; i <= b; i++) max = Math.max(max, Math.abs(curvature[i]));
      return { from: a * step, to: b * step, radius: 1 / max, side };
    }),
    heightAt, normalAt, surfaceAt,
    walls, wallsNear: createWallIndex(walls, bounds),
    project, pointAt, yawAt, checkpoints,
    spawn: { pos: { x: start.x, y: heightAt(start.x, start.z), z: start.z }, yaw: home ? start.yaw : yawAt(spawnDist) },
    /** Fixed puddle spots (js/track/puddles.js); wet only after setRoad('wet', true). */
    puddles: [],
    get road() { return water ? roadStateOf(water) : road; },
    /**
     * Road state of the next run: 'dry' (as built), 'damp' or 'wet' paved road; `withPuddles` turns the
     * puddles on, on a wet road only. The track object is cached between runs: every run sets it.
     */
    setRoad(next, withPuddles = false) {
      road = next === 'damp' || next === 'wet' ? next : 'dry';
      puddlesOn = road === 'wet' && !!withPuddles;
      water = null;
    },
    /** Weather that changes while one drives (js/world/expressway/weather.js water: { film, cover, pools }, read live); null or setRoad: none. */
    setWater(live) { water = live; },
  };
  if (def.stations) addStations(track);
  puddles = findPuddles(track);
  track.puddles = puddles.map((q) => Object.freeze({ ...q }));
  return track;
}
