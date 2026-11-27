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
  const rows = 400;
  const lanes = 100;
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

export function makeTwoShoresPoints() {
  const random = seededRandom(805391);
  const signed = () => random() * 2 - 1;
  const points = [];
  const ground = -.46;

  function point(x, y, z, nx, ny, nz, { loose = 0, lip = false, plane = false, cityDetail = false } = {}) {
    points.push({ x, y, z, nx, ny, nz, tone: random(), variation: random(), loose, lip, plane, cityDetail });
  }

  function curve(path, t) {
    const u = 1 - t;
    return path[0].map((start, axis) => start * u ** 3 + 3 * path[1][axis] * u ** 2 * t
      + 3 * path[2][axis] * u * t ** 2 + path[3][axis] * t ** 3);
  }

  function wood(path, count, baseRadius, tipRadius) {
    for (let i = 0; i < count; i++) {
      const t = (i + random()) / count;
      const [x, y, z] = curve(path, t);
      const [dx, dy, dz] = path[0].map((_, axis) => {
        const [a, b, c, d] = path.map(p => p[axis]);
        const u = 1 - t;
        return (b - a) * u ** 2 + 2 * (c - b) * u * t + (d - c) * t ** 2;
      });
      const run = Math.hypot(dx, dy), length = Math.hypot(run, dz);
      const angle = random() * TAU;
      const cosine = Math.cos(angle), sine = Math.sin(angle);
      const nx = (dy / run) * cosine + dx * dz / (run * length) * sine;
      const ny = (-dx / run) * cosine + dy * dz / (run * length) * sine;
      const nz = -run / length * sine;
      const radius = (tipRadius + (baseRadius - tipRadius) * (1 - t) ** 1.3) * (1 + signed() * .065);
      point(x + radius * nx, y + radius * ny, z + radius * nz, nx, ny, nz);
    }
  }

  // The willow has one bent trunk and six overlapping fans of hanging shoots.
  const trunk = [[-1.03, ground, .31], [-1.0, -.20, .28], [-.90, .04, .22], [-.82, .16, .18]];
  wood(trunk, 2200, .053, .009);
  const crowns = [
    { root: .30, tip: [-1.19, .13, .27], lift: .22, fall: .37, spread: -.11 },
    { root: .49, tip: [-1.12, .26, .19], lift: .21, fall: .49, spread: -.10 },
    { root: .69, tip: [-1.00, .38, .12], lift: .16, fall: .50, spread: -.13 },
    { root: .79, tip: [-.81, .34, .04], lift: .20, fall: .54, spread: .11 },
    { root: .91, tip: [-.65, .22, .21], lift: .16, fall: .48, spread: .12 },
    { root: .57, tip: [-.71, .06, .39], lift: .17, fall: .39, spread: .12 },
  ];
  for (const [index, crown] of crowns.entries()) {
    const [x, y, z] = curve(trunk, crown.root);
    const [ex, ey, ez] = crown.tip;
    const branch = [[x, y, z], [x, y + crown.lift, z], [ex, ey + .08, ez], crown.tip];
    wood(branch, 300, .014, .003);
    const count = index < 2 ? 1334 : 1333;
    const strands = Array.from({ length: 14 }, (_, i) => {
      const sweep = .26 + (i + random() * .7) / 19;
      const [sx, sy, sz] = curve(branch, sweep);
      const length = crown.fall * (.31 + .69 * sweep) * (.82 + random() * .22);
      const bend = crown.spread * (.53 + random() * .59);
      const depth = (i / 13 - .5) * .16;
      const end = clamp(sx + bend, -1.32, -.51);
      return [[sx, sy, sz], [sx + bend * .68, sy + .044, sz + depth * .3],
        [end, sy - length * .32, sz + depth], [end, sy - length, sz + depth * 1.25]];
    });
    for (let i = 0; i < count; i++) {
      const t = (Math.floor(i / strands.length) + random()) / Math.ceil(count / strands.length);
      const [px, py, pz] = curve(strands[i % strands.length], t);
      const width = .007 + .008 * Math.sin(Math.PI * t);
      const angle = random() * TAU;
      point(px + signed() * width, py + signed() * .005, pz + signed() * width,
        Math.sin(angle) * .72, .28, Math.cos(angle) * .7, { loose: .04 + t * .33 });
    }
  }

  // Orient the main faces of the architecture toward the shared camera.
  function architecture(x, z, turn) {
    const sin = Math.sin(turn), cos = Math.cos(turn);
    return (dx, y, dz, nx, ny, nz, lip = false) => {
      point(x + dx * cos + dz * sin, y, z + dz * cos - dx * sin,
        nx * cos + nz * sin, ny, nz * cos - nx * sin, { cityDetail: true, lip });
    };
  }

  function prism(add, bottom, top, width, depth, count) {
    const height = top - bottom;
    const frontArea = width * height, sideArea = depth * height, roofArea = width * depth;
    const totalArea = frontArea + sideArea + roofArea;
    for (let i = 0; i < count; i++) {
      const face = (i + random()) / count * totalArea;
      const u = random(), v = random();
      const edge = Math.min(u, 1 - u, v, 1 - v) < .025;
      if (face < frontArea) add((u - .5) * width, bottom + v * height, depth / 2, 0, 0, 1, edge);
      else if (face < frontArea + sideArea) add(-width / 2, bottom + v * height, (u - .5) * depth, -1, 0, 0, edge);
      else add((u - .5) * width, top, (v - .5) * depth, 0, 1, 0, edge);
    }
  }

  // Three tiled-looking silhouettes are described by curved eaves and plain bodies.
  const pagoda = architecture(-.40, -.11, .51);
  const tiers = [
    { base: ground, eave: -.15, half: .246, width: .325, rise: .115, walls: 1800, roof: 1700 },
    { base: -.124, eave: .14, half: .216, width: .274, rise: .110, walls: 1700, roof: 1550 },
    { base: .166, eave: .415, half: .184, width: .224, rise: .133, walls: 1500, roof: 1550 },
  ];
  for (const tier of tiers) {
    // The pavilion bodies share the hip roof's interior, so no flat cap is visible.
    for (let i = 0; i < tier.walls; i++) {
      const u = (random() - .5) * tier.width;
      const y = tier.base + random() * (tier.eave - tier.base + .054);
      const edge = Math.abs(u) > tier.width * .466;
      if (i % 2 === 0) pagoda(u, y, tier.width * .5, 0, 0, 1, edge);
      else pagoda(-tier.width * .5, y, u, -1, 0, 0, edge);
    }
    for (let i = 0; i < tier.roof; i++) {
      const side = i % 4;
      const t = i % 7 === 0 ? 1 - random() * .065 : Math.sqrt(random());
      const along = signed();
      const edge = t > .89;
      const width = tier.half * t;
      const height = tier.eave + tier.rise * (1 - t) ** 1.6 + .053 * t ** 4 * Math.abs(along) ** 3;
      const outward = .34 * (1 - t) - .27 * t ** 3 * Math.abs(along) ** 3;
      const directionX = side === 1 ? -1 : side === 3 ? 1 : 0;
      const directionZ = side === 0 ? 1 : side === 2 ? -1 : 0;
      pagoda(width * (directionX + directionZ * along), height, width * (directionZ - directionX * along),
        directionX * outward, Math.sqrt(1 - outward ** 2), directionZ * outward, edge);
    }
  }
  for (let i = 0; i < 200; i++) {
    const t = (i + random()) / 200;
    const angle = random() * TAU;
    const radius = .012 * (1 - t) + .003;
    pagoda(Math.cos(angle) * radius, .54 + t * .165, Math.sin(angle) * radius,
      Math.cos(angle), 0, Math.sin(angle), true);
  }

  const buildings = [
    { x: .683, z: .052, top: .105, width: .302, depth: .295, count: 3900 },
    { x: 1.00, z: -.183, top: .474, width: .302, depth: .315, count: 4750 },
    { x: 1.035, z: .249, top: -.081, width: .31, depth: .259, count: 3350 },
  ];
  for (const building of buildings) {
    const add = architecture(building.x, building.z, .56);
    prism(add, ground + .014, building.top, building.width, building.depth, building.count);
  }

  // A single tapering curve joins the broad tree bank to the tighter city edge.
  for (let i = 0; i < 6000; i++) {
    const x = -1.32 + ((i + random()) / 6000) * 2.63;
    const natural = 1 - ease(-1.12, -.05, x);
    const urban = ease(.29, 1.08, x);
    const edge = .035 + (.39 * natural + .39 * urban) + .037 * Math.sin((x + .6) * 4.2);
    const width = .045 + .51 * natural + .74 * urban;
    const cross = random();
    const z = edge - width * cross;
    const section = x > .41 ? Math.floor(cross * 4) / 4 : cross;
    const y = ground - .042 + section * .063 + .043 * Math.sin((x + .43) * 2.3)
      + signed() * (.006 + .012 * natural);
    point(x, y, z, 0, .95, .312, { plane: true });
  }
  return points;
}

export function makeThreeStrandsPoints() {
  const random = seededRandom(70963);
  const ranges = [[0.018, 0.94], [0.055, 0.995], [0.006, 0.962]];
  const slices = 260;
  const samplesPerStrand = [13334, 13333, 13333];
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
    const samples = samplesPerStrand[strand];
    for (let slice = 0; slice < slices; slice++) {
      // Distribute the leftover samples along each strand instead of clumping them at its tip.
      const perimeter = Math.floor((slice + 1) * samples / slices) - Math.floor(slice * samples / slices);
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
      const cosTwist = Math.cos(twist);
      const sinTwist = Math.sin(twist);
      const wide = lateral.map((axis, i) => axis * cosTwist + depth[i] * sinTwist);
      const thin = lateral.map((axis, i) => depth[i] * cosTwist - axis * sinTwist);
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
