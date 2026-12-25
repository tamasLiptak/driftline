// Birds, fireflies and the far view of the pass (js/world/life.js, js/world/vista.js).
import './helpers/three.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACK_DEFS } from '../js/track/trackDefs.js';
import { buildTrack } from '../js/track/buildTrack.js';
const THREE = await import('three');
const { lifeFor, createLife } = await import('../js/world/life.js');
const { createVista } = await import('../js/world/vista.js');
const { conditionsMood } = await import('../js/world/moods.js');
const { TIMES, WEATHERS } = await import('../js/world/conditions.js');

const track = buildTrack(TRACK_DEFS.find((d) => d.id === 'kurogane-pass'));
const DAY = { time: 'afternoon', weather: 'clear' }, NIGHT = { time: 'night', weather: 'clear' };
const terrain = { heightAt: (x, z) => {
  const b = track.bounds;
  return track.heightAt(Math.min(b.maxX, Math.max(b.minX, x)), Math.min(b.maxZ, Math.max(b.minZ, z)));
} };

/** Everything that can move: matrices, instances and numbers in uniforms. */
function pose(scene) {
  const out = [];
  scene.traverse((o) => {
    out.push(...o.position.toArray(), o.visible, ...(o.isInstancedMesh ? o.instanceMatrix.array : []));
    if (o.geometry) out.push(o.geometry.drawRange.start, o.geometry.drawRange.count);
    for (const u of Object.values(o.material?.uniforms ?? o.material?.userData.uniforms ?? {})) if (typeof u.value === 'number') out.push(u.value);
  });
  return out;
}

test('life: birds on dry days, fewer in drizzle, fireflies only on dry nights', () => {
  for (const time of TIMES) {
    for (const weather of WEATHERS) {
      const l = lifeFor({ time, weather }), wet = weather === 'rain' || weather === 'storm', night = time === 'night';
      assert.equal(l.birds > 0, !night && !wet, `birds ${time} ${weather}`);
      assert.equal(l.fireflies > 0, night && (weather === 'clear' || weather === 'cloudy'), `fireflies ${time} ${weather}`);
    }
    if (time !== 'night') assert.ok(lifeFor({ time, weather: 'drizzle' }).birds < lifeFor({ time, weather: 'clear' }).birds);
  }
});

test('life: one draw call each, fewer on low, nothing at all where nothing lives', () => {
  const count = (quality, conditions, name) => {
    const scene = new THREE.Scene(), life = createLife(scene, track, quality, conditions), m = scene.getObjectByName(name);
    let n = 0;
    scene.traverse((o) => { if (o.isMesh) n++; });
    assert.equal(n, m ? 1 : 0);
    const c = m ? m.count ?? m.geometry.attributes.position.count / 4 : 0;
    life.dispose();
    return c;
  };
  for (const [c, name] of [[DAY, 'birds'], [NIGHT, 'fireflies']]) {
    assert.ok(count('low', c, name) > 0 && count('low', c, name) < count('medium', c, name), name);
    assert.ok(count('medium', c, name) <= count('high', c, name), name);
  }
  assert.equal(count('high', { time: 'noon', weather: 'storm' }, 'birds'), 0);
});

test('life: birds stay 12 m above every road for 120 s of driving, and fly smoothly', () => {
  const scene = new THREE.Scene(), life = createLife(scene, track, 'high', DAY);
  const birds = scene.getObjectByName('birds'), m = new THREE.Matrix4(), at = new THREE.Vector3(), size = new THREE.Vector3();
  const last = Array.from({ length: birds.count }, () => new THREE.Vector3(NaN)), proj = {}, dt = 1 / 30;
  let lowest = Infinity, near = Infinity, crossings = 0;
  for (let t = 0; t < 120; t += dt) {
    const car = track.pointAt(40 + t * 38);
    life.update(dt, car);
    for (let i = 0; i < birds.count; i++) {
      birds.getMatrixAt(i, m);
      at.setFromMatrixPosition(m); size.setFromMatrixScale(m);
      if (size.x < 0.01) { last[i].set(NaN, NaN, NaN); continue; }
      assert.ok(Number.isFinite(at.x + at.y + at.z));
      near = Math.min(near, at.distanceTo(car));
      track.project(at.x, at.z, undefined, proj);
      const p = track.points[proj.index];
      if (Math.abs(proj.lateral) < p.width / 2 + 12) { crossings++; lowest = Math.min(lowest, at.y - p.y); }
      const v = at.distanceTo(last[i]) / dt;
      assert.ok(!(v > 40), `bird ${i} at ${v.toFixed(0)} m/s`);
      last[i].copy(at);
    }
  }
  assert.ok(crossings > 100, `${crossings} looks at a bird over a road`);
  assert.ok(lowest >= 12, `lowest ${lowest.toFixed(1)} m`);
  assert.ok(near < 90, `closest ${near.toFixed(0)} m: the birds must be seen`);
  life.dispose();
});

test('life: fireflies hover low over the ground, clear of every road, and far clouds are not drawn', () => {
  const scene = new THREE.Scene(), life = createLife(scene, track, 'medium', NIGHT), g = scene.getObjectByName('fireflies').geometry, p = g.attributes.position;
  for (let i = 0; i < p.count; i += 4) {
    const q = track.project(p.getX(i), p.getZ(i)), over = p.getY(i) - track.heightAt(p.getX(i), p.getZ(i));
    assert.ok(Math.abs(q.lateral) > track.points[q.index].width / 2 + 4, `firefly ${q.lateral.toFixed(1)} m beside the road at ${q.dist.toFixed(0)}`);
    assert.ok(over > 0.2 && over < 5, `firefly ${over} m high`);
  }
  const mesh = scene.getObjectByName('fireflies');
  for (const [d, seen] of [[300, false], [1659, true], [2300, true], [3800, false], [4634, true]]) {
    life.update(0.016, track.pointAt(d));
    assert.equal(mesh.visible, seen, `at ${d} m`);
    if (seen) assert.ok(g.drawRange.count < g.index.count, 'only the near clouds');
  }
  life.dispose();
});

test('life and vista: dt = 0 moves nothing, dispose leaves nothing', () => {
  for (const c of [DAY, NIGHT, { time: 'morning', weather: 'drizzle' }]) {
    const scene = new THREE.Scene(), focus = { ...track.pointAt(2300) };
    const parts = [createLife(scene, track, 'medium', c), createVista(scene, track, terrain, 'medium', conditionsMood(c.time, c.weather))];
    for (let i = 0; i < 5; i++) for (const p of parts) p.update(0.016, focus);
    const before = pose(scene);
    for (let i = 0; i < 5; i++) for (const p of parts) p.update(0, focus);
    assert.deepEqual(pose(scene), before);
    for (const p of parts) p.update(0.016, focus);
    assert.notDeepEqual(pose(scene), before, 'and it does move otherwise');
    const things = [];
    scene.traverse((o) => { for (const x of [o.geometry, o.material]) if (x) { const t = { x, gone: false }; x.addEventListener('dispose', () => { t.gone = true; }); things.push(t); } });
    for (const p of parts) p.dispose();
    assert.equal(scene.children.length, 0);
    assert.ok(things.length > 0 && things.every((t) => t.gone), 'geometry or material left');
  }
});

test('vista: distant houses only, windows and valley lights only when headlights are on', () => {
  for (const [time, weather, lit] of [['noon', 'clear', false], ['dusk', 'clear', true], ['night', 'clear', true]]) {
    const scene = new THREE.Scene(), v = createVista(scene, track, terrain, 'high', conditionsMood(time, weather)), m = new THREE.Matrix4();
    assert.equal(!!scene.getObjectByName('windows'), lit);
    assert.equal(!!scene.getObjectByName('valleyLights'), lit);
    const h = scene.getObjectByName('houses');
    assert.ok(v.houses >= 8, `${v.houses} houses`);
    assert.equal(h.count, v.houses);
    for (let i = 0; i < h.count; i++) {
      h.getMatrixAt(i, m);
      const x = m.elements[12], z = m.elements[14];
      const d = Math.min(...track.points.map((p) => Math.hypot(p.x - x, p.z - z)));
      assert.ok(d > 90, `house ${d.toFixed(0)} m from a road`);
    }
    v.dispose();
  }
});

test('vista: ridges by tier; heavy weather hides them', () => {
  const ridges = (quality, time, weather) => {
    const scene = new THREE.Scene(), v = createVista(scene, track, terrain, quality, conditionsMood(time, weather));
    const n = scene.getObjectByName('ridges')?.userData.ridges ?? 0;
    v.dispose();
    return n;
  };
  for (const time of TIMES) {
    assert.ok(ridges('low', time, 'clear') >= 2 && ridges('low', time, 'clear') <= 3);
    assert.ok(ridges('medium', time, 'clear') >= 4 && ridges('high', time, 'clear') <= 5);
    assert.equal(ridges('high', time, 'storm'), 0, `${time} storm`);
  }
});

test('life: the kite says where it is while it is in the sky, and only then', () => {
  const at = (conditions) => {
    const life = createLife(new THREE.Scene(), track, 'medium', conditions), p = track.pointAt(1000), seen = [];
    for (let i = 0; i < 1300; i++) { life.update(0.1, p); seen.push(life.kite ? { ...life.kite } : null); }
    life.dispose();
    return seen;
  };
  const day = at(DAY), up = day.filter(Boolean);
  assert.ok(up.length > 400 && up.length < day.length - 200, `${up.length} of ${day.length}`);
  for (const k of up) assert.ok(k.y > track.heightAt(k.x, k.z) + 5, 'above the ground');
  for (const c of [NIGHT, { time: 'noon', weather: 'drizzle' }, { time: 'noon', weather: 'storm' }]) assert.ok(at(c).every((k) => k === null));
});
