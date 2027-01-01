// Pictures behind the menu (js/menu/plate.js): how light is stored, what part a window shows, and that every choice has one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { packLight, unpackLight, plateCrop, plateKey, plateNeighbours } from '../js/menu/plate.js';
import { TIMES, WEATHERS } from '../js/world/conditions.js';
import { TRACK_DEFS } from '../js/track/trackDefs.js';

test('stored light comes back, in the dark and in a lamp', () => {
  for (const c of [0, 0.002, 0.05, 0.4, 1, 6]) assert.ok(Math.abs(unpackLight(Math.round(packLight(c) * 255) / 255) - c) <= 0.0006 + c * 0.05, String(c));
});

test('a window shows an undistorted part of the picture, inside it', () => {
  for (const aspect of [0.5, 1, 16 / 9, 21 / 9]) for (const zoom of [1, 1.05]) {
    const { x, y, w, h } = plateCrop(aspect, zoom);
    assert.ok(Math.abs((w * 16 / 9) / h - aspect) < 1e-9);
    assert.ok(x >= 0 && y >= 0 && x + w <= 1 + 1e-9 && y + h <= 1 + 1e-9);
  }
});

test('the neighbours of a choice are one step away', () => {
  const keys = plateNeighbours('a', { time: 'morning', weather: 'storm' }, ['a', 'b'], () => ({ time: 'dusk', weather: 'clear' }));
  assert.deepEqual(keys, ['a_noon_storm', 'a_morning_clear', 'a_night_storm', 'a_morning_rain', 'b_dusk_clear']);
});

test('every track, time and weather has its picture', () => {
  const base = new URL('../textures/menu/', import.meta.url), notes = JSON.parse(readFileSync(new URL('plates.json', base), 'utf8'));
  for (const { id } of TRACK_DEFS) for (const time of TIMES) for (const weather of WEATHERS) {
    const key = plateKey(id, { time, weather });
    assert.ok(notes[key]?.camera.length === 16 && notes[key].grade.bloom, key);
    assert.ok(existsSync(new URL(`${key}.webp`, base)), key);
  }
});
