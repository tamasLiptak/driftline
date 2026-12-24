// Coarse shapes of other players' cars (js/car/coarse.js, js/net/remote.js): the triangle limits of every car in its heaviest look, and
// what a coarse shape must keep: its place, its open edges, both halves alike. Node has no canvas: a do-nothing stand-in.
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
const { coarsen } = await import('../js/car/coarse.js');
const { Bucket } = await import('../js/car/shell.js');
const { buildModel } = await import('../js/car/model.js');
const { rimGeometry, wheelStyle } = await import('../js/car/wheels.js');
const { BODY_SLOTS, CAR_IDS, CARBON_KEYS, WHEELS, bodyParts, defaultBuild } = await import('../js/car/build.js');
const { createRemoteCars } = await import('../js/net/remote.js');
const { packFrame } = await import('../js/physics/frame.js');
const { createCar } = await import('../js/physics/state.js');
const { CAR_SPECS } = await import('../js/physics/specs.js');

const all = (work) => { for (;;) { const r = work.next(); if (r.done) return r.value; } };
const drawn = (root) => {
  let n = 0;
  root.traverseVisible((o) => { if (o.isMesh && o.geometry.index) n += Math.min(o.geometry.index.count, o.geometry.drawRange.count) / 3; });
  return n;
};

/** The look with the most triangles: slots do not depend on each other, so the heaviest of each. */
function heaviest(id) {
  const base = defaultBuild(id), look = { ...base, livery: true }, most = (list, count) => list.map((v) => [count(v), v]).sort((a, b) => b[0] - a[0])[0][1];
  const weigh = (parts) => { const m = buildModel(CAR_SPECS[id], '#c2181b', true, { ...base, ...parts }), n = drawn(m.group); m.dispose(); return n; }, stock = weigh({});
  for (const slot of BODY_SLOTS) look[slot] = most(bodyParts(slot, id), (v) => (v === 'stock' ? stock : weigh({ [slot]: v })));
  const { design, dispose } = buildModel(CAR_SPECS[id], '#c2181b');
  look.wheel = most(WHEELS, (wheel) => rimGeometry(design, wheelStyle(id, { wheel })).rim.index.count);
  dispose();
  for (const key of CARBON_KEYS) look[key] = true;
  return look;
}

/** A room with one other player in `look`, who stands `z` m in front of the camera after at(z). */
function room(id, look) {
  const remote = createRemoteCars(new THREE.Scene(), null), camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  remote.sync(new Map([[2, { id: 2, name: 'Two', car: id, look }]]), 1);
  const net = { id: 1, players: new Map(), z: 0, frameAt(_, out) { packFrame(createCar(CAR_SPECS[id], 'arcade', { pos: { x: 0, y: 0, z: this.z }, yaw: 0 }), out); return true; } };
  return { remote, rec: remote.cars.get(2), at(z) { net.z = z; remote.update(net, camera, 1 / 60); return drawn(remote.cars.get(2).group); } };
}

const LIMITS = [[10, 200000], [51, 100000], [161, 60000]];
const rooms = new Map(CAR_IDS.map((id) => [id, room(id, heaviest(id))]));

test('another player\'s car keeps the triangle limits in its heaviest look: 200k near, 100k from 50 m, 60k from 160 m', () => {
  for (const [id, { remote, at }] of rooms) {
    remote.settle();
    for (const [z, limit] of LIMITS) { const n = at(z); assert.ok(n > 5000 && n <= limit, `${id} at ${z} m: ${n} triangles`); }
    assert.ok(at(10) > at(51), 'and back again');
  }
});

test('the coarse shapes come bit by bit with the frames, and go with the last car of their look', () => {
  const { remote, rec, at } = room('kaido86', defaultBuild('kaido86')), first = at(10), { tpl } = rec;
  assert.ok(tpl.work, 'one frame is not enough: nobody waits for them');
  let frames = 1;
  while (tpl.work && frames < 2000) { at(10); frames++; }
  assert.ok(frames > 5 && !tpl.work, `${frames} frames`);
  assert.ok(at(10) < first * 0.75);
  const kept = new Set();
  for (const shapes of tpl.shapes.values()) for (const g of shapes) { kept.add(g); g.addEventListener('dispose', () => kept.delete(g)); }
  assert.ok(kept.size > 20);
  remote.sync(new Map(), 1);
  assert.equal(kept.size, 0);
  // Gone in the middle of the work: nothing goes on with it.
  remote.sync(new Map([[3, { id: 3, name: 'Three', car: 'kaido86', look: defaultBuild('kaido86') }]]), 1);
  remote.sync(new Map(), 1);
  remote.settle();
  remote.dispose();
});

test('coarse shapes share the vertices of the fine one, and the same materials draw them: nothing to compile', () => {
  const { rec, at } = rooms.get('raijinGt'), look = () => rec.parts.map(({ mesh }) => mesh.material);
  at(10);
  const near = look();
  for (const z of [51, 161]) {
    at(z);
    assert.deepEqual(look(), near);
    for (const { mesh, base } of rec.parts) {
      assert.deepEqual(Object.keys(mesh.geometry.attributes), Object.keys(base.attributes));
      for (const [name, a] of Object.entries(base.attributes)) assert.equal(mesh.geometry.attributes[name], a);
      if (mesh.visible) assert.ok(mesh.geometry !== base && mesh.geometry.boundingSphere === base.boundingSphere);
    }
  }
});

/** Edges with one triangle, as pairs of points; vertices in one place count as one. */
function openEdges(g) {
  const P = g.attributes.position.array, I = g.index.array, names = new Map(), at = new Int32Array(P.length / 3).fill(-1), seen = new Map();
  const place = (v) => { if (at[v] < 0) { const k = `${Math.round(P[v * 3] * 2e4)} ${Math.round(P[v * 3 + 1] * 2e4)} ${Math.round(P[v * 3 + 2] * 2e4)}`; if (!names.has(k)) names.set(k, v); at[v] = names.get(k); } return at[v]; };
  const n = P.length / 3;
  for (let t = 0; t < I.length; t += 3) {
    const k = [place(I[t]), place(I[t + 1]), place(I[t + 2])];
    if (k[0] === k[1] || k[1] === k[2] || k[2] === k[0]) continue;
    for (let e = 0; e < 3; e++) { const a = k[e], b = k[(e + 1) % 3], id = Math.min(a, b) * n + Math.max(a, b); seen.set(id, (seen.get(id) ?? 0) + 1); }
  }
  const p = (v) => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]];
  return [...seen].filter(([, c]) => c === 1).map(([id]) => [p(Math.floor(id / n)), p(id % n)]);
}
/** Largest distance from the middle of an edge in `list` to the nearest edge in `lines`, m. */
function apart(list, lines) {
  let most = 0;
  for (const [a, b] of list) {
    const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, z = (a[2] + b[2]) / 2;
    let least = Infinity;
    for (const [p, q] of lines) {
      const dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2], t = Math.min(1, Math.max(0, ((x - p[0]) * dx + (y - p[1]) * dy + (z - p[2]) * dz) / (dx * dx + dy * dy + dz * dz)));
      least = Math.min(least, (x - p[0] - dx * t) ** 2 + (y - p[1] - dy * t) ** 2 + (z - p[2] - dz * t) ** 2);
    }
    most = Math.max(most, least);
  }
  return Math.sqrt(most);
}

test('the coarse skin has open edges where the fine one has them and nowhere else', () => {
  for (const [id, { rec }] of rooms) {
    const skin = rec.tpl.model.paint, { base } = rec.parts.find(({ mesh }) => mesh.material === skin && mesh.parent === rec.body), fine = openEdges(base);
    // Near by, beyond 50 m, beyond 160 m: what an edge may move there (js/net/remote.js), with a little for the bow between two points.
    rec.tpl.shapes.get(base).forEach((g, level) => {
      const edges = openEdges(g), slack = [0.0003, 0.004, 0.018][level];
      const crack = apart(edges, fine), gone = fine.filter((e) => apart([e], edges) >= slack);
      // Where a part was cut open, seams without a gap lie in the fine skin, one open edge on another: those may close.
      const closed = apart(gone.filter((e) => apart([e], fine.filter((o) => o !== e)) > 5e-5), edges);
      assert.ok(crack < slack, `${id}, shape ${level}: a crack ${(crack * 1000).toFixed(1)} mm from any opening`);
      assert.ok(closed < slack, `${id}, shape ${level}: an opening filled up by ${(closed * 1000).toFixed(1)} mm`);
    });
  }
});

test('the coarse skin stays in its place, both halves alike', () => {
  for (const [id, { rec }] of rooms) {
    const { base } = rec.parts.find(({ mesh }) => mesh.material === rec.tpl.model.paint && mesh.parent === rec.body), P = base.attributes.position, p = new THREE.Vector3(), q = new THREE.Vector3(), tri = new THREE.Triangle();
    const probes = Array.from({ length: 60 }, (_, k) => base.index.getX(Math.floor((k + 0.5) / 60 * base.index.count)));
    rec.tpl.shapes.get(base).forEach((g, level) => {
      const I = g.index.array;
      let right = 0, left = 0;
      for (let t = 0; t < I.length; t += 3) { const x = P.getX(I[t]) + P.getX(I[t + 1]) + P.getX(I[t + 2]); if (x > 1e-4) left++; else if (x < -1e-4) right++; }
      assert.ok(Math.abs(left - right) <= left * 0.01, `${id}, shape ${level}: ${left} triangles on the left, ${right} on the right`);
      for (const v of probes) {
        p.fromBufferAttribute(P, v);
        let least = Infinity;
        for (let t = 0; t < I.length; t += 3) {
          tri.a.fromBufferAttribute(P, I[t]);
          if (Math.abs(tri.a.x - p.x) > 1.5 || Math.abs(tri.a.z - p.z) > 1.5) continue;
          tri.b.fromBufferAttribute(P, I[t + 1]); tri.c.fromBufferAttribute(P, I[t + 2]);
          least = Math.min(least, tri.closestPointToPoint(p, q).distanceTo(p));
        }
        assert.ok(least < [0.0006, 0.006, 0.02][level], `${id}, shape ${level}: ${(least * 1000).toFixed(2)} mm off`);
      }
    });
  }
});

/** A plate of n x n cells of 0.1 m; `at(x, y)` its height, `out(x, y)` cells left out. */
function plate(n, at = () => 0, out = () => false) {
  const p = [], uv = [], ix = [];
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) { p.push(i * 0.1 + 1, j * 0.1, at(i, j)); uv.push(i / n, j / n); }
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (!out(i, j)) { const a = i * (n + 1) + j; ix.push(a, a + n + 1, a + n + 2, a, a + n + 2, a + 1); }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)).setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)).setIndex(ix);
  g.computeVertexNormals();
  return g;
}
const area = (g) => { const P = g.attributes.position, t = new THREE.Triangle(); let sum = 0; for (let i = 0; i < g.index.count; i += 3) { t.a.fromBufferAttribute(P, g.index.getX(i)); t.b.fromBufferAttribute(P, g.index.getX(i + 1)); t.c.fromBufferAttribute(P, g.index.getX(i + 2)); sum += t.getArea(); } return sum; };
const STEP = { off: 0.001, edge: 0.0005, turn: 0.02 };

test('coarsen: a flat plate needs few triangles, an opening keeps its corners, a picture that bends keeps its vertices', () => {
  const flat = plate(12), hole = plate(12, () => 0, (i, j) => i > 3 && i < 8 && j > 3 && j < 8), [a] = all(coarsen(flat, [STEP])), [b] = all(coarsen(hole, [STEP]));
  assert.ok(a.index.count / 3 < 12, `${a.index.count / 3} of 288`);
  assert.ok(Math.abs(area(a) - 1.44) < 1e-6);
  assert.ok(b.index.count / 3 < 40 && Math.abs(area(b) - 1.28) < 1e-6, `${b.index.count / 3} triangles, ${area(b)} m²`);
  const bent = plate(12);
  for (let i = 0; i < bent.attributes.uv.count; i++) bent.attributes.uv.setX(i, bent.attributes.uv.getX(i) ** 2);
  assert.ok(all(coarsen(bent, [STEP]))[0].index.count > 3 * a.index.count, 'the picture would slide');
  assert.equal(all(coarsen(bent, [STEP], { uv: false }))[0].index.count < 36, true, 'without a picture nothing slides');
});

test('coarsen: a mirrored part comes out mirrored; one that is no longer alike on both sides is worked out as a whole', () => {
  const sides = (g) => { const n = [0, 0]; for (let i = 0; i < g.index.count; i += 3) n[g.attributes.position.getX(g.index.getX(i)) > 0 ? 0 : 1]++; return n; };
  const wave = (i, j) => Math.sin(i / 3) * Math.cos(j / 4) * 0.02, whole = new Bucket().add(plate(12, wave), true).build(), [a] = all(coarsen(whole, [STEP]));
  assert.equal(sides(a)[0], sides(a)[1]);
  assert.ok(a.index.count < whole.index.count);
  const cut = new Bucket().add(plate(12), true);
  cut.i.splice(cut.i.length - 72); // a part of the right side is cut away
  const g = cut.build(), [b] = all(coarsen(g, [STEP]));
  assert.ok(Math.abs(area(b) - area(g)) < 1e-6, 'the cut is still there, on that side only');
  assert.ok(b.index.count < 100);
});
