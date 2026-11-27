/** A slow current with gesture momentum. Only the edges push back; no home spring. */
export function createHeroTypeDrift() {
  const state = { x: 0, y: 0, vx: 0, vy: 0, kickX: 0, kickY: 0, time: 0, tilt: 0 };
  let limits = { minX: 0, maxX: 0, minY: 0, maxY: 0 };
  let scale = 1;
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

  function pressure(position, low, high) {
    const margin = Math.min(16 * scale, (high - low) * .28);
    if (margin <= 0) return 0;
    const nearLow = 1 - clamp((position - low) / margin, 0, 1);
    const nearHigh = 1 - clamp((high - position) / margin, 0, 1);
    return (nearLow * nearLow - nearHigh * nearHigh) * 7 * scale;
  }

  return {
    state,
    setBounds(next, size = 1) {
      limits = { ...next };
      scale = clamp(size, .45, 1);
      state.x = clamp(state.x, limits.minX, limits.maxX);
      state.y = clamp(state.y, limits.minY, limits.maxY);
    },
    impulse(source, strength, direction) {
      const force = (.6 + .4 * clamp(strength, 0, 1)) * scale;
      state.kickX = clamp(state.kickX + direction * (source === 'scroll' ? 6 : 13) * force, -24 * scale, 24 * scale);
      state.kickY = clamp(state.kickY + (source === 'scroll' ? -direction * 10 : -4) * force, -18 * scale, 18 * scale);
    },
    step(elapsed) {
      const dt = clamp(elapsed, 0, .08);
      state.time += dt;
      const t = state.time;
      const currentX = (1.8 * Math.sin(t * .21 + .7) + .8 * Math.cos(t * .13 + 1.1)) * scale;
      const currentY = (1.15 * Math.cos(t * .17 + .4) + .55 * Math.sin(t * .29 + 2.3)) * scale;
      const ease = 1 - Math.exp(-1.4 * dt);
      state.vx += (currentX + pressure(state.x, limits.minX, limits.maxX) - state.vx) * ease;
      state.vy += (currentY + pressure(state.y, limits.minY, limits.maxY) - state.vy) * ease;
      state.kickX *= Math.exp(-1.8 * dt);
      state.kickY *= Math.exp(-1.8 * dt);
      const x = state.x + (state.vx + state.kickX) * dt;
      const y = state.y + (state.vy + state.kickY) * dt;
      state.x = clamp(x, limits.minX, limits.maxX);
      state.y = clamp(y, limits.minY, limits.maxY);
      if (x !== state.x) state.kickX = 0;
      if (y !== state.y) state.kickY = 0;
      state.tilt = .16 * Math.sin(t * .19) + .07 * Math.sin(t * .37);
      return state;
    },
  };
}
