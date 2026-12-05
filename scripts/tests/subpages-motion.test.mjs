/** Test the reading-page controller with isolated rendering dependencies. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createContext } from 'node:vm';
import { loadModule } from './helpers/modules.mjs';

async function fixture({ reducedMotion = false, choice = 'on', articleBounds = null, scrollY = 0, progress = null } = {}) {
  const reduced = Object.assign(new EventTarget(), { matches: reducedMotion });
  const windowEvents = new EventTarget();
  const journalPreviews = [], surfaces = [];
  function controller(list, options) {
    const instance = { motion: options.motion, setMotion(enabled) { this.motion = enabled; } };
    list.push(instance);
    return instance;
  }
  const dependencies = {
    './fluid-surfaces.js': {
      mountFluidSurfaces: (_root, options) => controller(surfaces, options),
    },
    './journal-ink-preview.js': {
      mountJournalPreview: (_root, options) => controller(journalPreviews, options),
    },
    './interaction-notice.js': { readInteractionChoice: () => choice },
  };
  const context = createContext({
    window: windowEvents,
    document: {
      documentElement: { scrollHeight: 3000 },
      querySelector: selector => selector === '[data-article-progress]' ? progress
        : selector === '.article-copy' && articleBounds ? { getBoundingClientRect: () => articleBounds } : null,
      querySelectorAll: () => [],
    },
    innerHeight: 800, scrollY,
    requestAnimationFrame() { return 1; }, cancelAnimationFrame() {},
    matchMedia: () => reduced, console: { warn() {} },
    addEventListener: windowEvents.addEventListener.bind(windowEvents),
  });
  await loadModule(new URL('../../src/scripts/subpages.js', import.meta.url), context, dependencies);
  return {
    reduced, windowEvents, journalPreviews, surfaces,
    setStoredChoice(value) { choice = value; },
    assertMotion(expected) {
      assert.deepEqual(journalPreviews.map(item => item.motion), [expected]);
      assert.deepEqual(surfaces.map(item => item.motion), [expected]);
    },
  };
}

test('Journal opens directly with a single preview and the saved motion preference', async () => {
  for (const choice of [null, 'on', 'off']) {
    const reading = await fixture({ choice });
    reading.assertMotion(choice !== 'off');
  }
});

test('reading progress retains the article range and uses document progress for the archive', async () => {
  const article = { style: {} }, archive = { style: {} }, short = { style: {} };
  await fixture({ progress: article, articleBounds: { top: -100, height: 2000 } });
  assert.equal(article.style.transform, `scaleX(${340 / 1560})`);
  await fixture({ progress: archive, scrollY: 550 });
  assert.equal(archive.style.transform, 'scaleX(0.25)');
  await fixture({ progress: short, articleBounds: { top: -100, height: 200 } });
  assert.equal(short.style.transform, 'scaleX(1)');
});

test('Journal motion respects OS changes and restores preferences from history without remounting', async () => {
  const reading = await fixture({ reducedMotion: true });
  reading.assertMotion(false);
  reading.reduced.matches = false;
  reading.reduced.dispatchEvent(new Event('change'));
  reading.assertMotion(true);
  reading.windowEvents.dispatchEvent(Object.assign(new Event('siteinteractionchange'), { detail: { enabled: false } }));
  reading.assertMotion(false);
  reading.setStoredChoice('off');
  reading.windowEvents.dispatchEvent(new Event('pageshow'));
  reading.assertMotion(false);
  reading.setStoredChoice('on');
  reading.windowEvents.dispatchEvent(new Event('pageshow'));
  reading.assertMotion(true);
});
