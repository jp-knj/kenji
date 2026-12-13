/** Test the reading-page controller with isolated rendering dependencies. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createContext } from 'node:vm';
import { loadModule } from './helpers/modules.mjs';

async function fixture({ reducedMotion = false, choice = 'on', articleBounds = null, scrollY = 0, progress = null, failedPrint = false, archive = false } = {}) {
  const reduced = Object.assign(new EventTarget(), { matches: reducedMotion });
  const windowEvents = new EventTarget();
  const journalPreviews = [], surfaces = [], prints = [];
  const main = {}, images = [{}, {}], mountedImages = [], mountedType = [];
  function controller(list, options) {
    const instance = { motion: options.motion, setMotion(enabled) { this.motion = enabled; } };
    list.push(instance);
    return instance;
  }
  const dependencies = {
    './type-motion.js': { mountTypeMotion: root => mountedType.push(root) },
    './logo-hover.js': { mountImageHover: image => mountedImages.push(image) },
    './shared-print.js': {
      mountSharedPrint: (_root, options) => {
        if (failedPrint) throw new Error('Print unavailable');
        return controller(prints, options);
      },
    },
    './fluid-surfaces.js': {
      mountFluidSurfaces: (_root, options) => controller(surfaces, options),
    },
    './journal-ink-preview.js': {
      mountJournalPreview: (_root, options) => controller(journalPreviews, options),
    },
  };
  const context = createContext({
    window: windowEvents,
    sessionStorage: { getItem: () => choice },
    document: {
      body: { classList: { contains: name => archive && name === 'journal-list-page' } },
      documentElement: { scrollHeight: 3000 },
      querySelector: selector => selector === '[data-article-progress]' ? progress
        : selector === 'main' ? main
        : selector === '.article-copy' && articleBounds ? { getBoundingClientRect: () => articleBounds } : null,
      querySelectorAll: selector => selector === '[data-image-hover]' ? images : [],
    },
    innerHeight: 800, scrollY,
    requestAnimationFrame() { return 1; }, cancelAnimationFrame() {},
    matchMedia: () => reduced, console: { warn() {} },
    addEventListener: windowEvents.addEventListener.bind(windowEvents),
  });
  await loadModule(new URL('../../src/scripts/subpages.js', import.meta.url), context, dependencies);
  return {
    reduced, windowEvents, journalPreviews, surfaces, prints, main, images, mountedImages, mountedType,
    assertMotion(expected) {
      assert.deepEqual(journalPreviews.map(item => item.motion), [expected]);
      assert.deepEqual(surfaces.map(item => item.motion), []);
      assert.deepEqual(prints.map(item => item.motion), failedPrint ? [] : [expected]);
    },
  };
}

test('reading pages open with a single preview regardless of the retired stored preference', async () => {
  for (const choice of [null, 'on', 'off']) {
    const reading = await fixture({ choice });
    reading.assertMotion(true);
    assert.deepEqual(reading.mountedType, [reading.main]);
    assert.deepEqual(reading.mountedImages, reading.images);
  }
});

test('the archive shares home image and type motion without mounting the fluid controller', async () => {
  for (const failedPrint of [false, true]) {
    const archive = await fixture({ archive: true, reducedMotion: true, failedPrint });
    assert.deepEqual(archive.mountedType, [archive.main]);
    assert.deepEqual(archive.mountedImages, archive.images);
    archive.assertMotion(false);
    archive.reduced.matches = false;
    archive.reduced.dispatchEvent(new Event('change'));
    archive.assertMotion(true);
    archive.reduced.matches = true;
    archive.windowEvents.dispatchEvent(new Event('pageshow'));
    archive.assertMotion(false);
    assert.equal(archive.mountedType.length, 1);
    assert.equal(archive.mountedImages.length, 2);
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

test('Journal motion respects OS changes and refreshes that preference from history without remounting', async () => {
  const reading = await fixture({ reducedMotion: true });
  reading.assertMotion(false);
  reading.reduced.matches = false;
  reading.reduced.dispatchEvent(new Event('change'));
  reading.assertMotion(true);
  reading.reduced.matches = true;
  reading.windowEvents.dispatchEvent(new Event('pageshow'));
  reading.assertMotion(false);
  reading.reduced.matches = false;
  reading.windowEvents.dispatchEvent(new Event('pageshow'));
  reading.assertMotion(true);
});

test('a failed print renderer preserves the Journal preview, progress, and OS motion updates', async () => {
  const progress = { style: {} };
  const reading = await fixture({ failedPrint: true, progress, scrollY: 550 });
  reading.assertMotion(true);
  assert.equal(progress.style.transform, 'scaleX(0.25)');
  reading.reduced.matches = true;
  reading.reduced.dispatchEvent(new Event('change'));
  reading.assertMotion(false);
});
