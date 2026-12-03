import test from 'node:test';
import assert from 'node:assert/strict';
import { mountWorksGallery } from '../../src/scripts/works-gallery.js';

const event = (type, fields = {}) => Object.assign(new Event(type, { cancelable: true }), fields);
const target = fields => Object.assign(new EventTarget(), fields);

function fixture(t, { observer = 'available', reducedMotion = false, finePointer = true } = {}) {
  const frames = new Map(), observers = [];
  let serial = 0;
  const reduced = target({ matches: reducedMotion }), fine = target({ matches: finePointer });
  const document = target({ hidden: false }), window = new EventTarget();
  const links = [0, 1].map(() => {
    const properties = new Map();
    const visual = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 300 }) };
    return target({
      properties,
      style: { setProperty: (name, value) => properties.set(name, value), removeProperty: name => properties.delete(name) },
      querySelector: () => visual,
    });
  });
  const items = links.map((link, index) => {
    const item = target({ dataset: {}, top: index ? 1200 : 200, querySelectorAll: () => [link] });
    item.getBoundingClientRect = () => ({ top: item.top });
    return item;
  });
  const root = { dataset: {}, querySelectorAll: () => items };
  const globals = {
    document, window, innerHeight: 800,
    matchMedia: query => query.includes('prefers-reduced-motion') ? reduced : fine,
    requestAnimationFrame: fn => { frames.set(++serial, fn); return serial; },
    cancelAnimationFrame: id => frames.delete(id),
    IntersectionObserver: observer === 'unavailable' ? undefined : class {
      constructor(callback) {
        if (observer === 'failure') throw new Error('Observer unavailable');
        this.callback = callback;
        this.observed = new Set();
        observers.push(this);
      }
      observe(item) { this.observed.add(item); }
      unobserve(item) { this.observed.delete(item); }
      disconnect() { this.observed.clear(); }
    },
  };
  const restore = Object.entries(globals).map(([name, value]) => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
    return () => descriptor ? Object.defineProperty(globalThis, name, descriptor) : delete globalThis[name];
  });
  const instance = mountWorksGallery(root);
  t.after(() => { instance?.destroy(); restore.forEach(fn => fn()); });
  const move = (index = 0, fields = {}) => links[index].dispatchEvent(event('pointermove', {
    pointerType: 'mouse', clientX: 400, clientY: 300, ...fields,
  }));
  const advance = () => { const pending = [...frames.values()]; frames.clear(); pending.forEach(fn => fn(0)); };
  return { root, items, links, frames, observers, reduced, fine, document, window, instance, move, advance };
}

for (const observer of ['unavailable', 'failure']) {
  test(`gallery remains visible when intersection observation is ${observer}`, t => {
    const f = fixture(t, { observer });
    assert.equal(f.root.dataset.workReady, undefined, 'CSS enhancement gate stays disabled');
    assert.ok(f.items.every(item => item.dataset.workVisible === 'true'));
    assert.equal(f.frames.size, 0);
  });
}

test('viewport entry reveals once and keyboard focus reveals an off-screen link immediately', t => {
  const f = fixture(t);
  assert.equal(f.items[0].dataset.workVisible, 'true', 'initially visible content never waits for an observer');
  assert.equal(f.items[1].dataset.workVisible, undefined);
  f.items[1].dispatchEvent(event('focusin'));
  assert.equal(f.items[1].dataset.workVisible, 'true', 'focus reveals before scrolling');
  assert.equal(f.observers[0].observed.has(f.items[1]), false);
  f.observers[0].callback([{ target: f.items[1], isIntersecting: false }]);
  assert.equal(f.items[1].dataset.workVisible, 'true', 'leaving the viewport does not replay the reveal');
});

test('pointer moves coalesce into one bounded update and leaving cancels pending work', t => {
  const f = fixture(t);
  f.move(0, { clientX: 0 });
  f.move(); f.move();
  assert.equal(f.frames.size, 1);
  f.advance();
  const x = parseFloat(f.links[0].properties.get('--work-x'));
  const rotation = parseFloat(f.links[0].properties.get('--work-rotate'));
  assert.ok(x > 0 && x <= 8, 'uses the latest pointer position with a small translation');
  assert.ok(rotation > 0 && rotation <= 1.5);
  assert.equal(f.frames.size, 0, 'no idle animation loop');
  f.move();
  f.links[0].dispatchEvent(event('pointerleave'));
  assert.equal(f.frames.size, 0);
  assert.equal(f.links[0].properties.size, 0);
  f.advance();
  assert.equal(f.links[0].properties.size, 0, 'a cancelled frame cannot reapply the movement');
});

test('reduced motion immediately clears movement and reveals content without later replay', t => {
  const f = fixture(t);
  f.move(); f.advance(); f.move();
  f.reduced.matches = true;
  f.reduced.dispatchEvent(event('change'));
  assert.equal(f.frames.size, 0);
  assert.equal(f.links[0].properties.size, 0);
  assert.equal(f.root.dataset.workReady, undefined);
  assert.ok(f.items.every(item => item.dataset.workVisible === 'true'));
  f.move();
  assert.equal(f.frames.size, 0);
  f.reduced.matches = false;
  f.reduced.dispatchEvent(event('change'));
  assert.ok(f.items.every(item => item.dataset.workVisible === 'true'));
  assert.equal(f.root.dataset.workReady, undefined, 're-enabling motion never hides previously shown work');
});

test('touch, coarse pointers and hidden documents leave visuals at rest', t => {
  const f = fixture(t);
  f.move(0, { pointerType: 'touch' });
  assert.equal(f.frames.size, 0);
  f.move(); f.advance();
  f.fine.matches = false;
  f.fine.dispatchEvent(event('change'));
  assert.equal(f.links[0].properties.size, 0);
  f.move();
  assert.equal(f.frames.size, 0);
  f.fine.matches = true;
  f.fine.dispatchEvent(event('change'));
  f.move();
  f.document.hidden = true;
  f.document.dispatchEvent(event('visibilitychange'));
  assert.equal(f.frames.size, 0);
  assert.equal(f.links[0].properties.size, 0);
});

test('click and Enter retain native navigation', t => {
  const f = fixture(t);
  for (const interaction of [event('click'), event('keydown', { key: 'Enter' })]) {
    assert.equal(f.links[0].dispatchEvent(interaction), true);
    assert.equal(interaction.defaultPrevented, false);
  }
});

test('BFCache restores interactions while an ordinary page exit disposes observers and listeners', t => {
  const f = fixture(t);
  f.move();
  f.window.dispatchEvent(event('pagehide', { persisted: true }));
  assert.equal(f.frames.size, 0);
  f.items[1].top = 400;
  f.window.dispatchEvent(event('pageshow', { persisted: true }));
  assert.equal(f.items[1].dataset.workVisible, 'true', 'restored scroll position is visible immediately');
  f.move();
  assert.equal(f.frames.size, 1, 'pointer response survives BFCache');
  f.window.dispatchEvent(event('pagehide', { persisted: false }));
  assert.equal(f.frames.size, 0);
  assert.equal(f.observers[0].observed.size, 0);
  assert.equal(f.root.dataset.workReady, undefined);
  f.move();
  assert.equal(f.frames.size, 0, 'disposed listeners cannot restart work');
});
