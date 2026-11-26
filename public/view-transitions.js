/* Native, cross-document transitions. Load as a classic script in <head>.
 * Navigation, history, focus and scrolling remain the browser's responsibility.
 */
(() => {
  'use strict';

  const root = document.documentElement;
  if (!root) return;
  const storageKey = 'kenji-view-transition';
  const handoffLifetime = 5000;
  const clickLifetime = 2000;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const supportsEvents = 'onpageswap' in window && 'onpagereveal' in window;
  let operation = null;
  let lastClick = null;

  function setState(state) {
    root.dataset.vtState = state;
    window.dispatchEvent(new CustomEvent('siteviewtransitionstatechange', { detail: { state } }));
  }

  function restoreNames(record) {
    if (!record) return;
    for (const item of record.names.splice(0)) {
      // Do not undo a later, unrelated owner's style change.
      if (item.element.style.getPropertyValue('view-transition-name') !== item.name) continue;
      if (item.previous) item.element.style.setProperty('view-transition-name', item.previous, item.priority);
      else item.element.style.removeProperty('view-transition-name');
    }
  }

  function reset() {
    restoreNames(operation);
    operation = null;
    lastClick = null;
    delete root.dataset.vtDirection;
    root.dataset.vtShared = '';
    root.dataset.vtBrandShared = 'false';
    root.dataset.vtFrom = '';
    root.dataset.vtTo = '';
    setState(supportsEvents ? 'initial' : 'unsupported');
  }

  function sameOriginUrl(value) {
    if (typeof value !== 'string' || !value) return null;
    try {
      const url = new URL(value, window.location.href);
      return url.origin === window.location.origin && /^https?:$/.test(url.protocol) ? url : null;
    } catch { return null; }
  }

  function isPath(value) {
    if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return false;
    const url = sameOriginUrl(value);
    return Boolean(url && url.pathname === value && !url.search && !url.hash);
  }

  function clearHandoff() {
    try { window.sessionStorage.removeItem(storageKey); } catch { /* Optional handoff. */ }
  }

  function writeHandoff(value) {
    try {
      window.sessionStorage.removeItem(storageKey);
      window.sessionStorage.setItem(storageKey, JSON.stringify(value));
      return true;
    } catch { return false; }
  }

  function takeHandoff() {
    try {
      const raw = window.sessionStorage.getItem(storageKey);
      window.sessionStorage.removeItem(storageKey);
      if (!raw) return null;
      const value = JSON.parse(raw);
      if (!value || !isPath(value.from) || !isPath(value.to)) return null;
      if (value.direction !== 'forwards' && value.direction !== 'backwards') return null;
      if (typeof value.sharedKey !== 'string' || typeof value.brand !== 'boolean') return null;
      if (!Number.isFinite(value.timestamp)) return null;
      const age = Date.now() - value.timestamp;
      if (age < 0 || age > handoffLifetime) return null;
      return value;
    } catch { return null; }
  }

  function traversalDirection(activation) {
    if (activation?.navigationType !== 'traverse') return null;
    const from = activation.from?.index;
    const to = activation.entry?.index;
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from === to) return null;
    return to < from ? 'backwards' : 'forwards';
  }

  function directionFor(activation, from, to, handoff = null) {
    const traversal = traversalDirection(activation);
    if (traversal) return traversal;
    if (handoff) return handoff.direction;
    // Home: 0, collection / type-study: 1, article: 2.
    const depth = path => path.split('/').filter(Boolean).length;
    return from && to && depth(to) < depth(from) ? 'backwards' : 'forwards';
  }

  function articleKey(path) {
    return /^\/(?:journal|works)\/[a-z0-9]+(?:-[a-z0-9]+)*\/$/.test(path) ? path : '';
  }

  function possibleSharedKey(from, to) {
    const fromArticle = articleKey(from);
    const toArticle = articleKey(to);
    // Related articles have different identities, even when both have an h1.
    if (fromArticle && toArticle) return fromArticle === toArticle ? fromArticle : '';
    if (toArticle && (from === '/' || from === '/journal/' || from === '/works/')) return toArticle;
    if (fromArticle && (to === '/' || to === '/journal/' || to === '/works/')) return fromArticle;
    return '';
  }

  function isVisible(element) {
    if (!(element instanceof HTMLElement) || !element.isConnected) return false;
    for (let node = element; node; node = node.parentElement) {
      const style = window.getComputedStyle(node);
      if (style.display === 'none' || style.visibility !== 'visible' || Number(style.opacity) === 0 || style.contentVisibility === 'hidden') return false;
    }
    const box = element.getBoundingClientRect();
    const width = window.innerWidth || root.clientWidth;
    const height = window.innerHeight || root.clientHeight;
    // Partial/offscreen headings would otherwise fly in from outside the viewport.
    return box.width > 0 && box.height > 0 && box.top >= 0 && box.left >= 0 && box.bottom <= height && box.right <= width;
  }

  function visibleTitle(key) {
    if (!key) return null;
    const matches = [...document.querySelectorAll('[data-vt-key]')].filter(element => element.dataset.vtKey === key && isVisible(element));
    return matches.length === 1 ? matches[0] : null;
  }

  function visibleBrand() {
    const matches = [...document.querySelectorAll('[data-vt-brand]')].filter(isVisible);
    return matches.length === 1 ? matches[0] : null;
  }

  function nameElement(record, element, name) {
    if (!element) return;
    record.names.push({ element, name, previous: element.style.getPropertyValue('view-transition-name'), priority: element.style.getPropertyPriority('view-transition-name') });
    element.style.setProperty('view-transition-name', name);
  }

  function observe(promise, success, failure) {
    // pageswap.ready normally rejects when the old document becomes hidden.
    // Handle both branches, including any exception from a cleanup callback.
    if (promise && typeof promise.then === 'function') Promise.resolve(promise).then(success, failure).catch(() => {});
  }

  function finish(record, failed = false) {
    restoreNames(record);
    if (operation !== record) return;
    operation = null;
    delete root.dataset.vtDirection;
    setState(failed || record.skipped || (record.phase === 'entering' && !record.ready) ? 'skipped' : 'complete');
  }

  function begin(transition, phase, from, to, direction) {
    restoreNames(operation);
    const record = { transition, phase, names: [], skipped: false, ready: false };
    operation = record;
    root.dataset.vtFrom = from;
    root.dataset.vtTo = to;
    root.dataset.vtDirection = direction;
    root.dataset.vtShared = '';
    root.dataset.vtBrandShared = 'false';
    // Text effects can restore their transforms before the visibility test/snapshot.
    setState(phase);

    observe(transition.ready, () => {
      record.ready = true;
      if (phase !== 'entering') return;
      restoreNames(record);
      if (operation === record && !record.skipped) setState('active');
    }, () => {
      if (phase !== 'entering') return;
      record.skipped = true;
      restoreNames(record);
      if (operation === record) setState('skipped');
    });
    observe(transition.finished, () => finish(record), () => finish(record, true));
    observe(transition.updateCallbackDone, () => {}, () => {});
    return record;
  }

  function skip(record) {
    record.skipped = true;
    restoreNames(record);
    if (operation === record) setState('skipped');
    try { record.transition.skipTransition(); } catch { /* Navigation still proceeds. */ }
  }

  // Observe normal links only; never prevent a click or start a synthetic transition.
  document.addEventListener('click', event => {
    lastClick = null;
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = event.composedPath().find(node => node instanceof HTMLAnchorElement && node.hasAttribute('href'));
    if (!anchor || anchor.hasAttribute('download') || (anchor.target && anchor.target.toLowerCase() !== '_self')) return;
    const url = sameOriginUrl(anchor.href);
    if (!url || (url.pathname === location.pathname && url.search === location.search)) return;
    lastClick = { url: url.href, timestamp: Date.now() };
  }, { passive: true });

  window.addEventListener('pageswap', event => {
    clearHandoff();
    if (!event.viewTransition) { reset(); return; }
    const activation = event.activation;
    // An actual destination always wins over a remembered click (e.g. redirects).
    let to = sameOriginUrl(activation?.entry?.url);
    if (!activation?.entry?.url && lastClick && Date.now() - lastClick.timestamp <= clickLifetime) to = sameOriginUrl(lastClick.url);
    const fromPath = location.pathname;
    const toPath = to?.pathname || '';
    lastClick = null;
    const record = begin(event.viewTransition, 'leaving', fromPath, toPath, directionFor(activation, fromPath, toPath));
    if (reducedMotion.matches) { skip(record); return; }
    if (!to) return;

    const key = possibleSharedKey(fromPath, toPath);
    const title = visibleTitle(key);
    const brand = visibleBrand();
    const sharedKey = title ? key : '';
    const stored = writeHandoff({ from: fromPath, to: toPath, direction: root.dataset.vtDirection, sharedKey, brand: Boolean(brand), timestamp: Date.now() });
    // If handoff is unavailable, both title and brand remain in the root snapshot.
    if (!stored) return;
    nameElement(record, title, 'entry-title');
    nameElement(record, brand, 'site-brand');
    root.dataset.vtShared = sharedKey;
    root.dataset.vtBrandShared = String(Boolean(brand));
  });

  window.addEventListener('pagereveal', event => {
    // In BFCache this script is not executed again. Retire its previous operation.
    restoreNames(operation);
    operation = null;
    lastClick = null;
    const handoff = takeHandoff();
    if (!event.viewTransition) { reset(); return; }

    const activation = window.navigation?.activation;
    const from = sameOriginUrl(activation?.from?.url);
    const to = sameOriginUrl(activation?.entry?.url);
    const validActivation = Boolean(from && to && to.pathname === location.pathname);
    const matchesActivation = validActivation && handoff?.from === from.pathname && handoff.to === to.pathname;
    // Some native MPA implementations lack NavigationActivation. A fresh, consumed
    // handoff may identify that navigation, but never override a conflicting activation.
    const matchesFallback = !activation && handoff?.to === location.pathname;
    const matched = matchesActivation || matchesFallback ? handoff : null;
    const fromPath = validActivation ? from.pathname : matched?.from || '';
    const toPath = location.pathname;
    const record = begin(event.viewTransition, 'entering', fromPath, toPath, directionFor(activation, fromPath, toPath, matched));
    if (reducedMotion.matches) { skip(record); return; }
    if (!matched) return;

    const key = possibleSharedKey(fromPath, toPath);
    const title = matched.sharedKey && matched.sharedKey === key ? visibleTitle(key) : null;
    const brand = matched.brand ? visibleBrand() : null;
    nameElement(record, title, 'entry-title');
    nameElement(record, brand, 'site-brand');
    root.dataset.vtShared = title ? key : '';
    root.dataset.vtBrandShared = String(Boolean(brand));
  });

  window.addEventListener('pageshow', event => {
    // Do not erase a new entering transition if pageshow follows pagereveal.
    if (event.persisted && (!operation || operation.phase === 'leaving')) reset();
  });
  window.addEventListener('pagehide', () => {
    lastClick = null;
    // Outgoing names must survive until its snapshot is taken: finished handles it.
    if (!operation || operation.phase !== 'leaving') reset();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    lastClick = null;
    if (operation?.phase === 'entering') skip(operation);
    else if (!operation) reset();
  });
  reducedMotion.addEventListener('change', () => {
    if (!reducedMotion.matches || !operation) return;
    if (operation.phase === 'leaving') clearHandoff();
    skip(operation);
  });

  reset();
})();
