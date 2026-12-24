// The garage hall (js/menu/hall.js): cameras, turntable and sliding cars keep clear of the furniture, nothing overlaps,
// and the merged furniture mesh is sound.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './helpers/three.mjs';

const { hallPlan, createBake, bakeType, TABLE_RADIUS } = await import('../js/menu/hall.js');
const { buildProps } = await import('../js/menu/hallProps.js');
const { FOCUS_PARTS, SLIDE_WAY, focusView, overviewView } = await import('../js/menu/showroom.js');
const { CAR_SPECS } = await import('../js/physics/specs.js');

const THREE = await import('three');
const plan = hallPlan(), CARS = ['kaido86', 'brawlerV8', 'raijinGt', 'valkor'], ASPECTS = [16 / 9, 21 / 9, 4 / 3];
const [W, H, D] = plan.size, [X, Z] = plan.center;
const span = (i) => ({ x0: i.x - i.w / 2, x1: i.x + i.w / 2, y0: i.y ?? 0, y1: (i.y ?? 0) + i.h, z0: i.z - i.d / 2, z1: i.z + i.d / 2 });
const out = (v, a, b) => Math.max(a - v, 0, v - b);
/** Distance of a point to an item. */
const gap = (i, x, y, z) => { const s = span(i); return Math.hypot(out(x, s.x0, s.x1), out(y, s.y0, s.y1), out(z, s.z0, s.z1)); };
const view = (part, spec, aspect) => { const o = {}; return part === 'overview' ? overviewView(aspect, o) : focusView(part, spec, aspect, o); };

test('every camera stays inside the hall and 0.3 m away from everything, also on the way between two views', () => {
  for (const id of CARS) for (const aspect of ASPECTS) {
    const views = FOCUS_PARTS.map((p) => [p, view(p, CAR_SPECS[id], aspect)]);
    for (const [a, from] of views) for (const [b, to] of views) for (const t of a === b ? [0] : [0.25, 0.5, 0.75]) {
      const [x, y, z] = ['cx', 'cy', 'cz'].map((k) => from[k] + (to[k] - from[k]) * t), where = `${id} ${aspect.toFixed(2)} ${a} > ${b}`;
      assert.ok(Math.abs(x - X) < W / 2 - 0.3 && Math.abs(z - Z) < D / 2 - 0.3 && y > 0.1 && y < H - 0.3, `${where}: ${x.toFixed(2)} ${y.toFixed(2)} ${z.toFixed(2)} outside`);
      for (const i of plan.items) assert.ok(gap(i, x, y, z) >= 0.3, `${where}: ${gap(i, x, y, z).toFixed(2)} m from the ${i.kind} at ${i.x} ${i.z}`);
    }
  }
});

test('a car turning on the table or sliding in from either side hits nothing', () => {
  for (const id of CARS) {
    const s = CAR_SPECS[id], middle = Math.abs(s.axleFront - s.wheelbase / 2), reach = Math.hypot(s.length / 2 + middle, s.width / 2);
    for (const aspect of ASPECTS) for (const part of FOCUS_PARTS) {
      const v = view(part, s, aspect), fx = v.tx - v.cx, fz = v.tz - v.cz, n = Math.hypot(fx, fz);
      for (let d = -SLIDE_WAY; d <= SLIDE_WAY; d += 0.25) {
        const x = (-fz / n) * d, z = (fx / n) * d; // along the right of the picture, any turn of the car
        assert.ok(Math.abs(x - X) + reach < W / 2 && Math.abs(z - Z) + reach < D / 2, `${id} ${part}: wall at ${d}`);
        for (const i of plan.items) if ((i.y ?? 0) < s.height + 0.5) assert.ok(gap(i, x, 0, z) > reach, `${id} ${part}: ${i.kind} at ${d}`);
      }
    }
  }
  for (const i of plan.items) if ((i.y ?? 0) < 2.5) assert.ok(gap(i, 0, 0, 0) > TABLE_RADIUS + 0.2, `${i.kind} on the turntable`);
});

test('items stand inside the hall, do not overlap and leave the door free', () => {
  const list = plan.items.map((i) => ({ kind: i.kind, ...span(i) })), { door } = plan, z0 = Z - D / 2;
  const clash = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1 && a.z0 < b.z1 && b.z0 < a.z1;
  for (const [n, a] of list.entries()) {
    assert.ok(a.x0 >= X - W / 2 && a.x1 <= X + W / 2 && a.z0 >= z0 && a.z1 <= Z + D / 2 && a.y0 >= 0 && a.y1 <= H, `${a.kind} sticks out of the hall`);
    for (const b of list.slice(n + 1)) assert.ok(!clash(a, b), `${a.kind} and ${b.kind} overlap`);
    assert.ok(!clash(a, { x0: door.x0, x1: door.x1, y0: 0, y1: 2, z0, z1: z0 + 2.5 }), `${a.kind} blocks the door`);
  }
});

test('furniture mesh: finite, faces outward, inside its plan, small enough', () => {
  const glows = Object.fromEntries(['softbox', 'tube', 'panel', 'neon', 'line', 'night'].map((k) => [k, [1, 1, 1]]));
  const { geometry: g, blocks } = buildProps(plan, glows), p = g.attributes.position, n = g.attributes.normal, idx = g.index.array;
  for (const a of Object.values(g.attributes)) assert.ok(a.array.every(Number.isFinite), 'broken number');
  assert.ok(p.count < 110000, `${p.count} vertices`);
  assert.ok(blocks.length < 160 && blocks.every((b) => b[0] < b[3] && b[1] < b[4] && b[2] < b[5]), `${blocks.length} blocks`);
  let wrong = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]], at = (i) => [p.getX(i), p.getY(i), p.getZ(i)], A = at(a), B = at(b), C = at(c);
    const u = B.map((v, k) => v - A[k]), w = C.map((v, k) => v - A[k]), f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    if (Math.hypot(...f) < 1e-9) continue;
    const m = [0, 1, 2].map((k) => n.array[a * 3 + k] + n.array[b * 3 + k] + n.array[c * 3 + k]);
    if (f[0] * m[0] + f[1] * m[1] + f[2] * m[2] <= 0) wrong++;
  }
  assert.ok(wrong < idx.length / 3 * 0.002, `${wrong} of ${idx.length / 3} triangles face inward`);
});

/** Stands in for the renderer: notes what each draw may touch. */
function recorder() {
  let target = 'screen';
  const draws = [];
  return { draws, getRenderTarget: () => target, setRenderTarget(t) { target = t; }, render() { draws.push({ target, on: target.scissorTest, x: target.scissor.x, y: target.scissor.y, w: target.scissor.z, h: target.scissor.w }); } };
}
const bakeOf = (type) => {
  const { geometry, blocks } = buildProps(plan, Object.fromEntries(['softbox', 'tube', 'panel', 'neon', 'line', 'night'].map((k) => [k, [1, 1, 1]])));
  return createBake(plan, geometry, blocks, { type, scale: 1 });
};

test('the light is baked in short jobs: one strip per step, every texel once, the render target given back each time', () => {
  const bake = bakeOf(THREE.HalfFloatType), r = recorder(), byTarget = new Map();
  let steps = 0;
  for (const _ of bake.run(r)) {
    steps++;
    assert.equal(r.draws.length, steps, 'one draw per step');
    assert.equal(r.getRenderTarget(), 'screen', 'between two steps the game may draw');
  }
  assert.equal(r.draws.length, steps, 'no draw after the last step');
  for (const d of r.draws) byTarget.set(d.target, [...(byTarget.get(d.target) ?? []), d]);
  const [first, room, props] = byTarget.keys();
  assert.equal(byTarget.size, 3);
  assert.ok(room === bake.room && props === bake.props && first !== room, 'direct light, then the room, then the furniture');
  for (const [t, list] of byTarget) {
    let row = 0;
    for (const d of list) {
      assert.ok(d.on && d.x === 0 && d.w === t.width && d.y === row && d.h > 0, `strip at row ${d.y}, expected ${row}`);
      assert.ok(d.h <= Math.ceil(t.height / 16), `${d.h} of ${t.height} rows in one job`);
      row += d.h;
    }
    assert.equal(row, t.height, 'all rows');
    assert.equal(t.scissorTest, false, 'the finished target is whole again');
  }
});

test('all pictures of the hall take the number type the browser can draw into', () => {
  const having = (...names) => ({ extensions: { has: (n) => names.includes(n) } });
  assert.deepEqual(bakeType(having('EXT_color_buffer_float')), { type: THREE.HalfFloatType, scale: 1 });
  assert.deepEqual(bakeType(having('EXT_color_buffer_half_float')), { type: THREE.HalfFloatType, scale: 1 });
  const plainOnly = bakeType(having());
  assert.ok(plainOnly.type === THREE.UnsignedByteType && plainOnly.scale < 1);
  const bake = bakeOf(plainOnly.type);
  assert.ok(bake.room.texture.type === plainOnly.type && bake.props.texture.type === plainOnly.type);
});
