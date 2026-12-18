# Ghost car

Date: 2026-12-18. Status: approved by the user in chat ("Ganze Fahrt, passt").

## Intent

DRIFTLINE has no AI opponents. A ghost of the player's own best run turns every record into an opponent they can
see on the track, and it is the first step toward shared ghosts and online play later.

## Decisions (approved)

- **Which run:** the ghost replays the best **whole run** of a track, mode (Arcade/Sim) and record class
  (stock/tuned), the same run as the saved record. A new record replaces it. A tuned run races the tuned ghost, a
  stock run races the stock ghost.
- **Look:**
  - The ghost is the player's car with its paint, semi-transparent and slightly blue.
  - It has no smoke, no sound, no flames, no collision and no shadow.
  - It fades out near the camera so it never blocks the view.
- **HUD:** at each checkpoint, lap and the finish, the message band shows the gap to the ghost, for example
  "−0.42 s" in green or "+1.10 s" in red.
- **Setting:** "Ghost" On/Off in Settings, default On.

## Design

- **Recording.**
  - A pure module samples the car pose 20 times a second of race time while the race runs.
  - It also records the race time of every race event (checkpoint, lap, finish) in order.
  - When the finish is a new record, the run is encoded compactly and saved.
- **Storage.**
  - Each ghost lives in its own localStorage key, `driftline.ghost.<track>|<mode>|<cls>`, apart from the main save.
  - The ghost stores its total time. It is only used when that time matches the saved record (within 1 ms), so a stale ghost is ignored safely, for example after a track layout change.
  - When storage is full the ghost is simply not saved; nothing throws.
- **Encoding.**
  - Version 1. Each sample holds position in centimetres and the heading quaternion as int16, plus the steer angle.
  - The samples go into one typed array, base64-encoded.
  - Wheel spin is derived from the distance driven, so it is not stored. Velocity is derived from neighbouring samples.
  - A 3-minute run is about 60–90 KB.
- **Playback.**
  - The ghost plays by the current race time, so a respawn of the player does not move the ghost.
  - Positions are interpolated, the quaternion with a normalized lerp on the shorter way, and samples are clamped at both ends.
  - Before the start it waits at its first sample. After its finish it stops at its last.
  - The player fills a full physics frame (`FRAME_SIZE`, `js/physics/frame.js`) so the existing car view can draw it via `applyFrame` on a dummy car.
- **Gap:** at the n-th race event of a run, the gap is `now − ghost.splits[n]`.
- **View.**
  - A second car view of the same model with transparent materials (opacity about 0.35, a light blue tint, no depth write), with no shadows, no headlights and no exhaust flames.
  - Opacity drops to 0 within about 6 m of the camera; in the cockpit view the ghost stays visible only beyond that.
  - The ghost's shaders are compiled behind the loading screen (the warm-up already reveals hidden objects).
- **Budget:** the ghost adds one car's draw calls. The frame time stays within 7 ms median/p95 on Medium.

## Out of scope

Sharing or importing ghosts, ghosts of other players, a best-lap ghost, and racing several ghosts at once.
