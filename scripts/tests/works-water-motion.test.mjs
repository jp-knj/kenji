import test from 'node:test';
import assert from 'node:assert/strict';
import { mountWorksWaterMotion } from '../../src/scripts/works-water-motion.js';

class Element extends EventTarget {
  dataset = {};
  values = new Map();
  style = {
    setProperty: (key, value) => this.values.set(key, value),
    removeProperty: key => this.values.delete(key),
  };
  contains(node) { return node === this || node === this.link; }
}

function fixture(t, { coarse = false, reduced = false, noCanvas = false, brokenCanvas = false } = {}) {
  let now = 0, nextFrame = 0, width = 800, top = 80;
  const pending = new Map(), intersections = [], resizes = [];
  const root = new Element(), cards = [new Element(), new Element()];
  const pose = card => ({ x: parseFloat(card.values.get('--work-x')) || 0, y: parseFloat(card.values.get('--work-y')) || 0 });
  const rootBox = () => ({ left: 100, top, width, height: 500, right: 100 + width, bottom: top + 500 });
  root.getBoundingClientRect = rootBox;
  cards.forEach((card, i) => {
    card.link = { href: i ? 'https://github.com/jp-knj/astro-diagnostics' : '/journal/water-field/' };
    card.getBoundingClientRect = () => {
      const p = pose(card), left = 100 + i * (width / 2 + 24) + p.x, y = top + i * 64 + p.y;
      return { left, top: y, width: width / 2 - 24, height: 380, right: left + width / 2 - 24, bottom: y + 380 };
    };
  });
  const drawing = { paints: 0, arcs: [], rects: [], masks: [] };
  const context = {
    setTransform() {}, clearRect() { drawing.paints++; }, save() {}, restore() {}, beginPath() {},
    rect(...args) { drawing.rects.push(args); }, clip(rule) { drawing.masks.push(rule); }, setLineDash() {},
    arc(...args) { if (brokenCanvas) throw new Error('Canvas lost'); drawing.arcs.push(args); }, stroke() {},
  };
  const canvas = { getContext: () => noCanvas ? null : context };
  root.querySelectorAll = selector => selector === '[data-floating-card]' ? cards : [];
  root.querySelector = () => canvas;
  const os = Object.assign(new EventTarget(), { matches: reduced });
  const touch = Object.assign(new EventTarget(), { matches: coarse });
  const doc = Object.assign(new EventTarget(), { hidden: false, activeElement: null });
  const win = new EventTarget();
  const replacements = {
    window: win, document: doc, innerWidth: 1440, innerHeight: 900, devicePixelRatio: 2,
    performance: { now: () => now },
    matchMedia: query => query.includes('coarse') ? touch : os,
    requestAnimationFrame: fn => { const id = ++nextFrame; pending.set(id, fn); return id; },
    cancelAnimationFrame: id => pending.delete(id),
    IntersectionObserver: class { constructor(fn) { intersections.push(fn); } observe() {} disconnect() {} },
    ResizeObserver: class { constructor(fn) { resizes.push(fn); } observe() {} disconnect() {} },
  };
  const previous = Object.fromEntries(Object.keys(replacements).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(replacements)) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const instance = mountWorksWaterMotion(root);
  t.after(() => {
    instance.destroy();
    for (const [key, descriptor] of Object.entries(previous)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key];
    }
  });
  function event(target, name, data = {}) {
    const e = new Event(name, { cancelable: true });
    for (const [key, value] of Object.entries(data)) Object.defineProperty(e, key, { value });
    target.dispatchEvent(e); return e;
  }
  function step(ms = 1000 / 60) {
    now += ms;
    const batch = [...pending.values()]; pending.clear();
    batch.forEach(fn => fn(now));
  }
  return { root, cards, instance, canvas, drawing, os, touch, doc, win, event, step,
    positions: () => cards.map(pose), frames: () => pending.size,
    run: seconds => { for (let i = 0; i < seconds * 60; i++) step(); },
    visible(value) { intersections[0]([{ isIntersecting: value }]); },
    resize(value) { width = value; resizes[0](); },
    scroll(value) { top = value; },
  };
}

test('cards drift independently within desktop bounds; touch amplitude is half and Canvas is throttled', t => {
  const f = fixture(t);
  let maxX = 0, maxY = 0;
  for (let i = 0; i < 60 * 35; i++) {
    f.step();
    for (const p of f.positions()) { maxX = Math.max(maxX, Math.abs(p.x)); maxY = Math.max(maxY, Math.abs(p.y)); }
  }
  assert.ok(maxX > 4.5 && maxX <= 6.5);
  assert.ok(maxY > 7 && maxY <= 10.4);
  assert.notDeepEqual(f.positions()[0], f.positions()[1]);
  assert.ok(f.drawing.paints <= 35 * 30 + 2);
  assert.equal(f.canvas.width, (800 + 48) * 1.5);
  f.touch.matches = true; f.event(f.touch, 'change');
  for (let i = 0; i < 60 * 30; i++) {
    f.step();
    for (const p of f.positions()) { assert.ok(Math.abs(p.x) <= 3.25); assert.ok(Math.abs(p.y) <= 5.2); }
  }
});

test('hover and keyboard focus hold only the selected card, then resume continuously', t => {
  const f = fixture(t); f.run(3);
  f.event(f.cards[0], 'pointerenter', { pointerType: 'mouse' });
  const held = f.positions(); f.run(2);
  assert.deepEqual(f.positions()[0], held[0]);
  assert.notDeepEqual(f.positions()[1], held[1]);
  f.event(f.cards[0], 'focusin');
  f.event(f.cards[0], 'pointerleave'); f.run(2);
  assert.deepEqual(f.positions()[0], held[0]);
  f.event(f.cards[0], 'focusout', { relatedTarget: null }); f.step();
  const next = f.positions()[0];
  assert.ok(Math.hypot(next.x - held[0].x, next.y - held[0].y) < 2);
  f.run(.6); assert.notDeepEqual(f.positions()[0], held[0]);
  assert.equal(f.event(f.cards[0], 'keydown', { key: 'Enter' }).defaultPrevented, false);
  assert.equal(f.event(f.cards[0], 'click').defaultPrevented, false);
  assert.equal(f.cards[0].link.href, '/journal/water-field/');
});

test('touch scroll/cancel and pointer release keep native defaults and release held cards', t => {
  const f = fixture(t, { coarse: true }); f.run(2);
  for (const release of ['pointercancel', 'pointerup']) {
    const down = { pointerType: 'touch', pointerId: 3, clientX: 200, clientY: 200 };
    assert.equal(f.event(f.cards[0], 'pointerdown', down).defaultPrevented, false);
    assert.equal(f.event(f.root, 'pointerdown', down).defaultPrevented, false);
    const p = f.positions()[0]; f.run(1);
    assert.deepEqual(f.positions()[0], p);
    assert.equal(f.event(f.root, 'pointermove', { ...down, clientY: 300 }).defaultPrevented, false);
    f.event(f.win, release, { pointerId: 3 }); f.run(1);
    assert.notDeepEqual(f.positions()[0], p);
  }
});

test('ripples are bounded, masked away from text, expire, and push neighbouring cards', t => {
  const f = fixture(t); f.run(1);
  const baseline = f.positions();
  for (let i = 0; i < 10; i++) {
    f.event(f.root, 'pointermove', { pointerType: 'mouse', clientX: 470, clientY: 300 });
    f.run(.2);
  }
  f.drawing.arcs.length = 0; f.run(.04);
  assert.ok(f.drawing.arcs.length > 0 && f.drawing.arcs.length <= 10);
  assert.ok(f.drawing.masks.every(rule => rule === 'evenodd'));
  assert.ok(f.drawing.rects.some(rect => rect[2] === 396 && rect[3] === 400));
  const waved = f.positions();
  assert.notDeepEqual(waved, baseline);
  f.run(5); f.drawing.arcs.length = 0; f.run(.1);
  assert.equal(f.drawing.arcs.length, 0);
  // Replay the same time with no input to distinguish the ripple from idle drift.
  f.instance.setMotion(false); f.instance.setMotion(true); f.run(3.04);
  assert.ok(f.positions().some((p, i) => Math.hypot(p.x - waved[i].x, p.y - waved[i].y) > .05));
});

test('OS motion preference, hidden documents and offscreen collections stop frames without a resume jump', t => {
  const f = fixture(t, { reduced: true });
  assert.equal(f.frames(), 0);
  f.os.matches = false; f.event(f.os, 'change'); f.run(2);
  for (const hide of ['viewport', 'document']) {
    const p = f.positions();
    if (hide === 'viewport') f.visible(false); else { f.doc.hidden = true; f.event(f.doc, 'visibilitychange'); }
    assert.equal(f.frames(), 0); f.step(30000);
    assert.deepEqual(f.positions(), p);
    if (hide === 'viewport') f.visible(true); else { f.doc.hidden = false; f.event(f.doc, 'visibilitychange'); }
    f.step(); assert.deepEqual(f.positions(), p);
    f.run(1); assert.notDeepEqual(f.positions(), p);
  }
  f.os.matches = true; f.event(f.os, 'change');
  assert.deepEqual(f.positions(), [{ x: 0, y: 0 }, { x: 0, y: 0 }]);
  assert.equal(f.frames(), 0);
});

test('resize does not accumulate offsets; bfcache and teardown preserve real links', t => {
  const f = fixture(t); f.run(2);
  const p = f.positions(); f.resize(640); f.step();
  assert.ok(Math.abs(f.positions()[0].x - p[0].x) < .5);
  f.event(f.win, 'pagehide', { persisted: true });
  assert.equal(f.frames(), 0); f.step(10000);
  f.event(f.win, 'pageshow'); f.step();
  assert.equal(f.frames(), 1);
  assert.equal(mountWorksWaterMotion(f.root), f.instance);
  f.instance.destroy(); assert.equal(f.frames(), 0);
  assert.equal(f.root.dataset.worksWater, undefined);
  assert.equal(f.cards[0].values.size, 0);
  assert.equal(f.event(f.cards[0], 'click').defaultPrevented, false);
});

for (const config of [{ noCanvas: true }, { brokenCanvas: true }]) {
  test(`Canvas failure only removes ripples: ${JSON.stringify(config)}`, t => {
    const f = fixture(t, config);
    f.event(f.root, 'pointerdown', { pointerType: 'mouse', clientX: 400, clientY: 300 });
    f.run(2);
    assert.equal(f.root.dataset.worksRipples, undefined);
    assert.ok(f.positions().some(p => p.x !== 0));
    assert.equal(f.event(f.cards[1], 'click').defaultPrevented, false);
    assert.equal(f.cards[1].link.href, 'https://github.com/jp-knj/astro-diagnostics');
  });
}

test('scrolling adds bounded card inertia and ripples while focused links stay still', t => {
  const f = fixture(t); f.run(1);
  const before = f.positions();
  f.win.scrollY = 120;
  assert.equal(f.event(f.win, 'scroll').defaultPrevented, false);
  f.run(.2);
  assert.ok(f.positions()[0].y > before[0].y + 2);
  assert.ok(f.drawing.arcs.length > 0);
  f.event(f.cards[0], 'focusin');
  const focused = f.positions()[0];
  f.win.scrollY = 400; f.event(f.win, 'scroll'); f.run(.3);
  assert.deepEqual(f.positions()[0], focused);
  assert.ok(f.positions().every(p => Math.abs(p.y) <= 15.6));
});
