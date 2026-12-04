import { mountInkPrintFallback } from './ink-print-fallback.js';
import { mountPageLiquid } from './page-liquid.js';
import { mountJournalPreview } from './journal-ink-preview.js';
import { mountWorksGallery } from './works-gallery.js';
import { mountWorkCloth } from './work-cloth.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
try { mountWorksGallery(document.querySelector('[data-works-gallery]')); }
catch (error) { console.warn('The works gallery is using its static layout.', error); }
const workCloths = [];
for (const root of document.querySelectorAll('[data-work-visual], [data-about-cloth]')) {
  try {
    const cloth = mountWorkCloth(root, { motion: !reduced.matches });
    if (cloth) workCloths.push(cloth);
  } catch (error) { console.warn('The work is using its static artwork.', error); }
}
let pageLiquid;
try { pageLiquid = mountPageLiquid(document.body, { motion: !reduced.matches }); }
catch (error) { console.warn('The page is using its static backgrounds.', error); }
let journalPreview;
try { journalPreview = mountJournalPreview(document.querySelector('[data-journal-preview]'), { motion: !reduced.matches }); }
catch (error) { console.warn('The Journal is using its static thumbnails.', error); }

// Hero has a printed fallback if WebGL is unavailable.
for (const root of document.querySelectorAll('[data-ink-field]')) {
  try { mountInkPrintFallback(root, { variant: root.dataset.inkVariant || 'hero' }); }
  catch (error) { console.warn('The ink print is using its photograph.', error); }
}
reduced.addEventListener('change', () => {
  pageLiquid?.setMotion(!reduced.matches);
  journalPreview?.setMotion(!reduced.matches);
  workCloths.forEach(cloth => cloth.setMotion(!reduced.matches));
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

