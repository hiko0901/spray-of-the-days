import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  skyVertex, skyFragment,
  sceneryFlatVertex, sceneryFlatFragment,
} from './shaders.js';

export const ERA = { PARK: 0, GYM: 1, STATION: 2, CITY: 3 };
let MONO = false;
const HIDDEN = [1e5, -1e5];
const FULL = [-1e5, 1e5];

export const PAPER_COLOR = new THREE.Color(0xf4f1ea);
export const INK_COLOR = new THREE.Color(0x232220);

export const eraUniforms = {
  uTime: { value: 0 }, // Fixed: synchronized with sceneryFlatVertex wave oscillation
  uEraOrigin: { value: new THREE.Vector2() },
  uEraRange: { value: [FULL, HIDDEN, HIDDEN, HIDDEN].map((r) => new THREE.Vector2(...r)) },
  uEraSoft: { value: 0 },
  uWaves: { value: Array.from({ length: 8 }, () => new THREE.Vector3()) },
  uWaveCount: { value: 0 },
  uEraGlow: { value: new THREE.Color(0.2, 0.2, 0.2) },
  uInkColor: { value: INK_COLOR.clone() },
  uFogColor: { value: PAPER_COLOR.clone() },
  uFogNear: { value: 18 },
  uFogFar: { value: 65 },
  uInvert: { value: 0 },
  uSketchOrigin: { value: new THREE.Vector2() },
  uParkShift: { value: new THREE.Vector2() },   // set by main.js when the opening chase hands over
  uSketchAge: { value: 0 },
  uColorize: { value: 0 },
  uSunBallPos: { value: new THREE.Vector3() },
  uSunGlowStrength: { value: 0 },
  uCrowdChaos: { value: 0 },   // 0..1 city crowd pressure (1:08.5 -> 1:28.5)
  uCrowdEndX: { value: 1e5 },  // world x of the stair foot: the crowd noise stops short of the stairs
};

function flatEraMaterial(era, { color = 0xf4f1ea, vividColor = null, map = null, isLine = false, isDark = false } = {}) {
  const c = new THREE.Color(color);
  if (MONO && !isLine && !isDark) {
    const l = c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;
    const paperL = 0.78 + l * 0.2;
    c.setRGB(paperL, paperL * 0.99, paperL * 0.96);
  }
  const vivid = vividColor ? new THREE.Color(vividColor) : c.clone();

  return new THREE.ShaderMaterial({
    defines: { ERA: era },
    uniforms: {
      ...eraUniforms,
      uColor: { value: c },
      uVividColor: { value: vivid },
      uIsLine: { value: isLine ? 1.0 : 0.0 },
      uHasTex: { value: map ? 1.0 : 0.0 },
      uMap: { value: map },
    },
    vertexShader: sceneryFlatVertex,
    fragmentShader: sceneryFlatFragment,
    side: THREE.DoubleSide,
  });
}

const UP = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);

class EraBuilder {
  constructor(era) {
    this.era = era;
    this.group = new THREE.Group();
    this.mats = {};
    this.parts = {};
    this.edgeGeos = [];
    this.stack = [new THREE.Matrix4()];
  }
  mat(key, params) {
    this.mats[key] ||= flatEraMaterial(this.era, params);
    return this.mats[key];
  }
  top() { return this.stack[this.stack.length - 1]; }
  push(x, y, z, ry = 0) {
    this.stack.push(this.top().clone().multiply(new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z)));
  }
  pop() { this.stack.pop(); }

  addMatrix(key, geo, local, outlineAngle = 20) {
    const worldMat = this.top().clone().multiply(local);
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    g.applyMatrix4(worldMat);
    (this.parts[key] ||= []).push(g);

    if (outlineAngle > 0) {
      const edges = new THREE.EdgesGeometry(geo, outlineAngle);
      edges.applyMatrix4(worldMat);
      this.edgeGeos.push(edges);
    }
  }

  add(key, geo, x, y, z, rx = 0, ry = 0, rz = 0, outlineAngle = 20) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz));
    this.addMatrix(key, geo, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, ONE), outlineAngle);
  }
  box(key, w, h, d, x, y, z, ry = 0, outlineAngle = 20) {
    this.add(key, new THREE.BoxGeometry(w, h, d), x, y, z, 0, ry, 0, outlineAngle);
  }
  bar(key, a, b, r, seg = 8, outlineAngle = 28) {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize());
    const mid = a.clone().add(b).multiplyScalar(0.5);
    this.addMatrix(key, new THREE.CylinderGeometry(r, r, len, seg, 1), new THREE.Matrix4().compose(mid, q, ONE), outlineAngle);
  }
  finish() {
    for (const [key, geos] of Object.entries(this.parts)) {
      const merged = mergeGeometries(geos);
      this.mats[key].polygonOffset = true;
      this.mats[key].polygonOffsetFactor = 1;
      this.mats[key].polygonOffsetUnits = 1;
      const mesh = new THREE.Mesh(merged, this.mats[key]);
      mesh.frustumCulled = false;
      this.group.add(mesh);
    }
    if (this.edgeGeos.length > 0) {
      const lineGeo = mergeGeometries(this.edgeGeos);
      const lineMat = flatEraMaterial(this.era, { isLine: true });
      const lines = new THREE.LineSegments(lineGeo, lineMat);
      lines.frustumCulled = false;
      lines.renderOrder = 2;
      this.group.add(lines);
    }
    return this.group;
  }
}

function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const V = (x, y, z) => new THREE.Vector3(x, y, z);

const canopyBase = mergeVertices(new THREE.IcosahedronGeometry(1, 2).deleteAttribute('normal').deleteAttribute('uv'));
function canopy(rnd) {
  const g = canopyBase.clone();
  const p = g.attributes.position;
  const ph = [rnd() * 6, rnd() * 6, rnd() * 6, rnd() * 6];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1
      + 0.14 * Math.sin(x * 3.1 + ph[0]) * Math.sin(y * 2.7 + ph[1]) * Math.sin(z * 3.3 + ph[2])
      + 0.06 * Math.sin(x * 7.3 + y * 5.1 + ph[3]) * Math.sin(z * 6.7 - x * 4.1);
    p.setXYZ(i, x * k, y * k, z * k);
  }
  g.computeVertexNormals();
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(p.count * 2), 2));
  return g;
}

function buildLineArtTree(x, z, rnd, leafLightMat, leafDeepMat, barkMat, lineMat) {
  const treeGroup = new THREE.Group();
  treeGroup.position.set(x, 0, z);

  const sc = 0.85 + rnd() * 0.75;
  const leanX = (rnd() - 0.5) * 0.45 * sc;
  const leanZ = (rnd() - 0.5) * 0.45 * sc;
  const trunkH = 2.6 * sc;

  const barkGeos = [];
  const lightGeos = [];
  const deepGeos = [];
  const edgeGeos = [];

  const addPart = (target, edgeTarget, geo, pos, quat, scaleVec, edgeAngle = 22) => {
    const m = new THREE.Matrix4().compose(pos, quat, scaleVec);
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    g.applyMatrix4(m);
    target.push(g);
    if (edgeAngle > 0) {
      const e = new THREE.EdgesGeometry(geo, edgeAngle);
      e.applyMatrix4(m);
      edgeTarget.push(e);
    }
  };

  const addLimb = (a, b, rBottom, rTop) => {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize());
    const mid = a.clone().add(b).multiplyScalar(0.5);
    addPart(barkGeos, edgeGeos, new THREE.CylinderGeometry(rTop, rBottom, len, 8, 1), mid, q, ONE, 28);
  };

  const top = V(leanX, trunkH, leanZ);
  addLimb(V(0, 0, 0), top, 0.17 * sc, 0.10 * sc);

  const clumps = 5 + Math.floor(rnd() * 3);
  for (let k = 0; k < clumps; k++) {
    const ang = (k / clumps) * Math.PI * 2 + rnd() * 0.8;
    const out = (k === 0 ? 0.0 : 0.85 + rnd() * 0.75) * sc;
    const c = top.clone().add(V(Math.cos(ang) * out, (k === 0 ? 1.25 : 0.45 + rnd() * 0.95) * sc, Math.sin(ang) * out));
    if (k > 0 && k < 5) {
      addLimb(top.clone().lerp(V(0, 0, 0), 0.15), c.clone().lerp(top, 0.35), 0.075 * sc, 0.045 * sc);
    }
    const rr = (k === 0 ? 1.35 : 0.88 + rnd() * 0.45) * sc;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 3, rnd() * 3, 0));
    addPart(rnd() < 0.55 ? lightGeos : deepGeos, edgeGeos, canopy(rnd), c, q, V(rr, rr * 0.84, rr), 24);
  }

  for (const [geos, mat] of [[barkGeos, barkMat], [lightGeos, leafLightMat], [deepGeos, leafDeepMat]]) {
    if (!geos.length) continue;
    const merged = mergeGeometries(geos);
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = 1;
    mat.polygonOffsetUnits = 1;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.frustumCulled = false;
    treeGroup.add(mesh);
  }
  if (edgeGeos.length) {
    const lines = new THREE.LineSegments(mergeGeometries(edgeGeos), lineMat);
    lines.frustumCulled = false;
    lines.renderOrder = 2;
    treeGroup.add(lines);
  }

  return treeGroup;
}

function buildPark(C, parkLampPos, landingPos) {
  const b = new EraBuilder(ERA.PARK);

  b.mat('paper', { color: 0xf4f1ea, vividColor: 0xfaf7ef });
  b.mat('tintA', { color: 0xeae6dc, vividColor: 0xf0ebe0 });
  b.mat('tintB', { color: 0xe3dfd4, vividColor: 0xd8cfc2 });
  b.mat('inkFill', { color: 0x2b2a28, vividColor: 0x2b2a28, isDark: true });

  b.mat('leafLight', { color: 0xf4f1ea, vividColor: 0x8cc97b });
  b.mat('leafDeep',  { color: 0xeae6dc, vividColor: 0x5ea368 });
  b.mat('bark',      { color: 0xe3dfd4, vividColor: 0x8f6749 });
  b.mat('swingBlue', { color: 0xeae6dc, vividColor: 0x5c96c7 });
  b.mat('swingSeat', { color: 0xf4f1ea, vividColor: 0xe65c49 });
  b.mat('slideGold', { color: 0xe3dfd4, vividColor: 0xebb03d });
  b.mat('slideAqua', { color: 0xf4f1ea, vividColor: 0x6ac4c9 });
  b.mat('gymCoral',  { color: 0xf4f1ea, vividColor: 0xe87a43 });
  b.mat('benchWood', { color: 0xeae6dc, vividColor: 0xc99255 });
  b.mat('lampGreen', { color: 0xe3dfd4, vividColor: 0x4b6e58 });
  b.mat('clockHand', { color: 0x2b2a28, vividColor: 0xd94538, isDark: true });

  const lineMat = flatEraMaterial(ERA.PARK, { isLine: true });
  const swings = [];
  const swayTrees = [];

  const populatePark = (origin, seedOffset = 0, isFinal = false) => {
    const r2 = mulberry32(11 + seedOffset);
    b.push(origin.x - (isFinal ? 3.5 : 5.5), 0, origin.z - (isFinal ? 6.2 : 7.5), isFinal ? 0.35 : 0.15);
    for (const sx of [-1.9, 1.9]) {
      b.bar('swingBlue', V(sx, 0, -0.75), V(sx, 2.45, 0), 0.045);
      b.bar('swingBlue', V(sx, 0, 0.75), V(sx, 2.45, 0), 0.045);
    }
    b.bar('swingBlue', V(-2.05, 2.45, 0), V(2.05, 2.45, 0), 0.05);
    const swingTop = b.top().clone();
    b.pop();

    for (const x of [-0.85, 0.85]) {
      const g = new THREE.Group();
      const chainGeo = new THREE.CylinderGeometry(0.008, 0.008, 1.95, 5);
      for (const dx of [-0.22, 0.22]) {
        const c = new THREE.Mesh(chainGeo, b.mats.inkFill);
        c.position.set(dx, -0.975, 0);
        g.add(c);
      }
      const seatGeo = new THREE.BoxGeometry(0.52, 0.04, 0.2);
      const seat = new THREE.Mesh(seatGeo, b.mats.swingSeat);
      seat.position.y = -1.95;
      seat.add(new THREE.LineSegments(new THREE.EdgesGeometry(seatGeo), lineMat));
      g.add(seat);
      g.applyMatrix4(swingTop);
      g.position.add(new THREE.Vector3(x, 2.45, 0).applyQuaternion(new THREE.Quaternion().setFromRotationMatrix(swingTop)));
      g.userData.phase = swings.length * 1.7;
      b.group.add(g);
      swings.push(g);
    }

    b.push(origin.x + (isFinal ? 6.5 : 6.0), 0, origin.z - (isFinal ? 5.5 : 6.5), -0.9);
    for (const [x, z] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) b.bar('slideGold', V(x, 0, z), V(x, 1.6, z), 0.045);
    b.box('slideGold', 1.0, 0.08, 1.0, 0, 1.6, 0);
    for (const x of [-0.32, 0.32]) b.bar('slideGold', V(x, 0, -1.35), V(x, 1.65, -0.45), 0.035);
    for (let i = 1; i < 6; i++) {
      const k = i / 6;
      b.bar('slideGold', V(-0.32, 1.65 * k, -1.35 + 0.9 * k), V(0.32, 1.65 * k, -1.35 + 0.9 * k), 0.022);
    }
    const chuteLen = Math.hypot(2.75, 1.35);
    b.add('slideAqua', new THREE.BoxGeometry(0.62, 0.04, chuteLen), 0, 0.925, 1.825, Math.atan2(1.35, 2.75));
    for (const x of [-0.33, 0.33]) b.add('slideGold', new THREE.BoxGeometry(0.04, 0.16, chuteLen), x, 1.0, 1.825, Math.atan2(1.35, 2.75));
    for (const x of [-0.45, 0.45]) b.bar('slideGold', V(x, 1.6, -0.45), V(x, 2.3, -0.45), 0.03);
    b.bar('slideGold', V(-0.45, 2.3, -0.45), V(0.45, 2.3, -0.45), 0.03);
    b.pop();

    b.push(origin.x + 2.5, 0, origin.z + (isFinal ? 6.8 : -11.5), 0.3);
    const s = 0.8;
    for (let i = 0; i <= 3; i++) for (let k = 0; k <= 3; k++) {
      b.bar('gymCoral', V(i * s - 1.2, 0, k * s - 1.2), V(i * s - 1.2, 1.6, k * s - 1.2), 0.022, 6);
      for (const y of [0.8, 1.6]) {
        if (i < 3) b.bar('gymCoral', V(i * s - 1.2, y, k * s - 1.2), V((i + 1) * s - 1.2, y, k * s - 1.2), 0.022, 6);
        if (k < 3) b.bar('gymCoral', V(i * s - 1.2, y, k * s - 1.2), V(i * s - 1.2, y, (k + 1) * s - 1.2), 0.022, 6);
      }
    }
    b.pop();

    for (const [x, z, ry] of [[origin.x - 1.5, origin.z + 5.2, Math.PI], [origin.x + 8.5, origin.z + 2.5, -Math.PI / 2]]) {
      b.push(x, 0, z, ry);
      for (const dz of [-0.12, 0, 0.12]) b.box('benchWood', 1.7, 0.035, 0.1, 0, 0.45, dz);
      for (const y of [0.66, 0.8]) b.box('benchWood', 1.7, 0.09, 0.03, 0, y, -0.2);
      for (const x2 of [-0.7, 0.7]) { b.box('lampGreen', 0.05, 0.45, 0.4, x2, 0.225, 0); b.box('lampGreen', 0.05, 0.4, 0.05, x2, 0.62, -0.21); }
      b.pop();
    }

    const lamps = isFinal
      ? [[origin.x - 2.0, origin.z + 12.5], [origin.x + 5.5, origin.z - 7.5], [origin.x + 8.5, origin.z + 5.5]]
      : [[parkLampPos.x, parkLampPos.z], [origin.x - 7.5, origin.z - 12], [origin.x + 8, origin.z - 14], [origin.x - 2, origin.z + 9]];
    for (const [x, z] of lamps) {
      b.bar('lampGreen', V(x, 0, z), V(x, 3.4, z), 0.045);
      b.box('lampGreen', 0.34, 0.12, 0.34, x, 3.46, z);
      b.box('slideGold', 0.26, 0.05, 0.26, x, 3.38, z);
    }

    {
      const x = origin.x + (isFinal ? 4.2 : -2.6), z = origin.z - 9.5;
      b.bar('lampGreen', V(x, 0, z), V(x, 3.0, z), 0.055);
      b.add('paper', new THREE.CylinderGeometry(0.42, 0.42, 0.12, 24), x, 3.3, z, Math.PI / 2);
      const face = (ang, len, w) => b.add('clockHand', new THREE.BoxGeometry(w, len, 0.015), x + Math.sin(ang) * len / 2, 3.3 + Math.cos(ang) * len / 2, z + 0.07, 0, 0, -ang, 0);
      face((5 / 12) * Math.PI * 2, 0.22, 0.035);
      face(-0.06, 0.34, 0.025);
    }

    const keepClear = [
      [origin.x - 4.5, origin.z - 6.8],
      [origin.x + 6.5, origin.z - 6.0],
      [origin.x + 2.5, origin.z + 6.8],
      [origin.x + 4.2, origin.z - 9.5],
      [origin.x, origin.z],
      [origin.x - 4.0, origin.z],
      [origin.x - 7.5, origin.z],
    ];
    const clear = (x, z, d) => !keepClear.some(([kx, kz]) => Math.hypot(x - kx, z - kz) < d);
    const placedCoords = [];
    let placed = 0;
    const targetCount = isFinal ? 30 : 24;
    for (let n = 0; n < 360 && placed < targetCount; n++) {
      const a = r2() * Math.PI * 2;
      // final park: keep the ring the closing camera orbits through (R up to 10.5 + canopy) clear
      const rad = (isFinal ? 14.0 : 10.5) + r2() * (isFinal ? 14 : 17);
      const x = origin.x + Math.cos(a) * rad, z = origin.z + Math.sin(a) * rad;
      if (!clear(x, z, 3.8)) continue;
      if (placedCoords.some(([px, pz]) => Math.hypot(x - px, z - pz) < 3.6)) continue;
      placedCoords.push([x, z]);

      const treeMesh = buildLineArtTree(x, z, r2, b.mats.leafLight, b.mats.leafDeep, b.mats.bark, lineMat);
      b.group.add(treeMesh);
      swayTrees.push({ mesh: treeMesh, phase: r2() * 6.28 });
      placed++;
    }
  };

  populatePark(C, 0, false);
  populatePark(V(landingPos.x, 0, landingPos.y), 99, true);

  return { group: b.finish(), swings, swayTrees };
}

/* -------------------------------------------------------------------------
 * School gym — oriented along +X so the ball bounces down the court and
 * exits directly onto the rural station platform at X1 = 30.54m.
 * ------------------------------------------------------------------------- */
function buildGym(C) {
  const b = new EraBuilder(ERA.GYM);
  b.mat('paper', { color: 0xf4f1ea });
  b.mat('tintA', { color: 0xebe7de });
  b.mat('tintB', { color: 0xe2ddd2 });
  b.mat('inkFill', { color: 0x2b2a28, isDark: true });

  const X0 = C.x - 7.5, X1 = C.x + 30.54, Z = 11, H = 9;
  const lenX = X1 - X0, midX = (X0 + X1) * 0.5;

  for (const sz of [-1, 1]) {
    b.box('tintA', lenX, 2.2, 0.3, midX, 1.1, C.z + sz * Z);
    b.box('paper', lenX, H - 2.2, 0.3, midX, 2.2 + (H - 2.2) / 2, C.z + sz * (Z + 0.02));
    for (let i = 0; i < 9; i++) {
      const xc = X0 + 2.5 + i * 3.8;
      const pz = C.z + sz * (Z - 0.17);
      b.add('paper', new THREE.PlaneGeometry(2.7, 3.0), xc, 6.0, pz, 0, sz < 0 ? 0 : Math.PI, 0);
      b.box('tintB', 2.8, 0.08, 0.06, xc, 6.0, pz - sz * 0.02);
      b.box('tintB', 0.08, 3.1, 0.06, xc, 6.0, pz - sz * 0.02);
      b.box('tintB', 2.9, 0.12, 0.08, xc, 4.45, pz - sz * 0.03);
    }
    b.box('tintB', lenX, 0.08, 0.08, midX, 3.2, C.z + sz * (Z - 0.4));
  }

  b.box('paper', 0.3, H, 2 * Z + 0.6, X0, H / 2, C.z);

  // Front exit wall at X1 with wide doorway leading straight onto the station platform
  b.box('paper', 0.3, H, Z - 2.4, X1, H / 2, C.z - (2.4 + (Z - 2.4) / 2));
  b.box('paper', 0.3, H, Z - 2.4, X1, H / 2, C.z + (2.4 + (Z - 2.4) / 2));
  b.box('paper', 0.3, H - 3.4, 4.8, X1, 3.4 + (H - 3.4) / 2, C.z);
  b.box('tintB', 0.36, 0.16, 5.0, X1, 3.45, C.z);

  b.box('tintA', lenX + 0.6, 0.3, 2 * Z + 0.6, midX, H + 0.15, C.z);
  for (let x = X0 + 3; x < X1; x += 4.5) {
    b.box('tintB', 0.18, 0.5, 2 * Z, x, H - 0.4, C.z);
    b.box('paper', 0.4, 0.12, 0.9, x, H - 0.75, C.z - 5);
    b.box('paper', 0.4, 0.12, 0.9, x, H - 0.75, C.z + 5);
  }

  for (const [xb, xh, s] of [[X0 + 1.2, X0 + 1.575, -1], [X1 - 2.2, X1 - 2.575, 1]]) {
    b.box('paper', 0.05, 1.05, 1.8, xb, 3.65, C.z);
    for (const [d, h, y] of [[0.59, 0.04, 3.28 + 0.15], [0.59, 0.04, 3.28 + 0.6]]) b.box('inkFill', 0.02, h, d, xb - s * 0.03, y, C.z, 0, 0);
    for (const dz of [-0.285, 0.285]) b.box('inkFill', 0.02, 0.45, 0.04, xb - s * 0.03, 3.65, C.z + dz, 0, 0);
    b.add('tintB', new THREE.TorusGeometry(0.225, 0.011, 6, 24), xh, 3.28, C.z, Math.PI / 2);
    b.box('tintB', 0.16, 0.03, 0.1, xb - s * 0.09, 3.28, C.z);
    b.bar('tintB', V(xb + s * 0.1, 4.18, C.z), V(xb + s * 0.1, H, C.z), 0.065);
  }

  b.box('tintB', 0.2, 1.5, 3.6, X0 + 0.25, 6.8, C.z);
  for (const dz of [-1.1, -0.65, 0.65, 1.1]) b.box('paper', 0.02, 0.62, 0.32, X0 + 0.36, 6.85, C.z + dz);
  b.add('paper', new THREE.CylinderGeometry(0.45, 0.45, 0.08, 24), X0 + 0.25, 8.1, C.z, 0, 0, Math.PI / 2);

  return { group: b.finish() };
}

/* -------------------------------------------------------------------------
 * City — straight avenue continuing along +X, ending at the Monumental
 * Overpass Grand Staircase (16 ascending -> summit -> 22 descending).
 * Beyond the foot of the descending stairs is blank storybook paper where
 * the ink pen draws the park upon landing!
 * ------------------------------------------------------------------------- */
function windowLineTexture(seed) {
  const rnd = mulberry32(seed);
  const c = Object.assign(document.createElement('canvas'), { width: 512, height: 512 });
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 512, 512);

  g.strokeStyle = '#33312e';
  g.lineWidth = 2;
  for (let row = 0; row < 16; row++) {
    g.beginPath();
    g.moveTo(0, row * 32 + 30);
    g.lineTo(512, row * 32 + 30);
    g.stroke();

    for (let col = 0; col < 16; col++) {
      const x = col * 32 + 4, y = row * 32 + 6;
      if (rnd() < 0.22) {
        g.fillStyle = '#e7e3da';
        g.fillRect(x, y, 24, 18);
      }
      g.strokeRect(x, y, 24, 18);
      if (rnd() < 0.25) {
        g.beginPath();
        g.moveTo(x, y + 6);
        g.lineTo(x + 24, y + 6);
        g.stroke();
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

function buildCity(stationFrame) {
  const b = new EraBuilder(ERA.CITY);
  const rnd = mulberry32(23);
  const texes = [windowLineTexture(1), windowLineTexture(2), windowLineTexture(3)];
  texes.forEach((map, i) => b.mat(`tower${i}`, { color: 0xf4f1ea, map }));
  b.mat('paper', { color: 0xf4f1ea });
  b.mat('tintA', { color: 0xebe7de });
  b.mat('tintB', { color: 0xe0dcd2 });
  b.mat('inkFill', { color: 0x2b2a28, isDark: true });

  const origin = stationFrame.end;
  const dir = stationFrame.dir;
  const stairFootX = stationFrame.stairFootCityX;
  const ascendRun = stationFrame.ascendRun;
  const summitRun = stationFrame.summitRun;
  const summitH = stationFrame.summitHeight;
  const descendRun = stationFrame.descendRun;

  b.push(origin.x, 0, origin.y, Math.atan2(-dir.y, dir.x));

  const isCrossStreet = (x) => (x > 9 && x < 19);

  for (let x = -8; x <= stairFootX + 2; x += 10.5) {
    if (isCrossStreet(x)) continue;

    for (const row of [0, 1]) {
      const w = 7.2 + rnd() * 2.2;
      const d = 7.5 + rnd() * 3.5;
      const h = (row === 0 ? 11 : 18) + rnd() * 22;
      const bz = -2.6 - d / 2 - row * 12;
      const bx = x + (rnd() - 0.5) * 1.0;
      const geo = new THREE.BoxGeometry(w, h, d);
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        const face = Math.floor(i / 4);
        if (face === 2 || face === 3) { uv.setXY(i, 0.01, 0.01); continue; }
        const width = face < 2 ? d : w;
        uv.setXY(i, uv.getX(i) * width / 16, uv.getY(i) * h / 56);
      }
      b.add(`tower${Math.floor(rnd() * 3)}`, geo, bx, h / 2, bz);
      if (h > 28) b.bar('tintB', V(bx, h, bz), V(bx, h + 3.2, bz), 0.07, 6);
    }

    for (const row of [0, 1]) {
      const w = 7.8 + rnd() * 2.6;
      const d = 8.0 + rnd() * 4.0;
      const h = (row === 0 ? 14 : 22) + rnd() * 26;
      const bz = 15.8 + d / 2 + row * 13;
      const bx = x + (rnd() - 0.5) * 1.2;
      const geo = new THREE.BoxGeometry(w, h, d);
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        const face = Math.floor(i / 4);
        if (face === 2 || face === 3) { uv.setXY(i, 0.01, 0.01); continue; }
        const width = face < 2 ? d : w;
        uv.setXY(i, uv.getX(i) * width / 16, uv.getY(i) * h / 56);
      }
      b.add(`tower${Math.floor(rnd() * 3)}`, geo, bx, h / 2, bz);
      if (h > 32) b.bar('tintB', V(bx, h, bz), V(bx, h + 3.6, bz), 0.08, 6);
    }
  }

  for (let x = -4; x <= stairFootX - 3; x += 11) {
    if (isCrossStreet(x)) continue;
    b.bar('tintB', V(x + 5, 0, 11.85), V(x + 5, 6.2, 11.85), 0.07);
    b.box('tintB', 0.08, 0.08, 1.5, x + 5, 6.2, 11.15);
    b.box('paper', 0.28, 0.1, 0.55, x + 5, 6.14, 10.55);

    for (const bx of [x + 1.4, x + 4.6]) {
      b.bar('tintB', V(bx, 0, 1.55), V(bx, 0.42, 1.55), 0.035, 6);
    }
  }

  {
    const cx = 14;
    for (const sx of [-4.2, 4.2]) {
      const px = cx + sx;
      b.bar('tintB', V(px, 0, 11.8), V(px, 5.0, 11.8), 0.085);
      b.box('tintB', 0.09, 0.09, 2.8, px, 4.9, 10.4);
      b.box('paper', 0.28, 0.36, 1.1, px, 4.9, 9.1);
      b.box(sx < 0 ? 'paper' : 'inkFill', 0.05, 0.22, 0.22, px - Math.sign(sx) * 0.15, 4.9, 8.8);
    }
  }

  for (const vx of [4.2, 5.4, 23.0]) {
    b.push(vx, 0, -1.75, 0);
    b.box('tintA', 1.0, 1.83, 0.75, 0, 0.915, 0);
    b.box('paper', 0.86, 1.05, 0.02, 0, 1.25, 0.38);
    b.pop();
  }

  // Monumental Overpass Grand Staircase (16 ascending -> summit -> 22 descending)
  {
    const stairW = 6.2;
    const zCenter = 0.0;

    const upSteps = 16;
    const upRun = ascendRun / upSteps;
    for (let i = 0; i < upSteps; i++) {
      const sx = stairFootX + (i + 0.5) * upRun;
      const h = ((i + 1) / upSteps) * summitH;
      b.box(i % 2 === 0 ? 'paper' : 'tintA', upRun + 0.03, h, stairW, sx, h / 2, zCenter);
    }

    const sumCenter = stairFootX + ascendRun + summitRun * 0.5;
    b.box('paper', summitRun + 0.06, summitH, stairW, sumCenter, summitH / 2, zCenter);

    const dnSteps = 22;
    const dnRun = descendRun / dnSteps;
    const dnStart = stairFootX + ascendRun + summitRun;
    for (let i = 0; i < dnSteps; i++) {
      const sx = dnStart + (i + 0.5) * dnRun;
      const h = ((dnSteps - i) / dnSteps) * summitH;
      b.box(i % 2 === 0 ? 'tintA' : 'paper', dnRun + 0.03, h, stairW, sx, h / 2, zCenter);
    }

    const upSlopeAng = Math.atan2(summitH, ascendRun);
    const upSlopeLen = Math.hypot(ascendRun, summitH);
    const dnSlopeAng = Math.atan2(summitH, descendRun);
    const dnSlopeLen = Math.hypot(descendRun, summitH);

    for (const sz of [zCenter - stairW / 2 - 0.28, zCenter + stairW / 2 + 0.28]) {
      b.add('tintB', new THREE.BoxGeometry(upSlopeLen + 0.4, 0.45, 0.42),
        stairFootX + ascendRun * 0.5, summitH * 0.5 + 0.22, sz, 0, 0, upSlopeAng);
      for (const px of [stairFootX + ascendRun, dnStart]) {
        b.box('tintA', 0.55, summitH + 0.9, 0.55, px, (summitH + 0.9) / 2, sz);
        b.box('paper', 0.68, 0.14, 0.68, px, summitH + 0.97, sz);
      }
      b.add('tintB', new THREE.BoxGeometry(dnSlopeLen + 0.4, 0.45, 0.42),
        dnStart + descendRun * 0.5, summitH * 0.5 + 0.22, sz, 0, 0, -dnSlopeAng);
    }
  }

  b.pop();
  const group = b.finish();

  // The crowd as masses of noise: outline-less clouds of flickering ink static that drift along the
  // avenue and swing across the ball's line. main.js pushes the ball away when one touches it.
  // Visible only while uCrowdChaos > 0.
  const crowdGroup = new THREE.Group();
  const BLOBS = 40;
  const crowdMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 }, uInk: { value: INK_COLOR.clone() } },
    vertexShader: /* glsl */ `
      attribute vec2 aBlob;   // radius, seed
      varying vec2 vUv;
      varying float vSeed;
      void main() {
        vUv = position.xy * 2.0;   // -1..1 across the quad
        vSeed = aBlob.y;
        // a camera-facing quad around the blob's centre
        vec4 c = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        c.xy += position.xy * aBlob.x * 2.6;
        gl_Position = projectionMatrix * c;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uInk;
      varying vec2 vUv;
      varying float vSeed;
      float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float noise(vec3 x) {
        vec3 i = floor(x), f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
                   mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
      }
      float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; } return s; }
      void main() {
        float r = length(vUv);
        float t = uTime * 1.3 + vSeed * 17.0;
        // ragged body with no outline: its edge is eaten away by slowly churning noise
        float n = fbm(vec3(vUv * 1.8, t * 0.6));
        float body = 1.0 - smoothstep(0.2, 0.95, r + (n - 0.5) * 0.85);
        if (body < 0.01) discard;
        // inside: clumps of static that flicker in and out
        float d = fbm(vec3(vUv * 6.0 + vSeed * 3.0, t * 1.7));
        float grain = hash(vec3(floor(gl_FragCoord.xy * 0.5), floor(uTime * 20.0) + vSeed * 50.0));
        float a = step(grain, body * smoothstep(0.3, 0.7, d) * 1.15) * body * uOpacity;
        if (a < 0.01) discard;
        gl_FragColor = vec4(uInk, a * 0.8);
      }`,
    transparent: true,
    depthWrite: false,
  });
  const blobGeo = new THREE.PlaneGeometry(1, 1);
  const blobAttr = new THREE.InstancedBufferAttribute(new Float32Array(BLOBS * 2), 2);
  blobGeo.setAttribute('aBlob', blobAttr);
  const crowdMesh = new THREE.InstancedMesh(blobGeo, crowdMat, BLOBS);
  crowdMesh.frustumCulled = false;
  crowdGroup.add(crowdMesh);
  const crowdAgents = [];
  for (let i = 0; i < BLOBS; i++) {
    const r = 0.35 + rnd() * 0.4;
    // a little over half of them swing right across the ball's line; the rest keep to the sides
    const crosser = rnd() < 0.55;
    blobAttr.setXY(i, r, rnd());
    crowdAgents.push({
      baseX: origin.x - 4 + rnd() * (stairFootX + 2),
      laneZ: origin.y + (crosser ? 0 : (rnd() < 0.5 ? -1 : 1) * (1.3 + rnd() * 2.0)),
      swingZ: crosser ? 0.6 + rnd() * 1.6 : 0.25 + rnd() * 0.3,
      swingF: 0.3 + rnd() * 0.5,
      height: r * 0.7 + rnd() * 0.6,
      speedX: (rnd() < 0.65 ? -1 : 1) * (1.2 + rnd() * 2.0),
      phase: rnd() * Math.PI * 2,
      r,
      x: 0, y: 0, z: 0, vx: 0, on: false,   // world position, read by main.js for the pushes
    });
  }
  crowdGroup.visible = false;
  group.add(crowdGroup);

  return {
    group, crowdGroup, crowdAgents, crowdMesh, crowdMat,
    cityStartX: origin.x - 4, stairFootWorldX: origin.x + stairFootX - 1.2,
  };
}

/* -------------------------------------------------------------------------
 * Rural station
 * ------------------------------------------------------------------------- */
function buildStation(F) {
  const b = new EraBuilder(ERA.STATION);
  const rnd = mulberry32(41);
  b.mat('paper', { color: 0xf4f1ea });
  b.mat('tintA', { color: 0xebe7de });
  b.mat('tintB', { color: 0xe0dcd2 });
  b.mat('inkFill', { color: 0x2b2a28, isDark: true });

  b.push(F.mid.x, 0, F.mid.y, Math.atan2(-F.dir.y, F.dir.x));

  b.box('tintA', 90, 0.9, 3.5, 0, -0.65, -0.85);
  b.box('paper', 90, 0.2, 0.14, 0, -0.103, 0.93);

  b.box('paper', 400, 0.1, 4.4, 0, -1.15, 3.1, 0, 0);
  for (let x = -70; x <= 70; x += 0.62) b.box('tintB', 0.2, 0.14, 2.0, x, -1.03, 2.65);
  for (const z of [2.65 - 0.5335, 2.65 + 0.5335]) b.box('paper', 140, 0.15, 0.065, 0, -0.885, z);
  b.box('tintA', 400, 1.1, 0.4, 0, -0.55, 5.5);

  for (let x = -44; x <= 44; x += 2) b.box('tintB', 0.08, 1.05, 0.08, x, 0.525, -2.5);
  for (const y of [0.45, 0.95]) b.box('tintB', 88, 0.07, 0.03, 0, y, -2.47);

  {
    const x0 = 1.5;
    b.box('paper', 6, 2.3, 0.08, x0, 1.15, -2.38);
    for (let k = 0; k < 24; k++) b.box('tintB', 0.03, 2.3, 0.02, x0 - 2.88 + k * 0.25, 1.15, -2.33);
    for (const sx of [-1, 1]) b.box('paper', 0.08, 2.3, 1.1, x0 + sx * 2.96, 1.15, -1.87);
    b.add('tintB', new THREE.BoxGeometry(6.4, 0.07, 1.75), x0, 2.42, -1.75, -0.1);
    b.box('tintA', 4.6, 0.05, 0.38, x0, 0.45, -2.12);
    b.box('tintA', 4.6, 0.25, 0.03, x0, 0.75, -2.3);
    for (const dx of [-2, 0, 2]) b.box('tintB', 0.05, 0.45, 0.3, x0 + dx, 0.225, -2.12);
  }

  for (const x of [-9, -0.5, 10.5, 19]) {
    b.bar('tintB', V(x, 0, -2.2), V(x, 3.1, -2.2), 0.04);
    b.box('tintB', 0.05, 0.05, 0.7, x, 3.1, -1.9);
    b.box('paper', 0.9, 0.06, 0.1, x, 3.02, -1.6);
  }
  for (const x0 of [-5, 15]) {
    b.box('tintB', 1.5, 0.05, 0.06, x0, 0.38, -2.0);
    for (const dx of [-0.5, 0, 0.5]) {
      b.box('paper', 0.42, 0.05, 0.4, x0 + dx, 0.43, -2.0);
      b.box('paper', 0.42, 0.35, 0.04, x0 + dx, 0.65, -2.2);
    }
    for (const dx of [-0.65, 0.65]) b.box('tintB', 0.05, 0.4, 0.3, x0 + dx, 0.2, -2.0);
  }
  b.add('tintA', new THREE.CylinderGeometry(0.22, 0.2, 0.7, 16), 2.6, 0.35, -2.15);

  const poleZ = -14;
  for (let x = -150; x <= 150; x += 30) {
    b.bar('tintB', V(x, 0, poleZ), V(x, 9, poleZ), 0.13);
    b.box('tintB', 0.1, 0.1, 1.6, x, 8.5, poleZ);
  }
  for (let x = -150; x < 150; x += 30) {
    for (const dz of [-0.65, 0, 0.65]) {
      let prev = V(x, 8.58, poleZ + dz);
      for (let k = 1; k <= 8; k++) {
        const u = k / 8;
        const p = V(x + 30 * u, 8.58 - 3.2 * u * (1 - u), poleZ + dz);
        b.bar('inkFill', prev, p, 0.015, 4, 0);
        prev = p;
      }
    }
  }

  for (const [x, z, ry] of [[-38, -42, 0.2], [-12, -62, -0.1], [26, -48, 0.35], [55, -72, 0.1], [-72, -86, 0.3], [92, -56, -0.2]]) {
    b.push(x, 0, z, ry);
    b.box('paper', 7, 3.2, 5.5, 0, 1.6, 0);
    for (const s of [-1, 1]) b.add('tintB', new THREE.BoxGeometry(7.6, 0.18, 3.4), 0, 4.1, s * 1.45, s * 0.55);
    for (let k = 0; k < 4; k++) {
      const tx = (rnd() - 0.5) * 14, tz = -5 - rnd() * 5, rr = 1.4 + rnd() * 1.2;
      b.bar('tintB', V(tx, 0, tz), V(tx, 2.6, tz), 0.15, 6);
      b.addMatrix(k % 2 ? 'paper' : 'tintA', canopy(rnd),
        new THREE.Matrix4().compose(V(tx, 2.6 + rr * 0.6, tz), new THREE.Quaternion(), V(rr, rr * 0.9, rr)), 24);
    }
    b.pop();
  }

  for (const [x, z, sx, sy, sz] of [[-150, -150, 90, 36, 45], [-40, -185, 110, 50, 55], [85, -165, 95, 42, 50],
    [200, -195, 120, 46, 60], [20, -125, 60, 20, 30], [-105, -118, 70, 24, 35], [140, -120, 60, 22, 30]]) {
    b.addMatrix('tintA', canopy(rnd), new THREE.Matrix4().compose(V(x, -sy * 0.25, z), new THREE.Quaternion(), V(sx, sy, sz)), 0);
  }

  b.pop();
  return { group: b.finish() };
}

/* -------------------------------------------------------------------------
 * Lighting / paper presets along the song
 * ------------------------------------------------------------------------- */
const preset = (o) => ({
  skyTop: new THREE.Color(o.skyTop), skyHorizon: new THREE.Color(o.skyHorizon),
  sunColor: new THREE.Color(0xfff5e8), sunIntensity: 1.8,
  sunDir: new THREE.Vector3(-0.4, 0.85, 0.35).normalize(), sunGlow: 0,
  hemiSky: new THREE.Color(0xffffff), hemiGround: new THREE.Color(0xd8d2c7), hemiIntensity: 1.1,
  fogColor: new THREE.Color(o.fogColor), fogNear: o.fogNear, fogFar: o.fogFar,
  exposure: 1.0, bloomStrength: o.bloom[0], bloomThreshold: o.bloom[1],
  lamp: 0, ballEnv: o.ballEnv, invert: o.invert,
});

export const ENV = {
  dusk: preset({
    skyTop: 0xf4f1ea, skyHorizon: 0xf4f1ea, fogColor: 0xf4f1ea, fogNear: 18, fogFar: 62,
    bloom: [0.08, 1.2], ballEnv: 0.55, invert: 0,
  }),
  park: preset({
    skyTop: 0xf4f1ea, skyHorizon: 0xf4f1ea, fogColor: 0xf4f1ea, fogNear: 20, fogFar: 68,
    bloom: [0.08, 1.2], ballEnv: 0.65, invert: 0,
  }),
  gym: preset({
    skyTop: 0xf4f1ea, skyHorizon: 0xf4f1ea, fogColor: 0xf4f1ea, fogNear: 22, fogFar: 75,
    bloom: [0.08, 1.2], ballEnv: 0.6, invert: 0,
  }),
  station: preset({
    skyTop: 0xf4f1ea, skyHorizon: 0xf4f1ea, fogColor: 0xf4f1ea, fogNear: 28, fogFar: 220,
    bloom: [0.08, 1.2], ballEnv: 0.65, invert: 0,
  }),
  city: preset({
    skyTop: 0xf4f1ea, skyHorizon: 0xf4f1ea, fogColor: 0xf4f1ea, fogNear: 26, fogFar: 140,
    bloom: [0.1, 1.1], ballEnv: 0.65, invert: 0,
  }),
  sunlitPark: preset({
    skyTop: 0x8cc6eb, skyHorizon: 0xfff3d9, fogColor: 0xfcf4e3, fogNear: 30, fogFar: 105,
    bloom: [0.14, 1.1], ballEnv: 0.85, invert: 0,
  }),
};

function lerpEnv(out, a, b, k) {
  for (const key of Object.keys(a)) {
    const va = a[key], vb = b[key];
    if (va.isColor) out[key].copy(va).lerp(vb, k);
    else if (va.isVector3) out[key].copy(va).lerp(vb, k).normalize();
    else out[key] = va + (vb - va) * k;
  }
  return out;
}

const smooth = (v) => { v = Math.min(1, Math.max(0, v)); return v * v * (3 - 2 * v); };

export function createWorld({ scene, renderer, ground, config, station: stationFrame }) {
  const E = config.eras;
  const TL = config.timeline;
  MONO = !!config.monochrome;

  const C = new THREE.Vector3(E.center[0], 0, E.center[1]);
  const parkLampPos = new THREE.Vector3(C.x - 1.9, 3.3, C.z - 2.6);

  const park = buildPark(C, parkLampPos, stationFrame.landingWorld);
  const gym = buildGym(C);
  const station = buildStation(stationFrame);
  const city = buildCity(stationFrame);
  const groups = [park.group, gym.group, station.group, city.group];
  groups.forEach((g) => scene.add(g));

  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(400, 32, 16),
    new THREE.ShaderMaterial({
      uniforms: {
        uTop: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() },
        uSunColor: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3() }, uSunGlow: { value: 0 },
      },
      vertexShader: skyVertex, fragmentShader: skyFragment,
      side: THREE.BackSide, depthWrite: false, fog: false,
    }));
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  scene.add(sky);

  scene.fog = new THREE.Fog(PAPER_COLOR.getHex(), 18, 65);
  const hemi = new THREE.HemisphereLight(0xffffff, 0xd8d2c7, 1.15);
  const sun = new THREE.DirectionalLight(0xfff5e8, 1.8);
  scene.add(hemi, sun, sun.target);

  const gu = ground.uniforms;
  gu.uCourt.value.set(C.x, C.z);
  gu.uCityOrigin.value.set(stationFrame.end.x, stationFrame.end.y);
  gu.uCityEnd.value = stationFrame.cityEndLocalX;
  gu.uParkLamp.value.set(parkLampPos.x, parkLampPos.y, parkLampPos.z, 0);
  gu.uStation.value.set(stationFrame.mid.x, stationFrame.mid.y, stationFrame.dir.x, stationFrame.dir.y);

  eraUniforms.uSketchOrigin.value.copy(stationFrame.landingWorld);
  eraUniforms.uCrowdEndX.value = city.stairFootWorldX;

  const env = lerpEnv(preset({
    skyTop: 0, skyHorizon: 0, fogColor: 0, fogNear: 0, fogFar: 1, bloom: [0, 0], ballEnv: 0, invert: 0,
  }), ENV.dusk, ENV.dusk, 0);

  const keys = () => [
    [0, ENV.dusk], [3, ENV.park],
    [E.schoolAt, ENV.park], [E.schoolAt + 4, ENV.gym],
    [E.stationAt, ENV.gym], [E.stationAt + E.stationSweep * 0.6, ENV.station],
    [E.cityAt, ENV.station], [E.cityAt + 4.5, ENV.city],
    [TL.sunLaunchAt + 0.5, ENV.city], [TL.sunPeakAt + 1.2, ENV.sunlitPark],
    [TL.musicEnd + 7, ENV.sunlitPark],
  ];

  function envAt(t, mode, outroK, hasCompletedLoop, reentryColorFade) {
    if (mode === 'outro' || hasCompletedLoop) {
      return lerpEnv(env, ENV.sunlitPark, ENV.sunlitPark, 0);
    }
    if (mode === 'idle') return lerpEnv(env, ENV.dusk, ENV.dusk, 0);
    if (reentryColorFade > 0.001) {
      return lerpEnv(env, ENV.dusk, ENV.sunlitPark, smooth(reentryColorFade));
    }
    const k = keys();
    if (t <= k[0][0]) return lerpEnv(env, k[0][1], k[0][1], 0);
    for (let i = 0; i < k.length - 1; i++) {
      if (t < k[i + 1][0]) return lerpEnv(env, k[i][1], k[i + 1][1], smooth((t - k[i][0]) / (k[i + 1][0] - k[i][0])));
    }
    return lerpEnv(env, k[k.length - 1][1], k[k.length - 1][1], 0);
  }

  function eraRanges(t, mode, outroK, hasCompletedLoop, origins) {
    const R = (p) => { p = Math.min(1, Math.max(0, p)); return E.reach * (0.12 * p + 0.88 * p * p) + E.farReach * p ** 6; };
    const set = (o, ...ranges) => {
      eraUniforms.uEraOrigin.value.set(o.x, o.y);
      eraUniforms.uEraSoft.value = 0;
      ranges.forEach((r, i) => eraUniforms.uEraRange.value[i].set(r[0], r[1]));
    };
    const H = HIDDEN, F = FULL;
    const sweep = (o, from, p, soft = 0, burst = 0) => {
      const r = R(p) - soft * 0.5 + burst, ranges = [H, H, H, H];
      ranges[from] = [r, 1e5];
      ranges[from + 1] = [-1e5, r];
      set(o, ...ranges);
      eraUniforms.uEraSoft.value = soft;
    };

    if (mode === 'outro' || hasCompletedLoop) {
      eraUniforms.uSketchAge.value = 12.0;
      eraUniforms.uColorize.value = 1.0;
      eraUniforms.uSunGlowStrength.value = 0.25;
      return set(origins.landing, F, H, H, F);
    }

    if (mode === 'idle') {
      eraUniforms.uSketchAge.value = 0;
      eraUniforms.uColorize.value = 0;
      eraUniforms.uSunGlowStrength.value = 0;
      return set(origins.school, F, H, H, H);
    }

    eraUniforms.uSketchAge.value = t >= TL.p5 ? (t - TL.p5) : 0;
    // colour spreads from the sun-ball's flash at the top of its arc
    eraUniforms.uColorize.value = t >= TL.sunPeakAt - 0.4
      ? smooth((t - (TL.sunPeakAt - 0.4)) / 3.8)
      : 0;
    eraUniforms.uSunGlowStrength.value = t >= TL.sunLaunchAt
      ? smooth((t - TL.sunLaunchAt) / 1.8)
      : 0;

    if (t < E.schoolAt) return set(origins.school, F, H, H, H);
    if (t < E.schoolAt + E.schoolSweep) return sweep(origins.school, 0, (t - E.schoolAt) / E.schoolSweep);
    if (t < E.stationAt) return set(origins.station, H, F, H, H);
    if (t < E.stationAt + E.stationSweep) return sweep(origins.station, 1, (t - E.stationAt) / E.stationSweep, E.stationSoft);
    if (t < E.cityAt) return set(origins.city, H, H, F, H);
    if (t < E.cityAt + E.citySweep) {
      return sweep(origins.city, 2, (t - E.cityAt) / E.citySweep, 0, E.cityBurst * (1 - Math.exp(-(t - E.cityAt) * 3)));
    }
    if (t < TL.p5) return set(origins.landing, H, H, H, F);
    set(origins.landing, F, H, H, F);
  }

  function memoryWaves(t, mode) {
    const list = [];
    if (mode === 'playing' && t >= TL.p5 && t < TL.sunPeakAt + 2.0) {
      const interval = (60 / config.bpm) * E.waveEveryBeats;
      const fade = 1 - smooth((t - TL.sunPeakAt) / 2.0);
      for (let k = 0; ; k++) {
        const te = TL.p5 + k * interval;
        if (te > t || te > TL.musicEnd) break;
        const r = (t - te) * E.waveSpeed;
        if (r > E.waveReach) continue;
        list.push([r, 0, (1 - r / E.waveReach) * fade * 0.45]);
      }
    }
    const recent = list.slice(-8);
    eraUniforms.uWaveCount.value = recent.length;
    recent.forEach((w, i) => eraUniforms.uWaves.value[i].set(...w));
    return recent;
  }

  function applyEnv(e, camera, crowdChaos = 0) {
    sky.position.copy(camera.position);
    const su = sky.material.uniforms;
    su.uTop.value.copy(e.skyTop);
    su.uHorizon.value.copy(e.skyHorizon);
    su.uSunColor.value.copy(e.sunColor);
    su.uSunDir.value.copy(e.sunDir);
    su.uSunGlow.value = e.sunGlow;

    scene.fog.color.copy(e.fogColor);
    // the city crowd closes the fog in around the ball
    const near = e.fogNear - crowdChaos * 11.0;
    const far = e.fogFar - crowdChaos * 72.0;
    scene.fog.near = near;
    scene.fog.far = far;

    sun.position.copy(camera.position).addScaledVector(e.sunDir, 50);
    sun.target.position.copy(camera.position);
    renderer.toneMappingExposure = e.exposure;

    eraUniforms.uFogColor.value.copy(e.fogColor);
    eraUniforms.uFogNear.value = near;
    eraUniforms.uFogFar.value = far;
    eraUniforms.uInvert.value = e.invert;

    gu.uFogColor.value.copy(e.fogColor);
    gu.uFogNear.value = near;
    gu.uFogFar.value = far;
    gu.uInvert.value = e.invert;
  }

  return {
    center: C,
    crowd: city.crowdAgents,   // noise masses with their current world positions (for the ball's pushes)
    update(dt, { t, mode, outroK, hasCompletedLoop, reentryColorFade = 0, crowdChaos = 0, origins, camera, now, ballPos }) {
      eraUniforms.uCrowdChaos.value = crowdChaos;
      eraUniforms.uTime.value = now; // Drives wave oscillation in sceneryFlatVertex
      if (ballPos) eraUniforms.uSunBallPos.value.copy(ballPos);
      const e = envAt(t, mode, outroK, hasCompletedLoop, reentryColorFade);
      applyEnv(e, camera, crowdChaos);

      // masses of noise drifting along the avenue and across the ball's line
      city.crowdGroup.visible = crowdChaos > 0.01;
      const m4 = new THREE.Matrix4();
      const span = city.stairFootWorldX - city.cityStartX;
      for (let i = 0; i < city.crowdAgents.length; i++) {
        const a = city.crowdAgents[i];
        a.on = city.crowdGroup.visible;
        if (!a.on) continue;
        let x = a.baseX + a.speedX * now;
        x = city.cityStartX + ((((x - city.cityStartX) % span) + span) % span);
        a.x = x;
        a.z = a.laneZ + Math.sin(now * a.swingF + a.phase) * a.swingZ;
        a.y = a.height + Math.sin(now * 2.3 + a.phase) * 0.06;
        a.vx = a.speedX;
        city.crowdMesh.setMatrixAt(i, m4.makeTranslation(a.x, a.y, a.z));
      }
      if (city.crowdGroup.visible) {
        city.crowdMesh.instanceMatrix.needsUpdate = true;
        city.crowdMat.uniforms.uTime.value = now;
        city.crowdMat.uniforms.uOpacity.value = Math.min(1, crowdChaos * 1.1);
      }
      eraRanges(t, mode, outroK, hasCompletedLoop, origins);
      const waves = memoryWaves(t, mode);
      groups.forEach((g, i) => {
        const r = eraUniforms.uEraRange.value[i];
        g.visible = r.y > r.x || waves.some((w) => w[1] === i);
      });
      park.swings.forEach((s) => { s.rotation.x = Math.sin(now * 1.1 + s.userData.phase) * 0.07; });
      park.swayTrees.forEach((tr) => { tr.mesh.rotation.z = Math.sin(now * 1.15 + tr.phase) * 0.022; });
      return e;
    },
  };
}