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
| D input, sound, UI | `js/input.js`, `js/audio/*`, `js/ui/*`, `css/style.css`, `tests/input.test.mjs`, `dev/ui.*` |
| Coordinator | everything else |

Never edit a file you do not own. Put requests in your report.

## Track: `js/track/buildTrack.js`, `js/track/trackDefs.js`

```js
export const TRACK_DEFS: TrackDef[];              // phase 1: one entry, id 'proving-ground'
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
export const CAR_SPECS: { kaido86: CarSpec, brawlerV8: CarSpec };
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
  setView(mode) /* fits cabin, lining, arms and gauges to the camera */, setHoodView(on) /* old name */, dispose() };
export function createWorld(scene, track, opts?: { quality?: 'low'|'medium'|'high' }): {
  update(dt, focus: {x,y,z}), dispose() };                       // lights, sky, fog, road, walls, scenery; shadows follow focus
export function createChaseCamera(camera): {
  update(car, dt, track), snap(car, track), cycle(): string, mode: 'chase'|'drift'|'far'|'hood'|'cockpit',
  cycleFov(): number, fov: 80..120 /* horizontal degrees */, eye: {x,y,z}, shake(amount 0..1) };
export function createFx(scene): {
  update(car, dt, camera), sparks(pos, nx, nz, impact), clear(), dispose() };  // smoke, spray, skid marks, flames, all read from CarState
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
export function createAudio(): {
  unlock(),                         // call from a user gesture
  startEngine(spec), stopEngine(),
  update(car, dt),                  // engine, tires, wind, boost from CarState
  sfx(name: 'wall'|'shift'|'land'|'bank'|'lost'|'lap'|'checkpoint'|'click', intensity = 1),
  setVolume(v 0..1), suspend(), resume() };
```
Everything is a safe no-op before `unlock()`.

## HUD: `js/ui/hud.js` (menu: see Phase 3, `js/ui/menu.js`)

```js
export function createHud(root, track): {
  update({ car, drift, race, manual, mode }), onDriftEvent(e), onRaceEvent(e), clear() /* drop the running message */, setVisible(v), dispose() };
hud.setTrack(track, { record }?)   // phase 3: switch the minimap and lap display to another track
hud.setRecord(time|null)
// js/ui/startPanel.js was replaced by createMenu (Phase 3).
```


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
view.setHeadlights(on: boolean): void    // two spot lights plus glowing lenses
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
