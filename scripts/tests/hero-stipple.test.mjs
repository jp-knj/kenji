import test from 'node:test';
import assert from 'node:assert/strict';
import {createHeroStippleGeometry, createStaticHeroStippleDrawing, HERO_STIPPLE_COLOR} from '../../src/data/hero-stipple.js';
import {createHeroStippleSurface} from '../../src/scripts/hero-stipple.js';
import {createWaterPointMotion} from '../../src/scripts/water-point-motion.js';

test('Hero keeps water around the heading and starts its point transition near the end on every screen', () => {
  for (const [width, height, landing] of [[320, 680, 160], [390, 940, 160], [681, 820, 220], [1440, 1140, 220], [3840, 1140, 220]]) {
    const geometry = createHeroStippleGeometry(width, height);
    assert.equal(geometry.startY, height - landing - 48);
    assert.ok(geometry.points.every(p => p.y - p.halfSize > geometry.startY - 1));
    assert.ok(geometry.points.length < 9000);
    const firstPoints = geometry.points.filter(p => p.y < geometry.startY + 24);
    assert.ok(firstPoints.length > 0 && firstPoints.every(p => p.halfSize < 1));
    assert.ok(geometry.points.some(p => p.halfSize > 3));
    assert.equal(geometry.startY - (height - landing - 96), 48, 'The resting heading retains water space below it');
  }
});

test('round points overlap into the paper plane and the joining rows never move', () => {
  for (const [width, height] of [[320, 680], [390, 780], [768, 900], [1440, 1020], [3840, 1140]]) {
    const g = createHeroStippleGeometry(width, height);
    for (const y of [g.solidY - 8, g.solidY - 1]) {
      const intervals = g.points.filter(p => Math.abs(p.y - y) <= p.halfSize)
        .map(p => {
          assert.equal(p.motionGain, 0);
          assert.equal(g.paints[p.group].alpha, 1);
          assert.equal(g.paints[p.group].color, 'rgb(243, 247, 248)');
          const chord = Math.sqrt(p.halfSize ** 2 - (p.y - y) ** 2);
          return [p.x - chord, p.x + chord];
        }).sort((a, b) => a[0] - b[0]);
      let covered = 0;
      for (const [start, end] of intervals) {
        assert.ok(start <= covered + .001, 'No water-colored holes at the joining edge');
        covered = Math.max(covered, end);
      }
      assert.ok(covered >= width);
    }
    assert.equal(g.solidY, height - 32);
  }
});

test('static drawings preserve transparent gaps and round geometry', () => {
  for (const [width, height] of [[1440, 268], [390, 208]]) {
    const a = createStaticHeroStippleDrawing(width, height);
    assert.deepEqual(a, createStaticHeroStippleDrawing(width, height));
    assert.ok(a.paths.some(p => p.d.includes('a')));
    assert.ok(a.paths.every(p => !p.d.includes('h')));
    assert.ok(a.paths.every(p => !/NaN|Infinity/.test(p.d)));
    assert.ok(a.paths.some(p => p.alpha < .5), 'Early points are translucent');
    assert.equal(a.solidY, height - 32, 'Only the final strip has a solid background');
  }
});

function fixture() {
  const context = {
    ink: [], solids: [], setTransform() {}, beginPath() {}, moveTo() {}, fill() {},
    clearRect() { this.ink = []; this.solids = []; },
    arc(x, y, r) { this.ink.push({x, y, r, alpha: this.globalAlpha, color: this.fillStyle}); },
    fillRect(...bounds) { this.solids.push({bounds, color: this.fillStyle, alpha: this.globalAlpha}); },
  };
  const canvas = {dataset: {}, parentElement: {dataset: {}}, getContext: () => context};
  const renderer = createHeroStippleSurface(canvas), water = createWaterPointMotion();
  const width = 1440, height = 1020, cols = 36, rows = 26;
  const referenceX = new Float32Array(cols * rows), referenceY = new Float32Array(cols * rows);
  const projectedX = new Float32Array(cols * rows), projectedY = new Float32Array(cols * rows);
  for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
    const i = row * cols + col;
    referenceX[i] = -64 + col / (cols - 1) * (width + 128);
    referenceY[i] = -64 + row / (rows - 1) * (height + 128);
  }
  function frame(time) {
    for (let i = 0; i < referenceX.length; i++) {
      const sample = water.sample(referenceX[i], referenceY[i], time, 1);
      projectedX[i] = referenceX[i] + sample.x; projectedY[i] = referenceY[i] + sample.y;
    }
    return {width, height, cols, rows, referenceX, referenceY, projectedX, projectedY, time, dpr: 1.5};
  }
  return {context, canvas, renderer, frame};
}

test('live Hero points use the supplied water pose while the paper plane stays fixed, including pause', () => {
  const f = fixture(); assert.equal(f.renderer.render(f.frame(0)), true);
  const initial = f.context.ink;
  assert.equal(f.canvas.parentElement.dataset.stippleReady, 'true');
  f.renderer.render(f.frame(8));
  assert.notDeepEqual(f.context.ink, initial);
  assert.ok(f.context.ink.every(p => p.y >= 751), 'The upper water area stays clear');
  assert.deepEqual(f.context.solids, [{bounds: [0, 988, 1440, 32], color: HERO_STIPPLE_COLOR, alpha: 1}]);
  const paused = f.context.ink;
  f.renderer.render({...f.frame(8), motion: false});
  assert.deepEqual(f.context.ink, paused);
  f.renderer.destroy(); assert.equal(f.canvas.parentElement.dataset.stippleReady, undefined);
  assert.equal(f.renderer.render(f.frame(10)), false);
});

test('missing or failed Canvas restores the static point transition', t => {
  t.mock.method(console, 'warn', () => {});
  assert.throws(() => createHeroStippleSurface({getContext: () => null}), /Canvas 2D/);
  const f = fixture(); f.renderer.render(f.frame(0));
  f.context.arc = () => { throw new Error('Canvas unavailable'); };
  assert.equal(f.renderer.render(f.frame(3)), false);
  assert.equal(f.canvas.parentElement.dataset.stippleReady, undefined);
  assert.equal(f.renderer.render(f.frame(4)), false);
});

test('photo colors and light-sized points update while paused, recover from missing samples, and keep the paper join', () => {
  const f = fixture(), frame = {...f.frame(0), motion: false}, count = frame.cols * frame.rows;
  f.renderer.render(frame);
  const fallback = f.context.ink;
  const appearance = {palette: [{color: '#38586b', alpha: .86}],
    colorIndex: new Uint8Array(count), radiusScale: new Float32Array(count).fill(1.5)};
  assert.equal(f.renderer.render(frame, appearance), true);
  assert.equal(f.canvas.dataset.stipplePalette, 'image');
  assert.notDeepEqual(f.context.ink, fallback);
  assert.ok(f.context.ink.some(p => p.color === 'rgb(56, 88, 107)'));
  const sampled = f.context.ink;
  f.renderer.render(frame, appearance);
  assert.deepEqual(f.context.ink, sampled);
  assert.equal(f.context.solids[0].color, HERO_STIPPLE_COLOR);
  f.renderer.render(frame, {...appearance, colorIndex: new Uint8Array(1)});
  assert.equal(f.canvas.dataset.stipplePalette, 'water-fallback');
  assert.deepEqual(f.context.ink, fallback);
  const resized = {...frame, width: 1024};
  assert.equal(f.renderer.render(resized, appearance), true);
  assert.equal(f.canvas.dataset.stipplePalette, 'image');
  assert.equal(f.context.solids[0].bounds[2], 1024);
});
