// Track test bench: one track and its world, a car driven by the autopilot, the chase camera.
// ?track=<id>&car=<id>&quality=<low|medium|high>&cam=<mode>. window.TRACKDEV for scripted checks.
// &mood=day|afternoon|dusk overrides the light, &time=<TIMES>&weather=<WEATHERS> (js/world/conditions.js) win over it;
// &zones=1 paints the drift zone gates (js/world/zoneMarks.js) from
// the start, TRACKDEV.zones() paints them later (program check).
import * as THREE from 'three';
import { ALL_TRACKS } from '../js/track/trackDefs.js';
import { buildTrack } from '../js/track/buildTrack.js';
import { createWorld } from '../js/world/world.js';
import { DT, CAR_SPECS, createCar, resetCar, stepCars } from '../js/physics/car.js';
import { createDrift } from '../js/game/drift.js';
import { createRace } from '../js/game/race.js';
import { createAutopilot } from '../js/game/autopilot.js';
import { createCarView } from '../js/car/carView.js';
import { createChaseCamera } from '../js/fx/camera.js';
import { createZoneMarks } from '../js/world/zoneMarks.js';

const query = new URLSearchParams(location.search);
const def = ALL_TRACKS.find((d) => d.id === query.get('track')) ?? ALL_TRACKS[0];
const carId = CAR_SPECS[query.get('car')] ? query.get('car') : 'kaido86';
const COLORS = { kaido86: '#e8e4da', brawlerV8: '#c2181b', raijinGt: '#0f1f57', valkor: '#0a5a41' };

const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.localClippingEnabled = true;
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1500);
scene.userData.renderer = renderer;

let t0 = performance.now();
const track = buildTrack(def);
const buildMs = performance.now() - t0;
if (query.get('mood')) track.mood = query.get('mood');
t0 = performance.now();
const sky = { time: query.get('time') ?? undefined, weather: query.get('weather') ?? undefined };
let world = createWorld(scene, track, { quality: query.get('quality') ?? 'medium', ...sky });
const worldMs = performance.now() - t0;

/** Zones of this track: js/game/zones.js when it loads, else the four tightest corners. */
async function findZones() {
  try {
    const { trackZones } = await import('../js/game/zones.js');
    const list = trackZones(track);
    if (list?.length) return list;
  } catch (err) { console.warn('zones.js', err); }
  return [...track.corners].sort((a, b) => a.radius - b.radius).slice(0, 4)
    .map((c, i) => ({ id: `z${i}`, name: `Zone ${i + 1}`, start: Math.max(track.closed ? 0 : track.startDist + 30, c.from - 10), end: Math.min(track.length - 5, c.to + 5) }))
    .map((z) => ({ ...z, length: z.end - z.start })).filter((z) => z.length > 0).sort((a, b) => a.start - b.start);
}
const zoneList = await findZones();
let zoneMarks = query.get('zones') === '1' ? createZoneMarks(scene, track, zoneList) : null;

const spec = CAR_SPECS[carId];
const car = createCar(spec, 'arcade', track.spawn);
const view = createCarView(scene, spec, { color: COLORS[carId] });
view.setHeadlights?.(world.headlights);
const drift = createDrift(), race = createRace(track);
const pilot = createAutopilot(track, { carId, mode: 'arcade', drift: true, boost: true, lateral: 11, braking: 6, angle: 30 });
const input = { throttle: 0, brake: 0, steer: 0, handbrake: 0, boost: 0, shift: 0, manual: false };
const chase = createChaseCamera(camera);
chase.eye = view.eye;
chase.mode = query.get('cam') ?? 'chase';
view.setView(chase.mode);
chase.snap(car, track);

const state = { hold: false, acc: 0, frames: [], laps: [], finished: false };

function step() {
  pilot.control(car, drift, race, input);
  const events = stepCars([car], [input], track, DT);
  drift.update(car, events, pilot.wantBoost, DT);
  const r = race.update(car, DT);
  if (r?.type === 'lap' || r?.type === 'finish') state.laps.push(r.type === 'finish' ? race.lastLap : r.time);
  if (car.flippedTime > 2) place(race.respawn());
  // Endless loop: a finished pass starts over once the car stands in the run-out.
  if (race.finished && car.speed < 1) { race.reset(true); place(track.spawn); }
}

function place(spawn) {
  resetCar(car, spawn);
  drift.reset(true);
  pilot.reset();
  chase.snap(car, track);
}

function tick(dt) {
  state.acc = Math.min(state.acc + dt, 0.1);
  while (state.acc >= DT) { step(); state.acc -= DT; }
  view.update(car, dt);
  chase.update(car, dt, track);
  world.update(dt, car.pos);
}

const bar = document.getElementById('bar');
for (const d of ALL_TRACKS) {
  const a = document.createElement('a');
  a.href = `?track=${d.id}&car=${carId}`;
  a.textContent = d.name;
  bar.append(a);
}
const info = document.createElement('span');
info.id = 'info';
bar.append(info);

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

let last = performance.now(), avg = 16.7;
function frame(now) {
  requestAnimationFrame(frame);
  const raw = now - last;
  last = now;
  if (state.hold) return;
  avg += (raw - avg) * 0.05;
  state.frames.push(raw);
  if (state.frames.length > 600) state.frames.shift();
  tick(Math.min(0.05, Math.max(0.0001, raw / 1000)));
  renderer.render(scene, camera);
  const r = renderer.info.render;
  info.textContent = `${avg.toFixed(1)} ms  ${r.calls} calls  ${(r.triangles / 1000) | 0}k tris  ${(car.speed * 3.6).toFixed(0)} km/h  ${(pilot.dist | 0)} m`;
}
requestAnimationFrame(frame);

const pct = (list, q) => {
  const s = [...list].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : 0;
};

window.TRACKDEV = {
  THREE, scene, camera, renderer, track, car, race, chase, state, view,
  get world() { return world; },
  zoneList,
  get zoneMarks() { return zoneMarks; },
  /** (Re)paint the zone gates, draw one frame; program count before and after. */
  zones(list = zoneList) {
    const before = renderer.info.programs.length;
    zoneMarks?.dispose();
    zoneMarks = createZoneMarks(scene, track, list);
    renderer.render(scene, camera);
    return { programsBefore: before, programsAfter: renderer.info.programs.length, triangles: zoneMarks.mesh ? zoneMarks.mesh.geometry.attributes.position.count / 3 : 0 };
  },
  /** Frame times of the live loop (rAF deltas), last `n` frames. */
  info(n = 180) {
    const f = state.frames.slice(-n);
    const r = renderer.info;
    return {
      track: def.id, mood: track.mood, frameMs: +pct(f, 0.5).toFixed(2), p95: +pct(f, 0.95).toFixed(2), frames: f.length,
      calls: r.render.calls, triangles: r.render.triangles, geometries: r.memory.geometries, textures: r.memory.textures,
      buildMs: +buildMs.toFixed(0), worldMs: +worldMs.toFixed(0), headlights: world.headlights, laps: state.laps,
      resolution: renderer.getPixelRatio(), size: [renderer.domElement.width, renderer.domElement.height],
    };
  },
  /** GPU-finished frame time, median and p95 over `frames` synchronous frames, in ms. */
  measure(frames = 120) {
    const gl = renderer.getContext(), px = new Uint8Array(4), list = [];
    for (let k = 0; k < frames; k++) {
      const a = performance.now();
      tick(1 / 60);
      renderer.render(scene, camera);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      list.push(performance.now() - a);
    }
    return { median: +pct(list, 0.5).toFixed(2), p95: +pct(list, 0.95).toFixed(2) };
  },
  /** GPU-finished time of the same frame drawn again and again, ms: [median, p95]. */
  still(frames = 90) {
    const gl = renderer.getContext(), px = new Uint8Array(4), list = [];
    for (let k = 0; k < frames + 10; k++) {
      const a = performance.now();
      renderer.render(scene, camera);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      if (k >= 10) list.push(performance.now() - a);
    }
    return [+pct(list, 0.5).toFixed(2), +pct(list, 0.95).toFixed(2)];
  },
  /** Survey: the car placed every `every` m, one still measurement each. */
  survey(every = 250) {
    const out = [];
    for (let d = 30; d < track.length; d += every) { this.goto(d); this.run(1.5); out.push([d, ...this.still(60)]); }
    const med = out.map((r) => r[1]).sort((a, b) => a - b), p95 = out.map((r) => r[2]).sort((a, b) => a - b);
    return { median: med[med.length >> 1], worstMedian: med.at(-1), p95: p95[Math.floor(p95.length * 0.95)], points: out };
  },
  /** Put the car at a road distance, standing still, and let the autopilot go on from there. */
  goto(dist) {
    const p = track.pointAt(dist);
    race.reset(true);
    place({ pos: { x: p.x, y: track.heightAt(p.x, p.z), z: p.z }, yaw: track.yawAt(dist) });
    tick(0);
    renderer.render(scene, camera);
  },
  run(seconds) { for (let k = 0; k < Math.round(seconds * 60); k++) tick(1 / 60); renderer.render(scene, camera); },
  setCam(mode) { chase.mode = mode; view.setView(mode); chase.snap(car, track); },
  hold(on = true) { state.hold = on; },
  /** Render at a fixed size (1920 x 1080 = full HD) regardless of the pane. */
  size(w = 1920, h = 1080) { window.removeEventListener("resize", resize); renderer.setPixelRatio(1); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); },
  /** Rebuild the world n times (leak check). */
  rebuild(n = 1) {
    for (let i = 0; i < n; i++) { world.dispose(); world = createWorld(scene, track, { quality: query.get('quality') ?? 'medium', ...sky }); }
    view.setHeadlights?.(world.headlights);
    return { geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, children: scene.children.length };
  },
  /**
   * Leak check: switch the world `n` times between this track and another one (each drawn once),
   * then back. Returns memory, program count and build time per switch.
   */
  async leak(n = 10, otherId = 'redline-circuit') {
    const other = buildTrack(ALL_TRACKS.find((d) => d.id === otherId));
    const q = query.get('quality') ?? 'medium', rows = [];
    const mem = () => ({ geo: renderer.info.memory.geometries, tex: renderer.info.memory.textures, prog: renderer.info.programs.length, kids: scene.children.length });
    for (let i = 0; i < 2 * n; i++) {
      await new Promise((r) => setTimeout(r, 20));
      const t = i % 2 ? track : other;
      world.dispose();
      const a = performance.now();
      world = createWorld(scene, t, { quality: q });
      const ms = performance.now() - a;
      world.update(0, t.spawn.pos);
      renderer.render(scene, camera);
      rows.push({ track: t.def.id, ms: Math.round(ms), ...mem() });
    }
    view.setHeadlights?.(world.headlights);
    return rows;
  },
};
