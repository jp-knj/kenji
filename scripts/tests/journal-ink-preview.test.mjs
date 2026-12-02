import test from 'node:test';
import assert from 'node:assert/strict';
import { mountJournalPreview } from '../../src/scripts/journal-ink-preview.js';

class Element extends EventTarget {
  constructor(dataset = {}) { super(); this.dataset = dataset; this.style = {}; this.attributes = {}; this.focusVisible = true; }
  matches(selector) { return selector === ':focus-visible' && this.focusVisible; }
  getBoundingClientRect() { return { left: 0, top: 24, width: 380, height: 448 }; }
}
const event = (name, properties = {}) => Object.assign(new Event(name, { cancelable: true }), properties);

function fixture(t, { motion = true, desktop: wide = true, canvasFails = false } = {}) {
  const pendingImages = [], frames = new Map(), paints = [], masks = [];
  let serial = 0, now = 0, intersection, drawFails = false;
  const controls = ['water', 'forest'].map(name => Object.assign(new Element({ inkImage: `/${name}.webp` }), { href: `/journal/${name}/` }));
  const reveal = new Element();
  const context = {
    clearRect() {}, drawImage(image) { if (drawFails) throw new Error('Drawing failed'); paints.push(image); },
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData(image) { masks.push(image.data.slice()); },
  };
  const canvas = Object.assign(new Element(), { getContext: () => canvasFails ? null : context });
  const root = Object.assign(new Element(), {
    getBoundingClientRect: () => ({ left: 40, top: 100, width: 1360, height: 1800 }),
    querySelectorAll: () => controls,
    querySelector: name => name === '[data-ink-reveal]' ? reveal : canvas,
  });
  const document = Object.assign(new EventTarget(), {
    hidden: false, createElement: () => ({ getContext: () => context }),
  });
  const window = Object.assign(new EventTarget(), { innerWidth: 1440, innerHeight: 1000 }), desktop = Object.assign(new EventTarget(), { matches: wide });
  const globals = {
    document, window, devicePixelRatio: 1, matchMedia: () => desktop,
    Image: class { constructor() { this.naturalWidth = 640; this.naturalHeight = 800; pendingImages.push(this); } },
    ResizeObserver: class { observe() {} disconnect() {} },
    IntersectionObserver: class { constructor(callback) { intersection = callback; } observe() {} disconnect() {} },
    requestAnimationFrame: callback => { frames.set(++serial, callback); return serial; },
    cancelAnimationFrame: id => frames.delete(id),
  };
  const restore = [];
  for (const [name, value] of Object.entries(globals)) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    restore.push(() => descriptor ? Object.defineProperty(globalThis, name, descriptor) : delete globalThis[name]);
  }
  const instance = mountJournalPreview(root, { motion });
  t.after(() => { instance?.destroy(); restore.forEach(fn => fn()); });
  function advance(count = 1) {
    for (let i = 0; i < count; i++) {
      now += 34;
      const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(callback => callback(now));
    }
  }
  function settle() {
    for (let i = 0; frames.size && i < 100; i++) advance();
    assert.equal(frames.size, 0, 'No idle render loop');
  }
  async function loaded(index) { pendingImages[index].onload(); await Promise.resolve(); }
  return { controls, root, reveal, canvas, instance, document, window, desktop, pendingImages, frames, paints, masks, advance, settle, loaded,
    intersect: visible => intersection([{ isIntersecting: visible }]), failDrawing: () => { drawFails = true; } };
}

test('hover blooms within 900ms, has transparent edges, and closes within 500ms', async t => {
  const f = fixture(t);
  assert.equal(f.root.dataset.previewReady, 'true');
  assert.equal(f.frames.size, 0);
  f.controls[0].dispatchEvent(event('pointerenter', { pointerType: 'mouse' }));
  await f.loaded(0); f.advance();
  assert.equal(f.reveal.dataset.visible, 'true');
  assert.ok(f.frames.size > 0);
  f.advance(27);
  assert.equal(f.frames.size, 0);
  assert.ok(f.paints.includes(f.pendingImages[0]));
  const mask = f.masks.at(-1);
  assert.equal(mask[3], 0);
  assert.ok(mask[(56 * 96 + 48) * 4 + 3] > 240);
  assert.equal(f.controls[0].attributes['aria-expanded'], undefined);
  f.controls[0].dispatchEvent(event('pointerleave')); f.advance(16);
  assert.equal(f.reveal.dataset.visible, 'false');
  assert.equal(f.frames.size, 0);
});

test('late images cannot replace newer hover or reopen a dismissed preview', async t => {
  const f = fixture(t);
  f.controls[0].dispatchEvent(event('pointerenter', { pointerType: 'mouse' }));
  f.controls[1].dispatchEvent(event('pointerenter', { pointerType: 'mouse' }));
  await f.loaded(1); f.settle();
  await f.loaded(0); f.settle();
  assert.ok(!f.paints.includes(f.pendingImages[0]));
  f.controls[1].dispatchEvent(event('pointerleave')); f.settle();
  assert.equal(f.reveal.dataset.visible, 'false');
  f.controls[0].dispatchEvent(event('pointerenter', { pointerType: 'mouse' }));
  f.controls[0].dispatchEvent(event('pointerleave')); await Promise.resolve(); f.settle();
  assert.equal(f.reveal.dataset.visible, 'false');
});

test('each new article blooms again from its own hover position', async t => {
  const f = fixture(t);
  f.controls[0].dispatchEvent(event('focus')); await f.loaded(0); f.settle();
  f.controls[1].dispatchEvent(event('focus')); await f.loaded(1); f.advance();
  assert.ok(f.frames.size > 0);
  f.advance(27);
  assert.equal(f.frames.size, 0);
  assert.ok(f.paints.includes(f.pendingImages[1]));
});

test('mouse click focus does not pin a preview after the pointer leaves', async t => {
  const f = fixture(t);
  f.controls[0].focusVisible = false;
  f.controls[0].dispatchEvent(event('pointerenter', { pointerType: 'mouse' }));
  await f.loaded(0); f.settle();
  f.controls[0].dispatchEvent(event('focus'));
  const click = event('click'); f.controls[0].dispatchEvent(click);
  assert.equal(click.defaultPrevented, false);
  f.controls[0].dispatchEvent(event('pointerleave')); f.settle();
  assert.equal(f.reveal.dataset.visible, 'false');
});

test('touch never opens a preview or intercepts a single link activation', t => {
  const f = fixture(t, { desktop: false });
  assert.equal(f.root.dataset.previewReady, 'false');
  f.root.dispatchEvent(event('pointerdown', { pointerType: 'touch' }));
  f.controls[0].dispatchEvent(event('pointerenter', { pointerType: 'touch' }));
  f.controls[0].dispatchEvent(event('focus'));
  const click = event('click'); f.controls[0].dispatchEvent(click);
  assert.equal(click.defaultPrevented, false);
  assert.equal(f.controls[0].href, '/journal/water/');
  assert.equal(f.pendingImages.length, 0);
  assert.equal(f.frames.size, 0);
});

test('focus, Enter, Escape and reduced-motion changes preserve link semantics', async t => {
  const f = fixture(t);
  f.controls[0].dispatchEvent(event('focus')); await f.loaded(0); f.advance();
  f.instance.setMotion(false); f.advance();
  assert.equal(f.frames.size, 0); assert.equal(f.canvas.style.filter, 'none');
  const enter = event('keydown', { key: 'Enter' }); f.document.dispatchEvent(enter);
  const click = event('click'); f.controls[0].dispatchEvent(click);
  assert.equal(enter.defaultPrevented, false); assert.equal(click.defaultPrevented, false);
  const escape = event('keydown', { key: 'Escape' }); f.document.dispatchEvent(escape); f.advance();
  assert.ok(escape.defaultPrevented);
  assert.equal(f.reveal.dataset.visible, 'false');
});

test('responsive changes cancel loading and restore thumbnails', async t => {
  const f = fixture(t);
  f.controls[0].dispatchEvent(event('focus'));
  f.desktop.matches = false; f.desktop.dispatchEvent(event('change'));
  await f.loaded(0); f.settle();
  assert.equal(f.root.dataset.previewReady, 'false'); assert.equal(f.reveal.dataset.visible, 'false');
  f.desktop.matches = true; f.desktop.dispatchEvent(event('change'));
  f.controls[1].dispatchEvent(event('pointerenter', { pointerType: 'mouse' }));
  await f.loaded(1); f.settle();
  assert.equal(f.root.dataset.previewReady, 'true'); assert.equal(f.reveal.dataset.visible, 'true');
});

test('offscreen and hidden pages cancel frames and stale image requests', async t => {
  const f = fixture(t);
  f.controls[0].dispatchEvent(event('focus'));
  f.intersect(false); await f.loaded(0); f.settle();
  assert.equal(f.reveal.dataset.visible, 'false');
  f.intersect(true); f.controls[1].dispatchEvent(event('focus')); await f.loaded(1); f.advance();
  f.document.hidden = true; f.document.dispatchEvent(event('visibilitychange'));
  assert.equal(f.frames.size, 0); assert.equal(f.reveal.dataset.visible, 'false');
  f.document.hidden = false; f.document.dispatchEvent(event('visibilitychange'));
  assert.equal(f.frames.size, 0);
});

test('missing Canvas keeps the static article list available', t => {
  const f = fixture(t, { canvasFails: true });
  assert.equal(f.instance, null); assert.equal(f.root.dataset.previewReady, undefined);
  assert.equal(f.controls[0].href, '/journal/water/');
});

test('image failure, drawing failure, and teardown preserve all links', async t => {
  const f = fixture(t);
  f.controls[0].dispatchEvent(event('focus'));
  f.pendingImages[0].onerror(); await Promise.resolve(); f.settle();
  assert.notEqual(f.reveal.dataset.visible, 'true');
  f.controls[1].dispatchEvent(event('focus')); await f.loaded(1);
  f.failDrawing(); f.advance();
  assert.equal(f.root.dataset.previewReady, undefined); assert.equal(f.frames.size, 0);
  const click = event('click'); f.controls[1].dispatchEvent(click);
  assert.equal(click.defaultPrevented, false); assert.equal(f.controls[1].href, '/journal/forest/');
});

test('teardown cancels a pending image and restores the non-JavaScript layout', async t => {
  const f = fixture(t);
  f.controls[0].dispatchEvent(event('focus'));
  f.instance.destroy(); await f.loaded(0); f.settle();
  assert.equal(f.root.dataset.previewReady, undefined);
  assert.equal(f.reveal.dataset.visible, 'false');
});


test('large preview starts at the pointer even when its box is clamped at the section edge', async t => {
  const f = fixture(t);
  f.controls[0].dispatchEvent(event('pointerenter', { pointerType: 'mouse', clientX: 170, clientY: 300 }));
  await f.loaded(0); f.advance(7);
  assert.equal(f.reveal.style.width, '760px');
  assert.equal(f.reveal.style.transform, 'translate3d(12px,0px,0)');
  const mask = f.masks.at(-1);
  const nearPointer = mask[(38 * 96 + 15) * 4 + 3];
  const farFromPointer = mask[(56 * 96 + 75) * 4 + 3];
  assert.ok(nearPointer > 150, 'The first visible region is at the actual hover position');
  assert.equal(farFromPointer, 0, 'Distant pixels wait for the ink to spread');
  f.settle();
  f.controls[0].dispatchEvent(event('pointermove', { pointerType: 'mouse', clientX: 900, clientY: 700 }));
  f.settle();
  assert.notEqual(f.reveal.style.transform, 'translate3d(12px,0px,0)');
  f.window.dispatchEvent(event('scroll'));
  assert.equal(f.reveal.dataset.visible, 'false');
  assert.equal(f.frames.size, 0);
});

test('reduced motion displays one still large preview without cursor tracking', async t => {
  const f = fixture(t, { motion: false });
  f.controls[0].dispatchEvent(event('pointerenter', { pointerType: 'mouse', clientX: 500, clientY: 500 }));
  await f.loaded(0); f.advance();
  const position = f.reveal.style.transform;
  f.controls[0].dispatchEvent(event('pointermove', { pointerType: 'mouse', clientX: 900, clientY: 700 }));
  assert.equal(f.reveal.style.transform, position);
  assert.equal(f.frames.size, 0);
});

test('a new hover hides the old photo while waiting and focus survives scroll restoration', async t => {
  const f = fixture(t);
  f.controls[0].dispatchEvent(event('focus')); await f.loaded(0); f.settle();
  f.controls[1].dispatchEvent(event('focus'));
  assert.equal(f.reveal.dataset.visible, 'false');
  f.window.dispatchEvent(event('scroll'));
  await f.loaded(1); f.settle();
  assert.equal(f.reveal.dataset.visible, 'true');
  f.window.dispatchEvent(event('scroll')); f.settle();
  assert.equal(f.reveal.dataset.visible, 'true');
});

test('the large photo stays inside the viewport when hovering a lower article', async t => {
  const f = fixture(t);
  f.root.getBoundingClientRect = () => ({ left: 40, top: -800, width: 1360, height: 1800 });
  f.controls[0].dispatchEvent(event('pointerenter', { pointerType: 'mouse', clientX: 900, clientY: 950 }));
  await f.loaded(0); f.settle();
  const top = Number(f.reveal.style.transform.match(/,([\d.]+)px,/)[1]) - 800;
  assert.ok(top >= 16);
  assert.ok(top + parseFloat(f.reveal.style.height) <= f.window.innerHeight - 15);
});
