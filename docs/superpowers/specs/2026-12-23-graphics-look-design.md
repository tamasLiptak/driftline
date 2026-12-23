# Graphics: real light, reflections, smoke and a garage hall

Status: approved 2026-12-23, textures downloaded, being built.
Plan: `docs/superpowers/plans/2026-12-23-graphics-look.md`.

## Intent

Kurogane Pass has realistic trees and rock now, but the picture around them is older: the car mirrors a fixed painted sky,
only the nearest 34 to 46 m cast shadows, headlights barely light the road, smoke is cut hard where it meets the car,
speed blur is a radial smear, the asphalt is drawn noise, and the garage is a black void. The user wants the whole game to
look more realistic, with a film touch. The cars themselves are the next project.

## Decided with the user

- **Redline Circuit and Proving Ground go to the archive.** They are not deleted, just not loaded and not offered. Kurogane
  Pass is the only track in the game for now.
- **Look:** real with a film touch. Natural colours and true light, plus some glow, sun shafts and depth.
- **Effects:** surroundings in the paint; light and shadow; smoke and speed; the garage as a hall. All four.
- **New tier Ultra.** High stays as fluid as today, Low and Medium stay as fast as today. Ultra gets the costly effects, with a
  target of 80 frames per second or more on the RTX 4060 (a target, not measured yet).
- **It has to last.** "Truly astonishing for its cost": the car project comes next and must not need another graphics round. So light,
  shadow and reflection work for any car and any later track, and are not tuned to one picture.
- **Time and weather stay fixed during a run**, so shadows of the whole mountain can be prepared while loading.
- **Night:** really dark, with strong light. Headlights cut into the forest and throw moving shadows of rails and trees; lanterns
  and the village are warm islands.
- **Headlight colour per car:** Kaido 86 warm yellowish halogen, Raijin GT clear white, Brawler V8 between.
- **Smoke:** dense, white, large clouds that hang for a while, as at a drift show. Car and corner stay visible.
- **Garage:** a tuner workshop at night with some coloured light.
- **Showpieces that get the most polish:** clear sunset, misty morning, night in the rain, clear noon.
- Photo mode: later (in `TODO.md`).
- From before: shapes from code, CC0 photo textures allowed, no ready-made models, no real brands.

## Approaches

| Way | Trade-off |
|---|---|
| Only stronger colours and bloom | Quick, but the picture stays flat; the causes above remain |
| **Real light data in the existing renderer (chosen)** | Shadows, shafts and reflections come from the scene itself. More work, every effect must earn its frame time |
| Move to another engine or renderer (WebGPU, Godot) | Highest ceiling, but the whole game would have to be ported first |

## What changes

### Archive
- Title, menu, online rooms and saved setup know only the active tracks. A saved or shared setup that names an archived track
  falls back to Kurogane Pass; an online room for one is refused with the existing error.
- Records, ghosts and drift zone grades of the archived tracks stay in the player's browser.
- The layouts, their code and their tests stay, because the tests prove the driving feel. Bringing a track back is moving one line.

### Light and shadow
- **Shadows everywhere.** The sun does not move during a run, so the shadow of the whole mountain is drawn once while the
  track loads and read every frame. The moving shadow map near the car stays as it is and fades into it.
- **Sun shafts and light in the air.** Light is gathered along the view through haze and mist, using those shadows, so beams
  fall between the trees. Headlight cones show in mist, rain and at night.
- **Headlights** get a real beam: bright centre, cut-off edge, longer reach, without blinding white or red spots when the
  car stands close to a wall. (Seen today once: a big red glare in the cockpit after a crash into red tyres at night. The cause
  is not proven; the first step is to reproduce it.)
- **Headlight shadows** on High and Ultra: rails, posts, trunks and other cars throw shadows that sweep past while driving.
- **Night:** less even blue light, so the forest is dark and the lamps matter. The road stays readable in the beam and lines and
  reflectors shine back.
- **Film touch:** a soft glare and faint lens ghosts when looking into the sun or into strong lamps, never over the road ahead
  as a white wall. New tone curve and colours, judged on pictures of all 25 times and weathers.

### Surroundings in the paint
- Paint, chrome, glass and rims mirror trees, rock, sky, street lamps and lanterns passing by. Rough parts mirror blurred.
- The player's car only. Other players' cars and ghosts keep the fixed sky.

### Road
- Photo asphalt: a worn grey one, and a cracked one for old stretches. Lines, patches, rubber, wetness and puddles stay.
- **Tire marks:** a drift leaves light marks on the asphalt that fade after about a minute.

### Smoke and speed
- Tyre smoke is denser and softer, does not cut through car and ground, and takes the colour of headlights, tail lights and
  street lamps. It never hides the player's own car more than today.
- **Real motion blur:** what moves on the screen blurs, the own car and the cockpit stay sharp. It replaces the radial blur.
  A switch "Motion blur" in Settings turns it off. The nitro distortion stays.

### Garage hall
- The car stands in a tuner workshop at night, with a little coloured light: concrete floor with a soft mirror image, plastered walls, a roller door, light tubes, a lift, tool
  cabinets, tyre racks, a workbench. The paint mirrors that hall. Camera moves, part close-ups and menus stay as they are, and
  the side behind the menu stays calm and dark enough to read.

### Who gets what

| | Low | Medium | High | Ultra |
|---|---|---|---|---|
| Far shadows | small map | small map | large map | large map |
| Surroundings in the paint | no | small, slow refresh | yes | sharp, fast refresh |
| Light in the air | no | no | coarse | fine |
| Beam, asphalt, colours, hall | yes | yes | yes | yes |
| Headlight shadows | no | no | yes | yes, finer |
| Soft lit smoke | as today, lit | yes | yes | yes, finer |
| Motion blur | no | few samples | yes | more samples |
| Lens glare | no | yes | yes | yes |
| Trees, leaves, contact shadow, wet mirror | as today | as today | as today | denser, farther, finer |

If an effect does not fit into Medium's time, it moves up to High instead of making Medium slower.

## Constraints

- `js/physics/*`, track layouts, `track.heightAt`, walls and puddles stay exactly as they are.
- Frame time at 1920x1080 on the RTX 4060, worst case storm at night, chase and cockpit: Low and Medium at most 0.3 ms over the
  baseline measured before the work; High median at most 9 ms; Ultra median at most 12 ms.
- No frame longer than 20 ms that comes from an effect refreshing something.
- Shipped textures at most 5 MB together (2.6 MB today). Each has a drawn stand-in and is listed in `textures/CREDITS.md`.
- Racing starts at most 1 s later than today when the track is loaded.
- It runs on Windows and on a Mac (WebGL2 only, at most 16 textures per material). Without an extension an effect switches
  itself off.

## Textures (Poly Haven, CC0, 1K JPG, 7.7 MB together; approved and downloaded 2026-12-23)

| Asset | Files | For |
|---|---|---|
| `asphalt_04` | colour, normal, roughness (2.4 MB) | the road |
| `asphalt_02` | colour, normal (2.0 MB) | old, cracked stretches |
| `concrete_floor_worn_001` | colour, normal, roughness (0.4 MB) | hall floor |
| `painted_plaster_wall` | colour, normal (1.6 MB) | hall walls |
| `painted_metal_shutter` | colour, normal (1.4 MB) | roller door, cabinets |

## Non-goals

Photo mode (later), Better car bodies and cabins (next project), new tracks, new sounds, changes to the menus beyond the new tier and the blur switch,
sun and shadows moving during a run.

## Would count as a failure

- The road ahead is harder to read than today: too dark, too much glare, too much smoke or blur.
- Medium or Low get slower, or the game stutters.
- It looks like a filter over the old picture.

## Left to the builder

Sample counts, map sizes, exact colours, the furniture of the hall, and the split below the interfaces in the plan.
