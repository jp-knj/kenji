import test from 'node:test';
import assert from 'node:assert/strict';
import {createAssembly, createFlock, createCityGeometry} from '../../src/scripts/profile-scene-geometry.js';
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
  const flock = createFlock(box, capacity);
  assert.deepEqual(flock.points, createFlock(box, capacity).points);
  assert.equal(flock.points.filter((v,i) => i % 4 === 2 && v > 0).length, 2100);
  for (const data of [assembly, flock.points]) {
    assert.ok(data.every(Number.isFinite));
    for (let i = 0; i < capacity; i++) {
      assert.ok(data[i*4] >= box.x && data[i*4] <= box.x + box.width);
      assert.ok(data[i*4+1] >= box.y && data[i*4+1] <= box.y + box.height);
    }
  }
});

test('three upright birds stay within the field through their wingbeats and pause deterministically', () => {
  for (const width of [272, 342, 600, 840]) {
    const field = {...box, width};
    const flock = createFlock(field, capacity), data = flock.points;
    const paused = new Float32Array(data);
    flock.update(4.5, true);
    for (let bird = 0; bird < 3; bird++) {
      const first = (bird * 700 + 300) * 4, last = (bird + 1) * 700 * 4;
      assert.notDeepEqual(data.slice(first, last), paused.slice(first, last), 'Each pair of wings moves');
    }
    for (let time = 0; time <= 30; time += .125) {
      flock.update(time, true);
      assert.equal(flock.points, data, 'Frames reuse their buffer');
      for (let i = 0; i < 2100; i++) {
        assert.ok(data[i*4] >= field.x && data[i*4] <= field.x + field.width);
        assert.ok(data[i*4+1] >= field.y && data[i*4+1] <= field.y + field.height);
        assert.ok(data[i*4+2] > 0 && data[i*4+2] <= 1);
      }
      let previousBottom = -Infinity;
      for (let bird = 0; bird < 3; bird++) {
        const ys = (first, last) => Array.from({length: last - first}, (_, i) => data[(bird * 700 + first + i) * 4 + 1]);
        assert.ok(Math.max(...ys(190, 240)) < Math.min(...ys(260, 300)), 'Heads stay above tails without inversion');
        const top = Math.min(...ys(0, 700)), bottom = Math.max(...ys(0, 700));
        assert.ok(top > previousBottom, 'The three birds remain individually legible');
        previousBottom = bottom;
      }
    }
    flock.update(100, false); assert.deepEqual(data, paused);
  }
});
