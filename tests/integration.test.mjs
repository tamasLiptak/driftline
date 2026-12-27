// Physics, track and game rules together: the autopilot drives every track.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_TRACKS } from '../js/track/trackDefs.js';
import { buildTrack } from '../js/track/buildTrack.js';
import { bestLap, driveLaps } from './helpers/lapDriver.mjs';
import { STYLES } from './helpers/styles.mjs';

const tracks = Object.fromEntries(ALL_TRACKS.map((d) => [d.id, buildTrack(d)]));

test('driveLaps on Proving Ground gives the same lap times as before the refactor', () => {
  // Recorded with the phase-1 lap driver (dev/balance.mjs, 2026-12-15) before the autopilot existed.
  // The two boost runs were recorded again on 2026-12-25, when a running drift began to fill the boost bar directly.
  const BEFORE = [
    ['kaido86', { drift: false, boost: false, angle: 0, lateral: 11, braking: 6 }, [63.0538, 60.6398, 60.2839]],
    ['kaido86', { drift: true, boost: true, angle: 30, lateral: 13, braking: 6 }, [61.2680, 59.3254, 59.5110]],
    ['brawlerV8', { drift: false, boost: false, angle: 0, lateral: 10, braking: 6 }, [63.2959, 61.8770, 61.7149]],
    ['brawlerV8', { drift: true, boost: true, angle: 35, lateral: 12, braking: 6 }, [58.7834, 56.7099, 56.5063]],
  ];
  for (const [carId, v, laps] of BEFORE) {
    const r = driveLaps(tracks['proving-ground'], { carId, mode: 'arcade', laps: 3, maxTime: 320, ...v });
    assert.equal(r.laps.length, 3);
    r.laps.forEach((t, i) => assert.ok(Math.abs(t - laps[i]) < 0.01, `${carId} lap ${i + 1}: ${t} vs ${laps[i]}`));
  }
});

for (const def of ALL_TRACKS) {
  const track = tracks[def.id];
  const style = STYLES[def.id];
  // The pass is one run; on a circuit the second lap is the flying one.
  const laps = track.closed ? 2 : 1;

  // An expressway has no clock: there it counts that every car gets round, and can drift the wide bends on the way.
  if (def.lanes) {
    const ring = buildTrack({ ...def, spawn: undefined }); // round the ring, from its start line
    for (const carId of ['kaido86', 'brawlerV8', 'raijinGt', 'valkor']) test(`${def.id} ${carId}: a clean lap in grip, long drifts through the wide bends`, () => {
      const grip = driveLaps(ring, { carId, laps: 1, maxTime: 330, drift: false, boost: false, lateral: 9, braking: 6 });
      assert.ok(grip.finished && !grip.walls && !grip.spins, `walls ${grip.walls}, spins ${grip.spins}`);
      const drift = driveLaps(ring, { carId, laps: 1, maxTime: 330, drift: true, boost: true, lateral: 12, braking: 6, angle: 30, wide: 260 });
      assert.ok(drift.finished && !drift.spins && drift.clean >= 30, `clean drifts ${drift.clean}, spins ${drift.spins}`);
      assert.ok(drift.charged > 500, `charged ${drift.charged}`);
    });
    continue;
  }

  for (const carId of ['kaido86', 'brawlerV8', 'raijinGt', 'valkor']) {
    test(`${def.id} ${carId}: the autopilot finishes the race, the last lap counts`, () => {
      const r = driveLaps(track, { carId, laps: track.laps, maxTime: 400, ...style.drift[0] });
      assert.equal(r.finished, true, `laps ${r.laps}`);
      assert.equal(r.laps.length, track.laps);
      assert.ok(Math.abs(r.total - r.laps.reduce((a, b) => a + b, 0)) < 1e-6, `total ${r.total} vs ${r.laps}`);
      assert.ok(r.clean >= 3, `clean drifts ${r.clean}`);
      assert.ok(r.charged >= 40, `charged ${r.charged}`);
      assert.ok(r.boostTime > 0.5, `boost used ${r.boostTime} s`);
    });

    test(`${def.id} ${carId}: drifting with boost beats grip driving in Arcade`, (t) => {
      const base = { carId, mode: 'arcade', laps, maxTime: 300 };
      const grip = bestLap(track, base, style.grip), drift = bestLap(track, base, style.drift);
      assert.ok(grip && drift, `both styles finish a clean run (grip ${!!grip}, drift ${!!drift})`);
      t.diagnostic(`grip ${grip.lap.toFixed(2)} s, drift and boost ${drift.lap.toFixed(2)} s`);
      assert.ok(drift.lap < grip.lap - 0.5, `grip ${grip.lap}, drift ${drift.lap}`);
    });
  }
}

// Garage parts: drift beats grip within each build. One tuned case here, on the track with the smallest stock
// margin (Proving Ground); dev/balance.mjs --build=all runs the four builds on every track.
const FULL_GRIP = { turbo: true, intake: 'cold-air', suspension: 'coilover', tires: 'grip' };
for (const carId of ['kaido86', 'brawlerV8', 'raijinGt', 'valkor']) {
  test(`proving-ground ${carId} full-grip build: drifting with boost beats grip driving in Arcade`, (t) => {
    const track = tracks['proving-ground'], style = STYLES['proving-ground'];
    const base = { carId, build: FULL_GRIP, mode: 'arcade', laps: 2, maxTime: 300 };
    const grip = bestLap(track, base, style.grip), drift = bestLap(track, base, style.drift);
    assert.ok(grip && drift, `both styles finish a clean run (grip ${!!grip}, drift ${!!drift})`);
    t.diagnostic(`grip ${grip.lap.toFixed(2)} s, drift and boost ${drift.lap.toFixed(2)} s`);
    assert.ok(drift.lap < grip.lap - 0.5, `grip ${grip.lap}, drift ${drift.lap}`);
  });
}
