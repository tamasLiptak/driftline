// Garage builds (js/car/build.js): defaults, repair of broken data, record class.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CAR_IDS, PAINTS, DEFAULT_PAINT, WHEELS, WHEEL_NAMES, WHEEL_COLORS, PART_NAMES, BODY_NAMES, BUILD_KEYS,
  FINISHES, FINISH_NAMES, CARBON_KEYS, PERFORMANCE_KEYS, finishOf,
  defaultBuild, cleanBuild, isStock, recordClass, audioParts, sameBuild,
} from '../js/car/build.js';

test('build: defaults keep today\'s colours and stock parts', () => {
  assert.equal(PAINTS.length, 14);
  assert.equal(PAINTS[DEFAULT_PAINT.kaido86].hex, '#e8e4da');
  assert.equal(PAINTS[DEFAULT_PAINT.brawlerV8].hex, '#c2181b');
  assert.equal(PAINTS[DEFAULT_PAINT.raijinGt].hex, '#0f1f57');
  assert.equal(PAINTS[DEFAULT_PAINT.valkor].hex, '#0a5a41');
  assert.equal(PAINTS[11].id, 'candy-pink', 'saved builds keep their colours: new ones go at the end');
  assert.equal(WHEEL_COLORS.length, 3);
  assert.deepEqual([...WHEELS], ['stock', 'six', 'split', 'mesh', 'dish']);
  for (const id of CAR_IDS) {
    const b = defaultBuild(id);
    assert.deepEqual(Object.keys(b), [...BUILD_KEYS]);
    assert.equal(b.wheel, 'stock');
    assert.equal(b.livery, false, 'stickers and stripes are off from the factory');
    assert.equal(b.finish, 'gloss');
    for (const k of CARBON_KEYS) assert.equal(b[k], false, k);
    assert.ok(isStock(b));
    assert.equal(recordClass(b), 'stock');
    assert.deepEqual(audioParts(b), { turbo: false, intake: 'stock' });
  }
  assert.notEqual(defaultBuild('kaido86'), defaultBuild('kaido86'), 'a fresh object each time');
});

test('build: cleanBuild repairs junk field by field and never throws', () => {
  for (const junk of [null, undefined, 'x', 42, NaN, [], [1, 2], () => 1]) assert.deepEqual(cleanBuild('kaido86', junk), defaultBuild('kaido86'));
  const raw = { paint: 5, livery: 'yes', wheel: 'chrome', wheelColor: 2, turbo: true, intake: 'cold-air', suspension: 'air', tires: 'drift', extra: 1 };
  assert.deepEqual(cleanBuild('brawlerV8', raw), { ...defaultBuild('brawlerV8'), paint: 5, wheelColor: 2, turbo: true, intake: 'cold-air', tires: 'drift' });
  for (const paint of [-1, 14, 1.5, NaN, '3', Infinity]) assert.equal(cleanBuild('kaido86', { paint }).paint, DEFAULT_PAINT.kaido86);
  for (const wheelColor of [-1, 3, 0.5]) assert.equal(cleanBuild('kaido86', { wheelColor }).wheelColor, 0);
  const hostile = new Proxy({}, { get() { throw new Error('nope'); } });
  assert.deepEqual(cleanBuild('kaido86', hostile), defaultBuild('kaido86'));
  assert.deepEqual(cleanBuild('unknown-car', null).paint, 0);
});

test('build: any performance part makes it tuned, the look never does', () => {
  const base = defaultBuild('kaido86');
  assert.ok(isStock({ ...base, paint: 7, livery: false, wheel: 'mesh', wheelColor: 2 }));
  for (const patch of [{ turbo: true }, { intake: 'cold-air' }, { suspension: 'coilover' }, { tires: 'grip' }, { tires: 'drift' }]) {
    assert.equal(isStock({ ...base, ...patch }), false, JSON.stringify(patch));
    assert.equal(recordClass({ ...base, ...patch }), 'tuned');
  }
  assert.ok(isStock(undefined));
  assert.deepEqual(audioParts({ ...base, turbo: true, intake: 'cold-air' }), { turbo: true, intake: 'cold-air' });
  assert.ok(sameBuild(base, { ...base }));
  assert.equal(sameBuild(base, { ...base, tires: 'grip' }), false);
  assert.equal(sameBuild(base, null), false);
});

test('build: names are generic, no brands', () => {
  const words = [...PAINTS.map((p) => p.name), ...Object.values(WHEEL_NAMES), ...WHEEL_COLORS.map((c) => c.name),
    ...Object.values(PART_NAMES).flatMap((o) => Object.values(o)), ...Object.values(BODY_NAMES).flatMap((o) => Object.values(o))].join(' ').toLowerCase();
  for (const brand of ['toyota', 'nissan', 'ford', 'bbs', 'rays', 'volk', 'enkei', 'garrett', 'hks', 'k&n', 'bilstein', 'tein', 'kw ', 'ohlins', 'yokohama', 'michelin', 'pirelli', 'bridgestone', 'nitto', 'falken', 'work ', 'advan']) {
    assert.ok(!words.includes(brand), brand);
  }
});

test('build: body parts are per car, stock first, the look only', async () => {
  const { BODY_SLOTS, BODY_PARTS, BODY_NAMES, bodyParts, bodyOf } = await import('../js/car/build.js');
  assert.deepEqual([...BODY_SLOTS], ['wing', 'front', 'bonnet', 'exhaust']);
  for (const slot of BODY_SLOTS) for (const id of CAR_IDS) {
    const list = bodyParts(slot, id);
    assert.equal(list[0], 'stock', `${slot} ${id}`);
    assert.equal(list.length, 3, `${slot} ${id}: three variants`);
    for (const v of list) assert.ok(BODY_NAMES[slot][v], `${slot} ${v} has a name`);
    assert.equal(defaultBuild(id)[slot], 'stock');
    for (const v of list) assert.equal(cleanBuild(id, { [slot]: v })[slot], v);
    assert.ok(Object.isFrozen(list));
  }
  // A value another car offers, or junk, is repaired to stock on this car.
  assert.equal(cleanBuild('brawlerV8', { bonnet: 'scoop' }).bonnet, 'stock');
  assert.equal(cleanBuild('kaido86', { exhaust: 'center' }).exhaust, 'stock');
  for (const junk of [null, 1, 'STOCK', ['twin'], {}]) assert.equal(cleanBuild('kaido86', { exhaust: junk }).exhaust, 'stock');
  // Old saves without body parts load as stock; body parts never make a build tuned.
  const old = { paint: 3, livery: false, wheel: 'mesh', wheelColor: 1, turbo: false, intake: 'stock', suspension: 'stock', tires: 'street' };
  assert.deepEqual(bodyOf(cleanBuild('raijinGt', old)), { wing: 'stock', front: 'stock', bonnet: 'stock', exhaust: 'stock' });
  const body = { wing: 'clean', front: 'splitter', bonnet: 'scoop', exhaust: 'big' };
  assert.ok(isStock({ ...defaultBuild('kaido86'), ...body }));
  assert.equal(sameBuild(defaultBuild('kaido86'), { ...defaultBuild('kaido86'), wing: 'clean' }), false);
  assert.deepEqual(bodyOf(undefined), { wing: 'stock', front: 'stock', bonnet: 'stock', exhaust: 'stock' });
  assert.ok(BODY_PARTS.wing.kaido86.includes('race'));
});

test('build: finish and carbon are the look only, filled in and repaired', () => {
  assert.deepEqual([...FINISHES], ['gloss', 'matte', 'pearl']);
  assert.deepEqual([...CARBON_KEYS], ['carbonWing', 'carbonFront', 'carbonBonnet']);
  for (const f of FINISHES) assert.ok(FINISH_NAMES[f], f);
  for (const k of ['finish', ...CARBON_KEYS]) { assert.ok(BUILD_KEYS.includes(k)); assert.ok(!PERFORMANCE_KEYS.includes(k)); }
  for (const id of CAR_IDS) {
    // A save or a remote player from before: gloss without carbon, and a livery that was on stays on.
    const old = { paint: 3, livery: true, wheel: 'mesh', wheelColor: 1, wing: 'stock', front: 'stock', bonnet: 'stock', exhaust: 'stock', turbo: false, intake: 'stock', suspension: 'stock', tires: 'street' };
    assert.deepEqual(cleanBuild(id, old), { ...old, finish: 'gloss', carbonWing: false, carbonFront: false, carbonBonnet: false, underglow: 0 });
    const all = { ...defaultBuild(id), finish: 'pearl', carbonWing: true, carbonFront: true, carbonBonnet: true };
    assert.deepEqual(cleanBuild(id, all), all);
    assert.ok(isStock(all));
    assert.equal(sameBuild(defaultBuild(id), all), false);
    for (const junk of [null, 1, 'GLOSS', 'chrome', {}, ['matte']]) assert.equal(cleanBuild(id, { finish: junk }).finish, 'gloss');
    for (const junk of [null, 1, 'true', {}]) for (const k of CARBON_KEYS) assert.equal(cleanBuild(id, { [k]: junk })[k], false);
  }
  assert.deepEqual(finishOf(undefined), { finish: 'gloss', carbonWing: false, carbonFront: false, carbonBonnet: false });
});
