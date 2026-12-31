// The light of the headlamps: one spot light per car that throws a picture of a low beam (two lamps side by side), its
// colour per car, and its shadow. One light instead of two, so every material pays for one less.
// The picture, the soft limit close to the lamp and the glow of rough ground are part of the shared light chunk of
// three.js: import this module before any material is compiled (carView.js does).
import * as THREE from 'three';

/**
 * candela: brightest spot.  near: m; closer to the lamp than this the light hardly grows any more, as for an eye that gets used
 * to it. Plain 1 / d^2 filled the whole picture with glare when the car stood against a wall.
 * wide, high: half angles of the picture, degrees.  reach: m of the shadow.
 * glint: most light a gloss can throw at the eye: towards the lamps a wet road was one white patch.
 * graze: rough ground sends light at a flat angle back to the lamp far better than a matte surface: the light is lifted by this much.
 */
export const BEAM = { candela: 45000, near: 40, wide: 50, high: 26, reach: 55, glint: 1.2, graze: 0.35 };

/** Light of a headlight flash, against the low beam. */
const FLASH = 1.1;

/** Linear colour of the lamps, for an eye used to daylight: about 3000 K halogen, 4000 K, 5500 K. */
const TINT = { kaido86: [1, 0.66, 0.34], brawlerV8: [1, 0.805, 0.625], raijinGt: [1, 0.96, 0.93], valkor: [0.94, 0.98, 1] };

/** Colour of a car's headlamps, linear, luminance 1. @param {string} carId @returns {THREE.Color} */
export function lampColor(carId) {
  const [r, g, b] = TINT[carId] ?? TINT.brawlerV8;
  return new THREE.Color(r, g, b).multiplyScalar(1 / (0.2126 * r + 0.7152 * g + 0.0722 * b));
}

const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const bell = (x, w) => Math.exp(-(x * x) / (w * w));

/**
 * Share of the brightest light in a direction. The edge lies just below the horizon and climbs to the outside of the road.
 * @param {number} h degrees to the right
 * @param {number} v degrees up
 */
export function beamPattern(h, v) {
  const edge = -0.7 + Math.min(3.4, 0.27 * Math.max(0, h - 2)) + Math.min(1.6, 0.12 * Math.max(0, -h - 4));
  const under = step(0.35, -0.45, v - edge), deep = Math.max(0, edge - v);
  const hot = Math.max(bell(h - 4, 7), bell(h + 4, 7)), flood = 0.62 * bell(h, 33);
  const road = under * (hot + flood * (1 - hot)) * (0.55 + 0.45 * step(0, 0.9, deep)) / (1 + Math.max(0, deep - 1.5) / 4) ** 1.2;
  const stray = 0.09 * bell(h, 38) * bell(Math.max(0, v), 16) * bell(Math.min(0, v), 24);
  return Math.min(1, road + stray);
}

let picture = null;
/** The low beam as a picture, drawn once and shared by every car. */
export function beamTexture() {
  if (picture) return picture;
  const S = 512, data = new Uint8Array(S * S * 4), tx = Math.tan(BEAM.wide * Math.PI / 180), ty = Math.tan(BEAM.high * Math.PI / 180), deg = 180 / Math.PI;
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const a = i / (S - 1) * 2 - 1, b = j / (S - 1) * 2 - 1, x = a * tx, y = b * ty;
    const p = beamPattern(Math.atan(x) * deg, Math.atan(y / Math.hypot(1, x)) * deg) * step(1, 0.7, Math.abs(a)) * step(1, 0.75, Math.abs(b));
    // sRGB steps are fine in the dark, where a plain 8 bit picture would show bands.
    data.fill(Math.round(255 * (p <= 0.0031308 ? 12.92 * p : 1.055 * p ** (1 / 2.4) - 0.055)), (j * S + i) * 4, (j * S + i) * 4 + 4);
  }
  picture = new THREE.DataTexture(data, S, S);
  picture.colorSpace = THREE.SRGBColorSpace;
  picture.minFilter = picture.magFilter = THREE.LinearFilter;
  picture.needsUpdate = true;
  return picture;
}

const C = THREE.ShaderChunk;
const swap = (from, to) => {
  if (!C.lights_fragment_begin.includes(from)) throw new Error('three.js changed its light chunk: js/car/beam.js needs an update');
  C.lights_fragment_begin = C.lights_fragment_begin.replace(from, () => to);
};
swap('bool inSpotLightMap;', 'bool inSpotLightMap;\n  vec3 beamRay, beamGlint;\n  float beamWay = 0.0;');
swap('inSpotLightMap = all( lessThan( abs( spotLightCoord * 2. - 1. ), vec3( 1.0 ) ) );',
  'inSpotLightMap = vSpotLightCoord[ i ].w > 0.0 && all( lessThan( abs( spotLightCoord.xy * 2. - 1. ), vec2( 1.0 ) ) );');
swap('directLight.color = inSpotLightMap ? directLight.color * spotColor.rgb : directLight.color;', /* glsl */`
      beamRay = spotLight.position - geometryPosition;
      beamWay = dot( beamRay, beamRay );
      directLight.color *= inSpotLightMap ? spotColor.rgb * ( beamWay / ( beamWay + ${(BEAM.near ** 2).toFixed(1)} ) ) : vec3( 0.0 );
      directLight.direction = normalize( directLight.direction + geometryNormal * ${BEAM.graze.toFixed(3)} * smoothstep( -0.25, 0.1, dot( geometryNormal, directLight.direction ) ) );`);
// The shadow falls on everything, leaves as well, and fades out before its end instead of stopping there.
const CAST = 'getShadow( spotShadowMap[ i ], spotLightShadow.shadowMapSize, spotLightShadow.shadowIntensity, spotLightShadow.shadowBias, spotLightShadow.shadowRadius, vSpotLightCoord[ i ] )';
swap(`( directLight.visible && receiveShadow ) ? ${CAST} : 1.0;`,
  `directLight.visible && ( receiveShadow || beamWay > 0.0 ) ? mix( ${CAST}, 1.0, smoothstep( ${(BEAM.reach * 0.75).toFixed(1)}, ${BEAM.reach.toFixed(1)}, sqrt( beamWay ) ) ) : 1.0;`);
const SHINE = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
swap(`sqrt( beamWay ) ) ) : 1.0;\n\t\t#endif\n\t\t${SHINE}`, `sqrt( beamWay ) ) ) : 1.0;
    #endif
    beamGlint = reflectedLight.directSpecular;
    ${SHINE}
    if ( beamWay > 0.0 ) {
      vec3 shine = reflectedLight.directSpecular - beamGlint;
      reflectedLight.directSpecular = beamGlint + shine / ( 1.0 + max( shine.r, max( shine.g, shine.b ) ) / ${BEAM.glint.toFixed(2)} );
    }`);

/**
 * The spot light of a car; it shines along +z of its parent. It stays in the scene: off is intensity 0.
 * @param {string} carId
 */
export function createBeam(carId) {
  const angle = 0.95; // rad, wide enough to hold the corners of the picture
  const light = new THREE.SpotLight(lampColor(carId), 0, 0, angle, 0.05, 2), { shadow } = light;
  light.map = beamTexture();
  light.target.position.set(0, 0, 10);
  light.add(light.target);
  shadow.focus = BEAM.high * Math.PI / 180 / angle;
  shadow.camera.userData.beam = true; // castPart (js/world/sunShadow.js) tells headlights from other lamps by it
  shadow.camera.near = 0.3;
  shadow.camera.far = BEAM.reach;
  shadow.bias = -0.0015;
  shadow.normalBias = 0.03;
  const ratio = Math.tan(BEAM.high * Math.PI / 180) / Math.tan(BEAM.wide * Math.PI / 180);
  const size = (px) => shadow.mapSize.set(px, Math.round(px * ratio)); // its sides also give the shape of the picture
  size(1024);
  let on = false, flash = 0;
  const update = () => { light.intensity = BEAM.candela * ((on ? 1 : 0) + FLASH * flash); shadow.autoUpdate = (on || flash > 0) && light.castShadow; shadow.needsUpdate = false; };
  update();
  return {
    light,
    setOn(v) { on = !!v; update(); },
    /** Headlight flash 0..1 on top. */
    setFlash(v) { if (v !== flash) { flash = v; update(); } },
    /** Shadow map of px width, 0 = none. Changes the shader programs of the scene: only while a world loads. */
    setShadow(px) {
      if (px === (light.castShadow ? shadow.mapSize.x : 0)) return;
      shadow.map?.dispose();
      shadow.map = null;
      light.castShadow = px > 0;
      size(px || 1024);
      update();
    },
    dispose() { light.dispose(); },
  };
}
