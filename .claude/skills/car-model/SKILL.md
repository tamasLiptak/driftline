---
name: car-model
description: >
  Use when a DRIFTLINE car should look better, different or more realistic: body shape, proportions,
  panel gaps, headlights, tail lamps, paint, livery, rims, stance, wings or bumpers, when a new car is
  added, or when the user says a car looks flat, boxy, toy-like, plastic or generated. Also for a
  visual defect on a car (a gap, a floating or clipping part, a wrong reflection).
---

# Car models (DRIFTLINE)

A car change is judged by pictures from fixed cameras, against a reference, one part at a time.
Pictures from a new angle each time, judged from memory, hide mistakes and show progress that is not there.

**Not this skill:** how a car drives (`vehicle-physics`), scene light, sky and post effects
(`threejs-materials-lighting`), the steering hands (`hands.js`).

## The round

Work through these steps for every part. A part is one row of the table "What to build".

1. **Reference.** Look in `dev/photos/reference/<carId>/` and at pictures the user sent in the chat.
   - Pictures exist: open them. Write three to five sentences on what makes this part look right there:
     proportions in numbers ("lamp height is a fifth of the nose height"), layers from front to back, where
     it is dark, where it shines.
   - No pictures, and the task is a look: ask the user for a front, a side and a rear picture plus one
     detail, and stop until they answer.
   - No pictures, and the task is a defect visible in our own pictures: go on without.
2. **Before.** `node dev/photos.mjs <carId> --label=before` (dev server must run, takes about 25 s per car).
3. **Change one part** of one car.
4. **After.** `node dev/photos.mjs <carId> --label=after --before=before`. It prints how much of each picture
   changed; the same code gives 0.00 %. A view that should not show the part but changed means a side effect: find
   it first. A small part changes little (a notch in a splitter: 0.2 % of one view), so always look at the sheet too.
5. **Judge.** Open all four `_vs_before` sheets (whole and close, day and dusk). Fill in the judgement below.
   Any "no" sends you back to step 3. After three tries on the same "no", show the user the state and say
   what does not work.
6. **Prove.** Tests, meshes, frame time (see "Proof").
7. **Show.** Send the user the close day sheet with the judgement, in one or two sentences, and ask for their
   yes. The next part starts after the yes.

The judgement has these lines, each with yes or no and what is seen in which picture:

```
Part, car:
Reads at a glance in the whole view:   (no = too small or too little contrast)
Matches the reference:                 (name the biggest difference that is left)
Has depth in the close view:           (edges, layers, shadow, not a flat picture)
Right by day and at dusk:              (lamps on at dusk, not glowing by day)
Holds on white and on dark paint:      (--label=white --paint=0 --no-livery, --label=black --paint=2 --no-livery)
Nothing else changed:                  (the percentages of the other views)
```

## Where things are

Units are metres. y = 0 ground, z = 0 midway between the axles, +z forward, +x left. `s` is the distance along
the plan outline: 0 at the middle of the nose, `body.outline.length` at the middle of the tail.

| Part | File | Entry |
|---|---|---|
| Body shape, cabin, roof, arches | `js/car/designs.js` | `DESIGNS[id]`: `outline` from above, `topY` bonnet and belt line, `side`/`front`/`rear` how far the skin sits inside the outline at a height, `relief` raised areas, `cabin` |
| How shapes become a mesh | `js/car/shell.js` | `body.patch(corners, off)` lies on the skin, `body.sweep(s0, s1, section)` runs along it (lips, skirts), `roundBox`, `Bucket` |
| Lamps with depth | `js/car/lamps.js` | `headLamp`, `tailLamp` (Raijin), `squareLamp`, `lensCell` (Kaido), `bowlLamp`, `lightLoop`, `reflector` (Brawler); the openings are `DESIGNS[id].cuts`, `Body.rim` closes the skin around them, `body.loft(cut, rows)` builds walls and covers |
| Intakes, plate recess, diffuser | `js/car/bodyParts.js` | `recess(kit, cut, …)` behind a `cuts` opening. `centre: true` runs an opening across the centre line: its points start and end at s = 0 (nose) or s = L (tail) |
| Grilles, cowl, bonnet scoop, fuel cap, mirrors, wings, pipes | `js/car/bodyKaido.js`, `bodyBrawler.js`, `bodyRaijin.js` | one build function per car, listed in `BUILD` of `model.js`; shared builders (`cowl`, `scoop`, `pressed`, `mirrorPlate`, `screenWipers`) in `js/car/bodyParts.js`; `kit.patch(bucket, art, corners, off)` |
| Materials of the outside | `js/car/model.js` | `mats` in `buildModel` |
| Engine bay, engines | `js/car/engineBay.js`, `js/car/engines/<car>.js` | `ENGINES[id]`: `build`, `accent`, `wideCore`, `slam`; pipes, turbo and heat shields for all engines in `engines/parts.js` |
| Panel gaps, vents, livery, lamp pictures | `js/car/paint.js` | `drawPaint` (one map per car), `ART` |
| Metallic paint, opening under the glass | `js/car/carPaint.js` | `createCarPaint`, used by cars with a `reliefTexture` (all three: needs `GAPS[id]` in `paint.js`); `userData.setColor`, `userData.open(box)` |
| Dash, console, doors, steering wheel | `js/car/cockpit.js`, `cockpitGt.js`, `cockpitRetro.js`, `cockpitMuscle.js` | `STYLE[id].cabin`: `gt` (Raijin), `retro` (Kaido), `muscle` (Brawler). Shared vents, pedals, boots, door skins: `cockpitParts.js` |
| Seats, bench, shelf, belts | `js/car/seats.js`, `interior()` in `model.js` | `sportCabin` with a look from `LOOKS` (`sport`, `retro`, `muscle`), chosen in `CABIN[id].seats`; needs `DESIGNS[id].floor` and `consoleH` |
| Solids from a formula | `js/car/solids.js` | `proSweep` (rings that are roughly convex), `loftRings` (hollow rings such as seat padding), `proGrid` |
| Rims, tires, brakes | `js/car/wheels.js` | `STYLE[id]` (`forged`, `brake: 'sport'`), `WHEEL_PRESETS` (shared by all cars), `rimGeometry` |
| Ride height, wheel offset, camber | `js/car/stance.js` | `STANCE[id]` |
| Switching lamps, garage look, light sources | `js/car/carView.js` | `LAMPS[id]`, `update` (brake), `setHeadlights`, `setLook` |
| Paint colours | `js/car/build.js` | `PAINTS`: saves store the index, new ones go at the end |
| Garage body parts (wing, front, bonnet, exhaust) | `js/car/build.js`, `js/car/body<Car>.js` | `BODY_PARTS[slot][carId]` (three ids, `stock` first), `BODY_NAMES`. In `BUILD[id]` read `k.parts`; shared builders `proWing`, `frontLip`, `splitter`; the build function returns the tips for the exhaust flames. Photo a variant with `node dev/photos.mjs <id> --parts=wing:race,front:splitter` |

Paint map scale: 2.7 to 3.1 mm per pixel along the flank, 1.8 mm up and down. Details under 6 mm vanish there:
build them as geometry.

## What to build

The order is the order of gain. The chase camera sees the tail, the garage and the photos the nose.

| Part | Looks generated | Looks real |
|---|---|---|
| Headlights | A picture on the skin: chrome rings without depth | A recess 40 to 80 mm deep with a dark housing, a bowl and a lens as geometry, a clear cover flush with the skin, a thin dark seam around it |
| Tail lamps | Flat red circles, evenly bright | A lens with a rim that stands out, a darker ring, a bright core; brake light clearly brighter than tail light |
| Panel gaps | A thin line, lost on dark paint | A dark groove with soft shading on both sides and a light catch on the lower edge; doors, bonnet, boot and fuel flap are closed loops, bumper gaps run on until they meet an arch or another gap |
| Shading in the paint map | Same colour everywhere | Darker under the belt line edge, below bumpers, around arches and behind the mirrors; soft, at most 35 % black |
| Paint | Smooth plastic with one reflection | Base colour with a fine metallic sparkle under a clear coat; solid colours (white, red) without sparkle |
| Lips, skirts, vents | Blades floating in front of the body, open in the middle | Touch the body, have thickness (8 mm or more) and an end, run through the centre line |
| Rims | Flat spokes, one colour, empty behind | Spokes with a machined face and dark sides, wheel nuts, a disc with a hat, a caliper that fills the gap |
| Glass | Black film | Dark edge band, lighter centre, the seats visible |

Proportions that make a coupe believable (our three cars hold them): wheelbase about 4 wheel diameters, height
about 2.1 wheel diameters, cabin above the belt line about 30 % of the height, rear overhang longer than the front
one. The tire fills its arch with 20 to 40 mm of air.

Example: the Raijin's lamps. An opening in `cuts` (below the shoulder, the centre must see the whole edge), a housing
that runs from bright to dark metal, turned bowls and domes, a `lens` cover that is a thin mirror film. The `glass`
bucket is the dark window film and would blacken a lamp. Everything that lights up sits in `head` or `tail` with its
own glow picture, so brake light, `setHeadlights`, ghosts and remote cars work without a change. All three
cars have lamps of this kind; a new car gets `cuts` and the lamp function closest to its shape.

## Fixed limits

- `js/physics/*`, `DESIGNS[id].size` and the wheel radius of existing cars stay as they are: the body is scaled to
  the physics box, and the driving feel is approved.
- Everything is made in code. The reference gives proportion, depth and mood. Badge, grille emblem, model name,
  lettering and the exact outline of a real car stay out, and reference pictures are never committed
  (`dev/photos/` is ignored by git).
- One car is about 60 to 65 meshes and 170k to 230k triangles with its full cabin. A room or a ghost puts more cars on screen, so new parts go into
  an existing bucket. A new bucket is a new draw call per car: only for a material that does not exist yet.
- No `transmission` on any material (it renders the scene a second time). No new light sources per car.
- New colour or livery must repaint in place (`setPaint`): draw baked shading inside `drawPaint`, after the base
  colour and before the gaps.
- The paint mesh is drawn a second time from the inside as cockpit lining. Stickers stay in the `sticker` bucket.
- Body parts: `stock` must build exactly today's car (the photo round against the stock label shows 0.00 %). A part goes
  into an existing bucket, never a new mesh; `model.setParts` swaps geometry only. Flames only point along -z, so pipes
  end at the tail. A splitter or lip stays in front of the front wheels: keep `half` (distance along the outline) small.

## Common mistakes

| Seen | Cause and fix |
|---|---|
| Lip or splitter has a notch at the centre of the nose | `sweep(0, s1, …, { taper })` mirrored: the taper also narrows the inner end. Sweep from `-s1` to `s1` without mirroring, as the Raijin does |
| Amber markers and reversing lamps look like glued paper, or vanish on white paint | `patch` without a rim: put a `trim` patch 10 mm larger beneath it |
| Part flickers with the paint | Less than 2 mm above the skin. Order the layers: 2, 4, 6, 8 mm |
| Part shows on one side only or is inside out | `Bucket.add(geometry, true)` mirrors to the right; the left half is built at +x |
| Livery text is mirrored | The paint map is shared by both sides. Text goes into `ATLAS_DECALS` through `decal()` |
| Lamps glow by day | `emissiveMap` is the same bright picture as `map`: give the lit part its own map |
| Padding or a boot looks torn, with black triangles | `proSweep` turns each triangle away from the middle of its ring, which is wrong for hollow rings: use `loftRings` |
| Body colour shows through the windows instead of the cabin | The skin runs under the glass. The player's car leaves it out with `paint.userData.open(seat.open)`. Remote cars have no dash, so their skin stays closed |
| Rim change shows on the other cars | `WHEEL_PRESETS` are shared. Only `STYLE[id]` belongs to one car |

## Proof

1. `npm test`. `tests/look.test.mjs` pins the garage behaviour, `tests/stance.test.mjs` the tire inside the arch.
2. The mesh and triangle count printed by `dev/photos.mjs`, before and after.
   `tests/lamps.test.mjs` counts the open edges of the skin: a crack beside an opening fails it.
3. Frame time before and after in the same visible browser window at 1920x1080:
   `dev/view.html?car=<carId>`, then `await VIEW.frames(300)`. Budget: median and p95 at most 7 ms on the RTX 4060.
   Report the difference. A hidden window gives wrong numbers.
4. In the game: garage with another paint, livery off and another rim, then the cockpit view.

A new car needs an entry for its id in every file that `grep -rl raijinGt js tests dev` lists. Its design note
goes to `docs/superpowers/specs/`, like `2026-12-19-raijin-gt-design.md`, and it needs the user's yes first.
