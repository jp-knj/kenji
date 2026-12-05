import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, SourceTextModule, SyntheticModule } from 'node:vm';

async function fixture({ reducedMotion = false, failedLiquid = false, failedPrint = false, failedWorks = false } = {}) {
  const progress = { style: {} };
  const reduced = Object.assign(new EventTarget(), { matches: reducedMotion });
  const roots = [{ dataset: {} }, { dataset: { inkVariant: 'art' } }];
  const print = [], liquid = { motion: undefined, setMotion(value) { this.motion = value; } };
  const journal = { motion: undefined, setMotion(value) { this.motion = value; } };
  const journalRoot = {};
  const worksRoot = {}, works = { motion: undefined, setMotion(value) { this.motion = value; } };
  const dependencies = {
    './about-lake.js': { mountAboutLake: () => ({ setMotion() {} }) },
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
      liquid.motion = options.motion;
      return liquid;
    } },
    './ink-print-fallback.js': { mountInkPrintFallback(root, options) {
      if (failedPrint) throw new Error('Canvas unavailable');
      print.push({ root, ...options });
    } },
  };
  const events = new EventTarget();
  const document = {
    body: {}, documentElement: { scrollHeight: 3000 },
    querySelectorAll: () => roots,
    querySelector: selector => ({ '.reading-progress': progress, '[data-journal-preview]': journalRoot,
      '#works [data-floating-collection]': worksRoot })[selector] ?? null,
  };
  const context = createContext({ document, matchMedia: () => reduced,
    console: { warn() {} }, innerHeight: 1000, scrollY: 500,
    requestAnimationFrame: callback => { callback(); return 1; },
    addEventListener: events.addEventListener.bind(events),
  });
  const module = new SourceTextModule(readFileSync(new URL('../../src/scripts/ink-app.js', import.meta.url), 'utf8'), { context });
  await module.link(specifier => new SyntheticModule(Object.keys(dependencies[specifier]), function () {
    for (const [key, value] of Object.entries(dependencies[specifier])) this.setExport(key, value);
  }, { context }));
  await module.evaluate();
  return { progress, print, liquid, journal, works, reduced };
}

test('one liquid renderer starts alongside moving work cards with intact printed artwork', async () => {
  const f = await fixture();
  assert.equal(f.liquid.motion, true);
  assert.equal(f.journal.motion, true);
  assert.equal(f.works.motion, true);
  assert.deepEqual(f.print.map(item => item.variant), ['hero', 'art']);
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

test('GPU and canvas failures preserve independent static content and progress', async () => {
  const partial = await fixture({ failedLiquid: true });
  assert.equal(partial.print.length, 2);
  const unavailable = await fixture({ failedLiquid: true, failedPrint: true });
  assert.equal(unavailable.progress.style.width, '25%');
  unavailable.reduced.dispatchEvent(new Event('change'));
  const failedWorks = await fixture({ failedWorks: true });
  assert.equal(failedWorks.journal.motion, true);
  assert.equal(failedWorks.progress.style.width, '25%');
});
