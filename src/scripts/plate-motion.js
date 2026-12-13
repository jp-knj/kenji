export const PLATE_ROWS = 128;
export const PLATE_DURATION = 600;

export function easePlate(t) {
  return t * t * (3 - 2 * t);
}

// Fixed phases make an interrupted switch retrace exactly the same rows.
export const plateGLSL = `
float plateSeed(float row) {
  return fract(sin(row * 17.31 + 58.47) * 43758.5453) - .5;
}
float plateNoise(float p) {
  return mix(plateSeed(floor(p)), plateSeed(floor(p) + 1.), smoothstep(0., 1., fract(p)));
}
float plateShift(float row, float t, float strength) {
  float offset = .21 * plateNoise(row * .08) + .10 * plateNoise(row * .24 + 17.) + .05 * plateSeed(row + 67.);
  return t + 4. * t * (1. - t) * offset * strength;
}
`;
