import test from 'node:test';
import assert from 'node:assert/strict';
import {mountSiteNavigation} from '../../src/scripts/site-navigation.js';

function fixture(placement = 'fixed', width = 767) {
  class Element extends EventTarget {
    attrs = new Map(); dataset = {}; hidden = true; focused = false; classes = new Set();
    classList = {
      toggle: (name, on) => on ? this.classes.add(name) : this.classes.delete(name),
      remove: name => this.classes.delete(name),
    };
    getAttribute(k) { return this.attrs.get(k); }
    setAttribute(k, v) { this.attrs.set(k, v); }
    focus() { this.focused = true; }
  }
  const header = new Element(), menu = new Element(), nav = new Element(), link = new Element();
  header.dataset.placement = placement;
  header.querySelector = q => q === '.menu-toggle' ? menu : nav;
  nav.querySelectorAll = () => [link];
  const mq = Object.assign(new EventTarget(), {matches: true});
  const frames = new Map(); let frameId = 0;
  let maxWidth;
  globalThis.matchMedia = query => {
    maxWidth = Number(query.match(/max-width:\s*(\d+)px/)[1]);
    mq.matches = width <= maxWidth;
    return mq;
  };
  globalThis.window = Object.assign(new EventTarget(), {scrollY: 0});
  globalThis.requestAnimationFrame = fn => { frames.set(++frameId, fn); return frameId; };
  globalThis.cancelAnimationFrame = id => frames.delete(id);
  const api = mountSiteNavigation(header);
  const click = el => el.dispatchEvent(new Event('click'));
  const scroll = y => { window.scrollY = y; window.dispatchEvent(new Event('scroll')); };
  const flush = () => { const batch = [...frames.values()]; frames.clear(); batch.forEach(fn => fn()); };
  const resize = nextWidth => {
    const matches = nextWidth <= maxWidth;
    if (matches !== mq.matches) {
      mq.matches = matches;
      mq.dispatchEvent(new Event('change'));
    }
  };
  return {header, menu, nav, link, mq, frames, api, click, scroll, flush, resize};
}

test('an open mobile menu closes at 768px and stays closed when returning to 767px', () => {
  for (const placement of ['fixed', 'sticky', 'static']) {
    const f = fixture(placement, 767);
    assert.equal(f.mq.matches, true);
    f.click(f.menu);
    assert.equal(f.nav.classes.has('is-open'), true);
    f.resize(768);
    assert.equal(f.nav.classes.has('is-open'), false);
    assert.equal(f.menu.getAttribute('aria-expanded'), 'false');
    f.resize(767);
    assert.equal(f.nav.classes.has('is-open'), false);
    f.api.destroy();
  }
});

test('shared navigation closes on links, Escape, widening and history restoration', () => {
  const f = fixture();
  assert.equal(f.menu.hidden, false);
  for (const close of [
    () => f.click(f.link),
    () => f.header.dispatchEvent(Object.assign(new Event('keydown'), {key: 'Escape'})),
    () => { f.mq.matches = false; f.mq.dispatchEvent(new Event('change')); },
    () => window.dispatchEvent(new Event('pageshow')),
  ]) {
    f.click(f.menu);
    assert.equal(f.nav.classes.has('is-open'), true);
    assert.equal(f.menu.getAttribute('aria-expanded'), 'true');
    close();
    assert.equal(f.nav.classes.has('is-open'), false);
    assert.equal(f.menu.getAttribute('aria-expanded'), 'false');
  }
  assert.equal(f.menu.focused, true);
  f.api.destroy();
  assert.equal(f.menu.hidden, true);
  assert.equal(f.header.dataset.menuReady, undefined);
  f.click(f.menu);
  assert.equal(f.nav.classes.has('is-open'), false);
});

test('following headers coalesce scroll updates and restore their background after history navigation', () => {
  for (const placement of ['fixed', 'sticky']) {
    const f = fixture(placement);
    f.scroll(100); f.scroll(200);
    assert.equal(f.frames.size, 1);
    f.flush();
    assert.equal(f.header.classes.has('is-scrolled'), true);
    window.scrollY = 0; window.dispatchEvent(new Event('pageshow'));
    assert.equal(f.header.classes.has('is-scrolled'), false);
    f.scroll(100); f.api.destroy();
    assert.equal(f.frames.size, 0);
    f.scroll(200);
    assert.equal(f.frames.size, 0);
  }
});

test('detail headers keep the shared menu without scroll-dependent presentation', () => {
  const f = fixture('static');
  f.scroll(200);
  assert.equal(f.frames.size, 0);
  assert.equal(f.header.classes.has('is-scrolled'), false);
  f.click(f.menu);
  assert.equal(f.nav.classes.has('is-open'), true);
  f.api.destroy();
});
