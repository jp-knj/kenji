import { mountReadingProgress } from './reading-progress.js';
import { createEventScope } from './event-scope.js';
import { mountJournalPreview } from './journal-ink-preview.js';
import { mountFluidSurfaces } from './fluid-surfaces.js';
import { mountSharedPrint } from './shared-print.js';
import { mountEditorialMotion } from './editorial-motion.js';
import { mountPaperGrain } from './paper-grain.js';

mountEditorialMotion(document);
mountPaperGrain(document);

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const events = createEventScope();
events.on(window, 'pagehide', event => { if (!event.persisted) events.dispose(); });
let sharedPrint;
try { sharedPrint = mountSharedPrint(document, { motion: !reduced.matches }); }
catch (error) { console.warn('Print unavailable.', error); }
let fluidSurfaces;
try { fluidSurfaces = mountFluidSurfaces(document, { motion: !reduced.matches }); }
catch (error) { console.warn('Images are using their static surfaces.', error); }
let journalPreview;
try {
  journalPreview = mountJournalPreview(document.querySelector('[data-journal-preview]'), {
    motion: !reduced.matches,
  });
} catch (error) { console.warn('The Journal is using its static thumbnails.', error); }
const syncMotion = () => {
  const motion = !reduced.matches;
  sharedPrint?.setMotion(motion);
  journalPreview?.setMotion(motion);
  fluidSurfaces?.setMotion(motion);
};
events.on(reduced, 'change', syncMotion);
events.on(window, 'pageshow', syncMotion);

const article = document.querySelector('.article-copy');
mountReadingProgress(document.querySelector('[data-article-progress]'), {
  measure() {
    const bounds = article?.getBoundingClientRect();
    const distance = bounds ? Math.max(1, bounds.height - innerHeight * .55)
      : Math.max(1, document.documentElement.scrollHeight - innerHeight);
    return (bounds ? innerHeight * .3 - bounds.top : scrollY) / distance;
  },
  paint(element, fraction) { element.style.transform = `scaleX(${fraction})`; },
});

const tocLinks = [...document.querySelectorAll('.article-toc a')];
const headings = [...document.querySelectorAll('.article-copy h2')];
if (tocLinks.length && headings.length) {
  const visible = new Set();
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting) visible.add(entry.target);
      else visible.delete(entry.target);
    }
    const current = headings.find(heading => visible.has(heading));
    if (!current) return;
    for (const link of tocLinks) {
      if (link.hash === `#${current.id}`) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
  }, { rootMargin: '-12% 0px -45% 0px', threshold: 0 });
  headings.forEach(heading => observer.observe(heading));
  events.add(() => observer.disconnect());
}

