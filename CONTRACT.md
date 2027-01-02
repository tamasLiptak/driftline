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
export const TRACK_DEFS: TrackDef[];              // the tracks of the game: Kurogane Pass (default), Hagane Harbor
export const ARCHIVED_TRACKS: TrackDef[];         // Redline Circuit, Proving Ground: kept and tested, never loaded by the game
export const ALL_TRACKS: TrackDef[];              // both lists, for tests and dev pages
export function buildTrack(def: TrackDef): Track; // deterministic
export function* buildTrackSteps(def: TrackDef);  // the same in steps, see js/track/steps.js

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
export const CAR_SPECS: { kaido86: CarSpec, brawlerV8: CarSpec, raijinGt: CarSpec, valkor: CarSpec };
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
  score, multiplier: 1..5, boost /* 0..100 */, bestScore, totalScore,
  dry: boolean,           // the bar ran empty with the button held: no new ignition until it is released
  reset(keepBoost = false): void
}
/** DriftEvent */ { type: 'start' } | { type: 'end', reason: 'clean'|'wall'|'spin', score }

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
A running drift fills `boost` directly (at most 19 % per second, firing burns 33) and it can be fired in the same drift, from
10 % on. Boost already earned stays after a wall hit or a spin; score and multiplier of that drift are lost.

The clock starts when the car first crosses the start line.

## View: `js/car/carView.js`, `js/world/world.js`, `js/fx/*.js`

```js
export function createCarView(scene, spec, opts?: { color?: string, driver?: boolean /* default true; false: empty car, garage and car photos */ }): {
  group, eye: {x,y,z} /* driver's eye, car space */, update(car, dt), setVisible(v), cockpit, figure /* driver from outside, or null */,
  setView(mode) /* fits cabin, lining, arms and gauges to the camera; the driver is seen in every view but 'cockpit' and 'hood' */, setHoodView(on) /* old name */, dispose(),
  flare(intensity 0..1, first, lift) /* one pop flame on every tip; lift: bigger */, resetFx() /* clears flames and embers */,
  compile(renderer, camera) /* flame shaders up front; main.js calls it once per new view */ };
// js/car/flames.js: ray-marched nitro jet (blue, shock diamonds) and pop fireballs (orange), 40 embers per car, one PointLight per car
// that always exists (intensity 0 when idle, so the light count never changes). Hidden in the cockpit view.
export function createFlames(tips, parent, { light = true } = {}): { update(dt, nitroPower, rpm = 0.75 /* 0..1, flicker */), flare(intensity, first, lift), shine /* brightness, also while hidden */, reset(),
  compile(renderer, camera), dispose(), light, pools, setHidden(on), setTips(tips) };
// setTips: new pipe positions (garage exhaust): one flame per tip, old flame materials disposed, the one light moves
// between the pipes. pools.bursts = the number of tips.
export function flameLook(kind: 'nitro'|'pop', t): { length, width, glow, core, edge };
// js/car/backfire.js: exhaust pops after a throttle lift, at the limiter and at a hard upshift; one event drives the flame and the bang.
export function createBackfire(spec, seed = 1): { update(car, dt): Array<{ kind: 'pop', intensity, first, cause: 'lift'|'limiter'|'shift' }>, reset() };
// js/car/mirrors.js: one wide picture of what is behind the car, shared by the rear-view and both door mirrors of the cockpit view.
// tierSettings().mirror = { width, every } or null (Low, Medium): the glass then shows a still road, hills and sky in the scene's colours.
export function createMirrors(renderer, settings): { texture, crop(name, aspect?), update(scene, car, dt), warm(scene, car), dispose() } | null;
export function showMirrors(group, mirrors | null): void;   // main.js: on a view change and after a world is loaded
// scene.userData.smoke.userData.seenFrom(camera) (js/fx/smoke.js) gives the smoke for the camera that looks back.
// js/car/wear.js: what a run does to a car's looks, every value 0..1, pure numbers. The views pass brakes to the wheels and dust, soil and
// wet to the paint (carView.js: view.road = world.look, resetFx() cleans; remote.js: update(net, camera, dt, look)). Other cars of one
// look share a paint and so its dirt; brake heat is per wheel.
export function createWear(): { update(car, dt, road?: { wet, rain }), reset(), brakes: Float32Array(4), dust, soil, wet };
// js/fx/nitro.js: nitro envelope (distortion amount) and moments for the nitro sounds. A gap under REIGNITE_GAP (0.6 s)
// resumes without a new kick; running dry while the key is held is 'empty'.
export function createNitro(): { update(firing, held, bar, dt): { amount 0..1, moment: null|'start'|'resume'|'end'|'empty' }, reset() };
// js/car/carPaint.js: createCarPaint({ map, gaps, design }) → MeshPhysicalMaterial: finishes, panel gaps, carbon bonnet and dirt in one
// program, all by uniforms. userData: setColor(hex), setFinish('gloss'|'matte'|'pearl'), setDirt(dust, soil, wet) each 0..1 (0 = clean),
// open(box | null) leaves out the skin under the glass (box in body space: seat.open, its front corners cut off at the pillars: slant), setBonnet(open) leaves out the bonnet (garage),
// setCarbonBonnet(on), dirt = { uDirt, uDirtCar } for other parts. createCarbon(dirt?) → bare carbon for wings and lips.
// applyDirt(material, uniforms), before its first compile: parts in body space take paint.userData.dirt, wheels
// { ...dirtUniforms(), uDirt: paint.userData.dirt.uDirt } (evenly dirty); setDirt of the paint then drives them all.
// js/car/paint.js: gapLines(body, id) → { on: 'flank'|'top', pts, bonnet }[] in metres; gapField(body, id) → DataTexture in the layout of
// the paint map: red = mm to the nearest gap (128 = on it, 127 steps = GAP_RANGE), green = inside the bonnet, blue = the distance
// without a sign. One per car id, shared by all its models: nobody disposes it.
// js/car/cockpitGt.js, cockpitRetro.js, cockpitMuscle.js, cockpitModern.js: the cabins of the Raijin, the Kaido, the Brawler and the Valkor,
// chosen by STYLE[id].cabin ('gt' | 'retro' | 'muscle' | 'modern') in cockpit.js; shared parts in cockpitParts.js, seats (LOOKS) and
// the roll cage of the Kaido (rollCage) in seats.js.
// screenShroud(B, seat, end, half, t, rise) in cockpitParts.js: dark cover from the dash to the foot of the windscreen, so no body colour
// shows there; rise lifts it in the corners.
// gtCabin(), retroCabin(), muscleCabin() and modernCabin() return { group, update(car, dt), geos, mats, textures };
// the owner disposes the last three. Remote cars get the seats, a driver with a steering wheel and
// the lining of the body for door cards, but no dash; their skin is open under the glass, as the player's.
// js/car/interiorTextures.js: cabinSurface(light, kind, o?) for every surface of a cabin, cabinPicture(light, map, lit) for printed panels, UV and
// STITCH for the seams. js/car/cabinMaterial.js: the one shader behind them, cabinLight(seat) its light through the windows, armMaterial for glove
// and sleeve. js/car/cabinShade.js: bakeShade(seat, geometries, { solids, lamps }) stores in each vertex how much light gets there.
// js/car/lamps.js: lamps as geometry behind DESIGNS[id].cuts; lit parts go into the head and tail buckets. js/car/solids.js: proGrid, proSweep,
// loftRings turn a formula into a mesh.
// js/car/engines/raijin.js, kaido.js, brawler.js, valkor.js: one engine per file, { accent, wideCore?, slam?, *build(m, F, { turbo, intake }) }, yields between
// its pieces; engines/parts.js: Mold (collects shapes into one mesh, the surface stored per vertex) and the parts every bay needs.
// js/car/stance.js: pure data. The view lowers the body by drop, pushes each wheel out by spacer and tilts it by
// camber (front, rear). A bump stop lifts body and eye when a tire would rise more than 12 mm into its arch.
export const STANCE: { [carId]: { drop: number /* m */, spacer: [front, rear] /* m per side */, camber: [front, rear] /* rad */ } };
export function stanceOf(id): STANCE[id] /* the Kaido's for an unknown id */;
export function createWorld(scene, track, opts?: { quality?: 'low'|'medium'|'high'|'ultra' }): {
  update(dt, focus: {x,y,z}), dispose() };                       // lights, sky, fog, road, walls, scenery; shadows follow focus
export function createChaseCamera(camera): {
  update(car, dt, track), snap(car, track), cycle(): string, mode: 'chase'|'drift'|'far'|'hood'|'cockpit',
  fov: 80..120 /* horizontal degrees */, eye: {x,y,z}, shake(amount 0..1),
  look(x, y, back = false) /* the player looks around, -1..1, + = right and up; every view but 'hood'; back: straight back at once, every view; with track.wallsNear the outside camera stays in front of rock faces */ };
export function createFx(scene): {
  update(car, dt, camera, others?, lights?), sparks(pos, nx, nz, impact), clear(), dispose() };  // smoke, spray, skid marks, flames, all read from CarState
```

## Input: `js/input.js`

```js
export function createInput(target = window): {
  read(dt, speed /* m/s */): {
    throttle, brake, steer, handbrake, boost: boolean, shift: -1|0|1,   // held values, steer smoothed
    lookX, lookY,                                                       // looking around, -1..1, + = right and up; swings back by itself
    lookBack: boolean,                                                  // held
    flash: boolean,                                                     // headlight flash, held
    signal: 'left'|'right'|'hazard'|null,                               // turn signal key, one read
    bumper: 'left'|'right'|'hazard'|null,                               // the same from LB and RB; main.js drops it with a manual gearbox
    camera, reset, restart, pause, back, radio, song, window },                          // edges, true for exactly one read
  lookSpeed: number /* sensitivity of looking around, 1 = normal */,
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
| Camera | V | D-pad up |
| Look around | move the mouse | right stick |
| Look back (hold) | C | press the right stick |
| Headlight flash (held) | H | D-pad down (at a pump: opens the choice) |
| Turn signal left / right | J / L | LB / RB (automatic gearbox) |
| Hazard lights | K | LB and RB together (automatic gearbox) |
| Radio on / off | R | D-pad left (at an open pump: the choice) |
| Radio: next song (turns it on too) | N | D-pad right (the same) |
| Reset | Backspace | B |
| Restart | T | Y |
| Pause | Esc / P | Start |
| Back (menus) | Esc | B |

## Audio: `js/audio/audio.js`

```js
export function createAudio(opts?: { context?: BaseAudioContext /* offline tests */,
                                      samples?: object|Promise<object> /* instead of loadSamples(); {} = synth only */,
                                      onSong?: (title|null) => void /* the radio went on by itself; null: no song loads */ }): {
  unlock(),                         // call from a user gesture; builds the graph and starts loadSamples() once
  startEngine(spec), stopEngine(),
  update(car, dt),                  // engine, tires, wind, boost from CarState
  sfx(name: 'wall'|'contact'|'shift'|'land'|'bank'|'lost'|'lap'|'checkpoint'|'click'|'relay', intensity = 1), // relay: of the turn signals, 1 closes, 0 opens
  setVolume(v 0..1), suspend(), resume(),
  playMusic('menu'), stopMusic(quiet) /* quiet: no radio yet, until the next stopMusic() */, playIntro(), stopIntro(), setMusicVolume(v 0..1), hushMusic(hidden), // js/audio/music.js: intro once, then the loop; remembered before unlock()
  setRadio(on), nextSong(), radio: { on, station, title, playing }, // js/audio/radio.js, see below; remembered before unlock()
  setTunnel(inside 0..1),   // every frame on a track with tunnels: exhaust and turbo louder and harder (TUNNEL), own reverb and echo
  setEnvironment(kind: 'open'|'forest'|'rock'|'stands'|'hall', tunnels = false /* prepare the reverb for setTunnel */),  // reverb surroundings; unknown -> 'open'; remembered before unlock()
  pop(intensity 0..1, when, first, lift), // one exhaust pop (from js/car/backfire.js); lift: a hard shot, the engine steps back (LIFT in engine.js); no-op before unlock or without an engine
  nitro(moment: 'start'|'resume'|'end'|'empty'),          // nitro sounds (from js/fx/nitro.js); the burn loop follows car.boosting
  setView(kind: 'outside'|'cockpit'),                     // interior sound, 150 ms crossfade; remembered before unlock()
  setWindow(open 0..1, moving -1|0|1),                    // side windows, once per frame: lets the outside into the cockpit, wind by speed, motor; remembered before unlock()
  setParts({ turbo?: boolean, intake?: 'stock'|'cold-air' }),  // prepared engine parts, off by default
  loaded(): Promise<{[key]: AudioBuffer}>,                 // the recordings that loaded ({} before unlock() or if none did)
  debug: { graph, habit, env, counts } };                  // debug and offline tests only

// Pure helpers, tested in tests/tires.test.mjs:
export function createHabituation(opts?): { step(slip 0..1, slipAngle rad, dt), level /* 1..0.5 */, bright /* 1..0.55 */, amount };
export function createGrainPlan({ duration, edge?, minLen?, maxLen?, maxRate? }, random?): { next(): Grain, restart() };
export const ENVIRONMENTS: { open, forest, rock, stands, hall };   // { length, rt, predelay, damp, wet, early: [[s, level]], slap? }
export function makeImpulse(kind, sampleRate, random?): [Float32Array, Float32Array];  // unit energy
```
Everything is a safe no-op before `unlock()`.

Car radio (`js/audio/radio.js`): `RADIO_SONGS` one after the other through one streaming media element, loaded when it first plays. It plays only between `stopMusic()` (a run
begins) and `playMusic()` (menus), so never together with the menu music; `suspend()` holds the song in the pause, it runs on through restart, result and a car change.
Outside: the clean stereo song. `setView('cockpit')`: through `createCabin(ac, RADIOS[carId])`, the speakers of the car set by `startEngine(spec)`; every car needs an entry in `RADIOS`
(`level` makes them equally loud). Own path past the limiter (`RADIO_LEVEL`), then one last guard limiter for the sum; while it plays everything else steps back by up to 8 dB (`RADIO_DUCK`); under the Music and the master volume. `save.get().radio`, default false. Rooms: nobody hears the radio of the others.

Engine voice (`js/audio/engine.js`, used by audio.js): `createEngineVoice(ac, dest, noise, spec /* .parts optional */, samples = {}, { intake?, turbo?, valves? }) -> { update(car, dt), stop(), setSamples(samples), pop(intensity), setParts(parts) }`.
It no longer schedules lift-off pops itself: they come from `js/car/backfire.js` through `audio.pop`. Shifts and the limiter only tick quietly.
While `car.boosting` the engine is 2-3 dB louder and rougher. Turbo and cold-air intake are built only when fitted.
Turbo, per car in `PROFILES.<name>.turbo` (fields at `TURBO` in the file): whistle (loudest while it spools up), whine and rush (steady under boost), and what a lift or an upshift does:
`flutter` (Kaido short and bright, Raijin long "stu-tu-tu") or `valve`, a blow-off valve (Valkor "phew", Brawler long and deep). `flutterPlan(boost, { shift, style })` gives the beats.
Four outputs: exhaust into `dest`, intake (honk, roar) into `intake` (default `dest`), turbo into `turbo` (default `intake`), valve gear into `valves` (not built without it; other cars and
the garage preview leave it out). audio.js balances them per view: the exhaust is dull in the cockpit, the intake steps forward, the turbo keeps its highs.
The throttle is heard as level (`coast`), brightness (`bite`, a high shelf over synth and recordings) and intake. All numbers that make a car
itself are in `PROFILES`: `coast`, `bite`, `answer`, `honk`, `gulp`, `valves`, `shift { cut, blip, kick }`, `limiter { hz, floor }`, `turbo`.
Optional: `grind` [level, dry level] (a hoarse, saturated exhaust under load), `turbo.stock` (share of the turbo sound without the part),
`pop.gain`, `pop.duck` and `pop.crackle` (louder bangs with a dry crack on top). `pop.bangs` and `pop.trains` name recordings of its own. The Valkor (`twin`) uses them all; it idles and pulls away on the recordings of the six and has its own from 2100 rpm (`twinMid`, `twinHigh`).
Every engine plays four recordings `<four|six|v8><Idle|Low|Mid|High>` over its whole range: `engineLayers(name, rpm)` crossfades neighbours
(`LAYER_FADES`) at equal power, `engineMix(name, rpm, load)` sets recordings against synth. All start together on the same firing phase and are
pitched by the same engine speed, so they stay in step. `fourCoast` takes over from the others with a closed throttle. If one recording of an
engine is missing, that engine stays fully synthesized. Filters of the voice run at `k-rate`, which halves its load.
An entry with `loop: [start, end]` (seconds) is already seamless between these points and is played with `loopStart`/`loopEnd`.

Recordings (`js/audio/samples.js`, files in `audio/`, credits in `audio/CREDITS.md`):
`loadSamples(ac)` fetches and decodes `SAMPLES` (four per engine as above, `fourCoast`, `tireSqueal`, `tireSqueal2`, `tireSqueal3`, `tireChirp`, `nitroIgnite`, `nitroGas`, `nitroFlame`, `nitroBang`, `nitroEnd`,
`handbrake`, `shifter`, `thud`, `fireRoar`, `exhaustBang`, `exhaustCrack`, `exhaustCrackle`, `turboBeat`, `turboBeatBig`, `turboBeatSmall`, `turboPhew`, `turboDump`, `twinMid`, `twinHigh`, `twinBang`, `twinCrackle`, `rainLight`, `rainHeavy`, `thunder`, `splash1`-`splash3`, `waterfall`, `creek`, `birdWarbler`, `birdWren`, `birdTit`, `birdCrow`, `birdKite`) once after unlock; a file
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
(initiation, transition, direction change) brings it back within 0.3 s. Tires letting go on dry tarmac play one of six recorded
chirps (`tireChirp`, `debug.counts.chirp`), again only after they gripped. Front tires pushed wide scrub and sit higher than sliding rear tires.
Damp sizzles and keeps 30 % of the squeal, wet hisses wide, a puddle adds a deep wash. Gravel and grass as before.

Weather: `setWeather` mixes `rainLight` and `rainHeavy` by `rainMix(rain)` (equal power), each looped twice at slightly different
speeds; if one is missing, or until they arrive, three noise bands play. `thunder` plays its recording slower and duller with distance over
a synthesized rumble, near strikes crack first. `splash` picks one of three recordings, never the last one again. Wipers are synthesized:
`wipe(sweep)` is called by the glass drops at the start of every sweep and is heard only in the cockpit view.

Nature (`js/audio/nature.js`, user, 2026-12-25): `audio.setNature(world.nature)` on every track load, `{ water: [{ kind, points }], birds: 0..1, time, live?(ear) -> { birds, time } }` or null
(archived tracks); `audio.updateNature(ear, world.kite)` once per frame while driving. `stopEngine`, `suspend` or missing calls silence it.
Water (`WATER`): one looping voice per kind inside its range, at the point nearest to the camera. Birds (`BIRDS`): single calls from a perch around the
car with 3-9 s between visits (longer in drizzle), chosen by `pickBird` and never the same bird twice in a row; none at night, in heavy rain and in a
storm (`lifeFor` of `js/world/life.js`). The kite calls only while the drawn one is in the sky near the car. Water and birds have separate cockpit filters.
Missing recordings: noise bands and whistled notes. `debug.nature` = { water, recorded, birds, counts }.

Harbour (`js/audio/harbour.js`): in the port `world.nature` is `{ places: [{ kind, points, on 0..1 }], shots: [{ kind, x, y, z, power }] }`, live objects of
`js/world/port/sounds.js` (pure logic on the clocks of plan.js, so a box is heard when it lands). `PLACES` are loops at the nearest point (surf, lap, crane,
stacker, freight, railcar, heli, flare, steam, generator, city, vents, weld, works and grind in the dock hall, roof, beat: the music of the meet, `beatBuffer(ac)`), `SHOTS` single sounds that arrive after distance / 343 m/s (clang, land, horn,
foghorn, trainhorn, gull, burst, breaker: a sea over the wall, `falls` s until its water comes down), at most `VOICES` at once. `shots` holds those of the last `port.update` only: read it once per frame. Recordings with
`place: 'harbour'` in `SAMPLES` are fetched when the port is loaded, each has a synthesized stand-in. `audio.updateNature(ear, kite, inside)`: `inside` 1 in the
hall switches the reverb to 'hall' and turns the rain down (not on a track with tunnels). On the expressway `world.nature` is `sounds` of breakers.js: surf under the bridge in a storm, a breaker for every blow; `also` in `SAMPLES`: a second place that fetches the recording. `debug.harbour` = { loops, recorded, shots, counts }.

Reverb: one ConvolverNode fed by the loops (0.6) and sfx (1.0) buses through a 180 Hz highpass, returning
into the volume stage. Impulses are generated in code (stereo, 1.0-1.6 s) and swapped on change with a short
duck. `js/main.js` sets it per track: proving-ground 'open', redline-circuit 'stands', kurogane-pass 'rock', hagane-harbor 'open'.

Car sounds (2026-12-17): cockpit view (exhaust lowpass and cabin boom at a pitch per engine, `CABIN`, which also tunes the gear change, quieter duller tires, louder mechanics), curb rumble
(`CURB_STRIPE` = 1.5 m), gear whine (`whinePitch(car)`), handbrake pull and release (rate-limited), shifter clunk on `shift`,
landing thud, suspension bottoming and soft cockpit bumps. Every sound has a synthesized fallback. Offline tests use the
pure-JS renderer in `tests/helpers/webaudio.mjs`.

## HUD: `js/ui/hud.js` (menu: see Phase 3, `js/ui/menu.js`)

```js
export function createHud(root, track): {
  update({ car, drift, race, manual, mode, signals? /* lamps of js/car/signals.js: the arrows */ }), onDriftEvent(e), onRaceEvent(e), clear() /* drop the running message */, setVisible(v), dispose() };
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

HUD in the look of the menu (2027-01-01): same API, replaces the picture above. Top left the time, with the
record (pass), last and best lap (circuit) or this run and best chain (traffic) under it; top right the way to go (lap, distance
to the finish, distance driven, or the position in an online race); messages as slabs; bottom
left the map, a slanted window about 420 m wide (CAR_X, CAR_Y, OVER and SLANT in `js/ui/minimap.js` match `css/hud.css`); bottom right
gear, speed, rpm as a bar up to the redline (pink from 90 %) and boost. Sizes in `--u`; `--hud-map` and `--hud-gauge` scale map and gauge.

```js
// js/ui/finish.js: createFinish() -> { el, show(text, record), clear() }: "FINISH" over the line, a child of the HUD; FINISH_TIME (real s until the
//   result), finishPace(t): how fast the world runs then. Alone only; in a room the word comes too, but time goes on.
// js/ui/hudMotion.js: createHudMotion(el, parts) -> { update(motion, yaw, dt), reset(), dispose() }: each part of the display swings in springs of its own
//   with what pushes the driver (motion = createDriverMotion(), given to hud.update with yaw and dt; null: off); createPush(), createPane(): the same without a page.
// js/ui/boostBar.js: createBoostBar() -> { el, update(share, firing), dispose() }: the boost bar on a canvas (.g-fire), blue like the nitro flame; firing: hot end, orange fire, glow behind it
// js/main.js: finishRace() -> FINISH_TIME -> finishWipe (pink sweep) -> showResult(); js/menu/attract.js setup(..., { cool: true }) lets the car
//   slide to a stop and films it from the front ('hero').
// js/fx/intro.js: createIntro(renderer) -> { on, time, covers, warm(view, lamps, camera), start(view, lamps, { inside, calm }), step(dt) -> true when over, stop(fade), voice(car),
//   film(camera, car, track), draw(camera), dispose() }: a run begins in the dark: headlights, outline and one rev of the own car, then the place around it appears and the
//   camera goes round to the player's view. Drawn over the finished frame, so it changes no light of the world. INTRO has the times, AMBIENT the light around the car ('paint': its own colour, 'cool': the first one, kept). The lamps are white first and come on with the hit of the sound (audio/intro.wav). When it is over the radio starts and the display fades in (hud.setVisible(true, true)).
// js/main.js: loadRun() -> beginIntro() (from the menu, a room or a new track of the room; not on restart, respawn or a run that begins in the pause) -> endIntro(true).
//   It cannot be skipped, Esc still pauses. The car is held, a room race ends it at '3', and the room only sees the car stand there.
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
  pad?: Rect|null /* the pass has none */,
  place?: 'harbour' /* what stands around a circuit; none: grass, trees, stands. Scenery follows the graphics tier */,
  roofed?: [from: number, to: number][] /* m along the road under a roof: always dry */, paved?: boolean /* paved up to concrete walls: no curbs, grass or gravel */, runoffOutside?: number /* m to the wall on corner outsides */ }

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
world.headlights: boolean                // true at dusk; changes while world.day runs

/** Car view: js/car/carView.js, new */
view.setHeadlights(on: boolean): void    // one spot light with a low beam picture plus glowing lenses
view.setBeamShadow(px: number): void     // shadow map of the headlights, 0 = none; only while a world loads
view.beam: { position, direction, right: Vector3, color: Color, power: number }    // world space, power 0 when off
view.update(car, dt)                     // unchanged; hands now follow js/car/steeringHands.js

/** Driver's arms: js/car/arm.js (glove and jacket sleeve, two draw calls per arm; plain arms of hands.js if a file is missing) */
export async function loadArms(read?): Promise<boolean>   // once, behind the loading screen; main.js waits at most 4 s
export function createArm(side, carId, light, shade): { mesh, rig, pose(shoulder, frame, open, grasp?), dispose() }
//   grasp: { pose: 'rim'|'lever'|'knob'|'button'|'relaxed', amount: 0..1, turn?: rad the hand is tipped on the rim (mixes in 'rimTop') }
// models/glove.bin, models/sleeve.bin (js/car/skinFile.js encodeSkin/decodeSkin) and textures/glove-*.webp, sleeve-*.webp are made by
// node dev/hands/glove.mjs and node dev/hands/sleeve.mjs; dev/hands.html shows the glove. The LEFT hand is stored, the right one is mirrored.

/** Steering hands: js/car/steeringHands.js (pure, no three.js) */
export const WHEEL_RATIO = 7.5;          // wheel angle = steerAngle * 7.5
export const LEVER_AT = 0.5;             // right.lever from here on: closed hand at the grip, the handbrake turns with it
export function createSteeringHands(): {
  update(wheel /* rad, + = clockwise as seen by the driver */, handbrake /* 0..1 pull */, dt,
    more? /* { gear: -1|1.., boost: 0..1, calm: 0..1 (driverMotion) }, all optional; pass one reused object */): void,
  reset(wheel = 0, gear?): void,         // new run: both hands on the rim, the stick in its gate, nothing goes on moving; no gear: the next update places the stick
  left:  HandState, right: HandState,
  stick: { x: -1..1, y: -1..1 }          // gear lever: x across the gates (-1 = 1 and 2, 0 = 3 and 4, 1 = 5 and R; + = passenger),
}                                        // y along them (1 = forward: 1, 3, 5; -1 = back: 2, 4, R); 0, 0 = neutral or no gear known
/** HandState */
{ grip /* rad on the rim, 0 = 12 o'clock, + = clockwise, in WORLD wheel space */, offset /* grip - wheel */,
  attached: boolean, open: 0..1 /* fingers; 0.6 in the air, 0.5 loose round the spinning rim */,
  moving: 0..1 /* regrip progress, 0 = idle */, lift: 0..1 /* off the rim */, onLever: boolean,
  mode: 'held'|'move'|'free'|'lever'|'shift',   // free: the rim runs through the loose hand, which stays at it (lift 0)
  lever: 0..1, knob: 0..1,                      // right hand only: 0 = on the wheel, 1 = lever pulled / hand on the knob
  button: 0..1 /* this thumb presses the nitro button on its upper spoke */,
  rest: 0..1 /* phase of one idle finger play, flat at both ends; wraps 1 -> 0 */ }
// Order: handbrake, steering, gear change, nitro, idle. Gear change: 0.24 s to the knob, stick 0.10 s (+ 0.04 s per gate across), wait 0.35 s
// (0.6 s after a downshift), 0.26 s back. The stick always arrives; it moves alone when |wheel| > 1 rad, the wheel is fast, the left hand does not
// hold or the handbrake is pulled. Nitro: one thumb, left one first, only within 0.2 rad of its home place on the wheel and |wheel| < 0.6 rad.
// Fingers first: a hand leaves rim, knob or handbrake with open fingers and closes them when it is there: open >= 0.5 whenever lift > 0.05,
// >= 0.45 for knob 0.02..0.97 and lever 0.02..0.43. Regrip 0.14..0.19 s. Handbrake: the hand has closed on it after 0.24 s, then 0.12 s of pull;
// 0.12 s and 0.24 s back. The way (lever 0..0.5) and the pull (0.5..1) are two moves, each with a soft start and end. A tap ends in a full pull
// if the hand was half way there, else the hand turns round. Only the picture: the car brakes at once.
// Place, speed and acceleration of knob and lever have no step; the frame rate does not change the path (steps of at most 1/240 s).

/** Driver's body: js/car/driverMotion.js (pure, no three.js) */
export function createDriverMotion(): {
  update(car /* CarState or a drawn copy (applyFrame); missing fields = 0 */, dt /* 0 freezes */): void, reset(): void,
  sway: { x, y, z },            // m, shoulders in body space (+x left, +y up, +z forward): |x| < 0.03, |y| < 0.015, z -0.01..0.025
  elbow: { left, right },       // rad, + = away from the body, |v| < 0.2
  hand: { x, y, z },            // m, shake of the rim and the hands on it, length < 0.003
  tight: 0..1,                  // how firmly the hands grip
  calm: 0..1                    // 1 = straight or standing with nothing to do
}
// Forces come from the change of car.vel between frames, along car.left/up/forward. A jump of car.pos (start), a car that stands from one frame to the next
// (put back on the road) or a frame over 0.25 s pushes nothing. reset(): the driver sits still at once.

/** Controls of a car: js/car/controls.js. One state of what the driver does; the cockpit makes it, the driver seen from outside shares it. */
export function createControls(spec): { hands /* createSteeringHands */, motion /* createDriverMotion */, turn /* rad, drawn wheel */, brake /* rad about x, the drawn lever: 0.25 at rest, -0.38 pulled */,
  update(car, dt), reset() };
export function stickOf(carId, seat): { knob, pivot, pose }   // gear lever of a car without a cockpit (at most 4 mm beside the drawn one)
export function stickAt({ foot, knob, pose }), leanStick(stick, at, out), brakePivot(seat), brakeGrip();   // TILT, BRAKE_LEN
// cockpit.controls: these of the own car. cockpit.update(car, dt) always turns the wheel, levers and shake; arms, dials and trim only in the cockpit view.
// js/car/driverHands.js: options makeArm (default createArm), shoulders ([left, right] at rest) and opens (default true; false: fists that never open), so that it also moves the limbs of the figure.

/** Driver seen from outside: js/car/driverFigure.js */
export function createDriverFigure(carId, seat, spec, { wheel = false /* a plain steering wheel, for cars without a cockpit */, controls /* default: its own */ } = {}):
  { mesh /* one skinned mesh, body space */, bones, update(car, dt), setVisible(on), reset(), dispose() };
// mesh.visible = false: update() does nothing. In the first frame after that he sits as if he had moved all the time (shared controls), or starts
// afresh (his own). Shared controls are updated by their owner BEFORE the figure. seat: an object of its own per car ({ ...model.seat }): the light
// in the cabin follows it. Shape: js/car/driverShape.js createDriverMesh(); geometry and pictures are shared per car id and stay, skeleton and
// material are per car, one program ('driver'), built in warmUp(). No shadow. Not in the garage, the ghost car, or the photos (dev/photos.mjs --driver).
/** Where he looks: js/car/driverLook.js (pure, no three.js) */
export function createDriverLook(): { update(car, dt /* 0 freezes */), reset(), yaw /* rad, + = left, |yaw| < 1.2 */, pitch /* + = down */, roll /* + = to the right */ };
// Toward the way the car travels, ahead of it when a slide builds up, a little to where the front wheels point; over the shoulder in reverse; ahead at a standstill.

/** Menu: js/ui/menu.js */
export function createMenu(root, {
  tracks: Array<{ id, name, kind, laps, mood, blurb, lengthKm /* from the outline polyline */, outline }>,
  cars: CAR_SPECS, save, view: { min, max, fov(): number, onFov(deg) },
  onStart(config /* { trackId, carId, mode, manual } */), onResume(), onRestart(), onQuit(),
  onScreen(name /* 'title'|'home'|'drive'|'track'|'garage...'|'online'|'settings...'|'controls'|'pause'|'result'|null */)
}): { showTitle(), showPause(), showResult(result), hide(), visible: boolean };
/** result */ { trackId, trackName, mode, carId, carName, total, bestLap, laps, newRecord: boolean }

/** Save: js/save.js */
export function createSave(storage = globalThis.localStorage): {
  get(): { trackId, carId, mode, manual, camera, fov, lookSpeed },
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
Motion blur switch (`save.get().motionBlur`, default true), `hudMotion()` and `onHudMotion(on)` for the swinging display (`save.get().hudMotion`, default true).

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
sceneryKind(def) -> 'pass' for a pass and a port, else 'circuit'; sceneryQuality(kind /* 'pass' | 'circuit' */, tier) -> tier for a pass, always 'medium' otherwise   // js/world/quality.js
planRoadside(track, quality, heightAt) -> Array<{ kind, x, y, z, yaw, scale, variant, side, dist }>  // js/world/roadsidePlan.js, pure
  // kind: 'rock' | 'retaining' | 'gutter' | 'undergrowth' | 'delineator' | 'chevron' | 'warning' | 'kmpost' | 'pole' | 'treeNear'
SOLID_KINDS   // Set of kinds that look like hard obstacles: always behind the wall line
createRoadside(scene, track, terrain, quality, mood) -> { items, update(focus), dispose() }   // js/world/roadside.js
createVista(scene, track, terrain, quality, mood) -> { update(dt, focus), dispose() }  // js/world/vista.js: ridgelines, valley mist, village and house lights
bakeCells(parent, material, pieces, { cell, hideAt, order })  // js/world/instances.js: static pieces merged per cell
bundleStill(roots) -> { bundles: { mesh, list }[], dispose() }  // js/world/bundle.js: still meshes of one parent and material drawn in one call; the meshes leave the scene, their `visible` still shows and hides the piece. world.js uses it for the expressway
```

`createWorld(scene, track, { quality })` maps `quality` through `sceneryQuality(track.def.kind, quality)` and builds
roadside and vista for passes only.

## Garage (2026-12-17)

Additions for the garage. Where they differ from the sections above, these win.
Spec `docs/superpowers/specs/2026-12-17-garage-design.md`, plan `docs/superpowers/plans/2026-12-17-garage.md`.

### Build: `js/car/build.js` (pure data)

```js
// Build = { paint: 0..12, livery: boolean, wheel: 'stock'|'six'|'split'|'mesh'|'dish', wheelColor: 0..2,
//           wing, front, bonnet, exhaust: body part ids per car (BODY_PARTS), 'stock' first = today's car,
//           finish: 'gloss'|'matte'|'pearl', carbonWing, carbonFront, carbonBonnet: boolean (look only),
//           turbo: boolean, intake: 'stock'|'cold-air', suspension: 'stock'|'coilover', tires: 'street'|'grip'|'drift' }
CAR_IDS, PAINTS /* 13 {id,name,hex} */, DEFAULT_PAINT /* per car */, WHEELS, WHEEL_NAMES, WHEEL_COLORS /* 3 */,
FINISHES, FINISH_NAMES, INTAKES, SUSPENSIONS, TIRES, PART_NAMES, BUILD_KEYS, PERFORMANCE_KEYS
BODY_SLOTS /* wing, front, bonnet, exhaust */, BODY_PARTS /* slot -> carId -> ids */, BODY_NAMES /* slot -> id -> label */
bodyParts(slot, carId) -> string[]           // three per car and slot, 'stock' first
bodyOf(build) -> { wing, front, bonnet, exhaust } // 'stock' where missing; body parts are look only: not in
                                             // PERFORMANCE_KEYS, no effect on physics, sound or record class
finishOf(build) -> { finish, carbonWing, carbonFront, carbonBonnet } // gloss and no carbon where missing
defaultBuild(carId) -> Build                 // today's look and parts, livery off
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
carView.setLook(build, carSpec?) -> boolean     // paint, finish, carbon, livery, wheels, coilover drop; carSpec = the spec the car drives
                                                // with (its restHeight places the body); false when nothing changed
carView.look, carView.wheels
COILOVER_DROP = 0.015                           // carView.js: extra body drop with the coilover
createWheels(design, id, { wheel, wheelColor }) // wheels.js; wheelSet.setLook(look) -> boolean, swaps geometry in place
WHEEL_PRESETS, wheelStyle(id, look), rimGeometry(design, style)
paintTexture(body, id, color, livery = true), repaintTexture(tex, body, id, color, livery), paintLayers(id, livery)
buildModel(spec, color, livery = false, parts?) // model.setPaint(hex, livery, finish?) -> boolean; model.carbon (mesh, hidden when empty); model.sticker (hidden with livery off)
                                                // parts = a build (bodyOf); stock parts build the same mesh as no parts
model.setParts(build) -> boolean                // rebuilds the geometry of every bucket into the same meshes and materials;
                                                // false when the body parts did not change. model.parts, model.tips (pipe ends)
// Shape of a car: DESIGNS[id] (js/car/designs.js), built by js/car/shell.js. Optional fields for a sculpted body; without them the
// result is bit-identical to before:
//   stations: [{ z, side }]                       flank profiles along the car, blended between
//   creases: [{ on: 'flank'|'top', line: [[z, y or x]], depth, sharp, name?, width?, fade? }]   folds in the skin
//   archLip: { width, turn, lift? }               the edge of a wheel opening, turned inward
//   hull: [{ s, rim, side: [[y, inset], ...], rear? }]   measured sections all round the car instead of side/stations/front/rear/flare: how far the
//                                                 skin lies inside the outline at a height; s from the nose, with rear: true from the tail;
//                                                 rim = the height at which the flank meets the top. Goes together with deck:
//   deck: [{ z, top: [[x, y], ...] }]             sections across bonnet, belt and boot instead of topY/crown/relief
//   tuck: [front, rear], tailSill, hollow, bow: [y, back]   the hidden black boxes under the body, smaller where the ends are round, the tail is
//                                                 hollow or the bonnet falls away early (underbody() in js/car/model.js)
//   cabin.roll: true                              the walls of the glasshouse run into the roof along their slope; the cabin then has edge(i, g, out),
//                                                 the arc from the top of the wall (g 0) onto the roof (g 1)
//   cabin.openings { screen, rear, side }, cabin.post, cabin.ditch   windows cut into one closed shell: buildGlasshouse(body, cabin)
//                                                 (js/car/glasshouse.js), same result as buildCabin plus height
// Outside parts of a car: BUILD[id] in js/car/model.js, one file per car (js/car/bodyKaido.js, bodyBrawler.js, bodyRaijin.js, bodyValkor.js), shared
// builders in js/car/bodyParts.js. Every normal must have a length: Bucket.add() and the cockpit repair others with mendNormals()
// (js/car/shell.js), because one NaN pixel on screen used to turn the whole picture black through the bloom.
// The glass of the door mirrors is a mesh named mirrorGlass, uv 0..1 per glass, upright.
// What lies in the bonnet besides paint (louvre wells, washer jets) is a mesh named bonnetParts; empty and hidden on cars without it.
// Front wipers go into the bucket `wipers`: they are the end of the trim mesh, and model.showWipers(false) leaves them out by its
// draw range. carView.update does so in the cockpit while it rains, when js/car/glassDrops.js draws its own sweeping ones.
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
  garage?: { get(carId) -> Build, set(carId, build, changed), numbers(carId, build) -> { hp, kg, ease /* of 10 */, grip /* 100 = stock */ },
             recordClass(build) -> 'Stock'|'Tuned', focus?(part) } })
// Screens: 'garage-car' (one car: take it, its five pages, all cars), 'garage-paint' | '-wheels' | '-body' | '-light' | '-parts', 'garage' (every car).
// Without o.garage its rows and buttons are not there.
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
// Q/E (and the bumpers) do what left and right do.
showroom.focus(part)   // 'overview' | 'paint' | 'wheel' | 'suspension' | 'engine' | 'bonnet' | 'rear' | 'front' | 'exhaust': the table stops and turns,
                       // 'engine' opens the bonnet on the engine (js/car/engineBay.js, engines in js/car/engines/<car>.js); any other part or car and
                       // pause() shuts and frees it. A car without an engine file keeps its bonnet shut.
                       // ENGINES[id] = { build, accent, wideCore?, slam? }: wideCore also takes out the sides of the dark core beside the
                       // well (low shelf, as in the Kaido), slam: depth of the panel behind the nose under the skin, m
                       // the camera eases there in 0.6 s (cut with reduced motion); 'overview' spins again
showroom.focused       // the current part
view.lookSpeed() -> 0.2..3, view.onLookSpeed(v)   // Settings "Look around sensitivity", 20-300 % in 10 % steps; save.get().lookSpeed, default 1
save.get().volume      // 0..1, default 0.8; main.js applies it with audio.setVolume
view.music() -> 0..1, view.onMusic(v)             // Settings "Music", 0 = off; save.get().music, default 0.7; applied with audio.setMusicVolume
save.get().hudMap, .hudGauge  // 0.8..1.5, default 1; main.js sets the CSS variables --hud-map / --hud-gauge on <html>
```

## Menu "Scene" (2026-12-31)

Plan `docs/superpowers/plans/2026-12-31-menu-scene.md`. `js/ui/menu.js` keeps navigation, keys, mouse and pad for all screens.

```js
// js/ui/menu/list.js: big words one under the other, a white slab slides to the chosen one
createList(rows, { name, wide?, line? /* beside each other */, sound, focusOn(el), onRow?(row, el) }) -> { el, items, refresh(), first(back) }
  // row: { label, say?: text or () => text (the sentence in the foot), enter?(), step?(dir) -> changed, text?(), hint? (what Enter does), go?, hidden?(), fixed?() (the value is only shown),
  //   input?: a text field { max?, hold, code?, clean?(v), get(), set(v), enter?() } }; items: what takes the focus (the field itself for a text row)
choiceRow({ label, values: [[value, name, sentence?]], get, set }), rangeRow({ label, min, max, by, get, set, text? }), wrapStep(i, dir, n)
// js/ui/menu/title.js: createTitle({ leave }), createWipe() -> { el, running, run(halfway), stop() }: a pink sweep, open again once the new picture is drawn
// js/ui/menu/home.js: createHome(o); js/ui/menu/settings.js: createSettings(o) -> screens by name, MODES, GEARBOXES
// Screens: 'title' (any key) -> 'home' (Drive, Online, Garage, Settings) -> 'drive' | 'room' -> 'track' | 'garage-car'; 'online' -> 'join'; both -> 'room' (Back leads home, the room stays); 'garage' -> 'garage-car'; 'settings' ->
//   'settings-driving' | 'settings-picture' | 'settings-sound' | 'controls'. Back is always one step; the row it was left from has the focus again.
menu.showTitle(), menu.showHome()      // home: after a run, a room, an error
createMenu(root, { ..., onHomeCar?(carId, dir), onPlace?(), onShot?('drive'|'online'|'garage'|'settings') })   // another car is taken; track, time or weather of the setup changed; the picture that belongs to the row
// view.traffic() / onTraffic(mode): how much traffic a run alone has: 'none' | 'low' | 'medium' | 'high' (TRAFFICS of js/world/conditions.js; save key traffic, default 'medium'; game.traffic while it lasts)
// A row with more: 'See all', open() has a button that opens a screen; Enter presses it.
// js/ui/menu/picks.js: a row whose choices are pictures side by side (cells(), at(), pick(i), extra: a switch that Enter flips). Rows of words may have a motif().
// js/ui/menu/motif.js: drawMotif(canvas, { car?, name, hex? }), prepareMotifs(), carCells(id), partCells(): what lies on textures/menu/motif-<car|parts>.webp; lift(g, source, x, y, w, h, edge): a cut-out with a thin light edge.
// js/ui/menu/portrait.js: createPortrait(photo?) -> { el, set(carId, look) }: a car with nothing around it, the small motif until its photo is there. On Drive and in the room.
//   Painted things lie there in pearl and in black; tint() works out every other paint. Made by dev/motifs.mjs: run it again when a car, a rim or a body part looks different.
// js/ui/menu/drive.js: setupRows(o) (car, track, time, weather, traffic, mode: for a run and for a room; held(): why the place is only shown), createDrive(o) -> screens drive, track; roundsOf, kindOf (pure)
// js/ui/menu/online.js: createOnline(o) -> { screens: online, join, room, refresh(), setCode(c) }; setupHeld(room), setupFor(room), driveSay(room, trackName), placesText(room), roomNews(event, room, trackName) (pure), cleanNickname, cleanRoomCode, isRoomCode, defaultNickname
//   The room page: the setup on the left, everyone's car cut out on the right, before a plain wall (.menu-shade::after; Drive alone shows the own car so), which makes way for the picture of the place on the rows about it.
// menu.roomNews({ type, name? }): something happened in the room; a short word shows above the foot (tell(text, error) in js/ui/menu.js)
// js/menu/showroom.js photo(carId, build) -> Promise<ImageData> | null (not now): any car in any build in the light of the hall, cut out, PHOTO.w x PHOTO.h; drawn into its own target, the canvas is not touched. js/main.js takePhoto(): one at a time on home, drive and room
// js/ui/menu/garage.js: PAGES (rows of the four pages), resetPage(page, carId, build), createGarage(o) -> the garage screens
// js/ui/menu/pause.js: createPause(o) -> the pause: Resume, (room: Start race | End race), Restart, Car and track | Back to room, Settings, Leave room | Main menu; roomLine(room) (pure)
// js/ui/menu/result.js: createResult(o) -> the result: Again, Car and track, Main menu in one line; track, time counting up, gap to the record, a grade per drift zone and the big one, one after the other (.is-coming; the first key shows all); resultLines(r, { pass, carName }) -> { title, gap, line, run } (pure)
//   Car and track ends the run and opens the setup of the next one; Back from there is the main menu.
// A list knows its number of rows (--n in css/menu.css): the cars of the garage get lower rows when there are more of them (checked with nine cars, six tracks, eight drivers, 390 to 2560 px).
// js/ui/menu/sign.js: createSign(turn?) -> { el, set(name, line, more), bars([{ name, part, stock }]) }: the big name at the bottom right, bars of power, weight or grip, and drift
// js/menu/plate.js: a picture stands in for a track that is not loaded, so choosing never waits; Drive loads it. createPlate(scene, renderer, { base, still }) ->
//   has(key) (null until plates.json is there), want(key|null), prepare(keys), on, note, update(dt), begin(camera, car, group), end(camera). plateKey(trackId, { time, weather }).
//   textures/menu/<key>.webp: linear light before bloom and tone curve (packLight), plus a strip of six cube faces for the car's reflections; plates.json: camera, sun, lamps, grade.
//   The car is the real one, lit with the numbers of the picture. Made by dev/plates.mjs: run it again when a track, a mood or the weather looks different (NEW=1: only missing ones).
// menu.keepPicture(canvas): what is on the canvas stays behind the next menu.loading(name, part)
// js/menu/attract.js: setup() films the drive (title, result), park(track, car, 'drive'|'online') lets the car stand, parked; isOnRoad(track, pos)
// js/main.js: game.film = true behind the title (the drive runs FILM_AHEAD s ahead), false behind every other screen (standBackground).
//   game.scene = 'drive' | 'online' | 'garage' | 'settings': setScene(name) at once, cutTo(name) behind a short dark moment (.menu-curtain).
//   settings: the driver's seat of the parked car. online: js/menu/company.js. garage: js/menu/stage.js, flows on from 'drive' without a cut.
//   warmed = cars whose race programs warmUp() has compiled
// js/menu/company.js: createCompany(scene, { glow }) -> { prepare(carId), knows(carId), enter({ track, start, onRoad, carId, lights, still }),
//   leave(), shown, cars, update(camera, dt, look), dispose() }: every car but the player's drifts up the road, lines up beside it and stands still (flashAt: now and then one flashes), drawn by
//   js/net/remote.js, heard through audio.updateOthers(cars, ear, dt, true) on the main menu only (hearCompany in js/main.js);
//   ownPlace(track, start, onRoad) = where the player's own car stands among them, and view { angle, far } for attract.park(track, car, 'online', view, still)
// js/menu/stage.js: createStage(scene, renderer): the turntable of the hall on the road, and the change between the two scenes.
//   update(car, dt, want, { track, onRoad }) before the car is drawn (puts it on the table), film(camera, dt) after the menu camera, draw(dt, aspect) after
//   the picture; change(hall, done) keeps the picture on the canvas and lays it over the other scene panel by panel; stand(...) table complete at once;
//   on, built, resting, revealing, hallYaw, base (the car as it is parked), hold, clear()
//   Car, table and camera stand in both scenes at the same place: overviewView(), SPIN and FOV of js/menu/showroom.js. Who changes one changes both.
// js/menu/showroom.js for it: warm(), build(carId, build), knows(carId), prepare(carId, build, open), rehearse(), arrive(angle), hold, resting, yaw, lidUp;
//   createBonnet().update(dt, entry, jump?, shut?), ready, shut(). The hall is built at the start of the game, its light while the title drives.
// js/main.js: openHall() (car and garage screen), garageFrame(dt) before every frame; DRIFTLINE.menuStage() for checks
```
Mode and gearbox are also rows in Settings, Driving (saved at once; not offered from the pause).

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

## Expressway and traffic (2026-12-25)

`TrackDef.lanes` makes a closed track an expressway: marked lanes (`LANE` m wide, lane 0 on the left), no zones, no clock, endless laps, no ghost.
Spec: docs/superpowers/specs/2026-12-25-akagane-expressway-design.md.

`TrackDef.routes` are roads that leave the ring or another route (`from`) and come back to it (`to`); `place`: a round place on the way; `traffic`: share of the usual traffic, 0 none; `viewSide`: 1 left, -1 right. Spec: docs/superpowers/specs/2026-12-26-mountain-route-design.md.
The ring keeps its metres 0 .. length; a place on route k (1..) is `ROUTE * k + m` (ROUTE = 100000). `project()` gives that number, `pointAt()` takes it. Never wrap a distance with
`track.length` before asking `track.routeOf(dist)`; compare two places with `track.apart(a, b)`. `project().index` belongs to `track.points` (the ring) only while `routeOf(dist)` is null. `track.points` is the ring alone.

```js
// js/track/routes.js: ROUTE, buildRoute(def, number, lineAt, beside, parent), parentOf(def, routeDef) -> { half, runoff, lanes, number } the road it leaves (0: the ring), sideOf(routeDef) 1 left | -1 right (from.l < 0), openings(track) -> [from, to, side][] stretches of a road that are open there, crossings(track): where its line is broken and may be crossed,
//   flares(def) -> [from, to, edge(dist), side, routeDef][], flareAt(list, dist, side): the lanes of a route open and close beside the road it leaves over `taper` m. A route def has corners with y, or `heights` [m, y][]; a corner is { x, z, r } or { at, l, r } beside its parent; `view` [from, to]: the land falls away on the lower side and the wall is a rail of wire ropes (js/world/walls.js)
// track.routes: { id, def, base, length, n, step, points, half, lat (m left of the ring near both ends, else Infinity), open: [m, m] }[]   routeOf(dist) -> route | null   split: [m, m] from the ends where the lines of both roads part; share: weight in the terrain
// track.ringDist(dist): the place on the ring where the route leaves or joins, whichever is nearer (lamps, the other carriageway); through(dist): the place on the road beside it that goes with one on a road without traffic (rest area); gap(a, b): m to drive from a forward to b, also over fork and joint, else Infinity; over(dist): round the ring, held at the ends of a route; lapDist(dist): even share of the lap (race.progress)
// race.place: dist as project() gives it (map); on a route respawn() puts the car back there; the whole route counts as having passed the gates beside it
// stations may lie on a route (at >= ROUTE): `shift` m nearer to the narrower road, `house` whose buildings and signs it has; `rest` { from, to, terrace, tilt }: the route is its lane; the yard reaches from..to m, `terrace` m of bays lie on the right of the lane and slope `tilt` m down to the edge
// js/world/expressway/routeRoads.js: dashed(...) the broken line of the ring; createRoutes(group, track, land, { tex, map, concrete, mood }) -> { root, follow(scene), update(focus), dispose() }   deck, flares, pillars, round place
// js/world/expressway/junctions.js: junctions(track), edgeAt(track, dist) m to the left where the paved ground ends, drawJunctions(track, tools): chevrons, rubber posts, arrows and words, red guide line, rough bands, crash cushion, exit plate, merge sign of forks, joints and stations, on either side
// js/world/expressway/shore.js: the land rises to the routes (not under their `bridges`); land.routeNear(x, z); massif(x, z): the mountain; reach(m, y): how far something is drawn from the height y (all of the map from the pass)
// day.up 0..1 (world.update from the car's height): the air gets clearer; look.haze.top: the mist lies on the low land. world.far: m the camera sees (12000 here, else 1500)
// createAutopilot(track, { route: id }) takes that route; DRIFTLINE.autopilot({ route: 'mountain' })
```

```js
// js/game/traffic.js, pure JS
createTraffic(track, { random?, works? }) -> {   // works: createRoadEvents(); vehicles slow down, change lanes in time and never enter closed ones
// The ring and every route from ring to ring has a stream of its own (vehicle.road.route: null on the ring). Vehicles on a route keep to the speed its bends allow. Lane -1 of the ring runs beside it at fork and joint: some turn off there, all of a route merge there.
  list,                       // vehicles there now (reused): { id, kind, paint 0..1, spec, x, y, z, yaw, v, vel, state 'drive'|'loose'|'wreck', braking, hazard, rel }
  setLevel(mode),             // how much there is (TRAFFICS), from the next join() and reset() on; before closed lanes high comes thinner and slowly
  reset(x, z), makeRoom(x, z),  // new traffic around a start; room around a respawn
  step(car, dt),              // after stepCars; changes the car by contact.js; -> null or { impact, hard, pos, nx, nz, vehicle } (reused)
  settle(),                   // once per frame: ground height of the far vehicles
}
// js/game/roadEvents.js, pure JS: eventSpots(track), MACHINES, createRoadEvents(track, { random? }) -> {   roadworks, breakdowns, accidents; not in rooms
//   list,        // { id, kind 'roadworks'|'breakdown'|'accident', job, side, lanes, s0, s1, s2, things, people, strips, balloons, zone, rel }
//   zones,       // { from, length, mask of closed lanes, speed } for the traffic; places on a route are distances >= ROUTE, there (HILLS) one lane of three is closed
//   bodies,      // vehicles and machines that stand there: like those of traffic.js, and { look, fixed, arrow?, bonnet?, bent? }; a hit on a fixed one is a hit on a wall
//   hits, hitSpeed, hitKind,       // cones and boards knocked over in this step; they cost nothing
//   spots, reset(x, z) new run, call it before the traffic's; make(spot, { kind, job, side, count, length }), clear(), step(car, vehicles, dt) before the traffic's }
// js/game/looseThings.js: LOOSE, makeLoose(kind, model, x, y, z, yaw), stepLoose(o, movers, track, dt, random) -> speed of a hit   cones, boards, parts that fly off
// js/world/expressway/works.js: createWorksView(group, track, {…}) all of that on screen, made by cars.js; workShapes.js: SKIN, workShapes() -> name: [geometry, room]; workSheet.js: signs and lettering
// js/world/expressway/cars.js: createTrafficView(scene, track, tubes?, noise?) -> { setHeadlights(on), update(dt, eye, lists, back, works?), beacon, dispose() }
// js/world/expressway/oncoming.js: createOncoming(track) -> { list, update(dt, dist) }   the other carriageway, for the eye only
// js/world/expressway/expressway.js: function* expresswaySteps(scene, track, tex, day, detail = tierSettings(tier).expressway)   the world of def.place 'expressway', same shape as port.js
//   and { tubes, openAt(x, z) 1 outside .. 0 in a tunnel, closedAt(x, z) nothing of the outside shows, eyeAt(x, z) exposure, flash(flames) their light on road and walls, beacon(b) that of a patrol car }; world.tunnels = { tubes, closedAt, eyeAt, flash, beacon, noise } | null
// js/world/expressway/tubeLight.js: LAMP, depthIn(tunnels, dist) m behind the nearest mouth, tubeUniforms(tunnels, track), inTubes(material, uniforms, {…}), createTubeLights()
// js/world/expressway/tunnel.js: createTunnels(group, track, uniforms, {…}) -> { setClosed(closed), dispose() }
// js/world/expressway/day.js: createDay({ time, weather }) -> { look, lamps, hour, minutes, running, rate, start(), set(hour), step(dt) }   the day: 24 min of play.
//   look = a Mood that changes in place (colours and vectors stay the same objects; + moonDir, eye, clear, sky.moonColor, moonGlow); lamps = { windows, city,
//   street, built, show, station, yard, dark }, each { value 0..1 }, shared as uniforms. Numbers need a follow: expressway.follow(), sky.follow(dt, now), post.followDay(world).
//   world.day (null elsewhere) = { hour, running, rate, lamps, start(), set(hour) }; main.js lets it run only in a run of one's own with save.get().dayRuns.
//   Everything that shines is always built and dimmed: nothing may be made, compiled or change the light count while the day runs.
// js/world/expressway/weather.js: createWeather({ weather, rainOf, windOf, random }) -> { from, to, sky, rain, wind, storm, water, start(), turn(to, seconds), step(dt, hour) }
//   goes only to a neighbouring state, the hour says which way is likely; clouds and wind first, then rain, then the road. createDay().weather is one;
//   day.turn(weather, seconds) and DRIFTLINE.world.day.turn(...) change it now. It runs and stands with the clock.
// js/world/expressway/special.js: createSpecial({ random }) -> { on, fog, waves, spray, clouds, thunder, out: { x, z, r, left }, start(now), step(dt, now) -> changed, strike(x, z, r), force('fog'|'waves'|'clouds', s) }
//   weather that happens now and then: fog over the bay in the morning (BANK, bankOf(fog)), a heavy sea at the bridge in a storm, a dark quarter after a strike. day.special is one;
//   clouds 0..1: a sea of clouds around the mountains (CLOUDS, early morning); thunder 0..1: storm clouds at the summit (THUNDER); never both; deckOf(clouds, thunder, out) -> the layer of js/world/haze.js (uDeck);
//   sea and power go on while the clock is held, fog needs a running clock; on = false (a room without a clock): nothing. day.step() -> whether the look has changed; world.day.moved the same.
// js/world/expressway/sea.js: createSea(mood, { time, noise, inland, detail, fire, piers, renderer }) -> { mesh, follow(look), update(dt, focus), foam, ocean, shore, region }; in a storm (Mood.waves > 0) the water around the bridge (PATCH) is a grid with the real waves of ocean.js; seasAt(x, z, t, inland) -> { y, sx, sz } the same waves for boats. Mood.haze.low: height of the water, where the mist lies then (sky.js)
// js/world/expressway/ocean.js: createOcean(renderer, { time, size }) -> { uniforms, step(dt), dispose }   a spectrum of waves summed on the graphics card into TILES (movement + foam, slope + stretch), OCEAN_GLSL reads them; height(x, z, t) the long waves for the game
// js/world/expressway/breakers.js: piersOf(track) -> { spots, go } where the sea breaks (sea.js draws its foam from it); createBreakers(group, track, { piers, time, mood, street, sea, count }) -> { update(dt, waves, dist, flash), sprayOver(x, z) 0..1, burst(power), dispose }   count: quality.js spray
// js/world/expressway/power.js: power (uniform uOut), setPower(out), powerAt(x, z) 0..1, POWER_GLSL powerAt(xz) (street lamps, one by one) and powerOf(xz) (a block of houses at once; city geometry has aLot = place of the house).
//   createGlows(list, time, { power }): glows with `street` go lamp by lamp, with `own` (cars) never. bolt.js: createBolt(group) -> { strike(x, y, z), update(dt), dispose }
//   world.flash(power) asks expressway.strike() first: some flashes hit the city; world.flash(power, m) hits it at m along the road. DRIFTLINE.special('fog'|'waves', s), DRIFTLINE.special('blackout')
// js/track/water.js: water = { film, cover, pools } 0..1, read live: thirst(x, z, lat), surfaceOf(water, x, z, lat, lanes) -> 'asphalt'|'damp'|'wet', roadStateOf(water), waterGLSL(lanes); water.spray 0..1: the sea keeps the bridge damp (SPRAYED)
//   (the same patches in the picture: dryingRoad(material, lanes) in js/world/road.js). track.setWater(water): the grip follows it; setRoad() ends that. track.road is
//   then the state of the moment, and a chain counts for the road it is banked on.
// js/world/expressway/look.js: seaAir(mood) -> mood with clearer air in dry weather and `clear` 0..1, darker nights, round halos (`grade.bloom.round`) and round stars (`sky.roundStars`)
// js/world/expressway/shore.js: SEA, inland(x, z) m from the water's edge (< 0 at sea), createLand(track) -> { heightAt(x, z), inland, onDam(dist), roadNear, wild }   pure
// js/world/expressway/coast.js: function* coastSteps(group, track, tex, mood, detail) -> { land, root, glows, update(focus), dispose() }   ground, forest, tetrapods, lighthouse
// js/world/expressway/sea.js: FAR_DEPTH, createSea(mood, { time, noise, inland, detail }) -> { mesh, dispose() }
//   FAR_SLICE: GLSL depth shared by the sea and the far mountains: the nearer covers the farther, both stay behind the land.
// js/world/expressway/surfaces.js barrierMaterial(map, noise, deck): deck true = side and top of a bridge, 'portal' = the poured front of a tunnel. tunnel.js draws its hill with the material of the land (o.land).
// js/world/expressway/mountain.js: PEAK, flank(r km, angle) km, rangeAt(range, degrees, t) km, createMountain(mood, noise, clear, columns) -> { mesh, dispose() }   with the ranges behind the bay
// js/world/expressway/bridgeShow.js: ARCH, CARP, archPlaces(), archAt(k), createBridgeShow(group, track, { map, noise, lit, dark, wind, share }) -> { root, poles, update(dt), dispose() }   arches, light on the cables, carp in the wind
// js/world/expressway/bay.js: GATE, BOATS, boatPlan(track, inland), boatAt(boat, t, out), createBay(group, track, land, { map, noise, lit, mood, share }) -> { root, glows, update(dt, focus), dispose() }   boats and wakes, red gate, balloons (fair weather), gulls (daylight)
// js/world/expressway/fireworks.js: SHOW, createFireworks(track, { sparks, dark }) -> { points, fire: { at, color }, bangs, update(dt, dist), dispose() }   dusk and night in fair weather, while the car is on the bridge; fire shines on the sea (createSea { fire }), bangs reach audio.firework(power, delay, crackle) through world.tunnels.bangs, recordings in audio/firework.wav (samples.js `place: 'expressway'`)
// js/track/stations.js: PUMP, pumpAt(u, l) -> { number, u, l } | null.  js/game/pumpStop.js: createPumpStop(ids) -> { spot, ready, open, index, chosen, update(track, car, dt), show(current), move(way), close(), reset() }
// js/ui/pumpPanel.js: createPumpPanel(cars, { specOf, paintOf, onPick }) -> { prompt, panel, hint(spot, stopped, pad), open(spot, current, pad), select(id), close() }.  input.read() also gives use, accept, choose; hud.add(...nodes); menu.setCar(id). Not in online rooms
// js/world/expressway/bridge.js: BRIDGE, courseX(track), createBridge(group, track, mood, time, { map, noise }) -> { root, glows, update(), dispose() }   with the ship below
// js/world/expressway/streetLamps.js: STREET, lampPosts(track), postLamps(track), lampMap(lamps, track, { on, level }) -> { uniforms, dispose() } light of all street lamps in one map, lampLit(material, map) a matte material takes it, createPosts(…)
// js/world/expressway/surfaces.js: FACE, OVER (blending for see-through things: leaves alpha, the mark of wet ground, alone), builtMaterial({ map, noise, on, key, head, light, more, uniforms, far, side }) steel, ribs, plates, stone for `Steel` geometry (uv in m, aSkin); barrierMaterial(map, noise, deck)
// js/world/expressway/canopy.js: dense(…) 0..1, createCanopy(root, { noise, map, cells, clear }) -> { add(…), dispose() }   the closed forest on the hills
//   add(px, pz, size, n, step, H, S, E, wildAt, near, high, same) collects one piece of ground, take() makes the mesh of all that was added. march = quality.js crowns: steps the eye takes into the crowns near by (0: none).
// js/world/expressway/cityPlan.js: CITY, FRONT, cityPlan(track, land, far) -> { houses, streets, ground }, touch(a, b)   pure; nothing over a carriageway, a tunnel or a station. FRONT: ten kinds of house { id, bay, floor, floors, wide, share: [first row, behind] }
// js/world/expressway/waysPlan.js: WAYS, waysPlan(track) -> ways with points, wayAt(way, s, out), wayGround(ways)   roads and railways that cross above the city; pure
// js/world/expressway/ways.js: createWays(group, ways, { map, noise, lit, ground }) -> { root, glows, cars (for the traffic view), update(dt, focus), dispose() }
// js/world/expressway/landmarks.js: WHEEL, TURBINES, createLandmarks(group, track, land, { map, noise, lit, ground }) -> { root, glows, update(dt), dispose() }   tower, wheel, wind turbines
// js/world/expressway/village.js: VILLAGES, villagePlan(track, land) (pure; coast.js keeps the forest off it), createVillages(group, plan, …)
// js/world/expressway/roadDetail.js: createRoadDetail(group, track, { map, noise, lit, share }) -> { root, update(focus), dispose() }   paint, patches, drains, rails, plates, arrow boards
// js/world/expressway/city.js: function* citySteps(group, track, land, { map, noise, mood, lamps, time, detail }) -> { root, glows, plan, update(focus), dispose() }; citySigns.js: citySheet(), signUv(name)
// js/world/expressway/houses.js: buildHouse(big, small, o, { ground, level, rnd, glows, place, fit })   shape of one house: outline, ledges, balconies, plants, roof, signs; fronts.js: FACE, SIDE, cityMaterial({ map, noise, sheet, on, time, mood })   windows with rooms, one shader for all kinds
// js/world/expressway/roadside.js: GANTRIES, SCREENS, createRoadside(group, track, { map, noise, lit, onDam }) -> { root, update(focus), dispose() }   gantries, noise walls, glare blades, joints
// js/world/expressway/summitGate.js: summitGantries(track) -> [m, board ahead, board of the summit road][], leftOf(track, dist), summitLamps(track) for lampMap() and glows, buildSummitGate(track, build, plate): lit gate and lamps where the summit road leaves
// js/world/expressway/range.js (pure): the mountains south of the city, carved by water: carve(base, own), createRange(base, own) -> { grid, share, height, flow, hollow, sun(x, z) -> [from, till] in hours };
//   shore.js asks it: land.alp(x, z) 0..1 (0 along the roads, at the lake, in the city), land.range. js/world/expressway/sunWay.js (pure): sunHeight, sunAt, moonAt.
// js/world/expressway/alps.js: alpineGround(tex, map) (attributes aAlp = share, water, hollow, forest; aDay = hours of sun), shaded(material, key), sunHour, belt(x, z, y, slope, flow), treeLine(x, z), createSpruces(root, land, o).
//   coast.setSun(hour, shines). quality.js expressway: alps (m between two places; 14 and less reads the photos of rock and meadow in two sizes), firs (share).
// js/world/expressway/passNature.js (pure): STRETCHES (what grows where along the route 'mountain'), stretchAt(u), FALLS, shapeFalls, clearFalls, onWing(falls, x, z) (nothing grows in the wall beyond the bowl), POLES, poleRuns(), planNature(track, land, { trees, under }) -> { trees, under: { kind: [{ x, y, z, k, yaw, c }] }, stones }. land.falls: the falls of a track.
// js/world/expressway/passNatureBuild.js: createPassNature(group, track, land, plan, { noise, mood, ground, share, cast }) -> { root, follow(), update(dt, focus), dispose() }; coast.nature is the plan, coast.js plants its trees.
// js/world/expressway/passBridge.js: GREAT; createPassBridge(group, track, land, { map, noise, on, cast }) -> { root, glows, update(focus), dispose() }. TrackDef routes[].bridges [from, to, 'own']: routeRoads.js draws no pillars there.
// js/world/expressway/passVillage.js (pure): HAMLET, RICE, hamletOf(track) (= land.hamlet: spot(s, l), local(x, z), roadY(s), rail), shapeHamlet, clearHamlet(v, x, z, room), railAt(rail, s, out), gardenPlaces, hamletPlan(track, land) -> { homes, tiled, pools, beds, lanterns, strips }, hamletLamps(track, land). createLand(track) is worked out once for each track.
// js/world/expressway/passVillageBuild.js: createPassVillage(group, track, land, { map, noise, on, mood, time, share, cast }) -> { root, glows, follow(), update(focus), dispose() }: thatched houses, hot spring with steam, terraces of rice with water that mirrors the sky.
// js/world/expressway/passRailway.js: VIADUCT, TRAIN, createTimetable(length) (pure), createPassRailway(group, land, { map, noise, on, cast }) -> { root, glows, timetable, update(dt, focus), dispose() }: viaduct, girder over the road, portals, the red train. village.js: home(steel, h), HOUSE_SKINS.
// js/world/forest.js: roadRoom(each) -> { fit(tree, facing) } keeps crowns off a road.
// js/world/expressway/cuts.js (pure): TrackDef routes[].cuts = { kind: 'gallery' | 'grid' | 'rock', from, to, side, high, roof? } (m along the route): walls beside the road; highAt, topOut, cutOf, cutLand; land.bare(x, z, room): nothing grows there. kind 'crag': the bare rock of the old road; cutLand(c, u, out, h, y): the land above a wall.
// js/world/expressway/relief.js: RELIEF, reliefAt(x, z) m, signOf(rawAt)   what water took from the mountains and left there, read from reliefData.js (made by dev/range.mjs). land.heightAt = rawAt + relief + banks (bankAt) + rock at the road.
//   After any change of a mountain road, its cuts, def.wild or range.js: `node dev/range.mjs`, then `ONLY=range node dev/play.mjs --script=dev/surfaces.mjs` (range-n/-t.webp); tests/mountain-wild.test.mjs fails until then.
// js/world/expressway/alpsSurfaces.js: LAYERS, ALPS_FILES, alpsTextures(), alpsReady(size, maxMs, sharp), alpsUniforms(), ALPINE_GLSL (alpineSurface)   photographed rock, scree, meadow, forest floor and earth as texture arrays (dev/surfaces.mjs); stand-in colours until they are there.
// js/world/expressway/alps.js createFirs(root, land, { share, map, clear, box }): the far forest as flat pictures of the grown firs (firs.webp, dev/conifers.mjs STEP=far; again after a change of the fir or pine).
// js/world/trees.js species fir and pine have `free` shapes: branches down to the ground on all sides, only for places clear of the road by their reach. Their leaves: foliageMaterial({ atlas: 'conifers' }).
// js/world/expressway/passEdge.js (pure): EDGES, wildAt(road, u) 0..1, edgeAt(road, u, side) -> 'stone'|'steel'|'timber'|'rock'|null, bankAt(road, u, side, l)   the old mountain road inside def.wild = [[from, to], ...] (mountain and lookout); walls.js, routeRoads.js and cuts.js (kind 'crag') follow it. passEdgeBuild.js: createPassEdge(...) -> { root, update, dispose } draws it.
// js/world/expressway/rockwork.js (pure): craggy(x, y, z) m a wall stands out or back at a place, breakUp(m, from, first, long): splits the steep triangles of a piece of ground beside a mountain road and moves the corners by it. coast.js lays that ground in tiles of 105 m; quality.js expressway.close: size of the triangles.
// js/world/expressway/cascade.js: cascadeMaterial(flow), curtain(at, { high, wide, arms }), rockBowl({ at, r, lean, bottom, lip, open, stretch, water, wings }), mistMaterial(flow)   falling water and the half bowl of rock behind it (drawn with the material of the land). passNature.js shapeFalls(falls, x, z, h, down): down = only where it lowers the land, laid over the dam of a road.
// js/world/expressway/passSites.js: createPassSites(group, track, land, { mat, geometryOf, ground, cast }) -> { root, glows, update(focus), dispose() }; galleryCover(track)(dist) 0..1, galleryRoof(track), galleryLamps(track).
// js/world/expressway/wisps.js: airOf(now) -> [valley, walls, forest] 0..1, dripOf(u, now), wispPlan(track, land, share) (pure); createWisps(root, track, land, o) -> { mesh, show, update(dt), dispose() }.
//   world.coverAt(x, z) 0..1: under a roof open to one side (dry, 0.55 of the tunnel's sound); world.dripAt(x, z) 0..1: drops from wet trees after rain. A roof also needs its stretch in TrackDef.roofed.
// js/world/expressway/heights.js: createHeights(group, track, land, { map, noise, level, mood, day, time, share }) -> { root, glows, follow(), update(dt, focus, lit), strike(bolt, strength, focus) -> brightness or 0, pace(), dispose() }:
//   what happens at the summit at its hour or in its weather: observatory (DOME; opens on clear nights), guide star, shooting stars, lightning into the peaks. world.stormPace = pace(): how much faster lightning follows up there.
//   cloudSea.js: createClouds(root, { mood, noise, time, heightAt, city, share }): skin of the sea of clouds, belly of the storm, shreds. balloons.js: createBalloons(root, { mat, heightAt, day, mood }): fine mornings and before sunset.
//   Meshes that move by their matrix need something in userData, or js/world/bundle.js takes them for still ones.
// js/world/expressway/highland.js (pure): what lies along the road over the summit: MEADOW, FOREST, GORGE (m from its start), LAKE, FALL, BROOK, ROPE, lakeAt(x, z), ropeAt(x, z), highlandOf(track) -> { road, near, shape(x, z, h), cover, clear, trees(land, share) } or null; shore.js shapes the land with it and returns it as land.high, coast.js keeps its forest clear of it
// js/world/expressway/highlandBuild.js: createHighland(group, track, land, { map, noise, on, mood, day, share, cast }) -> { root, glows, parked, near(), follow(), update(dt, focus), dispose() }: huts, fences, flowers, shrine, red bridge, fall, light in the forest, deer, cows, birds, fireflies; highlandLamps(track) for lampMap(). Shapes in highlandShapes.js, the lake in highlandWater.js
// js/world/expressway/summitLife.js: createSummitLife(kit) -> { parked, update(dt, focus), dispose() }: rocks, plants, snow poles, benches, ropeway, deck and kiosk on the summit, paragliders
// js/world/expressway/mountainHouses.js: lodge and farmhouse of the stations Kumoi and Mizukagami (house 4 and 5 in stationHouses.js). js/world/water.js createWater().follow(mood): sun and sky after the mood changed in place
// TrackDef.routes[k].place.parked: [degrees, kind, paint 0..1, people][] cars at the rim, noses out: placeCars(track), placeWalls(track) in js/track/stations.js. routes[k].bridges: [from, to, own?]: with `own` no concrete pillars, highlandBuild.js draws the bridge
// js/world/expressway/carShapes.js: trafficShapes() -> kind: [near, far][], LAMPS_AT; carSheet.js: the painted sheet of the vehicles; trafficLights.js: createTrafficLights(group)
// js/track/stations.js: STATION { long, full, split, taper }: its lane opens from |u| 320 to 272, runs beside the road to 212 and parts to 66; YARD, REST (hotel, bays, parked cars of a rest area), spanOf(s), laneOf(u, s), innerOf, outerOf, tiltOf(l, u, s), lineOf(u, side), wayOf(u, s), rimOf(u, side, s), stationAt(track, station, u, l), solidWalls, addStations(track)   u m along the road from the station, l m to its left; pure
// js/world/expressway/station.js: createStations(group, track, tex, mood, lamps, ground) -> { parked (cars for the traffic view), update(focus), light(list, dist, lateral), dispose() }
// js/world/expressway/stationHouses.js: LOOKS, canopy(s, i), shop(s, glass, i), garage(s, i), mast(s, i), island(s, i, number)   one house per station, i = its place in track.stations; stationSigns.js: HOUSES, AT, uvOf(name), stationSheet(); stationYard.js: wearMaterial(noise), lampChain(s, house, corner, rim); stationRest.js: hotel(s, glass), viewDeck(put, glass), DECK
```

`TrackDef.tunnels` (two at most, with the same stretches in `roofed`): the ceiling lamps are not lights of three.js. Road, walls and traffic work them out
in their shaders from their place along the road (`inTubes`); four point lights follow the player's car and are left out by those materials. A new
material that shall stand in a tunnel has to go through `inTubes`, or the sky lights it there. `scene.userData.tube` tells the mirrors without a picture.

`TrackDef.stations` ({ at, name, ground: 'shore' | 'city', start? }): fuel stations left of the road; a track with one marked `start` spawns between its pumps. `TrackDef.spawn` ({ d, l }: place on any road) comes before both; the expressway starts at its first station, Umikaze.
`track.stations` and `track.stationNear(dist, lateral)` (else null) tell the race and the autopilot that a car is off the road on purpose. Walls with `solid: true`
are the things of a station: the car hits them, `walls.js` does not draw them. `TrackDef.dams` ([from, to], may wrap): the road lies on a dam, elsewhere on pillars. `TrackDef.bridges` ([from, to]): where bridge repairs may stand.
Far things are clamped in depth (`FAR_DEPTH`: sky > mountain > sea > land). Whatever uses it may have no part near the road, or it covers the road.

The group of the expressway works out the places of its parts once (`updateMatrixWorld` in expressway.js). A new part that moves has to be named there.

The track screen offers it beside the other tracks; a room does too. Both have four traffic modes, none (also no road events), low, medium and high.

```js
// js/game/chain.js, pure JS: drifts and close passes in a row
createChain() -> {
  active, points, factor, total, left 0..1, passes, best,   // total = points * factor; best: of this run
  update(car, drift, driftEvent, vehicles, hit, events, dt), // after drift.update -> { type 'pass', points, gap, drift } | { type 'bank', total, best } | { type 'lost', total } | null
  finish(), drop(), reset(),  // bank now (restart, quit) | lose it (respawn) | new run
}
save.bestChain(trackId, mode, cls, road, traffic = 'medium') -> { total, carId } | null;  save.recordChain(trackId, mode, total, carId, cls, road, traffic = 'medium') -> boolean   // one best per traffic mode
hud.setChain(chain | null, best), hud.onChainEvent(e)     // shown instead of laps, progress and drift points
```

A chain is banked `HOLD` s after its last drift or close pass (gap under `CLOSE` m). A hit or a wall of `HARD` m/s or more loses it, a spin only its drift.

One lane is always free (`GAP`); in high traffic all may be taken, side by side too, but mostly they drive staggered (`skips`, `spotIn`, `evenOut` in traffic.js): many as a pair in neighbouring lanes with a gap of about a car's length to drift through. Where nobody gets through, one makes way (`js/game/wayThrough.js`, `openUp`), and no stretch is empty (`evenOut`, and `refill`, which adds vehicles 330 m and more ahead of every player). A hit of `HARD` m/s or more ends the drift like a wall (js/main.js trafficStep). In a room the traffic is shared, see "The expressway in a room".
A circuit of more than 6000 samples is baked from the road near each block (js/track/terrain.js); shorter tracks keep the full sum, bit for bit.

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
// client -> server: create {name,car,look,track} | join {code,name,car,look} | state {f,d,s,p,l?} | zone {zone,grade,points} | car {car,look} | ping {c} | race {on} | finish {time,score}
//                   | drive {on: 0 the run loads, 1 in it, 2 back in the room} | setup {track,time,weather,traffic,level?} (host only, not in a race). traffic 0 or 1, level 'low'|'high' beside 1, left out for medium: an old page or server takes both for medium (packTraffic, readTraffic; net.traffic is the mode)
// server -> client: welcome {id,code,track,host,players[] incl. self} | joined {player} | left {id} | host {id}
//                   | state {id,f,d,s,p,ts,l?} | grid {go,slots} | result {id,time,score} | over {results} | zone {id,...} | car {id,...} | pong {c,ts} | error {code: full|no-room|bad-name|bad-message}
//                   | drive {id, on: 1 drives, 0 back in the room} (also to the sender: its run begins with the setup of now) | setup {track,time,weather,traffic,level?,seed,born,turn,at} (a refused host hears what still is)
//                   players[] have drives: 1 once their run began. car only says which car; drive or the first state puts a player on the next grid.
// l: turn signals and headlight flash, bits of js/car/signals.js (1 left, 2 right, 4 flash), left out while all is off; nonsense counts as off
// server/rooms.mjs: createRooms({now, random}) -> { connect(send, close) -> { receive(text), disconnect() }, stats() }
// server/ws.cjs: attachWebSocket(server, path, onConnection, {maxPayload, idleMs}); server/index.cjs: startServer(port), lanUrls(port)
// GET /net/info -> { lan: ['http://<ip>:<port>', ...] }; any path segment starting with '.' -> 403
// js/net/client.js
createNetClient({ url }) -> { connect(), create(o), join(o), sendState(frame, drifting, score, raced), sendRace(on), sendFinish(time, score), sendZone(o), sendCar(car, look), sendDrive(ready), sendPark(), settle(), sendSetup({ track, time, weather, traffic }), leave(),
  on(type, fn) -> off, id, code, track, host, players: Map, frameAt(id, out) -> bool, drifting(id), connected, serverNow() }
// create/join reject after REQUEST_TIMEOUT (10 s) with code 'closed'; drifting(id) is false once its newest state is DRIFT_STALE (500 ms) old
// js/net/remote.js
// one shared model per car and look (paint, finish, carbon, livery, wheels, the four body parts); a look change builds the new one, frees the old
createRemoteCars(scene, overlay, { glow }?) -> { sync(players, selfId), update(net, camera, dt, look?), settle(), dispose(), count }
// settle(): finish the coarse shapes now (tests, pictures); in the game update() makes them bit by bit, for about 100 frames after a new look came.
// lookKey(carId, build): which cars share a model. A new build key that can be seen belongs in it (a test watches).
// js/game/tandem.js
createTandem(track) -> { reset(), update(car, drift, others, dt) -> points, active, partner, gap }
// pays only on fresh forward ground at >= TANDEM_MIN_SPEED (5 m/s), and only behind a partner also moving forward that fast
// js/ui: menu option o.online = { name(), setName(n), create({name,trackId}) -> {code,link}, join({name,code}) -> {code,trackId},
//   room() -> null | { code, link, track, time, weather, traffic, max, race, draft, changing, players: [{ id, name, car, look, me, host, drives }] }, setup(patch) (host), park() (pause item "Back to room"),
//   drive() (waits for the server's 'drive', then loads), active(), leave() (and show the main menu), cancel() (leave a room not driven in, no navigation) };
//   menu option o.photo({ car, look }, canvas) -> drawn already? (js/main.js photo(): PHOTOS_KEPT looks are kept, the newest used stay)
//   another car or paint in the menu goes to the room at once (tellCar in js/main.js)
//   menu.showOnline({code, error}); hud.setPlayers(list), hud.showScoreboard(on), hud.setRoom(o|null), hud.setSession(on)
// js/save.js: setting nick ('' = none)
```

main.js: `beginRun(config, session)` starts any run from the menu; `enterSession()` sets endless laps on a circuit (a pass goes back to
its start 2.5 s after the finish), turns the ghost off, builds the other cars and sends the own car. Each step adds zone points
(sent to the room on every graded exit) and tandem points; each frame sends the car state (the client throttles to 20 Hz),
refreshes the player list 4 times a second, and Tab or the pad's View button shows the scoreboard. `leaveRoom()` on Leave room,
Quit, a normal race start, or a lost connection. `?room=CODE` opens Join with the code. Debug: `DRIFTLINE.online()`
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

### The expressway in a room (2026-12-27)

Spec `docs/superpowers/specs/2026-12-27-shared-expressway-design.md`. Everyone sees the same day, weather, fog, sea, other carriageway (stage 1), traffic (stage 2), road events, strikes, fireworks and train (stage 3).

```js
// create { ..., traffic: 0|1 } (missing: 1); welcome { ..., seed: 0..MAX_SEED, born: server ms, traffic: 0|1 }; missing from an old server: the world stands still then, as before
// js/net/client.js: seed, born (null without), age() -> s since the room was made by the server's clock | null
// main.js: online.clock = { seed, age } | null, set before the run starts; world.day.clock takes it
// js/world/expressway/day.js: day.clock; with it all chance comes from the seed and moves in fixed steps, start() does not turn the time back, leapt: the last step made up for a longer time
// js/world/expressway/oncoming.js: draw(random) other cars; update(dt, s0, age) their places by the clock of the room
// state { ..., v: rows }: vehicles of the sender, whole numbers, MAX_VEHICLES at most; rows without sense are dropped, no v: an old page. Row: entry() of js/game/trafficShare.js
// js/net/client.js: traffic (has the room any), sendState(..., vehicles(ahead s) -> rows), event 'traffic' { id, rows, late s }, lateOf(id) ms, players' carries
// js/game/traffic.js: join({ me, seed, age } | null) before reset(); room -> createShare() | null: meet([{ id, car, spec, late, carries }], count of others in the room) once per frame, take(rows, late), pack(ahead) -> rows
// A race: room.hold({ at, back, ahead, until }) keeps that stretch free of traffic until so many s of the room's clock (main.js toGrid(), numbers GRID_FREE of js/game/grid.js); no road events near the line.
//   A chain is banked before the grid and at the finish, so the result holds what was driven in the race.
// dev/soak-traffic.mjs <seed> <minutes>: a full room without a browser (node --expose-gc); dev/room-race.mjs: a race in the running game (node dev/play.mjs --script=...)
// js/game/trafficShare.js: a vehicle has owner and turn (how often it changed hands); the higher turn counts, then the lower player id. The owner moves it as if alone, the others follow() it.
//   A hit or a push takes it over; out of the own sight it goes to who still sees it; away (AWAY ms without a word): the lowest id that sees it takes it. New ones come from seed, clock and place.
//   vehicle.id is the same for everyone in the room. Alone nothing of this runs: tests/traffic.test.mjs holds the solo traffic to a checksum.
// state { ..., w: rows }: road events, MAX_WORKS at most. Rows: thingRow(), bodyRow() of js/game/eventShare.js, or [event, 1 still stands | 0 is left out]
// js/net/client.js: sendState(..., works() -> rows), event 'works' { id, rows, late s }
// js/game/roadEvents.js: join({ me, seed, age, share: traffic.room } | null) before reset(); room -> createEventShare() | null: take(rows, late, from), pack() -> rows, planOf(selection) -> [{ id, spot }]
// js/game/eventShare.js: a selection stands for EVENTS_ERA s of the room's clock. Who still sees an old event keeps it, who sees the place of a new one goes without, and tells the others.
//   What is hit flies off with the numbers of the one who hit it (turns, owner as with vehicles). A room without traffic has no road events.
// day.special in a room: shared, hits (strikes into the city so far), aim(u, v) (their place, set by expressway.js); world.struck() once per frame: one has just hit
// js/world/storm.js follow(clock, pace): the flashes of a room; online.clock { seed, age(), others() } (others: m on the ring) also drives fireworks, train and ships
// dev/room-world.mjs, dev/room-events.mjs: the running game against a player in Node (node dev/play.mjs --script=...)
// main.js: online.chainPoints (sum of the banked chains, part of sessionScore()), online.bestChain; chains of a room are no records
// tests/helpers/room.mjs: roomRig() real clients and room logic with delay, jitter and wrong clocks, time moved by hand; roomDrive.mjs: players who drive in it; dev/room-world.mjs the same against the running game
```

### Contact, smoke and sound of the other cars (2026-12-19)

Spec `docs/superpowers/specs/2026-12-19-online-contact-design.md`. Remote cars are predicted to the present, no longer drawn 100 ms late.

```js
// js/net/client.js: predictAt(id, out) -> age of the newest snapshot in ms | -1. sendState() sends the position half a round trip ahead.
// js/net/bodies.js: createBodies() -> { list: [{ id, spec, car, frame, vel, push, yawRate, solid, clear, engine, pops, moment, lamps }], update(net, dt), frameAt(id, out), of(id),
//   release(), clear() }: the one pose per remote car that views, tags, tandem, contact, smoke and sound use. release() after any teleport.
// js/game/contact.js: createContact() -> { step(car, bodies.list, back) -> { id, impact, pos, nx, nz } | null }, after stepCars; changes only the own car
// js/fx/fx.js: update(..., others): [{ car }], smoke, spray and dust of other cars, no skid marks
// js/audio/audio.js: updateOthers([{ id, car, spec, parts? }], ear, dt), stopOthers(), sfx('contact', intensity); voices in js/audio/others.js
```

Contact is not a wall event: it does not end a drift.

### Other players heard and seen better, turn signals, headlight flash (2026-12-31)

```js
// js/car/signals.js (pure): LEFT, RIGHT, FLASH (bits), createSignals() -> { lamps, bits, press('left'|'right'|'hazard'), update(yaw, flashHeld, dt), reset() } for the
//   own car; createBlinker() -> { left, right, flash 0..1, tick, update(bits, dt), reset() } for any car. Only the bits travel, every client blinks by itself.
// js/net/bodies.js works out once per car and frame what picture and sound share: engine { rpm, throttle, gear, boosting } as sent (a smoothed throttle never
//   lifts fast enough to pop), pops (events of js/car/backfire.js), moment ('start' ... of js/fx/nitro.js), lamps (a blinker).
// js/audio/others.js: reads those; levels HEAR_RANGE, NEAR, LEVEL, TURBO, POPS, NITRO, and MOST = the limit of all of them together, so a crowd does not drown the own car.
// js/car/model.js: model.turn = { left, right: lit copies of the amber glass, drawn only while they burn, front, rear: [x, y, z] of the left lamps }, model.tailAt: the same for the tail lamp, lightTurn(mesh, v).
//   A lamp part joins with the option turn (js/car/lamps.js). js/car/beam.js: setFlash(v).
// js/car/carView.js: view.signals = lamps | null, view.glowAt = glowPlace(model, spec, drop, under), headGlow(on, flash).
// js/fx/lampGlow.js: createLampGlow(group, { most, sheets, size }): lamps as points and light on the road, two draw calls. Used by trafficLights.js and
// js/car/carGlow.js: createCarGlow(scene) -> { begin(camera, lights, heightAt, table?), put(state, place, signals, other?), putUnder(state, place), under, end(), count, dispose() }: head, tail and brake lamps, turn
//   signals, flash and flames of the other cars; of the own car the turn signals alone. Made once in main.js, so the warm-up compiles it. No light sources.
// js/net/remote.js: every record has flames (js/car/flames.js without its light, drawn up to FLAME_DISTANCE = 150 m), own head, tail and turn materials, shown.
// js/fx/fx.js: OTHERS_ALPHA thins the tire smoke of the others.
// js/car/underglow.js: createUnderglow(group, { most, grain }) -> { mesh, begin(eye, heightAt), put(car, place), end(), wet, sky, power, count, dispose() }: the light under the cars,
//   one draw call for all of them, no light source. place = glowPlace(): under is the colour (index into UNDERGLOWS of js/car/build.js, build key `underglow`, 0 = off), tubes
//   where the strips sit (from the spec, so a new car has it at once). heightAt returning Infinity: the plane the wheels stand on. carGlow has the one of the road,
//   js/menu/showroom.js its own for the hall, js/fx/intro.js draws that of the road in the dark. LIGHT_KEYS (build.js): keys that do not change the model of a car.
//   Cost: node dev/play.mjs --script=dev/underglow-cost.mjs
```

### Online race (2026-12-19)

Spec `docs/superpowers/specs/2026-12-19-online-race-design.md`. The host starts it from the pause menu; the server sets the time of GO.

```js
// A new setup while others drive: on the room page it is only the host's draft (net.draft) until Drive sends it. turn counts the setups of a room; whoever
//   drives changes at the server time `at` (SETUP_COUNTDOWN later; now when nobody drives): js/main.js changeFrame() -> changeRun() -> runInRoom(), the pause stays
//   a pause. The server passes on a state only from cars on the setup of that moment (inStep), net.settle() forgets the old road. Check: dev/soak-change.mjs
// js/net/protocol.js: SETUP_COUNTDOWN, RACE_COUNTDOWN, RACE_GRACE, RACE_MAX (ms)
// js/net/client.js: race = { go, slots: [id], done: Map(id -> { time, score }) } | null; events 'grid', 'result', 'over'; player.raced
// js/game/grid.js: gridSpot(track, i, n) -> { pos, yaw } like track.spawn; GRID_FRONT, GRID_PITCH
// js/game/race.js: run { dist, time } = m and s since the car first rolled (HUD in traffic); launch() starts the clock where the car stands (the first line crossing is then no lap), raced = m in race order, respawn(home)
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

Spec `docs/superpowers/specs/2026-12-20-time-weather-design.md`. The player picks a time and a weather per track on the drive screen;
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
// js/track/steps.js: long builds are generators that yield where they may be interrupted (a yielded text: what comes next, for the loading note). atOnce(build) runs one in one go, await inSteps(build, { ms = 40, say }) gives the page its turn in between.
//   buildTrackSteps, nearestSteps, terrainSteps, worldSteps, expresswaySteps, coastSteps, citySteps, planNatureSteps. main.js buildInSteps(id, force, say): the game loop rests meanwhile (`building`).
// js/world/world.js: worldSteps, createWorld(scene, track, { quality, time, weather }) -> + look (Mood), conditions, flash(power), streaks, streetLights
//   streetLights[i].userData.streak = [r, g, b, power per intensity], when a lamp is not a warm street lamp (main.js wetSpots)
// js/world/port/look.js: portLook(mood) = the mood darkened for the port at night (moods.js stays as it is)
// createWorld().roof / .rainAt: the hall over the port's road for createRain, else null
// js/world/port/port.js (only def.place 'harbour'): createPort(scene, track, tex, mood, tierSettings(tier).port)
//   -> { terrain, groundMaterial, wallMaterial(map), moving, lamps, streetLights, update(dt, focus), dispose() }; replaces terrain.js.
//   plan.js: places and paths, no three.js (tests/port.test.mjs); light.js: lamp light baked into a map, read by every material of the port
// js/world/sky.js: createSky(scene, quality, noise, look) (Mood or name) -> + flash(power), flashLevel; two cloud layers (a change of weather comes over as a front: look.sky.front, coverOld, coverNew), stars, moon, rain shafts, rainbow
// js/world/haze.js: replaces the fog chunks of three.js for every material: glow toward the sun and ground mist on top of the plain fog.
//   uBank: a bank of fog at one place, bankAlong(from, way) = share of light lost (bankTone: how bright its top is), clearAlong(vHaze) = what mist and bank leave of a lamp; zero but for Mood.haze.bank { x, z, rx, rz, density, top, phase }.
//   attachHaze(scene, { sunDir, glow, mist, mistHeight, bank? }) -> { setBase(y), dispose }; only that scene gets it (set in onBeforeRender, zero
//   after), HAZE_GLSL hazeColor(base, dir) keeps sky and land in one colour. Import it before anything compiles (sky.js does).
//   Mood.haze { glow, mist, height } and Mood.sky.away/cirrus/moon/gap/veil/bow/meet feed both.
// js/world/road.js: roadWet = { value }, wetMarks = { value } (shader uniforms); createRoad(...).setWet(w)
// js/world/puddles.js: createPuddles(scene, track, { lean }) (lean, for the port: tilted with the road, soft edge) -> { mesh, setVisible, dispose }
// js/world/port/plan.js: ZONES (the seven parts of the lap: from, colour, lamp light), zoneAt(dist); planPort(track) says where
//   everything stands (tests/port.test.mjs: nothing between the walls). Shapes: models.js, machines.js, town.js, plant.js (Steel, build.js);
//   inland.js: hills, city, motorway, chimneys, flare, steam behind the port; sea.js: everything beyond the quay
//   surfaces.js: portSurfaces() = { colour, relief }, two array textures shared by ground, walls and steel (LAYER: container, corrugated, steel, brick, concrete;
//   photos of js/world/photos.js, plain grey until they are there); SURFACE_GLSL: surf(layer, metres), surfRelief, bump
//   light.js openSky(blockers): share of the sky each place sees, GLSL portOpen(point); the foot of stacks and houses is darker, day and night
//   horizon.js: createHorizon(mood, { time, glows, steel }) = { group, shapes, update(dt), dispose }: towers (TOWERS), big wheel (WHEEL), airship, airliners, helicopter, beams, fireworks
//   sounds.js: createSounds(plan, bounds, { night, rain, wind, welds, weldOn, heli, rider, slams, inside }) = { places, shots, update(time, focus) }: what is heard where; world.nature in the port
//   facade.js: parts that give a front its depth (front toward +z): wallAround (wall with holes), reveal, glazing, plate, cornice, upperFloors, groundFloor, dormer, gables, lantern, scroll; used by town.js and the sheds
//   brands.js: every logo, shop sign, wall painting and part name on one drawn sheet: markSheet(), markUv(name), COMPANIES; put up with Steel.mark / Steel.band (SKIN.mark, SKIN.wall).
//   vehicles.js: civilCar(s, type, far) (CAR_TYPES), van, truckGeometry(kind) (TRUCKS), transporter; SKIN.car: smooth lacquer, only its white parts take the instance colour; SKIN.decal: a picture without rust
//   dock.js: the dry dock hall over the road (plan.hall: middle, long, wide, high, row = posts between road and dock; HALL in plan.js) with the submarine SUB,
//     hanging stages on the slipway ship, dockWelds(hall), dockCraneAt(time). weld.js: weldOn(k, t), createWelding(places, time, { sparks, arcs }) -> { group, update(focus), dispose }
//     (bouncing sparks; the three nearest arcs light everything through uArc in light.js), createSmoke(list, time, { puffs, wind }) -> { mesh, dispose }
//   units.js: works of the refinery, unit(s, kind, i, lamp) (plan.units, WORKS in plan.js: frame, control, heater, cooler); tankGeometry(r, h, look) at true size
//   sea.js createSea(mood, { detail, time, glows, lights, heightAt }): in a storm also breakers along the wall; at OVER one comes over onto the road when the car
//     (focus) is near, seen and heard only (.slams of the last update). quality.js port: waves, spray, frames, props, puffs, sparks per tier
//   train.js: locoGeometry, wagonGeometry(kind) (WAGONS, wagonKind(i)), railcarGeometry
//   meet.js: the drift meet at MEET (plan.js): meetGeometry(night, glows), createCrowd(material, night, rain) -> { group, update(time, x, z), dispose }; parkedCar(s, id): a car of the game
//     as a still thing (buildModel, then coarsen). A change of js/car/model.js shows here too. RIDE, rideAt(time): the crane that rolls over the road
//     A container's owner travels in its instance colour: ownedColor(rgb, company) in materials.js. No real brands; new names only
// js/world/streaks.js: createStreaks(scene, { max, mirror, only }) (only: map with red = road, green = its height) -> update(camera, lights [{ x, y, z, h, r, g, b, power, fx, fz }], wet), STREAK_MAX
// js/fx/rain.js: createRain(scene, { tier, color, random, groundAt, roof }) -> update(dt, camera, intensity, wind), setVisible, setInside(on), setColor,
//   setBeam(pos, dir, power) (headlights light the drops), splashes (only with groundAt), dispose; RAIN_COUNTS. Streaks follow the
//   speed of the drop relative to the camera; a camera cut (> 140 m/s) is ignored.
// js/world/storm.js: createStorm({ random, onFlash(power), onThunder(power, delay) }) -> update(dt), reset(); a strike every 8-20 s
// js/car/glassDrops.js: createGlassDrops(parent, seat, doorUniforms) -> update(dt, intensity, speed), setTint, setScene(texture|null), setVisible, onWipe(sweep)|null, dispose;
//   wiperTiming(intensity) -> { sweep, period }. Lies on windscreen and side windows (seat.cabin.pillarA, .windows, .point); wipers are
//   drawn in its shader. carView: view.rain, setDropTint(c), setGlassScene(t), setOnWipe(fn). post.render({ glass: true }) copies the frame into post.view for it.
// js/car/doorWindows.js: the two front side windows, key B, TRAVEL s from closed to open, closed for every new run and car, not for a respawn.
//   view.windows { press(), close(), open 0..1, moving, setTint(c) }; doorUniforms(design.cabin) -> { full, uniforms } (model.door), one set per car shared by
//   the dark glass outside (openGlass), the clear pane seen from the seat and the drops: DOOR_GLSL doorGlass(body place) < 0 is no glass. Not sent online.
// js/fx/ssr.js: SsrPass (High and Ultra, wet roads); js/fx/post.js: PASSES.high + 'ssr', ssrOn(tier, wet), post.setWet(on), post.ssr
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
// PHOTOS.bamboo: eight canes side by side, three joints high; trees.js puts one cane of it on each cane (branch.cane, branch.joint). The
// bamboo cell of the atlas hangs to its right: trees.js turns that side of the card down.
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
//   sunShadowUniforms + SUN_SHADOW_GLSL (float sunShadowAt(vec3 worldPos), 1 = lit), bakeSunShadow, sweepSunShadow (the sun moves: redrawn in small steps, step(shining) every frame, now() at once), attachSunShadow (passed to attachHaze as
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
// js/net/remote.js: every record has figure (js/car/driverFigure.js), hidden and at rest beyond DRIVER_DISTANCE = 90 m, back within DRIVER_BACK = 85 m
// (the other small parts: DETAIL_DISTANCE = 25 m; chrome, mirrors, small lamps: FAR_DISTANCE = 50 m; cabin shell, lining and underbody, which close
// the view through the open skin under the glass: SHUT_DISTANCE = 160 m). Cars of one look share the light in the cabin: that of the car nearest to the camera.
// Triangles of another player's car: at most 200k near, 100k from 50 m, 60k from 160 m (tests/net-remote.test.mjs); its shapes swap at 50 and 160 m.
// js/car/coarse.js: coarsen(geometry, [{ off, edge, turn }], { uv }): generator, gives per step a geometry with a new, shorter index over the same
//   vertices. Reads geometry.userData.twins = [first vertex, count] of the mirrored left halves (Bucket in js/car/shell.js).
// js/car/wheels.js: drop(wheel) gives a wheel back, setTireDirt(v) is the dirt of the shared tires; setDirt(v) does rims and tires.
// js/net/remote.js: remotes.setHeadlights(on): glow of the head lamps. Their body shell throws a shadow in the own headlights.
// js/menu/attract.js: on a road narrower than 13 m the title camera stays between the rails.
```
