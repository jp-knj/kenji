import test from 'node:test';
import assert from 'node:assert/strict';
import { createContext } from 'node:vm';
import { loadModule } from './helpers/modules.mjs';
import { createPrintField } from '../../src/scripts/print-field.js';

test('pigment holds, recovers completely and accepts a stroke during recovery', () => {
  const field=createPrintField();field.stroke(80,60,160,120,0);
  const start=field.data.slice();assert.ok(start.some(n=>n!==0));
  field.advance(.59);assert.deepEqual(field.data,start);
  field.advance(1.5);assert.ok(Math.abs(field.data[500])<Math.abs(start[500]));
  field.stroke(100,60,160,120,1.5);field.advance(2);assert.equal(field.active,true);
  field.advance(3.91);assert.ok(field.data.every(n=>n===0));assert.equal(field.active,false);
  for(let n=0;n<100;n++)field.stroke(80,60,160,120,n);
  for(let i=0;i<field.data.length;i+=2)assert.ok(Math.hypot(field.data[i]*160,field.data[i+1]*120)<=14.401);
});

async function fixture({gpu=true,compile=true,count=7}={}) {
  const frames=new Map(),canvases=[],attached=[],draws=[],textures=new Set();let serial=0,contexts=0,observer,resizeObserver;
  const gl=new Proxy({NO_ERROR:0,getError:()=>0,createProgram:()=>({}),createShader:()=>({}),
    getShaderParameter:()=>compile,getProgramParameter:()=>true,getShaderInfoLog:()=>'',
    getUniformLocation:(_,name)=>name,createTexture(){const t={};textures.add(t);return t;},deleteTexture(t){textures.delete(t);},
    drawArrays:()=>draws.push(1)}, {get:(obj,key)=>obj[key]??(/^[A-Z_0-9]+$/.test(key)?key:()=>{})});
  const elements=Array.from({length:count},(_,i)=>{
    const source=Object.assign(new EventTarget(),{tagName:'IMG',src:`/image-${i}.webp`,naturalWidth:1600,naturalHeight:1200,dataset:{},decode:async()=>{}});
    return Object.assign(new EventTarget(),{dataset:{sharedPrint:'photo'},classList:{contains:()=>false},
      append(c){c.parentElement=this;attached.push(c);},
      querySelector:()=>source,getBoundingClientRect:()=>({left:20,top:20+i*100,right:300,bottom:100+i*100,width:280,height:80})});
  });
  const document=Object.assign(new EventTarget(),{hidden:false,querySelectorAll:()=>elements,
    body:{append(c){attached.push(c);}},createElement(tag){assert.equal(tag,'canvas');
      const c=Object.assign(new EventTarget(),{style:{},dataset:{},setAttribute(){},remove(){const index=attached.indexOf(c);if(index>=0)attached.splice(index,1);},getContext(type){
        if(type==='webgl2'){contexts++;return gpu?gl:null;}return {scale(){},clearRect(){},drawImage(source){c.lastCopy={source,url:source.src,width:source.width,height:source.height,frame:draws.length};}};
      }});canvases.push(c);return c;
    }});
  const window=Object.assign(new EventTarget(),{scrollY:0});
  const context=createContext({document,window,EventTarget,Event,console:{warn(){}},devicePixelRatio:1,innerWidth:1200,innerHeight:800,
    requestAnimationFrame:fn=>{frames.set(++serial,fn);return serial;},cancelAnimationFrame:id=>frames.delete(id),
    IntersectionObserver:class {constructor(fn){observer=fn;}observe(){}disconnect(){}},ResizeObserver:class{constructor(fn){resizeObserver=fn;}observe(){}disconnect(){}}});
  const module=await loadModule(new URL('../../src/scripts/shared-print.js',import.meta.url),context);
  const instance=module.namespace.mountSharedPrint(document);
  function advance(now){const pending=[...frames.values()];frames.clear();pending.forEach(fn=>fn(now));}
  async function ready(){observer(elements.map(target=>({target,isIntersecting:true})));advance(0);await new Promise(setImmediate);advance(16);}
  return {instance,elements,document,window,frames,canvases,attached,draws,textures,advance,ready,
    visibility(target,isIntersecting){observer([{target,isIntersecting}]);},
    resize(target){resizeObserver([{target}]);},contexts:()=>contexts};
}

test('seven images share one GPU context, suspend, restore and release on navigation',async()=>{
  const f=await fixture();await f.ready();
  assert.equal(f.contexts(),1);assert.equal(f.attached.length,7);assert.equal(f.draws.length,7);
  assert.ok(f.attached.every((surface,i)=>surface.parentElement===f.elements[i]));
  assert.ok(f.elements.every(e=>e.dataset.printReady==='true'));assert.equal(f.frames.size,0);
  f.elements[0].dispatchEvent(Object.assign(new Event('pointerdown'),{clientX:100,clientY:60}));
  f.advance(30);assert.equal(f.frames.size,1);
  f.instance.setPaused(true);f.advance(60);assert.equal(f.frames.size,0);
  f.instance.setPaused(false);f.advance(90);assert.equal(f.frames.size,1);
  for(let n=1;n<60;n++)f.advance(90+n*50);
  assert.equal(f.frames.size,0,'Recovery finishes without a permanent RAF loop');
  f.window.dispatchEvent(Object.assign(new Event('pagehide'),{persisted:true}));assert.equal(f.frames.size,0);
  f.window.dispatchEvent(new Event('pageshow'));f.advance(4000);assert.equal(f.attached.length,7);
  f.instance.setMotion(false);f.advance(4016);f.elements[0].dispatchEvent(Object.assign(new Event('pointerdown'),{clientX:100,clientY:60}));assert.equal(f.frames.size,0);
  f.window.dispatchEvent(Object.assign(new Event('pagehide'),{persisted:false}));
  assert.equal(f.attached.length,0);assert.equal(f.textures.size,0);assert.ok(f.elements.every(e=>!e.dataset.printReady));
});

test('partially visible prints retain every pixel during fast scrolling without another frame',async()=>{
  const f=await fixture({count:1});
  let top=700;
  f.elements[0].getBoundingClientRect=()=>({left:20,top,right:300,bottom:top+1800,width:280,height:1800});
  await f.ready();
  const surface=f.attached[0],snapshot=surface.lastCopy;
  assert.equal(surface.height,1800,'The complete photograph is stored even beyond the viewport');
  assert.equal(snapshot.height,1800);
  assert.equal(snapshot.source,f.canvases[0],'The presentation only copies the shared WebGL renderer');
  for(const scroll of [900,2200,1200,0]){
    top=700-scroll;f.window.scrollY=scroll;f.window.dispatchEvent(new Event('scroll'));
    assert.equal(f.frames.size,0,'Scroll never waits for a replacement image');
    assert.equal(surface.lastCopy,snapshot);
    assert.equal(f.elements[0].dataset.printReady,'true');
  }
  f.visibility(f.elements[0],false);f.advance(40);
  f.visibility(f.elements[0],true);f.advance(60);
  assert.equal(surface.lastCopy,snapshot,'Re-entry uses the intact photograph');
  f.instance.destroy();
});

test('resizing keeps the previous full print until its replacement has been drawn',async()=>{
  const f=await fixture({count:1});await f.ready();
  const surface=f.attached[0],snapshot=surface.lastCopy;
  f.elements[0].getBoundingClientRect=()=>({left:20,top:20,right:580,bottom:180,width:560,height:160});
  f.resize(f.elements[0]);f.advance(30);
  assert.equal(f.elements[0].dataset.printReady,'true');
  assert.equal(surface.lastCopy,snapshot);
  await new Promise(setImmediate);f.advance(60);
  assert.equal(surface.width,560);assert.equal(surface.height,160);
  assert.notEqual(surface.lastCopy,snapshot);
  assert.equal(f.attached.length,1);assert.equal(f.contexts(),1);
  f.instance.destroy();
});

test('image loads replace a paused preview print, preserve the prior frame while decoding and release listeners',async()=>{
  const f=await fixture({count:1});await f.ready();
  const element=f.elements[0],source=element.querySelector('[data-print-source]'),surface=f.attached[0];
  f.instance.setMotion(false);f.advance(20);
  const previous=surface.lastCopy,revision=Number(surface.dataset.printRevision);
  source.src='/next.webp';source.dispatchEvent(new Event('load'));
  f.advance(30);
  assert.equal(surface.lastCopy,previous,'Loading a replacement keeps the complete previous print');
  assert.equal(element.dataset.printReady,'true');
  await new Promise(setImmediate);f.advance(60);
  assert.notEqual(surface.lastCopy,previous);
  assert.equal(Number(surface.dataset.printRevision),revision+1);
  assert.equal(f.canvases.at(-1).lastCopy.url,'/next.webp');
  assert.equal(f.attached.length,1);assert.equal(f.contexts(),1);
  assert.equal(f.frames.size,0,'A static image replacement does not start an idle animation');
  f.instance.destroy();
  source.dispatchEvent(new Event('load'));
  assert.equal(f.frames.size,0);
});

for(const staleFails of [false,true])test(`rapid image loads ignore a stale decode (${staleFails?'rejected':'resolved'})`,async()=>{
  const f=await fixture({count:1});await f.ready();
  const element=f.elements[0],source=element.querySelector('[data-print-source]'),surface=f.attached[0];
  const previous=surface.lastCopy,pending=[];
  source.decode=()=>new Promise((resolve,reject)=>pending.push({resolve,reject}));
  source.src='/slow.webp';source.dispatchEvent(new Event('load'));f.advance(30);
  source.src='/latest.webp';source.dispatchEvent(new Event('load'));f.advance(60);
  if(staleFails)pending[0].reject(new Error('Superseded image'));
  else pending[0].resolve();
  await new Promise(setImmediate);
  // A resize request must not start another decode while the latest one is pending.
  f.resize(element);f.advance(90);
  assert.equal(pending.length,2);
  assert.equal(surface.lastCopy,previous);
  pending[1].resolve();await new Promise(setImmediate);f.advance(120);
  assert.notEqual(surface.lastCopy,previous);
  assert.equal(f.canvases.at(-1).lastCopy.url,'/latest.webp');
  assert.equal(element.dataset.printReady,'true');assert.equal(f.attached.length,1);
  f.instance.destroy();
});

test('a later image load recovers from a failed decode and offscreen updates paint on re-entry',async()=>{
  const f=await fixture({count:1});await f.ready();
  const element=f.elements[0],source=element.querySelector('[data-print-source]');
  source.decode=async()=>{throw new Error('Image decode failed');};
  source.dispatchEvent(new Event('load'));f.advance(30);await new Promise(setImmediate);
  assert.equal(element.dataset.printReady,undefined);
  assert.equal(f.attached.length,0);
  f.visibility(element,false);f.advance(60);
  source.decode=async()=>{};source.src='/recovered.webp';source.dispatchEvent(new Event('load'));
  f.advance(90);assert.equal(f.attached.length,0);
  f.visibility(element,true);f.advance(120);await new Promise(setImmediate);f.advance(150);
  assert.equal(element.dataset.printReady,'true');assert.equal(f.attached.length,1);
  assert.equal(f.canvases.at(-2).lastCopy.url,'/recovered.webp');
  f.instance.destroy();
});

test('rotating a preview keeps its print dimensions and photo crop in local coordinates',async()=>{
  const f=await fixture({count:1});
  Object.assign(f.elements[0],{clientWidth:320,clientHeight:180,
    getBoundingClientRect:()=>({left:20,top:20,width:340,height:202})});
  await f.ready();
  assert.equal(f.attached[0].width,320);assert.equal(f.attached[0].height,180);
  f.instance.destroy();
});

for(const options of [{gpu:false},{compile:false}])test(`GPU failure creates no alternate canvas ${JSON.stringify(options)}`,async()=>{
  const f=await fixture(options);assert.equal(f.instance,null);assert.equal(f.attached.length,0);assert.equal(f.canvases.length,1);
});

test('context loss restores native content and destroys every texture',async()=>{
  const f=await fixture();await f.ready();
  f.canvases[0].dispatchEvent(new Event('webglcontextlost',{cancelable:true}));
  assert.equal(f.attached.length,0);assert.equal(f.textures.size,0);assert.equal(f.frames.size,0);
  assert.ok(f.elements.every(e=>!e.dataset.printReady));
});
