import test from 'node:test';
import assert from 'node:assert/strict';
import { createEventScope } from '../../src/scripts/event-scope.js';
import { createProgram, createLinearTexture } from '../../src/scripts/webgl-resources.js';
import { mountReadingProgress } from '../../src/scripts/reading-progress.js';

test('event scopes release listeners with their capture options and dispose observers once', () => {
  const target = new EventTarget(), scope = createEventScope();
  let count = 0, disconnects = 0;
  scope.on(target, 'change', () => count++, { capture: true });
  scope.on(target, 'change', () => count++);
  scope.add(() => disconnects++);
  target.dispatchEvent(new Event('change')); assert.equal(count, 2);
  scope.dispose(); scope.dispose();
  target.dispatchEvent(new Event('change')); assert.equal(count, 2);
  assert.equal(disconnects, 1);
  scope.on(target, 'change', () => count++);
  scope.add(() => disconnects++);
  target.dispatchEvent(new Event('change'));
  assert.equal(count, 2); assert.equal(disconnects, 2);
});

for (const failure of [null, 'program', 'vertex', 'fragment', 'compile', 'link']) {
  test(`shader resources are balanced for ${failure || 'successful linking'}`, () => {
    let allocated = 0, freedProgram = 0;
    const shaders = [], deleted = [];
    const gl = {
      VERTEX_SHADER: 'vertex', FRAGMENT_SHADER: 'fragment',
      createProgram: () => failure === 'program' ? null : {},
      createShader(type) { if (failure === type) return null; const shader = { type }; shaders.push(shader); return shader; },
      shaderSource() {}, compileShader() {}, attachShader() {}, linkProgram() {},
      getShaderParameter: () => failure !== 'compile', getShaderInfoLog: () => 'Compile failed',
      getProgramParameter: () => failure !== 'link', getProgramInfoLog: () => 'Link failed',
      deleteShader: shader => deleted.push(shader), deleteProgram: () => freedProgram++,
    };
    if (failure) assert.throws(() => createProgram(gl, 'v', 'f'));
    else { assert.ok(createProgram(gl, 'v', 'f')); allocated++; }
    assert.deepEqual(deleted, shaders);
    assert.equal(freedProgram, failure && failure !== 'program' ? 1 : 0);
    assert.equal(allocated, failure ? 0 : 1);
  });
}

test('texture setup cleans up a partial allocation and selects the requested unit', () => {
  let selected, disposed = 0;
  const texture = {};
  const gl = { TEXTURE0: 0, createTexture: () => texture, activeTexture: unit => { selected = unit; },
    bindTexture() {}, texParameteri() {}, deleteTexture: () => disposed++ };
  assert.equal(createLinearTexture(gl, 1), texture); assert.equal(selected, 1);
  gl.texParameteri = () => { throw new Error('Setup failed'); };
  assert.throws(() => createLinearTexture(gl)); assert.equal(disposed, 1);
});

test('progress coalesces bursts, clamps overscroll and resumes from BFCache without duplicate listeners', t => {
  const saved = Object.fromEntries(['window', 'requestAnimationFrame', 'cancelAnimationFrame'].map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  const window = new EventTarget(), queue = new Map(), values = [];
  let id = 0, fraction = .25;
  Object.assign(globalThis, { window, requestAnimationFrame: cb => { queue.set(++id, cb); return id; }, cancelAnimationFrame: key => queue.delete(key) });
  t.after(() => { for (const [name, descriptor] of Object.entries(saved)) descriptor ? Object.defineProperty(globalThis, name, descriptor) : delete globalThis[name]; });
  const flush = () => { const pending = [...queue.values()]; queue.clear(); pending.forEach(cb => cb()); };
  const controller = mountReadingProgress({}, { measure: () => fraction, paint: (_, value) => values.push(value) });
  assert.deepEqual(values, [.25]);
  for (let i = 0; i < 20; i++) window.dispatchEvent(new Event('scroll'));
  window.dispatchEvent(new Event('resize')); assert.equal(queue.size, 1);
  fraction = 1.2; flush(); assert.deepEqual(values, [.25, 1]);
  fraction = -.1; window.dispatchEvent(new Event('scroll')); flush(); assert.equal(values.at(-1), 0);
  window.dispatchEvent(new Event('scroll'));
  window.dispatchEvent(Object.assign(new Event('pagehide'), { persisted: true })); assert.equal(queue.size, 0);
  fraction = .7; window.dispatchEvent(new Event('pageshow')); flush(); assert.equal(values.at(-1), .7);
  window.dispatchEvent(Object.assign(new Event('pagehide'), { persisted: false }));
  window.dispatchEvent(new Event('scroll')); assert.equal(queue.size, 0);
  controller.destroy();
  assert.equal(mountReadingProgress(null, {}), null);
});
