// Time of day and weather: the lists, the defaults per track, the road state of each weather, repair of saved data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TIMES, WEATHERS, ROADS, TIME_NAMES, WEATHER_NAMES, roadOf, hasPuddles, moodOfTime, defaultConditions, cleanConditions } from '../js/world/conditions.js';

test('conditions: five times, five weathers, three road states, every one named', () => {
  assert.deepEqual(TIMES, ['morning', 'noon', 'afternoon', 'dusk', 'night']);
  assert.deepEqual(WEATHERS, ['clear', 'cloudy', 'drizzle', 'rain', 'storm']);
  assert.deepEqual(ROADS, ['dry', 'damp', 'wet']);
  for (const t of TIMES) assert.equal(typeof TIME_NAMES[t], 'string');
  for (const w of WEATHERS) assert.equal(typeof WEATHER_NAMES[w], 'string');
  assert.equal(WEATHER_NAMES.rain, 'Heavy rain');
});

test('conditions: defaults follow the track mood, weather clear', () => {
  assert.deepEqual(defaultConditions({ mood: 'afternoon' }), { time: 'afternoon', weather: 'clear' });
  assert.deepEqual(defaultConditions({ mood: 'day' }), { time: 'noon', weather: 'clear' });
  assert.deepEqual(defaultConditions({ mood: 'dusk' }), { time: 'dusk', weather: 'clear' });
  assert.deepEqual(defaultConditions({}), { time: 'noon', weather: 'clear' });
  assert.equal(moodOfTime('noon'), 'day');
  for (const t of TIMES.filter((x) => x !== 'noon')) assert.equal(moodOfTime(t), t);
});

test('conditions: road state and puddles come from the weather only', () => {
  assert.deepEqual(WEATHERS.map(roadOf), ['dry', 'dry', 'damp', 'wet', 'wet']);
  assert.deepEqual(WEATHERS.map(hasPuddles), [false, false, false, true, true]);
  assert.equal(roadOf('snow'), 'dry');
  assert.equal(hasPuddles(undefined), false);
});

test('conditions: cleaning repairs field by field and never throws', () => {
  const def = { mood: 'dusk' };
  assert.deepEqual(cleanConditions({ time: 'midnight', weather: 'storm' }, def), { time: 'dusk', weather: 'storm' });
  assert.deepEqual(cleanConditions({ time: 'night', weather: 7 }, def), { time: 'night', weather: 'clear' });
  for (const raw of [null, undefined, 'x', 3, []]) assert.deepEqual(cleanConditions(raw, def), { time: 'dusk', weather: 'clear' });
  assert.deepEqual(cleanConditions({ time: 'night' }, undefined), { time: 'night', weather: 'clear' });
});
