import { createEventScope } from './event-scope.js';
import { mountReadingProgress } from './reading-progress.js';
import { mountPageLiquid } from './page-liquid.js';
import { mountJournalPreview } from './journal-ink-preview.js';
import { mountWorksWaterMotion } from './works-water-motion.js';
import { mountFluidSurfaces } from './fluid-surfaces.js';
import { mountSharedPrint } from './shared-print.js';
import { mountMotionSettings } from './motion-settings.js';
import { readInteractionChoice } from './interaction-notice.js';

const events = createEventScope();
events.on(window, 'pagehide', event => {
  if (event.persisted) return;
  events.dispose();
});

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let sharedPrint;
let interactionEnabled = readInteractionChoice() !== 'off';
try { sharedPrint = mountSharedPrint(document, { motion: !reduced.matches }); }
catch (error) { console.warn('Print unavailable.', error); }
let fluidSurfaces;
try { fluidSurfaces = mountFluidSurfaces(document, { motion: !reduced.matches }); }
catch (error) { console.warn('Images are using their static surfaces.', error); }
let pageLiquid;
try { pageLiquid = mountPageLiquid(document.body, { motion: !reduced.matches }); }
catch (error) { console.warn('The page is using its static backgrounds.', error); }
let journalPreview;
try { journalPreview = mountJournalPreview(document.querySelector('[data-journal-preview]'), { motion: !reduced.matches }); }
catch (error) { console.warn('The Journal is using its static thumbnails.', error); }
let worksWater;
try { worksWater = mountWorksWaterMotion(document.querySelector('#works-section [data-floating-collection]'), { motion: !reduced.matches }); }
catch (error) { console.warn('The work cards are using their static layout.', error); }

function syncMotion() {
  const motion = !reduced.matches && interactionEnabled;
  sharedPrint?.setMotion(!reduced.matches);
  sharedPrint?.setPaused(!interactionEnabled);
  fluidSurfaces?.setMotion(motion);
  pageLiquid?.setMotion(motion);
  journalPreview?.setMotion(motion);
  worksWater?.setMotion(motion);
}
events.on(reduced, 'change', syncMotion);
events.on(window, 'siteinteractionchange', event => {
  interactionEnabled = Boolean(event.detail?.enabled); syncMotion();
});
mountMotionSettings(document.querySelector('[data-motion-settings]'), reduced);
syncMotion();

mountReadingProgress(document.querySelector('.reading-progress'), {
  measure() {
    const range = document.documentElement.scrollHeight - innerHeight;
    return range > 0 ? scrollY / range : 0;
  },
  paint(element, fraction) { element.style.width = `${fraction * 100}%`; },
});
