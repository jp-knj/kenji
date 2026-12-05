const STEP = 1 / 120;
const RESTORING_FORCE = 28;
const DAMPING = 5.6;

/** A damped water field shared by every print: impulses travel, then settle. */
export function createPrintField(size = 64) {
  const data = new Float32Array(size * size * 2);
  const velocity = new Float32Array(data.length);
  const friction = new Float32Array(size * size);
  for (let row = 0; row < size; row++)
    for (let col = 0; col < size; col++) {
      // Absorb waves at the edges instead of reflecting a rigid frame.
      const edge = Math.min(row, col, size - 1 - row, size - 1 - col) / (size - 1);
      friction[row * size + col] = Math.exp(-(DAMPING + 10 * Math.max(0, 1 - edge / .12)) * STEP);
    }
  let width = 0, height = 0, lastTime = 0, remainder = 0, moving = false, previousStroke = null;

  function clear() {
    data.fill(0);
    velocity.fill(0);
    remainder = 0;
    moving = false;
    previousStroke = null;
  }
  function advance(now) {
    if (!moving || !Number.isFinite(now) || now <= lastTime) return false;
    const elapsed = now - lastTime;
    lastTime = now;
    // A long inactive interval is already still; avoid catching up thousands of steps.
    if (elapsed > 6) { clear(); return true; }
    remainder += elapsed;
    // Bound the wave speed on very small panels so the fixed step stays stable.
    const speed = Math.min(90, Math.min(width, height) / (size - 1) * 50);
    const horizontal = (speed * (size - 1) / width) ** 2;
    const vertical = (speed * (size - 1) / height) ** 2;
    const limit = Math.min(24, Math.min(width, height) * .12);
    let changed = false;
    while (remainder + 1e-9 >= STEP && moving) {
      remainder = Math.max(0, remainder - STEP);
      // Read one complete displacement frame before integrating the next one.
      for (let row = 0; row < size; row++)
        for (let col = 0; col < size; col++) {
          const cell = row * size + col, i = cell * 2;
          const left = col ? i - 2 : i, right = col < size - 1 ? i + 2 : i;
          const up = row ? i - size * 2 : i, down = row < size - 1 ? i + size * 2 : i;
          for (let axis = 0; axis < 2; axis++) {
            const value = data[i + axis];
            const wave = horizontal * (data[left + axis] + data[right + axis] - 2 * value)
              + vertical * (data[up + axis] + data[down + axis] - 2 * value);
            velocity[i + axis] = (velocity[i + axis] + (wave - value * RESTORING_FORCE) * STEP) * friction[cell];
          }
        }
      let maxDisplacement = 0, maxVelocity = 0;
      for (let i = 0; i < data.length; i += 2) {
        data[i] += velocity[i] * STEP;
        data[i + 1] += velocity[i + 1] * STEP;
        const distance = Math.hypot(data[i] * width, data[i + 1] * height);
        if (distance > limit) {
          const scale = limit / distance;
          data[i] *= scale; data[i + 1] *= scale;
          velocity[i] *= scale; velocity[i + 1] *= scale;
        }
        maxDisplacement = Math.max(maxDisplacement, Math.min(distance, limit));
        maxVelocity = Math.max(maxVelocity, Math.hypot(velocity[i] * width, velocity[i + 1] * height));
      }
      changed = true;
      if (maxDisplacement < .025 && maxVelocity < .08) clear();
    }
    return changed;
  }
  return {
    size,
    data,
    get active() { return moving; },
    stroke(x, y, nextWidth, nextHeight, now) {
      if (![x, y, nextWidth, nextHeight, now].every(Number.isFinite) || !(nextWidth > 0 && nextHeight > 0)) return;
      if (nextWidth !== width || nextHeight !== height) clear();
      else advance(now);
      width = nextWidth; height = nextHeight; lastTime = now;
      const radius = Math.min(80, Math.max(28, Math.min(width, height) * .18));
      const continuous = previousStroke && now - previousStroke.time >= 0 && now - previousStroke.time < .16;
      const drag = value => Math.max(-radius * .5, Math.min(radius * .5, value));
      const dragX = continuous ? drag(x - previousStroke.x) : 0;
      const dragY = continuous ? drag(y - previousStroke.y) : 0;
      for (let row = 0; row < size; row++)
        for (let col = 0; col < size; col++) {
          const i = (row * size + col) * 2;
          const dx = col / (size - 1) * width - x, dy = row / (size - 1) * height - y;
          const force = Math.exp(-(dx * dx + dy * dy) / (radius * radius));
          // Touch adds momentum, never a displacement that waits before returning.
          velocity[i] += (dx / radius * 80 + dragX * 3.5) * force / width;
          velocity[i + 1] += (dy / radius * 80 + dragY * 3.5) * force / height;
          const speed = Math.hypot(velocity[i] * width, velocity[i + 1] * height);
          if (speed > 160) { velocity[i] *= 160 / speed; velocity[i + 1] *= 160 / speed; }
        }
      previousStroke = {x, y, time: now};
      moving = true;
    },
    endStroke() { previousStroke = null; },
    advance,
    clear,
  };
}
