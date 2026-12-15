/* Inlined beside its markup: no module, font, image, or GPU download can lock the page. */
(() => {
  const screen = document.querySelector('[data-loading-screen]');
  if (!screen) return;
  const revealAt = Number(screen.dataset.loadingReveal);
  const wipeDuration = Number(screen.dataset.loadingWipe);
  const maxWait = Math.max(revealAt, Number(screen.dataset.loadingMaxWait) || revealAt);
  if (!(revealAt > 0 && wipeDuration > 0)) return;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const navigation = performance.getEntriesByType('navigation')[0];
  let internal = false;
  try {
    const from = Reflect.get(window, 'navigation')?.activation?.from?.url || document.referrer;
    internal = Boolean(from) && new URL(from).origin === location.origin;
  } catch { /* A missing referrer still uses the remembered first visit. */ }
  const covered = () => ['entering', 'active'].includes(document.documentElement.dataset.vtState);
  let active = false, automatic = false, disposed = false, startScroll = 0;
  let minimumElapsed = false;
  let buttons = [];
  const cleanups = [], timers = [];
  function on(target, name, handler, options) {
    target.addEventListener(name, handler, options);
    cleanups.push(() => target.removeEventListener(name, handler, options));
  }
  function finish(animateHero = false) {
    if (!active) return;
    active = false;
    screen.hidden = true;
    if (screen.dataset.alignHero) {
      delete screen.dataset.alignHero;
      screen.style.removeProperty('--hero-transform');
      screen.style.removeProperty('--hero-inset');
    }
    screen.dataset.loadingState = 'complete';
    window.dispatchEvent(new Event('siteloadingstatechange'));
    timers.splice(0).forEach(clearTimeout);
    if (automatic && animateHero !== true) {
      document.documentElement.dataset.heroEntrance = 'skipped';
      window.dispatchEvent(new Event('heroentrancestatechange'));
    }
  }
  function reveal() {
    if (!active || screen.dataset.loadingState !== 'assembling') return;
    if (automatic) alignHero();
    screen.dataset.loadingState = 'revealing';
    window.dispatchEvent(new Event('siteloadingstatechange'));
    if (automatic) {
      document.documentElement.dataset.heroEntranceStart = String(performance.now());
      document.documentElement.dataset.heroEntrance = 'ready';
      window.dispatchEvent(new Event('heroentrancestatechange'));
    }
    timers.push(setTimeout(() => finish(true), wipeDuration));
  }
  function revealWhenReady() {
    if (minimumElapsed && (!automatic || screen.dataset.loadingAssets === 'ready')) reveal();
  }
  // Read the two responsive SVG boxes once. If the Hero hasn't parsed yet,
  // keep the ordinary wipe used for a replay from the footer.
  function alignHero() {
    const from = screen.querySelector('.hero-graphic-field')?.getBoundingClientRect();
    const field = document.querySelector('.ink-hero-field');
    const to = field?.querySelector('.hero-graphic-field')?.getBoundingClientRect();
    if (!from?.width || !to?.width) return;
    const box = field.getBoundingClientRect();
    const viewport = screen.getBoundingClientRect();
    const header = document.querySelector('[data-site-header]')?.getBoundingClientRect();
    const inset = [
      Math.max(box.top, header?.bottom ?? 0), viewport.right - box.right,
      viewport.bottom - box.bottom, box.left,
    ].map(value => Math.max(0, value) + 'px').join(' ');
    const move = `translate(${to.left - from.left}px,${to.top - from.top}px) scale(${to.width / from.width})`;
    screen.style.setProperty('--hero-transform', move);
    screen.style.setProperty('--hero-inset', inset);
    screen.dataset.alignHero = 'true';
  }
  function start(isAutomatic = false) {
    if (disposed || active || reduced.matches || document.hidden || covered()) return;
    active = true; automatic = isAutomatic; startScroll = window.scrollY;
    minimumElapsed = false;
    if (automatic) document.documentElement.dataset.heroEntrance = 'waiting';
    if (automatic) screen.dataset.loadingAssets = 'pending';
    else delete screen.dataset.loadingAssets;
    // Flush the hidden state so even a quickly interrupted replay starts its CSS clock afresh.
    screen.hidden = true;
    void screen.offsetWidth;
    screen.dataset.loadingState = 'assembling';
    screen.hidden = false;
    timers.push(setTimeout(() => {
      minimumElapsed = true;
      revealWhenReady();
    }, revealAt));
    if (automatic) timers.push(setTimeout(() => {
      if (screen.dataset.loadingState !== 'assembling') return;
      screen.dataset.loadingAssets = 'timeout';
      reveal();
    }, maxWait));
  }
  function syncButtons() { buttons.forEach(button => { button.hidden = reduced.matches || disposed; }); }
  function mountButtons() {
    buttons = [...document.querySelectorAll('[data-loading-replay]')];
    buttons.forEach(button => on(button, 'click', () => start()));
    syncButtons();
  }
  if (document.readyState === 'loading') on(document, 'DOMContentLoaded', mountButtons, { once:true });
  else mountButtons();

  function dismiss(event) {
    // The activation gesture and repeated presses never cancel or queue their own replay.
    const control = event.target?.closest?.('[data-loading-replay]');
    if (control && (['pointerdown', 'touchstart', 'focusin'].includes(event.type)
      || (event.type === 'keydown' && ['Enter', ' '].includes(event.key)))) return;
    finish();
  }
  // A navigation or gesture always wins over the decorative entrance.
  for (const event of ['wheel', 'touchstart', 'pointerdown', 'keydown', 'focusin'])
    on(window, event, dismiss, { passive:true, capture:true });
  on(window, 'resize', () => { if (screen.dataset.alignHero) finish(); });
  on(window, 'scroll', () => { if (window.scrollY !== startScroll) finish(); }, { passive:true });
  on(window, 'pagehide', event => {
    finish();
    if (!event.persisted) { disposed = true; syncButtons(); cleanups.splice(0).forEach(cleanup => cleanup()); }
  });
  on(window, 'pageshow', event => { if (event.persisted) { finish(); syncButtons(); } });
  on(window, 'siteviewtransitionstatechange', () => { if (covered()) finish(); });
  on(document, 'visibilitychange', () => { if (document.hidden) finish(); });
  on(reduced, 'change', () => { if (reduced.matches) finish(); syncButtons(); });
  on(window, 'siteloadingready', revealWhenReady);

  if (screen.dataset.loadingAuto !== 'true' || internal || reduced.matches || document.hidden || location.hash || window.scrollY > 8
    || navigation?.type === 'back_forward' || covered()) return;
  try {
    const key = 'yohaku-loading-seen-v1';
    if (window.localStorage.getItem(key) === '1') return;
    // Remember automatic playback only; the footer can replay without changing storage.
    window.localStorage.setItem(key, '1');
  } catch {
    return;
  }
  start(true);
})();
