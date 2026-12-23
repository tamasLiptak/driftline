// Lens glare and ghosts of the sun (js/fx/lens.js): where the sun stands in the picture and when nothing is drawn.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './helpers/three.mjs';
const THREE = await import('three');
const { sunOnScreen, lensStrength } = await import('../js/fx/lens.js');

const camera = (dir) => { const c = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1500); c.position.set(500, 30, -200); c.lookAt(c.position.clone().add(dir)); c.updateMatrixWorld(); return c; };
const out = new THREE.Vector3();

test('the sun in the middle of the picture when the camera looks at it, wherever the car is', () => {
  const sun = new THREE.Vector3(0.35, 0.085, -0.93).normalize();
  sunOnScreen(out, camera(sun), sun);
  assert.ok(Math.hypot(out.x, out.y) < 1e-6 && out.z > 0.99);
});

test('no glare with the sun at the back or far outside the picture', () => {
  const sun = new THREE.Vector3(0, 0.2, 1).normalize();
  assert.equal(lensStrength(sunOnScreen(out, camera(sun.clone().negate()), sun)), 0);
  assert.equal(lensStrength({ x: 2.5, y: 0, z: 0.3 }), 0);
  assert.equal(lensStrength({ x: 0, y: 0, z: 1 }), 1);
  const edge = lensStrength({ x: 1.1, y: 0, z: 0.8 });
  assert.ok(edge > 0 && edge < 1, 'it fades out past the edge');
});
