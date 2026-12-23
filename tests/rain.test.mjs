// Rain streaks and splashes, storm strikes, drops and wipers on the car glass.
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
const THREE = await import('three');
const { createRain, RAIN_COUNTS } = await import('../js/fx/rain.js');
const { createStorm } = await import('../js/world/storm.js');
const { createGlassDrops, wiperTiming } = await import('../js/car/glassDrops.js');

/** Seeded random 0..1 (mulberry32). */
function seeded(a) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

test('rain: one draw call, a fixed pool per tier, intensity sets the drawn count', () => {
  assert.deepEqual(RAIN_COUNTS, { low: 4000, medium: 9000, high: 14000, ultra: 18000 });
  for (const tier of ['low', 'medium', 'high', 'ultra']) {
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
    const rain = createRain(scene, { tier });
    assert.equal(scene.children.length, 1);
    const mesh = scene.children[0];
    assert.ok(mesh.isInstancedMesh);
    const pool = mesh.instanceMatrix.count;
    assert.equal(pool, RAIN_COUNTS[tier]);
    rain.update(0.016, camera, 1, 0);
    assert.equal(mesh.count, pool);
    rain.update(0.016, camera, 0.35, 1);
    assert.equal(mesh.count, Math.round(pool * 0.35));
    rain.update(0.016, camera, 0, 0);
    assert.equal(mesh.visible, false, 'no rain draws nothing');
    assert.equal(mesh.instanceMatrix.count, pool, 'the pool never grows');
    rain.dispose();
    assert.equal(scene.children.length, 0);
  }
});

test('rain: streaks follow the speed of the camera, and a camera cut does not smear them', () => {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  const rain = createRain(scene, { tier: 'low' }), vel = rain.mesh.material.uniforms.uCamVel.value;
  for (let i = 0; i < 60; i++) { camera.position.z += 40 / 60; rain.update(1 / 60, camera, 1, 0); }
  assert.ok(Math.abs(vel.z - 40) < 2, `40 m/s camera gives ${vel.z}`);
  camera.position.set(500, 0, -900);           // reset to the start line
  rain.update(1 / 60, camera, 1, 0);
  assert.ok(vel.length() < 60, `cut gives ${vel.length()}`);
  const before = rain.mesh.material.uniforms.uFallen.value;
  rain.update(0, camera, 1, 0);
  assert.equal(rain.mesh.material.uniforms.uFallen.value, before, 'dt = 0 freezes the rain');
  assert.ok([vel.x, vel.y, vel.z].every(Number.isFinite));
  for (let i = 0; i < 60; i++) rain.update(1 / 60, camera, 1, 0);
  assert.ok(vel.length() < 0.5, 'a still camera settles');
  assert.ok(rain.mesh.material.uniforms.uFallen.value - before > 17, 'falls faster than 17 m in a second');
  rain.dispose();
});

test('rain: splashes land on the ground near the camera and only when it rains', () => {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  camera.position.set(100, 5, 50);
  const rain = createRain(scene, { tier: 'low', groundAt: (x) => 2 + x * 0.01, random: seeded(3) });
  assert.equal(scene.children.length, 2);
  const splash = rain.splashes;
  for (let i = 0; i < 40; i++) rain.update(1 / 60, camera, 1, 0);
  assert.equal(splash.visible, true);
  const a = splash.geometry.attributes.aSpot.array;
  let live = 0;
  for (let i = 0; i < splash.count; i++) {
    const x = a[i * 4], y = a[i * 4 + 1], z = a[i * 4 + 2];
    if (a[i * 4 + 3] < 0) continue;
    live++;
    assert.ok(Math.hypot(x - 100, z - 50) < 30, 'near the camera');
    assert.ok(Math.abs(y - (2 + x * 0.01)) < 0.05, 'on the ground');
  }
  assert.ok(live > splash.count * 0.5);
  rain.update(1 / 60, camera, 0, 0);
  assert.equal(splash.visible, false);
  rain.dispose();
  assert.equal(scene.children.length, 0);
});

test('storm: strikes 8 to 20 s apart, thunder 0.5 to 3 s after the flash', () => {
  const strikes = [], thunders = [];
  let t = 0;
  const storm = createStorm({ random: seeded(7), onFlash: (p) => strikes.push([t, p]), onThunder: (p, delay) => thunders.push([t, p, delay]) });
  for (let i = 0; i < 600 * 60; i++) { t += 1 / 60; storm.update(1 / 60); }
  const main = strikes.filter(([, p]) => p >= 0.6); // the strike itself; flickers after it are weaker
  assert.ok(main.length >= 600 / 20 - 1 && main.length <= 600 / 8 + 1, `${main.length} strikes`);
  for (let i = 1; i < main.length; i++) {
    const gap = main[i][0] - main[i - 1][0];
    assert.ok(gap >= 8 - 0.02 && gap <= 20 + 0.02, `gap ${gap}`);
  }
  assert.equal(thunders.length, main.length);
  for (const [, p, delay] of thunders) { assert.ok(delay >= 0.5 && delay <= 3); assert.ok(p > 0 && p <= 1.2); }
  for (const [, p] of strikes) assert.ok(p > 0 && p <= 1.2);
  storm.reset();
  const before = strikes.length;
  storm.update(7.9);
  assert.equal(strikes.length, before, 'no strike sooner than 8 s after reset');
});

/** A glasshouse like buildCabin's: windscreen up to column 40, one side window 50..90, flat sheets. */
const cabin = {
  pillarA: [40, 50], windows: [[50, 90]],
  point(i, t, out) {
    const s = i < 0 ? -1 : 1, k = Math.abs(i);
    return k <= 45 ? out.set(s * k / 45 * 0.6, 0.8 + 0.4 * t, 0.9 - 0.5 * t) : out.set(s * (0.6 - 0.1 * t), 0.8 + 0.4 * t, 0.9 - (k - 45) / 45);
  },
};

test('glass drops: windscreen and both side windows in one mesh, hidden when dry, frees its GPU objects', () => {
  const parent = new THREE.Group();
  const drops = createGlassDrops(parent, { cabin });
  assert.equal(parent.children.length, 1);
  const mesh = parent.children[0], p = mesh.geometry.attributes.position, g = mesh.geometry.attributes.aGlass;
  let left = 0, right = 0, front = 0;
  for (let i = 0; i < p.count; i++) {
    if (g.getZ(i) < 0.5) front++;
    else if (p.getX(i) > 0) left++;
    else right++;
  }
  assert.ok(front > 0 && left > 0 && left === right, `${front} front, ${left} left, ${right} right`);
  // Drops run backwards on both sides: the first glass coordinate grows toward the rear.
  for (let i = 0; i < p.count; i++) if (g.getZ(i) > 0.5) assert.ok(Math.abs(g.getX(i) - (0.9 - 5 / 45 - p.getZ(i))) < 0.02);
  drops.update(0.016, 0, 10);
  assert.equal(mesh.visible, false);
  drops.update(0.016, 1, 10);
  assert.equal(mesh.visible, true);
  let freed = 0;
  mesh.geometry.addEventListener('dispose', () => freed++);
  mesh.material.addEventListener('dispose', () => freed++);
  drops.dispose();
  assert.equal(freed, 2);
  assert.equal(parent.children.length, 0);
});

test('wipers: slow and with a pause in drizzle, without a pause in a storm', () => {
  const d = wiperTiming(0.35), r = wiperTiming(0.8), s = wiperTiming(1);
  assert.ok(d.period > r.period && r.period > s.period);
  assert.ok(d.period > d.sweep * 2, 'drizzle pauses');
  assert.ok(Math.abs(s.period - s.sweep) < 0.05, 'storm does not');
  for (const w of [d, r, s]) assert.ok(w.sweep >= 0.8 && w.period >= w.sweep);
});

test('glass drops: runners fall when parked and stream back when driving; time stands still at dt = 0', () => {
  const drops = createGlassDrops(new THREE.Group(), { cabin }), u = drops.mesh.material.uniforms;
  for (let i = 0; i < 60; i++) drops.update(1 / 60, 1, 0);
  assert.ok(u.uFast.value < 0.05);
  const down = u.uDown.value;
  assert.ok(down > 0);
  for (let i = 0; i < 240; i++) drops.update(1 / 60, 1, 45);
  assert.ok(u.uFast.value > 0.9 && u.uBack.value > 0);
  const t = u.uTime.value;
  drops.update(0, 1, 45);
  assert.equal(u.uTime.value, t);
  drops.dispose();
});

test('wipers: onWipe is called once at the start of every sweep, with its length', () => {
  const drops = createGlassDrops(new THREE.Group(), { cabin }), calls = [];
  drops.onWipe = (sweep) => calls.push(sweep);
  const { sweep, period } = wiperTiming(0.8);
  drops.update(0, 0.8, 20);
  assert.equal(calls.length, 0, 'not while time stands still');
  const seconds = period * 3.5;
  for (let t = 0; t < seconds; t += 1 / 60) drops.update(1 / 60, 0.8, 20);
  assert.equal(calls.length, 4);
  for (const s of calls) assert.equal(s, sweep);
  drops.update(1 / 60, 0, 20);
  assert.equal(calls.length, 4, 'dry glass: no wiping');
  drops.dispose();
});
