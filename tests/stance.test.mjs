import test from 'node:test';
import assert from 'node:assert/strict';
import { STANCE, stanceOf } from '../js/car/stance.js';
import { CAR_SPECS } from '../js/physics/specs.js';
import { DESIGNS } from '../js/car/designs.js';

const IDS = ['kaido86', 'brawlerV8', 'raijinGt', 'valkor'];

test('stanceOf returns the entry per id and the kaido entry for unknown ids', () => {
  for (const id of IDS) assert.equal(stanceOf(id), STANCE[id]);
  assert.equal(stanceOf('nope'), STANCE.kaido86);
  assert.equal(stanceOf(undefined), STANCE.kaido86);
});

test('stance values stay in range', () => {
  for (const id of IDS) {
    const s = STANCE[id];
    assert.ok(s.drop >= 0.03 && s.drop <= 0.06, `${id} drop ${s.drop}`);
    for (const i of [0, 1]) {
      assert.ok(s.spacer[i] >= 0 && s.spacer[i] <= 0.08, `${id} spacer[${i}]`);
      assert.ok(s.camber[i] > 0 && s.camber[i] <= 0.09, `${id} camber[${i}]`);
    }
  }
});

test('outer tire face stays flush inside body plus flare', () => {
  for (const id of IDS) {
    const s = STANCE[id], d = DESIGNS[id];
    const flare = Math.max(...d.flare);
    for (const i of [0, 1]) {
      const outer = CAR_SPECS[id].trackWidth / 2 + s.spacer[i] + d.tireWidth / 2;
      assert.ok(outer <= d.halfWidth + flare + 0.01, `${id} axle ${i}: ${outer.toFixed(3)} > ${(d.halfWidth + flare + 0.01).toFixed(3)}`);
    }
  }
});
