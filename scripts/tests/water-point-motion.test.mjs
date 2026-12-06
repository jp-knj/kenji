import test from 'node:test';
import assert from 'node:assert/strict';
import * as motion from '../../src/scripts/water-point-motion.js';

test('ripple wavefronts travel outwards, fade away and stay bounded even when they overlap', () => {
  const ripple = motion.createWaterRippleMotion(); ripple.add(0, 0, 0, 1.15);
  let previousPeak = null;
  for (const time of [.25, .75, 1.25]) {
    ripple.advance(time);
    let peak = 0, peakDistance = 0;
    for (let distance = 1; distance <= 400; distance++) {
      const displacement = Math.abs(ripple.sample(distance, 0).x);
      if (displacement > peak) { peak = displacement; peakDistance = distance; }
    }
    assert.ok(peak > 1, 'The ring remains visible as it expands');
    if (previousPeak !== null) assert.ok(peakDistance > previousPeak + 30, 'The crest advances between samples');
    previousPeak = peakDistance;
  }
  for (let i = 0; i < 10; i++) ripple.add(0, 0, 0, 1.6);
  assert.equal(ripple.size, 5);
  for (let time = 0; time < 4.8; time += .04) {
    ripple.advance(time);
    for (let distance = 0; distance <= 500; distance += 13) {
      const sample = ripple.sample(distance, 100);
      assert.ok(Math.hypot(sample.x, sample.y) <= 6.16);
      assert.ok(sample.radius > .94 && sample.radius < 1.06);
      const seam = ripple.sample(distance, 100, 0);
      assert.ok(seam.x === 0 && seam.y === 0 && seam.radius === 1);
    }
  }
  ripple.advance(5);
  assert.equal(ripple.size, 0);
  assert.deepEqual(ripple.sample(100, 100), {x: 0, y: 0, radius: 1});
});
