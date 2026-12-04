import test from 'node:test';
import assert from 'node:assert/strict';
import { mountWorkCloth, paintWorkCloth } from '../../src/scripts/work-cloth.js';

function context() {
  return {
    transforms: [], images: [], fail: false,
    setTransform(...matrix) { this.transforms.push(matrix); },
    drawImage(image) { if (this.fail) throw new Error('Canvas unavailable'); this.images.push(image); },
    clearRect() {}, save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, clip() {},
    translate() {}, scale() {}, fillText() {},
  };
}
const event = (type, fields = {}) => Object.assign(new Event(type, { cancelable: true }), fields);

function fixture(t) {
  const frames = new Map(), images = [], urls = new Set(), canvases = [];
  let serial = 0, clock = 0;
  const reduced = Object.assign(new EventTarget(), { matches: false });
  const fine = Object.assign(new EventTarget(), { matches: true });
  const link = new EventTarget();
  const window = new EventTarget();
  const makeElement = () => ({ style: { visibility: '', setProperty() {} }, setAttribute() {}, querySelectorAll: () => [], remove() { this.removed = true; } });
  const svg = { ...makeElement(), tagName: 'svg', viewBox: { baseVal: { width: 760, height: 980 } }, cloneNode: makeElement };
  const host = { querySelector: () => svg, append(canvas) { this.canvas = canvas; } };
  const root = Object.assign(new EventTarget(), {
    dataset: {}, top: 0,
    querySelector: () => host, closest: () => link,
    getBoundingClientRect: () => ({ left: 0, top: root.top, bottom: root.top + 400, width: 300, height: 400 }),
  });
  const document = Object.assign(new EventTarget(), {
    hidden: false, fonts: { ready: Promise.resolve() },
    createElement() { const canvas = { ...makeElement(), context: context(), getContext() { return this.context; } }; canvases.push(canvas); return canvas; },
  });
  const globals = {
    document, window, innerHeight: 800, devicePixelRatio: 1,
    matchMedia: query => query.includes('prefers-reduced-motion') ? reduced : fine,
    requestAnimationFrame: fn => { frames.set(++serial, fn); return serial; },
    cancelAnimationFrame: id => frames.delete(id), IntersectionObserver: undefined,
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    XMLSerializer: class { serializeToString() { return '<svg xmlns="http://www.w3.org/2000/svg"/>'; } },
    Image: class { constructor() { images.push(this); } },
    URL: { createObjectURL() { const url = `blob:${serial++}`; urls.add(url); return url; }, revokeObjectURL(url) { urls.delete(url); } },
  };
  const restore = Object.entries(globals).map(([name, value]) => {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    return () => previous ? Object.defineProperty(globalThis, name, previous) : delete globalThis[name];
  });
  const instance = mountWorkCloth(root);
  t.after(() => { instance.destroy(); restore.forEach(fn => fn()); });
  const move = (fields = {}) => root.dispatchEvent(event('pointermove', { pointerType: 'mouse', clientX: 150, clientY: 210, ...fields }));
  const advance = () => { clock += 36; const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(fn => fn(clock)); };
  async function load() { await Promise.resolve(); await Promise.resolve(); images.at(-1)?.onload(); }
  return { root, host, svg, link, window, document, reduced, fine, frames, images, urls, canvases, instance, move, advance, load };
}

test('the same artwork raster follows a local mesh while the rest pose stays exact', () => {
  const source = {}, ctx = context();
  paintWorkCloth(ctx, source, { sample: () => ({ x: 0, y: 0 }) }, 300, 400);
  assert.ok(ctx.images.length > 200, 'whole artwork is drawn through a mesh');
  assert.ok(ctx.images.every(image => image === source), 'color and stipple cannot separate into independently moving layers');
  assert.ok(ctx.transforms.every(m => m.every(Number.isFinite)));
  assert.ok(ctx.transforms.every(m => Math.abs(m[0] - 1) < 1e-10 && Math.abs(m[3] - 1) < 1e-10 && Math.abs(m[4]) < 1e-10 && Math.abs(m[5]) < 1e-10));
  ctx.transforms.length = 0;
  paintWorkCloth(ctx, source, { sample: (u, v) => ({ x: .025 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI), y: .01 * Math.sin(u * Math.PI) }) }, 300, 400);
  assert.ok(ctx.transforms.some(m => Math.abs(m[4]) > .1));
  assert.ok(new Set(ctx.transforms.map(m => m.map(n => n.toFixed(4)).join(','))).size > 20, 'deformation is local, not a single whole-card transform');
  assert.ok(ctx.transforms.every(m => m.every(Number.isFinite)));
});

test('rasterization is lazy and pointer activity settles even without a pointerleave', async t => {
  const f = fixture(t);
  assert.equal(f.images.length, 0); assert.equal(f.frames.size, 0);
  f.move(); await f.load();
  assert.equal(f.root.dataset.clothReady, 'true'); assert.equal(f.svg.style.visibility, 'hidden');
  assert.equal(f.urls.size, 0, 'raster source URL is promptly revoked');
  assert.ok(f.frames.size > 0);
  let steps = 0;
  while (f.frames.size && steps++ < 700) f.advance();
  assert.equal(f.frames.size, 0, 'a stationary pointer does not keep an animation loop alive');
  assert.ok(steps < 700);
});

test('Canvas failure restores the original SVG and never hides links or content', async t => {
  const f = fixture(t);
  f.host.canvas.context.fail = true;
  f.move(); await f.load();
  assert.equal(f.root.dataset.clothReady, undefined);
  assert.equal(f.svg.style.visibility, '');
  assert.equal(f.host.canvas.style.display, 'none');
  assert.equal(f.frames.size, 0);
  f.move(); assert.equal(f.frames.size, 0, 'a failed surface does not retry indefinitely');
});

test('touch and reduced motion keep the SVG still and native navigation intact', async t => {
  const f = fixture(t);
  f.move({ pointerType: 'touch' }); await Promise.resolve();
  assert.equal(f.images.length, 0);
  for (const interaction of [event('click'), event('keydown', { key: 'Enter' }), event('pointermove', { pointerType: 'touch' })]) {
    assert.equal(f.link.dispatchEvent(interaction), true); assert.equal(interaction.defaultPrevented, false);
  }
  f.move(); await f.load(); f.advance();
  f.reduced.matches = true; f.reduced.dispatchEvent(event('change'));
  assert.equal(f.frames.size, 0); assert.equal(f.svg.style.visibility, '');
  assert.equal(f.root.dataset.clothReady, undefined);
  f.move(); assert.equal(f.frames.size, 0);
  f.reduced.matches = false; f.reduced.dispatchEvent(event('change'));
  assert.equal(f.frames.size, 0, 'changing the preference does not start idle animation');
});

test('hidden, offscreen and BFCache pages suspend drawing; disposal removes the enhancement', async t => {
  const f = fixture(t);
  f.move(); await f.load(); f.advance();
  f.document.hidden = true; f.document.dispatchEvent(event('visibilitychange'));
  assert.equal(f.frames.size, 0);
  f.document.hidden = false; f.document.dispatchEvent(event('visibilitychange'));
  assert.ok(f.frames.size > 0, 'remaining movement resumes after visibility returns');
  f.root.top = 1000; f.window.dispatchEvent(event('scroll'));
  assert.equal(f.frames.size, 0);
  f.root.top = 0; f.window.dispatchEvent(event('scroll')); f.move();
  f.window.dispatchEvent(event('pagehide', { persisted: true }));
  assert.equal(f.frames.size, 0);
  f.window.dispatchEvent(event('pageshow', { persisted: true }));
  assert.ok(f.frames.size > 0);
  f.window.dispatchEvent(event('pagehide', { persisted: false }));
  assert.equal(f.frames.size, 0); assert.equal(f.svg.style.visibility, ''); assert.equal(f.host.canvas.removed, true);
  f.move(); assert.equal(f.frames.size, 0);
});


test('a stale font wait cannot clear the loading guard of a newer raster request', async t => {
  const f = fixture(t);
  let resolveOld, resolveNew, reads = 0;
  const oldFonts = new Promise(resolve => { resolveOld = resolve; });
  const newFonts = new Promise(resolve => { resolveNew = resolve; });
  let fonts = oldFonts;
  Object.defineProperty(f.document.fonts, 'ready', { get() { reads++; return fonts; } });
  f.move();
  assert.equal(reads, 1);
  f.window.dispatchEvent(event('resize'));
  fonts = newFonts;
  f.move();
  assert.equal(reads, 2, 'resize starts exactly one replacement request');
  resolveOld(); await Promise.resolve(); await Promise.resolve();
  f.move();
  assert.equal(reads, 2, 'the stale request cannot allow a duplicate replacement');
  resolveNew(); await Promise.resolve(); await Promise.resolve();
  assert.equal(f.images.length, 1, 'only the current request reaches image creation');
  f.images[0].onload();
  assert.equal(f.root.dataset.clothReady, 'true');
  assert.equal(f.urls.size, 0);
});
