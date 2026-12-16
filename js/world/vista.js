// Far view of a pass: layered ridgelines fading into the haze, mist lying in the valley, and a small
// village at the foot of the road with lit windows plus scattered house lights down in the valley.
// Cheap on purpose: a few big meshes, one instanced house set, one points cloud.
import * as THREE from 'three';
import { seeded, fbm2 } from './noise.js';
import { matteMaterial } from './matte.js';
import { merge } from './instances.js';

/**
 * @param {THREE.Scene} scene
 * @param {object} track contract Track (a pass)
 * @param {{ heightAt(x, z): number }} terrain
 * @param {'low'|'medium'|'high'} quality
 * @param {object} mood Mood
 * @returns {{ update(dt, focus): void, dispose(): void }}
 */
export function createVista(scene, track, terrain, quality, mood = {}) {
  const group = new THREE.Group();
  group.name = 'vista';
  const trash = [];
  const keep = (x) => { trash.push(x); return x; };
  const rnd = seeded(2601);
  const b = track.bounds;
  const pts = track.points, first = pts[0], last = pts[pts.length - 1];
  const low = Math.min(first.y, last.y), high = Math.max(first.y, last.y);
  // Downhill direction of the whole road: the valley opens that way.
  let vx = last.x - first.x, vz = last.z - first.z;
  const vl = Math.hypot(vx, vz) || 1; vx /= vl; vz /= vl;

  const fog = new THREE.Color(mood.fog?.color ?? '#808890');
  const horizon = mood.sky?.horizon ? new THREE.Color().copy(mood.sky.horizon) : fog.clone();
  const lin = (c) => c.clone();

  let ridges = null;
  // ---- ridgelines: three rings of silhouettes, nearer ones darker and higher
  {
    const rings = quality === 'low' ? 2 : 3;
    const pos = [], col = [];
    const SEG = 220;
    for (let r = 0; r < rings; r++) {
      const radius = 1020 + r * 190; // around the camera, inside its far plane (1500)
      const base = low - 120;
      const top = high + 120 + (rings - r) * 90;
      const near = r / Math.max(1, rings - 1); // 0 nearest .. 1 farthest
      const dark = lin(fog).multiplyScalar(0.55 + near * 0.25).lerp(horizon, 0.08 + near * 0.3);
      const foot = lin(fog).lerp(horizon, 0.25);
      for (let i = 0; i < SEG; i++) {
        for (const k of [i, i + 1]) {
          const a = (k / SEG) * Math.PI * 2;
          const dx = Math.cos(a), dz = Math.sin(a);
          // Lower toward the valley so the view down the pass stays open.
          const open = Math.max(0, dx * vx + dz * vz);
          const h = fbm2(a * 3.2 + r * 11, r * 4.7, 5, 0, 900 + r) * (top - base) * (1 - open * 0.75) + base + 40;
          pos.push(dx * radius, base - 200, dz * radius, dx * radius, h, dz * radius);
          col.push(foot.r, foot.g, foot.b, dark.r, dark.g, dark.b);
        }
      }
    }
    // Triangle strip pairs into an index list.
    const idx = [];
    for (let q = 0; q < pos.length / 3; q += 4) idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3);
    const g = keep(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, keep(new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide, depthWrite: true })));
    m.renderOrder = -5;
    m.frustumCulled = false;
    group.add(m);
    ridges = m;
  }

  // ---- mist: soft sheets in the valley below the road
  {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(128, 128);
    for (let y = 0; y < 128; y++) {
      for (let x = 0; x < 128; x++) {
        const u = x / 128 - 0.5, v = y / 128 - 0.5;
        const edge = Math.max(0, 1 - Math.hypot(u, v) * 2);
        const n = fbm2(x / 128 * 4, y / 128 * 4, 4, 4, 77);
        const i = (y * 128 + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
        img.data[i + 3] = Math.max(0, Math.min(255, edge * edge * (n - 0.3) * 520));
      }
    }
    ctx.putImageData(img, 0, 0);
    const t = keep(new THREE.CanvasTexture(c));
    t.colorSpace = THREE.SRGBColorSpace;
    const mat = keep(new THREE.MeshBasicMaterial({
      map: t, color: lin(fog).lerp(horizon, 0.35).multiplyScalar(1.15), transparent: true, opacity: 0.55, depthWrite: false, fog: false,
    }));
    const sheet = keep(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
    const layers = quality === 'low' ? 1 : 3;
    for (let k = 0; k < layers; k++) {
      const m = new THREE.Mesh(sheet, mat);
      const d = 260 + k * 330;
      m.position.set(last.x + vx * d + (rnd() - 0.5) * 300, low - 70 - k * 45, last.z + vz * d + (rnd() - 0.5) * 300);
      m.scale.set(1500 + k * 500, 1, 900 + k * 300);
      m.rotation.y = Math.atan2(vx, vz) + (rnd() - 0.5) * 0.4;
      m.renderOrder = -4;
      group.add(m);
    }
  }

  // ---- village at the foot of the road: houses with dark tiled roofs, lit windows
  let houses = 0;
  {
    const wall = keep(matteMaterial({ color: '#b8afa0' }));
    const roof = keep(matteMaterial({ color: '#3a3d42' }));
    const glow = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.0, 0.9) }));
    const body = keep(new THREE.BoxGeometry(7, 5.7, 9).translate(0, 1.35, 0)); // reaches 1.5 m into sloped ground
    const r1 = new THREE.CylinderGeometry(0.01, 6.2, 2.6, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 1.35).translate(0, 5.5, 0);
    const roofGeo = keep(merge([r1]));
    const win = keep(merge([-2, 0.8, 3].map((z) => new THREE.PlaneGeometry(1.1, 0.9).rotateY(Math.PI / 2).translate(3.52, 2.4, z))));
    const items = [];
    const proj = { dist: 0, lateral: 0, index: 0, offRoad: false };
    const end = track.pointAt(track.length);
    for (let tries = 0; tries < 8000 && items.length < (quality === 'low' ? 14 : 28); tries++) {
      const a = rnd() * Math.PI * 2, d = 30 + Math.sqrt(rnd()) * 460;
      const x = end.x + end.tx * 60 + Math.cos(a) * d, z = end.z + end.tz * 60 + Math.sin(a) * d;
      track.project(x, z, undefined, proj);
      if (Math.abs(proj.lateral) < 28) continue;
      if (x > b.minX - 5 && x < b.maxX + 5 && z > b.minZ - 5 && z < b.maxZ + 5 && Math.abs(proj.lateral) < 45) continue;
      const e = track.entrance; // the run-out after the finish stays clear, with a margin
      if (e && x > e.minX - 14 && x < e.maxX + 14 && z > e.minZ - 14 && z < e.maxZ + 14) continue;
      if (items.some((h) => Math.hypot(h.x - x, h.z - z) < 16)) continue;
      // On the valley floor: about the height of the finish, on flat ground.
      const y = terrain.heightAt(x, z);
      if (Math.abs(y - end.y) > 14) continue;
      if (Math.abs(terrain.heightAt(x + 5, z) - y) > 1.6 || Math.abs(terrain.heightAt(x, z + 5) - y) > 1.6) continue;
      items.push({ x, z, y, yaw: Math.atan2(end.tx, end.tz) + Math.round(rnd() * 3) * (Math.PI / 2) + (rnd() - 0.5) * 0.25, s: 0.8 + rnd() * 0.5 });
    }
    houses = items.length;
    if (items.length) {
      const mk = (geo, mat) => {
        const mesh = new THREE.InstancedMesh(geo, mat, items.length);
        const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
        items.forEach((h, i) => mesh.setMatrixAt(i, m4.compose(p.set(h.x, h.y - 0.3, h.z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), h.yaw), s.setScalar(h.s))));
        mesh.computeBoundingSphere();
        group.add(mesh);
        return mesh;
      };
      mk(body, wall); mk(roofGeo, roof);
      const w = mk(win, glow);
      // Only some houses have their lights on.
      const dark = new THREE.Color(0.05, 0.05, 0.06), lit = new THREE.Color(1, 1, 1);
      items.forEach((_, i) => w.setColorAt(i, rnd() < 0.65 ? lit : dark));
    }
  }

  // ---- house lights scattered in the valley far below
  {
    const pos = [], col = [];
    const n = quality === 'low' ? 60 : quality === 'high' ? 220 : 140;
    for (let i = 0; i < n; i++) {
      const d = 380 + rnd() * 900, a = Math.atan2(vz, vx) + (rnd() - 0.5) * 1.8;
      const x = last.x + Math.cos(a) * d, z = last.z + Math.sin(a) * d;
      pos.push(x, Math.min(terrain.heightAt(x, z), low - 60) + 2, z);
      const warm = 0.7 + rnd() * 0.6;
      col.push(1.6 * warm, 1.05 * warm, 0.5 * warm);
    }
    const g = keep(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const lights = new THREE.Points(g, keep(new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false })));
    lights.renderOrder = -3;
    group.add(lights);
  }

  scene.add(group);
  return {
    houses,
    update(dt, focus) { void dt; if (ridges && focus) ridges.position.set(focus.x, 0, focus.z); },
    dispose() {
      scene.remove(group);
      group.traverse((o) => { if (o.isInstancedMesh) o.dispose(); });
      for (const t of trash) t.dispose();
    },
  };
}
