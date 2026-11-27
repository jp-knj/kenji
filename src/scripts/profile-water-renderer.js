/**
 * Dependency-free WebGL 1 enhancement for Kenji's profile field.
 *
 * Coordinates in frame.points are already projected CSS pixels. Stride 8:
 *   x, y, depth, alpha, radius, kind, flex, seed
 * The caller owns scene animation and reflected/input lighting.
 * Coordinates, opacity and radius are used directly; legacy mirror points
 * (kind 2) are discarded. The landscape stays fixed behind the point field.
 * No heading copy, mirrored texture or offscreen framebuffer is used. The common pale lake and input rings are background color only.
 *
 * Context loss invalidates the instance. The caller should show its static
 * fallback, destroy this renderer, and create another instance after restore.
 */
export function createProfileRenderer(canvas) {
  if (!canvas || typeof canvas.getContext !== 'function') throw new TypeError('A canvas is required.');
  const options = { alpha: false, antialias: false, depth: false, stencil: false,
    premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'low-power' };
  const gl = canvas.getContext('webgl', options) || canvas.getContext('experimental-webgl', options);
  if (!gl) throw new Error('WebGL is unavailable for the profile field.');

  const MAX_PIXELS = 3 * 1024 * 1024;
  const MAX_RIPPLES = 6;
  const maxTexture = Math.min(3072, gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
  const maxPointSize = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)[1];
  const precisionInfo = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
  const precision = precisionInfo && precisionInfo.precision > 0 ? 'highp' : 'mediump';
  const objects = { buffers: [], textures: [], programs: [] };
  const stats = { engine: 'webgl', renderedFrames: 0, contextLost: false, invalidated: false,
    width: 1, height: 1, dpr: 1, bufferWidth: 1, bufferHeight: 1, points: 0, waterline: 0, destroyed: false };
  let width = 1, height = 1, pixelRatio = 1, bufferWidth = 1, bufferHeight = 1;
  let pointCapacity = 0, uploadsDirty = true;
  const rippleData = new Float32Array(MAX_RIPPLES * 4);

  function compile(type, source) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('Unable to allocate a WebGL shader.');
    gl.shaderSource(shader, source); gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader) || 'No shader compiler diagnostic.';
      gl.deleteShader(shader);
      throw new Error(`Profile ${type === gl.VERTEX_SHADER ? 'vertex' : 'fragment'} shader failed: ${log}`);
    }
    return shader;
  }
  function program(vertexSource, fragmentSource) {
    const vertex = compile(gl.VERTEX_SHADER, vertexSource);
    let fragment, result;
    try {
      fragment = compile(gl.FRAGMENT_SHADER, fragmentSource);
      result = gl.createProgram();
      if (!result) throw new Error('Unable to allocate a WebGL program.');
      gl.attachShader(result, vertex); gl.attachShader(result, fragment); gl.linkProgram(result);
      if (!gl.getProgramParameter(result, gl.LINK_STATUS)) {
        const log = gl.getProgramInfoLog(result) || 'No program linker diagnostic.';
        throw new Error(`Profile shader linking failed: ${log}`);
      }
      objects.programs.push(result);
      return result;
    } catch (error) { if (result) gl.deleteProgram(result); throw error; }
    finally { gl.deleteShader(vertex); if (fragment) gl.deleteShader(fragment); }
  }
  function buffer(data, usage) {
    const result = gl.createBuffer();
    if (!result) throw new Error('Unable to allocate a profile vertex buffer.');
    objects.buffers.push(result); gl.bindBuffer(gl.ARRAY_BUFFER, result);
    gl.bufferData(gl.ARRAY_BUFFER, data, usage); return result;
  }
  function texture() {
    const result = gl.createTexture();
    if (!result) throw new Error('Unable to allocate a profile texture.');
    objects.textures.push(result); gl.bindTexture(gl.TEXTURE_2D, result);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    return result;
  }
  function uniforms(p, names) {
    return Object.fromEntries(names.map(name => [name, gl.getUniformLocation(p, name)]));
  }

  const pointVertex = `
    precision highp float;
    attribute vec3 aPosition;
    attribute vec3 aAppearance; // alpha, CSS radius, kind; other stride fields are unused
    uniform vec2 uViewport;
    uniform vec2 uPointScale; // physical pixels per CSS px, hardware limit
    varying ${precision} vec3 vColor;
    varying ${precision} float vAlpha;
    varying ${precision} float vSize;
    void main() {
      float kind = aAppearance.z;
      bool mirrored = abs(kind - 2.0) < 0.25;
      vAlpha = mirrored || aAppearance.y <= 0.0 ? 0.0 : clamp(aAppearance.x, 0.0, 1.0);
      vec3 ink = vec3(0.1843, 0.3647, 0.4588);
      if (abs(kind - 1.0) < 0.25 || abs(kind - 5.0) < 0.25) ink = vec3(0.255, 0.438, 0.462);
      if (abs(kind - 3.0) < 0.25) ink = vec3(0.310, 0.490, 0.610);
      if (abs(kind - 8.0) < 0.25) ink = vec3(0.1647, 0.3059, 0.4353);
      if (abs(kind - 9.0) < 0.25) ink = vec3(0.2157, 0.3922, 0.3765);
      if (abs(kind - 10.0) < 0.25) ink = vec3(0.455, 0.337, 0.478);
      vColor = ink;
      vSize = clamp(aAppearance.y * 2.0 * uPointScale.x, 1.0, uPointScale.y);
      gl_PointSize = vSize;
      // No force field or morph adjustment here. Fixed and movable marks both
      // use the controller's positions, including its reduced-motion result.
      gl_Position = vAlpha > 0.0001
        ? vec4(aPosition.x / uViewport.x * 2.0 - 1.0, 1.0 - aPosition.y / uViewport.y * 2.0, 0.0, 1.0)
        : vec4(2.0, 2.0, 2.0, 1.0);
    }`;
  const pointFragment = `
    precision ${precision} float;
    varying ${precision} vec3 vColor;
    varying ${precision} float vAlpha;
    varying ${precision} float vSize;
    void main() {
      float r = length(gl_PointCoord - 0.5) * 2.0;
      if (r >= 1.0 || vAlpha <= 0.0001) discard;
      float edge = 1.0 - smoothstep(max(0.0, 1.0 - 1.8 / max(vSize, 1.0)), 1.0, r);
      float alpha = edge * vAlpha;
      gl_FragColor = vec4(vColor * alpha, alpha);
    }`;
  const screenVertex = `
    precision highp float;
    attribute vec2 aPosition;
    varying ${precision} vec2 vUv;
    void main() { vUv = aPosition * 0.5 + 0.5; gl_Position = vec4(aPosition, 0.0, 1.0); }`;
  const screenFragment = `
    precision ${precision} float;
    varying ${precision} vec2 vUv;
    uniform sampler2D uLandscape;
    uniform vec2 uViewport;
    uniform vec3 uState; // seconds, city mix, fixed waterline CSS y
    uniform vec2 uFlags; // selected scene, landscape present
    uniform vec4 uRipples[${MAX_RIPPLES}]; // CSS x/y, age seconds, strength
    uniform int uRippleCount;
    float hash(vec2 p) {
      p = fract(p * vec2(0.1031, 0.11369));
      p += dot(p, p.yx + 19.19);
      return fract((p.x + p.y) * p.x);
    }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
    }
    void main() {
      vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
      vec2 p = uv * uViewport;
      float t = uState.x;
      float city = clamp(uState.y, 0.0, 1.0);
      vec3 pale = vec3(0.9294, 0.9569, 0.9725);
      float haze = noise(uv * vec2(2.2, 2.5) + vec2(t * 0.008, -t * 0.005));
      vec2 washPosition = (uv - vec2(0.69, 0.39)) * vec2(1.1, 1.4);
      float wash = exp(-dot(washPosition, washPosition) * 3.0);
      vec3 color = mix(pale, vec3(0.876, 0.929, 0.957), wash * 0.30 + haze * 0.045);
      if (uFlags.x > 1.5) color = mix(color, vec3(0.915, 0.944, 0.974), 0.16);

      // The landscape is composited at its original UV; ripples never bend it.
      if (uFlags.y > 0.5) {
        vec4 land = texture2D(uLandscape, vUv) * city;
        color = land.rgb + color * (1.0 - land.a);
      }
      float waterline = uState.z;
      float depth = clamp((p.y - waterline) / max(1.0, uViewport.y - waterline), 0.0, 1.0);
      float lake = smoothstep(waterline - 3.0, waterline + 20.0, p.y);
      lake *= 1.0 - smoothstep(0.44, 0.72, abs(uv.x - 0.51));
      if (lake > 0.0001) {
        // Color and thin highlights suggest water, without copying any mark
        // or displacing the lake edge. This field is shared by all states.
        float field = noise(vec2(uv.x * 3.7 + t * 0.014, depth * 4.8 - t * 0.009));
        vec3 waterColor = mix(vec3(0.877, 0.933, 0.958), vec3(0.808, 0.897, 0.926), depth * 0.52 + field * 0.08);
        color = mix(color, waterColor, lake * (0.33 + depth * 0.28));
        float phase = depth * 68.0 + sin(uv.x * 7.0 + t * 0.10) * 1.15 + field * 0.9;
        float thin = clamp(44.0 / max(1.0, uViewport.y - waterline), 0.035, 0.14);
        float crest = 1.0 - smoothstep(thin, thin * 2.6, abs(sin(phase)));
        float gate = smoothstep(0.38, 0.68, noise(vec2(uv.x * 5.4, depth * 9.0 + t * 0.015)));
        float light = crest * gate * (0.038 + depth * 0.025);
        color = mix(color, vec3(0.987, 0.995, 0.998), light * lake);
      }
      // Pointer rings may originate anywhere in the field. They alter only
      // background ink, not the mountains, shoreline or projected point data.
      float ringInk = 0.0;
      for (int i = 0; i < ${MAX_RIPPLES}; i++) {
        if (i < uRippleCount) {
          vec4 ripple = uRipples[i];
          float distanceToRing = abs(length(p - ripple.xy) - ripple.z * 175.0);
          float life = smoothstep(0.025, 0.14, ripple.z)
            * (1.0 - smoothstep(3.5, 4.2, ripple.z)) * exp(-ripple.z * 0.85) * ripple.w;
          float line = 1.0 - smoothstep(0.25, 0.95, distanceToRing);
          float softEdge = 1.0 - smoothstep(0.6, 2.4, distanceToRing);
          ringInk += life * (line * 0.080 + softEdge * 0.010);
        }
      }
      color = mix(color, vec3(0.255, 0.455, 0.549), min(ringInk, 0.15));
      gl_FragColor = vec4(color, 1.0);
    }`;

  let pointsProgram, screenProgram, pointBuffer, screenBuffer, landscape;
  let pointUniforms, screenUniforms, pointAttributes, screenAttribute;
  try {
    pointsProgram = program(pointVertex, pointFragment);
    screenProgram = program(screenVertex, screenFragment);
    pointUniforms = uniforms(pointsProgram, ['uViewport', 'uPointScale']);
    screenUniforms = uniforms(screenProgram, ['uLandscape', 'uViewport', 'uState', 'uFlags', 'uRipples[0]', 'uRippleCount']);
    pointAttributes = ['aPosition', 'aAppearance'].map(name => gl.getAttribLocation(pointsProgram, name));
    screenAttribute = gl.getAttribLocation(screenProgram, 'aPosition');
    pointBuffer = buffer(32, gl.DYNAMIC_DRAW);
    screenBuffer = buffer(new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    landscape = { texture: texture(), source: null, version: -1, scratch: null };
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  } catch (error) { disposeObjects(); throw error; }

  function onContextLost(event) {
    event.preventDefault(); stats.contextLost = true; stats.invalidated = true;
  }
  function onContextRestored() { stats.contextLost = false; stats.invalidated = true; }
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);

  function assertUsable() {
    if (stats.destroyed) throw new Error('This profile renderer has been destroyed.');
    if (stats.invalidated || gl.isContextLost()) {
      stats.contextLost = gl.isContextLost(); stats.invalidated = true;
      throw new Error('The profile WebGL context was lost. Create a new renderer after restoring it.');
    }
  }
  function resize(cssWidth, cssHeight, dpr = 1) {
    assertUsable();
    if (!Number.isFinite(cssWidth) || !Number.isFinite(cssHeight) || cssWidth <= 0 || cssHeight <= 0) {
      throw new RangeError('Profile viewport dimensions must be finite and positive.');
    }
    width = cssWidth; height = cssHeight;
    const wanted = Math.min(2, Math.max(0.25, Number.isFinite(dpr) ? dpr : 1));
    pixelRatio = Math.min(wanted, maxTexture / width, maxTexture / height, Math.sqrt(MAX_PIXELS / (width * height)));
    const nextWidth = Math.max(1, Math.floor(width * pixelRatio));
    const nextHeight = Math.max(1, Math.floor(height * pixelRatio));
    pixelRatio = Math.min(nextWidth / width, nextHeight / height);
    if (nextWidth !== bufferWidth || nextHeight !== bufferHeight || canvas.width !== nextWidth || canvas.height !== nextHeight) {
      bufferWidth = nextWidth; bufferHeight = nextHeight;
      canvas.width = bufferWidth; canvas.height = bufferHeight;
      uploadsDirty = true;
    }
    Object.assign(stats, { width, height, dpr: pixelRatio, bufferWidth, bufferHeight });
    return { width, height, dpr: pixelRatio, bufferWidth, bufferHeight };
  }
  function upload(item, source, version) {
    if (!source) { item.source = null; item.version = version; return false; }
    if (!source.width || !source.height) { item.source = null; return false; }
    if (!uploadsDirty && item.source === source && item.version === version) return true;
    let image = source;
    const ratio = Math.min(1, maxTexture / source.width, maxTexture / source.height, Math.sqrt(MAX_PIXELS / (source.width * source.height)));
    if (ratio < 1) {
      if (!item.scratch) item.scratch = canvas.ownerDocument.createElement('canvas');
      item.scratch.width = Math.max(1, Math.floor(source.width * ratio));
      item.scratch.height = Math.max(1, Math.floor(source.height * ratio));
      const context = item.scratch.getContext('2d');
      if (!context) throw new Error('Unable to prepare the profile canvas texture.');
      context.clearRect(0, 0, item.scratch.width, item.scratch.height);
      context.drawImage(source, 0, 0, item.scratch.width, item.scratch.height); image = item.scratch;
    }
    gl.bindTexture(gl.TEXTURE_2D, item.texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image); }
    finally { gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); }
    const error = gl.getError();
    if (error !== gl.NO_ERROR) throw new Error(`Profile texture upload failed (0x${error.toString(16)}).`);
    item.source = source; item.version = version; return true;
  }

  function render(frame) {
    assertUsable();
    if (!frame || !(frame.points instanceof Float32Array)) throw new TypeError('Profile frame.points must be a Float32Array.');
    const count = frame.count;
    if (!Number.isInteger(count) || count < 0 || count * 8 > frame.points.length) throw new RangeError('Profile point count exceeds the stride-8 buffer.');
    const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
    const reduced = Boolean(frame.reducedMotion);
    const time = reduced ? 0 : finite(frame.time);
    const cityMix = Math.max(0, Math.min(1, finite(frame.cityMix)));
    const waterline = Math.max(0, Math.min(height + 24, finite(frame.waterline, height * .67)));
    const version = finite(frame.textureVersion);
    const hasLandscape = upload(landscape, frame.landscapeTexture, version);
    uploadsDirty = false;

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST);
    gl.viewport(0, 0, bufferWidth, bufferHeight);
    gl.disable(gl.BLEND);
    gl.useProgram(screenProgram); gl.bindBuffer(gl.ARRAY_BUFFER, screenBuffer);
    gl.enableVertexAttribArray(screenAttribute); gl.vertexAttribPointer(screenAttribute, 2, gl.FLOAT, false, 0, 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, landscape.texture);
    gl.uniform1i(screenUniforms.uLandscape, 0);
    gl.uniform2f(screenUniforms.uViewport, width, height);
    gl.uniform3f(screenUniforms.uState, time, cityMix, waterline);
    gl.uniform2f(screenUniforms.uFlags, finite(frame.scene), hasLandscape ? 1 : 0);
    rippleData.fill(0); let rippleCount = 0;
    if (!reduced) {
      for (const ripple of frame.ripples || []) {
        if (rippleCount >= MAX_RIPPLES) break;
        if (!ripple || !Number.isFinite(ripple.x) || !Number.isFinite(ripple.y) || !Number.isFinite(ripple.age) || ripple.age < 0 || ripple.age > 4.2) continue;
        const at = rippleCount++ * 4;
        rippleData[at] = ripple.x; rippleData[at + 1] = ripple.y; rippleData[at + 2] = ripple.age;
        rippleData[at + 3] = Math.max(0, Math.min(1.5, finite(ripple.strength, 1)));
      }
    }
    gl.uniform4fv(screenUniforms['uRipples[0]'], rippleData); gl.uniform1i(screenUniforms.uRippleCount, rippleCount);
    gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disableVertexAttribArray(screenAttribute);

    // Draw directly to the output after the atmosphere. There are no scene
    // copies or reflected passes; the CPU has already applied the interaction.
    gl.bindBuffer(gl.ARRAY_BUFFER, pointBuffer);
    if (count > pointCapacity) {
      pointCapacity = Math.max(64, 2 ** Math.ceil(Math.log2(count)));
      gl.bufferData(gl.ARRAY_BUFFER, pointCapacity * 8 * 4, gl.DYNAMIC_DRAW);
    }
    if (count) gl.bufferSubData(gl.ARRAY_BUFFER, 0, frame.points.subarray(0, count * 8));
    gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(pointsProgram);
    pointAttributes.forEach(index => gl.enableVertexAttribArray(index));
    gl.vertexAttribPointer(pointAttributes[0], 3, gl.FLOAT, false, 32, 0);
    gl.vertexAttribPointer(pointAttributes[1], 3, gl.FLOAT, false, 32, 12);
    gl.uniform2f(pointUniforms.uViewport, width, height);
    gl.uniform2f(pointUniforms.uPointScale, pixelRatio, maxPointSize);
    if (count) gl.drawArrays(gl.POINTS, 0, count);
    pointAttributes.forEach(index => gl.disableVertexAttribArray(index));
    gl.disable(gl.BLEND);
    const error = gl.getError();
    if (error !== gl.NO_ERROR) throw new Error(`Profile WebGL drawing failed (0x${error.toString(16)}).`);
    stats.renderedFrames++; stats.points = count; stats.waterline = waterline;
  }

  function disposeObjects() {
    objects.textures.forEach(item => gl.deleteTexture(item));
    objects.buffers.forEach(item => gl.deleteBuffer(item));
    objects.programs.forEach(item => gl.deleteProgram(item));
    Object.values(objects).forEach(items => { items.length = 0; });
  }
  function destroy() {
    if (stats.destroyed) return;
    stats.destroyed = true;
    canvas.removeEventListener('webglcontextlost', onContextLost);
    canvas.removeEventListener('webglcontextrestored', onContextRestored);
    disposeObjects();
    landscape.source = null;
    if (landscape.scratch) {
      landscape.scratch.width = 1; landscape.scratch.height = 1; landscape.scratch = null;
    }
  }
  return { engine: 'webgl', resize, render, destroy, get diagnostics() { return { ...stats }; } };
}
