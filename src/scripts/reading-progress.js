import { createEventScope } from './event-scope.js';

/** Coalesce progress updates; each page supplies its own range and presentation. */
export function mountReadingProgress(element, { measure, paint }) {
  if (!element) return null;
  const events = createEventScope();
  let frame = 0, destroyed = false;
  function update() {
    frame = 0;
    if (!destroyed) paint(element, Math.max(0, Math.min(1, measure())));
  }
  function schedule() {
    if (!destroyed && !frame) frame = requestAnimationFrame(update);
  }
  function stop() { cancelAnimationFrame(frame); frame = 0; }
  function destroy() { destroyed = true; stop(); events.dispose(); }
  events.on(window, 'scroll', schedule, { passive: true });
  events.on(window, 'resize', schedule, { passive: true });
  events.on(window, 'pageshow', schedule);
  events.on(window, 'pagehide', event => { if (event.persisted) stop(); else destroy(); });
  update();
  return { destroy };
}
