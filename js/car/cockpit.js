// The driver's place: a dished steering wheel that turns with the front wheels, two arms that steer hand over hand
// (js/car/steeringHands.js), round gauges, the cabin trim and the hydraulic handbrake. Everything sits in body
// space (y = 0 ground, z = 0 midway between the axles, +x left, +z forward). The wheel is always drawn, so it also
// turns when seen through the glass; arms and gauges only from the seat.
import * as THREE from 'three';
import { roundBox, Bucket } from './shell.js';
import { createSteeringHands, createWheelMotion, WHEEL_RATIO } from './steeringHands.js';
import { createArm } from './hands.js';
import { interiorTextures, metricUv } from './interiorTextures.js';
import { gtCabin, gtWheel } from './cockpitGt.js';
import { retroCabin, retroWheel } from './cockpitRetro.js';
import { muscleCabin, muscleWheel, twinHood } from './cockpitMuscle.js';

const RIM = 0.17;            // m, rim radius (to the tube centre)
const TUBE = 0.0175;         // m, rim tube radius
const DISH = 0.055;          // m, how far the hub sits in front of the rim
const TILT = -0.38;          // rad, top of the wheel leans toward the driver
const LIFT = 0.07;           // m, a hand off the rim travels this far in front of it
const LIFT_OUT = 0.025;      // m, and this far outside it
const GRIP_SHIFT = 0.2;      // rad, hands sit this much above their grip angle: just over the spokes at 9 and 3
const BLEND = 0.08;          // s, a hand turns into its new pose when it changes state (grabs, lets go, lever)
const SPRING = 38;           // 1/s, and moves into its new place like a critically damped spring
const GAUGE_W = 512, GAUGE_H = 256, FACE_W = 0.27; // canvas pixels and face width in m
const BRAKE_LEN = 0.24;              // m, hydraulic drift handbrake lever on the console
const BRAKE_REST = 0.25, BRAKE_PULLED = -0.38; // rad about x: + leans the top forward
const FILL = 2.6;            // cd, cabin fill light seen from the seat

/** Per car: colours, and `cabin`, the builder of its dash, doors and steering wheel (CABINS; none = the plain one). */
const STYLE = {
  kaido86: { accent: '#b3261e', thread: 'grey', dash: '#24262a', panel: '#3b4048', cloth: '#59636f', spoke: '#4a4e54', carbon: false, cabin: 'retro' },
  brawlerV8: { accent: '#d06a1c', thread: 'orange', dash: '#1d1e21', panel: '#2a2b2f', cloth: '#303238', spoke: '#a3a8ae', carbon: false, cabin: 'muscle' },
  raijinGt: { accent: '#2a5db4', thread: 'blue', dash: '#24262a', panel: '#1d1f23', cloth: '#3a3f49', spoke: '#8d9399', carbon: true, cabin: 'gt' },
};
const CABINS = { gt: [gtCabin, gtWheel], retro: [retroCabin, retroWheel], muscle: [muscleCabin, muscleWheel] };

/**
 * @param {object} seat cabin measurements from buildModel (eye, wheel, header, dashTop, dashRear, outline, floor, side, seatZ)
 * @param {{id: string, redline: number, maxSteer: number}} spec CarSpec
 * @returns {{group: THREE.Group, hands: object, update(car, dt: number): void, setActive(on: boolean): void, dispose(): void}}
 */
export function createCockpit(seat, spec) {
  const style = STYLE[spec.id] ?? STYLE.kaido86;
  const tex = interiorTextures();
  const group = new THREE.Group();
  const geos = [], mats = [], own = [];
  const keep = (g) => { geos.push(g); return g; };
  const mat = (C, o) => { const m = new C(o); mats.push(m); return m; };
  const S = THREE.MeshStandardMaterial;

  const leather = mat(S, { color: '#2a2b2e', map: tex.rim[style.thread], bumpMap: tex.bump, bumpScale: 0.6, roughness: 0.62 });
  const spokeMat = mat(S, { color: style.spoke, metalness: 0.75, roughness: 0.38 });
  const dark = mat(S, { color: '#111214', map: tex.leather, roughness: 0.7 });
  const marker = mat(S, { color: style.accent, roughness: 0.5 });
  const chrome = mat(S, { color: '#c4c8cc', metalness: 1, roughness: 0.16 });

  // --- steering wheel: mount (position, tilt) → spin (steering angle) → parts in the rim plane ---
  // Mount space: +x left, +y up along the rim plane, +z forward (away from the driver).
  const mount = new THREE.Group();
  mount.position.copy(seat.wheel);
  mount.rotation.x = TILT;
  const spin = new THREE.Group();
  mount.add(spin);
  const W = { rim: new Bucket(), spoke: new Bucket(), dark: new Bucket(), marker: new Bucket() };
  if (style.cabin) CABINS[style.cabin][1](W, { rim: RIM, tube: TUBE, dish: DISH });
  else {
  W.rim.add(new THREE.TorusGeometry(RIM, TUBE, 24, 96));
  // Three drilled spokes (9, 3 and 6 o'clock), dished: the hub sits DISH in front of the rim.
  const r0 = 0.04, r1 = RIM - TUBE * 0.6, len = Math.hypot(r1 - r0, DISH), tilt = Math.atan2(DISH, r1 - r0);
  for (const a of [0, Math.PI, -Math.PI / 2]) {
    const place = (g) => g.rotateY(tilt).translate(r0, 0, DISH).rotateZ(a);
    W.spoke.add(place(roundBox(len, a === -Math.PI / 2 ? 0.036 : 0.042, 0.007, 0.0035, 2).translate(len / 2, 0, 0)));
    for (const f of [0.3, 0.52, 0.74]) {
      W.dark.add(place(new THREE.CircleGeometry(0.0085 - f * 0.004, 14).rotateY(Math.PI).translate(len * f, 0, -0.0037)));
      W.dark.add(place(new THREE.CircleGeometry(0.0085 - f * 0.004, 14).translate(len * f, 0, 0.0037)));
    }
    // Where the spoke meets the rim: a small leather-wrapped clamp.
    W.rim.add(new THREE.CylinderGeometry(TUBE * 1.18, TUBE * 1.18, 0.03, 16).rotateZ(Math.PI / 2).translate(RIM - 0.006, 0, 0).rotateZ(a));
  }
  // Hub with a horn button and a ring.
  W.spoke.add(new THREE.CylinderGeometry(0.048, 0.052, 0.03, 28).rotateX(Math.PI / 2).translate(0, 0, DISH + 0.012));
  W.dark.add(new THREE.CylinderGeometry(0.04, 0.042, 0.014, 28).rotateX(Math.PI / 2).translate(0, 0, DISH - 0.009));
  W.marker.add(new THREE.TorusGeometry(0.03, 0.0022, 6, 32).translate(0, 0, DISH - 0.0165));
  }
  // Top-centre marker band.
  if (!style.cabin) W.marker.add(new THREE.TorusGeometry(RIM, TUBE * 1.06, 16, 6, 0.12).rotateZ(Math.PI / 2 - 0.06));
  const wheelMats = { rim: leather, spoke: spokeMat, dark, marker };
  for (const [name, b] of Object.entries(W)) {
    const mesh = new THREE.Mesh(keep(b.build()), wheelMats[name]);
    mesh.receiveShadow = true;
    spin.add(mesh);
  }
  // Column and quick release into the dash.
  const column = new Bucket();
  column.add(new THREE.CylinderGeometry(0.024, 0.03, 0.1, 18).rotateX(Math.PI / 2).translate(0, 0, DISH + 0.07));
  column.add(new THREE.CylinderGeometry(0.034, 0.034, 0.03, 20).rotateX(Math.PI / 2).translate(0, 0, DISH + 0.04));
  mount.add(new THREE.Mesh(keep(column.build()), dark));
  group.add(mount);

  // --- gauge cluster: three round dials behind glass, drawn on one canvas ---
  const dial = createDials(spec, style);
  own.push(dial);
  const glassMat = mat(S, { color: '#0b0d10', roughness: 0.04, metalness: 0, transparent: true, opacity: 0.16, envMapIntensity: 1.6, depthWrite: false });
  const gauge = new THREE.Group();
  gauge.position.set(seat.wheel.x, seat.dashTop - (style.cabin === 'muscle' ? 0.043 : 0.03), seat.dashRear - 0.02);
  gauge.rotation.x = -0.24;
  const faceH = FACE_W * GAUGE_H / GAUGE_W;
  gauge.add(dial.group);
  const glass = new Bucket(), bezel = new Bucket();
  for (const d of dial.layout) {
    // Canvas x runs to the driver's right (−x), canvas y down.
    const x = (0.5 - d.x / GAUGE_W) * FACE_W, y = (0.5 - d.y / GAUGE_H) * faceH, r = d.r / GAUGE_W * FACE_W;
    bezel.add(new THREE.TorusGeometry(r + 0.003, 0.0032, 8, 40).translate(x, y, -0.004));
    bezel.add(new THREE.CylinderGeometry(r + 0.006, r + 0.006, 0.012, 40, 1, true).rotateX(Math.PI / 2).translate(x, y, 0.002));
    glass.add(new THREE.CircleGeometry(r + 0.002, 36).rotateY(Math.PI).translate(x, y, -0.007));
  }
  gauge.add(new THREE.Mesh(keep(bezel.build()), style.cabin === 'retro' ? dark : chrome));
  const glassMesh = new THREE.Mesh(keep(glass.build()), glassMat);
  glassMesh.renderOrder = 6;
  gauge.add(glassMesh);
  group.add(gauge);
  gauge.updateMatrix();
  const trim = buildCabinTrim(seat, spec, style, tex, gauge, mats, geos);
  group.add(trim.group);
  if (trim.own) own.push({ dispose() { for (const x of [...trim.own.geos, ...trim.own.mats, ...trim.own.textures]) x.dispose(); } });
  // Daylight bouncing around the cabin: a soft light over the driver's shoulder, on only from the seat (it is
  // always in the scene, so switching views does not rebuild shaders).
  const fill = new THREE.PointLight('#fff3e2', 0, 1.9, 1.6);
  fill.position.set(seat.eye.x - 0.12, seat.eye.y + 0.12, seat.eye.z - 0.25);
  group.add(fill);

  // --- handbrake: pivots on the console beside the driver, the right hand reaches over and pulls it back ---
  const brake = new THREE.Group();
  brake.position.copy(brakePivot(seat));
  brake.rotation.x = BRAKE_REST;
  const lever = new Bucket(), grip = new Bucket();
  lever.add(new THREE.CylinderGeometry(0.011, 0.014, BRAKE_LEN, 12).translate(0, BRAKE_LEN / 2, 0));
  lever.add(new THREE.CylinderGeometry(0.022, 0.022, 0.03, 16).rotateZ(Math.PI / 2));
  grip.add(new THREE.CylinderGeometry(0.019, 0.019, 0.1, 16).translate(0, BRAKE_LEN - 0.03, 0));
  grip.add(new THREE.SphereGeometry(0.021, 14, 10).translate(0, BRAKE_LEN + 0.02, 0));
  if (style.cabin) for (const y of [-0.076, 0.012]) lever.add(new THREE.CylinderGeometry(0.0205, 0.0205, 0.006, 20).translate(0, BRAKE_LEN + y, 0)); // metal rings on a leather grip
  brake.add(new THREE.Mesh(keep(lever.build()), chrome), new THREE.Mesh(keep(grip.build()), style.cabin !== 'retro' ? leather : marker));
  group.add(brake);
  const brakeGrip = new THREE.Vector3(0, BRAKE_LEN - 0.03, 0); // the hand closes around the grip here, lever space

  // --- arms ---
  const hands = createSteeringHands();
  const wheelMotion = createWheelMotion(); // the drawn wheel has mass: assist jumps become quick turns
  let wheelReady = false;
  const arms = [1, -1].map((side) => {
    const arm = createArm(side, spec.id);
    own.push(arm);
    group.add(arm.rig);
    return {
      side, arm, state: side > 0 ? hands.left : hands.right,
      shoulder: new THREE.Vector3(seat.eye.x + side * 0.2, seat.eye.y - 0.34, seat.eye.z - 0.02),
      frame: { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() },
      drawn: { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() },
      mode: '', blend: 0, lastGrip: 0, dPos: new THREE.Vector3(), dVel: new THREE.Vector3(), vel: new THREE.Vector3(), dRot: new THREE.Quaternion(),
    };
  });
  const P = new THREE.Vector3(), T = new THREE.Vector3(), R = new THREE.Vector3(), N = new THREE.Vector3(), Z = new THREE.Vector3();
  const V = new THREE.Vector3(), X = new THREE.Vector3(), Yv = new THREE.Vector3(), basis = new THREE.Matrix4(), q2 = new THREE.Quaternion(), P2 = new THREE.Vector3();
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  /** Hand frame around a bar at P with axis X, the wrist turned toward the shoulder and a bit toward `n`. */
  function barFrame(shoulder, n, out) {
    Z.subVectors(shoulder, P);
    Z.addScaledVector(X, -Z.dot(X)).normalize();
    Z.multiplyScalar(0.7).addScaledVector(n, 0.1);
    Z.y -= 0.45; // wrists hang a little: keeps the back of a hand at the top of the rim low
    Z.addScaledVector(X, -Z.dot(X)).normalize();
    Yv.crossVectors(Z, X);
    basis.makeBasis(X, Yv, Z);
    out.quaternion.setFromRotationMatrix(basis);
    out.position.copy(P);
  }

  /** Hand frame on the rim at world rim angle g (0 = top, + = clockwise), lifted toward the driver. */
  function rimFrame(arm, g, lift) {
    const s = Math.sin(g), c = Math.cos(g);
    R.set(-s, c, 0);
    T.set(-c, -s, 0);
    P.set(-s * RIM, c * RIM, 0).addScaledVector(R, lift * LIFT_OUT);
    P.z -= lift * LIFT;
    P.applyMatrix4(mount.matrix);
    X.copy(T).applyQuaternion(mount.quaternion);
    N.set(0, 0, -1).applyQuaternion(mount.quaternion);
    barFrame(arm.shoulder, N, arm.frame);
  }

  let active = false;
  const maxTurn = (spec.maxSteer ?? 0.9) * WHEEL_RATIO;
  return {
    group,
    hands,

    /**
     * Turn the wheel, step the hands and pull the handbrake; from the seat also pose the arms and refresh the gauges.
     * dt drives the hands; 0 freezes them.
     */
    update(car, dt = 0) {
      // steerAngle is + to the right; a turn about +z (forward) moves the top to the right, clockwise for the driver.
      const target = Math.max(-maxTurn, Math.min(maxTurn, (car.steerAngle || 0) * WHEEL_RATIO));
      if (!wheelReady) { wheelMotion.reset(target); wheelReady = true; }
      const turn = wheelMotion.update(target, dt);
      spin.rotation.z = turn;
      hands.update(turn, car.handbrake || 0, dt);
      const pull = hands.right.lever;
      brake.rotation.x = BRAKE_REST + (BRAKE_PULLED - BRAKE_REST) * smooth(0.35, 1, pull);
      if (!active) return;
      mount.updateMatrix();
      brake.updateMatrix();
      for (const a of arms) {
        const h = a.state;
        rimFrame(a, h.grip + a.side * GRIP_SHIFT, h.lift);
        // The right hand (toward the console) leaves the wheel for the handbrake: hand first, then the lever moves.
        const k = a.side < 0 ? smooth(0, 0.55, pull) : 0;
        if (k > 0) {
          P2.copy(a.frame.position); q2.copy(a.frame.quaternion);
          P.copy(brakeGrip).applyMatrix4(brake.matrix);
          X.set(0, -1, 0).applyQuaternion(brake.quaternion);
          N.set(0, 0, -1);
          barFrame(a.shoulder, N, a.frame);
          a.frame.position.lerpVectors(P2, a.frame.position, k);
          a.frame.quaternion.slerpQuaternions(q2, a.frame.quaternion, k);
        }
        // A change of state (grab, let go, lever) starts where the hand was drawn, moving as it moved: the
        // difference to the new place dies out like a critically damped spring, so neither place nor speed jumps.
        const fresh = !a.mode;
        if (fresh) { a.dPos.set(0, 0, 0); a.dVel.set(0, 0, 0); a.blend = 0; }
        if (dt > 0) {
          const g = h.grip + a.side * GRIP_SHIFT, d = h.grip - a.lastGrip, rate = a.mode ? (d - 2 * Math.PI * Math.round(d / (2 * Math.PI))) / dt : 0;
          const r = (RIM + h.lift * LIFT_OUT) * rate * (1 - k);
          V.set(-Math.cos(g) * r, -Math.sin(g) * r, 0).applyQuaternion(mount.quaternion); // where the target heads
          if (h.mode !== a.mode && a.mode) {
            a.dPos.copy(a.drawn.position).addScaledVector(a.vel, dt).sub(a.frame.position);
            a.dVel.copy(a.vel).sub(V);
            a.dRot.copy(a.frame.quaternion).invert().premultiply(a.drawn.quaternion);
            a.blend = 1;
          } else if (a.blend > 0 || a.dPos.lengthSq() + a.dVel.lengthSq() * 1e-3 > 1e-10) {
            for (let left = dt; left > 1e-9;) {
              const step = Math.min(1 / 240, left);
              left -= step;
              a.dVel.addScaledVector(a.dPos, -SPRING * SPRING * step).addScaledVector(a.dVel, -2 * SPRING * step);
              a.dPos.addScaledVector(a.dVel, step);
            }
            a.blend = Math.max(0, a.blend - dt / BLEND);
          }
          a.mode = h.mode;
          a.lastGrip = h.grip;
        }
        V.copy(a.drawn.position);
        a.drawn.position.copy(a.frame.position).add(a.dPos);
        a.drawn.quaternion.copy(a.frame.quaternion);
        if (a.blend > 0) {
          const w = a.blend * a.blend * (3 - 2 * a.blend);
          q2.identity().slerp(a.dRot, w);
          a.drawn.quaternion.premultiply(q2);
        }
        if (fresh) a.vel.set(0, 0, 0);
        else if (dt > 0) a.vel.subVectors(a.drawn.position, V).multiplyScalar(1 / dt);
        a.arm.pose(a.shoulder, a.drawn, h.open);
      }
      dial.update(car);
      trim.own?.update(car);
    },

    /** Arms and gauges only make sense from the driver's seat. */
    setActive(on) {
      active = !!on;
      fill.intensity = active ? FILL : 0;
      for (const a of arms) { a.arm.rig.visible = active; a.mode = ''; a.blend = 0; }
      dial.invalidate();
    },

    dispose() {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      for (const o of own) o.dispose();
    },
  };
}

/**
 * Round dials: a small water temperature dial, the tachometer with the gear in its middle and shift lights on an
 * arc, and the speedometer with a digital readout. The faces are one canvas texture, drawn and uploaded once.
 * Needles are meshes that turn, the digits are quads that pick their cell from a shared digit texture by offset,
 * and the shift lights are one mesh whose vertex colours change: nothing is uploaded again while driving.
 * Everything lives in the gauge group's space: the face lies in z = 0 and faces −z (the driver).
 */
const GLYPHS = 'RN0123456789 ';
let glyphSource = null;
/** Shared digit strip: one 64 × 96 cell per glyph, white on transparent. */
function glyphTexture() {
  if (!glyphSource) {
    const c = document.createElement('canvas');
    c.width = 64 * 16; c.height = 96;
    const g = c.getContext('2d');
    g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 84px system-ui, sans-serif';
    [...GLYPHS].forEach((ch, i) => g.fillText(ch, i * 64 + 32, 52));
    glyphSource = new THREE.CanvasTexture(c);
    glyphSource.colorSpace = THREE.SRGBColorSpace;
  }
  const t = glyphSource.clone(); // same image, uploaded once; own offset
  t.repeat.set(1 / 16, 1);
  return t;
}

function createDials(spec, style) {
  const twin = style.cabin === 'muscle'; // two big dials, the small one between their feet
  const layout = twin ? [{ x: 256, y: 208, r: 42 }, { x: 118, y: 128, r: 112 }, { x: 394, y: 128, r: 112 }] : [{ x: 74, y: 124, r: 50 }, { x: 236, y: 118, r: 102 }, { x: 418, y: 124, r: 78 }];
  const [temp, tach, speedo] = layout;
  const faceH = FACE_W * GAUGE_H / GAUGE_W, px = FACE_W / GAUGE_W;
  const at = (x, y, z = 0) => new THREE.Vector3((0.5 - x / GAUGE_W) * FACE_W, (0.5 - y / GAUGE_H) * faceH, z);
  const canvas = document.createElement('canvas');
  canvas.width = GAUGE_W; canvas.height = GAUGE_H;
  const b = canvas.getContext('2d');
  const A0 = Math.PI * 0.75, SWEEP = Math.PI * 1.5; // dials run clockwise from 7:30 to 4:30 (canvas angles)
  const redline = spec.redline ?? 7000, top = Math.ceil(redline / 1000) + 1;
  const KMH = 280;

  function face(d, ticks, label, red) {
    const g = b.createRadialGradient(d.x, d.y - d.r * 0.3, d.r * 0.1, d.x, d.y, d.r);
    g.addColorStop(0, '#1b1d21'); g.addColorStop(1, '#07080a');
    if (twin && d !== temp) { g.addColorStop(0.72, '#0d0e11'); g.addColorStop(0.9, '#4a0d0a'); }
    b.fillStyle = g;
    b.beginPath(); b.arc(d.x, d.y, d.r, 0, Math.PI * 2); b.fill();
    if (red) {
      b.strokeStyle = '#b3201d'; b.lineWidth = d.r * 0.08;
      b.beginPath(); b.arc(d.x, d.y, d.r * 0.86, A0 + SWEEP * red, A0 + SWEEP); b.stroke();
    }
    b.strokeStyle = '#d8dce2'; b.fillStyle = '#d8dce2';
    b.textAlign = 'center'; b.textBaseline = 'middle';
    for (let k = 0; k <= ticks.n * 2; k++) {
      const a = A0 + SWEEP * k / (ticks.n * 2), major = k % 2 === 0;
      const r0 = d.r * (major ? 0.78 : 0.84), r1 = d.r * 0.92;
      b.lineWidth = major ? 3 : 1.5;
      b.beginPath(); b.moveTo(d.x + Math.cos(a) * r0, d.y + Math.sin(a) * r0); b.lineTo(d.x + Math.cos(a) * r1, d.y + Math.sin(a) * r1); b.stroke();
      if (major && ticks.labels) {
        b.font = `600 ${Math.round(d.r * 0.17)}px system-ui, sans-serif`;
        b.fillText(ticks.labels(k / 2), d.x + Math.cos(a) * d.r * 0.62, d.y + Math.sin(a) * d.r * 0.62);
      }
    }
    b.fillStyle = '#8b929c';
    b.font = `600 ${Math.round(d.r * 0.12)}px system-ui, sans-serif`;
    b.fillText(label, d.x, d.y + d.r * 0.62);
  }
  b.fillStyle = '#060708';
  b.fillRect(0, 0, GAUGE_W, GAUGE_H);
  face(temp, { n: 2, labels: (k) => ['C', '', 'H'][k] }, 'TEMP', 0.8);
  face(tach, { n: top, labels: (k) => String(k) }, 'x1000 rpm', redline / 1000 / top);
  face(speedo, { n: 7, labels: (k) => String(k * 40) }, 'km/h', 0);
  // Dark disc for the gear in the tachometer.
  b.fillStyle = '#050607';
  b.beginPath(); b.arc(tach.x, tach.y - tach.r * 0.1, tach.r * 0.3, 0, Math.PI * 2); b.fill();
  const faceTex = new THREE.CanvasTexture(canvas);
  faceTex.colorSpace = THREE.SRGBColorSpace;
  faceTex.anisotropy = 4;

  const group = new THREE.Group();
  const geos = [], mats = [];
  // The post chain tone-maps every pixel (toneMapped: false only works on the canvas): lift the gauges so ACES brings them back to about full white.
  const GAUGE_LIFT = 1.5;
  const basic = (o) => { const m = new THREE.MeshBasicMaterial({ toneMapped: false, ...o }); m.color.multiplyScalar(GAUGE_LIFT); mats.push(m); return m; };
  const add = (g, m, pos) => { geos.push(g); const mesh = new THREE.Mesh(g, m); if (pos) mesh.position.copy(pos); group.add(mesh); return mesh; };
  if (style.cabin !== 'retro') {
    // The hoods are round: the face loses the corners that hold no dial.
    const w = FACE_W / 2, h = faceH / 2, c = 0.03, g = new THREE.ShapeGeometry(new THREE.Shape((twin ? twinHood(h + 0.002) : [[-w, -h], [w, -h], [w, h - c], [w - c, h], [c - w, h], [-w, h - c]]).map(([x, y]) => new THREE.Vector2(x, y))));
    const p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / FACE_W + 0.5, p.getY(i) / faceH + 0.5);
    add(g.rotateY(Math.PI), basic({ map: faceTex }));
  } else add(new THREE.PlaneGeometry(FACE_W, faceH).rotateY(Math.PI), basic({ map: faceTex }));

  // Needles: built pointing at canvas angle 0 (local −x), turned about z by the canvas angle.
  const needle = (d, color, z) => {
    const r = d.r * px, g = new THREE.PlaneGeometry(r, Math.max(0.0016, r * 0.05)).rotateY(Math.PI).translate(-0.38 * r, 0, 0);
    return add(g, basic({ color }), at(d.x, d.y, z));
  };
  const nTemp = needle(temp, style.accent, -0.0015), nSpeed = needle(speedo, style.accent, -0.0015), nTach = needle(tach, '#ff6a1a', -0.0015);
  const hubs = new Bucket();
  for (const d of [temp, speedo]) hubs.add(new THREE.CircleGeometry(d.r * px * 0.1, 16).rotateY(Math.PI).translate(...at(d.x, d.y, -0.0018).toArray()));
  // The gear sits on a dark disc over the tachometer needle's hub.
  hubs.add(new THREE.CircleGeometry(tach.r * px * 0.3, 32).rotateY(Math.PI).translate(...at(tach.x, tach.y - tach.r * 0.1, -0.0018).toArray()));
  add(hubs.build(), basic({ color: '#0b0c0e' }));
  nTemp.rotation.z = A0 + SWEEP * 0.48;

  // Shift lights: ten dots, colours written into the vertex colours.
  const lights = new Bucket(), per = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI * 0.8 + i * Math.PI * 0.6 / 9;
    const c = new THREE.CircleGeometry(5.5 * px, 12).rotateY(Math.PI).translate(...at(tach.x + Math.cos(a) * tach.r * 0.5, tach.y + Math.sin(a) * tach.r * 0.5 - tach.r * 0.06, -0.001).toArray());
    per.push(c.attributes.position.count);
    lights.add(c);
  }
  const lightGeo = lights.build();
  const colors = new Float32Array(lightGeo.attributes.position.count * 3);
  lightGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  add(lightGeo, basic({ vertexColors: true }));
  const ON = [...Array(10)].map((_, i) => new THREE.Color(i < 5 ? '#39d353' : i < 8 ? '#f2c230' : '#ff3b30'));
  const OFF = new THREE.Color('#1c1f24');
  function paintLights(lit) {
    let v = 0;
    for (let i = 0; i < 10; i++) {
      const c = lit > i ? ON[i] : OFF;
      for (let k = 0; k < per[i]; k++, v++) colors.set([c.r, c.g, c.b], v * 3);
    }
    lightGeo.attributes.color.needsUpdate = true;
  }

  // Digits: gear in the tachometer, three for km/h in the speedometer.
  const glyph = (x, y, h, color) => {
    const tex = glyphTexture(), m = basic({ map: tex, color, transparent: true, depthWrite: false });
    const mesh = add(new THREE.PlaneGeometry(h * px * 64 / 96, h * px).rotateY(Math.PI), m, at(x, y, -0.002));
    return { mesh, tex, m, set(ch) { const i = GLYPHS.indexOf(ch); tex.offset.x = (i < 0 ? GLYPHS.length - 1 : i) / 16; } };
  };
  const gearGlyph = glyph(tach.x, tach.y - tach.r * 0.08, tach.r * 0.56, '#ffffff');
  const kmhGlyphs = [-1, 0, 1].map((k) => glyph(speedo.x + k * speedo.r * 0.2, speedo.y + speedo.r * 0.36, speedo.r * 0.34, '#ffffff'));
  const owned = [gearGlyph, ...kmhGlyphs];

  let shown = { rpm: -1, kmh: -1, gear: '', lit: -1 };
  return {
    group, layout,
    update(car) {
      const rpm = car.rpm || 0;
      if (rpm !== shown.rpm) { shown.rpm = rpm; nTach.rotation.z = A0 + SWEEP * Math.max(0, Math.min(1.02, rpm * redline / 1000 / top)); }
      const kmh = Math.min(999, Math.round(Math.abs(car.forwardSpeed ?? car.speed ?? 0) * 3.6));
      if (kmh !== shown.kmh) {
        shown.kmh = kmh;
        nSpeed.rotation.z = A0 + SWEEP * Math.min(1.02, kmh / KMH);
        const s = String(kmh).padStart(3, ' ');
        kmhGlyphs.forEach((g, i) => g.set(s[i]));
      }
      const gear = car.gear < 0 ? 'R' : car.gear === 0 ? 'N' : String(car.gear ?? 1);
      const lit = Math.round(Math.max(0, Math.min(1, (rpm - 0.72) / 0.24)) * 10);
      if (gear !== shown.gear) { shown.gear = gear; gearGlyph.set(gear); }
      if (lit !== shown.lit) { shown.lit = lit; paintLights(lit); gearGlyph.m.color.set(lit >= 9 ? '#ff4a3a' : '#ffffff'); }
    },
    invalidate() { shown = { rpm: -1, kmh: -1, gear: '', lit: -1 }; },
    dispose() {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      for (const o of owned) o.tex.dispose(); // the clones; the shared digit image stays for the next car
      faceTex.dispose();
    },
  };
}

/**
 * Dash, gauge hood, door cards, console with gear lever, centre stack and rear-view mirror: one mesh per material.
 * Built from the cabin measurements, so both cars get their own proportions.
 */
function buildCabinTrim(seat, spec, style, tex, gauge, mats, geos) {
  const { dashTop, dashRear, outline, floor, side, seatZ, header, belt } = seat;
  const B = { dash: new Bucket(), panel: new Bucket(), cloth: new Bucket(), dark: new Bucket(), metal: new Bucket(), accent: new Bucket(), mirror: new Bucket(), seam: new Bucket() };
  if (style.carbon) B.carbon = new Bucket();
  const insert = B.carbon ?? B.dark;
  const uv = (g, k = 10) => metricUv(g, k), lining = style.cabin ? 30 : 12; // headliner cloth, repeats per metre
  /** Stitched seam strip of length `len` along x, facing −z (toward the driver). */
  const seam = (len, h = 0.005) => {
    const g = new THREE.PlaneGeometry(len, h).rotateY(Math.PI);
    const a = g.attributes.uv;
    for (let i = 0; i < a.count; i++) a.setX(i, a.getX(i) * len / 0.07);
    return g;
  };

  const wide = outline[outline.length - 1][0] - 0.02;
  // Dash top: follows the windscreen at dash height and ends straight in front of the driver; a soft crown in
  // the middle that dips toward the glass, so light runs over it instead of a flat black plane.
  const xmax = outline[outline.length - 1][0] - 0.015;
  const glassZ = (x) => {
    for (let k = 1; k < outline.length; k++) {
      const [x0, z0] = outline[k - 1], [x1, z1] = outline[k];
      if (x <= x1 - 0.015) return z0 + (z1 - z0) * Math.min(1, Math.max(0, (x - (x0 - 0.015)) / (x1 - x0 || 1)));
    }
    return dashRear;
  };
  let own = null;
  if (style.cabin) own = CABINS[style.cabin][0]({ B, seat, gauge, faceW: FACE_W, faceH: FACE_W * GAUGE_H / GAUGE_W, wide, uv, seam, surface, glassZ, pivot: brakePivot(seat) });
  else {
  B.dash.add(uv(surface(48, 12, (u, v, o) => {
    const x = (u * 2 - 1) * xmax, z = dashRear + (glassZ(Math.abs(x)) - dashRear) * v;
    o.set(x, dashTop + 0.012 * Math.sin(Math.PI * Math.min(1, v * 1.15)) - 0.014 * v * v, z);
  }, (n) => n.y > 0)));
  // Rounded rear edge with a stitched seam, and the face below it, where gauges and vents sit.
  B.dash.add(uv(new THREE.CylinderGeometry(0.03, 0.03, wide * 2, 16).rotateZ(Math.PI / 2).translate(0, dashTop - 0.03, dashRear + 0.01)));
  B.seam.add(seam(wide * 2 - 0.04).translate(0, dashTop - 0.03, dashRear - 0.0205));
  B.dash.add(uv(roundBox(wide * 2, 0.17, 0.08, 0.025, 3).translate(0, dashTop - 0.1, dashRear + 0.045)));
  // A trim band across the passenger side of the dash face: carbon on the Brawler, dark grain on the Kaido.
  B[style.carbon ? 'carbon' : 'dark'].add(uv(roundBox(wide - 0.12, 0.05, 0.01, 0.006, 2).translate(-(wide / 2) + 0.02, dashTop - 0.13, dashRear + 0.002), 8));
  B.accent.add(roundBox(wide - 0.12, 0.004, 0.004, 0.0015, 1).translate(-(wide / 2) + 0.02, dashTop - 0.102, dashRear - 0.002));
  const under = dashTop - 0.18 - floor;
  if (under > 0.04) B.dark.add(uv(roundBox(wide * 2 - 0.1, under, 0.3, 0.04, 3).translate(0, floor + under / 2, dashRear + 0.2)));

  // Gauge hood: a rounded brow arching over the dials, open toward the driver.
  const hood = new THREE.Shape();
  const hw = FACE_W / 2 + 0.03;
  hood.absarc(0, 0, hw + 0.012, 0.08, Math.PI - 0.08, false);
  hood.absarc(0, 0, hw, Math.PI - 0.08, 0.08, true);
  const hg = new THREE.ExtrudeGeometry(hood, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.005, bevelSegments: 3, curveSegments: 28 });
  hg.scale(1, 0.5, 1).translate(0, -0.02, -0.045).applyMatrix4(gauge.matrix);
  B.dash.add(uv(hg));
  B.dark.add(uv(roundBox(FACE_W + 0.03, FACE_W * GAUGE_H / GAUGE_W + 0.03, 0.03, 0.01, 2).translate(0, 0, 0.018).applyMatrix4(gauge.matrix)));

  // Round vents with metal rings: two in the middle, one at the far end.
  for (const x of [0.11, -0.11, -(wide - 0.1)]) {
    const y = dashTop - 0.075, z = dashRear - 0.004;
    B.metal.add(new THREE.TorusGeometry(0.03, 0.005, 8, 24).translate(x, y, z));
    B.dark.add(new THREE.CircleGeometry(0.03, 24).rotateY(Math.PI).translate(x, y, z + 0.004));
    for (let k = -1; k <= 1; k++) B.metal.add(roundBox(0.05, 0.003, 0.01, 0.0015, 1).translate(x, y + k * 0.013, z - 0.002));
  }
  // Centre stack with a small screen and buttons, console between the seats, gear lever in a leather boot.
  B.dash.add(uv(roundBox(0.26, dashTop - 0.16 - floor, 0.1, 0.03, 3).translate(0, (dashTop - 0.14 + floor) / 2, dashRear + 0.06)));
  B.dark.add(roundBox(0.16, 0.075, 0.01, 0.006, 2).translate(0, dashTop - 0.165, dashRear + 0.005));
  for (let k = 0; k < 4; k++) B.metal.add(roundBox(0.03, 0.012, 0.01, 0.004, 1).translate(-0.06 + k * 0.04, dashTop - 0.225, dashRear + 0.006));
  const conLen = dashRear - (seatZ + 0.05), conH = seat.consoleH;
  B.dash.add(uv(roundBox(0.22, conH, conLen, 0.045, 3).translate(0, floor + conH / 2, dashRear - conLen / 2)));
  insert.add(uv(roundBox(0.012, conH * 0.6, conLen - 0.1, 0.004, 1).translate(0.112, floor + conH * 0.55, dashRear - conLen / 2), 8));
  insert.add(uv(roundBox(0.012, conH * 0.6, conLen - 0.1, 0.004, 1).translate(-0.112, floor + conH * 0.55, dashRear - conLen / 2), 8));
  const lever = new THREE.Vector3(-0.03, floor + conH, seatZ + 0.68);
  const pivot = brakePivot(seat);
  B.dark.add(uv(roundBox(0.075, 0.03, 0.16, 0.012, 2).translate(pivot.x, pivot.y + 0.012, pivot.z)));
  B.panel.add(uv(new THREE.LatheGeometry([[0.05, 0], [0.046, 0.02], [0.03, 0.045], [0.014, 0.07]].map(([r, y]) => new THREE.Vector2(r, y)), 16).translate(lever.x, lever.y, lever.z)));
  B.metal.add(new THREE.CylinderGeometry(0.008, 0.01, 0.2, 8).rotateX(-0.25).translate(lever.x, lever.y + 0.1, lever.z - 0.025));
  B.accent.add(new THREE.SphereGeometry(0.026, 18, 12).scale(1, 1.15, 1).translate(lever.x, lever.y + 0.2, lever.z - 0.05));

  // Door cards: from the floor to the window sill, cloth insert, leather arm rest, accent strip, handle, speaker.
  const doorFront = dashRear + 0.12, doorRear = seatZ - 0.5, len = doorFront - doorRear, mid = (doorFront + doorRear) / 2;
  for (const s of [1, -1]) {
    const x = s * (side - 0.035);
    B.panel.add(uv(roundBox(0.05, belt - floor, len, 0.025, 3).translate(x, (belt + floor) / 2 - 0.005, mid)));
    B.cloth.add(uv(roundBox(0.012, (belt - floor) * 0.42, len * 0.6, 0.005, 2).translate(x - s * 0.026, floor + (belt - floor) * 0.62, mid - len * 0.05), 10));
    B.dash.add(uv(roundBox(0.08, 0.046, len, 0.022, 5).translate(x - s * 0.012, belt - 0.008, mid)));
    B.dash.add(uv(roundBox(0.085, 0.055, 0.42, 0.024, 3).translate(x - s * 0.05, belt - 0.13, seatZ + 0.12)));
    B.accent.add(roundBox(0.012, 0.012, len - 0.1, 0.005, 1).translate(x - s * 0.026, belt - 0.06, mid));
    B.metal.add(roundBox(0.02, 0.03, 0.1, 0.008, 2).translate(x - s * 0.03, belt - 0.07, seatZ + 0.42));
    B.dark.add(new THREE.CircleGeometry(0.06, 24).rotateY(s * Math.PI / 2).translate(x - s * 0.027, floor + 0.14, doorFront - 0.25));
    B.metal.add(new THREE.TorusGeometry(0.06, 0.004, 6, 28).rotateY(s * Math.PI / 2).translate(x - s * 0.028, floor + 0.14, doorFront - 0.25));
  }
  }
  // Rear-view mirror under the windscreen header.
  const m = new THREE.Vector3(0, header.y - 0.085, header.z - 0.09);
  B.dark.add(new THREE.CylinderGeometry(0.009, 0.011, 0.08, 12).translate(m.x, m.y + 0.045, m.z + 0.03));
  B.dark.add(new THREE.SphereGeometry(0.016, 14, 10).translate(m.x, m.y + 0.008, m.z + 0.03));
  B.dark.add(roundBox(0.25, 0.07, 0.04, 0.03, 5).translate(m.x, m.y, m.z + 0.004));
  const glassShape = new THREE.Shape();
  roundedRect(glassShape, -0.112, -0.024, 0.224, 0.048, 0.022);
  B.mirror.add(new THREE.ShapeGeometry(glassShape, 8).rotateY(Math.PI).translate(m.x, m.y, m.z - 0.0165));

  // Padded A-pillars and the header above the windscreen, in headliner cloth: the cabin itself is a thin shell.
  const { cabin, eye } = seat;
  if (cabin?.pillarA) {
    const c0 = new THREE.Vector3(), c1 = new THREE.Vector3(), c2 = new THREE.Vector3(), nn = new THREE.Vector3();
    /** Point at column i, height t, pushed `depth` toward the inside of the cabin. */
    const inside = (i, t, depth, o) => {
      cabin.point(i, t, o);
      cabin.point(i + 0.6, t, c1); cabin.point(i - 0.6, t, c2); c1.sub(c2);
      cabin.point(i, t + 0.01, c0); cabin.point(i, t - 0.01, c2); c0.sub(c2);
      nn.crossVectors(c1, c0).normalize();
      if (nn.dot(c2.subVectors(eye, o)) < 0) nn.negate();
      return o.addScaledVector(nn, depth);
    };
    const pad = (u) => 0.004 + 0.02 * Math.sqrt(Math.max(0, Math.sin(Math.PI * u)));
    const towardEye = (n, q) => n.dot(c2.subVectors(eye, q)) > 0;
    const [a0, a1] = cabin.pillarA;
    for (const sgn of [1, -1]) {
      B.cloth.add(uv(surface(10, 28, (u, v, o) => inside(sgn * (a0 + (a1 - a0) * u), 0.03 + 0.93 * v, pad(u), o), towardEye), lining));
    }
    B.cloth.add(uv(surface(60, 8, (u, v, o) => inside((u * 2 - 1) * a1, 0.935 + 0.065 * v, 0.003 + 0.012 * Math.sqrt(Math.sin(Math.PI * Math.min(1, 0.05 + v * 0.5))), o), towardEye), lining));
  }

  const M = (o) => { const x = new THREE.MeshStandardMaterial(o); mats.push(x); return x; };
  const look = {
    dash: M({ color: style.dash, map: tex.leather, bumpMap: tex.bump, bumpScale: 0.5, roughness: 0.66, envMapIntensity: 1.1 }),
    panel: M({ color: style.panel, map: tex.leather, bumpMap: tex.bump, bumpScale: 0.3, roughness: 0.64, envMapIntensity: 1.1 }),
    cloth: M({ color: style.cloth, map: tex.cloth, roughness: 0.92, envMapIntensity: 0.9 }),
    dark: M({ color: '#1a1b1e', map: tex.leather, roughness: 0.6, envMapIntensity: 1.1 }),
    metal: M({ color: '#8b9096', metalness: 0.9, roughness: 0.3 }),
    accent: M({ color: style.accent, roughness: 0.55 }),
    mirror: M({ color: '#aab3bb', metalness: 1, roughness: 0.06 }),
    seam: M({ map: tex.seam[style.thread], roughness: 0.8 }),
    carbon: M({ map: tex.carbon, roughness: 0.28, metalness: 0.2 }),
  };
  const out = new THREE.Group();
  for (const [name, b] of Object.entries(B)) {
    if (!b.size) continue;
    const g = b.build();
    geos.push(g);
    const mesh = new THREE.Mesh(g, look[name]);
    mesh.receiveShadow = true;
    out.add(mesh);
  }
  if (own) out.add(own.group);
  return { group: out, own };
}

/**
 * A smooth grid surface: at(u, v, out) places the point for u, v in 0..1; facing(normal, point) says which side
 * should be visible (the triangles are flipped if needed). Normals are smoothed.
 */
function surface(nu, nv, at, facing) {
  const pos = [], p = new THREE.Vector3();
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { at(i / nu, j / nv, p); pos.push(p.x, p.y, p.z); }
  const idx = [];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mid = Math.floor(nv / 2) * (nu + 1) + Math.floor(nu / 2);
  const n = new THREE.Vector3().fromBufferAttribute(g.attributes.normal, mid);
  const q = new THREE.Vector3().fromBufferAttribute(g.attributes.position, mid);
  if (!facing(n, q)) {
    for (let k = 0; k < idx.length; k += 3) [idx[k + 1], idx[k + 2]] = [idx[k + 2], idx[k + 1]];
    g.setIndex(idx);
    g.computeVertexNormals();
  }
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  return g;
}

/** Rounded rectangle outline into a shape. */
function roundedRect(sh, x, y, w, h, r) {
  sh.moveTo(x + r, y);
  sh.lineTo(x + w - r, y); sh.quadraticCurveTo(x + w, y, x + w, y + r);
  sh.lineTo(x + w, y + h - r); sh.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  sh.lineTo(x + r, y + h); sh.quadraticCurveTo(x, y + h, x, y + h - r);
  sh.lineTo(x, y + r); sh.quadraticCurveTo(x, y, x + r, y);
}

/** Foot of the handbrake lever: on the console, on the driver's side, beside the seat. */
function brakePivot(seat) {
  return new THREE.Vector3(0.13, seat.floor + seat.consoleH, seat.seatZ + 0.48);
}
