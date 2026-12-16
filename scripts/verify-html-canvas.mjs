// Run against `pnpm dev`, passing --playwright-module /path/to/playwright/package.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
const args = process.argv.slice(2);
const option = (name, fallback) => args.includes(name) ? args[args.indexOf(name) + 1] : fallback;
const { chromium } = createRequire(import.meta.url)(option('--playwright-module', 'playwright'));
const origin = option('--origin', 'http://127.0.0.1:4321');
const output = option('--output', '/private/tmp/yohaku-html-canvas-qa');
await mkdir(output, {recursive:true});
const browser = await chromium.launch({channel:'chrome', headless:true});
const errors = [];
async function open(width, mode = 'native', path = '/') {
  const page = await browser.newPage({viewport:{width, height:1000}});
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(mode => {
    localStorage.setItem('yohaku-loading-seen-v1', '1');
    window.draws = 0; window.captures = 0;
    const glDraw = WebGL2RenderingContext.prototype.drawArrays;
    WebGL2RenderingContext.prototype.drawArrays = function(...args) { window.draws++; return glDraw.apply(this, args); };
    if (mode === 'nogpu') {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(type, ...args) {return type.startsWith('webgl') ? null : get.call(this,type,...args);};
    }
    const native = CanvasRenderingContext2D.prototype.drawElementImage;
    if (mode === 'legacy') CanvasRenderingContext2D.prototype.drawElementImage = undefined;
    else CanvasRenderingContext2D.prototype.drawElementImage = function(...args) {
      window.captures++;
      if (mode === 'failure') throw new Error('Simulated capture failure');
      return native.apply(this, args);
    };
  }, mode);
  await page.goto(origin + path);
  await page.waitForFunction(() => document.fonts.status === 'loaded');
  return page;
}
async function marker(page, selector, backend) {
  await page.waitForFunction(({selector, backend}) => document.querySelector(selector)?.dataset.rasterSource === backend, {selector, backend});
}
async function scroll(page, selector) {
  await page.locator(selector).first().evaluate(el => scrollTo({top:scrollY + el.getBoundingClientRect().top - 100, behavior:'instant'}));
}
async function idle(page) {
  await page.waitForTimeout(1300);
  const before = await page.evaluate(() => window.draws);
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => window.draws), before, 'No GPU frames at rest');
  assert.equal(await page.locator('[data-html-canvas-texture]').count(), 0, 'Capture DOM is released');
}
try {
  for (const mode of ['native', 'legacy', 'failure']) {
    for (const width of mode === 'native' ? [390, 740, 1024, 1440] : [1440]) {
      const page = await open(width, mode);
      const backend = mode === 'native' ? 'html-in-canvas' : 'legacy';
      await marker(page, '[data-logo-hover-canvas]', backend);
      const logo = page.locator('#top .hero-graphic-field > svg');
      const box = await logo.boundingBox();
      await page.mouse.move(box.x + box.width * .45, box.y + box.height * .5);
      await page.waitForTimeout(100);
      assert.equal(await page.locator('.hero-graphic-field[data-logo-hover]').count(), 1);
      await page.screenshot({path:`${output}/${mode}-${width}-logo.png`});
      await scroll(page, '[data-work-switch]');
      if (width >= 1024) {
        await marker(page, '[data-work-preview] canvas', backend);
        if (mode === 'native') {
          const visiblePixels = await page.evaluate(async () => {
            const {createHTMLCanvasTexture} = await import('/src/scripts/html-canvas-texture.js');
            const results=[];
            for (const svg of document.querySelectorAll('.work-art svg')) {
              const capture=createHTMLCanvasTexture(svg,{left:0,top:0,width:200,height:160},1,undefined,{fill:true});
              await capture.ready;
              const pixels=capture.image.getContext('2d').getImageData(0,0,200,160).data;
              results.push(pixels.some((v,i)=>i%4===3&&v>0));capture.destroy();
            }
            return results;
          });
          assert.deepEqual(visiblePixels,[true,true],'Selected and hidden Works artwork both produce pixels');
        }
        const links = page.locator('.work-link');
        await links.nth(1).focus(); await page.waitForTimeout(120);
        await links.nth(0).focus();
      } else {
        await scroll(page, '.work-art'); await page.waitForTimeout(100);
        const art = page.locator('.work-art').first();
        await art.dispatchEvent('pointerdown', {pointerType:'mouse', clientX:100, clientY:200});
        await art.evaluate(el => { const b=el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent('pointermove', {bubbles:true, pointerType:'mouse', clientX:b.x+b.width/2, clientY:b.y+b.height/2})); });
        await marker(page, '.work-art [data-logo-hover-canvas]', backend);
      }
      for (let i=0; i<7; i++) {
        const photo = page.locator('.about-photo-content').nth(i);
        await photo.evaluate(el => scrollTo({top:scrollY + el.getBoundingClientRect().top - 100, behavior:'instant'}));
        await page.waitForFunction(({i,backend}) => document.querySelectorAll('.about-photo-content')[i].querySelector('[data-raster-source]')?.dataset.rasterSource === backend, {i,backend});
      }
      await scroll(page, '.about-intro');
      await marker(page, '.about-intro .shared-print-layer', backend);
      assert.ok(await page.locator('.about-intro a[href]').count() >= 3);
      await idle(page);
      await page.screenshot({path:`${output}/${mode}-${width}-about.png`});
      await scroll(page, '#journal');
      if (width >= 1024) {
        await marker(page, '[data-journal-paper-trigger] .shared-print-layer', backend);
        const controls=page.locator('[data-ink-preview-trigger]');
        await controls.last().hover(); await page.waitForTimeout(600);
        await controls.first().hover(); await page.waitForTimeout(600);
        assert.equal(await page.locator('[data-journal-preview-link]').getAttribute('href'), await controls.first().getAttribute('href'));
      } else {
        await scroll(page, '[data-image-hover].journal-thumbnail'); await page.waitForTimeout(100);
        await page.locator('[data-image-hover].journal-thumbnail').first().evaluate(el => {const b=el.getBoundingClientRect();el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerType:'touch',clientX:b.x+b.width/2,clientY:b.y+b.height/2}));});
        await marker(page, '.journal-thumbnail [data-logo-hover-canvas]', backend);
      }
      await idle(page);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      if (mode === 'native') assert.ok(await page.evaluate(() => window.captures > 0));
      await page.close();
      console.log(`PASS Home ${mode} ${width}`);
    }
  }
  const page = await open(1440, 'native', '/journal/logo-motion/');
  await scroll(page, '[data-print-surface="article-cover"]');
  await marker(page, '.article-cover .shared-print-layer, [data-print-surface="article-cover"] .shared-print-layer', 'html-in-canvas');
  await idle(page);
  // Exercise the capture service and the 2D transition with real browser APIs.
  const result = await page.evaluate(async () => {
    const { createHTMLCanvasTexture } = await import('/src/scripts/html-canvas-texture.js');
    const { createJournalInkTransition } = await import('/src/scripts/journal-ink-transition.js');
    const source = document.createElement('div');
    source.style.cssText='width:240px;height:100px;color:#123456;background:transparent;';
    source.innerHTML='<span>日本語 吴 健治</span><svg width="20" height="20"><defs><linearGradient id="qa-gradient"><stop stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient></defs><rect width="20" height="20" fill="url(#qa-gradient)"/></svg><canvas data-logo-hover-canvas></canvas>';
    document.body.append(source);
    const capture = createHTMLCanvasTexture(source, source.getBoundingClientRect(), 1);
    const clone = document.querySelector('[data-html-canvas-texture]');
    const id = clone.querySelector('linearGradient').id;
    const references = clone.querySelector('rect').getAttribute('fill') === `url(#${id})` && id !== 'qa-gradient';
    const excludesOutput = !clone.querySelector('[data-logo-hover-canvas]');
    const success = await capture.ready;
    const pixels = capture.image.getContext('2d').getImageData(0,0,240,100).data;
    const painted = pixels.some((v,i)=>i%4===3&&v>0);
    const cancelled = createHTMLCanvasTexture(source, source.getBoundingClientRect(), 1);
    cancelled.destroy(); const cancellation = !(await cancelled.ready);
    const draw = CanvasRenderingContext2D.prototype.drawElementImage;
    CanvasRenderingContext2D.prototype.drawElementImage = () => {throw new Error('test');};
    const failure = createHTMLCanvasTexture(source, source.getBoundingClientRect(),1);
    const failed = !(await failure.ready);
    CanvasRenderingContext2D.prototype.drawElementImage = draw;
    const request = HTMLCanvasElement.prototype.requestPaint;
    HTMLCanvasElement.prototype.requestPaint = () => {};
    const timer = createHTMLCanvasTexture(source,source.getBoundingClientRect(),1);
    // Suppress the automatically generated initial paint too.
    const host = document.querySelector('[data-html-canvas-texture]');
    host.addEventListener('paint', e=>e.stopImmediatePropagation(), {capture:true});
    const timeout = !(await timer.ready);
    HTMLCanvasElement.prototype.requestPaint = request;
    source.remove();
    const image = document.querySelector('[data-print-surface="article-cover"] img');
    const canvas = document.createElement('canvas'); canvas.style.cssText='width:300px;height:240px'; document.body.append(canvas);
    const transition = createJournalInkTransition(canvas);
    const transitionReady = await transition.start(image,image,1);
    const transitionNative = canvas.dataset.rasterSource === 'html-in-canvas';
    transition.destroy(); canvas.remove();
    return {references,excludesOutput,success,painted,cancellation,failed,timeout,transitionReady,transitionNative,leaks:document.querySelectorAll('[data-html-canvas-texture]').length};
  });
  for (const [key,value] of Object.entries(result)) assert.equal(value,key==='leaks'?0:true,key);
  // A responsive source must not fetch its larger fallback when cloned for capture.
  const rasterRequests = [];
  await page.route('**/__responsive-raster-*.svg', route => {
    rasterRequests.push(new URL(route.request().url()).pathname);
    return route.fulfill({contentType:'image/svg+xml', body:'<svg xmlns="http://www.w3.org/2000/svg" width="80" height="60"><rect width="80" height="60" fill="blue"/></svg>'});
  });
  const responsive = await page.evaluate(async () => {
    const { createHTMLCanvasTexture } = await import('/src/scripts/html-canvas-texture.js');
    const wrapper = document.createElement('div');
    wrapper.innerHTML='<img srcset="/__responsive-raster-selected.svg 1x" src="/__responsive-raster-fallback.svg" width="80" height="60" />';
    document.body.append(wrapper);
    const source = wrapper.firstElementChild;
    await source.decode();
    const capture = createHTMLCanvasTexture(source, source.getBoundingClientRect(), 1);
    const success = await capture.ready;
    wrapper.remove(); capture.destroy();
    return success;
  });
  assert.equal(responsive,true);
  assert.deepEqual(rasterRequests,['/__responsive-raster-selected.svg']);
  for (const target of ['image','wrapper']) {
    const picture = await page.evaluate(async target => {
      const { createHTMLCanvasTexture } = await import('/src/scripts/html-canvas-texture.js');
      const wrapper = document.createElement('picture');
      wrapper.innerHTML=`<source type="image/svg+xml" srcset="/__responsive-raster-picture-${target}.svg 1x" /><img src="/__responsive-raster-unused-${target}.svg" width="80" height="60" />`;
      document.body.append(wrapper);
      const image = wrapper.querySelector('img');
      await image.decode();
      const source = target === 'image' ? image : wrapper;
      const capture = createHTMLCanvasTexture(source, source.getBoundingClientRect(), 1);
      const success = await capture.ready;
      wrapper.remove(); capture.destroy();
      return success;
    },target);
    assert.equal(picture,true);
  }
  assert.deepEqual(rasterRequests,['/__responsive-raster-selected.svg','/__responsive-raster-picture-image.svg','/__responsive-raster-picture-wrapper.svg']);
  console.log('PASS responsive and picture captures request only the selected image');
  let releaseImage;
  const delayedImage = new Promise(resolve => { releaseImage = resolve; });
  await page.route('**/__responsive-raster-delayed.svg', async route => {
    rasterRequests.push(new URL(route.request().url()).pathname);
    await delayedImage;
    await route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="80" height="60"><rect width="80" height="60" fill="blue"/></svg>'});
  });
  await page.evaluate(async () => {
    const { createHTMLCanvasTexture } = await import('/src/scripts/html-canvas-texture.js');
    const wrapper = document.createElement('picture');
    wrapper.innerHTML='<source type="image/svg+xml" srcset="/__responsive-raster-delayed.svg 1x" /><img src="/__responsive-raster-unused-delayed.svg" width="80" height="60" />';
    document.body.append(wrapper);
    const source = wrapper.querySelector('img');
    const capture = createHTMLCanvasTexture(source, source.getBoundingClientRect(), 1);
    window.delayedRaster = capture.ready.then(success => { wrapper.remove(); capture.destroy(); return success; });
  });
  releaseImage();
  assert.equal(await page.evaluate(()=>window.delayedRaster),true);
  assert.ok(!rasterRequests.some(url=>url.includes('unused')),'A pending picture selection never downloads its fallback');
  console.log('PASS pending picture selection waits before capture');
  await page.emulateMedia({reducedMotion:'reduce'}); await idle(page);
  await page.close();
  const archive = await open(1440, 'native', '/journal/');
  await scroll(archive, '[data-journal-preview]');
  await marker(archive, '[data-journal-paper-trigger] .shared-print-layer', 'html-in-canvas');
  const entry = archive.locator('[data-ink-preview-trigger]').first();
  await entry.focus(); await archive.waitForTimeout(600);
  const destination = await entry.getAttribute('href');
  await entry.press('Enter'); await archive.waitForURL(origin + destination);
  await archive.goBack(); await archive.waitForURL(origin + '/journal/');
  await scroll(archive, '[data-journal-preview]');
  await marker(archive, '[data-journal-paper-trigger] .shared-print-layer', 'html-in-canvas');
  await idle(archive); await archive.close();
  const noGPU = await open(390, 'nogpu');
  await noGPU.waitForTimeout(250);
  assert.equal(await noGPU.locator('[data-logo-hover-canvas]').count(),0);
  assert.equal(await noGPU.locator('#top .hero-graphic').isVisible(),true);
  assert.ok(await noGPU.locator('.about-intro a[href]').count() >= 3);
  await noGPU.close();
  const noJS = await browser.newPage({javaScriptEnabled:false,viewport:{width:390,height:1000}});
  await noJS.goto(origin);
  assert.equal(await noJS.locator('#top .hero-graphic').isVisible(),true);
  assert.equal(await noJS.locator('.about-photo-content img').count(),7);
  assert.ok(await noJS.locator('.work-link[href]').count() > 0);
  await noJS.close();
  console.log('PASS archive keyboard navigation/history, WebGL disabled and JavaScript disabled');
  assert.deepEqual(errors, []);
  console.log('PASS capture readiness, pixels, SVG references, cancellation, failure, timeout, 2D transition and reduced motion');
} finally { await browser.close(); }
