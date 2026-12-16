# Kurogane Pass Density + Post Effects Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild Kurogane Pass as a narrow, dense, about 5 km touge, and add three.js post effects (bloom, GTAO, colour grade, speed blur) with a Low/Medium/High graphics setting for every track.

**Architecture:** Two independent streams that meet in `createWorld(..., { quality })` and `moods.js`. Stream A (pass helper, Tasks 1–2) owns the track definition and everything under `js/world/` except `moods.js`; roadside placement is a pure, Node-tested planner plus a thin three.js renderer. Stream B (effects helper, Tasks 3–4) owns the vendored addons, a new `js/fx/post.js` render pipeline, the setting (save + menu) and `main.js`/showroom integration. The coordinator (Task 5) integrates, measures, picks the default tier and reviews.

**Tech Stack:** Plain ES modules, three.js r170 vendored through the import map (`index.html`), Node 24 `node --test`, static server `npm start` (port 5174).

**Spec:** `docs/superpowers/specs/2026-12-16-pass-density-graphics-design.md` (German, approved). Read it first.

## Global Constraints

- `js/physics/*` must not change. If drift does not beat grip on the pass: change widths/corners first; boost values only by the coordinator.
- Pass road width about 8 m, at most 9 m outside hairpins; hairpins about 11–12.5 m; runoff 0.5–1 m.
- Pass length about 5 km (test range 4800–5300 m), 7–8 hairpins, id stays `kurogane-pass`, mood stays `dusk`.
- No real brands, logos, car model names or place names; signs use invented text or pure symbols.
- three.js stays r170; addons come from `three@0.170.0` `examples/jsm/`, MIT header kept; no build step; no other new asset files.
- Frame budget: median and p95 ≤ 7 ms at 1920×1080, pixel ratio 1, RTX 4060, GPU-synced timing (render + 1-pixel `readPixels`), chase and cockpit camera while driving, on all three tracks, for the default tier.
- Redline Circuit and Proving Ground keep today's scenery and shadow values (`'medium'`) on every tier; only effects change there.
- No leaks: 10 track switches leave geometry, texture and program counts unchanged.
- `npm test` green at the end of every task; no test may be disabled, only adapted to the new values.
- Helpers do not commit or push; the coordinator asks the user.
- Skills to open (in `.claude/skills/`): Stream A `level-design`, `game-visuals`, `performance-optimization`; Stream B `threejs-materials-lighting`, `game-visuals`, `performance-optimization`. Their examples use three r187 and CDNs: keep r170 and the vendored files.

## Review Focus

1. Window resize and the automatic resolution scaler while post is on → image stays sharp and correctly sized, GTAO/bloom targets follow (Task 3, browser check step).
2. Repeated track switches and showroom ↔ race with post on → no growth in `renderer.info.memory`, GTAO renders the new scene, not the old one (Task 3 leak step; Task 5).
3. Changing the graphics tier while paused mid-race → effects switch at once, no shader-compile hitch longer than one frame after the first switch, no world rebuild until the next start (Task 4 test + browser step).
4. Old save with a pass best time from the old layout → it is no longer shown or compared; other tracks' records survive (Task 4 test).
5. Spawning and the title-screen autopilot on the new narrow pass → the car spawns on the road at `startDist`, the attract autopilot finishes a full run without getting stuck on a wall (Task 1 test).

---

### Task 1: New pass layout (Stream A)

**Files:**
- Modify: `js/track/trackDefs.js` (only `KUROGANE`)
- Modify: `tests/track.test.mjs`, `tests/helpers/styles.mjs`, `tests/game.test.mjs` (pass expectations only), `dev/balance.mjs` (lateral grid for the pass if needed)

**Interfaces:**
- Consumes: `buildTrack(def)` as today; contract `TrackDef` (CONTRACT.md "Phase 3").
- Produces: `KUROGANE` with the new `corners`, `start`, `finish`, `runout`, `checkpoints`, `width`, `runoff`. Shape of `TrackDef` unchanged.

- [ ] **Step 1: Update the spec row and pass tests in `tests/track.test.mjs`**

```js
'kurogane-pass': { name: 'Kurogane Pass', kind: 'pass', laps: 1, mood: 'dusk', length: [4800, 5300], width: [8, 9], widthAll: [8, 12.5] },
// in 'kurogane-pass: open, downhill, not too steep':
assert.ok(drop >= 280 && drop <= 450, `drop ${drop}`);
assert.ok(hairpins.length >= 7 && hairpins.length <= 8, `hairpins ${hairpins.length}`);
```
Keep grade ≤ 0.12, the end-wall, clamp, valley-rail and 12 m edge-gap tests unchanged.

- [ ] **Step 2: Add test `kurogane-pass: the autopilot finishes the run`** (in `tests/game.test.mjs`): build the pass, spawn at `track.startDist`, drive with `createAutopilot(track)` in Arcade with kaido86 for at most 300 s of sim time; assert `race.finished === true` and total wall-contact time < 3 s.

- [ ] **Step 3: Run and see them fail**: `npm test` → FAIL on length/width/hairpin assertions.

- [ ] **Step 4: Lay out the new `KUROGANE`** in `js/track/trackDefs.js`: start higher on the mountain, 7–8 hairpins on terraces, fast bends between, valley/village/rice fields at the bottom, `width: 8`, fast-corner `w` ≈ 8–9, hairpin `w` 11–12.5, `runoff` 0.5–1, `checkpoints` ≈ 20, `runout` after the finish, corner names invented in the existing style.

- [ ] **Step 5: Adapt `tests/helpers/styles.mjs`** pass lateral offsets to the narrow road so `bestLap` still finds clean runs.

- [ ] **Step 6: Run** `npm test` → PASS. Run `node dev/balance.mjs kurogane-pass` → for kaido86 and brawlerV8: drift time < grip time and drift+boost < drift. If not, widen outside hairpins up to 9 m, then rework single corners; record the final numbers in the report.

### Task 2: Roadside dressing and pass visuals (Stream A)

**Files:**
- Create: `js/world/roadsidePlan.js` (pure, no three.js), `js/world/roadside.js` (renderer), `js/world/quality.js`, `tests/roadside.test.mjs`
- Modify: `js/world/world.js`, `js/world/scenery.js` (pass tree placement closer to the edge), and as needed `js/world/road.js`, `terrain.js`, `walls.js`, `textures.js`, `sky.js` (valley mist, ridgelines, village lights)

**Interfaces:**
- Consumes: Track from Task 1 (`points`, `walls`, `wallsNear`, `pointAt`, `heightAt`, `corners`); `scatter`/`merge` from `instances.js`; `Mood` from `moods.js`.
- Produces:
  - `planRoadside(track, quality, heightAt) -> Array<{ kind: RoadsideKind, x, y, z, yaw, scale, variant }>`, `RoadsideKind` one of `'rock' | 'retaining' | 'gutter' | 'undergrowth' | 'delineator' | 'chevron' | 'warning' | 'kmpost' | 'pole' | 'treeNear'`.
  - `SOLID_KINDS` (exported Set): kinds that look like hard obstacles.
  - `sceneryQuality(kind: 'pass'|'circuit', tier: 'low'|'medium'|'high') -> 'low'|'medium'|'high'` (pass → tier, circuit → always `'medium'`).
  - `createWorld(scene, track, { quality })` keeps its signature; it maps `quality` through `sceneryQuality(track.def.kind, quality)` before using it, and builds `createRoadside(...)` for passes.

- [ ] **Step 1: Write `tests/roadside.test.mjs`**:
  - `planRoadside is deterministic`: two calls → `deepEqual`.
  - `nothing solid on the road`: for every item with `SOLID_KINDS.has(kind)`, the nearest centreline point has `|lateral| >= width/2 + runoff` and the item lies on the far side of the nearest wall (reuse the `outside` idea from `scenery.js`).
  - `delineators every 10–15 m on the valley side`: sorted along-track gaps between valley-side `delineator` items: median in [10, 15], no gap > 30 except at hairpins and the start/finish gantries.
  - `chevrons at every hairpin`: each corner with radius ≤ 25 has ≥ 3 `chevron` items within its arc.
  - `low is lighter`: `planRoadside(track,'low').length < planRoadside(track,'medium').length <= planRoadside(track,'high').length`.
  - `sceneryQuality`: `('circuit','high') === 'medium'`, `('circuit','low') === 'medium'`, `('pass','low') === 'low'`.

- [ ] **Step 2: Run** `node --test tests/roadside.test.mjs` → FAIL (module missing).

- [ ] **Step 3: Implement** `roadsidePlan.js` and `quality.js`: walk the centreline per metre, side from terrain (uphill = mountain, downhill = valley) and wall kind (`rail` vs rock), seeded jitter so spacing is irregular, several `variant`s per kind.

- [ ] **Step 4: Run** the test → PASS.

- [ ] **Step 5: Implement `roadside.js`** (instanced meshes with near/far LOD via `scatter`, dispose everything) and the visual work from spec goal 2: rock cut faces with relief on the mountain side, retaining walls/shotcrete, concrete gutter, undergrowth, near tree row 1.5–3 m behind the edge, delineators with reflectors, chevrons, warning signs, km posts, power poles with sagging wires, overhanging branches, patched/cracked asphalt and worn centre line, valley ridgelines, valley mist, village lights at dusk. Wire into `world.js`.

- [ ] **Step 6: Browser check** in tab `seed` (`DRIFTLINE.start({trackId:'kurogane-pass', carId:'kaido86'})`, `hold()`, `await autopilot()`, `sim`, `camera('chase'|'cockpit', 90)`): screenshots at summit, a hairpin, mid-forest, village; nothing solid on the road; GPU-synced scene cost without post ≤ 5 ms median in chase and cockpit on `'high'`; track load time reported; 10 switches pass ↔ redline leak check.

- [ ] **Step 7: Run** `npm test` → PASS.

### Task 3: Post-processing pipeline (Stream B)

**Files:**
- Create: `vendor/addons/**` (r170 files: `postprocessing/EffectComposer.js`, `RenderPass.js`, `ShaderPass.js`, `MaskPass.js`, `Pass.js`, `UnrealBloomPass.js`, `GTAOPass.js`, `OutputPass.js`; `shaders/CopyShader.js`, `LuminosityHighPassShader.js`, `GTAOShader.js`, `PoissonDenoiseShader.js`, `OutputShader.js`; `math/SimplexNoise.js`, plus anything these import), `js/fx/post.js`, `tests/post.test.mjs`
- Modify: `index.html` (import map), `js/world/moods.js` (add `grade` only), `js/main.js`, `js/menu/showroom.js`

**Interfaces:**
- Consumes: `Mood` from `moods.js`; `world.mood` (name).
- Produces:
  - `GRAPHICS = ['low','medium','high']`
  - `passesFor(tier) -> string[]`: low `['render','grade','output']`, medium `['render','bloom','grade','blur','output']`, high `['render','gtao','bloom','grade','blur','output']`.
  - `speedBlurAmount(speed01: number, boost: number, cockpit: boolean) -> number` in [0, 1]: 0 below speed01 0.55, grows to the max at 1, boost adds up to +0.35, cockpit scales by 0.25, clamped.
  - `createPost(renderer, { tier = 'high' }) -> { tier, setTier(t), setGrade(grade), setSize(w, h, pixelRatio), render(scene, camera, { speed01 = 0, boost = 0, cockpit = false } = {}), dispose() }`. `render` follows a changed `scene`/`camera` every call (RenderPass and GTAO).
  - `Mood.grade = { exposure, contrast, saturation, lift: [r,g,b], gain: [r,g,b], vignette, bloom: { strength, radius, threshold } }` for `day`, `afternoon`, `dusk`.

- [ ] **Step 1: Write `tests/post.test.mjs`** (pure exports only; import `post.js` must not touch WebGL at module load):
  - `passesFor` returns the three lists above exactly.
  - `speedBlurAmount(0.4, 0, false) === 0`; `speedBlurAmount(1, 0, false) > speedBlurAmount(0.8, 0, false)`; `speedBlurAmount(1, 1, true) <= 0.25 * speedBlurAmount(1, 1, false) + 1e-9`; every result in [0, 1].
  - Every mood in `MOODS` has a `grade` with finite numbers and `bloom.threshold` in (0, 2].

- [ ] **Step 2: Run** `node --test tests/post.test.mjs` → FAIL.

- [ ] **Step 3: Vendor the addons** from `three@0.170.0` (npm tarball or jsdelivr), keep paths relative (`../../three.module.js` imports become `'three'` via the import map as in the originals), add `"three/addons/": "./vendor/addons/"` to `index.html`.

- [ ] **Step 4: Implement `post.js`**: `EffectComposer` with a `HalfFloat` MSAA target (`samples: 4`), passes per `passesFor`, grade + vignette `ShaderPass`, radial speed-blur `ShaderPass`, `OutputPass` doing ACES tonemapping (remove double tonemapping: renderer `toneMapping` stays set, `OutputPass` reads it, RenderPass target is linear). Tier switch toggles `pass.enabled`; all passes are created once so a switch never recompiles mid-race after the first use. Add the `grade` values to `moods.js`.

- [ ] **Step 5: Run** the test → PASS.

- [ ] **Step 6: Integrate**: `main.js` renders race/attract through `post.render(scene, camera, { speed01, boost, cockpit })` (speed01 = km/h ÷ the car's top speed), calls `post.setGrade(moodOf(world.mood).grade)` after each `loadTrack`, and `post.setSize` wherever the renderer is resized or the resolution scaler changes pixel ratio. Showroom renders through the same `post` (its own scene/camera, `cockpit: false`, speed 0). Add `DRIFTLINE.info().graphics` and `DRIFTLINE.graphics(tier)`.

- [ ] **Step 7: Browser check** in a NEW browser tab (not `seed`): screenshots of Redline, Proving Ground and the showroom per tier; resize the window; 10 track switches with post on → `renderer.info.memory` and program count stable; GPU-synced cost of post alone (tier high vs low) on Redline at 1920×1080.

- [ ] **Step 8: Run** `npm test` → PASS.

### Task 4: Graphics setting, save and menu (Stream B)

**Files:**
- Modify: `js/save.js`, `tests/save.test.mjs`, `js/ui/menu.js`, `css/style.css`, `js/main.js`, `CONTRACT.md`

**Interfaces:**
- Consumes: `GRAPHICS`, `createPost` (Task 3); `createWorld(..., { quality })` (Task 2 maps it).
- Produces:
  - `save.get().graphics` ∈ `GRAPHICS`, default `DEFAULT_GRAPHICS` (exported from `save.js`, `'high'` for now; the coordinator may change it in Task 5).
  - `TRACK_LAYOUTS = { 'kurogane-pass': 2 }` in `save.js`; best times are stored with their layout and ignored when it differs.
  - Menu `view` options gain `graphics(): tier` and `onGraphics(tier)`; the settings screen gets a row "Graphics" with Low / Medium / High.

- [ ] **Step 1: Write tests in `tests/save.test.mjs`**:
  - `graphics defaults to DEFAULT_GRAPHICS and only accepts low/medium/high` (set `'ultra'` → unchanged).
  - `a pass best time from the old layout is dropped`: storage holds `{ best: { 'kurogane-pass|arcade': { time: 100, carId: 'kaido86' }, 'redline-circuit|arcade': { time: 80, carId: 'kaido86' } } }` → `best('kurogane-pass','arcade') === null`, `best('redline-circuit','arcade')` deep-equals `{ time: 80, carId: 'kaido86' }`.
  - `a new pass record survives a reload` (record, recreate from the same storage, read back).
  - Existing pass record tests keep working unchanged.

- [ ] **Step 2: Run** `node --test tests/save.test.mjs` → FAIL.

- [ ] **Step 3: Implement** in `save.js` (store layout with each record, e.g. `{ time, carId, layout }`; `cleanBest` drops mismatches).

- [ ] **Step 4: Run** → PASS.

- [ ] **Step 5: Menu and wiring**: settings row with a three-way toggle (keyboard/gamepad left/right like the FOV row), replace "Graphics and sound settings come later." with "Sound settings come later."; `onGraphics` saves, calls `post.setTier` at once and stores the tier for the next `createWorld`. `main.js` passes `{ quality: save.get().graphics }` to `createWorld`. Update `CONTRACT.md` (post API, `Mood.grade`, save fields, menu view options, `sceneryQuality` from Task 2 as reported by the coordinator).

- [ ] **Step 6: Browser check** (own tab): change tier in Settings from the pause menu mid-race → effects change at once; next start uses the new density; reload keeps the tier.

- [ ] **Step 7: Run** `npm test` → PASS.

### Task 5: Integrate, measure, review (Coordinator)

- [ ] **Step 1:** `npm test` → all pass.
- [ ] **Step 2:** Measure GPU-synced median/p95 at 1920×1080 on all three tracks, chase and cockpit, per tier, while the autopilot drives. If High ≤ 7 ms everywhere → `DEFAULT_GRAPHICS = 'high'`, else `'medium'` (Medium must then be ≤ 7 ms; if not, trim density or bloom before anything else).
- [ ] **Step 3:** Leak check: 10 switches across all tracks + showroom.
- [ ] **Step 4:** `node dev/balance.mjs kurogane-pass` re-run; README track table (pass length, time), CONTRACT.md `sceneryQuality`/roadside notes.
- [ ] **Step 5:** Independent review subagent on the whole change; fix findings.
- [ ] **Step 6:** Report to the user in caveman German with screenshots; ask before committing and pushing.
