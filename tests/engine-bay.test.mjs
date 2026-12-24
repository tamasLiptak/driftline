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
const { Mold } = await import('../js/car/engines/parts.js');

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

test('all four cars have an engine of their own', () => {
  for (const id of ['raijinGt', 'kaido86', 'brawlerV8', 'valkor']) assert.ok(ENGINES[id] && CARS.find((c) => c.id === id).F, id);
  assert.equal(new Set(Object.values(ENGINES)).size, 4);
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
  for (let t = 0; t < whole.length; t += 3) { const q = [0, 1, 2].map((k) => [P.getX(whole[t + k]), P.getY(whole[t + k]), P.getZ(whole[t + k])]); if (q.every((c) => c[2] > F.corner[1] - 0.2 && c[1] > F.top(c[0], c[2]) - 0.02)) faces.push(q); }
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
    bay.dispose();
  }
});

each('every bonnet with every engine stays under 90000 triangles and within 14 draws', ({ id, build, make }) => {
  // The lid hangs on the bonnet alone, the engine on turbo and intake alone: each is built once and every pair is added up.
  const car = make(), bay = createEngineBay(car, CAR_SPECS[id], build), lids = [], over = [];
  const fit = (parts) => { if (parts.bonnet) car.setParts({ ...build, ...parts }); bay.setParts({ ...build, ...parts }); bay.step(Infinity); return sizeOf(bay); };
  bay.setOpen(1);
  const first = sizeOf(bay);
  for (const bonnet of bodyParts('bonnet', id)) { const { n, calls } = fit({ bonnet }); lids.push({ bonnet, n: n - first.n, calls: calls - first.calls }); }
  fit({ bonnet: 'stock' });
  let most = { n: 0 };
  for (const [turbo, intake] of FITTINGS) {
    const engine = fit({ turbo, intake }), sizes = lids.map(({ bonnet, n, calls }) => ({ turbo, intake, bonnet, n: engine.n + n, calls: engine.calls + calls }));
    for (const s of sizes) { if (s.n > most.n) most = s; if (s.n >= 90000 || s.calls > 14) over.push(s); }
    console.log(`${id} turbo ${turbo} ${intake}, triangles in draws: ${sizes.map((s) => `${s.bonnet} ${s.n} in ${s.calls}`).join(', ')}`);
  }
  assert.deepEqual(fit(most), { n: most.n, calls: most.calls }, 'the biggest one as it is really built');
  bay.dispose(); car.dispose();
  assert.deepEqual(over, []);
});

each('no triangle that is drawn has a normal without length, with every engine', ({ id, F }) => {
  for (const [turbo, intake] of FITTINGS) {
    const m = new Mold(32768), at = (a, i) => a.subarray(i * 3, i * 3 + 3), dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    for (const _ of ENGINES[id].build(m, F, { turbo, intake }));
    for (let t = 0; t < m.index.length; t += 3) {
      const [a, b, c] = m.index.slice(t, t + 3), p = [a, b, c].map((i) => at(m.pos, i));
      if (Math.min(dist(p[0], p[1]), dist(p[1], p[2]), dist(p[2], p[0])) < 1e-6) continue;
      for (const i of [a, b, c]) assert.ok(Math.hypot(...at(m.nrm, i)) > 1e-3, `turbo ${turbo} ${intake}: at ${[...at(m.pos, i)].map((v) => v.toFixed(3))}`);
    }
  }
});

each('nothing touches the lid or its inner frame on the way up', ({ id, model, build, F }) => {
  const [, py, pz] = F.pivot;
  for (const [turbo, intake] of FITTINGS) {
    const bay = createEngineBay(model, CAR_SPECS[id], { ...build, turbo, intake });
    bay.setOpen(1);
    let worst = [-9];
    for (const o of bay.group.children) {
      if (!o.isMesh || o.rotation.x) continue; // struts move
      // Only what lies close under the lid can meet it: everything else moves away from it.
      const p = o.geometry.attributes.position, high = Array.from({ length: p.count }, (_, i) => i).filter((i) => p.getY(i) > F.top(p.getX(i), p.getZ(i)) - 0.12);
      for (const t of [0.01, 0.03, 0.07, 0.15, 0.3, 0.5, 0.75, 1.02]) {
        const c = Math.cos(t * OPEN_ANGLE), s = Math.sin(t * OPEN_ANGLE);
        for (const i of high) {
          // The point as the lid sees it: turned back round the hinges.
          const x = p.getX(i), Y = p.getY(i) - py, Z = p.getZ(i) - pz, y = py + Y * c - Z * s, z = pz + Y * s + Z * c, deep = y - F.top(x, z) + 0.017;
          if (deep > worst[0] && F.sd(x, z) > 0.045) worst = [deep, t, x, p.getY(i), p.getZ(i)];
        }
      }
    }
    assert.ok(worst[0] < 0, `turbo ${turbo} ${intake}: into the lid, [deep, open, x, y, z] ${worst.map((v) => v.toFixed(3))}`);
    bay.dispose();
  }
});

/** The separate pieces of an engine as its file builds them: surface, middle and size of each, its corners as [x, y, z, u, v], three to a triangle. */
function piecesOf(id, F, turbo, intake) {
  const m = new Mold(32768), uses = [], use = m.use;
  m.use = (name, hex) => { uses.push([name, m.index.length]); return use.call(m, name, hex); };
  for (const _ of ENGINES[id].build(m, F, { turbo, intake }));
  // Vertices at one place or in one triangle belong together.
  const up = Array.from({ length: m.count }, (_, i) => i), top = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; }, at = new Map(), found = new Map();
  for (let i = 0; i < m.count; i++) { const k = [0, 1, 2].map((c) => Math.round(m.pos[i * 3 + c] * 2e4)).join(); if (at.has(k)) up[top(i)] = top(at.get(k)); else at.set(k, i); }
  for (let t = 0; t < m.index.length; t += 3) for (const k of [1, 2]) up[top(m.index[t])] = top(m.index[t + k]);
  for (let t = 0, u = 0; t < m.index.length; t += 3) {
    while (uses[u + 1]?.[1] <= t) u++;
    const root = top(m.index[t]);
    if (!found.has(root)) found.set(root, { surface: uses[u][0], lo: [9, 9, 9], hi: [-9, -9, -9], points: [] });
    const piece = found.get(root);
    for (const k of [0, 1, 2]) {
      const p = [0, 1, 2].map((c) => m.pos[m.index[t + k] * 3 + c]);
      piece.points.push([...p, ...m.part.subarray(m.index[t + k] * 2, m.index[t + k] * 2 + 2)]);
      p.forEach((v, c) => { piece.lo[c] = Math.min(piece.lo[c], v); piece.hi[c] = Math.max(piece.hi[c], v); });
    }
  }
  return [...found.values()].map((e) => ({ ...e, mid: e.lo.map((v, c) => (v + e.hi[c]) / 2), size: e.lo.map((v, c) => e.hi[c] - v) }));
}

/**
 * Big parts of the Brawler's bay: [name, surface, middle, size, only with]. Left is +x. pair: another one mirrored on the other side.
 * Heights follow the bonnet: a new shape of it that moves them by more than 3 cm needs new numbers here.
 */
const BRAWLER = [
  ['intake with its ribs', 'satin', [0, 0.807, 1.309], [0.363, 0.223, 0.533]],
  ['throttle body', 'cast', [0, 0.802, 1.627], [0.109, 0.109, 0.063]],
  ['cylinder heads', 'cast', [0.205, 0.629, 1.305], [0.206, 0.231, 0.539], { pair: true }],
  ['head covers', 'wrinkleBlack', [0.265, 0.689, 1.307], [0.156, 0.178, 0.513], { pair: true }],
  ['fuel rails', 'accent', [0.204, 0.826, 1.315], [0.022, 0.044, 0.441], { pair: true }],
  ['loom of the coils', 'plastic', [0.269, 0.768, 1.257], [0.013, 0.033, 0.46], { pair: true }],
  ['oil cap', 'gloss', [0.309, 0.739, 1.533], [0.053, 0.053, 0.058]],
  ['belt', 'rubber', [-0.004, 0.498, 1.682], [0.548, 0.368, 0.038]],
  ['alternator', 'cast', [0.232, 0.587, 1.613], [0.134, 0.133, 0.127]],
  ['steering pump', 'cast', [-0.222, 0.569, 1.602], [0.12, 0.121, 0.148]],
  ['radiator tanks', 'polished', [0.378, 0.534, 2.092], [0.048, 0.448, 0.05], { pair: true }],
  ['cover of the nose', 'trim', [0, 0.786, 2.144], [1.128, 0.081, 0.208]],
  ['scuttle cover', 'trim', [0, 0.893, 0.75], [1.258, 0.083, 0.392]],
  ['strut brace', 'steel', [0, 0.878, 1.123], [1.079, 0.109, 0.317]],
  ['plates on the towers', 'machined', [0.599, 0.842, 1.297], [0.172, 0.007, 0.124], { pair: true }],
  ['battery', 'plastic', [-0.563, 0.639, 1.964], [0.205, 0.151, 0.145]],
  ['fuse box', 'plastic', [-0.622, 0.772, 1.605], [0.165, 0.054, 0.2]],
  ['battery cable', 'red', [-0.511, 0.764, 1.757], [0.068, 0.042, 0.245]],
  ['brake booster', 'blackSteel', [0.445, 0.777, 0.977], [0.211, 0.211, 0.094]],
  ['coolant tank', 'tank', [0.65, 0.785, 1.5], [0.126, 0.046, 0.136]],
  ['washer tank', 'tank', [-0.666, 0.771, 1.085], [0.121, 0.124, 0.126]],
  ['anti-roll bar', 'blackSteel', [0, 0.406, 1.596], [1.105, 0.068, 0.233]],
  ['front header pipes', 'hot', [0.374, 0.453, 1.322], [0.219, 0.197, 0.33], { pair: true, turbo: false }],
  ['rear header pipes', 'hot', [0.36, 0.463, 1.135], [0.191, 0.213, 0.06], { pair: true, turbo: false }],
  ['tube to the throttle', 'steel', [0.172, 0.754, 1.817], [0.437, 0.184, 0.327], { turbo: false, intake: 'stock' }],
  ['tube to the throttle', 'steel', [0.191, 0.754, 1.817], [0.476, 0.184, 0.327], { turbo: false, intake: 'cold-air' }],
  ['turbines', 'hot', [0.41, 0.677, 1.644], [0.167, 0.152, 0.064], { pair: true, turbo: true }],
  ['compressors', 'polished', [0.41, 0.671, 1.755], [0.183, 0.169, 0.057], { pair: true, turbo: true }],
  ['pipe from the filter to the turbos', 'polished', [0.021, 0.661, 1.866], [0.914, 0.068, 0.096], { turbo: true, intake: 'stock' }],
  ['pipe from the filter to the turbos', 'polished', [0.04, 0.661, 1.866], [0.953, 0.068, 0.096], { turbo: true, intake: 'cold-air' }],
  ['pipe to the throttle', 'polished', [-0.236, 0.637, 1.902], [0.541, 0.392, 0.493], { turbo: true }],
  ['pipes to the cooler', 'polished', [0.476, 0.473, 1.937], [0.06, 0.282, 0.423], { pair: true, turbo: true }],
  ['blow-off valve', 'polished', [-0.205, 0.805, 1.895], [0.064, 0.06, 0.096], { turbo: true }],
  ['lid of the air box', 'plastic', [0.589, 0.727, 1.974], [0.211, 0.101, 0.246], { intake: 'stock' }],
  ['open filter', 'filter', [0.618, 0.709, 1.935], [0.106, 0.145, 0.145], { turbo: false, intake: 'cold-air' }],
  ['open filter', 'filter', [0.619, 0.661, 1.881], [0.107, 0.12, 0.119], { turbo: true, intake: 'cold-air' }],
  ['shield of the filter', 'machined', [0.596, 0.654, 1.95], [0.214, 0.368, 0.336], { intake: 'cold-air' }],
];

test('brawlerV8: every big part is there, in its place and on its side', () => {
  const { id, F } = CARS.find((c) => c.id === 'brawlerV8'), near = (a, b) => a.every((v, c) => Math.abs(v - b[c]) < 0.03);
  for (const [turbo, intake] of FITTINGS) {
    const pieces = piecesOf(id, F, turbo, intake);
    for (const [name, surface, mid, size, on = {}] of BRAWLER) {
      const fits = (on.turbo ?? turbo) === turbo && (on.intake ?? intake) === intake, same = pieces.filter((p) => p.surface === surface && near(p.size, size));
      for (const s of on.pair ? [1, -1] : [1]) {
        const place = [mid[0] * s, mid[1], mid[2]], what = `turbo ${turbo} ${intake}: ${name} at ${place}`;
        const hit = same.some((p) => near(p.mid, place));
        // A name with several entries differs by fitting: those may lie closer together than the allowance.
        if (fits || !BRAWLER.some((o) => o[0] === name && o[2] !== mid)) assert.equal(hit, fits, `${what} ${fits ? 'missing' : 'belongs to another fitting'}; alike: ${same.map((p) => `[${p.mid.map((v) => v.toFixed(3))}]`).join(' ')}`);
      }
    }
  }
});

test('brawlerV8: eight ribs on the intake, close under the lid, the brace behind and clear of it', () => {
  const { id, F } = CARS.find((c) => c.id === 'brawlerV8'), pieces = piecesOf(id, F, false, 'stock');
  const intake = pieces.filter((p) => p.surface === 'satin').sort((a, b) => b.points.length - a.points.length)[0], brace = pieces.filter((p) => p.surface === 'steel').sort((a, b) => b.size[0] - a.size[0])[0];
  // Outline of its top along the middle: a rib counts when it falls away by 4 mm behind its crest.
  const ridge = new Map();
  for (const [x, y, z] of intake.points) if (Math.abs(x) < 0.02) { const k = Math.round(z * 250); ridge.set(k, Math.max(ridge.get(k) ?? 0, y)); }
  let ribs = 0, last = 0, up = true;
  for (const [, y] of [...ridge].sort((a, b) => a[0] - b[0])) {
    if (up ? y > last : y < last) last = y;
    else if (Math.abs(y - last) > 0.004) { if (up) ribs++; up = !up; last = y; }
  }
  assert.equal(ribs, 8);
  const gap = Math.min(...intake.points.map(([x, y, z]) => F.roof(x, z) - y));
  assert.ok(gap > 0 && gap < 0.03, `${gap} m under the lid`);
  assert.ok(Math.max(...brace.points.filter(([x]) => Math.abs(x) < 0.2).map((p) => p[2])) < intake.lo[2], 'the brace runs behind the intake');
  let apart = 9;
  for (const a of brace.points) for (const b of intake.points) if (Math.abs(a[2] - b[2]) < apart) apart = Math.min(apart, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
  assert.ok(apart > 0.01, `brace ${apart} m from the intake`);
});

test('brawlerV8: four coils on each bank, a lead from each of them down to its plug', () => {
  const { id, F } = CARS.find((c) => c.id === 'brawlerV8');
  for (const [turbo, intake] of FITTINGS) {
    const pieces = piecesOf(id, F, turbo, intake), dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), like = (surface, size) => pieces.filter((p) => p.surface === surface && p.size.every((v, c) => Math.abs(v - size[c]) < 0.01));
    const leads = like('accent', [0.092, 0.169, 0.031]), coils = like('gloss', [0.049, 0.053, 0.07]), boots = pieces.filter((p) => p.surface === 'accent' && Math.max(...p.size) < 0.045);
    for (const s of [1, -1]) {
      const [L, C] = [leads, coils].map((all) => all.filter((p) => p.mid[0] * s > 0).sort((a, b) => a.mid[2] - b.mid[2])), what = `turbo ${turbo} ${intake}, side ${s}`;
      assert.deepEqual([L.length, C.length], [4, 4], `${what}: leads, coils`);
      L.forEach((lead, i) => {
        const high = lead.points.reduce((a, b) => (b[1] > a[1] ? b : a)), low = lead.points.reduce((a, b) => (b[1] < a[1] ? b : a));
        assert.ok(dist(high, C[i].mid) < 0.05, `${what}: lead ${i} starts ${dist(high, C[i].mid)} m from its coil`);
        for (const [end, name] of [[high, 'coil'], [low, 'plug']]) assert.ok(boots.some((b) => dist(b.mid, end) < 0.025), `${what}: lead ${i} has no boot at the ${name}`);
        if (i) assert.ok(Math.abs(lead.mid[2] - L[i - 1].mid[2] - 0.112) < 0.005, `${what}: lead ${i} is off its cylinder`);
      });
    }
  }
});

test('brawlerV8: the name on the brace is read from in front of the car', () => {
  const { id, F } = CARS.find((c) => c.id === 'brawlerV8');
  const [label, ...more] = piecesOf(id, F, false, 'stock').filter((p) => p.surface === 'label' && Math.hypot(p.mid[0], p.mid[1] - 0.922, p.mid[2] - 0.999) < 0.03);
  assert.ok(label && !more.length, 'one label on the brace');
  for (let t = 0; t < label.points.length; t += 3) {
    const [a, b, c] = label.points.slice(t, t + 3), e = b.map((v, k) => v - a[k]), f = c.map((v, k) => v - a[k]);
    // Ways the picture runs: to its right (u) and to its top (v). Who stands in front of the car has +x on the right.
    const det = e[3] * f[4] - e[4] * f[3], right = [0, 1, 2].map((k) => (e[k] * f[4] - f[k] * e[4]) / det), high = [0, 1, 2].map((k) => (f[k] * e[3] - e[k] * f[3]) / det);
    assert.ok(right[0] > 0 && Math.abs(right[1]) + Math.abs(right[2]) < 0.05 * right[0], `the line runs along ${right}`);
    assert.ok(high[1] > 0 && high[2] < 0, `the letters stand along ${high}`);
    const face = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    assert.ok(face[1] > 0 && face[2] > 0, `it faces ${face}`);
  }
});

/** Big parts of the Valkor's bay, listed as those of the Brawler. */
const VALKOR = [
  ['head', 'cast', [-0.075, 0.732, 1.369], [0.34, 0.196, 0.628]],
  ['ribbed intake', 'plastic', [0.19, 0.735, 1.364], [0.205, 0.314, 0.574]],
  ['bars of the V', 'blackSteel', [0.314, 0.855, 1.612], [0.59, 0.059, 0.418], { pair: true }],
  ['rear cover', 'trim', [-0.07, 0.879, 1.154], [0.408, 0.15, 0.222]],
  ['front cover, whole', 'trim', [-0.075, 0.837, 1.526], [0.428, 0.176, 0.456], { turbo: false }],
  ['front cover, half', 'trim', [-0.012, 0.837, 1.526], [0.301, 0.176, 0.456], { turbo: true }],
  ['panel over the radiator', 'trim', [0, 0.781, 1.907], [1.335, 0.148, 0.336]],
  ['seal behind the engine', 'rubber', [0, 0.939, 1.145], [1.221, 0.07, 0.222]],
  ['coolant tank', 'plastic', [-0.43, 0.797, 1.395], [0.146, 0.156, 0.145], { turbo: false }],
  ['air boxes', 'plastic', [0.481, 0.739, 1.578], [0.265, 0.183, 0.296], { pair: true, turbo: false, intake: 'stock' }],
  ['air box, left', 'plastic', [0.481, 0.739, 1.578], [0.265, 0.183, 0.296], { intake: 'stock' }],
  ['ribbed hoses', 'rubber', [0.189, 0.658, 1.709], [0.402, 0.176, 0.2], { pair: true, turbo: false, intake: 'stock' }],
  ['open filters', 'filter', [0.405, 0.706, 1.642], [0.149, 0.132, 0.151], { pair: true, turbo: false, intake: 'cold-air' }],
  ['open filter, left', 'filter', [0.445, 0.706, 1.646], [0.144, 0.132, 0.148], { turbo: true, intake: 'cold-air' }],
  ['open filter, right', 'filter', [-0.585, 0.699, 1.795], [0.14, 0.12, 0.139], { turbo: true, intake: 'cold-air' }],
  ['charge pipe to the throttle', 'accent', [-0.035, 0.555, 1.792], [0.526, 0.398, 0.201], { turbo: true }],
];

test('valkor: every big part is there in its fitting, in its place and on its side', () => {
  const { id, F } = CARS.find((c) => c.id === 'valkor'), near = (a, b) => a.every((v, c) => Math.abs(v - b[c]) < 0.03);
  for (const [turbo, intake] of FITTINGS) {
    const pieces = piecesOf(id, F, turbo, intake);
    for (const [name, surface, mid, size, on = {}] of VALKOR) {
      if ((on.turbo ?? turbo) !== turbo || (on.intake ?? intake) !== intake) continue;
      for (const s of on.pair ? [1, -1] : [1]) assert.ok(pieces.some((p) => p.surface === surface && near(p.size, size) && near(p.mid, [mid[0] * s, mid[1], mid[2]])), `turbo ${turbo} ${intake}: ${name}, side ${s}, missing`);
    }
    const count = (surface, least) => pieces.filter((p) => p.surface === surface && Math.min(...p.size) > least).length;
    assert.equal(count('filter', 0.1), intake === 'cold-air' ? 2 : 0, 'open filters');
    assert.equal(count('hot', 0.05) > 1, turbo, 'big turbines');
  }
});

test('valkor: the name lies in relief on the cover and reads from the nose to the windscreen', () => {
  const { id, F } = CARS.find((c) => c.id === 'valkor');
  for (const [turbo, intake] of FITTINGS) {
    // V, A with its bar, L, K in two parts, O, R: the first letter is the nearest to the nose.
    const parts = piecesOf(id, F, turbo, intake).filter((p) => p.surface === 'satin').sort((a, b) => b.mid[2] - a.mid[2]);
    assert.equal(parts.length, 8);
    assert.ok(parts[0].mid[2] - parts[7].mid[2] > 0.17 && parts.every((p) => Math.abs(p.mid[0] + 0.03) < 0.02), 'one line along the car');
    // The tip of the V is its foot: who stands in front of the car sees the tops of the letters on the left (-x).
    const V = parts[0], tip = V.points.filter((p) => p[0] > V.hi[0] - 0.002).map((p) => p[2]), open = V.points.filter((p) => p[0] < V.lo[0] + 0.002).map((p) => p[2]);
    assert.ok(Math.max(...open) - Math.min(...open) > 2 * (Math.max(...tip) - Math.min(...tip)));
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

test('the Kaido and the Brawler need the wide core: their bays reach the sides of the dark core', () => { for (const id of ['kaido86', 'brawlerV8']) assert.equal(ENGINES[id].wideCore, true, id); });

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
