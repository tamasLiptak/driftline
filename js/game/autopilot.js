// Scripted driver, one control decision per fixed step. Pure JS. It drives the title-screen
// background and the tests; it never races against the player.
import { STATION, innerOf, wayOf } from '../track/stations.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const DEG = Math.PI / 180;
const WET_FACTOR = 0.76;
const DAMP_FACTOR = 0.89;
const STEP = 1 / 120;
const YARD_SPEED = 13;           // m/s in a fuel station

/**
 * Speed limit along the road: corner speed from lateral grip, then braking distance backwards.
 * Wraps around a circuit; on a pass the end of the road is open.
 */
function speedPlan(track, lateral, braking) {
  const pts = track.points, n = pts.length, v = new Float64Array(n), road = track.road ?? 'dry';
  for (let i = 0; i < n; i++) {
    const a = lateral * (pts[i].surface === 'wet' || road === 'wet' ? WET_FACTOR : road === 'damp' ? DAMP_FACTOR : 1);
    v[i] = Math.min(90, Math.sqrt(a / Math.max(Math.abs(pts[i].curvature), 1e-4)));
  }
  if (track.closed) {
    for (let k = 2 * n - 1; k >= 0; k--) {
      const i = k % n, j = (i + 1) % n;
      v[i] = Math.min(v[i], Math.sqrt(v[j] * v[j] + 2 * braking));
    }
  } else {
    for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] * v[i + 1] + 2 * braking));
  }
  return v;
}

/**
 * @param {object} track contract Track
 * @param {{ route?: string|null, carId?: string, mode?: string, drift?: boolean, boost?: boolean, lateral?: number,
 *   braking?: number, angle?: number, wide?: number }} [opts] drift = throw the car sideways in every real corner,
 *   else stay in grip; lateral and braking (m/s²) shape the speed plan; route: id of a route beside the ring that it takes; angle is the drift angle in degrees;
 *   wide: corners up to this radius (m) are drifted
 * @returns {{ control(car, drift, race, out?): object, reset(): void, wantBoost: boolean, dist: number }}
 *   `control` returns the CarInput for the next stepCars. Feed `wantBoost` into drift.update as
 *   `boostHeld` after the step. `dist` is the road distance seen in the last call.
 */
export function createAutopilot(track, { route = null, drift: drifting = true, boost = true, lateral = 9, braking = 8, angle = 30, wide = 90 } = {}) {
  const plan = speedPlan(track, lateral, braking), plans = new Map((track.routes ?? []).map((o) => [o, speedPlan({ points: o.points, road: track.road, closed: false }, lateral, braking)]));
  /** The routes it takes, the last one first: a route may leave another one. */
  const goals = []; for (let o = (track.routes ?? []).find((q) => q.id === route); o; o = track.routeOf(o.def.from.at)) goals.push(o);
  /** The place so many m further on the way it takes: on to the route it is told to take, and from a route back to the ring. */
  const onward = (dist, m) => {
    const o = track.routeOf?.(dist), to = dist + m;
    for (const goal of goals) if (goal.parent.number === (o?.number ?? 0)) {
      const { at } = goal.def.from, past = to - at; if (past > 0 && past < 230 && dist < at + goal.open[0]) return goal.base + past;
    }
    return o && to > o.base + o.length ? o.def.to.at + to - o.base - o.length : to;
  };
  const n = track.points.length, closed = track.closed;
  const aim = {}, look = {};
  const proj = { dist: 0, lateral: 0, index: 0, offRoad: false };
  let prevSlip = 0, kick = 0;

  const pilot = {
    wantBoost: false,
    dist: 0,

    /**
     * One decision. Call once per fixed step, before stepCars.
     * @param {object} car CarState
     * @param {object} drift Drift (reads boostInput)
     * @param {object} [race] Race; after the finish the car brakes to a stop
     * @param {object} [out] CarInput to fill
     */
    control(car, drift, race, out = { throttle: 0, brake: 0, steer: 0, handbrake: 0, boost: 0, shift: 0, manual: false }) {
      const p = track.project(car.pos.x, car.pos.z, undefined, proj);
      pilot.dist = p.dist;
      const v = car.speed;
      // Aim at the centerline ahead of the car, judged by the direction of travel.
      track.pointAt(onward(p.dist, 5 + v * 0.45), aim);
      // In a fuel station: between the pumps and back to the road.
      let yard = track.stationNear?.(p.dist, p.lateral) ?? null;
      if (yard && !yard.rest && yard.u < 0 && innerOf(yard.u + 25) < STATION.wall + 1 && v > 2 * YARD_SPEED) yard = null; // only run wide on to the lane that opens beside the road
      if (yard) { const l = wayOf(yard.u + 5 + v * 0.45, yard) - yard.shift; aim.x += aim.nx * l; aim.z += aim.nz * l; }
      const course = v > 2 ? Math.atan2(car.vel.x, car.vel.z) : car.yaw;
      const courseError = -wrap(Math.atan2(aim.x - car.pos.x, aim.z - car.pos.z) - course); // + = must go right
      const on = track.routeOf?.(p.dist), at = Math.round(p.dist - (on?.base ?? 0) + v * 0.1);
      let limit = on ? plans.get(on)[Math.min(on.n - 1, Math.round(at / on.step))] : plan[closed ? at % n : Math.min(n - 1, at)];
      for (const goal of goals) if (goal.parent.number === (on?.number ?? 0) && p.dist > goal.def.from.at - 160 && p.dist < goal.def.from.at + goal.open[0]) limit = Math.min(limit, 32); // the bend right behind the fork
      if (yard) limit = Math.min(limit, YARD_SPEED + Math.max(0, yard.u - 50) * 0.3);
      const slip = car.slipAngle, slipRate = (slip - prevSlip) / STEP;
      prevSlip = slip;

      // The corner the car is about to be in.
      let k = 0;
      for (let d = 2; d <= 8 + v * 0.35; d += 4) {
        const c = track.pointAt(onward(p.dist, d), look).curvature;
        if (Math.abs(c) > Math.abs(k)) k = c;
      }
      const corner = drifting && Math.abs(k) > 1 / wide && v > 10;
      out.handbrake = 0;
      out.shift = 0;
      if (corner) {
        const side = k > 0 ? -1 : 1;
        // More angle when running wide, less when cutting in.
        const want = side * clamp(angle * DEG + courseError * side * 1.6, 10 * DEG, 50 * DEG);
        const err = want - slip;
        out.steer = clamp(side * 0.3 + err * 2.5 - slipRate * 0.35, -1, 1);
        if (slip * side < 8 * DEG && kick < 0.35) { out.handbrake = 1; kick += STEP; } else if (slip * side > 15 * DEG) kick = 0;
        out.throttle = clamp(0.5 + (limit - v) * 0.35, 0.15, 1);
        out.brake = v > limit + 3 ? clamp((v - limit - 3) * 0.2, 0, 0.6) : 0;
      } else {
        kick = 0;
        // Leaving a drift: let the angle fade out smoothly while following the road.
        out.steer = clamp(courseError * (2.2 + v * 0.05) - slipRate * 0.12 - slip * 0.8, -1, 1);
        out.throttle = v < limit ? clamp((limit - v) * 0.8, 0, 1) : 0;
        out.brake = v > limit + 0.3 ? clamp((v - limit) * 0.35, 0, 1) : 0;
        // Grip driving: never ask for more throttle than the cornering tires can spare.
        if (!drifting && Math.abs(slip) > 7 * DEG) out.throttle *= 0.4;
      }
      const straight = Math.abs(slip) < 25 * DEG && !corner && limit > v + 2;
      pilot.wantBoost = !!boost && straight;
      // The race is over, or the road ends: roll to a stop in a straight line.
      if (race?.finished || (!closed && p.dist >= track.length - 0.5)) {
        out.throttle = 0;
        out.brake = v > 0.5 ? 0.7 : 0;
        out.handbrake = 0;
        out.steer = clamp(-slip * 0.8 - slipRate * 0.1, -1, 1);
        pilot.wantBoost = false;
      }
      out.boost = drift.boostInput;
      return out;
    },

    /** Forget the state of the last run (after a reset of the car). */
    reset() {
      prevSlip = 0;
      kick = 0;
      pilot.wantBoost = false;
      pilot.dist = 0;
    },
  };
  return pilot;
}
