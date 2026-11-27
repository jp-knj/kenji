/** API-contract checks: native painting and safe restoration of the same DOM. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, SourceTextModule } from 'node:vm';

async function fixture(options = {}) {
  const config = { native: true, pixels: true, ...options };
  let now = 0, id = 0, document;
  const timers = new Map(), pending = new Set(), canvases = [];
  class Element extends EventTarget {
    children = []; parentElement = null; attributes = new Map(); dataset = {}; style = {}; className = '';
    append(...elements) {
      for (const element of elements) {
        if (element.parentElement && element.contains(document.activeElement)) document.activeElement = null;
        element.remove(); element.parentElement = this; this.children.push(element);
      }
    }
    remove() {
      if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(c => c !== this);
      this.parentElement = null;
    }
    contains(element) { return this === element || this.children.some(c => c.contains(element)); }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    setAttribute(name, value) { this.attributes.set(name, String(value)); if (name === 'content' && config.native) this.content = value; }
    removeAttribute(name) { this.attributes.delete(name); if (name === 'style') this.style = {}; }
    focus() { document.activeElement = this; }
  }
  class Canvas extends Element {
    width = 300; height = 150; calls = []; clears = 0; failDraw = false;
    context = {
      setTransform() {},
      clearRect: () => { this.clears++; },
      drawElementImage: (element, ...args) => {
        if (this.failDraw) throw new Error('Draw failed'); this.calls.push({element, args});
      },
      getImageData: () => ({ data: Uint8ClampedArray.from([0, 0, 0, config.pixels ? 255 : 0]) }),
    };
    getContext() { return config.noContext ? null : this.context; }
    requestPaint() { if (config.requestFails) throw new Error('Request failed'); pending.add(this); }
  }
  document = { hidden: false, activeElement: null, createElement() { const c = new Canvas(); canvases.push(c); return c; } };
  const root = new Element(), stage = new Element(), content = new Element(), heading = new Element(), button = new Element(), link = new Element();
  content.append(heading, button, link); stage.append(content); root.append(stage);
  root.querySelector = () => content;
  if (config.focused) link.focus();
  const context = createContext({
    document, AbortController, performance: {now: () => now},
    setTimeout: (callback, delay) => { timers.set(++id, {callback, at: now + delay}); return id; },
    clearTimeout: handle => timers.delete(handle),
  });
  const module = new SourceTextModule(readFileSync(new URL('../../src/scripts/profile-html-surface.js', import.meta.url), 'utf8'), { context });
  await module.link(() => {}); await module.evaluate();
  const surface = module.namespace.createProfileHTMLSurface(root, stage);
  const geometry = {width: 390.5, height: 1180, dpr: 2, available: true, visible: true};
  const sync = overrides => surface.sync({...geometry, ...overrides});
  function flush() {
    const batch = [...pending]; pending.clear();
    batch.forEach(canvas => canvas.dispatchEvent(new Event('paint')));
  }
  function advance(dt) {
    now += dt;
    for (const [handle, timer] of [...timers]) if (timer.at <= now) { timers.delete(handle); timer.callback(); }
  }
  return {surface, root, stage, content, heading, button, link, canvases, timers, pending, document, sync, flush, advance};
}

test('native API draws the original subtree once at its full DPR and retains real links/buttons', async () => {
  const f = await fixture({focused: true}); f.sync(); f.flush();
  const canvas = f.canvases[0];
  assert.equal(f.content.parentElement, canvas);
  assert.equal(f.root.dataset.profileHtml, 'html-in-canvas');
  assert.equal(f.content.getAttribute('drawable'), '');
  assert.equal(canvas.getAttribute('aria-hidden'), null);
  assert.equal(f.document.activeElement, f.link);
  assert.deepEqual(f.content.children, [f.heading, f.button, f.link]);
  assert.equal(canvas.calls[0].element, f.content);
  assert.deepEqual(canvas.calls[0].args, [0, 0, 781, 2360]);
  for (let i = 0; i < 100; i++) { f.advance(40); f.sync(); f.flush(); }
  assert.equal(canvas.calls.length, 1, 'Unchanged type keeps its pixels while the landscape clock advances');
  assert.equal(f.timers.size, 0);
  f.surface.destroy();
});

test('hover/focus repaint even with landscape motion paused, capped at 30fps', async () => {
  const f = await fixture(); f.sync(); f.flush();
  const canvas = f.canvases[0];
  f.content.dispatchEvent(new Event('focusin')); f.flush();
  assert.equal(canvas.calls.length, 1);
  f.advance(34); f.flush(); assert.equal(canvas.calls.length, 2);
  canvas.dispatchEvent(new Event('paint')); // Browser-generated CSS paint joins the same budget.
  f.advance(10); f.flush(); assert.equal(canvas.calls.length, 2);
  f.advance(24); f.flush(); assert.equal(canvas.calls.length, 3);
  f.surface.destroy();
});

test('unsupported APIs and missing Canvas2D leave the ordinary content in place', async () => {
  for (const options of [{native: false}, {noContext: true}]) {
    const f = await fixture(options); f.sync(); f.flush();
    assert.equal(f.content.parentElement, f.stage);
    assert.equal(f.root.dataset.profileHtml, 'dom');
    assert.equal(f.content.getAttribute('drawable'), null);
    assert.equal(f.canvases[0].parentElement, null);
    assert.equal(f.timers.size, 0);
    f.surface.destroy();
  }
});

test('empty/native draw failures and context loss restore the same focused HTML subtree', async () => {
  for (const cause of ['empty', 'draw', 'context']) {
    const f = await fixture({focused: true, pixels: cause !== 'empty'}); f.sync();
    const canvas = f.canvases[0]; canvas.failDraw = cause === 'draw';
    f.flush();
    if (cause === 'context') canvas.dispatchEvent(new Event('contextlost'));
    assert.equal(f.root.dataset.profileHtml, 'dom');
    assert.equal(f.content.parentElement, f.stage); assert.equal(f.document.activeElement, f.link);
    assert.equal(f.content.getAttribute('drawable'), null); assert.equal(canvas.parentElement, null);
    assert.equal(f.timers.size, 0);
    f.surface.destroy();
  }
});

test('request failures and absent paint events recover rather than hiding all content', async () => {
  for (const requestFails of [true, false]) {
    const f = await fixture({requestFails, focused: true}); f.sync();
    if (!requestFails) f.advance(1201);
    assert.equal(f.content.parentElement, f.stage);
    assert.equal(f.document.activeElement, f.link);
    assert.equal(f.root.dataset.profileHtmlFallback, requestFails ? 'request-paint-failed' : 'paint-timeout');
    f.surface.destroy();
  }
});

test('offscreen/BFCache-style suspension cancels paint work and resumes with dirty content', async () => {
  const f = await fixture(); f.sync(); f.flush();
  f.surface.invalidate(); f.sync({visible: false});
  assert.equal(f.timers.size, 0);
  f.advance(5000); f.flush(); assert.equal(f.canvases[0].calls.length, 1);
  f.sync(); f.flush(); assert.equal(f.canvases[0].calls.length, 2);
  f.surface.destroy(); assert.equal(f.content.parentElement, f.stage);
  f.sync(); f.surface.invalidate(); f.advance(2000); f.flush();
  assert.equal(f.canvases[0].calls.length, 2); assert.equal(f.timers.size, 0);
});

test('resize/zoom update destination pixels and loss of the landscape restores selectable DOM', async () => {
  const f = await fixture({focused: true}); f.sync(); f.flush(); f.advance(40);
  f.sync({width: 768, height: 1080, dpr: 1.5}); f.flush();
  assert.deepEqual(f.canvases[0].calls.at(-1).args, [0, 0, 1152, 1620]);
  f.sync({available: false});
  assert.equal(f.content.parentElement, f.stage); assert.equal(f.document.activeElement, f.link);
  assert.equal(f.root.dataset.profileHtml, 'dom');
  f.surface.destroy();
});
