import { createClothField } from './material-cloth-field.js';

const response = .25;
const styleProperties = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'font-family', 'font-size', 'font-weight', 'font-style', 'letter-spacing', 'text-anchor', 'dominant-baseline'];

/** Bake scoped styles into a self-contained SVG; text uses the page's loaded fonts. */
function snapshotArtwork(svg, width, height) {
  const copy = svg.cloneNode(true);
  const originals = [svg, ...svg.querySelectorAll('*')];
  const copies = [copy, ...copy.querySelectorAll('*')];
  const labels = [];
  originals.forEach((element, index) => {
    const clone = copies[index], style = getComputedStyle(element);
    for (const property of styleProperties) {
      const value = style.getPropertyValue(property).replace(/url\(["']?[^#)]*#([^"')]+)["']?\)/g, 'url(#$1)');
      clone.style.setProperty(property, value);
    }
    if (element.tagName.toLowerCase() === 'text') {
      labels.push({ text: element.textContent, x: Number(element.getAttribute('x')), y: Number(element.getAttribute('y')),
        fill: style.fill, font: `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`,
        anchor: style.textAnchor, baseline: style.dominantBaseline, spacing: style.letterSpacing });
      clone.remove();
    }
  });
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  copy.setAttribute('width', String(width)); copy.setAttribute('height', String(height));
  return { xml: new XMLSerializer().serializeToString(copy), labels, box: svg.viewBox.baseVal };
}

/** Map one source triangle onto its displaced triangle, with a tiny overlap at seams. */
function paintTriangle(context, source, a, b, c) {
  const denominator = (b.sx - a.sx) * (c.sy - a.sy) - (c.sx - a.sx) * (b.sy - a.sy);
  if (!denominator) return;
  const m11 = ((b.x - a.x) * (c.sy - a.sy) - (c.x - a.x) * (b.sy - a.sy)) / denominator;
  const m12 = ((b.y - a.y) * (c.sy - a.sy) - (c.y - a.y) * (b.sy - a.sy)) / denominator;
  const m21 = ((c.x - a.x) * (b.sx - a.sx) - (b.x - a.x) * (c.sx - a.sx)) / denominator;
  const m22 = ((c.y - a.y) * (b.sx - a.sx) - (b.y - a.y) * (c.sx - a.sx)) / denominator;
  const center = { x: (a.x + b.x + c.x) / 3, y: (a.y + b.y + c.y) / 3 };
  const expanded = [a, b, c].map(point => {
    const length = Math.hypot(point.x - center.x, point.y - center.y) || 1;
    return { x: point.x + (point.x - center.x) / length * .4, y: point.y + (point.y - center.y) / length * .4 };
  });
  context.save();
  context.beginPath(); context.moveTo(expanded[0].x, expanded[0].y);
  context.lineTo(expanded[1].x, expanded[1].y); context.lineTo(expanded[2].x, expanded[2].y);
  context.closePath(); context.clip();
  context.setTransform(m11, m12, m21, m22, a.x - m11 * a.sx - m21 * a.sy, a.y - m12 * a.sx - m22 * a.sy);
  context.drawImage(source, 0, 0); context.restore();
}

/** The complete raster (colors, dots, and labels) follows one deformation mesh. */
export function paintWorkCloth(context, source, field, width, height) {
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, width, height);
  context.drawImage(source, 0, 0);
  const aspect = width / height;
  const columns = Math.max(8, Math.round(16 * Math.min(1, aspect)));
  const rows = Math.max(8, Math.round(16 / Math.max(1, aspect)));
  const points = [];
  for (let row = 0; row <= rows; row++) {
    for (let column = 0; column <= columns; column++) {
      const u = column / columns, v = row / rows, displacement = field.sample(u, v);
      // Keep the outer edge fixed even when a custom field is provided.
      const gain = column && row && column < columns && row < rows ? response : 0;
      const sx = u * width, sy = v * height;
      points.push({ sx, sy, x: sx + displacement.x * width * gain, y: sy + displacement.y * height * gain });
    }
  }
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const index = row * (columns + 1) + column;
      const a = points[index], b = points[index + 1], c = points[index + columns + 1], d = points[index + columns + 2];
      paintTriangle(context, source, a, b, c); paintTriangle(context, source, b, d, c);
    }
  }
}

/** Enhances one [data-work-visual]; the original SVG remains the static fallback. */
export function mountWorkCloth(root, { motion = true } = {}) {
  const host = root?.querySelector('.work-art'), svg = host?.querySelector('svg');
  if (!root || !host || !svg) return null;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  const link = root.closest('[data-work-link]');
  const canvas = document.createElement('canvas');
  canvas.className = 'work-cloth'; canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', display: 'none' });
  let context;
  try { context = canvas.getContext('2d', { alpha: false }); } catch { return null; }
  if (!context) return null;
  host.append(canvas);

  const cleanups = [], originalVisibility = svg.style.visibility;
  let enabled = Boolean(motion), destroyed = false, failed = false, activePage = true;
  let frame = 0, lastTime = null, generation = 0, loading = false, bitmap = null, objectURL = null, observer;
  let field = createClothField(1), visible = true;
  const pointer = { x: .5, y: .5, strength: 0 };
  const allowed = () => enabled && !reduced.matches && fine.matches && !document.hidden && activePage && visible && !destroyed && !failed;
  function listen(target, type, handler, options) {
    if (!target) return;
    target.addEventListener(type, handler, options);
    cleanups.push(() => target.removeEventListener(type, handler, options));
  }
  function fallback() {
    canvas.style.display = 'none'; svg.style.visibility = originalVisibility;
    delete root.dataset.clothReady;
  }
  function revoke() { if (objectURL) URL.revokeObjectURL(objectURL); objectURL = null; }
  function stop() { cancelAnimationFrame(frame); frame = 0; lastTime = null; pointer.strength = 0; field.resetPointer(); }
  function fail() { failed = true; loading = false; generation++; stop(); revoke(); fallback(); }
  function isVisible() {
    const bounds = root.getBoundingClientRect();
    return bounds.width > 0 && bounds.height > 0 && bounds.bottom > 0 && bounds.top < innerHeight;
  }
  function draw() {
    if (!bitmap || !allowed()) return;
    try {
      paintWorkCloth(context, bitmap, field, canvas.width, canvas.height);
      canvas.style.display = 'block'; svg.style.visibility = 'hidden'; root.dataset.clothReady = 'true';
    } catch { fail(); }
  }
  function schedule() {
    if (allowed() && bitmap && !frame && (pointer.strength > .002 || !field.isSettled())) frame = requestAnimationFrame(tick);
  }
  function tick(now) {
    frame = 0;
    if (!allowed()) { lastTime = null; return; }
    if (lastTime !== null && now - lastTime < 1000 / 30) { schedule(); return; }
    const dt = lastTime === null ? 1 / 30 : Math.min(.05, (now - lastTime) / 1000);
    lastTime = now;
    pointer.strength *= Math.exp(-2.8 * dt);
    if (pointer.strength < .002) pointer.strength = 0;
    field.step(dt, now / 1000, pointer);
    draw(); schedule();
    if (!frame) lastTime = null;
  }
  async function rasterize() {
    if (!allowed() || bitmap || loading) return;
    loading = true;
    const current = ++generation;
    try {
      await document.fonts?.ready;
      if (destroyed || current !== generation) return;
      if (!allowed()) { loading = false; return; }
      const bounds = root.getBoundingClientRect();
      const dpr = Math.min(devicePixelRatio || 1, 1.4, Math.sqrt(650000 / (bounds.width * bounds.height)));
      const width = Math.max(1, Math.round(bounds.width * dpr)), height = Math.max(1, Math.round(bounds.height * dpr));
      const artwork = snapshotArtwork(svg, width, height);
      const image = new Image();
      objectURL = URL.createObjectURL(new Blob([artwork.xml], { type: 'image/svg+xml' }));
      image.onload = () => {
        if (destroyed || current !== generation) return;
        revoke(); loading = false;
        try {
          const source = document.createElement('canvas'); source.width = width; source.height = height;
          const sourceContext = source.getContext('2d');
          if (!sourceContext) { fail(); return; }
          sourceContext.drawImage(image, 0, 0, width, height);
          const scale = Math.max(width / artwork.box.width, height / artwork.box.height);
          sourceContext.save();
          sourceContext.translate((width - artwork.box.width * scale) / 2, (height - artwork.box.height * scale) / 2);
          sourceContext.scale(scale, scale);
          for (const label of artwork.labels) {
            sourceContext.fillStyle = label.fill; sourceContext.font = label.font;
            sourceContext.textAlign = label.anchor === 'middle' ? 'center' : label.anchor === 'end' ? 'right' : 'left';
            sourceContext.textBaseline = ['central', 'middle'].includes(label.baseline) ? 'middle' : 'alphabetic';
            if ('letterSpacing' in sourceContext) sourceContext.letterSpacing = label.spacing === 'normal' ? '0px' : label.spacing;
            sourceContext.fillText(label.text, label.x, label.y);
          }
          sourceContext.restore();
          bitmap = source; canvas.width = width; canvas.height = height; field = createClothField(width / height);
          draw(); schedule();
        } catch { fail(); }
      };
      image.onerror = () => { if (current === generation && !destroyed) fail(); };
      image.src = objectURL;
    } catch { fail(); }
  }
  function move(event) {
    if (event.pointerType === 'touch' || !allowed()) return;
    const bounds = root.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width, y = (event.clientY - bounds.top) / bounds.height;
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > 1 || y > 1) return;
    pointer.x = x; pointer.y = y; pointer.strength = .65;
    rasterize(); schedule();
  }
  function release() { pointer.strength = 0; field.resetPointer(); schedule(); }
  function reset() { stop(); field.reset(); fallback(); }
  function syncMotion() { if (!allowed()) reset(); }
  function setMotion(value) { enabled = Boolean(value); syncMotion(); }
  function destroy() {
    if (destroyed) return;
    destroyed = true; generation++; stop(); observer?.disconnect(); revoke(); fallback(); canvas.remove();
    cleanups.forEach(cleanup => cleanup()); bitmap = null;
  }
  listen(root, 'pointerenter', move); listen(root, 'pointermove', move, { passive: true });
  listen(root, 'pointerleave', release); listen(root, 'pointercancel', release);
  listen(link, 'focusin', () => {
    if (!allowed()) return;
    pointer.x = .5; pointer.y = .55; pointer.strength = .12; rasterize(); schedule();
  });
  listen(link, 'focusout', release);
  listen(reduced, 'change', syncMotion); listen(fine, 'change', syncMotion);
  listen(window, 'blur', reset);
  listen(window, 'scroll', () => { visible = isVisible(); release(); if (!visible) stop(); }, { passive: true });
  listen(window, 'resize', () => { generation++; loading = false; revoke(); bitmap = null; reset(); visible = isVisible(); }, { passive: true });
  listen(document, 'visibilitychange', () => { if (document.hidden) stop(); else { visible = isVisible(); schedule(); } });
  listen(window, 'pagehide', event => { activePage = false; if (event.persisted) stop(); else destroy(); });
  listen(window, 'pageshow', event => { if (event.persisted) { activePage = true; visible = isVisible(); syncMotion(); schedule(); } });
  visible = isVisible();
  if (typeof IntersectionObserver === 'function') {
    try {
      observer = new IntersectionObserver(entries => {
        visible = entries.some(entry => entry.isIntersecting);
        if (visible) schedule(); else stop();
      });
      observer.observe(root);
    } catch { observer = null; }
  }
  return { destroy, setMotion };
}
