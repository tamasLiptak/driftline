// Roadworks, breakdowns and accidents (js/game/roadEvents.js) on screen: one instanced shape per kind of thing (workShapes.js), all with one
// material; new asphalt, wet floor and skid marks as strips on the road; pools of light under balloons and beacons. Everything is
// built and compiled before the start and only filled with places while one drives.
import * as THREE from 'three';
import { matteMaterial } from '../matte.js';
import { portSurfaces, SURFACE_GLSL } from '../port/surfaces.js';
import { roadWet } from '../road.js';
import { inTubes } from './tubeLight.js';
import { OVER } from './surfaces.js';
import { workShapes } from './workShapes.js';
import { workSheet } from './workSheet.js';

const SHOW = 1000, FINE = 55;    // m from which things are drawn; within which a cone is round
const LAMPS = 4, POOLS = 24, STRIPS = 6, ROWS = 64, COLS = 4;
const COATS = [[0.56, 0.56, 0.54], [0.04, 0.13, 0.34], [0.56, 0.56, 0.54], [0.03, 0.2, 0.13], [0.5, 0.2, 0.02], [0.3, 0.02, 0.015]];
const STRIP = { fresh: 0, milled: 1, lines: 2, soaked: 3, skid: 4, glass: 5 };
/** When a beacon flashes: two short ones, blue and red in turn. The shader and the pools of light use the same. */
const flash = (t, phase, second) => { const f = (((t * 1.5 + phase + (second ? 0.5 : 0)) % 1) + 1) % 1; return f < 0.1 || (f > 0.17 && f < 0.27) ? 1 : 0; };
const amber = (t, phase) => { const f = (((t * 1.1 - phase) % 1) + 1) % 1; return f < 0.35 ? 1 : 0; };

const AT_ROAD = {
  rough: '0.25', at: 'vec3 tAt = vTubeAt; vec2 tWay = vTubeWay;',
  vertexHead: 'attribute vec4 aRoadAt; varying vec3 vTubeAt; varying vec2 vTubeWay;', head: 'varying vec3 vTubeAt; varying vec2 vTubeWay; float tGloss = 0.12;',
};

function thingMaterial(tubes, on, time, lamps, noise, sheet) {
  const photos = portSurfaces(), m = matteMaterial({ vertexColors: true }, (s) => {
    Object.assign(s.uniforms, { uSurf: { value: photos.colour }, uSurfN: { value: photos.relief }, uNoise: { value: noise }, tSheet: { value: sheet }, uOn: on, uClock: time, uWork: { value: lamps } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute float aSkin; attribute vec4 aOwn; varying float vSkin; varying vec2 vM; varying vec3 vAt, vShape; varying vec4 vOwn; uniform float uClock;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vSkin = aSkin; vM = uv; vOwn = aOwn; vShape = position;
        // People shift their weight and breathe. aOwn: colour of the coat, phase; a red below 0 marks somebody alive.
        if (aOwn.r < 0.0) { float h = smoothstep(0.5, 1.7, position.y), t = uClock * 1.3 + aOwn.a * 40.0; transformed.x += h * 0.035 * sin(t * 0.7); transformed.z += h * 0.03 * sin(t) + (aOwn.r < -1.5 ? h * 0.09 * sin(t * 2.1) : 0.0); }
        #ifdef USE_INSTANCING
          vAt = (instanceMatrix * vec4(transformed, 1.0)).xyz;
        #else
          vAt = transformed;
        #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        uniform sampler2D uNoise, tSheet; uniform float uOn, uClock; uniform vec4 uWork[${LAMPS}]; varying float vSkin; varying vec2 vM; varying vec3 vAt, vShape; varying vec4 vOwn;
        ${SURFACE_GLSL}
        float beat(float phase, float a, float b, float c, float d) { float f = fract(uClock * 1.5 + phase); return f < a || (f > b && f < c) ? 1.0 : 0.0; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        int skin = int(vSkin + 0.5); vec3 shine = vec3(0.0), pic = texture2D(tSheet, vM).rgb, own = max(vOwn.rgb, vec3(0.0));
        vec3 sF = abs(facing(vShape)); vec2 sM = sF.y > 0.7 ? vShape.xz : vec2(sF.z > sF.x ? vShape.x : vShape.z, vShape.y); sM += vOwn.a * 3.0;
        vec4 old = surf(2, sM * 0.8), cloud = texture2D(uNoise, sM * 0.21), fleck = texture2D(uNoise, sM * 1.7); float low = smoothstep(0.9, 0.05, vShape.y), dust = smoothstep(0.35, 0.75, cloud.g * 0.6 + low * 0.5);
        if (skin == 0 || skin == 12) {
          if (skin == 12) diffuseColor.rgb = own * vColor;
          float tone = dot(old.rgb, vec3(0.3333)); diffuseColor.rgb *= mix(1.0, 0.55 + 0.45 * tone, skin == 0 ? 0.3 : 0.15) * (0.85 + 0.28 * cloud.r);
          if (skin == 0) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.07, 0.055), 0.4 * dust * smoothstep(0.45, 0.8, fleck.r) * (0.3 + 0.7 * low));
        } else if (skin == 1) diffuseColor.rgb *= (0.8 + 0.35 * cloud.r) * (1.0 - 0.35 * dust);
        else if (skin == 2) { shine = diffuseColor.rgb * uOn * 2.6; diffuseColor.rgb *= 0.6; }
        else if (skin == 3) { diffuseColor.rgb = pic * vColor * (0.72 + 0.12 * cloud.r) * 0.85; shine = pic * 0.16 * uOn; }
        else if (skin == 4) { float b = fract(uClock * 1.1 - vOwn.a) < 0.35 ? 1.0 : 0.0; shine = diffuseColor.rgb * b * 3.4; diffuseColor.rgb *= 0.55; }
        else if (skin == 5) {
          // Lamps in 19 x 10 places; three arrows that come one after the other.
          vec2 c = floor(vM), q = fract(vM) - 0.5; float u = vColor.r > 0.5 ? c.x : 18.0 - c.x, v = abs(c.y - 4.5) - 0.5, k = floor((u + v - 1.0) / 6.0), w = u + v - 1.0 - k * 6.0, step3 = mod(floor(uClock * 2.4), 4.0);
          float lit = (w > 2.5 && k >= 0.0 && k < 2.5 && v < 4.5 ? 1.0 : 0.0) * (k < step3 ? 1.0 : 0.0), px = fwidth(vM.x), dotted = mix(1.0 - smoothstep(0.3, 0.42, length(q)), 0.45, smoothstep(0.35, 0.9, px));
          diffuseColor.rgb = vec3(0.02) + vec3(0.05, 0.035, 0.012) * dotted; shine = vec3(1.0, 0.45, 0.05) * lit * dotted * 3.2;
        } else if (skin == 6 || skin == 7) { float b = beat(vOwn.a + (skin == 6 ? 0.0 : 0.5), 0.1, 0.17, 0.27, 0.0); shine = diffuseColor.rgb * b * 7.0; diffuseColor.rgb *= 0.35; }
        else if (skin == 8) diffuseColor.rgb *= 0.72 + 0.4 * fleck.g + 0.12 * sin(vShape.y * 34.0 + cloud.r * 14.0) * cloud.b;
        else if (skin == 9) diffuseColor.rgb = mix(diffuseColor.rgb * (0.7 + 0.6 * fleck.r), vec3(0.07, 0.062, 0.05), 0.45 * dust);
        else if (skin == 10) { shine = diffuseColor.rgb * 0.36 * uOn; diffuseColor.rgb *= 1.0 - 0.3 * dust; }
        else if (skin == 11) { shine = vec3(1.0, 0.94, 0.82) * uOn * (1.5 + 0.5 * smoothstep(4.95, 4.4, vShape.y)); }
        else if (skin == 13) { diffuseColor.rgb = pic * 0.5; shine = pic * 0.12 * (1.0 - uOn); }
        else if (skin == 14) { shine = diffuseColor.rgb * uOn * 1.3; diffuseColor.rgb *= 0.6; }
        else if (skin == 15) shine = diffuseColor.rgb * 3.0;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += shine;
        // Sky in glass and paint, more of it at a flat angle.
        if (skin == 0 || skin == 12 || skin == 13) { vec3 sN = inverseTransformDirection(normal, viewMatrix); float edge = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 4.0), high = smoothstep(-0.25, 0.7, reflect(normalize(vAt - cameraPosition), sN).y); totalEmissiveRadiance += uSkyLight * high * (skin == 13 ? 0.055 + 0.3 * edge : skin == 12 ? 0.018 + 0.13 * edge : 0.05 * edge); }`)
      .replace('irradiance += uSkyLight;', `{ vec3 wN = inverseTransformDirection(normal, viewMatrix);
        for (int i = 0; i < ${LAMPS}; i++) { vec3 l = uWork[i].xyz - vAt; float q = dot(l, l); irradiance += vec3(1.0, 0.93, 0.8) * uWork[i].w * max(0.1, dot(wN, l) / sqrt(q + 1e-4)) / (q + 2.0) * smoothstep(900.0, 300.0, q); } }
        irradiance += uSkyLight;`);
  }, 'works');
  return inTubes(m, tubes, { ...AT_ROAD, key: 'works', vertex: `vTubeWay = aRoadAt.zw;
      #ifdef USE_INSTANCING
        vec3 tOff = mat3(instanceMatrix) * transformed;
        vTubeAt = vec3(aRoadAt.y + dot(tOff.xz, vec2(aRoadAt.w, -aRoadAt.z)), tOff.y, aRoadAt.x + dot(tOff.xz, aRoadAt.zw));
      #endif` });
}

/** What lies on the road itself. uv: m across from its left edge and along; aKind: STRIP, width, length. */
function stripMaterial(tubes, on, lamps, noise) {
  const photos = portSurfaces(), m = matteMaterial({}, (s) => {
    Object.assign(s.uniforms, { uSurf: { value: photos.colour }, uSurfN: { value: photos.relief }, uNoise: { value: noise }, uWork: { value: lamps }, uWet: roadWet });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aKind; varying vec3 vKind; varying vec2 vM; varying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvKind = aKind; vM = uv; vAt = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D uNoise; uniform float uWet; uniform vec4 uWork[${LAMPS}]; varying vec3 vKind; varying vec2 vM; varying vec3 vAt;\n${SURFACE_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        int kind = int(vKind.x + 0.5); vec4 grit = surf(4, vM.yx * 1.9), fine = texture2D(uNoise, vM * 2.3), broad = texture2D(uNoise, vM * vec2(0.23, 0.07)); float a = 0.0; vec3 c = vec3(0.0);
        vec2 e = min(vM, vKind.yz - vM); float rim = min(e.x, e.y + 0.0) + (fine.g - 0.5) * 0.012;
        if (kind == 0) { c = vec3(0.016, 0.0155, 0.016) * (0.55 + 0.9 * grit.g) * (0.8 + 0.5 * broad.r); a = smoothstep(0.0, 0.03, rim) * 0.97; }
        else if (kind == 1) { float cut = 0.5 + 0.5 * sin(vM.x * 420.0), far = smoothstep(0.004, 0.012, fwidth(vM.x)); c = vec3(0.115, 0.108, 0.1) * mix(0.55 + 0.6 * cut, 0.85, far) * (0.7 + 0.6 * broad.g) * (0.75 + 0.5 * grit.g); c = mix(c, vec3(0.012), 1.0 - smoothstep(0.02, 0.07, rim)); a = smoothstep(0.0, 0.015, rim); }
        else if (kind == 2) { a = smoothstep(0.0, 0.012, min(e.x, e.y)) * step(fract(vM.y / 20.0), 0.4); c = vec3(0.66, 0.66, 0.63); }
        else if (kind == 3) { a = 0.62 * smoothstep(0.0, 0.5, rim + broad.g * 0.5 - 0.2); c = vec3(0.006, 0.0065, 0.007); tGloss = 2.4 * a; }
        else if (kind == 4) {
          // Two cars that braked and turned: four dark curved lines.
          float t = vM.y / vKind.z, w = vKind.y; for (int i = 0; i < 4; i++) { float f = float(i / 2), x = (0.22 + 0.3 * f) * w + (float(i & 1) - 0.5) * 1.45 * (1.0 - 0.7 * t * t) + (f > 0.5 ? -1.0 : 1.0) * w * 0.2 * t * t * t, d = abs(vM.x - x); a = max(a, (1.0 - smoothstep(0.05, 0.11, d)) * smoothstep(0.1 * f, 0.25 + 0.2 * f, t) * (0.55 + 0.4 * fine.r)); }
          a *= smoothstep(1.0, 0.97, t) * 0.85; c = vec3(0.007);
        } else { // splinters, and something that ran out
          vec2 g = vM * 7.0, id = floor(g); float r = fract(sin(dot(id, vec2(12.99, 78.23))) * 4375.5), near = smoothstep(0.55, 0.0, length((vM - 0.5 * vKind.yz) / vKind.yz)); vec2 o = fract(g) - 0.3 - 0.4 * vec2(fract(r * 7.7), fract(r * 13.3));
          float bit = step(1.0 - 0.16 * near, r) * step(length(o), 0.13 + 0.1 * fract(r * 31.0)), wet = smoothstep(0.62, 0.72, broad.r * 0.55 + near * 0.55); c = mix(vec3(0.007, 0.0075, 0.009), vec3(0.3, 0.34, 0.33), bit); a = max(bit * 0.8, wet * 0.8);
        }
        diffuseColor = vec4(c * (1.0 - 0.4 * uWet), a);`)
      .replace('irradiance += uSkyLight;', `for (int i = 0; i < ${LAMPS}; i++) { vec3 l = uWork[i].xyz - vAt; float q = dot(l, l); irradiance += vec3(1.0, 0.93, 0.8) * uWork[i].w * max(0.0, l.y / sqrt(q + 1e-4)) / (q + 2.0) * smoothstep(900.0, 300.0, q); }
        irradiance += uSkyLight;`);
  }, 'works-strip');
  inTubes(m, tubes, { ...AT_ROAD, key: 'works-strip', face: 'vec3(0.0, 1.0, 0.0)', vertex: 'vTubeWay = aRoadAt.zw; vTubeAt = vec3(aRoadAt.y, 0.0, aRoadAt.x);' });
  return Object.assign(m, OVER, { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
}

/** @param {THREE.Group} group of the traffic @param {object} o tubes: tubeUniforms(); on: 1 while headlights burn; lights: createTrafficLights(); noise; coatOf(vehicle) its paint */
export function createWorksView(group, track, { tubes, on, lights, noise, coatOf }) {
  const root = new THREE.Group(), time = { value: 0 }, lamps = Array.from({ length: LAMPS }, () => new THREE.Vector4()), sheet = workSheet(), mat = thingMaterial(tubes, on, time, lamps, noise, sheet), sets = {}, meshes = [], at = {}, up = { x: 0, y: 1, z: 0 }, L = track.length;
  root.name = 'works'; group.add(root);
  for (const [name, [g, room]] of Object.entries(workShapes())) {
    const mesh = new THREE.InstancedMesh(g, mat, room); g.setAttribute('aOwn', new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4)); g.setAttribute('aRoadAt', new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4));
    for (const a of [mesh.instanceMatrix, g.attributes.aOwn, g.attributes.aRoadAt]) a.setUsage(THREE.DynamicDrawUsage);
    mesh.name = name; mesh.frustumCulled = false; mesh.castShadow = !name.endsWith('Far'); mesh.receiveShadow = true; mesh.renderOrder = -2; mesh.count = 0; mesh.visible = false; mesh.userData.room = room; root.add(mesh); meshes.push(mesh); sets[name] = mesh;
  }

  // ---- strips on the road
  const V = STRIPS * (ROWS + 1) * (COLS + 1), sg = new THREE.BufferGeometry(), arr = (n) => new THREE.BufferAttribute(new Float32Array(V * n), n).setUsage(THREE.DynamicDrawUsage), idx = [];
  for (const [name, n] of [['position', 3], ['normal', 3], ['uv', 2], ['aKind', 3], ['aRoadAt', 4]]) sg.setAttribute(name, arr(n));
  for (let s = 0; s < STRIPS; s++) for (let i = 0; i < ROWS; i++) for (let j = 0; j < COLS; j++) { const a = (s * (ROWS + 1) + i) * (COLS + 1) + j, b = a + COLS + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  sg.setIndex(idx); sg.setDrawRange(0, 0);
  const strips = new THREE.Mesh(sg, stripMaterial(tubes, on, lamps, noise)); strips.frustumCulled = false; strips.receiveShadow = true; strips.renderOrder = 2; root.add(strips);
  function lay(list) {
    let n = 0; const { position: P, normal: N, uv: U, aKind: A, aRoadAt: R } = sg.attributes;
    for (const e of list) for (const o of e.strips) {
      if (n >= STRIPS) break;
      const left = Math.max(o.a, o.b), wide = Math.abs(o.a - o.b), long = o.s1 - o.s0;
      for (let i = 0; i <= ROWS; i++) { const along = long * i / ROWS, p = track.pointAt(((o.s0 + along) % L + L) % L, at); for (let j = 0; j <= COLS; j++) { const k = (n * (ROWS + 1) + i) * (COLS + 1) + j, l = left - wide * j / COLS, x = p.x + p.nx * l, z = p.z + p.nz * l; P.setXYZ(k, x, track.heightAt(x, z) + 0.012, z); N.setXYZ(k, 0, 1, 0); U.setXY(k, wide * j / COLS, along); A.setXYZ(k, STRIP[o.kind], wide, long); R.setXYZW(k, o.s0 + along, l, p.tx, p.tz); } }
      n++;
    }
    sg.setDrawRange(0, n * ROWS * COLS * 6); strips.visible = n > 0; for (const a of [P, N, U, A, R]) a.needsUpdate = true;
  }

  // ---- light on the road under lamps that stand here
  const disc = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), glow = new THREE.InstancedBufferAttribute(new Float32Array(POOLS * 4), 4).setUsage(THREE.DynamicDrawUsage); disc.setAttribute('aGlow', glow);
  const poolMat = new THREE.ShaderMaterial({
    name: 'works pool', fog: true, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    vertexShader: /* glsl */`
      #include <fog_pars_vertex>
      attribute vec4 aGlow; varying vec2 vP; varying vec4 vGlow;
      void main() { vP = position.xz; vGlow = aGlow; vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position.x * aGlow.w, 0.03, position.z * aGlow.w, 1.0); gl_Position = projectionMatrix * mvPosition; gl_Position.z -= 0.0012 * gl_Position.w;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <common>
      #include <fog_pars_fragment>
      varying vec2 vP; varying vec4 vGlow;
      void main() { float r = length(vP), k = max(0.0, 1.0 - r), seen = 1.0 - smoothstep(fogNear, fogFar, vFogDepth); gl_FragColor = vec4(vGlow.rgb * k * k / (1.0 + 7.0 * r * r) * seen, 1.0); }`,
  });
  const pools = new THREE.InstancedMesh(disc, poolMat, POOLS); pools.instanceMatrix.setUsage(THREE.DynamicDrawUsage); pools.frustumCulled = false; pools.renderOrder = 1; /* below the strips, which are lit by uWork */ root.add(pools);

  const m4 = new THREE.Matrix4(); let laid = '', wells = 0;
  /** One thing: up (u), heading, place. */
  function put(name, x, y, z, yaw, u, s, l, r, g, b, phase) {
    const mesh = sets[name], i = mesh.count; if (i >= mesh.userData.room) return;
    let fx = Math.sin(yaw), fy = 0, fz = Math.cos(yaw), d = fx * u.x + fz * u.z; fx -= u.x * d; fy -= u.y * d; fz -= u.z * d; let n = Math.hypot(fx, fy, fz);
    if (n < 0.05) { fx = -u.y * Math.sin(yaw); fy = 1; fz = -u.y * Math.cos(yaw); d = fx * u.x + fy * u.y + fz * u.z; fx -= u.x * d; fy -= u.y * d; fz -= u.z * d; n = Math.hypot(fx, fy, fz) || 1; }
    fx /= n; fy /= n; fz /= n;
    m4.set(u.y * fz - u.z * fy, u.x, fx, x, u.z * fx - u.x * fz, u.y, fy, y, u.x * fy - u.y * fx, u.z, fz, z, 0, 0, 0, 1); mesh.setMatrixAt(i, m4);
    mesh.geometry.attributes.aOwn.setXYZW(i, r, g, b, phase); mesh.geometry.attributes.aRoadAt.setXYZW(i, s, l, at.tx, at.tz); mesh.count = i + 1;
  }
  function pool(x, z, r, g, b, wide) {
    if (wells >= POOLS) return; const n = track.normalAt(x, z, up), e = pools.instanceMatrix.array, k = wells * 16, y = track.heightAt(x, z);
    e.fill(0, k, k + 16); e[k] = 1; e[k + 1] = -n.x / n.y; e[k + 5] = 1; e[k + 10] = 1; e[k + 9] = -n.z / n.y; e[k + 12] = x; e[k + 13] = y; e[k + 14] = z; e[k + 15] = 1; glow.setXYZW(wells, r, g, b, wide); wells++;
  }
  const FLAT = { x: 0, y: 1, z: 0 }, near = [];

  return {
    root,
    /** Beacon close to the player, for the light on road and walls (expressway.js): { s, l, y, color [r, g, b] } or null. */
    beacon: null,
    /** Once per frame between lights.begin() and lights.end(). @param {object|null} works createRoadEvents() @param {{x, y, z}} eye */
    update(dt, works, eye) {
      time.value = (time.value + dt) % 600; const t = time.value; wells = 0; near.length = 0; this.beacon = null;
      for (const m of meshes) m.count = 0;
      const key = works ? works.list.map((e) => e.id).join() : ''; if (key !== laid) { laid = key; lay(works?.list ?? []); }
      if (works) for (const e of works.list) {
        if (e.rel > SHOW + 450) continue; // rel: its far end; the first boards stand that much nearer
        for (let i = 0; i < e.things.length; i++) {
          const o = e.things[i], dx = o.x - eye.x, dz = o.z - eye.z, d2 = dx * dx + dz * dz; if (d2 > SHOW * SHOW) continue;
          track.pointAt(o.s, at); const s = o.s + (o.x - at.x) * at.tx + (o.z - at.z) * at.tz, l = (o.x - at.x) * at.nx + (o.z - at.z) * at.nz, far = d2 > FINE * FINE && (o.model === 'cone' || o.model === 'post');
          // Lamps along a line of cones flash one after the other.
          const phase = o.kind === 'post' ? (o.s / 60) % 1 : o.phase; put(far ? `${o.model}Far` : o.model, o.x, o.y, o.z, o.yaw, tilt(o), s, l, 1, 1, 1, phase);
          if (o.model === 'post' && amber(t, phase)) lights.spark(o.x + o.ux * 0.97, o.y + o.uy * 0.97, o.z + o.uz * 0.97, 0.42, 1, 0.42, 0.04);
          else if (o.model === 'flare') { const f = 0.8 + 0.2 * Math.sin(t * 31 + o.phase * 40); lights.spark(o.x, o.y + 0.08, o.z, 0.7, 1.3 * f, 0.16 * f, 0.1 * f); if (on.value > 0) pool(o.x, o.z, 0.2 * f, 0.012 * f, 0.006 * f, 3.2); }
          else if (o.kind === 'sign' && o.uy > 0.9 && amber(t, phase)) for (const f of [-0.76, 0.76]) lights.spark(o.x + Math.cos(o.yaw) * f, o.y + 3.4, o.z - Math.sin(o.yaw) * f, 0.75, 1, 0.42, 0.04);
        }
        for (const o of e.people) { const dx = o.x - eye.x, dz = o.z - eye.z; if (dx * dx + dz * dz > 350 * 350) continue; track.pointAt(o.s, at); put(`${o.pose}-${o.wear}`, o.x, o.y, o.z, o.yaw, FLAT, o.s, o.l, o.pose === 'shovel' ? -2 : -1, 0, 0, o.phase); }
        if (on.value > 0) for (const b of e.balloons) { const d = Math.hypot(b.x - eye.x, b.z - eye.z); lights.spark(b.x, b.y, b.z, 2.6, 0.9, 0.84, 0.72); if (d < 450) { near.push([d, b]); track.pointAt(b.s, at); pool(b.x - at.nx * Math.sign(b.l) * 1.2, b.z - at.nz * Math.sign(b.l) * 1.2, 0.3, 0.278, 0.235, 15); } }
      }
      if (works) for (const o of works.bodies) {
        const dx = o.x - eye.x, dz = o.z - eye.z, d2 = dx * dx + dz * dz; if (d2 > SHOW * SHOW) continue;
        const c = o.look in COLORED ? COATS[Math.floor(o.paint * 47) % COATS.length] : coatOf(o), name = o.look === 'guard' ? `guard${o.arrow}` : o.look === 'police' ? `police-${o.kind}` : o.look === 'broken' ? (o.bonnet ? `bonnet-${o.kind}` : '') : o.look === 'crash' ? (o.bent && o.kind !== 'van' ? `bent-${o.kind}` : '') : o.look;
        track.pointAt(o.s, at); const n = track.normalAt(o.x, o.z, up); if (name && sets[name]) put(name, o.x, o.y, o.z, o.yaw, n, o.s + (o.x - at.x) * at.tx + (o.z - at.z) * at.tz, (o.x - at.x) * at.nx + (o.z - at.z) * at.nz, c[0] ?? c.r, c[1] ?? c.g, c[2] ?? c.b, o.phase);
        const fx = Math.sin(o.yaw), fz = Math.cos(o.yaw), spark = (x, y, z, size, r, g, b) => lights.spark(o.x + fz * x + fx * z, o.y + y, o.z - fx * x + fz * z, size, r, g, b);
        const bar = BARS[name]; if (bar && !bar.alarm && amber(t, o.phase)) { for (const f of [-1, 1]) spark(f * 0.4, bar.y, bar.z, 0.9, 1, 0.42, 0.04); if (on.value > 0 && d2 < 250 * 250) pool(o.x, o.z, 0.075, 0.032, 0.004, 9); }
        if (o.look === 'guard') { const n3 = Math.floor(t * 2.4) % 4; if (n3) spark((o.arrow === 'Right' ? -1 : 1) * (n3 - 2) * 0.62, 2.5, -1.95, 1.9, 0.45 * n3 / 2, 0.2 * n3 / 2, 0.02); }
        if (bar?.alarm) {
          const blue = flash(t, o.phase, false), red = flash(t, o.phase, true);
          for (const f of [-1, 1]) { if (blue) spark(f * 0.32, bar.y, bar.z, 1.9, 0.12, 0.3, 2.2); if (red) spark(f * 0.32, bar.y, bar.z + 0.2, 1.7, 2.1, 0.06, 0.05); }
          const k = on.value > 0 ? 1 : 0.12; if ((blue || red) && d2 < 400 * 400) { if (blue) pool(o.x, o.z, 0.014 * k, 0.04 * k, 0.32 * k, 17); else pool(o.x, o.z, 0.2 * k, 0.008 * k, 0.007 * k, 15); }
          if (o.look === 'police' && d2 < 160 * 160 && (blue || red) && on.value > 0) { this.beacon ??= BEACON; BEACON.s = o.s; BEACON.l = o.lat; BEACON.y = bar.y; BEACON.color[0] = red ? 46 : 2; BEACON.color[1] = red ? 1 : 7; BEACON.color[2] = blue ? 60 : 1; }
        }
      }
      near.sort((a, b) => a[0] - b[0]); for (let i = 0; i < LAMPS; i++) { const b = near[i]?.[1]; if (b) lamps[i].set(b.x, b.y, b.z, 46); else lamps[i].w = 0; }
      for (const m of meshes) { m.visible = m.count > 0; if (!m.count) continue; for (const a of [m.instanceMatrix, m.geometry.attributes.aOwn, m.geometry.attributes.aRoadAt]) { a.clearUpdateRanges(); a.addUpdateRange(0, m.count * a.itemSize); a.needsUpdate = true; } }
      pools.count = wells; pools.visible = wells > 0; if (wells) { glow.needsUpdate = true; pools.instanceMatrix.needsUpdate = true; }
    },
    dispose() { root.removeFromParent(); mat.dispose(); sheet.dispose(); sg.dispose(); strips.material.dispose(); disc.dispose(); poolMat.dispose(); pools.dispose(); for (const m of meshes) { m.geometry.dispose(); m.dispose(); } },
  };
}
const LEAN = { x: 0, y: 1, z: 0 }, tilt = (o) => { LEAN.x = o.ux; LEAN.y = o.uy; LEAN.z = o.uz; return LEAN; }, BEACON = { s: 0, l: 0, y: 1.6, color: [0, 0, 0] };
/** Looks that wear one of COATS. */
const COLORED = { tipper: 1, lift: 1, tow: 1, generator: 1 };
/** Lamps on the roof: height, along. */
const BARS = { guardRight: { y: 2.62, z: 3.3 }, guardLeft: { y: 2.62, z: 3.3 }, tipper: { y: 2.84, z: 3 }, lift: { y: 2.62, z: 2.9 }, painter: { y: 2.42, z: 2.4 }, washer: { y: 2.72, z: 3.2 }, tow: { y: 2.62, z: 3.4 }, 'police-saloon': { y: 1.56, z: -0.5, alarm: true }, 'police-tall': { y: 1.86, z: -0.5, alarm: true }, ambulance: { y: 2.42, z: 1, alarm: true } };
