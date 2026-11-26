/** One 30fps clock for 4,800 points, three entrances and the floating heading. */
import { createProfileTargets, cityLayout, languageLayout, POINT_COUNT, LANGUAGE_POINT_COUNT, rand } from './profile-shapes.js';
const FRAME_INTERVAL = 1000 / 30;
const TAU = Math.PI * 2;
const smooth = t => t * t * (3 - 2 * t);

export function mountReflectionStudy(root, {motion: initialMotion, onStateChange, onMotionChange} = {}) {
  if (!root) return null;
  const canvas = root.querySelector('[data-reflection-canvas]');
  const surface = root.querySelector('[data-reflection-interaction]');
  const entrances = root.querySelector('[data-profile-entrances]');
  const visibilityTarget = root;
  const buttons = [...root.querySelectorAll('[data-profile-shape]')];
  const panels = [...root.querySelectorAll('[data-profile-panel]')];
  const figures = [...root.querySelectorAll('[data-profile-figure]')];
  const heading = root.querySelector('[data-profile-heading]');
  const headingTransform = heading?.style.transform || '';
  const motionButton = root.querySelector('[data-reflection-motion]');
  const motionLabel = root.querySelector('[data-reflection-motion-label]');
  const status = root.querySelector('[data-reflection-status]');
  if (!canvas || !surface || buttons.length !== 3 || panels.length !== 3 || figures.length !== 3) return null;
  const abort = new AbortController(), options = {signal: abort.signal};
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const leaves = buttons.map((button, index) => ({button, period: [8, 10, 12][index], phase: index * 1.7, time: 0, hovered: false, focused: false}));
  let context = null, error = '', destroyed = false, suspended = false;
  let selected = 'letters', requestedMotion = initialMotion ?? !reduced.matches;
  let visible = false, transitionState = document.documentElement.dataset.vtState;
  let width = 0, height = 0, dpr = 1, targets = null;
  let current = new Float32Array(POINT_COUNT * 3), from = new Float32Array(POINT_COUNT * 3);
  let morph = 1, time = 0, frames = 0, raf = 0, lastStamp = null, lastPaint = null, dirty = true;
  let pulses = [], lastHover = null, lastInput = 'initial';
  let headingHovered = false, headingTime = 0;

  const motion = () => requestedMotion && !reduced.matches;
  const busy = () => ['entering', 'active', 'leaving'].includes(transitionState);
  const running = () => !destroyed && !suspended && visible && !document.hidden && !busy();
  function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; lastStamp = lastPaint = null; }
  function wake() {
    if (!raf && running() && (dirty || motion())) raf = requestAnimationFrame(tick);
  }
  function notifyMotion(source) {
    const enabled = motion();
    root.dataset.reflectionMotion = enabled ? 'on' : 'off';
    if (motionButton) {
      motionButton.hidden = false;
      motionButton.setAttribute('aria-pressed', String(enabled));
      motionButton.disabled = reduced.matches;
    }
    const label = reduced.matches ? '動きを減らす設定を使用中' : enabled ? '揺らぎを止める' : '揺らぎを再開する';
    if (motionLabel) motionLabel.textContent = label;
    onMotionChange?.(enabled, {source, running: running() && enabled});
  }
  function reconcile(source = 'lifecycle') {
    if (destroyed) return;
    stop(); notifyMotion(source); wake();
  }
  function fail(errorValue) {
    context = null; error = String(errorValue?.message || errorValue || 'Canvas 2D unavailable');
    root.dataset.reflectionReady = 'false';
  }
  try { context = canvas.getContext('2d'); if (!context) fail(); }
  catch (reason) { fail(reason); }

  function syncContent() {
    root.dataset.shape = selected;
    buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.profileShape === selected)));
    panels.forEach(panel => { panel.hidden = panel.dataset.profilePanel !== selected; });
    figures.forEach(figure => { figure.hidden = figure.dataset.profileFigure !== selected; });
  }
  function select(key, input) {
    if (destroyed || !panels.some(panel => panel.dataset.profilePanel === key) || key === selected) return;
    const previous = selected;
    from.set(current); selected = key; lastInput = input;
    morph = motion() && running() ? 0 : 1;
    if (morph === 1 && targets) current.set(targets[selected]);
    pulses = []; lastHover = null; dirty = true;
    syncContent();
    if (status && (input === 'keyboard' || input === 'click')) {
      status.textContent = panels.find(panel => panel.dataset.profilePanel === selected).textContent.trim();
    } else if (status) status.textContent = '';
    onStateChange?.({previous, selected, input, heading, motion: motion() && running()});
    // Reading and state changes never depend on a successful paint or a running clock.
    wake();
  }
  function setMotion(enabled, source = 'external') {
    if (destroyed) return;
    requestedMotion = Boolean(enabled);
    if (!motion()) {
      morph = 1; if (targets) current.set(targets[selected]); from.set(current);
      pulses = []; lastHover = null; dirty = true;
    }
    reconcile(source);
  }
  function measureVisibility() {
    const box = visibilityTarget.getBoundingClientRect();
    visible = box.width > 0 && box.height > 0 && box.bottom > 0 && box.top < window.innerHeight
      && box.right > 0 && box.left < window.innerWidth;
  }
  function resize() {
    if (destroyed) return;
    const box = surface.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const changed = width !== box.width || height !== box.height;
    width = box.width; height = box.height; dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
    if (changed || !targets) {
      targets = createProfileTargets(width, height);
      current.set(targets[selected]); from.set(current); morph = 1;
      pulses = []; lastHover = null;
    }
    dirty = true;
    measureVisibility(); reconcile();
  }
  function paintLeaves() {
    for (const leaf of leaves) {
      const angle = leaf.time / leaf.period * TAU;
      leaf.button.style.transform = `translate(${(Math.sin(angle + leaf.phase) * 2).toFixed(3)}px, ${(Math.sin(angle + leaf.phase * .7) * 4).toFixed(3)}px)`;
    }
  }
  function paint() {
    if (!targets) return;
    paintLeaves();
    if (heading) {
      const x = Math.sin(headingTime / 14 * TAU) * 3, y = Math.sin(headingTime / 18 * TAU) * 5;
      const prefix = headingTransform && headingTransform !== 'none' ? `${headingTransform} ` : '';
      heading.style.transform = `${prefix}translate3d(${x.toFixed(3)}px, ${y.toFixed(3)}px, 0)`;
    }
    const eased = smooth(morph), loosen = Math.sin(morph * Math.PI) * .10;
    const target = targets[selected], layouts = languageLayout(width), waterline = cityLayout(width, height).waterline;
    if (context) {
      try { context.setTransform(dpr, 0, 0, dpr, 0, 0); context.clearRect(0, 0, width, height); }
      catch (reason) { fail(reason); }
    }
    for (let i = 0; i < POINT_COUNT; i++) {
      const at = i * 3;
      // Store only interpolated base coordinates. Idle motion must not accumulate into the next morph.
      let x = from[at] + (target[at] - from[at]) * eased + (rand(i + 14) - .5) * loosen;
      let y = from[at+1] + (target[at+1] - from[at+1]) * eased + (rand(i + 84) - .5) * loosen * .65;
      const opacity = from[at+2] + (target[at+2] - from[at+2]) * eased;
      current[at] = x; current[at+1] = y; current[at+2] = opacity;
      if (motion()) {
        if (selected === 'city' && y > waterline) {
          x += (Math.sin((y - waterline) * 57 + time * 1.1) * .012 + Math.sin((y - waterline) * 87 - time * .6) * .005) * eased;
        } else if (selected === 'language') {
          const group = Math.floor(i / LANGUAGE_POINT_COUNT), center = layouts[group];
          const angle = Math.sin(time * .5 + group * 2.1) * .014 * eased;
          const dx = (x - center.x) * width, dy = (y - center.y) * height;
          x = center.x + (dx * Math.cos(angle) - dy * Math.sin(angle)) / width;
          y = center.y + (dx * Math.sin(angle) + dy * Math.cos(angle) + Math.sin(time * .65 + group * 1.9) * 2 * eased) / height;
        } else y += Math.sin(time * .7 + x * 8) * .0024 * eased;
      }
      let px = x * width, py = y * height;
      if (pulses.length && motion()) {
        let waveX = 0, waveY = 0;
        for (const pulse of pulses) {
          const dx = px - pulse.x, dy = py - pulse.y, distance = Math.hypot(dx, dy), age = time - pulse.t;
          const edge = distance - age * 100, force = Math.exp(-edge * edge / 1000) * Math.max(0, 1 - age / 2.5) * 9;
          if (distance > 1) { waveX += dx / distance * force; waveY += dy / distance * force; }
        }
        const limit = Math.min(1, 12 / Math.max(1, Math.hypot(waveX, waveY)));
        px += waveX * limit; py += waveY * limit;
      }
      if (context) {
        try {
          context.globalAlpha = opacity;
          context.fillStyle = selected !== 'language' && i % 9 < 3 ? '#2f5d75' : '#416a9a';
          context.beginPath(); context.arc(px, py, (width < 440 ? .9 : 1.25) * (.88 + rand(i) * .28), 0, TAU); context.fill();
        } catch (reason) { fail(reason); }
      }
    }
    if (context) { context.globalAlpha = 1; root.dataset.reflectionReady = 'true'; }
    root.dataset.morph = morph.toFixed(2); frames++; dirty = false;
  }
  function tick(stamp) {
    raf = 0;
    if (!running() || (!dirty && !motion())) { lastStamp = null; return; }
    const elapsed = lastStamp === null ? FRAME_INTERVAL : stamp - lastStamp;
    if (elapsed + .01 < FRAME_INTERVAL) { wake(); return; }
    // Keep the remainder so a 60Hz display produces 30 paints per second.
    const remainder = elapsed % FRAME_INTERVAL;
    lastStamp = stamp - (remainder > FRAME_INTERVAL - .01 ? 0 : remainder);
    const dt = motion() && lastPaint !== null ? Math.min((stamp - lastPaint) / 1000, .07) : 0;
    lastPaint = stamp;
    time += dt; morph = Math.min(1, morph + dt / 1.8);
    if (headingHovered) headingTime += dt;
    for (const leaf of leaves) if (!leaf.hovered && !leaf.focused) leaf.time += dt;
    pulses = pulses.filter(pulse => time - pulse.t < 2.5);
    paint(); wake();
  }

  buttons.forEach((button, index) => {
    const leaf = leaves[index];
    button.addEventListener('pointerenter', event => {
      if (event.pointerType !== 'mouse') return;
      leaf.hovered = true; select(button.dataset.profileShape, 'hover');
    }, options);
    button.addEventListener('pointerleave', () => { leaf.hovered = false; }, options);
    button.addEventListener('pointerdown', event => {
      if (event.pointerType === 'touch' || event.pointerType === 'pen') leaf.touchFocus = true;
    }, options);
    button.addEventListener('focus', () => {
      leaf.focused = true;
      if (!leaf.touchFocus) select(button.dataset.profileShape, 'keyboard');
    }, options);
    button.addEventListener('blur', () => { leaf.focused = false; leaf.touchFocus = false; }, options);
    button.addEventListener('click', () => { leaf.touchFocus = false; select(button.dataset.profileShape, 'click'); }, options);
    button.addEventListener('keydown', event => {
      const shift = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
      if (shift) {
        event.preventDefault();
        const next = buttons[(index + shift + buttons.length) % buttons.length];
        leaves.forEach(item => { item.touchFocus = false; }); next.focus();
      }
    }, options);
  });
  heading?.addEventListener('pointerenter', event => {
    if (event.pointerType === 'mouse') headingHovered = true;
  }, options);
  heading?.addEventListener('pointerleave', () => { headingHovered = false; }, options);
  heading?.addEventListener('pointercancel', () => { headingHovered = false; }, options);
  const point = event => { const box = surface.getBoundingClientRect(); return {x: event.clientX - box.left, y: event.clientY - box.top}; };
  function ripple(event, hover = false) {
    if (!motion() || !running() || (hover && event.pointerType !== 'mouse')) return;
    const at = point(event);
    if (hover && lastHover && (time - lastHover.t < .55 || Math.hypot(at.x - lastHover.x, at.y - lastHover.y) < 28)) return;
    pulses.push({...at, t: time});
    if (pulses.length > 4) pulses.shift();
    if (hover) lastHover = {...at, t: time};
  }
  surface.addEventListener('pointerenter', event => ripple(event, true), {...options, passive: true});
  surface.addEventListener('pointermove', event => ripple(event, true), {...options, passive: true});
  surface.addEventListener('pointerleave', () => { lastHover = null; }, options);
  surface.addEventListener('pointerdown', event => ripple(event), {...options, passive: true});
  canvas.addEventListener('contextlost', event => { event.preventDefault(); fail('Canvas context lost'); dirty = true; wake(); }, options);
  motionButton?.addEventListener('click', () => { if (!reduced.matches) setMotion(!motion(), 'local'); }, options);
  reduced.addEventListener('change', () => setMotion(requestedMotion, 'preference'), options);
  document.addEventListener('visibilitychange', () => reconcile(), options);
  window.addEventListener('siteviewtransitionstatechange', event => {
    transitionState = event.detail?.state ?? document.documentElement.dataset.vtState;
    reconcile();
  }, options);
  window.addEventListener('pagehide', event => {
    if (!event.persisted) { destroy(); return; }
    suspended = true; reconcile();
  }, options);
  window.addEventListener('pageshow', event => {
    if (!event.persisted || destroyed) return;
    suspended = false; transitionState = document.documentElement.dataset.vtState;
    resize();
  }, options);
  const resizeObserver = new ResizeObserver(resize);
  const intersectionObserver = new IntersectionObserver(entries => {
    if (destroyed) return;
    visible = entries[0].isIntersecting; reconcile();
  }, {threshold: 0});
  resizeObserver.observe(surface); intersectionObserver.observe(visibilityTarget);
  window.addEventListener('resize', resize, {...options, passive: true});
  root.dataset.profileEnhanced = 'true'; entrances.hidden = false;
  syncContent(); resize();

  function destroy() {
    if (destroyed) return;
    destroyed = true; stop(); abort.abort(); resizeObserver.disconnect(); intersectionObserver.disconnect();
    onMotionChange?.(false, {source: 'destroy', running: false});
    context = null; targets = null; pulses = []; lastHover = null;
    root.removeAttribute('data-profile-enhanced'); root.removeAttribute('data-reflection-ready');
    entrances.hidden = true; if (motionButton) motionButton.hidden = true;
    panels.forEach(panel => { panel.hidden = false; }); figures.forEach(figure => { figure.hidden = false; });
    leaves.forEach(leaf => { leaf.button.style.transform = ''; });
    if (heading) heading.style.transform = headingTransform;
    if (status) status.textContent = '';
  }
  return {
    setMotion: enabled => setMotion(enabled),
    getState: () => ({selected, motion: motion(), requestedMotion, running: running() && motion(),
      renderer: context ? 'canvas2d' : 'static', ready: Boolean(context && frames),
      width, height, dpr, time, frames, morph, points: POINT_COUNT, ripples: pulses.length, lastInput, error, destroyed}),
    destroy,
  };
}
