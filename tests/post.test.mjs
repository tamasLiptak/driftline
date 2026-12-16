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

const { GRAPHICS, passesFor, speedBlurAmount, createPost, capBloomInput, BLOOM_MAX } = await import('../js/fx/post.js');
const { UnrealBloomPass } = await import('../vendor/addons/postprocessing/UnrealBloomPass.js');
const { MOODS } = await import('../js/world/moods.js');

test('graphics tiers are low, medium, high', () => {
  assert.deepEqual(GRAPHICS, ['low', 'medium', 'high']);
  assert.equal(typeof createPost, 'function');
});

test('passesFor lists the passes of each tier in order', () => {
  assert.deepEqual(passesFor('low'), ['render', 'grade', 'output']);
  assert.deepEqual(passesFor('medium'), ['render', 'bloom', 'grade', 'blur', 'output']);
  assert.deepEqual(passesFor('high'), ['render', 'gtao', 'bloom', 'grade', 'blur', 'output']);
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
