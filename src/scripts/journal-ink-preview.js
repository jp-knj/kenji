import { createEventScope } from './event-scope.js';
import { PREVIEW_MOVE_MS } from '../data/motion.js';
import { createJournalInkTransition } from './journal-ink-transition.js';
import { mountJournalPointerTilt } from './journal-pointer-tilt.js';
import { mountPreviewSticky } from './preview-sticky.js';

/** Native article links select the photograph in the adjacent, sticky panel. */
export function mountJournalPreview(root, { motion = true } = {}) {
  const controls = [...(root?.querySelectorAll('[data-ink-preview-trigger][data-ink-image]') || [])];
  const reveal = root?.querySelector('[data-ink-reveal]');
  const image = root?.querySelector('[data-journal-preview-image]');
  const previewLink = root?.querySelector('[data-journal-preview-link]');
  const caption = root?.querySelector('[data-journal-preview-caption]');
  const canvas = root?.querySelector('[data-journal-ink-transition]');
  if (!controls.length || !reveal || !image) return null;

  const desktop = matchMedia('(min-width: 1024px)');
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const showcase = root.dataset.journalVariant === 'showcase';
  const fixedFrame = root.dataset.localHover !== undefined;
  const stage = showcase && !fixedFrame ? root.querySelector('[data-journal-paper-trigger]') : null;
  const section = showcase ? root.closest('[data-journal-section]') : null;
  const heading = section?.querySelector('[data-journal-sticky-heading]');
  const tilt = mountJournalPointerTilt(root, section, stage, { motion });
  const images = new Map();
  const events = createEventScope();
  const listen = events.on;
  let enabled = Boolean(motion), destroyed = false, touchInput = false;
  let selected = controls.find(control => control.dataset.inkImage === image.getAttribute('src')) || controls[0];
  let request = 0, transition, attemptedTransition = false, hovered = null;
  let swapAnimation;
  let swapTimer = 0, lastSwap = -Infinity;
  const motionAllowed = () => enabled && !reduced.matches;

  function markSelected() {
    image.dataset.printOriginal = selected.dataset.inkOriginal || '';
    if (caption) caption.textContent = selected.dataset.inkTitle;
    for (const control of controls) {
      if (desktop.matches && root.dataset.previewReady === 'true' && control === selected) control.dataset.active = 'true';
      else delete control.dataset.active;
    }
    // Follow the committed photograph, including during delayed or failed loads.
    // Keep native anchor behavior for keyboard, modifier clicks and new tabs.
    if (previewLink) {
      previewLink.dataset.vtImage = selected.getAttribute('target') === '_blank' ? '' : selected.getAttribute('href');
      for (const name of ['href', 'target', 'rel']) {
        const value = selected.getAttribute(name);
        if (value !== null) previewLink.setAttribute(name, value);
        else previewLink.removeAttribute(name);
      }
      const suffix = selected.getAttribute('target') === '_blank' ? '（新しいタブで開く）' : '';
      previewLink.setAttribute('aria-label', `${selected.dataset.inkTitle}${suffix}`);
    }
  }
  listen(window, 'siteviewtransitionprepare', event => {
    if (event.detail?.section !== section) return;
    const control = controls.find(item => item.getAttribute('href') === event.detail.key);
    if (!control) return;
    request++; resetSwap(); transition?.finish();
    selected = control;
    image.dataset.printColor = control.dataset.inkColor || 'false';
    if (image.getAttribute('src') !== control.dataset.inkImage) {
      // The native cover is already printed, including before the GPU is ready.
      image.closest?.('[data-print-ready]')?.removeAttribute('data-print-ready');
      image.src = control.dataset.inkImage;
    }
    markSelected();
  });
  function syncMode() {
    tilt?.reset();
    request++; transition?.finish(); resetSwap(); resetHover();
    root.dataset.previewReady = String(desktop.matches && root.dataset.previewFailed !== 'true');
    measureHeading(); syncPaperMotion();
    markSelected();
  }
  function measureHeading() {
    if (!heading || destroyed) return;
    if (desktop.matches) section.style.setProperty('--journal-sticky-height', `${heading.getBoundingClientRect().height}px`);
    else section.style.removeProperty('--journal-sticky-height');
  }
  function syncPaperMotion() {
    if (!showcase) return;
    root.dataset.paperMotion = String(!fixedFrame && motionAllowed() && desktop.matches && fine.matches && !document.hidden);
    if (root.dataset.paperMotion !== 'true') resetHover();
  }
  function movePaper(target, event) {
    if (tilt) return;
    if (!stage || root.dataset.paperMotion !== 'true' || root.dataset.previewReady !== 'true' || event.pointerType === 'touch') return;
    if (!Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return;
    // Measure the stationary stage or link, never the tilted image itself.
    const box = target.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const x = Math.max(-1, Math.min(1, (event.clientX - box.left) / box.width * 2 - 1));
    const y = Math.max(-1, Math.min(1, (event.clientY - box.top) / box.height * 2 - 1));
    reveal.style.setProperty('--paper-x', `${x * 8}px`);
    reveal.style.setProperty('--paper-y', `${y * 6}px`);
    reveal.style.setProperty('--paper-rotate-x', `${-y * 3}deg`);
    reveal.style.setProperty('--paper-rotate-y', `${x * 4}deg`);
  }
  function resetHover() {
    if (hovered) {
      hovered.style.removeProperty('--entry-x'); hovered.style.removeProperty('--entry-y');
      hovered = null;
    }
    if (showcase) for (const name of ['--paper-x', '--paper-y', '--paper-rotate-x', '--paper-rotate-y']) reveal.style.removeProperty(name);
  }
  function resetSwap() {
    clearTimeout(swapTimer); swapTimer = 0;
    swapAnimation?.cancel();
    swapAnimation = undefined;
  }
  function moveImage(direction) {
    resetSwap();
    if (fixedFrame || !showcase || !motionAllowed() || !desktop.matches || document.hidden || !reveal.animate) return;
    // Follow the selected row's direction while keeping the sticky stage and tilt intact.
    const animation = reveal.animate([
      { translate: `0 ${direction > 0 ? -14 : 14}px` },
      { translate: '0 0' },
    ], { duration: PREVIEW_MOVE_MS, easing: 'cubic-bezier(.22,.61,.36,1)' });
    swapAnimation = animation;
    animation.onfinish = () => { if (swapAnimation === animation) swapAnimation = undefined; };
  }
  function moveCopy(control, event) {
    if (fixedFrame || !motionAllowed() || !desktop.matches || !fine.matches || event.pointerType === 'touch') return;
    if (!Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return;
    const row = control.getBoundingClientRect();
    if (!showcase) {
      hovered = control;
      control.style.setProperty('--entry-x', `${((event.clientX - row.left) / row.width - .5) * 8}px`);
      control.style.setProperty('--entry-y', `${((event.clientY - row.top) / row.height - .5) * 5}px`);
    }
    movePaper(control, event);
  }
  if (stage) {
    listen(stage, 'pointerenter', event => movePaper(stage, event), { passive: true });
    listen(stage, 'pointermove', event => movePaper(stage, event), { passive: true });
    listen(stage, 'pointerleave', resetHover);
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
    clearTimeout(swapTimer); swapTimer = 0;
    const version = ++request, url = control.dataset.inkImage;
    if (url === image.getAttribute('src') && root.dataset.previewFailed !== 'true') {
      selected = control; markSelected(); return;
    }
    try {
      const nextImage = await loadImage(url);
      if (destroyed || !desktop.matches || version !== request) return;
      const commit = async () => {
        swapTimer = 0;
        if (destroyed || !desktop.matches || version !== request) return;
        const direction = controls.indexOf(control) >= controls.indexOf(selected) ? 1 : -1;
        if (!showcase && motionAllowed() && !document.hidden) {
          if (!attemptedTransition) { transition = createJournalInkTransition(canvas); attemptedTransition = true; }
          const started = transition?.start(image, nextImage, direction, () => !destroyed && desktop.matches && version === request);
          if (started && typeof started.then === 'function') {
            await started;
            if (destroyed || !desktop.matches || version !== request) return;
          }
        } else transition?.finish();
        if (showcase) image.dataset.printRevealDirection = String(fixedFrame ? 0 : direction);
        image.dataset.printColor = control.dataset.inkColor || 'false';
        image.src = url;
        selected = control;
        delete root.dataset.previewFailed;
        root.dataset.previewReady = 'true';
        markSelected();
        lastSwap = performance.now();
        moveImage(direction);
      };
      // Coalesce rapid hovering, including reduced-motion mode, to avoid a flashing
      // sequence of photographs. Keep only the latest requested image.
      const delay = showcase ? Math.max(0, 400 - (performance.now() - lastSwap)) : 0;
      if (delay) swapTimer = setTimeout(commit, delay);
      else commit();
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
  listen(fine, 'change', () => { resetHover(); syncPaperMotion(); });
  listen(reduced, 'change', () => { resetHover(); resetSwap(); transition?.finish(); syncPaperMotion(); });
  listen(window, 'scroll', resetHover, { passive: true });
  listen(window, 'resize', () => { resetHover(); resetSwap(); transition?.finish(); measureHeading(); }, { passive: true });
  listen(window, 'blur', () => { resetHover(); resetSwap(); });
  listen(window, 'pageshow', () => { resetHover(); measureHeading(); syncPaperMotion(); });
  listen(document, 'visibilitychange', () => { if (document.hidden) { resetHover(); resetSwap(); transition?.finish(); } syncPaperMotion(); });
  listen(image, 'error', () => {
    tilt?.reset();
    request++; transition?.finish(); resetSwap(); resetHover();
    root.dataset.previewFailed = 'true';
    root.dataset.previewReady = 'false';
    markSelected();
  });
  listen(window, 'pagehide', event => { if (!event.persisted) destroy(); else { resetHover(); resetSwap(); transition?.finish(); } });

  function setMotion(value) {
    enabled = Boolean(value);
    tilt?.setMotion(value);
    if (!enabled) { resetHover(); resetSwap(); transition?.finish(); }
    syncPaperMotion();
  }
  function destroy() {
    if (destroyed) return;
    destroyed = true; request++; resetHover(); resetSwap(); transition?.destroy();
    tilt?.destroy();
    sticky?.destroy();
    events.dispose(); images.clear();
    for (const control of controls) delete control.dataset.active;
    delete root.dataset.previewReady;
    delete root.dataset.previewFailed;
    delete root.dataset.paperMotion;
    section?.style.removeProperty('--journal-sticky-height');
  }
  if (heading && typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(measureHeading);
    observer.observe(heading);
    events.add(() => observer.disconnect());
  }
  if (image.complete && !image.naturalWidth) root.dataset.previewFailed = 'true';
  syncMode();
  const sticky = showcase ? mountPreviewSticky(root.querySelector('.journal-preview-stage'), { heading, keepVisible:true }) : null;
  return { setMotion, destroy };
}
