/* A shared, optional type choice. The URL always wins over this browser's saved choice. */
(() => {
  const allowed = new Set(['instrument-serif', 'syne', 'space-grotesk', 'manrope']);
  const requested = new URLSearchParams(location.search).get('typeface');
  let saved = null;
  // Retire the first comparison's saved choices after adopting Syne as the site face.
  try { saved = localStorage.getItem('kenji-typeface-v2'); } catch { /* Storage can be unavailable. */ }
  const chosen = allowed.has(requested) ? requested : allowed.has(saved) ? saved : 'syne';
  document.documentElement.dataset.typeface = chosen;
  if (allowed.has(requested)) {
    try { localStorage.setItem('kenji-typeface-v2', chosen); } catch { /* The URL still works. */ }
  }
})();
