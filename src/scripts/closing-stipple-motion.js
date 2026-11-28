const TAU = Math.PI * 2;

/** Broad, slow water swells; one reusable sample for the whole point field. */
export function createClosingWaterMotion() {
  const result = {x: 0, y: 0, radius: 1};
  return {
    sample(x, y, time, gain) {
      const along = x * .0035 + y * .007;
      const across = x * .005 - y * .006;
      const glint = x * .0018 - y * .014;
      // Subtract the initial phase so enabling motion starts at the SVG pose.
      result.x = ((Math.sin(time * TAU / 26 + along) - Math.sin(along)) * 2.4
        + (Math.sin(time * TAU / 37 - across) + Math.sin(across)) * .8) * gain;
      result.y = ((Math.cos(time * TAU / 31 + across) - Math.cos(across)) * 2.8
        + (Math.sin(time * TAU / 43 + along) - Math.sin(along)) * 1.1) * gain;
      result.radius = 1 + (Math.sin(time * TAU / 29 + glint) - Math.sin(glint)) * .045 * gain;
      return result;
    },
  };
}
