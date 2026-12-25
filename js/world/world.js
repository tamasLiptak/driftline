// Static world for any contract Track: sky, light, ground, road, barriers, scenery.
// The time of day and weather pick light, sky and fog (moods.js conditionsMood; default: the track's own
// mood, clear); `track.def.kind` picks the scenery.
import { createSky } from './sky.js';
import { createRoad, roadWet } from './road.js';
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
import { createExpressway } from './expressway/expressway.js';
import { seaAir } from './expressway/look.js';
import { sceneryKind, sceneryQuality, tierSettings } from './quality.js';
import { bakeSunShadow } from './sunShadow.js';
import { loadPhotos } from './photos.js';
import { conditionsMood } from './moods.js';
import { cleanConditions, moodOfTime } from './conditions.js';
import { skyLight, skyRadiance } from './matte.js';
import { setWind, stepWind } from './foliage.js';
import { asphaltTextures, grassTexture, gravelTexture, noiseTexture } from './textures.js';

/** Sun (or moon) weaker than this throws no shadow worth drawing: rain, storm. */
const FAINT = 0.12;

/**
 * Draw the sun shadow of the whole world (sunShadow.js). The leaves are cut out by a photo: when it arrives after the
 * world was built (only at the very start of the page), the shadow is drawn once more.
 */
function stillShadow(scene, track, terrain, mood, size, roots, trees) {
  const renderer = scene.userData.renderer;
  if (!renderer || mood.sunIntensity < FAINT) return null;
  const b = track.bounds, bounds = { ...b, minY: Infinity, maxY: -Infinity }, STEPS = 24;
  for (let i = 0; i <= STEPS; i++) for (let j = 0; j <= STEPS; j++) {
    const y = terrain.heightAt(b.minX + (b.maxX - b.minX) * i / STEPS, b.minZ + (b.maxZ - b.minZ) * j / STEPS);
    bounds.minY = Math.min(bounds.minY, y - 8); bounds.maxY = Math.max(bounds.maxY, y + (terrain.tallest ?? 26)); // trees stand on it
  }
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
export function createWorld(scene, track, { quality: tier = 'medium', time, weather } = {}) {
  // The tier only changes the density of a pass and of a place (def.place); plain circuits keep their scenery on every tier.
  const pass = track.def?.kind === 'pass', stood = new Set(scene.children);
  const quality = sceneryQuality(sceneryKind(track.def), tier);
  const conditions = cleanConditions({ time, weather }, { mood: track.mood ?? track.def?.mood });
  const moodName = moodOfTime(conditions.time);
  const mood = (track.def?.place === 'harbour' ? portLook : track.def?.place === 'expressway' ? seaAir : (m) => m)(conditionsMood(conditions.time, conditions.weather));
  // Shared by every matte material and the dry asphalt; set before anything compiles.
  skyLight.value.copy(mood.skyLight);
  skyRadiance.value.copy(mood.skyRadiance);
  const tex = { asphalt: asphaltTextures(), grass: grassTexture(), gravel: gravelTexture(), noise: noiseTexture() };
  const sky = createSky(scene, quality, tex.noise, mood);
  // A port and an expressway bring their own ground, sea and lamps.
  const port = track.def?.place === 'harbour' ? createPort(scene, track, tex, mood, tierSettings(quality).port) : track.def?.place === 'expressway' ? createExpressway(scene, track, tex, mood, conditions.time, tierSettings(quality).expressway) : null;
  const terrain = port?.terrain ?? createTerrain(scene, track, tex), walls = createWalls(scene, track, port?.wallMaterial);
  const scenery = createScenery(scene, track, terrain, quality, mood);
  const road = createRoad(scene, track, tex, terrain.material, terrain.fillAttr, port?.groundMaterial);
  setWind(mood.wind);
  roadWet.value = mood.wet ?? 0;
  road.setWet(mood.wet ?? 0);
  const parts = [sky, terrain, road, walls, scenery];
  // Wet weather: puddle patches where the physics has them, and light streaks fed each frame (streaks.update).
  const puddles = hasPuddles(conditions.weather) && track.puddles?.length ? createPuddles(scene, track, { lean: !!port?.wetMap }) : null;
  const streaks = mood.wet > 0 ? createStreaks(scene, { mirror: !port?.wetMap, only: port?.wetMap ?? null }) : null;
  if (puddles) parts.push(puddles);
  if (streaks) parts.push(streaks);
  // Places first: they say where the forest and the roadside leave room.
  const places = pass ? createPlaces(scene, track, terrain, quality, mood) : null;
  const roadside = pass ? createRoadside(scene, track, terrain, quality, mood, places.taken) : null;
  const vista = pass ? createVista(scene, track, terrain, quality, mood) : null;
  const still = scene.children.filter((o) => !stood.has(o)); // the world so far; what comes after it moves
  if (port) { if (port.moving) scene.add(port.moving); parts.push(port); }
  const life = pass ? createLife(scene, track, quality, conditions) : null;
  for (const p of [places, roadside, vista, life]) if (p) parts.push(p);
  sky.setShadowReach(roadside ? roadside.trees.shadowReach : Infinity);
  const shade = stillShadow(scene, track, terrain, mood, tierSettings(quality).farShadow, still, roadside?.trees);
  if (shade) parts.push(shade);
  return {
    /** True at dusk, at night and in heavy rain: cars drive with their headlights on. */
    headlights: mood.headlights,
    /** Mood table key of the time ('day' at noon). */
    mood: moodName,
    /** The full look: the time's mood with the weather layer (moods.js Mood: wet, rain, wind, lightning). */
    look: mood,
    conditions,
    /** Lightning flash of the sky (storm). */
    flash: (power) => sky.flash(power),
    /** How bright the flash is now, 0..1.5. */
    get flashLevel() { return sky.flashLevel; },
    /** Lamps that are lit, for the light in the air (js/fx/air.js): { x, y, z, street?, power? }. */
    lamps: [...(scenery.lampHeads ?? []).map(({ x, y, z }) => ({ x, y, z, street: true })), ...(places?.lamps ?? []), ...(port?.lamps ?? [])],
    /** What can be heard along the track (js/audio/audio.js setNature), or null. Pass: its water, how many birds are about 0..1, the time. Port: its places and shots. */
    nature: pass ? { water: places.water, birds: lifeFor(conditions).birds / lifeFor({ time: 'noon', weather: 'clear' }).birds, time: conditions.time } : port?.sounds ?? null,
    /** The soaring kite { x, y, z } while it is in the sky, else null. */
    get kite() { return life?.kite ?? null; },
    /** Where rain lands, or null: the ground everywhere. */
    rainAt: port?.rainAt ?? null,
    /** A roof over the road that keeps rain off (js/fx/rain.js `roof`), or null. */
    roof: port?.roof ?? null,
    /** How open the sky is above a place: 0 under a roof, 1 outside. Null: open everywhere. */
    openAt: port?.openAt ?? null,
    /** Tunnels of an expressway, else null: closedAt(x, z): nothing of the outside shows; eyeAt(x, z): exposure of an eye used to the dark; flash(flames): the car's flames light the road and the walls; tubes: uniforms of tubeLight.js. */
    tunnels: port?.tubes ? { closedAt: port.closedAt, eyeAt: port.eyeAt, flash: port.flash, tubes: port.tubes, bangs: port.bangs ?? [] } : null,
    /** Cars parked beside an expressway (js/game/traffic.js shape), or null. */
    parked: port?.parked ?? null,
    /** Light streaks on a wet road, or null when dry: update(camera, lamps, wet). */
    streaks,
    /** Real street lamp lights (for their streaks); userData.streak: [r, g, b, power per intensity] when it is not a warm street lamp. */
    streetLights: port?.streetLights ?? scenery.streetLights ?? [],
    /** The still sun shadow (sunShadow.js: texture, matrix), or null when the sun does not come through. */
    get sunShadow() { return shade?.baked ?? null; },
    /** Move sky, shadows and lamp lights along. Safe with dt = 0. */
    update(dt, focus) { stepWind(dt); sky.update(dt, focus); walls.update(focus); scenery.update(focus); port?.update(dt, focus); places?.update(dt, focus); roadside?.update(focus); vista?.update(dt, focus); life?.update(dt, focus); },
    dispose() {
      for (const p of parts) p.dispose();
      roadWet.value = 0;
      for (const t of [tex.asphalt.map, tex.asphalt.normalMap, tex.grass, tex.gravel, tex.noise]) t.dispose();
    },
  };
}
