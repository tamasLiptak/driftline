// Ghost car: the player's car model drawn see-through and slightly blue, fading out near the camera.
// docs/superpowers/specs/2026-12-18-ghost-design.md, section "View".
//
// Own model, wheels and materials (nothing is shared with the player's car view, so dispose() is safe).
// No lights, no shadows, no flames, no cockpit: the light count never changes, and every ghost material is an unlit
// MeshBasicMaterial in one of two shader variants (with or without a map), so showing, hiding and fading never
// compiles a program.
import * as THREE from 'three';
import { buildModel } from './model.js';
import { createWheels } from './wheels.js';
import { stanceOf } from './stance.js';
import { PAINTS, cleanBuild } from './build.js';
import { buildSpec } from '../physics/specs.js';
import { COILOVER_DROP } from './carView.js';

/** Opacity of the ghost when it is far enough from the camera. */
export const GHOST_OPACITY = 0.35;
/** m from the camera: invisible at or below NEAR, full ghost opacity at or beyond FAR. */
export const GHOST_NEAR = 6;
export const GHOST_FAR = 10;
/** Draw order: as the player's glass (5), so ghost and glass sort by depth; after skid marks and the contact shadow. */
export const GHOST_RENDER_ORDER = 5;

// Unlit on purpose: a lit ghost right in the player's low beams turns into a white blob (and blooms), and an unlit one
// reads the same on bright and dark tracks. The paint map still carries the livery and the shade along the panel gaps.
const TINT = new THREE.Color('#86c4ff');      // light blue mixed into every colour
const TINT_MAPPED = 0.5, TINT_PLAIN = 0.65;   // how much blue: maps (paint, livery, lamps) keep more of their own colour
const BRIGHT = 0.8;                           // unlit colour scale, so the ghost does not glow brighter than the cars
const GLASS = 0.55;                           // glass is fainter than the body
const RIM = new THREE.Color('#5c6469'), RIMS = 0.6; // rims: lip, spokes, disc and barrel stack up, so fainter
const LEAN_MAX = 0.02, TUCK = 0.012;          // as in carView.js
const lim = (x) => Math.max(-LEAN_MAX, Math.min(LEAN_MAX, x));

/**
 * Ghost opacity at `distance` m from the camera: 0 up to GHOST_NEAR, GHOST_OPACITY from GHOST_FAR, smooth between.
 * @param {number} distance
 */
export function ghostOpacity(distance) {
  if (!(distance > GHOST_NEAR)) return 0;
  if (distance >= GHOST_FAR) return GHOST_OPACITY;
  const t = (distance - GHOST_NEAR) / (GHOST_FAR - GHOST_NEAR);
  return GHOST_OPACITY * t * t * (3 - 2 * t);
}

/**
 * @param {THREE.Scene} scene
 * @param {object} spec CarSpec the ghost drove with (js/physics/specs.js, buildSpec)
 * @param {object} [build] garage build of the ghost run (js/car/build.js); null = the stock look
 * @returns {{ group: THREE.Group, update(car: object, dt: number, cameraPosition?: THREE.Vector3): void,
 *   setVisible(on: boolean): void, setLook(build: object, carSpec?: object): boolean, readonly opacity: number, dispose(): void }}
 */
export function createGhostView(scene, spec, build) {
  let look = cleanBuild(spec.id, build);
  const model = buildModel(spec, PAINTS[look.paint].hex, look.livery, look);
  const wheelSet = createWheels(model.design, model.id, look);
  const group = new THREE.Group(), lean = new THREE.Group();
  group.name = 'ghost';
  let rest = spec.restHeight ?? 0.5;
  const stance = stanceOf(model.id);
  const dropOf = (b) => stance.drop + (b?.suspension === 'coilover' ? COILOVER_DROP : 0);
  let drop = dropOf(look);
  const back = spec.axleFront !== undefined ? spec.axleFront - spec.wheelbase / 2 : 0;
  lean.position.set(0, -rest - drop, back);
  lean.add(model.group);
  group.add(lean);

  // --- materials: one ghost copy per source material, all of one of two variants (map or none) ---
  /** [material, share of the ghost opacity] */
  const ghostMats = [];
  const copies = new Map();
  const white = new THREE.Color(1, 1, 1);
  function ghostOf(src) {
    let m = copies.get(src);
    if (m) return m;
    const glass = src.transparent === true;
    const map = !glass && src.map ? src.map : null;
    // Rims carry their colours as vertex colours on a white base: a mid grey stands in for them.
    const rim = src.vertexColors === true;
    const base = map ? white.clone() : rim ? RIM.clone() : src.color.clone();
    const color = base.lerp(TINT, glass || rim ? 0.3 : map ? TINT_MAPPED : TINT_PLAIN);
    const share = glass ? GLASS : rim ? RIMS : 1;
    m = new THREE.MeshBasicMaterial({
      map, color: color.multiplyScalar(BRIGHT),
      transparent: true, opacity: GHOST_OPACITY * share, depthWrite: false, side: THREE.FrontSide,
    });
    m.name = `ghost.${map ? 'mapped' : 'plain'}`;
    copies.set(src, m);
    ghostMats.push([m, share]);
    return m;
  }
  const dress = (mesh) => {
    mesh.material = ghostOf(mesh.material);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.renderOrder = GHOST_RENDER_ORDER;
  };

  // Body: only the outside. Interior, seats, cage, the cockpit lining and the dark liners and underbody are left out:
  // seen through a see-through skin they only stack up into a muddy core.
  const outer = new Set(model.group.children.filter((o) => o.isMesh).map((o) => o.material));
  const drop$ = [];
  model.group.traverse((o) => {
    if (o === model.inner) { drop$.push(o); return; }
    if (!o.isMesh) return;
    const m = o.material;
    const inCabin = o.parent === model.cabin;
    const keep = inCabin ? outer.has(m) || m.transparent === true : !(m.side === THREE.DoubleSide && (m.metalness ?? 0) < 0.5);
    if (!keep) drop$.push(o);
  });
  for (const o of drop$) o.removeFromParent();
  model.group.traverse((o) => { if (o.isMesh) dress(o); });

  // Wheels 0 and 1 are the front axle, as in carView.js.
  const d = model.design, s = model.group.scale;
  const wheelScale = (spec.wheelRadius ?? d.wheelY) / d.wheelY, tireR = d.wheelY * wheelScale / s.y;
  const wheels = [1, -1, 1, -1].map((side, i) => {
    const w = wheelSet.make(side), axle = i < 2 ? 0 : 1;
    w.root.scale.setScalar(wheelScale);
    w.root.rotation.order = 'YZX';
    w.root.traverse((o) => { if (o.isMesh) dress(o); });
    group.add(w.root);
    return { ...w, side, spacer: side * stance.spacer[axle], camber: side * stance.camber[axle] };
  });

  scene.add(group);

  const inv = new THREE.Quaternion(), v = new THREE.Vector3(), leanInv = new THREE.Matrix4();
  let shown = true, opacity = GHOST_OPACITY;
  let roll = 0, pitch = 0, lastF = 0, lastL = 0, primed = false;

  function setOpacity(a) {
    if (Math.abs(a - opacity) < 0.002 && (a === 0) === (opacity === 0)) return;
    opacity = a;
    for (const [m, k] of ghostMats) m.opacity = a * k;
  }

  return {
    group,

    /**
     * Draw `car` (a CarState or a dummy filled by applyFrame) and fade by the camera distance.
     * dt drives the small extra lean only; 0 freezes it. Without cameraPosition the ghost is fully shown.
     */
    update(car, dt, cameraPosition) {
      group.position.set(car.pos.x, car.pos.y, car.pos.z);
      setOpacity(cameraPosition ? ghostOpacity(group.position.distanceTo(cameraPosition)) : GHOST_OPACITY);
      group.visible = shown && opacity > 0;
      if (!group.visible) { primed = false; return; }
      group.quaternion.set(car.quat.x, car.quat.y, car.quat.z, car.quat.w);
      inv.copy(group.quaternion).invert();
      for (let i = 0; i < 4; i++) {
        const c = car.wheels[i], w = wheels[i];
        w.root.position.copy(v.set(c.pos.x - car.pos.x, c.pos.y - car.pos.y, c.pos.z - car.pos.z).applyQuaternion(inv));
        w.root.position.x += w.spacer;
        w.root.rotation.set(0, -c.steer, w.camber);
        w.spin.rotation.x = (c.spin % (Math.PI * 2)) * w.side;
      }
      // The same small extra lean from acceleration as the player's car.
      if (dt > 0 && car.forward && car.left && car.angVel) {
        const vf = car.vel.x * car.forward.x + car.vel.y * car.forward.y + car.vel.z * car.forward.z;
        const vl = car.vel.x * car.left.x + car.vel.y * car.left.y + car.vel.z * car.left.z;
        const af = primed ? (vf - lastF) / dt : 0;
        const al = primed ? (vl - lastL) / dt + car.angVel.y * vf : 0;
        lastF = vf; lastL = vl; primed = true;
        const k = 1 - Math.exp(-6 * dt), hold = car.groundedCount >= 2 ? 1 : 0;
        roll += (lim(al * 0.0022) * hold - roll) * k;
        pitch += (lim(-af * 0.0016) * hold - pitch) * k;
        lean.rotation.set(pitch, 0, roll);
      }
      // Bump stop as in carView.js: a lowered body rides up where a compressed wheel would tuck too deep.
      lean.position.y = -rest - drop;
      lean.updateMatrix();
      leanInv.copy(lean.matrix).invert();
      let lift = 0;
      for (let i = 0; i < 4; i++) {
        v.copy(wheels[i].root.position).applyMatrix4(leanInv).divide(s);
        lift = Math.max(lift, Math.hypot(v.z - (i < 2 ? d.axle : -d.axle), Math.max(0, v.y - d.wheelY)) + tireR - d.arch - TUCK);
      }
      lean.position.y += Math.min(lift, drop / s.y) * s.y;
    },

    /** Off: hidden (no ghost, setting off, menus). On: shown again from the next update, faded by distance. */
    setVisible(on) {
      shown = !!on;
      group.visible = shown && opacity > 0;
    },

    /**
     * Wear another build of the same car: paint, livery, rims, coilover drop. Textures and geometry change in place,
     * the ghost materials stay, so nothing recompiles. `carSpec` (optional): the spec of that build, for its ride height.
     * @returns {boolean} whether anything changed
     */
    setLook(next, carSpec) {
      const b = cleanBuild(spec.id, next);
      const rest2 = (carSpec ?? buildSpec(spec.id, b))?.restHeight ?? rest;
      const painted = model.setPaint(PAINTS[b.paint].hex, b.livery, b.finish);
      const rims = wheelSet.setLook(b);
      const shaped = model.setParts(b); // same meshes with their ghost materials, new geometry
      const d2 = dropOf(b), changed = d2 !== drop || rest2 !== rest;
      drop = d2; rest = rest2;
      lean.position.y = -rest - drop;
      look = b;
      return painted || rims || shaped || changed;
    },

    /** The build on show (a copy). */
    get look() { return { ...look }; },

    /** Opacity now (0 = faded out next to the camera). */
    get opacity() { return opacity; },

    /** The ghost's own materials (checks). */
    get materials() { return ghostMats.map(([m]) => m); },

    /** Remove from the scene and free the ghost's own model, wheels, textures and materials. */
    dispose() {
      scene.remove(group);
      for (const [m] of ghostMats) m.dispose();
      model.dispose();
      wheelSet.dispose();
    },
  };
}
