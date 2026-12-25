// Developer tool: compares grip laps with drift laps on every track.
// Usage: node dev/balance.mjs [trackId] [carId] [--build=<stock|full-grip|full-drift|drift-tires|all>] [--road=<dry|damp|wet|all>]
// Circuits: the best last lap of 3 (Proving Ground) or of 2 laps; the pass: the run time.
// Builds are garage parts (js/car/build.js). The rule holds within each build and road state: drift+boost < grip - 0.5 s.
// Road: the weather's road state (js/world/conditions.js); wet runs with the track's puddles.
import { ALL_TRACKS } from '../js/track/trackDefs.js';
import { buildTrack } from '../js/track/buildTrack.js';
import { CAR_IDS } from '../js/car/build.js';
import { bestLap } from '../tests/helpers/lapDriver.mjs';

export const BUILDS = {
  stock: {},
  'full-grip': { turbo: true, intake: 'cold-air', suspension: 'coilover', tires: 'grip' },
  'full-drift': { turbo: true, intake: 'cold-air', suspension: 'coilover', tires: 'drift' },
  'drift-tires': { tires: 'drift' },
};

const args = process.argv.slice(2);
const buildArg = args.find((a) => a.startsWith('--build='))?.slice('--build='.length) ?? 'stock';
const roadArg = args.find((a) => a.startsWith('--road='))?.slice('--road='.length) ?? 'dry';
const roads = roadArg === 'all' ? ['dry', 'damp', 'wet'] : [roadArg];
for (const r of roads) if (!['dry', 'damp', 'wet'].includes(r)) throw new Error(`unknown road ${r}, use dry, damp, wet or all`);
const [onlyTrack, onlyCar] = args.filter((a) => !a.startsWith('--'));
const buildNames = buildArg === 'all' ? Object.keys(BUILDS) : [buildArg];
for (const name of buildNames) if (!BUILDS[name]) throw new Error(`unknown build ${name}, use one of ${Object.keys(BUILDS).join(', ')} or all`);

const grid = (angles, laterals, brakings = [6, 9]) => angles.flatMap((angle) => laterals.flatMap((lateral) => brakings.map((braking) => ({ angle, lateral, braking }))));
const summary = [];
for (const def of ALL_TRACKS) {
  if (onlyTrack && def.id !== onlyTrack) continue;
  const track = buildTrack(def);
  const laps = def.id === 'proving-ground' ? 3 : track.closed ? 2 : 1;
  // The pass is narrow (1 m runoff): its drift grid is tighter and brakes earlier, its grip grid wider.
  const laterals = track.closed ? [10, 11, 12, 13, 14] : [9, 10, 11];
  const gripLat = track.closed ? laterals : [8, 9, 10, 11, 12, 13], brakings = track.closed ? [6, 9] : [5, 6, 7];
  const angles = track.closed ? [20, 25, 30, 35] : [20, 25, 30, 35, 40];
  for (const road of roads) for (const buildName of buildNames) for (const mode of ['arcade']) for (const carId of CAR_IDS) {
    if (onlyCar && carId !== onlyCar) continue;
    track.setRoad(road, road === 'wet');
    const base = { carId, build: BUILDS[buildName], mode, laps, maxTime: 320 };
    const show = (name, r) => console.log(def.id.padEnd(16), mode, road.padEnd(4), carId.padEnd(10), buildName.padEnd(11), name.padEnd(12), r
      ? `${r.lap.toFixed(2)} s  clean ${r.clean}/${r.drifts}  charged ${r.charged.toFixed(0)}  boost ${r.boostTime.toFixed(1)} s  maxSlip ${r.maxSlip.toFixed(0)}  off ${r.offRoad.toFixed(1)} s  ${JSON.stringify(r.variant)}` : 'no clean run');
    const grip = bestLap(track, { ...base, drift: false, boost: false }, grid([0], gripLat, track.closed ? brakings : [5, 6, 7, 8, 9, 10]));
    show('grip', grip);
    show('drift', bestLap(track, { ...base, drift: true, boost: false }, grid(angles, laterals, brakings)));
    const boost = bestLap(track, { ...base, drift: true, boost: true }, grid(angles, laterals, brakings));
    show('drift+boost', boost);
    summary.push({ track: def.id, road, carId, buildName, grip: grip?.lap, boost: boost?.lap });
  }
}

console.log('\ntrack            road car        build       grip     drift+boost  margin  rule (> 0.5 s)');
for (const s of summary) {
  const margin = s.grip !== undefined && s.boost !== undefined ? s.grip - s.boost : NaN;
  const f = (v) => (v === undefined ? '  -    ' : `${v.toFixed(2)} s`).padEnd(8);
  console.log(s.track.padEnd(16), s.road.padEnd(4), s.carId.padEnd(10), s.buildName.padEnd(11), f(s.grip), ' ', f(s.boost), '  ',
    (Number.isNaN(margin) ? '  -  ' : margin.toFixed(2)).padStart(6), ' ', margin > 0.5 ? 'pass' : 'FAIL');
}
