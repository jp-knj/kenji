/* Inlined beside its markup: no module, font, image, or GPU download can lock the page. */
(() => {
  const screen = document.querySelector('[data-loading-screen]');
  if (!screen) return;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const navigation = performance.getEntriesByType('navigation')[0];
  const covered = () => ['entering', 'active'].includes(document.documentElement.dataset.vtState);
  if (reduced.matches || document.hidden || location.hash || window.scrollY > 8
    || navigation?.type === 'back_forward' || covered()) return;
  try {
    const key = 'yohaku-loading-seen-v1';
    if (window.localStorage.getItem(key) === '1') return;
    // Remember even an interrupted entrance, so a return visit never repeats it.
    window.localStorage.setItem(key, '1');
  } catch {
    // Without persistent storage, go straight to the content instead of repeating an intro.
    return;
  }

  let finished = false;
  const cleanups = [], timers = [];
  function on(target, name, handler, options) {
    target.addEventListener(name, handler, options);
    cleanups.push(() => target.removeEventListener(name, handler, options));
  }
  function finish(animateHero = false) {
    if (finished) return;
    finished = true;
    screen.hidden = true;
    screen.dataset.loadingState = 'complete';
    document.documentElement.dataset.heroEntrance = animateHero === true ? 'ready' : 'skipped';
    timers.forEach(clearTimeout);
    cleanups.forEach(cleanup => cleanup());
    window.dispatchEvent(new Event('heroentrancestatechange'));
  }
  document.documentElement.dataset.heroEntrance = 'waiting';
  screen.hidden = false;
  screen.dataset.loadingState = 'assembling';
  timers.push(setTimeout(() => {
    screen.dataset.loadingState = 'revealing';
    timers.push(setTimeout(() => finish(true), 480));
  }, 1020));
  // A navigation or gesture always wins over the decorative entrance.
  for (const event of ['wheel', 'touchstart', 'pointerdown', 'keydown', 'focusin'])
    on(window, event, finish, { passive:true, capture:true });
  on(window, 'scroll', () => { if (window.scrollY > 8) finish(); }, { passive:true });
  on(window, 'pagehide', finish);
  on(window, 'pageshow', event => { if (event.persisted) finish(); });
  on(window, 'siteviewtransitionstatechange', () => { if (covered()) finish(); });
  on(document, 'visibilitychange', () => { if (document.hidden) finish(); });
  on(reduced, 'change', () => { if (reduced.matches) finish(); });
})();
