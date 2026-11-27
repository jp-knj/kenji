import { mountTextWaves } from './text-waves.js';
import { mountSiteNavigation } from './site-navigation.js';
import { readInteractionChoice, rememberInteractionChoice, mountInteractionNotice } from './interaction-notice.js';

mountSiteNavigation(document.querySelector('[data-site-header]'));

// Keep reading quiet: only headings use the shared two-second entrance.
const interactionChoice = readInteractionChoice();
if (interactionChoice === 'on') mountTextWaves();
if (interactionChoice === null) mountInteractionNotice({onChoose: enabled => {
  rememberInteractionChoice(enabled);
  if (enabled) mountTextWaves();
}});

const progress = document.querySelector('[data-article-progress]');
const article = document.querySelector('.article-copy');
let frame = 0;
function updateProgress() {
  frame = 0;
  if (!progress || !article) return;
  const bounds = article.getBoundingClientRect();
  const distance = Math.max(1, bounds.height - innerHeight * .55);
  const fraction = Math.max(0, Math.min(1, (innerHeight * .3 - bounds.top) / distance));
  progress.style.transform = `scaleX(${fraction})`;
}
addEventListener('scroll', () => { if (!frame) frame = requestAnimationFrame(updateProgress); }, { passive: true });
addEventListener('resize', updateProgress, { passive: true });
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

