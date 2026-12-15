import { createProgram, createLinearTexture } from './webgl-resources.js';
import { createHTMLCanvasTexture } from './html-canvas-texture.js';
import { embeddedFont } from './svg-font.js';
import { logoVertex, logoFragment } from './logo-hover-shaders.js';

/** Capture the settled SVG, including CSS-driven mobile glyph placement. */
export async function loadLogoArtwork(source, width, height, scale) {
  const labels = source.querySelector?.('text');
  if (labels) await document.fonts.ready;
  const clone = source.cloneNode(true);
  const originals = [source, ...source.querySelectorAll('*')];
  const copies = [clone, ...clone.querySelectorAll('*')];
  originals.forEach((node, index) => {
    const copy = copies[index], style = getComputedStyle(node);
    for (const name of ['fill', 'fill-rule', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity'])
      copy.setAttribute(name, style.getPropertyValue(name));
    if (node.localName === 'text') {
      for (const name of ['font-family', 'font-size', 'font-weight', 'letter-spacing', 'text-anchor', 'dominant-baseline'])
        copy.setAttribute(name, style.getPropertyValue(name));
    }
    if (style.opacity && style.opacity !== '1') copy.setAttribute('opacity', style.opacity);
    if (node.hasAttribute('data-glyph-position') && style.transform !== 'none')
      copy.setAttribute('transform', style.transform);
    copy.removeAttribute('class');
    copy.removeAttribute('style');
  });
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  if (labels) {
    const font = await embeddedFont();
    if (!font) throw new Error('Missing artwork font');
    const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    style.textContent = `@font-face{font-family:Syne;src:url("${font}") format("woff2");font-weight:400 800}`;
    clone.prepend(style);
  }
  // Preserve the rendered viewport ratio; the desktop SVG crops a taller viewBox.
  clone.setAttribute('width', String(width * scale));
  clone.setAttribute('height', String(height * scale));
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally { URL.revokeObjectURL(url); }
}

// A portrait can extend beyond its mask. Snapshot only the visible crop.
async function loadPhoto(image, frame, scale) {
  await image.decode();
  const box = frame.getBoundingClientRect();
  const bounds = image.getBoundingClientRect();
  const crop = document.createElement('canvas');
  crop.width = Math.round(box.width * scale);
  crop.height = Math.round(box.height * scale);
  const ctx = crop.getContext('2d');
  ctx.scale(scale, scale);
  if (getComputedStyle(image).objectFit === 'cover') {
    // Journal thumbnails use a centered cover crop.
    const fit = Math.max(box.width / image.naturalWidth, box.height / image.naturalHeight);
    const w = image.naturalWidth * fit, h = image.naturalHeight * fit;
    ctx.drawImage(image, (box.width - w) / 2, (box.height - h) / 2, w, h);
  } else {
    ctx.drawImage(image, bounds.left - box.left, bounds.top - box.top, bounds.width, bounds.height);
  }
  return crop;
}

/** One bounded canvas, displayed only after a successful frame. */
export function createLogoHoverRenderer(source, onFailure, imageFrame = null) {
  const box = (imageFrame || source).getBoundingClientRect();
  if (box.width <= 0 || box.height <= 0) return null;
  const canvas = document.createElement('canvas');
  canvas.dataset.logoHoverCanvas = '';
  canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl2', {
    alpha: true, premultipliedAlpha: false, antialias: false, depth: false, powerPreference: 'low-power',
  });
  if (!gl) return null;
  let program, texture, capture, destroyed = false;
  function destroy() {
    if (destroyed) return;
    destroyed = true;
    capture?.destroy();
    canvas.removeEventListener('webglcontextlost', lost);
    if (texture) gl.deleteTexture(texture);
    if (program) gl.deleteProgram(program);
    // Repeated viewport exits/resizes must not accumulate browser GPU contexts.
    if (!gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext();
    canvas.remove();
  }
  function lost() { destroy(); onFailure(); }
  try {
    program = createProgram(gl, logoVertex, logoFragment);
    texture = createLinearTexture(gl);
    gl.useProgram(program);
    // Keep faces and diagram labels legible at the peak of the gesture.
    const gain = source.localName === 'img' ? .4 : source.querySelector?.('text') ? .6 : 1;
    gl.uniform1f(gl.getUniformLocation(program, 'u_imageGain'), imageFrame ? gain : 0);
    const size = gl.getUniformLocation(program, 'u_size');
    const time = gl.getUniformLocation(program, 'u_time');
    const pulses = gl.getUniformLocation(program, 'u_pulses[0]');
    const scale = Math.min(devicePixelRatio || 1, 1.75, 1600 / box.width, 950 / box.height);
    canvas.width = Math.max(1, Math.round(box.width * scale));
    canvas.height = Math.max(1, Math.round(box.height * scale));
    canvas.addEventListener('webglcontextlost', lost);
    capture = createHTMLCanvasTexture(source, box, scale, undefined, { fill:true, stripFilter:true });
    let backend = 'legacy';
    const legacy = () => source.localName === 'img'
      ? loadPhoto(source, imageFrame, scale) : loadLogoArtwork(source, box.width, box.height, scale);
    const artwork = capture ? capture.ready.then(success => {
      if (destroyed) return null;
      if (success) { backend = 'html-in-canvas'; return capture.image; }
      return legacy();
    }) : legacy();
    const ready = artwork.then(image => {
      if (destroyed) return false;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      if (gl.getError() !== gl.NO_ERROR) throw new Error('Logo upload failed');
      canvas.dataset.rasterSource = backend;
      return true;
    }).catch(() => { destroy(); return false; });
    return {
      canvas, ready, destroy,
      draw(now, history) {
        if (destroyed) return false;
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.useProgram(program);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.uniform2f(size, box.width, box.height);
        gl.uniform1f(time, now);
        gl.uniform4fv(pulses, history);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        return gl.getError() === gl.NO_ERROR;
      },
    };
  } catch { destroy(); return null; }
}
