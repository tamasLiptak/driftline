// Ground cover, rocks and the long shapes along the pass (js/world/ground.js) and that every ground mesh carries them.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/three.mjs';
// The drawn stand-ins of the photos need a canvas; nothing here looks at their pixels.
globalThis.document ??= { createElement: () => ({ getContext: () => ({ fillRect() {}, putImageData() {}, createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) }) }) };
const THREE = await import('three');
const { ALL_TRACKS } = await import('../js/track/trackDefs.js');
const { buildTrack } = await import('../js/track/buildTrack.js');
const { planRoadside } = await import('../js/world/roadsidePlan.js');
const { createTerrain } = await import('../js/world/terrain.js');
const { createRoad } = await import('../js/world/road.js');
const { asphaltTextures } = await import('../js/world/textures.js');
const { coverAt, rockShape, ROCK_SHAPES, chains, along, ribbon } = await import('../js/world/ground.js');

const byId = (id) => buildTrack(ALL_TRACKS.find((d) => d.id === id));
const pass = byId('kurogane-pass');
const beside = (d, l) => { const p = pass.pointAt(d); return coverAt(pass, p.x + p.nx * l, p.z + p.nz * l); };

test('coverAt: petals beside the cherry tunnel, none in the cedar forest', () => {
  for (let d = 2900; d <= 3100; d += 10) for (const l of [6, 7, -6, -7]) assert.ok(beside(d, l)[1] > 0.5, `petals ${beside(d, l)[1]} at ${d}/${l}`);
  for (let d = 200; d <= 400; d += 10) for (const l of [6, -6, 20]) assert.ok(beside(d, l)[1] < 0.05, `petals at ${d}/${l}`);
  assert.ok(beside(300, 15)[0] > 0.4, 'litter under the cedars');
  assert.ok(beside(2350, 12)[2] > 0.5 && beside(300, 12)[2] < 0.05, 'bamboo litter in the bamboo only');
});

test('coverAt: always 0..1, the same every time, 0 on circuits', () => {
  for (let d = -20; d < pass.length + 20; d += 23) {
    for (const l of [-60, -5, 0, 5, 60]) {
      const c = beside(d, l);
      assert.ok(c.length === 4 && c.every((v) => v >= 0 && v <= 1), `${c}`);
      assert.deepEqual(beside(d, l), c);
    }
  }
  for (const { id } of ALL_TRACKS.filter((t) => t.kind !== 'pass')) {
    const t = byId(id);
    for (let d = 0; d < t.length; d += 50) { const p = t.pointAt(d); assert.deepEqual(coverAt(t, p.x + p.nx * 8, p.z + p.nz * 8), [0, 0, 0, 0]); }
  }
});

test('every ground mesh of a pass has aGround and aCover', () => {
  const scene = new THREE.Scene(), blank = new THREE.Texture();
  const terrain = createTerrain(scene, pass, { grass: blank, gravel: blank, noise: blank });
  const shoulder = new THREE.PlaneGeometry(4, 4, 4, 4);
  terrain.fillAttr(shoulder);
  const list = [shoulder];
  scene.traverse((o) => { if (o.material === terrain.material) list.push(o.geometry); });
  assert.ok(list.length > 5);
  for (const g of list) for (const a of ['aGround', 'aCover']) assert.ok(g.attributes[a]?.itemSize === 4 && g.attributes[a].count === g.attributes.position.count, a);
  terrain.dispose();
});

test('asphalt: every shader edit finds its place, 5 pictures of its own, the mirror mark stays', () => {
  const scene = new THREE.Scene(), road = createRoad(scene, pass, { asphalt: asphaltTextures(), noise: new THREE.Texture() }, new THREE.MeshBasicMaterial(), () => {});
  const materials = new Set();
  scene.traverse((o) => { if (o.geometry?.attributes.aRoad) materials.add(o.material); });
  assert.ok(materials.size >= 1);
  for (const m of materials) {
    const plain = THREE.ShaderLib.standard, s = { uniforms: {}, vertexShader: plain.vertexShader, fragmentShader: plain.fragmentShader };
    m.onBeforeCompile(s);
    for (const own of ['vRoad = aRoad', 'uniform sampler2D', 'float grain', 'roughnessFactor = mix(rough', 'iblIrradiance += uSkyLight', 'normal + (viewMatrix', 'gl_FragColor.a = 1.0 +']) {
      assert.ok((s.vertexShader + s.fragmentShader).includes(own), own);
    }
    assert.equal(Object.values(s.uniforms).filter((u) => u.value?.isTexture).length, 5);
    assert.ok(!m.map && !m.normalMap, 'three.js reads none by itself');
    for (const name of Object.keys(s.uniforms)) assert.ok(new RegExp(`\\b${name}\\b`).test(s.fragmentShader), `${name} is used`);
  }
  road.dispose();
});

test('rocks: at least 6 different closed shapes, 500 triangles at most', () => {
  assert.ok(ROCK_SHAPES >= 6);
  const seen = new Set();
  for (let i = 0; i < ROCK_SHAPES; i++) {
    const g = rockShape(i), p = g.attributes.position, tris = g.index.count / 3, edges = new Map();
    assert.ok(tris >= 200 && tris <= 500, `${tris} triangles`);
    assert.ok(p.array.every(Number.isFinite) && g.attributes.normal.array.every(Number.isFinite));
    for (let k = 0; k < g.index.count; k += 3) for (let e = 0; e < 3; e++) {
      const a = g.index.getX(k + e), b = g.index.getX(k + (e + 1) % 3), key = a < b ? `${a},${b}` : `${b},${a}`;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
    assert.ok([...edges.values()].every((n) => n === 2), `rock ${i} has a gap`);
    seen.add(p.array.slice(0, 60).join());
  }
  assert.equal(seen.size, ROCK_SHAPES);
});

test('gutters and retaining walls join: neighbours in one chain, no step along it', () => {
  const plan = planRoadside(pass, 'medium');
  for (const [kind, gap] of [['gutter', 2.6], ['retaining', 4.6]]) {
    const items = plan.filter((i) => i.kind === kind), runs = chains(pass, items, gap);
    assert.equal(runs.reduce((a, r) => a + r.length, 0), items.length, 'every item is used once');
    assert.ok(runs.length < items.length / 4, `${kind}: ${runs.length} chains of ${items.length}`);
    for (const run of runs) {
      const frames = along(pass, pass.heightAt, run, 1, 1);
      for (let i = 1; i < frames.length; i++) {
        const a = frames[i - 1], b = frames[i];
        assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 1.6 && Math.abs(a.y - b.y) < 0.3, `${kind} step at ${a.dist}`);
        assert.ok(b.s > a.s);
      }
      for (const it of run) assert.ok(frames.some((f) => Math.hypot(f.x - it.x, f.z - it.z) < 1), `${kind} left its place`);
    }
  }
});

test('ribbon: pieces share their border vertices and normals', () => {
  const list = ribbon(50, 3, (i, j, o) => { o.x = i; o.y = j + Math.sin(i); o.z = Math.cos(i * 0.3); o.e[0] = i; o.e[1] = j; }, 20);
  assert.ok(list.length === 3);
  const row = (p, last, a) => { const g = p.geometry.attributes[a], n = g.count, v = new THREE.Vector3(), out = []; for (let j = 0; j < 3; j++) { v.fromBufferAttribute(g, last ? n - 3 + j : j); if (a === 'position') v.applyMatrix4(p.m); out.push(...v.toArray().map((x) => Math.round(x * 1e3))); } return out; };
  for (let k = 1; k < list.length; k++) for (const a of ['position', 'normal']) assert.deepEqual(row(list[k - 1], true, a).map((x) => x + 0), row(list[k], false, a).map((x) => x + 0));
});
