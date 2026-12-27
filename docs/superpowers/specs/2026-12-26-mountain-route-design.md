# Mountain route on Akagane Expressway

Wished and decided by the user on 2026-12-26, against a map that repeats itself. Builds on `2026-12-25-akagane-expressway-design.md` and
`2026-12-25-living-expressway-design.md`. Status: approved 2026-12-26. Stage 1 (road)
was built and driven. The user then asked for far more height, so that one sees almost the whole map from the fuel station, and for exits and merges that look
real. Rebuilt: 8.0 km with hairpins (radii from 58 m), at most 9.7 % steep, pass at 304 m, lookout road 1.8 km up to 444 m (it leaves the pass road on the left, behind the rest area). After the second drive the rest area moved to the right, on a road of its own (735 m, about 8 m below the pass road): pumps, shop, hotel, bays that slope toward the valley, a deck; wire ropes in place of steel rails wherever one is to look at the city. Every exit has a
lane that opens, runs beside the road and parts at a painted nose; every merge the same the other way round. Stage 1 approved 2026-12-26. Stage 2 (life) built: traffic of its own on the route, some of the ring turn off, all merge back; roadworks, breakdowns and accidents at 277 places there, one lane of three closed; approved 2026-12-26. Then the summit got a new way up and a way down of its own, see "Summit road". The numbers below are the first plan.

## Decided by the user

| Question | Answer |
|---|---|
| What | a second route that leaves the ring and comes back to it |
| Landscape | mountains and valleys |
| Length | about 6 km |
| Driving | curvier and narrower than the ring, 2 to 3 lanes, long drift curves, more up and down |
| Choice | one simply drives there: signs above the road; who does nothing stays on the ring; the chain goes on |
| Lookout | at the pass a rest area, from there one drives up to a viewpoint from which the WHOLE map is seen |
| Mountains | must be astonishing; taken from real life: Alps and foothills in Austria, mountains in Japan |

## Course (rough draft, checked by numbers only)

Leaves on the left after the long tunnel (ring km 4.5), joins from the left after the short tunnel (ring km 8.5). 5.9 km, radii 110 to 200 m, at least
250 m from the ring between both ends. The other carriageway lies on the inner side of the ring, so nothing is crossed.

| Part | Site |
|---|---|
| 1 | Junction: own lane, big signs, the first houses of the city step aside |
| 2 | High valley bridge over forest and river |
| 3 | Reservoir with dam, road along the water |
| 4 | Mountain tunnel, narrow, old yellow lamps |
| 5 | Pass, about 100 m: rest area with shop and pumps (switch the car), side road up to the lookout |
| 6 | Forest curves down to the sea |

First draft of the corners [x, z, radius, height]: 2215 1213 170 9 · 2090 1790 150 26 · 1700 1880 130 38 · 1650 2300 120 52 · 1190 2380 140 60 ·
1060 1930 110 58 · 600 1900 130 66 · 450 2330 110 72 · -40 2370 130 70 · -190 1890 120 58 · -600 1960 120 46 · -800 1560 130 34 ·
-985 1330 150 26 · -960 980 200 21; from 2420 1239 to -888 740. The heights at the pass go up to about 100 for the lookout.

## Lookout

- A round place on a summit near x 200, z 2150, eye at about 130 m (140 m over the sea). Checked: from there the ground hides none of about 80 % of the
  ring outside the tunnels; houses not counted yet; single hills in the way get lower.
- One drives to the edge: low railing, wooden deck, telescopes, benches.
- The bridge is 3 km away. Today road pieces end at 1500 m and the coast at 1750 m, and haze hides the rest at dusk and night. Needed: a simple far
  picture of the whole map (road with lamps and moving lights, city, bridge, stations) and clearer air with height.
- Fog bank in the morning: a sea of clouds from above. Storm: little to see, lightning over the city.

## Summit road (decided by the user on 2026-12-26, after stage 2)

The old way up was a T-junction that was hard to notice, and one had to turn round at the top.

| Question | Answer |
|---|---|
| Way up | an exit lane on the left behind the rest area, big signs over the road from 500 m before, a lit gate |
| Way down | a road of its own round the back of the mountain, joins the mountain route further down; mixed: fast sweeps over alpine meadows at the top, tight hairpins in the forest below |
| Traffic | very little, now and then a single car; no roadworks or accidents |
| Nature on the way down | waterfall with a red bridge in a gorge (more water after rain); old cedar forest whose trees form a tunnel, shafts of light, moss, fern, small shrine; meadows with huts and a clear lake that mirrors the mountains; deer in the early morning, fireflies by the stream on warm nights, birds that fly up |
| Specials at the summit | sea of clouds (early morning and in fog, only towers and mountains look out); observatory (dome opens on clear nights, Milky Way, shooting stars); hot-air balloons (fine mornings); thunderstorm at eye level (shreds of cloud over the place, lightning into mountains and city) |

Built: the roads (6.35 km: 2.4 km up, the place at 444 m, 3.9 km down, at most 9.7 % steep, tightest radius 31 m), signs, gate, lamps, traffic. Corners in
`js/track/trackDefs.js` are named after the nature there (Lake bend, Cedar hairpin, Gorge bend, Red bridge). Approved 2026-12-26.

Wish after the drive: far more going on along this road, and fuel stations that fit the place. Built, waits for the drive: two stations (Kumoi, a stone
lodge just below the summit; Mizukagami, a thatched farmhouse by the lake); all nature of the table above; on the way up rocks, firs, dwarf pines, tall grass, snow
poles, benches and a ropeway over the road; on the summit a wooden deck with telescopes, a kiosk, parked cars, people, paragliders. No sound of its own yet
(waterfall, stream: ask first). Approved 2026-12-26. The four specials are built (heights.js, cloudSea.js, balloons.js), approved 2026-12-26. Stage 3 (the mountains themselves: range.js, alps.js, higher far ranges) approved 2026-12-26. Stages 4 and 5 (rest of the sites, mood) are built, wait for the drive: a gallery open to the valley in place of the narrow tunnel, a lattice wall, two rock cuttings with cables, huts that shine at night (cuts.js, passSites.js); valley mist, shreds on the walls after rain, mist and drops in the wet forest (wisps.js). Then the user wished for much more (2026-12-26: "alles erstaunlicher machen", "viel zu wenig detail noch") and said yes to five points: 1 growth right beside the road, a face for each stretch (passNature.js), 2 the great bridge with pylons and a gorge, two waterfalls (passBridge.js), 5 real trees on the slopes instead of the closed sheet: built, wait for the drive. Still to build: 3 a mountain village on the way down (wooden houses, hot springs, lanterns, rice terraces), 4 a red mountain railway over a stone viaduct. New sounds (waterfall, stream) still need the user's yes. A run starts at the foot of the route (`TrackDef.spawn`, wished 2026-12-26).

## Mountains

One mountain range, not two styles side by side: what grows and shows depends on height, steepness and side of the slope, as in nature.
The game is lower than real mountains, so the belts lie closer together than in reality.

| Belt | Look | Taken from |
|---|---|---|
| Valley | steep V-shaped valley, straight dark cedars, bamboo at the edge, river in a wide bed of pale gravel, mist | Japan: rapid uplift and heavy rain cut V-shaped valleys |
| Lower slopes | round forested foothills, beech, maple and fir mixed, meadows with a few wooden barns | Austrian foothills |
| Upper slopes | spruce, then larch, thinning out; dwarf pine in patches; scree fans below the walls | Limestone Alps: spruce to the forest edge, dwarf pine and grass above |
| Walls and crests | pale limestone in tilted layers, cracks, ledges with grass, snow left in the gullies | Limestone Alps |
| Far away | snow-capped ranges, one behind the other, each paler and bluer; the great volcano to the side | both |

What makes it astonishing:
- **Form:** crests and gullies that branch like those that water cuts, big walls 600 to 1000 m high within 1.5 to 4 km south of the road, so that one looks
  up at them. No soft bumps.
- **Light:** the crests glow red at sunrise and sunset while the valley is already in shade; the shade climbs with the sun. Shade of the mountains themselves.
- **Air:** depth by haze, shreds of cloud on the walls after rain, valley mist in the morning.
- **Water:** turquoise lake that mirrors the walls, a high waterfall, streams beside the road after rain.
- **At the road:** rock cuttings with nets, slopes held by concrete grids as in Japan, moss, tunnel mouths of stone, snow poles, guard rails.
- **Snow** lies only on the high parts; the road never has snow.

Shapes are generated in code. No real mountain, road, name or sign is copied.

## Technique and limits

- The track core knows one line only. It gets a second line with a junction and a merge; ring distances stay as they are. `js/physics/*` is not touched.
  Kurogane Pass and Hagane Harbor stay the same to the bit (records, ghosts).
- The mountains are computed once while loading; loading time today 7.4 s in all, `buildTrack` 1.2 s: measure in stage 1, keep the growth small.
- Nothing is compiled or built while driving. What belongs to the other route is not drawn.
- Frame times as before (1920x1080, RTX 4060): Low and Medium 7 ms, High 9 ms, Ultra 12 ms; the lookout is measured on its own.
- Rooms: the route is open there too, without traffic and events, as on the ring.

## Order of work (the user drives and judges after each)

1. **Road:** junction, merge, whole route and the road to the lookout, still plain. The user judges curves, width, climb.
2. **Life:** traffic on both ways, roadworks, breakdowns, accidents.
   Then the summit road with its stations and nature (above).
3. **Mountains:** form, rock, belts of forest, light on the crests, haze. The user judges the mountains alone, before anything is placed in them.
4. **Sites:** valley bridge, lake, tunnel, rest area, lookout with the far picture of the map, specials at the summit.
5. **Mood:** mist, cloud shreds, waterfall, wet forest road, sounds, lights at night.
6. **Finish:** frame times, memory, all tests, one review.

Built 2026-12-26 on top of stages 4 and 5: dense roadside, great bridge with two waterfalls, mountain village with hot spring, terraces of rice, railway viaduct with a red train (route m 5770 to 6240).

## Rebuild toward the level of Kurogane Pass (plan approved by the user on 2026-12-26, downloads of CC0 photos allowed)

Four points: mountains with worked-out erosion and photo surfaces; the way down laid anew (curves, narrow rock, cliff edge); a roadside like on the pass (no concrete strip, old walls, grass, old tarmac); real conifers.
Sample stretch first: route `lookout` m 2560 to 4884, built 2026-12-27, waits for the drive. After the user's yes the same for the rest of the mountain route (about 14 km), then the finish stage.
After driving the sample (2026-12-27) the user asked for the highest quality on the whole map, far things as good as near ones, sounds and photos may be downloaded (CC0).
Built 2026-12-27, waits for the drive: old road edge on the whole mountain route (`wild` on `mountain` and `lookout`), broken rock at the road (rockwork.js), new falls with recorded sound (cascade.js),
the gorge before the great bridge, far view (sea, horizon, foot of the volcano, clear mountains behind the city), forest with depth, tunnel fronts, bridge decks, hedges of the stations, grass at the summit and at the lower end.
A run starts at the foot of the mountain route again.
The whole reworked map approved by the user on 2026-12-27. Finish stage the same day: the track and its world are built in steps (js/track/steps.js), so the page never stands still for long while loading and the note says what is being built;
bigger cells for rails and posts. Numbers: see the commit message.
