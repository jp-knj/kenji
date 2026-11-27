/** Deterministic geometry shared by both renderers and the static landscape. */
const fract = n => n - Math.floor(n);
const rand = n => fract(Math.sin(n * 127.1 + 78.233) * 43758.5453);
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

export function createConversation(box, capacity) {
  const pool = [];
  for (let i = 0; i < 990; i++) {
    const y = 1 - 2 * (i + .5) / 990, r = Math.sqrt(1 - y * y), a = i * 2.399963229728653;
    pool.push([-.70 + Math.cos(a) * r * .48, -.52 + y * .52, Math.sin(a) * r * .48]);
  }
  for (let i = 0; i < 990; i++) {
    const u = rand(i + 18) * 2 - 1, v = rand(i + 92) * 2 - 1;
    const face = i % 3;
    const p = face === 0 ? [u, v, -1] : face === 1 ? [-1, u, v] : [u, -1, v];
    const q = sculptureCamera(p[0] * .39, p[1] * .42, p[2] * .25);
    pool.push([.68 + q[0], .52 + q[1], q[2]]);
  }
  // Reserve 120 points for two packets travelling between the bodies.
  for (let i = 0; i < 120; i++) pool.push([0, 0, 0]);
  const points = fitSculpture(pool, box, capacity);
  // Endpoints are the inner edges, expressed in the same fit as the bodies.
  const xs = pool.map(p => p[0]), ys = pool.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const scale = Math.min(box.width * .84 / (x1 - x0), box.height * .78 / (y1 - y0));
  const map = (x, y) => [box.x + box.width * .5 + (x - (x0 + x1) / 2) * scale,
    box.y + box.height * .49 + (y - (y0 + y1) / 2) * scale];
  const start = map(-.28, -.42), end = map(.26, .40);
  const controls = [map(.34, -.54), map(-.36, .54)];
  const update = (time, moving) => {
    for (let i = 0; i < 120; i++) {
      const path = i < 60 ? 0 : 1, index = i % 60;
      const phase = moving ? ((time + 6) % 6) / 3 - path : .5;
      const t = phase - (index - 30) * .003;
      const u = Math.max(0, Math.min(1, t));
      const a = path ? end : start, b = path ? start : end, c = controls[path];
      const at = (1980 + i) * 4;
      points[at] = (1 - u) ** 2 * a[0] + 2 * u * (1 - u) * c[0] + u ** 2 * b[0];
      points[at + 1] = (1 - u) ** 2 * a[1] + 2 * u * (1 - u) * c[1] + u ** 2 * b[1] + (rand(i) - .5) * scale * .07;
      points[at + 2] = t > 0 && t < 1 ? .85 * Math.min(1, t * 12, (1 - t) * 12) : 0;
    }
  };
  update(0, false);
  return {points, update};
}
