import {PHOTO_PARTICLE_SPREAD} from './photo-particle-field.js';

// One textured surface: each cell starts as part of the intact photograph,
// rounds and contracts in place, and only then drifts away. No fading photo overlay.
const common = `
precision highp float;
precision highp int;
uniform vec2 viewport;
uniform vec2 card;
uniform vec2 origin;
uniform ivec2 grid;
uniform vec4 crop;
uniform float time;
uniform highp sampler2D photo;
uniform highp sampler2D seeds;
vec2 cellUV(ivec2 index) { return (vec2(index) + .5) / vec2(grid); }
float edgeWidth() {
  return max(1., min(min(viewport.x < 700. ? 78. : 300., viewport.x * .24), (viewport.x - card.x) * .5));
}
float transferAt(ivec2 index) {
  vec2 uv = cellUV(index);
  float x = origin.x + uv.x * card.x;
  float distanceToEdge = min(x, viewport.x - x);
  float edge = edgeWidth();
  if (distanceToEdge >= edge * 1.1) return 0.;
  float raw = 1. - distanceToEdge / edge;
  float delay = texelFetch(seeds, index, 0).z;
  return smoothstep(.04, .88, raw + sin(uv.y * 7. + uv.x * 2.) * .035 + delay);
}
vec4 project(vec2 point) { return vec4(point / viewport * vec2(2., -2.) + vec2(-1., 1.), 0., 1.); }
vec4 sourceAt(vec2 uv) {
  vec4 pixel = textureLod(photo, crop.xy + clamp(uv, 0., 1.) * crop.zw, 0.);
  return vec4(pixel.a > .000001 ? pixel.rgb / pixel.a : vec3(0.), pixel.a);
}
vec3 linearRGB(vec3 c) { return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(vec3(.04045), c)); }
vec3 encodedRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(vec3(.0031308), c)); }
`;

export const particleVertex = `#version 300 es
${common}
const vec2 corners[4] = vec2[4](vec2(0.,0.),vec2(1.,0.),vec2(0.,1.),vec2(1.,1.));
out vec2 local;
flat out vec2 sourceUV;
flat out vec2 halfSize;
flat out float form;
flat out float fade;
flat out float colorBlend;
flat out vec4 averageColor;
void main() {
  ivec2 index = ivec2(gl_InstanceID % grid.x, gl_InstanceID / grid.x);
  vec2 uv = cellUV(index);
  vec4 seed = texelFetch(seeds, index, 0);
  float transfer = transferAt(index);
  vec2 cellSize = card / vec2(grid);
  vec2 start = origin + uv * card;
  float raw = 1. - min(start.x, viewport.x - start.x) / edgeWidth();
  // Preserve the image's actual texture during the entire in-place transition.
  form = smoothstep(.08, .62, transfer);
  float release = pow(smoothstep(.58, 1., transfer), 2.);
  colorBlend = smoothstep(.72, 1., transfer);
  float direction = start.x < viewport.x * .5 ? -1. : 1.;
  vec2 point = start + release * ${PHOTO_PARTICLE_SPREAD.toFixed(1)} * vec2(
    direction * (min(156., edgeWidth() * .64) * seed.y + sin(time * .43 + seed.x) * 2.2),
    sin(uv.y * 9. + time * .32) * min(46., max(12., origin.y * .85)) * seed.y + sin(time * .37 + seed.x) * 3.
  );
  // Opacity is independent of rounding: pixels become grains, rather than ghosting out.
  fade = (1. - smoothstep(.82, 1.18, raw))
    * smoothstep(-2., 12., point.x) * (1. - smoothstep(viewport.x - 12., viewport.x + 2., point.x))
    * smoothstep(0., 10., point.y) * (1. - smoothstep(viewport.y - 10., viewport.y, point.y));
  sourceUV = uv;
  float dotRadius = min(cellSize.x, cellSize.y) * .27 * seed.w;
  halfSize = mix(cellSize * .5, vec2(dotRadius), form);
  local = (corners[gl_VertexID] * 2. - 1.) * (halfSize + form);
  // Shared integer cell boundaries prevent subpixel cracks in the intact photograph.
  vec2 vertex = form == 0. ? origin + (vec2(index) + corners[gl_VertexID]) * cellSize : point + local;
  gl_Position = project(vertex);
  averageColor = vec4(0.);
  if (fade <= .002) { gl_Position = vec4(2.,2.,0.,1.); return; }
  if (colorBlend > 0.) {
    vec3 sum = vec3(0.); float alpha = 0.;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec4 pixel = sourceAt(uv + vec2(float(x), float(y)) * .28 / vec2(grid));
      sum += linearRGB(pixel.rgb) * pixel.a; alpha += pixel.a;
    }
    averageColor = vec4(sum / 9., alpha / 9.); // premultiplied linear light
  }
}
`;
export const particleFragment = `#version 300 es
${common}
in vec2 local;
flat in vec2 sourceUV;
flat in vec2 halfSize;
flat in float form;
flat in float fade;
flat in float colorBlend;
flat in vec4 averageColor;
out vec4 color;
void main() {
  // The texture follows its own cell as that cell shrinks and moves.
  vec2 withinCell = clamp(local / halfSize, -1., 1.) * .5;
  vec4 pixel = sourceAt(sourceUV + withinCell / vec2(grid));
  float coverage = 1.;
  if (form > 0.) {
    float cornerRadius = min(halfSize.x, halfSize.y) * form;
    vec2 q = abs(local) - halfSize + cornerRadius;
    float distanceToShape = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - cornerRadius;
    float aa = max(.001, fwidth(distanceToShape) * .5 * form);
    coverage = 1. - smoothstep(-aa, aa, distanceToShape);
  }
  if (colorBlend > 0.) {
    vec4 linearPixel = vec4(linearRGB(pixel.rgb) * pixel.a, pixel.a);
    vec4 mixed = mix(linearPixel, averageColor, colorBlend);
    pixel = vec4(encodedRGB(mixed.rgb / max(mixed.a, .000001)), mixed.a);
  }
  float alpha = pixel.a * coverage * fade;
  color = vec4(pixel.rgb * alpha, alpha);
}
`;
