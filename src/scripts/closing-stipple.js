import {
  createStippleGeometry, createStipplePaints, STIPPLE_FALLBACK_PALETTE,
} from '../data/closing-stipple.js';

const TAU = Math.PI * 2;
const clamp = value => Math.max(0, Math.min(1, value));
const mix = (a, b, t) => a + (b - a) * t;
const controls = 'a, button, input, select, textarea, [role="button"], [contenteditable="true"]';

/** The closing is a still drawing that responds only when a visitor moves. */
function mountClosingStipple(element) {
  const canvas = element.querySelector(':scope > canvas');
  const context = canvas?.getContext('2d', {alpha: true});
  if (!context) return null;
  const interactionElement = element.closest('#contact') || element;
  const mobileQuery = matchMedia('(max-width: 767px)');
  const abort = new AbortController();
  const listen = (target, type, callback, options = {}) =>
    target.addEventListener(type, callback, {...options, signal: abort.signal});
  let width = 0, height = 0, dpr = 1, mobile = false, target = '';
  let geometry = null, paints = [], groups = [], radii = new Float32Array(0);
  let frame = 0, paintCount = 0, visible = false, pageActive = true, destroyed = false;
  let enabled = false;
  let pointer = null, resizeObserver, intersection;

  const canDraw = () => !destroyed && pageActive && visible && !document.hidden
    && geometry && width > 0 && height > 0;
  const stop = () => { cancelAnimationFrame(frame); frame = 0; };
  const request = () => { if (!frame && canDraw()) frame = requestAnimationFrame(draw); };

  function measure() {
    if (destroyed) return;
    if (!visible || document.hidden || !pageActive) {
      delete element.dataset.stippleReady;
      geometry = null;
      return;
    }
    const box = element.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) return;
    const nextDpr = Math.min(window.devicePixelRatio || 1, 1.5,
      Math.sqrt(1_500_000 / (box.width * box.height)));
    const nextTarget = getComputedStyle(element).getPropertyValue('--stipple-surface').trim() || '#2f5d75';
    const nextMobile = mobileQuery.matches;
    if (!geometry || width !== box.width || height !== box.height || dpr !== nextDpr
      || target !== nextTarget || mobile !== nextMobile) {
      width = box.width; height = box.height; dpr = nextDpr;
      target = nextTarget; mobile = nextMobile;
      // Resizing clears the bitmap. Keep the complete SVG visible until the
      // new drawing has actually painted, including after an offscreen resize.
      delete element.dataset.stippleReady;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      geometry = createStippleGeometry({width, height}, {mobile});
      paints = createStipplePaints(STIPPLE_FALLBACK_PALETTE, target);
      groups = paints.map(() => []);
      radii = new Float32Array(geometry.points.length);
      for (let i = 0; i < geometry.points.length; i++) {
        const point = geometry.points[i];
        groups[point.band * STIPPLE_FALLBACK_PALETTE.length + point.fallbackShade].push(i);
        radii[i] = mix(point.smallRadius * (.84 + point.fallbackShade * .13), point.joinRadius, point.growth);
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

  function draw() {
    frame = 0;
    if (!canDraw()) return;
    try {
      const box = element.getBoundingClientRect();
      const progress = clamp((innerHeight - box.top) / Math.max(1, innerHeight + height));
      const phase = progress * TAU;
      const activePointer = enabled && pointer
        ? {x: pointer.clientX - box.left, y: pointer.clientY - box.top} : null;
      const reach = Math.min(160, width * .45);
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
          if (enabled && point.motionGain > 0) {
            // Position, not elapsed time, determines the drawing. Scrolling
            // backwards restores the same gentle displacement (under 3px).
            let dx = Math.sin(phase + point.x * .009 + point.y * .006) * 1.5;
            let dy = Math.cos(phase * .85 + point.x * .004 - point.y * .012) * 1.6;
            if (activePointer) {
              const rx = point.x - activePointer.x, ry = point.y - activePointer.y;
              const distance = Math.hypot(rx, ry);
              if (distance > .01 && distance < reach) {
                const influence = Math.pow(1 - distance / reach, 2);
                const ripple = Math.sin(distance * .065) * influence * 4;
                dx += rx / distance * ripple;
                dy += ry / distance * ripple;
              }
            }
            x += dx * point.motionGain;
            y += dy * point.motionGain;
          }
          const radius = radii[index];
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
      element.dataset.stippleScrollProgress = progress.toFixed(3);
      element.dataset.stipplePointer = activePointer ? 'active' : 'off';
    } catch (error) {
      destroy();
      console.warn('The closing is using its still stipple drawing.', error);
    }
  }

  function setMotion(motion) {
    enabled = Boolean(motion);
    if (!enabled) pointer = null;
    element.dataset.stippleMotion = enabled ? 'on' : 'off';
    request();
  }

  function clearPointer() {
    if (!pointer) return;
    pointer = null;
    request();
  }

  function movePointer(event) {
    if (!enabled || !visible || !pageActive || event.pointerType === 'touch'
      || event.target?.closest?.(controls)) {
      clearPointer();
      return;
    }
    pointer = {clientX: event.clientX, clientY: event.clientY};
    request();
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    stop(); abort.abort();
    resizeObserver?.disconnect(); intersection?.disconnect();
    pointer = null; geometry = null; paints = []; groups = []; radii = new Float32Array(0);
    delete element.dataset.stippleReady;
    delete element.dataset.stippleMounted;
  }

  listen(window, 'scroll', () => { if (enabled) request(); }, {passive: true});
  listen(window, 'resize', measure, {passive: true});
  listen(interactionElement, 'pointermove', movePointer, {passive: true});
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
