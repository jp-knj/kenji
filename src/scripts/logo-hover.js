import { observeRasterSource } from './html-canvas-texture.js';
import { createEventScope } from './event-scope.js';
import { createLogoHoverRenderer } from './logo-hover-renderer.js';
import { createBandTrail } from './band-trail.js';
import { LOGO_OPENING } from '../data/motion.js';

/** Keep independent local pulses alive until they decay, then restore the native artwork. */
export function mountLogoHover(root = document) {
  const field = root.querySelector('[data-logo-field]');
  const mark = field?.querySelector('.hero-graphic-field');
  return mountBands(root, field, mark, mark?.querySelector('svg'), false);
}

export function mountImageHover(mark) {
  return mountBands(document, mark, mark, mark.querySelector('svg, img'), true);
}

function mountBands(root, field, mark, source, image) {
  if (!source) return null;
  const events = createEventScope();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const loader = root.querySelector('[data-loading-screen]');
  const trail = createBandTrail();
  const origin = performance.now();
  let renderer, ready = false, failed = false, destroyed = false, pageActive = true;
  let visible = typeof IntersectionObserver !== 'function', frame = 0, timer = 0;
  function openingRemaining() {
    const state = document.documentElement.dataset;
    if (state.heroEntrance === 'waiting') return Infinity;
    return state.heroEntrance === 'ready'
      ? Math.max(0, Number(state.heroEntranceStart) + LOGO_OPENING.duration - performance.now()) : 0;
  }
  const allowed = () => !destroyed && !failed && visible && pageActive && !document.hidden && !reduced.matches
    && openingRemaining() === 0 && !['assembling', 'revealing'].includes(loader?.dataset.loadingState);
  function reset() {
    cancelAnimationFrame(frame); frame = 0;
    clearTimeout(timer); timer = 0;
    trail.clear();
    delete mark.dataset.logoHover;
  }
  function release() {
    reset(); renderer?.destroy(); renderer = null; ready = false;
  }
  function fail() { release(); failed = true; }
  function request() {
    if (!frame && ready && allowed() && trail.active(performance.now() - origin))
      frame = requestAnimationFrame(paint);
  }
  function paint(now) {
    frame = 0;
    if (!allowed() || !trail.active(now - origin)) { reset(); return; }
    try {
      if (!renderer.draw((now - origin) / 1000, trail.history)) { fail(); return; }
      mark.dataset.logoHover = '';
      // Always run the final check, even if drawing crossed the decay deadline.
      frame = requestAnimationFrame(paint);
    } catch { fail(); }
  }
  function prepare() {
    clearTimeout(timer); timer = 0;
    if (destroyed || failed || !visible || !pageActive || document.hidden || reduced.matches) return;
    // Keep untouched covers native. Their texture is only needed on first input.
    if (image && !trail.active(performance.now() - origin)) return;
    const remaining = openingRemaining();
    if (remaining > 0) {
      if (Number.isFinite(remaining)) timer = setTimeout(prepare, remaining + 1);
      return;
    }
    if (!allowed() || renderer) return;
    try {
      const candidate = createLogoHoverRenderer(source, fail, image ? mark : null);
      if (!candidate) { failed = true; return; }
      renderer = candidate;
      mark.append(candidate.canvas);
      candidate.ready.then(success => {
        if (renderer !== candidate || destroyed) return;
        if (!success) { fail(); return; }
        ready = true;
        request();
      });
    } catch { fail(); }
  }
  function input(event) {
    if (event.type !== 'pointerdown' && event.pointerType === 'touch') { reset(); return; }
    if (!allowed() || !Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return;
    const box = (image ? mark : source).getBoundingClientRect();
    if (!trail.sample(event, box, performance.now() - origin)) return;
    prepare(); request();
  }
  if (image) events.on(field, 'pointerenter', input, { passive:true });
  events.on(field, 'pointermove', input, { passive:true });
  events.on(field, 'pointerdown', input, { passive:true });
  events.on(field, 'pointercancel', reset);
  // Leaving only stops new samples; the four existing pulses finish naturally.
  events.on(window, 'scroll', reset, { passive:true });
  events.on(window, 'focusin', reset);
  events.on(window, 'blur', reset);
  events.on(window, 'resize', () => { release(); prepare(); }, { passive:true });
  events.on(window, 'heroentrancestatechange', () => {
    if (openingRemaining() > 0) reset();
    prepare();
  });
  events.on(reduced, 'change', () => { release(); prepare(); });
  events.on(document, 'visibilitychange', () => { reset(); prepare(); });
  if (typeof IntersectionObserver === 'function') {
    const observer = new IntersectionObserver(entries => {
      visible = entries[0].isIntersecting;
      if (!visible) release(); else prepare();
    });
    observer.observe(mark);
    events.add(() => observer.disconnect());
  }
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(() => { release(); prepare(); });
    observer.observe(image ? mark : source);
    events.add(() => observer.disconnect());
  }
  events.on(window, 'pagehide', event => {
    pageActive = false;
    if (event.persisted) release(); else destroy();
  });
  events.on(window, 'pageshow', () => { pageActive = true; reset(); prepare(); });
  events.on(window, 'siteviewtransitionstatechange', reset);
  function destroy() {
    if (destroyed) return;
    destroyed = true; release(); events.dispose();
  }
  events.add(observeRasterSource(source, () => { failed = false; release(); prepare(); }));
  events.on(source, 'load', () => { failed = false; release(); prepare(); });
  if (document.fonts?.addEventListener) events.on(document.fonts, 'loadingdone', () => { release(); prepare(); });
  prepare();
  return { reset, destroy };
}
