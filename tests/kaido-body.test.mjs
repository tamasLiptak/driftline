// The outside of the Kaido (js/car/bodyKaido.js on the skin of DESIGNS.kaido86): air in the arches, lamps behind the skin, both sides
// alike, the garage parts, the gaps over the belt fold, the triangle budget.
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
const { Body } = await import('../js/car/shell.js');
const { ARCH } = await import('../js/car/bodyKaido.js');
const { gapLines } = await import('../js/car/paint.js');
const { DESIGNS } = await import('../js/car/designs.js');
const { stanceOf } = await import('../js/car/stance.js');
const { LAMPS } = await import('../js/car/carView.js');
const { CAR_SPECS } = await import('../js/physics/specs.js');
const { BODY_PARTS, defaultBuild } = await import('../js/car/build.js');

const ID = 'kaido86', d = DESIGNS[ID], body = new Body(d), L = body.outline.length;
const make = (parts = {}) => buildModel(CAR_SPECS[ID], '#e8e4da', true, { ...defaultBuild(ID), ...parts });
const stock = make();
// Without the lit copies of the turn signals: they are drawn only while they blink.
const geometries = (m) => { const list = []; m.group.traverse((o) => { if (o.isMesh && !o.name.startsWith('turn') && o.geometry.attributes.position) list.push(o.geometry); }); return list; };
const points = (g) => { const p = g.attributes.position; return Array.from({ length: p.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i)); };
const lamps = (m, material) => { let g; m.group.traverse((o) => { if (o.isMesh && o.material === material) g = o.geometry; }); return points(g); };

/** The solids of a mesh that hang together: { box, center, points, triangles: the corners of each }. */
function pieces(mesh) {
  const all = points(mesh.geometry), index = mesh.geometry.index.array, up = all.map((_, i) => i), seen = new Map(), out = new Map();
  const top = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  all.forEach((v, i) => { const k = v.toArray().map((c) => Math.round(c * 2e4)).join(); if (seen.has(k)) up[top(i)] = top(seen.get(k)); else seen.set(k, i); });
  for (let i = 0; i < index.length; i += 3) { up[top(index[i + 1])] = top(index[i]); up[top(index[i + 2])] = top(index[i]); }
  const of = (i) => { const t = top(i); if (!out.has(t)) out.set(t, { points: [], triangles: [] }); return out.get(t); };
  all.forEach((v, i) => of(i).points.push(v));
  for (let i = 0; i < index.length; i += 3) of(index[i]).triangles.push([all[index[i]], all[index[i + 1]], all[index[i + 2]]]);
  return [...out.values()].map((p) => { const box = new THREE.Box3().setFromPoints(p.points); return { ...p, box, center: box.getCenter(new THREE.Vector3()) }; });
}
/** Metres between a piece and the nearest triangle of the others, or 1 when nothing is near. */
function apart(piece, others) {
  const near = piece.box.clone().expandByScalar(0.03), triangle = new THREE.Triangle(), box = new THREE.Box3(), p = new THREE.Vector3();
  let best = 1;
  for (const o of others) {
    if (o === piece || !o.box.intersectsBox(near)) continue;
    for (const corners of o.triangles) if (box.setFromPoints(corners).intersectsBox(near) && triangle.set(...corners).getArea() > 1e-10) { for (const v of piece.points) best = Math.min(best, triangle.closestPointToPoint(v, p).distanceTo(v)); }
  }
  return best;
}
/** Outside meshes of the car by what they look like: the materials have no names. */
const outside = stock.group.children.filter((o) => o.isMesh && o.geometry.index).concat(stock.cabin.children.filter((o) => o.isMesh && (o.material === stock.paint || o.material.transparent)));
const byLook = (color, roughness) => outside.find((o) => o.material !== stock.paint && o.material.color.getHexString() === color && o.material.roughness === roughness);
const TRIM = byLook('131416', 0.62), GLOSS = byLook('0c0d0f', 0.12), CHROME = byLook('c9cdd1', 0.18), PLATE = byLook('ffffff', 0.5), MIRROR = outside.find((o) => o.name === 'mirrorGlass'), JETS = outside.find((o) => o.name === 'bonnetParts');

test('every small part is in its place and touches the car', () => {
  const list = new Map(outside.map((o) => [o, pieces(o)])), all = [...list.values()].flat();
  // Middle of each part; those with an x that is not 0 on both sides, except the ones marked as single.
  const parts = [
    ['mirror housing', TRIM, [0.882, 0.965, 0.457]], ['mirror plate', TRIM, [0.672, 0.958, 0.408]], ['mirror arm', TRIM, [0.748, 0.942, 0.418]], ['mirror glass', MIRROR, [0.886, 0.965, 0.412]],
    ['mud flap', TRIM, [0.733, 0.214, -1.6]], ['skirt', TRIM, [0.797, 0.269, 0]], ['front arch', TRIM, [0.791, 0.449, 1.2]], ['rear arch', TRIM, [0.802, 0.449, -1.2]],
    ['handle frame', TRIM, [0.816, 0.751, -0.332]], ['handle', GLOSS, [0.817, 0.755, -0.332]], ['lock', CHROME, [0.825, 0.707, -0.369]], ['washer jet', JETS, [0.2, 0.863, 0.965]],
    ['wiper blade left', TRIM, [0.307, 0.907, 0.646], 1], ['wiper arm left', TRIM, [0.406, 0.903, 0.679], 1], ['wiper spindle left', TRIM, [0.504, 0.883, 0.676], 1], ['wiper spindle middle', TRIM, [0, 0.887, 0.771], 1],
    ['hatch wiper spindle', TRIM, [0, 0.903, -1.89], 1], ['exhaust pipe', CHROME, [0.48, 0.157, -1.956], 1], ['plate', PLATE, [0, 0.665, -2.071], 1],
    ['aerial foot', TRIM, [-0.752, 0.849, 0.718], 1], ['aerial', CHROME, [-0.768, 0.98, 0.602], 1],
    ['front tow eye', CHROME, [-0.42, 0.19, 2.072], 1], ['front tow eye, stem', TRIM, [-0.42, 0.19, 1.996], 1], ['rear tow eye', CHROME, [-0.5, 0.158, -2.066], 1], ['rear tow eye, stem', TRIM, [-0.5, 0.236, -2.066], 1],
  ];
  for (const [name, mesh, [x, y, z], single] of parts) for (const side of single ? [1] : [1, -1]) {
    const want = new THREE.Vector3(x * side, y, z), piece = list.get(mesh).reduce((a, b) => (b.center.distanceTo(want) < a.center.distanceTo(want) ? b : a)), off = piece.center.distanceTo(want), gap = apart(piece, all);
    assert.ok(off < 0.015, `${name}: ${(off * 1000).toFixed(0)} mm from its place`);
    assert.ok(gap < 0.005, `${name}: ${(gap * 1000).toFixed(1)} mm of air`);
  }
});

test('the plate of the door mirror lies on pillar and glass', () => {
  const cabin = stock.seat.cabin, p = new THREE.Vector3(), plate = pieces(TRIM).find((q) => q.center.distanceTo(new THREE.Vector3(0.672, 0.958, 0.408)) < 0.015);
  const glass = [];
  for (let i = 84; i < 110; i += 0.25) for (let t = 0.1; t < 0.45; t += 0.005) glass.push(cabin.point(i, t, p).clone());
  for (const v of plate.points) { const far = Math.min(...glass.map((q) => q.distanceTo(v))); assert.ok(far < 0.0095, `${(far * 1000).toFixed(1)} mm`); }
});

test('the beam starts at the lens of the head lamp', () => {
  const [x, y, z] = LAMPS[ID], box = new THREE.Box3().setFromPoints(lamps(stock, stock.head).filter((v) => v.x > 0.3)), c = box.getCenter(new THREE.Vector3());
  assert.ok(Math.abs(x - c.x) < 0.03 && Math.abs(y - c.y) < 0.02 && Math.abs(z - box.max.z) < 0.03, `${LAMPS[ID]} for a lamp around ${c.toArray()}, front ${box.max.z}`);
});

test('reverse lamps: one cell per side beside the tail lamp; mirror glasses: the left one first, each with the whole picture', () => {
  const cells = lamps(stock, stock.reverse), left = cells.filter((v) => v.x > 0);
  assert.ok(left.length > 20 && left.length * 2 === cells.length, `${left.length} of ${cells.length}`);
  for (const v of cells) assert.ok(Math.abs(v.x) > 0.42 && Math.abs(v.x) < 0.51 && v.y > 0.6 && v.y < 0.74 && v.z < -2.04, `${v.toArray()}`);
  const glass = points(MIRROR.geometry), uv = MIRROR.geometry.attributes.uv, half = glass.length / 2;
  assert.ok(glass.every((v, i) => v.x > 0 === i < half), 'js/car/mirrors.js gives the first glass the picture of the left side');
  for (const from of [0, half]) {
    const own = glass.slice(from, from + half).map((v, i) => ({ v, u: uv.getX(from + i), w: uv.getY(from + i) })).sort((a, b) => b.v.x - a.v.x);
    assert.ok(own[0].u < 0.01 && own[half - 1].u > 0.99, 'from left to right as the driver sees it');
    own.sort((a, b) => a.v.y - b.v.y);
    assert.ok(own[0].w < 0.01 && own[half - 1].w > 0.99, 'upright');
  }
});

test('a carbon bonnet takes the lip of its scoop along', () => {
  for (const [bonnet, lip] of [['stock', false], ['scoop', true]]) {
    const m = make({ bonnet });
    m.setParts({ ...defaultBuild(ID), bonnet, carbonBonnet: true });
    assert.equal(m.carbon.visible, lip, bonnet);
    m.setParts({ ...defaultBuild(ID), bonnet });
    assert.equal(m.carbon.visible, false, bonnet);
  }
});

test('the tire fills the bolt-on arch with 15 to 30 mm of air from hub height up, and the arch covers the edge of the skin', () => {
  const tire = CAR_SPECS[ID].wheelRadius, hub = tire + stanceOf(ID).drop;
  for (let a = 0; a <= 180; a += 10) {
    const t = a * Math.PI / 180, at = (r, y) => [r * Math.cos(t), y + r * Math.sin(t)];
    const [z, y] = at(ARCH.r, ARCH.y), air = Math.hypot(z, y - hub) - tire;
    assert.ok(air >= 0.015 && air <= 0.03, `${a} degrees: ${(air * 1000).toFixed(1)} mm`);
    const [hz, hy] = at(d.arch, d.wheelY), away = Math.hypot(hz, hy - ARCH.y);
    if (hy > ARCH.y) assert.ok(away > ARCH.r && away < ARCH.r + ARCH.wide, `${a} degrees: skin edge at ${away.toFixed(3)}`);
  }
});

test('head and tail lamps lie behind the front edge of the skin', () => {
  const p = new THREE.Vector3(), n = new THREE.Vector3();
  for (const [name, material, from] of [['head', stock.head, 0], ['tail', stock.tail, L - 1]]) {
    let most = -1, count = 0;
    for (const v of lamps(stock, material)) {
      if (v.x < 0.2 || (name === 'head' && v.z < 0)) continue; // the other side; the plate lamps are no part of the nose
      let best = 1, out = 0;
      for (let s = from; s <= from + 1; s += 0.004) {
        body.wall(s, v.y, 0, p);
        const far = Math.hypot(v.x - p.x, v.z - p.z);
        if (far < best) { best = far; body.wallNormal(s, v.y, n); out = (v.x - p.x) * n.x + (v.z - p.z) * n.z; }
      }
      most = Math.max(most, out); count++;
    }
    assert.ok(count > 100, `${name}: ${count} points`);
    assert.ok(most < -0.003, `${name}: ${(most * 1000).toFixed(1)} mm`);
  }
});

test('both sides carry the same lamps', () => {
  for (const material of [stock.head, stock.tail]) {
    const key = (v, side) => [v.x * side, v.y, v.z].map((c) => (Math.round(c * 1e4) || 0)).join(), list = lamps(stock, material);
    const left = new Set(list.map((v) => key(v, 1))), missing = list.filter((v) => !left.has(key(v, -1)));
    assert.equal(missing.length, 0);
  }
});

test('every garage part builds with finite numbers inside the triangle budget', () => {
  const count = (m) => geometries(m).reduce((n, g) => n + (g.index ?? g.attributes.position).count / 3, 0), most = count(stock);
  const looks = [{}, { carbonWing: true, carbonFront: true, carbonBonnet: true }];
  for (const slot of ['wing', 'front', 'bonnet', 'exhaust']) for (const part of BODY_PARTS[slot][ID].slice(1)) looks.push({ [slot]: part });
  for (const look of looks) {
    const m = make(look), name = JSON.stringify(look);
    for (const g of geometries(m)) for (const at of ['position', 'normal', 'uv']) {
      if (g.attributes[at]) assert.ok(g.attributes[at].array.every(Number.isFinite), `${name}: ${at}`);
    }
    assert.ok(Math.abs(count(m) - most) < 12000, `${name}: ${count(m)} triangles, stock ${most}`);
  }
  assert.ok(most < 213000, `${most} triangles without the cockpit`);
});

test('the gaps of door and hatch go on over the belt fold where they reach it', () => {
  const lines = gapLines(body, ID), p = new THREE.Vector3(), flat = (x, z) => new THREE.Vector3(x, 0, z);
  let count = 0;
  for (const { pts } of lines.filter((g) => g.on === 'flank')) for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]], y = body.shoulder(a[0]), t = (y - a[1]) / (b[1] - a[1]);
    if (!(t >= 0 && t <= 1)) continue;
    body.round(a[0] + (b[0] - a[0]) * t, Math.PI / 2, p);
    let near = 1;
    for (const { pts: q } of lines.filter((g) => g.on === 'top' && !g.bonnet)) for (let j = 1; j < q.length; j++) {
      near = Math.min(near, new THREE.Line3(flat(q[j - 1][1], q[j - 1][0]), flat(q[j][1], q[j][0])).closestPointToPoint(flat(p.x, p.z), true, new THREE.Vector3()).distanceTo(flat(p.x, p.z)));
    }
    assert.ok(near < 0.001, `s ${a[0].toFixed(2)}: ${(near * 1000).toFixed(1)} mm beside it`);
    count++;
  }
  assert.equal(count, 3, 'door front, door rear, hatch');
});

test('the stock duck tail has the plain body colour, stands up in the middle and sinks into the corners of the hatch', () => {
  const paint = (m) => { let g; m.group.traverse((o) => { if (o.isMesh && o.material === m.paint && !(g?.attributes.position.count > o.geometry.attributes.position.count)) g = o.geometry; }); return g; };
  const g = paint(stock), bare = paint(make({ wing: 'clean' })).attributes.position, uv = g.attributes.uv, key = (p, i) => [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(5)).join();
  const skin = new Set(Array.from({ length: bare.count }, (_, i) => key(bare, i))), own = points(g).map((v, i) => ({ v, i })).filter(({ i }) => !skin.has(key(g.attributes.position, i)));
  assert.ok(own.length > 500, `${own.length} points`);
  assert.equal(new Set(own.map(({ i }) => `${uv.getX(i)} ${uv.getY(i)}`)).size, 1, 'one place of the paint map: no gaps, no livery');
  const over = (v) => v.y - body.topAt(v.x, Math.max(v.z, -2.05)), high = (from, to) => Math.max(...own.filter(({ v }) => Math.abs(v.x) >= from && Math.abs(v.x) < to).map(({ v }) => over(v)));
  assert.ok(high(0, 0.2) > 0.06, `middle ${high(0, 0.2)}`);
  assert.ok(high(0.765, 1) < 0.004, `ends ${high(0.765, 1)}`);
});
