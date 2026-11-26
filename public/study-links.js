/** Floating HTML form controls rendered into a canvas, with a DOM fallback. */
const FORMS = [
  {form: 'sphere', title: '光を見つける', phase: .5},
  {form: 'drape', title: 'かたちを探る', phase: 2.7},
  {form: 'orbit', title: '余白を読む', phase: 4.3},
];
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function mountStudyControls(stage, {onSelect = () => {}, selected = 'sphere'} = {}) {
  if (!(stage instanceof HTMLElement)) throw new TypeError('A Study stage is required.');
  const wrapper = document.createElement('div');
  wrapper.className = 'fs-floating-links';
  wrapper.setAttribute('role', 'group');
  wrapper.setAttribute('aria-label', '浮かぶ言葉で形を選ぶ');
  const canvas = document.createElement('canvas');
  canvas.className = 'fs-links-canvas';
  canvas.setAttribute('content', 'drawable');
  const ctx = canvas.getContext('2d', {alpha: true});
  let native = canvas.content === 'drawable'
    && typeof ctx?.drawElementImage === 'function'
    && typeof canvas.requestPaint === 'function';
  let width = 1, height = 1, dpr = 1, cardWidth = 174, cardHeight = 70, topInset = 0, bottomInset = 66;
  let compact = false, destroyed = false, lastTime = null;
  let waterTime = 0, activeMotion = false, paintCount = 0;
  const controller = new AbortController();
  const listen = (element, event, listener) => element.addEventListener(event, listener, {signal: controller.signal});
  const cards = FORMS.map(form => {
    const element = document.createElement('button');
    element.className = 'fs-float-link';
    element.type = 'button';
    element.dataset.floatingForm = form.form;
    element.setAttribute('aria-pressed', String(form.form === selected));
    element.setAttribute('aria-controls', stage.id);
    element.setAttribute('drawable', '');
    element.innerHTML = `<span class="fs-float-title">${form.title}</span><span class="fs-float-indicator" aria-hidden="true"></span>`;
    return {element, form: form.form, phase: form.phase, time: 0, hovered: false, focused: false, pressed: false,
      pose: {x: 0, y: 0, angle: 0}};
  });

  function describeRenderer() {
    const name = native ? 'html-in-canvas' : 'dom-overlay';
    stage.dataset.linkRenderer = name;
    wrapper.dataset.renderer = name;
    stage.dataset.linkPaints = String(paintCount);
  }
  function calculatePose(card, index) {
    const positions = compact ? [[.23, .18], [.77, .43], [.25, .73]] : [[.19, .28], [.81, .51], [.26, .76]];
    const [x, y] = positions[index];
    const t = card.time, phase = card.phase;
    const driftX = (Math.sin(t * .26 + phase) - Math.sin(phase)) * (compact ? 7 : 12)
      + Math.sin(t * .12) * 3;
    const driftY = (Math.sin(t * .41 + phase) - Math.sin(phase)) * (compact ? 5 : 8)
      + (Math.cos(t * .17 + phase) - Math.cos(phase)) * 3;
    const edge = 12;
    card.pose = {
      x: clamp(width * x + driftX, cardWidth / 2 + edge, width - cardWidth / 2 - edge),
      y: clamp(topInset + (height - topInset) * y + driftY,
        topInset + cardHeight / 2 + 18, Math.max(topInset + cardHeight / 2 + 18, height - cardHeight / 2 - bottomInset)),
      angle: Math.sin(t * .24 + phase) * .024,
    };
  }
  function updateDiagnostics() {
    stage.dataset.linkTime = waterTime.toFixed(3);
    stage.dataset.linkPositions = cards.map(({pose}) => `${pose.x.toFixed(1)},${pose.y.toFixed(1)},${pose.angle.toFixed(3)}`).join(';');
  }
  function positionDOM() {
    for (const card of cards) {
      const {x, y, angle} = card.pose;
      card.element.style.transform = `translate(${x - cardWidth / 2}px,${y - cardHeight / 2}px) rotate(${angle}rad)`;
    }
  }
  function useFallback(reason = 'unsupported') {
    native = false;
    stage.dataset.linkFallbackReason = reason;
    const focused = cards.find(({element}) => element === document.activeElement)?.element;
    // Move the same controls, preserving their selection, focus, and listeners.
    for (const {element} of cards) {
      element.removeAttribute('drawable');
      wrapper.append(element);
    }
    canvas.remove();
    describeRenderer();
    positionDOM();
    focused?.focus({preventScroll: true});
  }
  function requestPaint() {
    if (destroyed || !native || width < 2 || height < 2) return;
    try { canvas.requestPaint(); } catch { useFallback('request-paint-failed'); }
  }
  function paint() {
    if (destroyed || !native || width < 2 || height < 2) return;
    try {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      // Canvas destination coordinates use backing-store pixels. Explicitly
      // size each element image; the API synchronizes its native hit geometry.
      for (const card of cards) {
        const {x, y, angle} = card.pose;
        ctx.save();
        ctx.translate(x * dpr, y * dpr);
        ctx.rotate(angle);
        ctx.strokeStyle = 'rgba(86, 132, 157, .22)';
        ctx.lineWidth = .65 * dpr;
        ctx.beginPath();
        ctx.ellipse(0, cardHeight * .47 * dpr, cardWidth * .58 * dpr, cardHeight * .23 * dpr, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(86, 132, 157, .10)';
        ctx.beginPath();
        ctx.ellipse(0, cardHeight * .51 * dpr, cardWidth * .68 * dpr, cardHeight * .29 * dpr, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.drawElementImage(card.element, -cardWidth * dpr / 2, -cardHeight * dpr / 2, cardWidth * dpr, cardHeight * dpr);
        ctx.restore();
      }
      stage.dataset.linkPaints = String(++paintCount);
    } catch {
      // A partial browser implementation must never leave controls inaccessible.
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      useFallback('paint-failed');
    }
  }

  if (native) {
    canvas.append(...cards.map(card => card.element));
    wrapper.append(canvas);
    listen(canvas, 'paint', paint);
  } else {
    stage.dataset.linkFallbackReason = 'unsupported';
    for (const card of cards) card.element.removeAttribute('drawable');
    wrapper.append(...cards.map(card => card.element));
  }
  stage.append(wrapper);
  describeRenderer();
  for (const [index, card] of cards.entries()) {
    // Holding each card's own clock prevents it from drifting away from a
    // pointer, touch, or keyboard focus; releasing it resumes without a jump.
    listen(card.element, 'pointerenter', event => {
      // Touch selects on click, so beginning a vertical swipe never changes form.
      card.hovered = event.pointerType !== 'touch';
      if (card.hovered) onSelect(card.form);
      requestPaint();
    });
    listen(card.element, 'pointerleave', () => { card.hovered = false; requestPaint(); });
    listen(card.element, 'pointerdown', () => { card.pressed = true; requestPaint(); });
    listen(card.element, 'focus', () => {
      card.focused = true;
      if (card.element.matches(':focus-visible')) onSelect(card.form);
      requestPaint();
    });
    listen(card.element, 'blur', () => { card.focused = false; requestPaint(); });
    listen(card.element, 'click', () => { onSelect(card.form); requestPaint(); });
    listen(card.element, 'keydown', event => {
      let next;
      if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % cards.length;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index + cards.length - 1) % cards.length;
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = cards.length - 1;
      if (next === undefined) return;
      event.preventDefault();
      cards[next].element.focus({preventScroll: true});
      onSelect(cards[next].form);
      requestPaint();
    });
  }
  const release = () => { for (const card of cards) card.pressed = false; };
  listen(window, 'pointerup', release);
  listen(window, 'pointercancel', release);
  document.fonts?.ready.then(() => { if (!destroyed) requestPaint(); });

  function setSelected(form) {
    if (destroyed || !FORMS.some(item => item.form === form)) return;
    selected = form;
    for (const card of cards) card.element.setAttribute('aria-pressed', String(card.form === selected));
    requestPaint();
  }

  function resize(nextWidth, nextHeight, nextDpr = 1) {
    if (destroyed) return;
    width = Math.max(1, nextWidth);
    height = Math.max(1, nextHeight);
    dpr = clamp(nextDpr, 1, 2);
    compact = width < 600;
    cardWidth = compact ? Math.min(120, Math.max(100, width * .37)) : 174;
    cardHeight = compact ? 56 : 70;
    // The homepage title shares the scene; reserve room for readable controls.
    // Other study surfaces retain their existing positions with a zero inset.
    const theme = getComputedStyle(stage);
    topInset = clamp(parseFloat(theme.getPropertyValue('--study-controls-inset')) || 0,
      0, Math.max(0, height - cardHeight - 100));
    bottomInset = parseFloat(theme.getPropertyValue('--study-controls-bottom')) || 66;
    wrapper.classList.toggle('is-compact', compact);
    wrapper.style.setProperty('--float-card-width', `${cardWidth}px`);
    wrapper.style.setProperty('--float-card-height', `${cardHeight}px`);
    if (native) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    cards.forEach(calculatePose);
    updateDiagnostics();
    if (native) requestPaint(); else positionDOM();
  }
  function render({time = 0, motion = true} = {}) {
    if (destroyed) return;
    if (lastTime !== null && time < lastTime) for (const card of cards) card.time = 0;
    const delta = lastTime === null ? 0 : clamp(time - lastTime, 0, .12);
    lastTime = time;
    waterTime = time;
    activeMotion = motion;
    cards.forEach((card, index) => {
      if (activeMotion && !card.hovered && !card.focused && !card.pressed) card.time += delta;
      calculatePose(card, index);
    });
    updateDiagnostics();
    if (native) requestPaint(); else positionDOM();
  }
  return {
    resize,
    render,
    setSelected,
    destroy() {
      destroyed = true;
      controller.abort();
      wrapper.remove();
      delete stage.dataset.linkRenderer;
      delete stage.dataset.linkTime;
      delete stage.dataset.linkPositions;
      delete stage.dataset.linkPaints;
      delete stage.dataset.linkFallbackReason;
    },
  };
}
