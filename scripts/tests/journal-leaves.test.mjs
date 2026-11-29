import test from 'node:test';
import assert from 'node:assert/strict';
import {LEAF_LAYOUT} from '../../src/data/journal-leaves.js';
import {advanceLeaf, constrainLeaf, createLeafState, kickLeaf, createJournalLeaves} from '../../src/scripts/journal-leaves.js';

test('individual impulses dissipate without snapping back, and leaves stay bounded at narrow and wide sizes', () => {
  for (const [width, height] of [[260, 136], [480, 260]]) {
    const leaf = createLeafState(LEAF_LAYOUT[0], 0);
    leaf.x = width / 2; leaf.y = height / 2;
    const initial = leaf.x;
    kickLeaf(leaf, 1, -.2);
    for (let i = 0; i < 600; i++) {
      advanceLeaf(leaf, 1 / 30, i / 30, width, height, 50);
      assert.ok(leaf.x >= 50 && leaf.x <= width - 50);
      assert.ok(leaf.y >= 50 && leaf.y <= height - 50);
      assert.ok([leaf.x, leaf.y, leaf.angle].every(Number.isFinite));
    }
    assert.ok(leaf.x > initial + 12);
    assert.ok(Math.abs(leaf.vx) < 1 && Math.abs(leaf.vy) < 1);
    for (let i = 0; i < 100; i++) kickLeaf(leaf, 1, -1);
    assert.ok(Math.abs(leaf.vx) <= 125 && Math.abs(leaf.vy) <= 100 && Math.abs(leaf.spin) <= 55);
  }
});

function fixture() {
  const previousDocument = globalThis.document;
  globalThis.document = {hidden: false, activeElement: null};
  const style = () => ({left:'', top:'', transform:'', removeProperty(key) {this[key]='';}});
  class Button extends EventTarget {
    style=style(); pose={style:style()}; disabled=true; offsetWidth=88; offsetHeight=48;
    querySelector() {return this.pose;}
    getBoundingClientRect() {return {left:100+Number.parseFloat(this.style.left)-44, top:200+Number.parseFloat(this.style.top)-24, width:88, height:48};}
  }
  const buttons = LEAF_LAYOUT.map(() => new Button());
  const rings=Array.from({length:4},()=>({style:style()}));
  let width = 420, height = 220, active = true, requested = 0;
  const pulses = [];
  const area = {dataset:{}, querySelectorAll:selector=>selector==='[data-journal-leaf]'?buttons:rings, getBoundingClientRect:()=>({left:100,top:200,width,height})};
  const leaves = createJournalLeaves(area, {isActive:()=>active, requestFrame:()=>requested++, onInteract:point=>pulses.push(point)});
  const fire = (index, type, values={}) => {
    const event = new Event(type,{cancelable:true});
    Object.assign(event,values);buttons[index].dispatchEvent(event);return event;
  };
  return {leaves, buttons, rings, pulses, area, fire, requests:()=>requested,
    active:value=>{active=value;}, resize:(w,h)=>{width=w;height=h;leaves.resize();},
    cleanup:()=>{leaves.destroy();globalThis.document=previousDocument;}};
}

test('clicks and keyboard impulses affect only the selected leaf and emit water coordinates', () => {
  const f=fixture();
  try {
    f.leaves.setMotion(true);f.leaves.render({time:0,motion:true});
    const before=f.leaves.getState();
    const event=f.fire(1,'keydown',{key:'ArrowRight',repeat:false});
    assert.ok(event.defaultPrevented);
    f.leaves.render({time:1/30,motion:true});
    const after=f.leaves.getState();
    assert.ok(after.leaves[1].x>before.leaves[1].x+1);
    assert.ok(Math.abs(after.leaves[0].x-before.leaves[0].x)<.1);
    assert.equal(f.pulses.length,1);
    assert.equal(f.pulses[0].source,'keyboard');
    assert.ok(Number(f.rings[0].style.opacity)>0);
    const ringOrigin=f.rings[0].style.left;
    f.leaves.render({time:2/30,motion:true});
    assert.equal(f.rings[0].style.left,ringOrigin,'ripple stays at contact point while leaf moves');
    assert.ok(f.pulses[0].clientX>=100 && f.pulses[0].clientX<=520);
    f.fire(2,'click',{detail:0,button:0});
    assert.equal(f.pulses.length,2);
    assert.ok(f.requests()>=2);
  } finally {f.cleanup();}
});

test('pause, reduced motion, hidden pages and offscreen fields preserve positions; resume continues in place', () => {
  const f=fixture();
  try {
    f.leaves.setMotion(true);f.leaves.render({time:0,motion:true});f.fire(0,'click',{detail:0});
    f.leaves.render({time:.03,motion:true});
    f.leaves.setMotion(false); const paused=f.leaves.getState();
    const ringPose={...f.rings[0].style};
    f.fire(0,'click',{detail:0});f.leaves.render({time:5,motion:false});
    assert.deepEqual(f.leaves.getState().leaves,paused.leaves);
    assert.deepEqual(f.rings[0].style,ringPose);
    assert.ok(f.buttons.every(button=>button.disabled));
    f.leaves.setMotion(true); f.leaves.render({time:6,motion:true},true);
    assert.deepEqual(f.leaves.getState().leaves,paused.leaves);
    globalThis.document.hidden=true;f.leaves.render({time:7,motion:true});
    globalThis.document.hidden=false;f.active(false);f.leaves.render({time:8,motion:true});
    assert.deepEqual(f.leaves.getState().leaves,paused.leaves);
    f.active(true);f.leaves.render({time:8.03,motion:true});
    assert.notDeepEqual(f.leaves.getState().leaves,paused.leaves);
    assert.equal(f.pulses.length,1);
  } finally {f.cleanup();}
});

test('touch movement keeps native scrolling; resize and teardown preserve usable fallback content', () => {
  assert.equal(createJournalLeaves(null),null);
  const f=fixture();
  try {
    f.leaves.setMotion(true);
    assert.equal(f.fire(0,'pointermove',{pointerType:'touch',clientX:110,clientY:230}).defaultPrevented,false);
    assert.equal(f.pulses.length,0);
    f.resize(260,136);
    for(const leaf of f.leaves.getState().leaves) {
      assert.ok(leaf.x>=50 && leaf.x<=210);
      assert.ok(leaf.y>=50 && leaf.y<=86);
    }
    f.leaves.destroy(); f.fire(0,'click',{detail:0});
    assert.equal(f.pulses.length,0);
    assert.ok(f.buttons.every(button=>button.disabled && button.style.left==='' && button.pose.style.transform===''));
    assert.deepEqual(f.area.dataset,{});
    const small=createLeafState(LEAF_LAYOUT[0],0);small.x=900;small.y=-100;
    constrainLeaf(small,60,50,50);
    assert.equal(small.x,30);assert.equal(small.y,25);
  } finally {f.cleanup();}
});
