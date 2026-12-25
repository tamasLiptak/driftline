// The cabin (js/car/cockpit.js and its parts): shared materials, baked shade, mirror glass, what the wheel must keep, budgets.
import './helpers/three.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

/** Canvas that draws nothing but keeps what is written on it and where: texts, [string, x, y] in pixels. */
function paper() {
  const texts = [], kept = [];
  let [x0, y0, k0] = [0, 0, 1];
  const own = {
    measureText: () => ({ width: 10 }), [Symbol.toPrimitive]: () => 0,
    save: () => { kept.push([x0, y0, k0]); }, restore: () => { [x0, y0, k0] = kept.pop() ?? [x0, y0, k0]; },
    translate: (x, y) => { x0 += x * k0; y0 += y * k0; }, scale: (k) => { k0 *= k; },
    fillText: (s, x, y) => { texts.push([String(s), x0 + x * k0, y0 + y * k0]); },
  };
  const ctx = new Proxy(function () {}, { get: (t, k) => own[k] ?? ctx, set: () => true, apply: () => ctx });
  return { width: 0, height: 0, getContext: () => ctx, style: {}, texts };
}
globalThis.document ??= { createElement: paper };

const THREE = await import('three');
const { buildModel } = await import('../js/car/model.js');
const { createCockpit } = await import('../js/car/cockpit.js');
const { cabinSurface, metricUv, STITCH } = await import('../js/car/interiorTextures.js');
const { cabinLight } = await import('../js/car/cabinMaterial.js');
const { bakeShade } = await import('../js/car/cabinShade.js');
const { seamLine, skinAbove, visorPlace } = await import('../js/car/cockpitParts.js');
const { mirrorsSurroundings } = await import('../js/car/carCube.js');
const { DESIGNS } = await import('../js/car/designs.js');
const { CAR_SPECS } = await import('../js/physics/specs.js');
const { defaultBuild, PAINTS } = await import('../js/car/build.js');
const { WHEEL_RATIO } = await import('../js/car/steeringHands.js');

const IDS = ['raijinGt', 'kaido86', 'brawlerV8', 'valkor'];
const cars = Object.fromEntries(IDS.map((id) => {
  const b = defaultBuild(id), model = buildModel(CAR_SPECS[id], PAINTS[b.paint].hex, b.livery, b), cockpit = createCockpit(model.seat, CAR_SPECS[id]);
  cockpit.group.updateMatrixWorld(true);
  const meshes = [];
  cockpit.group.traverse((o) => { if (o.isMesh && o.geometry.attributes.position) meshes.push(o); });
  return [id, { seat: model.seat, model, cockpit, meshes }];
}));
const cabinMeshes = (id) => cars[id].meshes.filter((m) => m.material.userData.cabin);
/** Box around the uv of a geometry. */
const uvBox = (g) => { const a = g.attributes.uv, box = new THREE.Box2(), p = new THREE.Vector2(); for (let i = 0; i < a.count; i++) box.expandByPoint(p.fromBufferAttribute(a, i)); return box; };
const KINDS = ['leather', 'suede', 'cloth', 'carpet', 'plastic', 'gloss', 'metal', 'chrome', 'paint', 'stitch', 'carbon', 'check'];

test('all cabin surfaces share one program: same key, same pictures in use, same switches', () => {
  const light = cabinLight(cars.raijinGt.seat);
  const shape = (m) => JSON.stringify([m.type, m.customProgramCacheKey(), !!m.map, !!m.normalMap, !!m.roughnessMap, !!m.emissiveMap, m.transparent, m.side, m.defines, m.vertexColors]);
  assert.equal(new Set(KINDS.map((k) => shape(cabinSurface(light, k)))).size, 1);
  for (const id of IDS) assert.ok(new Set(cabinMeshes(id).map((m) => `${shape(m.material)}${!!m.isSkinnedMesh}`)).size <= 2, `${id}: only the skinned gloves differ`);
});

test('the picture of the world around the car is not put on surfaces inside of it', () => {
  for (const id of IDS) for (const m of cabinMeshes(id)) assert.ok(!mirrorsSurroundings(m.material));
});

test('a cabin without photos has a stand-in in both pictures of every surface', () => {
  for (const id of IDS) for (const { material: m } of cabinMeshes(id)) {
    assert.ok(m.map?.isTexture && m.normalMap?.isTexture);
    const u = m.userData.cabin;
    assert.ok([...u.uRelief.value, ...u.uSurface.value, ...u.uTile.value].every(Number.isFinite));
    assert.ok(u.uRelief.value.y > 0, 'the mean of the picture is divided by');
  }
});

test('mirrorGlass: one in every car, uv 0..1 over the glass, u runs to the right of the driver, it faces the seat', () => {
  for (const id of IDS) {
    const found = cars[id].meshes.filter((m) => m.name === 'mirrorGlass');
    assert.equal(found.length, 1, id);
    const { position: p, uv, normal } = found[0].geometry.attributes, box = uvBox(found[0].geometry);
    for (const [v, want] of [[box.min.x, 0], [box.min.y, 0], [box.max.x, 1], [box.max.y, 1]]) assert.ok(Math.abs(v - want) < 1e-5);
    let right = 0, left = 0;
    for (let i = 0; i < p.count; i++) { if (uv.getX(i) > 0.95) right = p.getX(i); if (uv.getX(i) < 0.05) left = p.getX(i); }
    assert.ok(right < left, 'body space has +x on the left');
    assert.ok(Math.abs(right - left) < 0.235, 'slim enough for the road');
    const toEye = cars[id].seat.eye.clone().sub(new THREE.Vector3().fromBufferAttribute(p, 0));
    assert.ok(toEye.dot(new THREE.Vector3().fromBufferAttribute(normal, 0)) > 0);
  }
});

test('the hands still find the same rim: radius 0.17 m, tube 0.0175 m', () => {
  for (const id of IDS) {
    // The rim is the only part of the wheel whose outline is a full ring of rim radius plus tube.
    const rims = cars[id].meshes.filter((m) => { m.geometry.computeBoundingBox(); const { min, max } = m.geometry.boundingBox; return m.parent !== cars[id].cockpit.group && max.x > 0.18 && max.x < 0.195 && min.x < -0.18 && max.z < 0.03; });
    assert.ok(rims.length >= 1, id);
    const { max, min } = rims[0].geometry.boundingBox;
    assert.ok(Math.abs(max.x - 0.1875) < 0.004, `${id}: ${max.x}`);
    assert.ok(Math.abs(max.z - 0.0175) < 0.003 && Math.abs(min.z + 0.0175) < 0.003, `${id}: ${min.z} ${max.z}`);
  }
});

test('the steering wheel turns free of the dash: 15 mm of air at every angle, however hard it shakes', () => {
  const HUB = 0.037, SHAKE = 0.003, STEP = 0.002, R = 0.21, NEAR = 0.03, box = new THREE.Box3(new THREE.Vector3(-R, -R, -0.03), new THREE.Vector3(R, R, 0.12)); // m: the boss on its column; most of driverMotion.js
  const bad = [];
  for (const id of IDS) {
    const { meshes } = cars[id], spin = meshes.find((m) => m.name === 'wheel rim').parent, toMount = spin.parent.matrixWorld.clone().invert();
    // The wheel turns by more than half a turn to both sides, so whatever stands at the same distance from its axis meets: angles need no steps.
    assert.ok(CAR_SPECS[id].maxSteer * WHEEL_RATIO > Math.PI, id);
    const turning = new Map(), still = new Map(), tri = [0, 0, 0].map(() => new THREE.Vector3()), around = new THREE.Box3(), p = new THREE.Vector3();
    for (const m of meshes) {
      if (m.isSkinnedMesh) continue; // the arms
      const { attributes: { position: a }, index } = m.geometry, M = toMount.clone().multiply(m.matrixWorld), cells = m.parent === spin ? turning : still, all = a.clone().applyMatrix4(M);
      for (let t = 0; t < (index ?? a).count; t += 3) {
        for (const k of [0, 1, 2]) tri[k].fromBufferAttribute(all, index ? index.getX(t + k) : t + k);
        if (!around.setFromPoints(tri).intersectsBox(box)) continue;
        const [A, B, C] = tri, n = Math.ceil(Math.max(A.distanceTo(B), B.distanceTo(C), C.distanceTo(A)) / STEP) || 1;
        for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
          p.copy(A).multiplyScalar(1 - (i + j) / n).addScaledVector(B, i / n).addScaledVector(C, j / n);
          const r = Math.hypot(p.x, p.y);
          if (r > HUB && r < R && p.z > box.min.z && p.z < box.max.z) cells.set(Math.round(r * 1000) * 1000 + Math.round(p.z * 1000) + 500, [r, p.z, m.name]);
        }
      }
    }
    let least = [NEAR];
    const others = [...still.values()], Q = Float64Array.from(others, (c) => c[0]), W = Float64Array.from(others, (c) => c[1]);
    for (const [r, z, name] of turning.values()) for (let i = 0; i < Q.length; i++) if ((r - Q[i]) ** 2 + (z - W[i]) ** 2 < least[0] ** 2) least = [Math.hypot(r - Q[i], z - W[i]), name, others[i][2] || 'a dial or a print', r];
    if (least[0] - SHAKE < 0.015) bad.push(`${id}: ${((least[0] - SHAKE) * 1000).toFixed(1)} mm between ${least[1]} and ${least[2]}, ${(least[3] * 1000).toFixed(0)} mm from the axis`);
  }
  assert.equal(bad.length, 0, bad.join('; '));
});

test('still parts carry baked shade: the foot well is darker than the top of the dash', () => {
  for (const id of IDS) {
    const { seat } = cars[id], low = [0, 0], high = [0, 0];
    for (const m of cabinMeshes(id)) {
      const a = m.geometry.attributes.aCabin, p = m.geometry.attributes.position, n = m.geometry.attributes.normal;
      if (!a) continue;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i), s = a.getX(i);
        if (y < seat.floor + 0.05 && p.getZ(i) > seat.dashRear) { low[0] += s; low[1]++; }
        if (y > seat.dashTop - 0.02 && y < seat.dashTop + 0.03 && n.getY(i) > 0.9 && p.getZ(i) > seat.dashRear + 0.1) { high[0] += s; high[1]++; }
      }
    }
    assert.ok(low[1] && high[1], id);
    assert.ok(low[0] / low[1] > high[0] / high[1] + 0.3, `${id}: ${low[0] / low[1]} against ${high[0] / high[1]}`);
  }
});

test('bakeShade: walls and a lid around a place take its light away, a lamp shines on what faces it', () => {
  const { seat } = cars.raijinGt, plate = () => new THREE.PlaneGeometry(0.1, 0.1).rotateX(-Math.PI / 2).translate(0, seat.dashTop, seat.seatZ);
  const open = plate(), shut = plate(), lit = plate();
  bakeShade(seat, [open]);
  const y0 = seat.dashTop - 0.1, y1 = seat.dashTop + 0.2, z = seat.seatZ;
  bakeShade(seat, [shut], { solids: [[-0.3, 0.3, y1, y1 + 0.05, z - 0.3, z + 0.3], ...[-0.3, 0.25].flatMap((d) => [[d, d + 0.05, y0, y1, z - 0.3, z + 0.3], [-0.3, 0.3, y0, y1, z + d, z + d + 0.05]])] });
  bakeShade(seat, [lit], { lamps: [[0, seat.dashTop + 0.05, seat.seatZ, 0.5]] });
  assert.ok(shut.attributes.aCabin.getX(0) > open.attributes.aCabin.getX(0) + 0.1);
  assert.equal(open.attributes.aCabin.getY(0), 0);
  assert.ok(lit.attributes.aCabin.getY(0) > 0);
});

test('the car keeps the light of its cabin when a cockpit comes and goes', () => {
  const light = cabinLight({ ...cars.raijinGt.seat }), car = new THREE.Group(), cockpit = new THREE.Group();
  light.bind(cockpit);
  assert.equal(light.uniforms.uBody.value, cockpit.matrixWorld);
  light.bind(car, true);
  light.bind(cockpit);
  assert.equal(light.uniforms.uBody.value, car.matrixWorld);
});

test('seamLine: stitches keep their length, a closed seam ends on a whole stitch, uv stays in its row', () => {
  const up = () => new THREE.Vector3(0, 1, 0);
  const straight = uvBox(seamLine([0, 0.1, 0.2, 0.3].map((x) => new THREE.Vector3(x, 0, 0)), up));
  assert.ok(Math.abs(straight.max.x - 0.3 / (STITCH.length * STITCH.tile)) < 1e-4);
  assert.ok(straight.min.y >= STITCH.single[0] - 1e-6 && straight.max.y <= STITCH.single[1] + 1e-6);
  const ring = uvBox(seamLine(Array.from({ length: 40 }, (_, i) => new THREE.Vector3(Math.cos(i / 20 * Math.PI), 0, Math.sin(i / 20 * Math.PI)).multiplyScalar(0.1)), up, { twin: true, closed: true }));
  assert.ok(Math.abs(ring.max.x - Math.round(ring.max.x)) < 1e-4);
  assert.ok(ring.min.y >= STITCH.double[0] - 1e-6);
});

test('metricUv: a pattern has the same scale on every side of a box', () => {
  const g = metricUv(new THREE.BoxGeometry(0.2, 0.4, 0.6), 10), size = uvBox(g).getSize(new THREE.Vector2());
  assert.ok(Math.abs(size.x - 6) < 1e-5 && Math.abs(size.y - 6) < 1e-5);
});

test('the dash stays low under the line of sight, so the road is free', () => {
  for (const [id, limit] of [['raijinGt', -0.09], ['kaido86', -0.07], ['brawlerV8', -0.1], ['valkor', -0.12]]) {
    const { seat, meshes } = cars[id], v = new THREE.Vector3(), up = new THREE.Vector3();
    let top = -9;
    for (const m of meshes) {
      if (m.isSkinnedMesh || m.material.transparent) continue;
      const p = m.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        up.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
        if (up.z < seat.dashRear - 0.12 || Math.abs(up.x) > 0.5 || up.y > seat.header.y - 0.12) continue;
        top = Math.max(top, v.copy(up).sub(seat.eye).y / (up.z - seat.eye.z)); // slope of the line of sight over it
      }
    }
    assert.ok(top < limit, `${id}: ${top}`);
  }
});

/** Height of the car's outer skin over (x, z), read from the meshes of its body. */
function hull(model) {
  const S = 0.03, bins = new Map(), key = (i, k) => i * 1000 + k;
  model.group.updateMatrixWorld(true);
  model.group.traverse((o) => {
    if (!o.isMesh || !o.visible || !o.geometry.attributes.position) return;
    const p = o.geometry.attributes.position, idx = o.geometry.index, v = [0, 0, 0].map(() => new THREE.Vector3());
    for (let t = 0; t < idx.count; t += 3) {
      const T = v.flatMap((q, k) => q.fromBufferAttribute(p, idx.getX(t + k)).toArray()), xs = [T[0], T[3], T[6]], zs = [T[2], T[5], T[8]];
      for (let i = Math.floor(Math.min(...xs) / S); i <= Math.floor(Math.max(...xs) / S); i++) for (let k = Math.floor(Math.min(...zs) / S); k <= Math.floor(Math.max(...zs) / S); k++) { const n = key(i, k); if (!bins.has(n)) bins.set(n, []); bins.get(n).push(T); }
    }
  });
  return (x, z) => {
    let top = -Infinity;
    for (const [ax, ay, az, bx, by, bz, cx, cy, cz] of bins.get(key(Math.floor(x / S), Math.floor(z / S))) ?? []) {
      const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(det) < 1e-12) continue;
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det, w = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det;
      if (u >= -1e-6 && w >= -1e-6 && u + w <= 1 + 1e-6) top = Math.max(top, u * ay + w * by + (1 - u - w) * cy);
    }
    return top;
  };
}

test('no part of the cabin sticks out through roof, glass or body', () => {
  for (const id of IDS) {
    const { model, meshes, cockpit } = cars[id], above = hull(model), q = new THREE.Vector3(), bad = [];
    for (const m of meshes) {
      if (m.isSkinnedMesh) continue;
      const p = m.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        q.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
        const over = q.y - Math.max(...[-0.0007, 0.0007, 0.012].map((d) => above(q.x + d * (q.x < 0 ? -1 : 1), q.z + d * 0.7))); // beside the seam of two triangles, and beside the pinhole in the middle of the glass
        if (over > 0) bad.push([over, m.parent === cockpit.group ? 'free' : 'trim', ...q.toArray()]);
      }
    }
    bad.sort((a, b) => b[0] - a[0]);
    assert.equal(bad.length, 0, `${id}: ${bad.length} vertices, first ${bad[0]}`);
  }
});

test('sun visors hang at least 15 mm under roof and header, and not in front of the road', () => {
  for (const id of IDS) {
    const { model, seat } = cars[id], above = hull(model), open = DESIGNS[id].cabin.openings, guess = skinAbove(seat.cabin, open), v = visorPlace(seat, open);
    const tilt = (y, z) => (y - seat.eye.y) / (z - seat.eye.z), z1 = v.z + v.d / 2 * Math.cos(v.slope), y1 = v.y - 0.007 - v.d / 2 * Math.sin(v.slope);
    assert.ok(tilt(y1, z1) > tilt(seat.header.y, seat.header.z) * 0.97, `${id}: visor hangs into the view`);
    for (const a of [-0.5, 0, 0.5]) for (const b of [-0.5, 0, 0.5]) for (const h of [-0.007, 0.0095]) {
      const c = Math.cos(v.slope), s = Math.sin(v.slope), x = v.x + a * v.w, y = v.y + h * c - b * v.d * s, z = v.z + h * s + b * v.d * c;
      assert.ok(above(x, z) - y > 0.015, `${id}: ${above(x, z) - y}`);
      const wrong = guess(x, z) - above(x, z); // around the corners of a window it may be low, but not high
      assert.ok(wrong < 0.005 && wrong > -0.014, `${id}: skin ${above(x, z)} but ${guess(x, z)}`);
    }
  }
});

test('budget: draw calls and triangles of the cockpit', () => {
  for (const [id, calls, tris] of [['raijinGt', 40, 129500], ['kaido86', 35, 132500], ['brawlerV8', 35, 127000], ['valkor', 40, 130000]]) {
    const { meshes } = cars[id], sum = meshes.reduce((n, m) => n + (m.geometry.index ?? m.geometry.attributes.position).count / 3, 0);
    assert.ok(meshes.length <= calls, `${id}: ${meshes.length} meshes`);
    assert.ok(sum <= tris, `${id}: ${sum} triangles`);
    for (const m of meshes) for (const x of m.geometry.attributes.position.array) if (!Number.isFinite(x)) assert.fail(`${id}: broken vertex`);
  }
});

test('nothing of the body lies in the foot well above the carpet: it would flicker through the heel pad', () => {
  const ray = new THREE.Raycaster(), from = new THREE.Vector3(), down = new THREE.Vector3(0, -1, 0);
  for (const id of IDS) {
    const { seat, model } = cars[id], body = [], sides = new Map();
    model.group.updateMatrixWorld(true);
    model.group.traverse((o) => { if (o.isMesh) body.push(o); });
    for (const o of body) for (const m of [o.material].flat()) if (!sides.has(m)) { sides.set(m, m.side); m.side = THREE.DoubleSide; }
    for (const z of [0, 0.05, 0.1, 0.16]) {
      ray.set(from.set(0.342, seat.floor + 0.1, seat.dashRear + z), down);
      const top = ray.intersectObjects(body, false)[0]?.point.y ?? -1;
      assert.ok(top < seat.floor + 0.012, `${id}: body ${((top - seat.floor) * 1000).toFixed(1)} mm above the floor, the carpet lies at 17 mm`);
    }
    for (const [m, side] of sides) m.side = side;
  }
});

/**
 * What the driver sees over a window of the view: a small software picture, one entry per pixel, of the nearest mesh. The window
 * is given in slopes: u to the left, v up, both per metre ahead. Paint is left out where the game cuts it away for the driver's
 * seat (js/car/carView.js); the back faces of the pillars are the dark lining. `glass` pixels hold the distance of the window instead.
 */
function look(id, [u0, u1, v0, v1], W, H) {
  const { model, seat, meshes } = cars[id], near = new Float32Array(W * H), glass = new Float32Array(W * H), what = new Array(W * H).fill(null);
  const { open: o, cutaway: c, eye } = seat, p = [0, 0, 0].map(() => new THREE.Vector3()), named = new Map();
  const cut = ([x, y, z]) => (Math.abs(x) < o.x && y > o.y0 && y < o.y1 && z > o.z0 && z < o.z1 && Math.abs(x) + o.slant[0] * z < o.slant[1])
    || (Math.abs(x) < c.x && y > c.y0 && y < c.y1 && z > c.z0 && z < c.z1);
  model.group.updateMatrixWorld(true);
  const pillars = model.cabin.children.find((m) => m.material === model.paint);
  model.group.traverse((m) => { if (m.isMesh && m.geometry.attributes.position && !model.inner.children.includes(m)) named.set(m, m.material === model.paint ? 'paint' : m.material.transparent ? 'glass' : 'body'); });
  for (const m of meshes) if (!m.isSkinnedMesh && !m.material.transparent) named.set(m, 'cabin');
  for (const [m, kind] of named) {
    const a = m.geometry.attributes.position, idx = m.geometry.index;
    for (let t = 0; t < idx.count; t += 3) {
      p.forEach((q, k) => q.fromBufferAttribute(a, idx.getX(t + k)).applyMatrix4(m.matrixWorld).sub(eye));
      if (p.some((q) => q.z < 0.03)) continue;
      const [A, B, C] = p.map((q) => [(u1 - q.x / q.z) / (u1 - u0) * W - 0.5, (v1 - q.y / q.z) / (v1 - v0) * H - 0.5, 1 / q.z]), area = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
      if (kind === 'paint' && m !== pillars ? area > -1e-9 : Math.abs(area) < 1e-9) continue; // paint: only what looks at the driver
      const seen = kind === 'paint' && area > 0 ? 'lining' : kind;
      for (let y = Math.max(0, Math.ceil(Math.min(A[1], B[1], C[1]))); y <= Math.min(H - 1, Math.max(A[1], B[1], C[1])); y++) for (let x = Math.max(0, Math.ceil(Math.min(A[0], B[0], C[0]))); x <= Math.min(W - 1, Math.max(A[0], B[0], C[0])); x++) {
        const w1 = ((x - A[0]) * (C[1] - A[1]) - (y - A[1]) * (C[0] - A[0])) / area, w2 = ((B[0] - A[0]) * (y - A[1]) - (B[1] - A[1]) * (x - A[0])) / area;
        if (w1 < 0 || w2 < 0 || w1 + w2 > 1) continue;
        const inv = A[2] + (B[2] - A[2]) * w1 + (C[2] - A[2]) * w2, i = y * W + x;
        if (kind === 'glass') { glass[i] = Math.max(glass[i], inv); continue; }
        if (inv <= near[i]) continue;
        const z = 1 / inv, at = [eye.x + z * (u1 - (x + 0.5) / W * (u1 - u0)), eye.y + z * (v1 - (y + 0.5) / H * (v1 - v0)), eye.z + z];
        if (kind === 'paint' && cut(at)) continue;
        near[i] = inv; what[i] = [seen, at];
      }
    }
  }
  return { near, glass, what };
}

test('no body colour shows inside of the glass at the foot of the windscreen', () => {
  for (const id of IDS) {
    const { near, glass, what } = look(id, [-1.75, 0.9, -0.5, 0.02], 900, 180), bad = [];
    what.forEach((w, i) => { if (w?.[0] === 'paint' && near[i] > glass[i] + 1e-4) bad.push(w[1].map((v) => v.toFixed(3)).join(' ')); });
    assert.equal(bad.length, 0, `${id}: ${bad.length} pixels, ${bad[0]} to ${bad.at(-1)}`);
  }
});

/** How much body colour a camera outside sees through the glass around the dash: pixels of a small software picture, and where they are. */
function bodyColour(id, eye, W = 640, H = 400) {
  const { model, seat, meshes } = cars[id], { open: o } = seat, near = new Float32Array(W * H), glass = new Float32Array(W * H), paint = new Array(W * H).fill(null), named = [], cam = new THREE.PerspectiveCamera(30, W / H);
  cam.position.set(...eye); cam.lookAt(0, 0.95, 0.7); cam.updateMatrixWorld(true);
  const f = H / 2 / Math.tan(Math.PI / 12), w = [0, 0, 0].map(() => new THREE.Vector3()), q = new THREE.Vector3();
  const cut = ({ x, y, z }) => Math.abs(x) < o.x && y > o.y0 && y < o.y1 && z > o.z0 && z < o.z1 && Math.abs(x) + o.slant[0] * z < o.slant[1]; // as js/car/carPaint.js does it
  model.group.updateMatrixWorld(true);
  model.group.traverse((m) => { if (m.isMesh && m.geometry.attributes.position) named.push([m, m.material === model.paint ? 'paint' : m.material.transparent ? 'glass' : 'other']); });
  for (const m of meshes) if (!m.isSkinnedMesh && !m.material.transparent) named.push([m, 'other']);
  for (const [m, kind] of named) {
    const a = m.geometry.attributes.position, idx = m.geometry.index;
    for (let t = 0; t < idx.count; t += 3) {
      w.forEach((v, k) => v.fromBufferAttribute(a, idx.getX(t + k)).applyMatrix4(m.matrixWorld).applyMatrix4(cam.matrixWorldInverse));
      if (w.some((v) => v.z > -0.1)) continue;
      const [A, B, C] = w.map((v) => [W / 2 - f * v.x / v.z - 0.5, H / 2 + f * v.y / v.z - 0.5, -1 / v.z]), area = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
      if (Math.abs(area) < 1e-9 || (kind === 'paint' && area > 0)) continue; // paint: only what faces the camera
      for (let y = Math.max(0, Math.ceil(Math.min(A[1], B[1], C[1]))); y <= Math.min(H - 1, Math.max(A[1], B[1], C[1])); y++) for (let x = Math.max(0, Math.ceil(Math.min(A[0], B[0], C[0]))); x <= Math.min(W - 1, Math.max(A[0], B[0], C[0])); x++) {
        const w1 = ((x - A[0]) * (C[1] - A[1]) - (y - A[1]) * (C[0] - A[0])) / area, w2 = ((B[0] - A[0]) * (y - A[1]) - (B[1] - A[1]) * (x - A[0])) / area;
        if (w1 < 0 || w2 < 0 || w1 + w2 > 1) continue;
        const inv = A[2] + (B[2] - A[2]) * w1 + (C[2] - A[2]) * w2, i = y * W + x;
        if (kind === 'glass') { glass[i] = Math.max(glass[i], inv); continue; }
        if (inv <= near[i]) continue;
        if (kind === 'paint' && cut(q.set((x + 0.5 - W / 2) / f, (H / 2 - y - 0.5) / f, -1).divideScalar(inv).applyMatrix4(cam.matrixWorld))) continue;
        near[i] = inv; paint[i] = kind === 'paint' ? q.clone() : null;
      }
    }
  }
  return paint.filter((p, i) => p && glass[i] > near[i] + 1e-4 && p.z > seat.dashRear - 0.1 && p.y < seat.dashTop + 0.15);
}

test('seen from outside, no strip of body colour lies between the dash and the foot of the windscreen', () => {
  for (const id of IDS) for (const eye of [[1.6, 1.7, 3.2], [0, 1.9, 3.2], [0.5, 1.2, 3.6], [0.6, 2.6, 2.2]]) {
    const bad = bodyColour(id, eye), box = new THREE.Box3().setFromPoints(bad);
    if (process.env.SHOW) console.log(id, eye.join(' '), bad.length, bad.length ? [...box.min.toArray(), ...box.max.toArray()].map((v) => v.toFixed(3)).join(' ') : '');
    assert.ok(bad.length < 150, `${id} from ${eye}: ${bad.length} pixels, ${[...box.min.toArray(), ...box.max.toArray()].map((v) => v.toFixed(3)).join(' ')}`); // a sliver at the feet of the pillars stays
  }
});

test('the dash of the Kaido hides no more of the road than the plain one before it did', () => {
  const { what } = look('kaido86', [-1.1, 0.6, -0.33, 0.1], 1100, 420), covered = what.filter((w) => w?.[0] === 'cabin').length;
  assert.ok(covered <= 222700, `${covered} of 462000 pixels`); // 222683 before the extra dials came in
});

test('the dash of the Brawler hides no more of the road than the one before it did', () => {
  const { what } = look('brawlerV8', [-1.1, 0.6, -0.33, 0.1], 1100, 420), covered = what.filter((w) => w?.[0] === 'cabin').length;
  assert.ok(covered <= 209136, `${covered} of 462000 pixels`);
});

test('needles and bars of the dash move as fast at 30 as at 150 frames a second', () => {
  for (const id of IDS) {
    const { cockpit, meshes } = cars[id], lit = meshes.filter((m) => m.material.isMeshBasicMaterial), step = (seconds, rate, rpm, throttle) => { for (let i = 0; i < seconds * rate; i++) cockpit.update({ rpm, throttle, speed: 0, steer: 0, gear: 1 }, 1 / rate); };
    const read = () => lit.flatMap((m) => [m.quaternion.z, m.scale.x]);
    const run = (rate) => { step(20, rate, 0.1, 0); const rest = read(); step(0.2, rate, 0.6, 1); return [rest, read()]; };
    cockpit.setActive(true);
    const [rest, slow] = run(30), [, fast] = run(150);
    cockpit.setActive(false);
    assert.ok(slow.some((v, i) => Math.abs(v - rest[i]) > 0.05), `${id}: something moves`);
    slow.forEach((v, i) => assert.ok(Math.abs(v - fast[i]) < 0.01, `${id}: ${v.toFixed(3)} at 30, ${fast[i].toFixed(3)} at 150`));
  }
});

test('the three extra dials of the Kaido lie open to the eye, whole and inside the picture at a field of view of 80 degrees', () => {
  const { seat, meshes } = cars.kaido86, ray = new THREE.Raycaster(), solid = meshes.filter((m) => !m.isSkinnedMesh && !m.material.transparent), bad = [], seen = [0, 0, 0];
  for (const m of meshes) {
    const a = m.geometry.attributes.position, uv = m.geometry.attributes.uv;
    if (m.material.map?.repeat.x !== 0.5 || !uv) continue; // the printed parts (ownParts)
    for (let i = 0; i < a.count; i++) {
      const k = Math.floor(uv.getX(i) * 512 / 160), v = (1 - uv.getY(i)) * 448, p = new THREE.Vector3().fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld); // the dials on the picture of the cabin (DIAL)
      if (k > 2 || v < 287 || Math.abs(p.x) > 0.15 || p.y < seat.dashTop - 0.05) continue;
      const way = p.clone().sub(seat.eye), far = way.length(), side = Math.abs(way.x / way.z);
      seen[k]++;
      ray.set(seat.eye, way.normalize());
      const hit = ray.intersectObjects(solid, false)[0]; // its own ring stands 7 mm out
      if (hit && hit.distance < far - 0.012) bad.push(`dial ${k}: hidden at ${p.toArray().map((q) => q.toFixed(3))} by ${hit.object.material.color?.getHexString()} ${hit.point.toArray().map((q) => q.toFixed(3))}`);
      if (side > Math.tan(40 * Math.PI / 180) * 0.99) bad.push(`dial ${k}: outside of the picture, ${side.toFixed(3)}`);
    }
  }
  assert.ok(seen.every((n) => n >= 40), `points on the dials: ${seen}`);
  assert.equal(bad.length, 0, `${bad.length} of ${seen}: ${bad[0]} ... ${bad.at(-1)}`);
});

/** Gauges of the Brawler in body space: [name, middle, radius of what has to be seen, first angle and sweep of the scale]. */
function brawlerDials() {
  const { seat, cockpit, meshes } = cars.brawlerV8, faces = [];
  const gauge = cockpit.group.children.find((g) => g.isGroup && g.children.some((c) => c.material?.transparent && c.renderOrder === 6)); // the two big ones behind their glass
  for (const s of [1, -1]) faces.push([s > 0 ? 'revs' : 'speed', gauge.localToWorld(new THREE.Vector3(s * 0.07, 0, -0.001)), gauge.quaternion, 0.052]);
  for (const m of meshes) { // the small ones are printed discs: their middle is the mean of the points that lie on that part of the picture (DIAL)
    if (m.material.map?.repeat.x !== 0.5) continue;
    const a = m.geometry.attributes.position, uv = m.geometry.attributes.uv, box = [0, 1].map(() => new THREE.Box3()), p = new THREE.Vector3();
    for (let i = 0; i < a.count; i++) { const x = uv.getX(i) * 512, y = (1 - uv.getY(i)) * 352; if (y < 130 && x > 250) box[x < 381 ? 0 : 1].expandByPoint(p.fromBufferAttribute(a, i)); }
    box.forEach((b, k) => faces.push([['oil', 'water'][k], b.getCenter(new THREE.Vector3()), null, 0.026, b.getSize(new THREE.Vector3())]));
  }
  return { seat, meshes, faces };
}

test('the four dials of the Brawler lie in a row and open to the eye: no rim, brow or glove before their numbers, inside the picture at 80 degrees', () => {
  const { seat, meshes, faces } = brawlerDials(), ray = new THREE.Raycaster(), solid = meshes.filter((m) => !m.material.transparent), bad = [];
  assert.deepEqual(faces.map(([n]) => n), ['revs', 'speed', 'oil', 'water']);
  const [revs, speed, oil, water] = faces.map(([, p]) => p);
  assert.ok(oil.x > revs.x + 0.1 && revs.x > speed.x + 0.1 && speed.x > water.x + 0.1, 'oil, revs, speed, water from left to right');
  for (const m of meshes) if (m.isSkinnedMesh) m.computeBoundingSphere();
  for (const [name, mid, turn, r, size] of faces) {
    if (size) assert.ok(size.x > 0.04 && size.y > 0.045, `${name}: ${size.toArray()}`);
    for (let k = 0; k <= 16; k++) for (const share of k % 15 < 2 ? [0, 0.66] : [0, 0.66, 0.86]) { // the numbers from 7:30 to 4:30, the scale but for its two ends: boss and buttons of the wheel reach them
      const a = Math.PI * (0.75 + 1.5 * k / 16), p = new THREE.Vector3(-Math.cos(a) * r * share, -Math.sin(a) * r * share, 0);
      if (turn) p.applyQuaternion(turn);
      p.add(mid);
      const way = p.clone().sub(seat.eye), far = way.length(), side = Math.abs(way.x / way.z);
      ray.set(seat.eye, way.normalize());
      const hit = ray.intersectObjects(solid, false)[0];
      if (hit && hit.distance < far - 0.012) bad.push(`${name} at ${k}/16, ${share}: hidden by ${hit.object.isSkinnedMesh ? 'a glove' : hit.object.material.color?.getHexString()} ${hit.point.toArray().map((q) => q.toFixed(3))}`);
      if (side > Math.tan(40 * Math.PI / 180) * 0.99) bad.push(`${name}: outside of the picture, ${side.toFixed(3)}`);
    }
  }
  assert.equal(bad.length, 0, `${bad.length}: ${bad.join('; ')}`);
});

/**
 * What stands where in the Brawler: [part, the way one looks at it, the place where the look must end, mesh, what is printed there].
 * Ways: 'eye' from the driver's eye, else the direction of a look that begins 50 mm before the place. Places are measured from the edge
 * of the dash (D), the top of the console (C) or the floor under the dash (F). Printed: the nearest word, or the piece of the picture.
 */
const PLACES = [
  ...[0.43, 0.33, 0.235].map((x) => [`pedal at ${x}`, [0, -0.3, 1], ['F', x, 0.13, 0.336], 'metal']),
  ['lower spoke', 'eye', ['D', 0.354, -0.147, -0.061], 'wheel spoke'], ['left spoke', 'eye', ['D', 0.402, -0.095, -0.082], 'wheel spoke'], ['right spoke', 'eye', ['D', 0.278, -0.095, -0.082], 'wheel spoke'],
  ['face of the revs', 'eye', ['D', 0.41, -0.069, -0.023], '', 'x1000 rpm'], ['face of the speed', 'eye', ['D', 0.27, -0.04, -0.018], '', 'km/h'],
  ['oil dial', 'eye', ['D', 0.552, -0.009, -0.053], '', 'OIL'], ['water dial', 'eye', ['D', 0.128, -0.009, -0.053], '', 'WATER'],
  ['screen, its page', [0, 0, 1], ['D', 0.022, -0.146, -0.013], '', [0, 0, 248, 116]], ['screen, its middle', [0, 0, 1], ['D', 0.032, -0.183, -0.015], '', 'ANGLE'],
  ['left knob of the screen', [0, 0, 1], ['D', 0.079, -0.159, -0.016], 'metal'], ['right knob of the screen', [0, 0, 1], ['D', -0.075, -0.159, -0.044], 'metal'],
  ...['TEMP', 'FAN', 'AIR'].flatMap((name, k) => [[`scale ${name}`, [0, 0, 1], ['D', 0.0665 - k * 0.0625, -0.25, -0.0125 - k * 0.0114], '', name], [`knob ${name}`, [0, 0, 1], ['D', 0.0665 - k * 0.0625, -0.229, -0.027 - k * 0.0114], 'metal']]),
  ['starter', [0, 0, 1], ['D', 0.079, -0.281, -0.024], '', 'START'], ...['PUMP', 'FAN', 'LINE'].map((name, k) => [`switch ${name}`, [0, 0, 1], ['D', 0.04 - k * 0.0346, -0.268, -0.023 - k * 0.0062], '', name]), ['guard of the last switch', [0, 0, 1], ['D', -0.064, -0.277, -0.057], 'accent'],
  ...[1, -1].flatMap((s) => [
    [`middle vent ${s}`, [0, 0, 1], ['D', 0.001 + s * 0.05, -0.096, -0.014 + s * 0.009], 'metal'], [`outer vent ${s}`, [0, 0, 1], ['D', s * 0.664, -0.094, -0.02], 'metal'],
    [`stalk ${s}`, [0, 1, 0], ['D', 0.34 + s * 0.135, -0.118, -0.0125], 'dark'],
    [`door pull ${s}`, [s, 0, 0], ['C', s * 0.703, 0.147, 0.36], 'metal'], [`door opener ${s}`, [s, 0, 0], ['C', s * 0.725, 0.155, 0.53], 'metal'], [`blade on the door ${s}`, [s, 0, 0], ['C', s * 0.739, 0.091, 0.1], 'metal'],
    [`door pocket ${s}`, [s, 0, 0], ['F', s * 0.699, 0.096, -0.643], 'dash'], [`speaker ${s}`, [s, 0, 0], ['F', s * 0.7194, 0.101, -0.065], 'dark'], [`ring of the speaker ${s}`, [s, 0, 0], ['F', s * 0.72, 0.175, -0.065], 'metal'],
  ]),
  ['switch of the lamps', [0, 0, 1], ['D', 0.532, -0.088, -0.01], 'dark'], ['print around it', [0, 0, 1], ['D', 0.551, -0.088, 0.002], '', [322, 172, 84, 84]],
  ['glove lid', [0, 0, 1], ['D', -0.5, -0.166, -0.019], 'dash'], ['its seam', [0, 0, 1], ['D', -0.5, -0.191, -0.017], 'seam'], ['its pull', [0, 0, 1], ['D', -0.25, -0.147, -0.022], 'metal'], ['plate above it', [0, 0, 1], ['D', -0.4, -0.088, 0.004], 'metal'],
  ['arm rest', [0, -1, 0], ['C', 0, 0.053, 0.05], 'dash'], ['its seam', [0, -1, 0], ['C', 0.066, 0.051, 0.05], 'seam'], ['front cup', [0, -1, 0], ['C', 0.005, -0.037, 0.386], 'black'], ['rear cup', [0, -1, 0], ['C', 0.005, -0.037, 0.312], 'black'],
  ['plate of the console', [0, -1, 0], ['C', 0.05, 0, 0.34], 'metal'], ['left key', [0, -1, 0], ['C', 0.048, 0.006, 0.498], '', [458, 172, 48, 48]], ['right key', [0, -1, 0], ['C', 0.005, 0.006, 0.498], '', [410, 172, 48, 48]],
  ['gear lever', [0, -1, 0], ['C', -0.045, 0.189, 0.567], 'metal'], ['its boot', [0, 0, 1], ['C', -0.028, 0.05, 0.56], 'suede'], ['frame of the boot', [0, -1, 0], ['C', -0.0785, 0.006, 0.6], 'metal'],
];

test('every part of the cabin of the Brawler stands in its place, with the right print on it', () => {
  const { seat, meshes } = cars.brawlerV8, { dashTop, dashRear, floor, seatZ, consoleH, eye } = seat, from = { D: [dashTop, dashRear], C: [floor + consoleH, seatZ], F: [floor, dashRear] };
  const solid = meshes.filter((m) => !m.isSkinnedMesh && !m.material.transparent), ray = new THREE.Raycaster(), bad = [];
  for (const [part, way, [edge, x, y, z], mesh, print] of PLACES) {
    const place = new THREE.Vector3(x, from[edge][0] + y, from[edge][1] + z);
    if (way === 'eye') ray.set(eye, place.clone().sub(eye).normalize()); else { const d = new THREE.Vector3(...way).normalize(); ray.set(place.clone().addScaledVector(d, -0.05), d); }
    const hit = ray.intersectObjects(solid, false)[0], off = hit?.point.distanceTo(place);
    if (!(off < 0.005) || hit.object.name !== mesh) { bad.push(`${part}: ${hit ? `${hit.object.name || 'a print'} ${(off * 1000).toFixed(1)} mm off` : 'nothing'}`); continue; }
    if (!print) continue;
    const { image, repeat, offset } = hit.object.material.map, u = (hit.uv.x * repeat.x + offset.x) * image.width, v = (1 - hit.uv.y) * image.height;
    if (typeof print !== 'string') { const [a, b, w, h] = print; if (u < a || u > a + w || v < b || v > b + h) bad.push(`${part}: shows ${u.toFixed()}, ${v.toFixed()} of the picture`); continue; }
    const near = image.texts.reduce((p, q) => (Math.hypot(q[1] - u, q[2] - v) < Math.hypot(p[1] - u, p[2] - v) ? q : p))[0];
    if (near !== print) bad.push(`${part}: shows ${near}`);
  }
  assert.equal(bad.length, 0, bad.join('; '));
});

test('the seats of the Brawler: rolls across the back, posts of the head rest beside the belts', () => {
  const { model, seat } = cars.brawlerV8, parts = model.cabin.children, from = parts.findIndex((m) => m.name === 'interior'), [cover, cloth, piping] = parts.slice(from, from + 3), ray = new THREE.Raycaster(), p = new THREE.Vector3();
  model.group.updateMatrixWorld(true);
  for (const x of [0.35, -0.35]) {
    // Straight at the middle of the back: how far the cloth stands before a line through its neighbours 35 mm above and below.
    const dir = new THREE.Vector3(0, -Math.sin(0.31), -Math.cos(0.31)), up = new THREE.Vector3(0, Math.cos(0.31), -Math.sin(0.31)), foot = new THREE.Vector3(x, seat.floor + 0.12, seat.seatZ + 0.015).addScaledVector(dir, -0.4);
    const far = Array.from({ length: 90 }, (_, i) => { ray.set(p.copy(foot).addScaledVector(up, 0.1 + 0.004 * i), dir); return ray.intersectObject(cloth, false)[0]?.distance ?? NaN; });
    const crests = far.filter((d, i) => i > 0 && i < 89 && d < far[i - 1] && d <= far[i + 1] && (far[i - 8] - d > 0.002 || far[i + 8] - d > 0.002)).length;
    assert.ok(crests >= 5, `${crests} rolls on the seat at ${x}`);
    // Between the top of the back and the head rest: the posts and their sleeves, and the shoulder straps.
    const reach = (mesh, zone) => { const a = mesh.geometry.attributes.position, d = []; for (let i = 0; i < a.count; i++) { p.fromBufferAttribute(a, i); if (Math.abs(p.x - x) < 0.2 && zone(p)) d.push(Math.abs(p.x - x)); } return d; };
    const top = seat.floor + 0.12 + 0.58 * Math.cos(0.31), high = (q) => q.y > top - 0.001 && q.y < top + 0.03 && q.z < seat.seatZ - 0.1 && q.z > seat.seatZ - 0.26;
    const post = reach(cover, high).filter((d) => d < 0.09), strap = reach(piping, high);
    assert.ok(post.length > 8 && strap.length > 8, `${post.length} points of the posts, ${strap.length} of the straps`);
    assert.ok(Math.min(...strap) - Math.max(...post) > 0.004, `posts reach ${Math.max(...post).toFixed(3)} m out, the straps begin at ${Math.min(...strap).toFixed(3)}`);
  }
});

test('the display of the Valkor: one glass over dials and map, what matters on it lies open to the eye, and it glows by itself', async () => {
  const { SCREEN, SCREEN_LAYOUT: L } = await import('../js/car/cockpitModern.js'), { seat, meshes } = cars.valkor, ray = new THREE.Raycaster(), solid = meshes.filter((m) => !m.material.transparent), bad = [];
  const faces = meshes.filter((m) => m.material.isMeshBasicMaterial && m.material.map?.image.width === L.w * 2);
  assert.equal(faces.length, 1);
  const [face] = faces, { uv, normal } = face.geometry.attributes, box = uvBox(face.geometry);
  assert.ok(box.min.x < 1e-6 && box.max.x > 1 - 1e-6 && box.min.y < 1e-6 && box.max.y > 1 - 1e-6 && uv.count === normal.count);
  for (const m of meshes) if (m.isSkinnedMesh) m.computeBoundingSphere();
  // [name, x and y in units of the layout]: gear, shift lights, digits of the speed, the hub of the revs, the map right of the rim and the drift page.
  const on = [['gear', L.gear.x, L.gear.y], ...[-4.5, 4.5].map((k) => ['shift lights', L.lights.x + k * L.lights.step, L.lights.y]), ...[-26, 0, 26].map((x) => ['speed', L.dials[1].x + x, L.dials[1].y]), ['revs', L.dials[0].x, L.dials[0].y], ...[730, 900, 1200].flatMap((x) => [20, 120, 235].map((y) => ['map and drift page', x, y]))];
  for (const [name, X, Y] of on) {
    const u = (X - L.x0) / L.w, v = 1 - (Y - L.y0) / L.h, x = SCREEN.left - u * (SCREEN.left - SCREEN.right), back = SCREEN.bend[1] * Math.max(0, SCREEN.bend[0] - x) ** 2;
    const p = face.localToWorld(new THREE.Vector3(x, (v - 0.5) * 2 * SCREEN.half, -back)), way = p.clone().sub(seat.eye), far = way.length(), hit = (ray.set(seat.eye, way.normalize()), ray.intersectObjects(solid, false)[0]);
    if (!hit || Math.abs(hit.distance - far) > 0.004) bad.push(`${name} at ${X}, ${Y}: ${hit ? `${hit.object.name || 'a glove'} ${((far - hit.distance) * 1000).toFixed()} mm before it` : 'nothing there'}`);
  }
  assert.equal(bad.length, 0, bad.join('; '));
});

test('the dash of the Valkor: nothing looks past it into the engine bay', () => {
  const { seat } = cars.valkor, { near, glass, what } = look('valkor', [-1.6, 0.9, -1.3, 0], 900, 460), yTop = seat.floor + seat.consoleH;
  const deep = what.filter((w, i) => w?.[0] === 'body' && near[i] > glass[i] + 1e-4 && w[1][1] > yTop && w[1][1] < seat.dashTop - 0.02 && w[1][2] > seat.dashRear + 0.1 && Math.abs(w[1][0]) < 0.7);
  assert.equal(deep.length, 0, `${deep.length} pixels, first ${deep[0]?.[1]}`);
});

test('the seats of the Valkor carry their head rests: one shell without posts, black leather on the orange', () => {
  const { model, seat } = cars.valkor, parts = model.cabin.children, [cover, orange] = parts.slice(parts.findIndex((m) => m.name === 'interior')), ray = new THREE.Raycaster(), back = new THREE.Vector3(0, -Math.sin(0.3), -Math.cos(0.3)), up = new THREE.Vector3(0, Math.cos(0.3), -Math.sin(0.3)), p = new THREE.Vector3();
  model.group.updateMatrixWorld(true);
  const first = (x, t) => { ray.set(p.set(x + 0.003, seat.floor + 0.12, seat.seatZ + 0.015).addScaledVector(up, 0.79 * t).addScaledVector(back, -0.35), back); return ray.intersectObjects([cover, orange], false)[0]?.object === orange ? 'orange' : 'black'; };
  for (const x of [0.35, -0.35]) {
    for (let t = 0.12; t < 0.99; t += 0.03) { first(x, t); assert.ok(ray.intersectObjects(parts, false)[0]?.distance < 0.42, `a gap in the seat at ${x}, ${t.toFixed(2)}`); } // the slot under the head rest has a dark ground
    assert.deepEqual([first(x, 0.4), first(x + 0.08, 0.4), first(x, 0.73), first(x, 0.9)], ['black', 'orange', 'black', 'orange']);
  }
});

test('the centre stack reaches the console without a gap', () => {
  for (const id of ['kaido86', 'brawlerV8']) {
    const { seat } = cars[id], { what } = look(id, [-1.2, 0.1, -1.4, -0.2], 520, 480), yTop = seat.floor + seat.consoleH;
    const deep = what.filter((w) => w && Math.abs(w[1][0]) < 0.1 && w[1][1] > yTop && w[1][1] < seat.dashTop - 0.05 && w[1][2] > seat.dashRear + 0.02);
    assert.equal(deep.length, 0, `${id}: ${deep.length} pixels look past the stack, first ${deep[0]?.[1]}`);
  }
});

for (const id of ['kaido86', 'brawlerV8', 'valkor']) test(`fingers fit around the rim of ${id}: 24 mm from its middle to the brow above it, 40 mm to everything else`, () => {
  const { cockpit, meshes } = cars[id], p = new THREE.Vector3();
  const wheel = meshes.find((m) => { m.geometry.computeBoundingBox(); const { min, max } = m.geometry.boundingBox; return m.parent !== cockpit.group && max.x > 0.18 && min.x < -0.18 && max.z < 0.03; }).parent;
  const turns = (m) => { for (let q = m; q; q = q.parent) if (q === wheel) return true; return false; }, back = wheel.matrixWorld.clone().invert(), least = { brow: [1], rest: [1] };
  for (const m of meshes) if (!m.isSkinnedMesh && !turns(m)) {
    const a = m.geometry.attributes.position, idx = m.geometry.index, to = new THREE.Matrix4().multiplyMatrices(back, m.matrixWorld);
    for (let t = 0; t < idx.count; t += 3) {
      const q = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(a, idx.getX(t + k)).applyMatrix4(to));
      if (Math.min(...q.map((v) => v.z)) > 0.06) continue;
      const n = Math.min(24, 1 + Math.ceil(Math.max(q[0].distanceTo(q[1]), q[1].distanceTo(q[2]), q[2].distanceTo(q[0])) / 0.008));
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
        p.set(0, 0, 0).addScaledVector(q[0], i / n).addScaledVector(q[1], j / n).addScaledVector(q[2], 1 - (i + j) / n);
        const d = Math.hypot(Math.hypot(p.x, p.y) - 0.17, p.z), part = p.y > 0.09 ? 'brow' : 'rest';
        if (d < least[part][0]) least[part] = [d, p.toArray().map((v) => v.toFixed(3)).join(' ')];
      }
    }
  }
  assert.ok(least.brow[0] >= 0.024 && least.rest[0] >= 0.04, JSON.stringify(least));
});
