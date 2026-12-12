import { createEventScope } from './event-scope.js';
import { createLogoHoverRenderer } from './logo-hover-renderer.js';
import { LOGO_HOVER, LOGO_OPENING } from '../data/motion.js';

/** Keep independent local pulses alive until they decay, then restore the native SVG. */
export function mountLogoHover(root = document) {
  const field = root.querySelector('[data-logo-field]');
  const mark = field?.querySelector('.hero-graphic-field');
  const source = mark?.querySelector('svg');
  if (!source) return null;
  const events = createEventScope();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const loader = root.querySelector('[data-loading-screen]');
  const history = new Float32Array(LOGO_HOVER.history * 4);
  const origin = performance.now();
  let renderer, ready = false, failed = false, destroyed = false, pageActive = true;
  let visible = typeof IntersectionObserver !== 'function', frame = 0, timer = 0, next = 0, last = -Infinity;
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
    history.fill(0); next = 0; last = -Infinity;
    delete mark.dataset.logoHover;
  }
  function release() {
    reset(); renderer?.destroy(); renderer = null; ready = false;
  }
  function fail() { release(); failed = true; }
  function request() {
    if (!frame && ready && allowed() && performance.now() - last < LOGO_HOVER.duration)
      frame = requestAnimationFrame(paint);
  }
  function paint(now) {
    frame = 0;
    if (!allowed() || now - last >= LOGO_HOVER.duration) { reset(); return; }
    try {
      if (!renderer.draw((now - origin) / 1000, history)) { fail(); return; }
      mark.dataset.logoHover = '';
      request();
    } catch { fail(); }
  }
  function prepare() {
    clearTimeout(timer); timer = 0;
    if (destroyed || failed || !visible || !pageActive || document.hidden || reduced.matches) return;
    const remaining = openingRemaining();
    if (remaining > 0) {
      if (Number.isFinite(remaining)) timer = setTimeout(prepare, remaining + 1);
      return;
    }
    if (!allowed() || renderer) return;
    try {
      const candidate = createLogoHoverRenderer(source, fail);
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
    if (event.type === 'pointermove' && event.pointerType === 'touch') { reset(); return; }
    if (!allowed() || !Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return;
    const box = source.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width, y = (event.clientY - box.top) / box.height;
    if (!box.width || !box.height || x < 0 || x > 1 || y < 0 || y > 1) return;
    const now = performance.now();
    if (event.type === 'pointermove' && now - last < LOGO_HOVER.sampleInterval) return;
    const offset = next * 4;
    history.set([x, y, (now - origin) / 1000,
      event.type === 'pointerdown' ? LOGO_HOVER.tapStrength : LOGO_HOVER.hoverStrength], offset);
    next = (next + 1) % LOGO_HOVER.history;
    last = now;
    prepare(); request();
  }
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
    observer.observe(source);
    events.add(() => observer.disconnect());
  }
  events.on(window, 'pagehide', event => {
    pageActive = false;
    if (event.persisted) release(); else destroy();
  });
  events.on(window, 'pageshow', () => { pageActive = true; reset(); prepare(); });
  function destroy() {
    if (destroyed) return;
    destroyed = true; release(); events.dispose();
  }
  prepare();
  return { reset, destroy };
}
