// Garage look: wheel presets, the rim swap, paint layers and carView.setLook. Node has no import map and no canvas:
// 'three' is pointed at the vendored file, and a do-nothing 2D canvas stands in for the drawn textures.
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

// Every drawing call is accepted and ignored; measureText gives a width so text fitting works.
const ctx = new Proxy(function () {}, {
  get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === Symbol.toPrimitive ? () => 0 : ctx),
  set: () => true,
  apply: () => ctx,
});
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }) };

const THREE = await import('three');
const { WHEEL_PRESETS, wheelStyle, rimGeometry, createWheels } = await import('../js/car/wheels.js');
const { paintLayers } = await import('../js/car/paint.js');
const { createCarView, COILOVER_DROP } = await import('../js/car/carView.js');
const { DESIGNS } = await import('../js/car/designs.js');
const { buildModel } = await import('../js/car/model.js');
const { createCar } = await import('../js/physics/state.js');
const { CAR_SPECS, buildSpec } = await import('../js/physics/specs.js');
const { WHEELS, WHEEL_COLORS, defaultBuild } = await import('../js/car/build.js');

const IDS = ['kaido86', 'brawlerV8', 'raijinGt', 'valkor'];
const finite = (g) => {
  const a = g.attributes.position.array;
  for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) return false;
  return a.length > 0;
};
const disposed = (g) => { const box = { hit: false }; g.addEventListener('dispose', () => { box.hit = true; }); return box; };

test('the four presets are the non-stock wheel ids', () => {
  assert.deepEqual(Object.keys(WHEEL_PRESETS).sort(), WHEELS.filter((w) => w !== 'stock').sort());
});

test('every preset gives finite rim and caliper geometry on both cars, with vertex colours', () => {
  for (const id of IDS) {
    for (const wheel of WHEELS) {
      const parts = rimGeometry(DESIGNS[id], wheelStyle(id, { wheel, wheelColor: 1 }));
      assert.ok(finite(parts.rim), `${id} ${wheel} rim`);
      assert.ok(finite(parts.caliper), `${id} ${wheel} caliper`);
      assert.equal(parts.rim.attributes.color.count, parts.rim.attributes.position.count);
      // Inside the tire: the rim stays within the wheel radius.
      parts.rim.computeBoundingSphere();
      assert.ok(parts.rim.boundingSphere.radius < DESIGNS[id].wheelY * 1.05, `${id} ${wheel} fits`);
      parts.rim.dispose(); parts.caliper.dispose();
    }
  }
});

test('presets keep each car rim size; stock ignores the wheel colour', () => {
  for (const id of IDS) {
    const stock = wheelStyle(id, { wheel: 'stock', wheelColor: 2 });
    assert.equal(stock.key, 'stock');
    assert.equal(wheelStyle(id, { wheel: 'stock', wheelColor: 0 }).color, stock.color);
    for (const wheel of Object.keys(WHEEL_PRESETS)) {
      for (let c = 0; c < WHEEL_COLORS.length; c++) {
        const st = wheelStyle(id, { wheel, wheelColor: c });
        assert.equal(st.rim, stock.rim);
        assert.equal(st.color, WHEEL_COLORS[c].hex);
      }
    }
    assert.equal(wheelStyle(id, { wheel: 'nope' }).key, 'stock');
  }
});

test('wheelSet.setLook swaps the geometry of every wheel and disposes the old one; same look is a no-op', () => {
  for (const id of IDS) {
    const set = createWheels(DESIGNS[id], id, { wheel: 'stock' });
    const wheels = [1, -1, 1, -1].map((s) => set.make(s));
    const meshes = () => wheels.flatMap((w) => { const out = []; w.root.traverse((o) => o.isMesh && out.push(o)); return out; });
    const mats = new Set(meshes().map((m) => m.material));
    const [tire, rim0, cal0] = set.geometries;
    const a = disposed(rim0), b = disposed(cal0), t = disposed(tire);
    assert.equal(set.setLook({ wheel: 'mesh', wheelColor: 1 }), true);
    assert.ok(a.hit && b.hit, 'old rim and caliper disposed');
    assert.ok(!t.hit, 'tire kept');
    const [, rim1, cal1] = set.geometries;
    for (const m of meshes()) assert.ok([tire, rim1, cal1].includes(m.geometry), 'every mesh on the current geometry');
    assert.deepEqual(new Set(meshes().map((m) => m.material)), mats, 'same material instances');
    const c = disposed(rim1);
    assert.equal(set.setLook({ wheel: 'mesh', wheelColor: 1 }), false);
    assert.ok(!c.hit);
    assert.equal(set.geometries[1], rim1);
    set.dispose();
  }
});

test('wheelSet.drop: a wheel that was given back is left alone, every other one still gets the new rim', () => {
  const set = createWheels(DESIGNS.kaido86, 'kaido86', { wheel: 'stock' }), wheels = [1, -1, 1, -1, 1].map((s) => set.make(s)), rim = (w) => w.spin.children[1].geometry, old = rim(wheels[1]);
  set.drop(wheels[1]);
  set.drop(wheels[1]); // twice does no harm
  set.setLook({ wheel: 'dish', wheelColor: 2 });
  assert.deepEqual(wheels.map((w) => rim(w) === set.geometries[1]), [true, false, true, true, true]);
  assert.equal(rim(wheels[1]), old);
  set.dispose();
});

test('paint layers: livery off keeps gaps, vents and the Kaido two-tone, drops stripes, stickers and flank', () => {
  for (const id of IDS) {
    const on = paintLayers(id, true), off = paintLayers(id, false);
    assert.ok(on.stickers && !off.stickers);
    assert.ok(off.gaps && off.vents);
    assert.ok(!off.pinstripe && !off.flank);
  }
  assert.ok(paintLayers('kaido86', false).twoTone);
  assert.ok(paintLayers('kaido86', true).pinstripe);
  assert.ok(paintLayers('brawlerV8', true).flank && !paintLayers('brawlerV8', true).twoTone);
});

test('carView.setLook: no-op twice, keeps material instances, hides stickers, coilover drop', () => {
  for (const id of IDS) {
    const scene = new THREE.Scene();
    const view = createCarView(scene, CAR_SPECS[id], { build: defaultBuild(id) });
    const lean = view.group.children[0];
    const mats = () => { const s = new Set(); view.group.traverse((o) => { for (const m of [].concat(o.material ?? [])) s.add(m); }); return s; };
    const lights = () => { let n = 0; view.group.traverse((o) => { if (o.isLight) n++; }); return n; };
    const before = mats(), nLights = lights(), y0 = lean.position.y, eye0 = view.eye.y;
    assert.equal(view.setLook(defaultBuild(id)), false, 'default build on a default view');
    const b = { ...defaultBuild(id), paint: 5, livery: false, wheel: 'dish', wheelColor: 2, suspension: 'coilover' };
    assert.equal(view.setLook(b), true);
    assert.equal(view.setLook(b), false, 'same build twice');
    assert.ok(Math.abs(lean.position.y - (y0 - COILOVER_DROP)) < 1e-9);
    assert.ok(Math.abs(view.eye.y - (eye0 - COILOVER_DROP)) < 1e-9);
    let stickers = 0;
    view.group.traverse((o) => { if (o.isMesh && o.visible === false && o.material?.map) stickers++; });
    assert.ok(stickers >= 1, 'sticker mesh hidden');
    assert.deepEqual(mats(), before, 'same material instances');
    assert.equal(lights(), nLights);
    view.setLook(defaultBuild(id));
    assert.ok(Math.abs(lean.position.y - y0) < 1e-9);
    view.dispose();
  }
});

test('front wipers at rest are left out in the cockpit while the drawn ones sweep in the rain, and there in every other view', () => {
  for (const id of ['kaido86', 'raijinGt']) {
    const view = createCarView(new THREE.Scene(), CAR_SPECS[id], { build: defaultBuild(id) }), car = createCar(CAR_SPECS[id], 'arcade', { pos: { x: 0, y: 0, z: 0 }, yaw: 0 });
    const blade = buildModel(CAR_SPECS[id], '#ffffff').seat.cabin.point(0, 0.105, new THREE.Vector3()), p = new THREE.Vector3();
    /** Black triangles drawn at a place of the windscreen where only a wiper lies. */
    const lying = () => {
      let n = 0;
      view.group.traverse((o) => {
        const g = o.geometry;
        if (!o.isMesh || !o.visible || !g.index || o.material.color?.getHexString() !== '131416') return;
        for (let i = 0; i < Math.min(g.index.count, g.drawRange.count); i += 3) if (p.fromBufferAttribute(g.attributes.position, g.index.getX(i)).distanceTo(blade) < 0.02) n++;
      });
      return n;
    };
    const show = (mode, rain) => { view.setView(mode); view.rain = rain; view.update(car, 0.016); return lying(); };
    const all = show('chase', 0);
    assert.ok(all > 10, `${id}: ${all} triangles`);
    for (const [mode, rain, n] of [['cockpit', 0, all], ['cockpit', 0.6, 0], ['chase', 0.6, all], ['hood', 0.6, all], ['cockpit', 1, 0]]) assert.equal(show(mode, rain), n, `${id}: ${mode}, rain ${rain}`);
    view.setLook({ ...defaultBuild(id), wing: 'race' });
    assert.equal(show('cockpit', 1), 0, `${id}: with other parts`);
    assert.equal(show('cockpit', 0), all, `${id}: dry again`);
    view.dispose();
  }
});

test('createCarView: build wins over color, color alone still works', () => {
  const v1 = createCarView(new THREE.Scene(), CAR_SPECS.kaido86, { color: '#123456' });
  assert.equal(v1.look, null);
  v1.dispose();
  const v2 = createCarView(new THREE.Scene(), CAR_SPECS.kaido86, { color: '#123456', build: { paint: 3, wheel: 'six' } });
  assert.equal(v2.look.paint, 3);
  assert.equal(v2.wheels.look, 'six:bronze');
  v2.dispose();
});

test('carView.setLook with the driven spec: the body sits COILOVER_DROP low whatever spec the view was made with', () => {
  for (const id of IDS) {
    const coil = { ...defaultBuild(id), suspension: 'coilover' };
    const stockSpec = CAR_SPECS[id], coilSpec = buildSpec(id, coil);
    assert.ok(coilSpec.restHeight < stockSpec.restHeight, 'the coilover lowers the centre of mass');
    // Body above the ground = the driven car's centre-of-mass height + the body offset below it.
    const ground = (view, driven) => driven.restHeight + view.group.children[0].position.y;
    const a = createCarView(new THREE.Scene(), stockSpec, { build: defaultBuild(id) });
    const b = createCarView(new THREE.Scene(), coilSpec, { build: coil });
    const stockGround = ground(a, stockSpec);
    a.setLook(coil, coilSpec);
    assert.ok(Math.abs(ground(a, coilSpec) - (stockGround - COILOVER_DROP)) < 1e-9, 'stock-made view, coilover on');
    assert.ok(Math.abs(ground(b, coilSpec) - ground(a, coilSpec)) < 1e-9, 'same as a view made with the coilover');
    b.setLook(defaultBuild(id), stockSpec);
    assert.ok(Math.abs(ground(b, stockSpec) - stockGround) < 1e-9, 'coilover-made view, coilover off');
    a.dispose(); b.dispose();
  }
});

test('body parts: every variant swaps geometry in the same meshes and materials, moves the flames, never adds a light', async () => {
  const { BODY_SLOTS, bodyParts } = await import('../js/car/build.js');
  const PIPES = { kaido86: { stock: 1, twin: 2, big: 1 }, brawlerV8: { stock: 2, quad: 4, center: 2 }, raijinGt: { stock: 1, twin: 2, quad: 4 }, valkor: { stock: 4, big: 2, center: 4 } };
  for (const id of IDS) {
    const scene = new THREE.Scene();
    const view = createCarView(scene, CAR_SPECS[id], { build: defaultBuild(id) });
    const meshes = () => { const a = []; view.group.traverse((o) => { if (o.isMesh && o.parent?.name !== 'flames') a.push(o); }); return a; };
    const mats = () => new Set(meshes().map((o) => o.material));
    const lights = () => { let n = 0; scene.traverse((o) => { if (o.isLight) n++; }); return n; };
    const before = meshes(), m0 = mats(), n0 = lights();
    for (const slot of BODY_SLOTS) for (const v of bodyParts(slot, id).slice(1)) {
      const paint = meshes().find((o) => o.material === m0.values().next().value) ?? before[0];
      const old = before.map((o) => o.geometry), gone = old.map(disposed);
      assert.equal(view.setLook({ ...defaultBuild(id), [slot]: v }), true, `${id} ${slot} ${v}`);
      assert.equal(view.setLook({ ...defaultBuild(id), [slot]: v }), false, 'same parts twice');
      const now = meshes().filter((o) => o.parent?.name !== 'flames');
      for (const o of before) assert.ok(now.includes(o), 'same mesh objects');
      assert.deepEqual(mats(), m0, `${id} ${slot} ${v}: same material instances`);
      assert.equal(lights(), n0, 'no new light');
      assert.ok(gone.some((g) => g.hit), 'old geometry disposed');
      for (const o of now) if (o.visible && o.geometry.attributes.position) assert.ok(finite(o.geometry), `${id} ${slot} ${v}: finite`);
      const want = slot === 'exhaust' ? PIPES[id][v] : PIPES[id].stock;
      assert.equal(view.flames.pools.bursts, want, `${id} ${slot} ${v}: one flame per pipe`);
      assert.ok(paint);
      view.setLook(defaultBuild(id));
      assert.equal(view.flames.pools.bursts, PIPES[id].stock);
    }
    view.dispose();
  }
});

test('body parts: stock parts build exactly the model without parts', async () => {
  const { buildModel } = await import('../js/car/model.js');
  for (const id of IDS) {
    const a = buildModel(CAR_SPECS[id], '#c2181b', true), b = buildModel(CAR_SPECS[id], '#c2181b', true, defaultBuild(id));
    const sizes = (m) => { const s = []; m.group.traverse((o) => { if (o.isMesh) s.push(o.geometry.attributes.position?.count ?? 0); }); return s; };
    assert.deepEqual(sizes(b), sizes(a), id);
    assert.equal(b.tips.length, a.tips.length);
    const c = buildModel(CAR_SPECS[id], '#c2181b', true, { wing: 'clean' });
    assert.ok(sizes(c).reduce((x, y) => x + y) < sizes(a).reduce((x, y) => x + y), `${id}: no wing, fewer vertices`);
    for (const m of [a, b, c]) m.dispose();
  }
});
