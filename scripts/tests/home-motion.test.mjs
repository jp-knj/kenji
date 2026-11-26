/** Test the real homepage controller with isolated rendering dependencies. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext, SourceTextModule, SyntheticModule} from 'node:vm';

async function fixture({reducedMotion = false, noHeroCanvas = false} = {}) {
  class Element extends EventTarget {
    attributes = new Map();
    dataset = {};
    style = {};
    classList = {add() {}, toggle() {}, remove() {}};
    setAttribute(name, value) { this.attributes.set(name, value); }
    getAttribute(name) { return this.attributes.get(name); }
    querySelectorAll() { return []; }
  }
  const hero = new Element(), heroCanvas = new Element(), button = new Element(), image = new Element();
  const reduced = Object.assign(new EventTarget(), {matches: reducedMotion});
  const windowEvents = new EventTarget();
  const document = Object.assign(new EventTarget(), {
    documentElement: Object.assign(new Element(), {scrollHeight: 3000}), body: new Element(),
    querySelector: selector => ({
      '.hero': hero, '#hero-cloth': heroCanvas, '#hero-motion': button, '#hero-background-image': image,
    })[selector] ?? new Element(),
    querySelectorAll: selector => selector === '[data-floating-collection]' ? [new Element(), new Element()] : [],
  });
  const collections = [], text = [], reflection = {motion: null};
  const imageSurface = {destroyed: false, destroy() { this.destroyed = true; }, resize() {}};
  let cloth;
  const dependencies = {
    './reflection-study.js': {mountReflectionStudy: () => ({setMotion(enabled) { reflection.motion = enabled; }})},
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
    './text-waves.js': {mountTextWaves: () => ({setHeroMotion: motion => text.push(motion)})},
  };
  const context = createContext({
    document, matchMedia: () => reduced, console: {warn() {}}, scrollY: 0, innerHeight: 800,
    addEventListener: windowEvents.addEventListener.bind(windowEvents), requestAnimationFrame() { return 1; },
    IntersectionObserver: class { observe() {} },
  });
  const app = new SourceTextModule(readFileSync(new URL('../../public/app.js', import.meta.url), 'utf8'), {context});
  await app.link(specifier => new SyntheticModule(Object.keys(dependencies[specifier]), function () {
    for (const [name, value] of Object.entries(dependencies[specifier])) this.setExport(name, value);
  }, {context}));
  await app.evaluate();
  function assertMotion(expected) {
    assert.deepEqual(collections.map(collection => collection.motion), [expected, expected]);
    assert.equal(reflection.motion, expected); assert.equal(text.at(-1), expected);
    assert.equal(hero.dataset.motion, expected ? 'on' : 'off');
    assert.equal(button.getAttribute('aria-pressed'), String(expected));
    assert.equal(button.getAttribute('aria-label'), expected ? '揺らぎを止める' : '揺らぎを再開する');
    if (cloth) assert.equal(cloth.motion, expected);
  }
  return {button, reduced, imageSurface, assertMotion};
}

test('Hero pause and resume reach both collections, the reflection, and Hero text', async () => {
  const f = await fixture(); f.assertMotion(true);
  f.button.dispatchEvent(new Event('click')); f.assertMotion(false);
  f.button.dispatchEvent(new Event('click')); f.assertMotion(true);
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
