/** Bounded print displacement. Hold for 600ms, then recover over 1800ms. */
export function createPrintField(size = 64) {
  const data = new Float32Array(size * size * 2);
  let lastInput = -Infinity,
    lastRecovery = 1;
  return {
    size,
    data,
    get active() {
      return lastRecovery < 1;
    },
    stroke(x, y, width, height, now) {
      if (!(width > 0 && height > 0)) return;
      const radius = Math.min(100, Math.max(48, Math.min(width, height) * 0.2));
      for (let row = 0; row < size; row++)
        for (let col = 0; col < size; col++) {
          const i = (row * size + col) * 2;
          const dx = (col / (size - 1) + data[i]) * width - x;
          const dy = (row / (size - 1) + data[i + 1]) * height - y;
          const distance = Math.hypot(dx, dy),
            force = Math.exp((-distance * distance) / (radius * radius));
          const divisor = Math.max(1, distance);
          data[i] += (((dx * 7 - dy * 3.5) / divisor) * force) / width;
          data[i + 1] += (((dy * 7 + dx * 3.5) / divisor) * force) / height;
          const length = Math.hypot(data[i] * width, data[i + 1] * height);
          const limit = Math.min(width, height) * 0.12;
          if (length > limit) {
            data[i] *= limit / length;
            data[i + 1] *= limit / length;
          }
        }
      lastInput = now;
      lastRecovery = 0;
    },
    advance(now) {
      const progress = Math.min(1, Math.max(0, (now - lastInput - 0.6) / 1.8));
      if (progress <= lastRecovery) return false;
      const ratio = ((1 - progress) / (1 - lastRecovery)) ** 3;
      for (let i = 0; i < data.length; i++) data[i] *= ratio;
      lastRecovery = progress;
      return true;
    },
    clear() {
      data.fill(0);
      lastInput = -Infinity;
      lastRecovery = 1;
    },
  };
}
