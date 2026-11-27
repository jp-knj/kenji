import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext, SourceTextModule, SyntheticModule} from 'node:vm';

async function fixture({withHero = false, manual = false, localProfile = false} = {}) {
  class Element extends EventTarget {
    constructor(tag) {
      super(); this.tag = tag; this.dataset = {}; this.style = {transform: '', filter: ''};
      this.children = []; this.isConnected = true; this.offsetWidth = 200; this.offsetHeight = 44;
      const classes = new Set();
      this.classList = {add: (...names) => names.forEach(name => classes.add(name)), remove: (...names) => names.forEach(name => classes.delete(name)),
        toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name)};
    }
    append(...children) { this.children.push(...children); }
    remove() { this.isConnected = false; }
    setAttribute() {}
    matches(selector) { return selector.split(',').includes(this.tag); }
    closest(selector) { return withHero && this === headings[0] && selector === '.hero' ? hero : null; }
    getBoundingClientRect() { return {left: 80, right: 280, top: 180, bottom: 224, width: 200, height: 44}; }
  }
  const headings = [new Element('h1'), new Element('h2'), new Element('h1')];
  if (manual) headings[1].dataset.waveManual = '';
  if (localProfile) headings[1].dataset.profileHeading = '';
  headings[2].dataset.vtKey = '/journal/clouds-and-dots/';
  const hero = new Element('section');
  hero.getBoundingClientRect = () => ({left: 0, right: 1000, top: 0, bottom: 800, width: 1000, height: 800});
  hero.querySelector = () => null; // The Hero now contains the name without a link row.
  const root = {dataset: {vtState: 'entering'}};
  const document = Object.assign(new EventTarget(), {
    hidden: false, documentElement: root, body: new Element('body'),
    querySelector: selector => withHero && selector === '#hero-heading' ? headings[0] : null,
    querySelectorAll: selector => selector.startsWith('h1,h2') ? headings : [],
    createElementNS: (_, tag) => new Element(tag),
  });
  const window = new EventTarget(), reduced = Object.assign(new EventTarget(), {matches: false});
  const observers = [], frames = new Map(), letterMotion = [], letterMeasurements = [];
  let sequence = 0;
  class Observer {
    targets = new Set();
    constructor(callback) { this.callback = callback; observers.push(this); }
    observe(element) { this.targets.add(element); }
    unobserve(element) { this.targets.delete(element); }
    disconnect() { this.targets.clear(); }
  }
  const drift = {state: {x: 7, y: 9, time: 4, tilt: 0}, setBounds(bounds) {this.bounds = bounds;}, step(dt) { this.state.x += dt; this.state.time += dt; }};
  const context = createContext({
    document, innerWidth: 1000, innerHeight: 800, scrollY: 0, AbortController,
    getComputedStyle: () => ({fontSize: '48px'}), performance: {now: () => 1000},
    matchMedia: () => reduced, addEventListener: window.addEventListener.bind(window),
    IntersectionObserver: Observer, ResizeObserver: Observer,
    requestAnimationFrame: callback => { frames.set(++sequence, callback); return sequence; }, cancelAnimationFrame: id => frames.delete(id),
  });
  const module = new SourceTextModule(readFileSync(new URL('../../src/scripts/text-waves.js', import.meta.url), 'utf8'), {context});
  const imports = {
    './hero-type-drift.js': {createHeroTypeDrift: () => drift},
    './hero-letters.js': {mountHeroLetters: () => ({measure: value => letterMeasurements.push(value), paint() {}, step() {}, destroy() {}, setMotion: enabled => letterMotion.push(enabled)})},
  };
  await module.link(specifier => new SyntheticModule(Object.keys(imports[specifier]), function () {
    for (const [name, value] of Object.entries(imports[specifier])) this.setExport(name, value);
  }, {context}));
  await module.evaluate();
  const instance = module.namespace.mountTextWaves();
  const headingObserver = observers.find(observer => headings.filter(heading => heading.dataset.waveManual === undefined && heading.dataset.profileHeading === undefined).every(heading => observer.targets.has(heading)));
  function enter() { headingObserver.callback([...headingObserver.targets].map(target => ({target, isIntersecting: true, intersectionRatio: 1}))); }
  function state(value) {
    root.dataset.vtState = value;
    const event = new Event('siteviewtransitionstatechange'); Object.assign(event, {detail: {state: value}}); window.dispatchEvent(event);
  }
  function step(now) { const pending = [...frames.values()]; frames.clear(); pending.forEach(callback => callback(now)); }
  return {headings, instance, enter, state, step, drift, letterMotion, letterMeasurements, window};
}

test('Home, Journal and article headings wait for the same page reveal before their entrance', async t => {
  const f = await fixture(); t.after(() => f.instance.destroy()); f.enter();
  assert.ok(f.headings.every(heading => heading.dataset.waveState === 'transition-pending'));
  assert.ok(f.headings.every(heading => heading.style.filter === ''));
  f.state('active'); assert.ok(f.headings.every(heading => heading.dataset.waveState === 'transition-pending'));
  f.state('complete'); assert.ok(f.headings.every(heading => heading.dataset.waveState === 'rippling'));
  f.state('leaving'); assert.ok(f.headings.every(heading => heading.dataset.waveState === 'transition-pending'));
  f.state('skipped'); assert.ok(f.headings.every(heading => heading.dataset.waveState === 'rippling'));
});

test('Hero lettering holds its current position during navigation and resumes after completion', async t => {
  const f = await fixture({withHero: true}); t.after(() => f.instance.destroy()); f.enter();
  const held = {...f.drift.state}; f.step(1034); f.step(1068);
  assert.deepEqual(f.drift.state, held); assert.equal(f.letterMotion.at(-1), false);
  f.state('complete'); assert.equal(f.letterMotion.at(-1), true);
  f.step(1102); f.step(1136); assert.ok(f.drift.state.x > held.x);
  const current = {...f.drift.state}; f.state('leaving'); f.step(1170); f.step(1204);
  assert.deepEqual(f.drift.state, current); assert.equal(f.letterMotion.at(-1), false);
});

test('Hero movement uses the full Hero surface rather than the original name area', async t => {
  const f = await fixture({withHero: true}); t.after(() => f.instance.destroy());
  const {area} = f.letterMeasurements.at(-1);
  assert.deepEqual({...area}, {left: 12, right: 988, top: 12, bottom: 788});
  assert.ok(f.drift.bounds.maxX > 600 && f.drift.bounds.minY < -100 && f.drift.bounds.maxY > 500);
});

test('manual headings only play on request and never replay on viewport or BFCache restore', async () => {
  const f = await fixture({manual: true}), heading = f.headings[1];
  f.enter(); f.state('complete'); assert.equal(heading.dataset.waveState, undefined);
  f.instance.play(heading); assert.equal(heading.dataset.waveState, 'rippling'); assert.equal(heading.dataset.waveDuration, '2000');
  f.instance.stop(heading); assert.equal(heading.style.filter, '');
  f.instance.play(heading); f.state('leaving'); assert.equal(heading.style.filter, '');
  f.state('complete'); assert.notEqual(heading.dataset.waveState, 'rippling');
  f.window.dispatchEvent(Object.assign(new Event('pageshow'), {persisted: true}));
  assert.notEqual(heading.dataset.waveState, 'rippling');
  f.instance.destroy(); f.instance.play(heading); assert.equal(heading.style.filter, '');
});

test('static ProfileLandscape headings stay outside shared effects across page reveals', async t => {
  const f = await fixture({localProfile: true}); t.after(() => f.instance.destroy());
  const heading = f.headings[1];
  f.enter(); f.state('complete'); f.step(1100);
  assert.equal(heading.dataset.waveState, undefined);
  assert.equal(heading.style.filter, ''); assert.equal(heading.style.transform, '');
  f.state('leaving'); f.state('complete');
  assert.equal(heading.dataset.waveState, undefined);
});
