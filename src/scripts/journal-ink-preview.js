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
  const controls = [...(root?.querySelectorAll('[data-journal-entry][data-ink-image]') || [])];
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
    field[i] = Math.hypot(nx * .96, ny) + (grain - .5) * .34;
    edge[i] = (1 - smooth(.78, 1, Math.abs(nx))) * (1 - smooth(.82, 1, Math.abs(ny)));
    maskPixels.data.set([255, 255, 255, 0], i * 4);
  }
  let enabled = Boolean(motion), destroyed = false, offscreen = false, pageHidden = false;
  let active = null, hovered = null, focused = null, current = null, previous = null;
  let amount = 0, target = 0, blend = 1, request = 0, frame = 0, last = null, dirty = true;
  let touchInput = false;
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
    const bounds = reveal.getBoundingClientRect();
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 1.5);
    const width = Math.max(1, Math.round(bounds.width * dpr));
    const height = Math.max(1, Math.round(bounds.height * dpr));
    if (width !== canvas.width || height !== canvas.height) {
      canvas.width = width; canvas.height = height; dirty = true;
    }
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
    layout();
    const version = ++request;
    try {
      const image = await loadImage(control.dataset.inkImage);
      if (!available() || version !== request || active !== control) return;
      if (image !== current) {
        previous = amount > .01 ? current : null;
        current = image; blend = previous && enabled ? 0 : 1;
      }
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
    hide(); hovered = focused = null; amount = 0; blend = 1; previous = null;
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
    const reach = -.22 + smooth(0, 1, amount) * 1.39;
    for (let i = 0; i < field.length; i++) {
      maskPixels.data[i * 4 + 3] = (1 - smooth(reach - .20, reach + .10, field[i])) * edge[i] * 245;
    }
    maskContext.putImageData(maskPixels, 0, 0);
    context.globalCompositeOperation = 'source-over';
    if (previous && blend < 1) cover(previous, 1);
    cover(current, previous ? blend : 1);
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
    const before = amount, beforeBlend = blend;
    amount = enabled ? clamp(amount + (target ? dt / .9 : -dt / .5), 0, 1) : target;
    blend = enabled ? Math.min(1, blend + dt / .3) : 1;
    try {
      if (dirty || before !== amount || beforeBlend !== blend) { paint(); dirty = false; }
    } catch {
      destroy(); // Restore ordinary thumbnails if this browser cannot draw the preview.
      return;
    }
    if (blend === 1) previous = null;
    reveal.dataset.visible = String(amount > .001);
    canvas.style.filter = enabled && amount > 0 && amount < 1 ? `blur(${((1 - amount) * 10).toFixed(2)}px)` : 'none';
    if (amount !== target || blend !== 1) schedule(); else last = null;
  }
  for (const control of controls) {
    listen(control, 'pointerenter', event => {
      if (event.pointerType === 'touch') return;
      touchInput = false; hovered = control; select();
    });
    listen(control, 'pointerleave', () => { if (hovered === control) hovered = null; select(); });
    listen(control, 'focus', () => {
      if (touchInput || !control.matches(':focus-visible')) return;
      focused = control; hovered = null; select();
    });
    listen(control, 'blur', () => { if (focused === control) focused = null; select(); });
  }
  // Never intercept click/Enter: a single activation always follows the native link.
  listen(root, 'pointerdown', event => {
    touchInput = event.pointerType === 'touch';
    if (touchInput) reset();
  }, { passive: true });
  listen(root, 'pointercancel', reset);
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
  resize.observe(reveal);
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
