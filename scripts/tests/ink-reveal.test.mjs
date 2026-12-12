import test from 'node:test';
import assert from 'node:assert/strict';
import { createInkEntrance, INK_REVEAL_DURATION } from '../../src/scripts/ink-reveal.js';

test('an image waits until 18% visible, runs one pass and never hides its resting image',()=>{
  const ink=createInkEntrance(true);
  ink.observe(true,.1);assert.deepEqual(ink.sweep(100),[1,0]);assert.equal(ink.active,false);
  ink.observe(true,.2);assert.deepEqual(ink.sweep(1000),[0,1]);
  assert.deepEqual(ink.sweep(1000+INK_REVEAL_DURATION/2),[.5,1]);
  assert.deepEqual(ink.sweep(1000+INK_REVEAL_DURATION),[1,0]);assert.equal(ink.active,false);
  ink.observe(false);ink.observe(true);assert.deepEqual(ink.sweep(2000),[1,0]);
});

test('a started pass continues when visibility drops below the entry threshold',()=>{
  const ink=createInkEntrance(true);ink.observe(true);ink.sweep(0);
  ink.observe(true,.1);assert.equal(ink.active,true);
  assert.deepEqual(ink.sweep(310),[.5,1]);assert.deepEqual(ink.sweep(620),[1,0]);
});

test('offscreen or suspended images finish their pass instead of replaying it later',()=>{
  for(const suspend of [ink=>ink.observe(false),ink=>ink.settle()]){
    const ink=createInkEntrance(true);ink.observe(true);ink.sweep(0);suspend(ink);
    ink.observe(true);assert.deepEqual(ink.sweep(100),[1,0]);assert.equal(ink.active,false);
  }
});

test('late images start only at their first usable paint, even after an unseen visit',()=>{
  const ink=createInkEntrance(true);ink.observe(true);ink.observe(false);ink.settle();
  assert.deepEqual(ink.sweep(1000),[1,0]);ink.observe(true);
  assert.deepEqual(ink.sweep(5000),[0,1]);assert.deepEqual(ink.sweep(5620),[1,0]);
});

test('reduced motion and failed renderers skip the pass permanently',()=>{
  for(const enabled of [false,true]){
    const ink=createInkEntrance(enabled);if(enabled)ink.finish();ink.observe(true);
    assert.deepEqual(ink.sweep(0),[1,0]);assert.equal(ink.active,false);
  }
});
