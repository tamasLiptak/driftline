// Falling and whirling leaves of the pass: which kinds where, ground, wake of the cars, rain, camera cuts, garbage.
import './helpers/three.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const THREE = await import('three');
const { TRACK_DEFS } = await import('../js/track/trackDefs.js');
const { buildTrack } = await import('../js/track/buildTrack.js');
const { createCar, derive } = await import('../js/physics/state.js');
const { buildSpec } = await import('../js/physics/specs.js');
const { conditionsMood } = await import('../js/world/moods.js');
const { createLeaves, LEAF_COUNTS, LEAF_KINDS } = await import('../js/fx/leaves.js');

const track = buildTrack(TRACK_DEFS.find((d) => d.id === 'kurogane-pass'));
const CLEAR = conditionsMood('noon', 'clear'), DT = 1 / 60, FIELDS = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'yaw', 'tilt', 'size'];
const spec = buildSpec('raijinGt', {});

/** Camera 1.75 m over the road, looking along it. */
function aim(camera, dist) {
  const p = track.pointAt(dist);
  camera.position.set(p.x, track.heightAt(p.x, p.z) + 1.75, p.z);
  camera.lookAt(p.x + p.tx * 10, camera.position.y - 0.7, p.z + p.tz * 10);
  camera.updateMatrixWorld();
}
/** Car on the road at `dist`, `lateral` m left of the middle, driving along it at `kmh`; `slip` turns the nose (rad). */
function put(car, dist, kmh, slip = 0, lateral = 0) {
  const p = track.pointAt(dist), v = kmh / 3.6, x = p.x + p.nx * lateral, z = p.z + p.nz * lateral;
  const yaw = Math.atan2(p.tx, p.tz) + slip;
  car.pos.x = x; car.pos.y = track.heightAt(x, z) + spec.restHeight; car.pos.z = z;
  car.quat.x = car.quat.z = 0; car.quat.y = Math.sin(yaw / 2); car.quat.w = Math.cos(yaw / 2);
  car.vel.x = p.tx * v; car.vel.y = 0; car.vel.z = p.tz * v;
  derive(car);
  return car;
}
const newCar = (dist, kmh, slip, lateral) => put(createCar(spec, 'arcade', track.spawn), dist, kmh, slip, lateral);

function setup(dist, tier = 'medium') {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 2000);
  aim(camera, dist);
  const leaves = createLeaves(scene, { tier, track, groundAt: track.heightAt });
  return { scene, camera, leaves, s: leaves.state, parked: newCar(dist + 5, 0) };
}
const copy = (s) => Object.fromEntries(FIELDS.map((k) => [k, s[k].slice()]));
const live = (s) => [...s.live.keys()].filter((i) => s.live[i]);
const fastest = (s) => Math.max(...live(s).map((i) => Math.hypot(s.vx[i], s.vy[i], s.vz[i])));

/** A car passes a standing camera's stretch of road; returns how many lying leaves near its path got lifted. */
function pass({ kmh, look = CLEAR, slip = 0, dist = 3000, asOther = null }) {
  const { camera, leaves, s, parked } = setup(dist);
  leaves.update(DT, camera, parked, null, look);
  const lying = live(s).filter((i) => s.lie[i]);
  const car = newCar(dist - 5, kmh, slip), others = asOther ? [{ car, solid: true, ghost: false, ...asOther }] : null;
  const up = new Set();   // only leaves of the first placing, not ones that started anew
  let top = 0, fast = 0, t = 0;
  for (let d = dist - 5; d < dist + 30; d += kmh / 3.6 * DT) {
    put(car, d, kmh, slip);
    t += DT;
    leaves.update(DT, camera, others ? parked : car, others, look);
    for (const i of lying) if (!s.lie[i] && s.age[i] > t) { up.add(i); top = Math.max(top, s.y[i] - track.heightAt(s.x[i], s.z[i])); }
    fast = Math.max(fast, fastest(s));
  }
  leaves.dispose();
  return { lifted: up.size, of: lying.length, top, fast };
}

test('leaves: one draw call, a fixed pool per tier, dispose cleans up', () => {
  assert.ok(LEAF_COUNTS.low < LEAF_COUNTS.medium && LEAF_COUNTS.medium < LEAF_COUNTS.high);
  for (const tier of ['low', 'medium', 'high']) {
    const { scene, camera, leaves, parked } = setup(3000, tier);
    assert.equal(scene.children.length, 1);
    leaves.update(DT, camera, parked, null, CLEAR);
    const g = scene.children[0].geometry;
    assert.ok(g.isInstancedBufferGeometry && g.instanceCount > 0 && g.instanceCount <= LEAF_COUNTS[tier]);
    assert.ok(g.index.count / 3 <= 4, 'at most 4 triangles per leaf');
    leaves.dispose();
    assert.equal(scene.children.length, 0);
  }
});

test('leaves: the kind follows the section', () => {
  const share = (dist) => {
    const { camera, leaves, s, parked } = setup(dist, 'high');
    leaves.update(DT, camera, parked, null, CLEAR);
    const on = live(s), of = (k) => on.filter((i) => LEAF_KINDS[s.kind[i]] === k).length / on.length;
    leaves.dispose();
    return { n: on.length, petal: of('petal'), green: of('green'), bamboo: of('bamboo') };
  };
  const cherry = share(3000), cedar = share(300), bamboo = share(2300), blossom = share(1300);
  assert.ok(cherry.petal > 0.8, `petals ${cherry.petal}`);
  assert.ok(cedar.green > 0.5 && cedar.petal < 0.05, `green ${cedar.green}`);
  assert.ok(bamboo.bamboo > 0.7, `bamboo ${bamboo.bamboo}`);
  assert.ok(blossom.petal > 0.3 && blossom.green > 0.2);
  assert.ok(cherry.n > 1.7 * bamboo.n && bamboo.n > 1.5 * cedar.n, 'density per section');
});

test('leaves: nearly half lie, most of them beside the driving line', () => {
  const { camera, leaves, s, parked } = setup(3000, 'high');
  for (let i = 0; i < 600; i++) leaves.update(DT, camera, parked, null, CLEAR);
  const on = live(s), lying = on.filter((i) => s.lie[i]);
  assert.ok(lying.length / on.length > 0.35 && lying.length / on.length < 0.6, `lying ${lying.length / on.length}`);
  const inner = lying.filter((i) => Math.abs(track.project(s.x[i], s.z[i]).lateral) < 2.5);
  assert.ok(inner.length / lying.length < 0.3, `driving line ${inner.length / lying.length}`);
  leaves.dispose();
});

test('leaves: nothing under the ground, in calm air, storm and wake', () => {
  for (const [dist, weather] of [[300, 'clear'], [1660, 'storm'], [2636, 'clear'], [3000, 'clear']]) {
    const { camera, leaves, s } = setup(dist), look = conditionsMood('noon', weather), car = newCar(dist, 90);
    for (let i = 0; i < 600; i++) {
      put(car, dist - 10 + (i % 60) * 0.42, 90, 0.3);
      leaves.update(DT, camera, car, null, look);
      if (i % 20) continue;
      for (const k of live(s)) {
        const over = s.y[k] - track.heightAt(s.x[k], s.z[k]);
        assert.ok(over > -0.01, `${weather} at ${dist}: leaf ${k} is ${over} m over the ground`);
      }
    }
    leaves.dispose();
  }
});

test('leaves: they fall slowly, petals slowest', () => {
  const { camera, leaves, s, parked } = setup(1300, 'high');
  for (let i = 0; i < 60; i++) leaves.update(DT, camera, parked, null, CLEAR);
  const sum = {}, n = {};
  for (let f = 0; f < 240; f++) {
    leaves.update(DT, camera, parked, null, CLEAR);
    for (const i of live(s)) if (!s.lie[i]) { const k = LEAF_KINDS[s.kind[i]]; sum[k] = (sum[k] ?? 0) - s.vy[i]; n[k] = (n[k] ?? 0) + 1; }
  }
  assert.ok(sum.petal / n.petal > 0.55 && sum.petal / n.petal < 1.05, `petal ${sum.petal / n.petal} m/s`);
  assert.ok(sum.green / n.green > 1.2 * sum.petal / n.petal);
  leaves.dispose();
});

test('leaves: a fast car lifts them, a slow one does not, drifting lifts more', () => {
  const slow = pass({ kmh: 20 }), fast = pass({ kmh: 80 }), race = pass({ kmh: 140 }), drift = pass({ kmh: 80, slip: 0.7 });
  assert.equal(slow.lifted, 0);
  assert.ok(fast.lifted > 0.25 * fast.of, `80 km/h lifts ${fast.lifted} of ${fast.of}`);
  assert.ok(fast.top > 0.4 && fast.top < 5, `highest ${fast.top} m`);
  assert.ok(race.lifted > fast.lifted, 'more with speed');
  assert.ok(drift.lifted > fast.lifted, 'more with drift');
  for (const r of [fast, race, drift]) assert.ok(r.fast <= 15, `${r.fast} m/s`);
});

test('leaves: other cars whirl them too, ghosts and cars that are not solid do not', () => {
  assert.ok(pass({ kmh: 80, asOther: {} }).lifted > 5);
  assert.equal(pass({ kmh: 80, asOther: { ghost: true } }).lifted, 0);
  assert.equal(pass({ kmh: 80, asOther: { solid: false } }).lifted, 0);
});

test('leaves: rain lets fewer fall, faster, and nothing whirls on a soaked road', () => {
  const rain = conditionsMood('noon', 'rain');
  assert.equal(pass({ kmh: 140, look: rain }).lifted, 0);
  const { camera, leaves, s, parked } = setup(3000);
  const falling = (look) => {
    leaves.reset();
    for (let i = 0; i < 120; i++) leaves.update(DT, camera, parked, null, look);
    const on = live(s).filter((i) => !s.lie[i]);
    return { n: on.length, v: on.reduce((a, i) => a - s.vy[i], 0) / on.length };
  };
  const dry = falling(CLEAR), wet = falling(rain);
  assert.ok(wet.n < 0.6 * dry.n, `${wet.n} against ${dry.n}`);
  assert.ok(wet.v > 1.5 * dry.v, `${wet.v} against ${dry.v} m/s`);
  leaves.dispose();
});

test('leaves: dt = 0 changes nothing, a long frame is cut short', () => {
  const { camera, leaves, s } = setup(3000), car = newCar(3002, 90);
  for (let i = 0; i < 90; i++) leaves.update(DT, camera, car, null, CLEAR);
  const before = copy(s);
  for (let i = 0; i < 5; i++) leaves.update(0, camera, car, null, CLEAR);
  assert.deepEqual(copy(s), before);
  leaves.update(5, camera, car, null, CLEAR);
  const moved = live(s).map((i) => Math.hypot(s.x[i] - before.x[i], s.z[i] - before.z[i])).sort((a, b) => a - b);
  assert.ok(moved[Math.floor(moved.length * 0.8)] < 1, 'most leaves move less than 1 m');
  leaves.dispose();
});

test('leaves: a respawn or camera cut places them anew, calm and around the camera', () => {
  const { camera, leaves, s } = setup(3000), car = newCar(3002, 150, 0.6);
  for (let i = 0; i < 90; i++) leaves.update(DT, camera, car, null, CLEAR);
  for (const cut of [() => aim(camera, 3100), () => { aim(camera, 400); leaves.reset(); }]) {
    cut();
    put(car, 4000, 0);
    let last = null;
    for (let i = 0; i < 30; i++) {
      leaves.update(DT, camera, car, null, CLEAR);
      assert.ok(fastest(s) <= 15, `${fastest(s)} m/s`);
      if (i === 0) for (const k of live(s)) assert.ok(Math.hypot(s.x[k] - camera.position.x, s.z[k] - camera.position.z) < 50);
      // No streaks either: from one frame to the next a drawn leaf stays put or starts again somewhere, small.
      if (last) for (const k of live(s)) if (s.age[k] > 0.5) assert.ok(Math.hypot(s.x[k] - last.x[k], s.y[k] - last.y[k], s.z[k] - last.z[k]) < 15 * DT);
      last = copy(s);
    }
  }
  leaves.dispose();
});

test('leaves: none is drawn inside the own car', () => {
  const { scene, camera, leaves } = setup(3000, 'high'), P = scene.children[0].geometry.attributes.iPlace.array;
  let all = 0;
  for (let i = 0; i < 600; i++) {
    const d = 3000 + (i % 100) * 0.3, car = newCar(d, 0, 0.4);
    leaves.update(DT, camera, car, null, CLEAR);
    const n = scene.children[0].geometry.instanceCount, f = car.forward;
    all += n;
    for (let k = 0; k < n * 4; k += 4) {
      const dx = P[k] - car.pos.x, dy = P[k + 1] - car.pos.y, dz = P[k + 2] - car.pos.z;
      assert.ok(Math.abs(dx * f.x + dy * f.y + dz * f.z) > spec.length / 2 || Math.abs(dx * f.z - dz * f.x) > spec.width / 2 || dy > spec.height - 0.01);
    }
  }
  assert.ok(all > 0);
  leaves.dispose();
});

test('leaves: they stay around a camera that drives the whole pass, both ends included', () => {
  const { camera, leaves, s } = setup(0), car = newCar(5, 160);
  for (let d = 0; d < track.length; d += 0.75) {
    aim(camera, d);
    put(car, Math.min(track.length, d + 5), 160);
    leaves.update(DT, camera, car, null, CLEAR);
    if (d % 60) continue;
    for (const k of live(s)) {
      const r = Math.hypot(s.x[k] - camera.position.x, s.z[k] - camera.position.z);
      assert.ok(r < 60 && Number.isFinite(s.y[k]), `leaf ${k} is ${r} m away at ${d}`);
    }
  }
  leaves.dispose();
});

test('leaves: update makes no garbage', () => {
  const { camera, leaves } = setup(2990), car = newCar(2995, 110), at = track.pointAt(3000), others = [{ car: newCar(3010, 90), solid: true, ghost: false }];
  const run = (n) => { for (let i = 0; i < n; i++) { camera.position.x = at.x + (i % 40) * 0.4; camera.updateMatrixWorld(); leaves.update(DT, camera, car, others, CLEAR); } };
  run(1000);
  // Short bursts: the median is not disturbed by a collection in between. One object per leaf would be 28 kB a frame.
  const grown = Array.from({ length: 25 }, () => { const h = process.memoryUsage().heapUsed; run(200); return (process.memoryUsage().heapUsed - h) / 200; });
  const middle = grown.sort((a, b) => a - b)[12];
  assert.ok(middle < 6000, `${middle.toFixed(0)} bytes per frame`);
  leaves.dispose();
});
