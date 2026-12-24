# Car look: design

Step 3 of the roadmap: all three cars should look as good as the new light, within our frame budget.

## Why

The graphics round (2026-12-23) settled the light. It now shows what the cars hide: a body that looks like soap, gaps that
are only painted, materials that all look like the same plastic, and a cabin of large bare surfaces. The user wants cars that
look "erstaunlich gut", as far as the performance allows.

What the pictures of 2026-12-23 show (`dev/photos/cars-before/`):

- **Body.** One flank profile runs from nose to tail. The mesh has a row every 25 mm, so a crease between two rows is
  smoothed away. The wheel arches are a soft bulge without a lip. Raijin has a dent in the bonnet near the nose.
- **Gaps.** Drawn into a map of about 3 mm per pixel: blurred up close, gone from a distance.
- **Materials.** Carbon, rubber and trim are the same dark grey. Diffuser fins look like cardboard. Tire lettering is too big.
- **Cabin.** No seams, no cloth, no joints. Gloves look like plastic. By day the mirrors show flat blue. At night pillars and
  roof lining are too bright.

## Decisions by the user (2026-12-23)

| Question | Decision |
|---|---|
| Shape | Reshape the bodies. Same character, every surface new: crisp creases, tight fenders, clear gaps |
| Style | Street tuner: clean, low, few stickers, fine paint and carbon |
| Extras | Real mirrors, glowing brakes, dirt and rubber dust, opening bonnet with an engine in the garage |
| Order | Raijin first, shown to the user, then Kaido and Brawler |
| Factory colours | Stay: Raijin deep blue, Kaido white with black, Brawler red |
| Stickers and stripes | Off from the factory, can be switched on in the garage |
| New finishes | Matte, pearl, carbon parts |
| Cabin | Street with sport parts: leather with seams, bucket seats, suede wheel, extra gauges, each car in its own era |
| Exhaust, turbo, nitro | Better pops from high revs, a turbo flutter when the turbo is fitted, better nitro flames |
| Downloads | Allowed |

## Goals

1. From the chase camera, in the garage and from the seat, each car reads as a real machine, not a toy.
2. All three cars get the same depth of work. Raijin sets the standard.
3. The frame budget of `CLAUDE.md` holds on every tier.

## Not goals

- No change to `js/physics/*`, `DESIGNS[id].size` or the wheel radius of any car.
- No change to the light, the moods or the post chain.
- No ready-made models, no real brands, model names, emblems or the exact outline of a real car.
- No damage model, no opening doors, no new cars.
- The hand poses and the steering animation stay. Only the material of the gloves changes.

## Approaches

| Way | For | Against |
|---|---|---|
| **A. Extend the present body builder (chosen)** | Lamps, openings, lips, body parts and ghosts keep working. Creases and stations are numbers that can be tested | The builder gets more complex |
| B. New bodies from a control cage with subdivision | Most freedom in the surfaces | Hundreds of points per car placed without seeing them. Every lamp and part must be made again |
| C. Ready-made models | Quick and detailed | Ruled out: licences, real car shapes, no body parts |

## Design

### Body (`js/car/shell.js`, `js/car/designs.js`)

- **Stations.** A design may give several flank profiles along the car (`stations: [{ z, side }]`), blended smoothly. So the
  door can be hollow, the rear fender full and the nose tight.
- **Creases.** `creases: [{ from, to, y: [[z, y], …], depth, sharp }]`: a line along the flank or bonnet with a hard edge. The
  mesh puts a pair of rows exactly on it, so light breaks there at any distance.
- **Arches.** A real lip: an edge with thickness, turned in, instead of only a soft bulge.
- A design without the new fields builds exactly the mesh it builds today. That keeps each step checkable.

### Gaps and paint (`js/car/paint.js`, `js/car/carPaint.js`)

- **Gaps as a distance map.** The gap lines go into a texture that stores the distance to the nearest line. The paint shader
  draws the groove from it: sharp up close, never thinner than a pixel from afar, with a bevel that catches light. The texture
  replaces the relief map, so the sampler count does not grow.
- **Finishes.** `gloss`, `matte` (satin, no clear coat shine) and `pearl` (the colour shifts with the view angle).
- **Carbon.** A real twill weave with a clear coat for bonnet, front lip and wing, chosen one by one.
- One shader for all finishes, switched by uniforms: changing a finish compiles nothing.

### Wear while driving (`js/car/wear.js`)

- **Brakes.** Each wheel has a heat value that rises with braking and speed and cools with air. The disc glows from dark red to
  orange. It reads the car state, it never writes to it.
- **Dirt.** Sliding adds rubber dust behind the rear wheels, soil adds dust low on the body, a wet road adds a film. A run
  starts clean. Rain slowly washes dust off.
- Both also show on other players' cars, from the data that is already sent.

### Mirrors (`js/car/mirrors.js`)

- One picture to the rear feeds the inner mirror and both door mirrors, each with its own crop.
- Drawn only in the cockpit view, at a small size and not on every frame. High and Ultra. Low and Medium show a plain dark
  picture of sky and road instead of today's blue.
- Other players' cars must be seen in it.

### Details outside

Wheels with machined faces, nuts, ventilated discs, a caliper of its own per car, a tire with tread and small raised lettering.
Lamps with a second layer of depth. Diffuser, splitter and wing with thickness, edges and mounts. Exhaust with a heat-tinted
tip. Wipers, tow hook, washer jets, antenna and door handles with a recess.

### Cabin

- Photo textures (CC0) for leather, suede, cloth and carpet, tinted in the shader. Seams as geometry with a stitch texture.
- Shading worked into the vertices: dark under the dash, in the footwell and between seat and console.
- **Raijin:** late nineties, a wide cockpit around the driver, a display for boost and temperatures on the dash.
- **Kaido:** eighties, square and upright, thin-rimmed wheel, three extra gauges.
- **Brawler:** two hoods, broad console, metal and orange stitching.
- At night the lining and the pillars are as dark as the light outside allows. Dials and displays give a soft glow.

### Bonnet and engine (garage only)

- On the engine page of the garage the bonnet swings open. The bay holds an engine that fits the car: straight six with a turbo
  (Raijin), small four with a cam cover and four trumpets (Kaido), V8 with an intake on top (Brawler).
- Turbo and cold air parts from the garage are visible there.
- The skin leaves the bonnet out by the same distance map, so its edge is the painted gap. The engine is built when the page
  opens and never exists in a race.

### Exhaust pops, turbo flutter and nitro flames

Today pops only come after lifting the throttle and are synthesized. A flutter exists in `js/audio/engine.js`, but nothing
switches it on. The flames are flat sheets that turn to the camera.

- **Pops.** They also come at the rev limiter and on a full-throttle upshift, and they grow with the revs: a few dry cracks at
  middle revs, a hard bang with a short crackle behind it near the limit. Recorded shots (CC0) in several versions, never the
  same one twice in a row, with an echo from the rock and the forest. Each car keeps its own character. Pops must not become
  tiresome: a limit per second, and the level falls when they come in a long row.
- **Turbo flutter.** With the turbo fitted, lifting under boost gives the fluttering "stu-tu-tu": 8 to 14 beats that slow down
  and fade, more and faster with more boost. A gear change gives a short one, a light lift only a soft hiss. Without the turbo
  the sound stays exactly as it is. The garage preview plays it.
- **Flames.** Pops: a torn ball of fire with a dark, sooty edge that rolls backwards, sparks, a puff of smoke and light on the road.
  Nitro: a hard ignition burst, then a blue jet with standing shock diamonds, an orange torn end and shimmering hot air
  behind it. Both have volume from every side, and the smoke behind the car takes their light.
- Sound and flame keep one source (`js/car/backfire.js`), so they always match, also on other players' cars.

### Garage and saved data

- `Build` gets `finish: 'gloss'|'matte'|'pearl'`, `carbonWing`, `carbonFront` and `carbonBonnet` (booleans).
- `livery` is off in `defaultBuild`. Kaido's black lower body is its factory paint and stays without the livery.
- Old saves keep what the player chose. Missing keys are filled in. Rooms send the new keys through `cleanBuild`.

### Hint for a slow graphics chip

When the browser runs on an integrated chip on Windows and the frame rate is low, the title screen shows one line on how to
switch to the fast one. It can be closed and does not come back. It never blocks anything.

## Limits

| What | Limit |
|---|---|
| Frame time at 1920x1080, RTX 4060 | Low and Medium median and p95 ≤ 7 ms, High median ≤ 9 ms, Ultra median ≤ 12 ms |
| Own car against today, chase view | Low and Medium ≤ 0.3 ms, High ≤ 0.6 ms, Ultra ≤ 1.0 ms more |
| Mirrors, cockpit view | High ≤ 0.8 ms, Ultra ≤ 1.2 ms on average, no frame over 20 ms |
| Flames and pops | ≤ 0.3 ms at full nitro on every tier, no new light sources, new recordings ≤ 1.5 MB together |
| Triangles | Own car ≤ 320k, another player's car near ≤ 200k, far ≤ 60k |
| Building one car | Not longer than today (measured before the start), so a joining player causes no longer stop |
| New textures | ≤ 2 MB together |
| Programs | No compile during a race, also when a player joins or a finish changes |

## Risks

- **A crease in the wrong place looks worse than none.** One part at a time, judged on the fixed photo round.
- **Mirrors cost a second look at the scene.** They come with their own measurement, and the size and rate per tier are the first
  thing to go down.
- **Other cars use the same materials.** Every new paint uniform must have a neutral value for remote cars and the ghost.
