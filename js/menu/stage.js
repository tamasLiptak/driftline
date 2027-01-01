// DRIFTLINE main menu, "Garage": the turntable of the hall builds itself on the road under the parked car, and the hall
// builds itself around it. Hall and road are two scenes (js/menu/showroom.js draws the hall). Car, table and camera stand in both
// at the same place, so the change is one picture laid over the other, panel by panel: no cut, nothing to load.
import * as THREE from 'three';
import { derive } from '../physics/state.js';
import { TABLE_RADIUS, hallPlan } from './hall.js';
import { FOV, SPIN, overviewView, nearestAngle, easeInOut } from './showroom.js';

const HEIGHT = 0.13;              // m the table stands above the road
const RINGS = [[0, 1.1, 8], [1.1, 2.2, 16], [2.2, TABLE_RADIUS, 24]]; // from, to, plates
const RISE = 1.15, SINK = 0.6;    // s
const SWING = 1.05;               // s of the camera's way
const REVEAL = 1.35, HIDE = 1.05; // s the hall takes to stand and to go
const PINK = new THREE.Color('#ff3d8b');

/** Share of a plate's own way at `rise` 0..1 of the whole table, for a plate that starts at `delay` 0..1. */
export function plateWay(rise, delay) { return easeInOut((rise * 1.0001 - delay * 0.6) / 0.4); }

/** The best place around the car for the camera of the hall: over the road, nothing in between. Returns the direction from the car. */
export function clearDirection(track, pos, yaw, far, onRoad) {
  const walls = track.wallsNear ? [...track.wallsNear(pos.x, pos.z, far + 2, [])] : [], p = {};
  let best = yaw, least = Infinity;
  for (let i = -12; i <= 12; i++) {
    const a = yaw + i * 0.07, x = pos.x + Math.sin(a) * far, z = pos.z + Math.cos(a) * far;
    let cost = Math.abs(i * 0.07 - 0.1) * 2;
    if (onRoad) { const at = track.project(x, z); cost += Math.max(0, Math.abs(at.lateral) - track.pointAt(at.dist, p).width * 0.3) * 4; }
    for (const w of walls) if (crosses(pos.x, pos.z, x, z, w)) { cost += 50; break; }
    if (cost < least) { least = cost; best = a; }
  }
  return best;
}
function crosses(ax, az, bx, bz, w) {
  const side = (px, pz, qx, qz, rx, rz) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px);
  return side(ax, az, bx, bz, w.x1, w.z1) * side(ax, az, bx, bz, w.x2, w.z2) < 0 && side(w.x1, w.z1, w.x2, w.z2, ax, az) * side(w.x1, w.z1, w.x2, w.z2, bx, bz) < 0;
}

/** The table in plates: each knows its middle and when it comes, from the middle outwards and once around. */
function tableGeometry() {
  const pos = [], nrm = [], plate = [], idx = [];
  const quad = (a, b, c, d, n, info) => {
    const i = pos.length / 3;
    for (const v of [a, b, c, d]) { pos.push(...v); nrm.push(...n); plate.push(...info); }
    idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };
  RINGS.forEach(([r0, r1, n], ring) => {
    for (let k = 0; k < n; k++) {
      const a0 = k / n * 2 * Math.PI, a1 = (k + 1) / n * 2 * Math.PI, am = (a0 + a1) / 2, rm = (r0 + r1) / 2;
      const info = [Math.sin(am) * rm, Math.cos(am) * rm, ring / 3 + k / n / 3], steps = 48 / n;
      const at = (r, a, y) => [Math.sin(a) * r, y, Math.cos(a) * r];
      for (let s = 0; s < steps; s++) {
        const b0 = a0 + (a1 - a0) * s / steps, b1 = a0 + (a1 - a0) * (s + 1) / steps, bm = (b0 + b1) / 2;
        quad(at(r0, b0, 0), at(r1, b0, 0), at(r1, b1, 0), at(r0, b1, 0), [0, 1, 0], info);
        quad(at(r1, b0, 0), at(r1, b0, -0.3), at(r1, b1, -0.3), at(r1, b1, 0), [Math.sin(bm), 0, Math.cos(bm)], info);
      }
      for (const [a, s] of [[a0, -1], [a1, 1]]) {
        const q = [at(r0, a, 0), at(r1, a, 0), at(r1, a, -0.3), at(r0, a, -0.3)];
        quad(...(s > 0 ? q.reverse() : q), [Math.cos(a) * s, 0, -Math.sin(a) * s], info);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('aPlate', new THREE.Float32BufferAttribute(plate, 3));
  g.setIndex(idx);
  return g;
}

/** @param {THREE.Scene} scene the road's  @param {THREE.WebGLRenderer} renderer */
export function createStage(scene, renderer) {
  const u = { uRise: { value: 0 }, uPink: { value: PINK } };
  const material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5, metalness: 0, envMapIntensity: 0.35, side: THREE.DoubleSide });
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec3 aPlate; uniform float uRise; varying vec3 vTable; varying float vFresh;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      float way = clamp((uRise * 1.0001 - aPlate.z * 0.6) / 0.4, 0.0, 1.0);
      way = way < 0.5 ? 4.0 * way * way * way : 1.0 - pow(2.0 - 2.0 * way, 3.0) / 2.0;
      vTable = position; vFresh = 1.0 - way;
      transformed.xz = aPlate.xy + (transformed.xz - aPlate.xy) * mix(0.55, 1.0, way);
      transformed.y += (way - 1.0) * ${(HEIGHT + 0.12).toFixed(3)} + sin(way * 3.1416) * 0.05;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform vec3 uPink; uniform float uRise; varying vec3 vTable; varying float vFresh;
      float tableRing(float r, float at, float half_, float aa) { return 1.0 - smoothstep(half_ - aa * 0.5, half_ + aa, abs(r - at)); }`)
      .replace('#include <map_fragment>', `
      float r = length(vTable.xz), aa = max(fwidth(r), 1e-4), top = step(-0.001, vTable.y);
      float turned = atan(vTable.x, vTable.z) / 6.2831853 * 48.0, w = 0.1528 / max(r, 0.3);
      float tick = (1.0 - smoothstep(w, w + fwidth(turned), abs(fract(turned + 0.5) - 0.5))) * tableRing(r, ${(TABLE_RADIUS - 0.24).toFixed(3)}, 0.09, aa) * top;
      float rim = tableRing(r, ${TABLE_RADIUS.toFixed(3)}, 0.045, aa) * top;
      diffuseColor.rgb = mix(vec3(0.03, 0.034, 0.042), vec3(0.2), clamp(tick * 0.75 + tableRing(r, ${(TABLE_RADIUS - 0.42).toFixed(3)}, 0.008, aa) * 0.6 * top, 0.0, 1.0));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.51, 0.53), rim);`)
      .replace('#include <emissivemap_fragment>', `
      totalEmissiveRadiance += uPink * (smoothstep(0.02, 0.5, vFresh) * 1.6 + (1.0 - top) * step(${(TABLE_RADIUS - 0.02).toFixed(3)}, r) * 1.2);`);
  };
  material.customProgramCacheKey = () => 'menu-table';
  const table = new THREE.Mesh(tableGeometry(), material);
  table.name = 'menuTable'; table.receiveShadow = true; table.visible = false; table.frustumCulled = false;
  scene.add(table);

  // --- one picture over the other
  const plan = hallPlan(), f = (v) => v.toFixed(3), [W, H, D] = plan.size, [cx, cz] = plan.center;
  let still = null; // the picture that goes
  const eye = new THREE.PerspectiveCamera(FOV, 16 / 9, 0.1, 100);
  const over = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, transparent: true,
    uniforms: { tStill: { value: null }, uShown: { value: 0 }, uHall: { value: 0 }, uFade: { value: 0 }, uEye: { value: new THREE.Vector3() }, uInv: { value: new THREE.Matrix4() }, uPink: { value: PINK } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */`
      varying vec2 vUv; uniform sampler2D tStill; uniform float uShown, uHall, uFade; uniform vec3 uEye, uPink; uniform mat4 uInv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        vec4 far = uInv * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
        vec3 d = normalize(far.xyz / far.w - uEye), inv = 1.0 / (d + vec3(equal(d, vec3(0.0))) * 1e-6);
        vec3 way = max((vec3(${f(cx - W / 2)}, 0.0, ${f(cz - D / 2)}) - uEye) * inv, (vec3(${f(cx + W / 2)}, ${f(H)}, ${f(cz + D / 2)}) - uEye) * inv);
        float t = min(way.x, min(way.y, way.z));
        vec3 at = uEye + d * t; // where the hall's shell is behind this pixel
        bool flat_ = way.y <= t; float level = flat_ ? step(1.0, at.y) : 0.0;
        vec2 on = flat_ ? at.xz : way.x <= t ? vec2(at.z, at.y) : vec2(at.x, at.y);
        vec2 cell = floor(on / 1.2), q = abs(fract(on / 1.2) - 0.5);
        vec2 mid = (cell + 0.5) * 1.2;
        // Floor outwards from the table, walls upwards, the ceiling inwards.
        float key = flat_ ? (level < 0.5 ? 0.06 + 0.42 * max(0.0, length(mid) - ${f(TABLE_RADIUS)}) / 10.0 : 0.94 - 0.16 * length(mid) / 13.0) : 0.34 + 0.44 * mid.y / ${f(H)};
        key += hash(cell + (flat_ ? 0.0 : 31.0)) * 0.1;
        float grown = clamp((uShown * 1.16 - key) / 0.12, 0.0, 1.0), square = max(q.x, q.y) * 2.0, size = 1.0 - pow(1.0 - grown, 3.0);
        float r = length(at.xz);
        if (flat_ && level < 0.5 && r < ${f(TABLE_RADIUS)}) { size = smoothstep(0.0, 0.16, uShown); square = r / ${f(TABLE_RADIUS)}; } // the table itself, from the middle
        float hall = size >= 1.0 ? 1.0 : step(square, size), edge = size <= 0.0 || size >= 1.0 ? 0.0 : (1.0 - smoothstep(0.0, 0.07, abs(square - size))) * (1.0 - size * 0.6);
        if (uFade > 0.5) { hall = uShown; edge = 0.0; }
        float old = mix(1.0 - hall, hall, uHall); // share of the still picture
        gl_FragColor = vec4(mix(texture2D(tStill, vUv).rgb, uPink, edge * 0.8), max(old, edge * 0.8));
      }`,
  });
  const quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), over);
  quad.frustumCulled = false;
  const sheet = new THREE.Scene(), flatEye = new THREE.Camera(), px = new THREE.Vector2();
  sheet.add(quad);

  const calm = typeof window !== 'undefined' ? window.matchMedia?.('(prefers-reduced-motion: reduce)') : null;
  const base = { pos: { x: 0, y: 0, z: 0 }, yaw: 0, vel: { x: 0, y: 0, z: 0 }, speed: 0 };
  const view = {}, hallAt = new THREE.Vector3(), hallTo = new THREE.Vector3(), turn = new THREE.Quaternion();
  let track = null, center = null, theta = 0, up = false, rise = 0, swing = 0, yaw = 0, pace = 0, hold = false, reveal = null, onRoad = true, aimed = false;

  /** Camera of the hall, in the hall (world = false) or on the road. */
  function hallEye(aspect, world) {
    overviewView(aspect, view);
    const c = Math.cos(theta), s = Math.sin(theta);
    for (const [v, x, y, z] of [[hallAt, view.cx, view.cy, view.cz], [hallTo, view.tx, view.ty, view.tz]]) {
      if (world) v.set(center.x + x * c + z * s, center.y + y, center.z - x * s + z * c); else v.set(x, y, z);
    }
  }
  function aim(aspect) {
    overviewView(aspect, view);
    const far = Math.hypot(view.cx, view.cz);
    theta = clearDirection(track, base.pos, base.yaw, far, onRoad) - Math.atan2(view.cx, view.cz);
    aimed = true;
  }

  const api = {
    mesh: table,
    /** Something of the table, the camera's way or a change of picture is on. */
    get on() { return up || rise > 0 || swing > 0 || !!reveal; },
    /** The table stands and the camera has arrived. */
    get built() { return up && rise >= 1 && swing >= 1; },
    get halfway() { return up && rise > 0.7; },
    get resting() { return Math.abs(pace) < 1e-3; },
    get revealing() { return !!reveal; },
    /** Angle of the car in the hall. */
    get hallYaw() { return yaw - theta; },
    get base() { return base; },
    set hold(v) { hold = v; },

    /** Every frame before the car is drawn. want: the table should stand. car: the drawn car, still where it is parked; it is put on the table. */
    update(car, dt, want, o) {
      base.pos.x = car.pos.x; base.pos.y = car.pos.y; base.pos.z = car.pos.z; base.yaw = car.yaw;
      if (want && !api.on) { track = o.track; onRoad = o.onRoad; yaw = car.yaw; pace = 0; aimed = false; }
      up = want;
      const cut = !!calm?.matches;
      rise = cut ? +up : Math.min(1, Math.max(0, rise + (up ? dt / RISE : -dt / SINK)));
      if (!up && rise <= 0 && swing <= 0) { table.visible = false; return; }
      const ground = o.track.heightAt(base.pos.x, base.pos.z);
      center = { x: base.pos.x, y: ground + HEIGHT, z: base.pos.z };
      const goal = up && !hold && rise >= 1 ? SPIN : 0;
      if (goal) pace += (goal - pace) * (1 - Math.exp(-dt * 2.5)); else pace = Math.max(0, pace - SPIN * dt / 0.25);
      yaw += pace * dt;
      if (!up) { const home = nearestAngle(yaw, base.yaw); yaw += (home - yaw) * (rise > 0 ? 1 - Math.exp(-dt * 9) : 1); }
      table.visible = rise > 0; u.uRise.value = rise;
      table.position.set(center.x, center.y, center.z); table.rotation.y = yaw;
      // The plates under the wheels come first, and the car goes up with them.
      const lift = plateWay(rise, 0.45), { spec } = car, half = yaw / 2;
      const s = Math.sin((yaw - base.yaw) / 2), c = Math.cos((yaw - base.yaw) / 2), q = car.quat, { x, y, z, w } = q; // turned about the world's up
      q.x = c * x + s * z; q.y = c * y + s * w; q.z = c * z - s * x; q.w = c * w - s * y;
      const sign = q.y * Math.sin(half) + q.w * Math.cos(half) < 0 ? -1 : 1; // and level on the table
      q.x *= 1 - lift; q.z *= 1 - lift; q.y += (sign * Math.sin(half) - q.y) * lift; q.w += (sign * Math.cos(half) - q.w) * lift;
      const n = Math.hypot(q.x, q.y, q.z, q.w); q.x /= n; q.y /= n; q.z /= n; q.w /= n;
      car.pos.y += (center.y + spec.restHeight - car.pos.y) * lift;
      for (let i = 0; i < 4; i++) { const wheel = car.wheels[i]; wheel.compression += (spec.staticLoad[i] / spec.springK[i] / spec.travel - wheel.compression) * lift; }
      derive(car);
    },

    /** After the menu's camera has been placed: its way to the view of the hall. */
    film(camera, dt) {
      if (!up && swing <= 0) return;
      swing = calm?.matches ? +up : Math.min(1, Math.max(0, swing + (up ? dt : -dt) / SWING));
      if (!aimed) aim(camera.aspect);
      const k = easeInOut(swing);
      hallEye(camera.aspect, true);
      eye.position.copy(hallAt); eye.up.set(0, 1, 0); eye.lookAt(hallTo);
      // Around the car, not straight through it.
      const { x, z } = base.pos, from = camera.position, a0 = Math.atan2(from.x - x, from.z - z), a1 = nearestAngle(a0, Math.atan2(hallAt.x - x, hallAt.z - z));
      const r0 = Math.hypot(from.x - x, from.z - z), r1 = Math.hypot(hallAt.x - x, hallAt.z - z), a = a0 + (a1 - a0) * k, r = r0 + (r1 - r0) * k;
      from.set(x + Math.sin(a) * r, from.y + (hallAt.y - from.y) * k, z + Math.cos(a) * r);
      camera.quaternion.slerp(turn.copy(eye.quaternion), k);
      camera.fov += (FOV - camera.fov) * k;
      camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    },

    /** Stand there complete at once, the car as it stands in the hall; the hall's picture still lies over it. */
    stand(o, car, hallYaw, aspect) {
      track = o.track; onRoad = o.onRoad; up = true; rise = swing = 1; pace = 0; hold = true;
      base.pos.x = car.pos.x; base.pos.y = car.pos.y; base.pos.z = car.pos.z; base.yaw = car.yaw;
      if (!aimed) aim(aspect);
      yaw = theta + hallYaw;
    },

    /** Keep the picture on the canvas and lay it over the other one from now on. hall: true = the hall comes, false = it goes. */
    change(hall, done) {
      renderer.getDrawingBufferSize(px);
      if (still && (still.image.width !== px.x || still.image.height !== px.y)) { still.dispose(); still = null; }
      still ??= new THREE.FramebufferTexture(px.x, px.y);
      renderer.setRenderTarget(null);
      renderer.copyFramebufferToTexture(still);
      reveal = { hall, t: 0, done, fresh: true };
    },

    /** After either picture has been drawn. */
    draw(dt, aspect) {
      if (!reveal) return;
      // The first picture of the other scene may take long: the way starts after it.
      reveal.t += reveal.fresh ? 0 : Math.min(dt, 0.04); reveal.fresh = false;
      const quick = !!calm?.matches, share = Math.min(1, reveal.t / (quick ? 0.25 : reveal.hall ? REVEAL : HIDE)), v = over.uniforms;
      if (share >= 1) { const { done } = reveal; api.drop(); done?.(); return; }
      hallEye(aspect, false);
      eye.aspect = aspect; eye.updateProjectionMatrix();
      eye.position.copy(hallAt); eye.up.set(0, 1, 0); eye.lookAt(hallTo); eye.updateMatrixWorld();
      v.uEye.value.copy(eye.position);
      v.uInv.value.multiplyMatrices(eye.matrixWorld, eye.projectionMatrixInverse);
      v.tStill.value = still; v.uShown.value = reveal.hall ? share : 1 - share; v.uHall.value = reveal.hall ? 0 : 1; v.uFade.value = +quick;
      const clear = renderer.autoClear;
      renderer.autoClear = false;
      renderer.setRenderTarget(null);
      renderer.render(sheet, flatEye);
      renderer.autoClear = clear;
    },
    /** No picture over the other one any more. */
    drop() { reveal = null; still?.dispose(); still = null; over.uniforms.tStill.value = null; },

    /** Everything gone at once: a race starts or the menu shows another place. */
    clear() { api.drop(); up = hold = aimed = false; rise = swing = pace = 0; table.visible = false; },
  };
  return api;
}
