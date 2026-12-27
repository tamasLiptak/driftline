// The closed forest on the hills: one sheet over the crowns, high enough above the ground that single trees of the forest
// (coast.js) stand in it like all the others. Every pixel finds the crown it belongs to, so each tree has its own round top, its own
// green and a dark gap around it.
import * as THREE from 'three';
import { matteMaterial } from '../matte.js';
import { noise2, smooth } from '../noise.js';
import { lampLit } from './streetLamps.js';
import { shaded } from './alps.js';

const HIGH = 8.5;                // m of the crowns above the ground
/** How closed the forest is at a place: s m inland, e m from the road, w how wild (shore.js). */
export const dense = (x, z, s, e, w) => smooth(0.3, 0.55, w) * smooth(26, 60, z < -450 ? s * 3 : s) * smooth(36, 62, e) * smooth(0.2, 0.42, noise2(x * 0.011, z * 0.011, 0, 91) + 0.28 * smooth(120, 260, e));

function material(noise, map, march) {
  const m = matteMaterial({}, (s) => {
    s.uniforms.uNoise = { value: noise };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aFull; varying float vFull; varying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position; vFull = aFull;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      #define MARCH ${march}
      const float DEEP = 5.0;
      uniform sampler2D uNoise; varying vec3 vAt; varying float vFull;
      vec3 seat(vec3 c) { vec3 q = fract(c * vec3(0.1031, 0.1130, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
      // The noise lies on the sheet from the side it looks at most, so nothing is drawn out on a steep slope.
      vec2 on, onX, onY; vec4 spot(float k, vec2 by) { return textureGrad(uNoise, on * k + by, onX * k, onY * k); }
      const mat2 AWRY = mat2(0.7986, 0.6018, -0.6018, 0.7986); vec4 awry(float k, vec2 by) { return textureGrad(uNoise, AWRY * on * k + by, AWRY * onX * k, AWRY * onY * k); } // turned, so that no two repeats line up`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        // The crowns around, the highest one counts most: cells of 5.2 m in all three directions, each with one tree somewhere in it, so
        // that crowns are round on every slope, whichever way it falls.
        vec3 dx = dFdx(vAt), dy = dFdy(vAt), look = abs(normalize(cross(dx, dy))) * vec3(1.0, 1.25, 1.0); if (look.y > max(look.x, look.z)) { on = vAt.xz; onX = dx.xz; onY = dy.xz; } else if (look.x > look.z) { on = vAt.zy; onX = dx.zy; onY = dy.zy; } else { on = vAt.xy; onX = dx.xy; onY = dy.xy; }
        vec2 torn = vec2(awry(0.071, vec2(0.0)).r, spot(0.093, vec2(0.31)).g) - 0.5, tip = vec2(spot(0.29, vec2(0.17)).b, awry(0.33, vec2(0.71)).r) - 0.5;
        // The forest ends in tongues and single crowns, not along the edges of the sheet.
        if (vFull + 0.9 * torn.x + 0.5 * tip.x < 0.42) discard;
        float px = length(fwidth(on / 5.2)), plain = smoothstep(0.35, 1.3, px), under = 0.0; vec3 in3 = vAt; // far away the crowns blend into one green
        #if MARCH > 0
        // Near by the eye looks into the forest: it goes on below the sheet until it meets a crown, so each one stands in front of the next.
        if (plain < 0.6) {
          vec3 face3 = normalize(cross(dx, dy)), eye = normalize(vAt - cameraPosition), off = vec3(torn * 0.8 + tip * 0.55, 0.0).xzy; float down = max(abs(dot(face3, eye)), 0.2), stride = DEEP / float(MARCH);
          for (int i = 0; i < MARCH; i++) {
            vec3 q = in3 / vec3(5.2, 6.4, 5.2) + off, home = floor(q - 0.5); float h = 0.0;
            for (int n = 0; n < 8; n++) { vec3 c = home + vec3(float(n & 1), float((n >> 1) & 1), float(n >> 2)), r = seat(c), d = q - c - 0.24 - 0.52 * r; float wide = 0.66 + 0.26 * r.y; h = max(h, (0.8 + 0.4 * r.x) * (1.0 - dot(d, d) / (wide * wide))); }
            float need = mix(1.02, 0.3, under / DEEP); if (h > need) { float back = clamp((h - need) * 1.6, 0.0, 0.8); in3 -= eye * stride / down * back; under -= stride * back; break; }
            in3 += eye * stride / down; under += stride;
          }
          under = max(under, 0.0) * (1.0 - plain / 0.6); in3 = mix(in3, vAt, plain / 0.6);
        }
        #endif
        vec3 q = in3 / vec3(5.2, 6.4, 5.2) + vec3(torn * 0.8 + tip * 0.55, 0.0).xzy, home = floor(q - 0.5); vec2 lean = vec2(0.0), own = vec2(0.0); float sum = 0.0;
        for (int n = 0; n < 8; n++) {
          vec3 c = home + vec3(float(n & 1), float((n >> 1) & 1), float(n >> 2)), r = seat(c), d = q - c - 0.24 - 0.52 * r; float wide = 0.66 + 0.26 * r.y, h = (0.8 + 0.4 * r.x) * (1.0 - dot(d, d) / (wide * wide));
          float much = exp(7.0 * h); sum += much; lean += much * d.xz / wide; own += much * r.xy;
        }
        lean /= sum; own /= sum; float top = log(sum) / 7.0;
        float leaf = awry(0.117, vec2(0.43)).r * 0.55 + spot(0.41, vec2(0.09)).g * 0.6, broad = texture2D(uNoise, vAt.xz * 0.0031).r * 0.6 + texture2D(uNoise, vAt.zx * 0.0113).g * 0.4;
        vec3 green = mix(vec3(0.018, 0.036, 0.013), vec3(0.052, 0.078, 0.021), own.x * 0.7); green = mix(green, vec3(0.013, 0.029, 0.017), 0.6 * smoothstep(0.55, 0.75, own.y));
        green = mix(green, vec3(0.031, 0.05, 0.016), plain * 0.8) * (0.7 + 0.65 * broad);
        green *= mix(vec3(1.0), vec3(0.72, 0.8, 0.66), smoothstep(1600.0, 1800.0, vAt.z)); float gap = mix(smoothstep(-0.25, 0.75, top), 0.72, plain);
        // What the crowns lose to the distance larger groups of trees take over: light tops and dark hollows, always a few pixels wide.
        float level = max(0.0, log2(max(px, 0.01) * 2.6)), at = floor(level), over = smoothstep(0.2, 0.8, level - at), k0 = 0.052 * exp2(-at); vec4 g0 = spot(k0, vec2(0.21, 0.6)), g1 = spot(k0 * 0.5, vec2(0.21, 0.6)); vec2 group = mix(vec2(g0.r + 0.5 * g0.g, g0.b), vec2(g1.r + 0.5 * g1.g, g1.b), over); float heap = smoothstep(0.5, 1.0, group.x);
        green = mix(green, green * mix(vec3(0.5, 0.56, 0.6), vec3(1.7, 1.55, 1.25), heap), plain); lean = mix(lean, (group - vec2(0.75, 0.5)) * 2.4, plain);
        // Tufts of leaves: light ones on top, dark holes between them.
        float tuft = spot(0.173, vec2(0.0)).r * 0.5 + awry(0.57, vec2(0.6)).g * 0.5, fine = smoothstep(0.36, 0.64, tuft);
        diffuseColor.rgb = green * mix(0.35 + 0.8 * leaf + 1.15 * fine, 1.2, plain) * (0.3 + 0.85 * gap) * mix(1.0, 0.3, smoothstep(0.6, DEEP, under));`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 up = inverseTransformDirection(normal, viewMatrix); vec2 rough = vec2(leaf, spot(0.43, vec2(0.5)).b) - 0.55;
          normal = normalize((viewMatrix * vec4(normalize(up + vec3(lean.x, 0.0, lean.y) * 0.8 + vec3(rough.x, 0.0, rough.y) * 1.3 + vec3(tip.x, 0.0, tip.y) * 1.1), 0.0)).xyz); }`);
  }, `expressway-canopy-${march}`);
  return lampLit(m, map);
}

/** @param {THREE.Group} root @param {object} o noise, map (streetLamps.js), cells per 100 m near the road */
export function createCanopy(root, { noise, map, cells, clear, thin = null, sun = null, low = null, march = 0 }) {
  const mat = sun ? shaded(material(noise, map, march), 'day') : material(noise, map, march), list = []; let piece = { pos: [], full: [], day: [], idx: [] };
  return {
    /**
     * One piece of ground, as coast.js has it: heights H, distance to the shore S and to the road E on (n + 2)² places, `step` m apart,
     * from (px, pz). same: the sheet has the corners of the ground, so that no rock comes through it. take() makes the mesh of all that was added.
     */
    add(px, pz, size, n, step, H, S, E, wildAt, near, high = false, same = false) {
      const w = n + 2, count = same ? n - 1 : Math.round(size / 100 * (near ? cells : Math.min(cells, high ? 10 : 9))), d = size / count, m = count + 1, pos = new Float32Array(m * m * 3), full = new Float32Array(m * m), idx = [];
      const read = (A, x, z) => { const u = Math.max(-1, Math.min(n - 1.001, (x - px) / step)) + 1, v = Math.max(-1, Math.min(n - 1.001, (z - pz) / step)) + 1, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * w + i; return (A[k] * (1 - a) + A[k + 1] * a) * (1 - b) + (A[k + w] * (1 - a) + A[k + w + 1] * a) * b; };
      let any = false;
      for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
        // Corners inside a piece stand a little out of line, so no rows show.
        const edge = same || i === 0 || j === 0 || i === count || j === count, x = px + (i + (edge ? 0 : 0.5 * (noise2(i * 3.7 + px, j * 5.1 + pz, 0, 3) - 0.5))) * d, z = pz + (j + (edge ? 0 : 0.5 * (noise2(i * 4.3 + pz, j * 2.9 + px, 0, 7) - 0.5))) * d, e = read(E, x, z);
        let c = clear(x, z, e) ? dense(x, z, read(S, x, z), e, wildAt(x, z)) : 0; const k = j * m + i; if (high && c > 0) c = thin(x, z, c, read(H, x, z), Math.hypot(read(H, x + 9, z) - read(H, x - 9, z), read(H, x, z + 9) - read(H, x, z - 9)) / 18); full[k] = c; any ||= c > 0.05;
        pos[k * 3] = x; pos[k * 3 + 1] = read(H, x, z) + (same ? 0.7 : -1.6) + (same ? 0.25 + 0.75 * c : c) * (low?.(x, z, e) ?? 1) * (HIGH + 1.6 + 3.4 * (noise2(x * 0.16, z * 0.16, 0, 17) - 0.5) + 3 * (noise2(x * 0.045, z * 0.045, 0, 19) - 0.5)); pos[k * 3 + 2] = z;
      }
      if (!any) return; const from = piece.full.length;
      for (let j = 0; j < count; j++) for (let i = 0; i < count; i++) { const a = j * m + i, b = a + 1, c = a + m, e = c + 1; if (full[a] + full[b] + full[c] + full[e] > 0.02) idx.push(from + a, from + c, from + b, from + b, from + c, from + e); }
      const day = new Float32Array(m * m * 2); if (sun) for (let k = 0; k < m * m; k++) sun(pos[k * 3], pos[k * 3 + 2], day, k * 2, high);
      for (const [list, part] of [[piece.pos, pos], [piece.day, day], [piece.idx, idx]]) for (let k = 0; k < part.length; k++) list.push(part[k]); for (let k = 0; k < m * m; k++) piece.full.push(same ? full[k] : 1);
    },
    /** @returns {THREE.Mesh | null} */
    take() {
      const { pos, full, day, idx } = piece; piece = { pos: [], full: [], day: [], idx: [] }; if (!idx.length) return null;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aFull', new THREE.Float32BufferAttribute(full, 1)); g.setIndex(idx); if (sun) g.setAttribute('aDay', new THREE.Float32BufferAttribute(day, 2)); g.computeVertexNormals(); g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, mat); mesh.name = 'canopy'; mesh.renderOrder = 3; mesh.receiveShadow = true; root.add(mesh); list.push(g);
      return mesh;
    },
    dispose() { for (const g of list) g.dispose(); mat.dispose(); },
  };
}
