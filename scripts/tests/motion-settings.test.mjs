import test from 'node:test';
import assert from 'node:assert/strict';
import { createContext } from 'node:vm';
import { loadModule } from './helpers/modules.mjs';

async function fixture(choice, noStorage=false) {
  const elements={};
  for(const name of ['[popover]','[data-motion-trigger]','[data-motion-toggle]','[data-motion-status]','[data-motion-close]']) {
    elements[name]=Object.assign(new EventTarget(),{attrs:{},setAttribute(k,v){this.attrs[k]=v;},focus(){this.focused=true;}});
  }
  const panel=elements['[popover]'];panel.showPopover=()=>{};
  const root={hidden:true,querySelector:s=>elements[s]};
  const reduced=Object.assign(new EventTarget(),{matches:false});
  const window=new EventTarget(), document={body:{dataset:{}}},changes=[];
  window.addEventListener('siteinteractionchange',e=>changes.push(e.detail.enabled));
  const saved=new Map([['kenji-interactions-v1',choice]]);
  const context=createContext({window,document,sessionStorage:{getItem:k=>{if(noStorage)throw Error();return saved.get(k);},setItem:(k,v)=>{if(noStorage)throw Error();saved.set(k,v);}},
    CustomEvent:class extends Event{constructor(t,o){super(t);this.detail=o.detail;}}});
  const module=await loadModule(new URL('../../src/scripts/motion-settings.js',import.meta.url),context);
  const instance=module.namespace.mountMotionSettings(root,reduced);
  return {root,reduced,window,document,changes,saved,instance,...elements};
}

test('pause uses the existing preference and informs navigation and every controller',async()=>{
  const f=await fixture('off'),toggle=f['[data-motion-toggle]'];
  assert.equal(f.document.body.dataset.motionPaused,'true');assert.equal(toggle.attrs['aria-pressed'],'true');
  toggle.dispatchEvent(new Event('click'));
  assert.deepEqual(f.changes,[true]);assert.equal(f.saved.get('kenji-interactions-v1'),'on');
  f.reduced.matches=true;f.reduced.dispatchEvent(new Event('change'));
  assert.equal(toggle.disabled,true);assert.equal(toggle.textContent,'静止表示');
  toggle.dispatchEvent(new Event('click'));assert.deepEqual(f.changes,[true]);
  f.reduced.matches=false;f.reduced.dispatchEvent(new Event('change'));
  assert.equal(toggle.disabled,false);assert.equal(f.document.body.dataset.motionPaused,'false');
});

test('panel state, close focus, BFCache and final teardown remain accessible',async()=>{
  const f=await fixture('on'),trigger=f['[data-motion-trigger]'],toggle=f['[data-motion-toggle]'];
  f['[popover]'].dispatchEvent(Object.assign(new Event('toggle'),{newState:'open'}));assert.equal(trigger.attrs['aria-expanded'],'true');
  f['[data-motion-close]'].dispatchEvent(new Event('click'));assert.equal(trigger.focused,true);
  f.window.dispatchEvent(Object.assign(new Event('pagehide'),{persisted:true}));toggle.dispatchEvent(new Event('click'));assert.deepEqual(f.changes,[false]);
  f.window.dispatchEvent(Object.assign(new Event('pagehide'),{persisted:false}));toggle.dispatchEvent(new Event('click'));assert.deepEqual(f.changes,[false]);
});

test('blocked storage still permits an in-memory motion choice',async()=>{
  const f=await fixture(null,true);f['[data-motion-toggle]'].dispatchEvent(new Event('click'));
  assert.deepEqual(f.changes,[false]);assert.equal(f.document.body.dataset.motionPaused,'true');
});
