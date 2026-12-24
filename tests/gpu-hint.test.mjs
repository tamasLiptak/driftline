// Hint for a browser that runs on the slow graphics chip of a laptop (js/ui/gpuHint.js, save, menu).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { maybeSlowChip, createGpuHint } from '../js/ui/gpuHint.js';
import { createSave } from '../js/save.js';

const D3D = (name) => `ANGLE (X, ${name} Direct3D11 vs_5_0 ps_5_0, D3D11)`;
const WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';

test('slow chip: integrated chips on Windows, also under the name Firefox gives them', () => {
  for (const name of ['AMD Radeon 780M Graphics (0x000015BF)', 'AMD Radeon(TM) Graphics', 'Intel(R) UHD Graphics 770', 'Intel(R) Iris(R) Xe Graphics', 'Radeon R9 200 Series, or similar']) {
    assert.ok(maybeSlowChip(D3D(name), WIN), name);
  }
});

test('slow chip: not for a fast chip, a Mac or a hidden name', () => {
  for (const name of ['NVIDIA GeForce RTX 4060 Laptop GPU', 'NVIDIA GeForce GTX 980, or similar', 'AMD Radeon RX 7600', 'Intel(R) Arc(TM) A770 Graphics']) assert.ok(!maybeSlowChip(D3D(name), WIN), name);
  assert.ok(!maybeSlowChip(D3D('AMD Radeon 780M Graphics'), MAC));
  for (const name of ['', undefined, 'WebKit WebGL', 'Mozilla']) assert.ok(!maybeSlowChip(name, WIN), String(name));
});

const run = (hint, fps, seconds) => { for (let i = 0; i < fps * seconds; i++) hint.frame(1 / fps); };

test('hint: due after about five slow seconds of driving, not from a hitch or a fluid run', () => {
  const slow = createGpuHint({ chip: true, seen: false });
  run(slow, 30, 3); assert.ok(!slow.due);
  run(slow, 30, 3); assert.ok(slow.due);
  const fluid = createGpuHint({ chip: true, seen: false });
  run(fluid, 60, 20);
  for (let i = 0; i < 50; i++) fluid.frame(0.4);
  assert.ok(!fluid.due);
});

test('hint: never on a fast chip, never again once closed', () => {
  for (const o of [{ chip: false, seen: false }, { chip: true, seen: true }]) { const h = createGpuHint(o); run(h, 25, 20); assert.ok(!h.due); }
  const h = createGpuHint({ chip: true, seen: false });
  run(h, 25, 20); h.close(); assert.ok(!h.due);
  run(h, 25, 20); assert.ok(!h.due);
});

test('save: a closed hint stays closed', () => {
  const data = new Map(), storage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
  assert.equal(createSave(storage).get().gpuHint, true);
  createSave(storage).set({ gpuHint: false });
  assert.equal(createSave(storage).get().gpuHint, false);
});
