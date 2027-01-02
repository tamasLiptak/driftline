// Online rooms protocol: codes, names, looks, frames and strict parsing of every message type.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  NET_PATH, MAX_PLAYERS, NAME_MAX, CODE_LENGTH, STATE_HZ, MAX_MESSAGE_BYTES, MAX_MSGS_PER_SEC,
  CODE_ALPHABET, TRACK_IDS, makeCode, isCode, cleanName, cleanLook, cleanFrame, parseClient, parseServer,
  packTraffic, readTraffic,
} from '../js/net/protocol.js';
import { TRAFFICS } from '../js/world/conditions.js';
import { FRAME_SIZE } from '../js/physics/frame.js';
import { defaultBuild } from '../js/car/build.js';
import { ARCHIVED_TRACKS } from '../js/track/trackDefs.js';

const J = JSON.stringify;
const frame = () => { const f = new Array(FRAME_SIZE).fill(0); f[6] = 1; f[11] = 3000; f[28] = 2; f[29] = 8; return f; };
const look = defaultBuild('kaido86');

test('constants', () => {
  assert.equal(NET_PATH, '/net');
  assert.equal(MAX_PLAYERS, 8);
  assert.equal(NAME_MAX, 16);
  assert.equal(CODE_LENGTH, 5);
  assert.equal(STATE_HZ, 20);
  assert.equal(MAX_MESSAGE_BYTES, 2048);
  assert.equal(MAX_MSGS_PER_SEC, 60);
  assert.deepEqual(TRACK_IDS, ['kurogane-pass', 'hagane-harbor', 'akagane-expressway'], 'only tracks in the game, no archived ones');
});

test('codes: unambiguous alphabet, right length, makeCode with custom random', () => {
  for (const ch of 'IO01L') assert.ok(!CODE_ALPHABET.includes(ch), ch);
  assert.equal(CODE_ALPHABET, CODE_ALPHABET.toUpperCase());
  for (let i = 0; i < 200; i++) assert.ok(isCode(makeCode()));
  assert.equal(makeCode(() => 0), CODE_ALPHABET[0].repeat(5));
  assert.equal(makeCode(() => 0.999999), CODE_ALPHABET.at(-1).repeat(5));
  assert.ok(isCode(makeCode(() => 1)));
  assert.ok(isCode(makeCode(() => NaN)));
  assert.ok(!isCode('ABCD'));
  assert.ok(!isCode('ABCDEF'));
  assert.ok(!isCode('abcde'));
  assert.ok(!isCode('ABCD1'));
  assert.ok(!isCode('ABCDI'));
  assert.ok(!isCode(12345));
  assert.ok(!isCode(null));
});

test('cleanName: trims, strips invisible characters, collapses spaces, limits length', () => {
  assert.equal(cleanName('  Kai  '), 'Kai');
  assert.equal(cleanName('Drift   King'), 'Drift King');
  assert.equal(cleanName('a\tb\nc'), 'a b c');
  assert.equal(cleanName('Ka\u0000i\u0007'), 'Kai');
  assert.equal(cleanName('Ka\u200bi\u200d\ufeff'), 'Kai');
  assert.equal(cleanName('\u202eevil'), 'evil');
  assert.equal(cleanName('Zoë'), 'Zoë');
  assert.equal(cleanName('Zoe\u0308'), 'Zoë'); // NFC
  assert.equal(cleanName('ドリフト王'), 'ドリフト王');
  assert.equal(cleanName('🚗💨'), '🚗💨');
  assert.equal(cleanName('x'.repeat(16)), 'x'.repeat(16));
  assert.equal(cleanName('🚗'.repeat(16)), '🚗'.repeat(16)); // counted in code points
  assert.equal(cleanName('x'.repeat(17)), null);
  assert.equal(cleanName(''), null);
  assert.equal(cleanName('   '), null);
  assert.equal(cleanName('\u200b\u0000'), null);
  assert.equal(cleanName('\ud800abc'), 'abc'); // lone surrogate dropped
  assert.equal(cleanName('x'.repeat(10000)), null);
  for (const bad of [null, undefined, 5, {}, [], true]) assert.equal(cleanName(bad), null);
});

test('cleanLook: known car only, repairs fields, drops unknown keys', () => {
  assert.deepEqual(cleanLook(look, 'kaido86'), look);
  assert.equal(cleanLook(look, 'tank'), null);
  assert.equal(cleanLook(null, 'kaido86'), null);
  assert.equal(cleanLook([], 'kaido86'), null);
  assert.equal(cleanLook('x', 'kaido86'), null);
  const c = cleanLook({ paint: 99, wheel: 'mesh', evil: '<script>', __proto__: { x: 1 } }, 'brawlerV8');
  assert.equal(c.wheel, 'mesh');
  assert.equal(c.paint, defaultBuild('brawlerV8').paint);
  assert.ok(!('evil' in c));
  assert.deepEqual(Object.keys(c).sort(), Object.keys(look).sort());
});

test('cleanFrame: length, finite, bounds, rounding', () => {
  const f = frame();
  f[0] = 1.23456789; f[1] = -0.0001;
  const c = cleanFrame(f);
  assert.equal(c.length, FRAME_SIZE);
  assert.equal(c[0], 1.235);
  assert.ok(Object.is(c[1], 0));
  assert.notEqual(c, f);
  assert.equal(cleanFrame(f.slice(1)), null);
  assert.equal(cleanFrame([...f, 0]), null);
  assert.equal(cleanFrame('x'), null);
  for (const bad of [NaN, Infinity, -Infinity, '1', null, undefined, {}]) {
    const g = frame(); g[5] = bad; assert.equal(cleanFrame(g), null, String(bad));
  }
  const far = frame(); far[0] = 20001; assert.equal(cleanFrame(far), null);
  const edge = frame(); edge[2] = -20000; assert.ok(cleanFrame(edge));
  const gear = frame(); gear[28] = 2.5; assert.equal(cleanFrame(gear), null);
  const flags = frame(); flags[FRAME_SIZE - 1] = 32; assert.equal(cleanFrame(flags), null);
});

test('parseClient: valid messages of every type, unknown fields dropped', () => {
  assert.deepEqual(parseClient(J({ t: 'create', name: ' Kai ', car: 'kaido86', look, track: 'kurogane-pass', x: 1 })),
    { t: 'create', name: 'Kai', car: 'kaido86', look, track: 'kurogane-pass', time: 'dusk', weather: 'clear', traffic: 1 });
  assert.deepEqual(parseClient(J({ t: 'join', code: 'abcde', name: 'Bo', car: 'kaido86', look })),
    { t: 'join', code: 'ABCDE', name: 'Bo', car: 'kaido86', look });
  const s = parseClient(J({ t: 'state', f: frame(), d: 1, s: 1234.56789, extra: [1] }));
  assert.deepEqual(Object.keys(s), ['t', 'f', 'd', 's', 'p']);
  assert.equal(s.p, 0, 'left out by older pages');
  assert.deepEqual(parseClient(J({ t: 'race', on: 1 })), { t: 'race', on: 1 });
  assert.deepEqual(parseClient(J({ t: 'finish', time: 61.23456, score: 900 })), { t: 'finish', time: 61.235, score: 900 });
  assert.equal(s.s, 1234.568);
  assert.deepEqual(parseClient(J({ t: 'zone', zone: 'Hairpin', grade: 'S', points: 900 })),
    { t: 'zone', zone: 'Hairpin', grade: 'S', points: 900 });
  assert.deepEqual(parseClient(J({ t: 'car', car: 'brawlerV8', look: defaultBuild('brawlerV8') })),
    { t: 'car', car: 'brawlerV8', look: defaultBuild('brawlerV8') });
  for (const on of [0, 1, 2]) assert.deepEqual(parseClient(J({ t: 'drive', on })), { t: 'drive', on });
  assert.equal(parseClient(J({ t: 'drive', on: 3 })), null);
  assert.deepEqual(parseClient(J({ t: 'setup', track: 'hagane-harbor', time: 'noon', weather: 'rain', traffic: 0, x: 1 })), { t: 'setup', track: 'hagane-harbor', time: 'noon', weather: 'rain', traffic: 0 });
  assert.deepEqual([parseClient(J({ t: 'drive' })), parseClient(J({ t: 'setup', track: 'nowhere' }))], [null, null]);
  assert.deepEqual(parseClient(J({ t: 'ping', c: 12345.5 })), { t: 'ping', c: 12345.5 });
});

test('parseClient: rejects malformed, wrong types, unknown types, oversized', () => {
  const bad = [
    '', 'nope', '[]', 'null', '42', J({}), J({ t: 5 }), J({ t: 'hello' }), J({ t: 'toString' }), J({ t: '__proto__' }),
    J({ t: 'welcome', id: 1 }), // server-only type
    J({ t: 'create', name: '', car: 'kaido86', look, track: 'kurogane-pass' }),
    J({ t: 'create', name: 'Kai', car: 'tank', look, track: 'kurogane-pass' }),
    J({ t: 'create', name: 'Kai', car: 'kaido86', look: 'red', track: 'kurogane-pass' }),
    J({ t: 'create', name: 'Kai', car: 'kaido86', look, track: 'moon' }),
    J({ t: 'create', name: 'Kai', car: 'kaido86', track: 'kurogane-pass' }),
    J({ t: 'join', code: 'ABC', name: 'Kai', car: 'kaido86', look }),
    J({ t: 'join', code: 12345, name: 'Kai', car: 'kaido86', look }),
    J({ t: 'state', f: frame(), d: 2, s: 0 }),
    J({ t: 'state', f: frame(), d: true, s: 0 }),
    J({ t: 'state', f: frame(), d: 0, s: '5' }),
    J({ t: 'state', f: frame().slice(2), d: 0, s: 0 }),
    J({ t: 'state', d: 0, s: 0 }),
    '{"t":"state","f":[' + new Array(FRAME_SIZE).fill('1e999').join(',') + '],"d":0,"s":0}',
    J({ t: 'zone', zone: 'Hairpin', grade: 'D', points: 5 }),
    J({ t: 'zone', zone: 'Hairpin', grade: 's', points: 5 }),
    J({ t: 'zone', zone: 'Hairpin', grade: 'A', points: -1 }),
    J({ t: 'zone', zone: '', grade: 'A', points: 1 }),
    J({ t: 'zone', zone: 'x'.repeat(41), grade: 'A', points: 1 }),
    J({ t: 'car', car: 'kaido86' }),
    J({ t: 'ping' }),
    J({ t: 'ping', c: 'now' }),
    J({ t: 'ping', c: 1, pad: 'x'.repeat(MAX_MESSAGE_BYTES) }),
    J({ t: 'ping', c: 1, pad: 'ü'.repeat(1100) }), // under 2048 chars, over 2048 bytes
  ];
  for (const text of bad) assert.equal(parseClient(text), null, text.slice(0, 80));
  for (const v of [null, undefined, 5, {}]) assert.equal(parseClient(v), null);
});

test('parseServer: valid messages of every type', () => {
  const p = { id: 1, name: 'Kai', car: 'kaido86', look, score: 10 };
  const ok = [
    { t: 'welcome', id: 1, code: 'ABCDE', track: 'kurogane-pass', time: 'night', weather: 'storm', host: 1, players: [p] },
    { t: 'joined', player: { ...p, id: 2 } },
    { t: 'left', id: 2 },
    { t: 'host', id: 3 },
    { t: 'state', id: 2, f: cleanFrame(frame()), d: 0, s: 5, p: 12.5, ts: 1734500000000 },
    { t: 'grid', go: 1734500000000, slots: [3, 1, 2] },
    { t: 'result', id: 2, time: 61.5, score: 10 },
    { t: 'over', results: [{ id: 2, name: 'Bo', score: 10, time: 61.5 }, { id: 1, name: 'Kai', score: 0, time: null }] },
    { t: 'zone', id: 2, zone: 'Hairpin', grade: 'B', points: 120 },
    { t: 'car', id: 2, car: 'brawlerV8', look: defaultBuild('brawlerV8') },
    { t: 'joined', player: { ...p, id: 2, drives: 1 } },
    { t: 'drive', id: 2, on: 1 }, { t: 'drive', id: 2, on: 0 },
    { t: 'setup', track: 'kurogane-pass', time: 'night', weather: 'storm', seed: 7, born: 1734500000000, traffic: 1, turn: 3, at: 1734500005000 },
    { t: 'pong', c: 5, ts: 1734500000000 },
    ...['full', 'no-room', 'bad-name', 'bad-message'].map((code) => ({ t: 'error', code })),
  ];
  for (const m of ok) assert.deepEqual(parseServer(J({ ...m, junk: 1 })), m, m.t);
  const eight = Array.from({ length: 8 }, (_, i) => ({ ...p, id: i + 1, name: 'x'.repeat(16) }));
  assert.equal(parseServer(J({ t: 'welcome', id: 1, code: 'ABCDE', track: 'kurogane-pass', host: 1, players: eight })).players.length, 8);
});

test('parseServer: rejects malformed and wrong types', () => {
  const p = { id: 1, name: 'Kai', car: 'kaido86', look, score: 10 };
  const bad = [
    'x', J({ t: 'create', name: 'Kai' }),
    J({ t: 'welcome', id: 1, code: 'ABCDE', track: 'kurogane-pass', host: 1, players: Array(9).fill(p) }),
    J({ t: 'welcome', id: 1, code: 'ABCDE', track: 'kurogane-pass', host: 1, players: [{ ...p, name: '' }] }),
    J({ t: 'welcome', id: 1, code: 'ABCDE', track: 'nowhere', host: 1, players: [p] }),
    J({ t: 'welcome', id: 0, code: 'ABCDE', track: 'kurogane-pass', host: 1, players: [p] }),
    J({ t: 'joined', player: null }),
    J({ t: 'left', id: 1.5 }),
    J({ t: 'left', id: '1' }),
    J({ t: 'host' }),
    J({ t: 'state', id: 2, f: frame(), d: 0, s: 5 }),
    J({ t: 'zone', id: 2, zone: 'Hairpin', grade: 'X', points: 1 }),
    J({ t: 'pong', c: 5 }),
    J({ t: 'error', code: 'oops' }),
  ];
  for (const text of bad) assert.equal(parseServer(text), null, text.slice(0, 80));
});

test('a room on an archived track: create is refused, a welcome is ignored', () => {
  const p = { id: 1, name: 'Kai', car: 'kaido86', look, score: 0 };
  for (const { id } of ARCHIVED_TRACKS) {
    assert.equal(parseClient(J({ t: 'create', name: 'Kai', car: 'kaido86', look, track: id })), null, id);
    assert.equal(parseServer(J({ t: 'welcome', id: 1, code: 'ABCDE', track: id, host: 1, players: [p] })), null, id);
  }
});

test('create and welcome carry time and weather, cleaned against the track', () => {
  const look = defaultBuild('kaido86');
  const base = { t: 'create', name: 'Kai', car: 'kaido86', look, track: 'kurogane-pass' };
  assert.deepEqual(parseClient(JSON.stringify({ ...base, time: 'night', weather: 'rain' })), { ...base, time: 'night', weather: 'rain', traffic: 1 });
  assert.deepEqual(parseClient(JSON.stringify({ ...base, time: 'midnight', weather: 7 })), { ...base, time: 'dusk', weather: 'clear', traffic: 1 }, 'bad fields fall back to the track look, clear');
  assert.deepEqual(parseClient(JSON.stringify(base)), { ...base, time: 'dusk', weather: 'clear', traffic: 1 }, 'an old page sends neither');
  const p = { id: 1, name: 'Kai', car: 'kaido86', look, score: 0 };
  const w = { t: 'welcome', id: 1, code: 'ABCDE', track: 'kurogane-pass', host: 1, players: [p] };
  assert.deepEqual(parseServer(JSON.stringify(w)), { ...w, time: 'dusk', weather: 'clear' }, 'an old server sends neither');
  assert.equal(parseServer(JSON.stringify({ ...w, weather: 'storm' })).weather, 'storm');
  const born = { seed: 77, born: 1734500000000 }, full = { ...w, time: 'dusk', weather: 'clear' };
  assert.deepEqual(parseServer(JSON.stringify({ ...w, ...born })), { ...full, ...born, traffic: 0 }, 'a server that says nothing of traffic passes none on');
  assert.equal(parseServer(JSON.stringify({ ...w, ...born, traffic: 1 })).traffic, 1);
  for (const mode of TRAFFICS) {
    const sent = packTraffic(mode);
    assert.deepEqual(parseClient(JSON.stringify({ ...base, ...sent })), { ...base, time: 'dusk', weather: 'clear', ...sent });
    assert.equal(readTraffic(parseServer(JSON.stringify({ ...w, ...born, ...sent }))), mode);
    assert.equal(sent.traffic, mode === 'none' ? 0 : 1, 'what an old page understands');
  }
  assert.deepEqual([packTraffic('medium'), packTraffic('none')], [{ traffic: 1 }, { traffic: 0 }], 'as before there were four');
  for (const level of ['medium', 'none', 7, null, {}]) assert.equal(readTraffic(parseServer(JSON.stringify({ ...w, ...born, traffic: 1, level }))), 'medium');
  assert.equal(readTraffic(parseServer(JSON.stringify({ ...w, ...born, traffic: 0, level: 'high' }))), 'none');
  for (const bad of [{ seed: 7 }, { ...born, seed: -1 }, { ...born, seed: 1.5 }, { ...born, seed: 2 ** 40 }, { ...born, born: '5' }, { ...born, born: 1e300 }]) assert.deepEqual(parseServer(JSON.stringify({ ...w, ...bad })), full, JSON.stringify(bad));
});

test('the traffic in a state message: only rows that make sense, and never a reason to lose the car', () => {
  const lane = [12345, 2, 0, 300, 123456, -525, 2700, 3], off = [12345, 2, 1, 300, 123456, -99000, 5000, 1500, -300, 20, 900];
  const c = parseClient(J({ t: 'state', f: frame(), d: 0, s: 0, p: 0, v: [lane, off] })); assert.deepEqual(c.v, [lane, off]);
  assert.deepEqual(parseServer(J({ t: 'state', id: 2, f: frame(), d: 0, s: 0, p: 0, ts: 5, v: [lane] })).v, [lane]);
  const bad = [null, 7, 'x', [], [1, 2], { length: 8 }, [...lane, 1], [0, ...lane.slice(1)], [1.5, ...lane.slice(1)], [12345, 2, 0, 300, 1e12, 0, 0, 0], [12345, 2, 0, -1, 5, 0, 0, 0], [12345, 2, 0, 300, 5, 0, null, 0], [12345, '2', 0, 300, 5, 0, 0, 0]];
  assert.deepEqual(parseClient(J({ t: 'state', f: frame(), d: 0, s: 0, p: 0, v: [...bad.slice(0, 7), lane] })).v, [lane]); assert.deepEqual(parseClient(J({ t: 'state', f: frame(), d: 0, s: 0, p: 0, v: bad.slice(7) })).v, []);
  assert.ok(parseClient(J({ t: 'state', f: frame(), d: 0, s: 0, p: 0, v: Array(40).fill([1, 1, 0, 0, 0, 0, 0, 0]) })).v.length <= 16);
  for (const v of [5, 'x', null, { 0: lane }]) { const s = parseClient(J({ t: 'state', f: frame(), d: 0, s: 0, p: 0, v })); assert.ok(s && !('v' in s)); }
});

test('road events in a state message: only rows that make sense, and never a reason to lose the car', () => {
  const thing = [33, 4, 2, 7, 12345, -99, 5000, 1500, 10, 999, -10], fly = [...thing, 100, 200, -300, 1500, 4000, -200], body = [33, 201, 2, 7, 1, 123456, 5000, 6000, 1500, 100, -100, 900], state = (w) => parseClient(J({ t: 'state', f: frame(), d: 0, s: 0, p: 0, w }));
  assert.deepEqual(state([[33, 1], thing, fly, body]).w, [[33, 1], thing, fly, body]); assert.deepEqual(parseServer(J({ t: 'state', id: 2, f: frame(), d: 0, s: 0, p: 0, ts: 5, w: [thing] })).w, [thing]);
  assert.deepEqual(state([null, 5, [], [33, 2], [0, 1], [33.5, 1], [33, '1'], [...thing, 1], [33, 200, ...thing.slice(2)], [33, 4, ...body.slice(2)], thing]).w, [thing]);
  assert.ok(state(Array(60).fill([33, 1])).w.length <= 12); for (const w of [5, 'x', null, {}]) { const s = state(w); assert.ok(s && !('w' in s)); }
});
