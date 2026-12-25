// The port around Hagane Harbor (def.place 'harbour'): ground, sea, lamps, cranes, ships, containers, and what moves there.
// plan.js says where things stand; models.js, machines.js, town.js and plant.js what they look like; light.js how the lamps light
// them; sea.js draws everything beyond the quay, inland.js everything behind the port.
import * as THREE from 'three';
import { scatter } from '../instances.js';
import { seeded } from '../noise.js';
import { groundMaterial, steelMaterial, wallMaterial, restShared } from './materials.js';
import { bakeLamps, createNearLights, blockers, lampArea } from './light.js';
import { createGlows, createWelding, weldOn } from './glow.js';
import { createSea } from './sea.js';
import { createSounds } from './sounds.js';
import { createInland } from './inland.js';
import { createHorizon } from './horizon.js';
import { Steel } from './build.js';
import { house, siloGeometry, bridgeGeometry, railcarGeometry, lanternGeometry } from './town.js';
import { plantGeometry } from './plant.js';
import { PROPS, propGeometry, rtgGeometry, goliathGeometry, turbineGeometry, rotorGeometry, gateGeometry, fenceGeometry } from './machines.js';
import { planPort, isSea, liftAt, truckAt, railcarAt, zoneAt, ZONES, BRIDGE, QUAY, CRANES, CRANE, SHIP, PASSING, LIFT, LIGHTHOUSE, SEA_LEVEL, SODIUM, WHITE, RAIL, YARD_SHIP, SHEDS, trainAt, wallAt } from './plan.js';
import { BOX_COLORS, containerGeometry, craneGeometry, trolleyGeometry, spreaderGeometry, shipGeometry, mastGeometry, highMastGeometry, quayGeometry, truckGeometry, lighthouseGeometry, shedGeometry, tankGeometry, hallGeometry, wagonGeometry, locoGeometry, railGeometry, slipwayGeometry } from './models.js';

const CAR_PAINT = [[0.5, 0.5, 0.48], [0.5, 0.5, 0.48], [0.3, 0.31, 0.33], [0.04, 0.04, 0.045], [0.04, 0.04, 0.045], [0.3, 0.02, 0.015], [0.02, 0.06, 0.2], [0.1, 0.14, 0.12]].map((c) => new THREE.Color(...c));

/** Concrete of the whole land, from the horizon to the edge of the quay. */
function yardGeometry() {
  const shape = new THREE.Shape(QUAY.map(([x, z]) => new THREE.Vector2(x, z)));
  shape.lineTo(-1300, -1300); shape.closePath();
  const g = new THREE.ShapeGeometry(shape), p = g.attributes.position, n = g.attributes.normal, road = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) { p.setXYZ(i, p.getX(i), 0, p.getY(i)); n.setXYZ(i, 0, 1, 0); road[i * 4 + 2] = 4000; road[i * 4 + 3] = 0; }
  // Seen from above the triangles must turn the other way.
  const idx = g.index.array, [a, b, c] = idx, turn = (p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a)) - (p.getZ(b) - p.getZ(a)) * (p.getX(c) - p.getX(a));
  if (turn > 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = t; }
  g.deleteAttribute('uv'); g.setAttribute('aRoad', new THREE.BufferAttribute(road, 4)); g.computeBoundingSphere();
  return g;
}

/**
 * @param {THREE.Scene} scene
 * @param {object} track contract Track
 * @param {object} tex the world's textures
 * @param {object} mood moods.js
 * @param {{ waves: number, spray: number, frames: number, props: number, puffs: number }} detail quality.js `port`
 * @returns {{ terrain, groundMaterial, wallMaterial(map), moving: THREE.Group, lamps, streetLights, update(dt, focus), dispose() }}
 *   moving: add it to the scene after the still sun shadow has its list of casters
 */
export function createPort(scene, track, tex, mood, detail) {
  const still = new THREE.Group(), moving = new THREE.Group(), trash = [], sets = [], glows = [], keep = (x) => { trash.push(x); return x; };
  still.name = 'port'; moving.name = 'port life';
  const plan = planPort(track), night = !!mood.lamps, time = { value: 0 }, rnd = seeded(5150);
  const h = plan.hall, solid = blockers([
    ...plan.stacks.map((s) => ({ ...s, w: 12.2, d: 2.44, top: s.y + 2.59 })), ...plan.sheds.map((s) => ({ ...s, w: SHEDS[s.size][0], d: SHEDS[s.size][1], top: s.size ? 7.5 : 11 })),
    ...plan.tanks.map((t) => ({ ...t, w: t.r * 1.7, d: t.r * 1.7, top: t.h })), { ...h, w: h.long, d: h.wide, top: h.high + 2 },
    ...plan.houses.map((o) => ({ ...o, top: 3.6 + (o.floors - 1) * 3.3 })), { ...plan.silo, w: 44, d: 21, top: 36 }, { ...plan.station, top: BRIDGE.y + 7 },
    ...plan.columns.map((o) => ({ ...o, w: o.r * 1.6, d: o.r * 1.6, top: o.h })),
  ], lampArea(track.bounds)), block = night ? solid : null;
  const light = keep(bakeLamps(plan.lamps, track.bounds, night, solid));
  const hall = { uHall: { value: new THREE.Vector4(h.x, h.z, Math.cos(h.yaw), -Math.sin(h.yaw)) }, uHallHalf: { value: new THREE.Vector2(h.long / 2, h.wide / 2) } };
  const ground = keep(groundMaterial(tex, light, track.length, hall)), edge = keep(edgeGround(track)), yardFloor = keep(groundMaterial(tex, light, track.length, hall, edge)), steel = keep(steelMaterial(tex, light, hall));
  const add = (parent, g, { cast = true, order = -2, material = steel } = {}) => {
    const mesh = new THREE.Mesh(g, material); mesh.castShadow = cast; mesh.receiveShadow = true; mesh.renderOrder = order; parent.add(mesh); return mesh;
  };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), Y = new THREE.Vector3(0, 1, 0), tint = BOX_COLORS.map((c) => new THREE.Color(...c));
  const item = (x, y, z, yaw = 0) => ({ m: new THREE.Matrix4().compose(p.set(x, y, z), q.setFromAxisAngle(Y, yaw), one) });
  const box = (b) => { const it = item(b.x, b.y, b.z, b.yaw ?? (rnd() < 0.5 ? 0 : Math.PI)); it.color = tint[(b.tone ?? -1) >= 0 ? b.tone % tint.length : Math.floor(rnd() * tint.length)]; return it; };

  const yard = add(still, keep(yardGeometry()), { cast: false, order: 0, material: yardFloor }); yard.name = 'yard';
  // Under the road, or the two would flicker through each other.
  yard.position.y = -0.02; yardFloor.polygonOffset = true; yardFloor.polygonOffsetFactor = 1; yardFloor.polygonOffsetUnits = 4;
  add(still, edge.geometry, { cast: false, order: 0, material: yardFloor }).name = 'road edges';
  add(still, keep(quayGeometry(QUAY)), { cast: false }).name = 'quay wall';

  // ---- lamp posts
  for (const color of new Set(plan.masts.map((m) => m.color))) {
    const list = plan.masts.filter((m) => m.color === color);
    if (list.length) sets.push(scatter(still, [{ geometry: keep(mastGeometry(list[0].h, list[0].arm, color)), material: steel }], list.map((m) => item(m.x, 0, m.z, m.yaw)), { cell: 260 }));
  }
  const high = plan.floods.filter((f) => f.mast);
  for (const color of [SODIUM, WHITE]) sets.push(scatter(still, [{ geometry: keep(highMastGeometry(28, color)), material: steel }], high.filter((f) => f.color === color).map((f) => item(f.x, 0, f.z)), { cell: 400 }));
  for (const f of high) glows.push({ x: f.x, y: f.y, z: f.z, color: f.color.map((v) => v * 1.7), size: 3.4 });
  const heads = plan.masts.map((m) => ({ x: m.x + Math.sin(m.yaw) * m.arm, y: m.h - 0.05, z: m.z + Math.cos(m.yaw) * m.arm, color: m.color, size: 1.1 }));
  glows.push(...heads);

  // ---- containers: with their frames near the car, plain boxes farther away
  const near = keep(containerGeometry()), plain = keep(containerGeometry(true));
  sets.push(scatter(still, [{ geometry: near, far: plain, farAt: detail.frames, material: steel }], plan.stacks.map(box), { cell: 90 }));

  // ---- sheds, tanks, the hall over the road, the hull on the slipway
  const coat = [[0.2, 0.22, 0.22], [0.24, 0.16, 0.1], [0.11, 0.17, 0.2], [0.28, 0.26, 0.22]].map((c) => new THREE.Color(...c));
  SHEDS.forEach((size, k) => { const list = plan.sheds.filter((s) => s.size === k).map((s, i) => ({ ...item(s.x, 0, s.z, s.yaw), color: coat[(i * 3 + k) % 4] })); if (list.length) sets.push(scatter(still, [{ geometry: keep(shedGeometry(size, k ? 7.5 : 11)), material: steel }], list, { cell: 260 })); });
  sets.push(scatter(still, [{ geometry: keep(tankGeometry()), material: steel }], plan.tanks.map((t) => ({ m: new THREE.Matrix4().compose(p.set(t.x, 0, t.z), q.setFromAxisAngle(Y, t.x), new THREE.Vector3(t.r, t.h, t.r)) })), { cell: 260 }));
  const roof = add(still, keep(hallGeometry(h))); roof.position.set(h.x, 0, h.z); roof.rotation.y = h.yaw; roof.name = 'hall';
  add(still, keep(railGeometry(RAIL)), { cast: false }).name = 'rails';

  // ---- the old town, the station and its bridge
  const turned2 = (o) => (g) => { const c = Math.cos(o.yaw), n = Math.sin(o.yaw); return { ...g, x: o.x + g.x * c + g.z * n, z: o.z - g.x * n + g.z * c }; };
  const put = (g, o) => { const mesh = add(still, keep(g)); mesh.position.set(o.x, 0, o.z); mesh.rotation.y = o.yaw; return mesh; };
  const street = new Steel(); plan.houses.forEach((o, i) => street.place(o.x, 0, o.z, o.yaw, () => house(street, o, i)));
  add(still, keep(street.geometry())).name = 'old town'; add(still, keep(lanternGeometry(plan.strings, glows)), { cast: false });
  put(siloGeometry(glows, turned2(plan.silo)), plan.silo).name = 'silo';
  const rail = { x: BRIDGE.x, z: BRIDGE.z, yaw: plan.station.yaw }; put(bridgeGeometry(plan.piers, glows, turned2(rail)), rail).name = 'railway bridge';

  // ---- the refinery, signs, fences
  add(still, keep(plantGeometry(plan, glows))).name = 'refinery';
  add(still, keep(gateGeometry(plan.gates, ZONES, glows))).name = 'signs'; add(still, keep(fenceGeometry(plan.fences)), { cast: false }).name = 'fences';

  // ---- machines and small things
  const own = [], rtg = keep(rtgGeometry(own)); sets.push(scatter(still, [{ geometry: rtg, material: steel }], plan.rtgs.map((o) => item(o.x, 0, o.z, o.yaw)), { cell: 200 }));
  for (const o of plan.rtgs) glows.push(...own.map((g) => ({ ...g, x: g.x + o.x, z: g.z + o.z })));
  add(still, keep(goliathGeometry(glows))).name = 'gantry crane';
  for (const kind of PROPS) {
    const list = plan.props.filter((o) => o.kind === kind); if (!list.length) continue;
    const it = list.map((o) => ({ ...item(o.x, 0, o.z, o.yaw), ...(kind === 'car' ? { color: CAR_PAINT[Math.floor(rnd() * CAR_PAINT.length)] } : {}) }));
    sets.push(scatter(still, [{ geometry: keep(propGeometry(kind)), material: steel, ...(kind === 'car' ? { far: keep(propGeometry(kind, true)), farAt: 40 } : {}) }], it, { cell: 70, hideAt: kind === 'boat' || kind === 'section' ? Infinity : detail.props }));
  }
  const trucks = plan.props.filter((o) => o.kind === 'truck'), tractorShape = keep(truckGeometry());
  sets.push(scatter(still, [{ geometry: tractorShape, material: steel }], trucks.map((o) => item(o.x, 0, o.z, o.yaw)), { cell: 90, hideAt: detail.props }));
  const loads = trucks.filter((_, i) => i % 3 !== 2).map((o) => ({ ...item(o.x, LIFT.low, o.z, o.yaw), color: tint[Math.floor(rnd() * tint.length)] })); if (loads.length) sets.push(scatter(still, [{ geometry: near, material: steel }], loads, { cell: 90, hideAt: detail.props }));
  const mills = plan.props.filter((o) => o.kind === 'turbine'), rotors = [], rotor = keep(rotorGeometry(34));
  if (mills.length) sets.push(scatter(still, [{ geometry: keep(turbineGeometry(72)), material: steel }], mills.map((o) => item(o.x, 0, o.z, o.yaw)), { cell: 400 }));
  for (const o of mills) { const r = add(moving, rotor, { cast: false }), c = Math.cos(o.yaw), n = Math.sin(o.yaw); r.position.set(o.x + 3 * c, 72, o.z - 3 * n); r.rotation.y = o.yaw; rotors.push(r); glows.push({ x: o.x, y: 74.5, z: o.z, color: [1.9, 0.07, 0.03], size: 2.4, blink: 1 }); }

  // ---- cranes
  for (const c of CRANES) {
    const own = [], mesh = add(still, keep(craneGeometry(own, c.no, c.up)));
    mesh.position.x = c.x; mesh.name = `crane ${c.no}`;
    for (const g of own) glows.push({ ...g, x: g.x + c.x });
    if (!c.works && !c.up) { const t = add(still, trolley()); t.position.set(c.x, CRANE.girder, 30); const s = add(still, spreader()); s.position.set(c.x, 30, 30); for (const x of cables()) { x.position.set(c.x + x.position.x, 31.4, 30 + x.position.z); x.scale.y = CRANE.girder - 31.4; still.add(x); } }
  }
  /** Shared by all cranes. */
  function trolley() { return (trolley.g ??= keep(trolleyGeometry())); }
  function spreader() { return (spreader.g ??= keep(spreaderGeometry())); }
  function cables() {
    const g = (cables.g ??= keep(cableGeometry()));
    return [-1.4, 1.4].flatMap((x) => [-0.5, 0.5].map((z) => { const c = new THREE.Mesh(g, steel); c.position.set(x, 0, z); return c; }));
  }

  // ---- the ship at the quay
  const boxes = [], shipGlows = [], hull = keep(shipGeometry(shipGlows, boxes)), load = boxes.map(box);
  add(still, hull).name = 'ship'; glows.push(...shipGlows);
  const slip = add(still, hull), ys = YARD_SHIP, yx = (x) => ys.x + x * ys.scale, yz = ys.z + ys.scale * (SHIP.z0 + SHIP.z1) / 2, yw = ys.scale * (SHIP.z1 - SHIP.z0) / 2;
  slip.position.set(ys.x, ys.y, ys.z); slip.scale.setScalar(ys.scale); slip.name = 'hull on the slipway';
  const scaffold = add(still, keep(slipwayGeometry(yx(SHIP.x0), yx(SHIP.x1), yw, ys.y + SHIP.deck * ys.scale))); scaffold.position.z = yz;
  const cargo = (parent) => {
    const mesh = new THREE.InstancedMesh(plain, steel, load.length);
    load.forEach((it, i) => { mesh.setMatrixAt(i, it.m); mesh.setColorAt(i, it.color); });
    mesh.castShadow = mesh.receiveShadow = true; mesh.renderOrder = -2; mesh.computeBoundingSphere(); parent.add(mesh); trash.push(mesh);
  };
  cargo(still);

  // ---- what moves: the ship offshore, the working crane, its tractor
  const passing = new THREE.Group(), mid = { x: (SHIP.x0 + SHIP.x1) / 2, z: (SHIP.z0 + SHIP.z1) / 2 }, turned = new THREE.Group();
  turned.position.set(-mid.x, 0, -mid.z); passing.add(turned); passing.rotation.y = Math.PI; moving.add(passing);
  add(turned, hull, { cast: false }); cargo(turned);
  if (night) turned.add(keep(createGlows([...shipGlows, { x: SHIP.x0 + 60, y: SHIP.deck + 34, z: SHIP.z0, color: [0.1, 1.4, 0.4], size: 2 }, { x: SHIP.x0 + 60, y: SHIP.deck + 34, z: SHIP.z1, color: [1.6, 0.08, 0.04], size: 2 }], time)).points);
  const works = CRANES.find((c) => c.works), car = add(moving, trolley()), grip = add(moving, spreader()), ropes = cables(), lift = {}, truck = {}, tractor = add(moving, tractorShape);
  for (const r of ropes) { r.position.x += works.x; r.userData.dz = r.position.z; moving.add(r); }
  const carried = new THREE.InstancedMesh(near, steel, 1); // one instance: its colour is the instance colour
  carried.setMatrixAt(0, m4.identity()); carried.setColorAt(0, tint[0]); carried.castShadow = carried.receiveShadow = true; carried.frustumCulled = false; moving.add(carried); trash.push(carried);
  tractor.position.z = LIFT.leave; let round = -1;

  // ---- the freight train
  const train = new THREE.Group(), wagon = keep(wagonGeometry()), wagons = new THREE.InstancedMesh(wagon, steel, RAIL.wagons), freight = new THREE.InstancedMesh(plain, steel, RAIL.wagons), loco = add(train, keep(locoGeometry()));
  for (let i = 0; i < RAIL.wagons; i++) { const it = box({ x: 14.6 + i * RAIL.pitch, y: 1.25, z: 0 }); wagons.setMatrixAt(i, item(14.6 + i * RAIL.pitch, 0, 0).m); freight.setMatrixAt(i, it.m); freight.setColorAt(i, it.color); }
  for (const m of [wagons, freight]) { m.renderOrder = -2; m.receiveShadow = true; m.computeBoundingSphere(); train.add(m); trash.push(m); }
  train.position.z = RAIL.z; train.name = 'train'; loco.receiveShadow = true; moving.add(train);
  if (night) train.add(keep(createGlows([-0.8, 0.8].map((z) => ({ x: -8.2, y: 1.65, z, color: [2, 1.8, 1.4], size: 2.4 })), time)).points);
  const welds = [{ x: -84, y: 6, z: yz + yw * 0.72 }, { x: -58, y: 9, z: yz - yw - 0.4 }, { x: -20, y: 5.4, z: yz + yw + 0.3 }, { x: -99, y: 8.4, z: yz + 1 }], weld = night ? keep(createWelding(welds, time)) : null;
  if (weld) moving.add(weld.group);

  const railcar = new THREE.Group(); railcar.rotation.y = rail.yaw; add(railcar, keep(railcarGeometry())); moving.add(railcar);

  // ---- hills, city, motorway, chimneys, flame and steam
  const inland = keep(createInland(mood, { detail, time, glows })); still.add(inland.group); add(still, inland.shapes, { cast: false }).name = 'motorway';
  const horizon = keep(createHorizon(mood, { time, glows, steel })); moving.add(horizon.group); add(still, horizon.shapes, { cast: false }).name = 'towers';

  // ---- sea, far shore, lighthouse
  const beacon = add(still, keep(lighthouseGeometry(LIGHTHOUSE.h))); beacon.position.set(LIGHTHOUSE.x, SEA_LEVEL, LIGHTHOUSE.z);
  glows.push({ x: LIGHTHOUSE.x, y: SEA_LEVEL + LIGHTHOUSE.h + 4.4, z: LIGHTHOUSE.z, color: [1.8, 1.6, 1.2], size: 6 });
  const onWater = [...CRANES.filter((c) => !c.up).map((c) => ({ x: c.x, y: CRANE.girder, z: 52, color: [0.8, 0.9, 1] })), ...high.map((f) => ({ x: f.x, y: f.y, z: f.z, color: SODIUM })),
    { x: LIGHTHOUSE.x, y: LIGHTHOUSE.h, z: LIGHTHOUSE.z, color: [1.2, 1.1, 0.85] }].slice(0, 13);
  onWater.push({ x: 0, y: SHIP.deck + 26, z: PASSING.z, color: [0.9, 0.8, 0.6] });
  const sea = keep(createSea(mood, { detail, time, glows, lights: onWater }));
  still.add(sea.group);
  if (night) still.add(keep(createGlows(glows, time)).points);

  /** 0 in the hall, 1 outside of it, soft over the last `soft` metres. */
  const under = (x, z, soft) => { const dx = x - h.x, dz = z - h.z, c = Math.cos(h.yaw), s = -Math.sin(h.yaw); return Math.abs(dz * c - dx * s) > h.wide / 2 ? 1 : Math.min(1, Math.max(0, (Math.abs(dx * c + dz * s) - h.long / 2 + soft) / soft)); };
  // Only lamps beside the road light the cars: one right behind would blaze in the paint. They move, so they are not among the still things.
  const lights = createNearLights(moving, night ? plan.lamps.filter((l) => l.real) : [], mood.lamps ?? 0, 18, block);
  still.updateMatrixWorld(true); still.traverse((o) => { o.matrixAutoUpdate = false; });
  if (sea.beam) sea.beam.matrixAutoUpdate = true;
  scene.add(still);

  const sounds = createSounds(plan, track.bounds, { night, rain: mood.rain ?? 0, wind: mood.wind ?? 0, welds: night ? welds : [], weldOn, heli: horizon.heli, inside: (x, z) => 1 - under(x, z, 6) });
  const wetMap = night ? keep(roadMap(track)) : null, zones = keep(zoneMap(track));

  const port = {
    terrain: { material: ground, fillAttr() {}, heightAt: (x, z) => (isSea(x, z) ? SEA_LEVEL : 0), tallest: 72, dispose() {} },
    /** Height at which rain lands: the roof of the hall, else the ground. */
    rainAt(x, z) { const dx = x - h.x, dz = z - h.z, c = Math.cos(h.yaw), s = -Math.sin(h.yaw); return Math.abs(dx * c + dz * s) < h.long / 2 && Math.abs(dz * c - dx * s) < h.wide / 2 ? h.high + 1 : track.heightAt(x, z); },
    /** Where the road lies between its walls, for the streaks of the lamps (streaks.js `only`). */
    wetMap,
    /** 1 under the open sky, 0 in the hall: how wet things get there. */
    openAt: (x, z) => under(x, z, 12),
    roof: { x: h.x, z: h.z, dx: Math.cos(h.yaw), dz: -Math.sin(h.yaw), long: h.long, wide: h.wide, high: h.high + 3 },
    groundMaterial: ground, wallMaterial: (map) => wallMaterial(map, light, zones), moving,
    lamps: night ? [...heads.map(({ x, y, z, color }) => ({ x, y, z, street: true, color })), ...high.map(({ x, y, z, color }) => ({ x, y, z, street: true, power: 2, color }))] : [],
    /** What can be heard here (js/audio/harbour.js). */
    sounds: { places: sounds.places, shots: sounds.shots },
    streetLights: [...lights.near, ...lights.far],
    update(dt, focus) {
      time.value += dt;
      const t = time.value + 6;
      for (const s of sets) s.update(focus);
      lights.update(focus, under(focus.x, focus.z, 12)); sea.update();
      liftAt(t, lift); truckAt(t, truck);
      car.position.set(works.x, CRANE.girder, lift.z); grip.position.set(works.x, lift.y + 2.59, lift.z);
      for (const r of ropes) { r.position.y = lift.y + 3.9; r.position.z = lift.z + r.userData.dz; r.scale.y = CRANE.girder - lift.y - 3.9; }
      tractor.position.x = truck.x;
      carried.visible = lift.loaded || truck.box;
      if (lift.loaded) carried.position.set(works.x, lift.y, lift.z); else carried.position.set(truck.x, LIFT.low, LIFT.leave);
      train.position.x = trainAt(t); weld?.update(); inland.update(dt); horizon.update(dt);
      const v = railcarAt(t); railcar.position.set(BRIDGE.x + BRIDGE.dx * v, BRIDGE.y + 0.05, BRIDGE.z + BRIDGE.dz * v);
      for (const [i, r] of rotors.entries()) r.rotation.x = t * (0.9 + 0.1 * i) + i;
      const n = Math.floor(t / LIFT.round);
      if (n !== round) { round = n; carried.setColorAt(0, tint[(n * 5 + 2) % tint.length]); carried.instanceColor.needsUpdate = true; }
      const way = (t * PASSING.speed + 560) % (PASSING.to - PASSING.from);
      passing.position.set(PASSING.from + way, 0.25 * Math.sin(t * 0.5), PASSING.z);
      sea.lampAt[13].x = passing.position.x;
      const half = (SHIP.x1 - SHIP.x0) / 2, wide = (SHIP.z1 - SHIP.z0) / 2;
      if (dt > 0) sounds.update(time.value, focus);
      sea.hulls[1].set(passing.position.x - half, passing.position.x + half - 14, PASSING.z - wide, PASSING.z + wide);
    },
    dispose() { still.removeFromParent(); moving.removeFromParent(); for (const s of sets) s.dispose(); for (const x of trash) x.dispose(); restShared(); },
  };
  port.update(0, { x: 0, y: 0, z: 0 });
  return port;
}

/** Map of the ground between the walls, 1 m a texel. */
function roadMap(track) {
  const b = track.bounds, x0 = b.minX - 20, z0 = b.minZ - 20, nx = Math.ceil(b.maxX - x0 + 20), nz = Math.ceil(b.maxZ - z0 + 20), data = new Uint8Array(nx * nz);
  for (const p of track.points) for (const s of [1, -1]) {
    const far = wallAt(track.walls, p.x, p.z, p.nx * s, p.nz * s) - 0.5;
    for (let o = 0; o < far; o += 0.6) { const i = Math.floor(p.x + p.nx * s * o - x0), j = Math.floor(p.z + p.nz * s * o - z0); data[j * nx + i] = 255; }
  }
  const map = new THREE.DataTexture(data, nx, nz, THREE.RedFormat); map.unpackAlignment = 1; map.magFilter = map.minFilter = THREE.LinearFilter; map.needsUpdate = true;
  return { map, at: new THREE.Vector4(x0, z0, 1 / nx, 1 / nz), dispose() { map.dispose(); } };
}

/**
 * The road leans in its corners, the yard is flat. This is the ground from the edge of the road to behind its walls, leaning along,
 * and the map that cuts it out of the yard.
 */
function edgeGround(track) {
  const list = track.points, n = list.length, pos = [], idx = [], COLS = 7, b = track.bounds, x0 = b.minX - 24, z0 = b.minZ - 24, SCALE = 2;
  const cv = document.createElement('canvas'); cv.width = Math.ceil((b.maxX - x0 + 24) * SCALE); cv.height = Math.ceil((b.maxZ - z0 + 24) * SCALE);
  const g = cv.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, cv.width, cv.height); g.fillStyle = g.strokeStyle = '#fff'; g.lineWidth = 1; g.lineJoin = 'round';
  for (const s of [1, -1]) {
    const first = pos.length / 3, far = [];
    for (const p of list) {
      const w = wallAt(track.walls, p.x, p.z, p.nx * s, p.nz * s), from = p.width / 2 - 0.4; far.push([p.x + p.nx * s * (w + 1.2), p.z + p.nz * s * (w + 1.2)]);
      for (let c = 0; c < COLS; c++) {
        const o = c < COLS - 1 ? from + (w + 0.35 - from) * c / (COLS - 2) : w + 2.6, x = p.x + p.nx * s * o, z = p.z + p.nz * s * o;
        pos.push(x, c < COLS - 1 ? track.heightAt(x, z) - 0.02 : -0.03, z);
      }
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, p = list[i], q = list[j];
      for (let c = 0; c < COLS - 1; c++) { const a = first + i * COLS + c, e = first + j * COLS + c; if (s > 0) idx.push(a, e, a + 1, e, e + 1, a + 1); else idx.push(a, a + 1, e, e, a + 1, e + 1); }
      g.beginPath(); for (const [x, z] of [[p.x, p.z], [q.x, q.z], far[j], far[i]]) g.lineTo((x - x0) * SCALE, (z - z0) * SCALE); g.closePath(); g.fill(); g.stroke();
    }
  }
  const geometry = new THREE.BufferGeometry(), road = new Float32Array(pos.length / 3 * 4);
  for (let i = 0; i < road.length; i += 4) road[i + 2] = 3000;
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geometry.setAttribute('aRoad', new THREE.BufferAttribute(road, 4)); geometry.setIndex(idx); geometry.computeVertexNormals(); geometry.computeBoundingSphere();
  const map = new THREE.CanvasTexture(cv); map.flipY = false; map.generateMipmaps = false; map.minFilter = THREE.LinearFilter;
  return { geometry, map, at: new THREE.Vector4(x0, z0, SCALE / cv.width, SCALE / cv.height), dispose() { geometry.dispose(); map.dispose(); } };
}

/** The colour of the nearest part of the lap, 6 m a texel. */
function zoneMap(track) {
  const b = track.bounds, x0 = b.minX - 24, z0 = b.minZ - 24, nx = Math.ceil((b.maxX - x0 + 24) / 6), nz = Math.ceil((b.maxZ - z0 + 24) / 6), data = new Uint8Array(nx * nz * 4), best = new Float32Array(nx * nz).fill(Infinity);
  for (let d = 0; d < track.length; d += 3) {
    const p = track.pointAt(d), c = ZONES[zoneAt(d)].color, i = Math.floor((p.x - x0) / 6), j = Math.floor((p.z - z0) / 6);
    for (let v = Math.max(0, j - 5); v <= Math.min(nz - 1, j + 5); v++) for (let u = Math.max(0, i - 5); u <= Math.min(nx - 1, i + 5); u++) {
      const k = v * nx + u, e = (x0 + (u + 0.5) * 6 - p.x) ** 2 + (z0 + (v + 0.5) * 6 - p.z) ** 2;
      if (e < best[k]) { best[k] = e; for (let n = 0; n < 3; n++) data[k * 4 + n] = c[n] * 255; }
    }
  }
  const map = new THREE.DataTexture(data, nx, nz); map.needsUpdate = true;
  return { map, at: new THREE.Vector4(x0, z0, 1 / (nx * 6), 1 / (nz * 6)), dispose() { map.dispose(); } };
}

/** Rope of length 1 upward. */
function cableGeometry() {
  const g = new THREE.CylinderGeometry(0.035, 0.035, 1, 5, 1, true).translate(0, 0.5, 0), n = g.attributes.position.count;
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(0.04), 3)); g.setAttribute('aSkin', new THREE.BufferAttribute(new Float32Array(n), 1));
  return g;
}
