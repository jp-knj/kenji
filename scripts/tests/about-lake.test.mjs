import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, SourceTextModule } from 'node:vm';

async function fixture({ motion = true } = {}) {
  const scene = { dataset: {} };
  const button = Object.assign(new EventTarget(), {
    attributes: {}, hidden: true,
    setAttribute(name, value) { this.attributes[name] = value; },
  });
  const root = { querySelector: selector => selector === '[data-lake-scene]' ? scene : button };
  const document = Object.assign(new EventTarget(), { hidden: false });
  const window = new EventTarget();
  let observe, disconnected = false;
  class IntersectionObserver {
    constructor(callback) { observe = callback; }
    observe(target) { assert.equal(target, root); }
    disconnect() { disconnected = true; }
  }
  const context = createContext({ document, window, IntersectionObserver });
  const module = new SourceTextModule(readFileSync(new URL('../../src/scripts/about-lake.js', import.meta.url), 'utf8'), { context });
  await module.link(() => {}); await module.evaluate();
  const instance = module.namespace.mountAboutLake(root, { motion });
  return {
    scene, button, document, window, instance,
    visible(value) { observe([{ target: root, isIntersecting: value }]); },
    get disconnected() { return disconnected; },
  };
}

test('lake moves only on screen and the native pause button retains the visitor choice', async () => {
  const f = await fixture();
  assert.equal(f.scene.dataset.lakePlaying, 'false');
  assert.equal(f.button.hidden, false);
  f.visible(true);
  assert.equal(f.scene.dataset.lakePlaying, 'true');
  f.document.hidden = true; f.document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(f.scene.dataset.lakePlaying, 'false');
  f.document.hidden = false; f.document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(f.scene.dataset.lakePlaying, 'true');
  f.button.dispatchEvent(new Event('click'));
  assert.equal(f.button.attributes['aria-pressed'], 'true');
  assert.equal(f.button.textContent, '動きを再開');
  f.visible(false); f.visible(true);
  assert.equal(f.scene.dataset.lakePlaying, 'false');
  f.button.dispatchEvent(new Event('click'));
  assert.equal(f.scene.dataset.lakePlaying, 'true');
  f.visible(false);
  assert.equal(f.scene.dataset.lakePlaying, 'false');
});

test('reduced motion stops playback and preference changes do not discard a manual pause', async () => {
  const f = await fixture({ motion: false });
  f.visible(true);
  assert.equal(f.scene.dataset.lakePlaying, 'false');
  assert.equal(f.button.hidden, true);
  f.instance.setMotion(true);
  assert.equal(f.scene.dataset.lakePlaying, 'true');
  f.button.dispatchEvent(new Event('click'));
  f.instance.setMotion(false); f.instance.setMotion(true);
  assert.equal(f.button.hidden, false);
  assert.equal(f.scene.dataset.lakePlaying, 'false');
  assert.equal(f.button.attributes['aria-label'], '水面の動きを再開');
});

test('BFCache restores playback while navigation disposal disconnects listeners and the observer', async () => {
  const f = await fixture(); f.visible(true);
  f.window.dispatchEvent(Object.assign(new Event('pagehide'), { persisted: true }));
  assert.equal(f.scene.dataset.lakePlaying, 'false');
  f.window.dispatchEvent(new Event('pageshow'));
  assert.equal(f.scene.dataset.lakePlaying, 'true');
  f.window.dispatchEvent(Object.assign(new Event('pagehide'), { persisted: false }));
  assert.equal(f.disconnected, true);
  assert.equal(f.button.hidden, true);
  f.button.dispatchEvent(new Event('click'));
  f.window.dispatchEvent(new Event('pageshow'));
  f.visible(true); f.instance.setMotion(true);
  assert.equal(f.scene.dataset.lakePlaying, 'false');
  assert.equal(f.button.attributes['aria-pressed'], 'false');
});
