/**
 * Native API contract tests with a minimal DOM/canvas double.
 * These verify node identity and recovery, not browser rendering or hit-testing.
 * Run: node --test scripts/tests/floating-collection.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {mountFloatingCollection} from '../../src/scripts/floating-collection.js';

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
    matches(selector) {
      return selector.split(',').some(part => {
        const target = part.trim().split(/\s+/).at(-1);
        if (target.startsWith('[')) return this.attributes.has(target.slice(1, -1));
        if (target.startsWith('.')) return this.className.split(/\s+/).includes(target.slice(1));
        return this.tagName.toLowerCase() === target;
      });
    }
    closest(selector) { return this.matches(selector) ? this : this.parentElement?.closest(selector); }
    querySelectorAll(selector) {
      const matches = element => element.matches(selector);
      if (selector.startsWith(':scope >')) return this.children.filter(matches);
      return this.children.flatMap(child => [...(matches(child) ? [child] : []), ...child.querySelectorAll(selector)]);
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
    getBoundingClientRect() {
      const width = config.width ?? 600;
      return {x: 10, y: 100, left: 10, top: 100, right: 10 + width, bottom: 460, width, height: 360};
    }
  }
  class Canvas extends Element {
    constructor(attrs = {}) {
      super('canvas', attrs); this.width = 300; this.height = 150;
      this.calls = []; this.reads = []; this.dots = []; this.translations = []; this.rotations = []; this.clears = 0;
      this.context = {
        setTransform() {},
        clearRect: () => { this.dots = []; this.clears++; },
        beginPath() {}, moveTo() {},
        arc: (x, y, radius) => {
          if (this.attributes.has('data-journal-water')) this.dots.push({x, y, radius, alpha: this.context.globalAlpha});
        },
        fill: () => {
          if (config.atmosphereFails && this.attributes.has('data-journal-water')) throw new Error('Atmosphere draw failed');
        },
        lineTo() {}, closePath() {}, fillRect() {},
        createLinearGradient() { return {addColorStop() {}}; },
        stroke: () => { if (config.surfaceFails && this.attributes.has('data-collection-reflection')) throw new Error('Surface draw failed'); },
        drawImage: (image, ...args) => { this.calls.push({image, args}); },
        save() {}, restore() {},
        translate: (x, y) => { this.translations.push([x, y]); },
        rotate: angle => { this.rotations.push(angle); },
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
    window: {devicePixelRatio: config.dpr ?? 3, scrollY: 0, scrollBy() {}, addEventListener(name, handler, options) {
      listeners.push({name, options}); windowEvents.addEventListener(name, handler, options);
    }},
    devicePixelRatio: config.dpr ?? 3, innerWidth: 1000, innerHeight: 800,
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
  const section = config.section ? new Element('section', {'data-journal-water-section': ''}) : null;
  const atmosphere = section ? new Canvas({'data-journal-water': ''}) : null;
  const backdrop = section ? new Element('img', {'data-journal-backdrop-image': ''}) : null;
  const rect = (left, top, width, height) => ({x: left, y: top, left, top, right: left + width, bottom: top + height, width, height});
  if (section) {
    // The section's heading is visible while its list is initially below the
    // viewport, as on a narrow screen or at the beginning of the section.
    section.getBoundingClientRect = () => rect(0, 100 - window.scrollY, config.sectionWidth ?? 900, 1200);
    const collectionRect = () => rect(260, 900 - window.scrollY, 600, 360);
    root.getBoundingClientRect = collectionRect;
    water.getBoundingClientRect = collectionRect;
    stage.getBoundingClientRect = collectionRect;
    atmosphere.getBoundingClientRect = section.getBoundingClientRect;
    const intro = new Element(), heading = new Element('h2');
    intro.className = 'journal-intro';
    heading.getBoundingClientRect = () => rect(28, 160 - window.scrollY, 220, 130);
    intro.append(heading); section.append(backdrop, atmosphere, intro, root);
  }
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
  function visibleTarget(target, value) {
    for (const observer of observers) {
      if (observer instanceof Intersection && observer.targets.includes(target)) observer.callback([{target, isIntersecting: value}]);
    }
  }
  function resizeWater(width, height) {
    water.getBoundingClientRect = () => ({x: 10, y: 100, left: 10, top: 100, right: 10 + width, bottom: 100 + height, width, height});
    for (const observer of observers) {
      if (!(observer instanceof Intersection) && observer.targets.includes(water)) observer.callback([{target: water}]);
    }
  }
  const htmlCanvas = () => stage.children.find(child => child.className === 'fc-html-canvas');
  function scrollTo(y) { window.scrollY = y; return event(windowEvents, 'scroll'); }
  return {config, root, stage, list, water, reflection, section, atmosphere, backdrop, cards, links, headings, instance, document, windowEvents, reduced,
    step, flushPaints, event, visible, visibleTarget, resizeWater, htmlCanvas, rafs, images, listeners, scrollTo};
}

function assertListBounds(f) {
  const positions = f.instance.getState().positions;
  const bounds = positions.map((pose, index) => {
    const card = f.cards[index];
    assert.ok(Math.hypot(pose.x, pose.y) <= 9, 'row translation stays within the expanded nine pixels');
    assert.ok(Math.abs(pose.y) <= 6, 'vertical travel preserves the row gap');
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
  const atThirtyFps = f.instance.getState().water.frames;
  f.step(16);
  assert.equal(f.instance.getState().water.frames, atThirtyFps);
  f.step(18);
  assert.ok(f.instance.getState().water.frames > atThirtyFps);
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
  assert.match(f.cards[1].style.transform, /^translate3d\(/);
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

test('expanded Journal sway exceeds the old range without jumps, overlap or extra animation clocks', t => {
  const f = fixture({native: false, list: true, dpr: 1}); t.after(() => f.instance.destroy());
  f.step(); f.step();
  const before = f.instance.getState().positions[1];
  for (let i = 0; i < 3; i++) f.event(f.cards[1], 'pointerdown', {pointerType: 'mouse', clientX: 200, clientY: 240});
  assert.deepEqual(f.instance.getState().positions[1], before, 'input does not jump the link position');
  let previous = before, peak = 0, largestStep = 0;
  const transforms = new Set();
  for (let i = 0; i < 120; i++) {
    f.step(); const pose = f.instance.getState().positions[1];
    peak = Math.max(peak, Math.hypot(pose.x, pose.y));
    largestStep = Math.max(largestStep, Math.hypot(pose.x - previous.x, pose.y - previous.y));
    transforms.add(f.cards[1].style.transform); previous = pose;
    assertListBounds(f); assert.ok(f.rafs.size <= 1);
  }
  assert.ok(peak > 6 && peak <= 9, `expanded travel: ${peak}`);
  assert.ok(largestStep < 1, `subpixel movement at 30fps: ${largestStep}`);
  assert.ok(transforms.size > 100, 'slow subpixel changes remain visible between frames');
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

test('section water keeps its shared clock while offscreen native rows wait, and obeys every pause boundary', async t => {
  const f = fixture({list: true, section: true}); t.after(() => f.instance.destroy());
  f.visibleTarget(f.water, false); f.visibleTarget(f.section, true);
  f.step();
  const initial = f.instance.getState();
  assert.equal(initial.renderer, 'html-in-canvas');
  assert.equal(initial.visible, false);
  assert.equal(initial.water.visible, true);
  assert.equal(initial.paints, 0);
  assert.equal(initial.atmosphere.ready, true);
  assert.equal(initial.atmosphere.failed, false);
  assert.deepEqual([initial.atmosphere.width, initial.atmosphere.height, initial.atmosphere.dpr], [900, 1200, 2]);
  assert.ok(initial.atmosphere.points > 300 && initial.atmosphere.points <= 1000);
  const initialBackdrop = f.backdrop.style.transform;
  for (let i = 0; i < 8; i++) f.step();
  const headingOnly = f.instance.getState();
  assert.ok(headingOnly.atmosphere.time > initial.atmosphere.time);
  assert.ok(headingOnly.atmosphere.frames > initial.atmosphere.frames);
  assert.equal(headingOnly.atmosphere.time, headingOnly.water.time);
  assert.equal(headingOnly.paints, 0, 'an offscreen native canvas must not request paints');
  assert.notDeepEqual(headingOnly.atmosphere.sampleOffset, initial.atmosphere.sampleOffset);
  assert.notEqual(f.backdrop.style.transform, initialBackdrop, 'The image moves while the heading is visible');
  assert.ok(f.rafs.size <= 1, 'section dots and the background image use the existing frame clock');

  const pointer = f.event(f.section, 'pointerdown', {pointerType: 'mouse', clientX: 160, clientY: 230});
  assert.equal(pointer.defaultPrevented, false);
  assert.equal(f.instance.getState().atmosphere.totalPulses, headingOnly.atmosphere.totalPulses + 1);
  assert.ok(f.instance.getState().water.ripples > 0, 'heading-side input also enters the shared water field');
  // A never-painted list must not trigger the native paint watchdog simply
  // because its section-wide water is visible.
  await new Promise(resolve => setTimeout(resolve, 1250));
  assert.equal(f.instance.getState().renderer, 'html-in-canvas');
  assert.equal(f.root.dataset.collectionFallback, undefined);
  assert.equal(f.instance.getState().paints, 0);

  f.visibleTarget(f.section, false);
  const offscreenBackdrop = f.backdrop.style.transform;
  const offscreen = f.instance.getState(); f.step(1000);
  assert.equal(f.backdrop.style.transform, offscreenBackdrop);
  assert.equal(f.instance.getState().atmosphere.frames, offscreen.atmosphere.frames);
  assert.equal(f.instance.getState().water.frames, offscreen.water.frames);
  f.visibleTarget(f.section, true); f.step();
  assert.ok(f.instance.getState().atmosphere.frames > offscreen.atmosphere.frames);

  f.document.hidden = true; f.event(f.document, 'visibilitychange');
  const hiddenBackdrop = f.backdrop.style.transform;
  const hidden = f.instance.getState(); f.step(1000);
  assert.equal(f.backdrop.style.transform, hiddenBackdrop);
  assert.equal(f.instance.getState().atmosphere.frames, hidden.atmosphere.frames);
  f.document.hidden = false; f.event(f.document, 'visibilitychange'); f.step();
  assert.ok(f.instance.getState().atmosphere.frames > hidden.atmosphere.frames);

  f.reduced.matches = true; f.event(f.reduced, 'change'); f.step();
  const reduced = f.instance.getState(); f.step(1000);
  assert.equal(reduced.motion, false);
  assert.equal(f.backdrop.style.transform, undefined, 'Reduced motion restores the static image');
  assert.equal(reduced.atmosphere.pulses, 0);
  assert.equal(f.instance.getState().atmosphere.frames, reduced.atmosphere.frames);
  f.event(f.section, 'pointerdown', {pointerType: 'touch', clientX: 160, clientY: 230});
  assert.equal(f.instance.getState().atmosphere.totalPulses, reduced.atmosphere.totalPulses);
  f.reduced.matches = false; f.event(f.reduced, 'change'); f.step(); f.step();
  assert.ok(f.instance.getState().atmosphere.time > reduced.atmosphere.time);

  f.instance.setMotion(false); f.step();
  const pausedBackdrop = f.backdrop.style.transform;
  const paused = f.instance.getState(); f.step(1000);
  assert.equal(f.backdrop.style.transform, pausedBackdrop);
  assert.equal(f.instance.getState().atmosphere.frames, paused.atmosphere.frames);
  assert.equal(f.instance.getState().atmosphere.time, paused.atmosphere.time);
  f.instance.setMotion(true); f.step(); f.step();
  assert.ok(f.instance.getState().atmosphere.time > paused.atmosphere.time);
  assert.notEqual(f.backdrop.style.transform, pausedBackdrop);

  f.scrollTo(700); f.visibleTarget(f.water, true); f.step();
  assert.ok(f.instance.getState().paints > 0, 'the same native list paints when it enters the viewport');
  assert.equal(f.instance.getState().renderer, 'html-in-canvas');
  assert.equal(f.list.children[0].children[0], f.links[0]);
});

test('section waves from hover, keyboard focus and scroll reach the atmosphere without blocking touch scrolling', t => {
  const f = fixture({native: false, list: true, section: true}); t.after(() => f.instance.destroy());
  f.scrollTo(700); f.visibleTarget(f.water, true); f.visibleTarget(f.section, true); f.step();
  const initial = f.instance.getState().atmosphere.totalPulses;
  f.event(f.cards[0], 'pointerenter', {pointerType: 'mouse', clientX: 380, clientY: 240});
  assert.equal(f.instance.getState().atmosphere.totalPulses, initial + 1);
  f.links[1].focus(); f.event(f.cards[1], 'focusin');
  assert.equal(f.instance.getState().atmosphere.totalPulses, initial + 2);
  // The initial section-entry scroll already emitted a wave. Wait on the
  // shared clock before testing the next scroll's deliberately throttled pulse.
  for (let i = 0; i < 7; i++) f.step();
  assert.equal(f.scrollTo(750).defaultPrevented, false);
  assert.equal(f.instance.getState().atmosphere.totalPulses, initial + 3);
  const touch = {pointerType: 'touch', clientX: 100, clientY: 100};
  assert.equal(f.event(f.section, 'pointerdown', touch).defaultPrevented, false);
  const afterDown = f.instance.getState().atmosphere.totalPulses;
  assert.equal(f.event(f.section, 'pointermove', {...touch, clientY: 180}).defaultPrevented, false);
  assert.equal(f.instance.getState().atmosphere.totalPulses, afterDown);
});

test('section dots span narrow and wide canvases with varied sizes and softer opacity around text', () => {
  for (const width of [320, 390, 768, 1440]) {
    const f = fixture({native: false, list: true, section: true, sectionWidth: width}); f.step();
    const state = f.instance.getState().atmosphere, dots = f.atmosphere.dots;
    assert.equal(state.width, width); assert.equal(state.dpr, 2);
    assert.ok(dots.length > 200 && dots.length <= 1000);
    assert.ok(dots.every(dot => [dot.x, dot.y, dot.radius, dot.alpha].every(Number.isFinite)));
    assert.ok(dots.some(dot => dot.x < width * .25));
    assert.ok(dots.some(dot => dot.x > width * .75));
    const underHeading = dots.filter(dot => dot.x > 60 && dot.x < 210 && dot.y > 85 && dot.y < 165);
    const openWater = dots.filter(dot => dot.y > 400 && dot.y < 1000);
    const average = values => values.reduce((sum, dot) => sum + dot.alpha, 0) / values.length;
    assert.ok(underHeading.length > 0 && openWater.length > 0);
    assert.ok(average(underHeading) < average(openWater) * .5);
    assert.ok(Math.max(...dots.map(dot => dot.radius)) > Math.min(...dots.map(dot => dot.radius)) * 1.5);
    f.instance.destroy();
  }
});

test('failed section decoration preserves the same focused link, readable list and working row surface', t => {
  const f = fixture({native: false, list: true, section: true}); t.after(() => f.instance.destroy());
  f.scrollTo(700); f.visibleTarget(f.water, true); f.step();
  f.links[1].focus(); f.event(f.cards[1], 'focusin');
  f.config.atmosphereFails = true; f.step();
  const state = f.instance.getState();
  assert.equal(state.atmosphere.failed, true); assert.equal(state.atmosphere.ready, false);
  assert.equal(f.section.dataset.journalWaterFallback, 'draw-failed');
  assert.equal(f.document.activeElement, f.links[1]); assert.equal(f.list.parentElement, f.stage);
  assert.equal(f.links[1].getAttribute('href'), '/journal/item-1/');
  assert.equal(state.surface.failed, false); assert.equal(state.surface.ready, true);
});

test('native text keeps fixed orientation, with continuous row origins and snapped cards at fractional DPR', () => {
  for (const list of [false, true]) for (const dpr of [1, 1.25, 2]) {
    const f = fixture({list, dpr, width: 600.35}); f.flushPaints();
    const canvas = f.htmlCanvas();
    assert.equal(canvas.width, Math.round(600.35 * dpr));
    f.links[1].focus(); f.event(f.cards[1], 'focusin');
    for (let i = 0; i < 90; i++) f.step();
    assert.ok(canvas.translations.length >= f.cards.length);
    if (list) assert.ok(canvas.translations.some(pair => pair.some(value => !Number.isInteger(value))));
    else assert.ok(canvas.translations.every(pair => pair.every(Number.isInteger)));
    assert.equal(canvas.rotations.length, 0);
    assert.ok(f.instance.getState().positions.every(pose => pose.angle === 0));
    assert.equal(f.list.children[1].children[0], f.links[1]);
    assert.equal(f.document.activeElement, f.links[1]);
    f.instance.destroy();
  }
});

test('DOM text uses continuous composited row positions and pixel-aligned card positions', () => {
  for (const list of [false, true]) for (const dpr of [1, 1.25, 2]) {
    const f = fixture({native: false, list, dpr});
    const seen = new Set();
    for (let i = 0; i < 90; i++) {
      f.step();
      for (const card of f.cards) {
        const match = card.style.transform.match(/^translate3d\(([-\d.]+)px,([-\d.]+)px,0\)$/);
        assert.ok(match);
        if (!list) {
          assert.ok(Number.isInteger(Number(match[1]) * dpr));
          assert.ok(Number.isInteger(Number(match[2]) * dpr));
        }
        seen.add(card.style.transform);
      }
    }
    assert.ok(seen.size > 1); assert.ok(f.instance.getState().water.time > 0);
    f.instance.setMotion(false); f.step();
    const paused = f.cards.map(card => card.style.transform); f.step(1000);
    assert.deepEqual(f.cards.map(card => card.style.transform), paused);
    f.instance.destroy();
  }
});

test('unchanged native text retains its pixels, while CSS, focus and image updates still repaint when paused', t => {
  const f = fixture(); t.after(() => f.instance.destroy()); f.flushPaints();
  f.instance.setMotion(false); f.step();
  const canvas = f.htmlCanvas(), paints = f.instance.getState().paints, clears = canvas.clears;
  // Resuming a held card leaves its snapped position unchanged. Water frames
  // can advance without clearing and rasterizing the same text again.
  f.event(f.cards[0], 'pointerenter', {pointerType: 'mouse', clientX: 140, clientY: 160});
  f.event(f.cards[1], 'pointerenter', {pointerType: 'mouse', clientX: 420, clientY: 160});
  f.instance.setMotion(true); f.step();
  const heldPaints = f.instance.getState().paints, heldClears = canvas.clears;
  for (let i = 0; i < 10; i++) f.step();
  assert.equal(f.instance.getState().paints, heldPaints); assert.equal(canvas.clears, heldClears);
  assert.ok(f.instance.getState().water.time > 0);
  f.instance.setMotion(false); f.step();
  let before = f.instance.getState().paints;
  f.links[0].focus(); f.event(f.cards[0], 'focusin'); f.step();
  assert.equal(f.instance.getState().paints, before + 1);
  // A browser-originated style paint joins the next shared-clock frame.
  before = f.instance.getState().paints; f.event(canvas, 'paint'); f.step();
  assert.equal(f.instance.getState().paints, before + 1);
  before = f.instance.getState().paints; f.event(f.links[0].querySelector('img'), 'load'); f.step();
  assert.equal(f.instance.getState().paints, before + 1);
  assert.equal(f.document.activeElement, f.links[0]);
  assert.ok(heldPaints >= paints && heldClears >= clears);
});
