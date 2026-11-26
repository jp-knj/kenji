#!/usr/bin/env node
/**
 * Rebuild the two original, photograph-free Water Field illustrations.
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
  diagram: '#eaf2f5',
};
const TAU = Math.PI * 2;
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

function makeLayers() {
  const points = [];
  const columns = 53;
  const rows = 27;

  for (let row = 0; row < rows; row += 1) {
    const v = row / (rows - 1);
    for (let column = 0; column < columns; column += 1) {
      const u = column / (columns - 1);
      const wave = 13 * Math.sin(TAU * (0.9 * u - 0.28 * v))
        + 7 * Math.sin(TAU * (0.65 * v + 0.22 * u));
      const x = 300 + 554 * u - 153.6 * v + 0.22 * wave;
      const y = 105 + 55.4 * u + 107.2 * v - wave;
      const depth = clamp(0.2 + 0.54 * v + 0.2 * (Math.cos(3 * u - v) + 1) / 2);
      points.push({ x, y, depth });
    }
  }

  // All essential content stays within x=140..860, including the flow arrows.
  // This survives the 1.65:1 mobile crop of the original 2:1 illustration.
  const definitions = `<linearGradient id="water-shade" x1="0" y1="0" x2="1" y2="1">
  <stop stop-color="${palette.blue}" stop-opacity="0.02"/>
  <stop offset="1" stop-color="${palette.blue}" stop-opacity="0.16"/>
</linearGradient>
<clipPath id="water-edge"><rect width="554" height="320" rx="8"/></clipPath>
<marker id="flow-tip" markerWidth="7" markerHeight="7" viewBox="0 0 8 8" refX="6.5" refY="4" orient="auto">
  <path d="M1.5 1.5L6.5 4L1.5 6.5" fill="none" stroke="${palette.blue}" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/>
</marker>`;

  return document({
    width: 1000,
    height: 500,
    name: 'Water Field — one scene, two rhythms',
    description: 'Two separate floating surfaces: an upper mesh of blue points and a lower plane of soft light. A curved arrow above and a straight flowing arrow below suggest independent movement.',
    definitions,
    body: `<rect width="1000" height="500" fill="${palette.diagram}"/>
<g transform="matrix(1 .1 -.48 .335 300 260)">
  <g clip-path="url(#water-edge)">
    <rect width="554" height="320" fill="${palette.mist}"/>
    <rect width="554" height="320" fill="url(#water-shade)"/>
    <path d="M-30 54C55 5 113 50 175 18S313 10 345 35S385 74 449 59S556 33 590 74V151C516 172 480 124 413 153S291 201 230 161S117 117 60 150S-10 163-30 148Z" fill="${palette.paper}" opacity="0.92"/>
    <path d="M-30 257C31 215 53 245 112 223S197 218 243 246S316 263 363 235S470 199 513 218S556 227 590 208V350H-30Z" fill="${palette.paper}" opacity="0.72"/>
    <path d="M-20 183C85 164 149 210 231 214S374 167 457 176S527 194 580 174" fill="none" stroke="${palette.paper}" stroke-width="9" opacity="0.42"/>
  </g>
  <rect width="554" height="320" rx="8" fill="none" stroke="${palette.blue}" stroke-opacity="0.16" stroke-width="1.2" vector-effect="non-scaling-stroke"/>
</g>
<g fill="none" stroke="${palette.blue}" stroke-linecap="round">
${dotPaths(points, { minWidth: 1.3, maxWidth: 2.55, minOpacity: 0.36, maxOpacity: 0.84 })}
</g>
<g fill="none" stroke="${palette.blue}" stroke-width="1.5" stroke-linecap="round" opacity="0.65">
  <path d="M685 74C625 45 562 45 505 67" marker-end="url(#flow-tip)"/>
  <path d="M648 449L320 416" marker-end="url(#flow-tip)"/>
</g>`,
  });
}

await mkdir(outputDirectory, { recursive: true });
for (const [filename, contents] of [
  ['water-field-points.svg', makePoints()],
  ['water-field-layers.svg', makeLayers()],
]) {
  const output = new URL(filename, outputDirectory);
  await writeFile(output, contents, 'utf8');
  console.log(`${fileURLToPath(output)} (${Buffer.byteLength(contents)} bytes)`);
}
