import { createEventScope } from './event-scope.js';
import { createFluidImageSurface } from './fluid-image-surface.js';
import { createInkEntrance } from './ink-reveal.js';
import { WATER_TIME_SCALE } from '../data/motion.js';

const instances = new WeakMap();
const clamp = (value, limit) => Math.max(-limit, Math.min(limit, value));

/** One demand-driven clock for native image/SVG surfaces; link geometry stays intact. */
export function mountFluidSurfaces(root = document, { motion = true, rendererFactory = createFluidImageSurface } = {}) {
  if (instances.has(root)) return instances.get(root);
  // Printed artwork owns its water field; a second cloth spring would change its recovery.
  const elements = [...root.querySelectorAll('[data-fluid-surface]')]
    .filter(element => !element.querySelector('[data-fluid-content][data-shared-print]'));
  if (!elements.length) return null;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const coarse = matchMedia('(pointer: coarse)');
  const events = createEventScope();
  const listen = events.on;
  let enabled = Boolean(motion), destroyed = false, pageActive = true;
  let frame = 0, previous = null, time = 0, scrollForce = 0, lastScroll = window.scrollY || 0;
  const surfaces = elements.map((element, index) => ({
    element, index, renderer: undefined, visible: false, gain: 1,
    strength: Math.max(0, Math.min(1, Number(element.dataset.fluidStrength ?? 1))),
    scroll: element.dataset.fluidHeading === undefined && !(element.dataset.inkRoll !== undefined && element.dataset.fluidText === undefined),
    entrance: createInkEntrance(motion && !reduced.matches && element.dataset.inkRoll !== 'none' && element.dataset.inkRoll !== undefined && element.dataset.fluidText === undefined),
    image: element.querySelector('img'),
    x: 0, y: 0, targetX: 0, targetY: 0, bend: 0, velocity: 0, energy: 0,
  }));
  const allowed = () => enabled && !reduced.matches && !document.hidden && pageActive && !destroyed;
  const surfaceGain = (item, box) => Math.min(1, box.width / 420,
    item.element.dataset.fluidText !== undefined && item.element.dataset.fluidHeading === undefined ? box.height / 180 : 1);
  function stop() {
    cancelAnimationFrame(frame); frame = 0; previous = null;
    for (const item of surfaces) delete item.element.dataset.fluidMoving;
  }
  function request() {
    if (allowed() && surfaces.some(item => item.visible) && !frame) frame = requestAnimationFrame(tick);
  }
  function reset(item) {
    item.x = item.y = item.targetX = item.targetY = item.bend = item.velocity = item.energy = 0;
    item.entrance.settle();
    item.renderer?.reset();
    delete item.element.dataset.fluidActive;
    delete item.element.dataset.fluidMoving;
  }
  function release(item) {
    reset(item);
    item.renderer?.destroy();
    item.renderer = undefined;
  }
  function suspend() {
    stop(); scrollForce = 0; lastScroll = window.scrollY || 0;
    surfaces.forEach(reset);
  }
  function measure() {
    if (!observer) return;
    for (const item of surfaces) {
      const box = item.element.getBoundingClientRect();
      item.visible = box.width > 0 && box.height > 0 && box.bottom > 0 && box.top < innerHeight;
      item.gain = surfaceGain(item, box);
      if (!item.visible) release(item);
    }
  }
  function render(item, sweep) {
    const gain = item.gain * item.strength * (coarse.matches ? .45 : 1);
    const active = sweep[1] > 0 || item.energy + Math.abs(item.bend) + Math.abs(item.x) + Math.abs(item.y) > .003;
    item.element.dataset.fluidActive = String(active);
    if (!active) { item.renderer?.reset(); return; }
    if (item.renderer === undefined) item.renderer = rendererFactory(item.element, {onReady: request});
    const painted = item.renderer?.render({time, bend: item.bend * gain, energy: item.energy * gain,
      x: item.x * gain, y: item.y * gain, sweep});
    if (!painted) item.entrance.finish();
  }
  function tick(now) {
    frame = 0;
    if (!allowed()) { suspend(); return; }
    // The WebGL meshes update at 30fps, independent of the display refresh rate.
    if (previous !== null && now - previous < 1000 / 30 - .5) { request(); return; }
    const dt = (previous === null ? 1 / 60 : Math.min((now - previous) / 1000, .04)) * WATER_TIME_SCALE;
    previous = now; time += dt;
    let moving = false;
    for (const item of surfaces) {
      if (!item.visible) continue;
      if (item.image && (!item.image.complete || !item.image.naturalWidth)) continue;
      const sweep = item.entrance.sweep(now);
      const inkSweep = [sweep[0], sweep[1] * (coarse.matches ? .6 : 1)];
      const target = (item.scroll ? scrollForce * (1 + item.index % 3 * .08) : 0) + item.targetY * .5;
      item.velocity += ((target - item.bend) * 85 - item.velocity * 13) * dt;
      item.bend = clamp(item.bend + item.velocity * dt, 2.4);
      const follow = 1 - Math.exp(-dt * 10);
      item.x += (item.targetX - item.x) * follow;
      item.y += (item.targetY - item.y) * follow;
      item.energy *= Math.exp(-dt * 2.8);
      if (item.energy < .002) item.energy = 0;
      const unsettled = item.energy > 0 || Math.abs(item.bend - target) > .002 || Math.abs(item.velocity) > .01
        || Math.abs(item.x - item.targetX) + Math.abs(item.y - item.targetY) > .002
        || (item.scroll && Math.abs(scrollForce) > .002);
      if (!unsettled) { item.bend = target; item.velocity = 0; item.x = item.targetX; item.y = item.targetY; }
      item.element.dataset.fluidMoving = String(unsettled);
      render(item, inkSweep); moving ||= unsettled || inkSweep[1] > 0;
    }
    scrollForce *= Math.exp(-dt * 7);
    if (moving) request(); else stop();
  }
  for (const item of surfaces) {
    for (const image of item.element.querySelectorAll('img')) listen(image, 'load', request);
    const triggers = item.element.dataset.fluidTriggers
      ? [...root.querySelectorAll(item.element.dataset.fluidTriggers)]
      : [item.element.closest('a') || item.element];
    for (const trigger of triggers) {
      const point = event => {
        if (!allowed() || !item.visible || event.pointerType === 'touch') return;
        const box = trigger.getBoundingClientRect();
        if (!box.width || !box.height || !Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return;
        const x = clamp((event.clientX - box.left) / box.width - .5, .5);
        const y = clamp((event.clientY - box.top) / box.height - .5, .5);
        item.energy = Math.min(1.2, item.energy + Math.hypot(x - item.targetX, y - item.targetY) * .8 + .06);
        item.targetX = x; item.targetY = y; request();
      };
      listen(trigger, 'pointerenter', point, { passive: true });
      listen(trigger, 'pointermove', point, { passive: true });
      listen(trigger, 'pointerleave', () => { item.targetX = item.targetY = 0; request(); });
      listen(trigger, 'pointerdown', () => {
        if (!allowed() || !item.visible) return;
        item.energy = 1; item.velocity += 2; request();
      }, { passive: true });
      listen(trigger, 'focusin', () => {
        if (!allowed() || !item.visible) return;
        item.energy = Math.max(item.energy, .4); request();
      });
      listen(trigger, 'focusout', () => { item.targetX = item.targetY = 0; request(); });
    }
  }
  listen(window, 'scroll', () => {
    const y = window.scrollY || 0, delta = clamp(y - lastScroll, 180);
    lastScroll = y;
    if (!allowed() || !surfaces.some(item => item.visible && item.scroll)) return;
    scrollForce = clamp(scrollForce + delta * .009, 1.8);
    for (const item of surfaces) if (item.visible && item.scroll)
      item.energy = Math.min(1.2, item.energy + Math.abs(delta) * .004);
    request();
  }, { passive: true });
  listen(window, 'resize', () => { suspend(); measure(); }, { passive: true });
  listen(window, 'blur', suspend);
  listen(document, 'visibilitychange', () => { suspend(); if (!document.hidden) measure(); });
  listen(reduced, 'change', suspend);
  listen(coarse, 'change', suspend);
  listen(window, 'pagehide', event => { if (event.persisted) { pageActive = false; suspend(); } else destroy(); });
  listen(window, 'pageshow', () => { pageActive = true; suspend(); measure(); });
  const observer = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
    for (const entry of entries) {
      const item = surfaces.find(item => item.element === entry.target);
      if (!item) continue;
      item.visible = entry.isIntersecting && entry.boundingClientRect.width > 0 && entry.boundingClientRect.height > 0;
      item.entrance.observe(item.visible, entry.intersectionRatio ?? 1);
      item.gain = surfaceGain(item, entry.boundingClientRect);
      if (!item.visible) release(item);
    }
    if (!surfaces.some(item => item.visible)) { stop(); scrollForce = 0; }
    else if (surfaces.some(item => item.visible && item.entrance.active)) request();
  }, {threshold:[0, .18]}) : null;
  surfaces.forEach(item => observer?.observe(item.element));
  // Without visibility observation leave the ordinary images untouched.
  if (observer) measure();
  function destroy() {
    if (destroyed) return;
    destroyed = true; suspend(); observer?.disconnect(); events.dispose();
    surfaces.forEach(item => item.renderer?.destroy());
    instances.delete(root);
  }
  const instance = { setMotion(value) {
    enabled = Boolean(value);
    if (!enabled) surfaces.forEach(item => item.entrance.finish());
    suspend();
  }, destroy };
  instances.set(root, instance);
  return instance;
}
