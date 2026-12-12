import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const script = readFileSync(new URL('../../src/scripts/loading-screen.js', import.meta.url), 'utf8');
function fixture({ reduce = false, hidden = false, hash = '', scroll = 0, type = 'navigate', transition = 'initial', storage = new Map(), storageError = '' } = {}) {
  const screen = { hidden:true, dataset:{} };
  const reduced = Object.assign(new EventTarget(), { matches:reduce });
  const window = Object.assign(new EventTarget(), { scrollY:scroll, matchMedia:() => reduced, localStorage:{
    getItem(key) { if (storageError === 'read') throw new Error('Storage unavailable'); return storage.get(key) ?? null; },
    setItem(key, value) { if (storageError === 'write') throw new Error('Storage unavailable'); storage.set(key, value); },
  } });
  const document = Object.assign(new EventTarget(), { hidden, documentElement:{dataset:{vtState:transition}}, querySelector:() => screen });
  const timers = new Map(); let clock = 0, id = 0;
  runInNewContext(script, {
    document, window, Event, location:{hash}, performance:{getEntriesByType:() => [{type}]},
    setTimeout(callback, delay) { timers.set(++id, { callback, at:clock + delay }); return id; },
    clearTimeout(timer) { timers.delete(timer); },
  });
  function advance(to) {
    while (true) {
      const next = [...timers].sort((a,b) => a[1].at - b[1].at)[0];
      if (!next || next[1].at > to) break;
      clock = next[1].at; timers.delete(next[0]); next[1].callback();
    }
    clock = to;
  }
  return { screen, reduced, window, document, timers, advance, storage };
}

test('loading screen assembles, reveals for 480ms, and finishes without waiting for resources', () => {
  const f = fixture();
  let handoffs = 0;
  f.window.addEventListener('heroentrancestatechange', () => handoffs++);
  assert.equal(f.screen.hidden, false);
  assert.equal(f.document.documentElement.dataset.heroEntrance, 'waiting');
  f.advance(1019); assert.equal(f.screen.dataset.loadingState, 'assembling');
  f.advance(1020); assert.equal(f.screen.dataset.loadingState, 'revealing');
  f.advance(1499); assert.equal(f.screen.hidden, false);
  assert.equal(handoffs, 0, 'Hero does not animate behind the wipe');
  f.advance(1500); assert.equal(f.screen.hidden, true); assert.equal(f.timers.size, 0);
  assert.equal(f.document.documentElement.dataset.heroEntrance, 'ready');
  assert.equal(handoffs, 1);
  f.window.dispatchEvent(Object.assign(new Event('pageshow'), {persisted:true}));
  assert.equal(f.screen.hidden, true, 'History does not replay the loading screen');
});

test('scroll, touch, pointer, keyboard and focus immediately reveal content without consuming input', () => {
  for (const name of ['wheel', 'touchstart', 'pointerdown', 'keydown', 'focusin', 'scroll']) {
    const f = fixture();
    if (name === 'scroll') f.window.scrollY = 20;
    const event = new Event(name, {cancelable:true});
    f.window.dispatchEvent(event);
    assert.equal(event.defaultPrevented, false, name);
    assert.equal(f.screen.hidden, true, name);
    assert.equal(f.document.documentElement.dataset.heroEntrance, 'skipped', 'Interaction reveals text immediately');
    assert.equal(f.timers.size, 0, name);
    f.advance(5000); assert.equal(f.screen.hidden, true);
  }
});

test('reduced motion, hidden tabs, deep links and restored history bypass the loading screen', () => {
  for (const options of [{reduce:true}, {hidden:true}, {hash:'#works'}, {scroll:100}, {type:'back_forward'}, {transition:'active'}]) {
    const f = fixture(options);
    assert.equal(f.screen.hidden, true);
    assert.equal(f.timers.size, 0);
  }
});

test('visibility, motion and native page transitions cancel the entrance and release its timers', () => {
  for (const action of ['hidden', 'reduce', 'transition', 'pagehide']) {
    const f = fixture(); f.advance(1200);
    if (action === 'hidden') { f.document.hidden = true; f.document.dispatchEvent(new Event('visibilitychange')); }
    if (action === 'reduce') { f.reduced.matches = true; f.reduced.dispatchEvent(new Event('change')); }
    if (action === 'transition') { f.document.documentElement.dataset.vtState = 'active'; f.window.dispatchEvent(new Event('siteviewtransitionstatechange')); }
    if (action === 'pagehide') f.window.dispatchEvent(new Event('pagehide'));
    assert.equal(f.screen.hidden, true, action);
    assert.equal(f.timers.size, 0, action);
  }
});

test('the first entrance is remembered across reloads and visits, even when interrupted', () => {
  for (const interrupted of [false, true]) {
    const storage = new Map();
    const first = fixture({storage});
    assert.equal(first.screen.hidden, false);
    if (interrupted) first.window.dispatchEvent(new Event('wheel'));
    else first.advance(1500);
    const reload = fixture({storage, type:'reload'});
    const revisit = fixture({storage});
    for (const f of [reload, revisit]) {
      assert.equal(f.screen.hidden, true);
      assert.equal(f.timers.size, 0);
      assert.equal(f.document.documentElement.dataset.heroEntrance, undefined);
    }
  }
});

test('unavailable storage shows content immediately; a deep link does not consume the first entrance', () => {
  for (const storageError of ['read', 'write']) {
    const f = fixture({storageError});
    assert.equal(f.screen.hidden, true); assert.equal(f.timers.size, 0);
  }
  const storage = new Map();
  const linked = fixture({storage, hash:'#works'});
  assert.equal(linked.screen.hidden, true); assert.equal(storage.size, 0);
  const first = fixture({storage}); assert.equal(first.screen.hidden, false);
});
