const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const smooth = (low, high, value) => {
  const t = clamp((value - low) / (high - low), 0, 1);
  return t * t * (3 - 2 * t);
};
const hash = (x, y) => {
  const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return value - Math.floor(value);
};
function noise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const u = smooth(0, 1, x - ix), v = smooth(0, 1, y - iy);
  const a = hash(ix, iy) * (1 - u) + hash(ix + 1, iy) * u;
  const b = hash(ix, iy + 1) * (1 - u) + hash(ix + 1, iy + 1) * u;
  return a * (1 - v) + b * v;
}

/** A decorative preview for native article links; idle and offscreen states do not render. */
export function mountJournalPreview(root, { motion = true } = {}) {
  const controls = [...(root?.querySelectorAll('[data-ink-preview-trigger][data-ink-image]') || [])];
  const reveal = root?.querySelector('[data-ink-reveal]');
  const canvas = root?.querySelector('[data-ink-reveal-canvas]');
  if (!controls.length || !reveal || !canvas) return null;
  const context = canvas.getContext('2d');
  const mask = document.createElement('canvas');
  mask.width = 96; mask.height = 112;
  const maskContext = mask.getContext('2d');
  if (!context || !maskContext) return null;
  const desktop = matchMedia('(min-width: 1024px) and (hover: hover) and (pointer: fine)');
  const maskPixels = maskContext.createImageData(mask.width, mask.height);
  const field = new Float32Array(mask.width * mask.height);
  const edge = new Float32Array(field.length);
  for (let y = 0; y < mask.height; y++) for (let x = 0; x < mask.width; x++) {
    const nx = x / (mask.width - 1) * 2 - 1, ny = y / (mask.height - 1) * 2 - 1;
    const i = y * mask.width + x;
    const grain = noise(x * .035, y * .035) * .65 + noise(x * .11 + 17, y * .11) * .35;
    field[i] = (grain - .5) * .14;
    edge[i] = (1 - smooth(.78, 1, Math.abs(nx))) * (1 - smooth(.82, 1, Math.abs(ny)));
    maskPixels.data.set([255, 255, 255, 0], i * 4);
  }
  let enabled = Boolean(motion), destroyed = false, offscreen = false, pageHidden = false;
  let active = null, hovered = null, focused = null, current = null;
  let amount = 0, target = 0, request = 0, frame = 0, last = null, dirty = true;
  let touchInput = false, pointer = null;
  let originX = .5, originY = .5;
  const images = new Map(), cleanups = [];
  const available = () => !destroyed && desktop.matches && !offscreen && !pageHidden && !document.hidden;
  function listen(element, name, handler, options) {
    element.addEventListener(name, handler, options);
    cleanups.push(() => element.removeEventListener(name, handler, options));
  }
  function stop() { cancelAnimationFrame(frame); frame = 0; last = null; }
  function schedule() {
    if (available() && !frame) frame = requestAnimationFrame(tick);
  }
  function layout() {
    const bounds = root.getBoundingClientRect();
    const width = Math.max(1, Math.min(760, bounds.width - 24, window.innerWidth * .66));
    const height = Math.max(1, Math.min(width * .78, window.innerHeight * .72, bounds.height));
    reveal.style.width = `${width}px`; reveal.style.height = `${height}px`;
    const point = pointer || { x: bounds.left + bounds.width / 2, y: bounds.top + Math.min(bounds.height / 2, height / 2 + 24) };
    const px = point.x - bounds.left, py = point.y - bounds.top;
    const left = clamp(px - width / 2, 12, Math.max(12, bounds.width - width - 12));
    const firstTop = Math.max(0, Math.min(bounds.height - height, 16 - bounds.top));
    const lastTop = Math.max(firstTop, Math.min(bounds.height - height, window.innerHeight - 16 - bounds.top - height));
    const top = clamp(py - height / 2, firstTop, lastTop);
    reveal.style.transform = `translate3d(${left}px,${top}px,0)`;
    originX = clamp((px - left) / width, .03, .97);
    originY = clamp((py - top) / height, .03, .97);
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 1.5);
    const w = Math.round(width * dpr), h = Math.round(height * dpr);
    if (w !== canvas.width || h !== canvas.height) { canvas.width = w; canvas.height = h; }
    dirty = true;
  }
  function locate(control, event) {
    const bounds = control.getBoundingClientRect();
    pointer = {
      x: Number.isFinite(event?.clientX) ? event.clientX : bounds.left + bounds.width / 2,
      y: Number.isFinite(event?.clientY) ? event.clientY : bounds.top + bounds.height / 2,
    };
    layout();
  }
  function loadImage(url) {
    if (!images.has(url)) {
      images.set(url, new Promise((resolve, reject) => {
        const image = new Image();
        image.decoding = 'async';
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('The preview image could not be loaded.'));
        image.src = url;
      }));
    }
    return images.get(url);
  }
  function clearActive() { if (active) delete active.dataset.active; }
  async function show(control) {
    if (!available() || active === control) return;
    clearActive(); active = control; active.dataset.active = 'true';
    amount = target = 0;
    reveal.dataset.visible = 'false';
    stop();
    layout();
    const version = ++request;
    try {
      const image = await loadImage(control.dataset.inkImage);
      if (!available() || version !== request || active !== control) return;
      current = image;
      target = 1; dirty = true; schedule();
    } catch {
      images.delete(control.dataset.inkImage);
      if (version === request) hide();
    }
  }
  function hide() {
    request++; clearActive(); active = null; target = 0;
    if (amount) schedule();
  }
  function reset() {
    hide(); hovered = focused = null; amount = 0;
    reveal.dataset.visible = 'false'; stop();
  }
  function select() {
    const control = hovered || focused;
    if (control) show(control); else hide();
  }
  function cover(image, alpha) {
    const scale = Math.max(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight);
    const w = image.naturalWidth * scale, h = image.naturalHeight * scale;
    context.globalAlpha = alpha;
    context.drawImage(image, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
  }
  function paint() {
    if (!current) return;
    context.clearRect(0, 0, canvas.width, canvas.height);
    if (amount <= .001) return;
    const radius = Math.hypot(Math.max(originX, 1 - originX), Math.max(originY, 1 - originY));
    const reach = -.06 + smooth(0, 1, amount) * (radius + .20);
    for (let y = 0; y < mask.height; y++) for (let x = 0; x < mask.width; x++) {
      const i = y * mask.width + x;
      const distance = Math.hypot(x / (mask.width - 1) - originX, y / (mask.height - 1) - originY) + field[i];
      maskPixels.data[i * 4 + 3] = (1 - smooth(reach - .06, reach + .06, distance)) * edge[i] * 245;
    }
    maskContext.putImageData(maskPixels, 0, 0);
    context.globalCompositeOperation = 'source-over';
    cover(current, 1);
    context.globalAlpha = 1;
    context.globalCompositeOperation = 'destination-in';
    context.drawImage(mask, 0, 0, canvas.width, canvas.height);
    context.globalCompositeOperation = 'source-over';
  }
  function tick(now) {
    frame = 0;
    if (!available()) { last = null; return; }
    const dt = last === null ? 1 / 60 : Math.min((now - last) / 1000, .05);
    last = now;
    const before = amount;
    amount = enabled ? clamp(amount + (target ? dt / .9 : -dt / .5), 0, 1) : target;
    try {
      if (dirty || before !== amount) { paint(); dirty = false; }
    } catch {
      destroy(); // Restore ordinary thumbnails if this browser cannot draw the preview.
      return;
    }
    reveal.dataset.visible = String(amount > .001);
    canvas.style.filter = enabled && amount > 0 && amount < 1 ? `blur(${((1 - amount) * 10).toFixed(2)}px)` : 'none';
    if (amount !== target) schedule(); else last = null;
  }
  for (const control of controls) {
    listen(control, 'pointerenter', event => {
      if (event.pointerType === 'touch') return;
      touchInput = false; hovered = control; locate(control, event); select();
    });
    listen(control, 'pointermove', event => {
      if (event.pointerType === 'touch' || !enabled || active !== control) return;
      locate(control, event); schedule();
    }, { passive: true });
    listen(control, 'pointerleave', () => { if (hovered === control) hovered = null; select(); });
    listen(control, 'focus', () => {
      if (touchInput || !control.matches(':focus-visible')) return;
      focused = control; hovered = null; locate(control); select();
    });
    listen(control, 'blur', () => { if (focused === control) focused = null; select(); });
  }
  // Never intercept click/Enter: a single activation always follows the native link.
  listen(root, 'pointerdown', event => {
    touchInput = event.pointerType === 'touch';
    if (touchInput) reset();
  }, { passive: true });
  listen(root, 'pointercancel', reset);
  listen(window, 'scroll', () => {
    if (focused && available()) { locate(focused); if (amount || target) schedule(); }
    else reset();
  }, { passive: true });
  listen(document, 'keydown', event => {
    touchInput = false;
    if (event.key === 'Escape' && active) { event.preventDefault(); reset(); }
  });
  listen(document, 'visibilitychange', () => { if (document.hidden) reset(); });
  listen(window, 'pagehide', event => {
    if (event.persisted) { pageHidden = true; reset(); } else destroy();
  });
  listen(window, 'pageshow', () => { pageHidden = false; });
  listen(desktop, 'change', () => {
    reset(); root.dataset.previewReady = String(desktop.matches); layout();
  });
  const resize = new ResizeObserver(() => {
    layout(); if (amount || target) schedule();
  });
  resize.observe(root);
  const visibility = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
    offscreen = !entries[0]?.isIntersecting;
    if (offscreen) reset();
  }) : null;
  visibility?.observe(root);
  function setMotion(value) {
    enabled = Boolean(value); dirty = true;
    if (amount || target) schedule();
  }
  function destroy() {
    if (destroyed) return;
    reset(); destroyed = true;
    resize.disconnect(); visibility?.disconnect(); cleanups.forEach(cleanup => cleanup()); images.clear();
    delete root.dataset.previewReady;
    canvas.width = canvas.height = mask.width = mask.height = 1;
  }
  root.dataset.previewReady = String(desktop.matches);
  layout();
  return { setMotion, destroy };
}
