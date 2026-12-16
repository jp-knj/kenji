import { bandGLSL } from './logo-hover-shaders.js';
import { PLATE_ROWS, plateGLSL } from './plate-motion.js';
import { inkSweepGLSL } from './ink-reveal.js';
import { HERO_ENTRANCE } from '../data/motion.js';

/** Point pigment from the shared-print reference (version 9). */
export const printVertex = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D u_source;
uniform sampler2D u_previous;
uniform float u_mix;
uniform float u_swapDirection;
uniform vec2 u_sweep;
uniform highp sampler2D u_field;
uniform bool u_water;
uniform vec2 u_size;
uniform ivec2 u_grid;
uniform float u_dpr;
uniform float u_mode;
uniform bool u_screen;
uniform float u_intro;
uniform float u_heroRows;
uniform vec4 u_artBox;
uniform vec3 u_ink;
uniform vec3 u_shadow;
out vec4 v_color;
out float v_seed;
out float v_size;

${inkSweepGLSL}
${bandGLSL}
${plateGLSL}

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453);
}

vec2 retainedOffset(vec2 uv) {
  ivec2 maximum = textureSize(u_field, 0) - 1;
  vec2 cell = clamp(uv, 0., 1.) * vec2(maximum);
  ivec2 low = ivec2(floor(cell));
  ivec2 high = min(low + 1, maximum);
  vec2 fraction = fract(cell);
  vec2 top = mix(texelFetch(u_field, low, 0).rg,
    texelFetch(u_field, ivec2(high.x, low.y), 0).rg, fraction.x);
  vec2 bottom = mix(texelFetch(u_field, ivec2(low.x, high.y), 0).rg,
    texelFetch(u_field, high, 0).rg, fraction.x);
  return mix(top, bottom, fraction.y) * u_size;
}

void main() {
  ivec2 cell = ivec2(gl_VertexID % u_grid.x, gl_VertexID / u_grid.x);
  vec2 spacing = u_size / vec2(u_grid);
  vec2 seedCell = vec2(cell);
  float seed = hash(seedCell);
  vec2 base = (seedCell + .5 + vec2(seed - .5, hash(seedCell + 19.) - .5) * (u_screen ? .27 : .38)) * spacing;
  vec2 uv = clamp(base / u_size, vec2(.001), vec2(.999));
  float sweep = inkSweep(uv, u_sweep);
  vec2 sampleUV = clamp(uv + vec2(3., -7.) * sweep / u_size, .001, .999);
  float shift = u_time >= 0. ? bandShift(uv, true) * .8 : 0.;
  sampleUV.x += shift;
  vec4 source;
  if (u_screen && u_mix < 1.) {
    // Move the photos under the stationary point grid. Reversing also
    // inverts the row offset because the texture slots have traded places.
    float row = floor(uv.y * ${PLATE_ROWS}.);
    float dir = u_swapDirection;
    sampleUV.x += dir * plateShift(row, u_mix, .32 * dir);
    bool entering = dir > 0. ? sampleUV.x >= 1. : sampleUV.x < 0.;
    source = entering ? texture(u_source, sampleUV - vec2(dir, 0.)) : texture(u_previous, sampleUV);
  } else if (u_mix < 1.) {
    vec2 revealUV = u_swapDirection == 0. ? uv
      : vec2(u_swapDirection > 0. ? uv.y : 1. - uv.y, uv.x);
    float coverage = inkReveal(revealUV, u_mix);
    source = mix(texture(u_previous, sampleUV), texture(u_source, sampleUV), coverage);
  } else source = texture(u_source, sampleUV);
  float luminance = dot(source.rgb, vec3(.2126,.7152,.0722));
  float grain = .85 + hash(seedCell + 37.) * .3;
  float density;
  if (u_mode < -.5) {
    density = .96;
    v_color = source;
  } else if (u_mode > 3.5) {
    // Footer paper shares the photographs' grid, grain edges and water displacement.
    // Translucent pigment keeps native text readable above the decorative field.
    density = .18 + hash(seedCell + 81.) * .32;
    v_color = vec4(u_ink, .35);
  } else if (u_mode > 2.5) {
    density = .12;
    v_color = vec4(u_shadow, source.a < .01 && seed > .97 ? .22 : 0.);
  } else if (u_mode > 1.5) {
    // Native text contributes its own color and alpha. Empty space remains
    // transparent, including around counters and between Japanese glyphs.
    density = .92;
    v_color = source;
  } else if (u_screen) {
    // A tighter screen holds the dark shapes together. Let the paper show through
    // the highlights, with just a little more ink in the displaced rows.
    float tone = smoothstep(.04, .93, luminance);
    float pressure = smoothstep(0., 12., abs(shift) * u_size.x);
    grain = mix(1., grain, .48);
    density = mix(1.6, .12, tone) + .16 * pressure;
    vec3 pigment = mix(u_ink, u_shadow, 1. - smoothstep(.02, .54, tone));
    v_color = vec4(pigment, (1. - smoothstep(.52, 1., tone)) * .94);
  } else if (u_mode > .5) {
    // Luminance is expressed through the area of the ink grain, preserving
    // the scene's light even though every mark uses the same blue ink.
    float tone = clamp((luminance - .18) / .65, 0., 1.);
    density = clamp(pow(1. - tone, 1.35) * 1.12, .008, 1.);
    v_color = vec4(mix(u_ink, u_shadow, density * .78), .96);
  } else {
    density = .8;
    v_color = source;
    if (source.a < .05) {
      density = .06 + hash(seedCell + 81.) * .1;
      v_color = vec4(.965,.953,.918, .05 + seed * .055);
    }
  }
  // Re-ink the moving band while retaining the complete image underneath.
  v_color.rgb = mix(v_color.rgb, u_shadow, sweep * .2);
  float diameter = min(spacing.x, spacing.y) * 1.35 * sqrt(density) * grain;
  vec2 displacement = vec2(0.);
  float energy = 0.;
  displacement = u_water ? retainedOffset(uv) : vec2(0.);
  energy = min(length(displacement) / 65., 1.);
  vec2 point = base + displacement;
  if (u_mode >= 0. && u_mode < .5 && u_intro < 1. && source.a > .05) {
    // Follow the native SVG's six columns or three columns and two rows.
    float columns = 6. / u_heroRows;
    float row = clamp(floor((base.y - u_artBox.y) / max(u_artBox.w, 1.) * u_heroRows), 0., u_heroRows - 1.);
    float column = clamp(floor((base.x - u_artBox.x) / max(u_artBox.z, 1.) * columns), 0., columns - 1.);
    float letter = row * columns + column;
    // Colored pieces arrive just after their cream body, like successive ink passes.
    float accent = 1. - step(.8, min(source.r, min(source.g, source.b)));
    float delay = ${HERO_ENTRANCE.delay.toFixed(1)} + letter * ${HERO_ENTRANCE.stagger.toFixed(1)} + accent * ${HERO_ENTRANCE.accentDelay.toFixed(1)};
    float duration = mix(${HERO_ENTRANCE.body.toFixed(1)}, ${HERO_ENTRANCE.pigment.toFixed(1)}, accent);
    float progress = clamp((u_intro * ${HERO_ENTRANCE.duration.toFixed(1)} - delay) / duration, 0., 1.);
    float remaining = pow(1. - progress, 2.4);
    float baseline = u_artBox.y + (row + 1.) * u_artBox.w / u_heroRows;
    float center = u_artBox.x + (column + .5) * u_artBox.z / columns;
    vec2 local = point - vec2(center, baseline);
    float angle = -.035 * remaining;
    local = mat2(cos(angle), sin(angle), -sin(angle), cos(angle)) * local;
    local.y *= 1. - .06 * remaining;
    point = local + vec2(center, baseline + 24. * remaining);
    point += vec2(seed - .5, hash(seedCell + 71.) - .5) * 8. * remaining;
    v_color.a *= smoothstep(0., .24, progress);
  }
  // Grains loosen under the finger without fading the whole photograph away.
  diameter *= 1. - min(energy, 1.) * .16;
  v_size = max(1., diameter * u_dpr);
  v_seed = seed;
  gl_PointSize = v_size;
  gl_Position = vec4(point / u_size * vec2(2.,-2.) + vec2(-1.,1.), 0., 1.);
}
`;
export const printFragment = `#version 300 es
precision highp float;
in vec4 v_color;
in float v_seed;
in float v_size;
out vec4 color;
void main() {
  vec2 p = gl_PointCoord * 2. - 1.;
  float angle = atan(p.y,p.x);
  float radius = .87 + .045 * sin(angle * 3. + v_seed * 30.) + .025 * cos(angle * 5. - v_seed * 17.);
  float edge = length(p) - radius;
  float aa = 1.6 / v_size;
  float coverage = 1. - smoothstep(-aa, aa, edge);
  float alpha = coverage * v_color.a;
  color = vec4(v_color.rgb * alpha, alpha);
}
`;
