/** Native DOM snapshots. Original elements continue to own input and semantics. */
export function supportsHTMLCanvas() {
  return typeof HTMLCanvasElement !== 'undefined'
    && 'content' in HTMLCanvasElement.prototype
    && typeof CanvasRenderingContext2D !== 'undefined'
    && typeof CanvasRenderingContext2D.prototype.drawElementImage === 'function'
    && typeof HTMLCanvasElement.prototype.requestPaint === 'function';
}

let serial = 0;
const generated = '[data-html-canvas-texture], [data-logo-hover-canvas], .shared-print-layer, [data-journal-ink-transition]';

/** A finite capture, not an animation loop. Destroy also resolves pending readiness. */
export function createHTMLCanvasTexture(source, bounds, scale, onReady = () => {}, options = {}) {
  if (!supportsHTMLCanvas() || !(bounds.width > 0 && bounds.height > 0)) return null;
  let canvas, context, timer, done = false, succeeded = false, assetsReady = false, resolve;
  const ready = new Promise(r => { resolve = r; });
  function clean() {
    clearTimeout(timer);
    canvas?.removeEventListener('paint', paint);
    document.removeEventListener('visibilitychange', visibility);
    window.removeEventListener('pagehide', cancel);
    canvas?.remove();
  }
  function finish(success) {
    if (done) return;
    done = true; succeeded = success;
    clean();
    // Release the cloned DOM, but retain the completed canvas bitmap for upload.
    canvas?.replaceChildren();
    resolve(success);
    if (success) onReady();
  }
  function cancel() { finish(false); }
  function visibility() { if (document.hidden) cancel(); }
  function paint() {
    if (done || document.hidden) { cancel(); return; }
    if (!assetsReady) return;
    try {
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.setTransform(scale, 0, 0, scale, 0, 0);
      context.drawElementImage(canvas.firstElementChild, 0, 0, bounds.width, bounds.height);
      finish(true);
    } catch { cancel(); }
  }
  const handle = { ready, get image() { return succeeded ? canvas : null; },
    destroy() { cancel(); succeeded = false; if (canvas) canvas.width = canvas.height = 1; } };
  function capture() {
    if (done || document.hidden) { cancel(); return; }
    canvas = document.createElement('canvas');
    context = canvas.getContext('2d');
    if (!context) { cancel(); return; }
    canvas.setAttribute('content', 'drawable');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.dataset.htmlCanvasTexture = '';
    canvas.inert = true;
    canvas.width = Math.max(1, Math.ceil(bounds.width * scale));
    canvas.height = Math.max(1, Math.ceil(bounds.height * scale));
    canvas.style.cssText = `position:fixed;left:0;top:0;width:${bounds.width}px;height:${bounds.height}px;opacity:0;pointer-events:none;z-index:-1;`;
    const wrapper = document.createElement('div');
    wrapper.setAttribute('drawable', '');
    wrapper.style.cssText = `position:relative;width:${bounds.width}px;height:${bounds.height}px;overflow:hidden;background:transparent;`;
    // Clone in an inert document: a detached <img> copied out of <picture>
    // otherwise starts fetching its fallback before currentSrc can be pinned.
    const staging = document.createElement('template');
    const copy = staging.content.ownerDocument.importNode(source, true);
    const sourceStyle = getComputedStyle(source);
    const originals = [source, ...source.querySelectorAll('*')];
    const copies = [copy, ...copy.querySelectorAll('*')];
    const ids = new Map();
    const prefix = `html-raster-${++serial}-`;
    originals.forEach((node, i) => {
      const target = copies[i], computed = getComputedStyle(node);
      for (const property of computed) target.style.setProperty(property, computed.getPropertyValue(property));
      if (node.id) { ids.set(node.id, prefix + node.id); target.id = prefix + node.id; }
      target.removeAttribute('name');
      target.removeAttribute('drawable');
      target.style.animation = 'none'; target.style.transition = 'none';
      // An unselected Works frame hides its entire subtree through inheritance.
      // Capture the artwork's visible state, including every SVG descendant.
      if (sourceStyle.visibility === 'hidden') target.style.visibility = 'visible';
      if (node.localName === 'img') {
        // Pin the selected responsive image before removing srcset. Otherwise
        // the detached clone briefly requests its full-size fallback as well.
        target.src = (node === source && options.imageURL) || node.currentSrc || node.src;
        target.removeAttribute('srcset'); target.removeAttribute('sizes');
        target.loading = 'eager';
      }
    });
    for (const target of copies) for (const attr of [...target.attributes]) {
      let value = attr.value;
      for (const [id, next] of ids) {
        if (value === `#${id}`) value = `#${next}`;
        value = value.replace(/url\(["']?([^)]*?)["']?\)/g, (match, url) =>
          url.replace(/["']$/, '').split('#')[1] === id ? `url(#${next})` : match);
      }
      if (value !== attr.value) target.setAttribute(attr.name, value);
    }
    copy.querySelectorAll(generated).forEach(node => node.remove());
    // Freeze the selected image, including captures of a whole picture wrapper.
    copy.querySelectorAll('picture > source').forEach(node => node.remove());
    if (copy.localName === 'picture') copy.querySelectorAll('source').forEach(node => node.remove());
    const rect = options.fill ? bounds : source.getBoundingClientRect();
    Object.assign(copy.style, {
      position:'absolute', left:`${options.fill ? 0 : rect.left - bounds.left}px`, top:`${options.fill ? 0 : rect.top - bounds.top}px`,
      width:`${rect.width}px`, height:`${rect.height}px`, margin:'0', transform:'none', translate:'none', rotate:'none', scale:'none',
      opacity:'1', visibility:'visible', display:getComputedStyle(source).display === 'none' ? 'block' : getComputedStyle(source).display,
    });
    if (options.stripFilter) copy.style.filter = 'none';
    if (options.fit) copy.style.objectFit = options.fit;
    if (options.position) copy.style.objectPosition = options.position;
    wrapper.append(copy); canvas.append(wrapper);
    canvas.addEventListener('paint', paint);
    document.body.append(canvas);
    // Fonts and images must be ready before the first paint, including raw print sources.
    const images = [...copy.querySelectorAll('img')];
    if (copy.localName === 'img') images.push(copy);
    Promise.all([document.fonts?.ready, ...images.map(img => img.decode())]).then(() => {
      assetsReady = true;
      if (!done) canvas.requestPaint();
    }).catch(cancel);
  }
  if (document.hidden) { cancel(); return handle; }
  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('pagehide', cancel);
  timer = setTimeout(cancel, 1000);
  try {
    const images = [...source.querySelectorAll('img')];
    if (source.localName === 'img') images.push(source);
    // currentSrc can be empty while a picture's selected image is loading.
    // Resolve that selection before constructing a clone with its own requests.
    const pending = images.filter(image => !image.complete || !image.naturalWidth || !image.currentSrc);
    if (pending.length) Promise.all(pending.map(image => image.decode())).then(capture).catch(cancel);
    else capture();
  } catch { cancel(); }
  return handle;
}

/** Observe authored content only; generated canvases and renderer state cannot invalidate themselves. */
export function observeRasterSource(source, invalidate) {
  if (typeof MutationObserver !== 'function') return () => {};
  const observer = new MutationObserver(records => {
    if (records.some(record => {
      if (record.target.closest?.(generated)) return false;
      if (record.type !== 'childList') return true;
      return [...record.addedNodes, ...record.removedNodes].some(node => !node.matches?.(generated));
    })) invalidate();
  });
  observer.observe(source, { subtree:true, childList:true, characterData:true, attributes:true,
    attributeFilter:['src', 'srcset', 'sizes', 'style', 'class', 'viewBox', 'fill', 'd', 'data-print-original', 'data-object-x', 'data-object-y'] });
  return () => observer.disconnect();
}
