import test from 'node:test';
import assert from 'node:assert/strict';
import {createWindmill, createFlock, createCityGeometry} from '../../src/scripts/profile-scene-geometry.js';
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
  }
});

test('procedural scenes are deterministic and stay within the shared point buffer', () => {
  const windmill = createWindmill(box, capacity);
  assert.deepEqual(windmill.points, createWindmill(box, capacity).points);
  assert.equal(windmill.points.length, capacity * 4);
  assert.equal(windmill.points.filter((v,i) => i % 4 === 2 && v > 0).length, 5200);
  const flock = createFlock(box, capacity);
  assert.deepEqual(flock.points, createFlock(box, capacity).points);
  assert.equal(flock.points.filter((v,i) => i % 4 === 2 && v > 0).length, 2100);
  for (const data of [windmill.points, flock.points]) {
    assert.ok(data.every(Number.isFinite));
    for (let i = 0; i < capacity; i++) {
      assert.ok(data[i*4] >= box.x && data[i*4] <= box.x + box.width);
      assert.ok(data[i*4+1] >= box.y && data[i*4+1] <= box.y + box.height);
    }
  }
});

test('mill sails and waterwheel turn independently within the field while buildings stay upright', () => {
  for (const [width, height] of [[252,480], [342,480], [600,720], [840,672]]) {
    const field = {...box, width, height};
    const windmill = createWindmill(field, capacity), data = windmill.points;
    const paused = new Float32Array(data);
    windmill.update(6, true);
    for (let blade = 0; blade < 4; blade++) {
      const first = blade * 400 * 4, last = (blade + 1) * 400 * 4;
      assert.ok(data.slice(first, last).some((v, i) => i % 4 < 2 && Math.abs(v - paused[first + i]) > 20), 'Every sail rotates');
    }
    assert.ok(data.slice(1600*4,2600*4).some((v,i) => i%4 < 2 && Math.abs(v-paused[1600*4+i]) > 20), 'The waterwheel turns too');
    // Projected rotation signs stay consistent at phone sizes.
    const center = (data, first, last) => {
      let x = 0, y = 0;
      for (let i = first; i < last; i++) { x += data[i*4]; y += data[i*4+1]; }
      return [x/(last-first),y/(last-first)];
    };
    windmill.update(4, true);
    const turnSign = (point, first, last) => {
      const a = center(paused,first,last), b = center(data,first,last);
      const ax = paused[point*4]-a[0], ay = paused[point*4+1]-a[1];
      const bx = data[point*4]-b[0], by = data[point*4+1]-b[1];
      return ax*by-ay*bx;
    };
    assert.ok(turnSign(0,4840,4940) > 0, 'The sails turn clockwise');
    assert.ok(turnSign(1600,2552,2600) < 0, 'The waterwheel turns separately in the other direction');
    for (let time = 0; time <= 60; time += .25) {
      windmill.update(time, true);
      assert.equal(windmill.points, data, 'Animation reuses the point buffer');
      for (let i = 0; i < 5200; i++) {
        const at = i * 4;
        assert.ok(data[at] >= field.x && data[at] <= field.x + field.width);
        assert.ok(data[at+1] >= field.y && data[at+1] <= field.y + field.height);
        assert.ok(data[at+2] > 0 && data[at+2] <= 1);
        if (i >= 2600) {
          assert.equal(data[at], paused[at], 'The building and shore stay fixed before surface projection');
          assert.equal(data[at+1], paused[at+1]);
          assert.equal(data[at+3], paused[at+3]);
        }
      }
      const roof = [], shore = [];
      for (let i = 3700; i < 3940; i++) roof.push(data[i*4+1]);
      for (let i = 4960; i < 5120; i++) shore.push(data[i*4+1]);
      assert.ok(Math.max(...roof) < Math.min(...shore), 'The roof stays above the canal without inversion');
    }
    windmill.update(100, false); assert.deepEqual(data, paused);
    windmill.update(6, true);
    const resumed = new Float32Array(data);
    windmill.update(100, false); windmill.update(6, true);
    assert.deepEqual(data, resumed, 'The scene follows the shared time deterministically');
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
        if (i % 700 < 300) {
          assert.equal(data[i*4], paused[i*4], 'Bird bodies do not drift horizontally');
          assert.equal(data[i*4+1], paused[i*4+1], 'Bird bodies do not bob vertically');
        }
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
