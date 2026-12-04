import test from 'node:test';
import assert from 'node:assert/strict';
import { createLiquidFlow } from '../../src/scripts/liquid-flow.js';
import { drawLiquidStippleStill } from '../../src/scripts/liquid-stipple.js';

test('liquid keeps a pointer wake after release without changing a frozen field', () => {
  const idle = createLiquidFlow(1), touched = createLiquidFlow(1);
  const before = touched.data.slice();
  touched.step(0, 0, { x: .5, y: .5, strength: 1 });
  assert.deepEqual(touched.data, before);
  for (let frame = 0; frame < 30; frame++) {
    idle.step(1 / 30, frame / 30);
    touched.step(1 / 30, frame / 30, { x: .25 + frame * .015, y: .5, strength: 1 });
  }
  assert.notDeepEqual(touched.data, idle.data);
  const released = touched.data.slice();
  for (let frame = 30; frame < 60; frame++) {
    idle.step(1 / 30, frame / 30);
    touched.step(1 / 30, frame / 30);
  }
  assert.notDeepEqual(touched.data, released, 'Motion continues after pointer exit');
  assert.notDeepEqual(touched.data, idle.data, 'The wake persists in the transported pigment');
});

test('portrait and landscape fields remain bounded after a delayed frame', () => {
  for (const aspect of [.48, 2.1]) {
    const flow = createLiquidFlow(aspect), normal = createLiquidFlow(aspect);
    assert.ok(flow.width <= 112 && flow.height <= 112);
    assert.equal(flow.data.length, flow.width * flow.height * 4);
    flow.step(100, 1);
    normal.step(1 / 20, 1);
    assert.deepEqual(flow.data, normal.data, 'A background-tab delay cannot produce a simulation jump');
    for (let i = 0; i < flow.data.length; i += 4) {
      assert.equal(flow.data[i + 3], 255);
      assert.ok(flow.data[i] > 0 && flow.data[i] < 255);
      assert.ok(flow.data[i + 1] > 0 && flow.data[i + 1] < 255);
    }
  }
});

test('static liquid draws opaque pigment for both dark and light source images', () => {
  for (const tone of [0, 255]) {
    let background, circles = 0;
    const context = {
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: image => { background = image.data; },
      beginPath() {}, fill() {},
      arc(x, y, radius) { assert.ok([x, y, radius].every(Number.isFinite)); assert.ok(radius > 0); circles++; },
    };
    drawLiquidStippleStill(context, new Uint8ClampedArray(80 * 60 * 4).fill(tone), 80, 60, 160);
    assert.ok(circles > 100);
    assert.ok(background.every((value, i) => i % 4 !== 3 || value === 255));
  }
});

test('Hero fallback keeps a blue base and visible pigment without WebGL', () => {
  for (const tone of [0, 255]) {
    let background;
    const pigments = [];
    const context = {
      fillStyle: '',
      fillRect() { background = this.fillStyle; },
      beginPath() {},
      fill() { pigments.push(this.fillStyle); },
      arc(x, y, radius) { assert.ok([x, y, radius].every(Number.isFinite)); assert.ok(radius > 0); },
    };
    drawLiquidStippleStill(context, new Uint8ClampedArray(80 * 60 * 4).fill(tone), 80, 60, 160, 'blue-brown');
    assert.equal(background, '#2f57d8');
    assert.ok(pigments.length > 100, 'Both image extremes still have printed dots');
    for (const pigment of pigments) {
      const [r, g, b, alpha] = pigment.match(/[\d.]+/g).map(Number);
      assert.ok(b > g && g > r, 'Pigment remains blue');
      assert.ok(alpha > 0 && alpha < .5, 'Translucent dots preserve the base color');
    }
  }
});
