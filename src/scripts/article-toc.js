// Run beside the native disclosure, before its first paint or page snapshot.
(() => {
  const toc = document.currentScript?.previousElementSibling;
  if (toc?.tagName !== 'DETAILS') return;
  const desktop = window.matchMedia('(min-width: 901px)');
  let wide = desktop.matches;
  toc.open = wide;
  function sync() {
    if (wide === desktop.matches) return; // Retain the reader's choice on history restore.
    wide = desktop.matches;
    toc.open = wide;
  }
  desktop.addEventListener('change', sync);
  window.addEventListener('pageshow', sync);
  window.addEventListener('pagehide', event => {
    if (event.persisted) return;
    desktop.removeEventListener('change', sync);
    window.removeEventListener('pageshow', sync);
  });
})();
