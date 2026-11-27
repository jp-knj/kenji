/**
 * Canvas2D renderer for the same profile frame contract as the WebGL module.
 * No imports, animation clock or network work. The caller owns the 30fps clock.
 *
 * points: Float32Array, stride 8 [xCSS,yCSS,depth,alpha,radiusCSS,kind,flex,seed].
 * All positions, radii and opacities come directly from the controller,
 * which owns scene animation and reflected/input lighting. Legacy mirror points
 * (kind 2) are omitted. There are no mirrored images or offscreen buffers.
 * landscapeTexture is a fixed, full-viewport background; real text stays DOM.
 */
export function createProfileCanvasRenderer(canvas) {
  if (!canvas || typeof canvas.getContext !== 'function') throw new TypeError('A canvas is required.');
  const context = canvas.getContext('2d', { alpha: false, desynchronized: true });
  if (!context) throw new Error('Canvas2D is unavailable for the profile field.');
  const MAX_PIXELS = 3 * 1024 * 1024;
  const MAX_EDGE = 3072;
  const COLORS = ['#2f5d75', '#417076', '#4f7d9c', '#2a4e6f', '#376460', '#74567a'];
  const TAU = Math.PI * 2;
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const number = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
  const smoothstep = (low, high, value) => {
    const t = clamp((value - low) / (high - low), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const stats = { engine: 'canvas2d', renderedFrames: 0, contextLost: false, destroyed: false,
    width: 1, height: 1, dpr: 1, bufferWidth: 1, bufferHeight: 1, points: 0, waterline: 0 };
  let width = 1, height = 1, bufferWidth = 1, bufferHeight = 1, scaleX = 1, scaleY = 1;

  const activeRipples = [];

  function onLost() { stats.contextLost = true; }
  function onRestored() { stats.contextLost = false; }
  canvas.addEventListener('contextlost', onLost);
  canvas.addEventListener('contextrestored', onRestored);
  function assertUsable() {
    if (stats.destroyed) throw new Error('This profile Canvas2D renderer has been destroyed.');
    if (stats.contextLost || (typeof context.isContextLost === 'function' && context.isContextLost())) {
      stats.contextLost = true; throw new Error('The profile Canvas2D context was lost.');
    }
  }
  function resize(cssWidth, cssHeight, dpr = 1) {
    assertUsable();
    if (!Number.isFinite(cssWidth) || !Number.isFinite(cssHeight) || cssWidth <= 0 || cssHeight <= 0) {
      throw new RangeError('Profile viewport dimensions must be finite and positive.');
    }
    width = cssWidth; height = cssHeight;
    const wanted = clamp(number(dpr, 1), .25, 2);
    const ratio = Math.min(wanted, MAX_EDGE / width, MAX_EDGE / height, Math.sqrt(MAX_PIXELS / (width * height)));
    const nextWidth = Math.max(1, Math.floor(width * ratio));
    const nextHeight = Math.max(1, Math.floor(height * ratio));
    if (nextWidth !== bufferWidth || nextHeight !== bufferHeight || canvas.width !== nextWidth || canvas.height !== nextHeight) {
      bufferWidth = nextWidth; bufferHeight = nextHeight;
      canvas.width = nextWidth; canvas.height = nextHeight;
    }
    scaleX = bufferWidth / width; scaleY = bufferHeight / height;
    Object.assign(stats, { width, height, dpr: Math.min(scaleX, scaleY), bufferWidth, bufferHeight });
    return { width, height, dpr: stats.dpr, bufferWidth, bufferHeight };
  }
  function reset(ctx, clear = true) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
    if ('filter' in ctx) ctx.filter = 'none';
    if (clear) ctx.clearRect(0, 0, bufferWidth, bufferHeight);
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.setLineDash([]); ctx.lineDashOffset = 0;
  }
  function drawPoints(frame) {
    const ctx = context, data = frame.points;
    let previousColor = -1;
    for (let i = 0; i < frame.count; i++) {
      const at = i * 8;
      const x = data[at], y = data[at + 1];
      const alpha = clamp(data[at + 3], 0, 1), radius = data[at + 4];
      const kind = Math.round(data[at + 5]);
      if (kind === 2 || !Number.isFinite(x) || !Number.isFinite(y)
        || !Number.isFinite(alpha) || !Number.isFinite(radius) || alpha <= .0001 || radius <= 0
        || x < -radius || y < -radius || x > width + radius || y > height + radius) continue;
      const color = kind >= 8 && kind <= 10 ? kind - 5 : kind === 1 || kind === 5 ? 1 : kind === 3 ? 2 : 0;
      if (color !== previousColor) { ctx.fillStyle = COLORS[color]; previousColor = color; }
      // Do not quantize alpha or apply a second spring/wind field. A supplied
      // size/brightness response remains just as precise as its position.
      ctx.globalAlpha = alpha;
      ctx.beginPath(); ctx.arc(x, y, radius, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawAtmosphere(frame, time, city) {
    const ctx = context;
    ctx.fillStyle = '#edf4f8'; ctx.fillRect(0, 0, width, height);
    const washX = width * .67 + Math.sin(time * .043) * 4;
    const washY = height * .37 + Math.cos(time * .031) * 3;
    const wash = ctx.createRadialGradient(washX, washY, 0, washX, washY, Math.max(width * .78, height * .67));
    wash.addColorStop(0, 'rgba(148,190,211,.18)');
    wash.addColorStop(.55, 'rgba(179,209,223,.075)'); wash.addColorStop(1, 'rgba(237,244,248,0)');
    ctx.fillStyle = wash; ctx.fillRect(0, 0, width, height);
    const light = ctx.createLinearGradient(0, 0, width * .86, height * .74);
    light.addColorStop(0, 'rgba(255,255,255,.22)'); light.addColorStop(.75, 'rgba(255,255,255,0)');
    ctx.fillStyle = light; ctx.fillRect(0, 0, width, height);
    if (number(frame.scene) > 1.5) {
      ctx.fillStyle = 'rgba(233,241,248,.16)'; ctx.fillRect(0, 0, width, height);
    }
    const image = frame.landscapeTexture;
    if (city > .0001 && image && image.width && image.height) {
      ctx.globalAlpha = city; ctx.drawImage(image, 0, 0, width, height); ctx.globalAlpha = 1;
    }
  }
  function clipWater(ctx, waterline) {
    ctx.beginPath(); ctx.rect(0, Math.max(0, waterline), width, Math.max(0, height - waterline)); ctx.clip();
  }
  function drawLake(time, waterline) {
    if (waterline >= height) return;
    const ctx = context, remaining = Math.max(1, height - waterline);
    ctx.save(); clipWater(ctx, waterline);
    const lake = ctx.createLinearGradient(0, waterline, 0, height);
    lake.addColorStop(0, 'rgba(124,177,199,0)');
    lake.addColorStop(.055, 'rgba(139,187,206,.055)');
    lake.addColorStop(.55, 'rgba(116,173,193,.115)');
    lake.addColorStop(1, 'rgba(106,165,184,.16)');
    ctx.fillStyle = lake; ctx.fillRect(0, waterline, width, remaining);
    const sheen = ctx.createRadialGradient(width * .65, waterline + remaining * .35, 0,
      width * .65, waterline + remaining * .35, Math.max(width * .65, remaining));
    sheen.addColorStop(0, 'rgba(208,232,228,.18)'); sheen.addColorStop(1, 'rgba(208,232,228,0)');
    ctx.fillStyle = sheen; ctx.fillRect(0, waterline, width, remaining);

    // Broken, thin highlights move very slowly through the common water field.
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let row = 0; row < 13; row++) {
      const depth = (row + 1) / 14;
      const center = width * (.14 + ((row * .237) % .75));
      const length = width * (.19 + ((row * .171) % .28));
      const left = Math.max(-20, center - length * .5), right = Math.min(width + 20, center + length * .5);
      const baseY = waterline + depth * remaining;
      const gradient = ctx.createLinearGradient(left, 0, right, 0);
      gradient.addColorStop(0, 'rgba(255,255,255,0)');
      gradient.addColorStop(.25, `rgba(255,255,255,${.20 + depth * .08})`);
      gradient.addColorStop(.65, `rgba(255,255,255,${.12 + depth * .06})`);
      gradient.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.strokeStyle = gradient; ctx.lineWidth = .65 + depth * .25; ctx.beginPath();
      let first = true;
      for (let x = left; x <= right + 12; x += 12) {
        const xx = Math.min(x, right);
        const y = baseY + Math.sin(xx * .012 + time * .10 + row * .74) * (1.8 + depth * 1.1)
          + Math.sin(xx * .029 - time * .073 + row) * .60;
        if (first) { ctx.moveTo(xx, y); first = false; } else ctx.lineTo(xx, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  function readRipples(frame, motion) {
    activeRipples.length = 0;
    if (!motion) return;
    for (const ripple of frame.ripples || []) {
      if (activeRipples.length >= 6) break;
      if (!ripple || !Number.isFinite(ripple.x) || !Number.isFinite(ripple.y) || !Number.isFinite(ripple.age) || ripple.age < 0 || ripple.age > 4.2) continue;
      activeRipples.push({ x: ripple.x, y: ripple.y, age: ripple.age, radius: ripple.age * 175,
        weight: Math.exp(-ripple.age * .85) * clamp(number(ripple.strength, 1), 0, 1.5)
          * smoothstep(.025, .14, ripple.age) * (1 - smoothstep(3.5, 4.2, ripple.age)) });
    }
  }
  function drawRippleLight() {
    if (!activeRipples.length) return;
    const ctx = context;
    ctx.save(); ctx.strokeStyle = '#41748c';
    // These quiet rings can cross the whole field. No clipping or transform
    // moves the waterline, landscape or the controller's fixed architecture.
    for (const ripple of activeRipples) {
      if (ripple.radius < 1 || ripple.weight < .001) continue;
      ctx.globalAlpha = ripple.weight * .010; ctx.lineWidth = 3.2;
      ctx.beginPath(); ctx.arc(ripple.x, ripple.y, ripple.radius, 0, TAU); ctx.stroke();
      ctx.globalAlpha = ripple.weight * .080; ctx.lineWidth = .65;
      ctx.beginPath(); ctx.arc(ripple.x, ripple.y, ripple.radius, 0, TAU); ctx.stroke();
    }
    ctx.restore();
  }
  function render(frame) {
    assertUsable();
    if (!frame || !(frame.points instanceof Float32Array)) throw new TypeError('Profile frame.points must be a Float32Array.');
    if (!Number.isInteger(frame.count) || frame.count < 0 || frame.count * 8 > frame.points.length) throw new RangeError('Profile point count exceeds the stride-8 buffer.');
    const motion = !frame.reducedMotion;
    const time = motion ? number(frame.time) : 0;
    const city = clamp(number(frame.cityMix), 0, 1);
    const waterline = clamp(number(frame.waterline, height * .67), 0, height + 24);
    readRipples(frame, motion);
    reset(context, false);
    drawAtmosphere(frame, time, city);
    drawLake(time, waterline);
    drawRippleLight();
    // All marks are drawn once, after the background. In particular no text
    // replica or reflected copy is generated beneath the lake's fixed edge.
    drawPoints(frame);
    stats.renderedFrames++; stats.points = frame.count; stats.waterline = waterline;
  }
  function destroy() {
    if (stats.destroyed) return;
    stats.destroyed = true;
    canvas.removeEventListener('contextlost', onLost);
    canvas.removeEventListener('contextrestored', onRestored);
    activeRipples.length = 0;
  }
  return { engine: 'canvas2d', resize, render, destroy, get diagnostics() { return { ...stats }; } };
}
