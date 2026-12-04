const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

/** A rigid SVG card follows a damped spring; its link and text never move. */
export function mountWorkFloat(root, { motion = true } = {}) {
  const card = root?.querySelector('[data-work-float-card]');
  if (!root || !card) return null;
  const link = root.closest('[data-work-link]');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  const cleanups = [], position = [0, 0, 0, 0, 0], velocity = [...position], target = [...position];
  const limits = [4, 9, 2, 2, 2];
  const stiffness = root.dataset.floatVariant === 'slow' ? 110 : 130;
  const damping = Math.sqrt(stiffness) * 1.4;
  const original = new Map(['transform', '--work-float-shadow'].map(name => [name, {
    value: card.style.getPropertyValue(name), priority: card.style.getPropertyPriority(name),
  }]));
  const originalReady = root.dataset.floatReady, originalState = root.dataset.floatState;
  let enabled = Boolean(motion), destroyed = false, pageActive = true, visible = false;
  let hovered = false, focused = false, entered = false, frame = 0, lastTime = null, observer;
  function listen(node, name, handler, options) {
    if (!node) return;
    node.addEventListener(name, handler, options);
    cleanups.push(() => node.removeEventListener(name, handler, options));
  }
  function restoreStyles() {
    for (const [name, saved] of original) {
      if (saved.value) card.style.setProperty(name, saved.value, saved.priority);
      else card.style.removeProperty(name);
    }
  }
  const allowed = () => enabled && !reduced.matches && fine.matches && visible && !document.hidden && pageActive && !destroyed;
  const unsettled = () => position.some((value, index) => Math.abs(value - target[index]) > .003 || Math.abs(velocity[index]) > .015);
  function isVisible() {
    const bounds = root.getBoundingClientRect();
    return bounds.width > 0 && bounds.height > 0 && bounds.bottom > 0 && bounds.top < innerHeight;
  }
  function paint() {
    if (position.every(value => value === 0)) { restoreStyles(); return; }
    const [x, y, rx, ry, rz] = position.map(value => value.toFixed(3));
    const base = original.get('transform').value;
    card.style.transform = `${base && base !== 'none' ? `${base} ` : ''}perspective(1000px) translate3d(${x}px,${y}px,0) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg)`;
    card.style.setProperty('--work-float-shadow', clamp(-position[1] / 9, 0, 1).toFixed(3));
  }
  function stop() {
    cancelAnimationFrame(frame); frame = 0; lastTime = null;
    position.fill(0); velocity.fill(0); target.fill(0);
    hovered = focused = false;
    restoreStyles(); root.dataset.floatState = 'still';
  }
  function schedule() {
    if (!frame && allowed() && unsettled()) {
      root.dataset.floatState = 'active'; frame = requestAnimationFrame(tick);
    }
  }
  function tick(now) {
    frame = 0;
    if (!allowed()) { stop(); return; }
    const dt = lastTime === null ? 1 / 60 : clamp((now - lastTime) / 1000, 0, .04);
    lastTime = now;
    // Small fixed substeps keep the spring stable after dropped frames.
    const steps = Math.max(1, Math.ceil(dt * 120)), step = dt / steps;
    for (let n = 0; n < steps; n++) for (let i = 0; i < position.length; i++) {
      velocity[i] += ((target[i] - position[i]) * stiffness - velocity[i] * damping) * step;
      const next = position[i] + velocity[i] * step;
      position[i] = clamp(next, -limits[i], limits[i]);
      if (position[i] !== next) velocity[i] = 0;
    }
    if (!unsettled()) {
      position.splice(0, position.length, ...target); velocity.fill(0);
      root.dataset.floatState = 'still'; lastTime = null;
    }
    paint(); schedule();
  }
  function aim(values) {
    target.splice(0, target.length, ...values); schedule();
  }
  function move(event) {
    if (event.pointerType !== 'mouse' || !allowed()) return;
    const bounds = root.getBoundingClientRect();
    const u = (event.clientX - bounds.left) / bounds.width, v = (event.clientY - bounds.top) / bounds.height;
    if (!Number.isFinite(u) || !Number.isFinite(v) || u < 0 || u > 1 || v < 0 || v > 1) return;
    hovered = true;
    const x = u * 2 - 1, y = v * 2 - 1;
    aim([x * 3.5, -7 + y, -y * 1.5, x * 1.7, x * 1.3]);
  }
  function leave() {
    hovered = false;
    aim(focused ? [0, -4.5, 0, 0, -.6] : [0, 0, 0, 0, 0]);
  }
  function enterOnce() {
    if (entered || !visible) return;
    entered = true;
    if (!allowed() || hovered || focused) return;
    // One brief invitation on entry; there is no continuous floating loop.
    position[1] = -2; position[4] = -.45; velocity[1] = -4;
    paint(); schedule();
  }
  function sync() {
    stop(); visible = isVisible();
  }
  function setMotion(value) {
    if (destroyed) return;
    enabled = Boolean(value); sync();
  }
  function destroy() {
    if (destroyed) return;
    destroyed = true; stop(); observer?.disconnect();
    cleanups.forEach(cleanup => cleanup());
    if (originalReady === undefined) delete root.dataset.floatReady; else root.dataset.floatReady = originalReady;
    if (originalState === undefined) delete root.dataset.floatState; else root.dataset.floatState = originalState;
  }
  listen(root, 'pointerenter', move, { passive: true });
  listen(root, 'pointermove', move, { passive: true });
  listen(root, 'pointerleave', leave);
  listen(root, 'pointercancel', sync);
  listen(link, 'focusin', () => {
    if (!allowed()) return;
    focused = true;
    if (!hovered) aim([0, -4.5, 0, 0, -.6]);
  });
  listen(link, 'focusout', event => {
    if (event.relatedTarget && link.contains(event.relatedTarget)) return;
    focused = false; if (!hovered) aim([0, 0, 0, 0, 0]);
  });
  listen(reduced, 'change', sync); listen(fine, 'change', sync);
  listen(window, 'blur', sync); listen(window, 'resize', sync, { passive: true });
  listen(document, 'visibilitychange', sync);
  listen(window, 'pagehide', event => {
    pageActive = false; stop(); if (!event.persisted) destroy();
  });
  listen(window, 'pageshow', () => { pageActive = true; sync(); });
  visible = isVisible(); root.dataset.floatReady = 'true'; root.dataset.floatState = 'still';
  if (typeof IntersectionObserver === 'function') {
    try {
      observer = new IntersectionObserver(entries => {
        if (destroyed) return;
        visible = entries.some(entry => entry.isIntersecting);
        if (!visible) stop(); else enterOnce();
      }, { threshold: .1 });
      observer.observe(root);
    } catch { observer?.disconnect(); observer = null; }
  }
  if (!observer) {
    listen(window, 'scroll', () => {
      visible = isVisible(); if (!visible) stop(); else enterOnce();
    }, { passive: true });
    enterOnce();
  }
  return { setMotion, destroy };
}
