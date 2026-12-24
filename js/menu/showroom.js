// DRIFTLINE showroom: the chosen car on a slowly turning table in a tuner workshop at night (hall.js). Own scene and
// camera, drawn into the game's canvas while the car screen is open (the world is not drawn then).
import * as THREE from 'three';
import { createCar } from '../physics/car.js';
import { createCarView } from '../car/carView.js';
import { tierOf } from '../world/quality.js';
import { DESIGNS } from '../car/designs.js';
import { closingAt, createEngineBay, openingAt } from '../car/engineBay.js';
import { createHall } from './hall.js';

const SPIN = 0.24;            // rad/s of the turntable
const SLIDE_TIME = 0.42;      // s for a car change
export const SLIDE_WAY = 9;   // m a car slides in from the side
/** Picture the floor mirrors, per graphics tier: share of the screen size, samples of the blur. */
const MIRROR = Object.freeze({ low: { scale: 0.3, taps: 6 }, medium: { scale: 0.5, taps: 10 }, high: { scale: 0.5, taps: 16 }, ultra: { scale: 0.75, taps: 20 } });
/** Colour grade of the hall for the post effects (same shape as Mood.grade in js/world/moods.js). */
const HALL_GRADE = Object.freeze({
  exposure: 1.05, contrast: 1.12, saturation: 1.06,
  lift: [0.0, 0.001, 0.003], gain: [1.0, 1.0, 1.0], vignette: 0.38,
  bloom: { strength: 0.22, radius: 0.45, threshold: 1.8 },
});

// --- Bonnet ----------------------------------------------------------------------------------------

/**
 * The bonnet of the car on show: builds the engine bay in small pieces, waits for its programs, lifts the lid, and on the way
 * out shuts it and frees everything. Knows no renderer, so the tests can drive it.
 * @param {{ create(entry: object, build: object): object, prepare(bay: object): Promise<void>, still?: () => boolean }} hooks
 *   create: the bay of a car (createEngineBay()); prepare: make its materials ready to draw; still: true to skip the motion
 */
export function createBonnet({ create, prepare, still = () => false }) {
  let bay = null, owner = null, compiled = false, rising = false, from = 0, time = 0, way = 0;
  const jobs = new Map(); // bay → how many times its programs are being made ready right now
  /** The renderer looks at the materials until their programs are done, so a bay is freed only after that. */
  function warm(b) {
    jobs.set(b, (jobs.get(b) ?? 0) + 1);
    const done = () => { const left = jobs.get(b) - 1; if (left) jobs.set(b, left); else { jobs.delete(b); if (b !== bay) b.dispose(); } };
    const work = prepare(b);
    work.then(done, done);
    return work;
  }
  function drop() {
    const old = bay;
    bay = owner = null; way = 0;
    if (!old) return;
    if (jobs.has(old)) old.setOpen(0); else old.dispose();
  }
  return {
    get way() { return way; },
    get bay() { return bay; },
    /** Another build on the car on show: the engine follows at once. */
    setLook(entry, build) {
      if (entry !== owner || !bay) return;
      bay.setParts(build);
      warm(bay);
    },
    /** Once per frame. `entry`: the car whose bonnet should be up, or null. */
    update(dt, entry) {
      if (!bay && entry) {
        bay = create(entry, entry.build); owner = entry;
        compiled = false; rising = false; from = way = 0; time = Infinity;
      }
      if (!bay) return;
      const want = entry === owner;
      if (!bay.available) { if (!want) drop(); return; }
      if (want && !compiled) {
        if (!bay.step(8)) return;
        compiled = true; time = -1; // the lid waits for the programs
        const mine = bay;
        warm(bay).then(() => { if (bay === mine) time = Infinity; });
        return;
      }
      if (time < 0) { if (!want) drop(); return; }
      bay.step(8); // another engine, if one was chosen
      if (want !== rising) { rising = want; from = way; time = 0; } else time += dt;
      if (still()) time = Infinity;
      way = rising ? from + (1 - from) * openingAt(time) : from * closingAt(time);
      if (!rising && way <= 0) drop(); else bay.setOpen(way);
    },
    /** Shut at once and free, or free once its programs are done: the page is left or a race starts. */
    drop,
  };
}

// --- Garage camera: pure math, exported for the tests ---------------------------------------------

/** Parts the camera can show; anything else means 'overview'. */
export const FOCUS_PARTS = Object.freeze(['overview', 'paint', 'wheel', 'suspension', 'engine', 'bonnet', 'rear', 'front', 'exhaust']);
export const FOCUS_TIME = 0.6;  // s for the ease between views
const FOV = 28;                 // vertical, degrees
const DEG = Math.PI / 180;
/** Direction (azimuth around +y, from +z) the camera looks from in the overview; every preset turns the car so it sees its part from here, so the light and floor stay the same. */
const VIEW_AZ = Math.atan2(7.4, 8.6);
/** On wide screens the part sits this much of the half width right of centre (rows left, stats right). */
const FOCUS_SCREEN_X = 0.12;

/** Angle in (-PI, PI]. */
export function wrapAngle(a) {
  const t = 2 * Math.PI, r = (((a + Math.PI) % t) + t) % t - Math.PI;
  return r === -Math.PI ? Math.PI : r;
}

/** The angle equal to `to` (mod 2 PI) that is nearest to `from`: turning there is the short way round. */
export function nearestAngle(from, to) { return from + wrapAngle(to - from); }

/** Cubic ease-in-out of t in [0, 1]. */
export function easeInOut(t) {
  const x = Math.min(1, Math.max(0, t));
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
}

/**
 * The normal orbit view (today's framing): camera and look target, world space, car at the origin.
 * @param {number} aspect
 * @param {{yaw:number, cx:number, cy:number, cz:number, tx:number, ty:number, tz:number}} out yaw is NaN: the table keeps turning
 */
export function overviewView(aspect, out) {
  // The info panel sits on the left: frame the car right of the middle on wide screens.
  // Narrow windows: step back so the car still fits next to the panel.
  const shift = aspect > 1.05 ? 1.7 : 0, back = Math.max(1, 1.6 / aspect);
  out.yaw = NaN;
  out.cx = (7.4 - shift) * back; out.cy = 2.1 * back; out.cz = 8.6 * back;
  out.tx = -shift * 0.95; out.ty = 0.62; out.tz = -shift * 0.45;
  return out;
}

/**
 * A close view of one part: the table angle that turns the part toward the camera, plus camera and look
 * target in world space (car at the origin, turned by `yaw`). Car space: +x left, +y up, +z forward,
 * origin at the center of mass on the ground (as the showroom places it).
 * @param {string} part one of FOCUS_PARTS except 'overview' (unknown parts give 'paint')
 * @param {{length:number, height:number, wheelbase:number, trackWidth:number, wheelRadius:number, axleFront:number}} d car sizes (CAR_SPECS)
 * @param {number} aspect
 * @param {{yaw:number, cx:number, cy:number, cz:number, tx:number, ty:number, tz:number}} out
 */
export function focusView(part, d, aspect, out) {
  const L = d.length, H = d.height, r = d.wheelRadius, af = d.axleFront ?? d.wheelbase / 2;
  const mid = af - d.wheelbase / 2;          // body centre, midway between the axles
  const side = d.trackWidth / 2 + 0.05;      // outer face of the wheel, near enough
  let tx = 0, ty, tz, az, el, dist;          // target in car space; camera azimuth from +z and elevation, degrees
  switch (part) {
    case 'wheel':      tx = side; ty = r; tz = af; az = 64; el = 7; dist = 8.4 * r; break;              // front rim, spokes at an angle
    case 'suspension': tx = side; ty = 1.45 * r; tz = af; az = 95; el = -2; dist = 10 * r; break;       // low, side-on: tire to arch, sill
    case 'engine':     ty = 0.6 * H; tz = mid + 0.29 * L; az = 26; el = 36; dist = 0.9 * L; break;       // into the engine bay from above the nose
    case 'bonnet':     ty = 0.45 * H; tz = mid + 0.3 * L; az = 30; el = 27; dist = 1.2 * L; break;       // shut, from above the nose
    case 'rear':       ty = 0.45 * H; tz = mid - 0.12 * L; az = 148; el = 13; dist = 1.7 * L; break;    // rear three-quarter
    case 'front':      ty = 0.24 * H; tz = mid + 0.42 * L; az = 32; el = 5; dist = 1.0 * L; break;      // nose low: lip and splitter
    case 'exhaust':    ty = 0.22 * H; tz = mid - 0.42 * L; az = 150; el = 7; dist = 1.15 * L; break;     // tail low: pipes and diffuser
    default:           ty = 0.42 * H; tz = mid; az = 66; el = 10; dist = 2.25 * L;                      // paint: whole car, three-quarter side
  }
  const wide = aspect > 1.05;
  dist *= wide ? 1 : Math.max(1, 1.25 / aspect);
  az *= DEG; el *= DEG;
  const lx = tx + dist * Math.cos(el) * Math.sin(az), ly = ty + dist * Math.sin(el), lz = tz + dist * Math.cos(el) * Math.cos(az);
  // Turn the car so the camera, seen from car space at `az`, sits at VIEW_AZ in the world.
  const yaw = VIEW_AZ - az, c = Math.cos(yaw), s = Math.sin(yaw);
  out.yaw = yaw;
  out.tx = tx * c + tz * s; out.ty = ty; out.tz = -tx * s + tz * c;
  out.cx = lx * c + lz * s; out.cy = ly; out.cz = -lx * s + lz * c;
  if (wide) { // pan sideways so the part sits a little right of centre, between the rows and the stats
    const fx = out.tx - out.cx, fz = out.tz - out.cz, n = Math.hypot(fx, fz) || 1;
    const p = dist * Math.tan(FOV * DEG / 2) * aspect * FOCUS_SCREEN_X;
    const rx = -fz / n * p, rz = fx / n * p; // camera right, scaled
    out.cx -= rx; out.cz -= rz; out.tx -= rx; out.tz -= rz;
  }
  return out;
}

/**
 * @param {THREE.WebGLRenderer} renderer
 * @param {Record<string, object>} specs CAR_SPECS
 * @param {{colors?: Record<string, string>, post?: object}} [opts] post: draw through these post effects (js/fx/post.js)
 * @returns {{show(carId: string, dir?: number, build?: object): void, setLook(build: object): void, focus(part: string): void, render(dt: number): void, pause(): void, dispose(): void, readonly carId: string|null, readonly focused: string}}
 */
export function createShowroom(renderer, specs, { colors = {}, post = null } = {}) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 0.1, 120);
  scene.background = new THREE.Color('#05070a');
  const hall = createHall(renderer);
  scene.add(hall.group);

  /** One car on show. Built on first use, then kept. */
  const shown = new Map();
  function carEntry(id, build) {
    if (shown.has(id)) return shown.get(id);
    const spec = specs[id];
    const holder = new THREE.Group();
    const carView = createCarView(holder, spec, { ...(build ? { build } : { color: colors[id] }), driver: false });
    carView.setView('chase');
    carView.setHeadlights(false);
    // Its lamps stay dark here. Out of the scene they cost nothing, and two cars at once do not change the light count
    // (which would compile every material again in the middle of the slide).
    holder.traverse((o) => { if (o.isLight) o.visible = false; });
    const state = createCar(spec, 'arcade', { pos: { x: 0, y: 0, z: 0 }, yaw: 0 });
    carView.update(state, 0);
    holder.visible = false;
    scene.add(holder);
    hall.reflectIn(holder);
    // Shadow on the floor: the footprint, around the middle of the body (the holder sits at the center of mass).
    const shade = { x: 0, z: 0, yaw: 0, width: spec.width, length: spec.length }, middle = spec.axleFront - spec.wheelbase / 2;
    const entry = { id, holder, view: carView, state, shade, middle, build };
    shown.set(id, entry);
    hall.warm(scene);
    return entry;
  }

  /** Apply a build to a car on the table, at once. */
  function applyLook(entry, build) {
    if (!build) return;
    entry.build = build;
    if (entry.view.setLook(build)) {
      entry.view.update(entry.state, 0);
      hall.reflectIn(entry.holder);
    }
    bonnet.setLook(entry, build); // turbo and intake do not show on the car itself
  }

  let currentId = null, leaving = null, slide = 1, slideDir = 1, yaw = -0.6, spinVel = 0;
  const size = new THREE.Vector2();
  const right = new THREE.Vector3();

  // Garage camera: 'overview' orbits and spins; a part stops the table, turns the car to the part's angle and
  // eases the camera there. The ease runs from where the camera was (`camFrom`, `tgtFrom`) to the view of the
  // current part, which is worked out every frame, so a resize or a car change lands on the right spot.
  let focusPart = 'overview', ease = 1, yawFrom = 0, yawTo = 0, yawEasing = false, framed = false, lastAspect = 16 / 9;
  const goal = { yaw: NaN, cx: 0, cy: 0, cz: 0, tx: 0, ty: 0, tz: 0 };
  const camFrom = new THREE.Vector3(), tgtFrom = new THREE.Vector3(), camGoal = new THREE.Vector3(), tgtGoal = new THREE.Vector3();
  const camNow = new THREE.Vector3(), tgtNow = new THREE.Vector3();
  const reducedMotion = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  const blank = new THREE.WebGLRenderTarget(4, 4);
  const bonnet = createBonnet({
    create(entry, build) {
      // The painted cabin wears the same material; the body is the bigger one.
      let skin = null;
      entry.holder.traverse((o) => { if (o.material?.name === 'carPaint' && !(skin?.geometry.index.count > o.geometry.index.count)) skin = o; });
      return createEngineBay({ group: skin.parent, paint: skin.material, design: DESIGNS[entry.id], id: entry.id }, specs[entry.id], build);
    },
    prepare(bay) {
      hall.reflectIn(bay.group);
      // Built for drawing into a target, as the post effects do; without them also for the canvas.
      const compile = () => renderer.compileAsync(bay.group, camera, scene), to = renderer.getRenderTarget();
      renderer.setRenderTarget(blank);
      const work = [compile()];
      renderer.setRenderTarget(to);
      if (!post) work.push(compile());
      return Promise.all(work);
    },
    still: () => !!reducedMotion?.matches,
  });

  /** The wanted view for the current part and car, into `goal`. */
  function viewGoal(aspect) {
    const spec = currentId && specs[currentId];
    if (focusPart === 'overview' || !spec) return overviewView(aspect, goal);
    return focusView(focusPart, spec, aspect, goal);
  }

  /** Start the ease from the camera as it is now to the view of `focusPart`. */
  function startFocus() {
    const cut = !framed || !!reducedMotion?.matches;
    camFrom.copy(camNow);
    tgtFrom.copy(tgtNow);
    ease = cut ? 1 : 0;
    viewGoal(lastAspect);
    // While the player drags the car, the camera still moves but the table stays in their hand.
    yawEasing = !Number.isNaN(goal.yaw) && dragX === null;
    if (yawEasing) {
      spinVel = 0;
      yawFrom = yaw;
      yawTo = nearestAngle(yaw, goal.yaw);
      if (cut) { yaw = yawTo; yawEasing = false; }
    }
  }

  // Drag on the canvas to turn the table by hand.
  let dragX = null, dragT = 0;
  const canvas = renderer.domElement;
  const onDown = (e) => { if (active) { dragX = e.clientX; dragT = e.timeStamp; spinVel = 0; yawEasing = false; } };
  const onMove = (e) => {
    if (dragX === null) return;
    if (!(e.buttons & 1)) { dragX = null; return; } // the button came up outside the window
    const turn = (e.clientX - dragX) * 0.01;
    yaw += turn;
    spinVel = Math.max(-8, Math.min(8, turn / Math.max(0.008, (e.timeStamp - dragT) / 1000)));
    dragX = e.clientX;
    dragT = e.timeStamp;
  };
  const onUp = () => { dragX = null; };
  canvas.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  window.addEventListener('blur', onUp);
  let active = false;

  function place(slot, entry, offset) {
    const { holder, shade, middle } = entry;
    holder.position.set(right.x * offset, 0, right.z * offset);
    holder.rotation.y = shade.yaw = yaw;
    shade.x = holder.position.x + Math.sin(yaw) * middle;
    shade.z = holder.position.z + Math.cos(yaw) * middle;
    hall.place(slot, shade);
  }

  return {
    get carId() { return currentId; },

    /** Show a car, with `build` (js/car/build.js) applied if given. A different car slides in from the side it was asked for. */
    show(carId, dir = 1, build) {
      if (!specs[carId]) return;
      if (carId === currentId) { applyLook(shown.get(carId), build); return; }
      if (currentId) {
        if (leaving && leaving.id !== carId) leaving.holder.visible = false;
        leaving = shown.get(currentId);
        slide = 0;
        slideDir = dir >= 0 ? 1 : -1;
      }
      currentId = carId;
      const entry = carEntry(carId, build);
      applyLook(entry, build);
      entry.holder.visible = true;
      if (focusPart !== 'overview') startFocus(); // the same part, framed for the new car's size
    },

    /**
     * Show one part up close: one of FOCUS_PARTS; 'engine' also opens the bonnet (createBonnet()). The table stops and turns,
     * the camera eases there in FOCUS_TIME (a cut with prefers-reduced-motion). 'overview' (and anything
     * unknown) goes back to the turning table. The same part again changes nothing.
     */
    focus(part) {
      const p = FOCUS_PARTS.includes(part) ? part : 'overview';
      if (p === focusPart) return;
      focusPart = p;
      startFocus();
    },

    /** The part in view ('overview' when none). */
    get focused() { return focusPart; },

    /** Apply a build to the car on show, at once (garage preview). */
    setLook(build) {
      const entry = currentId && shown.get(currentId);
      if (entry) applyLook(entry, build);
    },

    /** Turn the table and draw. While the light of the hall is still being worked out, the last picture stays on the canvas. */
    render(dt) {
      if (!hall.step()) return;
      active = true;
      renderer.getSize(size);
      const aspect = size.x / Math.max(1, size.y);
      if (Math.abs(camera.aspect - aspect) > 1e-3) { camera.aspect = aspect; camera.updateProjectionMatrix(); }
      lastAspect = aspect;
      viewGoal(aspect);
      camGoal.set(goal.cx, goal.cy, goal.cz);
      tgtGoal.set(goal.tx, goal.ty, goal.tz);
      ease = Math.min(1, ease + dt / FOCUS_TIME);
      const k = easeInOut(ease);
      camNow.lerpVectors(camFrom, camGoal, k);
      tgtNow.lerpVectors(tgtFrom, tgtGoal, k);
      framed = true;
      camera.position.copy(camNow);
      camera.lookAt(tgtNow);
      camera.updateMatrixWorld();
      right.setFromMatrixColumn(camera.matrixWorld, 0);
      right.y = 0;
      right.normalize();

      if (dragX === null) {
        spinVel *= Math.exp(-2.5 * dt); // a flick keeps turning for a moment
        if (yawEasing) {
          yaw = yawFrom + (yawTo - yawFrom) * k;
          if (ease >= 1) yawEasing = false;
        } else {
          // The table spins on the overview only; back from a part, the spin picks up with the ease.
          yaw += ((focusPart === 'overview' ? SPIN * k : 0) + spinVel) * dt;
        }
      }
      hall.turn(yaw);
      slide = Math.min(1, slide + dt / SLIDE_TIME);
      const e = 1 - (1 - slide) ** 3; // ease out
      const cur = currentId && shown.get(currentId);
      if (cur) place(0, cur, (1 - e) * SLIDE_WAY * slideDir);
      if (leaving) {
        place(1, leaving, -e * SLIDE_WAY * slideDir);
        if (slide >= 1) { leaving.holder.visible = false; leaving = null; hall.place(1, null); }
      }
      bonnet.update(dt, focusPart === 'engine' ? cur : null);
      hall.mirror(scene, camera, MIRROR[tierOf(post?.tier)]);
      if (post) post.render(scene, camera, { grade: HALL_GRADE });
      else renderer.render(scene, camera);
    },

    /** Stop reacting to drags; the bonnet is shut and freed; call when the car screen closes. */
    pause() { active = false; dragX = null; bonnet.drop(); },

    dispose() {
      bonnet.drop();
      blank.dispose();
      canvas.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('blur', onUp);
      for (const e of shown.values()) e.view.dispose();
      shown.clear();
      hall.dispose();
    },
  };
}
