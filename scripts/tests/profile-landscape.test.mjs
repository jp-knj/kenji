/** Exercise the controller with the real model/physics and isolated drawing backends. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, SourceTextModule, SyntheticModule } from 'node:vm';
import { createProfileInteractionField } from '../../src/scripts/profile-interaction-field.js';
import { makeLandscape } from '../../src/scripts/profile-landscape.js';
import { profileModel } from '../../src/data/profile-model.js';
import { createProfileWaterReflection } from '../../src/scripts/profile-water-reflection.js';
import * as sceneGeometry from '../../src/scripts/profile-scene-geometry.js';
import * as aboutObjects from '../../src/scripts/profile-about-objects.js';

const model = JSON.stringify(profileModel);
function event(type, values = {}) {
  return Object.assign(new Event(type, { cancelable: true }), values);
}

async function fixture({ webgl = true, canvas2d = true, motion = true, reduced = false, canHover = true, scene = 'letters', projectObjects = false, width = 1440, contentWidth = width, bleed = false, sharedModel = false, objectRegion = null, textRects = [], copyHeights = [260, 240, 280] } = {}) {
  let focus = null, focusVisible = false, stamp = 0, id = 0, failDraw = false;
  const raf = new Map(), timers = new Map(), renderers = [], observers = [], resizeObservers = [], media = new EventTarget();
  const hover = Object.assign(new EventTarget(), {matches: canHover});
  media.matches = reduced;
  class Element extends EventTarget {
    dataset = {}; hidden = false; textContent = ''; attributes = new Map(); style = {};
    classes = new Set();
    classList = { add: (...names) => names.forEach(name => this.classes.add(name)), remove: (...names) => names.forEach(name => this.classes.delete(name)) };
    offsetWidth = width;
    setAttribute(name, value) { this.attributes.set(name, String(value)); }
    getAttribute(name) { return this.attributes.get(name); }
    focus({ visible = true } = {}) { focus = this; focusVisible = visible; this.dispatchEvent(new Event('focus')); }
    matches(selector) { return selector === ':focus-visible' && focus === this && focusVisible; }
    getBoundingClientRect() { return { left: 0, top: 0, width, height: width <= 600 ? 1180 : 1080 }; }
    querySelectorAll() { return []; }
    closest() { return null; }
    cloneNode() { return new Element(); }
    replaceWith(replacement) { canvas = replacement; }
  }
  let canvas = new Element();
  const root = new Element(), stage = new Element(), tabs = new Element(), status = new Element();
  const panels = ['letters', 'city', 'language'].map((key, index) => {
    const panel = new Element(), heading = new Element(), copy = new Element(), thought = new Element();
    thought.textContent = `${key} lead`;
    panel.dataset.profilePanel = key; panel.heading = heading;
    panel.contains = element => [panel, heading, copy, thought].includes(element);
    copy.getBoundingClientRect = () => ({left: 0, top: 0, width: contentWidth * .36, height: panel.hidden ? 0 : copyHeights[index]});
    heading.closest = () => panel;
    panel.querySelector = selector => ({ '.kp-heading': heading, '.kp-copy': copy, '.kp-thought': thought, '.kp-object-region': objectRegion ? {getBoundingClientRect: () => objectRegion} : null })[selector];
    panel.querySelectorAll = () => [];
    return panel;
  });
  const buttons = panels.map(panel => { const b = new Element(); b.dataset.profileScene = panel.dataset.profilePanel; return b; });
  const label = new Element();
  label.getBoundingClientRect = () => textRects[0] || {width: 0, height: 0};
  label.getClientRects = () => textRects;
  root.dataset.initialScene = scene;
  if (projectObjects) root.dataset.profileObjects = 'true';
  if (bleed) root.dataset.profileBleed = 'true';
  root.style.setProperty = (key, value) => { root.style[key] = value; };
  const modelNode = {textContent: model};
  const shell = new Element();
  shell.getBoundingClientRect = () => ({width: contentWidth});
  root.closest = () => sharedModel ? {querySelector: () => modelNode} : null;
  root.querySelector = selector => ({ '.kp-canvas': canvas, '.kp-stage': stage, '.kp-tabs': tabs, '.kp-shell': shell, '[data-profile-status]': status, '[data-profile-model]': sharedModel ? null : modelNode })[selector];
  root.querySelectorAll = selector => ({'[data-profile-scene]': buttons, '[data-profile-panel]': panels, '.kp-tab-label': [label]})[selector] || [];
  const win = new EventTarget();
  const document = Object.assign(new EventTarget(), {
    hidden: false, documentElement: { dataset: {}, clientWidth: width }, fonts: { ready: Promise.resolve() },
    createRange() { let element; return {selectNodeContents(el) {element = el;}, getClientRects: () => element.getClientRects()}; },
    createElement() {
      const c = new Element();
      const context = new Proxy({
        measureText: () => ({ width: 900 }),
        getImageData(_x, _y, w, h) { const data = new Uint8ClampedArray(w * h * 4); for (let i = 3; i < data.length; i += 4) data[i] = 255; return { data }; },
      }, { get: (target, key) => target[key] ?? (() => {}) });
      c.getContext = () => context;
      return c;
    },
  });
  Object.defineProperty(document, 'activeElement', {get: () => focus});
  function renderer(engine) {
    const r = { engine, frames: [], destroyed: false, resize() {},
      render(frame) {
        if (failDraw && engine === 'webgl') throw new Error('Simulated GPU draw failure');
        r.frames.push({ ...frame, points: new Float32Array(frame.points) });
      },
      destroy() { r.destroyed = true; },
    };
    renderers.push(r); return r;
  }
  const dependencies = {
    './profile-water-renderer.js': { createProfileRenderer() { if (!webgl) throw new Error('No WebGL'); return renderer('webgl'); } },
    './profile-canvas-renderer.js': { createProfileCanvasRenderer() { if (!canvas2d) throw new Error('No Canvas2D'); return renderer('canvas2d'); } },
    './profile-interaction-field.js': { createProfileInteractionField },
    './profile-landscape.js': { makeLandscape },
    './profile-scene-geometry.js': sceneGeometry,
    './profile-about-objects.js': aboutObjects,
    './profile-water-reflection.js': { createProfileWaterReflection },
    './profile-html-surface.js': { createProfileHTMLSurface: () => null },
  };
  const context = createContext({
    document, window: win, Event, AbortController, Float32Array, Uint8Array, devicePixelRatio: 3,
    matchMedia: query => query.includes('reduced-motion') ? media : hover,
    performance: { now: () => stamp },
    setTimeout: (callback, delay) => { timers.set(++id, {callback, at: stamp + delay}); return id; },
    clearTimeout: id => timers.delete(id),
    requestAnimationFrame: callback => { raf.set(++id, callback); return id; },
    cancelAnimationFrame: id => raf.delete(id),
    IntersectionObserver: class {
      constructor(callback) { this.callback = callback; this.targets = []; observers.push(this); }
      observe(target) { this.targets.push(target); }
      disconnect() { this.disconnected = true; }
    },
    ResizeObserver: class {
      constructor(callback) { this.callback = callback; this.targets = []; resizeObservers.push(this); }
      observe(target) { this.targets.push(target); }
      disconnect() { this.disconnected = true; }
    },
  });
  const module = new SourceTextModule(readFileSync(new URL('../../src/scripts/profile-landscape-controller.js', import.meta.url), 'utf8'), { context });
  await module.link(specifier => new SyntheticModule(Object.keys(dependencies[specifier]), function () {
    for (const [name, value] of Object.entries(dependencies[specifier])) this.setExport(name, value);
  }, { context }));
  await module.evaluate();
  const mount = module.namespace.mountProfileLandscape;
  const api = mount(root, { motion });
  await Promise.resolve();
  observers[0].callback([{ isIntersecting: true, target: stage }]);
  function advance(frames = 1, step = 40) {
    for (let i = 0; i < frames; i++) {
      stamp += step;
      for (const [id, timer] of [...timers]) if (timer.at <= stamp) {
        timers.delete(id); timer.callback();
      }
      const pending = [...raf.values()]; raf.clear();
      pending.forEach(callback => callback(stamp));
    }
  }
  return {
    api, root, stage, buttons, panels, status, media, hover, document, win, raf, timers, renderers, observers, resizeObservers,
    mountAgain: () => mount(root), advance,
    set failDraw(value) { failDraw = value; },
    get focused() { return focus; }, get canvas() { return canvas; },
    get frame() { return renderers.at(-1)?.frames.at(-1); },
  };
}

test('all scenes keep stable geometry under ambient light, hover and touch in both renderers', async () => {
  for (const webgl of [true, false]) for (const scene of ['city', 'letters', 'language']) {
    const f = await fixture({scene, webgl}), control = await fixture({scene, webgl});
    assert.equal(f.api.getState().points, 6128);
    assert.equal(f.root.dataset.reflections, 'upright');
    const before = f.frame.points;
    const anchor = scene === 'letters' ? 2600 * 8 : 0;
    const input = {clientX: before[anchor] + 12, clientY: before[anchor + 1], pointerType: 'mouse'};
    f.stage.dispatchEvent(event('pointermove', input));
    f.stage.dispatchEvent(event('pointerdown', {...input, pointerType: 'touch'}));
    f.advance(20); control.advance(20);
    assert.ok(f.api.getState().maxLight > 0);
    const assertPositions = () => {
      const after = f.frame.points;
      for (let at = 0; at < before.length; at += 8) {
        assert.equal(after[at], control.frame.points[at], 'Input does not move points horizontally');
        assert.equal(after[at + 1], control.frame.points[at + 1], 'Input does not move points vertically');
        const point = at / 8;
        const fixed = scene === 'city' || (scene === 'letters' && point >= 2600)
          || (scene === 'language' && point % 700 < 300);
        if (fixed) {
          assert.equal(after[at], before[at], 'The landscape and bird bodies do not drift');
          assert.equal(after[at + 1], before[at + 1], 'The landscape and bird bodies do not bob');
        }
      }
    };
    assertPositions();
    assert.ok(f.frame.points.some((value, i) => i % 8 === 3 && value !== before[i]), 'Light still changes');
    f.stage.dispatchEvent(event('pointerleave'));
    f.advance(110); control.advance(110);
    assertPositions();
    assert.equal(f.api.getState().maxLight, 0);
    f.api.destroy(); control.api.destroy();
  }
});

test('keyboard focus and native clicks select immediately and preserve semantic panel state', async () => {
  const f = await fixture();
  assert.equal(f.root.dataset.scene, 'letters');
  assert.equal(f.api.getState().headingMotion, false);
  f.buttons[1].dispatchEvent(event('pointerenter', { pointerType: 'touch' }));
  assert.equal(f.root.dataset.scene, 'letters');
  f.buttons[1].dispatchEvent(event('pointerenter', { pointerType: 'mouse' }));
  assert.equal(f.root.dataset.scene, 'letters');
  assert.equal(f.status.textContent, '');
  f.buttons[0].focus();
  assert.equal(f.root.dataset.scene, 'letters');
  f.buttons[1].dispatchEvent(event('pointerenter', { pointerType: 'mouse' }));
  assert.equal(f.root.dataset.scene, 'letters');
  f.buttons[1].dispatchEvent(new Event('click'));
  assert.equal(f.root.dataset.scene, 'city'); assert.equal(f.status.textContent, 'city lead');
  f.buttons[2].dispatchEvent(event('pointerenter', { pointerType: 'mouse' }));
  assert.equal(f.root.dataset.scene, 'city');
  assert.deepEqual(f.panels.map(p => p.hidden), [true, false, true]);
  f.buttons[1].dispatchEvent(event('keydown', { key: 'End' }));
  assert.equal(f.focused, f.buttons[2]); assert.equal(f.root.dataset.scene, 'language');
  assert.equal(f.status.textContent, 'language lead');
  f.buttons[2].dispatchEvent(event('keydown', { key: 'ArrowRight' }));
  assert.equal(f.focused, f.buttons[0]);
  f.buttons[0].dispatchEvent(event('keydown', { key: 'ArrowLeft' }));
  assert.equal(f.focused, f.buttons[2]);
  f.buttons[2].dispatchEvent(event('keydown', { key: 'Home' }));
  assert.equal(f.focused, f.buttons[0]);
  f.buttons[0].dispatchEvent(event('keydown', {key: 'ArrowDown'}));
  assert.equal(f.focused, f.buttons[1]);
  f.buttons[1].dispatchEvent(event('keydown', {key: 'ArrowUp'}));
  assert.equal(f.focused, f.buttons[0]);
  f.advance(1, 50);
  f.buttons[1].dispatchEvent(new Event('click'));
  assert.equal(f.api.getState().morph, 0);
  f.advance(15, 50);
  assert.ok(f.api.getState().morph > 0 && f.api.getState().morph < 1);
  f.advance(1, 50);
  assert.equal(f.api.getState().morph, 1, 'Point morphing completes after 800ms');
  assert.deepEqual(f.buttons.map(b => b.getAttribute('aria-pressed')), ['false', 'true', 'false']);
  assert.deepEqual(f.panels.map(p => p.hidden), [true, false, true]);
  assert.ok(f.panels.every(p => !p.heading.classes.has('kp-refract')));
  f.api.destroy();
});

test('mouse hover waits 250ms, ignores crossings, and keeps the selected scene after leaving', async () => {
  const f = await fixture();
  f.buttons[1].dispatchEvent(event('pointerenter', {pointerType: 'mouse'}));
  f.advance(1, 100);
  assert.equal(f.root.dataset.scene, 'letters');
  f.buttons[1].dispatchEvent(event('pointerleave'));
  f.advance(1, 500);
  assert.equal(f.root.dataset.scene, 'letters');
  assert.equal(f.timers.size, 0);
  f.buttons[1].dispatchEvent(event('pointerenter', {pointerType: 'mouse'}));
  f.advance(1, 249);
  assert.equal(f.root.dataset.scene, 'letters');
  f.advance(1, 1);
  assert.equal(f.root.dataset.scene, 'city');
  assert.equal(f.focused, null, 'Hover must not move keyboard focus');
  assert.equal(f.status.textContent, '', 'Hover must not repeatedly announce content');
  f.buttons[1].dispatchEvent(event('pointerleave'));
  f.advance(2);
  assert.equal(f.root.dataset.scene, 'city');
  const morph = f.api.getState().morph;
  f.buttons[1].dispatchEvent(new Event('click'));
  assert.equal(f.api.getState().morph, morph, 'Confirming a hover must not restart the transition');
  assert.equal(f.status.textContent, 'city lead');
  f.api.destroy();
});

test('touch waits for a completed tap and never prevents native scrolling, including on hybrid devices', async () => {
  for (const canHover of [true, false]) {
    const f = await fixture({canHover, motion: false});
    f.buttons[1].dispatchEvent(event('pointerenter', {pointerType: 'touch'}));
    const down = event('pointerdown', {pointerType: 'touch'});
    f.buttons[1].dispatchEvent(down);
    f.buttons[1].focus({visible: false});
    const cancel = event('pointercancel', {pointerType: 'touch'});
    f.buttons[1].dispatchEvent(cancel);
    f.advance(1, 500);
    assert.equal(f.root.dataset.scene, 'letters');
    assert.equal(down.defaultPrevented, false);
    assert.equal(cancel.defaultPrevented, false);
    f.buttons[1].dispatchEvent(event('pointerdown', {pointerType: 'touch'}));
    f.buttons[1].dispatchEvent(new Event('click'));
    assert.equal(f.root.dataset.scene, 'city');
    f.buttons[2].dispatchEvent(event('pointerenter', {pointerType: 'touch'}));
    f.advance(1, 500);
    assert.equal(f.root.dataset.scene, 'city');
    f.buttons[2].dispatchEvent(event('pointerenter', {pointerType: 'mouse', buttons: 1}));
    f.advance(1, 500);
    assert.equal(f.root.dataset.scene, 'city', 'Dragging must not select a theme');
    if (!canHover) {
      f.buttons[2].dispatchEvent(event('pointerenter', {pointerType: 'mouse'}));
      f.advance(1, 500); assert.equal(f.root.dataset.scene, 'city');
    }
    f.api.destroy();
  }
});

test('keyboard and click choices cancel pending hover, including a click on the already selected theme', async () => {
  const f = await fixture({motion: false});
  f.buttons[1].dispatchEvent(event('pointerenter', {pointerType: 'mouse'}));
  f.advance(1, 100);
  f.buttons[1].dispatchEvent(new Event('click'));
  assert.equal(f.root.dataset.scene, 'city', 'Click selects immediately while hover is still waiting');
  assert.equal(f.timers.size, 0);
  f.advance(1, 500);
  assert.equal(f.root.dataset.scene, 'city');
  f.buttons[0].dispatchEvent(event('pointerenter', {pointerType: 'mouse'}));
  f.buttons[2].focus();
  assert.equal(f.root.dataset.scene, 'language', 'Keyboard focus selects immediately');
  f.advance(1, 500);
  assert.equal(f.root.dataset.scene, 'language'); assert.equal(f.timers.size, 0);
  f.buttons[0].dispatchEvent(event('pointerenter', {pointerType: 'mouse'}));
  f.buttons[2].dispatchEvent(new Event('click')); f.advance(1, 500);
  assert.equal(f.root.dataset.scene, 'language'); assert.equal(f.timers.size, 0);
  f.buttons[0].dispatchEvent(event('pointerenter', {pointerType: 'mouse'}));
  f.buttons[2].dispatchEvent(event('keydown', {key: 'Home'})); f.advance(1, 500);
  assert.equal(f.root.dataset.scene, 'letters'); assert.equal(f.focused, f.buttons[0]);
  f.api.destroy();
});

test('scroll, input changes, suspension and teardown discard pending hover instead of applying it later', async () => {
  const interruptions = [
    f => f.win.dispatchEvent(new Event('scroll')),
    f => f.win.dispatchEvent(new Event('blur')),
    f => f.win.dispatchEvent(new Event('resize')),
    f => { f.hover.matches = false; f.hover.dispatchEvent(new Event('change')); f.hover.matches = true; },
    f => { f.document.hidden = true; f.document.dispatchEvent(new Event('visibilitychange')); f.document.hidden = false; f.document.dispatchEvent(new Event('visibilitychange')); },
    f => { f.observers[0].callback([{isIntersecting: false}]); f.observers[0].callback([{isIntersecting: true}]); },
    f => { f.win.dispatchEvent(event('pagehide', {persisted: true})); f.win.dispatchEvent(new Event('pageshow')); },
    f => { f.win.dispatchEvent(event('siteviewtransitionstatechange', {detail: {state: 'entering'}})); f.win.dispatchEvent(event('siteviewtransitionstatechange', {detail: {state: 'idle'}})); },
    f => f.api.destroy(),
  ];
  for (const interrupt of interruptions) {
    const f = await fixture({motion: false});
    f.buttons[1].dispatchEvent(event('pointerenter', {pointerType: 'mouse'}));
    assert.equal(f.timers.size, 1);
    interrupt(f); f.advance(1, 500);
    assert.equal(f.timers.size, 0); assert.equal(f.root.dataset.scene, 'letters');
    f.api.destroy();
  }
});

test('hover never hides focused panel content and remains usable with the HTML fallback', async () => {
  const f = await fixture({webgl: false, canvas2d: false});
  f.panels[0].heading.focus();
  f.buttons[1].dispatchEvent(event('pointerenter', {pointerType: 'mouse'})); f.advance(1, 500);
  assert.equal(f.root.dataset.scene, 'letters'); assert.equal(f.panels[0].hidden, false);
  f.buttons[0].focus();
  f.buttons[1].dispatchEvent(event('pointerenter', {pointerType: 'mouse'})); f.advance(1, 500);
  assert.equal(f.root.dataset.scene, 'city'); assert.equal(f.api.getState().engine, 'html');
  assert.deepEqual(f.buttons.map(b => b.getAttribute('aria-pressed')), ['false', 'true', 'false']);
  f.api.destroy();
});

test('paused and reduced-motion selections update the shape immediately and keep no animation loop', async () => {
  for (const options of [{ motion: false }, { reduced: true }]) {
    const f = await fixture(options);
    f.buttons[1].dispatchEvent(event('pointerenter', {pointerType: 'mouse'})); f.advance(1, 500);
    assert.equal(f.api.getState().morph, 1); assert.equal(f.api.getState().running, false);
    assert.equal(f.api.getState().maxLight, 0); assert.equal(f.raf.size, 0);
    assert.ok(f.frame.points.some((v, i) => i % 8 === 5 && v === 0));
    f.buttons[2].focus();
    assert.ok(f.frame.points.every((v, i) => i % 8 !== 5 || v === 7));
    assert.equal(f.root.dataset.renderTime, '0.000');
    f.api.destroy();
  }
});

test('motion reset clears light and rings; links and controls can initiate at most six rings', async () => {
  const f = await fixture();
  for (let i = 0; i < 10; i++) f.stage.dispatchEvent(event('pointerdown', { clientX: 100, clientY: 400, pointerType: 'touch' }));
  f.advance(2); assert.equal(f.root.dataset.ripples, '6');
  f.api.setMotion(false);
  assert.equal(f.root.dataset.ripples, '0'); assert.equal(f.root.dataset.interactionLight, '0.000');
  assert.equal(f.raf.size, 0);
  f.api.setMotion(true);
  f.stage.closest = () => f.buttons[0];
  f.stage.dispatchEvent(event('focusin'));
  assert.equal(f.root.dataset.lastInput, 'focus');
  f.buttons[0].focus(); f.advance(2);
  assert.equal(f.root.dataset.lastInput, 'focus');
  f.advance(110); assert.equal(f.root.dataset.ripples, '0');
  f.api.destroy();
});

test('WebGL failure uses Canvas2D, then HTML retains selection, controls and focus', async () => {
  const f = await fixture({ webgl: false });
  assert.equal(f.api.getState().engine, 'canvas2d');
  f.buttons[1].focus();
  f.canvas.dispatchEvent(event('contextlost'));
  assert.equal(f.api.getState().engine, 'html');
  assert.equal(f.focused, f.buttons[1]); assert.equal(f.panels[1].hidden, false);
  f.buttons[1].dispatchEvent(event('keydown', { key: 'End' }));
  assert.equal(f.focused, f.buttons[2]); assert.equal(f.panels[2].hidden, false);
  assert.equal(f.root.classes.has('kp-enhanced'), false);
  f.api.destroy();
  const html = await fixture({ webgl: false, canvas2d: false });
  assert.equal(html.root.dataset.engine, 'html');
  html.buttons[2].focus(); assert.equal(html.panels[2].hidden, false);
  html.api.destroy();
});

test('draw-time WebGL failures hand off to exactly one Canvas2D frame loop', async () => {
  const f = await fixture(); f.advance(2);
  f.failDraw = true; f.advance(1);
  assert.equal(f.api.getState().engine, 'canvas2d');
  assert.equal(f.raf.size, 1); assert.equal(f.renderers[0].destroyed, true);
  f.advance(5); assert.equal(f.raf.size, 1);
  f.api.destroy(); assert.equal(f.raf.size, 0);
});

test('offscreen, visibility, transitions and BFCache pause the clock; final departure destroys it', async () => {
  const f = await fixture(); f.advance(4);
  const pausedTime = f.api.getState().time;
  f.observers[0].callback([{ isIntersecting: false }]); f.advance(50);
  assert.equal(f.api.getState().time, pausedTime); assert.equal(f.raf.size, 0);
  f.observers[0].callback([{ isIntersecting: true }]); f.advance(3);
  assert.ok(f.api.getState().time > pausedTime);
  f.document.hidden = true; f.document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(f.raf.size, 0);
  f.document.hidden = false; f.document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(f.raf.size, 1);
  f.win.dispatchEvent(event('siteviewtransitionstatechange', { detail: { state: 'leaving' } }));
  assert.equal(f.raf.size, 0);
  f.win.dispatchEvent(event('siteviewtransitionstatechange', { detail: { state: 'complete' } }));
  assert.equal(f.raf.size, 1);
  f.buttons[1].focus(); f.advance(55);
  assert.equal(f.mountAgain(), f.api);
  const beforeCache = f.api.getState().time;
  f.win.dispatchEvent(event('pagehide', { persisted: true })); f.advance(200);
  assert.equal(f.api.getState().time, beforeCache); assert.equal(f.raf.size, 0);
  f.win.dispatchEvent(event('pageshow', { persisted: true })); f.advance(1);
  assert.equal(f.api.getState().time, beforeCache);
  assert.equal(f.root.dataset.scene, 'city'); assert.equal(f.raf.size, 1);
  f.win.dispatchEvent(event('pagehide', { persisted: false }));
  assert.equal(f.renderers.at(-1).destroyed, true); assert.equal(f.raf.size, 0);
  f.api.setMotion(true); f.win.dispatchEvent(new Event('pageshow'));
  assert.equal(f.raf.size, 0); assert.ok(f.observers.every(o => o.disconnected));
});

test('the full-width field follows scrollbar restoration without a window resize', async () => {
  const f = await fixture({bleed: true, width: 1440, contentWidth: 1200});
  const observer = f.resizeObservers.find(observer => observer.targets.includes(f.document.documentElement));
  assert.ok(observer);
  f.buttons[1].focus();
  f.document.documentElement.clientWidth = 1423;
  observer.callback([{target: f.document.documentElement}]);
  assert.equal(f.root.style['--kp-field-width'], '1423px');
  assert.equal(f.api.getState().scene, 'city'); assert.equal(f.focused, f.buttons[1]);
  f.api.destroy(); assert.equal(observer.disconnected, true);
});

test('the selector list shares a large background field spanning the list and copy', async () => {
  const f = await fixture({bleed: true, sharedModel: true, width: 1440, contentWidth: 1200, motion: false, objectRegion: {left: 360, top: 60, width: 1080, height: 836}});
  assert.equal(f.buttons.length, 3); assert.equal(f.panels.length, 3);
  assert.equal(f.root.style['--kp-field-width'], '1440px');
  for (let i = 0; i < 3; i++) {
    f.buttons[i].focus();
    assert.equal(f.focused, f.buttons[i]);
    assert.equal(f.api.getState().scene, ['letters', 'city', 'language'][i]);
    assert.equal(f.panels.filter(p => !p.hidden).length, 1);
    assert.equal(f.panels[i].hidden, false); assert.equal(f.api.getState().points, 6128);
    if (i === 1) {
      let overlapsList = false;
      for (let at = 0; at < f.frame.points.length; at += 8) if (f.frame.points[at + 5] === 0) {
        assert.ok(f.frame.points[at] >= 360 && f.frame.points[at] <= 1440);
        assert.ok(f.frame.points[at + 1] >= 60 && f.frame.points[at + 1] <= 896);
        if (f.frame.points[at + 1] < 420) overlapsList = true;
      }
      assert.ok(overlapsList, 'The architecture can extend behind the list');
    }
    if (i === 2) for (let at = 0; at < 2100 * 8; at += 8) {
      assert.ok(f.frame.points[at] > 552, 'The flock stays to the right of the body copy');
    }
  }
  f.api.destroy(); assert.ok(f.panels.every(p => !p.hidden));
});

test('text-line masks soften points without cutting out the row space or moving fixed geometry', async () => {
  const options = {scene: 'city', motion: false};
  const baseline = await fixture(options), original = baseline.frame.points;
  const rect = {left: original[0] - 2, top: original[1] - 2, width: 4, height: 4};
  // Duplicate/overlapping line boxes must not compound the opacity reduction.
  const masked = await fixture({...options, textRects: [rect, rect]});
  const fallback = await fixture({...options, webgl: false, textRects: [rect, rect]});
  const points = masked.frame.points;
  assert.ok(Math.abs(points[3] / original[3] - .12) < .00001);
  let clear = 0, softened = 0;
  for (let at = 0; at < points.length; at += 8) {
    assert.equal(points[at], original[at]); assert.equal(points[at + 1], original[at + 1]);
    const distance = Math.hypot(Math.max(rect.left - points[at], 0, points[at] - rect.left - rect.width), Math.max(rect.top - points[at + 1], 0, points[at + 1] - rect.top - rect.height));
    if (distance >= 24) { assert.equal(points[at + 3], original[at + 3]); clear++; }
    if (distance > 1 && distance < 23) { assert.ok(points[at + 3] > original[at + 3] * .12 && points[at + 3] < original[at + 3]); softened++; }
  }
  assert.ok(clear && softened);
  assert.deepEqual(fallback.frame.points, points, 'Both renderers receive the same softened points');
  baseline.api.destroy(); masked.api.destroy(); fallback.api.destroy();
});

test('copy space follows the tallest panel at each width without changing selection or focus', async () => {
  const heights = [267.2, 242.4, 261.1];
  const f = await fixture({motion: false, copyHeights: heights});
  assert.equal(f.root.style['--kp-copy-space'], '268px');
  f.buttons[1].focus();
  heights[2] = 359.3;
  f.win.dispatchEvent(new Event('resize'));
  assert.equal(f.root.style['--kp-copy-space'], '360px');
  assert.equal(f.focused, f.buttons[1]);
  assert.equal(f.api.getState().scene, 'city');
  assert.deepEqual(f.panels.map(p => p.hidden), [true, false, true]);
  assert.ok(f.panels.every(p => !p.style.visibility));
  heights[2] = 261.1;
  f.win.dispatchEvent(new Event('resize'));
  assert.equal(f.root.style['--kp-copy-space'], '268px');
  f.api.destroy();
});

test('Hangzhou forms a right-hand panorama on desktop and fits the phone field', async () => {
  for (const options of [
    {width: 1440, contentWidth: 1200, objectRegion: {left: 360, top: 172, width: 1080, height: 639}},
    {width: 768, contentWidth: 671, objectRegion: {left: 174, top: 128, width: 604, height: 719}},
    {width: 390, contentWidth: 325, objectRegion: {left: 24, top: 760, width: 325, height: 320}},
    {width: 320, contentWidth: 255, objectRegion: {left: 24, top: 820, width: 255, height: 320}},
  ]) {
    const f = await fixture({...options, scene: 'city', motion: false});
    const box = options.objectRegion, desktop = options.contentWidth > 600;
    const copyRight = (options.width - options.contentWidth) / 2 + options.contentWidth * .36;
    for (let at = 0; at < f.frame.points.length; at += 8) if (f.frame.points[at + 5] === 0) {
      const x = f.frame.points[at], y = f.frame.points[at + 1];
      assert.ok(x >= (desktop ? copyRight + 24 : box.left) && x <= options.width, 'The tower clears copy and viewport edges');
      assert.ok(y >= box.top && y <= box.top + box.height, 'The whole tower fits vertically');
    }
    assert.equal(f.frame.waterline, box.top, 'The water also covers the top of the Hangzhou image');
    f.api.destroy();
  }
});

test('the windmill, Hangzhou and three distinct birds fit desktop and stacked fields', async () => {
  for (const [width, contentWidth] of [[320,272], [390,342], [768,688], [936,840], [937,841], [1024,918], [1440,1200], [2560,1200]]) {
    const stacked = contentWidth <= 840, left = (width - contentWidth) / 2;
    const objectRegion = {left: left + (stacked ? 0 : contentWidth * .38), top: stacked ? 900 : 192,
      width: contentWidth * (stacked ? 1 : .62), height: Math.max(520, Math.min(800, contentWidth * .88))};
    const f = await fixture({width, contentWidth, objectRegion, motion: false});
    for (const [scene, count] of [[0,5200], [1,5840], [2,2100]]) {
      f.buttons[scene].focus();
      const points = f.frame.points;
      for (let i = 0; i < count; i++) {
        const x = points[i * 8], y = points[i * 8 + 1];
        assert.ok(Number.isFinite(x) && Number.isFinite(y));
        assert.ok(x >= objectRegion.left && x <= objectRegion.left + objectRegion.width, `Scene ${scene} fits width ${width}`);
        assert.ok(y >= objectRegion.top && y <= objectRegion.top + objectRegion.height, `Scene ${scene} fits height ${width}`);
      }
      assert.equal(f.frame.waterline, objectRegion.top, 'All three scenes share the water surface');
      assert.ok(points[4] >= (contentWidth <= 600 ? 1.26 : 1.69), 'Every scene uses larger dots');
    }
    const points = f.frame.points;
    const bounds = (first, last) => {
      const xs = [], ys = [];
      for (let i = first; i < last; i++) { xs.push(points[i*8]); ys.push(points[i*8+1]); }
      return {left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys)};
    };
    const birds = [bounds(0,700), bounds(700,1400), bounds(1400,2100)];
    assert.ok(birds[0].bottom < birds[1].top && birds[1].bottom < birds[2].top);
    assert.ok(birds[0].right - birds[0].left > birds[1].right - birds[1].left);
    assert.ok(birds[1].right - birds[1].left > birds[2].right - birds[2].left);
    f.api.destroy();
  }
});

test('the windmill and birds use the shared clock, morph from current positions and stop deterministically', async () => {
  for (const [scene, button, count] of [['letters',0,5200], ['language',2,2100]]) {
    const f = await fixture({scene});
    f.advance(32);
    const first = new Float32Array(f.frame.points);
    f.advance(12);
    assert.notDeepEqual(f.frame.points.slice(0,count*8), first.slice(0,count*8));
    const before = new Float32Array(f.frame.points);
    f.buttons[button === 0 ? 2 : 0].dispatchEvent(new Event('click'));
    for (let i = 0; i < count; i++) {
      assert.ok(Math.abs(f.frame.points[i*8] - before[i*8]) < 2);
      assert.ok(Math.abs(f.frame.points[i*8+1] - before[i*8+1]) < 2);
    }
    f.buttons[button].dispatchEvent(new Event('click'));
    f.api.setMotion(false);
    const paused = new Float32Array(f.frame.points);
    assert.equal(paused.filter((v,i) => i%8===3 && v > 0).length, count);
    f.advance(10);
    assert.deepEqual(f.frame.points, paused);
    assert.equal(f.raf.size, 0);
    f.api.setMotion(true); f.advance(12);
    assert.notDeepEqual(f.frame.points, paused);
    f.api.destroy();
  }
});

test('the water plane stays continuous across all scenes and interrupted transitions', async () => {
  for (const button of [0, 2]) {
    const f = await fixture({scene: 'city'});
    const cityWaterline = f.frame.waterline;
    f.advance(1);
    f.buttons[button].dispatchEvent(new Event('click'));
    assert.equal(f.frame.waterline, cityWaterline, 'Selecting a scene does not jump the surface');
    f.advance(10);
    const halfWaterline = f.frame.waterline;
    assert.equal(halfWaterline, cityWaterline);
    f.buttons[1].dispatchEvent(new Event('click'));
    assert.equal(f.frame.waterline, halfWaterline, 'Interruptions start at the current surface');
    f.advance(20);
    assert.equal(f.frame.waterline, cityWaterline);
    f.buttons[button].dispatchEvent(new Event('click'));
    f.advance(20);
    assert.equal(f.frame.waterline, halfWaterline);
    f.buttons[1].dispatchEvent(new Event('click'));
    f.api.setMotion(false);
    assert.equal(f.frame.waterline, cityWaterline, 'Disabling motion settles the selected scene immediately');
    f.api.destroy();
  }
});

test('a wide background keeps foreground size and alignment within the shared content shell', async t => {
  const frames = [];
  for (const width of [1920, 2560]) {
    const f = await fixture({width, contentWidth: 1200, motion: false, scene: 'language',
      objectRegion: {left: (width - 1200) / 2 + 240, top: 172, width: 1080, height: 639}});
    t.after(() => f.api.destroy());
    frames.push(f.frame.points);
  }
  for (let at = 0; at < 2100 * 8; at += 8) {
    assert.ok(Math.abs(frames[1][at] - frames[0][at] - 320) < .001);
    assert.equal(frames[1][at + 1], frames[0][at + 1]);
  }
});


test('About objects morph, give way near input and settle in both renderers', async t => {
  for (const webgl of [true, false]) {
    const options = {projectObjects: true, webgl, width: 780, scene: 'letters'};
    const f = await fixture(options), control = await fixture(options);
    t.after(() => { f.api.destroy(); control.api.destroy(); });
    assert.equal(f.api.getState().points, 40_000);
    const initial = f.frame.points;
    const at = Math.floor(initial.length / 16) * 8;
    const pointerX = initial[at] - 14, pointerY = initial[at + 1] + 15;
    f.stage.dispatchEvent(event('pointermove', {clientX: pointerX, clientY: pointerY, pointerType: 'mouse'}));
    f.advance(9); control.advance(9);
    const distance = Math.hypot(f.frame.points[at] - control.frame.points[at], f.frame.points[at + 1] - control.frame.points[at + 1]);
    assert.ok(distance > 7, 'Near points move independently of the idle pose');
    f.stage.dispatchEvent(event('pointerleave'));
    f.advance(42); control.advance(42);
    assert.ok(Math.hypot(f.frame.points[at] - control.frame.points[at], f.frame.points[at + 1] - control.frame.points[at + 1]) < 2);

    f.buttons[1].dispatchEvent(new Event('click'));
    f.advance(26);
    assert.equal(f.api.getState().scene, 'city');
    assert.equal(f.api.getState().morph, 1);
    const materials = new Set(f.frame.points.filter((_, i) => i % 8 === 5));
    assert.deepEqual(materials, new Set([1, 8]), 'The willow and pagoda have distinct materials');
    f.buttons[2].dispatchEvent(new Event('click'));
    f.api.setMotion(false);
    assert.equal(f.raf.size, 0);
    const paused = f.frame.points;
    for (const kind of [8, 9, 10]) assert.ok(paused.some((point, i) => i % 8 === 5 && point === kind));
    f.advance(12);
    assert.deepEqual(f.frame.points, paused);
  }
});


test('each compact About theme submits at least 30,000 distinct, fully visible points', async t => {
  const f = await fixture({projectObjects: true, width: 390, motion: false,
    objectRegion: {left: 24, width: 342, top: 700, height: 320}});
  t.after(() => f.api.destroy());
  for (const button of f.buttons) {
    button.dispatchEvent(new Event('click'));
    const { count, points } = f.frame;
    assert.equal(count, 32_768);
    const coordinates = new Set();
    for (let i = 0; i < points.length; i += 8) {
      const [x, y, z] = points.subarray(i, i + 3);
      assert.ok([x, y, z].every(Number.isFinite));
      assert.ok(points[i + 3] > 0 && points[i + 4] > 0);
      assert.ok(x >= 0 && x < 390 && y >= 700 && y < 1020);
      coordinates.add(`${x}/${y}/${z}`);
    }
    assert.equal(coordinates.size, count);
  }
});
