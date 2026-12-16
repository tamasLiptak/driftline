// Sparks at wall contacts: short glowing streaks with gravity and a bounce.
import * as THREE from 'three';
import { seeded } from '../world/noise.js';

const N = 220;

const VERT = /* glsl */`
  attribute vec4 iPos;   // position, heat 0..1
  attribute vec3 iVel;
  varying vec2 vQ;
  varying float vHeat;
  void main() {
    vec4 a = viewMatrix * vec4(iPos.xyz, 1.0);
    vec4 b = viewMatrix * vec4(iPos.xyz - iVel * 0.022, 1.0);
    vec2 dir = a.xy - b.xy;
    float l = length(dir);
    dir = l > 1e-4 ? dir / l : vec2(1.0, 0.0);
    vec4 p = mix(b, a, position.x + 0.5);
    // At least about a pixel wide at any distance.
    float w = max(0.011, -p.z * 0.0011);
    p.xy += vec2(-dir.y, dir.x) * position.y * 2.0 * w + dir * position.x * w;
    vQ = position.xy * 2.0;
    vHeat = iPos.w;
    gl_Position = projectionMatrix * p;
  }
`;
const FRAG = /* glsl */`
  varying vec2 vQ;
  varying float vHeat;
  void main() {
    float e = (1.0 - vQ.y * vQ.y) * smoothstep(-1.0, 0.4, vQ.x);
    vec3 c = mix(vec3(1.0, 0.22, 0.03), vec3(1.0, 0.86, 0.55), vHeat);
    gl_FragColor = vec4(c * e * min(1.0, vHeat * 2.5) * 1.6, 1.0);
  }
`;

/** Create the spark pool and add it to the scene. */
export function createSparks(scene) {
  const p = new Float32Array(N * 3), v = new Float32Array(N * 3);
  const age = new Float32Array(N), life = new Float32Array(N), floor = new Float32Array(N);
  let count = 0;
  const rnd = seeded(13);
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const iPos = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const iVel = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iPos', iPos);
  geo.setAttribute('iVel', iVel);
  geo.instanceCount = 0;
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 25;
  mesh.visible = false;
  scene.add(mesh);

  return {
    get count() { return count; },

    /** Burst at `pos`, thrown along the wall (tx, tz) and away from it (nx, nz). */
    burst(pos, nx, nz, tx, tz, speed, amount, groundY) {
      for (let k = 0; k < amount && count < N; k++) {
        const i = count++, a = i * 3;
        p[a] = pos.x + (rnd() - 0.5) * 0.15;
        p[a + 1] = pos.y + (rnd() - 0.4) * 0.35;
        p[a + 2] = pos.z + (rnd() - 0.5) * 0.15;
        const along = speed * (0.35 + 0.7 * rnd()), out = 0.6 + rnd() * 3.2;
        v[a] = tx * along + nx * out + (rnd() - 0.5) * 2.2;
        v[a + 1] = 0.6 + rnd() * 3.8;
        v[a + 2] = tz * along + nz * out + (rnd() - 0.5) * 2.2;
        age[i] = 0;
        life[i] = 0.25 + rnd() * 0.65;
        floor[i] = groundY;
      }
    },

    update(dt) {
      for (let i = 0; i < count; i++) {
        age[i] += dt;
        if (age[i] >= life[i]) {
          count--;
          if (i < count) {
            p.copyWithin(i * 3, count * 3, count * 3 + 3);
            v.copyWithin(i * 3, count * 3, count * 3 + 3);
            age[i] = age[count]; life[i] = life[count]; floor[i] = floor[count];
          }
          i--;
          continue;
        }
        const a = i * 3;
        v[a + 1] -= 9.81 * dt;
        p[a] += v[a] * dt; p[a + 1] += v[a + 1] * dt; p[a + 2] += v[a + 2] * dt;
        if (p[a + 1] < floor[i] + 0.02 && v[a + 1] < 0) { p[a + 1] = floor[i] + 0.02; v[a + 1] *= -0.4; v[a] *= 0.7; v[a + 2] *= 0.7; }
      }
      for (let i = 0; i < count; i++) {
        const a = i * 3, b = i * 4;
        iPos.array[b] = p[a]; iPos.array[b + 1] = p[a + 1]; iPos.array[b + 2] = p[a + 2];
        iPos.array[b + 3] = 1 - age[i] / life[i];
        iVel.array[a] = v[a]; iVel.array[a + 1] = v[a + 1]; iVel.array[a + 2] = v[a + 2];
      }
      geo.instanceCount = count;
      mesh.visible = count > 0;
      if (count) iPos.needsUpdate = iVel.needsUpdate = true;
    },

    clear() { count = 0; geo.instanceCount = 0; mesh.visible = false; },
    dispose() { mesh.removeFromParent(); geo.dispose(); mat.dispose(); },
  };
}
