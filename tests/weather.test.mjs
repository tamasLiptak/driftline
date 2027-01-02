// The weather that goes on over the expressway (js/world/expressway/weather.js) and the water on the road (js/track/water.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const VENDOR = new URL('../vendor/', import.meta.url);
registerHooks({ resolve: (s, c, next) => (s === 'three' ? { url: new URL('three.module.js', VENDOR).href, shortCircuit: true } : next(s, c)) });
const { createWeather } = await import('../js/world/expressway/weather.js');
const { createDay, hourAt, DAY } = await import('../js/world/expressway/day.js');
const { WEATHERS, roadOf } = await import('../js/world/conditions.js');
const { conditionsMood } = await import('../js/world/moods.js');
const { surfaceOf, roadStateOf, thirst } = await import('../js/track/water.js');
const { buildTrack } = await import('../js/track/buildTrack.js');
const { TRACK_DEFS } = await import('../js/track/trackDefs.js');

const seeded = (s) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const make = (weather, seed = 7) => createWeather({ weather, rainOf: (w) => conditionsMood('noon', w).rain, windOf: (w) => conditionsMood('noon', w).wind, random: seeded(seed) });

test('it only goes to a neighbouring weather, and nothing jumps', () => {
  const w = make('clear'); let was = { ...w, water: { ...w.water } }, changes = 0;
  for (let s = 0; s < DAY * 60 * 20; s++) {
    w.step(1, hourAt(s / 60));
    if (w.to !== was.to) { changes++; assert.equal(Math.abs(WEATHERS.indexOf(w.to) - WEATHERS.indexOf(was.to)), 1); }
    assert.ok(Math.abs(w.rain - was.rain) < 0.05 && Math.abs(w.wind - was.wind) < 0.05, `${s} s: rain ${was.rain} -> ${w.rain}`);
    for (const k of ['film', 'cover', 'pools']) assert.ok(Math.abs(w.water[k] - was.water[k]) < 0.07 && w.water[k] >= 0 && w.water[k] <= 1, `${s} s ${k}: ${was.water[k]} -> ${w.water[k]}`);
    was = { ...w, water: { ...w.water } };
  }
  assert.ok(changes > 60, `${changes} changes`);
});

test('who begins at dusk sees rain within some minutes', () => {
  const at = [];
  for (let i = 1; i <= 200; i++) { const w = make('clear', i * 997); let s = 0; while (!(w.rain > 0.1) && s < 3000) w.step(1, hourAt(14.6 + s++ / 60)); at.push(s / 60); }
  at.sort((a, b) => a - b);
  assert.ok(at[100] < 6 && at.at(-1) < 11, `half within ${at[100].toFixed(1)} min, the last after ${at.at(-1).toFixed(1)}`);
});

test('after a rain it stays dry for a good while: hardly more than one rain a day', () => {
  let spells = 0; const days = 40;
  for (let i = 1; i <= 5; i++) {
    const w = make('clear', i * 991); let dry = 0, rained = false;
    for (let s = 0; s < DAY * 60 * days; s++) {
      w.step(1, hourAt(s / 60));
      if (w.rain > 0) { if (dry > 0 && rained) assert.ok(dry >= 480, `dry for ${dry} s only`); if (dry > 0) spells++; dry = 0; rained = true; } else dry++;
    }
  }
  assert.ok(spells / 5 / days > 0.8 && spells / 5 / days < 1.5, `${spells / 5 / days} rains a day`);
});

test('new clouds come as a front: the old ones stay until it has passed', () => {
  const day = createDay({ time: 'noon', weather: 'clear', random: seeded(3) }); day.running = true;
  const old = [...day.look.sky.coverOld]; let front = 0;
  day.turn('cloudy', 60);
  for (let i = 0; i < 54; i++) { day.step(1); const s = day.look.sky; assert.ok(s.front >= front && s.front - front < 0.03); front = s.front; assert.ok(Math.abs(s.coverOld[0] - old[0]) < 0.05 && s.coverNew[0] < old[0] - 0.1); }
  assert.ok(front > 0.95);
});

test('fair by day, storms in the night and the early morning', () => {
  const w = make('clear'), n = { day: {}, night: {} }; let nights = 0; const days = 300;
  for (let d = 0; d < days; d++) {
    let storm = false;
    for (let s = 0; s < DAY * 60; s++) { const h = hourAt(s / 60); w.step(1, h); if (w.storm > 0.9) storm = true; const p = h > 11 && h < 17 ? n.day : h < 6 || h > 21 ? n.night : null; if (p) { p[w.to] = (p[w.to] ?? 0) + 1; p.all = (p.all ?? 0) + 1; } }
    if (storm) nights++;
  }
  assert.ok(n.day.clear + n.day.cloudy > 0.6 * n.day.all, `fair ${(n.day.clear + n.day.cloudy) / n.day.all}`);
  assert.ok(n.day.storm < 0.03 * n.day.all && n.night.storm > 0.05 * n.night.all, `storm ${n.day.storm / n.day.all} / ${n.night.storm / n.night.all}`);
  assert.ok(nights > 0.2 * days && nights < 0.6 * days, `${nights} of ${days} days with a storm`);
});

test('clouds first, then rain, then the wet road; the road dries last', () => {
  const w = make('cloudy'), at = {};
  const note = (key, on, s) => { if (on && !(key in at)) at[key] = s; };
  w.turn('drizzle', 60);
  for (let s = 1; s < 70; s++) { w.step(1, 12); note('sky', w.sky > 0.3, s); note('rain', w.rain > 0.03, s); note('damp', roadStateOf(w.water) !== 'dry', s); }
  assert.ok(at.sky < at.rain && at.rain < at.damp, JSON.stringify(at));
  w.turn('cloudy', 40);
  let dry = 0, stopped = 0;
  for (let s = 1; s < 400 && !dry; s++) { w.to === 'cloudy' || w.turn('cloudy', 1); w.step(1, 12); if (!stopped && w.rain === 0) stopped = s; if (w.water.film === 0) dry = s; }
  assert.ok(stopped < 45 && dry > stopped + 60 && dry < stopped + 200, `rain ends ${stopped} s, dry ${dry} s`);
});

test('steady weather has the road it always had', () => {
  for (const weather of WEATHERS) {
    const w = make(weather), want = { dry: 'asphalt', damp: 'damp', wet: 'wet' }[roadOf(weather)];
    assert.equal(roadStateOf(w.water), roadOf(weather));
    assert.ok(Math.abs(w.water.film - conditionsMood('noon', weather).wet) < 1e-6, `${weather}: ${w.water.film}`);
    for (let i = 0; i < 400; i++) assert.equal(surfaceOf(w.water, i * 7.3, i * 3.1, (i % 14) - 7, 4), want);
  }
});

test('it gets wet and dries in patches, the wheel tracks dry first', () => {
  const share = (water, what) => { let n = 0; for (let i = 0; i < 4000; i++) if (surfaceOf(water, i * 1.7, i * 0.9, (i % 28) / 2 - 7, 4) === what) n++; return n / 4000; };
  let last = -1;
  for (const cover of [0.1, 0.3, 0.5, 0.7, 0.9]) { const s = share({ film: 0.6, cover }, 'damp'); assert.ok(s >= last && (cover < 0.2 || s > 0), `${cover}: ${s}`); last = s; }
  assert.ok(last > 0.95 && share({ film: 0.6, cover: 0.5 }, 'damp') < 0.9);
  const mid = share({ film: 0.8, cover: 1 }, 'wet'); assert.ok(mid > 0.2 && mid < 0.95, `patches of deeper water: ${mid}`);
  let inTrack = 0, beside = 0; for (let i = 0; i < 500; i++) { inTrack += thirst(i * 3, i * 5, 1.8 + 0.78); beside += thirst(i * 3, i * 5, 1.8); }
  assert.ok(inTrack > beside + 50);
});

test('the track asks the live water, and tunnels stay dry', () => {
  const track = buildTrack(TRACK_DEFS.find((d) => d.place === 'expressway')), water = { film: 0, cover: 0, pools: 0 }, p = track.pointAt(1650, {}), t = track.pointAt((track.def.roofed[0][0] + track.def.roofed[0][1]) / 2, {});
  track.setRoad('wet', true); assert.equal(track.surfaceAt(p.x, p.z), 'wet');
  track.setWater(water); assert.equal(track.surfaceAt(p.x, p.z), 'asphalt'); assert.equal(track.road, 'dry');
  Object.assign(water, { film: 1, cover: 1 }); assert.equal(track.surfaceAt(p.x, p.z), 'wet'); assert.equal(track.road, 'wet'); assert.equal(track.surfaceAt(t.x, t.z), 'asphalt');
  const q = track.puddles[0]; assert.equal(track.surfaceAt(q.x, q.z), 'wet'); water.pools = 1; assert.equal(track.surfaceAt(q.x, q.z), 'puddle');
  track.setRoad('dry'); assert.equal(track.surfaceAt(p.x, p.z), 'asphalt');
});

test('the look follows: rain, clouds and lightning come and go with it', () => {
  const day = createDay({ time: 'noon', weather: 'clear', random: seeded(3) }); day.running = true;
  const cover = day.look.sky.cover[0], sun = day.look.sunIntensity;
  assert.equal(day.look.lightning, false);
  for (const to of ['cloudy', 'drizzle', 'rain', 'storm']) { day.turn(to, 20); for (let i = 0; i < 22; i++) { if (day.weather.to !== to) break; day.step(1); } }
  assert.ok(day.look.lightning && day.look.rain > 0.8 && day.look.wind > 0.8 && day.look.headlights);
  assert.ok(day.look.sky.cover[0] < cover - 0.1 && day.look.sunIntensity < sun * 0.1);
  day.start(); assert.ok(day.look.rain === 0 && day.look.wet === 0 && Math.abs(day.look.sunIntensity - sun) < 1e-6);
});
