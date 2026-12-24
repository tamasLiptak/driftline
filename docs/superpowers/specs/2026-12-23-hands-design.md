# Driver, hands and arms: design

Status: steps 1 to 3 (shape, grip and movement, seen from the seat) are built and approved by the user from pictures on 2026-12-23 and 2026-12-24.
Step 4 (driver seen from outside) is built, reviewed and tested on 2026-12-24; the user has the pictures. Kaido and Brawler (car look, tasks 11 and 12) follow after this.

## Why

The user wants the hand animation "genau so erstaunlich und realistisch" as the rest of the game. The cabin of the Raijin
is new, and the hands now look like a mannequin's next to it.

What the pictures of 2026-12-23 show (Raijin, cockpit camera, FOV 90):

- **Shape.** Palm, thumb ball and wrist are separate ellipsoids and cylinders that cut into each other. Fingers are smooth
  tubes. No knuckles, folds, seams or thickness of leather. The coloured panel is a flat block.
- **Grip.** The fingers close to a fixed curl. The thumb sticks out stiffly beside the rim.
- **Handbrake.** With the lever pulled, hand and lever are below the picture: the pull cannot be seen.
- **Gear change.** Nothing moves. The gear lever is part of the fixed trim.
- **Arms.** Cylinders. They react to the wheel only, not to the car, and stand still on a straight.
- **Outside.** The car drives without a driver.

## Decisions by the user (2026-12-23)

| Question | Decision |
|---|---|
| Hand shape | New, from our own code. No ready-made model |
| Clothes | Racing glove (suede and leather, seams) and a cloth jacket with folds. Colour per car |
| Gear change | The right hand goes to the gear lever and the lever moves. While steering hard or pulling the handbrake the hand stays. The change itself does not get slower |
| Extras | Arms react to the car; thumb presses a nitro button; idle movements; a driver with a helmet, visible from outside |

Earlier decision that stays: hand-over-hand steering.

## Goals

1. A still picture of a hand on the rim reads as a gloved hand, at noon, dusk and night.
2. No movement starts, stops or turns with a jerk, and no hand passes through rim, lever, knob, dash or leg.
3. Steering, handbrake, gear change and nitro each have their own movement. Whether lever or knob is inside the picture does not
   matter (user, 2026-12-23); levers stay where they are.
4. All three cars get it at once. The later rebuild of the Kaido and Brawler cabins keeps the interfaces.
5. The frame budget of `CLAUDE.md` holds on every tier.

## Not goals

- No change to `js/physics/*`, to how the car steers or shifts, or to the cockpit camera and its FOV.
- No legs seen from the seat, no face, no driver outside the car, no choice of clothes in the garage.
- No bare skin, no names, logos or sponsor marks.

## Approaches for the shape

| Way | For | Against |
|---|---|---|
| **A. One surface from a distance formula, made by a page in `dev/` and stored as a file (proposed)** | Palm, thumb and fingers melt into each other. Seams, folds and leather edges can be baked finely. Costs no loading time | A page and a file format of our own. Changes need a new export |
| B. Same formula, computed when the game loads | No file | Slower start; detail limited by the time available |
| C. Refine today's tubes and ellipsoids | Little work | The joints between the parts stay visible; that is the present problem |

## Design

### Shape and surface

- `dev/hands.html` builds the glove and the jacket sleeve, and exports mesh, weights and relief map. Left and right hand share
  one mesh, mirrored. The old hand stays as the stand-in if the file does not load.
- Glove: suede palm and fingers, leather back with a padded knuckle, raised seams along the fingers, a strap at the wrist
  with a visible edge, folds at the finger joints and the thumb ball.
- Sleeve: cloth, folds at the elbow and at the cuff. Folds deepen as the elbow bends. The forearm twists along its length.
- Surfaces use the leather, suede and cloth photos we already have.

### Grip

- Each finger closes until it touches what it holds: rim, handbrake grip, gear knob. The thumb lies along the rim.
- Named poses: rim, spoke, lever, knob, open, relaxed, button. Fingers arrive one after another, not all at once.

### Movement

`steeringHands.js` keeps its state machine and its tests. New layers sit on top:

| Layer | What it does |
|---|---|
| Handbrake | The wrist leads, the elbow follows; the thumb goes to the button on release. The lever stays where it is |
| Gear change | Reaches, pushes the lever into its gate, returns. Several changes in a row keep the hand on the knob. The hand stays on the wheel while the wheel is turned far, turns fast, or the handbrake is pulled. The lever still moves to the right gear |
| Arms react | Elbows and shoulders sway with braking, acceleration and cornering; road vibration and hits reach the hands; the grip tightens when it gets wild |
| Nitro | A red button on each upper spoke. The thumb of a hand that is beside its button presses it. If neither hand is there, no hand jumps for it |
| Idle | At a standstill and on long straights: loosen fingers, take a new grip, let one hand rest lower. Any input ends it at once |

Order when several want the right hand: handbrake, steering, gear change, idle.

### Driver from outside

- One figure in the seat: closed helmet with a dark visor, jacket, belts, arms that hold the wheel, head that turns into the
  curve. Its arms use the same states as the arms seen from the seat.
- Shown for the own car in the outside cameras and for other players nearby; steering, gear, handbrake and nitro are already
  in the network frame, so the protocol does not change. Not shown in the ghost car and in the garage.
- One mesh and one draw call per car, a coarser hand than the one seen from the seat.
- A test with a simple figure showed what counts: the helmet reads clearly from the front, the side and three quarters, arms and
  shoulders as a dark shape, the legs never. The chase camera sees almost nothing of the driver, the drift camera a little.

## Cost

- From the seat: at most 0.3 ms more per frame at 1920x1080 on High and Ultra, no measurable change on Low and Medium.
- Outside: at most 0.2 ms for the own car. Other cars show the driver up to 90 m, because the helmet popped at the 25 m of the seats.
- Files: at most 600 KB together, inside the 5 MB for textures.

## Proof

- Tests: the present hand tests stay green. New: finger distance to the rim, lever and knob (touching, not inside); no jump in
  place or speed over a recorded drive; order of the layers.
- Pictures: each pose from the seat and from close, noon, dusk and night, old beside new.
- A short film strip of a drift with countersteer, handbrake and gear change, checked picture by picture.
- Frame time before and after, and two players in one room.

## Order

1. Shape and surface, shown to the user as pictures **before** the movement is built on it.
2. Grip, handbrake, gear change.
3. Arms react, nitro, idle.
4. Driver from outside.
