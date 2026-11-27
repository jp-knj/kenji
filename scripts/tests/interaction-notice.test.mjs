import test from 'node:test';
import assert from 'node:assert/strict';
import {readInteractionChoice, rememberInteractionChoice, mountInteractionNotice} from '../../src/scripts/interaction-notice.js';

function fixture({choice = null, storageFails = false, modal = true} = {}) {
  class Element extends EventTarget {
    attributes = new Map();
    setAttribute(name, value) { this.attributes.set(name, value); }
    removeAttribute(name) { this.attributes.delete(name); }
    focus() { document.activeElement = this; }
  }
  const enabled = new Element(), quiet = new Element(), dialog = new Element();
  dialog.querySelector = selector => selector === '[data-interaction-enable]' ? enabled : quiet;
  let shown = 0, saved = choice;
  const classes = new Set();
  const motionEvents = [];
  globalThis.window = new EventTarget();
  window.addEventListener('siteinteractionchange', event => motionEvents.push(event.detail.enabled));
  if (modal) {
    dialog.showModal = () => { shown++; dialog.setAttribute('open', ''); enabled.focus(); };
    dialog.close = () => { dialog.removeAttribute('open'); dialog.dispatchEvent(new Event('close')); };
  }
  globalThis.document = {
    querySelector: () => dialog,
    documentElement: {classList: {add: value => classes.add(value), remove: value => classes.delete(value)}},
    activeElement: null,
  };
  globalThis.sessionStorage = {
    getItem() { if (storageFails) throw new Error('Storage blocked'); return saved; },
    setItem(_, value) { if (storageFails) throw new Error('Storage blocked'); saved = value; },
  };
  const choices = [];
  const notice = mountInteractionNotice({onChoose: value => { choices.push(value); rememberInteractionChoice(value); }});
  return {enabled, quiet, dialog, notice, choices, classes, shown, motionEvents, get saved() { return saved; }};
}

test('modal opens accessibly and enables once without a second choice from the close event', () => {
  const f = fixture(); assert.equal(f.shown, 1); assert.ok(f.classes.has('interaction-notice-open'));
  assert.equal(document.activeElement, f.enabled);
  f.enabled.dispatchEvent(new Event('click'));
  assert.deepEqual(f.choices, [true]); assert.equal(f.saved, 'on');
  assert.deepEqual(f.motionEvents, [true]);
  assert.equal(f.dialog.attributes.has('open'), false); assert.equal(f.classes.size, 0);
  f.quiet.dispatchEvent(new Event('click')); assert.deepEqual(f.choices, [true]);
});

test('quiet, Escape, native cancellation and external closing each choose a quiet visit', () => {
  for (const action of ['quiet', 'Escape', 'cancel', 'close']) {
    const f = fixture();
    const event = new Event(action === 'Escape' ? 'keydown' : action, {cancelable: true});
    if (action === 'Escape') Object.assign(event, {key: 'Escape'});
    if (action === 'quiet') f.quiet.dispatchEvent(new Event('click'));
    else f.dialog.dispatchEvent(event);
    assert.deepEqual(f.choices, [false]); assert.equal(f.saved, 'off');
    assert.deepEqual(f.motionEvents, [false]);
    assert.equal(f.classes.size, 0); assert.equal(f.dialog.attributes.has('open'), false);
    if (action === 'Escape' || action === 'cancel') assert.equal(event.defaultPrevented, true);
  }
});

test('session choices reject invalid values and blocked storage leaves the current choice usable', () => {
  for (const choice of ['on', 'off', null, 'invalid']) {
    fixture({choice}); assert.equal(readInteractionChoice(), choice === 'on' || choice === 'off' ? choice : null);
  }
  const f = fixture({storageFails: true}); assert.equal(readInteractionChoice(), null);
  assert.doesNotThrow(() => f.enabled.dispatchEvent(new Event('click')));
  assert.deepEqual(f.choices, [true]); assert.equal(f.classes.size, 0);
  assert.deepEqual(f.motionEvents, [true]);
});

test('without modal support the same buttons remain usable and Escape still dismisses', () => {
  const f = fixture({modal: false});
  assert.ok(f.dialog.attributes.has('open')); assert.equal(document.activeElement, f.enabled);
  assert.equal(f.classes.size, 0);
  const event = new Event('keydown', {cancelable: true}); Object.assign(event, {key: 'Escape'});
  f.dialog.dispatchEvent(event); assert.deepEqual(f.choices, [false]); assert.equal(f.dialog.attributes.has('open'), false);
});
