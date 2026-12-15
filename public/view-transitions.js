/* Native multi-page transitions. Links, history and scroll restoration stay
 * browser-owned; visible titles and artwork receive temporary snapshot names. */
(() => {
  'use strict';
  const root = document.documentElement;
  if (!root) return;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const supported = 'onpageswap' in window && 'onpagereveal' in window;
  const policy = document.createElement('style');
  policy.id = 'page-transition-policy';
  document.head.append(policy);
  const promoted = new Map();
  const activationKey = 'yohaku:page-transition';
  let enabled = false, operation = null, clicked = null;

  function setState(state) {
    root.dataset.vtState = state;
    window.dispatchEvent(new CustomEvent('siteviewtransitionstatechange', {detail: {state}}));
  }
  function clearNames() {
    for (const [element, previous] of promoted) {
      if (previous) element.style.setProperty('view-transition-name', previous);
      else element.style.removeProperty('view-transition-name');
    }
    promoted.clear();
  }
  function name(element, value) {
    if (!element || promoted.has(element)) return;
    promoted.set(element, element.style.getPropertyValue('view-transition-name'));
    element.style.setProperty('view-transition-name', value);
  }
  function visible(element) {
    const rect = element.getBoundingClientRect();
    const style = window.getComputedStyle(element);
    return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0
      && rect.top < window.innerHeight && rect.left < window.innerWidth
      && style.visibility !== 'hidden' && style.display !== 'none';
  }
  function pick(selector, key, attribute, scope) {
    const candidates = [...document.querySelectorAll(selector)].filter(element =>
      (!attribute || element.dataset[attribute] === key) && visible(element));
    return candidates.find(element => scope?.contains(element)) || candidates[0];
  }
  function nameTitle(title, prefix) {
    if (!title) return;
    const words = [...title.querySelectorAll('[data-vt-word]')];
    if (words.length) words.forEach((word, index) => name(word, `${prefix}-${index}`));
    else name(title, prefix);
  }
  function reset() {
    operation = null; clicked = null; clearNames();
    root.dataset.vtFrom = ''; root.dataset.vtTo = '';
    root.dataset.vtAnimation = 'none'; root.dataset.vtShared = '';
    setState(supported ? 'initial' : 'unsupported');
  }
  function skip(record) {
    if (operation !== record || record.skipped) return;
    record.skipped = true;
    try { record.transition.skipTransition(); } catch { /* Navigation still completes. */ }
    clearNames(); setState('skipped');
  }
  function syncPolicy() {
    enabled = supported && !reduced.matches;
    policy.textContent = `@view-transition { navigation: ${enabled ? 'auto' : 'none'}; }`;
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
  // Some browsers support cross-document transitions without navigation.activation.
  // Hand off only the next native navigation, including its history direction.
  function rememberActivation(event) {
    try {
      window.sessionStorage.removeItem(activationKey);
      const activation = event.activation;
      if (!event.viewTransition || !pathname(activation?.entry?.url)) return;
      window.sessionStorage.setItem(activationKey, JSON.stringify({
        from:{url:window.location.href}, entry:{url:activation.entry.url},
        navigationType:activation.navigationType, at:Date.now(),
      }));
    } catch { /* Storage restrictions must not interrupt navigation or its fade. */ }
  }
  function incomingActivation() {
    let saved;
    try {
      const value = window.sessionStorage.getItem(activationKey);
      window.sessionStorage.removeItem(activationKey);
      saved = JSON.parse(value || 'null');
    } catch { /* Native activation remains the preferred source. */ }
    const native = Reflect.get(window, 'navigation')?.activation;
    if (native?.from?.url) return native;
    if (saved && pathname(saved.from?.url) && saved.entry?.url === window.location.href
      && ['push', 'replace', 'traverse'].includes(saved.navigationType)
      && Number.isFinite(saved.at) && Date.now() - saved.at >= 0 && Date.now() - saved.at < 30000)
      return saved;
    return null;
  }
  const article = path => /^\/journal\/[^/]+\/$/.test(path);
  function prepare(phase, activation, homeAnchor = false) {
    const from = phase === 'leaving' ? window.location.pathname : pathname(activation?.from?.url);
    const to = phase === 'leaving' ? pathname(activation?.entry?.url) : window.location.pathname;
    root.dataset.vtFrom = from; root.dataset.vtTo = to;
    if (phase === 'entering' && !activation) {
      // Keep the native page fade when both metadata APIs and storage are absent.
      root.dataset.vtAnimation = 'shared';
      return true;
    }
    if (!from || !to || (from === to && !homeAnchor)) return false;
    const returningHome = homeAnchor || (to === '/' && activation?.navigationType !== 'traverse'
      && !(phase === 'entering' ? window.location.hash : new URL(activation.entry.url).hash));
    root.dataset.vtAnimation = returningHome ? 'home' : 'shared';
    const key = returningHome ? '' : article(to) && !article(from) ? to : article(from) && !article(to) ? from : '';
    if (key) {
      const scope = phase === 'leaving' && pathname(clicked?.href) === key
        ? clicked?.closest('[data-work-switch], [data-journal-section]') : null;
      const title = pick('[data-vt-key]', key, 'vtKey', scope);
      const section = title?.closest('[data-work-switch], [data-journal-section]');
      // Commit the selected cover before either snapshot, even if a fast click
      // overtakes the preview's hover delay or an asynchronous image load.
      if (section) window.dispatchEvent(new CustomEvent('siteviewtransitionprepare', {
        detail: {key, section},
      }));
      // Match the complete heading, even when a card uses different wording or
      // line breaks. Word-level names cannot pair those two representations.
      name(title, 'selected-title');
      // The preview link contains the actual selected canvas; mobile uses the thumbnail.
      const image = pick('[data-work-preview][data-vt-image], [data-journal-preview-link][data-vt-image]', key, 'vtImage', section)
        || pick('[data-vt-image]', key, 'vtImage', section);
      name(image, 'selected-image');
      root.dataset.vtShared = key;
    } else if (!returningHome && ((from === '/' && to === '/journal/') || (from === '/journal/' && to === '/'))) {
      nameTitle(pick('[data-vt-journal]'), 'journal-title');
    }
    if (returningHome && phase === 'entering' && window.scrollY < 8) {
      for (const [selector, value] of [
        ['.ink-hero-field', 'hero-field'], ['.hero-graphic', 'hero-mark'],
        ['.hero-byline', 'hero-byline'], ['.ink-hero-note', 'hero-note'],
      ]) name(pick(selector), value);
    }
    return true;
  }
  function observe(promise, success, failure) {
    if (promise && typeof promise.then === 'function') Promise.resolve(promise).then(success, failure).catch(() => {});
  }
  function begin(transition, phase, activation, deferPreparation = false) {
    clearNames();
    const record = {transition, phase, ready: false, skipped: false};
    operation = record;
    root.dataset.vtShared = ''; root.dataset.vtAnimation = 'none';
    if (phase === 'entering' && window.location.pathname === '/') {
      // The page transition owns this return; never replay the first-visit loader.
      root.dataset.heroEntrance = 'skipped';
      delete root.dataset.heroEntranceStart;
      window.dispatchEvent(new CustomEvent('heroentrancestatechange'));
    }
    setState(phase); // Settle temporary type and hover layers before naming snapshots.
    let prepared = deferPreparation;
    try { if (enabled && !deferPreparation) prepared = prepare(phase, activation); }
    catch { /* A missing node can only remove animation, never navigation. */ }
    observe(transition.ready, () => {
      if (operation !== record) return;
      record.ready = true;
      if (phase === 'entering' && !record.skipped) setState('active');
      // The outgoing snapshot is captured; don't retain names in BFCache.
      if (phase === 'leaving') clearNames();
    }, () => {
      if (operation !== record) return;
      if (phase === 'entering') skip(record);
      else clearNames(); // Outgoing ready normally rejects as the document hides.
    });
    observe(transition.finished, () => {
      if (operation !== record) return;
      operation = null; clicked = null; clearNames();
      setState(record.skipped || (phase === 'entering' && !record.ready) ? 'skipped' : 'complete');
    }, () => {
      if (operation !== record) return;
      operation = null; clicked = null; clearNames(); setState('skipped');
    });
    observe(transition.updateCallbackDone, () => {}, () => {});
    if (!enabled || !prepared) skip(record);
    return record;
  }
  function returnToTop(link) {
    if (!enabled || typeof document.startViewTransition !== 'function') return false;
    if (operation) skip(operation);
    const activation = {from:{url:window.location.href}, entry:{url:link.href}, navigationType:'push'};
    let record;
    try {
      const transition = document.startViewTransition(() => {
        if (operation !== record) return; // A later click or navigation superseded this return.
        // Retain the anchor's native URL/history behavior; finish scrolling before
        // capturing Hero, so the same composition is used on every brand click.
        window.location.hash = '#top';
        window.scrollTo({top:0, left:0, behavior:'instant'});
        if (!record.skipped && enabled) prepare('entering', activation, true);
      });
      // Hero names belong only to the new snapshot, after the scroll above.
      record = begin(transition, 'entering', activation, true);
      return true;
    } catch { reset(); return false; }
  }
  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target?.closest?.('a[href]');
    if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
    if (pathname(link.href)) clicked = link;
    if (link.hasAttribute('data-vt-brand') && window.location.pathname === '/'
      && pathname(link.href) === '/' && new URL(link.href).hash === '#top'
      && returnToTop(link)) event.preventDefault();
  }, {capture:true});
  window.addEventListener('pageswap', event => {
    rememberActivation(event);
    if (!event.viewTransition) { reset(); return; }
    begin(event.viewTransition, 'leaving', event.activation);
  });
  window.addEventListener('pagereveal', event => {
    operation = null; clearNames(); syncPolicy();
    const activation = incomingActivation();
    if (!event.viewTransition) { reset(); return; }
    begin(event.viewTransition, 'entering', activation);
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted && (!operation || operation.phase === 'leaving')) { reset(); syncPolicy(); }
  });
  window.addEventListener('pagehide', () => {
    if (!operation || operation.phase !== 'leaving') reset();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && operation?.phase === 'entering') skip(operation);
  });
  // Scrolling or using the keyboard should immediately release the visual overlay.
  for (const type of ['wheel', 'touchstart', 'keydown']) window.addEventListener(type, () => {
    if (operation?.phase === 'entering') skip(operation);
  }, {passive:true});
  reduced.addEventListener('change', syncPolicy);
  reset(); syncPolicy();
})();
