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
  // A Dutch-inspired mill, attached wheel house and two canal banks.
  // 1,600 sail points + 1,000 wheel points + 2,600 architecture/shore points.
  const sails = [], wheel = [], village = [];
  const line = (pool, a, b, count, alpha) => {
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      pool.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t,
        a[2] + (b[2] - a[2]) * t, alpha]);
    }
  };
  const quad = (a, b, c, d, count, alpha) => {
    for (let i = 0; i < count; i++) {
      const u = (i + .5) / count, v = fract(i * .61803398875);
      village.push([0, 1, 2].map(axis => (a[axis] + (b[axis] - a[axis]) * u) * (1 - v)
        + (d[axis] + (c[axis] - d[axis]) * u) * v).concat(alpha));
    }
  };
  const millX = -.55;
  for (let blade = 0; blade < 4; blade++) {
    const panel = [];
    // Translucent sailcloth, a rectangular timber frame and visible crossbars.
    for (let i = 0; i < 180; i++) {
      const u = (i + .5) / 180, v = fract(i * .61803398875);
      panel.push([.035 + v * .29, -.38 - u * 1.26, .015 + Math.sin(v * Math.PI) * .035, .33 + v * .12]);
    }
    const corners = [[.035,-.38,0],[.325,-.38,0],[.325,-1.64,0],[.035,-1.64,0]];
    for (let edge = 0; edge < 4; edge++) line(panel, corners[edge], corners[(edge + 1) % 4], 20, .8);
    for (let bar = 0; bar < 7; bar++) {
      const y = -.50 - bar * .17;
      line(panel, [.035,y,.005], [.325,y,.005], 10, .73);
    }
    line(panel, [0,-.08,.02], [0,-1.68,.02], 70, .88);
    const angle = blade * Math.PI / 2, cos = Math.cos(angle), sin = Math.sin(angle);
    for (const p of panel) sails.push([p[0] * cos - p[1] * sin, p[0] * sin + p[1] * cos, p[2], p[3]]);
  }
  // Two rims and boards across their depth make the waterwheel a solid mechanism.
  for (const z of [-.13, .13]) {
    for (const [count, radius, alpha] of [[224,.72,.80],[72,.55,.56]]) {
      for (let i = 0; i < count; i++) {
        const a = i / count * Math.PI * 2;
        wheel.push([Math.cos(a) * radius, Math.sin(a) * radius, z, alpha]);
      }
    }
  }
  for (let spoke = 0; spoke < 12; spoke++) {
    const a = spoke / 12 * Math.PI * 2, cos = Math.cos(a), sin = Math.sin(a);
    line(wheel, [cos*.10,sin*.10,.135], [cos*.70,sin*.70,.135], 14, .76);
  }
  for (let paddle = 0; paddle < 16; paddle++) {
    const a = paddle / 16 * Math.PI * 2, cos = Math.cos(a), sin = Math.sin(a);
    for (let i = 0; i < 12; i++) {
      const r = .67 + (i % 3) * .045, z = -.14 + Math.floor(i / 3) / 3 * .28;
      wheel.push([cos*r, sin*r, z, .65]);
    }
  }
  for (let i = 0; i < 48; i++) {
    const a = i * 2.399963229728653, r = .10 * Math.sqrt((i + .5) / 48);
    wheel.push([Math.cos(a)*r, Math.sin(a)*r, .16, .88]);
  }
  // Tapered octagonal walls; the windows and doorway are gaps in the point field.
  for (let i = 0, count = 0; count < 1100; i++) {
    const u = fract((i + .5) * .754877666), a = -Math.PI / 2 + fract(i * .61803398875) * Math.PI;
    const radius = (.30 + u * .37) * Math.cos(Math.PI / 8) / Math.cos((a + Math.PI / 2) % (Math.PI / 4) - Math.PI / 8);
    const x = Math.sin(a) * radius, y = .12 + u * 2.53, z = Math.cos(a) * radius;
    const opening = Math.abs(x) < .105 && ((y > .60 && y < .88) || (y > 1.24 && y < 1.53) || (y > 2.15 && y < 2.65));
    if (opening && Math.cos(a) > .6) continue;
    village.push([millX + x, y, z, .32 + .24 * (Math.sin(a) + 1) / 2]);
    count++;
  }
  for (let i = 0; i < 240; i++) {
    const u = (i + .5) / 240, a = i * 2.399963229728653;
    const r = .04 + Math.sin(u * Math.PI / 2) * .43;
    village.push([millX + Math.cos(a)*r, -.42 + u*.56, Math.sin(a)*r, .52 + .18 * (Math.sin(a) + 1) / 2]);
  }
  for (let i = 0; i < 140; i++) {
    const a = i / 140 * Math.PI * 2;
    village.push([millX + Math.cos(a)*.80, 1.91, Math.sin(a)*.80, .68]);
  }
  for (let post = 0; post < 12; post++) {
    const a = post / 12 * Math.PI * 2;
    line(village, [millX+Math.cos(a)*.80,1.91,Math.sin(a)*.80],
      [millX+Math.cos(a)*.80,1.70,Math.sin(a)*.80], 5, .56);
  }
  // Low annex behind the wheel, including both roof planes and its end wall.
  quad([.06,1.62,.37],[1.38,1.62,.37],[1.38,2.65,.37],[.06,2.65,.37],220,.37);
  quad([1.38,1.62,.37],[1.38,1.62,-.43],[1.38,2.65,-.43],[1.38,2.65,.37],80,.51);
  quad([.06,1.62,.40],[1.40,1.62,.40],[1.40,1.22,-.03],[.06,1.22,-.03],130,.64);
  quad([.06,1.22,-.03],[1.40,1.22,-.03],[1.40,1.62,-.46],[.06,1.62,-.46],130,.43);
  const window = (x, y, z, w, h, count) => {
    const corners = [[x-w,y,z],[x+w,y,z],[x+w,y+h,z],[x-w,y+h,z]];
    for (let edge = 0; edge < 4; edge++) line(village, corners[edge], corners[(edge+1)%4], count/4, .86);
  };
  window(millX,.60,.40,.105,.28,32);
  window(millX,1.24,.48,.105,.29,32);
  window(millX,2.15,.64,.105,.50,44);
  window(.65,1.88,.38,.10,.24,32);
  for (let i = 0; i < 100; i++) {
    const y = 1 - 2 * (i + .5) / 100, r = Math.sqrt(1-y*y), a = i * 2.399963229728653;
    village.push([millX + Math.cos(a)*r*.12, y*.12, .92 + Math.sin(a)*r*.07, .84]);
  }
  line(village, [millX,0,.35], [millX,0,1], 20, .83);
  for (let bank = 0; bank < 2; bank++) for (let i = 0; i < 80; i++) {
    const u = i / 79, x = -2.12 + u * 4.38;
    village.push([x, 2.77 + bank*.29 + Math.sin(u*Math.PI*1.8)*.07,
      .25 + bank*.22, .24 + .15*Math.sin(u*Math.PI)]);
  }
  for (let reed = 0; reed < 10; reed++) {
    const x = -1.95 + reed*.072, y = 2.79, height = .18 + fract(reed*.618)*.22;
    for (let i = 0; i < 8; i++) {
      const t = i / 7;
      village.push([x + Math.sin(t*1.5+reed)*.045*t,y-height*t,.27,.45]);
    }
  }
  const wheelCenter = [1.40,2.12,.62], sailCenter = [millX,0,.84];
  const yaw = -.28, pitch = .12, cosYaw = Math.cos(yaw), sinYaw = Math.sin(yaw);
  const cosPitch = Math.cos(pitch), sinPitch = Math.sin(pitch);
  const project = (x,y,z) => [x*cosYaw+z*sinYaw, y*cosPitch-(-x*sinYaw+z*cosYaw)*sinPitch];
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  const include = (x,y,rx=0,ry=0) => {
    left=Math.min(left,x-rx); right=Math.max(right,x+rx); top=Math.min(top,y-ry); bottom=Math.max(bottom,y+ry);
  };
  for (const p of village) include(...project(...p));
  // Analytic envelopes include every rotation angle, rather than only the first pose.
  for (const [pool,center] of [[sails,sailCenter],[wheel,wheelCenter]]) for (const p of pool) {
    const r = Math.hypot(p[0],p[1]), q = project(center[0],center[1],center[2]+p[2]);
    include(q[0],q[1],Math.abs(cosYaw)*r,Math.hypot(cosPitch,sinYaw*sinPitch)*r);
  }
  const scale = Math.min(box.width*.92/(right-left),box.height*.90/(bottom-top));
  const cx = box.x+box.width*.5-(left+right)*scale/2, cy = box.y+box.height*.5-(top+bottom)*scale/2;
  const points = new Float32Array(capacity*4);
  for (let i=0;i<capacity;i++) { points[i*4]=box.x+box.width*.5; points[i*4+1]=box.y+box.height*.5; }
  const write = (i,x,y,z,alpha,time,moving) => {
    const depth=-x*sinYaw+z*cosYaw;
    let px=cx+(x*cosYaw+z*sinYaw)*scale, py=cy+(y*cosPitch-depth*sinPitch)*scale;
    if (moving) {
      px+=Math.sin((py-box.y)*.065+time*.7)*1.4;
      py+=Math.sin((px-box.x)*.025-time*.5)*.4;
    }
    const at=i*4;
    points[at]=px; points[at+1]=py;
    points[at+2]=alpha*(moving ? .94+.06*Math.sin((py-box.y)*.08+time*.6) : 1);
    points[at+3]=depth;
  };
  const turn = (pool,center,offset,angle,time,moving) => {
    const cos=Math.cos(angle),sin=Math.sin(angle);
    for (let i=0;i<pool.length;i++) {
      const p=pool[i];
      write(offset+i,center[0]+p[0]*cos-p[1]*sin,center[1]+p[0]*sin+p[1]*cos,center[2]+p[2],p[3],time,moving);
    }
  };
  const update = (time,moving) => {
    turn(sails,sailCenter,0,-.65+(moving ? time*.14+.09*Math.sin(time*.28) : 0),time,moving);
    turn(wheel,wheelCenter,sails.length,.12-(moving ? time*.24+.06*Math.sin(time*.35) : 0),time,moving);
    for (let i=0;i<village.length;i++) {
      const p=village[i];
      write(sails.length+wheel.length+i,p[0],p[1],p[2],p[3],time,moving);
    }
  };
  update(0,false);
  return {points,update};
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
