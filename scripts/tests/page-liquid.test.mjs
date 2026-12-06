import test from 'node:test';
import assert from 'node:assert/strict';
import { mountPageLiquid, liquidRegion } from '../../src/scripts/page-liquid.js';

function fixture(t, { motion = true, failCompile = false, paperOnly = false, withImage = true, defer = false, photoTheme = false, imageComplete = true, noGPU = false } = {}) {
  const draws = [], clears = [], times = [], bends = [], pointers = [], frames = new Map();
  const uploads = [], observed = [];
  let intersection, observerOptions, disconnected = false;
  let serial = 0, contexts = 0, textures = 0, top = 0, area, theme;
  const methods = {
    texStorage2D() {}, getShaderPrecisionFormat: () => ({ precision: 23 }),
    createProgram: () => ({}), createShader: () => ({}), createBuffer: () => ({}),
    createTexture: () => { textures++; return {}; },
    texImage2D: (...args) => uploads.push(args),
    getShaderParameter: () => !failCompile, getProgramParameter: () => true,
    getShaderInfoLog: () => 'Expected compile failure', getAttribLocation: () => 0,
    getUniformLocation: (_program, name) => name, getError: () => 0, NO_ERROR: 0,
    uniform4f: (_name, ...value) => { area = value; },
    uniform1f: (name, value) => { if (name === 'u_theme') theme = value; if (name === 'u_time') times.push(value); if (name === 'u_clothBend') bends.push(value); },
    uniform3f: (name, ...value) => { if (name === 'u_pointer') pointers.push(value); },
    drawArrays: () => draws.push({ area, theme }), clearColor: (...value) => clears.push(value),
  };
  const gl = new Proxy(methods, { get: (obj, key) => obj[key] ?? (/^[A-Z_0-9]+$/.test(key) ? key : () => {}) });
  const canvas = Object.assign(new EventTarget(), { style: {}, getContext() { contexts++; return noGPU ? null : gl; },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1200, height: 800 }) });
  const image = Object.assign(new EventTarget(), { complete: imageComplete, naturalWidth: 768, naturalHeight: 960 });
  const region = (y, h, theme = 'blue', end) => ({
    dataset: { liquidTheme: theme, liquidBleed: '0', ...(end ? { liquidEnd: '.site-footer' } : {}) },
    getBoundingClientRect: () => ({ left: 20, top: y - top, width: 1160, height: h, bottom: y - top + h }),
  });
  const hero = region(80, 720, 'blue-brown'), note = region(80, 720, 'paper');
  if (photoTheme) hero.dataset.liquidTheme = 'blue';
  const about = region(1900, 900, 'gray'), ending = region(3900, 500, 'vermilion', true);
  about.dataset.liquidBleed = '24';
  note.dataset.liquidBleed = undefined;
  note.getBoundingClientRect = () => ({ left: 880, top: 80 - top, width: 300, height: 720 });
  const footer = region(4400, 150);
  if (paperOnly) about.dataset.liquidTheme = 'paper';
  const elements = paperOnly ? [about] : [hero, note, about, ending];
  const root = Object.assign(new EventTarget(), { dataset: {}, querySelector: key => key === '[data-page-liquid]' ? canvas : withImage ? image : null,
    querySelectorAll: () => elements });
  const document = Object.assign(new EventTarget(), { hidden: false, documentElement: {scrollHeight:4550}, querySelector: () => footer });
  [hero, note, about, ending].forEach(element => { element.ownerDocument = document; });
  const window = Object.assign(new EventTarget(), {scrollY:0});
  const globals = { document, window, devicePixelRatio: 1,
    IntersectionObserver: class {
      constructor(callback, options) { intersection = callback; observerOptions = options; }
      observe(element) { observed.push(element); }
      disconnect() { disconnected = true; }
    },
    ResizeObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: fn => { frames.set(++serial, fn); return serial; },
    cancelAnimationFrame: id => frames.delete(id),
  };
  const restoreGlobals = [];
  for (const [name, value] of Object.entries(globals)) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
    restoreGlobals.push(() => descriptor ? Object.defineProperty(globalThis, name, descriptor) : delete globalThis[name]);
  }
  const originalWarn = console.warn; console.warn = () => {};
  const instance = mountPageLiquid(root, { motion });
  function visibility(value = true) { intersection?.(elements.map(target => ({target, isIntersecting: value}))); }
  if (!defer) visibility();
  t.after(() => { instance?.destroy(); restoreGlobals.forEach(restore => restore()); console.warn = originalWarn; });
  function advance(now) { const pending = [...frames.values()]; frames.clear(); pending.forEach(fn => fn(now)); }
  return { root, canvas, image, document, window, instance, frames, draws, clears, times, bends, pointers, advance,
    uploads, observed, observerOptions, visibility, disconnected: () => disconnected,
    contexts: () => contexts, textures: () => textures,
    scroll(value) { top = value; window.scrollY = value; window.dispatchEvent(new Event('scroll')); } };
}

test('Hero cloth responds to scrolling and pointer movement, then respects reduced motion', t => {
  const f = fixture(t); f.advance(0);
  f.scroll(60); f.advance(34); f.advance(68);
  assert.ok(f.bends.at(-1) > 0 && f.bends.at(-1) <= 1.5);
  f.root.dispatchEvent(Object.assign(new Event('pointermove'), {clientX:300,clientY:300,pointerType:'mouse'}));
  for (let n=3;n<90;n++) f.advance(n*34);
  assert.ok(f.pointers.at(-1)[2] > .5);
  assert.ok(Math.abs(f.bends.at(-1)) < .001, 'Scroll folds settle without continuing input');
  f.instance.setMotion(false); f.scroll(20); f.advance(3100);
  assert.equal(f.bends.at(-1),0);
  assert.equal(f.pointers.at(-1)[2],0);
  assert.equal(f.frames.size,0);
});

test('Hero, About and the ending share one GPU context while Works and Journal remain still', t => {
  const f = fixture(t);
  assert.equal(f.contexts(), 1);
  assert.equal(f.textures(), 2);
  assert.equal(f.root.dataset.liquidReady, 'true');
  assert.deepEqual(f.draws.map(draw => draw.theme), [3, 1]);
  assert.deepEqual(f.clears.at(-1), [0, 0, 0, 0]);
  f.scroll(900); f.advance(34);
  assert.equal(f.frames.size, 0, 'Works has no render loop');
  const before = f.draws.length;
  f.scroll(1800); f.advance(68);
  assert.equal(f.draws.length, before + 1);
  assert.equal(f.draws.at(-1).theme, 2);
  assert.deepEqual(f.draws.at(-1).area, [0, 76, 1200, 948], 'About includes the paper texture bleed');
  assert.ok(f.frames.size > 0, 'About resumes the slow fluid');
  f.scroll(3000); f.advance(102);
  assert.equal(f.frames.size, 0, 'Journal has no render loop');
  f.scroll(3600); f.advance(136);
  assert.deepEqual(f.draws.at(-1).area, [0, 300, 1200, 650], 'Contact and Footer form one uninterrupted field');
  assert.equal(f.draws.at(-1).theme, 4, 'Contact and Footer use the vermilion palette');
  assert.ok(f.frames.size > 0);
});

for (const motion of [true, false]) test(`fast scrolling keeps the previous background in its document region (motion: ${motion})`, t => {
  const f = fixture(t, {motion});
  const canvasTop = () => Number(f.canvas.style.transform.match(/[-\d.]+/)[0]);
  f.advance(0);
  const draws = f.draws.length;
  f.scroll(3600);
  assert.equal(canvasTop(), 0, 'The cached Hero frame scrolls away before the next paint');
  assert.equal(f.draws.length, draws);
  f.advance(16);
  assert.equal(canvasTop(), 3600);
  assert.equal(f.draws.at(-1).theme, 4);
  assert.equal(canvasTop() + f.draws.at(-1).area[1], 3900, 'Footer pigment is anchored at the document position');
  f.scroll(3750);
  assert.equal(canvasTop() + f.draws.at(-1).area[1], 3900, 'Another fast scroll cannot move the cached color into a different section');
  f.advance(20);
  assert.equal(canvasTop() + 800, 4550, 'The canvas ends at the page bottom');
  f.scroll(3900); f.advance(34);
  assert.equal(canvasTop(), 3750, 'Overscroll cannot extend the page with an oversized background');
  assert.equal(canvasTop() + f.draws.at(-1).area[1], 3900);
});

test('reduced motion, hidden tabs and BFCache suspend the render loop', t => {
  const f = fixture(t, { motion: false });
  f.advance(0);
  assert.equal(f.frames.size, 0);
  f.scroll(1800); f.advance(34);
  assert.equal(f.frames.size, 0, 'Scroll updates placement without starting animation');
  assert.equal(f.draws.at(-1).theme, 2, 'About also respects reduced motion');
  f.instance.setMotion(true); f.advance(68);
  for (let frame = 1; frame <= 30; frame++) f.advance(68 + frame * 34);
  assert.ok(f.times.at(-1) > .30 && f.times.at(-1) < .31, 'A second of wall time advances the fluid by about 0.3 seconds');
  assert.ok(f.frames.size > 0);
  f.document.hidden = true; f.document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(f.frames.size, 0);
  f.document.hidden = false; f.document.dispatchEvent(new Event('visibilitychange')); f.advance(1120);
  assert.ok(f.frames.size > 0);
  f.window.dispatchEvent(Object.assign(new Event('pagehide'), { persisted: true }));
  assert.equal(f.frames.size, 0);
  f.window.dispatchEvent(new Event('pageshow')); f.advance(1160);
  assert.equal(f.root.dataset.liquidReady, 'true');
});

test('context loss restores section backgrounds until a successful replacement frame', t => {
  const f = fixture(t);
  f.scroll(1800); f.advance(34);
  const lost = new Event('webglcontextlost', { cancelable: true });
  f.canvas.dispatchEvent(lost);
  assert.ok(lost.defaultPrevented);
  assert.equal(f.root.dataset.liquidReady, undefined);
  assert.equal(f.frames.size, 0);
  f.canvas.dispatchEvent(new Event('webglcontextrestored')); f.advance(50);
  assert.equal(f.root.dataset.liquidReady, 'true');
  f.instance.destroy();
  assert.equal(f.root.dataset.liquidReady, undefined);
  assert.equal(f.frames.size, 0);
});

test('shader failure never removes the original backgrounds', t => {
  const f = fixture(t, { failCompile: true });
  assert.ok(f.instance, 'Deferred initialization still returns the lifecycle controls');
  assert.equal(f.root.dataset.liquidReady, undefined);
  assert.equal(f.frames.size, 0);
});

test('offscreen and narrow viewport bounds are clipped without changing local coordinates', () => {
  const element = { dataset: { liquidTheme: 'blue' },
    getBoundingClientRect: () => ({ left: -10, top: -80, width: 400, height: 720 }) };
  assert.deepEqual(liquidRegion(element, 375, 600), {
    area: [-10, -80, 400, 720], clip: [0, 0, 375, 600], theme: 0, strength: .7,
  });
  element.getBoundingClientRect = () => ({ left: 0, top: 900, width: 375, height: 720 });
  assert.equal(liquidRegion(element, 375, 600), null);
});

test('paper warms one GPU context near the viewport without a photograph', t => {
  const f = fixture(t, { paperOnly: true, withImage: false, defer: true });
  assert.ok(f.instance);
  assert.equal(f.observerOptions.rootMargin, '150px');
  assert.equal(f.observed.length, 1);
  f.visibility(false); f.scroll(500); f.advance(0);
  assert.equal(f.contexts(), 0);
  assert.equal(f.textures(), 0);
  assert.equal(f.frames.size, 0);
  f.scroll(1051); f.visibility(); f.advance(34);
  assert.equal(f.contexts(), 1);
  assert.ok(f.disconnected());
  assert.ok(f.uploads.some(args => args.length === 9 && args[3] === 1 && args[4] === 1));
  assert.ok(f.uploads.every(args => args.at(-1) !== f.image));
  assert.equal(f.draws.length, 0, 'Prewarming does not draw an offscreen region');
  assert.equal(f.frames.size, 0);
  f.scroll(1800); f.advance(68);
  assert.equal(f.draws.at(-1).theme, 1);
  assert.ok(f.frames.size > 0);
  f.scroll(3000); f.advance(102);
  assert.equal(f.frames.size, 0);
  f.scroll(1800); f.advance(136);
  assert.equal(f.contexts(), 1, 'Returning reuses the prepared context');
});

test('deferred backgrounds honor the latest motion and visibility state', t => {
  const f = fixture(t, { paperOnly: true, withImage: false, defer: true });
  f.document.hidden = true;
  f.scroll(1800); f.visibility();
  f.instance.setMotion(false);
  assert.equal(f.contexts(), 0);
  f.document.hidden = false;
  f.document.dispatchEvent(new Event('visibilitychange')); f.advance(0);
  assert.equal(f.contexts(), 1);
  assert.equal(f.root.dataset.liquidReady, 'true');
  assert.equal(f.frames.size, 0);
  f.instance.setMotion(true); f.advance(34); f.advance(68);
  assert.ok(f.frames.size > 0);
  f.window.dispatchEvent(Object.assign(new Event('pagehide'), {persisted:true}));
  assert.equal(f.frames.size, 0);
  f.window.dispatchEvent(new Event('pageshow')); f.advance(1000);
  assert.equal(f.contexts(), 1);
  assert.ok(f.frames.size > 0);
});

test('navigation before first visibility never allocates a renderer', t => {
  const f = fixture(t, { paperOnly: true, withImage: false, defer: true });
  f.window.dispatchEvent(Object.assign(new Event('pagehide'), {persisted:false}));
  f.visibility(); f.scroll(1800); f.advance(34);
  assert.ok(f.disconnected());
  assert.equal(f.contexts(), 0);
  assert.equal(f.frames.size, 0);
});

test('photographic themes still wait for and upload their real image', t => {
  const f = fixture(t, { photoTheme: true, imageComplete: false });
  f.advance(0);
  assert.equal(f.draws.length, 0);
  assert.equal(f.frames.size, 0);
  f.image.complete = true; f.image.dispatchEvent(new Event('load')); f.advance(34);
  assert.equal(f.draws[0].theme, 0);
  assert.ok(f.uploads.some(args => args.at(-1) === f.image));
});

test('unavailable GPU keeps static paper and does not retry on scroll', t => {
  const f = fixture(t, { paperOnly: true, withImage: false, noGPU: true });
  const attempts = f.contexts();
  f.scroll(1800); f.advance(34);
  assert.equal(f.contexts(), attempts);
  assert.equal(f.root.dataset.liquidReady, undefined);
  assert.equal(f.frames.size, 0);
});
