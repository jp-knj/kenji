import { createProgram, createLinearTexture } from './webgl-resources.js';
import { createFluidTextTexture, getFluidTextRuns } from './fluid-text-texture.js';
import { createHTMLCanvasTexture } from './html-canvas-texture.js';
import { embeddedFont } from './svg-font.js';
import { inkSweepGLSL } from './ink-reveal.js';

const PAD = 24;
const MAX_PIXELS = 1_200_000;
/** Freeze inline SVG presentation into a texture, including inherited theme colors. */
async function svgTexture(svg) {
  await document.fonts?.ready;
  const clone = svg.cloneNode(true);
  const originals = [svg, ...svg.querySelectorAll('*')], copies = [clone, ...clone.querySelectorAll('*')];
  const properties = ['fill', 'stroke', 'stroke-width', 'opacity', 'fill-opacity', 'stroke-opacity',
    'font-family', 'font-size', 'font-weight', 'letter-spacing', 'text-anchor', 'dominant-baseline'];
  originals.forEach((element, i) => {
    const style = getComputedStyle(element);
    properties.forEach(property => copies[i].style.setProperty(property, style.getPropertyValue(property)));
  });
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const box = svg.viewBox.baseVal;
  clone.setAttribute('width', String(box.width)); clone.setAttribute('height', String(box.height));
  if (svg.querySelector('text')) {
    const font = await embeddedFont();
    if (font) {
      const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
      style.textContent = `@font-face{font-family:Syne;src:url("${font}") format("woff2");font-weight:400 800}`;
      clone.prepend(style);
    }
  }
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], {type: 'image/svg+xml'}));
  try {
    const image = new Image(); image.src = url; await image.decode(); return image;
  } finally { URL.revokeObjectURL(url); }
}

export function createFluidMesh(cols = 48, rows = 32) {
  const vertices = new Float32Array((cols + 1) * (rows + 1) * 2);
  const indices = new Uint16Array(cols * rows * 6);
  let v = 0, n = 0;
  for (let y = 0; y <= rows; y++) for (let x = 0; x <= cols; x++) { vertices[v++] = x / cols; vertices[v++] = y / rows; }
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const a = y * (cols + 1) + x, b = a + cols + 1;
    indices.set([a, b, a + 1, a + 1, b, b + 1], n); n += 6;
  }
  return {vertices, indices};
}

const vertex = `#version 300 es
in vec2 a_uv;
uniform vec2 u_size;
uniform vec2 u_pointer;
uniform float u_time;
uniform float u_energy;
uniform float u_bend;
out vec2 v_uv;
out float v_light;
void main() {
  float phase = a_uv.y * 7.0 + a_uv.x * 3.8 - u_time * 2.6;
  float crossPhase = a_uv.x * 6.0 - u_time * 1.7;
  vec2 radial = (a_uv - u_pointer) * vec2(u_size.x / u_size.y, 1.0);
  float radius = length(radial);
  float ripple = sin(radius * 23.0 - u_time * 5.0) * exp(-radius * 4.0) * u_energy * .7;
  float envelope = .35 + .65 * sin(a_uv.x * 3.14159) * sin(a_uv.y * 3.14159);
  float wave = (sin(phase) * u_energy + sin(crossPhase) * u_bend * .6 + ripple) * envelope;
  float z = clamp(wave * 20.0, -22.0, 22.0);
  vec2 p = a_uv * u_size;
  p += vec2(z * .24, z * .48 + u_bend * 3.0);
  p = (p - u_size * .5) * (1.0 + z / 1100.0) + u_size * .5;
  p += vec2((u_pointer.x - .5) * 5.0, (u_pointer.y - .5) * 3.0) * u_energy;
  vec2 clip = (p + 24.0) / (u_size + 48.0) * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  vec2 slope = vec2((cos(phase) * 3.8 * u_energy + cos(crossPhase) * 3.6 * u_bend) / u_size.x,
    cos(phase) * 7.0 * u_energy / u_size.y) * 20.0 * envelope;
  vec3 normal = normalize(vec3(-slope, 1.0));
  vec3 light = normalize(vec3(-.35, -.45, 1.0));
  v_light = clamp(1.0 + (dot(normal, light) - light.z) * .65, .8, 1.12);
  v_uv = a_uv;
}`;
const fragment = `#version 300 es
precision highp float;
uniform sampler2D u_image;
uniform vec2 u_crop;
uniform vec2 u_cropOrigin;
uniform vec2 u_size;
uniform float u_energy;
uniform float u_bend;
uniform float u_stipple;
uniform vec2 u_sweep;
in vec2 v_uv;
in float v_light;
out vec4 color;
${inkSweepGLSL}
void main() {
  float sweep = inkSweep(v_uv, u_sweep);
  vec2 material = clamp(v_uv + vec2(3., -7.) * sweep / u_size, 0., 1.);
  vec2 uv = material * u_crop + u_cropOrigin;
  vec4 sampleColor = texture(u_image, uv);
  // Material coordinates keep the stipple attached to the deforming cloth.
  vec2 cell = v_uv * u_size / 5.0;
  float luminance = dot(sampleColor.rgb, vec3(.2126, .7152, .0722));
  float radius = mix(.10, .34, 1.0 - luminance);
  float aa = max(length(fwidth(cell)) * .4, .015);
  float ink = 1.0 - smoothstep(radius - aa, radius + aa, length(fract(cell) - .5));
  float strength = min(.45, u_energy * .28 + abs(u_bend) * .14) * u_stipple;
  vec3 stippled = sampleColor.rgb * (1.0 - ink * strength * .32);
  color = vec4(stippled * v_light * (1. - sweep * .16), sampleColor.a);
}`;

/** A cached WebGL2 mesh and texture, driven by the shared spring clock. */
export function createFluidImageSurface(element, { onReady = () => {} } = {}) {
  const canvas = element.querySelector('[data-fluid-canvas]');
  const content = element.querySelector('[data-fluid-content]');
  const isText = element.dataset.fluidText !== undefined;
  const source = isText ? content : content?.querySelector('img, svg');
  const transition = content?.querySelector('[data-journal-ink-transition]');
  const isPrint = content?.dataset?.sharedPrint === 'photo';
  if (!canvas || !source) return null;
  let gl, program, vertices, indices, texture, uniforms, count = 0;
  let destroyed = false, lost = false, failed = false, uploaded = null, uploadedURL = '', svgImage = null;
  let width = 0, height = 0;
  let uploadedRevision;
  const isSVG = !isText && source.tagName.toLowerCase() === 'svg';
  let textImage = null, textKey = '', fontsReady = !isText, nativeTexture;
  if (isText) Promise.resolve(document.fonts?.ready).then(() => {
    if (!destroyed) { fontsReady = true; onReady(); }
  });
  const reset = () => { delete element.dataset.fluidReady; };
  function dispose() {
    reset();
    nativeTexture?.destroy(); nativeTexture = null; textKey = '';
    if (gl && !lost) {
      if (vertices) gl.deleteBuffer(vertices); if (indices) gl.deleteBuffer(indices);
      if (texture) gl.deleteTexture(texture); if (program) gl.deleteProgram(program);
    }
    program = vertices = indices = texture = null; uploaded = null; uploadedURL = ''; uploadedRevision = undefined;
  }
  function initialize() {
    try {
      gl = canvas.getContext('webgl2', {alpha: true, antialias: true, premultipliedAlpha: false,
        preserveDrawingBuffer: true, powerPreference: 'low-power'});
      if (!gl) return false;
      program = createProgram(gl, vertex, fragment);
      gl.useProgram(program);
      const mesh = createFluidMesh(); count = mesh.indices.length;
      vertices = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vertices); gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
      indices = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
      const position = gl.getAttribLocation(program, 'a_uv');
      gl.enableVertexAttribArray(position); gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
      texture = createLinearTexture(gl);
      // UVs use DOM's top-left orientation, so do not flip the source on upload.
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      uniforms = Object.fromEntries(['image', 'size', 'pointer', 'time', 'energy', 'bend', 'crop', 'cropOrigin', 'stipple', 'sweep'].map(name => [name, gl.getUniformLocation(program, 'u_' + name)]));
      gl.uniform1i(uniforms.image, 0);
      gl.uniform1f(uniforms.stipple, isText || element.dataset.fluidStipple === '0' ? 0 : 1);
      return true;
    } catch { dispose(); return false; }
  }
  if (isSVG) svgTexture(source).then(image => {
    if (!destroyed) { svgImage = image; onReady(); }
  }).catch(() => { failed = true; reset(); });
  function render({time, bend, energy, x, y, sweep = [1, 0]}) {
    if (destroyed || lost || failed) { reset(); return false; }
    if (!fontsReady) { reset(); return false; }
    const print = isPrint && content.dataset.printReady === 'true'
      ? content.querySelector('.shared-print-layer') : null;
    let image = print || (transition?.dataset.running === 'true' ? transition : isSVG ? svgImage : source);
    if (!image || ('complete' in image && (!image.complete || !image.naturalWidth))) { reset(); return false; }
    if (!program && !initialize()) { failed = true; reset(); return false; }
    try {
      const style = getComputedStyle(source);
      // Printed textures already contain ink colors; their hidden source must not hide the cloth.
      canvas.style.filter = print ? 'none' : style.filter;
      canvas.style.mixBlendMode = style.mixBlendMode;
      // Ready-state CSS hides native text, so retain its visible opacity during motion.
      if (!isText || element.dataset.fluidReady !== 'true') {
        canvas.style.opacity = print ? '1' : style.opacity;
      }
      const w = element.clientWidth, h = element.clientHeight;
      if (!(w > 0 && h > 0)) { reset(); return false; }
      if (isText) {
        const runs = getFluidTextRuns(content);
        const scale = Math.min(globalThis.devicePixelRatio || 1, 1.5, Math.sqrt(MAX_PIXELS / (w * h)));
        const key = JSON.stringify([w, h, scale, runs.map(({node, ...paint}) => [node.textContent, paint])]);
        if (key !== textKey) {
          const bounds = element.getBoundingClientRect();
          nativeTexture?.destroy();
          nativeTexture = createHTMLCanvasTexture(content, {left:bounds.left, top:bounds.top, width:w, height:h}, scale, onReady);
          textImage = createFluidTextTexture(content, {left: bounds.left, top: bounds.top, width: w, height: h}, scale, runs);
          textKey = key;
        }
        image = nativeTexture?.image || textImage;
        element.dataset.textRenderer = nativeTexture?.image ? 'html-in-canvas' : 'canvas2d';
      }
      if (width !== w || height !== h) {
        width = w; height = h;
        const dpr = Math.min(globalThis.devicePixelRatio || 1, 1.5, Math.sqrt(MAX_PIXELS / ((w + PAD * 2) * (h + PAD * 2))));
        canvas.width = Math.max(1, Math.round((w + PAD * 2) * dpr));
        canvas.height = Math.max(1, Math.round((h + PAD * 2) * dpr));
        gl.viewport(0, 0, canvas.width, canvas.height);
      }
      const url = image.currentSrc || image.src || '';
      const revision = print?.dataset.printRevision;
      if (uploaded !== image || url !== uploadedURL || revision !== uploadedRevision || image === transition) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        if (gl.getError() !== gl.NO_ERROR) throw new Error('Could not upload the image texture.');
        uploaded = image; uploadedURL = url; uploadedRevision = revision;
      }
      const iw = image.naturalWidth || image.width, ih = image.naturalHeight || image.height;
      const cover = Math.max(width / iw, height / ih);
      let cropX = width / (iw * cover), cropY = height / (ih * cover);
      const position = (style.objectPosition || '50% 50%').split(/\s+/);
      const fraction = value => value?.endsWith('%') ? Math.max(0, Math.min(1, parseFloat(value) / 100)) : .5;
      let originX = (1 - cropX) * fraction(position[0]), originY = (1 - cropY) * fraction(position[1]);
      // Cropped collage panels can show part of an oversized, absolutely positioned image.
      if (print) {
        cropX = cropY = 1; originX = originY = 0;
      } else if (element.dataset.fluidCrop === 'element') {
        const bounds = element.getBoundingClientRect(), imageBounds = source.getBoundingClientRect();
        if (imageBounds.width > 0 && imageBounds.height > 0) {
          cropX = bounds.width / imageBounds.width; cropY = bounds.height / imageBounds.height;
          originX = (bounds.left - imageBounds.left) / imageBounds.width;
          originY = (bounds.top - imageBounds.top) / imageBounds.height;
        }
      }
      gl.uniform2f(uniforms.crop, cropX, cropY);
      gl.uniform2f(uniforms.cropOrigin, originX, originY);
      gl.uniform2f(uniforms.size, width, height);
      gl.uniform2f(uniforms.pointer, x + .5, y + .5);
      gl.uniform2f(uniforms.sweep, sweep[0], isText ? 0 : sweep[1]);
      gl.uniform1f(uniforms.time, time); gl.uniform1f(uniforms.bend, bend); gl.uniform1f(uniforms.energy, energy);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
      if (gl.isContextLost()) { reset(); return false; }
      element.dataset.fluidReady = 'true';
      return true;
    } catch { failed = true; dispose(); return false; }
  }
  const lose = event => { event.preventDefault(); lost = true; dispose(); };
  const restore = () => { lost = failed = false; width = height = 0; onReady(); };
  canvas.addEventListener('webglcontextlost', lose);
  canvas.addEventListener('webglcontextrestored', restore);
  return { render, reset, destroy() {
    if (destroyed) return;
    destroyed = true; dispose();
    canvas.removeEventListener('webglcontextlost', lose); canvas.removeEventListener('webglcontextrestored', restore);
    if (gl) {
      // Offscreen text rows must not retain a WebGL context each. A fresh canvas
      // lets the next renderer initialize normally after explicitly releasing this one.
      canvas.replaceWith(canvas.cloneNode(false));
      if (!lost) gl.getExtension('WEBGL_lose_context')?.loseContext();
      gl = null;
    }
  } };
}
