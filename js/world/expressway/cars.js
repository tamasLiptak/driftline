// The vehicles of the expressway on screen: one instanced shape per kind, near and far (carShapes.js), for the traffic
// (js/game/traffic.js) and for the other carriageway (oncoming.js). Paint, brake lights and hazard lights per vehicle; its lamps
// also shine as soft points (trafficLights.js).
import * as THREE from 'three';
import { inTubes } from './tubeLight.js';
import { OTHER_SIDE } from './oncoming.js';
import { carSheet, TURN } from './carSheet.js';
import { trafficShapes } from './carShapes.js';
import { createTrafficLights } from './trafficLights.js';
import { createWorksView } from './works.js';

const NEAR = 75;                 // m within which a vehicle shows wheels and small parts
const ROOM = 128;                // vehicles per shape
const PAINTS = [[0.62, 0.62, 0.6], [0.6, 0.6, 0.58], [0.3, 0.31, 0.32], [0.3, 0.31, 0.32], [0.09, 0.095, 0.1], [0.018, 0.018, 0.02], [0.02, 0.02, 0.022], [0.3, 0.018, 0.014],
  [0.02, 0.05, 0.2], [0.05, 0.11, 0.17], [0.34, 0.29, 0.2], [0.03, 0.1, 0.07]].map((c) => new THREE.Color(...c));
/** Vans, buses and lorries come in light colours. */
const WORK = [[0.62, 0.62, 0.6], [0.6, 0.6, 0.58], [0.5, 0.52, 0.5], [0.34, 0.37, 0.4]].map((c) => new THREE.Color(...c));

function material(on, tubes, sheet) {
  const m = new THREE.MeshStandardMaterial({ map: sheet.colour, roughness: 0.5, metalness: 0 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uOn = on; s.uniforms.uKinds = { value: sheet.kinds };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 aWheel, aLight; varying vec3 vLight, vPaint; varying float vTurn;
        #ifndef USE_ROAD_AT
          attribute vec4 aRoadAt;
        #endif
        // A wheel rolls by the way the vehicle has come along the road.
        vec3 roll(vec3 p, float lift) {
          #ifdef USE_INSTANCING
            if (aWheel.y > 0.0) {
              float a = aRoadAt.x / aWheel.y * sign(dot(instanceMatrix[2].xz, aRoadAt.zw)), c = cos(a), n = sin(a); vec2 q = p.yz - vec2(aWheel.y, aWheel.x) * lift;
              p.yz = vec2(q.x * c - q.y * n, q.x * n + q.y * c) + vec2(aWheel.y, aWheel.x) * lift;
            }
          #endif
          return p;
        }`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = roll(objectNormal, 0.0);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = roll(transformed, 1.0);')
      .replace('#include <color_vertex>', `#include <color_vertex>
        vLight = aLight; vPaint = vec3(1.0); vTurn = aWheel.z > 0.0 ? max(0.0, aLight.z) : 0.0;
        #ifdef USE_INSTANCING_COLOR
          vPaint = instanceColor.rgb; vColor.rgb = vec3(1.0);
        #endif`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uOn; uniform sampler2D uKinds; varying vec3 vLight, vPaint; varying float vTurn;')
      .replace('#include <map_fragment>', `
        vec4 sheet = texture2D(map, vMapUv), turned = texture2D(map, vMapUv + vec2(${TURN.toFixed(6)}, 0.0)); vec3 kind = texture2D(uKinds, vMapUv).rgb;
        sheet.rgb = mix(sheet.rgb, turned.rgb, vTurn);
        float paint = smoothstep(0.0, 0.4, kind.r), glass = smoothstep(0.3, 0.8, min(kind.g, kind.b)); kind = vec3(kind.r, max(0.0, kind.g - kind.b), max(0.0, kind.b - kind.g));
        diffuseColor.rgb *= sheet.rgb * mix(vec3(1.0), vPaint, paint);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(0.55, 0.2, paint), 0.06, max(glass, max(kind.g, kind.b) * 0.8));')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor = max(material.specularColor, vec3(0.13 * glass + 0.075 * paint));')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float burn = vLight.z < -0.5 ? 0.0 : uOn;
        vec3 blink = vec3(3.2, 1.1, 0.06) * vLight.y;
        totalEmissiveRadiance += kind.g * (vec3(0.75, 0.012, 0.008) * burn + vec3(2.6, 0.05, 0.03) * vLight.x + blink) + kind.b * (vec3(3.4, 3.2, 2.8) * burn + blink * 0.6);`);
  };
  m.customProgramCacheKey = () => 'driftline-traffic';
  // aRoadAt: place of the vehicle along and beside the road, and the way of the road there.
  return tubes ? inTubes(m, tubes, {
    key: 'car', at: 'vec3 tAt = vTubeAt; vec2 tWay = vTubeWay;', rough: '(roughnessFactor * roughnessFactor * 0.5)',
    vertexHead: '#define USE_ROAD_AT\nattribute vec4 aRoadAt; varying vec3 vTubeAt; varying vec2 vTubeWay;', head: 'varying vec3 vTubeAt; varying vec2 vTubeWay;',
    vertex: `vTubeWay = aRoadAt.zw;
      #ifdef USE_INSTANCING
        vec3 tOff = mat3(instanceMatrix) * transformed;
        vTubeAt = vec3(aRoadAt.y + dot(tOff.xz, vec2(aRoadAt.w, -aRoadAt.z)), tOff.y, aRoadAt.x + dot(tOff.xz, aRoadAt.zw));
      #endif`,
  }) : m;
}

/** Paint of a vehicle. */
const coatOf = (o) => { const coats = o.kind === 'van' || o.kind === 'bus' || o.kind === 'truck' ? WORK : PAINTS; return coats[Math.floor(o.paint * 97) % coats.length]; };

/**
 * @param {THREE.Scene} scene
 * @param {object} track contract Track
 * @param {object|null} [tubes] tubeUniforms() of tubeLight.js, when the track has tunnels
 * @param {THREE.Texture|null} [noise] the world's noise: with it roadworks and accidents are drawn too (works.js)
 */
export function createTrafficView(scene, track, tubes = null, noise = null) {
  const group = new THREE.Group(), on = { value: 0 }, sheet = carSheet(), mat = material(on, tubes, sheet), lights = createTrafficLights(group), sets = {}, meshes = [];
  group.name = 'traffic';
  const works = tubes && noise ? createWorksView(group, track, { tubes, on, lights, noise, coatOf }) : null;
  for (const [kind, list] of Object.entries(trafficShapes())) sets[kind] = list.map(([near, far]) => [near, far].map((g, k) => {
    if (!g) return null;
    const mesh = new THREE.InstancedMesh(g, mat, ROOM), light = new THREE.InstancedBufferAttribute(new Float32Array(ROOM * 3), 3);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(ROOM * 3).fill(1), 3);
    g.setAttribute('aLight', light); g.setAttribute('aRoadAt', new THREE.InstancedBufferAttribute(new Float32Array(ROOM * 4), 4));
    for (const a of [mesh.instanceMatrix, mesh.instanceColor, light, g.attributes.aRoadAt]) a.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false; mesh.castShadow = k === 0; mesh.receiveShadow = true; mesh.renderOrder = -2; mesh.count = 0; mesh.visible = false;
    group.add(mesh); meshes.push(mesh);
    return mesh;
  }));
  scene.add(group);

  // The sky in the paint stays as bright as it is outside: tubeLight.js takes it away inside.
  mat.envMap = scene.environment; mat.envMapIntensity = scene.environmentIntensity;
  const m4 = new THREE.Matrix4(), up = { x: 0, y: 1, z: 0 }, at = {};
  let time = 0;

  function put(o, back, eye, blink) {
    const set = sets[o.kind], pair = set[Math.floor(o.paint * 7.99) % set.length];
    const x = o.x - (o.vel?.x ?? 0) * back, z = o.z - (o.vel?.z ?? 0) * back;
    const dx = x - eye.x, dz = z - eye.z, d2 = dx * dx + dz * dz;
    const mesh = pair[1] && d2 > NEAR * NEAR ? pair[1] : pair[0], i = mesh.count;
    if (i >= ROOM) return;
    // Forward along its heading and the slope, up from the road.
    const n = d2 < 200 * 200 ? track.normalAt(o.x, o.z, up) : up, yaw = o.yaw - (o.yawRate ?? 0) * back;
    if (d2 >= 200 * 200) { up.x = up.z = 0; up.y = 1; }
    const sx = Math.sin(yaw), cz = Math.cos(yaw), fy = -(n.x * sx + n.z * cz) / n.y, l = 1 / Math.sqrt(1 + fy * fy), fx = sx * l, fh = fy * l, fz = cz * l;
    const rx = n.y * fz - n.z * fh, ry = n.z * fx - n.x * fz, rz = n.x * fh - n.y * fx;
    m4.set(rx, n.x, fx, x, ry, n.y, fh, o.y, rz, n.z, fz, z, 0, 0, 0, 1);
    mesh.setMatrixAt(i, m4);
    const v = Math.hypot(o.vel?.x ?? 0, o.vel?.z ?? 0);
    mesh.setColorAt(i, coatOf(o));
    mesh.geometry.attributes.aLight.setXYZ(i, o.braking ? 1 : 0, o.hazard ? blink : 0, o.dark ? -1 : Math.min(1, v / 12));
    if (!o.dark && (on.value > 0 || o.braking || o.hazard)) lights.put(o, m4.elements, eye, d2, on.value, o.hazard ? blink : 0);
    const p = track.pointAt(o.s, at);
    mesh.geometry.attributes.aRoadAt.setXYZW(i, o.s + (x - p.x) * p.tx + (z - p.z) * p.tz, ((x - p.x) * p.nx + (z - p.z) * p.nz + OTHER_SIDE * 1.5) % OTHER_SIDE - OTHER_SIDE / 2, p.tx, p.tz);
    mesh.count = i + 1;
  }

  return {
    group,
    /** Rear and head lights on. */
    setHeadlights(lit) { on.value = lit ? 1 : 0; },
    /**
     * Once per frame.
     * @param {number} dt
     * @param {{x, z}} eye where the near shapes are needed
     * @param {object[][]} lists vehicles: { kind, paint 0..1, x, y, z, yaw, vel?, yawRate?, braking?, hazard?, dark? (parked, lamps off) }
     * @param {number} back s the picture lies behind the last fixed step
     * @param {object|null} events createRoadEvents() of js/game/roadEvents.js
     */
    update(dt, eye, lists, back = 0, events = null) {
      time = (time + dt) % 60;
      const blink = time % 0.8 < 0.42 ? 1 : 0;
      for (const m of meshes) m.count = 0;
      lights.begin();
      for (const list of lists) for (let i = 0; i < list.length; i++) put(list[i], back, eye, blink);
      if (events) for (const o of events.bodies) if (o.kind in sets) put(o, back, eye, blink);
      works?.update(dt, events, eye);
      for (const m of meshes) {
        m.visible = m.count > 0;
        if (!m.count) continue;
        for (const a of [m.instanceMatrix, m.instanceColor, m.geometry.attributes.aLight, m.geometry.attributes.aRoadAt]) { a.clearUpdateRanges(); a.addUpdateRange(0, m.count * a.itemSize); a.needsUpdate = true; }
      }
      lights.end();
    },
    /** Blue light near the player, or null (works.js). */
    get beacon() { return works?.beacon ?? null; },
    dispose() { scene.remove(group); works?.dispose(); mat.dispose(); sheet.colour.dispose(); sheet.kinds.dispose(); lights.dispose(); for (const m of meshes) { m.geometry.dispose(); m.dispose(); } },
  };
}
