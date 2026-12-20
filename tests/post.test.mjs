// Post effects: the pure parts of js/fx/post.js (tier pass lists, speed blur) and the colour
// grade of every mood. Node has no import map, so 'three' and 'three/addons/' are pointed at the
// vendored files here. Importing post.js must not need WebGL.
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

const {
  GRAPHICS, passesFor, speedBlurAmount, createPost, capBloomInput, BLOOM_MAX, ssrOn,
  distortUv, distortionAmount, LOW_DISTORTION,
} = await import('../js/fx/post.js');
const { UnrealBloomPass } = await import('../vendor/addons/postprocessing/UnrealBloomPass.js');
const { MOODS } = await import('../js/world/moods.js');

test('graphics tiers are low, medium, high', () => {
  assert.deepEqual(GRAPHICS, ['low', 'medium', 'high']);
  assert.equal(typeof createPost, 'function');
});

test('passesFor lists the passes of each tier in order', () => {
  assert.deepEqual(passesFor('low'), ['render', 'grade', 'output']);
  assert.deepEqual(passesFor('medium'), ['render', 'bloom', 'grade', 'blur', 'output']);
  assert.deepEqual(passesFor('high'), ['render', 'gtao', 'ssr', 'bloom', 'grade', 'blur', 'output']);
});

test('speedBlurAmount: none when slow, grows with speed and boost, small in the cockpit', () => {
  assert.equal(speedBlurAmount(0, 0, false), 0);
  assert.equal(speedBlurAmount(0.4, 0, false), 0);
  assert.equal(speedBlurAmount(0.55, 0, false), 0);
  assert.ok(speedBlurAmount(1, 0, false) > speedBlurAmount(0.8, 0, false));
  assert.ok(speedBlurAmount(0.8, 0, false) > 0);
  assert.ok(speedBlurAmount(0.8, 1, false) > speedBlurAmount(0.8, 0, false));
  assert.ok(speedBlurAmount(1, 1, true) <= 0.25 * speedBlurAmount(1, 1, false) + 1e-9);
  assert.ok(speedBlurAmount(1, 1, true) > 0);
  // Boost adds at most 0.35.
  assert.ok(speedBlurAmount(0.3, 1, false) <= 0.35 + 1e-9);
  for (const s of [-1, 0, 0.2, 0.55, 0.7, 0.9, 1, 1.5, 3, NaN]) {
    for (const b of [-1, 0, 0.5, 1, 2, NaN]) {
      for (const c of [false, true]) {
        const v = speedBlurAmount(s, b, c);
        assert.ok(Number.isFinite(v) && v >= 0 && v <= 1, `speedBlurAmount(${s}, ${b}, ${c}) = ${v}`);
      }
    }
  }
});

test('every mood has a finite colour grade', () => {
  const finite = (v) => typeof v === 'number' && Number.isFinite(v);
  for (const [name, mood] of Object.entries(MOODS)) {
    const g = mood.grade;
    assert.ok(g, `${name} has a grade`);
    for (const k of ['exposure', 'contrast', 'saturation', 'vignette']) assert.ok(finite(g[k]), `${name}.grade.${k}`);
    for (const k of ['lift', 'gain']) {
      assert.equal(g[k].length, 3, `${name}.grade.${k} has three channels`);
      for (const v of g[k]) assert.ok(finite(v), `${name}.grade.${k}`);
    }
    assert.ok(g.exposure > 0 && g.contrast > 0 && g.saturation >= 0, name);
    assert.ok(g.vignette >= 0 && g.vignette <= 1, name);
    for (const k of ['strength', 'radius', 'threshold']) assert.ok(finite(g.bloom[k]), `${name}.grade.bloom.${k}`);
    assert.ok(g.bloom.threshold > 0 && g.bloom.threshold <= 2, `${name} bloom threshold ${g.bloom.threshold}`);
  }
});

test('an unknown tier falls back to medium, the default', () => {
  assert.deepEqual(passesFor('ultra'), passesFor('medium'));
});

test('bloom input is capped so a point highlight on clear coat cannot bloom into a blob', () => {
  const bloom = new UnrealBloomPass({ x: 64, y: 64 }, 0.5, 0.5, 0.9);
  capBloomInput(bloom);
  const hp = bloom.materialHighPassFilter;
  assert.ok(hp.fragmentShader.includes('BLOOM_MAX'), 'the cap must be patched into the high-pass shader');
  assert.ok(BLOOM_MAX > 4.5 && BLOOM_MAX < 13, `cap ${BLOOM_MAX}: above lamp heads (about 4), at most the day sun disc (about 12)`);
  assert.equal(hp.defines.BLOOM_MAX, BLOOM_MAX.toFixed(1));
  bloom.dispose();
});

test('post: distortUv keeps the centre and stays inside the frame', () => {
  const aspect = 16 / 9;
  assert.deepEqual(distortUv([0.5, 0.5], 1, aspect), [0.5, 0.5]);
  for (const amount of [0, 0.35, 1]) {
    for (let i = 0; i <= 20; i++) {
      for (let j = 0; j <= 20; j++) {
        const uv = [i / 20, j / 20];
        const [x, y] = distortUv(uv, amount, aspect);
        assert.ok(x >= 0 && x <= 1 && y >= 0 && y <= 1, `distortUv([${uv}], ${amount}) = [${x}, ${y}]`);
        if (amount === 0) assert.deepEqual([x, y], uv, 'amount 0 is the identity');
      }
    }
  }
  // Pincushion sampling: corners sample closer to the centre, so the edges look stretched outward.
  const dist = ([x, y]) => Math.hypot((x - 0.5) * aspect, y - 0.5);
  for (const corner of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    assert.ok(dist(distortUv(corner, 1, aspect)) < dist(corner) - 0.02, `corner ${corner} moves in`);
    assert.ok(dist(distortUv(corner, 1, aspect)) < dist(distortUv(corner, 0.35, aspect)));
  }
  // The centre barely moves, the stretch grows with the radius, and the picture never folds over.
  const near = [0.55, 0.5];
  assert.ok(Math.abs(distortUv(near, 1, aspect)[0] - near[0]) < 0.002, 'centre stays still');
  let last = -1;
  for (let i = 0; i <= 100; i++) {
    const x = 0.5 + i / 200;
    const r = distortUv([x, 0.5 + i / 200], 1, aspect);
    const d = dist(r);
    assert.ok(d > last, 'monotonic along a ray');
    last = d;
  }
  for (const bad of [NaN, -1, 5]) {
    const [x, y] = distortUv([0.1, 0.9], bad, aspect);
    assert.ok(Number.isFinite(x) && Number.isFinite(y) && x >= 0 && x <= 1 && y >= 0 && y <= 1, `amount ${bad}`);
  }
});

test('post: nitro amount reaches the shader only on blur-capable tiers, scaled by 0.25 in the cockpit', () => {
  for (const tier of ['medium', 'high']) {
    assert.equal(distortionAmount(0, false, tier), 0);
    assert.equal(distortionAmount(1, false, tier), 1);
    assert.equal(distortionAmount(0.35, false, tier), 0.35);
    assert.ok(Math.abs(distortionAmount(1, true, tier) - 0.25) < 1e-9);
    assert.ok(Math.abs(distortionAmount(0.4, true, tier) - 0.1) < 1e-9);
  }
  // Low has no blur pass; it gets the distortion only if the measured cost allowed it (see post.js).
  assert.equal(typeof LOW_DISTORTION, 'boolean');
  assert.equal(distortionAmount(1, false, 'low'), LOW_DISTORTION ? 1 : 0);
  assert.equal(distortionAmount(1, true, 'low'), LOW_DISTORTION ? 0.25 : 0);
  // The default tier is medium.
  assert.equal(distortionAmount(0.5, false), 0.5);
  for (const n of [-1, 2, NaN, Infinity]) {
    for (const c of [false, true]) {
      const v = distortionAmount(n, c, 'medium');
      assert.ok(Number.isFinite(v) && v >= 0 && v <= 1, `distortionAmount(${n}, ${c}) = ${v}`);
    }
  }
});

test('post: screen-space reflections only on high, and only on a wet road', () => {
  assert.deepEqual(passesFor('high'), ['render', 'gtao', 'ssr', 'bloom', 'grade', 'blur', 'output']);
  assert.ok(!passesFor('medium').includes('ssr'));
  assert.ok(!passesFor('low').includes('ssr'));
  assert.equal(ssrOn('high', true), true);
  assert.equal(ssrOn('high', false), false);
  assert.equal(ssrOn('medium', true), false);
  assert.equal(ssrOn('low', true), false);
});
