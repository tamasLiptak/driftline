# UI redesign: neon street-racing look

Date: 2026-12-17. Status: superseded by `2026-12-17-ui-redesign-design.md` (the user found the neon look "AI generated").

## Intent

The whole UI (menus and race HUD) gets a new look, inspired by the night street-racing style of
*Need for Speed: Heat*: neon colours, bold slanted type, glowing angled panels, a round gauge.
It is an original design: no logos, fonts, icons or exact layouts of that game.

## Decisions

- **Colours:**
  - Neon pair: magenta-pink and teal, on a deep black-violet.
  - Meaning stays: yellow = drift points, teal = boost, red = warning and shift zone, violet = best.
  - Magenta is the accent for choice and focus.
- **Type:** Barlow Condensed (SIL OFL 1.1), self-hosted WOFF2, latin subset, in `fonts/` with its licence. Bold italic for headings and numbers. The body text stays the system font.
- **Menus:**
  - big italic headings
  - skewed tiles with a glowing edge; the focused tile lights up and slides forward a little
  - a fine grid background with slowly moving light streaks
  - soft screen transitions without waiting
  - Garage, track cards, car screen, settings, pause and result all follow the same style. Controls and the screen flow stay as they are.
- **HUD:**
  - **Bottom right, round gauge:**
    - an rpm arc that glows in the red zone
    - large speed and gear in the middle
    - boost as a glowing arc beneath
    - mode and gearbox in small type
  - **Drift points:** large, centred at the top, with the multiplier. They pop briefly on each new drift.
  - **Lap panel:** skewed, top left.
  - **Minimap:** a neon line.
- **Result:** large time; the "Stock" or "Tuned" class as a glowing badge; a new record flashes.

## Goals, non-goals and anti-goals

- **Goals:**
  - readable at a glance in the race, on bright day tracks and dark ones
  - the same controls and focus order as today
- **Non-goals:**
  - new screens or features
  - changes to physics, audio or the 3D scene
- **Anti-goals:**
  - copying the other game's logo, font, icons or exact layout
  - HUD text that is hard to read over bright sky or asphalt
  - animations that delay input
  - frame time over budget (CSS-only effects; no per-frame layout thrash)
  - motion for players who ask for reduced motion (`prefers-reduced-motion` turns it off)

## Approach

One approach was sensible: restyle the existing DOM menus and HUD in place, with CSS for the look
and small DOM changes in `js/ui/hud.js` for the gauge (SVG arcs updated through attributes). The other
options were dropped:
- A canvas HUD: more code, and no gain for this look.
- A UI framework: the project has no build step, and adding one breaks that rule.

## Left to the builder

Exact colour values, sizes, glow strengths, animation timings and the gauge geometry, within the
readability and performance rules above.
