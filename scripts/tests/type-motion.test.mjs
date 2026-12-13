import test from 'node:test';
import assert from 'node:assert/strict';
import {createContext} from 'node:vm';
import {loadModule} from './helpers/modules.mjs';

async function fixture(state) {
  const observed=[],animations=[];
  let notify;
  const nodes=[100,1300].map(top=>({
    getBoundingClientRect:()=>({top,bottom:top+200,width:400,height:200}),
    matches:selector=>selector==='[data-stage-media],.journal-image-reveal',
    animate(frames,options){animations.push({node:this,frames,options});return{cancel(){}};},
  }));
  const root=Object.assign(new EventTarget(),{querySelectorAll:()=>nodes});
  const reduced=Object.assign(new EventTarget(),{matches:false});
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
  return{observed,animations,nodes,document,enter(node){notify([{target:node,isIntersecting:true,boundingClientRect:{top:100}}]);}};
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

test('a direct visit retains the normal section reveal',async()=>{
  const f=await fixture('initial');assert.deepEqual(f.observed,f.nodes);
  f.enter(f.nodes[0]);assert.equal(f.animations.length,1);
});
