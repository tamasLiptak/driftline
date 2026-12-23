# DRIFTLINE module contract (phase 1)

Single source of truth for how modules talk to each other. Follow signatures exactly.
Internals are free. Extra fields and exports are fine. Paths are relative to `driftline/`.

## Conventions

- Units: meters, seconds, radians, kg, newtons. World axes: `y` up, ground plane `x`/`z`.
- Car local frame: `+Z` forward, `+Y` up, `+X` left (Three.js `lookAt` convention, so `quat`
  maps local to world and can be copied onto a `THREE.Group`).
- Yaw: rotation about +Y, yaw 0 faces +Z, forward = `(sin yaw, 0, cos yaw)`.
- Vectors are `{x, y, z}`, quaternions `{x, y, z, w}` (plain objects).
- `steer`: −1 = left, +1 = right. `steerAngle`: rad, + = right.
- `slipAngle` (body slip): rad, + = nose points to the RIGHT of the direction of travel
  (a right-hand drift), 0 below 2 m/s.
- `lateral` on the track: + = left of the centerline.
- Wheel order everywhere: `[FL, FR, RL, RR]`.
- Gravity 9.81. Fixed step `DT = 1/120`.
- Modern JS, 2-space indent, semicolons, JSDoc on exports, English comments and texts.
- `js/physics/`, `js/track/`, `js/game/` are pure JS: no three.js, no DOM, no `Math.random`,
  no clock. Avoid per-step allocations.
- View modules import Three.js as `import * as THREE from 'three'` (import map in the HTML).

## File ownership

| Owner | Files |
|---|---|
| A physics | `js/physics/*`, `tests/physics.test.mjs`, `tests/helpers/flatTrack.mjs` |
| B track and game | `js/track/*`, `js/game/*`, `tests/track.test.mjs`, `tests/game.test.mjs` |
| C view | `js/car/*`, `js/world/*`, `js/fx/*`, `dev/view.*` |
| D input, sound, UI | `js/input.js`, `js/audio/*`, `js/ui/*`, `css/*` (was `css/style.css`), `tests/input.test.mjs`, `dev/ui.*` |
| Coordinator | everything else |

Never edit a file you do not own. Put requests in your report.

## Track: `js/track/buildTrack.js`, `js/track/trackDefs.js`

```js
export const TRACK_DEFS: TrackDef[];              // the tracks of the game: Kurogane Pass
export const ARCHIVED_TRACKS: TrackDef[];         // Redline Circuit, Proving Ground: kept and tested, never loaded by the game
export const ALL_TRACKS: TrackDef[];              // both lists, for tests and dev pages
export function buildTrack(def: TrackDef): Track; // deterministic

/** Track */
{
  def, closed: boolean, length: number,
  points: Array<{ x, y, z, tx, tz, nx, nz, width, dist, surface, curvature }>,
     // centerline every 1 m; (tx,tz) unit tangent, (nx,nz) unit LEFT normal = (tz,-tx),
     // curvature 1/m, + = turns left; surface 'asphalt' | 'wet'
  bounds: { minX, maxX, minZ, maxZ },
  pad: { minX, maxX, minZ, maxZ },                // flat open practice area (asphalt)
  heightAt(x, z): number,
  normalAt(x, z, out?): {x,y,z},                  // unit
  surfaceAt(x, z): 'asphalt'|'wet'|'curb'|'grass'|'gravel',
  walls: Array<{ x1, z1, x2, z2, h, kind: 'rail'|'concrete'|'tires' }>, // two-sided vertical segments standing on the ground, height h
  wallsNear(x, z, radius, out?): Wall[],          // reuses `out`
  project(x, z, hintIndex?): { dist, lateral, index, offRoad: boolean },
  pointAt(dist): { x, y, z, tx, tz, nx, nz, width, curvature }, // interpolated, wraps
  yawAt(dist): number,
  checkpoints: Array<{ dist, x, y, z, yaw, width }>, // ordered; the last one is the start/finish line at dist = length
  spawn: { pos: {x,y,z}, yaw }                    // 8 m before the line, on the ground
}
```

## Physics: `js/physics/car.js` (re-exports everything below)

```js
export const DT = 1 / 120;
export const CAR_SPECS: { kaido86: CarSpec, brawlerV8: CarSpec, raijinGt: CarSpec };
/** CarSpec (public part; add tuning fields freely) */
{ id, name, mass, powerKw, redline /*rpm*/, gears: number[], maxSteer /*rad*/,
  wheelbase, trackWidth, wheelRadius, length, width, height, driftEase: 0..1 }

export function createCar(spec, mode: 'arcade'|'sim', spawn): CarState;
export function resetCar(car, spawn): void;       // standing still, all internal state cleared
export function setMode(car, mode): void;
/** Advance ALL cars by one fixed step. inputs[i] belongs to cars[i]. Returns this step's events (array is reused). */
export function stepCars(cars, inputs, track, dt = DT): CarEvent[];
export function snapshotCar(car): object;         // complete state as plain JSON data
export function restoreCar(car, snap): void;      // continuing afterwards is bit-identical
export const FRAME_SIZE: number;
export function packFrame(car, out?): number[];   // view snapshot for ghosts and network
export function lerpFrame(a, b, t, out?): number[];

/** CarInput */
{ throttle: 0..1, brake: 0..1, steer: -1..1, handbrake: 0..1, boost: 0..1,
  shift: -1|0|1 /* one step only */, manual: boolean }
// brake doubles as reverse: held at a standstill without throttle, the car drives backwards.

/** CarState */
{
  spec, mode,
  pos, quat, vel, angVel,               // center of mass, world frame
  forward, up, left,                    // world unit axes
  yaw, speed, forwardSpeed,             // |vel|, signed along forward
  slipAngle,
  steerAngle,                           // real front wheel angle incl. assist
  wheels: [4 × { pos, r, spin /*rad, grows forward*/, steer, grounded, compression: 0..1,
                 load /*N*/, surface, slip: 0..1 /*sliding intensity*/, locked }],
  rpm: 0..1, gear: -1|1..6, throttle, brake, handbrake, boosting: 0..1,
  groundedCount: 0..4, flippedTime      // seconds on roof or side
}
/** CarEvent */
{ type: 'wall', car, impact /* m/s normal to the wall */, pos, nx, nz }
{ type: 'shift', car, gear } | { type: 'land', car, impact }
```

`pos` is the center of mass. When parked on flat ground it sits `spec.restHeight` above the
surface; `createCar`/`resetCar` take a spawn on the ground and add that. The view draws the
body relative to `pos` using `spec.restHeight`.

Surface grip (dry asphalt = 1): curb 0.95, gravel 0.55, grass 0.5, wet 0.75 in Arcade and 0.62 in Sim.
Gravel and grass also add strong rolling drag.

## Game rules: `js/game/drift.js`, `js/game/race.js`

```js
export function createDrift(): Drift;
/** Drift */
{
  update(car, events, boostHeld: boolean, dt): DriftEvent|null,   // once per fixed step, after stepCars
  boostInput: 0|1,        // feed into the next step's CarInput.boost
  active, angleDeg /* 0..180, absolute */, side: -1|0|1, time,
  score, multiplier: 1..5, pending /* 0..100 */, boost /* 0..100 */, bestScore, totalScore,
  reset(keepBoost = false): void
}
/** DriftEvent */ { type: 'start' } | { type: 'end', reason: 'clean'|'wall'|'spin', score, gained }

export function createRace(track): Race;
/** Race */
{
  update(car, dt): RaceEvent|null,
  running, lap /* 1-based */, lapTime, lastLap: number|null, bestLap: number|null,
  nextCheckpoint: number, missed: boolean, wrongWay: boolean, progress /* dist on lap */,
  respawn(): { pos, yaw },   // last passed checkpoint, else spawn
  reset(keepBest = false): void
}
/** RaceEvent */ { type: 'checkpoint', index } | { type: 'lap', time, best: boolean }
```
The clock starts when the car first crosses the start line.

## View: `js/car/carView.js`, `js/world/world.js`, `js/fx/*.js`

```js
export function createCarView(scene, spec, opts?: { color?: string }): {
  group, eye: {x,y,z} /* driver's eye, car space */, update(car, dt), setVisible(v),
  setView(mode) /* fits cabin, lining, arms and gauges to the camera */, setHoodView(on) /* old name */, dispose(),
  flare(intensity 0..1) /* one pop flame on every tip */, resetFx() /* clears flames and embers */,
  compile(renderer, camera) /* flame shaders up front; main.js calls it once per new view */ };
// js/car/flames.js: layered nitro (blue, shock diamonds) and pop (orange) flames, 24 embers per car, one PointLight per car
// that always exists (intensity 0 when idle, so the light count never changes). Hidden in the cockpit view.
export function createFlames(tips, parent, { light = true } = {}): { update(dt, nitroPower), flare(intensity), reset(),
  compile(renderer, camera), dispose(), light, pools, setHidden(on), setTips(tips) };
// setTips: new pipe positions (garage exhaust): one flame per tip, old flame materials disposed, the one light moves
// between the pipes. pools.bursts = the number of tips.
export function flameLook(kind: 'nitro'|'pop', t): { length, width, glow, core, edge };
// js/car/backfire.js: exhaust pops after a throttle lift; one event drives the flame and the bang.
export function createBackfire(spec, seed = 1): { update(car, dt): Array<{ kind: 'pop', intensity }>, reset() };
// js/fx/nitro.js: nitro envelope (distortion amount) and moments for the nitro sounds. A gap under REIGNITE_GAP (0.6 s)
// resumes without a new kick; running dry while the key is held is 'empty'.
export function createNitro(): { update(firing, held, bar, dt): { amount 0..1, moment: null|'start'|'resume'|'end'|'empty' }, reset() };
// js/car/carPaint.js: createCarPaint({ map, relief }) → MeshPhysicalMaterial with metal flakes and panel relief;
// userData.setColor(hex), userData.open(box | null) leaves out the skin under the glass (box in body space: seat.open).
// js/car/cockpitGt.js, cockpitRetro.js, cockpitMuscle.js: the cabins of the Raijin, the Kaido and the Brawler, chosen by
// STYLE[id].cabin ('gt' | 'retro' | 'muscle') in cockpit.js; shared parts in cockpitParts.js, seats in seats.js (LOOKS).
// gtCabin(), retroCabin() and muscleCabin() return { group, update(car), geos, mats, textures };
// the owner disposes the last three. Remote cars get the seats but no dash, and their skin stays closed.
// js/car/stance.js: pure data. The view lowers the body by drop, pushes each wheel out by spacer and tilts it by
// camber (front, rear). A bump stop lifts body and eye when a tire would rise more than 12 mm into its arch.
export const STANCE: { [carId]: { drop: number /* m */, spacer: [front, rear] /* m per side */, camber: [front, rear] /* rad */ } };
export function stanceOf(id): STANCE[id] /* the Kaido's for an unknown id */;
export function createWorld(scene, track, opts?: { quality?: 'low'|'medium'|'high' }): {
  update(dt, focus: {x,y,z}), dispose() };                       // lights, sky, fog, road, walls, scenery; shadows follow focus
export function createChaseCamera(camera): {
  update(car, dt, track), snap(car, track), cycle(): string, mode: 'chase'|'drift'|'far'|'hood'|'cockpit',
  cycleFov(): number, fov: 80..120 /* horizontal degrees */, eye: {x,y,z}, shake(amount 0..1) };
export function createFx(scene): {
  update(car, dt, camera, others?, lights?), sparks(pos, nx, nz, impact), clear(), dispose() };  // smoke, spray, skid marks, flames, all read from CarState
```

## Input: `js/input.js`

```js
export function createInput(target = window): {
  read(dt, speed /* m/s */): {
    throttle, brake, steer, handbrake, boost: boolean, shift: -1|0|1,   // held values, steer smoothed
    camera, fov, reset, restart, pause, back },                               // edges, true for exactly one read
  device: 'keyboard'|'gamepad', release() /* drop all held input */, dispose() };
```

| Action | Keyboard | Gamepad |
|---|---|---|
| Throttle | W / ↑ | RT |
| Brake, reverse | S / ↓ | LT |
| Steer | A D / ← → | left stick |
| Handbrake | Space | A |
| Boost | Shift / F | X |
| Shift up / down | E / Q | RB / LB |
| Camera | C | D-pad up |
| Reset | Backspace | B |
| Restart | T | Y |
| Pause | Esc / P | Start |
| Back (menus) | Esc | B |

## Audio: `js/audio/audio.js`

```js
export function createAudio(opts?: { context?: BaseAudioContext /* offline tests */,
                                      samples?: object|Promise<object> /* instead of loadSamples(); {} = synth only */ }): {
  unlock(),                         // call from a user gesture; builds the graph and starts loadSamples() once
  startEngine(spec), stopEngine(),
  update(car, dt),                  // engine, tires, wind, boost from CarState
  sfx(name: 'wall'|'contact'|'shift'|'land'|'bank'|'lost'|'lap'|'checkpoint'|'click', intensity = 1),
  setVolume(v 0..1), suspend(), resume(),
  setEnvironment(kind: 'open'|'forest'|'rock'|'stands'),  // reverb surroundings; unknown -> 'open'; remembered before unlock()
  pop(intensity 0..1),              // one exhaust pop (from js/car/backfire.js); no-op before unlock or without an engine
  nitro(moment: 'start'|'resume'|'end'|'empty'),          // nitro sounds (from js/fx/nitro.js); the burn loop follows car.boosting
  setView(kind: 'outside'|'cockpit'),                     // interior sound, 150 ms crossfade; remembered before unlock()
  setParts({ turbo?: boolean, intake?: 'stock'|'cold-air', flutter?: boolean }),  // prepared engine parts, off by default
  loaded(): Promise<{[key]: AudioBuffer}>,                 // the recordings that loaded ({} before unlock() or if none did)
  debug: { graph, habit, env, counts } };                  // debug and offline tests only

// Pure helpers, tested in tests/tires.test.mjs:
export function createHabituation(opts?): { step(slip 0..1, slipAngle rad, dt), level /* 1..0.5 */, bright /* 1..0.55 */, amount };
export function createGrainPlan({ duration, edge?, minLen?, maxLen?, maxRate? }, random?): { next(): Grain, restart() };
export const ENVIRONMENTS: { open, forest, rock, stands };   // { length, rt, predelay, damp, wet, early: [[s, level]], slap? }
export function makeImpulse(kind, sampleRate, random?): [Float32Array, Float32Array];  // unit energy
```
Everything is a safe no-op before `unlock()`.

Engine voice (`js/audio/engine.js`, used by audio.js): `createEngineVoice(ac, dest, noise, spec /* .parts optional */, samples = {}) -> { update(car, dt), stop(), setSamples(samples), pop(intensity), setParts(parts) }`.
It no longer schedules lift-off pops itself: they come from `js/car/backfire.js` through `audio.pop`. Shifts and the limiter only tick quietly.
While `car.boosting` the engine is 2-3 dB louder and rougher. Turbo (spool whine, blow-off, optional flutter) and cold-air intake are built only when fitted.
The four-cylinder voice adds the recorded `samples.engineFour` loop (playbackRate = rpm / 5220), faded in from 3500 to 4800 rpm.
The straight six plays `sixIdle`, `sixLow`, `sixMid` and `sixHigh` (757, 1400, 3550 and 6000 rpm) over its whole range: `sixLayers(rpm)` crossfades
neighbours at equal power, `sixMix(rpm, load)` sets recordings against synth. All four start together on the same firing phase and are
pitched by the same engine speed, so they stay in step. If one of them is missing the six stays fully synthesized. The V8 has no recording.
An entry with `loop: [start, end]` (seconds) is already seamless between these points and is played with `loopStart`/`loopEnd`.

Recordings (`js/audio/samples.js`, files in `audio/`, credits in `audio/CREDITS.md`):
`loadSamples(ac)` fetches and decodes `SAMPLES` (`engineFour`, `sixIdle`, `sixLow`, `sixMid`, `sixHigh`, `tireSqueal`, `tireSqueal2`, `nitroIgnite`, `nitroGas`, `nitroFlame`, `nitroBang`, `nitroEnd`,
`handbrake`, `shifter`, `thud`, `fireRoar`, `rainLight`, `rainHeavy`, `thunder`, `splash1`-`splash3`) once after unlock; a file
that fails to load is just missing and the synthesized sound plays alone. The engine gets them through
`createEngineVoice(ac, dest, noise, spec, samples)` and, when loading finishes later, `voice.setSamples(samples)`.

Nitro ignition (`audio.nitro('start')`): `nitroGas` and a little `nitroIgnite` at once, `nitroFlame` swelling under them, and `nitroBang` with a
synthesized thump at the flame's peak (`SAMPLES.nitroFlame.peak`, about 55 ms later). Pitch, balance and timing vary every time. If one of gas,
flame or bang is missing, the valve hiss `nitroIgnite` (or its synthesized stand-in) and a thump play as before.

Tires: dry slip plays the squeal recording as overlapping grains (random 0.25-0.6 s windows, equal-power
crossfades of 80-120 ms, per-grain rate and level jitter) over the synthesized rubber scrub; pitch
(playback rate 0.7-1.3) follows slip, speed and load, a lowpass follows slip and speed. The old narrow-noise
squeal stays at a quarter level, its tones only play while the recording is missing. Habituation: in a
steady drift the squeal settles 6 dB lower and darker within about 3 s; a change in slip or slip angle
(initiation, transition, direction change) brings it back within 0.3 s. Wet, gravel and grass as before.

Weather: `setWeather` mixes `rainLight` and `rainHeavy` by `rainMix(rain)` (equal power), each looped twice at slightly different
speeds; if one is missing, or until they arrive, three noise bands play. `thunder` plays its recording slower and duller with distance over
a synthesized rumble, near strikes crack first. `splash` picks one of three recordings, never the last one again. Wipers are synthesized:
`wipe(sweep)` is called by the glass drops at the start of every sweep and is heard only in the cockpit view.

Reverb: one ConvolverNode fed by the loops (0.6) and sfx (1.0) buses through a 180 Hz highpass, returning
into the volume stage. Impulses are generated in code (stereo, 1.0-1.6 s) and swapped on change with a short
duck. `js/main.js` sets it per track: proving-ground 'open', redline-circuit 'stands', kurogane-pass 'rock'.

Car sounds (2026-12-17): cockpit view (engine lowpass and cabin boom, quieter duller tires, louder mechanics), curb rumble
(`CURB_STRIPE` = 1.5 m), gear whine (`whinePitch(car)`), handbrake pull and release (rate-limited), shifter clunk on `shift`,
landing thud, suspension bottoming and soft cockpit bumps. Every sound has a synthesized fallback. Offline tests use the
pure-JS renderer in `tests/helpers/webaudio.mjs`.

## HUD: `js/ui/hud.js` (menu: see Phase 3, `js/ui/menu.js`)

```js
export function createHud(root, track): {
  update({ car, drift, race, manual, mode }), onDriftEvent(e), onRaceEvent(e), clear() /* drop the running message */, setVisible(v), dispose() };
hud.setTrack(track, { record }?)   // phase 3: switch the minimap and lap display to another track
hud.setRecord(time|null)
// js/ui/startPanel.js was replaced by createMenu (Phase 3).
```

UI redesign (2026-12-17, `docs/superpowers/specs/2026-12-17-ui-redesign-design.md`): same API. White type on the
picture, no plates. Top left lap (pass: distance to finish), top right progress % and time, a message band at the top
centre (also "500 m / 100 m to finish" on a pass), drift points under it, an open SVG arc gauge with a boost bar at the
bottom right. `createMinimap(track) -> { el, update(car, race), dispose }` is a round heading-up map of about 300 m,
the road pre-rendered once per track. Styles: `css/base.css` (font faces for Barlow and Barlow Condensed, OFL, in
`fonts/`; colour tokens), `css/hud.css`, `css/menu.css`.


## Phase 3: cockpit, tracks and menu (2026-12-15)

Additions and changes for phase 3. Where they differ from the sections above, these win.
Plan: `docs/superpowers/plans/2026-12-15-cockpit-tracks-menu.md`.

### File ownership (phase 3)

| Helper | Owns |
|---|---|
| 1 Cockpit | `js/car/*`, `js/fx/camera.js` (only if the eye or head needs it), `dev/view.*`, `tests/hands.test.mjs` |
| 2 Tracks | `dev/track.*` (new), `js/track/*`, `js/game/race.js`, `js/game/autopilot.js`, `js/world/*`, `tests/track.test.mjs`, `tests/game.test.mjs`, `tests/integration.test.mjs`, `tests/helpers/*`, `dev/balance.mjs` |
| 3 Menu | `js/main.js`, `js/ui/*`, `js/menu/*` (new), `js/save.js` (new), `css/*`, `index.html`, `tests/save.test.mjs`, `tests/input.test.mjs`, `js/input.js`, `dev/ui.*` |
| Coordinator | `CONTRACT.md`, `README.md`, `js/physics/*`, everything else |

The driving feel is approved: `js/physics/*` does not change in phase 3.

### Interfaces

```js
/** TrackDef: new fields */
{ kind: 'circuit'|'pass', laps: number /* circuit 3, pass 1 */, mood: 'day'|'afternoon'|'dusk',
  blurb: string /* one line for the menu card */,
  finish?: {x, z} /* pass only: end of the road; corners then form an open polyline start -> finish */,
  pad?: Rect|null /* the pass has none */ }

/** Track: changes */
{ closed: boolean,          // false for a pass
  laps: number, mood: string,
  startDist: number,        // the start line; circuit 0 (= length), pass >= 15
  pointAt(dist), yawAt(dist) // wrap on a circuit, clamp to [0, length] on a pass
  checkpoints               // circuit as before; pass: evenly between startDist and length, last = finish at dist = length
  spawn                     // 8 m before the start line (pass: at startDist - 8)
  pad: Rect|null }
export function trackOutline(def, n = 96): Array<[x, z]>;   // in js/track/buildTrack.js, cheap, no buildTrack, for menu cards (< 20 ms)

/** Race: changes */
createRace(track)           // uses track.laps
race.laps: number, race.finished: boolean, race.totalTime: number /* from the start line, stops at the finish */
// RaceEvent adds { type: 'finish', time /* totalTime */, bestLap: number|null }.
// On a circuit the last lap emits 'finish' INSTEAD of 'lap' (lastLap/bestLap are still updated).
// After the finish, update() returns null and the clocks stay frozen until reset().

/** Autopilot: js/game/autopilot.js (pure) */
export function createAutopilot(track, { carId, mode, drift = true, boost = true, lateral, braking, angle } = {}): {
  control(car, drift, race, out?): CarInput,   // one call per fixed step, before stepCars
  wantBoost: boolean,                           // held boost wish: pass to drift.update(car, events, wantBoost, dt)
  reset(): void
}
// tests/helpers/lapDriver.mjs driveLaps() is rebuilt on top of it, with the same results.

/** World: js/world/world.js */
createWorld(scene, track, { quality })   // reads track.mood and track.def.id for sky, light, fog and scenery
world.headlights: boolean                // true at dusk

/** Car view: js/car/carView.js, new */
view.setHeadlights(on: boolean): void    // one spot light with a low beam picture plus glowing lenses
view.setBeamShadow(px: number): void     // shadow map of the headlights, 0 = none; only while a world loads
view.beam: { position, direction, right: Vector3, color: Color, power: number }    // world space, power 0 when off
view.update(car, dt)                     // unchanged; hands now follow js/car/steeringHands.js

/** Steering hands: js/car/steeringHands.js (pure, no three.js) */
export const WHEEL_RATIO = 7.5;          // wheel angle = steerAngle * 7.5
export function createSteeringHands(): {
  update(wheel /* rad, + = clockwise as seen by the driver */, handbrake /* 0..1 pull */, dt): void,
  left:  HandState, right: HandState
}
/** HandState */
{ grip /* rad on the rim, 0 = 12 o'clock, + = clockwise, in WORLD wheel space */,
  attached: boolean, open: 0..1 /* fingers */, moving: 0..1 /* regrip progress, 0 = idle */, onLever: boolean }

/** Menu: js/ui/menu.js */
export function createMenu(root, {
  tracks: Array<{ id, name, kind, laps, mood, blurb, lengthKm /* from the outline polyline */, outline }>,
  cars: CAR_SPECS, save, view: { min, max, fov(): number, onFov(deg) },
  onStart(config /* { trackId, carId, mode, manual } */), onResume(), onRestart(), onQuit(),
  onScreen(name /* 'title'|'tracks'|'cars'|'settings'|'controls'|'pause'|'result'|null */)
}): { showTitle(), showPause(), showResult(result), hide(), visible: boolean };
/** result */ { trackId, trackName, mode, carId, carName, total, bestLap, laps, newRecord: boolean }

/** Save: js/save.js */
export function createSave(storage = globalThis.localStorage): {
  get(): { trackId, carId, mode, manual, camera, fov },
  set(patch): void,
  best(trackId, mode): { time, carId }|null,
  record(trackId, mode, time, carId): boolean   // true = new best, stored
}
```


## Pass density and post effects (2026-12-16)

Additions for `docs/superpowers/plans/2026-12-16-pass-density-graphics.md`. Where they differ from
the sections above, these win.

### Post effects: `js/fx/post.js`

three.js addons come from `three@0.170.0` `examples/jsm/`, copied unchanged into `vendor/addons/`
(`postprocessing/`, `shaders/`, `math/`, MIT licence in `vendor/addons/LICENSE`), import map
`"three/addons/": "./vendor/addons/"`. Importing `post.js` touches no WebGL (Node tests import it).

```js
export const GRAPHICS = ['low', 'medium', 'high', 'ultra'];   // = TIERS of js/world/quality.js
export function passesFor(tier): string[];
// low    ['render', 'grade', 'output']
// medium ['render', 'smoke', 'bloom', 'lens', 'grade', 'blur', 'output']
// high, ultra ['render', 'gtao', 'ssr', 'air', 'smoke', 'bloom', 'lens', 'grade', 'blur', 'output']
export function createPost(renderer, { tier = 'high' } = {}): {
  tier,                                   // current tier
  setTier(t),                             // at once; passes only switch enabled, nothing compiles
  setGrade(grade),                        // Mood.grade
  setSun(dir, disc),                      // where the sun stands and how bright its disc is, for the glare (lens.js)
  setSize(w, h, pixelRatio),              // CSS size + renderer pixel ratio; call on every resize
  render(scene, camera, { dt, movers, boost = 0, cockpit = false, grade?, nitro = 0, motion = true, glass } = {}),
                                          // dt 0 = a still picture without motion blur; movers = [{ key, matrix, center, half }], own car first;
                                          // motion false = the player switched motion blur off
                                          // nitro 0..1 (enveloped): pincushion edge stretch + chromatic fringe inside the
                                          // blur pass, at any speed; cockpit x 0.25; none on Low (LOW_DISTORTION = false)
                                          // scene/camera may change every call; grade overrides for this frame
  compileScene(scene, camera),            // Promise: renderer.compileAsync against the scene pass target (the
                                          // half-float, untonemapped programs render() really uses)
  sceneInfo: { calls, triangles },        // of the scene pass alone (renderer.info only sees the last quad)
  sizes, passes, debug,                   // debugging
  dispose() };
```

Pipeline: the scene renders linear into its own 4x MSAA half-float target with a depth texture
(the canvas has no MSAA, `antialias: false`). GTAO (high) reads that depth at half resolution
(normals rebuilt from depth once into a float G-buffer, nothing beyond 70 m), so it needs no
second scene render and respects alpha test, clipping and the cockpit cut-away. Then
UnrealBloomPass, grade + vignette, motion blur with the nitro pull, OutputPass (ACES from
`renderer.toneMapping`, sRGB). All passes are created once; the first frame draws every pass once
so a tier switch never compiles mid-race. Materials with `toneMapped: false` now get ACES too.

### Moods: `js/world/moods.js`

```js
Mood.grade = { exposure, contrast, saturation, lift: [r, g, b], gain: [r, g, b], vignette /* 0..1 */,
  bloom: { strength, radius, threshold /* linear luminance, (0, 2] */ } };   // day, afternoon, dusk
```

### Save: `js/save.js`

```js
export const SAVE_GRAPHICS = TIERS;              // low, medium, high, ultra
export const DEFAULT_GRAPHICS = 'medium';        // High (GTAO) is over the 7 ms budget on the pass
export const TRACK_LAYOUTS = { 'kurogane-pass': 2 }; // missing track = layout 1
save.get().graphics                              // one of SAVE_GRAPHICS
// Best times are stored as { time, carId, layout }; a record of another layout is dropped on load.
// best() still returns { time, carId }.
```

### Menu: `js/ui/menu.js`

`view` gains `graphics(): tier` and `onGraphics(tier)`. Settings shows a "Graphics" row
Low / Medium / High / Ultra (left/right on keyboard and pad, like the other toggles). `motionBlur()` and `onMotionBlur(on)` do the same for the
Motion blur switch (`save.get().motionBlur`, default true).

### Main and showroom

- `main.js` draws race, pause and title background through `post.render(scene, camera,
  { dt, movers, boost: car.boosting, nitro, cockpit, motion, glass })`,
  calls `post.setGrade(moodOf(world.mood).grade)` after each track load and `post.setSize` on every
  resize, including the automatic resolution scaler.
- Pause, hold and loading draw nothing new: the last frame stays (redrawn once after a resize, a pause
  or a field-of-view change), so a frozen frame costs no render and allocates nothing.
- After a track load or car change, behind the loading screen, `warmUp()` (main.js) calls
  `post.compileScene` and then draws one chase and one cockpit frame with every hidden effect shown and
  nothing culled (`revealAll`, js/fx/warmup.js), so no race frame compiles a shader. The light count
  stays as it is. `shareShadowDepth(root)` (js/fx/warmup.js) gives instanced and skinned shadow casters
  one shared depth material per kind, so the shadow pass does not rebuild three's depth program each draw.
- The renderer uses its own opaque and transparent sort (same order as three's, integer results).
- `createWorld(scene, track, { quality: save.get().graphics })`. A tier change applies the effects
  at once and the scenery at the next start (only when `sceneryQuality(kind, tier)` differs; circuits
  stay 'medium'), using `sceneryQuality` from `js/world/quality.js`.
- `createShowroom(renderer, specs, { colors, post })` draws through the same post with its own scene,
  camera and grade, in the workshop hall of `js/menu/hall.js`.
- Debug: `DRIFTLINE.info().graphics` = `{ tier, saved, passes, world }`, `DRIFTLINE.graphics(tier)`,
  `DRIFTLINE.post`, `DRIFTLINE.renderCamera`; `info().calls/triangles` are the scene pass alone,
  `info().programs` the program count.

### Pass scenery: `js/world/*`

```js
sceneryQuality(kind /* 'pass' | 'circuit' */, tier) -> tier for a pass, always 'medium' otherwise   // js/world/quality.js
planRoadside(track, quality, heightAt) -> Array<{ kind, x, y, z, yaw, scale, variant, side, dist }>  // js/world/roadsidePlan.js, pure
  // kind: 'rock' | 'retaining' | 'gutter' | 'undergrowth' | 'delineator' | 'chevron' | 'warning' | 'kmpost' | 'pole' | 'treeNear'
SOLID_KINDS   // Set of kinds that look like hard obstacles: always behind the wall line
createRoadside(scene, track, terrain, quality, mood) -> { items, update(focus), dispose() }   // js/world/roadside.js
createVista(scene, track, terrain, quality, mood) -> { update(dt, focus), dispose() }  // js/world/vista.js: ridgelines, valley mist, village and house lights
bakeCells(parent, material, pieces, { cell, hideAt, order })  // js/world/instances.js: static pieces merged per cell
```

`createWorld(scene, track, { quality })` maps `quality` through `sceneryQuality(track.def.kind, quality)` and builds
roadside and vista for passes only.

## Garage (2026-12-17)

Additions for the garage. Where they differ from the sections above, these win.
Spec `docs/superpowers/specs/2026-12-17-garage-design.md`, plan `docs/superpowers/plans/2026-12-17-garage.md`.

### Build: `js/car/build.js` (pure data)

```js
// Build = { paint: 0..11, livery: boolean, wheel: 'stock'|'six'|'split'|'mesh'|'dish', wheelColor: 0..2,
//           wing, front, bonnet, exhaust: body part ids per car (BODY_PARTS), 'stock' first = today's car,
//           turbo: boolean, intake: 'stock'|'cold-air', suspension: 'stock'|'coilover', tires: 'street'|'grip'|'drift' }
CAR_IDS, PAINTS /* 13 {id,name,hex} */, DEFAULT_PAINT /* per car */, WHEELS, WHEEL_NAMES, WHEEL_COLORS /* 3 */,
INTAKES, SUSPENSIONS, TIRES, PART_NAMES, BUILD_KEYS, PERFORMANCE_KEYS
BODY_SLOTS /* wing, front, bonnet, exhaust */, BODY_PARTS /* slot -> carId -> ids */, BODY_NAMES /* slot -> id -> label */
bodyParts(slot, carId) -> string[]           // three per car and slot, 'stock' first
bodyOf(build) -> { wing, front, bonnet, exhaust } // 'stock' where missing; body parts are look only: not in
                                             // PERFORMANCE_KEYS, no effect on physics, sound or record class
defaultBuild(carId) -> Build                 // today's look and parts
cleanBuild(carId, raw) -> Build              // field by field, never throws
isStock(build) -> boolean                    // no performance part (the look does not count)
recordClass(build) -> 'stock'|'tuned'
audioParts(build) -> { turbo, intake }
sameBuild(a, b) -> boolean
```

### Physics: `js/physics/specs.js`

```js
buildSpec(id, build?) -> CarSpec   // frozen, memoized; a stock build (or none) returns CAR_SPECS[id] itself
PART_EFFECTS                       // the tuned numbers per part
```

The only physics change of the garage: `defineCar` runs again on the raw table with the part
modifiers. The car step and every other physics file are unchanged. Drift+boost beats grip by more than 0.5 s
within each checked build (stock, full grip, full drift, drift tires), arcade, every track: `node dev/balance.mjs --build=all`.

### Look: `js/car/*`, `js/menu/showroom.js`

```js
createCarView(scene, spec, { build?, color? })  // build wins
carView.setLook(build, carSpec?) -> boolean     // paint, livery, wheels, coilover drop; carSpec = the spec the car drives
                                                // with (its restHeight places the body); false when nothing changed
carView.look, carView.wheels
COILOVER_DROP = 0.015                           // carView.js: extra body drop with the coilover
createWheels(design, id, { wheel, wheelColor }) // wheels.js; wheelSet.setLook(look) -> boolean, swaps geometry in place
WHEEL_PRESETS, wheelStyle(id, look), rimGeometry(design, style)
paintTexture(body, id, color, livery = true), repaintTexture(tex, body, id, color, livery), paintLayers(id, livery)
buildModel(spec, color, livery = true, parts?)  // model.setPaint(hex, livery) -> boolean; model.sticker (hidden with livery off)
                                                // parts = a build (bodyOf); stock parts build the same mesh as no parts
model.setParts(build) -> boolean                // rebuilds the geometry of every bucket into the same meshes and materials;
                                                // false when the body parts did not change. model.parts, model.tips (pipe ends)
// carView.setLook also swaps body parts and moves the flames (flames.setTips); ghostView.setLook swaps them too.
createShowroom(renderer, specs, { colors?, post })
showroom.show(carId, dir = 1, build?), showroom.setLook(build)
```

A look change never compiles a shader: material instances, defines and lights stay; only textures, geometries,
colours and visibility change, and replaced geometries are disposed.

### Save: `js/save.js`

```js
save.garage(carId) -> Build                     // cleaned copy, default when missing or broken
save.setGarage(carId, build)                    // cleaned, written at once
save.best(trackId, mode, cls = 'stock')         // { time, carId } | null
save.record(trackId, mode, time, carId, cls = 'stock') -> boolean
RECORD_CLASSES = ['stock', 'tuned']
// keys `${track}|${mode}|${cls}`; old `${track}|${mode}` keys load as stock; an unknown class never stores
```

### Audio: `js/audio/audio.js`

```js
audio.startEngine(spec, parts?)   // parts = audioParts(build), applied like setParts; stops a preview
audio.preview(spec, parts)        // garage: one rev blip idle -> 72 % -> idle, 1.2 s, own voice, dry (no track reverb)
audio.stopPreview()               // silent within 50 ms; also run by startEngine, stopEngine and suspend
PREVIEW, previewRev(t, idle01)    // constants and rpm script of the preview
```

### Menu: `js/ui/menu.js`

```js
createMenu(root, { ...,
  garage?: { get(carId) -> Build, set(carId, build, changed), stats(carId, build) -> Array<{ label, value, delta, bar, stockBar }>,
             recordClass(build) -> 'Stock'|'Tuned' } })
// screen 'garage': from the car screen by the Garage button, G or pad Y; back (Esc, pad B) returns to 'cars'.
// Tabs Paint / Wheels / Body / Parts (Q/E, bumpers). Without o.garage the button is hidden. A row's values may be a
// function of the car id (Body: the wing, front, bonnet and exhaust choices of that car).
showResult(r)   // r.recordClass ('Stock'|'Tuned') shows beside the record line
```

### Main

- The race car is `buildSpec(carId, save.garage(carId))`, its view wears the build, the engine gets
  `audioParts(build)`, and records go to `recordClass(build)`.
- The garage saves on every change, updates the turntable, and plays `audio.preview` when the engine parts change.
  Leaving the garage stops the preview.
- Debug: `DRIFTLINE.build(carId?, patch?)` reads a build, or changes it like the garage does.

## UI redesign (2026-12-17)

Spec `docs/superpowers/specs/2026-12-17-ui-redesign-design.md`. Additions to the menu, showroom and save:

```js
createMenu(root, { ...,
  view: { ..., volume() -> 0..1, onVolume(v) },     // Settings "Volume" slider, 0-100 % in 5 % steps
  // and view.hud() -> { map, gauge }, view.onHud({ map?, gauge? }): Settings "Map size" / "Gauge size", 80-150 %
  garage: { ..., focus?(part) } })                  // the garage zooms the turntable camera to the part being changed
// The garage is also a title tile; back returns to where it came from. A "Car" row switches the car in the garage.
// Q/E (and the bumpers) switch the mode on the tracks screen and the tile in the garage.
showroom.focus(part)   // 'overview' | 'paint' | 'wheel' | 'suspension' | 'engine' | 'rear' | 'front' | 'exhaust': the table stops and turns,
                       // the camera eases there in 0.6 s (cut with reduced motion); 'overview' spins again
showroom.focused       // the current part
save.get().volume      // 0..1, default 0.8; main.js applies it with audio.setVolume
save.get().hudMap, .hudGauge  // 0.8..1.5, default 1; main.js sets the CSS variables --hud-map / --hud-gauge on <html>
```

## Boot screen (2026-12-17)

`index.html` paints `#boot` (logo, progress bar, step label) before any module loads. `js/boot.js` (a classic script)
fills the bar from fetched files and exposes `window.DRIFTLINE_BOOT = { step(label, at 0..1), done() }`, and shows
start errors on the screen. `js/main.js` reports "Building track" and "Preparing shaders" (it pre-compiles the
scene through `warmUp()`, see Main and showroom) and calls `done()` after the first frames; the screen fades out and is removed.

## Ghost car (2026-12-18)

Spec `docs/superpowers/specs/2026-12-18-ghost-design.md`. The best whole run of a track, mode and record class drives along.

```js
// js/game/ghost.js (pure, no THREE or DOM)
GHOST_HZ                                  // 20 samples per second of race time
createRecorder() -> { reset(), sample(car, t), event(t), finish(totalTime, { carId, build }) -> ghost | null }
encodeGhost(ghost) -> string | null;  decodeGhost(text) -> ghost | null (never throws)
createGhostPlayer(ghost, { wheelRadius, compression? }) -> { time, splits, carId, build, frame(t, out) }  // out: FRAME_SIZE
// js/car/ghostView.js
createGhostView(scene, spec, build) -> { group, update(car, dt, cameraPosition), setVisible(on), setLook(build), opacity, dispose() }
ghostOpacity(distance)                    // 0 within 6 m of the camera, up to 0.35 at 10 m
// js/save.js
save.ghost(trackId, mode, cls) -> string | null;  save.setGhost(trackId, mode, cls, text) -> boolean
save.get().ghost                          // setting, default true
```

main.js records every run (`sample` each step, `event` at checkpoint, lap and finish) and saves the ghost when the finish
is a new record (key `driftline.ghost.<track>|<mode>|<cls>`). A run loads the ghost only if its time matches the saved
record. Race events carry `ghostGap` (s, negative = ahead) for the HUD band. Menu: `view.ghost()`, `view.onGhost(on)`.
Debug: `DRIFTLINE.ghost()`.

## Drift zones (2026-12-18)

Spec `docs/superpowers/specs/2026-12-18-drift-zones-design.md`. Graded corner sections inside the normal race.

```js
// js/game/zones.js (pure)
GRADES                                     // ['S', 'A', 'B', 'C']; null = no drift ("–")
trackZones(track) -> Zone[]                // { id: '<track>:<corner>', name, start, end, length }, 3-6 per track, cached
createZoneJudge(track, zones) -> { reset(), update(car, drift, events, dist, dt) -> ZoneEvent | null, results(), overall() }
// ZoneEvent (a reused object, read it at once): { type: 'zone-enter', zone } | { type: 'zone-exit', zone, grade, points, coverage, wall }
gradeOf(normalized, coverage, wall), zonePar(zone), GRADE_LIMITS
// js/world/zoneMarks.js
createZoneMarks(scene, track, zones) -> { mesh, dispose() }   // pink gate stripes, one draw call
// js/ui
createMinimap(track, { zones }); createHud(root, track, { zones }); hud.setTrack(track, { record, zones }); hud.onZoneEvent(e)
menu.showResult({ ..., zones: [{ name, grade, best, newBest }], zoneGrade })
// js/save.js
save.zoneBest(trackId, mode, cls) -> { [zoneId]: grade };  save.setZoneBest(trackId, mode, cls, zoneId, grade) -> boolean
```

main.js builds zones, judge and marks in loadTrack, resets the judge with the race, feeds it every step while the race
runs (dist = race.progress), forwards its events to the HUD, and at the finish saves each zone's best grade and passes
the list to the result screen. Tuning: `node dev/zones.mjs`.

## Online rooms (2026-12-18)

Spec `docs/superpowers/specs/2026-12-18-online-rooms-design.md`. Free drift session: up to 8 players on one track, the dev server
relays (`npm start`, WebSocket `/net`; same Wi-Fi: `http://<host-ip>:5174`). No collisions, no login, nothing stored.

```js
// js/net/protocol.js (pure, shared by browser and server)
NET_PATH, MAX_PLAYERS, NAME_MAX, CODE_LENGTH, STATE_HZ, MAX_MESSAGE_BYTES, MAX_MSGS_PER_SEC, CODE_ALPHABET, TRACK_IDS
makeCode(random), isCode(s), cleanName(s), cleanLook(look, carId), cleanFrame(f), parseClient(text), parseServer(text)
// client -> server: create {name,car,look,track} | join {code,name,car,look} | state {f,d,s,p} | zone {zone,grade,points} | car {car,look} | ping {c} | race {on} | finish {time,score}
// server -> client: welcome {id,code,track,host,players[] incl. self} | joined {player} | left {id} | host {id}
//                   | state {id,f,d,s,p,ts} | grid {go,slots} | result {id,time,score} | over {results} | zone {id,...} | car {id,...} | pong {c,ts} | error {code: full|no-room|bad-name|bad-message}
// server/rooms.mjs: createRooms({now, random}) -> { connect(send, close) -> { receive(text), disconnect() }, stats() }
// server/ws.cjs: attachWebSocket(server, path, onConnection, {maxPayload, idleMs}); server/index.cjs: startServer(port), lanUrls(port)
// GET /net/info -> { lan: ['http://<ip>:<port>', ...] }; any path segment starting with '.' -> 403
// js/net/client.js
createNetClient({ url }) -> { connect(), create(o), join(o), sendState(frame, drifting, score, raced), sendRace(on), sendFinish(time, score), sendZone(o), sendCar(car, look), leave(),
  on(type, fn) -> off, id, code, track, host, players: Map, frameAt(id, out) -> bool, drifting(id), connected, serverNow() }
// create/join reject after REQUEST_TIMEOUT (10 s) with code 'closed'; drifting(id) is false once its newest state is DRIFT_STALE (500 ms) old
// js/net/remote.js
// one shared model per car and look (paint, livery, wheels, the four body parts); a look change builds the new one, frees the old
createRemoteCars(scene, overlay) -> { sync(players, selfId), update(net, camera, dt), dispose(), count }
// js/game/tandem.js
createTandem(track) -> { reset(), update(car, drift, others, dt) -> points, active, partner, gap }
// pays only on fresh forward ground at >= TANDEM_MIN_SPEED (5 m/s), and only behind a partner also moving forward that fast
// js/ui: menu option o.online = { name(), setName(n), create({name,trackId}) -> {code,link}, join({name,code}) -> {code,trackId},
//   drive(), active(), leave() (and show the title), cancel() (leave a room not driven in, no navigation) };
//   menu.showOnline({code, error}); hud.setPlayers(list), hud.showScoreboard(on), hud.setRoom(o|null), hud.setSession(on)
// js/save.js: setting nick ('' = none)
```

main.js: `beginRun(config, session)` starts any run from the menu; `enterSession()` sets endless laps on a circuit (a pass goes back to
its start 2.5 s after the finish), turns the ghost off, builds the other cars and sends the own car. Each step adds zone points
(sent to the room on every graded exit) and tandem points; each frame sends the car state (the client throttles to 20 Hz),
refreshes the player list 4 times a second, and Tab or the pad's View button shows the scoreboard. `leaveRoom()` on Leave room,
Quit, a normal race start, or a lost connection. `?room=CODE` opens the online screen with the code. Debug: `DRIFTLINE.online()`
(its `players` list each player's car and look).

### Rooms on Cloudflare (2026-12-19)

Spec `docs/superpowers/specs/2026-12-19-cloudflare-rooms-design.md`. GitHub Pages connects to a Worker, `npm start` to its own server.

```js
// js/net/server.js: ROOM_SERVER ('' = none), roomUrl(location, code|null) -> ws address | null (no room server for this copy)
// server/rooms.mjs: createRooms({ now, random, code }): code = host only this one room
// cloudflare/worker.mjs: default { fetch }, class Room (Durable Object, one per code). wrangler.jsonc: bindings ROOMS, CONNECTS, var ALLOWED_ORIGINS
```

The room is part of the address (`/net?create=1`, `/net?room=CODE`), so a client connection belongs to one room: main.js makes a
new client for every create or join. Files the Worker imports must stay free of DOM, three.js and Node built-ins.

Run start (main.js): `beginRun` shows a failed start as text and returns to a menu; `warmUp` waits at most COMPILE_WAIT (12 s) for the
parallel shader compile; a lost WebGL context shows a message.

### Contact, smoke and sound of the other cars (2026-12-19)

Spec `docs/superpowers/specs/2026-12-19-online-contact-design.md`. Remote cars are predicted to the present, no longer drawn 100 ms late.

```js
// js/net/client.js: predictAt(id, out) -> age of the newest snapshot in ms | -1. sendState() sends the position half a round trip ahead.
// js/net/bodies.js: createBodies() -> { list: [{ id, spec, car, frame, vel, push, yawRate, solid, clear }], update(net, dt), frameAt(id, out),
//   release(), clear() }: the one pose per remote car that views, tags, tandem, contact, smoke and sound use. release() after any teleport.
// js/game/contact.js: createContact() -> { step(car, bodies.list, back) -> { id, impact, pos, nx, nz } | null }, after stepCars; changes only the own car
// js/fx/fx.js: update(..., others): [{ car }], smoke, spray and dust of other cars, no skid marks
// js/audio/audio.js: updateOthers([{ id, car, spec, parts? }], ear, dt), stopOthers(), sfx('contact', intensity); voices in js/audio/others.js
```

Contact is not a wall event: it does not end a drift.

### Online race (2026-12-19)

Spec `docs/superpowers/specs/2026-12-19-online-race-design.md`. The host starts it from the pause menu; the server sets the time of GO.

```js
// js/net/protocol.js: RACE_COUNTDOWN, RACE_GRACE, RACE_MAX (ms)
// js/net/client.js: race = { go, slots: [id], done: Map(id -> { time, score }) } | null; events 'grid', 'result', 'over'; player.raced
// js/game/grid.js: gridSpot(track, i, n) -> { pos, yaw } like track.spawn; GRID_FRONT, GRID_PITCH
// js/game/race.js: launch() starts the clock where the car stands (the first line crossing is then no lap), raced = m in race order, respawn(home)
// js/game/roomRace.js (pure): isRacing(race, id), standings(race, players), gapText(raced, own), countText(msToGo)
// js/ui/raceHud.js: createRaceHud(); hud.setPlace({ place, of } | null), hud.setCount(text), hud.setResult(rows | null, { over, note });
//   setPlayers entries may carry info, shown instead of the score
// js/net/bodies.js: body.ghost = true makes a car passable (main.js: racers and free drivers)
// menu option o.online: race() -> 'start' | 'end' | null, toggleRace()
```

main.js keeps its own side in `roomRace`: `toGrid()` on a grid call, controls held until GO in `step()`, the race clock tied to the server's
clock in `roomBefore()` (a pause does not stop it), `leaveRace()` back to the free session. The room logic has no timers: `checkRace` runs
with every message. A player counts as driving from the first `car` message, sent on entering the session.

## Time of day and weather (2026-12-20)

Spec `docs/superpowers/specs/2026-12-20-time-weather-design.md`. The player picks a time and a weather per track on the tracks screen;
the choice is saved and used by the next run there. Rain and storm wet the road for the physics too (approved: "Mit Grip").

```js
// js/world/conditions.js (pure): TIMES = morning|noon|afternoon|dusk|night, WEATHERS = clear|cloudy|drizzle|rain|storm, ROADS = dry|damp|wet,
//   TIME_NAMES, WEATHER_NAMES, roadOf(weather) -> road (drizzle damp; rain, storm wet), hasPuddles(weather) (rain, storm),
//   moodOfTime(time) -> MOODS key (noon -> 'day'), defaultConditions(trackDef) -> { time: its mood, weather: 'clear' },
//   cleanConditions(raw, trackDef) -> { time, weather }, each bad field falls back to the default, never throws
// js/physics/specs.js SURFACES: + damp (.88 / .80), puddle (.6 / .5); js/physics/frame.js SURFACE_IDS appended (old ids keep their number)
// js/track/puddles.js: findPuddles(track) -> fixed spots [{ dist, side, x, z, r }]; PUDDLE_GAP, PUDDLE_CLEAR
// track (buildTrack): road ('dry' at build), puddles, setRoad(road, withPuddles): paved surfaces read 'damp' | 'wet', puddle spots 'puddle'
// js/world/moods.js: MOODS + morning, night (sky.stars, edgeMarkers, headlights, lamps); conditionsMood(time, weather) -> frozen Mood with
//   wet, rain, wind 0..1, lightning, fog cap, darkening; clear = the time's base mood
// js/world/world.js: createWorld(scene, track, { quality, time, weather }) -> + look (Mood), conditions, flash(power), streaks, streetLights
// js/world/sky.js: createSky(scene, quality, noise, look) (Mood or name) -> + flash(power), flashLevel; two cloud layers, stars, moon, rain shafts, rainbow
// js/world/haze.js: replaces the fog chunks of three.js for every material: glow toward the sun and ground mist on top of the plain fog.
//   attachHaze(scene, { sunDir, glow, mist, mistHeight }) -> { setBase(y), dispose }; only that scene gets it (set in onBeforeRender, zero
//   after), HAZE_GLSL hazeColor(base, dir) keeps sky and land in one colour. Import it before anything compiles (sky.js does).
//   Mood.haze { glow, mist, height } and Mood.sky.away/cirrus/moon/gap/veil/bow/meet feed both.
// js/world/road.js: roadWet = { value }, wetMarks = { value } (shader uniforms); createRoad(...).setWet(w)
// js/world/puddles.js: createPuddles(scene, track) -> { mesh, setVisible, dispose }
// js/world/streaks.js: createStreaks(scene) -> update(camera, lights [{ x, y, z, h, r, g, b, power, fx, fz }], wet), STREAK_MAX
// js/fx/rain.js: createRain(scene, { tier, color, random, groundAt }) -> update(dt, camera, intensity, wind), setVisible, setInside(on), setColor,
//   setBeam(pos, dir, power) (headlights light the drops), splashes (only with groundAt), dispose; RAIN_COUNTS. Streaks follow the
//   speed of the drop relative to the camera; a camera cut (> 140 m/s) is ignored.
// js/world/storm.js: createStorm({ random, onFlash(power), onThunder(power, delay) }) -> update(dt), reset(); a strike every 8-20 s
// js/car/glassDrops.js: createGlassDrops(parent, seat) -> update(dt, intensity, speed), setTint, setScene(texture|null), setVisible, onWipe(sweep)|null, dispose;
//   wiperTiming(intensity) -> { sweep, period }. Lies on windscreen and side windows (seat.cabin.pillarA, .windows, .point); wipers are
//   drawn in its shader. carView: view.rain, setDropTint(c), setGlassScene(t), setOnWipe(fn). post.render({ glass: true }) copies the frame into post.view for it.
// js/fx/ssr.js: SsrPass (High only, wet roads); js/fx/post.js: PASSES.high + 'ssr', ssrOn(tier, wet), post.setWet(on), post.ssr
// js/audio/audio.js: setWeather({ rain 0..1, wet }), thunder(power, delay), splash(power), wipe(sweep s); rainMix(rain);
//   counts.thunder, counts.splash, counts.wipe, debug.weather { rain, wet, voices, recorded, splashes }
// js/save.js: conditions(trackId), setConditions(trackId, c); best, record, zoneBest, setZoneBest, ghost, setGhost take a last `road`
//   argument (default 'dry'); the dry keys are the old keys, other roads append '|damp' or '|wet'
// js/ui/hud.js: recordLabel(pass, road); setTrack({ ..., road })
// js/ui/menu.js: conditionsLabel(c), stepChoice(list, value, dir); option o.conditions = { get(trackId), set(trackId, c) }
// js/net/protocol.js: create and welcome carry time and weather (cleaned against the track; an old page or server sends neither)
// window.DRIFTLINE: start({ ..., time, weather }) saves them for the track; weather() -> { time, weather, road, rain, puddles }; audio
```

main.js: `conditionsOf(trackId)` is the room's conditions inside a room, else the saved ones. loadTrack sets the cached track's road,
builds the world, rain, storm and the wet post pass from the same conditions, so the look and the physics never disagree. Records,
ghosts and zone grades are kept per road. The title background keeps the last world's conditions. Mid-run changes are not offered.

## Kurogane Pass look (2026-12-23)

Additions for the pass. Where they differ from the sections above, these win. Circuits look as before.

```js
// js/world/photos.js: CC0 photo textures in textures/ (webp, made by dev/textures.html, listed in textures/CREDITS.md).
//   loadPhotos() once at start; photo(key, { normal, standIn }) -> Texture that starts as the drawn stand-in and swaps its image when
//   the file is there (a missing file keeps the stand-in); photosReady(maxMs) resolves then or after maxMs. PHOTOS = the keys,
//   FOLIAGE and foliageCell(name) = cells of the leaf atlas. Shared by all worlds: never dispose a photo() texture.
// js/world/passSections.js (pure): SECTIONS cedar|blossom|bamboo|cherry|village along the road, sectionMix(dist) -> { id: weight } (sum 1),
//   pickSpecies(dist, r), VIEWS + inView(dist, side, pad): stretches without trees on the valley side.
// js/world/trees.js: SPECIES, SHAPES, growTree(species, shape, 'near'|'mid'|'far'|'dot') -> cached BufferGeometry (never dispose), limits in
//   TRIANGLES; aTree = sway, shade, leaf. Local -z looks to the road; nothing hangs lower than 5.35 m there.
// js/world/foliage.js: wind, setWind(0..1), stepWind(dt), foliageMaterial({ bark, wood, leaf, through }).
// js/world/treeField.js: createTreeField(parent, trees, { at: [near, mid, far, dot] m, cast }): one level of detail per tree.
// js/world/forest.js: planForest(track, quality, heightAt, taken), dressTree(species, rnd, overhang), plantTrees(track, near, quality, heightAt,
//   taken): near row and forest ready to draw, nothing lower than 4.5 m over the asphalt.
// js/world/ground.js: coverAt(track, x, z) -> [litter, petals, bamboo litter, damp] 0..1 (zeros on circuits), stored per vertex as aCover
//   on the ground of a pass; ground, rock and wall materials; ribbon, chains, along for strips beside the road.
// js/world/places.js: planPlaces(track, heightAt) (pure), footprint(item) -> circles [{ x, z, r }], CLEAR_HEIGHT 5.5 over the road;
//   createPlaces(scene, track, terrain, quality, mood) -> { taken(x, z), plan, waterTime, update(dt, focus), dispose }.
//   Build it before the roadside: trees, rocks and bushes keep clear of taken(). Models in placeModels.js, water in water.js.
// js/world/roadsidePlan.js: planRoadside(track, quality, heightAt, taken); js/world/roadside.js: createRoadside(..., mood, taken).
// js/world/vista.js: createVista(...) -> { houses, update(dt, focus), dispose }: ridges fixed in the world 2 to 10 km away, a mist sea that
//   stays at least 36 m below the car, farmhouses and valley lights at dusk and night.
// js/world/life.js: lifeFor({ time, weather }) -> { birds, fireflies } (pure), createLife(scene, track, quality, conditions) -> { update(dt, focus),
//   dispose }: flocks and a kite by day, fireflies on dry nights.
// js/fx/leaves.js: createLeaves(scene, { tier, track, groundAt }) -> { update(dt, camera, car, others|null, look), reset, dispose, state };
//   LEAF_COUNTS, LEAF_KINDS. Create it after the world (it reads scene.userData.tone). Cars faster than 30 km/h lift the leaves.
// js/world/scenery.js: trees on circuits only.
```

## Graphics look (2026-12-23)

Spec `docs/superpowers/specs/2026-12-23-graphics-look-design.md`. Where it differs from the sections above, this wins.

```js
// js/world/quality.js: TIERS low|medium|high|ultra, tierOf(tier), tierSettings(tier) (frozen): shadow { size, range }, farShadow, beamShadow (px),
//   carCube, air, smoke, blurTaps, lens, ao, ssrSteps. Every effect takes its numbers from here; null or 0 = the tier does without it.
// js/world/sunShadow.js: the sun shadow of the whole pass, baked once per world into one map; the moving map near the car lies on top.
//   sunShadowUniforms + SUN_SHADOW_GLSL (float sunShadowAt(vec3 worldPos), 1 = lit), bakeSunShadow, attachSunShadow (passed to attachHaze as
//   `live`), castPart(mesh, { sun, beam, count }): which moving maps a mesh throws a shadow in (beam: shadow cameras with userData.beam, js/car/beam.js). world.sunShadow is null with a weak sun.
//   sunShadow.js and js/car/beam.js patch three's light chunk and throw if a three.js update changes it.
// js/car/beam.js: lampColor(carId) (linear, luminance 1), beamPattern(h, v), beamTexture(), createBeam(carId), BEAM (brightness and reach).
// js/car/carCube.js: createCarCube(renderer, tierSettings(tier).carCube) -> { update(scene, pos, dt), fill(scene, pos), texture, dispose }|null;
//   applySurroundings(group, { still? }) before the first compile of a car; still = other players' cars: same programs, still sky.
//   Not for showroom cars: the hall patches the same shader chunk.
// js/world/textures.js: asphaltTextures() -> { map, normalMap, old, oldNormal }, shared photos (roughness in the blue of the normal map).
// js/fx/skidmarks.js: createSkidmarks(scene, wheels) -> mark(..., ink, kind, maxGap), lift(wheel); KIND rubber|soil|water, kindOf(surface),
//   inkOf(surface, slip, load, speed). Marks fade after 75 s; on a wet road the tires leave a water trail of 5 s.
// js/fx/smoke.js: one pool for smoke, dust and spray; setLamps([{ x, y, z, r, g, b, power, range, dx?, dy?, dz?, cone? }]), at most 6.
//   scene.userData.smoke is its mesh. js/fx/smokePass.js SmokePass draws it from Medium up at a share of the screen size, softened against the
//   scene depth; on Low the mesh stays in the scene.
// js/fx/motionBlur.js: MotionBlurPass: blur from the depth and the last camera; movers = [{ key, matrix, center, half }] are boxes that move by
//   themselves (carBox(spec), carMatrix(out, car)), own car first, then nearestFirst(movers); the first MOVERS count. A cut of the camera skips one picture.
// js/fx/lens.js: LensPass: glare and ghosts of the sun disc, hidden by what stands in front of it (scene depth); off when a frame has its own grade.
// js/fx/air.js: AirPass: light in the air on High and Ultra: sun shafts through sunShadowAt, the own headlight beam with its shadow map, glow
//   around the nearest lit lamps, lightning. configure(tierSettings(tier).air|null), setWorld(world) reads look, sunShadow, lamps; frame(camera,
//   { beam, spotLight, flash }) -> false when nothing shines. Mood.air = density in 1/m. post.setAir(world); post.render(..., { lights }).
//   world.lamps = [{ x, y, z, street?, power? }] (lit ones only), world.flashLevel 0..1.5, view.spotLight = the light of the headlights.
// js/menu/hall.js: createHall(renderer) -> { step() (once per frame; draw only after it returned true), group, environment, lamps, turn(yaw), place(slot, footprint|null), mirror(scene, camera, { scale,
//   taps }), reflectIn(root), warm(scene), dispose }; hallPlan() (pure): what stands where. Its light is baked when the garage first opens.
// js/net/remote.js: remotes.setHeadlights(on): glow of the head lamps. Their body shell throws a shadow in the own headlights.
// js/menu/attract.js: on a road narrower than 13 m the title camera stays between the rails.
```
