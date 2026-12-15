/** Native lifecycle, selected surfaces and fallback behavior. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext, runInContext} from 'node:vm';
const source = readFileSync(new URL('../../public/view-transitions.js', import.meta.url), 'utf8');
const flush = async () => { await Promise.resolve(); await Promise.resolve(); };
const water = '/journal/water-field/';
function fixture({reducedMotion = false, supported = true, path = '/journal/', navigation = true, storage = new Map()} = {}) {
  const root = {dataset:{}}, styles = [], nodes = [], localTransitions = [];
  const reduced = Object.assign(new EventTarget(), {matches:reducedMotion});
  const document = Object.assign(new EventTarget(), {
    documentElement:root, hidden:false,
    head:{append:style=>styles.push(style)}, createElement:()=>({textContent:''}),
    querySelectorAll(selector) {
      if (selector === '[data-vt-key]') return nodes.filter(node=>node.dataset.vtKey);
      if (selector === '[data-vt-image]') return nodes.filter(node=>node.dataset.vtImage);
      if (selector.includes('[data-work-preview]')) return nodes.filter(node=>node.preview && node.dataset.vtImage);
      if (selector === '[data-vt-journal]') return nodes.filter(node=>node.journal);
      return nodes.filter(node=>node.selector===selector);
    },
  });
  const window = Object.assign(new EventTarget(), {
    location:new URL(`https://kenji.example${path}`), scrollY:0, innerHeight:900, innerWidth:1280,
    matchMedia:()=>reduced, navigation:navigation?{activation:null}:undefined,
    sessionStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},
    getComputedStyle:node=>({display:node.hidden?'none':'block',visibility:node.hidden?'hidden':'visible'}),
    scrollTo({top}) { this.scrollY = top; },
  });
  if (supported) Object.assign(window, {onpageswap:null,onpagereveal:null});
  runInContext(source, createContext({window,document,URL,Promise,CustomEvent}));
  function element(dataset={}, {scope=null,words=0,preview=false,journal=false,selector='',top=100,hidden=false}={}) {
    const values=new Map();
    const node={dataset,scope,preview,journal,selector,hidden,
      style:{getPropertyValue:key=>values.get(key)||'',setProperty:(key,value)=>values.set(key,value),removeProperty:key=>values.delete(key)},
      getBoundingClientRect:()=>({left:50,top,right:450,bottom:top+160,width:400,height:160}),
      closest:()=>scope, contains:child=>child===node||child.scope===node,
      querySelectorAll:()=>node.words,
    };
    node.words=Array.from({length:words},()=>element({}, {scope:node}));
    nodes.push(node); return node;
  }
  function event(type, properties={}, target=window) {
    const event=new Event(type,{cancelable:true}); Object.defineProperties(event,Object.fromEntries(Object.entries(properties).map(([key,value])=>[key,{value}])));
    target.dispatchEvent(event); return event;
  }
  function activation(from,to=path,navigationType='push') {
    return {from:{url:`https://kenji.example${from}`,index:2},entry:{url:`https://kenji.example${to}`,index:3},navigationType};
  }
  function transition() {
    function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};}
    const ready=deferred(),finished=deferred(),updated=deferred();
    const api={ready:ready.promise,finished:finished.promise,updateCallbackDone:updated.promise,skips:0,skipTransition(){this.skips++;}};
    return{api,ready,finished,updated};
  }
  function reveal(from, navigationType='push') {
    const t=transition(); window.navigation.activation=activation(from,path,navigationType);
    event('pagereveal',{viewTransition:t.api}); return t;
  }
  document.startViewTransition = update => {
    const t = transition(); localTransitions.push({...t, update}); return t.api;
  };
  function clickBrand(properties = {}) {
    const link = {href:'https://kenji.example/#top', target:'', hasAttribute:name=>name==='data-vt-brand'};
    return event('click', {button:0, target:{closest:()=>link}, ...properties}, document);
  }
  return{root,window,document,reduced,styles,nodes,element,event,activation,transition,reveal,localTransitions,clickBrand,storage};
}
const named = node => node.style.getPropertyValue('view-transition-name');

test('same-origin routes animate with native history and no interception',async()=>{
  for(const [from,to,type] of [
    ['/', '/journal/', 'push'], ['/journal/', '/', 'push'], ['/',water,'push'],
    [water,'/','traverse'], ['/journal/',water,'push'], [water,'/journal/','traverse'],
    [water,'/journal/clouds-and-dots/','push'],
  ]) {
    const f=fixture({path:to}),t=f.reveal(from,type);
    assert.equal(f.root.dataset.vtState,'entering');assert.equal(t.api.skips,0);
    assert.equal(f.root.dataset.vtFrom,from);assert.equal(f.root.dataset.vtTo,to);
    assert.match(f.styles[0].textContent,/navigation: auto/);
    t.ready.resolve();await flush();assert.equal(f.root.dataset.vtState,'active');
    t.finished.resolve();await flush();assert.equal(f.root.dataset.vtState,'complete');
  }
});

test('native transitions share titles and covers without the Navigation API',async()=>{
  const storage=new Map();
  for(const [from,to,type] of [['/journal/',water,'push'],[water,'/journal/','traverse'],['/journal/clouds-and-dots/',water,'push']]) {
    const outgoing=fixture({path:from,navigation:false,storage});
    outgoing.event('pageswap',{viewTransition:outgoing.transition().api,activation:outgoing.activation(from,to,type)});
    const incoming=fixture({path:to,navigation:false,storage});
    const title=incoming.element({vtKey:water}),cover=incoming.element({vtImage:water});
    const t=incoming.transition();incoming.event('pagereveal',{viewTransition:t.api});
    assert.equal(incoming.root.dataset.vtFrom,from);assert.equal(incoming.root.dataset.vtTo,to);
    assert.equal(named(title),'selected-title');assert.equal(named(cover),'selected-image');
    assert.equal(storage.size,0,'Consume the handoff before another navigation can reuse it');
    t.ready.resolve();await flush();assert.equal(incoming.root.dataset.vtState,'active');
    t.finished.resolve();await flush();assert.equal(incoming.root.dataset.vtState,'complete');
  }
});

test('the compatibility handoff distinguishes a Home link from browser back',()=>{
  for(const type of ['push','traverse']) {
    const storage=new Map(),outgoing=fixture({path:water,navigation:false,storage});
    outgoing.event('pageswap',{viewTransition:outgoing.transition().api,activation:outgoing.activation(water,'/',type)});
    const incoming=fixture({path:'/',navigation:false,storage});
    const hero=incoming.element({}, {selector:'.hero-graphic'});
    incoming.event('pagereveal',{viewTransition:incoming.transition().api});
    assert.equal(incoming.root.dataset.vtAnimation,type==='push'?'home':'shared');
    assert.equal(named(hero),type==='push'?'hero-mark':'');
  }
});

test('missing or restricted storage keeps the native fade when navigation metadata is unavailable',async()=>{
  for(const blocked of [false,true]) {
    const f=fixture({path:water,navigation:false}),cover=f.element({vtImage:water});
    if(blocked)Object.defineProperty(f.window,'sessionStorage',{get(){throw new Error('Storage blocked');}});
    const t=f.transition();f.event('pagereveal',{viewTransition:t.api});
    assert.equal(t.api.skips,0);assert.equal(named(cover),'');assert.equal(f.root.dataset.vtAnimation,'shared');
    t.ready.resolve();await flush();assert.equal(f.root.dataset.vtState,'active');
    t.finished.resolve();await flush();assert.equal(f.root.dataset.vtState,'complete');
    assert.doesNotThrow(()=>f.event('pageswap',{viewTransition:f.transition().api,activation:f.activation(water,'/')}));
  }
});

test('invalid or stale handoffs cannot select an unrelated cover',()=>{
  const valid={from:{url:'https://kenji.example/journal/'},entry:{url:`https://kenji.example${water}`},navigationType:'push',at:Date.now()};
  for(const record of ['not json',JSON.stringify({...valid,at:Date.now()-60000}),JSON.stringify({...valid,entry:{url:'https://kenji.example/journal/other/'}}),JSON.stringify({...valid,from:{url:'https://external.example/'}})]) {
    const storage=new Map([['yohaku:page-transition',record]]),f=fixture({path:water,navigation:false,storage});
    const cover=f.element({vtImage:water}),t=f.transition();f.event('pagereveal',{viewTransition:t.api});
    assert.equal(named(cover),'');assert.equal(storage.size,0);assert.equal(t.api.skips,0);
  }
  const storage=new Map([['yohaku:page-transition',JSON.stringify(valid)]]),f=fixture({path:water,storage});
  f.reveal('/');assert.equal(f.root.dataset.vtFrom,'/');assert.equal(storage.size,0);
});

test('ordinary navigations and direct page loads clear unused transition handoffs',()=>{
  const storage=new Map([['yohaku:page-transition','old']]),f=fixture({storage});
  f.event('pageswap',{viewTransition:null,activation:f.activation('/journal/',water)});
  assert.equal(storage.size,0);
  storage.set('yohaku:page-transition','old');
  f.event('pagereveal',{viewTransition:null});assert.equal(storage.size,0);assert.equal(f.root.dataset.vtState,'initial');
});

test('article headings share one complete snapshot regardless of their word markup',async()=>{
  const f=fixture({path:water}),title=f.element({vtKey:water},{words:2}),cover=f.element({vtImage:water});
  const t=f.reveal('/');
  assert.equal(named(title),'selected-title');assert.deepEqual(title.words.map(named),['','']);
  assert.equal(named(cover),'selected-image');
  t.ready.resolve();await flush();t.finished.resolve();await flush();
  assert.equal(named(title),'');assert.deepEqual(title.words.map(named),['','']);assert.equal(named(cover),'');
});

test('a clicked Journal row shares only its own title and cover when Works has the same article',()=>{
  const f=fixture({path:'/'}),works=f.element(),journal=f.element();
  const a=f.element({vtKey:water},{scope:works}),b=f.element({vtKey:water},{scope:journal});
  const oldImage=f.element({vtImage:water},{scope:works,preview:true});
  const selectedImage=f.element({vtImage:water},{scope:journal,preview:true});
  const link={href:`https://kenji.example${water}`,target:'',hasAttribute:()=>false,closest:()=>journal};
  const click=f.event('click',{button:0,target:{closest:()=>link}},f.document);
  assert.equal(click.defaultPrevented,false);
  f.event('pageswap',{viewTransition:f.transition().api,activation:f.activation('/',water)});
  assert.equal(named(a),'');assert.equal(named(b),'selected-title');
  assert.equal(named(oldImage),'');assert.equal(named(selectedImage),'selected-image');
});

test('mobile selects its visible thumbnail; hidden desktop covers never duplicate its name',()=>{
  const f=fixture({path:'/journal/'}),title=f.element({vtKey:water}),thumb=f.element({vtImage:water});
  const desktop=f.element({vtImage:water},{preview:true,hidden:true});
  f.event('pageswap',{viewTransition:f.transition().api,activation:f.activation('/journal/',water)});
  assert.equal(named(title),'selected-title');assert.equal(named(thumb),'selected-image');assert.equal(named(desktop),'');
});

test('an article footer shares the clicked related title with the destination heading',async()=>{
  const from='/journal/why-yohaku/',to='/journal/logo-motion/';
  const outgoing=fixture({path:from});
  const original=outgoing.element({vtKey:from}),other=outgoing.element({vtKey:to});
  const cover=outgoing.element({vtImage:from});
  const link={href:`https://kenji.example${to}`,target:'',hasAttribute:()=>false,
    contains:node=>node.scope===link,closest:selector=>selector.includes('.related-link')?link:null};
  const related=outgoing.element({vtKey:to},{scope:link});
  related.closest=()=>null;
  const click=outgoing.event('click',{button:0,target:{closest:()=>link}},outgoing.document);
  const leaving=outgoing.transition();
  outgoing.event('pageswap',{viewTransition:leaving.api,activation:outgoing.activation(from,to)});
  assert.equal(click.defaultPrevented,false);
  assert.equal(named(related),'selected-title');
  assert.equal(named(original),'');assert.equal(named(other),'');assert.equal(named(cover),'');
  assert.equal(outgoing.root.dataset.vtShared,to);
  leaving.ready.resolve();await flush();assert.equal(named(related),'');

  const incoming=fixture({path:to}),heading=incoming.element({vtKey:to});
  const returningLink=incoming.element({vtKey:from});
  const entering=incoming.reveal(from);
  assert.equal(named(heading),'selected-title');assert.equal(named(returningLink),'');
  assert.equal(incoming.root.dataset.vtShared,to);
  entering.ready.resolve();await flush();assert.equal(incoming.root.dataset.vtState,'active');
  entering.finished.resolve();await flush();assert.equal(incoming.root.dataset.vtState,'complete');
  assert.equal(named(heading),'');
});

test('offscreen entries cannot fly in from another part of the document',()=>{
  const f=fixture({path:'/'}),title=f.element({vtKey:water},{top:1800}),cover=f.element({vtImage:water},{top:1800});
  f.reveal(water,'traverse');assert.equal(named(title),'');assert.equal(named(cover),'');
});

test('back restores the selected cover before capture and never changes native scroll position',()=>{
  const f=fixture({path:'/journal/'}),section=f.element();
  f.element({vtKey:water},{scope:section});const cover=f.element({vtImage:'/journal/other/'},{preview:true,scope:section});
  f.window.scrollY=1240;let restored=0;
  f.window.addEventListener('siteviewtransitionprepare',event=>{
    assert.equal(event.detail.key,water);assert.equal(event.detail.section,section);
    cover.dataset.vtImage=event.detail.key;restored++;
  });
  f.reveal(water,'traverse');assert.equal(restored,1);assert.equal(named(cover),'selected-image');assert.equal(f.window.scrollY,1240);
});

test('a fast article click commits the selected preview before the outgoing snapshot',()=>{
  const key='/journal/clouds-and-dots/';
  const f=fixture(),section=f.element(),title=f.element({vtKey:key},{scope:section});
  const cover=f.element({vtImage:water},{scope:section,preview:true});
  let prepared=0;
  f.window.addEventListener('siteviewtransitionprepare',event=>{
    assert.equal(event.detail.key,key); assert.equal(event.detail.section,section);
    cover.dataset.vtImage=key; prepared++;
  });
  const t=f.transition();
  f.event('pageswap',{viewTransition:t.api,activation:f.activation('/journal/',key)});
  assert.equal(prepared,1); assert.equal(named(title),'selected-title');
  assert.equal(named(cover),'selected-image'); assert.equal(t.api.skips,0);
});

test('the Home brand animates both at the top and after scrolling without reloading',async()=>{
  for(const scrollY of [0,1400]) {
    const f=fixture({path:'/'});
    const hero=['.ink-hero-field','.hero-graphic','.hero-byline','.ink-hero-note'].map(selector=>f.element({}, {selector}));
    f.window.scrollY=scrollY;
    assert.equal(f.clickBrand().defaultPrevented,true);
    const t=f.localTransitions[0];
    assert.equal(f.window.scrollY,scrollY,'Capture the old composition before scrolling');
    assert.deepEqual(hero.map(named),['','','','']);
    t.update();
    assert.equal(f.window.scrollY,0); assert.equal(f.window.location.hash,'#top');
    assert.equal(f.root.dataset.vtAnimation,'home');
    assert.deepEqual(hero.map(named),['hero-field','hero-mark','hero-byline','hero-note']);
    assert.equal(f.root.dataset.heroEntrance,'skipped');
    t.ready.resolve(); await flush(); assert.equal(f.root.dataset.vtState,'active');
    t.finished.resolve(); await flush(); assert.equal(f.root.dataset.vtState,'complete');
    assert.deepEqual(hero.map(named),['','','','']);
  }
});

test('repeated Home brand clicks cannot leave stale snapshots or a stale scroll callback',async()=>{
  const f=fixture({path:'/'}); f.window.scrollY=1400;
  f.clickBrand(); const old=f.localTransitions[0];
  f.clickBrand(); const fresh=f.localTransitions[1];
  assert.equal(old.api.skips,1);
  old.update(); assert.equal(f.window.scrollY,1400);
  fresh.update(); assert.equal(f.window.scrollY,0);
  fresh.ready.resolve(); await flush();
  old.ready.reject(new Error('Superseded')); old.finished.resolve(); await flush();
  assert.equal(f.root.dataset.vtState,'active');
  fresh.finished.resolve(); await flush(); assert.equal(f.root.dataset.vtState,'complete');
});

test('Home brand falls back to its native anchor for reduced motion, unsupported APIs and modifier clicks',()=>{
  for(const options of [{reducedMotion:true},{supported:false},{}]) {
    const f=fixture({path:'/',...options});
    if(!Object.keys(options).length) delete f.document.startViewTransition;
    assert.equal(f.clickBrand().defaultPrevented,false);
    assert.equal(f.localTransitions.length,0);
  }
  const f=fixture({path:'/'});
  for(const properties of [{metaKey:true},{ctrlKey:true},{shiftKey:true},{button:1}])
    assert.equal(f.clickBrand(properties).defaultPrevented,false);
  assert.equal(f.localTransitions.length,0);
});

test('Home and Journal share two heading fragments for the line reflow',()=>{
  const f=fixture(),heading=f.element({}, {journal:true,words:2});f.reveal('/');
  assert.deepEqual(heading.words.map(named),['journal-title-0','journal-title-1']);
});

test('a forward Home return reveals the field, mark, name and note without replaying Loading',()=>{
  const f=fixture({path:'/'});
  const hero=['.ink-hero-field','.hero-graphic','.hero-byline','.ink-hero-note'].map(selector=>f.element({}, {selector}));
  f.reveal('/journal/');
  assert.equal(f.root.dataset.heroEntrance,'skipped');assert.equal(f.root.dataset.heroEntranceStart,undefined);
  assert.deepEqual(hero.map(named),['hero-field','hero-mark','hero-byline','hero-note']);
  assert.equal(f.root.dataset.vtAnimation,'home');
});

test('history and fragment returns never repeat the Hero composition',()=>{
  for(const [path,type] of [['/','traverse'],['/#works','push']]) {
    const f=fixture({path}),hero=f.element({}, {selector:'.hero-graphic'});f.reveal(water,type);
    assert.equal(named(hero),'');assert.equal(f.root.dataset.heroEntrance,'skipped');
    assert.equal(f.root.dataset.vtAnimation,'shared');
  }
});

test('reduced motion and unsupported browsers use immediate navigation',()=>{
  for(const options of [{reducedMotion:true},{supported:false}]) {
    const f=fixture(options),t=f.reveal('/');assert.equal(t.api.skips,1);
    assert.equal(f.root.dataset.vtState,'skipped');assert.match(f.styles[0].textContent,/navigation: none/);
  }
});

test('live reduced motion cancels the snapshot and releasing it allows the next navigation',async()=>{
  const f=fixture({path:water}),title=f.element({vtKey:water}),cover=f.element({vtImage:water}),t=f.reveal('/');
  f.reduced.matches=true;f.event('change',{},f.reduced);
  assert.equal(t.api.skips,1);assert.equal(named(title),'');assert.equal(named(cover),'');
  t.finished.resolve();await flush();assert.equal(f.root.dataset.vtState,'skipped');
  f.reduced.matches=false;f.event('change',{},f.reduced);assert.match(f.styles[0].textContent,/navigation: auto/);
});

test('BFCache and stale outgoing promises cannot clear a new incoming transition',async()=>{
  const f=fixture({path:'/journal/'}),cover=f.element({vtImage:water});
  const old=f.transition();f.event('pageswap',{viewTransition:old.api,activation:f.activation('/journal/',water)});
  old.ready.reject(new Error('Outgoing document hidden'));await flush();assert.equal(named(cover),'');
  const fresh=f.reveal(water,'traverse');fresh.ready.resolve();await flush();
  old.finished.resolve();await flush();assert.equal(f.root.dataset.vtState,'active');assert.equal(named(cover),'selected-image');
  f.event('pageshow',{persisted:true});assert.equal(f.root.dataset.vtState,'active');
  fresh.finished.resolve();await flush();assert.equal(named(cover),'');assert.equal(f.root.dataset.vtState,'complete');
});

test('snapshot failures and user input release all surfaces without blocking native input',async()=>{
  for(const action of ['failure','hidden','wheel','touchstart','keydown']) {
    const f=fixture({path:water}),title=f.element({vtKey:water}),cover=f.element({vtImage:water}),t=f.reveal('/');
    if(action==='failure'){t.ready.reject(new Error('Snapshot unavailable'));t.updated.reject(new Error('Aborted'));}
    else if(action==='hidden'){f.document.hidden=true;f.event('visibilitychange',{},f.document);}
    else assert.equal(f.event(action).defaultPrevented,false);
    await flush();assert.equal(t.api.skips,1,action);assert.equal(named(title),'');assert.equal(named(cover),'');
    t.finished.reject(new Error('Aborted'));await flush();assert.equal(f.root.dataset.vtState,'skipped');
  }
});

test('external destinations, same-page hashes and ordinary loads stay native',()=>{
  const f=fixture({path:'/'});
  for(const to of ['https://zenn.dev/article','https://kenji.example/#works']) {
    const t=f.transition();f.event('pageswap',{viewTransition:t.api,activation:{entry:{url:to}}});assert.equal(t.api.skips,1);
  }
  f.event('pagereveal',{viewTransition:null});assert.equal(f.root.dataset.vtState,'initial');
});

test('modifier clicks and new tabs cannot select a stale shared title',()=>{
  const f=fixture({path:'/'}),first=f.element(),second=f.element();
  const a=f.element({vtKey:water},{scope:first}),b=f.element({vtKey:water},{scope:second});
  const link={href:`https://kenji.example${water}`,target:'_blank',hasAttribute:()=>false,closest:()=>second};
  const click=f.event('click',{button:0,metaKey:true,target:{closest:()=>link}},f.document);
  f.event('pageswap',{viewTransition:f.transition().api,activation:f.activation('/',water)});
  assert.equal(click.defaultPrevented,false);assert.equal(named(a),'selected-title');assert.equal(named(b),'');
});

test('a forward return to Home fades the old content instead of carrying article or Journal titles over the Hero',()=>{
  for(const path of ['/journal/',water]) {
    const f=fixture({path}),heading=f.element({vtKey:water},{journal:true,words:2}),cover=f.element({vtImage:water});
    f.event('pageswap',{viewTransition:f.transition().api,activation:f.activation(path,'/')});
    assert.equal(named(heading),'');assert.deepEqual(heading.words.map(named),['','']);assert.equal(named(cover),'');
    assert.equal(f.root.dataset.vtAnimation,'home');
  }
});
