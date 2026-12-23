// Surroundings in the paint (js/car/carCube.js): which faces are drawn when, what is mirrored, which materials mirror it.
import './helpers/three.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const THREE = await import('three');
const { nextFaces, isMirrored, collectAround, mirrorsSurroundings, applySurroundings, surroundingsUniforms, createCarCube } = await import('../js/car/carCube.js');
const { TIERS, tierSettings } = await import('../js/world/quality.js');

test('nextFaces visits all six faces equally and never draws more than allowed', () => {
  for (const tier of TIERS) {
    const set = tierSettings(tier).carCube;
    if (!set) continue;
    const seen = [0, 0, 0, 0, 0, 0], cycle = 6 / set.faces * set.every;
    for (let f = 0; f < cycle * 5; f++) {
      const list = nextFaces(f, set);
      assert.ok(list.length <= set.faces, tier);
      assert.equal(list.length > 0, f % set.every === 0, `${tier} frame ${f}`);
      assert.equal(new Set(list).size, list.length);
      for (const i of list) seen[i]++;
    }
    assert.deepEqual(seen, [5, 5, 5, 5, 5, 5], tier);
  }
});

test('nextFaces hands out the same lists again: nothing is allocated per frame', () => {
  const set = { faces: 2, every: 1 };
  assert.equal(nextFaces(1, set), nextFaces(4, set));
  assert.equal(nextFaces(1, { faces: 1, every: 3 }), nextFaces(2, { faces: 1, every: 3 }));
});

test('the world is mirrored; cars, ghosts, particles and drift zone marks are not', () => {
  const mesh = (material, name = '') => { const m = new THREE.Mesh(new THREE.BufferGeometry(), material); m.name = name; return m; };
  const group = (...kids) => { const g = new THREE.Group(); g.add(...kids); return g; };
  assert.equal(isMirrored(mesh(new THREE.MeshLambertMaterial())), true);
  assert.equal(isMirrored(mesh(new THREE.ShaderMaterial())), true, 'sky dome');
  assert.equal(isMirrored(group(mesh(new THREE.ShaderMaterial({ transparent: true })))), true, 'water and glow inside a place');
  assert.equal(isMirrored(mesh(new THREE.ShaderMaterial({ transparent: true }))), false, 'particles');
  assert.equal(isMirrored(mesh(new THREE.MeshLambertMaterial(), 'zoneMarks')), false);
  assert.equal(isMirrored(group(new THREE.SpotLight(), mesh(new THREE.MeshStandardMaterial()))), false, 'a car has headlights');
  for (const name of ['ghost', 'remote:p1']) { const g = group(mesh(new THREE.MeshStandardMaterial())); g.name = name; assert.equal(isMirrored(g), false, name); }
});

test('smooth and metal surfaces mirror the surroundings, cloth and matte trim do not', () => {
  const S = (o) => new THREE.MeshStandardMaterial(o);
  for (const m of [S({ roughness: 0.03 }), S({ roughness: 0.16, metalness: 1 }), new THREE.MeshPhysicalMaterial({ roughness: 0.46, clearcoat: 1 }), S({ metalness: 0.92, roughness: 0.62 })]) assert.equal(mirrorsSurroundings(m), true);
  for (const m of [S({ roughness: 0.62 }), S({ roughness: 0.95 }), S({ roughness: 0.82 }), new THREE.MeshBasicMaterial()]) assert.equal(mirrorsSurroundings(m), false);
});

test('applySurroundings keeps an earlier shader hook, patches once and shares programs between equal materials', () => {
  let ran = 0;
  const paint = new THREE.MeshPhysicalMaterial({ roughness: 0.4, clearcoat: 1 }), cloth = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  paint.onBeforeCompile = () => { ran++; };
  paint.customProgramCacheKey = () => 'paint';
  const chrome = [1, 2].map(() => new THREE.MeshStandardMaterial({ metalness: 1, roughness: 0.1 }));
  const g = new THREE.Group();
  for (const m of [paint, paint, cloth, [chrome[0], chrome[1]]]) g.add(new THREE.Mesh(new THREE.BufferGeometry(), m));
  const plain = cloth.customProgramCacheKey();
  applySurroundings(g); applySurroundings(g);
  const s = { uniforms: {}, fragmentShader: THREE.ShaderLib.physical.fragmentShader, vertexShader: '' };
  paint.onBeforeCompile(s);
  assert.equal(ran, 1);
  assert.ok(s.uniforms.uCube && s.fragmentShader.includes('samplerCube uCube'));
  assert.equal(s.fragmentShader.match(/samplerCube uCube;/g).length, 1);
  assert.notEqual(paint.customProgramCacheKey(), 'paint');
  assert.ok(paint.customProgramCacheKey().startsWith('paint'));
  assert.equal(chrome[0].customProgramCacheKey(), chrome[1].customProgramCacheKey());
  assert.equal(cloth.customProgramCacheKey(), plain);
});

test('other cars share the programs of the own one but keep the still sky', () => {
  const own = new THREE.MeshStandardMaterial({ metalness: 1, roughness: 0.1 }), other = own.clone();
  applySurroundings(new THREE.Group().add(new THREE.Mesh(new THREE.BufferGeometry(), own)));
  applySurroundings(new THREE.Group().add(new THREE.Mesh(new THREE.BufferGeometry(), other)), { still: true });
  assert.equal(other.customProgramCacheKey(), own.customProgramCacheKey());
  const build = (m) => { const s = { uniforms: {}, fragmentShader: THREE.ShaderLib.physical.fragmentShader, vertexShader: '' }; m.onBeforeCompile(s); return s; };
  const a = build(own), b = build(other);
  assert.equal(a.fragmentShader, b.fragmentShader);
  assert.equal(a.uniforms.uCubeSet, surroundingsUniforms.uCubeSet);
  assert.notEqual(b.uniforms.uCubeSet, surroundingsUniforms.uCubeSet);
  assert.equal(b.uniforms.uCubeSet.value.x, 0);
});

test('without settings or float targets there is no cube', () => {
  const renderer = { extensions: { has: () => false } };
  assert.equal(createCarCube(renderer, null), null);
  assert.equal(createCarCube(renderer, { size: 64, faces: 1, every: 3 }), null);
});

test('collectAround lists every visible light, the sky and what is near; far land, plants, small posts and cars are left out', () => {
  const scene = new THREE.Scene(), mesh = (x, extra = {}) => { const m = new THREE.Mesh(new THREE.SphereGeometry(2, 4, 3), new THREE.MeshLambertMaterial()); m.geometry.computeBoundingSphere(); m.position.x = x; return Object.assign(m, extra); };
  const near = mesh(20), far = mesh(900), sky = mesh(900, { frustumCulled: false }), plant = mesh(5), hidden = new THREE.Group(), car = new THREE.Group(), old = new THREE.Group();
  plant.geometry.setAttribute('aTree', plant.geometry.attributes.normal);
  const post = (material) => { const p = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 4, 3), material, 1); p.geometry.computeBoundingSphere(); p.computeBoundingSphere(); return p; };
  const reflector = post(new THREE.MeshLambertMaterial()), lamp = post(new THREE.MeshBasicMaterial());
  hidden.visible = old.visible = false; hidden.add(mesh(3));
  const beam = new THREE.SpotLight(), sun = new THREE.DirectionalLight();
  car.add(beam, mesh(0)); old.add(new THREE.SpotLight());
  const field = new THREE.Group(), tree = post(new THREE.MeshLambertMaterial()); field.name = 'trees'; field.add(tree);
  scene.add(sun, near, far, sky, plant, reflector, lamp, hidden, car, old, field);
  scene.updateMatrixWorld();
  const out = [], trees = [];
  collectAround(scene, { x: 0, z: 0 }, out, trees);
  assert.deepEqual(new Set(out), new Set([sun, near, sky, lamp, beam]));
  assert.deepEqual(trees, [tree]);
});
