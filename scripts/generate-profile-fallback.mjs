import { writeFileSync } from 'node:fs';
import { makeLandscape } from '../src/scripts/profile-landscape.js';
import { createCityGeometry } from '../src/scripts/profile-scene-geometry.js';
import { createProfileWaterReflection } from '../src/scripts/profile-water-reflection.js';
import { profileModel } from '../src/data/profile-model.js';

const width = 1440, height = 1080;
const reflection = createProfileWaterReflection();
const geometry = createCityGeometry(profileModel.points, {x: 144, y: 80, width: 1152, height: 900});
const project = geometry.project;
const landscape = makeLandscape(width, height, project, {compact: false});
const points = [...profileModel.points, ...landscape.additionalPoints];
const out = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 1080" fill="none"><title>水面に映る杭州</title><rect width="1440" height="1080" fill="#edf4f8"/>'];
out.push(`<path d="M0 80H1440V1080H0Z" fill="#e8f1f6"/>`);
for (const hill of landscape.hills) {
  const d = hill.points.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('') + 'Z';
  out.push(`<path d="${d}" fill="rgb(${hill.color.map(v=>Math.round(v*255)).join(',')})" opacity="${hill.opacity * .45}"/>`);
}
for (const [i, p] of points.entries()) {
  const [x, y] = i < profileModel.points.length ? geometry.point(p) : project(p[0], p[1], p[2]);
  const water = reflection.sample(y, 0, 1152, 80);
  out.push(`<circle cx="${(x + water.x).toFixed(1)}" cy="${y.toFixed(1)}" r="${(1.95 * water.radius).toFixed(2)}" fill="#2f5d75" opacity="${(p[3] * water.alpha).toFixed(2)}"/>`);
}
out.push('</svg>');
writeFileSync(new URL('../public/assets/profile/hangzhou-static.svg', import.meta.url), out.join(''));
console.log(`Static landscape: ${points.length} points, upright water reflection.`);
