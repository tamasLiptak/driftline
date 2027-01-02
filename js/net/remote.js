// DRIFTLINE online rooms: the other players' cars and their name tags.
// Spec: docs/superpowers/specs/2026-12-18-online-rooms-design.md, section "Client".
//
// Each remote car is the real car model in its real look (paint, livery, rims, coilover drop), opaque and lit like
// the world, built with the ghost view's technique (own model and wheels, no cockpit) but:
// - no light sources (the light count never changes, so three.js never recompiles): lamps and flames shine by glows and a patch of light on
//   the road (js/car/carGlow.js). Flames, pops and turn signals come from js/net/bodies.js, as the sound does;
// - no shadow cast (a contact shadow blob under the car instead, as the player's car has);
// - the model of one look is built once and cloned per car: geometry, textures and materials are shared, and
//   they are the same material types and settings as the player's car, so a remote car compiles no new program.
//   Only the lamp materials are per-car copies (brake, headlight flash, turn signals), which share their programs too.
// - with distance its parts are hidden and its surfaces drawn with fewer triangles (js/car/coarse.js) over the same vertices.
// Name tags are DOM elements in `overlay`, moved by CSS transforms only (no layout reads per frame).
import * as THREE from 'three';
import { buildModel, lightTurn } from '../car/model.js';
import { createFlames } from '../car/flames.js';
import { createWheels } from '../car/wheels.js';
import { coarsen } from '../car/coarse.js';
import { createWear } from '../car/wear.js';
import { stanceOf } from '../car/stance.js';
import { PAINTS, cleanBuild } from '../car/build.js';
import { CAR_SPECS, buildSpec } from '../physics/specs.js';
import { createCar } from '../physics/state.js';
import { FRAME_SIZE, applyFrame } from '../physics/frame.js';
import { COILOVER_DROP, glowPlace, headGlow, tailGlow } from '../car/carView.js';
import { lampColor } from '../car/beam.js';
import { cabinLight } from '../car/cabinMaterial.js';
import { createDriverFigure } from '../car/driverFigure.js';
import { applySurroundings } from '../car/carCube.js';
import { castPart } from '../world/sunShadow.js';

/** m above the ground at which the name tag hangs. */
const TAG_HEIGHT = 1.6;
/** m from the camera beyond which the name tag is hidden. */
export const TAG_MAX_DISTANCE = 150;
/** Tag scale: 1 up to TAG_NEAR m, TAG_MIN_SCALE at TAG_MAX_DISTANCE, linear between. */
export const TAG_NEAR = 10;
export const TAG_MIN_SCALE = 0.55;
/** s the grade letter stays on the tag after a zone. */
const TAG_GRADE_TIME = 2;
/** m from the camera beyond which the small parts (seats, cage, brake calipers) are hidden: fewer draw calls. */
export const DETAIL_DISTANCE = 25;
/** m from the camera beyond which the driver is hidden, and within which he is back. A bright helmet in a dark window is seen from afar: gone at
 * 25 m it changes 160 pixels at 1920x1080, at 90 m 14. He moves all the way there, so no pose has to be caught up. */
export const DRIVER_DISTANCE = 90, DRIVER_BACK = 85;
/** m from the camera beyond which no flame is drawn; its glow is seen farther. */
const FLAME_DISTANCE = 150;
/** s between two poses of a driver beyond FAR_DISTANCE. */
const DRIVER_STEP = 1 / 31;
/** m from the camera beyond which only paint, trim, glass, lamps, tires and rims are drawn. */
const FAR_DISTANCE = 50;
/** m from the camera beyond which nothing closes the view through the cabin any more. The skin under the glass is open: without shell,
 * lining and underbody the road shines through. That changes up to 290 pixels at 1920x1080 at 52 m, fewer than 20 here, from straight above the worst. */
export const SHUT_DISTANCE = 160;

const RAD = Math.PI / 180;
/**
 * Coarse shapes (js/car/coarse.js): what a surface may lose, m and rad, by distance. A pixel at 1920x1080 is 5 mm wide 5 m away, 5 cm at
 * FAR_DISTANCE and 17 cm at SHUT_DISTANCE, so none of it is wider than a tenth of a pixel.
 */
const NEAR = { off: 0.0003, edge: 0.0001, turn: 0.7 * RAD }, MID = { off: 0.004, edge: 0.002, turn: 8 * RAD }, AWAY = { off: 0.015, edge: 0.012, turn: 25 * RAD };
/** The cabin is seen through dark glass only. */
const INSIDE = { off: 0.0015, edge: 0.001, turn: 6 * RAD };
/** ms per frame for coarse shapes. Those of a new look need some 150: all at once would be a jerk when a player joins. */
const COARSE_TIME = 1.5;

const LEAN_MAX = 0.02, TUCK = 0.012;  // as in carView.js
const lim = (x) => Math.max(-LEAN_MAX, Math.min(LEAN_MAX, x));
const TAU = Math.PI * 2;

/** Scale of a name tag at `distance` m from the camera. */
export function tagScale(distance) {
  if (!(distance > TAG_NEAR)) return 1;
  const t = Math.min(1, (distance - TAG_NEAR) / (TAG_MAX_DISTANCE - TAG_NEAR));
  return 1 + (TAG_MIN_SCALE - 1) * t;
}

/**
 * Where a tag goes on the overlay, from the anchor's view-space depth and its normalized device coordinates.
 * @param {number} viewZ view-space z of the anchor (negative in front of the camera)
 * @param {number} ndcX -1..1 left to right
 * @param {number} ndcY -1..1 bottom to top
 * @param {number} distance m from the camera
 * @param {number} width overlay size, px
 * @param {number} height
 * @param {{visible:boolean, x:number, y:number, scale:number}} out
 */
export function tagPlacement(viewZ, ndcX, ndcY, distance, width, height, out) {
  out.visible = viewZ < -0.1 && distance <= TAG_MAX_DISTANCE && ndcX >= -1.2 && ndcX <= 1.2 && ndcY >= -1.2 && ndcY <= 1.2;
  out.x = (ndcX * 0.5 + 0.5) * width;
  out.y = (0.5 - ndcY * 0.5) * height;
  out.scale = tagScale(distance);
  return out;
}

/** Contact shadow texture, as carView.js draws it (rounded box falloff, darkest under the floor). */
function shadowTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 256;
  const g = c.getContext('2d');
  const img = g.createImageData(128, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 128; x++) {
      const u = Math.abs(x / 127 * 2 - 1), v = Math.abs(y / 255 * 2 - 1);
      const dx = Math.max(0, u - 0.52) / 0.48, dy = Math.max(0, v - 0.74) / 0.26;
      const d = Math.min(1, Math.hypot(dx, dy));
      if (img.data) img.data[(y * 128 + x) * 4 + 3] = 255 * 0.82 * Math.pow(1 - d, 2);
    }
  }
  g.putImageData(img, 0, 0);
  return new THREE.CanvasTexture(c);
}

/**
 * Level of detail by camera distance: which meshes of a model are gone where (visibility only: nothing compiles).
 * - detail, hidden beyond DETAIL_DISTANCE: seats, seat accents and cage (cabin meshes that are neither body skin, glass nor the
 *   interior shell); the calipers go with them. The driver has a distance of his own.
 * - far, hidden beyond FAR_DISTANCE: chrome, mirrors, grille, small lamps, plates, stickers.
 * - shut and lining, hidden beyond SHUT_DISTANCE: interior shell, underbody with the wheel arch liners (one mesh); lining.
 * - keep, always there: paint, trim, glass, head and tail lamps (and tires and rims).
 * @returns {Map<THREE.Mesh, 'detail'|'far'|'shut'|'lining'|'keep'>}
 */
function rolesOf(model) {
  const roles = new Map(), outer = new Set(model.group.children.filter((o) => o.isMesh).map((o) => o.material)), keep = new Set([model.paint, model.head, model.tail]);
  for (const o of model.cabin.children) if (outer.has(o.material) || o.material.transparent) keep.add(o.material); // paint, trim and glass of the cabin
  model.group.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    const inCabin = o.parent === model.cabin;
    roles.set(o, o.parent === model.inner ? 'lining' : keep.has(o.material) ? 'keep' : o.name === 'interior' || o.name === 'underbody' ? 'shut' : inCabin ? 'detail' : 'far');
  });
  return roles;
}

const carIdOf = (id) => (CAR_SPECS[id] ? id : 'kaido86');
/** What cars must have in common to share a model: every key of a build that is seen (tests/net-remote.test.mjs asks for each). */
export const lookKey = (carId, b) => `${carId}|${b.paint}|${b.livery}|${b.wheel}|${b.wheelColor}|${b.wing}|${b.front}|${b.bonnet}|${b.exhaust}|${b.finish}|${b.carbonWing}|${b.carbonFront}|${b.carbonBonnet}`;

/**
 * @param {THREE.Scene} scene
 * @param {HTMLElement} overlay element absolutely covering the canvas; tags are appended to it
 * @param {{ glow?: object }} [o] createCarGlow() of js/car/carGlow.js: the shine of the lamps and flames; the caller begins and ends its frame
 * @returns {{ sync(players: Map<any, object>, selfId?: any): void, update(net: object, camera: THREE.Camera, dt: number): void,
 *   setHeadlights(on: boolean): void, settle(): void, dispose(): void, readonly count: number, readonly cars: Map<any, object> }}
 */
export function createRemoteCars(scene, overlay, { glow = null } = {}) {
  /** look key → { model, wheelSet, refs, shapes, work } */
  const templates = new Map();
  /** player id → car record */
  const recs = new Map();
  const blobGeos = new Map();
  let blobTex = null, blobMat = null;

  // Overlay size, kept by a ResizeObserver so update() never reads layout.
  let width = overlay?.clientWidth || 1, height = overlay?.clientHeight || 1;
  const onResize = () => { width = overlay.clientWidth || 1; height = overlay.clientHeight || 1; };
  let observer = null;
  if (overlay && typeof ResizeObserver === 'function') {
    observer = new ResizeObserver(onResize);
    observer.observe(overlay);
  } else if (overlay && typeof window !== 'undefined') window.addEventListener('resize', onResize);

  let lights = false;  // headlights, for all cars
  let busy = 0;        // looks whose coarse shapes are not finished

  function acquire(carId, b) {
    const key = lookKey(carId, b);
    let t = templates.get(key);
    if (!t) {
      const model = buildModel(CAR_SPECS[carId], PAINTS[b.paint].hex, b.livery, b);
      model.head.emissive.copy(lampColor(model.id));
      // Through the glass there is a driver in a cabin, not a lid at the height of the sills: the skin is left out there as in the
      // player's car, and the lining of the body stands in for the door cards, which belong to the cockpit.
      model.paint.userData.open(model.seat.open);
      for (const o of model.inner.children.slice(1)) model.inner.remove(o); // pillars and roof: for the player's own seat only
      model.inner.visible = true;
      t = { key, model, wheelSet: createWheels(model.design, model.id, b), refs: 0, shapes: new Map(), light: cabinLight(model.seat).uniforms, lit: Infinity, tick: 0 };
      t.roles = rolesOf(model);
      t.work = coarseShapes(t); busy++;
      templates.set(key, t);
    }
    t.refs++;
    return t;
  }

  function free(t) {
    if (t.work) { t.work = null; busy--; }
    for (const s of t.shapes.values()) for (const g of s) g.dispose(); // vertex buffers go once, whoever is first
    t.shapes.clear();
    t.model.dispose();
    t.wheelSet.dispose();
  }

  function release(t) {
    if (--t.refs > 0) return;
    templates.delete(t.key);
    free(t);
  }

  /**
   * Makes the shapes of a look, a little with every step: t.shapes, geometry → what is drawn instead of it near by, beyond FAR_DISTANCE
   * and beyond SHUT_DISTANCE. The largest saving comes first. Until its shape is ready a part is drawn as it was built.
   */
  function* coarseShapes(t) {
    const { model, wheelSet } = t, [tire, rim] = wheelSet.geometries, jobs = [];
    for (const [o, role] of t.roles) {
      const g = o.geometry, m = o.material;
      if (role === 'far' || role === 'lining' || !g.index) continue; // gone before the distance matters, or in the shape of the paint
      jobs.push({ g, steps: role === 'detail' ? [INSIDE] : m.userData.cabin ? [INSIDE, MID] : [NEAR, MID, AWAY], uv: !!m.map || m === model.paint });
    }
    jobs.sort((a, b) => b.g.index.count - a.g.index.count);
    for (const g of [rim, tire]) jobs.push({ g, steps: [MID, AWAY], fine: true });
    for (const { g, steps, uv, fine } of jobs) {
      g.computeBoundingSphere(); // one for all shapes
      const made = yield* coarsen(g, steps, { uv });
      t.shapes.set(g, fine ? [g, ...made] : made);
      recs.forEach((rec) => { if (rec.tpl === t) dress(rec); });
    }
  }

  /** Goes on with the coarse shapes for `ms`. */
  function shapeUp(ms) {
    const end = performance.now() + ms;
    for (const t of templates.values()) while (t.work) {
      if (t.work.next().done) { t.work = null; busy--; }
      if (performance.now() >= end) return;
    }
  }

  /** Every part of a car in the shape for its distance. */
  function dress(rec) {
    const level = rec.mid ? 0 : rec.closed ? 1 : 2;
    for (const { mesh, base, least } of rec.parts) {
      const s = rec.tpl.shapes.get(base);
      if (s) mesh.geometry = s[Math.min(Math.max(level, least), s.length - 1)];
    }
  }

  function blobOf(spec) {
    if (!blobMat) {
      blobTex = shadowTexture();
      blobMat = new THREE.MeshBasicMaterial({ map: blobTex, color: '#000000', transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 });
    }
    let g = blobGeos.get(spec.id);
    if (!g) {
      g = new THREE.PlaneGeometry((spec.width ?? 1.8) * 1.34, (spec.length ?? 4.5) * 1.16).rotateX(-Math.PI / 2);
      blobGeos.set(spec.id, g);
    }
    return new THREE.Mesh(g, blobMat);
  }

  /** The 3D part of a record for player `p`: model clone, wheels, blob, dummy car. */
  function buildView(rec, p) {
    const carId = carIdOf(p.car), b = cleanBuild(carId, p.look), spec = buildSpec(carId, b);
    const tpl = acquire(carId, b), model = tpl.model;
    const group = new THREE.Group(), lean = new THREE.Group();
    group.name = `remote:${rec.id}`;
    const rest = spec.restHeight ?? 0.5, stance = stanceOf(model.id);
    const drop = stance.drop + (b.suspension === 'coilover' ? COILOVER_DROP : 0);
    const back = spec.axleFront !== undefined ? spec.axleFront - spec.wheelbase / 2 : 0;
    const body = model.group.clone(true);
    let tail = null, head = null;
    const turn = { left: null, right: null };
    const detail = [], far = [], shut = [], lists = { detail, far, shut, lining: shut }, parts = [], twins = [];
    model.group.traverse((o) => twins.push(o));
    let at = 0;
    body.traverse((o) => {
      const role = tpl.roles.get(twins[at++]);
      lists[role]?.push(o);
      if (role && role !== 'far') parts.push({ mesh: o, base: o.geometry, least: role === 'lining' ? 1 : 0 });
      o.updateMatrix(); o.matrixAutoUpdate = false; // nothing moves within the body but the driver
      if (!o.isMesh) return;
      o.castShadow = false;
      if (o.material === model.paint) castPart(o, { sun: false }); // in the own headlights; the blob does it in the sun
      if (o.material === model.tail) o.material = tail ??= model.tail.clone();
      if (o.material === model.head) o.material = head ??= model.head.clone();
      if (o.name === 'turnLeft' || o.name === 'turnRight') { o.material = o.material.clone(); turn[o.name === 'turnLeft' ? 'left' : 'right'] = o; }
    });
    // The driver has a seat object of his own: the light in his cabin follows this car, not the shared model.
    const figure = createDriverFigure(carId, { ...model.seat }, spec, { wheel: true });
    body.add(figure.mesh);
    const flames = createFlames(model.tips, body, { light: false });
    lean.position.set(0, -rest - drop, back);
    lean.add(body);
    group.add(lean);
    const d = model.design, s = model.group.scale;
    const wheelScale = (spec.wheelRadius ?? d.wheelY) / d.wheelY, tireR = d.wheelY * wheelScale / s.y;
    const wheels = [1, -1, 1, -1].map((side, i) => {
      const w = tpl.wheelSet.make(side), axle = i < 2 ? 0 : 1;
      w.root.scale.setScalar(wheelScale);
      w.root.rotation.order = 'YZX';
      w.root.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = false;
        if (o.parent !== w.spin) detail.push(o); // the caliper: on the steering part, not on the spinning one
        else parts.push({ mesh: o, base: o.geometry, least: 0 });
      });
      group.add(w.root);
      return { ...w, side, spacer: side * stance.spacer[axle], camber: side * stance.camber[axle] };
    });
    const blob = blobOf(spec);
    blob.position.set(0, -rest + 0.02, back);
    blob.renderOrder = 4;
    group.add(blob);
    applySurroundings(group, { still: true }); // the programs of the own car: nothing compiles when a player joins
    group.visible = false;
    scene.add(group);
    Object.assign(rec, {
      carId, look: p.look, key: tpl.key, spec, tpl, group, lean, body, tail, head, turn, flames, at: glowPlace(model, spec, drop, b.underglow), wheels, rest, drop, design: d, scale: s, tireR,
      figure, detail, far, shut, parts, near: true, mid: true, closed: true, wear: createWear(),
      car: rec.car && rec.car.spec === spec ? rec.car : createCar(spec, 'arcade', { pos: { x: 0, y: 0, z: 0 }, yaw: 0 }),
      primed: false, wait: 0, roll: 0, pitch: 0, lastF: 0, lastL: 0, lastYaw: 0, brake: 0,
    });
    dress(rec);
  }

  function dropView(rec) {
    scene.remove(rec.group);
    for (const w of rec.wheels) rec.tpl.wheelSet.drop(w);
    rec.tail?.dispose(); rec.head?.dispose();
    for (const m of [rec.turn.left, rec.turn.right]) m?.material.dispose();
    rec.flames.dispose();
    rec.figure.dispose();
    release(rec.tpl);
    rec.group = null;
  }

  function createRec(p) {
    const rec = { id: p.id, name: p.name, gen: 0, frame: new Array(FRAME_SIZE).fill(0), zoneAt: p.zoneAt ?? 0, gradeLeft: 0, shown: false, tagShown: false, tagX: NaN, tagY: NaN, tagS: NaN, car: null };
    buildView(rec, p);
    if (overlay && typeof document !== 'undefined') {
      const el = document.createElement('div');
      el.className = 'net-tag';
      el.style.visibility = 'hidden';
      const box = document.createElement('div');
      box.className = 'net-tag-box';
      const name = document.createElement('span');
      name.className = 'net-tag-name';
      name.textContent = p.name ?? '';
      const grade = document.createElement('span');
      grade.className = 'net-tag-grade';
      box.append(name, grade);
      el.append(box);
      overlay.append(el);
      Object.assign(rec, { el, nameEl: name, gradeEl: grade });
    }
    return rec;
  }

  function removeRec(rec) {
    dropView(rec);
    rec.el?.remove();
  }

  // sync() walks the Map with forEach and these, so a call with no roster change allocates nothing.
  let gen = 0, selfOf = null;
  function syncOne(p) {
    if (!p || p.id === selfOf) return;
    let rec = recs.get(p.id);
    if (!rec) { rec = createRec(p); recs.set(p.id, rec); }
    else if (rec.carId !== carIdOf(p.car) || rec.look !== p.look) {
      const carId = carIdOf(p.car), b = cleanBuild(carId, p.look);
      if (lookKey(carId, b) !== rec.key || buildSpec(carId, b) !== rec.spec) { dropView(rec); buildView(rec, p); }
      else { rec.look = p.look; rec.at.under = b.underglow; }
    }
    if (rec.name !== p.name) { rec.name = p.name; if (rec.nameEl) rec.nameEl.textContent = p.name ?? ''; }
    rec.gen = gen;
  }
  function sweep(rec, id) {
    if (rec.gen === gen) return;
    removeRec(rec);
    recs.delete(id);
  }

  // Scratch for update().
  const v = new THREE.Vector3(), inv = new THREE.Quaternion(), leanInv = new THREE.Matrix4(), viewInv = new THREE.Matrix4();
  const place = { visible: false, x: 0, y: 0, scale: 1 };
  let net = null, cam = null, step = 0, road = null, tick = 0;

  function hideTag(rec) {
    if (rec.tagShown && rec.el) { rec.el.style.visibility = 'hidden'; rec.tagShown = false; }
  }

  function updateOne(rec, id) {
    if (id === net.id) { rec.group.visible = rec.shown = false; hideTag(rec); return; }
    if (!net.frameAt(id, rec.frame)) {
      if (rec.shown) rec.flames.reset();
      rec.group.visible = rec.shown = false;
      rec.primed = false;
      rec.figure.reset();
      hideTag(rec);
      return;
    }
    const car = rec.car;
    applyFrame(car, rec.frame);
    rec.shown = true;
    const live = net.of?.(id) ?? null;
    drawCar(rec, car, step);
    drawLamps(rec, car, live, step);
    if (rec.el) drawTag(rec, car, net.players?.get(id), step);
  }

  function drawCar(rec, car, dt) {
    const { group, lean, wheels, design: d, scale: s } = rec;
    group.visible = true;
    group.position.set(car.pos.x, car.pos.y, car.pos.z);
    const d2 = group.position.distanceToSquared(cam.position);
    const near = d2 < DETAIL_DISTANCE * DETAIL_DISTANCE, mid = d2 < FAR_DISTANCE * FAR_DISTANCE, closed = d2 < SHUT_DISTANCE * SHUT_DISTANCE;
    const other = mid !== rec.mid || closed !== rec.closed;
    if (near !== rec.near) {
      rec.near = near;
      for (let i = 0; i < rec.detail.length; i++) rec.detail[i].visible = near;
    }
    if (mid !== rec.mid) {
      rec.mid = mid;
      for (let i = 0; i < rec.far.length; i++) rec.far[i].visible = mid;
    }
    if (closed !== rec.closed) {
      rec.closed = closed;
      for (let i = 0; i < rec.shut.length; i++) rec.shut[i].visible = closed;
    }
    if (other) dress(rec);
    // The driver is most of the work of a car. Beyond FAR_DISTANCE his hands move about a pixel in DRIVER_STEP: he need not move more often there.
    const { figure } = rec, was = figure.mesh.visible, reach = was ? DRIVER_DISTANCE : DRIVER_BACK;
    figure.setVisible(d2 < reach * reach);
    rec.wait += dt;
    if (mid || !was || !figure.mesh.visible || !rec.primed || rec.wait >= DRIVER_STEP) {
      figure.update(car, rec.wait); // rests while it is hidden
      rec.wait = 0;
    }
    // Cars of one look share the materials of the cabin and with them the way the light comes in: that of the nearest one counts.
    const { tpl } = rec;
    if (tpl.tick !== tick) { tpl.tick = tick; tpl.lit = Infinity; }
    if (d2 < tpl.lit) { tpl.lit = d2; tpl.light.uBody.value = rec.body.matrixWorld; }
    group.quaternion.set(car.quat.x, car.quat.y, car.quat.z, car.quat.w);
    inv.copy(group.quaternion).invert();
    for (let i = 0; i < 4; i++) {
      const c = car.wheels[i], w = wheels[i];
      w.root.position.copy(v.set(c.pos.x - car.pos.x, c.pos.y - car.pos.y, c.pos.z - car.pos.z).applyQuaternion(inv));
      w.root.position.x += w.spacer;
      w.root.rotation.set(0, -c.steer, w.camber);
      w.spin.rotation.x = (c.spin % TAU) * w.side;
    }
    // Brake heat and dust on the rims are per wheel. Paint and tires are shared by cars of one look: they show the dirt of the car drawn last.
    const { wear } = rec;
    wear.update(car, dt, road);
    for (let i = 0; i < 4; i++) { wheels[i].setGlow(wear.brakes[i]); wheels[i].setDirt(wear.dust + wear.soil); }
    tpl.wheelSet.setTireDirt(wear.dust + wear.soil);
    tpl.model.paint.userData.setDirt?.(wear.dust, wear.soil, wear.wet);
    // Extra lean from acceleration as on the player's car. A frame has no angular velocity: the yaw rate comes
    // from the yaw change between draws.
    if (dt > 0) {
      let dy = car.yaw - rec.lastYaw;
      dy -= Math.round(dy / TAU) * TAU;
      rec.lastYaw = car.yaw;
      const vf = car.vel.x * car.forward.x + car.vel.y * car.forward.y + car.vel.z * car.forward.z;
      const vl = car.vel.x * car.left.x + car.vel.y * car.left.y + car.vel.z * car.left.z;
      const af = rec.primed ? (vf - rec.lastF) / dt : 0;
      const al = rec.primed ? (vl - rec.lastL) / dt + (dy / dt) * vf : 0;
      rec.lastF = vf; rec.lastL = vl; rec.primed = true;
      const k = 1 - Math.exp(-6 * dt), hold = car.groundedCount >= 2 ? 1 : 0;
      rec.roll += (lim(al * 0.0022) * hold - rec.roll) * k;
      rec.pitch += (lim(-af * 0.0016) * hold - rec.pitch) * k;
      lean.rotation.set(rec.pitch, 0, rec.roll);
      // Brake lamps, as carView.js.
      const on = car.brake > 0.05 && !(car.gear < 0 && car.forwardSpeed < 0.3) ? 1 : 0;
      rec.brake += (on - rec.brake) * (1 - Math.exp(-28 * dt));
      if (rec.tail) rec.tail.emissiveIntensity = tailGlow(rec.brake, lights);
    }
    // Bump stop as in carView.js.
    lean.position.y = -rec.rest - rec.drop;
    lean.updateMatrix();
    leanInv.copy(lean.matrix).invert();
    let lift = 0;
    for (let i = 0; i < 4; i++) {
      v.copy(wheels[i].root.position).applyMatrix4(leanInv).divide(s);
      const dz = v.z - (i < 2 ? d.axle : -d.axle), dy = Math.max(0, v.y - d.wheelY);
      lift = Math.max(lift, Math.sqrt(dz * dz + dy * dy) + rec.tireR - d.arch - TUCK);
    }
    lean.position.y += Math.min(lift, rec.drop / s.y) * s.y;
  }

  /** Exhaust flames, turn signals, headlight flash and the shine of it all. live: entry of js/net/bodies.js, or null. */
  function drawLamps(rec, car, live, dt) {
    const { flames } = rec, signals = live?.lamps ?? null;
    if (dt > 0 && live) for (let i = 0; i < live.pops.length; i++) { const e = live.pops[i]; flames.flare(e.intensity, e.first, e.cause === 'lift'); }
    flames.setHidden(rec.group.position.distanceToSquared(cam.position) > FLAME_DISTANCE * FLAME_DISTANCE);
    flames.update(dt, car.boosting || 0, car.rpm);
    if (rec.head) rec.head.emissiveIntensity = headGlow(lights, signals?.flash ?? 0);
    // Far away the lamp is smaller than a pixel: there only its glow is left.
    lightTurn(rec.turn.left, rec.mid && signals ? signals.left : 0);
    lightTurn(rec.turn.right, rec.mid && signals ? signals.right : 0);
    glow?.put(car, rec.at, signals, rec);
  }

  function drawTag(rec, car, p, dt) {
    // Grade letter for TAG_GRADE_TIME after a zone of this player.
    if (p && p.zoneAt !== rec.zoneAt) {
      rec.zoneAt = p.zoneAt;
      if (p.lastGrade) {
        rec.gradeLeft = TAG_GRADE_TIME;
        rec.gradeEl.textContent = p.lastGrade;
        rec.gradeEl.className = `net-tag-grade is-on is-grade-${p.lastGrade.toLowerCase()}`;
      }
    }
    if (rec.gradeLeft > 0) {
      rec.gradeLeft -= dt;
      if (rec.gradeLeft <= 0) rec.gradeEl.className = 'net-tag-grade';
    }
    v.set(car.pos.x, car.pos.y - rec.rest + TAG_HEIGHT, car.pos.z);
    const distance = v.distanceTo(cam.position);
    v.applyMatrix4(viewInv);
    const viewZ = v.z;
    v.applyMatrix4(cam.projectionMatrix);
    tagPlacement(viewZ, v.x, v.y, distance, width, height, place);
    if (!place.visible) { hideTag(rec); return; }
    const x = Math.round(place.x * 2) / 2, y = Math.round(place.y * 2) / 2, sc = Math.round(place.scale * 100) / 100;
    if (x !== rec.tagX || y !== rec.tagY || sc !== rec.tagS) {
      rec.tagX = x; rec.tagY = y; rec.tagS = sc;
      rec.el.style.transform = `translate3d(${x}px,${y}px,0) scale(${sc})`;
    }
    if (!rec.tagShown) { rec.el.style.visibility = 'visible'; rec.tagShown = true; }
  }

  return {
    /** Head and tail lamps, on at dusk and night. No light source. */
    setHeadlights(on) { lights = !!on; },

    /**
     * Match the cars to the room's players: a car for every player but `selfId`, rebuilt when its car or look
     * changes (by object identity of `look`, then by content), removed when the player is gone.
     * Cheap when nothing changed: call it on roster events or every frame.
     * @param {Map<any, { id, name, car, look, lastGrade?, zoneAt? }>} players net client's players
     * @param {any} [selfId] own id (net.id); never drawn
     */
    sync(players, selfId = null) {
      gen++;
      selfOf = selfId;
      players.forEach(syncOne);
      recs.forEach(sweep);
    },

    /**
     * Place every remote car at net.frameAt(id) and its name tag. Hidden while there is no data.
     * @param {{ id: any, frameAt(id, out): boolean, players?: Map, of?(id): object|null }} net of: entry of js/net/bodies.js, for pops and lamps
     * @param {THREE.Camera} camera the camera that will draw this frame
     * @param {number} dt s since the last update (drives lean, brake lamps, brake heat, dirt and the grade timer)
     * @param {{ wet: number, rain: number }} [look] the world's look: how wet the road and the air are
     */
    update(n, camera, dt, look = null) {
      road = look;
      tick++;
      net = n; cam = camera; step = dt > 0 ? dt : 0;
      camera.updateMatrixWorld();
      viewInv.copy(camera.matrixWorld).invert();
      recs.forEach(updateOne);
      if (busy) shapeUp(COARSE_TIME);
      net = null; cam = null;
    },

    /** Finish the coarse shapes of all looks now, where a pause does not matter. update() makes them bit by bit otherwise. */
    settle() { if (busy) shapeUp(Infinity); },

    /** Remove every car and tag, free the shared models, wheels and shadow. */
    dispose() {
      recs.forEach(removeRec);
      recs.clear();
      for (const t of templates.values()) free(t);
      templates.clear();
      for (const g of blobGeos.values()) g.dispose();
      blobGeos.clear();
      blobMat?.dispose(); blobTex?.dispose();
      blobMat = blobTex = null;
      observer?.disconnect();
      if (!observer && overlay && typeof window !== 'undefined') window.removeEventListener('resize', onResize);
    },

    /** Remote cars now. */
    get count() { return recs.size; },

    /** Records by player id (checks and debugging): group, car, tail, figure, el, key. */
    get cars() { return recs; },

    /** Shared models in use, by look key (checks). */
    get templates() { return templates; },
  };
}
