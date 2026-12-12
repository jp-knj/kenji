import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorkMix } from '../../src/scripts/work-switch.js';
import { createPlatePass } from '../../src/scripts/plate-pass.js';
import { createBandTrail } from '../../src/scripts/band-trail.js';

test('the work preview eases to the selected artwork in 600ms in either direction', () => {
  for (const initial of [0, 1]) {
    const mix = createWorkMix(initial);
    const target = 1 - initial;
    mix.to(target, 100);
    assert.equal(mix.value(99), initial, 'A queued frame can predate the pointer event');
    assert.equal(mix.value(100), initial);
    assert.equal(mix.value(250), initial * .84375 + target * .15625);
    assert.equal(mix.value(400), .5);
    assert.equal(mix.value(550), initial * .15625 + target * .84375);
    assert.equal(mix.value(700), target);
    assert.equal(mix.value(5000), target);
  }
});

test('reversing retraces the same rows and shortens the return trip', () => {
  const mix = createWorkMix(0);
  mix.to(1, 0);
  const earlier = mix.value(180);
  const before = mix.value(270);
  mix.to(0, 270);
  assert.equal(mix.value(270), before);
  assert.ok(Math.abs(mix.value(360) - earlier) < 1e-9);
  assert.ok(mix.value(539) > 0);
  assert.equal(mix.value(540), 0);
});

test('rapid row changes stay continuous, including two selections in one frame', () => {
  const mix = createWorkMix(0);
  let target = 0;
  for (const now of [0, 0, 12, 58, 72, 72, 96, 100, 132]) {
    const before = mix.value(now);
    target = 1 - target;
    mix.to(target, now);
    assert.equal(mix.value(now), before);
    const after = mix.value(now + 1);
    assert.ok(after >= Math.min(before, target) && after <= Math.max(before, target));
  }
  assert.equal(mix.value(1000), target);
});

test('settling snaps to the latest selection and allows a fresh transition', () => {
  const mix = createWorkMix(1);
  mix.to(0, 10);
  mix.to(1, 135);
  assert.ok(mix.value(156) < 1);
  mix.settle();
  assert.equal(mix.value(156), 1);
  assert.equal(mix.value(800), 1);
  mix.to(0, 820);
  assert.equal(mix.value(1120), .5);
  assert.equal(mix.value(1420), 0);
});

test('the plate pass reuses both textures and the unmodified logo history in a single draw', () => {
  const draws = [], textures = [], uniforms = new Map();
  const capture = (name, value) => uniforms.set(name, value);
  const gl = {
    TEXTURE0:0, TEXTURE1:1, TRIANGLE_STRIP:5,
    createProgram:() => ({}), createShader:() => ({}), shaderSource() {}, compileShader() {},
    getShaderParameter:() => true, attachShader() {}, linkProgram() {}, getProgramParameter:() => true,
    deleteShader() {}, deleteProgram() {}, useProgram() {}, getUniformLocation:(_, name) => name,
    activeTexture() {}, bindTexture:(_, image) => textures.push(image),
    uniform1f:capture, uniform1i:capture, uniform4fv:capture, uniform2f() {},
    drawArraysInstanced:(...args) => draws.push(args),
  };
  const pass = createPlatePass(gl), trail = createBandTrail();
  trail.sample({ type:'pointermove', clientX:40, clientY:60 }, { left:0, top:0, width:400, height:320 }, 25);
  pass.draw('water', 'diagnostics', trail.history, .5, 400, 320, .06);
  assert.deepEqual(textures, ['water', 'diagnostics']);
  assert.equal(uniforms.get('u_pulses[0]'), trail.history);
  assert.equal(uniforms.get('u_time'), .06);
  assert.equal(uniforms.get('u_mix'), .5);
  assert.deepEqual(draws, [[gl.TRIANGLE_STRIP, 0, 4, 128]]);
  pass.destroy();
});
