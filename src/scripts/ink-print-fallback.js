import { drawLiquidStippleStill } from './liquid-stipple.js';
import { readInkPalette, mixInk } from './ink-palette.js';

/** A static liquid or ink print of the same photograph used by the WebGL surface. */
export function mountInkPrintFallback(root, { variant = 'hero' } = {}) {
  const image = root?.querySelector('img');
  const webglCanvas = root?.querySelector('[data-ink-water]');
  if (!image || !webglCanvas) return null;

  const canvas = document.createElement('canvas');
  canvas.className = 'ink-print-fallback ink-water-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.visibility = 'hidden';
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) return null;
  root.insertBefore(canvas, webglCanvas);

  const cosine = .978148, sine = .207912;
  const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(high, value));
  const smooth = (low, high, value) => {
    const t = clamp((value - low) / (high - low));
    return t * t * (3 - 2 * t);
  };
  const hash = seed => {
    let n = Math.imul(seed ^ (seed >>> 16), 0x21f0aaad);
    n = Math.imul(n ^ (n >>> 15), 0x735a2d97);
    return ((n ^ (n >>> 15)) >>> 0) / 4294967296;
  };
  let destroyed = false, frame = 0, lastKey = '';

  function restorePhoto(error) {
    canvas.style.visibility = 'hidden';
    delete root.dataset.printReady;
    lastKey = '';
    if (error) console.warn('The static ink print is using its photograph.', error);
  }
  function render() {
    frame = 0;
    if (destroyed || !image.complete || !image.naturalWidth) return;
    const bounds = root.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    // Static and intentionally at most one source pixel per CSS pixel.
    const scale = Math.min(1, 900 / bounds.width, 1100 / bounds.height);
    const width = Math.max(1, Math.round(bounds.width * scale));
    const height = Math.max(1, Math.round(bounds.height * scale));
    const palette = readInkPalette(root);
    const { paper, blue, navy: deepBlue, ink: charcoal } = palette;
    const tan = mixInk(palette.ochre, palette.orange, .12);
    const key = `${width}:${height}:${image.currentSrc || image.src}:${JSON.stringify(palette)}`;
    if (key === lastKey) return;

    try {
      const sample = document.createElement('canvas');
      sample.width = width; sample.height = height;
      const sampling = sample.getContext('2d', { willReadFrequently: true });
      if (!sampling) throw new Error('Could not allocate the print sample.');
      const cover = Math.max(width / image.naturalWidth, height / image.naturalHeight);
      sampling.drawImage(image, (width - image.naturalWidth * cover) / 2,
        (height - image.naturalHeight * cover) / 2, image.naturalWidth * cover, image.naturalHeight * cover);
      const source = sampling.getImageData(0, 0, width, height).data;
      if (variant === 'hero') {
        canvas.width = width; canvas.height = height;
        drawLiquidStippleStill(context, source, width, height, bounds.width, root.dataset.liquidTheme, palette);
        canvas.style.removeProperty('visibility');
        root.dataset.printReady = 'true';
        lastKey = key;
        sample.width = sample.height = 1;
        return;
      }
      const output = context.createImageData(width, height);
      const pixels = output.data;
      const spacing = (bounds.width < 600 ? 5.2 : 6) * scale;

      // Precompute each rotated print cell from its source-image luminance.
      const columns = Math.ceil((cosine * width + sine * height) / spacing) + 3;
      const offsetY = Math.ceil(sine * width / spacing) + 2;
      const rows = Math.ceil(cosine * height / spacing) + offsetY + 3;
      const lowRadius = new Float32Array(columns * rows);
      const highRadius = new Float32Array(columns * rows);
      for (let gy = -offsetY; gy < rows - offsetY; gy++) {
        for (let gx = 0; gx < columns; gx++) {
          const cellX = (gx + .5) * spacing, cellY = (gy + .5) * spacing;
          const sx = clamp(Math.round(cosine * cellX - sine * cellY), 0, width - 1);
          const sy = clamp(Math.round(sine * cellX + cosine * cellY), 0, height - 1);
          const index = (sy * width + sx) * 4;
          const light = clamp(((source[index] * .2126 + source[index + 1] * .7152 + source[index + 2] * .0722) / 255 - .12) * 1.33);
          const coverage = clamp(Math.pow(1 - light, 1.25), .015, .99);
          const radius = Math.sqrt(coverage) * .665 + (hash(Math.imul(gx, 19349663) ^ Math.imul(gy, 73856093)) - .5) * .025;
          const cellIndex = (gy + offsetY) * columns + gx;
          lowRadius[cellIndex] = (radius - .045) ** 2;
          highRadius[cellIndex] = (radius + .045) ** 2;
        }
      }

      const blueWash = new Float32Array(width), waterlineOffset = new Float32Array(width);
      for (let x = 0; x < width; x++) {
        blueWash[x] = smooth(.20, .64, x / width) * .78;
        waterlineOffset[x] = Math.sin(x / width * 6 + 1) * .025;
      }
      for (let y = 0; y < height; y++) {
        const ny = y / height;
        const baseBoundary = .40 + Math.sin(ny * 9) * .075 + Math.sin(ny * 19 + 1.1) * .028;
        for (let x = 0; x < width; x++) {
          const pixel = y * width + x, index = pixel * 4;
          const scene = variant === 'art' ? 1 : smooth(.43, .65, ny + waterlineOffset[x]);
          const grain = (hash(pixel + 503) - .5) * (6.375 + scene * 5.355);
          pixels[index + 3] = 255;
          if (scene < .001) {
            pixels[index] = blue[0] + grain; pixels[index + 1] = blue[1] + grain; pixels[index + 2] = blue[2] + grain;
            continue;
          }
          const light = clamp(((source[index] * .2126 + source[index + 1] * .7152 + source[index + 2] * .0722) / 255 - .12) * 1.33);
          const tone = smooth(.02, .58, light), highlight = smooth(.52, .98, light);
          const blueHighlight = smooth(.50, .98, light);
          const gridX = (cosine * x + sine * y) / spacing, gridY = (-sine * x + cosine * y) / spacing;
          const cellX = Math.floor(gridX), cellY = Math.floor(gridY);
          const cellIndex = (cellY + offsetY) * columns + cellX;
          const dx = gridX - cellX - .5, dy = gridY - cellY - .5;
          const dot = 1 - smooth(lowRadius[cellIndex], highRadius[cellIndex], dx * dx + dy * dy);
          const boundary = baseBoundary + (light - .5) * .06;
          const printed = smooth(boundary - .10, boundary + .20, x / width);
          for (let channel = 0; channel < 3; channel++) {
            const warmTone = charcoal[channel] + (tan[channel] - charcoal[channel]) * tone;
            const warmInk = warmTone + (paper[channel] - warmTone) * highlight;
            const natural = clamp((source[index + channel] - 15.3) * 1.12, 0, 255);
            const warmPhoto = natural + (warmInk - natural) * .65;
            const blueTone = deepBlue[channel] + (blue[channel] - deepBlue[channel]) * tone;
            const bluePhoto = blueTone + (paper[channel] - blueTone) * blueHighlight;
            const photo = warmPhoto + (bluePhoto - warmPhoto) * blueWash[x];
            const halftone = paper[channel] + (blue[channel] - paper[channel]) * dot;
            const material = photo + (halftone - photo) * printed;
            pixels[index + channel] = blue[channel] + (material - blue[channel]) * scene + grain;
          }
        }
      }
      canvas.width = width; canvas.height = height;
      context.putImageData(output, 0, 0);
      canvas.style.removeProperty('visibility');
      root.dataset.printReady = 'true';
      lastKey = key;
      sample.width = sample.height = 1;
    } catch (error) { restorePhoto(error); }
  }
  function schedule() {
    if (!destroyed && !frame) frame = requestAnimationFrame(render);
  }
  const resizeObserver = new ResizeObserver(schedule);
  resizeObserver.observe(root);
  image.addEventListener('load', schedule);
  image.addEventListener('error', restorePhoto);
  schedule();
  return {
    destroy() {
      if (destroyed) return;
      destroyed = true; cancelAnimationFrame(frame); resizeObserver.disconnect();
      image.removeEventListener('load', schedule);
      image.removeEventListener('error', restorePhoto);
      canvas.remove(); delete root.dataset.printReady;
    },
  };
}
