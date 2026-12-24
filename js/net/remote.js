// DRIFTLINE online rooms: the other players' cars and their name tags.
// Spec: docs/superpowers/specs/2026-12-18-online-rooms-design.md, section "Client".
//
// Each remote car is the real car model in its real look (paint, livery, rims, coilover drop), opaque and lit like
// the world, built with the ghost view's technique (own model and wheels, no cockpit) but:
// - no lights at all (the light count never changes, so three.js never recompiles), no flames, no headlight beams;
// - no shadow cast (a contact shadow blob under the car instead, as the player's car has);
// - the model of one look is built once and cloned per car: geometry, textures and materials are shared, and
//   they are the same material types and settings as the player's car, so a remote car compiles no new program.
//   Only the tail-lamp material is a per-car copy (brake lights), which shares its program too.
// Name tags are DOM elements in `overlay`, moved by CSS transforms only (no layout reads per frame).
import * as THREE from 'three';
import { buildModel } from '../car/model.js';
import { createWheels } from '../car/wheels.js';
import { createWear } from '../car/wear.js';
import { stanceOf } from '../car/stance.js';
import { PAINTS, cleanBuild } from '../car/build.js';
import { CAR_SPECS, buildSpec } from '../physics/specs.js';
import { createCar } from '../physics/state.js';
import { FRAME_SIZE, applyFrame } from '../physics/frame.js';
import { COILOVER_DROP, LENS_OFF, LENS_ON, tailGlow } from '../car/carView.js';
import { lampColor } from '../car/beam.js';
import { cabinLight } from '../car/cabinMaterial.js';
import { createDriverFigure } from '../car/driverFigure.js';
import { applySurroundings } from '../car/carCube.js';
import { castPart } from '../world/sunShadow.js';

/** m above the ground at which the name tag hangs. */
export const TAG_HEIGHT = 1.6;
/** m from the camera beyond which the name tag is hidden. */
export const TAG_MAX_DISTANCE = 150;
/** Tag scale: 1 up to TAG_NEAR m, TAG_MIN_SCALE at TAG_MAX_DISTANCE, linear between. */
export const TAG_NEAR = 10;
export const TAG_MIN_SCALE = 0.55;
/** s the grade letter stays on the tag after a zone. */
export const TAG_GRADE_TIME = 2;
/** m from the camera beyond which the small parts (seats, cage, brake calipers) are hidden: fewer draw calls. */
export const DETAIL_DISTANCE = 25;
/** m from the camera beyond which the driver is hidden, and within which he is back. A bright helmet in a dark window is seen from afar: gone at
 * 25 m it changes 160 pixels at 1920x1080, at 90 m 14. He moves all the way there: it costs next to nothing, and no pose has to be caught up. */
export const DRIVER_DISTANCE = 90, DRIVER_BACK = 85;
/** m from the camera beyond which only paint, trim, glass, lamps, tires and rims are drawn. */
export const FAR_DISTANCE = 50;
/** m from the camera beyond which nothing closes the view through the cabin any more. The skin under the glass is open: without shell,
 * lining and underbody the road shines through. That changes up to 290 pixels at 1920x1080 at 52 m, fewer than 20 here, from straight above the worst. */
export const SHUT_DISTANCE = 160;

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

const carIdOf = (id) => (CAR_SPECS[id] ? id : 'kaido86');
const lookKey = (carId, b) => `${carId}|${b.paint}|${b.livery}|${b.wheel}|${b.wheelColor}|${b.wing}|${b.front}|${b.bonnet}|${b.exhaust}|${b.finish}|${b.carbonWing}|${b.carbonFront}|${b.carbonBonnet}`;

/**
 * @param {THREE.Scene} scene
 * @param {HTMLElement} overlay element absolutely covering the canvas; tags are appended to it
 * @returns {{ sync(players: Map<any, object>, selfId?: any): void, update(net: object, camera: THREE.Camera, dt: number): void,
 *   dispose(): void, readonly count: number, readonly cars: Map<any, object> }}
 */
export function createRemoteCars(scene, overlay) {
  /** look key → { model, wheelSet, refs } */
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

  let lens = LENS_OFF; // glow of the head lamps, for all cars

  function acquire(carId, b) {
    const key = lookKey(carId, b);
    let t = templates.get(key);
    if (!t) {
      const model = buildModel(CAR_SPECS[carId], PAINTS[b.paint].hex, b.livery, b);
      model.head.emissive.copy(lampColor(model.id));
      model.head.emissiveIntensity = lens;
      // Through the glass there is a driver in a cabin, not a lid at the height of the sills: the skin is left out there as in the
      // player's car, and the lining of the body stands in for the door cards, which belong to the cockpit.
      model.paint.userData.open(model.seat.open);
      for (const o of model.inner.children.slice(1)) model.inner.remove(o); // pillars and roof: for the player's own seat only
      model.inner.visible = true;
      t = { key, model, wheelSet: createWheels(model.design, model.id, b), refs: 0, light: cabinLight(model.seat).uniforms, lit: Infinity, tick: 0 };
      templates.set(key, t);
    }
    t.refs++;
    return t;
  }

  function release(t) {
    if (--t.refs > 0) return;
    templates.delete(t.key);
    t.model.dispose();
    t.wheelSet.dispose();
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
    let tail = null;
    body.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = false;
      if (o.material === model.paint) castPart(o, { sun: false }); // in the own headlights; the blob does it in the sun
      if (o.material === model.tail) o.material = tail ??= model.tail.clone();
    });
    // Level of detail by camera distance (visibility only: nothing compiles).
    // detail, hidden beyond DETAIL_DISTANCE: seats, seat accents and cage (cabin meshes that are neither body skin,
    // glass nor the interior shell) and the calipers below. The driver has a distance of his own.
    // far, hidden beyond FAR_DISTANCE: everything but paint, trim, glass, head and tail lamps (and tires and rims):
    // chrome, mirrors, grille, small lamps, plates, stickers.
    // shut, hidden beyond SHUT_DISTANCE: interior shell, lining, and underbody with the wheel arch liners (one mesh).
    const detail = [], far = [], shut = [body.children[model.group.children.indexOf(model.inner)].children[0]];
    const outer = new Set();
    for (const o of body.children) if (o.isMesh) outer.add(o.material);
    const cabin = body.children[model.group.children.indexOf(model.cabin)];
    const keep = new Set([model.paint, model.head, tail]);
    for (const o of cabin.children) {
      if (!o.isMesh) continue;
      const m = o.material;
      if (outer.has(m) || m.transparent === true) keep.add(m); // paint, trim and glass of the cabin
      else if (o.name === 'interior') shut.push(o);
      else if (o.visible) detail.push(o);
    }
    body.traverse((o) => {
      if (!o.isMesh || !o.visible || keep.has(o.material) || detail.includes(o) || shut.includes(o)) return;
      (o.name === 'underbody' ? shut : far).push(o);
    });
    // The driver has a seat object of his own: the light in his cabin follows this car, not the shared model.
    const figure = createDriverFigure(carId, { ...model.seat }, spec, { wheel: true });
    body.add(figure.mesh);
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
      carId, look: p.look, key: tpl.key, spec, tpl, group, lean, body, tail, wheels, rest, drop, design: d, scale: s, tireR,
      figure, detail, far, shut, near: true, mid: true, closed: true, wear: createWear(),
      car: rec.car && rec.car.spec === spec ? rec.car : createCar(spec, 'arcade', { pos: { x: 0, y: 0, z: 0 }, yaw: 0 }),
      primed: false, roll: 0, pitch: 0, lastF: 0, lastL: 0, lastYaw: 0, brake: 0,
    });
  }

  function dropView(rec) {
    scene.remove(rec.group);
    rec.tail?.dispose();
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
      else rec.look = p.look;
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
    if (id === net.id) { rec.group.visible = false; hideTag(rec); return; }
    if (!net.frameAt(id, rec.frame)) {
      rec.group.visible = false;
      rec.primed = false;
      rec.figure.reset();
      hideTag(rec);
      return;
    }
    const car = rec.car;
    applyFrame(car, rec.frame);
    drawCar(rec, car, step);
    if (rec.el) drawTag(rec, car, net.players?.get(id), step);
  }

  function drawCar(rec, car, dt) {
    const { group, lean, wheels, design: d, scale: s } = rec;
    group.visible = true;
    group.position.set(car.pos.x, car.pos.y, car.pos.z);
    const d2 = group.position.distanceToSquared(cam.position);
    const near = d2 < DETAIL_DISTANCE * DETAIL_DISTANCE, mid = d2 < FAR_DISTANCE * FAR_DISTANCE, closed = d2 < SHUT_DISTANCE * SHUT_DISTANCE;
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
    const reach = rec.figure.mesh.visible ? DRIVER_DISTANCE : DRIVER_BACK;
    rec.figure.setVisible(d2 < reach * reach);
    rec.figure.update(car, dt); // rests while it is hidden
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
    // Brake heat is per wheel. The paint is shared by cars of one look: they show the dirt of the car drawn last.
    const { wear } = rec;
    wear.update(car, dt, road);
    for (let i = 0; i < 4; i++) { wheels[i].setGlow(wear.brakes[i]); wheels[i].setDirt(wear.dust + wear.soil); }
    rec.tpl.model.paint.userData.setDirt?.(wear.dust, wear.soil, wear.wet);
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
      if (rec.tail) rec.tail.emissiveIntensity = tailGlow(rec.brake, lens === LENS_ON);
    }
    // Bump stop as in carView.js.
    lean.position.y = -rec.rest - rec.drop;
    lean.updateMatrix();
    leanInv.copy(lean.matrix).invert();
    let lift = 0;
    for (let i = 0; i < 4; i++) {
      v.copy(wheels[i].root.position).applyMatrix4(leanInv).divide(s);
      lift = Math.max(lift, Math.hypot(v.z - (i < 2 ? d.axle : -d.axle), Math.max(0, v.y - d.wheelY)) + rec.tireR - d.arch - TUCK);
    }
    lean.position.y += Math.min(lift, rec.drop / s.y) * s.y;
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
    /** Glow of the head lamps, on at dusk and night. No light source. */
    setHeadlights(on) {
      lens = on ? LENS_ON : LENS_OFF;
      for (const t of templates.values()) t.model.head.emissiveIntensity = lens;
    },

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
     * @param {{ id: any, frameAt(id, out): boolean, players?: Map }} net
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
      net = null; cam = null;
    },

    /** Remove every car and tag, free the shared models, wheels and shadow. */
    dispose() {
      recs.forEach(removeRec);
      recs.clear();
      for (const t of templates.values()) { t.model.dispose(); t.wheelSet.dispose(); }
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
