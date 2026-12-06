import test from 'node:test';
import assert from 'node:assert/strict';
import { createFluidTextTexture } from '../../src/scripts/fluid-text-texture.js';

test('text textures retain measured line breaks, inline colors, outlines and complete graphemes', t => {
  const drawn = [], stroked = [], ranges = [];
  const normal = {fontStyle:'normal', fontWeight:'550', fontSize:'20px', fontFamily:'Syne', color:'#091d70', letterSpacing:'-1px'};
  const nodes = [
    {textContent:'Water Field', parentElement:{style:{...normal, color:'transparent', webkitTextStrokeWidth:'.65px', webkitTextStrokeColor:'#2f57d8'}}},
    {textContent:'.', parentElement:{style:{...normal, color:'#f0522b'}}},
    {textContent:'日😀', parentElement:{style:normal}},
  ];
  const context = {
    letterSpacing:'0px', scale(x, y) { this.scaleValue = [x, y]; },
    measureText: () => ({fontBoundingBoxAscent:8, fontBoundingBoxDescent:2}),
    fillText(text, x, y) { drawn.push({text, x, y, color:this.fillStyle, spacing:this.letterSpacing}); },
    strokeText(text, x, y) { stroked.push({text, x, y, color:this.strokeStyle, width:this.lineWidth}); },
  };
  const canvas = {getContext:() => context};
  let node, start, end;
  const globals = {
    NodeFilter:{SHOW_TEXT:4}, getComputedStyle:element => element.style,
    document:{
      createElement:() => canvas,
      createTreeWalker:() => { let i=0; return {nextNode:() => nodes[i++]}; },
      createRange:() => ({
        setStart(n, i) { node=n; start=i; }, setEnd(_node, i) { end=i; },
        getBoundingClientRect() {
          ranges.push(node.textContent.slice(start, end));
          if (node === nodes[0]) return {left:10 + (start < 6 ? start : start - 6) * 9,
            top:start < 6 ? 20 : 40, width:start === 5 ? 0 : 9, height:10};
          return {left:node === nodes[1] ? 55 : 10 + start * 15, top:node === nodes[1] ? 40 : 60, width:15, height:10};
        },
      }),
    },
  };
  for (const [name,value] of Object.entries(globals)) {
    const before=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{configurable:true,value});
    t.after(() => before ? Object.defineProperty(globalThis,name,before) : delete globalThis[name]);
  }
  assert.equal(createFluidTextTexture({}, {left:10,top:20,width:100,height:70}, 1.5), canvas);
  assert.deepEqual([canvas.width,canvas.height], [150,105]);
  assert.deepEqual(context.scaleValue,[1.5,1.5]);
  assert.deepEqual(drawn.map(({text,x,y,color}) => ({text,x,y,color})), [
    {text:'Water',x:0,y:8,color:'transparent'},
    {text:'Field',x:0,y:28,color:'transparent'},
    {text:'.',x:45,y:28,color:'#f0522b'},
    {text:'日😀',x:0,y:48,color:'#091d70'},
  ]);
  assert.deepEqual(stroked, [
    {text:'Water',x:0,y:8,color:'#2f57d8',width:.65},
    {text:'Field',x:0,y:28,color:'#2f57d8',width:.65},
  ]);
  assert.ok(ranges.includes('😀'), 'Surrogate pairs are never split into separate glyphs');
  assert.ok(drawn.every(line => line.spacing === '-1px'));
});
