import test from 'node:test';
import assert from 'node:assert/strict';
import { mountWorkFloat } from '../../src/scripts/work-float.js';

const event = (type, fields = {}) => Object.assign(new Event(type, { cancelable: true }), fields);
function fixture(t, { motion = true, reducedMotion = false, finePointer = true, observers = true, original = false } = {}) {
  const frames = new Map(), intersections = [], writes = [];
  let frameId = 0, clock = 0;
  const style = (owner, initial = {}) => {
    const values = new Map(Object.entries(initial)), priorities = new Map();
    return {
      getPropertyValue: key => values.get(key) || '', getPropertyPriority: key => priorities.get(key) || '',
      setProperty(key, value, priority = '') { values.set(key, value); priorities.set(key, priority); writes.push({ owner, key, value }); },
      removeProperty(key) { values.delete(key); priorities.delete(key); writes.push({ owner, key, value: '' }); },
      get transform() { return values.get('transform') || ''; },
      set transform(value) { this.setProperty('transform', value); },
    };
  };
  const card = { style: style('card', original ? { transform: 'scale(.95)', '--work-float-shadow': '.2' } : {}), svg: '<svg><path d="M0 0H100V100Z"/></svg>' };
  const link = Object.assign(new EventTarget(), { style: style('link'), contains: element => element === card });
  const root = Object.assign(new EventTarget(), {
    dataset: {}, style: style('root'), top: 20, width: 400,
    querySelector: selector => selector === '[data-work-float-card]' ? card : null,
    closest: selector => selector === '[data-work-link]' ? link : null,
    getBoundingClientRect() { return { left: 10, top: this.top, bottom: this.top + 300, width: this.width, height: 300 }; },
  });
  const reduced = Object.assign(new EventTarget(), { matches: reducedMotion });
  const fine = Object.assign(new EventTarget(), { matches: finePointer });
  const window = new EventTarget(), document = Object.assign(new EventTarget(), { hidden: false });
  const globals = {
    window, document, innerHeight: 800,
    matchMedia: query => query.includes('prefers-reduced-motion') ? reduced : fine,
    requestAnimationFrame: callback => { frames.set(++frameId, callback); return frameId; },
    cancelAnimationFrame: id => frames.delete(id),
    IntersectionObserver: observers ? class {
      constructor(callback) { this.callback = callback; intersections.push(this); }
      observe(target) { this.target = target; }
      disconnect() { this.disconnected = true; }
    } : undefined,
  };
  const restore = Object.entries(globals).map(([name, value]) => {
    const old = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    return () => old ? Object.defineProperty(globalThis, name, old) : delete globalThis[name];
  });
  const instance = mountWorkFloat(root, { motion });
  t.after(() => { instance?.destroy(); restore.forEach(fn => fn()); });
  const advance = (dt = 1000 / 60) => {
    clock += dt; const pending = [...frames.values()]; frames.clear(); pending.forEach(callback => callback(clock));
  };
  const settle = () => { let count = 0; while (frames.size && count++ < 180) advance(); assert.ok(count < 180, 'spring must stop requesting frames'); return count; };
  const move = (fields = {}) => root.dispatchEvent(event('pointermove', { pointerType: 'mouse', clientX: 370, clientY: 65, ...fields }));
  return { root, card, link, instance, reduced, fine, window, document, frames, intersections, writes, advance, settle, move,
    visible(value) { root.top = value ? 20 : 900; intersections[0]?.callback([{ isIntersecting: value }]); },
  };
}

test('whole artwork follows a bounded spring while its SVG, text and hitbox remain unchanged', t => {
  const f = fixture(t), bounds = f.root.getBoundingClientRect(), source = f.card.svg;
  assert.equal(f.frames.size, 0);
  const native = event('pointermove', { pointerType: 'mouse', clientX: 370, clientY: 65 });
  assert.equal(f.root.dispatchEvent(native), true); assert.equal(native.defaultPrevented, false);
  f.advance(); assert.equal(f.root.dataset.floatState, 'active');
  assert.match(f.card.style.transform, /perspective\(1000px\).*rotateX.*rotateY.*rotateZ/);
  for (let i = 0; i < 80; i++) {
    f.advance(i % 2 ? 16 : 500);
    const angles = [...f.card.style.transform.matchAll(/rotate[XYZ]\(([-\d.]+)deg\)/g)].map(match => +match[1]);
    assert.ok(angles.every(angle => Math.abs(angle) <= 2));
  }
  f.settle(); assert.equal(f.root.dataset.floatState, 'still');
  assert.deepEqual(f.root.getBoundingClientRect(), bounds); assert.equal(f.card.svg, source);
  assert.ok(f.writes.every(write => write.owner === 'card' && ['transform', '--work-float-shadow'].includes(write.key)));
  f.root.dispatchEvent(event('pointerleave'));
  const returnFrames = f.settle(); assert.ok(returnFrames > 20 && returnFrames < 100);
  assert.equal(f.card.style.transform, ''); assert.equal(f.card.style.getPropertyValue('--work-float-shadow'), '');
  for (const type of ['click', 'keydown']) {
    const native = event(type, { key: 'Enter' }); assert.equal(f.link.dispatchEvent(native), true); assert.equal(native.defaultPrevented, false);
  }
});

test('entry nudges once and keyboard focus lifts gently, without a perpetual loop', t => {
  const f = fixture(t);
  f.visible(true); assert.equal(f.frames.size, 1); f.settle();
  assert.equal(f.card.style.transform, '');
  f.visible(false); f.visible(true); assert.equal(f.frames.size, 0, 'entry never replays');
  f.link.dispatchEvent(event('focusin')); f.settle();
  assert.match(f.card.style.transform, /translate3d\(0.000px,-4.500px,0\)/);
  f.link.dispatchEvent(event('focusout', { relatedTarget: f.card })); assert.equal(f.frames.size, 0);
  f.link.dispatchEvent(event('focusout')); f.settle(); assert.equal(f.card.style.transform, '');
});

test('touch, nonfinite coordinates and motion preferences preserve the native static card', t => {
  const f = fixture(t, { reducedMotion: true });
  f.visible(true); f.move(); assert.equal(f.frames.size, 0);
  f.reduced.matches = false; f.reduced.dispatchEvent(event('change')); assert.equal(f.frames.size, 0);
  f.move({ pointerType: 'touch' }); f.move({ pointerType: 'pen' }); f.move({ clientX: NaN }); f.move({ clientY: Infinity });
  f.root.width = 0; f.move(); f.root.width = 400;
  assert.equal(f.frames.size, 0);
  f.move(); f.advance(); f.fine.matches = false; f.fine.dispatchEvent(event('change'));
  assert.equal(f.frames.size, 0); assert.equal(f.card.style.transform, '');
  f.move(); f.link.dispatchEvent(event('focusin')); assert.equal(f.frames.size, 0);
  f.fine.matches = true; f.fine.dispatchEvent(event('change'));
  f.instance.setMotion(false); f.move(); assert.equal(f.frames.size, 0);
  f.instance.setMotion(true); assert.equal(f.frames.size, 0);
  f.move(); f.advance(); f.reduced.matches = true; f.reduced.dispatchEvent(event('change'));
  assert.equal(f.frames.size, 0); assert.equal(f.root.dataset.floatState, 'still');
});

test('visibility, offscreen and BFCache changes cancel old motion and restore without replay', t => {
  const f = fixture(t); f.visible(true); f.settle();
  const still = () => { assert.equal(f.frames.size, 0); assert.equal(f.card.style.transform, ''); assert.equal(f.root.dataset.floatState, 'still'); };
  f.move(); f.advance(); f.document.hidden = true; f.document.dispatchEvent(event('visibilitychange')); still();
  f.move(); f.advance(); still();
  f.document.hidden = false; f.document.dispatchEvent(event('visibilitychange')); still();
  f.move(); f.advance(); f.visible(false); still(); f.move(); still(); f.visible(true); still();
  f.move(); f.advance(); f.window.dispatchEvent(event('pagehide', { persisted: true })); still();
  f.window.dispatchEvent(event('pageshow', { persisted: true })); still();
  f.move(); f.advance(); assert.ok(f.frames.size > 0);
  f.window.dispatchEvent(event('resize')); still();
});

test('without observers scroll checks visibility and never replays the initial nudge', t => {
  const f = fixture(t, { observers: false }); f.settle();
  f.move(); f.advance(); f.root.top = 900; f.window.dispatchEvent(event('scroll'));
  assert.equal(f.frames.size, 0); assert.equal(f.card.style.transform, '');
  f.root.top = 20; f.window.dispatchEvent(event('scroll')); assert.equal(f.frames.size, 0);
  f.move(); f.advance(); assert.ok(f.frames.size > 0);
});

test('destroy restores prior inline styles, disconnects observers and removes all hooks', t => {
  const f = fixture(t, { original: true });
  f.move(); f.advance(); assert.match(f.card.style.transform, /^scale\(\.95\)/);
  f.instance.destroy(); f.instance.destroy();
  assert.equal(f.frames.size, 0); assert.equal(f.card.style.transform, 'scale(.95)');
  assert.equal(f.card.style.getPropertyValue('--work-float-shadow'), '.2');
  assert.equal(f.root.dataset.floatReady, undefined); assert.equal(f.root.dataset.floatState, undefined);
  assert.ok(f.intersections.every(observer => observer.disconnected));
  const writes = f.writes.length;
  f.move(); f.visible(true); f.window.dispatchEvent(event('resize')); f.window.dispatchEvent(event('pageshow'));
  f.reduced.dispatchEvent(event('change')); f.link.dispatchEvent(event('focusin')); f.instance.setMotion(true); f.advance();
  assert.equal(f.frames.size, 0); assert.equal(f.writes.length, writes);
});
