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

export function makeWillowAndPagodaPoints() {
  const random = seededRandom(805391);
  const signed = () => random() * 2 - 1;
  const points = [];
  const ground = -.56;

  function add(x, y, z, ink, { loose = 0, lip = false, pagoda = false } = {}) {
    points.push({ x: x + .086, y, z, ink, variation: random(), loose, lip, pagoda });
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
      const [nextX, nextY] = curve(path, t + .001);
      const run = Math.hypot(nextX - x, nextY - y);
      const angle = (random() - .5) * Math.PI * 1.38;
      const across = Math.sin(angle);
      const grain = Math.sin(angle * 16 + t * 11) * Math.sin(angle * 7 - t * 13);
      const radius = (tipRadius + (baseRadius - tipRadius) * (1 - t) ** 1.32) * (1 + .13 * grain);
      const ink = .39 + .41 * ease(-.35, .86, across) + .18 * Math.max(0, grain);
      add(x + (nextY - y) / run * across * radius, y - (nextX - x) / run * across * radius,
        z + Math.cos(angle) * radius, ink, { lip: grain > .66 });
    }
  }

  // Each branch carries hanging sprays at different depths. The foreground
  // sprays link up to the dark trunk, while gaps separate them from the canopy behind.
  const trunk = [[-.43, ground, .30], [-.64, -.30, .24], [-.47, .18, .20], [-.34, .34, .21]];
  wood(trunk, 3100, .080, .021);
  const branches = [
    { root: .32, end: [-.94, .002, .30], lift: .14, drape: .32 },
    { root: .53, end: [-.98, .24, -.12], lift: .23, drape: .45 },
    { root: .70, end: [-.81, .40, .23], lift: .28, drape: .48 },
    { root: .86, end: [-.65, .48, -.10], lift: .22, drape: .50 },
    { root: .96, end: [-.27, .48, -.19], lift: .18, drape: .48 },
    { root: .88, end: [-.08, .29, .28], lift: .21, drape: .57 },
    { root: .64, end: [-.01, .060, .19], lift: .22, drape: .35 },
  ];
  const leafBudget = 14_750;
  let allocated = 0;
  for (const [index, {root, end, lift, drape}] of branches.entries()) {
    const [x, y, z] = curve(trunk, root);
    const [ex, ey, ez] = end;
    const branch = [[x, y, z], [x + (ex - x) * .20, y + lift, z],
      [ex - (ex - x) * .12, ey + lift * .36, ez], end];
    wood(branch, 450, .027, .0035);
    const sprays = Array.from({ length: 22 }, (_, shoot) => {
      const t = .32 + (shoot + random() * .95) / 32;
      const [sx, sy, sz] = curve(branch, t);
      const length = drape * (.38 + .62 * t) * (.57 + random() * .66);
      const sweep = (ex - x) * (.12 + random() * .34);
      const cross = signed() * .15;
      return {
        path: [[sx, sy, sz], [sx + sweep * .75, sy + .04 + random() * .03, sz + cross * .5],
          [sx + sweep * 1.1, sy - length * .46, sz + cross], [sx + sweep * .78, sy - length, sz + cross]],
        light: .70 + random() * .30,
      };
    });
    const through = Math.floor((index + 1) * leafBudget / branches.length);
    const count = through - allocated;
    allocated = through;
    for (let i = 0; i < count; i++) {
      const { path, light } = sprays[i % sprays.length];
      const t = (Math.floor(i / sprays.length) + random()) / Math.ceil(count / sprays.length);
      const [px, py, pz] = curve(path, t);
      const alternating = Math.sin(t * 52 + i % sprays.length);
      const spread = (.006 + .031 * Math.sin(Math.PI * t) ** .65) * (.65 + .35 * Math.abs(alternating));
      const offset = signed();
      const ink = (.20 + .54 * ease(-.20, .34, pz)) * light * (1 - .48 * ease(.60, 1, t));
      const twig = i % 11 === 0;
      add(px + (twig ? 0 : offset * spread), py - Math.abs(offset) * spread * .72, pz + signed() * spread,
        twig ? ink * 1.20 : ink, { loose: .12 + t * .62 });
    }
  }

  const turn = .43;
  const sin = Math.sin(turn), cos = Math.cos(turn);
  function stone(x, y, z, ink, lip = false) {
    add(.49 + x * cos + z * sin, y, -.04 + z * cos - x * sin, ink, { pagoda: true, lip });
  }
  function platform(bottom, top, half, count) {
    for (let i = 0; i < count; i++) {
      const across = signed();
      const t = random();
      const y = bottom + (top - bottom) * t;
      const side = i % 3 === 0;
      const band = t < .18 || t > .83;
      const ink = (side ? .78 : .48) * (band ? 1.15 : .74);
      if (side) stone(-half, y, across * half, ink, band);
      else stone(across * half, y, half, ink, band);
    }
  }
  platform(ground, ground + .035, .226, 750);
  platform(ground + .035, ground + .069, .204, 750);
  platform(ground + .069, ground + .102, .182, 800);

  const tiers = [
    { base: ground + .102, eave: -.195, half: .326, wall: .175, rise: .182, facade: 1800, roof: 3200, underside: 1250 },
    { base: -.142, eave: .129, half: .274, wall: .142, rise: .158, facade: 1500, roof: 2800, underside: 1030 },
    { base: .187, eave: .407, half: .224, wall: .119, rise: .181, facade: 1300, roof: 2400, underside: 900 },
  ];
  for (const { base, eave, half, wall, rise, facade, roof, underside } of tiers) {
    for (let i = 0; i < facade; i++) {
      const v = random(), u = signed();
      const opening = Math.abs(u) < .43 && v > .18 && v < .78 - .27 * Math.abs(u);
      const pillar = i % 5 === 0;
      const across = wall * (pillar ? Math.sign(u) * (.88 + .12 * Math.abs(u)) : u);
      const y = base + (eave - base + .036) * v;
      const d = wall * (opening && !pillar ? .79 : 1);
      const shadow = opening && !pillar ? .36 + .17 * Math.cos(u * 153) : .10;
      const ink = .30 + shadow + .26 * ease(.53, .99, v) + (pillar ? .26 : 0);
      if (i % 3 === 0) stone(-d, y, across, ink * 1.17, pillar);
      else stone(across, y, d, ink, pillar);
    }
    for (let i = 0; i < roof + underside; i++) {
      const shadow = i >= roof;
      const rim = shadow && i % 5 !== 0;
      const t = rim ? .981 + random() * .019 : Math.sqrt(random());
      const u = signed();
      const width = half * t;
      const corner = .083 * t ** 4 * Math.abs(u) ** 5;
      const tiles = Math.cos(u * Math.PI * 24);
      const y = eave + rise * (1 - t) ** 1.58 + corner
        + (shadow ? -.010 - random() * .023 : .004 * tiles * t);
      const side = i % 5 < 2;
      const ink = shadow ? (rim ? .94 : .60)
        : .33 + .13 * tiles + .19 * (1 - t) + (side ? .08 : 0) + .17 * ease(.88, 1, Math.abs(u));
      if (side) stone(-width, y, width * u, ink, rim);
      else stone(width * u, y, width, ink, rim);
    }
  }

  for (let i = 0; i < 520; i++) {
    const t = (i + random()) / 520;
    const angle = random() * TAU;
    const ring = (1 + Math.cos(t * 67)) * .003;
    const radius = .004 + .018 * (1 - t) ** 1.6 + ring;
    stone(Math.cos(angle) * radius, .566 + t * .156, Math.sin(angle) * radius, .54 + .33 * Math.sin(angle) ** 2, true);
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
