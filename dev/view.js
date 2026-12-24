// View test bench: both cars in a faked drift, without physics.
// ?track=fake uses the small oval below, otherwise the real test track is loaded.
// Buttons switch car, scene and camera. window.VIEW offers the same for scripted checks.
// &mood=day|afternoon|dusk overrides the track's light, &time=<js/world/conditions.js TIMES>&weather=<WEATHERS>
// pick time of day and weather (they win over &mood); &zones=1 paints drift zone gates (js/world/zoneMarks.js)
// on the tightest corners, VIEW.zones(list) repaints them with hand-made zones.
import * as THREE from 'three';
import { createWorld } from '../js/world/world.js';
import { createCarView } from '../js/car/carView.js';
import { createChaseCamera } from '../js/fx/camera.js';
import { createFx } from '../js/fx/fx.js';
import { CAR_SPECS } from '../js/physics/specs.js';
import { defaultBuild, PAINTS, WHEELS, WHEEL_COLORS } from '../js/car/build.js';
import { createZoneMarks } from '../js/world/zoneMarks.js';

const query = new URLSearchParams(location.search);

/** Oval with the contract's fields: rolling ground, a wet end, curbs, three wall kinds and a pad. */
function fakeTrack() {
  const R = 55, S = 150, W = 13, CURB = 0.8, pts = [];
  const length = 2 * S + 2 * Math.PI * R, n = Math.round(length), step = length / n;
  const raw = (d) => {
    d = ((d % length) + length) % length;
    if (d < S) return [0, d - S / 2, 0, 1, 0];
    d -= S;
    if (d < Math.PI * R) { const a = d / R; return [R - R * Math.cos(a), S / 2 + R * Math.sin(a), Math.sin(a), Math.cos(a), -1 / R]; }
    d -= Math.PI * R;
    if (d < S) return [2 * R, S / 2 - d, 0, -1, 0];
    d -= S;
    const a = d / R;
    return [R + R * Math.cos(a), -S / 2 - R * Math.sin(a), -Math.sin(a), -Math.cos(a), -1 / R];
  };
  const pad = { minX: 28, maxX: 82, minZ: -60, maxZ: 60 };
  const heightAt = (x, z) => {
    const q = Math.max(pad.minX - 20 - x, x - pad.maxX - 20, pad.minZ - 30 - z, z - pad.maxZ - 30, 0);
    return Math.min(1, q / 40) * (1.5 * Math.sin(z * 0.018) + 0.8 * Math.sin(x * 0.03));
  };
  for (let i = 0; i < n; i++) {
    const [x, z, tx, tz, k] = raw(i * step);
    pts.push({ x, y: heightAt(x, z), z, tx, tz, nx: tz, nz: -tx, width: W, dist: i * step, curvature: k, surface: i * step > S && i * step < S + 110 ? 'wet' : 'asphalt' });
  }
  const project = (x, z) => {
    let best = 1e9, index = 0;
    for (let i = 0; i < n; i++) { const d = (pts[i].x - x) ** 2 + (pts[i].z - z) ** 2; if (d < best) { best = d; index = i; } }
    const p = pts[index], lateral = (x - p.x) * p.nx + (z - p.z) * p.nz;
    return { dist: p.dist, lateral, index, offRoad: Math.abs(lateral) > W / 2 };
  };
  const inPad = (x, z) => x >= pad.minX && x <= pad.maxX && z >= pad.minZ && z <= pad.maxZ;
  const surfaceAt = (x, z) => {
    if (inPad(x, z)) return 'asphalt';
    const p = project(x, z), over = Math.abs(p.lateral) - W / 2;
    if (over <= 0) return pts[p.index].surface;
    if (over <= CURB && pts[p.index].curvature !== 0) return 'curb';
    return over < 8 && pts[p.index].curvature !== 0 && p.lateral > 0 ? 'gravel' : 'grass';
  };
  const walls = [];
  for (let i = 0; i < n; i += 4) {
    const a = pts[i], b = pts[Math.min(i + 4, n) % n], off = W / 2 + 7;
    const kind = a.curvature === 0 ? (a.x < 1 ? 'concrete' : 'rail') : 'tires';
    walls.push({ x1: a.x + a.nx * off, z1: a.z + a.nz * off, x2: b.x + b.nx * off, z2: b.z + b.nz * off, h: kind === 'rail' ? 0.8 : 1, kind });
  }
  return {
    length, closed: true, points: pts, pad, walls, heightAt, surfaceAt, project,
    bounds: { minX: -100, maxX: 210, minZ: -200, maxZ: 200 },
    normalAt(x, z, out = {}) {
      const h = 0.3, a = heightAt(x - h, z) - heightAt(x + h, z), b = heightAt(x, z - h) - heightAt(x, z + h), l = Math.hypot(a, 2 * h, b);
      out.x = a / l; out.y = 2 * h / l; out.z = b / l;
      return out;
    },
    wallsNear: () => walls,
  };
}

// The real car specs (pure data, no simulation runs here): the cockpit needs maxSteer and redline.
const SPECS = CAR_SPECS;

/** Kinematic CarState: placed by hand, wheels on the ground, no forces. */
function fakeCar(spec, track) {
  const V = () => new THREE.Vector3();
  const car = {
    spec, mode: 'arcade', pos: V(), quat: new THREE.Quaternion(), vel: V(), angVel: V(), forward: V(), up: V(), left: V(),
    yaw: 0, speed: 0, forwardSpeed: 0, slipAngle: 0, steerAngle: 0, rpm: 0.6, gear: 3, throttle: 0, brake: 0, handbrake: 0, boosting: 0, groundedCount: 4, flippedTime: 0,
    wheels: [0, 1, 2, 3].map(() => ({ pos: V(), r: spec.wheelRadius, spin: 0, steer: 0, grounded: true, compression: 0.5, load: spec.mass * 9.81 / 4, surface: 'asphalt', slip: 0, locked: false })),
  };
  const m = new THREE.Matrix4(), n = { x: 0, y: 1, z: 0 };
  /** Put the car on the ground at (x, z) with nose `yaw`, travelling along `travel` at `speed`. */
  car.place = (x, z, yaw, travel, speed, dt, o = {}) => {
    track.normalAt(x, z, n);
    car.up.set(n.x, n.y, n.z);
    car.forward.set(Math.sin(yaw), 0, Math.cos(yaw));
    car.left.crossVectors(car.up, car.forward).normalize();
    car.forward.crossVectors(car.left, car.up);
    car.quat.setFromRotationMatrix(m.makeBasis(car.left, car.up, car.forward));
    const r = o.roll ?? 0;
    car.quat.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), r));
    car.pos.set(x, track.heightAt(x, z), z).addScaledVector(car.up, spec.restHeight);
    const before = car.vel.y;
    car.vel.set(Math.sin(travel) * speed, 0, Math.cos(travel) * speed);
    car.vel.y = -(car.vel.x * n.x + car.vel.z * n.z) / n.y;
    void before;
    car.yaw = yaw; car.speed = speed;
    car.forwardSpeed = car.vel.dot(car.forward);
    let slip = travel - yaw;
    slip = Math.atan2(Math.sin(slip), Math.cos(slip));
    car.slipAngle = slip;
    car.steerAngle = o.steer ?? -slip * 0.85;
    car.wheels.forEach((w, i) => {
      const side = i % 2 ? -1 : 1, front = i < 2;
      const along = front ? spec.axleFront : spec.axleFront - spec.wheelbase;
      w.pos.copy(car.pos).addScaledVector(car.left, side * spec.trackWidth / 2).addScaledVector(car.forward, along);
      const gx = w.pos.x, gz = w.pos.z;
      w.pos.y = track.heightAt(gx, gz) + spec.wheelRadius;
      w.steer = front ? car.steerAngle : 0;
      w.spin += (front ? car.forwardSpeed : Math.max(car.forwardSpeed * 1.5, o.spin ?? 0)) / spec.wheelRadius * dt;
      w.slip = o.slip ? (front ? o.slip * 0.28 : o.slip) : 0;
      w.load = spec.mass * 9.81 / 4 * (1 + side * (slip > 0 ? 0.3 : -0.3) * (o.slip ?? 0));
      w.surface = track.surfaceAt(gx, gz);
    });
    Object.assign(car, { brake: 0, boosting: 0, gear: 3 }, o.state);
  };
  return car;
}

const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.localClippingEnabled = true; // the cockpit cuts the body skin away inside the cabin
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1500);
scene.userData.renderer = renderer;

let track;
if (query.get('track') === 'fake') track = fakeTrack();
else {
  const [{ buildTrack }, { ALL_TRACKS }] = await Promise.all([import('../js/track/buildTrack.js'), import('../js/track/trackDefs.js')]);
  track = buildTrack(ALL_TRACKS.find((d) => d.id === (query.get('track') ?? 'proving-ground')) ?? ALL_TRACKS[0]);
}
if (query.get('mood')) track.mood = query.get('mood');
const t0 = performance.now();
const world = createWorld(scene, track, { quality: query.get('quality') ?? 'medium', time: query.get('time') ?? undefined, weather: query.get('weather') ?? undefined });
const worldMs = performance.now() - t0;
/** Stand-in zones: the four tightest corners of a real track, 10 m of lead before the arc. */
function handZones() {
  const names = track.def?.corners ?? [];
  return [...(track.corners ?? [])].sort((a, b) => a.radius - b.radius).slice(0, 4)
    .map((c, i) => {
      const start = Math.max(track.closed ? 0 : (track.startDist ?? 0) + 30, c.from - 10), end = Math.min(track.length - 5, c.to + 5);
      const m = track.pointAt((c.from + c.to) / 2);
      const near = names.reduce((best, d) => (!best || Math.hypot(d.x - m.x, d.z - m.z) < Math.hypot(best.x - m.x, best.z - m.z) ? d : best), null);
      return { id: `z${i}`, name: near?.name ?? `Zone ${i + 1}`, start, end, length: end - start };
    }).filter((z) => z.end > z.start).sort((a, b) => a.start - b.start);
}
let zoneMarks = query.get('zones') === '1' ? createZoneMarks(scene, track, handZones()) : null;
const chase = createChaseCamera(camera);
const fx = createFx(scene);

const state = { car: null, view: null, id: '', scene: 'drift', t: 0, cam: 'chase', orbit: { yaw: 0.6, pitch: 0.2, dist: 6, aim: 0.6, fov: 40 }, dist: 0, hold: false, opts: {}, build: null };

function setCar(id) {
  state.view?.dispose();
  state.id = id;
  const old = state.car;
  state.car = fakeCar(SPECS[id], track);
  state.view = createCarView(scene, SPECS[id], { ...(state.build ? { build: state.build } : {}), driver: query.get('driver') === '1' });
  if (old) state.car.place(old.pos.x, old.pos.z, old.yaw, old.yaw, 0, 0);
  fx.clear();
}

/** Advance the faked motion. */
function move(dt) {
  state.t += dt;
  const { car, t, opts } = state;
  const c = { x: (track.pad.minX + track.pad.maxX) / 2, z: (track.pad.minZ + track.pad.maxZ) / 2 };
  if (state.scene === 'park') {
    car.place(opts.x ?? c.x, opts.z ?? c.z, opts.yaw ?? 0.4, opts.yaw ?? 0.4, 0, dt, { steer: opts.steer ?? 0, state: opts.state });
  } else if (state.scene === 'wheel') {
    // Parked, the steering wheel scripted: opts.wheel(t) in degrees at the steering wheel, opts.handbrake(t).
    const deg = opts.wheel ? opts.wheel(t) : 0;
    car.place(opts.x ?? c.x, opts.z ?? c.z, opts.yaw ?? 0.4, opts.yaw ?? 0.4, 0, dt, { steer: deg * Math.PI / 180 / 7.5, state: opts.state });
    car.handbrake = opts.handbrake ? opts.handbrake(t) : 0;
  } else if (state.scene === 'drift') {
    // Right-hand circle on the pad: nose 35° inside the direction of travel.
    const r = 17, speed = 13, a = t * speed / r, travel = a + Math.PI / 2;
    const px = c.x + 17 * 0, angle = (opts.angle ?? 36) * Math.PI / 180;
    const x = px - Math.cos(a) * r, z = c.z + Math.sin(a) * r;
    void travel;
    const dir = Math.atan2(Math.sin(a), Math.cos(a));
    car.place(x, z, dir + angle, dir, speed, dt, { slip: 0.85, roll: 0.03, spin: 24, state: opts.state });
  } else if (state.scene === 'road') {
    // Follow the road; slide through the corners.
    const speed = opts.speed ?? 24;
    state.dist = (state.dist + speed * dt) % track.length;
    const i = Math.floor(state.dist / track.length * track.points.length), p = track.points[i], q = track.points[(i + 1) % track.points.length];
    const u = state.dist / track.length * track.points.length - i;
    const travel = Math.atan2(p.tx + (q.tx - p.tx) * u, p.tz + (q.tz - p.tz) * u);
    state.k = (state.k ?? 0) + (Math.max(-1, Math.min(1, p.curvature * 28)) - (state.k ?? 0)) * (1 - Math.exp(-2.5 * dt));
    const lat = state.k * p.width * 0.18;
    car.place(p.x + (q.x - p.x) * u + p.nx * lat, p.z + (q.z - p.z) * u + p.nz * lat, travel + state.k * 0.62, travel, speed, dt,
      { slip: Math.min(0.95, Math.abs(state.k) * 1.1), roll: -state.k * 0.04, state: opts.state });
  }
}

function aim(dt) {
  const { car, orbit } = state;
  if (state.cam === 'orbit') {
    const y = car.yaw + orbit.yaw, gy = car.pos.y - car.spec.restHeight;
    camera.up.set(0, 1, 0);
    camera.position.set(car.pos.x + Math.sin(y) * Math.cos(orbit.pitch) * orbit.dist, gy + orbit.aim + Math.sin(orbit.pitch) * orbit.dist, car.pos.z + Math.cos(y) * Math.cos(orbit.pitch) * orbit.dist);
    camera.lookAt(car.pos.x, gy + orbit.aim, car.pos.z);
    if (camera.fov !== orbit.fov) { camera.fov = orbit.fov; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
  } else if (state.cam !== 'free') chase.update(car, dt, track);
}

function tick(dt) {
  move(dt);
  state.view.update(state.car, dt);
  fx.update(state.car, dt, camera);
  aim(dt);
  world.update(dt, state.car.pos);
}

function setCam(mode) {
  state.cam = mode;
  if (['chase', 'drift', 'far', 'hood', 'cockpit'].includes(mode)) { chase.eye = state.view.eye; chase.mode = mode; chase.snap(state.car, track); }
  state.view.setView(mode);
}

function setScene(name, opts = {}) {
  state.scene = name;
  state.opts = opts;
  state.t = 0;
  state.k = 0;
  if (opts.dist !== undefined) state.dist = opts.dist;
  fx.clear();
  move(0);
  if (state.cam !== 'orbit') chase.snap(state.car, track);
}

const bar = document.getElementById('bar');
const info = document.createElement('span');
info.id = 'info';
const button = (label, fn) => { const b = document.createElement('button'); b.textContent = label; b.onclick = fn; bar.append(b); };
button('Kaido 86', () => setCar('kaido86'));
button('Brawler V8', () => setCar('brawlerV8'));
button('Raijin GT', () => setCar('raijinGt'));
button('Valkor', () => setCar('valkor'));
for (const s of ['park', 'drift', 'road']) button(s, () => setScene(s));
button('sweep', () => setScene('wheel', { wheel: SWEEP }));
button('handbrake', () => { const o = state.opts; const on = !o.hbOn; o.hbOn = on; o.handbrake = () => (on ? 1 : 0); });
for (const c of ['chase', 'drift', 'far', 'hood', 'cockpit', 'orbit']) button(c, () => setCam(c));
button('boost', () => { const o = state.opts.state ??= {}; o.boosting = o.boosting ? 0 : 1; });
button('brake', () => { const o = state.opts.state ??= {}; o.brake = o.brake ? 0 : 1; });
button('clear fx', () => fx.clear());
// Garage look (carView.setLook): each button steps one field of the build.
const look = (change) => { const b = state.build = { ...(state.build ?? defaultBuild(state.id)) }; change(b); state.view.setLook(b); };
button('paint', () => look((b) => { b.paint = (b.paint + 1) % PAINTS.length; }));
button('livery', () => look((b) => { b.livery = !b.livery; }));
button('rim', () => look((b) => { b.wheel = WHEELS[(WHEELS.indexOf(b.wheel) + 1) % WHEELS.length]; }));
button('finish', () => look((b) => { b.wheelColor = (b.wheelColor + 1) % WHEEL_COLORS.length; }));
button('coilover', () => look((b) => { b.suspension = b.suspension === 'coilover' ? 'stock' : 'coilover'; }));
bar.append(info);
canvas.addEventListener('pointermove', (e) => {
  if (!e.buttons || state.cam !== 'orbit') return;
  state.orbit.yaw -= e.movementX * 0.008;
  state.orbit.pitch = Math.max(0.02, Math.min(1.4, state.orbit.pitch + e.movementY * 0.006));
});
canvas.addEventListener('wheel', (e) => { state.orbit.dist = Math.max(2, Math.min(60, state.orbit.dist * Math.exp(e.deltaY * 0.001))); }, { passive: true });

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

setCar(CAR_SPECS[query.get('car')] ? query.get('car') : 'kaido86');
setScene('drift');
setCam('chase');

let last = performance.now(), avg = 16.7;
function frame(now) {
  requestAnimationFrame(frame);
  const raw = now - last;
  last = now;
  if (state.hold) return;
  avg += (raw - avg) * 0.05;
  if (state.samples) state.samples.push(raw);
  tick(Math.min(0.05, Math.max(0.0001, raw / 1000)));
  renderer.render(scene, camera);
  const r = renderer.info.render;
  info.textContent = `${avg.toFixed(1)} ms  ${r.calls} calls  ${(r.triangles / 1000) | 0}k tris  ${fx.stats().particles} puffs`;
}
requestAnimationFrame(frame);

/** Steering wheel sweep in degrees: right to full lock at 1 rev/s, hold, fast counter-steer, hold, back. */
function SWEEP(t) {
  const lock = (state.car.spec.maxSteer ?? 0.9) * 7.5 * 180 / Math.PI;
  const k = t % 6, up = lock / 360;
  if (k < up) return k * 360;
  if (k < up + 1) return lock;
  if (k < up + 1.15) return lock - (k - up - 1) / 0.15 * 2 * lock;
  if (k < up + 2.5) return -lock;
  if (k < 2 * up + 2.5) return -lock + (k - up - 2.5) * 360;
  return 0;
}

// Scripted use: VIEW.run(seconds) advances without the live loop and draws one frame.
window.VIEW = {
  THREE, scene, camera, renderer, track, world, fx, chase, state, worldMs, setCar, setScene, setCam, tick,
  orbit(o) { Object.assign(state.orbit, o); setCam('orbit'); this.draw(); },
  handZones,
  /** Repaint the zone gates (default: the stand-in zones). Returns the zones and the program count before and after one frame. */
  zones(list = handZones()) {
    const before = renderer.info.programs.length;
    zoneMarks?.dispose();
    zoneMarks = createZoneMarks(scene, track, list);
    this.draw();
    return { zones: list, programsBefore: before, programsAfter: renderer.info.programs.length, mesh: !!zoneMarks.mesh };
  },
  get zoneMarks() { return zoneMarks; },
  look(from, to, fov = 55) {
    state.cam = 'free';
    state.view.setHoodView(false);
    camera.up.set(0, 1, 0); camera.position.set(...from); camera.lookAt(...to);
    camera.fov = fov; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    world.update(0, { x: to[0], y: to[1], z: to[2] });
    renderer.render(scene, camera);
  },
  /**
   * Close look inside the cockpit (arms and gauges stay on): camera at `from`, looking at `to`, both in car
   * space relative to the driver's eye (+x left, +y up, +z forward).
   */
  inside(from, to, fov = 60) {
    setCam('cockpit');
    state.cam = 'free';
    const car = state.car, e = state.view.eye;
    const w = (p) => new THREE.Vector3(e.x + p[0], e.y + p[1], e.z + p[2]).applyQuaternion(car.quat).add(car.pos);
    camera.up.copy(car.up); camera.position.copy(w(from)); camera.lookAt(w(to));
    camera.fov = fov; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    renderer.render(scene, camera);
  },
  /** Scripted cockpit pose: car, wheel angle in degrees (function of t or number), handbrake, seconds to run. */
  pose(id, wheel = 0, handbrake = 0, seconds = 0.6) {
    if (id && id !== state.id) setCar(id);
    state.hold = true;
    chase.fov = 90;
    const wf = typeof wheel === 'function' ? wheel : () => wheel, hf = typeof handbrake === 'function' ? handbrake : () => handbrake;
    setScene('wheel', { wheel: wf, handbrake: hf, state: { rpm: 0.82, gear: 3 } });
    setCam('cockpit');
    this.run(seconds, 1 / 120);
    return { left: { ...state.view.cockpit?.hands.left }, right: { ...state.view.cockpit?.hands.right } };
  },
  /** Garage look: merge `b` into the current build, apply it with carView.setLook and draw. Returns whether it changed. */
  setLook(b) {
    state.build = { ...(state.build ?? defaultBuild(state.id)), ...b };
    const changed = state.view.setLook(state.build);
    state.view.update(state.car, 0);
    this.draw();
    return changed;
  },
  run(s, step = 1 / 60) { for (let k = 0; k < Math.round(s / step); k++) tick(step); this.draw(); },
  draw() { aim(0); world.update(0, state.car.pos); renderer.render(scene, camera); },
  /** Live frame intervals over `frames` frames (the loop must run): median and 95th percentile, ms. */
  async frames(frames = 180) {
    state.hold = false;
    state.samples = [];
    while (state.samples && state.samples.length < frames) await new Promise((r) => setTimeout(r, 50));
    if (!state.samples) return null; // aborted
    const s = state.samples.slice(5).sort((a, b) => a - b);
    state.samples = null;
    const q = (p) => +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(2);
    return { median: q(0.5), p95: q(0.95), calls: renderer.info.render.calls, tris: renderer.info.render.triangles, pixelRatio: renderer.getPixelRatio() };
  },
  /** Average time for a full GPU-finished frame, in ms. */
  measure(frames = 60) {
    const gl = renderer.getContext(), px = new Uint8Array(4), a = performance.now();
    for (let k = 0; k < frames; k++) { tick(1 / 60); renderer.render(scene, camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
    return (performance.now() - a) / frames;
  },
};
