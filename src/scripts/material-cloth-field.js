/** The largest local material displacement, measured in normalized UV units. */
export const CLOTH_DISPLACEMENT_SCALE = .04;

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
const NEUTRAL = 128;

/**
 * A pinned, damped textile. Neighbor springs pass a local pull across the sheet;
 * a restoring spring brings every cell back to its own material coordinate.
 * RG encodes UV displacement around 128; B encodes signed strain around 128.
 * The caller owns its clock and visibility policy. This module never schedules.
 */
export function createClothField(aspect = 1) {
  aspect = clamp(finite(aspect, 1), .2, 5);
  const width = Math.max(16, Math.round(64 * Math.min(1, aspect)));
  const height = Math.max(16, Math.round(64 / Math.max(1, aspect)));
  const count = width * height;
  const x = new Float32Array(count), y = new Float32Array(count);
  const vx = new Float32Array(count), vy = new Float32Array(count);
  const nextVX = new Float32Array(count), nextVY = new Float32Array(count);
  const folds = new Float32Array(count);
  const data = new Uint8Array(count * 4);
  const scaleX = Math.max(1, aspect), scaleY = Math.max(1, 1 / aspect);
  let previousPointer = null, settled = true, currentEnergy = 0;

  function reset() {
    for (const field of [x, y, vx, vy, nextVX, nextVY, folds]) field.fill(0);
    for (let i = 0; i < count; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = NEUTRAL;
      data[i * 4 + 3] = 255;
    }
    previousPointer = null;
    settled = true;
    currentEnergy = 0;
  }

  function encode() {
    for (let row = 0; row < height; row++) for (let col = 0; col < width; col++) {
      const i = row * width + col;
      // Signed compression/extension shades folds without transporting pigment.
      folds[i] = row && col && row < height - 1 && col < width - 1
        ? clamp((x[i + 1] - x[i - 1]) * (width - 1)
          + (y[i + width] - y[i - width]) * (height - 1), -1, 1) : 0;
      data[i * 4] = clamp(Math.round(NEUTRAL + x[i] / (CLOTH_DISPLACEMENT_SCALE * 2) * 255), 0, 255);
      data[i * 4 + 1] = clamp(Math.round(NEUTRAL + y[i] / (CLOTH_DISPLACEMENT_SCALE * 2) * 255), 0, 255);
      data[i * 4 + 2] = clamp(Math.round(NEUTRAL + folds[i] * 127), 0, 255);
      data[i * 4 + 3] = 255;
    }
  }

  function step(delta, _time, pointer = {}) {
    const dt = clamp(finite(delta), 0, .05);
    if (!dt) return;
    const strength = clamp(finite(pointer.strength), 0, 1.6);
    const active = strength > .001;
    const px = clamp(finite(pointer.x, .5), 0, 1);
    const py = clamp(finite(pointer.y, .5), 0, 1);
    const dragX = active && previousPointer ? clamp((px - previousPointer.x) / dt, -1, 1) : 0;
    const dragY = active && previousPointer ? clamp((py - previousPointer.y) / dt, -1, 1) : 0;
    previousPointer = active ? { x: px, y: py } : null;
    if (!active && settled) return;

    // Fixed-size substeps keep stiff neighbor springs stable after a delayed frame.
    const steps = Math.ceil(dt * 120), h = dt / steps;
    const damping = Math.exp(-7.5 * h);
    const radius = .15, radiusSquared = radius * radius;
    for (let iteration = 0; iteration < steps; iteration++) {
      for (let row = 1; row < height - 1; row++) for (let col = 1; col < width - 1; col++) {
        const i = row * width + col, u = col / (width - 1), v = row / (height - 1);
        const lapX = x[i - 1] + x[i + 1] + x[i - width] + x[i + width] - 4 * x[i];
        const lapY = y[i - 1] + y[i + 1] + y[i - width] + y[i + width] - 4 * y[i];
        let ax = lapX * 190 - x[i] * 26, ay = lapY * 190 - y[i] * 26;
        if (active) {
          const rx = (u - px) * scaleX, ry = (v - py) * scaleY;
          const distanceSquared = rx * rx + ry * ry;
          if (distanceSquared < radiusSquared) {
            const influence = (1 - distanceSquared / radiusSquared) ** 2 * strength;
            // A still pointer makes a shallow dent; motion adds a bounded pull.
            const targetX = dragX * .022 - (u - px) * .065;
            const targetY = .014 + dragY * .022 - (v - py) * .065;
            ax += (targetX - x[i]) * 95 * influence;
            ay += (targetY - y[i]) * 95 * influence;
          }
        }
        nextVX[i] = clamp((vx[i] + ax * h) * damping, -.25, .25);
        nextVY[i] = clamp((vy[i] + ay * h) * damping, -.25, .25);
      }
      for (let row = 1; row < height - 1; row++) for (let col = 1; col < width - 1; col++) {
        const i = row * width + col;
        vx[i] = nextVX[i]; vy[i] = nextVY[i];
        x[i] = clamp(x[i] + vx[i] * h, -CLOTH_DISPLACEMENT_SCALE, CLOTH_DISPLACEMENT_SCALE);
        y[i] = clamp(y[i] + vy[i] * h, -CLOTH_DISPLACEMENT_SCALE, CLOTH_DISPLACEMENT_SCALE);
        if (Math.abs(x[i]) === CLOTH_DISPLACEMENT_SCALE) vx[i] = 0;
        if (Math.abs(y[i]) === CLOTH_DISPLACEMENT_SCALE) vy[i] = 0;
      }
    }

    let maximumOffset = 0, maximumVelocity = 0;
    for (let i = 0; i < count; i++) {
      maximumOffset = Math.max(maximumOffset, Math.abs(x[i]), Math.abs(y[i]));
      maximumVelocity = Math.max(maximumVelocity, Math.abs(vx[i]), Math.abs(vy[i]));
    }
    currentEnergy = maximumOffset + maximumVelocity * .1;
    if (!active && maximumOffset < .000025 && maximumVelocity < .00008) {
      reset();
      return;
    }
    settled = false;
    encode();
  }

  function sample(u, v) {
    const sx = clamp(finite(u, .5), 0, 1) * (width - 1);
    const sy = clamp(finite(v, .5), 0, 1) * (height - 1);
    const col = Math.min(width - 2, Math.floor(sx)), row = Math.min(height - 2, Math.floor(sy));
    const fx = sx - col, fy = sy - row, i = row * width + col;
    const bilinear = field => (field[i] * (1 - fx) + field[i + 1] * fx) * (1 - fy)
      + (field[i + width] * (1 - fx) + field[i + width + 1] * fx) * fy;
    return { x: bilinear(x), y: bilinear(y), fold: bilinear(folds) };
  }

  reset();
  return { width, height, data, step, sample, reset,
    resetPointer() { previousPointer = null; },
    isSettled() { return settled; },
    energy() { return currentEnergy; },
  };
}
