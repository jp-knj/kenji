import test from 'node:test';
import assert from 'node:assert/strict';
import {createAssembly, createConversation, createCityGeometry} from '../../src/scripts/profile-scene-geometry.js';
import {profileModel} from '../../src/data/profile-model.js';

const box = {x: 36, y: 40, width: 600, height: 720};
const capacity = 6128;

test('the tower uses three quarters of the field with uniform scaling at every size', () => {
  const tower = profileModel.points.filter(p => p[4] === 0);
  const large = createCityGeometry(profileModel.points, box);
  const projected = tower.map(large.point);
  const ys = projected.map(p => p[1]);
  assert.ok(Math.abs(Math.max(...ys) - Math.min(...ys) - box.height * .75) < .001);
  const origin = large.point(tower[0]);
  for (const width of [272, 342, 688, 840, 841, 1200]) {
    const small = createCityGeometry(profileModel.points, {...box, width, height: 480});
    const base = small.point(tower[0]);
    const ratio = (small.point(tower[80])[0] - base[0]) / (large.point(tower[80])[0] - origin[0]);
    for (const p of tower) {
      const a = large.point(p), b = small.point(p);
      assert.ok(Math.abs(b[0] - base[0] - (a[0] - origin[0]) * ratio) < .001);
      assert.ok(Math.abs(b[1] - base[1] - (a[1] - origin[1]) * ratio) < .001);
    }
    assert.ok(small.feet[0][0] < small.feet[1][0] && small.feet[1][0] < small.feet[2][0]);
  }
});

test('procedural scenes are deterministic and keep the existing point budgets', () => {
  const assembly = createAssembly(box, capacity);
  assert.deepEqual(assembly, createAssembly(box, capacity));
  assert.equal(assembly.length, capacity * 4);
  assert.equal(assembly.filter((v,i) => i % 4 === 2 && v > 0).length, 2800);
  const conversation = createConversation(box, capacity);
  assert.deepEqual(conversation.points, createConversation(box, capacity).points);
  assert.equal(conversation.points.filter((v,i) => i % 4 === 2 && v > 0).length, 2100);
  for (const data of [assembly, conversation.points]) {
    assert.ok(data.every(Number.isFinite));
    for (let i = 0; i < capacity; i++) {
      assert.ok(data[i*4] >= box.x && data[i*4] <= box.x + box.width);
      assert.ok(data[i*4+1] >= box.y && data[i*4+1] <= box.y + box.height);
    }
  }
});

test('satellite completes an 18-second orbit, recedes behind the globe, and pauses clearly', () => {
  for (const width of [272, 342, 600, 840]) {
    const field = {...box, width};
    const conversation = createConversation(field, capacity), data = conversation.points;
    const paused = new Float32Array(data);
    conversation.update(4.5, true);
    assert.notDeepEqual(data.slice(1740*4,2100*4), paused.slice(1740*4,2100*4));
    assert.deepEqual(data.slice(0,1740*4), paused.slice(0,1740*4), 'The globe and orbit remain stable');
    conversation.update(13.5, true);
    assert.ok(data.slice(1740*4,2100*4).some((v,i) => i%4===2 && v < .1), 'The satellite recedes behind Earth');
    conversation.update(18, true); assert.deepEqual(data, paused);
    for (let time = 0; time <= 18; time += .125) {
      conversation.update(time, true);
      assert.equal(conversation.points, data, 'Frames reuse their buffer');
      for (let i = 1740; i < 2100; i++) {
        assert.ok(data[i*4] >= field.x && data[i*4] <= field.x + field.width);
        assert.ok(data[i*4+1] >= field.y && data[i*4+1] <= field.y + field.height);
        assert.ok(data[i*4+2] > 0 && data[i*4+2] <= 1);
      }
    }
    conversation.update(100, false); assert.deepEqual(data, paused);
    assert.ok(data.slice(1740*4,2100*4).every((v,i) => i%4!==2 || v > .8));
  }
});
