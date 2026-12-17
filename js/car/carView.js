// Draws one car from its CarState: body, wheels, lights, exhaust flames, contact shadow.
import * as THREE from 'three';
import { buildModel } from './model.js';
import { createWheels } from './wheels.js';
import { createCockpit } from './cockpit.js';
import { stanceOf } from './stance.js';

const DEFAULT_COLOR = { kaido86: '#e8e4da', brawlerV8: '#c2181b' };
const LEAN_MAX = 0.02;                       // rad of extra body lean on top of the simulated one
const TUCK = 0.012;                          // m a compressed tire may rise into its arch before the body rides up
// Headlamps in body space (x of the right-hand lamp is mirrored), and their light: candela, range, cone.
const LAMPS = { kaido86: [0.6, 0.62, 1.98], brawlerV8: [0.66, 0.64, 2.25] };
const BEAM = { intensity: 260, distance: 90, angle: 0.42, penumbra: 0.55, decay: 1.6 };
const LENS_OFF = 0.55, LENS_ON = 3.2;

const FLAME_VERT = /* glsl */`
  uniform float uPower;
  uniform float uTime;
  varying vec2 vQ;
  void main() {
    // Quad stretched along local -Z, turned around that axis toward the camera.
    float len = 0.25 + 0.75 * uPower;
    vec4 a = modelViewMatrix * vec4(0.0, 0.0, 0.02, 1.0);
    vec4 b = modelViewMatrix * vec4(0.0, 0.0, -len, 1.0);
    vec2 d = b.xy - a.xy;
    float l = length(d);
    d = l > 1e-4 ? d / l : vec2(0.0, 1.0);
    // Seen end-on the flame still needs a body.
    float wide = 0.085 + 0.035 * uPower;
    vec4 p = mix(a, b, uv.x);
    p.xy += vec2(-d.y, d.x) * (uv.y - 0.5) * 2.0 * wide + d * (uv.x - 0.35) * wide * 1.2;
    vQ = uv;
    gl_Position = projectionMatrix * p;
  }
`;
const FLAME_FRAG = /* glsl */`
  uniform float uPower;
  uniform float uTime;
  uniform float uSeed;
  varying vec2 vQ;
  float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
  float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
  void main() {
    float t = vQ.x, y = (vQ.y - 0.5) * 2.0;
    float w = n(vec2(t * 4.0 - uTime * 26.0 + uSeed, y * 2.0 + uSeed));
    float body = (1.0 - smoothstep(0.0, 0.25 + 0.65 * (1.0 - t), abs(y) + (w - 0.5) * 0.5 * t));
    float a = body * smoothstep(0.0, 0.04, t) * (1.0 - smoothstep(0.45 + 0.35 * w, 1.0, t));
    float core = a * (1.0 - smoothstep(0.1, 0.5, t)) * (1.0 - abs(y));
    vec3 c = mix(vec3(1.0, 0.32, 0.05), vec3(0.22, 0.42, 1.0), smoothstep(0.65, 0.1, t)) * a * 1.1 + vec3(0.9, 0.95, 1.0) * core * 1.5;
    gl_FragColor = vec4(c * uPower * (0.8 + 0.4 * n(vec2(uTime * 40.0, uSeed))), 1.0);
  }
`;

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

/**
 * @param {THREE.Scene} scene
 * @param {object} spec CarSpec
 * @param {{color?: string}} [opts]
 */
export function createCarView(scene, spec, { color } = {}) {
  const model = buildModel(spec, color ?? DEFAULT_COLOR[spec.id] ?? '#c9ccd0');
  const wheelSet = createWheels(model.design, model.id);
  const group = new THREE.Group(), lean = new THREE.Group();
  const rest = spec.restHeight ?? 0.5, stance = stanceOf(model.id), drop = stance.drop;
  // Body space starts midway between the axles, the CarState at the center of mass.
  const back = spec.axleFront !== undefined ? spec.axleFront - spec.wheelbase / 2 : 0;
  // Lowered: the body sits `drop` below the simulated ride height, the wheels stay where the physics puts them.
  lean.position.set(0, -rest - drop, back);
  lean.add(model.group);
  group.add(lean);
  const cockpit = createCockpit(model.seat, spec);
  model.group.add(cockpit.group);
  cockpit.setActive(false);
  // Driver's eye in car space (+x left, +y up, +z forward, from the center of mass).
  const s = model.group.scale, e = model.seat.eye;
  const eye = new THREE.Vector3(e.x * s.x, e.y * s.y - rest - drop, e.z * s.z + back), eyeY = eye.y;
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

  const flameGeo = new THREE.PlaneGeometry(1, 1);
  const flames = model.tips.map((tip, i) => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: FLAME_VERT, fragmentShader: FLAME_FRAG,
      uniforms: { uPower: { value: 0 }, uTime: { value: 0 }, uSeed: { value: i * 7.3 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(flameGeo, mat);
    m.position.copy(tip);
    m.frustumCulled = false;
    m.visible = false;
    m.renderOrder = 22;
    model.group.add(m);
    return m;
  });

  // Headlights: always in the scene so switching them never changes the shaders; off = intensity 0.
  const [lx, ly, lz] = LAMPS[model.id] ?? LAMPS.kaido86;
  const lamps = [1, -1].map((s) => {
    const l = new THREE.SpotLight('#fff0d8', 0, BEAM.distance, BEAM.angle, BEAM.penumbra, BEAM.decay);
    l.castShadow = false;
    l.position.set(lx * s, ly, lz);
    l.target.position.set(lx * s * 0.4, 0, lz + 22);
    model.group.add(l, l.target);
    return l;
  });
  let lightsOn = false;

  scene.add(group);

  const inv = new THREE.Quaternion(), v = new THREE.Vector3(), leanInv = new THREE.Matrix4();
  let time = 0, burn = 0, roll = 0, pitch = 0, brake = 0, lastF = 0, lastL = 0, primed = false;

  return {
    group,
    eye,

    /** Copy the CarState. dt only drives lamps, flames and the extra lean; 0 freezes them. */
    update(car, dt) {
      group.position.set(car.pos.x, car.pos.y, car.pos.z);
      group.quaternion.set(car.quat.x, car.quat.y, car.quat.z, car.quat.w);
      cockpit.update(car, dt);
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

        time += dt;
        const want = car.boosting || 0;
        burn += (want - burn) * (1 - Math.exp(-(want > burn ? 22 : 12) * dt));
      }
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
      model.tail.emissiveIntensity = 0.3 + 3.2 * brake;
      model.reverse.emissiveIntensity = reversing ? 1.6 : 0;
      for (const f of flames) {
        f.visible = burn > 0.02;
        f.material.uniforms.uPower.value = burn;
        f.material.uniforms.uTime.value = time;
      }
    },

    setVisible(on) { group.visible = on; },

    /** Low beams: two spot lights and glowing lenses. */
    setHeadlights(on) {
      lightsOn = !!on;
      for (const l of lamps) l.intensity = lightsOn ? BEAM.intensity : 0;
      model.head.emissiveIntensity = lightsOn ? LENS_ON : LENS_OFF;
    },

    get headlights() { return lightsOn; },

    /** Steering wheel, hands and gauges (read-only use, e.g. debugging). */
    cockpit,

    /**
     * Fit the body to the camera: on the bonnet the cabin is hidden, from the driver's seat the inner lining,
     * arms and gauges are shown. Any other view shows the plain car.
     * @param {string} view camera mode
     */
    setView(view) {
      model.cabin.visible = view !== 'hood';
      model.inner.visible = view === 'cockpit';
      cockpit.setActive(view === 'cockpit');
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
      wheelSet.dispose();
      blob.geometry.dispose(); blob.material.dispose(); blobTex.dispose();
      flameGeo.dispose();
      for (const f of flames) f.material.dispose();
    },
  };
}
