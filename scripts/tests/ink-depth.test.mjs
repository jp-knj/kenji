import test from 'node:test';
import assert from 'node:assert/strict';
import { mountInkDepth } from '../../src/scripts/ink-depth.js';

const event = (type, fields = {}) => Object.assign(new Event(type, { cancelable: true }), fields);

function fixture(t, { reducedMotion = false, finePointer = true, motion = true, failCompile = false, observers = true } = {}) {
  const frames = new Map(), canvases = [], intersections = [], resizes = [], instances = [];
  const control = { failCompile };
  let frameId = 0, clock = 0, resourceId = 0;
  const reduced = Object.assign(new EventTarget(), { matches: reducedMotion });
  const fine = Object.assign(new EventTarget(), { matches: finePointer });
  const window = new EventTarget();
  const geometryWrites = [];
  const style = () => new Proxy({}, { set(object, key, value) {
    if (['transform', 'translate', 'rotate', 'scale', 'width', 'height'].includes(key)) geometryWrites.push({ key, value });
    object[key] = value; return true;
  } });
  const root = Object.assign(new EventTarget(), {
    dataset: { inkDepth: 'hero' }, top: 20, style: style(),
    getBoundingClientRect() { return { left: 10, top: this.top, bottom: this.top + 400, width: 600, height: 400 }; },
    append(canvas) { this.canvas = canvas; },
  });
  const makeGL = () => {
    const uniforms = {}, draws = [], created = [], deleted = [];
    const allocate = type => { const value = { type, id: ++resourceId }; created.push(value); return value; };
    const gl = {
      VERTEX_SHADER: 'VERTEX_SHADER', FRAGMENT_SHADER: 'FRAGMENT_SHADER', COMPILE_STATUS: 'COMPILE_STATUS',
      LINK_STATUS: 'LINK_STATUS', ARRAY_BUFFER: 'ARRAY_BUFFER', STATIC_DRAW: 'STATIC_DRAW', FLOAT: 'FLOAT', TRIANGLES: 'TRIANGLES',
      createShader: () => allocate('shader'), createProgram: () => allocate('program'), createBuffer: () => allocate('buffer'),
      deleteShader: resource => deleted.push(resource), deleteProgram: resource => deleted.push(resource), deleteBuffer: resource => deleted.push(resource),
      shaderSource() {}, compileShader() {}, attachShader() {}, linkProgram() {}, useProgram() {}, bindBuffer() {}, bufferData() {},
      getShaderParameter: () => !control.failCompile, getProgramParameter: () => true,
      getShaderInfoLog: () => 'Expected shader compilation failure', getProgramInfoLog: () => '',
      getAttribLocation: () => 0, getUniformLocation: (_program, name) => name,
      enableVertexAttribArray() {}, vertexAttribPointer() {}, viewport() {},
      uniform1f: (name, value) => { uniforms[name] = value; },
      uniform2f: (name, ...value) => { uniforms[name] = value; },
      uniform3f: (name, ...value) => { uniforms[name] = value; },
      drawArrays: () => draws.push(structuredClone(uniforms)),
      draws, created, deleted,
    };
    return gl;
  };
  const document = Object.assign(new EventTarget(), {
    hidden: false,
    createElement(tag) {
      assert.equal(tag, 'canvas');
      const gl = makeGL();
      const canvas = Object.assign(new EventTarget(), {
        gl, attributes: {}, style: style(), width: 300, height: 150,
        setAttribute(name, value) { this.attributes[name] = value; },
        getContext(name) { assert.equal(name, 'webgl'); return gl; },
        remove() { this.removed = true; },
      });
      canvases.push(canvas); return canvas;
    },
  });
  const globals = {
    document, window, innerHeight: 800, devicePixelRatio: 1,
    matchMedia: query => query.includes('prefers-reduced-motion') ? reduced : fine,
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    requestAnimationFrame: callback => { frames.set(++frameId, callback); return frameId; },
    cancelAnimationFrame: id => frames.delete(id),
    IntersectionObserver: observers ? class {
      constructor(callback) { this.callback = callback; intersections.push(this); }
      observe(target) { this.target = target; }
      disconnect() { this.disconnected = true; }
    } : undefined,
    ResizeObserver: observers ? class {
      constructor(callback) { this.callback = callback; resizes.push(this); }
      observe(target) { this.target = target; }
      disconnect() { this.disconnected = true; }
    } : undefined,
  };
  const restore = Object.entries(globals).map(([name, value]) => {
    const old = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    return () => old ? Object.defineProperty(globalThis, name, old) : delete globalThis[name];
  });
  const instance = mountInkDepth(root, { motion }); instances.push(instance);
  t.after(() => { instances.forEach(value => value?.destroy()); restore.forEach(fn => fn()); });
  const move = (fields = {}, target = root) => target.dispatchEvent(event('pointermove', { pointerType: 'mouse', clientX: 310, clientY: 120, ...fields }));
  const advance = () => { clock += 50; const pending = [...frames.values()]; frames.clear(); pending.forEach(callback => callback(clock)); };
  return { root, instance, canvas: root.canvas, gl: root.canvas.gl, document, window, reduced, fine, frames, canvases,
    intersections, resizes, control, geometryWrites, move, advance,
    visible(value) { root.top = value ? 20 : 900; intersections[0]?.callback([{ isIntersecting: value }]); },
    mountAnother() {
      const other = Object.assign(new EventTarget(), { dataset: { inkDepth: 'ochre' }, style: style(),
        getBoundingClientRect: () => ({ left: 0, top: 0, bottom: 300, width: 300, height: 300 }),
        append(canvas) { this.canvas = canvas; } });
      instances.push(mountInkDepth(other)); return other;
    },
  };
}

test('Ink Depth paints a still print once and pointer activity only changes shader density', t => {
  const f = fixture(t);
  assert.equal(f.gl.draws.length, 1);
  assert.equal(f.root.dataset.depthReady, 'true');
  assert.equal(f.root.dataset.depthMotion, 'still');
  assert.equal(f.canvas.attributes['aria-hidden'], 'true');
  assert.equal(f.frames.size, 0, 'the initial print has no idle render loop');
  const bounds = f.root.getBoundingClientRect(), original = f.gl.draws[0];
  f.move(); assert.equal(f.frames.size, 1); f.advance();
  assert.equal(f.root.dataset.depthMotion, 'active');
  const active = f.gl.draws.at(-1);
  assert.ok(active.uPressure > 0);
  assert.ok(active.uTime > original.uTime);
  assert.deepEqual(active.uPointer, [.5, .75]);
  assert.deepEqual(f.root.getBoundingClientRect(), bounds);
  assert.deepEqual(f.geometryWrites, [], 'the renderer never transforms the content or its canvas');
  let frames = 0;
  while (f.frames.size && frames++ < 400) f.advance();
  assert.ok(frames < 400, 'a stationary pointer must let the print settle');
  assert.equal(f.frames.size, 0);
  assert.equal(f.root.dataset.depthMotion, 'still');
  assert.equal(f.gl.draws.at(-1).uPressure, 0);
});

test('touch input, reduced motion and coarse pointers keep the print static without cancelling native input', t => {
  const f = fixture(t, { reducedMotion: true });
  assert.equal(f.gl.draws.length, 1); f.move(); assert.equal(f.frames.size, 0);
  f.reduced.matches = false; f.reduced.dispatchEvent(event('change'));
  assert.equal(f.frames.size, 0, 'enabling motion does not autoplay');
  f.move({ pointerType: 'touch' }); assert.equal(f.frames.size, 0);
  for (const type of ['click', 'keydown', 'pointermove']) {
    const native = event(type, { pointerType: 'touch', key: 'Enter' });
    assert.equal(f.root.dispatchEvent(native), true); assert.equal(native.defaultPrevented, false);
  }
  f.move(); f.advance(); assert.ok(f.frames.size > 0);
  f.fine.matches = false; f.fine.dispatchEvent(event('change'));
  assert.equal(f.frames.size, 0); assert.equal(f.root.dataset.depthMotion, 'still');
  assert.equal(f.gl.draws.at(-1).uPressure, 0);
  f.move(); assert.equal(f.frames.size, 0);
  f.fine.matches = true; f.fine.dispatchEvent(event('change'));
  f.instance.setMotion(false); f.move(); assert.equal(f.frames.size, 0);
  f.instance.setMotion(true); assert.equal(f.frames.size, 0);
  f.move(); f.advance();
  f.reduced.matches = true; f.reduced.dispatchEvent(event('change'));
  assert.equal(f.frames.size, 0); assert.equal(f.gl.draws.at(-1).uPressure, 0);
});

test('hidden, offscreen and BFCache pages stop and return without replaying old interaction', t => {
  const f = fixture(t);
  const resumeStill = () => {
    assert.equal(f.frames.size, 0);
    assert.equal(f.root.dataset.depthMotion, 'still');
    assert.equal(f.gl.draws.at(-1).uPressure, 0);
  };
  f.move(); f.advance();
  f.document.hidden = true; f.document.dispatchEvent(event('visibilitychange'));
  assert.equal(f.frames.size, 0);
  const hiddenDraws = f.gl.draws.length; f.move(); f.advance(); assert.equal(f.gl.draws.length, hiddenDraws);
  f.document.hidden = false; f.document.dispatchEvent(event('visibilitychange')); resumeStill();
  f.move(); f.advance(); f.visible(false); assert.equal(f.frames.size, 0);
  const offscreenDraws = f.gl.draws.length; f.move(); f.advance(); assert.equal(f.gl.draws.length, offscreenDraws);
  f.visible(true); resumeStill();
  f.move(); f.advance(); f.window.dispatchEvent(event('pagehide', { persisted: true }));
  assert.equal(f.frames.size, 0); assert.notEqual(f.canvas.removed, true);
  f.window.dispatchEvent(event('pageshow', { persisted: true })); resumeStill();
  f.move(); assert.ok(f.frames.size > 0, 'fresh input still works after page restoration');
});

test('scroll fallback and resizing clear old pointer pressure without starting motion', t => {
  const f = fixture(t, { observers: false });
  f.move(); f.advance(); f.root.top = 900; f.window.dispatchEvent(event('scroll'));
  assert.equal(f.frames.size, 0);
  f.root.top = 20; f.window.dispatchEvent(event('scroll'));
  assert.equal(f.frames.size, 0); assert.equal(f.gl.draws.at(-1).uPressure, 0);
  f.move(); f.advance(); f.window.dispatchEvent(event('resize'));
  assert.equal(f.frames.size, 0); assert.equal(f.gl.draws.at(-1).uPressure, 0);
});

test('context loss reveals fallback, then a replacement static frame restores availability', t => {
  const f = fixture(t);
  f.move(); f.advance();
  const loss = event('webglcontextlost'); f.canvas.dispatchEvent(loss);
  assert.equal(loss.defaultPrevented, true);
  assert.equal(f.root.dataset.depthReady, undefined); assert.equal(f.frames.size, 0);
  const oldDraws = f.gl.draws.length; f.move(); f.advance(); assert.equal(f.gl.draws.length, oldDraws);
  f.canvas.dispatchEvent(event('webglcontextrestored'));
  assert.equal(f.root.dataset.depthReady, 'true'); assert.equal(f.frames.size, 0);
  assert.equal(f.gl.draws.at(-1).uPressure, 0);
  assert.equal(f.gl.created.filter(resource => resource.type === 'program').length, 2);
  f.move(); f.advance(); assert.ok(f.frames.size > 0);
});

test('shader failure leaves one surface on fallback while another surface can render', t => {
  const f = fixture(t, { failCompile: true });
  assert.equal(f.root.dataset.depthReady, undefined); assert.equal(f.gl.draws.length, 0);
  assert.equal(f.frames.size, 0); assert.equal(f.gl.deleted.length, f.gl.created.length);
  f.move(); assert.equal(f.frames.size, 0, 'a failed surface does not retry indefinitely');
  f.control.failCompile = false;
  const other = f.mountAnother();
  assert.equal(other.dataset.depthReady, 'true'); assert.equal(other.canvas.gl.draws.length, 1);
  assert.equal(f.root.dataset.depthReady, undefined, 'the failed surface stays on its original fallback');
});

test('destroy disconnects observers, frees GPU resources and removes all interaction hooks', t => {
  const f = fixture(t);
  f.move(); f.advance();
  f.instance.destroy(); f.instance.destroy();
  assert.equal(f.frames.size, 0); assert.equal(f.canvas.removed, true);
  assert.equal(f.root.dataset.depthReady, undefined); assert.equal(f.root.dataset.depthMotion, undefined);
  assert.ok(f.intersections.every(observer => observer.disconnected));
  assert.ok(f.resizes.every(observer => observer.disconnected));
  assert.deepEqual(new Set(f.gl.deleted), new Set(f.gl.created));
  assert.equal(f.gl.deleted.length, f.gl.created.length, 'each allocated resource is disposed once');
  const draws = f.gl.draws.length;
  f.move(); f.reduced.dispatchEvent(event('change')); f.window.dispatchEvent(event('pageshow'));
  f.document.dispatchEvent(event('visibilitychange')); f.canvas.dispatchEvent(event('webglcontextrestored')); f.advance();
  assert.equal(f.frames.size, 0); assert.equal(f.gl.draws.length, draws);
});
