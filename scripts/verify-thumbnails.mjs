/** Browser regression checks. Run against `pnpm dev`, with Playwright available.
 * node scripts/verify-thumbnails.mjs --playwright-module /path/to/playwright
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options:{
  'playwright-module':{type:'string', default:'playwright'},
  url:{type:'string', default:'http://localhost:4321'},
  output:{type:'string', default:'/tmp/thumbnail-qa'},
  'skip-responsive':{type:'boolean', default:false},
  'crop-only':{type:'boolean', default:false},
  'scroll-only':{type:'boolean', default:false},
  'transitions-only':{type:'boolean', default:false},
  'review-only':{type:'boolean', default:false},
} });
const { chromium } = createRequire(import.meta.url)(values['playwright-module']);
const browser = await chromium.launch({ channel:'chrome', headless:true, ignoreDefaultArgs:['--disable-back-forward-cache'] });
const results = [], errors = [];
await mkdir(values.output, { recursive:true });

async function open(width, height = 1000, options = {}) {
  const context = await browser.newContext({ viewport:{width,height}, ...options });
  await context.addInitScript(() => localStorage.setItem('yohaku-loading-seen-v1', '1'));
  if (values['transitions-only']) await context.addInitScript(() => {
    window['transitionEvents'] = [];
    const record = (type, detail = {}) => window['transitionEvents'].push({
      type, at:performance.now(), path:location.pathname,
      state:document.documentElement?.dataset.vtState, ...detail,
    });
    addEventListener('siteviewtransitionstatechange', () => record('state', {...document.documentElement.dataset}));
    for (const type of ['pageswap', 'pagereveal']) addEventListener(type, event => {
      record(type, {transition:!!event.viewTransition});
      if (!event.viewTransition) return;
      event.viewTransition.ready.then(() => record(`${type}:ready`, {
        names:[...document.querySelectorAll('[style]')].filter(e => e.style.viewTransitionName).map(e => ({
          tag:e.tagName, name:e.style.viewTransitionName, text:e.textContent.slice(0,80),
        })),
      }), error => record(`${type}:failed`, {error:String(error)}));
      event.viewTransition.finished.then(() => record(`${type}:finished`), error => record(`${type}:rejected`, {error:String(error)}));
    });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror', error => errors.push(error.message));
  return { context, page };
}
async function visit(page, path = '/') {
  await page.goto(new URL(path, values.url).href, { waitUntil:'networkidle' });
  await page.evaluate(() => document.fonts.ready);
}
async function dimensions(page, selector) {
  return page.locator(selector).evaluateAll(elements => elements.filter(e => e.checkVisibility()).map(e => {
    const { x, width, height } = e.getBoundingClientRect();
    return { x, width, height, ratio:width / height };
  }));
}
function fixedRatio(boxes) {
  assert.ok(boxes.length, 'At least one visible thumbnail');
  for (const box of boxes) assert.ok(Math.abs(box.ratio - 1.25) < .001, JSON.stringify(box));
}
function equalWidth(a, b) {
  assert.ok(Math.abs(a.width - b.width) <= 1.1, `Widths differ: ${JSON.stringify({a,b})}`);
}
async function scrollTo(page, selector) {
  await page.locator(selector).first().evaluate(e => window.scrollTo({
    top:window.scrollY + e.getBoundingClientRect().top - 120, behavior:'instant',
  }));
}
async function selected(page, index) {
  const href = await page.locator('[data-ink-preview-trigger]').nth(index).getAttribute('href');
  try {
    await page.waitForFunction(href => document.querySelector('[data-journal-preview-link]')?.getAttribute('href') === href, href);
  } catch (error) {
    console.log(await page.evaluate(() => ({
      url:location.href, scrollY, state:document.documentElement.dataset.vtState,
      from:document.documentElement.dataset.vtFrom, to:document.documentElement.dataset.vtTo,
      preview:document.querySelector('[data-journal-preview-link]')?.getAttribute('href'),
      active:[...document.querySelectorAll('[data-active]')].map(e => e.getAttribute('href')),
      navigation:performance.getEntriesByType('navigation').map(e => ({type:e.type,notRestoredReasons:e.notRestoredReasons})),
    })));
    throw error;
  }
}

try {
  if (values['review-only']) {
    for (const width of [390, 936, 1440]) {
      const {context, page} = await open(width, 1000, {reducedMotion:'reduce'});
      for (const path of ['/', '/journal/', '/journal/why-yohaku/', '/journal/astro-rust/', '/journal/logo-motion/', '/journal/pujiang-life/']) {
        await visit(page, path);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Overflow on ${path} at ${width}`);
        if (path.startsWith('/journal/') && path !== '/journal/') fixedRatio(await dimensions(page, '.article-visual'));
        const label = path === '/' ? 'home' : path.replaceAll('/', '-').slice(1,-1);
        await page.screenshot({path:`${values.output}/review-${label}-${width}.png`});
        if (path === '/') {
          assert.equal(await page.locator('.hero-thought').innerText(), '余白に、\n遊びごころを。');
          const photos = await page.locator('.photo-processed img').evaluateAll(images => images.map(image => ({src:image.currentSrc, filter:getComputedStyle(image).filter})));
          assert.equal(photos.length,2);
          assert.ok(photos.every(photo => photo.filter === 'none'));
          for (const [part,selector] of [['note','.ink-hero-note'], ['works','.works-composition'], ['portrait','.about-lead-portrait'], ['station','.about-photo-station']]) {
            await scrollTo(page, selector);
            await page.waitForTimeout(350);
            await page.screenshot({path:`${values.output}/review-${part}-${width}.png`});
          }
          await page.locator('.ink-note-signoff a').click();
          await page.waitForTimeout(400);
          const journal = await page.locator('#journal').boundingBox();
          assert.ok(journal.y >= -1 && journal.y < 250, JSON.stringify(journal));
        }
        if (path === '/journal/') assert.equal(await page.locator('[data-journal-entry]').count(), 5);
        if (path === '/journal/pujiang-life/') {
          assert.equal(await page.locator('h1').innerText(), '中国、浦江での暮らし');
          assert.equal(await page.locator('.article-toc a').count(), 4);
          const photos = page.locator('.article-photo');
          assert.equal(await photos.count(), 6);
          for (let index = 0; index < await photos.count(); index++) {
            const photo = photos.nth(index);
            await photo.scrollIntoViewIfNeeded();
            await photo.locator('img').evaluate(image => image.decode());
            const image = await photo.locator('img').evaluate(image => {
              const rect = image.getBoundingClientRect();
              return {width:rect.width,height:rect.height,left:rect.left,right:rect.right,
                ratio:Number(image.getAttribute('width')) / Number(image.getAttribute('height')),
                naturalWidth:image.naturalWidth,naturalHeight:image.naturalHeight,
                src:image.currentSrc,filter:getComputedStyle(image).filter,
                fit:getComputedStyle(image).objectFit,
                columnWidth:image.closest('.article-copy').getBoundingClientRect().width};
            });
            assert.ok(Math.abs(image.width - image.columnWidth) <= 1, 'Every photograph fills the text column');
            assert.ok(Math.abs(image.height - Math.min(image.width / 2.5, 320)) <= 1, 'Keep every photograph shallow');
            assert.equal(image.fit, 'cover');
            // srcset density correction rounds natural dimensions to whole CSS pixels.
            assert.ok(Math.abs(image.naturalWidth - image.naturalHeight * image.ratio) <= 1.5, JSON.stringify(image));
            assert.ok(image.left >= 0 && image.right <= width);
            assert.ok(image.src.endsWith('.webp'));
            assert.equal(image.filter, 'none');
            await photo.screenshot({path:`${values.output}/review-pujiang-photo-${index}-${width}.png`});
          }
          await page.screenshot({path:`${values.output}/review-pujiang-full-${width}.png`,fullPage:true});
        }
        if (path === '/journal/logo-motion/') {
          for (const mode of ['always', 'still', 'touch']) {
            await page.locator(`[data-mode-button="${mode}"]`).click();
            assert.equal(await page.locator('[data-motion-demo]').getAttribute('data-mode'), mode);
            assert.equal(await page.locator('[data-mode-button][aria-pressed="true"]').count(),1);
            assert.equal(await page.locator('.motion-letter').evaluate(e=>getComputedStyle(e).animationName),'none');
          }
        }
      }
      console.log(`Content, covers, CTA, photographs and demo: ${width}px`);
      await context.close();
    }
    const {context,page} = await open(1440, 1000, {reducedMotion:'no-preference'});
    await visit(page, '/journal/logo-motion/');
    await scrollTo(page, '[data-motion-demo]');
    await page.locator('[data-mode-button="always"]').click();
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.motion-letter')).animationName !== 'none');
    await page.locator('[data-mode-button="still"]').click();
    assert.equal(await page.locator('.motion-letter').evaluate(e => getComputedStyle(e).animationName), 'none');
    await page.locator('[data-mode-button="touch"]').click();
    const field = await page.locator('[data-motion-field]').boundingBox();
    await page.mouse.move(field.x + field.width * .25, field.y + field.height * .5);
    await page.mouse.move(field.x + field.width * .75, field.y + field.height * .5, {steps:10});
    await page.waitForSelector('[data-motion-field][data-logo-hover]');
    await page.screenshot({path:`${values.output}/review-demo-1440.png`});
    console.log('Comparison demo: continuous, static and local hover modes');
    await context.close();
  }
  if (values['transitions-only'] && !values['review-only']) {
    for (const [width,height] of [[1440,900], [1440,650], [390,844]]) {
      const {context,page} = await open(width,height,{reducedMotion:'no-preference'});
      page.on('console', message => { if (/view.?transition|duplicate/i.test(message.text())) console.log(message.type(), message.text()); });
      await visit(page);
      let sequence = 0;
      async function checkNavigation(label, navigate, path) {
        await page.evaluate(() => { window['transitionEvents'] = []; });
        await navigate();
        await page.waitForURL(new URL(path, values.url).href, {waitUntil:'commit'});
        await page.waitForTimeout(1100);
        const events = await page.evaluate(() => window['transitionEvents']);
        const state = await page.evaluate(() => ({
          ...document.documentElement.dataset,
          reduced:matchMedia('(prefers-reduced-motion:reduce)').matches,
          policy:document.querySelector('#page-transition-policy')?.textContent,
        }));
        await writeFile(`${values.output}/transition-${width}-${height}-${sequence++}.json`, JSON.stringify({label,events,state},null,2));
        console.log(JSON.stringify({label,width,height,state:state.vtState,events:events.map(e => ({type:e.type,state:e.state,transition:e.transition,error:e.error,names:e.names?.map(n => n.name)}))}));
        assert.ok(events.some(e => e.type === 'pagereveal:ready'), `${label}: the incoming transition must capture its surfaces`);
        assert.ok(events.some(e => e.type === 'state' && e.state === 'active'), `${label}: the transition must animate`);
        assert.equal(state.vtState, 'complete');
      }
      await checkNavigation('Home header to Journal', () => page.locator('[data-site-header] a[href="/journal/"]').click(), '/journal/');
      await checkNavigation('Journal to Why Yohaku', () => page.locator('[data-journal-entry][href="/journal/why-yohaku/"]').click(), '/journal/why-yohaku/');
      await page.mouse.move(5,5);
      await checkNavigation('Back to Journal', () => page.goBack({waitUntil:'commit'}), '/journal/');
      await checkNavigation('Journal to logo article', () => page.locator('[data-journal-entry][href="/journal/logo-motion/"]').click(), '/journal/logo-motion/');
      await checkNavigation('Article brand to Home', () => page.locator('[data-vt-brand]').click(), '/');
      await checkNavigation('Things made to Why Yohaku', () => page.locator('.work-link[href="/journal/why-yohaku/"]').click(), '/journal/why-yohaku/');
      await page.mouse.move(5,5);
      await checkNavigation('Back to Things made', () => page.goBack({waitUntil:'commit'}), '/');
      await checkNavigation('Home to Pujiang article', () => page.locator('[data-journal-entry][href="/journal/pujiang-life/"]').click(), '/journal/pujiang-life/');
      await checkNavigation('Pujiang back to Home', () => page.goBack({waitUntil:'commit'}), '/');
      await checkNavigation('Home to Journal for Pujiang', () => page.locator('[data-site-header] a[href="/journal/"]').click(), '/journal/');
      await checkNavigation('Journal to Pujiang article', () => page.locator('[data-journal-entry][href="/journal/pujiang-life/"]').click(), '/journal/pujiang-life/');
      await checkNavigation('Pujiang back to Journal', () => page.goBack({waitUntil:'commit'}), '/journal/');
      await context.close();
    }
  }
  if (!values['review-only'] && !values['crop-only'] && !values['transitions-only']) {
    for (const [width, height] of [[1440, 900], [1440, 650], [1024, 768], [1920, 900]]) {
      const {context, page} = await open(width, height, {reducedMotion:'reduce'});
      for (const path of ['/', '/journal/']) {
        await visit(page, path);
        const frame = (await dimensions(page, '.journal-image-reveal'))[0];
        const entries = page.locator('[data-ink-preview-trigger]');
        for (let index = 0; index < await entries.count(); index++) {
          // Scroll each row under the header, including the last row. Merely
          // checking dimensions misses a shared preview that has scrolled away.
          await entries.nth(index).evaluate(e => {
            const heading = document.querySelector('[data-journal-sticky-heading]');
            const band = getComputedStyle(heading).position === 'sticky' ? heading.getBoundingClientRect().height : 0;
            const header = document.querySelector('[data-site-header]').getBoundingClientRect().height;
            window.scrollTo({top:scrollY + e.getBoundingClientRect().top - header - band - 32, behavior:'instant'});
          });
          const row = await entries.nth(index).boundingBox();
          await page.mouse.move(row.x + row.width / 2, row.y + row.height / 2);
          await selected(page, index);
          const visibility = await page.locator('.journal-image-reveal').evaluate(e => {
            const box = e.getBoundingClientRect();
            const header = document.querySelector('[data-site-header]').getBoundingClientRect();
            const top = Math.max(box.top, header.bottom), bottom = Math.min(box.bottom, innerHeight);
            const x = box.left + box.width / 2, y = (top + bottom) / 2;
            return {
              height:Math.max(0, bottom - top), fullHeight:box.height, uncovered:e.contains(document.elementFromPoint(x, y)),
              top:box.top, bottom:box.bottom, scrollY,
              stage:e.closest('.journal-preview-stage').getBoundingClientRect().toJSON(),
              heading:document.querySelector('[data-journal-sticky-heading]').getBoundingClientRect().toJSON(),
            };
          });
          // The preview enters/exits with the section; at those boundaries a
          // partial image is expected, but it must not disappear beside a row.
          if (visibility.height < 120 || !visibility.uncovered)
            await page.screenshot({path:`${values.output}/scroll-failure.png`});
          assert.ok(visibility.height >= 120 && visibility.uncovered,
            JSON.stringify({path, width, height, index, visibility}));
          assert.deepEqual((await dimensions(page, '.journal-image-reveal'))[0], frame);
        }
        if (width === 1440 && height === 650) {
          await page.screenshot({path:`${values.output}/scroll-${path === '/' ? 'home' : 'archive'}-short.png`});
          await page.setViewportSize({width,height:1200});
          await page.waitForFunction(() => document.querySelector('[data-journal-sticky-heading]').dataset.previewHeadingSticky === 'true');
          await page.setViewportSize({width,height});
          await page.waitForFunction(() => document.querySelector('[data-journal-sticky-heading]').dataset.previewHeadingSticky === 'false');
        }
        console.log(`Preview remains visible through every row: ${path} ${width}x${height}`);
      }
      await context.close();
    }
  }
  if (!values['review-only'] && !values['crop-only'] && !values['scroll-only'] && !values['transitions-only']) {
    for (const width of values['skip-responsive'] ? [] : [390, 740, 1023, 1024, 1440, 1920]) {
      const { context, page } = await open(width, 1000, { reducedMotion:'reduce' });
      await visit(page);
      const works = await dimensions(page, width < 1024 ? '.work-visual' : '.work-preview');
      const journal = await dimensions(page, width < 1024 ? '.journal-thumbnail' : '.journal-image-reveal');
      fixedRatio(works); fixedRatio(journal);
      for (const box of [...works, ...journal]) equalWidth(box, journal[0]);
      if (width < 1024) for (const box of [...works, ...journal]) assert.ok(Math.abs(box.x - journal[0].x) < 1);
      if ([390, 1440].includes(width)) {
        await scrollTo(page, '#works-section');
        await page.waitForTimeout(1400);
        await page.screenshot({ path:`${values.output}/works-${width}.png` });
        await scrollTo(page, '.journal-collection');
        await page.waitForTimeout(1400);
        await page.screenshot({ path:`${values.output}/home-journal-${width}.png` });
      }
      await visit(page, '/journal/');
      const archive = await dimensions(page, width < 1024 ? '.journal-thumbnail' : '.journal-image-reveal');
      fixedRatio(archive); equalWidth(archive[0], journal[0]);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      results.push({ width, works, journal, archive });
      console.log(`Responsive dimensions: ${width}px`);
      await context.close();
    }

    for (const reducedMotion of ['no-preference', 'reduce']) {
      const { context, page } = await open(1440, 1100, { reducedMotion });
      await visit(page);
      const before = (await dimensions(page, '.work-preview'))[0];
      for (const index of [1, 0, 1, 0]) {
        await page.locator('.work-link').nth(index).hover();
        const after = (await dimensions(page, '.work-preview'))[0];
        assert.deepEqual(after, before);
      }
      await scrollTo(page, '.journal-collection');
      const frame = (await dimensions(page, '.journal-image-reveal'))[0];
      for (const index of [3, 1, 0, 2, 3]) {
        console.log(`Selecting Journal row ${index}, ${reducedMotion}`);
        await page.locator('[data-ink-preview-trigger]').nth(index).hover();
        await selected(page, index);
        assert.deepEqual((await dimensions(page, '.journal-image-reveal'))[0], frame);
      }
      await page.mouse.move(10, 10);
      await page.keyboard.press('Tab');
      await page.locator('[data-ink-preview-trigger]').nth(3).focus();
      await selected(page, 3);
      assert.deepEqual((await dimensions(page, '.journal-image-reveal'))[0], frame);
      await page.keyboard.press('Enter');
      await page.waitForURL('**/journal/pujiang-life/');
      fixedRatio(await dimensions(page, '.article-visual'));
      await page.goBack({ waitUntil:'commit' });
      await selected(page, 3);
      assert.deepEqual((await dimensions(page, '.journal-image-reveal'))[0], frame);

      await visit(page, '/journal/');
      const photo = page.locator('[data-ink-preview-trigger][href="/journal/logo-motion/"]');
      await photo.focus();
      await page.mouse.move(10, 10);
      await page.keyboard.press('Enter');
      await page.waitForURL('**/journal/logo-motion/');
      const cover = (await dimensions(page, '.article-visual'))[0];
      assert.ok(Math.abs(cover.ratio - 5 / 4) < .001);
      await page.goBack({ waitUntil:'commit' });
      fixedRatio(await dimensions(page, '.journal-image-reveal'));
      console.log(`Hover, keyboard, article covers and history: ${reducedMotion}`);
      await context.close();
    }

    // Shared previews keep following; short screens release the heading first.
    const { context, page } = await open(1440, 1200);
    await visit(page, '/journal/');
    const tall = (await dimensions(page, '.journal-image-reveal'))[0];
    assert.equal(await page.locator('.journal-preview-stage').getAttribute('data-preview-sticky'), 'true');
    await page.setViewportSize({width:1440,height:650});
    await page.waitForFunction(() => document.querySelector('[data-journal-sticky-heading]').dataset.previewHeadingSticky === 'false');
    assert.equal(await page.locator('.journal-preview-stage').getAttribute('data-preview-sticky'), 'true');
    assert.deepEqual((await dimensions(page, '.journal-image-reveal'))[0], tall);
    await scrollTo(page, '.journal-collection');
    await page.screenshot({path:`${values.output}/short-screen.png`});
    await visit(page);
    const shortWork = (await dimensions(page, '.work-preview'))[0];
    await page.setViewportSize({width:1440,height:500});
    await page.waitForFunction(() => document.querySelector('.work-preview').dataset.previewSticky === 'false');
    assert.deepEqual((await dimensions(page, '.work-preview'))[0], shortWork);
    console.log('Short screens preserve full-size images and keep the shared preview visible');
    await context.close();

    for (const width of [390, 1440]) {
      for (const javaScriptEnabled of [true, false]) {
        const { context, page } = await open(width, 1000, { javaScriptEnabled, hasTouch:true, isMobile:width < 1024 });
        await visit(page);
        fixedRatio(await dimensions(page, '.work-visual'));
        fixedRatio(await dimensions(page, width < 1024 ? '.journal-thumbnail' : '.journal-image-reveal'));
        if (javaScriptEnabled && width < 1024) {
          await page.locator('.journal-entry-link[href="/journal/logo-motion/"]').tap();
          await page.waitForURL('**/journal/logo-motion/');
          await page.goBack({ waitUntil:'commit' });
          fixedRatio(await dimensions(page, '.journal-thumbnail'));
        }
        await visit(page, '/journal/');
        fixedRatio(await dimensions(page, width < 1024 ? '.journal-thumbnail' : '.journal-image-reveal'));
        console.log(`Touch/native fallback: ${width}px, JavaScript ${javaScriptEnabled}`);
        await context.close();
      }
    }

    // Hold every photograph while checking that unloaded frames already have 5:4 dimensions.
    const delayed = await open(1440);
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    await delayed.page.route(/\.(webp|svg)(\?|$)/, async route => { await gate; await route.continue(); });
    await delayed.page.goto(new URL('/journal/', values.url).href, {waitUntil:'domcontentloaded'});
    const unloaded = (await dimensions(delayed.page, '.journal-image-reveal'))[0];
    fixedRatio([unloaded]);
    await delayed.page.locator('[data-ink-preview-trigger]').last().hover();
    await delayed.page.locator('[data-ink-preview-trigger]').nth(1).hover();
    release();
    await delayed.page.waitForLoadState('networkidle');
    await selected(delayed.page, 1);
    assert.deepEqual((await dimensions(delayed.page, '.journal-image-reveal'))[0], unloaded);
    console.log('Delayed images and rapid selection retain the same frame');
    await delayed.context.close();
  }

  if (!values['review-only'] && !values['scroll-only'] && !values['transitions-only']) {
    // Compare low-frequency image content so stipple density and WebP encoding
    // cannot hide a different crop between the initial poster and the live print.
    const crop = await open(1440, 1100, {reducedMotion:'reduce'});
    await visit(crop.page);
    await scrollTo(crop.page, '.journal-collection');
    await crop.page.keyboard.press('Tab');
    for (let index = 0; index < await crop.page.locator('[data-ink-preview-trigger]').count(); index++) {
      await crop.page.locator('[data-ink-preview-trigger]').nth(index).focus();
      await selected(crop.page, index);
      await crop.page.waitForFunction(() => document.querySelector('.journal-image-reveal [data-print-ready="true"] .shared-print-layer'));
      await crop.page.waitForTimeout(700);
      const difference = await crop.page.evaluate(async () => {
        const image = document.querySelector('[data-journal-preview-image]');
        await image.decode();
        const live = image.closest('[data-shared-print]').querySelector('.shared-print-layer');
        function pixels(source) {
          const canvas = document.createElement('canvas');
          canvas.width = 40; canvas.height = 32;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#f6f3ea'; ctx.fillRect(0, 0, 40, 32);
          ctx.imageSmoothingQuality = 'high'; ctx.drawImage(source, 0, 0, 40, 32);
          return ctx.getImageData(0, 0, 40, 32).data;
        }
        const a = pixels(image), b = pixels(live);
        let difference = 0, sumA = 0, sumB = 0, sumAB = 0, sumAA = 0, sumBB = 0;
        const n = 40 * 32 * 3;
        for (let i = 0; i < a.length; i++) if (i % 4 !== 3) {
          difference += Math.abs(a[i] - b[i]);
          sumA += a[i]; sumB += b[i]; sumAB += a[i] * b[i]; sumAA += a[i] * a[i]; sumBB += b[i] * b[i];
        }
        const correlation = (n * sumAB - sumA * sumB) / Math.sqrt((n * sumAA - sumA ** 2) * (n * sumBB - sumB ** 2));
        return { source:image.getAttribute('src'), meanDifference:difference / n, correlation };
      });
      // Print density varies with viewport size and DPR; the image content should
      // remain strongly correlated even though individual dots are not identical.
      assert.ok(difference.correlation > .9 && difference.meanDifference < 20, JSON.stringify(difference));
      console.log('Poster/live crop:', difference);
    }
    await crop.context.close();
  }
  assert.deepEqual(errors, []);
  if (results.length) await writeFile(`${values.output}/results.json`, JSON.stringify(results, null, 2));
  console.log('All thumbnail browser checks passed');
} finally { await browser.close(); }
