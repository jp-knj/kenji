import { createEventScope } from './event-scope.js';

/** Static ink between entrances; a short registration flicker on each new sheet. */
export function mountPaperGrain(root = document) {
  if (typeof IntersectionObserver !== 'function') return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const events = createEventScope();
  const animations = new Map(), pending = new Set();
  const sheets = new Map();
  const transitioning = () => ['entering', 'active'].includes(document.documentElement.dataset.vtState);
  const visibility = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting) continue;
      animations.get(entry.target)?.cancel();
      animations.delete(entry.target); pending.delete(entry.target);
      visibility.unobserve(entry.target);
    }
  });

  function pulse(dots) {
    if (reduced.matches || document.hidden || !dots.animate) return;
    visibility.observe(dots);
    if (transitioning()) { pending.add(dots); return; }
    const animation = dots.animate([
      { opacity:.58, transform:'translateX(0)', offset:0 },
      { opacity:.66, transform:'translateX(-1px)', offset:.18 },
      { opacity:.54, transform:'translateX(1px)', offset:.42 },
      { opacity:.62, transform:'translateX(0)', offset:.68 },
      { opacity:.58, transform:'translateX(0)', offset:1 },
    ], { duration:760, easing:'ease-out' });
    animations.set(dots, animation);
    animation.onfinish = () => { animations.delete(dots); visibility.unobserve(dots); };
  }
  function cancel() {
    animations.forEach(animation => animation.cancel());
    animations.clear(); pending.clear();
    visibility.disconnect();
  }
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      observer.unobserve(entry.target);
      pulse(sheets.get(entry.target));
    }
  }, { threshold:.15 });
  for (const sheet of root.querySelectorAll('[data-paper-grain]')) {
    const surface = sheet.parentElement;
    const heading = [...surface.querySelectorAll('h1, h2')]
      .find(element => element.closest('[data-paper-surface]') === surface);
    const dots = sheet.querySelector('[data-paper-dots]');
    if (heading && dots) { sheets.set(heading, dots); observer.observe(heading); }
  }
  events.on(window, 'siteviewtransitionstatechange', () => {
    if (transitioning()) return;
    // Cross-document snapshots are frozen. Settle the incoming live paper only
    // after the existing page reveal finishes; never delay navigation for ink.
    for (const dots of pending) {
      const rect = dots.getBoundingClientRect();
      if (rect.bottom > 0 && rect.top < innerHeight) pulse(dots);
      else visibility.unobserve(dots);
    }
    pending.clear();
  });
  events.on(reduced, 'change', cancel);
  events.on(document, 'visibilitychange', () => { if (document.hidden) cancel(); });
  events.on(window, 'pagehide', event => {
    cancel();
    if (!event.persisted) { observer.disconnect(); events.dispose(); }
  });
}
