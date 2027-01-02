// Draws one car from its CarState: body, wheels, lights, exhaust flames, contact shadow.
import * as THREE from 'three';
import { buildModel, lightTurn } from './model.js';
import { createWheels } from './wheels.js';
import { createWear } from './wear.js';
import { createCockpit } from './cockpit.js';
import { createDriverFigure } from './driverFigure.js';
import { createMirrorGlass, mirrorCrop } from './mirrors.js';
import { createGlassDrops } from './glassDrops.js';
import { createDoorWindows } from './doorWindows.js';
import { stanceOf } from './stance.js';
import { createFlames } from './flames.js';
import { PAINTS, cleanBuild } from './build.js';
import { createBeam, lampColor } from './beam.js';
import { castPart } from '../world/sunShadow.js';
import { tubesOf } from './underglow.js';

const DEFAULT_COLOR = { kaido86: '#e8e4da', brawlerV8: '#c2181b', raijinGt: '#0f1f57', valkor: '#0a5a41' };
const LEAN_MAX = 0.02;                       // rad of extra body lean on top of the simulated one
const TUCK = 0.012;                          // m a compressed tire may rise into its arch before the body rides up
/** Head lamp centre per car in model space: [x (each side), height, z forward]. Tail lamps sit mirrored at the back. */
export const LAMPS = { kaido86: [0.575, 0.637, 2.0], brawlerV8: [0.69, 0.624, 2.33], raijinGt: [0.66, 0.655, 2.11], valkor: [0.7, 0.69, 2.02] };
/** m the light stands behind the lamp centres, so a wall at the bumper is still in front of it. The own car throws no shadow in it. */
const BEAM_BACK = 0.6;
export const LENS_OFF = 0.55, LENS_ON = 3.2, LENS_FLASH = 7.5;
/** Glow of the head lamps: on, and a flash 0..1. */
export const headGlow = (on, flash) => { const base = on ? LENS_ON : LENS_OFF; return base + (LENS_FLASH - base) * flash; };
/** m of extra body drop with coilovers (build.suspension === 'coilover'), on top of the stance drop. */
export const COILOVER_DROP = 0.015;

/**
 * Where the lamps and pipes of a car sit.
 * @param {object} model buildModel() @param {object} spec @param {number} drop m the body sits lower than simulated
 * @param {number} [under] light under the car: index into UNDERGLOWS (js/car/build.js)
 */
export function glowPlace(model, spec, drop, under = 0) {
  // One place per side with pipes: two pipes side by side are one fire.
  const tips = [1, -1].map((side) => model.tips.filter((t) => t.x * side > 0)).filter((l) => l.length).map((l) => ['x', 'y', 'z'].map((k) => l.reduce((s, t) => s + t[k], 0) / l.length));
  return {
    id: model.id, scale: model.group.scale, rest: spec.restHeight ?? 0.5, low: (spec.restHeight ?? 0.5) + drop,
    back: spec.axleFront !== undefined ? spec.axleFront - spec.wheelbase / 2 : 0,
    front: model.turn.front, rear: model.turn.rear, tail: model.tailAt, tips,
    under, tubes: tubesOf(spec),
  };
}

function shadowTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 256;
  const g = c.getContext('2d');
  const img = g.createImageData(128, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 128; x++) {
      const u = Math.abs(x / 127 * 2 - 1), v = Math.abs(y / 255 * 2 - 1);
      // Rounded box falloff, darkest under the floor.
      const dx = Math.max(0, u - 0.52) / 0.48, dy = Math.max(0, v - 0.74) / 0.26;
      const d = Math.min(1, Math.hypot(dx, dy));
      img.data[(y * 128 + x) * 4 + 3] = 255 * 0.82 * Math.pow(1 - d, 2);
    }
  }
  g.putImageData(img, 0, 0);
  return new THREE.CanvasTexture(c);
}

/** Glow of the tail lamps: brake 0..1, and the running light that comes on with the headlights. */
export const tailGlow = (brake, lights) => (lights ? 0.95 : 0.3) * (1 - brake) + 3.5 * brake;

/**
 * @param {THREE.Scene} scene
 * @param {object} spec CarSpec
 * @param {{build?: object, color?: string, driver?: boolean}} [opts] build (js/car/build.js) sets paint, livery, wheels and ride height;
 *   without one, `color` paints the stock car (older callers). driver: false leaves the seat empty (garage).
 */
export function createCarView(scene, spec, { build, color, driver = true } = {}) {
  let look = build ? cleanBuild(spec.id, build) : null;
  const model = buildModel(spec, look ? PAINTS[look.paint].hex : color ?? DEFAULT_COLOR[spec.id] ?? '#c9ccd0', look ? look.livery : false, look);
  const wheelSet = createWheels(model.design, model.id, look ?? {});
  const group = new THREE.Group(), lean = new THREE.Group();
  let rest = spec.restHeight ?? 0.5;
  const stance = stanceOf(model.id);
  const dropOf = (b) => stance.drop + (b?.suspension === 'coilover' ? COILOVER_DROP : 0);
  let drop = dropOf(look);
  // Body space starts midway between the axles, the CarState at the center of mass.
  const back = spec.axleFront !== undefined ? spec.axleFront - spec.wheelbase / 2 : 0;
  // Lowered: the body sits `drop` below the simulated ride height, the wheels stay where the physics puts them.
  lean.position.set(0, -rest - drop, back);
  lean.add(model.group);
  group.add(lean);
  const cockpit = createCockpit(model.seat, spec);
  // Both door mirrors are one mesh, the rear-view mirror is another; js/main.js hands them the picture (showMirrors).
  const doorGlass = createMirrorGlass([mirrorCrop('left'), mirrorCrop('right')]), innerGlass = createMirrorGlass(mirrorCrop('inner'));
  model.group.getObjectByName('mirrorGlass').material = doorGlass;
  cockpit.group.getObjectByName('mirrorGlass').material = innerGlass;
  model.group.add(cockpit.group);
  cockpit.setActive(false);
  // The driver as the outside cameras see him. He reads what the cockpit does with wheel and levers: there is one pair of hands.
  const figure = driver ? createDriverFigure(model.id, model.seat, spec, { controls: cockpit.controls }) : null;
  if (figure) model.group.add(figure.mesh);
  // Rain on the windscreen and side windows, and the wipers; drawn only from the driver's seat.
  const drops = createGlassDrops(model.group, model.seat, model.door.uniforms), windows = createDoorWindows(model.group, model.seat, model.door);
  let inCockpit = false;
  // Driver's eye in car space (+x left, +y up, +z forward, from the center of mass).
  const s = model.group.scale, e = model.seat.eye;
  const eye = new THREE.Vector3(e.x * s.x, e.y * s.y - rest - drop, e.z * s.z + back);
  let eyeY = eye.y;
  model.paint.userData.open?.(model.seat.open); // the player's own car shows its cabin through the glass
  // Planes of the cockpit cut-away box with outward normals: paint inside all six is not drawn.
  const c = model.seat.cutaway;
  const clipLocal = [[1, 0, 0, -c.x], [-1, 0, 0, -c.x], [0, 1, 0, -c.y1], [0, -1, 0, c.y0], [0, 0, 1, -c.z1], [0, 0, -1, c.z0]]
    .map(([x, y, z, k]) => new THREE.Plane(new THREE.Vector3(x, y, z), k));
  const clipWorld = clipLocal.map((p) => p.clone());
  let clipping = false;

  const d = model.design, wheelScale = (spec.wheelRadius ?? d.wheelY) / d.wheelY, tireR = d.wheelY * wheelScale / s.y;
  // Wheels 0 and 1 are the front axle. Spacers push them out, camber tilts the tops in.
  const wheels = [1, -1, 1, -1].map((side, i) => {
    const w = wheelSet.make(side), axle = i < 2 ? 0 : 1;
    w.root.scale.setScalar(wheelScale);
    w.root.rotation.order = 'YZX';
    group.add(w.root);
    return { ...w, side, spacer: side * stance.spacer[axle], camber: side * stance.camber[axle] };
  });

  const blobTex = shadowTexture();
  const blob = new THREE.Mesh(
    new THREE.PlaneGeometry((spec.width ?? 1.8) * 1.34, (spec.length ?? 4.5) * 1.16).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: blobTex, color: '#000000', transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 }),
  );
  blob.position.set(0, -rest + 0.02, back);
  blob.renderOrder = 4;
  group.add(blob);

  // Exhaust flames, embers and their glow light (js/car/flames.js): the light exists from now on.
  const exhaust = createFlames(model.tips, model.group, { light: true });

  // Headlights: one light for both lamps (js/car/beam.js), always in the scene so switching never changes the shaders.
  const [, ly, lz] = LAMPS[model.id] ?? LAMPS.kaido86, lamps = createBeam(model.id);
  lamps.light.position.set(0, ly, lz - BEAM_BACK);
  model.group.add(lamps.light);
  model.head.emissive.copy(lampColor(model.id));
  const beam = { position: new THREE.Vector3(), direction: new THREE.Vector3(0, 0, 1), right: new THREE.Vector3(-1, 0, 0), color: lampColor(model.id), power: 0 };
  let lightsOn = false;

  group.traverse((o) => { if (o.isMesh && o.castShadow) castPart(o, { beam: false }); });
  scene.add(group);

  const wear = createWear(); // brake heat and dirt of this run
  const inv = new THREE.Quaternion(), v = new THREE.Vector3(), leanInv = new THREE.Matrix4();
  let glowAt = null; // made when asked for
  let roll = 0, pitch = 0, brake = 0, lastF = 0, lastL = 0, primed = false;

  function showWear() {
    for (let i = 0; i < 4; i++) wheelSet.setGlow(i, wear.brakes[i]);
    wheelSet.setDirt(wear.dust + wear.soil);
    model.paint.userData.setDirt?.(wear.dust, wear.soil, wear.wet);
  }

  return {
    group,
    eye,
    /** Rain strength 0..1 on the glass (world look's rain); drawn only in the cockpit view. */
    rain: 0,
    /** How wet the road and the air are: the world's look ({ wet, rain }) or null, for the dirt and the brakes. */
    road: null,
    /** Lamps of js/car/signals.js ({ left, right, flash } 0..1), or null: all off. */
    signals: null,
    /** Tint of the drops: the light outside. */
    setDropTint(c) { drops.setTint(c); },
    /** The front side windows (js/car/doorWindows.js): press(), close(), open 0..1, moving -1..1. */
    windows,
    /** Called at the start of every wiper sweep with its length in s, or null. */
    setOnWipe(fn) { drops.onWipe = fn; },
    /** Small copy of the last frame that the drops bend (post.view), or null. */
    setGlassScene(t) { drops.setScene(t); },

    /** Copy the CarState. dt only drives lamps, flames and the extra lean; 0 freezes them. */
    update(car, dt) {
      group.position.set(car.pos.x, car.pos.y, car.pos.z);
      group.quaternion.set(car.quat.x, car.quat.y, car.quat.z, car.quat.w);
      cockpit.update(car, dt);
      figure?.update(car, dt);
      windows.update(dt);
      drops.update(dt, inCockpit ? this.rain : 0, car.speed);
      model.showWipers(!drops.mesh.visible);
      wear.update(car, dt, this.road);
      showWear();
      inv.copy(group.quaternion).invert();
      for (let i = 0; i < 4; i++) {
        const c = car.wheels[i], w = wheels[i];
        w.root.position.copy(v.set(c.pos.x - car.pos.x, c.pos.y - car.pos.y, c.pos.z - car.pos.z).applyQuaternion(inv));
        w.root.position.x += w.spacer;
        // steer is + to the right, a turn about +Y goes to the left.
        w.root.rotation.set(0, -c.steer, w.camber);
        w.spin.rotation.x = (c.spin % (Math.PI * 2)) * w.side;
      }

      // Extra lean from acceleration, so weight transfer reads well from the chase camera.
      if (dt > 0) {
        const vf = car.vel.x * car.forward.x + car.vel.y * car.forward.y + car.vel.z * car.forward.z;
        const vl = car.vel.x * car.left.x + car.vel.y * car.left.y + car.vel.z * car.left.z;
        const af = primed ? (vf - lastF) / dt : 0;
        // Sideways force on the body = turning of the velocity vector, not just the change along the side axis.
        const al = primed ? (vl - lastL) / dt + car.angVel.y * vf : 0;
        lastF = vf; lastL = vl; primed = true;
        const k = 1 - Math.exp(-6 * dt), hold = car.groundedCount >= 2 ? 1 : 0;
        const lim = (x) => Math.max(-LEAN_MAX, Math.min(LEAN_MAX, x));
        roll += (lim(al * 0.0022) * hold - roll) * k;
        pitch += (lim(-af * 0.0016) * hold - pitch) * k;
        lean.rotation.set(pitch, 0, roll);
        blob.material.opacity += ((hold ? 1 : 0) - blob.material.opacity) * Math.min(1, 10 * dt);

      }
      // The nitro flame follows car.boosting; dt = 0 freezes it.
      exhaust.update(dt, car.boosting || 0, car.rpm);
      // Bump stop: where a compressed wheel would tuck deeper than TUCK into its arch, the lowered body rides up.
      lean.position.y = -rest - drop;
      lean.updateMatrix();
      leanInv.copy(lean.matrix).invert();
      let lift = 0;
      for (let i = 0; i < 4; i++) {
        v.copy(wheels[i].root.position).applyMatrix4(leanInv).divide(s);
        // Only a wheel pushed up counts; a hanging wheel never lifts the body.
        lift = Math.max(lift, Math.hypot(v.z - (i < 2 ? d.axle : -d.axle), Math.max(0, v.y - d.wheelY)) + tireR - d.arch - TUCK);
      }
      // At most back to stock height: in a drift the outer wheel may tuck, the car stays low.
      lift = Math.min(lift, drop / s.y);
      lean.position.y += lift * s.y;
      eye.y = eyeY + lift * s.y;
      // The cockpit cut-away box follows the body after lean and lift are set.
      if (clipping) {
        group.updateMatrixWorld(true);
        for (let i = 0; i < 6; i++) clipWorld[i].copy(clipLocal[i]).applyMatrix4(model.group.matrixWorld);
      }
      // The brake key doubles as reverse, so it only lights the lamps while it slows the car down.
      const reversing = car.gear < 0;
      const on = car.brake > 0.05 && !(reversing && car.forwardSpeed < 0.3) ? 1 : 0;
      brake += (on - brake) * (dt > 0 ? 1 - Math.exp(-28 * dt) : 1);
      model.tail.emissiveIntensity = tailGlow(brake, lightsOn);
      model.reverse.emissiveIntensity = reversing ? 1.6 : 0;
      const flash = this.signals?.flash > 0.01 ? this.signals.flash : 0;
      lightTurn(model.turn.left, this.signals?.left ?? 0);
      lightTurn(model.turn.right, this.signals?.right ?? 0);
      lamps.setFlash(flash);
      model.head.emissiveIntensity = headGlow(lightsOn, flash);
      beam.power = lightsOn ? 1 + flash : 0;

      lamps.light.updateWorldMatrix(true, false);
      const m = lamps.light.matrixWorld;
      beam.position.setFromMatrixPosition(m);
      beam.direction.setFromMatrixColumn(m, 2).normalize();
      beam.right.setFromMatrixColumn(m, 0).normalize().negate(); // +x is the left side of a car
    },

    setVisible(on) { group.visible = on; },

    /**
     * Show a build (js/car/build.js): finish and carbon by uniforms, paint colour and livery redrawn into the same texture, rim swapped in place,
     * coilover drop. Only textures, geometry, colours and visibility change, so nothing recompiles.
     * Does nothing when the look is the same as now. `carSpec`: the spec the car now drives with (js/physics/specs.js
     * buildSpec); its ride height (the coilover lowers it) moves the body so body and physics agree.
     * @returns {boolean} whether anything changed
     */
    setLook(next, carSpec) {
      const b = cleanBuild(spec.id, next);
      const rest2 = carSpec?.restHeight ?? rest, raised = rest2 !== rest;
      if (raised) {
        const d = rest - rest2;
        eyeY += d; eye.y += d; lean.position.y += d; blob.position.y += d;
        rest = rest2;
      }
      const painted = model.setPaint(PAINTS[b.paint].hex, b.livery, b.finish);
      const rims = wheelSet.setLook(b);
      const shaped = model.setParts(b);
      if (shaped) exhaust.setTips(model.tips);
      const d2 = dropOf(b), lowered = d2 !== drop;
      if (lowered) {
        eyeY += drop - d2;
        eye.y += drop - d2;
        lean.position.y += drop - d2;
        drop = d2;
      }
      look = b;
      glowAt = null;
      return painted || rims || shaped || lowered || raised;
    },

    /** The build on show (a copy), or null for a car made with a plain colour. */
    get look() { return look ? { ...look } : null; },

    /** Wheel set (debugging and checks). */
    wheels: wheelSet,

    /** One lift-off pop flame on every exhaust tip (a backfire event), intensity 0..1. */
    flare(intensity, first = false, lift = false) { exhaust.flare(intensity, first, lift); },

    /** A fresh car at once: no flames, pops and embers, cold brakes, clean paint, both hands on the wheel (restart, respawn, car change). */
    resetFx() { exhaust.reset(); wear.reset(); showWear(); cockpit.reset(); figure?.reset(); },

    /** Brake heat and dirt of this run (js/car/wear.js), read only. */
    wear,

    /** Compile the flame shaders now, so the first nitro or pop never hitches. Call once after building. */
    compile(renderer, camera) { exhaust.compile(renderer, camera); },

    /** Flames, embers and their light (debugging). */
    flames: exhaust,

    /** Where the glow of the lamps sits (js/car/carGlow.js). */
    get glowAt() { return glowAt ??= glowPlace(model, { ...spec, restHeight: rest }, drop, look?.underglow); },

    /** Low beams: the light and the glowing lenses. */
    setHeadlights(on) {
      lightsOn = !!on;
      lamps.setOn(lightsOn);
      beam.power = lightsOn ? 1 : 0;
      model.head.emissiveIntensity = lightsOn ? LENS_ON : LENS_OFF;
    },

    get headlights() { return lightsOn; },

    /** Shadows in the headlights: px of the map, 0 = none (tierSettings().beamShadow). Only while a world loads: it changes the shaders. */
    setBeamShadow(px) {
      lamps.setShadow(px);
      // A material without lights keeps the program of an older world. The blobs of other players need the one of this world:
      // ask for it now, so the warm-up builds it and not the first sight of another car.
      blob.material.needsUpdate = true;
    },

    /** Material of the head lamps (js/fx/intro.js). */
    lampGlass: model.head,

    /** The light of the headlights itself (its shadow map: js/fx/air.js). */
    spotLight: lamps.light,

    /**
     * Where the headlights are and how they shine this frame, in world space (light in the air, smoke):
     * { position, direction, right: Vector3, color: Color of luminance 1, power: 0 when off }. Kept up to date by update().
     */
    beam,

    /** Steering wheel, hands and gauges (read-only use, e.g. debugging). */
    cockpit,

    /** The driver seen from outside (js/car/driverFigure.js), or null. */
    figure,

    /**
     * Fit the body to the camera: on the bonnet the cabin is hidden, from the driver's seat the inner lining,
     * arms and gauges are shown. Any other view shows the plain car with its driver.
     * @param {string} view camera mode
     */
    setView(view) {
      model.cabin.visible = view !== 'hood';
      model.inner.visible = view === 'cockpit';
      cockpit.setActive(view === 'cockpit');
      figure?.setVisible(view !== 'cockpit' && view !== 'hood');
      inCockpit = view === 'cockpit';
      windows.setVisible(inCockpit);
      exhaust.setHidden(view === 'cockpit');
      clipping = view === 'cockpit';
      model.paint.clippingPlanes = clipping ? clipWorld : null;
      model.paint.clipIntersection = true;
    },

    /** Older name of setView for the bonnet camera. */
    setHoodView(on) { this.setView(on ? 'hood' : 'chase'); },

    dispose() {
      scene.remove(group);
      model.dispose();
      cockpit.dispose();
      figure?.dispose();
      doorGlass.dispose(); innerGlass.dispose();
      drops.dispose();
      windows.dispose();
      wheelSet.dispose();
      blob.geometry.dispose(); blob.material.dispose(); blobTex.dispose();
      exhaust.dispose();
      lamps.dispose();
    },
  };
}
