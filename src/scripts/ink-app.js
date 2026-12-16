import { mountWorkSwitch } from './work-switch.js';
import { mountTypeMotion } from './type-motion.js';
import { createEventScope } from './event-scope.js';
import { mountEditorialMotion } from './editorial-motion.js';
import { mountJournalPreview } from './journal-ink-preview.js';
import { mountSharedPrint } from './shared-print.js';
import { mountPaperGrain } from './paper-grain.js';
import { mountAboutSticky } from './about-sticky.js';
import { mountLogoHover, mountImageHover } from './logo-hover.js';
import { prepareLoadingScreen } from './loading-readiness.js';
import { mountHeroTopics } from './hero-topics.js';

const events = createEventScope();
events.on(window, 'pagehide', event => {
  if (event.persisted) return;
  events.dispose();
});

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let sharedPrint;
try { sharedPrint = mountSharedPrint(document, { motion: !reduced.matches }); }
catch (error) { console.warn('Print unavailable.', error); }
// Keep the native link boxes still during title and artwork transitions.
mountEditorialMotion(document);
mountLogoHover(document);
mountHeroTopics(document);
mountTypeMotion(document.querySelector('main'));
mountWorkSwitch(document.querySelector('[data-work-switch]'));
for (const image of document.querySelectorAll('[data-image-hover]:not(.work-art)')) mountImageHover(image);
mountPaperGrain(document);
mountAboutSticky(document);
let journalPreview;
try { journalPreview = mountJournalPreview(document.querySelector('[data-journal-preview]'), { motion: !reduced.matches }); }
catch (error) { console.warn('The Journal is using its static thumbnails.', error); }

function syncMotion() {
  const motion = !reduced.matches;
  sharedPrint?.setMotion(motion);
  journalPreview?.setMotion(motion);
}
events.on(reduced, 'change', syncMotion);
events.on(window, 'pageshow', syncMotion);
syncMotion();
prepareLoadingScreen(document, sharedPrint);
