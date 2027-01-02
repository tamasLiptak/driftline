// The chain of the traffic mode: close passes, factor, banking, losing, saving.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createChain, gapBetween, HOLD, CLOSE, MAX_FACTOR } from '../js/game/chain.js';
import { HARD } from '../js/game/traffic.js';
import { createSave } from '../js/save.js';
import { TRACK_DEFS } from '../js/track/trackDefs.js';

const DT = 1 / 120, SIZE = { length: 4.4, width: 1.8 };
const idle = { active: false, score: 0 };
const car = (v = 40) => ({ spec: SIZE, pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: v }, forward: { x: 0, y: 0, z: 1 } });
const other = (id, x, z, v = 25) => ({ id, spec: SIZE, x, z, yaw: 0, vel: { x: 0, z: v } });

/** Drive the car along z past the vehicles; returns the events. */
function run(chain, me, list, seconds, { drift = idle, events = [], hitAt = null } = {}) {
  const out = [];
  for (let i = 0; i < seconds / DT; i++) {
    me.pos.z += me.vel.z * DT;
    for (const o of list) o.z += o.vel.z * DT;
    const e = chain.update(me, drift, null, list, hitAt === i ? { vehicle: list[0], hard: false } : null, events, DT);
    if (e) out.push({ ...e, at: i * DT });
  }
  return out;
}

test('the gap between two boxes, straight and turned', () => {
  const a = { x: 0, z: 0, fx: 0, fz: 1, hl: 2, hw: 1 };
  assert.ok(Math.abs(gapBetween(a, { ...a, x: 3 }) - 1) < 1e-9);
  const r = Math.SQRT1_2;
  assert.ok(Math.abs(gapBetween(a, { ...a, x: 4, fx: r, fz: r }) - (3 - 3 * r)) < 1e-9);
});

test('a close pass counts once, closer is worth more, far and side by side do not count', () => {
  const pass = (gap, v = 40) => run(createChain(), car(v), [other(1, SIZE.width + gap, 20)], 4);
  const near = pass(0.2), wide = pass(1.1);
  assert.deepEqual([near.length, wide.length], [1, 1]);
  assert.ok(near[0].points > wide[0].points && Math.abs(near[0].gap - 0.2) < 0.01);
  assert.equal(pass(CLOSE + 0.1).length, 0);
  assert.equal(run(createChain(), car(28), [other(1, SIZE.width + 0.3, 6)], 8).length, 0, 'driving side by side');
  assert.equal(run(createChain(), car(20), [other(1, SIZE.width + 0.3, -20, 35)], 4).filter((e) => e.type === 'pass').length, 1, 'being overtaken closely counts too');
});

test('falling back again is no pass, a touch spoils it', () => {
  const me = car(40), o = other(1, SIZE.width + 0.3, 8), chain = createChain();
  assert.equal(run(chain, me, [o], 0.4).length, 0);
  me.vel.z = 10;
  assert.equal(run(chain, me, [o], 2).length, 0);
  assert.equal(run(createChain(), car(), [other(2, SIZE.width + 0.05, 20)], 4, { hitAt: 120 }).length, 0);
});

test('a pass in a drift is worth double and raises the factor twice as much; the factor has an end', () => {
  const drift = { active: true, score: 0 }, a = createChain(), b = createChain();
  const plain = run(a, car(), [other(1, SIZE.width + 0.3, 20)], 2.5)[0], slid = run(b, car(), [other(1, SIZE.width + 0.3, 20)], 2.5, { drift })[0];
  assert.equal(slid.points, plain.points * 2);
  assert.deepEqual([a.factor, b.factor], [1.2, 1.4]);
  for (let i = 2; i < 60; i++) run(b, car(), [other(i, SIZE.width + 0.3, 20)], 2.5, { drift });
  assert.equal(b.factor, MAX_FACTOR);
});

test('points times factor are banked after a while without drift and pass; a drift holds the time', () => {
  const chain = createChain(), me = car();
  run(chain, me, [other(1, SIZE.width + 0.3, 20)], 2.5, { drift: { active: true, score: 1000 } });
  const { total } = chain;
  assert.equal(chain.left, 1);
  assert.equal(total, Math.round(chain.points * chain.factor));
  chain.update(me, idle, { type: 'end', reason: 'clean', score: 1000 }, [], null, [], DT);
  assert.equal(chain.total, total);
  const [bank, ...rest] = run(chain, me, [], HOLD + 2);
  assert.deepEqual({ ...bank, at: 0 }, { type: 'bank', total, best: true, at: 0 });
  assert.ok(Math.abs(bank.at - HOLD) < 0.1);
  assert.equal(rest.length, 0);
  assert.equal(chain.active, false);
  assert.equal(chain.best, total);
});

test('a spin costs only the points of its drift, a hard hit or wall all of it, a light touch nothing', () => {
  const start = () => { const c = createChain(); c.update(car(), idle, { type: 'end', reason: 'clean', score: 900 }, [], null, [], DT); c.update(car(), { active: true, score: 500 }, null, [], null, [], DT); return c; };
  const spun = start();
  assert.equal(spun.points, 1400);
  spun.update(car(), idle, { type: 'end', reason: 'spin', score: 500 }, [], null, [], DT);
  assert.equal(spun.points, 900);
  const o = other(1, 5, 0), wall = (impact) => [{ type: 'wall', impact }];
  assert.equal(start().update(car(), idle, null, [o], { vehicle: o, hard: true }, [], DT).type, 'lost');
  assert.equal(start().update(car(), idle, null, [], null, wall(HARD), DT).type, 'lost');
  assert.equal(start().update(car(), idle, null, [o], { vehicle: o, hard: false }, wall(HARD - 1), DT), null);
});

test('the best chain is kept per mode, class and road, and survives broken data', () => {
  const store = {}, storage = { getItem: (k) => store[k] ?? null, setItem(k, v) { store[k] = v; } }, id = 'akagane-expressway';
  const save = createSave(storage);
  assert.equal(save.bestChain(id, 'arcade'), null);
  assert.equal(save.recordChain(id, 'arcade', 5000, 'kaido86'), true);
  assert.equal(save.recordChain(id, 'arcade', 5000, 'valkor'), false);
  assert.equal(save.recordChain(id, 'arcade', 9000, 'valkor', 'tuned', 'wet'), true);
  for (const bad of [0, -5, 1.5, NaN, '7']) assert.equal(save.recordChain(id, 'sim', bad, 'valkor'), false);
  assert.equal(save.recordChain('nowhere', 'arcade', 100, 'valkor'), false);
  const again = createSave(storage);
  assert.deepEqual(again.bestChain(id, 'arcade'), { total: 5000, carId: 'kaido86' });
  assert.deepEqual(again.bestChain(id, 'arcade', 'tuned', 'wet'), { total: 9000, carId: 'valkor' });
  const key = Object.keys(store)[0], data = JSON.parse(store[key]);
  data.chains = { [`${id}|arcade|stock`]: { total: 'x', carId: 'kaido86' }, 'a|b': 3, [`${id}|sim|stock`]: { total: 77, carId: 'kaido86' } };
  store[key] = JSON.stringify(data);
  const mended = createSave(storage);
  assert.equal(mended.bestChain(id, 'arcade'), null);
  assert.equal(mended.bestChain(id, 'sim').total, 77);
});

test('each amount of traffic has its own best chain; those from before count for medium', () => {
  let text = null; const id = TRACK_DEFS.find((d) => d.lanes).id, store = { getItem: () => text, setItem(k, v) { text = v; } }, save = createSave(store);
  assert.equal(save.recordChain(id, 'arcade', 5000, 'kaido86'), true);
  assert.equal(save.recordChain(id, 'arcade', 3000, 'valkor', 'stock', 'dry', 'high'), true); assert.equal(save.recordChain(id, 'arcade', 900, 'valkor', 'tuned', 'wet', 'low'), true);
  assert.equal(save.recordChain(id, 'arcade', 9000, 'valkor', 'stock', 'dry', 'none'), false);
  const again = createSave(store), best = (...a) => again.bestChain(id, 'arcade', ...a)?.total;
  assert.deepEqual([best(), best('stock', 'dry', 'medium'), best('stock', 'dry', 'high'), best('tuned', 'wet', 'low'), best('stock', 'dry', 'low')], [5000, 5000, 3000, 900, undefined]);
});
