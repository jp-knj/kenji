const STORAGE_KEY = 'kenji-interactions-v1';

export function readInteractionChoice() {
  try {
    const choice = sessionStorage.getItem(STORAGE_KEY);
    return choice === 'on' || choice === 'off' ? choice : null;
  } catch { return null; }
}

export function rememberInteractionChoice(enabled) {
  try { sessionStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off'); }
  catch { /* The current visit still works when storage is unavailable. */ }
  window.dispatchEvent(new CustomEvent('siteinteractionchange', {detail: {enabled: Boolean(enabled)}}));
}

export function mountInteractionNotice({onChoose}) {
  const dialog = document.querySelector('#interaction-notice');
  if (!dialog) return null;
  const enable = dialog.querySelector('[data-interaction-enable]');
  const quiet = dialog.querySelector('[data-interaction-quiet]');
  if (!enable || !quiet) return null;
  const controller = new AbortController(), options = {signal: controller.signal};
  let decided = false;
  function choose(enabled) {
    if (decided) return;
    decided = true;
    controller.abort();
    document.documentElement.classList.remove('interaction-notice-open');
    if (typeof dialog.close === 'function') dialog.close();
    else dialog.removeAttribute('open');
    onChoose(enabled);
  }
  enable.addEventListener('click', () => choose(true), options);
  quiet.addEventListener('click', () => choose(false), options);
  dialog.addEventListener('cancel', event => { event.preventDefault(); choose(false); }, options);
  dialog.addEventListener('close', () => choose(false), options);
  dialog.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); choose(false); }
  }, options);
  try {
    if (typeof dialog.showModal !== 'function') throw new Error('Modal dialogs unavailable');
    dialog.showModal();
    document.documentElement.classList.add('interaction-notice-open');
  } catch {
    // Older browsers keep the same buttons usable as a non-modal notice.
    dialog.setAttribute('open', '');
    enable.focus({preventScroll: true});
  }
  return {choose};
}
