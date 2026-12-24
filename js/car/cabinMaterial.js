// Everything inside a car is drawn with one shader: leather, suede, cloth, carpet, plastic, metal, stitches and printed
// panels differ in uniforms and pictures only, so they share one program. Glove and sleeve share a second one (armMaterial):
// skinned, with a relief of their own, two kinds of surface chosen by a mask, and folds that deepen as the joint bends.
//
// What the shader adds to MeshStandardMaterial:
// - photo surfaces with normal x, y and roughness in one picture (js/world/photos.js), z is computed;
// - the light of a closed car: sun, moon and street lamps come in through the windows only (cabinPass), the light of the
//   sky is weakened by the shade baked into the vertices (js/car/cabinShade.js), and mirrors see no sky through the roof;
// - a bright edge on suede and cloth at flat angles, and the soft glow of the dials on the parts around them;
// - parts that move without a mesh of their own: the attribute aMove (x: how far a vertex follows the gear lever, 0 at the foot of
//   the boot to 1 at the knob; y, z: the nitro button on the left and right of the wheel) with uStick, uStickAt and uPress of
//   cabinLight(). A geometry without aMove reads 0 and stays as it is.
//
// roughness and metalness of the three.js material stay at 1 and 0: the real values are uniforms. js/car/carCube.js picks
// materials by those two, and the picture of the world around the car does not belong on surfaces inside of it.
import * as THREE from 'three';

const AMBIENT = 3.3;         // share of the sky light that a place right at the window gets: above 1, all the glass and the bright land around it add up
const GLASS = 0.78;          // light that passes a window
const GREY = 0.45;           // how much of its colour the sky light loses on the way: it arrives over the road, the trees and the lining
const LEAK = 0.12;           // light in the darkest corner: it bounces around in the cabin

const GLOW = 6;              // how strongly dials and displays light what is around them

const lights = new WeakMap();

/**
 * What the light in one car depends on: where its windows, roof and pillars are, and where the car is. One object per seat
 * (the measurements of buildModel), shared by all materials of that car.
 * @param {object} seat
 * @returns {{ uniforms: object, bind(group: THREE.Object3D, stay?: boolean): void }} bind: the group whose space is the body space;
 *   with `stay` later calls change nothing (the car itself outlives its cockpit)
 */
export function cabinLight(seat) {
  let light = lights.get(seat);
  if (light) return light;
  const { cabin, side, belt, dashTop, dashRear, header, seatZ } = seat;
  const p = new THREE.Vector3(), a = (cabin.pillarA[0] + cabin.pillarA[1]) / 2;
  const foot = cabin.point(a, 0.02, new THREE.Vector3()), head = cabin.point(a, 0.98, new THREE.Vector3());
  const post = cabin.point((cabin.windows[0][1] + (cabin.windows[1]?.[0] ?? cabin.windows[0][1])) / 2, 0.5, p).z; // between the side windows
  const uniforms = {
    uBody: { value: new THREE.Matrix4() },
    uWindow: { value: new THREE.Vector4(side, belt, header.y + 0.01, head.x) },                        // half width, sill, roof height, half width of the roof
    uRoof: { value: new THREE.Vector4(seatZ - 0.62, header.z, dashRear + 0.327, dashTop - 0.045) },      // roof from, to; foot of the windscreen and its height
    uPostFoot: { value: new THREE.Vector4(foot.x, foot.y, foot.z, post) },
    uPostHead: { value: head },
    uGlowColor: { value: new THREE.Color('#5b9dff') },
    uHands: { value: [new THREE.Vector4(), new THREE.Vector4()] },                                       // where the hands lie on something, and how firmly
    uStick: { value: new THREE.Vector2() },                                                              // gear lever: rad about x (+ = forward) and about z (+ = to the passenger)
    uStickAt: { value: new THREE.Vector3() },                                                            // and the point it turns about
    uPress: { value: new THREE.Vector2() },                                                              // m the nitro buttons are pressed in, left and right
    uDials: { value: new THREE.Vector4() },                                                              // place of the lit dials, strength: 0 without a cockpit
  };
  let held = false;
  light = { uniforms, bind(group, stay = false) { if (!held) uniforms.uBody.value = group.matrixWorld; held ||= stay; } };
  lights.set(seat, light);
  return light;
}

const PARS_VERTEX = /* glsl */`
  uniform mat4 uBody;
  uniform vec2 uTile;
  attribute vec2 aCabin;   // 0: how much darker than at the window, 1: light of the dials; a geometry without it is in the open
  varying vec2 vCabin;
  varying vec3 vAt;        // body space
`;

/** What moves inside a mesh (cabin program only, the arms have bones). */
const MOVE_VERTEX = /* glsl */`
  attribute vec3 aMove;
  uniform vec2 uStick, uPress;
  uniform vec3 uStickAt;
  vec3 bend( vec3 v ) {
    vec2 s = sin( uStick * aMove.x ), c = cos( uStick * aMove.x );
    v.yz = vec2( c.x * v.y - s.x * v.z, s.x * v.y + c.x * v.z );
    v.xy = vec2( c.y * v.x - s.y * v.y, s.y * v.x + c.y * v.y );
    return v;
  }
`;

const PARS_FRAGMENT = /* glsl */`
  uniform mat4 uBody;
  uniform vec4 uWindow, uRoof, uPostFoot, uDials, uHands[ 2 ];
  uniform vec3 uPostHead, uGlowColor, uThread;
  uniform vec4 uRelief;    // slope, mean of the picture, mean roughness of the picture, share of the picture in the roughness
  uniform vec4 uSurface;   // roughness, metal, bright edge, own light
  uniform vec2 uShade;     // body height that is dark, body height that is open
  varying vec2 vCabin;
  varying vec3 vAt;

  /** View space to body space, directions. */
  vec3 toBody( vec3 v ) { return ( v * mat3( viewMatrix ) ) * mat3( uBody ); }

  /** Share of the light from direction l (body space, toward the light) that reaches this place through a window. */
  float cabinPass( vec3 l ) {
    vec3 p = vAt;
    float s = l.x < 0.0 ? - 1.0 : 1.0, pass = 1.0;
    // Out at the side, below the sill: the door. Between the side windows: the pillar.
    float t = ( s * uWindow.x - p.x ) / ( s * max( abs( l.x ), 1e-3 ) );
    if ( t > 0.0 ) {
      vec2 q = p.yz + l.yz * t;
      pass *= smoothstep( uWindow.y - 0.02, uWindow.y + 0.03, q.x ) * smoothstep( 0.03, 0.06, abs( q.y - uPostFoot.w ) );
    }
    // Out at the top: the roof.
    if ( l.y > 0.0 ) {
      vec2 q = p.xz + l.xz * max( 0.0, uWindow.z - p.y ) / l.y;
      pass *= 1.0 - smoothstep( 0.025, - 0.025, abs( q.x ) - uWindow.w ) * smoothstep( uRoof.x - 0.03, uRoof.x + 0.03, q.y ) * smoothstep( uRoof.y + 0.025, uRoof.y - 0.025, q.y );
    }
    // Out at the front below the windscreen, or at the back below the rear one.
    float end = l.z > 0.0 ? uRoof.z : uRoof.x - 0.5, u = ( end - p.z ) / ( l.z > 0.0 ? max( l.z, 1e-3 ) : min( l.z, - 1e-3 ) );
    if ( u > 0.0 ) pass *= smoothstep( - 0.02, 0.02, p.y + l.y * u - ( l.z > 0.0 ? uRoof.w : uWindow.y ) );
    // The pillar beside the windscreen, on the side the light comes from.
    vec3 foot = vec3( s * uPostFoot.x, uPostFoot.yz ) - p, along = vec3( s * uPostHead.x, uPostHead.yz ) - p - foot, n = cross( l, along );
    if ( dot( foot + along * 0.5, l ) > 0.1 ) pass *= smoothstep( 0.03, 0.06, abs( dot( foot, n ) ) / max( length( n ), 1e-4 ) );
    return pass * ${GLASS.toFixed(2)};
  }
`;

/**
 * Picture, relief, roughness and metal of one surface. Leaves for the rest of the shader: pack, slope, rough, metal, edgeShine
 * (bright edge at flat angles), shut (light that a fold lets in) near_ (how much it catches of the glow of the dials),
 * night_ (how many times more of it in the dark) and rim_ (share of it that shines along the outline, whatever the colour).
 */
const CABIN_SURFACE = /* glsl */`
      vec4 cover = texture2D( map, vMapUv ), pack = texture2D( normalMap, vNormalMapUv );
      diffuseColor.rgb = mix( uThread, diffuseColor.rgb * cover.rgb / uRelief.y, cover.a );
      totalEmissiveRadiance += pack.rgb * uSurface.w;
      vec2 slope = ( pack.xy * 2.0 - 1.0 ) * uRelief.x;
      float rough = uSurface.x + ( pack.b - uRelief.z ) * uRelief.w, metal = uSurface.y * cover.a, edgeShine = uSurface.z, shut = 1.0, near_ = 1.0, night_ = 0.0, rim_ = 0.0;
      for ( int i = 0; i < 2; i++ ) shut *= 1.0 - 0.75 * uHands[ i ].w * smoothstep( 0.075, 0.03, distance( vAt, uHands[ i ].xyz ) ); // the shade of a hand`;

/** Lights reach the cabin through the windows. Shadow maps are not asked: in them the car itself, glass included, is solid. */
function lightChunk() {
  return THREE.ShaderChunk.lights_fragment_begin
    .replaceAll('receiveShadow', 'false')
    .replace(/get(Point|Spot|Directional)LightInfo\(.*?\);/g, (call) => `${call}\n if ( directLight.visible && dot( directLight.direction, geometryNormal ) > 0.0 ) directLight.color *= cabinPass( toBody( directLight.direction ) );`);
}

function patch(s, surface) {
  s.vertexShader = s.vertexShader
    .replace('#include <common>', `#include <common>\n${PARS_VERTEX}`)
    .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv *= uTile; vNormalMapUv *= uTile;')
    .replace('#include <project_vertex>', `#include <project_vertex>
      vAt = ( ( modelMatrix * vec4( transformed, 1.0 ) ).xyz - uBody[ 3 ].xyz ) * mat3( uBody );
      vCabin = aCabin;`);
  s.fragmentShader = s.fragmentShader
    .replace('#include <common>', `#include <common>\n${PARS_FRAGMENT}`)
    .replace('#include <map_fragment>', surface)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( rough, 0.06, 1.0 );')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
    .replace('#include <normal_fragment_maps>', 'normal = normalize( tbn * vec3( slope, sqrt( max( 0.05, 1.0 - dot( slope, slope ) ) ) ) );')
    .replace('#include <lights_fragment_begin>', lightChunk())
    .replace('#include <aomap_fragment>', /* glsl */`
      float open = ( 1.0 - vCabin.x ) * smoothstep( uShade.x, uShade.y, vAt.y ), sky = ( ${LEAK.toFixed(2)} + ${(1 - LEAK).toFixed(2)} * open ) * shut;
      float flat_ = 1.0 - saturate( dot( geometryNormal, geometryViewDir ) ), edge = 1.0 + edgeShine * flat_ * flat_ * flat_;
      reflectedLight.directDiffuse *= edge * ( 0.35 + 0.65 * shut );
      reflectedLight.directSpecular *= shut;
      reflectedLight.indirectDiffuse = mix( reflectedLight.indirectDiffuse, material.diffuseColor * dot( irradiance, vec3( 0.2126, 0.7152, 0.0722 ) ) * RECIPROCAL_PI, ${GREY} );
      reflectedLight.indirectDiffuse *= edge * sky * ${AMBIENT.toFixed(2)};
      // The dials also reach what moves in front of them: hands, wheel rim, levers.
      vec3 dial = uDials.xyz - vAt;
      float near = dot( dial, dial ) + 1e-4, faced = max( 0.0, dot( toBody( geometryNormal ), dial ) / sqrt( near ) + 0.25 );
      // night_: how much more of it an eye used to the dark sees on the hands; by day that is lost in the light from outside.
      float dim = 6.0 * dot( irradiance, vec3( 0.2126, 0.7152, 0.0722 ) );
      float lit_ = uDials.w * near_ * ( 1.0 + night_ / ( 1.0 + dim * dim ) ) / ( 1.0 + near * ( 60.0 + near * 1500.0 ) );
      vec3 shine = uGlowColor * ${GLOW.toFixed(2)} * ( ( vCabin.y + lit_ * faced ) * material.diffuseColor + lit_ * rim_ * flat_ * flat_ );
      reflectedLight.indirectDiffuse += shine / ( 1.0 + night_ * max( shine.r, max( shine.g, shine.b ) ) ); // light suede must not look lit from inside
      // Mirrored upward there is the roof, downward the cabin itself: only the band of the windows is bright.
      float high = toBody( reflect( - geometryViewDir, geometryNormal ) ).y;
      reflectedLight.indirectSpecular *= sky * ( 0.12 + 0.88 * smoothstep( - 0.3, 0.05, high ) * smoothstep( 0.8, 0.45, high ) );`);
}

/**
 * @param {{ uniforms: object }} light cabinLight(seat)
 * @param {object} o color; map and pack: textures ({ normal x, y, roughness } or, with `lit`, the picture of what glows);
 *   tile: repeats per unit of uv; relief; mean, packMean: means of the pictures; rough, grain (share of the picture in the
 *   roughness), metal, edge (bright edge at flat angles), lit (strength of the glowing picture), thread: colour where the
 *   picture is clear, shade: [dark, open] body heights for parts without baked shade; vertexColors, side
 * @returns {THREE.MeshStandardMaterial}
 */
export function cabinMaterial(light, { color = '#ffffff', map, pack, tile = [1, 1], relief = 0, mean = 1, packMean = 0, rough = 0.6, grain = 0, metal = 0, edge = 0, lit = 0,
  thread = '#ffffff', shade = [-9, -8], vertexColors = false, side = THREE.FrontSide }) {
  const m = new THREE.MeshStandardMaterial({ color, map, normalMap: pack, vertexColors, side, roughness: 1, metalness: 0 });
  const own = {
    uTile: { value: new THREE.Vector2(...tile) }, uRelief: { value: new THREE.Vector4(relief, mean, packMean, grain) },
    uSurface: { value: new THREE.Vector4(rough, metal, edge, lit) }, uThread: { value: new THREE.Color(thread) }, uShade: { value: new THREE.Vector2(...shade) },
  };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, light.uniforms, own);
    patch(s, CABIN_SURFACE);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${MOVE_VERTEX}`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nif ( aMove.x > 0.0 ) objectNormal = bend( objectNormal );')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      if ( aMove.x > 0.0 ) transformed = bend( transformed - uStickAt ) + uStickAt;
      transformed.z += dot( aMove.yz, uPress );`);
  };
  m.customProgramCacheKey = () => 'cabin';
  m.userData.cabin = own;
  return m;
}

const ARM_VERTEX = /* glsl */`
  attribute vec3 aFist;    // way of a vertex in the rest pose when the joint is bent all the way: folds and pads
  attribute vec4 nFist;    // its normal then; w: how its creases answer, + deeper in the fist (palm), - gone in it (back of the joints)
  attribute vec2 aGrain;   // metres on the surface
  uniform vec2 uFist;      // x: how much of that, -1..1
  uniform vec4 uBar;       // body space: middle of the bar the hand holds, and how firmly it does
  uniform vec3 uBarAxis;
  varying vec2 vAtlas;
  varying float vHeld;     // 1 on the bar
  varying float vPalm;     // 1 on the palm and the inner side of the fingers
  varying float vFold;     // strength of the creases, 1 as drawn
`;

const ARM_FRAGMENT = /* glsl */`
  uniform sampler2D map2, pack2, uFolds, uMask;
  uniform vec4 uTiles;     // repeats per metre of the two photos
  uniform vec3 uColors[ 4 ]; // main, second, accent, thread
  uniform vec4 uRelief2, uSurface2;
  uniform vec3 uWear;      // strength of the relief picture, how worn the palm is, how much of the photo shows in the main colour
  varying vec2 vAtlas;
  varying float vHeld, vPalm, vFold;
`;

const ARM_SURFACE = /* glsl */`
      vec4 mask = texture2D( uMask, vAtlas ), fold = texture2D( uFolds, vAtlas );
      vec4 pack = texture2D( normalMap, vNormalMapUv * uTiles.xy ), other = texture2D( pack2, vNormalMapUv * uTiles.zw );
      vec3 cover = mix( vec3( 1.0 ), texture2D( map, vMapUv * uTiles.xy ).rgb / uRelief.y, uWear.z ), cover2 = texture2D( map2, vMapUv * uTiles.zw ).rgb / uRelief2.y;
      float second = smoothstep( 0.25, 0.75, mask.r ), thread = smoothstep( 0.25, 0.75, mask.b ), cavity = fold.b;
      // Where a palm has held a wheel for years it is rubbed smooth: a little paler on what stands out.
      float worn = uWear.y * vPalm * smoothstep( 0.7, 1.0, cavity );
      vec3 tone = mix( uColors[ 0 ] * mix( cover, vec3( 1.12 ), worn * 0.5 ), uColors[ 1 ] * mix( cover2, vec3( 1.5 ), worn * 0.5 ), second );
      tone = mix( tone, uColors[ 2 ] * mix( cover, cover2, second ), smoothstep( 0.25, 0.75, mask.g ) );
      tone = mix( tone, uColors[ 3 ], thread ) * mix( 0.45, 1.0, cavity ); // dust and shade settle in the folds
      diffuseColor.rgb = tone;
      vec2 slope = mix( ( pack.xy * 2.0 - 1.0 ) * uRelief.x, ( other.xy * 2.0 - 1.0 ) * uRelief2.x, second ) * ( 1.0 - thread ) + ( fold.xy * 2.0 - 1.0 ) * uWear.x * vFold;
      float rough = mix( uSurface.x + ( pack.b - uRelief.z ) * uRelief.w, uSurface2.x + ( other.b - uRelief2.z ) * uRelief2.w, second );
      rough = mix( rough - 0.16 * worn, 0.6, thread ) + 0.2 * ( 1.0 - cavity );
      float metal = 0.0, edgeShine = mix( uSurface.z, uSurface2.z, second ) * ( 1.0 - thread );
      float shut = mix( 0.25, 1.0, cavity ) * ( 1.0 - 0.8 * vHeld ), near_ = 1.5 * shut; // displays and radio shine on the hands as well
      float night_ = 5.0, rim_ = 0.012;`;

/**
 * Glove and sleeve. The geometry brings uv (its place in `folds` and `mask`), aGrain, aFist and nFist.
 * @param {{ uniforms: object }} light cabinLight(seat)
 * @param {object} o main, second: { map, pack, size: metres per repeat, relief, mean, packMean, rough, grain, edge }; folds: picture of the
 *   relief (slope x, y, how open to the light); mask: picture (second surface, accent, thread); colors: main, second, accent, thread;
 *   depth: strength of `folds`; worn: 0..1 on the palm; print: how much of its photo the main colour shows; shade: [dark, open] body heights
 * @returns {THREE.MeshStandardMaterial} userData.cabin: its uniforms; uFist, uBar and uBarAxis follow the arm
 */
export function armMaterial(light, { main, second, folds, mask, colors, depth = 1, worn = 0, print = 1, shade }) {
  const m = new THREE.MeshStandardMaterial({ map: main.map, normalMap: main.pack, roughness: 1, metalness: 0 });
  const relief = (s) => ({ value: new THREE.Vector4(s.relief, s.mean, s.packMean, s.grain) }), surface = (s) => ({ value: new THREE.Vector4(s.rough, 0, s.edge, 0) });
  const own = {
    uTile: { value: new THREE.Vector2(1, 1) }, uTiles: { value: new THREE.Vector4(1 / main.size[0], 1 / main.size[1], 1 / second.size[0], 1 / second.size[1]) },
    uRelief: relief(main), uRelief2: relief(second), uSurface: surface(main), uSurface2: surface(second), uShade: { value: new THREE.Vector2(...shade) },
    map2: { value: second.map }, pack2: { value: second.pack }, uFolds: { value: folds }, uMask: { value: mask }, uThread: { value: new THREE.Color() },
    uColors: { value: colors.map((c) => new THREE.Color(c)) }, uWear: { value: new THREE.Vector3(depth, worn, print) },
    uFist: { value: new THREE.Vector2() }, uBar: { value: new THREE.Vector4() }, uBarAxis: { value: new THREE.Vector3(1, 0, 0) },
  };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, light.uniforms, own);
    patch(s, ARM_SURFACE);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${ARM_VERTEX}`)
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvAtlas = uv; vMapUv = aGrain; vNormalMapUv = aGrain;')
      .replace('#include <beginnormal_vertex>', `vec3 objectNormal = normalize( mix( normal, nFist.xyz, clamp( uFist.x, 0.0, 1.0 ) ) );
      vPalm = smoothstep( 0.1, 0.8, - objectNormal.y );
      vFold = max( 0.1, 1.0 + nFist.w * ( uFist.x - 0.4 ) * 1.4 );`)
      .replace('#include <begin_vertex>', 'vec3 transformed = position + aFist * uFist.x;')
      .replace('#include <project_vertex>', `#include <project_vertex>
      vec3 off = transformed - uBar.xyz;
      vHeld = uBar.w * smoothstep( 0.034, 0.018, length( cross( off, uBarAxis ) ) );`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${ARM_FRAGMENT}`);
  };
  m.customProgramCacheKey = () => 'arm';
  m.userData.cabin = own;
  return m;
}
