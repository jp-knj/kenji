import test from 'node:test';
import assert from 'node:assert/strict';
import { createClothField, CLOTH_DISPLACEMENT_SCALE } from '../../src/scripts/material-cloth-field.js';

const tick = (field, count, pointer) => {
  for (let frame = 0; frame < count; frame++) field.step(1 / 60, frame / 60, pointer);
};

test('an untouched material stays exactly at rest, including a zero-duration pointer input', () => {
  const field = createClothField(1.6), initial = field.data.slice();
  tick(field, 120);
  field.step(0, 10, { x: .4, y: .3, strength: 1 });
  assert.deepEqual(field.data, initial);
  assert.deepEqual(field.sample(.4, .3), { x: 0, y: 0, fold: 0 });
  assert.ok(field.isSettled());
  assert.equal(field.energy(), 0);
  for (let i = 0; i < initial.length; i += 4) {
    assert.deepEqual([...initial.slice(i, i + 4)], [128, 128, 128, 255]);
  }
});

test('a local pull propagates to neighboring material with delay while edges stay pinned', () => {
  const field = createClothField(1);
  field.step(1 / 120, 0, { x: .5, y: .5, strength: 1 });
  const earlyNear = field.sample(.5, .5).y;
  const earlyFar = field.sample(.68, .5).y;
  assert.ok(earlyNear > 0);
  assert.equal(earlyFar, 0, 'The pointer does not directly move material outside its local radius');
  tick(field, 30, { x: .5, y: .5, strength: 1 });
  assert.ok(field.sample(.68, .5).y > earlyFar, 'Neighbor springs carry the pull outward');
  assert.ok(field.sample(.5, .5).y > field.sample(.68, .5).y);
  for (const point of [[0, .5], [1, .5], [.5, 0], [.5, 1]]) {
    assert.deepEqual(field.sample(...point), { x: 0, y: 0, fold: 0 });
  }
});

test('release leaves a short settling tail and eventually returns to the exact rest texture', () => {
  const field = createClothField(1), rest = field.data.slice();
  tick(field, 30, { x: .5, y: .5, strength: 1 });
  const held = field.data.slice(), heldEnergy = field.energy();
  field.resetPointer();
  field.step(1 / 60, 1);
  assert.equal(field.isSettled(), false);
  assert.notDeepEqual(field.data, held, 'The released material continues settling');
  tick(field, 360);
  assert.ok(heldEnergy > 0);
  assert.equal(field.energy(), 0);
  assert.ok(field.isSettled());
  assert.deepEqual(field.data, rest);
});

test('drag direction affects the local pull and reset removes all residual motion', () => {
  const left = createClothField(1), right = createClothField(1);
  left.step(1 / 60, 0, { x: .55, y: .5, strength: 1 });
  right.step(1 / 60, 0, { x: .45, y: .5, strength: 1 });
  left.step(1 / 60, 1 / 60, { x: .5, y: .5, strength: 1 });
  right.step(1 / 60, 1 / 60, { x: .5, y: .5, strength: 1 });
  assert.ok(left.sample(.5, .5).x < 0);
  assert.ok(right.sample(.5, .5).x > 0);
  right.reset();
  assert.deepEqual(right.sample(.5, .5), { x: 0, y: 0, fold: 0 });
  assert.ok(right.isSettled());
});

test('portrait and landscape fields stay bounded through abrupt input and delayed frames', () => {
  for (const aspect of [.3, 1, 3.5]) {
    const field = createClothField(aspect), delayed = createClothField(aspect);
    const pointer = { x: .4, y: .4, strength: 1 };
    field.step(.05, 1, pointer);
    delayed.step(100, 1, pointer);
    assert.deepEqual(field.data, delayed.data, 'Elapsed time is clamped before subdivision');
    assert.ok(field.width <= 64 && field.height <= 64);
    for (let frame = 0; frame < 120; frame++) {
      field.step(1 / 30, frame / 30, { x: frame % 2 ? .2 : .8, y: .5, strength: 10 });
    }
    for (let row = 0; row <= 20; row++) for (let col = 0; col <= 20; col++) {
      const point = field.sample(col / 20, row / 20);
      assert.ok(Math.abs(point.x) <= CLOTH_DISPLACEMENT_SCALE + 1e-8);
      assert.ok(Math.abs(point.y) <= CLOTH_DISPLACEMENT_SCALE + 1e-8);
      assert.ok(Number.isFinite(point.fold) && Math.abs(point.fold) <= 1);
    }
    for (let i = 3; i < field.data.length; i += 4) assert.equal(field.data[i], 255);
  }
});

test('resetPointer clears drag history without discarding the current deformation', () => {
  const field = createClothField(1);
  tick(field, 20, { x: .4, y: .5, strength: 1 });
  const before = field.data.slice();
  field.resetPointer();
  assert.deepEqual(field.data, before);
  assert.ok(!field.isSettled());
  field.reset();
  field.step(Number.NaN, 0, { x: Infinity, y: -Infinity, strength: 1 });
  assert.ok(field.isSettled(), 'Invalid elapsed time cannot corrupt the material');
});
