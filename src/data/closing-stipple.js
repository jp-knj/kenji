/** Closing point field adapted from Kenji — Water & Form, version 9. */
export const STIPPLE_SURFACE = '#2f5d75';
const STIPPLE_COLOR_STEPS = 16;
export const STIPPLE_FALLBACK_PALETTE = [
  {color: '#7294a8', alpha: .68},
  {color: '#95afbd', alpha: .62},
  {color: '#bad0db', alpha: .58},
  {color: '#dce9ef', alpha: .54},
  {color: '#f9fbfc', alpha: .50},
];

const clamp = value => Math.max(0, Math.min(1, value));
const mix = (a, b, t) => a + (b - a) * t;
const smoothstep = (low, high, value) => {
  const t = clamp((value - low) / (high - low));
  return t * t * (3 - 2 * t);
};

function noise(x, y, seed) {
  let value = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ seed;
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
}

/** A spatial progression, independent of animation time or scroll direction. */
function stippleProfile(y, height, transitionHeight, phase = 0) {
  const solidY = Math.max(0, height - 32);
  const startY = Math.max(0, height - transitionHeight);
  const progress = y >= solidY ? 1 : clamp((y - startY + phase) / Math.max(1, solidY - startY));
  const sparseDensity = .075 + .07 * smoothstep(0, Math.max(1, startY), y);
  return {
    baseDensity: mix(sparseDensity, 1, smoothstep(.02, .80, progress)),
    detailDensity: smoothstep(.22, .90, progress),
    growth: Math.pow(smoothstep(.12, .98, progress), 2.4),
    paperMix: smoothstep(.25, .97, progress),
    motionGain: 1 - smoothstep(.55, .97, progress),
    jitterGain: 1 - smoothstep(.66, .96, progress),
  };
}

function referenceGrid(width, height) {
  // Halve the grain at ordinary widths; cap point count on ultrawide screens.
  const padding = 24, spacing = Math.max(8, Math.sqrt(width * height / 8500));
  const cols = Math.ceil((width + padding * 2) / spacing) + 1;
  const rows = Math.ceil((height + padding * 2) / spacing) + 1;
  const referenceX = new Float32Array(cols * rows);
  const referenceY = new Float32Array(cols * rows);
  for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
    const i = row * cols + col;
    referenceX[i] = -padding + col / (cols - 1) * (width + padding * 2);
    referenceY[i] = -padding + row / (rows - 1) * (height + padding * 2);
  }
  return {cols, rows, referenceX, referenceY};
}

/** Only the joining area gains half-step points, gradually forming a surface. */
export function createStippleGeometry({width, height}, {mobile = width <= 767} = {}) {
  const {cols, rows, referenceX, referenceY} = referenceGrid(width, height);
  const transitionHeight = Math.min(height, mobile ? 280 : 360);
  const spacingX = Math.abs(referenceX[1] - referenceX[0]);
  const spacingY = Math.abs(referenceY[cols] - referenceY[0]);
  const fineSpacing = Math.max(spacingX, spacingY) * .5;
  const joinRadius = fineSpacing * .84;
  const solidY = Math.max(0, height - 32);
  const points = [];

  for (let fineRow = 0; fineRow <= (rows - 1) * 2; fineRow++) {
    const row = Math.floor(fineRow / 2), ty = (fineRow % 2) * .5;
    const rowNext = Math.min(rows - 1, row + 1);
    const referenceTop = referenceY[row * cols];
    const referenceBottom = referenceY[rowNext * cols];
    const referenceYAt = mix(referenceTop, referenceBottom, ty);
    // The solid footer covers these rows, so they need no geometry or paint.
    if (referenceYAt > solidY + joinRadius) break;
    for (let fineCol = 0; fineCol <= (cols - 1) * 2; fineCol++) {
      const base = fineRow % 2 === 0 && fineCol % 2 === 0;
      const col = Math.floor(fineCol / 2), tx = (fineCol % 2) * .5;
      const colNext = Math.min(cols - 1, col + 1);
      const a = row * cols + col, b = row * cols + colNext;
      const referenceXAt = mix(referenceX[a], referenceX[b], tx);
      // Fixed, gently crossing contours keep a whole mesh row from changing
      // color or joining at once. Small per-point variation softens the grain.
      const phase = Math.sin(referenceXAt * .008 + .8) * 10
        + Math.sin(referenceXAt * .003 - referenceYAt * .006) * 7
        + (noise(fineCol, fineRow, 0x5b17ca39) - .5) * 18;
      const profile = stippleProfile(referenceYAt, height, transitionHeight, phase);
      const density = base ? profile.baseDensity : profile.detailDensity;
      if (noise(fineCol, fineRow, 0x4b1d735b) > density) continue;
      const jitter = (base ? Math.min(spacingX, spacingY) : fineSpacing) * .36 * profile.jitterGain;
      const x = referenceXAt + (noise(fineCol, fineRow, 0x6f25ae71) - .5) * jitter * 2;
      const y = referenceYAt + (noise(fineCol, fineRow, 0x256ea183) - .5) * jitter * 2;
      const shadeField = .48 + .24 * Math.sin(referenceXAt * .008 + referenceYAt * .007)
        + .18 * Math.sin(referenceXAt * .003 - referenceYAt * .014);
      const fallbackShade = Math.min(STIPPLE_FALLBACK_PALETTE.length - 1,
        Math.floor(clamp(shadeField + (noise(fineCol, fineRow, 0x36a193d7) - .5) * .35)
          * STIPPLE_FALLBACK_PALETTE.length));
      points.push({
        x, y,
        smallRadius: .42 + .34 * noise(fineCol, fineRow, 0x1e3ca47f),
        joinRadius, growth: profile.growth, motionGain: profile.motionGain,
        band: Math.round(profile.paperMix * STIPPLE_COLOR_STEPS), fallbackShade,
      });
    }
  }
  return {points, transitionHeight, solidY, joinRadius};
}

function colorChannels(color) {
  if (/^#[\da-f]{6}$/i.test(color)) return [1, 3, 5].map(at => parseInt(color.slice(at, at + 2), 16));
  if (/^#[\da-f]{3}$/i.test(color)) return [1, 2, 3].map(at => parseInt(color[at] + color[at], 16));
  const channels = color.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
  return channels ? channels.slice(1, 4).map(Number) : [243, 247, 248];
}

export function createStipplePaints(palette, paperColor = STIPPLE_SURFACE) {
  const paper = colorChannels(paperColor);
  const colors = palette.map(tone => colorChannels(tone.color));
  return Array.from({length: (STIPPLE_COLOR_STEPS + 1) * palette.length}, (_, group) => {
    const band = Math.floor(group / palette.length);
    const shade = group % palette.length;
    const amount = band / STIPPLE_COLOR_STEPS;
    const rgb = colors[shade].map((channel, i) => Math.round(mix(channel, paper[i], amount)));
    return {
      color: `rgb(${rgb.join(', ')})`,
      alpha: mix((palette[shade].alpha ?? 1) * .78, 1, smoothstep(.12, .92, amount)),
    };
  });
}

/** Compact circle paths keep the no-JavaScript fallback out of the tab order. */
export function createStaticStippleDrawing(width, height, {mobile = false, paperColor = STIPPLE_SURFACE} = {}) {
  const geometry = createStippleGeometry({width, height}, {mobile});
  const paints = createStipplePaints(STIPPLE_FALLBACK_PALETTE, paperColor);
  const paths = paints.map(() => []);
  const round = number => Math.round(number * 100) / 100;
  for (const point of geometry.points) {
    const radius = mix(point.smallRadius * (.84 + point.fallbackShade * .13), point.joinRadius, point.growth);
    if (point.x + radius < 0 || point.x - radius > width || point.y + radius < 0 || point.y - radius > height) continue;
    const group = point.band * STIPPLE_FALLBACK_PALETTE.length + point.fallbackShade;
    const r = round(radius), diameter = round(radius * 2);
    paths[group].push(`M${round(point.x + radius)} ${round(point.y)}a${r} ${r} 0 1 0 -${diameter} 0a${r} ${r} 0 1 0 ${diameter} 0`);
  }
  return {
    solidY: geometry.solidY,
    paths: paths.flatMap((segments, group) => segments.length ? [{d: segments.join(''), ...paints[group]}] : []),
  };
}
