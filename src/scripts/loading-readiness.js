/** Prepare native images and complete point prints before the first Home reveal. */
export function prepareLoadingScreen(root, print) {
  const screen = root.querySelector('[data-loading-screen]');
  if (!screen || screen.hidden || screen.dataset.loadingAssets !== 'pending') return;
  let cancelled = false, complete = 0, printProgress = 0;
  // Include below-the-fold photos, but not display:none responsive alternatives.
  const images = [...root.querySelectorAll('main img')].filter(image => image.getClientRects().length > 0);
  const total = images.length + 2; // Images, fonts, and the first point-print frames.
  const progress = () => screen.style.setProperty('--loading-assets-progress', String((complete + printProgress) / total));
  let preload;
  const cleanup = () => {
    cancelled = true;
    window.removeEventListener('siteloadingstatechange', changed);
    preload?.cancel();
  };
  const changed = () => {
    if (screen.hidden || screen.dataset.loadingState !== 'assembling') cleanup();
  };
  window.addEventListener('siteloadingstatechange', changed);
  const track = promise => Promise.resolve(promise).catch(() => {}).then(() => {
    if (!cancelled) { complete++; progress(); }
  });
  const imageJobs = images.map(image => {
    // Promote authored lazy images only while the first-visit overlay is active.
    image.loading = 'eager';
    return track(Promise.resolve().then(() => image.decode()));
  });
  try { preload = print?.preloadPhotos(value => { printProgress = value; if (!cancelled) progress(); }); }
  catch { /* A failed renderer retains the native images and cannot block entry. */ }
  const printed = Promise.resolve(preload?.ready).catch(() => {}).then(() => {
    if (!cancelled) { printProgress = 1; progress(); }
  });
  Promise.all([...imageJobs, track(root.fonts?.ready), printed]).then(() => {
    if (cancelled) return;
    window.removeEventListener('siteloadingstatechange', changed);
    screen.dataset.loadingAssets = 'ready';
    window.dispatchEvent(new Event('siteloadingready'));
  });
  return cleanup;
}
