/**
 * Quiet West Lake layers for the profile's Hangzhou scene.
 *
 * Geometry is deterministic and contains no animation or browser dependencies.
 * Call again after resizing or changing the camera; draw hills back to front.
 * Colors are normalized RGB. Hill polygons and triangles are in CSS pixels.
 *
 * additionalPoints use [x, y, z, alpha, kind, flex]. Their world positions have
 * already been recomposed for the narrow layout: pass them DIRECTLY to the
 * supplied projector, not through the original model's scenePoint() again.
 * All added points have kind=4 / flex=0, so they remain fixed.
 */

const TAU = Math.PI * 2;

function gaussian(x, center, spread) {
  const distance = (x - center) / spread;
  return Math.exp(-distance * distance);
}

function random(index, salt = 0) {
  const value = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453123;
  return value - Math.floor(value);
}

/**
 * A strip, rather than a triangle fan, preserves the concave hill silhouette.
 * Both contour arrays run from left to right with matching x coordinates.
 */
function hillStrip(id, upper, lower, color, opacity) {
  const triangles = new Float32Array((upper.length - 1) * 12);
  let offset = 0;
  for (let i = 0; i < upper.length - 1; i++) {
    const vertices = [upper[i], lower[i], upper[i + 1],
      upper[i + 1], lower[i], lower[i + 1]];
    for (const vertex of vertices) {
      triangles[offset++] = vertex[0];
      triangles[offset++] = vertex[1];
    }
  }
  return {
    id,
    points: [...upper, ...lower.slice().reverse()],
    triangles,
    color,
    opacity,
  };
}

function sampleLayer(id, start, end, count, top, bottom, color, opacity) {
  const upper = [], lower = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const x = start + (end - start) * t;
    upper.push([x, top(t, x)]);
    lower.push([x, bottom(t, x)]);
  }
  return hillStrip(id, upper, lower, color, opacity);
}

/**
 * @param {number} width CSS-pixel width of the drawing surface.
 * @param {number} height CSS-pixel height of the drawing surface.
 * @param {(x:number,y:number,z:number)=>ArrayLike<number>} projector
 *   Fixed world-to-pixel projection, before the model's compact scenePoint map.
 * @param {{compact?:boolean, feet?:Array<Array<number>>}} [options] Use the same compact camera as the model.
 * @returns {{
 *   hills:Array<{id:string,points:Array<Array<number>>,triangles:Float32Array,
 *     color:Array<number>,opacity:number}>,
 *   additionalPoints:Array<Array<number>>,
 *   waterlineY:number, foreground:Array<Array<number>>
 * }}
 */
export function makeLandscape(width, height, projector, {compact = width <= 600, feet: placedFeet} = {}) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { hills: [], additionalPoints: [], waterlineY: 0, foreground: [] };
  }
  if (typeof projector !== 'function') {
    throw new TypeError('makeLandscape requires a world-to-pixel projector.');
  }

  const objectScale = compact ? 0.84 : 1;
  const center = compact ? [0.72, 0, -2.1] : [1.55, 0, -2.5];
  const base = projector(...center);
  const up = projector(center[0], 1, center[2]);
  const right = projector(center[0] + 1, 0, center[2]);
  if (![base[0], base[1], up[1], right[0]].every(Number.isFinite)) {
    throw new RangeError('The landscape projector returned non-finite coordinates.');
  }

  const unitY = Math.max(1, Math.abs(base[1] - up[1])) * objectScale;
  const unitX = Math.max(1, Math.abs(right[0] - base[0])) * objectScale;
  const groundY = base[1];
  const waterlineY = Math.min(height, groundY + unitY * 0.28);
  const divisions = Math.max(72, Math.min(160, Math.ceil(width / 8)));
  const start = -width * 0.06, end = width * 1.06;
  const hills = [];

  // The horizon is broad and rounded. No triangular peaks, moving contours,
  // island outline around the foreground, or closed pond perimeter are added.
  hills.push(sampleLayer(
    'far-hills', start, end, divisions,
    t => groundY - unitY * (1.02 + 0.12
      + 0.92 * gaussian(t, 0.08, 0.20)
      + 0.25 * gaussian(t, 0.43, 0.11)
      + 1.08 * gaussian(t, 0.79, 0.25)),
    () => waterlineY,
    [0.40, 0.58, 0.72], 0.12,
  ));

  hills.push(sampleLayer(
    'middle-hills', start, end, divisions,
    t => groundY - unitY * (0.40 + 0.10
      + 0.56 * gaussian(t, 0.10, 0.25)
      + 0.86 * gaussian(t, 0.65, 0.23)
      + 0.45 * gaussian(t, 1.08, 0.22)),
    () => waterlineY,
    [0.32, 0.51, 0.63], 0.13,
  ));

  // A quiet wooded bank gives the tall tower a landscape to rise from.
  // Small canopy irregularities belong to the fixed silhouette, not a wave.
  hills.push(sampleLayer(
    'wooded-bank', start, end, divisions,
    t => {
      const canopy = 0.022 * Math.sin(t * TAU * 29)
        + 0.014 * Math.sin(t * TAU * 47 + 0.9);
      const profile = 0.09 + 0.20 * gaussian(t, 0.19, 0.17)
        + 0.34 * gaussian(t, 0.62, 0.24)
        + 0.16 * gaussian(t, 1.00, 0.19);
      return groundY - unitY * (profile + canopy);
    },
    () => waterlineY,
    [0.28, 0.47, 0.53], 0.12,
  ));

  const halfMound = unitX * 3.08;
  const moundBase = groundY + unitY * 0.17;
  hills.push(sampleLayer(
    'tower-grove', base[0] - halfMound, base[0] + halfMound, 96,
    t => {
      const dome = Math.pow(Math.sin(Math.PI * t), 1.22);
      const canopy = 0.035 * Math.sin(t * TAU * 13 + 0.7)
        + 0.019 * Math.sin(t * TAU * 23);
      return moundBase - unitY * dome * (0.60 + canopy);
    },
    t => moundBase + unitY * 0.055 * Math.sin(Math.PI * t),
    [0.25, 0.45, 0.49], 0.19,
  ));

  // A sparse, rigid point texture joins the grove to the existing dotted
  // model. It stays low enough that the pagoda's continuous body reads clearly.
  const additionalPoints = [];
  for (let i = 0; i < 288; i++) {
    const u = (i + 0.28 + random(i, 1) * 0.44) / 288;
    const dome = Math.pow(Math.sin(Math.PI * u), 1.18);
    const x = 1.55 + (u - 0.5) * 5.7;
    const y = 0.045 + dome * (0.10 + random(i, 2) * 0.50);
    const z = -2.88 + (random(i, 3) - 0.5) * 0.52;
    const alpha = (0.13 + random(i, 4) * 0.16) * (0.50 + dome * 0.50);
    const position = compact
      ? [0.72 + (x - 1.55) * 0.84, y * 0.84, -2.1 + (z + 2.5) * 0.84]
      : [x, y, z];
    additionalPoints.push([...position, alpha, 4, 0]);
  }

  // A foreground water bank covers the exposed feet, without moving any
  // architecture or tree geometry. Follow each object's actual ground plane.
  const feet = placedFeet || (compact ? [[-1.68, 0, -.8], [.72, 0, -2.1], [2.35, 0, -.5]]
    : [[-3.55, 0, -1.1], [1.55, 0, -2.5], [4.7, 0, -.45]]).map(p => projector(...p));
  const crests = feet.map((p, i) => [p[0], p[1] - unitY * (i === 1 ? .55 : .45)]);
  const anchors = [[start, crests[0][1] + unitY * .12], ...crests, [end, crests[2][1] + unitY * .14]];
  const foreground = [];
  for (let i = 0; i <= divisions; i++) {
    const x = start + (end - start) * i / divisions;
    let segment = 0;
    while (segment < anchors.length - 2 && x > anchors[segment + 1][0]) segment++;
    const a = anchors[segment], b = anchors[segment + 1];
    const t = Math.max(0, Math.min(1, (x - a[0]) / Math.max(1, b[0] - a[0])));
    const ease = t * t * (3 - 2 * t);
    foreground.push([x, a[1] + (b[1] - a[1]) * ease]);
  }
  foreground.push([end, height], [start, height]);
  return { hills, additionalPoints, waterlineY, foreground };
}
