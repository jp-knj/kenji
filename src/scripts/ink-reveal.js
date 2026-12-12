export const INK_REVEAL_DURATION = 620;

/** A single pass over an already-visible image, started by its first usable paint. */
export function createInkEntrance(enabled) {
  let done = !enabled, eligible = false, started = null;
  const finish = () => { done = true; };
  return {
    observe(visible, ratio = 1) {
      eligible = visible && ratio >= .18;
      if (!visible && started !== null) finish();
    },
    sweep(now) {
      if (done || (!eligible && started === null)) return [1, 0];
      started ??= now;
      const progress = Math.min(1, Math.max(0, now - started) / INK_REVEAL_DURATION);
      if (progress === 1) finish();
      return [progress, done ? 0 : 1];
    },
    get active() { return !done && (eligible || started !== null); },
    settle() { if (started !== null) finish(); },
    finish,
  };
}

/** The same irregular, softly feathered front used by the Journal image swap. */
export const inkRevealGLSL = `
float inkReveal(vec2 uv, float progress) {
  if (progress >= 1.) return 1.;
  if (progress <= 0.) return 0.;
  vec2 cell = floor(uv * vec2(38., 29.));
  float pigment = fract(sin(dot(cell, vec2(127.1,311.7))) * 43758.5453) * .08;
  float front = uv.x * .74 + sin(uv.y * 9. + uv.x * 4.) * .1 + pigment;
  return smoothstep(front - .12, front + .12, progress * 1.35 - .18);
}
`;

/** A top-to-bottom ink band over a complete image, never an opacity mask. */
export const inkSweepGLSL = `${inkRevealGLSL}
float inkSweep(vec2 uv, vec2 sweep) {
  if (sweep.y <= 0.) return 0.;
  float band = inkReveal(uv.yx, sweep.x + .085) - inkReveal(uv.yx, sweep.x - .085);
  return max(0., band) * sin(sweep.x * 3.14159265) * sweep.y;
}
`;
