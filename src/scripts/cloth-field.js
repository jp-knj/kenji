/**
 * A dotted textile with a slow travelling fold and finite radial impulses.
 * Canvas pixels are decorative; navigation and controls remain ordinary HTML.
 */
import {createWaterPointMotion} from './water-point-motion.js';

const TAU = Math.PI * 2;
const MAX_RIPPLES = 5;
const RIPPLE_LIFETIME = 3.6;
const FRAME_INTERVAL = 1000 / 30 - .4;
const HERO_OVERSCAN = 64;
const HERO_MATERIAL_UNIT = 180;
const MAX_HERO_POINTS = 9000;
const MAX_HERO_PIXELS = 3_000_000;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const grain = (col, row, seed) => {
  let value = Math.imul(col + 1, 374761393) ^ Math.imul(row + 1, 668265263) ^ seed;
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
};

export function mountClothField(canvas, {
  interactionElement = canvas,
  visibilityElement = canvas,
  color = '#1515b5',
  density = 76,
  coverage = 'cloth',
  fineWater = false,
  drawPoints = true,
  getAppearance,
  onFrame,
} = {}) {
  if (!(canvas instanceof HTMLCanvasElement)) throw new TypeError('A canvas is required.');
  const ctx = canvas.getContext('2d', {alpha: true});
  if (!ctx) throw new Error('Canvas 2D is not available.');

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const controller = new AbortController();
  const listen = (target, name, handler, options = {}) => target.addEventListener(name, handler, {
    ...options, signal: controller.signal,
  });
  const ripples = [];
  const heroCoverage = coverage === 'hero';
  const water = heroCoverage && fineWater ? createWaterPointMotion() : null;
  const rippleLifetime = heroCoverage ? 4.8 : RIPPLE_LIFETIME;
  let heads = new Int32Array(8);
  let width = 0, height = 0, dpr = 1, cols = 0, rows = 0, count = 0;
  let projectedX = new Float32Array(0), projectedY = new Float32Array(0);
  let imageProjectedX, imageProjectedY;
  let referenceX = new Float32Array(0), referenceY = new Float32Array(0);
  let radii = new Float32Array(0), next = new Int32Array(0);
  let grainX, grainY, grainScale;
  let depthBins = new Uint8Array(0), lastAppearance = undefined;
  let materialSpanX = 3.2, materialSpanY = 1.96, heroSpacing = 16;
  let time = 0, raf = 0, lastFrame = 0, frames = 0, lastDiagnostics = 0;
  let motion = !reduced.matches, explicitMotion = false, visible = true, destroyed = false;
  let lastMove = -Infinity, lastPointerX = 0, lastPointerY = 0;
  let lastInput = 'idle';
  let callbackErrorReported = false;
  let appearanceErrorReported = false;
  const fallbackPalette = [{color, alpha: 1}];

  const canDraw = () => !destroyed && visible && !document.hidden && width > 0 && height > 0;
  const request = () => { if (!raf && canDraw()) raf = requestAnimationFrame(frame); };

  function diagnostics() {
    canvas.dataset.clothMotion = motion ? 'on' : 'off';
    canvas.dataset.clothFrames = String(frames);
    canvas.dataset.clothRipples = String(ripples.length);
    canvas.dataset.clothPoints = String(count);
    canvas.dataset.clothLastInput = lastInput;
    canvas.dataset.clothTime = time.toFixed(3);
    canvas.dataset.clothCoverage = heroCoverage ? 'hero' : 'cloth';
    if (count) {
      const sample = Math.floor(rows / 2) * cols + Math.floor(cols / 2);
      canvas.dataset.clothSampleOffset = `${(projectedX[sample] - referenceX[sample]).toFixed(2)},${(projectedY[sample] - referenceY[sample]).toFixed(2)}`;
    }
  }

  function buildGrid() {
    const base = clamp(Math.round(Number(density) || 76), 44, 96);
    if (heroCoverage) {
      const spanX = width + HERO_OVERSCAN * 2;
      const spanY = height + HERO_OVERSCAN * 2;
      heroSpacing = (water ? 12 : 16) * 76 / base;
      cols = Math.ceil(spanX / heroSpacing) + 1;
      rows = Math.ceil(spanY / heroSpacing) + 1;
      while (cols * rows > MAX_HERO_POINTS) {
        heroSpacing *= Math.sqrt(cols * rows / MAX_HERO_POINTS) * 1.01;
        cols = Math.ceil(spanX / heroSpacing) + 1;
        rows = Math.ceil(spanY / heroSpacing) + 1;
      }
      // The same physical scale on both axes keeps a wave circular in portrait.
      materialSpanX = spanX / HERO_MATERIAL_UNIT;
      materialSpanY = spanY / HERO_MATERIAL_UNIT;
    } else {
      cols = width < 600 ? Math.round(base * .82) : base;
      rows = Math.round(cols * .64);
      materialSpanX = 3.2;
      materialSpanY = 1.96;
    }
    count = cols * rows;
    projectedX = new Float32Array(count);
    projectedY = new Float32Array(count);
    imageProjectedX = heroCoverage ? new Float32Array(count) : undefined;
    imageProjectedY = heroCoverage ? new Float32Array(count) : undefined;
    referenceX = new Float32Array(count);
    referenceY = new Float32Array(count);
    radii = new Float32Array(count);
    next = new Int32Array(count);
    depthBins = new Uint8Array(count);
    if (water) {
      grainX = new Float32Array(count);
      grainY = new Float32Array(count);
      grainScale = new Float32Array(count);
      for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
        const i = row * cols + col;
        grainX[i] = (grain(col, row, 0x6f25ae71) - .5) * 4.4;
        grainY[i] = (grain(col, row, 0x256ea183) - .5) * 4.4;
        grainScale[i] = .72 + grain(col, row, 0x1e3ca47f) * .42;
      }
    }
    projectGrid(0, false, referenceX, referenceY, false);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < count; i++) {
      minX = Math.min(minX, referenceX[i]); minY = Math.min(minY, referenceY[i]);
      maxX = Math.max(maxX, referenceX[i]); maxY = Math.max(maxY, referenceY[i]);
    }
    canvas.dataset.clothCols = String(cols);
    canvas.dataset.clothRows = String(rows);
    canvas.dataset.clothReferenceBounds = [minX, minY, maxX, maxY].map(value => value.toFixed(1)).join(',');
  }

  // The layers share reference coordinates and a clock. Hero motion produces
  // separate destinations for the photograph and dots on each frame.
  function projectGrid(sampleTime, includeRipples, outX, outY, updateDots) {
    if (heroCoverage) {
      projectHeroGrid(sampleTime, includeRipples, outX, outY, updateDots);
      return;
    }
    const scale = Math.min(width * .275, height * .455);
    // Broader desktop viewports reveal a wider textile; the phone view keeps
    // enough vertical presence without clipping the outer folds.
    const scaleX = scale * clamp(width / height / 1.65, .96, 1.25);
    const scaleY = scale * (width / height < 1.4 ? 1.14 : 1);
    const baseDot = clamp(scale / cols * .41, .65, 1.75);
    const cy = Math.cos(-.22), sy = Math.sin(-.22);
    const cx = Math.cos(-.48), sx = Math.sin(-.48);
    const cz = Math.cos(-.055), sz = Math.sin(-.055);
    const breeze = sampleTime * .16;
    // Keep the initial folds while softening only their travelling motion.
    const drift = (phase, rate, amplitude) => {
      const rest = Math.sin(phase);
      return (rest + (Math.sin(phase + breeze * rate) - rest) * .45) * amplitude;
    };

    for (let row = 0; row < rows; row++) {
      const v = row / (rows - 1), materialY = (v - .5) * 1.96;
      for (let col = 0; col < cols; col++) {
        const u = col / (cols - 1), materialX = (u - .5) * 3.2;
        const index = row * cols + col;
        let wave = 0;
        for (let r = 0; includeRipples && r < ripples.length; r++) {
          const ripple = ripples[r];
          const distance = Math.hypot(materialX - ripple.x, materialY - ripple.y);
          const front = distance - ripple.age * 1.12;
          const spread = .23 + ripple.age * .055;
          // A moving wave packet: its crest travels away from the touched point.
          wave += Math.sin(front * 10.5) * Math.exp(-front * front / (2 * spread * spread))
            * ripple.amplitude;
        }
        wave = .34 * Math.tanh(wave / .34);
        const x = materialX + drift(v * TAU, .45, .025) * Math.sin(u * Math.PI);
        const y = materialY + Math.cos(materialX * 1.65) * .14
          + drift(materialX * 2.4, 1, .055) + wave * .18;
        const z = drift(materialX * 2.75 + materialY * .82, 1, .36)
          + drift(materialX * 4.55 - materialY * 1.35, .67, .14)
          + materialY * materialY * .10 + wave;
        const x1 = x * cy + z * sy, z1 = -x * sy + z * cy;
        const y1 = y * cx - z1 * sx, z2 = y * sx + z1 * cx;
        const x2 = x1 * cz - y1 * sz, y2 = x1 * sz + y1 * cz;
        const perspective = 5.2 / (5.2 - z2);
        const depth = clamp((z2 + 1.1) / 2.2, 0, 1);
        outX[index] = width * .5 + x2 * scaleX * perspective;
        outY[index] = height * .5 + y2 * scaleY * perspective;
        if (updateDots) {
          radii[index] = baseDot * (.75 + depth * .52) * perspective;
          depthBins[index] = Math.min(7, Math.floor(depth * 8));
        }
      }
    }
  }

  // Full-bleed water has no floating textile boundary or perspective camera.
  // The dots undulate in front of a slower, independently drifting photograph.
  function projectHeroGrid(sampleTime, includeRipples, outX, outY, updateDots) {
    const spanX = width + HERO_OVERSCAN * 2;
    const spanY = height + HERO_OVERSCAN * 2;
    const baseDot = water
      ? clamp(.62 * Math.pow(heroSpacing / 12, .1), .56, .72)
      : clamp(1.18 * Math.pow(heroSpacing / 16, .1), 1.05, 1.32);
    // Overlapping long cycles give each layer a floating path of its own.
    const dotDriftX = Math.sin(sampleTime * .18) * 10 + (Math.cos(sampleTime * .09) - 1) * 2;
    const dotDriftY = Math.sin(sampleTime * .15) * 7
      + (Math.sin(sampleTime * .08 + .4) - Math.sin(.4)) * 2;
    const imageDriftX = -Math.sin(sampleTime * .13) * 22 + (Math.cos(sampleTime * .07) - 1) * 4;
    const imageDriftY = (Math.sin(sampleTime * .10 + .8) - Math.sin(.8)) * 8
      + Math.sin(sampleTime * .075) * 3;
    for (let row = 0; row < rows; row++) {
      const v = row / (rows - 1), materialY = (v - .5) * materialSpanY;
      for (let col = 0; col < cols; col++) {
        const u = col / (cols - 1), materialX = (u - .5) * materialSpanX;
        const index = row * cols + col;
        const phaseX = materialY * 1.1;
        const phaseY = materialX * 1.05;
        const crossX = materialX * .7 + materialY * .8;
        const crossY = materialY * .95 - materialX * .6;
        // Subtract the rest phase so t=0 is an exact rectangular reference grid.
        const swell = water?.sample(-HERO_OVERSCAN + u * spanX, -HERO_OVERSCAN + v * spanY, sampleTime, 1);
        const idleX = swell ? swell.x
          : dotDriftX + (Math.sin(phaseX + sampleTime * .42) - Math.sin(phaseX)) * 6.4
            + (Math.sin(crossX + sampleTime * .29) - Math.sin(crossX)) * 2.4;
        const idleY = swell ? swell.y
          : dotDriftY + (Math.sin(phaseY + sampleTime * .36) - Math.sin(phaseY)) * 7.2
            + (Math.sin(crossY + sampleTime * .27) - Math.sin(crossY)) * 2.2;
        let waveX = 0, waveY = 0;
        for (let r = 0; includeRipples && r < ripples.length; r++) {
          const ripple = ripples[r];
          const dx = materialX - ripple.x, dy = materialY - ripple.y;
          const distance = Math.hypot(dx, dy);
          if (distance < .00001) continue;
          const front = distance - ripple.age * 1.12;
          const spread = .23 + ripple.age * .055;
          const packet = Math.sin(front * 10.5)
            * Math.exp(-front * front / (2 * spread * spread)) * ripple.amplitude;
          waveX += packet * dx / distance;
          waveY += packet * dy / distance;
        }
        const magnitude = Math.hypot(waveX, waveY);
        // Fine water uses at most 6.16px of input displacement. Both modes
        // remain within the 64px overscan, including the independent photo.
        const displacement = magnitude > .00001
          ? (water ? 22 : 64) * .28 * Math.tanh(magnitude / .28) / magnitude : 0;
        outX[index] = -HERO_OVERSCAN + u * spanX + idleX + waveX * displacement;
        outY[index] = -HERO_OVERSCAN + v * spanY + idleY + waveY * displacement;
        if (updateDots) {
          // Different spatial scales, speeds and directions make the two idle
          // layers visible. Input waves reach the photo with a softer response.
          const photoIdleX = imageDriftX
            + (Math.sin(materialY * .45 - sampleTime * .16) - Math.sin(materialY * .45)) * 3.2;
          const photoIdleY = imageDriftY
            + (Math.sin(materialX * .38 + sampleTime * .12) - Math.sin(materialX * .38)) * 2.6;
          imageProjectedX[index] = -HERO_OVERSCAN + u * spanX + photoIdleX + waveX * displacement * .55;
          imageProjectedY[index] = -HERO_OVERSCAN + v * spanY + photoIdleY + waveY * displacement * .55;
          const light = Math.sin(materialX * .55 + materialY * .7 + sampleTime * .1);
          radii[index] = baseDot * (swell ? swell.radius : .99 + light * .035);
          depthBins[index] = clamp(Math.round(4.5 + light * .5), 0, 7);
        }
      }
    }
  }

  function draw() {
    if (drawPoints) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
    }
    projectGrid(time, true, projectedX, projectedY, true);

    const frameData = {width, height, dpr, cols, rows, projectedX, projectedY,
      imageProjectedX, imageProjectedY, referenceX, referenceY, time, motion, frames: frames + 1,
      coverage: heroCoverage ? 'hero' : 'cloth'};
    if (drawPoints) drawInk(frameData);
    frames++;
    if (typeof onFrame === 'function') {
      try {
        // Arrays are borrowed read-only buffers, reused until the next resize.
        onFrame(frameData);
        delete canvas.dataset.clothFrameError;
      } catch (error) {
        canvas.dataset.clothFrameError = 'true';
        if (!callbackErrorReported) console.error('Cloth image compositor failed.', error);
        callbackErrorReported = true;
      }
    }
  }

  function drawInk(frameData) {
    let appearance = null;
    if (typeof getAppearance === 'function') {
      try {
        const sampled = getAppearance(frameData);
        if (sampled?.palette?.length > 0 && sampled.palette.length <= 32
          && sampled.colorIndex?.length === count && sampled.radiusScale?.length === count) {
          appearance = sampled;
        }
      } catch (error) {
        if (!appearanceErrorReported) console.error('Cloth image sampling failed.', error);
        appearanceErrorReported = true;
      }
    }
    const palette = appearance?.palette || fallbackPalette;
    const paletteSize = palette.length;
    if (heads.length !== paletteSize * 8) heads = new Int32Array(paletteSize * 8);
    heads.fill(-1);
    for (let i = 0; i < count; i++) {
      const shade = appearance ? clamp(appearance.colorIndex[i], 0, paletteSize - 1) : 0;
      const group = depthBins[i] * paletteSize + shade;
      next[i] = heads[group]; heads[group] = i;
    }
    if (appearance !== lastAppearance) {
      canvas.dataset.clothMaterial = appearance ? 'image' : 'fallback';
      canvas.dataset.clothPaletteSize = String(paletteSize);
      canvas.dataset.clothPaletteStart = palette[0].color;
      canvas.dataset.clothPaletteEnd = palette[paletteSize - 1].color;
      lastAppearance = appearance;
    }

    // Keep the photo-derived palette stable while the dot layer moves freely.
    for (let bin = 0; bin < heads.length; bin++) {
      if (heads[bin] < 0) continue;
      const depth = Math.floor(bin / paletteSize) / 7;
      const tone = palette[bin % paletteSize];
      ctx.fillStyle = tone.color;
      ctx.globalAlpha = (appearance ? .50 + depth * .40 : .24 + depth * .69)
        * clamp(tone.alpha ?? 1, 0, 1) * (water ? .65 : 1);
      ctx.beginPath();
      for (let i = heads[bin]; i !== -1; i = next[i]) {
        // Jitter only the ink: the photo's UV grid stays rectangular and stable.
        const x = projectedX[i] + (water ? grainX[i] : 0);
        const y = projectedY[i] + (water ? grainY[i] : 0);
        const radius = radii[i] * (appearance ? clamp(appearance.radiusScale[i], .4, 2) : 1)
          * (water ? grainScale[i] : 1);
        ctx.moveTo(x + radius, y);
        ctx.arc(x, y, radius, 0, TAU);
      }
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function frame(now) {
    raf = 0;
    if (!canDraw()) { lastFrame = 0; return; }
    if (lastFrame && now - lastFrame < FRAME_INTERVAL) { request(); return; }
    const delta = lastFrame ? Math.min(.065, (now - lastFrame) / 1000) : 1 / 30;
    lastFrame = now;
    if (motion) time += delta;
    for (let i = ripples.length - 1; i >= 0; i--) {
      const ripple = ripples[i];
      ripple.age = time - ripple.born;
      if (ripple.age > rippleLifetime) { ripples.splice(i, 1); continue; }
      const tail = heroCoverage ? Math.min(1, (rippleLifetime - ripple.age) / .9) : 1;
      ripple.amplitude = .25 * ripple.strength * Math.exp(-ripple.age * (heroCoverage ? .48 : .62))
        * Math.min(1, ripple.age / .075) * tail;
    }
    draw();
    if (now - lastDiagnostics > 250) { diagnostics(); lastDiagnostics = now; }
    if (motion) request();
  }

  function addRipple(u, v, strength, source) {
    if (!motion || !canDraw()) return false;
    if (ripples.length === MAX_RIPPLES) ripples.shift();
    ripples.push({
      x: (clamp(u, 0, 1) - .5) * materialSpanX,
      y: (clamp(v, 0, 1) - .5) * materialSpanY,
      strength: clamp(strength, .1, 1.6), born: time, age: 0, amplitude: 0,
    });
    lastInput = source;
    canvas.dataset.clothOrigin = `${u.toFixed(3)},${v.toFixed(3)}`;
    diagnostics(); request();
    return true;
  }

  // Find the actual projected surface under the pointer, not a flat UV rectangle.
  function nearestPoint(clientX, clientY) {
    if (!count) return null;
    const box = canvas.getBoundingClientRect();
    const x = (clientX - box.left) * width / box.width;
    const y = (clientY - box.top) * height / box.height;
    let best = 0, bestDistance = Infinity;
    for (let row = 0; row < rows; row += 2) for (let col = 0; col < cols; col += 2) {
      const at = row * cols + col;
      const dx = projectedX[at] - x, dy = projectedY[at] - y;
      const distance = dx * dx + dy * dy;
      if (distance < bestDistance) { bestDistance = distance; best = at; }
    }
    const bestRow = Math.floor(best / cols), bestCol = best % cols;
    for (let row = Math.max(0, bestRow - 2); row <= Math.min(rows - 1, bestRow + 2); row++) {
      for (let col = Math.max(0, bestCol - 2); col <= Math.min(cols - 1, bestCol + 2); col++) {
        const at = row * cols + col;
        const dx = projectedX[at] - x, dy = projectedY[at] - y;
        const distance = dx * dx + dy * dy;
        if (distance < bestDistance) { bestDistance = distance; best = at; }
      }
    }
    if (bestDistance > Math.pow(Math.max(35, width * .055), 2)) return null;
    return {u: (best % cols) / (cols - 1), v: Math.floor(best / cols) / (rows - 1)};
  }

  function pointer(event, pressed) {
    if (!motion || !canDraw() || event.target.closest?.('a,button,input,select,textarea,summary')) return;
    const now = performance.now();
    const travel = Math.hypot(event.clientX - lastPointerX, event.clientY - lastPointerY);
    if (!pressed && (now - lastMove < 140 || travel < 7)) return;
    const point = nearestPoint(event.clientX, event.clientY);
    if (!point) return;
    lastMove = now;
    lastPointerX = event.clientX; lastPointerY = event.clientY;
    addRipple(point.u, point.v, pressed ? 1.15 : clamp(.24 + travel / 260, .24, .52),
      event.pointerType === 'touch' ? 'touch' : pressed ? 'press' : 'pointer');
  }

  function resize() {
    const box = canvas.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) return;
    const nextDpr = Math.min(window.devicePixelRatio || 1, 2,
      water ? Math.sqrt(MAX_HERO_PIXELS / (box.width * box.height)) : Infinity);
    const changed = width !== box.width || height !== box.height || dpr !== nextDpr;
    width = box.width; height = box.height; dpr = nextDpr;
    if (changed) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      buildGrid();
      // A resize may arrive while a tab or this surface is hidden. Keep its
      // geometry current, then let visibility resume the existing frame clock.
      if (canDraw()) { draw(); diagnostics(); }
    }
    request();
  }

  function setMotion(enabled, explicit = true) {
    if (destroyed) return false;
    if (explicit) explicitMotion = true;
    motion = Boolean(enabled);
    lastFrame = 0;
    if (motion) request();
    else { cancelAnimationFrame(raf); raf = 0; }
    diagnostics();
    canvas.dispatchEvent(new CustomEvent('clothmotionchange', {detail: {motion}, bubbles: true}));
    return motion;
  }

  listen(interactionElement, 'pointermove', event => pointer(event, false), {passive: true});
  listen(interactionElement, 'pointerdown', event => pointer(event, true), {passive: true});
  listen(document, 'visibilitychange', () => {
    lastFrame = 0;
    if (document.hidden) { cancelAnimationFrame(raf); raf = 0; }
    else request();
  });
  listen(reduced, 'change', () => {
    if (!explicitMotion) setMotion(!reduced.matches, false);
  });
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  const intersection = new IntersectionObserver(entries => {
    visible = entries[0].isIntersecting;
    lastFrame = 0;
    if (visible) request();
    else { cancelAnimationFrame(raf); raf = 0; }
  }, {rootMargin: '0px'});
  intersection.observe(visibilityElement);
  resize(); diagnostics();

  return {
    setMotion,
    // Consumers that composite HTML use this same throttled clock, including
    // one-off focus/image updates while continuous motion is paused.
    invalidate() {
      if (!canDraw()) return false;
      request();
      return true;
    },
    redraw() {
      if (!canDraw()) return false;
      draw();
      diagnostics();
      return true;
    },
    pulse(xNormalized = .5, yNormalized = .5, strength = 1) {
      return addRipple(xNormalized, yNormalized, strength, 'control');
    },
    pulseAt(clientX, clientY, strength = 1) {
      const point = nearestPoint(clientX, clientY);
      return point ? addRipple(point.u, point.v, strength, 'control') : false;
    },
    getState() {
      return {motion, reducedMotion: reduced.matches, width, height, points: count,
        frames, ripples: ripples.length, lastInput, visible, time,
        coverage: heroCoverage ? 'hero' : 'cloth'};
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
      controller.abort();
      resizeObserver.disconnect(); intersection.disconnect();
      ripples.length = 0;
    },
  };
}
