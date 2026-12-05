import { createEventScope } from './event-scope.js';
import { readInteractionChoice } from './interaction-notice.js';

export function mountMotionSettings(root, reduced) {
  if (!root) return null;
  const panel = root.querySelector('[popover]'),
    trigger = root.querySelector('[data-motion-trigger]');
  const toggle = root.querySelector('[data-motion-toggle]'),
    status = root.querySelector('[data-motion-status]');
  if (!panel || typeof panel.showPopover !== 'function') return null;
  const events = createEventScope();
  let enabled = readInteractionChoice() !== 'off';
  function sync() {
    toggle.disabled = reduced.matches;
    toggle.setAttribute('aria-pressed', String(!enabled));
    toggle.textContent = reduced.matches ? '静止表示' : enabled ? '動きを止める' : '動きを再開する';
    status.textContent = reduced.matches
      ? '端末の設定に合わせて静止表示しています。'
      : enabled
        ? 'サイト全体の動きは有効です。'
        : 'サイト全体の動きを停止しています。';
    document.body.dataset.motionPaused = String(!enabled || reduced.matches);
  }
  events.on(toggle, 'click', () => {
    if (reduced.matches) return;
    enabled = !enabled;
    try {
      sessionStorage.setItem('kenji-interactions-v1', enabled ? 'on' : 'off');
    } catch {}
    sync();
    window.dispatchEvent(new CustomEvent('siteinteractionchange', { detail: { enabled } }));
  });
  events.on(panel, 'toggle', (event) => {
    trigger.setAttribute('aria-expanded', String(event.newState === 'open'));
  });
  events.on(root.querySelector('[data-motion-close]'), 'click', () => trigger.focus({ preventScroll: true }));
  events.on(reduced, 'change', sync);
  events.on(window, 'pagehide', (event) => {
    if (!event.persisted) events.dispose();
  });
  root.hidden = false;
  sync();
  return {
    destroy() {
      events.dispose();
      root.hidden = true;
    },
  };
}
