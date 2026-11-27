/** Live profile HTML rendered through the native HTML-in-Canvas 2D API.
 * The original content subtree moves into this canvas; it is never cloned,
 * serialized, rebuilt with fillText, or hidden from assistive technology.
 * The landscape keeps its WebGL/Canvas2D backend beneath this transparent UI.
 * https://developer.chrome.com/docs/web-platform/html-in-canvas/2d
 */
export function createProfileHTMLSurface(root, stage) {
  const content = root.querySelector('.kp-content');
  if (!content) return null;
  const canvas = document.createElement('canvas');
  canvas.className = 'kp-html-canvas';
  canvas.setAttribute('content', 'drawable');
  let context = null;
  try { context = canvas.getContext('2d', {alpha: true}); } catch { /* Ordinary HTML remains. */ }
  const supported = canvas.content === 'drawable'
    && typeof context?.drawElementImage === 'function'
    && typeof canvas.requestPaint === 'function';
  const originalStyle = content.getAttribute('style');
  const abort = new AbortController();
  const on = (target, name, listener) => target.addEventListener(name, listener, {signal: abort.signal});
  let attached = false, failed = false, destroyed = false, active = false;
  let width = 0, height = 0, dirty = true, pending = false, paints = 0;
  let scheduled = 0, watchdog = 0, lastPaint = -Infinity;
  const interval = 1000 / 30;
  const focused = () => content.contains(document.activeElement) ? document.activeElement : null;

  function clearTimers() {
    clearTimeout(scheduled); clearTimeout(watchdog); scheduled = watchdog = 0;
  }
  function restore(reason) {
    const focus = focused();
    clearTimers(); pending = false; dirty = true;
    content.removeAttribute('drawable');
    if (attached) stage.append(content);
    canvas.remove(); attached = false;
    canvas.width = canvas.height = 1;
    if (originalStyle === null) content.removeAttribute('style');
    else content.setAttribute('style', originalStyle);
    root.dataset.profileHtml = 'dom';
    if (reason) root.dataset.profileHtmlFallback = reason;
    focus?.focus({preventScroll: true});
  }
  function fallback(reason) { failed = true; restore(reason); }
  function usable() { return attached && active && !destroyed && !document.hidden; }
  function request() {
    if (!usable() || !dirty || pending) return;
    const delay = interval - (performance.now() - lastPaint);
    if (delay > 0) {
      if (!scheduled) scheduled = setTimeout(() => { scheduled = 0; request(); }, Math.max(1, delay));
      return;
    }
    pending = true;
    // A partially implemented API must never leave the real content invisible.
    if (!watchdog) watchdog = setTimeout(() => { watchdog = 0; if (usable() && pending) fallback('paint-timeout'); }, 1200);
    try { canvas.requestPaint(); } catch { fallback('request-paint-failed'); }
  }
  function invalidate() { dirty = true; request(); }
  function paint() {
    if (!usable()) { dirty = true; return; }
    if (performance.now() - lastPaint < interval - .1) { pending = false; invalidate(); return; }
    try {
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, canvas.width, canvas.height);
      // The 2D API updates hit-testing and accessibility bounds automatically.
      // Draw the complete subtree once: headings, paragraphs, links and buttons.
      context.drawElementImage(content, 0, 0, canvas.width, canvas.height);
      if (!paints) {
        const pixels = context.getImageData(0, 0, canvas.width, Math.min(canvas.height, Math.ceil(120 * canvas.height / height))).data;
        if (!pixels.some((v, i) => i % 4 === 3 && v > 0)) throw new Error('Empty native HTML paint');
      }
      paints++; lastPaint = performance.now(); dirty = pending = false;
      clearTimers(); root.dataset.profileHtmlPaints = String(paints);
    } catch { fallback('paint-failed'); }
  }
  on(canvas, 'paint', paint);
  on(canvas, 'contextlost', () => fallback('context-lost'));
  // These also repaint while the shared animation is paused.
  for (const name of ['focusin', 'focusout', 'pointerover', 'pointerout', 'pointerdown', 'pointerup', 'input']) on(content, name, invalidate);
  root.dataset.profileHtml = 'dom';
  if (!supported) root.dataset.profileHtmlFallback = 'unsupported';

  function sync({width: nextWidth, height: nextHeight, dpr, available, visible}) {
    if (destroyed) return;
    active = Boolean(available && visible);
    if (!available) { if (attached) restore('landscape-unavailable'); return; }
    if (!supported || failed) return;
    if (!active) { clearTimers(); pending = false; return; }
    if (!(nextWidth > 0 && nextHeight > 0)) return;
    const ratio = Math.min(2, Math.max(1, dpr || 1));
    const pixelWidth = Math.max(1, Math.round(nextWidth * ratio)), pixelHeight = Math.max(1, Math.round(nextHeight * ratio));
    // Keep text at its full pixel density; use DOM rather than downsampling it.
    if (pixelWidth * pixelHeight > 8 * 1024 * 1024 || Math.max(pixelWidth, pixelHeight) > 8192) {
      fallback('pixel-budget'); return;
    }
    const resized = width !== nextWidth || height !== nextHeight || canvas.width !== pixelWidth || canvas.height !== pixelHeight;
    width = nextWidth; height = nextHeight;
    if (!attached) {
      const focus = focused();
      content.setAttribute('drawable', '');
      canvas.append(content); stage.append(canvas); attached = true;
      root.dataset.profileHtml = 'html-in-canvas'; delete root.dataset.profileHtmlFallback;
      focus?.focus({preventScroll: true}); dirty = true;
    }
    if (resized) {
      content.style.width = `${width}px`; content.style.height = `${height}px`;
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      dirty = true;
    }
    request();
  }
  return {
    sync, invalidate,
    getState: () => ({renderer: attached ? 'html-in-canvas' : 'dom', paints, active, pending}),
    destroy() {
      if (destroyed) return;
      destroyed = true; active = false; abort.abort(); restore();
      canvas.width = canvas.height = 1;
    },
  };
}
