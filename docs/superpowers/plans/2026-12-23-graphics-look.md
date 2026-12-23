# Graphics Look Implementation Plan

> **For agentic workers:** the user wants coding work split across parallel agents (skill `split-coding-tasks-across-agents`). The coordinator owns `js/main.js`, `js/fx/post.js`, `js/world/world.js`, `js/world/quality.js`, the docs and all merging. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Real shadows, light in the air, surroundings in the paint, soft lit smoke, true motion blur, photo asphalt and a garage hall, with a new Ultra tier; the two circuits are archived.

**Architecture:** One pure table says what each tier gets. The sun stands still, so its shadow over the whole pass is baked once at load and shared by surfaces and by the light in the air. Every screen effect is a pass in `js/fx/`, wired into `post.js` by the coordinator; every pass exists from the first frame, tiers only switch.

**Tech Stack:** Plain ES modules, three.js r170 (vendored), Node 24 `node --test`, headless Chrome scripts for pictures and frame time.

**Spec:** `docs/superpowers/specs/2026-12-23-graphics-look-design.md`

## Global Constraints

- `js/physics/*`, track layouts, `track.heightAt`, walls and puddles unchanged. `DESIGNS[id].size` and wheel radii unchanged.
- 1920x1080 on the RTX 4060, storm at night, chase and cockpit: Low and Medium at most 0.3 ms over the baseline of Task 1; High median at most 9 ms; Ultra median at most 12 ms; no frame over 20 ms caused by a refresh.
- WebGL2 only, at most 16 texture units per material, no new real lights, no shader compiled during a race.
- Textures at most 5 MB together, CC0, credited, with a stand-in. No brands, no ready-made models, no npm packages, no build step.
- Commit only when the user asks. `npm test` green after every task. `CONTRACT.md` updated in the task that changes an interface.

## Review Focus

1. A saved setup, room link or older client names an archived track: Kurogane Pass loads or the room is refused, never a crash or an empty world. Test in Task 2.
2. Changing tier, time or weather many times: baked shadow, cube and pass targets are freed; memory stays flat. Checked in Task 11.
3. Respawn, camera cut, pause, first frame, ghost view: motion blur gives no full-screen smear. Test in Task 8.
4. Driving straight into the sun or into a wall with lights on: the road stays readable, no blown-out spot. Pictures in Tasks 5 and 6.
5. A browser without float targets, or a photo that fails: the game draws without the effect, with the drawn texture. Tests in Tasks 3 and 4.

## Order

| Wave | Tasks | Who |
|---|---|---|
| 1 | 1, 3 | coordinator |
| 1 | 2 | agent (no `main.js`; reports the needed lines) |
| 2 | 4, 5, 7, 10 | four agents in parallel, own files |
| 3 | 6, 8, 9 | three agents in parallel, own files |
| 4 | 11 | coordinator, then a fresh review agent |

---

### Task 1: Baseline

- [x] Reference pictures on the pass: 8 places at dusk clear; one place in all 25 time and weather pairs; drifting with smoke; cockpit; garage. Keep them in `dev/photos/graphics-before/` (ignored by git).
- [x] Frame time with nothing else drawing, three runs each, with and without display sync: Low, Medium, High; dusk clear and night storm; chase and cockpit. Write medians and p95 into the ledger. These are the limits for all later tasks.
- [x] Reproduce the red glare: night storm, car against a red surface and against rock, cockpit and chase; switch off headlights, flames, streaks and smoke one at a time and write down which one makes it.

### Task 2: Archive the circuits

**Files:** `js/track/trackDefs.js` (lists only), `js/save.js`, `js/net/protocol.js`, `dev/*`, tests that name circuits.

**Interfaces - produces:** `TRACK_DEFS` = tracks in the game (`[KUROGANE]`), `ARCHIVED_TRACKS` = `[REDLINE, PROVING]`, `ALL_TRACKS` = both.

- [x] Failing tests: `TRACK_DEFS` holds only `kurogane-pass`; the default setup is `kurogane-pass`; a stored `trackId` `'redline-circuit'` loads as `'kurogane-pass'`; stored records, ghosts and grades of archived tracks survive a load and a save; `parseClient` refuses `create` with an archived track.
- [x] Implement. Tests about driving, layouts, walls and zones run over `ALL_TRACKS`, so no coverage is lost. `dev/balance.mjs`, `dev/view.js` and `dev/track.js` use `ALL_TRACKS`.
- [x] `npm test`. Expected: PASS, no fewer tests about physics and tracks than before.
- [x] Coordinator: title, menu with a single track card, attract drive and online screen looked at in the browser; boot time measured, because the title now loads the pass.

### Task 3: Tiers

**Files:** `js/world/quality.js`, `js/fx/post.js`, `js/save.js`, `js/ui/menu.js`, `js/main.js`. Test `tests/post.test.mjs`, new `tests/quality.test.mjs`.

**Interfaces - produces:** `tierSettings(tier)`, frozen:
`{ scenery, shadow: { size, range }, farShadow: px, carCube: { size, faces, every } | null, air: { scale, steps } | null, smoke: { scale } | null, blurTaps, lens: boolean, ao: { samples }, ssrSteps, leaves, rings }`;
`GRAPHICS = ['low','medium','high','ultra']`; pass order `render, gtao, ssr, air, smoke, bloom, lens, grade, blur, output`; saved flag `motionBlur` (default true).

- [x] Failing tests: the table matches "Who gets what" in the spec; unknown tiers give Medium; Ultra is never below High in any number; old saves without the new fields load; missing float targets leave `air`, `smoke` and `carCube` off.
- [x] Implement with empty passes that copy nothing and cost nothing. Settings show four tiers and the blur switch; keyboard and gamepad reach both.
- [x] `npm test`; frame time of Low, Medium and High equals the baseline within 0.1 ms.

### Task 4: Asphalt

**Files:** `js/world/road.js`, `js/world/photos.js`, `js/world/textures.js`, `dev/textures.js`, `textures/*`. Tests `tests/photos.test.mjs`, `tests/ground.test.mjs`.

- [x] Coordinator, before wave 2: register the new photo keys with stand-ins in `photos.js`, so Task 10 can use them at once.
- [x] Download the approved files into a new empty directory outside the project, check them, shrink with `dev/textures.html` (colour 1024, normal 512, roughness into the alpha of the normal map), credit them.
- [x] Failing tests: new keys `asphalt`, `asphaltOld`, `concrete`, `plaster`, `shutter` exist, are credited and have stand-ins; all textures at most 5 MB.
- [x] Two scales mixed against visible repeats; cracked asphalt only where the shader has old stretches today; lines, patches, rubber, finish line, wetness and puddles stay in place.
- [x] Tire marks (user, 2026-12-23): a drift leaves light, visible marks on the asphalt, stronger with more slip and load, softly broken up by the grain of the road, thinner at start and end, readable at noon and in the headlights, gone after about a minute. Marks of a quick correction stay faint. Files `js/fx/skidmarks.js` and the ink lines in `js/fx/fx.js`.
- [x] Pictures dry, damp, wet, at dusk against the sun and under headlights. The road is lighter than the car's shadow at noon and the lines read at 60 m.

### Task 5: Sun shadow of the whole pass, headlights

**Files:** Create `js/world/sunShadow.js`. Modify `js/world/sky.js`, `js/car/carView.js` (beam only). Test `tests/sun-shadow.test.mjs`.

**Interfaces - produces:**
- `sunBox(bounds, sunDir) -> { matrix, near, far, texel }` pure: an orthographic frame around the pass seen from the sun
- `bakeSunShadow(renderer, scene, { bounds, sunDir, size }) -> { texture, matrix, dispose() }`, called once behind the loading screen with the far tree shapes
- `sunShadowUniforms` read by every lit material through the shared shader chunk (same way as `js/world/haze.js`), and by Task 6
- `beamTexture()` for the spot lights: bright centre, cut-off, softer foreground

- [x] Failing tests: every point of the track bounds lies inside the frame for all five sun directions; the frame has no NaN for the lowest sun; without a baked map the uniform is neutral (fully lit).
- [x] Implement: inside the near map only the near map counts, over its last 6 m it blends into the baked one. Low sun: bias along the normal, softer edge.
- [x] Beam colour per car: `lampColor(carId)` in `js/car/carView.js`, Kaido 86 3000 K, Brawler V8 4000 K, Raijin GT 5500 K; other players' cars and ghosts use the same table.
- [x] Headlight shadows on High and Ultra: one shadow map for both lamps together, 1024 px, 55 m, the own car left out, only drawn while the lamps are on. Whether it exists is decided when a run is loaded, never during one. Expected: at most 1.2 ms at night.
- [x] Headlights with the beam texture; intensity limited close to the lamp, so a wall 0.5 m away stays below the bloom limit. Fix the glare found in Task 1 at its cause, with a test if it is in code that Node can run.
- [x] Measure the bake (at most 250 ms) and memory (at most 70 MB on High). If it is over, halve the map.

### Task 6: Light in the air

**Files:** Create `js/fx/airLight.js`. Test `tests/air-light.test.mjs`. **Consumes:** `sunShadowUniforms`, haze values, headlight poses.

**Interfaces - produces:** `class AirLightPass(source, { scale, steps })` with `setSun(mood)`, `setBeams([{ pos, dir, power }])`; pure `airAmount(mood)` 0..1.

- [x] Failing tests: `airAmount` is 0 at noon clear, highest in morning mist and dusk, and above 0 at night only for beams; the pass adds nothing when the amount is 0.
- [x] Implement: march from the camera to the depth at reduced size, jittered per pixel, blurred and scaled up along depth edges so no light bleeds over the car's outline.
- [x] Pictures: morning cedar forest, dusk cherry tunnel, night rain, driving into the sun. The next corner stays visible in all of them.

### Task 7: Surroundings in the paint

**Files:** Create `js/car/carCube.js`. Modify `js/car/carPaint.js`, material setup in `js/car/model.js` and `js/car/wheels.js` (reflection hook only, no shapes). Test `tests/car-cube.test.mjs`. Load the project skill `car-model` first.

**Interfaces - produces:** `createCarCube(renderer, { size, faces, every }) -> { update(scene, pos, dt), texture, dispose() }`; `mirrorSurroundings(material)`; pure `nextFaces(frame, { faces, every }) -> number[]`.

- [x] Failing tests: `nextFaces` visits all six faces equally and never more than allowed per frame; a material without a cube compiles to today's look; the hook is on the player's car only.
- [x] First a measured trial: one face of 128 px with sky, ground, road, walls, places and trees at their far detail, no car, no particles, no shadow drawing. Expected: at most 0.6 ms per face. If it costs more, trees far from the road are left out, then Medium loses the effect.
- [x] Implement: roughness picks the mip level; new faces blend in so nothing pops; lamps keep their glow; the cube follows the car and is filled completely before the first race frame.
- [x] Pictures of every car in the cherry tunnel, under street lamps and at noon, from chase, bonnet and side.

### Task 8: Motion blur and lens

**Files:** Create `js/fx/motionBlur.js`, `js/fx/lens.js`. Test `tests/motion-blur.test.mjs`.

**Interfaces - produces:** `class MotionBlurPass(source, { taps })` with `frame({ camera, movers: [{ matrix, half }], dt, cut })`; pure `blurScale(dt)`, `isCut(prev, next)`; `class LensPass(source)` with `setSun(dir, color)`.

- [x] Failing tests: a standing camera gives zero motion; a point inside the car's box that moves with the car gives zero motion; `isCut` is true for a jump over 5 m or a turn over 25 degrees in one frame, and then the blur is zero; `blurScale` gives the same streak length at 60 and 165 frames per second; `dt = 0` gives zero.
- [x] Implement: motion from depth and the last camera matrix, car boxes move with their cars, the length is limited to 2.5 % of the screen width, nitro distortion stays in the same pass.
- [x] Lens: glare and ghosts only where the sun's disc is really visible in the depth picture, fading over 0.15 s when a tree passes.
- [x] Pictures while drifting at 60, 100 and 160 km/h, chase and cockpit.

### Task 9: Smoke

**Files:** `js/fx/smoke.js`, create `js/fx/smokePass.js`, modify `js/fx/fx.js` only for amounts. Test `tests/smoke.test.mjs`.

**Interfaces - produces:** `class SmokePass(source, smoke, { scale })`; `smoke.setLamps([{ pos, color, range, dir? }])` with at most 6 lamps.

- [x] Failing tests: the number of particles never exceeds `MAX_PARTICLES`; the car keeps at least today's visibility (the `COVER` shares); lamps out of range add nothing; on Low the smoke stays in the scene draw.
- [x] Look: dense and white, clouds up to 6 m that hang 4 to 7 s, thinner toward the edges; from the chase camera the own car and 40 m of road ahead stay visible in a long drift.
- [x] Implement: drawn at reduced size after the scene, softened where it touches surfaces by the depth picture, scaled up along depth edges, lit by lamps per puff; larger soft puffs that thin out slowly.
- [x] Frame time in the worst case, a long drift with full smoke at night. Expected: not slower than the baseline on Medium.

### Task 10: Garage hall

**Files:** Create `js/menu/hall.js`. Modify `js/menu/showroom.js`. Test `tests/hall.test.mjs`.

**Interfaces - produces:** `createHall(renderer) -> { group, environment, lamps, dispose() }`; pure `hallPlan() -> { size: [w, h, d], items: [{ kind, x, z, w, d, h }] }`.

- [x] Failing tests: the camera of the overview and of every `FOCUS_PARTS` view, at 16:9, 21:9 and 4:3 and for all cars, stays inside the hall and at least 0.3 m away from every item; the turntable and a car sliding in 9 m from either side hit no item; items do not overlap.
- [x] Implement: floor with the mirrored car under it as today, walls, beams, roller door, light tubes, lift, cabinets, tyre rack, workbench, invented posters; a tuner workshop at night with one cool and one magenta accent light, white light on the car. The environment map is taken from the hall itself. Built when the garage first opens.
- [x] Pictures of the overview and all part views with white, black and blue paint; the menu text stays readable.
- [x] Opening the garage the first time takes at most 0.5 s longer than today; frame time at most 7 ms on Medium.

### Task 11: Colours, budget, review

- [x] Compare the tone curves in r170 (ACES as today, AgX, Neutral) on the 25 pictures of Task 1; pick one; retune `grade` per mood in `js/world/moods.js` and the hall's grade. Night: hemisphere and ambient light go down until the forest is dark, lamps and beams carry the picture. Most time goes into the four showpieces (dusk clear, morning with mist, night rain, noon clear). The sky keeps its colours, shadows keep detail, the road stays readable.
- [x] Ultra scenery numbers: denser and farther trees, more leaves, finer contact shadow and wet mirror.
- [x] All tests. Frame time of all four tiers as in Task 1. Memory over 24 changes of time, weather and tier. First start with an empty cache, start of a race, open the garage. Two players in one room. Console without errors.
- [x] Fresh review agent over the whole change; fix what matters, each fix with a test where Node can run it.
- [x] `README.md`, `CONTRACT.md`, `CLAUDE.md` (Ultra budget, archived tracks), `TODO.md`. Before and after sheet to the user, then ask about commit and push.
