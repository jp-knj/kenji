import { makeSilkPoints, makeTwoShoresPoints, makeThreeStrandsPoints } from './profile-about-object-models.js';

const SCENES = {
  letters: { points: makeSilkPoints, yaw: -.19, pitch: .08, scale: .43, drift: .14 },
  city: { points: makeTwoShoresPoints, yaw: -.07, pitch: .15, scale: .35, drift: 0 },
  language: { points: makeThreeStrandsPoints, yaw: -.05, pitch: .07, scale: .44, drift: .13 },
};
const geometry = new Map();
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const ease = (value) => {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
};

function loadGeometry(key, spec) {
  if (geometry.has(key)) return geometry.get(key);
  const value = spec.points().sort((left, right) => Math.floor(left.x * 14) - Math.floor(right.x * 14) || left.y - right.y);
  geometry.set(key, value);
  return value;
}

/** Project the three models into the same responsive space for point-to-point morphs. */
export function createAboutObjects(box, contentWidth) {
  const compact = contentWidth <= 600;
  const count = compact ? 5600 : 8600;
  const shapes = Object.fromEntries(Object.entries(SCENES).map(([key, spec]) => {
    const source = loadGeometry(key, spec);
    const chosen = Array.from({ length: count }, (_, index) => source[Math.floor((index + .5) / count * source.length)]);
    const points = new Float32Array(count * 4);
    const radii = new Float32Array(count);
    const kinds = new Uint8Array(count);
    const stiffness = new Float32Array(count);
    const scale = Math.min(box.width * spec.scale, box.height * (key === 'city' ? .50 : .42));
    const centerX = box.x + box.width * .5;
    const centerY = box.y + box.height * (key === 'city' ? .48 : .49);

    chosen.forEach((point, index) => {
      radii[index] = (compact ? .77 : .82) + point.variation ** 2 * (compact ? .57 : .78) + (point.lip ? .08 : 0);
      if (point.plane) kinds[index] = 3;
      else if (point.strand !== undefined) kinds[index] = 8 + point.strand;
      else if (key === 'city') kinds[index] = point.cityDetail ? 9 : 1;
      else kinds[index] = point.tone > .94 && point.lip ? 10 : 8;
      stiffness[index] = point.plane ? 0 : key === 'city' && !point.loose ? .27 : 1;
    });

    function update(time, moving) {
      const seconds = moving ? time : 0;
      const yaw = spec.yaw + Math.sin(seconds * .52) * spec.drift;
      const sinYaw = Math.sin(yaw), cosYaw = Math.cos(yaw);
      const sinPitch = Math.sin(spec.pitch), cosPitch = Math.cos(spec.pitch);
      const fold = Math.sin(seconds * .83) * .036;
      const ripple = Math.sin(seconds * 1.23) * .031;
      for (let i = 0; i < count; i++) {
        const p = chosen[i], at = i * 4;
        const flutter = key === 'letters' ? fold * Math.sin(p.y * 5 + p.x * 2)
          : key === 'city' ? ripple * p.loose * 3 : fold * (p.strand - 1) * Math.sin(p.x * 4);
        const x = p.x + flutter;
        const z = p.z * cosYaw - x * sinYaw;
        const vertical = p.y * cosPitch - z * sinPitch;
        const depth = z * cosPitch + p.y * sinPitch;
        const perspective = 4.3 / (4.3 - depth);
        const facing = (p.nz * cosYaw - p.nx * sinYaw) * cosPitch + p.ny * sinPitch;
        const edge = ease((facing + .45) / 1.28);
        const light = .13 + edge * .49 + ease((depth + .49) / 1.19) * .14;
        points[at] = centerX + (x * cosYaw + p.z * sinYaw) * perspective * scale;
        points[at + 1] = centerY - vertical * perspective * scale;
        points[at + 2] = (p.plane ? .09 + p.variation * .12 : light * (.66 + p.variation * .34)) * (1 - p.loose * .56);
        points[at + 3] = depth;
      }
    }
    update(0, false);
    return [key, { points, radii, kinds, stiffness, update }];
  }));
  return { count, shapes };
}

/** A small damped spring for each point, sampled by the existing About frame loop. */
export function createAboutObjectMotion(count) {
  const values = new Float32Array(count * 4);
  const offsets = { x: 0, y: 0 };
  let delta = 0;
  let decay = 1;

  function sample(index, x, y, pointer, ripples, time, reach, flexibility) {
    const at = index * 4;
    if (delta && flexibility) {
      let forceX = 0, forceY = 0;
      if (pointer) {
        const dx = x - pointer.x, dy = y - pointer.y;
        const distance = Math.hypot(dx, dy);
        const pressure = ease(1 - distance / reach) * reach * .31;
        forceX += dx * pressure / Math.max(8, distance);
        forceY += dy * pressure / Math.max(8, distance);
      }
      for (const ripple of ripples) {
        const age = time - ripple.t;
        if (age < 0 || age > 1.45) continue;
        const dx = x - ripple.x, dy = y - ripple.y, distance = Math.hypot(dx, dy);
        const front = (distance - age * 215) / 29;
        if (Math.abs(front) >= 1.8) continue;
        const force = Math.sin(front * 2.6) * ease(1 - Math.abs(front) / 1.8) * (1 - age / 1.45) * ripple.strength * 19;
        forceX += dx * force / Math.max(8, distance);
        forceY += dy * force / Math.max(8, distance);
      }
      values[at + 2] = (values[at + 2] + (forceX * flexibility - values[at]) * 146 * delta) * decay;
      values[at + 3] = (values[at + 3] + (forceY * flexibility - values[at + 1]) * 146 * delta) * decay;
      values[at] += values[at + 2] * delta;
      values[at + 1] += values[at + 3] * delta;
    }
    offsets.x = values[at]; offsets.y = values[at + 1];
    return offsets;
  }
  return {
    step(dt) { delta = clamp(dt, 0, .04); decay = Math.exp(-delta * 14); },
    reset() { values.fill(0); },
    sample,
  };
}
