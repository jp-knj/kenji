import test from 'node:test';
import assert from 'node:assert/strict';
import {createProfileWaterReflection} from '../../src/scripts/profile-water-reflection.js';

test('surface bands remain bounded, coherent across a row and allocation-free', () => {
  const water = createProfileWaterReflection(), sample = water.sample(0,0,744);
  for (const width of [252,342,744,1200]) for (const time of [0,1,5,20,60]) {
    let dark = 1, light = 0;
    for (let y = 0; y < 1200; y += 2) {
      const p = water.sample(y,time,width,0);
      assert.equal(p,sample);
      assert.ok(Math.abs(p.x) <= 16.201);
      assert.ok(p.alpha >= .236 && p.alpha <= .96);
      assert.ok(p.radius >= 1 && p.radius <= 1.3);
      dark = Math.min(dark,p.alpha); light = Math.max(light,p.alpha);
      const before = {...p};
      assert.deepEqual(water.sample(y+800,time,width,800),before, 'Scrolling or stacking does not change the surface');
    }
    assert.ok(light-dark > .5, 'Visible light bands break up the reflected image');
  }
});

test('the surface evolves with the shared time and has a deterministic still pose', () => {
  const water = createProfileWaterReflection();
  const paused = {...water.sample(280,0,744,80)};
  assert.notDeepEqual(water.sample(280,5,744,80),paused);
  assert.deepEqual(water.sample(280,0,744,80),paused);
});
