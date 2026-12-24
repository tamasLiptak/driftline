// Garage camera math (js/menu/showroom.js): angles turn the short way, the ease is clean, and every part view
// for both cars is finite, near its car, above the floor, and turns the part toward the overview's side.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const VENDOR = new URL('../vendor/', import.meta.url);
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'three') return { url: new URL('three.module.js', VENDOR).href, shortCircuit: true };
    if (specifier.startsWith('three/addons/')) return { url: new URL(`addons/${specifier.slice('three/addons/'.length)}`, VENDOR).href, shortCircuit: true };
    return next(specifier, context);
  },
});

const { createBonnet, createShowroom, wrapAngle, nearestAngle, easeInOut, focusView, overviewView, FOCUS_PARTS, FOCUS_TIME } = await import('../js/menu/showroom.js');
const { CAR_SPECS } = await import('../js/physics/specs.js');

const view = () => ({ yaw: 0, cx: 0, cy: 0, cz: 0, tx: 0, ty: 0, tz: 0 });
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

test('wrapAngle lands in (-PI, PI]', () => {
  for (const a of [0, 1, -1, Math.PI, -Math.PI, 3 * Math.PI, -7.5, 12.3, 100]) {
    const w = wrapAngle(a);
    assert.ok(w > -Math.PI - 1e-12 && w <= Math.PI + 1e-12, `${a} -> ${w}`);
    assert.ok(near(Math.cos(w), Math.cos(a), 1e-9) && near(Math.sin(w), Math.sin(a), 1e-9));
  }
});

test('nearestAngle turns at most half a turn, from any spin count', () => {
  for (const from of [0, 5.9, -3.2, 40.7, -123.4]) {
    for (const to of [-2.9, -0.5, 0, 1.2, 3.1]) {
      const t = nearestAngle(from, to);
      assert.ok(Math.abs(t - from) <= Math.PI + 1e-9, `${from} -> ${to}: ${t}`);
      assert.ok(near(Math.cos(t), Math.cos(to), 1e-9) && near(Math.sin(t), Math.sin(to), 1e-9));
    }
  }
  // 350 degrees to 10 degrees is 20 degrees forward, not 340 back.
  const deg = Math.PI / 180;
  assert.ok(near(nearestAngle(350 * deg, 10 * deg) - 350 * deg, 20 * deg));
});

test('easeInOut runs 0 to 1, monotonic, symmetric, clamped', () => {
  assert.equal(easeInOut(0), 0);
  assert.equal(easeInOut(1), 1);
  assert.equal(easeInOut(-1), 0);
  assert.equal(easeInOut(2), 1);
  assert.ok(near(easeInOut(0.5), 0.5));
  let prev = 0;
  for (let i = 1; i <= 100; i++) {
    const v = easeInOut(i / 100);
    assert.ok(v >= prev);
    assert.ok(near(v, 1 - easeInOut(1 - i / 100), 1e-12));
    prev = v;
  }
  assert.ok(FOCUS_TIME > 0.3 && FOCUS_TIME < 1);
});

test('overview keeps the old framing', () => {
  const o = overviewView(16 / 9, view());
  assert.ok(Number.isNaN(o.yaw));
  assert.deepEqual([o.cx, o.cy, o.cz, o.tx, o.ty, o.tz].map((v) => +v.toFixed(4)), [5.7, 2.1, 8.6, -1.615, 0.62, -0.765]);
});

const PARTS = FOCUS_PARTS.filter((p) => p !== 'overview');

for (const id of ['kaido86', 'brawlerV8', 'raijinGt', 'valkor']) {
  const spec = CAR_SPECS[id];
  for (const aspect of [16 / 9, 21 / 9, 1, 0.46]) {
    test(`${id} at aspect ${aspect.toFixed(2)}: every part view is sane`, () => {
      for (const part of PARTS) {
        const v = focusView(part, spec, aspect, view());
        for (const k of Object.keys(v)) assert.ok(Number.isFinite(v[k]), `${part}.${k} = ${v[k]}`);
        // The look target is on the car (allowing for the sideways pan on wide screens).
        assert.ok(Math.hypot(v.tx, v.tz) < spec.length * 0.75, `${part} target far from car`);
        assert.ok(v.ty > 0 && v.ty < spec.height, `${part} target height ${v.ty}`);
        // The camera is outside the car, above the floor, inside the fog.
        const dist = Math.hypot(v.cx - v.tx, v.cy - v.ty, v.cz - v.tz);
        assert.ok(dist > 1.5 && dist < 30, `${part} distance ${dist}`);
        assert.ok(Math.hypot(v.cx, v.cz) > spec.length * 0.55, `${part} camera inside the car`);
        assert.ok(v.cy > 0.1, `${part} camera below the floor`);
      }
    });
  }

  test(`${id}: part views look from the overview's side, close-ups are closer`, () => {
    const o = overviewView(16 / 9, view());
    const az = Math.atan2(o.cx - o.tx, o.cz - o.tz);
    const d = {};
    for (const part of PARTS) {
      const v = focusView(part, spec, 16 / 9, view());
      const a = Math.atan2(v.cx - v.tx, v.cz - v.tz);
      assert.ok(Math.abs(wrapAngle(a - az)) < 0.35, `${part} looks from ${a}, overview from ${az}`);
      d[part] = Math.hypot(v.cx - v.tx, v.cy - v.ty, v.cz - v.tz);
    }
    assert.ok(d.wheel < d.engine && d.suspension < d.engine && d.engine < d.paint, JSON.stringify(d));
  });

  test(`${id}: the wheel view aims at the front-left wheel`, () => {
    const v = focusView('wheel', spec, 1, view()); // no pan at aspect 1
    // Back into car space: undo the table turn.
    const c = Math.cos(-v.yaw), s = Math.sin(-v.yaw);
    const x = v.tx * c + v.tz * s, z = -v.tx * s + v.tz * c;
    assert.ok(Math.abs(x - spec.trackWidth / 2) < 0.15, `x ${x}`);
    assert.ok(Math.abs(z - spec.axleFront) < 0.05, `z ${z}`);
    assert.ok(Math.abs(v.ty - spec.wheelRadius) < 0.02);
  });
}

test('the bigger car gets the farther views', () => {
  for (const part of PARTS) {
    const a = focusView(part, CAR_SPECS.kaido86, 16 / 9, view()), b = focusView(part, CAR_SPECS.brawlerV8, 16 / 9, view());
    const da = Math.hypot(a.cx - a.tx, a.cy - a.ty, a.cz - a.tz), db = Math.hypot(b.cx - b.tx, b.cy - b.ty, b.cz - b.tz);
    assert.ok(db > da, part);
  }
});

test('unknown part falls back to the whole-car view', () => {
  assert.deepEqual(focusView('nope', CAR_SPECS.kaido86, 16 / 9, view()), focusView('paint', CAR_SPECS.kaido86, 16 / 9, view()));
});

/** A bay that needs three step() calls, and programs that are ready when `go` is called. */
function stage({ available = true, still = false } = {}) {
  const log = [], hands = { still, go: null };
  const bonnet = createBonnet({
    create(entry, build) {
      let left = 3;
      log.push(`create ${entry.id}`);
      return { available, build, step() { return left > 0 ? --left === 0 : true; }, setParts(b) { log.push(`parts ${b.turbo}`); }, setOpen(t) { this.open = t; }, dispose() { log.push(`dispose ${entry.id}`); } };
    },
    prepare: () => new Promise((done) => { hands.go = done; }),
    still: () => hands.still,
  });
  const run = (s, entry) => { for (let i = 0; i < Math.round(s * 60); i++) bonnet.update(1 / 60, entry); };
  const ready = async () => { hands.go(); await new Promise((r) => setTimeout(r)); };
  return { log, bonnet, run, ready, hands };
}
const CAR = { id: 'a', build: { turbo: false } }, OTHER = { id: 'b', build: { turbo: false } };

test('bonnet: built first, waits for its programs, then opens; leaving the engine shuts and frees it', async () => {
  const { log, bonnet, run, ready } = stage();
  run(1, null);
  assert.deepEqual(log, []);
  run(1, CAR);
  assert.equal(bonnet.way, 0, 'shut until the programs are there');
  await ready();
  run(0.4, CAR);
  assert.ok(bonnet.way > 0.2 && bonnet.way < 0.95, `half way ${bonnet.way}`);
  run(0.8, CAR);
  assert.equal(bonnet.way, 1);
  bonnet.setLook(CAR, { turbo: true });
  await ready();
  bonnet.setLook(OTHER, { turbo: true });
  run(0.3, null);
  assert.ok(bonnet.way > 0.1 && bonnet.way < 1);
  run(0.6, null);
  assert.deepEqual([bonnet.way, bonnet.bay], [0, null]);
  assert.deepEqual(log, ['create a', 'parts true', 'dispose a']);
});

test('bonnet: turning back half way goes on from there without a jump', async () => {
  const { bonnet, run, ready } = stage();
  run(0.2, CAR); await ready();
  let last = 0;
  for (const [s, car] of [[0.5, CAR], [0.3, null], [0.4, CAR], [0.2, null], [1, CAR]]) for (let i = 0; i < s * 60; i++) {
    bonnet.update(1 / 60, car);
    assert.ok(Math.abs(bonnet.way - last) < 0.09, `${last} to ${bonnet.way}`);
    last = bonnet.way;
  }
  assert.equal(last, 1);
});

test('nobody sits in the car on the turntable', () => {
  // A stand-in for the graphics card and the page: only the scene is looked at, when its programs are asked for.
  const all = new Proxy(function () {}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === Symbol.toPrimitive ? () => 0 : all), set: () => true, apply: () => all });
  const names = new Set(), note = (root) => root.traverse((o) => names.add(o.name)), { document, window } = globalThis;
  globalThis.document = { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => all }) };
  globalThis.window = { addEventListener() {}, removeEventListener() {} };
  try {
    createShowroom(new Proxy({ compile: note }, { get: (t, k) => t[k] ?? all, set: () => true }), CAR_SPECS).show('kaido86');
  } finally { Object.assign(globalThis, { document, window }); }
  assert.ok(names.has('interior'), 'the car is in the scene');
  assert.ok(!names.has('driver'));
});

test('bonnet: another car shuts this one first; a race or leaving the page frees at once', async () => {
  const { log, bonnet, run, ready } = stage();
  run(0.2, CAR); await ready(); run(1, CAR);
  run(0.7, OTHER);
  assert.deepEqual(log, ['create a', 'dispose a', 'create b']);
  await ready(); run(1, OTHER);
  bonnet.drop();
  assert.equal(bonnet.bay, null);
  assert.equal(log.at(-1), 'dispose b');
});

test('bonnet: left while its programs are being built, it is shut at once and freed when the renderer is done with it', async () => {
  const { log, bonnet, run, ready, hands } = stage();
  run(0.2, CAR);
  const first = bonnet.bay, done = hands.go;
  first.open = 0.5;
  bonnet.drop();
  assert.equal(bonnet.bay, null);
  assert.equal(first.open, 0);
  assert.deepEqual(log, ['create a'], 'the renderer still reads its materials');
  // The same car again before the first answer: a bay of its own, and the late answer does not open or free it.
  run(0.2, CAR);
  done(); await new Promise((r) => setTimeout(r)); run(0.1, CAR);
  assert.deepEqual(log, ['create a', 'create a', 'dispose a']);
  assert.equal(bonnet.way, 0);
  await ready(); run(1.5, CAR);
  assert.equal(bonnet.way, 1);
});

test('bonnet: a car without an engine stays shut, reduced motion cuts', async () => {
  const none = stage({ available: false });
  none.run(2, CAR);
  assert.equal(none.bonnet.way, 0);
  none.run(0.1, null);
  assert.deepEqual(none.log, ['create a', 'dispose a']);
  const cut = stage({ still: true });
  cut.run(0.2, CAR); await cut.ready(); cut.run(0.04, CAR);
  assert.equal(cut.bonnet.way, 1);
});
