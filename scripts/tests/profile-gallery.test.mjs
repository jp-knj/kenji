import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {setMaxListeners} from 'node:events';
import {createContext, SourceTextModule, SyntheticModule} from 'node:vm';
import * as field from '../../src/scripts/photo-particle-field.js';

async function fixture({motion = true, reduced = false, width = 1320, failedImage = false, failedCanvas = false, failedPaint = false} = {}) {
  const callbacks = new Map(), renders = [];
  let next = 0, now = 0, intersection, resized, backend, unavailable;
  class Element extends EventTarget {
    dataset = {}; attributes = new Map(); hidden = false; inert = false; textContent = ''; scrollLeft = 0;
    setAttribute(k, v) { this.attributes.set(k, String(v)); }
    getAttribute(k) { return this.attributes.get(k); }
    removeAttribute(k) { this.attributes.delete(k); }
    scrollTo({left}) { this.scrollLeft = left; }
    contains(element) { return element === this; }
    setPointerCapture(id) { this.capture = id; }
    hasPointerCapture(id) { return this.capture === id; }
    releasePointerCapture() { this.capture = null; }
  }
  const root = new Element(), stage = new Element(), canvas = new Element(), list = new Element();
  const box = {width, height: 500, cardWidth: 320, cardHeight: 400, gap: 60};
  stage.getBoundingClientRect = () => ({width: box.width, height: box.height});
  const images = Array.from({length: 6}, (_, i) => Object.assign(new Element(), {complete: true, naturalWidth: failedImage ? 0 : 1024, alt: `Image ${i}`, decode: async () => {}}));
  const items = images.map((image, i) => {
    const item = new Element(); item.dataset.scene = ['letters', 'city', 'language'][Math.floor(i / 2)];
    item.querySelector = () => image;
    item.getBoundingClientRect = () => ({left: i * (box.cardWidth + box.gap), right: i * (box.cardWidth + box.gap) + box.cardWidth, width: box.cardWidth, height: box.cardHeight});
    return item;
  });
  const topics = ['letters', 'city', 'language'].map(name => { const e = new Element(); e.dataset.profileScene = name; return e; });
  const panels = ['letters', 'city', 'language'].map(name => { const e = new Element(); e.dataset.profilePanel = name; return e; });
  const controls = Object.fromEntries(['controls', 'topics', 'count', 'status', 'pause', 'pause-label', 'prev', 'next'].map(key => [key, new Element()]));
  root.querySelector = selector => ({'[data-gallery-stage]': stage, '[data-gallery-canvas]': canvas, '[data-gallery-images]': list,
    ...Object.fromEntries(Object.entries(controls).map(([key, value]) => [`[data-gallery-${key}]`, value]))})[selector];
  root.querySelectorAll = selector => ({'[data-gallery-image]': items, '[data-profile-scene]': topics, '[data-profile-panel]': panels})[selector] || [];
  const window = Object.assign(new EventTarget(), {devicePixelRatio: 2});
  const document = Object.assign(new EventTarget(), {hidden: false});
  const media = Object.assign(new EventTarget(), {matches: reduced});
  const rendererModule = {createPhotoParticleRenderer(_canvas, _images, {onUnavailable}) {
    if (failedCanvas) throw new Error('No canvas');
    unavailable = onUnavailable;
    backend = {backend: 'webgl2', destroyed: false, resize(value) { this.layout = value; return true; },
      render(value) { if (failedPaint) { onUnavailable(); return false; } renders.push({...value}); return true; }, destroy() { this.destroyed = true; }};
    return backend;
  }};
  const context = createContext({window, document, console, matchMedia: () => media,
    AbortController: class extends AbortController { constructor() { super(); setMaxListeners(0, this.signal); } },
    requestAnimationFrame(callback) { callbacks.set(++next, callback); return next; }, cancelAnimationFrame: id => callbacks.delete(id),
    IntersectionObserver: class { constructor(fn) { intersection = fn; } observe() {} disconnect() {} },
    ResizeObserver: class { constructor(fn) { resized = fn; } observe() {} disconnect() {} },
  });
  const source = new SourceTextModule(readFileSync(new URL('../../src/scripts/profile-gallery.js', import.meta.url), 'utf8'), {context});
  await source.link(name => {
    const dep = name.includes('renderer') ? rendererModule : field;
    return new SyntheticModule(Object.keys(dep), function () { for (const [key, value] of Object.entries(dep)) this.setExport(key, value); }, {context});
  });
  await source.evaluate();
  const api = source.namespace.mountProfileGallery(root, {motion});
  const event = (target, type, props = {}) => { const e = Object.assign(new Event(type, {cancelable: true}), props); target.dispatchEvent(e); return e; };
  return {api, root, stage, list, panels, topics, controls, window, document, media, box, renders, callbacks, event,
    get backend() { return backend; }, fail: () => unavailable(), resize: () => resized(),
    async visible(value) { intersection([{isIntersecting: value}]); await new Promise(setImmediate); },
    step(ms = 40) { now += ms; const batch = [...callbacks.values()]; callbacks.clear(); for (const cb of batch) cb(now); },
    pointer(type, x, y = 100) { return event(stage, type, {pointerId: 1, clientX: x, clientY: y, isPrimary: true, button: 0, pointerType: 'touch'}); },
  };
}

test('the 0.6x gallery starts lazily and only hides the real photos after a successful paint', async () => {
  for (const width of [1320, 390]) {
    const f = await fixture({width});
    assert.equal(f.backend, undefined); assert.equal(f.list.inert, false);
    await f.visible(true); assert.equal(f.list.inert, false); f.step();
    assert.equal(f.list.inert, true); assert.equal(f.root.dataset.galleryMode, 'canvas');
    for (let i = 0; i < 25; i++) f.step();
    assert.ok(Math.abs(f.api.getState().offset - field.galleryFlowSpeed(width)) < .00001);
    assert.equal(f.callbacks.size, 1); f.api.destroy();
  }
});

test('quiet and reduced-motion visitors can navigate instantly without an animation loop', async () => {
  for (const options of [{motion: false}, {reduced: true}]) {
    const f = await fixture(options); await f.visible(true); f.step();
    f.event(f.controls.next, 'click'); f.step(); f.event(f.controls.next, 'click'); f.step();
    assert.equal(f.api.getState().active, 2); assert.equal(f.api.getState().time, 0); assert.equal(f.callbacks.size, 0);
    assert.equal(f.panels[1].hidden, false); assert.equal(f.panels[0].inert, true);
    assert.equal(f.topics[1].getAttribute('aria-pressed'), 'true');
    assert.equal(f.controls.status.textContent, '3 / 6。Image 2'); f.api.destroy();
  }
});

test('pause freezes the entire pose, while explicit navigation remains available', async () => {
  const f = await fixture(); await f.visible(true); f.step();
  for (let i = 0; i < 10; i++) f.step();
  f.event(f.controls.pause, 'click'); f.step(); const frozen = f.renders.at(-1);
  f.step(60_000); assert.equal(f.callbacks.size, 0); assert.deepEqual(f.renders.at(-1), frozen);
  f.event(f.controls.next, 'click'); f.step(); assert.equal(f.api.getState().active, 1);
  assert.equal(f.api.getState().time, frozen.time);
  f.event(f.controls.pause, 'click'); f.step(); assert.equal(f.api.getState().time, frozen.time);
  f.api.destroy();
});

test('manual slide settling uses 0.6x timing and resizing preserves its destination', async () => {
  const f = await fixture(); await f.visible(true); f.step();
  f.event(f.controls.next, 'click');
  for (let i = 0; i < 10; i++) f.step();
  assert.ok(Math.abs(f.api.getState().offset / 380 - (1 - Math.exp(-6 * .4))) < .00001);
  f.box.cardWidth = 240; f.box.gap = 28; f.resize();
  assert.equal(f.api.getState().target, 268);
  for (let i = 0; i < 40; i++) f.step();
  assert.equal(f.api.getState().active, 1); f.api.destroy();
});

test('touch drag follows the finger while vertical gestures retain native scrolling', async () => {
  const f = await fixture({motion: false}); await f.visible(true); f.step();
  f.pointer('pointerdown', 300); const vertical = f.pointer('pointermove', 305, 160);
  assert.equal(vertical.defaultPrevented, false); assert.equal(f.api.getState().offset, 0);
  f.pointer('pointerdown', 300); const horizontal = f.pointer('pointermove', 80, 104); f.step();
  assert.equal(horizontal.defaultPrevented, true); assert.equal(f.api.getState().offset, 220);
  f.event(f.window, 'pointerup', {pointerId: 1}); f.step();
  assert.equal(f.api.getState().offset, 380); assert.equal(f.stage.capture, null);
  f.api.destroy();
});

test('hidden, offscreen and cached pages freeze time, and focused copy stops automatic slides', async () => {
  const f = await fixture(); await f.visible(true); f.step(); f.step();
  for (const suspend of ['hidden', 'offscreen', 'cache']) {
    const before = f.api.getState();
    if (suspend === 'hidden') { f.document.hidden = true; f.event(f.document, 'visibilitychange'); }
    if (suspend === 'offscreen') await f.visible(false);
    if (suspend === 'cache') f.event(f.window, 'pagehide', {persisted: true});
    f.step(60_000); assert.equal(f.callbacks.size, 0);
    if (suspend === 'hidden') { f.document.hidden = false; f.event(f.document, 'visibilitychange'); }
    if (suspend === 'offscreen') await f.visible(true);
    if (suspend === 'cache') f.event(f.window, 'pageshow');
    f.step(); assert.equal(f.api.getState().time, before.time); assert.equal(f.api.getState().offset, before.offset);
  }
  f.event(f.root, 'focusin'); const position = f.api.getState().offset;
  for (let i = 0; i < 60; i++) f.step();
  assert.equal(f.api.getState().offset, position); f.api.destroy();
});

test('image and canvas failures preserve a working HTML carousel and all controls', async () => {
  for (const options of [{failedImage: true}, {failedCanvas: true}, {failedPaint: true}, {}]) {
    const f = await fixture(options); await f.visible(true); f.step();
    if (!options.failedImage && !options.failedCanvas && !options.failedPaint) f.fail();
    assert.equal(f.root.dataset.galleryMode, 'html'); assert.equal(f.list.inert, false);
    f.event(f.controls.next, 'click'); assert.equal(f.list.scrollLeft, 380); assert.equal(f.api.getState().active, 1);
    f.api.destroy(); assert.ok(f.panels.every(panel => !panel.hidden && !panel.inert));
    f.event(f.controls.next, 'click'); assert.equal(f.callbacks.size, 0);
  }
});

test('GPU failure during navigation preserves the current photo and never starts a retry loop', async () => {
  const f = await fixture({motion: false}); await f.visible(true); f.step();
  assert.equal(f.api.getState().backend, 'webgl2');
  f.event(f.controls.next, 'click'); f.step(); f.event(f.controls.next, 'click'); f.step();
  assert.equal(f.api.getState().active, 2);
  f.fail();
  assert.equal(f.api.getState().backend, 'html'); assert.equal(f.list.scrollLeft, 760);
  assert.equal(f.api.getState().active, 2); assert.equal(f.list.inert, false); assert.equal(f.controls.pause.hidden, true);
  await f.visible(false); await f.visible(true); f.event(f.window, 'pageshow'); f.step();
  assert.equal(f.api.getState().backend, 'html'); assert.equal(f.callbacks.size, 0);
  f.event(f.stage, 'keydown', {key: 'ArrowRight'}); assert.equal(f.api.getState().active, 3);
  f.event(f.topics[2], 'click'); assert.equal(f.api.getState().active, 4);
  f.api.destroy();
});
