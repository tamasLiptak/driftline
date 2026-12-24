// The mirrors of the cockpit view (js/car/mirrors.js): who has them, which part of the picture a glass shows, what is drawn
// in it, and that drawing it leaves the renderer and the scene as they were.
import './helpers/three.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

// The paint of a car is drawn on a canvas; Node has none.
const ctx = new Proxy(function () {}, {
  get: (o, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === Symbol.toPrimitive ? () => 0 : ctx),
  set: () => true,
  apply: () => ctx,
});
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }) };

const THREE = await import('three');
const { createMirrors, createMirrorGlass, mirrorCrop, fitGlass, showMirrors, collectBehind, addParts } = await import('../js/car/mirrors.js');
const { TIERS, tierSettings } = await import('../js/world/quality.js');
const { CAR_SPECS } = await import('../js/physics/specs.js');
const { buildModel } = await import('../js/car/model.js');

const NAMES = ['left', 'inner', 'right'];

/** A renderer that only keeps books: the state js/car/mirrors.js may touch, and what the scene held while it was drawn. */
function fakeRenderer({ fail = false } = {}) {
  let target = null, face = 0, level = 0;
  const r = {
    extensions: { has: () => true }, autoClear: false, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.3, shadowMap: { autoUpdate: true, needsUpdate: false },
    viewport: new THREE.Vector4(0, 0, 1920, 1080), draws: [],
    getRenderTarget: () => target, getActiveCubeFace: () => face, getActiveMipmapLevel: () => level,
    setRenderTarget(t, f = 0, l = 0) { target = t; face = f; level = l; if (t) this.viewport.copy(t.viewport); else this.viewport.set(0, 0, 1920, 1080); },
    render(scene, camera) {
      if (fail) throw new Error('lost');
      this.draws.push({ target, camera: camera.clone(), seen: [...scene.children], shadows: this.shadowMap.autoUpdate, clear: this.autoClear, wait: scene.matrixWorldAutoUpdate });
    },
    state() { return { target, face, level, viewport: this.viewport.toArray(), autoClear: this.autoClear, shadows: { ...this.shadowMap }, toneMapping: this.toneMapping, exposure: this.toneMappingExposure }; },
  };
  return r;
}
const ball = (x, z, r = 2, material = new THREE.MeshLambertMaterial()) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 6, 4), material); m.geometry.computeBoundingSphere(); m.position.set(x, 0, z); return m; };
const carAt = (x = 0, z = 0, yaw = 0) => ({ spec: { height: 1.3, restHeight: 0.5 }, pos: { x, y: 0.5, z }, forward: { x: Math.sin(yaw), y: 0, z: Math.cos(yaw) }, up: { x: 0, y: 1, z: 0 }, left: { x: Math.cos(yaw), y: 0, z: -Math.sin(yaw) } });
/** A road scene: sun, the own car with its lamp, a wall behind, another player behind. */
function stage() {
  const scene = new THREE.Scene(), own = new THREE.Group(), other = new THREE.Group(), sun = new THREE.DirectionalLight(), lamp = new THREE.SpotLight(), wall = ball(4, -20);
  own.add(lamp, ball(0, 0)); other.name = 'remote:p1'; other.add(ball(0, -9));
  scene.add(sun, own, other, wall);
  return { scene, own, other, sun, lamp, wall };
}

test('Low and Medium have no mirror, High and Ultra do', () => {
  const [low, medium, high, ultra] = TIERS.map((t) => createMirrors(fakeRenderer(), tierSettings(t).mirror));
  assert.equal(low, null); assert.equal(medium, null);
  assert.ok(high && ultra);
  assert.ok(ultra.texture.image.width > high.texture.image.width);
  assert.equal(createMirrors({ extensions: { has: () => false } }, tierSettings('high').mirror), null, 'no float target: no mirror');
  high.dispose(); ultra.dispose();
});

test('the three parts lie side by side in the picture and are turned over as in a real mirror', () => {
  const range = (name, axis) => { const c = mirrorCrop(name); return [c.offset[axis], c.offset[axis] + c.repeat[axis]]; };
  for (const name of NAMES) {
    for (const v of [...range(name, 'x'), ...range(name, 'y')]) assert.ok(v >= -1e-9 && v <= 1 + 1e-9, `${name} ${v}`);
    assert.ok(mirrorCrop(name).repeat.x < 0, `${name} is turned over`);
    assert.ok(mirrorCrop(name).repeat.y > 0, `${name} stands upright`);
  }
  // The camera looks back: its right is the left side of the car.
  const [left, inner, right] = NAMES.map((n) => range(n, 'x').sort((a, b) => a - b));
  assert.ok(right[1] <= inner[0] + 1e-9 && inner[1] <= left[0] + 1e-9);
});

test('a glass of another shape gets a part of the same shape: nothing looks stretched', () => {
  const shape = (c) => Math.abs(c.repeat.x) * 4 / c.repeat.y;
  for (const name of NAMES) for (const aspect of [1.5, 2, 4.7]) assert.ok(Math.abs(shape(mirrorCrop(name, aspect)) / aspect - 1) < 1e-6, `${name} ${aspect}`);
});

test('what is behind on the left shows in the left mirror, what is right behind in the inner one', () => {
  const renderer = fakeRenderer(), { scene } = stage(), m = createMirrors(renderer, tierSettings('high').mirror);
  const yaw = 0.7, car = carAt(30, 5, yaw);
  m.update(scene, car, 0.016);
  const { camera } = renderer.draws[0];
  const seenIn = (left, back) => {
    const p = new THREE.Vector3(car.pos.x + car.left.x * left - car.forward.x * back, 0.8, car.pos.z + car.left.z * left - car.forward.z * back).project(camera);
    const u = p.x * 0.5 + 0.5;
    if (Math.abs(p.z) > 1) return ['nowhere'];
    return NAMES.filter((n) => { const c = m.crop(n), g = (u - c.offset.x) / c.repeat.x; return g >= 0 && g <= 1; });
  };
  assert.deepEqual(seenIn(5, 9), ['left']);
  assert.deepEqual(seenIn(-5, 9), ['right']);
  assert.deepEqual(seenIn(0.5, 12), ['inner']);
  assert.deepEqual(seenIn(0, -12), ['nowhere'], 'ahead of the car');
  // Turned over: the farther out to the left, the farther left on the glass.
  const at = (left) => { const p = new THREE.Vector3(car.pos.x + car.left.x * left - car.forward.x * 9, 0.8, car.pos.z + car.left.z * left - car.forward.z * 9).project(camera), c = m.crop('left'); return (p.x * 0.5 + 0.5 - c.offset.x) / c.repeat.x; };
  assert.ok(at(6) < at(5));
  m.dispose();
});

test('renderer and scene are the same before and after, and shadow maps are not drawn', () => {
  const renderer = fakeRenderer(), { scene, own, other, sun, lamp, wall } = stage(), m = createMirrors(renderer, tierSettings('ultra').mirror);
  const post = new THREE.WebGLRenderTarget(64, 64);
  renderer.setRenderTarget(post, 0, 0);
  const before = renderer.state(), children = [...scene.children], list = scene.children;
  m.update(scene, carAt(), 0.016);
  assert.deepEqual(renderer.state(), before);
  assert.equal(scene.children, list); assert.deepEqual(scene.children, children);
  assert.equal(scene.matrixWorldAutoUpdate, true);
  const d = renderer.draws[0];
  assert.notEqual(d.target, post);
  assert.equal(d.target.texture, m.texture);
  assert.equal(d.shadows, false); assert.equal(d.clear, true); assert.equal(d.wait, false);
  assert.equal(d.camera.layers.mask, new THREE.PerspectiveCamera().layers.mask);
  // Every light (their count is part of each program), the other player and the wall, but not the own car.
  assert.deepEqual(new Set(d.seen), new Set([sun, lamp, other.children[0], wall]));
  assert.ok(own.visible);
  m.dispose();
});

test('after an error the own car is back and the renderer is as before', () => {
  const renderer = fakeRenderer({ fail: true }), { scene, own } = stage(), m = createMirrors(renderer, tierSettings('high').mirror);
  const smoke = ball(0, -3, 1, new THREE.ShaderMaterial({ uniforms: { uSoft: { value: 1 } } }));
  scene.userData.smoke = { userData: { seenFrom: () => smoke } };
  const before = renderer.state();
  assert.throws(() => m.update(scene, carAt(), 0.016), /lost/);
  assert.deepEqual(renderer.state(), before);
  assert.ok(scene.children.includes(own) && own.visible);
  assert.equal(scene.matrixWorldAutoUpdate, true);
  assert.equal(smoke.material.uniforms.uSoft.value, 1);
  m.dispose();
});

test('drawn as often as the tier says, at once after a jump, never while time stands still', () => {
  for (const tier of ['high', 'ultra']) {
    const renderer = fakeRenderer(), { scene } = stage(), set = tierSettings(tier).mirror, m = createMirrors(renderer, set);
    m.update(scene, carAt(), 0);
    assert.equal(renderer.draws.length, 1, 'the first picture, also of a still scene');
    for (let i = 0; i < 12; i++) m.update(scene, carAt(0, i * 0.3), 0.016);
    assert.equal(renderer.draws.length, 1 + 12 / set.every, tier);
    m.update(scene, carAt(0, 3.3), 0);
    assert.equal(renderer.draws.length, 1 + 12 / set.every);
    m.update(scene, carAt(300, 0), 0);
    assert.equal(renderer.draws.length, 2 + 12 / set.every, 'a jump');
    m.dispose();
  }
});

test('a fast screen does not pay for more pictures than the eye needs', () => {
  for (const fps of [60, 120, 240]) {
    const { scene } = stage(), renderer = fakeRenderer(), m = createMirrors(renderer, { width: 768, every: 2 });
    m.update(scene, carAt(), 0);
    for (let i = 0; i < fps; i++) m.update(scene, carAt(), 1 / fps);
    assert.ok(renderer.draws.length - 1 >= 28 && renderer.draws.length - 1 <= 36, `${fps} fps: ${renderer.draws.length - 1} pictures a second`);
  }
});

test('the smoke behind the car is drawn without the depth picture of the screen', () => {
  const renderer = fakeRenderer(), { scene } = stage(), m = createMirrors(renderer, tierSettings('ultra').mirror);
  const smoke = ball(0, -3, 1, new THREE.ShaderMaterial({ uniforms: { uSoft: { value: 1 } } }));
  let soft = null, eye = null;
  scene.userData.smoke = { userData: { seenFrom: (c) => { eye = c; return smoke; } } };
  const draw = renderer.render; renderer.render = function (s, c) { soft = smoke.material.uniforms.uSoft.value; draw.call(this, s, c); };
  m.update(scene, carAt(), 0.016);
  assert.ok(eye.isPerspectiveCamera);
  assert.ok(renderer.draws[0].seen.includes(smoke));
  assert.equal(soft, 0); assert.equal(smoke.material.uniforms.uSoft.value, 1);
  m.dispose();
});

test('the warm-up draws the smoke even when there is none, so its program is there before the first drift', () => {
  const renderer = fakeRenderer(), { scene } = stage(), m = createMirrors(renderer, tierSettings('ultra').mirror);
  const smoke = ball(0, -3, 1, new THREE.ShaderMaterial({ uniforms: { uSoft: { value: 1 } } })), shown = [];
  smoke.visible = false;
  smoke.userData.seenFrom = () => null;
  scene.userData.smoke = smoke;
  const draw = renderer.render; renderer.render = function (s, c) { shown.push(s.children.includes(smoke) && smoke.visible); draw.call(this, s, c); };
  m.warm(scene, carAt());
  assert.equal(smoke.visible, false, 'hidden again');
  m.update(scene, carAt(0, 200), 0.016);
  assert.deepEqual(shown, [true, false]);
  m.dispose();
});

test('another car on the same spot, with lamps of its own: the list is made again, no lamp of the hidden car stays in it', () => {
  const renderer = fakeRenderer(), { scene, own, lamp } = stage(), m = createMirrors(renderer, tierSettings('high').mirror);
  m.update(scene, carAt(), 0);
  assert.ok(renderer.draws[0].seen.includes(lamp));
  const next = new THREE.Group(), fresh = new THREE.SpotLight();
  next.add(fresh); scene.add(next);
  own.visible = false;
  scene.updateMatrixWorld();
  m.update(scene, carAt(), 0);
  assert.equal(renderer.draws.length, 2, 'drawn at once');
  assert.ok(!renderer.draws[1].seen.includes(lamp) && renderer.draws[1].seen.includes(fresh));
  m.dispose();
});

test('collectBehind leaves out what is too small or too far to see, and the drops and leaves around the player', () => {
  const scene = new THREE.Scene(), far = ball(0, -900), speck = ball(0, -200, 0.05), near = ball(0, -10), leaves = ball(0, -5, 1, new THREE.ShaderMaterial({ transparent: true }));
  const skid = ball(0, 0, 1, new THREE.ShaderMaterial({ transparent: true, uniforms: { tRoad: { value: null } } })), hidden = new THREE.Group(), trees = new THREE.Group();
  hidden.visible = false; hidden.add(ball(0, -8)); trees.name = 'trees'; trees.add(new THREE.Mesh());
  scene.add(far, speck, near, leaves, skid, hidden, trees);
  scene.updateMatrixWorld();
  const out = [], wood = [];
  collectBehind(scene, { x: 0, z: 0 }, 300, 400, out, wood);
  assert.deepEqual(out, [near, skid]);
  assert.deepEqual(wood, [trees.children[0]]);
});

test('of another car only the parts are drawn that can be seen: not the hidden, the tiny and those on its far side', () => {
  const car = new THREE.Group(), part = (z, r) => { const m = ball(0, z, r); car.add(m); return m; };
  const body = part(0, 2), lamp = part(2, 0.5), tail = part(-2, 0.5), nut = part(0.2, 0.1), off = part(0, 2), out = [];
  off.visible = false;
  car.position.set(0, 0, -20);
  car.updateMatrixWorld();
  addParts(car, { x: 0, y: 1, z: 0 }, 400, out);
  assert.deepEqual(out, [body, lamp]);
  out.length = 0;
  addParts(car, { x: 0, y: 1, z: -40 }, 400, out);
  assert.deepEqual(out, [body, tail]);
  car.position.z = -4; car.updateMatrixWorld(); out.length = 0;
  addParts(car, { x: 0, y: 1, z: 0 }, 400, out);
  assert.ok(out.includes(nut), 'close up');
});

test('one glass for all three mirrors: same program with and without a picture, for one mirror and for the pair at the doors', () => {
  const texture = new THREE.Texture(), a = createMirrorGlass(mirrorCrop('inner', 4.7), texture), b = createMirrorGlass([mirrorCrop('left'), mirrorCrop('right')]);
  assert.equal(a.fragmentShader, b.fragmentShader); assert.equal(a.vertexShader, b.vertexShader);
  assert.deepEqual(a.defines ?? {}, b.defines ?? {});
  assert.equal(a.customProgramCacheKey(), b.customProgramCacheKey());
  assert.ok(a.color.isColor, 'the ghost asks every material for its colour');
  assert.equal(a.uniforms.uOn.value, 1); assert.equal(b.uniforms.uOn.value, 0);
  const car = new THREE.Group(); car.add(new THREE.Mesh(new THREE.BufferGeometry(), b), new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial()));
  showMirrors(car, { texture });
  assert.equal(b.uniforms.uPicture.value, texture); assert.equal(b.uniforms.uOn.value, 1);
  showMirrors(car, null);
  assert.equal(b.uniforms.uPicture.value, null); assert.equal(b.uniforms.uOn.value, 0);
});

test('the glass without a picture takes the colours of the scene it stands in', () => {
  const glass = createMirrorGlass(mirrorCrop('inner')), scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#204060', 1, 2);
  scene.userData.tone = { sky: new THREE.Color(0.1, 0.2, 0.3) };
  assert.ok(glass.isRawShaderMaterial, 'three.js puts the number of lamps into the key of any other material');
  const renderer = fakeRenderer();
  renderer.setRenderTarget(new THREE.WebGLRenderTarget(4, 4));
  glass.onBeforeRender(renderer, scene);
  assert.equal(glass.uniforms.uScreen.value, 0);
  assert.deepEqual(glass.uniforms.uAir.value.toArray(), scene.fog.color.toArray());
  assert.deepEqual(glass.uniforms.uSky.value.toArray(), [0.1, 0.2, 0.3]);
  renderer.setRenderTarget(null);
  glass.onBeforeRender(renderer, new THREE.Scene()); // the garage has neither
  assert.equal(glass.uniforms.uScreen.value, 1);
  assert.ok(glass.uniforms.uAir.value.r > 0 && glass.uniforms.uSky.value.r > 0);
});

test('both door glasses of a car run from the left edge to the right one: neither is turned over twice', () => {
  for (const id of Object.keys(CAR_SPECS)) {
    const model = buildModel(CAR_SPECS[id], '#ffffff', false, null), { position: p, uv } = model.group.getObjectByName('mirrorGlass').geometry.attributes;
    for (const side of [1, -1]) {
      const own = Array.from({ length: p.count }, (_, i) => i).filter((i) => Math.sign(p.getX(i)) === side).sort((a, b) => p.getX(b) - p.getX(a));
      assert.ok(Math.abs(uv.getX(own[0])) < 1e-5 && Math.abs(uv.getX(own.at(-1)) - 1) < 1e-5, `${id} ${side > 0 ? 'left' : 'right'}`);
    }
    model.dispose();
  }
});

test('fitGlass spans a flat glass from the left edge to the right one as the driver sees them', () => {
  const g = fitGlass(new THREE.PlaneGeometry(0.2, 0.1).rotateY(Math.PI).translate(0.9, 1, 0.3)), { position: p, uv } = g.attributes;
  for (let i = 0; i < p.count; i++) {
    assert.ok(Math.abs(uv.getX(i) - (p.getX(i) > 0.9 ? 0 : 1)) < 1e-6, 'the left of the car is +x');
    assert.ok(Math.abs(uv.getY(i) - (p.getY(i) > 1 ? 1 : 0)) < 1e-6);
  }
});
