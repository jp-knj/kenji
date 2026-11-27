/** Small-screen disclosure; native anchors remain usable without JavaScript. */
export function mountHomeNavigation(header) {
  const menu = header?.querySelector('.menu-toggle');
  const navigation = header?.querySelector('#navigation');
  if (!menu || !navigation) return null;
  const abort = new AbortController();
  const options = {signal: abort.signal};
  const narrow = matchMedia('(max-width: 680px)');
  function setOpen(open) {
    menu.setAttribute('aria-expanded', String(open));
    menu.setAttribute('aria-label', open ? 'メニューを閉じる' : 'メニューを開く');
    navigation.classList.toggle('is-open', open);
  }
  menu.addEventListener('click', () => setOpen(menu.getAttribute('aria-expanded') !== 'true'), options);
  navigation.querySelectorAll('a').forEach(link => link.addEventListener('click', () => setOpen(false), options));
  header.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
      setOpen(false); menu.focus();
    }
  }, options);
  narrow.addEventListener('change', () => { if (!narrow.matches) setOpen(false); }, options);
  window.addEventListener('pageshow', () => setOpen(false), options);
  header.dataset.menuReady = 'true'; menu.hidden = false;
  return {destroy() { abort.abort(); setOpen(false); menu.hidden = true; delete header.dataset.menuReady; }};
}
