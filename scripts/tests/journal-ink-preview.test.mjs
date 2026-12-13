import test from 'node:test';
import assert from 'node:assert/strict';
import { mountJournalPreview } from '../../src/scripts/journal-ink-preview.js';
import { inkCoverage } from '../../src/scripts/journal-ink-transition.js';

class Element extends EventTarget {
  constructor(dataset = {}) {
    super(); this.dataset = dataset; this.focusVisible = true;
    this.style = { setProperty(name, value) { this[name] = value; }, removeProperty(name) { delete this[name]; } };
  }
  matches(selector) { return selector === ':focus-visible' && this.focusVisible; }
  getAttribute(name) { return typeof this[name] === 'string' ? this[name] : null; }
  setAttribute(name, value) { this[name] = String(value); }
  removeAttribute(name) { delete this[name]; }
  getBoundingClientRect() { return { left:40, top:100, width:600, height:180 }; }
}
const event = (name, properties = {}) => Object.assign(new Event(name, { cancelable: true }), properties);

function fixture(t, { localHover = false, motion = true, wide = true, brokenImage = false, canvasAvailable = true, variant = 'default', resizeObserver = true, animationsAvailable = true, reducedMotion = false, initialImage = 'water' } = {}) {
  const pending = [], frames = new Map(), draws = [], operations = [], animations = [], timers = new Map();
  let serial = 0, now = 0;
  const controls = ['water', 'forest', 'mist'].map(name => Object.assign(new Element({ inkImage: `/${name}.webp`, inkOriginal:`/original-${name}.webp`, inkTitle: name, inkAspect:name==='water'?'5/4':'16/9' }), { href: `/journal/${name}/` }));
  const image = Object.assign(new Element(), { src: `/${initialImage}.webp`, complete: true, naturalWidth: brokenImage ? 0 : 800, naturalHeight:600, getAttribute(name) { return this[name]; } });
  const reveal = new Element();
  if (animationsAvailable) reveal.animate = (keyframes, options) => {
    const animation = {keyframes, options, started:now, canceled:false, cancel() { this.canceled=true; }, finish() { this.onfinish?.(); }};
    animations.push(animation);
    return animation;
  };
  const stage = new Element(), heading = new Element(), section = new Element(), observers = [];
  heading.height = 140;
  heading.getBoundingClientRect = () => ({height:heading.height});
  section.querySelector = () => heading;
  const makeCanvas = () => {
    const canvas = Object.assign(new Element(), {width:1,height:1,clientWidth:520,clientHeight:390});
    const context = {
      filter:'none', globalCompositeOperation:'source-over',
      drawImage(source, ...rect) {
        draws.push(source);
        operations.push({ canvas, source, src:source.src, rect, filter:this.filter, composite:this.globalCompositeOperation });
      },
      clearRect() {}, putImageData() {},
      createImageData: (w,h) => ({data:new Uint8ClampedArray(w*h*4)}),
    };
    canvas.getContext = () => canvasAvailable ? context : null;
    return canvas;
  };
  const canvas = makeCanvas();
  const root = Object.assign(new Element({journalVariant:variant}), {
    closest: () => section,
    querySelectorAll: () => controls,
    querySelector: selector => ({'[data-ink-reveal]':reveal,'[data-journal-preview-image]':image,'[data-journal-ink-transition]':canvas,'[data-journal-paper-trigger]':stage,
      '[data-journal-preview-link]':variant === 'showcase' ? reveal : null})[selector],
  });
  // The frame's ratio comes from the stylesheet, independently of each cover.
  root.style.setProperty('--thumbnail-aspect-ratio', '5/4');
  const document = Object.assign(new EventTarget(), {hidden:false,createElement:makeCanvas}), window = new EventTarget();
  const desktop = Object.assign(new EventTarget(), { matches: wide });
  const fine = Object.assign(new EventTarget(), { matches: true });
  const reduced = Object.assign(new EventTarget(), { matches: reducedMotion });
  const globals = { document, window, matchMedia: query => query.includes('min-width') ? desktop : query.includes('prefers-reduced-motion') ? reduced : fine,
    performance:{now:()=>now},
    setTimeout:(callback,delay)=>{timers.set(++serial,{callback,at:now+delay});return serial;},
    clearTimeout:id=>timers.delete(id),
    ResizeObserver: resizeObserver ? class {
      constructor(callback) { this.callback=callback; observers.push(this); }
      observe(target) { this.target=target; }
      disconnect() { this.disconnected=true; }
    } : undefined,
    Image: class { constructor() { this.complete=true;this.naturalWidth=800;this.naturalHeight=600;pending.push(this); } },
    requestAnimationFrame: callback => {frames.set(++serial,callback);return serial;},
    cancelAnimationFrame: id => frames.delete(id),
  };
  const restore = [];
  for (const [name, value] of Object.entries(globals)) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    restore.push(() => descriptor ? Object.defineProperty(globalThis, name, descriptor) : delete globalThis[name]);
  }
  if (localHover) root.dataset.localHover = '';
  const instance = mountJournalPreview(root, { motion });
  t.after(() => { instance.destroy(); restore.forEach(fn => fn()); });
  const hover = index => controls[index].dispatchEvent(event('pointerenter', { pointerType: 'mouse' }));
  const loaded = async index => { pending[index].onload(); await Promise.resolve(); };
  const advance = now => {const callbacks=[...frames.values()];frames.clear();callbacks.forEach(callback=>callback(now));};
  const elapse = ms => {now+=ms;for(const [id,timer] of timers) if(timer.at<=now){timers.delete(id);timer.callback();}};
  return { root, image, reveal, controls, desktop, fine, reduced, document, window, instance, pending, frames, canvas, draws, operations, animations, timers, elapse, hover, loaded, advance, stage, heading, section, observers };
}

test('home keeps the frame still while pointer and keyboard selections change the print', async t => {
  const f = fixture(t, { variant: 'showcase', localHover:true });
  f.stage.dispatchEvent(event('pointermove', { clientX:222, clientY:145, pointerType:'mouse' }));
  f.hover(1);
  await f.loaded(0);
  assert.equal(f.image.src, '/forest.webp');
  assert.equal(f.image.dataset.printRevealDirection, '0');
  assert.equal(f.root.dataset.paperMotion, 'false');
  assert.equal(f.reveal.style['--paper-x'], undefined);
  f.controls[2].dispatchEvent(event('focus'));
  await f.loaded(1);
  f.elapse(400);
  assert.equal(f.reveal.getAttribute('href'), '/journal/mist/');
  assert.equal(f.animations.length, 0);
});

test('showcase image links follow the displayed photograph and retain native internal/external navigation', async t => {
  const f = fixture(t, { variant: 'showcase' });
  assert.equal(f.reveal.getAttribute('href'), '/journal/water/');
  assert.equal(f.reveal.getAttribute('aria-label'), 'water');
  f.controls[1].setAttribute('href', 'https://example.com/forest');
  f.controls[1].setAttribute('target', '_blank');
  f.controls[1].setAttribute('rel', 'noopener noreferrer');
  f.hover(1);
  assert.equal(f.reveal.getAttribute('href'), '/journal/water/', 'Keep the old destination while loading');
  await f.loaded(0);
  assert.equal(f.image.src, '/forest.webp');
  assert.equal(f.reveal.getAttribute('href'), 'https://example.com/forest');
  assert.equal(f.reveal.getAttribute('target'), '_blank');
  assert.equal(f.reveal.getAttribute('rel'), 'noopener noreferrer');
  assert.equal(f.reveal.getAttribute('aria-label'), 'forest（新しいタブで開く）');
  f.controls[2].dispatchEvent(event('focus')); await f.loaded(1);
  assert.equal(f.reveal.getAttribute('href'), 'https://example.com/forest', 'A queued image cannot change the link early');
  f.elapse(400);
  assert.equal(f.image.src, '/mist.webp');
  assert.equal(f.reveal.getAttribute('href'), '/journal/mist/');
  assert.equal(f.reveal.getAttribute('target'), null);
  assert.equal(f.reveal.getAttribute('rel'), null);
  assert.equal(f.reveal.getAttribute('aria-label'), 'mist');
  for (const action of [event('click'), event('click', { metaKey: true }), event('auxclick', { button: 1 }), event('keydown', { key: 'Enter' })]) {
    f.reveal.dispatchEvent(action);
    assert.equal(action.defaultPrevented, false);
  }
});

test('late and failed images cannot change the preview destination, including with reduced motion', async t => {
  const f = fixture(t, { variant: 'showcase', reducedMotion: true });
  f.hover(1); f.hover(2);
  await f.loaded(1); await f.loaded(0);
  assert.equal(f.image.src, '/mist.webp');
  assert.equal(f.reveal.getAttribute('href'), '/journal/mist/');
  f.hover(0); f.pending[2].onerror(); await Promise.resolve();
  assert.equal(f.reveal.getAttribute('href'), '/journal/mist/');
  assert.equal(f.animations.length, 0);
  f.hover(1); await Promise.resolve();
  f.instance.destroy(); f.elapse(400);
  assert.equal(f.reveal.getAttribute('href'), '/journal/mist/');
});

test('showcase follows selection with a short vertical movement without changing scale or opacity', async t => {
  const f=fixture(t,{variant:'showcase'});
  assert.equal(f.animations.length,0,'Initial content does not animate');
  f.hover(1);
  assert.equal(f.animations.length,0,'Keep the image at full size while loading');
  await f.loaded(0);
  assert.equal(f.image.src,'/forest.webp');
  assert.equal(f.animations.length,1);
  const animation=f.animations[0];
  assert.deepEqual(animation.keyframes.map(frame=>frame.translate),['0 -14px','0 0']);
  assert.equal(f.image.dataset.printRevealDirection,'1');
  assert.equal(animation.options.duration,680);
  assert.ok(animation.keyframes.every(frame=>!('scale' in frame)),'The card retains its size');
  assert.ok(animation.keyframes.every(frame=>!('transform' in frame)),'Paper tilt remains independent');
  assert.ok(animation.keyframes.every(frame=>!('opacity' in frame)),'No added blink or flash');
  assert.equal(f.canvas.dataset.running,undefined);
  assert.equal(f.frames.size,0,'No secondary frame loop or slow image dissolve');
  f.hover(1); await Promise.resolve();
  assert.equal(f.animations.length,1,'Selecting the same image does not restart the movement');
  animation.finish();
  f.window.dispatchEvent(event('resize'));
  assert.equal(animation.canceled,false,'Finished animations do not leave a persistent effect');
});

test('rapid selections cancel the preceding movement and ignore late or failed directions', async t => {
  const f=fixture(t,{variant:'showcase'});
  f.hover(1); await f.loaded(0);
  f.hover(2);
  f.pending[1].onerror(); await Promise.resolve();
  assert.equal(f.animations.length,1);
  assert.equal(f.image.src,'/forest.webp');
  assert.equal(f.image.dataset.printRevealDirection,'1');
  f.hover(2); f.hover(0);
  await f.loaded(2);
  assert.equal(f.animations.length,1,'A stale image cannot start a movement');
  await f.loaded(3);
  f.elapse(400);
  assert.equal(f.image.src,'/water.webp');
  assert.equal(f.animations.length,2);
  assert.equal(f.image.dataset.printRevealDirection,'-1');
  assert.equal(f.animations[1].keyframes[0].translate,'0 14px');
  assert.equal(f.animations[0].canceled,true);
  f.instance.destroy();
  assert.equal(f.animations[1].canceled,true);
});

test('pointer and keyboard selections send the committed row direction to both the card and print', async t => {
  const f=fixture(t,{variant:'showcase'});
  f.hover(1);await f.loaded(0);
  assert.equal(f.image.dataset.printRevealDirection,'1');
  f.controls[2].dispatchEvent(event('focus'));await f.loaded(1);f.elapse(400);
  assert.equal(f.image.dataset.printRevealDirection,'1');
  assert.equal(f.animations.at(-1).keyframes[0].translate,'0 -14px');
  f.controls[0].dispatchEvent(event('focus'));await f.loaded(2);f.elapse(400);
  assert.equal(f.image.dataset.printRevealDirection,'-1');
  assert.equal(f.animations.at(-1).keyframes[0].translate,'0 14px');
  assert.equal(f.reveal.getAttribute('href'),'/journal/water/');
});

test('keyboard selection moves the image; reduced motion, resize, hide and history cancel it', async t => {
  const f=fixture(t,{variant:'showcase'});
  f.controls[1].dispatchEvent(event('focus')); await f.loaded(0);
  assert.equal(f.animations.length,1);
  const nativeClick=event('click'); f.controls[1].dispatchEvent(nativeClick);
  assert.equal(nativeClick.defaultPrevented,false);
  f.instance.setMotion(false);
  assert.equal(f.animations[0].canceled,true);
  f.hover(2); await f.loaded(1); f.elapse(400);
  assert.equal(f.image.src,'/mist.webp');
  assert.equal(f.animations.length,1);
  f.instance.setMotion(true);
  for (const [target, change] of [
    [f.window,event('resize')], [f.window,event('blur')], [f.window,event('pagehide',{persisted:true})],
    [f.document,event('visibilitychange')], [f.desktop,event('change')],
  ]) {
    f.hover(f.image.src==='/forest.webp'?2:1); await Promise.resolve(); f.elapse(400);
    const animation=f.animations.at(-1);
    if (target===f.document) f.document.hidden=true;
    if (target===f.desktop) f.desktop.matches=false;
    target.dispatchEvent(change);
    assert.equal(animation.canceled,true);
    f.document.hidden=false; f.desktop.matches=true;
    f.window.dispatchEvent(event('pageshow'));
  }
});

test('OS reduced motion prevents movement and tilt even when motion is explicitly enabled', async t => {
  const f=fixture(t,{variant:'showcase',reducedMotion:true});
  assert.equal(f.root.dataset.paperMotion,'false');
  f.instance.setMotion(true);
  f.hover(1); await f.loaded(0);
  assert.equal(f.image.src,'/forest.webp');
  assert.equal(f.animations.length,0);
  f.reduced.matches=false; f.reduced.dispatchEvent(event('change'));
  f.hover(2); await f.loaded(1); f.elapse(400);
  assert.equal(f.animations.length,1);
  f.reduced.matches=true; f.reduced.dispatchEvent(event('change'));
  assert.equal(f.animations[0].canceled,true);
  assert.equal(f.root.dataset.paperMotion,'false');
  f.controls[0].dispatchEvent(event('pointermove',{pointerType:'mouse',clientX:620,clientY:260}));
  assert.equal(f.reveal.style['--paper-x'],undefined);
});

for (const reducedMotion of [false,true]) test(`rapid image changes are coalesced without flashing, reduced motion: ${reducedMotion}`, async t => {
  const f=fixture(t,{variant:'showcase',reducedMotion});
  f.hover(1); await f.loaded(0);
  f.hover(2); await f.loaded(1);
  assert.equal(f.image.src,'/forest.webp');
  assert.equal(f.timers.size,1);
  f.elapse(150); f.hover(1);
  assert.equal(f.timers.size,0,'Returning to the displayed image cancels a pending swap');
  f.hover(2); await Promise.resolve();
  f.elapse(100); f.hover(0); await f.loaded(2);
  f.elapse(149);
  assert.equal(f.image.src,'/forest.webp');
  f.elapse(1);
  assert.equal(f.image.src,'/water.webp','Only the latest requested image appears at 400 ms');
  assert.equal(f.timers.size,0);
  if (!reducedMotion) assert.deepEqual(f.animations.map(animation=>animation.started),[0,400]);
  f.hover(2); await Promise.resolve();
  f.instance.destroy(); f.elapse(1000);
  assert.equal(f.image.src,'/water.webp');
  assert.equal(f.timers.size,0);
});

test('missing animation support keeps immediate image swaps and native links', async t => {
  const f=fixture(t,{variant:'showcase',animationsAvailable:false});
  f.hover(1); await f.loaded(0);
  assert.equal(f.image.src,'/forest.webp');
  assert.equal(f.controls[1].dataset.active,'true');
  assert.equal(f.frames.size,0);
});

test('showcase paper follows links and the stationary stage within bounded angles, without an idle loop', t => {
  const f=fixture(t,{variant:'showcase'});
  f.controls[0].dispatchEvent(event('pointermove',{pointerType:'mouse',clientX:640,clientY:280}));
  assert.equal(f.reveal.style['--paper-x'],'8px');
  assert.equal(f.reveal.style['--paper-y'],'6px');
  assert.equal(f.reveal.style['--paper-rotate-x'],'-3deg');
  assert.equal(f.reveal.style['--paper-rotate-y'],'4deg');
  f.controls[0].dispatchEvent(event('pointerleave'));
  assert.equal(f.reveal.style['--paper-x'],undefined);
  f.stage.dispatchEvent(event('pointermove',{pointerType:'mouse',clientX:-1000,clientY:-1000}));
  assert.equal(f.reveal.style['--paper-x'],'-8px');
  assert.equal(f.reveal.style['--paper-rotate-x'],'3deg');
  assert.equal(f.reveal.style['--paper-rotate-y'],'-4deg');
  f.window.dispatchEvent(event('scroll'));
  assert.equal(f.reveal.style['--paper-x'],undefined);
  assert.equal(f.image.src,'/water.webp');
  assert.equal(f.controls[0].dataset.active,'true');
  assert.equal(f.frames.size,0);
});

test('paper resets for touch, narrow screens, reduced motion, hidden documents and history', t => {
  const f=fixture(t,{variant:'showcase'});
  const move=()=>f.stage.dispatchEvent(event('pointermove',{pointerType:'mouse',clientX:620,clientY:260}));
  move(); assert.ok(f.reveal.style['--paper-x']);
  f.root.dispatchEvent(event('pointerdown',{pointerType:'touch'}));
  f.stage.dispatchEvent(event('pointermove',{pointerType:'touch',clientX:620,clientY:260}));
  assert.equal(f.reveal.style['--paper-x'],undefined);
  f.instance.setMotion(false); move();
  assert.equal(f.root.dataset.paperMotion,'false');
  assert.equal(f.reveal.style['--paper-x'],undefined);
  f.instance.setMotion(true); move();
  f.fine.matches=false; f.fine.dispatchEvent(event('change')); move();
  assert.equal(f.reveal.style['--paper-x'],undefined);
  f.fine.matches=true; f.fine.dispatchEvent(event('change')); move();
  f.desktop.matches=false; f.desktop.dispatchEvent(event('change')); move();
  assert.equal(f.root.dataset.paperMotion,'false');
  assert.equal(f.reveal.style['--paper-x'],undefined);
  f.desktop.matches=true; f.desktop.dispatchEvent(event('change')); move();
  f.document.hidden=true; f.document.dispatchEvent(event('visibilitychange')); move();
  assert.equal(f.reveal.style['--paper-x'],undefined);
  f.document.hidden=false; f.document.dispatchEvent(event('visibilitychange')); move();
  f.window.dispatchEvent(event('pagehide',{persisted:true}));
  assert.equal(f.reveal.style['--paper-x'],undefined);
  f.window.dispatchEvent(event('pageshow')); move();
  assert.ok(f.reveal.style['--paper-x']);
  f.instance.destroy(); move();
  assert.equal(f.root.dataset.paperMotion,undefined);
  assert.equal(f.reveal.style['--paper-x'],undefined);
});

test('the measured sticky band tracks fonts and breakpoints, and releases its observer on teardown', t => {
  const f=fixture(t,{variant:'showcase'});
  assert.equal(f.observers[0].target,f.heading);
  assert.equal(f.section.style['--journal-sticky-height'],'140px');
  f.heading.height=168; f.observers[0].callback();
  assert.equal(f.section.style['--journal-sticky-height'],'168px');
  f.desktop.matches=false; f.desktop.dispatchEvent(event('change'));
  assert.equal(f.section.style['--journal-sticky-height'],undefined);
  f.desktop.matches=true; f.desktop.dispatchEvent(event('change'));
  assert.equal(f.section.style['--journal-sticky-height'],'168px');
  f.instance.destroy(); f.observers[0].callback();
  assert.equal(f.observers[0].disconnected,true);
  assert.equal(f.section.style['--journal-sticky-height'],undefined);
});

test('showcase still selects images without Canvas or ResizeObserver and recovers from a failed image', async t => {
  const f=fixture(t,{variant:'showcase',canvasAvailable:false,resizeObserver:false,brokenImage:true});
  f.stage.dispatchEvent(event('pointermove',{pointerType:'mouse',clientX:620,clientY:260}));
  assert.equal(f.reveal.style['--paper-x'],undefined);
  f.hover(1); await f.loaded(0);
  assert.equal(f.image.src,'/forest.webp');
  assert.equal(f.root.dataset.previewReady,'true');
  assert.equal(f.frames.size,0);
  f.heading.height=150; f.window.dispatchEvent(event('resize'));
  assert.equal(f.section.style['--journal-sticky-height'],'150px');
});

test('the default archive does not measure a sticky heading or move a paper plane', t => {
  const f=fixture(t);
  f.controls[0].dispatchEvent(event('pointermove',{pointerType:'mouse',clientX:620,clientY:260}));
  f.stage.dispatchEvent(event('pointermove',{pointerType:'mouse',clientX:620,clientY:260}));
  assert.equal(f.observers.length,0);
  assert.equal(f.section.style['--journal-sticky-height'],undefined);
  assert.equal(f.root.dataset.paperMotion,undefined);
  assert.equal(f.reveal.style['--paper-x'],undefined);
});

test('the first image is present immediately; selection stays in the panel after pointer leave and scroll', async t => {
  const f = fixture(t);
  assert.equal(f.root.dataset.previewReady, 'true');
  assert.equal(f.controls[0].dataset.active, 'true');
  assert.equal(f.pending.length, 0);
  f.hover(1);
  assert.equal(f.image.src, '/water.webp', 'Keep the current image while loading');
  await f.loaded(0);
  assert.equal(f.image.src, '/forest.webp');
  assert.equal(f.controls[0].dataset.active, undefined);
  assert.equal(f.controls[1].dataset.active, 'true');
  f.controls[1].dispatchEvent(event('pointerleave'));
  f.window.dispatchEvent(event('scroll'));
  f.controls[1].dispatchEvent(event('pointermove', { clientX: 900, clientY: 500 }));
  assert.equal(f.image.src, '/forest.webp');
  assert.equal(f.frames.size, 1, 'Only the active image transition schedules a frame');
  f.advance(0); f.advance(950);
  assert.equal(f.frames.size,0,'No idle render loop');
  assert.equal(f.canvas.dataset.running,undefined);
});

test('late images cannot replace a newer selection, including a return to the current image', async t => {
  const f = fixture(t);
  f.hover(1); f.hover(2);
  await f.loaded(1); await f.loaded(0);
  assert.equal(f.image.src, '/mist.webp');
  f.hover(1); f.hover(2); await Promise.resolve();
  assert.equal(f.image.src, '/mist.webp');
  assert.equal(f.controls[2].dataset.active, 'true');
});

test('failed loads preserve the current image and can be retried', async t => {
  const f = fixture(t);
  f.hover(1); f.pending[0].onerror(); await Promise.resolve();
  assert.equal(f.image.src, '/water.webp');
  assert.equal(f.controls[0].dataset.active, 'true');
  f.hover(1); await f.loaded(1);
  assert.equal(f.image.src, '/forest.webp');
});

test('an unavailable initial image restores thumbnails and a later selection can recover', async t => {
  const f = fixture(t, { brokenImage: true });
  assert.equal(f.root.dataset.previewReady, 'false');
  assert.equal(f.root.dataset.previewFailed, 'true');
  f.hover(1); await f.loaded(0);
  assert.equal(f.root.dataset.previewReady, 'true');
  assert.equal(f.root.dataset.previewFailed, undefined);
  f.image.dispatchEvent(event('error'));
  assert.equal(f.root.dataset.previewReady, 'false');
  assert.equal(f.controls[1].dataset.active, undefined);
});

test('keyboard focus switches the image while click and Enter preserve native navigation', async t => {
  const f = fixture(t, { motion: false });
  f.controls[1].focusVisible = false;
  f.controls[1].dispatchEvent(event('focus'));
  assert.equal(f.pending.length, 0);
  f.controls[1].focusVisible = true;
  f.controls[1].dispatchEvent(event('focus')); await f.loaded(0);
  assert.equal(f.image.src, '/forest.webp');
  assert.equal(f.frames.size, 0);
  const enter = event('keydown', { key: 'Enter' }), click = event('click');
  f.document.dispatchEvent(enter); f.controls[1].dispatchEvent(click);
  assert.equal(enter.defaultPrevented, false); assert.equal(click.defaultPrevented, false);
  assert.equal(f.controls[1].href, '/journal/forest/');
  f.instance.setMotion(true); f.hover(2); await f.loaded(1);
  assert.equal(f.frames.size, 1);
  f.instance.setMotion(false);
  assert.equal(f.frames.size, 0);
  assert.equal(f.canvas.dataset.running, undefined);
});

test('touch links remain single-activation links and resizing invalidates pending selections', async t => {
  const f = fixture(t, { wide: false });
  f.root.dispatchEvent(event('pointerdown', { pointerType: 'touch' }));
  f.controls[1].dispatchEvent(event('pointerenter', { pointerType: 'touch' }));
  f.controls[1].dispatchEvent(event('focus'));
  assert.equal(f.pending.length, 0);
  assert.equal(f.root.dataset.previewReady, 'false');
  const click = event('click'); f.controls[1].dispatchEvent(click);
  assert.equal(click.defaultPrevented, false);
  f.desktop.matches = true; f.desktop.dispatchEvent(event('change'));
  f.hover(1);
  f.desktop.matches = false; f.desktop.dispatchEvent(event('change'));
  await f.loaded(0);
  assert.equal(f.image.src, '/water.webp');
  assert.equal(f.controls[0].dataset.active, undefined);
  f.desktop.matches = true; f.desktop.dispatchEvent(event('change'));
  f.hover(1); await Promise.resolve();
  assert.equal(f.image.src, '/forest.webp');
});

test('teardown cancels pending work and BFCache preserves the selected panel', async t => {
  const f = fixture(t);
  f.window.dispatchEvent(event('pagehide', { persisted: true }));
  f.hover(1); await f.loaded(0);
  assert.equal(f.image.src, '/forest.webp');
  f.hover(2); f.instance.destroy(); await f.loaded(1);
  assert.equal(f.image.src, '/forest.webp');
  assert.equal(f.root.dataset.previewReady, undefined);
  assert.equal(f.controls[1].dataset.active, undefined);
  assert.equal(f.frames.size, 0);
  f.hover(0);
  assert.equal(f.image.src, '/forest.webp');
});

test('the ink front is irregular, directional, monotonic, and covers the complete image', () => {
  const edge = [];
  for (let row=0;row<=20;row++) for (let column=0;column<=20;column++) {
    const x=column/20, y=row/20;
    for (const direction of [1,-1]) {
      assert.equal(inkCoverage(x,y,0,direction),0);
      assert.equal(inkCoverage(x,y,1,direction),1);
      assert.ok(inkCoverage(x,y,.65,direction)>=inkCoverage(x,y,.35,direction));
    }
    if (x>.49 && x<.51) edge.push(inkCoverage(x,y,.5));
  }
  assert.ok(Math.max(...edge)-Math.min(...edge)>.3,'The wet edge varies along its length');
  assert.ok(inkCoverage(.1,.5,.5)>.9);
  assert.equal(inkCoverage(.9,.5,.5),0);
  assert.ok(inkCoverage(.9,.5,.5,-1)>.9);
  assert.equal(inkCoverage(.1,.5,.5,-1),0);
});

test('rapid hovering starts from the previous target photograph without retaining a composite', async t => {
  const f=fixture(t);
  f.hover(1); await f.loaded(0); f.advance(0); f.advance(300);
  const previousFrame=[...f.frames.keys()][0], operationCount=f.operations.length;
  f.hover(2); await f.loaded(1);
  assert.equal(f.draws.includes(f.canvas),false,'Never copy a partially revealed canvas');
  assert.equal(f.operations[operationCount].src,'/forest.webp','Start with the clean previous target');
  assert.equal(f.frames.has(previousFrame),false,'The old animation must be settled first');
  assert.equal(f.frames.size,1);
  assert.equal(f.image.src,'/mist.webp');
  f.document.hidden=true; f.document.dispatchEvent(event('visibilitychange'));
  assert.equal(f.frames.size,0);
  assert.equal(f.canvas.dataset.running,undefined);
});

test('both reveal directions keep the incoming photograph aligned and unblurred', async t => {
  const f=fixture(t);
  for (const [index, pending, start] of [[2,0,0],[1,1,1000]]) {
    const operationCount=f.operations.length;
    f.hover(index); await f.loaded(pending); f.advance(start); f.advance(start+450);
    const operations=f.operations.slice(operationCount);
    const incoming=operations.find(operation=>operation.source===f.pending[pending]).canvas;
    const incomingDraws=operations.filter(operation=>operation.source===incoming);
    assert.ok(incomingDraws.length>1);
    assert.ok(incomingDraws.every(operation=>
      operation.rect.join(',')===[0,0,f.canvas.width,f.canvas.height].join(',')),
    'The revealed image must fill the mask bounds, including the swept edge');
    assert.ok(operations.every(operation=>operation.filter==='none'),'The mask alone softens the edge');
    f.advance(start+899);
    assert.equal(f.canvas.dataset.running,'true');
    f.advance(start+900);
    assert.equal(f.canvas.dataset.running,undefined);
    assert.equal(f.frames.size,0);
  }
});

test('returning to the selected image keeps one reveal and returning to an earlier image uses a clean source', async t => {
  const f=fixture(t);
  f.hover(1); await f.loaded(0); f.advance(0); f.advance(300);
  const frame=[...f.frames.keys()][0];
  f.hover(1); await Promise.resolve();
  assert.deepEqual([...f.frames.keys()],[frame]);
  assert.equal(f.pending.length,1);
  f.hover(0); await f.loaded(1);
  assert.equal(f.image.src,'/water.webp');
  assert.equal(f.controls[0].dataset.active,'true');
  assert.equal(f.draws.includes(f.canvas),false);
  assert.equal(f.frames.size,1);
});

test('a failed load during a reveal leaves its target intact and permits a later retry', async t => {
  const f=fixture(t);
  f.hover(1); await f.loaded(0); f.advance(0); f.advance(300);
  const frame=[...f.frames.keys()][0];
  f.hover(2); f.pending[1].onerror(); await Promise.resolve();
  assert.equal(f.image.src,'/forest.webp');
  assert.deepEqual([...f.frames.keys()],[frame]);
  f.hover(2); await f.loaded(2);
  assert.equal(f.image.src,'/mist.webp');
  assert.equal(f.draws.includes(f.canvas),false);
});

test('an undecoded previous target settles its old reveal before falling back to the native image', async t => {
  const f=fixture(t);
  f.hover(1); await f.loaded(0); f.advance(0); f.advance(300);
  f.image.complete=false;
  f.hover(2); await f.loaded(1);
  assert.equal(f.image.src,'/mist.webp');
  assert.equal(f.frames.size,0);
  assert.equal(f.canvas.dataset.running,undefined,'An obsolete canvas must not cover the new target');
});

test('hover copy movement clears on leave, scroll, and reduced motion', t => {
  const f=fixture(t);
  f.controls[0].dispatchEvent(event('pointerenter',{pointerType:'mouse',clientX:240,clientY:160}));
  assert.ok(f.controls[0].style['--entry-x']);
  f.window.dispatchEvent(event('scroll'));
  assert.equal(f.controls[0].style['--entry-x'],undefined);
  f.controls[0].dispatchEvent(event('pointermove',{pointerType:'mouse',clientX:260,clientY:180}));
  f.controls[0].dispatchEvent(event('pointerleave'));
  assert.equal(f.controls[0].style['--entry-x'],undefined);
  f.instance.setMotion(false);
  f.controls[0].dispatchEvent(event('pointermove',{pointerType:'mouse',clientX:260,clientY:180}));
  assert.equal(f.controls[0].style['--entry-x'],undefined);
});

test('missing Canvas still switches the native preview and preserves navigation', async t => {
  const f=fixture(t,{canvasAvailable:false});
  f.hover(1);await f.loaded(0);
  assert.equal(f.image.src,'/forest.webp');
  assert.equal(f.root.dataset.previewReady,'true');
  assert.equal(f.frames.size,0);
});

test('history restores the native cover synchronously and rejects a pending hover load', async t => {
  const f = fixture(t, { variant:'showcase', localHover:true });
  f.hover(1);
  f.controls[2].dataset.inkColor = 'true';
  f.controls[2].dataset.inkAspect = '5/4';
  f.window.dispatchEvent(new CustomEvent('siteviewtransitionprepare', {
    detail:{key:'/journal/mist/', section:f.section},
  }));
  assert.equal(f.image.src, '/mist.webp');
  assert.equal(f.reveal.href, '/journal/mist/');
  assert.equal(f.reveal.dataset.vtImage, '/journal/mist/');
  assert.equal(f.image.dataset.printColor, 'true');
  assert.equal(f.root.style['--thumbnail-aspect-ratio'], '5/4');
  assert.equal(f.root.style['--cover-aspect-ratio'], undefined);
  await f.loaded(0);
  f.elapse(1000);
  assert.equal(f.image.src, '/mist.webp', 'An earlier hover must not replace the restored cover');
  assert.equal(f.root.style['--thumbnail-aspect-ratio'], '5/4');
  assert.equal(f.root.style['--cover-aspect-ratio'], undefined);
});

test('the 5:4 preview frame stays fixed through delayed and coalesced image changes', async t => {
  const f=fixture(t,{variant:'showcase',localHover:true});
  assert.equal(f.root.style['--thumbnail-aspect-ratio'],'5/4');
  f.hover(1);
  assert.equal(f.root.style['--thumbnail-aspect-ratio'],'5/4');
  await f.loaded(0);
  assert.equal(f.image.src,'/forest.webp');
  assert.equal(f.root.style['--cover-aspect-ratio'],undefined,'A photograph cannot override the frame');
  f.hover(0); await f.loaded(1);
  assert.equal(f.root.style['--thumbnail-aspect-ratio'],'5/4');
  f.elapse(400);
  assert.equal(f.image.src,'/water.webp');
  assert.equal(f.root.style['--thumbnail-aspect-ratio'],'5/4');
  assert.equal(f.root.style['--cover-aspect-ratio'],undefined);
});

test('initialization retains a cover already selected before the module arrived',t=>{
  const f=fixture(t,{variant:'showcase',localHover:true,initialImage:'forest'});
  assert.equal(f.reveal.href,'/journal/forest/');assert.equal(f.image.src,'/forest.webp');
  assert.equal(f.image.dataset.printOriginal,'/original-forest.webp');
  assert.equal(f.root.style['--thumbnail-aspect-ratio'],'5/4');
  assert.equal(f.root.style['--cover-aspect-ratio'],undefined);
});

test('posters and original GPU inputs stay paired on hover and native history restoration',async t=>{
  const f=fixture(t,{variant:'showcase',localHover:true});
  f.hover(1);await f.loaded(0);
  assert.equal(f.image.src,'/forest.webp');assert.equal(f.image.dataset.printOriginal,'/original-forest.webp');
  f.window.dispatchEvent(new CustomEvent('siteviewtransitionprepare',{detail:{key:'/journal/mist/',section:f.section}}));
  assert.equal(f.image.src,'/mist.webp');assert.equal(f.image.dataset.printOriginal,'/original-mist.webp');
  delete f.controls[0].dataset.inkOriginal;
  f.window.dispatchEvent(new CustomEvent('siteviewtransitionprepare',{detail:{key:'/journal/water/',section:f.section}}));
  assert.equal(f.image.src,'/water.webp');assert.equal(f.image.dataset.printOriginal,'');
});
