// Long builds in steps (js/track/steps.js, js/track/nearest.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
const { atOnce, inSteps } = await import('../js/track/steps.js'), { createNearest } = await import('../js/track/nearest.js');

function* work(ms, log) { for (let i = 0; i < 6; i++) { yield i === 2 ? 'half' : undefined; const end = performance.now() + ms; while (performance.now() < end); log.push(i); } return 42; }

test('atOnce runs to the end and returns the result', () => { const log = []; assert.equal(atOnce(work(0, log)), 42); assert.equal(log.length, 6); });
test('inSteps gives the page its turn, says what comes next and returns the same', async () => {
  const log = [], said = []; let turns = 0, on = true; const tick = () => { turns++; if (on) setTimeout(tick, 0); }; setTimeout(tick, 0);
  assert.equal(await inSteps(work(12, log), { ms: 10, say: (t) => said.push(t) }), 42); on = false;
  assert.deepEqual(said, ['half']); assert.equal(log.length, 6); assert.ok(turns >= 3, `${turns}`);
});
test('inSteps passes on what goes wrong', async () => { await assert.rejects(inSteps((function* () { yield; throw new Error('no'); })()), /no/); });
test('nearest sample: the same inside and outside the grid as by looking at all', () => {
  const n = 900, px = Float64Array.from({ length: n }, (_, i) => Math.cos(i / n * 6.283) * 200 + 30 * Math.sin(i * 0.05)), pz = Float64Array.from({ length: n }, (_, i) => Math.sin(i / n * 6.283) * 140), near = createNearest(px, pz, { minX: -260, maxX: 260, minZ: -170, maxZ: 170 });
  for (let k = 0; k < 3000; k++) { const x = (k * 37.7) % 1400 - 700, z = (k * 91.3) % 1200 - 600; let best = 0, bd = Infinity; for (let i = 0; i < n; i++) { const d = (px[i] - x) ** 2 + (pz[i] - z) ** 2; if (d < bd) { bd = d; best = i; } } assert.equal(near(x, z), best); }
});
