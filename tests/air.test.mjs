// Light in the air (js/fx/air.js): the maths of the shader in plain JS, and when the pass is not drawn at all.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './helpers/three.mjs';
const THREE = await import('three');
const { AirPass, AIR_RANGE, LAMPS, beamSpan, glowAlong, pickLamps, stepEdge } = await import('../js/fx/air.js');
const { BEAM } = await import('../js/car/beam.js');
const { conditionsMood } = await import('../js/world/moods.js');
const { tierSettings } = await import('../js/world/quality.js');

/** Repeatable random numbers 0..1. */
const random = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const inBeam = ([x, y, z]) => {
  const tx = Math.tan(BEAM.wide * Math.PI / 180), ty = Math.tan(BEAM.high * Math.PI / 180);
  return z > 0 && z < BEAM.reach && Math.abs(x) < z * tx && Math.abs(y) < z * ty;
};

test('steps along a ray: from the camera, closer near it, and the last one ends exactly at the depth', () => {
  for (const n of [12, 24]) for (const far of [0.4, 7.3, AIR_RANGE]) {
    assert.equal(stepEdge(0, n, far), 0);
    assert.equal(stepEdge(n, n, far), far);
    let last = 0;
    for (let i = 1; i <= n; i++) {
      const long = stepEdge(i, n, far) - stepEdge(i - 1, n, far);
      assert.ok(long > last - 1e-9, `step ${i} of ${n}`);
      last = long;
    }
  }
});

test('the part of a ray inside the beam: the same as looking at every point of it', () => {
  const rnd = random(5), out = [0, 0];
  let hits = 0;
  for (let k = 0; k < 3000; k++) {
    const eye = [(rnd() - 0.5) * 30, (rnd() - 0.3) * 8, (rnd() - 0.6) * 40], d = [rnd() - 0.5, (rnd() - 0.5) * 0.6, rnd() - 0.3];
    const l = Math.hypot(...d), dir = d.map((v) => v / l), far = 2 + rnd() * 88, N = 600;
    let first = -1, last = -1;
    for (let i = 0; i <= N; i++) { const t = far * i / N; if (inBeam(eye.map((v, j) => v + dir[j] * t))) { if (first < 0) first = t; last = t; } }
    const hit = beamSpan(out, eye, dir, far), step = far / N;
    if (first < 0) { assert.ok(!hit || out[1] - out[0] <= step * 1.01, `ray ${k}: ${out}`); continue; }
    hits++;
    assert.ok(hit && Math.abs(out[0] - first) <= step * 1.01 && Math.abs(out[1] - last) <= step * 1.01, `ray ${k}: ${out} against ${first} ${last}`);
  }
  assert.ok(hits > 300, `${hits} rays through the beam`);
});

test('a ray that ends before the beam (dashboard, pillar) gets none of it', () => {
  const eye = [0.35, 0.5, -1.9]; // the driver's eye seen from the lamps
  assert.equal(beamSpan([0, 0], eye, [0, -0.1, 0.995], 0.8), false);
  assert.equal(beamSpan([0, 0], eye, [0, -0.1, 0.995], 30), true);
  assert.equal(beamSpan([0, 0], eye, [0, 0.1, -0.995], 30), false, 'looking back');
});

test('glow of a lamp along a ray: the closed form equals a fine sum', () => {
  const rnd = random(9);
  for (let k = 0; k < 40; k++) {
    const near = rnd() * 60, miss = rnd() * 6, core = 0.2 + rnd(), t1 = 1 + rnd() * 90, t0 = rnd() * t1 * 0.5, N = 200000, h = (t1 - t0) / N;
    let sum = 0;
    for (let i = 0; i < N; i++) { const t = t0 + (i + 0.5) * h; sum += h / (miss * miss + core * core + (t - near) ** 2); }
    const g = glowAlong(t0, t1, near, miss * miss, core);
    assert.ok(Math.abs(g - sum) < 1e-4 * sum + 1e-9, `${g} against ${sum}`);
  }
});

test('lamps: the ones that show most, and none pops in or out when the car drives past', () => {
  const lamps = Array.from({ length: 60 }, (_, i) => ({ x: (i % 2) * 8, y: 6, z: i * 12, street: i % 3 === 0, power: 1 }));
  const pass = new AirPass(source()), look = conditionsMood('night', 'clear');
  pass.setWorld({ look, sunShadow: null, lamps });
  const weight = new Map();
  let most = 0;
  for (let z = 0; z < 700; z += 0.1) {
    const n = pickLamps(pass.lamps, { x: 3, y: 2, z }, { x: 0, y: 0, z: 1 });
    assert.ok(n <= LAMPS);
    const now = new Map();
    for (let i = 0; i < n; i++) now.set(pass.lamps.chosen[i], pass.lamps.weight[i] * pass.lamps.score[i] / pass.lamps.score[0]);
    if (z > 0) for (const i of new Set([...weight.keys(), ...now.keys()])) most = Math.max(most, Math.abs((now.get(i) ?? 0) - (weight.get(i) ?? 0)));
    weight.clear();
    for (const [i, w] of now) weight.set(i, w);
  }
  assert.ok(most > 0 && most < 0.06, `largest change in 10 cm, as a share of the brightest lamp: ${most}`);
  pass.dispose();
});

const source = () => ({ target: { depthTexture: new THREE.DepthTexture(4, 4) }, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1500) });
const beamOf = (power) => ({ position: new THREE.Vector3(0, 0.6, 2), direction: new THREE.Vector3(0, 0, 1), right: new THREE.Vector3(-1, 0, 0), color: new THREE.Color(1, 0.9, 0.8), power });

test('nothing to draw on Low and Medium, at a clear noon and with the lights out', () => {
  const s = source(), pass = new AirPass(s), camera = s.camera, on = (time, weather, power = 0, lamps = [], sunShadow = {}) => {
    pass.setWorld({ look: conditionsMood(time, weather), sunShadow, lamps });
    return pass.frame(camera, { beam: beamOf(power) });
  };
  for (const tier of ['low', 'medium']) {
    pass.configure(tierSettings(tier).air);
    assert.equal(on('morning', 'clear', 1), false, tier);
  }
  for (const tier of ['high', 'ultra']) {
    pass.configure(tierSettings(tier).air);
    assert.equal(on('noon', 'clear'), false, 'clear noon');
    assert.equal(on('night', 'rain', 0, [], null), false, 'night without lamps');
    assert.equal(on('morning', 'clear'), true, 'sun in the mist');
    assert.equal(on('dusk', 'clear', 1), true);
    assert.equal(on('night', 'rain', 1, [], null), true, 'headlights in the rain');
    assert.equal(on('night', 'clear', 0, [{ x: 0, y: 3, z: -10, street: true }], null), true, 'a street lamp');
    assert.equal(on('noon', 'storm', 0, [], null), false);
    assert.equal(pass.frame(camera, { flash: 1 }), true, 'lightning');
  }
  pass.dispose();
});

test('no sun in the air without the shadow of the pass: the light would go through the mountain', () => {
  const s = source(), pass = new AirPass(s);
  pass.configure(tierSettings('high').air);
  pass.setWorld({ look: conditionsMood('morning', 'clear'), sunShadow: null, lamps: [] });
  assert.equal(pass.frame(s.camera, {}), false);
  pass.dispose();
});

test('bad input never reaches the shader', () => {
  const s = source(), pass = new AirPass(s);
  pass.configure(tierSettings('ultra').air);
  assert.equal(pass.frame(s.camera), false, 'before a world is set');
  pass.setWorld({ look: conditionsMood('dusk', 'storm') });
  pass.frame(s.camera, { beam: beamOf(1), spotLight: new THREE.SpotLight(), flash: NaN });
  for (const [name, u] of Object.entries(pass.material.uniforms)) {
    const v = u.value, list = typeof v === 'number' ? [v] : v?.toArray?.() ?? [];
    for (const x of list) if (typeof x === 'number') assert.ok(Number.isFinite(x), name);
  }
  pass.dispose();
});
