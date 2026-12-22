// Haze: the fog every material shares, with a glow around the sun and ground mist (js/world/haze.js).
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
const { attachHaze, hazeUniforms } = await import('../js/world/haze.js');

const LOOK = { sunDir: new THREE.Vector3(0, 0.6, 0.8), glow: new THREE.Color(0.5, 0.3, 0.1), mist: 0.01, mistHeight: 5 };

test('haze: materials with fog share the live haze values, also after three.js clones their uniforms', () => {
  for (const k of ['lambert', 'standard', 'physical', 'basic']) {
    const u = THREE.UniformsUtils.clone(THREE.ShaderLib[k].uniforms);
    for (const n of ['uHazeSun', 'uHazeGlow', 'uHazeMist']) assert.equal(u[n].value, hazeUniforms[n].value, `${k}.${n}`);
  }
  const own = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uX: { value: 1 } }]);
  assert.equal(own.uHazeGlow.value, hazeUniforms.uHazeGlow.value);
});

test('haze: only the scene it belongs to gets it; every other scene keeps plain fog', () => {
  const scene = new THREE.Scene(), glow = hazeUniforms.uHazeGlow.value, mist = hazeUniforms.uHazeMist.value;
  const haze = attachHaze(scene, LOOK);
  haze.setBase(12);
  assert.deepEqual([glow.r, mist.x], [0, 0], 'neutral outside a render');
  scene.onBeforeRender();
  assert.deepEqual([glow.r, glow.g, glow.b], [0.5, 0.3, 0.1]);
  assert.deepEqual([mist.x, mist.y, mist.z], [0.01, 12, 1 / 5]);
  assert.equal(hazeUniforms.uHazeSun.value.y, 0.6);
  scene.onAfterRender();
  assert.deepEqual([glow.r, mist.x], [0, 0]);
  haze.dispose();
  scene.onBeforeRender();
  assert.equal(glow.r, 0, 'gone after dispose');
});
