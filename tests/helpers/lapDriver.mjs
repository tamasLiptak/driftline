// Scripted lap driver on top of the game's autopilot. Test tool only.
import { DT, createCar, stepCars } from '../../js/physics/car.js';
import { buildSpec } from '../../js/physics/specs.js';
import { createDrift } from '../../js/game/drift.js';
import { createRace } from '../../js/game/race.js';
import { createAutopilot } from '../../js/game/autopilot.js';

const DEG = Math.PI / 180;

/**
 * Drive laps on a track (a pass: one run from the start line to the finish).
 * @param {object} o { carId, build, mode, laps, drift: boolean, boost: boolean, lateral, braking, angle, maxTime, trace }
 *   build = garage parts (js/car/build.js), default stock
 *   drift = throw the car sideways in every real corner, else stay in grip
 * @returns {object} laps (lap or run times; the finish counts as the last lap), finished, total, and counters
 */
export function driveLaps(track, o) {
  const { carId = 'kaido86', mode = 'arcade', laps = 2, maxTime = 400, trace } = o;
  const car = createCar(buildSpec(carId, o.build), mode, track.spawn);
  const drift = createDrift(), race = createRace(track);
  const pilot = createAutopilot(track, o);
  const out = { laps: [], finished: false, total: 0, drifts: 0, clean: 0, walls: 0, spins: 0, charged: 0, boostTime: 0, maxSlip: 0, offRoad: 0, time: 0 };
  const input = { throttle: 0, brake: 0, steer: 0, handbrake: 0, boost: 0, shift: 0, manual: false };
  for (let t = 0; t < maxTime && out.laps.length < laps; t += DT) {
    pilot.control(car, drift, race, input);
    const events = stepCars([car], [input], track, DT);
    for (const e of events) if (e.type === 'wall' && e.impact > 1.5) out.walls++;
    const d = drift.update(car, events, pilot.wantBoost, DT);
    if (d?.type === 'start') out.drifts++;
    if (d?.type === 'end') {
      if (d.reason === 'clean') { out.clean++; } else if (d.reason === 'spin') out.spins++;
    }
    const r = race.update(car, DT);
    if (r?.type === 'lap') out.laps.push(r.time);
    if (r?.type === 'finish') {
      out.laps.push(race.lastLap);
      out.finished = true;
      out.total = r.time;
    }
    out.boostTime += drift.boostInput * DT;
    out.maxSlip = Math.max(out.maxSlip, Math.abs(car.slipAngle) / DEG);
    const p = track.project(car.pos.x, car.pos.z);
    if (p.offRoad) out.offRoad += DT;
    out.time = t;
    trace?.(t, car, p, drift);
  }
  out.charged = drift.boost + out.boostTime / 3 * 100; // % boost earned: what is left plus what was burnt (a bar lasts 3 s)
  return out;
}

/** Best result over a list of option sets: the fastest last lap without wall hits or spins. */
export function bestLap(track, base, variants) {
  let best = null;
  for (const v of variants) {
    const r = driveLaps(track, { ...base, ...v });
    if (r.laps.length < (base.laps ?? 2) || r.walls || r.spins) continue;
    const lap = r.laps[r.laps.length - 1];
    if (!best || lap < best.lap) best = { lap, ...r, variant: v };
  }
  return best;
}
