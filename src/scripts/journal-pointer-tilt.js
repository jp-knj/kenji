import { createEventScope } from './event-scope.js';

const unit = value => Math.max(-1, Math.min(1, value));

/** Turn the stationary preview toward a pointer inside its own section. */
export function mountJournalPointerTilt(root, section, stage, { motion = true } = {}) {
  if (section?.dataset.journalTilt === undefined || !stage) return null;
  const reveal = root.querySelector('[data-ink-reveal]');
  if (!reveal) return null;
  const events = createEventScope();
  const desktop = matchMedia('(min-width: 1024px) and (hover: hover) and (pointer: fine)');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let enabled = motion, destroyed = false, pageActive = true, frame = 0, pointer = null;
  const allowed = () => enabled && desktop.matches && !reduced.matches && !document.hidden
    && pageActive && !destroyed && root.dataset.previewReady === 'true';
  function reset() {
    cancelAnimationFrame(frame); frame = 0; pointer = null;
    delete root.dataset.pointerTilt;
    reveal.style.removeProperty('--gaze-x'); reveal.style.removeProperty('--gaze-y');
  }
  function request() {
    if (pointer && allowed() && !frame) frame = requestAnimationFrame(paint);
  }
  function paint() {
    frame = 0;
    if (!allowed() || !pointer) { reset(); return; }
    const area = section.getBoundingClientRect();
    if (pointer.x < area.left || pointer.x > area.right || pointer.y < area.top || pointer.y > area.bottom) { reset(); return; }
    // Use the stationary parent and layout offsets, avoiding feedback from the tilted bounds.
    const box = stage.getBoundingClientRect();
    if (!box.width || !box.height) { reset(); return; }
    const centerX = box.left + reveal.offsetLeft + reveal.offsetWidth / 2;
    const centerY = box.top + reveal.offsetTop + reveal.offsetHeight / 2;
    const x = unit((pointer.x - centerX) / Math.max(area.width * .6, 420));
    const y = unit((pointer.y - centerY) / Math.max(box.height, 300));
    root.dataset.pointerTilt = 'true';
    reveal.style.setProperty('--gaze-x', `${(-y * 5).toFixed(3)}deg`);
    reveal.style.setProperty('--gaze-y', `${(x * 7).toFixed(3)}deg`);
  }
  function move(event) {
    if (event.pointerType === 'touch' || !allowed()) { reset(); return; }
    if (!Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return;
    if (stage.contains(document.activeElement)) return;
    pointer = {x:event.clientX, y:event.clientY}; request();
  }
  events.on(section, 'pointerenter', move, {passive:true});
  events.on(section, 'pointermove', move, {passive:true});
  events.on(section, 'pointerleave', reset);
  events.on(section, 'pointerdown', event => { if (event.pointerType === 'touch') reset(); }, {passive:true});
  events.on(section, 'focusin', reset);
  events.on(window, 'scroll', request, {passive:true});
  for (const name of ['resize', 'blur']) events.on(window, name, reset);
  events.on(desktop, 'change', reset); events.on(reduced, 'change', reset);
  events.on(document, 'visibilitychange', reset);
  events.on(window, 'pagehide', event => { if (event.persisted) { pageActive = false; reset(); } else destroy(); });
  events.on(window, 'pageshow', () => { pageActive = true; reset(); });
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(request);
    observer.observe(stage); observer.observe(section); events.add(() => observer.disconnect());
  }
  function destroy() { if (destroyed) return; destroyed = true; reset(); events.dispose(); }
  return { reset, setMotion(value) { enabled = Boolean(value); if (!enabled) reset(); }, destroy };
}
