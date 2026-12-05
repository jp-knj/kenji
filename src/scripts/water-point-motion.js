export const WATER_RIPPLE_LIFETIME = 4.8;
export const WATER_RIPPLE_UNIT = 180;

export function waterRippleAmplitude(age, strength) {
  if (age < 0 || age >= WATER_RIPPLE_LIFETIME) return 0;
  return .25 * strength * Math.exp(-age * .48) * Math.min(1, age / .075)
    * Math.min(1, (WATER_RIPPLE_LIFETIME - age) / .9);
}

/** Distance uses the same material units in Hero's mesh and Footer's points. */
export function waterRipplePacket(distance, age, amplitude) {
  const front = distance - age * 1.12;
  const spread = .23 + age * .055;
  return Math.sin(front * 10.5) * Math.exp(-front * front / (2 * spread * spread)) * amplitude;
}

/** A bounded ripple field driven exclusively by its owner's simulation clock. */
export function createWaterRippleMotion() {
  const ripples = [];
  const result = {x: 0, y: 0, radius: 1};
  return {
    add(x, y, time, strength = 1) {
      if (ripples.length === 5) ripples.shift();
      ripples.push({x, y, born: time, age: 0, amplitude: 0,
        strength: Math.max(.1, Math.min(1.6, strength))});
    },
    advance(time) {
      for (let i = ripples.length - 1; i >= 0; i--) {
        const ripple = ripples[i];
        ripple.age = time - ripple.born;
        if (ripple.age >= WATER_RIPPLE_LIFETIME) { ripples.splice(i, 1); continue; }
        ripple.amplitude = waterRippleAmplitude(ripple.age, ripple.strength);
      }
    },
    sample(x, y, gain = 1) {
      let waveX = 0, waveY = 0, crest = 0;
      for (const ripple of ripples) {
        const dx = x - ripple.x, dy = y - ripple.y;
        const distance = Math.hypot(dx, dy);
        if (distance < .001) continue;
        const packet = waterRipplePacket(distance / WATER_RIPPLE_UNIT, ripple.age, ripple.amplitude);
        waveX += packet * dx / distance;
        waveY += packet * dy / distance;
        crest += packet;
      }
      const magnitude = Math.hypot(waveX, waveY);
      const displacement = magnitude > .00001 ? 6.16 * Math.tanh(magnitude / .28) / magnitude * gain : 0;
      result.x = waveX * displacement;
      result.y = waveY * displacement;
      result.radius = 1 + Math.max(-.28, Math.min(.28, crest)) * .18 * gain;
      return result;
    },
    clear() { ripples.length = 0; },
    get size() { return ripples.length; },
  };
}

/** Per-point bobbing rides above the broad swell without sharing its phase. */
export function createPointFloatMotion() {
  const result = {x: 0, y: 0, radius: 1};
  return {
    sample(point, time) {
      const {floatPhase: phase, floatSpeed: speed, motionGain: gain} = point;
      if (!gain || !time) {
        result.x = 0; result.y = 0; result.radius = 1;
        return result;
      }
      const along = time * speed;
      const across = time * speed * .79;
      result.x = (Math.sin(along + phase) - Math.sin(phase)) * point.floatX * gain;
      result.y = (Math.cos(across + phase) - Math.cos(phase)) * point.floatY * gain;
      result.radius = 1 + (Math.sin(along * .67 + phase) - Math.sin(phase)) * .025 * gain;
      return result;
    },
  };
}
