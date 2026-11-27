import { createProfileRenderer } from './profile-water-renderer.js';
import { createProfileCanvasRenderer } from './profile-canvas-renderer.js';
import { makeLandscape } from './profile-landscape.js';
import { createProfileInteractionField } from './profile-interaction-field.js';
import { createProfileHTMLSurface } from './profile-html-surface.js';
import { createCityGeometry, createAssembly, createFlock } from './profile-scene-geometry.js';

const mountedProfiles = new WeakMap();
const modelCache = new WeakMap();

/** Semantic HTML owns content and focus. WebGL enhances the landscape only. */
export function mountProfileLandscape(root, { motion: initialMotion = true } = {}) {
  if (!root) return null;
  if (mountedProfiles.has(root)) return mountedProfiles.get(root);
  let canvas = root.querySelector('.kp-canvas');
  const stage = root.querySelector('.kp-stage');
  const foreground = root.querySelector('.kp-foreground');
  const foregroundBank = root.querySelector('.kp-foreground-bank');
  const buttons = [...root.querySelectorAll('[data-profile-scene]')];
  const panels = [...root.querySelectorAll('[data-profile-panel]')];
  const status = root.querySelector('[data-profile-status]');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  const hover = matchMedia('(any-hover: hover) and (any-pointer: fine)');
  const abort = new AbortController();
  const on = (el, event, fn, options = {}) => el.addEventListener(event, fn, { ...options, signal: abort.signal });
  const keys = ['letters', 'city', 'language'];
  let selected = keys.includes(root.dataset.initialScene) ? root.dataset.initialScene : 'letters';
  let renderer = null, disposed = false, motion = Boolean(initialMotion), visible = false, pageActive = true;
  let transitionState = document.documentElement.dataset.vtState;
  let width = 0, contentWidth = 0, height = 0, dpr = 1, frame = 0, last = 0, time = 0;
  let morph = 1, cityMix = selected === 'city' ? 1 : 0, fromCityMix = cityMix;
  let surfaceMix = selected === 'language' ? 1 : 0, fromSurfaceMix = surfaceMix, surfaceTop = 0;
  let targets = {}, current = new Float32Array(), from = new Float32Array(), points = new Float32Array();
  let kinds = new Uint8Array(), flex = new Float32Array(), sizes = new Float32Array(), seeds = new Float32Array(), capacity = 0;
  let objectBox = null, flock = null;
  let projector, landscape, waterline = 0, textureVersion = 0, masks = [];
  let pointer = null, ripples = [], lastRipple = -100, renders = 0, fixedSignature = 0;
  let interaction = null, maxOffset = 0, maxLight = 0;
  let model = null;
  let hoverTimer = 0;
  const htmlSurface = createProfileHTMLSurface(root, stage);
  const landscapeTexture = document.createElement('canvas');
  const rand = i => { const v = Math.sin(i * 127.1 + 78.233) * 43758.5453; return v - Math.floor(v); };
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const smooth = v => v * v * (3 - 2 * v);
  const activePanel = () => panels.find(p => p.dataset.profilePanel === selected);
  const animated = () => motion && !reduce.matches;
  const transitionBusy = () => ['entering', 'active', 'leaving'].includes(transitionState);
  const canRun = () => renderer && visible && pageActive && !document.hidden && !transitionBusy() && animated() && !disposed;

  function updateContent(announce = false) {
    root.dataset.scene = selected;
    panels.forEach(panel => { panel.hidden = panel.dataset.profilePanel !== selected; });
    buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.profileScene === selected)));
    if (announce) status.textContent = activePanel().querySelector('.kp-thought').textContent;
    htmlSurface?.invalidate();
  }

  function syncHTML() {
    htmlSurface?.sync({ width, height, dpr, available: Boolean(renderer),
      visible: visible && pageActive && !document.hidden && !transitionBusy() && !disposed });
  }

  function sceneBox() {
    const box = objectBox || {x: (width - contentWidth) / 2, y: height * .15, width: contentWidth, height: height * .72};
    if (contentWidth <= 840) return box;
    // Keep the objects clear of the body, while allowing them behind the list.
    const left = Math.max(box.x, (width - contentWidth) / 2 + contentWidth * .44);
    const right = Math.min(box.x + box.width, (width + contentWidth) / 2);
    return {...box, x: left, width: right - left};
  }

  function buildCity() {
    const geometry = createCityGeometry(model.points, sceneBox());
    projector = geometry.project;
    landscape = makeLandscape(width, height, projector, {compact: false, feet: geometry.feet});
    const world = model.points;
    const additional = landscape.additionalPoints || [];
    capacity = world.length + additional.length;
    kinds = new Uint8Array(capacity); flex = new Float32Array(capacity);
    sizes = new Float32Array(capacity); seeds = new Float32Array(capacity);
    for (let i = 0; i < capacity; i++) { sizes[i] = .87 + rand(i) * .3; seeds[i] = rand(i + 41); }
    const city = new Float32Array(capacity * 4);
    [...world, ...additional].forEach((p, i) => {
      const v = i < world.length ? geometry.point(p) : projector(p[0], p[1], p[2]);
      city.set([v[0], v[1], p[3], v[2]], i * 4); kinds[i] = p[4]; flex[i] = p[5];
    });
    waterline = landscape.waterlineY;
    return city;
  }

  function buildTextures() {
    foreground?.setAttribute('viewBox', `0 0 ${width} ${height}`);
    foregroundBank?.setAttribute('d', landscape.foreground.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join('') + 'Z');
    const ctx = landscapeTexture.getContext('2d');
    landscapeTexture.width = Math.round(width * dpr); landscapeTexture.height = Math.round(height * dpr);
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      for (const hill of landscape.hills) {
        ctx.fillStyle = `rgba(${hill.color.map(c => Math.round(c * 255)).join(',')},${hill.opacity})`;
        ctx.beginPath(); hill.points.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.fill();
      }
    }
    textureVersion++;
    measureText();
  }

  function measureText() {
    const r = stage.getBoundingClientRect();
    const panel = activePanel();
    const text = [...root.querySelectorAll('.kp-tab-label'),
      ...panel.querySelectorAll('.kp-heading > span, .kp-thought, .kp-description, .kp-links a')];
    // Measure text lines, never the full-width hit areas or the empty row space.
    masks = text.flatMap(el => {
      if (!el.getBoundingClientRect().width) return [];
      let rects;
      if (document.createRange) {
        const range = document.createRange(); range.selectNodeContents(el);
        rects = [...range.getClientRects()];
      } else rects = el.getClientRects ? [...el.getClientRects()] : [el.getBoundingClientRect()];
      return rects.filter(b => b.width > 0 && b.height > 0).map(b => ({x: b.left - r.left, y: b.top - r.top, width: b.width, height: b.height}));
    });
  }

  function rebuild(force = false) {
    if (disposed || !renderer) return;
    if (root.dataset.profileBleed === 'true') {
      const viewport = document.documentElement.clientWidth || root.getBoundingClientRect().width;
      root.style.setProperty?.('--kp-field-width', `${viewport}px`);
    }
    // Reserve the tallest real copy, not a fixed empty block. Measure hidden
    // panels in place and restore them synchronously; keep the active focus.
    const copyHeight = Math.max(...panels.map(panel => {
      const hidden = panel.hidden, visibility = panel.style.visibility;
      if (hidden) { panel.style.visibility = 'hidden'; panel.hidden = false; }
      const measured = panel.querySelector('.kp-copy').getBoundingClientRect().height;
      if (hidden) { panel.hidden = true; panel.style.visibility = visibility || ''; }
      return measured;
    }));
    if (copyHeight > 0) root.style.setProperty?.('--kp-copy-space', `${Math.ceil(copyHeight)}px`);
    let r = stage.getBoundingClientRect();
    const menu = root.querySelector('.kp-topline')?.getBoundingClientRect();
    const gap = typeof getComputedStyle === 'function' ? parseFloat(getComputedStyle(activePanel()).rowGap) || 32 : 32;
    if (menu?.height) {
      root.style.setProperty?.('--kp-composition-top', `${Math.ceil(menu.bottom - r.top + gap)}px`);
      r = stage.getBoundingClientRect();
    }
    const region = activePanel().querySelector('.kp-object-region')?.getBoundingClientRect();
    const nextObjectBox = region?.width && region?.height ? {x: region.left - r.left, y: region.top - r.top, width: region.width, height: region.height} : null;
    const regionChanged = ['x', 'y', 'width', 'height'].some(key => nextObjectBox?.[key] !== objectBox?.[key]);
    objectBox = nextObjectBox;
    const nextContentWidth = root.querySelector('.kp-shell')?.getBoundingClientRect().width || r.width;
    const nextDpr = Math.min(2, devicePixelRatio || 1);
    if (!r.width || !r.height || (!force && !regionChanged && r.width === width && r.height === height && nextContentWidth === contentWidth && nextDpr === dpr)) return;
    width = r.width; contentWidth = nextContentWidth; height = r.height; dpr = nextDpr;
    const city = buildCity();
    const box = sceneBox();
    surfaceTop = box.y;
    flock = createFlock(box, capacity);
    targets = { city, letters: createAssembly(box, capacity), language: flock.points };
    current = new Float32Array(targets[selected]); from = new Float32Array(current); points = new Float32Array(capacity * 8);
    interaction = createProfileInteractionField(capacity); pointer = null; ripples = [];
    morph = 1; cityMix = selected === 'city' ? 1 : 0; fromCityMix = cityMix;
    surfaceMix = selected === 'language' ? 1 : 0; fromSurfaceMix = surfaceMix;
    try { renderer.resize(width, height, dpr); buildTextures(); htmlSurface?.invalidate(); paint(); wake(); } catch (error) { fallback(error); }
  }

  function cancelHover() {
    clearTimeout(hoverTimer);
    hoverTimer = 0;
  }

  function select(key, announce = false) {
    cancelHover();
    if (!keys.includes(key) || disposed) return;
    if (key === selected) {
      if (announce) status.textContent = activePanel().querySelector('.kp-thought').textContent;
      return;
    }
    from.set(current); fromCityMix = cityMix; fromSurfaceMix = surfaceMix; selected = key;
    morph = renderer && animated() ? 0 : 1;
    updateContent(announce); pointer = null;
    if (renderer) {
      if (!animated()) { current.set(targets[selected]); cityMix = selected === 'city' ? 1 : 0; }
      measureText(); addRipple(width * .52, height * .51, .85, 'theme');
      paint(); wake();
    }
  }

  function paint(dt = 0) {
    if (!renderer || disposed || !targets[selected]) return;
    if (selected === 'language') flock.update(time, animated());
    const eased = smooth(morph), target = targets[selected];
    cityMix = fromCityMix + ((selected === 'city' ? 1 : 0) - fromCityMix) * eased;
    surfaceMix = fromSurfaceMix + ((selected === 'language' ? 1 : 0) - fromSurfaceMix) * eased;
    if (foreground) {
      const opacity = String(Math.round(cityMix * 1000) / 1000);
      if (foreground.style.opacity !== opacity) foreground.style.opacity = opacity;
    }
    fixedSignature = 0; maxOffset = 0; maxLight = 0;
    const moving = animated(), reach = clamp(width * .12, 105, 160);
    if (pointer && dt > 0) {
      const follow = 1 - Math.exp(-dt * 18), decay = Math.exp(-dt * 7);
      pointer.x += (pointer.tx - pointer.x) * follow; pointer.y += (pointer.ty - pointer.y) * follow;
      pointer.vx *= decay; pointer.vy *= decay;
    }
    for (let i = 0; i < capacity; i++) {
      const at = i * 4, out = i * 8;
      let x = from[at] + (target[at] - from[at]) * eased;
      let y = from[at + 1] + (target[at + 1] - from[at + 1]) * eased;
      let alpha = from[at + 2] + (target[at + 2] - from[at + 2]) * eased;
      const depth = from[at + 3] + (target[at + 3] - from[at + 3]) * eased;
      current[at] = x; current[at + 1] = y; current[at + 2] = alpha; current[at + 3] = depth;
      const kind = selected === 'city' ? kinds[i] : selected === 'letters' ? 6 : 7;
      const rigid = kind === 0 || kind === 4;
      if (moving && !rigid) {
        const seed = seeds[i];
        if (kind === 1 || kind === 5) {
          const phase = time * .46 + y * .008 + seed * .006;
          x += (Math.sin(phase) + Math.sin(time * .77 + seed * .013) * .25) * (kind === 1 ? 2 : .58) * flex[i] * cityMix;
          y += Math.cos(phase * .79) * .35 * flex[i] * cityMix;
        } else {
          y += Math.sin(time * .31 + seed * .005 + x * .003) * 1.45;
          x += Math.sin(time * .22 + seed * .009) * .38;
        }
      }
      const response = moving ? interaction.sample(i, x, y, kind, flex[i], dt, pointer, ripples, time, reach) : null;
      const light = response?.light || 0;
      if (response) { x += response.x; y += response.y; maxOffset = Math.max(maxOffset, Math.hypot(response.x, response.y)); maxLight = Math.max(maxLight, light); }
      alpha = Math.min(1, alpha * (1 + light * .42));
      let textOpacity = 1;
      for (const r of masks) {
        const dx = Math.max(r.x - x, 0, x - r.x - r.width), dy = Math.max(r.y - y, 0, y - r.y - r.height);
        const edge = clamp(Math.hypot(dx, dy) / 24);
        textOpacity = Math.min(textOpacity, .12 + .88 * smooth(edge));
      }
      alpha *= textOpacity;
      const radius = selected === 'city' ? (contentWidth <= 600 ? 1.05 : 1.18) : (contentWidth <= 600 ? 1.05 : 1.5);
      points[out] = x; points[out + 1] = y; points[out + 2] = depth; points[out + 3] = alpha;
      points[out + 4] = radius * sizes[i] * (1 + light * .34); points[out + 5] = kind; points[out + 6] = selected === 'city' ? flex[i] : 1; points[out + 7] = seeds[i];
      if (selected === 'city' && morph === 1 && (kind === 0 || kind === 4)) fixedSignature = (Math.imul(fixedSignature, 31) + Math.round(x * 100) * 31 + Math.round(y * 100)) | 0;
    }
    try {
      renderer.render({ time, reducedMotion: !animated(), scene: keys.indexOf(selected), cityMix, morph, points, count: capacity, ripples: ripples.map(r => ({ ...r, age: time - r.t })), waterline: waterline + (surfaceTop - waterline) * surfaceMix, landscapeTexture, textureVersion });
      renders++;
      root.dataset.engine = renderer.engine; root.dataset.morph = morph.toFixed(2); root.dataset.renderTime = time.toFixed(3);
      root.dataset.renderCount = String(renders); root.dataset.fixedGeometry = String(fixedSignature); root.dataset.ripples = String(ripples.length); root.dataset.points = String(capacity);
      syncHTML();
      root.dataset.reflections = 'none'; root.dataset.interactionOffset = maxOffset.toFixed(2); root.dataset.interactionLight = maxLight.toFixed(3);
    } catch (error) { fallback(error); }
  }

  function tick(stamp) {
    frame = 0;
    if (!canRun()) { last = 0; root.dataset.rendering = 'false'; return; }
    if (!last) last = stamp;
    const delta = stamp - last;
    if (delta >= 1000 / 30) {
      const dt = Math.min(delta / 1000, .08); last = stamp; time += dt; morph = Math.min(1, morph + dt / .8);
      ripples = ripples.filter(r => time - r.t < 4.2); paint(dt);
    }
    // A rendering failure can schedule the replacement renderer while paint()
    // is on the stack. Keep a single loop across that handoff.
    wake();
  }
  function wake() {
    syncHTML();
    const running = Boolean(canRun());
    root.dataset.rendering = String(running);
    if (!frame && running) frame = requestAnimationFrame(tick);
  }
  function stop() { cancelHover(); if (frame) cancelAnimationFrame(frame); frame = 0; last = 0; root.dataset.rendering = 'false'; syncHTML(); }
  function addRipple(x, y, strength = 1, source = 'pointer') {
    if (!animated() || !renderer) return;
    ripples.push({ x: clamp(x, 0, width), y: clamp(y, 0, height), t: time, strength: clamp(strength, .1, 1.6) }); if (ripples.length > 6) ripples.shift();
    root.dataset.lastInput = source; wake();
  }
  function fallback(error) {
    stop();
    const failedEngine = renderer?.engine;
    renderer?.destroy(); renderer = null;
    if (failedEngine !== 'canvas2d') {
      try {
        // A canvas cannot change context types after WebGL claims it. Replace
        // only this decorative node; HTML content and focused controls survive.
        const replacement = canvas.cloneNode(false);
        canvas.replaceWith(replacement); canvas = replacement;
        renderer = createProfileCanvasRenderer(canvas);
        watchCanvas();
        root.classList.add('kp-enhanced');
        root.dataset.fallbackReason = error?.message || 'WebGL unavailable';
        delete root.dataset.renderError;
        updateContent(); rebuild(true);
        return;
      } catch (canvasError) {
        renderer?.destroy(); renderer = null;
        error = canvasError;
      }
    }
    root.classList.remove('kp-enhanced');
    root.dataset.engine = 'html'; root.dataset.renderError = error?.message || 'WebGL is unavailable';
    // Keep the selected real HTML panel and the focused control intact.
    updateContent(); syncHTML();
  }
  function initializeRenderer() {
    if (disposed) return;
    try {
      if (!model) {
        const source = root.querySelector('[data-profile-model]') || root.closest('[data-profile-section]')?.querySelector('[data-profile-model]');
        model = modelCache.get(source);
        if (!model) { model = JSON.parse(source.textContent); modelCache.set(source, model); }
      }
      renderer = createProfileRenderer(canvas);
      watchCanvas();
      root.classList.add('kp-enhanced'); delete root.dataset.renderError;
      updateContent(); rebuild(true);
    } catch (error) { fallback(error); }
  }

  const watchedCanvases = new WeakSet();
  function watchCanvas() {
    if (watchedCanvases.has(canvas)) return;
    watchedCanvases.add(canvas);
    const watched = canvas;
    for (const event of ['webglcontextlost', 'contextlost']) on(watched, event, e => {
      if (disposed || watched !== canvas) return;
      e.preventDefault(); fallback(new Error('The profile drawing context was lost'));
    });
  }

  buttons.forEach((button, i) => {
    on(button, 'pointerenter', e => {
      cancelHover();
      if (e.pointerType !== 'mouse' || e.buttons || !hover.matches) return;
      // A brief crossing should not replace the copy. Pointer departure keeps
      // the chosen scene, and hover never hides a link with keyboard focus.
      hoverTimer = setTimeout(() => {
        hoverTimer = 0;
        if (disposed || !visible || !pageActive || document.hidden || transitionBusy() || !hover.matches) return;
        if (activePanel().contains(document.activeElement)) return;
        select(button.dataset.profileScene);
      }, 250);
    });
    on(button, 'pointerleave', cancelHover);
    on(button, 'pointercancel', cancelHover);
    on(button, 'pointerdown', cancelHover, { passive: true });
    on(button, 'focus', () => {
      cancelHover();
      // Pointer focus can happen before a touch becomes a tap or a scroll.
      // Only keyboard focus selects here; a completed tap uses native click.
      if (button.matches(':focus-visible')) select(button.dataset.profileScene, true);
    });
    on(button, 'click', () => select(button.dataset.profileScene, true));
    on(button, 'keydown', e => {
      cancelHover();
      const direction = ['ArrowRight', 'ArrowDown'].includes(e.key) ? 1 : ['ArrowLeft', 'ArrowUp'].includes(e.key) ? -1 : 0;
      if (direction) { e.preventDefault(); buttons[(i + direction + buttons.length) % buttons.length].focus(); }
      if (e.key === 'Home') { e.preventDefault(); buttons[0].focus(); }
      if (e.key === 'End') { e.preventDefault(); buttons.at(-1).focus(); }
    });
  });
  on(stage, 'pointermove', e => {
    if (e.pointerType === 'touch' || !fine.matches || !animated()) return;
    const r = stage.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, stamp = performance.now();
    const previous = pointer;
    const elapsed = previous ? clamp((stamp - previous.stamp) / 1000, .008, .2) : .02;
    const travel = previous ? Math.hypot(x - previous.tx, y - previous.ty) : 12;
    const vx = previous ? clamp((x - previous.tx) / elapsed, -1400, 1400) : 0;
    const vy = previous ? clamp((y - previous.ty) / elapsed, -1400, 1400) : 0;
    pointer = { x: previous?.x ?? x, y: previous?.y ?? y, tx: x, ty: y, vx, vy, stamp };
    if (time - lastRipple > .18 && travel > 2) { addRipple(x, y, .38 + Math.min(.42, Math.hypot(vx, vy) / 1500), 'hover'); lastRipple = time; }
  });
  on(stage, 'pointerleave', () => { pointer = null; });
  on(stage, 'pointerdown', e => {
    const r = stage.getBoundingClientRect(); addRipple(e.clientX - r.left, e.clientY - r.top, 1.2, e.pointerType === 'touch' ? 'touch' : 'press');
  }, { passive: true });
  on(stage, 'focusin', e => {
    cancelHover();
    const el = e.target.closest('a,button');
    if (!el) return;
    const r = stage.getBoundingClientRect(), b = el.getBoundingClientRect();
    addRipple(b.left + b.width / 2 - r.left, b.top + b.height / 2 - r.top, .9, 'focus');
  });
  on(document, 'visibilitychange', () => { if (document.hidden) { pointer = null; stop(); } else wake(); });
  on(window, 'pagehide', event => {
    pageActive = false; pointer = null; stop();
    if (!event.persisted) destroy();
  });
  on(window, 'pageshow', () => {
    pageActive = true; last = 0;
    transitionState = document.documentElement.dataset.vtState;
    rebuild(); wake();
  });
  on(window, 'siteviewtransitionstatechange', event => {
    transitionState = event.detail?.state;
    if (transitionBusy()) { pointer = null; stop(); } else wake();
  });
  on(window, 'scroll', cancelHover, { passive: true });
  on(window, 'blur', cancelHover);
  on(hover, 'change', cancelHover);
  on(window, 'resize', () => { cancelHover(); rebuild(); });
  const resizeObserver = new ResizeObserver(() => rebuild());
  const devicePixelBox = typeof ResizeObserverEntry !== 'undefined' && 'devicePixelContentBoxSize' in ResizeObserverEntry.prototype;
  resizeObserver.observe(stage, devicePixelBox ? {box: 'device-pixel-content-box'} : {});
  // Closing the motion dialog restores the viewport scrollbar without a
  // window resize. The full-width stage must follow that width change too.
  if (root.dataset.profileBleed === 'true') resizeObserver.observe(document.documentElement);
  const visibilityObserver = new IntersectionObserver(entries => {
    visible = entries[0].isIntersecting;
    if (visible) wake(); else { pointer = null; stop(); }
  }); visibilityObserver.observe(stage);
  function setMotion(enabled) {
    if (disposed) return;
    motion = Boolean(enabled); stop(); morph = 1; ripples = []; pointer = null; interaction?.reset();
    if (renderer) { current.set(targets[selected]); from.set(current); cityMix = selected === 'city' ? 1 : 0; fromCityMix = cityMix; paint(); }
    root.dataset.motion = animated() ? 'on' : 'off'; wake();
  }
  on(reduce, 'change', () => setMotion(motion));
  root.classList.add('kp-ready');
  const tabs = root.querySelector('.kp-tabs');
  if (tabs) tabs.hidden = false;
  root.dataset.motion = animated() ? 'on' : 'off';
  updateContent(); initializeRenderer();
  document.fonts.ready.then(() => { if (!disposed) rebuild(true); });
  const api = {
    setMotion,
    getState: () => ({ scene: selected, engine: renderer?.engine || 'html', motion: animated(), visible, running: Boolean(canRun()), morph, time, renders, fixedSignature, points: capacity, reflections: false, headingMotion: false, html: htmlSurface?.getState() || {renderer: 'dom'}, maxOffset, maxLight }),
    destroy,
  };
  function destroy() {
    if (disposed) return;
    disposed = true; stop(); abort.abort();
    resizeObserver.disconnect(); visibilityObserver.disconnect();
    htmlSurface?.destroy();
    renderer?.destroy(); renderer = null; mountedProfiles.delete(root);
    landscapeTexture.width = 1; landscapeTexture.height = 1;
    root.classList.remove('kp-ready', 'kp-enhanced');
    if (tabs) tabs.hidden = true;
    panels.forEach(panel => { panel.hidden = false; });
    root.dataset.engine = 'html'; root.dataset.motion = 'off';
  }
  mountedProfiles.set(root, api);
  return api;
}
