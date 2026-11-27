import test from 'node:test';
import assert from 'node:assert/strict';
import {mountHomeNavigation} from '../../src/scripts/home-navigation.js';

test('navigation closes on links, Escape, widening and history restoration; destroy restores the baseline',()=>{
  class Element extends EventTarget {
    attrs=new Map();dataset={};hidden=true;opened=false;focused=false;
    classList={toggle:(_name,open)=>{this.opened=open;}};
    getAttribute(k){return this.attrs.get(k);}setAttribute(k,v){this.attrs.set(k,v);}focus(){this.focused=true;}
  }
  const header=new Element(),menu=new Element(),nav=new Element(),link=new Element();
  header.querySelector=q=>q==='.menu-toggle'?menu:nav;nav.querySelectorAll=()=>[link];
  const mq=Object.assign(new EventTarget(),{matches:true});globalThis.matchMedia=()=>mq;globalThis.window=new EventTarget();
  const api=mountHomeNavigation(header);assert.equal(menu.hidden,false);
  const click=el=>el.dispatchEvent(new Event('click'));
  for(const close of [()=>click(link),()=>header.dispatchEvent(Object.assign(new Event('keydown'),{key:'Escape'})),()=>{mq.matches=false;mq.dispatchEvent(new Event('change'));},()=>window.dispatchEvent(new Event('pageshow'))]){
    click(menu);assert.equal(nav.opened,true);assert.equal(menu.getAttribute('aria-expanded'),'true');
    close();assert.equal(nav.opened,false);assert.equal(menu.getAttribute('aria-expanded'),'false');
  }
  assert.equal(menu.focused,true);api.destroy();assert.equal(menu.hidden,true);assert.equal(header.dataset.menuReady,undefined);
  click(menu);assert.equal(nav.opened,false);
});
