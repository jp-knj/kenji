import { mountJournalPreview } from './journal-ink-preview.js';
import { readInteractionChoice } from './interaction-notice.js';
import { mountFluidSurfaces } from './fluid-surfaces.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let interactionEnabled = readInteractionChoice() !== 'off';
let fluidSurfaces;
try { fluidSurfaces = mountFluidSurfaces(document, { motion: !reduced.matches && interactionEnabled }); }
catch (error) { console.warn('Images are using their static surfaces.', error); }
let journalPreview;
try {
  journalPreview = mountJournalPreview(document.querySelector('[data-journal-preview]'), {
    motion: !reduced.matches && interactionEnabled,
  });
} catch (error) { console.warn('The Journal is using its static thumbnails.', error); }
const syncMotion = () => {
  const motion = !reduced.matches && interactionEnabled;
  journalPreview?.setMotion(motion);
  fluidSurfaces?.setMotion(motion);
};
reduced.addEventListener('change', syncMotion);
addEventListener('siteinteractionchange', event => {
  interactionEnabled = event.detail?.enabled === true;
  syncMotion();
});
addEventListener('pageshow', () => {
  interactionEnabled = readInteractionChoice() !== 'off';
  syncMotion();
});

const progress = document.querySelector('[data-article-progress]');
const article = document.querySelector('.article-copy');
let frame = 0;
function updateProgress() {
  frame = 0;
  if (!progress) return;
  const bounds = article?.getBoundingClientRect();
  const distance = bounds ? Math.max(1, bounds.height - innerHeight * .55)
    : Math.max(1, document.documentElement.scrollHeight - innerHeight);
  const fraction = Math.max(0, Math.min(1, (bounds ? innerHeight * .3 - bounds.top : scrollY) / distance));
  progress.style.transform = `scaleX(${fraction})`;
}
addEventListener('scroll', () => { if (!frame) frame = requestAnimationFrame(updateProgress); }, { passive: true });
addEventListener('resize', updateProgress, { passive: true });
addEventListener('pageshow', updateProgress);
updateProgress();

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
}

