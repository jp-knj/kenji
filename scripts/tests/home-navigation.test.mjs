import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext, SourceTextModule, runInContext} from 'node:vm';
import {mountHomeNavigation} from '../../src/scripts/home-navigation.js';

const source = readFileSync(new URL('../../src/scripts/home-navigation.js', import.meta.url), 'utf8');
const headerSource = readFileSync(new URL('../../src/components/home/Header.astro', import.meta.url), 'utf8');
const bootstrap = headerSource.match(/<script is:inline>([\s\S]*?)<\/script>/)[1];

async function fixture({bottom = 600, withHero = true, withObserver = true, mount = true} = {}) {
  const document = {activeElement: null}, observers = [], sizes = [];
  class Element extends EventTarget {
    dataset = {}; attrs = new Map(); inert = false; hidden = false; opened = false;
    ownerDocument = document;
    classList = {toggle: (_name, value) => { this.opened = value; }};
    getAttribute(name) { return this.attrs.get(name); }
    setAttribute(name, value) { this.attrs.set(name, String(value)); }
    focus(options) { document.activeElement = this; this.focusOptions = options; }
  }
  const header = new Element(), menu = new Element(), nav = new Element(), link = new Element();
  const hero = new Element(), heading = new Element(), outside = new Element();
  menu.hidden = true; document.activeElement = outside;
  header.querySelector = selector => ({'.menu-toggle': menu, '#navigation': nav})[selector];
  header.contains = element => [header, menu, nav, link].includes(element);
  nav.querySelectorAll = () => [link];
  hero.getBoundingClientRect = () => ({bottom});
  hero.querySelector = selector => selector === '#hero-heading' ? heading : null;
  document.currentScript = {previousElementSibling: header};
  const win = new EventTarget(), media = Object.assign(new EventTarget(), {matches: true});
  const context = createContext({document, window: win, AbortController, matchMedia: () => media,
    IntersectionObserver: withObserver ? class {
      constructor(callback, options) {this.callback = callback; this.options = options; observers.push(this);}
      observe(target) {this.target = target;}
      disconnect() {this.disconnected = true;}
    } : undefined,
    ResizeObserver: class {
      constructor(callback) {this.callback = callback; sizes.push(this);}
      observe(target) {this.target = target;}
      disconnect() {this.disconnected = true;}
    },
  });
  runInContext(bootstrap, context);
  let api;
  if (mount) {
    const module = new SourceTextModule(source, {context});
    await module.link(() => assert.fail('Navigation must not depend on the rendering bundle'));
    await module.evaluate();
    api = module.namespace.mountHomeNavigation(header, withHero ? hero : null);
  }
  return {header, hero, heading, menu, nav, link, outside, document, win, observers, sizes, api,
    setBottom(value) {bottom = value;},
    cross(value) {bottom = value; observers[0].callback([]);},
    event(name) {win.dispatchEvent(new Event(name));},
  };
}

test('whole header follows the Hero boundary in both directions, including edge contact', async () => {
  const f = await fixture();
  assert.equal(f.header.dataset.headerState, 'hidden'); assert.equal(f.header.inert, true);
  assert.equal(f.observers[0].target, f.hero);
  // Positive-area intersections must also notify after a zero-area edge contact.
  assert.equal(f.observers[0].options.threshold[0], 0);
  assert.ok(f.observers[0].options.threshold[1] > 0 && f.observers[0].options.threshold[1] < 1e-10);
  for (const [bottom, state] of [[1, 'hidden'], [0, 'visible'], [-100, 'visible'], [0, 'visible'], [.01, 'hidden'], [600, 'hidden']]) {
    f.cross(bottom);
    assert.equal(f.header.dataset.headerState, state);
    assert.equal(f.header.inert, state === 'hidden');
  }
  assert.equal(f.document.activeElement, f.outside);
});

test('restored and anchor positions are correct before the first observer callback', async () => {
  for (const bottom of [0, -350, -1500]) {
    const f = await fixture({bottom});
    assert.equal(f.header.dataset.headerState, 'visible');
    assert.equal(f.header.inert, false);
  }
});

test('history, native reveal, anchors, viewport and Hero resize reconcile visibility', async () => {
  const f = await fixture();
  for (const name of ['pageshow', 'pagereveal', 'hashchange', 'resize']) {
    f.setBottom(-50); f.event(name); assert.equal(f.header.dataset.headerState, 'visible', name);
    f.setBottom(50); f.event(name); assert.equal(f.header.dataset.headerState, 'hidden', name);
  }
  f.setBottom(-1); f.sizes[0].callback([]); assert.equal(f.header.dataset.headerState, 'visible');
  f.setBottom(1); f.sizes[0].callback([]); assert.equal(f.header.dataset.headerState, 'hidden');
});

test('hiding closes the mobile menu and transfers only header focus without scrolling', async () => {
  const f = await fixture({bottom: -50});
  f.menu.dispatchEvent(new Event('click')); f.link.focus();
  assert.equal(f.nav.opened, true);
  f.cross(1);
  assert.equal(f.nav.opened, false); assert.equal(f.menu.getAttribute('aria-expanded'), 'false');
  assert.equal(f.document.activeElement, f.heading); assert.equal(f.heading.focusOptions.preventScroll, true);
  f.cross(-1); assert.equal(f.nav.opened, false);
  f.outside.focus(); f.cross(1); assert.equal(f.document.activeElement, f.outside);
});

test('destroy restores native navigation and ignores queued observer and lifecycle callbacks', async () => {
  const f = await fixture(); f.api.destroy();
  assert.equal(f.header.dataset.headerState, undefined); assert.equal(f.header.inert, false);
  assert.equal(f.header.dataset.menuReady, undefined); assert.equal(f.menu.hidden, true);
  assert.equal(f.observers[0].disconnected, true); assert.equal(f.sizes[0].disconnected, true);
  f.cross(1); f.sizes[0].callback([]); f.event('pageshow');
  assert.equal(f.header.dataset.headerState, undefined); assert.equal(f.header.inert, false);
});

test('missing Hero or IntersectionObserver leaves the menu available', async () => {
  for (const options of [{withHero: false}, {withObserver: false}]) {
    const f = await fixture(options);
    assert.equal(f.header.dataset.headerState, undefined); assert.equal(f.header.inert, false);
    f.menu.dispatchEvent(new Event('click')); assert.equal(f.nav.opened, true);
  }
});

test('synchronous bootstrap hides before enhancement and recovers if the bundle fails', async () => {
  const headerTag = headerSource.match(/<header\b[^>]*>/)[0];
  assert.doesNotMatch(headerTag, /\b(?:hidden|inert|data-header-state)\b/, 'SSR must keep no-JS navigation available');
  const failed = await fixture({mount: false});
  assert.equal(failed.header.dataset.headerState, 'hidden'); assert.equal(failed.header.inert, true);
  failed.event('load');
  assert.equal(failed.header.dataset.headerState, undefined); assert.equal(failed.header.inert, false);
  const ready = await fixture(); ready.event('load');
  assert.equal(ready.header.dataset.headerState, 'hidden'); assert.equal(ready.header.inert, true);
});

test('navigation closes on links, Escape, widening and history restoration; destroy restores the baseline',()=>{
  class Element extends EventTarget {
    attrs=new Map();dataset={};hidden=true;opened=false;focused=false;
    classList={toggle:(_name,open)=>{this.opened=open;}};
    getAttribute(k){return this.attrs.get(k);}setAttribute(k,v){this.attrs.set(k,v);}focus(){this.focused=true;}
  }
  const header=new Element(),menu=new Element(),nav=new Element(),link=new Element();
  header.querySelector=q=>q==='.menu-toggle'?menu:nav;nav.querySelectorAll=()=>[link];
  const mq=Object.assign(new EventTarget(),{matches:true});globalThis.matchMedia=()=>mq;globalThis.window=new EventTarget();
  const api=mountHomeNavigation(header);assert.equal(menu.hidden,false);
  const click=el=>el.dispatchEvent(new Event('click'));
  for(const close of [()=>click(link),()=>header.dispatchEvent(Object.assign(new Event('keydown'),{key:'Escape'})),()=>{mq.matches=false;mq.dispatchEvent(new Event('change'));},()=>window.dispatchEvent(new Event('pageshow'))]){
    click(menu);assert.equal(nav.opened,true);assert.equal(menu.getAttribute('aria-expanded'),'true');
    close();assert.equal(nav.opened,false);assert.equal(menu.getAttribute('aria-expanded'),'false');
  }
  assert.equal(menu.focused,true);api.destroy();assert.equal(menu.hidden,true);assert.equal(header.dataset.menuReady,undefined);
  click(menu);assert.equal(nav.opened,false);
});
