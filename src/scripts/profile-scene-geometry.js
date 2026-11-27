/** Deterministic geometry shared by both renderers and the static landscape. */
const fract = n => n - Math.floor(n);
const camera = (x, y, z) => {
  const depth = -x * Math.sin(-.1) + z * Math.cos(-.1);
  return [x * Math.cos(-.1) + z * Math.sin(-.1), -y * Math.cos(.39) + depth * Math.sin(.39), depth];
};

function fittedProjector(points, box, cx, bottom, width, height) {
  const projected = points.map(p => camera(...p));
  const xs = projected.map(p => p[0]), ys = projected.map(p => p[1]);
  const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), base = Math.max(...ys);
  const scale = Math.min(box.width * width / (right - left), box.height * height / (base - top));
  return (x, y, z) => {
    const p = camera(x, y, z);
    return [box.x + box.width * cx + (p[0] - (left + right) / 2) * scale,
      box.y + box.height * bottom + (p[1] - base) * scale, p[2]];
  };
}

export function createCityGeometry(points, box) {
  const group = p => p[4] === 1 || (p[4] === 4 && p[0] < -1.1) ? 0
    : p[4] === 5 || (p[4] === 4 && p[0] > 3.2) ? 2 : 1;
  const project = fittedProjector(points.filter(p => p[4] === 0), box, .60, .87, .48, .75);
  const willow = fittedProjector(points.filter(p => group(p) === 0), box, .18, .89, .30, .60);
  const tree = fittedProjector(points.filter(p => group(p) === 2), box, .86, .83, .22, .40);
  const projections = [willow, project, tree];
  return {project, point: p => projections[group(p)](...p),
    feet: [willow(-3.55, 0, -1.1), project(1.55, 0, -2.5), tree(4.7, 0, -.45)]};
}

export function createWindmill(box, capacity) {
  // Four curved sails and their spars rotate around a fixed axle and slender mast.
  // 2,080 rotor points, 400 mast points, 160 axle points and 160 hub points.
  const rotor = [], frame = [];
  for (let blade = 0; blade < 4; blade++) {
    const angle = blade * Math.PI / 2, cos = Math.cos(angle), sin = Math.sin(angle);
    const append = (x, y, z, alpha) => rotor.push([x * cos - y * sin, x * sin + y * cos, z, alpha]);
    for (let i = 0; i < 480; i++) {
      const u = (i + .5) / 480, v = fract(i * .61803398875);
      const radius = .20 + u * .80;
      append(.025 + v * (.065 + u * .29), -radius,
        .035 + Math.sin(v * Math.PI) * .16 * u, .43 + .26 * v + .13 * u);
    }
    for (let i = 0; i < 40; i++) append(0, -.10 - i / 39 * .91, -.015, .85);
  }
  for (let i = 0; i < 400; i++) {
    const y = i / 399 * 2.05, angle = i * 2.399963229728653;
    const radius = .035 - .008 * y / 2.05;
    frame.push([Math.cos(angle) * radius, y, -.14 + Math.sin(angle) * radius,
      .54 + .20 * (Math.cos(angle) + 1) / 2]);
  }
  for (let i = 0; i < 160; i++) {
    const angle = i * 2.399963229728653, z = -.24 + i / 159 * .46;
    frame.push([Math.cos(angle) * .055, Math.sin(angle) * .055, z, .78]);
  }
  for (let i = 0; i < 160; i++) {
    const y = 1 - 2 * (i + .5) / 160, r = Math.sqrt(1 - y * y), angle = i * 2.399963229728653;
    frame.push([Math.cos(angle) * r * .115, y * .115, .19 + Math.sin(angle) * r * .07,
      .70 + .20 * (Math.sin(angle) + 1) / 2]);
  }
  const scale = Math.min(box.width * .82 / 2.16, box.height * .80 / 3.18);
  const cx = box.x + box.width * .5, cy = box.y + box.height * .5 - scale * .52;
  const yaw = -.34, pitch = .10, cosYaw = Math.cos(yaw), sinYaw = Math.sin(yaw);
  const cosPitch = Math.cos(pitch), sinPitch = Math.sin(pitch);
  const points = new Float32Array(capacity * 4);
  for (let i = 0; i < capacity; i++) { points[i*4] = cx; points[i*4+1] = cy; }
  const write = (i, x, y, z, alpha, time, moving) => {
    const depth = -x * sinYaw + z * cosYaw;
    let px = cx + (x * cosYaw + z * sinYaw) * scale;
    let py = cy + (y * cosPitch - depth * sinPitch) * scale;
    if (moving) {
      px += Math.sin((py - box.y) * .065 + time * .7) * 1.4;
      py += Math.sin((px - box.x) * .025 - time * .5) * .4;
    }
    const at = i * 4;
    points[at] = px; points[at + 1] = py;
    points[at + 2] = alpha * (moving ? .94 + .06 * Math.sin((py - box.y) * .08 + time * .6) : 1);
    points[at + 3] = depth;
  };
  const update = (time, moving) => {
    // Integrating the varying speed keeps every blade continuous and turning forward.
    const angle = -.70 + (moving ? time * .18 + .12 * Math.sin(time * .32) : 0);
    const cos = Math.cos(angle), sin = Math.sin(angle);
    for (let i = 0; i < rotor.length; i++) {
      const p = rotor[i];
      write(i, p[0] * cos - p[1] * sin, p[0] * sin + p[1] * cos, p[2], p[3], time, moving);
    }
    for (let i = 0; i < frame.length; i++) {
      const p = frame[i];
      write(rotor.length + i, p[0], p[1], p[2], p[3], time, moving);
    }
  };
  update(0, false);
  return {points, update};
}

export function createFlock(box, capacity) {
  // Three long-necked waterbirds, 700 points each, seen from below in flight.
  const model = [];
  const ellipse = (count, cx, cy, rx, ry, shade) => {
    for (let i = 0; i < count; i++) {
      const a = i * 2.399963229728653, r = Math.sqrt((i + .5) / count);
      model.push([cx + Math.cos(a) * r * rx, cy + Math.sin(a) * r * ry, 0, shade]);
    }
  };
  ellipse(120, 0, .02, .09, .28, .85);
  for (let i = 0; i < 70; i++) {
    const u = i / 69;
    model.push([Math.sin(u * Math.PI) * .045 + (fract(i * .61803398875) - .5) * .045,
      -.18 - u * .43, 0, .86]);
  }
  ellipse(50, .012, -.64, .065, .074, .92);
  for (let i = 0; i < 20; i++) {
    const u = i / 19;
    model.push([.012 + (fract(i * .754877666) - .5) * .052 * (1 - u), -.69 - u * .12, 0, .85]);
  }
  for (let i = 0; i < 40; i++) {
    const u = (i + .5) / 40;
    model.push([(fract(i * .61803398875) - .5) * (.04 + u * .18), .21 + u * .30, 0, .65]);
  }
  for (const side of [-1, 1]) for (let i = 0; i < 200; i++) {
    const u = (i + .5) / 200, v = fract(i * .61803398875);
    // Swept wings taper into separated primary-feather tips.
    const feather = Math.sin(u * Math.PI * 9) * .022 * u;
    const leading = -.10 - .26 * Math.sin(u * Math.PI) + .23 * u;
    const chord = .23 * Math.pow(1 - u, .65) + .018;
    model.push([side * (.045 + u * .98), leading + v * chord + feather, u, .57 + (1 - v) * .25]);
  }
  const birds = [
    {x: .64, y: .26, size: .22, tilt: .26, phase: 0, alpha: .88},
    {x: .29, y: .51, size: .17, tilt: .20, phase: 1.2, alpha: .73},
    {x: .65, y: .75, size: .14, tilt: .32, phase: 2.3, alpha: .59},
  ].map(b => ({...b, scale: Math.min(box.width * b.size, box.height * b.size * .8),
    cos: Math.cos(b.tilt), sin: Math.sin(b.tilt)}));
  const points = new Float32Array(capacity * 4);
  for (let i = 0; i < capacity; i++) {
    points[i*4] = box.x + box.width * .5; points[i*4+1] = box.y + box.height * .5;
  }
  const update = (time, moving) => {
    for (let bird = 0; bird < birds.length; bird++) {
      const b = birds[bird];
      const flap = moving ? Math.sin(time * .9 + b.phase) * .22 : .10;
      const driftX = moving ? Math.sin(time * .24 + b.phase) * box.width * .006 : 0;
      const driftY = moving ? Math.sin(time * .31 + b.phase) * box.height * .005 : 0;
      for (let i = 0; i < model.length; i++) {
        const p = model[i], wing = p[2];
        const x = p[0] * (1 - Math.abs(flap) * wing * .18), y = p[1] + flap * wing;
        let px = box.x + box.width * b.x + (x * b.cos - y * b.sin) * b.scale + driftX;
        let py = box.y + box.height * b.y + (x * b.sin + y * b.cos) * b.scale + driftY;
        // Gentle surface distortion keeps the original upright orientation.
        if (moving) {
          px += Math.sin((py - box.y) * .065 + time * .7) * 1.4;
          py += Math.sin((px - box.x) * .025 - time * .5) * .4;
        }
        const at = (bird * model.length + i) * 4;
        points[at] = px; points[at + 1] = py;
        points[at + 2] = p[3] * b.alpha * (moving ? .94 + .06 * Math.sin((py - box.y) * .08 + time * .6) : 1);
        points[at + 3] = .6 - bird * .3 + wing * flap;
      }
    }
  };
  update(0, false);
  return {points, update};
}
