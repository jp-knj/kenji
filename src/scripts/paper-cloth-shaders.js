/** A displaced textile mesh; the original Natural Paper image supplies the fibers. */
export function paperClothShaders(webgl2 = false, precision = 'highp') {
  const version = webgl2 ? '#version 300 es\n' : '';
  const vertex = `${version}
    precision highp float;
    ${webgl2 ? 'in' : 'attribute'} vec2 a_uv;
    ${webgl2 ? 'out' : 'varying'} ${precision} vec2 v_uv;
    ${webgl2 ? 'out' : 'varying'} ${precision} vec3 v_normal;
    ${webgl2 ? 'out' : 'varying'} ${precision} float v_height;
    uniform ${precision} vec2 u_size;
    uniform float u_unit;
    uniform float u_time;
    uniform vec3 u_pointer;

    void main() {
      vec2 p = a_uv * u_size / u_unit;
      float bend = p.y * 3.1 + u_time * .12;
      float a = p.x * 13. + p.y * .65 + sin(bend) * .55 - u_time * .38;
      float b = p.x * 25. - p.y * 1.3 + u_time * .20;
      float c = p.y * 8.4 + p.x * 2.3 - u_time * .16;
      float height = .022 * sin(a) + .006 * sin(b) + .009 * sin(c);
      vec2 slope = vec2(
        .286 * cos(a) + .15 * cos(b) + .0207 * cos(c),
        .022 * cos(a) * (.65 + 1.705 * cos(bend)) - .0078 * cos(b) + .0756 * cos(c)
      );
      // A broad local depression, not a concentric water ripple.
      vec2 distance = (a_uv - u_pointer.xy) * u_size / u_unit;
      float touch = exp(-dot(distance, distance) / .075) * u_pointer.z;
      height -= touch * .075;
      slope += distance * (2. * .075 / .075) * touch;
      // The top edge is held while the rest of the sheet can drape.
      float t = clamp(a_uv.y / .16, 0., 1.);
      float pin = t * t * (3. - 2. * t);
      float pinSlope = (a_uv.y > 0. && a_uv.y < .16) ? 6. * t * (1. - t) / .16 * u_unit / u_size.y : 0.;
      slope = slope * pin + vec2(0., height * pinSlope);
      height *= pin;
      v_normal = normalize(vec3(-slope, 1.));
      v_height = height;
      v_uv = a_uv;
      vec2 position = a_uv + height * u_unit / u_size * vec2(.18, .30);
      gl_Position = vec4(position.x * 2. - 1., 1. - position.y * 2., 0., 1.);
    }
  `;
  const fragment = `${version}
    precision ${precision} float;
    ${webgl2 ? 'in' : 'varying'} ${precision} vec2 v_uv;
    ${webgl2 ? 'in' : 'varying'} ${precision} vec3 v_normal;
    ${webgl2 ? 'in' : 'varying'} ${precision} float v_height;
    ${webgl2 ? 'out vec4 outColor;' : ''}
    uniform sampler2D u_texture;
    uniform ${precision} vec2 u_size;
    uniform vec2 u_textureSize;

    float paper(vec2 uv) {
      return ${webgl2 ? 'texture' : 'texture2D'}(u_texture, fract(uv)).r;
    }
    void main() {
      vec2 pixels = v_uv * u_size;
      vec2 textureUV = pixels / u_textureSize;
      float fiber = paper(textureUV);
      float dx = paper(textureUV + vec2(1. / u_textureSize.x, 0.)) - fiber;
      float dy = paper(textureUV + vec2(0., 1. / u_textureSize.y)) - fiber;
      vec3 normal = normalize(v_normal + vec3(-dx, -dy, 0.) * 1.3);
      vec3 light = normalize(vec3(-.62, -.48, 1.));
      float diffuse = max(dot(normal, light), 0.);
      vec3 halfVector = normalize(light + vec3(0., 0., 1.));
      float sheen = pow(max(dot(normal, halfVector), 0.), 22.) * .026;
      // The weave is intentionally much subtler than the original paper fibers.
      float weave = sin(pixels.x * 2.2) * sin(pixels.y * 2.05) * .004;
      float shade = .73 + .31 * diffuse + sheen + weave;
      shade += v_height * .12;
      shade *= .58 + .42 * fiber;
      vec3 color = vec3(.964706, .952941, .917647) * shade;
      ${webgl2 ? 'outColor' : 'gl_FragColor'} = vec4(color, 1.);
    }
  `;
  return { vertex, fragment };
}

/** Overscan covers the viewport while the mesh shifts a few pixels. */
export function createPaperClothMesh(columns = 72, rows = 64) {
  const vertices = new Float32Array((columns + 1) * (rows + 1) * 2);
  let vertex = 0;
  for (let y = 0; y <= rows; y++) for (let x = 0; x <= columns; x++) {
    vertices[vertex++] = -.035 + x / columns * 1.07;
    vertices[vertex++] = -.025 + y / rows * 1.05;
  }
  const indices = new Uint16Array(columns * rows * 6);
  let index = 0;
  for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
    const a = y * (columns + 1) + x, b = a + columns + 1;
    indices.set([a, b, a + 1, a + 1, b, b + 1], index);
    index += 6;
  }
  return { vertices, indices };
}
