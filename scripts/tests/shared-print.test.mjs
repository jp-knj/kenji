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
    const source={tagName:'IMG',naturalWidth:1600,naturalHeight:1200,dataset:{},decode:async()=>{}};
    return Object.assign(new EventTarget(),{dataset:{sharedPrint:'photo'},classList:{contains:()=>false},
      append(c){c.parentElement=this;attached.push(c);},
      querySelector:()=>source,getBoundingClientRect:()=>({left:20,top:20+i*100,right:300,bottom:100+i*100,width:280,height:80})});
  });
  const document=Object.assign(new EventTarget(),{hidden:false,querySelectorAll:()=>elements,
    body:{append(c){attached.push(c);}},createElement(tag){assert.equal(tag,'canvas');
      const c=Object.assign(new EventTarget(),{style:{},setAttribute(){},remove(){const index=attached.indexOf(c);if(index>=0)attached.splice(index,1);},getContext(type){
        if(type==='webgl2'){contexts++;return gpu?gl:null;}return {scale(x,y){c.rasterScale=[x,y];},clearRect(){},drawImage(source,...args){c.drawArgs=[source,...args];c.lastCopy={source,width:source.width,height:source.height,frame:draws.length};}};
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

test('soft portrait prints sample a coarse source while preserving the CSS crop',async()=>{
  const f=await fixture({count:1});
  Object.assign(f.elements[0].dataset,{printSoftness:'6',printCrop:'element',printSpacing:'4.5'});
  const source=f.elements[0].querySelector('[data-print-source]');
  source.getBoundingClientRect=()=>({left:-120,top:-210,width:420,height:315});
  await f.ready();
  const raster=f.canvases[1],surface=f.attached[0];
  assert.equal(raster.width,47);assert.equal(raster.height,14);
  assert.deepEqual(raster.rasterScale,[1/6,1/6]);
  assert.deepEqual(raster.drawArgs,[source,-140,-230,420,315],
    'The portrait keeps the same bottom-right crop as the native image');
  assert.equal(surface.width,280);assert.equal(surface.height,80,
    'Only the source loses fine detail; the complete output still survives scrolling');
  assert.equal(f.elements[0].dataset.printReady,'true');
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
