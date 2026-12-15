#!/usr/bin/env node
/**
 * Rebuild the original, photograph-free Water Field fallback illustration.
 * Run from any directory: node scripts/build-study-illustrations.mjs
 * No packages, network requests, fonts, or random seeds are required.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const outputDirectory = new URL('../public/assets/', import.meta.url);
const palette = {
  blue: '#2f5d75',
  mist: '#e4eef3',
  paper: '#f3f7f8',
};
const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const number = value => Number(value.toFixed(2)).toString();

/**
 * Round-capped, zero-length strokes batch the dots into a few paths.
 * This keeps the SVG much smaller than a separate circle element per dot.
 * Each subpath is independent, so no lines connect neighbouring points.
 */
function dotPaths(points, { minWidth, maxWidth, minOpacity, maxOpacity, bands = 12 }) {
  const paths = Array.from({ length: bands }, () => []);
  for (const point of points) {
    const band = Math.round(clamp(point.depth) * (bands - 1));
    paths[band].push(`M${number(point.x)} ${number(point.y)}h0`);
  }
  return paths.map((commands, index) => {
    if (!commands.length) return '';
    const amount = index / (bands - 1);
    const width = minWidth + (maxWidth - minWidth) * amount;
    const opacity = minOpacity + (maxOpacity - minOpacity) * amount;
    return `<path stroke-width="${number(width)}" opacity="${number(opacity)}" d="${commands.join('')}"/>`;
  }).join('\n');
}

function document({ width, height, name, description, definitions, body }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="title description">
<title id="title">${name}</title>
<desc id="description">${description}</desc>
<defs>
${definitions}
</defs>
${body}
</svg>
`;
}

function makePoints() {
  const points = [];
  const columns = 66;
  const rows = 37;

  for (let row = 0; row < rows; row += 1) {
    const v = row / (rows - 1) * 2 - 1;
    for (let column = 0; column < columns; column += 1) {
      const u = column / (columns - 1) * 2 - 1;
      const z = 65 * Math.sin(Math.PI * (0.85 * u + 0.2 * v))
        + 35 * Math.sin(Math.PI * (0.7 * v - 0.35 * u));

      // Lift the near-left corner to reserve the card's lower-left title area.
      const liftedCorner = 110 * ((1 - u) / 2) ** 1.4 * ((v + 1) / 2) ** 2;
      const x = 490 + 258 * u + 35 * v + 0.3 * z;
      const y = 253 + 146 * v + 17 * u - 0.75 * z - liftedCorner;
      const near = (v + 1) / 2;
      const light = (Math.cos(2.6 * u - 1.1 * v) + 1) / 2;
      const depth = clamp(0.12 + 0.57 * near + 0.19 * light + 0.12 * (z + 100) / 200);
      points.push({ x, y, depth });
    }
  }

  const definitions = `<linearGradient id="paper" x1="0" y1="1" x2="1" y2="0">
  <stop stop-color="${palette.paper}"/>
  <stop offset="1" stop-color="${palette.mist}"/>
</linearGradient>
<radialGradient id="light" cx="65%" cy="24%" r="66%">
  <stop stop-color="${palette.paper}" stop-opacity="0.88"/>
  <stop offset="1" stop-color="${palette.paper}" stop-opacity="0"/>
</radialGradient>`;

  return document({
    width: 800,
    height: 600,
    name: 'Water Field — a floating surface of points',
    description: 'A broad blue point surface folds gently across the upper and right-hand areas. The lower-left corner is left open for the card title.',
    definitions,
    body: `<rect width="800" height="600" fill="url(#paper)"/>
<rect width="800" height="600" fill="url(#light)"/>
<g fill="none" stroke="${palette.blue}" stroke-linecap="round">
${dotPaths(points, { minWidth: 1.15, maxWidth: 2.65, minOpacity: 0.28, maxOpacity: 0.82 })}
</g>`,
  });
}

await mkdir(outputDirectory, { recursive: true });
for (const [filename, contents] of [
  ['water-field-points.svg', makePoints()],
]) {
  const output = new URL(filename, outputDirectory);
  await writeFile(output, contents, 'utf8');
  console.log(`${fileURLToPath(output)} (${Buffer.byteLength(contents)} bytes)`);
}
