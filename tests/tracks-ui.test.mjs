// Setup of a run (js/ui/menu/drive.js): its rows and words; the garage pages; the record label per road state.
import test from 'node:test';
import assert from 'node:assert/strict';
import { setupRows, roundsOf, kindOf } from '../js/ui/menu/drive.js';
import { PAGES, resetPage } from '../js/ui/menu/garage.js';
import { carCells, partCells, tint, LIGHT, DARK } from '../js/ui/menu/motif.js';
import { defaultBuild, cleanBuild, CAR_IDS, WHEELS, PAINTS } from '../js/car/build.js';
import { recordLabel } from '../js/ui/hud.js';
import { createSave } from '../js/save.js';

const TRACKS = [{ id: 'kurogane-pass', name: 'Kurogane Pass', kind: 'pass', lengthKm: 4.9, mood: 'dusk' }, { id: 'hagane-harbor', name: 'Hagane Harbor', kind: 'circuit', laps: 3, lengthKm: 2.81, mood: 'dusk' },
  { id: 'akagane-expressway', name: 'Akagane Expressway', kind: 'circuit', endless: true, lengthKm: 10.4, mood: 'day' }];

function setup(more = {}) {
  const save = createSave({ getItem: () => null, setItem() {} }), picked = { trackId: 'kurogane-pass', carId: 'kaido86', mode: 'arcade' }, went = [];
  let changes = 0, traffic = 'medium';
  const rows = setupRows({ picked, trackId: () => picked.trackId, tracks: TRACKS, carName: () => 'Kaido 86', conditions: { get: (id) => save.conditions(id), set: (id, c) => save.setConditions(id, c) }, changeCar: () => true,
    setTrack(id) { picked.trackId = id; changes++; }, savePicked() {}, traffic: { get: () => traffic, set(v) { traffic = v; } }, go: (name) => went.push(name), has: { garage: true }, changed() { changes++; }, ...more });
  return { save, picked, went, rows, row: (label) => rows.find((r) => r.label === label), get changes() { return changes; } };
}

test('the setup shows car, track, time, weather, traffic and mode, traffic only where there is some', () => {
  const s = setup(), shown = () => s.rows.filter((r) => !r.hidden?.()).map((r) => r.label);
  assert.deepEqual(shown(), ['Car', 'Track', 'Time', 'Weather', 'Mode']);
  s.picked.trackId = 'akagane-expressway';
  assert.deepEqual(shown(), ['Car', 'Track', 'Time', 'Weather', 'Traffic', 'Mode']);
  const names = []; for (let k = 0; k < 4; k++) { names.push(s.row('Traffic').text()); assert.ok(s.row('Traffic').say()); s.row('Traffic').step(1); }
  assert.deepEqual(names, ['Medium', 'High', 'None', 'Low']);
});

test('in a room the place counts for everyone; held back, it is only shown', () => {
  let why = '';
  const s = setup({ shared: () => 'For everyone in the room.', held: () => why }), place = ['Track', 'Time', 'Weather', 'Traffic'];
  for (const l of place) { assert.match(s.row(l).say(), /For everyone in the room\.$/); assert.equal(s.row(l).fixed(), false); }
  why = 'Mika chooses this for the room.';
  for (const l of place) { assert.equal(s.row(l).say(), why); assert.equal(s.row(l).fixed(), true); }
  for (const l of ['Car', 'Mode']) { assert.ok(!s.row(l).fixed?.(), 'always one\'s own'); assert.doesNotMatch(s.row(l).say(), /room/); }
});

test('tracks step round, and time and weather belong to their track', () => {
  const s = setup();
  s.row('Track').step(-1);
  assert.equal(s.picked.trackId, 'akagane-expressway');
  s.row('Track').step(1);
  assert.equal(s.row('Track').text(), 'Kurogane Pass');
  const time = s.row('Time').text();
  s.row('Time').step(1); s.row('Weather').step(-1);
  assert.notEqual(s.row('Time').text(), time);
  assert.equal(s.row('Weather').text(), 'Storm');
  assert.equal(s.save.conditions('kurogane-pass').weather, 'storm');
  assert.equal(s.save.conditions('hagane-harbor').weather, 'clear');
  assert.equal(s.changes, 4);
});

test('a row that opens a screen has a button with a name', () => {
  const s = setup();
  assert.equal(s.row('Car').more, 'Garage'); s.row('Car').open();
  assert.equal(s.row('Track').more, 'See all'); s.row('Track').open();
  assert.deepEqual(s.went, ['garage-car', 'track']);
});

test('a track says what it is', () => {
  assert.deepEqual(TRACKS.map(roundsOf), ['1 run', '3 laps', 'Endless']);
  assert.equal(kindOf(TRACKS[0]), 'Mountain pass, 4.9 km downhill');
  assert.equal(kindOf(TRACKS[2]), 'City expressway, 10.4 km ring');
});

test('every value of a garage page is one the build keeps, and a page goes back to stock alone', () => {
  for (const id of CAR_IDS) for (const page of PAGES) for (const row of page.rows) for (const [value, name] of typeof row.values === 'function' ? row.values(id) : row.values) {
    assert.ok(name, `${row.key} ${value}`);
    assert.equal(cleanBuild(id, { ...defaultBuild(id), wheel: 'six', [row.key]: value })[row.key], value);
  }
  const build = { ...defaultBuild('kaido86'), paint: 3, turbo: true, carbonWing: true }, next = resetPage(PAGES[0], 'kaido86', build);
  assert.equal(resetPage(PAGES[2], 'kaido86', build).carbonWing, false);
  assert.equal(next.paint, defaultBuild('kaido86').paint);
  assert.equal(next.turbo, true);
});

test('every choice in the garage has its picture on the sheet it is taken from', () => {
  for (const id of CAR_IDS) {
    const own = carCells(id), shared = partCells();
    for (const wheel of WHEELS) for (const page of PAGES) for (const row of page.rows) {
      if (row.hidden?.({ wheel })) continue;
      for (const [value] of typeof row.values === 'function' ? row.values(id) : row.values) {
        if (row.dot) { assert.match(row.dot(value), /^#[0-9a-f]{6}$/); continue; }
        const m = row.motif(value, { ...defaultBuild(id), wheel }, id), list = m.car ? own : shared;
        for (const name of m.hex ? [`${m.name}:light`, `${m.name}:dark`] : [m.name]) assert.ok(list.includes(name), `${id} ${name}`);
      }
    }
  }
});

test('a picture wears the two paints it was taken in, and those between', () => {
  const light = [232, 228, 218, 255], dark = [21, 23, 27, 255];
  const near = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= 1, `${a} ${b}`));
  near(tint([...light], dark, PAINTS[LIGHT].hex), light);
  near(tint([...light], dark, PAINTS[DARK].hex), dark);
  near(tint([...light], dark, '#c2181b'), [194, 24, 27, 255]);
  near(tint([90, 90, 90, 255], [90, 90, 90, 255], '#c2181b'), [90, 90, 90, 255]); // glass stays as it is
});

test('the record label names the road unless it is dry', () => {
  assert.equal(recordLabel(false, 'dry'), 'Best');
  assert.equal(recordLabel(true, 'dry'), 'Record');
  assert.equal(recordLabel(false, 'wet'), 'Best · Wet');
  assert.equal(recordLabel(true, 'damp'), 'Record · Damp');
});
