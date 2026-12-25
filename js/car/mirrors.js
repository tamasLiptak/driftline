// The mirrors of the cockpit view: one wide picture of what is behind the car, drawn once and shared by the rear-view mirror
// and both door mirrors. Each glass shows its own part of it, turned over left to right (mirrorCrop).
//
// The picture holds linear light like the scene target of js/fx/post.js. The glass is part of the scene, so tone mapping, grade
// and bloom run over it once, together with everything else on the screen.
// Drawing it compiles nothing: it is the same scene object with a shorter list of children. Lights, fog and haze stay, and so
// does every program. Shadow maps are used as they are.
import * as THREE from 'three';

const HALF = Math.tan(78 * Math.PI / 360);   // half the width of the picture, m at 1 m distance
const WIDE = 4;                              // width of the picture : its height
const TILT = 0.035;                          // rad the camera looks down: the road and the other cars matter, not the sky
const NEAR = 0.3, FAR = 700;                 // m; the sky dome ignores the far limit (js/world/sky.js)
const REACH = 130;                           // m from the edge of a piece of the world; the wide land and the mountains reach farther by their size
const WOOD = 200;                            // m for trees: they stand in few draws
const SEEN = 0.8;                            // px, radius: what is smaller in the picture is not worth a draw
const UNDERGROWTH = 30;                      // m up to which bushes and grass are drawn
const PAUSE = 1 / 36;                        // s at least between two pictures, however fast the screen is
const LIST = 10, TURN = Math.cos(0.2);       // m the car moves, or how far it turns, before the list is made again
const JUMP = 15;                             // m between two frames: the car was put somewhere else
const FINE = 35;                             // m up to which a tree has leaves; behind that it is a shape of a few triangles
const WEDGE = Math.cos(1.05);                // trees within this angle around the way back are in the list: half the picture and TURN
const PART = 7;                              // px, radius: smallest part of another car worth a draw
const END = 1;                               // m behind the middle of another car, from where its body hides small parts and the far wheels
const LIGHT = 0.8;                           // share of the light a mirror gives back
const DAZZLE = 2.6;                          // brightest a lamp in the glass gets: it glows, but it does not burn out

/** Part of the picture per mirror, from the left to the right edge of the glass as the driver sees it, and its middle height. */
const PARTS = { left: [1, 0.67, 0.5], inner: [0.67, 0.33, 0.46], right: [0.33, 0, 0.5] };
/** Width : height of a glass whose shape nobody gave. */
const SHAPE = { left: 1.6, inner: 4.7, right: 1.6 };

/**
 * Part of the wide picture that one mirror shows. A place (u, v) on the glass, 0..1 from its lower left corner as the driver
 * sees it, shows the picture at offset + repeat * (u, v). repeat.x is negative: a mirror turns left and right over.
 * @param {'inner'|'left'|'right'} name
 * @param {number} [aspect] width : height of the glass, so nothing looks stretched
 * @returns {{ offset: THREE.Vector2, repeat: THREE.Vector2 }}
 */
export function mirrorCrop(name, aspect = SHAPE[name]) {
  const [from, to, mid] = PARTS[name];
  let w = to - from, h = -w * WIDE / aspect;
  if (h > 1) { w /= h; h = 1; }                                       // a glass higher than the picture: a narrower part
  return { offset: new THREE.Vector2((from + to - w) / 2, Math.min(Math.max(mid - h / 2, 0), 1 - h)), repeat: new THREE.Vector2(w, h) };
}

/**
 * Lay the uv of a flat glass over its whole face: u from its left to its right edge as the driver sees it, v upward. Call it
 * when the glass stands in its place in the car (+x is the left side).
 * @param {THREE.BufferGeometry} g changed and returned
 */
export function fitGlass(g) {
  g.computeBoundingBox();
  const { min, max } = g.boundingBox, p = g.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    uv[i * 2] = (max.x - p.getX(i)) / (max.x - min.x);
    uv[i * 2 + 1] = (p.getY(i) - min.y) / (max.y - min.y);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

const VERT = /* glsl */`
  precision highp float;
  uniform mat4 modelViewMatrix, projectionMatrix;
  in vec3 position;
  in vec2 uv;
  out vec2 vGlass;
  out float vSide;                 // which side of the car: + left, - right
  void main() {
    vGlass = uv;
    vSide = position.x;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAG = /* glsl */`
  precision highp float;
  uniform sampler2D uPicture;
  uniform float uOn, uPair;        // uOn 1: there is a picture; uPair 1: the glasses of both doors in one mesh
  uniform vec4 uLeft, uRight;      // offset and repeat of the glass on each side
  uniform vec3 uAir, uSky;
  uniform vec4 uTube;              // light of the lamps of a tunnel, and how deep inside the car is, 0..1
  uniform float uScreen;           // 1: drawn right to the screen, without js/fx/post.js behind it
  in vec2 vGlass;
  in float vSide;
  out vec4 color;
  float hill(float x) { return 0.5 + 0.28 * sin(x * 3.1 + 0.6) + 0.14 * sin(x * 8.3) + 0.08 * sin(x * 23.0 + 1.0); }
  // A road between trees under the present sky, for a glass without a picture. at: m to the side and up at 1 m distance.
  vec3 still(vec2 at) {
    vec3 sky = mix(uAir, uSky, smoothstep(0.0, 0.25, at.y)), light = mix(uAir, uSky, 0.5);
    light = mix(vec3(dot(light, vec3(0.2126, 0.7152, 0.0722))), light, 0.45);   // the ground is less blue than the sky
    float soft = fwidth(at.y) + 0.002, top = 0.008 + 0.05 * hill(at.x * 2.0) * (0.35 + 2.5 * at.x * at.x);
    vec3 c = mix(mix(light * vec3(0.13, 0.17, 0.1), uAir, 0.22), sky, smoothstep(top - soft, top + soft, at.y));
    if (at.y < 0.0) {
      float away = 1.1 / max(-at.y, 0.002), side = abs(at.x * away + 0.8), edge = fwidth(side) + 0.08;
      vec3 ground = light * mix(vec3(0.2), vec3(0.13, 0.17, 0.1), smoothstep(3.6 - edge, 3.6 + edge, side));
      ground += light * 0.3 * smoothstep(0.1 + edge, 0.02, abs(side - 3.2)) * min(1.0, 0.1 / edge);
      c = mix(ground, c, smoothstep(30.0, 260.0, away));
    }
    return mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 0.7);
  }
  // The same inside a tunnel (js/world/expressway): road, pale walls, dark ceiling, two rows of lamps.
  vec3 tunnel(vec2 at) {
    float up = at.y > 0.0 ? 5.2 / max(at.y, 1e-4) : 1.1 / max(-at.y, 1e-4), aside = 9.9 / max(abs(at.x), 1e-4), away = min(up, aside);
    float y = at.y * away + 1.1, x = abs(at.x * away), soft = fwidth(y) + 0.05;
    float c = aside < up ? mix(0.34, 0.09, smoothstep(3.0 - soft, 3.0 + soft, y)) : at.y > 0.0 ? 0.09 : 0.13;
    float px = fwidth(at.x) * away + 0.2, lamp = at.y > 0.0 ? smoothstep(px + 0.15, 0.1, abs(x - 4.6)) * smoothstep(1.2, 0.7, abs(fract(away / 12.0) - 0.5) * 12.0) : 0.0;
    return uTube.rgb * (c * 0.7 * (1.0 - 0.25 * smoothstep(60.0, 15.0, away) * (1.0 - cos(away * 0.5236))) * mix(1.0, 0.5, smoothstep(20.0, 160.0, away)) + 1.6 * lamp * smoothstep(120.0, 60.0, away));
  }
  void main() {
    vec4 part = uPair > 0.5 && vSide < 0.0 ? uRight : uLeft;
    vec2 g = vGlass * 2.0 - 1.0;
    // The glass is a little round: the picture bends and shrinks toward its edge.
    vec2 bent = g * (0.9 + 0.1 * dot(g, g) * 0.5), at = part.xy + part.zw * (bent * 0.5 + 0.5);
    vec3 c;
    if (uOn > 0.5) {
      c = max(texture(uPicture, at).rgb, 0.0);
      // Lamps that shine in: a soft limit instead of a white patch.
      float m = max(c.r, max(c.g, c.b)), over = max(m - 1.0, 0.0);
      c *= (min(m, 1.0) + over / (1.0 + over / ${(DAZZLE - 1).toFixed(2)})) / max(m, 1e-4);
    } else {
      vec2 way = vec2((1.0 - at.x * 2.0) * ${HALF.toFixed(4)}, (at.y * 2.0 - 1.0) * ${(HALF / WIDE).toFixed(4)} + 0.012);
      c = mix(still(way), tunnel(way), uTube.a);
    }
    // The edge of the glass is ground dark. Distance to a rounded box, in half heights.
    vec2 q = abs(g) * vec2(abs(part.z) * ${WIDE.toFixed(1)} / part.w, 1.0) - vec2(abs(part.z) * ${WIDE.toFixed(1)} / part.w, 1.0) + 0.8;
    float edge = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.8;
    c *= ${LIGHT.toFixed(2)} * (0.15 + 0.85 * smoothstep(-0.02, -0.1 - fwidth(edge), edge));
    color = vec4(uScreen > 0.5 ? pow(c / (c + 0.6), vec3(1.0 / 2.2)) : c, 1.0);
  }
`;

const NO_SKY = new THREE.Color(0.3, 0.31, 0.33), NO_AIR = new THREE.Color(0.1, 0.1, 0.11); // the garage: lamps above, dark walls

/**
 * The glass of a mirror. All of them share one program: a glass without a picture (Low, Medium, garage, other cars, the views
 * from outside) shows a still road under the sky of the scene it stands in. A raw material, because three.js builds a new
 * program of any other when the number of lamps is another one: garage, day, night, a player who joins. The geometry needs the uv of fitGlass().
 * @param {{ offset, repeat }|[left: { offset, repeat }, right: { offset, repeat }]} crop mirrorCrop() of this glass; a pair for
 *   both door mirrors in one mesh (each with the uv of fitGlass, the right one at x < 0)
 * @param {THREE.Texture|null} [texture] createMirrors().texture
 * @returns {THREE.RawShaderMaterial} userData.setPicture(texture|null) changes the picture and compiles nothing
 */
export function createMirrorGlass(crop, texture = null) {
  const pair = Array.isArray(crop), four = (c) => new THREE.Vector4(c.offset.x, c.offset.y, c.repeat.x, c.repeat.y);
  const m = new THREE.RawShaderMaterial({
    name: 'mirror glass', vertexShader: VERT, fragmentShader: FRAG, glslVersion: THREE.GLSL3,
    uniforms: {
      uPicture: { value: null }, uOn: { value: 0 }, uPair: { value: pair ? 1 : 0 },
      uLeft: { value: four(pair ? crop[0] : crop) }, uRight: { value: four(pair ? crop[1] : crop) },
      uAir: { value: NO_AIR.clone() }, uSky: { value: NO_SKY.clone() }, uScreen: { value: 0 }, uTube: { value: new THREE.Vector4() },
    },
  });
  m.color = new THREE.Color('#1b1e22');  // for the ghost (js/car/ghostView.js), which paints a plain copy of every material
  const u = m.uniforms;
  m.onBeforeRender = (renderer, scene) => {
    u.uAir.value.copy(scene.fog?.color ?? NO_AIR);
    u.uSky.value.copy(scene.userData.tone?.sky ?? NO_SKY);
    if (scene.userData.tube) u.uTube.value.copy(scene.userData.tube); else u.uTube.value.set(0, 0, 0, 0);
    u.uScreen.value = renderer.getRenderTarget() ? 0 : 1;
  };
  m.userData.setPicture = (t) => { u.uPicture.value = t; u.uOn.value = t ? 1 : 0; };
  m.userData.setPicture(texture);
  return m;
}

/** Let every mirror glass of a car show the picture of `mirrors`, or the still road with null (every view but the cockpit). */
export function showMirrors(group, mirrors) {
  group.traverse((o) => { if (o.isMesh) o.material.userData?.setPicture?.(mirrors?.texture ?? null); });
}

/** Other players and the ghost: they move, so they are looked up for every picture. */
const isCar = (o) => o.name === 'ghost' || o.name.startsWith('remote:');
const partsOf = new WeakMap();
/**
 * Add the parts of another car that show in the picture. A car is some 35 meshes: the small ones and those at its far end
 * (its tail lamps while its nose is in the mirror) are left out.
 * @param {THREE.Object3D} car its world matrices are up to date
 * @param {{x, y, z}} eye
 * @param {number} scale px in the picture of 1 m at 1 m distance
 * @param {THREE.Object3D[]} out
 */
export function addParts(car, eye, scale, out) {
  let parts = partsOf.get(car);
  if (!parts) { parts = []; car.traverse((o) => { if (o.isMesh) parts.push(o); }); partsOf.set(car, parts); }
  const middle = spot.setFromMatrixPosition(car.matrixWorld).distanceTo(eye);
  for (let i = 0; i < parts.length; i++) {
    const o = parts[i], g = o.geometry;
    if (!o.visible) continue;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const { center, radius } = g.boundingSphere, d = spot.copy(center).applyMatrix4(o.matrixWorld).distanceTo(eye);
    if (radius * scale < PART * d || (radius < 0.8 && d - middle > END)) continue;
    out.push(o);
  }
}
const spot = new THREE.Vector3();

/** See-through things right in the scene are drops, leaves and sparks around the player, but tire marks and the streaks of lamps lie on the road. */
const onRoad = (m) => !m.transparent || !!(m.uniforms?.tRoad || m.uniforms?.uWet);

/**
 * What the mirrors draw around a place, instead of the whole scene: every light (their count is part of every program), the
 * sky, and the world as far as it is large enough to be seen. Cars are left out: the own one is not in its mirrors, the
 * others are added for every picture. Trees are only collected.
 * @param {THREE.Scene} scene
 * @param {{x, z}} pos
 * @param {number} scale px in the picture of 1 m at 1 m distance
 * @param {number} reach m
 * @param {THREE.Object3D[]} out filled in the order of the scene
 * @param {THREE.InstancedMesh[]} trees filled with the meshes of the tree fields (js/world/treeField.js)
 */
export function collectBehind(scene, pos, scale, reach, out, trees) {
  out.length = trees.length = 0;
  const at = new THREE.Vector3();
  const walk = (o, world) => {
    if (!o.visible) return;
    if (o.isLight) { out.push(o); return; }
    if (o.name === 'trees') { if (world) trees.push(...o.children); return; }
    if (world && (o.isMesh || o.isPoints)) {
      const g = o.geometry, all = o.isInstancedMesh ? o.boundingSphere : g.boundingSphere;
      if (o.frustumCulled && all) {
        const k = o.matrixWorld.getMaxScaleOnAxis();
        at.copy(all.center).applyMatrix4(o.matrixWorld);
        const d = Math.max(1, Math.hypot(at.x - pos.x, at.z - pos.z) - all.radius * k);
        // Of a group of many the size of one counts.
        if (d > reach || (g.boundingSphere?.radius ?? all.radius) * k * scale < SEEN * d || (g.attributes.aTree && d > UNDERGROWTH)) return;
      }
      out.push(o);
      return;
    }
    for (const c of o.children) walk(c, world);
  };
  for (const o of scene.children) {
    if (isCar(o)) continue;
    let own = false;
    o.traverse((c) => { if (c.isSpotLight) own = true; });
    walk(o, !own && !((o.isMesh || o.isPoints) && !onRoad(o.material)));
  }
}

/**
 * The trees behind the car: one shape per kind of tree, a finer one near the car. Ten draws instead of one per shape and
 * detail, and only the trees the picture can show.
 */
function createTreesBehind() {
  let kinds = [];
  const clear = () => { for (const k of kinds) for (const m of k.meshes) { m.geometry.dispose(); m.dispose(); } kinds = []; };
  const make = (from, room) => {
    const g = new THREE.BufferGeometry();   // of its own: it shares the vertices, but not the buffer bindings, with the tree field
    Object.assign(g.attributes, from.geometry.attributes); g.setIndex(from.geometry.index);
    const m = new THREE.InstancedMesh(g, from.material, room);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(room * 3), 3);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false; m.matrixAutoUpdate = false;
    return m;
  };
  return {
    /** Put the trees behind `pos` into the row and append its meshes to out. (dx, dz): unit vector, the way the camera looks. */
    fill(trees, pos, dx, dz, reach, out) {
      if (trees.length && !kinds.some((k) => k.material === trees[0].material)) clear();
      for (const mesh of trees) {
        if (kinds.some((k) => k.material === mesh.material)) continue;
        const own = trees.filter((m) => m.material === mesh.material);
        const room = Math.min(2500, own.reduce((n, m) => Math.max(n, m.instanceMatrix.count), 0) * 2);
        const shape = (detail) => own.find((m) => m.renderOrder === detail) ?? mesh; // the tree field draws near details first
        kinds.push({ material: mesh.material, meshes: [make(shape(2), 200), make(shape(3), room)] });
      }
      for (const k of kinds) k.meshes[0].count = k.meshes[1].count = 0;
      for (const mesh of trees) {
        const k = kinds.find((o) => o.material === mesh.material), m = mesh.instanceMatrix.array, c = mesh.instanceColor.array;
        for (let i = 0, n = mesh.count; i < n; i++) {
          const x = m[i * 16 + 12] - pos.x, z = m[i * 16 + 14] - pos.z, d = Math.sqrt(x * x + z * z);
          if (d > reach || (d > 8 && x * dx + z * dz < WEDGE * d)) continue;
          const to = d < FINE && k.meshes[0].count < 200 ? k.meshes[0] : k.meshes[1], room = to.instanceMatrix.count;
          if (to.count >= room) continue;
          const j = to.count++, tm = to.instanceMatrix.array, tc = to.instanceColor.array;
          for (let e = 0; e < 16; e++) tm[j * 16 + e] = m[i * 16 + e];
          for (let e = 0; e < 3; e++) tc[j * 3 + e] = c[i * 3 + e];
        }
      }
      for (const k of kinds) {
        for (const m of k.meshes) {
          if (!m.count) continue;
          m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, m.count * 16); m.instanceMatrix.needsUpdate = true;
          m.instanceColor.clearUpdateRanges(); m.instanceColor.addUpdateRange(0, m.count * 3); m.instanceColor.needsUpdate = true;
          out.push(m);
        }
      }
    },
    dispose: clear,
  };
}

/**
 * @param {THREE.WebGLRenderer} renderer
 * @param {{ width: number, every: number }|null} settings tierSettings(tier).mirror
 * @returns {{ texture: THREE.Texture, crop(name: 'inner'|'left'|'right', aspect?: number): { offset: THREE.Vector2, repeat: THREE.Vector2 },
 *   update(scene: THREE.Scene, car: object, dt: number): void, warm(scene: THREE.Scene, car: object): void, dispose(): void }|null} null: this tier or this browser has no mirror
 */
export function createMirrors(renderer, settings) {
  if (!settings || !(renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'))) return null;
  const { width, every } = settings, height = Math.round(width / WIDE), scale = width / 2 / HALF;
  const target = new THREE.WebGLRenderTarget(width, height, {
    type: THREE.HalfFloatType, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
  });
  target.texture.name = 'mirrors';
  const camera = new THREE.PerspectiveCamera(2 * Math.atan(HALF / WIDE) * 180 / Math.PI, WIDE, NEAR, FAR);
  camera.matrixAutoUpdate = false;
  const x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3(), at = new THREE.Vector3();
  const down = new THREE.Matrix4().makeRotationX(-TILT);
  const world = [], trees = [], drawn = [], row = createTreesBehind();
  const listed = new THREE.Vector3(), looked = new THREE.Vector3(), last = new THREE.Vector3();
  let lights = [], known = null, frame = 0, since = 0;

  /** The camera sits where the driver's head is, in the middle of the car, and looks back. */
  function place(car) {
    x.copy(car.left); y.copy(car.up); z.copy(car.forward);
    const s = car.spec;
    at.copy(car.pos).addScaledVector(y, (s.height ?? 1.3) * 0.88 - (s.restHeight ?? 0.5)).addScaledVector(z, -0.3);
    camera.matrix.makeBasis(x, y, z).multiply(down).setPosition(at);
    camera.updateMatrixWorld(true);
  }

  /** Make the list of what stands behind the car: rarely, so a picture costs no walk through the whole scene. */
  function list(scene) {
    listed.copy(at); looked.copy(z);
    const far = scene.fog?.far ?? FAR, flat = Math.hypot(z.x, z.z) || 1;
    collectBehind(scene, at, scale, Math.min(REACH, far), world, trees);
    lights = world.filter((o) => o.isLight);
    row.fill(trees, at, -z.x / flat, -z.z / flat, Math.min(WOOD, far), world);
    known = scene;
  }
  /** False when a listed light went out of the scene: the car was changed, the list belongs to the old one. */
  const lit = () => { for (let i = 0; i < lights.length; i++) for (let o = lights[i]; o; o = o.parent) if (!o.visible) return false; return true; };

  function draw(scene, warm = false) {
    const { children, matrixWorldAutoUpdate } = scene;
    drawn.length = 0;
    for (let i = 0; i < world.length; i++) drawn.push(world[i]);
    for (let i = 0; i < children.length; i++) {
      const o = children[i];
      if (!o.visible || !isCar(o)) continue;
      o.updateMatrixWorld();
      addParts(o, at, scale, drawn);
    }
    // Smoke behind the car (js/fx/smoke.js), sorted for this camera. Its distance picture belongs to the screen, not to this one.
    const puffs = scene.userData.smoke, smoke = puffs?.userData.seenFrom?.(camera) ?? (warm ? puffs : null);
    const soft = smoke?.material.uniforms.uSoft, was = soft?.value, visible = smoke?.visible;
    if (smoke) { drawn.push(smoke); smoke.visible = true; }
    const before = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), level = renderer.getActiveMipmapLevel();
    const { autoClear } = renderer, shadows = renderer.shadowMap.autoUpdate;
    renderer.autoClear = true;
    renderer.shadowMap.autoUpdate = false;
    // The same scene object with a shorter list: lights, fog and haze stay, so every material keeps its program.
    scene.matrixWorldAutoUpdate = false;
    scene.children = drawn;
    if (soft) soft.value = 0;
    try {
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
    } finally {
      if (soft) soft.value = was;
      if (smoke) smoke.visible = visible;
      scene.children = children;
      scene.matrixWorldAutoUpdate = matrixWorldAutoUpdate;
      renderer.autoClear = autoClear;
      renderer.shadowMap.autoUpdate = shadows;
      renderer.setRenderTarget(before, face, level);
    }
  }

  return {
    texture: target.texture,
    crop: mirrorCrop,
    /** Draw the picture, on the frames the tier allows. Call it before the scene is drawn, only while the driver can see a mirror. */
    update(scene, car, dt) {
      place(car);
      const fresh = known !== scene || !lit() || at.distanceToSquared(last) > JUMP * JUMP;
      since += dt;
      if (dt > 0) frame++;
      if (!fresh && (frame < every || since < PAUSE)) return;
      frame = since = 0;
      if (fresh || at.distanceToSquared(listed) > LIST * LIST || z.dot(looked) < TURN) list(scene);
      last.copy(at);
      draw(scene);
    },
    /** One picture behind the loading screen, with an empty puff in it: the smoke is lit here, so it needs a program of its own. */
    warm(scene, car) {
      place(car);
      list(scene);
      last.copy(at);
      draw(scene, true);
    },
    dispose() {
      row.dispose();
      target.dispose();
    },
  };
}
