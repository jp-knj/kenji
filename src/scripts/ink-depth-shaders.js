/**
 * Flat ink-density study adapted from Propagande's Codrops Ink Shader.
 * https://github.com/propagande-studio/Codrops-Ink-Shader
 * Copyright (c) 2009 - 2026 Codrops. MIT; see /third-party-licenses.txt.
 *
 * This GLSL port keeps the Voronoi / ink-mask / grain depth stage, without the
 * later hatching stage. A small analytic prefilter replaces its render-target
 * blur. Palette mapping and local pointer pigment are Yohaku adaptations.
 * Holding uTime fixed produces the same stable print on every render.
 */
// Low-frequency density is evaluated on the renderer's 32 x 32 plane.
// Only the stationary pixel grain, pointer deposit and palette run per pixel.
const hashGLSL = `
    float hash31(vec3 p) {
      p = fract(p * .1031);
      p += dot(p, p.yzx + 33.33);
      return fract((p.x + p.y) * p.z);
    }
`;
const densityGLSL = `
    vec3 gradient(vec3 p) {
      vec3 g = vec3(hash31(p), hash31(p + 19.17), hash31(p + 71.43)) * 2. - 1.;
      return g * inversesqrt(max(dot(g, g), .05));
    }
    // Smooth, slowly evolving tonal masks; no time enters the fine grain.
    float coherentNoise(vec3 p) {
      vec3 i = floor(p), f = fract(p);
      vec3 w = f * f * f * (f * (f * 6. - 15.) + 10.);
      float a = dot(gradient(i), f);
      float b = dot(gradient(i + vec3(1.,0.,0.)), f - vec3(1.,0.,0.));
      float c = dot(gradient(i + vec3(0.,1.,0.)), f - vec3(0.,1.,0.));
      float d = dot(gradient(i + vec3(1.,1.,0.)), f - vec3(1.,1.,0.));
      float e = dot(gradient(i + vec3(0.,0.,1.)), f - vec3(0.,0.,1.));
      float f1 = dot(gradient(i + vec3(1.,0.,1.)), f - vec3(1.,0.,1.));
      float g = dot(gradient(i + vec3(0.,1.,1.)), f - vec3(0.,1.,1.));
      float h = dot(gradient(i + vec3(1.,1.,1.)), f - vec3(1.,1.,1.));
      return mix(mix(mix(a,b,w.x),mix(c,d,w.x),w.y),
                 mix(mix(e,f1,w.x),mix(g,h,w.x),w.y),w.z) * 1.65;
    }
    vec2 seed(int i) {
      float phase = uVariant * .37;
      if (i == 0) return vec2(1.2, .4);
      if (i == 1) return vec2(.6, 1.3);
      if (i == 2) return vec2(.1, -.1);
      if (i == 3) return vec2(.8 + .3 * sin(uTime * .2 + phase),
                              .25 + .05 * sin(uTime * .1 + phase));
      if (i == 4) return vec2(.7 + .3 * sin(uTime * .2 + .6 + phase),
                              1.9 + .1 * sin(uTime * .05));
      if (i == 5) return vec2(-.05, 3.2);
      return vec2(1.2, 3.4);
    }
    // f2-f1 gives a continuous band along the boundary between large cells.
    float voronoi(vec2 p) {
      float first = 100., second = 100.;
      for (int i = 0; i < 7; i++) {
        float distanceToSeed = distance(p, seed(i));
        if (distanceToSeed < first) {
          second = first;
          first = distanceToSeed;
        } else if (distanceToSeed < second) {
          second = distanceToSeed;
        }
      }
      return smoothstep(0., .35, second - first);
    }
    float softVoronoi(vec2 p) {
      // Five weighted samples soften the ink boundary in a single pass.
      vec2 radius = vec2(.018);
      return voronoi(p) * .4
        + (voronoi(p + vec2(radius.x,0.)) + voronoi(p - vec2(radius.x,0.))
        +  voronoi(p + vec2(0.,radius.y)) + voronoi(p - vec2(0.,radius.y))) * .15;
    }
`;

export const inkDepthShaders = {
  vertex: `
    precision highp float;
    attribute vec2 a_position;
    varying mediump vec2 vUv;
    varying mediump float vBaseDepth;
    uniform float uTime;
    uniform mediump float uVariant;
    ${hashGLSL}
    ${densityGLSL}
    void main() {
      vUv = a_position * .5 + .5;
      vec2 st = vec2(vUv.x, 1. - vUv.y);
      st += vec2(uVariant * .035, uVariant * .018);
      // Warp only this procedural density field. Nothing displaces the SVG,
      // photograph, page geometry or text placed over the canvas.
      vec2 organic = vec2(coherentNoise(vec3(st * 2., uTime * .1)),
                          coherentNoise(vec3(st * 2. + 17.3, uTime * .1 + 4.7)));
      float blurred = softVoronoi(st + organic * .15);
      float level = smoothstep(.19, .8, blurred * .7 + .1);
      float inkMask = clamp((coherentNoise(vec3(st * 1.8, uTime * .06 + 2.3)) + .6) / 2.6, 0., 1.);
      vBaseDepth = clamp(level + inkMask * 1.1, 0., .85);
      gl_Position = vec4(a_position, 0., 1.);
    }
  `,
  fragment: `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
      precision highp float;
    #else
      precision mediump float;
    #endif
    varying mediump vec2 vUv;
    varying mediump float vBaseDepth;
    uniform vec2 uResolution;
    uniform vec2 uSize;
    uniform vec2 uPointer;
    uniform float uPressure;
    uniform vec3 uPaper;
    uniform vec3 uInk;
    uniform vec3 uAccent;
    uniform mediump float uVariant;
    uniform float uStrength;
    ${hashGLSL}
    void main() {
      // Device-pixel grain remains attached to the print: it never flickers.
      vec2 pixel = floor(clamp(gl_FragCoord.xy, vec2(0.), max(uResolution, vec2(1.)) - 1.));
      float grain = hash31(vec3(mod(pixel, 4096.), 3.71 + uVariant));
      float depth = vBaseDepth - grain * .5;

      // Interaction deposits a little pigment; it does not pull the surface.
      vec2 toPointer = (vUv - uPointer) * vec2(uSize.x / max(uSize.y,1.), 1.);
      float localPigment = exp(-dot(toPointer, toPointer) * 38.);
      depth -= localPigment * clamp(uPressure,0.,1.) * .16;

      vec3 denseInk = mix(uAccent, uInk, smoothstep(-.10, .27, depth));
      vec3 printColor = mix(denseInk, uPaper, smoothstep(.18, .85, depth));
      gl_FragColor = vec4(mix(uPaper, printColor, clamp(uStrength,0.,1.)), 1.);
    }
  `,
};
