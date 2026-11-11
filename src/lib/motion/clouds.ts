/**
 * The sky behind the home hero: a three.js scene of cumulus clouds in depth.
 *
 * Each cloud is a cluster of soft, camera-facing puffs (one instanced draw
 * call), flat underneath and heaped on top the way cumulus builds. Puffs are
 * shaded from one sun direction (upper left): tops and thin edges take the
 * lit colour, undersides the shade colour, and clouds further away sink
 * toward the shade and thin out, which is what gives the scene its depth.
 * The wind carries every cloud across at a speed set by its distance, the
 * puffs breathe and turn slowly so shapes keep changing, and the camera
 * shifts a little with the pointer and the page scroll for parallax.
 *
 * The earlier version was one flat noise shader; it read as haze, not cloud.
 *
 * Costs are kept low: three.js loads in its own chunk after the visitor's
 * first intent (HeroClouds), the canvas renders below CSS resolution (the
 * shapes are soft), at most 30 frames a second, and only while on screen in
 * a visible tab. Output is premultiplied alpha, so the theme's own ground
 * shows between the clouds.
 */
import {
  CanvasTexture,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  Mesh,
  NormalBlending,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector3,
  WebGLRenderer,
} from 'three';

export interface CloudColors {
  /** Sunlit faces. */
  lit: [number, number, number];
  /** Faces turned away from the sun, and what distant clouds fade toward. */
  shade: [number, number, number];
  /** Kept for the caller's theme logic; the day haze itself is CSS. */
  sky: [number, number, number];
  skyAlpha: number;
  strength: number;
}

export interface Clouds {
  setColors(colors: CloudColors): void;
  /** Pointer position in CSS pixels from the canvas's top left. */
  aim(x: number, y: number): void;
  resize(): void;
  destroy(): void;
}

const SCALE = 0.75;
const FRAME_MS = 1000 / 30;
/** The wind's lap: a cloud leaving one side returns on the other, out of view. */
const LAP = 84;
const NEAR_Z = -3;
const FAR_Z = -30;

const VERTEX = `
attribute vec3 aCenter;
attribute vec3 aLocal;
attribute vec4 aShape; // scale, rotation, seed, wind speed
uniform float uTime;
uniform float uLap;
uniform vec2 uDepth;
varying vec2 vUv;
varying float vLight;
varying float vFar;
varying float vFade;

void main() {
  float seed = aShape.z;
  float turn = aShape.y + uTime * 0.035 * (seed - 0.5);
  float size = aShape.x * (1.0 + 0.07 * sin(uTime * 0.32 + seed * 6.283));
  float c = cos(turn);
  float s = sin(turn);
  vec2 corner = vec2(position.x * c - position.y * s, position.x * s + position.y * c);

  float cx = mod(aCenter.x + uTime * aShape.w + uLap * 0.5, uLap) - uLap * 0.5;
  vec3 world = vec3(cx, aCenter.y, aCenter.z) + aLocal + vec3(corner * size, 0.0);

  vUv = uv;
  // The sun is up and to the left: the side of a puff facing it is lit.
  vLight = dot(corner, vec2(-0.5, 0.86)) + 0.5;
  vFar = clamp((aCenter.z - uDepth.x) / (uDepth.y - uDepth.x), 0.0, 1.0);
  vFade = 1.0 - smoothstep(uLap * 0.5 - 9.0, uLap * 0.5 - 2.0, abs(cx));
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;

const FRAGMENT = `
precision mediump float;
uniform sampler2D uMap;
uniform vec3 uLit;
uniform vec3 uShade;
uniform float uStrength;
varying vec2 vUv;
varying float vLight;
varying float vFar;
varying float vFade;

void main() {
  float density = texture2D(uMap, vUv).r;
  if (density < 0.004) discard;
  // Thin edges let light through (the silver lining); dense cores hold shade.
  float light = clamp(vLight * 0.85 + (1.0 - density) * 0.35, 0.0, 1.0);
  vec3 color = mix(uShade, uLit, smoothstep(0.3, 0.92, light));
  color = mix(color, uShade, vFar * 0.4);
  float alpha = density * mix(0.9, 0.66, vFar) * vFade * uStrength;
  gl_FragColor = vec4(color * alpha, alpha);
}
`;

/** A small deterministic generator, so the sky is the same on every visit. */
function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One soft, lumpy puff: overlapping radial blobs inside a circle. */
function puffTexture(): CanvasTexture | null {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) return null;
  const next = random(7);
  context.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 70; i++) {
    const angle = next() * Math.PI * 2;
    const reach = Math.sqrt(next()) * size * 0.25;
    const x = size / 2 + Math.cos(angle) * reach;
    const y = size / 2 + Math.sin(angle) * reach;
    const radius = size * (0.1 + next() * 0.14);
    const blob = context.createRadialGradient(x, y, 0, x, y, radius);
    blob.addColorStop(0, 'rgba(255,255,255,0.13)');
    blob.addColorStop(0.5, 'rgba(255,255,255,0.06)');
    blob.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = blob;
    context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  const texture = new CanvasTexture(canvas);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

interface Puff {
  center: [number, number, number];
  local: [number, number, number];
  shape: [number, number, number, number];
}

/** Lays out `count` cumulus clouds and returns their puffs, farthest first. */
function buildSky(count: number): Puff[] {
  const next = random(26);
  const gauss = () => (next() + next() + next() + next() - 2) / 2;
  const puffs: Puff[] = [];
  for (let cloud = 0; cloud < count; cloud++) {
    const depth = cloud / Math.max(1, count - 1);
    const z = NEAR_Z + (FAR_Z - NEAR_Z) * depth + gauss() * 1.5;
    // Evenly spaced along the wind, then nudged, so the sky is never empty
    // and never bunched; nearer clouds ride lower, as they do from the ground.
    const x = ((cloud * 0.618034) % 1) * LAP - LAP / 2 + gauss() * 4;
    const y = -4.4 + depth * 7.6 + gauss() * 1.5;
    const width = 3.4 + next() * 3.6;
    const speed = 0.2 + (1 - depth) * 0.34 + next() * 0.06;
    const lumps = 16 + Math.floor(next() * 9);
    for (let i = 0; i < lumps; i++) {
      const along = gauss();
      // Heaped in the middle, thin at both ends, level underneath.
      const heap = 1 - Math.min(1, Math.abs(along) * 1.15);
      puffs.push({
        center: [x, y, z],
        local: [along * width, Math.abs(gauss()) * 1.7 * heap + heap * 0.45, gauss() * 0.9],
        shape: [(1.7 + next() * 1.9) * (0.5 + heap * 0.65), next() * Math.PI * 2, next(), speed],
      });
    }
  }
  return puffs.sort((a, b) => a.center[2] + a.local[2] - (b.center[2] + b.local[2]));
}

/** Starts the clouds on `canvas`, or returns null where WebGL is unavailable. */
export function startClouds(canvas: HTMLCanvasElement, colors: CloudColors, onFirstFrame: () => void): Clouds | null {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, alpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
  } catch {
    return null;
  }
  const map = puffTexture();
  if (!map) {
    renderer.dispose();
    return null;
  }
  renderer.setClearColor(0x000000, 0);

  const scene = new Scene();
  const camera = new PerspectiveCamera(46, 1, 0.1, 80);
  const home = new Vector3(0, 1.2, 10);
  camera.position.copy(home);

  // Phones draw fewer clouds: less overdraw on a small GPU, and a small screen holds fewer anyway.
  const puffs = buildSky(canvas.clientWidth < 768 ? 9 : 17);
  const geometry = new InstancedBufferGeometry();
  const quad = new PlaneGeometry(1, 1);
  geometry.index = quad.index;
  geometry.setAttribute('position', quad.getAttribute('position'));
  geometry.setAttribute('uv', quad.getAttribute('uv'));
  geometry.instanceCount = puffs.length;
  geometry.setAttribute('aCenter', new InstancedBufferAttribute(new Float32Array(puffs.flatMap((p) => p.center)), 3));
  geometry.setAttribute('aLocal', new InstancedBufferAttribute(new Float32Array(puffs.flatMap((p) => p.local)), 3));
  geometry.setAttribute('aShape', new InstancedBufferAttribute(new Float32Array(puffs.flatMap((p) => p.shape)), 4));

  const uniforms = {
    uMap: { value: map },
    uTime: { value: 0 },
    uLap: { value: LAP },
    uDepth: { value: [NEAR_Z, FAR_Z] },
    uLit: { value: new Vector3(...colors.lit) },
    uShade: { value: new Vector3(...colors.shade) },
    uStrength: { value: colors.strength },
  };
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms,
    transparent: true,
    premultipliedAlpha: true,
    blending: NormalBlending,
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  scene.add(mesh);

  const target = { x: 0, y: 0 };
  const pointer = { x: 0, y: 0 };
  let frame = 0;
  let last = 0;
  let visible = true;
  let started = false;
  let lost = false;
  // Start somewhere along the wind, so the first frame is already a sky.
  const origin = performance.now() - 60_000;

  const resize = () => {
    const width = Math.max(1, Math.round(canvas.clientWidth * SCALE));
    const height = Math.max(1, Math.round(canvas.clientHeight * SCALE));
    if (width === canvas.width && height === canvas.height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // A tall phone screen sees a narrow slice; widen the view so clouds still cross it.
    camera.fov = camera.aspect < 1 ? 62 : 46;
    camera.updateProjectionMatrix();
  };
  resize();

  const draw = (now: number) => {
    frame = 0;
    schedule();
    if (lost || now - last < FRAME_MS) return;
    last = now;
    pointer.x += (target.x - pointer.x) * 0.045;
    pointer.y += (target.y - pointer.y) * 0.045;
    const time = (now - origin) / 1000;
    uniforms.uTime.value = time;
    // The camera leans with the pointer, sinks a little as the page scrolls,
    // and never quite holds still.
    const scrolled = Math.min(1, window.scrollY / Math.max(1, canvas.clientHeight));
    camera.position.set(
      home.x + pointer.x * 0.9 + Math.sin(time * 0.11) * 0.25,
      home.y + pointer.y * 0.5 - scrolled * 1.6 + Math.sin(time * 0.17) * 0.12,
      home.z - scrolled * 1.2,
    );
    camera.lookAt(pointer.x * 0.3, 1.4 - scrolled * 0.8, -12);
    renderer.render(scene, camera);
    if (!started) {
      started = true;
      onFirstFrame();
    }
  };

  const schedule = () => {
    if (!frame && visible && !document.hidden) frame = requestAnimationFrame(draw);
  };

  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    schedule();
  });
  observer.observe(canvas);
  const onVisibility = () => schedule();
  document.addEventListener('visibilitychange', onVisibility);
  // A phone may take the GPU away from a background tab; stop drawing until it returns.
  const onLost = (event: Event) => {
    event.preventDefault();
    lost = true;
  };
  const onRestored = () => {
    lost = false;
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);
  schedule();

  return {
    setColors(next) {
      uniforms.uLit.value.set(...next.lit);
      uniforms.uShade.value.set(...next.shade);
      uniforms.uStrength.value = next.strength;
    },
    aim(x, y) {
      if (!canvas.clientWidth || !canvas.clientHeight) return;
      target.x = Math.max(-1, Math.min(1, (x / canvas.clientWidth) * 2 - 1));
      target.y = Math.max(-1, Math.min(1, 1 - (y / canvas.clientHeight) * 2));
    },
    resize,
    destroy() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      quad.dispose();
      geometry.dispose();
      material.dispose();
      map.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
