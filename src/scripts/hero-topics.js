import { createEventScope } from './event-scope.js';

/** Reveal one theme per gesture; CSS owns the finite 460 ms transition. */
export function mountHeroTopics(root = document) {
  const button = root.querySelector('[data-hero-topics]');
  const words = [...(button?.querySelectorAll('[data-topic-word]') || [])];
  if (!button || !words.length) return null;
  const status = root.querySelector('[data-topic-status]');
  const events = createEventScope();
  let next = 0, active = false, destroyed = false;
  const reset = () => {
    active = false;
    delete button.dataset.topicActive;
    if (status) status.textContent = '';
  };
  const showNext = () => {
    if (destroyed) return;
    for (const [index, word] of words.entries()) {
      if (index === next) word.dataset.selected = '';
      else delete word.dataset.selected;
    }
    if (status) status.textContent = words[next].textContent;
    next = (next + 1) % words.length;
    active = true;
    button.dataset.topicActive = '';
  };
  button.disabled = false;
  events.on(button, 'pointerenter', event => {
    if (event.pointerType !== 'touch' && !active) showNext();
  });
  events.on(button, 'pointerleave', event => {
    if (event.pointerType !== 'touch' && !button.matches(':focus-visible')) reset();
  });
  events.on(button, 'focus', () => {
    if (button.matches(':focus-visible') && !active) showNext();
  });
  // Native button activation covers clicks, taps, Enter and Space without
  // consuming pointerdown, so touch scrolling remains available.
  events.on(button, 'click', showNext);
  events.on(button, 'blur', reset);
  events.on(button, 'pointercancel', reset);
  events.on(button, 'keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); reset(); }
  });
  events.on(document, 'pointerdown', event => { if (!button.contains(event.target)) reset(); }, { passive:true });
  events.on(document, 'visibilitychange', () => { if (document.hidden) reset(); });
  events.on(window, 'pagehide', event => {
    reset();
    if (!event.persisted) destroy();
  });
  function destroy() {
    if (destroyed) return;
    destroyed = true;
    reset();
    events.dispose();
    button.disabled = true;
  }
  return { destroy };
}
