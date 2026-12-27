// How the mountains look: pale limestone in tilted layers, scree below the walls, grass and dwarf pine above the forest, snow left in the
// gullies; light that the crests get long before and after the valleys; and the firs of the forest. Shape: range.js.
import * as THREE from 'three';
import { passGroundMaterial } from '../ground.js';
import { matteMaterial } from '../matte.js';
import { ALPINE_GLSL, alpsUniforms } from './alpsSurfaces.js';
import { photo } from '../photos.js';
import { noise2, seeded, smooth } from '../noise.js';
import { lampLit } from './streetLamps.js';

/** m: up to here the forest is closed, at a place; above it thins out. */
export const treeLine = (x, z) => 560 + 110 * (noise2(x * 0.0046, z * 0.0046, 0, 121) - 0.5) + 50 * (noise2(x * 0.019, z * 0.019, 0, 123) - 0.5);
/** 0..1: how closed the forest stands in the mountains at the height y on a slope (rise per m), `flow` of water there: none on walls, in gullies, at the top. */
export const belt = (x, z, y, slope, flow) => { const line = treeLine(x, z); return smooth(line + 24, line - 30, y) * smooth(1.75 - 0.4 * smooth(260, 460, y), 1.35 - 0.35 * smooth(260, 460, y), slope + 0.35 * (noise2(x * 0.024, z * 0.024, 0, 125) - 0.5)) * smooth(0.75, 0.45, flow * smooth(line - 230, line - 60, y)); };

/** Shares the light of the day among the slopes. x: hour, y: 1 while the sun shines (0: the moon). */
export const sunHour = { value: new THREE.Vector2(12, 1) };
// Up on the mountains the air is thin: in clear weather they stay visible like the ranges behind them (mountain.js), where the fog down at the road has long closed.
const THIN = THREE.ShaderChunk.fog_fragment.replace('float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );', `$&
    { float thin = smoothstep(25.0, 170.0, vHaze.y + vHaze.w) * smoothstep(700.0, 1250.0, fogFar); fogFactor = mix(fogFactor, min(fogFactor, 1.0 - exp(-vFogDepth / 5200.0)), thin); }`);
if (!THIN.includes('float thin')) throw new Error('alps.js: the fog was not found');
/** A lit material whose mesh has aDay: the hours from and to which the sun reaches a place over the crests around. */
export function shaded(m, key) {
  const before = m.onBeforeCompile, name = m.customProgramCacheKey;
  m.onBeforeCompile = function (s, r) {
    before.call(this, s, r); s.uniforms.uSunHour = sunHour;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aDay; varying vec2 vDay;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDay = aDay;');
    if (!s.fragmentShader.includes('#include <lights_fragment_begin>')) s.fragmentShader = s.fragmentShader.replace('directLight.color *= sunLit;', 'directLight.color *= sunLit * sunOver;');
    else s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('directLight.color *= sunLit;', 'directLight.color *= sunLit * sunOver;'));
    s.fragmentShader = s.fragmentShader.replace('#include <fog_fragment>', THIN);
    if (!s.fragmentShader.includes('sunOver')) throw new Error('alps.js: the light of the sun was not found');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vDay; uniform vec2 uSunHour;').replace('void main() {', 'void main() {\nfloat sunOver = mix(1.0, smoothstep(vDay.x - 0.09, vDay.x + 0.09, uSunHour.x) * smoothstep(vDay.y + 0.09, vDay.y - 0.09, uSunHour.x), uSunHour.y);');
  };
  m.customProgramCacheKey = function () { return `${name.call(this)}|${key}`; };
  return m;
}

/**
 * The ground of the whole expressway: that of a pass by the coast, and the surfaces of the mountains (alpsSurfaces.js) south of FROM.
 * fine: false reads each photo in one size only. aAlp = (share of the carved mountains, water, broken up into rock, forest).
 */
export function alpineGround(tex, map, fine = true) {
  const m = passGroundMaterial(tex), before = m.onBeforeCompile, name = m.customProgramCacheKey;
  m.onBeforeCompile = function (s, r) {
    before.call(this, s, r); Object.assign(s.uniforms, alpsUniforms());
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aAlp; varying vec4 vAlp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAlp = aAlp;');
    const start = 'skyShare = 1.0;', place = 'diffuseColor.rgb *= c;'; if (!s.fragmentShader.includes(place) || !s.fragmentShader.includes(start)) throw new Error('alps.js: the colour of the ground was not found');
    s.fragmentShader = s.fragmentShader.replace('void main() {', `varying vec4 vAlp;\n${fine ? '#define ALPS_FINE\n' : ''}${ALPINE_GLSL}\nvoid main() {`).replace(start, `${start}\nfloat alpine = max(smoothstep(${FROM[0]}.0, ${FROM[1]}.0, vWPos.z), smoothstep(0.0, 0.5, vAlp.x)); if (alpine < 1.0) {`).replace(place, /* glsl */`}
        if (alpine > 0.0) { vec3 bent; float open; vec3 a = alpineSurface(vWPos, normalize(vWNrm), vAlp.x, vAlp.w, vCover.x, vGround.x, uWet, vAlp.z, bent, open); if (alpine < 1.0) { c = mix(c, a, alpine); stoneN = normalize(mix(stoneN, bent, alpine)); skyShare = mix(skyShare, open, alpine); } else { c = a; stoneN = bent; skyShare = open; } }
        ${place}`);
  };
  m.customProgramCacheKey = function () { return `${name.call(this)}|alps${fine ? '' : '-plain'}`; };
  return shaded(lampLit(m, map), 'day');
}
/** m: from the first z on the surfaces of the mountains begin, from the second on they are all there is. */
const FROM = [1450, 1700];

// ---- the far forest

/** The trees of textures/firs.webp from the left (dev/conifers.mjs), 10 m wide and 20 m high each. */
export const FAR = [{ species: 'fir', shape: 0 }, { species: 'fir', shape: 1 }, { species: 'fir', shape: 2 }, { species: 'pine', shape: 0 }];

/** Pictures of whole trees that turn toward the eye, lit like round bodies. aFir: place, aLook: height (m), which picture, tone, red; aDay. */
function firMaterial(map) {
  const picture = photo('firs', { standIn: () => { const c = document.createElement('canvas'); c.width = 8; c.height = 8; const g = c.getContext('2d'); g.fillStyle = '#26331c'; g.fillRect(0, 0, 8, 4); g.fillStyle = '#f80'; for (let i = 0; i < 8; i += 2) g.fillRect(i + 0.5, 4, 1, 4); return c; } });
  const m = matteMaterial({ alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide }, (s) => {
    s.uniforms.uFirs = { value: picture };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aFir; attribute vec4 aLook; varying vec2 vPic; varying vec4 vOwn; varying vec3 vSide; varying vec3 vFront;')
      .replace('#include <beginnormal_vertex>', `vec3 to = cameraPosition - aFir - vec3(0.0, aLook.x * 0.5, 0.0); vec2 flat2 = normalize(to.xz + 1e-4); vSide = vec3(flat2.y, 0.0, -flat2.x); vFront = vec3(flat2.x, 0.0, flat2.y);
        vec3 objectNormal = vFront;`)
      // Seen from above it leans back a little, so that it does not turn into a line.
      .replace('#include <begin_vertex>', `float above = clamp(to.y / max(1.0, length(to)), 0.0, 1.0), k = aLook.x / 20.0, turned = fract(aLook.w * 7.0) < 0.5 ? -1.0 : 1.0;
        vec3 transformed = aFir + vSide * position.x * 10.0 * k * (1.0 + 0.2 * above) + vec3(0.0, position.y * 20.0 * k * (1.0 - 0.25 * above), 0.0) - vFront * position.y * 20.0 * k * 0.55 * above;
        vPic = vec2((aLook.y + 0.5 + position.x * turned) * 0.25, 0.5 + position.y * 0.5); vOwn = vec4(position.x * 2.0, position.y, aLook.zw);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uFirs; varying vec2 vPic; varying vec4 vOwn; varying vec3 vSide; varying vec3 vFront;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 needles = texture2D(uFirs, vPic).rgb, body = texture2D(uFirs, vPic - vec2(0.0, 0.5)).rgb; vec2 px = vec2(1024.0) * vec2(length(dFdx(vPic)), length(dFdy(vPic))); float level = clamp(log2(max(max(px.x, px.y), 1.0)), 0.0, 6.0);
        diffuseColor.a = body.r * (1.0 + 0.22 * level); needles = pow(needles, vec3(2.2)); float shut = 0.5 + 0.95 * body.g; shut *= 0.45 + 0.55 * smoothstep(0.0, 0.55, vOwn.y);
        diffuseColor.rgb = needles * mix(vec3(0.95, 1.12, 0.98), vec3(1.5, 1.32, 0.8), vOwn.w * vOwn.w) * 1.18 * vOwn.z * shut;`)
      .replace('#include <normal_fragment_begin>', `vec3 normal = normalize((viewMatrix * vec4(vSide * vOwn.x * 1.5 + vFront * (0.35 + 1.1 * (body.b - 0.4)) + vec3(0.0, 0.62, 0.0), 0.0)).xyz); vec3 nonPerturbedNormal = normal;`);
  }, 'expressway-firs');
  return shaded(lampLit(m, map), 'day');
}

/**
 * The forest of the mountains beyond the grown trees beside the roads: firs one by one, closed on the slopes, single ones on ledges and at
 * the edge above. Farther from the roads they stand wider and are a little larger. One draw per cell; the trees of a cell in random order,
 * so that a far cell draws only a share of them.
 * @param {THREE.Group} root @param {object} land createLand() @param {{ share: number, map, clear(x, z, e): boolean, box }} o
 */
export function createFirs(root, land, { share, map, clear, box }) {
  const { range } = land; if (!range) return { update() {}, dispose() {}, count: 0 };
  const CELL = 520, cells = new Map(), rnd = seeded(733); let count = 0;
  const STEP = 7.4 / Math.sqrt(share), nx = Math.ceil((box.maxX - box.minX) / STEP), nz = Math.ceil((box.maxZ - box.minZ) / STEP);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = box.minX + (i + rnd()) * STEP, z = box.minZ + (j + rnd()) * STEP, r = rnd(), r2 = rnd(), r3 = rnd(), r4 = rnd(), e = land.routeNear(x, z); if (e < 118) continue;
    const wide = 1 / (1 + Math.max(0, e - 260) / 420); if (r > wide) continue; if (land.alp(x, z) < 0.3 && z < 1900) continue;
    const y = land.heightAt(x, z); if (y < 4) continue; const slope = Math.hypot(land.heightAt(x + 6, z) - y, land.heightAt(x, z + 6) - y) / 6; if (slope > 1.45) continue;
    const c = belt(x, z, y, slope, range.flow(x, z)), line = treeLine(x, z), alone = y < line + 110 && slope < 1.05 && r2 < 0.55 * smooth(0.56, 0.7, noise2(x * 0.016, z * 0.016, 0, 861)) * smooth(line + 110, line + 20, y); if (r2 > c * 1.25 - 0.08 && !alone) continue; if (!clear(x, z, e)) continue;
    const old = noise2(x * 0.017, z * 0.017, 0, 863), high = (9 + 9 * r3 + 5 * old) * (1 - 0.45 * smooth(line - 90, line + 90, y)) * (1 + 0.25 * (1 - wide)), key = Math.floor(x / CELL) * 1000 + Math.floor(z / CELL);
    if (!cells.has(key)) cells.set(key, []); const [a, b] = range.sun(x, z);
    cells.get(key).push([x, y - 0.4 - 1.2 * slope, z, high, r4 < 0.1 ? 3 : Math.floor(r3 * 91) % 3, 0.7 + 0.55 * noise2(x * 0.06, z * 0.06, 0, 865) * (0.7 + 0.6 * r4), r4, a, b, r]); count++;
  }
  const mat = firMaterial(map), quad = new THREE.BufferGeometry(), list = []; quad.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3)); quad.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); quad.setIndex([0, 1, 2, 0, 2, 3]);
  for (const trees of cells.values()) {
    trees.sort((p, q) => p[9] - q[9]); // in no order over the cell
    const g = new THREE.InstancedBufferGeometry(); g.index = quad.index; g.setAttribute('position', quad.attributes.position); g.setAttribute('normal', quad.attributes.normal); g.instanceCount = trees.length;
    const box3 = new THREE.Box3(), v = new THREE.Vector3(); for (const t of trees) { box3.expandByPoint(v.set(t[0], t[1], t[2])); box3.expandByPoint(v.set(t[0], t[1] + t[3], t[2])); }
    for (const [name, size, from] of [['aFir', 3, 0], ['aLook', 4, 3], ['aDay', 2, 7]]) g.setAttribute(name, new THREE.InstancedBufferAttribute(Float32Array.from(trees.flatMap((t) => t.slice(from, from + size))), size));
    g.boundingBox = box3; g.boundingSphere = box3.getBoundingSphere(new THREE.Sphere()); g.boundingSphere.radius += 8;
    const mesh = new THREE.Mesh(g, mat); mesh.name = 'firs'; mesh.renderOrder = 2; mesh.receiveShadow = false; root.add(mesh); list.push({ mesh, x: g.boundingSphere.center.x, z: g.boundingSphere.center.z, n: trees.length });
  }
  return {
    count,
    update(focus) { const all = 900 + 1.2 * Math.max(0, focus.y - 60); for (let i = 0; i < list.length; i++) { const o = list[i], dx = o.x - focus.x, dz = o.z - focus.z, d = Math.sqrt(dx * dx + dz * dz); o.mesh.visible = d < 3400; o.mesh.geometry.instanceCount = Math.ceil(o.n * (d < all ? 1 : Math.max(0.45, 1 - (d - all) / 2200))); } },
    dispose() { for (const { mesh } of list) { mesh.removeFromParent(); mesh.geometry.dispose(); } quad.dispose(); mat.dispose(); },
  };
}
