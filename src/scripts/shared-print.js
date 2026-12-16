import { createHTMLCanvasTexture, supportsHTMLCanvas, observeRasterSource } from './html-canvas-texture.js';
import { createBandTrail } from './band-trail.js';
import { PLATE_DURATION, easePlate } from './plate-motion.js';
import { createEventScope } from './event-scope.js';
import { createProgram, createLinearTexture } from './webgl-resources.js';
import { createFluidTextTexture } from './fluid-text-texture.js';
import { createPrintField } from './print-field.js';
import { printVertex, printFragment } from './shared-print-shaders.js';
import { embeddedFont } from './svg-font.js';
import { createInkEntrance } from './ink-reveal.js';
import { WATER_TIME_SCALE, IMAGE_TRANSITION_MS, HERO_ENTRANCE } from '../data/motion.js';

const colors = { blue: ['#2f57d8', '#091d70'], ochre: ['#b58b4b', '#49372b'], red: ['#f0522b', '#6c2927'], paper: ['#f6f3ea', '#f6f3ea'] };
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

async function loadArtwork(source) {
  if (source.tagName.toLowerCase() !== 'svg') {
    // Keep the preprinted poster visible; raw photographs are GPU inputs only.
    const image = source.dataset?.printOriginal ? new Image() : source;
    if (image !== source) image.src = source.dataset.printOriginal;
    await image.decode();
    return image;
  }
  const clone = source.cloneNode(true);
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  [source, ...source.querySelectorAll('*')].forEach((node, index) => {
    const copy = [clone, ...clone.querySelectorAll('*')][index],
      style = getComputedStyle(node);
    for (const name of ['fill', 'stroke', 'stroke-width', 'fill-rule', 'font-family', 'font-size', 'font-weight', 'letter-spacing', 'text-anchor', 'dominant-baseline'])
      copy.setAttribute(name, style.getPropertyValue(name));
    // Bake responsive glyph placement, without capturing the entrance animation.
    if (node.hasAttribute('data-glyph-position')) copy.setAttribute('transform', style.transform);
    copy.removeAttribute('class');
    copy.removeAttribute('style');
  });
  const box = source.hasAttribute('data-print-responsive') ? source.getBoundingClientRect() : source.viewBox.baseVal;
  clone.setAttribute('width', String(box.width));
  clone.setAttribute('height', String(box.height));
  if (source.querySelector('text')) {
    const font = await embeddedFont();
    if (font) {
      const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
      style.textContent = `@font-face{font-family:Syne;src:url("${font}") format("woff2");font-weight:400 800}`;
      clone.prepend(style);
    }
  }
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
    ['source', 'previous', 'mix', 'swapDirection', 'sweep', 'field', 'water', 'size', 'grid', 'dpr', 'mode', 'ink', 'shadow', 'intro', 'heroRows', 'artBox', 'screen', 'time', 'pulses[0]'].map((n) => [
      n,
      gl.getUniformLocation(program, `u_${n}`),
    ]),
  );
  const localMotion = document.body.classList?.contains('ink-home') || document.body.classList?.contains('reading-page');
  const items = elements.map((element) => ({
    element,
    source: element.querySelector('[data-print-source]') || element,
    mode: element.dataset.sharedPrint,
    bands: localMotion && element.dataset.sharedPrint === 'photo' ? createBandTrail() : null,
    bandActive: false,
    entrance: createInkEntrance(motion && ['art', 'photo'].includes(element.dataset.sharedPrint) && !!element.closest('[data-ink-roll]') && element.closest('[data-ink-roll]').dataset.inkRoll !== 'none'),
    sweeping: false,
    field: null,
    fieldDirty: false,
    visible: false,
    prewarming: false,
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
    introStart: null,
    introDone: !motion,
    artBox: [0, 0, 1, 1],
    previousTexture: null,
    previousURL: '',
    swapPhase: 0,
    swapStart: null,
    swapDirection: 0,
    pendingSwap: false,
    sourceURL: '',
  }));
  let destroyed = false,
    frame = 0,
    active = true,
    enabled = motion,
    paused = false,
    clock = 0,
    lastTime = null;
  let preload = null;
  let restingFieldTexture = null;
  const running = () => enabled && !paused && active && !document.hidden;
  const coarse = window.matchMedia?.('(pointer: coarse)');
  function clearBands(item) {
    item.bands?.clear();
    if (item.bandActive) item.painted = false;
    item.bandActive = false;
  }
  const stop = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    lastTime = null;
    items.forEach(item => { item.entrance.settle(); clearBands(item); });
  };
  function request() {
    if (!destroyed && active && !document.hidden && !frame) frame = requestAnimationFrame(paint);
  }
  function finishPreload() {
    if (!preload) return;
    const current = preload;
    preload = null;
    for (const item of current.items) {
      item.prewarming = false;
      if (!item.visible && item.capture) invalidate(item);
    }
    current.resolve();
  }
  function checkPreload() {
    if (!preload) return;
    const complete = preload.items.filter(item => item.failed
      || (item.layout && (item.layout.width < 1 || item.layout.height < 1))
      || (item.painted && !item.dirty && !item.loading)).length;
    preload.progress(preload.items.length ? complete / preload.items.length : 1);
    if (complete === preload.items.length) finishPreload();
  }
  function preloadPhotos(progress = () => {}) {
    if (preload) return preload.handle;
    let resolve;
    const ready = new Promise(done => { resolve = done; });
    const handle = { ready, cancel() { if (preload?.handle === handle) finishPreload(); } };
    if (destroyed || !active || document.hidden) { resolve(); return handle; }
    // First-visit loading prepares complete prints below the fold too. Hidden
    // responsive variants have no drawable area and keep their native posters.
    const photos = items.filter(item => {
      if (item.mode !== 'photo') return false;
      const bounds = measure(item);
      return bounds.width > 0 && bounds.height > 0;
    });
    preload = { items: photos, progress, resolve, handle };
    for (const item of photos) {
      item.prewarming = true;
      item.entrance.finish();
      if (item.source.tagName === 'IMG') item.source.loading = 'eager';
    }
    checkPreload();
    if (preload) request();
    return handle;
  }
  function release(item) {
    item.version++;
    item.capture?.destroy(); item.capture = null;
    item.loading = false;
    if (item.texture) gl.deleteTexture(item.texture);
    if (item.previousTexture) gl.deleteTexture(item.previousTexture);
    if (item.fieldTexture) gl.deleteTexture(item.fieldTexture);
    item.texture = item.fieldTexture = item.previousTexture = null;
    item.surface?.remove();
    item.surface = item.presentation = null;
    delete item.element.dataset.printReady;
  }
  function invalidate(item) {
    if (item.capture && item.loading) { item.capture.destroy(); item.capture = null; item.version++; item.loading = false; }
    item.dirty = true;
    item.layout = null;
    // Crossing the mobile breakpoint changes the SVG's two-row glyph placement.
    if (item.mode === 'hero') {
      item.version++;
      item.loading = false;
      item.artwork = null;
    }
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
  function bindField(item) {
    const field = item.field;
    const texture = field ? item.fieldTexture : restingFieldTexture;
    gl.activeTexture(gl.TEXTURE1);
    if (!texture) {
      const created = createLinearTexture(gl, gl.TEXTURE1);
      if (field) item.fieldTexture = created;
      else restingFieldTexture = created;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, field?.size ?? 1, field?.size ?? 1,
        0, gl.RG, gl.FLOAT, field?.data ?? new Float32Array(2));
    } else {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      if (field && item.fieldDirty) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0,
        field.size, field.size, gl.RG, gl.FLOAT, field.data);
    }
    item.fieldDirty = false;
  }
  async function prepare(item, rect) {
    if (item.loading || item.failed || destroyed) return;
    item.loading = true;
    const version = ++item.version;
    const outgoingURL = item.sourceURL;
    const swapDirection = Math.sign(Number(item.source.dataset.printRevealDirection) || 0);
    try {
      if (item.mode === 'text' || item.mode === 'halo') await document.fonts?.ready;
      else if (item.mode !== 'paper' && !item.artwork && !supportsHTMLCanvas()) {
        const artwork = await loadArtwork(item.source);
        if (destroyed || version !== item.version) return;
        item.artwork = artwork;
        item.sourceURL = item.source.currentSrc || item.source.src || '';
      }
      if (destroyed || version !== item.version) return;
      if (!item.visible && !item.prewarming) return;
      // Resizing while decoding reuses that decode with the latest dimensions.
      // Text/SVG rasters also need the current viewport origin after scrolling.
      if (item.mode !== 'photo' && item.mode !== 'paper') item.layout = null;
      rect = measure(item);
      if (rect.width < 1 || rect.height < 1) return;
      const scale = Math.min(item.mode === 'text' ? 2 : 1.5, 1600 / rect.width);
      let raster, backend = 'legacy';
      if (item.mode !== 'paper') {
        item.capture?.destroy();
        item.capture = createHTMLCanvasTexture(item.mode === 'halo' ? item.element : item.source, rect, scale, undefined, {
          fill:true, stripFilter:true,
          imageURL:item.source.dataset?.printOriginal,
          fit:['photo', 'art'].includes(item.mode) ? 'cover' : undefined,
          position:`${Number(item.source.dataset?.objectX || .5) * 100}% ${Number(item.source.dataset?.objectY || .5) * 100}%`,
        });
        if (item.capture) {
          const capture = item.capture;
          const success = await capture.ready;
          if (destroyed || version !== item.version) return;
          if (success) { raster = capture.image; backend = 'html-in-canvas'; }
          item.capture = null;
        }
        if ((!item.visible && !item.prewarming) || document.hidden || !active) return;
        if (!raster && !['text', 'halo'].includes(item.mode) && !item.artwork) {
          item.artwork = await loadArtwork(item.source);
          if (destroyed || version !== item.version) return;
        }
        if (!['text', 'halo'].includes(item.mode)) item.sourceURL = item.source.currentSrc || item.source.src || '';
      }
      if (raster) {
        // The native snapshot already contains the exact cropped DOM pixels.
      } else if (item.mode === 'paper') {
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
        if (item.mode === 'photo' || item.mode === 'art') {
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
          item.artBox = [box.left - rect.left, box.top - rect.top, box.width, box.height];
          ctx.drawImage(image, box.left - rect.left, box.top - rect.top, box.width, box.height);
        }
      }
      if (item.pendingSwap && item.texture && running()) {
        const reverse = item.bands && item.previousTexture && item.previousURL === item.sourceURL;
        item.previousURL = outgoingURL;
        item.swapPhase = reverse ? 1 - item.swapPhase : 0;
        item.swapDirection = item.bands ? (reverse ? -item.swapDirection : 1) : swapDirection;
        if (item.previousTexture) gl.deleteTexture(item.previousTexture);
        item.previousTexture = item.texture;
        item.texture = null;
        item.swapStart = null;
      }
      item.pendingSwap = false;
      item.texture ||= createLinearTexture(gl);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, item.texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, raster);
      item.rasterSource = backend;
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
      checkPreload();
    }
  }
  function paint(now) {
    frame = 0;
    if (destroyed || !active || document.hidden) return;
    if (running() && lastTime !== null) clock += Math.min(0.05, (now - lastTime) / 1000) * WATER_TIME_SCALE;
    lastTime = now;
    let animating = false;
    for (const item of items) {
      if ((!item.visible && !item.prewarming) || item.failed) continue;
      const rect = measure(item);
      if (rect.width < 1 || rect.height < 1) continue;
      if (item.dirty || item.width !== rect.width || item.height !== rect.height) {
        prepare(item, rect);
        continue;
      }
      if (!item.texture || item.failed) continue;
      const dpr = Math.min(devicePixelRatio || 1, 1.75, Math.sqrt(2200000 / (rect.width * rect.height)));
      const entranceState = document.documentElement?.dataset?.heroEntrance;
      if (item.mode === 'hero' && entranceState === 'skipped' && !item.introDone) {
        item.introDone = true;
        item.painted = false;
      }
      const entranceCovered = item.mode === 'hero' && (entranceState === 'waiting'
        || ['entering', 'active'].includes(document.documentElement?.dataset?.vtState));
      if (item.mode === 'hero' && item.introStart === null && !entranceCovered) {
        const start = Number(document.documentElement?.dataset?.heroEntranceStart);
        item.introStart = Number.isFinite(start) ? start : now;
      }
      const intro = item.mode === 'hero' && !item.introDone && running()
        ? entranceCovered ? 0 : Math.min(1, (now - item.introStart) / HERO_ENTRANCE.duration) : 1;
      const introducing = intro < 1;
      let mix = 1;
      if (item.previousTexture && running()) {
        const duration = item.bands ? PLATE_DURATION : IMAGE_TRANSITION_MS;
        item.swapStart ??= now - item.swapPhase * duration;
        item.swapPhase = Math.min(1, (now - item.swapStart) / duration);
        mix = item.bands ? easePlate(item.swapPhase) : item.swapPhase;
      }
      const blending = mix < 1;
      if (!running()) item.entrance.finish();
      const sweep = item.entrance.sweep(now);
      const sweepStrength = sweep[1] * (coarse?.matches ? .6 : 1);
      const sweeping = sweepStrength > 0;
      const bands = running() && item.bands?.active(now);
      // Paint one resting frame after the last band, even when all other effects are idle.
      const needsPaint = bands || item.bandActive || !item.painted || item.field?.active || item.dpr !== dpr || introducing || !!item.previousTexture || item.sweeping || sweeping || (item.mode === 'hero' && !item.introDone);
      item.sweeping = sweeping;
      item.bandActive = bands;
      if (item.mode === 'hero' && !introducing) item.introDone = true;
      if (running() && item.field?.advance(clock)) item.fieldDirty = true;
      animating ||= bands || item.field?.active || (introducing && !entranceCovered) || blending || sweeping;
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
      gl.uniform1i(uniforms.screen, item.bands ? 1 : 0);
      gl.uniform1f(uniforms.time, bands ? now / 1000 : -1);
      if (bands) gl.uniform4fv(uniforms['pulses[0]'], item.bands.history);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, item.previousTexture || item.texture);
      gl.uniform1i(uniforms.previous, 2);
      gl.uniform1f(uniforms.mix, mix);
      gl.uniform1f(uniforms.swapDirection, item.swapDirection);
      gl.uniform2f(uniforms.sweep, sweep[0], sweepStrength);
      try { bindField(item); }
      catch { item.failed = true; release(item); continue; }
      gl.uniform1i(uniforms.field, 1);
      gl.uniform1i(uniforms.water, item.field?.active ? 1 : 0);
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
      gl.uniform1f(uniforms.mode, item.source.dataset?.printColor === 'true' ? -1 : { art: -1, hero: 0, photo: 1, text: 2, halo: 3, paper: 4 }[item.mode]);
      gl.uniform1f(uniforms.intro, intro);
      gl.uniform1f(uniforms.heroRows, item.mode === 'hero' && item.artBox[3] / item.artBox[2] > .5 ? 2 : 1);
      gl.uniform4fv(uniforms.artBox, item.artBox);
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
      if (item.mode !== 'paper') item.surface.dataset.rasterSource = item.rasterSource;
      item.surface.dataset.printRevision = String(++item.revision);
      item.dpr = dpr;
      item.painted = true;
      item.element.dataset.printReady = 'true';
      if (!blending && item.previousTexture) {
        gl.deleteTexture(item.previousTexture); item.previousTexture = null;
      }
      item.element.dispatchEvent(new Event('sharedprintpaint', { bubbles: true }));
    }
    checkPreload();
    if (animating && running()) request();
    else lastTime = null;
  }
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const item = items.find((i) => i.element === entry.target);
        if (entry.isIntersecting && !item.visible) item.layout = null;
        item.visible = entry.isIntersecting;
        item.entrance.observe(item.visible, entry.intersectionRatio ?? 1);
        if (!item.visible) {
          if (item.capture && !item.prewarming) invalidate(item);
          clearBands(item);
          if (item.sweeping) item.painted = false;
          item.sweeping = false;
        }
      }
      request();
    },
    { rootMargin: '0px', threshold: [0, .18] },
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
    events.add(observeRasterSource(item.source, () => {
      invalidate(item); item.failed = false; item.artwork = null; request();
    }));
    if (item.mode === 'photo') {
      events.on(item.source, 'load', () => {
        clearBands(item);
        // Keep the previous complete print until the replacement has decoded and painted.
        item.version++;
        item.loading = false;
        invalidate(item);
        item.failed = false;
        item.artwork = null;
        item.pendingSwap = item.sourceURL !== (item.source.currentSrc || item.source.src || '');
        request();
      });
    }
    const owner = item.element.closest('[data-print-surface]');
    // Only the photo itself accepts band input. Journal rows still select images.
    if (item.bands) {
      const target = owner || item.element;
      const cancel = () => { clearBands(item); request(); };
      const point = event => {
        if (!running() || !item.visible || item.failed) return;
        if (event.pointerType === 'touch' && event.type !== 'pointerdown') { cancel(); return; }
        if (item.bands.sample(event, item.element.getBoundingClientRect())) request();
      };
      for (const name of ['pointerenter', 'pointermove', 'pointerdown'])
        events.on(target, name, point, { passive:true });
      events.on(target, 'pointercancel', cancel);
      continue;
    }
    // Keep the footer paper and the type halo still beside local image gestures.
    if (localMotion && (item.mode === 'paper' || item.mode === 'halo')) continue;
    const triggerSelector = item.element.dataset.printTriggers;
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
      // Most Home prints only use horizontal bands; allocate a water simulation
      // only when an interaction actually needs one.
      item.field ||= createPrintField();
      if (event.type === 'pointerdown') item.field.endStroke();
      item.field.stroke(x, y, width, height, clock);
      item.fieldDirty = true;
      request();
    };
    for (const trigger of triggers) {
      events.on(trigger, 'pointermove', event => input(event, trigger), { passive: true });
      events.on(trigger, 'pointerdown', event => input(event, trigger), { passive: true });
      for (const name of ['pointerleave', 'pointerup', 'pointercancel'])
        events.on(trigger, name, () => item.field?.endStroke(), { passive: true });
      events.on(trigger, 'focusin', () => {
        if (!running() || !item.visible || item.failed) return;
        const rect = trigger.getBoundingClientRect();
        input({type: 'pointerdown', timeStamp: item.lastPointer,
          clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2}, trigger);
      });
    }
  }
  if (localMotion) {
    const cancel = () => {
      let redraw = false;
      for (const item of items) {
        if (!item.bands) continue;
        redraw ||= item.bandActive;
        clearBands(item);
      }
      if (redraw) request();
    };
    for (const name of ['scroll', 'blur', 'focusin']) events.on(window, name, cancel, { passive:true });
  }
  events.add(() => observer.disconnect());
  events.add(() => resize.disconnect());
  events.on(window, 'resize', () => {
    // ResizeObserver invalidates changed content. A viewport/DPR change alone
    // must not restart an unrelated image decode that is still in flight.
    items.forEach(item => { item.entrance.settle(); clearBands(item); });
    items.forEach(item => { item.layout = null; });
    request();
  }, { passive: true });
  events.on(document, 'visibilitychange', () => {
    if (document.hidden) finishPreload();
    stop();
    if (document.hidden) items.forEach(item => { if (item.capture) invalidate(item); });
    else request();
  });
  events.on(window, 'siteviewtransitionstatechange', () => {
    // A page transition can cover the Hero. Start its clock only when it is revealed.
    if (['entering', 'active'].includes(document.documentElement?.dataset?.vtState))
      items.forEach(item => { if (item.mode === 'hero' && !item.introDone) item.introStart = null; });
    request();
  });
  events.on(window, 'heroentrancestatechange', request);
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
    finishPreload();
    if (event.persisted) {
      active = false;
      items.forEach(item => { if (item.capture) invalidate(item); });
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
    finishPreload();
    stop();
    events.dispose();
    items.forEach(release);
    if (restingFieldTexture) gl.deleteTexture(restingFieldTexture);
    restingFieldTexture = null;
    gl.deleteProgram(program);
    canvas.remove();
  }
  request();
  return {
    preloadPhotos,
    setMotion(value) {
      enabled = Boolean(value);
      if (!enabled) items.forEach((i) => { i.field?.clear(); i.fieldDirty = Boolean(i.field); i.painted = false; i.introDone = true; i.entrance.finish(); });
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
