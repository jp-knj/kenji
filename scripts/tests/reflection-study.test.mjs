/** Lifecycle/fallback contract tests; native GPU rendering requires separate browser verification. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {setMaxListeners} from 'node:events';
import {mountReflectionStudy} from '../../public/reflection-study.js';

setMaxListeners(0);

function fixture(config = {}) {
  let document, now = 0, sequence = 0;
  const callbacks = new Map(), observers = [], gpuCalls = [];
  let rect = {left: 0, top: 100, right: 1200, bottom: 900, width: 1200, height: 800};
  const dataName = name => name.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
  class Element extends EventTarget {
    constructor(tag = 'div', attributes = {}) {
      super(); this.tagName = tag.toUpperCase(); this.attributes = new Map(Object.entries(attributes));
      this.children = []; this.parentElement = null; this.dataset = {}; this.hidden = 'hidden' in attributes;
      for (const [name, value] of this.attributes) if (name.startsWith('data-')) this.dataset[dataName(name)] = value;
    }
    append(...elements) { for (const element of elements) { this.children.push(element); element.parentElement = this; } }
    querySelectorAll(selector) {
      const matches = element => selector.startsWith('#') ? element.getAttribute('id') === selector.slice(1) : element.attributes.has(selector.slice(1, -1));
      return this.children.flatMap(child => [...(matches(child) ? [child] : []), ...child.querySelectorAll(selector)]);
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    setAttribute(name, value) { this.attributes.set(name, String(value)); }
    removeAttribute(name) { this.attributes.delete(name); }
    getBoundingClientRect() { return rect; }
    focus() {
      if (document.activeElement === this) return;
      document.activeElement?.dispatchEvent(new Event('blur')); document.activeElement = this; this.dispatchEvent(new Event('focus'));
    }
    replaceWith(replacement) {
      const children = this.parentElement.children;
      children[children.indexOf(this)] = replacement; replacement.parentElement = this.parentElement; this.parentElement = null;
    }
    cloneNode() { return new Canvas(Object.fromEntries(this.attributes)); }
  }
  class Canvas extends Element {
    constructor(attributes = {}) {
      super('canvas', attributes); this.width = 300; this.height = 150;
      this.context = {
        setTransform() {}, fillRect() {}, beginPath() {}, arc() {}, stroke() {},
        drawImage() { if (config.drawFails) throw new Error('Failed drawing'); },
      };
    }
    getContext(kind) {
      if (kind === 'webgl') {
        if (config.webglThrows) throw new Error('WebGL unavailable');
        if (!config.webgl) return null;
        this.gl ??= new Proxy({
          canvas: this, NO_ERROR: 0, TEXTURE0: 0,
          getShaderParameter: () => !config.compileFails,
          getProgramParameter: () => true,
          getAttribLocation: () => 0,
          getUniformLocation: (_, name) => name,
          getError: () => config.uploadFails ? 1 : 0,
          isContextLost: () => false,
          createShader: () => ({}), createProgram: () => ({}), createBuffer: () => ({}),
          createTexture: () => { gpuCalls.push('texture'); return {}; },
          shaderSource: (_, source) => gpuCalls.push(source),
          drawArrays: () => { if (config.gpuDrawFails) throw new Error('GPU draw failed'); },
        }, {get: (target, key) => key in target ? target[key] : () => {}});
        return this.gl;
      }
      return kind === '2d' && !config.noContext ? this.context : null;
    }
  }
  class Observer {
    constructor(callback) { this.callback = callback; this.targets = []; observers.push(this); }
    observe(element) { this.targets.push(element); }
    disconnect() { this.targets = []; }
  }
  class Intersection extends Observer {}
  const reduced = Object.assign(new EventTarget(), {matches: Boolean(config.reduced)});
  document = Object.assign(new EventTarget(), {hidden: false, activeElement: null});
  const windowEvents = Object.assign(new EventTarget(), {devicePixelRatio: 3, innerWidth: 1440, innerHeight: 1000});
  Object.assign(globalThis, {
    document, window: windowEvents, matchMedia: () => reduced,
    ResizeObserver: Observer, IntersectionObserver: Intersection,
    requestAnimationFrame: callback => { callbacks.set(++sequence, callback); return sequence; },
    cancelAnimationFrame: id => callbacks.delete(id),
    Image: class { constructor() { throw new Error('Use the existing fallback image'); } },
  });
  const root = new Element(), surface = new Element('div', {'data-reflection-interaction': ''});
  const canvas = new Canvas({'data-reflection-canvas': ''}), fallback = new Element('img', {'data-reflection-fallback': ''});
  const controls = new Element('div', {'data-reflection-controls': '', hidden: ''});
  const hint = new Element('p', {'data-reflection-hint': '', hidden: ''});
  const help = new Element('p', {id: 'reflection-help', hidden: ''});
  const motionButton = new Element('button', {'data-reflection-motion': ''});
  motionButton.append(new Element('span', {'data-reflection-motion-label': ''}));
  const status = new Element('p', {'data-reflection-status': ''});
  fallback.src = '/assets/water-clouds-hero.png'; fallback.alt = '淡い青の水面に、白い雲と空が映り込む景色。';
  surface.append(fallback, canvas); controls.append(motionButton, help);
  root.append(surface, controls, hint, status);
  const instance = mountReflectionStudy(root);
  function step(ms = 34) {
    now += ms; const pending = [...callbacks.values()]; callbacks.clear();
    for (const callback of pending) callback(now);
  }
  function load() { fallback.naturalWidth = 1672; fallback.naturalHeight = 941; fallback.dispatchEvent(new Event('load')); }
  function event(element, type, properties = {}) {
    const event = new Event(type, {cancelable: true}); Object.assign(event, properties); element.dispatchEvent(event); return event;
  }
  function visible(value) { observers.filter(observer => observer instanceof Intersection).forEach(observer => observer.callback([{isIntersecting: value}])); }
  function resize(width, height) {
    rect = {...rect, width, height, right: rect.left + width, bottom: rect.top + height};
    observers.filter(observer => !(observer instanceof Intersection)).forEach(observer => observer.callback([]));
  }
  return {config, root, surface, canvas, fallback, controls, motionButton, hint, help, status,
    instance, document, reduced, callbacks, gpuCalls, step, load, event, visible, resize};
}

test('one existing cloud image supplies the 2D fallback, capped at DPR 2 and 30fps', t => {
  const f = fixture(); t.after(() => f.instance.destroy());
  assert.equal(f.controls.hidden, true); assert.equal(f.surface.getAttribute('tabindex'), null);
  f.load(); f.step();
  assert.equal(f.instance.getState().renderer, 'canvas2d');
  assert.equal(f.instance.getState().ready, true); assert.equal(f.instance.getState().dpr, 2);
  assert.equal(f.controls.hidden, false); assert.equal(f.help.hidden, false);
  assert.equal(f.surface.getAttribute('tabindex'), '0');
  assert.equal(f.motionButton.getAttribute('aria-pressed'), 'true');
  const frames = f.instance.getState().frames; f.step(16);
  assert.equal(f.instance.getState().frames, frames); f.step(18);
  assert.equal(f.instance.getState().frames, frames + 1);
  const down = f.event(f.surface, 'pointerdown', {pointerType: 'touch', clientX: 300, clientY: 400, button: 0});
  assert.equal(down.defaultPrevented, false); assert.equal(f.instance.getState().ripples, 1);
  const move = f.event(f.surface, 'pointermove', {pointerType: 'touch', clientX: 300, clientY: 520});
  assert.equal(move.defaultPrevented, false); assert.equal(f.instance.getState().ripples, 1);
  assert.equal(f.fallback.src, '/assets/water-clouds-hero.png');
});

test('offscreen, hidden and paused surfaces freeze their clock across responsive resizes', t => {
  const f = fixture(); t.after(() => f.instance.destroy()); f.load(); f.step(); f.step();
  for (const width of [320, 390, 768, 1440]) {
    const before = f.instance.getState();
    f.visible(false); f.resize(width, width < 768 ? 700 : 800); f.step(1000);
    assert.equal(f.instance.getState().frames, before.frames); assert.equal(f.instance.getState().time, before.time);
    assert.equal(f.instance.getState().width, width); assert.equal(f.callbacks.size, 0);
    f.visible(true); f.step(); assert.equal(f.instance.getState().frames, before.frames + 1);
  }
  f.document.hidden = true; f.event(f.document, 'visibilitychange');
  const hidden = f.instance.getState(); f.step(1000);
  assert.equal(f.instance.getState().frames, hidden.frames);
  f.document.hidden = false; f.event(f.document, 'visibilitychange'); f.step();
  f.instance.setMotion(false); f.step(); const paused = f.instance.getState(); f.step(1000);
  assert.equal(f.instance.getState().time, paused.time); assert.equal(f.instance.getState().frames, paused.frames);
  f.instance.setMotion(true); f.step(); f.step(); assert.ok(f.instance.getState().time > paused.time);
});

test('Enter and Space create ripples; the local button pauses and resumes accessibly', t => {
  const f = fixture(); t.after(() => f.instance.destroy()); f.load(); f.step();
  f.surface.focus(); const space = f.event(f.surface, 'keydown', {key: ' '});
  assert.equal(space.defaultPrevented, true); assert.equal(f.instance.getState().ripples, 1);
  assert.equal(f.instance.getState().lastInput, 'keyboard');
  f.event(f.surface, 'keydown', {key: 'Enter'}); assert.equal(f.instance.getState().ripples, 2);
  f.event(f.motionButton, 'click'); assert.equal(f.instance.getState().motion, false);
  assert.equal(f.motionButton.getAttribute('aria-label'), '揺らぎを再開する');
  assert.equal(f.motionButton.getAttribute('aria-pressed'), 'false');
  f.step(); const paused = f.instance.getState();
  f.event(f.surface, 'keydown', {key: 'Enter'}); f.step(1000);
  assert.equal(f.instance.getState().ripples, paused.ripples); assert.equal(f.instance.getState().time, paused.time);
  f.event(f.motionButton, 'click'); f.step(); f.step();
  assert.equal(f.instance.getState().motion, true); assert.ok(f.instance.getState().time > paused.time);
});

test('WebGL uses one sampler and one texture and recovers from context loss or drawing failure', () => {
  for (const reason of ['context-lost', 'draw-failed']) {
    const f = fixture({webgl: true}); f.load(); f.step();
    assert.equal(f.instance.getState().renderer, 'webgl');
    assert.equal(f.gpuCalls.filter(call => call === 'texture').length, 1);
    const fragment = f.gpuCalls.find(call => call.includes('sampler2D'));
    assert.equal((fragment.match(/uniform sampler2D/g) || []).length, 1);
    f.surface.focus();
    if (reason === 'context-lost') assert.equal(f.event(f.canvas, 'webglcontextlost').defaultPrevented, true);
    else { f.config.gpuDrawFails = true; f.step(); }
    f.step();
    assert.equal(f.instance.getState().renderer, 'canvas2d'); assert.equal(f.instance.getState().ready, true);
    assert.equal(f.document.activeElement, f.surface);
    assert.equal(f.root.querySelector('[data-reflection-fallback]'), f.fallback);
    assert.notEqual(f.root.querySelector('[data-reflection-canvas]'), f.canvas);
    f.instance.destroy();
  }
});

test('WebGL initialization and texture failures fall through to the same cloud image in 2D', () => {
  for (const config of [{webglThrows: true}, {webgl: true, compileFails: true}, {webgl: true, uploadFails: true}]) {
    const f = fixture(config); f.load(); f.step();
    assert.equal(f.instance.getState().renderer, 'canvas2d'); assert.equal(f.instance.getState().ready, true);
    assert.equal(f.fallback.src, '/assets/water-clouds-hero.png'); f.instance.destroy();
  }
});

test('2D draw failure restores the still image and removes unavailable controls and focus stops', t => {
  const f = fixture(); t.after(() => f.instance.destroy()); f.load(); f.step();
  f.config.drawFails = true; f.step();
  assert.equal(f.instance.getState().renderer, 'static'); assert.equal(f.instance.getState().ready, false);
  assert.equal(f.instance.getState().motion, false);
  assert.equal(f.surface.getAttribute('tabindex'), null); assert.equal(f.surface.getAttribute('role'), null);
  assert.equal(f.controls.hidden, true); assert.equal(f.hint.hidden, true); assert.equal(f.help.hidden, true);
  assert.equal(f.root.querySelector('[data-reflection-fallback]'), f.fallback);
  assert.equal(f.fallback.src, '/assets/water-clouds-hero.png'); assert.equal(f.callbacks.size, 0);
});

test('no Canvas, reduced motion and image failure all preserve the baseline', () => {
  for (const config of [{noContext: true}, {reduced: true}]) {
    const f = fixture(config); f.load(); f.step();
    assert.equal(f.instance.getState().motion, false); assert.equal(f.callbacks.size, 0);
    f.instance.setMotion(true, false);
    assert.equal(f.instance.getState().motion, false);
    assert.equal(f.instance.getState().ripples, 0);
    assert.equal(f.fallback.src, '/assets/water-clouds-hero.png');
    f.instance.destroy(); assert.equal(f.controls.hidden, true);
  }
  const f = fixture(); f.event(f.fallback, 'error'); f.step();
  assert.equal(f.instance.getState().renderer, 'static'); assert.equal(f.controls.hidden, true);
  assert.equal(f.callbacks.size, 0); f.instance.destroy();
});
