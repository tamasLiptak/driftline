# DRIFTLINE Phase 1 (drivable prototype) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: the user chose parallel subagents (split-coding-tasks-across-agents). Tasks 2 to 5 run in parallel against `driftline/CONTRACT.md`; Task 6 integrates. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A browser prototype with two cars, one test track, walls, drift-to-boost and both driving modes, good enough for the user to judge the driving feel.

**Architecture:** Pure-JS simulation (`physics`, `track`, `game`) stepped at a fixed 1/120 s, with a Three.js view layer that only reads state. Modules meet only at the signatures in `CONTRACT.md`. `js/main.js` wires them together.

**Tech Stack:** ES modules, Three.js r170 (vendored), plain Node 24 for server and tests. No build step.

**Spec:** `driftline/docs/superpowers/specs/2026-12-14-driftline-design.md`

Phases 2 to 5 of the spec (look sample, content, menus and garage, balancing) get their own plans after the user's drive test, because its outcome changes them.

## Global Constraints

- All new files live under `driftline/`. kickmx files are read-only reference. Sole exception: one added entry in `.claude/launch.json` so the preview can start.
- No runtime libraries besides Three.js 0.170 in `driftline/vendor/`. No network loading, no model, image or sound files.
- `js/physics/`, `js/track/`, `js/game/` import neither Three.js nor browser APIs.
- Fixed step 1/120 s. Same inputs give the same run on the same machine. No `Math.random` or clock reads in the simulation.
- Physics knows nothing about points, boost rules or display. Boost arrives as a number in the inputs.
- Server port 5174, started with `npm start`.
- Visible text and code comments in English. Units: km/h on screen; meters, seconds, radians in code.
- No real brands, logos, model or track names.
- No AI opponents. Scripted drivers exist only in `tests/`.
- The folder is not a git repository: skip commits.

## Review Focus

1. The browser tab loses focus while keys are held: keys release, and the simulation does not fast-forward on return. (Tasks 5 and 6)
2. Restart or reset in the middle of a drift: no leftover pending boost, score, skid strip or smoke trail. (Tasks 4 and 6)
3. The car gets wedged nose-first in a wall corner: reverse gets it out, no jitter, no tunneling. (Task 2)
4. Keyboard-only driving with digital steering: a held drift does not snap into a spin in Arcade. (Task 2)
5. Repeated Shift taps open the Windows Sticky Keys dialog: boost needs a second key, `F`. (Task 5)

---

### Task 1: Contract and scaffold (coordinator)

**Files:** Create `driftline/CONTRACT.md`, `driftline/package.json`, `driftline/index.html`, `driftline/server/index.cjs`, `driftline/vendor/three.module.js` (copy). Modify `.claude/launch.json`.

**Interfaces:** Produces every signature used below. `CONTRACT.md` is the single source of truth.

- [ ] Write `CONTRACT.md` with the signatures for Physics, Track, Game, View, Input, Audio and HUD.
- [ ] `package.json`: `type: module`, `start` = `node server/index.cjs 5174`, `test` = `node --test tests/`.
- [ ] Static server: serves only files inside `driftline/`, rejects path traversal with 403, sends JS as `text/javascript`, sends `Cache-Control: no-store`.
- [ ] Verify: `curl -s -o /dev/null -w "%{http_code}" localhost:5174/` prints 200, and `--path-as-is localhost:5174/../package.json` does not print 200.

### Task 2: Car physics (agent A)

**Files:** Create `js/physics/{vec,specs,tire,drivetrain,car,walls,frame}.js`, `tests/physics.test.mjs`, `tests/helpers/flatTrack.mjs`.

**Interfaces:** Consumes the `Track` queries. Produces `CAR_SPECS`, `createCar`, `resetCar`, `stepCars`, `snapshotCar`, `restoreCar`, `packFrame`, `lerpFrame`.

- [ ] Write the failing tests, one per line:
  - 0 to 100 km/h on dry asphalt, Arcade: Kaido 86 6.0 to 8.5 s, Brawler V8 4.0 to 6.0 s.
  - Top speed: Kaido 180 to 210 km/h, Brawler 230 to 265 km/h. `boost: 1` adds 35 to 45 % drive force and 9 to 15 % top speed.
  - Steady cornering grip in Arcade: 0.95 to 1.35 g dry. Wet is at least 20 % lower in Arcade and at least 30 % lower in Sim.
  - Handbrake entry from 80 km/h, then a scripted controller: body slip stays within 30° ± 12° for at least 5 s, both cars, Arcade.
  - Throttle kick entry and weight-transfer entry (quick left-right steer) each reach 15° slip without the handbrake, Brawler.
  - Lifting the throttle in a held drift reduces the slip angle within 1 s.
  - Transition: from +25° to −25° in under 2.0 s without slip staying below 12° for more than 0.6 s.
  - Digital keyboard script in Arcade: 0.4 s handbrake, then full throttle with steer held at full lock into the turn for 3 s. Slip stays under 90°, both cars.
  - The same script in Sim may spin. With no driver correction, Sim reaches a larger slip angle than Arcade.
  - Stability: 60 s of seeded random inputs and a run at 83 m/s give only finite numbers and |slip| of every wheel in range.
  - Determinism: two identical runs are deeply equal. Snapshot, 200 steps, restore, 200 steps gives identical state.
  - Walls: hits at 20, 40 and 70 m/s at 10°, 45° and 90° never cross the wall, and emit a `wall` event with the normal impact speed.
  - Wedged in a 90° corner: full brake (reverse) for 3 s moves the car at least 2 m away.
  - Parked on an 8 % slope with the handbrake: moves less than 0.05 m in 5 s.
- [ ] Run `node --test tests/physics.test.mjs`. Expected: FAIL.
- [ ] Implement: rigid body, four ray wheels with spring, damper and anti-roll, combined-slip tire curve with a soft fall-off, load sensitivity, torque curve, limited-slip differential, automatic and manual gears. Assists are separate functions applied only according to the mode table.
- [ ] Run again. Expected: PASS. One car step under 0.05 ms on average.

### Task 3: Track (agent B)

**Files:** Create `js/track/{spline,trackDefs,buildTrack}.js`, `tests/track.test.mjs`.

**Interfaces:** Produces `TRACK_DEFS`, `buildTrack(def): Track`.

Test track `proving-ground`: closed, 1,400 to 1,900 m, 12 to 15 m wide, with a long straight, a wide sweeper (radius 60 to 80 m), an S-bend, a hairpin (radius 16 to 22 m), a 4 to 7 % descent, and a wet section covering a full corner. Beside it lies a flat open pad of at least 80 × 80 m, reachable from the road, for free practice.

- [ ] Write the failing tests: length and width in range; the loop closes; no two non-adjacent road parts are closer than 12 m edge to edge; `heightAt` is continuous (under 0.15 m change per 0.5 m on the road); `project` with and without a hint agree; `surfaceAt` returns `asphalt` on the dry centerline, `wet` in the wet section, and `curb`, `grass` or `gravel` outside; walls never intrude on the road; every straight line from the road outward hits a wall before leaving the bounds; checkpoints are ordered and 8 or more; building twice gives identical data; 100,000 `heightAt` calls take under 50 ms.
- [ ] Run `node --test tests/track.test.mjs`. Expected: FAIL.
- [ ] Implement. Adapt `js/world3d/spline.js` from kickmx. Bake heights into a grid for O(1) queries and bucket walls for `wallsNear`.
- [ ] Run again. Expected: PASS.

### Task 4: Drift, boost and lap rules (agent B, after Task 3)

**Files:** Create `js/game/{drift,race}.js`, `tests/game.test.mjs`.

**Interfaces:** Consumes `CarState`, `CarEvent`, `Track`. Produces `createDrift()`, `createRace(track)`.

Exact rules: a drift starts at 12° slip above 35 km/h with two or more wheels on `asphalt`, `wet` or `curb`. It ends after 0.6 s without the condition. Above 100° or rolling backwards it ends as `spin`. Pending boost grows with angle (maximum from 45°) and speed. A clean end banks it, capped at 100. A wall hit with impact of 1.5 m/s or more drops the pending value and keeps the bar. Firing needs 10 % to start, lasts while held, and drains a full bar in 3 s.

- [ ] Write the failing tests, one per rule above at its exact threshold, plus: a side change inside 0.6 s keeps the drift alive and raises the multiplier; `reset()` clears pending, score and multiplier; a 40° drift at 80 km/h for 3 s banks 25 to 35; a skipped checkpoint blocks the lap until it is passed; best and last lap are correct; driving backwards over the line does not count.
- [ ] Run `node --test tests/game.test.mjs`. Expected: FAIL. Implement. Run again. Expected: PASS.

### Task 5: View, input, sound and HUD (agents C and D)

**Agent C files:** `js/car/carView.js`, `js/world/world.js`, `js/fx/{camera,smoke,skidmarks,fx}.js`, `dev/view.html`, `dev/view.js`.
**Agent D files:** `js/input.js`, `js/audio/{audio,engine}.js`, `js/ui/{dom,hud,startPanel}.js`, `css/style.css`, `tests/input.test.mjs`, `dev/ui.html`, `dev/ui.js`.

**Interfaces:** Consume `CarState`, `Track`, and the drift and race state. Produce `createCarView`, `createWorld`, `createChaseCamera`, `createFx`, `createInput`, `createAudio`, `createHud`, `createStartPanel`.

- [ ] C: smooth-shaded cars with two distinct silhouettes, steered and spinning wheels, body roll, brake lights; a clear road with edge lines, curbs, barriers, the wet section visibly darker and glossier; soft dense smoke driven by wheel slip, spray on wet, skid marks, sparks, boost flames; three cameras (chase following the direction of travel, far, hood).
- [ ] C: `dev/view.html` shows both cars in a faked drift without physics. No console errors.
- [ ] D: tests for input smoothing: full lock on the keyboard takes longer at 150 km/h than at 30 km/h; releasing returns to center; a window `blur` releases every key; edge keys fire exactly once; both `Shift` and `F` give boost.
- [ ] D: HUD with speed, gear, rpm, boost bar, pending boost, drift angle, score and multiplier, lap times, minimap. Start panel chooses car, mode and automatic or manual, and lists the controls.

### Task 6: Integration and proof (coordinator)

**Files:** Create `js/main.js`, `driftline/README.md`, `tests/integration.test.mjs`.

- [ ] Integration test: a scripted driver follows `proving-ground` in both cars in Arcade, finishes a lap, completes at least one clean drift and banks boost.
- [ ] Main loop: accumulator with at most 12 steps per frame, pause on hidden tab, restart and reset clear drift, effects and camera. Expose `window.DRIFTLINE` with `sim(seconds, input)` and `info()` for debugging.
- [ ] Run `npm test`. Expected: all pass.
- [ ] Drive it in the browser preview: both cars, both modes, drift, boost, wall hit, reset, restart. Expected: no console errors. Measure the frame rate.
- [ ] Independent review by an agent that has not seen the code, then fix what it confirms.
- [ ] Hand the prototype to the user for the drive test.
