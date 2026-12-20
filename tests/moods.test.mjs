// Light for every time of day and weather: complete, finite, today's look unchanged by default.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const VENDOR = new URL('../vendor/', import.meta.url);
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'three') return { url: new URL('three.module.js', VENDOR).href, shortCircuit: true };
    return next(specifier, context);
  },
});
const { MOODS, conditionsMood } = await import('../js/world/moods.js');
const { TIMES, WEATHERS, moodOfTime } = await import('../js/world/conditions.js');

/** Every number inside a mood, with its path. */
function numbers(o, path = '', out = []) {
  if (typeof o === 'number') out.push([path, o]);
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) numbers(v, `${path}.${k}`, out);
  return out;
}

test('moods: every time and weather is complete and finite', () => {
  for (const time of TIMES) for (const weather of WEATHERS) {
    const m = conditionsMood(time, weather), id = `${time}/${weather}`;
    for (const [p, v] of numbers(m)) assert.ok(Number.isFinite(v), `${id}${p} = ${v}`);
    for (const k of Object.keys(MOODS.day)) assert.ok(k in m, `${id} lacks ${k}`);
    assert.ok(m.fog.near < m.fog.far, id);
    for (const k of ['wet', 'rain', 'wind']) assert.ok(m[k] >= 0 && m[k] <= 1, `${id} ${k}`);
    assert.equal(typeof m.lightning, 'boolean');
    assert.ok(Object.isFrozen(m));
  }
});

test('moods: clear weather is the time mood itself, so the default look does not change', () => {
  for (const time of ['noon', 'afternoon', 'dusk']) {
    const m = conditionsMood(time, 'clear'), base = MOODS[moodOfTime(time)];
    for (const [k, v] of Object.entries(base)) assert.deepEqual(m[k], v, `${time}.${k}`);
    assert.equal(m.wet, 0);
    assert.equal(m.rain, 0);
  }
});

test('moods: lights on at dusk, at night and in heavy rain; stars only at night', () => {
  for (const w of WEATHERS) {
    assert.equal(conditionsMood('dusk', w).headlights, true);
    assert.equal(conditionsMood('night', w).headlights, true);
  }
  assert.equal(conditionsMood('noon', 'clear').headlights, false);
  assert.equal(conditionsMood('noon', 'rain').headlights, true);
  assert.equal(conditionsMood('night', 'clear').sky.stars, 1);
  assert.equal(conditionsMood('noon', 'clear').sky.stars ?? 0, 0);
  assert.ok(conditionsMood('night', 'storm').sky.stars < 0.2, 'clouds hide the stars');
});

test('moods: weather darkens, wets and closes in', () => {
  for (const time of TIMES) {
    const c = conditionsMood(time, 'clear'), d = conditionsMood(time, 'drizzle'), r = conditionsMood(time, 'rain'), s = conditionsMood(time, 'storm');
    assert.ok(s.fog.far <= 320 && r.fog.far <= 450 && d.fog.far < c.fog.far, time);
    assert.ok(r.sunIntensity < d.sunIntensity && d.sunIntensity < c.sunIntensity, time);
    assert.deepEqual([c.wet, d.wet, r.wet, s.wet], [0, 0.6, 1, 1]);
    assert.ok(c.rain === 0 && d.rain > 0 && r.rain > d.rain && s.rain === 1);
    assert.equal(s.wind, 1);
    assert.equal(s.lightning, true);
    assert.equal(r.lightning, false);
    assert.equal(conditionsMood(time, 'cloudy').wet, 0);
  }
  assert.equal(conditionsMood('night', 'rain'), conditionsMood('night', 'rain'), 'memoized');
});
