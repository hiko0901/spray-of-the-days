import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  groundVertex, groundFragment, ballWobbleChunk,
  mistVertex, mistFragment, finalPass,
} from './shaders.js';
import { createBasketballMaterial } from './basketball.js';
import { createWorld, eraUniforms, PAPER_COLOR, INK_COLOR } from './world.js';
import { createFootprints } from './footprints.js';

/* =========================================================================
 * CONFIG — every value meant to be tuned against the music lives here.
 * ========================================================================= */
const CONFIG = {
  audio: {
    src: './audio/track.mp3',
    fftSize: 2048,
    smoothing: 0.7,
    spectrumDb: [-100, -35],
  },

  timeline: {
    p1: 0.0,
    p2: 30.0,
    p3: 66.0,
    p4: 85.0,
    p5: 98.0,
    musicEnd: 106.0,
    sunLaunchAt: 99.4,      // 1:39.4: the ball springs back off the park like a rising sun
    sunPeakAt: 102.2,       // 1:42.2: top of the sun-ball's arc; colour spreads out from its flash
  },

  bpm: 110,
  delayBeats: 0.75,

  physics: {
    gravity: 14.0,
    restitution: 0.70,
    ballRadius: 0.24,
    rollFriction: 0.55,
    restSpeed: 0.55,
  },

  intro: {
    dropStart: 0.0,
    settleTime: 25.0,
    dropHeight: 1.5,
    start: [-2.4, 0.0],
    settle: [0.0, 0.0],
    windupAt: 29.0,         // 0:29.0: preparatory hop in place before pushing off into the gym
    pushOffAt: 29.42,       // 0:29.42: push-off leap forward (+X)
    lookAhead: 2.6,
  },

  ball: {
    hopSpeed: 5.0,
    idle: [0.0, 1.5, -2.4],
  },

  camera: {
    eyeHeight: 1.6,
    fov: 38,
    pitchUpDuration: 2.5,
    orbitSpeed: 0.09,
  },

  bands: {
    bass:  { hz: [40, 200],     db: [-80, -30] },
    mid:   { hz: [250, 1500],   db: [-95, -45] },
    voice: { hz: [300, 2000],   db: [-95, -45] },
    poan:  { hz: [850, 2400],   db: [-95, -55] },
    hi:    { hz: [4000, 10000], db: [-115, -70] },
    spray: { hz: [6000, 16000], db: [-120, -80] },
  },

  onset: {
    mid:   { ratio: 1.08, rise: 0.01, floor: 0.3, cooldown: 0.12 },
    poan:  { ratio: 1.12, rise: 0.04, floor: 0.4, cooldown: 0.25 },
    hi:    { ratio: 1.05, rise: 0.01, floor: 0.3, cooldown: 0.07 },
    spray: { ratio: 1.12, rise: 0.06, floor: 0.4, cooldown: 0.25 },
  },

  eras: {
    center: [0, 0],
    schoolAt: 30.25,        // Gym unfolds right as the push-off bound lands
    schoolSweep: 7.0,
    stepsAt: 49.95,
    stationAt: 56.5,
    stationSweep: 7.5,
    stationSoft: 14,
    cityAt: 67.5,           // 1:07.5: ball lands from station synth leap and reveals the city
    citySweep: 7.0,
    cityBurst: 11.0,
    stairClimbAt: 88.5,     // 1:28.5: ball reaches the foot of the grand ascending staircase
    stairLeapAt: 94.2,      // 1:34.2: ball hits the summit and leaps high overlooking the city
    collapse: [94.2, 98.0],
    reach: 95,
    farReach: 260,
    waveEveryBeats: 2,
    waveSpeed: 7,
    waveReach: 60,
  },

  // Continuous straight +X trajectory: Gym -> Station -> Synth Leap -> City -> Grand Staircase -> Ink-Drawn Park
  journey: {
    gymSpeed: 1.15,         // m/s bouncing forward through the gym
    stationSpeed: 1.15,     // m/s seamless horizontal continuity onto the platform
    stationHopTime: 1.15,   // s duration of the synthesizer leap at the end of the platform (66.35s -> 67.50s)
    citySpeed: 1.45,        // m/s bouncing forward along the city sidewalk
    ascendRun: 8.0,         // m horizontal run of the 16 ascending steps
    summitRun: 1.6,         // m summit terrace at the top of the stairs
    summitHeight: 3.2,      // m elevation of the staircase summit
    descendRun: 10.2,       // m horizontal run of the 22 descending steps
    leapArcHeight: 4.5,     // m upward surge above the summit at 1:34.2
    dir: [1, 0],
    camDistance: 3.6,
    camHeight: 0.55,
    lead: 0.7,
    fov: 38,
    approachAt: 45.0,
    approachTime: 9.0,
    descendAt: 49.0,
    riseAt: 65.0,
    riseTime: 2.2,
    topHeight: 6.2,
    topOffset: 4.6,
    topLead: 1.4,
    topFov: 38,
  },

  footprints: {
    max: 16,
    steps: 4,
    feedback: 0.7,
    stride: 0.68,
    gauge: 0.09,
    size: 1.0,
    opacity: 0.85,
    fadeIn: 0.08,
    hold: 1.0,
    fade: 3.0,
    thud: 0.055,
  },

  ground: {
    innerHalf: 13,
    reach: 600,
    segments: 300,
    segmentsMobile: 160,
    dropSigma: 0.45,
    maxDrops: 16,
    maxRipples: 20,
    rippleSpeed: 1.6,
    echoes: 3,
    echoFeedback: 0.55,
    climaxRadius: 24,
  },

  monochrome: true,
  cityWarmth: 0.22,

  colors: {
    accent: 0xff6a2b,
  },

  bloom: { radius: 0.65 },
  outroDuration: 5,
};

/* =========================================================================
 * Derived constants
 * ========================================================================= */
const TL = CONFIG.timeline;
const ER = CONFIG.eras;
const PH = CONFIG.physics;
const IN = CONFIG.intro;
const J = CONFIG.journey;
const DELAY_TIME = (60 / CONFIG.bpm) * CONFIG.delayBeats;
const isCoarse = matchMedia('(pointer: coarse)').matches;
const params = new URLSearchParams(location.search);
const lowQuality = isCoarse || params.has('low');

const INTRO = (() => {
  const g = PH.gravity, e = PH.restitution;
  const tFall = Math.sqrt((2 * IN.dropHeight) / g);
  const realTotal = (tFall * (1 + e)) / (1 - e);
  const span = IN.settleTime - IN.dropStart;
  // real gravity: the drop and its bounces play out in ~2.6s, then the ball rests
  return { tFall, vImpact: g * tFall, span, timeScale: 1, bounceSpan: realTotal };
})();

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const lerp = THREE.MathUtils.lerp;
const smooth = (v) => { v = clamp01(v); return v * v * (3 - 2 * v); };
const easeOut = (v) => 1 - Math.pow(1 - clamp01(v), 3);
const prog = (t, a, b) => clamp01((t - a) / (b - a));
const damp = (k, dt) => 1 - Math.exp(-k * dt);

/* =========================================================================
 * DOM
 * ========================================================================= */
const $ = (id) => document.getElementById(id);
const dom = {
  canvas: $('canvas'), prompt: $('prompt'), section: $('section'),
  hud: $('hud'), mute: $('mute'), time: $('time'),
  seek: $('seek'), seekFill: $('seek-fill'), seekHover: $('seek-hover'), seekTicks: $('seek-ticks'),
  hint: $('hint'), fileBtn: $('file-btn'), fileInput: $('file-input'), debug: $('debug'),
};

/* =========================================================================
 * Renderer / scene
 * ========================================================================= */
const renderer = new THREE.WebGLRenderer({ canvas: dom.canvas, antialias: true, powerPreference: 'high-performance' });
const pixelRatio = Math.min(devicePixelRatio, lowQuality ? 1.25 : 2);
renderer.setPixelRatio(pixelRatio);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
const ballEnvMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, innerWidth / innerHeight, 0.05, 800);
const accent = new THREE.Color(CONFIG.colors.accent);

/* =========================================================================
 * Ground
 * ========================================================================= */
const G = CONFIG.ground;
const SPEC_BINS = 64;
const specData = new Uint8Array(SPEC_BINS * 4);
const specTex = new THREE.DataTexture(specData, SPEC_BINS, 1, THREE.RGBAFormat);
specTex.magFilter = THREE.LinearFilter;
specTex.minFilter = THREE.LinearFilter;
specTex.needsUpdate = true;

const groundUniforms = {
  uTime: { value: 0 },
  uLiquid: { value: 0 },
  uGravity: { value: PH.gravity },
  uDamp: { value: 0.55 },
  uDropSigma: { value: G.dropSigma },
  uRippleSpeed: { value: G.rippleSpeed },
  uClimax: { value: 0 },
  uClimaxAge: { value: 0 },
  uClimaxRadius: { value: G.climaxRadius },
  uOrigin: { value: new THREE.Vector3() },
  uDropCount: { value: 0 },
  uDrops: { value: Array.from({ length: G.maxDrops }, () => new THREE.Vector4()) },
  uRippleCount: { value: 0 },
  uRipples: { value: Array.from({ length: G.maxRipples }, () => new THREE.Vector4()) },
  uSpectrum: { value: specTex },
  uAccent: { value: accent.clone() },
  uCamPos: { value: new THREE.Vector3() },
  uBall: { value: new THREE.Vector4(0, 0, 0, PH.ballRadius) },
  uContactGlow: { value: 0 },
  uFogColor: { value: PAPER_COLOR.clone() },
  uFogNear: { value: 18 },
  uFogFar: { value: 65 },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunColor: { value: new THREE.Color() },
  uHemiSky: { value: new THREE.Color() },
  uHemiGround: { value: new THREE.Color() },
  uCourt: { value: new THREE.Vector2() },
  uCityOrigin: { value: new THREE.Vector2() },
  uCityEnd: { value: 50.25 },
  uLamps: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) },
  uParkLamp: { value: new THREE.Vector4() },
  uStation: { value: new THREE.Vector4() },
  uPaperColor: { value: PAPER_COLOR.clone() },
  uInkColor: { value: INK_COLOR.clone() },
  uInvert: { value: 0 },
  uFootCount: { value: 0 },
  uFoot: { value: Array.from({ length: CONFIG.footprints.max }, () => new THREE.Vector4()) },
  uFootK: { value: Array.from({ length: CONFIG.footprints.max }, () => new THREE.Vector4()) },
  ...eraUniforms,
};

const segs = lowQuality ? G.segmentsMobile : G.segments;
const inner = Math.round(segs * 0.39);
const cell = G.innerHalf / inner;
const outer = segs / 2 - inner;
const growth = (() => {
  const span = (r) => (cell * (Math.pow(r, outer) - 1)) / (r - 1);
  let lo = 1.0001, hi = 2;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (span(m) < G.reach - G.innerHalf) lo = m; else hi = m; }
  return lo;
})();
const warp = (i) => {
  const a = Math.abs(i);
  const d = a <= inner ? a * cell : G.innerHalf + (cell * (Math.pow(growth, a - inner) - 1)) / (growth - 1);
  return Math.sign(i) * d;
};
const groundGeo = new THREE.PlaneGeometry(2, 2, segs, segs);
{
  const p = groundGeo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    p.setX(i, warp(Math.round(((p.getX(i) + 1) / 2) * segs) - segs / 2));
    p.setY(i, warp(Math.round(((p.getY(i) + 1) / 2) * segs) - segs / 2));
  }
}
groundGeo.rotateX(-Math.PI / 2);
const ground = new THREE.Mesh(groundGeo, new THREE.ShaderMaterial({
  uniforms: groundUniforms,
  vertexShader: groundVertex(G.maxDrops, G.maxRipples),
  fragmentShader: groundFragment(G.maxDrops, G.maxRipples, CONFIG.footprints.max),
  extensions: { derivatives: true },
}));
ground.frustumCulled = false;
scene.add(ground);

function dropHeight(A, age) {
  const g = PH.gravity;
  const v0 = Math.sqrt(2 * g * A);
  const T = (2 * v0) / g;
  if (age < T) return v0 * age - 0.5 * g * age * age;
  const k = age - T;
  return -A * 0.22 * Math.exp(-k * 6) * Math.sin(k * 18);
}
function nearFade(x, z) {
  const c = groundUniforms.uCamPos.value;
  return 1 - smooth((Math.max(Math.abs(x - c.x), Math.abs(z - c.z)) - 9) / 3);
}
function groundHeightAt(x, z) {
  const u = groundUniforms, t = u.uTime.value;
  let h = u.uLiquid.value * (
      0.07 * Math.sin(x * 0.55 + t * 0.9) * Math.cos(z * 0.48 - t * 0.7)
    + 0.04 * Math.sin((x + z) * 1.15 - t * 1.3)
    + 0.025 * Math.sin(x * 2.1 - z * 1.7 + t * 1.9));
  for (const d of fx.drops) {
    const hh = dropHeight(d.A, d.age);
    const s = G.dropSigma * lerp(1, 0.75, clamp01(hh / d.A));
    const r2 = (x - d.x) ** 2 + (z - d.z) ** 2;
    h += hh * Math.exp(-r2 / (2 * s * s));
  }
  for (const r of fx.ripples) {
    if (r.age < 0) continue;
    const R = r.age * G.rippleSpeed;
    const dx = Math.hypot(x - r.x, z - r.z) - R;
    h += r.A * Math.exp(-dx * dx * 1.2) * Math.exp(-r.age * u.uDamp.value) / (1 + R * 0.35) * Math.cos(dx * 4.5);
  }
  const C = u.uCrowdChaos.value;
  if (C > 0.001 && x < u.uCrowdEndX.value) {
    const n1 = Math.sin(x * 4.3 + t * 9.5) * Math.cos(z * 3.9 - t * 8.1);
    const n2 = Math.sin((x - z) * 6.7 - t * 12.3);
    const e = u.uCrowdEndX.value;
    h += (n1 * 0.03 + n2 * 0.02) * C * (1 - smooth(prog(x, e - 2.0, e)));
  }
  return h * nearFade(x, z);
}

/* =========================================================================
 * Ball — 3D pebbled leather basketball contrasting against the flat paper world
 * ========================================================================= */
const ballUniforms = { uTime: { value: 0 }, uWobble: { value: 0 } };
const ballMat = createBasketballMaterial(lowQuality ? 512 : 1024);
ballMat.envMap = ballEnvMap;
ballMat.onBeforeCompile = (shader) => {
  shader.uniforms.uTime = ballUniforms.uTime;
  shader.uniforms.uWobble = ballUniforms.uWobble;
  shader.vertexShader = 'uniform float uTime;\nuniform float uWobble;\n'
    + shader.vertexShader.replace('#include <begin_vertex>', ballWobbleChunk);
};

const ballGroup = new THREE.Group();
const ballSpin = new THREE.Group();
const ballMesh = new THREE.Mesh(new THREE.SphereGeometry(PH.ballRadius, 96, 64), ballMat);
ballSpin.add(ballMesh);
ballGroup.add(ballSpin);
scene.add(ballGroup);

// Sun halo around the ball once it springs up like the sun (1:39.4 ->)
const SUN_WHITE = new THREE.Color(0xfff1b8);
const SUN_SPECK = new THREE.Color(0xffd27a);
const sunHaloMat = (() => {
  const c = Object.assign(document.createElement('canvas'), { width: 128, height: 128 });
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  // painted, not additive: additive light all but vanishes against white paper
  grad.addColorStop(0, 'rgba(255, 214, 120, 0.95)');
  grad.addColorStop(0.3, 'rgba(255, 178, 80, 0.55)');
  grad.addColorStop(0.65, 'rgba(255, 160, 60, 0.18)');
  grad.addColorStop(1, 'rgba(255, 150, 50, 0.0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.SpriteMaterial({
    map: new THREE.CanvasTexture(c), transparent: true, opacity: 0,
    depthWrite: false,
  });
})();
const sunHalo = new THREE.Sprite(sunHaloMat);
sunHalo.scale.setScalar(1.4);
scene.add(sunHalo);

const ball = {
  pos: new THREE.Vector3(...CONFIG.ball.idle),
  vel: new THREE.Vector3(),
  prevPos: new THREE.Vector3(...CONFIG.ball.idle),
  angVel: 0,
  squash: 0,
  squashVel: 0,
  introSince: Infinity,
  introHop: { y: 0, v: 0 },
  popScale: 1,
  tilt: new THREE.Vector2(),
};

/* =========================================================================
 * Mist particles (ink specks)
 * ========================================================================= */
const MIST = 900;
const mistPos = new Float32Array(MIST * 3);
const mistVel = new Float32Array(MIST * 3);
const mistLife = new Float32Array(MIST);
const mistSize = new Float32Array(MIST);
const mistGeo = new THREE.BufferGeometry();
mistGeo.setAttribute('position', new THREE.BufferAttribute(mistPos, 3));
mistGeo.setAttribute('aLife', new THREE.BufferAttribute(mistLife, 1));
mistGeo.setAttribute('aSize', new THREE.BufferAttribute(mistSize, 1));
const mistMat = new THREE.ShaderMaterial({
  uniforms: { uPixelRatio: { value: pixelRatio }, uColor: { value: INK_COLOR.clone() } },
  vertexShader: mistVertex,
  fragmentShader: mistFragment,
  transparent: true,
  depthWrite: false,
});
const mist = new THREE.Points(mistGeo, mistMat);
mist.frustumCulled = false;
scene.add(mist);
let mistCursor = 0;

function sprayMist(origin, count, speed, dir = null) {
  for (let n = 0; n < count; n++) {
    const i = mistCursor;
    mistCursor = (mistCursor + 1) % MIST;
    const a = Math.random() * Math.PI * 2;
    const c = Math.random() * 2 - 1;
    const s = Math.sqrt(1 - c * c);
    let vx = Math.cos(a) * s, vy = Math.abs(c) * 0.8 + 0.2, vz = Math.sin(a) * s;
    if (dir) { vx = vx * 0.35 + dir.x; vy = vy * 0.35 + dir.y; vz = vz * 0.35 + dir.z; }
    const sp = speed * (0.3 + Math.random() * 0.9);
    mistPos[i * 3] = origin.x + (Math.random() - 0.5) * 0.15;
    mistPos[i * 3 + 1] = origin.y + (Math.random() - 0.5) * 0.15;
    mistPos[i * 3 + 2] = origin.z + (Math.random() - 0.5) * 0.15;
    mistVel[i * 3] = vx * sp;
    mistVel[i * 3 + 1] = vy * sp;
    mistVel[i * 3 + 2] = vz * sp;
    mistLife[i] = 0.6 + Math.random() * 0.4;
    mistSize[i] = 0.6 + Math.random() * 1.4;
  }
}

function updateMist(dt) {
  const drag = Math.exp(-2.2 * dt);
  for (let i = 0; i < MIST; i++) {
    if (mistLife[i] <= 0) continue;
    mistVel[i * 3] *= drag;
    mistVel[i * 3 + 1] = mistVel[i * 3 + 1] * drag - 0.9 * dt;
    mistVel[i * 3 + 2] *= drag;
    mistPos[i * 3] += mistVel[i * 3] * dt;
    mistPos[i * 3 + 1] = Math.max(0.02, mistPos[i * 3 + 1] + mistVel[i * 3 + 1] * dt);
    mistPos[i * 3 + 2] += mistVel[i * 3 + 2] * dt;
    mistLife[i] = Math.max(0, mistLife[i] - dt * 0.55);
  }
  mistGeo.attributes.position.needsUpdate = true;
  mistGeo.attributes.aLife.needsUpdate = true;
  mistGeo.attributes.aSize.needsUpdate = true;
}

/* =========================================================================
 * Post-processing
 * ========================================================================= */
const composer = new EffectComposer(renderer);
composer.setPixelRatio(pixelRatio);
composer.setSize(innerWidth, innerHeight);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.1, CONFIG.bloom.radius, 1.2);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const final = new ShaderPass(finalPass);
final.uniforms.uTint.value = new THREE.Color(1, 1, 1);
final.uniforms.uInkColor.value = INK_COLOR.clone();
final.uniforms.uResolution.value = new THREE.Vector2(innerWidth * pixelRatio, innerHeight * pixelRatio);
composer.addPass(final);

/* =========================================================================
 * Audio
 * ========================================================================= */
class Onset {
  constructor({ ratio, rise, floor, cooldown }) {
    Object.assign(this, { ratio, rise, floor, cooldown });
    this.avg = 0; this.prev = 0; this.last = -1; this.strength = 0;
  }
  update(v, dt, now) {
    const ref = Math.max(this.avg, 1e-3);
    const fired = v > this.floor && v > ref * this.ratio
      && (v - this.prev) / ref > this.rise && now - this.last > this.cooldown;
    this.strength = fired ? clamp01((v - ref) / ref) : 0;
    if (fired) this.last = now;
    this.avg += (v - this.avg) * damp(1 / 0.35, dt);
    this.prev = v;
    return fired;
  }
  reset() { this.avg = 0; this.prev = 0; }
}

const audio = {
  el: new Audio(),
  ctx: null, analyser: null, gain: null, data: null,
  muted: false, failed: false,
  bins: {},
  levels: { bass: 0, mid: 0, voice: 0, poan: 0, hi: 0, spray: 0, all: 0 },
  onsets: {
    mid: new Onset(CONFIG.onset.mid),
    poan: new Onset(CONFIG.onset.poan),
    hi: new Onset(CONFIG.onset.hi),
    spray: new Onset(CONFIG.onset.spray),
  },
  fired: { mid: false, poan: false, hi: false, spray: false },
  counts: { mid: 0, poan: 0, hi: 0, spray: 0 },
  poanHz: 1000,
  simulate: params.has('sim'),
  simTime: 0,
};
audio.el.preload = 'auto';
audio.el.crossOrigin = 'anonymous';
audio.el.src = CONFIG.audio.src;
audio.el.addEventListener('error', () => {
  audio.failed = true;
  dom.prompt.textContent = 'DROP AN AUDIO FILE';
});

function ensureAudioGraph() {
  if (audio.ctx) return;
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const src = ctx.createMediaElementSource(audio.el);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = CONFIG.audio.fftSize;
  analyser.smoothingTimeConstant = CONFIG.audio.smoothing;
  const gain = ctx.createGain();
  src.connect(analyser);
  analyser.connect(gain);
  gain.connect(ctx.destination);
  Object.assign(audio, { ctx, analyser, gain, data: new Float32Array(analyser.frequencyBinCount) });

  const binHz = ctx.sampleRate / analyser.fftSize;
  const maxBin = analyser.frequencyBinCount - 1;
  const toBin = (hz) => Math.min(maxBin, Math.max(1, Math.round(hz / binHz)));
  for (const [k, { hz }] of Object.entries(CONFIG.bands)) audio.bins[k] = [toBin(hz[0]), toBin(hz[1])];
  audio.specBins = Array.from({ length: SPEC_BINS + 1 }, (_, i) => toBin(40 * Math.pow(8000 / 40, i / SPEC_BINS)));
}

const dbTo01 = (db, [lo, hi]) => clamp01((db - lo) / (hi - lo));

function bandLevel(key) {
  const [a, b] = audio.bins[key];
  let s = 0;
  for (let i = a; i <= b; i++) s += Math.max(audio.data[i], -200);
  return dbTo01(s / (b - a + 1), CONFIG.bands[key].db);
}

function analyse(dt, now) {
  const L = audio.levels;
  let raw;
  if (audio.simulate) {
    const t = currentTime();
    const beat = Math.pow(1 - ((t * CONFIG.bpm) / 60 % 1), 6);
    const ph = phaseAt(t);
    raw = {
      bass: 0.35 + 0.35 * beat,
      mid: 0.3 + 0.4 * beat * (ph >= 2 ? 1 : 0.3),
      voice: ph === 1 ? 0.4 + 0.3 * Math.sin(t * 7) * Math.sin(t * 2.3) : 0.2,
      hi: ph >= 3 && ph <= 4 ? 0.2 + 0.4 * Math.pow(1 - ((t * 4 * CONFIG.bpm) / 60 % 1), 8) : 0.05,
      spray: ph === 1 ? 0.1 + 0.4 * Math.pow(Math.max(0, Math.sin(t * 1.7)), 30) : 0.03,
      poan: t >= CONFIG.eras.stepsAt && t < CONFIG.eras.stationAt
        ? 0.3 + 0.55 * Math.exp(-((((t - CONFIG.eras.stepsAt) * CONFIG.bpm) / 120) % 1) * 25) : 0.2,
    };
    raw.all = (raw.bass + raw.mid + raw.voice) / 3;
    for (let i = 0; i < SPEC_BINS; i++) {
      const v = 0.5 + 0.5 * Math.sin(i * 0.4 + t * 2) * Math.sin(i * 0.13 - t);
      specData[i * 4] = specData[i * 4 + 1] = specData[i * 4 + 2] = v * 255 * (1 - i / SPEC_BINS * 0.6);
    }
    specTex.needsUpdate = true;
  } else if (audio.analyser && !audio.el.paused) {
    audio.analyser.getFloatFrequencyData(audio.data);
    raw = {};
    for (const k of Object.keys(CONFIG.bands)) raw[k] = bandLevel(k);
    raw.all = (raw.bass + raw.mid + raw.voice) / 3;
    for (let i = 0; i < SPEC_BINS; i++) {
      const a = audio.specBins[i], b = Math.max(a, audio.specBins[i + 1] - 1);
      let mDb = -200;
      for (let j = a; j <= b; j++) mDb = Math.max(mDb, audio.data[j]);
      const m = dbTo01(mDb, CONFIG.audio.spectrumDb) * 255;
      const prev = specData[i * 4];
      const next = m > prev ? m : prev + (m - prev) * damp(6, dt);
      specData[i * 4] = specData[i * 4 + 1] = specData[i * 4 + 2] = next;
    }
    specTex.needsUpdate = true;
  } else {
    raw = { bass: 0, mid: 0, voice: 0, poan: 0, hi: 0, spray: 0, all: 0 };
  }

  for (const k of ['mid', 'poan', 'hi', 'spray']) {
    audio.fired[k] = audio.onsets[k].update(raw[k], dt, now);
    if (audio.fired[k]) audio.counts[k]++;
  }
  if (audio.fired.poan) audio.poanHz = poanPitch();
  const k = damp(14, dt);
  for (const key of Object.keys(L)) L[key] += (raw[key] - L[key]) * k;
}

function poanPitch() {
  if (!audio.data || audio.simulate) return [844, 961, 1570, 938][audio.counts.poan % 4];
  const [a, b] = audio.bins.poan;
  let best = a;
  for (let i = a; i <= b; i++) if (audio.data[i] > audio.data[best]) best = i;
  return best * (audio.ctx.sampleRate / CONFIG.audio.fftSize);
}

const voiceDrive = () => clamp01((audio.levels.voice - 0.3) / 0.4);

function currentTime() {
  return audio.simulate ? audio.simTime : audio.el.currentTime || 0;
}
function duration() {
  return audio.simulate ? 113.45 : (isFinite(audio.el.duration) ? audio.el.duration : 0);
}

/* =========================================================================
 * App state & timeline
 * ========================================================================= */
const app = {
  mode: 'idle',
  phase: 0,
  lastT: 0,
  outroT: 0,
  hover: 0,
  flash: 0,
  needsResync: true,
  mouse: new THREE.Vector2(),
  mouseNdc: new THREE.Vector2(),
  debug: params.has('debug'),
  thud: 0,
  walkSide: 1,
  hasCompletedLoop: false,  // the song has played through: rest in the sunlit park
  reentryColorFade: 0,      // 1 -> 0 over the first seconds of the next play
  restT: 0,
  fpsAcc: 0, fpsN: 0, fps: 0,
};

function phaseAt(t) {
  if (t < IN.pushOffAt) return 1;
  if (t < TL.p3) return 2;
  if (t < TL.p4) return 3;
  if (t < TL.p5) return 4;
  return 5;
}

const SECTIONS = [
  [TL.p1, '01 — PARK'], [TL.p2, '02 — SCHOOL'], [ER.stationAt, '03 — STATION'],
  [TL.p3, '04 — CITY'], [ER.stairClimbAt, '05 — STAIRWAY'], [TL.p5, '06 — SUNLIT PARK'],
];
const sectionAt = (t) => SECTIONS.reduce((cur, sec) => (t >= sec[0] ? sec : cur), SECTIONS[0]);
const inStation = (t) => t >= ER.stationAt && t < ER.cityAt;
const inStairAscent = (t) => t >= ER.stairClimbAt && t < ER.stairLeapAt;
const inStairLeap = (t) => t >= ER.stairLeapAt && t < TL.p5;

/* =========================================================================
 * Ground FX: droplets and delay ripples
 * ========================================================================= */
const fx = { drops: [], ripples: [] };

function spawnDrop(x, z, A) {
  if (fx.drops.length >= G.maxDrops) return;
  fx.drops.push({ x, z, A, age: 0, landed: false, T: (2 * Math.sqrt(2 * PH.gravity * A)) / PH.gravity });
}

function spawnRipple(x, z, A, echoes = G.echoes) {
  for (let k = 0; k <= echoes; k++) {
    fx.ripples.push({ x, z, A: A * Math.pow(G.echoFeedback, k), age: -k * DELAY_TIME });
  }
  while (fx.ripples.length > G.maxRipples * 2) fx.ripples.shift();
}

function updateFx(dt) {
  const dmp = groundUniforms.uDamp.value;
  for (const d of fx.drops) {
    d.age += dt;
    if (!d.landed && d.age >= d.T) {
      d.landed = true;
      spawnRipple(d.x, d.z, d.A * 0.35);
    }
  }
  fx.drops = fx.drops.filter((d) => d.age < d.T + 0.9);
  for (const r of fx.ripples) r.age += dt;
  fx.ripples = fx.ripples.filter((r) => r.age < 0 || r.A * Math.exp(-r.age * dmp) > 0.004);

  const u = groundUniforms;
  u.uDropCount.value = fx.drops.length;
  fx.drops.forEach((d, i) => u.uDrops.value[i].set(d.x, d.z, d.A, d.age));
  const amp = (r) => r.A * Math.exp(-r.age * dmp);
  const live = fx.ripples.filter((r) => r.age >= 0).sort((a, b) => amp(b) - amp(a)).slice(0, G.maxRipples);
  u.uRippleCount.value = live.length;
  live.forEach((r, i) => u.uRipples.value[i].set(r.x, r.z, r.A, r.age));
}

function clearFx() {
  fx.drops.length = 0;
  fx.ripples.length = 0;
}

/* =========================================================================
 * Linear Trajectory (+X):
 * Intro drop (0->25s) -> Wind-up hop (29.0->29.42s) -> Push-off leap (29.42->30.25s) ->
 * Gym straight bounce -> Station platform roll -> Synth leap (66.35->67.50s) ->
 * City avenue bounce -> Staircase climb -> Summit leap -> Ink-drawn Park landing
 * ========================================================================= */
/* ---- Opening chase (0:00 -> 0:08): each click bounces the ball on, like a kid running after it.
 * From 0:08 it rolls home to its resting spot by itself, and from 0:12.5 the scripted intro resumes. */
const KICK = {
  start: [-6.0, 0.4],    // where the ball pops up when the song starts
  end: 24.0,             // clicks are taken until here (no fences: chase it as far as you like),
                         // then it rolls to a stop wherever it is
  handoff: 26.0,         // the scripted intro takes over once it has stopped (by this time at the latest)
  brake: 3.0,            // extra rolling friction after `end`, so it comes to rest within ~1.5s
  friction: 0.55,
  restitution: 0.56,
};
// When the ball has stopped, the ball, the camera and the opening park are all moved together so that
// its resting spot lands exactly on the scripted rest spot: nothing changes on screen, and the gym,
// station and city then unfold around wherever the viewer left the ball. `shift` is that move.
const kick = { active: false, used: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), shift: new THREE.Vector2() };

function kickBall(initial = false) {
  const v = kick.vel;
  v.y = initial ? 3.0 : 2.5 + Math.random() * 0.6;
  v.x = THREE.MathUtils.clamp(v.x + 0.9, 1.6, 3.0);
  v.z = THREE.MathUtils.clamp(v.z + app.mouseNdc.x * 0.5 + (Math.random() - 0.5) * 0.35, -1.4, 1.4);
  ball.squashVel -= initial ? 4.5 : 3.6;
  spawnRipple(kick.pos.x, kick.pos.z, initial ? 0.1 : 0.07);
  sprayMist(new THREE.Vector3(kick.pos.x, 0.06, kick.pos.z), initial ? 60 : 36, 1.3, new THREE.Vector3(0.4, 0.3, 0));
}

function startKick() {
  kick.active = true;
  kick.used = true;
  kick.shift.set(0, 0);
  kick.pos.set(KICK.start[0], PH.ballRadius, KICK.start[1]);
  kick.vel.set(0, 0, 0);
  ball.pos.copy(kick.pos);
  ball.prevPos.copy(kick.pos);
  kickBall(true);
}

function stopKick() {
  kick.active = false;
  kick.used = false;
  kick.shift.set(0, 0);
}

function updateKickBall(dt, t) {
  const r = PH.ballRadius, p = kick.pos, v = kick.vel;
  v.y -= PH.gravity * dt;
  p.addScaledVector(v, dt);
  let impact = 0;
  if (p.y <= r) {
    p.y = r;
    if (v.y < -0.6) { impact = -v.y; v.y = impact * KICK.restitution; }
    else v.y = 0;
    // after the click window it brakes gently to a stop
    const fr = Math.exp(-dt * (KICK.friction + KICK.brake * smooth(prog(t, KICK.end, KICK.end + 1.2))));
    v.x *= fr; v.z *= fr;
    if (t >= KICK.end && Math.hypot(v.x, v.z) < 0.03) { v.x = 0; v.z = 0; }
  }
  return impact;
}

// how far the rolling ball is from the scripted rest spot (x, z); zero once the world has been moved
function introOffsetAt() {
  return kick.active ? [kick.pos.x - INTRO_REST.x, kick.pos.z - INTRO_REST.z] : [0, 0];
}

// move everything the viewer sees by (dx, dz) in one frame, so the move itself is invisible
function shiftView(dx, dz) {
  for (const v of [ball.pos, ball.prevPos, rig.pos, rig.target, rig.focus, goalPos, goalTarget, camera.position]) {
    v.x += dx; v.z += dz;
  }
  for (const d of fx.drops) { d.x += dx; d.z += dz; }
  for (const r of fx.ripples) { r.x += dx; r.z += dz; }
  for (let i = 0; i < MIST; i++) { mistPos[i * 3] += dx; mistPos[i * 3 + 2] += dz; }
}

// the opening park stays moved until the gym has fully replaced it
function updateParkShift(t) {
  const on = app.mode === 'playing' && t < CONFIG.eras.schoolAt + CONFIG.eras.schoolSweep + 0.5;
  if (on) eraUniforms.uParkShift.value.copy(kick.shift);
  else eraUniforms.uParkShift.value.set(0, 0);
}

// City crowd pressure (1:07.5 -> 1:28.5): builds as the avenue fills, surges before the stairs,
// and lets go in the last beat before the climb.
function crowdChaosAt(t) {
  if (t < ER.cityAt || t >= ER.stairClimbAt) return 0;
  const build = smooth(prog(t, ER.cityAt + 1.0, ER.cityAt + 7.5));
  const surge = 0.65 + 0.35 * smooth(prog(t, ER.stairClimbAt - 6.0, ER.stairClimbAt - 1.6));
  const release = 1 - smooth(prog(t, ER.stairClimbAt - 1.4, ER.stairClimbAt - 0.1));
  return build * surge * release;
}

// The ball's displacement off its line in the city: noise masses that touch it shove it aside
// (a soft penalty force), a weak spring and some drag bring it back.
const crowdPush = { off: new THREE.Vector2(), vel: new THREE.Vector2() };
function updateCrowdPush(dt, t, px, pz, C) {
  const o = crowdPush.off, v = crowdPush.vel;
  const bx = px + o.x, bz = pz + o.y, by = ball.pos.y;
  for (const a of world.crowd) {
    if (!a.on || C < 0.05) { a.touch = false; continue; }
    const dx = bx - a.x, dz = bz - a.z, dy = by - a.y;
    const reach = a.r * 0.85 + PH.ballRadius;
    const d = Math.hypot(dx, dy, dz);
    if (d >= reach) { a.touch = false; continue; }
    const h = Math.hypot(dx, dz) || 1e-3;
    const pen = (reach - d) / reach;
    const push = pen * 14 * C;
    v.x += ((dx / h) * push + a.vx * pen * 2.0 * C) * dt;
    v.y += (dz / h) * push * dt;
    if (!a.touch && pen > 0.05) {
      // the moment of contact: the ball gives a little and the street flinches
      a.touch = true;
      ball.squashVel += 2.5 * C;
      spawnRipple(bx, bz, 0.05 * C);
      app.thud = Math.max(app.thud, 0.4 * C);
    }
  }
  v.x -= o.x * 3.5 * dt; v.y -= o.y * 3.5 * dt;
  v.multiplyScalar(Math.exp(-2.6 * dt));
  o.addScaledVector(v, dt);
  if (o.length() > 1.6) o.setLength(1.6);
  return o;
}

function introBallAt(t) {
  const g = PH.gravity, e = PH.restitution, r = PH.ballRadius;
  const s = Math.min(Math.max(t - IN.dropStart, 0), INTRO.span);
  const tau = s * INTRO.timeScale;
  let y = 0, vy = 0, sinceImpact = Infinity, impactV = 0;

  if (tau < INTRO.tFall) {
    y = IN.dropHeight - 0.5 * g * tau * tau;
    vy = -g * tau;
  } else {
    let tt = tau - INTRO.tFall;
    let v = INTRO.vImpact * e;
    impactV = INTRO.vImpact;
    for (let n = 0; n < 80 && v > 0.02; n++) {
      const d = (2 * v) / g;
      if (tt < d) break;
      tt -= d; impactV = v; v *= e;
    }
    if (v > 0.02) { y = v * tt - 0.5 * g * tt * tt; vy = v - g * tt; }
    sinceImpact = tt;
  }

  // drifts forward while it bounces, then comes to rest
  const u = easeOut(s / (INTRO.bounceSpan + 0.8));
  let x = lerp(IN.start[0], IN.settle[0], u);
  const z = lerp(IN.start[1], IN.settle[1], u);

  // Preparatory wind-up hop in place (29.0s -> 29.42s) before pushing off forward
  if (t >= IN.windupAt && t < IN.pushOffAt) {
    const wu = prog(t, IN.windupAt, IN.pushOffAt);
    const hopH = 0.16;
    y = 4.0 * hopH * wu * (1.0 - wu);
    vy = 4.0 * hopH * (1.0 - 2.0 * wu) / (IN.pushOffAt - IN.windupAt);
    if (wu < 0.08) { sinceImpact = wu * (IN.pushOffAt - IN.windupAt); impactV = 2.0; }
    else if (wu > 0.92) { sinceImpact = (1.0 - wu) * (IN.pushOffAt - IN.windupAt); impactV = 2.4; }
  }

  return { x, y: y + r, z, vy, sinceImpact, impactNorm: impactV / INTRO.vImpact };
}

const INTRO_REST = introBallAt(IN.settleTime);

const PATH = (() => {
  const dir = new THREE.Vector2(...J.dir).normalize();
  const normal = new THREE.Vector2(-dir.y, dir.x);
  const gymStart = new THREE.Vector2(INTRO_REST.x, INTRO_REST.z);

  const pushSpan = ER.schoolAt - IN.pushOffAt; // 0.83s push-off bound
  const pushDist = 0.5 * J.gymSpeed * pushSpan; // ~0.48m smooth ease-in acceleration
  const gymDist = pushDist + (ER.stationAt - ER.schoolAt) * J.gymSpeed;
  const stationDist = (ER.cityAt - ER.stationAt) * J.stationSpeed;
  const cityDist = (ER.stairClimbAt - ER.cityAt) * J.citySpeed;

  const stationStart = gymStart.clone().addScaledVector(dir, gymDist);
  const stationEnd = stationStart.clone().addScaledVector(dir, stationDist);
  const stairFoot = stationEnd.clone().addScaledVector(dir, cityDist);
  const summitStart = stairFoot.clone().addScaledVector(dir, J.ascendRun);
  const summitLaunch = summitStart.clone().addScaledVector(dir, J.summitRun);
  const landing = summitLaunch.clone().addScaledVector(dir, J.descendRun + 2.2);

  const distAt = (t) => {
    if (t <= IN.pushOffAt) return 0;
    if (t <= ER.schoolAt) {
      const u = clamp01((t - IN.pushOffAt) / pushSpan);
      return pushDist * u * u;
    }
    if (t <= ER.stationAt) return pushDist + (t - ER.schoolAt) * J.gymSpeed;
    if (t <= ER.cityAt) return gymDist + (t - ER.stationAt) * J.stationSpeed;
    if (t <= ER.stairClimbAt) return gymDist + stationDist + (t - ER.cityAt) * J.citySpeed;
    if (t <= ER.stairLeapAt) {
      const u = clamp01((t - ER.stairClimbAt) / (ER.stairLeapAt - ER.stairClimbAt));
      return gymDist + stationDist + cityDist + (J.ascendRun + J.summitRun) * u;
    }
    if (t <= TL.p5) {
      const u = clamp01((t - ER.stairLeapAt) / (TL.p5 - ER.stairLeapAt));
      return gymDist + stationDist + cityDist + J.ascendRun + J.summitRun + (J.descendRun + 2.2) * u;
    }
    return gymDist + stationDist + cityDist + J.ascendRun + J.summitRun + J.descendRun + 2.2;
  };

  // Climbing height on the 16 ascending stairs (88.5s -> 94.2s), taken from where the ball is
  // over the steps: step k (top (k+1)*rise) lies under q in [k, k+1), and each hop clears the
  // nose of the next step (pi * hop > rise) before landing on its tread.
  const stairAscendY = (t) => {
    const totalSteps = 16, rise = J.summitHeight / totalSteps, upRun = J.ascendRun / totalSteps;
    const u = clamp01((t - ER.stairClimbAt) / (ER.stairLeapAt - ER.stairClimbAt));
    const s = (J.ascendRun + J.summitRun) * u;
    if (s >= J.ascendRun) return PH.ballRadius + J.summitHeight;
    const q = s / upRun;
    const ease = smooth(q / 0.25);
    return PH.ballRadius + rise * (q + 1) * ease + 0.26 * Math.sin(Math.PI * (q % 1));
  };

  // Dramatic upward leap from the summit (94.2s) soaring over all 22 descending stairs into the park (98.0s)
  const stairLeapY = (t) => {
    const u = clamp01((t - ER.stairLeapAt) / (TL.p5 - ER.stairLeapAt));
    return PH.ballRadius + lerp(J.summitHeight, 0.0, u) + 4.0 * J.leapArcHeight * u * (1.0 - u);
  };

  const pointAt = (t) => gymStart.clone().addScaledVector(dir, distAt(t));
  const cityEndLocalX = cityDist + J.ascendRun + J.summitRun + J.descendRun;

  return {
    dir, normal, gymStart, stationStart, stationEnd, stairFoot, summitStart, summitLaunch, landing,
    stationMid: stationStart.clone().lerp(stationEnd, 0.5),
    stairFootCityX: cityDist,
    ascendRun: J.ascendRun,
    summitRun: J.summitRun,
    summitHeight: J.summitHeight,
    descendRun: J.descendRun,
    cityEndLocalX,
    pointAt,
    stairAscendY,
    stairLeapY,
  };
})();

// Sun-ball: after landing in the park the ball squats, then springs high like a rising sun,
// hangs at the top (sunPeakAt) and drifts back down onto the lawn.
const SUN = { height: 7.6, windup: 0.35, fall: 3.4, dissolve: 2.6, drift: 0.7, camHold: 1.2 };
function sunBallAt(t) {
  const r = PH.ballRadius;
  const rise = TL.sunPeakAt - TL.sunLaunchAt;
  if (t < TL.sunLaunchAt - SUN.windup) return null;
  if (t < TL.sunLaunchAt) {
    const w = prog(t, TL.sunLaunchAt - SUN.windup, TL.sunLaunchAt);
    return { y: r, squash: 0.3 * smooth(w), glow: 0 };
  }
  if (t < TL.sunPeakAt) {
    const u = prog(t, TL.sunLaunchAt, TL.sunPeakAt);
    return {
      y: r + (1 - Math.pow(1 - u, 2.4)) * SUN.height,
      squash: 0.3 * Math.exp(-u * rise * 22) - 0.16 * Math.exp(-u * rise * 2.5),
      glow: smooth(prog(t, TL.sunLaunchAt, TL.sunLaunchAt + 1.6)),
    };
  }
  // at the top it does not come back down: it keeps drifting up, glowing, and comes apart into
  // the light while the colour spreads out below (gone by sunPeakAt + dissolve)
  // it whitens into pure light and is lost in its own glare rather than shrinking away
  const u = prog(t, TL.sunPeakAt, TL.sunPeakAt + SUN.dissolve);
  return {
    y: r + SUN.height + SUN.drift * easeOut(u),
    squash: 0,
    glow: 1 - smooth(prog(t, TL.sunPeakAt + 0.6, TL.sunPeakAt + SUN.dissolve + 1.4)),
    fade: 1 - smooth(prog(t, TL.sunPeakAt + 0.8, TL.sunPeakAt + 2.2)),   // opacity, hidden by the glare
  };
}

// 0..1 whitening of the ball as it turns into light
const sunWhiteAt = (t) => (app.mode === 'playing' ? smooth(prog(t, TL.sunPeakAt - 0.5, TL.sunPeakAt + 1.0)) : 0);

// the blinding light over the frame: builds as the ball whitens, holds while it vanishes,
// then thins out to uncover the park, now in colour
function glareAt(t) {
  if (app.mode !== 'playing') return 0;
  return 0.92 * smooth(prog(t, TL.sunPeakAt - 0.6, TL.sunPeakAt + 0.9))
    * (1 - smooth(prog(t, TL.sunPeakAt + 2.2, TL.sunPeakAt + 5.2)));
}

// 1 = the ball is there, 0 = it has dissolved (stays gone after the song until the next play)
function ballPresence(t) {
  if (app.mode === 'outro' || (app.mode !== 'playing' && app.hasCompletedLoop)) return 0;
  return 1;
}

// the ball's opacity: it fades out only once the glare has swallowed it
function ballOpacity(t) {
  if (app.mode !== 'playing' || t < TL.sunPeakAt) return 1;
  return sunBallAt(t).fade;
}

// how high the camera looks after the sun-ball: it follows it up, holds while it dissolves, then
// tilts back down onto the coloured park
function sunCamLift(t) {
  if (t < TL.sunPeakAt) return Math.max(0, ball.pos.y - PH.ballRadius);
  return SUN.height * (1 - smooth(prog(t, TL.sunPeakAt + SUN.camHold, TL.sunPeakAt + SUN.camHold + SUN.fall + 0.6)));
}
const sunGlowAt = (t) => (t < TL.sunLaunchAt ? 0 : (sunBallAt(t)?.glow ?? 0));

const ERA_ORIGINS = {
  school: PATH.gymStart.clone(),
  station: PATH.stationStart.clone(),
  city: PATH.stationEnd.clone(),
  landing: PATH.landing.clone(),
};

/* =========================================================================
 * World & Footprints
 * ========================================================================= */
const world = createWorld({
  scene, renderer, ground: ground.material, config: CONFIG,
  station: {
    mid: PATH.stationMid,
    dir: PATH.dir,
    end: PATH.stationEnd,
    stairFootCityX: PATH.stairFootCityX,
    ascendRun: PATH.ascendRun,
    summitRun: PATH.summitRun,
    summitHeight: PATH.summitHeight,
    descendRun: PATH.descendRun,
    cityEndLocalX: PATH.cityEndLocalX,
    landingWorld: PATH.landing,
  },
});

const footprints = createFootprints({
  uniforms: groundUniforms, delay: DELAY_TIME, config: CONFIG.footprints,
  onStep: (st) => {
    spawnRipple(st.x, st.z, CONFIG.footprints.thud * st.strength * st.weight, 0);
    app.thud = Math.max(app.thud, st.strength * st.weight);
  },
});

function stepWeight(hz) {
  const [lo, hi] = CONFIG.bands.poan.hz;
  return lerp(1.12, 0.88, clamp01(Math.log(hz / lo) / Math.log(hi / lo)));
}

function resyncBall(t) {
  const r = PH.ballRadius;
  clearFx();
  footprints.clear();
  ball.vel.set(0, 0, 0);
  ball.angVel = 0;
  if (t < IN.pushOffAt) {
    const b = introBallAt(t);
    ball.pos.set(b.x, b.y, b.z);
  } else if (inStairAscent(t)) {
    const p = PATH.pointAt(t);
    ball.pos.set(p.x, PATH.stairAscendY(t), p.y);
  } else if (inStairLeap(t)) {
    const p = PATH.pointAt(t);
    ball.pos.set(p.x, PATH.stairLeapY(t), p.y);
  } else {
    const p = PATH.pointAt(t);
    ball.pos.set(p.x, r, p.y);
  }
  ball.prevPos.copy(ball.pos);
  for (const o of Object.values(audio.onsets)) o.reset();
}

function onBallImpact(speed, phase) {
  ball.squashVel += speed * 0.9;
  if (phase >= 3 && !inStation(currentTime())) spawnRipple(ball.pos.x, ball.pos.z, Math.min(0.14, speed * 0.025));
}

// Synthesizer leap at the end of the rural station platform (66.35s -> 67.50s)
const HOP_AT = ER.cityAt - J.stationHopTime;
const HOP_V = (PH.gravity * J.stationHopTime) / 2;

function updateStationBall(dt, t) {
  const p = PATH.pointAt(t);
  const along = (t - ER.stationAt) * J.stationSpeed;
  const tau = t - HOP_AT;
  let y = PH.ballRadius, vy = 0;
  if (tau >= 0) {
    y += Math.max(0, HOP_V * tau - 0.5 * PH.gravity * tau * tau);
    vy = HOP_V - PH.gravity * tau;
  } else {
    y += 0.0022 * Math.abs(Math.sin((along * Math.PI) / 0.06));
  }
  ball.pos.set(p.x, y, p.y);
  ball.vel.set(PATH.dir.x * J.stationSpeed, vy, PATH.dir.y * J.stationSpeed);
  if (tau >= 0) {
    const kick = Math.exp(-tau * 22);
    ball.squash = 0.26 * kick - Math.min(0.16, Math.abs(vy) * 0.02) * (1 - kick);
  } else {
    ball.squash += (0 - ball.squash) * damp(8, dt);
  }
  ball.squashVel = 0;
  return tau < 0;
}

function updateBall(dt, t, phase) {
  const r = PH.ballRadius;

  if (app.mode !== 'playing') {
    const now = performance.now() * 0.001;
    const [ix, iy, iz] = CONFIG.ball.idle;
    const goal = app.hasCompletedLoop
      ? new THREE.Vector3(PATH.landing.x, PH.ballRadius, PATH.landing.y)
      : new THREE.Vector3(ix + Math.sin(now * 0.6) * 0.03, iy + Math.sin(now * 1.1) * 0.035, iz);
    ball.pos.lerp(goal, damp(app.mode === 'outro' ? 1.6 : 6, dt));
    ball.vel.set(0, 0, 0);
    ball.squash += (0 - ball.squash) * damp(6, dt);
    const tx = app.mouseNdc.y * 0.35 * app.hover, tz = -app.mouseNdc.x * 0.35 * app.hover;
    ball.tilt.x += (tx - ball.tilt.x) * damp(5, dt);
    ball.tilt.y += (tz - ball.tilt.y) * damp(5, dt);
    ballSpin.rotateY(dt * 0.25);
    return;
  }

  ball.tilt.multiplyScalar(1 - damp(4, dt));
  let grounded = false;

  // hand over to the scripted intro once the ball has come to rest after the click window
  if (phase === 1 && kick.active && t >= KICK.end) {
    const settled = kick.pos.y <= r + 0.001 && kick.vel.y === 0 && kick.vel.x === 0 && kick.vel.z === 0;
    if (settled || t >= KICK.handoff) {
      const dx = INTRO_REST.x - kick.pos.x, dz = INTRO_REST.z - kick.pos.z;
      kick.shift.set(dx, dz);
      kick.pos.x += dx; kick.pos.z += dz;
      shiftView(dx, dz);
      kick.active = false;
      ball.introSince = Infinity;
    }
  }
  if (phase === 1 && kick.active) {
    // Opening chase: the ball rolls and bounces where the viewer's clicks send it
    const impact = updateKickBall(dt, t);
    if (impact > 0) {
      const k = Math.min(1, impact / 4);
      ball.squashVel += impact * 0.9;
      spawnRipple(kick.pos.x, kick.pos.z, 0.1 * k);
      sprayMist(new THREE.Vector3(kick.pos.x, 0.05, kick.pos.z), Math.round(12 + 50 * k), 0.6 + 1.2 * k);
      app.thud = Math.max(app.thud, k * 0.6);
    }
    ball.pos.copy(kick.pos);
    grounded = kick.pos.y <= r + 0.015;
    ball.squashVel += (-ball.squash * 260 - ball.squashVel * 14) * dt;
    ball.squash += ball.squashVel * dt;
    if (!grounded) ball.squash += (-Math.min(0.12, Math.abs(kick.vel.y) * 0.02) - ball.squash) * damp(10, dt);
    ball.introSince = Infinity;
  } else if (phase === 1) {
    // Drop, settle, and preparatory wind-up hop (0.0s -> 29.42s)
    const b = introBallAt(t);
    // a fresh impact: ripple out across the park and kick up dust
    if (t < IN.windupAt && b.sinceImpact < ball.introSince && b.impactNorm > 0.12 && dt < 0.2) {
      spawnRipple(b.x, b.z, 0.13 * b.impactNorm);
      sprayMist(new THREE.Vector3(b.x, 0.05, b.z), Math.round(30 + 110 * b.impactNorm), 0.9 + 1.8 * b.impactNorm);
      app.thud = Math.max(app.thud, b.impactNorm);
    }
    ball.introSince = b.sinceImpact;
    // at rest, the spray of the song nudges it into small hops
    const hop = ball.introHop;
    if (t < 0.05 || t >= IN.windupAt) { hop.y = 0; hop.v = 0; }
    else if (t > INTRO.bounceSpan + 0.3 && t < IN.windupAt - 1.2 && hop.y <= 0 && audio.fired.spray) {
      hop.v = 1.0 + 0.9 * audio.onsets.spray.strength;
      ball.squashVel -= 3.0;
    }
    if (hop.y > 0 || hop.v > 0) {
      hop.v -= PH.gravity * dt;
      hop.y += hop.v * dt;
      if (hop.y <= 0) {
        hop.y = 0;
        if (hop.v < -0.6) { ball.squashVel += -hop.v * 0.9; spawnRipple(b.x, b.z, 0.03); }
        hop.v = 0;
      }
    }
    ball.pos.set(b.x, b.y + hop.y, b.z);
    grounded = b.y + hop.y <= r + 0.015;
    const imp = b.impactNorm * Math.exp(-b.sinceImpact * 22);
    const fall = Math.min(1, Math.abs(b.vy) / INTRO.vImpact);
    if (hop.y > 0 || Math.abs(ball.squashVel) > 0.05) {
      ball.squashVel += (-ball.squash * 260 - ball.squashVel * 14) * dt;
      ball.squash += ball.squashVel * dt - (hop.y > 0 ? Math.min(0.1, Math.abs(hop.v) * 0.03) * damp(10, dt) : 0);
    } else {
      ball.squash = 0.42 * imp - 0.2 * fall * (1 - imp);
    }
  } else if (t < ER.schoolAt) {
    // Push-off leap from the park onto the gym court (29.42s -> 30.25s)
    const p = PATH.pointAt(t);
    const u = prog(t, IN.pushOffAt, ER.schoolAt);
    const arcH = 0.52;
    const y = r + 4.0 * arcH * u * (1.0 - u);
    const vy = (4.0 * arcH * (1.0 - 2.0 * u)) / (ER.schoolAt - IN.pushOffAt);
    ball.pos.set(p.x, y, p.y);
    ball.vel.set((p.x - ball.prevPos.x) / Math.max(dt, 1e-4), vy, 0);
    grounded = u <= 0.02 || u >= 0.98;
    const takeoff = Math.exp(-u * 22) * 0.26;
    const stretch = Math.min(0.14, Math.abs(vy) * 0.03);
    ball.squash = takeoff - stretch;
  } else if (inStation(t)) {
    // Rolling on the station yellow line, then jumping to the synth at 1:06.35
    grounded = updateStationBall(dt, t);
  } else if (inStairAscent(t)) {
    // Bounding step-by-step up the 16 ascending stairs (88.5s -> 94.2s)
    const p = PATH.pointAt(t);
    const y = PATH.stairAscendY(t);
    const vy = (y - ball.pos.y) / Math.max(dt, 1e-4);
    ball.pos.set(p.x, y, p.y);
    ball.vel.set(J.ascendRun / (ER.stairLeapAt - ER.stairClimbAt), vy, 0);
    grounded = true;
    ball.squash += (-Math.min(0.14, Math.abs(vy) * 0.02) - ball.squash) * damp(14, dt);
  } else if (inStairLeap(t)) {
    // Explosive upward leap off the summit overlooking the city & descending stairs (94.2s -> 98.0s)
    const p = PATH.pointAt(t);
    const y = PATH.stairLeapY(t);
    const vy = (y - ball.pos.y) / Math.max(dt, 1e-4);
    ball.pos.set(p.x, y, p.y);
    ball.vel.set((J.descendRun + 2.2) / (TL.p5 - ER.stairLeapAt), vy, 0);
    grounded = false;
    const u = prog(t, ER.stairLeapAt, TL.p5);
    const takeoff = Math.exp(-u * 18) * 0.25;
    const stretch = Math.min(0.18, Math.abs(vy) * 0.03);
    ball.squash += ((takeoff - stretch) - ball.squash) * damp(14, dt);
  } else if (t < TL.p5) {
    // Straight-line bouncing through Gym (30.25s->56.5s) and City sidewalk (67.5s->88.5s)
    const p = PATH.pointAt(t);
    // shoved aside by the masses of noise it runs into, then drifting back onto its line
    if (t >= ER.cityAt && t < ER.stairClimbAt) {
      const o = updateCrowdPush(dt, t, p.x, p.y, crowdChaosAt(t));
      const keep = 1 - smooth(prog(t, ER.stairClimbAt - 1.2, ER.stairClimbAt - 0.1));   // back on the line for the stairs
      p.x += o.x * keep;
      p.y += o.y * keep;
    } else {
      crowdPush.off.set(0, 0);
      crowdPush.vel.set(0, 0);
    }
    const vx = (p.x - ball.prevPos.x) / Math.max(dt, 1e-4);
    ball.pos.x = p.x;
    ball.pos.z = p.y;
    ball.vel.x = vx;
    ball.vel.z = 0;

    ball.vel.y -= PH.gravity * dt;
    ball.pos.y += ball.vel.y * dt;

    const floor = groundHeightAt(ball.pos.x, ball.pos.z) + r;
    grounded = ball.pos.y <= floor + 0.025;
    if (ball.pos.y < floor) {
      ball.pos.y = floor;
      if (ball.vel.y < 0) {
        const speed = -ball.vel.y;
        ball.vel.y = speed > PH.restSpeed ? speed * PH.restitution : 0;
        if (speed > PH.restSpeed) onBallImpact(speed, phase);
      }
    }

    // Taper bounce impulses before entering the station so the ball settles naturally into a roll
    let hopGain = 0;
    if (t < ER.stationAt) {
      hopGain = 1.0 - smooth(prog(t, ER.stationAt - 3.5, ER.stationAt - 0.6));
    } else if (t >= ER.cityAt + 0.6 && t < ER.stairClimbAt) {
      hopGain = 0.85 * smooth(prog(t, ER.cityAt + 0.6, ER.cityAt + 2.0))
                     * (1.0 - smooth(prog(t, ER.stairClimbAt - 1.5, ER.stairClimbAt)));
    }

    hopGain *= lerp(1, 0.45, crowdChaosAt(t));   // no room to bounce high in the crowd
    if (audio.fired.mid && grounded && hopGain > 0.05) {
      const s = audio.onsets.mid.strength;
      ball.vel.y = CONFIG.ball.hopSpeed * hopGain * (0.75 + 0.45 * s);
      ball.squashVel -= 5.8 * hopGain;
    }

    ball.squashVel += (-ball.squash * 260 - ball.squashVel * 14) * dt;
    ball.squash += ball.squashVel * dt;
    if (!grounded) ball.squash += (-Math.min(0.14, Math.abs(ball.vel.y) * 0.018) - ball.squash) * damp(10, dt);
  } else if (sunBallAt(t)) {
    // Phase 5b: squat, spring up like the sun, glow at the top and dissolve into the light (1:39.05 ->)
    const sb = sunBallAt(t);
    ball.pos.set(PATH.landing.x, sb.y, PATH.landing.y);
    ball.vel.set(0, 0, 0);
    // coming apart: warm specks stream off it as it fades
    const k = t >= TL.sunPeakAt + 0.2 ? (sb.fade > 0 ? 1 : 0) * (0.4 + 0.6 * (1 - sb.fade)) : 0;
    if (k > 0 && Math.random() < k) sprayMist(ball.pos, Math.round(4 + 10 * k), 1.2 + 1.6 * k);
    grounded = sb.y <= r + 0.02;
    ball.squash = sb.squash;
    ball.squashVel = 0;
  } else {
    // Phase 5: Landed at the foot of the grand staircase, sketching the Park in ink!
    ball.vel.x += ((PATH.landing.x - ball.pos.x) * 8.0 - ball.vel.x * 2.4) * dt;
    ball.vel.z += ((PATH.landing.y - ball.pos.z) * 8.0 - ball.vel.z * 2.4) * dt;
    ball.vel.y -= PH.gravity * dt;
    ball.pos.addScaledVector(ball.vel, dt);

    const floor = groundHeightAt(ball.pos.x, ball.pos.z) + r;
    grounded = ball.pos.y <= floor + 0.025;
    if (ball.pos.y < floor) {
      ball.pos.y = floor;
      if (ball.vel.y < 0) {
        const speed = -ball.vel.y;
        ball.vel.y = speed > PH.restSpeed ? speed * PH.restitution : 0;
        if (speed > PH.restSpeed) onBallImpact(speed, phase);
      }
    }

    ball.squashVel += (-ball.squash * 260 - ball.squashVel * 14) * dt;
    ball.squash += ball.squashVel * dt;
  }

  // Physically coupled rotation
  const dx = ball.pos.x - ball.prevPos.x;
  const dz = ball.pos.z - ball.prevPos.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 1.0 && dt > 1e-5) {
    const targetAngVel = dist / (r * dt);
    if (grounded) {
      ball.angVel += (targetAngVel - ball.angVel) * damp(24, dt);
    } else {
      ball.angVel *= Math.exp(-0.25 * dt);
    }
    const dAngle = ball.angVel * dt;
    if (dAngle > 1e-5) {
      const axis = dist > 1e-5
        ? new THREE.Vector3(dz, 0, -dx).normalize()
        : new THREE.Vector3(0, 0, -1);
      ballSpin.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, dAngle));
    }
  }
}

function applyBallTransform() {
  const r = PH.ballRadius;
  const sq = THREE.MathUtils.clamp(ball.squash, -0.3, 0.45);
  const sy = 1 - sq;
  const sxz = 1 / Math.sqrt(sy);
  const s = ball.popScale * ballPresence(currentTime());
  const op = ballOpacity(currentTime());
  if ((op < 0.999) !== ballMat.transparent) { ballMat.transparent = op < 0.999; ballMat.needsUpdate = true; }
  ballMat.opacity = op;
  ballGroup.visible = s > 0.002 && op > 0.003;
  ballGroup.scale.set(sxz * s, sy * s, sxz * s);
  const y = app.mode === 'playing' && sq > 0 ? ball.pos.y - r + r * sy * s : ball.pos.y;
  ballGroup.position.set(ball.pos.x, y, ball.pos.z);
  ballGroup.rotation.set(ball.tilt.x, 0, ball.tilt.y);
  ball.prevPos.copy(ball.pos);
}

/* =========================================================================
 * Camera rig
 * ========================================================================= */
const rig = {
  pos: new THREE.Vector3(-2.6, 1.45, 2.6),
  target: new THREE.Vector3(...CONFIG.ball.idle),
  focus: new THREE.Vector3(),
  fov: CONFIG.camera.fov,
};
const goalPos = new THREE.Vector3();
const goalTarget = new THREE.Vector3();

function cameraGoal(t, phase) {
  const eye = CONFIG.camera.eyeHeight;
  let fov = CONFIG.camera.fov;

  if (app.mode !== 'playing' && app.hasCompletedLoop) {
    // after the song: keep slowly circling the sunlit park the ball came to rest in
    return applyShot(parkTreesShot(shotPark, TL.p5 + 7.5 + app.restT));
  }
  if (app.mode !== 'playing' || phase === 0) {
    goalPos.set(app.mouseNdc.x * 0.08, eye - app.mouseNdc.y * 0.05, 0.8);
    goalTarget.set(...CONFIG.ball.idle);
    return fov;
  }

  const [iox, ioz] = app.mode === 'playing' ? introOffsetAt() : [0, 0];
  const introPos = new THREE.Vector3(-2.6 + iox, 1.45, 2.6 + ioz);
  const introTarget = new THREE.Vector3((ball.pos.x - iox) * 0.5 + 0.4 + iox, 0.25 + Math.max(0, ball.pos.y - 0.6) * 0.45, ioz);
  if (phase === 1) {
    goalPos.copy(introPos);
    goalTarget.copy(introTarget);
    // a kid's eye (~1.05m) running just behind the rolling ball, easing back to the wide view after 0:08
    const chase = kick.used ? 1 - smooth(prog(t, KICK.end, KICK.end + 2.5)) : 0;
    if (chase > 0) {
      const lift = ball.pos.y - PH.ballRadius;
      const bob = Math.abs(Math.sin(t * 7.5)) * 0.045;
      goalPos.lerp(new THREE.Vector3(
        ball.pos.x - 2.3 + app.mouseNdc.x * 0.22,
        1.05 + bob + lift * 0.3 - app.mouseNdc.y * 0.12,
        ball.pos.z + 1.0), chase);
      goalTarget.lerp(new THREE.Vector3(ball.pos.x + 0.9, 0.3 + lift * 0.35, ball.pos.z), chase);
    }
    return fov;
  }

  orbitShot(shotBase, t, phase);
  let shot = shotBase;

  if (t >= J.approachAt) {
    sideShot(shotSide, t);
    chaseTopShot(shotTop, t);

    blendShot(
      shotMix, shotBase, shotSide,
      smooth(prog(t, J.approachAt, J.approachAt + J.approachTime)),
      smooth(prog(t, J.descendAt, ER.stationAt))
    );

    const up = smooth(prog(t, J.riseAt, J.riseAt + J.riseTime));
    blendShot(shotMix, shotMix, shotTop, up, up);

    if (t >= ER.stairClimbAt - 1.2) {
      rearClimbShot(shotClimb, t);
      const climbIn = smooth(prog(t, ER.stairClimbAt - 1.2, ER.stairClimbAt + 0.5));
      blendShot(shotMix, shotMix, shotClimb, climbIn, climbIn);
    }

    if (t >= ER.stairLeapAt) {
      rearLeapOverlookShot(shotLeap, t);
      const leapIn = smooth(prog(t, ER.stairLeapAt, ER.stairLeapAt + 0.75));
      blendShot(shotMix, shotMix, shotLeap, leapIn, leapIn);
    }

    if (t >= TL.p5) {
      parkTreesShot(shotPark, t);
      const landOpen = smooth(prog(t, TL.p5, TL.p5 + 2.6));
      blendShot(shotMix, shotMix, shotPark, landOpen, landOpen);
    }
    shot = shotMix;
  }
  fov = applyShot(shot);

  if (phase === 2) {
    const e = smooth(prog(t, IN.pushOffAt, IN.pushOffAt + CONFIG.camera.pitchUpDuration));
    goalPos.lerp(introPos, 1 - e);
    goalTarget.lerpVectors(introTarget, goalTarget, e);
  }
  return fov;
}

const newShot = () => ({ x: 0, z: 0, a: 0, R: 0, H: 0, ty: 0, fov: 0 });
const shotBase = newShot(), shotSide = newShot(), shotTop = newShot();
const shotClimb = newShot(), shotLeap = newShot(), shotPark = newShot(), shotMix = newShot();
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const SIDE_AZ = Math.atan2(PATH.normal.x, PATH.normal.y);
const CHASE_AZ = Math.atan2(
  PATH.normal.x * 0.72 - PATH.dir.x * 0.69,
  PATH.normal.y * 0.72 - PATH.dir.y * 0.69
);
const REAR_AZ = Math.atan2(-PATH.dir.x, -PATH.dir.y + 0.14);

function blendShot(out, s, u, w, wh = w) {
  out.x = lerp(s.x, u.x, w);
  out.z = lerp(s.z, u.z, w);
  out.a = s.a + wrapPi(u.a - s.a) * w;
  out.R = lerp(s.R, u.R, w);
  out.fov = lerp(s.fov, u.fov, w);
  out.H = lerp(s.H, u.H, wh);
  out.ty = lerp(s.ty, u.ty, wh);
  return out;
}

function applyShot(s) {
  goalPos.set(s.x + Math.sin(s.a) * s.R, s.H, s.z + Math.cos(s.a) * s.R);
  goalTarget.set(s.x, s.ty, s.z);
  return s.fov;
}

function orbitShot(out, t, phase) {
  const f = rig.focus;
  let R = 4.6, H = 1.65, lift = 0.25, fov = CONFIG.camera.fov;
  if (phase === 2) {
    const e = smooth(prog(t, IN.pushOffAt, IN.pushOffAt + CONFIG.camera.pitchUpDuration));
    R = lerp(3.4, 4.6, e);
    H = lerp(1.45, 1.65, e);
    lift = lerp(0.15, 0.25, e);
  }
  const az = -Math.PI * 0.36 + Math.sin(Math.max(0, t - IN.pushOffAt) * 0.22) * 0.25;
  return Object.assign(out, { x: f.x + 1.1, z: f.z, a: az, R, H, ty: f.y + lift, fov });
}

function trackPoint(t) {
  const f = rig.focus, p = PATH.pointAt(t);
  const k = smooth(prog(t, ER.stationAt, ER.stationAt + 1.5));
  return [lerp(f.x, p.x, k), lerp(f.z, p.y, k)];
}

function sideShot(out, t) {
  const [x, z] = trackPoint(t);
  const hop = Math.max(0, ball.pos.y - PH.ballRadius);
  return Object.assign(out, {
    x: x + PATH.dir.x * J.lead, z: z + PATH.dir.y * J.lead,
    a: SIDE_AZ, R: J.camDistance, H: J.camHeight, ty: 0.22 + hop * 0.75, fov: J.fov,
  });
}

function chaseTopShot(out, t) {
  const [x, z] = trackPoint(t);
  const C = crowdChaosAt(t);   // the crowd closes in: lower, nearer, wider
  return Object.assign(out, {
    x: x + PATH.dir.x * J.topLead * (1 - 0.5 * C),
    z: z + PATH.dir.y * J.topLead * (1 - 0.5 * C),
    a: CHASE_AZ,
    R: lerp(J.topOffset, J.topOffset * 0.6, C),
    H: lerp(J.topHeight, 2.2, C),
    ty: 0.35,
    fov: J.topFov + 6.5 * C,
  });
}

function rearClimbShot(out, t) {
  const p = PATH.pointAt(t);
  const by = ball.pos.y;
  return Object.assign(out, {
    x: p.x + PATH.dir.x * 2.2,
    z: p.y,
    a: REAR_AZ,
    R: 4.8,
    H: by + 1.15,
    ty: by + 0.55,
    fov: 42,
  });
}

function rearLeapOverlookShot(out, t) {
  const u = prog(t, ER.stairLeapAt, TL.p5);
  const p = PATH.pointAt(t);
  const by = PATH.stairLeapY(t);
  return Object.assign(out, {
    x: p.x + PATH.dir.x * lerp(2.8, 4.2, u),
    z: p.y,
    a: REAR_AZ + u * 0.22,
    R: lerp(5.2, 6.4, u),
    H: by + lerp(1.6, 2.5, smooth(u)),
    ty: lerp(by - 0.65, 0.45, smooth(u)),
    fov: lerp(44, 48, u),
  });
}

function parkTreesShot(out, t) {
  const e = easeOut(prog(t, TL.p5, TL.p5 + 7.5));
  const spin = (t - TL.p5) * 0.09;
  const sunLift = app.mode === 'playing' ? sunCamLift(t) : 0;
  return Object.assign(out, {
    x: PATH.landing.x + PATH.dir.x * lerp(2.5, 1.5, e),
    z: PATH.landing.y,
    a: REAR_AZ + 0.22 + spin,
    R: lerp(6.2, 10.5, e) + sunLift * 0.25,
    // tilt up after the sun-ball as it rises
    H: lerp(3.2, 5.2, e) + sunLift * 0.35,
    ty: lerp(0.65, 1.35, e) + sunLift * 0.8,
    fov: lerp(46, 44, e),
  });
}

function updateCamera(dt, t, phase, snap) {
  rig.focus.x += (ball.pos.x - rig.focus.x) * (snap ? 1 : damp(3.5, dt));
  rig.focus.z += (ball.pos.z - rig.focus.z) * (snap ? 1 : damp(3.5, dt));
  rig.focus.y = 0.3;

  const fov = cameraGoal(t, phase);
  let track = 0;
  if (app.mode === 'playing' && t >= ER.stationAt) {
    track = t < TL.p5
      ? smooth(prog(t, ER.stationAt + 0.8, ER.stationAt + 2.5))
      : 1 - smooth(prog(t, TL.p5, TL.p5 + 2.5));
  }
  const kPos = snap ? 1 : damp(app.mode === 'outro' ? 1.4 : lerp(3.4, 11, track), dt);
  const kTgt = snap ? 1 : damp(app.mode === 'outro' ? 1.6 : lerp(4.0, 11, track), dt);
  rig.pos.lerp(goalPos, kPos);
  rig.target.lerp(goalTarget, kTgt);
  rig.fov += (fov - rig.fov) * (snap ? 1 : damp(2.5, dt));

  const L = audio.levels;
  const now = performance.now() * 0.001;
  let amp = 0.003 + L.bass * 0.005 + app.thud * 0.012;
  if (app.mode === 'playing' && phase === 1) amp += voiceDrive() * 0.025;
  if (app.mode === 'playing' && phase === 5) amp += app.flash * 0.035;
  if (app.mode === 'playing') amp += crowdChaosAt(currentTime()) * 0.03;
  const nx = Math.sin(now * 1.3) * 0.6 + Math.sin(now * 3.7 + 1.2) * 0.3 + Math.sin(now * 13.1) * 0.25;
  const ny = Math.sin(now * 1.7 + 0.5) * 0.6 + Math.sin(now * 4.3) * 0.3 + Math.sin(now * 11.7 + 2.0) * 0.25;

  camera.position.copy(rig.pos);
  camera.fov = rig.fov;
  camera.updateProjectionMatrix();
  camera.lookAt(rig.target.x + nx * amp, rig.target.y + ny * amp, rig.target.z);
}

/* =========================================================================
 * Main loop
 * ========================================================================= */
const clock = new THREE.Clock();
let prevPhase = 0;

function tick() {
  const dt = Math.min(clock.getDelta(), 1 / 20);
  const now = performance.now() * 0.001;

  if (audio.simulate && app.mode === 'playing') {
    audio.simTime += dt;
    if (audio.simTime >= duration()) onEnded();
  }
  const t = currentTime();
  analyse(dt, now);

  let snap = false;
  const phase = app.mode === 'playing' ? phaseAt(t) : 0;
  if (app.mode === 'playing') {
    const jumped = Math.abs(t - app.lastT) > 0.5;
    if (app.needsResync || jumped) {
      resyncBall(t);
      snap = !app.needsResync || t > 0.5;
      app.needsResync = false;
    }
    // Landing of the push-off bound into the Gym at 30.25s
    if (app.lastT < ER.schoolAt && t >= ER.schoolAt && !jumped) {
      ball.squash = 0.28;
      ball.vel.y = 3.2;
      sprayMist(ball.pos, 90, 2.2);
    }
    // Landing of the Station synthesizer leap onto the City sidewalk at 67.50s!
    if (app.lastT < ER.cityAt && t >= ER.cityAt && !jumped) {
      app.flash = 0.42;
      ball.squash = 0.36;
      ball.vel.y = 3.1;
      sprayMist(new THREE.Vector3(ball.pos.x, 0.12, ball.pos.z), 280, 3.8);
      spawnRipple(ball.pos.x, ball.pos.z, 0.28, 3);
    }
    // Summit launch burst at 1:34.2
    if (app.lastT < ER.stairLeapAt && t >= ER.stairLeapAt && !jumped) {
      app.flash = 0.28;
      sprayMist(ball.pos, 180, 3.6, new THREE.Vector3(-0.4, 0.7, 0));
    }
    // Sun-ball peak (1:42.2): a flash and a ring of light, and the colour spreads out from here
    if (app.lastT < TL.sunPeakAt && t >= TL.sunPeakAt && !jumped) {
      app.flash = 0.5;
      spawnRipple(PATH.landing.x, PATH.landing.y, 0.3, 2);
    }
    // Landing at p5 (1:38.0): ink ripples sweep across the blank page, sketching the Park!
    if (phase === 5 && prevPhase === 4 && !jumped) {
      app.flash = 0.55;
      ball.squash = 0.4;
      ball.vel.y = 2.8;
      sprayMist(ball.pos, 340, 5.0);
      spawnRipple(PATH.landing.x, PATH.landing.y, 0.34, 3);
    }
    app.lastT = t;
  }
  prevPhase = phase;
  app.phase = phase;

  updateOutro(dt);
  app.restT += dt;
  app.reentryColorFade = Math.max(0, app.reentryColorFade - dt * 0.48);
  updatePop(dt, t, phase);
  updateBall(dt, t, phase);
  applyBallTransform();
  updateFx(dt);
  updateTriggers(t, phase);
  footprints.update(dt);
  app.thud *= Math.exp(-dt * 7);
  updateMist(dt);
  updateCamera(dt, t, phase, snap);
  updateParkShift(t);
  const env = world.update(dt, {
    t, mode: app.mode, now, camera,
    outroK: app.mode === 'outro' ? app.outroT / CONFIG.outroDuration : 0,
    duration: duration() || TL.musicEnd + 7,
    origins: ERA_ORIGINS,
    hasCompletedLoop: app.hasCompletedLoop,
    reentryColorFade: app.reentryColorFade,
    ballPos: ballGroup.position,
    crowdChaos: app.mode === 'playing' ? crowdChaosAt(t) : 0,
  });
  updatePhaseUniforms(dt, t, phase, env);
  updateHover(dt);
  updateHud(t);
  updatePost(dt, now, phase, env);

  ground.position.set(Math.round(camera.position.x / cell) * cell, 0, Math.round(camera.position.z / cell) * cell);
  groundUniforms.uCamPos.value.copy(camera.position);
  sunHalo.position.copy(ballGroup.position);
  groundUniforms.uBall.value.set(ballGroup.position.x, ballGroup.position.y, ballGroup.position.z, ballGroup.visible ? PH.ballRadius : 0);
  groundUniforms.uOrigin.value.set(PATH.landing.x, 0, PATH.landing.y);
  ballUniforms.uTime.value = now;

  composer.render();
  if (app.debug) updateDebug(dt, t, phase);
  requestAnimationFrame(tick);
}

function updatePhaseUniforms(dt, t, phase, env) {
  const u = groundUniforms;
  const L = audio.levels;
  u.uTime.value = performance.now() * 0.001;

  let liquid = 0, dmp = 0.55, climax = 0, climaxAge = 0, contact = 0, emissive = 0, sunGlow = 0;
  let bloomS = env.bloomStrength, bloomT = env.bloomThreshold;
  if (phase === 3) {
    liquid = smooth(prog(t, ER.cityAt, ER.cityAt + 2.5));
  } else if (phase === 4) {
    const p = prog(t, TL.p4, ER.stairClimbAt);
    liquid = lerp(1, 0.25, p);
    dmp = 0.65;
  } else if (phase === 5) {
    const endDur = duration() || TL.musicEnd + 7;
    const fade = 1 - smooth(prog(t, TL.musicEnd, endDur));
    climaxAge = Math.max(0, t - TL.p5);
    liquid = 0.35 * fade;
    dmp = 0.85;
    climax = smooth(prog(t, TL.p5, TL.p5 + 0.6)) * (0.75 + 0.35 * L.all) * fade;
    contact = (0.35 + L.bass * 0.55) * fade;
    sunGlow = sunGlowAt(t);
    emissive = sunGlow * 1.4 + (0.35 + L.bass * 0.65) * fade;
    // only the ball's emissive core (> 1) blooms: the paper world sits near 0.95, so a lower
    // threshold would wash the whole frame out to white
    bloomS += sunGlow * 0.3 + L.all * 0.22 * fade;
  }
  if (app.mode === 'outro') {
    climaxAge = 12.0;
    climax = 0.4 * (1 - smooth(app.outroT / CONFIG.outroDuration));
    sunGlow = 0;
    emissive = 0.6;
  } else if (app.mode !== 'playing' && app.hasCompletedLoop) {
    sunGlow = 0;
    emissive = 0.6 + app.hover * 0.15;
  } else if (app.mode !== 'playing') {
    liquid = 0; climax = 0; climaxAge = 0; contact = 0; emissive = 0.03 + app.hover * 0.15;
  }
  const k = damp(3, dt);
  u.uLiquid.value += (liquid - u.uLiquid.value) * k;
  u.uDamp.value += (dmp - u.uDamp.value) * k;
  u.uClimax.value += (climax - u.uClimax.value) * damp(app.mode === 'outro' ? 1.2 : 6, dt);
  u.uClimaxAge.value = climaxAge;
  u.uContactGlow.value += (contact - u.uContactGlow.value) * k;
  const whiten = sunWhiteAt(currentTime());
  ballMat.emissive.setHex(0xff7a33).lerp(SUN_WHITE, Math.max(sunGlow * 0.3, whiten));
  emissive += whiten * 5.0;   // overexposed: the ball turns to pure light
  ballMat.emissiveIntensity += (emissive - ballMat.emissiveIntensity) * damp(8, dt);
  sunHaloMat.opacity += (sunGlow * 0.8 - sunHaloMat.opacity) * damp(6, dt);
  const spread = app.mode === 'playing' ? smooth(prog(currentTime(), TL.sunPeakAt + 0.3, TL.sunPeakAt + SUN.dissolve + 1.4)) : 0;
  sunHalo.scale.setScalar(lerp(1.2, 9.0, sunGlow * sunGlow) * (1 + spread * 0.8));   // a big sun at the top that widens as it dissolves
  ballMat.envMapIntensity = env.ballEnv;
  bloom.strength += (bloomS - bloom.strength) * k;
  bloom.threshold += (bloomT - bloom.threshold) * k;
  ballUniforms.uWobble.value += ((app.mode === 'playing' ? u.uClimax.value * 0.008 : 0.0025 + app.hover * 0.012) - ballUniforms.uWobble.value) * damp(6, dt);

  mistMat.uniforms.uColor.value.copy(INK_COLOR).lerp(PAPER_COLOR, env.invert);
  // the specks the sun-ball comes apart into are warm, not ink
  const tw = currentTime();
  const warmSpecks = app.mode === 'playing'
    ? smooth(prog(tw, TL.sunPeakAt - 0.2, TL.sunPeakAt + 0.3)) * (1 - smooth(prog(tw, TL.sunPeakAt + SUN.dissolve + 1.0, TL.sunPeakAt + SUN.dissolve + 2.5)))
    : 0;
  mistMat.uniforms.uColor.value.lerp(SUN_SPECK, warmSpecks);
}

function updateTriggers(t, phase) {
  if (app.mode !== 'playing') return;
  const f = audio.fired;

  if (phase === 1 && f.spray) {
    const s = audio.onsets.spray.strength;
    sprayMist(ball.pos, 50 + Math.round(90 * s), 1.4 + 2.2 * s,
      new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.5, 0.4));
  }

  if (f.poan && t >= ER.stepsAt && t < ER.stationAt) {
    const P = CONFIG.footprints;
    const weight = stepWeight(audio.poanHz) * (0.9 + 0.2 * audio.onsets.poan.strength);
    const toCam = Math.atan2(camera.position.z - ball.pos.z, camera.position.x - ball.pos.x);
    const d = 0.55 + Math.random() * 0.7;
    const cx = ball.pos.x + Math.cos(toCam) * d, cz = ball.pos.z + Math.sin(toCam) * d;
    app.walkSide = -app.walkSide;
    const heading = toCam + app.walkSide * Math.PI / 2 + (Math.random() - 0.5) * 0.6;
    const half = ((P.steps - 1) * P.stride) / 2;
    footprints.walk(cx - Math.cos(heading) * half, cz - Math.sin(heading) * half, heading, weight);
  }

  if ((phase === 3 || phase === 4) && f.hi && !inStation(t) && !inStairAscent(t) && !inStairLeap(t)) {
    const fade = smooth(prog(t, ER.cityAt, ER.cityAt + 1.5)) * (1 - smooth(prog(t, ER.stairClimbAt - 1.5, ER.stairClimbAt)));
    const s = audio.onsets.hi.strength;
    const n = s > 0.6 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = 0.9 + Math.random() * 4.2;
      spawnDrop(ball.pos.x + Math.cos(a) * d, ball.pos.z + Math.sin(a) * d, (0.22 + 0.4 * s) * fade);
    }
  }
}

const glareProj = new THREE.Vector3();
function updatePost(dt, now, phase, env) {
  const L = audio.levels;
  const u = final.uniforms;
  const v = app.mode === 'playing' && phase === 1 ? voiceDrive() : 0;
  app.flash *= Math.exp(-dt * 2.2);
  u.uTime.value = now;
  const t = currentTime();
  const crowd = app.mode === 'playing' ? crowdChaosAt(t) : 0;
  u.uGrain.value = 0.025 + v * 0.1 + crowd * 0.065;
  u.uShake.value = v * 1.2 + app.flash * 1.4 + crowd * 0.65;
  u.uSplit.value = 0.05 + v * 0.8 + (phase === 5 ? L.all * 0.22 : 0) + crowd * 0.45;
  u.uGlare.value = glareAt(t);
  if (u.uGlare.value > 0) {
    glareProj.copy(ballGroup.position).project(camera);
    if (glareProj.z < 1) u.uGlarePos.value = { x: glareProj.x * 0.5 + 0.5, y: glareProj.y * 0.5 + 0.5 };
  }
  const warm = app.mode === 'playing'
    ? CONFIG.cityWarmth * smooth(prog(t, ER.cityAt, ER.cityAt + 4.5))
      * (1 - smooth(prog(t, TL.sunPeakAt - 0.4, TL.sunPeakAt + 3.4)))   // the sunlit park keeps its own colours
    : 0;
  u.uTint.value.setRGB(1, 1 - 0.06 * warm, 1 - 0.14 * warm);
  u.uFlash.value = app.flash * 0.55;
  u.uInkColor.value.copy(INK_COLOR).lerp(PAPER_COLOR, env.invert);
}

/* =========================================================================
 * Hover (idle)
 * ========================================================================= */
const projected = new THREE.Vector3();
function updateHover(dt) {
  let target = 0;
  if (app.mode === 'idle') {
    projected.copy(ball.pos).project(camera);
    const sx = (projected.x * 0.5 + 0.5) * innerWidth;
    const sy = (-projected.y * 0.5 + 0.5) * innerHeight;
    const dist = ball.pos.distanceTo(camera.position);
    const rPx = (PH.ballRadius / (dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)))) * innerHeight * 0.5;
    const d = Math.hypot(app.mouse.x - sx, app.mouse.y - sy);
    target = 1 - smooth((d - rPx * 0.6) / (rPx * 3));
  }
  app.hover += (target - app.hover) * damp(5, dt);
  const t = currentTime();
  const chasing = app.mode === 'playing' && kick.active && t < KICK.end;
  dom.canvas.style.cursor = (app.mode === 'idle' && app.hover > 0.5) || chasing ? 'pointer' : 'default';
  if (chasing) {
    if (dom.prompt.textContent !== 'CLICK TO BOUNCE') dom.prompt.textContent = 'CLICK TO BOUNCE';
    dom.prompt.style.opacity = 0.5 * (1 - smooth(prog(t, KICK.end - 1.5, KICK.end)));
    return;
  }
  if (dom.prompt.textContent === 'CLICK TO BOUNCE') dom.prompt.textContent = 'CLICK TO PLAY';
  dom.prompt.style.opacity = app.mode === 'idle' ? 0.55 + app.hover * 0.45 : 0;
}

/* =========================================================================
 * HUD
 * ========================================================================= */
const fmt = (s) => {
  s = Math.max(0, Math.floor(s || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

function buildSeekTicks() {
  const d = duration();
  if (!d) return;
  dom.seekTicks.innerHTML = '';
  for (const [t] of SECTIONS.slice(1)) {
    const el = document.createElement('i');
    el.style.left = `${(t / d) * 100}%`;
    dom.seekTicks.appendChild(el);
  }
}

function updateHud(t) {
  const d = duration();
  dom.time.textContent = `${fmt(t)} / ${fmt(d)}`;
  dom.seekFill.style.transform = `scaleX(${d ? t / d : 0})`;
  const label = app.mode === 'playing' ? sectionAt(t)[1] : '';
  if (dom.section.textContent !== label) dom.section.textContent = label;
}

function setPlayingUi(on) {
  document.body.classList.toggle('playing', on);
}

/* =========================================================================
 * Transport
 * ========================================================================= */
async function play(fromSec = null) {
  if (app.mode === 'outro') app.mode = 'idle';
  if (audio.simulate) {
    if (fromSec !== null) audio.simTime = fromSec;
    startPlaying();
    return;
  }
  if (audio.failed) {
    dom.prompt.textContent = 'AUDIO NOT FOUND — DROP AN AUDIO FILE';
    return;
  }
  ensureAudioGraph();
  const resumed = audio.ctx.resume();
  const playing = audio.el.play();
  if (fromSec !== null) seekTo(fromSec);
  dom.prompt.textContent = 'LOADING';
  try {
    await Promise.all([resumed, playing]);
    startPlaying();
  } catch (err) {
    console.warn(err);
    dom.prompt.textContent = err.name === 'NotAllowedError'
      ? 'CLICK AGAIN TO ENABLE SOUND'
      : `CANNOT PLAY AUDIO (${err.name})`;
  }
}

function startPlaying() {
  if (app.mode === 'playing') return;
  // coming back round after the sunlit park: its colours fade out over the first seconds
  if (app.hasCompletedLoop) app.reentryColorFade = 1;
  app.hasCompletedLoop = false;
  if (app.mode === 'idle') {
    sprayMist(ball.pos, 260, 2.6);
    ball.popScale = 0;
  }
  if (currentTime() < KICK.end) startKick();
  else stopKick();
  app.mode = 'playing';
  app.needsResync = true;
  dom.prompt.textContent = 'CLICK TO PLAY';
  setPlayingUi(true);
  buildSeekTicks();
}

function seekTo(sec) {
  if (app.mode === 'playing') {
    if (sec < KICK.end) startKick();
    else stopKick();
  }
  if (audio.simulate) { audio.simTime = sec; return Promise.resolve(); }
  return new Promise((resolve) => {
    const apply = () => { audio.el.currentTime = Math.min(sec, Math.max(0, duration() - 0.1)); resolve(); };
    if (audio.el.readyState >= 1) apply();
    else audio.el.addEventListener('loadedmetadata', apply, { once: true });
  });
}

function onEnded() {
  if (app.mode !== 'playing') return;
  app.mode = 'outro';
  app.outroT = 0;
  app.restT = 0;
  app.hasCompletedLoop = true;
  if (audio.simulate) audio.simTime = 0;
  setPlayingUi(false);
}
audio.el.addEventListener('ended', onEnded);
audio.el.addEventListener('loadedmetadata', buildSeekTicks);

function loadFile(file) {
  if (!file || !file.type.startsWith('audio')) return;
  audio.simulate = false;
  audio.failed = false;
  audio.el.src = URL.createObjectURL(file);
  app.mode = 'idle';
  app.hasCompletedLoop = false;
  setPlayingUi(false);
  play(0);
}

function updateOutro(dt) {
  if (app.mode !== 'outro') return;
  app.outroT += dt;
  if (app.outroT > CONFIG.outroDuration) app.mode = 'idle';
}

function updatePop(dt, t, phase) {
  ball.popScale = Math.min(1, ball.popScale + dt * 4);
}

/* =========================================================================
 * Input
 * ========================================================================= */
addEventListener('pointermove', (e) => {
  app.mouse.set(e.clientX, e.clientY);
  app.mouseNdc.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
});

dom.canvas.addEventListener('click', () => {
  if (app.mode !== 'playing') play(params.has('t') ? parseFloat(params.get('t')) : null);
  else if (kick.active && currentTime() < KICK.end) kickBall();
});

dom.mute.addEventListener('click', () => {
  audio.muted = !audio.muted;
  if (audio.gain) audio.gain.gain.setTargetAtTime(audio.muted ? 0 : 1, audio.ctx.currentTime, 0.03);
  dom.mute.textContent = audio.muted ? 'SOUND OFF' : 'SOUND ON';
});

const seekFrac = (e) => clamp01(e.clientX / innerWidth);
dom.seek.addEventListener('click', (e) => seekTo(seekFrac(e) * duration()));
dom.seek.addEventListener('pointermove', (e) => {
  dom.seekHover.textContent = fmt(seekFrac(e) * duration());
  dom.seekHover.style.left = `${e.clientX}px`;
});

addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const n = Number(e.key);
  if (Number.isInteger(n) && n >= 1 && n <= SECTIONS.length) {
    const to = SECTIONS[n - 1][0];
    if (app.mode === 'playing') seekTo(to);
    else play(to);
  } else if (e.code === 'Space') {
    e.preventDefault();
    if (app.mode !== 'playing') play();
    else if (kick.active && currentTime() < KICK.end) kickBall();
    else if (!audio.simulate) audio.el.paused ? audio.el.play() : audio.el.pause();
  } else if (e.key === 'f' || e.key === 'F') {
    dom.fileInput.click();
  } else if (e.key === 'd' || e.key === 'D') {
    app.debug = !app.debug;
    dom.debug.hidden = !app.debug;
  }
});

dom.fileBtn.addEventListener('click', (e) => { e.stopPropagation(); dom.fileInput.click(); });
dom.fileInput.addEventListener('change', () => loadFile(dom.fileInput.files[0]));
addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('dragging'); });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('dragging'); });
addEventListener('drop', (e) => {
  e.preventDefault();
  document.body.classList.remove('dragging');
  loadFile(e.dataTransfer.files[0]);
});

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
  final.uniforms.uResolution.value.set(innerWidth * pixelRatio, innerHeight * pixelRatio);
});

/* =========================================================================
 * Debug overlay (D key)
 * ========================================================================= */
function updateDebug(dt, t, phase) {
  app.fpsAcc += dt; app.fpsN++;
  if (app.fpsAcc > 0.5) { app.fps = app.fpsN / app.fpsAcc; app.fpsAcc = 0; app.fpsN = 0; }
  const L = audio.levels, f = audio.fired;
  const bar = (v) => '█'.repeat(Math.round(v * 20)).padEnd(20, '·');
  dom.debug.textContent = [
    `t ${t.toFixed(2)}  phase ${phase}  ${app.fps.toFixed(0)} fps`,
    `bass  ${bar(L.bass)}`,
    `mid   ${bar(L.mid)} ${f.mid ? '●' : ''}`,
    `voice ${bar(L.voice)}`,
    `poan  ${bar(L.poan)} ${f.poan ? '●' : ''} ${audio.poanHz.toFixed(0)} Hz  steps ${footprints.active}`,
    `hi    ${bar(L.hi)} ${f.hi ? '●' : ''}`,
    `spray ${bar(L.spray)} ${f.spray ? '●' : ''}`,
    `drops ${fx.drops.length}  ripples ${fx.ripples.length}`,
    `onsets  mid ${audio.counts.mid}  poan ${audio.counts.poan}  hi ${audio.counts.hi}  spray ${audio.counts.spray}`,
    `ball ${ball.pos.x.toFixed(2)} ${ball.pos.y.toFixed(2)} ${ball.pos.z.toFixed(2)}  angVel ${ball.angVel.toFixed(2)}`,
    `cam   ${camera.position.x.toFixed(2)} ${camera.position.y.toFixed(2)} ${camera.position.z.toFixed(2)}  mode ${app.mode}`,
  ].join('\n');
}
dom.debug.hidden = !app.debug;

/* =========================================================================
 * Boot
 * ========================================================================= */
camera.position.set(-2.6, 1.45, 2.6);
camera.lookAt(rig.target);
if (params.has('autoplay')) play(params.has('t') ? parseFloat(params.get('t')) : null);
requestAnimationFrame(tick);
