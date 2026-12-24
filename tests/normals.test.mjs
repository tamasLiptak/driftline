// One normal without a length makes the shader return NaN, and the blur of the post chain spreads that over the whole
// picture: the screen goes black. So no part of any car may hold one.
import './helpers/three.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const ctx = new Proxy(function () {}, {
  get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === Symbol.toPrimitive ? () => 0 : ctx),
  set: () => true,
  apply: () => ctx,
});
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }) };
const { buildModel } = await import('../js/car/model.js');
const { createCockpit } = await import('../js/car/cockpit.js');
const { createWheels } = await import('../js/car/wheels.js');
const { createDriverFigure } = await import('../js/car/driverFigure.js');
const { createEngineBay } = await import('../js/car/engineBay.js');
const { CAR_SPECS } = await import('../js/physics/specs.js');
const { BODY_PARTS, defaultBuild } = await import('../js/car/build.js');

/** Places of vertices whose normal has no length or is not a number. */
function broken(root) {
  const at = [];
  root.traverse((o) => {
    const n = o.geometry?.attributes.normal, p = o.geometry?.attributes.position;
    if (!n || !p) return;
    for (let i = 0; i < n.count; i++) if (!(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) > 1e-3)) at.push(`${o.material.name || o.material.type} ${[p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(3))}`);
  });
  return at;
}

for (const id of Object.keys(CAR_SPECS)) test(`${id}: every normal of body, garage parts, cockpit, wheels, driver and engine bay has a length`, () => {
  const model = buildModel(CAR_SPECS[id], '#ffffff', true, defaultBuild(id));
  assert.deepEqual(broken(model.group).slice(0, 5), [], 'stock');
  for (const [slot, ids] of Object.entries(BODY_PARTS)) for (const part of ids[id]) {
    model.setParts({ ...defaultBuild(id), [slot]: part });
    assert.deepEqual(broken(model.group).slice(0, 5), [], `${slot} ${part}`);
  }
  const cockpit = createCockpit(model.seat, CAR_SPECS[id]);
  assert.deepEqual(broken(cockpit.group).slice(0, 5), [], 'cockpit');
  const wheels = createWheels(model.design, id, defaultBuild(id)), figure = createDriverFigure(id, model.seat, CAR_SPECS[id], { wheel: true });
  for (const geometry of wheels.geometries) assert.deepEqual(broken({ traverse: (f) => f({ geometry, material: { name: 'wheel' } }) }).slice(0, 5), []);
  assert.deepEqual(broken({ traverse: (f) => f(figure.mesh) }).slice(0, 5), [], 'driver');
  for (const turbo of [false, true]) for (const intake of ['stock', 'cold-air']) {
    const bay = createEngineBay(model, CAR_SPECS[id], { ...defaultBuild(id), turbo, intake });
    bay.step(Infinity);
    assert.deepEqual([...broken(bay.group), ...broken(bay.lid)].slice(0, 5), [], `engine bay, turbo ${turbo}, ${intake}`);
    bay.dispose();
  }
  cockpit.dispose(); model.dispose();
});
