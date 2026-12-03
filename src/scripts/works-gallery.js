/** Progressive reveals and a small pointer response; links keep native navigation. */
export function mountWorksGallery(root, { motion = true } = {}) {
  const items = [...(root?.querySelectorAll('[data-work-item]') || [])];
  if (!root || !items.length) return null;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  const cleanups = [];
  let enabled = Boolean(motion), destroyed = false, observer;
  let frame = 0, pending = null, activeLink = null;
  const canMove = () => enabled && !reduced.matches && fine.matches && !document.hidden;

  function listen(element, name, handler, options) {
    element.addEventListener(name, handler, options);
    cleanups.push(() => element.removeEventListener(name, handler, options));
  }
  function reveal(item) {
    item.dataset.workVisible = 'true';
    observer?.unobserve(item);
  }
  function revealVisible() {
    for (const item of items) {
      // Keep items above the viewport revealed after an anchor jump or restoration.
      if (item.getBoundingClientRect().top < innerHeight) reveal(item);
    }
  }
  function revealAll() {
    for (const item of items) reveal(item);
    observer?.disconnect();
    observer = null;
    delete root.dataset.workReady;
  }
  function prepareReveals() {
    if (!enabled || reduced.matches || typeof IntersectionObserver !== 'function') {
      revealAll();
      return;
    }
    try {
      observer = new IntersectionObserver(entries => {
        if (destroyed) return;
        for (const entry of entries) if (entry.isIntersecting) reveal(entry.target);
      }, { threshold: .08, rootMargin: '0px 0px -6% 0px' });
      revealVisible();
      for (const item of items) {
        if (item.dataset.workVisible !== 'true') observer.observe(item);
      }
      // CSS can hide unrevealed items only after observation is safely installed.
      root.dataset.workReady = 'true';
    } catch {
      revealAll();
    }
  }
  function resetPointer() {
    cancelAnimationFrame(frame);
    frame = 0;
    pending = null;
    if (activeLink) {
      for (const property of ['--work-x', '--work-y', '--work-rotate']) activeLink.style.removeProperty(property);
      activeLink = null;
    }
  }
  function paintPointer() {
    frame = 0;
    if (!pending || destroyed || !canMove()) { resetPointer(); return; }
    const { link, x, y } = pending;
    pending = null;
    const visual = link.querySelector('[data-work-visual]') || link;
    const bounds = visual.getBoundingClientRect();
    if (!bounds.width || !bounds.height) { resetPointer(); return; }
    const px = Math.max(-.5, Math.min(.5, (x - bounds.left) / bounds.width - .5));
    const py = Math.max(-.5, Math.min(.5, (y - bounds.top) / bounds.height - .5));
    link.style.setProperty('--work-x', `${(px * 16).toFixed(2)}px`);
    link.style.setProperty('--work-y', `${(py * 16).toFixed(2)}px`);
    link.style.setProperty('--work-rotate', `${(px * 3).toFixed(2)}deg`);
  }
  function move(link, event) {
    if (event.pointerType === 'touch' || !canMove()) return;
    if (!Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return;
    if (activeLink !== link) resetPointer();
    activeLink = link;
    pending = { link, x: event.clientX, y: event.clientY };
    if (!frame) frame = requestAnimationFrame(paintPointer);
  }
  function syncMotion() {
    resetPointer();
    if (!enabled || reduced.matches) revealAll();
    // Reveals are one-shot: turning motion back on never hides content again.
  }
  function setMotion(value) {
    if (destroyed) return;
    enabled = Boolean(value);
    syncMotion();
  }
  function destroy() {
    if (destroyed) return;
    destroyed = true;
    resetPointer();
    revealAll();
    cleanups.forEach(cleanup => cleanup());
  }

  for (const item of items) {
    listen(item, 'focusin', () => { reveal(item); resetPointer(); });
    for (const link of item.querySelectorAll('[data-work-link]')) {
      listen(link, 'pointerenter', event => move(link, event));
      listen(link, 'pointermove', event => move(link, event), { passive: true });
      listen(link, 'pointerleave', resetPointer);
      listen(link, 'pointercancel', resetPointer);
      listen(link, 'blur', resetPointer);
      listen(link, 'pointerdown', event => { if (event.pointerType === 'touch') resetPointer(); }, { passive: true });
    }
  }
  listen(reduced, 'change', syncMotion);
  listen(fine, 'change', resetPointer);
  listen(window, 'blur', resetPointer);
  listen(window, 'scroll', resetPointer, { passive: true });
  listen(window, 'resize', () => { resetPointer(); revealVisible(); }, { passive: true });
  listen(document, 'visibilitychange', () => { if (document.hidden) resetPointer(); });
  listen(window, 'pagehide', event => { if (event.persisted) resetPointer(); else destroy(); });
  listen(window, 'pageshow', event => { if (event.persisted) { syncMotion(); revealVisible(); } });
  prepareReveals();
  return { destroy, setMotion };
}
