// Fog over the bay, a heavy sea at the bridge, lightning that takes the power from a quarter of the city (js/world/expressway/special.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { seeded } from '../js/world/noise.js';
import { createSpecial, bankOf, deckOf, BANK, CLOUDS, THUNDER, QUARTER } from '../js/world/expressway/special.js';
import { power, powerAt, setPower } from '../js/world/expressway/power.js';
import { surfaceOf, SPRAYED } from '../js/track/water.js';
import { createDay, hourAt, minutesAt } from '../js/world/expressway/day.js';

const sky = (o = {}) => ({ rain: 0, wind: 0.1, storm: 0, water: { film: 0, cover: 0 }, ...o });
/** Go through a night and a morning; returns [hour, fog] for every step. */
function morning(random, weather = sky(), on = true) {
  const s = createSpecial({ random }), out = []; s.on = on;
  s.start({ hour: 2, weather, running: true });
  for (let m = minutesAt(2), t = 0; t < 9 * 60; t += 0.5) { const hour = hourAt(m + t / 60); s.step(0.5, { hour, weather, running: true }); out.push([hour, s.fog]); }
  return out;
}

test('fog comes in some mornings, more often after a wet night, and is gone with the sun', () => {
  const share = (weather) => { let n = 0; for (let k = 0; k < 200; k++) if (morning(seeded(k + 1), weather).some(([, f]) => f > 0.9)) n++; return n / 200; };
  const dry = share(sky()), wet = share(sky({ water: { film: 0.5, cover: 0.8 } })), rain = share(sky({ rain: 0.15, water: { film: 0.6, cover: 1 } }));
  assert.ok(dry > 0.45 && dry < 0.75, `dry ${dry}`); assert.ok(wet > 0.8, `wet ${wet}`); assert.ok(rain < 0.4, `rain ${rain}`);
  const row = morning(() => 0);
  for (const [h, f] of row) if (h < 4 || h > 9.8) assert.equal(f, 0, `${f} at ${h}`);
  assert.ok(row.filter(([h]) => h > 5.6 && h < 7.3).every(([, f]) => f > 0.95));
  for (let i = 1; i < row.length; i++) assert.ok(Math.abs(row[i][1] - row[i - 1][1]) < 0.02, 'it never jumps');
});

test('no fog in a storm wind, and nothing at all in a room', () => {
  assert.ok(morning(() => 0, sky({ wind: 0.9 })).every(([, f]) => f === 0));
  assert.ok(morning(() => 0, sky({ storm: 1 }), false).every(([, f]) => f === 0));
  const s = createSpecial({ random: () => 0 }); s.on = false; s.start({ hour: 6, weather: sky({ storm: 1 }), running: true });
  assert.equal(s.step(1, { hour: 6, weather: sky({ storm: 1 }), running: true }), false); assert.equal(s.waves, 0);
});

test('the fog rises over the road and sinks below it, the towers stay out of it', () => {
  assert.ok(bankOf(1).top > 45 && bankOf(1).top < 90); assert.ok(bankOf(0.35).top < 15); assert.equal(bankOf(0).density, 0); assert.equal(bankOf(1).density, BANK.density);
});

test('the sea gets up in a storm and calms down slowly; its spray keeps the bridge wet for a while', () => {
  const s = createSpecial(), go = (weather, n) => { for (let i = 0; i < n; i++) s.step(1, { hour: 12, weather, running: true }); };
  s.start({ hour: 12, weather: sky(), running: true }); go(sky({ rain: 0.6 }), 60); assert.equal(s.waves, 0);
  go(sky({ storm: 1 }), 60); assert.equal(s.waves, 1); assert.equal(s.spray, 1);
  go(sky(), 30); assert.ok(s.waves > 0.5 && s.waves < 0.8); go(sky(), 200); assert.equal(s.waves + s.spray, 0);
  const dry = { film: 0, cover: 0 }, { x, z } = SPRAYED;
  assert.equal(surfaceOf(dry, x, z, 0, 4), 'asphalt'); assert.equal(surfaceOf({ ...dry, spray: 1 }, x, z, 0, 4), 'damp'); assert.equal(surfaceOf({ ...dry, spray: 1 }, x + 3000, z, 0, 4), 'asphalt');
  assert.equal(surfaceOf({ film: 1, cover: 1, spray: 1 }, x, z, 0, 4), 'wet');
});

test('a strike takes the power from a quarter; it comes back in parts within two minutes', () => {
  for (let k = 1; k < 30; k++) {
    const s = createSpecial({ random: seeded(k) }), now = { hour: 22, weather: sky({ storm: 1 }), running: true };
    s.start(now); s.strike(1000, 1200); let dark = 0, t = 0, parts = 0, r = s.out.r;
    for (; t < 200 && s.out.r; t += 0.05) { s.step(0.05, now); setPower(s.out); if (powerAt(1000, 1200) < 0.01) dark += 0.05; assert.equal(powerAt(1000 + QUARTER + 40, 1200), 1); if (s.out.r !== r) { parts++; assert.ok(s.out.r < r || s.out.r === 0); r = s.out.r; } }
    assert.ok(dark > 20 && dark < 100, `dark ${dark}`); assert.ok(t < 120, `back after ${t}`); assert.ok(parts >= 6, `${parts} parts`);
    setPower(s.out); assert.equal(powerAt(1000, 1200), 1); assert.equal(power.value.z, 0);
  }
});

test('the day passes fog, sea and spray on in its look, also while its clock stands still', () => {
  const day = createDay({ time: 'night', weather: 'storm', random: () => 0.5 });
  assert.equal(day.look.haze.bank.density, 0); assert.equal(day.look.waves, 1); assert.equal(day.step(0.1), false, 'nothing moves');
  day.special.force('fog', 60); for (let i = 0; i < 400; i++) day.step(0.1);
  assert.ok(day.look.haze.bank.density > 0.01); assert.equal(day.hour, 20.5); assert.equal(day.look.headlights, true);
  day.special.strike(0, 0); assert.equal(day.step(0.05), true);
});

test('the storm sea is high in the open, flat at its edge and at the shore, and never deeper than the feet of the piers', async () => {
  const { seasAt } = await import('../js/world/expressway/sea.js');
  let low = 0, high = 0;
  for (let i = 0; i < 20000; i++) { const y = seasAt(1500 + (i * 7.31) % 950, -700 + (i * 3.17) % 700, i * 0.37).y; low = Math.min(low, y); high = Math.max(high, y); }
  assert.ok(high > 3 && high < 10, `crest ${high}`); assert.ok(low < -2 && low > -9, `trough ${low}`);
  assert.equal(seasAt(1150, -400, 5).y, 0); assert.equal(seasAt(1900, -400, 5, 3).y, 0);
});

test('the sea breaks only at piers that stand in the water', async () => {
  const { piersOf } = await import('../js/world/expressway/breakers.js'), { inland } = await import('../js/world/expressway/shore.js'), { ALL_TRACKS } = await import('../js/track/trackDefs.js'), { buildTrack } = await import('../js/track/buildTrack.js');
  const { spots } = piersOf(buildTrack(Object.values(ALL_TRACKS).find((t) => t.id === 'akagane-expressway')));
  assert.ok(spots.length >= 4); for (const s of spots) assert.ok(inland(s.x, s.z) < -20, `${s.d} m`);
});

test('a sea of clouds lies around the mountains on many mornings; storm clouds hang over the summit, never both', () => {
  let some = 0; for (let k = 1; k <= 60; k++) {
    const s = createSpecial({ random: seeded(k) }); let most = 0; s.start({ hour: 2, weather: sky(), running: true });
    for (let m = minutesAt(2), t = 0; t < 10 * 60; t += 1) { const hour = hourAt(m + t / 60); s.step(1, { hour, weather: sky(), running: true }); most = Math.max(most, s.clouds); if (hour > 11) assert.equal(s.clouds, 0); }
    if (most > 0.9) some++;
  }
  assert.ok(some > 24 && some < 50, `${some} of 60`);
  const s = createSpecial({ random: () => 0 }); s.start({ hour: 6, weather: sky(), running: true }); assert.equal(s.clouds, 1);
  for (let i = 0; i < 100; i++) { s.step(1, { hour: 6, weather: sky({ storm: 1, wind: 1, rain: 1 }), running: true }); assert.ok(!(s.clouds > 0 && s.thunder > 0)); } assert.equal(s.thunder, 1);
  assert.equal(deckOf(1, 0).top, CLOUDS.top); assert.equal(deckOf(0, 1).low, THUNDER.low); assert.equal(deckOf(0, 0).density, 0);
});
