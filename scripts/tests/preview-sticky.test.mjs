import test from 'node:test';
import assert from 'node:assert/strict';
import { mountPreviewSticky } from '../../src/scripts/preview-sticky.js';

function fixture(t, { observe = true, headingHeight = 160, keepVisible = false } = {}) {
  const element = (height, width = 600) => ({
    height, width, dataset:{},
    style:{ setProperty(key, value) { this[key] = value; }, removeProperty(key) { delete this[key]; } },
    getBoundingClientRect() { return { width:this.width, height:this.height }; },
  });
  const stage = element(500), header = element(76), heading = element(headingHeight);
  const window = Object.assign(new EventTarget(), { innerHeight:900 });
  const observers = [];
  const globals = {
    window, document:{querySelector:() => header},
    ResizeObserver:observe ? class {
      constructor(callback) { this.callback = callback; this.targets = []; observers.push(this); }
      observe(target) { this.targets.push(target); }
      disconnect() { this.disconnected = true; }
    } : undefined,
  };
  const restore = Object.entries(globals).map(([key, value]) => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable:true });
    return () => descriptor ? Object.defineProperty(globalThis, key, descriptor) : delete globalThis[key];
  });
  const instance = mountPreviewSticky(stage, { heading, keepVisible });
  t.after(() => { instance.destroy(); restore.forEach(fn => fn()); });
  return { stage, header, heading, window, observers, instance };
}

test('short screens release the full-size preview instead of shrinking it', t => {
  const f = fixture(t);
  assert.equal(f.stage.dataset.previewSticky, 'true');
  assert.equal(f.stage.style['--preview-sticky-top'], '260px');
  f.window.innerHeight = 783;
  f.window.dispatchEvent(new Event('resize'));
  assert.equal(f.stage.dataset.previewSticky, 'false');
  assert.equal(f.stage.height, 500);
  f.window.innerHeight = 784;
  f.window.dispatchEvent(new Event('resize'));
  assert.equal(f.stage.dataset.previewSticky, 'true');
});

test('caption wrapping, font changes and hidden mobile rails recompute whether the preview fits', t => {
  const f = fixture(t);
  assert.deepEqual(f.observers[0].targets, [f.stage, f.header, f.heading]);
  f.stage.height = 620;
  f.observers[0].callback();
  assert.equal(f.stage.dataset.previewSticky, 'false');
  f.heading.height = 120;
  f.observers[0].callback();
  assert.equal(f.stage.dataset.previewSticky, 'true');
  f.stage.width = 0;
  f.observers[0].callback();
  assert.equal(f.stage.dataset.previewSticky, 'false');
});

test('history and resize refresh without ResizeObserver; teardown removes listeners and styles', t => {
  const f = fixture(t, { observe:false, headingHeight:0 });
  f.window.innerHeight = 500;
  f.window.dispatchEvent(new Event('pageshow'));
  assert.equal(f.stage.dataset.previewSticky, 'false');
  f.instance.destroy();
  f.window.innerHeight = 1000;
  f.window.dispatchEvent(new Event('resize'));
  assert.equal(f.stage.dataset.previewSticky, undefined);
  assert.equal(f.stage.style['--preview-sticky-top'], undefined);
});

test('teardown disconnects the size observer and ignores already queued callbacks', t => {
  const f = fixture(t);
  f.instance.destroy();
  f.observers[0].callback();
  assert.equal(f.observers[0].disconnected, true);
  assert.equal(f.stage.dataset.previewSticky, undefined);
});

test('a shared preview remains pinned on short screens while its heading scrolls away', t => {
  const f = fixture(t, {keepVisible:true});
  assert.equal(f.heading.dataset.previewHeadingSticky, 'true');
  f.window.innerHeight = 700;
  f.window.dispatchEvent(new Event('resize'));
  assert.equal(f.stage.dataset.previewSticky, 'true');
  assert.equal(f.heading.dataset.previewHeadingSticky, 'false');
  assert.equal(f.stage.style['--preview-sticky-top'], '100px');
  assert.equal(f.stage.height, 500);
  f.window.innerHeight = 550;
  f.window.dispatchEvent(new Event('resize'));
  assert.equal(f.stage.dataset.previewSticky, 'true');
  assert.equal(f.stage.style['--preview-sticky-top'], '26px');
  f.window.innerHeight = 900;
  f.window.dispatchEvent(new Event('pageshow'));
  assert.equal(f.heading.dataset.previewHeadingSticky, 'true');
  assert.equal(f.stage.style['--preview-sticky-top'], '260px');
  f.instance.destroy();
  assert.equal(f.heading.dataset.previewHeadingSticky, undefined);
});

test('a hidden shared preview does not disable the mobile heading', t => {
  const f = fixture(t, {keepVisible:true});
  f.window.innerHeight = 550;
  f.stage.width = 0;
  f.observers[0].callback();
  assert.equal(f.stage.dataset.previewSticky, 'false');
  assert.equal(f.heading.dataset.previewHeadingSticky, 'true');
  f.stage.width = 600;
  f.observers[0].callback();
  assert.equal(f.stage.dataset.previewSticky, 'true');
  assert.equal(f.heading.dataset.previewHeadingSticky, 'false');
});
