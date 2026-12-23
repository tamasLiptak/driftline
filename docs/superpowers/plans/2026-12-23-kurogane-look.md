# Kurogane Pass Look Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task (the user wants inline work). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Kurogane Pass gets five different sections, realistic trees, rock and ground, falling and whirling leaves, named places and life in the valley, at the same frame budget.

**Architecture:** One pure module (`js/world/passSections.js`) says which section a road distance is in; the roadside planner, the forest, the ground and the leaves all ask it. A photo texture store hands out textures at once (drawn stand-in) and swaps in the picture when it arrives. Trees come from one generator per species, places and life are separate small modules owned by the world.

**Tech Stack:** Plain ES modules, three.js r170 (vendored), Node 24 `node --test`, headless Chrome scripts for photos and frame time.

**Spec:** `docs/superpowers/specs/2026-12-23-kurogane-look-design.md`

## Global Constraints

- `js/physics/*`, `js/track/*` and `track.heightAt` unchanged; road, walls, puddles, records, ghosts and zones stay valid.
- Solid things stand behind the wall line; anything over the road hangs at least 4.5 m above it.
- Low and Medium: median and p95 at most 7 ms per frame at 1920x1080 on the RTX 4060 (storm at night, chase and cockpit). High: median at most 9 ms.
- Shipped textures at most 6 MB, CC0 only, listed in `textures/CREDITS.md`, each with a drawn stand-in.
- No new real lights. No brands, real place names or ready-made models. No build step, no npm dependencies.
- Circuits (Redline Circuit, Proving Ground) look the same as before.
- Commit only when the user asks; `npm test` green after every task; `CONTRACT.md` updated in the task that changes an interface.

## Review Focus

1. A photo fails to load or arrives after the race started: the track shows the drawn texture, no error, and swaps later. Test in Task 1.
2. Switching track, time or graphics tier many times: every texture, geometry and material of the old world is disposed, shared photos stay usable. Test in Task 1, checked in Task 8.
3. A leaning tree, lantern or branch reaches into the road or in front of a wall. Test in Tasks 2 and 5.
4. Respawn, ghost view or a camera cut: leaves do not explode or streak across the screen. Test in Task 6.
5. Paused game or `dt = 0`: wind, water, leaves and birds stand still. Test in Tasks 3, 5, 6 and 7.

---

### Task 1: Photo textures

**Files:** Create `textures/*.webp`, `textures/CREDITS.md`, `js/world/photos.js`. Modify `js/main.js` (start loading, wait on the pass loading screen), `CLAUDE.md` (rule), `README.md`. Test `tests/photos.test.mjs`.

**Interfaces - produces:**
- `PHOTOS: { [key]: { url, normal?: url, size: metres per repeat } }` with keys `cedarBark`, `bark`, `mossRock`, `rock`, `stoneWall`, `litter`, `grass`, `roof`, `leaves`, `blades`
- `loadPhotos(load?) -> Promise<Set<key>>` once per page, never rejects
- `photo(key, { normal = false, standIn }) -> THREE.Texture` usable at once; the picture is put in when it arrives
- `photosReady(maxMs) -> Promise<void>` resolves when all are there or after `maxMs`

- [ ] Shrink the originals (colour 1024 or 512, normal 512, WebP) with a headless Chrome script; combine leaf colour and opacity into one picture with alpha. Expected: 6 MB or less together.
- [ ] Failing tests: every `PHOTOS` file exists and is listed in the credits; total size at most 6 MB; `photo()` returns the stand-in before loading and the picture after; a failing loader leaves the stand-in and `loadPhotos()` resolves; `photosReady(50)` resolves although the loader hangs.
- [ ] Run `node --test tests/photos.test.mjs`. Expected: FAIL, module not found.
- [ ] Implement. The loading screen of a pass waits at most 6 s; the boot screen does not wait.
- [ ] `CLAUDE.md`: "Shapes are generated in code; surfaces may use CC0 photo textures listed in `textures/CREDITS.md`. No ready-made models."
- [ ] Run the test, then `npm test`. Expected: PASS.

### Task 2: Sections and planting plan

**Files:** Create `js/world/passSections.js`. Modify `js/world/roadsidePlan.js`. Test `tests/pass-sections.test.mjs`, `tests/roadside.test.mjs`.

**Interfaces - produces:**
- `SECTIONS: { id: 'cedar'|'blossom'|'bamboo'|'cherry'|'village', from, to }[]` with the spec's distances
- `sectionMix(dist) -> { cedar, blossom, bamboo, cherry, village }` weights with sum 1, blended over 80 m
- `VIEWS: { dist, side, length }[]` for Hairpins 5 and 6
- `planRoadside` items of kind `treeNear` get `species: 'cedar'|'broadleaf'|'maple'|'cherry'|'bamboo'` and `overhang: boolean`

- [ ] Failing tests: weights sum to 1 along the whole road and change by at most 0.02 per metre; each section's main tree is over half of its near trees (blossom section: at least three species, cherries 10 to 35 %); no `treeNear` inside a view; all solid kinds still behind the walls; the plan is the same on every run.
- [ ] Run both test files. Expected: FAIL.
- [ ] Implement, run both, then `npm test`. Expected: PASS.

### Task 3: Trees and wind

**Files:** Create `js/world/trees.js`, `js/world/foliage.js`. Modify `js/world/scenery.js`, `js/world/roadside.js`, `js/world/world.js`. Test `tests/trees.test.mjs`.

**Interfaces - produces:**
- `growTree(species, seed, detail: 'near'|'mid'|'far') -> { wood: BufferGeometry, leaves: BufferGeometry, height, crownFrom }` with an `aSway` attribute (0 at the root, 1 at the tips)
- `foliageMaterial(map, { through: 0..1 })` leaf light from behind; `barkMaterial(key)`
- `wind = { time, strength }` shared uniforms, `setWind(strength)`, `stepWind(dt)`

Approach: a trunk with two branch levels by recursion, leaf cards only at branch ends, crown normals pointing outward; three seeds per species. Far detail merges crowns into few large cards.

- [ ] Failing tests: every leaf card lies within 0.6 m of a branch point (nothing floats); `aSway` is 0 at the foot; triangle limits near 2600, mid 900, far 160; same seed gives the same tree; overhanging cherries keep `crownFrom` at 4.5 m or more on the road side; `stepWind(0)` changes nothing.
- [ ] Run. Expected: FAIL. Implement, run, then `npm test`. Expected: PASS.
- [ ] Replace the trees of the pass (near row and forest) and the undergrowth by section; circuits keep their trees. Photos at noon and dusk at six distances, compared with `kp_noon.jpg` and `kp_dusk.jpg` (taken 2026-12-23).
- [ ] Measure frame time (Medium, storm at night, chase and cockpit). Expected: p95 at most 7 ms, else fewer mid trees first.

### Task 4: Ground, rock and walls

**Files:** Modify `js/world/terrain.js`, `js/world/roadside.js`, `js/world/walls.js` (looks only). Test `tests/roadside.test.mjs`.

**Interfaces - consumes:** `photo`, `sectionMix`. **Produces:** ground attribute `aCover` (litter, petals) filled only on a pass.

- [ ] Failing test: `coverAt(x, z)` gives petals above 0.5 beside the cherry tunnel, below 0.05 in the cedar section, and 0 on circuits.
- [ ] Implement: litter, grass, moss rock and rock photos in the ground shader at two scales; rock outcrops with smoother, denser shapes and moss on top faces; masonry panels with the stone photo; petals along the road's edge.
- [ ] `npm test`, photos, frame time as in Task 3. Expected: PASS and inside the budget.
- [ ] Send the user a before and after sheet of the state so far and keep working.

### Task 5: Places

**Files:** Create `js/world/places.js` (layout, pure), `js/world/placeModels.js`, `js/world/water.js`. Modify `js/world/vista.js`, `js/world/world.js`. Test `tests/places.test.mjs`.

**Interfaces - produces:**
- `planPlaces(track, heightAt) -> { kind, x, y, z, yaw, scale, r /* footprint */ }[]` with kinds `lantern`, `gate`, `steps`, `shrine`, `bellTower`, `waterfall`, `creek`, `ropeBridge`, `teaHouse`, `paperLantern`, `house`, `terrace`
- `createPlaces(scene, track, terrain, quality, mood) -> { update(dt, focus), dispose() }`

- [ ] Failing tests: every kind is there and within 60 m of its corner's distance; every footprint lies behind the walls and off every road part; places and trees do not overlap; the run-out after the finish stays clear.
- [ ] Run. Expected: FAIL. Implement layout, run. Expected: PASS.
- [ ] Models: red gates with steps, shrine hall, stone lanterns, bell tower; waterfall sheet over the rock face with moving streaks and spray, creek down the slope; rope bridge beside the road; tea house and new houses with roof photo and lit windows; rice terraces with sky-coloured water; paper lantern strings. Glow and painted light pools only at dusk, night and in storms.
- [ ] Close photo of every place at noon and at night, then frame time beside waterfall and village.

### Task 6: Falling and whirling leaves

**Files:** Create `js/fx/leaves.js`. Modify `js/main.js`. Test `tests/leaves.test.mjs`.

**Interfaces - produces:**
- `LEAF_COUNTS = { low: 400, medium: 1150, high: 1900 }`
- `createLeaves(scene, { tier, track, groundAt }) -> { update(dt, camera, cars, { wind, rain }), reset(), dispose() }`, one draw call; `cars: { pos, vel, slip }[]` holds the player and the other players, not the ghost

- [ ] Failing tests: petals dominate in the cherry section, green leaves in the cedar section, bamboo leaves in the bamboo section; nothing falls through the ground; a car at 80 km/h lifts nearby leaves, one at 20 km/h does not; in heavy rain nothing whirls; `dt = 0` changes nothing; after `reset()` or a jump of 100 m no leaf moves faster than 15 m/s; no allocation per frame in the update loop.
- [ ] Run. Expected: FAIL. Implement, run, `npm test`. Expected: PASS.
- [ ] Photos while driving through the tunnel, chase and cockpit. Expected: road and next corner clearly visible. Leaves never cover the windscreen in the cockpit.

### Task 7: Valley, birds and fireflies

**Files:** Create `js/world/life.js`. Modify `js/world/vista.js`, `js/world/world.js`. Test `tests/life.test.mjs`.

**Interfaces - produces:** `lifeFor({ time, weather }) -> { birds: number, fireflies: number }`, `createLife(scene, track, quality, conditions) -> { update(dt, focus), dispose() }`

- [ ] Failing tests: birds from morning to dusk, none at night or in rain and storm; fireflies only on dry nights; both stand still at `dt = 0`; birds stay at least 12 m above the road.
- [ ] Implement; mist sea and softer ridges in `vista.js`; both views checked by photo in the morning, at dusk and at night.
- [ ] `npm test`. Expected: PASS.

### Task 8: Final checks and docs

- [ ] Photos on Low, Medium and High, all five times in clear and all five weathers at dusk; circuits compared with before.
- [ ] Frame time over the whole pass with the autopilot (Low, Medium, High; storm at night and dusk clear), one spot per section. Expected: the budget above.
- [ ] Load track, change time and tier ten times: `renderer.info.memory` does not grow.
- [ ] First load time of the pass before and after, measured with cache off.
- [ ] `CONTRACT.md`, `README.md`, `TODO.md` (waterfall and bird sounds as an idea), spec status.
- [ ] Full `npm test`, review of the whole diff, picture sheets for the user, then ask about commit and push.
