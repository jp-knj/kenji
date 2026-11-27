import test from 'node:test';
import assert from 'node:assert/strict';
import {createJournalBackdrop} from '../../src/scripts/journal-backdrop.js';

const makeImage = (transform = '') => ({style: {
  transform,
  removeProperty(name) { this[name] = ''; },
}});
const pose = image => {
  const match = image.style.transform.match(/^translate3d\(([-\d.]+)%, ([-\d.]+)%, 0\) scale\(([-\d.]+)\)$/);
  assert.ok(match, 'The image uses a composited transform');
  return match.slice(1).map(Number);
};

test('slow image drift stays inside the overscan across multiple full cycles', () => {
  const image = makeImage(), backdrop = createJournalBackdrop(image);
  const positions = new Set();
  for (let time = 0; time <= 600; time += 1.7) {
    backdrop.render({time, motion: true});
    const [x, y, scale] = pose(image), edge = (scale - 1) * 50;
    assert.ok([x,y,scale].every(Number.isFinite));
    assert.ok(Math.abs(x) < edge && Math.abs(y) < edge, 'The image always covers every clipped edge');
    assert.ok(scale < 1.1, 'Zoom remains subtle');
    positions.add(image.style.transform);
    backdrop.render({time: time + 1 / 30, motion: true});
    const next = pose(image);
    assert.ok(Math.abs(next[0] - x) < .01 && Math.abs(next[1] - y) < .01, 'Adjacent frames do not jump');
  }
  assert.ok(positions.size > 300);
});

test('pause holds the image and reduced motion restores its static presentation', () => {
  const image = makeImage(), backdrop = createJournalBackdrop(image);
  backdrop.render({time: 5, motion: true});
  const paused = image.style.transform, before = pose(image);
  backdrop.render({time: 50, motion: false});
  assert.equal(image.style.transform, paused);
  backdrop.render({time: 5 + 1 / 30, motion: true});
  assert.notEqual(image.style.transform, paused);
  assert.ok(Math.abs(pose(image)[0] - before[0]) < .01, 'Resume continues from the frozen clock');
  backdrop.render({time: 6, motion: true}, true);
  assert.equal(image.style.transform, '');
  backdrop.render({time: 7, motion: true}, true);
  assert.equal(image.style.transform, '');
});

test('missing images need no controller and teardown restores the original inline style', () => {
  assert.equal(createJournalBackdrop(null), null);
  const image = makeImage('scale(1.02)'), backdrop = createJournalBackdrop(image);
  backdrop.render({time: 5, motion: true});
  backdrop.destroy();
  assert.equal(image.style.transform, 'scale(1.02)');
  backdrop.render({time: 10, motion: true});
  assert.equal(image.style.transform, 'scale(1.02)');
});
