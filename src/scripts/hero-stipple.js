import {createHeroStippleGeometry, HERO_STIPPLE_COLOR} from '../data/hero-stipple.js';
import {createStipplePaints, STIPPLE_FALLBACK_PALETTE} from '../data/closing-stipple.js';
import {stippleRadius} from '../data/water-stipple.js';
import {createPointFloatMotion} from './water-point-motion.js';

const mix = (a, b, t) => a + (b - a) * t;
const clamp = (value, high) => Math.max(0, Math.min(high, value));
function displacement(projected, reference, {a, b, c, d, tx, ty}) {
  return mix(mix(projected[a] - reference[a], projected[b] - reference[b], tx),
    mix(projected[c] - reference[c], projected[d] - reference[d], tx), ty);
}

/** Reuse the Hero's frame and projected water mesh; never create another clock. */
export function createHeroStippleSurface(canvas) {
  const context = canvas?.getContext('2d', {alpha: true});
  if (!context) throw new Error('Hero stippling requires Canvas 2D.');
  let destroyed = false, geometry = null, previousX, previousY, width = 0, height = 0;
  let groups = [], samples = [], paints = [], sizes = [], previousAppearance;
  const parent = canvas.parentElement;
  const floating = createPointFloatMotion();

  function prepare(frame, sampled) {
    const changed = !geometry || width !== frame.width || height !== frame.height
      || previousX !== frame.referenceX || previousY !== frame.referenceY;
    if (changed) {
      width = frame.width; height = frame.height;
      previousX = frame.referenceX; previousY = frame.referenceY;
      geometry = createHeroStippleGeometry(width, height);
      samples = geometry.points.map(point => {
        const gx = clamp((point.x - previousX[0]) / (previousX[1] - previousX[0]), frame.cols - 1);
        const gy = clamp((point.y - previousY[0]) / (previousY[frame.cols] - previousY[0]), frame.rows - 1);
        const col = Math.floor(gx), row = Math.floor(gy);
        const nextCol = Math.min(frame.cols - 1, col + 1), nextRow = Math.min(frame.rows - 1, row + 1);
        return {a: row * frame.cols + col, b: row * frame.cols + nextCol,
          c: nextRow * frame.cols + col, d: nextRow * frame.cols + nextCol, tx: gx - col, ty: gy - row,
          nearest: Math.round(gy) * frame.cols + Math.round(gx)};
      });
    }
    const count = frame.cols * frame.rows;
    const appearance = sampled?.palette?.length && sampled.palette.length <= 32
      && sampled.colorIndex?.length === count && sampled.radiusScale?.length === count ? sampled : null;
    if (!changed && previousAppearance === appearance) return;
    previousAppearance = appearance;
    const palette = appearance?.palette || STIPPLE_FALLBACK_PALETTE;
    paints = createStipplePaints(palette, HERO_STIPPLE_COLOR);
    groups = paints.map(() => []);
    sizes = geometry.points.map((point, index) => {
      const sample = samples[index].nearest;
      const shade = appearance ? Math.min(palette.length - 1, appearance.colorIndex[sample]) : point.fallbackShade;
      groups[point.band * palette.length + shade].push(index);
      const scale = appearance ? Math.max(.65, Math.min(1.6, appearance.radiusScale[sample])) : undefined;
      return stippleRadius(point, scale);
    });
    canvas.dataset.stipplePalette = appearance ? 'image' : 'water-fallback';
    canvas.dataset.stipplePoints = String(geometry.points.length);
    canvas.dataset.stippleTransitionHeight = String(geometry.transitionHeight);
  }

  function destroy() {
    destroyed = true; geometry = null; samples = []; groups = []; paints = []; sizes = [];
    previousAppearance = undefined;
    previousX = previousY = undefined;
    if (parent) delete parent.dataset.stippleReady;
  }

  function render(frame, appearance) {
    if (destroyed || !frame?.referenceX || !frame.referenceY || !frame.projectedX || !frame.projectedY
      || frame.cols < 2 || frame.rows < 2) return false;
    try {
      prepare(frame, appearance);
      context.setTransform(frame.dpr, 0, 0, frame.dpr, 0, 0);
      context.clearRect(0, 0, width, height);
      for (let group = 0; group < groups.length; group++) {
        if (!groups[group].length) continue;
        context.fillStyle = paints[group].color;
        context.globalAlpha = paints[group].alpha;
        context.beginPath();
        for (const index of groups[group]) {
          const point = geometry.points[index], sample = samples[index];
          const drift = floating.sample(point, frame.time);
          const x = point.x + drift.x + (point.motionGain ? displacement(frame.projectedX, frame.referenceX, sample) * point.motionGain : 0);
          const y = point.y + drift.y + (point.motionGain ? displacement(frame.projectedY, frame.referenceY, sample) * point.motionGain : 0);
          const r = sizes[index] * drift.radius;
          if (x + r < 0 || x - r > width || y + r < 0 || y - r > height) continue;
          context.moveTo(x + r, y); context.arc(x, y, r, 0, Math.PI * 2);
        }
        context.fill();
      }
      context.globalAlpha = 1; context.fillStyle = HERO_STIPPLE_COLOR;
      context.fillRect(0, geometry.solidY, width, height - geometry.solidY);
      canvas.dataset.stippleShape = 'circle';
      canvas.dataset.stippleStart = String(geometry.startY);
      canvas.dataset.stippleTime = frame.time.toFixed(3);
      if (parent) parent.dataset.stippleReady = 'true';
      return true;
    } catch (error) {
      destroy();
      console.warn('Hero is using its static point transition.', error);
      return false;
    }
  }
  return {render, destroy};
}
