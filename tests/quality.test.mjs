// What each graphics tier gets (js/world/quality.js), and that the lists of tiers agree everywhere.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TIERS, tierSettings, sceneryKind, sceneryQuality } from '../js/world/quality.js';
import { SAVE_GRAPHICS, createSave } from '../js/save.js';

test('four tiers, known to the save as well', () => {
  assert.deepEqual([...TIERS], ['low', 'medium', 'high', 'ultra']);
  assert.deepEqual([...SAVE_GRAPHICS], [...TIERS]);
});

test('an unknown tier gives Medium', () => {
  for (const t of [undefined, null, 'epic', 3]) assert.equal(tierSettings(t), tierSettings('medium'));
});

test('who gets what', () => {
  const [low, medium, high, ultra] = TIERS.map(tierSettings);
  assert.equal(low.carCube, null);
  assert.ok(medium.carCube && medium.carCube.every > high.carCube.every);
  assert.ok(ultra.carCube.size > high.carCube.size);
  assert.deepEqual([low, medium].map((t) => t.mirror), [null, null]);
  assert.ok(ultra.mirror.width > high.mirror.width && ultra.mirror.every <= high.mirror.every);
  assert.equal(low.air, null);
  assert.equal(medium.air, null);
  assert.ok(ultra.air.steps > high.air.steps);
  assert.equal(low.smoke, null);
  assert.ok(medium.smoke && high.smoke && ultra.smoke);
  assert.equal(low.blurTaps, 0);
  assert.ok(medium.blurTaps > 0 && medium.blurTaps < high.blurTaps && high.blurTaps < ultra.blurTaps);
  assert.deepEqual([low, medium, high, ultra].map((t) => t.lens), [false, true, true, true]);
  assert.deepEqual([low, medium].map((t) => t.beamShadow), [0, 0]);
  assert.ok(high.beamShadow > 0 && ultra.beamShadow >= high.beamShadow);
  for (const t of [low, medium, high, ultra]) assert.ok(t.farShadow >= 1024 && t.shadow.size >= 1024);
});

test('no tier is weaker than the one below it in any number, and the table cannot be changed', () => {
  const flat = (o, at = '') => Object.entries(o ?? {}).flatMap(([k, v]) => (v && typeof v === 'object' ? flat(v, `${at}${k}.`) : v === null ? [] : [[at + k, Number(v)]]));
  for (let i = 1; i < TIERS.length; i++) {
    const below = Object.fromEntries(flat(tierSettings(TIERS[i - 1]))), here = Object.fromEntries(flat(tierSettings(TIERS[i])));
    for (const [k, v] of Object.entries(below)) {
      if (k.endsWith('.every') || k.endsWith('.alps') || k.endsWith('.close')) assert.ok(here[k] <= v, `${TIERS[i]} ${k}`); // frames between refreshes, m between two places, size of the triangles of the rock at the road: fewer is better
      else assert.ok(here[k] >= v, `${TIERS[i]} ${k}: ${here[k]} < ${v}`);
    }
  }
  assert.ok(Object.isFrozen(tierSettings('ultra')) && Object.isFrozen(tierSettings('ultra').carCube));
});

test('the pass has its own scenery on every tier', () => {
  assert.deepEqual(TIERS.map((t) => sceneryQuality('pass', t)), [...TIERS]);
  assert.equal(sceneryQuality('pass', 'epic'), 'medium');
  assert.deepEqual([{ kind: 'pass' }, { place: 'harbour' }, {}].map(sceneryKind), ['pass', 'pass', 'circuit']); // the port follows the tier too
  assert.equal(sceneryQuality('circuit', 'ultra'), 'medium');
});

test('motion blur is on until it is switched off, also for a save from before', () => {
  const store = new Map([['driftline.save', JSON.stringify({ fov: 100 })]]);
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const save = createSave(storage);
  assert.equal(save.get().motionBlur, true);
  save.set({ motionBlur: false });
  assert.equal(createSave(storage).get().motionBlur, false);
  assert.equal(save.get().hudMotion, true);
  save.set({ hudMotion: false });
  save.set({ hudMotion: 'yes' });
  assert.equal(createSave(storage).get().hudMotion, false);
  save.set({ motionBlur: 'yes' });
  assert.equal(createSave(storage).get().motionBlur, false);
});
