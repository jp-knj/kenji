/** Profile behavior and lifecycle tests; browser rendering is reported separately. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {setMaxListeners} from 'node:events';
import {readFileSync} from 'node:fs';
import {mountReflectionStudy} from '../../public/reflection-study.js';
import {createProfileTargets, cityLayout, languageComposition, POINT_COUNT} from '../../public/profile-shapes.js';
setMaxListeners(0);

function fixture(config = {}) {
  let now = 0, sequence = 0;
  const callbacks = new Map(), observers = [], changes = [], motionChanges = [];
  let rect = {left: 0, top: 100, right: 1040, bottom: 460, width: 1040, height: 360};
  const dataName = name => name.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
  class Element extends EventTarget {
    constructor(attributes = {}) {
      super(); this.attributes = new Map(Object.entries(attributes)); this.children = [];
      this.dataset = {}; this.style = {}; this.hidden = false; this.textContent = '';
      for (const [name, value] of this.attributes) if (name.startsWith('data-')) this.dataset[dataName(name)] = value;
    }
    append(...elements) { this.children.push(...elements); }
    querySelectorAll(selector) {
      return this.children.flatMap(child => [...(child.attributes.has(selector.slice(1, -1)) ? [child] : []), ...child.querySelectorAll(selector)]);
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
    setAttribute(name, value) { this.attributes.set(name, String(value)); }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    removeAttribute(name) { this.attributes.delete(name); }
    getBoundingClientRect() { return rect; }
    focus() {
      if (document.activeElement === this) return;
      document.activeElement?.dispatchEvent(new Event('blur')); document.activeElement = this; this.dispatchEvent(new Event('focus'));
    }
  }
  class Observer {
    constructor(callback) { this.callback = callback; this.targets = []; observers.push(this); }
    observe(target) { this.targets.push(target); }
    disconnect() { this.targets = []; }
  }
  class Intersection extends Observer {}
  const reduced = Object.assign(new EventTarget(), {matches: Boolean(config.reduced)});
  const document = Object.assign(new EventTarget(), {hidden: false, activeElement: null, documentElement: new Element()});
  const window = Object.assign(new EventTarget(), {devicePixelRatio: 3, innerWidth: 1440, innerHeight: 1000});
  Object.assign(globalThis, {document, window, matchMedia: () => reduced, ResizeObserver: Observer, IntersectionObserver: Intersection,
    requestAnimationFrame: callback => { callbacks.set(++sequence, callback); return sequence; }, cancelAnimationFrame: id => callbacks.delete(id)});
  const root = new Element(), canvas = new Element({'data-reflection-canvas': ''});
  const dots = [];
  const context = {setTransform() {}, clearRect() { dots.length = 0; }, beginPath() {}, arc(x,y,radius) { dots.push({x,y,radius}); }, fill() { if (config.drawFails) throw new Error('Draw failed'); }};
  canvas.getContext = () => { if (config.contextThrows) throw new Error('No context'); return config.noContext ? null : context; };
  const surface = new Element({'data-reflection-interaction': ''}); surface.append(canvas);
  const entrances = new Element({'data-profile-entrances': ''}), heading = new Element({'data-profile-heading': ''});
  const buttons = [], panels = [], figures = [];
  for (const key of ['letters', 'city', 'language']) {
    buttons.push(new Element({'data-profile-shape': key})); panels.push(new Element({'data-profile-panel': key})); figures.push(new Element({'data-profile-figure': key}));
    panels.at(-1).textContent = `${key}: full profile text`;
  }
  entrances.append(...buttons); surface.append(...figures);
  const motionButton = new Element({'data-reflection-motion': ''}), motionLabel = new Element({'data-reflection-motion-label': ''}), status = new Element({'data-reflection-status': ''});
  root.append(surface, entrances, heading, ...panels, motionButton, motionLabel, status);
  const instance = mountReflectionStudy(root, {motion: config.motion,
    onStateChange: value => changes.push(value), onMotionChange: (enabled, detail) => motionChanges.push({enabled, ...detail})});
  const event = (target, type, properties = {}) => {
    const event = Object.assign(new Event(type, {cancelable: true}), properties); target.dispatchEvent(event); return event;
  };
  const step = (ms = 1000/30) => { now += ms; const pending = [...callbacks.values()]; callbacks.clear(); pending.forEach(callback => callback(now)); };
  const visible = value => observers.filter(observer => observer instanceof Intersection).forEach(observer => observer.callback([{isIntersecting: value}]));
  const resize = (width, height = 360) => { rect = {...rect, width, height, right: rect.left + width, bottom: rect.top + height}; observers.filter(observer => !(observer instanceof Intersection)).forEach(observer => observer.callback([])); };
  const transition = state => { document.documentElement.dataset.vtState = state; event(window, 'siteviewtransitionstatechange', {detail: {state}}); };
  return {instance, root, buttons, panels, figures, canvas, entrances, heading, status, motionButton, motionLabel, context, dots,
    callbacks, observers, changes, motionChanges, document, window, reduced, event, step, visible, resize, transition};
}

test('three entry methods share one selection; only keyboard and click changes announce', t => {
  const f = fixture(); t.after(() => f.instance.destroy()); f.step();
  assert.equal(f.instance.getState().selected, 'letters');
  assert.deepEqual(f.panels.map(panel => panel.hidden), [false, true, true]);
  f.event(f.buttons[1], 'pointerenter', {pointerType: 'touch'}); assert.equal(f.instance.getState().selected, 'letters');
  f.event(f.buttons[1], 'pointerenter', {pointerType: 'mouse'});
  assert.equal(f.instance.getState().selected, 'city'); assert.equal(f.status.textContent, '');
  f.buttons[2].focus(); assert.match(f.status.textContent, /language/);
  assert.equal(f.buttons[2].getAttribute('aria-pressed'), 'true');
  assert.equal(f.event(f.buttons[2], 'keydown', {key: 'ArrowRight'}).defaultPrevented, true);
  assert.equal(f.document.activeElement, f.buttons[0]); assert.equal(f.instance.getState().selected, 'letters');
  f.event(f.buttons[0], 'keydown', {key: 'ArrowLeft'}); assert.equal(f.document.activeElement, f.buttons[2]);
  const changes = f.changes.length; f.event(f.buttons[2], 'click'); assert.equal(f.changes.length, changes);
  f.event(f.buttons[1], 'pointerdown', {pointerType: 'touch'}); f.buttons[1].focus();
  assert.equal(f.instance.getState().selected, 'language');
  f.event(f.buttons[1], 'click'); assert.equal(f.instance.getState().selected, 'city'); assert.match(f.status.textContent, /city/);
  assert.deepEqual(f.figures.map(figure => figure.hidden), [true, false, true]);
});

test('the same 4800 points morph for 1.8 seconds; one clock caps paints at 30fps and DPR at 2', t => {
  const f = fixture(); t.after(() => f.instance.destroy()); f.step();
  assert.equal(f.instance.getState().dpr, 2); assert.equal(f.instance.getState().points, 4800);
  f.event(f.buttons[1], 'click'); assert.equal(f.instance.getState().morph, 0);
  const frames = f.instance.getState().frames; f.step(16); assert.equal(f.instance.getState().frames, frames);
  f.step(18); assert.equal(f.instance.getState().frames, frames+1);
  for (let i=0;i<26;i++) f.step();
  assert.ok(f.instance.getState().morph > .48 && f.instance.getState().morph < .53);
  for (let i=0;i<28;i++) f.step();
  assert.equal(f.instance.getState().morph, 1);
  const start = f.instance.getState().frames;
  const time = f.instance.getState().time;
  for (let i=0;i<60;i++) f.step(1000/60);
  assert.equal(f.instance.getState().frames - start, 30);
  assert.ok(Math.abs(f.instance.getState().time - time - 1) < .001);
});

test('hover creates the same bounded ripple as a click, then settles without a persistent circular gap', t => {
  const f = fixture(); t.after(() => f.instance.destroy()); f.step();
  const surface=f.root.querySelector('[data-reflection-interaction]'), first=f.dots[0];
  const position={pointerType:'mouse',clientX:first.x+10,clientY:first.y+100};
  const hover=f.event(surface,'pointermove',position);
  assert.equal(hover.defaultPrevented,false); assert.equal(f.instance.getState().ripples,1);
  f.step();
  const state=f.instance.getState(), target=createProfileTargets(state.width,state.height).letters;
  const x=target[0];
  assert.ok(Math.abs(f.dots[0].x-x*state.width)>1);
  for(let i=0;i<20;i++) f.event(surface,'pointermove',position);
  assert.equal(f.instance.getState().ripples,1);
  for(let i=0;i<80;i++) f.step();
  assert.equal(f.instance.getState().ripples,0);
  const y=target[1]+Math.sin(f.instance.getState().time*.7+x*8)*.0024;
  assert.ok(Math.abs(f.dots[0].x-x*state.width)<.00001);
  assert.ok(Math.abs(f.dots[0].y-y*state.height)<.00001);
  f.event(surface,'pointermove',position); assert.equal(f.instance.getState().ripples,0);
  f.event(surface,'pointermove',{...position,clientX:position.clientX+40}); assert.equal(f.instance.getState().ripples,1);
  f.event(surface,'pointermove',{...position,pointerType:'touch',clientX:position.clientX+100}); assert.equal(f.instance.getState().ripples,1);
  for(let i=0;i<8;i++) f.event(surface,'pointerdown',position);
  assert.equal(f.instance.getState().ripples,4);
  f.instance.setMotion(false); assert.equal(f.instance.getState().ripples,0);
  f.event(surface,'pointermove',{...position,clientX:position.clientX+200}); assert.equal(f.instance.getState().ripples,0);
});

test('entrances drift within 2px/4px and freeze independently during mouse hover and focus', t => {
  const f = fixture(); t.after(() => f.instance.destroy());
  for (let i=0;i<60;i++) f.step();
  f.event(f.buttons[0], 'pointerenter', {pointerType: 'mouse'}); f.buttons[1].focus();
  const held = f.buttons.slice(0,2).map(button => button.style.transform), moving = f.buttons[2].style.transform;
  for (let i=0;i<60;i++) f.step();
  assert.deepEqual(f.buttons.slice(0,2).map(button => button.style.transform), held);
  assert.notEqual(f.buttons[2].style.transform, moving);
  for (const button of f.buttons) {
    const [x,y] = button.style.transform.match(/-?\d+\.\d+/g).map(Number);
    assert.ok(Math.abs(x)<=2 && Math.abs(y)<=4); assert.doesNotMatch(button.style.transform, /rotate|scale/);
  }
  f.event(f.buttons[0], 'pointerleave'); f.event(f.buttons[1], 'blur'); f.step();
  assert.notDeepEqual(f.buttons.slice(0,2).map(button => button.style.transform), held);
});

test('heading floats only during mouse hover, holds on leave, and obeys motion preferences', t => {
  const f = fixture(); t.after(() => f.instance.destroy()); f.step();
  const initial = f.heading.style.transform;
  for (let i=0;i<180;i++) f.step();
  assert.equal(f.heading.style.transform, initial);
  f.event(f.heading, 'pointerenter', {pointerType: 'touch'}); f.step();
  assert.equal(f.heading.style.transform, initial);
  f.event(f.heading, 'pointerenter', {pointerType: 'mouse'}); f.step();
  assert.notEqual(f.heading.style.transform, initial);
  f.event(f.heading, 'pointerleave'); const held=f.heading.style.transform;
  for (let i=0;i<60;i++) f.step();
  assert.equal(f.heading.style.transform, held);
  f.event(f.buttons[1], 'click'); f.step(); assert.equal(f.heading.style.transform, held);
  f.event(f.heading, 'pointerenter', {pointerType: 'mouse'}); f.step();
  assert.notEqual(f.heading.style.transform, held);
  const beforeSwitch = f.heading.style.transform;
  f.event(f.buttons[0], 'click'); assert.equal(f.heading.style.transform, beforeSwitch);
  f.step(); assert.notEqual(f.heading.style.transform, initial);
  assert.ok(f.instance.getState().time > 6);
  for (let i=0;i<540;i++) {
    f.step();
    const [x,y] = f.heading.style.transform.match(/-?\d+\.\d+/g).map(Number);
    assert.ok(Math.abs(x)<=3 && Math.abs(y)<=5);
    assert.doesNotMatch(f.heading.style.transform, /rotate|scale|skew/);
    assert.equal(f.heading.style.filter, undefined);
  }
  f.instance.setMotion(false); f.step(); const paused=f.heading.style.transform;
  f.event(f.buttons[2], 'click'); f.step(); f.step(1000);
  assert.equal(f.heading.style.transform, paused);
  f.instance.setMotion(true); f.step(); f.step(); assert.notEqual(f.heading.style.transform, paused);
  f.event(f.heading, 'pointercancel'); const cancelled=f.heading.style.transform; f.step();
  assert.equal(f.heading.style.transform, cancelled);
  f.event(f.heading, 'pointerenter', {pointerType: 'mouse'});
  f.reduced.matches=true; f.event(f.reduced,'change'); f.step(); const reduced=f.heading.style.transform;
  f.instance.setMotion(true); f.step(); f.step(1000); assert.equal(f.heading.style.transform,reduced);
});

test('motion off switches immediately; OS reduced motion overrides even explicit enable', t => {
  const f = fixture(); t.after(() => f.instance.destroy()); f.step();
  f.event(f.motionButton, 'click'); assert.equal(f.motionChanges.at(-1).source, 'local');
  f.step(); const paused = f.instance.getState(); f.step(1000);
  assert.equal(f.instance.getState().time, paused.time); assert.equal(f.callbacks.size, 0);
  f.event(f.buttons[2], 'click'); assert.equal(f.instance.getState().morph, 1);
  assert.equal(f.instance.getState().selected, 'language'); f.step(); assert.equal(f.callbacks.size, 0);
  f.reduced.matches = true; f.event(f.reduced, 'change'); f.instance.setMotion(true); f.step();
  assert.equal(f.instance.getState().motion, false); assert.equal(f.motionButton.disabled, true);
  const reduced = f.instance.getState(); f.step(1000); assert.equal(f.instance.getState().frames, reduced.frames);
  assert.equal(f.changes.at(-1).motion, false);
  f.reduced.matches = false; f.event(f.reduced, 'change'); f.step(); f.step();
  assert.equal(f.instance.getState().motion, true); assert.ok(f.instance.getState().time > reduced.time);
});

test('offscreen, tab hiding, transitions and BFCache freeze time; restore remeasures and keeps selection', t => {
  const f = fixture(); t.after(() => f.instance.destroy()); f.step(); f.event(f.heading,'pointerenter',{pointerType:'mouse'}); f.event(f.buttons[1], 'click'); f.step();
  const gates = [
    [() => f.visible(false), () => f.visible(true)],
    [() => {f.document.hidden=true; f.event(f.document,'visibilitychange');}, () => {f.document.hidden=false; f.event(f.document,'visibilitychange');}],
    [() => f.transition('leaving'), () => f.transition('complete')],
    [() => f.event(f.window,'pagehide',{persisted:true}), () => f.event(f.window,'pageshow',{persisted:true})],
  ];
  for (const [stop,resume] of gates) {
    stop(); const held=f.instance.getState(), heading=f.heading.style.transform; f.step(1000);
    assert.equal(f.instance.getState().time,held.time); assert.equal(f.instance.getState().frames,held.frames); assert.equal(f.callbacks.size,0);
    assert.equal(f.heading.style.transform,heading);
    resume(); f.step(); f.step(); assert.ok(f.instance.getState().frames>held.frames); assert.equal(f.instance.getState().selected,'city');
  }
  for (const width of [320,390,768,1440]) { f.resize(width); f.step(); assert.equal(f.instance.getState().width,width); }
  f.event(f.window,'pagehide',{persisted:true}); f.window.devicePixelRatio=1;
  f.event(f.window,'pageshow',{persisted:true}); assert.equal(f.instance.getState().dpr,1);
});

test('BFCache preserves an unfinished morph when the diagram dimensions have not changed', t => {
  const f = fixture(); t.after(() => f.instance.destroy()); f.step(); f.event(f.buttons[1], 'click'); f.step();
  const morph = f.instance.getState().morph;
  f.event(f.window,'pagehide',{persisted:true}); f.step(3000);
  f.event(f.window,'pageshow',{persisted:true}); assert.equal(f.instance.getState().morph, morph);
  f.step(); assert.equal(f.instance.getState().morph, morph);
});

test('Canvas setup, draw and context-loss failures retain selectable static figures and copy', () => {
  for (const config of [{noContext:true},{contextThrows:true},{drawFails:true},{}]) {
    const f = fixture(config); f.step();
    if (!Object.keys(config).length) f.event(f.canvas,'contextlost');
    assert.equal(f.instance.getState().renderer,'static'); assert.equal(f.root.dataset.reflectionReady,'false');
    f.event(f.buttons[2],'click'); f.step(); assert.equal(f.instance.getState().selected,'language');
    assert.deepEqual(f.figures.map(figure=>figure.hidden),[true,true,false]); assert.equal(f.entrances.hidden,false);
    f.instance.destroy();
  }
});

test('destroy cancels callbacks, restores baseline HTML and cannot restart from queued observers or API calls', () => {
  const f = fixture(); f.step(); const before=f.instance.getState(); const queued=[...f.callbacks.values()];
  f.event(f.window,'pagehide',{persisted:false}); assert.equal(f.instance.getState().destroyed,true);
  f.instance.setMotion(true); f.visible(true); f.resize(390); f.event(f.window,'pageshow',{persisted:true});
  f.event(f.buttons[1],'click'); queued.forEach(callback=>callback(9000)); f.step(); f.instance.destroy();
  assert.equal(f.callbacks.size,0); assert.equal(f.instance.getState().frames,before.frames);
  assert.equal(f.instance.getState().selected,'letters'); assert.equal(f.entrances.hidden,true);
  assert.ok(f.panels.every(panel=>!panel.hidden)); assert.ok(f.figures.every(figure=>!figure.hidden));
  assert.ok(f.observers.every(observer=>!observer.targets.length));
  assert.equal(f.heading.style.transform,'');
});

test('the language workspace stays within one fitted composition on desktop and phones', () => {
  for (const width of [272,320,390,520,521,768,1040,1440]) {
    const height=width<=520?760:922;
    const targets=createProfileTargets(width,height), layout=languageComposition(width,height);
    for (const points of Object.values(targets)) { assert.equal(points.length,POINT_COUNT*3); assert.ok([...points].every(Number.isFinite)); }
    const language=targets.language;
    for (let i=0;i<POINT_COUNT;i++) {
      const x=language[i*3]*width, y=language[i*3+1]*height;
      assert.ok(x>0 && x<width && y>0 && y<height);
      assert.ok(x>=layout.left && x<=layout.left+layout.referenceWidth*layout.scale);
      assert.ok(y>=layout.top && y<=layout.top+layout.referenceHeight*layout.scale);
    }
    assert.equal(layout.compact,width<=520);
  }
});

test('the language screen, code and conversation drift together without separating', t => {
  const f=fixture(); t.after(()=>f.instance.destroy()); f.step();
  f.event(f.buttons[2],'click');
  for(let i=0;i<60;i++) f.step();
  const before=f.dots.map(point=>({...point}));
  for(let i=0;i<15;i++) f.step();
  const dx=f.dots[0].x-before[0].x, dy=f.dots[0].y-before[0].y;
  assert.ok(Math.abs(dy)>.01);
  assert.ok(f.dots.every((point,index)=>Math.abs(point.x-before[index].x-dx)<.00001
    && Math.abs(point.y-before[index].y-dy)<.00001));
});

test('both language SVGs retain the Canvas composition and all 4800 points', () => {
  for(const width of [320,390,520,521,768,1440]) {
    const height=760, layout=languageComposition(width,height);
    const svg=readFileSync(new URL(`../../public/assets/profile/language${layout.compact?'-compact':''}.svg`,import.meta.url),'utf8');
    const dots=[...svg.matchAll(/M([\d.-]+) ([\d.-]+)h0/g)].map(match=>[Number(match[1]),Number(match[2])]);
    assert.equal(dots.length,4800);
    const positions=new Map();
    for(const point of dots) {
      const key=`${Math.floor(point[0]*10)},${Math.floor(point[1]*10)}`;
      if(!positions.has(key)) positions.set(key,[]);
      positions.get(key).push(point);
    }
    const target=createProfileTargets(width,height).language;
    for(let i=0;i<POINT_COUNT;i++) {
      const x=(target[i*3]*width-layout.left)/layout.scale, y=(target[i*3+1]*height-layout.top)/layout.scale;
      let found=false;
      for(let dx=-1;dx<=1;dx++) for(let dy=-1;dy<=1;dy++) {
        found ||= (positions.get(`${Math.floor(x*10)+dx},${Math.floor(y*10)+dy}`)||[])
          .some(point=>Math.hypot(point[0]-x,point[1]-y)<.02);
      }
      assert.ok(found,`SVG and Canvas differ at ${width}px, point ${i}`);
    }
  }
});

test('the enlarged silhouettes gain distinct points rather than stacking repeated samples', () => {
  for (const [width,height] of [[320,760],[768,720],[1440,922]]) {
    for (const [name,points] of Object.entries(createProfileTargets(width,height))) {
      const positions = new Set();
      for (let i=0;i<points.length;i+=3) positions.add(`${points[i]},${points[i+1]}`);
      assert.ok(positions.size >= 4700, `${name} at ${width}px has ${positions.size} distinct points`);
    }
  }
});

test('Hangzhou landscape preserves pagoda proportions and keeps trees and pond inside the expanded desktop and phone fields', () => {
  let aspect=null;
  for (const [width,height] of [[320,760],[390,760],[768,720],[1440,922]]) {
    const points=createProfileTargets(width,height).city, layout=cityLayout(width,height), scene=[];
    for(let i=0;i<POINT_COUNT;i++) scene.push({x:points[i*3]*width,y:points[i*3+1]*height,alpha:points[i*3+2]});
    const tower=scene.filter(p=>p.alpha>.81);
    assert.ok(tower.length>450);
    const ratio=(Math.max(...tower.map(p=>p.y))-Math.min(...tower.map(p=>p.y)))
      /(Math.max(...tower.map(p=>p.x))-Math.min(...tower.map(p=>p.x)));
    if(aspect===null) aspect=ratio; else assert.ok(Math.abs(ratio-aspect)<.001);
    assert.ok(scene.filter(p=>p.x<width*.4 && p.y<layout.waterline*height && p.alpha>.45).length>150);
    assert.ok(scene.some(p=>p.x<width*.15 && p.y>layout.waterline*height));
    assert.ok(scene.some(p=>p.x>width*.85 && p.y>layout.waterline*height));
    assert.ok(scene.filter(p=>p.y>layout.waterline*height && p.alpha<.4).length>300);
    assert.ok(scene.every(p=>p.x>0 && p.x<width && p.y>0 && p.y<height));
  }
});

test('wide, medium and portrait SVG compositions match Canvas positions in the expanded fields', () => {
  for (const [width,height,sourceWidth,sourceHeight] of [[320,760,350,440],[390,760,350,440],[768,720,780,660],[1440,922,1040,572]]) {
    const actual=createProfileTargets(width,height).city, source=createProfileTargets(sourceWidth,sourceHeight).city;
    const scale=Math.min(width/sourceWidth,height/sourceHeight);
    const left=(width-sourceWidth*scale)*.5, top=(height-sourceHeight*scale)*.22;
    for(let i=0;i<POINT_COUNT;i++) {
      assert.ok(Math.abs(actual[i*3]*width-(left+source[i*3]*sourceWidth*scale))<.002);
      assert.ok(Math.abs(actual[i*3+1]*height-(top+source[i*3+1]*sourceHeight*scale))<.002);
    }
  }
});
