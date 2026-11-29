// WebGL API/lifecycle contract tests. These do not substitute for running GLSL on a GPU.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createPhotoParticleRenderer} from '../../src/scripts/photo-particle-renderer.js';

function fixture(options = {}) {
  const live = new Set(), uploads = [], draws = [], errors = [], stores = [], uniforms = {};
  let id = 0, boundTexture, currentProgram, reads = 0, lost = false, error = 0;
  const allocate = kind => { const object = {kind, id: ++id}; live.add(object); return object; };
  const dispose = object => { assert.ok(live.delete(object), 'Release each GPU handle exactly once'); };
  const gl = {
    NO_ERROR: 0, isContextLost: () => lost,
    getError() { reads++; const e = error; error = 0; return e; },
    getParameter: () => 2048,
    createProgram: () => allocate('program'), createShader: () => allocate('shader'),
    createTexture() { if (options.noTexture) return null; return allocate('texture'); },
    createVertexArray: () => allocate('vao'),
    deleteProgram: dispose, deleteShader: dispose, deleteTexture: dispose, deleteVertexArray: dispose,
    shaderSource(shader, source) { shader.source = source; }, compileShader() {}, attachShader() {}, detachShader() {}, linkProgram() {},
    getProgramParameter: () => !options.badShader, getProgramInfoLog: () => 'link failure', getShaderInfoLog: () => 'compile failure',
    getUniformLocation: (program, name) => ({program, name}),
    useProgram(p) { currentProgram = p; },
    uniform2f(u, ...v) { uniforms[u.name] = v; }, uniform2i(u, ...v) { uniforms[u.name] = v; },
    uniform1i(u, v) { uniforms[u.name] = v; }, uniform1f(u, v) { uniforms[u.name] = v; },
    uniform4fv(u, v) { uniforms[u.name] = [...v]; },
    bindTexture(_target, texture) { boundTexture = texture; }, texParameteri() {},
    texImage2D(...args) { uploads.push({texture: boundTexture, args}); },
    pixelStorei(...args) { stores.push(args); },
    activeTexture() {}, bindVertexArray() {}, enable() {}, blendFunc() {}, clearColor() {}, clear() {}, viewport() {},
    drawArrays(...args) { draws.push({program: currentProgram, args, uniforms: structuredClone(uniforms), particles: false}); },
    drawArraysInstanced(...args) { draws.push({program: currentProgram, args, uniforms: structuredClone(uniforms), particles: true}); },
  };
  for (const name of ['VERTEX_SHADER', 'FRAGMENT_SHADER', 'LINK_STATUS', 'TEXTURE_2D', 'TEXTURE0', 'TEXTURE1',
    'TEXTURE_MIN_FILTER', 'TEXTURE_MAG_FILTER', 'TEXTURE_WRAP_S', 'TEXTURE_WRAP_T', 'LINEAR', 'NEAREST', 'CLAMP_TO_EDGE',
    'UNPACK_FLIP_Y_WEBGL', 'UNPACK_PREMULTIPLY_ALPHA_WEBGL', 'MAX_TEXTURE_SIZE', 'RGBA', 'RGBA8', 'RGBA32F', 'FLOAT',
    'UNSIGNED_BYTE', 'BLEND', 'ONE', 'ONE_MINUS_SRC_ALPHA', 'TRIANGLE_STRIP', 'COLOR_BUFFER_BIT']) gl[name] = name;
  const canvas = Object.assign(new EventTarget(), {dataset: {}, width: 300, height: 150, getContext(kind) {
    assert.equal(kind, 'webgl2'); return options.unsupported ? null : gl;
  }});
  const images = options.images ?? Array.from({length: 6}, () => ({naturalWidth: 1024, naturalHeight: 1280, dataset: {}}));
  return {canvas, images, live, uploads, draws, stores, errors, get reads() { return reads; },
    create: () => createPhotoParticleRenderer(canvas, images, {onUnavailable: e => errors.push(e)}),
    injectError: () => { error = 1282; },
    lose() { lost = true; canvas.dispatchEvent(new Event('webglcontextlost', {cancelable: true})); },
  };
}
const desktop = {width: 1392, height: 600, cardWidth: 313.6, cardHeight: 392, gap: 72, dpr: 2};

test('WebGL2 batches particles, uploads only on setup/resize and never reads pixels during animation', () => {
  const f = fixture(), renderer = f.create();
  assert.equal(renderer.backend, 'webgl2');
  assert.equal(renderer.resize(desktop), true);
  assert.ok(f.canvas.width * f.canvas.height <= 1_500_000);
  assert.equal(f.uploads.length, 12, 'Six image textures and six static seed grids');
  assert.equal(renderer.render(), true);
  assert.equal(f.canvas.dataset.galleryBackend, 'webgl2');
  const frameDraws = f.draws.length, reads = f.reads;
  assert.ok(frameDraws <= 5);
  assert.ok(f.draws.every(d => d.particles), 'The entire photo is a single instanced-cell surface, with no underlying photo pass');
  assert.ok(f.draws.filter(d => d.particles).every(d => d.args[3] <= 9000 && d.args[3] > 5000));
  for (let i = 0; i < 60; i++) assert.equal(renderer.render({offset: i * .4, time: i / 30}), true);
  assert.equal(f.uploads.length, 12); assert.equal(f.reads, reads, 'No synchronous GPU queries in the frame loop');
  renderer.resize({...desktop, dpr: 1}); assert.equal(f.uploads.length, 12, 'DPR must not recreate seeds or images');
  renderer.resize({width: 366, height: 420, cardWidth: 243.2, cardHeight: 304, gap: 28, dpr: 2});
  assert.equal(f.uploads.length, 18); assert.equal(f.uploads.filter(u => u.args.length === 6).length, 6);
  renderer.destroy(); renderer.destroy(); assert.equal(f.live.size, 0); assert.equal(renderer.render(), false);
});

test('replacement image dimensions and focal points supply the same crop to photos and particles', () => {
  for (const [naturalWidth, naturalHeight, objectX, objectY, expected] of [
    [1600, 900, 0, .5, [0, 0, .45, 1]],
    [1600, 900, 1, .5, [.55, 0, .45, 1]],
    [800, 1600, .5, 1, [0, .375, 1, .625]],
    [1200, 1200, .5, .5, [.1, 0, .8, 1]],
  ]) {
    const image = {naturalWidth, naturalHeight, dataset: {objectX, objectY}};
    const f = fixture({images: [image]}), renderer = f.create();
    renderer.resize({...desktop, cardWidth: 320, cardHeight: 400}); renderer.render();
    assert.equal(f.uploads[0].args.at(-1), image);
    for (const draw of f.draws) assert.deepEqual(draw.uniforms.crop, expected);
    assert.ok(f.draws.every(d => d.particles));
    assert.ok(f.stores.some(([key, value]) => key === 'UNPACK_PREMULTIPLY_ALPHA_WEBGL' && value === true));
    renderer.destroy(); assert.equal(f.live.size, 0);
  }
});

test('pause/reverse frames use identical uniforms and deterministic static seed data', () => {
  const f = fixture(), renderer = f.create(); renderer.resize(desktop);
  renderer.render({offset: 125.4, time: 3.2}); const first = structuredClone(f.draws);
  f.draws.length = 0; renderer.render({offset: 500, time: 12}); f.draws.length = 0;
  renderer.render({offset: 125.4, time: 3.2}); assert.deepEqual(f.draws, first);
  const seeds = f.uploads.filter(u => u.args[2] === 'RGBA32F').map(u => u.args.at(-1));
  const control = fixture(), other = control.create(); other.resize(desktop);
  assert.deepEqual(control.uploads.filter(u => u.args[2] === 'RGBA32F').map(u => u.args.at(-1)), seeds);
  renderer.destroy(); other.destroy();
});

test('partial initialization failures release all GPU resources before handing control back to HTML', () => {
  for (const options of [{unsupported: true}, {badShader: true}, {noTexture: true},
    {images: [{naturalWidth: 4096, naturalHeight: 4096, dataset: {}}]}, {images: []}]) {
    const f = fixture(options); assert.throws(f.create); assert.equal(f.live.size, 0);
    f.lose(); assert.equal(f.errors.length, 0, 'A failed constructor leaves no event listeners');
  }
});

test('failed first paint, invalid layout and lost contexts invoke fallback once and stop GPU work', () => {
  for (const cause of ['paint', 'layout', 'lost']) {
    const f = fixture(), renderer = f.create();
    if (cause === 'layout') assert.equal(renderer.resize({...desktop, width: NaN}), false);
    else {
      renderer.resize(desktop);
      if (cause === 'paint') { f.injectError(); assert.equal(renderer.render(), false); }
      else { renderer.render(); f.lose(); }
    }
    const drawCount = f.draws.length;
    assert.equal(f.errors.length, 1); assert.equal(f.live.size, 0);
    assert.equal(renderer.render(), false); assert.equal(renderer.resize(desktop), false);
    f.lose(); renderer.destroy(); assert.equal(f.errors.length, 1); assert.equal(f.draws.length, drawCount);
  }
});
