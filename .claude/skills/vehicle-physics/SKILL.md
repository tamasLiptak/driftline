---
name: vehicle-physics
description: >
  DRIFTLINE's own car physics: how the brush tire, suspension, drivetrain, LSD and drift aids in
  js/physics/* work, which tuning number does what, how to diagnose a handling complaint, and how
  to prove a change (tests, balance runs). Also the general vehicle dynamics behind it (slip angle,
  friction circle, load sensitivity, weight transfer, drift technique) and notes for a Godot port.
  Use for any question about how a car drives, slides, spins, understeers, launches, brakes or hits
  walls, before touching specs, modes, assists or track layout for driving reasons.
---

# Vehicle physics (DRIFTLINE)

The driving feel is approved. `js/physics/*` is frozen: this skill explains it, it does not license
changing it. When the user reports a handling problem, find the cause with the tables below.
Then fix it in this order:
1. Input or camera (`js/input.js`, `js/fx/camera.js`).
2. Track layout (`js/track/trackDefs.js`).
3. Only with the user's explicit approval: a number in `js/physics/specs.js`.

Physics code changes are a last resort and need the user's yes.

## When to use

- A handling complaint: "the car won't turn in", "it spins", "drift dies", "feels floaty", "slides
  out of corners", "hits the wall wrong".
- A balance question: drift must beat grip on every track (`node dev/balance.mjs`).
- Adding a car, a surface or a mode. Porting the physics to another engine.

**Not this skill:**
- Fixed-step, interpolation and tunnelling theory in general: `physics-tuning`.
- Camera follow and shake: `camera-systems`.
- Juice: `game-feel`.
- Engine API of Godot: `godot-physics`.

## Architecture (read the file before reasoning about it)

| Piece | File | What it is |
|---|---|---|
| Step | `js/physics/car.js` | `stepCars` at fixed `DT = 1/120`, 4 substeps (480 Hz). Per step: inputs, gearbox, steering, ground probe, aids, then substeps. |
| Body | `car.js` `substep` | One rigid body, 4 ray-cast wheels. Gravity, then suspension, anti-roll bars, tires, wheels and brakes, air drag, hull contact, integrate, walls. |
| Suspension | `car.js` | Spring `springK` and damper from `springFreq` and `damping` (share of critical). Bump stop beyond 85 % of `travel`. Anti-roll bars move load between the wheels of an axle. Tire force acts `rollCenter` above the ground. |
| Tire | `js/physics/tire.js` | Brush model: the contact patch deflects with slip and unwinds over `RELAXATION = 0.3 m` of rolling. Combined slip: one friction limit for long and lat, so wheelspin eats side grip. Load sensitivity 10 % per 100 % extra load. Past the peak, grip falls to `slideGrip` over `slideSoftness`. |
| Drivetrain | `js/physics/drivetrain.js` | Engine spin, a clutch as a clamped impulse, a 5-speed box with a 0.16 s shift gap. Clutch-type LSD: preload 160 Nm plus 0.7 Nm per Nm of drive. RWD. Boost adds 40 % torque, plus a thrust that fades with `boostFade`. |
| Aids | `js/physics/assists.js` | `steerRange` (input to angle), `autoCounterSteer`, `antiSpin` (yaw damping and an angle spring), `catchReturn` (drift holds its angle), `driftCarry` (keeps speed in a drift), `tractionCut` (only while going straight). |
| Walls | `js/physics/walls.js` | Footprint box against vertical segments, never crossed. Restitution 0.22. `YAW_SHARE` 0.7, so a hit does not pinball the car. |
| Tables | `js/physics/specs.js` | `CAR_SPECS` (what a car is), `MODES` (arcade and sim aid strength), `SURFACES` (grip and drag). |

Sign conventions:
- +x is left, +y up, +z forward.
- Steer +1 turns right. `slipAngle` is positive in a right-hand drift.
- Wheels 0 and 1 are the front axle, odd index is the right side.

## Which number does what

| Want | Turn | Side effect |
|---|---|---|
| Car turns in sharper while gripping | `MODES.*.gripSteer` up, or `gripAccel` up | Front tires plough past their peak on keyboard full lock |
| Easier drift entry | rear `peakSlip` down, `slideGrip` down, `driftEase` up | Grip driving gets twitchy; drift may beat grip by too much |
| Drift holds its angle on throttle | `angleHold` up | Hard to straighten the car without counter-steering |
| Fewer spins | `yawDamping` up, `neutralAngle` / `intoAngle` down | Big angles feel capped, sim players complain |
| Less speed lost in a drift | `driftCarry` up (times the car's `driftEase`) | Drift beats grip by too much: check the balance run |
| Faster weight transfer and flicks | `springFreq` up, `damping` down | Bouncy over bumps and curbs |
| Less body roll, more snap | `antiRoll` up. A rear bar stiffer than the front means more oversteer | Inside wheel lifts, grip falls on uneven road |
| Car feels heavy and lazy | `gyration.yaw` down (less yaw inertia) | Snappier and less forgiving |
| Power oversteer on demand | rear `grip` down, more torque, or LSD lock (code constant, frozen) | Wheelspin on corner exit while gripping |
| Wet or gravel behaviour | `SURFACES.*` grip and drag per mode | Affects balance on tracks that use the surface |

Rule of thumb: change one number, then run the proof (below). Aids belong in `MODES`, car
character in `CAR_SPECS`.

### Garage parts (`buildSpec`)

The garage's performance parts are the one place where the player changes the physics.
`buildSpec(id, build)` in `js/physics/specs.js` runs `defineCar` again on a copy of the raw table with
`PART_EFFECTS` applied. It returns `CAR_SPECS[id]` itself for a stock build. Values as of 2026-12-17:

| Part | Effect |
|---|---|
| Turbo | power ×1.18 (Kaido) / ×1.11 (Brawler) / ×1.16 (Raijin) / ×1.1 (Valkor); torque curve ×0.74–0.85 below 40 % rpm (lag), ×1.05 from 50 % |
| Cold-air intake | power ×1.03 |
| Coilover | `springFreq` ×1.15, `damping` ×1.10, `antiRoll` ×1.15, `cgHeight` −0.015 m (the view also drops 0.015 m) |
| Grip tires | `grip` ×1.045 front and rear |
| Drift tires | `grip` front ×1.03, rear ×0.965 |

Bounds are in `docs/superpowers/specs/2026-12-17-garage-design.md`. Drift must beat grip within each build:
`node dev/balance.mjs --build=all` (stock, full-grip, full-drift, drift-tires). The pass is the touchy one:
neighbouring drift-tire values fail it through a single wall touch, so rerun it after any part change.

### Weather road states

The weather sets the road (`js/world/conditions.js` `roadOf`): drizzle makes paved surfaces `damp` (grip .88 arcade / .80 sim),
heavy rain and storm make them `wet`, plus `puddle` (.6 / .5) at the fixed spots of `js/track/puddles.js`. `track.setRoad(road,
withPuddles)` switches the cached track; the physics reads the surface ids only. Balance per road:
`node dev/balance.mjs --road=all --build=all` (wet runs with puddles). Stock margins (grip minus drift+boost, s), 2026-12-20:

| Track | dry | damp | wet |
|---|---|---|---|
| Redline | 3.67 / 8.60 / 4.21 | 4.98 / 12.05 / 4.34 | 9.39 / 12.62 / 12.07 |
| Kurogane | 3.74 / 12.48 / 4.31 | 4.29 / 17.48 / 9.71 | 16.56 / 18.83 / 19.99 |
| Proving | 1.72 / 5.34 / 2.31 | 2.70 / 5.93 / 2.83 | 5.82 / 7.78 / 4.22 |

(kaido86 / brawlerV8 / raijinGt.) Wet widens the margin: grip lines lose more time than drift lines. The one hole: Kurogane,
brawlerV8, full-grip build, damp and wet: the bot finds no clean drift+boost run (too much power on low grip); plain drift still
beats grip there by 6.1 s (damp) and 11.9 s (wet).

## Diagnose a complaint

| Symptom | First suspects |
|---|---|
| "Car doesn't follow into the corner" (understeer) | Speed too high for `gripAccel`. Front past its peak (`steerRange`). Corner radius too tight for the road width: change the layout first. Weight on the rear because of throttle. |
| "Spins out of nowhere" | `slipAngle` passes about 110°, where `antiSpin` gives up. A big throttle step in low gear. Sim mode has no aids. Check the input, then `yawDamping`. |
| "Drift dies or snaps back" | Throttle lifted, so `angleHold` scales down. Counter-steer by hand turns `catchReturn` off. Too little speed: aids fade below about 8 m/s. |
| "Floaty" | Low `springFreq` or `damping`, too high `gyration`. Or the camera lag (`camera-systems`). |
| "Slides out wide on exit" | `driftCarry` plus boost on a short straight. The track runoff (layout). |
| "Wall hit feels wrong" | `walls.js` restitution and friction per wall kind, `YAW_SHARE`. The event threshold `WALL_EVENT`. |
| Different on two machines | Not the physics: it is deterministic at a fixed DT. Check frame pacing and the input sampling. |

## General vehicle dynamics (background)

- **Slip angle** is the angle between where a tire points and where it travels. Lateral force
  rises with it to a peak, then falls off: our `peakSlip` and `slideGrip`. Peaks sit at about 6–10° on
  road tires; the game uses about 7–10° (`peakSlip` 0.13–0.18 as a tangent).
- **Friction circle** (combined slip): a tire has one force budget. Braking or wheelspin takes
  from cornering grip. That is why throttle steers a drift.
- **Load sensitivity**: grip grows less than linearly with load. So weight transfer always costs
  total grip on an axle, which makes stiffer anti-roll on an axle lose that axle's grip first.
- **Weight transfer**:
  - Longitudinal: `ΔF = m · a · h / L`.
  - Lateral per axle: about `m_axle · a_y · h / track`.
  - Braking loads the front and makes the car turn in. Throttle loads the rear and stabilizes it.
- **Drift initiation**:
  - Power over (torque breaks the rear loose).
  - Weight-transfer flick (swing left, then right).
  - Handbrake (locks the rear).
  - Clutch kick (a torque spike).
  - Lift-off oversteer (the front gains load, the rear loses it).
  - The tests check that the V8 starts a drift without the handbrake, both by throttle kick and by flick.
- **Holding a drift**:
  - Counter-steer keeps the front aligned with the direction of travel.
  - Throttle sets the angle: more throttle means more angle.
  - An LSD keeps both rear wheels spinning so the slide is even.
- **Rear-wheel drive with an LSD** is the classic drift layout. An open diff spins the inside wheel and kills the drift.

Sources worth reading:
- H. B. Pacejka, *Tire and Vehicle Dynamics* (brush model, Magic Formula).
- William F. and Douglas L. Milliken, *Race Car Vehicle Dynamics*.
- Brian Beckman, *The Physics of Racing* (free article series).
- Marco Monster, *Car Physics for Games* (classic game-oriented article).

## Prove a change

1. `npm test`. `tests/physics.test.mjs` checks:
   - drift entry for each car
   - releasing everything gives no violent snap
   - stability under random input and at 83 m/s
   - determinism and snapshots
   - walls never crossed
   - parking on an 8 % slope
   - signs
   - gearbox
   - surfaces
   - the cost of one car step (under 0.05 ms)
   - full steering versus the best partial input
2. `node dev/balance.mjs [trackId] [carId] [--build=stock|full-grip|full-drift|drift-tires|all]`: grip lap against drift and drift plus boost lap on every track. **Drift must be faster than grip** for every car. The pass balance is narrow, so rerun it after any layout change.
3. In the browser, use `DRIFTLINE.start({ trackId, carId, mode: 'arcade' | 'sim' })`, `await autopilot()`, `sim(s, p)` and `info()` (`slipDeg`, `kmh`). Compare `slipDeg` traces before and after.
4. Report the numbers: lap times and the clean-drift count. Do not report how it "feels". Only the user can judge feel.

## Porting to Godot (planned)

- Port the step as plain code in `_physics_process`, at a physics tick of 120 Hz, keeping the 4 substeps. Do not use `VehicleBody3D`: its tire model cannot reproduce the brush model and the combined-slip drift behaviour.
- Use a `RigidBody3D` with `custom_integrator`, or a plain transform you integrate yourself, plus ray casts for the wheels. New Godot 4.6+ projects use Jolt by default, so only rely on ray and shape queries, not on its vehicle.
- Keep `specs.js` as a Resource (`godot-resources`). Port `tests/physics.test.mjs` scenarios to headless tests so the feel is pinned before and after the port.
- Determinism: same DT, same order of operations, no frame-rate-dependent input smoothing inside the step.
