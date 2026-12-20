// Wet road: puddle patches and light streaks are one draw call each and add no light.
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
const { buildTrack } = await import('../js/track/buildTrack.js');
const { TRACK_DEFS } = await import('../js/track/trackDefs.js');
const { createPuddles } = await import('../js/world/puddles.js');
const { createStreaks, STREAK_MAX } = await import('../js/world/streaks.js');
const { roadWet } = await import('../js/world/road.js');

const lightsIn = (o) => { let n = 0; o.traverse((c) => { if (c.isLight) n++; }); return n; };

test('wet: the road starts dry; the shared wetness uniform is 0', () => {
  assert.equal(roadWet.value, 0);
});

test('wet: puddle patches sit on the track puddles, one draw call, no light', () => {
  const track = buildTrack(TRACK_DEFS.find((d) => d.id === 'proving-ground'));
  track.setRoad('wet', true);
  const scene = new THREE.Scene();
  const p = createPuddles(scene, track);
  assert.equal(scene.children.length, 1);
  const mesh = scene.children[0];
  assert.ok(mesh.isInstancedMesh);
  assert.equal(mesh.count, track.puddles.length);
  const m = new THREE.Matrix4(), pos = new THREE.Vector3();
  track.puddles.forEach((q, i) => {
    mesh.getMatrixAt(i, m);
    pos.setFromMatrixPosition(m);
    assert.ok(Math.hypot(pos.x - q.x, pos.z - q.z) < 1e-3, "float32 matrix");
    assert.ok(pos.y > track.heightAt(q.x, q.z) && pos.y < track.heightAt(q.x, q.z) + 0.05, 'just above the road');
  });
  assert.equal(lightsIn(scene), 0);
  p.setVisible(false);
  assert.equal(mesh.visible, false);
  p.dispose();
  assert.equal(scene.children.length, 0);
});

test('wet: light streaks, one draw call, at most STREAK_MAX, no light', () => {
  assert.equal(STREAK_MAX, 48);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 2, -6);
  const s = createStreaks(scene);
  assert.equal(scene.children.length, 1);
  const mesh = scene.children[0];
  const lights = Array.from({ length: 60 }, (_, i) => ({ x: i, y: 0, z: 10, h: 0.7, r: 1, g: 0.9, b: 0.8, power: 1 }));
  s.update(camera, lights, 1);
  assert.equal(mesh.count, STREAK_MAX);
  s.update(camera, lights.slice(0, 3), 1);
  assert.equal(mesh.count, 3);
  s.update(camera, lights, 0);
  assert.equal(mesh.visible, false, 'a dry road shows no streaks');
  assert.equal(lightsIn(scene), 0);
  s.dispose();
  assert.equal(scene.children.length, 0);
});
