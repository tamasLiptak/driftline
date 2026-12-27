// Turns a TrackDef into the Track object described in CONTRACT.md. Pure JS, deterministic.
// A circuit is a closed loop; a pass is an open road from `start` to `finish`.
import { findPuddles } from './puddles.js';
import { surfaceOf, roadStateOf } from './water.js';
import {
  filletLoop, resampleLoop, smoothLoop, differentiateLoop,
  filletOpen, resampleOpen, smoothOpen, differentiateOpen,
} from './spline.js';
import { terrainSteps } from './terrain.js';
import { atOnce } from './steps.js';
import { contourLoops, createWallIndex, roundedBox } from './walls.js';
import { STATION, addStations, innerOf, outerOf, tiltOf, shiftOf, placeWalls, solidWalls, stationAt, stationDiscs, YARD } from './stations.js';
import { nearestSteps } from './nearest.js';
import { ROUTE, buildRoute, flares, parentOf } from './routes.js';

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
const GAP_REACH = 1600;            // m along a route from its ends within which gap() counts over to the ring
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
export const buildTrack = (def) => atOnce(buildTrackSteps(def));
/** The same in steps (steps.js). */
export function* buildTrackSteps(def) {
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

  // ---- routes that leave the ring (routes.js)
  const routes = [];
  const routeOf = (dist) => (dist >= ROUTE ? routes[Math.floor(dist / ROUTE) - 1] ?? null : null);
  /** Raw sample of the road at a distance, before the ground is baked. */
  const lineAt = (dist) => {
    const o = routeOf(dist);
    if (o) { const i = clamp(Math.round((dist - o.base) / o.step), 0, o.n - 1); return { x: o.x[i], z: o.z[i], tx: o.tx[i], tz: o.tz[i], nx: o.nx[i], nz: o.nz[i], y: o.y[i], bank: o.bank[i] }; }
    const i = wrap(Math.round(dist / step)); return { x: px[i], z: pz[i], tx: tx[i], tz: tz[i], nx: nx[i], nz: nz[i], y: profile[i], bank: bank[i] };
  };
  /** The plane of a road under a place near the distance `dist` on it: m to the left, height, cross slope. */
  const beside = (x, z, dist) => {
    const o = routeOf(dist);
    if (o) {
      const mid = Math.round((dist - o.base) / o.step), on = (i) => clamp(i, 0, o.n - 1); let best = 0, bd = Infinity;
      for (let k = -60; k <= 60; k++) { const i = on(mid + k), d = (o.x[i] - x) ** 2 + (o.z[i] - z) ** 2; if (d < bd) { bd = d; best = i; } }
      const dx = x - o.x[best], dz = z - o.z[best], lat = dx * o.nx[best] + dz * o.nz[best], along = (dx * o.tx[best] + dz * o.tz[best]) / o.step, j = on(best + (along < 0 ? -1 : 1)), t = Math.min(1, Math.abs(along)), slope = o.bank[best] + (o.bank[j] - o.bank[best]) * t;
      return { lat, y: o.y[best] + (o.y[j] - o.y[best]) * t + slope * clamp(lat, -24, 24), bank: slope, index: best, route: o };
    }
    const mid = Math.round(dist / step); let best = 0, bd = Infinity;
    for (let k = -40; k <= 40; k++) { const i = wrap(mid + k), d = (px[i] - x) ** 2 + (pz[i] - z) ** 2; if (d < bd) { bd = d; best = i; } }
    const lat = (x - px[best]) * nx[best] + (z - pz[best]) * nz[best];
    // Between two samples, or the route would climb in steps of a sample beside a road that climbs evenly.
    const along = ((x - px[best]) * tx[best] + (z - pz[best]) * tz[best]) / step, j = wrap(best + (along < 0 ? -1 : 1)), t = Math.min(1, Math.abs(along)), slope = bank[best] + (bank[j] - bank[best]) * t;
    return { lat, y: profile[best] + (profile[j] - profile[best]) * t + slope * clamp(lat, -9, 24), bank: slope, index: best };
  };
  (def.routes ?? []).forEach((r, k) => routes.push(buildRoute(r, k + 1, lineAt, beside, parentOf(def, r))));
  const total = routes.reduce((sum, o) => { o.first = sum; return sum + o.n; }, n);
  /** One array over all roads: the ring's own, then every route's. */
  const all = (own, key) => { if (!routes.length) return own; const out = new Float64Array(total); out.set(own); for (const o of routes) out.set(o[key], o.first); return out; };

  // A rest area lies on the height of its own road up to its outer wall, and the road above it stays level up to its edge:
  // heights beside both that only the terrain sees.
  const extra = [];
  for (const s of def.stations ?? []) if (s.rest) for (let u = s.rest.from - 6; u <= s.rest.to + 16; u += 2.5) {
    const o = routeOf(s.at), p = lineAt(s.at + u), up = parentOf(def, o.def), put = (x, z, y) => { const one = { x, z, nx: p.nx, nz: p.nz, y, bank: 0, share: 2 }; extra.push(one, one); }; // the terrain takes every second one
    for (let l = STATION.lane + 7; l <= outerOf(u, s) + 3; l += 3) put(p.x + p.nx * (l - STATION.lane), p.z + p.nz * (l - STATION.lane), p.y);
    for (let l = STATION.lane - 6.4; l > innerOf(u, s) - 1; l -= 3) put(p.x + p.nx * (l - STATION.lane), p.z + p.nz * (l - STATION.lane), p.y - tiltOf(l, u, s));
    let d = o.def.from.at + u + s.at - o.base, q = lineAt(d); for (let k = 0; k < 5; k++) { d += (p.x - q.x) * q.tx + (p.z - q.z) * q.tz; q = lineAt(d); } for (const k of [2.5, 5, up.half + up.runoff + 0.8]) put(q.x + q.nx * k * o.side, q.z + q.nz * k * o.side, q.y + q.bank * k * o.side);
  }
  const ground = (own, key) => { const line = all(own, key); if (!extra.length) return line; const out = new Float64Array(total + extra.length); out.set(line); extra.forEach((o, i) => { out[total + i] = o[key]; }); return out; };

  // ---- walls around the drivable area
  const pad = def.pad ?? null;
  const entrance = def.entrance ?? def.runout ?? null;
  const discs = Array.from({ length: n }, (_, i) => {
    const shift = (runL[i] - runR[i]) / 2;
    return { x: px[i] + nx[i] * shift, z: pz[i] + nz[i] * shift, r: (width[i] + runL[i] + runR[i]) / 2 };
  });
  for (const o of routes) {
    const r = o.half + (o.def.runoff ?? baseRunoff);
    for (let i = 0; i < o.n; i++) discs.push({ x: o.x[i], z: o.z[i], r });
    if (o.place) discs.push({ x: o.place.x, z: o.place.z, r: o.place.r });
  }
  const LOBE = 3; // m, circles this large pave the ground on which the lanes of a route open and close beside the ring
  for (const [from, to, edge, side, o] of flares(def)) for (let d = from; d <= to; d++) {
    const p = lineAt(d); for (let l = edge(d) - LOBE; l > parentOf(def, o).half - 2; l -= 4) discs.push({ x: p.x + p.nx * l * side, z: p.z + p.nz * l * side, r: LOBE });
  }
  for (const s of def.stations ?? []) for (const [u, l, r] of stationDiscs(s)) {
    const p = lineAt(s.at + u), k = l - shiftOf(def, s);
    discs.push({ x: p.x + p.nx * k, z: p.z + p.nz * k, r });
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
  yield; const loops = contourLoops(discs, shapes, bounds);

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
  yield; const nearest = yield* nearestSteps(all(px, 'x'), all(pz, 'z'), bounds);
  const { heightAt, normalAt } = yield* terrainSteps(
    { x: ground(px, 'x'), z: ground(pz, 'z'), nx: ground(nx, 'nx'), nz: ground(nz, 'nz'), y: ground(profile, 'y'), bank: ground(bank, 'bank'), n: total + extra.length, edge, share: routes.length ? ground(new Float64Array(n).fill(1), 'share') : null }, bounds, [pad, entrance].filter(Boolean),
    def.padHeight ?? 0, tilt);

  // Result of the last `locate` call. Kept here so that surfaceAt needs no allocation.
  let locDist = 0, locLateral = 0, locIndex = 0, locRoute = null;
  /** On a route. True if the place is its own: on the ring's paved width it belongs to the ring. */
  function locateRoute(o, near, x, z) {
    let best = Infinity;
    for (let i = Math.max(0, near - 1); i <= Math.min(o.n - 2, near); i++) {
      const ex = o.x[i + 1] - o.x[i], ez = o.z[i + 1] - o.z[i], rx = x - o.x[i], rz = z - o.z[i], t = clamp((rx * ex + rz * ez) / (ex * ex + ez * ez), 0, 1);
      const dx = rx - ex * t, dz = rz - ez * t, d2 = dx * dx + dz * dz;
      if (d2 < best) { best = d2; locDist = o.base + Math.min(o.length, (i + t) * o.step); locLateral = dx * ez - dz * ex >= 0 ? Math.sqrt(d2) : -Math.sqrt(d2); }
    }
    locIndex = near; locRoute = o;
    return true;
  }
  /** Exact projection onto the centerline. Beyond the ends of a pass the lateral is the distance to the end. */
  function locate(x, z) {
    let near = nearest(x, z);
    locRoute = null;
    if (near >= n) {
      let k = 0; while (k < routes.length - 1 && near >= routes[k + 1].first) k++;
      const o = routes[k], i = near - o.first, near2 = o.lat[i];
      if (near2 < Infinity) { // where both roads are one: the paved width of the ring belongs to the ring
        const start = i < o.n / 2, p = beside(x, z, start ? o.def.from.at + i * o.step : o.def.to.at - (o.n - 1 - i) * o.step);
        const past = ((x - o.x[i]) * o.tx[i] + (z - o.z[i]) * o.tz[i]) * (start ? -1 : 1), over = start ? i === 0 : i === o.n - 1; // before its first metre, behind its last one
        if (Math.abs(p.lat) > (p.route ? p.route.half : width[p.index] / 2) && !(over && past > 0)) return locateRoute(o, i, x, z);
        if (p.route) return locateRoute(p.route, p.index, x, z);
        near = p.index;
      } else return locateRoute(o, i, x, z);
    }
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
    out.offRoad = Math.abs(locLateral) > (locRoute ? locRoute.half : width[locIndex] / 2);
    return out;
  }

  // Road state (setRoad): the weather wets the paved road; puddles only on a wet road.
  let road = 'dry', puddlesOn = false, puddles = [], water = null;
  const roofed = def.roofed ?? null;
  const paved = (x, z) => (water ? surfaceOf(water, x, z, locLateral, locRoute?.def.lanes ?? def.lanes) : road === 'dry' ? 'asphalt' : road);
  function surfaceAt(x, z) {
    locate(x, z);
    if (roofed) for (const [from, to] of roofed) if (locDist > from && locDist < to) return 'asphalt';
    if (locRoute) return paved(x, z);
    const over = Math.abs(locLateral) - width[locIndex] / 2;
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

  for (const o of routes) o.points = Array.from({ length: o.n }, (_, i) => ({
    x: o.x[i], y: heightAt(o.x[i], o.z[i]), z: o.z[i], tx: o.tx[i], tz: o.tz[i], nx: o.nx[i], nz: o.nz[i],
    width: o.def.width, dist: o.base + i * o.step, surface: 'asphalt', curvature: o.curvature[i], bank: o.bank[i],
  }));

  /** Interpolated centerline point; wraps on a circuit, clamps to [0, length] on a pass. Pass `out` to avoid an allocation. */
  function pointAt(dist, out = {}) {
    if (dist >= ROUTE) {
      const o = routeOf(dist);
      if (o) {
        const s = clamp((dist - o.base) / o.step, 0, o.n - 1), i = Math.min(o.n - 2, Math.floor(s)), t = s - i, a = o.points[i], b = o.points[i + 1];
        const ux = a.tx + (b.tx - a.tx) * t, uz = a.tz + (b.tz - a.tz) * t, l = Math.hypot(ux, uz);
        out.x = a.x + (b.x - a.x) * t; out.y = a.y + (b.y - a.y) * t; out.z = a.z + (b.z - a.z) * t;
        out.tx = ux / l; out.tz = uz / l; out.nx = out.tz; out.nz = -out.tx;
        out.width = o.def.width; out.curvature = a.curvature + (b.curvature - a.curvature) * t;
        return out;
      }
    }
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
    // Steel rails that let the view through; concrete only beside the ring.
    if (locRoute && (locRoute.parent.number || Math.min(locDist - locRoute.base, locRoute.length - locDist + locRoute.base) > 160)) return 'rail';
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

  for (const s of def.stations ?? []) walls.push(...solidWalls({ pointAt }, { ...s, shift: shiftOf(def, s) }));
  walls.push(...placeWalls({ routes }));

  const startDist = closed ? 0 : def.startDist ?? START_DIST;
  const count = def.checkpoints;
  const checkpoints = Array.from({ length: count }, (_, i) => {
    const dist = i === count - 1 ? length : startDist + ((length - startDist) * (i + 1)) / count;
    const p = pointAt(dist);
    return { dist, x: p.x, y: heightAt(p.x, p.z), z: p.z, yaw: yawAt(dist), width: p.width };
  });
  const spawnDist = closed ? length - SPAWN_BACK : startDist - SPAWN_BACK;
  const home = def.stations?.find((s) => s.start); // a run may start at a fuel station
  // Or at a place of its own on any road: def.spawn = { d, l }.
  const own = def.spawn ? pointAt(def.spawn.d, {}) : null, start = own ? { x: own.x + own.nx * def.spawn.l, y: own.y, z: own.z + own.nz * def.spawn.l, yaw: Math.atan2(own.tx, own.tz) } : home ? stationAt({ pointAt }, home, YARD.start.u, YARD.start.l) : pointAt(spawnDist);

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
    /** Routes beside the ring (routes.js): { id, base, length, def, points, lat }; empty on other tracks. routeOf(dist): the one a distance lies on, or null. */
    routes, routeOf,
    /** m from b to a along the same road, on the ring the short way round; Infinity on two different roads. */
    apart(a, b) {
      if (a < ROUTE && b < ROUTE) { const d = a - b; return closed ? d - length * Math.round(d / length) : d; }
      return Math.floor(a / ROUTE) === Math.floor(b / ROUTE) ? a - b : Infinity;
    },
    /** A distance brought back on to its road: round the ring, or held at the ends of a route. */
    over(dist) { const o = routeOf(dist); return o ? clamp(dist, o.base, o.base + o.length) : ((dist % length) + length) % length; },
    /** The place on the ring or on a route from the ring to the ring that goes with one on a road beside it without traffic (a rest area). */
    through(dist) {
      for (let o = routeOf(dist); o && o.def.traffic === 0; o = routeOf(dist)) {
        const u = dist - o.base, { from, to } = o.def;
        dist = u < o.length / 2 ? from.at + u : to.at - (o.length - u);
      }
      return dist;
    },
    /** m to drive from a forward to b, below 0 when b lies behind; also from a road to a route that leaves it and back within GAP_REACH of where they part or meet. Else Infinity. */
    gap(a, b) {
      const o = routeOf(a), p = routeOf(b);
      if (o === p) return this.apart(b, a);
      const out = !!o && o.parent.number === (p?.number ?? 0); // from a route to the road it leaves
      if (!out && p?.parent.number !== (o?.number ?? 0)) return Infinity;
      const r = out ? o : p, u = (out ? a : b) - r.base, s = out ? b : a, { from, to } = r.def;
      const d = u < r.length / 2 ? u + this.apart(from.at, s) : u - r.length + this.apart(to.at, s);
      return Math.min(u, r.length - u) > GAP_REACH ? Infinity : out ? -d : d;
    },
    /** The same as one number that grows from the fork to the joint, for laps and maps. */
    lapDist(dist) {
      let o = routeOf(dist), u = o ? dist - o.base : 0;
      if (!o) return dist;
      const at = o.def.from.at + (o.def.to.at - o.def.from.at) * u / o.length;
      return at >= ROUTE ? this.lapDist(at) : at;
    },
    /** The place on the ring that goes with a distance: where its route leaves the ring or comes back, whichever is nearer. */
    ringDist(dist) {
      let o = routeOf(dist), u = o ? dist - o.base : 0;
      if (!o) return dist;
      while (o && o.def.from.at >= ROUTE) { u = u > o.length / 2 ? o.def.to.at : o.def.from.at; o = routeOf(u); u -= o.base; }
      return u < o.length / 2 ? o.def.from.at + Math.min(u, 400) : o.def.to.at - Math.min(o.length - u, 400);
    },
    spawn: { pos: { x: start.x, y: heightAt(start.x, start.z), z: start.z }, yaw: own || home ? start.yaw : yawAt(spawnDist) },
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
