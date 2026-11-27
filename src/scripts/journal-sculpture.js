const TAU = Math.PI * 2;
const VERTEX_SIZE = 5;
const POINT_COUNT = 9300;
const PLANE_COUNT = 430;
const APERTURES = 5;
const APERTURE_Y = -0.061;
const APERTURE_RADIUS = 0.176;
const REST_YAW = -0.27;
const REST_PITCH = 0.16;
const PALETTE = [
  [24, 47, 66], [38, 67, 82], [58, 88, 99], [77, 107, 116],
  [91, 124, 130], [115, 145, 147], [151, 123, 88],
];

// A turned profile inspired by the lanterns of Hangzhou's West Lake.
const PROFILE = [
  [-0.99, 0.4], [-0.96, 0.48], [-0.89, 0.48], [-0.85, 0.4],
  [-0.75, 0.36], [-0.68, 0.4], [-0.59, 0.49], [-0.49, 0.55],
  [-0.36, 0.625], [-0.2, 0.68], [0.02, 0.69], [0.19, 0.65],
  [0.33, 0.566], [0.45, 0.45], [0.53, 0.31], [0.58, 0.222],
  [0.67, 0.215], [0.7, 0.385], [0.747, 0.392], [0.785, 0.367],
  [0.83, 0.287], [0.883, 0.182], [0.91, 0.127], [0.96, 0.095],
  [1.026, 0.074], [1.055, 0.037], [1.063, 0.002],
];

const profileSegments = PROFILE.slice(1).map(([top, topRadius], index) => {
  const [bottom, bottomRadius] = PROFILE[index];
  const length = Math.hypot(top - bottom, topRadius - bottomRadius);
  return { bottom, bottomRadius, top, topRadius, length, weight: length * (bottomRadius + topRadius) / 2 };
});
const profileArea = profileSegments.reduce((area, segment) => area + segment.weight, 0);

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

function makePoints() {
  const random = seededRandom(18431);
  const points = [];
  const step = TAU / APERTURES;
  while (points.length < POINT_COUNT) {
    let area = random() * profileArea;
    const segment = profileSegments.find((candidate) => (area -= candidate.weight) <= 0) ?? profileSegments.at(-1);
    const along = random();
    const y = segment.bottom + (segment.top - segment.bottom) * along;
    const angle = random() * TAU;
    const sin = Math.sin(angle);
    const cos = Math.cos(angle);
    const radius = segment.bottomRadius + (segment.topRadius - segment.bottomRadius) * along;
    const boreAngle = angle - Math.round(angle / step) * step;
    const toBore = Math.hypot(Math.sin(boreAngle) * radius, y - APERTURE_Y);
    if (toBore < APERTURE_RADIUS) continue;

    const grain = 0.004 * Math.sin(angle * 11 + y * 16) + (random() - 0.5) * 0.008;
    const x = (radius + grain) * sin;
    const z = (radius + grain) * cos;
    const edge = ease(0.27, 0.65, x) * ease(-0.44, -0.14, y) * (1 - ease(0.33, 0.59, y));
    if (random() < edge * 0.47) continue;
    const loose = random() < edge * 0.75 ? edge * (0.22 + random() * 0.88) : 0;
    const radialNormal = (segment.top - segment.bottom) / segment.length;
    const lip = toBore < APERTURE_RADIUS + 0.028;
    points.push({
      x: x + loose * (0.12 + random() * 0.36), y: y + loose * (random() - 0.44) * 0.43,
      z: z + loose * (random() - 0.48) * 0.45,
      nx: sin * radialNormal, ny: (segment.bottomRadius - segment.topRadius) / segment.length,
      nz: cos * radialNormal, tone: random(), variation: random(), loose, lip, plane: false,
    });
  }

  // The edge and interior of each opening have their own points and surface normals.
  for (let bore = 0; bore < APERTURES; bore++) {
    const angle = bore * step;
    const sin = Math.sin(angle);
    const cos = Math.cos(angle);
    for (let i = 0; i < 190; i++) {
      const azimuth = random() * TAU;
      const radius = APERTURE_RADIUS * (0.98 + random() * 0.053);
      const across = Math.cos(azimuth) * radius;
      const y = APERTURE_Y + Math.sin(azimuth) * radius;
      const depth = 0.651 - random() ** 1.7 * 0.21;
      points.push({
        x: sin * depth + cos * across, y, z: cos * depth - sin * across,
        nx: sin * 0.37 - cos * Math.cos(azimuth) * 0.7,
        ny: -Math.sin(azimuth) * 0.6, nz: cos * 0.37 + sin * Math.cos(azimuth) * 0.7,
        tone: random(), variation: random(), loose: 0, lip: depth > 0.628, plane: false,
      });
    }
  }

  // Sparse, broken elliptical contours suggest water without mirroring the sculpture.
  for (let i = 0; i < PLANE_COUNT; i++) {
    const angle = random() * TAU;
    const band = 0.64 + Math.floor(random() * 7) * 0.185 + (random() - 0.5) * 0.068;
    points.push({
      x: Math.sin(angle) * band, y: -1.02, z: Math.cos(angle) * band,
      nx: 0, ny: 0, nz: 1, tone: random(), variation: random(), loose: 0, lip: false, plane: true,
    });
  }
  return points;
}

function makeWebGL(canvas) {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true, depth: false });
  if (!gl) return null;

  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
    gl.deleteShader(shader);
    return null;
  }

  const vertex = compile(gl.VERTEX_SHADER, `
    attribute vec4 aPoint;
    attribute float aTone;
    uniform float uPixelRatio;
    varying float vOpacity;
    varying vec3 vColor;
    ${PALETTE.map((rgb, index) => `const vec3 c${index} = vec3(${rgb.map((value) => (value / 255).toFixed(4)).join(',')});`).join('\n')}
    void main() {
      gl_Position = vec4(aPoint.xy, 0.0, 1.0);
      gl_PointSize = max(1.0, aPoint.z * uPixelRatio);
      vOpacity = aPoint.w;
      vColor = c0;
      ${PALETTE.slice(1).map((_, index) => `if (aTone > ${index}.5) vColor = c${index + 1};`).join('\n')}
    }
  `);
  const fragment = compile(gl.FRAGMENT_SHADER, `
    precision mediump float;
    varying float vOpacity;
    varying vec3 vColor;
    void main() {
      float r = length(gl_PointCoord - 0.5);
      float coverage = 1.0 - smoothstep(0.19, 0.5, r);
      gl_FragColor = vec4(vColor, vOpacity * coverage);
    }
  `);
  const program = gl.createProgram();
  if (vertex && fragment) {
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
  }
  if (vertex) gl.deleteShader(vertex);
  if (fragment) gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }

  const buffer = gl.createBuffer();
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const point = gl.getAttribLocation(program, 'aPoint');
  const tone = gl.getAttribLocation(program, 'aTone');
  gl.enableVertexAttribArray(point);
  gl.enableVertexAttribArray(tone);
  gl.vertexAttribPointer(point, 4, gl.FLOAT, false, VERTEX_SIZE * 4, 0);
  gl.vertexAttribPointer(tone, 1, gl.FLOAT, false, VERTEX_SIZE * 4, 16);
  const pixelRatio = gl.getUniformLocation(program, 'uPixelRatio');

  return {
    canvas,
    draw(vertices, count, ratio) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform1f(pixelRatio, ratio);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.POINTS, 0, count);
    },
    dispose() {
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    },
  };
}

function makeCanvas2D(canvas) {
  const context = canvas.getContext('2d');
  if (!context) return null;
  const colors = PALETTE.map((color) => `rgb(${color.join(' ')})`);
  return {
    canvas,
    draw(vertices, count, ratio, width, height) {
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, height);
      for (let i = 0; i < count * VERTEX_SIZE; i += VERTEX_SIZE) {
        const radius = vertices[i + 2] * 0.35;
        const x = (vertices[i] + 1) * width * 0.5;
        const y = (1 - vertices[i + 1]) * height * 0.5;
        context.globalAlpha = vertices[i + 3];
        context.fillStyle = colors[vertices[i + 4]];
        context.beginPath();
        context.arc(x, y, radius, 0, TAU);
        context.fill();
      }
    },
    dispose() {},
  };
}

/** A decorative surface driven by the Journal collection's existing clock. */
export function createJournalSculpture(stage, invalidate) {
  const canvas = stage?.querySelector('canvas');
  if (!(canvas instanceof HTMLCanvasElement)) return null;

  const controller = new AbortController();
  const listeners = { signal: controller.signal, passive: true };
  const pointer = { x: 0, y: 0, strength: 0, target: 0, releaseAt: 0 };
  const pulses = [];
  let renderer = null;
  let points, vertices, displacement;
  let clock = 0, previousTime = null, lastPulse = -1;
  let yaw = REST_YAW, pitch = REST_PITCH;
  let inView = false, active = false;
  let width = 0, height = 0, ratio = 1;

  function activate() {
    if (renderer) return true;
    renderer = makeWebGL(canvas);
    if (renderer) canvas.addEventListener('webglcontextlost', onContextLost, { ...listeners, once: true });
    else useCanvasFallback();
    if (!renderer) return false;
    points = makePoints();
    vertices = new Float32Array(points.length * VERTEX_SIZE);
    displacement = new Float32Array(points.length * 4);
    return true;
  }

  function useCanvasFallback() {
    const original = renderer?.canvas ?? canvas;
    renderer?.dispose();
    renderer = makeCanvas2D(original.cloneNode(false));
    if (renderer) original.replaceWith(renderer.canvas);
  }

  function onContextLost(event) {
    event.preventDefault();
    delete stage.dataset.rendered;
    useCanvasFallback();
    if (renderer) {
      resize(ratio);
      invalidate();
    } else {
      destroy();
    }
  }

  function resize(nextRatio) {
    width = stage.clientWidth;
    height = stage.clientHeight;
    ratio = nextRatio;
    if (!renderer) return;
    const drawingCanvas = renderer.canvas;
    const pixelWidth = Math.round(width * ratio);
    const pixelHeight = Math.round(height * ratio);
    if (drawingCanvas.width !== pixelWidth) drawingCanvas.width = pixelWidth;
    if (drawingCanvas.height !== pixelHeight) drawingCanvas.height = pixelHeight;
  }

  function updatePoint(index, x, y, scale, dt, damping) {
    const offset = index * 4;
    const dx = x - pointer.x;
    const dy = y - pointer.y;
    const radius = clamp(scale * 0.42, 36, 104);
    const distance = Math.hypot(dx, dy);
    let forceX = 0;
    let forceY = 0;
    if (distance < radius && pointer.strength > 0.002) {
      const push = (1 - ease(0, radius, distance)) * pointer.strength * radius * 0.42;
      forceX += dx * push / Math.max(distance, 3);
      forceY += dy * push / Math.max(distance, 3);
    }
    for (const pulse of pulses) {
      const pulseX = x - pulse.x;
      const pulseY = y - pulse.y;
      const fromPulse = Math.hypot(pulseX, pulseY);
      const age = clock - pulse.start;
      const band = (fromPulse - age * scale * 1.82) / (13 + scale * 0.035);
      if (Math.abs(band) > 3) continue;
      const ripple = Math.sin(band * 2.5) * Math.exp(-band * band * 0.8 - age * 2.6) * pulse.strength;
      forceX += ripple * pulseX / Math.max(fromPulse, 1);
      forceY += ripple * pulseY / Math.max(fromPulse, 1);
    }
    const spring = 158;
    displacement[offset + 2] = (displacement[offset + 2] + (forceX - displacement[offset]) * spring * dt) * damping;
    displacement[offset + 3] = (displacement[offset + 3] + (forceY - displacement[offset + 1]) * spring * dt) * damping;
    displacement[offset] += displacement[offset + 2] * dt;
    displacement[offset + 1] += displacement[offset + 3] * dt;
    return offset;
  }

  function render({ time, motion }, reduced = false) {
    if (!motion || reduced || !inView || !width || !height) {
      if (!active) return;
      active = false;
      previousTime = null;
      pointer.strength = 0;
      leave();
      pulses.length = 0;
      displacement?.fill(0);
      clock = 0;
      lastPulse = -1;
      yaw = REST_YAW;
      pitch = REST_PITCH;
      delete stage.dataset.rendered;
      return;
    }
    try {
      if (!renderer) {
        if (!activate()) { destroy(); return; }
        resize(ratio);
      }
      const dt = previousTime === null ? 0 : clamp(time - previousTime, 0, 0.04);
      previousTime = time;
      clock += dt;
      active = true;
      draw(dt);
    } catch {
      destroy();
    }
  }

  function draw(dt) {
    const animated = dt > 0;
    if (animated) {
      if (pointer.releaseAt && clock >= pointer.releaseAt) leave();
      pointer.strength += (pointer.target - pointer.strength) * (1 - Math.exp(-dt * 13));
      while (pulses.length && clock - pulses[0].start > 1.06) pulses.shift();
      const aimX = clamp((pointer.x / width - 0.5) * 0.2, -0.1, 0.1) * pointer.strength;
      const aimY = clamp((pointer.y / height - 0.5) * 0.13, -0.065, 0.065) * pointer.strength;
      const follow = 1 - Math.exp(-dt * 5);
      yaw += (REST_YAW + Math.sin(clock * 0.46) * 0.145 + aimX - yaw) * follow;
      pitch += (REST_PITCH + Math.sin(clock * 0.37) * 0.029 + aimY - pitch) * follow;
    }
    const sinYaw = Math.sin(yaw);
    const cosYaw = Math.cos(yaw);
    const sinPitch = Math.sin(pitch);
    const cosPitch = Math.cos(pitch);
    const scale = Math.min(width * 0.375, height * 0.423);
    const centerX = width * 0.49;
    const centerY = height * 0.5;
    const inverseWidth = 2 / width;
    const inverseHeight = 2 / height;
    const compact = width < 410;
    const interaction = animated && (pointer.strength > 0.003 || pulses.length > 0);
    const damping = Math.exp(-dt * 16);
    let count = 0;

    for (let i = 0; i < points.length; i++) {
      const point = points[i];
      if (compact && point.variation > (point.plane ? 0.78 : 0.68)) continue;
      const drift = point.loose * (Math.sin(clock * 1.22 + point.variation * TAU) * 0.052 + 0.01);
      const localX = point.x + drift;
      const localY = point.y + drift * 0.46;
      const horizontal = localX * cosYaw + point.z * sinYaw;
      const depth = point.z * cosYaw - localX * sinYaw;
      const vertical = localY * cosPitch - depth * sinPitch;
      const facing = (point.nz * cosYaw - point.nx * sinYaw) * cosPitch + point.ny * sinPitch;
      const rotatedDepth = depth * cosPitch + localY * sinPitch;
      const perspective = 3.4 / (3.4 - rotatedDepth);
      const x = centerX + horizontal * perspective * scale;
      const y = centerY - vertical * perspective * scale;
      const offset = i * 4;
      if (animated && (interaction || Math.abs(displacement[offset]) + Math.abs(displacement[offset + 1]) > 0.018)) {
        updatePoint(i, x, y, scale, dt, damping);
      }
      const motion = Math.hypot(displacement[offset], displacement[offset + 1]);
      const facingLight = ease(-0.3, 0.64, facing);
      const depthLight = ease(-0.5, 0.72, rotatedDepth);
      const baseAlpha = point.plane ? 0.115 + point.tone * 0.115 : 0.06 + facingLight * 0.43 + depthLight * 0.17;
      const lithic = ease(-0.33, 0.51, point.y) * (1 - ease(0.25, 0.76, point.x));
      const gold = point.tone > 0.93 && (point.lip || lithic > 0.38 || motion > 3.1);
      const tone = gold ? 6 : clamp(Math.floor((1 - facingLight) * 3.1 + point.tone * 1.9 + (point.plane ? 2 : 0)), 0, 5);
      const alpha = baseAlpha * (0.64 + point.variation * 0.36) * (1 - point.loose * 0.69);
      const diameter = (0.86 + (point.variation ** 2) * 1.81 + (point.lip ? 0.18 : 0)) * perspective * (compact ? 0.83 : 1);
      const vertex = count * VERTEX_SIZE;
      vertices[vertex] = (x + displacement[offset]) * inverseWidth - 1;
      vertices[vertex + 1] = 1 - (y + displacement[offset + 1]) * inverseHeight;
      vertices[vertex + 2] = diameter + Math.min(motion * 0.021, 0.42);
      vertices[vertex + 3] = clamp(alpha + motion * 0.0035, 0, 0.76);
      vertices[vertex + 4] = tone;
      count++;
    }
    renderer.draw(vertices, count, ratio, width, height);
    if (stage.dataset.rendered === undefined) stage.dataset.rendered = '';
  }

  function onPointer(event) {
    if (!active || document.hidden) return;
    const tap = event.type === 'pointerup';
    if (tap !== (event.pointerType === 'touch')) return;
    const bounds = stage.getBoundingClientRect();
    const x = event.clientX - bounds.left;
    const y = event.clientY - bounds.top;
    const travel = Math.hypot(x - pointer.x, y - pointer.y);
    const first = pointer.target === 0;
    pointer.x = x;
    pointer.y = y;
    pointer.releaseAt = tap ? clock + 0.23 : 0;
    pointer.target = 1;
    if (!tap && !first && (travel < 9 || clock - lastPulse < 0.14)) return;
    const strength = clamp(bounds.height * (tap ? 0.047 : 0.031), 7, 24);
    pulses.push({ x, y, start: clock, strength });
    if (pulses.length > 4) pulses.shift();
    lastPulse = clock;
  }

  function leave() {
    pointer.target = 0;
    pointer.releaseAt = 0;
  }

  function destroy() {
    active = false;
    inView = false;
    controller.abort();
    visibility.disconnect();
    renderer?.dispose();
    renderer = null;
    delete stage.dataset.rendered;
  }

  const visibility = new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    if (!inView) leave();
    invalidate();
  });
  visibility.observe(stage);
  stage.addEventListener('pointermove', onPointer, listeners);
  stage.addEventListener('pointerup', onPointer, listeners);
  stage.addEventListener('pointerleave', leave, listeners);
  stage.addEventListener('pointercancel', leave, listeners);
  return { render, resize, destroy };
}
