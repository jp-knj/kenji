/** Reflected light changes opacity and radius without moving the point geometry. */
export function createProfileWaterReflection() {
  // Reuse the sample for all points; never allocate inside the frame loop.
  const result = {alpha: 1, radius: 1};
  return {
    sample(y, time, width, top = 0) {
      const scale = Math.max(.65, Math.min(1.15, width / 680));
      const row = (y - top) / scale;
      const drift = time * .4;
      const crest = Math.pow(.5 + .5 * Math.sin(row * .10 - drift * .61), 12);
      result.alpha = (.80 + .16 * Math.sin(row * .026 - drift * .35)) * (1 - crest * .63);
      result.radius = 1 + crest * .30;
      return result;
    },
  };
}
