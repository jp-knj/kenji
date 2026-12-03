/** One-time viewport reveals; artwork stays still and links keep native navigation. */
export function mountWorksGallery(root, { motion = true } = {}) {
  const items = [...(root?.querySelectorAll('[data-work-item]') || [])];
  if (!root || !items.length) return null;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const cleanups = [];
  let enabled = Boolean(motion), destroyed = false, observer;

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
  function syncMotion() {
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
    revealAll();
    cleanups.forEach(cleanup => cleanup());
  }

  for (const item of items) listen(item, 'focusin', () => reveal(item));
  listen(reduced, 'change', syncMotion);
  listen(window, 'resize', revealVisible, { passive: true });
  listen(window, 'pagehide', event => { if (!event.persisted) destroy(); });
  listen(window, 'pageshow', event => { if (event.persisted) { syncMotion(); revealVisible(); } });
  prepareReveals();
  return { destroy, setMotion };
}
