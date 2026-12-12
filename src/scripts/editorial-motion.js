import { createEventScope } from './event-scope.js';

/** One calm Hero arrival per visit. Section headings use the shared hover surface. */
export function mountEditorialMotion(root = document) {
  if (!root.querySelector('#top')) return;
  const events = createEventScope();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const state = document.documentElement.dataset;
  const covered = () => ['entering', 'active'].includes(state.vtState);
  let waitingForTransition = false;
  function stamp() {
    if (state.heroEntrance === 'ready' && state.heroEntranceStart === undefined)
      state.heroEntranceStart = String(performance.now());
  }
  function setState(value) {
    if (state.heroEntrance === value) { stamp(); return; }
    state.heroEntrance = value;
    stamp();
    window.dispatchEvent(new Event('heroentrancestatechange'));
  }
  function settle() { waitingForTransition = false; setState('skipped'); }
  const navigation = performance.getEntriesByType('navigation')[0];
  const skip = reduced.matches || document.hidden || navigation?.type === 'back_forward'
    || (location.hash && location.hash !== '#top') || window.scrollY > 8;
  if (skip) settle();
  else if (state.heroEntrance === undefined) {
    waitingForTransition = covered();
    setState(waitingForTransition ? 'waiting' : 'ready');
  } else stamp();
  // The first-visit loader already owns its waiting/ready/skipped handoff.
  events.on(window, 'heroentrancestatechange', stamp);
  events.on(window, 'siteviewtransitionstatechange', () => {
    if (waitingForTransition && !covered()) {
      waitingForTransition = false;
      setState('ready');
    }
  });
  for (const name of ['wheel', 'touchstart', 'pointerdown', 'keydown'])
    events.on(window, name, settle, { passive:true, capture:true });
  events.on(window, 'scroll', () => { if (window.scrollY > 8) settle(); }, { passive:true });
  events.on(reduced, 'change', () => { if (reduced.matches) settle(); });
  events.on(document, 'visibilitychange', () => { if (document.hidden) settle(); });
  events.on(window, 'pagehide', event => { settle(); if (!event.persisted) events.dispose(); });
  events.on(window, 'pageshow', event => { if (event.persisted) settle(); });
}
