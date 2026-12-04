import { createJournalInkTransition } from './journal-ink-transition.js';

/** Native links and the visible entry select the photograph in a sticky panel. */
export function mountJournalPreview(root, { motion = true } = {}) {
  const controls = [...(root?.querySelectorAll('[data-ink-preview-trigger][data-ink-image]') || [])];
  const reveal = root?.querySelector('[data-ink-reveal]');
  const image = root?.querySelector('[data-journal-preview-image]');
  const canvas = root?.querySelector('[data-journal-ink-transition]');
  if (!controls.length || !reveal || !image) return null;

  const desktop = matchMedia('(min-width: 1024px)');
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  const images = new Map(), cleanups = [];
  let enabled = Boolean(motion), destroyed = false, touchInput = false, pageActive = true;
  let selected = controls[0], requested = selected, pending = null, hovered = null;
  let request = 0, frame = 0, transition, attemptedTransition = false;

  function listen(element, name, handler, options) {
    element.addEventListener(name, handler, options);
    cleanups.push(() => element.removeEventListener(name, handler, options));
  }
  function inView() {
    const bounds = root.getBoundingClientRect();
    return bounds.width > 0 && bounds.height > 0 && bounds.bottom > 0 && bounds.top < innerHeight;
  }
  const available = () => !destroyed && pageActive && desktop.matches && !document.hidden && inView();
  const keyboardControl = () => controls.find(control => control === document.activeElement && control.matches(':focus-visible'));
  function markSelected() {
    root.dataset.previewMotion = String(enabled && desktop.matches && pageActive && !document.hidden);
    reveal.style.setProperty('--preview-tilt', `${enabled && desktop.matches ? [-6, 0, 6][controls.indexOf(selected) % 3] : 0}deg`);
    for (const control of controls) {
      if (desktop.matches && root.dataset.previewReady === 'true' && control === selected) control.dataset.active = 'true';
      else delete control.dataset.active;
    }
  }
  function suspend() {
    request++; pending = null; requested = selected; hovered = null;
    cancelAnimationFrame(frame); frame = 0;
    transition?.finish();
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
    if (!control || !available() || (requested === control && pending === control)) return;
    const url = control.dataset.inkImage;
    if (url === image.getAttribute('src') && root.dataset.previewFailed !== 'true') {
      if (requested !== control) { request++; pending = null; }
      requested = selected = control; markSelected(); return;
    }
    const version = ++request;
    requested = pending = control;
    try {
      const nextImage = await loadImage(url);
      if (version !== request || requested !== control || !available()) return;
      if (enabled) {
        if (!attemptedTransition) { transition = createJournalInkTransition(canvas); attemptedTransition = true; }
        transition?.start(image, nextImage, controls.indexOf(control) >= controls.indexOf(selected) ? 1 : -1);
      } else transition?.finish();
      image.src = url;
      selected = control;
      delete root.dataset.previewFailed;
      root.dataset.previewReady = 'true';
      markSelected();
    } catch {
      images.delete(url); // Preserve the current photograph and allow a later retry.
      if (version === request) requested = selected;
    } finally {
      if (version === request) pending = null;
    }
  }
  function measure() {
    frame = 0;
    if (!available()) { suspend(); return; }
    const focused = keyboardControl();
    if (focused || hovered) { show(focused || hovered); return; }
    const center = innerHeight / 2;
    let nearest = null, distance = Infinity;
    for (const control of controls) {
      const bounds = control.getBoundingClientRect();
      if (bounds.height <= 0 || bounds.bottom <= 0 || bounds.top >= innerHeight) continue;
      const next = Math.abs(bounds.top + bounds.height / 2 - center);
      if (next < distance) { nearest = control; distance = next; }
    }
    if (nearest && !(nearest === selected && root.dataset.previewFailed === 'true')) show(nearest);
  }
  function schedule() {
    if (!frame && !destroyed && pageActive && desktop.matches && !document.hidden) frame = requestAnimationFrame(measure);
  }
  function syncMode() {
    suspend();
    root.dataset.previewReady = String(desktop.matches && root.dataset.previewFailed !== 'true');
    markSelected(); measure();
  }
  for (const control of controls) {
    listen(control, 'pointerenter', event => {
      if (event.pointerType !== 'mouse' || !fine.matches) return;
      touchInput = false; hovered = control;
      show(keyboardControl() || control);
    });
    listen(control, 'pointerleave', () => { if (hovered === control) hovered = null; });
    listen(control, 'focus', () => {
      if (!touchInput && control.matches(':focus-visible')) { hovered = null; show(control); }
    });
    listen(control, 'blur', schedule);
  }
  // No click, key, or touch gesture is intercepted; each entry remains a native link.
  listen(root, 'pointerdown', event => { touchInput = event.pointerType === 'touch'; if (touchInput) hovered = null; }, { passive: true });
  listen(document, 'keydown', () => { touchInput = false; });
  listen(desktop, 'change', syncMode);
  listen(fine, 'change', () => { hovered = null; schedule(); });
  listen(window, 'scroll', () => { hovered = null; schedule(); }, { passive: true });
  listen(window, 'resize', syncMode, { passive: true });
  listen(document, 'visibilitychange', () => {
    suspend(); markSelected(); if (!document.hidden) measure();
  });
  listen(image, 'error', () => {
    suspend();
    root.dataset.previewFailed = 'true'; root.dataset.previewReady = 'false'; markSelected();
  });
  listen(window, 'pagehide', event => {
    pageActive = false;
    if (!event.persisted) destroy(); else { suspend(); markSelected(); }
  });
  listen(window, 'pageshow', () => { pageActive = true; syncMode(); });

  function setMotion(value) {
    if (destroyed) return;
    enabled = Boolean(value);
    if (!enabled) transition?.finish();
    markSelected();
  }
  function destroy() {
    if (destroyed) return;
    destroyed = true; suspend(); transition?.destroy();
    cleanups.forEach(cleanup => cleanup()); images.clear();
    for (const control of controls) delete control.dataset.active;
    reveal.style.removeProperty('--preview-tilt');
    delete root.dataset.previewReady; delete root.dataset.previewFailed; delete root.dataset.previewMotion;
  }
  if (image.complete && !image.naturalWidth) root.dataset.previewFailed = 'true';
  syncMode();
  return { setMotion, destroy };
}
