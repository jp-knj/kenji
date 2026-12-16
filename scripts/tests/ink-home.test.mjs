import test from 'node:test';
import assert from 'node:assert/strict';
import { createContext } from 'node:vm';
import { loadModule } from './helpers/modules.mjs';

async function fixture({ reducedMotion = false, failedPrint = false, nullPrint = false, failedPreview = false, choice = null } = {}) {
  const reduced = Object.assign(new EventTarget(), { matches: reducedMotion });
  const createdElements = [];
  const print = { motion: undefined, setMotion(value) { this.motion = value; } };
  const journal = { motion: undefined, setMotion(value) { this.motion = value; } };
  const journalRoot = {};
  const images = [{}, {}, {}], mountedImages = [];
  const dependencies = {
    './shared-print.js': { mountSharedPrint(_root, options) { if (failedPrint) throw new Error('GPU unavailable'); if (nullPrint) return null; print.motion = options.motion; return print; } },
    './editorial-motion.js': { mountEditorialMotion() {} },
    './logo-hover.js': { mountLogoHover() {}, mountImageHover(image) { mountedImages.push(image); } },
    './journal-ink-preview.js': { mountJournalPreview(root, options) {
      assert.equal(root, journalRoot);
      if (failedPreview) throw new Error('Preview unavailable');
      journal.motion = options.motion;
      return journal;
    } },
  };
  const events = new EventTarget();
  const document = {
    body: {}, documentElement: { scrollHeight: 3000 },
    createElement(tag) { createdElements.push(tag); return {}; },
    querySelector: selector => selector === '[data-journal-preview]' ? journalRoot : null,
    querySelectorAll: selector => selector === '[data-image-hover]:not(.work-art)' ? images : [],
  };
  const context = createContext({ document, window: events, cancelAnimationFrame() {}, matchMedia: () => reduced,
    sessionStorage: { getItem: () => choice },
    console: { warn() {} }, innerHeight: 1000, scrollY: 500,
    requestAnimationFrame: callback => { callback(); return 1; },
    addEventListener: events.addEventListener.bind(events),
  });
  await loadModule(new URL('../../src/scripts/ink-app.js', import.meta.url), context, dependencies);
  return { createdElements, print, journal, reduced, events, images, mountedImages };
}

test('content prints mount without a continuous background renderer', async () => {
  const f = await fixture();
  assert.equal(f.print.motion, true);
  assert.equal(f.journal.motion, true);
  assert.deepEqual(f.createdElements, []);
  assert.deepEqual(f.mountedImages, f.images);
});

test('OS reduced motion updates print motion', async () => {
  const f = await fixture({ reducedMotion: true });
  assert.equal(f.print.motion, false);
  assert.equal(f.journal.motion, false);
  f.reduced.matches = false;
  f.reduced.dispatchEvent(new Event('change'));
  assert.equal(f.print.motion, true);
  assert.equal(f.journal.motion, true);
  f.reduced.matches = true;
  f.reduced.dispatchEvent(new Event('change'));
  assert.equal(f.print.motion, false);
  assert.equal(f.journal.motion, false);
});

test('retired stored preferences cannot leave Home paused without a settings panel', async () => {
  const f = await fixture({ choice: 'off' });
  assert.equal(f.print.motion, true);
  assert.equal(f.journal.motion, true);
  f.reduced.matches = true;
  f.events.dispatchEvent(new Event('pageshow'));
  assert.equal(f.print.motion, false);
  assert.equal(f.journal.motion, false);
});

for (const failure of ['failedPrint', 'nullPrint']) test(`${failure} creates no replacement canvas and preserves other effects`, async () => {
  const f = await fixture({ [failure]: true });
  assert.deepEqual(f.createdElements, []);
  assert.equal(f.journal.motion, true);
  f.reduced.matches = true;
  f.reduced.dispatchEvent(new Event('change'));
  assert.equal(f.journal.motion, false);
  assert.deepEqual(f.createdElements, []);
});

test('motion preference listener survives BFCache but is removed after navigation', async () => {
  const f = await fixture();
  f.events.dispatchEvent(Object.assign(new Event('pagehide'), { persisted: true }));
  f.reduced.matches = true;
  f.reduced.dispatchEvent(new Event('change'));
  assert.equal(f.print.motion, false);
  f.events.dispatchEvent(Object.assign(new Event('pagehide'), { persisted: false }));
  f.reduced.matches = false;
  f.reduced.dispatchEvent(new Event('change'));
  assert.equal(f.print.motion, false);
});

test('a failed preview preserves prints, image interactions and motion preference updates', async () => {
  const f = await fixture({ failedPreview: true });
  assert.equal(f.print.motion, true);
  assert.deepEqual(f.mountedImages, f.images);
  f.reduced.matches = true;
  f.reduced.dispatchEvent(new Event('change'));
  assert.equal(f.print.motion, false);
});
