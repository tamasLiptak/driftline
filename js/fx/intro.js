// The start of a run: the own car at its place in the dark. Its headlights come on, a soft light from behind draws its shape, it revs
// once, then the dark lifts off the real place around it and the camera goes round to the player's view. Only on the own screen: the
// world, and a room with it, goes on beneath. js/main.js says when (beginIntro) and holds the car meanwhile.
//
// The frame of the game is drawn as always. Over it lies one more picture: the car alone, in materials of its own, and as much black as
// the time asks for. So it needs no other light in the world, no post effects and is the same on every graphics tier.
import * as THREE from 'three';

/** s from the start of the intro. lamps: on the hit of its sound (SAMPLES.intro, js/audio/samples.js). rev: from, top reached, let go, idle again. tint: the white lamps get their own colour. dip: a view from the seat comes after a short dark. */
export const INTRO = Object.freeze({ lamps: 0.92, shape: [1.1, 2.3], rev: [1.7, 2.15, 2.4, 3.3], reveal: [3.1, 5.1], swing: [3.5, 6.5], tint: [3.8, 5.0], end: 6.5, seatEnd: 5.8, dip: 0.25, after: 0.4 });
/**
 * The light around the car in the dark, linear: on its edges, on the road, and how strong that one is. 'cool' is the first one the user
 * saw (2027-01-02); 'paint' takes the colour the player's car is painted in: the user's choice. AMBIENT_IN_USE is the one on show.
 */
export const AMBIENT = Object.freeze({ cool: { shape: [0.86, 0.93, 1], road: [0.8, 0.9, 1], glow: 0.0022 }, paint: { shape: null, road: null, glow: 0.003 } });
export const AMBIENT_IN_USE = 'paint';
/** Share by which the lamps go down on the way from white to their own colour. */
const TINT_DIP = 0.5;
/** Light under the car in the dark, a share of that on the road: nothing else is lit there. */
const UNDER = 0.35;
/** Share of the redline the rev reaches. */
const REV_TOP = 0.8;
/** The picture before the swing: m in front of the car and above the road, m nearer by then, vertical degrees. side: m beside the car on the way round. */
const FRONT = { far: 7.2, push: 0.55, high: 0.72, aim: 0.6, fov: 25 }, SIDE = 2.9, SIDE_HIGH = 0.3;

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const soft = (a, b, t) => { const u = clamp01((t - a) / (b - a)); return u * u * (3 - 2 * u); };
const mix = (a, b, k) => a + (b - a) * k;

/** How much of the world is seen at t s, 0..1. seat: the run goes on in a view from inside the car. */
export function revealAt(t, seat = false) {
  const r = soft(INTRO.reveal[0], INTRO.reveal[1], t);
  return seat ? r * (1 - soft(INTRO.seatEnd - INTRO.dip, INTRO.seatEnd, t)) : r;
}
/** Headlights 0..1: two short tries, then on. */
export function lampsAt(t) {
  const s = t - INTRO.lamps;
  if (s < 0) return 0;
  if (s < 0.07) return 0.7;
  if (s < 0.15) return 0.05;
  return mix(0.55, 1, soft(0.15, 0.5, s));
}
/** Colour of the lamps at t s, into `out`: white in the dark, softly down and up again in their `own` colour while the camera moves. */
export function lampTint(t, own, out) {
  const k = soft(INTRO.tint[0], INTRO.tint[1], t), dip = 1 - TINT_DIP * Math.sin(Math.PI * k);
  return out.setRGB(mix(1, own.r, k) * dip, mix(1, own.g, k) * dip, mix(1, own.b, k) * dip);
}
/** Light in the colour of a paint: as bright for a dark blue as for a yellow. */
export function paintLight(hex, out = new THREE.Color()) {
  out.set(hex).multiplyScalar(1 / Math.max(0.001, out.r, out.g, out.b));
  out.setRGB(mix(out.r, 1, 0.025), mix(out.g, 1, 0.025), mix(out.b, 1, 0.025));
  return out.multiplyScalar(Math.min(2, 0.7 / (0.2126 * out.r + 0.7152 * out.g + 0.0722 * out.b)));
}
/** Engine at t s: { rpm, throttle } as in CarState, for the sound alone. */
export function revAt(t, idle, out = {}) {
  const [from, top, off, end] = INTRO.rev;
  const u = t < from ? 0 : t < top ? 1 - (1 - (t - from) / (top - from)) ** 2 : t < off ? 1 : (1 - clamp01((t - off) / (end - off))) ** 2;
  out.rpm = mix(idle, Math.max(idle, REV_TOP), u); out.throttle = t >= from && t < off ? 1 : 0;
  return out;
}

const VERT = /* glsl */`
  varying vec3 vN, vAt; varying vec2 vUv2;
  #include <common>
  #include <skinning_pars_vertex>
  void main() {
    #include <beginnormal_vertex>
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    #include <begin_vertex>
    #include <skinning_vertex>
    vec4 p = vec4(transformed, 1.0); vec3 n = objectNormal;
    #ifdef USE_INSTANCING
      p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
    #endif
    p = modelMatrix * p; vAt = p.xyz; vN = transpose(inverse(mat3(modelMatrix))) * n; vUv2 = uv;
    gl_Position = projectionMatrix * viewMatrix * p;
  }`;
// Light as in a dark studio: a long soft lamp low above the far side of the car, mirrored in the surfaces that look up, and a faint edge.
const SHAPE = /* glsl */`
  uniform float uLight, uGloss; uniform vec3 uAhead, uUp, uTint;
  varying vec3 vN, vAt;
  void main() {
    vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0), v = normalize(cameraPosition - vAt), r = reflect(-v, n);
    float nv = clamp(dot(n, v), 0.0, 1.0), up = dot(r, uUp), away = -dot(r, uAhead), f = 0.015 + 0.985 * pow(1.0 - nv, 4.0);
    float lamp = smoothstep(0.02, 0.16, up) * smoothstep(0.8, 0.3, up) * smoothstep(0.35, 0.85, away);
    float edge = pow(1.0 - nv, 5.0) * smoothstep(-0.25, 0.5, dot(n, uUp));
    gl_FragColor = vec4(uTint * uLight * uGloss * (lamp * f * 0.75 + edge * 0.1), 1.0);
  }`;
const LAMP = /* glsl */`
  uniform sampler2D uMap; uniform vec3 uColor; uniform float uPower;
  varying vec2 vUv2;
  void main() { vec3 c = texture2D(uMap, vUv2).rgb; gl_FragColor = vec4(c * uColor * uPower * 5.0, 1.0); }`;
// On the road: the pools of both headlights in front of the car and a breath of light around it.
const FLOOR = /* glsl */`
  uniform float uLight, uPower, uRing; uniform vec3 uColor, uTint; uniform vec2 uLampAt;
  varying vec2 vUv2;
  void main() {
    vec2 p = (vUv2 - 0.5) * vec2(18.0, 22.0); float far = p.y - uLampAt.y, a = abs(p.x) - uLampAt.x, wide = 0.7 + 0.16 * max(far, 0.0);
    float pool = far > 0.0 ? smoothstep(0.1, 2.2, far) * exp(-far * 0.3) * exp(-a * a / (wide * wide)) : 0.0;
    float d = length(p * vec2(1.0, 0.72)), ring = exp(-d * d * 0.06) * uRing;
    float edge = smoothstep(1.0, 0.7, max(abs(vUv2.x - 0.5), abs(vUv2.y - 0.5)) * 2.0);
    gl_FragColor = vec4((uColor * pool * uPower * 0.012 + uTint * ring * uLight) * edge, 1.0);
  }`;
const QUAD = 'varying vec2 vUv2; void main() { vUv2 = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
// The car over the frame. alpha: how much of the frame stays (see the blending below).
const OVER = /* glsl */`
  uniform sampler2D uCar; uniform float uSeen, uShow, uGlow, uAspect; uniform vec4 uLamp[2]; uniform vec3 uColor;
  varying vec2 vUv2;
  void main() {
    vec3 c = texture2D(uCar, vUv2).rgb;
    for (int i = 0; i < 2; i++) {
      vec2 d = (vUv2 - uLamp[i].xy) * vec2(uAspect, 1.0) / uLamp[i].z; float q = dot(d, d), flat_ = d.x * d.x * 0.22 + d.y * d.y * 90.0;
      c += uColor * uGlow * uLamp[i].w * (0.055 * exp(-q * 5.0) + 0.006 / (1.0 + q * 2.5) * exp(-q * 0.12) + 0.006 * exp(-flat_));
    }
    c = 1.0 - exp(-c * 1.5);
    c = mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
    c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0; // no bands in the dark
    gl_FragColor = vec4(max(c, 0.0) * uShow, uSeen);
  }`;

/** @param {THREE.WebGLRenderer} renderer */
export function createIntro(renderer) {
  const axes = { uAhead: { value: new THREE.Vector3() }, uUp: { value: new THREE.Vector3() } }, light = { value: 0 }, power = { value: 0 }, color = { value: new THREE.Color(1, 1, 1) };
  const around = { value: new THREE.Color() }, onRoad = { value: new THREE.Color() }, ring = { value: 0 }, own = new THREE.Color();
  const shape = (gloss, side) => new THREE.ShaderMaterial({ name: 'intro.shape', vertexShader: VERT, fragmentShader: SHAPE, side, uniforms: { ...axes, uTint: around, uLight: light, uGloss: { value: gloss } } });
  const skin = shape(1, THREE.FrontSide), glass = shape(0.55, THREE.FrontSide), rest = shape(0.16, THREE.DoubleSide);
  const lamp = new THREE.ShaderMaterial({ name: 'intro.lamp', vertexShader: VERT, fragmentShader: LAMP, uniforms: { uMap: { value: null }, uColor: color, uPower: power } });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(18, 22).rotateX(Math.PI / 2), new THREE.ShaderMaterial({
    name: 'intro.floor', vertexShader: VERT, fragmentShader: FLOOR, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uLight: light, uPower: power, uColor: color, uTint: onRoad, uRing: ring, uLampAt: { value: new THREE.Vector2() } } }));
  floor.name = 'intro floor'; floor.frustumCulled = false;
  const over = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    name: 'intro.over', vertexShader: QUAD, fragmentShader: OVER, depthTest: false, depthWrite: false, transparent: true, toneMapped: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { uCar: { value: null }, uSeen: { value: 0 }, uShow: { value: 1 }, uGlow: power, uAspect: { value: 1 }, uLamp: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uColor: color } }));
  over.frustumCulled = false;
  const u = over.material.uniforms, flat = new THREE.Camera(), size = new THREE.Vector2(), black = new THREE.Color(0), cleared = new THREE.Color();
  const v = new THREE.Vector3(), end = new THREE.Vector3(), to = new THREE.Vector3(), idle = { rpm: 0, throttle: 0 };
  let target = null, view = null, lampAt = null, heard = null, heardOf = null, t = 0, on = false, seat = false, still = false, after = 0;
  const swaps = [], hidden = [];

  /** The car in the materials of the dark; everything that is not its body stays away. */
  function dress() {
    swaps.length = hidden.length = 0;
    view.group.traverse((o) => {
      if (o === floor || !(o.isMesh || o.isPoints || o.isSprite || o.isLine)) return;
      const m = o.material, as = !o.isMesh || o.isSkinnedMesh || Array.isArray(m) ? null : m === view.lampGlass ? lamp : !m.isMeshStandardMaterial ? null
        : m.transparent ? (m.opacity > 0.4 ? glass : null) : m.name === 'carPaint' || m.isMeshPhysicalMaterial ? skin : rest;
      if (as) { swaps.push(o, m); o.material = as; } else if (o.visible) { hidden.push(o); o.visible = false; }
    });
  }
  function undress() {
    for (let i = 0; i < swaps.length; i += 2) swaps[i].material = swaps[i + 1];
    for (const o of hidden) o.visible = true;
    swaps.length = hidden.length = 0;
  }

  /** The car alone into its own picture. */
  function drawCar(camera, under) {
    const g = view.group, was = renderer.getRenderTarget(), alpha = renderer.getClearAlpha(), { autoClear } = renderer, { autoUpdate, needsUpdate } = renderer.shadowMap;
    renderer.getClearColor(cleared);
    renderer.getDrawingBufferSize(size);
    target ??= new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4, generateMipmaps: false });
    if (target.width !== size.x || target.height !== size.y) target.setSize(size.x, size.y);
    axes.uAhead.value.setFromMatrixColumn(g.matrixWorld, 2).normalize(); axes.uUp.value.setFromMatrixColumn(g.matrixWorld, 1).normalize();
    g.add(floor);
    dress();
    renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false; // the lights of the car keep the shadows of the world
    renderer.setRenderTarget(target); renderer.setClearColor(black, 0); renderer.autoClear = true;
    try {
      renderer.render(g, camera);
      if (under) { // the light under the car comes on with the lamps
        const { sky } = under;
        under.sky = 0; under.power = UNDER * power.value; renderer.autoClear = false;
        renderer.render(under.mesh, camera);
        under.sky = sky; under.power = 1;
      }
    } finally {
      undress(); g.remove(floor);
      renderer.setRenderTarget(was); renderer.setClearColor(cleared, alpha); renderer.autoClear = autoClear;
      Object.assign(renderer.shadowMap, { autoUpdate, needsUpdate });
    }
    u.uCar.value = target.texture;
    // Where the lamps are in the picture, how large a metre is there, and whether they look this way.
    const body = view.spotLight.parent.matrixWorld;
    for (let i = 0; i < 2; i++) {
      v.set(lampAt[0] * (i ? -1 : 1), lampAt[1], lampAt[2]).applyMatrix4(body);
      const facing = to.copy(camera.position).sub(v).normalize().dot(axes.uAhead.value);
      v.applyMatrix4(camera.matrixWorldInverse); const far = -v.z;
      v.applyMatrix4(camera.projectionMatrix);
      u.uLamp.value[i].set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5, 0.42 * camera.projectionMatrix.elements[5] * 0.5 / Math.max(0.5, far), far > 0.5 ? clamp01(facing * 1.4 - 0.2) : 0);
    }
    u.uAspect.value = size.x / size.y;
  }
  function lay() {
    const { autoClear } = renderer, was = renderer.getRenderTarget();
    renderer.setRenderTarget(null); renderer.autoClear = false;
    renderer.render(over, flat);
    renderer.autoClear = autoClear; renderer.setRenderTarget(was);
  }
  function take(next, lamps) {
    view = next; lampAt = lamps;
    lamp.uniforms.uMap.value = view.lampGlass.emissiveMap;
    floor.position.copy(view.group.worldToLocal(v.copy(view.group.position))); floor.position.y = -view.glowAt.rest + 0.03; floor.position.z = view.glowAt.back;
    floor.material.uniforms.uLampAt.value.set(lampAt[0], lampAt[2]);
  }
  /** The real lamps, their light on the road and in the air follow the colour of the moment. */
  function tintLamps(c) { view.lampGlass.emissive.copy(c); view.spotLight?.color.copy(c); view.beam?.color.copy(c); }
  function lightAround(paint) {
    const a = AMBIENT[AMBIENT_IN_USE];
    if (a.shape) { around.value.fromArray(a.shape); onRoad.value.fromArray(a.road); } else { paintLight(paint, around.value); onRoad.value.copy(around.value); }
    ring.value = a.glow;
  }
  function free() { target?.dispose(); target = null; u.uCar.value = null; }

  return {
    /** The car stands and the camera belongs to the intro. */
    get on() { return on; },
    /** s since it began. */
    get time() { return t; },
    /** Something of the dark still lies over the picture. */
    get covers() { return on || after > 0; },

    /** Build its programs behind a loading screen: draws the car once (js/main.js warmUp). */
    warm(next, lamps, camera, under = null) {
      take(next, lamps);
      drawCar(camera, under); u.uSeen.value = 1; u.uShow.value = 0; lay();
      if (!on) free();
    },
    /**
     * @param {object} next car view (js/car/carView.js) @param {number[]} lamps its entry in LAMPS
     * @param {{ inside?: boolean, calm?: boolean, paint?: string }} [o] inside: the run goes on in the seat or on the bonnet; calm: no way round the car;
     *   paint: colour of the car
     */
    start(next, lamps, { inside = false, calm = false, paint = '#b9bdc2' } = {}) {
      this.stop();
      take(next, lamps);
      own.copy(view.lampGlass.emissive); lightAround(paint);
      tintLamps(lampTint(0, own, color.value));
      t = 0; on = true; seat = inside || calm; still = calm; after = 0;
    },
    /** Once per frame. @returns {boolean} true in the frame in which it is over */
    step(dt) {
      if (!on) { if (after > 0 && (after = Math.max(0, after - dt)) === 0) free(); return false; }
      t += dt;
      tintLamps(lampTint(t, own, color.value));
      return t >= (seat ? INTRO.seatEnd : INTRO.end);
    },
    /** Over, by itself or because something else begins. fade: a view from the seat comes out of the dark. */
    stop(fade = false) {
      if (!on && !after) return;
      if (on) tintLamps(own);
      on = false; after = fade && seat ? INTRO.after : 0;
      if (!after) free();
    },
    /** The car as its engine is heard: the real one, but it revs. */
    voice(car) {
      if (heardOf !== car) { heardOf = car; heard = Object.create(car); for (const k of ['rpm', 'throttle', 'gear']) Object.defineProperty(heard, k, { value: 0, writable: true }); }
      revAt(t, car.rpm, idle); // it stands: its own rpm is the idle
      heard.rpm = idle.rpm; heard.throttle = idle.throttle; heard.gear = 0;
      return heard;
    },

    /** Put the camera at its place. It comes as the chase camera left it: that is where the way ends. */
    film(camera, car, track) {
      const s = seat ? 0 : 0.5 - 0.5 * Math.cos(Math.PI * clamp01((t - INTRO.swing[0]) / (INTRO.swing[1] - INTRO.swing[0])));
      const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), low = car.pos.y - (car.spec.restHeight ?? 0.5), turn = Math.PI * s;
      end.copy(camera.position); camera.getWorldDirection(to);
      const ex = end.x - car.pos.x, ez = end.z - car.pos.z, back = -(ex * fx + ez * fz), off = ex * fz - ez * fx;
      const wide = Math.max(1, 1.5 / camera.aspect), front = (FRONT.far - (still ? 0 : FRONT.push * soft(0, INTRO.reveal[1], t))) * wide;
      const along = Math.cos(turn) * mix(front, back, s), beside = Math.sin(turn) * SIDE + off * s;
      const x = car.pos.x + fx * along + fz * beside, z = car.pos.z + fz * along - fx * beside;
      const slope = car.forward.y * along * (1 - s), y = low + mix(FRONT.high + slope, end.y - low, s) + Math.sin(turn) * SIDE_HIGH;
      to.multiplyScalar(back + 2.6).add(end);
      camera.up.set(0, 1, 0);
      camera.position.set(x, s < 1 ? Math.max(y, track.heightAt(x, z) + 0.3) : y, z);
      const ahead = soft(0.35, 1, s); // the car stays in the middle until the way is nearly done
      camera.lookAt(mix(car.pos.x, to.x, ahead), mix(low + FRONT.aim, to.y, ahead), mix(car.pos.z, to.z, ahead));
      camera.fov = mix(FRONT.fov, camera.fov, s);
      camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    },

    /** After the frame of the game: the dark and the car in it. under: js/car/underglow.js, filled for this frame. */
    draw(camera, under = null) {
      const r = on ? revealAt(t, seat) : 1 - after / INTRO.after, dark = on ? 1 - soft(INTRO.reveal[0], INTRO.reveal[1], t) : 0;
      if (r >= 1) return;
      const rev = (revAt(t, 0, idle).rpm) / REV_TOP;
      light.value = soft(INTRO.shape[0], INTRO.shape[1], t) * (1 + 0.35 * rev);
      power.value = lampsAt(t) * (1 + 0.15 * rev);
      u.uSeen.value = r; u.uShow.value = dark;
      if (dark > 0) drawCar(camera, under);
      lay();
    },
    dispose() { free(); for (const m of [skin, glass, rest, lamp, floor.material, over.material]) m.dispose(); floor.geometry.dispose(); over.geometry.dispose(); },
  };
}
