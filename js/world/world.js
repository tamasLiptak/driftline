// Static world for any contract Track: sky, light, ground, road, barriers, scenery.
// The time of day and weather pick light, sky and fog (moods.js conditionsMood; default: the track's own
// mood, clear); `track.def.kind` picks the scenery.
import { createSky } from './sky.js';
import { createRoad, roadWet, roadCover, roadSpray } from './road.js';
import { createPuddles } from './puddles.js';
import { createStreaks } from './streaks.js';
import { hasPuddles } from './conditions.js';
import { createTerrain } from './terrain.js';
import { createWalls } from './walls.js';
import { createScenery } from './scenery.js';
import { createRoadside } from './roadside.js';
import { createVista } from './vista.js';
import { createPlaces } from './places.js';
import { createLife, lifeFor } from './life.js';
import { createPort } from './port/port.js';
import { portLook } from './port/look.js';
import { atOnce } from '../track/steps.js';
import { expresswaySteps } from './expressway/expressway.js';
import { createDay } from './expressway/day.js';
import { sceneryKind, sceneryQuality, tierSettings } from './quality.js';
import { sweepSunShadow, bakeSunShadow } from './sunShadow.js';
import { bundleStill } from './bundle.js';
import { loadPhotos } from './photos.js';
import { conditionsMood } from './moods.js';
import { cleanConditions, moodOfTime } from './conditions.js';
import { skyLight, skyRadiance } from './matte.js';
import { setWind, stepWind } from './foliage.js';
import { asphaltTextures, grassTexture, gravelTexture, noiseTexture } from './textures.js';

/** Sun (or moon) weaker than this throws no shadow worth drawing: rain, storm. */
const FAINT = 0.12;
/** Where the day goes by, a shadow comes and goes with a light that weak that nobody sees it start. */
const SHINES = 0.045;

/**
 * Draw the sun shadow of the whole world (sunShadow.js). The leaves are cut out by a photo: when it arrives after the
 * world was built (only at the very start of the page), the shadow is drawn once more.
 */
function stillShadow(scene, track, terrain, mood, size, roots, trees) {
  const renderer = scene.userData.renderer;
  if (!renderer || (!mood.moonDir && mood.sunIntensity < FAINT)) return null;
  const b = track.bounds, bounds = { ...b, minY: Infinity, maxY: -Infinity }, STEPS = 24;
  for (let i = 0; i <= STEPS; i++) for (let j = 0; j <= STEPS; j++) {
    const y = terrain.heightAt(b.minX + (b.maxX - b.minX) * i / STEPS, b.minZ + (b.maxZ - b.minZ) * j / STEPS);
    bounds.minY = Math.min(bounds.minY, y - 8); bounds.maxY = Math.max(bounds.maxY, y + (terrain.tallest ?? 26)); // trees stand on it
  }
  if (mood.moonDir) { const o = { baked: sweepSunShadow(renderer, roots, { bounds, sunDir: mood.sunDir, size, soft: size > 1024 }), dispose() { o.baked.dispose(); } }; o.baked.now(); return o; }
  const cut = trees?.meshes[0]?.material.alphaMap;
  const bake = () => bakeSunShadow(renderer, roots, { bounds, sunDir: mood.sunDir, size, trees: trees?.casters(), soft: size > 1024 });
  let gone = false;
  const o = { baked: bake(), dispose() { gone = true; o.baked.dispose(); } }, version = cut?.version;
  if (cut) loadPhotos().then(() => { if (!gone && cut.version !== version) o.baked = bake(); });
  return o;
}

/**
 * Build the world. Set `scene.userData.renderer` first so reflections can be generated.
 * @param {THREE.Scene} scene
 * @param {object} track contract Track
 * @param {{quality?: 'low'|'medium'|'high', time?: string, weather?: string}} [opts] the graphics tier (mapped
 *   through sceneryQuality), the time of day and the weather (js/world/conditions.js; repaired, default the track's look)
 * @returns {{update(dt: number, focus: {x,y,z}): void, dispose(): void, headlights: boolean, mood: string,
 *   look: object, conditions: {time: string, weather: string}, flash(power?: number): void}}
 */
export const createWorld = (scene, track, opts) => atOnce(worldSteps(scene, track, opts));
/** The same in steps (js/track/steps.js). */
export function* worldSteps(scene, track, { quality: tier = 'medium', time, weather } = {}) {
  // The tier only changes the density of a pass and of a place (def.place); plain circuits keep their scenery on every tier.
  const pass = track.def?.kind === 'pass', stood = new Set(scene.children);
  const quality = sceneryQuality(sceneryKind(track.def), tier);
  const conditions = cleanConditions({ time, weather }, { mood: track.mood ?? track.def?.mood });
  const moodName = moodOfTime(conditions.time);
  // Over the expressway the day goes by: its look lives and changes in place.
  const day = track.def?.place === 'expressway' ? createDay(conditions) : null;
  const mood = day?.look ?? (track.def?.place === 'harbour' ? portLook : (m) => m)(conditionsMood(conditions.time, conditions.weather));
  // Shared by every matte material and the dry asphalt; set before anything compiles.
  skyLight.value.copy(mood.skyLight);
  skyRadiance.value.copy(mood.skyRadiance);
  const tex = { asphalt: asphaltTextures(), grass: grassTexture(), gravel: gravelTexture(), noise: noiseTexture() };
  const sky = createSky(scene, quality, tex.noise, mood);
  // A port and an expressway bring their own ground, sea and lamps.
  const port = track.def?.place === 'harbour' ? createPort(scene, track, tex, mood, tierSettings(quality).port) : day ? yield* expresswaySteps(scene, track, tex, day, tierSettings(quality).expressway) : null;
  const terrain = port?.terrain ?? createTerrain(scene, track, tex), walls = createWalls(scene, track, port?.wallMaterial);
  yield 'Scenery';
  const scenery = createScenery(scene, track, terrain, quality, mood);
  yield;
  const road = createRoad(scene, track, tex, terrain.material, terrain.fillAttr, port?.groundMaterial);
  setWind(mood.wind);
  roadWet.value = mood.wet ?? 0; roadCover.value = 1; roadSpray.value = 0;
  road.setWet(mood.wet ?? 0);
  const parts = [sky, terrain, road, walls, scenery];
  // Wet weather: puddle patches where the physics has them, and light streaks fed each frame (streaks.update).
  const puddles = (day || hasPuddles(conditions.weather)) && track.puddles?.length ? createPuddles(scene, track, { lean: !!port?.wetMap }) : null;
  const streaks = day || mood.wet > 0 ? createStreaks(scene, { mirror: !port?.wetMap, only: port?.wetMap ?? null }) : null;
  if (puddles) { parts.push(puddles); if (day) puddles.setFull(day.weather.water.pools); }
  if (streaks) parts.push(streaks);
  // Places first: they say where the forest and the roadside leave room.
  yield;
  const places = pass ? createPlaces(scene, track, terrain, quality, mood) : null;
  yield;
  const roadside = pass ? createRoadside(scene, track, terrain, quality, mood, places.taken) : null;
  yield;
  const vista = pass ? createVista(scene, track, terrain, quality, mood) : null;
  const still = scene.children.filter((o) => !stood.has(o)); // the world so far; what comes after it moves
  yield;
  // An expressway is ten kilometres of pieces: they are drawn in bundles.
  if (track.def?.place === 'expressway') parts.push(bundleStill(still));
  if (port) { if (port.moving) scene.add(port.moving); parts.push(port); }
  const life = pass ? createLife(scene, track, quality, conditions) : null;
  for (const p of [places, roadside, vista, life]) if (p) parts.push(p);
  sky.setShadowReach(roadside ? roadside.trees.shadowReach : Infinity);
  yield;
  const shade = stillShadow(scene, track, terrain, mood, tierSettings(quality).farShadow, still, roadside?.trees);
  if (shade) parts.push(shade);
  let moved = false;
  /** The day has moved on. now: at once, not in small steps (behind a loading screen, at a start). */
  function follow(dt, now = false) {
    skyLight.value.copy(mood.skyLight); skyRadiance.value.copy(mood.skyRadiance);
    port.follow(); sky.follow(dt, now);
    const { film, cover, pools, spray = 0 } = day.weather.water;
    roadWet.value = film; roadCover.value = cover; roadSpray.value = spray; road.setWet(film); puddles?.setFull(pools); setWind(mood.wind);
    if (now) { if (mood.sunIntensity > SHINES) shade?.baked.now(); } else shade?.baked.step(mood.sunIntensity > SHINES);
  }
  return {
    /** The clock of the expressway (js/world/expressway/day.js: hour, running, look; weather: weather.js, water: how wet the road is), else null. turn(weather, seconds): change it now. start(): back to the chosen time of day; set(hour). */
    day: day && { get hour() { return day.hour; }, get running() { return day.running; }, set running(on) { day.running = on; }, /** The clock of an online room or null; set it before start(). */ get clock() { return day.clock; }, set clock(c) { day.clock = c; }, get leapt() { return day.leapt; }, set rate(k) { day.rate = k; }, /** The look has changed in the last update. */ get moved() { return moved; }, get special() { return day.special; }, lamps: day.lamps, get weather() { return day.weather; }, turn(to, seconds) { day.turn(to, seconds); }, start() { day.start(); follow(0, true); }, set(hour) { day.set(hour); follow(0, true); } },
    /** True at dusk, at night and in heavy rain: cars drive with their headlights on. */
    get headlights() { return mood.headlights; },
    /** Mood table key of the time ('day' at noon). */
    mood: moodName,
    /** The full look: the time's mood with the weather layer (moods.js Mood: wet, rain, wind, lightning). */
    look: mood,
    conditions,
    /** Lightning flash of the sky (storm). blackout: hit the city at m along the road. @returns {boolean} whether it has hit the city */
    flash(power, blackout = null, rnd = undefined) { const seen = (blackout === null ? port?.strike?.(power, rnd) : port?.blackout?.(blackout)) ?? power; sky.flash(seen); return seen > power; },
    /** In a room: a strike by its clock has just hit the city. @returns {boolean} */
    struck() { const power = port?.struck?.() ?? 0; if (power) sky.flash(power); return power > 0; },
    /** 0..1: spray of the sea that flies over the road here just now. */
    sprayOver: port?.sprayOver ?? null, burst: port?.burst ?? null,
    /** 0..1: whether the lamps at a place have power (a strike of lightning can take it from a quarter of the city), or null. */
    powerAt: port?.powerAt ?? null,
    /** How fast one flash follows the other: in the clouds of the summit more of them are near. */
    get stormPace() { return port?.stormPace?.() ?? 1; },
    /** How bright the flash is now, 0..1.5. */
    get flashLevel() { return sky.flashLevel; },
    /** Lamps that are lit, for the light in the air (js/fx/air.js): { x, y, z, street?, power? }. */
    lamps: [...(scenery.lampHeads ?? []).map(({ x, y, z }) => ({ x, y, z, street: true })), ...(places?.lamps ?? []), ...(port?.lamps ?? [])],
    /** What can be heard along the track (js/audio/audio.js setNature), or null. Pass: its water, how many birds are about 0..1, the time. Port: its places and shots. */
    nature: pass ? { water: places.water, birds: lifeFor(conditions).birds / lifeFor({ time: 'noon', weather: 'clear' }).birds, time: conditions.time } : port?.sounds ?? null,
    /** The soaring kite { x, y, z } while it is in the sky, else null. */
    get kite() { return life?.kite ?? null; },
    /** m up to which the camera must see: on the expressway one looks over the whole map from the mountain. */
    far: day ? 12000 : 1500,
    /** Where rain lands, or null: the ground everywhere. */
    rainAt: port?.rainAt ?? null,
    /** A roof over the road that keeps rain off (js/fx/rain.js `roof`), or null. */
    roof: port?.roof ?? null,
    /** How open the sky is above a place: 0 under a roof, 1 outside. Null: open everywhere. */
    openAt: port?.openAt ?? null,
    /** 0..1: under a roof that is open to one side (a gallery in the mountains): dry, and half the sound of a tunnel. */
    coverAt: port?.coverAt ?? (() => 0),
    /** 0..1: drops that fall from wet trees after the rain. */
    dripAt: port?.dripAt ?? (() => 0),
    /** Tunnels of an expressway, else null: closedAt(x, z): nothing of the outside shows; eyeAt(x, z): exposure of an eye used to the dark; flash(flames): the car's flames light the road and the walls; tubes: uniforms of tubeLight.js. */
    tunnels: port?.tubes ? { closedAt: port.closedAt, eyeAt: port.eyeAt, flash: port.flash, beacon: port.beacon, noise: tex.noise, tubes: port.tubes, bangs: port.bangs ?? [] } : null,
    /** Cars parked beside an expressway (js/game/traffic.js shape), or null. */
    parked: port?.parked ?? null,
    /** Light streaks on a wet road, or null when dry: update(camera, lamps, wet). */
    streaks,
    /** Real street lamp lights (for their streaks); userData.streak: [r, g, b, power per intensity] when it is not a warm street lamp. */
    streetLights: port?.streetLights ?? scenery.streetLights ?? [],
    /** The still sun shadow (sunShadow.js: texture, matrix), or null when the sun does not come through. */
    get sunShadow() { return day && !(mood.sunIntensity > SHINES) ? null : shade?.baked ?? null; },
    /** Move sky, shadows and lamp lights along. Safe with dt = 0. */
    update(dt, focus) { if (day) day.up = Math.min(1, Math.max(0, (focus.y - 40) / 230)), day.y = focus.y; moved = !!day?.step(dt); if (moved) follow(dt, day.leapt); stepWind(dt); sky.update(dt, focus); walls.update(focus); scenery.update(focus); port?.update(dt, focus); places?.update(dt, focus); roadside?.update(focus); vista?.update(dt, focus); life?.update(dt, focus); },
    dispose() {
      for (const p of parts) p.dispose();
      roadWet.value = 0; roadCover.value = 1; roadSpray.value = 0;
      for (const t of [tex.asphalt.map, tex.asphalt.normalMap, tex.grass, tex.gravel, tex.noise]) t.dispose();
    },
  };
}
