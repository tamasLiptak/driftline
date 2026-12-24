// Viewer of the glove, dev/hands.html. In the address: ?pose=rim|rimTop|lever|knob|button|open|relaxed &az= &el= (deg; az 0 = from the
// wrist, 90 = from the thumb side, el 90 = on the back of the hand) &to=<pose> &mix=0..1 on the way to another pose &dist= (m) &light=studio|cabin|clay &color=<hex> &accent=<hex>
// &eye=1 as the driver sees it at 9 o'clock &uv=1 shows the picture's pieces &bare=1 no rim &turn= (deg) turn of the rim about x. window.HANDS.sheet([{...}, ...]) draws many at once.
import * as THREE from 'three';
import { decodeSkin } from '../../js/car/skinFile.js';

const RIM = 0.17, EYE = [0.387, -0.083, 0.361], EYE_UP = [0.91, 0.18, -0.38]; // hand space, from the cockpit of the Raijin
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const load = async (file, color, repeat) => {
  const t = await new THREE.TextureLoader().loadAsync(`../textures/${file}`);
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
};
const [buffer, gloveN, gloveM, leather, leatherN, suede, suedeN] = await Promise.all([
  fetch('../models/glove.bin').then((r) => r.arrayBuffer()), load('glove-n.webp'), load('glove-m.webp'),
  load('leather.webp', true, true), load('leather-n.webp', false, true), load('suede.webp', true, true), load('suede-n.webp', false, true)]);
const { arrays, info } = decodeSkin(buffer);

const geo = new THREE.BufferGeometry();
for (const [name, a] of Object.entries(arrays)) {
  if (name === 'index') geo.setIndex(new THREE.BufferAttribute(a.array, 1));
  else if (name === 'position') geo.setAttribute(name, new THREE.BufferAttribute(Float32Array.from(a.array, (x) => x / 32767 * info.positionScale), 3));
  else geo.setAttribute(name, new THREE.BufferAttribute(a.array, a.size, a.normalized));
}
const own = {
  uFist: { value: 0 }, uFistScale: { value: info.fistScale }, uN: { value: gloveN }, uM: { value: gloveM },
  uLeather: { value: leather }, uLeatherN: { value: leatherN }, uSuede: { value: suede }, uSuedeN: { value: suedeN },
  uLeatherColor: { value: new THREE.Color('#2e3036') }, uSuedeColor: { value: new THREE.Color('#383b42') }, uAccent: { value: new THREE.Color('#2a5db4') }, uThread: { value: new THREE.Color('#6f747d') },
  uTiles: { value: new THREE.Vector2(info.atlas.metres / 0.16, info.atlas.metres / 0.15) }, uShow: { value: 0 },
};
/** Skinning with the correction of the closed hand; also used by the shadow. */
const skinPatch = (s) => {
  s.vertexShader = s.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec3 aFist; attribute vec4 nFist; uniform float uFist, uFistScale; varying vec2 vAtlas; varying float vFold;')
    .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize( mix( normal, nFist.xyz, uFist ) );')
    .replace('#include <begin_vertex>', 'vec3 transformed = position + aFist * uFistScale * uFist;\nvAtlas = uv; vFold = nFist.w;');
};
const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, normalMap: gloveN });
mat.onBeforeCompile = (s) => {
  Object.assign(s.uniforms, own);
  skinPatch(s);
  s.fragmentShader = s.fragmentShader
    .replace('#include <common>', `#include <common>
      varying vec2 vAtlas;
      varying float vFold;
      uniform float uFist;
      uniform sampler2D uN, uM, uLeather, uLeatherN, uSuede, uSuedeN;
      uniform vec3 uLeatherColor, uSuedeColor, uAccent, uThread;
      uniform vec2 uTiles;
      uniform float uShow;`)
    .replace('#include <map_fragment>', `
      vec3 seam = texture2D( uN, vAtlas ).xyz, mask = texture2D( uM, vAtlas ).xyz;
      vec3 lc = texture2D( uLeather, vAtlas * uTiles.x ).rgb / 0.578, sc = texture2D( uSuede, vAtlas * uTiles.y ).rgb / 0.578;
      vec3 ln = texture2D( uLeatherN, vAtlas * uTiles.x ).xyz, sn = texture2D( uSuedeN, vAtlas * uTiles.y ).xyz;
      float leather_ = mask.r;
      diffuseColor.rgb = mix( mix( uSuedeColor * sc, uLeatherColor * lc, leather_ ), uAccent * lc, mask.g );
      diffuseColor.rgb = mix( diffuseColor.rgb, uThread, mask.b ) * mix( 0.35, 1.0, seam.z );
      if ( uShow > 1.5 ) diffuseColor.rgb = vec3( 0.42 );
      else if ( uShow > 0.5 ) diffuseColor.rgb = vec3( step( 0.5, fract( vAtlas.x * 32.0 ) ), step( 0.5, fract( vAtlas.y * 32.0 ) ), 0.4 );`)
    .replace('#include <roughnessmap_fragment>', `float roughnessFactor = uShow > 0.5 ? 0.6 : clamp( mix( 0.95 + ( sn.z - 0.7 ) * 0.3, 0.52 + ( ln.z - 0.61 ) * 0.9, max( leather_, mask.g ) ) + mask.b * 0.2, 0.1, 1.0 );`)
    .replace('#include <normal_fragment_maps>', `
      vec2 slope = ( seam.xy * 2.0 - 1.0 ) * max( 0.1, 1.0 + vFold * ( uFist - 0.4 ) * 1.4 ) + ( uShow > 0.5 ? vec2( 0.0 ) : mix( ( sn.xy * 2.0 - 1.0 ) * 0.7, ( ln.xy * 2.0 - 1.0 ) * 0.55, leather_ ) );
      normal = normalize( tbn * vec3( slope, sqrt( max( 0.05, 1.0 - dot( slope, slope ) ) ) ) );`)
    .replace('#include <aomap_fragment>', `
      float edge = 1.0 - saturate( dot( geometryNormal, geometryViewDir ) ), fuzz = 1.0 + 1.6 * edge * edge * edge * ( 1.0 - leather_ );
      reflectedLight.directDiffuse *= fuzz * mix( 0.45, 1.0, seam.z ); reflectedLight.indirectDiffuse *= fuzz * seam.z; reflectedLight.indirectSpecular *= seam.z;`);
};
const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
depth.onBeforeCompile = (s) => { Object.assign(s.uniforms, own); skinPatch(s); s.vertexShader = s.vertexShader.replace('vAtlas = uv; vFold = nFist.w;', ''); };

const bones = info.bones.map((b) => {
  const o = new THREE.Bone();
  new THREE.Matrix4().fromArray(b.matrix).decompose(o.position, o.quaternion, o.scale);
  return o;
});
info.bones.forEach((b, i) => { if (b.parent >= 0) bones[b.parent].add(bones[i]); });
const mesh = new THREE.SkinnedMesh(geo, mat);
mesh.customDepthMaterial = depth;
mesh.frustumCulled = false;
mesh.castShadow = mesh.receiveShadow = true;
mesh.add(bones[0]);
mesh.updateMatrixWorld(true);
mesh.bind(new THREE.Skeleton(bones));

const scene = new THREE.Scene();
scene.add(mesh);
const dark = new THREE.MeshStandardMaterial({ color: '#141519', map: suede, roughness: 0.9 }), metal = new THREE.MeshStandardMaterial({ color: '#1c1d21', roughness: 0.35 });
const add = (g, m) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; scene.add(o); return o; };
const things = {
  rim: add(new THREE.TorusGeometry(RIM, info.hold.rim.radius, 32, 256).translate(0, -RIM, 0), dark),
  tube: add(new THREE.CylinderGeometry(info.hold.rim.radius, info.hold.rim.radius, 0.24, 48).rotateZ(Math.PI / 2), dark),
  lever: add(new THREE.CylinderGeometry(info.hold.lever.radius, info.hold.lever.radius, 0.2, 48).rotateZ(Math.PI / 2).translate(-0.058, 0, 0), dark),
  knob: add(new THREE.SphereGeometry(info.hold.knob.radius, 48, 32).translate(...info.hold.knob.centre), metal),
};
const sleeve = add(new THREE.CylinderGeometry(0.036, 0.047, 0.2, 48, 1, true).rotateX(-Math.PI / 2).translate(0, 0.03, 0.2), new THREE.MeshStandardMaterial({ color: '#20242c', roughness: 0.95, side: THREE.DoubleSide }));

// Light: a room of soft boxes for the reflections, one lamp with a shadow.
const room = new THREE.Scene(), lamp = (color, size, at) => { const m = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshBasicMaterial({ color })); m.position.set(...at); room.add(m); };
const pmrem = new THREE.PMREMGenerator(renderer);
const makeRoom = (sky, floor, boxes) => {
  room.clear();
  room.add(new THREE.Mesh(new THREE.SphereGeometry(8, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { a: { value: new THREE.Color(sky) }, b: { value: new THREE.Color(floor) } },
    vertexShader: 'varying float h; void main() { h = normalize( position ).y; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }', fragmentShader: 'varying float h; uniform vec3 a, b; void main() { gl_FragColor = vec4( mix( b, a, smoothstep( -0.4, 0.6, h ) ), 1.0 ); }' })));
  for (const b of boxes) lamp(new THREE.Color(b[0]).multiplyScalar(b[1]), b[2], b[3]);
  return pmrem.fromScene(room, 0.02).texture;
};
const envs = {
  studio: makeRoom('#8d929b', '#3a3836', [['#ffffff', 7, [3, 0.2, 2.4], [1, 5, 1]], ['#dfe8ff', 5, [0.2, 3, 2], [-5, 1.5, 1]], ['#fff0dc', 4, [0.2, 2, 2], [5, 1, 2]]]),
  cabin: makeRoom('#5a6470', '#0d0e10', [['#cfe0ff', 6, [5, 1.2, 0.2], [0, 1.6, -5]], ['#fff3df', 5, [0.2, 1.2, 3], [-5, 1.5, 0]]]),
};
const sun = new THREE.DirectionalLight('#fff4e6', 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.radius = 5;
Object.assign(sun.shadow.camera, { left: -0.18, right: 0.18, top: 0.18, bottom: -0.18, near: 0.1, far: 2 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.0012;
scene.add(sun, sun.target);
const camera = new THREE.PerspectiveCamera(30, 1, 0.02, 10), rad = Math.PI / 180;

function set(o) {
  const name = info.poses[o.pose] ? o.pose : 'rim', pose = info.poses[name], light = o.light ?? 'studio';
  const to = info.poses[o.to] ?? pose, mix = +(o.mix ?? 0.5), between = (a, b) => a + (b - a) * mix;
  pose.q.forEach((q, i) => bones[i].quaternion.fromArray(q).slerp(new THREE.Quaternion(...to.q[i]), mix));
  if (o.rest) info.bones.forEach((b, i) => new THREE.Matrix4().fromArray(b.matrix).decompose(new THREE.Vector3(), bones[i].quaternion, new THREE.Vector3()));
  bones[0].position.set(...(o.rest ? [0, 0, 0] : pose.t.map((x, i) => between(x, to.t[i]))));
  own.uFist.value = o.fist !== undefined ? +o.fist : o.rest ? 0 : between(pose.fist, to.fist);
  own.uShow.value = o.uv ? 1 : light === 'clay' ? 2 : 0;
  if (o.color) { own.uLeatherColor.value.set(`#${o.color}`); own.uSuedeColor.value.set(`#${o.color}`); }
  if (o.accent) own.uAccent.value.set(`#${o.accent}`);
  const hold = o.bare || o.rest ? '' : { rim: o.straight ? 'tube' : 'rim', button: 'rim', rimTop: 'rim', loose: 'rim' }[name] ?? name;
  for (const [k, t] of Object.entries(things)) t.visible = k === hold;
  things.rim.rotation.x = -(o.turn ?? (name === 'rimTop' ? 29 : 6)) * rad; // + = the hub comes toward the wrist
  sleeve.visible = !!o.sleeve || !!o.eye;
  scene.environment = envs[light] ?? envs.studio;
  scene.environmentIntensity = light === 'cabin' ? 0.9 : 0.75;
  scene.background = new THREE.Color(light === 'cabin' ? '#17191c' : '#767a80');
  const at = o.at ? String(o.at).split(',').map(Number) : [0.012, -0.004, 0.022], target = new THREE.Vector3(...at);
  if (o.eye) {
    camera.position.set(...EYE); camera.up.set(...EYE_UP);
    camera.fov = +(o.fov ?? 24);
    target.set(0.02, -0.01, 0.04);
    // In the car the sun stands above the bonnet: hand space, up is +x.
    sun.position.copy(target).add(new THREE.Vector3(0.8, 0.35, 0.25));
  } else {
    const az = +(o.az ?? 40) * rad, el = +(o.el ?? 35) * rad, d = +(o.dist ?? 0.45);
    camera.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(d).add(target);
    camera.up.set(0, 1, 0);
    camera.fov = +(o.fov ?? 30);
    sun.position.set(0.35, el < -0.1 ? -0.5 : 0.75, 0.3).applyAxisAngle(new THREE.Vector3(0, 1, 0), (az - 40 * rad) * 0.6).multiplyScalar(1).add(target);
  }
  sun.intensity = light === 'cabin' ? 1.8 : 2.6;
  sun.target.position.copy(target);
  camera.lookAt(target);
}
function draw(o, x, y, w, h) {
  set(o);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setViewport(x, y, w, h); renderer.setScissor(x, y, w, h);
  renderer.render(scene, camera);
}
/** Several views side by side, `columns` in a row. */
function sheet(list, columns = Math.ceil(Math.sqrt(list.length))) {
  if (list.length % columns) list = [...list, ...Array(columns - list.length % columns).fill(list[0])];
  const W = innerWidth, H = innerHeight, rows = Math.ceil(list.length / columns), w = Math.floor(W / columns), h = Math.floor(H / rows);
  renderer.setPixelRatio(1); renderer.setSize(W, H, false); renderer.setScissorTest(true);
  list.forEach((o, i) => draw(o, (i % columns) * w, H - (Math.floor(i / columns) + 1) * h, w, h));
}
const query = Object.fromEntries(new URLSearchParams(location.search));
sheet([query]);
addEventListener('resize', () => sheet([query]));
let drag = null;
canvas.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; });
addEventListener('pointerup', () => { drag = null; });
addEventListener('pointermove', (e) => { if (!drag) return; query.az = +(query.az ?? 40) - (e.clientX - drag[0]) * 0.4; query.el = Math.max(-89, Math.min(89, +(query.el ?? 35) + (e.clientY - drag[1]) * 0.4)); drag = [e.clientX, e.clientY]; delete query.eye; sheet([query]); });
addEventListener('wheel', (e) => { query.dist = +(query.dist ?? 0.45) * Math.exp(e.deltaY * 0.001); sheet([query]); });
window.HANDS = { sheet, info, renderer };
