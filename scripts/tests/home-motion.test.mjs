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
    querySelectorAll: selector => selector === '[data-floating-collection]' ? [new Element(), new Element()] : selector === '[data-profile-landscape]' ? [new Element(), new Element(), new Element()] : [],
  });
  const collections = [], profiles = [], closings = [], text = [], plays = [], stops = [], profile = {motion: null, options: null};
  let textMounts = 0;
  const appearance = {palette: []}, frame = {time: 0};
  let renderedFrame;
  const imageSurface = {destroyed: false, destroy() { this.destroyed = true; }, resize() {},
    render(value) { renderedFrame = value; },
    getDotAppearance(value) { assert.equal(value, renderedFrame); return appearance; }};
  let cloth;
  const dependencies = {
    './hero-stipple.js': {createHeroStippleSurface: () => ({
      render(value, sampled) { assert.equal(value, renderedFrame); assert.equal(sampled, appearance); }, destroy() {},
    })},
    './closing-stipple.js': {mountClosingStipples: () => {
      const closing = {motion: null, setMotion(enabled) { this.motion = enabled; }};
      closings.push(closing); return [closing];
    }},
    './site-navigation.js': {mountSiteNavigation: () => null},
    './interaction-notice.js': {
      readInteractionChoice: () => choice,
      rememberInteractionChoice: enabled => savedChoices.push(enabled ? 'on' : 'off'),
      mountInteractionNotice: options => { notice = options; },
    },
    './profile-landscape-controller.js': {mountProfileLandscape: (_root, options) => {
      const item = profiles.length ? {motion: null, options} : profile;
      item.options = options; profiles.push(item);
      return {setMotion(enabled) { item.motion = enabled; }};
    }},
    './floating-collection.js': {mountFloatingCollection: () => {
      const collection = {motion: null, setMotion(enabled) { this.motion = enabled; }};
      collections.push(collection); return collection;
    }},
    './cloth-field.js': {mountClothField: (_canvas, options) => {
      assert.equal(options.fineWater, true, 'The homepage enables fine water only for Hero');
      assert.equal(options.drawPoints, false, 'The transition owns Hero ink; the mesh supplies its clock');
      if (noHeroCanvas) throw new Error('Canvas 2D unavailable');
      options.onFrame(frame);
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
  const app = new SourceTextModule(readFileSync(new URL(reading ? '../../src/scripts/subpages.js' : '../../src/scripts/app.js', import.meta.url), 'utf8'), {context});
  await app.link(specifier => new SyntheticModule(Object.keys(dependencies[specifier]), function () {
    for (const [name, value] of Object.entries(dependencies[specifier])) this.setExport(name, value);
  }, {context}));
  await app.evaluate();
  function assertMotion(expected) {
    assert.deepEqual(collections.map(collection => collection.motion), [expected, expected]);
    assert.deepEqual(profiles.map(item => item.motion), [expected, expected, expected]);
    assert.deepEqual(closings.map(item => item.motion), [expected]);
    assert.equal(profile.motion, expected); assert.equal(text.at(-1) ?? false, expected);
    assert.equal(hero.dataset.motion, expected ? 'on' : 'off');
    assert.equal(button.getAttribute('aria-pressed'), String(expected));
    assert.equal(button.getAttribute('aria-label'), expected ? '揺らぎを止める' : '揺らぎを再開する');
    assert.equal(heading.getAttribute('tabindex'), expected ? '0' : '-1');
    if (cloth) assert.equal(cloth.motion, expected);
  }
  return {button, reduced, imageSurface, assertMotion, notice, savedChoices, text, profile, plays, stops, get textMounts() { return textMounts; }};
}

test('Hero pause and resume reach both collections, the profile, and Hero text', async () => {
  const f = await fixture(); f.assertMotion(true);
  f.button.dispatchEvent(new Event('click')); f.assertMotion(false);
  f.button.dispatchEvent(new Event('click')); f.assertMotion(true);
});

test('profile receives the initial preference and delegates headings to its local controller', async () => {
  const f = await fixture();
  assert.equal(f.profile.options.motion, true);
  assert.equal(f.profile.options.onStateChange, undefined);
  assert.equal(f.profile.options.onMotionChange, undefined);
  assert.equal(f.plays.length, 0); assert.equal(f.stops.length, 0);
  f.button.dispatchEvent(new Event('click')); f.assertMotion(false);
  assert.deepEqual(f.savedChoices, ['off']);
});

test('profile starts with the saved preference before its first render', async () => {
  const f = await fixture({choice: null});
  assert.equal(f.profile.options.motion, false);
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
