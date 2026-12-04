import { liquidStippleGLSL } from './liquid-stipple.js';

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
      uniform vec3 u_pointer;
      uniform float u_clothBend;
      #define u_size u_region.zw
      const vec3 BLUE = vec3(.184314, .341176, .847059);
      const vec3 PAPER = vec3(.964706, .952941, .917647);
      const vec3 COOL_PAPER = vec3(.890196, .901961, .913725);
      const vec3 VERMILION = vec3(.941176, .321569, .168627);
      const vec3 DEEP_BLUE = vec3(.080, .164, .392);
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
      ${liquidStippleGLSL}
      float clothHeight(vec2 p, vec2 cursor) {
        float phase = p.x * 9.2 + p.y * 1.4 + sin(p.y * 2.6 - u_time * .5) * .8 - u_time * .8;
        float folds = sin(phase) * .055 + sin(p.x * 18.4 - p.y * 2.1 + u_time * .55) * .010;
        float scrollFold = sin(p.y * 4.8 + p.x * 2.0 - u_time * 1.7) * u_clothBend * .035;
        vec2 delta = p - cursor;
        float pull = exp(-dot(delta, delta) * 8.0) * u_pointer.z * .12;
        return folds + scrollFold + pull;
      }
      vec3 paperLiquid(vec2 uv, vec3 base, vec3 shade, vec3 ink, float pigmentBoost) {
        vec2 refracted = liquidCoordinate(uv, .45);
        float body = liquidBody(refracted);
        float fold = smoothstep(.16, .83, body);
        // Broad translucent washes keep the paper and text contrast intact.
        float wash = (.08 + fold * .31) * u_strength;
        vec3 color = mix(base, shade, wash);
        vec4 deep = submergedPigment(uv, .9, 10.8, 3.7, body);
        vec4 nearPigment = submergedPigment(uv, .15, 6.2, 17.3, body);
        color = mix(color, shade, deep.a * .24 * u_strength * pigmentBoost);
        color = mix(color, ink, nearPigment.a * .30 * u_strength * pigmentBoost);
        float crest = 1. - smoothstep(0., .075, abs(body - .68));
        color = mix(color, base, crest * .36);
        color += (hash(floor(uv * u_size * 1.45)) - .5) * .025;
        return clamp(color, 0., 1.);
      }
      vec3 heroCloth(vec2 uv) {
        vec2 aspect = vec2(u_size.x / u_size.y, 1.);
        vec2 p = (uv - .5) * aspect;
        vec2 cursor = ((u_pointer.xy * u_view - u_region.xy) / u_size - .5) * aspect;
        // Keep the Hero's gentle response while sharing the Footer's printed surface.
        float bend = clothHeight(p, cursor);
        vec2 surface = uv + vec2(bend * .02, bend * .04) / aspect;
        return paperLiquid(surface, BLUE, mix(BLUE, PAPER, .18), mix(BLUE, PAPER, .52), 1.95);
      }
      void main() {
        vec2 pixel = vec2(v_uv.x, 1. - v_uv.y) * u_view;
        vec2 uv = (pixel - u_region.xy) / u_size;
        vec3 color;
        if (u_theme < .5) color = mix(BLUE * .88, liquidStipple(uv), u_strength);
        else if (u_theme < 1.5) color = paperLiquid(uv, PAPER, vec3(.69, .58, .41), vec3(.39, .31, .22), 1.);
        else if (u_theme < 2.5) color = paperLiquid(uv, COOL_PAPER, vec3(.72, .78, .86), vec3(.58, .67, .82), 1.);
        else if (u_theme < 3.5) color = heroCloth(uv);
        // Match --footer-paper: the Hero accent with a light paper tint.
        // Brighter pigment makes the dots distinct while preserving dark-text contrast.
        else color = paperLiquid(uv, mix(VERMILION, PAPER, .18), vec3(.99, .51, .36), vec3(1., .72, .50), 2.05);
        ${webgl2 ? 'outColor' : 'gl_FragColor'} = vec4(color, 1.);
      }
    `,
  };
}
