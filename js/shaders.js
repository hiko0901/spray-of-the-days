export const eraChunk = /* glsl */ `
  uniform vec2 uEraOrigin;
  uniform vec2 uEraRange[4];
  uniform float uEraSoft;
  uniform vec3 uWaves[8];
  uniform int  uWaveCount;
  uniform vec3 uEraGlow;
  uniform vec2 uSketchOrigin;
  uniform float uSketchAge;
  uniform vec2 uParkShift;   // the opening park is moved so the ball's resting spot becomes the court centre
  uniform float uColorize;
  uniform vec3 uSunBallPos;
  uniform float uSunGlowStrength;

  float eHash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float eNoise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(eHash(i), eHash(i + vec3(1, 0, 0)), f.x), mix(eHash(i + vec3(0, 1, 0)), eHash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(eHash(i + vec3(0, 0, 1)), eHash(i + vec3(1, 0, 1)), f.x), mix(eHash(i + vec3(0, 1, 1)), eHash(i + vec3(1, 1, 1)), f.x), f.y),
      f.z);
  }
  float eraDist(vec3 wp) {
    return length(wp.xz - uEraOrigin) + (eNoise(wp * 1.1) - 0.5) * 2.0 + wp.y * 0.1;
  }
  float eraWaveDist(vec3 wp) {
    return length(wp.xz - uEraOrigin) + (eNoise(vec3(wp.x, 0.0, wp.z) * 0.45) - 0.5) * 0.9;
  }
  float eraCover(float d, float edge) {
    return uEraSoft > 0.0 ? smoothstep(edge - uEraSoft * 0.5, edge + uEraSoft * 0.5, d) : step(edge, d);
  }
  float eraNoise(vec3 wp) {
    if (uEraSoft <= 0.0) return 0.5;
    float n = eNoise(wp * 3.1) * 0.5 + eNoise(wp * 9.7 + 17.0) * 0.32 + eHash(floor(wp * 55.0)) * 0.18;
    return clamp((n - 0.5) * 2.2 + 0.5, 0.02, 0.98);
  }
  float eraShare(int era, float d) {
    vec2 r = uEraRange[era];
    return eraCover(d, r.x) * (1.0 - eraCover(d, r.y));
  }
  float eraVisible(int era, float d, float n) {
    vec2 r = uEraRange[era];
    return step(n, eraCover(d, r.x) - 1e-4) * step(eraCover(d, r.y), n);
  }
  float eraInkBorder(int era, float d) {
    if (uEraSoft > 0.0) return 0.0;
    vec2 r = uEraRange[era];
    float b1 = 1.0 - smoothstep(0.0, 0.18, abs(d - r.x));
    float b2 = 1.0 - smoothstep(0.0, 0.18, abs(d - r.y));
    return max(b1, b2);
  }
  float eraGhost(int era, float d) {
    float g = 0.0;
    for (int i = 0; i < 8; i++) {
      if (i >= uWaveCount) break;
      vec3 w = uWaves[i];
      if (abs(w.y - float(era)) > 0.5) continue;
      g = max(g, (1.0 - smoothstep(0.0, 1.1, abs(d - w.x))) * w.z);
    }
    return g;
  }
`;

export const groundShared = (maxDrops, maxRipples) => /* glsl */ `
  #define MAX_DROPS ${maxDrops}
  #define MAX_RIPPLES ${maxRipples}

  uniform float uTime;
  uniform float uLiquid;
  uniform float uGravity;
  uniform float uDamp;
  uniform float uDropSigma;
  uniform float uRippleSpeed;
  uniform float uClimax;
  uniform float uClimaxAge;
  uniform float uClimaxRadius;
  uniform float uCrowdChaos;
  uniform float uCrowdEndX;
  uniform vec3  uOrigin;
  uniform vec3  uCamPos;
  uniform int   uDropCount;
  uniform vec4  uDrops[MAX_DROPS];
  uniform int   uRippleCount;
  uniform vec4  uRipples[MAX_RIPPLES];
  uniform sampler2D uSpectrum;

  float dropHeight(float A, float age) {
    float v0 = sqrt(2.0 * uGravity * A);
    float T = 2.0 * v0 / uGravity;
    if (age < T) return v0 * age - 0.5 * uGravity * age * age;
    float k = age - T;
    return -A * 0.22 * exp(-k * 6.0) * sin(k * 18.0);
  }

  float nearFade(vec2 p) {
    vec2 d = abs(p - uCamPos.xz);
    return 1.0 - smoothstep(12.0, 17.0, max(d.x, d.y));
  }

  float climaxWave(vec2 p, out float frontMask, out float crest, out float spec) {
    vec2 q = p - uOrigin.xz;
    vec2 warp = vec2(
      sin(p.y * 0.65 + uTime * 0.8) * 0.95 + cos((p.x - p.y) * 0.42 - uTime * 0.5) * 0.75,
      cos(p.x * 0.58 - uTime * 0.7) * 0.95 + sin((p.x + p.y) * 0.47 + uTime * 0.6) * 0.75
    );
    vec2 qw = (q + warp) * vec2(0.84, 1.08);
    float dist = length(qw);
    float f = clamp(dist / uClimaxRadius, 0.0, 1.0);
    spec = texture2D(uSpectrum, vec2(f, 0.5)).r;

    float frontR = uClimaxAge * 7.5 + 1.5;
    frontMask = (1.0 - smoothstep(frontR - 2.5, frontR + 1.8, dist)) * (1.0 - smoothstep(uClimaxRadius * 0.75, uClimaxRadius, dist));

    float phase = dist * 2.4 - uTime * 2.3 + sin(atan(qw.y, qw.x) * 3.0 + dist * 0.35) * 0.8;
    float wave = sin(phase) * 0.65 + sin(phase * 1.9 + 1.1) * 0.35;
    crest = smoothstep(0.68, 0.95, wave) * frontMask;
    return wave * frontMask * (0.35 + 0.65 * spec);
  }

  float heightAt(vec2 p) {
    float near = nearFade(p);
    if (near <= 0.0) return 0.0;
    float h = uLiquid * (
        0.07  * sin(p.x * 0.55 + uTime * 0.9) * cos(p.y * 0.48 - uTime * 0.7)
      + 0.04  * sin((p.x + p.y) * 1.15 - uTime * 1.3)
      + 0.025 * sin(p.x * 2.1 - p.y * 1.7 + uTime * 1.9));

    // crossing footsteps of the city crowd ruffle the street (mirrored in groundHeightAt)
    if (uCrowdChaos > 0.001 && p.x < uCrowdEndX) {
      float n1 = sin(p.x * 4.3 + uTime * 9.5) * cos(p.y * 3.9 - uTime * 8.1);
      float n2 = sin((p.x - p.y) * 6.7 - uTime * 12.3);
      h += (n1 * 0.03 + n2 * 0.02) * uCrowdChaos * (1.0 - smoothstep(uCrowdEndX - 2.0, uCrowdEndX, p.x));
    }

    for (int i = 0; i < MAX_DROPS; i++) {
      if (i >= uDropCount) break;
      vec4 d = uDrops[i];
      float hh = dropHeight(d.z, d.w);
      float lift = clamp(hh / d.z, 0.0, 1.0);
      float s = uDropSigma * mix(1.0, 0.75, lift);
      vec2 dp = p - d.xy;
      h += hh * exp(-dot(dp, dp) / (2.0 * s * s));
    }

    for (int i = 0; i < MAX_RIPPLES; i++) {
      if (i >= uRippleCount) break;
      vec4 r = uRipples[i];
      float R = r.w * uRippleSpeed;
      float x = length(p - r.xy) - R;
      float env = exp(-x * x * 1.2) * exp(-r.w * uDamp) / (1.0 + R * 0.35);
      h += r.z * env * cos(x * 4.5);
    }

    if (uClimax > 0.0005) {
      float frontMask, crest, spec;
      float w = climaxWave(p, frontMask, crest, spec);
      h += uClimax * w * 0.32;
    }
    return h * near;
  }
`;

export const groundVertex = (maxDrops, maxRipples) => /* glsl */ `
  ${groundShared(maxDrops, maxRipples)}
  varying vec3 vWorld;
  varying vec3 vNormalW;
  varying float vH;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    float e = 0.06;
    float h  = heightAt(wp.xz);
    float hx = heightAt(wp.xz + vec2(e, 0.0));
    float hz = heightAt(wp.xz + vec2(0.0, e));
    vNormalW = normalize(vec3(h - hx, e, h - hz));
    wp.y += h;
    vH = h;
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const groundFragment = (maxDrops, maxRipples, maxFeet) => /* glsl */ `
  ${groundShared(maxDrops, maxRipples)}
  ${eraChunk}
  #define MAX_FEET ${maxFeet}
  uniform int   uFootCount;
  uniform vec4  uFoot[MAX_FEET];
  uniform vec4  uFootK[MAX_FEET];
  uniform vec3  uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform vec4  uBall;
  uniform float uContactGlow;
  uniform vec3  uAccent;
  uniform vec3  uSunDir;
  uniform vec3  uSunColor;
  uniform vec3  uHemiSky;
  uniform vec3  uHemiGround;
  uniform vec2  uCourt;
  uniform vec2  uCityOrigin;
  uniform float uCityEnd;
  uniform vec4  uLamps[6];
  uniform vec4  uParkLamp;
  uniform vec4  uStation;
  uniform vec3  uPaperColor;
  uniform vec3  uInkColor;
  uniform float uInvert;
  varying vec3 vWorld;
  varying vec3 vNormalW;
  varying float vH;

  float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float line(float d, float w) { float fw = fwidth(d) + 1e-4; return 1.0 - smoothstep(w - fw, w + fw, d); }
  float isoLine(float d, float px) { float r = abs(d) / max(fwidth(d), 1e-5); return 1.0 - smoothstep(px - 0.75, px + 0.75, r); }
  // era hand-over border at a constant on-screen width (the noisy era distance can flatten out,
  // and a fixed width in distance units then smears into a grey patch)
  float eraBorderInk(int era, float d) {
    if (uEraSoft > 0.0) return 0.0;
    vec2 r = uEraRange[era];
    float fw = max(fwidth(d), 1e-4);
    return max(isoLine(d - r.x, 1.6), isoLine(d - r.y, 1.6)) * (1.0 - smoothstep(0.4, 0.8, fw));
  }
  float sdBox(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
  float detail(float freq) { return 1.0 - smoothstep(0.15, 0.6, fwidth(vWorld.x * freq) + fwidth(vWorld.z * freq)); }

  vec3 drawPark(vec2 p, vec3 paper, vec3 ink) {
    bool isFinal = p.x > 35.0;
    if (!isFinal) p -= uParkShift;
    vec2 center = isFinal ? uSketchOrigin : (uCourt + vec2(0.0, -3.5));

    float sketchMask = 1.0;
    if (isFinal) {
      if (uSketchAge <= 0.001) return paper;
      float skR = uSketchAge * 7.5 + 1.5;
      sketchMask = 1.0 - smoothstep(skR - 1.4, skR + 0.3, length(p - center));
      if (sketchMask <= 0.001) return paper;
    }

    vec2 q = p - center;
    float distFromCenter = length(q);
    vec3 c = paper;

    if (isFinal && uColorize > 0.001) {
      float colorRadius = uColorize * 46.0;
      float sunWave = 1.0 - smoothstep(colorRadius - 5.0, colorRadius + 1.5, distFromCenter);
      float colorMask = clamp(uColorize * sunWave, 0.0, 1.0);

      vec3 sandyPath = vec3(0.95, 0.89, 0.77);
      vec3 meadowGreen = vec3(0.76, 0.88, 0.66);
      vec3 outerMeadow = vec3(0.67, 0.83, 0.59);
      float inPath = 1.0 - smoothstep(3.8, 5.2, distFromCenter);
      float midRing = 1.0 - smoothstep(10.0, 15.0, distFromCenter);
      vec3 vividGround = mix(outerMeadow, meadowGreen, midRing);
      vividGround = mix(vividGround, sandyPath, inPath);

      float sunBeam = exp(-dot(p - uSunBallPos.xz, p - uSunBallPos.xz) / 65.0) * uSunGlowStrength;
      vividGround += vec3(0.08, 0.06, 0.02) * sunBeam;

      c = mix(c, vividGround, colorMask);
    }

    float ring = line(abs(distFromCenter - 10.5), 0.026);
    float innerRing = line(abs(distFromCenter - 4.2), 0.02);
    c = mix(c, ink, max(ring * 0.55, innerRing * 0.4) * sketchMask);

    vec2 cell = floor(p * 1.4);
    vec2 f = fract(p * 1.4) - 0.5;
    float rnd = h2(cell);
    if (rnd > 0.72) {
      vec2 off = (vec2(h2(cell + 3.1), h2(cell + 7.4)) - 0.5) * 0.55;
      float d = length(f - off);
      float dotMask = (1.0 - smoothstep(0.02, 0.045, d)) * detail(1.4);
      vec3 tuftCol = isFinal && uColorize > 0.1 ? mix(ink, vec3(0.28, 0.52, 0.28), uColorize) : ink;
      c = mix(c, tuftCol, dotMask * 0.38 * sketchMask);
    }
    return c;
  }

  vec3 drawGym(vec2 p, vec3 paper, vec3 ink) {
    vec2 q = p - uCourt;
    vec3 c = mix(paper, paper * 0.97, 0.5);
    float pw = 0.28;
    float fz = fract(p.y / pw);
    float plank = line(min(fz, 1.0 - fz) * pw, 0.005) * detail(1.0 / pw);
    c = mix(c, ink, plank * 0.16);

    vec2 qc = vec2(q.y, q.x - 11.5);
    float W = 0.032;
    float m = line(abs(sdBox(qc, vec2(7.5, 16.5))), W);
    m = max(m, line(abs(qc.y), W) * step(abs(qc.x), 7.5));
    m = max(m, line(abs(length(qc) - 1.8), W));
    for (int i = 0; i < 2; i++) {
      float s = i == 0 ? 1.0 : -1.0;
      vec2 hq = qc - vec2(0.0, s * 14.925);
      m = max(m, line(abs(length(hq) - 6.75), W) * step(abs(hq.x), 6.6) * step(s * hq.y, -1.0));
      m = max(m, line(abs(abs(qc.x) - 6.6), W) * step(-1.42, s * hq.y) * step(s * hq.y, 1.575));
      float key = sdBox(qc - vec2(0.0, s * 13.6), vec2(2.45, 2.9));
      m = max(m, line(abs(key), W));
      m = max(m, line(abs(length(qc - vec2(0.0, s * 10.7)) - 1.8), W));
    }
    float vb = max(line(abs(sdBox(qc, vec2(4.5, 9.0))), W * 0.75), line(abs(abs(qc.y) - 3.0), W * 0.75) * step(abs(qc.x), 4.5));
    c = mix(c, ink, vb * 0.35);
    c = mix(c, ink, m * 0.85);
    return c;
  }

  vec2 stationLocal(vec2 p) {
    vec2 q = p - uStation.xy;
    return vec2(dot(q, uStation.zw), dot(q, vec2(-uStation.w, uStation.z)));
  }
  float stationTrack(vec2 p) { float z = stationLocal(p).y; return step(1.0, z) * step(z, 5.3); }

  vec3 drawStation(vec2 p, vec3 paper, vec3 ink) {
    vec2 l = stationLocal(p);
    vec3 c = paper;
    if (l.y > -2.6 && l.y < 1.0 && abs(l.x) < 45.0) {
      float joint = line(abs(fract(l.x / 1.8 + 0.5) - 0.5) * 1.8, 0.008) * detail(0.6);
      c = mix(c, ink, joint * 0.25);
      float edgeLine = max(line(abs(l.y - 0.96), 0.02), line(abs(l.y - 0.62), 0.012));
      c = mix(c, ink, edgeLine * 0.8);

      vec3 yellow = mix(vec3(0.96, 0.76, 0.16), vec3(0.85, 0.85, 0.85), uInvert);
      vec2 cell = vec2(l.x, l.y + 0.15) / 0.3;
      float dots = 1.0 - smoothstep(0.16, 0.26, length(fract(cell * 5.0) - 0.5));
      float inStrip = step(abs(l.y), 0.15);
      c = mix(c, yellow, inStrip * 0.9);
      c = mix(c, ink, inStrip * dots * detail(17.0) * 0.28);
      c = mix(c, ink, line(abs(l.y) - 0.15, 0.012) * step(abs(l.x), 45.0) * 0.7);
      c = mix(c, yellow, step(abs(l.y + 0.21), 0.02));
      return c;
    }
    if (l.y >= 1.0 && l.y <= 5.3) {
      float hatch = line(abs(fract((l.x + l.y) * 2.5) - 0.5) * 0.4, 0.012) * detail(2.5);
      return mix(paper * 0.94, ink, hatch * 0.25);
    }
    if (l.y < -5.0) {
      vec2 pad = fract(vec2(l.x / 22.0, (l.y + 5.0) / 16.0));
      float ridge = max(line(min(pad.x, 1.0 - pad.x) * 22.0, 0.06), line(min(pad.y, 1.0 - pad.y) * 16.0, 0.06));
      float rows = line(abs(fract(l.y * 1.2) - 0.5) / 1.2, 0.015) * detail(1.2);
      c = mix(c, ink, rows * 0.14);
      c = mix(c, ink, ridge * 0.55);
    }
    return c;
  }

  // city crowd: flickering streaks and static on the street up to the stair foot
  vec3 crowdStatic(vec3 c, vec2 p, vec2 l, vec3 ink) {
    if (uCrowdChaos <= 0.001 || p.x > uCrowdEndX) return c;
    float streak = sin(l.x * 16.0 + uTime * 22.0 + sin(l.y * 9.0) * 2.5);
    float staticNoise = h2(floor(l * 9.0 + vec2(uTime * 15.0, -uTime * 11.0)));
    // fade the static out with distance, where its 11 cm cells would alias into grey
    float chaosLines = smoothstep(0.72, 0.96, streak) * 0.28 * detail(2.5) + step(0.82, staticNoise) * 0.24 * detail(9.0);
    return mix(c, ink, chaosLines * uCrowdChaos);
  }
  vec3 drawCity(vec2 p, vec3 paper, vec3 ink) {
    vec2 q = p - uCityOrigin;
    vec2 dir = uStation.zw;
    vec2 norm = vec2(-dir.y, dir.x);
    vec2 l = vec2(dot(q, dir), dot(q, norm));

    if (l.x > uCityEnd) {
      float border = line(abs(l.x - uCityEnd), 0.035);
      return mix(paper, ink, border * 0.85);
    }

    float crossGap = step(10.0, l.x) * step(l.x, 18.0);
    float onSidewalk = (step(-2.2, l.y) * step(l.y, 1.6) + step(11.6, l.y) * step(l.y, 15.4)) * (1.0 - crossGap);

    if (onSidewalk > 0.5) {
      vec2 g = fract(l / 1.2);
      float grid = max(line(min(g.x, 1.0 - g.x) * 1.2, 0.012), line(min(g.y, 1.0 - g.y) * 1.2, 0.012)) * detail(0.85);
      vec3 c = mix(paper * 0.96, ink, grid * 0.25);
      float curb = max(line(abs(l.y - 1.6), 0.03), line(abs(l.y - 11.6), 0.03));
      curb = max(curb, line(abs(l.y - 1.44), 0.012));
      curb = max(curb, line(abs(l.x - 10.0), 0.025) * step(-2.2, l.y) * step(l.y, 1.6));
      curb = max(curb, line(abs(l.x - 18.0), 0.025) * step(-2.2, l.y) * step(l.y, 1.6));
      return crowdStatic(mix(c, ink, curb * 0.85), p, l, ink);
    }

    vec3 c = paper;

    float inPathCross = step(10.4, l.x) * step(l.x, 17.6) * step(-1.5, l.y) * step(l.y, 1.3);
    float barX = abs(fract((l.x - 10.4) * 1.25) - 0.5);
    float fwx = fwidth(l.x * 1.25);
    float zebraFill1 = smoothstep(0.0, fwx * 2.0, 0.27 - barX) * inPathCross;
    float zebraEdge1 = line(abs(barX - 0.27), 0.025) * inPathCross;

    float inRoadCross = step(10.5, l.x) * step(l.x, 13.3) * step(1.9, l.y) * step(l.y, 11.3);
    float barY = abs(fract((l.y - 1.9) * 1.25) - 0.5);
    float fwy = fwidth(l.y * 1.25);
    float zebraFill2 = smoothstep(0.0, fwy * 2.0, 0.27 - barY) * inRoadCross;
    float zebraEdge2 = line(abs(barY - 0.27), 0.025) * inRoadCross;

    float zebraFill = max(zebraFill1, zebraFill2);
    float zebraEdge = max(zebraEdge1, zebraEdge2);
    c = mix(c, mix(paper * 0.92, ink, 0.08), zebraFill);
    c = mix(c, ink, zebraEdge * 0.72);

    float centerDash = line(abs(l.y - 6.6), 0.03) * step(fract(l.x / 4.0), 0.55) * (1.0 - crossGap);
    float laneEdge = max(line(abs(l.y - 1.85), 0.02), line(abs(l.y - 11.35), 0.02)) * (1.0 - crossGap);
    float stopLine = line(abs(l.x - 9.4), 0.045) * step(1.8, l.y) * step(l.y, 6.5);
    stopLine = max(stopLine, line(abs(l.x - 18.6), 0.045) * step(6.7, l.y) * step(l.y, 11.4));

    c = mix(c, ink, max(max(centerDash, laneEdge), stopLine) * 0.75);
    return crowdStatic(c, p, l, ink);
  }

  vec3 floorFor(int era, vec2 p, vec3 paper, vec3 ink) {
    if (era == 0) return drawPark(p, paper, ink);
    if (era == 1) return drawGym(p, paper, ink);
    if (era == 2) return drawStation(p, paper, ink);
    if (era == 3) return drawCity(p, paper, ink);
    return paper;
  }

  float smin(float a, float b, float k) {
    float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
    return mix(b, a, h) - k * h * (1.0 - h);
  }
  float sdEllipse(vec2 p, vec2 r) { return (length(p / r) - 1.0) * min(r.x, r.y); }
  float soleSDF(vec2 q) {
    float fore = sdEllipse(q - vec2(-0.004, 0.058), vec2(0.049, 0.082));
    float heel = sdEllipse(q - vec2(0.004, -0.086), vec2(0.038, 0.054));
    float d = smin(fore, heel, 0.045);
    return max(d, -(length(q - vec2(-0.074, -0.016)) - 0.034));
  }
  float footprints(vec2 p, out float glow) {
    float m = 0.0;
    glow = 0.0;
    float px = fwidth(p.x) + fwidth(p.y) + 1e-4;
    for (int i = 0; i < MAX_FEET; i++) {
      if (i >= uFootCount) break;
      vec4 f = uFoot[i];
      vec2 d = p - f.xy;
      if (dot(d, d) > 0.04) continue;
      vec4 k = uFootK[i];
      vec2 q = vec2(dot(d, vec2(f.w, -f.z)) * k.x, dot(d, f.zw)) / k.w;
      float sd = soleSDF(q);
      float aa = px * 0.6 / k.w;
      float outline = 1.0 - smoothstep(0.0, aa + 0.005, abs(sd));
      float inside = 1.0 - smoothstep(-aa, aa, sd);
      float pr = max(outline, inside * 0.25);
      m = max(m, pr * k.y);
      glow = max(glow, inside * k.z);
    }
    return m;
  }

  void main() {
    vec2 p = vWorld.xz;

    vec3 paper = mix(uPaperColor, vec3(0.04, 0.04, 0.05), uInvert);
    vec3 ink   = mix(uInkColor,   vec3(0.92, 0.92, 0.94), uInvert);

    float d = eraDist(vec3(p.x, 0.0, p.y));
    float dw = eraWaveDist(vec3(p.x, 0.0, p.y));
    float n = eraNoise(vec3(p.x, 0.0, p.y));

    int era = -1, eraB = -1;
    float wA = 0.0, wB = 0.0;
    for (int e = 3; e >= 0; e--) {
      float s = eraShare(e, d);
      if (s <= 0.001) continue;
      if (era < 0) { era = e; wA = s; }
      else if (eraB < 0) { eraB = e; wB = s; }
    }

    if (stationTrack(p) > 0.5 && eraShare(2, d) > mix(0.2, 0.8, n)) discard;

    vec3 col = floorFor(era, p, paper, ink);
    if (eraB >= 0) {
      if (era == 3 && eraB == 0 && p.x > 35.0) {
        vec3 cityC = drawCity(p, paper, ink);
        vec3 parkC = drawPark(p, paper, ink);
        col = min(cityC, parkC);
      } else {
        col = (col * wA + floorFor(eraB, p, paper, ink) * wB) / (wA + wB);
      }
    }

    // Ink contour lines for water ripples and droplet rings, at a constant on-screen width
    // (a fixed width in height units turns into wide grey patches wherever the surface is
    //  flat around that height)
    float hc = vH * 16.0;
    float hw = max(fwidth(hc), 1e-4);
    float hd = min(fract(hc), 1.0 - fract(hc));
    float ringInk = 1.0 - smoothstep(hw * 0.6, hw * 1.6, hd);
    ringInk *= smoothstep(0.03, 0.07, abs(vH)) * (1.0 - smoothstep(0.35, 0.7, hw));
    // in the climax the waves are drawn per pixel below; vH is interpolated over coarse far cells there and zigzags
    ringInk *= 1.0 - clamp(uClimax * 2.0, 0.0, 1.0);
    col = mix(col, ink, ringInk * 0.6);

    if (uFootCount > 0 && eraShare(1, d) > 0.01) {
      float footGlow = 0.0;
      float fp = footprints(p, footGlow);
      col = mix(col, ink, fp * eraShare(1, d) * 0.85);
    }

    if (era >= 0 && !(era == 3 && eraB == 0)) {
      col = mix(col, ink, eraBorderInk(era, d) * 0.75);
    }

    float g = 0.0;
    int ge = -1;
    for (int i = 0; i < 8; i++) {
      if (i >= uWaveCount) break;
      vec3 w = uWaves[i];
      float band = (1.0 - smoothstep(0.0, 0.9, abs(dw - w.x))) * w.z;
      if (band > g) { g = band; ge = int(w.y + 0.5); }
    }
    if (g > 0.01) {
      vec3 mem = floorFor(ge, p, paper, ink);
      col = mix(col, mem, g * 0.55);
      float crest = 1.0 - smoothstep(0.0, 0.12, abs(g - 0.55));
      col = mix(col, ink, crest * 0.45);
    }

    float bh = max(uBall.y - uBall.w, 0.0);
    vec2 bq = p - uBall.xz;
    float sr = uBall.w * (0.95 + bh * 0.22);
    float shadowMask = 1.0 - smoothstep(sr * 0.72, sr * 1.05, length(bq));
    float shadowAlpha = (0.32 / (1.0 + bh * 1.4)) * shadowMask * step(0.001, uBall.w);   // no ball, no shadow
    col = mix(col, ink, shadowAlpha);

    if (uClimax > 0.0005) {
      float frontMask, crest, sp;
      float w = climaxWave(p, frontMask, crest, sp);
      float rippleLine = isoLine(w - 0.26, 1.3) * frontMask;
      rippleLine = max(rippleLine, isoLine(w + 0.22, 1.0) * frontMask * 0.7);
      col = mix(col, ink, clamp(rippleLine * (0.45 + 0.4 * sp) * uClimax, 0.0, 0.78));
    }

    vec2 cq = p - uBall.xz;
    col += uAccent * exp(-dot(cq, cq) / 0.18) * uContactGlow * step(0.001, uBall.w);

    float dist = length(vWorld - uCamPos);
    col = mix(col, uFogColor, smoothstep(uFogNear, uFogFar, dist));
    gl_FragColor = vec4(col, 1.0);
  }
`;

export const skyVertex = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = p.xyww;
  }
`;

export const skyFragment = /* glsl */ `
  uniform vec3 uTop;
  uniform vec3 uHorizon;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform float uSunGlow;
  varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    vec3 col = mix(uHorizon, uTop, smoothstep(0.0, 0.85, clamp(d.y, 0.0, 1.0)) * 0.55);
    gl_FragColor = vec4(col, 1.0);
  }
`;

export const sceneryFlatVertex = /* glsl */ `
  ${eraChunk}
  uniform float uTime;
  varying vec3 vEraPos;
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying float vMemShake;
  uniform float uCrowdChaos;
  uniform float uCrowdEndX;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vMemShake = 0.0;
    // the opening park (not the final one past x = 35) rides along with the ball's resting spot
    if (ERA == 0 && wp.x <= 35.0) wp.xz += uParkShift;

    // the city itself jitters while the crowd presses in (the staircase stays still)
    if (ERA == 3 && uCrowdChaos > 0.001 && wp.x < uCrowdEndX - 0.5) {
      float hFactor = clamp(wp.y * 0.14, 0.05, 1.8);
      float jitterX = sin(wp.y * 3.2 + uTime * 15.0 + wp.z * 0.9) * 0.55
                    + cos(wp.x * 2.1 - uTime * 19.0) * 0.35;
      float jitterZ = cos(wp.y * 2.9 - uTime * 14.0 + wp.x * 0.8) * 0.55
                    + sin(wp.z * 2.4 + uTime * 17.5) * 0.35;
      wp.x += jitterX * 0.22 * uCrowdChaos * hFactor;
      wp.z += jitterZ * 0.22 * uCrowdChaos * hFactor;
    }

    if (ERA == 0 && wp.x > 35.0 && uSketchAge > 0.001) {
      float dSk = length(wp.xz - uSketchOrigin);
      float skStart = max(0.0, (dSk - 2.2) / 7.5);
      float skT = max(0.0, uSketchAge - skStart);

      // Vibrates strongly right after the ripple passes, then settles to 0 (solid) over ~4.8s
      float settle = 1.0 - smoothstep(1.1, 4.8, skT);
      vMemShake = settle;

      if (settle > 0.001) {
        float heightFactor = clamp(wp.y * 0.48, 0.12, 1.45);
        float phase = dSk * 2.1 - uTime * 7.5 + wp.y * 1.9;
        float waveX = sin(phase) * 0.65 + cos(wp.z * 1.8 + uTime * 9.2) * 0.35;
        float waveZ = cos(phase * 1.15 + 0.9) * 0.65 + sin(wp.x * 1.7 - uTime * 8.4) * 0.35;
        float waveY = sin(phase * 1.4 + 0.4);

        wp.x += waveX * 0.24 * settle * heightFactor;
        wp.z += waveZ * 0.24 * settle * heightFactor;
        wp.y += waveY * 0.14 * settle * heightFactor;
      }
    }

    vEraPos = wp.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const sceneryFlatFragment = /* glsl */ `
  ${eraChunk}
  uniform vec3 uColor;
  uniform vec3 uVividColor;
  uniform vec3 uInkColor;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uInvert;
  uniform float uIsLine;
  uniform float uHasTex;
  uniform sampler2D uMap;
  varying vec3 vEraPos;
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying float vMemShake;
  uniform float uTime;
  uniform float uCrowdChaos;

  void main() {
    float eraD = eraDist(vEraPos);
    float eraN = eraNoise(vEraPos);
    float eraVis = eraVisible(ERA, eraD, eraN);
    if (ERA == 2 && vEraPos.y < -0.02) eraVis = step(0.001, eraShare(ERA, eraD));
    float eraGh = eraGhost(ERA, eraWaveDist(vEraPos));
    if (eraVis < 0.5 && eraGh < 0.03) discard;

    float crestShimmer = 0.0;
    if (ERA == 0 && vEraPos.x > 35.0) {
      if (uSketchAge <= 0.001) discard;
      float dSk = length(vEraPos.xz - uSketchOrigin);
      float skStart = max(0.0, (dSk - 2.2) / 7.5);
      float skT = uSketchAge - skStart;
      if (skT <= 0.0) discard;

      float waveFront = skT * 6.8 + sin(vEraPos.x * 1.4 + vEraPos.z * 1.4) * 0.35 * vMemShake;
      float band = 1.0 - smoothstep(waveFront - 0.55, waveFront + 0.45, vEraPos.y);
      float grain = eNoise(vEraPos * 3.8) * 0.6 + eHash(floor(vEraPos * 42.0)) * 0.4;
      if (band < grain * (0.45 + 0.55 * vMemShake)) discard;

      crestShimmer = (1.0 - smoothstep(0.0, 0.55, abs(vEraPos.y - waveFront))) * vMemShake;
    }

    vec3 base = uColor;
    if (ERA == 0 && vEraPos.x > 35.0 && uColorize > 0.001) {
      float dSun = length(vEraPos.xz - uSunBallPos.xz);
      float sunReach = uColorize * 48.0;
      float sunWave = 1.0 - smoothstep(sunReach - 5.5, sunReach + 1.5, dSun);
      float colorMask = clamp(uColorize * sunWave, 0.0, 1.0);
      base = mix(uColor, uVividColor, colorMask);
    }

    if (uHasTex > 0.5) {
      vec3 tex = texture2D(uMap, vUv).rgb;
      base *= tex;
    }

    vec3 col = mix(base, vec3(1.0) - base, uInvert);
    if (uIsLine > 0.5) {
      col = mix(uInkColor, vec3(0.92, 0.92, 0.94), uInvert);
      col = mix(col, uFogColor, vMemShake * 0.22);
    } else {
      vec3 N = normalize(vNormalW);
      float planeTint = dot(N, vec3(0.35, 0.85, 0.38)) * 0.5 + 0.5;
      col *= mix(0.94, 1.02, planeTint);

      // scan-line interference and noisy hatching across the city walls under crowd pressure
      if (ERA == 3 && uCrowdChaos > 0.001) {
        float scan = sin(vEraPos.y * 14.0 - uTime * 26.0 + sin(vEraPos.x * 2.5) * 3.0);
        float hatchNoise = eHash(floor(vEraPos * 6.5 + vec3(uTime * 18.0)));
        float wallNoise = smoothstep(0.75, 0.98, scan) * 0.24 + step(0.84, hatchNoise) * 0.2;
        col = mix(col, uInkColor, wallNoise * uCrowdChaos);
      }

      if (ERA == 0 && vEraPos.x > 35.0 && uSunGlowStrength > 0.001) {
        vec3 toSun = normalize(uSunBallPos - vEraPos);
        float sunDot = max(dot(N, toSun), 0.0);
        float rim = pow(1.0 - abs(dot(N, normalize(cameraPosition - vEraPos))), 2.2);
        vec3 sunWarmth = vec3(1.05, 0.98, 0.86);
        col = mix(col, col * sunWarmth + vec3(0.09, 0.07, 0.03) * (sunDot + rim * 0.6), uSunGlowStrength * 0.75);
      }

      col = mix(col, uInkColor, eraInkBorder(ERA, eraD) * eraVis * 0.7);
      col = mix(col, uInkColor, crestShimmer * 0.35);
    }

    if (uEraSoft > 0.0 && vEraPos.y > -0.02) {
      col = mix(col, uFogColor, (1.0 - eraShare(ERA, eraD)) * 0.92);
    }

    if (eraVis < 0.5) {
      vec3 ghostCol = uIsLine > 0.5 ? uInkColor : uColor;
      col = mix(uFogColor, ghostCol, clamp(eraGh * 1.1, 0.0, 1.0));
    }

    float dist = length(vEraPos - cameraPosition);
    col = mix(col, uFogColor, smoothstep(uFogNear, uFogFar, dist));

    gl_FragColor = vec4(col, 1.0);
  }
`;

export const ballWobbleChunk = /* glsl */ `
  #include <begin_vertex>
  float wob = sin(position.y * 22.0 + uTime * 5.0)
            * sin(position.x * 19.0 - uTime * 4.0)
            * sin(position.z * 17.0 + uTime * 3.0);
  transformed += normal * wob * uWobble;
`;

export const mistVertex = /* glsl */ `
  attribute float aLife;
  attribute float aSize;
  varying float vLife;
  uniform float uPixelRatio;
  void main() {
    vLife = aLife;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uPixelRatio * (6.0 / -mv.z) * (0.5 + 0.5 * aLife);
    gl_Position = projectionMatrix * mv;
  }
`;

export const mistFragment = /* glsl */ `
  varying float vLife;
  uniform vec3 uColor;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    float a = (1.0 - smoothstep(0.25, 0.5, d)) * vLife * 0.7;
    gl_FragColor = vec4(uColor, a);
  }
`;

export const finalPass = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: null },
    uTime: { value: 0 },
    uGrain: { value: 0.03 },
    uShake: { value: 0 },
    uSplit: { value: 0 },
    uVignette: { value: 0.25 },
    uFlash: { value: 0 },
    uTint: { value: null },
    uInkColor: { value: null },
    uGlare: { value: 0 },                          // the sun-ball's blinding light (0..1)
    uGlarePos: { value: { x: 0.5, y: 0.8 } },      // where it is on screen (uv)
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uTime, uGrain, uShake, uSplit, uVignette, uFlash;
    uniform vec3 uTint;
    uniform vec3 uInkColor;
    uniform float uGlare;
    uniform vec2 uGlarePos;
    varying vec2 vUv;

    // how much of the sun's light veils this point: a bright core around the sun that spills
    // a long way down over the park, plus a thin wash over the whole frame
    float glareVeil(vec2 uv) {
      vec2 g = uv - uGlarePos;
      g.x *= uResolution.x / max(uResolution.y, 1.0);
      g.y *= g.y < 0.0 ? 0.42 : 1.0;
      return uGlare * clamp(exp(-length(g) * 2.1) + 0.22 + 0.18 * (1.0 - uv.y), 0.0, 1.0);
    }

    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

    void main() {
      float fr = floor(uTime * 48.0);
      vec2 uv = vUv + (vec2(hash(vec2(fr, 1.0)), hash(vec2(fr, 2.0))) - 0.5) * uShake * 0.004;
      // heat haze: under the strong light the air shimmers like a mirage
      float veil = glareVeil(vUv);
      if (uGlare > 0.001) {
        float amp = veil * 0.0045;
        uv.x += sin(uv.y * 95.0 + uTime * 5.2 + sin(uv.x * 23.0 + uTime * 1.7) * 2.0) * amp;
        uv.y += sin(uv.x * 71.0 - uTime * 4.1 + sin(uv.y * 31.0 - uTime * 2.3) * 1.5) * amp * 0.6;
      }
      vec2 dir = uv - 0.5;

      vec3 col = texture2D(tDiffuse, uv).rgb;
      vec3 split = (texture2D(tDiffuse, uv + dir * uSplit * 0.012).rgb + texture2D(tDiffuse, uv - dir * uSplit * 0.012).rgb) * 0.5;
      col = mix(col, split, clamp(uSplit, 0.0, 1.0) * 0.5);

      vec2 px = 1.0 / max(uResolution, vec2(1.0));
      float c00 = luma(texture2D(tDiffuse, uv + vec2(-px.x, -px.y)).rgb);
      float c10 = luma(texture2D(tDiffuse, uv + vec2(  0.0, -px.y)).rgb);
      float c20 = luma(texture2D(tDiffuse, uv + vec2( px.x, -px.y)).rgb);
      float c01 = luma(texture2D(tDiffuse, uv + vec2(-px.x,   0.0)).rgb);
      float c21 = luma(texture2D(tDiffuse, uv + vec2( px.x,   0.0)).rgb);
      float c02 = luma(texture2D(tDiffuse, uv + vec2(-px.x,  px.y)).rgb);
      float c12 = luma(texture2D(tDiffuse, uv + vec2(  0.0,  px.y)).rgb);
      float c22 = luma(texture2D(tDiffuse, uv + vec2( px.x,  px.y)).rgb);
      float gx = -c00 - 2.0 * c01 - c02 + c20 + 2.0 * c21 + c22;
      float gy = -c00 - 2.0 * c10 - c20 + c02 + 2.0 * c12 + c22;
      float edge = smoothstep(0.14, 0.36, length(vec2(gx, gy)));
      float isLightBg = smoothstep(0.25, 0.6, luma(col));
      col = mix(col, uInkColor, edge * 0.55 * isLightBg);

      float paperFiber = (hash(floor(vUv * uResolution * 0.65)) - 0.5) * 0.028;
      float animGrain = (hash(uv * 1000.0 + fract(uTime * 7.31) * 100.0) - 0.5) * uGrain;
      col += paperFiber + animGrain;

      col *= mix(1.0, 1.0 - smoothstep(0.35, 1.05, length(dir)), uVignette);
      col *= uTint;
      // the light itself: a warm white that swallows the picture around the sun and washes the park
      vec3 sunWhite = vec3(1.0, 0.985, 0.95);
      col = mix(col, sunWhite, clamp(veil, 0.0, 1.0));
      col += sunWhite * veil * veil * 0.12;
      col = mix(col, vec3(1.0), uFlash);
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};