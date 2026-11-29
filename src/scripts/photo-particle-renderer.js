import {photoCrop, createPhotoCells, wrap} from './photo-particle-field.js';
import {particleVertex, particleFragment} from './photo-particle-shaders.js';

/** WebGL2 only. The controller restores its original HTML on any failure. */
export function createPhotoParticleRenderer(canvas, images, {onUnavailable = () => {}} = {}) {
  const gl = canvas.getContext('webgl2', {alpha: true, premultipliedAlpha: true,
    antialias: true, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: 'low-power'});
  if (!gl) throw new Error('Photo gallery WebGL2 is unavailable.');
  const resources = {textures: new Set(), shaders: new Set(), programs: new Set(), vaos: new Set()};
  let layout = null, signature = '', dead = false, frames = 0, slots = [];
  let surface, vao;
  function own(kind, resource) {
    if (!resource) throw new Error(`Photo gallery could not allocate ${kind}.`);
    resources[kind].add(resource); return resource;
  }
  function check() {
    if (gl.isContextLost()) throw new Error('Photo gallery WebGL2 context was lost.');
    const error = gl.getError();
    if (error !== gl.NO_ERROR) throw new Error(`Photo gallery WebGL2 error ${error}.`);
  }
  function program(vertex, fragment) {
    const p = own('programs', gl.createProgram());
    const shaders = [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]].map(([type, source]) => {
      const shader = own('shaders', gl.createShader(type));
      gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(p, shader); return shader;
    });
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error(`Photo gallery shader: ${gl.getProgramInfoLog(p)} ${shaders.map(s => gl.getShaderInfoLog(s)).join(' ')}`);
    }
    for (const s of shaders) { gl.detachShader(p, s); gl.deleteShader(s); resources.shaders.delete(s); }
    const uniforms = Object.fromEntries(['viewport', 'card', 'origin', 'grid', 'crop', 'time', 'photo', 'seeds']
      .map(name => [name, gl.getUniformLocation(p, name)]));
    return {program: p, uniforms};
  }
  function texture(filter) {
    const t = own('textures', gl.createTexture());
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  function destroy() {
    if (dead) return;
    dead = true;
    canvas.removeEventListener('webglcontextlost', lost);
    for (const [kind, dispose] of [['textures', 'deleteTexture'], ['shaders', 'deleteShader'], ['programs', 'deleteProgram'], ['vaos', 'deleteVertexArray']]) {
      for (const resource of resources[kind]) gl[dispose](resource);
      resources[kind].clear();
    }
    slots = []; layout = null; canvas.dataset.galleryBackend = 'none';
    if (!gl.isContextLost()) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
  }
  function fail(error) { if (!dead) { destroy(); onUnavailable(error); } return false; }
  function lost(event) { event.preventDefault(); fail(new Error('Photo gallery WebGL2 context was lost.')); }
  canvas.addEventListener('webglcontextlost', lost);
  try {
    surface = program(particleVertex, particleFragment);
    vao = own('vaos', gl.createVertexArray()); gl.bindVertexArray(vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    const maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    for (const image of images) {
      if (!(image.naturalWidth > 0 && image.naturalHeight > 0)
        || Math.max(image.naturalWidth, image.naturalHeight) > maxTexture) throw new Error('Photo gallery image dimensions are unavailable.');
      const photo = texture(gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
      slots.push({image, photo, seeds: null, cols: 0, rows: 0, count: 0, crop: null});
    }
    if (!slots.length) throw new Error('Photo gallery has no images.');
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0); check();
  } catch (error) { destroy(); throw error; }

  function resize(next) {
    if (dead) return false;
    if (![next.width, next.height, next.cardWidth, next.cardHeight].every(n => Number.isFinite(n) && n > 0)
      || !Number.isFinite(next.gap) || next.gap < 0) return fail(new Error('Photo gallery layout is invalid.'));
    try {
      const dpr = Math.min(Math.max(1, next.dpr || 1), 1.5, Math.sqrt(1_500_000 / (next.width * next.height)));
      const pixelWidth = Math.max(1, Math.floor(next.width * dpr)), pixelHeight = Math.max(1, Math.floor(next.height * dpr));
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      const key = `${next.cardWidth}:${next.cardHeight}`;
      if (signature !== key) {
        gl.activeTexture(gl.TEXTURE1);
        for (const [index, slot] of slots.entries()) {
          const cells = createPhotoCells(next.cardWidth, next.cardHeight, index);
          slot.cols = Math.round(next.cardWidth / cells[0].width);
          slot.rows = Math.round(next.cardHeight / cells[0].height); slot.count = cells.length;
          const data = new Float32Array(cells.length * 4);
          cells.forEach((c, i) => data.set([c.phase, c.spread, c.delay, c.size], i * 4));
          if (!slot.seeds) slot.seeds = texture(gl.NEAREST);
          else gl.bindTexture(gl.TEXTURE_2D, slot.seeds);
          // RGBA32F with NEAREST requires no optional float-filtering extension.
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, slot.cols, slot.rows, 0, gl.RGBA, gl.FLOAT, data);
          const {image} = slot;
          const cropped = photoCrop(image.naturalWidth, image.naturalHeight, next.cardWidth, next.cardHeight,
            Number(image.dataset.objectX ?? .5), Number(image.dataset.objectY ?? .5));
          slot.crop = [cropped.sx / image.naturalWidth, cropped.sy / image.naturalHeight,
            cropped.sw / image.naturalWidth, cropped.sh / image.naturalHeight];
        }
        signature = key;
        canvas.dataset.gallerySamples = String(slots.reduce((sum, s) => sum + s.count, 0));
      }
      layout = {...next, dpr};
      gl.viewport(0, 0, canvas.width, canvas.height); check(); return true;
    } catch (error) { return fail(error); }
  }
  function render({offset = 0, time = 0} = {}) {
    if (dead || !layout) return false;
    try {
      if (gl.isContextLost()) throw new Error('Photo gallery WebGL2 context was lost.');
      if (!Number.isFinite(offset) || !Number.isFinite(time)) throw new Error('Photo gallery frame is invalid.');
      const {width, height, cardWidth, cardHeight, gap} = layout;
      const stride = cardWidth + gap, top = (height - cardHeight) / 2;
      const start = Math.floor((offset - width / 2 - cardWidth / 2) / stride);
      const end = Math.ceil((offset + width / 2 + cardWidth / 2) / stride);
      gl.clear(gl.COLOR_BUFFER_BIT); gl.bindVertexArray(vao);
      let instances = 0, draws = 0;
      // A single textured-cell pass is both the photograph and its departing grains.
      const u = surface.uniforms;
      gl.useProgram(surface.program);
      gl.uniform2f(u.viewport, width, height); gl.uniform2f(u.card, cardWidth, cardHeight);
      gl.uniform1f(u.time, time); gl.uniform1i(u.photo, 0); gl.uniform1i(u.seeds, 1);
      for (let index = start; index <= end; index++) {
        const left = width / 2 + index * stride - offset - cardWidth / 2;
        if (left + cardWidth < 0 || left > width) continue;
        const slot = slots[wrap(index, slots.length)];
        gl.uniform2f(u.origin, left, top); gl.uniform2i(u.grid, slot.cols, slot.rows); gl.uniform4fv(u.crop, slot.crop);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, slot.photo);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, slot.seeds);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, slot.count); instances += slot.count;
        draws++;
      }
      // Validate the first complete paint before hiding semantic images; no GPU readbacks per frame.
      if (!frames) check();
      canvas.dataset.galleryBackend = 'webgl2';
      canvas.dataset.galleryFrames = String(++frames);
      canvas.dataset.galleryInstances = String(instances); canvas.dataset.galleryDrawCalls = String(draws);
      canvas.dataset.galleryTime = time.toFixed(3);
      return true;
    } catch (error) { return fail(error); }
  }
  return {resize, render, destroy, backend: 'webgl2'};
}
