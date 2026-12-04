import { mountInkPrintFallback } from './ink-print-fallback.js';
import { mountPageLiquid } from './page-liquid.js';
import { mountJournalPreview } from './journal-ink-preview.js';
import { mountWorksGallery } from './works-gallery.js';
import { mountWorkFloat } from './work-float.js';
import { mountInkDepth } from './ink-depth.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
try { mountWorksGallery(document.querySelector('[data-works-gallery]')); }
catch (error) { console.warn('The works gallery is using its static layout.', error); }
const workFloats = [];
for (const root of document.querySelectorAll('[data-work-visual]')) {
  try {
    const floating = mountWorkFloat(root, { motion: !reduced.matches });
    if (floating) workFloats.push(floating);
  } catch (error) { console.warn('The work is using its static artwork.', error); }
}
const inkDepths = [];
for (const root of document.querySelectorAll('[data-ink-depth]')) {
  try {
    const depth = mountInkDepth(root, { motion: !reduced.matches });
    if (depth) inkDepths.push(depth);
  } catch (error) { console.warn('The ink surface is using its static print.', error); }
}
let pageLiquid;
try { pageLiquid = mountPageLiquid(document.body, { motion: !reduced.matches }); }
catch (error) { console.warn('The page is using its static backgrounds.', error); }
let journalPreview;
try { journalPreview = mountJournalPreview(document.querySelector('[data-journal-preview]'), { motion: !reduced.matches }); }
catch (error) { console.warn('The Journal is using its static thumbnails.', error); }

// Hero has a printed fallback if WebGL is unavailable.
for (const root of document.querySelectorAll('[data-ink-field]:not([data-ink-depth])')) {
  try { mountInkPrintFallback(root, { variant: root.dataset.inkVariant || 'hero' }); }
  catch (error) { console.warn('The ink print is using its photograph.', error); }
}
reduced.addEventListener('change', () => {
  pageLiquid?.setMotion(!reduced.matches);
  journalPreview?.setMotion(!reduced.matches);
  workFloats.forEach(floating => floating.setMotion(!reduced.matches));
  inkDepths.forEach(depth => depth.setMotion(!reduced.matches));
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

