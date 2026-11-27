/** Hero-aware header and small-screen disclosure; native links are the fallback. */
export function mountHomeNavigation(header, hero = null) {
  const menu = header?.querySelector('.menu-toggle');
  const navigation = header?.querySelector('#navigation');
  if (!menu || !navigation) return null;
  const abort = new AbortController();
  const options = {signal: abort.signal};
  const narrow = matchMedia('(max-width: 680px)');
  let observer = null, sizeObserver = null;
  function restoreHeader() {
    delete header.dataset.headerState;
    header.inert = false;
  }
  function setOpen(open) {
    menu.setAttribute('aria-expanded', String(open));
    menu.setAttribute('aria-label', open ? 'メニューを閉じる' : 'メニューを開く');
    navigation.classList.toggle('is-open', open);
  }
  function syncHeader() {
    if (abort.signal.aborted || !observer) return;
    const visible = hero.getBoundingClientRect().bottom <= 0;
    if (!visible) {
      setOpen(false);
      // Transfer focus before making the entire header inert.
      if (header.contains(header.ownerDocument.activeElement)) {
        hero.querySelector('#hero-heading')?.focus({preventScroll: true});
      }
    }
    header.inert = !visible;
    header.dataset.headerState = visible ? 'visible' : 'hidden';
  }
  menu.addEventListener('click', () => setOpen(menu.getAttribute('aria-expanded') !== 'true'), options);
  navigation.querySelectorAll('a').forEach(link => link.addEventListener('click', () => setOpen(false), options));
  header.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
      setOpen(false); menu.focus();
    }
  }, options);
  narrow.addEventListener('change', () => { if (!narrow.matches) setOpen(false); }, options);
  window.addEventListener('pageshow', () => { setOpen(false); syncHeader(); }, options);
  if (hero && typeof IntersectionObserver === 'function') {
    // Edge contact has isIntersecting=true but zero area. Also watch positive
    // area so returning from bottom=0 to bottom>0 hides the header immediately.
    observer = new IntersectionObserver(syncHeader, {threshold: [0, Number.EPSILON]});
    observer.observe(hero);
    if (typeof ResizeObserver === 'function') {
      sizeObserver = new ResizeObserver(syncHeader);
      sizeObserver.observe(hero);
    }
    for (const event of ['resize', 'pagereveal', 'hashchange']) window.addEventListener(event, syncHeader, options);
    syncHeader();
  } else restoreHeader();
  header.dataset.menuReady = 'true'; menu.hidden = false;
  return {destroy() {
    abort.abort(); observer?.disconnect(); sizeObserver?.disconnect();
    setOpen(false); restoreHeader(); menu.hidden = true; delete header.dataset.menuReady;
  }};
}
