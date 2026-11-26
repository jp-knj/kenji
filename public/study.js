/** A small, dependency-free study in form and human input. */
import {mountStudyControls} from './study-links.js';

let studyInstance = 0;
const SHAPES = ['sphere', 'drape', 'orbit'];
const NAMES = {sphere: 'Sphere', drape: 'Drape', orbit: 'Orbit'};
const NOTES = {sphere: 'A surface, held in balance.', drape: 'Touch to set a wave in motion.', orbit: 'A continuous line of thought.'};
const TAU = Math.PI * 2;
const RIPPLE_LIFETIME = 4.2;
const MAX_RIPPLES = 6;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const ease = value => value * value * (3 - 2 * value);

function pointFor(shape, u, v, time, points, at, ripples = []) {
  if (shape === 'sphere') {
    const y = v * 2 - 1;
    const radius = Math.sqrt(Math.max(0, 1 - y * y));
    const angle = u * TAU + time * .055;
    points[at] = Math.cos(angle) * radius * 1.15;
    points[at + 1] = y * 1.15;
    points[at + 2] = Math.sin(angle) * radius * 1.15;
  } else if (shape === 'orbit') {
    const around = u * TAU + time * .065;
    const tube = v * TAU;
    const ring = .94 + .34 * Math.cos(tube);
    points[at] = Math.cos(around) * ring;
    points[at + 1] = Math.sin(around) * ring;
    points[at + 2] = Math.sin(tube) * .34;
  } else {
    const x = u * 2 - 1, y = v * 2 - 1;
    const breeze = time * .19;
    // Waves are evaluated in the cloth's material coordinates, so their
    // origins remain attached to the fabric as it folds and turns.
    let disturbance = 0;
    for (const ripple of ripples) {
      const age = time - ripple.time;
      if (age < 0 || age > RIPPLE_LIFETIME) continue;
      const distance = Math.hypot((u - ripple.u) * 3.04, (v - ripple.v) * 1.82);
      const front = distance - age * .78;
      if (Math.abs(front) > .82) continue;
      disturbance += Math.cos(front * 13.5) * Math.exp(-(front * front) / .085)
        * Math.exp(-age * .68) * ripple.amplitude;
    }
    const wave = .38 * Math.tanh(disturbance / .38);
    points[at] = x * 1.52 + Math.sin(y * 2.2 + breeze * .7) * .018 + wave * .07;
    points[at + 1] = y * .91 + Math.cos(x * 2.6) * .15 + Math.sin(x * 3.8 + breeze) * .065 + wave * .17;
    points[at + 2] = Math.sin(x * 4.4 + y * 1.4 + breeze) * .40
      + Math.sin(x * 7.3 - y * 2.4 + breeze * .61) * .16 + y * y * .13
      + Math.sin(x * 2.4 - y * 1.8 + time * .13) * .055 + wave;
  }
}

export function mountStudy(root) {
  if (!(root instanceof HTMLElement)) throw new TypeError('mountStudy requires an element.');
  const id = `form-study-${++studyInstance}`;
  root.classList.add('form-study');
  root.innerHTML = `
    <div class="fs-stage" role="group" id="${id}-panel" aria-label="インタラクティブな形">
      <canvas class="fs-canvas" aria-hidden="true"></canvas>
      <div class="fs-caption" aria-hidden="true"><span class="fs-name">Sphere</span><span class="fs-note">${NOTES.sphere}</span></div>
      <div class="fs-coordinates" aria-hidden="true"><span>X / Y / Z</span><span class="fs-point-count"></span></div>
    </div>
    <p class="fs-announcement" aria-live="polite" aria-atomic="true"></p>`;

  const canvas = root.querySelector('canvas');
  const ctx = canvas.getContext('2d', {alpha: true});
  const stage = root.querySelector('.fs-stage');
  const floatingControls = mountStudyControls(stage, {onSelect: choose});
  const shapeLabel = root.querySelector('.fs-name');
  const noteLabel = root.querySelector('.fs-note');
  const countLabel = root.querySelector('.fs-point-count');
  const announcement = root.querySelector('.fs-announcement');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const density = 60;
  let shape = 'sphere', motion = !reduced.matches;
  let width = 1, height = 1, dpr = 1, cols = 1, rows = 1, count = 1;
  let dotColor = '#2f5d75', guideColor = '#526f7f';
  let positions = new Float32Array(0), from = new Float32Array(0), target = new Float32Array(0);
  let projected = new Float32Array(0), hasProjection = false;
  let morph = 1, time = 0, raf = 0, last = 0, visible = true, destroyed = false;
  let pointerX = 0, pointerY = 0, aimX = 0, aimY = 0;
  let cameraDrape = 0, cameraOrbit = 0, frames = 0;
  const ripples = [];
  let lastWakeAt = -1000, lastWakePoint = null;
  const controller = new AbortController();
  const listen = (element, event, handler, options = {}) => element.addEventListener(event, handler, {...options, signal: controller.signal});

  function updateAnnouncement() {
    announcement.textContent = `${NAMES[shape]}。浮かぶ言葉で形を変更できます。`;
  }
  function updateMotion() {
    root.dataset.motion = motion ? 'on' : 'off';
  }
  function buildGrid() {
    cols = Math.round(30 + density * .62);
    rows = Math.round(cols * .68);
    count = cols * rows;
    positions = new Float32Array(count * 3);
    from = new Float32Array(count * 3);
    target = new Float32Array(count * 3);
    projected = new Float32Array(count * 2);
    hasProjection = false;
    for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
      const at = (row * cols + col) * 3;
      targetPoint((col + .5) / cols, (row + .5) / rows, at);
      positions[at] = target[at]; positions[at + 1] = target[at + 1]; positions[at + 2] = target[at + 2];
    }
    from.set(positions);
    morph = 1;
    countLabel.textContent = `${count.toLocaleString()} DOTS`;
  }
  function canDraw() { return !destroyed && visible && !document.hidden; }
  function request() { if (!raf && canDraw()) raf = requestAnimationFrame(frame); }
  function syncRippleCount() {
    const value = String(ripples.length);
    if (root.dataset.ripples !== value) root.dataset.ripples = value;
  }
  function clearRipples() {
    ripples.length = 0; lastWakePoint = null; lastWakeAt = -1000;
    syncRippleCount();
  }
  function materialPoint(clientX, clientY) {
    const rect = stage.getBoundingClientRect();
    const x = clientX - rect.left, y = clientY - rect.top;
    if (!hasProjection) return {u: clamp(x / width, 0, 1), v: clamp(y / height, 0, 1)};
    let nearest = 0, bestDistance = Infinity;
    // Sampling every second projected dot keeps pointer work bounded while
    // locating the visible cloth, rather than mapping the empty canvas area.
    for (let i = 0; i < count; i += 2) {
      const dx = projected[i * 2] - x, dy = projected[i * 2 + 1] - y;
      const distance = dx * dx + dy * dy;
      if (distance < bestDistance) { bestDistance = distance; nearest = i; }
    }
    return {u: (nearest % cols + .5) / cols, v: (Math.floor(nearest / cols) + .5) / rows};
  }
  function rippleAt(clientX, clientY, amplitude) {
    if (!motion || shape !== 'drape' || !canDraw()) return;
    const point = materialPoint(clientX, clientY);
    if (ripples.length >= MAX_RIPPLES) ripples.shift();
    ripples.push({...point, time, amplitude: clamp(amplitude, -.28, .28)});
    syncRippleCount(); request();
  }
  function trailAt(clientX, clientY) {
    if (!motion || shape !== 'drape' || !canDraw()) return;
    const now = performance.now();
    const distance = lastWakePoint ? Math.hypot(clientX - lastWakePoint.x, clientY - lastWakePoint.y) : 14;
    if (now - lastWakeAt < 115 || distance < 7) return;
    lastWakeAt = now; lastWakePoint = {x: clientX, y: clientY};
    rippleAt(clientX, clientY, clamp(.095 + distance * .0016, .11, .19));
  }
  function targetPoint(u, v, at) {
    pointFor(shape, u, v, time, target, at, ripples);
  }
  function syncLabels(next, announce = true) {
    if (next === shape && root.dataset.form === next) return;
    shape = next;
    shapeLabel.textContent = NAMES[shape];
    noteLabel.textContent = NOTES[shape];
    root.dataset.form = shape;
    floatingControls.setSelected(shape);
    if (announce) updateAnnouncement();
  }
  function draw() {
    // The CSS mist remains visible through the transparent canvas.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    const scale = Math.min(width * .28, height * .35);
    const rotateY = -.32 + pointerX * (.23 - cameraDrape * .155);
    const rotateX = -.40 + pointerY * (.15 - cameraDrape * .1);
    const rotateZ = -.09 - cameraOrbit * .16;
    const cy = Math.cos(rotateY), sy = Math.sin(rotateY);
    const cx = Math.cos(rotateX), sx = Math.sin(rotateX);
    const cz = Math.cos(rotateZ), sz = Math.sin(rotateZ);
    const blend = ease(morph);
    const dot = clamp(scale / cols * .37, .55, 1.55);
    ctx.fillStyle = dotColor;
    for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
      const at = (row * cols + col) * 3;
      targetPoint((col + .5) / cols, (row + .5) / rows, at);
      const x = positions[at] = from[at] + (target[at] - from[at]) * blend;
      const y = positions[at + 1] = from[at + 1] + (target[at + 1] - from[at + 1]) * blend;
      const z = positions[at + 2] = from[at + 2] + (target[at + 2] - from[at + 2]) * blend;
      const x1 = x * cy + z * sy, z1 = -x * sy + z * cy;
      const y1 = y * cx - z1 * sx, z2 = y * sx + z1 * cx;
      const x2 = x1 * cz - y1 * sz, y2 = x1 * sz + y1 * cz;
      const perspective = 4.6 / (4.6 - z2);
      const depth = clamp((z2 + 1.25) / 2.5, 0, 1);
      const screenX = width * .5 + x2 * scale * perspective;
      const screenY = height * .47 + y2 * scale * perspective;
      projected[(row * cols + col) * 2] = screenX;
      projected[(row * cols + col) * 2 + 1] = screenY;
      ctx.globalAlpha = .22 + depth * .70;
      ctx.beginPath();
      ctx.arc(screenX, screenY,
        dot * (.75 + depth * .5) * perspective, 0, TAU);
      ctx.fill();
    }
    hasProjection = true;
    ctx.globalAlpha = .25;
    ctx.strokeStyle = guideColor;
    ctx.lineWidth = .65;
    for (const x of [22, width - 22]) for (const y of [22, height - 22]) {
      ctx.beginPath(); ctx.moveTo(x - 4, y); ctx.lineTo(x + 4, y); ctx.moveTo(x, y - 4); ctx.lineTo(x, y + 4); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    floatingControls.render({time, motion});
    root.dataset.studyFrames = String(++frames);
    root.dataset.studyTime = time.toFixed(3);
  }
  function frame(now) {
    raf = 0;
    if (!canDraw()) { last = 0; return; }
    if (last && now - last < 1000 / 30) { request(); return; }
    const delta = last ? Math.min(.08, (now - last) / 1000) : 1 / 30;
    last = now;
    if (motion) {
      time += delta;
      for (let i = ripples.length - 1; i >= 0; i--) if (time - ripples[i].time > RIPPLE_LIFETIME) ripples.splice(i, 1);
      syncRippleCount();
      morph = Math.min(1, morph + delta / 1.15);
      const follow = 1 - Math.exp(-delta * 5);
      pointerX += (aimX - pointerX) * follow;
      pointerY += (aimY - pointerY) * follow;
    } else {
      morph = 1;
      pointerX = pointerY = 0;
    }
    const cameraPosition = SHAPES.indexOf(shape);
    const followCamera = motion ? 1 - Math.exp(-delta * 7) : 1;
    cameraDrape += (1 - Math.abs(cameraPosition - 1) - cameraDrape) * followCamera;
    cameraOrbit += (Math.max(0, cameraPosition - 1) - cameraOrbit) * followCamera;
    draw();
    if (motion) request();
  }
  function choose(next) {
    if (!SHAPES.includes(next) || next === shape) return;
    from.set(positions);
    clearRipples();
    morph = motion ? 0 : 1;
    syncLabels(next);
    request();
  }
  function resize() {
    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    // Resolve shared theme tokens at initialization/resize, never per frame.
    const theme = getComputedStyle(root);
    dotColor = theme.getPropertyValue('--study-blue').trim() || '#2f5d75';
    guideColor = theme.getPropertyValue('--study-muted').trim() || '#526f7f';
    width = rect.width; height = rect.height;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    floatingControls.resize(width, height, dpr);
    request();
  }
  listen(stage, 'pointermove', event => {
    if (!motion || event.pointerType === 'touch') return;
    const rect = stage.getBoundingClientRect();
    aimX = clamp((event.clientX - rect.left) / rect.width * 2 - 1, -1, 1);
    aimY = clamp((event.clientY - rect.top) / rect.height * 2 - 1, -1, 1);
    trailAt(event.clientX, event.clientY);
  }, {passive: true});
  listen(stage, 'pointerdown', event => {
    lastWakePoint = {x: event.clientX, y: event.clientY}; lastWakeAt = performance.now();
    rippleAt(event.clientX, event.clientY, .27);
  }, {passive: true});
  // No capture or preventDefault: a touch continues to scroll the document.
  listen(stage, 'touchmove', event => {
    const touch = event.touches[0];
    if (touch) trailAt(touch.clientX, touch.clientY);
  }, {passive: true});
  listen(stage, 'pointerleave', () => { aimX = aimY = 0; lastWakePoint = null; });
  listen(stage, 'pointercancel', () => { aimX = aimY = 0; lastWakePoint = null; });
  listen(document, 'visibilitychange', () => {
    if (document.hidden) { cancelAnimationFrame(raf); raf = 0; last = 0; }
    else request();
  });
  listen(reduced, 'change', () => {
    motion = !reduced.matches; updateMotion(); last = 0; request();
  });
  listen(window, 'resize', resize, {passive: true});
  const observer = new ResizeObserver(resize);
  observer.observe(stage);
  const intersection = new IntersectionObserver(entries => {
    visible = entries[0].isIntersecting;
    if (!visible) { cancelAnimationFrame(raf); raf = 0; last = 0; }
    else request();
  }, {rootMargin: '80px'});
  intersection.observe(stage);
  root.dataset.form = shape;
  root.dataset.formMode = 'manual';
  buildGrid(); updateMotion(); syncRippleCount(); resize();
  return {
    getState: () => ({shape, density, motion, points: count, ripples: ripples.length, mode: 'manual'}),
    destroy() {
      destroyed = true; cancelAnimationFrame(raf); controller.abort(); observer.disconnect(); intersection.disconnect(); floatingControls.destroy();
    },
  };
}
