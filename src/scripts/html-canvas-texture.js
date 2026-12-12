/**
 * Native HTML-in-Canvas enhancement. The source HTML remains the accessible UI.
 * A styled, inert copy supplies pixels to the same WebGL mesh as the fallback.
 * https://developer.chrome.com/docs/web-platform/html-in-canvas/2d
 */
export function supportsHTMLCanvas() {
  return typeof HTMLCanvasElement !== 'undefined'
    && 'content' in HTMLCanvasElement.prototype
    && typeof CanvasRenderingContext2D !== 'undefined'
    && typeof CanvasRenderingContext2D.prototype.drawElementImage === 'function'
    && typeof HTMLCanvasElement.prototype.requestPaint === 'function';
}

export function createHTMLCanvasTexture(source, bounds, scale, onReady = () => {}) {
  if (!supportsHTMLCanvas()) return null;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) return null;
  canvas.setAttribute('content', 'drawable');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.dataset.htmlCanvasTexture = '';
  canvas.inert = true;
  canvas.width = Math.max(1, Math.ceil(bounds.width * scale));
  canvas.height = Math.max(1, Math.ceil(bounds.height * scale));
  canvas.style.cssText = `position:absolute;left:0;top:0;width:${bounds.width}px;height:${bounds.height}px;opacity:0;pointer-events:none;overflow:hidden;`;
  const copy = source.cloneNode(true);
  const originals = [source, ...source.querySelectorAll('*')];
  const copies = [copy, ...copy.querySelectorAll('*')];
  originals.forEach((node, i) => {
    const computed = getComputedStyle(node);
    for (const property of computed) copies[i].style.setProperty(property, computed.getPropertyValue(property));
    copies[i].removeAttribute('id');
    copies[i].removeAttribute('name');
    copies[i].removeAttribute('data-fluid-content');
    copies[i].style.animation = 'none';
    copies[i].style.transition = 'none';
  });
  const rect = source.getBoundingClientRect();
  Object.assign(copy.style, {
    position:'absolute', left:`${rect.left - bounds.left}px`, top:`${rect.top - bounds.top}px`,
    width:`${rect.width}px`, height:`${rect.height}px`, margin:'0', transform:'none',
    opacity:'1', visibility:'visible',
  });
  copy.setAttribute('drawable', '');
  canvas.append(copy);
  let ready = false, failed = false, destroyed = false;
  function paint() {
    if (destroyed || failed || document.hidden) return;
    try {
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.setTransform(scale, 0, 0, scale, 0, 0);
      context.drawElementImage(copy, rect.left - bounds.left, rect.top - bounds.top, rect.width, rect.height);
      ready = true;
      onReady();
    } catch { failed = true; canvas.remove(); }
  }
  canvas.addEventListener('paint', paint);
  source.parentElement.append(canvas);
  try { canvas.requestPaint(); } catch { failed = true; canvas.remove(); }
  return {
    get image() { return ready && !failed ? canvas : null; },
    destroy() { destroyed = true; canvas.removeEventListener('paint', paint); canvas.remove(); },
  };
}
