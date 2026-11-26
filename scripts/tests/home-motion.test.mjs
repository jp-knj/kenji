/** Test the real homepage controller with isolated rendering dependencies. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext, SourceTextModule, SyntheticModule} from 'node:vm';

async function fixture({reducedMotion = false, noHeroCanvas = false, choice = 'on', reading = false} = {}) {
  class Element extends EventTarget {
    attributes = new Map();
    dataset = {};
    style = {};
    classList = {add() {}, toggle() {}, remove() {}};
    setAttribute(name, value) { this.attributes.set(name, value); }
    getAttribute(name) { return this.attributes.get(name); }
    removeAttribute(name) { this.attributes.delete(name); }
    querySelectorAll() { return []; }
  }
  const hero = new Element(), heroCanvas = new Element(), button = new Element(), image = new Element(), heading = new Element();
  const savedChoices = [];
  let notice = null;
  const reduced = Object.assign(new EventTarget(), {matches: reducedMotion});
  const windowEvents = new EventTarget();
  const document = Object.assign(new EventTarget(), {
    documentElement: Object.assign(new Element(), {scrollHeight: 3000}), body: new Element(),
    querySelector: selector => reading ? null : ({
      '.hero': hero, '#hero-cloth': heroCanvas, '#hero-motion': button, '#hero-background-image': image,
      '#hero-heading': heading,
    })[selector] ?? new Element(),
    querySelectorAll: selector => selector === '[data-floating-collection]' ? [new Element(), new Element()] : [],
  });
  const collections = [], text = [], plays = [], stops = [], reflection = {motion: null, options: null};
  let textMounts = 0;
  const imageSurface = {destroyed: false, destroy() { this.destroyed = true; }, resize() {}};
  let cloth;
  const dependencies = {
    './interaction-notice.js': {
      readInteractionChoice: () => choice,
      rememberInteractionChoice: enabled => savedChoices.push(enabled ? 'on' : 'off'),
      mountInteractionNotice: options => { notice = options; },
    },
    './reflection-study.js': {mountReflectionStudy: (_root, options) => {
      reflection.options = options;
      return {setMotion(enabled) {
        reflection.motion = enabled;
        options.onMotionChange(enabled, {source: 'external', running: enabled});
      }};
    }},
    './floating-collection.js': {mountFloatingCollection: () => {
      const collection = {motion: null, setMotion(enabled) { this.motion = enabled; }};
      collections.push(collection); return collection;
    }},
    './cloth-field.js': {mountClothField: () => {
      if (noHeroCanvas) throw new Error('Canvas 2D unavailable');
      let explicitMotion = false;
      cloth = {
        motion: !reduced.matches,
        getState() { return {motion: this.motion}; },
        invalidate() {},
        setMotion(enabled, explicit = true) {
          explicitMotion ||= explicit; this.motion = enabled;
          heroCanvas.dispatchEvent(new Event('clothmotionchange'));
        },
      };
      reduced.addEventListener('change', () => { if (!explicitMotion) cloth.setMotion(!reduced.matches, false); });
      return cloth;
    }},
    './image-surface.js': {createImageSurface: () => imageSurface},
    './text-waves.js': {mountTextWaves: () => { textMounts++; return {
      setHeroMotion: motion => text.push(motion), play: heading => plays.push(heading), stop: heading => stops.push(heading),
    }; }},
  };
  const context = createContext({
    document, matchMedia: () => reduced, console: {warn() {}}, scrollY: 0, innerHeight: 800,
    addEventListener: windowEvents.addEventListener.bind(windowEvents), requestAnimationFrame() { return 1; },
    IntersectionObserver: class { observe() {} },
  });
  const app = new SourceTextModule(readFileSync(new URL(reading ? '../../public/subpages.js' : '../../public/app.js', import.meta.url), 'utf8'), {context});
  await app.link(specifier => new SyntheticModule(Object.keys(dependencies[specifier]), function () {
    for (const [name, value] of Object.entries(dependencies[specifier])) this.setExport(name, value);
  }, {context}));
  await app.evaluate();
  function assertMotion(expected) {
    assert.deepEqual(collections.map(collection => collection.motion), [expected, expected]);
    assert.equal(reflection.motion, expected); assert.equal(text.at(-1) ?? false, expected);
    assert.equal(hero.dataset.motion, expected ? 'on' : 'off');
    assert.equal(button.getAttribute('aria-pressed'), String(expected));
    assert.equal(button.getAttribute('aria-label'), expected ? '揺らぎを止める' : '揺らぎを再開する');
    assert.equal(heading.getAttribute('tabindex'), expected ? '0' : '-1');
    if (cloth) assert.equal(cloth.motion, expected);
  }
  return {button, reduced, imageSurface, assertMotion, notice, savedChoices, text, reflection, plays, stops, get textMounts() { return textMounts; }};
}

test('Hero pause and resume reach both collections, the reflection, and Hero text', async () => {
  const f = await fixture(); f.assertMotion(true);
  f.button.dispatchEvent(new Event('click')); f.assertMotion(false);
  f.button.dispatchEvent(new Event('click')); f.assertMotion(true);
});

test('profile callbacks use the existing heading effect and local motion updates every surface', async () => {
  const f = await fixture();
  const heading = {};
  f.reflection.options.onStateChange({heading, motion: true}); assert.deepEqual(f.plays, [heading]);
  f.reflection.options.onStateChange({heading, motion: false}); assert.equal(f.stops.at(-1), heading);
  const stops = f.stops.length;
  f.reflection.options.onMotionChange(true, {source: 'lifecycle', running: false}); assert.equal(f.stops.length, stops+1);
  f.reflection.options.onMotionChange(false, {source: 'local', running: false}); f.assertMotion(false);
  assert.deepEqual(f.savedChoices, ['off']);
  f.reflection.options.onMotionChange(true, {source: 'local', running: true}); f.assertMotion(true);
  assert.deepEqual(f.savedChoices, ['off', 'on']);
});

test('motion preference changes propagate until the visitor makes an explicit choice', async () => {
  const f = await fixture({reducedMotion: true}); f.assertMotion(false);
  f.reduced.matches = false; f.reduced.dispatchEvent(new Event('change')); f.assertMotion(true);
  f.reduced.matches = true; f.reduced.dispatchEvent(new Event('change')); f.assertMotion(false);
  f.button.dispatchEvent(new Event('click')); f.assertMotion(true);
  f.reduced.dispatchEvent(new Event('change')); f.assertMotion(true);
});

test('unavailable Hero Canvas keeps the global control and the remaining enhancements functional', async () => {
  const f = await fixture({noHeroCanvas: true}); f.assertMotion(true);
  assert.equal(f.imageSurface.destroyed, true);
  f.button.dispatchEvent(new Event('click')); f.assertMotion(false);
  f.button.dispatchEvent(new Event('click')); f.assertMotion(true);
});

test('first visits stay still until the notice enables every surface; later pause is remembered', async () => {
  const f = await fixture({choice: null}); f.assertMotion(false);
  assert.ok(f.notice); assert.equal(f.text.length, 0);
  f.reduced.matches = true; f.reduced.dispatchEvent(new Event('change')); f.assertMotion(false);
  f.reduced.matches = false; f.reduced.dispatchEvent(new Event('change')); f.assertMotion(false);
  f.notice.onChoose(true); f.assertMotion(true); assert.deepEqual(f.savedChoices, ['on']);
  f.button.dispatchEvent(new Event('click')); f.assertMotion(false);
  assert.deepEqual(f.savedChoices, ['on', 'off']);
});

test('quiet visits remain still across preference changes and can be enabled later from Hero', async () => {
  const f = await fixture({choice: null}); f.notice.onChoose(false); f.assertMotion(false);
  assert.equal(f.text.length, 0); assert.deepEqual(f.savedChoices, ['off']);
  f.reduced.matches = true; f.reduced.dispatchEvent(new Event('change'));
  f.reduced.matches = false; f.reduced.dispatchEvent(new Event('change')); f.assertMotion(false);
  f.button.dispatchEvent(new Event('click')); f.assertMotion(true);
});

test('remembered visits skip the notice and first-time enabling respects reduced motion', async () => {
  for (const choice of ['on', 'off']) {
    const f = await fixture({choice}); assert.equal(f.notice, null); f.assertMotion(choice === 'on');
  }
  const f = await fixture({choice: null, reducedMotion: true}); f.notice.onChoose(true);
  f.assertMotion(false); assert.deepEqual(f.savedChoices, ['on']);
  f.reduced.matches = false; f.reduced.dispatchEvent(new Event('change')); f.assertMotion(true);
});

test('Journal and article controllers share the same initial notice and remembered quiet choice', async () => {
  const quiet = await fixture({reading: true, choice: null});
  assert.ok(quiet.notice); assert.equal(quiet.textMounts, 0);
  quiet.notice.onChoose(false); assert.deepEqual(quiet.savedChoices, ['off']); assert.equal(quiet.textMounts, 0);
  const enabled = await fixture({reading: true, choice: null}); enabled.notice.onChoose(true);
  assert.deepEqual(enabled.savedChoices, ['on']); assert.equal(enabled.textMounts, 1);
  for (const choice of ['on', 'off']) {
    const returning = await fixture({reading: true, choice});
    assert.equal(returning.notice, null); assert.equal(returning.textMounts, choice === 'on' ? 1 : 0);
  }
});
