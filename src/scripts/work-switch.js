import { PLATE_DURATION, easePlate } from './plate-motion.js';
import { createEventScope } from './event-scope.js';
import { createBandTrail } from './band-trail.js';
import { createPlatePass } from './plate-pass.js';
import { createHTMLCanvasTexture, observeRasterSource } from './html-canvas-texture.js';
import { loadLogoArtwork } from './logo-hover-renderer.js';
import { createLinearTexture } from './webgl-resources.js';
import { mountImageHover } from './logo-hover.js';
import { assembleType } from './type-motion.js';
import { mountPreviewSticky } from './preview-sticky.js';

// Reverse the phase, then ease it. An interrupted transition retraces the
// same positions at the same speed without an extra ease-in on every change.
export function createWorkMix(initial) {
  let start = initial, target = initial, at = 0;
  function phase(now) {
    const elapsed = Math.max(0, (now - at) / PLATE_DURATION);
    if (elapsed + 1e-9 >= Math.abs(target - start)) return target;
    return start + Math.sign(target - start) * elapsed;
  }
  return {
    value(now) { return easePlate(phase(now)); },
    to(next, now) { start = phase(now); at = now; target = next; },
    settle() { start = target; },
  };
}

export function mountWorkSwitch(root) {
  if (!root) return;
  const links = [...root.querySelectorAll('.work-link')];
  const preview = root.querySelector('[data-work-preview]');
  if (links.length !== 2 || !preview) return;
  const frames = links.map(link => link.querySelector('.work-visual'));
  const artwork = frames.map(frame => frame.querySelector('svg'));
  const titles = links.map(link => link.querySelector('.work-title'));
  const events = createEventScope();
  const wide = matchMedia('(min-width: 1024px) and (hover:hover) and (pointer:fine)');
  const reduced = matchMedia('(prefers-reduced-motion:reduce)');
  let motion = !reduced.matches;
  const mix = createWorkMix(0);
  const trail = createBandTrail();
  const origin = performance.now();
  let selected = 0, visible = !('IntersectionObserver' in window);
  let paired = false, raf = 0, renderer, narrow = [], failed = false;
  const enabled = () => paired && !failed && motion && visible && !document.hidden;
  function settle() {
    cancelAnimationFrame(raf); raf = 0;
    trail.clear(); mix.settle();
    if (renderer) renderer.canvas.hidden = true;
  }
  function release() {
    settle();
    renderer?.destroy(); renderer = null;
  }
  function fail() {
    failed = true;
    release(); // The selected native SVG and its link are always underneath.
  }
  function paint(now) {
    raf = 0;
    if (!enabled() || !renderer?.ready) return;
    const position = mix.value(now);
    if (position === selected && !trail.active(now - origin)) { settle(); return; }
    renderer.draw(position, (now - origin) / 1000);
    if (!renderer) return;
    renderer.canvas.hidden = false;
    raf = requestAnimationFrame(paint);
  }
  function prepare() {
    if (!enabled() || renderer) return;
    const { width, height } = preview.getBoundingClientRect();
    if (!width || !height) return;
    const canvas = document.createElement('canvas');
    const scale = Math.min(devicePixelRatio, 1.75, 1400 / width);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    canvas.hidden = true; canvas.setAttribute('aria-hidden', 'true');
    const gl = canvas.getContext('webgl2', { alpha:false, antialias:false, depth:false, powerPreference:'low-power' });
    if (!gl) { fail(); return; }
    let pass;
    const textures = [], captures = [];
    const backends = [];
    const instance = renderer = {
      canvas, ready:false,
      draw(position, seconds) {
        pass.draw(textures[0], textures[1], trail.history, position, width, height, seconds);
        if (gl.getError() !== gl.NO_ERROR) fail();
      },
      destroy() {
        canvas.removeEventListener('webglcontextlost', fail);
        captures.forEach(capture => capture?.destroy());
        for (const texture of textures) gl.deleteTexture(texture);
        pass?.destroy();
        if (!gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext();
        canvas.remove();
      },
    };
    canvas.addEventListener('webglcontextlost', fail);
    preview.append(canvas);
    // Rasterise once on approach. The live labels still use the page's Syne face.
    Promise.all(artwork.map(async (svg, i) => {
      const capture = createHTMLCanvasTexture(svg, {left:0, top:0, width, height}, scale, undefined, {fill:true, stripFilter:true});
      captures.push(capture);
      backends[i] = 'legacy';
      if (!capture) return loadLogoArtwork(svg, width, height, scale);
      const success = await capture.ready;
      if (renderer !== instance) return null;
      if (success) { backends[i] = 'html-in-canvas'; return capture.image; }
      return loadLogoArtwork(svg, width, height, scale);
    })).then(images => {
      if (renderer !== instance) return;
      pass = createPlatePass(gl);
      for (const image of images) {
        textures.push(createLinearTexture(gl));
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      }
      if (gl.getError() !== gl.NO_ERROR) { fail(); return; }
      instance.ready = true;
      canvas.dataset.rasterSource = backends.every(value => value === 'html-in-canvas') ? 'html-in-canvas' : 'legacy';
      if (trail.active(performance.now() - origin)) request();
    }).catch(() => { if (renderer === instance) fail(); });
  }
  function request() {
    if (!raf && enabled() && renderer?.ready) raf = requestAnimationFrame(paint);
  }
  function select(index, animate = true) {
    const changed = selected !== index;
    selected = index;
    const link = links[index];
    preview.dataset.vtImage = link.target === '_blank' ? '' : link.getAttribute('href');
    links.forEach((item, i) => {
      item.toggleAttribute('data-selected', i === index);
      frames[i].toggleAttribute('data-current', i === index);
    });
    for (const key of ['href','target','rel']) {
      const attr = link.getAttribute(key);
      if (attr === null) preview.removeAttribute(key);
      else preview.setAttribute(key, attr);
    }
    preview.setAttribute('aria-label', titles[index].getAttribute('aria-label')
      + (link.target === '_blank' ? '（新しいタブで開く）' : ''));
    if (!changed) return;
    const now = performance.now();
    mix.to(index, now);
    if (!animate || !enabled() || !renderer?.ready) { settle(); return; }
    assembleType(titles[index], true);
    // Cover the newly selected SVG with the outgoing art before the next paint.
    if (!raf) paint(now);
  }
  function layout() {
    release();
    narrow.forEach(controller => controller?.destroy());
    narrow = [];
    paired = wide.matches;
    root.toggleAttribute('data-paired', paired);
    preview.parentElement.hidden = !paired;
    if (paired) {
      preview.append(...frames);
      select(selected, false);
      prepare();
    } else {
      links.forEach((link, i) => {
        link.removeAttribute('data-selected');
        (link.querySelector('.work-subtitle') ?? link.querySelector('.work-title')).after(frames[i]);
        narrow.push(mountImageHover(frames[i].querySelector('.work-art')));
      });
    }
  }
  links.forEach((link, i) => {
    events.on(link, 'pointerenter', event => { if (paired && event.pointerType !== 'touch') select(i); });
    events.on(link, 'focus', () => { if (paired) select(i); });
  });
  function stroke(event) {
    if (!enabled() || event.pointerType === 'touch') return;
    if (trail.sample(event, preview.getBoundingClientRect(), performance.now() - origin)) request();
  }
  for (const name of ['pointerenter','pointermove','pointerdown']) events.on(preview, name, stroke, { passive:true });
  // As on the wordmark, the final samples decay naturally after pointerleave.
  events.on(preview, 'pointercancel', trail.clear);
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (!visible) release(); else prepare();
    }, { rootMargin:'160px' });
    observer.observe(root);
    events.add(() => observer.disconnect());
  }
  if ('ResizeObserver' in window) {
    const observer = new ResizeObserver(() => { release(); prepare(); });
    observer.observe(preview);
    events.add(() => observer.disconnect());
  }
  events.on(wide, 'change', layout);
  events.on(reduced, 'change', event => { motion = !event.matches; release(); prepare(); });
  events.on(window, 'scroll', trail.clear, { passive:true });
  events.on(window, 'blur', settle);
  events.on(window, 'siteviewtransitionstatechange', settle);
  events.on(window, 'siteviewtransitionprepare', event => {
    if (event.detail?.section !== root) return;
    const index = links.findIndex(link => link.getAttribute('href') === event.detail.key);
    if (index >= 0) select(index, false);
  });
  events.on(document, 'visibilitychange', () => { settle(); prepare(); });
  events.on(window, 'pagehide', event => {
    release();
    if (!event.persisted) events.dispose();
  });
  events.on(window, 'pageshow', prepare);
  for (const source of artwork) events.add(observeRasterSource(source, () => { release(); prepare(); }));
  if (document.fonts?.addEventListener) events.on(document.fonts, 'loadingdone', () => { release(); prepare(); });
  layout();
  const sticky = mountPreviewSticky(preview);
  events.add(() => sticky?.destroy());
}
