import test from 'node:test';
import assert from 'node:assert/strict';
import {createProfileInteractionField} from '../../public/profile-interaction-field.js';
import {createProfileCanvasRenderer} from '../../public/profile-canvas-renderer.js';
import {readFileSync} from 'node:fs';

function hold(kind, speed = 0) {
  const field = createProfileInteractionField(1);
  let result;
  for (let i=0;i<60;i++) result = {...field.sample(0, 110, 100, kind, 1, 1/60,
    {x:100,y:100,vx:speed,vy:0}, [], i/60, 130)};
  return {field, result};
}
test('pointer speed changes displacement; rigid geometry reacts only through light', () => {
  assert.ok(hold(6,850).result.x > hold(6,0).result.x);
  for (const kind of [0,4]) {
    const {result}=hold(kind,850);
    assert.equal(result.x,0); assert.equal(result.y,0); assert.ok(result.light>.5);
  }
  for (const [kind,limit] of [[1,18],[5,18],[7,38],[6,54]]) {
    const {result}=hold(kind,1400);
    assert.ok(Math.hypot(result.x,result.y)<=limit+.001);
  }
});
test('spring retains a trail after leaving and settles; reset removes the stored velocity', () => {
  const {field,result}=hold(6,850);
  let released = {...field.sample(0,110,100,6,1,1/60,null,[],1,130)};
  assert.ok(released.x>0); assert.notEqual(released.x,result.x);
  for(let i=0;i<600;i++) released={...field.sample(0,110,100,6,1,1/60,null,[],1+i/60,130)};
  assert.ok(Math.hypot(released.x,released.y)<.001);
  field.reset(); assert.equal(field.sample(0,110,100,6,1,0,null,[],0,130).x,0);
});
test('traveling waves decay and never displace architecture', () => {
  const ripple={x:0,y:0,t:0,strength:1}, field=createProfileInteractionField(2);
  assert.ok(field.sample(0,175,0,0,0,.02,null,[ripple],1,130).light>0);
  assert.equal(field.sample(0,175,0,0,0,.02,null,[ripple],1,130).x,0);
  assert.equal(field.sample(1,175,0,6,1,.02,null,[ripple],4.3,130).light,0);
});
test('short integration steps keep 30fps and 60fps responses comparable', () => {
  const sample=dt=>{const f=createProfileInteractionField(1);let r;for(let i=0;i<Math.round(1/dt);i++) r={...f.sample(0,110,100,6,1,dt,{x:100,y:100,vx:500,vy:0},[],0,130)};return r;};
  assert.ok(Math.abs(sample(1/30).x-sample(1/60).x)<.001);
});
test('shipped model excludes mirror and old water points', () => {
  const model=JSON.parse(readFileSync(new URL('../../src/data/profile-model.json',import.meta.url)));
  assert.equal(model.points.length,model.pointCount);
  assert.ok(model.points.length>3000);
  assert.ok(model.points.every(p=>p[4]!==2&&p[4]!==3));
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
