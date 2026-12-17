# Nitro and Driving Feel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nitro and lift-off get high-quality flames, a picture distortion and real sounds, and the
car sounds right from every camera: interior, curbs, gear whine, handbrake, shifter, impacts. Turbo
and intake sounds are prepared behind an option.

**Architecture:**
- Two small pure modules (`js/car/backfire.js` for pops, `js/fx/nitro.js` for the nitro envelope and its moments) are the single source of truth.
- `main.js` feeds their output to the car view, the post chain and the audio.
- Visual work (`flames.js`, `carView.js`, `post.js`) and audio work (`audio.js`, `engine.js`, `samples.js`, recordings) touch disjoint files and run in parallel.

**Tech Stack:** Plain ES modules, three.js r170 (vendored, import map), Web Audio, Node 24 `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-17-nitro-feel-design.md`. Read it, including "Calls made after the builder check".

## Global Constraints

- `js/physics/*` must not change. Read the CarState and events only.
- No real brands, logos, car model names, track or sponsor names, in code, assets or credits text.
- Performance: Medium at 1920x1080 on an RTX 4060, median and p95 at most **7 ms** per frame, with nitro burning and pops firing. Low stays the cheapest tier.
- No shader compile hitch on the first nitro or the first pop.
- A light count never changes after a car view is built.
- Recordings: CC0 or CC-BY only. Every one is listed in `audio/CREDITS.md` with source URL, author, licence and changes. Every sound falls back to synthesis if its file fails to load.
- New audio files: mono 44.1 kHz 16-bit wav, trimmed and normalised, **under 1 MB together**.
- Working-copy files have CRLF line endings; scripted edits must keep them.
- Commit nothing. The coordinator commits only after the user says so.

## Review Focus

1. Feathering the throttle during nitro (boosting toggles every few frames) gives no repeated "pssht" or screen kick within 0.6 s. Covered: Task 1 test `nitro: a gap under 0.6 s resumes without a kick`.
2. Sound muted or never unlocked: flames and pops still fire. Covered: Task 1, where backfire is game-side, and Task 4, a browser check before unlock.
3. Holding the handbrake or boost key down for a long time: no machine-gun repeats and no stuck loops. Covered: Task 3 test `handbrake: rate-limited, one pull sound per press`.
4. A restart, respawn or car switch during nitro or a pop: no flame or hiss left burning. Covered: Task 2 test `flames: reset clears bursts and embers`, Task 3 test `nitro end on stopEngine`, Task 4 wiring calls `reset()`.
5. Cockpit view toggled quickly: no clicks or level jumps. Covered: Task 3 test `setView: crossfades without a jump above 1 dB per 10 ms`.

---

### Task 1: Pop source and nitro envelope (coordinator, before the helpers start)

**Files:**
- Create: `js/car/backfire.js`, `js/fx/nitro.js`
- Test: `tests/backfire.test.mjs`, `tests/nitro.test.mjs`

**Interfaces:**
- Produces:
  - `createBackfire(spec, seed = 1) → { update(car, dt) → Array<{ kind: 'pop', intensity: number }>, reset() }`
    - Reads `car.throttle`, `car.rpm`, `car.gear` and `spec.redline`.
    - `spec.id` picks the character: `'brawlerV8'` gives fewer, stronger pops; everything else gives crackle trains.
    - The returned array is reused per call.
  - `createNitro() → { update(firing: boolean, held: boolean, bar: number, dt) → { amount: number, moment: null | 'start' | 'resume' | 'end' | 'empty' }, reset() }`
    - `amount` is 0..1, the distortion strength before the cockpit scale. The returned object is reused.
  - Constants exported from `nitro.js`: `KICK_RISE = 0.08`, `KICK_FALL = 0.35`, `SUSTAIN = 0.35`, `RELEASE = 0.25`, `REIGNITE_GAP = 0.6` (seconds, and level for SUSTAIN).

- [ ] **Step 1: Write the failing tests**
  - `backfire: deterministic for the same seed`: two instances, identical input sequences, `JSON.stringify` of all events equal.
  - `backfire: no pops while on throttle`: 5 s at throttle 1, rpm rising, gives 0 events.
  - `backfire: pops after a lift from high rpm`: throttle 1 at 0.8·redline, then 0 for 2 s. The four gets at least 3 events within 1.6 s. Every intensity is in (0, 1].
  - `backfire: V8 fewer and stronger than the four`: same script, 20 seeds. The V8's mean count is lower and its mean intensity higher.
  - `backfire: no pops at low rpm lift`: a lift at 0.3·redline gives 0 events.
  - `nitro: start kicks to 1 then settles at SUSTAIN`: firing from t = 0. `amount` reaches at least 0.95 by 0.1 s, is within 0.05 of 0.35 at 0.6 s, and `moment` is `'start'` exactly once.
  - `nitro: a gap under 0.6 s resumes without a kick`: fire 1 s, off 0.3 s, fire again. The second onset gives `moment === 'resume'` and `amount` never exceeds 0.4 after it.
  - `nitro: a gap of 0.6 s or more replays start`.
  - `nitro: end releases to 0 within 0.3 s, moment 'end'`.
  - `nitro: empty only when the bar runs dry while held`: firing true, then false with `bar = 0` and `held = true` gives `'empty'`. Firing false with `held = false` gives `'end'`. A fresh press with bar 5 and firing false gives no moment.
  - `nitro: never NaN`: random inputs including NaN dt for 10 000 steps; `amount` stays finite in [0, 1].
- [ ] **Step 2:** `node --test tests/backfire.test.mjs tests/nitro.test.mjs`. Expected: FAIL (modules missing).
- [ ] **Step 3: Implement both modules.**
  - Backfire ports today's lift rules from `js/audio/engine.js` (around line 400):
    - a lift is throttle falling below 0.3 at rev above 0.5
    - the window length is `0.5 + 1.1·rev`
    - a first bang with probability 0.8
    - then pops at the profile `pop.rate` decaying over the window
    - a train with probability `pop.train`
  - Use a seeded PRNG (mulberry32).
  - Shift and limiter pops are **not** produced here; see Task 3.
- [ ] **Step 4:** Run the tests. Expected: PASS. Then run `npm test`; all tests pass.

### Task 2: Flames and nitro distortion (helper V)

**Files:**
- Create: `js/car/flames.js`
- Modify: `js/car/carView.js` (replace the current flame code), `js/fx/post.js`
- Test: `tests/flames.test.mjs`, `tests/post.test.mjs` (add to it if it exists)

**Interfaces:**
- Consumes: nothing from Task 1 directly. `main.js` (Task 4) calls the methods below.
- Produces:
  - `createFlames(tips: THREE.Vector3[], parent: THREE.Object3D, { light = true } = {}) → { update(dt, nitroPower: number), flare(intensity: number), reset(), compile(renderer, camera), dispose(), light: THREE.PointLight | null }`
  - `carView.flare(intensity)`, `carView.resetFx()` and `carView.compile(renderer, camera)` added. `carView.update(car, dt)` keeps driving the nitro flame from `car.boosting`.
  - `post.render(scene, camera, { speed01, boost, cockpit, grade, nitro })`: `nitro` is 0..1, already enveloped. The cockpit scales it by 0.25 inside post.
  - Pure exports for tests: `flameLook(kind: 'nitro' | 'pop', t: number) → { length, core: [r, g, b], edge: [r, g, b] }`, `distortUv(uv: [x, y], amount: number, aspect: number) → [x, y]`.

- [ ] **Step 1: Write the failing tests**
  - `flames: nitro look is long and blue, pop look short and orange`:
    - `flameLook('nitro', 1).length` is between 0.6 and 1.0. Its core has blue above red.
    - `flameLook('pop', 0.5).length` is between 0.2 and 0.45. Its core has red above blue.
  - `flames: pools stay fixed`: 1000 `flare(1)` calls with `update(1/60, 1)` keep the ember and burst pool sizes constant. The `parent` child count does not change after creation.
  - `flames: reset clears bursts and embers`: after `flare(1)` then `reset()`, every flame and ember is invisible and the light intensity is 0.
  - `flames: light count never changes`: with `light: true` the parent holds exactly one PointLight from creation, before and after flares.
  - `post: distortUv keeps the centre and stays inside the frame`:
    - `distortUv([0.5, 0.5], 1, 16/9)` equals `[0.5, 0.5]`.
    - For a 21x21 grid and amounts 0, 0.35 and 1, every result is within [0, 1].
    - Amount 0 is the identity.
    - Corners move toward the centre (pincushion sampling, so edges look stretched outward).
  - `post: nitro amount reaches the shader only on blur-capable tiers, scaled by 0.25 in the cockpit`: test the pure helper you add for this, for example `distortionAmount(nitro, cockpit)`.
- [ ] **Step 2:** `node --test tests/flames.test.mjs tests/post.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement flames.js.**
  - Per tip, layered meshes sharing one ShaderMaterial family:
    - a bright core
    - noisy outer tongues
    - shock diamonds on nitro only
  - Additive blending, depthWrite off, renderOrder 22.
  - Pop bursts last 60–120 ms, with per-tip delay of up to 25 ms and ±20 % size jitter.
  - Embers: one `THREE.Points` per car with 24 points, additive, fading within 0.3 s.
  - Light: one PointLight, no shadows, distance about 4 m, created at once, intensity 0 when idle.
  - `compile()` uses `renderer.compile(scene, camera)` with the flames forced visible for that call, so the first burn never compiles mid-race.
  - Keep the flames hidden in the cockpit view, as today.
- [ ] **Step 4: Implement the distortion in the blur pass of post.js.**
  - Pincushion sampling toward the centre, growing with radius.
  - Chromatic fringe: red and blue use ±12 % of the warp, edges only.
  - It runs even when the speed blur amount is 0; the blur pass is enabled if either effect is above 0.002.
  - Low tier: measure a distortion-only pass. Keep it only if Low's frame time rises by 0.15 ms or less; otherwise Low gets none. Record the decision in a comment.
- [ ] **Step 5: Measure.** Use the method in Task 4 Step 4. Do it with the light, then with the fake-glow fallback (additive ground decal plus an emissive lift on the rear) if the light costs more than 0.3 ms on Medium. Keep the cheaper one that holds the budget. Report the numbers.
- [ ] **Step 6:** Run `npm test`. Expected: all pass.

### Task 3: Recordings and car sounds (helper A)

**Files:**
- Create: the new files in `audio/` (names below), `tests/feel-audio.test.mjs`
- Modify: `js/audio/samples.js`, `js/audio/audio.js`, `js/audio/engine.js`, `audio/CREDITS.md`, `tests/engine.test.mjs` (pop tests)
- Source recordings: `audio-sources/` (git-ignored). Source pages are in the spec.

**Interfaces:**
- Consumes: Task 1 event shapes: pop intensity 0..1; nitro moments `'start' | 'resume' | 'end' | 'empty'`.
- Produces:
  - `audio.pop(intensity)`: forwards to `engine.pop(intensity)`. It does nothing before unlock or without an engine.
  - `audio.nitro(moment)`: ignition, resume, end and sputter sounds. The burn loop follows `car.boosting` in `update`.
  - `audio.setView('outside' | 'cockpit')`: 150 ms crossfade of the interior filter set.
  - `audio.setParts({ turbo?: boolean, intake?: 'stock' | 'cold-air' })`: rebuilds or retunes the engine voice layers. Off by default.
  - `createEngineVoice(ac, dest, noise, spec, samples)`:
    - `spec.parts` is optional
    - `voice.pop(intensity)` is new
    - `voice.setParts(parts)` is new
    - `voice.update(car, dt)` reads `car.boosting` for the nitro engine layer
    - engine.js no longer schedules lift-off pops itself
  - `SAMPLES` keys: `nitroIgnite`, `nitroEnd`, `handbrake`, `shifter`, `tireSqueal2`, `thud`, optional `fireRoar`. Each has `{ url }` plus any pitch metadata.
  - New files: `audio/nitro-ignite.wav` (steam marker #1), `audio/nitro-end.wav` (steam marker #4, shorter), `audio/handbrake.wav`, `audio/shifter.wav` (clunk trimmed from gear01 or gear05), `audio/tire-squeal-2.wav` (skid-loop), `audio/thud.wav` (thud3, or thud2 if it tests better), optional `audio/fire-roar.wav`. Use `boost-ogg` only if it beats the synth, and justify that in the report.

- [ ] **Step 1: Write the failing tests** (OfflineAudioContext where needed; follow `tests/tires.test.mjs` for setup)
  - `engine: lift-off pops come only from voice.pop`: overrun render without `pop()` calls has no pop onsets. One `pop(1)` gives one onset within 20 ms.
  - `engine: shift and limiter give only a quiet tick`: the peak of the difference against a no-random run at a shift and at the limiter stays at or below 0.08.
  - `engine: boosting raises level 2–3 dB, no NaN, peak at or below 0.95`.
  - `engine: turbo off is bit-identical to no parts; turbo on adds a whine whose pitch rises with spool`.
  - `nitro: start, resume, end and empty each play once, finite, no clipping`. `resume` is at least 9 dB quieter than `start`.
  - `nitro end on stopEngine`: after `stopEngine()` the nitro loop is at 0 within 100 ms.
  - `setView: crossfades without a jump above 1 dB per 10 ms` on the full chain during a steady engine.
  - `setView cockpit: engine energy above 3 kHz drops at least 8 dB; 90–130 Hz rises`.
  - `handbrake: rate-limited, one pull sound per press`: toggling the handbrake 0 and 1 every 50 ms for 2 s gives at most 5 pulls.
  - `curb rumble: knock rate follows speed / stripe length`: measured onset rate within 10 %.
  - `gear whine: silent in neutral and during a shift cut; pitch follows wheel speed times the gear ratio`.
  - `impacts: land thud scales with impact; bottoming rate-limited to at most 4 per second per wheel`.
  - `samples missing: every new sound still plays through its synth fallback`. Use `createAudio({ samples: {} })`.
- [ ] **Step 2:** `node --test tests/feel-audio.test.mjs tests/engine.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Convert the recordings.**
  - Use `C:\Users\Tamas Liptak\AppData\Local\Temp\claude\s\747593642500\scratchpad\tools\wavinfo.cjs` (resample, trim, normalise) or your own script.
  - Trim silence. Fade in and out over 2–5 ms on one-shots.
  - Keep the total under 1 MB.
  - Update `audio/CREDITS.md`: file, source page URL, author, licence, changes.
- [ ] **Step 4: Implement in engine.js.**
  - `voice.pop` reuses the existing pre-rendered pop buffers.
  - Remove the lift-off scheduling. Turn the shift and limiter pops into a quiet tick.
  - Nitro layer: more intake roar, mild WaveShaper saturation, +2–3 dB.
  - Parts:
    - turbo: spool whine (a sine plus a soft saw, spool lagging load × rpm), blow-off on lift at spool above 0.6 using `nitroEnd` pitched down and darker, optional flutter (25–40 Hz chopped hiss, 0.3 s)
    - cold-air intake: louder, brighter induction under load plus a tip-in gulp
- [ ] **Step 5: Implement in audio.js.**
  - Nitro moments:
    - `start`: `nitroIgnite` high-passed, ±4 % pitch, plus a low thump
    - `resume`: a soft hiss onset
    - `end`: `nitroEnd`
    - `empty`: 3–4 quick cuts of the hiss
  - Burn loop: a hiss band whose tone rises over the burn. It replaces `g.boost`, `g.boostLow` and the whoosh burst. Optional `fireRoar` underneath.
  - `setView`: the cockpit gets an engine lowpass of 1.8–2.5 kHz plus a cabin-boom peaking filter at 90–130 Hz, tires −6 dB and duller, wind duller, reverb wet ×0.5, and mechanical sounds +3–4 dB.
  - Curb rumble: wheels with `surface === 'curb'` above 5 m/s give knocks at speed / stripe length. Find the stripe length in the track or world code; if there is none, use 1.0 m and say so.
  - Gear whine: pitch from rear wheel speed × the gear ratio × final drive, quiet, louder on the overrun and in low gears, much louder in the cockpit.
  - Handbrake: a pull above 0.5, a soft release below 0.2, minimum 0.35 s between pulls.
  - Shifter clunk: on the `shift` sfx, layered.
  - Second squeal: tire grains pick randomly between `tireSqueal` and `tireSqueal2`, each pitched to the same target using its own `pitch` metadata.
  - Impacts:
    - `land` sfx: thud plus a 40–80 Hz synth thump
    - bottoming: wheel compression above 0.9 with compression rising by more than 2 per second, at most 4 per second per wheel
    - small bumps: cockpit only, very soft
- [ ] **Step 6:** Run `npm test`. Expected: all pass. Report offline-render numbers: levels, peaks, NaN count.

### Task 4: Wiring, debug hook, docs, proof (coordinator, after Tasks 2 and 3)

**Files:**
- Modify: `js/main.js`, `CONTRACT.md`, `README.md`

**Interfaces:**
- Consumes: everything above.

- [ ] **Step 1: Wire main.js.**
  - One `createBackfire(cars[0].spec)` and one `createNitro()`, both rebuilt or `reset()` on start, restart, respawn and car change.
  - Per frame in `run`: feed each backfire event to `audio.pop(e.intensity)` and `game.view.flare(e.intensity)`. Feed `nitro.update(car.boosting > 0, !!controls.boost, drift.boost, dt)`; send `moment` to `audio.nitro`, and pass `amount` into `post.render` as `nitro`.
  - Attract mode: flames yes, audio as today.
  - Camera change goes to `audio.setView(chase.mode === 'cockpit' ? 'cockpit' : 'outside')`, also at race start.
  - Call `game.view.compile(renderer, camera)` once after the car view is built.
- [ ] **Step 2: Debug.** `DRIFTLINE.parts({ turbo, intake })` calls `audio.setParts` and returns the parts.
- [ ] **Step 3: Docs.** `CONTRACT.md`: Audio (pop, nitro, setView, setParts, engine voice), Car view (flare, resetFx, compile), Post (nitro), plus the two new modules. `README.md`: the `parts` debug call and a credits line, if it is missing.
- [ ] **Step 4: Prove it.**
  - `npm test` all pass.
  - Browser on port 5174:
    - every `audio/*.wav` returns 200, no console errors
    - before audio unlock, a lift still shows flames
    - pops and flames happen in the same frame: log `backfire` events next to `audio.pop` calls
    - no long frame at the first nitro
  - Frame time on Medium at 1920x1080 with pixel ratio 1, visible pane, `readPixels` sync, over at least 300 frames: autopilot with nitro firing and lifts. Median and p95 must be at most 7 ms. Also report Low and High.
- [ ] **Step 5:** Run an independent review agent on the whole diff and fix its findings. Then report to the user and ask before committing.
