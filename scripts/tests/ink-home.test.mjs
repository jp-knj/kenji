import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, SourceTextModule, SyntheticModule } from 'node:vm';

async function fixture({ reducedMotion = false, failedLiquid = false, failedPrint = false,
  failedInk, unavailableInk, failedWork, failedJournal = false } = {}) {
  const progress = { style: {} };
  const reduced = Object.assign(new EventTarget(), { matches: reducedMotion });
  const hero = { dataset: { inkVariant: 'hero', inkDepth: 'hero' } };
  const about = ['masthead', 'orange', 'ochre'].map(inkDepth => ({ dataset: { inkDepth } }));
  const depthRoots = [hero, ...about];
  const workRoots = [{ name: 'water-field' }, { name: 'diagnostics' }];
  const legacyRoots = [{ dataset: {} }, { dataset: { inkVariant: 'art' } }];
  const print = [], inkDepths = [], inkAttempts = [], workFloats = [];
  const liquid = { motion: undefined, setMotion(value) { this.motion = value; } };
  const journal = { motion: undefined, setMotion(value) { this.motion = value; } };
  const journalRoot = {}, galleryRoot = {}, body = {};
  const dependencies = {
    './ink-depth.js': { mountInkDepth(root, options) {
      inkAttempts.push(root);
      if (root.dataset.inkDepth === failedInk) throw new Error('Ink shader unavailable');
      if (root.dataset.inkDepth === unavailableInk) return null;
      const depth = { root, motion: options.motion, setMotion(value) { this.motion = value; }, destroy() {} };
      inkDepths.push(depth);
      return depth;
    } },
    './work-float.js': { mountWorkFloat(root, options) {
      if (root.name === failedWork) throw new Error('Work motion unavailable');
      const floating = { root, motion: options.motion, setMotion(value) { this.motion = value; } };
      workFloats.push(floating);
      return floating;
    } },
    './works-gallery.js': { mountWorksGallery(root) { assert.equal(root, galleryRoot); return null; } },
    './journal-ink-preview.js': { mountJournalPreview(root, options) {
      assert.equal(root, journalRoot);
      if (failedJournal) throw new Error('Journal preview unavailable');
      journal.motion = options.motion;
      return journal;
    } },
    './page-liquid.js': { mountPageLiquid(root, options) {
      assert.equal(root, body);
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
  const selectorRoots = new Map([
    ['[data-ink-depth]', depthRoots],
    ['[data-work-visual]', workRoots],
    ['[data-work-visual], [data-about-cloth]', [...workRoots, ...about]],
    ['[data-ink-field]', [hero, ...legacyRoots]],
    ['[data-ink-field]:not([data-ink-depth])', legacyRoots],
  ]);
  const document = {
    body, documentElement: { scrollHeight: 3000 },
    querySelectorAll(selector) {
      assert.ok(selectorRoots.has(selector), `Unexpected surface selector: ${selector}`);
      return selectorRoots.get(selector);
    },
    querySelector: selector => selector === '.reading-progress' ? progress
      : selector === '[data-journal-preview]' ? journalRoot
      : selector === '[data-works-gallery]' ? galleryRoot : null,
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
  return { progress, print, liquid, journal, reduced, workFloats, inkDepths, inkAttempts, depthRoots, workRoots, legacyRoots };
}

test('Hero and About share Ink Depth while only work cards float as a whole', async () => {
  const f = await fixture();
  assert.deepEqual(f.inkDepths.map(surface => surface.root), f.depthRoots);
  assert.deepEqual(f.workFloats.map(surface => surface.root), f.workRoots);
  assert.deepEqual(f.print.map(surface => surface.root), f.legacyRoots, 'the Hero must not receive the old folded print fallback');
  assert.equal(f.liquid.motion, true);
  assert.equal(f.journal.motion, true);
  assert.ok([...f.inkDepths, ...f.workFloats].every(surface => surface.motion));
  assert.equal(f.progress.style.width, '25%');
});

test('OS reduced motion starts every surface still and updates each independent renderer', async () => {
  const f = await fixture({ reducedMotion: true });
  const surfaces = [f.liquid, f.journal, ...f.inkDepths, ...f.workFloats];
  assert.ok(surfaces.every(surface => surface.motion === false));
  f.reduced.matches = false;
  f.reduced.dispatchEvent(new Event('change'));
  assert.ok(surfaces.every(surface => surface.motion === true));
  f.reduced.matches = true;
  f.reduced.dispatchEvent(new Event('change'));
  assert.ok(surfaces.every(surface => surface.motion === false));
});

test('a failed or unsupported Ink Depth surface does not prevent the other sections from mounting', async () => {
  const f = await fixture({ failedInk: 'hero', unavailableInk: 'orange' });
  assert.deepEqual(f.inkAttempts, f.depthRoots, 'mounting continues after a renderer throws');
  assert.deepEqual(f.inkDepths.map(surface => surface.root.dataset.inkDepth), ['masthead', 'ochre']);
  assert.deepEqual(f.workFloats.map(surface => surface.root), f.workRoots);
  assert.deepEqual(f.print.map(surface => surface.root), f.legacyRoots);
  assert.equal(f.liquid.motion, true);
  assert.equal(f.journal.motion, true);
  assert.equal(f.progress.style.width, '25%');
  f.reduced.matches = true;
  f.reduced.dispatchEvent(new Event('change'));
  assert.ok(f.inkDepths.every(surface => surface.motion === false), 'surviving renderers still receive preference changes');
});

test('independent legacy failures preserve Ink Depth, remaining works, and reading progress', async () => {
  const f = await fixture({ failedLiquid: true, failedPrint: true, failedWork: 'water-field', failedJournal: true });
  assert.deepEqual(f.inkDepths.map(surface => surface.root), f.depthRoots);
  assert.deepEqual(f.workFloats.map(surface => surface.root), [f.workRoots[1]]);
  assert.equal(f.progress.style.width, '25%');
  f.reduced.matches = true;
  f.reduced.dispatchEvent(new Event('change'));
  assert.ok([...f.inkDepths, ...f.workFloats].every(surface => surface.motion === false));
});
