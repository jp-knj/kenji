import test from 'node:test';
import assert from 'node:assert/strict';
import { createContext } from 'node:vm';
import { loadModule } from './helpers/modules.mjs';
async function fixture({gpu=true,compile=true,count=7,wrapped=false,remote=false,mode='photo',inkRoll=false,home=false,archive=false,poster=false,originalFailure=false,native='unsupported'}={}) {
  const frames=new Map(),canvases=[],attached=[],draws=[],textures=new Set();let serial=0,contexts=0,observer,resizeObserver;
  const fields=[],fieldAllocations=[],owners=[],triggers=[],sources=[],modes=[],textRasters=[],intros=[],mixes=[],sweeps=[],directions=[];let decodes=0,fieldUpdates=0;
  const measurements=Array(count).fill(0);
  const bandTimes=[],pulses=[],nativeCaptures=[];
  const gl=new Proxy({NO_ERROR:0,getError:()=>0,createProgram:()=>({}),createShader:()=>({}),
    getShaderParameter:()=>compile,getProgramParameter:()=>true,getShaderInfoLog:()=>'',
    getUniformLocation:(_,name)=>name,createTexture(){const t={};textures.add(t);return t;},deleteTexture(t){textures.delete(t);},
    texSubImage2D(...args){fieldUpdates++;fields.push(Float32Array.from(args.at(-1)));},
    texImage2D(...args){if(args.length===6)sources.push(args.at(-1));else if(args[2]==='RG32F'){fieldAllocations.push([args[3],args[4]]);fields.push(Float32Array.from(args.at(-1)));}},
    uniform1f(name,value){if(name==='u_time')bandTimes.push(value);if(name==='u_mode')modes.push(value);if(name==='u_intro')intros.push(value);if(name==='u_mix')mixes.push(value);if(name==='u_swapDirection')directions.push(value);},
    uniform4fv(name,value){if(name==='u_pulses[0]')pulses.push(Array.from(value));},
    uniform2f(name,x,y){if(name==='u_sweep')sweeps.push([x,y]);},
    drawArrays:()=>draws.push(1)}, {get:(obj,key)=>obj[key]??(/^[A-Z_0-9]+$/.test(key)?key:()=>{})});
  const elements=Array.from({length:count},(_,i)=>{
    const source=Object.assign(new EventTarget(),{tagName:'IMG',src:`/image-${i}.webp`,naturalWidth:1600,naturalHeight:1200,dataset:poster?{printOriginal:`/original-${i}.webp`}:{},getBoundingClientRect:()=>({left:20,top:50,width:280,height:48}),decode:async()=>{decodes++;}});
    const owner=Object.assign(new EventTarget(),{dataset:{},
      getBoundingClientRect:()=>({left:20,top:20+i*100,width:280,height:80})});
    if(inkRoll)owner.dataset.inkRoll=inkRoll===true?'':inkRoll;
    owners.push(owner);
    triggers.push(Object.assign(new EventTarget(),{getBoundingClientRect:()=>({left:0,top:0,width:200,height:100})}));
    return Object.assign(new EventTarget(),{dataset:{sharedPrint:mode,printSpacing:'1.8',...(mode==='paper'||remote?{printTriggers:'[data-test-print-trigger]'}:{})},
      classList:{contains:name=>mode==='paper'&&name==='ink-paper'},
      closest:selector=>selector==='[data-ink-roll]'?(inkRoll?owner:null):mode!=='paper'&&(wrapped||remote)?owner:null,
      append(c){c.parentElement=this;attached.push(c);},
      querySelector:()=>source,getBoundingClientRect:()=>{measurements[i]++;return {left:20,top:20+i*100,right:300,bottom:100+i*100,width:280,height:80};}});
  });
  const document=Object.assign(new EventTarget(),{hidden:false,fonts:Object.assign(new EventTarget(),{ready:Promise.resolve()}),querySelectorAll:selector=>selector==='[data-shared-print]'?elements:triggers,
    body:{classList:{contains:name=>(home&&name==='ink-home')||(archive&&name==='reading-page')},append(c){attached.push(c);}},createElement(tag){assert.equal(tag,'canvas');
      const c=Object.assign(new EventTarget(),{style:{},dataset:{},setAttribute(){},remove(){const index=attached.indexOf(c);if(index>=0)attached.splice(index,1);},getContext(type){
        if(type==='webgl2'){contexts++;return gpu?gl:null;}return {scale(){},clearRect(){},drawImage(source){c.lastCopy={source,url:source.src,width:source.width,height:source.height,frame:draws.length};}};
      }});canvases.push(c);return c;
    }});
  const window=Object.assign(new EventTarget(),{scrollY:0});
  const context=createContext({document,window,EventTarget,Event,console:{warn(){}},devicePixelRatio:1,innerWidth:1200,innerHeight:800,
    requestAnimationFrame:fn=>{frames.set(++serial,fn);return serial;},cancelAnimationFrame:id=>frames.delete(id),
    Image:class {constructor(){this.naturalWidth=1600;this.naturalHeight=1200;}async decode(){decodes++;if(originalFailure)throw new Error('Original unavailable');}},
    IntersectionObserver:class {constructor(fn){observer=fn;}observe(){}disconnect(){}},ResizeObserver:class{constructor(fn){resizeObserver=fn;}observe(){}disconnect(){}}});
  const module=await loadModule(new URL('../../src/scripts/shared-print.js',import.meta.url),context,{
    './html-canvas-texture.js': {
      supportsHTMLCanvas: () => native !== 'unsupported', observeRasterSource: () => () => {},
      createHTMLCanvasTexture(source, _bounds, _scale, _callback, options) {
        if (native === 'unsupported') return null;
        let resolve;
        const capture = {source, options, image:{native:true, url:source.src}, destroyed:false,
          ready:native === 'pending' ? new Promise(r => {resolve=r;}) : Promise.resolve(native === 'success'),
          resolve:value => resolve(value), destroy() {this.destroyed=true;resolve?.(false);},
        };
        nativeCaptures.push(capture); return capture;
      },
    },
    './fluid-text-texture.js':{createFluidTextTexture(_element,rect,scale){
      const raster={width:Math.ceil(rect.width*scale),height:Math.ceil(rect.height*scale)};
      textRasters.push(raster);return raster;
    }},
  });
  const instance=module.namespace.mountSharedPrint(document);
  function advance(now){const pending=[...frames.values()];frames.clear();pending.forEach(fn=>fn(now));}
  async function ready(){observer(elements.map(target=>({target,isIntersecting:true})));advance(0);await new Promise(setImmediate);advance(16);}
  return {instance,elements,owners,triggers,fields,fieldAllocations,fieldUpdates:()=>fieldUpdates,nativeCaptures,sources,modes,intros,mixes,sweeps,directions,bandTimes,pulses,measurements,textRasters,context,decodes:()=>decodes,document,window,frames,canvases,attached,draws,textures,advance,ready,
    visibility(target,isIntersecting,intersectionRatio=1){observer([{target,isIntersecting,intersectionRatio}]);},
    resize(target){resizeObserver([{target}]);},contexts:()=>contexts};
}

function photoPointer(type,time,pointerType='mouse') {
  const event=Object.assign(new Event(type,{cancelable:true}),{clientX:230,clientY:60,pointerType});
  return Object.defineProperty(event,'timeStamp',{value:time});
}

test('photo bands share one resting field without allocating or uploading water simulations',async()=>{
  const f=await fixture({home:true,count:7,wrapped:true});await f.ready();
  assert.deepEqual(f.fieldAllocations,[[1,1]]);
  assert.equal(f.textures.size,8,'Seven image textures and one shared resting field');
  f.owners[0].dispatchEvent(photoPointer('pointermove',100));
  for(let now=116;now<=1050;now+=16)f.advance(now);
  assert.ok(f.draws.length>7,'The horizontal band still animates');
  assert.deepEqual(f.fieldAllocations,[[1,1]]);
  assert.equal(f.fieldUpdates(),0);
  f.instance.destroy();assert.equal(f.textures.size,0);
});

test('the first water interaction allocates a field only for the touched print',async()=>{
  const f=await fixture({count:3});await f.ready();
  assert.deepEqual(f.fieldAllocations,[[1,1]]);
  f.elements[1].dispatchEvent(Object.assign(new Event('pointerdown'),{clientX:100,clientY:160}));
  f.advance(30);f.advance(60);
  assert.deepEqual(f.fieldAllocations,[[1,1],[64,64]]);
  assert.ok(f.fields.at(-1).some(value=>value!==0));
  f.instance.setMotion(false);f.advance(80);
  assert.ok(f.fields.at(-1).every(value=>value===0),'Disabling motion clears the GPU field');
  f.instance.destroy();assert.equal(f.textures.size,0);
});

test('the visible poster stays printed while the GPU decodes the original photograph separately',async()=>{
  const f=await fixture({count:1,poster:true,archive:true});
  const source=f.elements[0].querySelector('[data-print-source]');
  f.visibility(f.elements[0],true);f.advance(0);
  assert.equal(source.src,'/image-0.webp');assert.equal(f.elements[0].dataset.printReady,undefined);
  await new Promise(setImmediate);f.advance(16);
  assert.equal(f.sources[0].lastCopy.url,'/original-0.webp');
  assert.equal(source.src,'/image-0.webp');assert.equal(f.elements[0].dataset.printReady,'true');
  f.instance.destroy();assert.equal(source.src,'/image-0.webp');
});

test('unavailable originals and WebGL keep the already printed poster as the fallback',async()=>{
  const failed=await fixture({count:1,poster:true,originalFailure:true});await failed.ready();
  assert.equal(failed.elements[0].dataset.printReady,undefined);assert.equal(failed.attached.length,0);
  assert.equal(failed.elements[0].querySelector('[data-print-source]').src,'/image-0.webp');
  failed.instance.destroy();
  const fallback=await fixture({count:1,poster:true,gpu:false});
  assert.equal(fallback.instance,null);assert.equal(fallback.elements[0].querySelector('[data-print-source]').src,'/image-0.webp');
});

for (const page of ['home', 'archive']) {
test(`${page} photo bands stay local, ignore Journal rows and paint one resting frame after decay`,async()=>{
  const f=await fixture({count:2,[page]:true,remote:true});await f.ready();
  f.triggers[0].dispatchEvent(photoPointer('pointermove',30));
  f.triggers[0].dispatchEvent(new Event('focusin'));
  assert.equal(f.frames.size,0);
  const untouched=f.attached[1].lastCopy;
  f.owners[0].dispatchEvent(photoPointer('pointermove',100));f.advance(116);
  assert.deepEqual(f.pulses.at(-1).slice(0,3),[.75,.5,Math.fround(.1)]);
  assert.ok(f.pulses.at(-1)[3]>0);
  assert.equal(f.bandTimes.at(-1),.116);
  assert.ok(f.fields.at(-1).every(value=>value===0),'No water field moves under the bands');
  f.advance(999);assert.equal(f.frames.size,1);
  const draws=f.draws.length;
  f.advance(1000);assert.equal(f.draws.length,draws+1);
  assert.equal(f.bandTimes.at(-1),-1);assert.equal(f.frames.size,0);
  assert.equal(f.attached[1].lastCopy,untouched);
  f.instance.destroy();
});
}

for (const page of ['home', 'archive']) {
test(`${page} photo taps preserve native scrolling and motion cancellation clears the previous trail`,async()=>{
  const f=await fixture({count:1,[page]:true,wrapped:true});await f.ready();
  const tap=photoPointer('pointerdown',100,'touch');
  f.owners[0].dispatchEvent(tap);f.advance(116);
  assert.equal(tap.defaultPrevented,false);assert.equal(f.pulses.at(-1)[3],1);
  const move=photoPointer('pointermove',125,'touch');
  f.owners[0].dispatchEvent(move);f.advance(140);
  assert.equal(move.defaultPrevented,false);
  assert.equal(f.bandTimes.at(-1),-1);assert.equal(f.frames.size,0);
  f.owners[0].dispatchEvent(photoPointer('pointermove',150));f.advance(166);
  assert.ok(f.pulses.at(-1)[3]<1);assert.ok(f.pulses.at(-1).slice(4).every(value=>value===0));
  f.instance.setMotion(false);f.advance(180);
  assert.equal(f.bandTimes.at(-1),-1);
  f.owners[0].dispatchEvent(photoPointer('pointerdown',200));assert.equal(f.frames.size,0);
  f.instance.destroy();
});
}

test('a visible print runs its ink pass once and further scrolling never repaints it',async()=>{
  const f=await fixture({count:1,inkRoll:true});
  f.visibility(f.elements[0],true,.1);f.advance(0);await new Promise(setImmediate);f.advance(16);
  assert.deepEqual(f.sweeps.at(-1),[1,0]);assert.equal(f.frames.size,0);
  f.window.scrollY=40;f.window.dispatchEvent(new Event('scroll'));assert.equal(f.frames.size,0);
  f.visibility(f.elements[0],true,.2);f.advance(100);assert.deepEqual(f.sweeps.at(-1),[0,1]);
  f.advance(410);assert.deepEqual(f.sweeps.at(-1),[.5,1]);
  f.advance(720);assert.deepEqual(f.sweeps.at(-1),[1,0]);assert.equal(f.frames.size,0);
  const draws=f.draws.length;
  f.window.scrollY=120;f.window.dispatchEvent(new Event('scroll'));f.advance(900);
  f.visibility(f.elements[0],false);f.visibility(f.elements[0],true);f.advance(1000);
  assert.equal(f.draws.length,draws);assert.equal(f.sources.length,1);f.instance.destroy();
});

test('hidden, offscreen and reduced-motion entry passes return to a complete resting print',async()=>{
  for(const reason of ['hidden','offscreen','reduced']){
    const f=await fixture({count:1,inkRoll:true});await f.ready();
    f.advance(200);assert.ok(f.sweeps.at(-1)[0]>0&&f.sweeps.at(-1)[0]<1);
    if(reason==='hidden'){
      f.document.hidden=true;f.document.dispatchEvent(new Event('visibilitychange'));assert.equal(f.frames.size,0);
      f.document.hidden=false;f.document.dispatchEvent(new Event('visibilitychange'));
    }else if(reason==='offscreen'){
      f.visibility(f.elements[0],false);f.advance(250);assert.equal(f.frames.size,0);f.visibility(f.elements[0],true);
    }else f.instance.setMotion(false);
    f.advance(300);assert.deepEqual(f.sweeps.at(-1),[1,0]);assert.equal(f.frames.size,0);
    assert.equal(f.sources.length,1);assert.equal(f.contexts(),1);f.instance.destroy();
  }
});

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

test('offscreen prints are never measured and visible prints reuse dimensions throughout a wave',async()=>{
  const f=await fixture({count:3});
  f.advance(0);
  assert.deepEqual(f.measurements,[0,0,0]);
  assert.equal(f.decodes(),0);
  await f.ready();
  f.visibility(f.elements[0],false);f.advance(20);
  f.elements[1].dispatchEvent(Object.assign(new Event('pointerdown'),{clientX:100,clientY:160}));
  f.measurements.fill(0);
  const before=f.draws.length;
  for(let n=1;n<=20;n++)f.advance(20+n*30);
  assert.ok(f.draws.length>before,'The water still animates');
  assert.deepEqual(f.measurements,[0,0,0],'Neither active, resting nor offscreen prints force per-frame layout reads');
  f.instance.destroy();
});

test('a resized print uses the pending decode once with its latest dimensions',async()=>{
  const f=await fixture({count:1});await f.ready();
  const element=f.elements[0],source=element.querySelector('[data-print-source]');
  let resolve,decodes=0;
  source.decode=()=>{decodes++;return new Promise(done=>{resolve=done;});};
  source.dispatchEvent(new Event('load'));f.advance(30);
  element.getBoundingClientRect=()=>({left:20,top:20,width:560,height:160});
  f.resize(element);f.advance(60);
  assert.equal(decodes,1);
  resolve();await new Promise(setImmediate);f.advance(90);
  assert.equal(f.attached[0].width,560);
  assert.equal(f.attached[0].height,160);
  assert.equal(f.frames.size,0);
  f.instance.destroy();
});

test('finishing a decode offscreen defers layout and painting until re-entry',async()=>{
  const f=await fixture({count:1});await f.ready();
  const element=f.elements[0],source=element.querySelector('[data-print-source]');
  let resolve;
  source.decode=()=>new Promise(done=>{resolve=done;});
  source.dispatchEvent(new Event('load'));f.advance(30);
  f.visibility(element,false);f.resize(element);f.advance(60);
  f.measurements.fill(0);
  const draws=f.draws.length;
  resolve();await new Promise(setImmediate);f.advance(90);
  assert.deepEqual(f.measurements,[0]);assert.equal(f.draws.length,draws);
  f.visibility(element,true);f.advance(120);await new Promise(setImmediate);f.advance(150);
  assert.ok(f.draws.length>draws);
  f.instance.destroy();
});

test('font completion refreshes text dimensions and texture without an idle loop',async()=>{
  const f=await fixture({count:1,mode:'halo'});await f.ready();
  assert.equal(f.textRasters.length,1);
  const before=f.textRasters[0];
  f.elements[0].getBoundingClientRect=()=>({left:20,top:20,width:560,height:160});
  f.document.fonts.dispatchEvent(new Event('loadingdone'));f.advance(30);
  await new Promise(setImmediate);f.advance(60);
  assert.equal(f.textRasters.length,2);
  assert.equal(f.textRasters[1].width,before.width*2);
  assert.equal(f.attached[0].width,560);assert.equal(f.frames.size,0);
  f.instance.destroy();
});

test('DPR changes repaint the cached photograph without another source upload',async()=>{
  const f=await fixture({count:1});await f.ready();
  const uploads=f.sources.length;
  f.context.devicePixelRatio=2;
  f.window.dispatchEvent(new Event('resize'));f.advance(30);
  assert.equal(f.attached[0].width,490);
  assert.equal(f.sources.length,uploads);assert.equal(f.frames.size,0);
  f.instance.destroy();
});

test('pointer coordinates follow the current screen position after scrolling',async()=>{
  const snapshots=[];
  for(const shift of [0,200]){
    const f=await fixture({count:1});await f.ready();
    f.elements[0].getBoundingClientRect=()=>({left:20,top:20+shift,width:280,height:80});
    f.elements[0].dispatchEvent(Object.assign(new Event('pointerdown'),{clientX:100,clientY:60+shift}));
    f.advance(30);f.advance(80);
    snapshots.push(f.fields.at(-1));f.instance.destroy();
  }
  assert.deepEqual(snapshots[0],snapshots[1]);
});

test('Footer paper shares the photo water field without loading or rasterizing a photograph',async()=>{
  const snapshots=[];
  for(const mode of ['photo','paper']) {
    const f=await fixture({count:1,remote:true,mode});await f.ready();
    assert.equal(f.contexts(),1);assert.equal(f.frames.size,0);
    if(mode==='paper') {
      assert.equal(f.decodes(),0);
      assert.equal(f.sources[0].width,1);assert.equal(f.sources[0].height,1);
      assert.equal(f.modes.at(-1),4);
    }
    const touch=Object.assign(new Event('pointermove',{cancelable:true}),{pointerType:'touch',clientX:150,clientY:50});
    f.triggers[0].dispatchEvent(touch);f.advance(30);f.advance(80);
    assert.equal(touch.defaultPrevented,false);
    snapshots.push(f.fields.at(-1));
    assert.ok(snapshots.at(-1).some(value=>value!==0));
    f.instance.setMotion(false);f.advance(100);
    assert.ok(f.fields.at(-1).every(value=>value===0));
    assert.equal(f.elements[0].dataset.printReady,'true','Reduced motion preserves the complete print');
    assert.equal(f.frames.size,0);
    f.instance.destroy();f.triggers[0].dispatchEvent(new Event('focusin'));
    assert.equal(f.frames.size,0);assert.equal(f.textures.size,0);
  }
  assert.deepEqual(snapshots[0],snapshots[1],'Photos and Footer points follow the identical wave');
});

test('direct prints, photo wrappers and Journal rows share the same local water gesture',async()=>{
  const snapshots=[];
  for(const options of [{},{wrapped:true},{remote:true}]) {
    const f=await fixture({count:1,...options});
    // The image may be scaled or tilted; simulate in its actual layout dimensions.
    f.elements[0].clientWidth=140;f.elements[0].clientHeight=40;
    await f.ready();
    const target=options.remote?f.triggers[0]:options.wrapped?f.owners[0]:f.elements[0];
    const event=Object.assign(new Event('pointermove',{cancelable:true}),{
      pointerType:'mouse',clientX:options.remote?150:230,clientY:options.remote?50:60});
    target.dispatchEvent(event);f.advance(30);f.advance(80);
    assert.equal(event.defaultPrevented,false);
    assert.ok(f.fields.at(-1).some(value=>value!==0));
    snapshots.push(f.fields.at(-1));f.instance.destroy();
    target.dispatchEvent(new Event('focusin'));
    assert.equal(f.frames.size,0,'External trigger listeners are released on navigation');
  }
  assert.deepEqual(snapshots[0],snapshots[1]);assert.deepEqual(snapshots[1],snapshots[2]);
});

test('touch movement and cancellation preserve native scrolling while the wave settles',async()=>{
  const f=await fixture({count:1,wrapped:true});await f.ready();
  const trigger=f.owners[0];
  const move=Object.assign(new Event('pointermove',{cancelable:true}),{pointerType:'touch',clientX:170,clientY:60});
  trigger.dispatchEvent(move);f.advance(30);f.advance(80);
  assert.ok(f.fields.at(-1).some(value=>value!==0),'A moving finger disturbs the water');
  const before=f.fields.at(-1);
  const cancel=new Event('pointercancel',{cancelable:true});trigger.dispatchEvent(cancel);
  assert.equal(move.defaultPrevented,false);assert.equal(cancel.defaultPrevented,false);
  assert.deepEqual(f.fields.at(-1),before,'Releasing a gesture does not reset the water');
  for(let frame=1;frame<=120;frame++)f.advance(80+frame*50);
  assert.equal(f.frames.size,0);assert.ok(f.fields.at(-1).every(value=>value===0));
  f.instance.destroy();
});

test('pausing freezes the water and keyboard focus respects the motion preference',async()=>{
  const f=await fixture({count:1,remote:true});await f.ready();
  f.triggers[0].dispatchEvent(new Event('focusin'));f.advance(30);f.advance(80);
  const before=f.fields.at(-1);assert.ok(before.some(value=>value!==0));
  f.instance.setPaused(true);f.advance(1000);
  assert.deepEqual(f.fields.at(-1),before);assert.equal(f.frames.size,0);
  f.instance.setPaused(false);f.advance(2000);
  assert.deepEqual(f.fields.at(-1),before,'Resuming does not skip the returning wave');
  f.advance(2050);assert.notDeepEqual(f.fields.at(-1),before);
  f.instance.setMotion(false);f.advance(2100);
  assert.ok(f.fields.at(-1).every(value=>value===0));
  f.triggers[0].dispatchEvent(new Event('focusin'));assert.equal(f.frames.size,0);
  f.instance.destroy();
});

test('switching a Journal photograph preserves the returning water field',async()=>{
  const f=await fixture({count:1,remote:true});await f.ready();
  f.triggers[0].dispatchEvent(new Event('focusin'));f.advance(30);f.advance(80);
  const source=f.elements[0].querySelector('[data-print-source]');
  source.src='/next.webp';source.dispatchEvent(new Event('load'));f.advance(90);
  await new Promise(setImmediate);f.advance(110);
  assert.ok(f.fields.at(-1).some(value=>value!==0),'A new photo continues the same wave without a reset');
  assert.equal(f.canvases.at(-1).lastCopy.url,'/next.webp');
  f.instance.destroy();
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

test('Hero assembles once in 2400ms, stops, and reduced motion finishes immediately', async()=>{
  const f=await fixture({count:1,mode:'hero'}); await f.ready();
  assert.equal(f.intros.at(-1),0);
  f.advance(650); assert.ok(f.intros.at(-1)>0 && f.intros.at(-1)<1);
  f.advance(1450); assert.ok(f.intros.at(-1)<1);
  f.advance(2416); assert.equal(f.intros.at(-1),1); assert.equal(f.frames.size,0);
  f.resize(f.elements[0]); f.advance(2450); await new Promise(setImmediate); f.advance(2466);
  assert.equal(f.intros.at(-1),1); assert.equal(f.frames.size,0,'Resize does not replay the entrance');
  f.instance.destroy();
  const quiet=await fixture({count:1,mode:'hero'}); await quiet.ready();
  quiet.instance.setMotion(false);quiet.advance(30);
  assert.equal(quiet.intros.at(-1),1);assert.equal(quiet.frames.size,0);
  quiet.instance.setMotion(true);quiet.advance(60);assert.equal(quiet.frames.size,0);
  quiet.instance.destroy();
});

for (const page of ['home', 'archive']) {
test(`the ${page} Journal uses the 600ms Works curve and retraces an interrupted switch`,async()=>{
  const f=await fixture({count:1,[page]:true,remote:true});await f.ready();
  const source=f.elements[0].querySelector('[data-print-source]');
  const initial=source.src, baseline=f.textures.size;
  async function select(url,now) {
    source.src=url;source.dispatchEvent(new Event('load'));
    f.advance(now-16);await new Promise(setImmediate);f.advance(now);
  }
  await select('/other.webp',50);
  assert.equal(f.directions.at(-1),1);
  f.advance(200);assert.equal(f.mixes.at(-1),.15625);
  await select(initial,232);
  assert.equal(f.directions.at(-1),-1);
  assert.equal(f.mixes.at(-1),.84375);
  f.advance(382);assert.equal(f.mixes.at(-1),1);assert.equal(f.textures.size,baseline);
  await select('/third.webp',430);
  f.advance(730);assert.equal(f.mixes.at(-1),.5);
  f.advance(1030);assert.equal(f.mixes.at(-1),1);assert.equal(f.frames.size,0);
  f.instance.destroy();
});
}

test('photo ink reveal retains the old texture until completion, then releases it and stops',async()=>{
  const f=await fixture({count:1});await f.ready();
  const baseline=f.textures.size;
  const source=f.elements[0].querySelector('[data-print-source]');
  source.src='/replacement.webp';source.dispatchEvent(new Event('load'));
  f.advance(30);await new Promise(setImmediate);f.advance(46);
  assert.equal(f.mixes.at(-1),0);assert.equal(f.textures.size,baseline+1);
  f.advance(300);assert.ok(f.mixes.at(-1)>0 && f.mixes.at(-1)<1);
  f.advance(700);assert.ok(f.mixes.at(-1)<1);
  f.advance(946);assert.equal(f.mixes.at(-1),1);assert.equal(f.textures.size,baseline);
  assert.equal(f.frames.size,0);f.instance.destroy();assert.equal(f.textures.size,0);
});

test('each photo swap retains its direction until the next usable image replaces it',async()=>{
  const f=await fixture({count:1});await f.ready();
  const baseline=f.textures.size,source=f.elements[0].querySelector('[data-print-source]');
  assert.equal(f.directions.at(-1),0);
  source.dataset.printRevealDirection='1';source.src='/down.webp';source.dispatchEvent(new Event('load'));
  f.advance(30);await new Promise(setImmediate);f.advance(46);
  assert.equal(f.directions.at(-1),1);assert.equal(f.mixes.at(-1),0);
  source.dataset.printRevealDirection='-1';f.advance(200);
  assert.equal(f.directions.at(-1),1,'A pending selection cannot reverse the active image');
  source.src='/up.webp';source.dispatchEvent(new Event('load'));
  f.advance(220);await new Promise(setImmediate);f.advance(236);
  assert.equal(f.directions.at(-1),-1);assert.equal(f.mixes.at(-1),0);
  f.advance(1136);assert.equal(f.mixes.at(-1),1);assert.equal(f.textures.size,baseline);assert.equal(f.frames.size,0);
  f.instance.destroy();
});

test('Hero waits without a frame loop behind a page transition, then plays its full entrance',async()=>{
  const f=await fixture({count:1,mode:'hero'});
  f.document.documentElement={dataset:{vtState:'active'}};
  await f.ready();assert.equal(f.intros.at(-1),0);assert.equal(f.frames.size,0);
  f.document.documentElement.dataset.vtState='complete';
  f.window.dispatchEvent(new Event('siteviewtransitionstatechange'));
  f.advance(5000);assert.equal(f.intros.at(-1),0);
  f.advance(5600);assert.ok(f.intros.at(-1)>0 && f.intros.at(-1)<1);
  f.advance(7400);assert.equal(f.intros.at(-1),1);assert.equal(f.frames.size,0);
  f.instance.destroy();
});

test('loading screen hands the completed wipe to the Hero without spending its animation behind the screen',async()=>{
  const f=await fixture({count:1,mode:'hero'});
  f.document.documentElement={dataset:{heroEntrance:'waiting'}};
  await f.ready();assert.equal(f.intros.at(-1),0);assert.equal(f.frames.size,0);
  f.advance(1500);assert.equal(f.intros.at(-1),0);
  f.document.documentElement.dataset.heroEntrance='ready';
  f.window.dispatchEvent(new Event('heroentrancestatechange'));
  f.advance(1516);assert.equal(f.intros.at(-1),0);
  f.advance(2100);assert.ok(f.intros.at(-1)>0 && f.intros.at(-1)<1);
  f.advance(3916);assert.equal(f.intros.at(-1),1);assert.equal(f.frames.size,0);
  f.instance.destroy();
});

test('dismissing the loading screen reveals the complete Hero immediately without a second entrance',async()=>{
  const f=await fixture({count:1,mode:'hero'});
  f.document.documentElement={dataset:{heroEntrance:'waiting'}};
  await f.ready();
  f.document.documentElement.dataset.heroEntrance='skipped';
  f.window.dispatchEvent(new Event('heroentrancestatechange'));f.advance(100);
  assert.equal(f.intros.at(-1),1);assert.equal(f.frames.size,0);
  f.instance.destroy();
});


test('Works and About skip automatic bands while keeping their original hover water response',async()=>{
  for(const mode of ['art','photo']) {
    const f=await fixture({count:1,mode,inkRoll:'none'});await f.ready();
    assert.deepEqual(f.sweeps.at(-1),[1,0]);assert.equal(f.frames.size,0);
    const draws=f.draws.length;
    f.visibility(f.elements[0],false);f.visibility(f.elements[0],true);f.advance(200);
    assert.equal(f.draws.length,draws);
    f.elements[0].dispatchEvent(Object.assign(new Event('pointermove'),{clientX:150,clientY:60}));
    f.advance(230);f.advance(280);
    assert.ok(f.fields.at(-1).some(value=>value!==0));assert.deepEqual(f.sweeps.at(-1),[1,0]);
    f.instance.destroy();
  }
});

test('Hero responds to hover without a click and naturally settles back to rest',async()=>{
  const f=await fixture({count:1,mode:'hero'});await f.ready();f.advance(2416);
  assert.equal(f.frames.size,0);
  f.elements[0].dispatchEvent(Object.assign(new Event('pointermove'),{clientX:150,clientY:60}));
  f.advance(2450);f.advance(2500);assert.ok(f.fields.at(-1).some(value=>value!==0));
  for(let frame=1;frame<=140;frame++)f.advance(2500+frame*50);
  assert.ok(f.fields.at(-1).every(value=>value===0));assert.equal(f.frames.size,0);
  f.instance.destroy();
});


test('a delayed Hero raster joins the native SVG entrance clock instead of starting over',async()=>{
  const f=await fixture({count:1,mode:'hero'});
  f.document.documentElement={dataset:{heroEntrance:'ready',heroEntranceStart:'0'}};
  f.visibility(f.elements[0],true);f.advance(0);await new Promise(setImmediate);f.advance(1200);
  assert.equal(f.intros.at(-1),.5);f.advance(2400);assert.equal(f.intros.at(-1),1);
  assert.equal(f.frames.size,0);f.instance.destroy();
});

test('Water Field retains its source colors while photographs use the shared ink palette', async () => {
  const f=await fixture({count:1,archive:true});
  f.elements[0].querySelector('[data-print-source]').dataset.printColor='true';
  await f.ready();assert.equal(f.modes.at(-1),-1);
  const source=f.elements[0].querySelector('[data-print-source]');
  source.dataset.printColor='false';source.src='/photo.webp';source.dispatchEvent(new Event('load'));
  f.advance(30);await new Promise(setImmediate);f.advance(46);
  assert.equal(f.modes.at(-1),1);
  f.instance.destroy();
});


for (const mode of ['photo','halo']) test(`native ${mode} pixels bypass the legacy rasterizer and preserve source semantics`, async () => {
  const f=await fixture({count:1,mode,poster:true,native:'success'});await f.ready();
  assert.equal(f.sources[0],f.nativeCaptures[0].image);
  assert.equal(f.attached[0].dataset.rasterSource,'html-in-canvas');
  assert.equal(f.textRasters.length,0);assert.equal(f.decodes(),0);
  assert.equal(f.elements[0].querySelector('[data-print-source]').src,'/image-0.webp');
  if(mode==='photo')assert.equal(f.nativeCaptures[0].options.imageURL,'/original-0.webp');
  f.instance.destroy();
});

test('native capture failure retains the legacy print path',async()=>{
  const f=await fixture({count:1,native:'failure'});await f.ready();
  assert.equal(f.attached[0].dataset.rasterSource,'legacy');assert.equal(f.decodes(),1);
  f.instance.destroy();
});

test('an image change cancels an older DOM snapshot before it can replace the current texture',async()=>{
  const f=await fixture({count:1,native:'pending'});
  f.visibility(f.elements[0],true);f.advance(0);
  const source=f.elements[0].querySelector('[data-print-source]');
  source.src='/second.webp';source.dispatchEvent(new Event('load'));f.advance(16);
  assert.equal(f.nativeCaptures[0].destroyed,true);
  f.nativeCaptures[0].resolve(true);await new Promise(setImmediate);
  assert.equal(f.sources.length,0);
  f.nativeCaptures[1].resolve(true);await new Promise(setImmediate);f.advance(32);
  assert.equal(f.sources.length,1);assert.equal(f.sources[0].url,'/second.webp');
  f.instance.destroy();
});

test('offscreen native capture is cancelled and can be rebuilt on re-entry',async()=>{
  const f=await fixture({count:1,native:'pending'});
  f.visibility(f.elements[0],true);f.advance(0);
  f.visibility(f.elements[0],false);await new Promise(setImmediate);
  assert.equal(f.nativeCaptures[0].destroyed,true);assert.equal(f.sources.length,0);
  f.visibility(f.elements[0],true);f.advance(16);
  f.nativeCaptures[1].resolve(true);await new Promise(setImmediate);f.advance(32);
  assert.equal(f.attached[0].dataset.rasterSource,'html-in-canvas');
  f.instance.destroy();
});

for (const native of ['unsupported', 'success']) test(`initial loading prepares offscreen photo prints and retains their completed frames (${native})`, async () => {
  const f = await fixture({count:2, home:true, native});
  const progress = [];
  const preload = f.instance.preloadPhotos(value => progress.push(value));
  let settled = false; preload.ready.then(() => {settled = true;});
  f.advance(0); await new Promise(setImmediate);
  assert.equal(settled, false, 'A decoded/uploaded texture is not a painted frame');
  assert.equal(f.attached.length, 0);
  f.advance(16); await preload.ready;
  assert.equal(settled, true);
  assert.equal(f.attached.length, 2);
  assert.ok(f.elements.every(element => element.dataset.printReady === 'true'));
  assert.ok(f.elements.every(element => element.querySelector().loading === 'eager'));
  assert.equal(progress.at(-1), 1);
  assert.equal(f.frames.size, 0);
  const draws = f.draws.length;
  f.visibility(f.elements[0], false); f.advance(32);
  f.visibility(f.elements[0], true); f.advance(48);
  assert.equal(f.draws.length, draws, 'Scrolling into a prepared print reuses its bitmap');
  f.instance.destroy();
});

test('prewarming survives the initial offscreen observer event and can be cancelled before capture completes', async () => {
  const f = await fixture({count:1, home:true, native:'pending'});
  const preload = f.instance.preloadPhotos();
  f.advance(0);
  const capture = f.nativeCaptures[0];
  f.visibility(f.elements[0], false);
  assert.equal(capture.destroyed, false);
  preload.cancel(); await preload.ready;
  assert.equal(capture.destroyed, true);
  f.advance(16); await new Promise(setImmediate);
  assert.equal(f.attached.length, 0);
  assert.equal(f.frames.size, 0);
  f.visibility(f.elements[0], true); f.advance(32);
  f.nativeCaptures.at(-1).resolve(true); await new Promise(setImmediate); f.advance(48);
  assert.equal(f.elements[0].dataset.printReady, 'true', 'Cancelled prewarming does not disable later rendering');
  f.instance.destroy();
});

test('failed photos and responsive hidden prints settle without blocking the loading screen', async () => {
  const f = await fixture({count:2, home:true, originalFailure:true, poster:true});
  f.elements[1].getBoundingClientRect = () => ({left:0,top:0,width:0,height:0});
  const preload = f.instance.preloadPhotos();
  f.advance(0); await new Promise(setImmediate); await preload.ready;
  assert.equal(f.attached.length, 0);
  assert.equal(f.decodes(), 1, 'The hidden variant is not decoded');
  assert.equal(f.elements[0].querySelector().src, '/image-0.webp');
  f.instance.destroy();
});

test('page lifecycle releases an unfinished prewarm', async () => {
  for (const event of ['visibilitychange','pagehide','destroy']) {
    const f = await fixture({count:1, home:true, native:'pending'});
    const preload = f.instance.preloadPhotos(); f.advance(0);
    if (event === 'visibilitychange') {f.document.hidden = true; f.document.dispatchEvent(new Event(event));}
    else if (event === 'pagehide') f.window.dispatchEvent(Object.assign(new Event(event),{persisted:true}));
    else f.instance.destroy();
    await preload.ready;
    assert.equal(f.nativeCaptures[0].destroyed, true);
    assert.equal(f.frames.size, 0);
    f.instance.destroy();
  }
});
