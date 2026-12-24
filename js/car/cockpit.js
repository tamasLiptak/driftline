// The driver's place: a dished steering wheel that turns with the front wheels, two arms that steer hand over hand, change
// gear and pull the handbrake (js/car/driverHands.js), round gauges, the cabin trim and the hydraulic handbrake. Everything sits in body
// space (y = 0 ground, z = 0 midway between the axles, +x left, +z forward). The wheel is always drawn, so it also
// turns when seen through the glass; arms and gauges only from the seat.
import * as THREE from 'three';
import { mendNormals, roundBox } from './shell.js';
import { createMirrorGlass, fitGlass, mirrorCrop } from './mirrors.js';
import { proSweep } from './solids.js';
import { BRAKE_LEN, brakeGrip, brakePivot, createControls, leanStick, stickAt, TILT } from './controls.js';
import { createDriverHands } from './driverHands.js';
import { UV, STITCH, cabinPicture, cabinSurface, metricUv } from './interiorTextures.js';
import { cabinLight } from './cabinMaterial.js';
import { DESIGNS } from './designs.js';
import { bakeShade } from './cabinShade.js';
import { line, NITRO_AT, seamLine, visorPlace } from './cockpitParts.js';
import { gtCabin, gtWheel } from './cockpitGt.js';
import { retroCabin, retroWheel } from './cockpitRetro.js';
import { muscleCabin, muscleWheel } from './cockpitMuscle.js';
import { drawScreen, modernCabin, modernWheel, SCREEN, SCREEN_LAYOUT, screenFace } from './cockpitModern.js';

const RIM = 0.17;            // m, rim radius (to the tube centre)
const TUBE = 0.0175;         // m, rim tube radius
const DISH = 0.055;          // m, how far the hub sits in front of the rim
const GAUGE_W = 512, GAUGE_H = 256, FACE_W = 0.27; // layout units (two canvas pixels each) and face width in m
const RIM_DEEP = 0.0105;     // m, the dials lie this far behind their rings

/**
 * Per car: colours, `cabin`, the builder of its dash, doors and steering wheel (CABINS), `rim`, the surface of the wheel,
 * `glow`, the light of its dials at night, `metal`, numbers of its metal that differ (cabinSurface), `hide`, the kind of surface of
 * the `cloth` parts, and `mark`, the colour of the mark at the top of the wheel.
 */
const STYLE = {
  kaido86: { accent: '#b3261e', thread: '#85888e', dash: '#25272b', panel: '#50545b', cloth: '#6a7078', suede: '#3b3d42', carpet: '#33353a', spoke: '#a4a8ad', rim: 'leather', glow: '#ff9a4a', cabin: 'retro' },
  brawlerV8: { accent: '#d06a1c', thread: '#ee7a22', dash: '#26272b', panel: '#34363b', cloth: '#303238', suede: '#33353a', carpet: '#26272b', metal: { metal: 0.5, rough: 0.42 }, spoke: '#a9adb2', rim: 'leather', glow: '#ffa562', cabin: 'muscle' },
  raijinGt: { accent: '#2a5db4', thread: '#3a68ae', dash: '#2c2f35', panel: '#292b30', cloth: '#3a3f49', suede: '#43464e', carpet: '#2c3038', spoke: '#858c96', rim: 'suede', glow: '#86b4ff', cabin: 'gt' },
  valkor: { accent: '#d8621a', thread: '#d8621a', dash: '#1f2023', panel: '#2a2b2e', cloth: '#b4531c', suede: '#2a2b2e', carpet: '#1e1f22', spoke: '#6e747b', rim: 'leather', metal: { metal: 0.45, rough: 0.34 }, hide: 'leather', mark: '#c3161a', glow: '#dfe9ff', cabin: 'modern' },
};
const CABINS = { gt: [gtCabin, gtWheel], retro: [retroCabin, retroWheel], muscle: [muscleCabin, muscleWheel], modern: [modernCabin, modernWheel] };

/**
 * @param {object} seat cabin measurements from buildModel (eye, wheel, header, dashTop, dashRear, outline, floor, side, seatZ)
 * @param {{id: string, redline: number, maxSteer: number}} spec CarSpec
 * @returns {{group: THREE.Group, controls: object, hands: object, motion: object, update(car, dt: number): void, setActive(on: boolean): void, dispose(): void}}
 */
export function createCockpit(seat, spec) {
  const style = STYLE[spec.id] ?? STYLE.kaido86;
  const light = cabinLight(seat);
  light.uniforms.uGlowColor.value.set(style.glow);
  const group = new THREE.Group();
  light.bind(group);
  const geos = [], mats = [], own = [];
  const keep = (g) => { geos.push(g); return g; };
  const mat = (C, o) => { const m = new C(o); mats.push(m); return m; };
  const surface = (kind, o) => { const m = cabinSurface(light, kind, o); mats.push(m); return m; };
  // Parts that move carry no baked shade: they get darker toward the floor, and stay a little below the light at the glass.
  const shade = [seat.floor + 0.02, seat.dashTop + 0.32];

  // --- steering wheel: mount (position, tilt) → spin (steering angle) → parts in the rim plane ---
  // Mount space: +x left, +y up along the rim plane, +z forward (away from the driver).
  const mount = new THREE.Group();
  mount.position.copy(seat.wheel);
  mount.rotation.x = TILT;
  const spin = new THREE.Group();
  mount.add(spin);
  const W = { rim: new Parts(), spoke: new Parts(), dark: new Parts(), marker: new Parts(), seam: new Parts(), button: new Parts() };
  CABINS[style.cabin][1](W, { rim: RIM, tube: TUBE, dish: DISH });
  // The rim's uv run once around it and once around the tube.
  const wheelMats = {
    rim: surface(style.rim, { shade, color: style.rim === 'suede' ? '#1b1c20' : '#232428', per: 1, tile: [3.6, 0.4] }), spoke: surface('metal', { shade, color: style.spoke, ...style.metal }), dark: surface('gloss', { shade, color: '#141518' }),
    marker: surface('paint', { shade, color: style.mark ?? style.accent }), seam: surface('stitch', { shade, color: '#202125', thread: style.thread }),
    button: surface('metal', { shade, color: '#c0161c', rough: 0.3 }),
  };
  wheelMats.button.emissive.set('#ff1208').multiplyScalar(0.035); // lit from behind like the switches: seen at night, lost in daylight
  for (const [name, b] of Object.entries(W)) if (b.size) { const mesh = new THREE.Mesh(keep(b.build()), wheelMats[name]); mesh.name = `wheel ${name}`; spin.add(mesh); }
  group.add(mount);
  mount.updateMatrix();

  // --- gauge cluster: three round dials behind glass, drawn on one canvas ---
  const dial = createDials(spec, style);
  own.push(dial);
  const glassMat = mat(THREE.MeshStandardMaterial, { color: '#0b0d10', roughness: 0.04, metalness: 0, transparent: true, opacity: 0.16, envMapIntensity: 1.6, depthWrite: false });
  const gauge = new THREE.Group();
  const deep = style.cabin === 'muscle', screen = style.cabin === 'modern'; // the dials of the Brawler look up at the eye out of their barrels; the Valkor has one display
  gauge.position.set(seat.wheel.x, seat.dashTop - (deep ? 0.053 : 0.036), seat.dashRear - 0.02);
  gauge.rotation.x = deep ? 0.16 : -0.24;
  if (screen) { gauge.position.set(seat.wheel.x, seat.dashTop + SCREEN.at[0], seat.dashRear + SCREEN.at[1]); gauge.rotation.x = SCREEN.lean; }
  const faceH = FACE_W * GAUGE_H / GAUGE_W;
  gauge.add(dial.group);
  const glass = new Parts();
  if (screen) glass.add(screenFace(0.0085)); // over the needles
  else for (const d of dial.layout) glass.add(new THREE.CircleGeometry(d.r / GAUGE_W * FACE_W + 0.002, 36).rotateY(Math.PI).translate((0.5 - d.x / GAUGE_W) * FACE_W, (0.5 - d.y / GAUGE_H) * faceH, -RIM_DEEP - 0.0005));
  const glassMesh = new THREE.Mesh(keep(glass.build()), glassMat);
  glassMesh.renderOrder = 6;
  gauge.add(glassMesh);
  group.add(gauge);
  gauge.updateMatrix();
  light.uniforms.uDials.value.set(gauge.position.x, gauge.position.y, gauge.position.z - 0.03, 0.3);
  const trim = buildCabinTrim(seat, style, light, { openings: DESIGNS[spec.id]?.cabin.openings, gauge, mount, layout: dial.layout, surface, keep });
  group.add(trim.group);
  own.push({ dispose() { for (const x of [...trim.own.geos, ...trim.own.mats, ...trim.own.textures]) x.dispose(); } });
  // Dark band along the top of the windscreen, printed on the glass.
  const band = new THREE.Mesh(keep(trim.band), mat(THREE.MeshBasicMaterial, { map: bandTexture(), color: '#020304', transparent: true, depthWrite: false, toneMapped: false }));
  band.renderOrder = 6;
  group.add(band);

  // --- handbrake: pivots on the console beside the driver, the right hand reaches over and pulls it back ---
  const controls = createControls(spec), { hands, motion } = controls; // what the driver does; the driver seen from outside reads it, too
  const brake = new THREE.Group();
  brake.position.copy(brakePivot(seat));
  brake.rotation.x = controls.brake;
  const lever = new Parts(), grip = new Parts();
  brakeLever(lever, grip, style.cabin === 'retro');
  brake.add(new THREE.Mesh(keep(lever.build()), surface('metal', { color: '#6d7278', shade })), new THREE.Mesh(keep(grip.build()), surface(style.rim, { color: '#1d1e22', shade, per: 1, tile: [0.4, 0.35] })));
  group.add(brake);

  // --- driver: hands on wheel and levers, a body that follows the car ---
  const stick = stickAt(trim.own.stick);
  light.uniforms.uStickAt.value.copy(stick.pivot);
  const driver = createDriverHands({ seat, carId: spec.id, light, shade, mount, brake, brakeGrip: brakeGrip(), button: NITRO_AT, stick });
  for (const { arm } of driver.arms) { own.push(arm); group.add(arm.rig); }

  let active = false;
  return {
    group,
    controls,
    hands,
    motion,

    /**
     * Turn the wheel, step the hands and pull the handbrake; from the seat also pose the arms and refresh the gauges.
     * dt drives the hands; 0 freezes them.
     */
    update(car, dt = 0) {
      controls.update(car, dt);
      spin.rotation.z = controls.turn; // a turn about +z (forward) moves the top to the right, clockwise for the driver
      brake.rotation.x = controls.brake;
      leanStick(stick, hands.stick, light.uniforms.uStick.value);
      mount.position.copy(seat.wheel).add(motion.hand); // rim and hands tremble as one
      if (!active) return;
      mount.updateMatrix();
      brake.updateMatrix();
      driver.update(hands, motion, controls.turn, dt);
      dial.update(car);
      trim.own.update(car, dt);
    },

    /** The car was put somewhere else (start, restart, respawn): with the next update the driver sits there as at the start of a run. */
    reset() { controls.reset(); driver.reset(); },

    /** Arms and gauges only make sense from the driver's seat. Hands nobody sees throw no shade and press no button. */
    setActive(on) {
      active = !!on;
      for (const { arm } of driver.arms) arm.rig.visible = active;
      driver.reset();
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
 * and the shift lights are one mesh whose vertex colours change: nothing is uploaded again while driving. The Valkor has all of it on
 * one long display (cockpitModern.js), whose picture is drawn once as well.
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
  const twin = style.cabin === 'muscle'; // two big dials; the small ones belong to the dash
  const screen = style.cabin === 'modern' ? SCREEN_LAYOUT : null; // two dials on one long display, the gear and the shift lights between them
  const layout = screen ? screen.dials.slice() : twin ? [{ x: 123.3, y: 128, r: 98.6 }, { x: 388.7, y: 128, r: 98.6 }] : [{ x: 74, y: 124, r: 50 }, { x: 236, y: 118, r: 102 }, { x: 418, y: 124, r: 78 }];
  const [tach, speedo] = layout.slice(-2), temp = twin || screen ? null : layout[0];
  const faceH = FACE_W * GAUGE_H / GAUGE_W, px = FACE_W / GAUGE_W;
  const at = (x, y, z = 0) => new THREE.Vector3((0.5 - x / GAUGE_W) * FACE_W, (0.5 - y / GAUGE_H) * faceH, z);
  const canvas = document.createElement('canvas');
  canvas.width = (screen?.w ?? GAUGE_W) * 2; canvas.height = Math.round((screen?.h ?? GAUGE_H) * 2);
  const b = canvas.getContext('2d');
  b.scale(2, 2);
  if (screen) b.translate(-screen.x0, -screen.y0);
  const A0 = Math.PI * 0.75, SWEEP = Math.PI * 1.5; // dials run clockwise from 7:30 to 4:30 (canvas angles)
  const redline = spec.redline ?? 7000, top = Math.ceil(redline / 1000) + 1;
  const KMH = 280;
  const ink = '#e4e8ee', font = 'system-ui, sans-serif';

  /** One face: `n` numbered steps with `fine` ticks between them, `red`: where the red zone begins (0..1), `low`: how far below the middle its label stands. */
  function face(d, { n, fine, labels }, label, red, low = 0.72) {
    const g = b.createRadialGradient(d.x, d.y - d.r * 0.35, d.r * 0.1, d.x, d.y, d.r);
    g.addColorStop(0, '#191b20'); g.addColorStop(0.62, '#0d0e11'); g.addColorStop(1, '#040405');

    b.fillStyle = g;
    b.beginPath(); b.arc(d.x, d.y, d.r, 0, Math.PI * 2); b.fill();
    const arc = (r, w, color, from = 0, to = 1) => { b.strokeStyle = color; b.lineWidth = d.r * w; b.beginPath(); b.arc(d.x, d.y, d.r * r, A0 + SWEEP * from, A0 + SWEEP * to); b.stroke(); };
    const tick = (t, r0, r1, w, color) => { const a = A0 + SWEEP * t; b.strokeStyle = color; b.lineWidth = d.r * w; b.beginPath(); b.moveTo(d.x + Math.cos(a) * d.r * r0, d.y + Math.sin(a) * d.r * r0); b.lineTo(d.x + Math.cos(a) * d.r * r1, d.y + Math.sin(a) * d.r * r1); b.stroke(); };
    // A lit ring in the colour of the car, the scale outside of it, the red zone as a band.
    b.globalAlpha = 0.22; arc(0.5, 0.05, style.accent); b.globalAlpha = 1;
    arc(0.5, 0.012, style.accent);
    arc(0.945, 0.01, '#7d838c');
    if (red) arc(0.9, 0.075, '#c4211c', red);
    for (let k = 0; k <= n * fine; k++) {
      const t = k / (n * fine), hot = red && t > red - 1e-6;
      if (k % fine === 0) tick(t, 0.8, 0.945, 0.03, hot ? '#ffd9d4' : ink); else tick(t, 0.875, 0.945, 0.012, hot ? '#ffd9d4' : '#aab0b9');
    }
    b.textAlign = 'center'; b.textBaseline = 'middle';
    b.font = `italic 700 ${(d.r * (n > 8 ? 0.165 : 0.185)).toFixed(1)}px ${font}`;
    for (let k = 0; k <= n; k++) { const a = A0 + SWEEP * k / n; b.fillStyle = red && k / n > red + 1e-6 ? '#ff6a5c' : ink; b.fillText(labels(k), d.x + Math.cos(a) * d.r * 0.655, d.y + Math.sin(a) * d.r * 0.655); }
    b.fillStyle = '#9aa1ab';
    b.font = `600 ${(d.r * 0.1).toFixed(1)}px ${font}`;
    b.fillText(label, d.x, d.y + d.r * low);
  }
  b.fillStyle = '#060708';
  if (screen) drawScreen(b, { accent: style.accent, top, redline, A0, SWEEP });
  else b.fillRect(0, 0, GAUGE_W, GAUGE_H);
  if (temp) face(temp, { n: 2, fine: 4, labels: (k) => ['C', '', 'H'][k] }, 'TEMP', 0.8);
  if (!screen) face(tach, { n: top, fine: 4, labels: (k) => String(k) }, 'x1000 rpm', redline / 1000 / top, twin ? 0.33 : undefined);
  if (!screen) face(speedo, { n: 7, fine: 4, labels: (k) => String(k * 40) }, 'km/h', 0, twin ? -0.27 : undefined);
  // Dark disc for the gear in the tachometer.
  b.fillStyle = '#050607';
  if (!screen) { b.beginPath(); b.arc(tach.x, tach.y - tach.r * 0.1, tach.r * 0.3, 0, Math.PI * 2); b.fill(); }
  const faceTex = new THREE.CanvasTexture(canvas);
  faceTex.colorSpace = THREE.SRGBColorSpace;
  faceTex.anisotropy = 8;

  const group = new THREE.Group();
  const geos = [], mats = [];
  // The post chain tone-maps every pixel (toneMapped: false only works on the canvas): lift the gauges so ACES brings them back to about full white.
  const GAUGE_LIFT = 1.5;
  const basic = (o) => { const m = new THREE.MeshBasicMaterial({ toneMapped: false, ...o }); m.color.multiplyScalar(GAUGE_LIFT); mats.push(m); return m; };
  const add = (g, m, pos) => { geos.push(g); const mesh = new THREE.Mesh(g, m); if (pos) mesh.position.copy(pos); group.add(mesh); return mesh; };
  if (screen) add(screenFace(), basic({ map: faceTex }));
  else if (style.cabin !== 'retro') {
    // The hoods are round: the face loses the corners that hold no dial.
    const w = FACE_W / 2, h = faceH / 2, c = 0.03, round = ({ x, r }) => { const s = new THREE.Shape(); s.absarc((x / GAUGE_W - 0.5) * FACE_W, 0, (r + 10) * px, 0, Math.PI * 2); return s; };
    const g = new THREE.ShapeGeometry(twin ? layout.map(round) : new THREE.Shape([[-w, -h], [w, -h], [w, h - c], [w - c, h], [c - w, h], [-w, h - c]].map(([x, y]) => new THREE.Vector2(x, y))), 32);
    const p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / FACE_W + 0.5, p.getY(i) / faceH + 0.5);
    add(g.rotateY(Math.PI), basic({ map: faceTex }));
  } else add(new THREE.PlaneGeometry(FACE_W, faceH).rotateY(Math.PI), basic({ map: faceTex }));

  // Needles: built pointing at canvas angle 0 (local −x), turned about z by the canvas angle. They float above the face,
  // taper to the tip and have a short tail (twin: under the cap, off the digits), so they move against the scale when the head turns.
  const needle = (d, color, z) => {
    if (screen) { const r = d.r * px; return add(new THREE.ShapeGeometry(new THREE.Shape([[-0.5, -0.03], [-0.5, 0.03], [-0.97, 0.016], [-0.97, -0.016]].map(([x, y]) => new THREE.Vector2(x * r, y * r))), 1).rotateX(Math.PI), basic({ color }), at(d.x, d.y, z)); } // a pointer that runs along the scale, clear of the digits
    const r = d.r * px, w = Math.max(0.0011, r * 0.034), tail = (twin ? 0.1 : 0.2) * r, sh = new THREE.Shape([[tail, -w], [tail, w], [-0.5 * r, w * 0.75], [-0.86 * r, w * 0.25], [-0.86 * r, -w * 0.25], [-0.5 * r, -w * 0.75]].map(([x, y]) => new THREE.Vector2(x, y)));
    return add(new THREE.ShapeGeometry(sh, 1).rotateX(Math.PI), basic({ color }), at(d.x, d.y, z));
  };
  if (temp) needle(temp, style.accent, -0.005).rotation.z = A0 + SWEEP * 0.48;
  const nSpeed = needle(speedo, twin || screen ? '#ff6a1a' : style.accent, screen ? -0.0012 : -0.005), nTach = needle(tach, '#ff6a1a', screen ? -0.0012 : -0.005);

  // Shift lights: ten dots whose vertex colours are written. In the same mesh, never rewritten: the caps on the needles.
  const lights = new Parts(), per = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI * 0.8 + i * Math.PI * 0.6 / 9;
    const c = screen ? new THREE.PlaneGeometry(8 * px, 5 * px).rotateY(Math.PI).translate(...at(screen.lights.x + (i - 4.5) * screen.lights.step, screen.lights.y, -0.0012).toArray()) : new THREE.CircleGeometry(4.6 * px, 14).rotateY(Math.PI).translate(...at(tach.x + Math.cos(a) * tach.r * 0.41, tach.y + Math.sin(a) * tach.r * 0.41 - tach.r * 0.05, -0.0012).toArray());
    per.push(c.attributes.position.count);
    lights.add(c);
  }
  const caps = lights.size;
  if (!screen) for (const d of temp ? [temp, speedo] : [speedo]) lights.add(new THREE.LatheGeometry([[0.13, 0], [0.13, 0.1], [0.1, 0.14], [0.0001, 0.15]].map(([r, h]) => new THREE.Vector2(r * d.r * px, h * d.r * px)), 24).rotateX(-Math.PI / 2).translate(...at(d.x, d.y, -0.0045).toArray()));
  // The gear sits on a dark disc over the hub of the tachometer needle.
  if (!screen) lights.add(new THREE.LatheGeometry([[0.31, 0], [0.31, 0.045], [0.29, 0.06], [0.0001, 0.06]].map(([r, h]) => new THREE.Vector2(r * tach.r * px, h * tach.r * px)), 40).rotateX(-Math.PI / 2).translate(...at(tach.x, tach.y - tach.r * 0.1, -0.0035).toArray()));
  const lightGeo = lights.build();
  const colors = new Float32Array(lightGeo.attributes.position.count * 3);
  for (let v = caps; v < lights.size; v++) { const e = lightGeo.attributes.normal.getY(v), c = 0.006 + 0.05 * Math.max(0, e) + 0.004 * -lightGeo.attributes.normal.getZ(v); colors.set([c, c, c * 1.1], v * 3); }
  lightGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  add(lightGeo, basic({ vertexColors: true }));
  const ON = [...Array(10)].map((_, i) => new THREE.Color(i < 5 ? '#39d353' : i < 8 ? '#f2c230' : '#ff3b30'));
  const OFF = new THREE.Color('#1c1f24');
  function paintLights(lit) {
    let v = 0;
    for (let i = 0; i < 10; i++) {
      const c = lit > i ? ON[i] : OFF;
      for (let k = 0; k < per[i]; k++, v++) { colors[v * 3] = c.r; colors[v * 3 + 1] = c.g; colors[v * 3 + 2] = c.b; }
    }
    lightGeo.attributes.color.needsUpdate = true;
  }

  // Digits: gear in the tachometer, three for km/h in the speedometer.
  const glyph = (x, y, h, color, z = -0.0015) => {
    const tex = glyphTexture(), m = basic({ map: tex, color, transparent: true, depthWrite: false });
    const mesh = add(new THREE.PlaneGeometry(h * px * 64 / 96, h * px).rotateY(Math.PI), m, at(x, y, z));
    return { mesh, tex, m, set(ch) { const i = GLYPHS.indexOf(ch); tex.offset.x = (i < 0 ? GLYPHS.length - 1 : i) / 16; } };
  };
  const gearGlyph = screen ? glyph(screen.gear.x, screen.gear.y, screen.gear.h, '#ffffff') : glyph(tach.x, tach.y - tach.r * 0.08, tach.r * 0.5, '#ffffff', -0.0072);
  const [apart, low, tall] = screen ? [0.26, 0.02, 0.46] : twin ? [0.18, 0.29, 0.3] : [0.2, 0.36, 0.34]; // twin: inside the ring, clear of the scale and of the boss of the wheel
  const kmhGlyphs = [-1, 0, 1].map((k) => glyph(speedo.x + k * speedo.r * apart, speedo.y + speedo.r * low, speedo.r * tall, '#ffffff'));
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

/** Alpha 0 at the bottom, dense at the top, with rows of dots that shrink between: the printed edge of a windscreen. */
let bandSource = null;
function bandTexture() {
  if (bandSource) return bandSource;
  const W = 32, H = 128, data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const row = Math.floor(y / 8), t = (row + 0.5) / 16, r = 5.6 * Math.max(0, t - 0.3), d = Math.hypot(((x + (row % 2) * 4) % 8) - 3.5, (y % 8) - 3.5);
    data.set([255, 255, 255, 255 * Math.min(1, 0.5 * t * t + Math.max(0, Math.min(1, r - d + 0.5)))], (y * W + x) * 4);
  }
  bandSource = new THREE.DataTexture(data, W, H);
  bandSource.wrapS = THREE.RepeatWrapping;
  bandSource.generateMipmaps = true;
  bandSource.minFilter = THREE.LinearMipmapLinearFilter; bandSource.magFilter = THREE.LinearFilter;
  bandSource.anisotropy = 4;
  bandSource.needsUpdate = true;
  return bandSource;
}

/** Handbrake lever, foot in the origin, along +y: slim shaft, shaped grip with a seam's ridge or with ribs around it (`ribs`), metal collar and button. */
function brakeLever(lever, grip, ribs = false) {
  const turned = (pts, n) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), n);
  lever.add(new THREE.CylinderGeometry(0.0085, 0.011, BRAKE_LEN - 0.07, 16).translate(0, (BRAKE_LEN - 0.07) / 2, 0));
  lever.add(new THREE.CylinderGeometry(0.02, 0.02, 0.026, 20).rotateZ(Math.PI / 2));
  lever.add(turned([[0.0085, -0.092], [0.0165, -0.09], [0.0168, -0.083], [0.0155, -0.081]], 28).translate(0, BRAKE_LEN, 0));
  lever.add(turned([[0.0145, 0.016], [0.0158, 0.017], [0.0158, 0.022], [0.0135, 0.0255], [0.0075, 0.026], [0.0072, 0.034], [0.0055, 0.0355], [0.0001, 0.036]], 28).translate(0, BRAKE_LEN, 0));
  const rubber = Array.from({ length: 12 }, (_, k) => [[0.0159, 0], [0.0173, 0.0012], [0.0174, 0.0042], [0.016, 0.0056]].map(([r, y]) => [r, y - 0.077 + k * 0.0074])).flat();
  grip.add(turned(ribs ? [[0.0145, -0.083], [0.0168, -0.0815], [0.0168, -0.0785], ...rubber, [0.0166, 0.0135], [0.0148, 0.017]] : [[0.0145, -0.083], [0.0165, -0.078], [0.0178, -0.06], [0.0166, -0.045], [0.0176, -0.028], [0.0165, -0.012], [0.0172, 0.004], [0.016, 0.014], [0.0148, 0.017]], 28).translate(0, BRAKE_LEN, 0));
}

/**
 * Everything that stands still between the windscreen and the seats, one mesh per material, with the shade baked in:
 * the cabin of the car (CABINS), rings of the dials, steering column, mirror, pillars, headliner, visors and floor.
 * `openings`: outlines of the windows, if the design has them (glasshouse.js); else a pillar is as wide at the top as below.
 * @returns {{ group: THREE.Group, own: object, band: THREE.BufferGeometry }} own: parts of the cabin with their own
 *   materials; band: strip on the glass under the header
 */
function buildCabinTrim(seat, style, light, { openings, gauge, mount, layout, surface: material, keep }) {
  const { dashTop, dashRear, outline, floor, side, seatZ, header, cabin, eye } = seat;
  const B = Object.fromEntries(['dash', 'panel', 'cloth', 'suede', 'carpet', 'dark', 'black', 'metal', 'accent', 'mirror', 'seam', 'carbon'].map((n) => [n, new Parts()]));
  const uv = (g, k = UV) => (g.userData.laid ? g : metricUv(g, k));
  /** Stitched seam strip of length `len` along x, facing −z (toward the driver). */
  const seam = (len, h = 0.005) => {
    const g = new THREE.PlaneGeometry(len, h).rotateY(Math.PI), a = g.attributes.uv, [v0, v1] = STITCH.single;
    for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) * len / (STITCH.length * STITCH.tile), v0 + (v1 - v0) * a.getY(i));
    return g;
  };

  const wide = outline[outline.length - 1][0] - 0.02;
  const glassZ = (x) => {
    for (let k = 1; k < outline.length; k++) {
      const [x0, z0] = outline[k - 1], [x1, z1] = outline[k];
      if (x <= x1 - 0.015) return z0 + (z1 - z0) * Math.min(1, Math.max(0, (x - (x0 - 0.015)) / (x1 - x0 || 1)));
    }
    return dashRear;
  };
  const faceH = FACE_W * GAUGE_H / GAUGE_W;
  const own = CABINS[style.cabin][0]({ B, seat, gauge, faceW: FACE_W, faceH, wide, uv, seam, surface, glassZ, pivot: brakePivot(seat) });

  // Rings of the dials: a bright edge toward the driver and a dark wall that runs down to the face.
  const modern = style.cabin === 'modern'; // no rings on a display, and its column bends down to pass under it
  for (const d of modern ? [] : layout) {
    const r = d.r / GAUGE_W * FACE_W, put = (g) => g.rotateX(-Math.PI / 2).translate((0.5 - d.x / GAUGE_W) * FACE_W, (0.5 - d.y / GAUGE_H) * faceH, 0).applyMatrix4(gauge.matrix), turned = (pts) => new THREE.LatheGeometry(pts.map(([a, h]) => new THREE.Vector2(r + a, h)), 56);
    B.metal.add(put(turned([[0.0058, 0], [0.0062, RIM_DEEP - 0.002], [0.0046, RIM_DEEP + 0.001], [0.002, RIM_DEEP + 0.0012], [0.0006, RIM_DEEP - 0.0004]])));
    B.dark.add(put(turned([[0.0006, RIM_DEEP - 0.0004], [-0.0012, 0.0004]])));
  }
  // Steering column: the boss of the wheel and a shroud that runs into the dash.
  const onMount = (g) => g.applyMatrix4(mount.matrix);
  // Slim up to the shroud, so that it does not stand before the numbers of the dials. The wheel of the Brawler is flatter, its column longer.
  const from = style.cabin === 'muscle' ? 0.037 : DISH + 0.013, to = DISH + (modern ? 0.035 : 0.08);
  B.dark.add(onMount(new THREE.CylinderGeometry(0.024, 0.027, to - from, 28).rotateX(Math.PI / 2).translate(0, 0, (from + to) / 2)));
  B.panel.add(uv(onMount(proSweep(9, 24, (i, j) => {
    const t = i / 8, a = j / 24 * Math.PI * 2, e = Math.sqrt(Math.min(1, t * 7)), c = Math.cos(a), s = Math.sin(a);
    return [Math.sign(c) * Math.abs(c) ** 0.7 * (0.03 + 0.018 * e), Math.sign(s) * Math.abs(s) ** 0.7 * (0.028 + 0.012 * e) - (modern ? 0.02 + 0.12 * t : 0.012 * t), DISH + (modern ? 0.026 : 0.075) + 0.1 * t];
  }))));

  // Rear-view mirror: a slim shell on a stalk from the header, its glass set into a narrow edge and turned to the driver.
  const at = new THREE.Vector3(0, header.y - 0.078, header.z - 0.085);
  const face = new THREE.Matrix4().compose(at, new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.06, -0.24, 0, 'YXZ')), new THREE.Vector3(1, 1, 1));
  const lens = (k, dz) => (j) => { // outline of the mirror, wider at the top, 40 points
    const a = j / 40 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), n = 1 / (Math.abs(c) ** 5 + Math.abs(s) ** 5) ** 0.2;
    return [c * n * (0.108 - k) * (1 + 0.05 * s * n), s * n * (0.0275 - k) - 0.004 * (c * n) ** 2, dz];
  };
  const shell = [lens(0.0035, -0.0093), lens(0.0008, -0.0092), lens(0, -0.007), lens(0.0002, 0.001), lens(0.006, 0.011), lens(0.013, 0.0165), lens(0.022, 0.018)];
  B.panel.add(uv(proSweep(shell.length, 40, (i, j) => shell[i](j)).applyMatrix4(face)));
  const glass = new THREE.ShapeGeometry(new THREE.Shape(Array.from({ length: 40 }, (_, j) => { const [x, y] = lens(0.003, 0)(j); return new THREE.Vector2(x, y); })), 1);
  glass.rotateY(Math.PI).translate(0, 0, -0.0094);
  fitGlass(glass); // before it is turned to the driver
  glass.applyMatrix4(face);
  // Lining: padded pillars beside the windscreen with a rubber edge at the glass, and one skin from the header over the roof.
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
  const towardEye = (n, q) => n.dot(c2.subVectors(eye, q)) > 0;
  const mm = 0.001 / cabin.point(cabin.pillarA[0], 0.5, c0).distanceTo(cabin.point(cabin.pillarA[0] - 1, 0.5, c1)); // columns of the glasshouse; with openings the glass has a black edge, the lining ends on it
  const a0 = cabin.pillarA[0] - (openings ? 20 : 3) * mm, a1 = cabin.pillarA[1], [foot] = openings?.side ?? [], head = openings?.side.at(-1);
  /** Column where the pillar ends at height t: it follows the front edge of the side window. */
  const behind = (t) => {
    if (!head) return a1;
    let lo = a0, hi = a1 + (a1 - a0) * 2;
    for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; cabin.point(m, t, c0); if (c0.z > foot[0] + (head[0] - foot[0]) * (c0.y - foot[1]) / (head[1] - foot[1])) lo = m; else hi = m; }
    return lo + 5 * mm;
  };
  const reach = Array.from({ length: 29 }, (_, k) => behind(0.03 + 0.93 * k / 28)), rear = (v) => { const k = Math.min(27, Math.floor(v * 28)); return reach[k] + (reach[k + 1] - reach[k]) * (v * 28 - k); };
  const under = openings ? 0.01 : 0.004; // m below the outer skin: glass in an opening lies behind the skin
  // Flat in the middle with a clear edge on both sides, so light breaks there.
  const step = openings ? 0.011 : 0; // the glass is flatter between its corners than the skin
  const pad = (u) => under + step * (1 - u) ** 6 + 0.017 * Math.min(1, Math.min(u, 1 - u) / 0.16) ** 0.6 + 0.004 * Math.sin(Math.PI * u);
  for (const s of [1, -1]) {
    B.suede.add(uv(surface(18, 28, (u, v, o) => inside(s * (a0 + (rear(v) - a0) * u), 0.03 + 0.93 * v, pad(u), o), towardEye)));
    for (const [i, sink] of [[() => a0, step], [rear, 0]]) B.dark.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line(14, (t) => inside(s * i(t), 0.03 + 0.93 * t, under + sink + 0.002, new THREE.Vector3()).toArray())), 28, 0.0036, 6));
  }
  const edge = openings ? openings.screen.hi - 0.022 : 0.93;
  // Foot of the mirror: a pad flat under the header, and the stalk down to the joint behind the shell.
  const stem = inside(0, 0.95, under + 0.012, new THREE.Vector3()), flat = nn.clone().negate(), hub = at.clone().add(new THREE.Vector3(0, 0.012, 0.014));
  B.panel.add(uv(roundBox(0.04, 0.012, 0.03, 0.005, 3).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), flat)).translate(stem.x, stem.y, stem.z)));
  B.dark.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([stem, stem.clone().lerp(hub, 0.5).addScaledVector(flat, -0.006), hub]), 12, 0.0058, 10));
  B.dark.add(new THREE.SphereGeometry(0.0105, 16, 12).translate(hub.x, hub.y, hub.z));
  /** Where the lining ends behind the seats: before the rounded rear edge of the roof. */
  const back = (x) => {
    let lo = cabin.sideColumn, hi = cabin.columns;
    for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; if (cabin.point(m, 1, c0).x > Math.abs(x)) lo = m; else hi = m; }
    return Math.max(seatZ - 0.62, c0.z + 0.09);
  };
  const ends = Array.from({ length: 45 }, (_, k) => back((k / 22 - 1) * cabin.point(reach[28], 1, c1).x)), wideTop = reach[28], lined = (u, v, o) => {
    const i = (u * 2 - 1) * wideTop;
    if (v < 0.3) return inside(i, edge + (1 - edge) * v / 0.3, under + 0.012 * Math.sqrt(Math.sin(Math.PI * Math.min(1, 0.05 + v * 1.6))), o);
    inside(i, 1, under + 0.0015, o);
    const s = (v - 0.3) / 0.7, y = o.y, e = Math.min(1, s / 0.16), drop = 0.03 + 0.022 * Math.abs(u * 2 - 1) ** 8;
    o.x *= 1 - 0.07 * s;
    o.z += (ends[Math.round(u * 44)] - o.z) * s * s;
    o.y = y + (cabin.roofAt(o.x, o.z) - drop - y) * e * e * (3 - 2 * e);
    return o;
  };
  B.suede.add(uv(surface(44, 30, lined, towardEye)));
  // Sun visors, folded up against the lining.
  const visor = visorPlace(seat, openings);
  for (const s of [1, -1]) {
    const put = (g) => g.rotateX(visor.slope).translate(s * visor.x, visor.y, visor.z);
    B.suede.add(uv(put(roundBox(visor.w, 0.014, visor.d, 0.0065, 3))));
    B.seam.add(put(seamLine(line(40, (t) => [(t - 0.5) * (visor.w - 0.02), -0.0071, visor.d / 2 - 0.009]), () => new THREE.Vector3(0, -1, 0), { width: 0.0045 })));
    B.dark.add(put(new THREE.CylinderGeometry(0.0045, 0.0045, visor.w + 0.03, 10).rotateZ(Math.PI / 2).translate(0, 0.005, visor.d / 2 - 0.006)));
  }
  // Carpet over the floor and up the bulkhead, with a rubber heel pad in front of the driver.
  const z0 = seatZ - 0.35, z1 = dashRear + 0.42;
  B.carpet.add(uv(surface(24, 30, (u, v, o) => {
    const z = z0 + (z1 - z0) * v, up = Math.max(0, z - (z1 - 0.2)) / 0.2;
    return o.set((u * 2 - 1) * (side - 0.03), floor + 0.017 + 0.26 * up ** 1.7, z);
  }, (n) => n.y > 0)));
  B.dark.add(roundBox(0.3, 0.006, 0.2, 0.003, 1).translate(0.335, floor + 0.02, dashRear + 0.08));
  for (let k = 0; k < 7; k++) B.dark.add(roundBox(0.27, 0.004, 0.008, 0.0018, 1).translate(0.335, floor + 0.0235, dashRear + 0.005 + k * 0.025));

  const look = {
    dash: ['leather', { color: style.dash }], panel: ['plastic', { color: style.panel }], cloth: [style.hide ?? 'cloth', { color: style.cloth }], suede: ['suede', { color: style.suede }],
    carpet: ['carpet', { color: style.carpet }], dark: ['gloss', { color: '#141518' }], black: ['paint', { color: '#020203', rough: 1 }], metal: ['metal', { color: '#81868c', ...style.metal }],
    accent: ['paint', { color: style.accent }], mirror: ['paint', { color: '#aab3bb' }], seam: ['stitch', { color: style.dash, thread: style.thread }], carbon: ['carbon', {}],
  };
  const out = new THREE.Group(), shaded = own.pictures.map((p) => p.mesh.geometry);
  for (const [name, b] of Object.entries(B)) {
    if (!b.size) continue;
    const g = keep(b.build());
    shaded.push(g);
    const mesh = new THREE.Mesh(g, material(...look[name]));
    mesh.name = name;
    out.add(mesh);
  }
  for (const p of own.pictures) { p.mesh.material = cabinPicture(light, p.pic, p.lit, p.look); own.mats.push(p.mesh.material); }
  // The seats belong to the body (seats.js); here they only stand in the light.
  const solids = [0.35, -0.35].flatMap((x) => [[x - 0.24, x + 0.24, floor, floor + 0.2, seatZ - 0.04, seatZ + 0.46], [x - 0.23, x + 0.23, floor, floor + 0.65, seatZ - 0.28, seatZ - 0.06]]);
  bakeShade(seat, shaded, { solids, lamps: own.lamps });
  out.add(own.group);
  // Shows a still road until showMirrors() (js/car/mirrors.js) gives it the picture.
  const mirrorMat = createMirrorGlass(mirrorCrop('inner', 0.21 / 0.049)), mirrorGlass = new THREE.Mesh(keep(glass), mirrorMat);
  own.mats.push(mirrorMat);
  mirrorGlass.name = 'mirrorGlass';
  out.add(mirrorGlass);
  const dots = openings ? openings.screen.hi - 0.075 : 0.89;
  const band = surface(40, 1, (u, v, o) => inside((u * 2 - 1) * a0, dots + 0.045 * v, under - 0.002, o), towardEye), bu = band.attributes.uv;
  for (let i = 0; i < bu.count; i++) bu.setXY(i, i % 41 * 0.7, Math.floor(i / 41));
  return { group: out, own, band };
}

/** Collects finished geometries for one material and joins them in one step: a cabin is made of a thousand small parts. */
class Parts {
  constructor() { this.list = []; this.size = 0; }
  add(g) { mendNormals(g.attributes.position.array, g.attributes.normal.array, g.index?.array); this.list.push(g); this.size += g.attributes.position.count; return this; }
  build() {
    const count = this.list.reduce((k, g) => k + (g.index ?? g.attributes.position).count, 0);
    const P = new Float32Array(this.size * 3), N = new Float32Array(this.size * 3), T = new Float32Array(this.size * 2), I = new Uint32Array(count);
    const M = this.list.some((g) => g.userData.move) ? new Uint8Array(this.size * 4) : null; // what moves inside the mesh (cabinMaterial.js)
    let v = 0, i = 0;
    for (const { attributes: a, index, userData: { move } } of this.list) {
      if (move) for (let k = 0; k < a.position.count; k++) M.set(move(a.position.getX(k), a.position.getY(k)).map((m) => m * 255), (v + k) * 4);
      P.set(a.position.array, v * 3); N.set(a.normal.array, v * 3);
      if (a.uv) T.set(a.uv.array, v * 2);
      const n = (index ?? a.position).count, from = index?.array;
      for (let k = 0; k < n; k++) I[i++] = v + (from ? from[k] : k);
      v += a.position.count;
    }
    this.list = [];
    const g = new THREE.BufferGeometry();
    for (const [name, data, items] of [['position', P, 3], ['normal', N, 3], ['uv', T, 2]]) g.setAttribute(name, new THREE.BufferAttribute(data, items));
    if (M) g.setAttribute('aMove', new THREE.BufferAttribute(M, 4, true));
    g.setIndex(new THREE.BufferAttribute(I, 1));
    return g;
  }
}

/**
 * A smooth grid surface: at(u, v, out) places the point for u, v in 0..1; facing(normal, point) says which side
 * should be visible (the triangles are flipped if needed). Normals are smoothed, and the uv is the way along the surface
 * (UV per metre), so a pattern does not smear where the surface turns.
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
  const row = nu + 1, uvs = new Float32Array((nv + 1) * row * 2), way = (a, b) => Math.hypot(pos[a * 3] - pos[b * 3], pos[a * 3 + 1] - pos[b * 3 + 1], pos[a * 3 + 2] - pos[b * 3 + 2]) * UV;
  for (let j = 0; j <= nv; j++) {
    const m = j * row + (nu >> 1); // the middle column stays straight
    for (let i = m + 1; i < (j + 1) * row; i++) uvs[i * 2] = uvs[i * 2 - 2] + way(i, i - 1);
    for (let i = m - 1; i >= j * row; i--) uvs[i * 2] = uvs[i * 2 + 2] - way(i, i + 1);
    if (j) for (let i = j * row; i < (j + 1) * row; i++) uvs[i * 2 + 1] = uvs[(i - row) * 2 + 1] + way(i, i - row);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.userData.laid = true;
  return g;
}
