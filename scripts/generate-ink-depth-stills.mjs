/**
 * Static CPU snapshots of src/scripts/ink-depth-shaders.js, at uTime = 8.
 * Adapted from Propagande's Codrops Ink Shader (MIT).
 * Copyright (c) 2009 - 2026 Codrops. Full notice: public/third-party-licenses.txt.
 * https://github.com/propagande-studio/Codrops-Ink-Shader
 *
 * Only the smooth density field is evaluated on a 4px grid. The stationary
 * pixel grain and palette mapping run at the final image resolution.
 * Usage: node scripts/generate-ink-depth-stills.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const time = 8;
const pitch = 4;
const output = fileURLToPath(new URL('../public/assets/ink-depth/', import.meta.url));
const palette = {
  paper: [246, 243, 234], blue: [47, 87, 216], navy: [9, 29, 112],
  orange: [240, 82, 43], ochre: [181, 139, 75],
};
const variants = [
  { name: 'hero', width: 1200, height: 720, variant: 0, paper: 'paper', ink: 'blue', accent: 'navy', strength: 1 },
  { name: 'orange', width: 360, height: 1000, variant: 1, paper: 'paper', ink: 'orange', accent: 'ochre', strength: .95 },
  { name: 'ochre', width: 420, height: 420, variant: 2, paper: 'paper', ink: 'ochre', accent: 'navy', strength: .92 },
  { name: 'masthead', width: 1200, height: 280, variant: 3, paper: 'blue', ink: 'navy', accent: 'blue', strength: .7 },
];
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const fract = x => x - Math.floor(x);
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const fade = x => x * x * x * (x * (x * 6 - 15) + 10);

function hash31(x, y, z) {
  x = fract(x * .1031); y = fract(y * .1031); z = fract(z * .1031);
  const d = x * (y + 33.33) + y * (z + 33.33) + z * (x + 33.33);
  x += d; y += d; z += d;
  return fract((x + y) * z);
}
const gradientCache = new Map();
function gradient(x, y, z) {
  const key = `${x},${y},${z}`;
  let g = gradientCache.get(key);
  if (g) return g;
  g = [hash31(x, y, z) * 2 - 1, hash31(x + 19.17, y + 19.17, z + 19.17) * 2 - 1,
    hash31(x + 71.43, y + 71.43, z + 71.43) * 2 - 1];
  const scale = 1 / Math.sqrt(Math.max(g[0] ** 2 + g[1] ** 2 + g[2] ** 2, .05));
  g = g.map(v => v * scale);
  gradientCache.set(key, g);
  return g;
}
function coherentNoise(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = fract(x), fy = fract(y), fz = fract(z);
  const wx = fade(fx), wy = fade(fy), wz = fade(fz);
  const dot = (dx, dy, dz) => {
    const g = gradient(ix + dx, iy + dy, iz + dz);
    return g[0] * (fx - dx) + g[1] * (fy - dy) + g[2] * (fz - dz);
  };
  return mix(mix(mix(dot(0, 0, 0), dot(1, 0, 0), wx), mix(dot(0, 1, 0), dot(1, 1, 0), wx), wy),
    mix(mix(dot(0, 0, 1), dot(1, 0, 1), wx), mix(dot(0, 1, 1), dot(1, 1, 1), wx), wy), wz) * 1.65;
}
function createDensity(variant) {
  const phase = variant * .37;
  const seeds = [[1.2, .4], [.6, 1.3], [.1, -.1],
    [.8 + .3 * Math.sin(time * .2 + phase), .25 + .05 * Math.sin(time * .1 + phase)],
    [.7 + .3 * Math.sin(time * .2 + .6 + phase), 1.9 + .1 * Math.sin(time * .05)],
    [-.05, 3.2], [1.2, 3.4]];
  const voronoi = (x, y) => {
    let first = 100, second = 100;
    for (const p of seeds) {
      const d = Math.hypot(x - p[0], y - p[1]);
      if (d < first) { second = first; first = d; }
      else if (d < second) second = d;
    }
    return smoothstep(0, .35, second - first);
  };
  return (u, v) => {
    // PNG coordinates are top-down, matching the shader's st = (vUv.x, 1-vUv.y).
    const x = u + variant * .035, y = v + variant * .018;
    const qx = x + coherentNoise(x * 2, y * 2, time * .1) * .15;
    const qy = y + coherentNoise(x * 2 + 17.3, y * 2 + 17.3, time * .1 + 4.7) * .15;
    const blurred = voronoi(qx, qy) * .4 + (voronoi(qx + .018, qy) + voronoi(qx - .018, qy)
      + voronoi(qx, qy + .018) + voronoi(qx, qy - .018)) * .15;
    const level = smoothstep(.19, .8, blurred * .7 + .1);
    const inkMask = clamp((coherentNoise(x * 1.8, y * 1.8, time * .06 + 2.3) + .6) / 2.6);
    return clamp(level + inkMask * 1.1, 0, .85);
  };
}

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
function crc32(data) {
  let c = 0xffffffff;
  for (const value of data) c = crcTable[(c ^ value) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const name = Buffer.from(type), length = Buffer.alloc(4), crc = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, crc]);
}
function encodePNG(width, height, pixels, colors) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4);
  header[8] = 8; header[9] = 3; // One ink-depth index per pixel, no alpha/interlace.
  const rows = Buffer.alloc(height * (width + 1));
  for (let y = 0; y < height; y++) {
    // The field is a one-dimensional palette; indexed PNG avoids storing three
    // correlated grain channels. Direct rows compress better than differencing.
    pixels.copy(rows, y * (width + 1) + 1, y * width, (y + 1) * width);
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header), chunk('PLTE', colors), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

mkdirSync(output, { recursive: true });
for (const config of variants) {
  const { width, height, variant, strength } = config;
  const paper = palette[config.paper], ink = palette[config.ink], accent = palette[config.accent];
  const cols = Math.ceil(width / pitch) + 1, rows = Math.ceil(height / pitch) + 1;
  const field = new Float64Array(cols * rows), density = createDensity(variant);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) field[y * cols + x] = density(x * pitch / width, y * pitch / height);
  const pixels = Buffer.alloc(width * height), colors = Buffer.alloc(256 * 3);
  for (let i = 0; i < 256; i++) {
    const depth = -.10 + i / 255 * .95;
    const dense = smoothstep(-.10, .27, depth), fadeToPaper = smoothstep(.18, .85, depth);
    for (let channel = 0; channel < 3; channel++) {
      const denseInk = mix(accent[channel], ink[channel], dense);
      const printColor = mix(denseInk, paper[channel], fadeToPaper);
      colors[i * 3 + channel] = Math.round(clamp(mix(paper[channel], printColor, strength), 0, 255));
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const gx = (x + .5) / pitch, gy = (y + .5) / pitch, ix = Math.floor(gx), iy = Math.floor(gy);
      const base = mix(mix(field[iy * cols + ix], field[iy * cols + ix + 1], fract(gx)),
        mix(field[(iy + 1) * cols + ix], field[(iy + 1) * cols + ix + 1], fract(gx)), fract(gy));
      const grain = hash31(x % 4096, (height - 1 - y) % 4096, 3.71 + variant);
      const depth = base - grain * .5;
      pixels[y * width + x] = Math.round(clamp((depth + .10) / .95) * 255);
    }
  }
  const png = encodePNG(width, height, pixels, colors);
  writeFileSync(`${output}${config.name}.png`, png);
  console.log(`${config.name}.png: ${width} × ${height}, ${png.length} bytes`);
}
