import test from 'node:test';
import assert from 'node:assert/strict';
import {createContext} from 'node:vm';
import {loadModule} from './helpers/modules.mjs';

async function fixture(state, {kind='media', reduce=false}={}) {
  const observed=[],animations=[];
  let notify;
  const nodes=[100,1300].map(top=>({
    getBoundingClientRect:()=>({top,bottom:top+200,width:400,height:200}),
    matches:selector=>selector==='[data-stage-media],.journal-image-reveal' ? kind==='media'
      : (selector==='h1,h2' || selector==='h1,h2,h3') && kind==='heading',
    querySelector:()=>kind==='card' ? {} : null,
    animate(frames,options){const animation={node:this,frames,options,cancelled:false,cancel(){this.cancelled=true;}};animations.push(animation);return animation;},
  }));
  const root=Object.assign(new EventTarget(),{querySelectorAll:()=>nodes});
  const reduced=Object.assign(new EventTarget(),{matches:reduce});
  const Observer=class {
    constructor(callback){notify=callback;}
    observe(node){observed.push(node);}
    unobserve(){}
    disconnect(){}
  };
  const window=Object.assign(new EventTarget(),{IntersectionObserver:Observer,innerHeight:900});
  const document={hidden:false,documentElement:{dataset:{vtState:state}}};
  const context=createContext({document,window,IntersectionObserver:Observer,matchMedia:()=>reduced});
  const module=await loadModule(new URL('../../src/scripts/type-motion.js',import.meta.url),context);
  module.namespace.mountTypeMotion(root);
  return{observed,animations,nodes,document,reduced,enter(node){notify([{target:node,isIntersecting:true,boundingClientRect:{top:100}}]);}};
}

test('late enhancement does not replay the visible opening after a page transition',async()=>{
  for(const state of ['entering','active','complete']) {
    const f=await fixture(state);
    assert.deepEqual(f.observed,[f.nodes[1]]);
    assert.equal(f.animations.length,0);
    f.document.documentElement.dataset.vtState='complete';f.enter(f.nodes[1]);
    assert.equal(f.animations.length,1,'Later sections retain their scroll reveal');
  }
});

test('direct visits keep visible content complete and reveal only later sections',async()=>{
  for(const kind of ['media','heading','card']) {
    const f=await fixture('initial',{kind});assert.deepEqual(f.observed,[f.nodes[1]]);
    assert.equal(f.animations.length,0);
    f.enter(f.nodes[1]);assert.equal(f.animations.length,1);
  }
});

test('section and card headings stay opaque and unmasked throughout their entrance',async()=>{
  for(const kind of ['heading','card']) {
    const f=await fixture('initial',{kind});f.enter(f.nodes[1]);
    const {frames,options}=f.animations[0];
    for(const frame of frames) {
      assert.equal(frame.opacity??1,1,'Text must not disappear during the entrance');
      assert.equal(frame.clipPath??'none','none','Text must not be clipped away');
    }
    assert.equal(options.delay,0);
    assert.equal(frames.at(-1).translate,'0 0');
  }
});

test('reduced motion skips and cancels heading entrances',async()=>{
  const skipped=await fixture('initial',{kind:'heading',reduce:true});
  skipped.enter(skipped.nodes[1]);assert.equal(skipped.animations.length,0);
  const active=await fixture('initial',{kind:'heading'});active.enter(active.nodes[1]);
  active.reduced.matches=true;active.reduced.dispatchEvent(new Event('change'));
  assert.equal(active.animations[0].cancelled,true);
});
