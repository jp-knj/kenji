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

export function createConversation(box, capacity) {
  // 1,500 globe points + 240 orbit points + 360 satellite points.
  const points = new Float32Array(capacity * 4);
  const tau = Math.PI * 2, tilt = -.85, orbitX = 1.65, orbitY = .74;
  const ct = Math.cos(tilt), st = Math.sin(tilt);
  const extentX = Math.hypot(orbitX * ct, orbitY * st) + .44;
  const extentY = Math.hypot(orbitX * st, orbitY * ct) + .44;
  const scale = Math.min(box.width * .84 / (extentX * 2), box.height * .78 / (extentY * 2));
  const cx = box.x + box.width * .5, cy = box.y + box.height * .49;
  const write = (i, x, y, depth, alpha) => {
    const at = i * 4;
    points[at] = cx + x * scale; points[at + 1] = cy + y * scale;
    points[at + 2] = alpha; points[at + 3] = depth;
  };
  // Invisible morph slots start inside the globe, never at the page origin.
  for (let i = 0; i < capacity; i++) write(i, 0, 0, 0, 0);
  let index = 0;
  const globe = (lon, lat, alpha) => {
    const x = Math.cos(lat) * Math.sin(lon), y = -Math.sin(lat), z = Math.cos(lat) * Math.cos(lon);
    const axis = .18;
    write(index++, x * Math.cos(axis) - y * Math.sin(axis), x * Math.sin(axis) + y * Math.cos(axis), z, alpha);
  };
  for (let i = 0; i < 180; i++) write(index++, Math.cos(i / 180 * tau), Math.sin(i / 180 * tau), 0, .48);
  for (const lat of [-60, -30, 0, 30, 60]) for (let i = 0; i < 60; i++) {
    const lon = -Math.PI / 2 + i / 59 * Math.PI;
    globe(lon, lat * Math.PI / 180, .18 + .18 * Math.cos(lon));
  }
  for (const lon of [-75, -50, -25, 0, 25, 50, 75]) for (let i = 0; i < 60; i++) {
    globe(lon * Math.PI / 180, -Math.PI / 2 + (i + .5) / 60 * Math.PI, .25);
  }
  // Hand-drawn, deliberately simplified land silhouettes, not map data.
  const land = [
    [[-17,36],[5,38],[33,31],[51,12],[43,-12],[31,-35],[18,-35],[10,-4],[-16,14]],
    [[-10,36],[-10,58],[18,71],[48,68],[78,75],[125,60],[152,49],[135,32],[112,19],[104,0],[76,8],[57,27],[35,32],[25,42],[6,36]],
    [[-81,12],[-63,10],[-35,-7],[-43,-23],[-69,-55],[-76,-26]],
    [[-130,55],[-108,73],[-55,60],[-66,45],[-81,25],[-98,15],[-117,31]],
    [[113,-22],[132,-11],[153,-25],[145,-39],[115,-34]],
    [[47,-13],[51,-17],[46,-26],[44,-21]],
  ];
  const inside = (x, y, polygon) => {
    let hit = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const a = polygon[i], b = polygon[j];
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) hit = !hit;
    }
    return hit;
  };
  for (let i = 0; index < 1500; i++) {
    const lon = -60 + fract(i * .61803398875) * 180;
    const lat = Math.asin(1 - 2 * fract((i + .5) * .754877666)) * 180 / Math.PI;
    if (!land.some(polygon => inside(lon, lat, polygon))) continue;
    const viewLon = (lon - 30) * Math.PI / 180;
    globe(viewLon, lat * Math.PI / 180, .55 + .28 * Math.cos(viewLon));
  }
  const orbit = angle => {
    const x = orbitX * Math.cos(angle), y = orbitY * Math.sin(angle);
    return [x * ct - y * st, x * st + y * ct, Math.sin(angle)];
  };
  for (let i = 0; i < 240; i++) {
    const [x, y, z] = orbit(i / 240 * tau);
    write(1500 + i, x, y, z, z < 0 && Math.hypot(x, y) < 1.02 ? .04 : z < 0 ? .18 : .38);
  }
  const satellite = [];
  // Bus, two solar arrays, connecting boom, and a dish facing the Earth.
  for (let i = 0; i < 80; i++) satellite.push([((i % 8) / 7 - .5) * .16, (Math.floor(i / 8) / 9 - .5) * .23]);
  for (const side of [-1, 1]) for (let i = 0; i < 110; i++) {
    satellite.push([side * .27 + ((i % 11) / 10 - .5) * .20, (Math.floor(i / 11) / 9 - .5) * .27]);
  }
  for (let i = 0; i < 20; i++) satellite.push([-.17 + i / 19 * .34, 0]);
  for (let i = 0; i < 40; i++) {
    const a = Math.PI * i / 39;
    satellite.push([Math.cos(a) * .115, .16 + Math.sin(a) * .10]);
  }
  const update = (time, moving) => {
    const angle = moving ? (time % 18) / 18 * tau : 0;
    const [x, y, depth] = orbit(angle);
    const orientation = Math.atan2(y, x) + Math.PI / 2;
    const cos = Math.cos(orientation), sin = Math.sin(orientation);
    for (let i = 0; i < satellite.length; i++) {
      const p = satellite[i];
      const px = x + p[0] * cos - p[1] * sin, py = y + p[0] * sin + p[1] * cos;
      const alpha = .9 - .35 * Math.max(0, -depth);
      const limb = depth < 0 ? Math.max(0, Math.min(1, (Math.hypot(px, py) - .94) / .1)) : 1;
      write(1740 + i, px, py, depth, .04 + (alpha - .04) * limb);
    }
  };
  update(0, false);
  return {points, update};
}
