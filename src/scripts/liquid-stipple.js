import { defaultInkPalette, mixInk } from './ink-palette.js';

/** Refracting liquid with pigment suspended at two depths. */
export const liquidStippleGLSL = `
  vec2 liquidCoordinate(vec2 uv, float depth) {
    float aspect = u_size.x / u_size.y;
    vec2 p = (uv - .5) * vec2(aspect, 1.);
    float t = u_time;
    vec2 q = p;
    q += vec2(sin(p.y * 3.8 + sin(p.x * 2.4 + t * .16) - t * .28),
      cos(p.x * 3.3 + sin(p.y * 2.7 - t * .17) + t * .23)) * (.12 + depth * .055);
    q += (vec2(noise(p * 3.1 + t * .07), noise(p * 3.1 + 9.7 - t * .06)) - .5) * .14;
    vec2 advected = (flowSample(uv).rg - vec2(128. / 255.)) * .36;
    return uv + (q - p) / vec2(aspect, 1.) + advected * (.80 + depth * .30);
  }

  float liquidBody(vec2 uv) {
    vec2 p = (uv - .5) * vec2(u_size.x / u_size.y, 1.);
    float t = u_time;
    float n = noise(p * 2.3 + vec2(t * .055, -t * .04));
    float fold = sin(p.x * 4.3 + p.y * 2.5 + n * 5.5 - t * .20);
    return clamp(.22 + fold * .28 + flowSample(uv).b * .58, 0., 1.);
  }

  vec4 submergedPigment(vec2 uv, float depth, float spacing, float seed, float body) {
    vec2 position = liquidCoordinate(uv, depth) * u_size;
    vec2 grid = position / spacing + vec2(seed * 5.3, seed * 8.7);
    vec2 cell = floor(grid);
    vec2 jitter = (vec2(hash(cell + seed), hash(cell + seed + 71.3)) - .5) * .82;
    vec2 delta = fract(grid) - .5 - jitter;
    vec2 sampleUV = ((cell + .5 + jitter - vec2(seed * 5.3, seed * 8.7)) * spacing) / u_size;
    float light = clamp(luma(photograph(sampleUV)) * .6 + body * .57, 0., 1.);
    float radius = .055 + light * .15 + hash(cell + 19.7 + seed) * .075;
    float soft = mix(.035, .11, depth);
    float distanceToDot = length(delta);
    #ifdef HAS_DERIVATIVES
      // Invert the local flow Jacobian: pigment stays round while its center is advected.
      vec2 dx = dFdx(grid), dy = dFdy(grid);
      float determinant = dx.x * dy.y - dx.y * dy.x;
      vec2 screenDelta = vec2(dy.y * delta.x - dy.x * delta.y, dx.x * delta.y - dx.y * delta.x);
      distanceToDot = length(screenDelta) / max(abs(determinant) * spacing * u_dpr, .0001);
    #endif
    float shape = 1. - smoothstep(radius - soft, radius + soft, distanceToDot);
    float halo = (1. - smoothstep(radius, radius + .15, distanceToDot)) * depth * .16;
    float amount = max(shape, halo) * mix(.91, .44, depth);
    amount *= .65 + .35 * hash(cell + seed + 42.);
    amount *= smoothstep(.10, .19, light + hash(cell + seed + 67.) * .30);
    vec3 pigment = mix(DEEP_BLUE * .4, mix(BLUE, PAPER, .48), smoothstep(.10, .62, light));
    pigment = mix(pigment, PAPER, smoothstep(.55, .88, light) * .95);
    pigment = mix(pigment, BLUE * .55, depth * .22);
    return vec4(pigment, amount);
  }

  vec3 liquidStipple(vec2 uv) {
    vec2 refracted = liquidCoordinate(uv, .4);
    float body = liquidBody(refracted);
    float photo = luma(photograph(refracted));
    float tone = clamp(body * .86 + photo * .14, 0., 1.);
    vec3 medium = mix(DEEP_BLUE, BLUE, smoothstep(.06, .56, tone));
    medium = mix(medium, mix(BLUE, PAPER, .30), smoothstep(.54, .95, tone) * .68);

    vec4 deep = submergedPigment(uv, .9, 9.2, 3.7, body);
    vec4 nearPigment = submergedPigment(uv, .15, 5.8, 17.3, body);
    float presence = .38 + smoothstep(.12, .65, uv.y) * .62;
    vec3 color = mix(medium, deep.rgb, deep.a * presence);
    color = mix(color, nearPigment.rgb, nearPigment.a * presence);

    // Broad illuminated folds travel across the fluid; narrow crests catch light above the pigment.
    float crest = 1. - smoothstep(.0, .065, abs(body - .68));
    float sheen = pow(clamp(body, 0., 1.), 6.);
    color += mix(BLUE, PAPER, .38) * (crest * .10 + sheen * .14);
    float grain = hash(floor(uv * u_size * 1.45)) - .5;
    color += grain * .052;
    float upper = 1. - smoothstep(.08, .43, uv.y);
    color = mix(color, BLUE * .71, upper * .22);
    return clamp(color, 0., 1.);
  }
`;

/** One material coordinate binds color, stipple and weave to the same soft sheet. */
export const clothMaterialGLSL = `
  float clothFold(vec2 uv) {
    vec2 p = vec2(uv.x * u_size.x / u_size.y, uv.y);
    float broad = sin(p.x * 7.4 + p.y * 1.7 + sin(p.y * 3.6) * .45);
    float counter = sin(p.x * 3.1 - p.y * 2.2 + 1.3);
    return broad * .72 + counter * .28;
  }

  float clothPatch(vec2 uv) {
    vec2 p = vec2(uv.x * u_size.x / u_size.y, uv.y);
    return clamp(.48 + sin(p.x * 3.8 + sin(p.y * 4.1)) * .26
      + cos(p.y * 7.1 - p.x * 1.7) * .22, 0., 1.);
  }

  float clothDots(vec2 materialUV, float spacing, float seed, float density) {
    vec2 grid = materialUV * u_size / spacing + vec2(seed, seed * .73);
    vec2 cell = floor(grid);
    vec2 jitter = (vec2(hash(cell + seed), hash(cell + seed + 71.3)) - .5) * .66;
    vec2 delta = fract(grid) - .5 - jitter;
    float selected = step(hash(cell + seed + 29.), density);
    float radius = .075 + density * .18 + hash(cell + seed + 19.) * .075;
    float distanceToDot = length(delta * vec2(1., 1.07));
    float edge = .045;
    #ifdef HAS_DERIVATIVES
      // Antialias only: the dot stretches and compresses with its supporting sheet.
      edge = max(.018, fwidth(distanceToDot) * .68);
    #endif
    return (1. - smoothstep(radius - edge, radius + edge, distanceToDot)) * selected;
  }

  float clothTooth(vec2 materialUV) {
    vec2 pixels = materialUV * u_size;
    float grain = hash(floor(pixels * 1.25)) - .5;
    float warp = sin(pixels.x * 1.31 + sin(pixels.y * .018) * .24);
    float weft = sin(pixels.y * 1.31);
    return grain * .020 + warp * weft * .008;
  }

  vec3 clothSurface(vec2 materialUV, float bend, vec3 blue, vec3 navy, vec3 paper) {
    float fold = clothFold(materialUV);
    float shadow = smoothstep(.15, .95, -fold);
    vec3 color = mix(blue, navy, shadow * .42);
    color = mix(color, paper, smoothstep(.20, .98, fold) * .085);
    float materialPatch = clothPatch(materialUV);
    float density = mix(.16, .91, smoothstep(.14, .90, materialPatch));
    float dots = clothDots(materialUV, 3.9, 17.3, density);
    float flecks = clothDots(materialUV, 7.7, 3.7, density * .68);
    vec3 pigment = mix(navy, paper, smoothstep(-.45, .7, fold + materialPatch * .34));
    float presence = .24 + smoothstep(.08, .60, materialUV.y) * .76;
    color = mix(color, pigment, dots * presence * (.28 + materialPatch * .35));
    color = mix(color, paper, flecks * presence * .18);
    color += clothTooth(materialUV);
    color = mix(color, navy, max(-bend, 0.) * .16);
    color = mix(color, paper, max(bend, 0.) * .08);
    return clamp(color, 0., 1.);
  }

  vec3 clothPaper(vec2 materialUV, float bend, vec3 base, vec3 ink, float strength) {
    float fold = clothFold(materialUV);
    float materialPatch = clothPatch(materialUV);
    vec3 color = mix(base, ink, (.006 + max(-fold, 0.) * .015) * strength);
    float dots = clothDots(materialUV, 5.7, 17.3, .06 + materialPatch * .28);
    color = mix(color, ink, dots * .085 * strength);
    color += clothTooth(materialUV) * .30;
    color = mix(color, ink, abs(bend) * .014 * strength);
    return clamp(color, 0., 1.);
  }
`;

const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash = seed => {
  let value = Math.imul(seed ^ (seed >>> 16), 0x21f0aaad);
  value = Math.imul(value ^ (value >>> 15), 0x735a2d97);
  return ((value ^ (value >>> 15)) >>> 0) / 4294967296;
};

/** Resting cloth for browsers without WebGL; one opaque, deterministic print. */
export function drawLiquidStippleStill(context, _source, width, height, cssWidth, theme = 'blue', palette = defaultInkPalette) {
  if (!width || !height || !cssWidth) return;
  const output = context.createImageData(width, height);
  const scale = width / cssWidth;
  const cssHeight = height / scale;
  const aspect = width / height;
  const foldAt = (u, v) => Math.sin(u * aspect * 7.4 + v * 1.7 + Math.sin(v * 3.6) * .45) * .72
    + Math.sin(u * aspect * 3.1 - v * 2.2 + 1.3) * .28;
  const patchAt = (u, v) => clamp(.48 + Math.sin(u * aspect * 3.8 + Math.sin(v * 4.1)) * .26
    + Math.cos(v * 7.1 - u * aspect * 1.7) * .22);
  const paperTheme = theme === 'paper' || theme === 'gray';
  const base = theme === 'gray' ? palette.coolPaper : palette.paper;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const u = x / width, v = y / height, fold = foldAt(u, v), i = (y * width + x) * 4;
    const shadow = smooth(.15, .95, -fold) * .42;
    const crest = smooth(.20, .98, fold) * .085;
    const px = u * cssWidth, py = v * cssHeight;
    const grain = (hash(Math.floor(px * 1.25) ^ Math.imul(Math.floor(py * 1.25), 73856093)) - .5) * 5.1;
    const weave = Math.sin(px * 1.31 + Math.sin(py * .018) * .24) * Math.sin(py * 1.31) * 2.04;
    for (let channel = 0; channel < 3; channel++) {
      const darkened = palette.blue[channel] + (palette.navy[channel] - palette.blue[channel]) * shadow;
      const colored = darkened + (palette.paper[channel] - darkened) * crest;
      const paper = base[channel] + (palette.navy[channel] - base[channel]) * (.006 + Math.max(-fold, 0) * .015);
      output.data[i + channel] = (paperTheme ? paper : colored) + (grain + weave) * (paperTheme ? .30 : 1);
    }
    output.data[i + 3] = 255;
  }
  context.putImageData(output, 0, 0);
  const layers = paperTheme ? [{ spacing: 5.7, seed: 173, fleck: false }]
    : [{ spacing: 3.9, seed: 173, fleck: false }, { spacing: 7.7, seed: 37, fleck: true }];
  for (const layer of layers) {
    const spacing = layer.spacing * scale;
    for (let y = 0, row = 0; y < height; y += spacing, row++) for (let x = 0, col = 0; x < width; x += spacing, col++) {
      const seed = Math.imul(col, 19349663) ^ Math.imul(row, 73856093) ^ layer.seed;
      const px = x + spacing * (.17 + hash(seed) * .66);
      const py = y + spacing * (.17 + hash(seed + 71) * .66);
      const u = px / width, v = py / height, patch = patchAt(u, v), fold = foldAt(u, v);
      const density = paperTheme ? .06 + patch * .28
        : (.16 + smooth(.14, .9, patch) * .75) * (layer.fleck ? .68 : 1);
      if (hash(seed + 29) > density) continue;
      const radius = spacing * (.075 + density * .18 + hash(seed + 19) * .075);
      const rgb = paperTheme ? palette.navy : layer.fleck ? palette.paper
        : mixInk(palette.navy, palette.paper, smooth(-.45, .7, fold + patch * .34));
      const presence = .24 + smooth(.08, .60, v) * .76;
      const alpha = paperTheme ? .085 : presence * (layer.fleck ? .18 : .28 + patch * .35);
      context.fillStyle = `rgba(${rgb.map(Math.round).join(',')},${alpha})`;
      context.beginPath(); context.arc(px, py, radius, 0, Math.PI * 2); context.fill();
    }
  }
}
