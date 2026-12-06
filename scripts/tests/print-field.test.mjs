import test from 'node:test';
import assert from 'node:assert/strict';
import { createPrintField } from '../../src/scripts/print-field.js';

const xAt = (field, x, y, width = 400, height = 300) =>
  field.data[(Math.round(y / height * (field.size - 1)) * field.size + Math.round(x / width * (field.size - 1))) * 2] * width;

test('a touch moves immediately, travels outward, gently reverses and returns exactly to rest', () => {
  const field = createPrintField();
  field.stroke(200,150,400,300,0);
  field.advance(1/60);
  assert.ok(xAt(field,230,150) > .1,'There is no hold before the water responds');
  field.advance(.1);
  const near = xAt(field,230,150), far = xAt(field,310,150);
  field.advance(.4);
  assert.ok(xAt(field,230,150) < near,'The touched area is already returning');
  assert.ok(xAt(field,310,150) > far,'Motion continues outward as the center recovers');
  field.advance(.8);
  assert.ok(xAt(field,230,150) < 0,'The returning wave crosses the resting position smoothly');
  field.advance(4);
  assert.equal(field.active,false);
  assert.ok(field.data.every(value=>value===0));
  assert.equal(field.advance(5),false);
});

test('the same gesture has the same wave and recovery at 30, 60 and 120 Hz', () => {
  const samples = [30,60,120].map(rate=>{
    const field=createPrintField();
    field.stroke(200,150,400,300,0);
    for(let frame=1;frame<=rate;frame++) {
      field.advance(frame/rate);
      if(frame===rate/2) field.stroke(240,160,400,300,.5);
    }
    return field.data.slice();
  });
  assert.deepEqual(samples[0],samples[1]);
  assert.deepEqual(samples[1],samples[2]);
});

test('another stroke adds momentum without resetting the existing wave', () => {
  const field=createPrintField();field.stroke(200,150,400,300,0);field.advance(.3);
  const before=field.data.slice();
  field.stroke(250,160,400,300,.3);
  assert.deepEqual(field.data,before,'Input never teleports displaced points');
  field.advance(.4);assert.notDeepEqual(field.data,before);
  field.advance(4);assert.equal(field.active,false);
});

for(const [width,height] of [[40,16],[160,120],[1600,200],[300,1800]])
  test(`continuous strokes stay finite and bounded on ${width}x${height} prints`,()=>{
    const field=createPrintField();
    for(let i=0;i<90;i++) {
      field.stroke(width*(.5+.35*Math.sin(i*.2)),height*.5,width,height,i/60);
      field.advance((i+1)/60);
      for(let j=0;j<field.data.length;j+=2) {
        const distance=Math.hypot(field.data[j]*width,field.data[j+1]*height);
        assert.ok(Number.isFinite(distance) && distance<=Math.min(24,Math.min(width,height)*.12)+1e-5);
      }
    }
    field.advance(6);assert.equal(field.active,false);
  });

test('ending a gesture preserves its wave and clearing discards both displacement and momentum',()=>{
  const field=createPrintField();field.stroke(200,150,400,300,0);field.advance(.2);
  const before=field.data.slice();field.endStroke();assert.deepEqual(field.data,before);
  assert.equal(field.active,true);
  field.clear();field.advance(1);
  assert.equal(field.active,false);assert.ok(field.data.every(value=>value===0));
  field.stroke(NaN,0,400,300,1);field.stroke(0,0,0,300,1);
  assert.equal(field.active,false);
  field.stroke(200,150,400,300,1);field.advance(1.1);
  assert.ok(field.data.some(value=>value!==0));
});
