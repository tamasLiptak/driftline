// Sky dome, sun, sky light, fog and the environment map for reflections.
import * as THREE from 'three';
import { moodOf } from './moods.js';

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
  uniform float uTime;
  uniform float uEnv;
  uniform sampler2D uNoise;
  uniform vec3 uHorizon, uZenith, uGlow, uCloudDark, uCloudLit, uCloudSun, uDisc, uEnvSun, uEnvLine, uEnvGround0, uEnvGround1;
  uniform vec2 uGlowAmount, uCover;
  varying vec3 vDir;
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
  }
  float clouds(vec2 p) {
    // Two layers of the baked noise at unrelated scales and angles, so no tiling shows.
    return 0.64 * texture2D(uNoise, p * 0.075).r + 0.36 * texture2D(uNoise, mat2(0.8, 0.6, -0.6, 0.8) * p * 0.31).g;
  }
  void main() {
    vec3 d = normalize(vDir);
    float up = max(d.y, 0.0);
    float sd = max(dot(d, uSun), 0.0);
    vec3 col = mix(uHorizon, uZenith, 1.0 - exp(-up * 3.4));
    col += uGlow * (uGlowAmount.x * pow(sd, 6.0) + uGlowAmount.y * pow(sd, 60.0));
    if (d.y > 0.015) {
      vec2 q = d.xz / (d.y + 0.16) * 1.5 + vec2(uTime * 0.0025, 0.0);
      float c = clouds(q + 3.1);
      float cover = smoothstep(uCover.x, uCover.y, c) * smoothstep(0.015, 0.16, d.y);
      float under = clouds(q + 3.1 + uSun.xz * 0.22);
      float lit = clamp(0.62 + (c - under) * 2.6, 0.25, 1.15);
      vec3 cloud = mix(uCloudDark, uCloudLit, lit) + uCloudSun * pow(sd, 10.0) * 0.5;
      col = mix(col, cloud, cover * 0.85);
    }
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
    col += uDisc * smoothstep(0.9994, 0.99975, sd);
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    // Meet the fog colour exactly at the horizon (fog is applied after tone mapping).
    gl_FragColor.rgb = mix(uFog, gl_FragColor.rgb, smoothstep(0.0, 0.17, d.y));
    gl_FragColor.rgb += (h21(gl_FragCoord.xy) - 0.5) / 255.0;
  }
`;

function skyMaterial(env, noise, mood) {
  const fog = new THREE.Color(mood.fog.color);
  const srgb = fog.getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace);
  const k = mood.sky;
  return new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    uniforms: {
      uHorizon: { value: k.horizon }, uZenith: { value: k.zenith }, uGlow: { value: k.glow },
      uGlowAmount: { value: new THREE.Vector2(...k.glowAmount) }, uCover: { value: new THREE.Vector2(...k.cover) },
      uCloudDark: { value: k.cloudDark }, uCloudLit: { value: k.cloudLit }, uCloudSun: { value: k.cloudSun },
      uDisc: { value: k.disc }, uEnvSun: { value: k.envSun }, uEnvLine: { value: k.envLine },
      uEnvGround0: { value: k.envGround[0] }, uEnvGround1: { value: k.envGround[1] },
      uSun: { value: mood.sunDir.clone() },
      uFog: { value: new THREE.Vector3(srgb.r, srgb.g, srgb.b) },
      uTime: { value: 0 },
      uEnv: { value: env ? 1 : 0 },
      uNoise: { value: noise },
    },
    side: THREE.BackSide, depthWrite: false, fog: false,
  });
}

/**
 * Build sky, lights, fog and reflections for a mood (see moods.js).
 * Uses `scene.userData.renderer` for PMREM; without it the scene simply has no environment map.
 */
export function createSky(scene, quality, noise, moodName = 'day') {
  const mood = moodOf(moodName);
  const SUN_DIR = mood.sunDir;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 20), skyMaterial(false, noise, mood));
  dome.frustumCulled = false;
  dome.renderOrder = 10;   // last of the opaque objects: only pixels that really show sky are shaded
  scene.add(dome);

  const fog = new THREE.Fog(mood.fog.color, mood.fog.near, mood.fog.far);
  scene.fog = fog;

  const sun = new THREE.DirectionalLight(mood.sunColor, mood.sunIntensity);
  const size = quality === 'low' ? 1024 : quality === 'high' ? 4096 : 2048;
  const range = quality === 'high' ? 46 : 34;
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

  let env = null;
  const renderer = scene.userData.renderer;
  if (renderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    const ball = new THREE.Mesh(new THREE.SphereGeometry(40, 48, 32), skyMaterial(true, noise, mood));
    envScene.add(ball);
    env = pmrem.fromScene(envScene, 0, 0.1, 100);
    ball.geometry.dispose();
    ball.material.dispose();
    pmrem.dispose();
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
  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), SUN_DIR).normalize();
  const upv = new THREE.Vector3().crossVectors(SUN_DIR, right).normalize();
  const texel = (range * 2) / size;
  const f = new THREE.Vector3();

  return {
    sunDir: SUN_DIR,
    update(dt, focus) {
      dome.material.uniforms.uTime.value += dt;
      dome.position.set(focus.x, focus.y * 0.2, focus.z);
      f.set(focus.x, focus.y, focus.z);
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
      if (scene.fog === fog) scene.fog = null;
      delete scene.userData.tone;
    },
  };
}
