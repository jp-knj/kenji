import {
  createStippleGeometry, createStipplePaints, STIPPLE_FALLBACK_PALETTE, STIPPLE_SURFACE,
} from '../data/closing-stipple.js';
import {STIPPLE_BREAKPOINT, stippleRadius} from '../data/water-stipple.js';
import {createWaterPointMotion, createPointFloatMotion, createWaterRippleMotion} from './water-point-motion.js';

const TAU = Math.PI * 2;
const FRAME_INTERVAL = 1000 / 30 - .4;
const controls = 'a, button, input, select, textarea, [role="button"], [contenteditable="true"]';

/** Fine points follow slow water swells only while this section is visible. */
function mountClosingStipple(element) {
  const canvas = element.querySelector(':scope > canvas');
  const context = canvas?.getContext('2d', {alpha: true});
  if (!context) return null;
  const interactionElement = element.closest('#contact') || element;
  const mobileQuery = matchMedia(`(max-width: ${STIPPLE_BREAKPOINT}px)`);
  const water = createWaterPointMotion();
  const floating = createPointFloatMotion();
  const ripples = createWaterRippleMotion();
  const abort = new AbortController();
  const listen = (target, type, callback, options = {}) =>
    target.addEventListener(type, callback, {...options, signal: abort.signal});
  let width = 0, height = 0, dpr = 1, mobile = false, target = '';
  let geometry = null, paints = [], groups = [], radii = new Float32Array(0);
  let frame = 0, paintCount = 0, visible = false, pageActive = true, destroyed = false;
  let enabled = false;
  let time = 0, lastPaint = null;
  let pointer = null, resizeObserver, intersection;
  let lastRippleTime = -Infinity, lastRipplePointer = null, nextAmbient = 1.2, ambientIndex = 0;

  const canDraw = () => !destroyed && pageActive && visible && !document.hidden
    && geometry && width > 0 && height > 0;
  const stop = () => { cancelAnimationFrame(frame); frame = 0; lastPaint = null; };
  const request = () => { if (!frame && canDraw()) frame = requestAnimationFrame(draw); };

  function measure() {
    if (destroyed) return;
    if (!visible || document.hidden || !pageActive) {
      stop();
      delete element.dataset.stippleReady;
      geometry = null;
      return;
    }
    const box = element.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) {
      stop(); geometry = null; delete element.dataset.stippleReady;
      return;
    }
    const nextDpr = Math.min(window.devicePixelRatio || 1, 1.5,
      Math.sqrt(1_500_000 / (box.width * box.height)));
    const nextTarget = getComputedStyle(element).getPropertyValue('--stipple-surface').trim() || STIPPLE_SURFACE;
    const nextMobile = mobileQuery.matches;
    if (!geometry || width !== box.width || height !== box.height || dpr !== nextDpr
      || target !== nextTarget || mobile !== nextMobile) {
      width = box.width; height = box.height; dpr = nextDpr;
      target = nextTarget; mobile = nextMobile;
      // Resizing clears the bitmap. Keep the complete SVG visible until the
      // new drawing has actually painted, including after an offscreen resize.
      delete element.dataset.stippleReady;
      lastPaint = null;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      geometry = createStippleGeometry({width, height}, {mobile});
      ripples.clear();
      nextAmbient = time + 1.2;
      paints = createStipplePaints(STIPPLE_FALLBACK_PALETTE, target);
      groups = paints.map(() => []);
      radii = new Float32Array(geometry.points.length);
      for (let i = 0; i < geometry.points.length; i++) {
        const point = geometry.points[i];
        groups[point.band * STIPPLE_FALLBACK_PALETTE.length + point.fallbackShade].push(i);
        radii[i] = stippleRadius(point);
      }
      element.dataset.stippleShape = 'circle';
      element.dataset.stippleJoinColor = target;
      element.dataset.stipplePoints = String(geometry.points.length);
      element.dataset.stippleTransitionHeight = String(geometry.transitionHeight);
      element.dataset.stippleRadiusMax = geometry.joinRadius.toFixed(2);
      element.dataset.stipplePalette = 'water-fallback';
    }
    request();
  }

  function draw(now) {
    frame = 0;
    if (!canDraw()) return;
    if (enabled && lastPaint !== null && now - lastPaint < FRAME_INTERVAL) {
      request();
      return;
    }
    // Pauses, hidden tabs and offscreen visits freeze the simulation clock.
    if (enabled && lastPaint !== null) time += Math.min(.1, Math.max(0, (now - lastPaint) / 1000));
    lastPaint = enabled ? now : null;
    try {
      // Quiet, alternating swells give the point field a water surface even
      // without input. They share the paused/offscreen clock with user ripples.
      if (enabled && time >= nextAmbient) {
        ripples.add(width * (ambientIndex++ % 2 ? .76 : .24), height * .35, time, .3);
        nextAmbient = time + 6.5;
      }
      ripples.advance(time);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.clearRect(0, 0, width, height);
      let shown = 0;
      for (let group = 0; group < groups.length; group++) {
        if (!groups[group].length) continue;
        context.fillStyle = paints[group].color;
        context.globalAlpha = paints[group].alpha;
        context.beginPath();
        for (const index of groups[group]) {
          const point = geometry.points[index];
          let x = point.x, y = point.y;
          let radius = radii[index];
          if (point.motionGain > 0) {
            const swell = water.sample(x, y, time, point.motionGain);
            const drift = floating.sample(point, time);
            x += swell.x + drift.x;
            y += swell.y + drift.y;
            radius *= drift.radius;
            const ripple = ripples.sample(point.x, point.y, point.motionGain);
            x += ripple.x;
            y += ripple.y;
            radius *= ripple.radius;
          }
          if (x + radius < 0 || x - radius > width || y + radius < 0 || y - radius > height) continue;
          context.moveTo(x + radius, y);
          context.arc(x, y, radius, 0, TAU);
          shown++;
        }
        context.fill();
      }
      // This anchor never moves, so the point field remains joined to Footer.
      context.globalAlpha = 1;
      context.fillStyle = target;
      context.fillRect(0, geometry.solidY, width, height - geometry.solidY);
      element.dataset.stippleReady = 'true';
      element.dataset.stippleFrames = String(++paintCount);
      element.dataset.stippleVisiblePoints = String(shown);
      element.dataset.stippleTime = time.toFixed(3);
      element.dataset.stipplePointer = pointer ? 'active' : 'off';
      element.dataset.stippleRipples = String(ripples.size);
      if (enabled) request();
    } catch (error) {
      destroy();
      console.warn('The closing is using its still stipple drawing.', error);
    }
  }

  function setMotion(motion) {
    if (enabled !== Boolean(motion)) stop();
    enabled = Boolean(motion);
    if (!enabled) { pointer = null; lastRipplePointer = null; }
    element.dataset.stippleMotion = enabled ? 'on' : 'off';
    request();
  }

  function clearPointer() {
    lastRipplePointer = null;
    if (!pointer) return;
    pointer = null;
    request();
  }

  function movePointer(event, pressed = false) {
    if (!enabled || !canDraw() || event.isPrimary === false
      || (!pressed && event.pointerType === 'touch') || (pressed && event.button > 0)
      || event.target?.closest?.(controls)) {
      clearPointer();
      return;
    }
    const box = element.getBoundingClientRect();
    const x = (event.clientX - box.left) * width / box.width;
    const y = (event.clientY - box.top) * height / box.height;
    if (x < 0 || x > width || y < 0 || y > height) { clearPointer(); return; }
    pointer = {clientX: event.clientX, clientY: event.clientY};
    const travel = lastRipplePointer
      ? Math.hypot(event.clientX - lastRipplePointer.clientX, event.clientY - lastRipplePointer.clientY) : 48;
    if (!pressed && (time - lastRippleTime < .14 || travel < 7)) return;
    ripples.add(x, y, time, pressed ? 1.15 : Math.min(.52, .24 + travel / 260));
    lastRippleTime = time; lastRipplePointer = pointer;
    element.dataset.stippleLastInput = event.pointerType === 'touch' ? 'touch' : pressed ? 'press' : 'pointer';
    request();
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    stop(); abort.abort();
    resizeObserver?.disconnect(); intersection?.disconnect();
    pointer = null; geometry = null; paints = []; groups = []; radii = new Float32Array(0);
    ripples.clear(); lastRipplePointer = null;
    delete element.dataset.stippleReady;
    delete element.dataset.stippleMounted;
  }

  listen(window, 'resize', measure, {passive: true});
  listen(interactionElement, 'pointermove', event => movePointer(event), {passive: true});
  listen(interactionElement, 'pointerdown', event => movePointer(event, true), {passive: true});
  listen(interactionElement, 'pointerleave', clearPointer);
  listen(interactionElement, 'pointercancel', clearPointer);
  listen(window, 'blur', clearPointer);
  listen(mobileQuery, 'change', measure);
  listen(document, 'visibilitychange', () => {
    if (document.hidden) { pointer = null; stop(); }
    else measure();
  });
  listen(window, 'pagehide', event => {
    pageActive = false; pointer = null; stop();
    if (!event.persisted) destroy();
  });
  listen(window, 'pageshow', () => {
    pageActive = true;
    measure();
  });

  try {
    resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(element);
    intersection = new IntersectionObserver(entries => {
      visible = entries[0].isIntersecting;
      if (visible) measure();
      else { pointer = null; stop(); }
    });
    intersection.observe(element);
    measure();
    setMotion(enabled);
    return {destroy, setMotion};
  } catch (error) {
    destroy();
    throw error;
  }
}

export function mountClosingStipples() {
  const instances = [];
  for (const element of document.querySelectorAll('[data-closing-stipple]')) {
    if (element.dataset.stippleMounted) continue;
    try {
      const instance = mountClosingStipple(element);
      if (instance) {
        element.dataset.stippleMounted = 'true';
        instances.push(instance);
      }
    } catch (error) { console.warn('The closing is using its still stipple drawing.', error); }
  }
  return instances;
}
