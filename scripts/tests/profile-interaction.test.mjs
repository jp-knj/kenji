import test from 'node:test';
import assert from 'node:assert/strict';
import {createProfileInteractionField} from '../../src/scripts/profile-interaction-field.js';
import {createProfileCanvasRenderer} from '../../src/scripts/profile-canvas-renderer.js';

test('hover light fades with distance and stops after the pointer leaves', () => {
  const field = createProfileInteractionField(), pointer = {x: 100, y: 100};
  const center = field.sample(100,100,pointer,[],0,130);
  const near = field.sample(120,100,pointer,[],0,130);
  const far = field.sample(200,100,pointer,[],0,130);
  assert.ok(center > near && near > far && far > 0);
  assert.equal(field.sample(230,100,pointer,[],0,130),0);
  assert.equal(field.sample(120,100,null,[],0,130),0);
});
test('ripple light travels outward, fades and expires without stored velocity', () => {
  const field = createProfileInteractionField(), ripple = {x:0,y:0,t:0,strength:1};
  const early = field.sample(175,0,null,[ripple],0,130);
  const reached = field.sample(175,0,null,[ripple],1,130);
  assert.ok(reached > early + .1);
  assert.ok(field.sample(350,0,null,[ripple],2,130) < reached);
  assert.equal(field.sample(175,0,null,[ripple],4.3,130),0);
  assert.equal(field.sample(175,0,null,[ripple],-1,130),0);
  assert.equal(field.sample(175,0,null,[],1,130),0);
});
test('overlapping input lights stay bounded and independent of frame history', () => {
  const field = createProfileInteractionField();
  const ripples = Array.from({length:6}, () => ({x:0,y:0,t:0,strength:1.6}));
  const expected = field.sample(175,0,{x:175,y:0},ripples,1,130);
  assert.ok(expected > 0 && expected <= 1);
  for (let time=0;time<2;time+=1/60) field.sample(40,80,{x:20,y:40},ripples,time,130);
  assert.equal(field.sample(175,0,{x:175,y:0},ripples,1,130),expected);
});
test('Canvas2D respects the shared coordinates and omits legacy mirrors', () => {
  const arcs=[];
  const context=new Proxy({arc:(...p)=>arcs.push(p),createRadialGradient:()=>({addColorStop(){}}),createLinearGradient:()=>({addColorStop(){}}),isContextLost:()=>false},{get:(o,k)=>k in o?o[k]:()=>{}});
  const canvas=Object.assign(new EventTarget(),{getContext:()=>context});
  const renderer=createProfileCanvasRenderer(canvas);renderer.resize(1000,1000,2);
  assert.ok(renderer.diagnostics.bufferWidth*renderer.diagnostics.bufferHeight<=3*1024*1024);
  renderer.render({points:new Float32Array([100,200,0,.7,1.5,0,0,0, 300,400,0,.8,2,2,1,0]),count:2,scene:0,cityMix:0,waterline:1000,reducedMotion:true});
  assert.deepEqual(arcs.map(p=>p.slice(0,3)),[[100,200,1.5]]);
  canvas.dispatchEvent(new Event('contextlost'));
  assert.throws(()=>renderer.render({}),/lost/);
  renderer.destroy(); assert.equal(renderer.diagnostics.destroyed,true);
});
