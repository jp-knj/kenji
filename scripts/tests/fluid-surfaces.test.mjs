import test from 'node:test';
import assert from 'node:assert/strict';
import { mountFluidSurfaces } from '../../src/scripts/fluid-surfaces.js';

class Element extends EventTarget {
  dataset = {};
  attributes = new Map();
  values = new Map();
  style = {
    setProperty: (key, value) => this.values.set(key, value),
    removeProperty: key => this.values.delete(key),
  };
  setAttribute(key, value) { this.attributes.set(key, value); }
  getBoundingClientRect() { return {left: 40, top: 100, right: 640, bottom: 500, width: 600, height: 400}; }
}
function fixture(t, { reduced = false, coarse = false, observer = true, strength = 1, printed = false, inkRoll = false, heading = false, height = 400 } = {}) {
  let now = 0, next = 0, observe;
  const frames = new Map(), surfaces = [new Element(), new Element()], triggers = [new Element(), new Element()];
  for(const element of [...surfaces,...triggers]) element.getBoundingClientRect=()=>({left:40,top:100,right:640,bottom:100+height,width:600,height});
  if(heading)surfaces.forEach(surface=>{surface.dataset.fluidHeading='';surface.dataset.fluidText='';});
  surfaces[0].dataset.fluidStrength = String(strength);
  if(inkRoll)surfaces.forEach(surface=>{surface.dataset.inkRoll=inkRoll===true?'':inkRoll;});
  const poses = [null, null], allocations = [0, 0], disposals = [0, 0];
  surfaces.forEach((surface, i) => {
    surface.querySelectorAll = () => [];
    surface.querySelector = selector => printed && i === 0 && selector === '[data-fluid-content][data-shared-print]' ? {} : null;
    surface.closest = () => triggers[i];
  });
  const root = {querySelectorAll: () => surfaces};
  const win = Object.assign(new EventTarget(), {scrollY: 0});
  const doc = Object.assign(new EventTarget(), {hidden: false});
  const os = Object.assign(new EventTarget(), {matches: reduced});
  const touch = Object.assign(new EventTarget(), {matches: coarse});
  const globals = {
    window: win, document: doc, innerHeight: 900,
    matchMedia: query => query.includes('coarse') ? touch : os,
    requestAnimationFrame: callback => { frames.set(++next, callback); return next; },
    cancelAnimationFrame: id => frames.delete(id),
    IntersectionObserver: observer ? class { constructor(callback) { observe = callback; } observe() {} disconnect() {} } : undefined,
  };
  const originals = Object.fromEntries(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  Object.entries(globals).forEach(([key, value]) => Object.defineProperty(globalThis, key, {value, writable: true, configurable: true}));
  const instance = mountFluidSurfaces(root, {rendererFactory: element => {
    const i = surfaces.indexOf(element);
    allocations[i]++;
    return { render(pose) { poses[i] = pose; return true; }, reset() { poses[i] = null; }, destroy() { poses[i] = null; disposals[i]++; } };
  }});
  t.after(() => {
    instance.destroy();
    Object.entries(originals).forEach(([key, descriptor]) => descriptor
      ? Object.defineProperty(globalThis, key, descriptor) : delete globalThis[key]);
  });
  const event = (target, type, data = {}) => {
    const event = new Event(type, {cancelable: true});
    Object.entries(data).forEach(([key,value])=>Object.defineProperty(event,key,{value}));
    target.dispatchEvent(event); return event;
  };
  const step = (ms = 1000 / 60) => {
    now += ms;
    const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(callback => callback(now));
  };
  return {instance, root, surfaces, triggers, win, doc, os, touch, frames, event, step, allocations, disposals,
    run(seconds) { for (let i = 0; i < seconds * 60; i++) step(); },
    scroll(y) { win.scrollY = y; return event(win, 'scroll', {timeStamp:now}); },
    scale(i = 0) { return poses[i] ? Math.min(22, poses[i].energy * 14 + Math.abs(poses[i].bend) * 9) : 0; },
    y(i = 0) { return (poses[i]?.bend || 0) * 4; },
    pose(i = 0) { return poses[i]; },
    visible(value) { observe(surfaces.map(target => ({target, isIntersecting: value, boundingClientRect: target.getBoundingClientRect()}))); },
  };
}

test('native images play one entry pass and ignore later scroll input',t=>{
  const f=fixture(t,{inkRoll:true});f.visible(true);f.step();
  assert.equal(f.pose().sweep[0],0);assert.equal(f.pose().sweep[1],1);
  f.run(.3);assert.ok(f.pose().sweep[0]>0&&f.pose().sweep[0]<1);
  assert.equal(f.pose().bend,0);assert.equal(f.pose().energy,0);
  f.run(.4);assert.equal(f.pose(),null);assert.equal(f.frames.size,0);
  f.scroll(40);f.run(.1);f.scroll(0);f.run(.1);
  assert.equal(f.pose(),null);assert.equal(f.frames.size,0);
  f.visible(false);f.visible(true);f.run(.1);assert.equal(f.pose(),null);assert.equal(f.frames.size,0);
  f.event(f.triggers[0],'pointerdown');f.run(.1);assert.ok(f.pose().energy>0,'Pointer response remains available');
});

test('touch entry passes are softer and reduced motion cancels them without a replay',t=>{
  const f=fixture(t,{inkRoll:true,coarse:true});f.visible(true);f.step();
  assert.equal(f.pose().sweep[1],.6);f.run(.2);
  f.instance.setMotion(false);assert.equal(f.pose(),null);assert.equal(f.frames.size,0);
  f.instance.setMotion(true);f.visible(true);f.run(.1);assert.equal(f.pose(),null);
  f.scroll(100);f.run(.1);assert.equal(f.pose(),null);assert.equal(f.frames.size,0);
});

test('scroll direction drives bounded folds and inertia, then settles without an idle loop', t => {
  const f = fixture(t);
  assert.equal(f.frames.size, 0);
  assert.equal(f.scroll(140).defaultPrevented, false);
  f.run(.2);
  assert.ok(f.y() > 0);
  assert.ok(f.scale() > 4 && f.scale() <= 22);
  f.scroll(-100); f.run(.2);
  assert.ok(f.y() < 0, 'Reversing scroll reverses the fold');
  f.scroll(1e6);
  for (let i = 0; i < 80; i++) { f.step(); assert.ok(Math.abs(f.y()) <= 9.6); assert.ok(f.scale() <= 22); }
  f.run(5);
  assert.equal(f.frames.size, 0);
  assert.ok(f.scale() < .05);
});

test('offscreen rows release their renderers and lazily recreate them when scrolling back', t => {
  const f=fixture(t);
  f.scroll(100); f.run(.2);
  assert.deepEqual(f.allocations,[1,1]);
  f.visible(false);
  assert.deepEqual(f.disposals,[1,1]);
  assert.equal(f.frames.size,0);
  f.visible(true);
  assert.deepEqual(f.allocations,[1,1],'Visibility alone does not allocate a context');
  f.scroll(200); f.run(.2);
  assert.deepEqual(f.allocations,[2,2]);
  assert.ok(f.pose());
  f.instance.destroy();
  assert.deepEqual(f.disposals,[2,2]);
});

test('pointer and keyboard input deform images while click and touch scroll remain native', t => {
  const f = fixture(t);
  f.event(f.triggers[0], 'pointermove', {pointerType: 'mouse', clientX: 610, clientY: 450});
  f.run(.2); assert.ok(f.scale() > 0);
  assert.ok(f.pose().x > 0);
  assert.equal(f.scale(1), 0);
  assert.equal(f.event(f.triggers[0], 'click').defaultPrevented, false);
  f.event(f.triggers[0], 'pointerleave'); f.run(5);
  assert.equal(f.frames.size, 0);
  f.event(f.triggers[1], 'pointermove', {pointerType: 'touch', clientX: 500, clientY: 400});
  assert.equal(f.frames.size, 0);
  assert.equal(f.event(f.triggers[1], 'pointerdown', {pointerType: 'touch'}).defaultPrevented, false);
  assert.equal(f.event(f.triggers[1], 'pointercancel').defaultPrevented, false);
  f.run(.2); assert.ok(f.scale(1) > 0);
  f.instance.setMotion(false); f.instance.setMotion(true);
  f.event(f.triggers[0], 'focusin'); f.run(.2); assert.ok(f.scale() > 0);
});

test('printed surfaces keep their own water response without a competing cloth spring', t => {
  const f=fixture(t,{printed:true});
  f.event(f.triggers[0],'pointermove',{pointerType:'mouse',clientX:610,clientY:450});
  f.event(f.triggers[0],'pointerdown');
  f.event(f.triggers[0],'focusin');
  assert.equal(f.frames.size,0);
  f.scroll(100);f.run(.2);
  assert.deepEqual(f.allocations,[0,1],'Only ordinary images allocate a cloth renderer');
  assert.equal(f.pose(0),null);assert.ok(f.pose(1));
});

test('surface strength softens pointer and scroll response independently', t => {
  const f = fixture(t, {strength: .65});
  for (const trigger of f.triggers) f.event(trigger, 'pointermove', {pointerType:'mouse',clientX:610,clientY:450});
  f.run(.2);
  for (const key of ['bend', 'energy', 'x', 'y']) {
    assert.ok(Math.abs(f.pose(0)[key] - f.pose(1)[key] * .65) < 1e-9);
  }
  f.instance.setMotion(false); f.instance.setMotion(true);
  f.scroll(140); f.run(.2);
  assert.ok(f.pose(0).energy > 0 && f.pose(0).energy < f.pose(1).energy * .7);
  assert.ok(f.y(0) > 0 && f.y(0) < f.y(1) * .7);
  f.run(5);
  assert.equal(f.frames.size, 0);
});

test('reduced motion, offscreen surfaces and hidden documents stop and clear every effect', t => {
  const f = fixture(t);
  f.scroll(100); f.run(.2);
  f.os.matches = true; f.event(f.os, 'change');
  assert.equal(f.scale(), 0); assert.equal(f.frames.size, 0);
  f.scroll(200); assert.equal(f.frames.size, 0);
  f.os.matches = false; f.event(f.os, 'change');
  f.scroll(300); f.run(.2);
  f.visible(false); assert.equal(f.scale(), 0); assert.equal(f.frames.size, 0);
  f.scroll(2000); f.visible(true); f.scroll(2100); f.run(.2); assert.ok(f.scale() > 0);
  f.doc.hidden = true; f.event(f.doc, 'visibilitychange');
  assert.equal(f.scale(), 0); assert.equal(f.frames.size, 0);
});

test('touch amplitude is smaller and history restores a quiet baseline without duplicate handlers', t => {
  const f = fixture(t);
  f.scroll(100); f.run(.2); const desktopScale = f.scale();
  f.touch.matches = true; f.event(f.touch, 'change');
  f.scroll(200); f.run(.2); assert.ok(f.scale() < desktopScale * .6);
  f.event(f.win, 'pagehide', {persisted: true}); assert.equal(f.frames.size, 0);
  f.scroll(9000); f.event(f.win, 'pageshow'); assert.equal(f.frames.size, 0);
  f.scroll(9001); f.run(.2); assert.ok(f.scale() < 1);
  assert.equal(mountFluidSurfaces(f.root), f.instance);
  f.instance.destroy(); assert.equal(f.frames.size, 0);
  assert.equal(f.surfaces[0].values.size, 0);
  f.scroll(9500); assert.equal(f.frames.size, 0);
});

test('missing visibility observation preserves static native content', t => {
  const f = fixture(t, {observer: false});
  f.scroll(100); f.event(f.win, 'resize');
  f.event(f.triggers[0], 'pointerdown');
  assert.equal(f.frames.size, 0); assert.equal(f.scale(), 0);
});


test('About portrait opt-out suppresses the entry band without reintroducing scroll folding',t=>{
  const f=fixture(t,{inkRoll:'none'});f.visible(true);f.step();
  assert.deepEqual(f.allocations,[0,0]);assert.equal(f.frames.size,0);
  f.scroll(160);f.run(.2);assert.deepEqual(f.allocations,[0,0]);assert.equal(f.frames.size,0);
  f.event(f.triggers[0],'pointermove',{clientX:240,clientY:220});f.run(.2);
  assert.ok(f.pose().energy>0);assert.deepEqual(f.pose().sweep,[1,0]);
});


test('headings share hover strength across line heights and never start moving on scroll',t=>{
  const poses=[];
  for(const height of [90,240]) {
    const f=fixture(t,{heading:true,height,strength:.65});f.visible(true);f.scroll(120);f.run(.2);
    assert.deepEqual(f.allocations,[0,0]);assert.equal(f.frames.size,0);
    f.event(f.triggers[0],'pointermove',{clientX:340,clientY:100+height/2});f.run(.25);
    poses.push(f.pose());assert.ok(f.pose().energy>0);
    f.instance.destroy();
  }
  assert.equal(poses[0].energy,poses[1].energy);assert.equal(poses[0].bend,poses[1].bend);
});

test('the water clock runs at a calm pace while input still responds on the next frame',t=>{
  const f=fixture(t,{heading:true});f.visible(true);
  f.event(f.triggers[0],'pointerdown');f.step();assert.ok(f.pose().energy>0);
  f.run(1);assert.ok(f.pose().time>.6&&f.pose().time<.7);
  f.run(5);assert.equal(f.frames.size,0);
});
