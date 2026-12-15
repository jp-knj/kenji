import { createEventScope } from './event-scope.js';

/** Keep shared previews available while their adjacent list is being explored. */
export function mountPreviewSticky(stage, { heading, keepVisible = false } = {}) {
  if (!stage) return null;
  const header = document.querySelector('[data-site-header]');
  const events = createEventScope();
  let destroyed = false;
  function measure() {
    if (destroyed) return;
    const headerHeight = header?.getBoundingClientRect().height || 0;
    const preferredTop = headerHeight + (heading?.getBoundingClientRect().height || 0) + 24;
    const { width, height } = stage.getBoundingClientRect();
    const visible = width > 0 && height > 0;
    const fits = preferredTop + height + 24 <= window.innerHeight;
    // A shared image cannot scroll away while the remaining rows still select
    // it. Release the heading first, then let a tall preview reach its bottom
    // before pinning, as with the About introduction.
    if (keepVisible && heading) heading.dataset.previewHeadingSticky = String(!visible || fits);
    const top = keepVisible && !fits
      ? Math.min(headerHeight + 24, window.innerHeight - height - 24)
      : preferredTop;
    stage.style.setProperty('--preview-sticky-top', `${top}px`);
    stage.dataset.previewSticky = String(visible && (keepVisible || fits));
  }
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(measure);
    for (const element of [stage, header, heading]) if (element) observer.observe(element);
    events.add(() => observer.disconnect());
  }
  events.on(window, 'resize', measure, { passive:true });
  events.on(window, 'pageshow', measure);
  measure();
  return {
    destroy() {
      destroyed = true;
      events.dispose();
      delete stage.dataset.previewSticky;
      if (keepVisible && heading) delete heading.dataset.previewHeadingSticky;
      stage.style.removeProperty('--preview-sticky-top');
    },
  };
}
