/** Water contours and separators, painted only by the collection's water clock. */
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

export function createListReflectionSurface(root, canvas, cards) {
  if (!(canvas instanceof HTMLCanvasElement)) return null;
  let context;
  try { context = canvas.getContext('2d', {alpha: true}); } catch { return null; }
  if (!context) return null;

  let width = 0, height = 0, dpr = 1, selected = 0, active = false;
  let destroyed = false, failed = false, ready = false, frames = 0;
  let time = null, lineStrength = .065, ripples = [];
  let cache = null, geometryDirty = true;
  const ids = cards.map(card => card.element.dataset.cardId || card.element.getAttribute('data-card-id'));

  function disable() {
    failed = true; ready = false;
    delete root.dataset.collectionSurface;
    root.dataset.collectionSurfaceFallback = 'draw-failed';
    try { context.clearRect(0, 0, canvas.width, canvas.height); } catch { /* HTML rules remain. */ }
  }

  // The hero-coverage reference mesh is rectangular. Cache the four neighbours
  // once per geometry change instead of searching every cloth point per frame.
  function sampleAt(x, y, frame) {
    const x0 = frame.referenceX[0], y0 = frame.referenceY[0];
    const spanX = frame.referenceX[frame.cols - 1] - x0;
    const spanY = frame.referenceY[(frame.rows - 1) * frame.cols] - y0;
    const gx = clamp((x - x0) / Math.max(1, spanX) * (frame.cols - 1), 0, frame.cols - 1);
    const gy = clamp((y - y0) / Math.max(1, spanY) * (frame.rows - 1), 0, frame.rows - 1);
    const col = Math.min(frame.cols - 2, Math.floor(gx));
    const row = Math.min(frame.rows - 2, Math.floor(gy));
    const a = row * frame.cols + col;
    return {indices: [a, a + 1, a + frame.cols, a + frame.cols + 1], x: gx - col, y: gy - row};
  }

  function offset(sample, frame) {
    const {indices: [a, b, c, d], x, y} = sample;
    const values = [(1 - x) * (1 - y), x * (1 - y), (1 - x) * y, x * y];
    const indices = [a, b, c, d];
    let dx = 0, dy = 0;
    for (let i = 0; i < 4; i++) {
      dx += (frame.projectedX[indices[i]] - frame.referenceX[indices[i]]) * values[i];
      dy += (frame.projectedY[indices[i]] - frame.referenceY[indices[i]]) * values[i];
    }
    return {x: dx, y: dy};
  }

  function geometry(frame) {
    if (!geometryDirty && cache?.reference === frame.referenceX) return;
    const contours = Array.from({length: 3}, (_, ring) => Array.from({length: 81}, (_, index) => {
      const angle = index / 80 * Math.PI * 2;
      const x = width * .68 + Math.cos(angle) * (width * .62 + ring * 23);
      const y = height * .52 + Math.sin(angle) * (height * .4 + ring * 16);
      return {x, y, sample: sampleAt(x, y, frame)};
    }));
    const lines = cards.map(card => {
      const segments = Math.max(16, Math.min(48, Math.ceil(card.box.width / 24)));
      return Array.from({length: segments + 1}, (_, index) => {
        const u = index / segments, x = card.box.x + u * card.box.width;
        const y = Math.min(height - .75, card.box.y + card.box.height - .75);
        return {x, y, edge: Math.sin(Math.PI * u), sample: sampleAt(x, y, frame)};
      });
    });
    cache = {reference: frame.referenceX, contours, lines}; geometryDirty = false;
  }

  return {
    resize(nextWidth, nextHeight, nextDpr) {
      if (destroyed || failed) return;
      width = nextWidth; height = nextHeight; dpr = Math.min(2, nextDpr);
      const pixelWidth = Math.max(1, Math.round(width * dpr)), pixelHeight = Math.max(1, Math.round(height * dpr));
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      geometryDirty = true;
    },
    select(index) {
      if (destroyed || failed) return;
      active = Number.isInteger(index) && index >= 0 && index < cards.length;
      if (active) selected = index;
      root.dataset.collectionSurfaceSelection = ids[selected] || String(selected);
    },
    pulse(x, y, strength) {
      if (destroyed || failed || time === null) return;
      ripples.push({x, y, strength, born: time});
      if (ripples.length > 4) ripples.shift();
    },
    clearRipples() { ripples = []; },
    render(frame) {
      if (destroyed || failed || !width || !height || frame.cols < 2 || frame.rows < 2) return;
      try {
        const delta = time === null ? 0 : clamp(frame.time - time, 0, .1);
        const first = time === null; time = frame.time;
        geometry(frame);
        const blend = !frame.motion || first ? 1 : 1 - Math.exp(-delta * 1.8);
        lineStrength += ((active ? .1 : .065) - lineStrength) * blend;
        context.setTransform(dpr, 0, 0, dpr, 0, 0);
        context.clearRect(0, 0, width, height);
        context.globalAlpha = 1;
        context.strokeStyle = `rgba(95,131,197,${lineStrength})`; context.lineWidth = .7;
        for (const contour of cache.contours) {
          context.beginPath();
          contour.forEach((point, index) => {
            const displacement = offset(point.sample, frame);
            const x = point.x + clamp(displacement.x * .35, -9, 9);
            const y = point.y + clamp(displacement.y * .35, -9, 9);
            if (index) context.lineTo(x, y); else context.moveTo(x, y);
          });
          context.stroke();
        }
        for (let row = 0; row < cache.lines.length; row++) {
          const line = cache.lines[row], card = cards[row], pose = card.pose;
          context.strokeStyle = `rgba(77,117,149,${active && row === selected ? .34 : .23})`; context.lineWidth = .75;
          context.beginPath();
          line.forEach((point, index) => {
            const displacement = offset(point.sample, frame);
            const x = point.x + pose.x - (point.y - card.box.y - card.box.height * .5) * pose.angle
              + clamp(displacement.x * .08, -1.5, 1.5) * point.edge;
            const y = point.y + pose.y + (point.x - card.box.x - card.box.width * .5) * pose.angle
              + clamp(displacement.y * .18, -2.8, 2.8) * point.edge;
            if (index) context.lineTo(x, y); else context.moveTo(x, y);
          });
          context.stroke();
        }
        ripples = ripples.filter(ripple => time - ripple.born < 3.8);
        for (const ripple of ripples) {
          const age = time - ripple.born;
          const alpha = .2 * ripple.strength * Math.exp(-age * .95) * Math.min(1, age * 5);
          context.strokeStyle = `rgba(95,131,197,${alpha})`;
          context.lineWidth = .8;
          context.beginPath(); context.arc(ripple.x, ripple.y, Math.max(1, age * 180), 0, Math.PI * 2); context.stroke();
        }
        ready = true; frames++;
        root.dataset.collectionSurface = 'ready';
        root.dataset.collectionSurfaceFrames = String(frames);
        root.dataset.collectionSurfaceTime = time.toFixed(3);
        root.dataset.collectionSurfaceSelection = ids[selected] || String(selected);
        root.dataset.collectionSurfaceRipples = String(ripples.length);
      } catch { disable(); }
    },
    getState() { return {ready, failed, frames, time: time ?? 0, selected, active, lineStrength, ripples: ripples.length}; },
    destroy() {
      destroyed = true; ready = false; ripples = []; cache = null;
      delete root.dataset.collectionSurface;
      try { context.clearRect(0, 0, canvas.width, canvas.height); } catch { /* Already unavailable. */ }
    },
  };
}
