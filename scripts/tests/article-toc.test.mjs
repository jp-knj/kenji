import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source = readFileSync(new URL('../../src/scripts/article-toc.js', import.meta.url), 'utf8');
function fixture(wide = false) {
  const toc = {tagName:'DETAILS', open:false};
  const desktop = Object.assign(new EventTarget(), {matches:wide});
  const window = Object.assign(new EventTarget(), {matchMedia:()=>desktop});
  runInNewContext(source, {document:{currentScript:{previousElementSibling:toc}}, window});
  const resize = wide => {desktop.matches=wide; desktop.dispatchEvent(new Event('change'));};
  const hide = persisted => window.dispatchEvent(Object.assign(new Event('pagehide'), {persisted}));
  return {toc, desktop, window, resize, hide};
}

test('the native TOC starts closed on mobile and open on desktop',()=>{
  assert.equal(fixture().toc.open,false);
  assert.equal(fixture(true).toc.open,true);
});

test('breakpoint changes update the TOC while history restores the reader’s disclosure choice',()=>{
  const f=fixture();
  f.toc.open=true;
  f.window.dispatchEvent(new Event('pageshow'));
  assert.equal(f.toc.open,true);
  f.resize(true); assert.equal(f.toc.open,true);
  f.toc.open=false;
  f.resize(true); assert.equal(f.toc.open,false);
  f.resize(false); assert.equal(f.toc.open,false);
  f.desktop.matches=true;
  f.window.dispatchEvent(new Event('pageshow'));
  assert.equal(f.toc.open,true);
});

test('BFCache keeps responsive behavior and a discarded page releases its listeners',()=>{
  const f=fixture();
  f.hide(true); f.resize(true); assert.equal(f.toc.open,true);
  f.hide(false); f.resize(false); assert.equal(f.toc.open,true);
  f.window.dispatchEvent(new Event('pageshow'));
  assert.equal(f.toc.open,true);
});
