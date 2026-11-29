import test from 'node:test';
import assert from 'node:assert/strict';
import {createPhotoCells, photoCrop, photoObjectPosition, samplePhotoCell, createPhotoParticleField, galleryFlowSpeed, PHOTO_PARTICLE_SPREAD} from '../../src/scripts/photo-particle-field.js';

test('optional focal points have identical defaults and bounds for HTML and the GPU crop', () => {
  for (const value of [undefined, null, NaN, Infinity]) assert.equal(photoObjectPosition(value), .5);
  assert.equal(photoObjectPosition(-1), 0); assert.equal(photoObjectPosition(2), 1);
  assert.equal(photoObjectPosition(.73), .73);
  assert.deepEqual(photoCrop(1600, 900, 320, 400, NaN, Infinity), photoCrop(1600, 900, 320, 400));
  assert.deepEqual(photoCrop(1600, 900, 320, 400, 2), {sx: 880, sy: 0, sw: 720, sh: 900});
});

test('photo cells tile the exact cover crop without gaps or DPR-dependent randomness', () => {
  assert.deepEqual(photoCrop(1024, 1280, 320, 400), {sx: 0, sy: 0, sw: 1024, sh: 1280});
  assert.deepEqual(photoCrop(1600, 900, 320, 400), {sx: 440, sy: 0, sw: 720, sh: 900});
  for (const [w, h] of [[224, 280], [243.2, 304], [313.6, 392]]) {
    const cells = createPhotoCells(w, h, 2);
    assert.ok(cells.length > 5000 && cells.length <= 9000);
    assert.deepEqual(cells, createPhotoCells(w, h, 2));
    assert.ok(Math.abs(cells.reduce((sum, c) => sum + c.width * c.height, 0) - w * h) < .00001);
    assert.equal(cells[0].x - cells[0].width / 2, 0);
    assert.ok(Math.abs(cells.at(-1).x + cells.at(-1).width / 2 - w) < 1e-10);
    assert.ok(Math.abs(cells.at(-1).y + cells.at(-1).height / 2 - h) < 1e-10);
  }
});

test('particle colors retain exact image regions and use linear light for small highlights', () => {
  const pixels = new Uint8ClampedArray(6 * 6 * 4);
  for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) pixels.set(x < 3 ? [20, 80, 140, 255] : [240, 200, 160, 255], (y * 6 + x) * 4);
  const cell = {u: .25, v: .5, width: 2, height: 2, photoWidth: 6, photoHeight: 6};
  assert.deepEqual(samplePhotoCell(pixels, 6, 6, cell), {color: 'rgb(20,80,140)', alpha: 1});
  assert.deepEqual(samplePhotoCell(pixels, 6, 6, {...cell, u: .75}), {color: 'rgb(240,200,160)', alpha: 1});
  const boundary = samplePhotoCell(pixels, 6, 6, {...cell, u: .5, width: 6});
  assert.ok(Number(boundary.color.match(/\d+/)[0]) > 160, 'Linear averaging preserves highlight energy');
});

test('the center stays photographic and the same source cell becomes a departing particle', () => {
  const field = createPhotoParticleField(), cells = createPhotoCells(320, 400);
  const c = cells[Math.floor(cells.length / 2)];
  const center = {...field.sample(c, 500, 50, 1320, 500, 320, 3)};
  assert.equal(center.transfer, 0); assert.equal(center.alpha, 1);
  assert.equal(center.form, 0); assert.equal(center.colorBlend, 0);
  assert.equal(center.halfWidth, c.width / 2); assert.equal(center.halfHeight, c.height / 2);
  assert.equal(center.x, 500 + c.x); assert.equal(center.y, 50 + c.y);
  const edge = {...field.sample(c, 100, 50, 1320, 500, 320, 3)};
  assert.ok(edge.transfer > .1 && edge.transfer < 1);
  assert.ok(edge.alpha > 0 && edge.x < 100 + c.x);
  assert.ok(edge.radius < center.radius);
  field.sample(c, -100, 50, 1320, 500, 320, 30);
  assert.deepEqual(field.sample(c, 100, 50, 1320, 500, 320, 3), edge, 'Reverse dragging reconstructs the same mapping');
});

test('cell transfer is continuous and deterministic through both photo boundaries', () => {
  const field = createPhotoParticleField(), cells = createPhotoCells(320, 400);
  for (const c of cells.filter((_, i) => i % 751 === 0)) {
    let before;
    for (let left = -330; left < 1330; left += .5) {
      const pose = {...field.sample(c, left, 50, 1320, 500, 320, 4)};
      assert.ok(Object.values(pose).every(Number.isFinite));
      assert.ok(pose.transfer >= 0 && pose.transfer <= 1 && pose.alpha >= 0 && pose.alpha <= 1);
      if (before) {
        assert.ok(Math.hypot(pose.x - before.x, pose.y - before.y) < 2 * PHOTO_PARTICLE_SPREAD);
        assert.ok(Math.abs(pose.transfer - before.transfer) < .02);
      }
      before = pose;
    }
  }
  assert.equal(galleryFlowSpeed(1320), 26 * .8 * .6);
  assert.equal(galleryFlowSpeed(390), 18 * .8 * .6);
});

test('photo cells round in place before detaching, retaining texture and opacity during formation', () => {
  const field = createPhotoParticleField();
  for (const [width, height, w, h] of [[1320, 600, 313.6, 392], [366, 420, 243.2, 304]]) {
    const cells = createPhotoCells(w, h, 2), c = cells[Math.floor(cells.length / 2)];
    const top = (height - h) / 2;
    const seen = {intact: 0, forming: 0, texturedGrain: 0, averaged: 0};
    for (let left = width / 2; left > -w; left -= .25) {
      const p = field.sample(c, left, top, width, height, w, 4);
      assert.ok(p.halfWidth <= c.width / 2 && p.halfHeight <= c.height / 2);
      assert.ok(p.cornerRadius <= p.radius);
      if (p.transfer === 0) {
        seen.intact++; assert.equal(p.alpha, 1); assert.equal(p.colorBlend, 0);
        assert.equal(p.halfWidth * 2, c.width); assert.equal(p.halfHeight * 2, c.height);
      }
      if (p.transfer > .08 && p.transfer <= .58) {
        seen.forming++;
        assert.equal(p.x, left + c.x); assert.equal(p.y, top + c.y);
        assert.equal(p.release, 0); assert.equal(p.colorBlend, 0); assert.equal(p.alpha, 1);
      }
      if (p.transfer >= .62 && p.transfer <= .72) {
        seen.texturedGrain++;
        assert.equal(p.form, 1); assert.equal(p.colorBlend, 0); assert.ok(p.release > 0);
        assert.equal(p.halfWidth, p.halfHeight); assert.equal(p.cornerRadius, p.radius);
      }
      if (p.transfer > .72) { seen.averaged++; assert.ok(p.colorBlend > 0); }
    }
    assert.ok(Object.values(seen).every(n => n > 0), JSON.stringify(seen));
  }
});
