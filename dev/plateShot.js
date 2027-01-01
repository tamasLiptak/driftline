// Runs in the game (dev/plates.mjs): one picture for js/menu/plate.js, as the main menu shows the parked car, but without the car.
import * as THREE from 'three';
import { PLATE, packLight } from '../js/menu/plate.js';
import { carMatrix } from '../js/fx/motionBlur.js';

const round = (list, n = 5) => list.map((v) => +v.toFixed(n));
const TABLE = 4096, MOST = 64; // light to byte, looked up over a curve that is fine in the dark
const bytes = Uint8Array.from({ length: TABLE }, (_, i) => Math.round(packLight((i / (TABLE - 1)) ** 4 * MOST) * 255));
const toByte = (half) => { const c = THREE.DataUtils.fromHalfFloat(half); return bytes[Math.round(Math.min(1, Math.max(0, c) / MOST) ** 0.25 * (TABLE - 1))]; };

/** @returns {Promise<{ note: object, webp: string }>} the numbers and the picture (base64) */
export async function shootPlate(quality = 0.8) {
  const D = window.DRIFTLINE, { post, scene, renderer, renderCamera: camera, world, view } = D, car = D.cars[0], look = world.look;
  const { bloom, lens, grade, blur, output } = post.debug;
  const canvas = new OffscreenCanvas(PLATE.width, PLATE.height + PLATE.cube), g = canvas.getContext('2d');
  D.attract.park(D.track, car, 'drive', null, true); D.attract.update(car, 0); // every picture from the very same place
  // The car throws its shadow and its light into the picture, but is not seen.
  const back = [];
  const put = (o, key, value) => { back.push([o, key, o[key]]); o[key] = value; };
  view.group.traverse((o) => {
    if (o.isPoints || o.isSprite) put(o, 'visible', false);
    for (const m of [o.material ?? []].flat()) if (!back.some(([x, k]) => x === m && k === 'colorWrite')) { put(m, 'colorWrite', false); put(m, 'depthWrite', false); }
  });
  for (const o of scene.children) if (/^(rain|leaves|car glow|car light|menu)/.test(o.name)) put(o, 'visible', false);
  let pixels = null, w = 0, h = 0;
  put(bloom, 'render', () => {}); put(grade, 'render', () => {}); put(bloom, 'needsSwap', false); put(grade, 'needsSwap', false);
  put(lens, 'frame', () => false); put(blur, 'frame', () => false);
  put(output, 'render', (r, write, read) => { w = read.width; h = read.height; pixels = new Uint16Array(w * h * 4); r.readRenderTargetPixels(read, 0, 0, w, h, pixels); });
  post.setSize(PLATE.width, PLATE.height, 1); // at full size, whatever the game has made of it on this computer
  try { post.render(scene, camera, { dt: 0, motion: false, lights: { beam: view.beam, spotLight: view.spotLight, flash: 0 } }); } finally { for (const [o, key, v] of back.reverse()) o[key] = v; post.setSize(PLATE.width, PLATE.height); }
  if (w !== PLATE.width || h !== PLATE.height) throw new Error(`picture is ${w}x${h}`);
  const img = new ImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = ((h - 1 - y) * w + x) * 4, b = (y * w + x) * 4;
    for (let k = 0; k < 3; k++) img.data[b + k] = toByte(pixels[a + k]);
    img.data[b + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  // What the paint mirrors: the cube the car has at this place.
  D.surroundings.fill(scene, car.pos);
  const target = D.surroundings.target, size = target.width, small = new OffscreenCanvas(size, size), s = small.getContext('2d');
  for (let f = 0; f < 6; f++) {
    const px = new Uint16Array(size * size * 4), face = new ImageData(size, size);
    renderer.readRenderTargetPixels(target, 0, 0, size, size, px, f);
    for (let i = 0; i < px.length; i += 4) { for (let k = 0; k < 3; k++) face.data[i + k] = toByte(px[i + k]); face.data[i + 3] = 255; }
    s.putImageData(face, 0, 0);
    g.imageSmoothingQuality = 'high';
    g.drawImage(small, 0, 0, size, size, f * PLATE.cube, PLATE.height, PLATE.cube, PLATE.cube);
  }
  g.fillStyle = '#000'; g.fillRect(PLATE.cube * 6, PLATE.height, PLATE.width, PLATE.cube);

  const from = carMatrix(new THREE.Matrix4(), car).invert(), q = new THREE.Quaternion(car.quat.x, car.quat.y, car.quat.z, car.quat.w);
  const color = (c) => round(new THREE.Color(c).toArray()), sun = scene.children.find((o) => o.isDirectionalLight), hemi = scene.children.find((o) => o.isHemisphereLight);
  const { exposure, contrast, saturation, lift, gain, vignette, bloom: b } = look.grade;
  const note = {
    camera: round(from.multiply(camera.matrixWorld).toArray()), fov: +camera.fov.toFixed(3), car: round(q.toArray()),
    sunDir: round(look.sunDir.clone().applyQuaternion(q.clone().invert()).toArray()), sunColor: color(sun.color), sun: sun.intensity,
    hemi: [color(hemi.color), color(hemi.groundColor), hemi.intensity], skyLight: color(look.skyLight), skyRadiance: color(look.skyRadiance),
    lights: !!world.headlights, wet: look.wet ?? 0, rain: look.rain ?? 0, rainColor: color(look.fog.color),
    grade: { exposure, contrast, saturation, lift: [...lift], gain: [...gain], vignette, bloom: { ...b } },
  };
  const data = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/webp', quality })).arrayBuffer());
  let text = '';
  for (let i = 0; i < data.length; i += 8192) text += String.fromCharCode(...data.subarray(i, i + 8192));
  return { note, webp: btoa(text) };
}
