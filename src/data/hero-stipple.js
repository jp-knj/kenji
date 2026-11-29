import {createStipplePaints, createStaticStippleDrawing, STIPPLE_FALLBACK_PALETTE} from './closing-stipple.js';
import {createWaterStippleGeometry, stippleRadius, STIPPLE_HEIGHT} from './water-stipple.js';

export const HERO_STIPPLE_COLOR = '#f3f7f8';
export const HERO_STIPPLE_HEIGHT = STIPPLE_HEIGHT;

export function createHeroStippleGeometry(width, height, options) {
  const geometry = createWaterStippleGeometry(width, height, options);
  return {
    ...geometry,
    paints: createStipplePaints(STIPPLE_FALLBACK_PALETTE, HERO_STIPPLE_COLOR),
    points: geometry.points.map(point => ({...point,
      halfSize: stippleRadius(point), group: point.band * STIPPLE_FALLBACK_PALETTE.length + point.fallbackShade,
    })),
  };
}

export function createStaticHeroStippleDrawing(width, height, options) {
  return createStaticStippleDrawing(width, height, {...options, paperColor: HERO_STIPPLE_COLOR});
}
