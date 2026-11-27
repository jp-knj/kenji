/** A shared, bounded interaction field for both profile renderers. */
export function createProfileInteractionField(count) {
  const state = new Float32Array(count * 4);
  const result = { x: 0, y: 0, light: 0 };
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

  function sample(index, x, y, kind, flex, dt, pointer, ripples, time, reach) {
    let tx = 0, ty = 0, light = 0;
    const rigid = kind === 0 || kind === 4;
    const mobility = rigid ? 0 : kind === 1 || kind === 5 ? .24 + flex * .34 : kind === 7 ? .72 : 1;
    if (pointer) {
      const dx = x - pointer.x, dy = y - pointer.y;
      const distance = Math.hypot(dx, dy);
      const near = Math.max(0, 1 - distance / reach);
      const falloff = near * near * (3 - 2 * near);
      if (falloff > 0) {
        const unit = 1 / Math.max(distance, 1);
        const speed = Math.min(1, Math.hypot(pointer.vx, pointer.vy) / 850);
        const push = (24 + speed * 19) * falloff;
        tx += (dx * unit * push + clamp(pointer.vx / 850, -1, 1) * 15 * falloff) * mobility;
        ty += (dy * unit * push + clamp(pointer.vy / 850, -1, 1) * 15 * falloff) * mobility;
        light = falloff * .75;
      }
    }
    for (const ripple of ripples) {
      const age = time - ripple.t;
      if (age < 0 || age > 4.2) continue;
      const dx = x - ripple.x, dy = y - ripple.y, distance = Math.hypot(dx, dy);
      const front = distance - age * 175;
      const spread = 29 + age * 8;
      const envelope = Math.exp(-front * front / (2 * spread * spread)) * Math.exp(-age * .85) * ripple.strength;
      const packet = Math.sin(front / 16) * envelope * 15 * mobility;
      const unit = 1 / Math.max(distance, 1);
      tx += dx * unit * packet; ty += dy * unit * packet;
      light = Math.max(light, envelope * .65);
    }
    const at = index * 4;
    if (rigid) {
      state[at] = state[at + 1] = state[at + 2] = state[at + 3] = 0;
    } else if (dt > 0) {
      // Damped spring, using short steps so slower devices keep the same feel.
      const steps = Math.max(1, Math.ceil(dt / (1 / 60))), step = dt / steps;
      const damping = Math.exp(-9.5 * step);
      let ox = state[at], oy = state[at + 1], vx = state[at + 2], vy = state[at + 3];
      for (let j = 0; j < steps; j++) {
        vx = (vx + (tx - ox) * 72 * step) * damping;
        vy = (vy + (ty - oy) * 72 * step) * damping;
        ox += vx * step; oy += vy * step;
      }
      const limit = kind === 1 || kind === 5 ? 18 : kind === 7 ? 38 : 54;
      const length = Math.hypot(ox, oy);
      if (length > limit) { ox *= limit / length; oy *= limit / length; vx *= .5; vy *= .5; }
      state[at] = ox; state[at + 1] = oy; state[at + 2] = vx; state[at + 3] = vy;
    }
    result.x = state[at]; result.y = state[at + 1]; result.light = clamp(light, 0, 1);
    return result;
  }
  return { sample, reset() { state.fill(0); } };
}
