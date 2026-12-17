# Nitro and driving feel: flames, distortion, car sounds

Date: 2026-12-17. Status: decisions approved by the user in chat; builder check done; waiting for the user to approve this document.

## Intent

Nitro should hit hard in picture and sound, and driving should sound like a real car from every
camera. The user named:
- nitro distortion
- nitro sound effects
- high-quality exhaust flames
- further car-sound improvements, chosen from my list: all three
- turbo and cold-air-intake sounds prepared for a later car-customization feature

## Decisions the user made

| Topic | Decision |
|---|---|
| Nitro distortion | **Picture distortion**: a short "suck" kick on ignition, then a weaker steady pull while nitro burns. Edges stretch toward the centre, chromatic fringes at the edges. No audio distortion, no heat haze. |
| Flames | Long **blue** flame while nitro burns. Short **orange** pop flames when the throttle is lifted, **in sync with the audible pops**. Not on shifts or at the limiter. |
| Flame build | Layered shader flames in code, embers, a light (or fake glow, see below). **Not** a particle cloud. |
| Sound sources | **Mainly real recordings** from the web. Synthesis where no recording is good enough or synthesis is simpler. |
| Extra sounds | All three: **cockpit interior sound**, **driving noises** (curb rumble, gear whine, handbrake), **impacts** (hard landings, suspension bottoming). |
| Turbo and intake | **Prepare** turbo (spool whine, blow-off, flutter) and cold-air intake sounds behind an engine option, inaudible by default until customization exists. |

## Goals

- Nitro ignition is an event: valve "pssht", screen kick, flame burst, camera already pulls back (exists).
- While nitro burns: steady hiss with a rising tone, engine louder and rougher, blue flame with shock
  diamonds, steady edge pull.
- Nitro end: short release "pfff". Bar empty while held: weak sputter.
- Throttle lift: orange pop flames, each one fired by the same event as its pop sound.
- Cockpit camera sounds like sitting in the car: engine closer and muffled with cabin boom,
  tires quieter and duller, mechanical noises (shifter, handbrake, gear whine) more present.
- Curbs rattle, the handbrake ratchets, hard landings and bottoming thud.

## Non-goals and anti-goals

- No change to `js/physics/*` (frozen driving feel). Everything reads the CarState and events.
- No new gameplay rules: nitro amount, duration and power stay as they are (`js/game/drift.js`).
- No customization UI. Turbo and intake are code options plus a debug toggle only.
- Anti-goals:
  - Anything that pushes Medium past **7 ms median or p95** at 1920x1080 on an RTX 4060.
  - A shader compile hitch the first time nitro or a pop fires.
  - Pops that are seen but not heard, or heard but not seen.
  - Sounds that get annoying over a long session (the reason the tire squeal was reworked).
  - Real brands or names in any asset or text.

## Constraints

- Plain ES modules, three.js r170, no build step. All visuals generated in code.
- Recordings: only CC0 or CC-BY, credited in `audio/CREDITS.md`. They load through
  `js/audio/samples.js`, and every sound falls back to synthesis if its file fails to load.
- Lights: three.js recompiles every lit material when the number of lights changes. A flame light
  must exist from the moment the car view is built, always in the scene, intensity 0 when idle.
- Audio is a no-op before `unlock()`. Visual flames must not depend on audio running.

## Recordings (downloaded with the user's permission, licences checked on opengameart.org)

| Use | Source file | Author, licence | Notes from analysis |
|---|---|---|---|
| Nitro ignition "pssht", nitro end "pfff", future turbo blow-off | `steam_hisses.zip`, markers #1 and #4 | bart, CC0 | 1.85 s each, about 0.8 s audible, decays from the start, centroid about 12 kHz. Needs normalising (−35 dB RMS raw). |
| Handbrake pull | `all-in-one_0.zip` → `handbrake.wav` | Ziph, CC0 | 0.84 s, recorded inside a car, ratchet plus clunk, broadband. |
| Shifter clunk (cockpit) | same pack → `gear01.wav`, `gear05.wav` | Ziph, CC0 | 1.2–1.3 s, recorded inside a car, low (centroid 230–260 Hz). Trim to the clunk. |
| Second tire squeal (more variety) | `carskid.7z` → `skid-loop.wav` | Mike Koenig, CC-BY 3.0 | 1.0 s, almost all energy at 1–2.5 kHz, f0 about 531 Hz (ours: 474 Hz). |
| Landing and bottoming thud | `thud2.wav`, `thud3.wav` | BMacZero, CC0 | 0.4–0.6 s metal thuds, mid-heavy (400–2500 Hz). Needs a synth low thump under it. |
| Optional low flame roar under nitro | same pack → `fire seamless.wav` | Ziph, CC0 | 8 s seamless loop, 99 % below 150 Hz. Use only if it helps. |
| Nitro start/loop/end (test only) | `boost-ogg-only.zip` | qubodup, CC-BY 3.0 | 0.3 s each, likely synthetic. Keep only if it beats the synth. |

Found nothing usable (checked): turbo, blow-off, wastegate, intake, supercharger, gear whine,
curb rumble. These are synthesised.

Files are converted to mono 44.1 kHz 16-bit wav, trimmed, normalised and kept small
(target: all new files together under 1 MB). CREDITS lists every change.

## Approaches considered

1. **Everything synthesised in code.** Cheapest, no licences, but the user wants real recordings first.
2. **Recordings first, synthesis where they fall short (chosen by the user).** Real hiss, handbrake,
   shifter, thud and squeal; synthesised loops, whine, rumble, turbo.
3. **Particle-cloud flames.** Hundreds of particles per flame look more volumetric but cost far more
   on Medium. Rejected; flames are layered shaders.

## Design

### 1. One event source for pops (shared by sound and picture)

Today `js/audio/engine.js` decides pops internally with `Math.random`. Pops move out of audio into a
small game-side module, so flames fire even with sound off and both always agree.

- New `js/car/backfire.js`: `createBackfire(spec, seed)` → `{ update(car, dt) → events[], reset() }`.
  Reads throttle, rpm, gear and shift state from the CarState. It reproduces today's pop rules from
  engine.js: a first bang at lift (80 %), a decaying rate over `0.5 + 1.1·rev` s, occasional trains,
  car-specific character (V8 fewer, deeper bangs; four-cylinder crackle trains).
  - Events: `{ kind: 'pop', intensity: 0..1 }`.
  - Shifts and the limiter produce **no** visible flame (user decision). If engine.js keeps its small
    shift and limiter pops, they stay audio-only.
  - Seeded random, so tests are deterministic.
- `engine.js` gets `voice.pop(intensity)` and stops scheduling lift-off pops itself.
- `main.js` calls `backfire.update` each frame and hands every event to the audio and to the car view.

### 2. Flames (`js/car/flames.js`, used by `carView.js`)

- Per exhaust tip, layered meshes with one shared shader family:
  - a bright **core**
  - turbulent outer **tongues** (noise-driven, time-scrolled)
  - for nitro, **shock diamonds** along the core
- Two looks driven by uniforms:
  - **nitro:** long (about 0.6–1.0 m at full burn), blue core and violet edge, orange tips
  - **pop:** short (0.2–0.45 m), orange-yellow, a 60–120 ms burst with a quick swell and a decay
- **Embers:** a small fixed pool per car of additive points (for example 24) spawned by pops and by
  nitro ignition. They fly back and fade within 0.3 s. One draw call per car.
- **Glow:**
  - Preferred: one `PointLight` per car at the exhaust, created with the car view and always present, intensity animated, no shadows, short range.
  - If measurement shows it breaks the budget on Medium, replace it with a fake glow: an additive ground decal behind the car plus an emissive lift on the rear bumper and diffuser. Measuring and choosing is left to the builder.
- All flame materials compile at car-view build time (draw once invisible or use `renderer.compile`),
  so the first nitro or pop never hitches.
- `carView.update` keeps driving the nitro flame from `car.boosting`.
- New `carView.flare(intensity)` fires one pop flame on all tips, with small per-tip delay and size jitter.
- Visible from every camera except the cockpit, as today.

### 3. Nitro distortion (`js/fx/post.js`)

- Folded into the existing radial blur pass (one pass, no extra full-screen draw):
  - **Pull:** a barrel-style warp toward the centre that grows with distance from the centre.
  - **Chromatic fringes:** red and blue sampled at slightly different warp strengths, edges only.
- A new input `nitro` (0..1) in `post.render(scene, camera, { …, nitro })`, built in `main.js`:
  - **Kick** on ignition: rise to 1 in about 80 ms, fall to the sustain level over about 350 ms.
  - **Sustain:** about 0.35 while nitro burns.
  - **Release:** fade out over about 250 ms.
- Works at any speed. The current boost blur only starts above 55 % of top speed; the distortion does not wait for speed.
- **Low tier:** has no blur pass today. It gets either a cheap distortion-only pass or no distortion; the builder measures and decides, Low must stay the cheapest tier.
- **Cockpit:** a quarter of the strength (same rule as the speed blur).
- A pure, tested helper computes the envelope, for example `nitroKick(state, firing, dt)`.

### 4. Nitro sounds (`js/audio/audio.js`, `js/audio/engine.js`)

- **Ignition:** steam-hiss recording, high-passed, slightly pitched per use, plus a short low "thump".
- **Loop:**
  - Synth hiss band whose tone rises over the burn.
  - The engine voice gets a `boost` input: more intake roar, a slightly harder tone (mild saturation is allowed, no audible clipping), +2–3 dB.
  - The optional low fire-roar loop goes under it.
- **End:** a shorter, quieter steam-hiss recording as "pfff".
- **Bar empty while held:** sputter, a few quick level cuts of the hiss.
- Replaces today's boost hiss, rumble and whoosh burst in `audio.js`.

### 5. Cockpit interior sound

- `audio.setView('outside' | 'cockpit')`, called from `main.js` whenever the camera mode changes.
  Hood and chase views count as outside.
- **Cockpit:**
  - engine through a lowpass of about 1.8–2.5 kHz plus a low cabin-boom peak at about 90–130 Hz
  - tires −6 dB and duller
  - wind duller
  - reverb wet halved
  - shifter, handbrake and gear whine +3–4 dB
- Smooth crossfade of about 150 ms on switch, no click.

### 6. Driving noises

- **Curb rumble:** while a wheel is on a curb surface above about 5 m/s, a low knock train.
  - Rate = speed / curb stripe length; take the stripe length from the track builder.
  - Level follows speed and the number of wheels on the curb.
- **Gear whine:**
  - Pitched by drivetrain speed (wheel speed times the gear ratio).
  - Quiet, louder on overrun and in low gears, much louder in the cockpit.
  - Off in neutral or while shifting.
- **Handbrake:** recording when the handbrake goes above 0.5, a softer release click when it drops below 0.2. Rate-limited so spamming the key never machine-guns.
- **Shifter clunk:** recording on every gear change, quiet outside, clear in the cockpit, layered under the existing shift sound.

### 7. Impacts

- **Hard landing** (`land` event): thud recording plus a synth low thump (40–80 Hz), scaled by impact speed.
- **Suspension bottoming:** a wheel above about 90 % compression with fast compression → short thud. Rate-limited per wheel.
- **Bumps:** fast compression changes below bottoming → a very soft knock, only in the cockpit.
- **Wall hits:** keep the existing sound.

### 8. Turbo and intake (prepared, off by default)

- The engine voice spec gets `parts: { turbo: false, intake: 'stock' | 'cold-air' }`.
- **Turbo:**
  - Spool whine: a sine plus a soft saw, pitch from spool speed. Spool follows load and rpm with lag.
  - **Blow-off** on lift at high spool: the steam-hiss recording, darker and shorter than the nitro one.
  - Optional **flutter:** amplitude-chopped hiss at about 25–40 Hz for 0.3 s.
- **Cold-air intake:** louder, brighter induction roar under load, a short intake "gulp" on throttle tip-in.
- Debug only: `DRIFTLINE.parts({ turbo, intake })` sets them for the current car, so they can be heard now.
- No save field, no UI.

## Interfaces (new or changed)

- `js/car/backfire.js`: `createBackfire(spec, seed?) → { update(car, dt) → [{ kind: 'pop', intensity }], reset() }`
- `carView.flare(intensity)` (new); `carView.update` unchanged otherwise.
- `post.render(scene, camera, { speed01, boost, cockpit, grade, nitro })`: `nitro` new, 0..1, already enveloped.
- `audio.setView(kind)`, `audio.pop(intensity)` (forwards to the engine voice), `audio.nitro(moment)`, `audio.setParts(parts)` (debug), `audio.update(car, dt)` unchanged.
- `createEngineVoice(ac, dest, noise, spec, samples)`: `spec.parts` optional; `voice.pop(i)`; `voice.update(car, dt)` reads `car.boosting` for the nitro layer.
- `SAMPLES` gains the new recordings; missing ones mean synthesis.
- `CONTRACT.md` Audio, Car view and Post sections updated.

## Proof

- `npm test` green, with new tests:
  - backfire is deterministic, gives no pops while on throttle, gives pops after a lift, has the V8/four character
  - the distortion envelope (kick, sustain, release, never NaN)
  - flame and ember pools stay fixed in size
  - offline audio renders: nitro, cockpit filter, curb rumble, whine and impacts are finite, do not clip, and are rate-limited
- Browser:
  - every sample loads with 200, no console errors
  - pops and flames line up (log both events in one frame)
  - no hitch on the first nitro (frame time of the first nitro frame within budget)
- Frame time on Medium at 1920x1080 under 7 ms median and p95 with nitro burning and pops firing. Also check Low and High.
- Report the numbers. Only the user can judge by ear and eye.

## Left to the builder

- Exact shader noise, layer counts and colours inside the stated looks.
- PointLight versus fake glow, decided by measurement.
- Low-tier distortion: cheap pass or none.
- Whether the optional fire roar and the 0.3 s boost recordings earn their place.
- Curb stripe length source and exact rumble and whine filter values.

## Calls made after the builder check (coordinator's calls, user may correct)

1. **Distortion direction.** The user picked "the picture sucks forward, the edge is stretched".
   The edges are **magnified outward**: pincushion-style, so sampling moves toward the centre, the
   stretch grows with distance from the centre, and the centre stays still. The sample coordinate
   always stays inside the frame, so there is no border treatment. Chromatic fringes and the existing
   radial blur streaks sit on top. ("Barrel" in section 3 means this.)
2. **Re-ignition.** `car.boosting` drops whenever the throttle is feathered. The full ignition plays
   only if nitro was off for at least **0.6 s**: "pssht", screen kick and flame burst. Shorter gaps
   resume straight into the sustain level with a quiet hiss onset. One shared rule for picture and
   sound, in the tested envelope helper.
3. **Shift and limiter pops.** These lose their bangs and become a quiet audio-only crackle tick, with
   no pop trains and no flame. This honours "no flames on shifts or at the limiter" without
   "heard but not seen". Only throttle-lift pops from `backfire.js` are loud, and they always flame.
4. **Sputter.** Plays once when a burn **runs dry while the boost key is still held** (the bar hits 0
   during firing). Not on a fresh press with a too-small bar. `main.js` passes nitro moments to the
   audio as calls: `audio.nitro('start' | 'resume' | 'end' | 'empty')`. `audio.update` stays unchanged.
5. **Raw recordings.** Copied to `audio-sources/` in the project (git-ignored, about 1.9 MB).
   Source pages:
   - https://opengameart.org/content/steam-release-sounds
   - https://opengameart.org/content/some-sounds-0
   - https://opengameart.org/content/car-tire-skid-squealing
   - https://opengameart.org/content/metal-impact-sounds
   - https://opengameart.org/content/racing-speed-boost-sound
