import { createEventScope } from './event-scope.js';

/** Let a tall introduction scroll into view before its bottom stays in place. */
export function mountAboutSticky(root = document) {
  const copy = root.querySelector('.about-copy-sticky');
  if (!copy || typeof ResizeObserver !== 'function') return;
  const header = root.querySelector('[data-site-header]');
  const desktop = matchMedia('(min-width:1001px)');
  const events = createEventScope();
  function measure() {
    if (!desktop.matches) {
      copy.style.removeProperty('--about-sticky-top');
      return;
    }
    const headerHeight = header?.getBoundingClientRect().height || 0;
    const height = copy.getBoundingClientRect().height;
    const top = Math.min(headerHeight, innerHeight - height - 24);
    copy.style.setProperty('--about-sticky-top', `${top}px`);
  }
  const resize = new ResizeObserver(measure);
  resize.observe(copy);
  if (header) resize.observe(header);
  events.add(() => resize.disconnect());
  events.on(window, 'resize', measure, { passive:true });
  events.on(desktop, 'change', measure);
  events.on(window, 'pageshow', measure);
  events.on(window, 'pagehide', event => { if (!event.persisted) events.dispose(); });
  measure();
}
