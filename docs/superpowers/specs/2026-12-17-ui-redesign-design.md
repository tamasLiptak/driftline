# UI redesign: calm, clean street-racing UI (replaces the neon restyle)

Date: 2026-12-17. Status: approved by the user in chat, with one addition (garage zoom). It replaces
`2026-12-17-ui-neon-design.md`, which the user found looked "AI generated".

## Intent

The user showed two reference screenshots of *Need for Speed: Heat*: a race HUD and a garage menu.
DRIFTLINE should feel like a real, polished racing game UI in that direction.

The neon pass failed the user's taste through its decoration: glowing edges everywhere, skewed boxes, a grid
background, light streaks, and magenta on everything. The fix is restraint: white type on the picture,
thin lines, big confident numbers, colour only as an accent.

Everything stays original. No logos, icons, names, fonts or exact layouts of that game. The layout
conventions used here are common across racing games:
- position and lap at the top left
- time at the top right
- a round map at the bottom left
- a gauge at the bottom right
- big tiles at the bottom of a menu

## User decisions

- **Look:**
  - Few frames: text sits on the picture with a soft shadow.
  - White is the main colour, with thin lines and big clear numbers.
  - Accents only: blue/teal for boost, pink for highlights, red for the rev limiter.
  - No neon glow, no grid, no light streaks. Straight edges; italic only for big numbers.
- **HUD:**
  - **Top left:** the lap as a big "1" with a small "/3"; small lap times beneath. A pass shows the run instead.
  - **Top right:** the total time, and the progress in % shown big.
  - **Top centre:** a semi-transparent band for messages ("Final lap", "500 m to finish", lost drift, …).
  - **Drift points:** under the band, plain, with the multiplier.
  - **Bottom right:**
    - an open, thin gauge arc with numbers along it
    - digital speed in the middle, the gear beneath
    - boost as a slim bar next to it
- **Map (new meaning):**
  - round, at the bottom left
  - rotates with the car (heading up)
  - shows only the surroundings, about 300 m
  - the road as a wide band, the next checkpoint and the finish marked
  - the track name beneath
- **Menus (like the garage reference):**
  - **Left:** a dark, semi-transparent panel with the car or track name and the values as thin bars with numbers.
  - **Bottom:** big square tiles with an icon and a label; the chosen tile is white, the others dark.
    - Main menu tiles: Race, Garage, Settings, Controls.
    - Garage tiles: Paint, Wheels, Parts.
  - **Top:** a tab bar, where it fits. **Bottom edge:** one line of key hints.
- **Garage camera (the user's addition):**
  - When the player picks something in the garage, the camera zooms to that part and the turntable stops turning, so the change is easy to see.
  - Back on the overview, the turntable turns again.
- **Calls stated to the user and accepted:**
  - The text font is Barlow (OFL, downloaded). Barlow Condensed stays for numbers and headings.
  - Own simple SVG icons.
  - Flows and keys stay. New: the garage is also a main-menu tile.

## Goals and anti-goals

- **Goals:**
  - The UI reads like a shipped game: clear hierarchy, quiet surfaces, confident type.
  - The race HUD is readable at a glance on bright and dark tracks.
  - In the garage, the player sees the part they change.
- **Anti-goals:**
  - decoration for its own sake: glows, gradients on every surface, skew on everything, background effects
  - copied assets or names
  - input delayed by animation
  - frame time over budget (7 ms median and p95 on Medium)
  - motion that ignores `prefers-reduced-motion`

## Design details

### HUD (`js/ui/hud.js`, `js/ui/minimap.js`, `css/hud.css`)

- Keep the `createHud` API.
- No plates behind text. Legibility comes from a soft, wide `text-shadow` and from a faint radial darkening behind the gauge and the map only.
- **Gauge:**
  - an open arc of about 240°, thin white, with minor and major ticks and numbers in thousands of rpm
  - the red zone from the shift point
  - speed in big italic digits, the gear beneath, "km/h" small
  - boost as a slim vertical bar to the right of the arc: teal fill, a ready mark, and a pale pending part
- **Map:**
  - a circle, heading-up, about 300 m across, with a dark translucent disc and a thin white ring
  - the road drawn as a band of the real road width, light grey, a little wider than to scale for reading
  - the driven direction ahead brighter
  - the car as a fixed white arrow in the centre (slightly below centre, to show more road ahead)
  - the next checkpoint as a teal tick across the road; the finish as a chequered tick
  - the track name in small caps beneath
  - Drawing must stay cheap: a cached path or a pre-rendered track image, one transform per frame.
- **Band:**
  - a horizontal semi-transparent dark-blue strip with fading ends, centred near the top
  - It shows the current notice: lap, final lap, wrong way, missed checkpoint, the finish countdown on a pass ("500 m to finish"), boost banked, and so on.

### Menus (`js/ui/menu.js`, `css/menu.css`)

- **Title:**
  - the logo as clean type, top left
  - tiles at the bottom: Race, Garage, Settings, Controls
  - Race keeps today's flow: tracks, then cars.
  - Garage opens the garage for the saved car. Back returns to where it came from.
- **Tracks:** cards in a row at the bottom, as tiles with the track outline. The left panel shows details: length, laps, mood and the best times of both classes. The mode toggle stays.
- **Cars:** the left panel shows the name, class line and stat bars with numbers. The gearbox toggle, the Garage tile and the Race tile sit at the bottom.
- **Garage:**
  - The left panel holds the rows of the chosen tile, each with a value and ‹ ›, swatches for colours, and the stats with numbers and a stock marker.
  - Tiles at the bottom: Paint, Wheels, Parts. Q/E and the bumpers switch them.
  - A "Car" row at the top switches the car, so the garage works when opened from the title.
- **Settings, controls, pause, result:** the same quiet panel style. The result shows the big time and the class badge ("Stock"/"Tuned"); a new record gets one short highlight.
- The focus look is a white fill or a white bar, with no glow. One line of key hints at the bottom.
- Keep every DOM hook, the focus order, keys, gamepad, and the `createMenu` API. Add new options only.

### Garage camera (`js/menu/showroom.js`)

- New `showroom.focus(part)`:
  - `part` is one of `'overview' | 'paint' | 'wheel' | 'suspension' | 'engine' | 'rear'`.
  - The turntable stops and turns the car to the preset angle; the camera eases to the preset view in about 0.6 s.
  - `'overview'` resumes today's slow spin and view.
  - A user drag still works, and the next focus overrides it.
- **Mapping from garage rows:**
  - Colour, Livery: `'paint'` (three-quarter side view, the whole car)
  - Design, Finish, Tires: `'wheel'` (a close-up of the front wheel)
  - Suspension: `'suspension'` (low view of a wheel arch and the ride height)
  - Turbo, Intake: `'engine'` (the front and bonnet)
  - the Car row, Reset, and leaving the garage: `'overview'`
- The menu calls `o.garage.focus?.(part)` when the focused row changes; main.js forwards it to the showroom.
- Reduced motion: a cut instead of an ease.

### Fonts

- `fonts/`: Barlow 400, 500, 600 normal (OFL), next to Barlow Condensed.
- `--body` becomes "Barlow".
- `css/base.css` drops the neon tokens that are no longer used, or keeps them harmlessly. Accent tokens:
  - `--accent` (pink)
  - `--boost` (teal-blue)
  - `--drift` (yellow, for drift points only)
  - `--alert` (red)
  - `--best` (violet)

### Volume (added by the user during the design)

- **Settings:** a "Volume" row with a master slider, 0–100 % in 5 % steps. Left/right works on keyboard and pad, and dragging works with the mouse. A change is heard at once.
- **Saved:** `save.get().volume` (0..1, default 0.8, done by the coordinator).
- **Menu API:** `o.view.volume() -> 0..1` and `o.view.onVolume(v)`, both wired in main.js.
- The text "Sound settings come later." goes.

### HUD size (added by the user after the first build)

- The whole race HUD is about 15 % bigger than first built (the base font size in `css/hud.css`).
- Settings gets "Map size" and "Gauge size" sliders, 80–150 % in 5 % steps, applied at once.
  They are saved as `hudMap` and `hudGauge` (0.8..1.5, default 1), and main.js applies them as the CSS variables `--hud-map` and `--hud-gauge`.
