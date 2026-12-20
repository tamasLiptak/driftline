// Lamps with real depth: openings cut into the skin (Body.cuts, shell.js), a dark housing behind them, reflector
// bowls and lenses as geometry, a clear cover flush with the skin. The openings are data: DESIGNS[id].cuts.
// Lit parts go into the `head` and `tail` buckets, so switching lamps, remote cars and ghosts work as before.
import * as THREE from 'three';

/**
 * Cells of the 512 x 288 lamp pictures (lampPicture() in paint.js): reflector or ring left, lens right, below them a
 * strip from dark to bright metal for the housing walls.
 */
const CELL = { left: 0.25, right: 0.75 }, HALF = [0.245, 0.435], MID = 1 - 128 / 288, STRIP = 1 - 272 / 288;

/**
 * Round part turned from [radius, depth] pairs, outermost first, facing +z; UVs lie flat on one picture cell,
 * the picture's circle touches the cell edges at radius `full`.
 */
function turned(pts, cell, full, seg = 32) {
  const g = new THREE.LatheGeometry(pts.map(([r, z]) => new THREE.Vector2(Math.max(r, 1e-5), z)), seg).rotateX(Math.PI / 2);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, CELL[cell] + p.getX(i) / full * HALF[0], MID + p.getY(i) / full * HALF[1]);
  return g;
}

/** Glass dome of radius r, its rim at depth z, `h` high. */
const dome = (r, z, h, n = 8) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n * Math.PI / 2; return [r * Math.cos(t), z + h * Math.sin(t)]; });
/** Reflector bowl from the rim radius r at depth 0 down to the neck. */
const bowl = (r, neck, deep, n = 8) => Array.from({ length: n + 1 }, (_, i) => { const q = r + (neck - r) * (i / n); return [q, -deep * (1 - ((q - neck) / (r - neck)) ** 2)]; });

/** Puts a +z part at `at` (Vector3), turned by yaw (outwards, rad) and tilted up by pitch. */
const place = (g, at, yaw, pitch = 0) => g.rotateX(-pitch).rotateY(yaw).translate(at.x, at.y, at.z);

/** Housing and seam every lamp shares. `lit`: bucket of the metal walls (with a lamp picture), black without. */
function shell(k, cut, depth, lit = null) {
  const { body, out } = k;
  /** Metal shade along the depth: the u of the strip per row. */
  const shade = (g, rows) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) { const t = uv.getY(i) * (rows.length - 1), a = Math.min(rows.length - 2, Math.floor(t)); uv.setXY(i, rows[a] + (rows[a + 1] - rows[a]) * (t - a), STRIP); } return g; };
  const wall = body.loft(cut, [[1, 0.0005], [0.975, -depth * 0.22], [0.95, -depth * 0.25], [0.9, -depth]]);
  const back = body.loft(cut, [[0.9, -depth], [0.5, -depth], [0.02, -depth]]);
  if (lit) out[lit].add(shade(wall, [0.1, 0.95, 0.85, 0.3]), true).add(shade(back, [0.3, 0.16, 0.12]), true);
  else out.dark.add(wall, true).add(back, true);
  out.trim.add(body.loft(cut, [[1, 0.0012, 0.0045], [1, 0.0012]]), true);
}

/**
 * Headlamp with round units in a metal housing. `bulbs`: [s, y, radius, kind] along the nose, kind is 'projector',
 * 'reflector' or 'amber' (indicator).
 */
export function headLamp(k, cut, { depth, bulbs }) {
  const { body, out } = k, at = new THREE.Vector3(), n = new THREE.Vector3();
  shell(k, cut, depth, 'head');
  for (const [s, y, r, kind] of bulbs) {
    body.wall(s, y, -depth * 0.42, at); body.wallNormal(s, y, n);
    const yaw = Math.atan2(n.x, n.z) * 0.6;
    const put = (g) => place(g, at, yaw);
    if (kind === 'projector') {
      out.chrome.add(put(turned([[r, -0.004], [r, 0.002], [r * 0.95, 0.004], [r * 0.9, 0], [r * 0.82, -0.014], [r * 0.7, -0.018]], 'left', r)), true);
      out.trim.add(put(turned([[r * 0.72, -0.018], [r * 0.7, 0.002], [r * 0.64, 0.002]], 'left', r)), true);
      out.head.add(put(turned(dome(r * 0.65, -0.002, r * 0.3), 'right', r * 0.65)), true);
    } else {
      out.chrome.add(put(turned([[r, -0.004], [r * 1.0, 0.002], [r * 0.95, 0.003], [r * 0.93, 0]], 'left', r)), true);
      const deep = r * 0.6;
      (kind === 'amber' ? out.chrome : out.head).add(put(turned(bowl(r * 0.94, r * 0.16, deep), 'left', r * 0.94)), true);
      if (kind === 'amber') out.lampAmber.add(put(turned(dome(r * 0.8, -deep * 0.45, r * 0.6, 6), 'right', r, 20)), true);
      else out.head.add(put(turned(dome(r * 0.2, -deep, r * 0.42, 5), 'right', r * 0.62, 16)), true);
    }
  }
  out.lens.add(body.loft(cut, [[1, 0.0006], [0.75, 0.0015], [0.5, 0.002], [0.25, 0.002], [0.02, 0.002]], { smooth: true }), true);
}

/** Round tail lamp: chrome ring, red outer lens with a raised lip, dark groove, bright core lens. */
export function tailLamp(k, cut, depth = 0.03) {
  const { body, out } = k, [s, y] = cut.c, r = cut.r * 0.985, at = new THREE.Vector3(), n = new THREE.Vector3();
  shell(k, cut, depth);
  const L = body.outline.length;
  body.wall(L - s, y, 0, at); body.wallNormal(L - s, y, n);
  // The part faces +z in its own space; n points backwards, so the turn is about half a circle.
  const yaw = Math.atan2(n.x, n.z), pitch = Math.asin(n.y), put = (g) => place(g, at, yaw, pitch);
  out.chrome.add(put(turned([[r, -0.012], [r, 0.003], [r * 0.97, 0.005], [r * 0.935, 0.002], [r * 0.92, -0.01]], 'left', r, 40)), true);
  const rim = r * 0.925, groove = r * 0.5;
  out.tail.add(put(turned([[rim, -0.009], [rim * 0.97, -0.002], [rim * 0.9, 0.0025], [rim * 0.78, 0.004], [rim * 0.66, 0.002], [groove * 1.03, -0.005], [groove, -0.013]], 'left', r, 40)), true);
  out.tail.add(put(turned(dome(groove * 0.88, -0.013, 0.0165), 'right', groove * 0.88, 32)), true);
}
