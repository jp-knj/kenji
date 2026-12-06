import test from 'node:test';
import assert from 'node:assert/strict';
import { createContext } from 'node:vm';
import { loadModule } from './helpers/modules.mjs';

async function fixture({ reducedMotion = false, failedLiquid = false, failedWorks = false, nullLiquid = false, choice = null } = {}) {
  const progress = { style: {} };
  const reduced = Object.assign(new EventTarget(), { matches: reducedMotion });
  const createdElements = [];
  const liquid = { motion: undefined, setMotion(value) { this.motion = value; } };
  const journal = { motion: undefined, setMotion(value) { this.motion = value; } };
  const journalRoot = {};
  const worksRoot = {}, works = { motion: undefined, setMotion(value) { this.motion = value; } };
  const dependencies = {
    './shared-print.js': { mountSharedPrint: () => ({ setMotion() {}, setPaused() {} }) },
    './fluid-surfaces.js': { mountFluidSurfaces: () => ({ setMotion() {} }) },
    './works-water-motion.js': { mountWorksWaterMotion(root, options) {
      assert.equal(root, worksRoot);
      if (failedWorks) throw new Error('Motion unavailable');
      works.motion = options.motion;
      return works;
    } },
    './journal-ink-preview.js': { mountJournalPreview(root, options) {
      assert.equal(root, journalRoot);
      journal.motion = options.motion;
      return journal;
    } },
    './page-liquid.js': { mountPageLiquid(_root, options) {
      if (failedLiquid) throw new Error('GPU unavailable');
      if (nullLiquid) return null;
      liquid.motion = options.motion;
      return liquid;
    } },

  };
  const events = new EventTarget();
  const document = {
    body: {}, documentElement: { scrollHeight: 3000 },
    createElement(tag) { createdElements.push(tag); return {}; },
    querySelector: selector => ({ '.reading-progress': progress, '[data-journal-preview]': journalRoot,
      '#works-section [data-floating-collection]': worksRoot })[selector] ?? null,
  };
  const context = createContext({ document, window: events, cancelAnimationFrame() {}, matchMedia: () => reduced,
    sessionStorage: { getItem: () => choice },
    console: { warn() {} }, innerHeight: 1000, scrollY: 500,
    requestAnimationFrame: callback => { callback(); return 1; },
    addEventListener: events.addEventListener.bind(events),
  });
  await loadModule(new URL('../../src/scripts/ink-app.js', import.meta.url), context, dependencies);
  return { progress, createdElements, liquid, journal, works, reduced, events };
}

test('one liquid renderer starts alongside moving work cards with intact printed artwork', async () => {
  const f = await fixture();
  assert.equal(f.liquid.motion, true);
  assert.equal(f.journal.motion, true);
  assert.equal(f.works.motion, true);
  assert.deepEqual(f.createdElements, []);
  assert.equal(f.progress.style.width, '25%');
});

test('OS reduced motion starts the liquid still and updates it without playback UI', async () => {
  const f = await fixture({ reducedMotion: true });
  assert.equal(f.liquid.motion, false);
  assert.equal(f.journal.motion, false);
  assert.equal(f.works.motion, false);
  f.reduced.matches = false;
  f.reduced.dispatchEvent(new Event('change'));
  assert.equal(f.liquid.motion, true);
  assert.equal(f.journal.motion, true);
  assert.equal(f.works.motion, true);
  f.reduced.matches = true;
  f.reduced.dispatchEvent(new Event('change'));
  assert.equal(f.liquid.motion, false);
  assert.equal(f.journal.motion, false);
  assert.equal(f.works.motion, false);
});

test('retired stored preferences cannot leave Home paused without a settings panel', async () => {
  const f = await fixture({ choice: 'off' });
  assert.equal(f.liquid.motion, true);
  assert.equal(f.journal.motion, true);
  assert.equal(f.works.motion, true);
  f.reduced.matches = true;
  f.events.dispatchEvent(new Event('pageshow'));
  assert.equal(f.liquid.motion, false);
  assert.equal(f.journal.motion, false);
  assert.equal(f.works.motion, false);
});

for (const failure of ['failedLiquid', 'nullLiquid']) test(`${failure} creates no replacement canvas and preserves other effects`, async () => {
  const f = await fixture({ [failure]: true });
  assert.deepEqual(f.createdElements, []);
  assert.equal(f.progress.style.width, '25%');
  assert.equal(f.journal.motion, true);
  assert.equal(f.works.motion, true);
  f.reduced.matches = true;
  f.reduced.dispatchEvent(new Event('change'));
  assert.equal(f.journal.motion, false);
  assert.equal(f.works.motion, false);
  assert.deepEqual(f.createdElements, []);
});

test('work motion failure preserves independent effects and progress', async () => {
  const f = await fixture({ failedWorks: true });
  assert.equal(f.journal.motion, true);
  assert.equal(f.progress.style.width, '25%');
});

test('motion preference listener survives BFCache but is removed after navigation', async () => {
  const f = await fixture();
  f.events.dispatchEvent(Object.assign(new Event('pagehide'), { persisted: true }));
  f.reduced.matches = true;
  f.reduced.dispatchEvent(new Event('change'));
  assert.equal(f.liquid.motion, false);
  f.events.dispatchEvent(Object.assign(new Event('pagehide'), { persisted: false }));
  f.reduced.matches = false;
  f.reduced.dispatchEvent(new Event('change'));
  assert.equal(f.liquid.motion, false);
});
