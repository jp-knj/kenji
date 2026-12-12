import test from 'node:test';
import assert from 'node:assert/strict';
import { mountJournalPointerTilt } from '../../src/scripts/journal-pointer-tilt.js';

function fixture(t) {
  const root={dataset:{previewReady:'true'}},values=new Map(),frames=new Map();
  let now=0,serial=0;
  const section=Object.assign(new EventTarget(),{dataset:{journalTilt:''},
    getBoundingClientRect:()=>({left:24,right:1416,top:180,bottom:1250,width:1392}),
    querySelector:()=>({getBoundingClientRect:()=>({bottom:250})})});
  const reveal={offsetLeft:40,offsetTop:40,offsetWidth:520,offsetHeight:292,
    style:{setProperty:(k,v)=>values.set(k,v),removeProperty:k=>values.delete(k)},
  };
  root.querySelector=()=>reveal;
  const stage=Object.assign(new EventTarget(),{
    contains:element=>element===stage,
    getBoundingClientRect:()=>({left:800,top:280,width:600,height:420}),
  });
  const doc=Object.assign(new EventTarget(),{hidden:false,activeElement:null,documentElement:{}}),win=new EventTarget();
  const desktop=Object.assign(new EventTarget(),{matches:true}),reduced=Object.assign(new EventTarget(),{matches:false});
  const globals={document:doc,window:win,innerWidth:1440,innerHeight:1000,
    getComputedStyle:()=>({getPropertyValue:()=> '76px'}),matchMedia:q=>q.includes('reduced')?reduced:desktop,
    requestAnimationFrame:fn=>{frames.set(++serial,fn);return serial;},cancelAnimationFrame:id=>frames.delete(id),ResizeObserver:undefined};
  const originals=Object.fromEntries(Object.keys(globals).map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
  for(const [key,value] of Object.entries(globals))Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
  const instance=mountJournalPointerTilt(root,section,stage);
  t.after(()=>{instance.destroy();for(const [key,descriptor] of Object.entries(originals))descriptor?Object.defineProperty(globalThis,key,descriptor):delete globalThis[key];});
  const send=(target,type,props={})=>{const event=Object.assign(new Event(type,{cancelable:true}),props);target.dispatchEvent(event);return event;};
  const step=()=>{now+=1000/60;const pending=[...frames.values()];frames.clear();pending.forEach(fn=>fn(now));};
  return {root,section,stage,doc,win,desktop,reduced,instance,values,frames,send,step,
    move(x,y,type='mouse'){send(section,'pointermove',{clientX:x,clientY:y,pointerType:type});},
    run(n=90){for(let i=0;i<n;i++)step();},box:stage.getBoundingClientRect};
}

test('preview turns toward the pointer without changing its layout or running an idle clock',t=>{
  const f=fixture(t);f.move(200,400);f.step();
  assert.equal(f.root.dataset.pointerTilt,'true');
  assert.ok(parseFloat(f.values.get('--gaze-y'))<0);assert.ok(parseFloat(f.values.get('--gaze-x'))>0);
  const initial=f.box();f.move(1380,800);f.step();
  assert.ok(parseFloat(f.values.get('--gaze-y'))>0);assert.ok(parseFloat(f.values.get('--gaze-x'))<0);
  assert.deepEqual(f.box(),initial);assert.equal(f.frames.size,0);
  for(const [x,y] of [[30,190],[1410,990],[30,990],[1410,190]]){
    f.move(x,y);f.run();
    assert.ok(Math.abs(parseFloat(f.values.get('--gaze-x')))<=5);
    assert.ok(Math.abs(parseFloat(f.values.get('--gaze-y')))<=7);
  }
  f.move(200,400);f.move(300,500);assert.equal(f.frames.size,1,'Coalesce pointer input');f.step();assert.equal(f.frames.size,0);
  assert.equal(f.send(f.section,'click').defaultPrevented,false);
  f.send(f.section,'pointerleave');assert.equal(f.root.dataset.pointerTilt,undefined);assert.equal(f.values.size,0);assert.equal(f.frames.size,0);
});

test('scroll recalculates the direction and leaving the section resets the tilt',t=>{
  const f=fixture(t);f.move(300,500);f.run();
  const before=f.values.get('--gaze-x');
  f.stage.getBoundingClientRect=()=>({left:800,top:100,width:600,height:420});
  f.send(f.win,'scroll');f.run();assert.notEqual(f.values.get('--gaze-x'),before);
  f.section.getBoundingClientRect=()=>({left:24,right:1416,top:600,bottom:1600,width:1392});
  f.send(f.win,'scroll');f.step();assert.equal(f.root.dataset.pointerTilt,undefined);assert.equal(f.frames.size,0);
});

test('keyboard, touch, motion preference, resize and hidden/history states restore a stationary preview',t=>{
  const f=fixture(t);
  for(const [target,name] of [[f.section,'focusin'],[f.win,'resize'],[f.win,'blur'],[f.doc,'visibilitychange']]){
    f.move(300,500);f.run();f.send(target,name);assert.equal(f.root.dataset.pointerTilt,undefined);assert.equal(f.frames.size,0);
  }
  f.move(300,500,'touch');assert.equal(f.frames.size,0);
  f.doc.activeElement=f.stage;f.move(300,500);assert.equal(f.frames.size,0);f.doc.activeElement=null;
  f.reduced.matches=true;f.send(f.reduced,'change');f.move(300,500);assert.equal(f.frames.size,0);
  f.reduced.matches=false;f.desktop.matches=false;f.move(300,500);assert.equal(f.frames.size,0);
  f.desktop.matches=true;f.instance.setMotion(false);f.move(300,500);assert.equal(f.frames.size,0);
  f.instance.setMotion(true);f.move(300,500);f.run();
  f.send(f.win,'pagehide',{persisted:true});f.move(300,500);assert.equal(f.frames.size,0);
  f.send(f.win,'pageshow');assert.equal(f.root.dataset.pointerTilt,undefined);
  f.move(300,500);f.run();assert.equal(f.root.dataset.pointerTilt,'true');
  f.instance.destroy();f.move(400,600);assert.equal(f.frames.size,0);assert.equal(f.values.size,0);
});

test('unmarked sections, including the Journal archive, allocate no section tilt',()=>{
  assert.equal(mountJournalPointerTilt({}, {dataset:{}}, {}),null);
});
