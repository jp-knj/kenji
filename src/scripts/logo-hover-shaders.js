import { LOGO_HOVER } from '../data/motion.js';

export const logoVertex = `#version 300 es
out vec2 v_uv;
void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
  v_uv = vec2(corner.x, 1.0 - corner.y);
}
`;

// The motion preview's horizontal displacement, without its grain/color treatment.
export const logoFragment = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_mark;
uniform vec2 u_size;
uniform float u_time;
uniform vec4 u_pulses[${LOGO_HOVER.history}];
out vec4 pixel;
float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
void main() {
  float count = clamp(floor(u_size.y / ${LOGO_HOVER.bandHeight.toFixed(1)}), ${LOGO_HOVER.minBands.toFixed(1)}, ${LOGO_HOVER.maxBands.toFixed(1)});
  float row = floor(v_uv.y * count);
  float rowSeed = hash(vec2(row, 72.6));
  float shift = 0.0;
  for (int i = 0; i < ${LOGO_HOVER.history}; i++) {
    vec4 pulse = u_pulses[i];
    float age = u_time - pulse.z;
    if (pulse.w <= 0.0 || age < 0.0 || age >= ${(LOGO_HOVER.duration / 1000).toFixed(3)}) continue;
    vec2 delta = (v_uv - pulse.xy) * vec2(1.15, 0.58);
    float radius = 0.23 + 0.25 * age;
    float proximity = 1.0 - smoothstep(radius * 0.12, radius, length(delta));
    float strength = pulse.w * proximity * smoothstep(0.0, 0.035, age)
      * (1.0 - smoothstep(0.04, ${(LOGO_HOVER.duration / 1000).toFixed(3)}, age));
    float band = (rowSeed - 0.5) * 1.6 + 0.4 * sin(row * 1.4 + age * 19.0);
    shift += 0.16 * band * strength;
  }
  vec2 uv = v_uv + vec2(clamp(shift, -0.22, 0.22), 0.0);
  vec4 mark = texture(u_mark, clamp(uv, vec2(0.0), vec2(1.0)));
  mark.a *= step(0.0, uv.x) * step(uv.x, 1.0);
  pixel = mark;
}
`;
