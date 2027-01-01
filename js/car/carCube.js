// The surroundings in the paint: a small cube picture of the world around the player's car, drawn a face at a time.
//
// Three steps per refresh:
// 1. shot: one face of the world (sky, land, road, walls, places, trees in their far shape) into a small flat target.
// 2. store: that shot goes into one of two cubes, with 1 / distance in alpha. The cubes take turns, so the older look of
//    every face stays until the new one has faded in.
// 3. compose: both cubes, moved from where their faces were drawn to where the car is now, make the cube the car mirrors.
// The distance lets a mirror picture slide past instead of jumping: a face may be several metres old when it is seen.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const NEAR = 0.3, FAR = 170;   // m; the sky dome ignores the far limit (js/world/sky.js)
const reachOf = (size) => Math.min(FAR, 100 + size * 0.4); // m: a coarse picture shows nothing of what is far away
const LIST = 10;               // m the car moves before the list of what is around it is made again
const SMALL = 0.7;              // m, radius: posts and reflectors below this are not worth a draw
const FINE = 26;               // m up to which a tree has leaves in the mirror; behind that it is a shape of a few triangles
const RISE = 0.5;              // m from the centre of mass up to about 1 m over the road
const JUMP = 12;               // m between two frames: the car was put somewhere else, draw all six faces
const CAP = 6;                 // brightest value a lamp may have in the mirror: a dot of 200 would blink on every edge

/** Order of the faces (+x, -x, +y, -y, +z, -z): opposite sides follow each other, so no side stays old for long. */
const ORDER = [0, 4, 2, 1, 5, 3];
const LISTS = new Map(), NONE = Object.freeze([]);

/**
 * Faces to draw in a frame.
 * @param {number} frame counts up by one
 * @param {{ faces: number, every: number }} set faces per refresh (1, 2, 3 or 6), frames between refreshes
 * @returns {readonly number[]} shared list, do not change
 */
export function nextFaces(frame, { faces, every }) {
  if (frame % every) return NONE;
  let lists = LISTS.get(faces);
  if (!lists) {
    lists = [];
    for (let i = 0; i < 6; i += faces) lists.push(Object.freeze(ORDER.slice(i, i + faces)));
    LISTS.set(faces, lists);
  }
  return lists[(frame / every) % lists.length];
}

/** Does the car mirror this child of the scene? The world, yes; cars (they carry headlights), ghosts, particles and marks, no. */
export function isMirrored(o) {
  if (/^(ghost|remote:|zoneMarks)/.test(o.name)) return false;
  if ((o.isMesh || o.isPoints) && o.material.transparent) return false;
  let car = false;
  o.traverse((c) => { if (c.isSpotLight) car = true; });
  return !car;
}

/**
 * What the cube draws around a place, instead of the whole scene: every light (their count is part of every program), the
 * sky, and the land, road, walls and places within reach. Small plants and posts are left out, trees come from createTreeRow.
 * @param {THREE.Scene} scene
 * @param {{x, z}} pos
 * @param {THREE.Object3D[]} out filled in the order of the scene
 * @param {THREE.InstancedMesh[]} trees filled with the meshes of the tree fields (js/world/treeField.js)
 * @param {number} [reach] m
 */
export function collectAround(scene, pos, out, trees, reach = FAR) {
  out.length = trees.length = 0;
  const at = new THREE.Vector3();
  const walk = (o, mirrored) => {
    if (!o.visible) return;
    if (o.isLight) { out.push(o); return; }
    if (o.name === 'trees') { if (mirrored) trees.push(...o.children); return; }
    if (mirrored && (o.isMesh || o.isPoints)) {
      const g = o.geometry, ball = o.isInstancedMesh ? o.boundingSphere : g.boundingSphere;
      if (o.frustumCulled && ball) {
        at.copy(ball.center).applyMatrix4(o.matrixWorld);
        const d = Math.hypot(at.x - pos.x, at.z - pos.z) - ball.radius * o.matrixWorld.getMaxScaleOnAxis();
        if (d > reach) return;
      }
      // Things without a shadow are the small ones; lamps (unlit material) stay, they are what one sees at night.
      const small = o.isInstancedMesh && !o.castShadow && !o.material.isMeshBasicMaterial && g.boundingSphere?.radius < SMALL;
      if (!small && !g.attributes.aTree) out.push(o);
      return;
    }
    for (const c of o.children) walk(c, mirrored);
  };
  for (const o of scene.children) walk(o, isMirrored(o));
}

/**
 * The trees in the mirror: one shape per kind of tree, a finer one near the car, taken from what the tree field shows now.
 * That is ten draws instead of sixty, with a tenth of the triangles.
 */
function createTreeRow() {
  let kinds = [];
  const make = (geometry, material, room) => {
    const m = new THREE.InstancedMesh(geometry, material, room);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(room * 3), 3);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false; m.receiveShadow = false;
    m.matrixAutoUpdate = false;
    return m;
  };
  const clear = () => { for (const k of kinds) for (const m of k.meshes) { m.geometry.dispose(); m.dispose(); } kinds = []; };
  // A shell with an id of its own: it shares the vertices, but not the buffer bindings, with the tree field.
  const shell = (g) => { const s = new THREE.BufferGeometry(); Object.assign(s.attributes, g.attributes); s.setIndex(g.index); return s; };
  return {
    /** Put the trees within reach of pos into the row and append its meshes to out. */
    fill(trees, pos, out, reach) {
      if (trees.length && !kinds.some((k) => k.material === trees[0].material)) clear();
      for (const mesh of trees) {
        if (kinds.some((k) => k.material === mesh.material)) continue;
        const own = trees.filter((m) => m.material === mesh.material), room = Math.min(3000, own.reduce((n, m) => Math.max(n, m.instanceMatrix.count), 0) * 2);
        const coarse = own.find((m) => m.renderOrder === 3) ?? mesh, fine = own.find((m) => m.renderOrder === 2) ?? mesh;
        kinds.push({ material: mesh.material, meshes: [make(shell(fine.geometry), mesh.material, 160), make(shell(coarse.geometry), mesh.material, room)] });
      }
      for (const k of kinds) k.meshes[0].count = k.meshes[1].count = 0;
      for (const mesh of trees) {
        const k = kinds.find((o) => o.material === mesh.material), m = mesh.instanceMatrix.array, c = mesh.instanceColor.array;
        for (let i = 0, n = mesh.count; i < n; i++) {
          const dx = m[i * 16 + 12] - pos.x, dz = m[i * 16 + 14] - pos.z, d2 = dx * dx + dz * dz;
          if (d2 > reach * reach) continue;
          const to = d2 < FINE * FINE && k.meshes[0].count < 160 ? k.meshes[0] : k.meshes[1];
          if (to.count >= to.instanceMatrix.count) continue;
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

/** Is a material smooth enough to show more than a soft shine? */
export const mirrorsSurroundings = (m) => !!m.isMeshStandardMaterial && (m.roughness < 0.6 || m.metalness > 0.5);

/** Read by every patched material. uCubeSet: 1 = on, log2 of the face size. Off: the still sky (scene.environment), as without a cube. */
export const surroundingsUniforms = { uCube: { value: null }, uCubeAt: { value: new THREE.Vector3() }, uCubeSet: { value: new THREE.Vector2() } };

const LOOKUP = /* glsl */`
  uniform samplerCube uCube;
  uniform vec3 uCubeAt;
  uniform vec2 uCubeSet;
  vec3 getIBLRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness ) {
    vec3 light;
    if ( uCubeSet.x < 0.5 ) {
      light = stillRadiance( viewDir, normal, roughness );
    } else {
      vec3 r = normalize( mix( reflect( - viewDir, normal ), normal, roughness * roughness ) );
      r = inverseTransformDirection( r, viewMatrix );
      vec3 wide = max( abs( dFdx( r ) ), abs( dFdy( r ) ) );
      // Blurred by roughness, or by a curve so tight that a pixel sees many texels.
      float soft = clamp( uCubeSet.y - roughnessToMip( roughness ), 0.0, uCubeSet.y );
      float level = clamp( max( soft, uCubeSet.y - 1.0 + log2( max( length( wide ), 1e-6 ) ) ), 0.0, uCubeSet.y );
      // The mirror picture as seen from this spot of the body, not from the middle of the car. A coarse distance is
      // enough, and it has no steps: at the edge of a tree the sharp one would tear the picture.
      vec3 at = cameraPosition - ( vec4( vViewPosition, 0.0 ) * viewMatrix ).xyz - uCubeAt;
      r = normalize( r + at * textureLod( uCube, r, uCubeSet.y - 3.0 ).a );
      if ( soft < 1.0 ) {
        light = textureLod( uCube, r, level ).rgb;
      } else {
        // Four taps as wide as three.js blurs this roughness: single texels of the small levels would show as facets.
        vec3 side = normalize( abs( r.y ) < 0.9 ? vec3( r.z, 0.0, - r.x ) : vec3( 0.0, - r.z, r.y ) );
        side *= 1.9 * exp2( soft - uCubeSet.y ) * smoothstep( 1.0, 2.5, soft );
        vec3 up = cross( r, side );
        light = 0.25 * ( textureLod( uCube, r + side, level ).rgb + textureLod( uCube, r - side, level ).rgb
          + textureLod( uCube, r + up, level ).rgb + textureLod( uCube, r - up, level ).rgb );
      }
    }
    return light;
  }
`;
const CHUNK = THREE.ShaderChunk.envmap_physical_pars_fragment.replace('vec3 getIBLRadiance(', 'vec3 stillRadiance(')
  .replace('#ifdef USE_ANISOTROPY', `${LOOKUP}\n#ifdef USE_ANISOTROPY`);

/** For cars that keep the still sky: the same program with the cube switched off. */
const stillUniforms = { ...surroundingsUniforms, uCubeSet: { value: new THREE.Vector2() } };

const patched = new WeakSet();

/** Let one material mirror the surroundings. Must run before its first compile. still: patched, but it keeps the still sky. */
export function mirrorSurroundings(m, still = false) {
  if (patched.has(m)) return;
  patched.add(m);
  const before = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = function (s, renderer) {
    before.call(this, s, renderer);
    Object.assign(s.uniforms, still ? stillUniforms : surroundingsUniforms);
    s.fragmentShader = s.fragmentShader.replace('#include <envmap_physical_pars_fragment>', CHUNK);
  };
  // three.js' own key is the text of the hook: ask the hook that was there, not this wrapper.
  const inner = key === THREE.Material.prototype.customProgramCacheKey ? before.toString() : null;
  m.customProgramCacheKey = function () { return `${inner ?? key.call(this)}|surroundings`; };
}

/**
 * Patch the shiny materials of one car: paint, chrome, glass, rims, lamps. Cloth and matte trim stay.
 * @param {THREE.Object3D} group
 * @param {{ still?: boolean }} [options] still: another player's car. It keeps the still sky, but it must have the programs of
 *   the own car, or they compile in the middle of a run when a player joins.
 */
export function applySurroundings(group, { still = false } = {}) {
  group.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (mirrorsSurroundings(m)) mirrorSurroundings(m, still);
  });
}

const VERT = /* glsl */`
  varying vec2 vAt;
  void main() { vAt = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;
/** World direction of a place on a face, in the layout of a WebGL cube. */
const FACE_GLSL = /* glsl */`
  uniform int uFace;
  varying vec2 vAt;
  vec3 faceDir() {
    float s = vAt.x, t = vAt.y;
    if (uFace == 0) return vec3(1.0, -t, -s);
    if (uFace == 1) return vec3(-1.0, -t, s);
    if (uFace == 2) return vec3(s, 1.0, t);
    if (uFace == 3) return vec3(s, -1.0, -t);
    if (uFace == 4) return vec3(s, -t, 1.0);
    return vec3(-s, -t, -1.0);
  }
`;

const STORE = /* glsl */`
  uniform sampler2D uShot;
  uniform highp sampler2D uDepth;
  uniform vec3 uSun, uSunGlow;
  uniform float uSkyGain;
  ${FACE_GLSL}
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy);
    vec3 d = faceDir(), c = min(max(texelFetch(uShot, p, 0).rgb, 0.0), vec3(${CAP.toFixed(1)}));
    float depth = texelFetch(uDepth, p, 0).x, z = ${(NEAR * FAR).toFixed(4)} / (${FAR.toFixed(1)} - depth * ${(FAR - NEAR).toFixed(1)});
    bool sky = depth > 0.99998;
    // The glare around the sun, as in the still sky (js/world/sky.js uEnvSun): only where nothing hides it.
    // The sky has the strength it has in the still picture; what stands on the ground is seen as it is.
    if (sky) c = (c + uSunGlow * smoothstep(0.985, 0.998, dot(normalize(d), uSun))) * uSkyGain;
    gl_FragColor = vec4(c, sky ? 0.0 : 1.0 / (z * length(d)));
  }
`;

const COMPOSE = /* glsl */`
  uniform samplerCube uOne, uTwo;
  uniform vec3 uFromOne[6], uFromTwo[6];   // from the place where a face was drawn to where the car is now
  uniform float uShare[6];                 // share of the second cube per face
  ${FACE_GLSL}
  int faceOf(vec3 d) {
    vec3 a = abs(d);
    if (a.x >= a.y && a.x >= a.z) return d.x > 0.0 ? 0 : 1;
    if (a.y >= a.z) return d.y > 0.0 ? 2 : 3;
    return d.z > 0.0 ? 4 : 5;
  }
  // What lies in direction d of the car, in a cube whose faces were drawn elsewhere: guess the distance, look, correct it.
  #define LOOK(CUBE, FROM) \\
    vec3 q = d; int f = faceOf(q); float far = 1000.0; \\
    for (int i = 0; i < 3; i++) { \\
      float near = textureLod(CUBE, q, 0.0).a; \\
      far = near > 0.001 ? max(dot(normalize(q) / near - FROM[f], d), 0.4) : 1000.0; \\
      q = FROM[f] + d * far; f = faceOf(q); \\
      q = FROM[f] + d * far; \\
    } \\
    face = f; return vec4(textureLod(CUBE, q, 0.0).rgb, far < 999.0 ? 1.0 / far : 0.0);
  vec4 lookOne(vec3 d, out int face) { LOOK(uOne, uFromOne) }
  vec4 lookTwo(vec3 d, out int face) { LOOK(uTwo, uFromTwo) }
  void main() {
    vec3 d = normalize(faceDir());
    int f1, f2;
    vec4 one = lookOne(d, f1), two = lookTwo(d, f2);
    float a = 1.0 - uShare[f1], b = uShare[f2];
    gl_FragColor = a + b > 0.001 ? (one * a + two * b) / (a + b) : one;
  }
`;

const quadMaterial = (name, fragmentShader, uniforms) => new THREE.ShaderMaterial({
  name, vertexShader: VERT, fragmentShader, uniforms, blending: THREE.NoBlending, depthTest: false, depthWrite: false,
});

/**
 * @param {THREE.WebGLRenderer} renderer
 * @param {{ size: number, faces: number, every: number }|null} set tierSettings(tier).carCube
 * @returns {{ update(scene: THREE.Scene, pos: {x,y,z}, dt: number): void, fill(scene: THREE.Scene, pos: {x,y,z}): void,
 *   texture: THREE.CubeTexture, dispose(): void }|null} null: this tier or this browser has no cube
 */
export function createCarCube(renderer, set) {
  if (!set || !(renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'))) return null;
  const { size } = set;
  const shot = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(size, size) });
  shot.texture.name = 'carCube.shot';
  const cube = (name, mips) => {
    const t = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: mips,
      minFilter: mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter });
    t.texture.name = name;
    return t;
  };
  const store = [cube('carCube.one', false), cube('carCube.two', false)], out = cube('carCube', true);
  const six = () => Array.from({ length: 6 }, () => new THREE.Vector3());
  const from = [six(), six()], moved = [six(), six()];         // where every face was drawn, and the way from there to now
  const share = [0, 0, 0, 0, 0, 0], newest = [0, 0, 0, 0, 0, 0], age = [1, 1, 1, 1, 1, 1];
  const storeMaterial = quadMaterial('carCube.store', STORE, {
    uShot: { value: shot.texture }, uDepth: { value: shot.depthTexture }, uFace: { value: 0 }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunGlow: { value: new THREE.Color(0, 0, 0) }, uSkyGain: { value: 1 },
  });
  const composeMaterial = quadMaterial('carCube.compose', COMPOSE, {
    uOne: { value: store[0].texture }, uTwo: { value: store[1].texture }, uFromOne: { value: moved[0] }, uFromTwo: { value: moved[1] },
    uShare: { value: share }, uFace: { value: 0 },
  });
  const storeQuad = new FullScreenQuad(storeMaterial), composeQuad = new FullScreenQuad(composeMaterial);

  // One camera per face, turned like THREE.CubeCamera: a negative angle flips the picture into the layout of a cube.
  const cameras = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map(([x, y, z]) => {
    const c = new THREE.PerspectiveCamera(-90, 1, NEAR, FAR);
    c.up.set(0, y ? 0 : 1, y > 0 ? -1 : y < 0 ? 1 : 0);
    c.lookAt(x, y, z);
    c.matrixAutoUpdate = false;
    return c;
  });
  const step = set.faces / (6 * set.every);  // how much a new face fades in per frame
  const at = new THREE.Vector3();
  const around = [], trees = [], listed = new THREE.Vector3(), treeRow = createTreeRow();
  const reach = reachOf(size);
  let frame = 0, filled = null, lights = [], dome = null;
  /** False when a listed light went out of the scene: the car was changed, the list belongs to the old one. */
  const lit = () => { for (let i = 0; i < lights.length; i++) for (let o = lights[i]; o; o = o.parent) if (!o.visible) return false; return true; };

  /** Make the list of what is drawn: rarely, so a face costs no walk through the whole scene. */
  function list(scene, pos) {
    listed.copy(pos);
    collectAround(scene, pos, around, trees, reach);
    lights = around.filter((o) => o.isLight);
    treeRow.fill(trees, pos, around, reach);
    dome = scene.children.find((o) => o.material?.uniforms?.uEnvSun);
    if (dome) { storeMaterial.uniforms.uSun = dome.material.uniforms.uSun; storeMaterial.uniforms.uSunGlow = dome.material.uniforms.uEnvSun; }
  }

  function draw(scene, face) {
    const c = cameras[face], k = newest[face] ^= 1;
    c.position.copy(at);
    c.updateMatrix(); c.updateMatrixWorld(true);
    renderer.setRenderTarget(shot);
    renderer.render(scene, c);
    from[k][face].copy(at);
    age[face] = 0;
    storeMaterial.uniforms.uFace.value = face;
    storeMaterial.uniforms.uSkyGain.value = scene.environmentIntensity;
    renderer.setRenderTarget(store[k], face);
    storeQuad.render(renderer);
  }

  function compose() {
    for (let i = 0; i < 6; i++) {
      share[i] = newest[i] ? age[i] : 1 - age[i];
      for (let k = 0; k < 2; k++) moved[k][i].subVectors(at, from[k][i]);
    }
    for (let i = 0; i < 6; i++) {
      out.texture.generateMipmaps = i === 5; // once, when all faces are there
      composeMaterial.uniforms.uFace.value = i;
      renderer.setRenderTarget(out, i);
      composeQuad.render(renderer);
    }
    surroundingsUniforms.uCube.value = out.texture;
    surroundingsUniforms.uCubeAt.value.copy(at);
    surroundingsUniforms.uCubeSet.value.set(1, Math.log2(size));
  }

  /** Draw faces and mix the cube, then leave the renderer as it was. */
  function refresh(scene, faces, whole) {
    const target = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), level = renderer.getActiveMipmapLevel();
    const { autoClear } = renderer, { children, matrixWorldAutoUpdate } = scene, shadows = renderer.shadowMap.autoUpdate;
    renderer.autoClear = true;
    renderer.shadowMap.autoUpdate = false;
    // The same scene object with a shorter list: lights, fog and haze stay, so every material keeps its program.
    scene.matrixWorldAutoUpdate = false;
    scene.children = around;
    try {
      for (let i = 0; i < faces.length; i++) draw(scene, faces[i]);
      if (whole) age.fill(1);
      compose();
    } finally {
      renderer.autoClear = autoClear;
      renderer.shadowMap.autoUpdate = shadows;
      scene.children = children;
      scene.matrixWorldAutoUpdate = matrixWorldAutoUpdate;
      renderer.setRenderTarget(target, face, level);
    }
  }

  return {
    texture: out.texture,
    target: out,
    fill(scene, pos) {
      scene.updateMatrixWorld();
      list(scene, pos);
      at.set(pos.x, pos.y + RISE, pos.z);
      refresh(scene, ORDER, true);
      filled = scene;
    },
    update(scene, pos, dt) {
      const dx = pos.x - at.x, dz = pos.z - at.z;
      if (filled !== scene || dx * dx + dz * dz > JUMP * JUMP || !lit()) { this.fill(scene, pos); return; }
      if (!(dt > 0)) return;
      for (let i = 0; i < 6; i++) age[i] = Math.min(1, age[i] + step);
      // No new face while lightning flashes: it would stay bright in one side of the car after the flash is gone.
      const faces = dome?.material.uniforms.uFlash.value > 0.1 ? NONE : nextFaces(frame++, set);
      at.set(pos.x, pos.y + RISE, pos.z);
      // Without a new face the cube is still mixed anew: the picture moves on every frame, not on every third.
      if (faces.length && (pos.x - listed.x) ** 2 + (pos.z - listed.z) ** 2 > LIST * LIST) list(scene, pos);
      refresh(scene, faces, false);
    },
    dispose() {
      surroundingsUniforms.uCube.value = null;
      surroundingsUniforms.uCubeSet.value.set(0, 0);
      shot.depthTexture.dispose();
      for (const t of [shot, out, ...store]) t.dispose();
      treeRow.dispose();
      storeMaterial.dispose(); composeMaterial.dispose(); storeQuad.dispose(); composeQuad.dispose();
    },
  };
}
