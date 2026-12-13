import { bandGLSL } from './logo-hover-shaders.js';
import { createProgram } from './webgl-resources.js';
import { PLATE_ROWS, plateGLSL } from './plate-motion.js';

// Each row carries both artworks side by side. Moving the geometry keeps
// the two edges in contact even when adjacent rows travel different distances.
const vertex = `#version 300 es
precision highp float;
uniform float u_mix;
out vec2 v_art, v_screen;

${plateGLSL}
void main() {
  float row = float(gl_InstanceID);
  v_art = vec2(float(gl_VertexID & 1) * 2., (row + float(gl_VertexID >> 1)) / ${PLATE_ROWS}.);
  float weight = 4. * u_mix * (1. - u_mix);
  float shift = plateShift(row, u_mix, 1.);
  vec2 pos = vec2(2. * (v_art.x - shift) - 1., 1. - 2. * v_art.y);
  // The centre comes forward slightly. Both ends of the arc stay on the frame.
  pos *= 1. + .055 * weight * (1. - pos.y * pos.y);
  gl_Position = vec4(pos, 0., 1.);
  v_screen = pos * vec2(.5, -.5) + .5;
}
`;

const fragment = `#version 300 es
precision highp float;
in vec2 v_art, v_screen;
uniform sampler2D u_a, u_b;
uniform float u_mix;
uniform vec2 u_size;
out vec4 pixel;
${bandGLSL}
void main() {
  // Keep the contact point in screen coordinates while the artwork passes by.
  vec2 uv = v_art;
  uv.x += bandShift(v_screen, true) * mix(1.1, .68, u_mix);
  float grain = 0.;
  if (u_mix > 0. && u_mix < 1.) {
    grain = (bandHash(floor(gl_FragCoord.xy)) - .5) * 4. * u_mix * (1. - u_mix);
    uv.x += 1.4 * grain / u_size.x;
  }
  bool second = u_mix == 1. || (u_mix > 0. && uv.x >= 1.);
  vec3 art = second ? texture(u_b, uv - vec2(1., 0.)).rgb : texture(u_a, uv).rgb;
  pixel = vec4(art + .04 * grain, 1.);
}
`;

export function createPlatePass(gl) {
  const program = createProgram(gl, vertex, fragment);
  const uniform = name => gl.getUniformLocation(program, 'u_' + name);
  const a = uniform('a'), b = uniform('b'), amount = uniform('mix');
  const size = uniform('size'), time = uniform('time'), pulses = uniform('pulses[0]');
  return {
    draw(first, second, history, progress, width, height, seconds) {
      gl.useProgram(program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, first);
      gl.uniform1i(a, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, second);
      gl.uniform1i(b, 1);
      gl.uniform2f(size, width, height);
      gl.uniform1f(amount, progress);
      gl.uniform1f(time, seconds);
      gl.uniform4fv(pulses, history);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, PLATE_ROWS);
      gl.activeTexture(gl.TEXTURE0);
    },
    destroy() { gl.deleteProgram(program); },
  };
}
