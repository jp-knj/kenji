import {createPhotoParticleRenderer} from './photo-particle-renderer.js';
import {galleryFlowSpeed, GALLERY_SPEED, wrap} from './photo-particle-field.js';

/** Semantic, scrollable photos remain available until the first complete paint. */
export function mountProfileGallery(root, {motion: initialMotion = false} = {}) {
  const stage = root.querySelector('[data-gallery-stage]');
  const canvas = root.querySelector('[data-gallery-canvas]');
  const list = root.querySelector('[data-gallery-images]');
  const items = [...root.querySelectorAll('[data-gallery-image]')];
  const images = items.map(item => item.querySelector('img'));
  const topics = [...root.querySelectorAll('[data-profile-scene]')];
  const panels = [...root.querySelectorAll('[data-profile-panel]')];
  const controls = root.querySelector('[data-gallery-controls]');
  const topicGroup = root.querySelector('[data-gallery-topics]');
  const status = root.querySelector('[data-gallery-status]');
  const pause = root.querySelector('[data-gallery-pause]');
  const pauseLabel = root.querySelector('[data-gallery-pause-label]');
  if (!stage || !canvas || !list || !images.length) return null;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const abort = new AbortController();
  const on = (element, type, callback, options = {}) => element.addEventListener(type, callback, {...options, signal: abort.signal});
  let renderer = null, loading = false, destroyed = false, failed = false;
  let visible = false, pageActive = true, enabled = Boolean(initialMotion), paused = false, focused = false;
  let frame = 0, last = null, time = 0, offset = 0, target = null, pointer = null, active = -1;
  let layout = null, stride = 1, ramp = .6, dragging = false;
  const moving = () => enabled && !reduced.matches && !paused;
  const available = () => visible && pageActive && !document.hidden && !destroyed;
  const stop = () => { cancelAnimationFrame(frame); frame = 0; last = null; };
  const request = () => { if (!frame && renderer && available()) frame = requestAnimationFrame(tick); };

  function syncMotion() {
    pause.hidden = !enabled || reduced.matches || !renderer;
    pause.setAttribute('aria-pressed', String(paused));
    pause.setAttribute('aria-label', paused ? '写真の流れを再開する' : '写真の流れを止める');
    pauseLabel.textContent = paused ? '再開' : '一時停止';
    root.dataset.galleryMotion = moving() ? 'on' : 'off';
  }
  function syncSelection(announce = false) {
    const next = wrap(Math.round(offset / stride), items.length);
    if (next !== active) {
      active = next;
      stage.setAttribute('aria-label', `風景と制作のイメージ。${images[active].alt}`);
      const scene = items[active].dataset.scene;
      for (const panel of panels) {
        panel.hidden = panel.dataset.profilePanel !== scene;
        panel.inert = panel.hidden;
      }
      for (const topic of topics) topic.setAttribute('aria-pressed', String(topic.dataset.profileScene === scene));
      root.dataset.galleryActive = String(active);
    }
    if (announce) status.textContent = `${active + 1} / ${items.length}。${images[active].alt}`;
  }
  function releasePointer() {
    const previous = pointer; pointer = null; dragging = false;
    root.dataset.galleryDragging = 'false';
    if (previous && stage.hasPointerCapture?.(previous.id)) stage.releasePointerCapture(previous.id);
  }
  function fallback() {
    const previous = renderer; renderer = null; previous?.destroy(); failed = true;
    stop(); releasePointer();
    root.dataset.galleryMode = 'html'; list.removeAttribute('aria-hidden'); list.inert = false;
    list.scrollLeft = wrap(offset / stride, items.length) * stride;
    syncMotion();
  }
  function measure() {
    if (destroyed) return;
    const box = stage.getBoundingClientRect(), card = items[0].getBoundingClientRect();
    if (!box.width || !box.height || !card.width) return;
    const neighbour = items[1]?.getBoundingClientRect();
    const gap = neighbour ? Math.max(0, neighbour.left - card.right) : 28;
    const position = offset / stride, destination = target === null ? null : target / stride;
    releasePointer(); stride = card.width + gap;
    offset = position * stride; target = destination === null ? null : destination * stride;
    layout = {width: box.width, height: box.height, cardWidth: card.width, cardHeight: card.height,
      gap, dpr: window.devicePixelRatio || 1};
    renderer?.resize(layout); last = null; request();
  }
  function tick(now) {
    frame = 0;
    if (!renderer || !available()) { last = null; return; }
    if (last !== null && now - last < 1000 / 30 - .4) { request(); return; }
    const dt = last === null ? 0 : Math.min(.1, (now - last) / 1000); last = now;
    if (moving()) {
      time += dt;
      if (!pointer && target !== null) {
        offset += (target - offset) * (1 - Math.exp(-10 * GALLERY_SPEED * dt));
        if (Math.abs(target - offset) < .25) { offset = target; target = null; syncSelection(true); }
      } else if (!pointer && !focused) {
        ramp = Math.min(.6, ramp + dt);
        const r = ramp / .6;
        offset += dt * galleryFlowSpeed(layout.width) * r * r * (3 - 2 * r);
      }
    }
    if (!pointer && target === null && Math.abs(offset) > stride * items.length * 4) offset = wrap(offset, stride * items.length);
    syncSelection();
    if (!renderer.render({offset, time})) return;
    root.dataset.galleryMode = 'canvas';
    list.setAttribute('aria-hidden', 'true'); list.inert = true;
    root.dataset.galleryOffset = offset.toFixed(3);
    root.dataset.galleryTime = time.toFixed(3);
    if (moving()) request(); else last = null;
  }
  async function load() {
    if (loading || renderer || failed || destroyed) return;
    loading = true;
    try {
      await Promise.all(images.map(async image => {
        image.loading = 'eager';
        if (!image.complete) await new Promise((resolve, reject) => {
          on(image, 'load', resolve, {once: true});
          on(image, 'error', () => reject(new Error('Gallery image failed to load.')), {once: true});
          abort.signal.addEventListener('abort', resolve, {once: true});
        });
        if (destroyed) return;
        if (!image.naturalWidth) throw new Error('Gallery image is empty.');
        await image.decode?.().catch(() => {});
      }));
      if (destroyed) return;
      renderer = createPhotoParticleRenderer(canvas, images, {onUnavailable: fallback});
      measure(); syncMotion(); request();
    } catch { fallback(); }
    finally { loading = false; }
  }
  function navigate(index) {
    releasePointer(); ramp = 0;
    if (renderer) {
      target = index * stride;
      if (!moving()) { offset = target; target = null; syncSelection(true); }
      request();
    } else {
      offset = wrap(index, items.length) * stride;
      list.scrollTo({left: offset, behavior: 'auto'}); syncSelection(true);
    }
  }
  const previous = () => navigate(Math.round((target ?? offset) / stride) - 1);
  const next = () => navigate(Math.round((target ?? offset) / stride) + 1);
  on(root.querySelector('[data-gallery-prev]'), 'click', previous);
  on(root.querySelector('[data-gallery-next]'), 'click', next);
  on(pause, 'click', () => { paused = !paused; stop(); releasePointer(); ramp = 0; syncMotion(); request(); });
  for (const topic of topics) on(topic, 'click', () => {
    const index = items.findIndex(item => item.dataset.scene === topic.dataset.profileScene);
    const current = Math.round((target ?? offset) / stride);
    navigate(current + wrap(index - wrap(current, items.length) + items.length / 2, items.length) - items.length / 2);
  });
  on(stage, 'keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'ArrowLeft') { event.preventDefault(); previous(); }
    if (event.key === 'ArrowRight') { event.preventDefault(); next(); }
    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault(); navigate(Math.floor(offset / stride / items.length) * items.length + (event.key === 'End' ? items.length - 1 : 0));
    }
  });
  on(stage, 'pointerdown', event => {
    if (!renderer || event.isPrimary === false || event.button > 0) return;
    pointer = {id: event.pointerId, x: event.clientX, y: event.clientY, start: offset};
    target = null; ramp = 0;
  });
  on(stage, 'pointermove', event => {
    if (!pointer || pointer.id !== event.pointerId) return;
    const dx = event.clientX - pointer.x, dy = event.clientY - pointer.y;
    if (!dragging) {
      if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)) { releasePointer(); return; }
      if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      dragging = true; root.dataset.galleryDragging = 'true'; stage.setPointerCapture?.(pointer.id);
    }
    if (event.cancelable) event.preventDefault();
    offset = pointer.start - dx; syncSelection(); request();
  }, {passive: false});
  function endDrag(event) {
    if (pointer?.id !== event.pointerId) return;
    const shouldSnap = dragging; releasePointer();
    if (shouldSnap) navigate(Math.round(offset / stride)); else request();
  }
  on(window, 'pointerup', endDrag); on(stage, 'pointercancel', endDrag); on(stage, 'lostpointercapture', endDrag);
  on(list, 'scroll', () => { if (!renderer) { offset = list.scrollLeft; syncSelection(true); } }, {passive: true});
  on(root, 'focusin', () => { focused = true; ramp = 0; });
  on(root, 'focusout', event => { focused = root.contains(event.relatedTarget); ramp = 0; request(); });
  on(window, 'blur', () => { releasePointer(); stop(); });
  on(window, 'focus', request);
  on(document, 'visibilitychange', () => { stop(); releasePointer(); if (!document.hidden) request(); });
  on(window, 'pagehide', event => { pageActive = false; stop(); releasePointer(); if (!event.persisted) destroy(); });
  on(window, 'pageshow', () => { pageActive = true; measure(); request(); });
  on(reduced, 'change', () => { stop(); releasePointer(); syncMotion(); request(); });
  const intersection = new IntersectionObserver(entries => {
    visible = entries.some(entry => entry.isIntersecting);
    if (visible) { load(); request(); } else { stop(); releasePointer(); }
  }, {rootMargin: '100px 0px'});
  const resize = new ResizeObserver(measure);
  root.dataset.galleryEnhanced = 'true'; root.dataset.galleryMode = 'html';
  controls.hidden = false; topicGroup.hidden = false;
  measure(); syncSelection(); syncMotion(); intersection.observe(stage); resize.observe(stage);
  function destroy() {
    if (destroyed) return;
    destroyed = true; stop(); releasePointer(); abort.abort(); intersection.disconnect(); resize.disconnect();
    renderer?.destroy(); renderer = null;
    delete root.dataset.galleryEnhanced; root.dataset.galleryMode = 'html';
    list.removeAttribute('aria-hidden'); list.inert = false;
    for (const panel of panels) { panel.hidden = false; panel.inert = false; }
    controls.hidden = true; topicGroup.hidden = true;
  }
  return {destroy, setMotion(value) { enabled = Boolean(value); stop(); releasePointer(); syncMotion(); request(); },
    getState: () => ({offset, time, active, target, paused, motion: moving(), renderer: renderer ? 'canvas' : 'html',
      backend: renderer?.backend ?? 'html'})};
}
