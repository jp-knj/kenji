import test from 'node:test';
import assert from 'node:assert/strict';
import { createContext } from 'node:vm';
import { loadModule } from './helpers/modules.mjs';

async function fixture({ mobile = false, compile = true, upload = true, deferred = false, native = 'unsupported' } = {}) {
  const captured = [], revoked = [], images = [], programs = new Set(), textures = new Set(), draws = [];
  const copies = [], nativeCaptures = [];
  const attributes = [
    { viewBox:'0 0 1260 952', preserveAspectRatio:'xMinYMin slice', class:'hero-graphic', style:'--letter-duration:600ms' },
    { 'data-glyph-position':'', transform:'translate(636 0)', class:'hero-graphic-a', style:'--glyph-y:504px' },
    { class:'hero-letter', style:'--letter:3' },
    { d:'M0 0H200V220Z', class:'orange' },
  ];
  const styles = ['none', mobile ? 'matrix(2, 0, 0, 2, 0, 504)' : 'matrix(1, 0, 0, 1, 636, 0)', 'none', 'none'];
  const originals = attributes.map((attrs, index) => ({
    index, hasAttribute:key => key in attrs,
  }));
  const source = originals[0];
  source.getBoundingClientRect = () => ({ width:mobile ? 300 : 1000, height:mobile ? 300 * 952 / 1260 : 1000 * 220 / 1260 });
  source.querySelectorAll = () => originals.slice(1);
  source.cloneNode = () => {
    const nodes = attributes.map(attrs => {
      const attributes = { ...attrs };
      return { attributes, setAttribute:(k,v) => { attributes[k] = v; }, removeAttribute:k => { delete attributes[k]; } };
    });
    nodes[0].querySelectorAll = () => nodes.slice(1); copies.push(nodes); return nodes[0];
  };
  let contextsReleased = 0;
  const gl = new Proxy({ NO_ERROR:0,
    isContextLost:() => false, getExtension:() => ({ loseContext:() => { contextsReleased++; } }),
    createProgram:() => { const p = {}; programs.add(p); return p; }, deleteProgram:p => programs.delete(p),
    createShader:() => ({}), getShaderParameter:() => compile, getProgramParameter:() => true,
    createTexture:() => { const t = {}; textures.add(t); return t; }, deleteTexture:t => textures.delete(t),
    getError:() => upload ? 0 : 1, getUniformLocation:(_,name) => name,
    drawArrays:() => draws.push(1), texImage2D:() => captured.push('upload'),
  }, { get:(target, key) => target[key] ?? (/^[A-Z_0-9]+$/.test(key) ? key : () => {}) });
  let removed = 0, failed = 0;
  const canvas = Object.assign(new EventTarget(), { dataset:{}, setAttribute() {},
    getContext:() => gl, remove:() => { removed++; } });
  const context = createContext({
    document:{ createElement:() => canvas }, devicePixelRatio:2,
    getComputedStyle:node => ({ transform:styles[node.index], getPropertyValue:name => ({
      fill:node.index === 3 ? 'rgb(240, 82, 43)' : 'rgb(246, 243, 234)',
      'fill-rule':'evenodd', 'fill-opacity':'1', stroke:'none', 'stroke-width':'1px', 'stroke-opacity':'1',
    })[name] }),
    URL:{ createObjectURL:() => 'blob:logo', revokeObjectURL:url => revoked.push(url) },
    Blob:class {}, XMLSerializer:class { serializeToString(clone) { return JSON.stringify(clone.attributes); } },
    Image:class { constructor() { images.push(this); } decode() {
      if (deferred) return new Promise(resolve => { this.resolve = resolve; });
      return Promise.resolve();
    } },
  });
  const module = await loadModule(new URL('../../src/scripts/logo-hover-renderer.js', import.meta.url), context, {
    './html-canvas-texture.js': { createHTMLCanvasTexture() {
      if (native === 'unsupported') return null;
      let resolve;
      const capture = { image:{native:true}, destroyed:false,
        ready: native === 'pending' ? new Promise(r => {resolve = r;}) : Promise.resolve(native === 'success'),
        destroy() { this.destroyed = true; resolve?.(false); },
      };
      nativeCaptures.push(capture); return capture;
    } },
  });
  const renderer = module.namespace.createLogoHoverRenderer(source, () => { failed++; });
  return { renderer, canvas, copies, nativeCaptures, captured, revoked, images, programs, textures, draws, removed:() => removed,
    failed:() => failed, contextsReleased:() => contextsReleased };
}

for (const mobile of [false, true]) test(`SVG snapshot retains ${mobile ? 'two-row' : 'one-row'} placement and original color without entrance styles`, async () => {
  const f = await fixture({ mobile }); assert.equal(await f.renderer.ready,true);
  const [svg, glyph, letter, path] = f.copies[0].map(node => node.attributes);
  assert.equal(svg.viewBox,'0 0 1260 952');
  assert.equal(svg.preserveAspectRatio,'xMinYMin slice');
  assert.ok(Math.abs(Number(svg.height) / Number(svg.width) - (mobile ? 952 / 1260 : 220 / 1260)) < .00001);
  assert.equal(glyph.transform, mobile ? 'matrix(2, 0, 0, 2, 0, 504)' : 'matrix(1, 0, 0, 1, 636, 0)');
  assert.equal(path.fill,'rgb(240, 82, 43)'); assert.equal(path['fill-rule'],'evenodd');
  assert.equal(letter.style,undefined); assert.equal(letter.class,undefined);
  assert.ok(f.canvas.width <= 1600); assert.ok(f.canvas.height <= 950);
  assert.equal(f.draws.length,0); assert.equal(f.renderer.draw(.1,new Float32Array(16)),true);
  assert.equal(f.draws.length,1); assert.deepEqual(f.revoked,['blob:logo']);
  f.renderer.destroy(); f.renderer.destroy();
  assert.equal(f.programs.size,0); assert.equal(f.textures.size,0); assert.equal(f.removed(),1);
  assert.equal(f.contextsReleased(),1);
});

test('shader and texture failures release all allocated GPU resources', async () => {
  for (const options of [{ compile:false }, { upload:false }]) {
    const f = await fixture(options);
    if (f.renderer) assert.equal(await f.renderer.ready,false);
    else assert.equal(options.compile,false);
    assert.equal(f.programs.size,0); assert.equal(f.textures.size,0);
  }
});

test('late decode after destroy never uploads; context loss returns control to native SVG', async () => {
  const stale = await fixture({ deferred:true }); stale.renderer.destroy(); stale.images[0].resolve();
  assert.equal(await stale.renderer.ready,false); assert.equal(stale.captured.length,0);
  assert.deepEqual(stale.revoked,['blob:logo']);
  const lost = await fixture(); await lost.renderer.ready;
  lost.canvas.dispatchEvent(new Event('webglcontextlost'));
  assert.equal(lost.failed(),1); assert.equal(lost.programs.size,0); assert.equal(lost.textures.size,0);
  assert.equal(lost.renderer.draw(.2,new Float32Array(16)),false);
});


test('native DOM capture supplies the logo texture without SVG serialization or Image decoding', async () => {
  const f = await fixture({native:'success'});
  assert.equal(await f.renderer.ready, true);
  assert.equal(f.canvas.dataset.rasterSource, 'html-in-canvas');
  assert.equal(f.copies.length, 0); assert.equal(f.images.length, 0);
  assert.equal(f.captured.length, 1);
  f.renderer.destroy();
  assert.equal(f.nativeCaptures[0].destroyed, true);
});

test('failed native capture falls back to the existing SVG rendering', async () => {
  const f = await fixture({native:'failure'});
  assert.equal(await f.renderer.ready, true);
  assert.equal(f.canvas.dataset.rasterSource, 'legacy');
  assert.equal(f.copies.length, 1); assert.equal(f.images.length, 1);
  f.renderer.destroy();
});

test('destroying a pending native capture resolves readiness without starting the fallback', async () => {
  const f = await fixture({native:'pending'});
  f.renderer.destroy();
  assert.equal(await f.renderer.ready, false);
  assert.equal(f.copies.length, 0); assert.equal(f.images.length, 0);
  assert.equal(f.captured.length, 0); assert.equal(f.textures.size, 0);
});
