// WebGL lifecycle contracts. Pixel output still needs a real browser/GPU.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mountPaperCloth } from '../../src/scripts/paper-cloth.js';
import { createPaperClothMesh } from '../../src/scripts/paper-cloth-shaders.js';

function fixture({ reduced = false, unsupported = false, badShader = false } = {}) {
  const resources = new Set(), frames = new Map(), draws = [], uniforms = {}, availability = [];
  let frameId = 0, resize, intersect, image, error = 0;
  const allocate = () => { const handle = {}; resources.add(handle); return handle; };
  const release = handle => assert.ok(resources.delete(handle));
  const gl = {
    NO_ERROR: 0, getShaderPrecisionFormat: () => ({ precision: 23 }),
    createShader: allocate, createProgram: allocate, createBuffer: allocate, createTexture: allocate,
    deleteShader: release, deleteProgram: release, deleteBuffer: release, deleteTexture: release,
    getShaderParameter: () => !badShader, getProgramParameter: () => !badShader,
    getShaderInfoLog: () => 'Compile failed', getProgramInfoLog: () => 'Link failed',
    getAttribLocation: () => 0, getUniformLocation: (_program, name) => name,
    uniform1f: (name, value) => { uniforms[name] = value; },
    uniform1i() {}, uniform2f: (name, ...values) => { uniforms[name] = values; },
    uniform3f: (name, ...values) => { uniforms[name] = values; },
    getError: () => error,
    drawElements: () => draws.push(structuredClone(uniforms)),
  };
  for (const method of ['shaderSource', 'compileShader', 'attachShader', 'linkProgram', 'useProgram',
    'bindBuffer', 'bufferData', 'enableVertexAttribArray', 'vertexAttribPointer', 'activeTexture',
    'bindTexture', 'texParameteri', 'disable', 'clearColor', 'clear', 'pixelStorei', 'texImage2D', 'viewport']) gl[method] = () => {};
  const canvas = Object.assign(new EventTarget(), { dataset: {}, getContext: () => unsupported ? null : gl });
  const root = Object.assign(new EventTarget(), { dataset: { paperTexture: '/paper.png' },
    querySelector: () => canvas, getBoundingClientRect: () => ({ width: 1400, height: 1500, left: 0, top: 0 }) });
  const preference = Object.assign(new EventTarget(), { matches: reduced });
  globalThis.document = Object.assign(new EventTarget(), { hidden: false });
  globalThis.window = new EventTarget();
  globalThis.devicePixelRatio = 3;
  globalThis.matchMedia = () => preference;
  globalThis.Image = class extends EventTarget {
    complete = false; naturalWidth = 0; naturalHeight = 0;
    constructor() { super(); image = this; }
  };
  globalThis.ResizeObserver = class { constructor(callback) { resize = callback; } observe() {} disconnect() {} };
  globalThis.IntersectionObserver = class { constructor(callback) { intersect = callback; } observe() {} disconnect() {} };
  globalThis.requestAnimationFrame = callback => { frames.set(++frameId, callback); return frameId; };
  globalThis.cancelAnimationFrame = id => frames.delete(id);
  const instance = mountPaperCloth(root, { onAvailabilityChange: value => availability.push(value) });
  return { instance, canvas, root, preference, resources, frames, draws, availability,
    load() { Object.assign(image, { complete: true, naturalWidth: 523, naturalHeight: 384 }); image.dispatchEvent(new Event('load')); },
    resize: () => resize(), visible: value => intersect([{ isIntersecting: value }]),
    failPaint() { error = 1282; resize(); },
    tick(now) { const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(callback => callback(now)); },
  };
}

test('cloth draws only after the texture loads, caps pixels, and freezes its exact pose when paused', () => {
  const f = fixture();
  assert.equal(f.root.dataset.paperClothReady, undefined);
  assert.equal(f.draws.length, 0);
  f.load();
  assert.equal(f.root.dataset.paperClothReady, 'true');
  assert.ok(f.canvas.width * f.canvas.height <= 1_203_000);
  assert.equal(f.frames.size, 0);
  f.visible(true); f.tick(0); f.tick(40); f.tick(80);
  assert.ok(f.draws.at(-1).u_time > 0);
  f.instance.setMotion(false);
  const pose = f.draws.at(-1);
  assert.equal(f.frames.size, 0);
  f.resize();
  assert.deepEqual(f.draws.at(-1), pose);
  f.instance.setMotion(true); f.tick(100000);
  assert.equal(f.draws.at(-1).u_time, pose.u_time, 'Resume must not advance by the paused wall time');
  f.instance.destroy(); f.instance.destroy();
  assert.equal(f.resources.size, 0);
  assert.equal(f.frames.size, 0);
});

test('reduced motion, offscreen sections, hidden tabs and history caches suspend animation', () => {
  const f = fixture({ reduced: true }); f.load(); f.visible(true);
  assert.equal(f.frames.size, 0);
  f.preference.matches = false; f.preference.dispatchEvent(new Event('change'));
  assert.equal(f.frames.size, 1);
  f.visible(false); assert.equal(f.frames.size, 0);
  f.visible(true); assert.equal(f.frames.size, 1);
  document.hidden = true; document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(f.frames.size, 0);
  document.hidden = false; document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(f.frames.size, 1);
  window.dispatchEvent(new Event('pagehide')); assert.equal(f.frames.size, 0);
  window.dispatchEvent(new Event('pageshow')); assert.equal(f.frames.size, 1);
  f.instance.destroy();
});

test('GPU failure restores the paper background and context restoration creates a fresh surface', () => {
  const f = fixture(); f.load(); f.visible(true);
  f.canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
  f.resources.clear(); // A lost WebGL context invalidates all its handles.
  assert.equal(f.root.dataset.paperClothReady, undefined);
  assert.equal(f.frames.size, 0);
  assert.deepEqual(f.availability, [true, false]);
  f.canvas.dispatchEvent(new Event('webglcontextrestored'));
  assert.equal(f.root.dataset.paperClothReady, 'true');
  assert.deepEqual(f.availability, [true, false, true]);
  f.failPaint();
  // getError is deliberately queried only on first paint, never in the animation loop.
  f.instance.destroy();
  assert.equal(f.resources.size, 0);
});

test('unsupported WebGL and failed initialization preserve the CSS texture without leaked resources', () => {
  for (const options of [{ unsupported: true }, { badShader: true }]) {
    const f = fixture(options);
    assert.equal(f.instance, null);
    assert.equal(f.root.dataset.paperClothReady, undefined);
    assert.equal(f.resources.size, 0);
    assert.equal(f.frames.size, 0);
  }
});

test('the cloth mesh covers its viewport with finite, consistently wound triangles', () => {
  const { vertices, indices } = createPaperClothMesh();
  assert.ok(vertices.length / 2 < 65536);
  assert.ok(vertices.every(Number.isFinite));
  assert.ok(vertices[0] < 0 && vertices[1] < 0);
  assert.ok(vertices.at(-1) > 1 && vertices.at(-2) > 1);
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [...indices.slice(i, i + 3)].map(value => value * 2);
    assert.ok(Math.max(a, b, c) + 1 < vertices.length);
    const area = (vertices[b] - vertices[a]) * (vertices[c + 1] - vertices[a + 1]) -
      (vertices[b + 1] - vertices[a + 1]) * (vertices[c] - vertices[a]);
    assert.ok(area < 0);
  }
});
