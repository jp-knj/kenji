/** Deterministic profile silhouettes shared by Canvas and local SVG fallbacks. */
import { letterPoints } from './profile-letter-points.js';
export const POINT_COUNT = 4800;
export const LANGUAGE_POINT_COUNT = POINT_COUNT / 3;
export const rand = i => { const n = Math.sin(i * 127.1 + 78.233) * 43758.5453; return n - Math.floor(n); };
const resample = (pool, count = POINT_COUNT) => Array.from({length: count}, (_, i) => pool[Math.min(pool.length - 1, Math.floor(i * pool.length / count))]);
export function languageComposition(width, height) {
  const compact = width <= 520;
  const referenceWidth = compact ? 400 : 800, referenceHeight = compact ? 560 : 440;
  const scale = Math.min(width * .94, 1100) / referenceWidth;
  return {compact, referenceWidth, referenceHeight, scale,
    left: (width - referenceWidth * scale) / 2, top: height * .52 - referenceHeight * scale / 2};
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
  const {compact, scale, left, top} = languageComposition(width, height), pool = [];
  const screen = compact ? [24, 200, 352, 270] : [120, 130, 450, 270];
  const [sx, sy, sw, sh] = screen;
  const designX = compact ? 112 : 245, designY = compact ? 329 : 243;
  const code = compact ? [285, 330, .56] : [440, 250, .68];
  const conversation = compact ? [235, 139, 1] : [570, 132, .9];
  // One workspace: the visual and code share a screen, with conversation overlapping it.
  const masks = [
    (x, y) => circle(x,y,designX-20,designY,compact?30:37)
      || inRect(x,y,designX+23,designY-29,compact?33:42,compact?58:65)
      || inRect(x,y,designX-46,designY+53,compact?91:111,5),
    (x, y) => {
      x=(x-code[0])/code[2]+120; y=(y-code[1])/code[2]+100;
      return line(x,y,67,54,25,100,12) || line(x,y,25,100,67,146,12)
        || line(x,y,173,54,215,100,12) || line(x,y,215,100,173,146,12) || line(x,y,142,42,100,158,12);
    },
    (x, y) => {
      x=(x-conversation[0])/conversation[2]+120; y=(y-conversation[1])/conversation[2]+100;
      return (!inRect(x,y,89,85,140,114) && bubble(x,y,22,25,124,78,true)) || bubble(x,y,96,92,122,76,false);
    },
  ];
  const contour = [];
  const path = vertices => {
    for(let edge=1;edge<vertices.length;edge++) {
      const [ax,ay]=vertices[edge-1], [bx,by]=vertices[edge];
      const steps=Math.ceil(Math.hypot(bx-ax,by-ay));
      for(let i=0;i<steps;i++) {
        const x=ax+(bx-ax)*i/steps, y=ay+(by-ay)*i/steps;
        const cx=(x-conversation[0])/conversation[2]+120, cy=(y-conversation[1])/conversation[2]+100;
        // Let the bubbles cover the screen's corner, without drawing its rim through them.
        if(inRect(cx,cy,18,21,132,104) || inRect(cx,cy,92,88,130,102)) continue;
        contour.push([(left+x*scale)/width,(top+y*scale)/height,.94]);
      }
    }
  };
  path([[sx,sy],[sx+sw,sy],[sx+sw,sy+sh],[sx,sy+sh],[sx,sy]]);
  const stand=sx+sw*.5, base=sy+sh+(compact?26:23), halfBase=compact?60:91;
  path([[stand,sy+sh],[stand,base]]);
  path([[stand-halfBase,base],[stand+halfBase,base]]);
  masks.forEach((mask, index) => {
    const points = [], spacing = index === 1 ? .8 : 1.3;
    const [bx,by,bw,bh] = index === 0 ? [sx,sy,sw,sh+35]
      : index === 1 ? [code[0]-120*code[2],code[1]-100*code[2],240*code[2],200*code[2]]
        : [conversation[0]-120*conversation[2],conversation[1]-100*conversation[2],240*conversation[2],200*conversation[2]];
    for (let x = bx; x < bx+bw; x += spacing) for (let y = by; y < by+bh; y += spacing) {
      if (mask(x, y)) points.push([(left+x*scale)/width,
        (top+y*scale)/height, .86 + rand(index * 1000 + x * 37 + y) * .12]);
    }
    pool.push(...(index===0 ? [...resample(contour,920),...resample(points,LANGUAGE_POINT_COUNT-920)]
      : resample(points,LANGUAGE_POINT_COUNT)));
  });
  return pool;
}
export function createProfileTargets(width, height) {
  const letters = resample(letterPoints).map(([x,y], i) => [.5 + x * .84, .5 + y * .84 * width / height, .8 + rand(i) * .18]);
  return Object.fromEntries(Object.entries({letters, city: cityShape(width, height), language: languageShape(width, height)})
    .map(([key, points]) => [key, new Float32Array(points.flat())]));
}
