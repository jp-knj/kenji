#!/usr/bin/env node
/** Rebuild static versions of the same point shapes, without Canvas or network access. */
import {writeFile} from 'node:fs/promises';
import {createProfileTargets, languageLayout, rand, POINT_COUNT} from '../public/profile-shapes.js';
const width = 1040, height = 360, targets = createProfileTargets(width, height);
const layouts = languageLayout(width);
for (const [key, start, end] of [['letters',0,1600], ['city',0,1600], ['visual',0,533], ['software',533,1066], ['languages',1066,POINT_COUNT]]) {
  const group = key === 'visual' ? 0 : key === 'software' ? 1 : key === 'languages' ? 2 : -1;
  const points = targets[group < 0 ? key : 'language'];
  let body = '';
  for (let i = start; i < end; i++) {
    const at = i * 3, layout = layouts[group];
    const x = group < 0 ? points[at] * width : (points[at] - layout.x) * width / layout.size * 240 + 120;
    const y = group < 0 ? points[at+1] * height : (points[at+1] - layout.y) * height / layout.size * 240 + 100;
    const radius = 1.1 * (.82 + rand(i) * .4) * (group < 0 ? 1 : 240 / layout.size);
    const color = group < 0 ? i % 9 < 3 ? '#2f5d75' : '#6288c2' : '#416a9a';
    body += `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${radius.toFixed(2)}" fill="${color}" opacity="${points[at+2].toFixed(2)}"/>`;
  }
  const w = group < 0 ? width : 240, h = group < 0 ? height : 200;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="${key === 'city' ? 'none' : 'xMidYMid meet'}">${body}</svg>\n`;
  await writeFile(new URL(`../public/assets/profile/${key}.svg`, import.meta.url), svg);
}
