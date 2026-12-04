import test from 'node:test';
import assert from 'node:assert/strict';
import { drawLiquidStippleStill } from '../../src/scripts/liquid-stipple.js';
import { defaultInkPalette } from '../../src/scripts/ink-palette.js';
import { pageLiquidShaders } from '../../src/scripts/page-liquid-shaders.js';

function print(theme = 'blue', tone = 0, palette = defaultInkPalette) {
  let background;
  const marks = [];
  const context = {
    createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4) }),
    putImageData(image) { background = image.data; },
    beginPath() {}, fill() {},
    arc(x, y, radius) { marks.push({ x, y, radius, color: this.fillStyle }); },
  };
  const source = new Uint8ClampedArray(100 * 80 * 4).fill(tone);
  drawLiquidStippleStill(context, source, 100, 80, 200, theme, palette);
  assert.ok(source.every(value => value === tone), 'Printing does not mutate the source image');
  return { background, marks };
}

test('the resting cloth is deterministic and keeps its brand material across source photographs', () => {
  const dark = print('blue', 0);
  const light = print('blue', 255);
  assert.deepEqual(dark, light, 'Resting folds and pigment must not depend on photographic brightness');
  assert.deepEqual(dark, print('blue', 0), 'Grain and dots stay attached instead of being randomized per frame');
  assert.ok(dark.marks.length > 300);
  assert.ok(dark.background.every((value, i) => i % 4 !== 3 || value === 255));
});

test('paper material leaves more quiet space than the Hero material', () => {
  const hero = print('blue');
  const paper = print('paper');
  assert.ok(paper.marks.length < hero.marks.length / 2);
  const luminance = pixels => pixels.reduce((sum, value, i) => sum + (i % 4 === 3 ? 0 : value), 0);
  assert.ok(luminance(paper.background) > luminance(hero.background) * 1.7);
  assert.ok(paper.marks.every(mark => Number(mark.color.match(/,([^,]+)\)$/)[1]) < .1));
});

test('fallback colors derive from the supplied palette and retain bounded marks', () => {
  const grayscale = Object.fromEntries(Object.keys(defaultInkPalette).map(key => [key, [120, 120, 120]]));
  const rendered = print('blue', 0, grayscale);
  for (let i = 0; i < rendered.background.length; i += 4) {
    assert.equal(rendered.background[i], rendered.background[i + 1]);
    assert.equal(rendered.background[i + 1], rendered.background[i + 2]);
  }
  assert.ok(rendered.marks.every(({ x, y, radius }) => [x, y, radius].every(Number.isFinite) && radius > 0 && radius < 2));
});

// These words are reserved by GLSL ES or later GLSL versions, even when a driver
// does not expose the corresponding feature (for example tessellation patch).
test('generated material shaders avoid reserved local names in WebGL 1 and 2', () => {
  const reservedNames = new Set(`patch sample input output filter common partition active asm class union enum
    typedef template this packed goto inline noinline volatile public static extern external interface
    flat smooth noperspective centroid buffer shared coherent restrict readonly writeonly resource
    namespace using sizeof cast row_major superp unsigned long short half fixed`.split(/\s+/));
  for (const webgl2 of [false, true]) for (const derivatives of [false, true]) {
    const { fragment, vertex } = pageLiquidShaders(webgl2, 'highp', derivatives);
    for (const source of [fragment, vertex]) {
      const declarations = source.matchAll(/\b(?:float|int|bool|vec[234]|mat[234]|sampler2D)\s+([A-Za-z_]\w*)/g);
      for (const [, name] of declarations) assert.ok(!reservedNames.has(name), `Reserved GLSL identifier: ${name}`);
    }
  }
});
