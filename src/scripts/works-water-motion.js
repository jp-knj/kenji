import { createPointFloatMotion, createWaterRippleMotion, waterRippleAmplitude,
  WATER_RIPPLE_LIFETIME, WATER_RIPPLE_UNIT } from './water-point-motion.js';

const instances = new WeakMap();
const inset = 24;
const clamp = (value, limit) => Math.max(-limit, Math.min(limit, value));

/** Move real links as a group; the canvas only paints water in the surrounding space. */
export function mountWorksWaterMotion(root, { motion = true } = {}) {
  if (!root) return null;
  if (instances.has(root)) return instances.get(root);
  const elements = [...root.querySelectorAll('[data-floating-card]')];
  if (!elements.length) return null;
  const canvas = root.querySelector('[data-collection-water]');
  let context;
  try { context = canvas?.getContext('2d'); } catch { /* DOM motion works without Canvas. */ }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const coarse = matchMedia('(pointer: coarse)');
  const float = createPointFloatMotion(), waves = createWaterRippleMotion();
  const cards = elements.map((element, index) => ({
    element, x: 0, y: 0, hovered: false, focused: element.contains(document.activeElement),
    pointers: new Set(), box: { x: 0, y: 0, width: 0, height: 0 },
    point: { floatPhase: index * 1.83 + .3, floatSpeed: Math.PI * 2 / (20 + index * 3.5),
      floatX: 8, floatY: 12, motionGain: 1 },
  }));
  const cleanups = [];
  let enabled = Boolean(motion), destroyed = false, pageActive = true, visible = false;
  let width = 0, height = 0, dpr = 1, frame = 0, previous = null, time = 0;
  let lastPaint = -Infinity, lastPulse = -Infinity, ripples = [];
  let scrollPush = 0, lastScroll = window.scrollY || 0;
  const held = card => card.hovered || card.focused || card.pointers.size > 0;
  const active = () => enabled && !reduced.matches && visible && !document.hidden
    && pageActive && !destroyed && width > 0 && height > 0;
  function listen(target, name, handler, options) {
    target.addEventListener(name, handler, options);
    cleanups.push(() => target.removeEventListener(name, handler, options));
  }
  function place(card) {
    card.element.style.setProperty('--work-x', `${card.x.toFixed(3)}px`);
    card.element.style.setProperty('--work-y', `${card.y.toFixed(3)}px`);
  }
  function disableCanvas() {
    context = null;
    delete root.dataset.worksRipples;
  }
  function clearCanvas() {
    if (!context) return;
    try { context.clearRect(0, 0, width + inset * 2, height + inset * 2); }
    catch { disableCanvas(); }
  }
  function stop() {
    cancelAnimationFrame(frame); frame = 0; previous = null;
    root.dataset.worksMotion = 'off';
  }
  function schedule() {
    if (!active()) { stop(); return; }
    root.dataset.worksMotion = 'on';
    if (!frame) frame = requestAnimationFrame(tick);
  }
  function measure() {
    if (destroyed) return;
    const box = root.getBoundingClientRect();
    width = box.width; height = box.height;
    visible = box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth;
    for (const card of cards) {
      const bounds = card.element.getBoundingClientRect();
      // Subtract our current translation so resize never feeds motion back into layout.
      card.box = { x: bounds.left - box.left - card.x, y: bounds.top - box.top - card.y,
        width: bounds.width, height: bounds.height };
    }
    if (context) {
      try {
        dpr = Math.min(devicePixelRatio || 1, 1.5);
        canvas.width = Math.max(1, Math.round((width + inset * 2) * dpr));
        canvas.height = Math.max(1, Math.round((height + inset * 2) * dpr));
        context.setTransform(dpr, 0, 0, dpr, 0, 0);
      } catch { disableCanvas(); }
    }
    lastPaint = -Infinity;
    schedule();
  }
  function paint() {
    if (!context) return;
    try {
      clearCanvas();
      if (!context || !ripples.length) return;
      context.save();
      context.beginPath();
      context.rect(0, 0, width + inset * 2, height + inset * 2);
      for (const card of cards) {
        // Cut out the whole moving card, including its transparent text area.
        context.rect(card.box.x + card.x + inset - 10, card.box.y + card.y + inset - 10,
          card.box.width + 20, card.box.height + 20);
      }
      context.clip('evenodd');
      context.lineWidth = 1.5; context.lineCap = 'round';
      context.setLineDash([.1, 6]);
      for (const ripple of ripples) {
        const age = time - ripple.born;
        const opacity = waterRippleAmplitude(age, ripple.strength) * .9;
        context.strokeStyle = `rgba(246,243,234,${opacity})`;
        for (const offset of [0, .18]) {
          const radius = (age * 1.12 - offset) * WATER_RIPPLE_UNIT;
          if (radius <= 0) continue;
          context.beginPath();
          context.arc(ripple.x + inset, ripple.y + inset, radius, 0, Math.PI * 2);
          context.stroke();
        }
      }
      context.restore();
    } catch { disableCanvas(); }
  }
  function tick(now) {
    frame = 0;
    if (!active()) { stop(); return; }
    const dt = previous === null ? 0 : Math.min((now - previous) / 1000, .05);
    previous = now; time += dt;
    waves.advance(time);
    ripples = ripples.filter(ripple => time - ripple.born < WATER_RIPPLE_LIFETIME);
    const gain = (coarse.matches ? .5 : 1) * .65;
    const blend = 1 - Math.exp(-dt * 8); // About 0.6s to settle after releasing a held card.
    for (const card of cards) {
      if (held(card)) continue;
      const drift = float.sample(card.point, time);
      // Center the reusable point motion around the card's CSS position.
      const x = drift.x + Math.sin(card.point.floatPhase) * card.point.floatX;
      const y = drift.y + Math.cos(card.point.floatPhase) * card.point.floatY;
      const ripple = waves.sample(card.box.x + card.box.width / 2, card.box.y + card.box.height / 2);
      card.x += (clamp(x + ripple.x, 10) * gain - card.x) * blend;
      card.y += (clamp(clamp(y + ripple.y, 16) + scrollPush * (1 + card.point.floatPhase * .08), 24) * gain - card.y) * blend;
      place(card);
    }
    scrollPush *= Math.exp(-dt * 5);
    if (now - lastPaint >= 1000 / 30) { paint(); lastPaint = now; }
    schedule();
  }
  function pulse(event) {
    if (!active() || !Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return;
    const now = performance.now();
    if (now - lastPulse < 160) return;
    lastPulse = now;
    const box = root.getBoundingClientRect();
    const x = event.clientX - box.left, y = event.clientY - box.top;
    if (x < 0 || y < 0 || x > width || y > height) return;
    const strength = event.type === 'pointerdown' ? 1.1 : .7;
    waves.add(x, y, time, strength);
    if (ripples.length === 5) ripples.shift();
    ripples.push({ x, y, born: time, strength });
  }
  function reset() {
    waves.clear(); ripples = []; time = 0; lastPulse = -Infinity;
    scrollPush = 0; lastScroll = window.scrollY || 0;
    for (const card of cards) { card.x = card.y = 0; place(card); }
    clearCanvas();
  }
  function syncMotion() {
    if (!enabled || reduced.matches) { stop(); reset(); }
    else schedule();
  }
  for (const card of cards) {
    listen(card.element, 'pointerenter', event => { if (event.pointerType !== 'touch') card.hovered = true; });
    listen(card.element, 'pointerleave', () => { card.hovered = false; });
    listen(card.element, 'focusin', () => { card.focused = true; });
    listen(card.element, 'focusout', event => { card.focused = card.element.contains(event.relatedTarget); });
    listen(card.element, 'pointerdown', event => { card.pointers.add(event.pointerId); }, { passive: true });
  }
  const release = event => { for (const card of cards) card.pointers.delete(event.pointerId); };
  listen(window, 'pointerup', release, { passive: true });
  listen(window, 'pointercancel', release, { passive: true });
  listen(window, 'blur', () => {
    for (const card of cards) { card.hovered = false; card.pointers.clear(); }
  });
  listen(root, 'pointermove', event => { if (event.pointerType !== 'touch' && !event.buttons) pulse(event); }, { passive: true });
  listen(root, 'pointerdown', pulse, { passive: true });
  listen(window, 'scroll', () => {
    const position = window.scrollY || 0, delta = clamp(position - lastScroll, 180);
    lastScroll = position;
    if (!active() || Math.abs(delta) < 1) return;
    scrollPush = clamp(scrollPush + delta * .12, 18);
    const now = performance.now();
    if (now - lastPulse < 160) return;
    lastPulse = now;
    const bounds = root.getBoundingClientRect();
    const x = width * .5, y = Math.max(0, Math.min(height, innerHeight * .6 - bounds.top));
    const strength = Math.min(.9, Math.abs(delta) / 100 + .25);
    waves.add(x, y, time, strength);
    if (ripples.length === 5) ripples.shift();
    ripples.push({ x, y, born: time, strength });
  }, { passive: true });
  listen(reduced, 'change', syncMotion);
  listen(coarse, 'change', () => { reset(); schedule(); });
  listen(document, 'visibilitychange', schedule);
  listen(window, 'resize', measure, { passive: true });
  listen(window, 'pagehide', event => { if (event.persisted) { pageActive = false; stop(); } else destroy(); });
  listen(window, 'pageshow', () => { pageActive = true; scrollPush = 0; lastScroll = window.scrollY || 0; measure(); });
  const resize = new ResizeObserver(measure);
  resize.observe(root); cards.forEach(card => resize.observe(card.element));
  const intersection = new IntersectionObserver(entries => {
    visible = entries[0].isIntersecting;
    schedule();
  });
  intersection.observe(root);
  for (const image of root.querySelectorAll('img')) listen(image, 'load', measure);
  document.fonts?.ready.then(measure);

  function destroy() {
    if (destroyed) return;
    destroyed = true; stop(); clearCanvas(); resize.disconnect(); intersection.disconnect();
    cleanups.forEach(cleanup => cleanup());
    for (const card of cards) {
      card.element.style.removeProperty('--work-x'); card.element.style.removeProperty('--work-y');
    }
    delete root.dataset.worksWater; delete root.dataset.worksMotion; delete root.dataset.worksRipples;
    instances.delete(root);
  }
  const instance = { setMotion(value) { enabled = Boolean(value); syncMotion(); }, destroy };
  instances.set(root, instance);
  root.dataset.worksWater = 'true';
  if (context) root.dataset.worksRipples = 'true';
  measure();
  return instance;
}
