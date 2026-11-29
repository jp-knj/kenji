export const STIPPLE_HEIGHT = {desktop: 268, mobile: 208};
export const STIPPLE_BREAKPOINT = 680;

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

export function stippleRadius(point, scale = .84 + point.fallbackShade * .13) {
  return point.smallRadius * scale * (1 - point.growth) + point.joinRadius * point.growth;
}

/** Both ends of the page use the same local coordinates and seeded points. */
export function createWaterStippleGeometry(width, height, {mobile = width <= STIPPLE_BREAKPOINT} = {}) {
  const transitionHeight = Math.min(height, mobile ? STIPPLE_HEIGHT.mobile : STIPPLE_HEIGHT.desktop);
  const startY = height - transitionHeight;
  const solidY = Math.max(startY, height - 32);
  const pitch = Math.max(5, Math.sqrt(width * transitionHeight / 13000));
  const cols = Math.ceil(width / pitch) + 3;
  const rows = Math.ceil(transitionHeight / pitch) + 2;
  const joinRadius = pitch * .84;
  const points = [];
  for (let row = 0; row < rows; row++) {
    const baseY = row * pitch;
    if (baseY > transitionHeight - 32 + pitch) break;
    for (let col = 0; col < cols; col++) {
      const baseX = (col - 1) * pitch;
      const progress = clamp(baseY / Math.max(1, transitionHeight - 32));
      const phase = (Math.sin(baseX * .007) * 7 + (noise(col, row, 0x5b17ca39) - .5) * 10)
        * smooth(0, .15, progress) * (1 - smooth(.72, 1, progress));
      const level = clamp((baseY + phase) / Math.max(1, transitionHeight - 32));
      if (noise(col, row, 0x4b1d735b) > .035 + .965 * smooth(.08, .76, level)) continue;
      const jitter = pitch * .34 * (1 - smooth(.62, .92, level));
      const x = baseX + (noise(col, row, 0x6f25ae71) - .5) * jitter * 2;
      const localY = Math.max(0, baseY + (noise(col, row, 0x256ea183) - .5) * jitter * 2);
      const shadeField = .48 + .24 * Math.sin(baseX * .008 + baseY * .007)
        + .18 * Math.sin(baseX * .003 - baseY * .014);
      const fallbackShade = Math.min(4,
        Math.floor(clamp(shadeField + (noise(col, row, 0x36a193d7) - .5) * .35) * 5));
      points.push({
        x, y: startY + localY, localY,
        smallRadius: .42 + noise(col, row, 0x1e3ca47f) * .30,
        joinRadius, growth: Math.pow(smooth(.06, .97, level), 1.8),
        band: Math.round(smooth(.05, .78, level) * 16), fallbackShade,
        motionGain: smooth(0, .12, level) * (1 - smooth(.58, .90, level)),
        // Stable identity gives adjacent points their own floating path.
        floatPhase: noise(col, row, 0x73b51ac9) * Math.PI * 2,
        floatSpeed: .35 + noise(col, row, 0x41d963ab) * .25,
        floatX: .8 + noise(col, row, 0x29a64c17) * 1.4,
        floatY: 1.2 + noise(col, row, 0x65f83b21) * 1.8,
      });
    }
  }
  return {points, startY, solidY, transitionHeight, pitch, joinRadius};
}
