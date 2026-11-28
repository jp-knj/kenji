import {createHeroStippleGeometry, HERO_STIPPLE_COLOR} from '../data/hero-stipple.js';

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
  let groups = [], samples = [];
  const parent = canvas.parentElement;

  function prepare(frame) {
    if (geometry && width === frame.width && height === frame.height
      && previousX === frame.referenceX && previousY === frame.referenceY) return;
    width = frame.width; height = frame.height;
    previousX = frame.referenceX; previousY = frame.referenceY;
    geometry = createHeroStippleGeometry(width, height);
    groups = geometry.paints.map(() => []);
    samples = geometry.points.map((point, index) => {
      groups[point.group].push(index);
      const gx = clamp((point.x - previousX[0]) / (previousX[1] - previousX[0]), frame.cols - 1);
      const gy = clamp((point.y - previousY[0]) / (previousY[frame.cols] - previousY[0]), frame.rows - 1);
      const col = Math.floor(gx), row = Math.floor(gy);
      const nextCol = Math.min(frame.cols - 1, col + 1), nextRow = Math.min(frame.rows - 1, row + 1);
      return {a: row * frame.cols + col, b: row * frame.cols + nextCol,
        c: nextRow * frame.cols + col, d: nextRow * frame.cols + nextCol, tx: gx - col, ty: gy - row};
    });
  }

  function destroy() {
    destroyed = true; geometry = null; samples = []; groups = [];
    previousX = previousY = undefined;
    if (parent) delete parent.dataset.stippleReady;
  }

  function render(frame) {
    if (destroyed || !frame?.referenceX || !frame.referenceY || !frame.projectedX || !frame.projectedY
      || frame.cols < 2 || frame.rows < 2) return false;
    try {
      prepare(frame);
      context.setTransform(frame.dpr, 0, 0, frame.dpr, 0, 0);
      context.clearRect(0, 0, width, height);
      for (let group = 0; group < groups.length; group++) {
        if (!groups[group].length) continue;
        context.fillStyle = geometry.paints[group].color;
        context.globalAlpha = geometry.paints[group].alpha;
        context.beginPath();
        for (const index of groups[group]) {
          const point = geometry.points[index], sample = samples[index];
          const x = point.x + (point.motionGain ? displacement(frame.projectedX, frame.referenceX, sample) * point.motionGain : 0);
          const y = point.y + (point.motionGain ? displacement(frame.projectedY, frame.referenceY, sample) * point.motionGain : 0);
          const r = point.halfSize;
          if (x + r < 0 || x - r > width || y + r < 0 || y - r > height) continue;
          if (point.shape === 'circle') {
            context.moveTo(x + r, y); context.arc(x, y, r, 0, Math.PI * 2);
          } else context.rect(x - r, y - r, r * 2, r * 2);
        }
        context.fill();
      }
      context.globalAlpha = 1; context.fillStyle = HERO_STIPPLE_COLOR;
      context.fillRect(0, geometry.solidY, width, height - geometry.solidY);
      canvas.dataset.stippleShape = 'circle-to-square';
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
