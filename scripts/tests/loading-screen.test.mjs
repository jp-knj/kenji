import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { LOADING_ENTRANCE, LOGO_OPENING, WORD_ASSEMBLY } from '../../src/data/motion.js';

const { reveal, wipe, maxWait } = LOADING_ENTRANCE;
const total = reveal + wipe;
const script = readFileSync(new URL('../../src/scripts/loading-screen.js', import.meta.url), 'utf8');
function fixture({ automatic = true, assetsReady = true, readyState = 'complete', reduce = false, hidden = false, hash = '', scroll = 0, type = 'navigate', transition = 'initial', storage = new Map(), storageError = '', referrer = '', from = '' } = {}) {
  const screen = { hidden:true, querySelector:() => null, dataset:{loadingAuto:String(automatic),loadingReveal:String(reveal),loadingWipe:String(wipe),loadingMaxWait:String(maxWait)} };
  const button = Object.assign(new EventTarget(), {hidden:true, closest:() => button});
  const reduced = Object.assign(new EventTarget(), { matches:reduce });
  const window = Object.assign(new EventTarget(), { scrollY:scroll, navigation:{activation:{from:{url:from}}}, matchMedia:() => reduced, localStorage:{
    getItem(key) { if (storageError === 'read') throw new Error('Storage unavailable'); return storage.get(key) ?? null; },
    setItem(key, value) { if (storageError === 'write') throw new Error('Storage unavailable'); storage.set(key, value); },
  } });
  const document = Object.assign(new EventTarget(), { hidden, readyState, referrer, documentElement:{dataset:{vtState:transition}}, querySelector:selector => selector === '[data-loading-screen]' ? screen : null, querySelectorAll:() => [button] });
  const timers = new Map(); let clock = 0, id = 0;
  runInNewContext(script, {
    document, window, Event, URL, location:{hash,origin:'https://kenji.example'}, performance:{now:()=>clock,getEntriesByType:() => [{type}]},
    setTimeout(callback, delay) { timers.set(++id, { callback, at:clock + delay }); return id; },
    clearTimeout(timer) { timers.delete(timer); },
  });
  function readyAssets() {
    screen.dataset.loadingAssets = 'ready';
    window.dispatchEvent(new Event('siteloadingready'));
  }
  if (assetsReady) readyAssets();
  function advance(to) {
    while (true) {
      const next = [...timers].sort((a,b) => a[1].at - b[1].at)[0];
      if (!next || next[1].at > to) break;
      clock = next[1].at; timers.delete(next[0]); next[1].callback();
    }
    clock = to;
  }
  return { screen, button, reduced, window, document, timers, advance, storage, readyAssets };
}

test('the logo settles before the move and copy follows the note', () => {
  const timing = LOGO_OPENING;
  assert.ok(total < LOADING_ENTRANCE.failsafe);
  assert.ok(maxWait + wipe < LOADING_ENTRANCE.failsafe);
  const { count, start, stagger, durationStep, settle } = WORD_ASSEMBLY;
  assert.ok(timing.fieldDelay < start);
  assert.ok(start + (count - 1) * (stagger + durationStep) < settle);
  assert.ok(settle < reveal);
  assert.ok(wipe <= timing.notePlateDelay && timing.notePlateDelay < timing.headlineDelay);
  assert.ok(timing.headlineDelay < timing.supportDelay);
  assert.ok(timing.supportDelay < timing.arrowDelay && timing.arrowDelay < timing.duration);
});

test('the initial mark aligns with the page, then resize cancels the measured move', () => {
  const f = fixture();
  const rect = bounds => ({getBoundingClientRect:() => bounds});
  const props = new Map();
  Object.assign(f.screen, rect({right:1200, bottom:800}), {
    querySelector:() => rect({left:40,top:300,width:1000}),
    style:{setProperty:(k,v) => props.set(k,v), removeProperty:k => props.delete(k)},
  });
  const field = {...rect({left:180,top:0,right:1180,bottom:640}),
    querySelector:() => rect({left:230,top:280,width:900})};
  f.document.querySelector = selector => selector === '.ink-hero-field' ? field : rect({bottom:76});
  f.advance(reveal);
  assert.equal(props.get('--hero-inset'), '76px 20px 160px 180px');
  assert.equal(props.get('--hero-transform'), 'translate(190px,-20px) scale(0.9)');
  f.window.dispatchEvent(new Event('resize'));
  assert.equal(f.screen.hidden, true);
  assert.equal(f.document.documentElement.dataset.heroEntrance, 'skipped');
  assert.equal(props.size, 0);
  assert.equal(f.timers.size, 0);
});

test('loading screen reveals on schedule even before the Hero is available', () => {
  const f = fixture();
  let handoffs = 0;
  f.window.addEventListener('heroentrancestatechange', () => handoffs++);
  assert.equal(f.screen.hidden, false);
  assert.equal(f.document.documentElement.dataset.heroEntrance, 'waiting');
  f.advance(reveal - 1); assert.equal(f.screen.dataset.loadingState, 'assembling');
  f.advance(reveal); assert.equal(f.screen.dataset.loadingState, 'revealing');
  assert.equal(f.document.documentElement.dataset.heroEntrance, 'ready');
  f.advance(total - 1); assert.equal(f.screen.hidden, false);
  assert.equal(handoffs, 1, 'Hero starts while the loading mask opens');
  assert.equal(f.document.documentElement.dataset.heroEntranceStart, String(reveal));
  f.advance(total); assert.equal(f.screen.hidden, true); assert.equal(f.timers.size, 0);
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
    const f = fixture(); f.advance(reveal + wipe / 2);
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
    else first.advance(total);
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

test('internal navigation never opens the loader, including a first Home visit from Journal', () => {
  for (const options of [{referrer:'https://kenji.example/journal/'}, {from:'https://kenji.example/journal/'}]) {
    const f=fixture(options);
    assert.equal(f.screen.hidden,true);assert.equal(f.timers.size,0);assert.equal(f.storage.size,0);
    f.button.dispatchEvent(new Event('click'));assert.equal(f.screen.hidden,false,'Manual replay remains available');
  }
  assert.equal(fixture({referrer:'https://external.example/'}).screen.hidden,false,'A first arrival from outside keeps the opening');
});

test('the footer replays repeatedly without changing storage, scrolling, or restarting Hero', () => {
  const storage = new Map([['yohaku-loading-seen-v1', '1']]);
  const f = fixture({storage, scroll:5000, hash:'#contact'});
  f.document.documentElement.dataset.heroEntrance = 'skipped';
  let handoffs = 0; f.window.addEventListener('heroentrancestatechange', () => handoffs++);
  assert.equal(f.button.hidden, false);
  for (let i = 0; i < 3; i++) {
    f.button.dispatchEvent(new Event('click'));
    assert.equal(f.screen.hidden, false); assert.equal(f.screen.dataset.loadingState, 'assembling');
    f.window.dispatchEvent(new Event('scroll'));
    assert.equal(f.screen.hidden, false, 'A scroll event at the starting position does not cancel replay');
    f.advance(i * total + reveal); assert.equal(f.screen.dataset.loadingState, 'revealing');
    f.advance((i + 1) * total); assert.equal(f.screen.hidden, true); assert.equal(f.timers.size, 0);
  }
  assert.equal(f.window.scrollY, 5000); assert.equal(handoffs, 0);
  assert.equal(f.document.documentElement.dataset.heroEntrance, 'skipped');
  assert.deepEqual([...storage], [['yohaku-loading-seen-v1', '1']]);
});

test('reading pages and blocked storage support manual playback without automatic loading', () => {
  for (const options of [{automatic:false}, {storageError:'read'}, {storageError:'write'}]) {
    const f = fixture(options); assert.equal(f.screen.hidden, true);
    f.button.dispatchEvent(new Event('click')); assert.equal(f.screen.hidden, false);
    f.advance(total); assert.equal(f.screen.hidden, true);
    assert.equal(f.document.documentElement.dataset.heroEntrance, undefined);
    assert.equal(f.storage.size, 0);
  }
  const deferred = fixture({automatic:false, readyState:'loading'});
  assert.equal(deferred.button.hidden, true);
  deferred.document.dispatchEvent(new Event('DOMContentLoaded'));
  assert.equal(deferred.button.hidden, false);
  deferred.button.dispatchEvent(new Event('click')); assert.equal(deferred.screen.hidden, false);
});

test('activation keys and repeated presses do not dismiss or queue a replay; Escape and scrolling dismiss it', () => {
  const f = fixture({automatic:false, scroll:5000});
  f.button.dispatchEvent(new Event('click'));
  for (const [type, key] of [['pointerdown', ''], ['touchstart', ''], ['focusin', ''], ['keydown', 'Enter'], ['keydown', ' ']]) {
    const event = Object.assign(new Event(type, {cancelable:true}), {key});
    Object.defineProperty(event, 'target', {value:f.button}); f.window.dispatchEvent(event);
    f.button.dispatchEvent(new Event('click'));
    assert.equal(f.screen.hidden, false); assert.equal(f.timers.size, 1); assert.equal(event.defaultPrevented, false);
  }
  const escape = Object.assign(new Event('keydown'), {key:'Escape'});
  Object.defineProperty(escape, 'target', {value:f.button}); f.window.dispatchEvent(escape);
  assert.equal(f.screen.hidden, true); assert.equal(f.timers.size, 0);
  f.button.dispatchEvent(new Event('click')); f.window.scrollY = 5010; f.window.dispatchEvent(new Event('scroll'));
  assert.equal(f.screen.hidden, true); assert.equal(f.timers.size, 0);
});

test('replay respects live motion, visibility, transitions, history, and permanent teardown', () => {
  const f = fixture({automatic:false, reduce:true});
  assert.equal(f.button.hidden, true); f.button.dispatchEvent(new Event('click')); assert.equal(f.screen.hidden, true);
  f.reduced.matches = false; f.reduced.dispatchEvent(new Event('change'));
  assert.equal(f.button.hidden, false); assert.equal(f.screen.hidden, true);
  for (const action of ['reduce', 'hidden', 'transition', 'history']) {
    f.button.dispatchEvent(new Event('click')); assert.equal(f.screen.hidden, false);
    if (action === 'reduce') { f.reduced.matches = true; f.reduced.dispatchEvent(new Event('change')); }
    if (action === 'hidden') { f.document.hidden = true; f.document.dispatchEvent(new Event('visibilitychange')); }
    if (action === 'transition') { f.document.documentElement.dataset.vtState = 'active'; f.window.dispatchEvent(new Event('siteviewtransitionstatechange')); }
    if (action === 'history') f.window.dispatchEvent(Object.assign(new Event('pagehide'), {persisted:true}));
    assert.equal(f.screen.hidden, true); assert.equal(f.timers.size, 0);
    if (action !== 'history') { f.button.dispatchEvent(new Event('click')); assert.equal(f.screen.hidden, true); }
    f.reduced.matches = false; f.document.hidden = false; f.document.documentElement.dataset.vtState = 'complete';
    f.window.dispatchEvent(Object.assign(new Event('pageshow'), {persisted:true}));
  }
  f.window.dispatchEvent(Object.assign(new Event('pagehide'), {persisted:false}));
  assert.equal(f.button.hidden, true); f.button.dispatchEvent(new Event('click'));
  assert.equal(f.screen.hidden, true); assert.equal(f.timers.size, 0);
});

test('the first reveal waits for completed print frames after the minimum opening duration', () => {
  const f = fixture({assetsReady:false});
  f.advance(reveal);
  assert.equal(f.screen.dataset.loadingState, 'assembling');
  assert.equal(f.screen.hidden, false);
  assert.equal(f.document.documentElement.dataset.heroEntrance, 'waiting');
  f.advance(4500); f.readyAssets();
  assert.equal(f.screen.dataset.loadingState, 'revealing');
  assert.equal(f.document.documentElement.dataset.heroEntranceStart, '4500');
  f.advance(4500 + wipe);
  assert.equal(f.screen.hidden, true);
  assert.equal(f.timers.size, 0);
});

test('a stalled image, renderer or entry module cannot hold the opening indefinitely', () => {
  const f = fixture({assetsReady:false});
  f.advance(maxWait - 1);
  assert.equal(f.screen.dataset.loadingState, 'assembling');
  f.advance(maxWait);
  assert.equal(f.screen.dataset.loadingAssets, 'timeout');
  assert.equal(f.screen.dataset.loadingState, 'revealing');
  f.advance(maxWait + wipe);
  assert.equal(f.screen.hidden, true);
  assert.equal(f.timers.size, 0);
});

test('late resource completion cannot reopen an interrupted loader or restart the Hero', () => {
  const f = fixture({assetsReady:false});
  let changes = 0;
  f.window.addEventListener('siteloadingstatechange', () => changes++);
  f.advance(reveal + 100);
  f.window.dispatchEvent(new Event('pointerdown'));
  assert.equal(changes, 1);
  f.readyAssets(); f.advance(maxWait + wipe);
  assert.equal(f.screen.hidden, true);
  assert.equal(f.screen.dataset.loadingState, 'complete');
  assert.equal(f.document.documentElement.dataset.heroEntrance, 'skipped');
  assert.equal(f.timers.size, 0);
});
