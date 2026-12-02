/** Native article links select the photograph in the adjacent, sticky panel. */
export function mountJournalPreview(root, { motion = true } = {}) {
  const controls = [...(root?.querySelectorAll('[data-ink-preview-trigger][data-ink-image]') || [])];
  const reveal = root?.querySelector('[data-ink-reveal]');
  const image = root?.querySelector('[data-journal-preview-image]');
  if (!controls.length || !reveal || !image) return null;

  const desktop = matchMedia('(min-width: 1024px)');
  const images = new Map(), cleanups = [];
  let enabled = Boolean(motion), destroyed = false, touchInput = false;
  let selected = controls[0], request = 0, animation;

  function listen(element, name, handler, options) {
    element.addEventListener(name, handler, options);
    cleanups.push(() => element.removeEventListener(name, handler, options));
  }
  function markSelected() {
    for (const control of controls) {
      if (desktop.matches && root.dataset.previewReady === 'true' && control === selected) control.dataset.active = 'true';
      else delete control.dataset.active;
    }
  }
  function syncMode() {
    request++; animation?.cancel();
    root.dataset.previewReady = String(desktop.matches && root.dataset.previewFailed !== 'true');
    markSelected();
  }
  function loadImage(url) {
    if (!images.has(url)) {
      images.set(url, new Promise((resolve, reject) => {
        const candidate = new Image();
        candidate.decoding = 'async';
        candidate.onload = () => resolve(candidate);
        candidate.onerror = () => reject(new Error('The preview image could not be loaded.'));
        candidate.src = url;
      }));
    }
    return images.get(url);
  }
  async function show(control) {
    if (destroyed || !desktop.matches) return;
    const version = ++request, url = control.dataset.inkImage;
    if (url === image.getAttribute('src') && root.dataset.previewFailed !== 'true') {
      selected = control; markSelected(); return;
    }
    try {
      await loadImage(url);
      if (destroyed || !desktop.matches || version !== request) return;
      image.src = url;
      selected = control;
      delete root.dataset.previewFailed;
      root.dataset.previewReady = 'true';
      markSelected();
      animation?.cancel();
      if (enabled && typeof reveal.animate === 'function') {
        animation = reveal.animate([{ opacity: .6 }, { opacity: 1 }], { duration: 240, easing: 'ease-out' });
      }
    } catch {
      images.delete(url); // Keep the previous photograph and allow a later retry.
    }
  }
  for (const control of controls) {
    listen(control, 'pointerenter', event => {
      if (event.pointerType === 'touch') return;
      touchInput = false; show(control);
    });
    listen(control, 'focus', () => {
      if (!touchInput && control.matches(':focus-visible')) show(control);
    });
  }
  // Single clicks and Enter continue to follow the native article links.
  listen(root, 'pointerdown', event => { touchInput = event.pointerType === 'touch'; }, { passive: true });
  listen(document, 'keydown', () => { touchInput = false; });
  listen(desktop, 'change', syncMode);
  listen(image, 'error', () => {
    request++; animation?.cancel();
    root.dataset.previewFailed = 'true';
    root.dataset.previewReady = 'false';
    markSelected();
  });
  listen(window, 'pagehide', event => { if (!event.persisted) destroy(); });

  function setMotion(value) {
    enabled = Boolean(value);
    if (!enabled) animation?.cancel();
  }
  function destroy() {
    if (destroyed) return;
    destroyed = true; request++; animation?.cancel();
    cleanups.forEach(cleanup => cleanup()); images.clear();
    for (const control of controls) delete control.dataset.active;
    delete root.dataset.previewReady;
    delete root.dataset.previewFailed;
  }
  if (image.complete && !image.naturalWidth) root.dataset.previewFailed = 'true';
  syncMode();
  return { setMotion, destroy };
}
