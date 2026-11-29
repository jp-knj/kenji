import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext, SourceTextModule} from 'node:vm';

async function fixture({gpu = false, width = 1440, height = 1020, loaded = true} = {}) {
  const canvases = [], box = {left: 0, top: 0, width, height};
  let lost = false;
  const gl = {
    NO_ERROR: 0, uploads: [], positions: [],
    createShader: () => ({}), shaderSource() {}, compileShader() {},
    getShaderParameter: () => true, deleteShader() {},
    createProgram: () => ({}), attachShader() {}, linkProgram() {},
    getProgramParameter: () => true, deleteProgram() {},
    createBuffer: () => ({}), deleteBuffer() {},
    createTexture: () => ({}), deleteTexture() {},
    useProgram() {}, getUniformLocation: (_program, name) => name,
    getAttribLocation: () => 0, uniform1i() {}, uniform2f() {},
    bindTexture() {}, texParameteri() {}, getParameter: () => 4096,
    pixelStorei() {}, texImage2D(...args) { this.uploads.push(args.at(-1)); },
    getError: () => 0, isContextLost: () => lost,
    bindBuffer() {}, bufferData() {},
    bufferSubData(_target, _offset, points) { this.positions = [...points]; },
    viewport() {}, disable() {}, activeTexture() {}, enableVertexAttribArray() {},
    vertexAttribPointer() {}, clearColor() {}, clear() {}, drawElements() {},
  };
  class Canvas extends EventTarget {
    width = 0; height = 0; dataset = {}; parentElement = {classList: {toggle() {}}};
    context = {
      draws: [], transform: [],
      setTransform(...values) { this.transform = values; },
      drawImage(source, ...args) { this.draws.push({source, args, transform: [...this.transform]}); },
      createLinearGradient: () => ({addColorStop() {}}),
      createPattern: () => ({}), fillRect() {},
      save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, clip() {},
    };
    getContext(type) { return type === 'webgl' ? (gpu ? gl : null) : this.context; }
    getBoundingClientRect() { return box; }
  }
  const image = () => Object.assign(new EventTarget(), {complete: true, naturalWidth: 1672, naturalHeight: 941});
  const original = image(), sky = image(), branches = image();
  if (!loaded) { sky.complete = false; branches.complete = false; }
  const canvas = new Canvas();
  const context = createContext({
    document: {createElement() { const canvas = new Canvas(); canvases.push(canvas); return canvas; }},
    window: {devicePixelRatio: 2}, AbortController,
    getComputedStyle: () => ({objectPosition: box.width <= 680 ? '78% 50%' : '50% 50%', filter: 'none'}),
    ResizeObserver: class { observe() {} disconnect() {} },
  });
  const module = new SourceTextModule(readFileSync(new URL('../../src/scripts/image-surface.js', import.meta.url), 'utf8'), {context});
  await module.link(() => {}); await module.evaluate();
  const surface = module.namespace.createImageSurface(canvas, original, {skyImage: sky, foregroundImage: branches});
  let cols = 8, rows = 6, referenceX, referenceY;
  function grid() {
    referenceX = new Float32Array(cols * rows); referenceY = new Float32Array(cols * rows);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      referenceX[y * cols + x] = -64 + x / (cols - 1) * (box.width + 128);
      referenceY[y * cols + x] = -64 + y / (rows - 1) * (box.height + 128);
    }
  }
  grid();
  function render(time, motion = true) {
    canvas.context.draws = [];
    return surface.render({time, motion, frames: time * 30, cols, rows,
      referenceX, referenceY, projectedX: referenceX, projectedY: referenceY,
      imageProjectedX: Float32Array.from(referenceX, x => x + Math.sin(time) * 12),
      imageProjectedY: Float32Array.from(referenceY, y => y + Math.cos(time) * 7)});
  }
  return {surface, canvas, canvases, sky, branches, original, box, render, grid, gl,
    get foreground() { return canvases.find(c => c.context.draws.some(draw => draw.source === branches)); },
    loseContext() {
      lost = true;
      canvases.at(-1).dispatchEvent(new Event('webglcontextlost', {cancelable: true}));
    },
  };
}

test('both renderers move only clean sky and composite a cached, fixed branch layer last', async () => {
  for (const gpu of [false, true]) {
    const f = await fixture({gpu});
    assert.equal(f.render(0), true);
    const foreground = f.foreground;
    const crop = foreground.context.draws[0];
    const firstFlow = f.surface.getState().flow.x;
    const firstVertices = [...f.gl.positions];
    const movingSources = f.canvases.filter(c => c.context.draws.some(draw => draw.source === f.sky));
    assert.equal(movingSources.length, 2, 'Both parts of the repeating strip contain clean sky');
    assert.ok(movingSources.every(c => c.context.draws.every(draw => draw.source !== f.original && draw.source !== f.branches)));
    for (const time of [4, 12, 100, 600]) {
      assert.equal(f.render(time), true);
      const overlay = f.canvas.context.draws.at(-1);
      assert.equal(overlay.source, foreground);
      assert.deepEqual(overlay.args, [0, 0]);
      assert.deepEqual(overlay.transform, [1, 0, 0, 1, 0, 0]);
      assert.equal(f.surface.getState().foreground, 'fixed');
      assert.notEqual(f.surface.getState().flow.x, firstFlow);
      assert.equal(foreground.context.draws.length, 1, 'No branch recrop or redraw during animation');
      assert.deepEqual(foreground.context.draws[0], crop);
    }
    if (gpu) assert.notDeepEqual(f.gl.positions, firstVertices);
    assert.equal(f.surface.getState().backend, gpu ? 'webgl' : 'canvas2d');
    f.surface.destroy();
  }
});

test('the original fallback remains until both layers load, and returns if a layer fails', async () => {
  const f = await fixture({loaded: false});
  assert.equal(f.render(0), false);
  assert.equal(f.surface.getState().ready, false);
  f.sky.complete = true; f.sky.dispatchEvent(new Event('load'));
  assert.equal(f.surface.getState().ready, false);
  f.branches.complete = true; f.branches.dispatchEvent(new Event('load'));
  assert.equal(f.surface.getState().ready, true);
  f.branches.naturalWidth = 0; f.branches.dispatchEvent(new Event('error'));
  assert.equal(f.surface.getState().ready, false);
  assert.equal(f.render(4), false);
  f.surface.destroy();
});

test('portrait crops follow object-position, resizing recrops once, and pause retains both layers', async () => {
  const f = await fixture({width: 390, height: 780});
  assert.equal(f.render(8), true);
  const foreground = f.foreground;
  const [x, y, width, height] = foreground.context.draws[0].args;
  assert.ok(Math.abs(x - (1672 - width) * .78) < 1e-8);
  assert.ok(Math.abs(y - (941 - height) * .5) < 1e-8);
  const phase = f.surface.getState().flow.x;
  f.render(8, false);
  assert.equal(f.surface.getState().flow.x, phase);
  assert.equal(foreground.context.draws.length, 1);
  f.box.width = 1440; f.box.height = 1020; f.grid(); f.surface.resize();
  assert.equal(f.render(8, false), true);
  assert.equal(foreground.context.draws.length, 2);
  const crop = foreground.context.draws.at(-1).args;
  assert.ok(Math.abs(crop[0] - (1672 - crop[2]) * .5) < 1e-8);
  assert.ok(f.canvas.width * f.canvas.height <= 3_005_000);
  f.surface.destroy();
});

test('WebGL context loss retains a fixed foreground on the Canvas2D fallback', async () => {
  const f = await fixture({gpu: true}); f.render(9);
  f.loseContext();
  assert.equal(f.surface.getState().backend, 'canvas2d');
  assert.equal(f.surface.getState().ready, true);
  assert.equal(f.surface.getState().foreground, 'fixed');
  assert.deepEqual(f.canvas.context.draws.at(-1).transform, [1, 0, 0, 1, 0, 0]);
  f.surface.destroy();
});
