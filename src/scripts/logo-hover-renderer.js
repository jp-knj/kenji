import { createProgram, createLinearTexture } from './webgl-resources.js';
import { logoVertex, logoFragment } from './logo-hover-shaders.js';

/** Capture the settled SVG, including CSS-driven mobile glyph placement. */
export async function loadLogoArtwork(source, width, height, scale) {
  const clone = source.cloneNode(true);
  const originals = [source, ...source.querySelectorAll('*')];
  const copies = [clone, ...clone.querySelectorAll('*')];
  originals.forEach((node, index) => {
    const copy = copies[index], style = getComputedStyle(node);
    for (const name of ['fill', 'fill-rule', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity'])
      copy.setAttribute(name, style.getPropertyValue(name));
    if (node.hasAttribute('data-glyph-position') && style.transform !== 'none')
      copy.setAttribute('transform', style.transform);
    copy.removeAttribute('class');
    copy.removeAttribute('style');
  });
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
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

/** One bounded canvas, displayed only after a successful frame. */
export function createLogoHoverRenderer(source, onFailure) {
  const box = source.getBoundingClientRect();
  if (box.width <= 0 || box.height <= 0) return null;
  const canvas = document.createElement('canvas');
  canvas.dataset.logoHoverCanvas = '';
  canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl2', {
    alpha: true, premultipliedAlpha: false, antialias: false, depth: false, powerPreference: 'low-power',
  });
  if (!gl) return null;
  let program, texture, destroyed = false;
  function destroy() {
    if (destroyed) return;
    destroyed = true;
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
    const size = gl.getUniformLocation(program, 'u_size');
    const time = gl.getUniformLocation(program, 'u_time');
    const pulses = gl.getUniformLocation(program, 'u_pulses[0]');
    const scale = Math.min(devicePixelRatio || 1, 1.75, 1600 / box.width, 950 / box.height);
    canvas.width = Math.max(1, Math.round(box.width * scale));
    canvas.height = Math.max(1, Math.round(box.height * scale));
    canvas.addEventListener('webglcontextlost', lost);
    const ready = loadLogoArtwork(source, box.width, box.height, scale).then(image => {
      if (destroyed) return false;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      if (gl.getError() !== gl.NO_ERROR) throw new Error('Logo upload failed');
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
