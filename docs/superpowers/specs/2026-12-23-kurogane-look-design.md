# Kurogane Pass: a living, realistic mountain road

Status: approved and built 2026-12-23.
Plan: `docs/superpowers/plans/2026-12-23-kurogane-look.md`.

## Intent

The pass has two tree shapes, four rocks and three wall panels repeated over 4.9 km, and its corners carry names
(Waterfall, Shrine bend, Rope bridge) of things that are not there. The user wants it "much livelier, with more
diversity and extreme beauty", cherry trees mixed with normal trees, falling leaves, and a realistic look, because
the next two projects are a general graphics improvement and better cars. So this work also builds the shared
materials that the graphics project can use on the other tracks.

## Decided with the user

- Cherry trees come **in sections**, not evenly and not everywhere.
- Leaves **fall and whirl**: petals under cherry trees, green leaves under others, some lie at the road's edge, and the
  car blows them up behind it.
- Places: shrine and lanterns, waterfall and creek, bamboo and tea house, village and rice fields.
- Life: wind in the trees, birds and fireflies, a view into the valley. Spectators and parked cars were not chosen.
- Realistic look. Shapes come from code, surfaces from **CC0 photo textures**. Ready-made models stay out.
- Ten textures were approved and downloaded (Poly Haven and ambientCG, 25 MB of originals).

## Approaches

| Way | Trade-off |
|---|---|
| All in code | Fits the old rule, no download, but bark, rock and ground look painted |
| **Shapes in code, photo surfaces (chosen)** | Realistic surfaces, every tree can differ, a few MB more to load |
| Ready-made tree models | Single trees look best, but they clash with the rest, load slowly and are hard to vary |

## The five sections

Distances are metres along the road. Sections blend into each other over about 80 m.

| Section | From - to | Trees and ground | Places |
|---|---|---|---|
| Cedar forest | 0 - 760 | tall dark cedars, ferns, moss, ground mist | stone lanterns from 300 on, shrine with red gates and steps at Shrine bend (561) |
| First blossom | 760 - 1980 | light broadleaf trees, single cherries, grass | bell tower (880), waterfall with a creek (1659) |
| Bamboo | 1980 - 2700 | dense bamboo on both sides, green light, bamboo litter | valley view at Hairpin 5 (2636) |
| Cherry tunnel | 2700 - 3990 | cherries on both sides, branches over the road, petal carpet, some maples and cedars between | rope bridge (3578), valley view at Hairpin 6 (3185) |
| Village | 3990 - finish | gardens, single cherries and persimmons, open slopes | tea house (4001), paper lanterns, houses, rice terraces with water (4634) |

## Look

- **Trees:** cedar, broadleaf, maple, cherry, bamboo. Trunk and branches are real geometry with photo bark; leaves are cards
  from photo leaves, blossoms are drawn in code. At least three shapes per species, and size, lean and tone vary per
  tree. Light shines through leaves when the sun stands behind them. No tree part may float in the air.
- **Ground:** photo forest floor under trees, photo grass in the open, petals below cherries.
- **Rock and walls:** photo rock with moss on the rock faces and outcrops, photo stone on masonry walls. Visible repeats are
  broken up by mixing two scales and a noise tone.
- **Falling leaves:** petals tumble slowly, green leaves fall faster; the kind follows the section. Few in the cedar forest,
  most in the cherry tunnel. Wind carries them. In rain fewer fall, and they fall faster and do not whirl. A car above
  about 30 km/h lifts leaves from the road's edge behind it, more with speed and drift.
- **Wind:** crowns, bamboo, bushes and grass sway; the strength follows the weather's wind (clear light, storm strong).
- **Water:** the waterfall and creek move, with spray at the foot. Rice terraces mirror the sky colour.
- **Night:** stone lanterns, paper lanterns, the tea house and the village glow warm. They are glowing surfaces and light
  pools painted on the ground, not new real lights, because each real light costs frame time everywhere.
- **Life:** bird flocks by day (morning to dusk, not in heavy rain), fireflies at night near bamboo, creek and rice fields (not in
  rain), a sea of mist in the valley, more and softer mountain ridges, and gaps in the tree row at the two views.

## Constraints

- Road, walls, `js/physics/*`, `track.heightAt` and puddles stay exactly as they are: records, ghosts, drift zones and online
  rooms stay valid.
- Everything that looks solid stands behind the wall line. Branches over the road hang at least 4.5 m high.
- Medium and Low: median and p95 at most 7 ms per frame at 1920x1080 on the RTX 4060, worst case storm at night, chase and
  cockpit. High: median at most 9 ms.
- Low gets fewer trees, leaves and no far detail, but the same sections and places.
- Shipped textures at most 6 MB together. A missing or late texture never stops the game: today's drawn texture stands in.
- Every texture is CC0 and listed in `textures/CREDITS.md`. No brands, no real place names, no readable real signs.
- All five times of day and five weathers must look right, dusk and clear first (the default).

## Non-goals

Other tracks (the graphics project), new sounds for waterfall or birds (can follow later), spectators, parked cars, road changes.

## Would count as a failure

- Leaves hide the road or the next corner while drifting.
- The game stutters or the first load gets much longer.
- The cherry tunnel looks like pink cotton balls, or the sections look the same when driving fast.

## Left to the builder

Exact counts, shapes, colours and the module split below the interfaces in the plan.
