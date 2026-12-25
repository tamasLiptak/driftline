# Hagane Harbor: design (2026-12-25)

The second track in the game. Chosen by the user: a container port at night, in the mood of a big industrial port
(wet concrete, flat, wide, lamps, containers, cranes, cargo ships), a loop, mixed corners. It must impress as much as
Kurogane Pass. Mood references only: no copied layout, no real brands.

## Layout

`hagane-harbor` in `js/track/trackDefs.js`: circuit, 3 laps, about 2.8 km, flat, 12 to 15 m wide, paved up to the walls
(`paved`), 3 m to the wall, 5 m on corner outsides. The sea lies on the +z side.

| Part (m along the lap) | Colour | Landmark |
|---|---|---|
| 1 Hagane Quay (2620 to 330, start) | red | ship and quay cranes over the road |
| 2 Container Yard (330) | blue | straight blocks with lanes, cranes on wheels over them |
| 3 Old Harbor Town (962) | brick red | stepped gables, painted signs, iron lanterns on ropes, grain silo |
| 4 Freight Station (1250) | yellow | railway bridge over the road, goods sheds, freight train |
| 5 Refinery Row (1560) | green | pipes beside and over the road, columns, flare, steam |
| 6 Dry Dock Hall (1830) | cyan | hall over the road, ship on land under the great gantry crane |
| 7 Open Sea Road (2200) | blue | sea, big bridge, wind turbines, new cars, breakers in a storm |

The first version had containers along the whole road; the user lost track of where they were. So each part has its own landmark,
its name at its start, its colour on the walls and its own lamp light; containers belong to the yard. Behind the land side stand
hills, a city, chimneys and a motorway with traffic.

Each name has its own design and place (user, 2026-12-25): bulb letters on the quay cranes, stencil on three stacked containers, an iron
arch with lanterns, a station sign with a clock, a painted tank, giant letters on the hall, an old wooden hull. The old town is a
European harbour town: no neon, warm light. Every invented company has its own logo, lettering and paint (`brands.js`).

Across the water: city lights and a lighthouse.

## Moving things (asked for by the user, 2026-12-25)

1. A crane lifts a container across the road, high enough that no car touches it.
2. A large ship passes slowly offshore.
3. In a storm, waves break over the quay wall.
4. A freight train runs beside the track.

5. A crane on wheels rolls over the straight of the container yard with a container above the road.
6. The secret drift meet outside the hairpin of the yard: tuned cars on a ramp, people who turn after the player, graffiti, neon, bass.
   Neon is allowed only there.

All of them are for the eye and the ear only: nothing moves into the path of a car, so races and ghosts stay fair.

## Reused and new

Reused: sky, times of day, weather, puddles, reflections, handling. The light moods stay as they are; at night the port
darkens its own copy (`js/world/port/look.js`), because the user found the first version too bright, too wet and too open.
New: ships, cranes, containers, halls, water, concrete, lamp light on the ground.
Kurogane Pass must not change. Records, ghosts and zone grades are kept per track id.

## As real as the pass

The user accepted the layout and asked for the light and the surfaces of Kurogane Pass, and for more to look at far away.

- Surfaces: four more CC0 photos (container wall, corrugated iron, rusty painted steel, brick) with relief, rust and dirt; worn asphalt in town, at the railway, the refinery and the sea, cast concrete elsewhere; rooms behind the windows.
- Light: less sky light, stronger and warmer pools under the lamps, less sky at the foot of stacks and houses, lamps glow in the air in their own colour.
- Far away: towers, a big wheel, an airship, airliners, a helicopter with a searchlight, beams and fireworks over the city.

## Third stage of the rework

- Dry dock hall: one hall over road and dock, a submarine beside the road with scaffold, crane, workers, workshop sounds.
- Welders with masks on the slipway ship and in the hall: sparks that bounce, light that flickers on steel, ground and walls, smoke.
- Refinery: open steel works, control house with lit rooms, furnaces, cooling cells with vapour; tanks of true size in four paints. City towers in five makes.
- Storm: higher waves off the shore, foam in long lines, spray torn off the crests, breakers along the wall; near the car a sea comes over onto the road (no effect on grip).

## Order of work

1. Plain drivable layout. The user drives and judges the corners.
2. The quay, finished, at night and in rain: ship alongside, crane over the road, passing ship, storm waves. The user judges it.
3. The other sections, with the freight train; also by day.
4. Sounds, online, frame times, all tests, one review.

Nothing is committed or pushed without the user's yes.
