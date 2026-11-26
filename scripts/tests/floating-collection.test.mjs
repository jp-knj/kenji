/**
 * Native API contract tests with a minimal DOM/canvas double.
 * These verify node identity and recovery, not browser rendering or hit-testing.
 * Run: node --test scripts/tests/floating-collection.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {mountFloatingCollection} from '../../public/floating-collection.js';

function fixture(options = {}) {
  const config = {native: true, pixels: true, ...options};
  let document;
  const pendingPaints = new Set(), rafs = new Map(), observers = [], images = [], listeners = [];
  let rafId = 0, now = 0;
  const makeStyle = () => ({removeProperty(name) { delete this[name]; }});
  class Element extends EventTarget {
    constructor(tag = 'div', attrs = {}) {
      super(); this.tagName = tag.toUpperCase(); this.children = []; this.parentElement = null;
      this.attributes = new Map(Object.entries(attrs)); this.style = makeStyle(); this.dataset = {};
      this.offsetLeft = 0; this.offsetTop = 0; this.offsetWidth = 600; this.offsetHeight = 360;
      this.clientWidth = 600; this.className = '';
    }
    append(...elements) {
      for (const element of elements) {
        if (element.parentElement) {
          if (element.contains(document.activeElement)) document.activeElement = null;
          element.remove();
        }
        element.parentElement = this; this.children.push(element);
      }
    }
    remove() {
      if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(child => child !== this);
      this.parentElement = null;
    }
    contains(element) { return element === this || this.children.some(child => child.contains(element)); }
    setAttribute(name, value) { this.attributes.set(name, String(value)); if (name === 'content' && config.native) this.content = value; }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    removeAttribute(name) { this.attributes.delete(name); if (name === 'style') this.style = makeStyle(); }
    focus() { document.activeElement = this; }
    closest(selector) { return selector.split(',').includes(this.tagName.toLowerCase()) ? this : this.parentElement?.closest(selector); }
    querySelectorAll(selector) {
      const matches = element => selector === 'img' ? element.tagName === 'IMG' : element.attributes.has(selector.match(/\[([^\]]+)\]/)?.[1]);
      if (selector.startsWith(':scope >')) return this.children.filter(matches);
      return this.children.flatMap(child => [...(matches(child) ? [child] : []), ...child.querySelectorAll(selector)]);
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
    getBoundingClientRect() { return {x: 10, y: 100, left: 10, top: 100, right: 610, bottom: 460, width: 600, height: 360}; }
  }
  class Canvas extends Element {
    constructor(attrs = {}) {
      super('canvas', attrs); this.width = 300; this.height = 150;
      this.calls = []; this.reads = [];
      this.context = {
        setTransform() {}, clearRect() {}, beginPath() {}, moveTo() {}, arc() {}, fill() {},
        lineTo() {},
        stroke: () => { if (config.surfaceFails && this.attributes.has('data-collection-reflection')) throw new Error('Surface draw failed'); },
        drawImage: (image, ...args) => { this.calls.push({image, args}); },
        save() {}, restore() {}, translate() {}, rotate() {},
        getImageData: (x, y, width, height) => {
          this.reads.push({x, y, width, height});
          const hasPixels = config.pixels && (!config.textOnly || (width > 4 && height > 4));
          return {data: Uint8ClampedArray.from({length: 64}, (_, i) => i % 4 === 3 && hasPixels ? 255 : 0)};
        },
      };
      if (config.native) this.context.drawElementImage = (element, ...args) => {
        if (this.failDraw) throw new Error('Native draw failed');
        this.calls.push({element, args});
      };
    }
    getContext() { return config.noContext ? null : this.context; }
    requestPaint() {
      if (config.requestFails) throw new Error('Native request failed');
      pendingPaints.add(this);
    }
  }
  const windowEvents = new EventTarget();
  const reduced = Object.assign(new EventTarget(), {matches: Boolean(config.reduced)});
  document = Object.assign(new EventTarget(), {
    hidden: false, activeElement: null,
    createElement: tag => tag === 'canvas' ? new Canvas() : new Element(tag),
    fonts: {ready: Promise.resolve()},
  });
  class Observer {
    constructor(callback) { this.callback = callback; this.targets = []; observers.push(this); }
    observe(target) { this.targets.push(target); }
    disconnect() { this.targets = []; }
  }
  class Intersection extends Observer {}
  Object.assign(globalThis, {
    document, HTMLElement: Element, HTMLCanvasElement: Canvas,
    window: {devicePixelRatio: 3, scrollY: 0, scrollBy() {}, addEventListener(name, handler, options) {
      listeners.push({name, options}); windowEvents.addEventListener(name, handler, options);
    }},
    devicePixelRatio: 3, innerWidth: 1000, innerHeight: 800,
    matchMedia: () => reduced, ResizeObserver: Observer, IntersectionObserver: Intersection,
    requestAnimationFrame: callback => { rafs.set(++rafId, callback); return rafId; },
    cancelAnimationFrame: id => rafs.delete(id),
    Image: class { constructor() { this.naturalWidth = 0; this.naturalHeight = 0; images.push(this); } },
  });
  const root = new Element(), stage = new Element('div', {'data-collection-stage': ''});
  if (config.list) root.dataset.collectionPresentation = 'list';
  const water = new Canvas({'data-collection-water': ''});
  const reflection = config.list ? new Canvas({'data-collection-reflection': ''}) : null;
  const list = new Element('ul', {'data-collection-list': ''});
  const cards = [], links = [], headings = [];
  for (let i = 0; i < (config.list ? 3 : 2); i++) {
    const card = new Element('li', {'data-floating-card': ''});
    card.offsetLeft = 12 + 300 * i; card.offsetTop = 12; card.offsetWidth = 264; card.offsetHeight = 330;
    if (config.list) {
      card.offsetLeft = 6; card.offsetTop = 6 + i * 120; card.offsetWidth = 588; card.offsetHeight = 108;
      card.dataset.cardId = `item-${i}`;
    }
    const link = new Element('a', {href: `/journal/item-${i}/`}), heading = new Element('h3');
    link.append(heading, new Element('img'));
    card.append(link); list.append(card);
    cards.push(card); links.push(link); headings.push(heading);
  }
  if (config.list) list.offsetHeight = cards.length * 120;
  stage.append(list); root.append(water); if (reflection) root.append(reflection); root.append(stage);
  if (config.focused) links[0].focus();
  const instance = mountFloatingCollection(root);
  function flushPaints() {
    const current = [...pendingPaints]; pendingPaints.clear();
    for (const canvas of current) if (canvas.parentElement) canvas.dispatchEvent(new Event('paint'));
  }
  function step(milliseconds = 34) {
    now += milliseconds;
    const callbacks = [...rafs.values()]; rafs.clear();
    for (const callback of callbacks) callback(now);
    flushPaints();
  }
  function event(element, type, properties = {}) {
    const event = new Event(type, {cancelable: true});
    Object.assign(event, properties); element.dispatchEvent(event);
    return event;
  }
  function visible(value) {
    for (const observer of observers) if (observer instanceof Intersection && observer.targets.length) observer.callback([{isIntersecting: value}]);
  }
  function resizeWater(width, height) {
    water.getBoundingClientRect = () => ({x: 10, y: 100, left: 10, top: 100, right: 10 + width, bottom: 100 + height, width, height});
    for (const observer of observers) {
      if (!(observer instanceof Intersection) && observer.targets.includes(water)) observer.callback([{target: water}]);
    }
  }
  const htmlCanvas = () => stage.children.find(child => child.className === 'fc-html-canvas');
  function scrollTo(y) { window.scrollY = y; return event(windowEvents, 'scroll'); }
  return {config, root, stage, list, water, reflection, cards, links, headings, instance, document, windowEvents, reduced,
    step, flushPaints, event, visible, resizeWater, htmlCanvas, rafs, images, listeners, scrollTo};
}

function assertListBounds(f) {
  const positions = f.instance.getState().positions;
  const bounds = positions.map((pose, index) => {
    const card = f.cards[index];
    assert.ok(Math.hypot(pose.x, pose.y) <= 6, 'row translation stays within six pixels');
    assert.ok(Math.abs(pose.y) <= 4, 'vertical travel preserves the row gap');
    assert.ok(Math.abs(pose.angle) <= Math.min(Math.PI / 360, 3 / card.offsetWidth), 'rotation remains readable');
    const halfHeight = Math.abs(Math.sin(pose.angle)) * card.offsetWidth / 2
      + Math.abs(Math.cos(pose.angle)) * card.offsetHeight / 2;
    const center = card.offsetTop + card.offsetHeight / 2 + pose.y;
    return {top: center - halfHeight, bottom: center + halfHeight};
  });
  for (let i = 1; i < bounds.length; i++) assert.ok(bounds[i].top > bounds[i - 1].bottom, 'whole-row link targets do not overlap');
}

test('unsupported API keeps the real list, freezes a held card, and shares ripple input', t => {
  const f = fixture({native: false}); t.after(() => f.instance.destroy());
  assert.equal(f.instance.getState().renderer, 'dom');
  assert.equal(f.list.parentElement, f.stage);
  assert.equal(f.root.dataset.collectionFallback, 'unsupported');
  f.step(); f.step();
  f.event(f.cards[0], 'pointerenter', {pointerType: 'mouse', clientX: 140, clientY: 160});
  const held = f.instance.getState().positions[0], other = f.instance.getState().positions[1];
  for (let i = 0; i < 8; i++) f.step();
  assert.deepEqual(f.instance.getState().positions[0], held);
  assert.notDeepEqual(f.instance.getState().positions[1], other);
  assert.ok(f.instance.getState().water.ripples > 0);
  assert.equal(f.instance.getState().water.lastInput, 'control');
  f.event(f.cards[0], 'pointerleave'); f.step();
  assert.notDeepEqual(f.instance.getState().positions[0], held);
  assert.equal(f.links[0].getAttribute('href'), '/journal/item-0/');
});

test('native draws the original HTML cards at DPR 2 and obeys visibility and pause', t => {
  const f = fixture(); t.after(() => f.instance.destroy()); f.flushPaints();
  const canvas = f.htmlCanvas();
  assert.equal(f.instance.getState().renderer, 'html-in-canvas');
  assert.equal(f.list.parentElement, canvas);
  assert.equal(f.list.children[0], f.cards[0]);
  assert.equal(f.cards[0].children[0], f.links[0]);
  assert.equal(f.links[0].children[0], f.headings[0]);
  assert.equal(canvas.getAttribute('aria-hidden'), null);
  assert.deepEqual(canvas.calls.slice(0, 2).map(call => call.element), f.cards);
  assert.deepEqual(canvas.calls[0].args.slice(2), [528, 660]);
  assert.equal(f.instance.getState().dpr, 2);
  f.step();
  const atThirtyFps = f.instance.getState().paints;
  f.step(16);
  assert.equal(f.instance.getState().paints, atThirtyFps);
  f.step(18);
  assert.ok(f.instance.getState().paints > atThirtyFps);
  const before = f.instance.getState();
  f.visible(false); f.resizeWater(640, 400); f.step(1000); f.step(1000);
  assert.equal(f.instance.getState().paints, before.paints);
  assert.equal(f.instance.getState().water.frames, before.water.frames);
  assert.equal(f.instance.getState().water.width, 640);
  f.visible(true); f.step();
  assert.ok(f.instance.getState().water.frames > before.water.frames);
  f.instance.setMotion(false); f.step();
  const paused = f.instance.getState(); f.step(1000);
  assert.equal(f.instance.getState().time, paused.time);
  assert.deepEqual(f.instance.getState().positions, paused.positions);
  f.instance.setMotion(true); f.step(); f.step();
  assert.ok(f.instance.getState().time > paused.time);
});

test('touch gestures retain native defaults and release held cards on pointercancel or pointerup', t => {
  const f = fixture({native: false}); t.after(() => f.instance.destroy()); f.step();
  const down = f.event(f.cards[0], 'pointerdown', {pointerType: 'touch', clientX: 140, clientY: 160});
  assert.equal(down.defaultPrevented, false);
  assert.equal(f.instance.getState().held[0], true);
  const held = f.instance.getState().positions[0];
  const move = f.event(f.cards[0], 'pointermove', {pointerType: 'touch', clientX: 140, clientY: 240});
  f.step();
  assert.equal(move.defaultPrevented, false);
  assert.deepEqual(f.instance.getState().positions[0], held);
  const cancel = f.event(f.windowEvents, 'pointercancel', {pointerType: 'touch'});
  assert.equal(cancel.defaultPrevented, false);
  assert.equal(f.instance.getState().held[0], false);
  f.step();
  assert.notDeepEqual(f.instance.getState().positions[0], held);
  assert.equal(f.event(f.cards[0], 'pointerdown', {pointerType: 'touch', clientX: 140, clientY: 160}).defaultPrevented, false);
  const up = f.event(f.windowEvents, 'pointerup', {pointerType: 'touch'});
  assert.equal(up.defaultPrevented, false);
  assert.equal(f.instance.getState().held[0], false);
  const click = f.event(f.cards[0], 'click', {detail: 1, clientX: 140, clientY: 160});
  assert.equal(click.defaultPrevented, false);
  assert.equal(f.links[0].getAttribute('href'), '/journal/item-0/');
});

test('paint failure restores the same focused anchor and semantic list', t => {
  const f = fixture(); t.after(() => f.instance.destroy()); f.flushPaints();
  f.links[0].focus(); f.event(f.cards[0], 'focusin');
  f.htmlCanvas().failDraw = true; f.step();
  assert.equal(f.instance.getState().renderer, 'dom');
  assert.equal(f.root.dataset.collectionFallback, 'paint-failed');
  assert.equal(f.list.parentElement, f.stage);
  assert.equal(f.document.activeElement, f.links[0]);
  assert.equal(f.list.children.length, 2);
  assert.equal(f.list.children[0].children[0], f.links[0]);
  assert.equal(f.cards[0].getAttribute('drawable'), null);
  assert.equal(f.htmlCanvas(), undefined);
});

test('requestPaint failure and silent empty paints both recover without replacing content', () => {
  for (const config of [{requestFails: true}, {pixels: false}]) {
    const f = fixture({...config, focused: true});
    f.flushPaints();
    assert.equal(f.instance.getState().renderer, 'dom');
    assert.equal(f.list.parentElement, f.stage);
    assert.equal(f.document.activeElement, f.links[0]);
    assert.equal(f.list.children[0].children[0], f.links[0]);
    assert.equal(f.htmlCanvas(), undefined);
    f.instance.destroy();
  }
});

test('missing initial paint times out to readable HTML', async t => {
  const f = fixture({focused: true}); t.after(() => f.instance.destroy());
  // Deliberately never dispatch the browser paint event.
  await new Promise(resolve => setTimeout(resolve, 1250));
  assert.equal(f.root.dataset.collectionFallback, 'paint-timeout');
  assert.equal(f.list.parentElement, f.stage);
  assert.equal(f.document.activeElement, f.links[0]);
});

test('hidden documents stop frames; reduced motion and unavailable Canvas keep links usable', () => {
  const f = fixture(); f.flushPaints(); f.step();
  f.document.hidden = true; f.document.dispatchEvent(new Event('visibilitychange'));
  const before = f.instance.getState(); f.resizeWater(680, 420); f.step(500);
  assert.equal(f.instance.getState().paints, before.paints);
  assert.equal(f.instance.getState().water.frames, before.water.frames);
  assert.equal(f.instance.getState().water.width, 680);
  f.document.hidden = false; f.document.dispatchEvent(new Event('visibilitychange')); f.step();
  assert.ok(f.instance.getState().water.frames > before.water.frames);
  f.instance.destroy();
  for (const config of [{reduced: true}, {noContext: true}]) {
    const staticField = fixture(config); staticField.flushPaints(); staticField.step();
    assert.equal(staticField.instance.getState().motion, false);
    assert.equal(staticField.links[0].getAttribute('href'), '/journal/item-0/');
    staticField.links[0].focus();
    assert.equal(staticField.document.activeElement, staticField.links[0]);
    if (config.noContext) assert.equal(staticField.instance.setMotion(true), false);
    staticField.instance.destroy();
  }
});

test('list rows sway then settle while line-only water shares the same clock and pause state', t => {
  const f = fixture({native: false, list: true}); t.after(() => f.instance.destroy());
  f.step(); f.step();
  assert.equal(f.root.dataset.collectionSurface, 'ready');
  f.links[1].focus(); f.event(f.cards[1], 'focusin');
  for (let i = 0; i < 10; i++) f.step();
  const active = f.instance.getState();
  assert.ok(Math.hypot(active.positions[1].x, active.positions[1].y) > .5);
  assertListBounds(f);
  assert.match(f.cards[1].style.transform, /^translate\(/);
  assert.equal(f.root.dataset.collectionLastInput, 'focus');
  assert.equal(active.surface.selected, 1); assert.equal(active.surface.active, true);
  assert.equal(f.root.dataset.collectionSurfaceSelection, 'item-1');
  assert.ok(active.surface.ripples > 0); assert.ok(active.water.ripples > 0);
  assert.equal(active.surface.time, active.time); assert.equal(active.surface.frames, active.water.frames);
  assert.equal(f.reflection.calls.length, 0, 'water surface paints only paths, never imagery');
  assert.equal(f.images.length, 0, 'surface never loads background images');
  assert.ok(f.rafs.size <= 1, 'the surface must not schedule its own animation frame');
  f.visible(false); f.step(1000);
  assert.equal(f.instance.getState().surface.frames, active.surface.frames);
  f.visible(true); f.step();
  for (let i = 0; i < 180; i++) { f.step(); assertListBounds(f); }
  const settled = f.instance.getState().positions[1];
  assert.ok(Math.hypot(settled.x, settled.y) < .04, 'held rows settle for reading');
  f.instance.setMotion(false); f.step();
  const paused = f.instance.getState(); f.step(1000);
  assert.equal(f.instance.getState().surface.frames, paused.surface.frames);
  f.event(f.cards[1], 'focusout', {relatedTarget: null}); f.event(f.cards[0], 'focusin'); f.step();
  const selectedWhilePaused = f.instance.getState();
  assert.equal(selectedWhilePaused.surface.selected, 0); assert.equal(selectedWhilePaused.surface.time, paused.time);
  assert.equal(selectedWhilePaused.surface.lineStrength, .1);
  assert.deepEqual(selectedWhilePaused.positions, paused.positions);
});

test('transparent list rows remain native after probing the whole text area once', t => {
  const f = fixture({list: true, textOnly: true}); t.after(() => f.instance.destroy());
  f.flushPaints(); f.step();
  const canvas = f.htmlCanvas();
  assert.equal(f.instance.getState().renderer, 'html-in-canvas');
  assert.equal(f.list.parentElement, canvas); assert.equal(f.list.children[0], f.cards[0]);
  assert.equal(canvas.reads.length, 1);
  assert.deepEqual(canvas.reads[0], {x: 12, y: 12, width: 1176, height: 216});
  assertListBounds(f);
});

test('a failed list reflection restores ordinary rules without disturbing the focused link', t => {
  const f = fixture({native: false, list: true}); t.after(() => f.instance.destroy());
  f.step(); f.links[1].focus(); f.event(f.cards[1], 'focusin');
  f.config.surfaceFails = true; f.step();
  assert.equal(f.root.dataset.collectionSurface, undefined);
  assert.equal(f.instance.getState().surface.failed, true);
  assert.equal(f.root.dataset.collectionSurfaceFallback, 'draw-failed');
  assert.equal(f.document.activeElement, f.links[1]); assert.equal(f.list.parentElement, f.stage);
  assert.equal(f.links[1].getAttribute('href'), '/journal/item-1/');
  assertListBounds(f);
});

test('list scroll input is passive, throttled by the shared clock, and stops out of view or when paused', t => {
  const f = fixture({native: false, list: true}); t.after(() => f.instance.destroy());
  f.step(); f.step();
  assert.equal(f.listeners.find(listener => listener.name === 'scroll').options.passive, true);
  assert.equal(f.scrollTo(36).defaultPrevented, false);
  assert.equal(f.instance.getState().scrollPulses, 1);
  assert.equal(f.root.dataset.collectionLastInput, 'scroll');
  f.scrollTo(72);
  assert.equal(f.instance.getState().scrollPulses, 1);
  for (let i = 0; i < 7; i++) f.step();
  f.scrollTo(108);
  assert.equal(f.instance.getState().scrollPulses, 2);
  for (let i = 0; i < 12; i++) { f.step(); assertListBounds(f); }
  assert.ok(f.instance.getState().positions.some(pose => Math.hypot(pose.x, pose.y) > .5));
  assert.ok(f.instance.getState().water.ripples > 0);
  assert.ok(f.rafs.size <= 1);
  f.visible(false); f.scrollTo(144); f.step(1000);
  assert.equal(f.instance.getState().scrollPulses, 2);
  f.visible(true); f.step(); f.instance.setMotion(false); f.step();
  f.scrollTo(180);
  assert.equal(f.instance.getState().scrollPulses, 2);
  const paused = f.instance.getState(); f.step(1000);
  assert.deepEqual(f.instance.getState().positions, paused.positions);
  assert.equal(f.instance.getState().surface.frames, paused.surface.frames);
});

test('reduced motion keeps every list link and thumbnail usable without sway or input ripples', t => {
  const f = fixture({native: false, list: true, reduced: true}); t.after(() => f.instance.destroy());
  f.step(); f.step();
  f.links[1].focus(); f.event(f.cards[1], 'focusin');
  f.event(f.cards[0], 'pointerenter', {pointerType: 'mouse', clientX: 140, clientY: 160});
  f.scrollTo(80); f.step(); f.step();
  const state = f.instance.getState();
  assert.equal(state.motion, false);
  assert.deepEqual(state.positions, f.cards.map(() => ({x: 0, y: 0, angle: 0})));
  assert.equal(state.water.ripples, 0); assert.equal(state.surface.ripples, 0);
  assert.equal(state.scrollPulses, 0); assert.equal(f.rafs.size, 0);
  assert.equal(f.document.activeElement, f.links[1]);
  for (let i = 0; i < f.cards.length; i++) {
    assert.equal(f.links[i].getAttribute('href'), `/journal/item-${i}/`);
    assert.ok(f.links[i].querySelector('img'));
  }
});
