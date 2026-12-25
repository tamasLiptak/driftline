// The Akagane Expressway (def.place 'expressway'): deck with its shoulders, the other carriageway behind the barrier, pillars, the
// tunnels (tunnel.js), the coast (coast.js), the city (city.js), the sea (sea.js) and the mountain (mountain.js)
// (docs/superpowers/specs/2026-12-25-akagane-expressway-design.md).
import * as THREE from 'three';
import { asphaltMaterial, strip } from '../road.js';
import { scatter } from '../instances.js';
import { tierSettings } from '../quality.js';
import { OTHER_SIDE } from './oncoming.js';
import { createTubeLights, depthIn, lampColor, roadInTubes, tubeUniforms } from './tubeLight.js';
import { createTunnels } from './tunnel.js';
import { createStations } from './station.js';
import { STREET, STREET_COLOR, STREET_POWER, streetEvery, postLamps, lampMap, createPosts } from './streetLamps.js';
import { barrierMaterial } from './surfaces.js';
import { createCoast } from './coast.js';
import { createSea } from './sea.js';
import { createCity } from './city.js';
import { createRoadside } from './roadside.js';
import { createWays } from './ways.js';
import { createLandmarks } from './landmarks.js';
import { createVillages } from './village.js';
import { createRoadDetail } from './roadDetail.js';
import { BRIDGE, createBridge } from './bridge.js';
import { createBridgeShow } from './bridgeShow.js';
import { createBay } from './bay.js';
import { createFireworks } from './fireworks.js';
import { createMountain } from './mountain.js';
import { createGlows } from '../port/glow.js';

const GROUND = -10;              // m, the flat ground of the first stage
const CHUNK = 150, HIDE = 1500;  // m of road per piece; pieces farther away are not drawn
const DEPTH = 1.5;               // thickness of the deck
const PILLARS = 45;              // m between two pairs of pillars
const FLASH = 22;                // cd of a full pop: it lights the walls of a tunnel, softened close by
const DARK_EYE = { morning: 1.35, noon: 1.7, afternoon: 1.5, dusk: 1.2, night: 1 }; // exposure deep inside a tunnel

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
    const p = track.project(x, z, undefined, at), i = Math.round(p.dist / track.length * n), side = edges[p.lateral > 0 ? 0 : 1];
    for (let k = -4; k <= 4; k++) side[(i + k + n) % n] = Math.abs(p.lateral);
  }
  return edges;
}

export function createExpressway(scene, track, tex, mood, time = 'dusk', detail = tierSettings('medium').expressway) {
  const group = new THREE.Group(), trash = [], pieces = [], keep = (x) => { trash.push(x); return x; };
  group.name = 'expressway';
  const pts = track.points, n = pts.length, half = track.def.width / 2, wall = half + track.def.runoff, lanes = track.def.lanes;
  const tunnels = track.def.tunnels ?? [], tubes = tubeUniforms(tunnels, track), moving = new THREE.Group(), lit = !!mood.lamps;
  const every = streetEvery(track.length), lights = createTubeLights(moving, track, tunnels, lit ? { ...STREET, every, power: STREET_POWER, color: STREET_COLOR } : null);
  const lamps = postLamps(track), map = lampMap(lamps, track, { on: lit });
  tubes.uStreet.value.set(every, STREET.mid, STREET.arm, STREET.high);
  if (lit) tubes.uStreetLight.value.set(...STREET_COLOR).multiplyScalar(STREET_POWER);
  const inTunnel = (d, room) => depthIn(tunnels, d) > room;
  // createRoad() owns and frees `ground`. The mirror picture of the sky in a wet road is not dimmed with the car's (update below).
  const asphalt = () => { const m = roadInTubes(asphaltMaterial(tex.asphalt, tex.noise, track.length, -1e6, 0, lanes), tubes); m.envMap = scene.environment; m.envMapIntensity = mood.env; return m; };
  const ground = asphalt(), other = keep(asphalt());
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
  for (let from = 0; from < n; from += CHUNK) {
    const rows = Math.min(CHUNK, n - from) + 1, at = (i) => pts[(from + i) % n];
    const band = (line) => {
      const g = strip(rows, line.length, false, (i, j, o) => {
        const p = at(i), [lat, y] = line[j];
        o.x = p.x + p.nx * lat; o.z = p.z + p.nz * lat; o.y = (Math.abs(lat) < wall ? track.heightAt(o.x, o.z) : p.y) + y;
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
  const clock = { value: 0 }, coast = createCoast(group, track, tex, mood, detail, map), { land } = coast;
  // Fireworks only in the dark and under a sky that lets them be seen.
  const dark = (mood.sky.moon ?? 0) > 0, rockets = lit && !(mood.rain > 0) && !(mood.wind > 0.2) && mood.fog.far > 500 ? createFireworks(track, { sparks: Math.round(150 * Math.min(1.1, detail.fittings)), dark }) : null;
  const sea = createSea(mood, { fire: rockets?.fire, time: clock, noise: tex.noise, inland: land.inland, detail: detail.waves }), mountain = createMountain(mood, tex.noise, mood.clear ?? 1, detail.ridges);
  group.add(sea.mesh, mountain.mesh);
  if (rockets) group.add(rockets.points);
  const bridge = createBridge(group, track, mood, clock, { map, noise: tex.noise }), show = createBridgeShow(group, track, { map, noise: tex.noise, lit, dark, wind: mood.wind ?? 0, share: detail.fittings });
  const bay = createBay(group, track, land, { map, noise: tex.noise, lit, mood, share: Math.min(1, detail.fittings) });
  const city = createCity(group, track, land, { map, noise: tex.noise, mood, time: clock, detail });
  const ways = createWays(group, city.plan.ways, { map, noise: tex.noise, lit, ground: GROUND }), standing = [];
  const marks = createLandmarks(group, track, land, { map, noise: tex.noise, lit, ground: GROUND });
  const villages = createVillages(group, coast.villages, { map, noise: tex.noise, lit }), little = createRoadDetail(group, track, { map, noise: tex.noise, lit, share: detail.fittings });
  const roadside = createRoadside(group, track, { map, noise: tex.noise, lit, onDam: land.onDam });
  const outside = [coast.root, roadside.root, city.root, ways.root, marks.root, villages.root, little.root, bridge.root, show.root, bay.root, sea.mesh, mountain.mesh], shown = mountain.mesh.visible;
  const posts = createPosts(group, track, map, lit);
  const glows = createGlows([...coast.glows, ...city.glows, ...ways.glows, ...marks.glows, ...villages.glows, ...bridge.glows, ...bay.glows, ...(lit ? lamps.map(({ x, y, z }) => ({ x, y: y - 0.05, z, color: [1.5, 0.95, 0.48], size: 1.5 })) : [])], clock, { amount: mood.lamps ? 1 : 0.3, haze: 0.5 });
  group.add(glows.points); outside.push(glows.points);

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

  const tunnel = createTunnels(group, track, tubes, { noise: tex.noise, ground: GROUND, edges: barrierEdges(track) });
  const stations = createStations(group, track, tex, mood, GROUND);
  scene.add(group);
  // Nothing here moves but the ship under the bridge, the wheel and the turbines: the places of the rest are worked out once, not in
  // every pass of every frame.
  group.updateMatrixWorld(true);
  group.updateMatrixWorld = () => { bridge.root.updateMatrixWorld(); marks.root.updateMatrixWorld(); };

  scene.userData.tube = new THREE.Vector4(); // for the mirrors without a picture (js/car/mirrors.js)
  const flashAt = {}, spot = {}, depthAt = (x, z) => depthIn(tunnels, track.project(x, z, undefined, spot).dist);
  const openAt = (x, z) => 1 - Math.min(1, Math.max(0, (depthAt(x, z) + 2) / 24));

  return {
    terrain: { heightAt: track.heightAt, material: null, fillAttr: null, tallest: 30, update() {}, dispose() {} },
    groundMaterial: ground, moving, tubes,
    /** The barriers beside the road (js/world/walls.js). */
    wallMaterial: () => barrierMaterial(map, tex.noise),
    /** Lamps that are lit, for the light in the air. */
    lamps: lit ? lamps.map(({ x, y, z }) => ({ x, y, z, street: true })) : [],
    /** Cars that stand at the fuel stations, and those on the roads that cross above. */
    parked: standing,
    /** Lamps near the car: they light its smoke. */
    streetLights: lights.list,
    /** 1 under the open sky, 0 in a tunnel; closedAt: so deep inside that nothing of the outside shows. */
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
    /** Bursts of the fireworks in this frame: { power, delay } for the sound. */
    bangs: rockets?.bangs ?? [],
    /** How the eye gets used to the dark, against the brightness outside. */
    eyeAt: (x, z) => 1 + (DARK_EYE[time] - 1) * (1 - openAt(x, z)),
    update(dt, focus) {
      clock.value = (clock.value + dt) % 3600;
      pillars.update(focus); coast.update(focus); bridge.update(); show.update(dt); bay.update(dt, focus); city.update(focus); roadside.update(focus); ways.update(dt, focus); marks.update(dt); villages.update(focus); little.update(focus);
      standing.length = 0; for (const list of [stations.parked, ways.cars]) for (const o of list) standing.push(o); posts.update(focus);
      const { dist, lateral } = track.project(focus.x, focus.z, undefined, spot), open = openAt(focus.x, focus.z);
      lights.update(dist); rockets?.update(dt, dist);
      stations.update(focus); stations.light(lights.list, dist, lateral);
      tubes.uTubeEye.value = 1 - open;
      if (open < 1) scene.userData.tube.set(...lampColor(tunnels.find((t) => dist > t.from - 20 && dist < t.to + 20) ?? tunnels[0]), 1 - open); else scene.userData.tube.w = 0;
      const closed = depthIn(tunnels, dist) > 170;
      tunnel.setClosed(closed);
      for (const o of outside) o.visible = !closed && (o !== mountain.mesh || shown);
      // The car mirrors and gathers less sky inside. What else has a sky of its own keeps it: it may lie outside.
      scene.environmentIntensity = mood.env * (0.07 + 0.93 * open * open);
      scene.userData.smoke?.userData.setShade(0.05 + 0.95 * open);
      for (let i = 0; i < pieces.length; i++) { const o = pieces[i], dx = o.x - focus.x, dz = o.z - focus.z; o.mesh.visible = dx * dx + dz * dz < HIDE * HIDE; }
    },
    dispose() { scene.remove(group, moving); scene.environmentIntensity = mood.env; scene.userData.smoke?.userData.setShade(1); delete scene.userData.tube; tunnel.dispose(); stations.dispose(); coast.dispose(); bridge.dispose(); show.dispose(); bay.dispose(); rockets?.dispose(); city.dispose(); roadside.dispose(); ways.dispose(); marks.dispose(); villages.dispose(); little.dispose(); posts.dispose(); map.dispose(); sea.dispose(); mountain.dispose(); glows.dispose(); tubes.uTubeWay.value.dispose(); pillars.dispose(); for (const t of trash) t.dispose(); },
  };
}
