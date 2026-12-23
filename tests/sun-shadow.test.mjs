// The still sun shadow of the whole pass (js/world/sunShadow.js): its frame, its neutral state, its place in the shaders.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/three.mjs';
const THREE = await import('three');
const { sunBox, sunShadowUniforms, sunCasters, attachSunShadow, SUN_SHADOW_GLSL } = await import('../js/world/sunShadow.js');
const { attachHaze } = await import('../js/world/haze.js');
const { MOODS } = await import('../js/world/moods.js');
const { TRACK_DEFS } = await import('../js/track/trackDefs.js');
const { buildTrack } = await import('../js/track/buildTrack.js');

const track = buildTrack(TRACK_DEFS.find((d) => d.kind === 'pass'));
const ys = track.points.map((p) => p.y);
const bounds = { ...track.bounds, minY: Math.min(...ys) - 40, maxY: Math.max(...ys) + 40 };

test('every point of the pass lies in the frame for all sun directions, and nearer to the sun means less depth', () => {
  for (const [name, mood] of Object.entries(MOODS)) {
    const box = sunBox(bounds, mood.sunDir, 4096), p = new THREE.Vector3();
    assert.ok(box.matrix.elements.every(Number.isFinite) && box.far > box.near, name);
    assert.ok(box.texel > 0.05 && box.texel < 0.5, `${name}: ${box.texel} m per texel`);
    for (const x of [bounds.minX, bounds.maxX]) for (const y of [bounds.minY, bounds.maxY]) for (const z of [bounds.minZ, bounds.maxZ]) {
      p.set(x, y, z).applyMatrix4(box.matrix);
      for (const v of p.toArray()) assert.ok(v >= 0 && v <= 1, `${name}: ${p.toArray()}`);
      const q = new THREE.Vector3(x, y, z).addScaledVector(mood.sunDir, 10).applyMatrix4(box.matrix);
      assert.ok(q.z < p.z && Math.abs(q.x - p.x) + Math.abs(q.y - p.y) < 1e-6, `${name}: along the sun only the depth changes`);
      assert.ok(Math.abs((p.z - q.z) * (box.far - box.near) - 10) < 1e-6, `${name}: depth is in metres`);
    }
  }
});

test('the frame also works for a sun straight above and one on the horizon', () => {
  for (const d of [[0, 1, 0], [0, -1, 0], [1, 0, 0], [0.6, 1e-9, -0.8]]) {
    assert.ok(sunBox(bounds, new THREE.Vector3(...d), 1024).matrix.elements.every(Number.isFinite), d.join());
  }
});

test('without a baked map everything is fully lit, and the map is a valid texture all the same', () => {
  assert.equal(sunShadowUniforms.uSunShadow.value.x, 0);
  assert.equal(sunShadowUniforms.uSunHere.value.x, 0);
  const map = sunShadowUniforms.uSunMap.value;
  assert.ok(map.isDepthTexture && map.compareFunction === THREE.LessEqualCompare && map.version > 0);
});

test('every lit material shares the live values, also after three.js clones its uniforms', () => {
  for (const k of ['lambert', 'standard', 'physical', 'toon', 'phong']) {
    const u = THREE.UniformsUtils.clone(THREE.ShaderLib[k].uniforms);
    for (const n in sunShadowUniforms) assert.equal(u[n]?.value, sunShadowUniforms[n].value, `${k}.${n}`);
  }
  assert.match(THREE.ShaderChunk.lights_fragment_begin, /sunShadowFrom\(/);
  assert.match(THREE.ShaderChunk.lights_pars_begin, /uniform highp sampler2DShadow uSunMap/);
  assert.match(SUN_SHADOW_GLSL, /float sunShadowAt\(\s*vec3 \w+\s*\)/);
});

test('only the scene of the world reads the shadow while it renders', () => {
  const scene = new THREE.Scene(), here = sunShadowUniforms.uSunHere.value;
  const shade = attachSunShadow({ sunDir: MOODS.dusk.sunDir, range: 46 });
  const haze = attachHaze(scene, { sunDir: MOODS.dusk.sunDir, glow: new THREE.Color(), mist: 0, mistHeight: 5 }, shade);
  shade.setFocus({ x: 1, y: 2, z: 3 });
  assert.equal(here.x, 0);
  scene.onBeforeRender();
  assert.equal(here.x, 1);
  assert.equal(sunShadowUniforms.uSunNear.value.x, 1);
  scene.onAfterRender();
  assert.equal(here.x, 0);
  haze.dispose();
  shade.dispose();
});

test('what casts: solid lit surfaces, also hidden ones; not water, sky, small plants, wires or things that opted out', () => {
  const root = new THREE.Group(), geo = new THREE.BoxGeometry(), add = (m, o = {}) => { const x = Object.assign(new THREE.Mesh(geo, m), o); root.add(x); return x; };
  const wall = add(new THREE.MeshLambertMaterial()), hidden = add(new THREE.MeshStandardMaterial(), { visible: false });
  const rails = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial(), 4);
  root.add(rails);
  add(new THREE.MeshStandardMaterial({ transparent: true }));
  add(new THREE.ShaderMaterial());
  add(new THREE.MeshLambertMaterial({ alphaToCoverage: true, alphaTest: 0.4 }));
  add(new THREE.MeshLambertMaterial(), { userData: { noSunShadow: true } });
  root.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial()));
  assert.deepEqual(sunCasters([root]), [wall, hidden, rails]);
});
