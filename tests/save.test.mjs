// Saved settings and best times: defaults, merging, records and broken or old data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSave, DEFAULT_GRAPHICS, TRACK_LAYOUTS } from '../js/save.js';
import { CAR_IDS, defaultBuild } from '../js/car/build.js';
import { TRACK_DEFS, ARCHIVED_TRACKS } from '../js/track/trackDefs.js';

const DEFAULTS = { traffic: 'medium', dayRuns: true, trackId: 'kurogane-pass', carId: 'kaido86', mode: 'arcade', manual: false, camera: 'chase', fov: 90, lookSpeed: 1, graphics: DEFAULT_GRAPHICS, volume: 0.8, music: 0.7, radio: false, hudMap: 1, hudGauge: 1, hudMotion: true, ghost: true, motionBlur: true, gpuHint: true, nick: '' };

/** Minimal stand-in for localStorage. */
function fakeStorage(entries = {}) {
  const data = new Map(Object.entries(entries));
  return {
    data,
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => { data.set(k, String(v)); },
  };
}

test('defaults on an empty storage', () => {
  assert.deepEqual(createSave(fakeStorage()).get(), DEFAULTS);
});

test('set merges and survives a new instance', () => {
  const storage = fakeStorage();
  const save = createSave(storage);
  save.set({ carId: 'brawlerV8', manual: true });
  save.set({ trackId: 'kurogane-pass', fov: 105, camera: 'cockpit' });
  const want = { ...DEFAULTS, carId: 'brawlerV8', manual: true, trackId: 'kurogane-pass', fov: 105, camera: 'cockpit' };
  assert.deepEqual(save.get(), want);
  assert.deepEqual(createSave(storage).get(), want);
});

test('get returns a copy, changing it changes nothing', () => {
  const save = createSave(fakeStorage());
  save.get().carId = 'brawlerV8';
  assert.equal(save.get().carId, 'kaido86');
});

test('best and record keep the fastest time per track and mode', () => {
  const storage = fakeStorage();
  const save = createSave(storage);
  assert.equal(save.best('kurogane-pass', 'arcade'), null);
  assert.equal(save.record('kurogane-pass', 'arcade', 120, 'kaido86'), true);
  assert.equal(save.record('kurogane-pass', 'arcade', 125, 'brawlerV8'), false);
  assert.deepEqual(save.best('kurogane-pass', 'arcade'), { time: 120, carId: 'kaido86' });
  assert.equal(save.record('kurogane-pass', 'arcade', 118, 'brawlerV8'), true);
  assert.deepEqual(save.best('kurogane-pass', 'arcade'), { time: 118, carId: 'brawlerV8' });
  assert.equal(save.best('kurogane-pass', 'sim'), null);
  assert.equal(save.best('redline-circuit', 'arcade'), null);
  assert.deepEqual(createSave(storage).best('kurogane-pass', 'arcade'), { time: 118, carId: 'brawlerV8' });
  // Records and settings do not overwrite each other.
  save.set({ mode: 'sim' });
  assert.deepEqual(createSave(storage).best('kurogane-pass', 'arcade'), { time: 118, carId: 'brawlerV8' });
});

test('record ignores times that are not a finite positive number', () => {
  const save = createSave(fakeStorage());
  for (const t of [NaN, Infinity, -3, 0, null, '12']) assert.equal(save.record('proving-ground', 'arcade', t, 'kaido86'), false, String(t));
  assert.equal(save.best('proving-ground', 'arcade'), null);
});

test('corrupt or old saves fall back to defaults', () => {
  const throwing = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  const broken = createSave(throwing);
  assert.deepEqual(broken.get(), DEFAULTS);
  broken.set({ carId: 'brawlerV8' });                // still works in memory
  assert.equal(broken.get().carId, 'brawlerV8');
  assert.equal(broken.record('proving-ground', 'arcade', 80, 'kaido86'), true);

  assert.deepEqual(createSave(fakeStorage({ 'driftline.save': '{oops' })).get(), DEFAULTS);
  assert.deepEqual(createSave(fakeStorage({ 'driftline.save': 'null' })).get(), DEFAULTS);
  assert.deepEqual(createSave(fakeStorage({ 'driftline.save': '[1,2]' })).get(), DEFAULTS);
  assert.equal(createSave(fakeStorage({ 'driftline.save': '{"best":"x"}' })).best('proving-ground', 'arcade'), null);
  assert.equal(createSave(fakeStorage({ 'driftline.save': '{"best":{"proving-ground|arcade":{"time":"fast"}}}' })).best('proving-ground', 'arcade'), null);

  const old = createSave(fakeStorage({ 'driftline.view': '{"mode":"cockpit","fov":105}' })).get();
  assert.deepEqual(old, { ...DEFAULTS, camera: 'cockpit', fov: 105 });
  const level = createSave(fakeStorage({ 'driftline.view': '{"mode":"hood","fov":2}' })).get();
  assert.deepEqual(level, { ...DEFAULTS, camera: 'hood', fov: 90 });
  assert.deepEqual(createSave(fakeStorage({ 'driftline.view': '{oops' })).get(), DEFAULTS);
  assert.deepEqual(createSave(fakeStorage({ 'driftline.view': '{"mode":"spaceship","fov":"wide"}' })).get(), DEFAULTS);
  // A real save wins over the old entry.
  const both = fakeStorage({ 'driftline.view': '{"mode":"cockpit","fov":105}', 'driftline.save': '{"camera":"far"}' });
  assert.equal(createSave(both).get().camera, 'far');
});

test('unknown track or car ids fall back to the defaults', () => {
  const save = createSave(fakeStorage({ 'driftline.save': JSON.stringify({ trackId: 'moon-base', carId: 'hovercraft', mode: 'easy', manual: 'yes', camera: 'top', fov: 300 }) }));
  assert.deepEqual(save.get(), DEFAULTS);
  save.set({ trackId: 'kurogane-pass' });
  save.set({ trackId: 'nowhere', carId: 'brawlerV8', fov: 'wide' }); // bad values are ignored, good ones kept
  assert.equal(save.get().trackId, 'kurogane-pass');
  assert.equal(save.get().carId, 'brawlerV8');
  assert.equal(save.get().fov, 90);
  for (const { id } of TRACK_DEFS) {
    save.set({ trackId: id });
    assert.equal(save.get().trackId, id);
  }
  save.set({ trackId: 'kurogane-pass' });
  for (const { id } of ARCHIVED_TRACKS) {
    save.set({ trackId: id });
    assert.equal(save.get().trackId, 'kurogane-pass', `${id} is archived`);
  }
});

test('a stored setup on an archived track loads as Kurogane Pass, everything else stays', () => {
  for (const { id } of ARCHIVED_TRACKS) {
    const setup = { ...DEFAULTS, carId: 'raijinGt', mode: 'sim', manual: true, camera: 'hood', fov: 100, graphics: 'high', volume: 0.3, hudMap: 1.2, ghost: false, motionBlur: false, nick: 'Kai' };
    const save = createSave(fakeStorage({ 'driftline.save': JSON.stringify({ ...setup, trackId: id }) }));
    assert.deepEqual(save.get(), { ...setup, trackId: 'kurogane-pass' }, id);
  }
});

test('records, zone grades, ghosts and conditions of archived tracks survive a load and a save unchanged', () => {
  for (const { id } of ARCHIVED_TRACKS) {
    const kept = {
      best: {
        [`${id}|arcade|stock`]: { time: 81.5, carId: 'kaido86', layout: 1 },
        [`${id}|sim|tuned|wet`]: { time: 92.25, carId: 'brawlerV8', layout: 1 },
      },
      zones: { [`${id}|arcade|stock|damp`]: { layout: 1, grades: { [`${id}:4`]: 'S', [`${id}:0`]: 'B' } } },
      conditions: { [id]: { time: 'night', weather: 'storm' } },
    };
    const ghosts = { [`driftline.ghost.${id}|arcade|stock`]: 'DRY', [`driftline.ghost.${id}|sim|tuned|wet`]: 'WET' };
    const storage = fakeStorage({ 'driftline.save': JSON.stringify({ trackId: id, ...kept }), ...ghosts });
    // Two rounds: what the first save wrote is read and written again, with play on the pass in between.
    for (const fov of [95, 105]) {
      const save = createSave(storage);
      save.set({ fov });
      save.record('kurogane-pass', 'arcade', 300 - fov, 'kaido86');
      save.setZoneBest('kurogane-pass', 'arcade', 'stock', 'kurogane-pass:3', 'A');
      save.setConditions('kurogane-pass', { time: 'noon', weather: 'rain' });
      save.setGhost('kurogane-pass', 'arcade', 'stock', 'PASS');
      const stored = JSON.parse(storage.data.get('driftline.save'));
      for (const part of ['best', 'zones', 'conditions']) {
        const own = Object.fromEntries(Object.entries(stored[part]).filter(([key]) => key.startsWith(id)));
        assert.deepEqual(own, kept[part], `${id} ${part}`);
      }
      for (const [key, text] of Object.entries(ghosts)) assert.equal(storage.data.get(key), text, key);
    }
    const save = createSave(storage);
    assert.deepEqual(save.best(id, 'sim', 'tuned', 'wet'), { time: 92.25, carId: 'brawlerV8' });
    assert.deepEqual(save.zoneBest(id, 'arcade', 'stock', 'damp'), { [`${id}:4`]: 'S', [`${id}:0`]: 'B' });
    assert.equal(save.ghost(id, 'sim', 'tuned', 'wet'), 'WET');
    assert.deepEqual(save.conditions(id), { time: 'night', weather: 'storm' });
  }
});

test('blocked site data: reading localStorage itself throws, the save still works in memory', () => {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('SecurityError'); } });
  try {
    const save = createSave();
    assert.equal(save.get().fov, 90);
    save.set({ fov: 110 });
    assert.equal(save.get().fov, 110);
    assert.equal(save.record('kurogane-pass', 'arcade', 120, 'kaido86'), true);
  } finally {
    if (had) Object.defineProperty(globalThis, 'localStorage', had);
    else delete globalThis.localStorage;
  }
});

test('graphics defaults to DEFAULT_GRAPHICS and only accepts the four tiers', () => {
  assert.ok(['low', 'medium', 'high'].includes(DEFAULT_GRAPHICS));
  const storage = fakeStorage();
  const save = createSave(storage);
  assert.equal(save.get().graphics, DEFAULT_GRAPHICS);
  for (const tier of ['low', 'medium', 'high', 'ultra']) {
    save.set({ graphics: tier });
    assert.equal(save.get().graphics, tier);
    assert.equal(createSave(storage).get().graphics, tier);
  }
  save.set({ graphics: 'epic' });
  assert.equal(save.get().graphics, 'ultra');
  save.set({ graphics: 2 });
  assert.equal(save.get().graphics, 'ultra');
  assert.equal(createSave(fakeStorage({ 'driftline.save': '{"graphics":"epic"}' })).get().graphics, DEFAULT_GRAPHICS);
});

test('a pass best time from the old layout is dropped, other tracks keep theirs', () => {
  assert.equal(TRACK_LAYOUTS['kurogane-pass'], 2);
  const old = { best: { 'kurogane-pass|arcade': { time: 100, carId: 'kaido86' }, 'redline-circuit|arcade': { time: 80, carId: 'kaido86' } } };
  const storage = fakeStorage({ 'driftline.save': JSON.stringify(old) });
  const save = createSave(storage);
  assert.equal(save.best('kurogane-pass', 'arcade'), null);
  assert.deepEqual(save.best('redline-circuit', 'arcade'), { time: 80, carId: 'kaido86' });
  // A slower new pass time is a record now: the old one does not count.
  assert.equal(save.record('kurogane-pass', 'arcade', 180, 'brawlerV8'), true);
  assert.deepEqual(save.best('kurogane-pass', 'arcade'), { time: 180, carId: 'brawlerV8' });
  // A record stored with another layout number is dropped too.
  const wrong = { best: { 'kurogane-pass|sim': { time: 150, carId: 'kaido86', layout: 1 } } };
  assert.equal(createSave(fakeStorage({ 'driftline.save': JSON.stringify(wrong) })).best('kurogane-pass', 'sim'), null);
});

test('a new pass record survives a reload', () => {
  const storage = fakeStorage();
  const save = createSave(storage);
  assert.equal(save.record('kurogane-pass', 'sim', 175.5, 'kaido86'), true);
  const again = createSave(storage);
  assert.deepEqual(again.best('kurogane-pass', 'sim'), { time: 175.5, carId: 'kaido86' });
  assert.equal(again.record('kurogane-pass', 'sim', 176, 'kaido86'), false);
});

test('records: classes are separate, a tuned time never replaces a stock time and the other way round', () => {
  const storage = fakeStorage();
  const save = createSave(storage);
  assert.equal(save.record('redline-circuit', 'arcade', 90, 'kaido86', 'stock'), true);
  assert.equal(save.record('redline-circuit', 'arcade', 80, 'brawlerV8', 'tuned'), true);
  assert.deepEqual(save.best('redline-circuit', 'arcade'), { time: 90, carId: 'kaido86' }, 'stock is the default class');
  assert.deepEqual(save.best('redline-circuit', 'arcade', 'stock'), { time: 90, carId: 'kaido86' });
  assert.deepEqual(save.best('redline-circuit', 'arcade', 'tuned'), { time: 80, carId: 'brawlerV8' });
  // A stock time slower than the tuned best is still a stock record; a tuned time between both is not one.
  assert.equal(save.record('redline-circuit', 'arcade', 85, 'kaido86'), true);
  assert.equal(save.record('redline-circuit', 'arcade', 82, 'kaido86', 'tuned'), false);
  assert.deepEqual(save.best('redline-circuit', 'arcade', 'tuned'), { time: 80, carId: 'brawlerV8' });
  assert.deepEqual(save.best('redline-circuit', 'arcade', 'stock'), { time: 85, carId: 'kaido86' });
  const again = createSave(storage);
  assert.deepEqual(again.best('redline-circuit', 'arcade', 'stock'), { time: 85, carId: 'kaido86' });
  assert.deepEqual(again.best('redline-circuit', 'arcade', 'tuned'), { time: 80, carId: 'brawlerV8' });
  assert.equal(again.best('redline-circuit', 'sim', 'tuned'), null);
  // An unknown class is never stored and never read.
  assert.equal(save.record('redline-circuit', 'arcade', 10, 'kaido86', 'cheat'), false);
  assert.equal(save.best('redline-circuit', 'arcade', 'cheat'), null);
  assert.deepEqual(save.best('redline-circuit', 'arcade', 'stock'), { time: 85, carId: 'kaido86' });
});

test('records: old track|mode keys load as the stock class, nothing is lost, layouts still count', () => {
  const old = { camera: 'far', best: {
    'redline-circuit|arcade': { time: 80, carId: 'kaido86' },
    'proving-ground|sim': { time: 60, carId: 'brawlerV8', layout: 1 },
    'kurogane-pass|arcade': { time: 100, carId: 'kaido86' },                // old layout: dropped as before
    'kurogane-pass|sim': { time: 150, carId: 'kaido86', layout: 2 },
    'redline-circuit|arcade|tuned': { time: 70, carId: 'brawlerV8' },
    'redline-circuit|arcade|turbo': { time: 1, carId: 'kaido86' },          // unknown class: dropped
  } };
  const storage = fakeStorage({ 'driftline.save': JSON.stringify(old) });
  const save = createSave(storage);
  assert.equal(save.get().camera, 'far');
  assert.deepEqual(save.best('redline-circuit', 'arcade', 'stock'), { time: 80, carId: 'kaido86' });
  assert.deepEqual(save.best('redline-circuit', 'arcade', 'tuned'), { time: 70, carId: 'brawlerV8' });
  assert.deepEqual(save.best('proving-ground', 'sim'), { time: 60, carId: 'brawlerV8' });
  assert.equal(save.best('proving-ground', 'sim', 'tuned'), null);
  assert.equal(save.best('kurogane-pass', 'arcade'), null);
  assert.deepEqual(save.best('kurogane-pass', 'sim', 'stock'), { time: 150, carId: 'kaido86' });
  // After the next write the stored keys carry the class; a reload keeps every record.
  save.set({ fov: 100 });
  const keys = Object.keys(JSON.parse(storage.data.get('driftline.save')).best).sort();
  assert.deepEqual(keys, ['kurogane-pass|sim|stock', 'proving-ground|sim|stock', 'redline-circuit|arcade|stock', 'redline-circuit|arcade|tuned']);
  const again = createSave(storage);
  assert.deepEqual(again.best('redline-circuit', 'arcade'), { time: 80, carId: 'kaido86' });
  assert.deepEqual(again.best('redline-circuit', 'arcade', 'tuned'), { time: 70, carId: 'brawlerV8' });
  assert.deepEqual(again.best('proving-ground', 'sim'), { time: 60, carId: 'brawlerV8' });
  // An old key and a new stock key for the same race: the faster one wins.
  const both = { best: { 'proving-ground|arcade': { time: 50, carId: 'kaido86' }, 'proving-ground|arcade|stock': { time: 55, carId: 'brawlerV8' } } };
  assert.deepEqual(createSave(fakeStorage({ 'driftline.save': JSON.stringify(both) })).best('proving-ground', 'arcade'), { time: 50, carId: 'kaido86' });
});

test('garage: default builds on a fresh save, a copy each time', () => {
  const save = createSave(fakeStorage());
  for (const id of CAR_IDS) assert.deepEqual(save.garage(id), defaultBuild(id), id);
  const b = save.garage('kaido86');
  b.turbo = true;
  assert.equal(save.garage('kaido86').turbo, false, 'changing the copy changes nothing');
});

test('garage: setGarage cleans the build, writes at once and survives a reload', () => {
  const storage = fakeStorage();
  const save = createSave(storage);
  const tuned = { ...defaultBuild('brawlerV8'), paint: 5, livery: false, wheel: 'dish', wheelColor: 2, turbo: true, intake: 'cold-air', suspension: 'coilover', tires: 'drift' };
  save.setGarage('brawlerV8', tuned);
  assert.ok(storage.data.has('driftline.save'), 'written at once');
  assert.deepEqual(save.garage('brawlerV8'), tuned);
  assert.deepEqual(save.garage('kaido86'), defaultBuild('kaido86'), 'the other car keeps its build');
  const again = createSave(storage);
  assert.deepEqual(again.garage('brawlerV8'), tuned);
  assert.deepEqual(again.garage('kaido86'), defaultBuild('kaido86'));
  // Settings, records and garage do not overwrite each other.
  again.set({ camera: 'hood' });
  again.record('proving-ground', 'arcade', 70, 'brawlerV8', 'tuned');
  const third = createSave(storage);
  assert.deepEqual(third.garage('brawlerV8'), tuned);
  assert.equal(third.get().camera, 'hood');
  assert.deepEqual(third.best('proving-ground', 'arcade', 'tuned'), { time: 70, carId: 'brawlerV8' });
  // A broken field given to setGarage falls back to the default, field by field.
  save.setGarage('kaido86', { ...tuned, paint: 99, wheel: 'square' });
  assert.deepEqual(createSave(storage).garage('kaido86'), { ...tuned, paint: defaultBuild('kaido86').paint, wheel: 'stock' });
  // The kept build is a copy: changing the object handed in changes nothing.
  const mine = { ...tuned };
  save.setGarage('brawlerV8', mine);
  mine.turbo = false;
  assert.equal(save.garage('brawlerV8').turbo, true);
});

test('garage: a broken entry gives the default, field by field', () => {
  const load = (garage) => createSave(fakeStorage({ 'driftline.save': JSON.stringify({ garage }) }));
  for (const garage of ['x', 3, null, [1, 2], { kaido86: 'red' }, { kaido86: null }, { kaido86: [true] }]) {
    const save = load(garage);
    for (const id of CAR_IDS) assert.deepEqual(save.garage(id), defaultBuild(id), `${JSON.stringify(garage)} ${id}`);
  }
  const half = load({ kaido86: { paint: 3, wheel: 'mesh', wheelColor: 7, turbo: 'yes', tires: 'drift', intake: 'ram' } });
  assert.deepEqual(half.garage('kaido86'), { ...defaultBuild('kaido86'), paint: 3, wheel: 'mesh', tires: 'drift' });
  assert.deepEqual(half.garage('brawlerV8'), defaultBuild('brawlerV8'));
  // Unknown cars: the default build, and nothing is stored for them.
  const storage = fakeStorage();
  const save = createSave(storage);
  assert.deepEqual(save.garage('hovercraft'), defaultBuild('hovercraft'));
  save.setGarage('hovercraft', { turbo: true });
  const saved = storage.data.has('driftline.save') ? JSON.parse(storage.data.get('driftline.save')) : {};
  assert.ok(!('hovercraft' in (saved.garage ?? {})));
});

test('broken storage never throws: garage, setGarage, best and record keep working in memory', () => {
  const throwing = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  const full = { getItem: () => null, setItem() { throw new Error('QuotaExceededError'); } };
  for (const storage of [throwing, full, null, undefined, {}]) {
    const save = createSave(storage ?? undefined);
    assert.deepEqual(save.garage('kaido86'), defaultBuild('kaido86'));
    save.setGarage('kaido86', { ...defaultBuild('kaido86'), turbo: true });
    assert.equal(save.garage('kaido86').turbo, true);
    assert.equal(save.record('redline-circuit', 'arcade', 80, 'kaido86', 'tuned'), true);
    assert.deepEqual(save.best('redline-circuit', 'arcade', 'tuned'), { time: 80, carId: 'kaido86' });
    assert.equal(save.best('redline-circuit', 'arcade'), null);
  }
  // Getters that throw inside a stored build are repaired by cleanBuild.
  const save = createSave(fakeStorage());
  const evil = { get turbo() { throw new Error('boom'); }, paint: 4 };
  save.setGarage('brawlerV8', evil);
  assert.deepEqual(save.garage('brawlerV8'), { ...defaultBuild('brawlerV8'), paint: 4 });
});

test('save: the radio stays on or off, off at first', () => {
  const storage = fakeStorage(), s = createSave(storage);
  assert.equal(s.get().radio, false);
  s.set({ radio: true }); s.set({ radio: 'no' });
  assert.equal(createSave(storage).get().radio, true);
});

test('save: music volume 0..1, default 0.7, 0 is kept as off', () => {
  const storage = fakeStorage();
  const s = createSave(storage);
  assert.equal(s.get().music, 0.7);
  for (const music of [-0.1, 1.2, NaN, '0.5', null]) s.set({ music });
  assert.equal(s.get().music, 0.7);
  s.set({ music: 0 });
  assert.equal(createSave(storage).get().music, 0);
});

test('save: master volume 0..1, default 0.8, invalid values ignored', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const s = createSave(storage);
  assert.equal(s.get().volume, 0.8);
  s.set({ volume: 0.456 });
  assert.equal(s.get().volume, 0.46);
  for (const volume of [-0.1, 1.2, NaN, '0.5', null]) s.set({ volume });
  assert.equal(createSave(storage).get().volume, 0.46, 'survives a reload, junk ignored');
  s.set({ volume: 0 });
  assert.equal(createSave(storage).get().volume, 0);
});

test('save: HUD map and gauge size 0.8..1.5, default 1, invalid values ignored', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const s = createSave(storage);
  assert.equal(s.get().hudMap, 1);
  assert.equal(s.get().hudGauge, 1);
  s.set({ hudMap: 1.25, hudGauge: 0.8 });
  for (const v of [0.5, 2, NaN, '1.2', null]) s.set({ hudMap: v, hudGauge: v });
  const again = createSave(storage).get();
  assert.equal(again.hudMap, 1.25);
  assert.equal(again.hudGauge, 0.8);
});

test('save: ghost setting is a boolean, default true, invalid values ignored', () => {
  const storage = fakeStorage();
  const s = createSave(storage);
  assert.equal(s.get().ghost, true);
  s.set({ ghost: false });
  for (const ghost of [1, 'true', null, undefined, {}]) s.set({ ghost });
  assert.equal(s.get().ghost, false);
  assert.equal(createSave(storage).get().ghost, false, 'survives a reload');
  s.set({ ghost: true });
  assert.equal(createSave(storage).get().ghost, true);
  assert.equal(createSave(fakeStorage({ 'driftline.save': '{"ghost":"off"}' })).get().ghost, true);
});

test('save: ghosts live in their own key per track|mode|cls, apart from the main save', () => {
  const storage = fakeStorage();
  const s = createSave(storage);
  assert.equal(s.ghost('redline-circuit', 'arcade', 'stock'), null);
  assert.equal(s.setGhost('redline-circuit', 'arcade', 'stock', 'A'), true);
  assert.equal(s.setGhost('redline-circuit', 'arcade', 'tuned', 'B'), true);
  assert.equal(s.setGhost('redline-circuit', 'sim', 'stock', 'C'), true);
  assert.equal(s.setGhost('kurogane-pass', 'arcade', 'stock', 'D'), true);
  assert.equal(storage.data.get('driftline.ghost.redline-circuit|arcade|stock'), 'A');
  assert.equal(s.ghost('redline-circuit', 'arcade', 'stock'), 'A');
  assert.equal(s.ghost('redline-circuit', 'arcade', 'tuned'), 'B');
  assert.equal(s.ghost('redline-circuit', 'sim', 'stock'), 'C');
  assert.equal(s.ghost('kurogane-pass', 'arcade', 'stock'), 'D');
  assert.equal(s.ghost('kurogane-pass', 'sim', 'stock'), null);
  assert.equal(createSave(storage).ghost('redline-circuit', 'arcade', 'tuned'), 'B', 'survives a reload');
  // A new ghost replaces the old one; the main save holds no ghost.
  assert.equal(s.setGhost('redline-circuit', 'arcade', 'stock', 'A2'), true);
  assert.equal(s.ghost('redline-circuit', 'arcade', 'stock'), 'A2');
  s.set({ fov: 100 });
  assert.ok(!storage.data.get('driftline.save').includes('A2'));
  // Only non-empty strings are stored.
  for (const bad of ['', null, undefined, 42, {}]) assert.equal(s.setGhost('proving-ground', 'arcade', 'stock', bad), false);
  assert.equal(s.ghost('proving-ground', 'arcade', 'stock'), null);
});

test('save: broken or full storage never throws for ghosts', () => {
  const throwing = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  const full = { getItem: () => null, setItem() { throw new Error('QuotaExceededError'); } };
  for (const storage of [throwing, full, null, {}]) {
    const s = createSave(storage);
    assert.equal(s.setGhost('redline-circuit', 'arcade', 'stock', 'text'), false);
    assert.equal(s.ghost('redline-circuit', 'arcade', 'stock'), null);
  }
  const odd = createSave({ getItem: () => 42, setItem() {} });
  assert.equal(odd.ghost('redline-circuit', 'arcade', 'stock'), null);
});

test('zones: best grade per zone, S best, only a better grade is stored, a copy each time', () => {
  const storage = fakeStorage();
  const save = createSave(storage);
  assert.deepEqual(save.zoneBest('redline-circuit', 'arcade', 'stock'), {});
  assert.equal(save.setZoneBest('redline-circuit', 'arcade', 'stock', 'redline-circuit:4', 'B'), true);
  assert.equal(save.setZoneBest('redline-circuit', 'arcade', 'stock', 'redline-circuit:4', 'C'), false);
  assert.equal(save.setZoneBest('redline-circuit', 'arcade', 'stock', 'redline-circuit:4', 'B'), false);
  assert.equal(save.setZoneBest('redline-circuit', 'arcade', 'stock', 'redline-circuit:4', 'A'), true);
  assert.equal(save.setZoneBest('redline-circuit', 'arcade', 'stock', 'redline-circuit:0', 'S'), true);
  assert.deepEqual(save.zoneBest('redline-circuit', 'arcade', 'stock'), { 'redline-circuit:4': 'A', 'redline-circuit:0': 'S' });
  save.zoneBest('redline-circuit', 'arcade', 'stock')['redline-circuit:4'] = 'S';
  assert.equal(save.zoneBest('redline-circuit', 'arcade', 'stock')['redline-circuit:4'], 'A');
  // Mode and class are separate; everything survives a reload next to settings and records.
  assert.deepEqual(save.zoneBest('redline-circuit', 'sim', 'stock'), {});
  assert.deepEqual(save.zoneBest('redline-circuit', 'arcade', 'tuned'), {});
  save.set({ mode: 'sim' });
  save.record('redline-circuit', 'arcade', 100, 'kaido86');
  const again = createSave(storage);
  assert.deepEqual(again.zoneBest('redline-circuit', 'arcade', 'stock'), { 'redline-circuit:4': 'A', 'redline-circuit:0': 'S' });
  assert.deepEqual(again.best('redline-circuit', 'arcade'), { time: 100, carId: 'kaido86' });
  assert.equal(again.get().mode, 'sim');
});

test('zones: unknown tracks, modes, classes, grades and bad zone ids are never stored', () => {
  const save = createSave(fakeStorage());
  const bad = [
    ['nowhere', 'arcade', 'stock', 'nowhere:1', 'A'],
    ['redline-circuit', 'drag', 'stock', 'redline-circuit:1', 'A'],
    ['redline-circuit', 'arcade', 'gold', 'redline-circuit:1', 'A'],
    ['redline-circuit', 'arcade', 'stock', 'redline-circuit:1', 'X'],
    ['redline-circuit', 'arcade', 'stock', 'redline-circuit:1', null],
    ['redline-circuit', 'arcade', 'stock', 'proving-ground:1', 'A'],
    ['redline-circuit', 'arcade', 'stock', 'redline-circuit:', 'A'],
    ['redline-circuit', 'arcade', 'stock', 'redline-circuit:x', 'A'],
    ['redline-circuit', 'arcade', 'stock', 4, 'A'],
  ];
  for (const args of bad) assert.equal(save.setZoneBest(...args), false, JSON.stringify(args));
  assert.deepEqual(save.zoneBest('redline-circuit', 'arcade', 'stock'), {});
  assert.deepEqual(save.zoneBest('nowhere', 'arcade', 'stock'), {});
});

test('zones: loading keeps only valid entries, field by field, and the current track layout', () => {
  const zones = {
    'redline-circuit|arcade|stock': { grades: { 'redline-circuit:4': 'A', 'redline-circuit:0': 'Z', 'proving-ground:1': 'S', 'redline-circuit:x': 'B' } },
    'proving-ground|sim|tuned': { layout: 1, grades: { 'proving-ground:5': 'S' } },
    'kurogane-pass|arcade|stock': { layout: 1, grades: { 'kurogane-pass:3': 'S' } },            // old layout
    'kurogane-pass|sim|stock': { layout: TRACK_LAYOUTS['kurogane-pass'], grades: { 'kurogane-pass:9': 'B' } },
    'nowhere|arcade|stock': { grades: { 'nowhere:1': 'A' } },
    'redline-circuit|arcade': { grades: { 'redline-circuit:1': 'A' } },
    'redline-circuit|arcade|stock|x': { grades: { 'redline-circuit:1': 'A' } },
    'proving-ground|arcade|stock': { grades: ['S'] },
    'proving-ground|arcade|tuned': 'S',
  };
  const storage = fakeStorage({ 'driftline.save': JSON.stringify({ ...DEFAULTS, zones }) });
  const save = createSave(storage);
  assert.deepEqual(save.zoneBest('redline-circuit', 'arcade', 'stock'), { 'redline-circuit:4': 'A' });
  assert.deepEqual(save.zoneBest('proving-ground', 'sim', 'tuned'), { 'proving-ground:5': 'S' });
  assert.deepEqual(save.zoneBest('kurogane-pass', 'arcade', 'stock'), {});
  assert.deepEqual(save.zoneBest('kurogane-pass', 'sim', 'stock'), { 'kurogane-pass:9': 'B' });
  assert.deepEqual(save.zoneBest('proving-ground', 'arcade', 'stock'), {});
  assert.deepEqual(save.zoneBest('proving-ground', 'arcade', 'tuned'), {});
  // A broken zones field, or none at all, is an empty start; the rest of the save is unharmed.
  for (const raw of [undefined, null, 'x', 5, []]) {
    const s = createSave(fakeStorage({ 'driftline.save': JSON.stringify({ ...DEFAULTS, carId: 'brawlerV8', zones: raw }) }));
    assert.deepEqual(s.zoneBest('redline-circuit', 'arcade', 'stock'), {});
    assert.equal(s.get().carId, 'brawlerV8');
  }
  // The stored form after a write: cleaned and with the layout.
  save.setZoneBest('redline-circuit', 'arcade', 'stock', 'redline-circuit:4', 'S');
  const stored = JSON.parse(storage.data.get('driftline.save')).zones;
  assert.deepEqual(Object.keys(stored).sort(), ['kurogane-pass|sim|stock', 'proving-ground|sim|tuned', 'redline-circuit|arcade|stock']);
  assert.deepEqual(stored['redline-circuit|arcade|stock'], { layout: 1, grades: { 'redline-circuit:4': 'S' } });
});

test('zones: broken storage never throws, grades still work in memory', () => {
  const storage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('full'); } };
  const save = createSave(storage);
  assert.equal(save.setZoneBest('proving-ground', 'arcade', 'stock', 'proving-ground:4', 'B'), true);
  assert.deepEqual(save.zoneBest('proving-ground', 'arcade', 'stock'), { 'proving-ground:4': 'B' });
  const none = createSave(null);
  assert.equal(none.setZoneBest('proving-ground', 'arcade', 'stock', 'proving-ground:4', 'B'), true);
  assert.deepEqual(none.zoneBest('proving-ground', 'arcade'), { 'proving-ground:4': 'B' });
});

test('save: old records, zone grades and ghosts count as the dry road', () => {
  const storage = fakeStorage({
    'driftline.save': JSON.stringify({
      best: { 'redline-circuit|arcade|stock': { time: 91.5, carId: 'kaido86' } },
      zones: { 'redline-circuit|arcade|stock': { grades: { 'redline-circuit:2': 'A' } } },
    }),
    'driftline.ghost.redline-circuit|arcade|stock': 'GHOST',
  });
  const s = createSave(storage);
  assert.deepEqual(s.best('redline-circuit', 'arcade', 'stock', 'dry'), { time: 91.5, carId: 'kaido86' });
  assert.deepEqual(s.best('redline-circuit', 'arcade', 'stock'), { time: 91.5, carId: 'kaido86' });
  assert.equal(s.best('redline-circuit', 'arcade', 'stock', 'wet'), null);
  assert.deepEqual(s.zoneBest('redline-circuit', 'arcade', 'stock', 'dry'), { 'redline-circuit:2': 'A' });
  assert.deepEqual(s.zoneBest('redline-circuit', 'arcade', 'stock', 'damp'), {});
  assert.equal(s.ghost('redline-circuit', 'arcade', 'stock', 'dry'), 'GHOST');
  assert.equal(s.ghost('redline-circuit', 'arcade', 'stock', 'wet'), null);
});

test('save: records, zone grades and ghosts are kept per road state', () => {
  const storage = fakeStorage();
  const s = createSave(storage);
  assert.equal(s.record('kurogane-pass', 'arcade', 200, 'raijinGt', 'stock', 'wet'), true);
  assert.equal(s.best('kurogane-pass', 'arcade', 'stock', 'dry'), null);
  assert.equal(s.record('kurogane-pass', 'arcade', 180, 'raijinGt', 'stock', 'dry'), true);
  assert.equal(s.record('kurogane-pass', 'arcade', 210, 'raijinGt', 'stock', 'wet'), false);
  assert.equal(s.best('kurogane-pass', 'arcade', 'stock', 'wet').time, 200);
  assert.equal(s.record('kurogane-pass', 'arcade', 100, 'raijinGt', 'stock', 'slush'), false, 'unknown road never stored');
  assert.equal(s.setGhost('kurogane-pass', 'arcade', 'stock', 'W', 'wet'), true);
  assert.equal(s.ghost('kurogane-pass', 'arcade', 'stock', 'dry'), null);
  assert.equal(s.ghost('kurogane-pass', 'arcade', 'stock', 'wet'), 'W');
  assert.equal(s.setZoneBest('kurogane-pass', 'arcade', 'stock', 'kurogane-pass:3', 'S', 'damp'), true);
  assert.deepEqual(s.zoneBest('kurogane-pass', 'arcade', 'stock'), {});
  const again = createSave(storage);
  assert.equal(again.best('kurogane-pass', 'arcade', 'stock', 'wet').time, 200);
  assert.equal(again.best('kurogane-pass', 'arcade', 'stock', 'dry').time, 180);
  assert.deepEqual(again.zoneBest('kurogane-pass', 'arcade', 'stock', 'damp'), { 'kurogane-pass:3': 'S' });
});

test('save: time and weather per track, repaired, defaults from the track', () => {
  const storage = fakeStorage({ 'driftline.save': JSON.stringify({ conditions: { 'kurogane-pass': { time: 'x', weather: 'rain' }, nope: { time: 'night' } } }) });
  const s = createSave(storage);
  assert.deepEqual(s.conditions('kurogane-pass'), { time: 'dusk', weather: 'rain' });
  assert.deepEqual(s.conditions('redline-circuit'), { time: 'afternoon', weather: 'clear' });
  assert.deepEqual(s.conditions('proving-ground'), { time: 'noon', weather: 'clear' });
  s.setConditions('redline-circuit', { time: 'night', weather: 'storm' });
  s.setConditions('nope', { time: 'night' });
  const again = createSave(storage);
  assert.deepEqual(again.conditions('redline-circuit'), { time: 'night', weather: 'storm' });
  assert.equal(JSON.parse(storage.data.get('driftline.save')).conditions.nope, undefined);
});

test('save: look around sensitivity 0.2..3, default 1, invalid values ignored', () => {
  const storage = fakeStorage(), s = createSave(storage);
  s.set({ lookSpeed: 1.704 });
  for (const lookSpeed of [0, 3.1, NaN, '2', null]) s.set({ lookSpeed });
  assert.equal(createSave(storage).get().lookSpeed, 1.7);
});

test('traffic: four modes, and a save from before them keeps its choice', () => {
  const load = (o) => { let text = JSON.stringify(o); return createSave({ getItem: (k) => (k.startsWith('driftline') && !k.includes('ghost') ? text : null), setItem(k, v) { text = v; } }); };
  for (const [was, is] of [[true, 'medium'], [false, 'none'], [undefined, 'medium'], ['low', 'low'], ['high', 'high'], ['full', 'medium']]) assert.equal(load({ traffic: was }).get().traffic, is, String(was));
  const s = load({}); s.set({ traffic: 'high' }); assert.equal(s.get().traffic, 'high'); s.set({ traffic: 'full' }); assert.equal(s.get().traffic, 'high');
});
