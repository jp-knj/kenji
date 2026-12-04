import { createLiquidFlow } from './liquid-flow.js';
import { pageLiquidShaders } from './page-liquid-shaders.js';

const themes = { blue: 0, paper: 1, gray: 2, 'blue-brown': 3, vermilion: 4 };
const motionRate = .3;

/** Hero and the ending share one renderer; content sections stay still. */
export function liquidRegion(element, width, height, viewportTop = 0) {
  const box = element.getBoundingClientRect();
  if (!box.width || !box.height) return null;
  const bleed = element.dataset.liquidBleed;
  const inset = bleed === undefined ? 0 : Number(bleed) || 0;
  const left = bleed === undefined ? box.left : 0;
  const top = box.top - inset - viewportTop;
  const regionWidth = bleed === undefined ? box.width : width;
  const end = element.dataset.liquidEnd && element.ownerDocument.querySelector(element.dataset.liquidEnd)?.getBoundingClientRect();
  const regionHeight = Math.max(box.height, end ? end.bottom - box.top : 0) + inset * 2;
  const x = Math.max(0, left), y = Math.max(0, top);
  const right = Math.min(width, left + regionWidth), bottom = Math.min(height, top + regionHeight);
  if (right <= x || bottom <= y) return null;
  return {
    area: [left, top, regionWidth, regionHeight],
    clip: [x, y, right - x, bottom - y],
    theme: themes[element.dataset.liquidTheme] ?? 0,
    strength: Math.max(0, Math.min(1, Number(element.dataset.liquidStrength ?? .7))),
  };
}

export function mountPageLiquid(root, { motion = true } = {}) {
  const canvas = root?.querySelector('[data-page-liquid]');
  const image = root?.querySelector('.ink-water-source');
  const elements = [...(root?.querySelectorAll('[data-liquid-theme]') || [])];
  if (!canvas || !image || !elements.length) return null;
  let gl;
  try {
    const attributes = { alpha: true, antialias: false, depth: false, stencil: false,
      preserveDrawingBuffer: false, powerPreference: 'low-power' };
    gl = canvas.getContext('webgl2', attributes) || canvas.getContext('webgl', attributes);
  } catch { return null; }
  if (!gl) return null;

  const webgl2 = typeof gl.texStorage2D === 'function';
  const derivatives = webgl2 || Boolean(gl.getExtension('OES_standard_derivatives'));
  const precision = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision ? 'highp' : 'mediump';
  const sources = pageLiquidShaders(webgl2, precision, derivatives);
  let program, buffer, imageTexture, flowTexture, flow, shaders = [], uniforms = {};
  let enabled = Boolean(motion), destroyed = false, lost = false, failed = false, uploaded = false, ready = false;
  let width = 0, height = 0, dpr = 1, frame = 0, lastPaint = null, time = 0;
  let canvasViewportTop = 0;
  let pageActive = true, layoutDirty = true, regions = [];
  let lastScroll = window.scrollY || 0, clothBend = 0, clothVelocity = 0;
  const pointer = { x: .5, y: .5, strength: 0, targetX: .5, targetY: .5, targetStrength: 0 };
  const cleanups = [];

  function listen(target, event, handler, options) {
    target.addEventListener(event, handler, options);
    cleanups.push(() => target.removeEventListener(event, handler, options));
  }
  function stop() {
    cancelAnimationFrame(frame); frame = 0; lastPaint = null;
    pointer.targetStrength = 0; pointer.strength = 0; flow?.resetPointer();
    clothBend = clothVelocity = 0; lastScroll = window.scrollY || 0;
  }
  function markReady(value) {
    ready = value;
    if (value) root.dataset.liquidReady = 'true';
    else delete root.dataset.liquidReady;
  }
  function release() {
    if (program) gl.deleteProgram(program);
    if (buffer) gl.deleteBuffer(buffer);
    if (imageTexture) gl.deleteTexture(imageTexture);
    if (flowTexture) gl.deleteTexture(flowTexture);
    shaders.forEach(shader => gl.deleteShader(shader));
    program = buffer = imageTexture = flowTexture = null; shaders = [];
    flow = null; uploaded = false;
  }
  function fallback(error) {
    failed = true; stop(); markReady(false);
    if (!lost) release();
    if (error) console.warn('Page liquid is using the static section backgrounds.', error);
  }
  function compile(type, source) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('Could not allocate the page liquid shader.');
    shaders.push(shader); gl.shaderSource(shader, source); gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || 'Page liquid compilation failed.');
    return shader;
  }
  function texture(unit) {
    const target = gl.createTexture();
    if (!target) throw new Error('Could not allocate a page liquid texture.');
    gl.activeTexture(unit); gl.bindTexture(gl.TEXTURE_2D, target);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return target;
  }
  function initialize() {
    release(); failed = false;
    program = gl.createProgram();
    if (!program) throw new Error('Could not allocate the page liquid program.');
    gl.attachShader(program, compile(gl.VERTEX_SHADER, sources.vertex));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, sources.fragment));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || 'Page liquid linking failed.');
    gl.useProgram(program);
    buffer = gl.createBuffer();
    if (!buffer) throw new Error('Could not allocate the page liquid geometry.');
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(position); gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    imageTexture = texture(gl.TEXTURE0); flowTexture = texture(gl.TEXTURE1);
    uniforms = Object.fromEntries(['image', 'flow', 'imageSize', 'view', 'region', 'time', 'dpr', 'theme', 'strength', 'pointer', 'clothBend']
      .map(name => [name, gl.getUniformLocation(program, `u_${name}`)]));
    gl.uniform1i(uniforms.image, 0); gl.uniform1i(uniforms.flow, 1);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
  }
  function uploadImage() {
    if (!image.complete || !image.naturalWidth) return false;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, imageTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.uniform2f(uniforms.imageSize, image.naturalWidth, image.naturalHeight);
    uploaded = true; return true;
  }
  function updateLayout() {
    const bounds = canvas.getBoundingClientRect();
    if (bounds.width !== width || bounds.height !== height || !flow) {
      width = bounds.width; height = bounds.height;
      if (!width || !height) return;
      dpr = Math.min(devicePixelRatio || 1, 1.25, Math.sqrt(1_200_000 / (width * height)));
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      flow = createLiquidFlow(width / height);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, flowTexture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, flow.width, flow.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, flow.data);
    }
    // Scroll the last rendered frame with its document region, never over another section.
    const scrollY = window.scrollY || 0;
    const maxScroll = Math.max(0, document.documentElement.scrollHeight - height);
    const canvasTop = Math.max(0, Math.min(scrollY, maxScroll));
    canvas.style.transform = `translateY(${canvasTop}px)`;
    canvasViewportTop = canvasTop - scrollY;
    regions = elements.map(element => liquidRegion(element, width, height, canvasViewportTop)).filter(Boolean);
    layoutDirty = false;
  }
  function drawRegion(region) {
    const [x, y, w, h] = region.clip;
    const sx = canvas.width / width, sy = canvas.height / height;
    const left = Math.floor(x * sx), bottom = Math.floor((height - y - h) * sy);
    gl.scissor(left, bottom, Math.ceil((x + w) * sx) - left, Math.ceil((height - y) * sy) - bottom);
    gl.uniform4f(uniforms.region, ...region.area);
    gl.uniform1f(uniforms.theme, region.theme);
    gl.uniform1f(uniforms.strength, region.strength);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }
  function paint(dt) {
    if (destroyed || lost || failed || document.hidden || !pageActive) return;
    try {
      if (layoutDirty) updateLayout();
      if (!flow || (!uploaded && !uploadImage())) return;
      if (dt && regions.length) {
        time += dt * motionRate;
        const ease = 1 - Math.exp(-3 * dt);
        pointer.x += (pointer.targetX - pointer.x) * ease;
        pointer.y += (pointer.targetY - pointer.y) * ease;
        pointer.strength += (pointer.targetStrength - pointer.strength) * ease;
        clothVelocity += (-clothBend * 65 - clothVelocity * 12) * dt;
        clothBend = Math.max(-1.5, Math.min(1.5, clothBend + clothVelocity * dt));
        flow.step(dt * motionRate, time, pointer);
      }
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, flowTexture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, flow.width, flow.height, gl.RGBA, gl.UNSIGNED_BYTE, flow.data);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uniforms.view, width, height);
      gl.uniform1f(uniforms.time, time);
      gl.uniform1f(uniforms.dpr, canvas.width / width);
      gl.uniform3f(uniforms.pointer, pointer.x, pointer.y, pointer.strength);
      gl.uniform1f(uniforms.clothBend, clothBend);
      gl.disable(gl.SCISSOR_TEST);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.SCISSOR_TEST);
      regions.forEach(drawRegion);
      if (!ready) {
        const error = gl.getError();
        if (error !== gl.NO_ERROR) throw new Error(`Page liquid drawing failed (${error}).`);
        markReady(true);
      }
    } catch (error) { fallback(error); }
  }
  function schedule() {
    if (!destroyed && !lost && !failed && !document.hidden && pageActive && !frame) frame = requestAnimationFrame(tick);
  }
  function tick(now) {
    frame = 0;
    if (document.hidden || !pageActive || destroyed || lost || failed) { lastPaint = null; return; }
    const due = lastPaint === null || now - lastPaint >= 1000 / 30;
    if (layoutDirty || due) {
      const dt = enabled && lastPaint !== null ? Math.min((now - lastPaint) / 1000, .05) : 0;
      paint(dt); lastPaint = now;
    }
    if (enabled && uploaded && regions.length) schedule();
    else stop();
  }
  function invalidate() { layoutDirty = true; schedule(); }
  function setMotion(value) {
    enabled = Boolean(value); stop();
    pointer.targetStrength = 0; pointer.strength = 0;
    schedule();
  }
  function destroy() {
    if (destroyed) return;
    destroyed = true; stop(); resizeObserver.disconnect();
    cleanups.forEach(cleanup => cleanup()); release(); markReady(false);
  }

  try { initialize(); }
  catch (error) { fallback(error); return null; }
  const resizeObserver = new ResizeObserver(invalidate);
  resizeObserver.observe(canvas); resizeObserver.observe(root);
  elements.forEach(element => resizeObserver.observe(element));
  listen(window, 'scroll', () => {
    const y = window.scrollY || 0;
    const delta = Math.max(-180, Math.min(180, y - lastScroll));
    lastScroll = y;
    if (enabled && pageActive && !document.hidden && regions.some(region => region.theme === 3)) {
      clothVelocity = Math.max(-12, Math.min(12, clothVelocity + delta * .045));
    }
    invalidate();
  }, { passive: true });
  listen(window, 'resize', invalidate, { passive: true });
  listen(root, 'pointermove', event => {
    if (!enabled || event.pointerType === 'touch') return;
    const pointerY = event.clientY - canvasViewportTop;
    const inside = regions.some(({ clip: [x, y, w, h] }) =>
      event.clientX >= x && event.clientX <= x + w && pointerY >= y && pointerY <= y + h);
    if (!inside) { pointer.targetStrength = 0; return; }
    pointer.targetX = Math.max(0, Math.min(1, event.clientX / Math.max(width, 1)));
    pointer.targetY = Math.max(0, Math.min(1, pointerY / Math.max(height, 1)));
    pointer.targetStrength = .65;
  }, { passive: true });
  listen(root, 'pointerleave', () => { pointer.targetStrength = 0; });
  listen(document, 'visibilitychange', () => { if (document.hidden) stop(); else invalidate(); });
  listen(window, 'pagehide', event => { if (event.persisted) { pageActive = false; stop(); } else destroy(); });
  listen(window, 'pageshow', () => { pageActive = true; invalidate(); });
  listen(image, 'load', () => { uploaded = false; invalidate(); });
  listen(image, 'error', () => fallback());
  listen(canvas, 'webglcontextlost', event => {
    event.preventDefault(); lost = true; stop(); markReady(false);
    program = buffer = imageTexture = flowTexture = null; shaders = []; flow = null; uploaded = false;
  });
  listen(canvas, 'webglcontextrestored', () => {
    if (destroyed) return;
    lost = false;
    try { initialize(); invalidate(); }
    catch (error) { fallback(error); }
  });
  paint(0); schedule();
  return { setMotion, destroy };
}
