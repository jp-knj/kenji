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
