import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext, SourceTextModule, SyntheticModule} from 'node:vm';
import {setMaxListeners} from 'node:events';
import * as waterMotion from '../../src/scripts/water-point-motion.js';
import {createHeroStippleSurface} from '../../src/scripts/hero-stipple.js';

async function fixture({width = 1440, height = 800, fineWater = true, reducedMotion = false, photograph = true, drawPoints = true, transition = false} = {}) {
  const queue = new Map(), box = {left: 0, top: 0, width, height};
  let id = 0, now = 0, resize, intersection, frameData, appearance;
  const context2d = {
    dots: [], setTransform() {}, beginPath() {}, moveTo() {}, fill() {},
    clearRect() { this.dots = []; },
    arc(x, y, radius) { this.dots.push({x, y, radius, alpha: this.globalAlpha, color: this.fillStyle}); },
    rect(x, y, width, height) { this.dots.push({x: x + width / 2, y: y + height / 2, radius: width / 2, alpha: this.globalAlpha, color: this.fillStyle}); },
    fillRect() {},
  };
  class Canvas extends EventTarget {
    dataset = {};
    parentElement = {dataset: {}};
    getContext() { return context2d; }
    getBoundingClientRect() { return box; }
  }
  const canvas = new Canvas(), document = Object.assign(new EventTarget(), {hidden: false});
  const reduced = Object.assign(new EventTarget(), {matches: reducedMotion});
  const context = createContext({
    document, window: {devicePixelRatio: 2}, HTMLCanvasElement: Canvas, console, CustomEvent,
    performance: {now: () => now},
    AbortController: class extends AbortController {
      constructor() { super(); setMaxListeners(0, this.signal); }
    },
    matchMedia: () => reduced,
    requestAnimationFrame: callback => { queue.set(++id, callback); return id; },
    cancelAnimationFrame: key => queue.delete(key),
    ResizeObserver: class { constructor(callback) { resize = callback; } observe() {} disconnect() {} },
    IntersectionObserver: class { constructor(callback) { intersection = callback; } observe() {} disconnect() {} },
  });
  const module = new SourceTextModule(readFileSync(new URL('../../src/scripts/cloth-field.js', import.meta.url), 'utf8'), {context});
  await module.link(() => new SyntheticModule(Object.keys(waterMotion), function () {
    for (const [name, value] of Object.entries(waterMotion)) this.setExport(name, value);
  }, {context}));
  await module.evaluate();
  const stipple = transition ? createHeroStippleSurface(canvas) : null;
  const instance = module.namespace.mountClothField(canvas, {
    coverage: 'hero', fineWater, drawPoints,
    getAppearance(frame) {
      if (!photograph) return null;
      const count = frame.cols * frame.rows;
      if (appearance?.colorIndex.length !== count) appearance = {
        palette: [{color: '#6288a3', alpha: .8}],
        colorIndex: new Uint8Array(count), radiusScale: new Float32Array(count).fill(1.2),
      };
      return appearance;
    },
    onFrame(frame) { frameData = frame; stipple?.render(frame); },
  });
  return {
    instance, canvas, context2d, queue, box, document, reduced,
    get frame() { return frameData; },
    resize: () => resize(),
    visible: value => intersection([{isIntersecting: value}]),
    step(delta = 34) {
      now += delta;
      const callbacks = [...queue.values()]; queue.clear();
      for (const callback of callbacks) callback(now);
    },
  };
}

const average = values => values.reduce((sum, value) => sum + value, 0) / values.length;

test('the Hero transition replaces whole-surface ink and shares the existing pause and frame clock', async () => {
  const f = await fixture({height: 1020, drawPoints: false, transition: true});
  assert.equal(f.canvas.parentElement.dataset.stippleReady, 'true');
  assert.ok(f.context2d.dots.length > 100);
  assert.ok(f.context2d.dots.every(p => p.y > 751));
  for (let i = 0; i < 20; i++) f.step();
  assert.equal(f.queue.size, 1);
  assert.equal(Number(f.canvas.dataset.stippleTime), Number(f.frame.time.toFixed(3)));
  f.instance.setMotion(false); const dots = f.context2d.dots;
  f.step(60_000); assert.equal(f.queue.size, 0);
  f.instance.invalidate(); f.step(); assert.deepEqual(f.context2d.dots, dots);
  f.instance.destroy();
});

test('fine Hero grain is smaller and paler while the photograph retains its rectangular UV grid', async () => {
  const fine = await fixture(), legacy = await fixture({fineWater: false});
  const newDots = fine.context2d.dots, oldDots = legacy.context2d.dots;
  assert.ok(average(newDots.map(p => p.radius)) < average(oldDots.map(p => p.radius)) * .6);
  assert.ok(average(newDots.map(p => p.alpha)) < average(oldDots.map(p => p.alpha)) * .7);
  assert.ok(newDots.every(p => p.color === '#6288a3'), 'Color still comes from the photograph');
  assert.ok(newDots.length > oldDots.length, 'Finer spacing keeps the small grain present');
  const {cols, rows, referenceX, referenceY} = fine.frame;
  for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
    const i = row * cols + col;
    assert.equal(referenceX[i], referenceX[col]);
    assert.equal(referenceY[i], referenceY[row * cols]);
  }
  const rowStep = referenceY[cols] - referenceY[0];
  const irregular = newDots.filter(p => {
    const row = Math.round((p.y - referenceY[0]) / rowStep);
    return Math.abs(p.y - referenceY[row * cols]) > .3;
  });
  assert.ok(irregular.length > newDots.length * .7, 'Only painted dots gain organic offsets');
  assert.ok(Math.max(...newDots.map(p => p.radius)) / Math.min(...newDots.map(p => p.radius)) > 1.4);
  fine.instance.destroy(); legacy.instance.destroy();
});

test('Hero uses the same slow water field as Footer and keeps one clock for the photograph', async () => {
  const f = await fixture(), water = waterMotion.createWaterPointMotion();
  const references = f.frame.referenceX;
  f.step();
  const before = f.instance.getState();
  f.step(10); assert.equal(f.instance.getState().frames, before.frames);
  f.step(24); assert.equal(f.instance.getState().frames, before.frames + 1);
  for (let tick = 0; tick < 40; tick++) f.step();
  const frame = f.frame;
  assert.equal(frame.referenceX, references, 'Image sampling retains the same reference buffer');
  assert.equal(frame.time, f.instance.getState().time);
  assert.equal(f.queue.size, 1);
  let moved = 0, independent = 0;
  for (let i = 0; i < frame.referenceX.length; i += 31) {
    const swell = water.sample(frame.referenceX[i], frame.referenceY[i], frame.time, 1);
    assert.ok(Math.abs(frame.projectedX[i] - frame.referenceX[i] - swell.x) < .001);
    assert.ok(Math.abs(frame.projectedY[i] - frame.referenceY[i] - swell.y) < .001);
    if (Math.abs(swell.x) + Math.abs(swell.y) > .2) moved++;
    if (Math.abs(frame.projectedX[i] - frame.imageProjectedX[i]) > .2) independent++;
  }
  assert.ok(moved > 20 && independent > 20);
  f.instance.destroy(); assert.equal(f.queue.size, 0);
});

test('Hero pause, reduced motion and visibility keep fine water quiet without a resume jump', async () => {
  const f = await fixture(); for (let i = 0; i < 10; i++) f.step();
  f.instance.setMotion(false);
  const paused = f.context2d.dots, time = f.instance.getState().time;
  f.step(60_000); assert.equal(f.queue.size, 0); assert.equal(f.instance.getState().time, time);
  f.instance.invalidate(); f.step();
  assert.deepEqual(f.context2d.dots, paused, 'Asset updates during pause retain the current pose');
  f.instance.setMotion(true); f.step();
  assert.ok(f.instance.getState().time - time < .05);
  f.visible(false); const offscreen = f.instance.getState().time; f.step(60_000);
  assert.equal(f.queue.size, 0); f.visible(true); f.step();
  assert.ok(f.instance.getState().time - offscreen < .05);
  f.document.hidden = true; f.document.dispatchEvent(new Event('visibilitychange'));
  const hidden = f.instance.getState().time; f.step(60_000);
  assert.equal(f.queue.size, 0);
  f.document.hidden = false; f.document.dispatchEvent(new Event('visibilitychange')); f.step();
  assert.ok(f.instance.getState().time - hidden < .05);
  f.instance.destroy();
  const quiet = await fixture({reducedMotion: true}); quiet.step();
  assert.equal(quiet.instance.getState().time, 0); assert.equal(quiet.queue.size, 0);
  assert.equal(quiet.instance.pulse(.5, .5), false);
  quiet.instance.destroy();
});

test('fine Hero ripples are bounded and never expose the canvas edges', async () => {
  const f = await fixture(), water = waterMotion.createWaterPointMotion();
  for (let i = 0; i < 12; i++) f.instance.pulse(.4 + i * .02, .5, 1.6);
  assert.equal(f.instance.getState().ripples, 5);
  for (let i = 0; i < 12; i++) f.step();
  const frame = f.frame;
  let response = 0;
  for (let i = 0; i < frame.referenceX.length; i++) {
    const swell = water.sample(frame.referenceX[i], frame.referenceY[i], frame.time, 1);
    const dx = frame.projectedX[i] - frame.referenceX[i] - swell.x;
    const dy = frame.projectedY[i] - frame.referenceY[i] - swell.y;
    assert.ok(Math.hypot(dx, dy) <= 6.17);
    response = Math.max(response, Math.hypot(dx, dy));
  }
  assert.ok(response > 1, 'Input waves remain perceptible');
  assert.ok(frame.projectedX[0] < 0 && frame.projectedY[0] < 0);
  assert.ok(frame.projectedX.at(-1) > frame.width && frame.projectedY.at(-1) > frame.height);
  f.instance.destroy();
});

test('portrait and ultrawide Hero canvases bound their grain and bitmap budgets, including fallback colors', async () => {
  for (const [width, height] of [[320, 650], [390, 780], [1920, 920], [3840, 920]]) {
    const f = await fixture({width, height, photograph: false}); f.step();
    assert.ok(f.instance.getState().points <= 9000);
    assert.ok(f.canvas.width * f.canvas.height < 3_005_000);
    assert.ok(f.context2d.dots.every(p => Number.isFinite(p.radius) && p.radius > 0 && p.radius < 1));
    const time = f.instance.getState().time;
    f.instance.setMotion(false); f.box.width += 80; f.resize(); f.step();
    assert.equal(f.instance.getState().time, time);
    assert.equal(f.queue.size, 0);
    f.instance.destroy();
  }
});
