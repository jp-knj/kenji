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
    vec3 pigment = mix(DEEP_BLUE * .4, vec3(.49, .68, .84), smoothstep(.10, .62, light));
    pigment = mix(pigment, PAPER, smoothstep(.55, .88, light) * .95);
    pigment = mix(pigment, BLUE * .55, depth * .22);
    return vec4(pigment, amount);
  }

  vec3 liquidStipple(vec2 uv) {
    vec2 refracted = liquidCoordinate(uv, .4);
    float body = liquidBody(refracted);
    float photo = luma(photograph(refracted));
    float tone = clamp(body * .86 + photo * .14, 0., 1.);
    vec3 medium = mix(vec3(.075, .14, .34), BLUE, smoothstep(.06, .56, tone));
    medium = mix(medium, vec3(.38, .52, .72), smoothstep(.54, .95, tone) * .68);

    vec4 deep = submergedPigment(uv, .9, 9.2, 3.7, body);
    vec4 nearPigment = submergedPigment(uv, .15, 5.8, 17.3, body);
    float presence = .38 + smoothstep(.12, .65, uv.y) * .62;
    vec3 color = mix(medium, deep.rgb, deep.a * presence);
    color = mix(color, nearPigment.rgb, nearPigment.a * presence);

    // Broad illuminated folds travel across the fluid; narrow crests catch light above the pigment.
    float crest = 1. - smoothstep(.0, .065, abs(body - .68));
    float sheen = pow(clamp(body, 0., 1.), 6.);
    color += vec3(.29, .40, .45) * (crest * .10 + sheen * .14);
    float grain = hash(floor(uv * u_size * 1.45)) - .5;
    color += grain * .052;
    float upper = 1. - smoothstep(.08, .43, uv.y);
    color = mix(color, BLUE * .71, upper * .22);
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

/** Static pigment layers for browsers without WebGL; no animation loop or filters. */
export function drawLiquidStippleStill(context, source, width, height, cssWidth, theme = 'blue') {
  if (theme === 'blue-brown') {
    // Keep the blue paper and two pigment depths when WebGL is unavailable.
    context.fillStyle = '#2f57d8';
    context.fillRect(0, 0, width, height);
    const scale = width / cssWidth;
    for (const layer of [
      {spacing: 10.8, depth: .9, seed: 37, color: [83, 115, 219], opacity: .24},
      {spacing: 6.2, depth: .15, seed: 173, color: [150, 168, 225], opacity: .30},
    ]) {
      const spacing = layer.spacing * scale;
      for (let y = 0, row = 0; y < height; y += spacing, row++) for (let x = 0, col = 0; x < width; x += spacing, col++) {
        const seed = Math.imul(col, 19349663) ^ Math.imul(row, 73856093) ^ layer.seed;
        const px = x + spacing * (.28 + hash(seed) * .44);
        const py = y + spacing * (.28 + hash(seed + 71) * .44);
        const i = (clamp(Math.round(py), 0, height - 1) * width + clamp(Math.round(px), 0, width - 1)) * 4;
        const light = clamp((source[i] * .2126 + source[i + 1] * .7152 + source[i + 2] * .0722) / 255 * .6 + .285);
        const radius = spacing * (.055 + light * .15 + hash(seed + 19) * .075);
        const alpha = layer.opacity * .8 * 1.95 * (.91 - layer.depth * .47) * (.65 + hash(seed + 42) * .35);
        context.fillStyle = `rgba(${layer.color.join(',')},${alpha})`;
        context.beginPath(); context.arc(px, py, radius, 0, Math.PI * 2); context.fill();
        if (layer.depth > .5) {
          context.fillStyle = `rgba(${layer.color.join(',')},${alpha * .15})`;
          context.beginPath(); context.arc(px, py, radius + spacing * .15, 0, Math.PI * 2); context.fill();
        }
      }
    }
    return;
  }
  const output = context.createImageData(width, height);
  const [base, deep, pale] = [[47, 87, 216], [16, 33, 79], [135, 179, 219]];
  const sample = (x, y) => {
    const i = (clamp(Math.round(y), 0, height - 1) * width + clamp(Math.round(x), 0, width - 1)) * 4;
    return (source[i] * .2126 + source[i + 1] * .7152 + source[i + 2] * .0722) / 255;
  };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const light = sample(x, y), i = (y * width + x) * 4;
    const presence = smooth(.13, .70, y / height);
    const wash = smooth(.38, .9, light) * presence * .22;
    for (let channel = 0; channel < 3; channel++) {
      const tone = .62 + light * .27;
      const medium = deep[channel] + (base[channel] - deep[channel]) * tone;
      output.data[i + channel] = medium + (pale[channel] - medium) * wash;
    }
    output.data[i + 3] = 255;
  }
  context.putImageData(output, 0, 0);
  const scale = width / cssWidth;
  for (const layer of [{ spacing: 9.2, depth: .9, seed: 37 }, { spacing: 5.8, depth: .15, seed: 173 }]) {
    const spacing = layer.spacing * scale;
    for (let y = 0, row = 0; y < height; y += spacing, row++) for (let x = 0, col = 0; x < width; x += spacing, col++) {
      const seed = Math.imul(col, 19349663) ^ Math.imul(row, 73856093) ^ layer.seed;
      const px = x + spacing * (.28 + hash(seed) * .44);
      const py = y + spacing * (.28 + hash(seed + 71) * .44);
      const light = clamp((sample(px, py) - .08) * 1.18);
      const tone = smooth(.12, .65, light), highlight = smooth(.65, .94, light) * .88;
      const rgb = deep.map((color, channel) => {
        const pigment = color * .65 + (pale[channel] - color * .65) * tone;
        const lit = pigment + ([246, 243, 234][channel] - pigment) * highlight;
        return Math.round(lit + (base[channel] * .8 - lit) * layer.depth * .3);
      });
      const radius = spacing * (.085 + light * .13 + hash(seed + 19) * .045);
      const alpha = (.84 - layer.depth * .42) * (.18 + smooth(.13, .7, py / height) * .82);
      context.fillStyle = `rgba(${rgb.join(',')},${alpha})`;
      context.beginPath(); context.arc(px, py, radius, 0, Math.PI * 2); context.fill();
      if (layer.depth > .5) {
        context.fillStyle = `rgba(${rgb.join(',')},${alpha * .15})`;
        context.beginPath(); context.arc(px, py, radius + spacing * .12, 0, Math.PI * 2); context.fill();
      }
    }
  }
}
