// Bench for HUD, start panel, input and sound with fake state, no physics needed.
// ?scene=menu|tracks|cars|garage|settings|controls|online|paused|result|loading|idle|drift|full|boost|missed|wrongway|players (default menu),
// online: &code=ABCDE opens it as from a ?room link, &latency=ms (default 700) delays create/join, &fail=server makes both fail;
// join codes FULLX → "Room is full", ZZZZZ → "No room with this code". &online=1 (paused) shows "Leave room".
// players: 6 players in a session, &board=1 opens the scoreboard (Tab toggles it on this page).
// &bench=0 hides the bench, &zones=1 adds drift zones (map, result; scene=zones has them always), &zone=enter|S|A|B|C|none|wall|race fires a zone message, &from=title opens the garage from the title, &record=old shows a result without a new record. The car screen has no turntable here (no 3D), only its panel.
import { createInput } from '../js/input.js';
import { createAudio } from '../js/audio/audio.js';
import { createHud } from '../js/ui/hud.js';
import { createMenu } from '../js/ui/menu.js';
import { createSave } from '../js/save.js';
import { h } from '../js/ui/dom.js';
import { defaultBuild, cleanBuild, recordClass } from '../js/car/build.js';

const query = new URLSearchParams(location.search);
const ui = document.getElementById('ui');
const SPECS = {
  kaido86: { id: 'kaido86', name: 'Kaido 86', mass: 980, powerKw: 125, redline: 7600, driftEase: 0.9 },
  brawlerV8: { id: 'brawlerV8', name: 'Brawler V8', mass: 1680, powerKw: 338, redline: 6500, driftEase: 0.6 },
  raijinGt: { id: 'raijinGt', name: 'Raijin GT', mass: 1380, powerKw: 180, redline: 7400, driftEase: 0.85 },
  valkor: { id: 'valkor', name: 'Valkor', mass: 1620, powerKw: 320, redline: 7200, driftEase: 0.75 }
};

// --- fake track: a wobbly loop, 1 m per point ---------------------------------------------
function fakeTrack() {
  const at = (a) => {
    const r = 150 + 55 * Math.sin(2 * a + 0.6) + 34 * Math.sin(3 * a) + 14 * Math.cos(5 * a);
    return { x: r * Math.cos(a) * 1.3, z: r * Math.sin(a) };
  };
  const points = [];
  const n = 1500;
  for (let i = 0; i < n; i++) {
    const p = at(i / n * 2 * Math.PI), q = at((i + 1) / n * 2 * Math.PI);
    const len = Math.hypot(q.x - p.x, q.z - p.z);
    const tx = (q.x - p.x) / len, tz = (q.z - p.z) / len;
    points.push({ ...p, y: 0, tx, tz, nx: tz, nz: -tx, width: 13, dist: i, surface: i > 560 && i < 760 ? 'wet' : 'asphalt', curvature: 0 });
  }
  const checkpoints = Array.from({ length: 10 }, (_, i) => points[(i + 1) * 150 % n]);
  return { points, closed: true, length: n, checkpoints, pad: { minX: -60, maxX: 40, minZ: -45, maxZ: 45 } };
}
const track = fakeTrack();
// Hand-made drift zones on the fake loop (js/game/zones.js finds the real ones).
const ZONES = [
  { id: 'z1', name: 'Hairpin', start: 600, end: 720, length: 120 },
  { id: 'z2', name: 'Lake bend', start: 900, end: 990, length: 90 },
  { id: 'z3', name: 'Back esses', start: 1180, end: 1290, length: 110 },
  { id: 'z4', name: 'Chapel left', start: 120, end: 200, length: 80 },
];
const zoneExit = (grade, points, o = {}) => ({ type: 'zone-exit', zone: ZONES[0], grade, points, coverage: 0.8, wall: false, ...o });

// --- fake state ------------------------------------------------------------------------------
const wheel = () => ({ grounded: true, load: 2400, surface: 'asphalt', slip: 0, locked: false });
const car = {
  spec: SPECS.kaido86, pos: { x: 0, y: 0, z: 0 }, yaw: 0, speed: 0, slipAngle: 0, rpm: 0.12, gear: 1,
  throttle: 0, brake: 0, handbrake: 0, boosting: 0, groundedCount: 4, wheels: [wheel(), wheel(), wheel(), wheel()]
};
const drift = { active: false, angleDeg: 0, side: 0, time: 0, score: 0, multiplier: 1, pending: 0, boost: 0 };
const race = { running: true, lap: 1, lapTime: 0, lastLap: null, bestLap: null, nextCheckpoint: 0, missed: false, wrongWay: false, progress: 0 };
const SCENES = {
  menu: {}, tracks: {}, cars: {}, garage: {}, settings: {}, controls: {}, online: {}, result: {}, loading: {},
  players: {
    car: { speed: 27.2, rpm: 0.82, gear: 3 },
    drift: { active: true, angleDeg: 38.4, score: 4250, multiplier: 3, pending: 22, boost: 41 },
    race: { lap: 7, lapTime: 31.2, lastLap: 72.48, bestLap: 71.9, nextCheckpoint: 5, progress: 640 }
  },
  paused: { car: { speed: 22, rpm: 0.5, gear: 2 }, race: { lap: 2, lapTime: 31.07, lastLap: 72.48, bestLap: 72.48, nextCheckpoint: 4 } },
  idle: {},
  drift: {
    car: { speed: 27.2, rpm: 0.82, gear: 3 },
    drift: { active: true, angleDeg: 38.4, score: 4250, multiplier: 3, pending: 22, boost: 41 },
    race: { lap: 2, lapTime: 43.21, lastLap: 72.48, bestLap: 71.9, nextCheckpoint: 5 }
  },
  full: {
    car: { speed: 73.3, rpm: 0.96, gear: 4 },
    drift: { active: true, angleDeg: 104, score: 128450, multiplier: 4.5, pending: 64, boost: 88 },
    race: { lap: 12, lapTime: 743.21, lastLap: 672.48, bestLap: 671.9, nextCheckpoint: 5 }
  },
  boost: { car: { speed: 54, rpm: 0.93, gear: 5, boosting: 1 }, drift: { boost: 63 }, race: { lap: 3, lapTime: 8.4, lastLap: 71.02, bestLap: 71.02, nextCheckpoint: 1 } },
  zones: {
    car: { speed: 27.2, rpm: 0.82, gear: 3 },
    drift: { active: true, angleDeg: 38.4, score: 4250, multiplier: 3, pending: 22, boost: 41 },
    race: { lap: 2, lapTime: 43.21, lastLap: 72.48, bestLap: 71.9, nextCheckpoint: 5 }
  },
  missed: { car: { speed: 31, rpm: 0.6, gear: 3 }, drift: { boost: 7 }, race: { lapTime: 52.3, nextCheckpoint: 3, missed: true } },
  wrongway: { car: { speed: 12, rpm: 0.4, gear: 2 }, drift: { boost: 18 }, race: { lapTime: 20.1, nextCheckpoint: 3, wrongWay: true } }
};
const sceneName = SCENES[query.get('scene')] ? query.get('scene') : 'menu';
const scene = SCENES[sceneName];
Object.assign(car, scene.car);
Object.assign(drift, scene.drift);
Object.assign(race, scene.race);

const input = createInput(window);
const audio = createAudio();
const withZones = sceneName === 'zones' || query.get('zones') === '1';
const hud = createHud(ui, track, withZones ? { zones: ZONES } : undefined);
let options = { mode: 'arcade', manual: query.get('manual') === '1' };
let live = false;       // driving the fake car with the keyboard
let along = 620;        // m along the fake track
let surface = 'asphalt';

// Fake menu data: the loop of the fake track and a wiggly open road for a pass.
const outline = track.points.filter((_, i) => i % 16 === 0).map((p) => [p.x, p.z]);
const passLine = Array.from({ length: 96 }, (_, i) => [i * 30 + 120 * Math.sin(i / 6), 400 * Math.sin(i / 11) + 90 * Math.cos(i / 3)]);
const ALL = [
  { id: 'redline-circuit', name: 'Redline Circuit', kind: 'circuit', laps: 3, mood: 'afternoon', blurb: 'Fast circuit with wide learner corners and gravel traps.', lengthKm: 2.2, outline },
  { id: 'kurogane-pass', name: 'Kurogane Pass', kind: 'pass', laps: 1, mood: 'dusk', blurb: 'Downhill mountain road with tight hairpins.', lengthKm: 3.0, outline: passLine },
  { id: 'proving-ground', name: 'Proving Ground', kind: 'circuit', laps: 3, mood: 'day', blurb: 'Open test track with a wet bend and a practice pad.', lengthKm: 1.6, outline },
];
// The game offers the pass only; ?tracks=all shows the archived circuits too, to check the cards of several tracks.
const TRACKS = query.get('tracks') === 'all' ? ALL : ALL.filter((t) => t.id === 'kurogane-pass');
let fov = 90;

// Mock garage: builds live in memory only, stats are rough stand-ins for buildSpec().
const builds = {};
const mockStats = (carId, b) => {
  const s = SPECS[carId];
  const kw = (x) => Math.round(s.powerKw * (1 + (x.turbo ? 0.14 : 0) + (x.intake === 'cold-air' ? 0.04 : 0)));
  const grip = (x) => 0.55 + (x.tires === 'grip' ? 0.2 : x.tires === 'drift' ? -0.12 : 0) + (x.suspension === 'coilover' ? 0.08 : 0);
  const ease = (x) => s.driftEase * (x.tires === 'drift' ? 1.12 : x.tires === 'grip' ? 0.85 : 1) * (x.suspension === 'coilover' ? 1.04 : 1);
  const kg = (x) => s.mass + (x.turbo ? 14 : 0) - (x.suspension === 'coilover' ? 6 : 0);
  const stock = defaultBuild(carId);
  const sign = (d, unit) => (d === 0 ? '' : `${d > 0 ? '+' : '−'}${Math.abs(d)}${unit}`);
  return [
    { label: 'Power', value: `${kw(b)} kW`, delta: sign(kw(b) - kw(stock), ' kW'), bar: kw(b) / 400, stockBar: kw(stock) / 400 },
    { label: 'Grip', value: `${Math.round(grip(b) * 10)}/10`, delta: sign(Math.round((grip(b) - grip(stock)) * 10), ''), bar: grip(b), stockBar: grip(stock) },
    { label: 'Drift ease', value: `${Math.round(Math.min(1, ease(b)) * 10)}/10`, delta: sign(Math.round((Math.min(1, ease(b)) - Math.min(1, ease(stock))) * 10), ''), bar: ease(b), stockBar: ease(stock) },
    { label: 'Weight', value: `${kg(b).toLocaleString('en-US')} kg`, delta: sign(kg(b) - kg(stock), ' kg'), bar: kg(b) / 1900, stockBar: kg(stock) / 1900 },
  ];
};
const garage = {
  get: (carId) => ({ ...(builds[carId] ?? defaultBuild(carId)) }),
  set: (carId, build, changed) => { builds[carId] = cleanBuild(carId, build); console.info('garage.set', carId, changed, JSON.stringify(builds[carId])); },
  stats: mockStats,
  recordClass: (b) => (recordClass(b) === 'tuned' ? 'Tuned' : 'Stock'),
  /** The real game zooms the turntable camera; here the calls are only logged (window.UI.focusLog). */
  focus: (part) => { focusLog.push(part); console.info('garage.focus', part); },
};
const focusLog = [];
let volume = 0.8, lookSpeed = 1, graphics = 'medium';
const hudSize = { map: 1, gauge: 1 };
const begin = (config) => {
  console.info('onStart', JSON.stringify(config));
  audio.unlock();
  audio.resume();
  if (config) {
    options = config;
    car.spec = SPECS[config.carId];
    car.speed = 0;
    Object.assign(drift, { active: false, boost: 40, pending: 0 });
    audio.startEngine(car.spec);
  }
  hud.setVisible(true);
  live = true;
};
// Mock online hooks: fake rooms with latency and errors, nothing leaves the page.
const latency = Number(query.get('latency') ?? 700);
const wait = () => new Promise((r) => setTimeout(r, latency));
let onlineName = query.get('name') ?? '';
let inRoom = query.get('online') === '1';
const online = {
  name: () => onlineName,
  setName: (n) => { onlineName = n; console.info('online.setName', JSON.stringify(n)); },
  async create({ name, trackId }) {
    console.info('online.create', JSON.stringify({ name, trackId }));
    await wait();
    if (query.get('fail') === 'server') throw new Error('Server not reachable');
    inRoom = true;
    return { code: 'KQXWZ', link: `${location.origin}/?room=KQXWZ` };
  },
  async join({ name, code }) {
    console.info('online.join', JSON.stringify({ name, code }));
    await wait();
    if (query.get('fail') === 'server') throw new Error('Server not reachable');
    if (code === 'FULLX') throw new Error('Room is full');
    if (code === 'ZZZZZ') throw new Error('No room with this code');
    inRoom = true;
    return { code, trackId: 'kurogane-pass' };
  },
  drive: () => { console.info('online.drive'); startSession(); begin(null); },
  active: () => inRoom,
  leave: () => { console.info('online.leave'); inRoom = false; live = false; hud.setRoom(null); hud.setSession(false); hud.setVisible(false); panel.showTitle(); },
};
const PLAYERS = [
  { id: 1, name: 'Ana', score: 48210, grade: 'S', me: false, tandem: false, grades: { S: 4, A: 6, B: 2, C: 0 } },
  { id: 2, name: 'Kenji', score: 41980, grade: 'A', me: false, tandem: true, grades: { S: 2, A: 7, B: 3, C: 1 } },
  { id: 3, name: onlineName || 'Driver 42', score: 39400, grade: 'A', me: true, tandem: true, grades: { S: 1, A: 8, B: 2, C: 1 } },
  { id: 4, name: 'Maximilian Sixteen', score: 22120, grade: 'B', me: false, tandem: false, grades: { S: 0, A: 3, B: 6, C: 2 } },
  { id: 5, name: 'Lu', score: 9050, grade: 'C', me: false, tandem: false, grades: { S: 0, A: 0, B: 3, C: 5 } },
  { id: 6, name: 'Sam', score: 0, grade: null, me: false, tandem: false },
];
let board = query.get('board') === '1';
function startSession() {
  hud.setSession(true);
  hud.setRoom({ code: 'KQXWZ', players: PLAYERS.length, max: 8 });
  hud.setPlayers(PLAYERS);
  hud.showScoreboard(board);
}
// Tab toggles the scoreboard while driving here (main.js does this in the game).
addEventListener('keydown', (e) => { if (e.code === 'Tab' && !panel.visible) { e.preventDefault(); board = !board; hud.showScoreboard(board); } });
// Scores tick up 4 times a second in a session, like the coordinator's calls.
setInterval(() => {
  if (!inRoom) return;
  for (const p of PLAYERS) if (p.grade) p.score += Math.round(Math.random() * 120);
  PLAYERS.sort((a, b) => b.score - a.score);
  hud.setPlayers(PLAYERS);
}, 250);

const panel = createMenu(ui, {
  tracks: TRACKS, cars: SPECS, save: createSave({ getItem: () => null, setItem() {} }), // never touches the game's save
  view: {
    min: 80, max: 120, fov: () => fov, onFov: (deg) => { fov = deg; },
    graphics: () => graphics, onGraphics: (t) => { graphics = t; console.info('onGraphics', t); },
    lookSpeed: () => lookSpeed, onLookSpeed: (v) => { lookSpeed = v; console.info('onLookSpeed', v); },
    volume: () => volume,
    onVolume: (v) => { volume = v; audio.unlock(); audio.setVolume(v); console.info('onVolume', v); },
    hud: () => ({ ...hudSize }),
    onHud: (p) => { Object.assign(hudSize, p); document.documentElement.style.setProperty('--hud-map', hudSize.map); document.documentElement.style.setProperty('--hud-gauge', hudSize.gauge); console.info('onHud', p); },
  },
  onStart: begin, onResume: () => begin(null), onRestart: () => begin(null),
  onQuit: () => console.info('onQuit'),
  onScreen: (name) => console.info('onScreen', name),
  onSound: (name) => audio.sfx(name),
  onCar: (carId) => console.info('onCar', carId),
  garage: query.get('garage') === '0' ? undefined : garage, // &garage=0: an old caller without a garage
  online: query.get('online') === '0' ? undefined : online, // &online=0: an old caller without online
});

/** Toy longitudinal model, only so that the instruments and the engine move. */
function drive(dt) {
  const c = input.read(dt, car.speed);
  if (c.pause) { live = false; audio.suspend(); panel.showPause({ trackName: 'Kurogane Pass', mode: options.mode, carName: car.spec.name }); return; }
  const firing = c.boost && drift.boost > 0;
  const power = c.throttle * (9 - car.speed * 0.13) * (firing ? 1.4 : 1);
  car.speed = Math.max(0, car.speed + (power - c.brake * 11 - 0.4) * dt);
  const tops = [13, 22, 32, 43, 60];
  let gear = tops.findIndex((v) => car.speed < v * 0.96) + 1 || 5;
  if (gear < car.gear && car.speed > tops[gear - 1] * 0.85) gear = car.gear;
  if (gear !== car.gear) audio.sfx('shift');
  car.gear = gear;
  car.throttle = c.throttle;
  car.boosting = firing ? 1 : 0;
  const slide = Math.min(1, Math.abs(c.steer) * car.speed / 16 + c.handbrake * 0.6);
  const rolling = Math.min(1, 0.12 + car.speed / tops[gear - 1]);
  car.rpm = Math.min(1, Math.max(0.12, rolling * 0.88 + slide * c.throttle * 0.15));
  for (const [i, w] of car.wheels.entries()) { w.slip = i > 1 ? slide : slide * 0.4; w.surface = surface; }

  const was = drift.active;
  drift.active = slide > 0.35 && car.speed > 9;
  if (drift.active) {
    if (!was) { hud.onDriftEvent({ type: 'start' }); Object.assign(drift, { score: 0, pending: 0, multiplier: 1 }); }
    drift.angleDeg = slide * 46;
    drift.pending = Math.min(100, drift.pending + 11 * slide * dt);
    drift.score += 900 * dt;
  } else if (was) {
    const gained = Math.min(drift.pending, 100 - drift.boost);
    drift.boost += gained;
    hud.onDriftEvent({ type: 'end', reason: 'clean', score: drift.score, gained });
    audio.sfx('bank');
    drift.pending = 0;
  }
  if (firing) drift.boost = Math.max(0, drift.boost - 33 * dt);
  race.lapTime += dt;
  along += car.speed * dt;
  audio.update(car, dt);
}


function place() {
  const p = track.points[Math.floor(along) % track.points.length];
  car.pos.x = p.x;
  car.pos.z = p.z;
  car.yaw = Math.atan2(p.tx, p.tz) - (drift.active ? 0.5 : 0);
}

// --- bright stand-in for the 3D scene, the worst case for legibility ---------------------------
const canvas = document.getElementById('game');
function paintScene() {
  const w = canvas.width = innerWidth, hgt = canvas.height = innerHeight;
  const g = canvas.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, hgt * 0.45);
  sky.addColorStop(0, '#7db9ea');
  sky.addColorStop(1, '#f4f7f7');
  g.fillStyle = sky;
  g.fillRect(0, 0, w, hgt);
  g.fillStyle = '#8fae62';
  g.fillRect(0, hgt * 0.43, w, hgt);
  const poly = (color, ...pts) => {
    g.fillStyle = color;
    g.beginPath();
    for (const [x, y] of pts) g.lineTo(x * w, y * hgt);
    g.fill();
  };
  poly('#e9e6dc', [0.44, 0.43], [0.56, 0.43], [1.25, 1], [-0.25, 1]);
  poly('#8b8d8e', [0.445, 0.43], [0.555, 0.43], [1.2, 1], [-0.2, 1]);
  poly('#f5c9a0', [0.7, 0.31], [1, 0.22], [1, 0.45], [0.7, 0.44]);
  poly('#e4e4de', [0.4, 0.6], [0.6, 0.58], [0.63, 0.74], [0.39, 0.76]);
  poly('#2b3137', [0.43, 0.56], [0.57, 0.55], [0.6, 0.62], [0.41, 0.63]);
}
addEventListener('resize', paintScene);
paintScene();

// --- bench panel ------------------------------------------------------------------------------
const bench = document.getElementById('bench');
bench.hidden = query.get('bench') === '0';
const button = (text, click) => h('button', { type: 'button', on: { click: (e) => { click(); e.target.blur(); } } }, text);
const testSfx = (name) => { audio.unlock(); setTimeout(() => audio.sfx(name), 60); };
bench.append(
  h('p', null, 'Sounds'),
  ...['wall', 'shift', 'land', 'bank', 'lost', 'lap', 'checkpoint', 'click'].map((n) => button(n, () => testSfx(n))),
  h('p', null, 'Road under the fake car'),
  ...['asphalt', 'wet', 'gravel', 'grass'].map((n) => button(n, () => { surface = n; })),
  h('p', null, 'Messages'),
  button('banked', () => hud.onDriftEvent({ type: 'end', reason: 'clean', score: 4250, gained: 22 })),
  button('wall', () => hud.onDriftEvent({ type: 'end', reason: 'wall', score: 4250, gained: 0 })),
  button('spin', () => hud.onDriftEvent({ type: 'end', reason: 'spin', score: 4250, gained: 0 })),
  button('best lap', () => hud.onRaceEvent({ type: 'lap', time: 71.02, best: true })),
  button('lap', () => hud.onRaceEvent({ type: 'lap', time: 73.5, best: false })),
  h('p', null, 'Drift zones'),
  button('enter', () => hud.onZoneEvent({ type: 'zone-enter', zone: ZONES[0] })),
  ...['S', 'A', 'B', 'C'].map((g) => button(g, () => hud.onZoneEvent(zoneExit(g, { S: 6120, A: 2340, B: 1210, C: 380 }[g])))),
  button('none', () => hud.onZoneEvent(zoneExit(null, 0, { coverage: 0 }))),
  button('wall', () => hud.onZoneEvent(zoneExit('C', 1860, { wall: true }))),
  button('bank + A', () => { hud.onDriftEvent({ type: 'end', reason: 'clean', score: 4250, gained: 22 }); hud.onZoneEvent(zoneExit('A', 2340)); }),
  button('A + bank', () => { hud.onZoneEvent(zoneExit('A', 2340)); hud.onDriftEvent({ type: 'end', reason: 'clean', score: 4250, gained: 22 }); }),
  button('A + lap', () => { hud.onZoneEvent(zoneExit('A', 2340)); hud.onRaceEvent({ type: 'lap', time: 73.5, best: false }); }),
  h('p', null, 'Online'),
  button('session', () => { inRoom = true; startSession(); }),
  button('scoreboard', () => { board = !board; hud.showScoreboard(board); }),
  button('joined', () => hud.notice('Ana joined', 'Room KQXWZ')),
  button('no room', () => { inRoom = false; hud.setRoom(null); hud.setSession(false); }),
  h('p', null, 'Volume'),
  h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: 0.8, 'aria-label': 'Volume', on: { input: (e) => audio.setVolume(Number(e.target.value)) } })
);

const MENU_SCENES = ['menu', 'tracks', 'cars', 'garage', 'settings', 'controls', 'online', 'paused', 'result', 'loading'];
if (sceneName === 'menu') panel.showTitle();
else if (sceneName === 'loading') panel.loading('Building track'); // full-screen note, menu closed
else if (sceneName === 'paused') panel.showPause({ trackName: 'Kurogane Pass', mode: 'arcade', carName: 'Kaido 86' });
else if (sceneName === 'result') {
  panel.showResult({ trackId: TRACKS[0].id, trackName: TRACKS[0].name, mode: 'arcade', carId: 'kaido86', carName: 'Kaido 86',
    total: 215.38, bestLap: 70.78, laps: TRACKS[0].laps, newRecord: query.get('record') !== 'old', recordClass: 'Tuned',
    record: query.get('record') === 'old' ? { time: 212.04, carId: 'brawlerV8' } : null,
    ...(withZones ? {
      zoneGrade: 'A',
      zones: [
        { name: 'Turn 1', grade: 'B', best: 'A', newBest: false },
        { name: 'Lake bend', grade: 'S', best: 'S', newBest: true },
        { name: 'Hairpin', grade: 'A', best: 'S', newBest: false },
        { name: 'Back esses', grade: 'C', best: 'B', newBest: false },
        { name: 'Old bridge', grade: null, best: null, newBest: false },
        { name: 'Last corner', grade: 'A', best: 'A', newBest: true },
      ],
    } : {}) });
} else if (sceneName === 'garage') {
  // &from=title opens it from the title tile, otherwise from the car screen (G).
  if (query.get('from') === 'title') { panel.showTitle(); [...document.querySelectorAll('.title-tile')].find((t) => t.textContent.includes('Garage'))?.click(); }
  else { panel.show('cars'); window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyG' })); }
}
else if (sceneName === 'online') panel.showOnline({ code: query.get('code') ?? undefined });
else if (MENU_SCENES.includes(sceneName)) panel.show(sceneName);
if (sceneName === 'players') { inRoom = true; startSession(); }
hud.setVisible(!MENU_SCENES.includes(sceneName));

// &zone=...: one zone message at load, for screenshots.
const zoneArg = query.get('zone');
if (zoneArg) setTimeout(() => {
  if (zoneArg === 'enter') hud.onZoneEvent({ type: 'zone-enter', zone: ZONES[0] });
  else if (zoneArg === 'none') hud.onZoneEvent(zoneExit(null, 0, { coverage: 0 }));
  else if (zoneArg === 'wall') hud.onZoneEvent(zoneExit('C', 1860, { wall: true }));
  else if (zoneArg === 'race') { hud.onDriftEvent({ type: 'end', reason: 'clean', score: 4250, gained: 22 }); hud.onZoneEvent(zoneExit('A', 2340)); }
  else hud.onZoneEvent(zoneExit(zoneArg, { S: 6120, A: 2340, B: 1210, C: 380 }[zoneArg] ?? 0));
}, 300);

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (live) drive(dt);
  place();
  hud.update({ car, drift, race, ...options });
}
requestAnimationFrame(frame);

window.UI = { input, audio, hud, panel, online, PLAYERS, ZONES, zoneExit, car, drift, race, createAudio, garage, builds, focusLog, get volume() { return volume; } };
