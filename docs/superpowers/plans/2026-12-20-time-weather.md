# Time of Day and Weather Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The player picks time of day and weather per track; rain lowers grip and heavy rain adds fixed puddles; the look scales from a cheap wet trick (Low, Medium) to screen-space reflections (High).

**Architecture:** One pure module (`js/world/conditions.js`) owns the lists, defaults, cleaning and the road state of a weather. The track gets a road state at run time (`track.setRoad`) and answers `surfaceAt` with `damp`, `wet` or `puddle`; the physics step is untouched and only `SURFACES` gains two rows. The world is built once per (track, time, weather) from a mood table plus a weather layer; rain, lightning, puddles and light streaks are separate small modules the world owns.

**Tech Stack:** Plain ES modules, three.js r170 (vendored), Node 24 `node --test`, headless Chrome scripts for photos and frame time.

**Spec:** `docs/superpowers/specs/2026-12-20-time-weather-design.md`

## Global Constraints

- `js/physics/*` code unchanged; the only physics change is new `SURFACES` rows `damp` and `puddle` in `js/physics/specs.js` (approved by the user).
- Dry runs drive exactly as today: `surfaceAt` on a dry road returns what it returns today, on every track.
- Drift plus boost beats grip by more than 0.5 s per road state, arcade, every track (`node dev/balance.mjs`). If it fails, move or shrink puddles first, then tune the two new rows.
- Low and Medium: median and p95 at most 7 ms per frame at 1920x1080 on the RTX 4060, worst case storm at night on Kurogane Pass, chase and cockpit. High: median at most 9 ms in the same case.
- Everything visual generated in code; no brands or real names. Plain ES modules, no build step, three.js r170.
- Recordings CC0 or CC-BY only, listed in `audio/CREDITS.md`, each with a synthesized fallback; each download named to the user with source and size.
- Old saves, old ghosts and old clients keep working; `CONTRACT.md` and `README.md` updated in the task that changes the interface.
- Commit only when the user asks; tests stay green after every task (`npm test`).

## Review Focus

1. An old save (records, ghosts, zone grades without a road state) loads; every old record shows as the dry record. Test in Task 4.
2. A client from before this change creates or joins a room (no `time`/`weather` fields): the room runs as the track default, clear. Test in Task 9.
3. No puddle on the start grid, the finish, the Proving Ground pad, or inside 25 m of them. Test in Task 2.
4. The track cache is shared between runs: after a wet run, the title attract and the next dry run are dry again. Test in Task 2 (`setRoad` resets) and checked in Task 8.
5. A ghost recorded on a dry road is never offered on a wet run, and the other way round. Test in Task 4.

---

### Task 1: Conditions data

**Files:**
- Create: `js/world/conditions.js`
- Test: `tests/conditions.test.mjs`

**Interfaces:**
- Produces:
  - `TIMES = ['morning','noon','afternoon','dusk','night']`, `WEATHERS = ['clear','cloudy','drizzle','rain','storm']`, `ROADS = ['dry','damp','wet']`
  - `TIME_NAMES` {morning 'Morning', noon 'Noon', afternoon 'Afternoon', dusk 'Dusk', night 'Night'}, `WEATHER_NAMES` {clear 'Clear', cloudy 'Cloudy', drizzle 'Drizzle', rain 'Heavy rain', storm 'Storm'}
  - `roadOf(weather) -> 'dry'|'damp'|'wet'` (clear, cloudy → dry; drizzle → damp; rain, storm → wet; unknown → dry)
  - `hasPuddles(weather) -> boolean` (rain, storm)
  - `moodOfTime(time) -> string` mood key (`noon` → `'day'`, others same name)
  - `defaultConditions(trackDef) -> { time, weather }` (time from the track's mood: day → noon; weather clear)
  - `cleanConditions(raw, trackDef) -> { time, weather }` field by field, never throws

- [ ] **Step 1: Write the failing tests** `conditions: lists, defaults per track, road of each weather, cleaning`:
  - `defaultConditions({mood:'afternoon'})` → `{time:'afternoon', weather:'clear'}`; `{mood:'day'}` → noon; `{mood:'dusk'}` → dusk.
  - `roadOf` table exactly as above; `hasPuddles('drizzle') === false`, `hasPuddles('storm') === true`.
  - `cleanConditions({time:'midnight', weather:'storm'}, {mood:'dusk'})` → `{time:'dusk', weather:'storm'}`; `cleanConditions(null, def)` → defaults; `cleanConditions('x', def)` → defaults.
- [ ] **Step 2:** `node --test tests/conditions.test.mjs` → FAIL (module missing).
- [ ] **Step 3:** Implement `js/world/conditions.js`.
- [ ] **Step 4:** Same command → PASS.

### Task 2: Road state, puddles and the two surfaces

**Files:**
- Modify: `js/physics/specs.js` (`SURFACES` only), `js/track/buildTrack.js`
- Create: `js/track/puddles.js`
- Test: `tests/track-road.test.mjs`

**Interfaces:**
- Consumes: `roadOf`, `hasPuddles` (Task 1).
- Produces:
  - `SURFACES.damp = { arcade: 0.88, sim: 0.8, drag: 0.014, dragPerSpeed: 0.0007 }`, `SURFACES.puddle = { arcade: 0.6, sim: 0.5, drag: 0.03, dragPerSpeed: 0.002 }` (start values; Task 3 may tune).
  - `findPuddles(track) -> Array<{ x, z, r, dist }>` in `js/track/puddles.js`: deterministic, 4 to 8, radius 1.5 to 4 m, centred within the road width, at local height minima and flat stretches of the centreline, never within 25 m (along the line) of `startDist`, the finish, `def.pad`/`def.runout` areas, and never two within 40 m.
  - Track object: `track.puddles` (computed once in `buildTrack`), `track.road` (`'dry'` after build), `track.setRoad(road: 'dry'|'damp'|'wet', puddles: boolean)`.
  - `surfaceAt` on paved road: dry → as today; damp → `'damp'` (the wet bend stays `'wet'`); wet → `'wet'`, or `'puddle'` inside a puddle when puddles are on. Curbs return `'wet'` when the road is wet. Gravel and grass unchanged.

- [ ] **Step 1: Write the failing tests:**
  - `dry road answers exactly as before`: for each track, sample 2000 points across and along the road; with a fresh track and after `setRoad('wet', true)` then `setRoad('dry', false)`, every answer equals a fresh build's answer.
  - `damp and wet road`: a centreline point → `'damp'` / `'wet'`; Proving Ground wet bend centre → `'wet'` in all three states; a curb point → `'wet'` when wet.
  - `puddles are fixed and safe`: two builds give deep-equal `track.puddles`; count 4..8; each centre within half the road width of the centreline; none within 25 m of start, finish, pad; pairwise distance along the line ≥ 40 m; centre → `'puddle'` only with `setRoad('wet', true)`.
  - `everything that reads a surface name knows damp and puddle`: `isPaved('damp') && isPaved('puddle')`; a drifting wheel on `damp` or `puddle` counts for drift scoring like `wet` (`js/game/drift.js`); a network frame with a wheel on `damp`/`puddle` packs and unpacks to the same name.
- [ ] **Step 2:** `node --test tests/track-road.test.mjs` → FAIL.
- [ ] **Step 3:** Implement `findPuddles` and the road state; add the two `SURFACES` rows. Every place that branches on surface names learns the two new names, treated like `wet` (puddle: thicker spray, louder hiss): `js/world/road.js` `isPaved`, `js/game/drift.js`, `js/fx/fx.js` (spray), `js/audio/audio.js` `ROAD`, `js/audio/others.js`, `js/game/autopilot.js` (its wet factor follows `track.road`, not only the painted wet bend), and `js/physics/frame.js` `SURFACE_IDS` (append `'damp', 'puddle'` at the end, so old ids keep their meaning: a data change of the net frame, not of the driving code).
- [ ] **Step 4:** `npm test` → all pass (physics tests unchanged and green).

### Task 3: Balance per road state

**Files:**
- Modify: `dev/balance.mjs` (`--road=dry|damp|wet|all`, default dry; sets `track.setRoad(road, road === 'wet')`)
- Modify (only if needed): `SURFACES.damp`, `SURFACES.puddle`, `js/track/puddles.js` placement rules

- [ ] **Step 1:** Add the option; `node dev/balance.mjs --road=dry` prints the same numbers as before the change.
- [ ] **Step 2:** `node dev/balance.mjs --road=all --build=all` → every line "drift beats grip by > 0.5 s". If a line fails: move puddles away from that corner first, then lower puddle grip less / raise damp grip, re-run.
- [ ] **Step 3:** Record the final numbers and margins in the vehicle-physics skill's surface table (`.claude/skills/vehicle-physics/SKILL.md`).

### Task 4: Save, records and ghosts per road state

**Files:**
- Modify: `js/save.js`
- Test: `tests/save.test.mjs`

**Interfaces:**
- Consumes: `ROADS`, `cleanConditions` (Task 1).
- Produces:
  - `best(trackId, mode, cls = 'stock', road = 'dry')`, `record(trackId, mode, time, carId, cls = 'stock', road = 'dry')`, `zoneBest(trackId, mode, cls, road = 'dry')`, `setZoneBest(trackId, mode, cls, zoneId, grade, road = 'dry')`, `ghost(trackId, mode, cls, road = 'dry')`, `setGhost(trackId, mode, cls, text, road = 'dry')`.
  - Key: `${trackId}|${mode}|${cls}` for dry (today's key), `${trackId}|${mode}|${cls}|${road}` otherwise; same rule for the ghost key suffix.
  - `save.get().conditions`: `{ [trackId]: { time, weather } }`, repaired per track with `cleanConditions`; `save.conditions(trackId) -> {time, weather}`, `save.setConditions(trackId, c)`.

- [ ] **Step 1: Write the failing tests:**
  - `old records and ghosts count as dry`: a stored save from before (fixture with `best` key `redline-circuit|arcade|stock` and a ghost key) → `best(..., 'dry')` returns it, `best(..., 'wet')` is null, `ghost(..., 'wet')` is null.
  - `records split by road`: a wet record does not change the dry record and the other way round.
  - `conditions repaired`: `{conditions: {'kurogane-pass': {time:'x', weather:'rain'}, 'nope': {}}}` → kurogane `{time:'dusk', weather:'rain'}`, unknown track dropped.
- [ ] **Step 2:** `node --test tests/save.test.mjs` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm test` → PASS.

### Task 5: Moods for every time, weather layer, sky

**Files:**
- Modify: `js/world/moods.js`, `js/world/sky.js`, `js/world/world.js`, `js/world/scenery.js` (night lamps), `js/fx/post.js` (grade per conditions only)
- Test: `tests/moods.test.mjs`

**Interfaces:**
- Consumes: `moodOfTime`, `hasPuddles` (Task 1).
- Produces:
  - `MOODS.morning`, `MOODS.night` (same `Mood` shape; night: `headlights: true`, `lamps: 8`, stars on).
  - `conditionsMood(time, weather) -> Mood`: the time's mood with the weather layer applied (cloudy: cover up, sun down; drizzle/rain/storm: darker light and sky, fog nearer — rain far ≤ 450 m, storm ≤ 320 m —, saturation down, `wet` 0/0.6/1/1, `rain` 0/0.3/0.8/1 intensity, `wind` 0 except storm 1). Memoized, frozen.
  - `createWorld(scene, track, { quality, time, weather })`; the world exposes `mood` (the `Mood` object), `conditions {time, weather}`, `flash(amount)` for lightning (sky and hemisphere brighten, decays over 0.15 s).
  - `createSky(scene, quality, noise, mood)` takes the `Mood` object; adds stars and a moon when `mood.sky.stars`, storm cloud colour and the flash uniform.
  - Night on circuit and proving ground: lit edge markers (emissive only, no new lights) along both road edges every 25 m.

- [ ] **Step 1: Write the failing tests** `moods: every time x weather is complete and finite`: for all 25 pairs, every numeric field finite, `fog.near < fog.far`, `rain`/`wet` in 0..1, `headlights` true for dusk and night; `conditionsMood('afternoon','clear')` deep-equals today's `MOODS.afternoon` values (no visual change by default); storm fog far < clear fog far.
- [ ] **Step 2:** `node --test tests/moods.test.mjs` → FAIL.
- [ ] **Step 3:** Implement; keep `moodOf(name)` working for existing callers.
- [ ] **Step 4:** `npm test` → PASS; photo round of the three tracks at default conditions shows 0.00 % change against today (`node dev/photos.mjs` track views, or the world view bench in `dev/view.html`).

### Task 6: Rain, storm and windscreen drops

**Files:**
- Create: `js/fx/rain.js`, `js/world/storm.js`, `js/car/glassDrops.js`
- Modify: `js/main.js` (create, update, dispose with the world), `js/car/carView.js` (drops on the cockpit glass)
- Test: `tests/rain.test.mjs`

**Interfaces:**
- Consumes: `world.mood.rain`, `world.mood.wind`, `world.flash` (Task 5).
- Produces:
  - `createRain(scene, { tier }) -> { update(dt, camera, intensity, wind), setVisible(on), dispose(), count }`: one `InstancedMesh` of thin streaks in a 40 m box that follows the camera; count Low 2500, Medium 5000, High 8000 at intensity 1; slant by `wind`.
  - `createStorm({ random = Math.random, onFlash, onThunder }) -> { update(dt), reset() }`: next strike 8 to 20 s after the last; `onFlash(power)` at the strike, `onThunder(power, delay)` with delay 0.5 to 3 s.
  - `createGlassDrops(cockpitGlassMesh) -> { update(dt, intensity, speed), dispose() }`: drops drawn into a small canvas texture on a transparent layer over the windscreen, running up the glass with speed.
- [ ] **Step 1: Write the failing tests:** rain instance count never changes after creation (fixed pool, intensity scales the drawn count via `mesh.count`); draw calls 1; storm with a seeded random strikes only in 8..20 s gaps over 600 s simulated, thunder delays in 0.5..3 s; drops dispose their texture.
- [ ] **Step 2:** `node --test tests/rain.test.mjs` → FAIL.
- [ ] **Step 3:** Implement; rain hidden in replays/photos only if the caller hides it.
- [ ] **Step 4:** `npm test` → PASS.

### Task 7: Wet road look (Low, Medium) and reflections (High)

**Files:**
- Modify: `js/world/road.js` (uniform `wetness` 0..1: darker albedo, roughness toward 0.12, env reflection up), `js/fx/post.js` (pass `ssr` on High only, on only when the road is wet)
- Create: `js/world/puddles.js` (puddle patches, near-mirror), `js/world/streaks.js` (light streaks), `js/fx/ssr.js`
- Test: `tests/post.test.mjs`, `tests/wet.test.mjs`

**Interfaces:**
- Consumes: `track.puddles` (Task 2), `world.mood.wet` (Task 5).
- Produces:
  - `createPuddles(scene, track) -> { setVisible(on), dispose() }`: one draw call, patches follow the road height, 3 mm above the road.
  - `createStreaks(scene, { max: 48 }) -> { update(camera, lights: Array<{x,y,z,color,power}>), setVisible(on), dispose() }`: one draw call; a vertical additive quad on the road under each light, stretched toward the camera; fed with car head/tail lamps (own and remote) and the nearest street lamps.
  - `PASSES.high` becomes `['render','gtao','ssr','bloom','grade','blur','output']`; `ssr` is skipped (`enabled = false`) unless `post.setWet(true)`.
  - `createSsr(renderer, { width, height }) -> Pass`: ray march in screen space against the depth texture of the render pass, applied only where a wet mask is set (road and puddle meshes drawn into a mask target with their layer). Three's r170 `SSRPass.js` may be vendored as a reference or base if it stays inside the High target.
- [ ] **Step 1: Write the failing tests:** `post: ssr only on high and only when wet` (`passesFor('high')` contains `ssr`, `passesFor('medium')` does not; `setWet(false)` disables it); `wet: dry road keeps today's material values exactly` (wetness 0 → uniforms equal today's constants); puddles and streaks are one draw call each and never add a light.
- [ ] **Step 2:** `node --test tests/post.test.mjs tests/wet.test.mjs` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Frame time in the worst case (storm, night, Kurogane Pass, chase and cockpit, RTX flags `--force_high_performance_gpu --disable-gpu-vsync --disable-frame-rate-limit`) per tier: Low and Medium ≤ 7 ms median and p95; High ≤ 9 ms median. If over: lower rain counts, streak count, SSR steps or resolution (half-res SSR first).

### Task 8: Track screen rows and run wiring

**Files:**
- Modify: `js/ui/menu.js` (rows Time and Weather on the tracks screen, the track card shows "Dusk · Storm"), `js/main.js` (`loadTrack(id, force)` rebuilds the world when time or weather differ; `track.setRoad(roadOf(w), hasPuddles(w))` every load; record, ghost, zone calls with the road; `DRIFTLINE.start({ trackId, carId, mode, time, weather })`; attract and title always load the track default, dry), `js/ui/hud.js` (record label shows the road when not dry), `README.md`, `CONTRACT.md`
- Test: `tests/online-ui.test.mjs` or a new `tests/tracks-ui.test.mjs`

**Interfaces:**
- Consumes: Tasks 1, 2, 4, 5, 6, 7.
- Produces: menu option `o.conditions = { get(trackId) -> {time, weather}, set(trackId, c) }`.
- [ ] **Step 1: Write the failing test:** the tracks screen has rows "Time" and "Weather" with the five values each; changing them calls `o.conditions.set` with cleaned values; the card text updates.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** In the browser: storm on Redline, finish a lap, back to title → attract is dry and clear; a dry run afterwards uses the dry record and ghost.

### Task 9: Online rooms carry time and weather

**Files:**
- Modify: `js/net/protocol.js`, `js/net/client.js`, `server/rooms.mjs`, `cloudflare/worker.mjs` (if it stores room fields itself), `js/main.js` (apply the room's conditions on create and join), `js/ui/menu.js` (online create uses the track's chosen conditions)
- Test: `tests/net-protocol.test.mjs`, `tests/net-rooms.test.mjs`, `tests/net-cloudflare.test.mjs`

**Interfaces:**
- Produces: `create {name, car, look, track, time, weather}`, `welcome {..., track, time, weather}`; both cleaned with `cleanConditions` against the track def; missing fields → track default, clear.
- [ ] **Step 1: Write the failing tests:** protocol cleans `time`/`weather` (bad → defaults); a room created with storm welcomes a joiner with storm; an old-style create without the fields gives the default.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Two-browser room test (restart the local dev server first): host picks Heavy rain at night; both pages report the same `track.road`, the same puddle list and see rain.

### Task 10: Sound

**Files:**
- Modify: `js/audio/audio.js`, `js/audio/samples.js`, `audio/CREDITS.md`
- Add: up to four CC0/CC-BY recordings in `audio/` (rain loop, thunder, wet tire hiss, splash), each named to the user with source and size before download
- Test: `tests/feel-audio.test.mjs`

**Interfaces:**
- Produces: `audio.setWeather({ rain: 0..1, wet: boolean })`, `audio.thunder(power, delay)`, `audio.splash(power)`; each works with the synthesized fallback when its sample is missing.
- [ ] **Step 1: Write the failing tests:** `setWeather({rain:0})` leaves no running rain voice; missing samples fall back without throwing; thunder schedules after the delay.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Find and download the recordings (license check, `audio/CREDITS.md`), implement. **Step 4:** `npm test` → PASS.

### Task 11: Proof and docs

**Files:**
- Modify: `dev/photos.mjs` (`--time=`, `--weather=`), `CONTRACT.md`, `README.md`, `.claude/skills/vehicle-physics/SKILL.md`, spec status line

- [ ] **Step 1:** Photo sheets: each track at default against today (0.00 %), and each track at night clear, noon rain, dusk storm; check by eye: drivable night, readable edges, puddles where expected, no floating patches.
- [ ] **Step 2:** `npm test` all green; `node dev/balance.mjs --road=all --build=all` all margins > 0.5 s.
- [ ] **Step 3:** Frame time table per tier (Task 7 Step 5 again on the final build).
- [ ] **Step 4:** Show the user the sheets and numbers; ask whether to commit and push (a push closes open rooms).
