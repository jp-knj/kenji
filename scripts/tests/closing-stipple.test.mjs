import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {setMaxListeners} from 'node:events';
import {createContext, SourceTextModule, SyntheticModule} from 'node:vm';
import * as drawing from '../../src/data/closing-stipple.js';
import * as motion from '../../src/scripts/closing-stipple-motion.js';

async function fixture({noCanvas = false, failDraw = false} = {}) {
  const frames = new Map();
  let nextFrame = 0, now = 0, resize, intersect;
  const box = {left: 0, top: 300, width: 1200, height: 320};
  const context2d = {
    circles: [], rectangles: [],
    setTransform() {}, beginPath() {}, moveTo() {}, fill() {},
    clearRect() { this.circles = []; this.rectangles = []; },
    arc(x, y, radius) {
      if (failDraw) throw new Error('Canvas lost');
      this.circles.push([x, y, radius]);
    },
    fillRect(...rect) { this.rectangles.push([...rect, this.fillStyle, this.globalAlpha]); },
  };
  const canvas = {width: 0, height: 0, getContext: () => noCanvas ? null : context2d};
  const contact = new EventTarget();
  const element = {
    dataset: {}, getBoundingClientRect: () => box,
    querySelector: () => canvas, closest: () => contact,
  };
  const window = Object.assign(new EventTarget(), {devicePixelRatio: 2});
  const document = Object.assign(new EventTarget(), {
    hidden: false, querySelectorAll: () => [element],
  });
  const mobile = Object.assign(new EventTarget(), {matches: false});
  const context = createContext({
    window, document, innerHeight: 800, console: {warn() {}},
    AbortController: class extends AbortController {
      constructor() { super(); setMaxListeners(0, this.signal); }
    },
    getComputedStyle: () => ({getPropertyValue: () => drawing.STIPPLE_SURFACE}),
    matchMedia: () => mobile,
    requestAnimationFrame: callback => { frames.set(++nextFrame, callback); return nextFrame; },
    cancelAnimationFrame: id => frames.delete(id),
    ResizeObserver: class { constructor(callback) { resize = callback; } observe() {} disconnect() {} },
    IntersectionObserver: class { constructor(callback) { intersect = callback; } observe() {} disconnect() {} },
  });
  const source = new SourceTextModule(readFileSync(new URL('../../src/scripts/closing-stipple.js', import.meta.url), 'utf8'), {context});
  await source.link(specifier => {
    const dependency = specifier.endsWith('-motion.js') ? motion : drawing;
    return new SyntheticModule(Object.keys(dependency), function () {
      for (const [name, value] of Object.entries(dependency)) this.setExport(name, value);
    }, {context});
  });
  await source.evaluate();
  const instances = source.namespace.mountClosingStipples();
  const event = (target, type, properties = {}) => target.dispatchEvent(Object.assign(new Event(type), properties));
  return {
    canvas, element, context2d, box, window, document, contact, mobile, frames, instances, event,
    resize: () => resize(), visible: value => intersect([{isIntersecting: value}]),
    flush(delta = 40) {
      now += delta;
      const queued = [...frames.values()]; frames.clear();
      for (const callback of queued) callback(now);
    },
    pointer(properties = {}) {
      const pointerEvent = Object.assign(new Event('pointermove'), {
        clientX: 600, clientY: box.top + 80, pointerType: 'mouse', ...properties,
      });
      eventTarget(pointerEvent, properties.control);
      contact.dispatchEvent(pointerEvent);
    },
  };
}

function eventTarget(event, control) {
  Object.defineProperty(event, 'target', {value: {closest: () => control ? {} : null}});
}

test('the offscreen drawing stays lazy and a quiet visit needs one frame, with no idle loop', async () => {
  const f = await fixture();
  assert.equal(f.canvas.width, 0); assert.equal(f.frames.size, 0);
  assert.equal(f.element.dataset.stippleReady, undefined);
  f.visible(true); assert.equal(f.frames.size, 1); f.flush();
  assert.equal(f.element.dataset.stippleReady, 'true');
  assert.ok(f.context2d.circles.length > 100);
  assert.equal(f.frames.size, 0);
  f.event(f.window, 'scroll'); f.pointer();
  assert.equal(f.frames.size, 0);
});

test('water sways without input at 30fps while the footer seam remains fixed', async () => {
  const f = await fixture(); f.instances[0].setMotion(true); f.visible(true); f.flush();
  const first = f.context2d.circles;
  const seam = f.context2d.rectangles;
  assert.deepEqual(seam, [[0, 288, 1200, 32, drawing.STIPPLE_SURFACE, 1]]);
  f.flush(10);
  assert.equal(f.context2d.circles, first, 'High refresh callbacks do not repaint too soon');
  for (let i = 0; i < 20; i++) f.event(f.window, 'scroll');
  assert.equal(f.frames.size, 1); f.flush(30);
  assert.notDeepEqual(f.context2d.circles, first);
  assert.deepEqual(f.context2d.rectangles, seam);
  assert.equal(f.frames.size, 1);
  const before = f.context2d.circles;
  for (let i = 0; i < 40; i++) f.flush();
  assert.notDeepEqual(f.context2d.circles, before, 'A stationary pointer is not required for the water');
  assert.deepEqual(f.context2d.rectangles, seam);
  assert.equal(f.frames.size, 1, 'There is only one animation loop');
});

test('pointer interaction ignores links and touch, and pausing stops scroll and pointer updates', async () => {
  const f = await fixture(); f.visible(true); f.instances[0].setMotion(true); f.flush();
  const still = f.context2d.circles;
  f.pointer(); f.flush();
  assert.equal(f.element.dataset.stipplePointer, 'active');
  assert.notDeepEqual(f.context2d.circles, still);
  f.pointer({control: true}); f.flush();
  assert.equal(f.element.dataset.stipplePointer, 'off');
  f.pointer({pointerType: 'touch'}); f.flush();
  assert.equal(f.element.dataset.stipplePointer, 'off');
  f.pointer(); f.flush(); f.instances[0].setMotion(false); f.flush();
  assert.equal(f.element.dataset.stipplePointer, 'off');
  const paused = f.context2d.circles, pausedTime = f.element.dataset.stippleTime;
  f.event(f.window, 'scroll'); f.pointer(); assert.equal(f.frames.size, 0);
  f.flush(60_000);
  assert.equal(f.element.dataset.stippleTime, pausedTime);
  f.instances[0].setMotion(true); f.flush();
  assert.deepEqual(f.context2d.circles, paused, 'Resume starts at the frozen water pose');
  f.flush(); assert.notDeepEqual(f.context2d.circles, paused);
});

test('offscreen, hidden and cached pages stop work; resizing preserves the fallback until repaint', async () => {
  const f = await fixture(); f.visible(true); f.instances[0].setMotion(true); f.flush();
  f.event(f.window, 'scroll'); f.visible(false); assert.equal(f.frames.size, 0);
  const width = f.canvas.width;
  f.box.width = 3840; f.resize();
  assert.equal(f.canvas.width, width);
  assert.equal(f.element.dataset.stippleReady, undefined);
  f.visible(true); f.flush();
  assert.ok(f.canvas.width * f.canvas.height < 1_505_000, 'Bitmap budget stays bounded on wide screens');
  f.event(f.window, 'scroll'); f.document.hidden = true; f.event(f.document, 'visibilitychange');
  assert.equal(f.frames.size, 0);
  const hiddenTime = f.element.dataset.stippleTime;
  f.flush(60_000);
  f.document.hidden = false; f.event(f.document, 'visibilitychange'); f.flush();
  assert.equal(f.element.dataset.stippleTime, hiddenTime, 'Hidden time does not advance the water');
  f.event(f.window, 'pagehide', {persisted: true}); f.event(f.window, 'scroll');
  assert.equal(f.frames.size, 0);
  f.flush(60_000); f.event(f.window, 'pageshow'); f.flush();
  assert.equal(f.element.dataset.stippleTime, hiddenTime, 'BFCache restore does not jump ahead');
  assert.equal(f.element.dataset.stippleReady, 'true');
  f.event(f.window, 'pagehide', {persisted: false});
  assert.equal(f.element.dataset.stippleReady, undefined);
  f.event(f.window, 'scroll'); f.pointer(); assert.equal(f.frames.size, 0);
});

test('missing or failed Canvas leaves the static drawing visible', async () => {
  const unavailable = await fixture({noCanvas: true});
  assert.equal(unavailable.instances.length, 0);
  assert.equal(unavailable.element.dataset.stippleReady, undefined);
  const failed = await fixture({failDraw: true}); failed.visible(true); failed.flush();
  assert.equal(failed.element.dataset.stippleReady, undefined);
  assert.equal(failed.element.dataset.stippleMounted, undefined);
  assert.equal(failed.frames.size, 0);
});

test('responsive point fields grow from sparse dots to an opaque, stationary joining area', () => {
  for (const [width, height] of [[320, 240], [390, 240], [768, 240], [1440, 320], [2560, 320]]) {
    const geometry = drawing.createStippleGeometry({width, height});
    assert.ok(geometry.points.length < 24_000, 'Fine grain retains a bounded point budget');
    if (width <= 1440) assert.ok(geometry.joinRadius <= 3.4, 'Ordinary screens use smaller joining dots');
    const visible = geometry.points.filter(p => p.x >= 0 && p.x <= width && p.y >= 0 && p.y <= height);
    const top = visible.filter(p => p.y < height * .2);
    const bottom = visible.filter(p => p.y > height * .8);
    assert.ok(bottom.length > top.length * 2);
    const averageGrowth = points => points.reduce((sum, p) => sum + p.growth, 0) / points.length;
    assert.ok(averageGrowth(bottom) > averageGrowth(top) * 2);
    assert.ok(visible.filter(p => p.y >= geometry.solidY).every(p => p.motionGain === 0));
    const still = drawing.createStaticStippleDrawing(width, height, {mobile: width <= 767});
    assert.equal(still.solidY, height - 32);
    assert.ok(still.paths.every(path => !/NaN|Infinity/.test(path.d)));
    assert.deepEqual(still, drawing.createStaticStippleDrawing(width, height, {mobile: width <= 767}));
  }
  const paints = drawing.createStipplePaints(drawing.STIPPLE_FALLBACK_PALETTE);
  assert.ok(paints.slice(-5).every(paint => paint.color === 'rgb(47, 93, 117)' && paint.alpha === 1));
});

test('slow water samples stay bounded, continuous and fixed at the joining edge', () => {
  const water = motion.createClosingWaterMotion();
  const sample = water.sample(0, 0, 0, 1);
  for (const [x, y] of [[0, 0], [190, 120], [1000, 210], [3840, 320]]) {
    assert.deepEqual(water.sample(x, y, 0, 1), {x: 0, y: 0, radius: 1});
    for (let time = 0; time < 600; time += 1.7) {
      const a = {...water.sample(x, y, time, 1)};
      assert.ok(Math.abs(a.x) <= 6.4 && Math.abs(a.y) <= 7.8);
      assert.ok(a.radius >= .91 && a.radius <= 1.09);
      const b = water.sample(x, y, time + 1 / 30, 1);
      assert.equal(b, sample, 'No per-point allocation in the animation loop');
      assert.ok(Math.hypot(b.x - a.x, b.y - a.y) < .06, 'Adjacent frames drift without jolts');
      const edge = water.sample(x, y, time, 0);
      assert.ok(edge.x === 0 && edge.y === 0 && edge.radius === 1);
    }
  }
});
