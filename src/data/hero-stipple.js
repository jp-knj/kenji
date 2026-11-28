import {createStipplePaints, STIPPLE_FALLBACK_PALETTE} from './closing-stipple.js';

// Match the reference Hero's paper join; the closing section keeps its blue.
export const HERO_STIPPLE_COLOR = '#f3f7f8';
export const HERO_STIPPLE_HEIGHT = {desktop: 268, mobile: 208};
const clamp = value => Math.max(0, Math.min(1, value));
const smooth = (a, b, value) => {
  const t = clamp((value - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const noise = (col, row, seed) => {
  let value = Math.imul(col + 1, 374761393) ^ Math.imul(row + 1, 668265263) ^ seed;
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
};

/** Water-colored circles overlap into paper, following Water & Form's Hero. */
export function createHeroStippleGeometry(width, height, {mobile = width <= 680} = {}) {
  const transitionHeight = Math.min(height, mobile ? HERO_STIPPLE_HEIGHT.mobile : HERO_STIPPLE_HEIGHT.desktop);
  const startY = height - transitionHeight;
  const solidY = Math.max(startY, height - 32);
  const pitch = Math.max(8, Math.sqrt(width * transitionHeight / 9000));
  const cols = Math.ceil(width / pitch) + 3;
  const rows = Math.ceil(transitionHeight / pitch) + 2;
  const paints = createStipplePaints(STIPPLE_FALLBACK_PALETTE, HERO_STIPPLE_COLOR);
  const points = [];
  for (let row = 0; row < rows; row++) {
    const baseY = startY + row * pitch;
    if (baseY > solidY + pitch) break;
    for (let col = 0; col < cols; col++) {
      const baseX = (col - 1) * pitch;
      const progress = clamp((baseY - startY) / Math.max(1, solidY - startY));
      const phase = (Math.sin(baseX * .007) * 7 + (noise(col, row, 0x5b17ca39) - .5) * 10)
        * smooth(0, .15, progress) * (1 - smooth(.72, 1, progress));
      const level = clamp((baseY - startY + phase) / Math.max(1, solidY - startY));
      const amount = .035 + .965 * smooth(.08, .76, level);
      if (noise(col, row, 0x4b1d735b) > amount) continue;
      const growth = Math.pow(smooth(.06, .97, level), 1.4);
      const jitter = pitch * .20 * (1 - smooth(.62, .92, level));
      const x = baseX + (noise(col, row, 0x6f25ae71) - .5) * jitter * 2;
      const y = Math.max(startY, baseY + (noise(col, row, 0x256ea183) - .5) * jitter * 2);
      const small = .38 + noise(col, row, 0x1e3ca47f) * .28;
      const joinSize = pitch * .84;
      const halfSize = small + (joinSize - small) * growth;
      const shadeField = .48 + .24 * Math.sin(baseX * .008 + baseY * .007)
        + .18 * Math.sin(baseX * .003 - baseY * .014);
      const shade = Math.min(4, Math.floor(clamp(shadeField + (noise(col, row, 0x36a193d7) - .5) * .35) * 5));
      const band = Math.round(smooth(.05, .78, level) * 16);
      const motionGain = smooth(0, .18, level) * (1 - smooth(.5, .90, level));
      points.push({x, y, halfSize, smallSize: small, joinSize, growth,
        band, fallbackShade: shade,
        motionGain, group: band * 5 + shade});
    }
  }
  return {points, paints, startY, solidY, transitionHeight, pitch};
}

export function createStaticHeroStippleDrawing(width, height, options) {
  const geometry = createHeroStippleGeometry(width, height, options);
  const paths = geometry.paints.map(() => []);
  const round = value => Math.round(value * 100) / 100;
  for (const point of geometry.points) {
    const {x, y, halfSize, group} = point;
    if (x + halfSize < 0 || x - halfSize > width || y - halfSize > height) continue;
    const r = round(halfSize), side = round(halfSize * 2);
    paths[group].push(`M${round(x + halfSize)} ${round(y)}a${r} ${r} 0 1 0 -${side} 0a${r} ${r} 0 1 0 ${side} 0`);
  }
  return {
    solidY: geometry.solidY,
    paths: paths.flatMap((segments, group) => segments.length
      ? [{d: segments.join(''), ...geometry.paints[group]}] : []),
  };
}
