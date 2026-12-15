import test from 'node:test';
import assert from 'node:assert/strict';
import {createContext} from 'node:vm';
import {loadModule} from './helpers/modules.mjs';
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((done, fail) => {resolve = done; reject = fail;});
  return {promise, resolve, reject};
};
const flush = () => new Promise(setImmediate);

async function fixture({pending=true, renderer=true, hiddenImage=false}={}) {
  const window = new EventTarget(), fonts = deferred(), prints = deferred();
  const jobs = [deferred(), deferred()];
  const images = jobs.map((job, index) => ({loading:'lazy', getClientRects:() => hiddenImage && index === 1 ? [] : [{top:4000}], decode:() => job.promise}));
  const styles = new Map();
  const screen = {hidden:!pending, dataset:{loadingState:'assembling',loadingAssets:pending?'pending':undefined},style:{setProperty:(key,value) => styles.set(key,value)}};
  let ready = 0, cancelled = 0, called = 0, report;
  window.addEventListener('siteloadingready', () => ready++);
  const root = {querySelector:() => screen,querySelectorAll:() => images,fonts:{ready:fonts.promise}};
  const module = await loadModule(new URL('../../src/scripts/loading-readiness.js',import.meta.url),createContext({window,Event}));
  const print = renderer ? {preloadPhotos(progress) {called++; report=progress; return {ready:prints.promise,cancel() {cancelled++; prints.resolve();}};}} : null;
  const cleanup = module.namespace.prepareLoadingScreen(root,print);
  return {window,screen,styles,images,jobs,fonts,prints,cleanup,report,ready:()=>ready,cancelled:()=>cancelled,called:()=>called};
}

test('decoded photos and loaded fonts do not reveal Home before point-print frames finish', async () => {
  const f = await fixture();
  assert.ok(f.images.every(image => image.loading === 'eager'));
  f.jobs.forEach(job => job.resolve()); f.fonts.resolve(); await flush();
  assert.equal(f.ready(),0);
  f.report(.5); assert.equal(Number(f.styles.get('--loading-assets-progress')),.875);
  f.prints.resolve(); await flush();
  assert.equal(f.screen.dataset.loadingAssets,'ready'); assert.equal(f.ready(),1);
  assert.equal(Number(f.styles.get('--loading-assets-progress')),1);
});

test('completed prints also wait for native image decoding and fonts', async () => {
  const f = await fixture();
  f.prints.resolve(); f.jobs[0].resolve(); await flush(); assert.equal(f.ready(),0);
  f.jobs[1].resolve(); await flush(); assert.equal(f.ready(),0);
  f.fonts.resolve(); await flush(); assert.equal(f.ready(),1);
});

test('below-the-fold photos prepare while hidden responsive alternatives stay lazy', async () => {
  const f = await fixture({hiddenImage:true});
  assert.equal(f.images[0].loading,'eager');
  assert.equal(f.images[1].loading,'lazy');
  f.jobs[0].resolve(); f.fonts.resolve(); f.prints.resolve(); await flush();
  assert.equal(f.ready(),1,'A hidden image does not block the visible layout');
  assert.equal(Number(f.styles.get('--loading-assets-progress')),1);
});

test('a missing GPU and rejected image decode retain the native fallback without hanging entry', async () => {
  const f = await fixture({renderer:false});
  f.jobs[0].reject(new Error('Missing image')); f.jobs[1].resolve(); f.fonts.resolve(); await flush();
  assert.equal(f.ready(),1); assert.equal(f.screen.dataset.loadingAssets,'ready');
});

test('dismissal and the deadline cancel prewarming and ignore late readiness', async () => {
  for (const state of ['complete','revealing']) {
    const f = await fixture();
    f.screen.dataset.loadingState=state;
    f.window.dispatchEvent(new Event('siteloadingstatechange'));
    assert.equal(f.cancelled(),1);
    f.jobs.forEach(job => job.resolve()); f.fonts.resolve(); await flush();
    assert.equal(f.ready(),0);
    assert.equal(f.screen.dataset.loadingAssets,'pending');
    f.window.dispatchEvent(new Event('siteloadingstatechange'));
    assert.equal(f.cancelled(),1,'The state listener was released');
  }
});

test('revisits and skipped loading keep lazy image behavior and do not prewarm offscreen prints', async () => {
  const f = await fixture({pending:false});
  assert.equal(f.called(),0); assert.equal(f.cleanup,undefined);
  assert.ok(f.images.every(image => image.loading === 'lazy'));
});
