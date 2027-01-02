// A prepared picture of a track behind the menu, with the player's real car standing in it.
//
// Every track, time and weather has one picture in textures/menu/ (made with dev/plates.mjs), so a choice is seen at once and no
// world is built for it: that happens on Drive. A picture holds the light of the scene before bloom, grade and tone curve,
// and under it a strip of six small pictures: what the paint mirrors there. plates.json there has the numbers of each one:
// where the camera stands from the car, sun, sky light, lamps, grade.
//
// The car is the one of the loaded world, drawn by the same camera with the same programs: only the values of the lights
// change for that one picture (begin) and go back after it (end). Nothing of the world itself is drawn: the camera sees LAYER.
import * as THREE from 'three';
import { TIMES, WEATHERS } from '../world/conditions.js';
import { skyLight, skyRadiance } from '../world/matte.js';
import { surroundingsUniforms } from '../car/carCube.js';
import { carMatrix } from '../fx/motionBlur.js';

export const PLATE = Object.freeze({ width: 1600, height: 900, cube: 128 }); // px; a strip of 6 cube faces lies under the picture
const ASPECT = PLATE.width / PLATE.height, ROWS = PLATE.height + PLATE.cube;
const LAYER = 5;
const GAMMA = 2.4;          // of the stored light
const FADE = 0.28;          // s from one picture to the next
const PUSH = [0.05, 16];    // the picture comes closer by this share in so many seconds
const KEEP = 10;            // pictures kept on the graphics card

/** Light to 0..1 as stored, and back. Twelve stops of the scene fit into the 8 bits of a picture. */
export const packLight = (c) => (c > 0 ? (c / (1 + c)) ** (1 / GAMMA) : 0);
export const unpackLight = (v) => { const t = Math.min(0.988, v ** GAMMA); return t / (1 - t); };

/** Key and file name of a picture. */
export const plateKey = (trackId, { time, weather }) => `${trackId}_${time}_${weather}`;

/**
 * The part of the picture that fills a window of this shape, in 0..1 from the left and from the bottom. A narrow window
 * keeps the car (right of the middle) and loses the sides.
 * @param {number} aspect width / height of the window @param {number} [zoom] 1 or more
 */
export function plateCrop(aspect, zoom = 1, out = {}) {
  out.w = Math.min(1, aspect / ASPECT) / zoom;
  out.h = Math.min(1, ASPECT / aspect) / zoom;
  const narrow = Math.min(1, Math.max(0, (1.35 - aspect) / 0.5));
  out.x = Math.min(1 - out.w, Math.max(0, 0.5 + 0.15 * narrow - out.w / 2));
  out.y = (1 - out.h) / 2;
  return out;
}

const VERT = /* glsl */`
  varying vec2 vAt;
  void main() { vAt = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 1.0, 1.0); }
`;
const FRAG = /* glsl */`
  uniform sampler2D uNow, uOld;
  uniform vec4 uPart;          // x, y, width, height of the shown part, from the bottom left
  uniform float uMix, uRain, uTime, uAspect;
  uniform vec3 uRainColor;
  varying vec2 vAt;
  vec3 light(sampler2D t) {
    vec2 at = uPart.xy + vAt * uPart.zw;
    // The picture is stored from the top, the strip of the cube lies under it.
    vec3 v = texture2D(t, vec2(at.x, clamp((1.0 - at.y) * ${(PLATE.height / ROWS).toFixed(6)}, 0.0, ${((PLATE.height - 1) / ROWS).toFixed(6)}))).rgb;
    v += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0; // no bands in a night sky
    v = min(pow(max(v, 0.0), vec3(${GAMMA.toFixed(1)})), 0.988);
    return v / (1.0 - v);
  }
  float h11(float p) { return fract(sin(p * 127.1) * 43758.5453); }
  /** Falling streaks, one layer: cells across, seconds per window height. */
  float streaks(float across, float fall, float seed) {
    vec2 p = vec2(vAt.x * uAspect + vAt.y * 0.035, vAt.y) * vec2(across, 1.0);
    float column = floor(p.x), r = h11(column + seed);
    float y = fract(p.y * 1.3 + uTime / fall * (0.8 + 0.4 * r) + r * 7.0), on = step(h11(column * 1.7 + seed + floor(p.y * 1.3 + uTime / fall * (0.8 + 0.4 * r) + r * 7.0)), 0.16 + 0.34 * uRain);
    return on * smoothstep(0.5, 0.1, abs(fract(p.x) - 0.5)) * smoothstep(0.0, 0.02, y) * smoothstep(0.17, 0.03, y);
  }
  void main() {
    vec3 c = uMix < 1.0 ? mix(light(uOld), light(uNow), uMix) : light(uNow);
    if (uRain > 0.0) c += uRainColor * uRain * (0.5 * streaks(210.0, 0.5, 3.0) + 0.9 * streaks(110.0, 0.36, 11.0));
    gl_FragColor = vec4(c, 1.0);
  }
`;

const _m = new THREE.Matrix4(), _n = new THREE.Matrix4(), _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _v = new THREE.Vector3(), crop = {};

/**
 * @param {THREE.Scene} scene the scene of the road @param {THREE.WebGLRenderer} renderer
 * @param {{ base?: string, still?: boolean }} [o] still: no falling rain and no slow approach
 */
export function createPlate(scene, renderer, { base = 'textures/menu/', still = false } = {}) {
  const white = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  white.needsUpdate = true;
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    name: 'menu.plate', vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false, toneMapped: false, fog: false,
    uniforms: { uNow: { value: white }, uOld: { value: white }, uPart: { value: new THREE.Vector4(0, 0, 1, 1) }, uMix: { value: 1 }, uRain: { value: 0 }, uTime: { value: 0 }, uAspect: { value: 1 }, uRainColor: { value: new THREE.Color() } },
  }));
  scene.getObjectByName('underglow')?.layers.enable(LAYER); // the light under the car lies on the road of the picture
  quad.name = 'menu plate'; quad.frustumCulled = false; quad.renderOrder = -1000; quad.layers.set(LAYER); quad.visible = false;
  scene.add(quad);
  const u = quad.material.uniforms;

  let notes = null, asked = null;             // plates.json, and the wait for it
  const shelf = new Map();                    // key -> { key, note, texture, faces, loading } in the order of use
  let wanted = null, now = null, mix = 1, since = 0;
  let pmrem = null, mirror = null, mirrored = null;

  const readNotes = () => (asked ??= fetchNotes());
  async function fetchNotes() {
    try { const r = await fetch(`${base}plates.json`); notes = r.ok ? await r.json() : {}; } catch (e) { console.warn('plates', e); notes = {}; }
  }
  /** Get a picture ready in the background. */
  function load(key) {
    const note = notes?.[key];
    if (!note) return null;
    let p = shelf.get(key);
    if (p) { shelf.delete(key); shelf.set(key, p); return p; }
    shelf.set(key, p = { key, note, texture: null, faces: null, failed: false });
    (async () => {
      const blob = await (await fetch(`${base}${key}.webp`)).blob();
      const options = { colorSpaceConversion: 'none', premultiplyAlpha: 'none' };
      const [picture, strip] = await Promise.all([createImageBitmap(blob, options), createImageBitmap(blob, 0, PLATE.height, PLATE.cube * 6, PLATE.cube, options)]);
      if (shelf.get(key) !== p) { picture.close(); strip.close(); return; }
      p.faces = unpackFaces(strip);
      const t = new THREE.Texture(picture);
      t.flipY = false; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
      p.texture = t;
    })().catch((e) => { p.failed = true; console.warn('plate', key, e); });
    for (const [k, old] of shelf) { // the longest unused ones go
      if (shelf.size <= KEEP) break;
      if (old === now || old === p || k === wanted || u.uOld.value === old.texture) continue;
      old.texture?.image.close?.(); old.texture?.dispose(); shelf.delete(k);
    }
    return p;
  }

  let table = null;
  /** The strip as the faces of a cube, 256 px each (the size of the sky's own mirror picture: same programs), in real light. */
  function unpackFaces(strip) {
    table ??= Uint16Array.from({ length: 256 }, (_, i) => THREE.DataUtils.toHalfFloat(unpackLight(i / 255)));
    const size = 256, c = new OffscreenCanvas(size, size), g = c.getContext('2d', { willReadFrequently: true }), one = THREE.DataUtils.toHalfFloat(1);
    const faces = [];
    for (let f = 0; f < 6; f++) {
      g.drawImage(strip, f * PLATE.cube, 0, PLATE.cube, PLATE.cube, 0, 0, size, size);
      const px = g.getImageData(0, 0, size, size).data, out = new Uint16Array(px.length);
      for (let i = 0; i < px.length; i += 4) { out[i] = table[px[i]]; out[i + 1] = table[px[i + 1]]; out[i + 2] = table[px[i + 2]]; out[i + 3] = one; }
      faces.push(out);
    }
    strip.close();
    return faces;
  }
  /** What the paint mirrors in this picture, blurred for every roughness. */
  function makeMirror(p) {
    if (mirrored === p.key) return;
    mirrored = p.key;
    const cube = new THREE.CubeTexture(p.faces.map((data) => new THREE.DataTexture(data, 256, 256, THREE.RGBAFormat, THREE.HalfFloatType)));
    cube.format = THREE.RGBAFormat; cube.type = THREE.HalfFloatType; cube.colorSpace = THREE.LinearSRGBColorSpace; cube.generateMipmaps = false; cube.minFilter = THREE.LinearFilter; cube.needsUpdate = true;
    renderer.initTexture(cube);
    cube.isRenderTargetTexture = true; // its faces lie as the graphics card drew them
    pmrem ??= new THREE.PMREMGenerator(renderer);
    mirror = pmrem.fromCubemap(cube, mirror);
    cube.dispose();
  }

  // --- one frame ------------------------------------------------------------------------------
  const dimmed = [], kept = { color: new THREE.Color(), sky: new THREE.Color(), ground: new THREE.Color(), pos: new THREE.Vector3(), light: new THREE.Color(), radiance: new THREE.Color(), cube: new THREE.Vector2(), spin: new THREE.Euler() };
  let sun = null, fill = null;
  function seeLights(car) {
    dimmed.length = 0; sun = fill = null;
    const walk = (o, own) => {
      if (!o.visible) return;
      const mine = own || o === car;
      if (o.isLight) {
        o.layers.enable(LAYER);
        if (o.isDirectionalLight && !mine) sun = o; else if (o.isHemisphereLight) fill = o; else if (!mine) dimmed.push(o, o.intensity);
      } else if (mine) o.layers.enable(LAYER);
      for (const c of o.children) walk(c, mine);
    };
    walk(scene, false);
  }

  return {
    /** Is there a picture for this choice? null until the list of pictures has come. */
    has(key) { readNotes(); return notes ? key in notes : null; },
    /** Show this picture as soon as it is there; the one before it stays until then. null: none. */
    want(key) {
      readNotes();
      wanted = key;
      if (!key) { now = null; quad.visible = false; mix = 1; }
    },
    /** Pictures the player may choose next. */
    async prepare(keys) { await readNotes(); for (const k of keys) load(k); },
    get wanted() { return wanted; },
    /** The picture on show, or null: then the world itself is to be drawn. */
    get on() { return !!now; },
    get key() { return now?.key ?? null; },
    /** Its numbers: { lights, wet, rain, grade ... }, or null. */
    get note() { return now?.note ?? null; },

    /** Once per frame before the car is drawn. Returns true when another picture came on. */
    update(dt) {
      if (!wanted) return false;
      since += dt; u.uTime.value = (u.uTime.value + dt) % 1000;
      mix = Math.min(1, mix + dt / FADE);
      if (now?.key === wanted) return false;
      const p = load(wanted);
      if (!p?.texture) return false;
      renderer.initTexture(p.texture);
      makeMirror(p);
      u.uOld.value = now?.texture ?? p.texture; u.uNow.value = p.texture;
      mix = now ? 0 : 1;
      if (!now) since = 0;
      now = p;
      return true;
    },

    /** The lights, the mirror and the camera of the picture; end() gives back those of the world. Between them: draw. */
    begin(camera, car, group) {
      const { note } = now, { w, h, x, y } = plateCrop(camera.aspect, still ? 1 : 1 + PUSH[0] * (1 - Math.exp(-3 * since / PUSH[1])), crop);
      quad.visible = true; quad.layers.set(LAYER);
      u.uPart.value.set(x, y, w, h);
      u.uMix.value = mix * mix * (3 - 2 * mix);
      u.uRain.value = still ? 0 : note.rain; u.uRainColor.value.fromArray(note.rainColor); u.uAspect.value = camera.aspect;

      carMatrix(_m, car);
      _n.fromArray(note.camera).premultiply(_m).decompose(camera.position, camera.quaternion, _v);
      kept.aspect = camera.aspect; kept.fov = camera.fov;
      camera.fov = note.fov; camera.aspect = ASPECT;
      camera.setViewOffset(ASPECT, 1, x * ASPECT, 1 - y - h, w * ASPECT, h); // also works out the projection
      camera.updateMatrixWorld();
      camera.layers.set(LAYER);

      // The car stands another way round here than in the picture: turn the sun and the mirrored surroundings with it.
      _q.set(car.quat.x, car.quat.y, car.quat.z, car.quat.w);
      _r.fromArray(note.car).multiply(_q.clone().invert());        // from here to the place of the picture
      seeLights(group);
      if (sun) {
        kept.color.copy(sun.color); kept.sun = sun.intensity; kept.pos.copy(sun.position);
        sun.color.fromArray(note.sunColor); sun.intensity = note.sun;
        sun.position.copy(sun.target.position).addScaledVector(_v.fromArray(note.sunDir).applyQuaternion(_q), 120); // sunDir: as the car sees it
      }
      if (fill) {
        kept.sky.copy(fill.color); kept.ground.copy(fill.groundColor); kept.fill = fill.intensity;
        fill.color.fromArray(note.hemi[0]); fill.groundColor.fromArray(note.hemi[1]); fill.intensity = note.hemi[2];
      }
      for (let i = 0; i < dimmed.length; i += 2) dimmed[i].intensity = 0;
      kept.env = scene.environment; kept.envIntensity = scene.environmentIntensity; kept.spin.copy(scene.environmentRotation);
      scene.environment = mirror.texture; scene.environmentIntensity = 1;
      const e = scene.environmentRotation.setFromQuaternion(_r); e.set(-e.x, -e.y, -e.z, e.order); // three.js turns it the other way
      kept.light.copy(skyLight.value); kept.radiance.copy(skyRadiance.value); kept.cube.copy(surroundingsUniforms.uCubeSet.value);
      skyLight.value.fromArray(note.skyLight); skyRadiance.value.fromArray(note.skyRadiance);
      surroundingsUniforms.uCubeSet.value.set(0, 0);
    },
    end(camera) {
      quad.visible = false;
      camera.layers.set(0);
      camera.aspect = kept.aspect; camera.fov = kept.fov;
      camera.clearViewOffset();
      if (sun) { sun.color.copy(kept.color); sun.intensity = kept.sun; sun.position.copy(kept.pos); }
      if (fill) { fill.color.copy(kept.sky); fill.groundColor.copy(kept.ground); fill.intensity = kept.fill; }
      for (let i = 0; i < dimmed.length; i += 2) dimmed[i].intensity = dimmed[i + 1];
      scene.environment = kept.env; scene.environmentIntensity = kept.envIntensity; scene.environmentRotation.copy(kept.spin);
      skyLight.value.copy(kept.light); skyRadiance.value.copy(kept.radiance); surroundingsUniforms.uCubeSet.value.copy(kept.cube);
    },
  };
}

/** Pictures one step away from a choice: the other times and weathers of this track, and the same hour on the other tracks. */
export function plateNeighbours(trackId, c, trackIds, conditionsOf) {
  const wrap = (list, v, d) => list[(list.indexOf(v) + d + list.length) % list.length];
  const keys = [];
  for (const d of [1, -1]) keys.push(plateKey(trackId, { ...c, time: wrap(TIMES, c.time, d) }), plateKey(trackId, { ...c, weather: wrap(WEATHERS, c.weather, d) }));
  for (const id of trackIds) if (id !== trackId) keys.push(plateKey(id, conditionsOf(id)));
  return keys;
}
