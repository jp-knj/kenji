import test from 'node:test';
import assert from 'node:assert/strict';
import { createContext } from 'node:vm';
import { loadModule } from './helpers/modules.mjs';

const emit = (target, name, props = {}) => target.dispatchEvent(Object.assign(new Event(name, { cancelable: true }), props));
async function fixture({ missing = false } = {}) {
  const words = ['つくる', '歩く', '暮らす', '考える'].map(textContent => ({ textContent, dataset: {} }));
  const status = { textContent: '' };
  const button = Object.assign(new EventTarget(), {
    disabled: true, dataset: {}, focusVisible: false,
    querySelectorAll: () => words,
    matches: () => button.focusVisible,
    contains: target => target === button,
  });
  const document = Object.assign(new EventTarget(), {
    hidden: false,
    querySelector: selector => missing ? null : selector === '[data-hero-topics]' ? button : status,
  });
  const window = new EventTarget();
  // No timer/animation APIs: interaction must work without an idle loop.
  const context = createContext({ document, window });
  const module = await loadModule(new URL('../../src/scripts/hero-topics.js', import.meta.url), context);
  const controller = module.namespace.mountHeroTopics();
  return { button, status, document, window, controller, words };
}

test('each hover selects the next theme; leaving restores the graphic', async () => {
  const f = await fixture();
  assert.equal(f.button.disabled, false);
  assert.equal(f.status.textContent, '');
  assert.equal('topicActive' in f.button.dataset, false);
  for (const expected of ['つくる', '歩く', '暮らす', '考える', 'つくる']) {
    emit(f.button, 'pointerenter', { pointerType: 'mouse' });
    assert.equal(f.status.textContent, expected);
    assert.equal(f.words.filter(word => 'selected' in word.dataset).length, 1);
    emit(f.button, 'pointerenter', { pointerType: 'mouse' });
    assert.equal(f.status.textContent, expected, 'duplicate enter should not advance');
    emit(f.button, 'pointerleave', { pointerType: 'mouse' });
    assert.equal('topicActive' in f.button.dataset, false);
  }
});

test('touch activates once per native click and outside taps restore the graphic', async () => {
  const f = await fixture();
  emit(f.button, 'pointerenter', { pointerType: 'touch' });
  emit(f.button, 'focus');
  assert.equal(f.status.textContent, '');
  assert.equal(emit(f.button, 'pointerdown', { pointerType: 'touch' }), true, 'scrolling stays native');
  emit(f.button, 'click');
  emit(f.button, 'pointerleave', { pointerType: 'touch' });
  assert.equal(f.status.textContent, 'つくる');
  emit(f.button, 'click');
  assert.equal(f.status.textContent, '歩く');
  emit(f.document, 'pointerdown');
  assert.equal('topicActive' in f.button.dataset, false);
});

test('keyboard focus reveals a theme, native activation cycles, Escape and blur reset', async () => {
  const f = await fixture();
  f.button.focusVisible = true;
  emit(f.button, 'focus');
  assert.equal(f.status.textContent, 'つくる');
  emit(f.button, 'pointerleave', { pointerType: 'mouse' });
  assert.equal(f.status.textContent, 'つくる', 'pointer exit must not interrupt keyboard focus');
  emit(f.button, 'click');
  assert.equal(f.status.textContent, '歩く');
  assert.equal(emit(f.button, 'keydown', { key: 'Escape' }), false);
  assert.equal('topicActive' in f.button.dataset, false);
  emit(f.button, 'click');
  assert.equal(f.status.textContent, '暮らす');
  emit(f.button, 'blur');
  assert.equal(f.status.textContent, '');
});

test('cancellation and backgrounding reset; BFCache retains events; destruction removes them', async () => {
  const f = await fixture();
  emit(f.button, 'click');
  emit(f.button, 'pointercancel');
  assert.equal('topicActive' in f.button.dataset, false);
  emit(f.button, 'click');
  f.document.hidden = true;
  emit(f.document, 'visibilitychange');
  assert.equal(f.status.textContent, '');
  emit(f.window, 'pagehide', { persisted: true });
  emit(f.button, 'click');
  assert.equal(f.status.textContent, '暮らす');
  emit(f.window, 'pagehide', { persisted: false });
  assert.equal(f.button.disabled, true);
  emit(f.button, 'click');
  emit(f.button, 'pointerenter', { pointerType: 'mouse' });
  assert.equal(f.status.textContent, '');
  f.controller.destroy();
});

test('pages without the Hero do not register a controller', async () => {
  assert.equal((await fixture({ missing: true })).controller, null);
});
