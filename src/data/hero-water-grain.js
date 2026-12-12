// Reflection-shaped grain inspired by the Ink & Water reference. Coordinates
// stay deterministic; the shared water mesh supplies every animated position.
const clamp = value => Math.max(0, Math.min(1, value));
const smooth = value => { const t = clamp(value); return t * t * (3 - 2 * t); };
function random(x, y = 0) {
  let n = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function noise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = smooth(x - ix), fy = smooth(y - iy);
  const top = random(ix, iy) * (1 - fx) + random(ix + 1, iy) * fx;
  const bottom = random(ix, iy + 1) * (1 - fx) + random(ix + 1, iy + 1) * fx;
  return top * (1 - fy) + bottom * fy;
}
const fbm = (x, y) => noise(x, y) * .58 + noise(x * 2.03 + 41, y * 2.03 + 17) * .28
  + noise(x * 4.11 + 27, y * 4.11 + 69) * .14;

export function createHeroWaterGrain(width, waterHeight) {
  if (!(width > 0 && waterHeight > 0)) return [];
  const candidates = Math.min(10000, Math.max(1400, Math.round(width * waterHeight / 100)));
  const points = [];
  for (let i = 0; i < candidates && points.length < 3600; i++) {
    const u = (i * .754877666 + random(i, 1) * .013) % 1;
    const v = (i * .569840291 + random(i, 2) * .013) % 1;
    const warp = fbm(u * 2.9 + 1.2, v * 2.3 + 2.7);
    const second = fbm(u * 3.5 + 11, v * 1.7 + 5);
    const patch = smooth((fbm(u * 5.2 + warp * 2.8 + 4, v * 5.7 + second * 2 + 31) - .34) * 3.4);
    const reflection = Math.sin(v * 11 + u * 4.6 + warp * 17.4)
      + Math.sin(v * (21 + warp * 11) - u * 9.2 + second * 13.8) * .44;
    const sheen = clamp(1 - Math.abs(reflection) * (1.15 + second * 2.2)) ** 1.5 * patch;
    const concentration = clamp(patch * .55 + sheen * .65);
    const lower = smooth((v - .12) / .65);
    if (random(i, 3) > (.12 + concentration * .70) * (.32 + lower * .68)) continue;
    const fade = 1 - smooth((v - .9) / .1);
    points.push({x: u * width, y: v * waterHeight,
      radius: .35 + random(i, 4) ** 1.5 * .65 + sheen * .45,
      shade: Math.floor(random(i, 5) * 5),
      opacity: Math.min(3, Math.floor((.2 + sheen * .8) * fade * 4)),
    });
  }
  return points;
}
