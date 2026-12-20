// DRIFTLINE showroom: the chosen car on a slowly turning table in a dark studio. Own scene and
// camera, drawn into the game's canvas while the car screen is open (the world is not drawn then).
// Studio light comes from a small generated environment map; the floor "reflection" is a mirrored
// copy of the car seen through a dark, partly transparent floor.
import * as THREE from 'three';
import { createCar } from '../physics/car.js';
import { createCarView } from '../car/carView.js';

const SPIN = 0.24;            // rad/s of the turntable
const SLIDE_TIME = 0.42;      // s for a car change
const TABLE_RADIUS = 3.3;
const ACCENT = '#aab0b9';    // calm light grey: the turntable ring, no glow (ui redesign)
/** Colour grade of the studio for the post effects (same shape as Mood.grade in js/world/moods.js). */
const STUDIO_GRADE = Object.freeze({
  exposure: 0.95, contrast: 1.12, saturation: 1.04,
  lift: [0.0, 0.001, 0.003], gain: [1.0, 1.0, 1.0], vignette: 0.38,
  bloom: { strength: 0.22, radius: 0.45, threshold: 1.8 },
});

// --- Garage camera: pure math, exported for the tests ---------------------------------------------

/** Parts the camera can show; anything else means 'overview'. */
export const FOCUS_PARTS = Object.freeze(['overview', 'paint', 'wheel', 'suspension', 'engine', 'rear', 'front', 'exhaust']);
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
    case 'engine':     ty = 0.45 * H; tz = mid + 0.3 * L; az = 30; el = 27; dist = 1.2 * L; break;       // nose and bonnet from above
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

/** Radial alpha ramp for the floor: see-through near the car, solid at the edge. */
function floorTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  r.addColorStop(0, 'rgba(255,255,255,0.48)');
  r.addColorStop(0.16, 'rgba(255,255,255,0.6)');
  r.addColorStop(0.32, 'rgba(255,255,255,0.9)');
  r.addColorStop(0.5, 'rgba(255,255,255,1)');
  g.fillStyle = r;
  g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/** Soft pool of light on the floor under the table. */
function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,0.5)');
  r.addColorStop(0.55, 'rgba(255,255,255,0.16)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

/** Studio for reflections: a dark room with a few big soft boxes, prefiltered once. */
function studioEnvironment(renderer) {
  const room = new THREE.Scene();
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const wall = new THREE.MeshBasicMaterial({ color: '#1a1d22', side: THREE.BackSide });
  const box = new THREE.Mesh(geo, wall);
  box.scale.set(30, 14, 30);
  box.position.y = 6;
  room.add(box);
  const panel = (color, strength, sx, sy, sz, x, y, z) => {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength) }));
    m.scale.set(sx, sy, sz);
    m.position.set(x, y, z);
    room.add(m);
    return m;
  };
  panel('#ffffff', 6, 14, 0.2, 3, 0, 12.5, 0);          // long strip overhead
  panel('#ffffff', 3.2, 0.2, 5, 9, -14.5, 5, 2);         // side softbox
  panel('#dfe9ff', 2.4, 0.2, 4, 7, 14.5, 4, -3);         // cool fill
  panel('#ffd9a0', 1.6, 10, 3, 0.2, 0, 3, -14.5);        // warm back
  panel('#ffffff', 1.2, 8, 0.6, 0.2, 0, 1.2, 14.5);      // low front edge
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(room, 0.03);
  pmrem.dispose();
  room.traverse((o) => { if (o.material) o.material.dispose(); });
  geo.dispose();
  return target;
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
  const env = studioEnvironment(renderer);
  scene.environment = env.texture;
  scene.environmentIntensity = 0.9;
  scene.background = new THREE.Color('#090b0e');
  scene.fog = new THREE.Fog('#090b0e', 14, 34);

  const disposables = [env];
  const keep = (x) => { disposables.push(x); return x; };

  // Light: soft key from the front left, rim from behind, a little sky.
  scene.add(new THREE.HemisphereLight('#c9d6ea', '#16181c', 0.7));
  const key = new THREE.DirectionalLight('#fff4e6', 2.1);
  key.position.set(5, 7, 6);
  const rim = new THREE.DirectionalLight('#a8eee6', 2.4); // teal-tinted rim, matches the menu
  rim.position.set(-4, 4, -8);
  const fill = new THREE.DirectionalLight('#ffffff', 0.6);
  fill.position.set(-7, 2, 3);
  scene.add(key, rim, fill);

  // Floor: dark, see-through near the table, over the mirrored cars.
  const floorTex = keep(floorTexture());
  const floor = new THREE.Mesh(keep(new THREE.CircleGeometry(40, 64).rotateX(-Math.PI / 2)),
    keep(new THREE.MeshBasicMaterial({ color: '#0b0d10', alphaMap: floorTex, transparent: true })));
  floor.renderOrder = 1;
  scene.add(floor);
  const glowTex = keep(glowTexture());
  const glow = new THREE.Mesh(keep(new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2)),
    keep(new THREE.MeshBasicMaterial({ color: '#8f9aa8', map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
  glow.position.y = 0.004;
  glow.renderOrder = 2;
  scene.add(glow);

  // Turntable rim: a thin glowing ring and tick marks that show the rotation.
  const table = new THREE.Group();
  const ring = new THREE.Mesh(keep(new THREE.RingGeometry(TABLE_RADIUS, TABLE_RADIUS + 0.05, 96).rotateX(-Math.PI / 2)),
    keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(ACCENT).multiplyScalar(1.4), transparent: true, opacity: 0.85, depthWrite: false })));
  const inner = new THREE.Mesh(keep(new THREE.RingGeometry(TABLE_RADIUS - 0.42, TABLE_RADIUS - 0.4, 96).rotateX(-Math.PI / 2)),
    keep(new THREE.MeshBasicMaterial({ color: '#5d6570', transparent: true, opacity: 0.6, depthWrite: false })));
  const tickGeo = keep(new THREE.PlaneGeometry(0.035, 0.22).rotateX(-Math.PI / 2));
  const tickMat = keep(new THREE.MeshBasicMaterial({ color: '#7d8794', transparent: true, opacity: 0.7, depthWrite: false }));
  const ticks = new THREE.InstancedMesh(tickGeo, tickMat, 48);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), s1 = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2, r = TABLE_RADIUS - 0.2;
    q.setFromAxisAngle(up, -a);
    ticks.setMatrixAt(i, m.compose(new THREE.Vector3(Math.sin(a) * r, 0, Math.cos(a) * r), q, s1));
  }
  for (const part of [ring, inner, ticks]) { part.position.y = 0.006; part.renderOrder = 3; table.add(part); }
  scene.add(table);

  /** One car on show, plus its mirror image under the floor. Built on first use, then kept. */
  const shown = new Map();
  function carEntry(id, build) {
    if (shown.has(id)) return shown.get(id);
    const spec = specs[id];
    const holder = new THREE.Group();
    const real = new THREE.Group();
    holder.add(real);
    const carView = createCarView(real, spec, build ? { build } : { color: colors[id] });
    carView.setView('chase');
    if (typeof carView.setHeadlights === 'function') carView.setHeadlights(false);
    const state = createCar(spec, 'arcade', { pos: { x: 0, y: 0, z: 0 }, yaw: 0 });
    carView.update(state, 0);
    holder.visible = false;
    scene.add(holder);
    const entry = { id, holder, real, mirror: null, view: carView, state };
    mirror(entry);
    shown.set(id, entry);
    return entry;
  }

  /**
   * (Re)build the mirror image: a clone that shares geometry and materials, so it costs draw calls only.
   * See-through parts stay out. Rebuilt after a look change, because swapped wheel geometry and hidden stickers
   * are per mesh.
   */
  function mirror(entry) {
    entry.mirror?.removeFromParent();
    const m = entry.real.clone();
    m.scale.y = -1;
    const drop = [];
    m.traverse((o) => { if (o.isMesh && (o.material?.transparent || o.material?.blending === THREE.AdditiveBlending)) drop.push(o); });
    for (const o of drop) o.removeFromParent();
    entry.holder.add(m);
    entry.mirror = m;
  }

  /** Apply a build to a car on the table, at once. */
  function applyLook(entry, build) {
    if (!build || !entry.view.setLook(build)) return;
    entry.view.update(entry.state, 0);
    mirror(entry);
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

  function place(holder, offset) {
    holder.position.set(right.x * offset, 0, right.z * offset);
    holder.rotation.y = yaw;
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
     * Show one part up close: 'paint' | 'wheel' | 'suspension' | 'engine' | 'rear'. The table stops and turns,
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

    /** Turn the table and draw. */
    render(dt) {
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
      table.rotation.y = yaw;
      slide = Math.min(1, slide + dt / SLIDE_TIME);
      const e = 1 - (1 - slide) ** 3; // ease out
      const cur = currentId && shown.get(currentId);
      if (cur) place(cur.holder, (1 - e) * 9 * slideDir);
      if (leaving) {
        place(leaving.holder, -e * 9 * slideDir);
        if (slide >= 1) { leaving.holder.visible = false; leaving = null; }
      }
      if (post) post.render(scene, camera, { grade: STUDIO_GRADE });
      else renderer.render(scene, camera);
    },

    /** Stop reacting to drags; call when the car screen closes. */
    pause() { active = false; dragX = null; },

    dispose() {
      canvas.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('blur', onUp);
      for (const e of shown.values()) e.view.dispose();
      shown.clear();
      for (const d of disposables) d.dispose();
      ticks.dispose();
    },
  };
}
