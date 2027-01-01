// Rows of the menu list (js/ui/menu/list.js): choices wrap, numbers stop at both ends.
import test from 'node:test';
import assert from 'node:assert/strict';
import { wrapStep, choiceRow, rangeRow } from '../js/ui/menu/list.js';

test('a step wraps at both ends', () => {
  assert.equal(wrapStep(0, -1, 4), 3);
  assert.equal(wrapStep(3, 1, 4), 0);
});

test('a choice row names its value, says its sentence and wraps', () => {
  let v = 'auto';
  const row = choiceRow({ label: 'Gearbox', values: [['auto', 'Automatic', 'Shifts for you.'], ['manual', 'Manual']], get: () => v, set: (x) => { v = x; }, say: 'Fallback' });
  assert.equal(row.text(), 'Automatic');
  assert.equal(row.say(), 'Shifts for you.');
  row.step(1);
  assert.equal(v, 'manual');
  assert.equal(row.say(), 'Fallback');
  row.enter();
  assert.equal(v, 'auto');
  v = 'unknown';
  assert.equal(row.text(), 'Automatic', 'an unknown value shows the first');
});

test('a range row stops at its ends and reports whether anything changed', () => {
  let v = 95;
  const row = rangeRow({ label: 'Volume', min: 0, max: 100, by: 5, get: () => v, set: (x) => { v = x; } });
  assert.equal(row.step(1), true);
  assert.equal(v, 100);
  assert.equal(row.step(1), false);
  assert.equal(row.part(), 1);
  row.drag(0.52);
  assert.equal(v, 50, 'dragging snaps to the step');
  row.drag(-3);
  assert.equal(v, 0);
});
