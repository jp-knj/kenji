import { createEventScope } from './event-scope.js';
import { LOGO_OPENING } from '../data/motion.js';

/** Thirteen clipped vector bands loosen locally, then return to the original SVG. */
export function mountLogoSlices(root = document) {
  const field = root.querySelector('[data-logo-field]');
  const mark = field?.querySelector('.hero-graphic-field');
  const source = mark?.querySelector('svg');
  if (!source || typeof mark.animate !== 'function') return;
  const events = createEventScope();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let overlay, strips = [], animations = [], timer, last = -Infinity, visible = true;

  function reset() {
    clearTimeout(timer);
    animations.forEach(animation => animation.cancel());
    animations = [];
    delete mark.dataset.logoSliced;
  }
  function createStrips() {
    overlay = document.createElement('div');
    overlay.dataset.logoSlices = '';
    overlay.setAttribute('aria-hidden', 'true');
    strips = Array.from({ length:13 }, (_, index) => {
      const strip = document.createElement('span');
      strip.style.clipPath = `inset(${index * 100 / 13}% 0 ${(12 - index) * 100 / 13}% 0)`;
      strip.append(source.cloneNode(true));
      overlay.append(strip);
      return strip;
    });
    mark.append(overlay);
  }
  function pulse(event) {
    if (reduced.matches || document.hidden || !visible || (event.type === 'pointermove' && event.pointerType === 'touch')) return;
    const now = performance.now();
    const state = document.documentElement.dataset;
    if (state.heroEntrance === 'waiting' || (state.heroEntrance === 'ready'
      && now - Number(state.heroEntranceStart) < LOGO_OPENING.duration)) return;
    if (event.type === 'pointermove' && now - last < 110) return;
    const box = mark.getBoundingClientRect();
    if (!box.width || !box.height) return;
    last = now;
    const clamp = value => Math.max(0, Math.min(1, value));
    const x = clamp((event.clientX - box.left) / box.width);
    const y = clamp((event.clientY - box.top) / box.height);
    if (!overlay) createStrips();
    const starts = strips.map(strip => getComputedStyle(strip).transform);
    reset();
    mark.dataset.logoSliced = '';
    const reach = Math.min(64, box.width * .12) * (event.type === 'pointermove' ? .53 : 1) * (x < .5 ? 1 : -1);
    animations = strips.map((strip, index) => {
      const proximity = Math.max(0, 1 - Math.abs((index + .5) / strips.length - y) * 2.6);
      const offset = Math.sin(index * 18.1) * reach * proximity;
      return strip.animate([
        { transform:starts[index] },
        { transform:`translateX(${offset}px)`, offset:.18 },
        { transform:`translateX(${-offset * .2}px)`, offset:.53 },
        { transform:'translateX(0)' },
      ], { duration:LOGO_OPENING.hoverDuration + index * 10, easing:'ease-out' });
    });
    timer = setTimeout(reset, LOGO_OPENING.hoverDuration + 13 * 10);
  }
  events.on(field, 'pointermove', pulse, { passive:true });
  events.on(field, 'pointerdown', pulse, { passive:true });
  events.on(field, 'pointercancel', reset);
  events.on(window, 'scroll', reset, { passive:true });
  events.on(window, 'resize', reset, { passive:true });
  events.on(window, 'focusin', reset);
  events.on(reduced, 'change', reset);
  events.on(document, 'visibilitychange', reset);
  if (typeof IntersectionObserver === 'function') {
    const observer = new IntersectionObserver(entries => {
      visible = entries[0].isIntersecting;
      if (!visible) reset();
    });
    observer.observe(field);
    events.add(() => observer.disconnect());
  }
  events.on(window, 'pagehide', event => {
    reset();
    if (!event.persisted) { events.dispose(); overlay?.remove(); }
  });
  return { reset };
}
