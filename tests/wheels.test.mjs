// Rims, tires and brakes: closed the right way round, inside their limits, one program, one glow per wheel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './helpers/three.mjs';

const ctx = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : ctx), set: () => true, apply: () => ctx });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }) };

const { createWheels, rimGeometry, wheelStyle } = await import('../js/car/wheels.js');
const { DESIGNS } = await import('../js/car/designs.js');
const { WHEELS, WHEEL_COLORS } = await import('../js/car/build.js');

const IDS = ['kaido86', 'brawlerV8', 'raijinGt', 'valkor'];
const tris = (g) => g.index.count / 3;
/** Share of triangles whose winding looks to the same side as their normals, and the smallest length of a normal. */
function facing(g) {
  const p = g.attributes.position.array, n = g.attributes.normal.array, at = g.index.array;
  let good = 0, all = 0, short = 1;
  for (let i = 0; i < n.length; i += 3) short = Math.min(short, Math.hypot(n[i], n[i + 1], n[i + 2]));
  for (let i = 0; i < at.length; i += 3) {
    const [a, b, c] = [at[i] * 3, at[i + 1] * 3, at[i + 2] * 3], u = [0, 1, 2].map((k) => p[b + k] - p[a + k]), v = [0, 1, 2].map((k) => p[c + k] - p[a + k]);
    const f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], area = Math.hypot(...f);
    if (area < 1e-9) continue; // the tip of a cone
    all++;
    if ([0, 1, 2].reduce((s, k) => s + f[k] * (n[a + k] + n[b + k] + n[c + k]), 0) > 0) good++;
  }
  return { good: good / all, short };
}

test('every surface is wound to the side its normals look to, with normals of full length', () => {
  for (const id of IDS) for (const wheel of WHEELS) {
    const set = createWheels(DESIGNS[id], id, { wheel });
    for (const [k, g] of set.geometries.entries()) {
      const f = facing(g), what = `${id} ${wheel} ${['tire', 'rim', 'caliper'][k]}`;
      assert.ok(f.good > 0.995, `${what}: ${f.good}`);
      assert.ok(f.short > 0.95, `${what}: normal ${f.short}`);
    }
    set.dispose();
  }
});

test('a wheel stays under 14k triangles, tire and brake included, and keeps radius and width', () => {
  for (const id of IDS) for (const wheel of WHEELS) {
    const d = DESIGNS[id], set = createWheels(d, id, { wheel }), [tire, rim, caliper] = set.geometries;
    assert.ok(tris(tire) + tris(rim) + tris(caliper) <= 14000, `${id} ${wheel}: ${tris(tire)} + ${tris(rim)} + ${tris(caliper)}`);
    const p = tire.attributes.position.array;
    let rad = 0, half = 0;
    for (let i = 0; i < p.length; i += 3) { rad = Math.max(rad, Math.hypot(p[i + 1], p[i + 2])); half = Math.max(half, Math.abs(p[i])); }
    assert.ok(Math.abs(rad - d.wheelY) < 0.0005, `${id} radius ${rad}`);
    assert.ok(Math.abs(half - d.tireWidth / 2) < 0.0005, `${id} half width ${half}`);
    // Nothing of the rim stands out of the tire's face.
    rim.computeBoundingBox();
    assert.ok(rim.boundingBox.max.x < half, `${id} ${wheel} rim sticks out ${rim.boundingBox.max.x}`);
    set.dispose();
  }
});

test('the caliper stands free: inside the barrel, behind the spokes', () => {
  for (const id of IDS) for (const wheel of WHEELS) {
    const d = DESIGNS[id], st = wheelStyle(id, { wheel }), parts = rimGeometry(d, st), c = parts.caliper.attributes.position.array,
        s = parts.rim.attributes.position.array;
    let out = 0, front = -1;
    for (let i = 0; i < c.length; i += 3) { out = Math.max(out, Math.hypot(c[i + 1], c[i + 2])); front = Math.max(front, c[i]); }
    assert.ok(out < d.wheelY * st.rim - 0.013, `${id} ${wheel} barrel`);
    // Back of the spokes and hub over the caliper's radii: nothing of the rim that is in front of the disc lies behind the caliper's face.
    let back = 1;
    const disc = front - 0.012;
    for (let i = 0; i < s.length; i += 3) { const rad = Math.hypot(s[i + 1],
        s[i + 2]); if (s[i] > disc && rad > out * 0.72 && rad < out * 0.97) back = Math.min(back, s[i]); }
    assert.ok(back > front - 0.001, `${id} ${wheel}: spokes from ${back}, caliper to ${front}`);
  }
});

test('each wheel has its own glow and dirt, neutral at first; numbers move, materials and programs do not', () => {
  const set = createWheels(DESIGNS.raijinGt, 'raijinGt', {}), wheels = [1, -1, 1, -1].map((s) => set.make(s));
  const rims = wheels.map((w) => w.spin.children[1]), metal = rims[0].material, version = metal.version;
  const uniforms = (m) => { const s = { uniforms: {}, vertexShader: '', fragmentShader: '' }; m.onBeforeCompile(s); return s.uniforms;
      }, { uWheel } = uniforms(metal);
  // What the program holds after each wheel is drawn: uploaded by three.js for the first (another program was in use), by hand after that.
  const program = { program: {}, getUniforms: () => ({ setValue: (gl, name, v) => { assert.equal(name, 'uWheel'); held = [v.x, v.y]; } }) };
  let held = null, inUse = null;
  const renderer = { properties: { get: () => ({ currentProgram: program }) }, getContext: () => ({ CURRENT_PROGRAM: 1, getParameter: () => inUse }) };
  const draw = (mesh, material = metal) => { mesh.onBeforeRender(renderer, null, null, null, material);
      if (inUse !== program.program) { held = [uWheel.value.x, uWheel.value.y]; inUse = program.program; } return held; };
  assert.ok(wheels.every((w) => [...w.spin.children].slice(1).concat(w.root.children[0].children.find((o) => o.isMesh)).every((o) => o.material === metal)), 'one material for all rims and calipers');
  for (const r of rims) assert.deepEqual(draw(r), [0, 0]);
  set.setGlow(2, 0.7); wheels[1].setGlow(0.3); wheels[0].setGlow(NaN); set.setGlow(9, 1); wheels[3].setGlow(4);
  inUse = null;
  assert.deepEqual(rims.map((r) => draw(r)[0]), [0, 0.3, 0.7, 1]);
  set.setDirt(0.5);
  assert.deepEqual(rims.map((r) => draw(r)[1]), [0.5, 0.5, 0.5, 0.5]);
  assert.equal(uniforms(wheels[0].spin.children[0].material).uTireDirt.value, 0.5, 'the tire too');
  held = 'untouched';
  assert.equal(draw(rims[0], {}), 'untouched', 'nothing is handed over when another material draws the mesh');
  assert.equal(metal.version, version);
});

test('the caliper sits behind the axle on both sides and does not roll', () => {
  const set = createWheels(DESIGNS.brawlerV8, 'brawlerV8', {});
  for (const side of [1, -1]) {
    const w = set.make(side), caliper = w.root.children[0].children.find((o) => o.isMesh);
    w.spin.rotation.x = 2;
    w.root.updateMatrixWorld(true);
    const box = caliper.geometry.boundingBox ?? (caliper.geometry.computeBoundingBox(), caliper.geometry.boundingBox),
      mid = box.min.clone().add(box.max).multiplyScalar(0.5).applyMatrix4(caliper.matrixWorld);
    assert.ok(mid.z < -0.1 && mid.y > 0.02, `side ${side}: ${mid.toArray()}`);
  }
});

test('every finish has its own machined edge', () => {
  const edges = WHEEL_COLORS.map((c, wheelColor) => wheelStyle('kaido86', { wheel: 'six', wheelColor }).edge);
  assert.equal(new Set(edges).size, WHEEL_COLORS.length);
  assert.ok(edges.every(Boolean));
});
