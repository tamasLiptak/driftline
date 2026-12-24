// The driver seen from outside (js/car/driverShape.js): interface, budget, closed skin, room in the seat and under the roof.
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
const { CAR_SPECS } = await import('../js/physics/specs.js');
const { createDriverMesh } = await import('../js/car/driverShape.js');

const CARS = ['raijinGt', 'kaido86', 'brawlerV8', 'valkor'];
const models = Object.fromEntries(CARS.map((id) => [id, buildModel(CAR_SPECS[id], '#ffffff', true)]));
const drivers = Object.fromEntries(CARS.map((id) => [id, createDriverMesh(id, models[id].seat)]));

const triangles = (d) => d.mesh.geometry.index.count / 3;
/** All vertices as drawn. */
function skin({ mesh }) {
  mesh.updateMatrixWorld(true);
  mesh.skeleton.update();
  const p = mesh.geometry.attributes.position;
  return Array.from({ length: p.count }, (_, i) => mesh.applyBoneTransform(i, new THREE.Vector3().fromBufferAttribute(p, i)));
}
/** Name of the bone that carries most of each vertex. */
const carriers = ({ mesh }) => { const { skinIndex: i, skinWeight: w, position } = mesh.geometry.attributes; return Array.from({ length: position.count }, (_, v) => mesh.skeleton.bones[w.getX(v) >= 0.5 ? i.getX(v) : i.getY(v)].name); };
/** Edges that are not used once in each direction; vertices in the same place count as one. */
function openEdges(points, index) {
  const ids = new Map(), at = points.map((v) => { const k = `${Math.round(v.x * 2e5)},${Math.round(v.y * 2e5)},${Math.round(v.z * 2e5)}`; if (!ids.has(k)) ids.set(k, ids.size); return ids.get(k); });
  const edges = new Map();
  for (let t = 0; t < index.count; t += 3) {
    const f = [0, 1, 2].map((k) => at[index.getX(t + k)]);
    if (f[0] === f[1] || f[1] === f[2] || f[0] === f[2]) continue;
    for (let k = 0; k < 3; k++) { const a = f[k], b = f[(k + 1) % 3], key = a < b ? `${a},${b}` : `${b},${a}`; edges.set(key, (edges.get(key) ?? 0) + (a < b ? 1 : -1)); }
  }
  return [...edges.values()].filter((n) => n !== 0).length;
}

test('the driver has the agreed interface', () => {
  for (const id of CARS) {
    const { mesh, bones, rest } = drivers[id];
    assert.ok(mesh.isSkinnedMesh);
    assert.equal(mesh.name, 'driver');
    assert.equal(mesh.frustumCulled, false);
    assert.equal(mesh.castShadow, false);
    for (const b of [bones.chest, bones.head, ...['left', 'right'].flatMap((s) => [bones[s].upper, bones[s].fore, bones[s].hand])]) {
      assert.ok(b.isBone);
      assert.equal(b.parent, mesh);
    }
    assert.equal(bones.wheel, undefined);
    assert.equal(rest.upper, 0.29);
    assert.equal(rest.fore, 0.27);
    for (const v of [rest.chest, rest.neck, rest.left.shoulder, rest.right.shoulder]) assert.ok(v.isVector3);
    assert.ok(rest.left.shoulder.x > rest.neck.x && rest.right.shoulder.x < rest.neck.x);
    const w = createDriverMesh(id, models[id].seat, { wheel: true });
    assert.equal(w.bones.wheel.parent, w.mesh);
    assert.ok(w.bones.wheel.position.distanceTo(models[id].seat.wheel) < 1e-9);
    w.dispose();
  }
});

test('it stays inside the budget, is made once per car and is drawn by one program', () => {
  for (const id of CARS) {
    const d = drivers[id], other = createDriverMesh(id, { ...models[id].seat }), w = createDriverMesh(id, models[id].seat, { wheel: true });
    assert.ok(triangles(d) <= 4000, `${id}: ${triangles(d)} triangles`);
    assert.ok(triangles(w) <= 5700, `${id} with wheel and dash: ${triangles(w)} triangles`);
    assert.equal(other.mesh.geometry, d.mesh.geometry);
    assert.notEqual(other.mesh.skeleton, d.mesh.skeleton);
    assert.notEqual(other.mesh.material, d.mesh.material); // the light of its own car
    assert.equal(other.mesh.material.map, d.mesh.material.map);
    for (const m of [d, other, w]) {
      assert.equal(m.mesh.material.customProgramCacheKey(), 'driver');
      for (const k of ['side', 'transparent', 'vertexColors', 'defines']) assert.deepEqual(m.mesh.material[k], drivers.raijinGt.mesh.material[k]);
    }
    let freed = 0;
    d.mesh.geometry.addEventListener('dispose', () => freed++);
    other.dispose(); w.dispose();
    assert.equal(freed, 0);
  }
});

test('the skin is closed at rest, with stretched and with sharply bent elbows', () => {
  for (const id of CARS) {
    const d = createDriverMesh(id, models[id].seat, { wheel: true }), { index } = d.mesh.geometry, who = d.mesh.geometry.attributes, names = d.mesh.skeleton.bones.map((b) => b.name);
    assert.equal(openEdges(skin(d), index), 0, `${id} at rest`);
    for (const bend of [0.1, 0.7, 1.9, 2.3]) {
      for (const [k, side] of [['left', 1], ['right', -1]]) {
        const { upper, fore, hand } = d.bones[k];
        fore.position.set(0, 0.29, 0).applyQuaternion(upper.quaternion).add(upper.position);
        fore.quaternion.copy(upper.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -side * bend));
        hand.quaternion.copy(fore.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2 + 0.6));
        hand.position.set(0, 0.27, 0).applyQuaternion(fore.quaternion).add(fore.position).sub(new THREE.Vector3(0, 0.03, 0.105).applyQuaternion(hand.quaternion));
      }
      const points = skin(d), elbow = d.bones.left.fore.position;
      assert.ok(points.every((p) => Number.isFinite(p.x + p.y + p.z)));
      assert.equal(openEdges(points, index), 0, `${id} bent by ${bend}`);
      const near = points.filter((p, i) => names[who.skinIndex.getX(i)] === 'upperL' && Math.abs(who.skinWeight.getX(i) - 0.5) < 0.35).map((p) => p.distanceTo(elbow));
      assert.ok(near.length > 5 && Math.max(...near) < 0.105 && Math.max(...near) > 0.04, `${id} bent by ${bend}: elbow ${Math.max(...near)}`);
    }
    d.dispose();
  }
});

test('the neck follows the head at its upper end and the chest at its lower end', () => {
  for (const id of CARS) {
    const d = createDriverMesh(id, models[id].seat), { skinIndex: si, skinWeight: w } = d.mesh.geometry.attributes, { head } = d.bones, names = d.mesh.skeleton.bones.map((b) => b.name);
    const rest = skin(d), neck = rest.map((_, i) => i).filter((i) => names[si.getX(i)] === 'chest' && names[si.getY(i)] === 'head').sort((a, b) => rest[a].y - rest[b].y);
    assert.ok(neck.length >= 30, `${id}: ${neck.length} vertices of the neck`);
    const at = head.position.clone();
    head.rotation.set(0.15, 0.9, 0.15);
    head.position.add(new THREE.Vector3(0.02, 0, 0.015));
    const turned = skin(d), low = neck.slice(0, 10), up = neck.slice(-10), taken = (i) => turned[i].distanceTo(rest[i].clone().sub(at).applyQuaternion(head.quaternion).add(head.position));
    assert.ok(Math.max(...low.map((i) => turned[i].distanceTo(rest[i]))) < 1e-3, `${id}: collar`);
    assert.ok(Math.max(...up.map(taken)) < 1e-3, `${id}: under the helmet`);
    const share = neck.map((i) => w.getY(i));
    assert.ok(share.every((s, k) => !k || s > share[k - 1] - 0.4) && share.some((s) => s > 0.3 && s < 0.7), `${id}: in steps between them`);
    d.dispose();
  }
});

test('nothing reaches through the glass or the roof, whichever way the head turns', () => {
  const v = new THREE.Vector3();
  for (const id of CARS) {
    const d = createDriverMesh(id, models[id].seat), { seat } = models[id], { head } = d.bones, column = seat.cabin.columns;
    /** Outline of the glasshouse at a height. */
    const outline = (y) => Array.from({ length: Math.floor(column / 4) + 1 }, (_, i) => {
      let lo = 0, hi = 1;
      for (let k = 0; k < 10; k++) { const t = (lo + hi) / 2; if (seat.cabin.point(i * 4, t, v).y < y) lo = t; else hi = t; }
      seat.cabin.point(i * 4, lo, v);
      return [v.x, v.z];
    });
    const cuts = new Map(), cut = (y) => { const k = Math.ceil(y * 100); if (!cuts.has(k)) cuts.set(k, outline(k / 100)); return cuts.get(k); };
    let air = Infinity;
    for (const [yaw, pitch, roll] of [[0, 0, 0], [1.22, 0.17, 0.16], [-1.22, -0.17, -0.16], [0.6, -0.17, 0.16], [0, 0.17, -0.16]]) {
      head.quaternion.setFromEuler(new THREE.Euler(pitch, yaw, roll, 'ZYX'));
      for (const p of skin(d)) {
        const x = Math.abs(p.x);
        air = Math.min(air, seat.cabin.roofAt(p.x, p.z) - 0.03 - p.y); // the lining is about 3 cm thick
        if (p.y < seat.belt + 0.02) { assert.ok(x < seat.side - 0.03, `${id}: ${x.toFixed(3)} ${p.y.toFixed(3)} ${p.z.toFixed(3)} at the door`); continue; }
        const line = cut(p.y);
        const wall = line.reduce((best, q) => (Math.abs(q[1] - p.z) < Math.abs(best[1] - p.z) ? q : best));
        assert.ok(p.z < line[0][1] - 0.03 && x < wall[0] - 0.015, `${id} yaw ${yaw}: ${x.toFixed(3)} ${p.y.toFixed(3)} ${p.z.toFixed(3)} at the glass ${wall}`);
      }
    }
    assert.ok(air > 0.02, `${id}: ${air.toFixed(3)} m of air above the helmet`);
    assert.ok(Math.max(...skin(drivers[id]).map((p) => p.y)) <= seat.eye.y + 0.1551);
    d.dispose();
  }
});

test('it sits in front of the seat back and the headrest, with air behind the helmet', () => {
  for (const id of CARS) {
    const d = drivers[id], m = models[id], points = skin(d), who = carriers(d), cells = new Map(), least = { head: 9, chest: 9, arm: 9 };
    // Front of seat and headrest: the foremost place of the cabin near the seat back in every cell of 2 cm.
    m.cabin.traverse((o) => {
      if (!o.isMesh || o.renderOrder > 0 || o.material === m.paint || !o.geometry.attributes.position) return;
      const p = o.geometry.attributes.position, idx = o.geometry.index, at = (t) => new THREE.Vector3().fromBufferAttribute(p, idx.getX(t));
      for (let t = 0; t < idx.count; t += 3) {
        const a = at(t), b = at(t + 1), c = at(t + 2), z = [a.z, b.z, c.z], x = [a.x, b.x, c.x];
        if (Math.max(...z) > m.seat.seatZ + 0.09 || Math.min(...z) < m.seat.seatZ - 0.32 || Math.min(...x) < 0.06 || Math.max(...x) > 0.61) continue;
        const n = Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), a.distanceTo(c)) / 0.008);
        for (let i = 0; i <= n; i++) {
          for (let j = 0; j <= n - i; j++) {
            const q = a.clone().multiplyScalar(1 - (i + j) / n).addScaledVector(b, i / n).addScaledVector(c, j / n), key = `${Math.round(q.x / 0.02)},${Math.round(q.y / 0.02)}`;
            if (!(cells.get(key) >= q.z)) cells.set(key, q.z);
          }
        }
      }
    });
    points.forEach((p, i) => {
      const z = cells.get(`${Math.round(p.x / 0.02)},${Math.round(p.y / 0.02)}`), kind = who[i] === 'head' ? 'head' : who[i] === 'chest' ? 'chest' : 'arm';
      if (z === undefined || who[i] === 'seat') return; // the lap sinks into the cushion
      if (kind === 'chest' && p.y > d.rest.left.shoulder.y + 0.05 && p.z < d.rest.chest.z - 0.02) return; // straps lead into the seat back
      least[kind] = Math.min(least[kind], p.z - z);
    });
    if (process.env.SHOW) console.log(id, least);
    assert.ok(least.head > 0.012, `${id}: helmet ${least.head.toFixed(3)} m in front of the headrest`);
    assert.ok(least.chest > -0.03, `${id}: jacket ${least.chest.toFixed(3)} m in front of the seat back`); // it presses into the padding and the belt on it
    assert.ok(least.arm > -0.02, `${id}: arms ${least.arm.toFixed(3)} m in front of the bolsters`);
  }
});

test('the fists lie around the rim', () => {
  for (const id of CARS) {
    const d = drivers[id], p = skin(d), who = carriers(d), mount = new THREE.Matrix4().makeRotationX(-0.38).setPosition(models[id].seat.wheel).invert();
    for (const k of ['handL', 'handR']) {
      const far = Math.min(...p.filter((_, i) => who[i] === k).map((v) => { v.applyMatrix4(mount); return Math.hypot(Math.hypot(v.x, v.y) - 0.17, v.z); }));
      assert.ok(far > 0.013 && far < 0.021, `${id} ${k}: ${far.toFixed(4)} m from the middle of the bar`); // a glove gives a little
    }
  }
});

test('making the driver of a new kind of car is quick', async () => {
  // Work of the processor in the best of eight rounds, because other test files run at the same time. It is counted in steps of up to
  // 16 ms, so a round makes every car. A fresh copy of the module has made nothing yet, pictures included.
  const work = () => { const { user, system } = (process.threadCpuUsage ?? process.cpuUsage).call(process); return (user + system) / 1000; };
  const fresh = await Promise.all(Array.from({ length: 8 }, (_, k) => import(`../js/car/driverShape.js?copy=${k}`)));
  const each = Math.min(...fresh.map(({ createDriverMesh: make }) => { const t = work(); for (const id of CARS) make(id, models[id].seat, { wheel: true }); return (work() - t) / CARS.length; }));
  console.log(`driver: ${each.toFixed(1)} ms each`);
  assert.ok(each < 40, `${each.toFixed(1)} ms each`);
});

// ---- dash of the cars without a cockpit ---------------------------------------------------------------------------------------------

/** Triangles of meshes in body space, for vertical rays: at(x, z) → heights from top to bottom. */
function heights(meshes, keep) {
  const list = [], v = [0, 1, 2].map(() => new THREE.Vector3()), CELL = 0.02, grid = new Map();
  for (const { geometry: { index, attributes: { position: p } } } of meshes) for (let t = 0; t < (index ?? p).count; t += 3) {
    v.forEach((o, k) => o.fromBufferAttribute(p, index ? index.getX(t + k) : t + k));
    if (v.some(keep)) list.push(v.flatMap((o) => [o.x, o.y, o.z]));
  }
  for (const f of list) {
    const [i0, i1, k0, k1] = [Math.min(f[0], f[3], f[6]), Math.max(f[0], f[3], f[6]), Math.min(f[2], f[5], f[8]), Math.max(f[2], f[5], f[8])].map((c) => Math.floor(c / CELL));
    for (let i = i0; i <= i1; i++) for (let k = k0; k <= k1; k++) { const key = `${i},${k}`; if (!grid.has(key)) grid.set(key, []); grid.get(key).push(f); }
  }
  return (x, z) => {
    const out = [];
    for (const [ax, ay, az, bx, by, bz, cx, cy, cz] of grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []) {
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(d) < 1e-12) continue;
      const a = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, b = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
      if (a >= 0 && b >= 0 && a + b <= 1) out.push(a * ay + b * by + (1 - a - b) * cy);
    }
    return out.sort((p, q) => q - p);
  };
}
/** Everything about the dash of a car: its surface, the painted skin below it and the windows and pillars above it. */
const dashes = Object.fromEntries(CARS.map((id) => {
  const model = models[id], { seat } = model, { dashTop: T, dashRear: R } = seat, plain = drivers[id].mesh.geometry, d = createDriverMesh(id, seat, { wheel: true }), g = d.mesh.geometry;
  const from = plain.attributes.position.count, names = d.mesh.skeleton.bones.map((b) => b.name), who = (i) => names[g.attributes.skinIndex.getX(i)], tris = [];
  for (let t = 0; t < g.index.count; t += 3) if (g.index.getX(t) >= from && who(g.index.getX(t)) === 'seat') tris.push(g.index.getX(t), g.index.getX(t + 1), g.index.getX(t + 2));
  const dash = new THREE.BufferGeometry().setAttribute('position', g.attributes.position).setIndex(tris), near = (v) => v.z > R - 0.3 && v.z < R + 0.8 && v.y > T - 0.4 && v.y < T + 0.6;
  const skinOf = model.group.children.filter((o) => o.material === model.paint), roof = model.cabin.children.filter((o) => o.material === model.paint || o.renderOrder === 5 || o === model.cabin.children[1]);
  return [id, { seat, d, plain, from, who, tris, top: heights([{ geometry: dash }], () => true), skin: heights(skinOf, near), roof: heights(roof, near) }];
}));

test('a car without a cockpit has a dash that covers the painted skin up to the windscreen, under the glass', () => {
  for (const id of CARS) {
    const { seat, top, skin: paint, roof } = dashes[id], { dashTop: T, dashRear: R, open } = seat, bad = [];
    let seen = 0;
    for (let x = -0.8; x <= 0.8; x += 0.0117) for (let z = R + 0.035; z < R + 0.75; z += 0.0113) {
      const low = paint(x, z).find((y) => y < T + 0.03), dash = top(x, z)[0];
      if (low === undefined) continue;
      const lid = [0, 0.003, -0.003].map((d) => roof(x + d, z).filter((y) => y > low + 0.001).at(-1)).find((y) => y !== undefined); // a ray can slip through between two panes
      if (lid === undefined) { if (dash > low) bad.push(['outside', x, z, dash - low]); continue; } // in front of the windscreen or beside the door
      if (dash !== undefined && dash > lid - 0.002) bad.push(['through', x, z, dash - lid]);
      const cut = Math.abs(x) < open.x && z < open.z1 && Math.abs(x) + open.slant[0] * z < open.slant[1]; // no skin here
      if (cut || lid - low < 0.02 || !(roof(x + Math.sign(x) * 0.014, z).filter((y) => y > low + 0.001).at(-1) - low > 0.02)) continue; // no room right beside the glass
      seen++;
      if (dash === undefined || dash < low + 0.004) bad.push(['bare', x, z, dash === undefined ? NaN : dash - low]);
    }
    if (process.env.SHOW) for (const kind of ['outside', 'through', 'bare']) { const l = bad.filter((b) => b[0] === kind); console.log(id, kind, l.length, 'of', seen, l.filter((_, i) => i % Math.ceil(l.length / 8) === 0).map((b) => `${b[1].toFixed(3)},R+${(b[2] - R).toFixed(3)}:${(b[3] * 1000).toFixed(1)}`).join(' ')); }
    assert.ok(seen > 300, `${id}: ${seen} samples`);
    assert.equal(bad.length, 0, `${id}: ${bad.length} of ${seen} samples, first ${bad[0]}`);
  }
});

test('the dash is small, stands still, lets the wheel turn, and the own car has none', () => {
  for (const id of CARS) {
    const { seat, d, plain, from, who, tris, top } = dashes[id], g = d.mesh.geometry;
    assert.ok(tris.length / 3 > 200 && tris.length / 3 <= 700, `${id}: ${tris.length / 3} triangles`);
    for (const i of tris) assert.ok(who(i) === 'seat' && g.attributes.skinWeight.getX(i) === 1);
    // With or without: the driver himself is the same, and in front of the wheel there is nothing but the dash.
    for (const [name, a] of Object.entries(plain.attributes)) assert.deepEqual(g.attributes[name].array.slice(0, from * a.itemSize), a.array, `${id}: ${name}`);
    assert.deepEqual(g.index.array.slice(0, plain.index.count), plain.index.array);
    for (let i = 0; i < from; i++) assert.ok(plain.attributes.position.getZ(i) < seat.dashRear + 0.03 || plain.attributes.position.getY(i) < seat.dashTop - 0.25, id);
    // The wheel, all but its boss on the column, never dips into the dash.
    const axis = new THREE.Vector3(0, 0, 1).applyQuaternion(d.bones.wheel.quaternion), p = new THREE.Vector3(), rel = new THREE.Vector3();
    for (let i = from; i < g.attributes.position.count; i++) if (who(i) === 'wheel') for (let k = 0; k < 12; k++) {
      rel.fromBufferAttribute(g.attributes.position, i).sub(seat.wheel).applyAxisAngle(axis, k / 12 * 2 * Math.PI);
      if (p.copy(rel).addScaledVector(axis, -rel.dot(axis)).length() < 0.07) continue;
      p.copy(rel).add(seat.wheel).addScalar(7e-5); // off the edges between two triangles, or a ray counts both
      assert.ok(top(p.x, p.z).filter((y) => y > p.y).length % 2 === 0, `${id}: wheel in the dash at ${p.toArray().map((c) => c.toFixed(3))}`);
    }
  }
});
