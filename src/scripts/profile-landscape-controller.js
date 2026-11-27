import { createProfileRenderer } from './profile-water-renderer.js';
import { createProfileCanvasRenderer } from './profile-canvas-renderer.js';
import { makeLandscape } from './profile-landscape.js';
import { createProfileInteractionField } from './profile-interaction-field.js';
import { createProfileHTMLSurface } from './profile-html-surface.js';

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
  let targets = {}, current = new Float32Array(), from = new Float32Array(), points = new Float32Array();
  let kinds = new Uint8Array(), flex = new Float32Array(), sizes = new Float32Array(), seeds = new Float32Array(), capacity = 0;
  let objectBox = null;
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
  const objectHeightScale = 1.2;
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

  function cityViewport() {
    if (!objectBox || contentWidth <= 600) return objectBox;
    // Give Hangzhou its own right-hand panorama, lower than the broad hello
    // and diagrams. Keep the pagoda clear of the copy and the first heading.
    return {x: (width - contentWidth) / 2 + contentWidth * .42,
      y: objectBox.y + objectBox.height * .27,
      width: contentWidth * .62, height: objectBox.height * .73};
  }

  function projection() {
    const compact = contentWidth <= 600;
    const box = cityViewport();
    const yaw = -.1, pitch = .39, cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const scale = box
      ? Math.min(compact ? 58 : 86, box.width / (compact ? 7 : 13.8), box.height / (8 * objectHeightScale))
      : compact ? Math.min(58, contentWidth / 6.45) : Math.min(86, contentWidth / 13.8);
    const ox = box ? box.x + box.width * (compact ? .46 : .5) : width * (contentWidth >= 1100 ? .63 : .51);
    const oy = box ? box.y + box.height * (compact ? .82 : .85) : height * (compact ? .63 : contentWidth >= 1100 ? .675 : .64);
    return (x, y, z) => {
      const depth = -x * sy + z * cy;
      return [ox + (x * cy + z * sy) * scale, oy - y * cp * scale * objectHeightScale + depth * sp * scale, depth];
    };
  }

  function transformModel(p) {
    let [x, y, z] = p;
    const kind = p[4];
    if (contentWidth <= 600) {
      const tower = kind === 0;
      const willow = kind === 1 || (kind === 4 && x < -1.1 && Math.abs(y) > .13);
      const tree = kind === 5 || (kind === 4 && x > 3.2 && Math.abs(y) > .13);
      if (tower) { x = .72 + (x - 1.55) * .84; y *= .84; z = -2.1 + (z + 2.5) * .84; }
      else if (willow) { x = -1.68 + (x + 3.55) * .62; y *= .62; z = -.8 + (z + 1.1) * .62; }
      else if (tree) { x = 2.35 + (x - 4.7) * .55; y *= .55; z = -.5 + (z + .45) * .55; }
      else { x *= .49; z *= .68; }
    }
    return projector(x, y, z);
  }

  function resample(pool, amount) {
    const result = new Float32Array(capacity * 4);
    if (!pool.length) return result;
    for (let i = 0; i < capacity; i++) {
      const p = pool[Math.min(pool.length - 1, Math.floor((i % amount) * pool.length / amount))];
      result.set([p[0], p[1], i < amount ? p[2] : 0, p[3] || 0], i * 4);
    }
    return result;
  }

  function letterShape() {
    const mask = document.createElement('canvas'); mask.width = 1200; mask.height = 360;
    const c = mask.getContext('2d');
    if (!c) return resample([], 2800);
    c.fillStyle = '#000'; c.font = '700 310px Syne, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const measured = c.measureText('hello.').width;
    c.fillText('hello.', 600, 170);
    const pixels = c.getImageData(0, 0, 1200, 360).data, pool = [];
    const unit = (objectBox?.width || contentWidth) * .94 / measured;
    const unitY = Math.min(unit * objectHeightScale, (objectBox?.height || height) * .8 / mask.height);
    const cx = objectBox ? objectBox.x + objectBox.width * .5 : (width - contentWidth) / 2 + contentWidth * .5;
    const centerY = objectBox ? objectBox.y + objectBox.height * .45 : height * .5;
    for (let x = 0; x < 1200; x += 5) for (let y = 0; y < 360; y += 5) {
      if (pixels[(y * 1200 + x) * 4 + 3] > 100) pool.push([cx + (x - 600) * unit, centerY + (y - 180) * unitY, .72 + rand(x + y * 57) * .25]);
    }
    return resample(pool, 2800);
  }

  function languageLayout() {
    const compact = contentWidth <= 600;
    if (objectBox) return [0, 1, 2].map(i => ({
      x: objectBox.x + objectBox.width * (compact ? .24 : [.33, .6, .87][i]),
      y: objectBox.y + objectBox.height * (compact ? [.17, .5, .83][i] : .44),
      size: Math.min(compact ? 142 : 265, objectBox.width * (compact ? .42 : .29)),
    }));
    return [0, 1, 2].map(i => ({ x: (width - contentWidth) / 2 + contentWidth * (compact ? .24 : [.2, .5, .8][i]), y: height * (compact ? [.44, .54, .64][i] : .51), size: compact ? Math.min(142, contentWidth * .42) : Math.min(265, contentWidth * .24) }));
  }

  function languageShape() {
    const pool = [], layouts = languageLayout();
    const mask = document.createElement('canvas'); mask.width = 240; mask.height = 200;
    const c = mask.getContext('2d');
    if (!c) return resample([], 2100);
    const bubble = (x, y, w, h, right) => {
      const r = 13, tail = right ? x + w - 33 : x + 33;
      c.beginPath(); c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
      c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      c.lineTo(tail + 10, y + h); c.lineTo(tail + (right ? 16 : -16), y + h + 18); c.lineTo(tail - 10, y + h);
      c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r); c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath(); c.stroke();
      for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(x + w * .5 + (i - 1) * 19, y + h * .48, 5, 0, Math.PI * 2); c.fill(); }
    };
    const draws = [
      () => { c.lineWidth = 7; c.strokeRect(28, 34, 184, 132); c.beginPath(); c.arc(87, 93, 29, 0, Math.PI * 2); c.fill(); c.fillRect(139, 70, 47, 61); c.fillRect(58, 143, 70, 7); },
      () => { c.font = '500 156px ui-monospace, monospace'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('</>', 120, 105, 216); },
      () => { c.lineWidth = 7; c.lineJoin = 'round'; bubble(22, 25, 124, 78, true); c.clearRect(89, 85, 140, 114); bubble(96, 92, 122, 76, false); },
    ];
    draws.forEach((draw, index) => {
      c.clearRect(0, 0, 240, 200); c.fillStyle = '#000'; c.strokeStyle = '#000'; draw();
      const pixels = c.getImageData(0, 0, 240, 200).data, sample = [], l = layouts[index], unit = l.size / 240;
      // Keep the taller compact diagrams within their own third of the field.
      const unitY = Math.min(unit * objectHeightScale, (objectBox?.height || height) * (contentWidth <= 600 ? .3 : .8) / mask.height);
      for (let x = 2; x < 240; x += 4) for (let y = 2; y < 200; y += 4) {
        if (pixels[(y * 240 + x) * 4 + 3] > 100) sample.push([l.x + (x - 120) * unit, l.y + (y - 100) * unitY, .86 + rand(index * 1000 + x * 37 + y) * .12]);
      }
      for (let i = 0; i < 700; i++) pool.push(sample[Math.min(sample.length - 1, Math.floor(i * sample.length / 700))]);
    });
    return resample(pool, 2100);
  }

  function buildCity() {
    projector = projection();
    landscape = makeLandscape(width, height, projector, {compact: contentWidth <= 600});
    const world = model.points;
    const additional = landscape.additionalPoints || [];
    capacity = world.length + additional.length;
    kinds = new Uint8Array(capacity); flex = new Float32Array(capacity);
    sizes = new Float32Array(capacity); seeds = new Float32Array(capacity);
    for (let i = 0; i < capacity; i++) { sizes[i] = .87 + rand(i) * .3; seeds[i] = rand(i + 41); }
    const city = new Float32Array(capacity * 4);
    [...world, ...additional].forEach((p, i) => {
      const v = i < world.length ? transformModel(p) : projector(p[0], p[1], p[2]);
      city.set([v[0], v[1], p[3], v[2]], i * 4); kinds[i] = p[4]; flex[i] = p[5];
    });
    const box = cityViewport();
    waterline = box ? box.y + box.height * (contentWidth <= 600 ? .8 : .83) : height * (contentWidth <= 600 ? .62 : contentWidth >= 1100 ? .624 : .595);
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
    targets = { city, letters: letterShape(), language: languageShape() };
    current = new Float32Array(targets[selected]); from = new Float32Array(current); points = new Float32Array(capacity * 8);
    interaction = createProfileInteractionField(capacity); pointer = null; ripples = [];
    morph = 1; cityMix = selected === 'city' ? 1 : 0; fromCityMix = cityMix;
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
    from.set(current); fromCityMix = cityMix; selected = key;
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
    const eased = smooth(morph), target = targets[selected];
    cityMix = fromCityMix + ((selected === 'city' ? 1 : 0) - fromCityMix) * eased;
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
      renderer.render({ time, reducedMotion: !animated(), scene: keys.indexOf(selected), cityMix, morph, points, count: capacity, ripples: ripples.map(r => ({ ...r, age: time - r.t })), waterline, landscapeTexture, textureVersion });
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
      const dt = Math.min(delta / 1000, .08); last = stamp; time += dt; morph = Math.min(1, morph + dt / 2);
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
      }, 150);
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
