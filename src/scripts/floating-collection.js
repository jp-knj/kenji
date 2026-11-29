/**
 * Live HTML cards carried by the existing water field.
 * The UL, headings, images and anchors are never cloned or converted to text.
 * Native docs: developer.chrome.com/docs/web-platform/html-in-canvas/2d
 */
import {mountClothField} from './cloth-field.js';
import {createListReflectionSurface} from './list-reflection-surface.js';
import {createJournalWaterAtmosphere} from './journal-water-atmosphere.js';
import {createJournalBackdrop} from './journal-backdrop.js';
import {createJournalLeaves} from './journal-leaves.js';

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const instances = new WeakMap();

export function mountFloatingCollection(root) {
  if (!(root instanceof HTMLElement)) throw new TypeError('A floating collection element is required.');
  if (instances.has(root)) return instances.get(root);
  const stage = root.querySelector('[data-collection-stage]');
  const list = root.querySelector('[data-collection-list]');
  const water = root.querySelector('[data-collection-water]');
  const listPresentation = root.dataset.collectionPresentation === 'list';
  const journalSection = listPresentation ? root.closest('[data-journal-water-section]') : null;
  if (!stage || !list || !(water instanceof HTMLCanvasElement)) {
    throw new TypeError('The collection requires a stage, a semantic list, and a water canvas.');
  }
  const cards = [...list.querySelectorAll(':scope > [data-floating-card]')].map((element, index) => ({
    element, phase: index * 1.83 + .3, time: 0, hovered: false,
    focused: element.contains(document.activeElement), pressed: false,
    box: {x: 0, y: 0, width: 0, height: 0}, pose: {x: 0, y: 0, angle: 0}, waveX: 0, waveY: 0, sample: -1, reactions: [],
    velocity: {x: 0, y: 0},
  }));
  if (!cards.length) return {setMotion() {}, destroy() {}, getState: () => ({renderer: 'dom', cards: 0})};

  const controller = new AbortController();
  const listen = (target, name, handler, options = {}) => target.addEventListener(name, handler, {...options, signal: controller.signal});
  const originalStyle = list.getAttribute('style');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const htmlCanvas = document.createElement('canvas');
  htmlCanvas.className = 'fc-html-canvas';
  htmlCanvas.setAttribute('content', 'drawable');
  // No role, aria-hidden or duplicate accessible name: descendants keep their
  // ordinary UL/LI/heading/link semantics in a drawable canvas.
  const context = htmlCanvas.getContext('2d', {alpha: true});
  let native = htmlCanvas.content === 'drawable'
    && typeof context?.drawElementImage === 'function'
    && typeof htmlCanvas.requestPaint === 'function';
  const bounds = root.getBoundingClientRect();
  let visible = bounds.bottom > 0 && bounds.top < innerHeight && bounds.right > 0 && bounds.left < innerWidth;
  let destroyed = false, field = null, width = 0, height = 0, dpr = 1;
  let lastTime = null, activeMotion = !reduced.matches, lastFrame = null, paintReady = false;
  let htmlDirty = true, lastPaintKey = null;
  let paints = 0, watchdog = 0, measuring = false, lastTrail = 0, lastDiagnostic = -1;
  let desiredMotion = !reduced.matches;
  let scrollPulses = 0, scrollTravel = 0, previousScroll = window.scrollY || 0, lastScrollWave = -Infinity;
  let reflection = null, atmosphere = null, lastAtmosphereInput = -Infinity;
  const backdrop = createJournalBackdrop(journalSection?.querySelector('[data-journal-backdrop-image]'));
  const leaves = createJournalLeaves(journalSection?.querySelector('[data-journal-leaves]'), {
    isActive: () => Boolean(field?.getState().visible),
    requestFrame: invalidate,
    onInteract: ({clientX, clientY, strength}) => {
      if (!field || !width || !height) return;
      const rect = water.getBoundingClientRect();
      const x = clientX - rect.left, y = clientY - rect.top;
      field.pulse(clamp(x / width, 0, 1), clamp(y / height, 0, 1), strength);
      atmosphere?.pulse(x, y, strength);
      reflection?.pulse(x, y, strength);
    },
  });
  if (listPresentation) {
    try { reflection = createListReflectionSurface(root, root.querySelector('[data-collection-reflection]'), cards); }
    catch { /* The same readable HTML list remains the baseline. */ }
    if (journalSection) {
      try { atmosphere = createJournalWaterAtmosphere(journalSection, journalSection.querySelector('[data-journal-water]'), root); }
      catch { /* The CSS water tint is the decorative fallback. */ }
    }
  }

  const canDraw = () => !destroyed && visible && !document.hidden && width > 0 && height > 0;
  const hold = card => card.hovered || card.focused || card.pressed;
  function selectReflection(preferred = null) {
    if (!reflection) return;
    const held = preferred && hold(preferred) ? preferred
      : cards.find(card => card.focused || card.pressed) || cards.find(card => card.hovered);
    reflection.select(held ? cards.indexOf(held) : -1);
  }
  function diagnostics(force = false) {
    if (!force && lastFrame && Math.floor(lastFrame.time * 4) === lastDiagnostic) return;
    lastDiagnostic = lastFrame ? Math.floor(lastFrame.time * 4) : -1;
    root.dataset.collectionRenderer = native ? 'html-in-canvas' : 'dom';
    root.dataset.collectionMotion = activeMotion ? 'on' : 'off';
    root.dataset.collectionVisible = String(visible && !document.hidden);
    root.dataset.collectionTime = (lastTime ?? 0).toFixed(3);
    root.dataset.collectionPaints = String(paints);
    root.dataset.collectionDpr = String(dpr);
    root.dataset.collectionPositions = cards.map(({pose}) => `${pose.x.toFixed(2)},${pose.y.toFixed(2)},${pose.angle.toFixed(4)}`).join(';');
    root.dataset.collectionHeld = cards.map(card => hold(card) ? '1' : '0').join('');
    if (listPresentation) root.dataset.collectionScrollPulses = String(scrollPulses);
  }
  function cancelWatchdog() { clearTimeout(watchdog); watchdog = 0; }
  function armWatchdog() {
    if (watchdog || paints || !native || !canDraw()) return;
    watchdog = setTimeout(() => {
      watchdog = 0;
      if (native && !paints && canDraw()) fallback('paint-timeout');
    }, 1200);
  }
  function positionDOM() {
    for (const card of cards) {
      // Rows keep their continuous spring position; pixel snapping made their
      // small, slow movement jump between discrete positions. Cards stay snapped.
      const x = listPresentation ? card.pose.x.toFixed(3) : Math.round(card.pose.x * dpr) / dpr;
      const y = listPresentation ? card.pose.y.toFixed(3) : Math.round(card.pose.y * dpr) / dpr;
      const transform = `translate3d(${x}px,${y}px,0)`;
      if (card.element.style.transform !== transform) card.element.style.transform = transform;
    }
  }
  function restoreListStyle() {
    if (originalStyle === null) list.removeAttribute('style');
    else list.setAttribute('style', originalStyle);
  }
  function fallback(reason = 'unsupported') {
    const focused = list.contains(document.activeElement) ? document.activeElement : null;
    native = false; paintReady = false; cancelWatchdog();
    for (const {element} of cards) element.removeAttribute('drawable');
    // Restore precisely the same nodes, including focused anchors and handlers.
    if (list.parentElement !== stage) stage.append(list);
    htmlCanvas.remove();
    restoreListStyle();
    stage.style.removeProperty('height');
    root.dataset.collectionFallback = reason;
    positionDOM();
    diagnostics(true);
    focused?.focus({preventScroll: true});
    measure();
  }
  function schedulePaint() {
    if (!native || !canDraw()) return;
    paintReady = true;
    try { htmlCanvas.requestPaint(); armWatchdog(); }
    catch { fallback('request-paint-failed'); }
  }
  function paintKey() {
    const scaleX = htmlCanvas.width / width, scaleY = htmlCanvas.height / height;
    const precision = listPresentation ? 64 : 1;
    return cards.map(({box, pose}) => `${Math.round((box.x + pose.x) * scaleX * precision)},${Math.round((box.y + pose.y) * scaleY * precision)}`).join(';');
  }
  function invalidate() {
    htmlDirty = true;
    // The section-wide background may still be visible when the list is not.
    if (destroyed || document.hidden) return;
    field?.invalidate();
  }
  function paint() {
    if (!native || !canDraw()) return;
    // Browser-generated CSS/focus paints join the water's 30fps clock, too.
    if (!paintReady) { invalidate(); return; }
    paintReady = false;
    try {
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, htmlCanvas.width, htmlCanvas.height);
      const scaleX = htmlCanvas.width / width, scaleY = htmlCanvas.height / height;
      for (const {element, box, pose} of cards) {
        if (!box.width || !box.height) throw new Error('Missing card geometry.');
        context.save();
        const x = (box.x + pose.x) * scaleX, y = (box.y + pose.y) * scaleY;
        context.translate(listPresentation ? x : Math.round(x), listPresentation ? y : Math.round(y));
        // Explicit destination pixel sizes and 2D's default automatic geometry
        // synchronization keep native pointer targets and focus bounds aligned.
        context.drawElementImage(element, 0, 0, box.width * scaleX, box.height * scaleY);
        context.restore();
      }
      if (!paints) {
        // A partial/no-op implementation must not silently hide readable HTML.
        // A transparent text row needs a whole-row probe rather than the small
        // opaque image patch used by the normal cards. This runs only once.
        const first = cards[0];
        const x = Math.round((first.box.x + (listPresentation ? 0 : first.box.width / 2) + first.pose.x) * scaleX);
        const y = Math.round((first.box.y + (listPresentation ? 0 : Math.min(50, first.box.height / 3)) + first.pose.y) * scaleY);
        const left = clamp(x - (listPresentation ? 0 : 2), 0, htmlCanvas.width - 1);
        const top = clamp(y - (listPresentation ? 0 : 2), 0, htmlCanvas.height - 1);
        const scanWidth = Math.min(htmlCanvas.width - left, listPresentation ? Math.max(1, Math.round(first.box.width * scaleX)) : 4);
        const scanHeight = Math.min(htmlCanvas.height - top, listPresentation ? Math.max(1, Math.round(first.box.height * scaleY)) : 4);
        const pixels = context.getImageData(left, top, scanWidth, scanHeight).data;
        if (!pixels.some((value, index) => index % 4 === 3 && value > 0)) throw new Error('Empty HTML paint.');
      }
      htmlDirty = false; lastPaintKey = paintKey();
      paints++; cancelWatchdog(); diagnostics();
    } catch { fallback('paint-failed'); }
  }
  function measure() {
    if (destroyed || measuring) return;
    measuring = true;
    const nextWidth = stage.getBoundingClientRect().width;
    if (nextWidth > 0) {
      width = nextWidth;
      if (native) list.style.width = `${width}px`;
      height = list.offsetHeight;
      dpr = Math.min(devicePixelRatio || 1, 2);
      for (const card of cards) {
        card.box = {x: card.element.offsetLeft, y: card.element.offsetTop,
          width: card.element.offsetWidth, height: card.element.offsetHeight};
        card.sample = -1;
      }
      reflection?.resize(width, height, dpr);
      atmosphere?.resize(dpr);
      leaves?.resize();
      if (native && height > 0) {
        stage.style.height = `${height}px`;
        const pixelWidth = Math.round(width * dpr), pixelHeight = Math.round(height * dpr);
        if (htmlCanvas.width !== pixelWidth) htmlCanvas.width = pixelWidth;
        if (htmlCanvas.height !== pixelHeight) htmlCanvas.height = pixelHeight;
      }
    }
    measuring = false;
    invalidate();
  }
  function sampleFor(card, frame) {
    const x = card.box.x + card.box.width / 2, y = card.box.y + card.box.height / 2;
    let distance = Infinity, nearest = 0;
    for (let at = 0; at < frame.referenceX.length; at++) {
      const dx = frame.referenceX[at] - x, dy = frame.referenceY[at] - y;
      const candidate = dx * dx + dy * dy;
      if (candidate < distance) { distance = candidate; nearest = at; }
    }
    card.sample = nearest;
  }
  function render(frame) {
    if (destroyed) return;
    if (lastFrame && (lastFrame.cols !== frame.cols || lastFrame.rows !== frame.rows)) {
      for (const card of cards) card.sample = -1;
    }
    const delta = lastTime === null ? 0 : clamp(frame.time - lastTime, 0, .1);
    lastFrame = frame; lastTime = frame.time; activeMotion = frame.motion;
    // Atmosphere follows section visibility; native HTML painting stays gated
    // by the list itself so an offscreen canvas never trips the paint watchdog.
    backdrop?.render(frame, reduced.matches);
    atmosphere?.render(frame);
    leaves?.render(frame, reduced.matches);
    if (!canDraw()) return;
    for (const card of cards) {
      if (card.sample < 0) sampleFor(card, frame);
      if (listPresentation) {
        if (reduced.matches) { card.pose = {x: 0, y: 0, angle: 0}; card.velocity = {x: 0, y: 0}; card.reactions = []; continue; }
        if (!frame.motion) continue;
        card.time += delta;
        const at = card.sample, held = hold(card);
        const idleX = held ? 0 : Math.sin(card.time * .26 + card.phase) * .65
          + clamp((frame.projectedX[at] - frame.referenceX[at]) * .028, -.55, .55);
        const idleY = held ? 0 : Math.sin(card.time * .31 + card.phase * 1.4) * .9
          + clamp((frame.projectedY[at] - frame.referenceY[at]) * .03, -.6, .6);
        let x = idleX, y = idleY;
        card.reactions = card.reactions.filter(reaction => frame.time - reaction.born < 6);
        for (const reaction of card.reactions) {
          const age = frame.time - reaction.born;
          if (age < 0) continue;
          const envelope = reaction.strength * Math.exp(-age * 1.35);
          const swell = Math.sin(age * 3.6) * envelope;
          x += swell * 6 * reaction.direction;
          y += Math.sin(age * 3.2) * envelope * 3;
        }
        // Expand the previous 6px / 4px envelope by 1.5. A soft limit and a
        // critically damped spring keep position and velocity continuous when
        // input, focus or the water sample changes. Both renderers use this pose.
        x *= 1.5; y = 6 * Math.tanh(y * 1.5 / 6);
        const distance = Math.hypot(x, y), limit = distance ? 9 * Math.tanh(distance / 9) / distance : 1;
        const targets = {x: x * limit, y: y * limit};
        const omega = 8, decay = Math.exp(-omega * delta);
        for (const axis of ['x', 'y']) {
          const offset = card.pose[axis] - targets[axis];
          const momentum = card.velocity[axis] + omega * offset;
          card.pose[axis] = targets[axis] + (offset + momentum * delta) * decay;
          card.velocity[axis] = (card.velocity[axis] - omega * momentum * delta) * decay;
        }
        card.pose.angle = 0;
        continue;
      }
      if (!frame.motion || reduced.matches || hold(card)) continue;
      card.time += delta;
      const at = card.sample;
      const waveX = clamp((frame.projectedX[at] - frame.referenceX[at]) * .065, -1.4, 1.4);
      const waveY = clamp((frame.projectedY[at] - frame.referenceY[at]) * .075, -1.4, 1.4);
      const blend = 1 - Math.exp(-delta * 4);
      card.waveX += (waveX - card.waveX) * blend;
      card.waveY += (waveY - card.waveY) * blend;
      card.pose = {
        x: Math.sin(card.time * .26 + card.phase) * 2.3 + card.waveX,
        y: Math.sin(card.time * .34 + card.phase * 1.4) * 2.6 + card.waveY,
        angle: 0,
      };
    }
    reflection?.render(frame);
    // Water continues at 30fps; unchanged text keeps its last painted pixels.
    if (native) {
      if (htmlDirty || lastPaintKey !== paintKey()) schedulePaint();
    } else positionDOM();
    diagnostics();
  }
  function react(card, strength, source, direction = Math.sin(card.phase) >= 0 ? 1 : -1, delay = 0) {
    if (!listPresentation) return;
    card.reactions.push({born: (lastTime ?? 0) + delay, strength, direction});
    if (card.reactions.length > 3) card.reactions.shift();
    root.dataset.collectionLastInput = source;
  }
  function pulse(card, event, strength = .65, source = 'pointer') {
    if (!field || !activeMotion || reduced.matches || !canDraw()) return;
    const rect = water.getBoundingClientRect();
    const clientX = event?.clientX ?? rect.left + card.box.x + card.box.width / 2 + card.pose.x;
    const clientY = event?.clientY ?? rect.top + card.box.y + card.box.height / 2 + card.pose.y;
    if (field.pulseAt(clientX, clientY, strength)) {
      reflection?.pulse(clientX - rect.left, clientY - rect.top, strength);
      atmosphere?.pulse(clientX - rect.left, clientY - rect.top, strength);
      react(card, strength, source);
    }
  }
  function revealUnpaintedFocus(card) {
    if (!native || paints || document.hidden) return;
    // A never-painted drawable has no native hit/accessibility geometry yet.
    // Keyboard focus can reach the list before its first viewport entry; use
    // its ordinary grid position to reveal it, then the shared clock paints.
    const top = stage.getBoundingClientRect().top + card.box.y;
    if (top < 72 || top + card.box.height > innerHeight) {
      const inset = Math.max(80, (innerHeight - Math.min(card.box.height, innerHeight - 100)) / 2);
      window.scrollBy({top: top - inset, behavior: 'instant'});
    }
  }

  listen(htmlCanvas, 'paint', paint);
  measure();
  if (native && width && height) {
    const focused = list.contains(document.activeElement) ? document.activeElement : null;
    for (const {element} of cards) element.setAttribute('drawable', '');
    list.style.width = `${width}px`;
    stage.style.height = `${height}px`;
    htmlCanvas.width = Math.round(width * dpr);
    htmlCanvas.height = Math.round(height * dpr);
    htmlCanvas.append(list); stage.append(htmlCanvas);
    focused?.focus({preventScroll: true});
  } else fallback(native ? 'empty-layout' : 'unsupported');
  diagnostics(true);

  for (const card of cards) {
    listen(card.element, 'pointerenter', event => {
      card.hovered = event.pointerType !== 'touch';
      if (card.hovered) pulse(card, event, .65, 'hover');
      selectReflection(card);
      invalidate(); diagnostics(true);
    });
    listen(card.element, 'pointerleave', () => { card.hovered = false; selectReflection(); invalidate(); diagnostics(true); });
    listen(card.element, 'pointerdown', event => { card.pressed = true; selectReflection(card); pulse(card, event, 1.1, event.pointerType === 'touch' ? 'touch' : 'press'); invalidate(); diagnostics(true); }, {passive: true});
    listen(card.element, 'pointermove', event => {
      // Never capture or cancel a pointer: vertical touch scrolling remains native.
      if (event.pointerType === 'touch') return;
      const now = performance.now();
      if (now - lastTrail < 160) return;
      lastTrail = now; pulse(card, event, .36);
    }, {passive: true});
    listen(card.element, 'focusin', () => {
      card.focused = true; selectReflection(card); revealUnpaintedFocus(card); pulse(card, null, .7, 'focus'); invalidate(); diagnostics(true);
    });
    listen(card.element, 'focusout', event => {
      card.focused = card.element.contains(event.relatedTarget);
      selectReflection();
      invalidate(); diagnostics(true);
    });
    listen(card.element, 'click', event => {
      // Keyboard-generated clicks have no pointer coordinates.
      pulse(card, event.detail ? event : null, .8, 'click');
    });
  }
  const release = () => {
    for (const card of cards) card.pressed = false;
    selectReflection();
    invalidate(); diagnostics(true);
  };
  listen(window, 'pointerup', release, {passive: true});
  listen(window, 'pointercancel', release, {passive: true});
  listen(window, 'blur', () => { for (const card of cards) { card.pressed = false; card.hovered = false; } selectReflection(); diagnostics(true); });
  if (journalSection) {
    const disturbAtmosphere = (event, pressed = false) => {
      if (!field || destroyed || document.hidden || !activeMotion || reduced.matches || root.contains(event.target)) return;
      if (!pressed && event.pointerType === 'touch') return;
      const clock = lastTime ?? 0;
      if (!pressed && clock - lastAtmosphereInput < .16) return;
      const rect = water.getBoundingClientRect();
      const strength = pressed ? .8 : .32;
      const x = event.clientX - rect.left, y = event.clientY - rect.top;
      // The heading can sit outside the list's mesh. Its input travels into
      // the shared field at the nearest edge, while dots ripple at the pointer.
      if (field.pulse(clamp(x / width, 0, 1), clamp(y / height, 0, 1), strength)) {
        atmosphere?.pulse(x, y, strength);
        lastAtmosphereInput = clock;
      }
    };
    listen(journalSection, 'pointermove', event => disturbAtmosphere(event), {passive: true});
    listen(journalSection, 'pointerdown', event => disturbAtmosphere(event, true), {passive: true});
  }
  if (listPresentation) listen(window, 'scroll', () => {
    const current = window.scrollY || 0, distance = current - previousScroll;
    previousScroll = current;
    if (!field || destroyed || document.hidden || !field.getState().visible || !activeMotion || reduced.matches) { scrollTravel = 0; return; }
    scrollTravel += distance;
    const clock = lastTime ?? 0;
    if (Math.abs(scrollTravel) < 6 || clock - lastScrollWave < .18) return;
    const rect = water.getBoundingClientRect();
    const area = journalSection?.getBoundingClientRect() || rect;
    if (area.bottom <= 0 || area.top >= innerHeight) { scrollTravel = 0; return; }
    const y = clamp(innerHeight * .5 - rect.top, 12, Math.max(12, rect.height - 12));
    const x = rect.width * .5, direction = Math.sign(scrollTravel) || 1;
    const strength = clamp(Math.abs(scrollTravel) / 240, .18, .55);
    if (field.pulseAt(rect.left + x, rect.top + y, strength)) {
      reflection?.pulse(x, y, strength);
      atmosphere?.pulse(x, clamp(innerHeight * .5, area.top + 12, area.bottom - 12) - rect.top, strength);
      cards.forEach((card, index) => react(card, strength, 'scroll', direction, index * .055));
      leaves?.scrollImpulse(strength, direction);
      scrollPulses++; lastScrollWave = clock; scrollTravel = 0; diagnostics(true);
    }
  }, {passive: true});
  listen(document, 'visibilitychange', () => {
    if (document.hidden) cancelWatchdog(); else { invalidate(); armWatchdog(); }
    diagnostics(true);
  });
  listen(window, 'resize', measure, {passive: true});
  const resizeObserver = new ResizeObserver(measure);
  resizeObserver.observe(stage); resizeObserver.observe(list);
  if (journalSection) resizeObserver.observe(journalSection);
  const intersection = new IntersectionObserver(entries => {
    visible = entries[0].isIntersecting;
    if (visible) { invalidate(); armWatchdog(); } else cancelWatchdog();
    diagnostics(true);
  }, {rootMargin: '0px'});
  intersection.observe(water);
  for (const image of list.querySelectorAll('img')) listen(image, 'load', () => { measure(); invalidate(); });
  document.fonts?.ready.then(() => { if (!destroyed) measure(); });

  try {
    field = mountClothField(water, {
      interactionElement: root, coverage: 'hero', density: 44, color: '#567f98', onFrame: render,
      visibilityElement: journalSection || water,
    });
  } catch {
    // Canvas 2D itself can be unavailable; the ordinary HTML is still complete.
    activeMotion = false; fallback('canvas-unavailable');
  }
  listen(reduced, 'change', () => {
    if (reduced.matches) {
      for (const card of cards) { card.pose = {x: 0, y: 0, angle: 0}; card.velocity = {x: 0, y: 0}; card.waveX = 0; card.waveY = 0; card.reactions = []; }
      reflection?.clearRipples();
      atmosphere?.clearRipples();
      backdrop?.render({time: lastTime ?? 0, motion: false}, true);
      if (!native) positionDOM();
    }
    leaves?.setMotion(desiredMotion && !reduced.matches && Boolean(field));
    invalidate(); diagnostics(true);
  });

  const instance = {
    setMotion(enabled, explicit = true) {
      desiredMotion = Boolean(enabled);
      activeMotion = Boolean(enabled) && Boolean(field);
      leaves?.setMotion(activeMotion && !reduced.matches);
      field?.setMotion(enabled, explicit);
      invalidate(); diagnostics(true);
      return activeMotion;
    },
    getState() {
      return {renderer: native ? 'html-in-canvas' : 'dom', motion: activeMotion, requestedMotion: desiredMotion,
        visible: visible && !document.hidden, paints, dpr, time: lastTime ?? 0,
        cards: cards.length, held: cards.map(hold), positions: cards.map(({pose}) => ({...pose})), water: field?.getState(), surface: reflection?.getState(), atmosphere: atmosphere?.getState(), leaves: leaves?.getState(), scrollPulses};
    },
    destroy() {
      if (destroyed) return;
      destroyed = true; cancelWatchdog(); controller.abort();
      resizeObserver.disconnect(); intersection.disconnect(); field?.destroy(); reflection?.destroy(); atmosphere?.destroy(); backdrop?.destroy();
      leaves?.destroy();
      const focused = list.contains(document.activeElement) ? document.activeElement : null;
      for (const {element} of cards) { element.removeAttribute('drawable'); element.style.removeProperty('transform'); }
      if (list.parentElement !== stage) stage.append(list);
      htmlCanvas.remove(); restoreListStyle(); stage.style.removeProperty('height');
      for (const key of Object.keys(root.dataset)) if (key.startsWith('collection')) delete root.dataset[key];
      focused?.focus({preventScroll: true});
      instances.delete(root);
    },
  };
  instances.set(root, instance);
  return instance;
}
