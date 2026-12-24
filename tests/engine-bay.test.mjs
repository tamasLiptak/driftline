// The opening bonnet and the engine bay of the garage (js/car/engineBay.js): nothing is left behind, the lid is the car's own
// skin and clears everything on its way up, the parts of a build change what is there. No graphics card: shapes as numbers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './helpers/three.mjs';

const ctx = new Proxy(function () {}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === Symbol.toPrimitive ? () => 0 : ctx), set: () => true, apply: () => ctx });
globalThis.document = { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx }) };

const THREE = await import('three');
const { Body } = await import('../js/car/shell.js');
const { DESIGNS } = await import('../js/car/designs.js');
const { buildModel } = await import('../js/car/model.js');
const { CAR_SPECS } = await import('../js/physics/specs.js');
const { bodyParts, defaultBuild } = await import('../js/car/build.js');
const { CLOSE_TIME, ENGINES, OPEN_ANGLE, OPEN_TIME, bayFrame, closingAt, cowlEdge, createEngineBay, openingAt } = await import('../js/car/engineBay.js');

/** Counts what is made and not yet freed. */
const alive = new Set();
for (const C of [THREE.BufferGeometry, THREE.Material, THREE.Texture]) {
  const free = C.prototype.dispose;
  C.prototype.dispose = function () { alive.delete(this); return free.call(this); };
}
const contents = (root) => { const out = new Set(); root.traverse((o) => { if (o.isMesh) { out.add(o.geometry); out.add(o.material); } }); return out; };

/** Every car with an engine goes through the same checks. */
const CARS = Object.keys(ENGINES).map((id) => {
  const build = defaultBuild(id), make = (b = build) => buildModel(CAR_SPECS[id], '#0f1f57', false, b), body = new Body(DESIGNS[id]);
  return { id, build, make, model: make(), body, F: bayFrame(body, id) };
});
const each = (name, check) => { for (const car of CARS) test(`${car.id}: ${name}`, () => check(car)); };
/** The four ways to fit an engine: [turbo, intake]. */
const FITTINGS = [[false, 'stock'], [false, 'cold-air'], [true, 'stock'], [true, 'cold-air']];
const triangles = (g) => g.index.count / 3;
const sizeOf = (bay) => { let n = 0, calls = 0; bay.group.traverse((o) => { if (o.isMesh) { n += triangles(o.geometry); calls++; } }); return { n, calls }; };

test('ways of the lid: from shut to open and back, with a small settle', () => {
  assert.equal(openingAt(0), 0); assert.equal(openingAt(OPEN_TIME), 1); assert.equal(closingAt(0), 1); assert.ok(Math.abs(closingAt(CLOSE_TIME)) < 1e-9);
  let most = 0;
  for (let i = 0; i <= 90; i++) most = Math.max(most, openingAt(i / 100));
  assert.ok(most > 1.003 && most < 1.03, `settle ${most}`);
  assert.ok(OPEN_ANGLE > 0.95 && OPEN_ANGLE < 1.09);
});

test('the Raijin and the Kaido have an engine', () => {
  for (const id of ['raijinGt', 'kaido86']) assert.ok(ENGINES[id] && CARS.find((c) => c.id === id).F, id);
});

test('frame: the lid ends at the panel under the windscreen, for every car', () => {
  for (const car of Object.keys(DESIGNS)) {
    const f = bayFrame(new Body(DESIGNS[car]), car), m = CARS.find((c) => c.id === car)?.model ?? buildModel(CAR_SPECS[car], '#ffffff');
    for (const x of [0, 0.3, 0.55]) {
      const z = cowlEdge(DESIGNS[car], x);
      assert.ok(f.sd(x, z + 0.01) > 0 && f.sd(x, z - 0.01) < 0, `${car} ${x}`);
    }
    assert.ok(f.sd(0, 1.4) > 0.4 && f.sd(DESIGNS[car].halfWidth, 1.4) < 0 && f.sd(0, 0) < 0, car);
    // The front edge of the panel in the model itself.
    assert.ok(m.group.children.some((o) => {
      const p = o.geometry?.attributes.position;
      if (!p) return false;
      for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < 0.03 && Math.abs(p.getZ(i) - cowlEdge(DESIGNS[car], 0)) < 0.002 && Math.abs(p.getY(i) - f.top(0, p.getZ(i)) - 0.003) < 0.002) return true;
      return false;
    }), `${car}: the panel ends where cowlEdge() says`);
  }
});

each('opening and closing leaves the car as it was and nothing behind', ({ id, model, build }) => {
  const before = contents(model.group), kids = model.group.children.length, index = model.group.children.filter((o) => o.isMesh && o.geometry.index).map((o) => [o.geometry.index.array, o.geometry.index.array.slice()]);
  for (let round = 0; round < 2; round++) {
    const bay = createEngineBay(model, CAR_SPECS[id], build);
    assert.equal(bay.available, true);
    bay.setOpen(1);
    assert.ok(bay.group.visible);
    const own = new Set();
    for (const x of contents(bay.group)) if (!before.has(x)) { own.add(x); alive.add(x); }
    assert.ok(own.size >= 6, `${own.size} things of its own`);
    bay.setParts({ ...build, turbo: true, intake: 'cold-air' }); bay.step(Infinity);
    for (const x of contents(bay.group)) if (!before.has(x)) alive.add(x);
    bay.setOpen(0);
    assert.equal(bay.group.visible, false);
    bay.dispose();
    assert.equal(alive.size, 0, 'everything freed');
  }
  assert.equal(model.group.children.length, kids);
  assert.deepEqual(contents(model.group), before);
  for (const [now, then] of index) assert.deepEqual(now, then);
});

each('while it is open the skin leaves the lid out, for shadows as well', ({ id, model, build, F }) => {
  const bay = createEngineBay(model, CAR_SPECS[id], build), skin = model.group.children.find((o) => o.material === model.paint), P = skin.geometry.attributes.position, I = skin.geometry.index.array;
  const over = () => { let n = 0; for (let t = 0; t < I.length; t += 3) if (I[t] !== I[t + 1]) { const x = (P.getX(I[t]) + P.getX(I[t + 1]) + P.getX(I[t + 2])) / 3, z = (P.getZ(I[t]) + P.getZ(I[t + 1]) + P.getZ(I[t + 2])) / 3; if (F.sd(x, z) > 0.06) n++; } return n; };
  assert.ok(over() > 100);
  bay.setOpen(0.5); assert.equal(over(), 0);
  bay.dispose(); assert.ok(over() > 100);
});

each('lid lies on the skin when shut, clears windscreen, wings and engine on its way up', ({ id, model, build, F }) => {
  const paint = model.group.children.find((o) => o.material === model.paint).geometry, P = paint.attributes.position, whole = paint.index.array.slice();
  /** Height of the car's own skin at x, z: on its triangles, as it is drawn. */
  const faces = [];
  for (let t = 0; t < whole.length; t += 3) { const q = [0, 1, 2].map((k) => [P.getX(whole[t + k]), P.getY(whole[t + k]), P.getZ(whole[t + k])]); if (q.every((c) => c[2] > 0.5 && c[1] > F.top(c[0], c[2]) - 0.02)) faces.push(q); }
  const drawn = (x, z, y) => {
    let best = 9;
    for (const [a, b, c] of faces) {
      const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]), u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, w = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d;
      if (u > -1e-4 && w > -1e-4 && u + w < 1.0001) best = Math.min(best, Math.abs(u * a[1] + w * b[1] + (1 - u - w) * c[1] - y));
    }
    return best;
  };
  const bay = createEngineBay(model, CAR_SPECS[id], build), skin = bay.lid, v = new THREE.Vector3(), cab = model.seat.cabin;
  bay.setOpen(1e-6);
  model.group.updateMatrixWorld(true);
  const back = new THREE.Matrix4().copy(model.group.matrixWorld).invert(), points = (step, use) => skin.traverse((o) => { if (!o.isMesh) return; const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i += step) use(v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).applyMatrix4(back), o); });
  let n = 0, worst = 0;
  points(1, (p, o) => { if (o.material.name === 'carPaint') { n++; worst = Math.max(worst, drawn(p.x, p.z, p.y)); assert.ok(F.sd(p.x, p.z) > 0.0015, `past the line at ${p.x} ${p.z}`); } });
  assert.ok(n > 300 && worst < 5e-4, `${n} points, ${worst * 1000} mm off the skin`);
  // Foot of the glass: height over z on the middle and beside it.
  const glass = (x, y) => { let best = -9; for (let c = 0; c < 60; c += 2) for (let t = 0; t <= 1; t += 0.05) { const q = cab.point(c, t, new THREE.Vector3()); if (Math.abs(q.x - Math.abs(x)) < 0.04 && Math.abs(q.y - y) < 0.02) best = Math.max(best, q.z); } return best; };
  let deep = [-9];
  for (const t of [0.05, 0.2, 0.5, 0.8, 1.02]) {
    bay.setOpen(t); model.group.updateMatrixWorld(true);
    points(7, (p) => {
      // The painted gap is 5 mm wide: that much a turned edge may swing past the line.
      const past = Math.min(-F.sd(p.x, p.z), F.top(p.x, p.z) - p.y);
      const arm = Math.abs(Math.abs(p.x) - F.corner[0] + 0.058) < 0.015 && p.z < F.pivot[2] + 0.1; // the hinges reach under the panel by nature
      if (past > deep[0] && !arm) deep = [past, t, p.x, p.y, p.z];
      if (p.y > F.top(0, 0.8) + 0.03 && Math.abs(p.x) < 0.7) assert.ok(p.z > glass(p.x, p.y) + 0.01, `t ${t}: into the glass at ${p.toArray()}`);
    });
  }
  assert.ok(deep[0] < 0.005, `into the wing: ${deep}`);
  bay.dispose();
});

each('the gutter of the bay follows the edge of the skin', ({ F }) => {
  for (let k = 1; k < F.half.length; k++) {
    const [a, b] = [F.half[k - 1], F.half[k]], y = (F.top(...a) + F.top(...b)) / 2;
    assert.ok(Math.abs(F.top((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) - y) < 0.003, `${a} to ${b}`);
  }
});

each('everything stays inside the body and under the shut lid', ({ id, model, build, body, F }) => {
  for (const [turbo, intake] of FITTINGS) {
    const bay = createEngineBay(model, CAR_SPECS[id], { ...build, turbo, intake });
    bay.setOpen(1);
    let high = [-9], out = [-9];
    for (const o of bay.group.children) {
      if (!o.isMesh || o.rotation.x) continue; // struts move
      const p = o.geometry.attributes.position;
      for (const [name, a] of Object.entries(o.geometry.attributes)) assert.ok(a.array.every(Number.isFinite), `turbo ${turbo} ${intake}: ${name} has a hole`);
      for (let i = 0; i < p.count; i++) {
        const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)], over = y - F.top(x, z) + (F.sd(x, z) > 0.045 ? 0.017 : -0.0005);
        if (over > high[0]) high = [over, x, y, z];
        if (y < 0.72 && z > 0.5) { const wide = Math.abs(x) - (body.outline.at(body.outline.sAtZ(z), {}).x - 0.05); if (wide > out[0]) out = [wide, x, y, z]; }
      }
    }
    assert.ok(high[0] < 0, `turbo ${turbo} ${intake}: through the lid ${high.map((v) => v.toFixed(3))}`);
    assert.ok(out[0] < 0, `turbo ${turbo} ${intake}: through the wing ${out.map((v) => v.toFixed(3))}`);
    const { n, calls } = sizeOf(bay);
    console.log(`${id} turbo ${turbo} ${intake}: ${Math.round(n)} triangles, ${calls} draw calls`);
    assert.ok(n < 90000 && calls <= 14, `${n} triangles, ${calls} draws`);
    bay.dispose();
  }
});

test('a wide core: no dark side of it stands over the shelf beside the engine while the bonnet is open', () => {
  for (const { id, model, build, F } of CARS.filter((c) => ENGINES[c.id].wideCore)) {
    const bay = createEngineBay(model, CAR_SPECS[id], build), { geometry: g } = model.group.children.find((o) => o.name === 'underbody'), P = g.attributes.position, I = g.index.array;
    const standing = () => {
      let n = 0;
      for (let t = 0; t < I.length; t += 3) {
        const p = [0, 1, 2].map((k) => [Math.abs(P.getX(I[t + k])), P.getY(I[t + k]), P.getZ(I[t + k])]), x = p.map((q) => q[0]), z = p.map((q) => q[2]);
        if (I[t] === I[t + 1] || Math.max(...x) - Math.min(...x) > 1e-4 || x[0] < F.inner || Math.min(...z) > F.front - 0.05 || Math.max(...z) < F.fire + 0.05) continue;
        if (Math.max(...p.map((q) => q[1])) > F.shelf(F.front) + 0.002) n++;
      }
      return n;
    };
    assert.ok(standing() > 0, `${id} needs no wideCore`);
    bay.setOpen(1); assert.equal(standing(), 0, id);
    bay.dispose(); assert.ok(standing() > 0, `${id}: whole again`);
  }
});

each('turbo and intake change what is there, the paint does not rebuild it', ({ id, model, build }) => {
  const bay = createEngineBay(model, CAR_SPECS[id], build), seen = new Map();
  const finish = () => bay.step(Infinity);
  bay.setOpen(1);
  const engine = () => { let best = null; bay.group.traverse((o) => { if (o.isMesh && o.material.name === 'engineBay' && (!best || triangles(o.geometry) > triangles(best))) best = o.geometry; }); return best; };
  for (const [turbo, intake] of FITTINGS) { bay.setParts({ ...build, turbo, intake }); finish(); seen.set(`${turbo} ${intake}`, engine().attributes.position.count); }
  assert.equal(new Set(seen.values()).size, 4, [...seen].join(' | '));
  const same = engine();
  bay.setParts({ ...build, turbo: true, intake: 'cold-air', paint: 1, finish: 'matte', carbonBonnet: true }); finish();
  assert.equal(engine(), same);
  bay.dispose();
});

each('another bonnet while it is open: its scoop or vents ride on the lid', ({ id, build, make }) => {
  const car = make(), bay = createEngineBay(car, CAR_SPECS[id], build), count = () => { let n = 0; bay.lid.traverse((o) => { if (o.isMesh) n++; }); return n; };
  bay.setOpen(1);
  const stock = count();
  for (const bonnet of [...bodyParts('bonnet', id)].reverse()) {
    const next = { ...build, bonnet };
    car.setParts(next); bay.setParts(next);
    assert.ok(count() >= 2, bonnet);
  }
  assert.equal(count(), stock);
  const at = car.group.children.filter((o) => o.isMesh && o.geometry.index).map((o) => o.geometry.index.array.slice());
  bay.dispose();
  assert.ok(car.group.children.filter((o) => o.isMesh && o.geometry.index).some((o, i) => o.geometry.index.array.some((v, k) => v !== at[i][k])), 'the skin is whole again');
  car.dispose();
});

test('a car without an engine keeps its bonnet shut', () => {
  for (const car of Object.keys(DESIGNS).filter((c) => !ENGINES[c])) {
    const m = buildModel(CAR_SPECS[car], '#ffffff'), kids = m.group.children.length, bay = createEngineBay(m, CAR_SPECS[car], defaultBuild(car));
    assert.equal(bay.available, false);
    bay.setOpen(1); bay.setParts(defaultBuild(car));
    assert.equal(bay.open, 0); assert.equal(m.group.children.length, kids);
    bay.dispose(); m.dispose();
  }
});

test('the Kaido needs the wide core: its engine reaches the sides of the dark core', () => assert.equal(ENGINES.kaido86.wideCore, true));

each('the building comes in small pieces', ({ id, model, build }) => {
  for (const [turbo, intake] of FITTINGS) {
    // Every piece counts with the best of its three rounds: what else the computer does is not the point.
    const best = [];
    for (let round = 0; round < 3; round++) {
      const bay = createEngineBay(model, CAR_SPECS[id], { ...build, turbo, intake });
      for (let done = false, k = 0; !done; k++) { const t = performance.now(); done = bay.step(0); best[k] = Math.min(best[k] ?? Infinity, performance.now() - t); }
      bay.dispose();
    }
    const longest = Math.max(...best);
    console.log(`${id} turbo ${turbo} ${intake}: ${best.length} pieces, longest ${longest.toFixed(1)} ms, all ${best.reduce((a, b) => a + b).toFixed(1)} ms`);
    assert.ok(best.length > 12 && longest < 40, `${best.length} pieces, longest ${longest} ms`);
  }
});
