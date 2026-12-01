import { createPaperClothMesh, paperClothShaders } from './paper-cloth-shaders.js';

/** A lit, deformable paper textile behind ordinary selectable HTML. */
export function mountPaperCloth(root, { motion = true, onAvailabilityChange = () => {} } = {}) {
  const canvas = root?.querySelector('[data-paper-cloth]');
  if (!canvas || !root.dataset.paperTexture) return null;
  let gl;
  try {
    const options = { alpha: false, antialias: false, depth: false, stencil: false,
      preserveDrawingBuffer: false, powerPreference: 'low-power' };
    gl = canvas.getContext('webgl2', options) || canvas.getContext('webgl', options);
  } catch { return null; }
  if (!gl) return null;

  const webgl2 = typeof gl.texStorage2D === 'function';
  const precision = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision ? 'highp' : 'mediump';
  const sources = paperClothShaders(webgl2, precision);
  const mesh = createPaperClothMesh();
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  const image = new Image();
  image.decoding = 'async';
  let program, vertexBuffer, indexBuffer, texture, shaders = [], uniforms = {};
  let destroyed = false, lost = false, failed = false, uploaded = false, ready = false;
  let enabled = Boolean(motion), visible = false, pageActive = true;
  let width = 0, height = 0, frame = 0, lastTime = null, lastPaint = -Infinity, time = 0;
  const pointer = { x: .5, y: .5, targetX: .5, targetY: .5, strength: 0, targetStrength: 0, pressed: false };
  const cleanups = [];

  function listen(target, name, listener, options) {
    target.addEventListener(name, listener, options);
    cleanups.push(() => target.removeEventListener(name, listener, options));
  }
  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    lastTime = null;
    canvas.dataset.motion = 'off';
  }
  function markReady(value) {
    if (ready === value) return;
    ready = value;
    root.dataset.paperClothReady = String(value);
    onAvailabilityChange(value);
  }
  function fallback(error) {
    failed = true;
    stop();
    if (!lost) release();
    markReady(false);
    delete root.dataset.paperClothReady;
    if (error) console.warn('Paper cloth is using its static texture.', error);
  }
  function release() {
    if (vertexBuffer) gl.deleteBuffer(vertexBuffer);
    if (indexBuffer) gl.deleteBuffer(indexBuffer);
    if (texture) gl.deleteTexture(texture);
    if (program) gl.deleteProgram(program);
    shaders.forEach(shader => gl.deleteShader(shader));
    program = vertexBuffer = indexBuffer = texture = null;
    shaders = [];
    uploaded = false;
  }
  function compile(type, source) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('Could not allocate the cloth shader.');
    shaders.push(shader);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || 'Cloth shader compilation failed.');
    return shader;
  }
  function initialize() {
    release();
    failed = false;
    program = gl.createProgram();
    if (!program) throw new Error('Could not allocate the cloth program.');
    gl.attachShader(program, compile(gl.VERTEX_SHADER, sources.vertex));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, sources.fragment));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || 'Cloth shader linking failed.');
    gl.useProgram(program);
    vertexBuffer = gl.createBuffer();
    indexBuffer = gl.createBuffer();
    texture = gl.createTexture();
    if (!vertexBuffer || !indexBuffer || !texture) throw new Error('Could not allocate the cloth surface.');
    gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
    const location = gl.getAttribLocation(program, 'a_uv');
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    // The original 523 × 384 texture stays NPOT-safe in WebGL 1. GLSL wraps UVs.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    uniforms = Object.fromEntries(['size', 'unit', 'time', 'pointer', 'texture', 'textureSize']
      .map(name => [name, gl.getUniformLocation(program, `u_${name}`)]));
    gl.uniform1i(uniforms.texture, 0);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.clearColor(246 / 255, 243 / 255, 234 / 255, 1);
  }
  function upload() {
    if (!image.complete || !image.naturalWidth) return false;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.uniform2f(uniforms.textureSize, image.naturalWidth, image.naturalHeight);
    uploaded = true;
    return true;
  }
  function paint() {
    if (destroyed || lost || failed || !width || !height) return;
    try {
      gl.useProgram(program);
      if (!uploaded && !upload()) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uniforms.size, width, height);
      gl.uniform1f(uniforms.unit, Math.max(440, Math.min(width, height, 850)));
      gl.uniform1f(uniforms.time, time);
      gl.uniform3f(uniforms.pointer, pointer.x, pointer.y, pointer.strength);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_SHORT, 0);
      if (!ready) {
        if (gl.getError() !== gl.NO_ERROR) throw new Error('Cloth did not produce its first frame.');
        markReady(true);
      }
    } catch (error) { fallback(error); }
  }
  function canMove() {
    return enabled && !preference.matches && visible && pageActive && !document.hidden &&
      ready && !failed && !lost && !destroyed;
  }
  function schedule() {
    if (canMove() && !frame) frame = requestAnimationFrame(tick);
  }
  function tick(now) {
    frame = 0;
    if (!canMove()) { stop(); return; }
    const dt = lastTime === null ? 0 : Math.min((now - lastTime) / 1000, .05);
    lastTime = now;
    time += dt;
    const ease = 1 - Math.exp(-7 * dt);
    pointer.x += (pointer.targetX - pointer.x) * ease;
    pointer.y += (pointer.targetY - pointer.y) * ease;
    pointer.strength += (pointer.targetStrength - pointer.strength) * ease;
    if (now - lastPaint >= 1000 / 30) {
      paint();
      lastPaint = now;
    }
    canvas.dataset.motion = canMove() ? 'on' : 'off';
    schedule();
  }
  function resize() {
    if (destroyed || lost || failed) return;
    const bounds = root.getBoundingClientRect();
    width = bounds.width;
    height = bounds.height;
    if (!width || !height) { stop(); return; }
    const ratio = Math.min(devicePixelRatio || 1, 1.25, Math.sqrt(1_200_000 / (width * height)));
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
    paint();
    schedule();
  }
  function sync() {
    if (!canMove()) stop();
    else schedule();
  }
  function setMotion(value) { enabled = Boolean(value); sync(); }
  function setPointer(event) {
    if (!canMove() || event.pointerType === 'touch') return;
    const bounds = root.getBoundingClientRect();
    pointer.targetX = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
    pointer.targetY = Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height));
    pointer.targetStrength = pointer.pressed ? 1 : .38;
  }

  try { initialize(); }
  catch (error) { release(); fallback(error); return null; }
  const resizeObserver = new ResizeObserver(resize);
  const intersectionObserver = new IntersectionObserver(entries => {
    visible = entries[0]?.isIntersecting ?? false;
    sync();
  }, { rootMargin: '80px' });
  resizeObserver.observe(root);
  intersectionObserver.observe(root);
  listen(image, 'load', () => { uploaded = false; resize(); });
  listen(image, 'error', () => fallback());
  listen(root, 'pointermove', setPointer, { passive: true });
  listen(root, 'pointerdown', event => {
    if (event.pointerType === 'touch' || event.target?.closest?.('a,button,input,textarea,select')) return;
    pointer.pressed = true;
    setPointer(event);
  }, { passive: true });
  listen(window, 'pointerup', () => { pointer.pressed = false; pointer.targetStrength = 0; });
  listen(root, 'pointerleave', () => { pointer.pressed = false; pointer.targetStrength = 0; });
  listen(root, 'pointercancel', () => { pointer.pressed = false; pointer.targetStrength = 0; });
  listen(preference, 'change', sync);
  listen(document, 'visibilitychange', sync);
  listen(window, 'pagehide', () => { pageActive = false; sync(); });
  listen(window, 'pageshow', () => { pageActive = true; sync(); });
  listen(canvas, 'webglcontextlost', event => {
    event.preventDefault();
    lost = true;
    program = vertexBuffer = indexBuffer = texture = null;
    shaders = [];
    uploaded = false;
    fallback();
  });
  listen(canvas, 'webglcontextrestored', () => {
    if (destroyed) return;
    lost = false;
    try { initialize(); resize(); }
    catch (error) { release(); fallback(error); }
  });
  image.src = root.dataset.paperTexture;
  resize();
  return {
    setMotion,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      stop();
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      cleanups.forEach(cleanup => cleanup());
      release();
      markReady(false);
      delete root.dataset.paperClothReady;
    },
  };
}
