import { clothMaterialGLSL } from './liquid-stipple.js';

export function pageLiquidShaders(webgl2, precision = 'highp', derivatives = true) {
  return {
    vertex: `${webgl2 ? '#version 300 es\n' : ''}
      precision highp float;
      ${webgl2 ? 'in' : 'attribute'} vec2 a_position;
      ${webgl2 ? 'out' : 'varying'} ${precision} vec2 v_uv;
      void main() { v_uv = a_position * .5 + .5; gl_Position = vec4(a_position, 0., 1.); }
    `,
    fragment: `${webgl2 ? '#version 300 es\n' : ''}
      ${!webgl2 && derivatives ? '#extension GL_OES_standard_derivatives : enable' : ''}
      ${derivatives ? '#define HAS_DERIVATIVES' : ''}
      precision ${precision} float;
      ${webgl2 ? 'in' : 'varying'} ${precision} vec2 v_uv;
      ${webgl2 ? 'out vec4 outColor;' : ''}
      uniform sampler2D u_image;
      uniform sampler2D u_flow;
      uniform vec2 u_imageSize;
      uniform vec2 u_view;
      uniform vec4 u_region;
      uniform float u_time;
      uniform float u_dpr;
      uniform float u_theme;
      uniform float u_strength;
      #define u_size u_region.zw
      uniform vec3 u_blue;
      uniform vec3 u_paper;
      uniform vec3 u_coolPaper;
      uniform vec3 u_navy;
      uniform vec3 u_orange;
      uniform vec3 u_ochre;
      #define BLUE u_blue
      #define PAPER u_paper
      #define COOL_PAPER u_coolPaper
      #define BROWN u_ochre
      #define DEEP_BLUE u_navy
      float hash(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * .1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }
      float noise(vec2 p) {
        vec2 cell = floor(p), f = fract(p);
        f = f * f * (3. - 2. * f);
        return mix(mix(hash(cell), hash(cell + vec2(1., 0.)), f.x),
          mix(hash(cell + vec2(0., 1.)), hash(cell + vec2(1., 1.)), f.x), f.y);
      }
      float luma(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
      vec3 photograph(vec2 uv) {
        float boxAspect = u_size.x / u_size.y, imageAspect = u_imageSize.x / u_imageSize.y;
        vec2 fit = boxAspect > imageAspect ? vec2(1., imageAspect / boxAspect) : vec2(boxAspect / imageAspect, 1.);
        vec2 source = clamp((uv - .5) * fit + .5, .001, .999);
        return ${webgl2 ? 'texture' : 'texture2D'}(u_image, vec2(source.x, 1. - source.y)).rgb;
      }
      vec3 flowSample(vec2 uv) {
        vec2 screen = (uv * u_size + u_region.xy) / u_view;
        return ${webgl2 ? 'texture' : 'texture2D'}(u_flow, clamp(screen, .001, .999)).rgb;
      }
      ${clothMaterialGLSL}
      vec3 materialAt(vec2 uv) {
        vec3 flow = flowSample(uv);
        bool paper = u_theme > .5 && u_theme < 2.5;
        float response = paper ? .22 : 1.;
        // Flow is encoded in viewport UV; map it into this clipped material region.
        vec2 displacement = (flow.rg - vec2(128. / 255.)) * .08 * u_view / u_size;
        vec2 materialUV = uv - displacement * response;
        float bend = clamp((flow.b - 128. / 255.) * 2., -1., 1.) * response;
        if (paper) return clothPaper(materialUV, bend, u_theme < 1.5 ? PAPER : COOL_PAPER,
          DEEP_BLUE, u_strength);
        vec3 color = clothSurface(materialUV, bend, BLUE, DEEP_BLUE, PAPER);
        return mix(BLUE, color, u_strength);
      }
      void main() {
        vec2 pixel = vec2(v_uv.x, 1. - v_uv.y) * u_view;
        vec2 uv = (pixel - u_region.xy) / u_size;
        vec3 color = materialAt(uv);
        ${webgl2 ? 'outColor' : 'gl_FragColor'} = vec4(color, 1.);
      }
    `,
  };
}

