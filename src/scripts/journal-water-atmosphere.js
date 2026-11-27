/**
 * A section-wide water atmosphere. The collection owns the only animation clock;
 * this compositor borrows its frame and never schedules animation on its own.
 */
const TAU = Math.PI * 2;
const MAX_POINTS = 1000;
const MAX_PULSES = 5;
const PULSE_LIFETIME = 4.8;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const random = seed => {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
};

export function createJournalWaterAtmosphere(section, canvas, collection) {
  if (!(canvas instanceof HTMLCanvasElement) || !section || !collection) return null;
  let context;
  try { context = canvas.getContext('2d', {alpha: true}); } catch { return null; }
  if (!context) return null;

  let width = 0, height = 0, dpr = 1, originX = 0, originY = 0;
  let points = [], quietAreas = [], pulses = [], edgeMask = null;
  let time = null, frames = 0, lastDiagnostic = -1, totalPulses = 0;
  let destroyed = false, failed = false, ready = false;
  let sampleOffset = {x: 0, y: 0}, backgroundOffset = 0;

  function diagnostics(force = false) {
    const tick = Math.floor((time ?? 0) * 4);
    if (!force && tick === lastDiagnostic) return;
    lastDiagnostic = tick;
    section.dataset.journalWaterReady = String(ready);
    section.dataset.journalWaterFrames = String(frames);
    section.dataset.journalWaterTime = (time ?? 0).toFixed(3);
    section.dataset.journalWaterPoints = String(points.length);
    section.dataset.journalWaterWidth = String(Math.round(width));
    section.dataset.journalWaterHeight = String(Math.round(height));
    section.dataset.journalWaterDpr = String(dpr);
    section.dataset.journalWaterPulseCount = String(pulses.length);
    section.dataset.journalWaterPulses = String(totalPulses);
    section.dataset.journalWaterSampleOffset = `${sampleOffset.x.toFixed(2)},${sampleOffset.y.toFixed(2)}`;
    section.dataset.journalWaterBackgroundOffset = backgroundOffset.toFixed(2);
  }

  function disable() {
    failed = true; ready = false;
    section.dataset.journalWaterFallback = 'draw-failed';
    try { context.clearRect(0, 0, canvas.width, canvas.height); } catch { /* The ordinary section remains. */ }
    diagnostics(true);
  }

  function quietness(x, y) {
    let value = 1;
    for (const area of quietAreas) {
      const dx = Math.max(area.left - x, 0, x - area.right);
      const dy = Math.max(area.top - y, 0, y - area.bottom);
      // A soft halo around real text leaves ample dots in the open water.
      value = Math.min(value, .18 + .82 * clamp(Math.hypot(dx, dy) / 34, 0, 1));
    }
    return value;
  }

  function buildPoints() {
    const spacing = Math.max(29, Math.sqrt(width * height / 860));
    const columns = Math.ceil(width / spacing) + 2, rows = Math.ceil(height / spacing) + 2;
    points = [];
    for (let row = 0; row < rows && points.length < MAX_POINTS; row++) {
      for (let col = 0; col < columns && points.length < MAX_POINTS; col++) {
        const seed = row * 173 + col * 13 + 47;
        if (random(seed + 9) < .08) continue;
        const x = (col - .55 + (row % 2) * .3 + (random(seed) - .5) * .8) * spacing;
        const y = (row - .5 + (random(seed + 1) - .5) * .8) * spacing;
        points.push({x, y, u: clamp(x / width, 0, 1), v: clamp(y / height, 0, 1),
          phase: random(seed + 2) * TAU, drift: .65 + random(seed + 3) * .7,
          radius: .7 + random(seed + 4) * .9,
          opacity: (.22 + random(seed + 5) * .22) * quietness(x, y)});
      }
    }
  }

  // The collection's cloth mesh is sampled in normalized section space so the
  // same wave reaches the heading-side water, with no second simulation.
  function clothOffset(point, frame) {
    if (frame.cols < 2 || frame.rows < 2) return {x: 0, y: 0};
    const col = Math.round(point.u * (frame.cols - 1));
    const row = Math.round(point.v * (frame.rows - 1));
    const at = row * frame.cols + col;
    return {
      x: clamp((frame.projectedX[at] - frame.referenceX[at]) * .18, -9, 9),
      y: clamp((frame.projectedY[at] - frame.referenceY[at]) * .18, -9, 9),
    };
  }

  function waveY(x, band, underside = false) {
    const u = x / Math.max(1, width);
    const phase = band * 2.05;
    const drift = Math.sin(time * .19 + phase) * Math.min(24, height * .035);
    const rippleSwell = pulses.reduce((sum, pulse) => {
      const age = time - pulse.born;
      const distance = Math.abs(x - pulse.x);
      const front = distance - age * 145;
      return sum + Math.sin(front * .018) * Math.exp(-front * front / 14000)
        * Math.exp(-age * .7) * pulse.strength * 12;
    }, 0);
    return height * (.2 + band * .28) + drift
      + Math.sin(u * TAU * .72 - time * .12 + phase) * height * .075
      + Math.cos(u * TAU * 1.22 + time * .085 + phase) * height * .022
      + rippleSwell + (underside ? height * (.14 + .025 * Math.sin(u * TAU + phase + time * .08)) : 0);
  }

  function drawPlanes() {
    const colors = ['#b8d2ea', '#d9e8f3', '#b8d2ea'];
    const segments = 32, overscan = 40;
    for (let band = 0; band < 3; band++) {
      context.fillStyle = colors[band];
      context.globalAlpha = band === 1 ? .4 : .28;
      context.beginPath();
      for (let i = 0; i <= segments; i++) {
        const x = -overscan + (width + overscan * 2) * i / segments;
        const y = waveY(x, band);
        if (i) context.lineTo(x, y); else context.moveTo(x, y);
      }
      for (let i = segments; i >= 0; i--) {
        const x = -overscan + (width + overscan * 2) * i / segments;
        context.lineTo(x, waveY(x, band, true));
      }
      context.closePath(); context.fill();
    }
    backgroundOffset = waveY(width * .3, 0) - height * .2;
  }

  function drawDots(frame) {
    context.fillStyle = '#5f83c5';
    let index = 0;
    for (const point of points) {
      const cloth = clothOffset(point, frame);
      // Broad, slow currents and local drift are deliberately out of phase with
      // the planes. No point wraps across an edge or jumps to another position.
      let dx = Math.sin(time * .23 + point.v * 5 + point.phase * .15) * 10
        + Math.cos(time * .13 * point.drift + point.phase) * 3 + cloth.x;
      let dy = Math.cos(time * .17 + point.u * 5.2 + point.phase * .12) * 8
        + Math.sin(time * .21 * point.drift + point.phase) * 2.5 + cloth.y;
      let crest = 0;
      for (const pulse of pulses) {
        const age = time - pulse.born;
        const px = point.x - pulse.x, py = point.y - pulse.y;
        const distance = Math.hypot(px, py), front = distance - age * 145;
        const envelope = Math.exp(-front * front / (2 * 38 * 38)) * Math.exp(-age * .7);
        const displacement = Math.sin(front * .065) * envelope * pulse.strength * 13;
        dx += px / Math.max(1, distance) * displacement;
        dy += py / Math.max(1, distance) * displacement;
        crest += envelope * pulse.strength;
      }
      const shimmer = .9 + Math.sin(time * .18 + point.u * 3 - point.v * 4) * .1;
      const radius = point.radius * (1 + Math.min(.22, crest * .12));
      context.globalAlpha = clamp(point.opacity * shimmer + crest * .025, 0, .52);
      context.beginPath(); context.arc(point.x + dx, point.y + dy, radius, 0, TAU); context.fill();
      if (index++ === Math.floor(points.length * .4)) sampleOffset = {x: dx, y: dy};
    }
  }

  return {
    resize(nextDpr = 1) {
      if (destroyed || failed) return;
      try {
        const sectionRect = section.getBoundingClientRect();
        const collectionRect = collection.getBoundingClientRect();
        width = sectionRect.width; height = sectionRect.height;
        dpr = clamp(Number(nextDpr) || 1, 1, 2);
        originX = collectionRect.left - sectionRect.left;
        originY = collectionRect.top - sectionRect.top;
        const pixelWidth = Math.max(1, Math.round(width * dpr));
        const pixelHeight = Math.max(1, Math.round(height * dpr));
        if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
        if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
        quietAreas = [...section.querySelectorAll('.journal-intro h2, .journal-intro > .inline-link, .fc-card-copy')]
          .map(element => {
            const box = element.getBoundingClientRect();
            return {left: box.left - sectionRect.left - 7, right: box.right - sectionRect.left + 7,
              top: box.top - sectionRect.top - 5, bottom: box.bottom - sectionRect.top + 5};
          });
        if (width && height) {
          buildPoints();
          edgeMask = context.createLinearGradient(0, 0, 0, height);
          edgeMask.addColorStop(0, 'rgba(255,255,255,0)');
          edgeMask.addColorStop(.1, '#fff'); edgeMask.addColorStop(.9, '#fff');
          edgeMask.addColorStop(1, 'rgba(255,255,255,0)');
        }
        diagnostics(true);
      } catch { disable(); }
    },
    pulse(x, y, strength = .65) {
      if (destroyed || failed || time === null) return;
      pulses.push({x: x + originX, y: y + originY, strength: clamp(strength, 0, 1.5), born: time});
      if (pulses.length > MAX_PULSES) pulses.shift();
      totalPulses++; diagnostics(true);
    },
    clearRipples() { pulses = []; diagnostics(true); },
    render(frame) {
      if (destroyed || failed || !width || !height) return;
      try {
        time = frame.time;
        pulses = pulses.filter(pulse => time - pulse.born < PULSE_LIFETIME);
        context.setTransform(dpr, 0, 0, dpr, 0, 0);
        context.globalCompositeOperation = 'source-over';
        context.globalAlpha = 1; context.clearRect(0, 0, width, height);
        drawPlanes(); drawDots(frame);
        // Fade the whole composition into the surrounding page without a hard
        // section edge; the text and interactive list remain separate HTML.
        if (edgeMask) {
          context.globalCompositeOperation = 'destination-in';
          context.globalAlpha = 1; context.fillStyle = edgeMask; context.fillRect(0, 0, width, height);
        }
        context.globalCompositeOperation = 'source-over'; context.globalAlpha = 1;
        ready = true; frames++; diagnostics();
      } catch { disable(); }
    },
    getState() {
      return {ready, failed, frames, time: time ?? 0, width, height, dpr, points: points.length,
        pulses: pulses.length, totalPulses, sampleOffset: {...sampleOffset}, backgroundOffset};
    },
    destroy() {
      destroyed = true; ready = false; points = []; quietAreas = []; pulses = []; edgeMask = null;
      try { context.clearRect(0, 0, canvas.width, canvas.height); } catch { /* Already unavailable. */ }
      for (const key of Object.keys(section.dataset)) if (key.startsWith('journalWater')) delete section.dataset[key];
    },
  };
}
