/** Playback only: the SVG remains a complete printed scene without JavaScript. */
export function mountAboutLake(root, { motion = true } = {}) {
  const scene = root?.querySelector('[data-lake-scene]');
  const button = root?.querySelector('[data-lake-motion]');
  if (!scene || !button) return null;

  let enabled = Boolean(motion), paused = false, pageActive = true, destroyed = false;
  let visible = typeof IntersectionObserver !== 'function';
  const cleanups = [];
  function listen(target, name, handler) {
    target.addEventListener(name, handler);
    cleanups.push(() => target.removeEventListener(name, handler));
  }
  function sync() {
    scene.dataset.lakePlaying = String(!destroyed && enabled && !paused && visible && pageActive && !document.hidden);
    button.hidden = destroyed || !enabled;
    button.setAttribute('aria-pressed', String(paused));
    button.setAttribute('aria-label', paused ? '水面の動きを再開' : '水面の動きを止める');
    button.textContent = paused ? '動きを再開' : '動きを止める';
  }
  const observer = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
    if (destroyed) return;
    visible = entries.some(entry => entry.target === root && entry.isIntersecting);
    sync();
  }, { threshold: 0 }) : null;
  observer?.observe(root);
  function destroy() {
    if (destroyed) return;
    destroyed = true;
    observer?.disconnect();
    cleanups.forEach(cleanup => cleanup());
    sync();
  }
  listen(button, 'click', () => { paused = !paused; sync(); });
  listen(document, 'visibilitychange', sync);
  listen(window, 'pagehide', event => {
    if (!event.persisted) { destroy(); return; }
    pageActive = false; sync();
  });
  listen(window, 'pageshow', () => { pageActive = true; sync(); });
  sync();
  return {
    setMotion(value) { enabled = Boolean(value); sync(); },
    destroy,
  };
}
