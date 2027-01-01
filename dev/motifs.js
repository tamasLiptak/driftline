// Runs in the game's page (dev/motifs.mjs): the small pictures of the garage (js/ui/menu/motif.js), from the car models of the
// game and a few parts built here. Transparent, one light. Cars and body parts come twice, in the lightest and the darkest
// paint: from both the menu works out every other colour.
import * as THREE from 'three';
import { CAR_SPECS } from '../js/physics/specs.js';
import { createCar } from '../js/physics/car.js';
import { createCarView } from '../js/car/carView.js';
import { createWheels } from '../js/car/wheels.js';
import { DESIGNS } from '../js/car/designs.js';
import { defaultBuild, bodyParts, WHEELS, WHEEL_COLORS } from '../js/car/build.js';
import { CELL, COLUMNS, LIGHT, DARK, carCells, partCells } from '../js/ui/menu/motif.js';

const SS = 2; // drawn larger, then scaled down
const DEG = Math.PI / 180;
const canvas = document.createElement('canvas');
const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.setSize(CELL.w * SS, CELL.h * SS, false); renderer.setClearColor(0, 0);
renderer.toneMapping = THREE.NoToneMapping;

/** A white studio: one big lamp above, one long one on each side, a dark floor. */
function studio() {
  const s = new THREE.Scene();
  const wall = new THREE.Mesh(new THREE.BoxGeometry(20, 12, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.16, 0.17, 0.2), side: THREE.BackSide }));
  s.add(wall);
  const lamp = (w, h, x, y, z, power) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(power, power, power), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  lamp(9, 5, 0, 5.8, 1, 5); lamp(2, 7, 9, 2, 5, 6); lamp(2, 6, -9, 2, 2, 3); lamp(5, 2, 0, 2, 9.5, 2.4); lamp(6, 1.4, 0, 1.5, -9.5, 4);
  const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(s, 0.02).texture; p.dispose();
  return t;
}
const env = studio();
function stage(power = 1) {
  const scene = new THREE.Scene(); scene.environment = env; scene.environmentIntensity = 0.9 * power;
  const key = new THREE.DirectionalLight('#ffffff', 1.9 * power); key.position.set(3, 6, 4); scene.add(key, new THREE.HemisphereLight('#dfe6ff', '#2a2630', 0.5));
  return scene;
}
const camera = new THREE.PerspectiveCamera(20, CELL.w / CELL.h, 0.05, 60);
/** Look at a point from a direction in degrees. */
function look([tx, ty, tz], az, el, dist, fov = 20) {
  camera.fov = fov; camera.updateProjectionMatrix();
  camera.position.set(tx + dist * Math.cos(el * DEG) * Math.sin(az * DEG), ty + dist * Math.sin(el * DEG), tz + dist * Math.cos(el * DEG) * Math.cos(az * DEG));
  camera.lookAt(tx, ty, tz);
}
function shoot(scene) {
  renderer.render(scene, camera);
  const c = new OffscreenCanvas(CELL.w, CELL.h), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(canvas, 0, 0, CELL.w, CELL.h);
  return c;
}
async function sheet(names, draw) {
  const c = new OffscreenCanvas(CELL.w * COLUMNS, CELL.h * Math.ceil(names.length / COLUMNS)), g = c.getContext('2d');
  for (const [i, name] of names.entries()) g.drawImage(await draw(name), i % COLUMNS * CELL.w, Math.floor(i / COLUMNS) * CELL.h);
  const data = new Uint8Array(await (await c.convertToBlob({ type: 'image/webp', quality: 0.86 })).arrayBuffer());
  let text = '';
  for (let i = 0; i < data.length; i += 8192) text += String.fromCharCode(...data.subarray(i, i + 8192));
  return btoa(text);
}

// --- cars and body parts ------------------------------------------------------------------------
export async function shootCar(id) {
  const spec = CAR_SPECS[id], scene = stage(0.62), L = spec.length, H = spec.height, mid = spec.axleFront - spec.wheelbase / 2, rest = spec.restHeight ?? 0.5;
  const view = createCarView(scene, spec, { build: defaultBuild(id), driver: false }), state = createCar(spec, 'arcade', { pos: { x: 0, y: 0, z: 0 }, yaw: 0 });
  view.setView('chase'); view.setHeadlights(false);
  scene.traverse((o) => { if (o.isSpotLight || o.isPointLight || o.isPoints || o.isSprite) o.visible = false; });
  state.pos.y = rest;
  const at = {
    car: () => look([0, H * 0.46, mid], 48, 9, 13, 13.2 * L / 4.4),
    wing: () => look([0, H * 0.72, mid - L * 0.42], 146, 15, 7, 12.5),
    front: () => look([0.1, H * 0.24, mid + L * 0.47], 30, 7, 7, 10.5),
    bonnet: () => look([0, H * 0.55, mid + L * 0.3], 38, 24, 7, 12.5),
    exhaust: () => look([0, H * 0.2, mid - L * 0.49], 172, 3, 7, 8.6),
  };
  const draw = async (name) => {
    const [what, value, paint] = name.split(':');
    if (what === 'rim') return shootRim(id, 'stock', 0);
    const build = { ...defaultBuild(id), paint: paint === 'light' ? LIGHT : DARK };
    if (what === 'car') build.livery = value === 'livery'; else build[what] = value;
    view.setLook(build); view.update(state, 0); at[what]();
    renderer.render(scene, camera); await new Promise((r) => setTimeout(r, 30)); // textures
    return shoot(scene);
  };
  await draw(carCells(id)[0]); await new Promise((r) => setTimeout(r, 1500));
  return sheet(carCells(id), draw);
}
function shootRim(id, wheel, wheelColor) {
  const scene = stage(), design = DESIGNS[id], set = createWheels(design, id, { ...defaultBuild(id), wheel, wheelColor }), w = set.make(1);
  scene.add(w.root); look([0, 0, 0], 62, 6, 4, 2 * Math.atan(design.wheelY * 1.1 / 4) / DEG);
  renderer.render(scene, camera);
  const out = shoot(scene); set.dispose();
  return out;
}

// --- parts under the car --------------------------------------------------------------------------
const steel = (color, rough = 0.3) => new THREE.MeshStandardMaterial({ color, metalness: 1, roughness: rough });
const plain = (color, rough = 0.5, more = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: rough, ...more });
const add = (g, geometry, material, at = [0, 0, 0], turn = [0, 0, 0]) => { const m = new THREE.Mesh(geometry, material); m.position.set(...at); m.rotation.set(...turn); g.add(m); return m; };
const lathe = (pts, n = 96) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), n);
/** A tube round the axis that grows from r0 to r1, as the housing of a turbo. */
function snail(R, r0, r1, turns = 0.97) {
  const N = 120, M = 28, pos = [], ix = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, a = t * turns * 2 * Math.PI, r = r0 + (r1 - r0) * t, c = R + r * 0.55;
    for (let j = 0; j <= M; j++) { const b = j / M * 2 * Math.PI, d = c + r * Math.cos(b); pos.push(d * Math.cos(a), d * Math.sin(a), r * Math.sin(b)); }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = i * (M + 1) + j, b = a + M + 1; ix.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals();
  return g;
}
function turbo(g) {
  const alu = steel('#d4d8de', 0.24), iron = steel('#6a4a38', 0.55), dark = steel('#17181b', 0.5), side = THREE.DoubleSide; alu.side = iron.side = dark.side = side;
  add(g, snail(0.5, 0.13, 0.3), alu, [0, 0, 0.35]);
  const end = [0.5 + 0.3 * 0.55, -0.42, 0.35]; add(g, new THREE.CylinderGeometry(0.3, 0.3, 0.62, 40, 1, true), alu, end); add(g, new THREE.TorusGeometry(0.31, 0.035, 12, 40), alu, [end[0], -0.72, 0.35], [Math.PI / 2, 0, 0]);
  add(g, lathe([[0.66, -0.18], [0.5, 0.05], [0.4, 0.2], [0.37, 0.46], [0.42, 0.5], [0.36, 0.5], [0.32, 0.2], [0.32, -0.05]]), alu, [0, 0, 0.42], [Math.PI / 2, 0, 0]);
  add(g, new THREE.CircleGeometry(0.33, 48), dark, [0, 0, 0.5]);
  for (let i = 0; i < 12; i++) { const b = add(g, new THREE.BoxGeometry(0.28, 0.016, 0.16), alu, [0, 0, 0.56]); b.rotation.set(0.5, 0, i * Math.PI / 6); b.translateX(0.17); }
  add(g, new THREE.ConeGeometry(0.08, 0.16, 24), steel('#c8a24a', 0.25), [0, 0, 0.68], [Math.PI / 2, 0, 0]);
  add(g, new THREE.CylinderGeometry(0.34, 0.34, 0.5, 40), dark, [0, 0, -0.05], [Math.PI / 2, 0, 0]);
  add(g, snail(0.44, 0.13, 0.28), iron, [0, 0, -0.5]); add(g, new THREE.CylinderGeometry(0.46, 0.46, 0.5, 40), iron, [0, 0, -0.5], [Math.PI / 2, 0, 0]);
  return [-38 * -1, 14, 9, 17];
}
function cone(g) {
  const red = plain('#c5162a', 0.75), N = 44, pts = [], h = 1.15, geo = new THREE.BufferGeometry(), ix = [];
  for (let i = 0; i <= N * 2; i++) { const a = i / (N * 2) * 2 * Math.PI, d = i % 2 ? 0 : 0.055; pts.push((0.62 + d) * Math.cos(a), -h / 2, (0.62 + d) * Math.sin(a), (0.34 + d * 0.6) * Math.cos(a), h / 2, (0.34 + d * 0.6) * Math.sin(a)); }
  for (let i = 0; i < N * 2; i++) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); geo.setIndex(ix); const flat = geo.toNonIndexed(); flat.computeVertexNormals(); red.side = THREE.DoubleSide;
  const all = new THREE.Group(); g.add(all); all.rotation.set(0, 0, -1.15);
  add(all, flat, red);
  add(all, lathe([[0, 0.72], [0.3, 0.72], [0.38, 0.66], [0.4, 0.56], [0.36, 0.5]]), steel('#dfe2e6', 0.12));
  add(all, lathe([[0.72, -0.5], [0.74, -0.58], [0.72, -0.72], [0.4, -0.78], [0.36, -1.15], [0.4, -1.17], [0.3, -1.18]]), plain('#141518', 0.6));
  add(all, new THREE.TorusGeometry(0.375, 0.03, 10, 48), steel('#dfe2e6', 0.2), [0, -1.0, 0], [Math.PI / 2, 0, 0]);
  return [20, 16, 9, 15];
}
function box(g) {
  const black = plain('#1c1e22', 0.55), grey = plain('#33363c', 0.5), e = new THREE.BoxGeometry(1.5, 0.5, 1.05);
  add(g, e, black, [0, -0.32, 0]); add(g, new THREE.BoxGeometry(1.58, 0.07, 1.13), grey, [0, -0.04, 0]); add(g, new THREE.BoxGeometry(1.4, 0.36, 0.95), black, [0, 0.16, 0]);
  for (let i = 0; i < 6; i++) add(g, new THREE.BoxGeometry(0.06, 0.05, 0.8), grey, [-0.5 + i * 0.2, 0.36, 0]);
  for (const x of [-0.5, 0, 0.5]) add(g, new THREE.BoxGeometry(0.1, 0.24, 0.05), steel('#b9bdc2', 0.35), [x, -0.04, 0.58]);
  add(g, new THREE.CylinderGeometry(0.24, 0.24, 0.6, 40), black, [0.95, 0.12, 0], [0, 0, Math.PI / 2]); for (let i = 0; i < 4; i++) add(g, new THREE.TorusGeometry(0.245, 0.035, 10, 40), black, [0.84 + i * 0.1, 0.12, 0], [0, Math.PI / 2, 0]);
  return [28, 24, 9, 15];
}
function strut(g, sport) {
  const turns = sport ? 6.5 : 4.5, y0 = sport ? -0.2 : -0.35, y1 = sport ? 0.78 : 0.95, r = sport ? 0.3 : 0.4, wire = sport ? 0.062 : 0.06;
  const pts = Array.from({ length: 260 }, (_, i) => { const t = i / 259, a = t * turns * 2 * Math.PI; return new THREE.Vector3(r * Math.cos(a), y0 + (y1 - y0) * t, r * Math.sin(a)); });
  const all = new THREE.Group(); g.add(all); all.rotation.set(0, 0, -0.62);
  add(all, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 520, wire, 14), sport ? plain('#ff3f86', 0.28, { clearcoat: 1, clearcoatRoughness: 0.1 }) : plain('#24262b', 0.6));
  add(all, new THREE.CylinderGeometry(0.07, 0.07, 2, 24), steel('#e3e6ea', 0.1), [0, 0.3, 0]);
  const tube = sport ? steel('#c9a13c', 0.28) : plain('#202227', 0.5);
  add(all, new THREE.CylinderGeometry(0.19, 0.19, 1.0, 40), tube, [0, -0.72, 0]);
  if (sport) { for (let i = 0; i < 16; i++) add(all, new THREE.TorusGeometry(0.192, 0.014, 8, 40), tube, [0, -0.3 - i * 0.05, 0], [Math.PI / 2, 0, 0]); for (const y of [-0.27, -0.38]) add(all, new THREE.CylinderGeometry(0.36, 0.36, 0.07, 10), steel('#2f6fe0', 0.3), [0, y, 0]); }
  else add(all, lathe([[0.2, -0.52], [0.5, -0.42], [0.5, -0.36], [0.2, -0.44]]), tube);
  add(all, new THREE.CylinderGeometry(sport ? 0.34 : 0.46, sport ? 0.34 : 0.46, 0.08, 40), sport ? steel('#2f6fe0', 0.3) : tube, [0, y1 + 0.08, 0]);
  add(all, new THREE.CylinderGeometry(0.3, 0.3, 0.07, 6), steel('#b9bdc2', 0.3), [0, y1 + 0.17, 0]);
  add(all, new THREE.TorusGeometry(0.13, 0.055, 14, 32), steel('#85898f', 0.4), [0, -1.3, 0]);
  return [0, 6, 11, 15];
}
function tire(g, kind) {
  const w = 256, c = new OffscreenCanvas(512, w), t = c.getContext('2d'), n = { street: 4, grip: 2, drift: 2 }[kind]; // around the tire, across it
  t.fillStyle = '#fff'; t.fillRect(0, 0, 512, w); t.strokeStyle = t.fillStyle = '#000';
  const lanes = { street: [0.24, 0.42, 0.58, 0.76], grip: [0.4, 0.6], drift: [] }[kind];
  for (const l of lanes) t.fillRect(0, l * w - 7, 512, 14);
  for (let i = 0; i < 512 / 64 * (n / 2); i++) {
    const x = i * 128 / (n / 2); t.lineWidth = kind === 'street' ? 9 : 13; t.beginPath();
    if (kind === 'street') for (const [a, b] of [[0, 0.24], [0.42, 0.58], [0.76, 1]]) { t.moveTo(x, a * w); t.lineTo(x + 30, b * w); }
    if (kind === 'grip') { t.moveTo(x, 0.04 * w); t.lineTo(x + 60, 0.34 * w); t.moveTo(x + 60, 0.66 * w); t.lineTo(x, 0.96 * w); }
    if (kind === 'drift' && i % 2) { t.moveTo(x, 0.3 * w); t.lineTo(x + 70, 0.5 * w); t.lineTo(x, 0.7 * w); }
    t.stroke();
  }
  const bump = new THREE.CanvasTexture(c); bump.wrapS = THREE.RepeatWrapping; bump.repeat.set(7, 1); bump.anisotropy = 8;
  const color = new THREE.CanvasTexture(c); color.wrapS = THREE.RepeatWrapping; color.repeat.set(7, 1); color.anisotropy = 8;
  const rubber = new THREE.MeshStandardMaterial({ color: '#3a3c40', roughness: 0.72, map: color, bumpMap: bump, bumpScale: 6 }), wall = plain('#1b1c1f', 0.7, { side: THREE.DoubleSide });
  const band = lathe([[0.95, -0.36], [0.995, -0.3], [1.0, 0], [0.995, 0.3], [0.95, 0.36]], 160);
  const all = new THREE.Group(); g.add(all); all.rotation.set(0, 0, Math.PI / 2);
  add(all, band, rubber);
  for (const s of [1, -1]) add(all, lathe([[0.95, 0.36 * s], [0.86, 0.41 * s], [0.74, 0.41 * s], [0.66, 0.36 * s], [0.64, 0.3 * s]], 120), wall);
  const ring = { street: '#8b8f96', grip: '#ff3f86', drift: '#f2c418' }[kind];
  add(all, new THREE.TorusGeometry(0.8, 0.02, 8, 120), plain(ring, 0.5), [0, 0.415, 0], [Math.PI / 2, 0, 0]); add(all, new THREE.TorusGeometry(0.8, 0.02, 8, 120), plain(ring, 0.5), [0, -0.415, 0], [Math.PI / 2, 0, 0]);
  add(all, lathe([[0.64, -0.32], [0.6, -0.2], [0.58, 0.2], [0.64, 0.32]], 96), new THREE.MeshStandardMaterial({ color: '#0e0f11', roughness: 0.9, side: THREE.DoubleSide }));
  return [38, 12, 9, 15];
}
function ball(g, finish, paint) {
  const color = paint === 'light' ? '#e8e4da' : '#15171b';
  add(g, new THREE.SphereGeometry(1, 96, 64), plain(color, finish === 'matte' ? 0.62 : finish === 'pearl' ? 0.38 : 0.45, finish === 'matte' ? {} : { clearcoat: 1, clearcoatRoughness: 0.03, ...(finish === 'pearl' ? { metalness: 0.55, iridescence: 1, iridescenceIOR: 1.8, iridescenceThicknessRange: [180, 420] } : {}) }));
  return [20, 10, 9, 15];
}
export const shootParts = () => sheet(partCells(), (name) => {
  const [what, value, more] = name.split(':');
  if (what === 'rim') return shootRim('kaido86', value, +more);
  const scene = stage(what === 'finish' ? 0.62 : 1), g = new THREE.Group(); scene.add(g);
  const [az, el, dist, fov] = { turbo, intake: (x) => (value === 'stock' ? box(x) : cone(x)), suspension: (x) => strut(x, value === 'coilover'), tires: (x) => tire(x, value), finish: (x) => ball(x, value, more) }[what](g);
  look([0, 0, 0], az, el, dist, fov);
  return shoot(scene);
});
