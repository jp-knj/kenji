import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext, SourceTextModule, SyntheticModule} from 'node:vm';
import {setMaxListeners} from 'node:events';
import {makeLandscape} from '../../public/profile-landscape.js';
import {createProfileInteractionField} from '../../public/profile-interaction-field.js';
setMaxListeners(0);

async function fixture(config={}) {
  const callbacks=new Map(), observers=[], frames=[]; let sequence=0,now=0,active=null;
  let rect={left:0,top:0,right:1440,bottom:1080,width:1440,height:1080};
  class Element extends EventTarget {
    dataset={}; attributes=new Map(); hidden=false; style={}; textContent=''; children=[];
    classList={add(){},remove(){}};
    constructor(key=''){super();this.key=key;}
    querySelectorAll(selector){return this.children.flatMap(c=>[...(c.key===selector?[c]:[]),...c.querySelectorAll(selector)]);}
    querySelector(selector){return this.querySelectorAll(selector)[0]??null;}
    getBoundingClientRect(){return rect;}
    setAttribute(k,v){this.attributes.set(k,String(v));} getAttribute(k){return this.attributes.get(k);}
    focus(){if(active===this)return;active?.dispatchEvent(new Event('blur'));active=this;this.dispatchEvent(new Event('focus'));}
    cloneNode(){return new Element(this.key);}
    replaceWith(next){const parent=stage;parent.children[parent.children.indexOf(this)]=next;}
  }
  const root=new Element(), stage=new Element('.kp-stage'), canvas=new Element('.kp-canvas'), tabs=new Element('.kp-tabs');
  const labels=new Element('.kp-diagram-labels'),status=new Element('[data-profile-status]');
  const model=new Element('[data-profile-model]');model.textContent=readFileSync(new URL('../../src/data/profile-model.json',import.meta.url),'utf8');
  const buttons=[],panels=[];
  for(const key of ['letters','city','language']){
    const button=new Element('[data-profile-scene]');button.dataset.profileScene=key;buttons.push(button);
    const panel=new Element('[data-profile-panel]');panel.dataset.profilePanel=key;
    panel.getBoundingClientRect=()=>{const width=Math.min(rect.width,config.shellWidth??rect.width);const left=(rect.width-width)/2;return {...rect,left,right:left+width,width};};
    const heading=new Element('.kp-heading'),copy=new Element('.kp-copy'),thought=new Element('.kp-thought');thought.textContent=key;
    panel.children.push(heading,copy,thought);panels.push(panel);
  }
  stage.children.push(canvas,...panels);tabs.children.push(...buttons);root.children.push(stage,tabs,labels,status,model);
  const reduced=Object.assign(new EventTarget(),{matches:config.reduced??false});
  const fine=Object.assign(new EventTarget(),{matches:true});
  const context2d=new Proxy({measureText:()=>({width:800}),getImageData:(_x,_y,w,h)=>({data:new Uint8ClampedArray(w*h*4).fill(255)})},{get:(o,k)=>k in o?o[k]:()=>{}});
  const document=Object.assign(new EventTarget(),{documentElement:{dataset:{}},hidden:false,fonts:{ready:new Promise(()=>{})},createElement:()=>({getContext:()=>context2d})});
  const window=new EventTarget();
  class Observer{constructor(callback){this.callback=callback;this.targets=[];observers.push(this);}observe(t){this.targets.push(t);}disconnect(){this.targets=[];}}
  let rendererCount=0,destroyCount=0;
  const factory=engine=>()=>{if(config[engine+'Fails'])throw new Error(engine+' unavailable');rendererCount++;return {engine,resize(){},render(frame){frames.push({...frame,points:frame.points.slice()});},destroy(){destroyCount++;}};};
  const dependencies={
    './profile-water-renderer.js':{createProfileRenderer:factory('webgl')},
    './profile-canvas-renderer.js':{createProfileCanvasRenderer:factory('canvas2d')},
    './profile-landscape.js':{makeLandscape}, './profile-interaction-field.js':{createProfileInteractionField},
  };
  const context=createContext({document,window,AbortController,console,Float32Array,Uint8Array,devicePixelRatio:2,innerWidth:1440,innerHeight:1200,
    matchMedia:q=>q.includes('reduced')?reduced:fine,ResizeObserver:Observer,IntersectionObserver:Observer,performance:{now:()=>now},
    requestAnimationFrame:cb=>{callbacks.set(++sequence,cb);return sequence;},cancelAnimationFrame:id=>callbacks.delete(id)});
  const module=new SourceTextModule(readFileSync(new URL('../../public/profile-landscape-controller.js',import.meta.url),'utf8'),{context});
  await module.link(name=>new SyntheticModule(Object.keys(dependencies[name]),function(){for(const [key,value]of Object.entries(dependencies[name]))this.setExport(key,value);},{context}));
  await module.evaluate();const api=module.namespace.mountProfileLandscape(root,{motion:config.motion??true});
  const event=(target,type,properties={})=>{const e=Object.assign(new Event(type,{cancelable:true}),properties);target.dispatchEvent(e);return e;};
  const step=(ms=34)=>{now+=ms;const pending=[...callbacks.values()];callbacks.clear();pending.forEach(cb=>cb(now));};
  const visibility=value=>observers[1].callback([{isIntersecting:value}]);
  const transition=state=>event(window,'siteviewtransitionstatechange',{detail:{state}});
  visibility(true);
  return {api,root,stage,canvas,buttons,panels,status,document,window,reduced,frames,callbacks,event,step,visibility,transition,
    resize:(width,height)=>{rect={...rect,width,height,right:width,bottom:height};observers[0].callback();},
    stats:()=>({rendererCount,destroyCount})};
}

test('mouse, keyboard and touch select semantic panels; touch focus alone does not switch',async t=>{
  const f=await fixture();t.after(()=>f.api.destroy());
  f.event(f.buttons[1],'pointerenter',{pointerType:'mouse'});assert.equal(f.api.getState().selected,'city');
  f.buttons[2].focus();assert.equal(f.status.textContent,'language');
  f.event(f.buttons[2],'keydown',{key:'ArrowRight'});assert.equal(f.api.getState().selected,'letters');
  f.event(f.buttons[1],'pointerdown',{pointerType:'touch'});f.buttons[1].focus();assert.equal(f.api.getState().selected,'letters');
  f.event(f.buttons[1],'click');assert.equal(f.api.getState().selected,'city');
  assert.deepEqual(f.panels.map(p=>p.hidden),[true,false,true]);
});
test('initial quiet choice, idempotent updates and reduced motion control all animation',async t=>{
  const f=await fixture({motion:false});t.after(()=>f.api.destroy());assert.equal(f.callbacks.size,0);
  f.event(f.stage,'pointermove',{pointerType:'mouse',clientX:200,clientY:200});assert.equal(f.api.getState().ripples,0);
  f.api.setMotion(true);f.step();f.step();assert.ok(f.api.getState().time>0);
  f.event(f.buttons[1],'click');f.step();const morph=f.api.getState().morph;f.api.setMotion(true);assert.equal(f.api.getState().morph,morph);
  f.reduced.matches=true;f.event(f.reduced,'change');assert.equal(f.callbacks.size,0);assert.equal(f.api.getState().motion,false);
  f.event(f.buttons[2],'click');assert.equal(f.api.getState().selected,'language');assert.equal(f.api.getState().morph,1);
});
test('visibility, transitions and BFCache suspend the clock; destroy cannot restart it',async()=>{
  const f=await fixture();f.step();f.step();
  for(const [pause,resume] of [
    [()=>f.visibility(false),()=>f.visibility(true)],
    [()=>{f.document.hidden=true;f.event(f.document,'visibilitychange');},()=>{f.document.hidden=false;f.event(f.document,'visibilitychange');}],
    [()=>f.transition('active'),()=>f.transition('idle')],
    [()=>f.event(f.window,'pagehide',{persisted:true}),()=>f.event(f.window,'pageshow',{persisted:true})],
  ]) {pause();const time=f.api.getState().time;f.step(10000);assert.equal(f.api.getState().time,time);assert.equal(f.callbacks.size,0);resume();f.step();f.step();assert.ok(f.api.getState().time>time);}
  f.event(f.window,'pagehide',{persisted:false});assert.equal(f.api.getState().destroyed,true);assert.equal(f.callbacks.size,0);
  f.api.setMotion(true);f.event(f.window,'pageshow',{persisted:true});f.visibility(true);assert.equal(f.callbacks.size,0);
  assert.ok(f.panels.every(p=>!p.hidden));assert.equal(f.stats().destroyCount,1);
});
test('WebGL failure uses Canvas2D, context loss keeps selection and falls back to HTML',async t=>{
  const f=await fixture({webglFails:true});t.after(()=>f.api.destroy());assert.equal(f.api.getState().engine,'canvas2d');
  f.event(f.buttons[1],'click');const canvas=f.stage.querySelector('.kp-canvas');f.event(canvas,'contextlost');
  assert.equal(f.api.getState().engine,'html');assert.equal(f.api.getState().selected,'city');assert.equal(f.callbacks.size,0);
  f.buttons[2].focus();assert.equal(f.api.getState().selected,'language');
});
test('complete renderer failure preserves all theme controls',async t=>{
  const f=await fixture({webglFails:true,canvas2dFails:true});t.after(()=>f.api.destroy());
  assert.equal(f.api.getState().engine,'html');f.buttons[1].focus();assert.equal(f.status.textContent,'city');
});
test('landscape rigid coordinates do not change under hover; bounded waves expire',async t=>{
  const f=await fixture();t.after(()=>f.api.destroy());f.event(f.buttons[1],'click');for(let i=0;i<65;i++)f.step();
  const before=f.api.getState().fixedSignature;
  for(let i=0;i<30;i++){f.event(f.stage,'pointermove',{pointerType:'mouse',clientX:900+i*3,clientY:650});f.step();}
  assert.equal(f.api.getState().fixedSignature,before);assert.ok(f.api.getState().ripples<=6);
  f.event(f.stage,'pointerleave');for(let i=0;i<300;i++)f.step();assert.equal(f.api.getState().ripples,0);assert.ok(f.api.getState().maxOffset<.01);
  for(const width of [320,390,768,1440]){f.resize(width,width<=600?1180:1080);assert.ok(f.frames.at(-1).points.every(Number.isFinite));}
});

test('60Hz timestamps keep the intended 30fps clock and repeated updates retain the morph',async t=>{
  const f=await fixture();t.after(()=>f.api.destroy());f.step();
  const before=f.api.getState().renders;
  for(let i=0;i<60;i++)f.step(1000/60);
  assert.equal(f.api.getState().renders-before,30);
  f.event(f.buttons[1],'click');for(let i=0;i<30;i++)f.step(1000/60);
  const morph=f.api.getState().morph;assert.ok(morph>.2&&morph<.3);
  f.event(f.window,'pagehide',{persisted:true});f.step(5000);f.event(f.window,'pageshow',{persisted:true});
  assert.equal(f.api.getState().morph,morph);
});
test('losing a live WebGL context switches engines without losing the focused theme',async t=>{
  const f=await fixture();t.after(()=>f.api.destroy());assert.equal(f.api.getState().engine,'webgl');
  f.buttons[1].focus();f.event(f.canvas,'webglcontextlost');
  assert.equal(f.api.getState().engine,'canvas2d');assert.equal(f.api.getState().selected,'city');
  assert.equal(f.buttons[1].getAttribute('aria-pressed'),'true');
  assert.deepEqual(f.stats(),{rendererCount:2,destroyCount:1});
  f.event(f.canvas,'webglcontextrestored');assert.equal(f.api.getState().engine,'canvas2d');
});

test('a wide background keeps the foreground centered in the shared content shell',async t=>{
  const f=await fixture({motion:false,shellWidth:1376});t.after(()=>f.api.destroy());
  f.event(f.buttons[2],'click');f.resize(1920,1080);
  const wide=f.frames.at(-1).points.slice();
  f.resize(2560,1080);const wider=f.frames.at(-1).points;
  for(let i=0;i<2100;i++){
    assert.ok(Math.abs(wider[i*8]-wide[i*8]-320)<.001);
    assert.equal(wider[i*8+1],wide[i*8+1]);
  }
});
