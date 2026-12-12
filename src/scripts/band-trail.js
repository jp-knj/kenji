import { LOGO_HOVER } from '../data/motion.js';

/** One short pointer history per surface. Callers supply a monotonic clock in ms. */
export function createBandTrail() {
  const history = new Float32Array(LOGO_HOVER.history * 4);
  let next = 0, last = -Infinity;
  return {
    history,
    active(now) { return now - last < LOGO_HOVER.duration; },
    clear() { history.fill(0); next = 0; last = -Infinity; },
    sample(event, box, now = event.timeStamp) {
      if (!box.width || !box.height) return false;
      const x = (event.clientX - box.left) / box.width;
      const y = (event.clientY - box.top) / box.height;
      if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) return false;
      const down = event.type === 'pointerdown';
      if (!down && now - last < LOGO_HOVER.sampleInterval) return false;
      history.set([x, y, now / 1000, down ? LOGO_HOVER.tapStrength : LOGO_HOVER.hoverStrength], next * 4);
      next = (next + 1) % LOGO_HOVER.history;
      last = now;
      return true;
    },
  };
}
