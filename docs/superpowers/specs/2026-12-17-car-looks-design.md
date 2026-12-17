# Car looks: street drift and pro drift (design)

Approved in chat on 2026-12-17.

## Intent

The two cars look like stock road cars: tall ride height, big gaps between tire and fender,
wheels sunk into the body, flat lamp boxes, a smooth grille, block mirrors, plain tires.
The player models the game on CarX Drift Racing Online, so the cars should look like built
drift cars. Each car gets its own style, so the choice in the showroom means something.

## Goals

- Both cars:
  - The body sits about 4–5 cm lower. Tires nearly fill the arches.
  - The wheels sit flush with the body and have visible negative camber.
  - Larger rims with lower-profile tires. Invented lettering on the tire sidewall.
  - Headlamps with a reflector and lens. Tail lamps with separate chambers. A grille with mesh.
  - Finer mirrors, door handles and dark panel gaps.
- **Kaido 86, street drift:**
  - Front lip, side skirts and a small ducktail.
  - A few stickers, for example a windscreen banner.
  - Keeps the white over black two-tone.
- **Brawler V8, pro drift:**
  - Bolted-on wide fenders with rivets, a big rear wing on stands, a front splitter and a rear diffuser.
  - Full livery with a race number, invented sponsors and colour blocks. Red stays the main colour.

## Non-goals

- No change to the driving: `js/physics/*` stays untouched.
- No new cars.
- No tuning menu.
- No glTF or image files: everything stays generated in code.

## Anti-goals

- Real brands, logos, car model names or sponsor names.
- A frame time over 7 ms (median and p95) on Medium at 1920×1080 on an RTX 4060.
- A broken cockpit view, for example the body clipping through the camera.
- Wheels poking through the body when steered at full lock.

## Constraints

- three.js r170, plain ES modules, no build step.
- The physics hitbox stays as it is. The V8's wide fenders stick out a few cm past it, which is accepted.
- `group.scale` in `model.js` is the physics size divided by the design size, so `DESIGNS[id].size` must not change.

## Approaches

| Approach | Trade-off | Picked |
|---|---|---|
| A: Street drift on both cars | Coherent, less contrast between the cars | no |
| B: Pro drift on both cars | Strongest look, both cars look alike | no |
| C: One style per car | Clear character per car, two kits to build | **yes** (user's choice) |

Building approach (coordinator's call):
- Keep the analytic body.
- Lower the car and set the stance in the view (`carView.js`).
- Widen the V8's arches through its `flare` design values, and add bolted-on parts as separate geometry.
- Draw the livery into the existing paint atlas.

## Left to the builder

- Exact shapes and sizes of the kit parts.
- Sticker and sponsor artwork.
- Rim designs.

All of these are bounded by the goals and anti-goals above.
