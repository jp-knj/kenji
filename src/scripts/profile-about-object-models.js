/** Deterministic 3D points for the three About objects. */
const TAU = Math.PI * 2;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function ease(edge0, edge1, value) {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function seededRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function makeSilkPoints() {
  const random = seededRandom(62849);
  const spine = [
    [-0.66, -0.87, 0.08], [-0.77, -0.60, 0.19], [-0.38, -0.48, 0.37],
    [0.35, -0.33, 0.36], [0.73, -0.04, 0.15], [0.52, 0.22, -0.20],
    [-0.15, 0.35, -0.40], [-0.57, 0.52, -0.21], [-0.46, 0.75, 0.10],
    [0.02, 0.85, 0.27], [0.68, 0.76, 0.36],
  ];
  const rows = 190;
  const lanes = 46;
  const points = [];

  // A smooth, open fold rises through two bends and tapers into loose ends.
  function centerAt(u) {
    const at = clamp(u, 0, 1) * (spine.length - 1);
    const segment = Math.min(Math.floor(at), spine.length - 2);
    const t = at - segment;
    const start = spine[segment];
    const end = spine[segment + 1];
    const before = spine[Math.max(0, segment - 1)];
    const after = spine[Math.min(segment + 2, spine.length - 1)];
    return start.map((value, axis) => {
      const incoming = (end[axis] - before[axis]) * 0.5;
      const outgoing = (after[axis] - value) * 0.5;
      const difference = end[axis] - value;
      return value + t * (incoming + t * (3 * difference - 2 * incoming - outgoing
        + t * (incoming + outgoing - 2 * difference)));
    });
  }

  function surfaceAt(u, across) {
    const center = centerAt(u);
    const ahead = centerAt(u + 0.001);
    const behind = centerAt(u - 0.001);
    const dx = ahead[0] - behind[0];
    const dy = ahead[1] - behind[1];
    const dz = ahead[2] - behind[2];
    const run = Math.hypot(dx, dy);
    const length = Math.hypot(run, dz);
    const crossX = -dy / run;
    const crossY = dx / run;
    const depthX = -dz / length * crossY;
    const depthY = dz / length * crossX;
    const depthZ = run / length;

    const twist = -0.21 + 0.91 * Math.sin(TAU * u * 1.35 + 0.6)
      + 0.20 * Math.sin(TAU * u * 2.8 - 0.7);
    const taper = 0.23 + 0.77 * ease(0, 0.19, u) * (1 - ease(0.79, 1, u));
    const width = (0.30 + 0.089 * Math.sin(Math.PI * u) + 0.036 * Math.sin(TAU * u)) * taper;
    const hem = across ** 2 * Math.sin(TAU * 3.6 * u + across * 1.4) * 0.028;
    const flute = (0.057 * Math.sin(Math.PI * 2.6 * across + TAU * u * 1.32)
      + 0.032 * Math.cos(Math.PI * across)) * taper;
    const acrossOffset = (across * width + hem) * Math.cos(twist) - flute * Math.sin(twist);
    const depthOffset = (across * width + hem) * Math.sin(twist) + flute * Math.cos(twist);
    return [center[0] + crossX * acrossOffset + depthX * depthOffset,
      center[1] + crossY * acrossOffset + depthY * depthOffset,
      center[2] + depthZ * depthOffset];
  }

  for (let row = 0; row < rows; row++) {
    for (let lane = 0; lane < lanes; lane++) {
      const u = (row + 0.13 + random() * 0.74) / rows;
      const across = 2 * (lane + 0.11 + random() * 0.78) / lanes - 1;
      const [x, y, z] = surfaceAt(u, across);
      const next = surfaceAt(u + 0.0009, across);
      const edge = surfaceAt(u, across + 0.0011);
      const [ux, uy, uz] = [next[0] - x, next[1] - y, next[2] - z];
      const [vx, vy, vz] = [edge[0] - x, edge[1] - y, edge[2] - z];
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      // Silk reads on either face, with deep shading where the fold turns edge-on.
      const normalizer = (nz < 0 ? -1 : 1) / Math.hypot(nx, ny, nz);
      const hem = Math.abs(across) > 0.93;
      const trailing = u > 0.9 || u < 0.06;
      const loose = trailing && hem ? random() * 0.44 : 0;
      const tone = hem ? random() : 0.18 * (0.5 + 0.5 * Math.cos(lane * 1.7)) + 0.82 * random();
      points.push({
        x: x + (random() - 0.5) * 0.008 + loose * (u < 0.5 ? -0.15 : 0.15),
        y: y + (random() - 0.5) * 0.008 + loose * (random() - 0.5) * 0.10,
        z: z + (random() - 0.5) * 0.009,
        nx: nx * normalizer, ny: ny * normalizer, nz: nz * normalizer,
        tone, variation: random(), loose, lip: hem, plane: false,
      });
    }
  }
  return points;
}

function makeWillowPoints() {
  const random = seededRandom(703811);
  const points = [];
  const signed = () => random() * 2 - 1;
  const at = (path, t) => {
    const a = 1 - t;
    return path[0].map((coordinate, axis) =>
      a ** 3 * coordinate + 3 * a * a * t * path[1][axis]
        + 3 * a * t * t * path[2][axis] + t ** 3 * path[3][axis]);
  };

  // Circular sections around a tapered centreline keep the wood visibly round.
  function wood(path, baseRadius, endRadius, count) {
    for (let index = 0; index < count; index++) {
      const t = random();
      const [x, y, z] = at(path, t);
      const [ax, ay, az] = at(path, Math.max(0, t - 0.008));
      const [bx, by, bz] = at(path, Math.min(1, t + 0.008));
      const length = Math.hypot(bx - ax, by - ay, bz - az);
      const dx = (bx - ax) / length;
      const dy = (by - ay) / length;
      const dz = (bz - az) / length;
      const horizontal = Math.hypot(dx, dy);
      const ux = dy / horizontal;
      const uy = -dx / horizontal;
      const angle = random() * TAU;
      const ringX = Math.cos(angle);
      const ringY = Math.sin(angle);
      const nx = ux * ringX - dz * uy * ringY;
      const ny = uy * ringX + dz * ux * ringY;
      const nz = -horizontal * ringY;
      const radius = (endRadius + (baseRadius - endRadius) * (1 - t) ** 1.08)
        * (1 + 0.06 * Math.sin(angle * 6 + t * 13) + signed() * 0.1);
      points.push({
        x: x + nx * radius, y: y + ny * radius, z: z + nz * radius,
        nx, ny, nz, tone: random() * 0.76, variation: 0.26 + random() * 0.74,
        loose: 0, lip: false, plane: false,
      });
    }
  }

  const trunk = [[-0.22, -0.96, 0.05], [-0.39, -0.48, 0.08], [-0.32, 0.17, 0.02], [-0.15, 0.61, -0.03]];
  wood(trunk, 0.103, 0.022, 1110);
  const roots = [
    [[-0.25, -0.81, 0.08], [-0.29, -0.92, 0.18], [-0.48, -0.96, 0.16], [-0.57, -0.98, 0.22]],
    [[-0.20, -0.85, 0.09], [-0.17, -0.93, 0.29], [-0.02, -0.98, 0.33], [0.08, -0.99, 0.40]],
    [[-0.21, -0.88, 0.02], [-0.15, -0.94, -0.08], [-0.05, -0.98, -0.24], [0.13, -0.98, -0.29]],
  ];
  for (const path of roots) wood(path, 0.042, 0.006, 94);

  // Each set starts on the trunk then arches out, at a different depth.
  const boughs = [
    [[-0.31, -0.14, 0.06], [-0.45, 0.53, -0.02], [-0.78, 0.74, -0.12], [-0.99, 0.24, -0.11]],
    [[-0.30, 0.08, 0.04], [-0.49, 0.62, 0.15], [-0.70, 0.93, 0.12], [-0.82, 0.46, 0.14]],
    [[-0.27, 0.25, 0.03], [-0.34, 0.72, -0.24], [-0.41, 1.15, -0.42], [-0.54, 0.68, -0.46]],
    [[-0.23, 0.39, 0], [-0.05, 0.91, -0.08], [0.18, 1.06, -0.29], [0.41, 0.68, -0.39]],
    [[-0.27, 0.24, 0.04], [0.02, 0.76, 0.13], [0.39, 1.01, 0.27], [0.67, 0.54, 0.29]],
    [[-0.30, -0.01, 0.06], [0.02, 0.43, -0.04], [0.63, 0.88, 0.05], [1.01, 0.30, 0.04]],
    [[-0.28, 0.12, 0.08], [-0.05, 0.44, 0.34], [0.09, 0.70, 0.43], [0.34, 0.38, 0.47]],
    [[-0.24, 0.29, -0.03], [0.14, 0.76, -0.24], [0.51, 0.80, -0.50], [0.78, 0.43, -0.52]],
  ];
  for (const [boughIndex, bough] of boughs.entries()) {
    wood(bough, 0.045 - boughIndex * 0.0019, 0.004, 205);
    for (let shoot = 0; shoot < 8; shoot++) {
      const along = 0.33 + (shoot + 0.2 + random() * 0.6) * 0.082;
      const [x, y, z] = at(bough, along);
      const side = x > -0.18 ? 1 : -1;
      const sweep = side * (0.045 + random() * 0.13);
      const fall = 0.25 + random() * 0.63 + ease(0.14, 0.8, Math.abs(x + 0.16)) * 0.16;
      const twist = signed() * 0.12;
      const tip = [clamp(x + sweep, -1.12, 1.12), Math.max(-0.67, y - fall), z + twist];
      const strand = [
        [x, y, z], [x + sweep * 0.72, y + 0.095, z + twist * 0.35],
        [x + sweep * 1.48, y - fall * 0.49, z - twist * 0.48], tip,
      ];
      wood(strand, 0.008, 0.0018, 14);

      // Small lancet-shaped sprays alternate along a drooping branch.
      for (let leaf = 0; leaf < 78; leaf++) {
        const t = 0.08 + (leaf + random()) * 0.92 / 78;
        const [px, py, pz] = at(strand, t);
        const leafSide = leaf % 2 === 0 ? 1 : -1;
        const fluff = (0.018 + 0.025 * Math.sin(Math.PI * t)) * (1 - t * 0.54);
        const fan = leafSide * fluff * (0.16 + Math.sqrt(random()));
        const depth = signed() * (0.018 + fluff * 0.54);
        const dryTip = ease(0.72, 1, t) * (Math.abs(x) > 0.69 ? 0.42 : 0.18);
        const sway = Math.sin(t * 14 + shoot * 1.9) * 0.011 * (0.36 + t);
        const slope = fan * 0.5 + random() * 0.04;
        const angle = signed() * 2.1;
        points.push({
          x: px + fan + sway, y: py - slope, z: pz + depth,
          nx: Math.sin(angle) * 0.88, ny: (0.38 + signed() * 0.21) * 0.43,
          nz: Math.cos(angle) * 0.94, tone: random(), variation: random(),
          loose: t * 0.065 + dryTip * random(), lip: false, plane: false,
        });
      }
    }
  }

  // A broken, nearly horizontal bank anchors the trunk in its composition.
  for (let index = 0; index < 220; index++) {
    const along = signed();
    const bank = Math.floor(random() * 4);
    const mask = 0.66 + 0.27 * Math.cos(along * 2.1 + bank * 0.54);
    if (random() > mask) continue;
    points.push({
      x: along * (0.95 + 0.075 * bank) - 0.10,
      y: -0.99 + signed() * 0.013, z: -0.41 + bank * 0.25 + signed() * 0.028,
      nx: 0, ny: 1, nz: 0, tone: random(), variation: random(),
      loose: 0, lip: false, plane: true,
    });
  }
  return points;
}

export function makeTwoShoresPoints() {
  const random = seededRandom(805391);
  const points = [];
  const signed = () => random() * 2 - 1;
  const streetLevel = -0.50;

  function add(x, y, z, nx, ny, nz, options = {}) {
    points.push({
      x, y, z, nx, ny, nz,
      tone: options.tone ?? random(),
      variation: options.variation ?? random(),
      loose: options.loose ?? 0,
      lip: options.lip ?? false,
      plane: options.plane ?? false,
      cityDetail: x > .03 && y > -.49,
    });
  }

  // Take just the tree from the lakeside study. The shared bank below supplies its ground.
  for (const point of makeWillowPoints()) {
    if (point.plane || random() > 0.46) continue;
    const nx = point.nx / 0.45;
    const ny = point.ny / 0.59;
    const nz = point.nz / 0.53;
    const normal = Math.hypot(nx, ny, nz);
    add(point.x * 0.45 - 0.68, point.y * 0.59 + 0.06, point.z * 0.53 - 0.12,
      nx / normal, ny / normal, nz / normal,
      { tone: point.tone, variation: point.variation, loose: point.loose * 0.6 });
  }

  const bankEdge = (x) => 0.095 + 0.15 * Math.sin(x * 2.75 + 1.08) + 0.047 * Math.sin(x * 5.6 - 0.48);
  const bankHeight = (x, reach) =>
    -0.54 + ease(-0.18, 0.45, x) * 0.04
      + (1 - ease(-0.42, 0.22, x)) * (0.014 * Math.sin(x * 11 + reach * 2) + reach * 0.047);

  // One continuous shoreline changes from planted bank to stone embankment.
  for (let i = 0; i < 1260; i++) {
    const x = signed() * 1.23;
    const reach = random();
    const edge = bankEdge(x);
    const rough = 1 - ease(-0.38, 0.20, x);
    const level = bankHeight(x, reach);
    let y;
    let z;
    if (i % 3 === 0) {
      const terrace = Math.floor(reach * 3);
      y = level - (1 - rough) * terrace * 0.045 - rough * reach * 0.12;
      z = edge + (1 - rough) * terrace * 0.047 + rough * reach * 0.115;
    } else {
      y = level + signed() * (0.006 + 0.013 * rough);
      z = edge - reach * (0.49 + 0.08 * rough);
    }
    const fadedRim = 1 - ease(0.93, 1.24, Math.abs(x));
    if (random() > fadedRim * 0.64 + 0.35) continue;
    add(x, y, z, 0.07, 0.76, 0.61, { tone: random() * 0.88 });
  }

  // Street blocks use roof planes, shaded sides, and softly spaced window bays.
  const buildings = [
    { x: 0.15, z: -0.28, width: 0.23, depth: 0.21, tall: -0.04, rows: 3, bays: 2, count: 480 },
    { x: 0.42, z: -0.47, width: 0.26, depth: 0.21, tall: 0.29, rows: 5, bays: 3, count: 640 },
    { x: 0.72, z: -0.37, width: 0.21, depth: 0.22, tall: 0.55, rows: 7, bays: 2, count: 725 },
    { x: 0.99, z: -0.31, width: 0.25, depth: 0.23, tall: 0.32, rows: 5, bays: 3, count: 600 },
    { x: 0.76, z: 0.01, width: 0.35, depth: 0.22, tall: -0.09, rows: 3, bays: 3, count: 660 },
    { x: 1.08, z: 0.035, width: 0.15, depth: 0.19, tall: 0.07, rows: 4, bays: 2, count: 465 },
  ];
  const fractional = (n) => n - Math.floor(n);
  for (const building of buildings) {
    const { x, z, width, depth, tall, rows, bays, count } = building;
    const left = x - width * 0.5;
    const back = z - depth * 0.5;
    const facade = back + depth;
    const right = left + width;
    const height = tall - streetLevel;

    for (let i = 0; i < count; i++) {
      const u = random();
      const v = random();
      const axis = random();
      if (axis < 0.18) {
        add(left + u * width, tall + signed() * 0.004, back + v * depth, 0, 1, 0,
          { tone: random() * 0.85 });
        continue;
      }
      const floor = fractional(v * rows);
      const bay = fractional(u * bays);
      const glazing = floor > 0.37 && floor < 0.82 && bay > 0.26 && bay < 0.75;
      if (glazing && random() < 0.48) continue;
      const y = streetLevel + v * height;
      if (axis < 0.47) {
        add(right, y, back + u * depth, 1, 0, 0, { tone: glazing ? 0.78 : random() * 0.76 });
      } else {
        add(left + u * width, y, facade, 0, 0, 1, { tone: glazing ? 0.73 : random() * 0.82 });
      }
    }

    for (let i = 0; i < 50; i++) {
      const t = (i + random()) / 50;
      add(left + t * width, tall, facade, 0, 0.52, 0.85, { lip: true });
      add(right, streetLevel + t * height, facade, 0.38, 0, 0.92);
    }
  }

  // Parallel stone treads connect the street to the water without a mirror image.
  for (let step = 0; step < 4; step++) {
    for (let i = 0; i < 80; i++) {
      const x = 0.17 + random() * 0.87;
      const y = streetLevel - step * 0.039 + signed() * 0.004;
      const z = bankEdge(x) + 0.007 + step * 0.055 + random() * 0.044;
      add(x, y, z, 0, 0.53, 0.85, { tone: 0.42 + random() * 0.38 });
    }
  }

  for (let i = 0; i < 310; i++) {
    const x = signed() * 1.21;
    const seam = Math.floor(random() * 6);
    const z = bankEdge(x) + 0.14 + seam * 0.067 + signed() * 0.015;
    add(x, -0.73 + signed() * 0.01, z, 0, 1, 0, { plane: true, tone: random() * 0.72 });
  }
  return points;
}

export function makeThreeStrandsPoints() {
  const random = seededRandom(70963);
  const ranges = [[0.018, 0.94], [0.055, 0.995], [0.006, 0.962]];
  const slices = 122;
  const perimeter = 24;
  const points = [];

  // The strands orbit once around the same curved axis, with a second partial turn.
  function centerAt(u, strand) {
    const phase = TAU * (1.42 * u + strand / 3) - 0.31 + 0.13 * Math.sin(TAU * u);
    const radius = 0.35 + 0.063 * Math.sin(Math.PI * u * 1.6 + 0.5)
      + 0.047 * ease(0.68, 0.96, u);
    const orbit = radius * Math.cos(phase);
    return [
      -0.91 + 1.82 * u - 0.33 * orbit,
      -0.42 + 0.83 * u + 0.079 * Math.sin(TAU * u - 0.2) + 0.943 * orbit,
      radius * Math.sin(phase) + 0.065 * Math.cos(TAU * u + 0.1),
    ];
  }

  for (let strand = 0; strand < ranges.length; strand++) {
    const [start, end] = ranges[strand];
    for (let slice = 0; slice < slices; slice++) {
      const progress = (slice + 0.5) / slices;
      const u = start + (end - start) * progress;
      const center = centerAt(u, strand);
      const ahead = centerAt(u + 0.002, strand);
      const behind = centerAt(u - 0.002, strand);
      const dx = ahead[0] - behind[0];
      const dy = ahead[1] - behind[1];
      const dz = ahead[2] - behind[2];
      const run = Math.hypot(dx, dy);
      const length = Math.hypot(run, dz);
      const lateral = [-dy / run, dx / run, 0];
      const depth = [-dz / length * lateral[1], dz / length * lateral[0], run / length];
      const twist = 0.56 * Math.sin(TAU * u * 1.7 + strand * 0.72) - 0.16;
      const wide = lateral.map((axis, i) => axis * Math.cos(twist) + depth[i] * Math.sin(twist));
      const thin = lateral.map((axis, i) => depth[i] * Math.cos(twist) - axis * Math.sin(twist));
      const tip = Math.min(progress, 1 - progress);
      const taper = 0.19 + 0.81 * ease(0, 0.095, tip);
      const halfWidth = (0.069 + 0.019 * Math.sin(u * Math.PI)) * taper;
      const halfDepth = (0.025 + 0.005 * Math.cos(TAU * u)) * taper;

      for (let lane = 0; lane < perimeter; lane++) {
        const around = TAU * (lane + 0.22 * slice + (random() - 0.5) * 0.7) / perimeter;
        const cos = Math.cos(around);
        const sin = Math.sin(around);
        const ridge = 0.003 * Math.sin(around * 4 + u * TAU * 4.1);
        const pos = center.map((axis, i) => axis + wide[i] * cos * (halfWidth + ridge)
          + thin[i] * sin * halfDepth + (random() - 0.5) * 0.012);
        const outward = wide.map((axis, i) => axis * cos / halfWidth + thin[i] * sin / halfDepth);
        const magnitude = Math.hypot(...outward);
        const lip = Math.abs(sin) < 0.24;
        const loose = tip < 0.045 && lane % 3 === 0 ? random() * 0.36 : 0;
        points.push({
          x: pos[0], y: pos[1], z: pos[2], nx: outward[0] / magnitude,
          ny: outward[1] / magnitude, nz: outward[2] / magnitude,
          tone: random(), variation: random(), loose, lip, plane: false, strand,
        });
      }
    }
  }
  return points;
}
