# Garage: car customization with paint, wheels and performance parts

Date: 2026-12-17. Status: approach B and the sketched design were approved by the user in chat. The builder check is done. Waiting for the user to approve this document.

## Intent

The player builds their own version of each car: its look, with paint, livery and wheels, and its parts.
Parts change the sound and, lightly, how the car drives. Turbo and cold-air-intake sounds already exist
behind `DRIFTLINE.parts()` and wait for this feature. Inspiration: the garage of drift games like CarX.

## Decisions by the user

- **Approach B, light performance parts.** Parts change the driving in fixed stages, tested for balance.
  Rejected: A (look and sound only) and C (free sliders for steering angle, camber, springs and gearing).
- **The garage as sketched:**
  - It opens from the car selection (showroom) and has three tabs: **Paint**, **Wheels**, **Parts**.
  - **Paint:** 12 colours, livery on/off.
  - **Wheels:** 4 designs × 3 colours.
  - **Parts:** turbo, intake, suspension, tires.
  - Every change shows at once on the turntable. Engine parts play a short rev as a sound preview.
  - No money system: everything is free to choose.
  - Each car keeps its own build, saved.
- **Physics:** choosing B releases the physics freeze for this feature, but only as described under "Physics" below.

## Goals

- Picking a build is quick and fun: one screen, keyboard and gamepad, an instant visual change, and the sound preview for engine parts.
- Parts have a real but small effect. The trade-offs are readable, for example drift tires versus grip tires.
- The build is used everywhere the car appears: race, title background, showroom, result.
- Drift still beats grip on every track for every build.

## Non-goals and anti-goals

- No currency, unlocks, XP or shop.
- No free tuning sliders.
- No body kits. No new car models.
- No change to the car simulation step (`js/physics/car.js`, `tire.js`, `assists.js`, `drivetrain.js`, `walls.js`, `state.js`, `frame.js`).
- Anti-goals:
  - Any build where grip beats drift on a track.
  - Any build that spins out or feels broken in arcade mode.
  - Frame time over 7 ms on Medium.
  - A shader recompile when the look changes mid-session.
  - Real brands, part makers or names, in text or textures.
  - Losing existing saves or best times.

## Constraints

- Plain ES modules, three.js r170, no build step. All visuals in code.
- `DESIGNS[id].size` stays unchanged, because `group.scale` depends on it. The wheel size stays as it is.
- The UI language stays English, like the rest of the game.
- `CONTRACT.md` is updated for every interface below.

## Approaches considered

- **A) Look and sound only.** Rejected by the user: a turbo should push.
- **B) Light performance parts in fixed stages (chosen).**
- **C) Free tuning sliders.** Rejected: big, and it can break the balance.

## Design

### 1. The build (data)

New `js/car/build.js`, pure data and helpers:

```
Build = {
  paint: 0..11,                // index into PAINTS
  livery: boolean,
  wheel: 'stock' | 'six' | 'split' | 'mesh' | 'dish',  // 'stock' = the car's current rim
  wheelColor: 0..2,            // index into WHEEL_COLORS
  turbo: boolean,
  intake: 'stock' | 'cold-air',
  suspension: 'stock' | 'coilover',
  tires: 'street' | 'grip' | 'drift',
}
```

- `PAINTS`: 12 named colours, generic names only ("Pearl White", "Track Red", …).
  - Index 0 is each car's current colour as its default: Kaido `#e8e4da`, Brawler `#c2181b`.
  - The list has room for both defaults, so each car's default is a real entry.
- `WHEEL_COLORS`: 3 finishes, for example bronze, silver, black.
  - Each car's current rim colour stays reachable through `wheel: 'stock'`, which keeps the stock colour.
- **Wheel designs:** four parametric presets for `js/car/wheels.js`: spokes, split, dish, concave, lip.
  - `'stock'` is each car's current preset.
  - The other four are shared designs that fit both cars at the cars' own rim size.
- `defaultBuild(carId)` gives exactly today's look and performance.
- `cleanBuild(carId, raw)` repairs anything invalid to the default, field by field.
- `isStock(build)` is true when every performance field (turbo, intake, suspension, tires) is at its default.

### 2. Physics: tuned specs (the only physics change)

`js/physics/specs.js` exports `buildSpec(id, mods)`. It re-runs the existing `defineCar` on the car's raw
table with the part modifiers applied, and returns a frozen spec in the same shape as `CAR_SPECS[id]`.
Nothing else in `js/physics/*` changes. The car step reads the spec as today.

Part effects. Starting values; the builder tunes them inside these bounds with `dev/balance.mjs`:

| Part | Effect on the spec | Bounds |
|---|---|---|
| Turbo | `powerKw` up. Torque curve: less at low rpm (below 40 %, lag), more mid and top | Kaido +15–22 %, Brawler +8–14 % |
| Cold-air intake | `powerKw` up | +2–5 % |
| Coilover | `springFreq` ×1.10–1.20, `damping` ×1.05–1.15, `antiRoll` ×1.10–1.20, `cgHeight` −0.01 to −0.02 m | |
| Grip tires | `grip` front and rear ×1.03–1.06 | |
| Drift tires | front `grip` ×1.02–1.04, rear `grip` ×0.94–0.97 | |

- The trade-off has to be readable: grip tires corner faster, drift tires slide more easily.
- Turbo lag is felt below about 40 % rpm.
- **Coilover look:** the stance `drop` grows by 0.015 m, so the car sits visibly lower.

Proof:
- `dev/balance.mjs` gets a `build` option.
- Drift+boost must beat grip on every track for these builds, for both cars:
  - stock
  - "full grip": turbo, cold-air, coilover, grip tires
  - "full drift": turbo, cold-air, coilover, drift tires
  - "drift tires only"
- If one fails, the part values move inside their bounds. The track layout is **not** changed for this.

### 3. Records

- Best times are kept in two classes per track and mode: **stock** and **tuned**. `isStock(build)` decides the class.
- Old records count as stock. Save keys go from `track|mode` to `track|mode|stock` or `track|mode|tuned`, with migration on load. Nothing is lost.
- The HUD and the result screen show the record of the class being driven, labelled "Stock" or "Tuned".
- My call: two classes instead of one per exact build. One per build would split 48 builds per car into empty tables.

### 4. Save

- `save.garage = { kaido86: Build, brawlerV8: Build }`, cleaned with `cleanBuild` on load.
- A missing or broken entry gives `defaultBuild`.
- Saving happens on every change in the garage.

### 5. Look on the car (`carView`, showroom, `paint.js`, `wheels.js`)

- `createCarView(scene, spec, { build })` replaces `{ color }`. The old `color` option still works.
- New `carView.setLook(build)`:
  - redraws the paint texture (colour and livery on or off)
  - rebuilds the wheel geometry for the chosen design and colour
  - applies the coilover drop
- Only textures, geometry and material colours change, never material types, defines or the light count, so nothing recompiles. Old textures and geometries are disposed.
- The showroom uses the same look: `showroom.show(carId, build)`, and `showroom.setLook(build)` for instant previews.
- The physics spec of the race car comes from `buildSpec(carId, build)`, so the coilover's lower `cgHeight` and the visual drop agree.

### 6. Sound

- `audio.startEngine(spec, parts)`: parts from the build (turbo, intake). Today's `setParts` stays for the debug hook.
- **Garage preview:** `audio.preview(spec, parts)` plays one short rev blip from idle to about 70 % and back, about 1.2 s, through the engine voice, at a volume that suits a menu. It is triggered when an engine part changes. It stops at once when the garage closes or a new preview starts. The car sounds it does not need (tires, wind) stay silent.

### 7. Garage screen (`js/ui/menu.js` and the showroom)

- **Entry:** on the car selection screen a new button "Garage", key **G**, gamepad **Y**, opens the garage for the shown car. **Esc** or gamepad **B** goes back to the car selection.
- **Layout:**
  - The turntable stays in the middle.
  - Left: three tabs (Paint, Wheels, Parts), switched with Q/E or the bumpers.
  - Each tab is a short list. Up/down picks a row, left/right changes its value, so there is no extra confirm step.
  - Mouse: click a tab, click a row's arrows.
- **Rows:**
  - Paint: "Colour" (12 swatches), "Livery" (On/Off)
  - Wheels: "Design" (Stock and the four designs), "Finish" (3 colours; hidden for Stock)
  - Parts: "Turbo" (Off/On), "Intake" (Stock/Cold air), "Suspension" (Stock/Coilover), "Tires" (Street/Grip/Drift)
- **Stats panel:**
  - Bars for Power (kW), Grip, Drift ease, Weight.
  - Shows the difference to stock: "+18 kW".
  - Shows the record class: "Stock" or "Tuned".
- A "Reset to stock" row at the bottom of each tab.
- Text, focus and contrast follow the existing menu styles.

### 8. Everywhere else

- `main.js`:
  - builds the race car from `buildSpec(carId, save.garage[carId])`
  - gives the view `setLook(build)` and the engine the parts
  - picks the record class
- Title background and result use the build too.
- `DRIFTLINE.parts()` stays as a debug override.
- New debug hook: `DRIFTLINE.build(carId?, patch?)`, which reads or changes a build like the garage does.

## Proof

- `npm test` green, with new tests:
  - build cleaning and defaults
  - `buildSpec`:
    - the stock build is equal to `CAR_SPECS`
    - every part moves the named fields within their bounds
    - the result is frozen
    - no NaN
  - save migration of old records into the stock class
  - the record class switches with `isStock`
  - `setLook` keeps the same material programs (no new program after a change)
  - wheel geometry and paint textures are disposed on change
  - audio preview stops on close
- `node dev/balance.mjs` with the four builds per car on every track: drift+boost faster than grip. Report the table.
- Browser:
  - the garage opens and closes with keyboard and gamepad
  - every row changes the turntable at once
  - a full race with a tuned build
  - no console errors, no frame over budget on Medium
- Report the numbers. Feel and look are for the user to judge.

## Left to the builder

- Exact colours, names, wheel preset parameters and stat bar formulas.
- Exact part values inside the bounds, set by the balance runs.
- Exact garage layout details inside the existing menu style.

## Calls made after the builder check (coordinator's calls, user may correct)

1. **What "drift beats grip" compares.** It compares runs **within one build**: drift+boost with build X must beat grip driving with the same build X. The game's promise is "drifting is the fast way to drive this car". It is not "every build is equally fast"; the stock and tuned record classes cover that.
   - The existing 0.5 s margin of `tests/integration.test.mjs` applies to every checked build.
   - Mode: arcade, as the balance tool runs today.
   - `npm test` gets one tuned case, "full grip" on the track with the smallest margin. The four-build table runs in `dev/balance.mjs`.
2. **If no value inside the bounds passes.** The offending part is weakened step by step down to the low end of its bounds. Grip tires go first, the turbo second. If a build still fails at the low end, the work **stops and the user is asked**, with the numbers. The bounds are not widened and the track is not changed without the user's yes. The design's "parts, not tracks" rule wins over the general CLAUDE.md rule here, because the tracks are already balanced for the stock cars.
3. **What "Livery: Off" removes.**
   - **Off** is a clean car in one colour: no stickers or sticker meshes, no pinstripe, no flank graphics.
   - **Kept on both cars:** panel gaps, vents, lamps and trim.
   - **Kaido:** the black lower body stays as body style.
   - **Brawler:** the black-and-white flank livery and the sticker atlas go.
   - Sticker meshes are hidden with `visible`, which compiles nothing. The paint texture is redrawn without the livery layer.
4. **Wheel designs.** Ids are `'stock' | 'six' | 'split' | 'mesh' | 'dish'`. Each is a preset of the wheels.js parameters (spokes, split, dish, concave, lip width).
5. **Default colour.** Each car has its own default paint index in `PAINTS` (`DEFAULT_PAINT[carId]`), pointing at its current colour.
