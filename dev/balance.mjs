// Developer tool: compares grip laps with drift laps on every track.
// Usage: node dev/balance.mjs [trackId] [carId]
// Circuits: the best last lap of 3 (Proving Ground) or of 2 laps; the pass: the run time.
import { TRACK_DEFS } from '../js/track/trackDefs.js';
import { buildTrack } from '../js/track/buildTrack.js';
import { bestLap } from '../tests/helpers/lapDriver.mjs';

const [onlyTrack, onlyCar] = process.argv.slice(2);
const grid = (angles, laterals) => angles.flatMap((angle) => laterals.flatMap((lateral) => [6, 9].map((braking) => ({ angle, lateral, braking }))));
for (const def of TRACK_DEFS) {
  if (onlyTrack && def.id !== onlyTrack) continue;
  const track = buildTrack(def);
  const laps = def.id === 'proving-ground' ? 3 : track.closed ? 2 : 1;
  const laterals = track.closed ? [10, 11, 12, 13, 14] : [8, 9, 10, 11, 12];
  for (const mode of ['arcade']) for (const carId of ['kaido86', 'brawlerV8']) {
    if (onlyCar && carId !== onlyCar) continue;
    const base = { carId, mode, laps, maxTime: 320 };
    const show = (name, r) => console.log(def.id.padEnd(16), mode, carId.padEnd(10), name.padEnd(12), r
      ? `${r.lap.toFixed(2)} s  clean ${r.clean}/${r.drifts}  banked ${r.banked.toFixed(0)}  boost ${r.boostTime.toFixed(1)} s  maxSlip ${r.maxSlip.toFixed(0)}  off ${r.offRoad.toFixed(1)} s  ${JSON.stringify(r.variant)}` : 'no clean run');
    show('grip', bestLap(track, { ...base, drift: false, boost: false }, grid([0], laterals)));
    show('drift', bestLap(track, { ...base, drift: true, boost: false }, grid([20, 25, 30, 35], laterals)));
    show('drift+boost', bestLap(track, { ...base, drift: true, boost: true }, grid([20, 25, 30, 35], laterals)));
  }
}
