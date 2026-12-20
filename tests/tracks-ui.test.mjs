// Track screen time and weather pickers, and the record label per road state.
import test from 'node:test';
import assert from 'node:assert/strict';
import { conditionsLabel, stepChoice } from '../js/ui/menu.js';
import { recordLabel } from '../js/ui/hud.js';
import { TIMES, WEATHERS } from '../js/world/conditions.js';

test('the track card reads time · weather in words', () => {
  assert.equal(conditionsLabel({ time: 'dusk', weather: 'storm' }), 'Dusk · Storm');
  assert.equal(conditionsLabel({ time: 'noon', weather: 'rain' }), 'Noon · Heavy rain');
  assert.equal(conditionsLabel({ time: 'bogus', weather: 'clear' }), 'Clear');
});

test('time and weather pickers step through all five values and wrap', () => {
  assert.equal(TIMES.length, 5);
  assert.equal(WEATHERS.length, 5);
  assert.equal(stepChoice(TIMES, 'night', 1), 'morning');
  assert.equal(stepChoice(TIMES, 'morning', -1), 'night');
  assert.equal(stepChoice(WEATHERS, 'clear', 1), 'cloudy');
  assert.equal(stepChoice(WEATHERS, 'unknown', 1), 'clear', 'an unknown value starts over at the first');
});

test('the record label names the road unless it is dry', () => {
  assert.equal(recordLabel(false, 'dry'), 'Best');
  assert.equal(recordLabel(true, 'dry'), 'Record');
  assert.equal(recordLabel(false, 'wet'), 'Best · Wet');
  assert.equal(recordLabel(true, 'damp'), 'Record · Damp');
});
