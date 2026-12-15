// The same stationary windows used by the wordmark, now over native type.
// Only the temporary visual copies move. Keep the original text in the layout.
const running = new Map();
export function assembleType(title, brief = false) {
  if (!title.animate || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  running.get(title)?.();
  const original = document.createElement('span');
  original.append(...title.childNodes);
  title.append(original);
  const layer = document.createElement('span');
  layer.setAttribute('aria-hidden','true');
  layer.style.cssText = 'position:absolute;inset:0;overflow-x:clip;overflow-y:visible;pointer-events:none;user-select:none';
  const count = brief ? 10 : 16;
  const finish = () => {
    if (!original.isConnected) return;
    layer.remove();
    original.replaceWith(...original.childNodes);
    running.delete(title);
  };
  running.set(title, finish);
  try {
    for (let i=0; i<count; i++) {
      const mask = document.createElement('span');
      mask.style.cssText = 'position:absolute;inset:0';
      mask.style.clipPath = 'inset(-.2em ' + i*100/count + '% -.2em ' + (count-i-1)*100/count + '%)';
      const strip = original.cloneNode(true);
      strip.style.display = 'block';
      mask.append(strip);
      layer.append(mask);
      const distance = (1-i/count) * (brief ? 14 : 101);
      const slide = strip.animate([{transform:'translateX(' + distance + '%)'},{transform:'none'}], {
        duration:brief ? 315+i*10 : 680+i*14, delay:i*(brief ? 10 : 16),
        easing:'cubic-bezier(.16,1,.3,1)', fill:'both',
      });
      if (i === count-1) slide.finished.then(finish, finish);
    }
    original.style.opacity = '0';
    title.append(layer);
  } catch { finish(); }
}

/** Animate later sections without hiding headings or replaying visible content.
 * Each element has its own observer threshold, so a slow scroll never runs
 * the second half of a spread below the fold. No content depends on JS to show. */
export function mountTypeMotion(root) {
  if (!root || !('IntersectionObserver' in window)) return;
  const reduced = matchMedia('(prefers-reduced-motion:reduce)');
  const entrances = new Map();
  function show(node) {
    entrances.get(node)?.cancel();
    entrances.delete(node);
  }
  function enter(node) {
    if (!node.animate || node.matches(':focus-within,:hover')) return;
    const media = node.matches('[data-stage-media],.journal-image-reveal');
    const heading = node.matches('h1,h2,h3') || Boolean(node.querySelector('h1,h2,h3'));
    const delay = heading ? 0 : media ? (node.matches('.about-detail') ? 280 : 145) : 235;
    // Keep real headings readable throughout entry, including titles inside cards.
    const frames = heading
      ? [{ translate:'8px 0' }, { translate:'0 0' }]
      : media
      ? [{ clipPath:'inset(0 0 0 100%)' }, { clipPath:'inset(0)' }]
      : [{ opacity:.08, translate:'14px 0' }, { opacity:1, translate:'0 0' }];
    const animation = node.animate(frames, {
      duration:media ? 640 : 425, delay, easing:'cubic-bezier(.22,.84,.25,1)', fill:'backwards',
    });
    entrances.set(node, animation);
    animation.onfinish = () => entrances.delete(node);
  }
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const node = entry.target;
      observer.unobserve(node);
      if (entry.boundingClientRect.top > 0 && !document.hidden && !reduced.matches
        && !['entering','active','leaving'].includes(document.documentElement.dataset.vtState)) enter(node);
    }
  }, { rootMargin:'0px 0px -5% 0px' });
  for (const node of root.querySelectorAll('h2:not(.journal-title), h1.journal-heading, [data-stage-media], [data-stage-copy], .journal-image-reveal')) {
    const rect = node.getBoundingClientRect();
    // Direct visits, restored scroll positions and delayed modules keep what is
    // already on screen. Later sections still animate when the reader reaches them.
    if (rect.width > 0 && rect.height > 0 && rect.top < window.innerHeight && rect.bottom > 0) continue;
    observer.observe(node);
  }
  function revealTarget(event) {
    for (const node of entrances.keys()) if (node.contains(event.target)) show(node);
  }
  function clear() {
    for (const stop of running.values()) stop();
    for (const node of entrances.keys()) show(node);
  }
  // Native links must remain instantly usable on arrival, including deep links.
  root.addEventListener('focusin', revealTarget);
  root.addEventListener('pointerover', revealTarget);
  reduced.addEventListener('change', clear);
  window.addEventListener('siteviewtransitionstatechange', clear);
  window.addEventListener('pagehide', event => {
    clear();
    if (!event.persisted) {
      observer.disconnect();
      root.removeEventListener('focusin', revealTarget);
      root.removeEventListener('pointerover', revealTarget);
      reduced.removeEventListener('change', clear);
      window.removeEventListener('siteviewtransitionstatechange', clear);
    }
  });
}
