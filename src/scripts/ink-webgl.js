import { liquidStippleGLSL } from './liquid-stipple.js';
import { createLiquidFlow } from './liquid-flow.js';

/** Liquid pigment for Hero; photographic ink and halftone for the work card. */
export function mountInkWebGL(root, { motion = true, variant = 'hero' } = {}) {
  const canvas = root?.querySelector('[data-ink-water]');
  const image = root?.querySelector('img');
  if (!canvas || !image) return null;
  canvas.style.visibility = 'hidden';

  const attributes = { alpha: false, antialias: false, depth: false, stencil: false,
    premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'low-power' };
  let gl;
  try { gl = canvas.getContext('webgl2', attributes) || canvas.getContext('webgl', attributes); }
  catch { return null; }
  if (!gl) return null;

  const webgl2 = typeof gl.texStorage2D === 'function';
  const derivatives = webgl2 || Boolean(gl.getExtension('OES_standard_derivatives'));
  const precision = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision ? 'highp' : 'mediump';
  const vertexSource = `${webgl2 ? '#version 300 es\n' : ''}
    precision highp float;
    ${webgl2 ? 'in' : 'attribute'} vec2 a_position;
    ${webgl2 ? 'out' : 'varying'} ${precision} vec2 v_uv;
    void main() { v_uv = a_position * .5 + .5; gl_Position = vec4(a_position, 0., 1.); }
  `;
  const fragmentSource = `${webgl2 ? '#version 300 es\n' : ''}
    ${!webgl2 && derivatives ? '#extension GL_OES_standard_derivatives : enable' : ''}
    ${derivatives ? '#define HAS_DERIVATIVES' : ''}
    precision ${precision} float;
    ${webgl2 ? 'in' : 'varying'} ${precision} vec2 v_uv;
    ${webgl2 ? 'out vec4 outColor;' : ''}
    uniform sampler2D u_image;
    uniform sampler2D u_flow;
    uniform vec2 u_size;
    uniform vec2 u_imageSize;
    uniform vec3 u_pointer;
    uniform float u_time;
    uniform float u_hero;
    uniform float u_dpr;

    const vec3 BLUE = vec3(.184314, .341176, .847059);
    const vec3 PAPER = vec3(.964706, .952941, .917647);
    const vec3 TAN = vec3(.690196, .580392, .411765);
    const vec3 CHARCOAL = vec3(.243137, .239216, .247059);
    const vec3 DEEP_BLUE = vec3(.080, .164, .392);

    float hash(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * .1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }
    float noise(vec2 p) {
      vec2 cell = floor(p), f = fract(p);
      f = f * f * (3. - 2. * f);
      return mix(mix(hash(cell), hash(cell + vec2(1., 0.)), f.x),
        mix(hash(cell + vec2(0., 1.)), hash(cell + vec2(1., 1.)), f.x), f.y);
    }
    float luma(vec3 color) { return dot(color, vec3(.2126, .7152, .0722)); }
    vec2 cover(vec2 uv) {
      float boxAspect = u_size.x / u_size.y;
      float imageAspect = u_imageSize.x / u_imageSize.y;
      vec2 fit = boxAspect > imageAspect ? vec2(1., imageAspect / boxAspect) : vec2(boxAspect / imageAspect, 1.);
      return (uv - .5) * fit + .5;
    }
    vec2 current(vec2 uv) {
      // Tiny phase differences feel like water, while the photograph stays clear.
      vec2 flow = vec2(sin(uv.y * 20. + u_time * .19), cos(uv.x * 12. - uv.y * 4. + u_time * .13));
      uv += flow * vec2(.0027, .0015);
      vec2 distanceToPointer = (uv - u_pointer.xy) * u_size;
      float distance = length(distanceToPointer);
      float ripple = sin(distance * .042 - u_time * 1.45) * exp(-distance / 120.) * u_pointer.z;
      uv += vec2(ripple * .008, ripple * .0025);
      return uv;
    }
    vec3 photograph(vec2 uv) {
      vec2 source = clamp(cover(current(uv)), .001, .999);
      return ${webgl2 ? 'texture' : 'texture2D'}(u_image, vec2(source.x, 1. - source.y)).rgb;
    }
    vec3 flowSample(vec2 uv) {
      return ${webgl2 ? 'texture' : 'texture2D'}(u_flow, clamp(uv, .001, .999)).rgb;
    }
    ${liquidStippleGLSL}
    void main() {
      vec2 uv = vec2(v_uv.x, 1. - v_uv.y);
      if (u_hero > .5) {
        ${webgl2 ? 'outColor' : 'gl_FragColor'} = vec4(liquidStipple(uv), 1.);
        return;
      }
      vec2 pixels = uv * u_size;
      vec3 photo = photograph(uv);
      float light = clamp((luma(photo) - .12) * 1.33, 0., 1.);

      // A warm print keeps the source image visible instead of becoming a filter.
      vec3 warmInk = mix(CHARCOAL * .72, TAN, smoothstep(.02, .58, light));
      warmInk = mix(warmInk, PAPER, smoothstep(.52, .98, light));
      vec3 naturalPhoto = clamp((photo - .06) * 1.12, 0., 1.);
      vec3 warmPhoto = mix(naturalPhoto, warmInk, .65);
      vec3 bluePhoto = mix(DEEP_BLUE, BLUE, smoothstep(.02, .58, light));
      bluePhoto = mix(bluePhoto, PAPER, smoothstep(.50, .98, light));

      // Quantization and density both sample the same underlying water image.
      float spacing = u_size.x < 600. ? 5.2 : 6.0;
      mat2 rotation = mat2(.978148, -.207912, .207912, .978148);
      mat2 inverseRotation = mat2(.978148, .207912, -.207912, .978148);
      vec2 screen = rotation * pixels / spacing;
      vec2 cell = floor(screen);
      vec2 cellUV = (inverseRotation * ((cell + .5) * spacing)) / u_size;
      float cellLight = clamp((luma(photograph(cellUV)) - .12) * 1.33, 0., 1.);
      float coverage = clamp(pow(1. - cellLight, 1.25), .015, .99);
      float radius = sqrt(coverage) * .665;
      // Ink catches the tooth of the paper; the print grid still carries the image.
      radius += (hash(cell) - .5) * .055;
      float tooth = (hash(floor(pixels * 1.35)) - .5) * .045;
      float dotMask = 1. - smoothstep(radius - .045, radius + .045, length(fract(screen) - .5) + tooth);
      vec3 halftone = mix(PAPER, BLUE, dotMask);

      // An uneven ink boundary is continuous, and never a straight split-screen.
      float boundary = .40 + sin(uv.y * 9. - u_time * .045) * .075 + sin(uv.y * 19. + 1.1) * .028;
      boundary += (light - .5) * .06;
      float printed = smoothstep(boundary - .10, boundary + .20, uv.x);
      float pointerDistance = length((uv - u_pointer.xy) * u_size);
      float reveal = exp(-pow(pointerDistance / 125., 2.)) * u_pointer.z;
      printed *= 1. - reveal * .78;
      float blueWash = smoothstep(.20, .64, uv.x) * .78;
      vec3 imagePrint = mix(warmPhoto, bluePhoto, blueWash);
      vec3 material = mix(imagePrint, halftone, printed);

      // Broad ink pools drift beneath the name; the paper grain itself stays still.
      vec2 inkFlow = uv * vec2(3.1, 5.4);
      inkFlow.x += sin(uv.y * 5. + u_time * .035) * .42;
      inkFlow.y += u_time * .016;
      float pool = noise(inkFlow) * .72 + noise(inkFlow * 2.4 + 7.1) * .28;
      vec3 quietBlue = BLUE * mix(.84, 1.09, pool);
      float waterline = uv.y + sin(uv.x * 6. + 1.0) * .025;
      float scene = mix(1., smoothstep(.43, .65, waterline), u_hero);
      vec3 color = mix(quietBlue, material, scene);
      float grain = hash(floor(pixels * 1.35)) - .5;
      float pulp = noise(pixels * vec2(.13, .33)) - .5;
      color += grain * mix(.034, .046, scene) + pulp * .012;
      ${webgl2 ? 'outColor' : 'gl_FragColor'} = vec4(clamp(color, 0., 1.), 1.);
    }
  `;

  let program, buffer, texture, flowTexture, flow, shaders = [], uniforms = {};
  let flowClock = 0;
  let destroyed = false, contextLost = false, imageUploaded = false, firstFrame = false;
  let width = 0, height = 0, enabled = Boolean(motion), visible = true;
  let frame = 0, lastTime = 0, lastPaint = 0, clock = 0;
  const pointer = { x: .5, y: .7, strength: 0, targetX: .5, targetY: .7, targetStrength: 0 };
  const cleanups = [];

  function listen(target, event, handler, options) {
    target.addEventListener(event, handler, options);
    cleanups.push(() => target.removeEventListener(event, handler, options));
  }
  function fallback(error) {
    canvas.style.visibility = 'hidden';
    delete root.dataset.ready;
    root.dataset.renderer = 'image';
    firstFrame = false;
    cancelAnimationFrame(frame); frame = 0; lastTime = 0;
    if (error) console.warn('Ink water is using its still photograph.', error);
  }
  function compile(type, source) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('Could not allocate a water shader.');
    shaders.push(shader);
    gl.shaderSource(shader, source); gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || 'Water shader compilation failed.');
    return shader;
  }
  function releaseResources() {
    if (buffer) gl.deleteBuffer(buffer);
    if (texture) gl.deleteTexture(texture);
    if (flowTexture) gl.deleteTexture(flowTexture);
    if (program) gl.deleteProgram(program);
    shaders.forEach(shader => gl.deleteShader(shader));
    shaders = []; buffer = texture = flowTexture = program = null;
    flow = null;
    imageUploaded = false;
  }
  function initialize() {
    releaseResources();
    program = gl.createProgram();
    if (!program) throw new Error('Could not allocate a water program.');
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vertexSource));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentSource));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || 'Water shader linking failed.');
    gl.useProgram(program);
    buffer = gl.createBuffer();
    if (!buffer) throw new Error('Could not allocate water geometry.');
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    texture = gl.createTexture();
    if (!texture) throw new Error('Could not allocate a water texture.');
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    flowTexture = gl.createTexture();
    if (!flowTexture) throw new Error('Could not allocate the liquid flow.');
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, flowTexture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128,128,128,255]));
    uniforms = Object.fromEntries(['image','flow','size','imageSize','pointer','time','hero','dpr'].map(key => [key, gl.getUniformLocation(program, `u_${key}`)]));
    gl.uniform1i(uniforms.image, 0);
    gl.uniform1i(uniforms.flow, 1);
    gl.uniform1f(uniforms.hero, variant === 'art' ? 0 : 1);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
  }
  function upload() {
    if (destroyed || contextLost || !image.complete || !image.naturalWidth) return false;
    try {
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.uniform2f(uniforms.imageSize, image.naturalWidth, image.naturalHeight);
      imageUploaded = true;
      return true;
    } catch (error) { fallback(error); return false; }
  }
  function paint() {
    if (destroyed || contextLost || !width || !height || (!imageUploaded && !upload())) return;
    try {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(program);
      gl.uniform2f(uniforms.size, width, height);
      gl.uniform3f(uniforms.pointer, pointer.x, pointer.y, pointer.strength);
      gl.uniform1f(uniforms.time, clock);
      gl.uniform1f(uniforms.dpr, canvas.width / width);
      if (flow) {
        flow.step(clock - flowClock, clock, pointer);
        flowClock = clock;
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, flowTexture);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, flow.width, flow.height, gl.RGBA, gl.UNSIGNED_BYTE, flow.data);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      if (!firstFrame) {
        const error = gl.getError();
        if (error !== gl.NO_ERROR) throw new Error(`Water drawing failed (${error}).`);
        firstFrame = true;
        canvas.style.visibility = 'visible';
        root.dataset.ready = 'true';
        root.dataset.renderer = 'webgl';
      }
    } catch (error) { imageUploaded = false; fallback(error); }
  }
  function requestFrame() {
    if (!destroyed && !contextLost && imageUploaded && enabled && visible && !document.hidden && !frame) frame = requestAnimationFrame(tick);
  }
  function tick(now) {
    frame = 0;
    if (!enabled || !visible || document.hidden || destroyed || contextLost) { lastTime = 0; return; }
    const dt = lastTime ? Math.min((now - lastTime) / 1000, .05) : 0;
    lastTime = now; clock += dt;
    const ease = 1 - Math.exp(-5 * dt);
    pointer.x += (pointer.targetX - pointer.x) * ease;
    pointer.y += (pointer.targetY - pointer.y) * ease;
    pointer.strength += (pointer.targetStrength - pointer.strength) * ease;
    if (now - lastPaint >= 1000 / 30) { paint(); lastPaint = now; }
    requestFrame();
  }
  function resize() {
    if (destroyed || contextLost) return;
    const bounds = root.getBoundingClientRect();
    const changed = width !== bounds.width || height !== bounds.height;
    width = bounds.width; height = bounds.height;
    if (!width || !height) return;
    const dpr = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(1_600_000 / (width * height)));
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    if (variant === 'hero' && (changed || !flow)) {
      flow = createLiquidFlow(width / height);
      flowClock = clock;
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, flowTexture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, flow.width, flow.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, flow.data);
    }
    paint(); requestFrame();
  }
  function setMotion(value) {
    enabled = Boolean(value);
    if (!enabled) { cancelAnimationFrame(frame); frame = 0; lastTime = 0; }
    else requestFrame();
  }
  function destroy() {
    if (destroyed) return;
    destroyed = true; cancelAnimationFrame(frame); frame = 0;
    resizeObserver.disconnect(); intersectionObserver.disconnect();
    cleanups.forEach(cleanup => cleanup());
    releaseResources(); fallback();
  }

  try { initialize(); }
  catch (error) { releaseResources(); fallback(error); return null; }

  const resizeObserver = new ResizeObserver(resize);
  const intersectionObserver = new IntersectionObserver(entries => {
    visible = entries[0].isIntersecting;
    if (visible) requestFrame();
    else { cancelAnimationFrame(frame); frame = 0; lastTime = 0; }
  }, { rootMargin: '80px' });
  resizeObserver.observe(root); intersectionObserver.observe(root);
  listen(root, 'pointermove', event => {
    if (!enabled || event.pointerType === 'touch') return;
    const bounds = root.getBoundingClientRect();
    pointer.targetX = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
    pointer.targetY = Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height));
    pointer.targetStrength = 1; requestFrame();
  }, { passive: true });
  listen(root, 'pointerleave', () => { pointer.targetStrength = 0; requestFrame(); });
  listen(document, 'visibilitychange', () => {
    if (document.hidden) { cancelAnimationFrame(frame); frame = 0; lastTime = 0; }
    else requestFrame();
  });
  listen(image, 'load', () => { imageUploaded = false; resize(); });
  listen(image, 'error', () => fallback());
  listen(canvas, 'webglcontextlost', event => {
    event.preventDefault(); contextLost = true; imageUploaded = false;
    // Lost-context resources are already gone; never reuse their handles.
    program = buffer = texture = flowTexture = null; flow = null; shaders = [];
    fallback();
  });
  listen(canvas, 'webglcontextrestored', () => {
    if (destroyed) return;
    contextLost = false;
    try { initialize(); resize(); }
    catch (error) { fallback(error); }
  });
  resize();
  return { setMotion, destroy };
}
