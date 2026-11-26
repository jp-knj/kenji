#!/usr/bin/env node
/** Rebuild static versions of the same point shapes, without Canvas or network access. */
import {writeFile} from 'node:fs/promises';
import {createProfileTargets, languageComposition, rand, POINT_COUNT} from '../public/profile-shapes.js';
for (const [key, sourceWidth, sourceHeight] of [['letters',1040,360], ['city',1040,572], ['city-medium',780,660], ['city-compact',350,440], ['language',800,440], ['language-compact',400,560]]) {
  const scene = key.split('-')[0], points = createProfileTargets(sourceWidth, sourceHeight)[scene];
  const layout = scene === 'language' ? languageComposition(sourceWidth, sourceHeight) : null;
  const bands = new Map();
  for (let i = 0; i < POINT_COUNT; i++) {
    const at = i * 3;
    const x = layout ? (points[at] * sourceWidth - layout.left) / layout.scale : points[at] * sourceWidth;
    const y = layout ? (points[at+1] * sourceHeight - layout.top) / layout.scale : points[at+1] * sourceHeight;
    const radiusBand = Math.min(3, Math.floor(rand(i) * 4));
    const opacityBand = Math.round(points[at+2] * 10);
    const color = scene !== 'language' && i % 9 < 3 ? '#2f5d75' : '#416a9a';
    const band = `${color},${radiusBand},${opacityBand}`;
    if (!bands.has(band)) bands.set(band, []);
    // Each zero-length, round-capped subpath is one dot. No subpaths connect.
    bands.get(band).push(`M${x.toFixed(2)} ${y.toFixed(2)}h0`);
  }
  const body = [...bands].map(([band, dots]) => {
    const [color, radiusBand, opacityBand] = band.split(',');
    const diameter = 2.5 * (.915 + Number(radiusBand) * .07);
    // Keep dots legible when the letter silhouette scales down on a phone.
    return `<path d="${dots.join('')}" stroke="${color}" stroke-width="${diameter.toFixed(2)}" opacity="${Number(opacityBand)/10}" vector-effect="non-scaling-stroke"/>`;
  }).join('');
  const w = sourceWidth, h = sourceHeight;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid meet"><g fill="none" stroke-linecap="round">${body}</g></svg>\n`;
  await writeFile(new URL(`../public/assets/profile/${key}.svg`, import.meta.url), svg);
}
