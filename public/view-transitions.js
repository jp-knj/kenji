/* Keep navigation immediate, including visits from an older cached document.
 * Links, history, focus and scroll restoration remain browser-owned.
 * Load as a classic head script after the shared transition stylesheet.
 */
(() => {
  'use strict';
  const root = document.documentElement;
  if (!root) return;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const supported = 'onpageswap' in window && 'onpagereveal' in window;
  const policy = document.createElement('style');
  policy.id = 'page-transition-policy';
  document.head.append(policy);
  let enabled = false, operation = null;
  try {
    // Retire the old route-specific title/direction handoff.
    window.sessionStorage.removeItem('kenji-view-transition');
  } catch { /* The OS motion preference also works when storage is unavailable. */ }

  function setState(state) {
    root.dataset.vtState = state;
    window.dispatchEvent(new CustomEvent('siteviewtransitionstatechange', {detail: {state}}));
  }
  function reset() {
    operation = null;
    delete root.dataset.vtDirection;
    root.dataset.vtShared = '';
    root.dataset.vtBrandShared = 'false';
    root.dataset.vtFrom = '';
    root.dataset.vtTo = '';
    root.dataset.vtAnimation = 'none';
    setState(supported ? 'initial' : 'unsupported');
  }
  function skip(record) {
    if (operation !== record || record.skipped) return;
    record.skipped = true;
    try { record.transition.skipTransition(); } catch { /* Navigation still completes. */ }
    setState('skipped');
  }
  function syncPolicy() {
    // The opening is opt-in after its first visit, never a page-navigation cost.
    enabled = false;
    policy.textContent = '@view-transition { navigation: none; }';
    root.dataset.vtMotion = enabled ? 'on' : 'off';
    if (!enabled && operation) skip(operation);
  }
  function pathname(value) {
    if (!value) return '';
    try {
      const url = new URL(value, window.location.href);
      return url.origin === window.location.origin ? url.pathname : '';
    } catch { return ''; }
  }
  function observe(promise, success, failure) {
    if (promise && typeof promise.then === 'function') Promise.resolve(promise).then(success, failure).catch(() => {});
  }
  function begin(transition, phase, activation) {
    const record = {transition, phase, ready: false, skipped: false};
    operation = record;
    if (phase === 'entering' && window.location.pathname === '/') {
      root.dataset.heroEntrance = 'skipped';
      delete root.dataset.heroEntranceStart;
      window.dispatchEvent(new CustomEvent('heroentrancestatechange'));
    }
    root.dataset.vtFrom = phase === 'leaving' ? window.location.pathname : pathname(activation?.from?.url);
    root.dataset.vtTo = phase === 'leaving' ? pathname(activation?.entry?.url) : window.location.pathname;
    root.dataset.vtAnimation = 'none';
    setState(phase);
    observe(transition.ready, () => {
      if (operation !== record) return;
      record.ready = true;
      if (phase === 'entering' && !record.skipped) setState('active');
    }, () => {
      // Outgoing ready promises normally reject when their document is hidden.
      if (phase === 'entering') skip(record);
    });
    observe(transition.finished, () => {
      if (operation !== record) return;
      operation = null;
      const skipped = record.skipped || (phase === 'entering' && !record.ready);
      setState(skipped ? 'skipped' : 'complete');
    }, () => {
      if (operation !== record) return;
      operation = null;
      setState('skipped');
    });
    observe(transition.updateCallbackDone, () => {}, () => {});
    if (!enabled) skip(record);
  }
  window.addEventListener('pageswap', event => {
    if (!event.viewTransition) { reset(); return; }
    begin(event.viewTransition, 'leaving', event.activation);
  });
  window.addEventListener('pagereveal', event => {
    // Reconcile the OS preference when an old document returns from BFCache.
    operation = null;
    syncPolicy();
    if (!event.viewTransition) { reset(); return; }
    begin(event.viewTransition, 'entering', Reflect.get(window, 'navigation')?.activation);
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted && (!operation || operation.phase === 'leaving')) reset();
  });
  window.addEventListener('pagehide', () => {
    if (!operation || operation.phase !== 'leaving') reset();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    if (operation?.phase === 'entering') skip(operation);
    else if (!operation) reset();
  });
  reduced.addEventListener('change', syncPolicy);
  reset();
  syncPolicy();
})();
