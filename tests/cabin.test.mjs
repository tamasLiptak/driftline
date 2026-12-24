// The cabin (js/car/cockpit.js and its parts): shared materials, baked shade, mirror glass, what the wheel must keep, budgets.
import './helpers/three.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const ctx = new Proxy(function () {}, {
  get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === Symbol.toPrimitive ? () => 0 : ctx),
  set: () => true,
  apply: () => ctx,
});
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }) };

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

const IDS = ['raijinGt', 'kaido86', 'brawlerV8'];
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
  for (const [id, limit] of [['raijinGt', -0.09], ['kaido86', -0.07], ['brawlerV8', -0.1]]) {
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
  for (const [id, calls, tris] of [['raijinGt', 40, 129500], ['kaido86', 35, 132500], ['brawlerV8', 35, 152500]]) {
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
 * seat (js/car/carView.js), and its back faces are the lining. `glass` pixels hold the distance of the window instead.
 */
function look(id, [u0, u1, v0, v1], W, H) {
  const { model, seat, meshes } = cars[id], near = new Float32Array(W * H), glass = new Float32Array(W * H), what = new Array(W * H).fill(null);
  const { open: o, cutaway: c, eye } = seat, p = [0, 0, 0].map(() => new THREE.Vector3()), named = new Map();
  const cut = ([x, y, z]) => (Math.abs(x) < o.x && y > o.y0 && y < o.y1 && z > o.z0 && z < o.z1 && Math.abs(x) + o.slant[0] * z < o.slant[1])
    || (Math.abs(x) < c.x && y > c.y0 && y < c.y1 && z > c.z0 && z < c.z1);
  model.group.updateMatrixWorld(true);
  model.group.traverse((m) => { if (m.isMesh && m.geometry.attributes.position && !model.inner.children.includes(m)) named.set(m, m.material === model.paint ? 'paint' : m.material.transparent ? 'glass' : 'body'); });
  for (const m of meshes) if (!m.isSkinnedMesh && !m.material.transparent) named.set(m, 'cabin');
  for (const [m, kind] of named) {
    const a = m.geometry.attributes.position, idx = m.geometry.index;
    for (let t = 0; t < idx.count; t += 3) {
      p.forEach((q, k) => q.fromBufferAttribute(a, idx.getX(t + k)).applyMatrix4(m.matrixWorld).sub(eye));
      if (p.some((q) => q.z < 0.03)) continue;
      const [A, B, C] = p.map((q) => [(u1 - q.x / q.z) / (u1 - u0) * W - 0.5, (v1 - q.y / q.z) / (v1 - v0) * H - 0.5, 1 / q.z]), area = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
      if (kind === 'paint' ? area > -1e-9 : Math.abs(area) < 1e-9) continue; // paint: only what looks at the driver
      for (let y = Math.max(0, Math.ceil(Math.min(A[1], B[1], C[1]))); y <= Math.min(H - 1, Math.max(A[1], B[1], C[1])); y++) for (let x = Math.max(0, Math.ceil(Math.min(A[0], B[0], C[0]))); x <= Math.min(W - 1, Math.max(A[0], B[0], C[0])); x++) {
        const w1 = ((x - A[0]) * (C[1] - A[1]) - (y - A[1]) * (C[0] - A[0])) / area, w2 = ((B[0] - A[0]) * (y - A[1]) - (B[1] - A[1]) * (x - A[0])) / area;
        if (w1 < 0 || w2 < 0 || w1 + w2 > 1) continue;
        const inv = A[2] + (B[2] - A[2]) * w1 + (C[2] - A[2]) * w2, i = y * W + x;
        if (kind === 'glass') { glass[i] = Math.max(glass[i], inv); continue; }
        if (inv <= near[i]) continue;
        const z = 1 / inv, at = [eye.x + z * (u1 - (x + 0.5) / W * (u1 - u0)), eye.y + z * (v1 - (y + 0.5) / H * (v1 - v0)), eye.z + z];
        if (kind === 'paint' && cut(at)) continue;
        near[i] = inv; what[i] = [kind, at];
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

test('the dash of the Kaido hides no more of the road than the plain one before it did', () => {
  const { what } = look('kaido86', [-1.1, 0.6, -0.33, 0.1], 1100, 420), covered = what.filter((w) => w?.[0] === 'cabin').length;
  assert.ok(covered <= 222700, `${covered} of 462000 pixels`); // 222683 before the extra dials came in
});

test('needles and bars of the dash move as fast at 30 as at 150 frames a second', () => {
  for (const id of ['raijinGt', 'kaido86']) {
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

test('the centre stack of the Kaido reaches the console without a gap', () => {
  const { seat } = cars.kaido86, { what } = look('kaido86', [-1.2, 0.1, -1.4, -0.2], 520, 480), yTop = seat.floor + seat.consoleH;
  const deep = what.filter((w) => w && Math.abs(w[1][0]) < 0.1 && w[1][1] > yTop && w[1][1] < seat.dashTop - 0.05 && w[1][2] > seat.dashRear + 0.02);
  assert.equal(deep.length, 0, `${deep.length} pixels look past the stack, first ${deep[0]?.[1]}`);
});

test('fingers fit around the rim of the Kaido: 24 mm from its middle to the brow above it, 40 mm to everything else', () => {
  const { cockpit, meshes } = cars.kaido86, p = new THREE.Vector3();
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
