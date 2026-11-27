/** Shared hover and ripple lighting, without springs or point displacement. */
export function createProfileInteractionField() {
  function sample(x, y, pointer, ripples, time, reach) {
    let light = 0;
    if (pointer) {
      const dx = x - pointer.x, dy = y - pointer.y;
      const distance = Math.hypot(dx, dy);
      const near = Math.max(0, 1 - distance / reach);
      const falloff = near * near * (3 - 2 * near);
      light = falloff * .75;
    }
    for (const ripple of ripples) {
      const age = time - ripple.t;
      if (age < 0 || age > 4.2) continue;
      const dx = x - ripple.x, dy = y - ripple.y, distance = Math.hypot(dx, dy);
      const front = distance - age * 175;
      const spread = 29 + age * 8;
      const envelope = Math.exp(-front * front / (2 * spread * spread)) * Math.exp(-age * .85) * ripple.strength;
      light = Math.max(light, envelope * .65);
    }
    return Math.max(0, Math.min(1, light));
  }
  return { sample };
}
