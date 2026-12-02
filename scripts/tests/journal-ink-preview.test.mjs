import test from 'node:test';
import assert from 'node:assert/strict';
import { mountJournalPreview } from '../../src/scripts/journal-ink-preview.js';

class Element extends EventTarget {
  constructor(dataset = {}) { super(); this.dataset = dataset; this.focusVisible = true; }
  matches(selector) { return selector === ':focus-visible' && this.focusVisible; }
}
const event = (name, properties = {}) => Object.assign(new Event(name, { cancelable: true }), properties);

function fixture(t, { motion = true, wide = true, brokenImage = false } = {}) {
  const pending = [], animations = [];
  const controls = ['water', 'forest', 'mist'].map(name => Object.assign(new Element({ inkImage: `/${name}.webp` }), { href: `/journal/${name}/` }));
  const image = Object.assign(new Element(), { src: '/water.webp', complete: true, naturalWidth: brokenImage ? 0 : 800, getAttribute(name) { return this[name]; } });
  const reveal = Object.assign(new Element(), { animate() {
    const animation = { cancelled: false, cancel() { this.cancelled = true; } };
    animations.push(animation); return animation;
  } });
  const root = Object.assign(new Element(), {
    querySelectorAll: () => controls,
    querySelector: selector => selector === '[data-ink-reveal]' ? reveal : image,
  });
  const document = new EventTarget(), window = new EventTarget();
  const desktop = Object.assign(new EventTarget(), { matches: wide });
  const globals = { document, window, matchMedia: () => desktop,
    Image: class { constructor() { pending.push(this); } },
  };
  const restore = [];
  for (const [name, value] of Object.entries(globals)) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    restore.push(() => descriptor ? Object.defineProperty(globalThis, name, descriptor) : delete globalThis[name]);
  }
  const instance = mountJournalPreview(root, { motion });
  t.after(() => { instance.destroy(); restore.forEach(fn => fn()); });
  const hover = index => controls[index].dispatchEvent(event('pointerenter', { pointerType: 'mouse' }));
  const loaded = async index => { pending[index].onload(); await Promise.resolve(); };
  return { root, image, reveal, controls, desktop, document, window, instance, pending, animations, hover, loaded };
}

test('the first image is present immediately; selection stays in the panel after pointer leave and scroll', async t => {
  const f = fixture(t);
  assert.equal(f.root.dataset.previewReady, 'true');
  assert.equal(f.controls[0].dataset.active, 'true');
  assert.equal(f.pending.length, 0);
  f.hover(1);
  assert.equal(f.image.src, '/water.webp', 'Keep the current image while loading');
  await f.loaded(0);
  assert.equal(f.image.src, '/forest.webp');
  assert.equal(f.controls[0].dataset.active, undefined);
  assert.equal(f.controls[1].dataset.active, 'true');
  f.controls[1].dispatchEvent(event('pointerleave'));
  f.window.dispatchEvent(event('scroll'));
  f.controls[1].dispatchEvent(event('pointermove', { clientX: 900, clientY: 500 }));
  assert.equal(f.image.src, '/forest.webp');
  assert.equal(f.animations.length, 1, 'Pointer movement does not restart the transition');
});

test('late images cannot replace a newer selection, including a return to the current image', async t => {
  const f = fixture(t);
  f.hover(1); f.hover(2);
  await f.loaded(1); await f.loaded(0);
  assert.equal(f.image.src, '/mist.webp');
  f.hover(1); f.hover(2); await Promise.resolve();
  assert.equal(f.image.src, '/mist.webp');
  assert.equal(f.controls[2].dataset.active, 'true');
});

test('failed loads preserve the current image and can be retried', async t => {
  const f = fixture(t);
  f.hover(1); f.pending[0].onerror(); await Promise.resolve();
  assert.equal(f.image.src, '/water.webp');
  assert.equal(f.controls[0].dataset.active, 'true');
  f.hover(1); await f.loaded(1);
  assert.equal(f.image.src, '/forest.webp');
});

test('an unavailable initial image restores thumbnails and a later selection can recover', async t => {
  const f = fixture(t, { brokenImage: true });
  assert.equal(f.root.dataset.previewReady, 'false');
  assert.equal(f.root.dataset.previewFailed, 'true');
  f.hover(1); await f.loaded(0);
  assert.equal(f.root.dataset.previewReady, 'true');
  assert.equal(f.root.dataset.previewFailed, undefined);
  f.image.dispatchEvent(event('error'));
  assert.equal(f.root.dataset.previewReady, 'false');
  assert.equal(f.controls[1].dataset.active, undefined);
});

test('keyboard focus switches the image while click and Enter preserve native navigation', async t => {
  const f = fixture(t, { motion: false });
  f.controls[1].focusVisible = false;
  f.controls[1].dispatchEvent(event('focus'));
  assert.equal(f.pending.length, 0);
  f.controls[1].focusVisible = true;
  f.controls[1].dispatchEvent(event('focus')); await f.loaded(0);
  assert.equal(f.image.src, '/forest.webp');
  assert.equal(f.animations.length, 0);
  const enter = event('keydown', { key: 'Enter' }), click = event('click');
  f.document.dispatchEvent(enter); f.controls[1].dispatchEvent(click);
  assert.equal(enter.defaultPrevented, false); assert.equal(click.defaultPrevented, false);
  assert.equal(f.controls[1].href, '/journal/forest/');
  f.instance.setMotion(true); f.hover(2); await f.loaded(1);
  assert.equal(f.animations.length, 1);
  f.instance.setMotion(false);
  assert.equal(f.animations[0].cancelled, true);
});

test('touch links remain single-activation links and resizing invalidates pending selections', async t => {
  const f = fixture(t, { wide: false });
  f.root.dispatchEvent(event('pointerdown', { pointerType: 'touch' }));
  f.controls[1].dispatchEvent(event('pointerenter', { pointerType: 'touch' }));
  f.controls[1].dispatchEvent(event('focus'));
  assert.equal(f.pending.length, 0);
  assert.equal(f.root.dataset.previewReady, 'false');
  const click = event('click'); f.controls[1].dispatchEvent(click);
  assert.equal(click.defaultPrevented, false);
  f.desktop.matches = true; f.desktop.dispatchEvent(event('change'));
  f.hover(1);
  f.desktop.matches = false; f.desktop.dispatchEvent(event('change'));
  await f.loaded(0);
  assert.equal(f.image.src, '/water.webp');
  assert.equal(f.controls[0].dataset.active, undefined);
  f.desktop.matches = true; f.desktop.dispatchEvent(event('change'));
  f.hover(1); await Promise.resolve();
  assert.equal(f.image.src, '/forest.webp');
});

test('teardown cancels pending work and BFCache preserves the selected panel', async t => {
  const f = fixture(t);
  f.window.dispatchEvent(event('pagehide', { persisted: true }));
  f.hover(1); await f.loaded(0);
  assert.equal(f.image.src, '/forest.webp');
  f.hover(2); f.instance.destroy(); await f.loaded(1);
  assert.equal(f.image.src, '/forest.webp');
  assert.equal(f.root.dataset.previewReady, undefined);
  assert.equal(f.controls[1].dataset.active, undefined);
  assert.equal(f.animations[0].cancelled, true);
  f.hover(0);
  assert.equal(f.image.src, '/forest.webp');
});
