import { createEventScope } from './event-scope.js';
import { createProgram, createLinearTexture } from './webgl-resources.js';
import { createFluidTextTexture } from './fluid-text-texture.js';
import { createPrintField } from './print-field.js';
import { printVertex, printFragment } from './shared-print-shaders.js';

const colors = { blue: ['#2f57d8', '#091d70'], ochre: ['#b58b4b', '#49372b'], red: ['#f0522b', '#6c2927'], paper: ['#f6f3ea', '#f6f3ea'] };
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

async function loadArtwork(source) {
  if (source.tagName.toLowerCase() !== 'svg') {
    await source.decode();
    return source;
  }
  const clone = source.cloneNode(true);
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  [source, ...source.querySelectorAll('*')].forEach((node, index) => {
    const copy = [clone, ...clone.querySelectorAll('*')][index],
      style = getComputedStyle(node);
    for (const name of ['fill', 'stroke', 'stroke-width', 'fill-rule'])
      copy.setAttribute(name, style.getPropertyValue(name));
    copy.removeAttribute('class');
    copy.removeAttribute('style');
  });
  const box = source.viewBox.baseVal;
  clone.setAttribute('width', String(box.width));
  clone.setAttribute('height', String(box.height));
  const url = URL.createObjectURL(
    new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml' }),
  );
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** One WebGL renderer paints complete prints into persistent, element-local surfaces. */
export function mountSharedPrint(root = document, { motion = true } = {}) {
  const elements = [...root.querySelectorAll('[data-shared-print]')];
  if (!elements.length) return null;
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    powerPreference: 'low-power',
  });
  if (!gl) return null;
  let program;
  try {
    program = createProgram(gl, printVertex, printFragment);
  } catch {
    return null;
  }
  const events = createEventScope();
  const uniforms = Object.fromEntries(
    ['source', 'field', 'size', 'grid', 'dpr', 'mode', 'ink', 'shadow'].map((n) => [
      n,
      gl.getUniformLocation(program, `u_${n}`),
    ]),
  );
  const items = elements.map((element) => ({
    element,
    source: element.querySelector('[data-print-source]') || element,
    mode: element.dataset.sharedPrint,
    field: createPrintField(),
    visible: false,
    texture: null,
    fieldTexture: null,
    loading: false,
    failed: false,
    dirty: true,
    layout: null,
    width: 0,
    height: 0,
    artwork: null,
    surface: null,
    presentation: null,
    painted: false,
    revision: 0,
    dpr: 0,
    version: 0,
    lastPointer: -Infinity,
  }));
  let destroyed = false,
    frame = 0,
    active = true,
    enabled = motion,
    paused = false,
    clock = 0,
    lastTime = null;
  const running = () => enabled && !paused && active && !document.hidden;
  const stop = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    lastTime = null;
  };
  function request() {
    if (!destroyed && active && !document.hidden && !frame) frame = requestAnimationFrame(paint);
  }
  function release(item) {
    item.version++;
    item.loading = false;
    if (item.texture) gl.deleteTexture(item.texture);
    if (item.fieldTexture) gl.deleteTexture(item.fieldTexture);
    item.texture = item.fieldTexture = null;
    item.surface?.remove();
    item.surface = item.presentation = null;
    delete item.element.dataset.printReady;
  }
  function invalidate(item) {
    item.dirty = true;
    item.layout = null;
  }
  function measure(item) {
    if (!item.layout) {
      const bounds = item.element.getBoundingClientRect();
      // A tilted preview still needs an untransformed image crop and pixel grid.
      item.layout = item.mode === 'photo' || item.mode === 'paper'
        ? { left: bounds.left, top: bounds.top,
            width: item.element.clientWidth || bounds.width, height: item.element.clientHeight || bounds.height }
        : bounds;
    }
    return item.layout;
  }
  async function prepare(item, rect) {
    if (item.loading || item.failed || destroyed) return;
    item.loading = true;
    const version = ++item.version;
    try {
      if (item.mode === 'text' || item.mode === 'halo') await document.fonts?.ready;
      else if (item.mode !== 'paper' && !item.artwork) {
        const artwork = await loadArtwork(item.source);
        if (destroyed || version !== item.version) return;
        item.artwork = artwork;
      }
      if (destroyed || version !== item.version) return;
      if (!item.visible) return;
      // Resizing while decoding reuses that decode with the latest dimensions.
      // Text/SVG rasters also need the current viewport origin after scrolling.
      if (item.mode !== 'photo' && item.mode !== 'paper') item.layout = null;
      rect = measure(item);
      if (rect.width < 1 || rect.height < 1) return;
      const scale = Math.min(item.mode === 'text' ? 2 : 1.5, 1600 / rect.width);
      let raster;
      if (item.mode === 'paper') {
        // Decorative paper uses the same point shader without loading a photograph.
        raster = document.createElement('canvas');
        raster.width = raster.height = 1;
      } else if (item.mode === 'text' || item.mode === 'halo')
        raster = createFluidTextTexture(item.mode === 'halo' ? item.element : item.source, rect, scale);
      else {
        raster = document.createElement('canvas');
        raster.width = Math.ceil(rect.width * scale);
        raster.height = Math.ceil(rect.height * scale);
        const ctx = raster.getContext('2d');
        if (!ctx) throw new Error('Print source raster unavailable');
        ctx.scale(scale, scale);
        const image = item.artwork;
        if (item.mode === 'photo') {
          const factor = Math.max(rect.width / image.naturalWidth, rect.height / image.naturalHeight);
          const w = image.naturalWidth * factor,
            h = image.naturalHeight * factor;
          ctx.drawImage(
            image,
            (rect.width - w) * Number(item.source.dataset.objectX || 0.5),
            (rect.height - h) * Number(item.source.dataset.objectY || 0.5),
            w,
            h,
          );
        } else {
          const box = item.source.getBoundingClientRect();
          ctx.drawImage(image, box.left - rect.left, box.top - rect.top, box.width, box.height);
        }
      }
      item.texture ||= createLinearTexture(gl);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, item.texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, raster);
      if (!item.fieldTexture) {
        item.fieldTexture = createLinearTexture(gl, gl.TEXTURE1);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RG32F,
          item.field.size,
          item.field.size,
          0,
          gl.RG,
          gl.FLOAT,
          item.field.data,
        );
      }
      item.width = rect.width;
      item.height = rect.height;
      item.dirty = false;
      item.painted = false;
      request();
    } catch (error) {
      if (destroyed || version !== item.version) return;
      item.failed = true;
      release(item);
      console.warn('Print unavailable.', error);
    } finally {
      if (version === item.version) item.loading = false;
    }
  }
  function paint(now) {
    frame = 0;
    if (destroyed || !active || document.hidden) return;
    if (running() && lastTime !== null) clock += Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    let animating = false;
    for (const item of items) {
      if (!item.visible || item.failed) continue;
      const rect = measure(item);
      if (rect.width < 1 || rect.height < 1) continue;
      if (item.dirty || item.width !== rect.width || item.height !== rect.height) {
        prepare(item, rect);
        continue;
      }
      if (!item.texture || item.failed) continue;
      const dpr = Math.min(devicePixelRatio || 1, 1.75, Math.sqrt(2200000 / (rect.width * rect.height)));
      const needsPaint = !item.painted || item.field.active || item.dpr !== dpr;
      if (running()) item.field.advance(clock);
      animating ||= item.field.active;
      if (!needsPaint) continue;
      const width = Math.max(1, Math.round(rect.width * dpr));
      const height = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      gl.disable(gl.SCISSOR_TEST);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(program);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.viewport(0, 0, width, height);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, item.texture);
      gl.uniform1i(uniforms.source, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, item.fieldTexture);
      gl.texSubImage2D(
        gl.TEXTURE_2D,
        0,
        0,
        0,
        item.field.size,
        item.field.size,
        gl.RG,
        gl.FLOAT,
        item.field.data,
      );
      gl.uniform1i(uniforms.field, 1);
      const spacing = Math.max(
        Number(item.element.dataset.printSpacing) || (item.mode === 'text' ? 1.8 : 2.7),
        1.2,
        Math.sqrt((rect.width * rect.height) / 125000),
      );
      const columns = Math.ceil(rect.width / spacing),
        rows = Math.ceil(rect.height / spacing);
      const palette = colors[Object.keys(colors).find(name => item.element.classList.contains(`ink-${name}`)) || 'blue'];
      gl.uniform2f(uniforms.size, rect.width, rect.height);
      gl.uniform2i(uniforms.grid, columns, rows);
      gl.uniform1f(uniforms.dpr, dpr);
      gl.uniform1f(uniforms.mode, { hero: 0, photo: 1, text: 2, halo: 3, paper: 4 }[item.mode]);
      gl.uniform3fv(uniforms.ink, rgb(palette[0]));
      gl.uniform3fv(uniforms.shadow, rgb(palette[1]));
      gl.drawArrays(gl.POINTS, 0, columns * rows);
      if (gl.getError() !== gl.NO_ERROR) {
        item.failed = true;
        release(item);
        continue;
      }
      if (!item.surface) {
        const surface = document.createElement('canvas');
        const presentation = surface.getContext('2d');
        if (!presentation) {
          item.failed = true;
          release(item);
          continue;
        }
        surface.className = 'shared-print-layer';
        surface.setAttribute('aria-hidden', 'true');
        item.surface = surface;
        item.presentation = presentation;
        item.element.append(surface);
      }
      if (item.surface.width !== width) item.surface.width = width;
      if (item.surface.height !== height) item.surface.height = height;
      // Copy the successful WebGL frame synchronously, before its buffer is reused.
      // The complete print scrolls with its element even when the main thread is busy.
      item.presentation.clearRect(0, 0, width, height);
      item.presentation.drawImage(canvas, 0, 0);
      item.surface.dataset.printRevision = String(++item.revision);
      item.dpr = dpr;
      item.painted = true;
      item.element.dataset.printReady = 'true';
      item.element.dispatchEvent(new Event('sharedprintpaint', { bubbles: true }));
    }
    if (animating && running()) request();
    else lastTime = null;
  }
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const item = items.find((i) => i.element === entry.target);
        if (entry.isIntersecting && !item.visible) item.layout = null;
        item.visible = entry.isIntersecting;
      }
      request();
    },
    { rootMargin: '150px' },
  );
  const resize = new ResizeObserver((entries) => {
    for (const entry of entries) {
      invalidate(items.find((i) => i.element === entry.target));
    }
    request();
  });
  for (const item of items) {
    observer.observe(item.element);
    resize.observe(item.element);
    if (item.mode === 'photo') {
      events.on(item.source, 'load', () => {
        // Keep the previous complete print until the replacement has decoded and painted.
        item.version++;
        item.loading = false;
        invalidate(item);
        item.failed = false;
        item.artwork = null;
        request();
      });
    }
    const owner = item.element.closest('[data-fluid-surface]');
    const triggerSelector = item.element.dataset.printTriggers || owner?.dataset.fluidTriggers;
    const triggers = triggerSelector
      ? [...root.querySelectorAll(triggerSelector)]
      : [owner || item.element];
    const input = (event, trigger) => {
      if (!running() || !item.visible || item.failed) return;
      if (!Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return;
      if (event.timeStamp - item.lastPointer < 35 && event.type !== 'pointerdown') return;
      item.lastPointer = event.timeStamp;
      const rect = (trigger === owner ? item.element : trigger).getBoundingClientRect();
      const bounds = item.element.getBoundingClientRect();
      const width = item.element.clientWidth || bounds.width, height = item.element.clientHeight || bounds.height;
      if (!(rect.width > 0 && rect.height > 0)) return;
      const fraction = value => Math.max(0, Math.min(1, value));
      const x = fraction((event.clientX - rect.left) / rect.width) * width;
      const y = fraction((event.clientY - rect.top) / rect.height) * height;
      if (event.type === 'pointerdown') item.field.endStroke();
      item.field.stroke(x, y, width, height, clock);
      request();
    };
    for (const trigger of triggers) {
      events.on(trigger, 'pointermove', event => input(event, trigger), { passive: true });
      events.on(trigger, 'pointerdown', event => input(event, trigger), { passive: true });
      for (const name of ['pointerleave', 'pointerup', 'pointercancel'])
        events.on(trigger, name, () => item.field.endStroke(), { passive: true });
      events.on(trigger, 'focusin', () => {
        if (!running() || !item.visible || item.failed) return;
        const rect = trigger.getBoundingClientRect();
        input({type: 'pointerdown', timeStamp: item.lastPointer,
          clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2}, trigger);
      });
    }
  }
  events.add(() => observer.disconnect());
  events.add(() => resize.disconnect());
  events.on(window, 'resize', () => {
    // ResizeObserver invalidates changed content. A viewport/DPR change alone
    // must not restart an unrelated image decode that is still in flight.
    items.forEach(item => { item.layout = null; });
    request();
  }, { passive: true });
  events.on(document, 'visibilitychange', () => {
    stop();
    if (!document.hidden) request();
  });
  if (document.fonts?.addEventListener)
    events.on(document.fonts, 'loadingdone', () => {
      for (const item of items) if (['text', 'halo'].includes(item.mode)) invalidate(item);
      request();
    });
  events.on(canvas, 'webglcontextlost', (event) => {
    event.preventDefault();
    destroy();
  });
  events.on(window, 'pagehide', (event) => {
    if (event.persisted) {
      active = false;
      stop();
    } else destroy();
  });
  events.on(window, 'pageshow', () => {
    active = true;
    request();
  });
  function destroy() {
    if (destroyed) return;
    destroyed = true;
    stop();
    events.dispose();
    items.forEach(release);
    gl.deleteProgram(program);
    canvas.remove();
  }
  request();
  return {
    setMotion(value) {
      enabled = Boolean(value);
      if (!enabled) items.forEach((i) => { i.field.clear(); i.painted = false; });
      stop();
      request();
    },
    setPaused(value) {
      paused = Boolean(value);
      stop();
      request();
    },
    destroy,
  };
}
