// Grass and gravel around the track, and hills beyond the bounds.
import * as THREE from 'three';
import { strip, worldUv, isPaved } from './road.js';
import { fbm2, smooth, clamp01 } from './noise.js';
import { matteMaterial } from './matte.js';
import { passGroundMaterial, coverAt } from './ground.js';

const MAX_VERTS = 110000;

/** Colour of bare paving: asphalt pads, or the concrete of a port. */
const PAVING = { asphalt: 'vec3(0.062, 0.062, 0.06)', concrete: 'vec3(0.15, 0.145, 0.135)' };

/** Ground material of a circuit (a pass has its own, ground.js). aGround = (gravel, bare paving, forest, steep). */
function groundMaterial(tex, paving = 'asphalt') {
  return matteMaterial({ map: tex.grass }, (s) => {
    s.uniforms.uGravel = { value: tex.gravel };
    s.uniforms.uNoise = { value: tex.noise };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aGround;
        varying vec4 vGround;
        varying vec3 vWPos;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vGround = aGround;
        vWPos = (modelMatrix * vec4(position, 1.0)).xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uGravel;
        uniform sampler2D uNoise;
        varying vec4 vGround;
        varying vec3 vWPos;`)
      .replace('#include <map_fragment>', `
        vec2 w = vWPos.xz;
        vec4 nA = texture2D(uNoise, w * 0.0065);
        vec4 nB = texture2D(uNoise, w * 0.041);
        vec4 nC = texture2D(uNoise, w * 0.23);
        vec3 grass = texture2D(map, vMapUv).rgb;
        vec3 grassFar = texture2D(map, vMapUv * 0.23 + 0.37).rgb;
        grass = mix(grass, grassFar, 0.45) * (0.62 + 0.75 * nB.r);
        grass *= mix(vec3(0.94, 0.98, 0.80), vec3(1.46, 1.12, 0.84), smoothstep(0.3, 0.75, nA.r * 0.7 + nC.b * 0.3));
        vec3 gravel = texture2D(uGravel, w * 0.4).rgb * (0.72 + 0.5 * nC.r);
        float g = smoothstep(0.35, 0.65, vGround.x + (nC.g - 0.5) * 0.7);
        vec3 ground = mix(grass, gravel, g);
        ground = mix(ground, ${PAVING[paving]} * (0.7 + 0.6 * nC.r), vGround.y);
        // Distant forest: dark mottled crowns.
        float crown = texture2D(uNoise, w * 0.028).g * 0.55 + nC.a * 0.45;
        vec3 forest = mix(vec3(0.018, 0.030, 0.012), vec3(0.095, 0.115, 0.042), smoothstep(0.25, 0.8, crown));
        ground = mix(ground, forest, smoothstep(0.35, 0.65, vGround.z + (nB.b - 0.5) * 0.5));
        ground = mix(vec3(dot(ground, vec3(0.3, 0.6, 0.1))), ground, 0.74) * 1.12;
        diffuseColor.rgb *= ground;`);
  }, paving === 'asphalt' ? 'ground' : `ground-${paving}`);
}

/** Build terrain; also returns the material and attribute filler shared with the road shoulders. */
export function createTerrain(scene, track, tex) {
  const pass = track.def?.kind === 'pass';
  const paved = !!track.def?.paved; // concrete everywhere, level to the horizon
  const material = pass ? passGroundMaterial(tex) : groundMaterial(tex, paved ? 'concrete' : 'asphalt');
  /** What lies on the ground, for the material of a pass. */
  const cover = (g) => {
    if (!pass) return;
    const q = g.attributes.position, a = new Float32Array(q.count * 4), c = [0, 0, 0, 0];
    for (let i = 0; i < q.count; i++) a.set(coverAt(track, q.getX(i), q.getZ(i), c), i * 4);
    g.setAttribute('aCover', new THREE.BufferAttribute(a, 4));
  };
  /** 0..1: too steep for grass (n = ground normal). */
  const steepness = (n) => clamp01((0.86 - n.y) / 0.12);
  const group = new THREE.Group();
  const trash = [material];
  const b = track.bounds;
  const w = b.maxX - b.minX, d = b.maxZ - b.minZ;
  const step = Math.max(2, Math.sqrt((w * d) / MAX_VERTS));
  const cols = Math.ceil(w / step) + 1, rows = Math.ceil(d / step) + 1;
  const sx = w / (cols - 1), sz = d / (rows - 1);

  // Distance beyond the paved edge, for vertices close to the road.
  const over = new Float32Array(rows * cols).fill(1e3);
  for (const p of track.points) {
    const r = p.width / 2 + 2.5;
    const i0 = Math.max(0, Math.ceil((p.z - r - b.minZ) / sz)), i1 = Math.min(rows - 1, Math.floor((p.z + r - b.minZ) / sz));
    const j0 = Math.max(0, Math.ceil((p.x - r - b.minX) / sx)), j1 = Math.min(cols - 1, Math.floor((p.x + r - b.minX) / sx));
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const q = Math.hypot(b.minX + j * sx - p.x, b.minZ + i * sz - p.z) - p.width / 2;
        if (q < over[i * cols + j]) over[i * cols + j] = q;
      }
    }
  }
  const padGap = (x, z) => {
    let best = 1e3;
    for (const q of [track.pad, track.entrance]) {
      if (q) best = Math.min(best, Math.hypot(Math.max(q.minX - x, 0, x - q.maxX), Math.max(q.minZ - z, 0, z - q.maxZ)));
    }
    return best;
  };

  const ground = new Float32Array(rows * cols * 4);
  const full = strip(rows, cols, false, (i, j, o) => {
    o.x = b.minX + j * sx; o.z = b.minZ + i * sz;
    const k = i * cols + j;
    const s = track.surfaceAt(o.x, o.z);
    const near = Math.min(over[k], padGap(o.x, o.z));
    o.y = track.heightAt(o.x, o.z);
    if (near < 1.5) o.y -= isPaved(s) ? 0.4 : 0.25;
    else if (isPaved(s)) ground[k * 4 + 1] = 1;
    if (paved) ground[k * 4 + 1] = 1;
    if (s === 'gravel') ground[k * 4] = 1;
  });
  // Normals from the true height field, not from the lowered mesh.
  const p = full.attributes.position, nrm = new Float32Array(p.count * 3), o = { x: 0, y: 1, z: 0 };
  for (let i = 0; i < p.count; i++) {
    track.normalAt(p.getX(i), p.getZ(i), o);
    nrm[i * 3] = o.x; nrm[i * 3 + 1] = o.y; nrm[i * 3 + 2] = o.z;
    if (track.tilt && ground[i * 4 + 1] === 0) ground[i * 4 + 3] = steepness(o);
  }
  full.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  full.setAttribute('aGround', new THREE.BufferAttribute(ground, 4));
  worldUv(full, 0.25);
  cover(full);
  trash.push(full);
  // Tiles share the vertex buffers and only split the index, so culling costs no memory.
  const TILE = 48;
  for (let i0 = 0; i0 < rows - 1; i0 += TILE) {
    for (let j0 = 0; j0 < cols - 1; j0 += TILE) {
      const i1 = Math.min(rows - 1, i0 + TILE), j1 = Math.min(cols - 1, j0 + TILE);
      const idx = new Uint32Array((i1 - i0) * (j1 - j0) * 6);
      let k = 0, lo = Infinity, hi = -Infinity;
      for (let i = i0; i < i1; i++) {
        for (let j = j0; j < j1; j++) {
          const a = i * cols + j, c = a + cols;
          idx[k++] = a; idx[k++] = c; idx[k++] = a + 1; idx[k++] = a + 1; idx[k++] = c; idx[k++] = c + 1;
          const y = p.getY(a);
          if (y < lo) lo = y;
          if (y > hi) hi = y;
        }
      }
      const g = new THREE.BufferGeometry();
      for (const name in full.attributes) g.setAttribute(name, full.attributes[name]);
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      const c = new THREE.Vector3(b.minX + (j0 + j1) / 2 * sx, (lo + hi) / 2, b.minZ + (i0 + i1) / 2 * sz);
      g.boundingSphere = new THREE.Sphere(c, Math.hypot((j1 - j0) * sx, (i1 - i0) * sz, hi - lo) / 2 + 2);
      const mesh = new THREE.Mesh(g, material);
      mesh.receiveShadow = true;
      group.add(mesh);
      trash.push(g);
    }
  }

  // Hills: rings marching outward from the bounds.
  const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
  const RINGS = [-3, 4, 12, 24, 40, 60, 85, 115, 150, 190, 240, 300, 370, 450, 560, 700];
  const M = 260, per = 2 * (w + d);
  const rim = (t, out) => {
    let s = ((t % 1) + 1) % 1 * per;
    if (s < d) { out.x = b.maxX; out.z = b.minZ + s; return; }
    s -= d;
    if (s < w) { out.x = b.maxX - s; out.z = b.maxZ; return; }
    s -= w;
    if (s < d) { out.x = b.minX; out.z = b.maxZ - s; return; }
    out.x = b.minX + (s - d); out.z = b.minZ;
  };
  const r = { x: 0, z: 0 };
  const tilt = track.tilt;
  /** A pass: the mountain plane goes on beyond the bounds, the valley floor levels out. */
  const planeBeyond = (x, z, qx, qz) => {
    const d = tilt.a * (x - qx) + tilt.b * (z - qz);
    return d > 0 ? Math.min(d, 260) : -40 * (1 - Math.exp(d / 40));
  };
  const hillAt = (x, z, dist, base, plane = 0) => {
    if (paved) return base;
    if (tilt) {
      const big = fbm2(x * 0.0042 + 40, z * 0.0042 + 40, 4, 0, 3);
      const small = fbm2(x * 0.03 + 9, z * 0.03 + 9, 3, 0, 8);
      return base + plane + smooth(6, 330, dist) * (big - 0.35) * 80 + smooth(0, 40, dist) * (small - 0.4) * 1.6;
    }
    const rise = smooth(6, 330, dist);
    const big = fbm2(x * 0.0042 + 40, z * 0.0042 + 40, 4, 0, 3);
    const small = fbm2(x * 0.03 + 9, z * 0.03 + 9, 3, 0, 8);
    return base * (1 - rise) + rise * (8 + 105 * Math.pow(big, 1.35)) + smooth(0, 40, dist) * (small - 0.4) * 1.6;
  };
  const forest = new Float32Array(M * RINGS.length * 4);
  const hills = strip(M, RINGS.length, true, (i, j, out) => {
    rim(i / M, r);
    const dx = r.x - cx, dz = r.z - cz, l = Math.hypot(dx, dz);
    const dist = RINGS[j];
    out.x = r.x + dx / l * dist; out.z = r.z + dz / l * dist;
    const qx = Math.min(b.maxX, Math.max(b.minX, out.x)), qz = Math.min(b.maxZ, Math.max(b.minZ, out.z));
    const base = track.heightAt(qx, qz);
    out.y = dist <= 0 ? base - 0.6 : hillAt(out.x, out.z, dist, base, tilt ? planeBeyond(out.x, out.z, qx, qz) : 0);
    if (paved) forest[(i * RINGS.length + j) * 4 + 1] = 1;
    else forest[(i * RINGS.length + j) * 4 + 2] = clamp01((tilt ? 0.45 : 0.08) + smooth(60, 240, dist) * 0.5 + (fbm2(out.x * 0.009, out.z * 0.009, 3, 0, 12) - 0.5) * 2.6);
  });
  hills.computeVertexNormals();
  hills.setAttribute('aGround', new THREE.BufferAttribute(forest, 4));
  worldUv(hills, 0.25);
  cover(hills);
  trash.push(hills);
  group.add(new THREE.Mesh(hills, material));
  scene.add(group);

  return {
    material,
    /** Fill the ground attributes of a shoulder mesh from the track surface. */
    fillAttr(g) {
      const q = g.attributes.position, a = new Float32Array(q.count * 4), n = { x: 0, y: 1, z: 0 };
      for (let i = 0; i < q.count; i++) {
        const x = q.getX(i), z = q.getZ(i);
        if (paved) a[i * 4 + 1] = 1;
        else if (track.surfaceAt(x, z) === 'gravel') a[i * 4] = 1;
        if (pass) { track.normalAt(x, z, n); a[i * 4 + 3] = steepness(n); }
      }
      g.setAttribute('aGround', new THREE.BufferAttribute(a, 4));
      cover(g);
    },
    /** Ground height anywhere, also on the hills outside the bounds. */
    heightAt(x, z) {
      if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) return track.heightAt(x, z);
      const qx = Math.min(b.maxX, Math.max(b.minX, x)), qz = Math.min(b.maxZ, Math.max(b.minZ, z));
      const dx = x - cx, dz = z - cz, l = Math.hypot(dx, dz);
      const t = Math.min(dx ? Math.abs((qx === x ? Infinity : (qx - cx) / dx)) : Infinity, dz ? Math.abs(qz === z ? Infinity : (qz - cz) / dz) : Infinity);
      return hillAt(x, z, l * (1 - Math.min(1, t)), track.heightAt(qx, qz), tilt ? planeBeyond(x, z, qx, qz) : 0);
    },
    dispose() { scene.remove(group); for (const t of trash) t.dispose(); },
  };
}
