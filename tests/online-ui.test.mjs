// Online UI helpers: nickname and room code cleaning in the menu, player rows, room label, clock,
// what a room shows and tells, grade counts and the session lap title in the HUD.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanNickname, cleanRoomCode, isRoomCode, defaultNickname } from '../js/ui/menu.js';
import { setupHeld, setupFor, driveSay, placesText, roomNews } from '../js/ui/menu/online.js';
import { playerRow, roomLabel, formatClock, gradeCounts, lapTitle } from '../js/ui/hud.js';

test('nicknames are trimmed, freed of control characters and cut to 16 characters', () => {
  assert.equal(cleanNickname('  Ana  '), 'Ana');
  assert.equal(cleanNickname('A\u0000n\u001fa\u007f'), 'Ana');
  assert.equal(cleanNickname('Big    Drift\tKid'), 'Big Drift Kid');
  assert.equal(cleanNickname('Maximilian Sixteen Chars'), 'Maximilian Sixte');
  assert.equal(cleanNickname('fifteen chars x  tail').length <= 16, true);
  assert.equal(cleanNickname('abcdefghijklmno pq'), 'abcdefghijklmno'); // no trailing space after the cut
  assert.equal(cleanNickname('   '), '');
  assert.equal(cleanNickname(null), '');
  assert.equal(cleanNickname('QEG WASD'), 'QEG WASD');
});

test('room codes keep five upper-case letters only', () => {
  assert.equal(cleanRoomCode('kqxwz'), 'KQXWZ');
  assert.equal(cleanRoomCode('k-q x1w?z'), 'KQXWZ');
  assert.equal(cleanRoomCode('ABCDEFG'), 'ABCDE');
  assert.equal(cleanRoomCode('äb'), 'B');
  assert.equal(cleanRoomCode(undefined), '');
  assert.equal(isRoomCode('KQXWZ'), true);
  assert.equal(isRoomCode('KQXW'), false);
  assert.equal(isRoomCode('kqxwz'), false);
  assert.equal(isRoomCode('KQXW1'), false);
  assert.equal(isRoomCode(null), false);
});

test('the default nickname is "Driver" with a two-digit number', () => {
  assert.equal(defaultNickname(() => 0), 'Driver 10');
  assert.equal(defaultNickname(() => 0.9999999), 'Driver 99');
  assert.match(defaultNickname(), /^Driver [1-9]\d$/);
  assert.equal(defaultNickname().length <= 16, true);
});

test('a player row shows rank, name, score with separators and the last grade', () => {
  assert.deepEqual(playerRow({ id: 1, name: 'Ana', score: 48210.4, grade: 'S', me: true, tandem: false }, 0),
    { rank: '1', name: 'Ana', score: '48,210', grade: 'S', tone: 's', me: true, tandem: false });
  const none = playerRow({ name: '', score: -5, grade: null, tandem: true }, 5);
  assert.equal(none.rank, '6');
  assert.equal(none.name, '?');
  assert.equal(none.score, '0');
  assert.equal(none.grade, '');
  assert.equal(none.tone, 'none');
  assert.equal(none.tandem, true);
  assert.equal(none.me, false);
  assert.equal(playerRow({ name: 'x', score: NaN, grade: 'b' }, 1).grade, 'B');
  assert.equal(playerRow({ name: 'y'.repeat(30), score: 1 }, 0).name.length, 16);
});

test('the room label reads ROOM CODE · n/max, empty without a room', () => {
  assert.equal(roomLabel({ code: 'ABCDE', players: 3, max: 8 }), 'ROOM ABCDE · 3/8');
  assert.equal(roomLabel({ code: 'ABCDE', players: 1 }), 'ROOM ABCDE · 1');
  assert.equal(roomLabel(null), '');
  assert.equal(roomLabel({ players: 2, max: 8 }), '');
});

test('the session clock reads m:ss, then h:mm:ss', () => {
  assert.equal(formatClock(0), '0:00');
  assert.equal(formatClock(65.9), '1:05');
  assert.equal(formatClock(3599), '59:59');
  assert.equal(formatClock(3600 + 62), '1:01:02');
  assert.equal(formatClock(-3), '0:00');
  assert.equal(formatClock(NaN), '0:00');
});

test('grade counts come out as S A B C, null without grades', () => {
  assert.deepEqual(gradeCounts({ S: 4, A: 6, B: 2 }), ['4', '6', '2', '0']);
  assert.deepEqual(gradeCounts({ s: 1, c: 3.7 }), ['1', '0', '0', '3']);
  assert.equal(gradeCounts(undefined), null);
  assert.equal(gradeCounts('S'), null);
});

test('lap titles: final lap in a race, only "Lap N" in an online session', () => {
  assert.equal(lapTitle(2, 3), 'Lap 2/3');
  assert.equal(lapTitle(3, 3), 'Final lap');
  assert.equal(lapTitle(0, 3), 'Lap');
  assert.equal(lapTitle(3, 3, true), 'Lap 3');
  assert.equal(lapTitle(12, Infinity, true), 'Lap 12');
  assert.equal(lapTitle(4, 3, true), 'Lap 4');
});

const room = (me, ...drives) => ({ code: 'ABCDE', track: 'hagane-harbor', time: 'night', weather: 'rain', max: 8,
  players: ['Kai', 'Mika', 'Jun'].map((name, i) => ({ id: i + 1, name, me: i === me, host: i === 0, drives: drives.includes(i) })) });

test('only the host changes the setup of a room, also while others drive, but not in a race', () => {
  assert.equal(setupHeld(null), '', 'alone everything can change');
  assert.equal(setupHeld(room(0)), '');
  assert.equal(setupHeld(room(1)), 'Kai chooses this for the room.');
  assert.equal(setupHeld(room(0, 2)), '');
  assert.equal(setupHeld({ ...room(0, 2), race: true }), 'A race is on. You can change this after it.');
  assert.equal(setupHeld({ ...room(0, 2), changing: true }), 'Everyone is changing right now.');
});

test('the room says for whom a change counts and what Drive does', () => {
  const track = () => 'Hagane Harbor', busy = room(0, 2);
  assert.deepEqual([setupFor(null), setupFor(room(0)), setupFor(busy)], ['', 'For everyone in the room.', 'Everyone changes when you press Drive.']);
  assert.equal(driveSay(room(0), track), 'Start any time. Friends can come later.');
  assert.equal(driveSay(busy, track), 'You start next to the others.');
  assert.equal(driveSay({ ...busy, draft: true }, track), 'Jun will change with you to Hagane Harbor, night, heavy rain.');
  const three = { ...busy, draft: true, players: [busy.players[0], ...['Jun', 'Mika', 'Lu'].map((name) => ({ name, me: false, drives: true }))] };
  assert.equal(driveSay({ ...three, players: three.players.slice(0, 3) }, track), 'Jun and Mika will change with you to Hagane Harbor, night, heavy rain.');
  assert.equal(driveSay(three, track), 'Jun and 2 others will change with you to Hagane Harbor, night, heavy rain.');
});

test('places left, and what is told about a room', () => {
  const track = () => 'Hagane Harbor';
  assert.equal(placesText(room(0)), 'Room code, 5 places free');
  assert.equal(placesText({ players: new Array(7), max: 8 }), 'Room code, 1 place free');
  assert.equal(placesText({ players: new Array(8), max: 8 }), 'Room is full');
  assert.equal(roomNews({ type: 'joined', name: 'Jun' }, room(0), track), 'Jun is here');
  assert.equal(roomNews({ type: 'setup' }, room(1), track), 'Kai chose Hagane Harbor, night, heavy rain');
  assert.equal(roomNews({ type: 'setup' }, room(0), track), '', 'the host knows');
  assert.equal(roomNews({ type: 'host' }, room(0), track), 'You are the host now');
  assert.equal(roomNews({ type: 'car', name: 'Jun' }, room(0), track), '', 'the picture says it');
});
