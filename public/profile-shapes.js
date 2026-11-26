/** Deterministic handoff silhouettes shared by Canvas and local SVG fallbacks. */
import { letterPoints } from './profile-letter-points.js';
export const POINT_COUNT = 1600;
export const rand = i => { const n = Math.sin(i * 127.1 + 78.233) * 43758.5453; return n - Math.floor(n); };
const resample = (pool, count = POINT_COUNT) => Array.from({length: count}, (_, i) => pool[Math.min(pool.length - 1, Math.floor(i * pool.length / count))]);
export function languageLayout(width) {
  return [0, 1, 2].map(index => ({
    x: width <= 520 ? .25 : [.18, .50, .82][index],
    y: width <= 520 ? [.17, .50, .83][index] : .46,
    size: width <= 520 ? Math.min(112, width * .38) : Math.min(184, width * .245),
  }));
}
function cityShape() {
  const pool = [], heights = [.24, .43, .32, .60, .40, .78, .50, .64, .35, .47, .27];
  for (let b = 0; b < heights.length; b++) {
    for (let x = 0; x < 7; x++) for (let y = 0; y < Math.round(heights[b] * 48); y++) {
      const px = .055 + b * .082 + x * .0092, py = y * .0065;
      pool.push([px, .50 - py, .62 + rand(b * 700 + x * 39 + y) * .32]);
      if (y % 5 !== 1) pool.push([px, .50 + py * .82 + .012, .30 + rand(y * 92 + x) * .27]);
    }
  }
  pool.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return resample(pool);
}
const inRect = (x, y, left, top, w, h) => x >= left && x <= left + w && y >= top && y <= top + h;
const circle = (x, y, cx, cy, r) => Math.hypot(x - cx, y - cy) <= r;
function line(x, y, ax, ay, bx, by, thickness = 7) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy) <= thickness / 2;
}
function bubble(x, y, left, top, w, h, tailRight) {
  const r = 13, tail = tailRight ? left + w - 33 : left + 33;
  // Signed distance to the rounded box retains the handoff's two speech bubbles.
  const dx = Math.max(Math.abs(x - left - w / 2) - w / 2 + r, 0);
  const dy = Math.max(Math.abs(y - top - h / 2) - h / 2 + r, 0);
  const edge = Math.hypot(dx, dy) - r;
  const outer = edge <= 3.5 && (dx || dy || Math.min(x-left, left+w-x, y-top, top+h-y) <= 3.5);
  const tailX = tail + (tailRight ? 16 : -16);
  const tailEdge = line(x, y, tail + 10, top + h, tailX, top + h + 18)
    || line(x, y, tailX, top + h + 18, tail - 10, top + h);
  const dots = [-1, 0, 1].some(i => circle(x, y, left + w * .5 + i * 19, top + h * .48, 5));
  return outer || tailEdge || dots;
}
function languageShape(width, height) {
  const layouts = languageLayout(width), pool = [];
  const masks = [
    (x, y) => (inRect(x,y,24.5,30.5,191,139) && !inRect(x,y,31.5,37.5,177,125))
      || circle(x,y,87,93,29) || inRect(x,y,139,70,47,61) || inRect(x,y,58,143,70,7),
    (x, y) => line(x,y,67,54,25,100,12) || line(x,y,25,100,67,146,12)
      || line(x,y,173,54,215,100,12) || line(x,y,215,100,173,146,12) || line(x,y,142,42,100,158,12),
    (x, y) => (!inRect(x,y,89,85,140,114) && bubble(x,y,22,25,124,78,true)) || bubble(x,y,96,92,122,76,false),
  ];
  masks.forEach((mask, index) => {
    const points = [], layout = layouts[index], unit = layout.size / 240;
    for (let x = 2; x < 240; x += 4) for (let y = 2; y < 200; y += 4) {
      if (mask(x, y)) points.push([layout.x + (x - 120) * unit / width,
        layout.y + (y - 100) * unit / height, .86 + rand(index * 1000 + x * 37 + y) * .12]);
    }
    pool.push(...resample(points, index === 2 ? 534 : 533));
  });
  return pool;
}
export function createProfileTargets(width, height) {
  const letters = resample(letterPoints).map(([x,y], i) => [.5 + x * .84, .5 + y * .84 * width / height, .66 + rand(i) * .29]);
  return Object.fromEntries(Object.entries({letters, city: cityShape(), language: languageShape(width, height)})
    .map(([key, points]) => [key, new Float32Array(points.flat())]));
}
