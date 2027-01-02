// DRIFTLINE: entry point. Wires simulation, view, input, audio, HUD and menu together.
// States: 'attract' (title background, autopilot drives), 'showroom' (car turntable, world not
// drawn), 'run', 'paused', 'result' (car rolls out behind the result screen), 'held' (debug),
// 'loading' (a track is being built).
import * as THREE from 'three';
import { DT, CAR_SPECS, createCar, resetCar, setMode, stepCars, packFrame, lerpFrame, applyFrame } from './physics/car.js';
import { TRACK_DEFS } from './track/trackDefs.js';
import * as trackModule from './track/buildTrack.js'; // namespace import: trackOutline may not exist yet
import { createDrift } from './game/drift.js';
import { createRace } from './game/race.js';
import { createCarView, LAMPS } from './car/carView.js';
import { loadArms } from './car/arm.js';
import { lampColor } from './car/beam.js';
import { createCarGlow } from './car/carGlow.js';
import { createSignals } from './car/signals.js';
import { createCarCube, applySurroundings } from './car/carCube.js';
import { createMirrors, showMirrors } from './car/mirrors.js';
import { wetMarks } from './world/road.js';
import { buildSpec } from './physics/specs.js';
import { PAINTS, audioParts, cleanBuild, recordClass } from './car/build.js';
import { stationAt } from './track/stations.js';
import { createBackfire } from './car/backfire.js';
import { createNitro } from './fx/nitro.js';
import { worldSteps } from './world/world.js';
import { atOnce, inSteps } from './track/steps.js';
import { loadPhotos, photosReady } from './world/photos.js';
import { alpsReady } from './world/expressway/alpsSurfaces.js';
import { GPU_HINT, createGpuHint, maybeSlowChip } from './ui/gpuHint.js';
import { sceneryKind, sceneryQuality, tierSettings } from './world/quality.js';
import { createPost, GRAPHICS } from './fx/post.js';
import { carBox, carMatrix, nearestFirst } from './fx/motionBlur.js';
import { createChaseCamera, FOV_MIN, FOV_MAX } from './fx/camera.js';
import { createFx } from './fx/fx.js';
import { createInput } from './input.js';
import { createAudio } from './audio/audio.js';
import { createHud } from './ui/hud.js';
import { createMenu } from './ui/menu.js';
import { createSave } from './save.js';
import { createRain } from './fx/rain.js';
import { createStorm } from './world/storm.js';
import { roadOf, hasPuddles, TIME_NAMES, WEATHER_NAMES } from './world/conditions.js';
import { createAttract, isOnRoad } from './menu/attract.js';
import { createCompany, ownPlace } from './menu/company.js';
import { lift } from './ui/menu/motif.js';
import { createShowroom, createBonnet } from './menu/showroom.js';
import { createStage } from './menu/stage.js';
import { createPlate, plateKey, plateNeighbours } from './menu/plate.js';
import { createEngineBay } from './car/engineBay.js';
import { DESIGNS } from './car/designs.js';
import { shareShadowDepth, revealAll, lightCount } from './fx/warmup.js';
import { FRAME_SIZE } from './physics/frame.js';
import { createRecorder, encodeGhost, decodeGhost, createGhostPlayer } from './game/ghost.js';
import { createLeaves } from './fx/leaves.js';
import { createGhostView } from './car/ghostView.js';
import { trackZones, createZoneJudge } from './game/zones.js';
import { createZoneMarks } from './world/zoneMarks.js';
import { createNetClient } from './net/client.js';
import { createRemoteCars } from './net/remote.js';
import { createBodies } from './net/bodies.js';
import { createTandem } from './game/tandem.js';
import { createContact } from './game/contact.js';
import { createTraffic } from './game/traffic.js';
import { createRoadEvents } from './game/roadEvents.js';
import { createChain } from './game/chain.js';
import { createPumpStop } from './game/pumpStop.js';
import { createPumpPanel } from './ui/pumpPanel.js';
import { FINISH_TIME, createFinish, finishPace } from './ui/finish.js';
import { INTRO, createIntro } from './fx/intro.js';
import { createWipe } from './ui/menu/title.js';
import { createTrafficView } from './world/expressway/cars.js';
import { createOncoming } from './world/expressway/oncoming.js';
import { seeded } from './world/noise.js';
import { gridSpot, GRID_FREE } from './game/grid.js';
import { isRacing, standings, gapText, countText } from './game/roomRace.js';
import { formatCentis, toCentis } from './ui/dom.js';
import { MAX_PLAYERS, cleanName, isCode } from './net/protocol.js';
import { roomUrl } from './net/server.js';

const { buildTrackSteps } = trackModule;

// Boot screen (index.html, js/boot.js): every file is loaded at this point. Let the step label paint before
// the first track is built, which holds the main thread for a moment.
const boot = window.DRIFTLINE_BOOT;
/** Resolves after the browser has painted once (or after 120 ms in a hidden tab). */
// A background tab gets no animation frames: then go on after a short timeout instead of waiting until it is shown.
const nextPaint = () => new Promise((done) => { requestAnimationFrame(() => setTimeout(done, 0)); setTimeout(done, 120); });
boot?.step('Building track', 0.72);
await nextPaint();
const MAX_STEPS = 12;          // per frame; below 10 fps the game slows down instead of jumping
const FLIP_RESET_TIME = 2;     // s on the roof or side before the automatic reset
const WIPE_TIME = 0.29;        // s the pink sweep takes to cover the picture before the result (js/ui/menu/title.js)
const ARMS_WAIT = 4000;        // ms the first car waits for the arm models
const FILM_AHEAD = 9;          // s the title drive has already run when it is first seen
const COMPILE_WAIT = 12000;    // ms the parallel shader compile may take before the warm-up frames go on without it
/** The garage build of a car (saved), and the car spec its parts give. */
const buildOf = (carId) => save.garage(carId);
const specOf = (carId) => buildSpec(CAR_SPECS[carId] ? carId : 'kaido86', buildOf(carId));
/** Record class of the configured car: stock and tuned builds keep separate best times. */
const classOf = (carId = game.config.carId) => recordClass(buildOf(carId));
const VIEW_NAMES = { chase: 'Chase camera', drift: 'Drift camera', far: 'Far camera', hood: 'Bonnet camera', cockpit: 'Cockpit camera' };

const canvas = document.getElementById('game');
const ui = document.getElementById('ui');
// No canvas MSAA: the post effects draw the scene into their own 4x MSAA target and only a
// full-screen quad reaches the canvas.
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; // applied once, by the OutputPass of js/fx/post.js
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.localClippingEnabled = true; // the cockpit cuts the body skin away inside the cabin
// Draw order exactly as three.js' painterSortStable / reversePainterSortStable, but the comparators return
// -1, 0 or 1: a fractional depth difference handed back to Array.prototype.sort lands on the heap, every
// comparison of every frame.
const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
renderer.setOpaqueSort((a, b) => (a.groupOrder !== b.groupOrder ? order(a.groupOrder, b.groupOrder)
  : a.renderOrder !== b.renderOrder ? order(a.renderOrder, b.renderOrder)
    : a.material.id !== b.material.id ? order(a.material.id, b.material.id)
      : a.z !== b.z ? order(a.z, b.z) : order(a.id, b.id)));
renderer.setTransparentSort((a, b) => (a.groupOrder !== b.groupOrder ? order(a.groupOrder, b.groupOrder)
  : a.renderOrder !== b.renderOrder ? order(a.renderOrder, b.renderOrder)
    : a.z !== b.z ? order(b.z, a.z) : order(a.id, b.id)));

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1500);
// The world builds its environment map through PMREM, which needs the renderer.
scene.userData.renderer = renderer;
const save = createSave();
const saved = save.get();
let motionBlurOn = saved.motionBlur !== false; // read every frame
let hudMotionOn = saved.hudMotion !== false;   // the same
/** Post effects for every track and the showroom. Without them (no WebGL2 float targets) the scene draws directly. */
let post = null;
try { post = createPost(renderer, { tier: saved.graphics }); } catch (e) { console.error('post effects off', e); }
const chase = createChaseCamera(camera);
chase.mode = saved.camera;
chase.fov = saved.fov;
const fx = createFx(scene);
const carGlow = createCarGlow(scene); // here from the start, so the warm-up of every track compiles it
const input = createInput(window);
input.lookSpeed = saved.lookSpeed;
const audio = createAudio({ onSong: (title) => { if (game.state === 'run') radioNotice(title); } });
audio.setRadio(save.get().radio);
audio.setVolume(save.get().volume);
audio.setMusicVolume(save.get().music);
/** Map and gauge size from the save, as CSS variables the HUD reads (css/hud.css). */
function applyHudScale() {
  const { hudMap, hudGauge } = save.get(), st = document.documentElement.style;
  st.setProperty('--hud-map', String(hudMap));
  st.setProperty('--hud-gauge', String(hudGauge));
}
applyHudScale();
const drift = createDrift();
/** The other cars of an online room as they are now: views, tandem rule, contact, smoke and sound share these poses. */
const bodies = createBodies();
const contact = createContact();
/** Traffic of an expressway (TrackDef.lanes): the vehicles, their picture and the other carriageway. Null on every other track. */
let traffic = null;
const attract = createAttract(camera);
const cars = [];
const inputs = [{ throttle: 0, brake: 0, steer: 0, handbrake: 0, boost: 0, shift: 0, manual: false }];

// --- tracks: built on demand, one at a time in the scene, kept by id -------------------------------
const trackCache = new Map();
const defOf = (id) => TRACK_DEFS.find((d) => d.id === id) ?? TRACK_DEFS[0];
let track = null, world = null, race = null, hud = null;
/** Drift zones of the loaded track (docs/superpowers/specs/2026-12-18-drift-zones-design.md). */
let zones = [], zoneJudge = null, zoneMarks = null;

let worldTier = null; // graphics tier the current world was built with
/** Weather effects of the current world: falling rain (null when dry and clear) and storm lightning. */
let rain = null, storm = null, leaves = null;
/** What the player's car mirrors (js/car/carCube.js), or null on a tier without it. */
let surroundings = null;
/** The picture in the mirrors of the cockpit view (js/car/mirrors.js), or null on a tier without it. */
let mirrors = null;
const rainTint = new THREE.Color(), WHITE = new THREE.Color('#ffffff');
/** Lamps whose streaks show on a wet road this frame (world.streaks): a fixed pool, refilled each frame. */
const spotPool = Array.from({ length: 64 }, () => ({ x: 0, y: 0, z: 0, h: 0, r: 0, g: 0, b: 0, power: 0, fx: 0, fz: 0 }));
const spots = [];
function addSpot(x, z, h, r, g, b, power, fx = 0, fz = 0) {
  if (spots.length >= spotPool.length || !(power > 0.01)) return;
  const o = spotPool[spots.length];
  o.x = x; o.z = z; o.y = track.heightAt(x, z); o.h = h; o.r = r; o.g = g; o.b = b; o.power = power; o.fx = fx; o.fz = fz;
  spots.push(o);
}
/** Head lamps (when on) and tail lamps of a car state; tails glow brighter under braking. */
function carSpots(car, carId, headOn, brake) {
  const c = lampOf[carId] ?? lampOf.kaido86;
  const [lx, ly, lz] = LAMPS[carId] ?? LAMPS.kaido86, f = car.forward, l = car.left, p = car.pos;
  for (let s = 1; s >= -1; s -= 2) {
    if (headOn) addSpot(p.x + f.x * lz + l.x * lx * s, p.z + f.z * lz + l.z * lx * s, ly, c.r, c.g, c.b, 1.1, f.x, f.z);
    addSpot(p.x - f.x * lz * 0.97 + l.x * lx * s, p.z - f.z * lz * 0.97 + l.z * lx * s, ly, 1, 0.07, 0.04, 0.1 + 0.6 * brake, -f.x, -f.z);
  }
}
const lampOf = Object.fromEntries(Object.keys(LAMPS).map((id) => [id, lampColor(id)]));
const STREET_STREAK = [1, 0.76, 0.48, 1 / 55];
/** Fill the streak lamps: the shown car, the other players' cars and the lit street lamps. */
function wetSpots(car, filming) {
  spots.length = 0;
  const headOn = !!world.headlights;
  carSpots(car, car.spec.id, headOn, Math.min(1, Math.max(0, car.brake ?? 0)));
  if (online.remotes && !filming) for (const rec of online.remotes.cars.values()) if (rec.car && rec.shown) carSpots(rec.car, rec.carId, headOn, rec.brake ?? 0);
  for (const light of world.streetLights) if (light.intensity > 0) {
    const [r, g, b, k] = light.userData.streak ?? STREET_STREAK;
    addSpot(light.position.x, light.position.z, light.position.y - track.heightAt(light.position.x, light.position.z), r, g, b, light.intensity * k);
  }
  return spots;
}
/** Exposure of an eye that takes a moment to get used to a tunnel, and less to get used to the light again. */
let eye = 1;
let glassWet = 0; // s: drops on the windscreen show the picture behind the car
function eyeNow(dt) {
  const to = world.tunnels?.eyeAt(camera.position.x, camera.position.z) ?? 1;
  eye += (to - eye) * (dt > 0 ? 1 - Math.exp(-dt / (to > eye ? 0.9 : 0.5)) : 1);
  return eye;
}
/** The car in the dark at the start of a run (js/fx/intro.js). */
const intro = createIntro(renderer);
/** Lamps that light the smoke (js/fx/fx.js smokeLamps), reused every frame. */
const smokeLights = { headlights: false, lampOf: LAMPS, beam: null, streetLights: [] };
function lightSmoke() {
  smokeLights.headlights = !!world.headlights;
  smokeLights.beam = game.view.beam ?? null;
  smokeLights.streetLights = world.streetLights;
  return smokeLights;
}
/** Paused, held and loading show a still frame: it is drawn once, then only again when this is set. */
let redraw = true;
/** The photos the loaded track shows; its mountains have their own (js/world/expressway/alpsSurfaces.js). */
const surfacesReady = (maxMs) => Promise.all([photosReady(maxMs), track.def.place === 'expressway' ? alpsReady(worldTier === 'low' ? 512 : 1024, maxMs + 4000, worldTier === 'low' || worldTier === 'medium' ? 2 : 8) : null]);
/** True if the loaded world was built for another scenery quality than the saved tier asks for. */
function worldOutdated() {
  const tier = save.get().graphics, kind = sceneryKind(track.def), c = conditionsOf(track.def.id);
  return sceneryQuality(kind, worldTier) !== sceneryQuality(kind, tier)
    || world?.conditions.time !== c.time || world?.conditions.weather !== c.weather;
}

/** Time and weather of the next run on a track: the online room's when in one, else the player's choice. */
function conditionsOf(trackId) {
  return roomConditions ?? save.conditions(trackId);
}
/** Road state of the loaded world: records, ghosts and zone grades are kept per road (js/save.js). */
const roadNow = () => (world?.day ? track.road : roadOf(world?.conditions.weather ?? 'clear'));
/** Streaks of rain a little lighter than the air behind them. */
function tintRain() { rainTint.set(world.look.fog.color).lerp(WHITE, 0.22).multiplyScalar(1.15); }
/** Does the time of day go on now? In a run of one's own on the expressway, and in a room by the room's clock. */
const dayRuns = () => (online.clock ? true : game.state === 'run' && !online.active && save.get().dayRuns !== false);
/** Fog, storm sea and the like: not in a room whose server knows no clock. */
const daySpecial = () => !online.active || !!online.clock;
let sinceTone = 0;
/** The day has moved on (world.day): what lies outside the world takes the new light. */
function followDay(dt, now = false) {
  post?.followDay(world);
  if (rain) { tintRain(); rain.setColor(rainTint); }
  const wet = world.look.wet > 0.01;
  if (wet !== wetWas) { wetWas = wet; post?.setWet(wet); }
  if (now || (sinceTone += dt) > 1) {
    sinceTone = 0;
    scene.userData.smoke?.userData.retone();
    if (now || heardRain !== world.look.rain) { heardRain = world.look.rain; weatherSound(); }
    if (roadWas !== track.road) { roadWas = track.road; if (inTraffic() && raceHeard()) hud.setChain(chain, bestChain()); } // the best is kept for every road
  }
  if (now || lightsWere !== world.headlights) applyHeadlights();
}
let lightsWere = false, wetWas = false, heardRain = -1, roadWas = '';
/** Set by an online room (js/net/protocol.js welcome); null outside a room. */
let roomConditions = null;

/** Reverb surroundings per track (audio.setEnvironment). The pass runs between rock faces. */
const SOUND_ENVIRONMENT = { 'proving-ground': 'open', 'redline-circuit': 'stands', 'kurogane-pass': 'rock', 'hagane-harbor': 'open' };

/** Build (or take from the cache) and show a track. Disposes the old world. force: rebuild the same track. */
const loadTrack = (id, force) => atOnce(trackSteps(id, force));
/** A track is being built in steps: nothing may be drawn or driven, and no second one started. */
let building = null;
/** The same without holding the page. say: gets what is being built. */
async function buildInSteps(id, force, say) {
  while (building) await building.catch(() => {});
  building = inSteps(trackSteps(id, force), { say });
  try { return await building; } finally { building = null; }
}
function* trackSteps(id, force = false) {
  const def = defOf(id);
  if (track?.def?.id === def.id && world && !force) return track;
  world?.dispose();
  world = null;
  rain?.dispose();
  rain = storm = null;
  track = trackCache.get(def.id) ?? (yield* buildTrackSteps(def));
  trackCache.set(def.id, track);
  worldTier = save.get().graphics;
  if (track.def.place === 'expressway') alpsReady(worldTier === 'low' ? 512 : 1024, 8000, worldTier === 'low' || worldTier === 'medium' ? 2 : 8); // in the background, surfacesReady() waits for it
  const c = conditionsOf(def.id);
  // The cached track keeps its road state between runs: set it on every load, from the same conditions as the world.
  track.setRoad(roadOf(c.weather), hasPuddles(c.weather));
  world = yield* worldSteps(scene, track, { quality: worldTier, ...c });
  camera.far = world.far; camera.updateProjectionMatrix();
  const look = world.look;
  if (world.day) track.setWater(world.day.weather.water);
  if (look.rain > 0 || world.day) {
    tintRain();
    rain = createRain(scene, { tier: worldTier, groundAt: world.rainAt ?? track.heightAt, roof: world.roof });
    rain.setColor(rainTint);
  }
  leaves?.dispose();
  leaves = def.kind === 'pass' ? createLeaves(scene, { tier: worldTier, track, groundAt: track.heightAt }) : null;
  wetWas = look.wet > 0; heardRain = -1; roadWas = track.road;
  post?.setWet(wetWas);
  surroundings?.dispose();
  surroundings = createCarCube(renderer, tierSettings(worldTier).carCube);
  mirrors?.dispose();
  mirrors = createMirrors(renderer, tierSettings(worldTier).mirror);
  if (game.view) showMirrors(game.view.group, game.viewMode === 'cockpit' ? mirrors : null);
  weatherSound();
  if (look.lightning || world.day) {
    let hit = false; // a strike into the city is near: its thunder comes at once
    storm = createStorm({ onFlash: (p, rnd) => { hit = !!world?.flash(p, null, rnd); }, onThunder: (p, delay) => { if (raceHeard()) audio.thunder?.(hit ? 1.2 : p, hit ? 1.1 : delay); } });
  }
  shareShadowDepth(scene);
  post?.setGrade(world.look.grade);
  post?.setSun(world.look.sunDir, world.look.sky.disc);
  post?.setAir(world);
  audio.setEnvironment(SOUND_ENVIRONMENT[def.id] ?? 'open', !!world.tunnels);
  audio.setNature(world.nature);
  race = createRace(track);
  loadTraffic();
  zones = trackZones(track);
  zoneJudge = createZoneJudge(track, zones);
  zoneMarks?.dispose();
  zoneMarks = createZoneMarks(scene, track, zones);
  hud?.setTrack(track, { record: save.best(def.id, game.config.mode, classOf(), roadNow())?.time ?? null, zones, road: roadNow() });
  fx.clear();
  applyHeadlights();
  game.finished = false;
  if (cars[0]) {
    resetCar(cars[0], track.spawn);
    drift.reset();
    clearMotion();
    if (game.state === 'attract' || game.state === 'result') driveBackground();
  }
  return track;
}

/**
 * Hand the car to the autopilot (title background, roll-out after the finish). It always drives in
 * Arcade: in Sim it spins and hits walls, which is no show. The player's saved mode stays as it is.
 */
function driveBackground(options) {
  if (!cars[0]) return;
  if (!game.film && game.state !== 'result') { standBackground(); return; }
  leaveCompany();
  setMode(cars[0], 'arcade');
  setMode(pose.car, 'arcade');
  attract.setup(track, cars[0], { ...game.config, mode: 'arcade' }, options);
}

/** Main menu: the chosen car stands at the start, turned a little across the road; js/main.js menuScene() says what else is there. */
const PARK_TURN = -0.5;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
function standBackground(still = false) {
  const friends = game.scene === 'online', cabin = game.scene === 'settings';
  const start = track.spawn, onRoad = isOnRoad(track, start.pos), spot = friends ? ownPlace(track, start, onRoad) : start;
  resetCar(cars[0], { pos: spot.pos, yaw: friends ? spot.yaw : spot.yaw + PARK_TURN });
  attract.park(track, cars[0], friends ? 'online' : 'drive', spot.view, still || calm.matches);
  clearMotion();
  showView(cabin ? 'cockpit' : 'chase');
  if (cabin) fromTheSeat(() => chase.snap(shownCar(), track));
  if (friends) {
    company ??= createCompany(scene, { glow: carGlow });
    company.enter({ track, start, onRoad, carId: cars[0].spec.id, lights: !!world.headlights, still });
  } else leaveCompany();
}
// Another track, time or weather than the loaded one: its picture at once, with the real car in it (js/menu/plate.js). The world
// itself is built on Drive only, so choosing never waits.
const plate = createPlate(scene, renderer, { still: calm.matches });
const sameConditions = (a, b) => a.time === b.time && a.weather === b.weather;
/** Track, time and weather of the next run: the room's, or the player's own choice. */
function chosenPlace() {
  const r = onlineHooks.room(), trackId = r?.track ?? menu.picked.trackId;
  return { trackId, c: r?.time && r.weather ? { time: r.time, weather: r.weather } : save.conditions(trackId) };
}
/** The chosen run is not the loaded world: key of its picture, else null. */
function otherPlace() {
  const { trackId, c } = chosenPlace();
  return trackId === track.def.id && world && sameConditions(c, world.conditions) ? null : plateKey(trackId, c);
}
/** Before the car of the main menu is drawn: which picture belongs to the choice? */
function plateFrame(dt) {
  const key = game.scene === 'drive' && !game.film && !stage.on ? otherPlace() : null;
  if (key !== plate.wanted) plate.want(key && plate.has(key) === false ? null : key);
  const was = plate.on;
  if (plate.update(dt) || was !== plate.on) game.view.setHeadlights(plate.on ? plate.note.lights : !!world.headlights);
}
/** The pictures next to the choice, so that a step shows at once. */
function preparePlates() {
  const { trackId, c } = chosenPlace();
  plate.prepare([...plateNeighbours(trackId, c, TRACK_DEFS.map((d) => d.id), (id) => save.conditions(id)), plateKey(trackId, c)]);
}
/** The player's camera, but in the driver's seat. */
function fromTheSeat(fn) { const mode = chase.mode; chase.mode = 'cockpit'; fn(); chase.mode = mode; }
function leaveCompany() { if (company?.shown) { company.leave(); audio.stopOthers(); } }
/** The other cars of the main menu's Online picture, js/menu/company.js. */
let company = null;

/** An expressway comes with traffic, new in every run (js/game/traffic.js). */
function loadTraffic() {
  traffic?.view.dispose();
  const works = track.def.lanes ? createRoadEvents(track) : null;
  traffic = works ? { works, sim: createTraffic(track, { works }), view: createTrafficView(scene, track, world.tunnels?.tubes, world.tunnels?.noise), oncoming: createOncoming(track), lists: [[], []], movers: new Map() } : null;
  if (traffic) traffic.lists = [traffic.sim.list, traffic.oncoming.list, world.parked ?? []];
}
/** Drifts and close passes in a row among the traffic, js/game/chain.js. */
const chain = createChain();
/** Is the player among the traffic? Not in a room without it and not behind the menu. */
const inTraffic = () => !!traffic && (online.active ? !!traffic.sim.room : game.traffic !== 'none') && game.state !== 'attract' && game.state !== 'result';

function applyHeadlights() {
  const on = lightsWere = !!world?.headlights;
  traffic?.view.setHeadlights(on);
  if (typeof game.view?.setHeadlights === 'function') game.view.setHeadlights(on || intro.on);
  game.view?.setBeamShadow(on || world?.day ? tierSettings(worldTier).beamShadow : 0); // set before the warm-up: it changes the shaders
}

const game = {
  state: 'attract',
  film: true,                  // behind the title the car drives, behind the main menu it stands
  scene: 'drive',              // main menu: 'drive', 'online' (others come), 'garage' (the hall) or 'settings' (in the seat)
  config: { trackId: defOf(saved.trackId).id, carId: CAR_SPECS[saved.carId] ? saved.carId : 'kaido86', mode: saved.mode, manual: saved.manual },
  view: null, acc: 0, shift: 0,
  traffic: 'medium',           // how much traffic a run alone has, if the track has any (setup row Traffic)
  finished: false, finishTimer: 0, lapSum: 0, result: null,
};
const views = new Map(); // car views by id; only the current one is visible
const warmed = new Set(); // cars whose programs warmUp() has compiled for a run
/** Exhaust pops of the driven car (flame + bang) and the nitro envelope (distortion + nitro sounds). */
let backfire = null;
const nitroFx = createNitro();

const armsReady = loadArms(); // awaited before the first car is built
loadPhotos(); // in the background; the pass uses them (js/world/photos.js)
await buildInSteps(game.config.trackId);
hud = createHud(ui, track, { zones });
const finish = createFinish(), finishWipe = createWipe();
hud.add(finish.el);
hud.setRecord(save.best(track.def.id, game.config.mode, classOf(), roadNow())?.time ?? null);

// The screen shows the car between the last two physics steps, so motion is smooth at any refresh rate.
const pose = { before: [], after: [], blend: [], car: null };
function poseBeforeStep() { packFrame(cars[0], pose.before); }
/** The car as drawn this frame: blended by the time left in the accumulator. */
function shownCar() {
  const car = cars[0];
  packFrame(car, pose.after);
  lerpFrame(pose.before, pose.after, game.acc / DT, pose.blend);
  applyFrame(pose.car, pose.blend);
  const w = pose.car.angVel, a = car.angVel;
  w.x = a.x; w.y = a.y; w.z = a.z;
  pose.car.slipAngle = car.slipAngle;
  return pose.car;
}

/** Car view for a car id: built once, then shown and hidden. Wears the car's garage build. */
function useView(carId) {
  for (const [id, v] of views) if (id !== carId) v.setVisible(false);
  let v = views.get(carId);
  if (v) v.setLook(buildOf(carId), specOf(carId));
  else {
    v = createCarView(scene, specOf(carId), { build: buildOf(carId) });
    applySurroundings(v.group); // before anything of the car compiles
    v.setOnWipe((sweep) => audio.wipe(sweep));
    shareShadowDepth(v.group);
    views.set(carId, v);
    v.setVisible(true);
    v.compile(renderer, camera); // flame shaders now, not at the first nitro
  }
  v.setVisible(true);
  return v;
}

/** Camera view on the car model and the matching listener position (cockpit sound inside). */
function showView(mode) {
  game.view.setView(mode);
  showMirrors(game.view.group, mode === 'cockpit' ? mirrors : null);
  game.viewMode = mode;
  audio.setView(mode === 'cockpit' ? 'cockpit' : 'outside');
}

/**
 * Put the configured car at the spawn and clear everything left over from the last run.
 * stay: { pos, yaw } puts it there instead, in the middle of the run: way, time and boost go on.
 */
function setupCar(config, stay = null) {
  const spot = stay ?? track.spawn;
  game.config = { ...game.config, ...config };
  const spec = specOf(game.config.carId);
  game.view = useView(spec.id);
  chase.eye = game.view.eye;
  if (backfire?.spec !== spec) backfire = { spec, ...createBackfire(spec) };
  if (cars[0]?.spec !== spec) {
    cars[0] = createCar(spec, game.config.mode, spot);
    pose.car = createCar(spec, game.config.mode, spot); // drawing copy, never simulated
  } else {
    setMode(cars[0], game.config.mode);
    setMode(pose.car, game.config.mode);
    resetCar(cars[0], spot);
  }
  inputs[0].manual = !!game.config.manual;
  applyHeadlights();
  online.remotes?.setHeadlights(!!world.headlights);
  signals.reset();
  closeWindows();
  drift.reset(!!stay);
  if (!stay) race.reset();
  zoneJudge?.reset();
  game.finished = false;
  game.finishTimer = 0; finish.clear();
  game.lapSum = 0;
  clearMotion();
}

// --- ghost: the best whole run of this track, mode and class drives along (docs/superpowers/specs/2026-12-18-ghost-design.md)
const ghost = {
  recorder: createRecorder(),
  player: null,                // createGhostPlayer of the loaded ghost, or null
  view: null, viewKey: '',     // ghost car view, kept while the same car and look are needed
  car: null,                   // dummy car the player writes into (never simulated)
  frame: new Array(FRAME_SIZE),
  split: 0,                    // index of the next race event to compare with the ghost
  ready: true,                 // false while a new ghost car's shaders compile: it stays hidden until then
};

/** Load the ghost for the run that starts now (or none), and start recording this run. */
function setupGhost() {
  ghost.recorder.reset();
  ghost.split = 0;
  ghost.player = null;
  const cls = classOf();
  const road = roadNow();
  if (traffic) { race.laps = Infinity; ghost.view?.setVisible(false); return; } // endless, and no clock: the traffic is never the same
  const best = save.best(track.def.id, game.config.mode, cls, road);
  const data = save.get().ghost !== false && best ? decodeGhost(save.ghost(track.def.id, game.config.mode, cls, road)) : null;
  // Only the ghost of the saved record: an older one (other layout, lost save) is ignored.
  if (!data || Math.abs(data.time - best.time) > 0.001) { ghost.view?.setVisible(false); return; }
  const id = CAR_SPECS[data.carId] ? data.carId : 'kaido86';
  const spec = buildSpec(id, data.build) ?? CAR_SPECS[id];
  const key = `${id}|${JSON.stringify(data.build ?? null)}`;
  if (ghost.viewKey !== key) {
    const same = ghost.view && ghost.viewKey.split('|')[0] === id;
    if (same) ghost.view.setLook(data.build);
    else {
      ghost.view?.dispose();
      ghost.view = createGhostView(scene, spec, data.build);
      ghost.car = null;
    }
    ghost.viewKey = key;
    // A ghost car seen for the first time brings its own materials: compile them now, in parallel where the
    // driver can, so its first appearance does not. It starts beside the player, faded out, anyway.
    ghost.view.setVisible(true);
    ghost.view.group.visible = true;
    ghost.ready = false;
    let compiling = null;
    try { compiling = post ? post.compileScene(scene, camera) : renderer.compileAsync(scene, camera); } catch { /* the first frame compiles */ }
    const view = ghost.view;
    Promise.resolve(compiling).catch(() => {}).then(() => { if (ghost.view === view) ghost.ready = true; });
  }
  if (ghost.car?.spec !== spec) ghost.car = createCar(spec, game.config.mode, track.spawn);
  // Wheels at their static compression, so the ghost sits at the same height as a parked car.
  const compression = spec.staticLoad?.map((l, i) => l / spec.springK[i] / spec.travel);
  ghost.player = createGhostPlayer(data, { wheelRadius: spec.wheelRadius, ...(compression && { compression }) });
  ghost.view.setVisible(true);
}

/** Draw the ghost at the current race time (run and pause only). */
function updateGhost(dt) {
  if (!ghost.view) return;
  const on = !!ghost.player && ghost.ready && (game.state === 'run' || game.state === 'paused' || game.state === 'held');
  ghost.view.setVisible(on);
  if (!on) return;
  ghost.player.frame(race.totalTime, ghost.frame);
  applyFrame(ghost.car, ghost.frame);
  ghost.view.update(ghost.car, dt, camera.position);
}

/** A race event of the player: record its time, and give it the gap to the ghost's same event. */
function ghostSplit(e, time) {
  ghost.recorder.event(time);
  const splits = ghost.player?.splits;
  if (splits && ghost.split < splits.length) e.ghostGap = time - splits[ghost.split];
  ghost.split++;
}

/** Every run begins at the chosen time and weather. */
function startDay() {
  if (!world.day) return;
  world.day.clock = online.clock; world.day.special.on = online.clock ? true : !roomConditions; world.day.running = online.clock ? true : !roomConditions && save.get().dayRuns !== false; world.day.start(); followDay(0, true);
}

/** What the radio does, as a line on the HUD. title null: no song could be loaded. */
function radioNotice(title = audio.radio.title) {
  const { on, station } = audio.radio;
  if (!on) hud.notice('Radio off');
  else hud.notice(station, title === null ? 'No signal' : save.get().music === 0 ? 'Music volume is 0 in the settings' : title);
}

function radioKeys(controls) {
  if (!controls.radio && !controls.song) return;
  if (controls.song) audio.nextSong();
  audio.setRadio(controls.song || !audio.radio.on);
  save.set({ radio: audio.radio.on });
  radioNotice();
}

/** The front side windows (js/car/doorWindows.js). The sound follows them: the more they are open, the more gets in. */
function windowStep(controls) {
  const w = game.view.windows;
  if (controls.window) w.press();
  audio.setWindow(w.open, w.moving);
}
function closeWindows() { game.view?.windows.close(); audio.setWindow(0, 0); }

/** Turn signals and headlight flash of the own car (js/car/signals.js). LB and RB belong to the gears when they are shifted by hand. */
const signals = createSignals();
const roadHeight = (x, z) => track.heightAt(x, z);
function signalStep(controls, dt) {
  const side = controls.signal ?? (game.config.manual ? null : controls.bumper);
  if (side) signals.press(side);
  signals.update(cars[0].yaw, !!controls.flash && !pump.spot, dt); // D-pad down opens the choice at a pump
  if (signals.lamps.tick) audio.sfx('relay', signals.lamps.tick > 0 ? 1 : 0);
}

/** The run begins in the dark (js/fx/intro.js): the car stands, its lights are on, and the camera is outside whatever the player's view is. */
let viewAfter = null; // the player's view, when it is one from inside the car
let introHeard = true; // its sound has begun
function beginIntro() {
  const inside = chase.mode === 'cockpit' || chase.mode === 'hood';
  viewAfter = inside ? chase.mode : null;
  if (inside) chase.mode = 'chase';
  chase.snap(cars[0], track);
  introHeard = false;
  intro.start(game.view, LAMPS[cars[0].spec.id] ?? LAMPS.kaido86, { inside, calm: calm.matches, paint: PAINTS[buildOf(cars[0].spec.id).paint]?.hex });
  game.view.setHeadlights(true);
}
/** over: by itself; else because something else begins. */
function endIntro(over = false) {
  if (!intro.on) { intro.stop(); return; }
  intro.stop(over);
  audio.stopIntro();
  if (viewAfter) { chase.mode = viewAfter; viewAfter = null; }
  game.view.setHeadlights(!!world.headlights);
  if (!over) return;
  showView(chase.mode);
  chase.snap(cars[0], track);
  bodies.release();
  hud.setVisible(true, true);
  audio.stopMusic(); // now the radio
  if (online.net?.race && !roomRace.on) hud.notice('Race running', 'You are in the next one'); // said in the dark before
}
/** A race of the room that is about to count down ends it early: everyone starts in step. */
const raceCalls = () => roomRace.on && online.net.race.go - online.net.serverNow() <= 3000;

/** Start a race with this setup on the loaded track. */
function startRun(config) {
  endIntro();
  game.traffic = save.get().traffic;
  leaveCompany();
  clearStage();
  startDay();
  setupCar(config);
  hud.setRecord(save.best(track.def.id, game.config.mode, classOf(), roadNow())?.time ?? null);
  game.parts = audioParts(buildOf(cars[0].spec.id)); // kept for restarts: the run's parts, not later edits
  setupGhost();
  traffic?.oncoming.draw(online.clock ? seeded(online.clock.seed ^ 0x2545f491) : Math.random);
  traffic?.works.reset(cars[0].pos.x, cars[0].pos.z);
  traffic?.sim.setLevel(game.traffic);
  traffic?.sim.reset(cars[0].pos.x, cars[0].pos.z);
  hud.setSession(!!traffic || online.active); // endless laps
  chain.reset();
  hud.setChain(traffic && game.traffic !== 'none' ? chain : null, bestChain());
  audio.startEngine(cars[0].spec, game.parts);
}

// --- fuel stop: stand at a pump of the traffic mode and go on with another car (js/game/pumpStop.js)
const pump = createPumpStop(Object.keys(CAR_SPECS));
const pumpPanel = createPumpPanel(Object.values(CAR_SPECS), {
  specOf, paintOf: (id) => PAINTS[buildOf(id).paint]?.hex ?? null,
  onPick(id) { if (pump.open) switchCar(id); },
});
hud.add(pumpPanel.prompt, pumpPanel.panel);

function closePump() { pump.close(); pumpPanel.close(); }

/** Once per frame while driving. @returns {boolean} the choice is open: the car stands still and the keys belong to it */
function pumpStep(controls, dt) {
  if (!traffic || roomRace.on || !(inTraffic() || online.active || game.state === 'run')) { if (pump.spot) { pump.reset(); pumpPanel.close(); pumpPanel.hint(null); } return false; }
  const was = pump.open, pad = input.device === 'gamepad';
  pump.update(track, cars[0], dt);
  if (was && !pump.open) pumpPanel.close(); // pushed away from the pump
  if (!pump.open) {
    if (controls.use && pump.show(cars[0].spec.id)) { pumpPanel.open(pump.spot, cars[0].spec.id, pad); pumpPanel.select(pump.chosen); audio.sfx('click'); }
  } else if (controls.back || controls.pause) closePump();
  else if (controls.accept) switchCar(pump.chosen);
  else if (controls.choose) { pump.move(controls.choose); pumpPanel.select(pump.chosen); audio.sfx('click'); }
  pumpPanel.hint(pump.open ? null : pump.spot, pump.ready, pad);
  return pump.open || game.state !== 'run' || was;
}

/** Go on with another car, at the pump the old one stands at. The run stays: way and time go on, the chain is banked with the old car. */
async function switchCar(carId) {
  const { spot } = pump;
  closePump(); pumpPanel.hint(null); pump.reset();
  if (!spot || game.state !== 'run' || carId === cars[0].spec.id) return;
  chainEvent(chain.finish());
  const p = stationAt(track, spot.station, spot.u, spot.l), stay = { pos: { x: p.x, y: track.heightAt(p.x, p.z), z: p.z }, yaw: p.yaw + (spot.back ? Math.PI : 0) }, fresh = !warmed.has(carId);
  audio.stopEngine();
  game.state = 'loading';
  try {
    if (fresh) { menu.loading(`Fetching the ${CAR_SPECS[carId].name}`); await frames(); }
    if (game.state !== 'loading') { menu.loading(null); return; } // the room was lost meanwhile
    setupCar({ carId }, roomRace.on ? roomRace.spot : stay);
    if (online.active) online.net?.sendCar(carId, buildOf(carId));
    save.set({ carId });
    menu.setCar(carId);
    game.parts = audioParts(buildOf(cars[0].spec.id));
    hud.setChain(chain, bestChain());
    if (fresh) await warmUp();
  } catch (e) { console.error('DRIFTLINE: car switch failed', e); } // the run goes on with whatever stands there
  menu.loading(null);
  if (game.state !== 'loading') return; // the room was lost meanwhile
  audio.startEngine(cars[0].spec, game.parts);
  toRun();
  hud.notice(CAR_SPECS[carId].name, 'Ready to go');
  if (document.hidden || !document.hasFocus()) pause();
}

const bestChain = () => (online.active ? online.bestChain : save.bestChain(track.def.id, game.config.mode, classOf(), roadNow(), game.traffic)?.total ?? 0);
/** What the chain just did: message and sound; a banked one is offered as the best. */
function chainEvent(e) {
  if (!e) return;
  if (e.type === 'bank' && online.active) { // in a room it counts for the list, not as a record
    online.chainPoints += e.total;
    if (e.total > online.bestChain) { online.bestChain = e.total; hud.setChain(chain, bestChain()); }
  } else if (e.type === 'bank') {
    e.record = save.recordChain(track.def.id, game.config.mode, e.total, cars[0].spec.id, classOf(), roadNow(), game.traffic);
    if (e.record) hud.setChain(chain, bestChain());
  }
  hud.onChainEvent(e);
  if (e.type === 'pass') audio.sfx('close', Math.min(1, 0.45 + e.points / 400));
  else audio.sfx(e.record ? 'lap' : e.type === 'bank' ? 'bank' : 'lost');
}

/** After any teleport: no smoke, no skid strip, no camera swing, no leftover time. */
function clearMotion() {
  fx.clear();
  leaves?.reset();
  bodies.release();            // put next to or into another car: no contact until they are apart
  hud?.clear();
  chase.snap(cars[0], track);
  // Title and result film the car from outside, whatever the player's camera is.
  if (game.view) showView(game.state === 'attract' || game.state === 'result' ? 'chase' : chase.mode);
  game.view?.resetFx();
  backfire?.reset();
  nitroFx.reset();
  game.nitro = 0;
  game.acc = 0;
  game.shift = 0;
  poseBeforeStep();
}

function respawn() {
  zoneJudge?.cancel(); // a pass interrupted by a reset gets no grade
  online.again = 0;
  resetCar(cars[0], race.respawn(roomRace.on ? roomRace.spot : undefined));
  drift.reset(true);           // keeps the boost bar, drops the running drift
  traffic?.sim.makeRoom(cars[0].pos.x, cars[0].pos.z);
  clearMotion();
  if (traffic) chainEvent(chain.drop());
}

function restart() {
  endIntro();
  if (roomRace.on) { respawn(); return; } // a race goes on: back to the last checkpoint
  if (traffic) { chainEvent(chain.finish()); chain.reset(); } // what was driven counts
  startDay();
  closeWindows();
  resetCar(cars[0], track.spawn);
  drift.reset();
  race.reset(true);             // the best lap stays as the time to beat
  zoneJudge?.reset();
  game.finished = false;
  game.finishTimer = 0; finish.clear();
  game.lapSum = 0;
  setupGhost();                 // fresh recording, split count from 0, and the ghost of a record just set
  if (online.active) { ghost.player = null; ghost.view?.setVisible(false); } // no ghost in a room
  traffic?.works.reset(cars[0].pos.x, cars[0].pos.z);
  traffic?.sim.reset(cars[0].pos.x, cars[0].pos.z);
  online.again = 0;
  clearMotion();
}

// --- online room: free drift session (docs/superpowers/specs/2026-12-18-online-rooms-design.md) -----------
const PASS_AGAIN = 2.5;        // s after the finish of a pass before the car is back at its start
const LIST_EVERY = 0.25;       // s between player list updates
/** Name tags of the other cars, over the canvas. */
const tagLayer = document.createElement('div');
tagLayer.className = 'net-tags';
canvas.after(tagLayer);
const online = {
  net: null, remotes: null, tandem: null, active: false,
  /** What the world of the room goes by: { seed, age() s }, js/world/expressway/day.js; null outside a room and on a server without it. */
  clock: null,
  /** The setup this run was started with (net.turn), and the count shown before the change to the next one. */
  turn: 0, count: '',
  link: '', setupTimer: 0, carTimer: 0, // the link for friends; changes on their way to the others (onlineHooks)
  /** Banked chains among the traffic: their sum, and the best one. */
  chainPoints: 0, bestChain: 0,
  zonePoints: 0, tandemPoints: 0, grades: { S: 0, A: 0, B: 0, C: 0 }, lastGrade: null,
  others: [], frame: new Array(FRAME_SIZE), listTimer: 0, again: 0, hits: 0, board: false, tab: false, since: 0,
  /** Zone grade counts of the other players, by id. */
  counts: new Map(),
};
const INTRO_FREE = 6; // m around the own car that are empty in its intro: others may stand at the same start
/** What js/net/remote.js reads: the players, at the tracked poses. */
const roomPlayers = { id: null, players: null, frameAt: (id, out) => bodies.frameAt(id, out) && !(intro.on && Math.hypot(out[0] - cars[0].pos.x, out[2] - cars[0].pos.z) < INTRO_FREE), of: (id) => bodies.of(id) };
function roomView(net) { roomPlayers.id = net.id; roomPlayers.players = net.players; return roomPlayers; }
/**
 * Race in the room (docs/superpowers/specs/2026-12-19-online-race-design.md). net.race is the server's side of it.
 * on: the own car is racing. spot: its grid spot. scoreAt: session score at the start. table: result rows on screen.
 */
const roomRace = { on: false, launched: false, spot: null, slot: 0, scoreAt: 0, names: new Map(), count: '', table: false, hide: 0 };
const RESULT_TIME = 15; // s the final table stays
/** Race time in s at the end of the running step: the server's clock, so it is the same for everyone. */
const raceClock = () => (online.net.serverNow() - online.net.race.go) / 1000 - game.acc;
const sessionScore = () => Math.round(online.zonePoints + online.tandemPoints + online.chainPoints);

/** The room link for a friend: on localhost the server's Wi-Fi address, else this page. */
async function roomLink(code) {
  let base = location.origin + location.pathname;
  if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) {
    try {
      const info = await (await fetch('/net/info', { cache: 'no-store' })).json();
      // Home Wi-Fi addresses first: virtual adapters (WSL, Hyper-V) list 172.x addresses friends cannot reach.
      const lan = (Array.isArray(info?.lan) ? info.lan : []).filter((u) => typeof u === 'string' && /^http:\/\/[\d.]+:\d+$/.test(u));
      const pick = lan.find((u) => u.startsWith('http://192.168.')) ?? lan.find((u) => u.startsWith('http://10.')) ?? lan[0];
      if (pick) base = pick + location.pathname;
    } catch { /* no LAN info: the page's own address */ }
  }
  return `${base}?room=${code}`;
}

/**
 * A connected client, made once per room. Its events keep the HUD and the other cars in step.
 * @param {string} url the room's address: a connection belongs to one room and is never used for another
 */
async function connectNet(url) {
  online.net?.leave();
  const net = createNetClient({ url });
  await net.connect();
  online.net = net;
  const sync = () => online.remotes?.sync(net.players, net.id);
  for (const type of ['joined', 'left', 'host', 'car', 'setup', 'drive', 'park', 'grid', 'over']) net.on(type, (e) => { if (online.net === net && (!online.active || game.state === 'paused')) menu.roomNews({ type: e?.id === net.id ? 'me' : type, name: e?.name ?? net.players.get(e?.id)?.name ?? '', id: e?.id }); });
  net.on('joined', (p) => { sync(); if (online.active) hud.notice(`${p.name} joined`, net.host === net.id && !net.race ? 'Esc, then Start race' : ''); });
  net.on('left', (e) => {
    const name = net.players.get(e.id)?.name ?? e.name;
    online.counts.delete(e.id);
    sync();
    if (online.active && name) hud.notice(`${name} left`, '');
  });
  net.on('car', sync);
  net.on('park', (p) => { if (online.active && p.id !== net.id) hud.notice(`${p.name} is back in the room`, ''); });
  net.on('setup', () => {
    if (!online.active || net.turn === online.turn) return;
    hud.notice(`Next: ${defOf(net.track).name}`, `${TIME_NAMES[net.time]}, ${WEATHER_NAMES[net.weather].toLowerCase()}. Everyone changes together.`);
  });
  for (const type of ['left', 'park']) net.on(type, () => { if (online.net === net && net.draft && !othersDrive()) sendSetup(); }); // nobody has to be taken along any more
  net.on('traffic', (m) => { if (online.active && online.net === net) traffic?.sim.room?.take(m.rows, m.late); });
  net.on('works', (m) => { if (online.active && online.net === net) traffic?.works.room?.take(m.rows, m.late, m.id); });
  net.on('grid', () => { if (online.active) toGrid(); });
  net.on('result', (e) => {
    if (!online.active) return;
    if (e.id === net.id || roomRace.table) showTable();
    else hud.notice(`${roomRace.names.get(e.id) ?? '?'} finished`, formatCentis(toCentis(e.time)));
  });
  net.on('over', (results) => { if (online.active) raceOver(results); });
  net.on('zone', (e) => {
    const c = online.counts.get(e.id) ?? { S: 0, A: 0, B: 0, C: 0 };
    if (e.grade in c) c[e.grade]++;
    online.counts.set(e.id, c);
  });
  net.on('close', (e) => {
    if (online.net !== net) return;
    online.net = null;
    if (e.left) return; // on purpose
    if (online.active || menu.screen) roomLost(); // while a track loads, loadRun() sees it
  });
  return net;
}

/** Does anyone else in the room drive, or is on the way? */
const othersDrive = () => !!online.net && [...online.net.players.values()].some((p) => p.drives && p.id !== online.net.id);

/** The room's connection is gone: back to the online screen with a message. */
function roomLost(error = 'Connection to the room was lost') {
  leaveRoom();
  game.attractReady = false;
  menu.showHome();
  menu.showOnline?.({ error });
}

/** Into the room's session on its track: endless laps, zone grades and tandem points for everyone to see. */
function enterSession() {
  const net = online.net;
  online.active = true;
  online.zonePoints = online.tandemPoints = online.chainPoints = online.bestChain = 0;
  online.grades = { S: 0, A: 0, B: 0, C: 0 };
  online.lastGrade = null;
  online.again = 0;
  online.since = 0;
  online.hits = 0;
  online.listTimer = 0;
  if (track.closed !== false) race.laps = Infinity; // a circuit never finishes; a pass starts again after its end
  ghost.player = null;                                // no ghost and no recording in a session
  ghost.view?.setVisible(false);
  online.tandem = createTandem(track);
  online.remotes ??= createRemoteCars(scene, tagLayer, { glow: carGlow });
  online.remotes.setHeadlights(!!world.headlights);
  online.remotes.sync(net.players, net.id);
  hud.setSession?.(true);
  shareTraffic(net);
  chain.reset();
  hud.setChain(traffic?.sim.room ? chain : null, 0);
  hud.setRoom?.({ code: net.code, players: net.players.size, max: MAX_PLAYERS });
  net.sendCar(cars[0].spec.id, buildOf(cars[0].spec.id));
  net.sendDrive(true); // on the grid of the next race, even if it is paused right now
  if (net.race) toGrid(); // came in during a race
}

/** The traffic of the room, if it has any: everyone drives a part of it (js/game/trafficShare.js). */
function shareTraffic(net) {
  if (!traffic) return;
  const { sim, works } = traffic, o = online.clock && net.traffic !== 'none' ? { me: net.id, seed: net.seed, age: online.clock.age } : null;
  sim.setLevel(net.traffic);
  sim.join(o);
  bodies.update(net, 0);
  sim.room?.meet(drivers(net), net.players.size - 1);
  works.join(o && { ...o, share: sim.room }); // no traffic, no road events
  if (o) works.reset(cars[0].pos.x, cars[0].pos.z);
  traffic.sim.reset(cars[0].pos.x, cars[0].pos.z);
}
/** The other cars as the traffic sees them. */
const drivers = (net) => bodies.list.map((b) => ({ id: b.id, car: b.car, spec: b.spec, late: net.lateOf(b.id), carries: !!net.players.get(b.id)?.carries }));

/** The host started a race: the own car goes to its grid spot, if it is in. */
function toGrid() {
  const net = online.net, { slots } = net.race, rr = roomRace;
  rr.names = new Map(slots.map((id) => [id, net.players.get(id)?.name ?? '?']));
  // The traffic leaves the grid alone, also for who only watches.
  if (traffic?.sim.room) { const p = gridSpot(track, 0, slots.length).pos; traffic.sim.room.hold({ at: track.project(p.x, p.z).dist, ...GRID_FREE, until: (net.race.go - net.born) / 1000 + GRID_FREE.after }); }
  rr.on = isRacing(net.race, net.id);
  rr.launched = false;
  rr.table = false;
  hud.setResult(null);
  if (!rr.on) { hud.notice('Race running', 'You are in the next one'); return; }
  rr.slot = slots.indexOf(net.id);
  rr.spot = gridSpot(track, rr.slot, slots.length);
  if (traffic) { chainEvent(chain.finish()); chain.reset(); } // what was driven before does not count in the race
  rr.scoreAt = sessionScore();
  online.again = 0;
  setBoard(false);
  zoneJudge?.cancel();
  drift.reset();
  race.reset();
  race.laps = lapsOf();
  resetCar(cars[0], rr.spot);
  traffic?.sim.makeRoom(cars[0].pos.x, cars[0].pos.z);
  clearMotion();
  hud.setSession(false);
  hud.setPlace({ place: rr.slot + 1, of: slots.length });
  redraw = true;
  if (game.state === 'paused' && document.hasFocus()) { menu.hide(); toRun(); }
}

/** The own race is over, finished or not: free driving again. */
function leaveRace() {
  roomRace.on = false;
  hud.setPlace(null);
  hud.setSession(true);
  if (track.closed === false) return;        // a pass: its finish brings the car back to the start
  if (race.finished) race.reset(true);
  race.laps = Infinity;
}

/** Over the line: time and drift points go to the server, which answers with 'result'. */
function finishRoomRace(e) {
  if (traffic) chainEvent(chain.finish()); // a chain that still runs counts
  hud.clear();
  finish.show(formatCentis(toCentis(e.time)));
  setTimeout(() => { if (online.active) finish.clear(); }, FINISH_TIME * 1000);
  audio.sfx('lap');
  online.net?.sendFinish(e.time, sessionScore() - roomRace.scoreAt);
  leaveRace();
  if (track.closed === false) online.again = PASS_AGAIN;
}

/** The result so far, after the own finish. */
function showTable() {
  const net = online.net;
  if (!net?.race) return;
  roomRace.table = true;
  roomRace.hide = 0;
  hud.setResult(standings(net.race, net.players).map((r) => ({
    name: roomRace.names.get(r.id) ?? '?', time: r.time, score: net.race.done.get(r.id)?.score ?? 0, me: r.id === net.id })), { note: 'Waiting for the others' });
}

/** The server ended the race: the final table, for everyone in the room. */
function raceOver(results) {
  const net = online.net;
  if (roomRace.on) { leaveRace(); hud.notice('Race over', ''); }
  roomRace.table = false;
  roomRace.hide = RESULT_TIME;
  hud.setCount('');
  hud.setResult(results.map((r) => ({ ...r, me: r.id === net.id })), {
    over: true, note: net.host === net.id ? 'Next race: Esc, then Start race' : 'The host can start the next race' });
}

/** Start count, own place, and cars of the other kind made passable. Once per frame. */
function raceFrame(dt) {
  const net = online.net, rr = roomRace;
  const count = rr.on ? countText(net.race.go - net.serverNow()) : '';
  if (count !== rr.count) {
    rr.count = count;
    hud.setCount(count);
    if (count === 'GO') audio.sfx('go'); else if (count.length === 1) audio.sfx('count');
  }
  if (rr.hide > 0 && (rr.hide -= dt) <= 0) hud.setResult(null);
}

/**
 * The host chose another setup for the room: 3, 2, 1, and everyone who drives changes at the same moment by the server's clock.
 * At the end of every frame; a run that is still loading or in the pause comes along too.
 */
function changeFrame() {
  const net = online.net;
  if (!online.active || !net || net.turn === online.turn) return;
  const left = net.toChange, count = left > 3000 ? defOf(net.track).name : left > 0 ? String(Math.ceil(left / 1000)) : '';
  if (count !== online.count) { online.count = count; hud.setCount(count); if (count.length === 1) audio.sfx('count'); }
  if (left <= 0 && (game.state === 'run' || game.state === 'paused')) changeRun();
}
async function changeRun() {
  const paused = game.state === 'paused';
  if (inTraffic()) chainEvent(chain.finish());
  present(0); menu.keepPicture(canvas); // the picture stays while the next world loads
  menu.hide();
  endSession();
  closePump(); pumpPanel.hint(null);
  audio.stopEngine();
  game.state = 'loading';
  menu.loading(defOf(online.net.track).name, 'Loading');
  await runInRoom(paused);
  if (game.state !== 'loading') menu.loading(null);
}

/** Leave the room: the race becomes a normal one again at its next start. */
function leaveRoom() {
  clearTimeout(online.setupTimer); clearTimeout(online.carTimer); online.setupTimer = online.carTimer = 0; online.link = '';
  endSession();
  online.net?.leave();
  online.net = null;
}

/** The run in the room is over, for a while or for good; the room itself stays. */
function endSession() {
  endIntro();
  online.active = false;
  roomConditions = null; // the next solo run uses the player's own choice again
  online.clock = null; if (world?.day) world.day.clock = null;
  traffic?.works.join(null);
  if (traffic?.sim.room) { traffic.sim.join(null); traffic.sim.reset(cars[0].pos.x, cars[0].pos.z); }
  online.remotes?.dispose();
  online.remotes = null;
  Object.assign(roomRace, { on: false, count: '', table: false, hide: 0 });
  hud.setPlace(null);
  hud.setCount('');
  hud.setResult(null);
  bodies.clear();
  audio.stopOthers();
  online.counts.clear();
  setBoard(false);
  hud.setRoom?.(null);
  hud.setSession?.(false);
  if (race) race.laps = track.laps ?? (track.closed !== false ? 3 : 1);
}

function setBoard(on) {
  on = !!on && online.active && game.state === 'run';
  if (on === online.board) return;
  online.board = on;
  hud.showScoreboard?.(on);
}

/** The player list: me and everyone in the room, best score first. */
function sessionPlayers() {
  const net = online.net;
  const me = { id: net.id, name: net.players.get(net.id)?.name ?? save.get().nick ?? 'You', score: sessionScore(),
    grade: online.lastGrade, me: true, tandem: !!online.tandem?.active, grades: online.grades };
  const list = [me];
  for (const p of net.players.values()) {
    if (p.id === net.id) continue;
    list.push({ id: p.id, name: p.name, score: Math.round(p.score ?? 0), grade: p.lastGrade ?? null, me: false,
      tandem: online.tandem?.partner === p.id, grades: online.counts.get(p.id) ?? { S: 0, A: 0, B: 0, C: 0 } });
  }
  list.sort((a, b) => b.score - a.score);
  return net.race ? raceOrder(list) : list;
}

/** The player list during a race: racers in race order with their gap to the own car (or to the leader), then the rest. */
function raceOrder(list) {
  const net = online.net, order = standings(net.race, net.players);
  const at = order.findIndex((r) => r.id === net.id), from = order[roomRace.on && at >= 0 ? at : 0];
  if (roomRace.on && at >= 0) hud.setPlace({ place: at + 1, of: net.race.slots.length });
  const rank = new Map();
  order.forEach((r, i) => rank.set(r.id, { i, info: r.time !== null ? formatCentis(toCentis(r.time)) : r === from ? '' : gapText(r.raced, from.raced) }));
  for (const p of list) p.info = rank.get(p.id)?.info ?? 'Free';
  return list.sort((a, b) => (rank.get(a.id)?.i ?? 99) - (rank.get(b.id)?.i ?? 99));
}

/** Other cars where the tandem rule needs them: positions from the same interpolated frames the views use. */
function sessionOthers() {
  const net = online.net, out = online.others;
  let n = 0;
  for (const p of net.players.values()) {
    if (p.id === net.id || !bodies.frameAt(p.id, online.frame)) continue;
    const o = out[n] ??= { id: '', pos: { x: 0, y: 0, z: 0 }, drifting: false };
    o.id = p.id;
    o.pos.x = online.frame[0]; o.pos.y = online.frame[1]; o.pos.z = online.frame[2];
    o.drifting = net.drifting(p.id);
    n++;
  }
  out.length = n;
  return out;
}

/** Where the player hears from: the camera, moving with the car. */
const ear = { x: 0, y: 0, z: 0, rx: 1, rz: 0, vx: 0, vz: 0 };
function placeEar() {
  const e = camera.matrixWorld.elements, v = cars[0].vel;
  ear.x = e[12]; ear.y = e[13]; ear.z = e[14]; ear.rx = e[0]; ear.rz = e[2]; ear.vx = v.x; ear.vz = v.z;
}

/** The other cars' engines and tires. */
function hearOthers(dt) {
  for (const b of bodies.list) {
    if (b.heardLook !== b.look) { b.heardLook = b.look; b.parts = audioParts(cleanBuild(b.spec.id, b.look)); }
  }
  audio.updateOthers(bodies.list, ear, dt);
}

/** The cars of the main menu's Online picture: heard on the main menu only, from some way behind the camera, so that they stay under the music. */
const menuEar = { x: 0, y: 0, z: 0, rx: 1, rz: 0, vx: 0, vz: 0 }, MENU_BACK = 12;
function hearCompany(dt) {
  if (menu.screen !== 'home' || !(dt > 0)) return;
  const e = camera.matrixWorld.elements;
  menuEar.x = e[12] + e[8] * MENU_BACK; menuEar.y = e[13]; menuEar.z = e[14] + e[10] * MENU_BACK; menuEar.rx = e[0]; menuEar.rz = e[2];
  for (const b of company.cars) b.parts ??= audioParts(b.player.look);
  audio.updateOthers(company.cars, menuEar, dt, true);
}

/** After a fixed step: the traffic moves on. @returns {object|null} the hit of traffic.step */
function trafficStep(car) {
  if (!online.active || traffic.works.room) traffic.works.step(car, traffic.sim.list, DT);
  // Cones and boards fly off: a light knock, no loss.
  if (traffic.works.hits && traffic.works.hitSpeed > 2) audio.sfx('contact', Math.min(0.4, (traffic.works.hitKind === 'sign' ? 0.16 : 0.06) + traffic.works.hitSpeed / 260));
  const hit = traffic.sim.step(car, DT);
  if (!hit) return null;
  audio.sfx(hit.hard ? 'wall' : 'contact', Math.min(1, hit.impact / 11));
  if (hit.impact > 1.5) chase.shake(Math.min(1, hit.impact / 15));
  if (hit.impact > 0.8) fx.sparks(hit.pos, hit.nx, hit.nz, hit.impact * (hit.hard ? 1 : 0.5));
  return hit;
}

/** After a fixed step: contact with the other cars. A touch does not end a drift. */
function contactStep(car) {
  const hit = contact.step(car, bodies.list, game.acc);
  if (!hit) return;
  online.hits++;
  audio.sfx('contact', Math.min(1, hit.impact / 10));
  if (hit.impact > 1.5) chase.shake(Math.min(0.8, hit.impact / 16));
  if (hit.impact > 0.8) fx.sparks(hit.pos, hit.nx, hit.nz, hit.impact * 0.5);
}

/** Before the fixed steps of a frame: the other cars to the present, and the race clock to the server's. */
function roomBefore(dt) {
  const net = online.net, me = isRacing(net.race, net.id);
  bodies.update(net, dt);
  traffic?.sim.room?.meet(drivers(net), net.players.size - 1);
  for (const b of bodies.list) b.ghost = isRacing(net.race, b.id) !== me;
  if (!roomRace.on || !roomRace.launched || !race.running) return;
  const late = Math.max(0, raceClock()) - race.totalTime; // a pause or a slow frame does not stop the race
  race.totalTime += late;
  race.lapTime = Math.max(0, race.lapTime + late);
}

/** Once per frame while driving in a room. */
function sessionFrame(dt) {
  const net = online.net;
  if (!net) return;
  const raced = roomRace.on ? race.raced : 0;
  const self = net.players.get(net.id);
  if (self) self.raced = raced;
  net.sendState(packFrame(cars[0], online.frame), drift.active ? 1 : 0, sessionScore(), raced, traffic?.sim.room?.pack ?? null, traffic?.works.room?.pack ?? null, signals.bits); // the client sends at most 20 per second
  raceFrame(dt);
  sessionOthers();
  hearOthers(dt);
  online.since += dt;
  if (online.again > 0 && (online.again -= dt) <= 0) {
    // A pass: back to the start for the next run; the session score stays.
    closeWindows();
    resetCar(cars[0], track.spawn);
    drift.reset();
    race.reset(true);
    zoneJudge?.cancel();
    clearMotion();
  }
  // Scoreboard while Tab or any pad's View / Back button is held.
  let view = false;
  try { for (const p of navigator.getGamepads?.() ?? []) if (p?.buttons[8]?.pressed) view = true; } catch { /* no pad access */ }
  setBoard(online.tab || view);
  if ((online.listTimer -= dt) <= 0) {
    online.listTimer = LIST_EVERY;
    const list = sessionPlayers();
    hud.setPlayers?.(list);
    hud.setRoom?.({ code: net.code, players: list.length, max: MAX_PLAYERS });
  }
}

/** Points of one fixed step: a zone left with a grade goes to the room, a tandem adds its bonus. */
function sessionStep(car, z) {
  if (z?.type === 'zone-exit' && z.grade) {
    online.zonePoints += z.points;
    online.grades[z.grade]++;
    online.lastGrade = z.grade;
    online.net?.sendZone({ zone: z.zone.name, grade: z.grade, points: z.points });
  }
  online.tandemPoints += online.tandem?.update(car, drift, online.others, DT) ?? 0;
}

window.addEventListener('keydown', (e) => {
  if (e.code !== 'Tab' || !online.active || game.state !== 'run') return;
  e.preventDefault();
  online.tab = true;
  setBoard(true);
});
window.addEventListener('keyup', (e) => { if (e.code === 'Tab') { online.tab = false; setBoard(false); } });
window.addEventListener('blur', () => { online.tab = false; });

/** Online screen hooks (js/ui/menu.js). */
const onlineHooks = {
  name: () => save.get().nick || '',
  setName(n) { const c = cleanName(n); if (c) save.set({ nick: c }); },
  /** A new room for what is chosen in the main menu, or for another track. */
  async create({ name, trackId = menu.picked.trackId, traffic: amount = save.get().traffic }) {
    const nick = cleanName(name);
    if (!nick) throw new Error('Pick a nickname');
    save.set({ nick });
    const net = await connectOrFail(null);
    const carId = menu.picked.carId;
    const id = defOf(trackId).id;
    const w = await net.create({ name: nick, car: carId, look: buildOf(carId), track: id, ...save.conditions(id), traffic: amount }).catch(netError);
    online.link = await roomLink(w.code);
    return { code: w.code, link: online.link };
  },
  async join({ name, code }) {
    const nick = cleanName(name);
    if (!nick) throw new Error('Pick a nickname');
    code = String(code ?? '').toUpperCase();
    if (!isCode(code)) throw new Error('No room with this code');
    save.set({ nick });
    const net = await connectOrFail(code);
    const carId = menu.picked.carId;
    const w = await net.join({ code, name: nick, car: carId, look: buildOf(carId) }).catch(netError);
    online.link = await roomLink(w.code);
    return { code: w.code, trackId: w.track };
  },
  /** The room as the menu shows it; null outside one. */
  room() {
    const net = online.net;
    if (!net?.connected || net.id === null) return null;
    return { code: net.code, link: online.link, track: net.track, time: net.time, weather: net.weather, traffic: net.traffic, max: MAX_PLAYERS,
      race: !!net.race, draft: net.draft, changing: net.toChange > 0,
      players: [...net.players.values()].map((p) => ({ id: p.id, name: p.name, car: p.car, look: p.look, me: p.id === net.id, host: p.id === net.host, drives: !!p.drives })) };
  },
  /** The host chose something else for the room: here at once, for the others once it rests. While others drive it waits for drive(), which takes them along. */
  setup(patch) {
    const net = online.net;
    if (!net) return;
    Object.assign(net, patch);
    clearTimeout(online.setupTimer); online.setupTimer = 0;
    if (!othersDrive()) online.setupTimer = setTimeout(sendSetup, 250);
  },
  async drive() {
    const { net } = online;
    if (!net) return;
    menu.hide();
    if (net.draft) sendSetup();
    if (online.carTimer) sendCar();
    await runInRoom();
  },
  /** Out of the run, back to the room page: other car, other parts, other track. The others go on. */
  park() {
    const { net } = online;
    if (!online.active || !net) return;
    if (inTraffic()) chainEvent(chain.finish());
    endSession();
    net.sendPark();
    game.attractReady = false;
    menu.show('room');
  },
  active: () => online.active,
  /** What the host can do with a race now: 'start', 'end', or null for everyone else. */
  race: () => (!online.active || !online.net || online.net.host !== online.net.id ? null : online.net.race ? 'end' : 'start'),
  toggleRace() { const net = online.net; if (net) net.sendRace(!net.race); },
  leave() { leaveRoom(); game.attractReady = false; menu.showHome(); },
  /** Leave a room that is not being driven in; the menu navigates itself. */
  cancel() { if (!online.active) leaveRoom(); },
};

/** Start driving with what the room is for now. */
async function runInRoom(paused = false) {
  const { net } = online;
  // The server's answer says with which setup this run begins; what comes after it is a change for a driver (changeFrame). An old server does not answer.
  await new Promise((done) => { const off = net.on('drive', (p) => { if (p.id === net.id) { off(); done(); } }); setTimeout(() => { off(); done(); }, 800); net.sendDrive(false); });
  if (online.net !== net) { roomLost(); return; }
  net.settle();
  online.turn = net.turn; online.count = '';
  roomConditions = net.time && net.weather ? { time: net.time, weather: net.weather } : null;
  const { seed, born } = net; // of this setup, also while the next one is announced
  online.clock = seed === null ? null : { seed, age: () => net.age(born), others: () => bodies.list.map((b) => track.ringDist(track.project(b.car.pos.x, b.car.pos.z).dist)) };
  const { carId, mode, manual } = menu.picked;
  await beginRun({ trackId: net.track, carId, mode, manual }, true, paused);
}

function sendSetup() { clearTimeout(online.setupTimer); online.setupTimer = 0; if (online.net?.draft) online.net.sendSetup(online.net); }
/** Another car or paint: the others in the room see it, also before the run. */
function tellCar() { if (!online.net || online.active) return; clearTimeout(online.carTimer); online.carTimer = setTimeout(sendCar, 250); }
function sendCar() { clearTimeout(online.carTimer); online.carTimer = 0; const id = menu.picked.carId; online.net?.sendCar(id, buildOf(id)); menu.roomNews({ type: 'car' }); }

/** Photos of cars without anything around them, for the Drive and the room page: taken in the hall one by one, each look once. */
const photos = new Map(), photoJobs = new Map(), PHOTOS_KEPT = 12, PHOTO_PAGES = ['home', 'drive', 'room'];
let photoRest = 0, photoBusy = false;
const photoKey = (car, look) => `${car}${JSON.stringify(look)}`;
function pastePhoto(from, to) { to.width = from.width; to.height = from.height; to.getContext('2d').drawImage(from, 0, 0); to._motif = null; }
/** The photo of a car onto a canvas, now (true) or as soon as it is taken. */
function photo({ car, look }, to) {
  const key = photoKey(car, look), had = photos.get(key);
  photoJobs.delete(to);
  if (had) { photos.delete(key); photos.set(key, had); pastePhoto(had, to); } else photoJobs.set(to, { key, car, look });
  return !!had;
}
/** The next one to take: what a page waits for, then the player's own cars, so that they are there at once. */
function nextPhoto() {
  for (const [to, job] of photoJobs) { if (to.isConnected) return job; photoJobs.delete(to); }
  if (menu.screen === 'room') return null;
  const ids = Object.keys(CAR_SPECS), at = ids.indexOf(menu.picked.carId), near = menu.screen === 'home' ? [0] : [0, 1, -1];
  for (const d of near) { const car = ids.at((at + d) % ids.length), look = cleanBuild(car, buildOf(car)), key = photoKey(car, look); if (!photos.has(key)) return { key, car, look }; }
  return null;
}
function takePhoto(dt) {
  if (photoBusy || (photoRest -= dt) > 0 || !PHOTO_PAGES.includes(menu.screen) || game.state !== 'attract' || game.film || stage.on || !showroom) return;
  const job = nextPhoto(), shot = job && showroom.photo(job.car, job.look);
  if (!shot) { photoRest = 0.1; return; }
  photoBusy = true;
  shot.then((data) => {
    const raw = new OffscreenCanvas(data.width, data.height), c = document.createElement('canvas');
    raw.getContext('2d').putImageData(data, 0, 0);
    c.width = data.width; c.height = data.height;
    lift(c.getContext('2d'), raw, 0, 0, c.width, c.height, 7);
    photos.set(job.key, c);
    if (photos.size > PHOTOS_KEPT) photos.delete(photos.keys().next().value);
    for (const [to, j] of photoJobs) if (j.key === job.key) { pastePhoto(c, to); photoJobs.delete(to); }
  }).catch((e) => { console.warn('photo', e); for (const [to, j] of photoJobs) if (j.key === job.key) photoJobs.delete(to); }).finally(() => { photoBusy = false; photoRest = 0.15; });
}

/** A server error as a message the online screen can show. */
const NET_ERRORS = { full: 'Room is full', 'no-room': 'No room with this code', 'bad-name': 'Pick another nickname', closed: 'Server not reachable' };
function netError(e) {
  if (!online.active) leaveRoom(); // refused: do not keep a connection without a room
  throw new Error(NET_ERRORS[e?.code] ?? 'Something went wrong, try again');
}

/** Connect for the room `code` (null: a new one), or an error the online screen can show. */
async function connectOrFail(code) {
  const url = roomUrl(location, code);
  if (!url) throw new Error('Online is not available here yet');
  try { return await connectNet(url); } catch { throw new Error('Server not reachable'); }
}

// --- menu flow ----------------------------------------------------------------------------------
/** Only a race is heard; the drive behind the menus is silent, there the music plays. */
function raceHeard() { return game.state === 'run' || game.state === 'paused' || game.state === 'result'; }
/** Rain bed of the loaded world. */
function weatherSound() {
  const look = raceHeard() ? world?.look : null;
  audio.setWeather({ rain: look?.rain ?? 0, wet: (look?.wet ?? 0) > 0 });
}

/**
 * Behind the title (film) the autopilot drives the configured car on the loaded track; behind the main menu
 * the car stands at the start.
 */
function enterAttract(film = false) {
  const from = game.state;
  endIntro();
  if (from === 'attract' && game.film === film && game.attractReady) return;
  if (game.film !== film) game.attractReady = false;
  if (!film && game.film) showroom?.rehearse(game.config.carId, buildOf(game.config.carId)); // beneath the wipe
  game.film = film;
  game.state = 'attract';
  hud.setVisible(false);
  audio.stopEngine();
  audio.resume();              // menu clicks after a pause
  audio.playMusic('menu');
  weatherSound();
  if (from === 'showroom' && game.attractReady && game.config.carId === menu.picked.carId) return; // it only went on hold behind the turntable
  if (from !== 'attract' && from !== 'showroom') startDay(); // the sky goes back to the chosen time
  setupCar({});
  if (film) showView('chase');
  driveBackground();
  if (film) for (let i = Math.round(FILM_AHEAD / DT); i > 0 && attract.driving; i--) autoStep(); // the first picture is a drift, not a start
  game.attractReady = true;
}

/** Another car in the main menu: it takes its place as soon as it is ready; quick steps skip those in between. */
let homeCarTimer = 0;
function showHomeCar(carId, dir) {
  save.set({ carId });
  tellCar();
  clearTimeout(homeCarTimer);
  const ontoTable = () => { // it slides onto the turntable; outside it is set up later
    game.config = { ...game.config, carId };
    game.attractReady = false;
    if (leaving) leaving.ready = false;
    const show = () => withShowroom((s) => s.show(carId, dir, buildOf(carId)));
    if (showroom.knows(carId)) show(); else homeCarTimer = setTimeout(() => behindCurtain(show), 160);
  };
  if (game.state === 'showroom') { ontoTable(); return; }
  const garage = game.scene === 'garage';
  const stale = () => game.state !== 'attract' || game.film || carId === cars[0].spec.id;
  const inHall = () => game.state === 'showroom' && menu.picked.carId === carId && showroom.carId !== carId; // the hall was finished meanwhile
  const swap = () => {
    if (inHall()) ontoTable();
    if (stale()) return;
    lid.drop();
    if (garage) showroom.build(carId, buildOf(carId));
    setupCar({ carId });
    standBackground(true);
  };
  homeCarTimer = setTimeout(() => {
    if (inHall()) ontoTable();
    if (stale()) return;
    if (views.has(carId) && (game.scene !== 'online' || company.knows(carId)) && (!garage || showroom.knows(carId))) swap(); else behindCurtain(swap);
  }, 160);
}

// --- the garage on the road: js/menu/stage.js -----------------------------------------------------
const stage = createStage(scene, renderer);
let hallWanted = false;       // the hall builds itself as soon as the table stands
let leaving = null;           // { ready } while the hall is on its way out; ready: the road behind it is set up
/** The car on the road as the bonnet wants it; a new one for every build. */
let roadCar = null;
function carOnRoad() {
  const id = cars[0].spec.id, build = buildOf(id), look = JSON.stringify(build), holder = views.get(id).group;
  if (roadCar?.id !== id || roadCar.look !== look || roadCar.holder !== holder) roadCar = { id, build, look, holder };
  return roadCar;
}
const lidTarget = new THREE.WebGLRenderTarget(4, 4);
const lid = createBonnet({
  create({ id, holder }, build) {
    let skin = null;
    holder.traverse((o) => { if (o.material?.name === 'carPaint' && !(skin?.geometry.index.count > o.geometry.index.count)) skin = o; });
    return createEngineBay({ group: skin.parent, paint: skin.material, design: DESIGNS[id], id }, CAR_SPECS[id], build);
  },
  prepare(bay) {
    const to = renderer.getRenderTarget();
    renderer.setRenderTarget(post ? lidTarget : null); // the post effects draw into a target
    const work = renderer.compileAsync(bay.group, camera, scene);
    renderer.setRenderTarget(to);
    return work;
  },
  still: () => matchMedia('(prefers-reduced-motion: reduce)').matches,
});
const lidDone = () => lid.way === 1 || lid.bay?.available === false;
const place = () => ({ track, onRoad: isOnRoad(track, track.spawn.pos) });
/** keep: only another place of the main menu; the bonnet is built already and stays shut. */
function clearStage(keep = false) {
  stage.clear();
  if (keep) lid.shut(); else lid.drop();
  hallWanted = false; leaving = null;
}
/** From the parked car to its garage and back nothing is cut. */
function flows(name) {
  if ((name !== 'drive' && name !== 'garage') || (game.scene !== 'drive' && game.scene !== 'garage') || game.film) return false;
  if ((name === 'drive' || game.scene === 'drive') && otherPlace()) return false; // the road of the picture is not there
  return game.state === 'showroom' ? !!showroom?.drawn : game.state === 'attract' && game.attractReady && (name === 'drive' || showroom.knows(cars[0].spec.id));
}
/** Before a frame is drawn: table, bonnet and the change between road and hall. Returns what to do once it is drawn, or null. */
function garageFrame(step) {
  const dt = hallWanted ? step * 1.5 : step; // whoever clicks at once does not want to wait
  if (game.state === 'showroom') {
    if (!leaving) return null;
    showroom.hold = true;
    if (!showroom.resting || showroom.carId !== menu.picked.carId) return null;
    if (!leaving.ready) { // nothing moves in the picture now, so nobody sees that this takes a moment
      if (game.attractReady) standBackground(true); else { setupCar({}); game.attractReady = true; }
      stage.stand(place(), cars[0], showroom.yaw, camera.aspect);
      leaving.ready = true;
    }
    const open = showroom.lidUp;
    lid.update(dt, open ? carOnRoad() : null, true);
    return open && !lidDone() ? null : () => {
      stage.change(false, () => { stage.hold = false; });
      showroom.pause();
      leaving = null;
      enterAttract();
    };
  }
  if (game.state !== 'attract' || game.film) {
    if (stage.on) clearStage();
    if (game.state === 'attract') showroom?.warm(); // the light of the hall, while the title drives
    return null;
  }
  // Bonnet and hall are made ready while the player still looks at the menu.
  const wanted = game.scene === 'garage', id = cars[0].spec.id;
  showroom.warm();
  lid.update(dt, carOnRoad(), false, !wanted || !stage.halfway);
  if (stage.revealing || !lid.ready || !showroom.knows(id)) return null;
  const ready = showroom.prepare(id, buildOf(id), lid.bay.available);
  if (!wanted || !stage.built) return null;
  stage.hold = hallWanted;
  if (!lidDone() || !ready || !hallWanted || !stage.resting) return null;
  return () => {
    stage.change(true, () => { showroom.hold = false; });
    showroom.arrive(stage.hallYaw);
    lid.drop();
    hallWanted = false;
    game.state = 'showroom';
  };
}

/** As setScene, but out of the hall behind a short dark moment where it does not flow. */
function toScene(name) { if (game.state === 'showroom' && name !== 'garage' && !flows(name)) behindCurtain(() => setScene(name)); else setScene(name); }
/** The picture behind the main menu, at once. */
function setScene(name) {
  clearTimeout(sceneTimer);
  if (name === 'drive' && game.scene === name && game.state === 'attract' && !game.film && game.attractReady && menu.picked.carId === game.config.carId) { hallWanted = false; return; }
  const smooth = flows(name);
  game.scene = name;
  hallWanted = false;
  const carId = menu.picked.carId;
  if (carId !== game.config.carId) { save.set({ carId }); game.config = { ...game.config, carId }; game.attractReady = false; }
  if (smooth && game.state === 'showroom') { leaving ??= { ready: false }; return; }
  if (smooth && game.attractReady) return; // garageFrame() does the rest
  clearStage(true);
  showroom?.pause();
  if (name === 'garage') showroom.build(carId, buildOf(carId));
  const there = game.attractReady && !game.film && (game.state === 'attract' || game.state === 'showroom'); // else enterAttract() sets everything up
  enterAttract();
  if (there) standBackground();
}
/** The car or garage screen: the hall builds itself around the car. */
function openHall() {
  clearTimeout(sceneTimer);
  if (game.state === 'showroom') { leaving = null; game.scene = 'garage'; showroom.hold = false; return; }
  if (game.scene === 'garage' && game.state === 'attract' && !game.film && game.attractReady) { hallWanted = true; return; }
  if (game.scene === 'drive' && game.state === 'attract' && !game.film && otherPlace()) { behindCurtain(jumpToHall); return; }
  const go = () => { setScene('garage'); hallWanted = true; };
  if (flows('garage')) go(); else behindCurtain(go);
}
/** From the picture of another track (js/menu/plate.js) there is no road to build the hall on: a cut. */
function jumpToHall() {
  const id = menu.picked.carId;
  clearStage();
  plate.want(null);
  game.scene = 'garage';
  showroom.prepare(id, buildOf(id), false);
  showroom.arrive(-0.6);
  showroom.hold = false;
  game.state = 'showroom';
}
/** Do something behind a short dark moment: a clean cut, and whatever has to be built for it is not seen as a hitch. */
const curtain = document.createElement('div');
curtain.className = 'menu-curtain';
canvas.after(curtain);
let sceneTimer = 0;
function behindCurtain(work) {
  clearTimeout(sceneTimer);
  curtain.classList.add('is-on');
  sceneTimer = setTimeout(() => {
    work();
    // It opens once the new picture runs smoothly: three quick frames, at the latest after 4 s.
    const mine = sceneTimer, t0 = performance.now();
    let last = t0, quick = 0;
    const look = (now) => {
      if (mine !== sceneTimer) return;
      quick = now - last < 45 && (game.state !== 'showroom' || showroom?.drawn) ? quick + 1 : 0;
      last = now;
      if (quick >= 3 || now - t0 > 4000) curtain.classList.remove('is-on'); else requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }, 110);
}
/** Another picture behind the main menu. */
function cutTo(name) {
  if (game.scene !== name && flows(name)) { clearTimeout(sceneTimer); curtain.classList.remove('is-on'); setScene(name); return; }
  if (game.scene === name) { clearTimeout(sceneTimer); curtain.classList.remove('is-on'); return; }
  behindCurtain(() => setScene(name));
}

/** The hall. Built at the start of the game, so that the garage never has to wait; its light follows while the title drives. */
let showroom = null;
function withShowroom(fn) { fn(showroom ??= createShowroom(renderer, CAR_SPECS, { post })); }

function pause() {
  if (game.state !== 'run') return;
  closePump();
  game.state = 'paused';
  redraw = true;
  hud.dropMessages?.();
  setBoard(false);
  audio.suspend();
  menu.showPause({ trackName: track.def.name, mode: game.config.mode, carName: cars[0].spec.name });
}

/** Back into the race after a menu. */
function toRun() {
  input.release();             // buttons used in the menu must not act in the game
  audio.unlock();
  audio.resume();
  audio.stopMusic(intro.on);
  hud.setVisible(!intro.on);
  game.acc = 0;
  game.shift = 0;
  poseBeforeStep();
  game.state = 'run';
  if (game.viewMode !== chase.mode) showView(chase.mode); // set up while the menu still filmed the car from outside
  weatherSound();
}

const frames = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));

/** Garage screen hooks: the build is saved at once and shown on the turntable. */
const garageHooks = {
  get: buildOf,
  set(carId, build) {
    const sound = JSON.stringify(audioParts(buildOf(carId)));
    save.setGarage(carId, build);
    if (carId === menu.picked.carId) tellCar();
    const saved = buildOf(carId);
    withShowroom((s) => { if (s.carId === carId) s.setLook(saved); });
    // The title car behind the turntable is rebuilt with the new parts when the title shows again.
    if (carId === game.config.carId) game.attractReady = false;
    // Engine parts changed: a short rev so the player hears them.
    if (JSON.stringify(audioParts(saved)) !== sound) {
      audio.unlock();
      audio.preview(specOf(carId), audioParts(saved));
    }
  },
  numbers: carNumbers,
  /** Zoom the turntable camera to the part being changed ('overview' spins again). */
  focus(part) { withShowroom((s) => s.focus?.(part)); },
  recordClass: (build) => (recordClass(build) === 'tuned' ? 'Tuned' : 'Stock'),
};

/** A car with its parts in numbers, from the same specs the race uses. grip: 100 = stock tires; ease: of 10, a rear that lets go easier is higher. */
function carNumbers(carId, build) {
  const s = buildSpec(carId, build);
  return { hp: Math.round(s.powerKw * 1.35962), kg: Math.round(s.mass), grip: Math.round(50 * (s.grip[0] + s.grip[1])), ease: Math.min(10, Math.round(10 * s.driftEase * s.grip[0] / s.grip[1])) };
}

/** Name of the graphics chip, '' when the browser hides it. */
function chipName() {
  const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
}
const gpuHint = createGpuHint({ chip: maybeSlowChip(chipName(), navigator.userAgent), seen: !save.get().gpuHint });

let menuShot = 'drive'; // the picture that belongs to the chosen row of the main menu
const menu = createMenu(ui, {
  tracks: TRACK_DEFS.map(trackCard),
  cars: CAR_SPECS,
  save,
  /** Time and weather per track (track screen), saved; the next run on that track uses them. */
  conditions: { get: (id) => save.conditions(id), set: (id, c) => save.setConditions(id, c) },
  view: {
    min: FOV_MIN, max: FOV_MAX,
    fov: () => chase.fov,
    onFov(deg) {
      chase.fov = deg;
      save.set({ fov: chase.fov });
      if (game.state === 'paused') { chase.snap(shownCar(), track); redraw = true; }
    },
    /** Sensitivity of looking around, 0.2..3, saved. */
    lookSpeed: () => save.get().lookSpeed,
    onLookSpeed(v) { save.set({ lookSpeed: v }); input.lookSpeed = save.get().lookSpeed; },
    graphics: () => post?.tier ?? save.get().graphics,
    /** Ghost of the best run on or off, saved. Off hides it at once; on brings it back at the next start. */
    ghost: () => save.get().ghost !== false,
    onGhost(on) { save.set({ ghost: !!on }); if (!on) { ghost.player = null; ghost.view?.setVisible(false); redraw = true; } },
    /** Master volume 0..1, saved. */
    volume: () => save.get().volume,
    onVolume(v) { save.set({ volume: v }); audio.setVolume(save.get().volume); },
    /** Music volume 0..1 (0 = off), saved. */
    music: () => save.get().music,
    onMusic(v) { save.set({ music: v }); audio.setMusicVolume(save.get().music); },
    /** HUD map and gauge size, 0.8..1.5 each, saved. */
    hud: () => ({ map: save.get().hudMap, gauge: save.get().hudGauge }),
    onHud(patch) {
      save.set({ ...(patch.map !== undefined && { hudMap: patch.map }), ...(patch.gauge !== undefined && { hudGauge: patch.gauge }) });
      applyHudScale();
    },
    onGraphics(tier) { setGraphics(tier); },
    motionBlur: () => save.get().motionBlur !== false,
    hudMotion: () => save.get().hudMotion !== false,
    /** How much traffic a run alone has on a track with traffic (TRAFFICS of js/world/conditions.js), saved. */
    traffic: () => save.get().traffic,
    onTraffic(traffic) { save.set({ traffic }); },
    dayRuns: () => save.get().dayRuns !== false,
    onDayRuns(on) { save.set({ dayRuns: !!on }); },
    onMotionBlur(on) { save.set({ motionBlur: !!on }); motionBlurOn = !!on; redraw = true; },
    onHudMotion(on) { save.set({ hudMotion: !!on }); hudMotionOn = !!on; },
  },
  online: onlineHooks,
  photo,
  notice: { get: () => (gpuHint.due ? GPU_HINT : null), close() { gpuHint.close(); save.set({ gpuHint: false }); } },
  async onStart(config) {
    save.set(config);
    await beginRun(config);
  },
  onResume() { toRun(); },
  onRestart() {
    restart();
    audio.startEngine(cars[0].spec, game.parts);
    toRun();
  },
  onQuit() { if (inTraffic()) chainEvent(chain.finish()); if (online.net) leaveRoom(); game.attractReady = false; },
  onScreen(name) {
    const hall = !!name?.startsWith('garage');
    if (!hall) { audio.stopPreview(); showroom?.focus?.('overview'); }
    curtain.classList.remove('is-on');
    if (name === 'title') { clearTimeout(sceneTimer); enterAttract(true); }
    else if (name === 'home') toScene(menuShot);
    else if (name === 'drive' || name === 'track') { toScene('drive'); preparePlates(); }
    else if (name === 'room') { if (game.state !== 'attract') toScene('drive'); else cutTo('drive'); preparePlates(); }
    else if (name === 'online' || name === 'join') { if (game.state === 'showroom') toScene('online'); else cutTo('online'); }
    else if (hall) openHall();
    else if (name && (game.state === 'attract' || game.state === 'showroom')) setScene('settings'); // from the pause the run stays behind them
  },
  onHomeCar: showHomeCar,
  onPlace: preparePlates,
  onShot(name) { menuShot = name; if (!game.film && (game.state === 'attract' || game.state === 'showroom')) cutTo(name); },
  garage: garageHooks,
  onSound(name) { audio.sfx(name); },
});
ui.append(finishWipe.el); // over the menu

/**
 * Start a run from the menu: build the track first if needed, behind the loading note.
 * session: an online room's drift session on this track. paused: it stays in the pause.
 */
async function beginRun(config, session = false, paused = false) {
  try {
    await loadRun(config, session, paused);
  } catch (e) {
    // Never leave the player on an endless loading note: say what failed, then back to a menu.
    console.error('DRIFTLINE: start failed', e);
    menu.loading(`Could not start: ${e?.message ?? e}`);
    await new Promise((done) => setTimeout(done, 4000));
    menu.loading(null);
    if (session) roomLost('Could not load the track: ' + (e?.message ?? e));
    else { leaveRoom(); game.attractReady = false; menu.showHome(); }
  }
}

async function loadRun(config, session, paused) {
  audio.unlock();
  showroom?.pause();
  const other = track.def.id !== defOf(config.trackId).id;
  const rebuild = other || worldOutdated();
  // A car seen for the first time brings its own materials: compile them behind the note as well.
  const newCar = !warmed.has(specOf(config.carId ?? game.config.carId).id);
  if (rebuild || newCar) {
    // Another track, or the graphics tier asks for other scenery: build it now, never mid-race.
    if (game.state === 'attract' && !game.film) { present(0); menu.keepPicture(canvas); } // the picture stays while it loads
    game.state = 'loading';
    menu.loading(defOf(config.trackId).name, 'Loading');
    await frames();          // let the note paint before the build blocks the page
    if (rebuild) await buildInSteps(config.trackId, !other, (part) => menu.loading(defOf(config.trackId).name, part));
    startRun(config);
    if (track.def.kind === 'pass' || track.def.place) await surfacesReady(6000); // its photo surfaces; the drawn stand-ins do if they are late
    menu.loading(defOf(config.trackId).name, 'Light and surfaces');
    await warmUp();          // every shader of the race, in parallel where the driver can
    menu.loading(null);
  } else startRun(config);
  if (session && !online.net?.connected) { roomLost(); return; } // lost while the track was loading
  if (session) enterSession();
  else if (online.net) leaveRoom(); // a normal race from the menu ends the room
  game.attractReady = false;
  if (!paused && !(session && raceCalls())) beginIntro();
  toRun();
  // The window may have lost focus while the track was building: start paused then.
  if (paused || document.hidden || !document.hasFocus()) pause();
}

/** Data for a track card. The outline is cheap; the full track is only built when raced. */
function trackCard(def) {
  let outline = null;
  if (typeof trackModule.trackOutline === 'function') {
    try { outline = trackModule.trackOutline(def); } catch { outline = null; }
  }
  const built = trackCache.get(def.id);
  if (!outline && built) {
    const step = Math.max(1, Math.floor(built.points.length / 96));
    outline = built.points.filter((_, i) => i % step === 0).map((p) => [p.x, p.z]);
  }
  if (!outline) outline = [[def.start.x, def.start.z], ...def.corners.map((c) => [c.x, c.z]), ...(def.finish ? [[def.finish.x, def.finish.z]] : [])];
  const kind = def.kind ?? (built?.closed === false ? 'pass' : 'circuit');
  let length = 0;
  for (let i = 1; i < outline.length; i++) length += Math.hypot(outline[i][0] - outline[i - 1][0], outline[i][1] - outline[i - 1][1]);
  if (kind !== 'pass' && outline.length > 2) length += Math.hypot(outline[0][0] - outline.at(-1)[0], outline[0][1] - outline.at(-1)[1]);
  return {
    id: def.id, name: def.name, kind, laps: def.laps ?? (kind === 'pass' ? 1 : 3), endless: !!def.lanes, mood: def.mood ?? 'day',
    blurb: def.blurb ?? '', lengthKm: (built?.length ?? length) / 1000, outline,
  };
}

// --- race end ----------------------------------------------------------------------------------
const lapsOf = () => track.laps ?? track.def.laps ?? 3;

/** The finish: stop the clock, keep the record, show the result a moment later. */
function finishRace(e) {
  if (game.finished) return;
  game.finished = true;
  game.finishTimer = FINISH_TIME;
  const { trackId, mode, carId } = { ...game.config, trackId: track.def.id };
  // The class of the spec the car raced with (a stock build drives CAR_SPECS itself), not of a later edit.
  const cls = cars[0].spec === CAR_SPECS[cars[0].spec.id] ? 'stock' : 'tuned';
  const road = roadNow();
  const before = save.best(trackId, mode, cls, road);
  const newRecord = save.record(trackId, mode, e.time, carId, cls, road);
  ghostSplit(e, e.time);
  if (newRecord) {
    const run = ghost.recorder.finish(e.time, { carId: cars[0].spec.id, build: buildOf(cars[0].spec.id) }); // the look; a paint-only build keeps the stock spec
    save.setGhost(trackId, mode, cls, encodeGhost(run), road); // false when storage is full: the record stays, without a ghost
  }
  hud.clear();
  finish.show(newRecord ? 'New record' : formatCentis(toCentis(e.time)), newRecord);
  if (newRecord) hud.setRecord(e.time);
  audio.sfx('lap');
  game.result = {
    trackId, trackName: track.def.name, mode, carId, carName: CAR_SPECS[carId].name,
    total: e.time, bestLap: e.bestLap ?? race.bestLap, laps: race.laps ?? lapsOf(), newRecord, record: before,
    recordClass: cls === 'tuned' ? 'Tuned' : 'Stock',
    ...zoneResult(trackId, mode, cls),
  };
}

/** Drift zones of the finished run for the result screen; saves each zone's best grade. */
function zoneResult(trackId, mode, cls) {
  if (!zoneJudge || !zones.length) return {};
  const road = roadNow();
  const before = save.zoneBest(trackId, mode, cls, road);
  const list = zoneJudge.results().map((z) => {
    const newBest = !!z.grade && save.setZoneBest(trackId, mode, cls, z.id, z.grade, road);
    return { name: z.name, grade: z.grade, best: newBest ? z.grade : before[z.id] ?? null, newBest };
  });
  return { zones: list, zoneGrade: zoneJudge.overall() };
}

function showResult() {
  game.state = 'result';
  hud.setVisible(false);
  audio.stopEngine();
  showView('chase');           // filmed from outside: no cockpit cut-away
  driveBackground({ cool: true });
  finish.clear();
  menu.showResult(game.result);
}

/** Nothing but the handbrake: the choice at a pump is open. */
const PUMP_HOLD = { throttle: 0, brake: 0, steer: 0, handbrake: 1, boost: false, shift: 0, lookX: 0, lookY: 0, lookBack: false, camera: false, reset: false, restart: false, pause: false };
const INTRO_HOLD = { ...PUMP_HOLD };
const GRID_HOLD = { throttle: 0, brake: 0, steer: 0, handbrake: 1, boost: false, shift: 0 };
/** One fixed simulation step. quiet: no sound and no HUD (title background, result). */
function step(controls, quiet = false) {
  const car = cars[0], i = inputs[0];
  const grid = roomRace.on && !quiet && raceClock() < 0; // nobody moves before GO
  if (grid) { controls = GRID_HOLD; game.shift = 0; }
  else if (roomRace.on && !quiet && !roomRace.launched) { roomRace.launched = true; race.launch(); }
  i.throttle = controls.throttle;
  i.brake = controls.brake;
  i.steer = controls.steer;
  i.handbrake = controls.handbrake;
  i.shift = game.shift;        // an edge belongs to exactly one step, even when a frame has none
  game.shift = 0;
  i.boost = drift.boostInput;
  poseBeforeStep();
  const events = stepCars(cars, inputs, track, DT);
  if (online.active && !quiet && !grid && !intro.on) contactStep(car); // nobody is pushed in the dark
  const among = !quiet && inTraffic(), hit = among ? trafficStep(car) : null;
  for (const e of events) {
    if (e.type === 'wall') {
      if (!quiet) audio.sfx('wall', Math.min(1, e.impact / 12));
      if (e.impact > 1.5 && !quiet) chase.shake(Math.min(1, e.impact / 15)); // scraping along a wall must not shake
      fx.sparks(e.pos, e.nx, e.nz, e.impact);
    } else if (quiet) continue;
    else if (e.type === 'shift') audio.sfx('shift');
    else if (e.type === 'land') audio.sfx('land', Math.min(1, e.impact / 6));
  }
  // Pops after a lift: one event drives both the flame and the bang, so they always agree.
  for (const e of backfire ? backfire.update(car, DT) : []) {
    game.view.flare(e.intensity, e.first, e.cause === 'lift');
    if (!quiet) audio.pop(e.intensity, (game.stepInFrame ?? 0) * DT, e.first, e.cause === 'lift');
  }
  // A hard hit ends the drift like a wall, a touch does not.
  const d = drift.update(car, hit?.hard ? [...events, { type: 'wall', car, impact: hit.impact }] : events, !!controls.boost, DT);
  const n = nitroFx.update(car.boosting > 0, !!controls.boost, drift.dry ? 0 : drift.boost, DT); // dry: a running drift refills at once
  game.nitro = n.amount;
  if (n.moment && !quiet) audio.nitro(n.moment);
  if (d && !quiet) {
    hud.onDriftEvent(d);
    if (d.type === 'end' && d.reason === 'clean') { if (!among) audio.sfx('bank'); } // there the chain is banked
    else if (d.type === 'end' && d.reason !== 'clean') audio.sfx('lost');
  }
  if (among) chainEvent(chain.update(car, drift, d, traffic.sim.list, hit, events, DT));
  // No laps and gates among the traffic: the race only knows where to put the car back.
  const r = race.update(car, DT), said = !quiet && (!among || roomRace.on);
  if (!quiet && race.running && !game.finished) {
    if (!online.active && !traffic) ghost.recorder.sample(car, race.totalTime);
    const z = zoneJudge?.update(car, drift, events, race.progress, DT); // reused object: show it now
    if (z) hud.onZoneEvent(z);
    if (online.active) sessionStep(car, z);
  } else if (!quiet && online.active) sessionStep(car, null); // tandem points also before the first gate
  if (r && said && (r.type === 'checkpoint' || r.type === 'lap') && !game.finished && !online.active) ghostSplit(r, race.totalTime);
  if (r && said) {
    if (r.type === 'finish' && roomRace.on) finishRoomRace(r);
    else if (r.type === 'finish' && online.active) {
      hud.onRaceEvent(r);       // a pass of the session: its time, then back to the start
      audio.sfx('lap');
      online.again = PASS_AGAIN;
    } else if (r.type === 'finish') finishRace(r);
    else if (r.type === 'lap' && typeof race.finished !== 'boolean') {
      // Older race rules without a finish: the lap that completes the distance ends the race.
      game.lapSum += r.time;
      if (race.lap > lapsOf()) finishRace({ type: 'finish', time: game.lapSum, bestLap: race.bestLap });
      else { hud.onRaceEvent(r); audio.sfx('lap'); }
    } else if (!game.finished) {
      hud.onRaceEvent(r);
      audio.sfx(r.type === 'lap' ? 'lap' : 'checkpoint');
    }
  }
  if (car.flippedTime > FLIP_RESET_TIME && !quiet) respawn();
}

/** Title background and result: the autopilot (or nobody) drives. */
const autoControls = { throttle: 0, brake: 0, steer: 0, handbrake: 0, boost: false, shift: 0 };
function autoStep() {
  const c = attract.control(cars[0], drift, race, DT);
  autoControls.throttle = c.throttle ?? 0;
  autoControls.brake = c.brake ?? 0;
  autoControls.steer = c.steer ?? 0;
  autoControls.handbrake = c.handbrake ?? 0;
  autoControls.boost = attract.boostHeld;
  game.shift = c.shift ?? 0;
  step(autoControls, true);
  // Behind the result screen a car that rolled onto its roof is put back on its wheels.
  if (game.state === 'result' && cars[0].flippedTime > FLIP_RESET_TIME) respawn();
  if (game.state === 'attract' && attract.needsReset(cars[0], race, DT)) {
    resetCar(cars[0], track.spawn);
    drift.reset();
    race.reset();
    fx.clear();
    game.view.resetFx();
    backfire?.reset();
    nitroFx.reset();
    game.nitro = 0;
    attract.restarted(cars[0]);
    poseBeforeStep();
  }
}

// Slow graphics cards: lower the render resolution step by step until the frame rate is fluid.
const SLOW_FRAME = 1 / 52, MIN_SCALE = 0.6;
const resolution = { scale: 1, time: 0, frames: 0, before: 0, done: false };
/** A cut is kept only if it made frames faster. A 50 Hz screen or a battery saver is no GPU problem. */
function adaptResolution(raw) {
  if (resolution.done) return;
  if (raw > 0.1) { resolution.time = resolution.frames = 0; return; } // hitch or background tab, says nothing about the GPU
  resolution.time += raw;
  resolution.frames++;
  if (resolution.time < 1.5) return;
  const average = resolution.time / resolution.frames;
  resolution.time = resolution.frames = 0;
  if (resolution.before && average > resolution.before * 0.93) {
    resolution.scale = Math.min(1, resolution.scale / 0.88); // did not help: undo and stop trying
    resolution.done = true;
    resize();
    return;
  }
  resolution.before = 0;
  if (average > SLOW_FRAME && resolution.scale > MIN_SCALE) {
    resolution.before = average;
    resolution.scale = Math.max(MIN_SCALE, resolution.scale * 0.88);
    resize();
  }
}

/**
 * Graphics tier from the settings: effects switch at once, the scenery follows at the next track start
 * (the world is never rebuilt while driving).
 */
function setGraphics(tier) {
  if (!GRAPHICS.includes(tier)) return;
  const changed = tier !== post?.tier;
  save.set({ graphics: tier });
  post?.setTier(tier);
  if (changed) {
    // A new tier costs a different amount: let the resolution scaler measure again from full size.
    Object.assign(resolution, { scale: 1, time: 0, frames: 0, before: 0, done: false });
    resize();
  }
  if (game.state === 'paused' || game.state === 'held') present(0);
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  if (!w || !h) return;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5) * resolution.scale);
  renderer.setSize(w, h, false);
  post?.setSize(w, h, renderer.getPixelRatio());
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  redraw = true; // a resized canvas is blank
}
window.addEventListener('resize', resize);
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  console.error('DRIFTLINE: WebGL context lost');
  menu.loading('The browser reset the graphics. Reload the page (lower the graphics in Settings if it happens again).');
});
resize();

// Sound needs a user gesture; the first click or key anywhere is one.
// Building the sounds takes about half a second: on the title it waits until the pink sweep covers the screen. A browser
// that wants the sound started within the gesture itself gets it with the next one.
let soundBuilt = false;
const unlockAudio = () => {
  if (!soundBuilt && menu.screen === 'title') { soundBuilt = true; setTimeout(() => audio.unlock(), 284); return; }
  audio.unlock();
  window.removeEventListener('pointerdown', unlockAudio, true); window.removeEventListener('keydown', unlockAudio, true);
};
window.addEventListener('pointerdown', unlockAudio, true);
window.addEventListener('keydown', unlockAudio, true);

document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); audio.hushMusic(document.hidden); });
window.addEventListener('blur', pause);

let last = performance.now();
let frameMs = 16.7, workMs = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000;
  last = now;
  if (building) return;
  frameMs += (raw * 1000 - frameMs) * 0.05;
  const real = Math.min(Math.max(raw, 0), MAX_STEPS * DT);
  // Alone over the line the world nearly stands still for a moment; a room goes on for everyone else.
  const dt = game.state === 'run' && game.finished && !calm.matches ? real * finishPace(FINISH_TIME - game.finishTimer) : real;
  const t0 = performance.now();
  if (game.state === 'run') {
    if (!intro.covers) adaptResolution(raw);
    if (intro.step(dt) || (intro.on && raceCalls())) endIntro(true);
    else if (!introHeard && intro.on) { introHeard = true; audio.playIntro(INTRO.rev[0]); } // with the first picture, not with the work before it
    gpuHint.frame(raw);
    const read = input.read(dt, cars[0].speed), controls = intro.on ? INTRO_HOLD : pumpStep(read, dt) ? PUMP_HOLD : read;
    INTRO_HOLD.pause = read.pause;
    chase.look(controls.lookX, controls.lookY, controls.lookBack);
    if (controls.shift) game.shift = controls.shift;
    if (controls.pause) pause();
    if (controls.restart) restart();
    else if (controls.reset) respawn();
    radioKeys(controls);
    signalStep(controls, dt);
    windowStep(controls);
    if (controls.camera) {
      showView(chase.cycle());
      hud.notice(VIEW_NAMES[chase.mode] ?? chase.mode, 'V or D-pad up: next camera');
      save.set({ camera: chase.mode });
    }
    if (game.state === 'run') {
      game.acc += dt;
      game.stepInFrame = 0;
      if (online.active && online.net) roomBefore(dt);
      while (game.acc >= DT) { game.acc -= DT; step(controls); game.stepInFrame++; }
      audio.update(intro.on ? intro.voice(cars[0]) : cars[0], dt);
      placeEar();
      if (world.tunnels) audio.setTunnel(Math.max(1 - world.openAt(ear.x, ear.z), 0.55 * world.coverAt(ear.x, ear.z)));
      audio.updateNature(ear, world.kite, world.openAt ? 1 - world.openAt(ear.x, ear.z) : 0);
      if (online.active) sessionFrame(dt);
      if (game.finished) {
        game.finishTimer -= real;
        if (game.finishTimer <= WIPE_TIME && !finishWipe.running) finishWipe.run(() => { if (game.state === 'run' && game.finished) showResult(); });
      }
    }
  } else if (game.state === 'attract' || game.state === 'result') {
    game.acc += dt;
    while (game.acc >= DT) { game.acc -= DT; autoStep(); }
  }
  takePhoto(dt);
  const then = garageFrame(dt);
  if (game.state === 'showroom' && showroom) showroom.render(dt);
  else if (game.state !== 'paused' && game.state !== 'held' && game.state !== 'loading') present(dt);
  else if (redraw) {
    // A still frame stays on the canvas: drawing it again every frame would only make garbage
    // (three.js allocates a little per draw call) and heat. A loading frame is not drawn at all,
    // so warmUp() compiles behind the loading screen without the loop compiling the same programs.
    redraw = false;
    if (game.state !== 'loading') present(0);
  }
  if (then) then(); else stage.draw(dt, camera.aspect);
  changeFrame();
  workMs += (performance.now() - t0 - workMs) * 0.05;
}

/** Cars that move by themselves, for the motion blur: the shown one first, then the others of the room, nearest first. Reused every frame. */
const movers = [], moverOf = new Map();
function addMover(c) {
  let m = moverOf.get(c);
  if (!m || m.spec !== c.spec) moverOf.set(c, m = { key: c, spec: c.spec, matrix: new THREE.Matrix4(), ...carBox(c.spec) });
  carMatrix(m.matrix, c);
  movers.push(m);
}
/** The same for a vehicle of the traffic, js/game/traffic.js. */
function addVehicle(o, back) {
  let m = traffic.movers.get(o);
  if (!m) traffic.movers.set(o, m = { key: o, matrix: new THREE.Matrix4(), center: new THREE.Vector3(), half: new THREE.Vector3() });
  if (m.spec !== o.spec) { m.spec = o.spec; m.center.set(0, o.spec.height / 2 + 0.05, 0); m.half.set(o.spec.width / 2 + 0.12, o.spec.height / 2, o.spec.length / 2 + 0.12); }
  m.matrix.makeRotationY(o.yaw - o.yawRate * back).setPosition(o.x - o.vel.x * back, o.y, o.z - o.vel.z * back);
  movers.push(m);
}
function carMovers(car, others) {
  movers.length = 0;
  addMover(car);
  if (inTraffic()) for (const o of traffic.sim.list) if (Math.abs(o.rel) < 45) addVehicle(o, DT - game.acc);
  if (inTraffic()) for (const o of traffic.works.bodies) if (Math.abs(o.rel) < 45) addVehicle(o, 0);
  if (others) for (const b of others) if (b.car && b.shown) addMover(b.car);
  nearestFirst(movers);
  if (moverOf.size > 24) for (const c of moverOf.keys()) if (!movers.some((m) => m.key === c)) moverOf.delete(c);
  return movers;
}

/** Lights seen in the air (js/fx/air.js frame), reused every frame. */
const airLights = { beam: null, spotLight: null, flash: 0 };
/** Draw the current state. dt = 0 freezes all animation. */
function present(dt) {
  const car = shownCar();
  const filming = game.state === 'attract' || game.state === 'result' || game.state === 'showroom';
  if (filming) signals.reset();
  const parked = game.state === 'attract' && !game.film;
  if (parked) car.handbrake = 0.05; // the brake holds, but the driver keeps both hands on the wheel, quite still (js/car/steeringHands.js, driverMotion.js)
  if (parked) stage.update(car, hallWanted ? dt * 1.5 : dt, game.scene === 'garage', place());
  if (parked) plateFrame(dt); else if (plate.wanted) { plate.want(null); game.view.setHeadlights(!!world.headlights); }
  const look = plate.on ? plate.note : world.look;
  game.view.signals = signals.lamps;
  game.view.update(car, dt);
  const seated = parked && game.scene === 'settings', others = online.active && !filming ? bodies.list : company?.shown ? company.cars : null;
  if (dt > 0) fx.update(car, dt, camera, others, lightSmoke());
  if (seated) fromTheSeat(() => chase.update(car, dt, track));
  else if (filming) { attract.update(parked && stage.on ? stage.base : car, dt); if (parked) stage.film(camera, hallWanted ? dt * 1.5 : dt); }
  else if (dt > 0 || intro.on) chase.update(car, dt, track);
  if (intro.on && !filming) intro.film(camera, car, track);
  updateGhost(dt);              // after the camera moved: the fade uses this frame's distance
  carGlow.begin(camera, !!world.headlights, roadHeight, parked && stage.on);
  if (!filming && chase.mode !== 'cockpit' && chase.mode !== 'hood') carGlow.put(car, game.view.glowAt, signals.lamps);
  carGlow.putUnder(car, game.view.glowAt);
  if (online.remotes && online.net && !filming) online.remotes.update(roomView(online.net), camera, dt, world.look);
  carGlow.flat = !!company?.shown;
  if (company?.shown) { company.update(camera, dt, world.look); hearCompany(dt); }
  carGlow.end();
  if (world.day) { world.day.running = dayRuns(); world.day.special.on = daySpecial(); }
  world.update(dt, car.pos);
  if (dt > 0 && world.day?.moved) followDay(dt, world.day.leapt);
  world.tunnels?.flash(game.view.flames);
  if (world.tunnels && raceHeard()) for (const b of world.tunnels.bangs) audio.firework(b.power, b.delay, b.crackle);
  if (traffic) {
    const shown = inTraffic();
    traffic.sim.settle();
    traffic.oncoming.update(dt, track.ringDist(track.project(car.pos.x, car.pos.z).dist), online.clock?.age() ?? null);
    const closed = world.tunnels?.closedAt(car.pos.x, car.pos.z); // no view of the other carriageway
    traffic.view.update(dt, car.pos, !shown ? [traffic.oncoming.list] : closed ? [traffic.sim.list] : traffic.lists, DT - game.acc, shown ? traffic.works : null);
    world.tunnels?.beacon(traffic.view.beacon);
  }
  glassWet = world.look.rain > 0 ? 8 : Math.max(0, glassWet - dt); // drops stay on the glass for a while
  const inside = seated || (!filming && chase.mode === 'cockpit'), glass = inside && !!rain && glassWet > 0;
  rain?.setInside(inside);
  rain?.setBeam({ x: car.pos.x, y: car.pos.y + 0.1, z: car.pos.z }, car.forward, world.headlights ? 1 : 0);
  const spray = world.sprayOver?.(car.pos.x, car.pos.z) ?? 0; // a sea that breaks over the bridge
  rain?.update(dt, camera, Math.min(1, world.look.rain + 0.7 * spray + 0.13 * world.dripAt(camera.position.x, camera.position.z)) * (world.tunnels ? world.openAt(camera.position.x, camera.position.z) : 1), world.look.wind);
  if (world.look.lightning) { if (online.clock) storm?.follow(online.clock, world.stormPace); else storm?.update(dt * world.stormPace); }
  if (world.struck() && raceHeard()) audio.thunder?.(1.2, 1.1);
  leaves?.update(dt, camera, car, online.active && !filming ? bodies.list : null, world.look);
  const open = (world.openAt?.(car.pos.x, car.pos.z) ?? 1) * (1 - world.coverAt(car.pos.x, car.pos.z)); // 0 under a roof
  game.view.rain = plate.on ? look.rain : Math.min(1, look.rain + spray) * open;
  game.view.road = look;
  if (rain) game.view.setDropTint(rainTint);
  game.view.windows.setTint(world.look.fog.color);
  game.view.setGlassScene(glass ? post?.view ?? null : null);
  const shine = world.look.wet * open * (world.day ? world.day.weather.water.cover ** 2 : 1); // patches hardly shine
  world.streaks?.update(camera, wetSpots(car, filming), shine);
  carGlow.under.wet = plate.on ? look.wet : shine;
  carGlow.under.sky = plate.on ? look.skyLight[1] : look.skyLight.g * open;
  surroundings?.update(scene, car.pos, dt);
  if (inside) mirrors?.update(scene, car, dt);
  wetMarks.value = post?.ssr ? 1 : 0;
  if (!filming) hud.update({ car: cars[0], drift, race, manual: game.config.manual, mode: game.config.mode, signals: signals.lamps, motion: hudMotionOn ? game.view.cockpit.motion : null, yaw: car.yaw, dt });
  if (post) {
    if (plate.on) plate.begin(camera, car, game.view.group);
    airLights.beam = game.view.beam; airLights.spotLight = game.view.spotLight; airLights.flash = world.flashLevel;
    post.render(scene, camera, {
      dt,
      eye: eyeNow(dt),
      lights: airLights,
      movers: carMovers(car, others),
      boost: car.boosting ?? 0,
      motion: motionBlurOn && !intro.on,
      nitro: filming ? 0 : game.nitro ?? 0, // the title and result backgrounds stay calm
      cockpit: inside,
      glass,
      ...(plate.on && { grade: plate.note.grade, eye: 1 }),
    });
    if (plate.on) plate.end(camera);
  } else renderer.render(scene, camera);
  if (intro.covers && !filming) intro.draw(camera, carGlow.under);
}

/**
 * Compile every program the loaded scene can need, behind the boot or loading screen, so no race frame
 * compiles one: the scene in parallel where the driver can (post.compileScene), then one frame outside and
 * one in the cockpit (it clips the body paint) with every hidden effect shown and nothing culled: smoke,
 * sparks, skid marks, flames, far scenery and their shadows. The light count stays as it is. Those frames
 * stay behind the screen; the next real frame replaces them.
 * @param {boolean} [wait] false: no parallel compile, only the warm-up frames (synchronous callers)
 */
async function warmUp(wait = true) {
  if (!game.view) return;
  if (wait) {
    try {
      // Some drivers never report a program as done (or the context was lost): go on after COMPILE_WAIT.
      const compiling = post ? post.compileScene(scene, camera) : renderer.compileAsync(scene, camera);
      await Promise.race([compiling, new Promise((done) => setTimeout(done, COMPILE_WAIT))]);
    } catch { /* no parallel compile: the frames below compile */ }
  }
  const view = game.view, mode = game.viewMode ?? 'chase';
  warmed.add(cars[0].spec.id);
  const others = new Set([...views.values()].filter((v) => v !== view).map((v) => v.group));
  const lights = lightCount(scene);
  for (const warm of mode === 'cockpit' ? ['chase', 'cockpit'] : ['cockpit', mode]) {
    view.setView(warm);
    const undo = revealAll([scene], (o) => others.has(o));
    try {
      if (lightCount(scene) !== lights) continue; // would build programs for a light count the race never has
      const cockpit = warm === 'cockpit';
      if (post) post.render(scene, camera, { nitro: 1, cockpit });
      else renderer.render(scene, camera);
    } finally { undo(); }
    if (wait) await new Promise((done) => setTimeout(done, 0)); // the page gets its turn
  }
  view.setView(mode);
  surroundings?.fill(scene, cars[0].pos); // now that the shadow map is there
  mirrors?.warm(scene, cars[0]);
  intro.warm(view, LAMPS[cars[0].spec.id] ?? LAMPS.kaido86, camera, carGlow.under);
  redraw = true;
}

// The driver's arms belong to the car: without the files, or if they take too long, it gets the plain ones.
await Promise.race([armsReady, new Promise((done) => setTimeout(done, ARMS_WAIT))]);
// The autopilot drives the title background once its module is there (it may not exist yet).
import('./game/autopilot.js')
  .then((m) => {
    attract.setFactory(m.createAutopilot);
    if (game.film && (game.state === 'attract' || game.state === 'showroom')) { game.attractReady = false; enterAttract(true); }
  })
  .catch(() => { /* no autopilot: the title camera circles the parked car */ });

game.state = 'menu';
menu.showTitle();
// A room link (?room=CODE) opens the online screen with the code filled in.
{
  const code = new URLSearchParams(location.search).get('room')?.toUpperCase();
  if (code && isCode(code)) menu.showOnline?.({ code });
}
// Compile the scene's shaders behind the boot screen, in parallel where the driver can, so the first frames do not.
boot?.step('Preparing shaders', 0.88);
await nextPaint();
if (track.def.kind === 'pass' || track.def.place) await surfacesReady(2500);
(company = createCompany(scene, { glow: carGlow })).prepare(game.config.carId); // so that nothing waits at Online in the main menu
await warmUp(); // the title drive, and with it the race shaders of this track and car
withShowroom((s) => s.build(game.config.carId, buildOf(game.config.carId)));
requestAnimationFrame((t) => { last = t; frame(t); });
frames().then(() => boot?.done());

/** Controls for DRIFTLINE.sim() from the autopilot, if it is loaded: DRIFTLINE.sim(200, DRIFTLINE.autopilot()). */
async function autopilotControls(options = {}) {
  const m = await import('./game/autopilot.js');
  const pilot = m.createAutopilot(track, { carId: game.config.carId, mode: game.config.mode, drift: true, boost: true, ...options });
  const out = { throttle: 0, brake: 0, steer: 0, handbrake: 0, boost: 0, shift: 0, manual: false };
  return () => {
    const c = pilot.control(cars[0], drift, race, out) ?? out;
    const boost = typeof pilot.wantBoost === 'boolean' ? pilot.wantBoost : (c.boost ?? 0) > 0; // held, not the drift's output
    return { throttle: c.throttle, brake: c.brake, steer: c.steer, handbrake: c.handbrake, boost, shift: c.shift ?? 0 };
  };
}

// Debugging helpers for the console and automated checks.
window.DRIFTLINE = {
  /** Main menu: what the garage on the road is doing (checks). */
  menuStage() { return { state: game.state, scene: game.scene, built: stage.built, lid: lidDone(), change: stage.revealing, hall: !!showroom?.warm() }; },
  get track() { return track; },
  /** Weather of the loaded world: time, weather, road and whether rain is falling (checks). */
  weather() { return world ? { ...world.conditions, road: roadNow(), rain: !!rain?.mesh.visible, puddles: track.puddles.length } : null; },
  get race() { return race; },
  /** Clock of the expressway (js/world/world.js day), or null. setHour(h): go there at once. */
  get day() { return world?.day ?? null; },
  /** Special weather now (js/world/expressway/special.js): 'fog', 'waves' for some seconds, 'blackout' ahead of the car (or at m along the road). */
  special(what, at) { if (what === 'blackout') { world.flash(1.5, at ?? track.project(cars[0].pos.x, cars[0].pos.z).dist + 500); audio.thunder?.(1.2, 1.1); } else world.day.special.force(what, at); },
  setHour(h) { world.day.set(h); followDay(0, true); surroundings?.fill(scene, cars[0].pos); redraw = true; },
  /** Traffic of an expressway (js/game/traffic.js), or null. */
  get traffic() { return traffic?.sim ?? null; },
  /** Roadworks, breakdowns, accidents (js/game/roadEvents.js), or null. works.make(spot, { kind, job, side, count, length }) builds one now. */
  get works() { return traffic?.works ?? null; },
  /** The stop at a pump (js/game/pumpStop.js), and going on with another car there. */
  get pump() { return pump; }, switchCar,
  /** Drifts and close passes in a row (js/game/chain.js). */
  get chain() { return chain; },
  get world() { return world; },
  get view() { return game.view; },
  /** Glow of the lamps and light under the cars (js/car/carGlow.js). */
  get carGlow() { return carGlow; },
  get menu() { return menu; },
  get showroom() { return showroom; },
  get post() { return post; },
  get mirrors() { return mirrors; },
  /** What the car mirrors (js/car/carCube.js), or null on a tier without it. */
  get surroundings() { return surroundings; },
  /** Switch the graphics tier like the Settings screen does; scenery follows at the next start(). */
  graphics(tier) { setGraphics(tier); return this.info().graphics; },
  cars, drift, chase, renderer, scene, save, attract, audio,
  renderCamera: camera,
  /** Simulate `seconds` synchronously with a fixed input, or input = (car, t) => input. `shift` acts as one key press. */
  sim(seconds, controls = {}) {
    const n = Math.round(seconds / DT);
    for (let k = 0; k < n; k++) {
      const c = typeof controls === 'function' ? controls(cars[0], k * DT) : controls;
      // A fixed input object shifts once, on the first step; a function decides per step.
      game.shift = typeof controls === 'function' || k === 0 ? c.shift || 0 : 0;
      step({ throttle: 0, brake: 0, steer: 0, handbrake: 0, boost: false, shift: 0, ...c });
      if (k % 2 === 1) { game.view.update(cars[0], 2 * DT); fx.update(cars[0], 2 * DT, camera, null, lightSmoke()); chase.update(cars[0], 2 * DT, track); }
    }
    game.acc = 0;
    poseBeforeStep();
    present(0);
    return this.info();
  },
  /** Race at once, without the menu. config: { trackId, carId, mode, manual }, all optional. */
  start(config = {}) {
    const id = config.trackId ? defOf(config.trackId).id : track.def.id;
    // time / weather: kept as the player's choice for that track, as the track screen does.
    if (config.time || config.weather) save.setConditions(id, { ...save.conditions(id), ...(config.time && { time: config.time }), ...(config.weather && { weather: config.weather }) });
    const fresh = id !== track.def.id || worldOutdated() || !warmed.has(specOf(config.carId ?? game.config.carId).id);
    if (id !== track.def.id) loadTrack(id);
    else if (worldOutdated()) loadTrack(id, true); // the graphics tier changed since this world was built
    menu.hide();
    showroom?.pause();
    startRun({ ...game.config, ...config, trackId: track.def.id });
    if (fresh) warmUp(false); // synchronous: compiles now, not in the first frames of the run
    game.attractReady = false;
    toRun();
  },
  /** The start in the dark (js/fx/intro.js), and begin it in a run (checks). */
  get intro() { return intro; }, beginIntro() { beginIntro(); hud.setVisible(false); showView(chase.mode); },
  /** Ghost state: loaded run, its time and splits, whether it is drawn, the next split index. */
  ghost() {
    return { loaded: !!ghost.player, time: ghost.player?.time ?? null, splits: ghost.player?.splits.length ?? 0, drawn: !!ghost.view?.group.visible,
      opacity: ghost.view?.opacity ?? 0, at: ghost.car ? [ghost.car.pos.x, ghost.car.pos.z] : null, nextSplit: ghost.split,
      group: ghost.view ? [...ghost.view.group.position.toArray(), ghost.view.group.parent === scene, ghost.view.group.children.length] : null };
  },
  hold() { endIntro(); game.state = 'held'; redraw = true; },     // stop the live loop so sim() has full control
  /** Back to the live loop after hold(). */
  run() { if (game.state === 'held') toRun(); },
  restart, respawn,
  /** Build (or reuse) a track and put the car on it. */
  loadTrack(id) {
    const t = loadTrack(id);
    if (game.state === 'run' || game.state === 'held' || game.state === 'paused') startRun({ trackId: t.def.id });
    return t.def.id;
  },
  /** End the race now with a made-up time, to check the result flow. */
  finish(time = 100) { if (game.state === 'run' || game.state === 'held') finishRace({ type: 'finish', time, bestLap: race.bestLap }); },
  autopilot: autopilotControls,
  /** Online session state: room, players, scores. */
  online() {
    const n = online.net;
    return { active: online.active, connected: !!n?.connected, id: n?.id ?? null, code: n?.code ?? null, track: n?.track ?? null,
      players: n ? [...n.players.values()].map((p) => ({ id: p.id, name: p.name, car: p.car, look: p.look, score: p.score })) : [],
      zonePoints: Math.round(online.zonePoints), tandemPoints: Math.round(online.tandemPoints), remotes: online.remotes?.count ?? 0,
      race: n?.race ? { toGo: Math.round(n.race.go - n.serverNow()), slots: n.race.slots, done: [...n.race.done.keys()], on: roomRace.on,
        launched: roomRace.launched, raced: race.raced, order: standings(n.race, n.players) } : null, isHost: !!n && n.host === n.id,
      hits: online.hits, voices: audio.debug.others, particles: fx.stats().particles,
      others: bodies.list.map((b) => ({ id: b.id, x: b.frame[0], z: b.frame[2], solid: b.solid && b.clear })) };
  },
  onlineHooks,
  /** Hear prepared engine parts before customization exists: { turbo: boolean, intake: 'stock'|'cold-air' }. */
  parts(parts = {}) { audio.setParts(parts); return parts; },
  /** Garage build of a car (default: the configured one); a patch changes it like the garage does. */
  build(carId = game.config.carId, patch) {
    if (patch) garageHooks.set(carId, { ...buildOf(carId), ...patch }, Object.keys(patch)[0]);
    return buildOf(carId);
  },
  /** Switch the camera without the keyboard, e.g. while held. */
  camera(mode, fov = chase.fov) {
    chase.mode = mode; chase.fov = fov;
    showView(chase.mode);
    chase.snap(shownCar(), track);
    present(0);
    return chase.mode;
  },
  info() {
    const c = cars[0];
    return {
      state: game.state, screen: menu.screen, track: track.def.id, car: c.spec.id, mode: c.mode, kmh: Math.round(c.speed * 3.6), gear: c.gear,
      slipDeg: Math.round(c.slipAngle * 57.3), pos: { ...c.pos }, boost: drift.boost,
      score: drift.score, lap: race.lap, lapTime: race.lapTime, finished: game.finished, radio: audio.radio,
      frameMs: +frameMs.toFixed(1), workMs: +workMs.toFixed(2), resolution: +resolution.scale.toFixed(2),
      calls: post ? post.sceneInfo.calls : renderer.info.render.calls,
      triangles: post ? post.sceneInfo.triangles : renderer.info.render.triangles,
      memory: { ...renderer.info.memory }, programs: renderer.info.programs?.length ?? 0,
      graphics: { tier: post?.tier ?? save.get().graphics, saved: save.get().graphics, passes: post?.passes ?? [], world: worldTier },
    };
  },
};
