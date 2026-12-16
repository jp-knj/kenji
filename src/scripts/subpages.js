import { mountReadingProgress } from './reading-progress.js';
import { createEventScope } from './event-scope.js';
import { mountPrintEffects } from './print-effects.js';
import { mountEditorialMotion } from './editorial-motion.js';
import { mountPaperGrain } from './paper-grain.js';
import { mountTypeMotion } from './type-motion.js';
import { mountImageHover } from './logo-hover.js';

mountEditorialMotion(document);
mountPaperGrain(document);

const events = createEventScope();
events.on(window, 'pagehide', event => { if (!event.persisted) events.dispose(); });
mountPrintEffects(document);
mountTypeMotion(document.querySelector('main'));
for (const image of document.querySelectorAll('[data-image-hover]')) mountImageHover(image);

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

