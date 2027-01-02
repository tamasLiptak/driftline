// The day over the expressway (js/world/expressway/day.js): clock, way of sun and moon, looks between the looks, lamps.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const VENDOR = new URL('../vendor/', import.meta.url);
registerHooks({ resolve: (s, c, next) => (s === 'three' ? { url: new URL('three.module.js', VENDOR).href, shortCircuit: true } : next(s, c)) });
const THREE = await import('three');
const { DAY, HOUR, SWAP, createDay, hourAt, minutesAt, sunAt, moonAt, sunHeight, lampsAt } = await import('../js/world/expressway/day.js');
const { seaAir } = await import('../js/world/expressway/look.js');
const { conditionsMood } = await import('../js/world/moods.js');
const { TIMES, WEATHERS } = await import('../js/world/conditions.js');
const { skyAtUniforms, followSkyAt } = await import('../js/world/expressway/skyAt.js');

const numbers = (o, path = '', out = {}) => {
  if (typeof o === 'number') out[path] = o;
  else if (o?.isColor) Object.assign(out, { [`${path}.r`]: o.r, [`${path}.g`]: o.g, [`${path}.b`]: o.b });
  else if (typeof o === 'string') numbers(new THREE.Color(o), path, out);
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) numbers(v, `${path}.${k}`, out);
  return out;
};

test('the clock goes round in 29 minutes and never back', () => {
  assert.equal(DAY, 29);
  for (let m = 0; m < DAY; m += 0.25) {
    assert.ok(Math.abs(minutesAt(hourAt(m)) - m) < 1e-6, `${m} min`);
    const ahead = (hourAt(m + 0.25) - hourAt(m) + 24) % 24;
    assert.ok(ahead > 0.05 && ahead < 0.6, `${m} min: ${ahead} h`);
  }
});

test('the sun sets behind the mountain, the moon stands opposite', () => {
  const v = new THREE.Vector3(), m = new THREE.Vector3(), dusk = conditionsMood('dusk', 'clear').sunDir;
  assert.ok(sunAt(HOUR.dusk, v).angleTo(dusk) < 0.035, 'dusk is the approved one');
  assert.ok(sunHeight(12) > 35 && sunHeight(0) < -30 && Math.abs(sunHeight(5.7)) < 0.01 && Math.abs(sunHeight(18.3)) < 0.01);
  for (let h = 0; h < 24; h += 0.1) { sunAt(h, v); moonAt(h, m); assert.ok(Math.abs(v.length() - 1) < 1e-9); assert.ok(v.y > 0.02 || m.y > 0.02 || Math.abs(v.y) < 0.12, `${h} h: something is up`); }
});

test('at its hour every time of day looks as it was approved, in every weather', () => {
  for (const time of TIMES) for (const weather of WEATHERS) {
    const { look } = createDay({ time, weather }), want = numbers(seaAir(conditionsMood(time, weather))), have = numbers(look);
    for (const [key, value] of Object.entries(want)) {
      if (/^\.(sunDir|lamps)/.test(key)) continue;
      assert.ok(key in have, `${time} ${weather}${key} is missing`);
      assert.ok(Math.abs(have[key] - value) <= Math.max(2e-3, Math.abs(value) * 2e-3), `${time} ${weather}${key}: ${have[key]} for ${value}`);
    }
    assert.equal(look.headlights, conditionsMood(time, weather).headlights, `${time} ${weather} headlights`);
    assert.equal(look.lamps > 0, seaAir(conditionsMood(time, weather)).lamps > 0, `${time} ${weather} lamps`);
  }
});

test('nothing jumps while the day goes by, not even where the moon takes over', () => {
  for (const weather of ['clear', 'storm']) {
    const day = createDay({ weather }), range = {}, rows = [];
    day.running = true;
    for (let t = 0; t < DAY * 60; t += 0.5) {
      day.step(0.5);
      const row = numbers(day.look); for (const [k, l] of Object.entries(day.lamps)) row[`lamp ${k}`] = l.value;
      for (const [k, v] of Object.entries(row)) { const r = range[k] ??= [Infinity, -Infinity]; r[0] = Math.min(r[0], v); r[1] = Math.max(r[1], v); }
      rows.push([day.hour, row]);
    }
    for (let i = 1; i < rows.length; i++) for (const [k, v] of Object.entries(rows[i][1])) {
      if (/^\.sunDir|^\.lamps|^\.sky\.(cover|front)|bank\.phase/.test(k)) continue; // the clouds change by their front, seen below; // changes from sun to moon while neither gives light
      const wide = Math.max(range[k][1] - range[k][0], /bank\.top/.test(k) ? 50 : /bank\.density/.test(k) ? 0.0165 : /deck\.density/.test(k) ? 0.03 : /^\.(clouds|thunder)$/.test(k) ? 1 : 0); // some mornings the fog hardly shows: its full height and density count
      assert.ok(Math.abs(v - rows[i - 1][1][k]) <= wide * (k.startsWith('lamp ') ? 0.12 : 0.06) + 1e-6, `${weather} ${rows[i][0].toFixed(2)} h ${k}: ${rows[i - 1][1][k]} -> ${v}`);
    }
  }
  const day = createDay();
  for (const h of [SWAP.dawn, SWAP.dusk]) {
    day.set(h);
    const { look } = day;
    assert.ok(look.sunIntensity < 1e-3, 'no light to turn around');
    assert.ok(Math.abs(look.sky.horizon.r - look.sky.away.r) < 1e-3 && look.sky.glowAmount[0] < 1e-3 && look.haze.glow.r < 1e-3, 'the same sky on every side');
  }
});

test('the colours stay the same objects, so everyone who holds one sees the day', () => {
  const day = createDay({ time: 'afternoon' }), { look } = day, held = look.sky.horizon, dir = look.sunDir, u = skyAtUniforms(look), was = held.r;
  assert.equal(skyAtUniforms(look).uHorizon, u.uHorizon);
  day.set(19); followSkyAt(look);
  assert.equal(look.sky.horizon, held); assert.equal(look.sunDir, dir); assert.notEqual(held.r, was);
  assert.ok(Math.abs(u.uHorizon.value.r - held.r) < 1e-6 && Math.abs(u.uMeet.value - look.sky.meet) < 1e-6);
});

test('the lamps come on one after another and go out again', () => {
  const first = (key) => { for (let h = 13; h < 20; h += 0.02) if (lampsAt(h)[key].value > (key === 'station' ? 0.37 : 0.02)) return h; return Infinity; };
  assert.ok(first('windows') < first('city') && first('city') < first('built') && first('built') < first('street'), 'windows, signs, then the street');
  assert.ok(first('street') - first('windows') > 0.5);
  for (const h of [8, 12, 15]) for (const k of ['windows', 'city', 'street', 'built', 'show', 'yard']) assert.equal(lampsAt(h)[k].value, 0, `${k} at ${h}`);
  assert.ok(lampsAt(2.5).windows.value < 0.6, 'the city sleeps');
});

test('a held clock stands still', () => {
  const day = createDay({ time: 'noon' });
  day.step(100); assert.ok(Math.abs(day.hour - 12) < 1e-6);
  day.running = true; day.step(60); assert.ok(day.hour > 13);
  day.start(); assert.ok(Math.abs(day.hour - 12) < 1e-6);
});
