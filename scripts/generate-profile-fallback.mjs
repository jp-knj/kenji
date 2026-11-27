import { writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import { createAboutObjects } from '../src/scripts/profile-about-objects.js';

const width = 840;
const height = 760;
const palette = {
  1: [65, 112, 118], 3: [79, 125, 156],
  8: [42, 78, 111], 9: [55, 100, 96], 10: [116, 86, 122],
};
const { shapes, count } = createAboutObjects({ x: 0, y: 0, width, height }, width);

function chunk(type, data) {
  const bytes = Buffer.alloc(data.length + 12);
  bytes.writeUInt32BE(data.length);
  bytes.write(type, 4, 'ascii');
  data.copy(bytes, 8);
  bytes.writeUInt32BE(crc32(bytes.subarray(4, -4)), bytes.length - 4);
  return bytes;
}

function drawFallback(shape) {
  const pixels = new Uint8Array(width * height * 4);
  for (let i = 0; i < count; i++) {
    const at = i * 4;
    const x = shape.points[at], y = shape.points[at + 1];
    const opacity = shape.points[at + 2], radius = shape.radii[i];
    const color = palette[shape.kinds[i]];
    for (let row = Math.max(0, Math.floor(y - radius)); row < Math.min(height, y + radius); row++) {
      for (let col = Math.max(0, Math.floor(x - radius)); col < Math.min(width, x + radius); col++) {
        const distance = Math.hypot(col + .5 - x, row + .5 - y);
        const alpha = opacity * Math.max(0, Math.min(1, (radius - distance) * 1.65));
        if (alpha <= 0) continue;
        const pixel = (row * width + col) * 4;
        const remaining = pixels[pixel + 3] / 255 * (1 - alpha);
        const combined = alpha + remaining;
        for (let channel = 0; channel < 3; channel++) {
          pixels[pixel + channel] = Math.round((alpha * color[channel] + remaining * pixels[pixel + channel]) / combined);
        }
        pixels[pixel + 3] = Math.round(combined * 255);
      }
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width); header.writeUInt32BE(height, 4);
  header[8] = 8; header[9] = 6;
  const stride = width * 4;
  const scanlines = Buffer.alloc((stride + 1) * height);
  for (let row = 0; row < height; row++) {
    scanlines.set(pixels.subarray(row * stride, (row + 1) * stride), row * (stride + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header), chunk('IDAT', deflateSync(scanlines, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

for (const [key, shape] of Object.entries(shapes)) {
  writeFileSync(new URL(`../public/assets/profile/about-${key}.png`, import.meta.url), drawFallback(shape));
}
