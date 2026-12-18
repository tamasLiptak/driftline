# Drift zones with grades

Date: 2026-12-18. Status: approved by the user in chat ("Im Rennen, passt").

## Intent

Today the race mostly rewards time, and the ghost car makes that even stronger. Drift zones reward the drift itself,
the heart of the game: marked corner sections where the player gets a grade for how they drifted through.

## Decisions (approved)

- **Where:** zones run inside the normal race, in Arcade and Sim. There is no separate drift mode for now.
- **Zones:** 3–6 tight corners per track.
  - On the road, a gate line at the start and at the end.
  - On the minimap, a coloured section.
- **Grade:**
  - **Points:** from the drift points earned inside the zone (the existing drift scoring: angle, speed, multiplier), relative to the zone length.
  - **Coverage:** the share of the zone driven sideways counts. A drift through the whole zone beats a short slide.
  - **Wall:** a wall hit in the zone caps the grade at C.
  - **Steps:** S, A, B, C. No drift in the zone gives "–" (no grade).
- **HUD:** entering a zone shows its name in the message band. Leaving it shows the grade big, with points, for example "Hairpin · A · 2 340".
- **Result:** the result screen lists every zone with its grade (the best pass of this run on a circuit) and an overall grade. The best grade per zone is saved.
- **Tuning:** the grade limits are tuned with the autopilot, so a clean drift gives about A and S needs real skill.

## Design

- **Zone finding.**
  - Zones come from the track itself: the tightest corners (sections of high curvature along `track.points`).
  - Each is named after the nearest corner in the track definition (`def.corners[].name`).
  - A zone is a range of track distance `[start, end]` that never crosses the finish line of a circuit. Its id is stable for a track: the same corners give the same ids, so saved grades stay valid.
- **Judging.**
  - A pure judge follows the car's track distance (`race.progress`) every fixed step.
  - Inside a zone it adds the drift points of this step, the drifting time and distance, and wall hits.
  - On leaving at the far end it grades the pass. Leaving backwards, or a respawn, cancels the pass without a grade.
- **Grade formula.** `normalized = points / par(zone)`, where par is the score of a full-angle drift at reference speed over the zone length, adjusted by coverage. The limits are tuned with `dev/` autopilot runs and written down as constants.
- **Saving.** The best grade per zone is kept per track, mode and record class (`track|mode|cls`) in the main save.
- **Visuals.**
  - Gate lines are thin painted stripes across the road at zone start and end, in the UI's pink accent. They are cheap: few instances, no lights, nothing that recompiles during a race.
  - The minimap draws zone sections in the accent colour under the road.
- **Budget:** frame time stays within 7 ms median/p95 on Medium.

## Out of scope

A separate drift mode, online drift leaderboards, and line/clipping-point judging.
