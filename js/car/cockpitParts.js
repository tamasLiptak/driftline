// Parts the cabins of the cars share: pictures with their own material, vents, gear boot, pedals, door cards.
// Body space; `B` holds one bucket per material (cockpit.js).
import * as THREE from 'three';
import { roundBox } from './shell.js';
import { loftRings } from './solids.js';

export const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

export function texture(c) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Meshes with their own material, and everything that has to be disposed with them. */
export function ownParts() {
  const own = { geos: [], mats: [], textures: [], group: new THREE.Group() };
  const mesh = (g, m) => { own.geos.push(g); if (!own.mats.includes(m)) own.mats.push(m); const o = new THREE.Mesh(g, m); o.receiveShadow = true; own.group.add(o); return o; };
  /** Plate with a canvas picture `c`: colour in its left half, lit parts in the right one. */
  const picture = (g, c, { glow = 0.9, roughness = 0.42 } = {}) => {
    const pic = texture(c), lit = pic.clone();
    pic.repeat.set(0.5, 1); lit.repeat.set(0.5, 1); lit.offset.set(0.5, 0);
    own.textures.push(pic, lit);
    return mesh(g, new THREE.MeshStandardMaterial({ map: pic, emissiveMap: lit, emissive: '#ffffff', emissiveIntensity: glow, roughness }));
  };
  return { own, mesh, picture };
}

/** Air vent facing the driver: frame, black throat, slats (lying, or `upright`) and a turning wheel. */
export function vent(B, x, y, z, w, h, { slats = 4, upright = false, frame = 'dark' } = {}) {
  B[frame].add(roundBox(w + 0.014, h + 0.014, 0.014, 0.006, 2).translate(x, y, z));
  B.dark.add(roundBox(w, h, 0.004, 0.002, 1).translate(x, y, z - 0.0075));
  for (let k = 0; k < slats; k++) {
    if (upright) B.metal.add(roundBox(0.0035, h - 0.004, 0.012, 0.0014, 1).rotateY(0.3).translate(x + (k - (slats - 1) / 2) * w / slats, y, z - 0.008));
    else B.metal.add(roundBox(w - 0.004, 0.0035, 0.012, 0.0014, 1).rotateX(0.35).translate(x, y + (k - (slats - 1) / 2) * h / slats, z - 0.008));
  }
  B.metal.add(roundBox(0.007, h * 0.5, 0.012, 0.003, 1).translate(x, y, z - 0.013));
}

/** Pleated boot of a gear lever on the point `g0`, square at the foot. */
export function gearBoot(B, uv, g0, { bucket = 'panel', height = 0.082, width = 0.0355, pleats = 7 } = {}) {
  B[bucket].add(uv(loftRings(20, 24, (i, j) => {
    const t = i / 19, a = j / 24 * Math.PI * 2, sq = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) ** (0.85 * (1 - t)), r = width * sq * (1 - t) ** 0.75 + 0.0125 + 0.0028 * Math.sin(t * Math.PI * pleats) * (1 - t);
    return [g0.x + Math.cos(a) * r, g0.y + height * t, g0.z + Math.sin(a) * r - 0.014 * t];
  })));
}

/** Clutch, brake and throttle on their arms. */
export function pedals(B, floor, z) {
  for (const [x, w, h] of [[0.43, 0.06, 0.07], [0.33, 0.065, 0.07], [0.235, 0.05, 0.13]]) {
    B.metal.add(roundBox(w, h, 0.01, 0.006, 2).rotateX(-0.5).translate(x, floor + 0.13, z + 0.34));
    B.dark.add(roundBox(0.014, 0.2, 0.014, 0.004, 1).rotateX(0.5).translate(x, floor + 0.2, z + 0.38));
  }
}

/** Side walls of the foot wells, from the door to the bulkhead. */
export function footWalls(B, uv, { top, floor, side, z }) {
  for (const s of [1, -1]) B.panel.add(uv(roundBox(0.03, top - floor, 0.5, 0.008, 2).translate(s * (side - 0.03), (top + floor) / 2, z)));
}

/**
 * Moulded door skin of side `s` (+1 left). `card(h, z)` says how far it stands into the cabin at height h (0..1 of the
 * door). Returns `x(h, z, off)`, the inner face, and `skin(h0, h1, zBack, zFront, off, nu, nv)`, a piece of that face.
 */
export function doorSkin({ seat, surface, s, card }) {
  const { side, floor, belt } = seat, H = belt - floor;
  const x = (h, z, off = 0) => s * (side - 0.012 - card(h, z) - off), inward = (n) => n.x * s < 0;
  const skin = (h0, h1, a, b, off, nu = 40, nv = 30) => surface(nu, nv, (u, v, o) => { const z = a + (b - a) * u, h = h0 + (h1 - h0) * v; o.set(x(h, z, off), floor + H * h + 0.014 * smooth(0.97, 1, h), z); }, inward);
  return { x, skin, H };
}

/** Round door speaker at (x, y, z) on side `s`. */
export function speaker(B, s, x, y, z, r = 0.068) {
  B.dark.add(new THREE.CylinderGeometry(r, r + 0.004, 0.01, 32).rotateZ(Math.PI / 2).translate(x, y, z));
  for (const k of [0.97, 0.66, 0.35]) B.metal.add(new THREE.TorusGeometry(r * k, 0.0016, 6, 32).rotateY(Math.PI / 2).translate(x - s * 0.0055, y, z));
}
