import { writeFileSync } from 'node:fs';
import { makeLandscape } from '../src/scripts/profile-landscape.js';
import { createCityGeometry } from '../src/scripts/profile-scene-geometry.js';
import { profileModel } from '../src/data/profile-model.js';

const width = 1440, height = 1080;
const geometry = createCityGeometry(profileModel.points, {x: 144, y: 80, width: 1152, height: 900});
const project = geometry.project;
const landscape = makeLandscape(width, height, project, {compact: false, feet: geometry.feet});
const points = [...profileModel.points, ...landscape.additionalPoints];
const out = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 1080" fill="none"><title>杭州の水辺</title><rect width="1440" height="1080" fill="#edf4f8"/>'];
out.push(`<path d="M0 ${landscape.waterlineY.toFixed(1)}H1440V1080H0Z" fill="#e8f1f6"/>`);
for (const hill of landscape.hills) {
  const d = hill.points.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('') + 'Z';
  out.push(`<path d="${d}" fill="rgb(${hill.color.map(v=>Math.round(v*255)).join(',')})" opacity="${hill.opacity}"/>`);
}
for (const [i, p] of points.entries()) {
  const [x, y] = i < profileModel.points.length ? geometry.point(p) : project(p[0], p[1], p[2]);
  out.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.25" fill="#2f5d75" opacity="${p[3].toFixed(2)}"/>`);
}
const bank = landscape.foreground.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('') + 'Z';
out.push('<defs><linearGradient id="foreground-water" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#dfeef3"/><stop offset="1" stop-color="#edf4f8"/></linearGradient></defs>');
out.push(`<path d="${bank}" fill="url(#foreground-water)"/></svg>`);
writeFileSync(new URL('../public/assets/profile/hangzhou-static.svg', import.meta.url), out.join(''));
console.log(`Static landscape: ${points.length} points, no mirrored geometry.`);
