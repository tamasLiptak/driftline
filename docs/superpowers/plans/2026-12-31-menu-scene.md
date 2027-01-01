# Menu "Scene": build plan

Draft approved by the user on 2026-12-31: `dev/photos/menu-draft/v2/scene.html` (git-ignored, dev server on 5174).
Waiting for the user's yes to this plan. Commit and push only on the user's yes, each time.

## Rules of the new menu
- One picture, one short list, one sentence per screen. No info boxes, no tabs, no tiles.
- Main menu: Drive, Online, Garage, Settings. Car and Garage are one thing. Race and Traffic are one thing (Drive).
- Drive and a room use the same setup screen: car, track, time, weather, traffic (expressway only), mode. Everything is seen and changed there.
- Each row that opens another screen has a visible button (Garage, See all); the hint at the bottom names what Enter does.
- Garage and track list return to the screen they were opened from. Esc / B is always one step back.
- Other players are seen as cars with name, not as names only.
- The last choice is kept and shown.

## Stages (the game stays playable after each; the user tests and says yes before the next)
1. **Title and main menu.** Title: the live drive that already runs behind the menu (`attract`), with film cameras, logo, "Press Enter". Main menu and Settings in the new look; one list component for mouse, keys and pad. Drive, Online and Garage still open today's screens. `js/ui/menu.js` (1446 lines) is split: `js/ui/menu/` for the list and each screen. `css/menu.css`, `js/main.js` (cameras, parked car).
2. **Drive and Garage.** (Built 2027-01-01.) The setup screen, track list, garage in two steps (car, then paint, wheels, body, parts). A track that is not loaded shows a picture of it at once and loads only on Drive, so the menu never hangs. Traffic stays On/Off until the four levels exist; the row is ready for them.
3. **Room.** (Built and approved 2027-01-01. The host can already change track, time, weather and traffic while nobody drives.) New room opens at once with the last setup; code, link, cars of all players (one still per player from the showroom, new when the car or paint changes, no eight live cars). A car changed in the room reaches the others before they drive: today `car` also marks a player as driving (`server/rooms.mjs`), the two must be separated. Fixes the flaw that a car picked only in the menu does not count online until a run was started (`onlineHooks` send `game.config.carId`).
4. **Change the setup while others drive.** (Built and approved 2027-01-01. The pause has "Back to room" for everyone: the room stays, garage and setup are the same pages as before. What the host picks there while others drive is a draft until Drive, which takes them along after 5 s.) The message `setup` of the host (since stage 3) with track, time, weather, traffic; checked by the server like `create`; new seed and clock; everyone gets it. Not while a race is on. Drivers on the road see a notice and a short countdown, then all change together. `js/net/protocol.js`, `js/net/client.js`, `server/rooms.mjs`, `cloudflare/worker.mjs`, `js/main.js`. Page and server must match: a push closes open rooms.
5. **Pause, result, clean-up.** (Built 2027-01-01, approved 2027-01-02. README not touched: it carries other uncommitted work; its words on the menu, "car turntable" and "G or pad Y on the car screen", are out of date.) Both in the new look, old screens and styles removed, small windows, nine cars and six tracks, `CONTRACT.md` and README.
6. **Finish and driving display.** (Asked for and built 2027-01-01, approved 2027-01-02; each part of the display swings in its own springs, can be switched off.) "FINISH" over the line in slow motion, the pink sweep, the car sliding to a stop, the result built up step by step; the HUD in the look of the menu.

Assumed until the user says otherwise: only the host changes the room's setup; everyone changes track together after a notice.
Places kept, not built: intro with the current car (between Drive and the start), four traffic levels.
Not touched: `js/physics/*`, light, sounds, records and saves (old saves must load unchanged).

## Checks
- After each stage: matching tests (`online-ui`, `tracks-ui`, `save`, from stage 3 `net-*`), new tests for the list, back order and room setup; the game starts.
- Stage 2 and 3: `dev/soak-garage.mjs` and `dev/soak-room.mjs` (memory, hangs). Before a push: all tests and `node dev/play.mjs`.
- Other work lies uncommitted in this folder (day, weather, README, TODO): never commit it with this.
