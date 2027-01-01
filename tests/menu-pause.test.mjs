// Pause and result: what they say about the run.
import test from 'node:test';
import assert from 'node:assert/strict';
import { roomLine } from '../js/ui/menu/pause.js';
import { resultLines } from '../js/ui/menu/result.js';
import { FINISH_TIME, finishPace } from '../js/ui/finish.js';

const run = { trackName: 'Hagane Harbor', carName: 'Kaido 86', total: 215.38, bestLap: 70.78, laps: 3, recordClass: 'Tuned', newRecord: false, record: null };
const carName = (id) => ({ valkor: 'Valkor' })[id] ?? '';

test('the pause names the room only when there is one', () => {
  assert.equal(roomLine(null), '');
  assert.equal(roomLine({ code: 'HNZMN', players: [{}, {}], max: 8 }), 'Room HNZMN, 2 of 8 drivers');
});
test('a first run is a record of its own, without a gap', () => {
  assert.deepEqual(resultLines({ ...run, newRecord: true }, { carName }),
    { title: 'New record', gap: '', line: 'Your first tuned record here', run: 'Kaido 86, 3 laps, best lap 1:10.78' });
});
test('a new record says by how much, and what it was', () => {
  const r = resultLines({ ...run, newRecord: true, record: { time: 216.5, carId: 'valkor' } }, { carName });
  assert.deepEqual([r.title, r.gap, r.line], ['New record', '−1.12 s', 'Old tuned record: 3:36.50, Valkor']);
});
test('behind a record: how far, which time and which car', () => {
  const r = resultLines({ ...run, record: { time: 212.04, carId: 'valkor' } }, { carName });
  assert.deepEqual([r.title, r.gap, r.line], ['Finish', '+3.34 s', 'Your tuned record: 3:32.04, Valkor']);
});
test('a pass has no laps to speak of', () => {
  assert.equal(resultLines({ ...run, laps: 1 }, { pass: true, carName }).run, 'Kaido 86');
});
test('over the line the world is slow, then it runs again', () => {
  assert.ok(finishPace(0) < 0.4 && finishPace(0) > 0);
  assert.equal(finishPace(FINISH_TIME), 1);
  for (let t = 0; t < FINISH_TIME; t += 0.05) assert.ok(finishPace(t + 0.05) >= finishPace(t));
});
