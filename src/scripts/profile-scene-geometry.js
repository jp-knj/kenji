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

function sculptureCamera(x, y, z) {
  const yaw = -.42, pitch = .32;
  const depth = -x * Math.sin(yaw) + z * Math.cos(yaw);
  return [x * Math.cos(yaw) + z * Math.sin(yaw), y * Math.cos(pitch) - depth * Math.sin(pitch), depth];
}

function fitSculpture(pool, box, capacity) {
  const xs = pool.map(p => p[0]), ys = pool.map(p => p[1]);
  const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
  const scale = Math.min(box.width * .84 / (right - left), box.height * .78 / (bottom - top));
  const points = new Float32Array(capacity * 4);
  pool.forEach((p, i) => points.set([box.x + box.width * .5 + (p[0] - (left + right) / 2) * scale,
    box.y + box.height * .49 + (p[1] - (top + bottom) / 2) * scale, .52 + .35 * (p[2] + 1) / 2, p[2]], i * 4));
  for (let i = pool.length; i < capacity; i++) {
    const source = (i % pool.length) * 4;
    points.set([points[source], points[source + 1], 0, points[source + 3]], i * 4);
  }
  return points;
}

export function createAssembly(box, capacity) {
  const pool = [];
  // A spherical shell above a detached square plane; a partial orbit frames them.
  for (let i = 0; i < 1400; i++) {
    const y = 1 - 2 * (i + .5) / 1400, r = Math.sqrt(1 - y * y), a = i * 2.399963229728653;
    pool.push(sculptureCamera(.35 + Math.cos(a) * r * .68, -.55 + y * .68, Math.sin(a) * r * .68));
  }
  for (let i = 0; i < 1000; i++) {
    const u = (i % 32) / 31 - .5, v = Math.floor(i / 32) / 31 - .5;
    pool.push(sculptureCamera(-.35 + u * 1.35, .67 + v * .95, .22 + u * .35 + v * .45));
  }
  for (let i = 0; i < 400; i++) {
    const a = -.25 + i / 399 * Math.PI * 1.65;
    pool.push(sculptureCamera(Math.cos(a) * 1.18, Math.sin(a) * 1.45, -.25 + Math.cos(a) * .3));
  }
  return fitSculpture(pool, box, capacity);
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
