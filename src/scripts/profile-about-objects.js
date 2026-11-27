import { makeSilkPoints, makeWillowAndPagodaPoints, makeThreeStrandsPoints } from './profile-about-object-models.js';

const SCENES = {
  letters: { points: makeSilkPoints, yaw: -.19, pitch: .08, scale: .43, drift: .14 },
  city: { points: makeWillowAndPagodaPoints, yaw: -.07, pitch: .11, scale: .41, heightScale: .54, drift: 0 },
  language: { points: makeThreeStrandsPoints, yaw: -.05, pitch: .07, scale: .44, drift: .13 },
};
const DESKTOP_POINT_COUNT = 40_000;
const COMPACT_POINT_COUNT = 32_768;
const geometry = new Map();
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const ease = (value) => {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
};

function loadGeometry(key, spec) {
  if (geometry.has(key)) return geometry.get(key);
  const value = spec.points();
  if (value.length < DESKTOP_POINT_COUNT) throw new RangeError(`Insufficient point density for ${key}`);
  value.sort((left, right) => Math.floor(left.x * 14) - Math.floor(right.x * 14) || left.y - right.y);
  geometry.set(key, value);
  return value;
}

/** Project the three models into the same responsive space for point-to-point morphs. */
export function createAboutObjects(box, contentWidth) {
  const compact = contentWidth <= 600;
  const count = compact ? COMPACT_POINT_COUNT : DESKTOP_POINT_COUNT;
  const shapes = Object.fromEntries(Object.entries(SCENES).map(([key, spec]) => {
    const landscape = key === 'city';
    const source = loadGeometry(key, spec);
    const chosen = Array.from({ length: count }, (_, index) => source[Math.floor((index + .5) / count * source.length)]);
    const points = new Float32Array(count * 4);
    const radii = new Float32Array(count);
    const kinds = new Uint8Array(count);
    const stiffness = new Float32Array(count);
    const flutterWeights = new Float32Array(count);
    const tones = new Float32Array(count);
    const scale = Math.min(box.width * spec.scale, box.height * (spec.heightScale ?? .42));
    const centerX = box.x + box.width * .5;
    const centerY = box.y + box.height * (key === 'city' ? .48 : .49);
    const wave = key === 'city' ? 1.23 : .83;
    const amplitude = key === 'city' ? .031 : .036;
    const sinPitch = Math.sin(spec.pitch), cosPitch = Math.cos(spec.pitch);
    let previousTime;

    chosen.forEach((point, index) => {
      const grain = point.variation ** 2;
      radii[index] = landscape
        ? (compact ? .51 : .63) + grain * (compact ? .52 : .70) + (point.lip ? .14 : 0)
        : (compact ? .43 : .48) + grain * (compact ? .47 : .55) + (point.lip ? .045 : 0);
      if (point.plane) kinds[index] = 3;
      else if (point.strand !== undefined) kinds[index] = 8 + point.strand;
      else if (landscape) kinds[index] = point.pagoda ? 8 : 1;
      else kinds[index] = point.tone > .94 && point.lip ? 10 : 8;
      stiffness[index] = point.plane ? .14 : landscape ? (point.pagoda ? .19 : .27 + point.loose * 1.32) : 1;
      flutterWeights[index] = key === 'letters' ? Math.sin(point.y * 5 + point.x * 2)
        : landscape ? point.loose * (1.3 + .65 * Math.sin(point.x * 8 + point.z * 5)) : (point.strand - 1) * Math.sin(point.x * 4);
      if (landscape) tones[index] = Math.min(1, point.ink * (.86 + point.variation * .14));
      else {
        const density = point.plane ? .13 + point.variation * .12 : .66 + point.variation * .34;
        tones[index] = density * (1 - point.loose * .56);
      }
    });

    function update(time, moving) {
      const seconds = moving ? time : 0;
      if (previousTime === seconds) return;
      previousTime = seconds;
      const yaw = spec.yaw + Math.sin(seconds * .52) * spec.drift;
      const sinYaw = Math.sin(yaw), cosYaw = Math.cos(yaw);
      const flutter = Math.sin(seconds * wave) * amplitude;
      for (let i = 0; i < count; i++) {
        const p = chosen[i], at = i * 4;
        const x = p.x + flutter * flutterWeights[i];
        const z = p.z * cosYaw - x * sinYaw;
        const vertical = p.y * cosPitch - z * sinPitch;
        const depth = z * cosPitch + p.y * sinPitch;
        const perspective = 4.3 / (4.3 - depth);
        let shade = 1;
        if (!landscape && !p.plane) {
          const facing = (p.nz * cosYaw - p.nx * sinYaw) * cosPitch + p.ny * sinPitch;
          const edge = ease((facing + .45) / 1.28);
          shade = .13 + edge * .49 + ease((depth + .49) / 1.19) * .14;
        }
        points[at] = centerX + (x * cosYaw + p.z * sinYaw) * perspective * scale;
        points[at + 1] = centerY - vertical * perspective * scale;
        points[at + 2] = tones[i] * shade;
        points[at + 3] = depth;
      }
    }
    update(0, false);
    return [key, { points, radii, kinds, stiffness, update }];
  }));
  return { count, shapes };
}

/** One damped spring per point, driven by the existing About frame clock. */
export function createAboutObjectMotion(count) {
  const values = new Float32Array(count * 4);
  const offsets = { x: 0, y: 0 };
  const waves = [];
  const spread = 29;
  const outerEdge = 1.8 * spread;
  let pointer = null;
  let reach = 0, reachSquared = 0;
  let delta = 0, decay = 1, spring = 0;

  function step(dt, origin, ripples, time, influence) {
    delta = clamp(dt, 0, .04);
    decay = Math.exp(-delta * 14);
    spring = 146 * delta;
    pointer = origin;
    reach = influence;
    reachSquared = reach * reach;
    waves.length = 0;
    for (const ripple of ripples) {
      const age = time - ripple.t;
      if (age < 0 || age > 1.45) continue;
      const radius = age * 215;
      waves.push({ x: ripple.x, y: ripple.y, radius,
        low: Math.max(0, radius - outerEdge) ** 2, high: (radius + outerEdge) ** 2,
        strength: (1 - age / 1.45) * ripple.strength * 19 });
    }
  }

  function sample(index, x, y, flexibility) {
    const at = index * 4;
    if (delta && flexibility) {
      let forceX = 0, forceY = 0;
      if (pointer) {
        const dx = x - pointer.x, dy = y - pointer.y;
        const squared = dx * dx + dy * dy;
        if (squared < reachSquared) {
          const distance = Math.sqrt(squared);
          const pressure = ease(1 - distance / reach) * reach * .31 / Math.max(8, distance);
          forceX += dx * pressure;
          forceY += dy * pressure;
        }
      }
      for (const wave of waves) {
        const dx = x - wave.x, dy = y - wave.y;
        const squared = dx * dx + dy * dy;
        if (squared < wave.low || squared >= wave.high) continue;
        const distance = Math.sqrt(squared);
        const front = (distance - wave.radius) / spread;
        const force = Math.sin(front * 2.6) * ease(1 - Math.abs(front) / 1.8) * wave.strength / Math.max(8, distance);
        forceX += dx * force;
        forceY += dy * force;
      }
      if (forceX || forceY || values[at] || values[at + 1] || values[at + 2] || values[at + 3]) {
        for (let axis = 0; axis < 2; axis++) {
          const position = at + axis, velocity = position + 2;
          const force = axis ? forceY : forceX;
          const speed = (values[velocity] + (force * flexibility - values[position]) * spring) * decay;
          const offset = values[position] + speed * delta;
          const settled = !force && Math.abs(speed) < .003 && Math.abs(offset) < .003;
          values[velocity] = settled ? 0 : speed;
          values[position] = settled ? 0 : offset;
        }
      }
    }
    offsets.x = values[at]; offsets.y = values[at + 1];
    return offsets;
  }
  return { step, reset() { values.fill(0); }, sample };
}
