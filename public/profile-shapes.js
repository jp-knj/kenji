/** Deterministic profile silhouettes shared by Canvas and local SVG fallbacks. */
import { letterPoints } from './profile-letter-points.js';
export const POINT_COUNT = 4800;
export const LANGUAGE_POINT_COUNT = POINT_COUNT / 3;
export const rand = i => { const n = Math.sin(i * 127.1 + 78.233) * 43758.5453; return n - Math.floor(n); };
const resample = (pool, count = POINT_COUNT) => Array.from({length: count}, (_, i) => pool[Math.min(pool.length - 1, Math.floor(i * pool.length / count))]);
export function languageLayout(width) {
  return [0, 1, 2].map(index => ({
    x: width <= 520 ? .25 : [.18, .50, .82][index],
      y: width <= 520 ? [.32, .56, .80][index] : .52,
      size: width <= 520 ? Math.min(144, width * .38) : Math.min(280, width * .245),
  }));
}
// Fit the landscape as one composition so the pagoda keeps its proportions on phones.
export function cityLayout(width, height) {
  const referenceWidth = width <= 520 ? 350 : width <= 900 ? 520 : 800;
  const scale = Math.min(width * .94 / referenceWidth, height * .94 / 440);
  const left = (width - referenceWidth * scale) / 2, top = (height - 440 * scale) * .22;
  return {scale, left, top, referenceWidth, waterline: (top + 250 * scale) / height};
}
function cityShape(width, height) {
  const tower = [], trees = [], hills = [], shore = [], water = [];
  const path = (pool, vertices, alpha = .75, spacing = 1.8) => {
    for (let edge = 1; edge < vertices.length; edge++) {
      const [ax, ay] = vertices[edge - 1], [bx, by] = vertices[edge];
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / spacing));
      for (let i = 0; i < steps; i++) {
        const t = i / steps;
        pool.push([ax + (bx - ax) * t, ay + (by - ay) * t, alpha]);
      }
    }
  };
  const polygon = (pool, vertices, alpha) => {
    const xs = vertices.map(p => p[0]), ys = vertices.map(p => p[1]);
    for (let x = Math.min(...xs); x <= Math.max(...xs); x += 1.8) {
      for (let y = Math.min(...ys); y <= Math.max(...ys); y += 1.8) {
        let inside = false;
        for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
          const [ax, ay] = vertices[i], [bx, by] = vertices[j];
          if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
        }
        if (inside) pool.push([x, y, alpha]);
      }
    }
  };
  // Five widening tiers, turned-up eaves, columns and a slender finial.
  const center = 465;
  path(tower, [[center, 26], [center, 52]], .96);
  for (let tier = 0; tier < 5; tier++) {
    const y = 58 + tier * 38, w = 72 + tier * 20;
    const roof = [[center, y - 11], [center - w * .28, y + 3],
      [center - w * .52, y + 8], [center - w * .61, y + 1], [center - w * .57, y + 12],
      [center - w * .40, y + 17], [center + w * .40, y + 17],
      [center + w * .57, y + 12], [center + w * .61, y + 1],
      [center + w * .52, y + 8], [center + w * .28, y + 3]];
    polygon(tower, roof, .88);
    path(tower, [...roof, roof[0]], .96);
    const wall = w * .32;
    path(tower, [[center - wall, y + 16], [center - wall, y + 35],
      [center + wall, y + 35], [center + wall, y + 16]], .84);
    for (const column of [-.5, 0, .5]) path(tower, [[center + wall * column, y + 17], [center + wall * column, y + 33]], .72);
  }
  path(tower, [[397, 248], [533, 248]], .78);

  // A willow leans over the left bank; long leaf-covered branches hang toward the pond.
  for (const offset of [-3, 0, 3]) path(trees, [[120 + offset, 248], [131 + offset, 183], [126 + offset, 117], [146 + offset, 91]], .8);
  path(trees, [[130, 164], [92, 125], [65, 126]], .65);
  path(trees, [[129, 144], [170, 111], [208, 136]], .65);
  for (let branch = 0; branch < 34; branch++) {
    const x = 47 + branch * 5.2, y = 99 + Math.abs(x - 132) * .29 + rand(branch + 21) * 13;
    const length = 57 + rand(branch + 31) * 55, curve = (rand(branch + 41) - .4) * 25;
    const vertices = Array.from({length: 21}, (_, i) => {
      const t = i / 20;
      return [x + Math.sin(t * Math.PI * .85) * curve, y + t * length];
    });
    path(trees, vertices, .66 + rand(branch + 51) * .14);
  }
  // Low trees and reeds frame the opposite bank without enclosing the open water.
  for (const [x, y, radius] of [[641, 211, 29], [681, 199, 38], [723, 214, 27]]) {
    path(trees, [[x, 250], [x - 2, y]], .69);
    for (let i = 0; i < 270; i++) {
      const angle = rand(i + x) * Math.PI * 2, r = Math.sqrt(rand(i + y)) * radius;
      trees.push([x + Math.cos(angle) * r, y + Math.sin(angle) * r * .63, .62 + rand(i + 7) * .18]);
    }
  }
  for (const x of [81, 97, 650, 666, 733]) {
    path(trees, [[x, 257], [x - 5, 231], [x - 11, 222]], .56);
    path(trees, [[x, 257], [x + 4, 239], [x + 10, 233]], .56);
  }

  const ridge = Array.from({length: 201}, (_, i) => {
    const x = 36 + i * 3.65;
    const y = 230 - 54 * Math.exp(-(((x - 292) / 101) ** 2)) - 31 * Math.exp(-(((x - 600) / 82) ** 2));
    return [x, y];
  });
  path(hills, ridge, .46);
  const rim = Array.from({length: 241}, (_, i) => {
    const angle = i / 240 * Math.PI * 2;
    return [400 + Math.cos(angle) * 345, 330 + Math.sin(angle) * 88];
  });
  path(shore, rim, .56);
  for (let row = 0; row < 11; row++) {
    const y = 262 + row * 14;
    for (let x = 64; x <= 736; x += 2.5) {
      if (((x - 400) / 332) ** 2 + ((y - 330) / 81) ** 2 > 1) continue;
      if (Math.sin(x * .035 + row * 2.3) < -.1) continue;
      water.push([x, y + Math.sin(x * .023 + row) * 1.9, .34 + rand(x + row) * .2]);
    }
  }
  const {scale, left, top, referenceWidth} = cityLayout(width, height);
  const compact = (800 - referenceWidth) / 450;
  const blend = (a, b) => a + (b - a) * compact;
  const towerCenter = blend(referenceWidth * center / 800, referenceWidth * .64);
  const pagoda = tower.map(([x, y, alpha]) => [x - center + towerCenter, y, alpha]);
  const foliage = trees.map(([x, y, alpha]) => [x < 300
    ? blend(referenceWidth * 130 / 800, referenceWidth * .17) + (x - 130) * blend(1, .6)
    : blend(referenceWidth * 695 / 800, referenceWidth * .91) + (x - 695) * blend(1, .35), y, alpha]);
  const bank = points => points.map(([x, y, alpha]) => [x / 800 * referenceWidth, y, alpha]);
  const reflection = [...pagoda, ...foliage].flatMap(([x, y, alpha], index) => {
    const reflectedY = 250 + (250 - y) * .58;
    if (y > 250 || Math.floor(reflectedY / 5) % 4 === 1
      || ((x - referenceWidth * .5) / (referenceWidth * 345 / 800)) ** 2 + ((reflectedY - 330) / 88) ** 2 > .98) return [];
    return [[x + Math.sin(reflectedY * .11) * 1.4, reflectedY, alpha * .38 + rand(index + 9) * .06]];
  });
  const pool = [...resample(pagoda, 1800), ...resample(foliage, 1020), ...resample(bank(hills), 180),
    ...resample(bank(shore), 240), ...resample(bank(water), 720), ...resample(reflection, 840)];
  pool.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return pool.map(([x, y, alpha]) => [(left + x * scale) / width, (top + y * scale) / height, alpha]);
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
    for (let x = 2; x < 240; x += 1.6) for (let y = 2; y < 200; y += 1.6) {
      if (mask(x, y)) points.push([layout.x + (x - 120) * unit / width,
        layout.y + (y - 100) * unit / height, .86 + rand(index * 1000 + x * 37 + y) * .12]);
    }
    pool.push(...resample(points, LANGUAGE_POINT_COUNT));
  });
  return pool;
}
export function createProfileTargets(width, height) {
  const letters = resample(letterPoints).map(([x,y], i) => [.5 + x * .84, .5 + y * .84 * width / height, .8 + rand(i) * .18]);
  return Object.fromEntries(Object.entries({letters, city: cityShape(width, height), language: languageShape(width, height)})
    .map(([key, points]) => [key, new Float32Array(points.flat())]));
}
