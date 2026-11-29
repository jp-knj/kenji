import type { APIRoute } from 'astro';
import { createStaticHeroStippleDrawing, HERO_STIPPLE_COLOR, HERO_STIPPLE_HEIGHT } from '../../../data/hero-stipple.js';

export function getStaticPaths() {
  return [
    { params: { size: 'desktop' }, props: { width: 1440, height: HERO_STIPPLE_HEIGHT.desktop, mobile: false } },
    { params: { size: 'mobile' }, props: { width: 390, height: HERO_STIPPLE_HEIGHT.mobile, mobile: true } },
  ];
}

export const GET: APIRoute = ({ props: { width, height, mobile } }) => {
  const drawing = createStaticHeroStippleDrawing(width, height, {mobile});
  const paths = drawing.paths.map(({d, color, alpha}) => `<path d="${d}" fill="${color}" fill-opacity="${alpha}"/>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${paths}<rect y="${drawing.solidY}" width="${width}" height="32" fill="${HERO_STIPPLE_COLOR}"/></svg>`;
  return new Response(svg, {headers: {'Content-Type': 'image/svg+xml'}});
};
