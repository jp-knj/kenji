#!/usr/bin/env node
/** Rebuild static versions of the same point shapes, without Canvas or network access. */
import {writeFile} from 'node:fs/promises';
import {createProfileTargets, languageLayout, rand, POINT_COUNT, LANGUAGE_POINT_COUNT} from '../public/profile-shapes.js';
const width = 1040, height = 360, targets = createProfileTargets(width, height);
const layouts = languageLayout(width);
for (const [key, start, end] of [['letters',0,POINT_COUNT], ['city',0,POINT_COUNT], ['city-medium',0,POINT_COUNT], ['city-compact',0,POINT_COUNT], ['visual',0,LANGUAGE_POINT_COUNT], ['software',LANGUAGE_POINT_COUNT,LANGUAGE_POINT_COUNT*2], ['languages',LANGUAGE_POINT_COUNT*2,POINT_COUNT]]) {
  const group = key === 'visual' ? 0 : key === 'software' ? 1 : key === 'languages' ? 2 : -1;
  const [sourceWidth, sourceHeight] = ({city: [1040,572], 'city-medium': [780,660], 'city-compact': [350,440]})[key] ?? [width,height];
  const points = key.startsWith('city') ? createProfileTargets(sourceWidth, sourceHeight).city : targets[group < 0 ? key : 'language'];
  const bands = new Map();
  for (let i = start; i < end; i++) {
    const at = i * 3, layout = layouts[group];
    const x = group < 0 ? points[at] * sourceWidth : (points[at] - layout.x) * width / layout.size * 240 + 120;
    const y = group < 0 ? points[at+1] * sourceHeight : (points[at+1] - layout.y) * height / layout.size * 240 + 100;
    const radiusBand = Math.min(3, Math.floor(rand(i) * 4));
    const opacityBand = Math.round(points[at+2] * 10);
    const color = group < 0 && i % 9 < 3 ? '#2f5d75' : '#416a9a';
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
  const w = group < 0 ? sourceWidth : 240, h = group < 0 ? sourceHeight : 200;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid meet"><g fill="none" stroke-linecap="round">${body}</g></svg>\n`;
  await writeFile(new URL(`../public/assets/profile/${key}.svg`, import.meta.url), svg);
}
