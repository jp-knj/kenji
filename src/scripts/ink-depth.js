import { inkDepthShaders } from './ink-depth-shaders.js';
import { readInkPalette } from './ink-palette.js';

/** One flat print. Only pigment density changes; DOM and source geometry stay fixed. */
export function mountInkDepth(root, { motion = true } = {}) {
  if (!root) return null;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  const canvas = document.createElement('canvas');
  canvas.className = 'ink-depth-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  root.append(canvas);
  const cleanups = [];
  let gl, program, buffer, shaders = [], uniforms = {}, observer, resizeObserver;
  let enabled = Boolean(motion), destroyed = false, failed = false, lost = false, pageActive = true;
  let frame = 0, lastTime = null, width = 0, height = 0, visible = false;
  let time = 8, energy = 0, pressure = 0;
  const pointer = { x: .5, y: .5 };
  const variant = { hero: 0, orange: 1, ochre: 2, masthead: 3 }[root.dataset.inkDepth] ?? 0;
  // A fixed tessellation interpolates slow tonal masks; vertices never move.
  // This keeps costly Voronoi/noise work out of the full-resolution grain pass.
  const grid = 32, positions = [];
  for (let y = 0; y < grid; y++) for (let x = 0; x < grid; x++) {
    const x0 = x / grid * 2 - 1, y0 = y / grid * 2 - 1;
    const x1 = (x + 1) / grid * 2 - 1, y1 = (y + 1) / grid * 2 - 1;
    positions.push(x0,y0, x1,y0, x0,y1, x0,y1, x1,y0, x1,y1);
  }
  function listen(target, type, callback, options) {
    target.addEventListener(type, callback, options);
    cleanups.push(() => target.removeEventListener(type, callback, options));
  }
  const canPaint = () => visible && !document.hidden && pageActive && !destroyed && !failed && !lost;
  const canMove = () => canPaint() && enabled && !reduced.matches && fine.matches;
  function isVisible() {
    const rect = root.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < innerHeight;
  }
  function stop() {
    cancelAnimationFrame(frame); frame = 0; lastTime = null; energy = 0; pressure = 0;
    root.dataset.depthMotion = 'still';
  }
  function fallback() { delete root.dataset.depthReady; }
  function releaseResources() {
    if (gl) {
      if (buffer) gl.deleteBuffer(buffer);
      if (program) gl.deleteProgram(program);
      shaders.forEach(shader => gl.deleteShader(shader));
    }
    buffer = program = null; shaders = []; uniforms = {};
  }
  function fail() { failed = true; stop(); fallback(); releaseResources(); }
  function compile(type, source) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('Ink Depth shader allocation failed.');
    shaders.push(shader); gl.shaderSource(shader, source); gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || 'Ink Depth compilation failed.');
    return shader;
  }
  function initialize() {
    if (program) return true;
    if (!canPaint()) return false;
    try {
      gl ||= canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
      if (!gl) throw new Error('WebGL unavailable.');
      const vertex = compile(gl.VERTEX_SHADER, inkDepthShaders.vertex);
      const fragment = compile(gl.FRAGMENT_SHADER, inkDepthShaders.fragment);
      program = gl.createProgram();
      if (!program) throw new Error('Ink Depth program allocation failed.');
      gl.attachShader(program, vertex); gl.attachShader(program, fragment); gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('Ink Depth linking failed.');
      gl.useProgram(program);
      buffer = gl.createBuffer();
      if (!buffer) throw new Error('Ink Depth buffer allocation failed.');
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(positions), gl.STATIC_DRAW);
      const position = gl.getAttribLocation(program, 'a_position');
      gl.enableVertexAttribArray(position); gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
      for (const key of ['uResolution','uSize','uTime','uPointer','uPressure','uPaper','uInk','uAccent','uVariant','uStrength']) {
        uniforms[key] = gl.getUniformLocation(program, key);
      }
      return true;
    } catch (error) { console.warn('Ink Depth is using its static print.', error); fail(); return false; }
  }
  function paint() {
    if (!canPaint() || !initialize()) return;
    try {
      const rect = root.getBoundingClientRect();
      width = rect.width; height = rect.height;
      const scale = Math.min(devicePixelRatio || 1, 1.4, Math.sqrt(600000 / Math.max(1, width * height)));
      const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, w, h); gl.useProgram(program);
      gl.uniform2f(uniforms.uResolution, w, h); gl.uniform2f(uniforms.uSize, width, height);
      gl.uniform1f(uniforms.uTime, time); gl.uniform2f(uniforms.uPointer, pointer.x, pointer.y);
      gl.uniform1f(uniforms.uPressure, pressure); gl.uniform1f(uniforms.uVariant, variant);
      const p = readInkPalette(root);
      const palette = variant === 1 ? [p.paper,p.orange,p.ochre,.95]
        : variant === 2 ? [p.paper,p.ochre,p.navy,.92]
        : variant === 3 ? [p.blue,p.navy,p.blue,.7] : [p.paper,p.blue,p.navy,1];
      for (const [i, key] of ['uPaper','uInk','uAccent'].entries()) gl.uniform3f(uniforms[key], ...palette[i].map(c => c / 255));
      gl.uniform1f(uniforms.uStrength, palette[3]); gl.drawArrays(gl.TRIANGLES, 0, positions.length / 2);
      root.dataset.depthReady = 'true';
    } catch { fail(); }
  }
  function schedule() {
    if (!frame && canMove() && energy > .002) frame = requestAnimationFrame(tick);
  }
  function tick(now) {
    frame = 0;
    if (!canMove()) { stop(); return; }
    if (lastTime !== null && now - lastTime < 1000 / 24) { schedule(); return; }
    const dt = lastTime === null ? 1 / 24 : Math.min(.08, (now - lastTime) / 1000);
    lastTime = now;
    // Slow evolution of the ink itself; stationary screen-space grain never jitters.
    time += dt * energy;
    energy *= Math.exp(-.85 * dt); pressure *= Math.exp(-2.8 * dt);
    if (energy < .002) { energy = 0; pressure = 0; root.dataset.depthMotion = 'still'; }
    paint(); schedule();
    if (!frame) lastTime = null;
  }
  function move(event) {
    if (event.pointerType === 'touch' || !canMove()) return;
    const rect = root.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width, y = 1 - (event.clientY - rect.top) / rect.height;
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) return;
    pointer.x = x; pointer.y = y; pressure = .65; energy = 1;
    root.dataset.depthMotion = 'active'; schedule();
  }
  function sync() {
    stop(); visible = isVisible(); if (canPaint()) paint();
  }
  function setMotion(value) { enabled = Boolean(value); sync(); }
  function destroy() {
    if (destroyed) return;
    destroyed = true; stop(); fallback(); observer?.disconnect(); resizeObserver?.disconnect();
    cleanups.forEach(cleanup => cleanup()); releaseResources(); canvas.remove();
    delete root.dataset.depthMotion;
  }
  listen(root, 'pointermove', move, { passive: true });
  listen(root, 'pointerleave', () => { pressure *= .5; });
  listen(root, 'pointercancel', sync);
  listen(reduced, 'change', sync); listen(fine, 'change', sync);
  listen(window, 'blur', sync);
  listen(window, 'resize', sync, { passive: true });
  listen(document, 'visibilitychange', sync);
  listen(window, 'pagehide', event => { pageActive = false; stop(); if (!event.persisted) destroy(); });
  listen(window, 'pageshow', () => { pageActive = true; sync(); });
  listen(canvas, 'webglcontextlost', event => { event.preventDefault(); lost = true; stop(); fallback(); });
  listen(canvas, 'webglcontextrestored', () => { lost = false; failed = false; releaseResources(); sync(); });
  if (typeof IntersectionObserver === 'function') {
    observer = new IntersectionObserver(entries => {
      visible = entries.some(entry => entry.isIntersecting);
      if (!visible) stop(); else paint();
    });
    observer.observe(root);
  } else listen(window, 'scroll', sync, { passive: true });
  if (typeof ResizeObserver === 'function') {
    resizeObserver = new ResizeObserver(sync); resizeObserver.observe(root);
  }
  visible = isVisible(); root.dataset.depthMotion = 'still'; paint();
  return { setMotion, destroy };
}
