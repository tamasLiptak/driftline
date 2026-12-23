// Developer tool: drives whole races with the autopilot and prints every drift-zone pass.
// Usage: node dev/zones.mjs [trackId] [carId] [--mode=arcade|sim|all] [--drift=on|off|all] [--angle=30] [--quiet]
// Per pass: normalized (points / par), coverage, wall and the grade. At the end the grade count per run.
// Used to tune GRADE_LIMITS in js/game/zones.js: the drifting autopilot should get mostly A, a grip
// driver mostly "–" or C.
import { CAR_IDS } from '../js/car/build.js';
import { ALL_TRACKS } from '../js/track/trackDefs.js';
import { buildTrack } from '../js/track/buildTrack.js';
import { DT, createCar, stepCars } from '../js/physics/car.js';
import { buildSpec } from '../js/physics/specs.js';
import { createDrift } from '../js/game/drift.js';
import { createRace } from '../js/game/race.js';
import { createAutopilot } from '../js/game/autopilot.js';
import { trackZones, createZoneJudge, zonePar, GRADES } from '../js/game/zones.js';

const args = process.argv.slice(2);
const opt = (name, def) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? def;
const [onlyTrack, onlyCar] = args.filter((a) => !a.startsWith('--'));
const modes = opt('mode', 'all') === 'all' ? ['arcade', 'sim'] : [opt('mode')];
const drifts = { on: [true], off: [false], all: [true, false] }[opt('drift', 'all')];
const angle = Number(opt('angle', 30));
const quiet = args.includes('--quiet');

/** One race with the zone judge. @returns passes and the judge's overall grade */
function race(track, { carId, mode, drift: drifting }) {
  const closed = track.closed;
  const car = createCar(buildSpec(carId), mode, track.spawn);
  const drift = createDrift(), r = createRace(track);
  // Grip: the balance run's grip settings; drift: a middle variant of its drift grid.
  const pilot = createAutopilot(track, drifting
    ? { drift: true, boost: true, angle, lateral: closed ? 11 : 10, braking: 6 }
    : { drift: false, boost: false, lateral: closed ? 11 : 10, braking: closed ? 6 : 7 });
  const zones = trackZones(track), judge = createZoneJudge(track, zones);
  const input = { throttle: 0, brake: 0, steer: 0, handbrake: 0, boost: 0, shift: 0, manual: false };
  const passes = [];
  let walls = 0, spins = 0;
  for (let t = 0; t < 400 && !r.finished; t += DT) {
    pilot.control(car, drift, r, input);
    const events = stepCars([car], [input], track, DT);
    for (const e of events) if (e.type === 'wall' && e.impact > 1.5) walls++;
    const d = drift.update(car, events, pilot.wantBoost, DT);
    if (d?.type === 'end' && d.reason === 'spin') spins++;
    r.update(car, DT);
    const z = judge.update(car, drift, events, r.progress, DT);
    if (z?.type === 'zone-exit') {
      passes.push({ name: z.zone.name, normalized: z.points / zonePar(z.zone), coverage: z.coverage, wall: z.wall, grade: z.grade, points: z.points });
    }
  }
  return { passes, overall: judge.overall(), finished: r.finished, walls, spins };
}

const total = {};
for (const def of ALL_TRACKS) {
  if (onlyTrack && def.id !== onlyTrack) continue;
  const track = buildTrack(def);
  // A circuit gets 2 laps: enough passes per zone, half the time of 3.
  const t = track.closed ? { ...track, laps: 2 } : track;
  for (const drifting of drifts) for (const mode of modes) for (const carId of CAR_IDS) {
    if (onlyCar && carId !== onlyCar) continue;
    const res = race(t, { carId, mode, drift: drifting });
    const count = Object.fromEntries([...GRADES, '–'].map((g) => [g, 0]));
    for (const p of res.passes) count[p.grade ?? '–']++;
    const tag = `${def.id.padEnd(16)} ${mode.padEnd(6)} ${carId.padEnd(10)} ${drifting ? 'drift' : 'grip '}`;
    if (!quiet) {
      for (const p of res.passes) {
        console.log(`  ${tag}  ${p.name.padEnd(16)} norm ${p.normalized.toFixed(2)}  cov ${p.coverage.toFixed(2)}  ${p.wall ? 'WALL' : '    '}  ${(p.grade ?? '–').padEnd(2)} ${p.points}`);
      }
    }
    console.log(`${tag}  ${GRADES.concat('–').map((g) => `${g} ${count[g]}`).join('  ')}  overall ${res.overall ?? '–'}  ${res.finished ? '' : 'NOT FINISHED '}walls ${res.walls} spins ${res.spins}`);
    const key = drifting ? 'drift' : 'grip';
    total[key] ??= Object.fromEntries([...GRADES, '–'].map((g) => [g, 0]));
    for (const g of Object.keys(count)) total[key][g] += count[g];
  }
}
console.log('\ntotal');
for (const [key, c] of Object.entries(total)) console.log(key.padEnd(6), Object.entries(c).map(([g, n]) => `${g} ${n}`).join('  '));
