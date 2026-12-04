import test from 'node:test';
import assert from 'node:assert/strict';
import { mountPageLiquid, liquidRegion } from '../../src/scripts/page-liquid.js';

function fixture(t, { motion = true, failCompile = false } = {}) {
  const draws = [], clears = [], times = [], frames = new Map();
  let serial = 0, contexts = 0, textures = 0, top = 0, area, theme;
  const methods = {
    texStorage2D() {}, getShaderPrecisionFormat: () => ({ precision: 23 }),
    createProgram: () => ({}), createShader: () => ({}), createBuffer: () => ({}),
    createTexture: () => { textures++; return {}; },
    getShaderParameter: () => !failCompile, getProgramParameter: () => true,
    getShaderInfoLog: () => 'Expected compile failure', getAttribLocation: () => 0,
    getUniformLocation: (_program, name) => name, getError: () => 0, NO_ERROR: 0,
    uniform4f: (_name, ...value) => { area = value; },
    uniform1f: (name, value) => { if (name === 'u_theme') theme = value; if (name === 'u_time') times.push(value); },
    drawArrays: () => draws.push({ area, theme }), clearColor: (...value) => clears.push(value),
  };
  const gl = new Proxy(methods, { get: (obj, key) => obj[key] ?? (/^[A-Z_0-9]+$/.test(key) ? key : () => {}) });
  const canvas = Object.assign(new EventTarget(), { getContext() { contexts++; return gl; },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1200, height: 800 }) });
  const image = Object.assign(new EventTarget(), { complete: true, naturalWidth: 768, naturalHeight: 960 });
  const region = (y, h, theme = 'blue', end) => ({
    dataset: { liquidTheme: theme, liquidBleed: '0', ...(end ? { liquidEnd: '.site-footer' } : {}) },
    getBoundingClientRect: () => ({ left: 20, top: y - top, width: 1160, height: h, bottom: y - top + h }),
  });
  const hero = region(80, 720, 'blue-brown'), note = region(80, 720, 'paper');
  const about = region(1900, 900, 'gray'), ending = region(3900, 500, 'gray', true);
  about.dataset.liquidBleed = '24';
  note.dataset.liquidBleed = undefined;
  note.getBoundingClientRect = () => ({ left: 880, top: 80 - top, width: 300, height: 720 });
  const footer = region(4400, 150);
  const root = Object.assign(new EventTarget(), { dataset: {}, querySelector: key => key === '[data-page-liquid]' ? canvas : image,
    querySelectorAll: () => [hero, note, about, ending] });
  const document = Object.assign(new EventTarget(), { hidden: false, querySelector: () => footer });
  [hero, note, about, ending].forEach(element => { element.ownerDocument = document; });
  const window = new EventTarget();
  const globals = { document, window, devicePixelRatio: 1,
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
  t.after(() => { instance?.destroy(); restoreGlobals.forEach(restore => restore()); console.warn = originalWarn; });
  function advance(now) { const pending = [...frames.values()]; frames.clear(); pending.forEach(fn => fn(now)); }
  return { root, canvas, document, window, instance, frames, draws, clears, times, advance,
    contexts: () => contexts, textures: () => textures,
    move(x, y, pointerType = 'mouse') { root.dispatchEvent(Object.assign(new Event('pointermove'), { clientX: x, clientY: y, pointerType })); },
    scroll(value) { top = value; window.dispatchEvent(new Event('scroll')); } };
}

test('background regions share one GPU context and sleep until interaction', t => {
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
  assert.equal(f.frames.size, 0, 'The resting About material has no idle loop');
  f.scroll(3000); f.advance(102);
  assert.equal(f.frames.size, 0, 'Journal has no render loop');
  f.scroll(3600); f.advance(136);
  assert.deepEqual(f.draws.at(-1).area, [0, 300, 1200, 650], 'Contact and Footer form one uninterrupted field');
  assert.equal(f.frames.size, 0, 'The resting ending has no idle loop');
});

test('reduced motion, hidden tabs and BFCache suspend the render loop', t => {
  const f = fixture(t, { motion: false });
  f.advance(0);
  assert.equal(f.frames.size, 0);
  f.scroll(1800); f.advance(34);
  assert.equal(f.frames.size, 0, 'Scroll updates placement without starting animation');
  assert.equal(f.draws.at(-1).theme, 2, 'About also respects reduced motion');
  f.instance.setMotion(true); f.advance(68);
  assert.equal(f.frames.size, 0, 'Enabling motion leaves the resting surface still');
  f.move(500, 300); f.advance(102);
  for (let frame = 1; frame <= 10; frame++) f.advance(102 + frame * 34);
  assert.ok(f.times.at(-1) > 0, 'Pointer input advances the cloth simulation');
  assert.ok(f.frames.size > 0);
  f.document.hidden = true; f.document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(f.frames.size, 0);
  f.document.hidden = false; f.document.dispatchEvent(new Event('visibilitychange')); f.advance(1120);
  assert.equal(f.frames.size, 0, 'Returning to the tab does not replay an old impulse');
  f.move(500, 300); f.advance(1154);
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
  assert.equal(f.instance, null);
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



test('pointer motion wakes the sheet, touch does not, and the released sheet returns to sleep', t => {
  const f = fixture(t);
  f.advance(0);
  assert.equal(f.frames.size, 0);
  f.move(400, 300, 'touch');
  assert.equal(f.frames.size, 0, 'Native touch scrolling does not start a hover effect');
  f.move(400, 300);
  assert.equal(f.frames.size, 1);
  f.advance(34);
  for (let n = 2; n <= 15; n++) f.advance(n * 34);
  assert.ok(f.frames.size > 0);
  f.root.dispatchEvent(new Event('pointerleave'));
  for (let n = 16; n <= 1200 && f.frames.size; n++) f.advance(n * 34);
  assert.equal(f.frames.size, 0, 'A released impulse settles instead of keeping a permanent loop');
  f.move(400, 300); f.advance(41000); f.instance.setMotion(false); f.advance(41034);
  assert.equal(f.frames.size, 0, 'Reduced motion immediately resets and stops a live impulse');
});
