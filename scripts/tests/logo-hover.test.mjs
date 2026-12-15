import test from 'node:test';
import assert from 'node:assert/strict';
import { createContext } from 'node:vm';
import { loadModule } from './helpers/modules.mjs';

async function fixture(t, { deferred = false, gpu = true, entrance = 'skipped', image = false } = {}) {
  let now = 0, serial = 0, intersect, resize;
  const frames = new Map(), timers = new Map(), renderers = [], attached = new Set();
  const box = { left:100, top:200, width:1000, height:175 };
  const source = Object.assign(new EventTarget(), { getBoundingClientRect:() => image ? { ...box, width:box.width * 2 } : box });
  const mark = Object.assign(new EventTarget(), { dataset:{}, querySelector:() => source,
    getBoundingClientRect:() => box, append:canvas => attached.add(canvas) });
  const field = Object.assign(new EventTarget(), { querySelector:() => mark });
  const loader = { dataset:{ loadingState:'complete' } };
  const reduced = Object.assign(new EventTarget(), { matches:false });
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), {
    hidden:false, documentElement:{ dataset:{ heroEntrance:entrance, heroEntranceStart:'0' } },
    querySelector:selector => ({ '[data-logo-field]':field, '[data-loading-screen]':loader })[selector],
  });
  const context = createContext({ document, window, performance:{ now:() => now },
    matchMedia:() => reduced, requestAnimationFrame:fn => { frames.set(++serial, fn); return serial; },
    cancelAnimationFrame:id => frames.delete(id),
    setTimeout:(fn, delay) => { timers.set(++serial, { fn, time:now + delay }); return serial; },
    clearTimeout:id => timers.delete(id),
    IntersectionObserver:class { constructor(fn) { intersect = fn; } observe() {} disconnect() {} },
    ResizeObserver:class { constructor(fn) { resize = fn; } observe() {} disconnect() {} },
  });
  const module = await loadModule(new URL('../../src/scripts/logo-hover.js', import.meta.url), context, {
    './logo-hover-renderer.js':{ createLogoHoverRenderer(_source, onFailure) {
      if (!gpu) return null;
      let resolve;
      const renderer = { canvas:{}, draws:[], destroyed:false, onFailure,
        ready:deferred ? new Promise(r => { resolve = r; }) : Promise.resolve(true),
        resolve:success => resolve(success), draw(time, history) {
          renderer.draws.push({ time, history:Array.from(history) }); return !renderer.failed;
        }, destroy() { renderer.destroyed = true; attached.delete(renderer.canvas); },
      };
      renderers.push(renderer); return renderer;
    } },
  });
  const controller = image ? module.namespace.mountImageHover(mark) : module.namespace.mountLogoHover(document);
  t.after(() => controller.destroy());
  const send = (target, type, props = {}) => {
    const event = Object.assign(new Event(type, { cancelable:true }), props);
    target.dispatchEvent(event); return event;
  };
  const advance = time => {
    now = time;
    for (const [id, timer] of timers) if (timer.time <= now) { timers.delete(id); timer.fn(); }
    const pending = [...frames.values()]; frames.clear(); pending.forEach(fn => fn(now));
  };
  const show = async (visible = true) => { intersect([{ isIntersecting:visible }]); await Promise.resolve(); };
  return { mark, field, loader, document, window, reduced, frames, timers, renderers, attached, box, controller,
    show, send, advance, resize:() => resize(),
    move:(x, y, type = 'mouse') => send(image ? mark : field, 'pointermove', { clientX:x, clientY:y, pointerType:type }),
  };
}

test('image covers allocate on first contact and follow the logo trail within the visible crop', async t => {
  const logo = await fixture(t), image = await fixture(t, { image:true });
  Object.assign(image.box, { width:400, height:300 });
  await logo.show(); await image.show();
  image.move(550,350);
  assert.equal(image.renderers.length,0,'The cropped-out part of a photograph is not interactive');
  logo.move(350,287.5); image.move(200,350);
  await Promise.resolve();
  for (const f of [logo,image]) { f.advance(16); f.advance(100); }
  logo.move(850,287.5); image.move(400,350);
  for (const f of [logo,image]) f.advance(116);
  assert.equal(image.mark.dataset.logoHover,'');
  assert.deepEqual(image.renderers[0].draws,logo.renderers[0].draws);
  image.advance(999); assert.equal(image.frames.size,1);
  image.advance(1000); assert.equal(image.frames.size,0);
  assert.equal(image.mark.dataset.logoHover,undefined);
  await image.show(false); assert.equal(image.attached.size,0);
  await image.show(); assert.equal(image.renderers.length,1,'Re-entry leaves the cover native');
});

test('only logo coordinates create pulses; Y and U supply distinct local positions', async t => {
  const f = await fixture(t); await f.show();
  assert.equal(f.frames.size, 0);
  for (const [x, y] of [[50,280], [1200,280], [500,100], [500,400]]) f.move(x,y);
  assert.equal(f.frames.size, 0);
  f.move(180,287.5); f.advance(16);
  const renderer = f.renderers[0], first = renderer.draws.at(-1).history;
  assert.ok(Math.abs(first[0] - .08) < .001); assert.equal(first[1], .5);
  f.advance(100); f.move(1030,287.5); f.advance(116);
  const second = renderer.draws.at(-1).history;
  assert.deepEqual(second.slice(0,4), first.slice(0,4), 'Previous pulse keeps its original time and position');
  assert.ok(Math.abs(second[4] - .93) < .001); assert.equal(second[5], .5);
  assert.equal(f.renderers.length, 1);
});

test('continuous samples coalesce, survive leave/reentry, and stop exactly after decay', async t => {
  const f = await fixture(t); await f.show();
  f.move(200,280); f.advance(16);
  f.move(250,280); f.move(300,280); assert.equal(f.frames.size,1);
  f.send(f.field,'pointerleave'); f.advance(100);
  assert.equal(f.mark.dataset.logoHover,'');
  f.move(350,280); f.advance(116);
  const renderer = f.renderers[0];
  assert.ok(renderer.draws.at(-1).history[3] > 0);
  assert.ok(renderer.draws.at(-1).history[7] > 0);
  f.advance(999); assert.equal(f.frames.size,1);
  f.advance(1000); assert.equal(f.frames.size,0); assert.equal(f.mark.dataset.logoHover,undefined);
  const draws = renderer.draws.length; f.advance(2000); assert.equal(renderer.draws.length, draws);
  f.move(700,280); f.advance(2016); assert.equal(f.mark.dataset.logoHover,'');
});

test('entrance gates rendering, skips resume immediately, and loading replay stays isolated', async t => {
  const f = await fixture(t, { entrance:'waiting' }); await f.show();
  f.move(200,280); assert.equal(f.renderers.length,0);
  f.document.documentElement.dataset.heroEntrance = 'ready';
  f.send(f.window,'heroentrancestatechange'); f.advance(1700);
  f.move(200,280); assert.equal(f.renderers.length,0);
  f.advance(1761); await Promise.resolve();
  f.move(200,280); f.advance(1777); assert.equal(f.mark.dataset.logoHover,'');
  f.document.documentElement.dataset.heroEntrance = 'skipped';
  f.send(f.window,'heroentrancestatechange'); assert.equal(f.mark.dataset.logoHover,'');
  f.loader.dataset.loadingState = 'assembling'; f.advance(1793);
  assert.equal(f.mark.dataset.logoHover,undefined); assert.equal(f.frames.size,0);
  f.loader.dataset.loadingState = 'complete'; f.move(300,280); f.advance(1809);
  assert.equal(f.mark.dataset.logoHover,'');
});

test('native touch scrolling and cancellation settle while taps remain available', async t => {
  const f = await fixture(t); await f.show();
  const tap = f.send(f.field,'pointerdown',{clientX:500,clientY:280,pointerType:'touch'});
  assert.equal(tap.defaultPrevented,false); f.advance(16);
  assert.equal(f.renderers[0].draws.at(-1).history[3],1);
  assert.equal(f.move(500,300,'touch').defaultPrevented,false);
  assert.equal(f.frames.size,0); assert.equal(f.mark.dataset.logoHover,undefined);
  f.move(500,280); f.advance(32); f.send(f.field,'pointercancel'); assert.equal(f.frames.size,0);
});

test('scroll, focus, hidden tabs, motion preferences, offscreen and BFCache stop frames', async t => {
  const f = await fixture(t); await f.show();
  for (const event of ['scroll','focusin','blur']) {
    f.move(500,280); f.advance(16); f.send(f.window,event);
    assert.equal(f.mark.dataset.logoHover,undefined); assert.equal(f.frames.size,0);
  }
  f.move(500,280); f.document.hidden = true; f.send(f.document,'visibilitychange');
  f.move(500,280); assert.equal(f.frames.size,0);
  f.document.hidden = false; f.send(f.document,'visibilitychange');
  f.reduced.matches = true; f.send(f.reduced,'change'); f.move(500,280);
  assert.equal(f.attached.size,0); assert.equal(f.frames.size,0);
  f.reduced.matches = false; f.send(f.reduced,'change'); await Promise.resolve();
  f.move(500,280); f.advance(32); await f.show(false);
  assert.equal(f.attached.size,0); assert.equal(f.frames.size,0);
  await f.show(); f.move(500,280); f.advance(48);
  f.send(f.window,'pagehide',{persisted:true}); assert.equal(f.attached.size,0);
  f.send(f.window,'pageshow'); await Promise.resolve(); f.move(500,280); f.advance(64);
  assert.equal(f.mark.dataset.logoHover,'');
  f.controller.destroy(); f.controller.destroy(); f.move(500,280);
  assert.equal(f.frames.size,0); assert.equal(f.attached.size,0);
});

test('late decodes cannot resurrect a resized or destroyed logo; two-row input uses new bounds', async t => {
  const f = await fixture(t, { deferred:true }); await f.show();
  f.move(200,280); const stale = f.renderers[0];
  Object.assign(f.box, { width:300, height:227 }); f.resize();
  stale.resolve(true); await Promise.resolve(); assert.equal(f.frames.size,0);
  assert.equal(stale.destroyed,true);
  const current = f.renderers[1]; current.resolve(true); await Promise.resolve();
  f.move(250,400); f.advance(16);
  assert.equal(current.draws.at(-1).history[0],.5);
  assert.ok(current.draws.at(-1).history[1] > .8);
  f.resize(); const pending = f.renderers[2]; f.controller.destroy(); pending.resolve(true);
  await Promise.resolve(); assert.equal(f.frames.size,0); assert.equal(f.attached.size,0);
});

test('a pending first input is painted on readiness only while still alive', async t => {
  const f = await fixture(t, { deferred:true }); await f.show();
  f.move(200,280); assert.equal(f.mark.dataset.logoHover,undefined);
  f.renderers[0].resolve(true); await Promise.resolve(); f.advance(100);
  assert.equal(f.mark.dataset.logoHover,'');
  f.resize(); f.move(250,280); f.advance(1001);
  f.renderers[1].resolve(true); await Promise.resolve(); assert.equal(f.frames.size,0);
});

for (const failure of ['unavailable','upload','draw','context']) test(`${failure} retains the SVG and stops retrying`, async t => {
  const f = await fixture(t, { gpu:failure !== 'unavailable', deferred:failure === 'upload' }); await f.show();
  f.move(500,280);
  if (failure === 'upload') { f.renderers[0].resolve(false); await Promise.resolve(); }
  if (failure === 'draw') { f.renderers[0].failed = true; f.advance(16); }
  if (failure === 'context') { f.advance(16); f.renderers[0].onFailure(); }
  assert.equal(f.mark.dataset.logoHover,undefined); assert.equal(f.frames.size,0); assert.equal(f.attached.size,0);
  const count = f.renderers.length; f.move(500,280); f.advance(100); assert.equal(f.renderers.length,count);
});
