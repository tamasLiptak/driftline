// Sky dome, sun, sky light, fog and the environment map for reflections.
import * as THREE from 'three';
import { moodOf } from './moods.js';
import { tierSettings } from './quality.js';
import { attachHaze, HAZE_GLSL, hazeUniforms } from './haze.js';
import { attachSunShadow } from './sunShadow.js';

/** Lightning: how fast a flash fades (1/s), and how much it lifts the sky light at full power. */
const FLASH_FADE = 1 / 0.15, FLASH_FILL = 7;

const SKY_VERT = /* glsl */`
  varying vec3 vDir;
  void main() {
    vDir = position;
    vec4 p = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * p;
    gl_Position.z = gl_Position.w * 0.99999;
  }
`;

const SKY_FRAG = /* glsl */`
  uniform vec3 uSun;
  uniform vec3 uFog;
  uniform float uTime, uRoundStars;
  uniform float uEnv;
  uniform float uFlash;
  uniform sampler2D uNoise;
  uniform vec3 uHorizon, uAway, uZenith, uGlow, uCloudDark, uCloudLit, uCloudSun, uGap, uDisc, uEnvSun, uEnvLine, uEnvGround0, uEnvGround1;
  uniform vec2 uGlowAmount, uCover, uCoverNew;
  uniform float uFront, uSide;   // a change of weather: its clouds come over from one side, 0 none yet, 1 everywhere; share of the light that comes from one side
  uniform float uMilky; // 0..1: the milky way as one sees it far above the lamps of a city
  uniform float uStars, uMoon, uCirrus, uVeil, uBow, uMeet;
  uniform vec3 uMoonDir, uMoonColor, uMoonGlow; // by night the "sun" itself, but on a track whose day goes by
  varying vec3 vDir;
  ${HAZE_GLSL}
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
  }
  const mat2 TURN = mat2(0.8, 0.6, -0.6, 0.8);
  // Heaps of cloud: baked noise at unrelated scales and angles, bent by a slow layer, so no tiling shows.
  float clouds(vec2 p) {
    p += (texture2D(uNoise, p * 0.031).ba - 0.5) * 1.6;
    return 0.56 * texture2D(uNoise, p * 0.068).r + 0.27 * texture2D(uNoise, TURN * p * 0.19).g
      + 0.12 * texture2D(uNoise, TURN * TURN * p * 0.53).b + 0.05 * texture2D(uNoise, p * 1.37).a;
  }
  void main() {
    vec3 d = normalize(vDir);
    float up = max(d.y, 0.0);
    float sd = max(dot(d, uSun), 0.0);
    // 1 toward the sun, 0 on the far side of the sky.
    float toward = dot(normalize(d.xz + 1e-5), normalize(uSun.xz + 1e-5)) * 0.5 * uSide + 0.5;
    vec3 col = mix(mix(uAway, uHorizon, smoothstep(0.1, 0.95, toward)), uZenith, 1.0 - exp(-up * 3.4));
    col += uGlow * (uGlowAmount.x * pow(sd, 6.0) + uGlowAmount.y * pow(sd, 60.0));
    float night = 0.0;
    if (uStars > 0.0 && uEnv < 0.5 && d.y > 0.02) {
      // Point stars from a hashed grid of directions: many faint, few bright, twinkling slowly; and the milky way.
      vec3 g = floor(d * 380.0);
      float h = h21(g.xz + g.y * 17.0), size = h21(g.zy + 3.0);
      float band = exp(-pow(dot(d, vec3(0.52, 0.38, 0.765)) / 0.17, 2.0));
      float star = 0.0;
      if (uRoundStars < 0.5) star = step(0.9965 - 0.004 * band, h) * (0.12 + 1.5 * pow(size, 5.0)) * (0.75 + 0.25 * sin(uTime * 1.7 + h * 60.0));
      if (uRoundStars > 0.5) {
        // Round (expressway): cells on the six sides of a cube, each star a soft dot somewhere in its cell.
        vec3 ad = abs(d), side = ad.y > max(ad.x, ad.z) ? vec3(d.xz / ad.y, 1.0) : ad.x > ad.z ? vec3(d.yz / ad.x, d.x > 0.0 ? 3.0 : 4.0) : vec3(d.xy / ad.z, d.z > 0.0 ? 5.0 : 6.0);
        vec2 at = side.xy * 240.0, cell = floor(at), key = cell + 300.0 + side.z * vec2(37.0, 11.0); h = h21(key); size = h21(key.yx + 3.0);
        vec2 off = at - cell - 0.5 - 0.5 * (vec2(h21(key + 9.0), h21(key + 27.0)) - 0.5); float dotR = 0.08 + 0.13 * size, dotSoft = max(0.08, length(fwidth(d)) * 168.0);
        star = (1.0 - smoothstep(max(0.0, dotR - dotSoft), dotR + dotSoft, length(off))) * step(0.9915 - 0.01 * band, h) * (0.12 + 1.5 * pow(size, 5.0)) * (0.75 + 0.25 * sin(uTime * 1.7 + h * 60.0));
      }
      vec2 q = vec2(atan(d.z, d.x), d.y * 1.6);
      float dust = texture2D(uNoise, q * 0.45).r * texture2D(uNoise, q * 1.3 + 0.4).g;
      night = uStars * smoothstep(0.02, 0.3, d.y);
      col += (mix(vec3(0.7, 0.82, 1.0), vec3(1.0, 0.86, 0.7), size * size) * star + vec3(0.05, 0.055, 0.085) * band * smoothstep(0.12, 0.5, dust)) * night;
      if (uMilky > 0.0) {
        // Seen along the band (toward its bright heart) and across it: clouds of stars, dark lanes of dust, small stars in between.
        const vec3 POLE = vec3(0.52, 0.38, 0.765), HEART = vec3(0.592, 0.485, -0.643); float across = dot(d, POLE), along = atan(dot(d, cross(POLE, HEART)), dot(d, HEART)), core = exp(-along * along * 1.6);
        vec2 m = vec2(along * 0.33, across * 0.8); vec4 wide = texture2D(uNoise, m * vec2(0.5, 0.9) + 0.2), mid = texture2D(uNoise, m * 1.7 + 0.55), fine = texture2D(uNoise, m * 5.3);
        float bent = across + (wide.r - 0.5) * 0.12, light = exp(-pow(bent / (0.13 + 0.09 * core), 2.0)), lane = smoothstep(0.42, 0.7, mid.g * 0.65 + wide.b * 0.45) * exp(-pow((bent - 0.015) / 0.075, 2.0));
        vec3 hue = mix(vec3(0.42, 0.52, 0.86), vec3(1.0, 0.76, 0.52), core * exp(-pow(bent / 0.1, 2.0)));
        vec3 ad2 = abs(d); vec2 face = (ad2.y > max(ad2.x, ad2.z) ? d.xz / ad2.y : ad2.x > ad2.z ? d.yz / ad2.x + 5.0 : d.xy / ad2.z + 9.0) * 430.0, cell2 = floor(face), off2 = face - cell2 - 0.5; float dots = step(0.955, h21(cell2 + 0.5)) * smoothstep(0.42, 0.1, length(off2)) * (0.3 + 1.7 * h21(cell2.yx + 7.5)) * smoothstep(0.012, 0.004, length(fwidth(d)));
        col += hue * light * (0.35 + 1.3 * core) * (0.35 + 1.1 * mid.r * fine.r * 2.0 + dots * 2.2) * (1.0 - 0.88 * lane) * 0.115 * uMilky * night;
      }
    }
    if (uMoon > 0.0 && uEnv < 0.5) {
      // The moon: a disc with dark seas, and a wide soft halo.
      vec3 r = normalize(cross(uMoonDir, vec3(0.0, 1.0, 0.0)));
      vec2 m = vec2(dot(d, r), dot(d, cross(r, uMoonDir))) / 0.021;
      float md = max(dot(d, uMoonDir), 0.0), disc = smoothstep(1.03, 0.95, length(m)) * step(0.5, md);
      float seas = 0.62 + 0.55 * smoothstep(0.3, 0.7, texture2D(uNoise, m * 0.11 + 0.37).r);
      col = mix(col, uMoonColor * seas * (1.0 - 0.25 * dot(m, m)), disc * uMoon);
      col += uMoonGlow * uMoon * (0.35 * pow(md, 700.0) + 0.09 * pow(md, 40.0)) * (1.0 - disc);
    }
    if (d.y > 0.01) {
      vec2 q = d.xz / (d.y + 0.16) * 1.5;
      // High thin streaks of ice cloud.
      float wisp = texture2D(uNoise, TURN * q * vec2(0.035, 0.16) + uTime * 0.0004).b * 0.65 + texture2D(uNoise, TURN * q * vec2(0.11, 0.6)).r * 0.35;
      float thin = smoothstep(0.42, 0.85, wisp) * uCirrus * smoothstep(0.03, 0.3, d.y);
      col = mix(col, uCloudLit + uCloudSun * pow(sd, 6.0), thin * 0.55);
      q += vec2(uTime * 0.0035 + 3.1, 3.1);
      float c = clouds(q);
      float cover = smoothstep(uCover.x, uCover.y, c), body = smoothstep(uCover.x, uCover.y + 0.22, c);
      if (uFront > 0.0) {
        // The front has a ragged edge and lies slanting over the sky; behind it the new clouds stand.
        float here = smoothstep(-0.6, 0.6, uFront * 3.8 - 1.9 + dot(d.xz, vec2(0.8, 0.6)) + (texture2D(uNoise, q * 0.05 + 0.6).g - 0.5) * 0.5);
        cover = mix(cover, smoothstep(uCoverNew.x, uCoverNew.y, c), here); body = mix(body, smoothstep(uCoverNew.x, uCoverNew.y + 0.22, c), here);
      }
      cover *= smoothstep(0.01, 0.12, d.y);
      float under = clouds(q + uSun.xz * 0.24 * uSide);
      // Bright where the cloud thins toward the sun, dark in its thick belly.
      float lit = clamp(0.62 + (c - under) * 3.6 - 0.42 * body, 0.0, 1.15);
      vec3 cloud = mix(uCloudDark, uCloudLit, lit) + uCloudSun * (pow(sd, 10.0) * 0.5 + pow(sd, 5.0) * (1.0 - body) * 0.9);
      col = mix(col, cloud, cover * 0.94);
      col += vec3(0.55, 0.6, 0.75) * uFlash * (0.25 + 0.75 * cover) * (0.5 + lit);
    }
    // Under a closed deck: a band of light far out at the horizon, broken by falling rain.
    col += uGap * exp(-up * 9.0) * (0.45 + 0.55 * toward);
    if (uVeil > 0.0) {
      float a = atan(d.z, d.x) + up * 0.35;
      float shaft = 0.6 * texture2D(uNoise, vec2(a * 0.35, 0.31 + uTime * 0.0006)).r + 0.4 * texture2D(uNoise, vec2(a * 1.6, 0.77)).g;
      col = mix(col, uCloudDark * 0.9, uVeil * smoothstep(0.42, 0.68, shaft) * exp(-up * 3.2));
    }
    if (uBow > 0.0) {
      // Rainbow, 42 degrees around the point opposite the sun: red outside, violet inside, lighter within.
      float t = (acos(clamp(-dot(d, uSun), -1.0, 1.0)) - 0.700) / 0.05;
      vec3 bow = exp(-pow((vec3(0.80, 0.50, 0.24) - t) * 4.2, vec3(2.0))) + vec3(0.25, 0.0, 0.3) * exp(-pow((t - 0.06) * 6.0, 2.0));
      col += (bow * 0.34 + 0.05 * smoothstep(0.3, -3.0, t) * step(t, 0.3)) * uBow * smoothstep(0.0, 0.05, d.y) * (0.5 + 0.7 * vn(d.xz * 5.0));
    }
    col += vec3(0.25, 0.28, 0.36) * uFlash * (1.0 - up) * 0.6;
    if (uEnv > 0.5) {
      // Reflection version: bright sun blob, dark ground, uneven tree line.
      col += uEnvSun * smoothstep(0.985, 0.998, sd);
      float a = atan(d.z, d.x);
      float trees = 0.035 + 0.07 * vn(vec2(a * 5.0 + 20.0, 1.0)) + 0.025 * vn(vec2(a * 31.0 + 50.0, 4.0));
      vec3 ground = mix(uEnvGround0, uEnvGround1, smoothstep(-0.5, 0.0, d.y));
      vec3 line = uEnvLine;
      col = mix(line, col, smoothstep(trees - 0.01, trees + 0.01, d.y));
      col = mix(ground, col, smoothstep(-0.02, 0.0, d.y));
      gl_FragColor = vec4(col, 1.0);
      return;
    }
    col += uDisc * smoothstep(0.9994, 0.99975, sd) * (1.0 - uMoon);
    // Meet the haze of the land exactly at the horizon (the scene is drawn in linear light, js/fx/post.js).
    col = mix(hazeColor(uFog, d), col, smoothstep(0.0, uMeet, d.y));
    if (uBank.x + uDeck.x > 0.0 && uEnv < 0.5) col = mix(col, hazeColor(uFog, d), bankAlong(cameraPosition, d * 20000.0));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor.rgb += (h21(gl_FragCoord.xy) - 0.5) / 255.0 * min(1.0, 4.0 * dot(gl_FragColor.rgb, vec3(0.33)) + 0.05);
  }
`;

function skyMaterial(env, noise, mood) {
  const k = mood.sky;
  return new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    uniforms: {
      uHorizon: { value: k.horizon }, uAway: { value: k.away }, uZenith: { value: k.zenith }, uGlow: { value: k.glow },
      uGlowAmount: { value: new THREE.Vector2(...k.glowAmount) }, uCover: { value: new THREE.Vector2(...k.cover) }, uCoverNew: { value: new THREE.Vector2(...k.cover) }, uFront: { value: 0 }, uSide: { value: 1 },
      uCloudDark: { value: k.cloudDark }, uCloudLit: { value: k.cloudLit }, uCloudSun: { value: k.cloudSun },
      uDisc: { value: k.disc }, uEnvSun: { value: k.envSun }, uEnvLine: { value: k.envLine },
      uEnvGround0: { value: k.envGround[0] }, uEnvGround1: { value: k.envGround[1] },
      uSun: { value: mood.sunDir }, uMoonDir: { value: mood.moonDir ?? mood.sunDir }, uMoonColor: { value: k.moonColor ?? k.disc }, uMoonGlow: { value: k.moonGlow ?? k.glow },
      uFog: { value: new THREE.Color(mood.fog.color) },
      uTime: { value: 0 }, uRoundStars: { value: k.roundStars ? 1 : 0 },
      uEnv: { value: env ? 1 : 0 },
      uStars: { value: k.stars ?? 0 }, uMilky: { value: k.milky ?? 0 }, uMoon: { value: k.moon ?? 0 }, uCirrus: { value: k.cirrus ?? 0 },
      uGap: { value: k.gap ?? new THREE.Color(0, 0, 0) }, uVeil: { value: k.veil ?? 0 }, uBow: { value: k.bow ?? 0 },
      uMeet: { value: k.meet ?? 0.1 },
      uFlash: { value: 0 },
      uNoise: { value: noise },
      ...hazeUniforms,
    },
    side: THREE.BackSide, depthWrite: false, fog: false,
  });
}

/** Write the numbers of a look that has changed (js/world/expressway/day.js); its colours and directions are shared already. */
function followSky(u, mood) {
  const k = mood.sky;
  u.uGlowAmount.value.set(...k.glowAmount); u.uCover.value.set(...(k.coverOld ?? k.cover)); u.uCoverNew.value.set(...(k.coverNew ?? k.cover)); u.uFront.value = k.front ?? 0; u.uSide.value = k.side ?? 1; u.uFog.value.copy(mood.fog.color);
  u.uStars.value = k.stars; u.uMilky.value = k.milky ?? 0; u.uMoon.value = k.moon; u.uCirrus.value = k.cirrus; u.uVeil.value = k.veil; u.uBow.value = k.bow; u.uMeet.value = k.meet;
}

/** s between two drawings of the mirrored sky while the day goes by. */
const MIRROR_EVERY = 2.5;

/**
 * Build sky, lights, fog and reflections for a mood (see moods.js): a Mood object, or a mood name.
 * Uses `scene.userData.renderer` for PMREM; without it the scene simply has no environment map.
 */
export function createSky(scene, quality, noise, look = 'day') {
  const mood = typeof look === 'string' ? moodOf(look) : look;
  const SUN_DIR = mood.sunDir;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 20), skyMaterial(false, noise, mood));
  dome.frustumCulled = false;
  dome.renderOrder = 10;   // last of the opaque objects: only pixels that really show sky are shaded
  scene.add(dome);

  const fog = new THREE.Fog(mood.fog.color, mood.fog.near, mood.fog.far);
  scene.fog = fog;
  const { size, range } = tierSettings(quality).shadow;
  const shade = attachSunShadow({ sunDir: SUN_DIR, range });
  const air = { sunDir: SUN_DIR, glow: mood.haze.glow, mist: mood.haze.mist, mistHeight: mood.haze.height, bank: mood.haze.bank ?? null, deck: mood.haze.deck ?? null }, haze = attachHaze(scene, air, shade);

  const sun = new THREE.DirectionalLight(mood.sunColor, mood.sunIntensity);
  sun.castShadow = true;
  sun.shadow.mapSize.set(size, size);
  const cam = sun.shadow.camera;
  cam.left = -range; cam.right = range; cam.top = range; cam.bottom = -range;
  cam.near = 10; cam.far = 260;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = 2.2;
  scene.add(sun, sun.target);

  const fill = new THREE.HemisphereLight(...mood.hemi);
  scene.add(fill);

  let env = null, mirror = null, mirrorAge = 0;
  const renderer = scene.userData.renderer;
  if (renderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    const ball = new THREE.Mesh(new THREE.SphereGeometry(40, 48, 32), skyMaterial(true, noise, mood));
    envScene.add(ball);
    env = pmrem.fromScene(envScene, 0, 0.1, 100);
    const free = () => { ball.geometry.dispose(); ball.material.dispose(); pmrem.dispose(); };
    if (mood.moonDir) {
      // The day goes by: the same picture is drawn again now and then, about 2 ms. Whoever holds its texture sees the new sky.
      pmrem._allocateTargets = () => env;
      // three.js throws the program of its own background away after every picture and builds it again for the next one, a hitch of up to 0.1 s:
      // one more user keeps it for good (one small program per page).
      ball.onAfterRender = () => { for (const p of renderer.info.programs) if (p.name === 'PMREM.Background' && !p.kept) { p.kept = true; p.usedTimes++; } };
      mirror = { free, draw() { followSky(ball.material.uniforms, mood); pmrem.fromScene(envScene, 0, 0.1, 100); } };
    } else free();
    scene.environment = env.texture;
    scene.environmentIntensity = mood.env;
  }

  // Tone for effects that are lit by hand (smoke, dust).
  scene.userData.tone = {
    sunDir: SUN_DIR.clone(),
    sun: mood.tone.sun.clone(),
    sky: mood.tone.sky.clone(),
  };

  // Shadow texel grid in light space, so shadow edges do not crawl while driving.
  const right = new THREE.Vector3(), upv = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const grid = () => { right.crossVectors(UP, SUN_DIR).normalize(); upv.crossVectors(SUN_DIR, right).normalize(); };
  grid();
  const texel = (range * 2) / size;
  const f = new THREE.Vector3();

  let fillBase = fill.intensity;
  let flash = 0;
  return {
    sunDir: SUN_DIR,
    /** m around the car within which every caster is in the moving shadow map; beyond, the still one counts. */
    setShadowReach(m) { shade.setReach(m); },
    /** Lightning: the sky and the sky light flash up, then fade over about 0.15 s. No light is added. */
    flash(power = 1) { flash = Math.max(flash, Math.min(1.5, power)); },
    get flashLevel() { return flash; },
    /** The look has changed in place: take its light, air and sky. @param {boolean} [now] draw the mirrored sky at once, else every few seconds */
    follow(dt, now = false) {
      followSky(dome.material.uniforms, mood);
      sun.color.copy(mood.sunColor); sun.intensity = mood.sunIntensity;
      fill.color.copy(mood.hemi[0]); fill.groundColor.copy(mood.hemi[1]); fillBase = mood.hemi[2];
      fog.color.copy(mood.fog.color); fog.near = mood.fog.near; fog.far = mood.fog.far;
      air.mist = mood.haze.mist; air.mistHeight = mood.haze.height; air.bank = mood.haze.bank ?? null; air.deck = mood.haze.deck ?? null;
      const { tone } = scene.userData; tone.sunDir.copy(SUN_DIR); tone.sun.copy(mood.tone.sun); tone.sky.copy(mood.tone.sky);
      shade.setSun(SUN_DIR); grid();
      mirrorAge += dt;
      if (mirror && (now || mirrorAge > MIRROR_EVERY)) { mirrorAge = 0; mirror.draw(); }
    },
    update(dt, focus) {
      flash = Math.max(0, flash - flash * FLASH_FADE * dt - 0.02 * dt);
      dome.material.uniforms.uFlash.value = flash;
      fill.intensity = fillBase * (1 + flash * FLASH_FILL);
      dome.material.uniforms.uTime.value += dt;
      // On a mountain the horizon of the sky must lie where that of the land lies.
      const up = mood.moonDir ? Math.min(1, Math.max(0, (focus.y - 60) / 160)) : 0; dome.position.set(focus.x, focus.y * (0.2 + 0.8 * up * up * (3 - 2 * up)), focus.z);
      f.set(focus.x, focus.y, focus.z);
      // Mist lies on the ground at the car; over a heavy sea (Mood.waves) it lies on the water, far below the bridge.
      const drop = mood.waves > 0 ? focus.y - (mood.haze.low ?? focus.y) : 0, high = Math.min(1, Math.max(0, (drop - 8) / 12));
      haze.setBase(Math.min(drop > 0 ? focus.y - drop * mood.waves * high * high * (3 - 2 * high) : focus.y, mood.haze.top ?? Infinity));
      shade.setFocus(focus);
      const r = f.dot(right), u = f.dot(upv);
      f.addScaledVector(right, Math.round(r / texel) * texel - r);
      f.addScaledVector(upv, Math.round(u / texel) * texel - u);
      sun.target.position.copy(f);
      sun.position.copy(f).addScaledVector(SUN_DIR, 120);
      sun.target.updateMatrixWorld();
    },
    dispose() {
      scene.remove(dome, sun, sun.target, fill);
      dome.geometry.dispose();
      dome.material.dispose();
      sun.shadow.map?.dispose();
      sun.dispose();
      fill.dispose();
      if (env && scene.environment === env.texture) scene.environment = null;
      env?.dispose();
      mirror?.free();
      haze.dispose();
      shade.dispose();
      if (scene.fog === fog) scene.fog = null;
      delete scene.userData.tone;
    },
  };
}
