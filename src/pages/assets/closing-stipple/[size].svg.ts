import type { APIRoute } from 'astro';
import { createStaticStippleDrawing, STIPPLE_SURFACE } from '../../../data/closing-stipple.js';

export function getStaticPaths() {
  return [
    { params: { size: 'desktop' }, props: { width: 1440, height: 320, mobile: false } },
    { params: { size: 'mobile' }, props: { width: 390, height: 240, mobile: true } },
  ];
}

// Separate static assets keep the point paths out of the initial page HTML.
export const GET: APIRoute = ({ props: { width, height, mobile } }) => {
  const drawing = createStaticStippleDrawing(width, height, { mobile });
  const paths = drawing.paths.map(({ d, color, alpha }) =>
    `<path d="${d}" fill="${color}" fill-opacity="${alpha}"/>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${paths}<rect y="${drawing.solidY}" width="${width}" height="32" fill="${STIPPLE_SURFACE}"/></svg>`;
  return new Response(svg, { headers: { 'Content-Type': 'image/svg+xml' } });
};
