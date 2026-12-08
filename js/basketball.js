import * as THREE from 'three';

// Procedural basketball: pebbled orange leather with recessed black seams, generated
// on an equirectangular canvas that matches SphereGeometry's UV layout.

function hash3(x, y, z) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function noise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let fx = x - ix, fy = y - iy, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(hash3(ix, iy, iz), hash3(ix + 1, iy, iz), fx), l(hash3(ix, iy + 1, iz), hash3(ix + 1, iy + 1, iz), fx), fy),
    l(l(hash3(ix, iy, iz + 1), hash3(ix + 1, iy, iz + 1), fx), l(hash3(ix, iy + 1, iz + 1), hash3(ix + 1, iy + 1, iz + 1), fx), fy),
    fz);
}

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function createBasketballMaterial(size = 1024) {
  const W = size, H = size / 2;
  const canvases = [0, 1, 2].map(() => Object.assign(document.createElement('canvas'), { width: W, height: H }));
  const [cctx, bctx, ectx] = canvases.map((c) => c.getContext('2d'));
  const [cimg, bimg, eimg] = [cctx, bctx, ectx].map((ctx) => ctx.createImageData(W, H));

  const pebbleFreq = 46;
  for (let y = 0; y < H; y++) {
    const th = ((y + 0.5) / H) * Math.PI;
    const st = Math.sin(th), ct = Math.cos(th);
    for (let x = 0; x < W; x++) {
      const ph = ((x + 0.5) / W) * Math.PI * 2;
      // direction on the unit sphere for this texel (SphereGeometry convention)
      const dx = -Math.cos(ph) * st, dy = ct, dz = Math.sin(ph) * st;

      // seams: two perpendicular great circles + two curved seams around the ±x poles
      const s1 = Math.abs(dy);
      const s2 = Math.abs(dx);
      const a = Math.atan2(dy, dz);
      const k = 0.62 + 0.24 * Math.cos(2 * a);
      const s3 = Math.abs(Math.abs(dx) - k / Math.sqrt(k * k + 1));
      const seamD = Math.min(s1, s2, s3);
      const seam = 1 - smoothstep(0.011, 0.02, seamD);
      const seamShoulder = 1 - smoothstep(0.02, 0.034, seamD);

      const pebble = smoothstep(0.36, 0.66, noise3(dx * pebbleFreq, dy * pebbleFreq, dz * pebbleFreq));
      const tone = noise3(dx * 9 + 3, dy * 9, dz * 9);
      const wear = noise3(dx * 3 + 11, dy * 3, dz * 3 + 5);

      let shade = (0.78 + 0.22 * pebble) * (0.92 + 0.16 * tone) * (0.86 + 0.14 * wear);
      shade *= 1 - seamShoulder * 0.18;
      let r = 0.79 * shade, g = 0.35 * shade, b = 0.13 * shade;
      r += (0.07 - r) * seam; g += (0.055 - g) * seam; b += (0.05 - b) * seam;

      const i = (y * W + x) * 4;
      cimg.data[i] = r * 255; cimg.data[i + 1] = g * 255; cimg.data[i + 2] = b * 255; cimg.data[i + 3] = 255;
      const h = (0.45 + 0.4 * pebble) * (1 - seamShoulder * 0.35) * (1 - seam * 0.8);
      bimg.data[i] = bimg.data[i + 1] = bimg.data[i + 2] = h * 255; bimg.data[i + 3] = 255;
      // glow mask: smooth leather lit from within, seams and their shoulders stay dark
      const e = (1 - seamShoulder * 0.6) * (1 - seam) * (0.9 + 0.1 * pebble);
      eimg.data[i] = eimg.data[i + 1] = eimg.data[i + 2] = e * 255; eimg.data[i + 3] = 255;
    }
  }
  cctx.putImageData(cimg, 0, 0);
  bctx.putImageData(bimg, 0, 0);
  ectx.putImageData(eimg, 0, 0);

  const [map, bumpMap, emissiveMap] = canvases.map((c) => Object.assign(new THREE.CanvasTexture(c), { anisotropy: 8 }));
  map.colorSpace = THREE.SRGBColorSpace;

  return new THREE.MeshStandardMaterial({
    map,
    bumpMap,
    bumpScale: 2.2,
    roughness: 0.66,
    metalness: 0,
    emissiveMap,        // inner glow shows through the leather, seams stay dark
    emissive: new THREE.Color(0xff7a33),
    emissiveIntensity: 0,
  });
}
