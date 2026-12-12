import test from 'node:test';
import assert from 'node:assert/strict';
import { createContext } from 'node:vm';
import { loadModule } from './helpers/modules.mjs';

async function fixture({hero=true,state,transition='initial',hash='',scroll=0,hidden=false,reduce=false,type='navigate',start}={}) {
  const window=Object.assign(new EventTarget(),{scrollY:scroll});
  const reduced=Object.assign(new EventTarget(),{matches:reduce});
  /** @type {Record<string, string>} */
  const dataset={vtState:transition,...(state?{heroEntrance:state}:{}),...(start!==undefined?{heroEntranceStart:String(start)}:{})};
  const note={dataset:{}};let intersection,disconnected=0;
  const document=Object.assign(new EventTarget(),{hidden,documentElement:{dataset},querySelector:selector=>!hero?null:selector==='.ink-hero-note'?note:{}});
  let now=1000,changes=0;window.addEventListener('heroentrancestatechange',()=>changes++);
  const context=createContext({window,document,Event,matchMedia:()=>reduced,location:{hash},IntersectionObserver:class{constructor(callback){intersection=callback;}observe(){}disconnect(){disconnected++;}},performance:{now:()=>now,getEntriesByType:()=>[{type}]}});
  const module=await loadModule(new URL('../../src/scripts/editorial-motion.js',import.meta.url),context);
  module.namespace.mountEditorialMotion(document);
  return {window,document,reduced,dataset,note,offscreen:()=>intersection([{isIntersecting:false}]),disconnected:()=>disconnected,changes:()=>changes,setTime:value=>{now=value;}};
}

test('ordinary visits and reloads keep Hero complete after the once-only loader was already seen',async()=>{
  for(const hash of ['', '#top']) {
    const f=await fixture({hash});assert.equal(f.dataset.heroEntrance,'skipped');assert.equal(f.dataset.heroEntranceStart,undefined);
    f.setTime(2000);f.window.dispatchEvent(new Event('heroentrancestatechange'));
    assert.equal(f.dataset.heroEntranceStart,undefined,'Ordinary navigation never starts an entrance clock');
  }
  const article=await fixture({hero:false});assert.equal(article.dataset.heroEntrance,undefined);
});

test('the existing loading handoff owns its entrance and stamps the common clock only when ready',async()=>{
  const f=await fixture({state:'waiting'});assert.equal(f.changes(),0);assert.equal(f.dataset.heroEntranceStart,undefined);
  f.setTime(2500);f.dataset.heroEntrance='ready';f.window.dispatchEvent(new Event('heroentrancestatechange'));
  assert.equal(f.dataset.heroEntranceStart,'2500');
  const skipped=await fixture({state:'skipped'});assert.equal(skipped.dataset.heroEntrance,'skipped');
});

test('an older incoming native transition cannot replay Hero after it finishes',async()=>{
  const f=await fixture({transition:'active'});assert.equal(f.dataset.heroEntrance,'skipped');
  assert.equal(f.dataset.heroEntranceStart,undefined);f.setTime(1900);f.dataset.vtState='complete';
  f.window.dispatchEvent(new Event('siteviewtransitionstatechange'));assert.equal(f.dataset.heroEntrance,'skipped');
  assert.equal(f.dataset.heroEntranceStart,undefined);
});

test('deep links, restored history, hidden tabs and reduced motion show completed content immediately',async()=>{
  for(const options of [{hash:'#works'},{scroll:100},{type:'back_forward'},{hidden:true},{reduce:true}]) {
    const f=await fixture(options);assert.equal(f.dataset.heroEntrance,'skipped');assert.equal(f.dataset.heroEntranceStart,undefined);
  }
});

test('interaction and live suspension finish the Hero without consuming input or replaying it',async()=>{
  for(const action of ['wheel','touchstart','pointerdown','keydown','focusin','scroll','hidden','reduce','restore']) {
    const f=await fixture({state:'ready'});
    if(action==='scroll'){f.window.scrollY=100;f.window.dispatchEvent(new Event('scroll'));}
    else if(action==='hidden'){f.document.hidden=true;f.document.dispatchEvent(new Event('visibilitychange'));}
    else if(action==='reduce'){f.reduced.matches=true;f.reduced.dispatchEvent(new Event('change'));}
    else if(action==='restore')f.window.dispatchEvent(Object.assign(new Event('pageshow'),{persisted:true}));
    else {const event=new Event(action,{cancelable:true});f.window.dispatchEvent(event);assert.equal(event.defaultPrevented,false);}
    assert.equal(f.dataset.heroEntrance,'skipped');f.window.dispatchEvent(new Event('siteviewtransitionstatechange'));
    assert.equal(f.dataset.heroEntrance,'skipped');
  }
});


test('offscreen sheets settle without ending the visible logo, and dispose their observer',async()=>{
  const f=await fixture({state:'ready'});f.offscreen();
  assert.equal(f.note.dataset.sheetSettled,'true');assert.equal(f.dataset.heroEntrance,'ready');
  assert.equal(f.disconnected(),1);
  f.window.dispatchEvent(Object.assign(new Event('pagehide'),{persisted:false}));
  assert.equal(f.disconnected(),2);
});

test('a late module preserves the start time stamped by the opening loader',async()=>{
  const f=await fixture({state:'ready',start:400});
  assert.equal(f.dataset.heroEntranceStart,'400');assert.equal(f.changes(),0);
});

test('pointer capture keeps the arrow target while settling without consuming its click',async()=>{
  const f=await fixture({state:'ready'});let captured;
  const link={setPointerCapture:id=>{captured=id;}};
  const event=Object.assign(new Event('pointerdown',{cancelable:true}),{pointerId:7});
  Object.defineProperty(event,'target',{value:{closest:()=>link}});
  f.window.dispatchEvent(event);
  assert.equal(captured,7);assert.equal(event.defaultPrevented,false);
  assert.equal(f.dataset.heroEntrance,'skipped');
});
