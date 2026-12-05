import { mountInkPrintFallback } from './ink-print-fallback.js';
import { mountPageLiquid } from './page-liquid.js';
import { mountJournalPreview } from './journal-ink-preview.js';
import { mountWorksWaterMotion } from './works-water-motion.js';
import { mountFluidSurfaces } from './fluid-surfaces.js';
import { mountAboutLake } from './about-lake.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let aboutLake;
try { aboutLake = mountAboutLake(document.querySelector('[data-about-lake]'), { motion: !reduced.matches }); }
catch (error) { console.warn('The About lake is using its still print.', error); }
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
try { worksWater = mountWorksWaterMotion(document.querySelector('#works [data-floating-collection]'), { motion: !reduced.matches }); }
catch (error) { console.warn('The work cards are using their static layout.', error); }

// Printed artwork stays intact while the real work cards drift as a group.
for (const root of document.querySelectorAll('[data-ink-field]')) {
  try { mountInkPrintFallback(root, { variant: root.dataset.inkVariant || 'hero' }); }
  catch (error) { console.warn('The ink print is using its photograph.', error); }
}
reduced.addEventListener('change', () => {
  aboutLake?.setMotion(!reduced.matches);
  fluidSurfaces?.setMotion(!reduced.matches);
  pageLiquid?.setMotion(!reduced.matches);
  journalPreview?.setMotion(!reduced.matches);
  worksWater?.setMotion(!reduced.matches);
});

const progress = document.querySelector('.reading-progress');
if (progress) {
  let frame = 0;
  function updateProgress() {
    frame = 0;
    const range = document.documentElement.scrollHeight - innerHeight;
    progress.style.width = `${range > 0 ? Math.min(100, Math.max(0, scrollY / range * 100)) : 0}%`;
  }
  addEventListener('scroll', () => {
    if (!frame) frame = requestAnimationFrame(updateProgress);
  }, { passive: true });
  addEventListener('resize', updateProgress, { passive: true });
  updateProgress();
}
