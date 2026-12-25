// Drift zones: the tightest corners of a track, judged with a grade S/A/B/C per pass.
// Pure JS: no three.js, no DOM. See docs/superpowers/specs/2026-12-18-drift-zones-design.md.
import { filletLoop, filletOpen } from '../track/spline.js';

/** Grades from best to worst. A pass without any drift has no grade (null, shown as "–"). */
export const GRADES = ['S', 'A', 'B', 'C'];

// ---- zone finding
const MAX_RADIUS = 50;    // an arc of the layout this tight (m) can be a zone
const MIN_TURN = 60;      // ... if it turns at least this much (deg, all arcs of a group together)
const MERGE_GAP = 40;     // tight arcs closer than this (m, arc end to next arc start) form one zone
const RUN_IN = 15;        // zone start before the first arc, m
const RUN_OUT = 5;        // zone end after the last arc, m
const LINE_GAP = 2;       // circuit: zones keep this far from the finish line, m
const MIN_ZONES = 3;
const MAX_ZONES = 6;
const MIN_SPACING = 5;    // free road between two zones, m (more than one fixed step can travel)

// ---- judging
// Copied from js/game/drift.js (not exported there): points per second at full angle and reference speed.
const SCORE_RATE = 450;
const REF_SPEED = 80 / 3.6; // m/s, drift.js REF_SPEED
const WALL_IMPACT = 1.5;    // m/s, drift.js WALL_IMPACT: a hit this hard counts
const TELEPORT = 30;        // a larger move in one step is a respawn, m

/**
 * Grade limits. `normalized` = zone points / par, par = SCORE_RATE * length / REF_SPEED (a full-angle drift
 * at reference speed, multiplier 1, through the whole zone). Below the reference speed the speed factor and
 * the longer time in the zone cancel, so `normalized` is about angle factor x multiplier x share of the zone.
 * `coverage` = distance driven while scoring / zone length. A grade needs both of its limits.
 * With multiplier 1, `normalized` is at most 1 (45 deg the whole way), so S needs a multiplier of 2 or more
 * on top: a drift linked in from the corner before or a flick entry, at a big angle, through the whole zone.
 * Tuned with dev/zones.mjs (autopilot runs at 30 deg), 2026-12-18: a clean autopilot drift reads about
 * 0.45-0.6 at coverage 0.75-0.97 (A), the grip autopilot 0-0.3 at coverage 0-0.55 (none or C).
 */
export const GRADE_LIMITS = Object.freeze({
  S: Object.freeze({ normalized: 1.5, coverage: 0.9 }),
  A: Object.freeze({ normalized: 0.45, coverage: 0.7 }),
  B: Object.freeze({ normalized: 0.3, coverage: 0.55 }),
});
/** Less than this (both) is no drift at all: no grade. */
export const NO_GRADE = Object.freeze({ normalized: 0.02, coverage: 0.03 });

const cache = new WeakMap();
const NONE = Object.freeze([]);

/** Track distance of the point on the centerline nearest to [x, z]. */
function distOf(track, [x, z]) {
  return track.project(x, z).dist;
}

/**
 * The drift zones of a track: its tightest corners, each with a short run-in and run-out. Cached per track.
 * @param {object} track contract Track (def, closed, length, startDist, project)
 * @returns {Array<{ id: string, name: string, start: number, end: number, length: number }>}
 *   sorted by start, not overlapping, never across the finish line of a circuit nor before the start line
 *   of a pass. Ids are `${def.id}:${index of the tightest def corner}`. Treat the result as read-only.
 */
export function trackZones(track) {
  const hit = cache.get(track);
  if (hit) return hit;
  const def = track.def, L = track.length, closed = track.closed !== false;
  if (def.lanes) { cache.set(track, NONE); return NONE; } // an expressway: its mode counts one long chain, no graded corners
  const { arcs } = closed ? filletLoop(def.start, def.corners, 4) : filletOpen(def.start, def.corners, def.finish, 4);
  // Arcs as track-distance ranges, in driving order.
  const tight = [];
  arcs.forEach((arc, i) => {
    const r = def.corners[i].r;
    if (r > MAX_RADIUS) return;
    const a = distOf(track, arc.from);
    let b = distOf(track, arc.to);
    if (closed && b < a) b += L; // an arc across the line; dropped below
    tight.push({ index: i, r, a, b, turn: ((b - a) / r) * (180 / Math.PI) });
  });
  // Neighbouring tight arcs (a hairpin and its exit, an S) make one group.
  const groups = [];
  for (const arc of tight) {
    const last = groups[groups.length - 1];
    if (last && arc.a - last.b < MERGE_GAP) {
      last.b = Math.max(last.b, arc.b);
      last.turn += arc.turn;
      if (arc.r < last.r) { last.r = arc.r; last.index = arc.index; }
    } else groups.push({ ...arc });
  }
  // Clip to the drivable range: a circuit keeps off the line, a pass starts behind its start line.
  const lo = closed ? LINE_GAP : track.startDist + LINE_GAP;
  const hi = closed ? L - LINE_GAP : L - LINE_GAP;
  const candidates = [];
  for (const g of groups) {
    const start = Math.max(lo, g.a - RUN_IN), end = Math.min(hi, g.b + RUN_OUT);
    if (end - start < RUN_IN + RUN_OUT || g.b > hi || g.a < lo) continue;
    candidates.push({ ...g, start, end });
  }
  // Tightest first; enough turn wanted, but at least MIN_ZONES whatever the turn.
  candidates.sort((p, q) => p.r - q.r || p.index - q.index);
  const chosen = [];
  for (const c of candidates) {
    if (chosen.length >= MAX_ZONES) break;
    if (c.turn < MIN_TURN && chosen.length >= MIN_ZONES) continue;
    chosen.push(c);
  }
  chosen.sort((p, q) => p.start - q.start);
  const zones = [];
  for (const c of chosen) {
    const prev = zones[zones.length - 1];
    let start = c.start;
    if (prev && start < prev.end + MIN_SPACING) start = prev.end + MIN_SPACING;
    if (c.end - start < RUN_IN) continue; // squeezed out by its neighbour
    zones.push(Object.freeze({ id: `${def.id}:${c.index}`, name: def.corners[c.index].name, start, end: c.end, length: c.end - start }));
  }
  const result = Object.freeze(zones);
  cache.set(track, result);
  return result;
}

const RANK = { S: 0, A: 1, B: 2, C: 3 };
const rankOf = (g) => (g === null ? 4 : RANK[g]);

/**
 * Grade of one pass.
 * @param {number} normalized zone points / par
 * @param {number} coverage 0..1
 * @param {boolean} wall a wall hit in the zone: at best C
 * @returns {'S'|'A'|'B'|'C'|null} null = no drift in the zone
 */
export function gradeOf(normalized, coverage, wall) {
  if (!(normalized >= NO_GRADE.normalized) && !(coverage >= NO_GRADE.coverage)) return null;
  if (wall) return 'C';
  for (const g of ['S', 'A', 'B']) {
    const lim = GRADE_LIMITS[g];
    if (normalized >= lim.normalized && coverage >= lim.coverage) return g;
  }
  return 'C';
}

/** Points that a full-angle drift at reference speed earns through the whole zone (multiplier 1). */
export function zonePar(zone) {
  return (SCORE_RATE * zone.length) / REF_SPEED;
}

/** Did this car hit a wall hard enough in this step? Same rule as js/game/drift.js. */
function hitWall(car, events) {
  for (let i = 0; events && i < events.length; i++) {
    const e = events[i];
    if (e.type === 'wall' && e.impact >= WALL_IMPACT && (typeof e.car !== 'object' || e.car === car)) return true;
  }
  return false;
}

/**
 * Judges the passes of one car through the zones.
 * Call `update` once per fixed step after drift.update and race.update, with dist = race.progress.
 * The returned event objects are reused: read them before the next `update` (no allocation per step).
 * @param {object} track contract Track (closed, length)
 * @param {ReturnType<typeof trackZones>} zones
 */
export function createZoneJudge(track, zones) {
  const closed = track.closed !== false, L = track.length;
  const best = zones.map(() => ({ grade: null, points: 0, coverage: 0, wall: false, passes: 0 }));
  const enterEvent = { type: 'zone-enter', zone: null };
  const exitEvent = { type: 'zone-exit', zone: null, grade: null, points: 0, coverage: 0, wall: false };
  let prev = null;      // track distance in the last step, null = unknown
  let prevScore = 0;    // drift.score in the last step
  let inside = -1;      // index of the zone being passed, -1 = none
  let points = 0, driftDist = 0, driftTime = 0, wall = false;
  let rel = 0, far = 0; // distance into the zone in this pass, and the furthest reached: only new ground counts

  /** Is x crossed going forward from `from` by `moved` (moved may run over the line of a circuit)? */
  const crossedForward = (x, from, moved) => {
    const to = from + moved;
    if (x > from && x <= to) return true;
    return closed && ((x + L > from && x + L <= to) || (x - L > from && x - L <= to));
  };
  const crossedBack = (x, from, moved) => {
    const to = from + moved;
    if (x <= from && x > to) return true;
    return closed && ((x + L <= from && x + L > to) || (x - L <= from && x - L > to));
  };

  const judge = {
    /** Drop the pass in progress without a grade (respawn). */
    cancel() { inside = -1; prev = null; },

    /** Forget the current pass and all results (new race). */
    reset() {
      prev = null;
      prevScore = 0;
      inside = -1;
      for (const b of best) { b.grade = null; b.points = 0; b.coverage = 0; b.wall = false; b.passes = 0; }
    },

    /**
     * @param {object} car CarState (only compared against wall events)
     * @param {object} drift Drift (active, score)
     * @param {object[]} events this step's CarEvents
     * @param {number} dist the car's track distance (race.progress)
     * @param {number} dt fixed step, s
     * @returns {typeof enterEvent|typeof exitEvent|null} reused objects, see above
     */
    update(car, drift, events, dist, dt) {
      const score = drift.score;
      // drift.score falls to 0 when a drift ends; a clean drift's points were earned step by step before.
      const gained = score >= prevScore ? score - prevScore : score;
      prevScore = score;
      if (prev === null) {
        prev = dist;
        return null;
      }
      let moved = dist - prev;
      if (closed) {
        if (moved > L / 2) moved -= L;
        else if (moved < -L / 2) moved += L;
      }
      const from = prev;
      prev = dist;
      if (Math.abs(moved) > TELEPORT) {
        inside = -1; // respawn or teleport: the pass does not count
        return null;
      }
      if (inside >= 0) {
        const zone = zones[inside];
        if (crossedBack(zone.start, from, moved)) {
          inside = -1;
          return null;
        }
        // Points and coverage only for ground not covered before in this pass: circling (donuts) inside a
        // zone never crosses its start backwards, but it must not farm points or coverage either.
        rel += moved;
        const fresh = rel > far ? rel - far : 0;
        if (rel > far) far = rel;
        if (drift.active && gained > 0 && fresh > 0) {
          points += gained;
          driftTime += dt;
          driftDist += fresh;
        }
        if (hitWall(car, events)) wall = true;
        if (crossedForward(zone.end, from, moved)) return exit(inside);
        return null;
      }
      for (let i = 0; i < zones.length; i++) {
        if (!crossedForward(zones[i].start, from, moved)) continue;
        inside = i;
        points = 0;
        rel = far = 0;
        driftDist = 0;
        driftTime = 0;
        wall = false;
        enterEvent.zone = zones[i];
        return enterEvent;
      }
      return null;
    },

    /** Best pass per zone in this run (best grade, then most points), in zone order. */
    results() {
      return zones.map((z, i) => ({ id: z.id, name: z.name, ...best[i] }));
    },

    /**
     * Overall grade of the run: the mean rank of the best pass of every zone passed at least once
     * (a pass without a grade counts below C), rounded, at worst C. Null when no pass got a grade.
     * @returns {'S'|'A'|'B'|'C'|null}
     */
    overall() {
      let sum = 0, count = 0, graded = false;
      for (const b of best) {
        if (!b.passes) continue;
        sum += rankOf(b.grade);
        count++;
        if (b.grade !== null) graded = true;
      }
      if (!graded) return null;
      return GRADES[Math.min(3, Math.round(sum / count))];
    },

    /** Time spent drifting in the current pass, s (for debugging and the dev script). */
    get driftTime() { return driftTime; },
  };

  function exit(i) {
    const zone = zones[i];
    inside = -1;
    const coverage = Math.min(1, driftDist / zone.length);
    const grade = gradeOf(points / zonePar(zone), coverage, wall);
    const rounded = Math.round(points);
    const b = best[i];
    b.passes++;
    if (b.passes === 1 || rankOf(grade) < rankOf(b.grade) || (grade === b.grade && rounded > b.points)) {
      b.grade = grade;
      b.points = rounded;
      b.coverage = coverage;
      b.wall = wall;
    }
    exitEvent.zone = zone;
    exitEvent.grade = grade;
    exitEvent.points = rounded;
    exitEvent.coverage = coverage;
    exitEvent.wall = wall;
    return exitEvent;
  }

  return judge;
}
