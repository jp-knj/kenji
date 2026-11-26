import { createProfileRenderer } from './profile-water-renderer.js';
import { createProfileCanvasRenderer } from './profile-canvas-renderer.js';
import { makeLandscape } from './profile-landscape.js';
import { createProfileInteractionField } from './profile-interaction-field.js';

/** Semantic HTML owns content and focus. WebGL enhances the landscape only. */
export function mountProfileLandscape(root, {motion: initialMotion = false} = {}) {
  if (!root) return null;
  let canvas = root.querySelector('.kp-canvas');
  const stage = root.querySelector('.kp-stage');
  const buttons = [...root.querySelectorAll('[data-profile-scene]')];
  const panels = [...root.querySelectorAll('[data-profile-panel]')];
  const labels = root.querySelector('.kp-diagram-labels');
  const status = root.querySelector('[data-profile-status]');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  const abort = new AbortController();
  const on = (el, event, fn, options = {}) => el.addEventListener(event, fn, { ...options, signal: abort.signal });
  const keys = ['letters', 'city', 'language'];
  let selected = keys.includes(root.dataset.initialScene) ? root.dataset.initialScene : 'letters';
  let renderer = null, disposed = false, motion = Boolean(initialMotion), visible = false;
  let suspended = false, transitionState = document.documentElement.dataset.vtState;
  let canvasEvents = new AbortController(), fontsDirty = false;
  let width = 0, height = 0, layoutWidth = 0, layoutLeft = 0, dpr = 1, frame = 0, last = null, lastPaint = null, time = 0;
  let morph = 1, cityMix = selected === 'city' ? 1 : 0, fromCityMix = cityMix;
  let targets = {}, current = new Float32Array(), from = new Float32Array(), points = new Float32Array();
  let kinds = new Uint8Array(), flex = new Float32Array(), sizes = new Float32Array(), seeds = new Float32Array(), capacity = 0;
  let projector, landscape, waterline = 0, textureVersion = 0, masks = [];
  let pointer = null, ripples = [], lastRipple = -100, renders = 0, fixedSignature = 0;
  let interaction = null, maxOffset = 0, maxLight = 0;
  let model = null;
  const landscapeTexture = document.createElement('canvas');
  const rand = i => { const v = Math.sin(i * 127.1 + 78.233) * 43758.5453; return v - Math.floor(v); };
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const smooth = v => v * v * (3 - 2 * v);
  const activePanel = () => panels.find(p => p.dataset.profilePanel === selected);
  const animated = () => motion && !reduce.matches;
  const busy = () => ['entering', 'active', 'leaving'].includes(transitionState);
  const running = () => Boolean(renderer && visible && !document.hidden && !suspended && !busy() && !disposed);
  const touchFocus = new WeakSet();

  function updateContent(announce = false) {
    root.dataset.scene = selected;
    panels.forEach(panel => { panel.hidden = panel.dataset.profilePanel !== selected; });
    buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.profileScene === selected)));
    labels.hidden = selected !== 'language' || !renderer;
    if (announce) status.textContent = activePanel().querySelector('.kp-thought').textContent;
  }

  function refract() {
    const heading = activePanel().querySelector('.kp-heading');
    panels.forEach(panel => panel.querySelector('.kp-heading').classList.remove('kp-refract'));
    if (animated() && running()) { void heading.offsetWidth; heading.classList.add('kp-refract'); }
  }

  function projection() {
    const compact = layoutWidth <= 600;
    const yaw = -.1, pitch = .39, cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const scale = compact ? Math.min(58, layoutWidth / 6.45) : Math.min(86, layoutWidth / 13.8);
    const ox = layoutLeft + layoutWidth * (layoutWidth >= 1100 ? .63 : .51);
    const oy = height * (compact ? .578 : layoutWidth >= 1100 ? .675 : .64);
    return (x, y, z) => {
      const depth = -x * sy + z * cy;
      return [ox + (x * cy + z * sy) * scale, oy - y * cp * scale + depth * sp * scale, depth];
    };
  }

  function transformModel(p) {
    let [x, y, z] = p;
    const kind = p[4];
    if (layoutWidth <= 600) {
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
    const unit = layoutWidth * (layoutWidth >= 1100 ? .57 : .84) / measured;
    const cx = layoutLeft + layoutWidth * (layoutWidth >= 1100 ? .67 : .5), centerY = height * (layoutWidth <= 600 ? .47 : .51);
    for (let x = 0; x < 1200; x += 5) for (let y = 0; y < 360; y += 5) {
      if (pixels[(y * 1200 + x) * 4 + 3] > 100) pool.push([cx + (x - 600) * unit, centerY + (y - 180) * unit, .72 + rand(x + y * 57) * .25]);
    }
    return resample(pool, 2800);
  }

  function languageLayout() {
    return [0, 1, 2].map(i => ({ x: layoutLeft + layoutWidth * (layoutWidth <= 600 ? .24 : [.2, .5, .8][i]), y: height * (layoutWidth <= 600 ? [.36, .48, .6][i] : .51), size: layoutWidth <= 600 ? Math.min(142, layoutWidth * .42) : Math.min(265, layoutWidth * .24) }));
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
      for (let x = 2; x < 240; x += 4) for (let y = 2; y < 200; y += 4) {
        if (pixels[(y * 240 + x) * 4 + 3] > 100) sample.push([l.x + (x - 120) * unit, l.y + (y - 100) * unit, .86 + rand(index * 1000 + x * 37 + y) * .12]);
      }
      for (let i = 0; i < 700; i++) pool.push(sample[Math.min(sample.length - 1, Math.floor(i * sample.length / 700))]);
    });
    return resample(pool, 2100);
  }

  function buildCity() {
    projector = projection();
    landscape = makeLandscape(width, height, projector);
    const world = model.points.filter(p => p[4] !== 2 && p[4] !== 3 && !(p[4] === 4 && p[1] < .13));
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
    waterline = height * (width <= 600 ? .566 : width >= 1100 ? .624 : .595);
    return city;
  }

  function buildTextures() {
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
    masks = [...panel.querySelectorAll('.kp-heading > span'), panel.querySelector('.kp-copy')].map(el => {
      const b = el.getBoundingClientRect(); return { x: b.left - r.left, y: b.top - r.top, width: b.width, height: b.height };
    });
  }

  function rebuild(force = false) {
    if (disposed || suspended || !renderer) return;
    const r = stage.getBoundingClientRect();
    // Foreground projection shares the HTML shell; atmosphere still uses the full stage.
    const nextLayoutWidth = Math.min(r.width, activePanel().getBoundingClientRect().width || r.width);
    if (!r.width || !r.height || (!force && r.width === width && r.height === height && nextLayoutWidth === layoutWidth)) return;
    width = r.width; height = r.height; layoutWidth = nextLayoutWidth; layoutLeft = (width - layoutWidth) / 2;
    dpr = Math.min(2, devicePixelRatio || 1);
    const city = buildCity();
    targets = { city, letters: letterShape(), language: languageShape() };
    current = new Float32Array(targets[selected]); from = new Float32Array(current); points = new Float32Array(capacity * 8);
    interaction = createProfileInteractionField(capacity); pointer = null; ripples = [];
    morph = 1; cityMix = selected === 'city' ? 1 : 0; fromCityMix = cityMix;
    try { renderer.resize(width, height, dpr); buildTextures(); paint(); wake(); } catch (error) { fallback(error); }
  }

  function select(key, announce = false) {
    if (!keys.includes(key) || disposed) return;
    if (key === selected) return;
    from.set(current); fromCityMix = cityMix; selected = key;
    morph = running() && animated() ? 0 : 1;
    updateContent(announce); pointer = null;
    if (renderer && targets[selected]) {
      if (morph === 1) { current.set(targets[selected]); cityMix = selected === 'city' ? 1 : 0; }
      measureText(); addRipple(width * .52, height * .51, .85, 'theme');
      paint(); wake();
    }
    refract();
  }

  function paint(dt = 0) {
    if (!renderer || disposed || !targets[selected]) return;
    const eased = smooth(morph), target = targets[selected];
    cityMix = fromCityMix + ((selected === 'city' ? 1 : 0) - fromCityMix) * eased;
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
      for (const r of masks) {
        const dx = Math.max(r.x - x, 0, x - r.x - r.width), dy = Math.max(r.y - y, 0, y - r.y - r.height);
        const edge = clamp(Math.max(dx, dy) / 22);
        if (edge < 1) alpha *= .16 + .84 * smooth(edge);
      }
      const radius = selected === 'city' ? (width <= 600 ? 1.05 : 1.18) : (width <= 600 ? 1.05 : 1.5);
      points[out] = x; points[out + 1] = y; points[out + 2] = depth; points[out + 3] = alpha;
      points[out + 4] = radius * sizes[i] * (1 + light * .34); points[out + 5] = kind; points[out + 6] = selected === 'city' ? flex[i] : 1; points[out + 7] = seeds[i];
      if (selected === 'city' && morph === 1 && (kind === 0 || kind === 4)) fixedSignature = (Math.imul(fixedSignature, 31) + Math.round(x * 100) * 31 + Math.round(y * 100)) | 0;
    }
    try {
      renderer.render({ time, reducedMotion: !animated(), scene: keys.indexOf(selected), cityMix, morph, points, count: capacity, ripples: ripples.map(r => ({ ...r, age: time - r.t })), waterline, landscapeTexture, textureVersion });
      renders++;
      root.dataset.engine = renderer.engine; root.dataset.morph = morph.toFixed(2); root.dataset.renderTime = time.toFixed(3);
      root.dataset.renderCount = String(renders); root.dataset.fixedGeometry = String(fixedSignature); root.dataset.ripples = String(ripples.length); root.dataset.points = String(capacity);
      root.dataset.reflections = 'none'; root.dataset.interactionOffset = maxOffset.toFixed(2); root.dataset.interactionLight = maxLight.toFixed(3);
    } catch (error) { fallback(error); }
  }

  function tick(stamp) {
    frame = 0;
    if (!running() || !animated()) { last = lastPaint = null; root.dataset.rendering = 'false'; return; }
    if (last === null) last = lastPaint = stamp;
    const delta = stamp - last;
    if (delta + .01 >= 1000 / 30) {
      const dt = Math.min((stamp - lastPaint) / 1000, .08);
      const remainder = delta % (1000 / 30);
      last = stamp - (remainder > 1000 / 30 - .01 ? 0 : remainder); lastPaint = stamp; time += dt; morph = Math.min(1, morph + dt / 2);
      ripples = ripples.filter(r => time - r.t < 4.2); paint(dt);
    }
    if (renderer) frame = requestAnimationFrame(tick);
  }
  function wake() {
    const shouldRun = running() && animated();
    root.dataset.rendering = String(shouldRun);
    panels.forEach(panel => { panel.querySelector('.kp-heading').style.animationPlayState = shouldRun ? 'running' : 'paused'; });
    if (!frame && shouldRun) frame = requestAnimationFrame(tick);
  }
  function stop() {
    if (frame) cancelAnimationFrame(frame); frame = 0; last = lastPaint = null; root.dataset.rendering = 'false';
    panels.forEach(panel => { panel.querySelector('.kp-heading').style.animationPlayState = 'paused'; });
  }
  function addRipple(x, y, strength = 1, source = 'pointer') {
    if (!animated() || !running()) return;
    ripples.push({ x: clamp(x, 0, width), y: clamp(y, 0, height), t: time, strength: clamp(strength, .1, 1.6) }); if (ripples.length > 6) ripples.shift();
    root.dataset.lastInput = source; wake();
  }
  function fallback(error) {
    if (disposed) return;
    stop();
    canvasEvents.abort();
    const failedEngine = renderer?.engine;
    renderer?.destroy(); renderer = null;
    if (failedEngine !== 'canvas2d') {
      try {
        // A canvas cannot change context types after WebGL claims it. Replace
        // only this decorative node; HTML content and focused controls survive.
        const replacement = canvas.cloneNode(false);
        canvas.replaceWith(replacement); canvas = replacement;
        bindCanvasEvents();
        renderer = createProfileCanvasRenderer(canvas);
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
    root.classList.remove('kp-enhanced'); labels.hidden = true;
    root.dataset.engine = 'html'; root.dataset.renderError = error?.message || 'WebGL is unavailable';
    // Keep the selected real HTML panel and the focused control intact.
    updateContent();
  }
  function initializeRenderer() {
    if (disposed || renderer) return;
    try {
      model ||= JSON.parse(root.querySelector('[data-profile-model]').textContent);
      renderer = createProfileRenderer(canvas);
      root.classList.add('kp-enhanced'); delete root.dataset.renderError;
      updateContent(); rebuild(true);
    } catch (error) { fallback(error); }
  }

  buttons.forEach((button, i) => {
    on(button, 'pointerenter', e => { if (fine.matches && e.pointerType !== 'touch') select(button.dataset.profileScene); });
    on(button, 'pointerdown', e => { if (e.pointerType === 'touch' || e.pointerType === 'pen') touchFocus.add(button); });
    on(button, 'blur', () => touchFocus.delete(button));
    on(button, 'focus', () => { if (touchFocus.has(button)) return; select(button.dataset.profileScene, true); addRipple(width * .52, height * .48, 1, 'focus'); });
    on(button, 'click', () => { touchFocus.delete(button); select(button.dataset.profileScene, true); });
    on(button, 'keydown', e => {
      const direction = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (direction) { e.preventDefault(); buttons[(i + direction + buttons.length) % buttons.length].focus(); }
      if (e.key === 'Home') { e.preventDefault(); buttons[0].focus(); }
      if (e.key === 'End') { e.preventDefault(); buttons.at(-1).focus(); }
    });
  });
  on(stage, 'pointermove', e => {
    if (e.pointerType === 'touch' || !fine.matches || !animated() || !running()) return;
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
  on(stage, 'pointercancel', () => { pointer = null; });
  on(stage, 'pointerdown', e => {
    const r = stage.getBoundingClientRect(); addRipple(e.clientX - r.left, e.clientY - r.top, 1.2, e.pointerType === 'touch' ? 'touch' : 'press');
  }, { passive: true });
  on(stage, 'focusin', e => {
    const el = e.target.closest('a,button');
    if (!el) return;
    const r = stage.getBoundingClientRect(), b = el.getBoundingClientRect();
    addRipple(b.left + b.width / 2 - r.left, b.top + b.height / 2 - r.top, .9, 'focus');
  });
  function bindCanvasEvents() {
    canvasEvents.abort(); canvasEvents = new AbortController();
    const lost = e => { e.preventDefault(); fallback(new Error('Profile context was lost')); };
    canvas.addEventListener('webglcontextlost', lost, {signal: canvasEvents.signal});
    canvas.addEventListener('contextlost', lost, {signal: canvasEvents.signal});
  }
  bindCanvasEvents();
  const reconcile = () => { pointer = null; stop(); wake(); };
  on(document, 'visibilitychange', reconcile);
  on(window, 'siteviewtransitionstatechange', e => {
    transitionState = e.detail?.state ?? document.documentElement.dataset.vtState; reconcile();
  });
  on(window, 'pagehide', e => { if (!e.persisted) { destroy(); return; } suspended = true; reconcile(); });
  on(window, 'pageshow', e => {
    if (!e.persisted || disposed) return;
    suspended = false; transitionState = document.documentElement.dataset.vtState;
    const r = stage.getBoundingClientRect();
    visible = r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
    rebuild(fontsDirty); fontsDirty = false; reconcile();
  });
  const resizeObserver = new ResizeObserver(() => rebuild()); resizeObserver.observe(stage);
  panels.forEach(panel => resizeObserver.observe(panel));
  const visibilityObserver = new IntersectionObserver(entries => {
    if (disposed) return;
    visible = entries[0].isIntersecting;
    if (visible) wake(); else { pointer = null; stop(); }
  }); visibilityObserver.observe(stage);
  const visibleHeadings = new WeakSet();
  const headingObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting && !visibleHeadings.has(entry.target)) { visibleHeadings.add(entry.target); if (entry.target.closest('[data-profile-panel]').dataset.profilePanel === selected) refract(); }
      else if (!entry.isIntersecting) visibleHeadings.delete(entry.target);
    }
  });
  panels.forEach(panel => {
    const heading = panel.querySelector('.kp-heading'); headingObserver.observe(heading);
    on(heading, 'animationend', () => { if (renderer && !panel.hidden) { measureText(); paint(); } });
  });
  function setMotion(enabled, force = false) {
    if (disposed || (!force && motion === Boolean(enabled))) return;
    motion = Boolean(enabled); stop(); morph = 1; ripples = []; pointer = null; interaction?.reset();
    if (renderer && targets[selected]) { current.set(targets[selected]); from.set(current); cityMix = selected === 'city' ? 1 : 0; fromCityMix = cityMix; paint(); }
    if (!animated()) panels.forEach(panel => panel.querySelector('.kp-heading').classList.remove('kp-refract'));
    root.dataset.motion = animated() ? 'on' : 'off'; wake();
  }
  on(reduce, 'change', () => setMotion(motion, true));
  root.classList.add('kp-ready'); root.querySelector('.kp-tabs').hidden = false;
  updateContent(); initializeRenderer();
  root.dataset.motion = animated() ? 'on' : 'off';
  document.fonts.ready.then(() => { if (disposed) return; if (suspended) fontsDirty = true; else rebuild(true); });
  function destroy() {
    if (disposed) return;
    disposed = true; stop(); abort.abort(); canvasEvents.abort();
    resizeObserver.disconnect(); visibilityObserver.disconnect(); headingObserver.disconnect();
    renderer?.destroy(); renderer = null; interaction?.reset(); pointer = null; ripples = [];
    root.classList.remove('kp-ready', 'kp-enhanced');
    root.querySelector('.kp-tabs').hidden = true; labels.hidden = true;
    panels.forEach(panel => { panel.hidden = false; panel.querySelector('.kp-heading').classList.remove('kp-refract'); });
    status.textContent = '';
  }
  return {
    setMotion,
    getState: () => ({ selected, scene: selected, engine: renderer?.engine || 'html', motion: animated(),
      running: running() && animated(), destroyed: disposed, visible, morph, time, renders, fixedSignature,
      points: capacity, reflections: false, maxOffset, maxLight, ripples: ripples.length }),
    destroy,
  };
}
