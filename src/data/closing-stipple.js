import {createWaterStippleGeometry, stippleRadius, STIPPLE_BREAKPOINT} from './water-stipple.js';
// Hero and Footer share the same color/opacity ramp, ending in paper and brand blue respectively.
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

/** Shared with Hero; only the final surface color differs. */
export function createStippleGeometry({width, height}, options) {
  return createWaterStippleGeometry(width, height, options);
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
export function createStaticStippleDrawing(width, height, {mobile = width <= STIPPLE_BREAKPOINT, paperColor = STIPPLE_SURFACE} = {}) {
  const geometry = createStippleGeometry({width, height}, {mobile});
  const paints = createStipplePaints(STIPPLE_FALLBACK_PALETTE, paperColor);
  const paths = paints.map(() => []);
  const round = number => Math.round(number * 100) / 100;
  for (const point of geometry.points) {
    const radius = stippleRadius(point);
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
