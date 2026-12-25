// The closed forest on the hills: one sheet over the crowns, high enough above the ground that single trees of the forest
// (coast.js) stand in it like all the others. Every pixel finds the crown it belongs to, so each tree has its own round top, its own
// green and a dark gap around it.
import * as THREE from 'three';
import { matteMaterial } from '../matte.js';
import { noise2, smooth } from '../noise.js';
import { lampLit } from './streetLamps.js';

const HIGH = 8.5;                // m of the crowns above the ground
/** How closed the forest is at a place: s m inland, e m from the road, w how wild (shore.js). */
export const dense = (x, z, s, e, w) => smooth(0.3, 0.55, w) * smooth(26, 60, z < -450 ? s * 3 : s) * smooth(36, 62, e) * smooth(0.2, 0.42, noise2(x * 0.011, z * 0.011, 0, 91) + 0.28 * smooth(120, 260, e));

function material(noise, map) {
  const m = matteMaterial({}, (s) => {
    s.uniforms.uNoise = { value: noise };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D uNoise; varying vec3 vAt;
      vec2 seat(vec2 c) { return fract(sin(vec2(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)))) * 43758.5453); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        // The crowns around, the highest one counts most: cells of 5.2 m, each with one tree somewhere in it. Height counts as way, so
        // that crowns on a steep slope are as tall as they are wide.
        vec2 torn = vec2(texture2D(uNoise, vAt.xz * 0.19 + vAt.y * 0.11).r, texture2D(uNoise, vAt.zx * 0.23 - vAt.y * 0.17).g) - 0.5, tip = vec2(texture2D(uNoise, vAt.xz * 0.61 - vAt.y * 0.4).b, texture2D(uNoise, vAt.zx * 0.57 + vAt.y * 0.37).r) - 0.5;
        vec2 q = (vAt.xz + vAt.y * vec2(0.62, 0.55)) / 5.2 + torn * 0.8 + tip * 0.55, home = floor(q), lean = vec2(0.0), own = vec2(0.0); float sum = 0.0;
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
          vec2 c = home + vec2(float(i), float(j)), r = seat(c), d = q - c - 0.2 - 0.6 * r; float wide = 0.62 + 0.26 * r.y, h = (0.8 + 0.4 * r.x) * (1.0 - dot(d, d) / (wide * wide));
          float much = exp(7.0 * h); sum += much; lean += much * d / wide; own += much * r;
        }
        lean /= sum; own /= sum; float top = log(sum) / 7.0;
        float px = length(fwidth(vAt.xz / 5.2)), plain = smoothstep(0.35, 1.3, px);           // far away the crowns blend into one green
        float leaf = texture2D(uNoise, vAt.xz * 0.21 + vAt.y * 0.13).r * 0.55 + texture2D(uNoise, vAt.zx * 0.67 - vAt.y * 0.31).g * 0.6, broad = texture2D(uNoise, vAt.xz * 0.0047).r;
        vec3 green = mix(vec3(0.018, 0.036, 0.013), vec3(0.052, 0.078, 0.021), own.x * 0.7); green = mix(green, vec3(0.013, 0.029, 0.017), 0.6 * smoothstep(0.55, 0.75, own.y));
        green = mix(green, vec3(0.031, 0.05, 0.016), plain * 0.8) * (0.7 + 0.65 * broad);
        float gap = mix(smoothstep(-0.25, 0.75, top), 0.72, plain);
        // Tufts of leaves: light ones on top, dark holes between them.
        vec2 at = vAt.xz + vAt.y * vec2(0.7, -0.6); float tuft = texture2D(uNoise, at * 0.31).r * 0.5 + texture2D(uNoise, at.yx * 0.83).g * 0.5, fine = smoothstep(0.36, 0.64, tuft);
        diffuseColor.rgb = green * mix(0.35 + 0.8 * leaf + 1.15 * fine, 1.2, plain) * (0.3 + 0.85 * gap);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 up = inverseTransformDirection(normal, viewMatrix); vec2 rough = vec2(leaf, texture2D(uNoise, vAt.xz * 0.43 + 0.5).b) - 0.55;
          normal = normalize((viewMatrix * vec4(normalize(up + vec3(lean.x, 0.0, lean.y) * 0.8 * (1.0 - 0.75 * plain) + vec3(rough.x, 0.0, rough.y) * 1.3 + vec3(tip.x, 0.0, tip.y) * 1.1), 0.0)).xyz); }`);
  }, 'expressway-canopy');
  return lampLit(m, map);
}

/** @param {THREE.Group} root @param {object} o noise, map (streetLamps.js), cells per 100 m near the road */
export function createCanopy(root, { noise, map, cells, clear }) {
  const mat = material(noise, map), list = [];
  return {
    /**
     * One piece of ground, as coast.js has it: heights H, distance to the shore S and to the road E on (n + 2)² places, `step` m apart,
     * from (px, pz). @returns {THREE.Mesh | null}
     */
    add(px, pz, size, n, step, H, S, E, wildAt, near) {
      const w = n + 2, count = Math.round(size / 100 * (near ? cells : Math.min(cells, 9))), d = size / count, m = count + 1, pos = new Float32Array(m * m * 3), full = new Float32Array(m * m), idx = [];
      const read = (A, x, z) => { const u = Math.min(n - 1.001, (x - px) / step) + 1, v = Math.min(n - 1.001, (z - pz) / step) + 1, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * w + i; return (A[k] * (1 - a) + A[k + 1] * a) * (1 - b) + (A[k + w] * (1 - a) + A[k + w + 1] * a) * b; };
      let any = false;
      for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
        // Corners inside a piece stand a little out of line, so no rows show.
        const edge = i === 0 || j === 0 || i === count || j === count, x = px + (i + (edge ? 0 : 0.5 * (noise2(i * 3.7 + px, j * 5.1 + pz, 0, 3) - 0.5))) * d, z = pz + (j + (edge ? 0 : 0.5 * (noise2(i * 4.3 + pz, j * 2.9 + px, 0, 7) - 0.5))) * d, e = read(E, x, z);
        const c = clear(x, z, e) ? dense(x, z, read(S, x, z), e, wildAt(x, z)) : 0, k = j * m + i; full[k] = c; any ||= c > 0.05;
        pos[k * 3] = x; pos[k * 3 + 1] = read(H, x, z) - 1.6 + c * (HIGH + 1.6 + 3.4 * (noise2(x * 0.16, z * 0.16, 0, 17) - 0.5) + 3 * (noise2(x * 0.045, z * 0.045, 0, 19) - 0.5)); pos[k * 3 + 2] = z;
      }
      if (!any) return null;
      for (let j = 0; j < count; j++) for (let i = 0; i < count; i++) { const a = j * m + i, b = a + 1, c = a + m, e = c + 1; if (full[a] + full[b] + full[c] + full[e] > 0.02) idx.push(a, c, b, b, c, e); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, mat); mesh.name = 'canopy'; mesh.renderOrder = 3; mesh.receiveShadow = true; root.add(mesh); list.push(g);
      return mesh;
    },
    dispose() { for (const g of list) g.dispose(); mat.dispose(); },
  };
}
