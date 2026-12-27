// The Akagane Expressway (def.place 'expressway'): deck with its shoulders, the other carriageway behind the barrier, pillars, the
// tunnels (tunnel.js), the coast (coast.js), the city (city.js), the sea (sea.js) and the mountain (mountain.js)
// (docs/superpowers/specs/2026-12-25-akagane-expressway-design.md).
import * as THREE from 'three';
import { asphaltMaterial, dryingRoad, strip } from '../road.js';
import { scatter } from '../instances.js';
import { tierSettings } from '../quality.js';
import { OTHER_SIDE } from './oncoming.js';
import { createTubeLights, depthIn, lampColor, roadInTubes, tubeUniforms } from './tubeLight.js';
import { createTunnels } from './tunnel.js';
import { createStations } from './station.js';
import { STREET, STREET_COLOR, STREET_POWER, streetEvery, postLamps, lampMap, createPosts } from './streetLamps.js';
import { barrierMaterial } from './surfaces.js';
import { coastSteps } from './coast.js';
import { SWAP } from './day.js';
import { createSea } from './sea.js';
import { citySteps } from './city.js';
import { createRoadside } from './roadside.js';
import { summitLamps } from './summitGate.js';
import { createHighland, highlandLamps } from './highlandBuild.js';
import { FALL } from './highland.js';
import { createHeights } from './heights.js';
import { createWisps, dripOf } from './wisps.js';
import { createPassNature } from './passNatureBuild.js';
import { createPassBridge } from './passBridge.js';
import { hamletLamps } from './passVillage.js';
import { createPassVillage } from './passVillageBuild.js';
import { createPassRailway } from './passRailway.js';
import { createPassEdge } from './passEdgeBuild.js';
import { createPassSites, galleryCover, galleryLamps, galleryRoof } from './passSites.js';
import { createWays } from './ways.js';
import { createLandmarks } from './landmarks.js';
import { createVillages } from './village.js';
import { createRoadDetail } from './roadDetail.js';
import { createRoutes, dashed } from './routeRoads.js';
import { crossings } from '../../track/routes.js';
import { edgeAt } from './junctions.js';
import { smooth } from '../noise.js';
import { createLand, reach } from './shore.js';
import { STATION } from '../../track/stations.js';
import { BRIDGE, createBridge } from './bridge.js';
import { createBridgeShow } from './bridgeShow.js';
import { createBay } from './bay.js';
import { createFireworks } from './fireworks.js';
import { createMountain } from './mountain.js';
import { createBreakers, piersOf } from './breakers.js';
import { createBolt } from './bolt.js';
import { power, powerAt, setPower, POWER_GLSL } from './power.js';
import { CITY } from './cityPlan.js';
import { createGlows } from '../port/glow.js';
import { followSkyAt } from './skyAt.js';

const GROUND = -10;              // m, the flat ground of the first stage
const CHUNK = 150, HIDE = 1500;  // m of road per piece; pieces farther away are not drawn
const DEPTH = 1.5;               // thickness of the deck
const PILLARS = 45;              // m between two pairs of pillars
/** A strike into the city: chance per flash while the car is near the city or in it, and elsewhere; s between two of them; m ahead of the car. */
const STRIKE = { near: 0.6, far: 0.1, pause: 150, ahead: [380, 700] };
const FLASH = 22;                // cd of a full pop: it lights the walls of a tunnel, softened close by

/**
 * @param {THREE.Scene} scene
 * @param {object} track contract Track
 * @param {object} tex the world's textures
 * @param {object} mood the look of time and weather (js/world/moods.js)
 * @returns same shape as js/world/port/port.js, as far as js/world/world.js needs it
 */
/** m from the centre line to the barrier per sample of the road: [left, right]. */
export function barrierEdges(track) {
  const n = track.points.length, edges = [new Float32Array(n).fill(track.def.width / 2 + track.def.runoff), new Float32Array(n).fill(track.def.width / 2 + track.def.runoff)], at = {};
  for (const w of track.walls) if (!w.solid) for (const [x, z] of [[w.x1, w.z1], [(w.x1 + w.x2) / 2, (w.z1 + w.z2) / 2]]) {
    const p = track.project(x, z, undefined, at); if (track.routeOf(p.dist)) continue;
    const i = Math.round(p.dist / track.length * n) % n, side = edges[p.lateral > 0 ? 0 : 1];
    for (let k = -4; k <= 4; k++) side[(i + k + n) % n] = Math.abs(p.lateral);
  }
  return edges;
}

/** Stretches of the ring's left edge line that one may cross. */
const brokenLines = (track) => [...crossings(track).filter(([a]) => a < track.length), ...track.stations.filter((s) => s.at < track.length).flatMap((s) => [[s.at - STATION.long + 12, s.at - STATION.split], [s.at + STATION.split, s.at + STATION.long - 12]])].flatMap(([a, b]) => { const L = track.length; return b <= L && a >= 0 ? [[a, b]] : a >= L ? [[a - L, b - L]] : [[a, L], [0, b - L]]; });

/** In steps: js/track/steps.js. */
export function* expresswaySteps(scene, track, tex, day, detail = tierSettings('medium').expressway) {
  const { look: mood, lamps: level } = day;
  const group = new THREE.Group(), trash = [], pieces = [], keep = (x) => { trash.push(x); return x; };
  group.name = 'expressway';
  const pts = track.points, n = pts.length, half = track.def.width / 2, wall = half + track.def.runoff, lanes = track.def.lanes;
  const tunnels = track.def.tunnels ?? [], tubes = tubeUniforms(tunnels, track), moving = new THREE.Group();
  const every = streetEvery(track.length), lights = createTubeLights(moving, track, tunnels, { ...STREET, every, power: STREET_POWER, color: STREET_COLOR, level: level.street });
  const lamps = postLamps(track), low = [...summitLamps(track), ...highlandLamps(track), ...galleryLamps(track), ...hamletLamps(track, createLand(track))], map = lampMap([...lamps, ...low], track, { level: level.street });
  tubes.uStreet.value.set(every, STREET.mid, STREET.arm, STREET.high);
  const inTunnel = (d, room) => depthIn(tunnels, d) > room;
  // createRoad() owns and frees `ground`. The mirror picture of the sky in a wet road is not dimmed with the car's (update below).
  const asphalt = (open) => { const m = roadInTubes(dryingRoad(asphaltMaterial(tex.asphalt, tex.noise, track.length, -1e6, 0, lanes), lanes), tubes); m.envMap = scene.environment; m.envMapIntensity = mood.env; return dashed(m, open); };
  const ground = asphalt(brokenLines(track)), other = keep(asphalt([]));
  const concrete = keep(barrierMaterial(map, tex.noise, true));

  const add = (g, m, from, order = -1) => {
    const mesh = new THREE.Mesh(keep(g), m), mid = pts[Math.min(n - 1, from + CHUNK / 2)];
    mesh.receiveShadow = true; mesh.renderOrder = order;
    group.add(mesh);
    pieces.push({ mesh, x: mid.x, z: mid.z });
    return mesh;
  };
  // Outline across both carriageways, from the left edge to the right one: lateral, height over the road.
  const out = wall + 0.45, far = -OTHER_SIDE - out, W = OTHER_SIDE - wall;
  const DECK = [[wall - 0.6, 0.02], [out, 0.02], [out, -DEPTH], [far, -DEPTH], [far, 1], [far + 0.35, 1], [far + 0.35, 0.02]];
  const MIDDLE = [[-half - 0.1, 0.01], [-W + 0.1, 0.01]];
  const OUTER = [[-OTHER_SIDE - half + 0.1, 0.01], [far + 0.4, 0.01]];
  /** Where lanes open on the left their own tarmac lies there: the shoulder of the road goes under it. */
  const under = pts.map((p) => edgeAt(track, p.dist) > wall + 0.03);
  for (let from = 0; from < n; from += CHUNK) {
    yield;
    const rows = Math.min(CHUNK, n - from) + 1, at = (i) => pts[(from + i) % n];
    const band = (line) => {
      const g = strip(rows, line.length, false, (i, j, o) => {
        const p = at(i), [lat, y] = line[j];
        o.x = p.x + p.nx * lat; o.z = p.z + p.nz * lat; o.y = (Math.abs(lat) < wall ? track.heightAt(o.x, o.z) : p.y) + y;
        if (lat >= half - 0.1 && under[(from + i) % n]) o.y = Math.min(p.y, track.heightAt(o.x, o.z)) - (lat < half ? 0.02 : 0.4);
      });
      g.computeVertexNormals();
      return g;
    };
    add(band(DECK), concrete, from, 0); add(band(MIDDLE), concrete, from, 0); add(band(OUTER), concrete, from, 0);
    add(band([[half - 0.1, 0.01], [wall - 0.6, 0.02]]), concrete, from, 0);
    // The other carriageway: the same road, driven the other way.
    const g = strip(rows, 9, false, (i, j, o) => {
      const p = at(i), lat = (j / 8 * 2 - 1) * (half + 0.04);
      o.x = p.x + p.nx * (lat - OTHER_SIDE); o.z = p.z + p.nz * (lat - OTHER_SIDE); o.y = p.y;
      o.e[0] = lat; o.e[1] = from + i >= n ? track.length : p.dist; o.e[2] = half; o.e[3] = 0;
    }, 'aRoad');
    g.computeVertexNormals();
    add(g, other, from);
  }

  // ---- coast, sea and far country
  yield 'Coast and mountains';
  const clock = { value: 0 }, coast = yield* coastSteps(group, track, tex, mood, detail, map), { land } = coast;
  // Fireworks only in the dark and under a sky that lets them be seen.
  const fair = () => level.street.value > 0.9 && !(mood.rain > 0) && !(mood.wind > 0.21) && mood.fog.far > 500, rockets = createFireworks(track, { sparks: Math.round(150 * Math.min(1.1, detail.fittings)) });
  yield;
  const piers = piersOf(track), sea = createSea(mood, { fire: rockets.fire, time: clock, noise: tex.noise, inland: land.inland, detail: detail.waves, piers, renderer: scene.userData.renderer }), mountain = createMountain(mood, tex.noise, mood.clear ?? 1, detail.ridges);
  group.add(sea.mesh, mountain.mesh);
  group.add(rockets.points);
  yield;
  const bridge = createBridge(group, track, level.street, clock, { map, noise: tex.noise }), show = createBridgeShow(group, track, { map, noise: tex.noise, on: level.show, mood, share: detail.fittings });
  yield;
  const bay = createBay(group, track, land, { map, noise: tex.noise, lamps: level, mood, time: clock, share: Math.min(1, detail.fittings) });
  yield 'City'; const city = yield* citySteps(group, track, land, { map, noise: tex.noise, mood, lamps: level, time: clock, detail });
  yield;
  const ways = createWays(group, city.plan.ways, { map, noise: tex.noise, on: level.built, ground: GROUND }), standing = [];
  yield;
  const marks = createLandmarks(group, track, land, { map, noise: tex.noise, on: level.built, ground: GROUND });
  yield;
  const villages = createVillages(group, coast.villages, { map, noise: tex.noise, on: level.built }), little = createRoadDetail(group, track, { map, noise: tex.noise, on: level.built, share: detail.fittings });
  yield;
  const roadside = createRoadside(group, track, { map, noise: tex.noise, lit: level.built, onDam: land.onDam });
  yield 'Mountain roads';
  const highland = createHighland(group, track, land, { map, noise: tex.noise, on: level.built, mood, day, ground: coast.ground, share: detail.fittings, cast: detail.cast });
  yield;
  const heights = createHeights(group, track, land, { map, noise: tex.noise, level, mood, day, time: clock, share: detail.fittings });
  yield;
  const sites = createPassSites(group, track, land, { mat: highland.mat, geometryOf: highland.geometryOf, ground: coast.ground, cast: detail.cast }), coverOf = galleryCover(track), wisps = createWisps(group, track, land, { mood, noise: tex.noise, time: clock, day, share: detail.fittings });
  yield;
  const edge = createPassEdge(group, track, land, { ground: coast.ground, noise: tex.noise, share: detail.fittings, cast: detail.cast, ledges: sites.ledges });
  yield;
  const nature = createPassNature(group, track, land, coast.nature, { noise: tex.noise, mood, ground: coast.ground, share: detail.fittings, cast: detail.cast }), sky = createPassBridge(group, track, land, { map, noise: tex.noise, on: level.built, cast: detail.cast });
  yield;
  const hamlet = createPassVillage(group, track, land, { map, noise: tex.noise, on: level.built, mood, time: clock, share: detail.fittings, cast: detail.cast }), railway = createPassRailway(group, land, { map, noise: tex.noise, on: level.built, cast: detail.cast });
  const outside = [nature.root, edge.root, sky.root, hamlet.root, railway.root, highland.root, sites.root, heights.root, coast.root, roadside.root, city.root, ways.root, marks.root, villages.root, little.root, bridge.root, show.root, bay.root, sea.mesh, mountain.mesh];
  yield;
  const posts = createPosts(group, track, map, level.street), routes = createRoutes(group, track, land, { tex, map, concrete, mood });
  outside.push(routes.root);
  // Beacons flash by day too; lamps only burn in the dark.
  const points = [coast, city, ways, marks, villages, bridge, bay, highland, heights, sites, sky, hamlet].flatMap((o) => o.glows), beacons = createGlows(points.filter((g) => !g.lamp), clock, { haze: 0.5 }), grid = { uniform: power, glsl: POWER_GLSL };
  const glows = createGlows([...points.filter((g) => g.lamp), ...lamps.map(({ x, y, z }) => ({ x, y: y - 0.05, z, color: [1.5, 0.95, 0.48], size: 1.5, street: true })), ...summitLamps(track).map(({ x, y, z }) => ({ x, y, z, color: [1.1, 0.72, 0.38], size: 0.9, own: true }))], clock, { haze: 0.5, power: grid });
  const breakers = createBreakers(group, track, { piers, time: clock, mood, street: level.street, sea, count: detail.spray }), bolt = createBolt(group);
  group.add(glows.points, beacons.points); outside.push(glows.points, beacons.points);

  yield;
  // ---- pillars down to the ground
  const items = [], m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), s = new THREE.Vector3();
  for (let d = 0; d < track.length - 20; d += PILLARS) {
    const p = track.pointAt(d);
    if (inTunnel(d, 0) || land.onDam(d) || (d > BRIDGE.from - 5 && d < BRIDGE.to)) continue;
    for (const lat of [0, -OTHER_SIDE]) {
      const h = p.y - DEPTH - GROUND;
      if (h < 0.5) continue;
      items.push({ m: m4.compose(v.set(p.x + p.nx * lat, GROUND, p.z + p.nz * lat), q.setFromAxisAngle(Y, Math.atan2(p.tx, p.tz)), s.set(1, h, 1)).clone() });
    }
  }
  const pillars = scatter(group, [{ geometry: keep(new THREE.BoxGeometry(5, 1, 1.9).translate(0, 0.5, 0)), material: concrete }], items, { cell: 300, hideAt: HIDE });

  yield;
  const tunnel = createTunnels(group, track, tubes, { map, noise: tex.noise, ground: GROUND, edges: barrierEdges(track), land: coast.ground });
  // A station that loses its power keeps its emergency lamps. The two in the city lie far apart: one level does for both.
  const own = { station: { value: 0 }, yard: { value: 0 } }, pumps = (track.stations ?? []).map((s) => { const p = track.pointAt(s.at, {}); return { at: s.at, x: p.x, z: p.z }; });
  yield;
  const stations = createStations(group, track, tex, mood, { ...level, ...own }, GROUND, map);
  scene.add(group);
  yield;
  // Nothing here moves but the ship under the bridge, the wheel and the turbines: the places of the rest are worked out once, not in
  // every pass of every frame.
  group.updateMatrixWorld(true);
  group.updateMatrixWorld = () => { bridge.root.updateMatrixWorld(); marks.root.updateMatrixWorld(); };

  scene.userData.tube = new THREE.Vector4(); // for the mirrors without a picture (js/car/mirrors.js)
  const flashAt = {}, spot = {}, depthAt = (x, z) => depthIn(tunnels, track.project(x, z, undefined, spot).dist);
  const openAt = (x, z) => 1 - Math.min(1, Math.max(0, (depthAt(x, z) + 2) / 24));

  day.special.aim = (u, v) => cityPoint(CITY.from + u * (CITY.to - CITY.from), v);
  let here = 0, rest = 0, lit = 0, hits = day.special.hits, struck = false; const focusAt = { x: 0, y: 0, z: 0 };
  /** Lightning. It may hit the city: then a quarter there goes dark. @returns {number} brightness of the flash */
  function strike(strength, rnd) {
    lit = Math.max(lit, strength);
    if (strength < 0.6) return strength; // only a flicker after a strike
    const high = heights.strike(bolt, strength, focusAt, rnd); if (high) return high;
    const { special } = day, near = here > CITY.from - 1500 && here < CITY.to - 300;
    if (!special.on || day.clock || special.out.r || rest > 0 || level.city.value < 0.55 || Math.random() > (near ? STRIKE.near : STRIKE.far)) return strength;
    return blackout(near ? here + STRIKE.ahead[0] + Math.random() * (STRIKE.ahead[1] - STRIKE.ahead[0]) : CITY.from + Math.random() * (CITY.to - CITY.from));
  }
  /** A place beside the road, that many m along it; v 0..1: which side, how far. */
  function cityPoint(at, v) { const p = track.pointAt(Math.min(CITY.to - 450, Math.max(CITY.from + 450, at)), {}), side = (v < 0.5 ? 1 : -1) * (70 + 90 * ((v * 2) % 1)); return { x: p.x + p.nx * side, z: p.z + p.nz * side }; }
  /** A strike beside the road, that many m along it. */
  function blackout(at) { const { x, z } = cityPoint(at, Math.random()); day.special.strike(x, z); return boltAt(x, z); }
  function boltAt(x, z) {
    let best = null, d = Infinity; for (const h of city.plan.houses) { const e = Math.hypot(h.x - x, h.z - z) - h.high; if (e < d) { d = e; best = h; } }
    bolt.strike(best.x, city.plan.ground + best.high, best.z); rest = STRIKE.pause; lit = 1.5;
    return 1.5;
  }

  /** The look has changed in place (day.js): what does not hold its values takes them again. */
  function follow() {
    setPower(day.special.out);
    let left = 1, close = Infinity; for (const s of pumps) { if (s.at > track.length) continue; const d = Math.abs(s.at - here); if (d < close) { close = d; left = powerAt(s.x, s.z); } }
    own.station.value = level.station.value * (0.1 + 0.9 * left); own.yard.value = level.yard.value * (0.04 + 0.96 * left);
    followSkyAt(mood); highland.follow(); nature.follow(); hamlet.follow(); heights.follow(); sea.follow(mood); mountain.follow(mood.clear, level.dark.value);
    tubes.uStreetLight.value.set(...STREET_COLOR).multiplyScalar(STREET_POWER * level.street.value);
    glows.amount.value = level.street.value; beacons.amount.value = 0.3 + 0.7 * level.built.value; coast.setLamp(level.street.value); coast.setSun(day.hour, mood.sunDir !== mood.moonDir && day.hour > SWAP.dawn && day.hour < SWAP.dusk);
    ground.envMapIntensity = other.envMapIntensity = mood.env; routes.follow(scene);
  }
  follow();
  const sung = { birds: 0, time: 'noon' };

  return {
    follow, strike, stormPace: heights.pace, blackout, powerAt,
    /** In a room: has a strike by its clock just hit the city? @returns {number} brightness of the flash, 0: no */
    struck() { if (!struck) return 0; struck = false; return boltAt(day.special.out.x, day.special.out.z); }, sprayOver: breakers.sprayOver,
    /** A sea at every pier of the bridge now. */
    burst: breakers.burst,
    /** What the sea sounds like under the bridge (world.nature). */
    sounds: Object.assign(breakers.sounds, {
      water: [...land.falls, ...(land.high ? [FALL] : [])].flatMap((f) => [{ kind: 'cascade', points: [0, 0.3, 0.7].map((k) => ({ x: f.x, y: f.pool + (f.lip - f.pool) * k, z: f.z })) }]),
      // Birds of the mountains, by day and in dry weather.
      live: (ear) => { const h = day.hour; sung.birds = 0.8 * smooth(45, 130, ear.y) * (1 - Math.min(1, 1.6 * (mood.rain ?? 0))) * smooth(4.4, 5.4, h) * smooth(19.6, 18.6, h); sung.time = h < 9 ? 'morning' : h < 14 ? 'noon' : h < 17 ? 'afternoon' : 'dusk'; return sung; },
    }),
    terrain: { heightAt: track.heightAt, material: null, fillAttr: null, tallest: 30, update() {}, dispose() {} },
    groundMaterial: ground, moving, tubes,
    /** The barriers beside the road (js/world/walls.js). */
    wallMaterial: () => barrierMaterial(map, tex.noise),
    /** Lamps along the road, for the light in the air. */
    lamps: lamps.map(({ x, y, z }) => ({ x, y, z, street: true })),
    /** Cars that stand at the fuel stations, and those on the roads that cross above. */
    parked: standing,
    /** Lamps near the car: they light its smoke. */
    streetLights: lights.list,
    /** 1 under the open sky, 0 in a tunnel; closedAt: so deep inside that nothing of the outside shows. */
    /** 0..1: under the roof of the gallery in the mountains, open to one side. */
    dripAt(x, z) { const { dist } = track.project(x, z, undefined, spot), o = track.routeOf(dist), { water, rain } = day.weather; return o?.id === 'lookout' ? dripOf(dist - o.base, { rain, wet: water.film * water.cover }) : 0; },
    coverAt: (x, z) => coverOf(track.project(x, z, undefined, spot).dist), roof: galleryRoof(track),
    openAt, closedAt: (x, z) => depthAt(x, z) > 170,
    /** Light of the car's flames on road, walls and traffic. @param {{ light: THREE.PointLight, shine: number }} flames js/car/flames.js */
    flash({ light, shine }) {
      const u = tubes.uFlash.value, c = tubes.uFlashColor.value;
      if (!(shine > 0.004) || !light) { c.set(0, 0, 0); return; }
      light.getWorldPosition(u);
      const p = track.project(u.x, u.z, undefined, spot);
      u.set(p.lateral, u.y - track.pointAt(p.dist, flashAt).y + 0.35, p.dist);
      c.set(light.color.r, light.color.g, light.color.b).multiplyScalar(FLASH * shine);
    },
    /** Blue light of a patrol car, where no flame shines. @param {{ s, l, y, color }|null} b works.js */
    beacon(b) { const c = tubes.uFlashColor.value; if (b && c.x + c.z === 0) { tubes.uFlash.value.set(b.l, b.y, b.s); c.set(...b.color); } },
    /** Bursts of the fireworks in this frame: { power, delay } for the sound. */
    bangs: rockets.bangs,
    /** How the eye gets used to the dark, against the brightness outside. */
    eyeAt: (x, z) => 1 + (mood.eye - 1) * (1 - openAt(x, z)),
    update(dt, focus) {
      const age = day.clock?.age() ?? null; clock.value = (age ?? clock.value + dt) % 3600; // in a room ships, wheel, train and fireworks go by its clock
      if (day.special.hits !== hits) { hits = day.special.hits; struck = day.special.shared && day.special.since < 1; } // not one from before the own arrival
      pillars.update(focus); coast.update(focus); bridge.update(); show.update(dt); bay.update(dt, focus, age); city.update(focus); roadside.update(focus); ways.update(dt, focus); marks.update(dt); villages.update(focus); highland.update(dt, focus); sites.update(focus); nature.update(dt, focus); edge.update(focus); sky.update(focus); hamlet.update(focus); railway.update(dt, focus, age); wisps.update(dt); focusAt.x = focus.x; focusAt.y = focus.y; focusAt.z = focus.z; heights.update(dt, focus, lit); little.update(focus); routes.update(focus);
      standing.length = 0; for (const list of [stations.parked, highland.parked, ways.cars]) for (const o of list) standing.push(o); posts.update(focus);
      const { dist, lateral } = track.project(focus.x, focus.z, undefined, spot), open = openAt(focus.x, focus.z);
      // On a route: what goes by the place on the ring takes where that route leaves or joins; the ring's lamps fade with the way to it.
      const ring = track.ringDist(dist); let beside = 1; if (ring !== dist) { const p = track.pointAt(ring, flashAt); beside = 1 - Math.min(1, Math.max(0, (Math.hypot(p.x - focus.x, p.z - focus.z) - 14) / 40)); }
      here = ring; rest = Math.max(0, rest - dt); lit = Math.max(0, lit - lit * 9 * dt - 0.02 * dt);
      sea.update(dt, focus); breakers.update(dt, mood.waves ?? 0, ring, lit); bolt.update(dt);
      lights.update(ring); if (beside < 1) for (const l of lights.list) l.intensity *= beside; rockets.update(dt, ring, fair(), level.dark.value, day.clock);
      stations.update(focus); stations.light(lights.list, dist, lateral);
      tubes.uTubeEye.value = 1 - open;
      if (open < 1) scene.userData.tube.set(...lampColor(tunnels.find((t) => dist > t.from - 20 && dist < t.to + 20) ?? tunnels[0]), 1 - open); else scene.userData.tube.w = 0;
      const closed = depthIn(tunnels, dist) > 170;
      tunnel.setClosed(closed);
      for (const o of outside) o.visible = !closed && (o !== mountain.mesh || mood.clear > 0.02) && (o !== glows.points || level.street.value > 0) && (o !== highland.root || highland.near());
      if (closed && wisps.mesh) wisps.mesh.visible = false;
      // The car mirrors and gathers less sky inside. What else has a sky of its own keeps it: it may lie outside.
      scene.environmentIntensity = mood.env * (0.07 + 0.93 * open * open);
      scene.userData.smoke?.userData.setShade(0.05 + 0.95 * open);
      const far = reach(HIDE, focus.y) ** 2; for (let i = 0; i < pieces.length; i++) { const o = pieces[i], dx = o.x - focus.x, dz = o.z - focus.z; o.mesh.visible = dx * dx + dz * dz < far; }
    },
    dispose() { nature.dispose(); edge.dispose(); sky.dispose(); hamlet.dispose(); railway.dispose(); sites.dispose(); wisps.dispose(); scene.remove(group, moving); breakers.dispose(); bolt.dispose(); setPower({ x: 0, z: 0, r: 0, left: 1 }); scene.environmentIntensity = mood.env; scene.userData.smoke?.userData.setShade(1); delete scene.userData.tube; tunnel.dispose(); stations.dispose(); coast.dispose(); routes.dispose(); highland.dispose(); heights.dispose(); bridge.dispose(); show.dispose(); bay.dispose(); beacons.dispose(); rockets.dispose(); city.dispose(); roadside.dispose(); ways.dispose(); marks.dispose(); villages.dispose(); little.dispose(); posts.dispose(); map.dispose(); sea.dispose(); mountain.dispose(); glows.dispose(); tubes.uTubeWay.value.dispose(); pillars.dispose(); for (const t of trash) t.dispose(); },
  };
}
