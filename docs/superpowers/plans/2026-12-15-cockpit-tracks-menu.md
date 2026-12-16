# DRIFTLINE: Cockpit, two tracks and menu. Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: the user chose parallel subagents (split-coding-tasks-across-agents). Task 0 is the coordinator's. Tasks 1, 2 and 3 run in parallel against `driftline/CONTRACT.md`. Task 4 integrates, Task 5 is an independent review. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A cockpit with real-looking hands that steer hand over hand, two new tracks (Redline Circuit, Kurogane Pass), and a menu flow from title screen to track choice to a car turntable to the race and its result.

**Architecture:** Same layering as phase 1. The pure-JS simulation (`js/physics`, `js/track`, `js/game`) is stepped at 1/120 s, and the Three.js view only reads its state. New contract pieces:
- open tracks with a finish line
- a race end
- a track mood
- a per-step autopilot
- hand-over-hand logic as pure JS
- a menu API that `js/main.js` drives

**Tech Stack:** ES modules, Three.js r170 (vendored, import map), Node 24 for the server and `node --test`. No build step.

**Spec:** `driftline/docs/superpowers/specs/2026-12-15-cockpit-tracks-menu-design.md`, building on `driftline/docs/superpowers/specs/2026-12-14-driftline-design.md`.

## Global Constraints

- kickmx files stay read-only. All work is under `driftline/`.
- No runtime libraries besides the vendored Three.js 0.170. No model, image or sound files: everything is generated in code.
- `js/physics/`, `js/track/`, `js/game/` and `js/car/steeringHands.js` import neither Three.js nor browser APIs. No `Math.random`, no clock.
- Fixed step `DT = 1/120`. The same inputs give the same run.
- **The driving feel is approved: do not change `js/physics/*`.** If drift does not beat grip on a new track, change the track layout first. Boost values are a last resort, and only the coordinator may change them.
- Visible texts and code comments in English. km/h on screen.
- No real brands, logos, model or track names.
- No AI opponents. The autopilot only drives the title-screen background and the tests. It never races against the player.
- Performance, measured in the built-in browser pane on the RTX 4060 at full HD:
  - median and 95th-percentile frame time at most 7 ms, in chase and cockpit view, on all three tracks
  - `DRIFTLINE.info().resolution` stays 1
- The folder is not a git repository, so skip commits.
- Parallel helpers share one folder:
  - Edit only the files you own (ownership table in Task 0).
  - Run your own test files while working. Run `npm test` once at the end.
  - If another helper's test file fails, report it. Do not fix it.

## Review Focus

1. **Switching tracks five times in a row** (menu, pick another track, race, quit) must not leak GPU memory or leave the old world visible. Pinned in Task 4, Step 4.
2. **Pass edge cases:**
   - Driving backwards over the start or finish line on the pass never starts or ends the run.
   - A reset before the first checkpoint puts the car back at the spawn.
   - Pinned in Task 2, test `pass: reversing over a line does nothing`.
3. **The finish line:**
   - Crossing the finish ends the race exactly once, even if the car rolls on, resets or crosses again.
   - Restart from the result screen clears `finished`.
   - Pinned in Task 2, test `finish fires once and restart clears it`.
4. **Old or broken saved data:**
   - Old saved data (`driftline.view` with `{mode, fov}`) or a corrupt localStorage entry loads the defaults or migrates. It never throws.
   - Pinned in Task 3, test `corrupt or old saves fall back to defaults`.
5. **Handbrake during a regrip at full lock:** the right hand goes to the lever, the left hand keeps holding, the wheel never goes unheld for longer than a free spin. Pinned in Task 1, test `handbrake wins over a regrip, left hand keeps the rim`.

---

### Task 0: Contract and seeds (coordinator)

**Files:**
- Modify: `CONTRACT.md`
- Modify: `js/track/trackDefs.js` (only the new fields on Proving Ground)

**Ownership for Tasks 1–3**

| Helper | Owns |
|---|---|
| 1 Cockpit | `js/car/*`, `js/fx/camera.js` (only if the eye or head needs it), `dev/view.*`, `tests/hands.test.mjs` |
| 2 Tracks | `dev/track.*` (new), `js/track/*`, `js/game/race.js`, `js/game/autopilot.js`, `js/world/*`, `tests/track.test.mjs`, `tests/game.test.mjs`, `tests/integration.test.mjs`, `tests/helpers/*`, `dev/balance.mjs` |
| 3 Menu | `js/main.js`, `js/ui/*`, `js/menu/*` (new), `js/save.js` (new), `css/*`, `index.html`, `tests/save.test.mjs`, `tests/input.test.mjs`, `js/input.js`, `dev/ui.*` |
| Coordinator | `CONTRACT.md`, `README.md`, `js/physics/*`, everything else |

- [ ] **Step 1: Write the new contract sections into `CONTRACT.md`.** The exact text of the interfaces is below.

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

- [ ] **Step 2: Add the new fields to Proving Ground** in `js/track/trackDefs.js`: `kind: 'circuit', laps: 3, mood: 'day', blurb: 'Open test track with a wet bend and a practice pad.'`. The menu helper can then work against one finished track before the others exist.
- [ ] **Step 3: Run `npm test`.** Expected: 112 pass. This is the baseline every helper starts from.

---

### Task 1: Cockpit, hands and hand-over-hand steering (helper 1)

**Files:**
- Create: `js/car/steeringHands.js` (pure), `js/car/hands.js` (Three.js meshes for gloves and arms), `js/car/interiorTextures.js` (canvas textures for leather, cloth, carbon and stitching)
- Modify: `js/car/cockpit.js`, `js/car/model.js` (interior only), `js/car/carView.js` (`setHeadlights`)
- Test: `tests/hands.test.mjs`

**Interfaces:**
- Consumes: `car.steerAngle`, `car.handbrake`, `car.rpm`, `car.gear`, `car.speed` (CONTRACT physics); the seat measurements `model.js` already returns (`eye`, `wheel`, `dashTop`, `dashRear`, `floor`, `seatZ`, `outline`, `cutaway`).
- Produces: `createSteeringHands()` and `WHEEL_RATIO` as specified in Task 0, and `view.setHeadlights(on)`.

Driving through the hand-over-hand sequence (rules from spec section 5):
- At rest the hands grip at −π/2 and +π/2 (9 and 3 o'clock).
- Up to 90° of wheel angle both hands stay attached.
- Beyond that, the hand that would cross the top lets go. It moves over the other hand on an arc and grips again on the far side.
- A regrip takes 0.12–0.2 s.
- Free spin: the wheel turns faster than 6π rad/s (3 rev/s). Both hands then open (`open > 0.5`, detached). Once the rate is under 3π rad/s for 0.1 s, or after 0.4 s at the latest, they regrip. (Changed at integration from 2 rev/s, see spec section 5.)
- Handbrake: as soon as `handbrake > 0.05`, the right hand goes to the lever (`onLever`). Even a regrip in progress is interrupted.

- [ ] **Step 1: Write the failing tests** in `tests/hands.test.mjs`. Helper `run(hands, wheelOf(t), seconds, handbrake = 0)` steps at `DT = 1/120`, with `wheel = wheelOf(t)`. Tests:

```js
test('rest: grips at 9 and 3 o\'clock, both attached', () => {
  // after 0.5 s at wheel 0: |left.grip + PI/2| < 0.05, |right.grip - PI/2| < 0.05, both attached, open < 0.2
});
test('up to 90 degrees both hands ride along without a regrip', () => {
  // ramp wheel 0 -> PI/2 over 0.5 s: both attached on every step, moving === 0 on every step,
  // left.grip - wheel stays within 0.02 of -PI/2
});
test('full lock 390 degrees regrips at least twice and the wheel is always held', () => {
  // ramp wheel 0 -> 390 deg at 1 rev/s, hold 0.5 s, back to 0 at 1 rev/s, hold 0.5 s:
  // regrips (moving rising from 0) >= 2 each way; on every step at least one hand attached;
  // every regrip lasts 0.12..0.2 s; at the end the rest test holds again
});
test('both directions are mirror images', () => {
  // the run to +390 deg and the run to -390 deg give left.grip(t) === -right.grip(t) within 1e-9
});
test('a hand never sits more than 0.6 rad past 12 o\'clock on its own side for longer than a regrip', () => {
  // left: grip <= 0.6 rad unless moving > 0; right: grip >= -0.6 unless moving > 0
  // (this keeps the arms out of the windscreen)
});
test('fast counter-steer opens both hands, then they catch the wheel', () => {
  // wheel from +200 deg to -200 deg in 0.15 s: within 0.1 s both open > 0.5 and detached;
  // hold still: within 0.25 s + 0.2 s both attached again
});
test('handbrake wins over a regrip, left hand keeps the rim', () => {
  // start a regrip at full lock, pull handbrake 1 at the first step of moving > 0:
  // right.onLever within 0.2 s, left.attached on every step, release: right back on the rim within 0.4 s
});
test('a small gamepad wobble moves nothing', () => {
  // wheel = 0.3 * sin(2 * PI * 3 * t) for 2 s: no regrip, both attached throughout
});
```

- [ ] **Step 2: Run `node --test tests/hands.test.mjs`.** Expected: FAIL, the module does not exist.
- [ ] **Step 3: Implement `js/car/steeringHands.js`.** The state machine is the builder's choice; it must pass the tests.
- [ ] **Step 4: Run `node --test tests/hands.test.mjs`.** Expected: all pass.
- [ ] **Step 5: Drive the arms and hands from `HandState`** in `js/car/hands.js` and `cockpit.js`. Replace the phase-1 clamp logic.
  - Gloves with a thumb and four fingers in two segments. The finger curl follows `open`.
  - Forearm with a suit sleeve and a cuff.
  - A detached hand moves on an arc 6–10 cm in front of the rim, never through it.
  - The handbrake reach from phase 1 stays as it is.
- [ ] **Step 6: Rebuild the interior look** (spec section 5, "Aussehen"):
  - Dish steering wheel: 3 spokes, a leather rim (tube with 24 or more radial segments), stitching, a top marker.
  - Round tacho and speedo: chrome bezel and a glass layer. The gear shows large in the middle. Keep the shift lights.
  - Rounded edges on the dash, door cards, console and seats.
  - `interiorTextures.js` makes canvas textures for leather, cloth, carbon and stitch lines. Build each once and share it between both cars.
  - Per car, kaido86: plain, with a cage. brawlerV8: wider, with orange accents.
- [ ] **Step 7: Add `view.setHeadlights(on)` in `carView.js`:** two `SpotLight`s (no shadows) and emissive lenses. When off, the lights get intensity 0 but stay in the scene, so turning them on does not recompile the shaders.
- [ ] **Step 8: Check in the browser** via `dev/view.html` or the game.
  - `DRIFTLINE.start({carId})`, `DRIFTLINE.hold()`, `DRIFTLINE.sim(...)`, `DRIFTLINE.camera('cockpit', 90)`, for both cars.
  - Screenshots: straight; full lock mid-regrip; free spin; handbrake.
  - At 90° FOV and the wheel straight, the windscreen shows about half of the picture, as in phase 1. No arm crosses the middle of the screen while driving normally.
  - Measure `DRIFTLINE.info().frameMs` in cockpit view with the pane visible. Expected: at most 7 ms, resolution 1.
- [ ] **Step 9: Run `npm test`.** Expected: all pass.
- [ ] **Step 10: Report** (short): changed files, screenshot notes, frame time, open issues.

---

### Task 2: Open tracks, race end, autopilot, Redline Circuit and Kurogane Pass (helper 2)

**Files:**
- Modify: `js/track/buildTrack.js`, `js/track/trackDefs.js`, `js/track/*` as needed, `js/game/race.js`, `js/world/*`, `tests/helpers/lapDriver.mjs`, `dev/balance.mjs`
- Create: `js/game/autopilot.js`, `js/world/moods.js`
- Test: `tests/track.test.mjs`, `tests/game.test.mjs`, `tests/integration.test.mjs`

**Interfaces:**
- Consumes: the physics contract (unchanged).
- Produces, as specified in Task 0:
  - open tracks, `startDist`, `trackOutline`
  - race `finish`, `finished`, `totalTime`, `laps`
  - `createAutopilot`
  - world moods, `world.headlights`

Track targets (spec section 6):

| id | name | kind | length | width | laps | mood | must have |
|---|---|---|---|---|---|---|---|
| `redline-circuit` | Redline Circuit | circuit | 2000–2400 m | 14–16 m | 3 | afternoon | curbs, gravel traps, grandstands, wide learner corners |
| `kurogane-pass` | Kurogane Pass | pass | 2800–3200 m | 9–11 m | 1 | dusk | ≥ 4 hairpins (radius ≤ 25 m), rail on the valley side for the whole length, rock or bank on the hill side, lamps, forest |

`TRACK_DEFS` order: Redline Circuit, Kurogane Pass, Proving Ground.

- [ ] **Step 1: Write the failing tests.**
  - Turn every existing test in `tests/track.test.mjs` into a loop over `TRACK_DEFS`, keeping the test names with the track id added.
  - Pad tests run only where `pad` is set.
  - Add these tests:

```js
test('<id>: matches the table', () => { /* kind, laps, mood, length and straight width in range */ });
test('kurogane-pass: open, downhill, not too steep', () => {
  // closed === false; heightAt(start) - heightAt(finish) between 150 and 300 m;
  // grade over any 20 m of road <= 12 %; at least 4 corners with radius <= 25
});
test('kurogane-pass: pointAt and yawAt clamp at both ends', () => {
  // pointAt(-50) equals pointAt(0); pointAt(length + 50) equals pointAt(length)
});
test('kurogane-pass: both road ends are closed by walls', () => {
  // the flood-fill test must hold: walls cap the road behind the spawn and after the finish
});
test('<id>: checkpoints run from the start line to the end, spawn 8 m before startDist', () => {});
test('trackOutline is cheap and close to the built centerline', () => {
  // < 20 ms per def; every outline point within 3 m of some track point
});
```

  In `tests/game.test.mjs` (with a small synthetic track or the real defs):

```js
test('circuit: the last lap emits finish instead of lap', () => {
  // laps 3: events lap, lap, finish; race.finished; totalTime === sum of the three laps (1e-9)
});
test('finish fires once and restart clears it', () => {
  // keep driving and cross again: no event, lapTime/totalTime frozen; respawn(): still finished;
  // reset(true): finished false, bestLap kept
});
test('pass: clock starts at startDist, finish at the end, missed checkpoint blocks it', () => {});
test('pass: reversing over a line does nothing', () => {
  // backwards over startDist: not running; backwards over the finish: not finished; respawn before
  // the first checkpoint returns track.spawn
});
```

  In `tests/integration.test.mjs`, for every track and both cars:
  - The autopilot finishes the track.
  - In Arcade, drift with boost beats grip.
  - The pass has 1 run, the circuits 2 laps, and the last lap counts.

  Also add `driveLaps on Proving Ground gives the same lap times as before the refactor`. Record the current times first: run `node dev/balance.mjs` before you change anything and paste the numbers into the test, compared to within 0.01 s.
- [ ] **Step 2: Run `node --test tests/track.test.mjs tests/game.test.mjs`.** Expected: FAIL on the new tests only.
- [ ] **Step 3: Implement open tracks in `buildTrack.js`.**
  - Open polyline fillet, resample without wrap, clamped `pointAt`/`yawAt`, `startDist`.
  - End walls. Checkpoints from `startDist` to `length`.
  - Then `trackOutline`.
- [ ] **Step 4: Implement the race end in `race.js`.** On a pass, distances do not wrap.
- [ ] **Step 5: Run `node --test tests/track.test.mjs tests/game.test.mjs`.** Expected: all pass, with Proving Ground unchanged.
- [ ] **Step 6: Implement `createAutopilot`** by moving the logic of `driveLaps` into a per-step controller. Rebuild `driveLaps` on top of it. Then lay out both new tracks in `trackDefs.js`.
- [ ] **Step 7: Run `node --test tests/integration.test.mjs` and `node dev/balance.mjs`.**
  - Expected: all tracks finish, and drift beats grip with both cars in Arcade.
  - If drift does not beat grip, change the corners: radius, width, gradient. Do not touch the physics.
  - If it still fails, stop and report the numbers.
- [ ] **Step 8: Build the moods in `js/world/moods.js`.**
  - `day` is today's look.
  - `afternoon`: warmer, lower sun.
  - `dusk`: low orange sky, darker fog, sun intensity about 0.6, a stronger hemisphere fill, lamp lights near the car.
- [ ] **Step 9: Build the per-track scenery.**
  - Redline: grandstands, curbs, gravel.
  - Pass:
    - forest on both sides
    - rail on the valley side
    - rock face on the hill side
    - lamps with emissive heads every 40–60 m; at most 8 real `PointLight`s, moved along with the car
  - All with instancing or merged geometry, like the existing `scatter`/`merge` helpers.
- [ ] **Step 10: Check in the browser** with your own page `dev/track.html` + `dev/track.js` (create them; you own them). Do not touch `js/main.js`, which belongs to helper 3.
  - The page takes `?track=<id>`, builds the track and world, puts a car (`createCarView`) driven by `createAutopilot` on it, and follows it with `createChaseCamera`. It exposes `window.TRACKDEV.info()` with `frameMs`.
  - Take a screenshot from the chase camera on each track.
  - Measure `frameMs`. Expected: at most 7 ms. Other helpers share the GPU, so the final measurement is done in Task 4.
- [ ] **Step 11: Run `npm test`.** Expected: all pass.
- [ ] **Step 12: Report** the lap and run times per track, car and driving style (grip / drift / drift with boost), the frame times, and open issues.

---

### Task 3: Title screen, track choice, car turntable, pause, result and save (helper 3)

**Files:**
- Create: `js/ui/menu.js` (replaces `startPanel.js`), `js/menu/showroom.js` (turntable scene), `js/menu/attract.js` (title background: autopilot and slow camera), `js/save.js`
- Modify: `js/main.js`, `js/ui/hud.js` (`hud.setTrack(track)`, lap "2/3", the pass shows the run time and progress in %), `css/style.css`, `index.html` if needed, `js/input.js` (only for `back`: Esc / B in menus)
- Test: `tests/save.test.mjs`, `tests/input.test.mjs`

**Interfaces:**
- Consumes:
  - `TRACK_DEFS`, `buildTrack`, `trackOutline`, `track.laps`, `track.mood` (Task 2)
  - `race.finished`, `race.totalTime`, `race.laps`, the `finish` event (Task 2)
  - `createAutopilot` (Task 2)
  - `world.headlights` (Task 2)
  - `view.setHeadlights` (Task 1)
  - `createCarView` (existing)
- Produces: `createMenu` and `createSave` as specified in Task 0.

Until Task 2 lands, only Proving Ground exists:
- Guard every use of a new field. `track.laps ?? 3` is fine.
- Feature-check `createAutopilot` by importing it from `./game/autopilot.js` inside a try/catch around a dynamic import. If it is missing, the title background shows a slowly orbiting camera around the parked car.

Rules (spec section 7):
- **Flow:** Title (Play, Settings, Controls) → Tracks (cards, Arcade/Sim toggle) → Cars (turntable, ← → to change car, Automatic/Manual, Race) → race → Result (Again, Choose track, Main menu).
- **Pause:** Resume, Restart, Settings, Main menu.
- **Back:** Esc / gamepad B goes one screen back. On the title screen it does nothing.
- **Input:** mouse, keyboard and gamepad on every screen. The focus is always visible.
- **Track switch:** in `main.js`, `loadTrack(id)`:
  - disposes the old world, building a new track and world
  - recreates the race and calls `hud.setTrack`
  - caches built tracks by id
  - sets the car's headlights from `world.headlights`
  - never builds tracks at page load except the saved one
- **Title background:** drives on the saved track. While it runs, there is no HUD and no sound except the menu music hook.
- **Turntable:** its own scene and camera, rendered into the same canvas while the car screen is open; the world is not rendered then. Soft studio light, floor reflection faked with a darkened mirrored copy or a gradient disc.
- **Settings:** the field of view slider from phase 1 moves here.
- **Save:** remembers the last track, mode, car, gearbox, camera and FOV, plus the best total time per track and mode, with the car used.

- [ ] **Step 1: Write the failing tests** in `tests/save.test.mjs` with a fake storage `{ getItem, setItem }`:

```js
test('defaults on an empty storage', () => {
  // get() = { trackId: 'redline-circuit', carId: 'kaido86', mode: 'arcade', manual: false, camera: 'chase', fov: 90 }
});
test('set merges and survives a new instance', () => {});
test('best and record keep the fastest time per track and mode', () => {
  // record('kurogane-pass','arcade',120,'kaido86') -> true; 125 -> false; 118 -> true;
  // best('kurogane-pass','sim') === null
});
test('corrupt or old saves fall back to defaults', () => {
  // storage throws on getItem -> defaults; 'driftline.save' = '{oops' -> defaults;
  // old 'driftline.view' = {"mode":"cockpit","fov":105} -> camera 'cockpit', fov 105; fov 2 (old level) -> 90
});
test('unknown track or car ids fall back to the defaults', () => {});
```

  In `tests/input.test.mjs`: `back` is an edge on Escape and on pad button 1.
- [ ] **Step 2: Run `node --test tests/save.test.mjs tests/input.test.mjs`.** Expected: FAIL on the new tests.
- [ ] **Step 3: Implement `js/save.js`** and the `back` edge.
- [ ] **Step 4: Run them again.** Expected: pass.
- [ ] **Step 5: Implement the menu, turntable, attract mode, `loadTrack`, result and pause** in `main.js`. Remove `startPanel.js` once `menu.js` covers it. Keep the `DRIFTLINE` debug helpers working, and add:
  - `DRIFTLINE.loadTrack(id)`
  - `DRIFTLINE.track` as a getter
  - `DRIFTLINE.menu`
- [ ] **Step 6: Check in the browser.**
  - Use the keyboard only, then the mouse only.
  - Play through: title → tracks → cars → race on Proving Ground → finish (use `DRIFTLINE.sim` with the autopilot if available) → result → main menu.
  - Pause → Settings → FOV → back → resume.
  - No console errors.
  - Turntable `frameMs` at most 7 ms.
- [ ] **Step 7: Run `npm test`.** Expected: all pass.
- [ ] **Step 8: Report:** changed files, screenshots taken, and what is waiting on Tasks 1 and 2.

---

### Task 4: Integrate and verify (coordinator)

- [ ] **Step 1: Read the three reports.**
  - Check the imports and names against the contract.
  - Fix any gaps at the seams, in the owner's file.
- [ ] **Step 2: Run `npm test`.** Expected: all pass, about 112 plus the new tests.
- [ ] **Step 3: Play through the full flow in the browser** with the RTX 4060 active:
  - every track, both cars, Arcade and Sim
  - cockpit view on the pass at dusk, with headlights
  - the finish and the result screen
  - a new best time is saved and shown on the track card
- [ ] **Step 4: Check for leaks with the Review Focus 1 check.**
  - Read `renderer.info.memory` once.
  - Switch tracks 5 times through the menu and read it again.
  - Expected: geometries and textures within +5 % of the first reading, and no old world objects left in `scene.children`.
- [ ] **Step 5: Measure performance** with the pane visible, on all three tracks, in chase and cockpit view: median and p95 over 180 frames.
  - Expected: both at most 7 ms, and `resolution` 1.
- [ ] **Step 6: Update the README:** tracks, the menu flow, and the controls (back).

### Task 5: Independent review (fresh subagent)

- [ ] Dispatch a reviewer that has not seen the code. It reads the spec, this plan and the changed files, then checks:
  - the contract against the code
  - the Review Focus items
  - the performance numbers from Task 4
  - the no-physics-change rule
  - Report: caveman style, findings ranked.
- [ ] Fix the confirmed findings. Then run `npm test` and the browser flow again.
- [ ] Hand over to the user for the drive test.
