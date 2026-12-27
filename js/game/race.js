// Lap timing, checkpoint order and the end of a race for one car.
// Circuit: the start line is the finish line (the last gate), `track.laps` laps.
// Pass: the clock starts at `track.startDist`, the last gate at the end of the road is the finish.

import { ROUTE } from '../track/routes.js';

const GATE_MARGIN = 10;      // a gate reaches this far beyond the road edge, m
const TELEPORT = 10;         // a larger move in one step is a reset, not driving, m
const WRONG_WAY_SPEED = 3;   // m/s against the track
const WRONG_WAY_TIME = 0.6;  // s
const END_SLACK = 1e-6;      // a pass: the road end may project this far short of the finish gate (rounding), m

/**
 * @param {object} track see CONTRACT.md "Track"
 * @returns {object} Race, see CONTRACT.md "Game rules" and "Phase 3"
 */
export function createRace(track) {
  const gates = track.checkpoints;
  const count = gates.length;
  const finish = count - 1;
  const closed = track.closed !== false;
  const half = track.length / 2;
  const spot = { dist: 0, lateral: 0, index: 0, offRoad: false }; // reused by every step
  const startDist = closed ? 0 : track.startDist;
  let prev = null;       // lap distance in the last step, null = unknown
  let lastPassed = -1;   // index of the last gate passed in order
  let against = 0;       // s driven against the track
  let away = null;       // the last place on a route beside the ring (js/track/routes.js), or null: { dist }
  let opening = false;   // after launch() on a circuit: the next finish gate is the start line, not a lap

  const race = {
    laps: track.laps ?? (closed ? 3 : 1),
    running: false, finished: false, lap: 1, lapTime: 0, totalTime: 0, lastLap: null, bestLap: null,
    nextCheckpoint: closed ? finish : 0, missed: false, wrongWay: false, progress: 0, place: 0, // progress: m along the lap; place: the same as project() gives it, on a route its own number
    run: { dist: 0, time: 0 }, // free driving in traffic: m driven and s since the car first rolled, whatever road it is on and wherever it began

    /**
     * Once per fixed step, after stepCars.
     * @returns {{type:'checkpoint', index:number}|{type:'lap', time:number, best:boolean}
     *   |{type:'finish', time:number, bestLap:number|null}|null}
     */
    update(car, dt) {
      const p = track.project(car.pos.x, car.pos.z, undefined, spot);
      const route = track.routeOf?.(p.dist) ?? null;
      race.place = p.dist;
      race.progress = route ? track.lapDist(p.dist) : p.dist;
      const pace = Math.hypot(car.vel.x, car.vel.z);
      if (race.run.time > 0 || pace > 1) { race.run.time += dt; race.run.dist += pace * dt; }
      if (race.finished) {
        race.wrongWay = false;
        return null;
      }
      if (route) return onRoute(route, p, car, dt);
      if (away) comeBack(p);
      const road = track.points[p.index];
      // Whoever drives through a fuel station misses no gate.
      const inGate = Math.abs(p.lateral) <= road.width / 2 + GATE_MARGIN || !!track.stationNear?.(p.dist, p.lateral);
      if (race.running) {
        race.lapTime += dt;
        race.totalTime += dt;
      }
      // Reversing out of a wall is no wrong way.
      updateWrongWay(car.vel.x * road.tx + car.vel.z * road.tz, inGate && !(car.gear < 0), dt);

      let moved = prev === null ? 0 : p.dist - prev;
      if (closed) {
        if (moved > half) moved -= track.length;
        else if (moved < -half) moved += track.length;
      }
      const from = prev;
      prev = p.dist;
      // Only driving forward through a gate counts.
      if (moved <= 0 || moved > TELEPORT || !inGate) return null;

      if (!closed && !race.running) {
        // The start line of a pass is not a gate: crossing it forward starts the clock.
        const ahead = startDist - from;
        if (ahead > 0 && ahead <= moved) start((1 - ahead / moved) * dt);
      }
      for (let i = 0; i < count; i++) {
        let ahead = gates[i].dist - from;
        if (closed) {
          if (ahead <= 0) ahead += track.length;
          else if (ahead > track.length) ahead -= track.length;
        } else if (ahead <= 0) continue;
        if (ahead <= moved + (closed ? 0 : END_SLACK)) return passGate(i, Math.max(0, 1 - ahead / moved) * dt);
      }
      return null;
    },

    /** Start the clock now, wherever the car stands (online race: at GO). The run-up to the line belongs to lap 1. */
    launch() {
      start(0);
      opening = closed;
    },

    /** m driven since the start line in race order; negative before it. For a race started with launch(), and on its grid. */
    get raced() {
      if (!closed) return race.progress - startDist;
      if (race.finished) return race.laps * track.length;
      if (opening || !race.running) return race.progress > half ? race.progress - track.length : race.progress;
      // Just over the line the projection can still sit at the end of the last lap.
      return (race.lap - 1) * track.length + (race.nextCheckpoint === 0 && race.progress > half ? 0 : race.progress);
    },

    /** Where to put the car back: the last gate passed in order, else `home`. */
    respawn(home = track.spawn) {
      if (away) {
        const { base, length } = track.routeOf(away.dist), u = Math.max(12, Math.min(length - 12, away.dist - base - 8)), { x, y, z, tx, tz } = track.pointAt(base + u);
        return { pos: { x, y, z }, yaw: Math.atan2(tx, tz) };
      }
      if (lastPassed < 0) return { pos: { ...home.pos }, yaw: home.yaw };
      const { x, y, z, yaw } = gates[lastPassed];
      return { pos: { x, y, z }, yaw };
    },

    /** @param {boolean} [keepBest] keep the best lap (restart with the same car) */
    reset(keepBest = false) {
      race.running = false;
      race.finished = false;
      race.lap = 1;
      race.lapTime = 0;
      race.totalTime = 0;
      race.lastLap = null;
      if (!keepBest) race.bestLap = null;
      race.nextCheckpoint = closed ? finish : 0;
      race.missed = false;
      race.wrongWay = false;
      race.progress = 0;
      race.run.dist = race.run.time = 0;
      prev = away = null;
      race.place = 0;
      lastPassed = -1;
      against = 0;
      opening = false;
    },
  };

  /** @param {number} since time between crossing the line and the end of this step, s */
  function start(since) {
    race.running = true;
    race.lapTime = since;
    race.totalTime = since;
  }

  /** @param {number} since time between crossing the gate and the end of this step, s */
  function passGate(index, since) {
    if (index !== race.nextCheckpoint) {
      // A gate beyond the expected one means it was skipped. A gate behind it was only passed again.
      const ahead = closed ? (index - race.nextCheckpoint + count) % count : index - race.nextCheckpoint;
      if (race.running && ahead > 0 && ahead < (closed ? count / 2 : count)) race.missed = true;
      return null;
    }
    // A pass: the gates only count once the clock runs.
    if (!closed && !race.running) return null;
    lastPassed = index;
    race.missed = false;
    race.nextCheckpoint = closed ? (index + 1) % count : Math.min(index + 1, finish);
    if (index !== finish) return { type: 'checkpoint', index };
    if (!race.running) {
      start(since);
      return null;
    }
    if (opening) { opening = false; return null; }
    const time = race.lapTime - since;
    const best = race.bestLap === null || time < race.bestLap;
    race.lastLap = time;
    if (best) race.bestLap = time;
    if (race.lap >= race.laps) {
      race.totalTime -= since;
      race.lapTime = time;
      race.running = false;
      race.finished = true;
      return { type: 'finish', time: race.totalTime, bestLap: race.bestLap };
    }
    race.lap++;
    race.lapTime = since;
    return { type: 'lap', time, best };
  }

  /** On a route: the clock runs, no gate is due. */
  function onRoute(route, p, car, dt) {
    if (race.running) { race.lapTime += dt; race.totalTime += dt; }
    const road = track.pointAt(p.dist), along = car.vel.x * road.tx + car.vel.z * road.tz, inside = Math.abs(p.lateral) <= route.half + GATE_MARGIN;
    updateWrongWay(along, inside && !(car.gear < 0), dt);
    if (!away || Math.floor(away.dist / ROUTE) !== Math.floor(p.dist / ROUTE)) away = { dist: p.dist };
    if (inside) away.dist = p.dist;
    prev = null; race.missed = false;
    return null;
  }

  /** Back on the ring: whoever took the whole route missed none of the gates it passes by. */
  function comeBack(p) {
    const { def, base, length } = track.routeOf(away.dist), end = away.dist - base > length / 2;
    if (end) {
      const next = gates[race.nextCheckpoint]?.dist ?? 0;
      if (next > def.from.at && next <= p.dist) { race.nextCheckpoint = gates.findIndex((g) => g.dist > p.dist); lastPassed = race.nextCheckpoint - 1; }
    }
    away = null;
  }

  function updateWrongWay(speedAlong, onTrack, dt) {
    against = onTrack && speedAlong < -WRONG_WAY_SPEED ? against + dt : 0;
    race.wrongWay = against >= WRONG_WAY_TIME;
  }

  return race;
}
