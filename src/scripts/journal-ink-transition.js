import { createHTMLCanvasTexture, supportsHTMLCanvas } from './html-canvas-texture.js';
import { IMAGE_TRANSITION_MS } from '../data/motion.js';

const clamp = value => Math.max(0, Math.min(1, value));
const smooth = value => { const t = clamp(value); return t * t * (3 - 2 * t); };
const hash = (x, y) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
};
function noise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), u = smooth(x - ix), v = smooth(y - iy);
  return (hash(ix, iy) * (1 - u) + hash(ix + 1, iy) * u) * (1 - v)
    + (hash(ix, iy + 1) * (1 - u) + hash(ix + 1, iy + 1) * u) * v;
}

/** A directional wet edge with broad patches and finer pigment variation. */
export function inkCoverage(x, y, progress, direction = 1) {
  const across = direction > 0 ? x : 1 - x;
  const pigment = noise(x * 5.3, y * 4.7) * .72 + noise(x * 22.1 + 13, y * 19.7) * .28;
  const arrival = across * .76 + pigment * .24;
  return smooth((progress * 1.36 - .18 - arrival + .08) / .16);
}

/** Canvas is an optional transition layer; the real image remains the fallback. */
export function createJournalInkTransition(canvas) {
  if (!canvas) return null;
  let context, before, after, layer, mask, beforeContext, afterContext, layerContext, maskContext;
  try {
    context = canvas.getContext('2d');
    [before, after, layer, mask] = Array.from({ length: 4 }, () => document.createElement('canvas'));
    [beforeContext, afterContext, layerContext, maskContext] = [before, after, layer, mask].map(item => item.getContext('2d'));
    if (![context, beforeContext, afterContext, layerContext, maskContext].every(Boolean)) return null;
  } catch { return null; }
  mask.width = 128; mask.height = 96;
  const pixels = maskContext.createImageData(mask.width, mask.height);
  for (let i = 0; i < pixels.data.length; i += 4) pixels.data.set([255, 255, 255, 0], i);
  let frame = 0, started = null, direction = 1, destroyed = false, generation = 0, captures = [];

  function cover(ctx, source, width, height) {
    const iw = source.naturalWidth || source.width, ih = source.naturalHeight || source.height;
    const scale = Math.max(width / iw, height / ih);
    ctx.drawImage(source, (width - iw * scale) / 2, (height - ih * scale) / 2, iw * scale, ih * scale);
  }
  function finish() {
    generation++;
    captures.forEach(capture => capture?.destroy()); captures = [];
    cancelAnimationFrame(frame); frame = 0; started = null;
    delete canvas.dataset.running;
  }
  function paint(progress) {
    const { width, height } = canvas;
    for (let y = 0; y < mask.height; y++) for (let x = 0; x < mask.width; x++) {
      pixels.data[(y * mask.width + x) * 4 + 3] = Math.round(255 * inkCoverage(x / (mask.width - 1), y / (mask.height - 1), progress, direction));
    }
    maskContext.putImageData(pixels, 0, 0);
    layerContext.globalCompositeOperation = 'source-over';
    layerContext.clearRect(0, 0, width, height);
    layerContext.drawImage(after, 0, 0, width, height);
    layerContext.globalCompositeOperation = 'destination-in';
    layerContext.drawImage(mask, 0, 0, width, height);
    context.clearRect(0, 0, width, height);
    context.drawImage(before, 0, 0);
    context.drawImage(layer, 0, 0);
  }
  function tick(now) {
    frame = 0;
    if (destroyed) return;
    if (started === null) started = now;
    const elapsed = clamp((now - started) / IMAGE_TRANSITION_MS);
    try { paint(1 - (1 - elapsed) ** 1.6); }
    catch { finish(); return; }
    if (elapsed < 1) frame = requestAnimationFrame(tick);
    else finish();
  }
  function start(from, to, nextDirection = 1, isCurrent = () => true) {
    if (destroyed) return false;
    // The native image already holds the previous target. Settle that reveal
    // before starting another one; never reuse a partially blended frame.
    finish();
    if (!from.complete || !from.naturalWidth || !to.complete || !to.naturalWidth) return false;
    const cssWidth = canvas.clientWidth, cssHeight = canvas.clientHeight;
    if (!cssWidth || !cssHeight) return false;
    const ratio = Math.min(globalThis.devicePixelRatio || 1, 1.5, 900 / cssWidth);
    const width = Math.max(1, Math.round(cssWidth * ratio)), height = Math.max(1, Math.round(cssHeight * ratio));
    direction = nextDirection;
    const version = generation;
    function begin(a, b, backend) {
      if (destroyed || version !== generation || !isCurrent()) return false;
      try {
        before.width = after.width = layer.width = width;
        before.height = after.height = layer.height = height;
        cover(beforeContext, a, width, height);
        cover(afterContext, b, width, height);
        canvas.width = width; canvas.height = height;
        paint(0); canvas.dataset.running = 'true';
        canvas.dataset.rasterSource = backend;
        frame = requestAnimationFrame(tick);
        return true;
      } catch { finish(); return false; }
    }
    if (!supportsHTMLCanvas()) return begin(from, to, 'legacy');
    captures = [from, to].map(source => createHTMLCanvasTexture(source,
      {left:0, top:0, width:cssWidth, height:cssHeight}, ratio, undefined,
      {fill:true, stripFilter:true, fit:'cover', position:'50% 50%'}));
    const pending = captures;
    return Promise.all(pending.map(capture => capture?.ready ?? false)).then(results => {
      if (destroyed || version !== generation || !isCurrent()) return false;
      const native = results.every(Boolean);
      return begin(native ? pending[0].image : from, native ? pending[1].image : to,
        native ? 'html-in-canvas' : 'legacy');
    });
  }

  function destroy() {
    finish(); destroyed = true;
    for (const item of [canvas, before, after, layer, mask]) item.width = item.height = 1;
  }
  return { start, finish, destroy };
}
