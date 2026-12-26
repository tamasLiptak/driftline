// Sun shadow of the whole pass. The sun stands still during a run, so the depth of the mountain is drawn once from the sun
// (bakeSunShadow, behind the loading screen) and read every frame by every lit material. The moving shadow map around the
// car (sky.js) stays: near the car the still map only adds what stands beyond the reach of the moving one.
// Like the haze (haze.js) this is part of the shared shader chunks, so no material has to be patched.
// Import this module before any material is compiled (sky.js does).
import * as THREE from 'three';

/** m over which the moving shadow map fades into the still one at its edge. */
const FADE = 6;
/** m toward the sun a surface without the moving shadow skips (leaves, signs): the reach of a tree's own crown. */
const OWN = 7;
/** Share of the sun such a surface keeps in the shadow: light that comes through the crowns around it. */
const THROUGH = 0.15;
/** m beyond the bounds, toward the sun, in which hills still throw their shadow on the pass. */
const REACH = 700;

// One texture for the whole page: a new world draws into the same object, so clones of a material's uniforms stay right.
const map = new THREE.DepthTexture(1, 1, THREE.UnsignedShortType);
map.name = 'sunShadow';
map.compareFunction = THREE.LessEqualCompare;
map.magFilter = map.minFilter = THREE.LinearFilter; // the hardware blends four comparisons
map.needsUpdate = true;
map.clone = () => map; // three.js clones textures together with a material's uniforms

/**
 * Live values. Plain objects, so three.js passes them on by reference. Other shaders take the same objects as uniforms
 * and SUN_SHADOW_GLSL as code.
 * uSunShadow: strength (0 = no baked map, fully lit), 1 = soft edge (several taps), offset along the normal in m, 1 / depth of the frame in m.
 * uSunTexel: one texel of the map in u and v.  uSunMatrix: world to map, 0..1 on all axes.
 * uSunRay: unit vector to the sun, and its horizontal length.
 * uSunNear: middle of the moving shadow map, and how far around it (m) that map holds all casters.
 * uSunHere: 1 while the scene of the world renders, and the width of the fade at the edge of the moving map in its uv.
 */
export const sunShadowUniforms = {
  uSunMap: { value: map },
  uSunMatrix: { value: new Float32Array(16) },
  uSunShadow: { value: { x: 0, y: 1, z: 0, w: 0 } },
  uSunTexel: { value: { x: 1, y: 1 } },
  uSunRay: { value: { x: 0, y: 1, z: 0, w: 0 } },
  uSunNear: { value: { x: 0, y: 0, z: 0, w: 0 } },
  uSunHere: { value: { x: 0, y: 0.1 } },
};

/** GLSL: uniforms and `float sunShadowAt(vec3 worldPos)`, 1 = lit. One texture read; for light in the air. */
export const SUN_SHADOW_GLSL = /* glsl */`
  uniform highp sampler2DShadow uSunMap;
  uniform mat4 uSunMatrix;
  uniform vec4 uSunShadow, uSunRay, uSunNear;
  uniform vec2 uSunTexel, uSunHere;
  float sunShadowAt( vec3 worldPos ) {
    vec3 q = ( uSunMatrix * vec4( worldPos, 1.0 ) ).xyz;
    vec2 rim = min( q.xy, 1.0 - q.xy );
    if ( uSunShadow.x <= 0.0 || min( rim.x, rim.y ) <= 0.0 ) return 1.0;
    return mix( 1.0, texture( uSunMap, q ), uSunShadow.x );
  }
`;

const CHUNK_GLSL = /* glsl */`
#if NUM_DIR_LIGHTS > 0
  ${SUN_SHADOW_GLSL}
  // Still shadow at a surface; casters nearer than "ahead" metres toward the sun do not count.
  float sunShadowFrom( vec3 p, vec3 n, float ahead ) {
    vec3 q = ( uSunMatrix * vec4( p + n * uSunShadow.z, 1.0 ) ).xyz;
    q.z -= ( ahead + 0.12 ) * uSunShadow.w;
    vec2 rim = min( q.xy, 1.0 - q.xy );
    float inside = smoothstep( 0.0, 0.03, min( rim.x, rim.y ) ) * uSunShadow.x;
    if ( inside <= 0.0 ) return 1.0;
    float lit;
    if ( uSunShadow.y > 0.5 ) {
      // Four blended reads on a turned square: a soft edge about three texels wide.
      vec2 a = uSunTexel * vec2( 1.1, 0.45 ), b = uSunTexel * vec2( -0.45, 1.1 );
      lit = 0.25 * ( texture( uSunMap, vec3( q.xy + a, q.z ) ) + texture( uSunMap, vec3( q.xy + b, q.z ) )
        + texture( uSunMap, vec3( q.xy - a, q.z ) ) + texture( uSunMap, vec3( q.xy - b, q.z ) ) );
    } else lit = texture( uSunMap, q );
    return mix( 1.0, lit, inside );
  }
  // Metres toward the sun until the ray leaves the ground whose casters are in the moving map; 0 outside of it.
  float sunShadowSkip( vec3 p ) {
    vec2 d = p.xz - uSunNear.xz, s = uSunRay.xz / max( uSunRay.w, 1e-3 );
    float b = dot( d, s ), c = dot( d, d ) - uSunNear.w * uSunNear.w;
    if ( c >= 0.0 ) return 0.0;
    return min( ( sqrt( b * b - c ) - b ) / max( uSunRay.w, 0.05 ), 100.0 ) * smoothstep( 0.0, ${(FADE * 2).toFixed(1)} * uSunNear.w, - c );
  }
#endif
`;

const C = THREE.ShaderChunk;
C.lights_pars_begin += CHUNK_GLSL;
const SUN = /directLight\.color \*= \( directLight\.visible && receiveShadow \) \? (getShadow\( directionalShadowMap\[ i \].*?vDirectionalShadowCoord\[ i \] \)) : 1\.0;/;
if (!SUN.test(C.lights_fragment_begin)) throw new Error('three.js changed its light chunk: js/world/sunShadow.js needs an update');
C.lights_fragment_begin = C.lights_fragment_begin.replace(SUN, (_, moving) => /* glsl */`
    {
      float sunLit = 1.0, skip = ${OWN.toFixed(1)}, least = ${THROUGH.toFixed(2)};
      vec3 sunAt = cameraPosition + geometryPosition * mat3( viewMatrix );
      if ( receiveShadow ) {
        vec2 rim = 0.5 - abs( vDirectionalShadowCoord[ i ].xy / vDirectionalShadowCoord[ i ].w - 0.5 );
        float inMap = smoothstep( 0.0, uSunHere.y, min( rim.x, rim.y ) );
        if ( inMap > 0.0 ) sunLit = mix( 1.0, ${moving}, inMap );
        skip = sunShadowSkip( sunAt );
        least = 0.0;
      }
      if ( uSunHere.x > 0.5 && uSunShadow.x > 0.0 && sunLit > 0.004 ) sunLit *= max( least, sunShadowFrom( sunAt, geometryNormal * mat3( viewMatrix ), skip ) );
      directLight.color *= sunLit;
    }`);
for (const lib of [THREE.UniformsLib.lights, ...Object.values(THREE.ShaderLib).map((s) => s.uniforms)]) {
  if (lib.directionalLights) for (const n in sunShadowUniforms) lib[n] = { ...sunShadowUniforms[n] };
}

/**
 * The frame of the pass seen from the sun: an orthographic view whose depth runs in metres from the sun side.
 * @param {{ minX, maxX, minY, maxY, minZ, maxZ }} bounds m
 * @param {{ x, y, z }} sunDir unit vector to the sun
 * @param {number} [size] px of the map
 * @param {number} [reach] m the frame goes on toward the sun, for casters outside the bounds
 * @returns {{ matrix: THREE.Matrix4, near: number, far: number, texel: number, camera: THREE.OrthographicCamera }}
 *   matrix: world to 0..1 on all axes; texel: longer side of one texel, m
 */
export function sunBox(bounds, sunDir, size = 4096, reach = 0) {
  const z = new THREE.Vector3(sunDir.x, sunDir.y, sunDir.z).normalize();
  const x = new THREE.Vector3(0, 1, 0).cross(z);
  if (x.lengthSq() < 1e-8) x.set(1, 0, 0);
  x.normalize();
  const y = new THREE.Vector3().crossVectors(z, x), v = new THREE.Vector3();
  const lo = new THREE.Vector3(Infinity, Infinity, Infinity), hi = lo.clone().negate();
  for (const px of [bounds.minX, bounds.maxX]) for (const py of [bounds.minY, bounds.maxY]) for (const pz of [bounds.minZ, bounds.maxZ]) {
    v.set(px, py, pz);
    v.set(v.dot(x), v.dot(y), v.dot(z));
    lo.min(v); hi.max(v);
  }
  const w = (hi.x - lo.x) / 2 + 1, h = (hi.y - lo.y) / 2 + 1, near = 1, far = hi.z - lo.z + reach + 3;
  const camera = new THREE.OrthographicCamera(-w, w, h, -h, near, far);
  camera.position.set(0, 0, 0).addScaledVector(x, (lo.x + hi.x) / 2).addScaledVector(y, (lo.y + hi.y) / 2).addScaledVector(z, hi.z + reach + 2);
  camera.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  const matrix = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
    .multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
  return { matrix, near, far, texel: 2 * Math.max(w, h) / size, camera };
}

/**
 * Meshes under `roots` that throw the still shadow: solid and lit, shown or not. Cut-out plants near the ground are too
 * small for it; `userData.noSunShadow` leaves a mesh out.
 */
export function sunCasters(roots) {
  const out = [];
  for (const root of roots) {
    root.traverse((o) => {
      const m = o.material;
      if (o.isMesh && !o.isSkinnedMesh && !Array.isArray(m) && (m.isMeshLambertMaterial || m.isMeshStandardMaterial)
        && !m.transparent && !m.alphaToCoverage && !o.userData.noSunShadow && o.geometry.attributes.position) out.push(o);
    });
  }
  return out;
}

/**
 * Draw the depth of the world once from the sun and switch the still shadow on.
 * @param {THREE.WebGLRenderer} renderer
 * @param {THREE.Object3D[]} roots the world, without anything that moves
 * @param {object} o
 * @param {object} o.bounds see sunBox
 * @param {{x,y,z}} o.sunDir
 * @param {number} o.size px (tierSettings().farShadow)
 * @param {THREE.InstancedMesh[]} [o.trees] made for this drawing only (treeField.casters); freed here
 * @param {boolean} [o.soft] several taps
 * @returns {{ texture: THREE.DepthTexture, matrix: THREE.Matrix4, texel: number, dispose(): void }}
 */
export function bakeSunShadow(renderer, roots, { bounds, sunDir, size, trees = [], soft = true }) {
  size = Math.min(size, renderer.capabilities.maxTextureSize);
  const box = sunBox(bounds, sunDir, size, REACH), scene = new THREE.Scene(), trash = [];
  const depth = (o) => { const m = new THREE.MeshBasicMaterial({ colorWrite: false, fog: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2, ...o }); trash.push(m); return m; };
  const solid = depth({}), leaves = new Map();
  // Stand-ins share geometry and instance buffers with the world, so nothing in it has to be shown, moved or changed.
  const add = (o, material) => {
    const p = o.isInstancedMesh ? new THREE.InstancedMesh(o.geometry, material, 0) : new THREE.Mesh(o.geometry, material);
    if (o.isInstancedMesh) { p.instanceMatrix = o.instanceMatrix; p.count = o.count; }
    // Trees drop light through their crowns: only the wood and a share of the leaves is drawn, as in the moving map.
    const part = o.geometry.userData.shadowCount;
    if (part) {
      p.onBeforeRender = (r, s, c, geometry) => geometry.setDrawRange(0, part);
      p.onAfterRender = (r, s, c, geometry) => geometry.setDrawRange(0, Infinity);
    }
    o.updateWorldMatrix(true, false);
    p.matrixWorld.copy(o.matrixWorld);
    p.matrixAutoUpdate = p.matrixWorldAutoUpdate = p.frustumCulled = false;
    scene.add(p);
  };
  for (const o of sunCasters(roots)) add(o, solid);
  for (const t of trees) {
    if (!leaves.has(t.material)) leaves.set(t.material, depth({ alphaMap: t.material.alphaMap, alphaTest: 0.3 }));
    add(t, leaves.get(t.material));
  }

  map.dispose(); // another size needs new storage
  const target = new THREE.WebGLRenderTarget(size, size, { format: THREE.RedFormat, depthTexture: map }), before = renderer.getRenderTarget();
  try {
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, box.camera);
  } finally {
    renderer.setRenderTarget(before);
    target.depthTexture = null; // keep the depth, free the rest
    target.dispose();
    for (const m of trash) m.dispose();
    for (const t of trees) t.dispose();
  }

  const U = sunShadowUniforms;
  U.uSunMatrix.value.set(box.matrix.elements);
  Object.assign(U.uSunShadow.value, { x: 1, y: soft ? 1 : 0, z: 1.2 * box.texel, w: 1 / (box.far - box.near) });
  U.uSunTexel.value.x = U.uSunTexel.value.y = 1 / size;
  let live = true;
  return {
    texture: map, matrix: box.matrix, texel: box.texel, camera: box.camera,
    dispose() {
      if (!live) return;
      live = false;
      U.uSunShadow.value.x = 0;
      map.dispose();
      map.image.width = map.image.height = 1;
      map.needsUpdate = true;
    },
  };
}

/** Triangles of a sweep that are drawn in one frame at most, about 0.3 ms; one bundle of copies is cut into parts of this size. */
const SWEEP = 160000;

/**
 * The still shadow under a sun that moves: a new map is drawn beside the one in use, a few pieces per frame, and takes its place when it is
 * done, about once a second. The sun moves less than a texel in that time, so no edge is seen to jump.
 * Same parameters as bakeSunShadow(), without trees of their own. `sunDir` is read anew for every map.
 * @returns {{ texture, matrix, texel, camera, step(shining: boolean): void, now(): void, dispose(): void }} step: once per frame; shining: the sun throws a shadow. now: the whole map at once
 */
export function sweepSunShadow(renderer, roots, { bounds, sunDir, size, soft = true }) {
  size = Math.min(size, renderer.capabilities.maxTextureSize);
  const material = new THREE.MeshBasicMaterial({ colorWrite: false, fog: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2 });
  const scene = new THREE.Scene(), jobs = [], own = [], U = sunShadowUniforms;
  scene.matrixWorldAutoUpdate = false;
  const add = (o, geometry, matrices, count, triangles) => {
    const p = matrices ? new THREE.InstancedMesh(geometry, material, 0) : new THREE.Mesh(geometry, material);
    if (matrices) { p.instanceMatrix = matrices; p.count = count; if (matrices !== o.instanceMatrix) own.push(p); }
    const part = geometry.userData.shadowCount;
    if (part) { p.onBeforeRender = (r, s, c, g) => g.setDrawRange(0, part); p.onAfterRender = (r, s, c, g) => g.setDrawRange(0, Infinity); }
    p.matrixWorld.copy(o.matrixWorld); p.matrixAutoUpdate = p.matrixWorldAutoUpdate = p.frustumCulled = false;
    jobs.push({ mesh: p, triangles });
  };
  for (const o of sunCasters(roots)) {
    o.updateWorldMatrix(true, false);
    const each = (o.geometry.userData.shadowCount ?? o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3;
    if (!o.isInstancedMesh) { add(o, o.geometry, null, 1, each); continue; }
    if (each * o.count <= SWEEP) { add(o, o.geometry, o.instanceMatrix, o.count, each * o.count); continue; }
    const at = Math.max(1, Math.floor(SWEEP / each));
    for (let i = 0; i < o.count; i += at) { const n = Math.min(at, o.count - i); add(o, o.geometry, new THREE.InstancedBufferAttribute(o.instanceMatrix.array.slice(i * 16, (i + n) * 16), 16), n, each * n); }
  }
  const target = (depthTexture) => new THREE.WebGLRenderTarget(size, size, { format: THREE.RedFormat, depthTexture });
  map.dispose(); // another size needs new storage
  const front = target(map), back = target(new THREE.DepthTexture(size, size, THREE.UnsignedShortType)), gl = renderer.getContext();
  let box = null, next = 0, live = true;
  /** @param {number} most triangles */
  function draw(most) {
    const before = renderer.getRenderTarget(), auto = renderer.autoClear;
    renderer.autoClear = false; renderer.setRenderTarget(back);
    if (!next) { box = sunBox(bounds, sunDir, size, REACH); renderer.clear(); }
    scene.children.length = 0;
    for (let sum = 0; next < jobs.length && (!sum || sum + jobs[next].triangles <= most); next++) { sum += jobs[next].triangles; scene.children.push(jobs[next].mesh); }
    renderer.render(scene, box.camera);
    if (next === jobs.length) { show(); next = 0; }
    renderer.autoClear = auto; renderer.setRenderTarget(before);
  }
  /** Copy the finished map into the texture every material reads, and its matrix with it. */
  function show() {
    renderer.initRenderTarget(front);
    const of = (t) => renderer.properties.get(t).__webglFramebuffer;
    renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER, of(back)); renderer.state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, of(front));
    renderer.state.disable(gl.SCISSOR_TEST);
    gl.blitFramebuffer(0, 0, size, size, 0, 0, size, size, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER, null); renderer.state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    U.uSunMatrix.value.set(box.matrix.elements);
    Object.assign(U.uSunShadow.value, { x: 1, y: soft ? 1 : 0, z: 1.2 * box.texel, w: 1 / (box.far - box.near) });
    U.uSunTexel.value.x = U.uSunTexel.value.y = 1 / size;
  }
  const sweep = {
    texture: map, get matrix() { return box.matrix; }, get texel() { return box.texel; }, get camera() { return box.camera; },
    step(shining) {
      if (!live) return;
      if (!shining) { next = 0; U.uSunShadow.value.x = 0; return; }
      draw(SWEEP);
    },
    now() { next = 0; draw(Infinity); },
    dispose() {
      if (!live) return;
      live = false; U.uSunShadow.value.x = 0;
      front.depthTexture = null; front.dispose(); back.depthTexture.dispose(); back.dispose(); material.dispose();
      for (const p of own) p.dispose();
      map.dispose(); map.image.width = map.image.height = 1; map.needsUpdate = true;
    },
  };
  return sweep;
}

/**
 * Let a mesh throw a shadow in the moving maps with a part of its triangles.
 * @param {THREE.Mesh} mesh
 * @param {{ sun?: boolean, beam?: boolean, count?: number }} [o] beam: whether it shows in the headlights (shadow cameras with
 *   userData.beam, js/car/beam.js); sun: in the light of the sun and of any other lamp; count: indices drawn
 */
export function castPart(mesh, { sun = true, beam = true, count = Infinity } = {}) {
  mesh.castShadow = true;
  mesh.onBeforeShadow = (r, o, cam, shadowCam, geometry) => geometry.setDrawRange(0, (shadowCam?.userData.beam ? beam : sun || !shadowCam) ? count : 0);
  mesh.onAfterShadow = (r, o, cam, shadowCam, geometry) => geometry.setDrawRange(0, Infinity);
  return mesh;
}

/**
 * Ties the still shadow to the scene of a world and to its moving shadow map. Pass it to attachHaze as `live`.
 * @param {{ sunDir: {x,y,z}, range: number }} o range: half the width of the moving map, m
 */
export function attachSunShadow({ sunDir, range }) {
  const U = sunShadowUniforms, here = U.uSunHere.value, near = U.uSunNear.value;
  const setSun = (d) => Object.assign(U.uSunRay.value, { x: d.x, y: d.y, z: d.z, w: Math.sqrt(d.x * d.x + d.z * d.z) });
  setSun(sunDir);
  here.y = FADE / (2 * range);
  near.w = range;
  return {
    enter() { here.x = 1; },
    leave() { here.x = 0; },
    /** The sun has moved on. */
    setSun,
    setFocus(p) { near.x = p.x; near.y = p.y; near.z = p.z; },
    /** m around the car within which the moving map holds every caster (trees throw a shadow only near the car). */
    setReach(m) { near.w = Math.max(0, Math.min(range, m)); },
    dispose() { here.x = 0; },
  };
}
