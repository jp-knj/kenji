import { createEventScope } from './event-scope.js';
import { mountSharedPrint } from './shared-print.js';
import { mountJournalPreview } from './journal-ink-preview.js';

/** Keep print and preview motion in sync across Home, Journal and articles. */
export function mountPrintEffects(root = document) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const events = createEventScope();
  let print, preview;
  try { print = mountSharedPrint(root, { motion: !reduced.matches }); }
  catch (error) { console.warn('Print unavailable.', error); }
  try { preview = mountJournalPreview(root.querySelector('[data-journal-preview]'), { motion: !reduced.matches }); }
  catch (error) { console.warn('The Journal is using its static thumbnails.', error); }

  const syncMotion = () => {
    const motion = !reduced.matches;
    print?.setMotion(motion);
    preview?.setMotion(motion);
  };
  events.on(reduced, 'change', syncMotion);
  events.on(window, 'pageshow', syncMotion);
  events.on(window, 'pagehide', event => { if (!event.persisted) events.dispose(); });
  syncMotion();
  return print;
}
