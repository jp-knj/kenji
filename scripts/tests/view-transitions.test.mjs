/** Native lifecycle and preference contracts; screenshots require a browser. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext, runInContext} from 'node:vm';

const source = readFileSync(new URL('../../public/view-transitions.js', import.meta.url), 'utf8');
const flush = async () => { await Promise.resolve(); await Promise.resolve(); };

function fixture({choice = 'on', reducedMotion = false, supported = true, storageFails = false, path = '/journal/'} = {}) {
  const root = {dataset: {}}, styles = [], listeners = [];
  const reduced = Object.assign(new EventTarget(), {matches: reducedMotion});
  const document = Object.assign(new EventTarget(), {
    documentElement: root, hidden: false,
    head: {append: style => styles.push(style)}, createElement: () => ({textContent: ''}),
    // No route-specific element may be promoted into a separate title/image morph.
    querySelectorAll() { throw new Error('Page content must share the same reveal'); },
  });
  const saved = new Map([['kenji-interactions-v1', choice], ['kenji-view-transition', 'legacy']]);
  const window = Object.assign(new EventTarget(), {
    location: new URL(`https://kenji.example${path}`),
    sessionStorage: {
      getItem: key => { if (storageFails) throw new Error('Blocked storage'); return saved.get(key) ?? null; },
      removeItem: key => saved.delete(key),
    },
    matchMedia: () => reduced,
    navigation: {activation: null},
  });
  if (supported) Object.assign(window, {onpageswap: null, onpagereveal: null});
  const add = document.addEventListener.bind(document);
  document.addEventListener = (name, handler, options) => { listeners.push(name); add(name, handler, options); };
  runInContext(source, createContext({window, document, URL, Promise, CustomEvent}));
  function event(type, properties = {}, target = window) {
    const event = new Event(type, {cancelable: true}); Object.assign(event, properties); target.dispatchEvent(event); return event;
  }
  function transition() {
    function deferred() { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return {promise, resolve, reject}; }
    const ready = deferred(), finished = deferred(), updated = deferred();
    const api = {ready: ready.promise, finished: finished.promise, updateCallbackDone: updated.promise, skips: 0,
      skipTransition() { this.skips++; }};
    return {api, ready, finished, updated};
  }
  return {root, document, window, reduced, saved, styles, listeners, event, transition};
}

test('native article navigation turns the page while other routes keep their shared reveal', async () => {
  const routes = [
    ['/', '/journal/', 'push'], ['/journal/', '/', 'push'],
    ['/journal/', '/journal/clouds-and-dots/', 'push'],
    ['/journal/clouds-and-dots/', '/journal/', 'traverse'],
    ['/', '/journal/water-field/', 'push'], ['/journal/water-field/', '/', 'traverse'],
    ['/journal/beyond-a-title/', '/journal/clouds-and-dots/', 'push'],
    ['/journal/astro-rust/', '/', 'traverse'],
  ];
  for (const [from, to, navigationType] of routes) {
    const f = fixture({path: to}), t = f.transition();
    f.window.navigation.activation = {from: {url: `https://kenji.example${from}`, index: 3}, entry: {url: `https://kenji.example${to}`, index: 2}, navigationType};
    f.event('pagereveal', {viewTransition: t.api});
    assert.equal(f.root.dataset.vtState, 'entering');
    assert.equal(f.root.dataset.vtAnimation, /^\/journal\/[^/]+\/?$/.test(to) ? 'paper-page-turn' : 'water-page-reveal');
    assert.equal(f.root.dataset.vtDirection, undefined); assert.equal(f.root.dataset.vtShared, '');
    assert.equal(f.root.dataset.vtFrom, from); assert.equal(f.root.dataset.vtTo, to);
    t.ready.resolve(); await flush(); assert.equal(f.root.dataset.vtState, 'active');
    t.finished.resolve(); await flush(); assert.equal(f.root.dataset.vtState, 'complete');
    assert.match(f.styles[0].textContent, /navigation: auto/);
    assert.equal(f.listeners.includes('click'), false);
  }
});

test('explicit quiet, reduced-motion and unsupported visits stay still', () => {
  for (const options of [{choice: 'off'}, {reducedMotion: true}, {supported: false}]) {
    const f = fixture(options), t = f.transition();
    assert.match(f.styles[0].textContent, /navigation: none/);
    f.event('pagereveal', {viewTransition: t.api});
    assert.equal(t.api.skips, 1); assert.equal(f.root.dataset.vtState, 'skipped');
  }
});

test('interaction and OS settings update policy immediately and skip an active transition', async () => {
  const f = fixture({choice: 'off'});
  f.event('siteinteractionchange', {detail: {enabled: true}}); assert.match(f.styles[0].textContent, /navigation: auto/);
  f.saved.set('kenji-interactions-v1', 'on');
  const t = f.transition(); f.event('pagereveal', {viewTransition: t.api}); t.ready.resolve(); await flush();
  f.event('siteinteractionchange', {detail: {enabled: false}});
  assert.match(f.styles[0].textContent, /navigation: none/); assert.equal(t.api.skips, 1);
  t.finished.resolve(); await flush(); assert.equal(f.root.dataset.vtState, 'skipped');
  f.event('siteinteractionchange', {detail: {enabled: true}});
  f.reduced.matches = true; f.event('change', {}, f.reduced); assert.match(f.styles[0].textContent, /navigation: none/);
  f.reduced.matches = false; f.event('change', {}, f.reduced); assert.match(f.styles[0].textContent, /navigation: auto/);
});

test('BFCache restores current preference and stale promises cannot finish the new transition', async () => {
  const f = fixture(), old = f.transition();
  f.event('pageswap', {viewTransition: old.api}); old.ready.reject(new Error('Old document hidden')); await flush();
  assert.equal(f.root.dataset.vtState, 'leaving'); assert.equal(old.api.skips, 0);
  const fresh = f.transition(); f.event('pagereveal', {viewTransition: fresh.api}); fresh.ready.resolve(); await flush();
  old.finished.resolve(); await flush(); assert.equal(f.root.dataset.vtState, 'active');
  f.event('pageshow', {persisted: true}); assert.equal(f.root.dataset.vtState, 'active');
  fresh.finished.resolve(); await flush(); assert.equal(f.root.dataset.vtState, 'complete');
  f.saved.set('kenji-interactions-v1', 'off');
  const quiet = f.transition(); f.event('pagereveal', {viewTransition: quiet.api});
  assert.match(f.styles[0].textContent, /navigation: none/); assert.equal(quiet.api.skips, 1);
});

test('rejected promises, hidden tabs and ordinary navigation all leave a usable lifecycle', async () => {
  const f = fixture(), t = f.transition(); f.event('pagereveal', {viewTransition: t.api});
  t.ready.reject(new Error('Skipped')); t.updated.reject(new Error('Aborted')); await flush();
  assert.equal(f.root.dataset.vtState, 'skipped'); assert.equal(t.api.skips, 1);
  t.finished.reject(new Error('Failed')); await flush(); assert.equal(f.root.dataset.vtState, 'skipped');
  const hidden = f.transition(); f.event('pagereveal', {viewTransition: hidden.api});
  f.document.hidden = true; f.event('visibilitychange', {}, f.document); assert.equal(hidden.api.skips, 1);
  f.event('pagereveal', {viewTransition: null}); assert.equal(f.root.dataset.vtState, 'initial');
  assert.equal(f.saved.has('kenji-view-transition'), false);
});


test('first visits and blocked storage enable native transitions without a consent dialog', () => {
  for (const options of [{choice: null}, {choice: 'invalid'}, {storageFails: true}]) {
    const f = fixture({...options, path: '/'}), t = f.transition();
    assert.match(f.styles[0].textContent, /navigation: auto/);
    f.event('pageswap', {viewTransition: t.api, activation: {entry: {url: 'https://kenji.example/journal/clouds-and-dots/'}}});
    assert.equal(f.root.dataset.vtAnimation, 'paper-page-turn');
    assert.equal(t.api.skips, 0);
    assert.equal(f.listeners.includes('click'), false);
  }
});

test('external destinations and same-page fragments are never turned into client-side routing', () => {
  const f = fixture({path: '/'}), t = f.transition();
  f.event('pageswap', {viewTransition: t.api, activation: {entry: {url: 'https://zenn.dev/article'}}});
  assert.equal(f.root.dataset.vtTo, '');
  assert.equal(f.root.dataset.vtAnimation, 'water-page-reveal');
  f.event('pagereveal', {viewTransition: null});
  assert.equal(f.root.dataset.vtState, 'initial');
  assert.equal(f.listeners.includes('click'), false);
});
