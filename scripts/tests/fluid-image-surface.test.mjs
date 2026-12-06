import test from 'node:test';
import assert from 'node:assert/strict';
import { createFluidImageSurface, createFluidMesh } from '../../src/scripts/fluid-image-surface.js';

function fixture(t, { unavailable = false, compileFails = false, drawFails = false, uploadFails = false, text = false, print = false } = {}) {
  const calls = {buffers: [], uploads: [], uniforms: new Map(), draws: 0, deleted: [], contexts: 0, released: 0};
  let lost = false;
  const gl = new Proxy({
    createShader: () => ({}), createProgram: () => ({}), createBuffer: () => ({}), createTexture: () => ({}),
    getShaderParameter: () => !compileFails, getShaderInfoLog: () => 'Shader failed',
    getProgramParameter: () => true, getAttribLocation: () => 0, getUniformLocation: (_, name) => name,
    NO_ERROR: 0, getError: () => uploadFails ? 1 : 0,
    bufferData: (_, array) => calls.buffers.push(array),
    texImage2D: (...args) => calls.uploads.push(args.at(-1)),
    uniform1f: (name, value) => calls.uniforms.set(name, value),
    uniform2f: (name, ...values) => calls.uniforms.set(name, values),
    drawElements: (_, count) => { if (drawFails) throw new Error('GPU failure'); calls.draws++; assert.equal(count, 48 * 32 * 6); },
    isContextLost: () => lost,
    getExtension: () => ({loseContext() { calls.released++; lost = true; }}),
    deleteBuffer: value => calls.deleted.push(value), deleteProgram: value => calls.deleted.push(value), deleteTexture: value => calls.deleted.push(value),
  }, {get(target, key) { return key in target ? target[key] : /^[A-Z_0-9]+$/.test(key) ? key : () => {}; }});
  let liveCanvas;
  const makeCanvas = () => Object.assign(new EventTarget(), {style: {}, getContext(type) {
    calls.contexts++; lost = false; assert.equal(type, 'webgl2'); return unavailable ? null : gl;
  }, cloneNode: makeCanvas, replaceWith(next) { liveCanvas = next; }});
  const canvas = liveCanvas = makeCanvas();
  const image = Object.assign(new EventTarget(), {tagName: 'IMG', complete: true, naturalWidth: 1200, naturalHeight: 800, src: '/first.webp'});
  const transition = {dataset: {}, width: 600, height: 400};
  const printed = {width:900, height:600, dataset:{printRevision:'1'}};
  const content = {textContent:'Water Field', dataset:print ? {sharedPrint:'photo'} : {},
    querySelector: selector => selector === 'img, svg' ? image
      : selector === '.shared-print-layer' ? printed : text ? null : transition};
  const root = {dataset: text ? {fluidText:''} : {}, clientWidth: 600, clientHeight: 400,
    getBoundingClientRect: () => ({left:0,top:0,width:root.clientWidth,height:root.clientHeight}),
    querySelector: selector => selector === '[data-fluid-canvas]' ? liveCanvas : content};
  const style = {filter:'saturate(0.6)', mixBlendMode:'normal', opacity:'1', color:'#091d70', fontStyle:'normal', fontWeight:'550', fontSize:'100px', fontFamily:'Syne', letterSpacing:'-3px'};
  const nodes = [{textContent:'Water Field', parentElement:content}];
  const globals = {getComputedStyle: element => {
    // FluidSurface hides the native text only after its replacement is ready.
    if (element === content && root.dataset.fluidReady === 'true') return {...style, opacity:'0'};
    return element.style || style;
  }, devicePixelRatio: 3};
  if (text) Object.assign(globals, {NodeFilter:{SHOW_TEXT:4}, document:{fonts:{ready:Promise.resolve()},
    createElement:() => ({getContext:() => ({scale() {}, measureText:() => ({fontBoundingBoxAscent:80,fontBoundingBoxDescent:20}), fillText() {}, strokeText() {}})}),
    createTreeWalker:() => { let i=0; return {nextNode:() => nodes[i++]}; },
    createRange:() => ({setStart() {}, setEnd() {}, getBoundingClientRect:() => ({left:0,top:0,width:10,height:100})}),
  }});
  const previous = Object.fromEntries(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  Object.entries(globals).forEach(([key, value]) => Object.defineProperty(globalThis, key, {value, configurable: true}));
  let ready = 0;
  const surface = createFluidImageSurface(root, {onReady: () => ready++});
  const pose = {time: 1, bend: .8, energy: .6, x: .2, y: -.1};
  t.after(() => {
    surface.destroy();
    Object.entries(previous).forEach(([key, descriptor]) => descriptor
      ? Object.defineProperty(globalThis, key, descriptor) : delete globalThis[key]);
  });
  return {surface, root, content, printed, image, canvas, transition, calls, pose, style, nodes,
    lose() { lost = true; const e = new Event('webglcontextlost', {cancelable: true}); canvas.dispatchEvent(e); return e; },
    restore() { lost = false; canvas.dispatchEvent(new Event('webglcontextrestored')); },
    ready: () => ready,
  };
}

test('the cloth mesh tiles the texture with non-degenerate, consistently wound triangles', () => {
  const {vertices, indices} = createFluidMesh();
  assert.equal(vertices.length, 49 * 33 * 2);
  assert.ok(vertices.every(value => value >= 0 && value <= 1));
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.slice(i, i + 3).map(index => index * 2);
    const cross = (vertices[b] - vertices[a]) * (vertices[c + 1] - vertices[a + 1])
      - (vertices[b + 1] - vertices[a + 1]) * (vertices[c] - vertices[a]);
    assert.ok(cross < 0);
  }
});

test('text uses one cached texture, refreshes hover color and sizing, and omits stipple', async t => {
  const f = fixture(t, {text:true});
  assert.equal(f.surface.render(f.pose), false, 'Native text remains while fonts finish loading');
  await Promise.resolve();
  assert.equal(f.surface.render(f.pose), true);
  assert.equal(f.calls.uniforms.get('u_stipple'), 0);
  const original=f.calls.uploads[0];
  for (let i=0;i<10;i++) f.surface.render({...f.pose,time:i});
  assert.equal(f.calls.uploads.length,1);
  f.style.color='#2f57d8'; f.surface.render(f.pose);
  assert.equal(f.calls.uploads.length,2);
  assert.notEqual(f.calls.uploads.at(-1),original);
  f.root.clientWidth=320; f.surface.render(f.pose);
  assert.equal(f.calls.uploads.length,3);
  f.surface.reset();
  assert.equal(f.root.dataset.fluidReady,undefined);
});

for (const opacity of ['1', '.65']) test(`text stays visible across animation frames when its native source is hidden (opacity ${opacity})`, async t => {
  const f = fixture(t, {text:true});
  f.style.opacity = opacity;
  await Promise.resolve();
  assert.equal(f.surface.render(f.pose), true);
  assert.equal(getComputedStyle(f.content).opacity, '0', 'The successful frame hides the native text');
  assert.equal(f.canvas.style.opacity, opacity);
  for (let frame = 1; frame <= 12; frame++) {
    assert.equal(f.surface.render({...f.pose, time:frame / 30}), true);
    assert.equal(f.canvas.style.opacity, opacity, 'Later frames keep the text visible');
  }
  f.surface.reset();
  assert.equal(getComputedStyle(f.content).opacity, opacity, 'Settling restores the native text');
  f.style.opacity = '.8';
  f.surface.render(f.pose);
  f.surface.render({...f.pose, time:2});
  assert.equal(f.canvas.style.opacity, '.8', 'A new motion captures the visible source opacity');
});

test('one text plane refreshes descendant fill, outline and font changes independently', async t => {
  const f = fixture(t, {text:true});
  const titleStyle = {...f.style, color:'transparent', webkitTextStrokeWidth:'.65px', webkitTextStrokeColor:'#2f57d8'};
  f.nodes.push({textContent:'記事のタイトル', parentElement:{style:titleStyle}});
  await Promise.resolve();
  f.surface.render(f.pose);
  assert.equal(f.calls.uploads.length,1);
  titleStyle.color='#2f57d8'; f.surface.render(f.pose);
  assert.equal(f.calls.uploads.length,2,'Hover on a nested title updates its fill');
  titleStyle.webkitTextStrokeWidth='0px'; f.surface.render(f.pose);
  assert.equal(f.calls.uploads.length,3,'Breakpoint changes update the outline');
  titleStyle.fontWeight='650'; f.surface.render(f.pose);
  assert.equal(f.calls.uploads.length,4);
  f.surface.render(f.pose);
  assert.equal(f.calls.uploads.length,4,'Unchanged text is not rasterized on every frame');
});

test('offscreen disposal releases the GPU context and supports a fresh text renderer', async t => {
  const f = fixture(t, {text:true});
  await Promise.resolve();
  assert.equal(f.surface.render(f.pose),true);
  f.surface.destroy();
  assert.equal(f.calls.released,1);
  assert.notEqual(f.root.querySelector('[data-fluid-canvas]'),f.canvas);
  const next=createFluidImageSurface(f.root);
  await Promise.resolve();
  assert.equal(next.render(f.pose),true);
  next.destroy();
  assert.equal(f.calls.released,2);
});

test('WebGL2 uploads the mesh and photograph once, then moves it with uniforms at bounded resolution', t => {
  const f = fixture(t);
  assert.equal(f.calls.contexts, 0, 'GPU allocation is lazy');
  assert.equal(f.surface.render(f.pose), true);
  assert.equal(f.root.dataset.fluidReady, 'true');
  assert.equal(f.canvas.style.filter, 'saturate(0.6)');
  assert.equal(f.canvas.width, (600 + 48) * 1.5);
  assert.deepEqual(f.calls.uniforms.get('u_crop'), [1, 1]);
  assert.equal(f.calls.uniforms.get('u_bend'), .8);
  for (let i = 0; i < 20; i++) f.surface.render({...f.pose, time: i / 30});
  assert.equal(f.calls.contexts, 1);
  assert.equal(f.calls.buffers.length, 2);
  assert.equal(f.calls.uploads.length, 1);
  f.root.clientWidth = 4000; f.root.clientHeight = 3000; f.surface.render(f.pose);
  assert.ok(f.canvas.width * f.canvas.height <= 1_203_000);
  f.surface.reset(); assert.equal(f.root.dataset.fluidReady, undefined);
});

test('Journal image changes and ink transitions replace the texture without stale frames', t => {
  const f = fixture(t); f.surface.render(f.pose);
  f.image.src = '/second.webp'; f.image.complete = false;
  assert.equal(f.surface.render(f.pose), false);
  assert.equal(f.root.dataset.fluidReady, undefined);
  f.image.complete = true; f.surface.render(f.pose);
  assert.equal(f.calls.uploads.length, 2);
  f.transition.dataset.running = 'true';
  f.surface.render(f.pose); f.surface.render(f.pose);
  assert.equal(f.calls.uploads.at(-1), f.transition);
  delete f.transition.dataset.running; f.surface.render(f.pose);
  assert.equal(f.calls.uploads.at(-1), f.image);
});

test('cloth preserves printed ink and uploads only new print frames, including recovery to the photograph', t => {
  const f = fixture(t, {print:true});
  f.style.filter = 'grayscale(1)';
  f.surface.render(f.pose);
  assert.equal(f.calls.uploads.at(-1), f.image);
  assert.equal(f.canvas.style.filter, 'grayscale(1)');
  f.content.dataset.printReady = 'true';
  f.style.opacity = '0';
  f.surface.render(f.pose);
  assert.equal(f.calls.uploads.at(-1), f.printed);
  assert.equal(f.canvas.style.filter, 'none');
  assert.equal(f.canvas.style.opacity, '1', 'Hidden native sources do not hide the printed cloth');
  assert.deepEqual(f.calls.uniforms.get('u_crop'), [1, 1]);
  assert.deepEqual(f.calls.uniforms.get('u_cropOrigin'), [0, 0]);
  f.surface.render(f.pose);
  assert.equal(f.calls.uploads.length, 2, 'An unchanged print is cached');
  f.printed.dataset.printRevision = '2';
  f.surface.render(f.pose);
  assert.equal(f.calls.uploads.length, 3, 'Moving pigment refreshes the same canvas texture');
  f.root.clientWidth = 320; f.root.clientHeight = 400;
  f.surface.render(f.pose);
  assert.deepEqual(f.calls.uniforms.get('u_crop'), [1, 1], 'The print already includes its photograph crop');
  delete f.content.dataset.printReady; f.style.opacity = '1';
  f.surface.render(f.pose);
  assert.equal(f.calls.uploads.at(-1), f.image);
  assert.equal(f.canvas.style.filter, 'grayscale(1)');
  assert.equal(f.canvas.style.opacity, '1');
});

test('cloth preserves an off-center photograph crop during motion and resizing', t => {
  const f = fixture(t);
  f.style.objectPosition = '20% 75%';
  f.root.clientWidth = 300; f.root.clientHeight = 600;
  assert.equal(f.surface.render(f.pose), true);
  assert.deepEqual(f.calls.uniforms.get('u_crop'), [1 / 3, 1]);
  assert.ok(Math.abs(f.calls.uniforms.get('u_cropOrigin')[0] - 2 / 15) < 1e-8);
  assert.equal(f.calls.uniforms.get('u_cropOrigin')[1], 0);
  f.root.clientWidth = 1200; f.root.clientHeight = 400;
  f.surface.render(f.pose);
  assert.deepEqual(f.calls.uniforms.get('u_crop'), [1, .5]);
  assert.deepEqual(f.calls.uniforms.get('u_cropOrigin'), [0, .375]);
});

test('collage panels preserve their grayscale and CSS crop through motion and resizing', t => {
  const f = fixture(t);
  Object.assign(f.root.dataset, {fluidCrop:'element', fluidStipple:'0'});
  f.style.filter = 'grayscale(1)';
  f.root.clientWidth = 400; f.root.clientHeight = 300;
  let imageBounds = {left:-800, top:-500, width:1200, height:800};
  f.image.getBoundingClientRect = () => imageBounds;
  assert.equal(f.surface.render(f.pose), true);
  assert.equal(f.canvas.style.filter, 'grayscale(1)');
  assert.equal(f.calls.uniforms.get('u_stipple'), 0);
  assert.deepEqual(f.calls.uniforms.get('u_crop'), [1 / 3, .375]);
  assert.deepEqual(f.calls.uniforms.get('u_cropOrigin'), [2 / 3, .625]);
  f.root.clientWidth = 200; f.root.clientHeight = 150;
  imageBounds = {left:-400, top:-250, width:600, height:400};
  f.surface.render(f.pose);
  assert.deepEqual(f.calls.uniforms.get('u_crop'), [1 / 3, .375]);
  assert.deepEqual(f.calls.uniforms.get('u_cropOrigin'), [2 / 3, .625]);
  // A changed panel alignment also updates the crop without a texture upload.
  imageBounds.left = -300;
  f.surface.render(f.pose);
  assert.deepEqual(f.calls.uniforms.get('u_cropOrigin'), [.5, .625]);
  assert.equal(f.calls.uploads.length, 1);
});

test('context loss immediately restores the original image and can recreate GPU resources', t => {
  const f = fixture(t); f.surface.render(f.pose);
  assert.equal(f.lose().defaultPrevented, true);
  assert.equal(f.root.dataset.fluidReady, undefined);
  assert.equal(f.surface.render(f.pose), false);
  f.restore(); assert.equal(f.ready(), 1);
  assert.equal(f.surface.render(f.pose), true);
  assert.equal(f.calls.contexts, 2);
  f.surface.destroy();
  assert.equal(f.root.dataset.fluidReady, undefined);
  assert.equal(f.surface.render(f.pose), false);
});

for (const failure of [{unavailable: true}, {compileFails: true}, {drawFails: true}, {uploadFails: true}]) {
  test(`GPU failure preserves the original image: ${JSON.stringify(failure)}`, t => {
    const f = fixture(t, failure);
    assert.equal(f.surface.render(f.pose), false);
    assert.equal(f.root.dataset.fluidReady, undefined);
    assert.equal(f.surface.render(f.pose), false);
    assert.equal(f.calls.contexts, 1, 'Failures do not start a retry loop');
  });
}
