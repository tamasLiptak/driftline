// Online race: server rules, grid spots, the race clock from GO, order and texts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRooms } from '../server/rooms.mjs';
import { parseClient, parseServer, MAX_PLAYERS, RACE_COUNTDOWN, RACE_GRACE, RACE_MAX } from '../js/net/protocol.js';
import { FRAME_SIZE } from '../js/physics/frame.js';
import { defaultBuild } from '../js/car/build.js';
import { DT, createCar, stepCars } from '../js/physics/car.js';
import { buildSpec } from '../js/physics/specs.js';
import { ALL_TRACKS } from '../js/track/trackDefs.js';
import { buildTrack } from '../js/track/buildTrack.js';
import { createRace } from '../js/game/race.js';
import { createDrift } from '../js/game/drift.js';
import { createAutopilot } from '../js/game/autopilot.js';
import { gridSpot, GRID_PITCH } from '../js/game/grid.js';
import { isRacing, standings, gapText, countText } from '../js/game/roomRace.js';
import { resultCells } from '../js/ui/raceHud.js';

const J = JSON.stringify;
const look = defaultBuild('kaido86');
const frame = () => { const f = new Array(FRAME_SIZE).fill(0); f[6] = 1; return f; };

/** A room with `n` players. driving: they have sent a state. */
function room(n, driving = n) {
  let t = 1000;
  const rooms = createRooms({ now: () => t });
  const players = [];
  for (let i = 0; i < n; i++) players.push(join(i ? players[0].code : null, `P${i + 1}`));
  function join(code, name) {
    const c = { inbox: [] };
    c.handle = rooms.connect((text) => { assert.ok(parseServer(text), text); c.inbox.push(JSON.parse(text)); });
    c.send = (m) => c.handle.receive(J(m));
    c.drive = (p = 0) => c.send({ t: 'state', f: frame(), d: 0, s: 0, p });
    c.all = (type) => c.inbox.filter((m) => m.t === type);
    c.send({ t: code ? 'join' : 'create', code, name, car: 'kaido86', look, track: 'kurogane-pass' });
    const w = c.inbox.at(-1);
    c.id = w.id; c.code = w.code;
    return c;
  }
  players.slice(0, driving).forEach((c) => c.drive());
  return { players, join, at: (v) => { t = v; }, pass: (ms) => { t += ms; }, now: () => t };
}

test('race start: host only, same GO time and grid for all, no second start', () => {
  const { players: [a, b, c], now } = room(3, 2);
  b.send({ t: 'race', on: 1 });
  assert.equal(a.all('grid').length, 0, 'only the host starts');
  a.send({ t: 'race', on: 1 });
  const grid = { t: 'grid', go: now() + RACE_COUNTDOWN, slots: [a.id, b.id] };
  for (const x of [a, b, c]) assert.deepEqual(x.all('grid'), [grid], 'the third is still loading and not on the grid');
  a.send({ t: 'race', on: 1 });
  assert.equal(a.all('grid').length, 1);
});

test('race start: a player who entered but has not moved yet (paused) is on the grid', () => {
  const { players: [a, b] } = room(2, 0);
  a.send({ t: 'car', car: 'kaido86', look });
  a.send({ t: 'drive', on: 1 });
  a.send({ t: 'race', on: 1 });
  assert.deepEqual(b.all('grid')[0].slots, [a.id]);
});

test('race finish: results to all, over when everyone is in, next grid reversed', () => {
  const { players: [a, b, c], pass, now } = room(3);
  a.send({ t: 'race', on: 1 });
  a.send({ t: 'finish', time: 1, score: 0 });
  assert.equal(a.all('result').length, 0, 'not before GO');
  pass(RACE_COUNTDOWN + 60000);
  b.send({ t: 'finish', time: 59.9, score: 300 });
  b.send({ t: 'finish', time: 58, score: 999 });
  assert.deepEqual(c.all('result'), [{ t: 'result', id: b.id, time: 59.9, score: 300 }], 'one finish per player');
  pass(1000);
  a.send({ t: 'finish', time: 3, score: 5 });
  assert.equal(a.all('result').at(-1).time, 61, 'a time that does not fit the clock counts as the server time');
  c.drive(5000);
  assert.equal(a.all('over').length, 0);
  pass(1000);
  c.send({ t: 'finish', time: 61.9, score: 7 });
  for (const x of [a, b, c]) assert.deepEqual(x.all('over').at(-1).results.map((r) => [r.id, r.time]), [[b.id, 59.9], [a.id, 61], [c.id, 61.9]]);
  a.send({ t: 'race', on: 1 });
  assert.deepEqual(a.all('grid').at(-1), { t: 'grid', go: now() + RACE_COUNTDOWN, slots: [c.id, a.id, b.id] });
});

test('race end: grace time after the winner, longest race, host ends it, leavers, new host', () => {
  {
    const { players: [a, b, c], pass } = room(3);
    a.send({ t: 'race', on: 1 });
    pass(RACE_COUNTDOWN + 50000);
    a.send({ t: 'finish', time: 49.9, score: 0 });
    b.drive(900); c.drive(1500);
    pass(RACE_GRACE);
    b.send({ t: 'ping', c: 1 });
    assert.equal(b.all('over').length, 0);
    pass(1);
    b.send({ t: 'ping', c: 1 });
    assert.deepEqual(b.all('over')[0].results.map((r) => [r.id, r.time]), [[a.id, 49.9], [c.id, null], [b.id, null]], 'the rest by distance');
  }
  {
    const { players: [a, b], pass } = room(2);
    a.send({ t: 'race', on: 1 });
    pass(RACE_COUNTDOWN + RACE_MAX + 1);
    b.send({ t: 'ping', c: 1 });
    assert.equal(b.all('over').length, 1);
  }
  {
    const { players: [a, b, c], pass } = room(3);
    a.send({ t: 'race', on: 1 });
    pass(RACE_COUNTDOWN + 20000);
    b.send({ t: 'race', on: 0 });
    assert.equal(b.all('over').length, 0);
    a.handle.disconnect();
    b.send({ t: 'finish', time: 19.9, score: 0 });
    assert.equal(b.all('over').length, 0, 'c is still racing');
    c.handle.disconnect();
    assert.equal(b.all('over').length, 1, 'the last open racer left');
    b.send({ t: 'race', on: 1 });
    b.send({ t: 'race', on: 0 });
    assert.deepEqual(b.all('over').at(-1).results, [{ id: b.id, name: 'P2', time: null, score: 0 }], 'the new host can start and end');
  }
});

test('joining during a race: sees grid and results, is not in it', () => {
  const { players: [a, b], join, pass, now } = room(2);
  a.send({ t: 'race', on: 1 });
  const go = now() + RACE_COUNTDOWN;
  pass(RACE_COUNTDOWN + 30000);
  a.send({ t: 'finish', time: 30, score: 4 });
  const d = join(a.code, 'Late');
  assert.deepEqual(d.inbox.map((m) => m.t), ['welcome', 'grid', 'result']);
  assert.equal(d.inbox[1].go, go);
  d.drive();
  d.send({ t: 'finish', time: 30, score: 4 });
  assert.equal(b.all('result').length, 1);
});

test('messages: broken race messages are dropped', () => {
  for (const m of [{ t: 'race' }, { t: 'race', on: 2 }, { t: 'finish', time: -1, score: 0 }, { t: 'finish', time: 1e9, score: 0 }, { t: 'finish', time: 5 }]) assert.equal(parseClient(J(m)), null, J(m));
  for (const m of [{ t: 'grid', go: 1, slots: [] }, { t: 'grid', go: 1, slots: [1, 1] }, { t: 'grid', go: 1, slots: [0] }, { t: 'grid', slots: [1] },
    { t: 'result', id: 1, time: null, score: 0 }, { t: 'over' }, { t: 'over', results: [{ id: 1, name: '', time: 1, score: 0 }] },
    { t: 'over', results: [{ id: 1, name: 'A', time: -4, score: 0 }] }]) assert.equal(parseServer(J(m)), null, J(m));
});

for (const def of ALL_TRACKS) {
  const track = buildTrack(def);
  test(`${def.id}: a full grid stands on the road, apart, facing forward`, () => {
    for (let n = 1; n <= MAX_PLAYERS; n++) {
      const spots = Array.from({ length: n }, (_, i) => gridSpot(track, i, n));
      const seen = spots.map((s) => track.project(s.pos.x, s.pos.z, undefined, {}));
      spots.forEach((s, i) => {
        assert.equal(seen[i].offRoad, false);
        const road = track.points[seen[i].index];
        assert.ok(Math.abs(seen[i].lateral) < road.width / 2 - 1, 'the whole car on the road');
        assert.ok(Math.sin(s.yaw) * road.tx + Math.cos(s.yaw) * road.tz > 0.99);
        if (track.closed === false) assert.ok(seen[i].dist > 4, 'road behind the last car');
        if (i) assert.ok(Math.abs(seen[i - 1].dist - seen[i].dist - GRID_PITCH) < 1.2, 'one row apart');
      });
    }
  });

  test(`${def.id}: race from the last grid spot, clock from GO, metres never jump`, () => {
    const n = MAX_PLAYERS, spot = gridSpot(track, n - 1, n);
    const car = createCar(buildSpec('kaido86'), 'arcade', spot);
    const race = createRace(track), drift = createDrift();
    const laps = track.closed === false ? 1 : 2;
    race.laps = laps;
    const pilot = createAutopilot(track, { drift: false });
    const input = { throttle: 0, brake: 0, steer: 0, handbrake: 0, boost: 0, shift: 0, manual: false };
    const events = [];
    race.update(car, DT);
    race.launch();
    let time = 0, last = race.raced, finish = null, jump = 0;
    const from = last;
    while (!finish && time < (def.lanes ? 620 : 400)) { // two laps of the long expressway take nine minutes
      pilot.control(car, drift, race, input);
      stepCars([car], [input], track, DT);
      time += DT;
      const e = race.update(car, DT);
      if (e && e.type !== 'checkpoint') events.push(e.type);
      if (e?.type === 'finish') finish = e;
      jump = Math.max(jump, Math.abs(race.raced - last));
      last = race.raced;
    }
    assert.ok(finish, 'finished');
    assert.deepEqual(events, laps === 2 ? ['lap', 'finish'] : ['finish'], 'the first crossing is the start line, not a lap');
    assert.ok(Math.abs(finish.time - time) <= DT + 1e-6, `clock ${finish.time} from GO ${time}`);
    assert.ok(from < (track.closed === false ? 40 : 0), `start at ${from}`);
    assert.ok(jump < 3, `largest jump ${jump} m`);
    assert.ok(Math.abs(last - (track.closed === false ? track.length - track.startDist : laps * track.length)) < 3);
  });
}

test('respawn: the grid spot before the first checkpoint', () => {
  const track = buildTrack(ALL_TRACKS.find((d) => d.kind === 'circuit')), race = createRace(track), spot = gridSpot(track, 3, 4);
  assert.deepEqual(race.respawn(spot), spot);
  assert.deepEqual(race.respawn(), track.spawn);
});

test('standings: finished by time, then by distance; who left without a finish is out', () => {
  const race = { go: 0, slots: [1, 2, 3, 4, 5], done: new Map([[4, { time: 70, score: 1 }], [2, { time: 60, score: 2 }]]) };
  const players = new Map([[1, { raced: 100 }], [2, { raced: 900 }], [3, { raced: 250 }], [9, { raced: 5000 }]]);
  assert.deepEqual(standings(race, players).map((r) => r.id), [2, 4, 3, 1]);
  assert.equal(isRacing(race, 1), true);
  assert.equal(isRacing(race, 2), false);
  assert.equal(isRacing(race, 9), false);
  assert.equal(isRacing(null, 1), false);
});

test('texts: gap, start count, result rows', () => {
  assert.equal(gapText(123.4, 100), '▲ 23 m');
  assert.equal(gapText(88, 100), '▼ 12 m');
  assert.deepEqual([6000, 3001, 3000, 2001, 2000, 1, 0, -999, -1000].map(countText), ['Get ready', 'Get ready', '3', '3', '2', '1', 'GO', 'GO', '']);
  assert.deepEqual(resultCells({ name: 'Kai', time: 61.5, score: 1234.4 }, 0, true), ['1', 'Kai', '1:01.50', (1234).toLocaleString('en-US')]);
  assert.deepEqual(resultCells({ name: 'Bo', time: null }, 1, true), ['–', 'Bo', 'Not finished', '']);
  assert.equal(resultCells({ name: 'Bo', time: null }, 1, false)[2], 'Driving');
});
