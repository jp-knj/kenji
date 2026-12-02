import { createJournalInkTransition } from './journal-ink-transition.js';

/** Native article links select the photograph in the adjacent, sticky panel. */
export function mountJournalPreview(root, { motion = true } = {}) {
  const controls = [...(root?.querySelectorAll('[data-ink-preview-trigger][data-ink-image]') || [])];
  const reveal = root?.querySelector('[data-ink-reveal]');
  const image = root?.querySelector('[data-journal-preview-image]');
  const canvas = root?.querySelector('[data-journal-ink-transition]');
  if (!controls.length || !reveal || !image) return null;

  const desktop = matchMedia('(min-width: 1024px)');
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  const images = new Map(), cleanups = [];
  let enabled = Boolean(motion), destroyed = false, touchInput = false;
  let selected = controls[0], request = 0, transition, attemptedTransition = false, hovered = null;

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
    request++; transition?.finish(); resetHover();
    root.dataset.previewReady = String(desktop.matches && root.dataset.previewFailed !== 'true');
    markSelected();
  }
  function resetHover() {
    if (hovered) {
      hovered.style.removeProperty('--entry-x'); hovered.style.removeProperty('--entry-y');
      hovered = null;
    }
  }
  function moveCopy(control, event) {
    if (!enabled || !desktop.matches || !fine.matches || event.pointerType === 'touch') return;
    if (!Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return;
    const row = control.getBoundingClientRect();
    hovered = control;
    control.style.setProperty('--entry-x', `${((event.clientX - row.left) / row.width - .5) * 8}px`);
    control.style.setProperty('--entry-y', `${((event.clientY - row.top) / row.height - .5) * 5}px`);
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
      const nextImage = await loadImage(url);
      if (destroyed || !desktop.matches || version !== request) return;
      if (enabled && !document.hidden) {
        if (!attemptedTransition) { transition = createJournalInkTransition(canvas); attemptedTransition = true; }
        transition?.start(image, nextImage, controls.indexOf(control) >= controls.indexOf(selected) ? 1 : -1);
      } else transition?.finish();
      image.src = url;
      selected = control;
      delete root.dataset.previewFailed;
      root.dataset.previewReady = 'true';
      markSelected();
    } catch {
      images.delete(url); // Keep the previous photograph and allow a later retry.
    }
  }
  for (const control of controls) {
    listen(control, 'pointerenter', event => {
      if (event.pointerType === 'touch') return;
      touchInput = false; resetHover(); moveCopy(control, event); show(control);
    });
    listen(control, 'pointermove', event => moveCopy(control, event), { passive: true });
    listen(control, 'pointerleave', resetHover);
    listen(control, 'focus', () => {
      if (!touchInput && control.matches(':focus-visible')) { resetHover(); show(control); }
    });
  }
  // Single clicks and Enter continue to follow the native article links.
  listen(root, 'pointerdown', event => { touchInput = event.pointerType === 'touch'; if (touchInput) resetHover(); }, { passive: true });
  listen(document, 'keydown', () => { touchInput = false; });
  listen(desktop, 'change', syncMode);
  listen(fine, 'change', resetHover);
  listen(window, 'scroll', resetHover, { passive: true });
  listen(window, 'resize', () => { resetHover(); transition?.finish(); }, { passive: true });
  listen(document, 'visibilitychange', () => { if (document.hidden) { resetHover(); transition?.finish(); } });
  listen(image, 'error', () => {
    request++; transition?.finish(); resetHover();
    root.dataset.previewFailed = 'true';
    root.dataset.previewReady = 'false';
    markSelected();
  });
  listen(window, 'pagehide', event => { if (!event.persisted) destroy(); else { resetHover(); transition?.finish(); } });

  function setMotion(value) {
    enabled = Boolean(value);
    if (!enabled) { resetHover(); transition?.finish(); }
  }
  function destroy() {
    if (destroyed) return;
    destroyed = true; request++; resetHover(); transition?.destroy();
    cleanups.forEach(cleanup => cleanup()); images.clear();
    for (const control of controls) delete control.dataset.active;
    delete root.dataset.previewReady;
    delete root.dataset.previewFailed;
  }
  if (image.complete && !image.naturalWidth) root.dataset.previewFailed = 'true';
  syncMode();
  return { setMotion, destroy };
}
